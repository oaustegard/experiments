# gpu-bridge

A page that lets Claude Code on the web sessions run WebGPU work on Oskar's
laptop GPU. The container has 4 vCPUs and no GPU; this tab is the GPU.

Sessions push jobs to the private repo `oaustegard/gpu-bridge-comms`
(`jobs/<id>/job.json`, `job.js`, raw `.bin` inputs). The page, open at
https://austegard.com/experiments/gpu-bridge/web/, polls the branch head with a
conditional request (a 304 costs no rate limit), runs each new job in a
long-lived WebGPU worker, commits `results/<id>/result.json` plus one `.bin`
per typed-array output through the Git Data API, and comments on the repo's
open PR from branch `wake`. A session subscribed to that PR is woken by the
comment, so it can end its turn instead of polling.

The session side is `scripts/gpu_bridge.py` in `oaustegard/claude-workspace`;
the protocol and the job's `ctx` API are in that repo's `docs/gpu-bridge.md`.

The page needs a fine-grained token with access to `gpu-bridge-comms` only
(Contents and Pull requests: read and write). It is kept in this origin's
localStorage, or sessionStorage if "Remember on this device" is off, and is
sent only to api.github.com.

It replaces the artifact version (claude.ai artifact `3QoLs5HN`, same worker
runtime, results through the artifact database). That one needs no token, but a
session cannot wait on it from the shell and nothing wakes the session without
a tap.

## Files

- `web/index.html`: the page; `?api=` points it at another API base (the mock).
- `web/runtime.js`: the worker runtime (`ctx.gpu`, `ctx.compute`, `ctx.cache`, `ctx.log`, `ctx.progress`, `ctx.fetchBytes`, `ctx.importModule`; the last two retry transient CDN and network failures with backoff). A running job shows a bar on the page: the job's own `ctx.progress(f, label)` when it reports one, else elapsed time against the timeout.
- `web/sw.js`: a service worker that answers a failed jsDelivr request for a GitHub file from `raw.githubusercontent.com`.
- `run/e2e_v12.js`: end-to-end check of what page v12 added (see "Page version 12" below). About 90 s.
- `run/e2e.js`: end-to-end check. It runs `gpu_bridge.py` submit/status/fetch
  against `run/mockgh.js`, a GitHub REST mock over a local bare repo, with the
  page in headless Chromium on SwiftShader. 2026-10-25: a 1,024-float square
  job round-tripped exactly, a throwing job came back as an error result, and
  both posted wake comments. 2026-10-26 (page v7) adds: a fetch that 403s twice is retried inside
  the job, a job whose raw fetch 403s once is rerun and records the try in `attempts`, a job that
  keeps failing comes back as an error after 2 reruns, `throw new Error("boom")` is not rerun, an
  open panel stays open across polls, Copy copies the error, and a fresh tab lists every earlier
  result with its error. 2026-10-28 (page v8) adds targeting and failure handling: two tabs named
  `alpha` and `beta` each run exactly the jobs targeted at them (by name, by name in other case,
  and by tab id), a job targeted at a tab that isn't open is never claimed, a job whose result
  commit is rejected comes back as an error result after one claim, a job whose error result is
  rejected too has its claim released once and is not claimed again, and `bridge` lists both tabs
  by name.

SwiftShader runs here are correctness checks only, not timing (METHODS.md).

## Runs on real hardware

| Job | Device | Result |
|---|---|---|
| `hello-1` (2026-10-25) | iPhone, Chrome 155 / iOS 27.0.1 (WebKit WebGPU; adapter "apple") | 16M-float saxpy correct, median 5.0 ms ≈ 40 GB/s (the worker clock is quantized to 1 ms here) |
| `knn-1` (2026-10-25) | same | `jobs/knn/`: exact top-10 by dot product, 256 queries × 32,768 docs × 256 dims (4.29 GFLOP), one fused WGSL kernel. Same order as numpy for all 2,560 results, max score error 1.2e-7. GPU timestamp median 18.1 ms (≈ 237 GFLOP/s effective) vs numpy 62–76 ms on the container's 4 vCPUs. 32 MB input fetched by the phone from the comms repo |
| `scan-1` | same | `jobs/scan/`: exact exclusive prefix sum of 16,777,216 u32 (Blelloch, 512 per workgroup, 3 levels). 0 mismatches; checksum, samples and total agree with numpy. GPU 6.73 ms vs numpy `cumsum` 67 ms on 4 vCPUs |
| `sort-1` | same | `jobs/sort/`: LSD radix sort of 4,194,304 u32 keys, 8 passes × 4 bits (histogram, scan, stable scatter). Exact. GPU 36.9 ms vs numpy `sort` 23.7 ms on 4 vCPUs and JS `TypedArray.sort` 81 ms on the phone: the naive 8-pass design loses to numpy |
| `knn-f16` | same | `knn-1` with docs as float16 (`shader-f16`; first run of that path anywhere, SwiftShader lacks it). Same order as the float16 numpy reference, recall@10 1.0 vs float32. GPU 13.95 ms vs 18.1 ms in float32 (−23%), 16 MB sent instead of 32 |
| `knn-cached` | same | 1,024 new queries against the float16 docs `knn-f16` left in `ctx.cache` (1 MB sent). Same order as numpy's float16 reference, recall@10 0.9997 vs float32. GPU 54.9 ms vs numpy 205 ms |
| `knngraph-65k` (2026-10-26) | same | `jobs/knngraph/`: exact 10-NN graph of 65,536 points × 256 dims (2.2 TFLOP), points generated on the phone, 64 batches of 1,024 queries. Every row has the same neighbour set as the CPU reference; 6 of 655,360 positions swap order on near-ties. GPU 18.0 s (batches 256–306 ms, no throttling trend) = 122 GFLOP/s, half of `knn-1`. The CPU reference (numpy matmul + torch.topk, 4 vCPUs) took 17.9 s: a tie. With 4 queries per workgroup the kernel does 2 FLOP per byte of docs streamed, so at the phone's ~56 GB/s DRAM read ceiling it tops out near 112 GFLOP/s; `knn-1`'s 32 MB of docs likely stayed in the system cache and its 64 MB here did not. More queries per workgroup is the lever |
| `mel-mac-*` (2026-12-29) | Mac, Chrome 159 (apple metal-3), page v12 | `jobs/audio-mel/`: webgpu-kit `audio.js` (mixed-radix FFT, STFT, log-mel) on 30 s of 16 kHz audio. Correct: all 240,000 values agree with whisper-pack's `mel.js` in the same tab to rel 1.32e-5, and `check.py`'s numpy rebuild to 5.9e-7 on samples and 1.9e-8 on the checksum. End to end (upload, three passes, readback) 6.1 ms against `mel.js` 312 ms in that browser: 51x. numpy's `rfft` does the same chunk in 21 ms on the container's 4 vCPUs, so `mel.js`'s cost is JavaScript's, not the CPU's. **At 3,000 frames the per-pass split is unmeasurable** - each of the three passes reads exactly one 65.536 us timestamp bucket (METHODS.md, metal-calib). At 30,000 frames (`mel-mac-long80`) it resolves: STFT 0.590 ms, filterbank 0.393 ms, log+scale 0.066 ms - 9, 6 and 1 buckets, so 56/38/6% of 1.049 ms of GPU time for 300 s of audio, 35 ns a frame. Submit-to-idle wall clock is 1.40 ms, so about 0.35 ms a submit is scheduling and the completion signal rather than compute; end to end with the 29 MB of transfers it is 28 ms = 10,700x realtime. **The front end is FFT-bound, about 1.5:1.** At 128 mels the STFT is unchanged to the nanosecond, while the filterbank goes 6 to 7 buckets for 60% more arithmetic, so that pass is bound by re-reading the 201-bin spectrum rather than by its matrix multiply: more mels are nearly free, the FFT is the lever |

`knn-1` also exposed two open tabs running the same job: one failed its 32 MB
download ("Load failed") and committed an error, the other overwrote it with
the good result. Page version 3 claims a job with a commit before running it
(a second tab sees the claim and backs off) and retries failed downloads;
`run/e2e.js` now runs two tabs on one repo and checks each job runs once.

The four jobs above were queued at 23:20Z while the phone's tab was in the
background, and started when it was reopened at 23:24Z. Once running, each took
11–41 s end to end over in-flight Wi-Fi, against 0.2–0.6 s of job time: about a
dozen sequential GitHub API calls per job (claim, input download, result
commit, comment), plus 16 MB for `knn-f16`. The bridge pays off when the GPU
work is large next to the bytes moved, as in `knn-cached`.

The same run showed one tab overlapping its own jobs. Its two "page opened"
commits are 4 ms apart, so `connect()` ran twice in one tab and started two poll
loops. Page version 4 keeps one loop per tab (a generation counter) and holds
the busy flag from job selection until the result is committed. `run/e2e.js`
reproduces it with two simultaneous connects in one tab, plus a second tab,
behind a mock that adds 250 ms per request. Version 3 gave 1 overlap and one
job run twice; version 4 gave 0 overlaps, twice.

Page version 9 handles a tab that dies mid-job. On 2026-11-02, `image-to-wgsl` training jobs crashed
the iPhone tab five times (out of memory); iOS reloaded the page, the reloaded page had a new tab id,
and the dead page's claim kept each job "taken" until it was withdrawn by hand. Now a running job is
recorded in `localStorage`, and a connecting page asks the other open tabs of the browser, over a
`BroadcastChannel`, whether the recording tab is alive. If none answers, the page commits an error
result saying the page reloaded mid-run, and does not rerun the job. A "taken" row names the holding
tab and when its claim expires. `run/e2e.js` reloads a tab in the middle of a job, and checks that the
job gets one error result while a live tab of the same browser finishes its own job.

On 2026-10-27 `doom-2-iphone`, meant for the phone, was claimed seven times at
about one-minute intervals by a Mac tab (`iqp927j0`) that never committed a
result, and the phone's tab showed "taken" until the claim was deleted by hand.
That Mac tab was not the one that had run `doom-1` (`jvbovucv`) a minute
earlier. Its one-minute rhythm matches Chrome's throttling of timers in tabs
hidden for over five minutes, so it was most likely a background tab. The reason
it failed stayed in that tab: before v8 a failed result commit was shown only on
the page. Page v8 lets a session send a job to one tab (`target` in
`job.json`, `gpu_bridge.py submit --target`), has each tab report itself in
`bridge/tabs/<tab>.json`, and replaces a failed result commit with an error
result, or else releases the claim, so the next such failure lands in the repo.

Page version 12 (2026-12-21) followed a review of the first 906 page jobs. Four changes:

- **jsDelivr failures.** For some minutes after a push, jsDelivr answers 403 for some of a commit's files. That hit 54
  jobs and lost 20. `web/sw.js` now serves such a file from GitHub itself, for `import`, nested imports and `fetch`
  inside a job's worker. Tested with refused files in Chromium only; each tab reports as `mirror` whether its worker goes through it.
- **Large outputs.** GitHub's API refuses a large file. Two jobs ran to the end and lost their results to that. An array
  over 16 MiB now goes up in parts, which `gpu_bridge.py fetch` joins.
- **Checkpoints.** `ctx.checkpoint` commits a running job's partial results, which stay in the repo if the job times out,
  crashes or is cancelled.
- **A cut-off file listing.** GitHub shortens a long recursive listing and says so only in a `truncated` field. The page
  ignored it, and with results missing from the list it would have run finished jobs again. It now lists directory by
  directory, or stops with a message.

On real hardware, `v12-check-1` (2026-12-21, Mac, Chrome 159) saved a checkpoint after 60 s and returned an 18 MiB array in
two parts, which `fetch` joined exactly. That tab reports `mirror: true`. Safari has not opened page v12 yet.

It also fixes a stall: a poll whose listing failed was not retried until the next commit to the repo.
`run/e2e_v12.js` fails on page version 11 and passes on version 12.
