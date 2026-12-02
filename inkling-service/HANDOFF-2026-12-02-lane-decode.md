# Handoff: lane-decode opportunities on the M5 Max (2026-12-02)

For Haiku and Inkling, who wrote `findings.md` (the 2026-12-02 decode-path
investigation on Oskar's M5 Max). Read it next to that file: section, attempt and
open-item numbers below are the ones it uses. This reviews it against Eris'
upstream engine, `Eriskii/erisinky` at `41f3bd6` (2026-12-01). File:line references
are to that upstream commit; Oskar's fork is a few lines off (`batch.rs:837`
upstream is `844` in the fork). "Lanes" are concurrent requests decoded together in
one batch, so B=32 means 32 lanes.

## 1. Evidence that the engine underuses the M5 Max

Eris publishes a lane-engine sweep on an M5 Pro 48 GB
(`docs/technical_report.html:1837-1842`, independent prompts). The same engine on
the M5 Max:

| Lanes | M5 Pro (Eris), aggregate tok/s | M5 Max (findings §2), aggregate tok/s | Max / Pro |
|---|---|---|---|
| 1 | 31.8 | 36.6 | 1.15 |
| 8 | 149.4 | 170 | 1.14 |
| 16 | 245.0 | 281 | 1.15 |
| 32 | 380.1 | 444 | 1.17 |
| 64 | 603.8 | 827 (2026-11-28 sweep, indicative only) | 1.37 |

The M5 Max has roughly twice the M5 Pro's memory bandwidth (Eris uses 285 GB/s as the
Pro's floor at `main.rs:2761`; a probe on an M5 Max measured about 555 GB/s) and,
assuming the M4 split held, twice the GPU cores. Confirm both with `inkling bw` and
`system_profiler SPDisplaysDataType`. A decode that was limited by bandwidth or by
compute would run about 1.9 times faster on the Max. It runs 1.15 times faster from
1 to 32 lanes. The remaining cost therefore does not scale with cores or bandwidth:
kernels that launch too few threadgroups, per-dispatch and barrier latency, and
host-side time per step. Prompts and context differ between the two sweeps, so treat
the ratio as an order of magnitude.

## 2. Corrections to findings.md

1. **The model has 128 experts per layer, not 256** (`engine.rs:15` `NEXP = 128`,
   top-8). Eris measured real-route active experts at B=32 per physical layer
   (`technical_report.html:1906-1929`): 38 to 94, averaging about 68 over the 48
   layer executions (layers 6-17 run three times). With Eris' byte constants
   (5.06 MB per expert, 1.30 GB of non-expert weights per step, `main.rs:2761`), a
   32-lane step reads about 17.9 GB. At about 555 GB/s the floor is about 32 ms per
   step. The measured rate (13.9 to 16 tok/s per lane) is 63 to 72 ms per step, so
   decode runs at roughly 45 to 50 % of the bandwidth roofline.
2. **`prof-batch` routes synthetic tokens.** `profile_decode` feeds
   `next_tok = 1000 + 37·b mod 10000` with zeroed conv state (`batch.rs:2195`). With
   real-route counts, moe_gu at 13.30 ms would imply about 740 GB/s, which is above the
   machine's peak. So the profiled routing touches fewer experts than real prompts do,
   and the profile understates MoE time. Its non-MoE classes are still usable. Read the
   `last-layer MoE tiles [sg8, sg4, dir2, dir1] = ... (active pairs ...)` line in
   `logs/prof32.txt` (`batch.rs:2240`) to see what the profile actually routed.
3. **The 9.4 ms "unattributed" needs splitting before anyone hunts for barrier
   stalls.** The profiler prints only classes above 0.20 ms (`batch.rs:2251`), then
   prints `sum of isolated classes` and `empty overhead` (`batch.rs:2253`). The
   residual is sub-threshold classes plus the empty-step cost (dispatch and barrier
   overhead) plus any interaction effects. Those two lines in `prof32.txt` show the
   split.
4. **Attempts B and C are not shown to be "no gain".** The wall-clock benchmark is
   bimodal in 1.0 s steps on 15-16 s runs, a quantum of 6 to 7 %. A gain smaller than
   that cannot appear. Re-time with per-step GPU milliseconds (`bench-batch` prints
   ms/step, or sum `GPUEndTime - GPUStartTime` per command buffer). B's explanation
   (the cache already serves activation reads) is plausible but unproven.
5. **B and C may have targeted kernels that are already near the floor.** If the
   expert kernels stream their bytes near peak bandwidth, wider loads and activation
   staging cannot move them. Section 3, task M2 checks this.

## 3. Measurements first (no code changes)

- **M1. Roofline anchor.** `inkling bw` gives peak read GB/s. Record the power mode
  (`pmset -g`) and make sure no other GPU process is running (gpulease exclusive).
- **M2. MoE kernel efficiency.** `inkling kbatch` (`kbench_batch_probe`) reports GB/s
  for the MoE kernels by tokens per expert. Compare with M1. Also log which route4
  class carries the bytes at 32 lanes (the tile line above). There are about 3.8
  tokens per touched expert on average, so `dir1`/`dir2` and `sg4` probably split the
  work, and cand1/cand2 only touched `k_moe_dir_gu`.
- **M3. GPU time vs wall time in a real run.** In the 32-lane `tpsbench` run, sum GPU
  time per committed command buffer and compare it with wall time per step. If the GPU
  is idle more than about 10 % of the time, the cause is host-side (sampling readback,
  progress-file writes, admission) or pipeline depth. Do this before building the
  depth-3 buffer ring (open item 4).
- **M4. The 1 s mode.** Look for a 1 s poll or sleep in `tpsbench.py`, in the
  progress-file writer and in the driver. An exact 1.0 s difference points at a
  polling cadence, not at GPU clocks.

## 4. Opportunities, ranked

### 4.1 Dense GEMMs launch too few threadgroups at T ≤ 64 (lossless)

`gemm_h` (`batch.rs:741-747`) uses `k_gemm_sg4` with grid `(1, nrows/64)` whenever
t ≤ 64, so all 32 tokens of a 64-row tile run in one 128-thread threadgroup:

| Class | Rows | Threadgroups per call (T ≤ 64) | Profiled ms (32 lanes) |
|---|---|---|---|
| ctrl_down (loop-controller down projection, `ctrl_b`, `batch.rs:749-756`) | 64 per controller, up to 3 per call | 1 per controller | 5.95 |
| router (`batch.rs:816`) | 128 | 2 | 2.60 |
| wo | 2304 | 36 | 3.44 |
| qkv | 5120 | 80 | 3.21 |

Together that is 15.2 ms, 28 % of the profiled step, on kernels whose weight bytes
need about 1 to 2 ms at peak bandwidth. A kernel with one or two threadgroups runs at
the same speed on 20 cores as on 40, which matches section 1.

The single-stream engine already handles T ≤ 8 tokens per call this way, in its small-T path
`Engine::gemm_h_sk` (`engine.rs:3390-3432`), which the speculative verify uses:
- router and ctrl_down: `k_mv_t_bf16_4`/`_8`, 4 rows per threadgroup. The code
  comment names exactly these two ("router N=128, ctrl_down N=64*3: use 4-row/TG
  matvec to saturate all GPU cores").
- lm_head (Q6_K): `k_mv_t_q6k_4`/`_8`.
- qkv and wo: `k_gemm_tc16_bk64_4l`, 16-row tiles, with an optional split along K
  (`nsplit`, used for wo at `engine.rs:4327`).
The lane engine's `BatchEngine::gemm_h` uses none of these. Port them without the
`nsplit` option, which splits along K.

**Task:** port those kernels for T ≤ 8 and write one for 9 ≤ T ≤ 64 that splits rows into
16-row tiles and tokens into 16-token blocks on `grid.x`, and route `gemm_h` to it
for 9 ≤ t ≤ 64. Splitting rows and tokens keeps each output's summation order unchanged,
so greedy output should stay identical. Split-K would change the order; avoid it.
Start with ctrl_down and router, which have the fewest threadgroups.
**Check:** `prof-batch -b 32` per class before and after, then greedy parity at 8
lanes, then interleaved ms/step. Expected ceiling: about 10 to 13 ms off a 54 ms
step, 1.2 to 1.25 times at 32 lanes.

### 4.2 Dispatch and barrier overhead (lossless)

Size it with the `empty overhead` line and the sub-threshold classes (section 2,
item 3). If they add up to several ms, fuse the small elementwise classes that run
back to back (mix_attn, combine, wo_post, ffn_post, ctrl_apply, ctrl_norm, kvprep)
or drop barriers between independent dispatches. Count dispatches and barriers per
step first: about 48 layer executions × 20-plus kernels.

### 4.3 Host-side gap (lossless)

The profile shows 53.9 ms of GPU time per step; real runs take 63 to 72 ms per step.
Part of the gap is real routing touching more experts (section 2, item 2); M3
measures the rest. Pipeline depth 3 is worth building only if M3 shows the GPU
waiting on the CPU.

### 4.4 Expert kernels, only if M2 shows them below about 80 % of peak

Then: the vectorized loads for `k_moe_dir_dn` (open item 3), tile shapes for the
class that carries the most bytes, and threadgroups per expert tile. If M2 shows
them near peak, stop working on them. The remaining lever for expert bytes is
reading fewer of them (4.5, 4.6).

### 4.5 Port batched DSpark speculative decoding (lossless sampling, larger port)

Upstream `41f3bd6` (2026-12-01, about 3.9k lines across `batch.rs`, `dspark.rs`,
`dspark.metal`, `batch.metal`) adds batched DSpark verify to the lane engine, enabled
under `--fast` for B ≤ 64 on the M5 Pro with K = 4 or 3. Rejection sampling is
exact, and Eris reports 109/109 bit-exact greedy parity against single-stream DSpark.
At 32 lanes about 68 of 128 experts are already read every step, so verifying 4 to 5
times as many tokens raises bytes per step much less than 4 to 5 times. Accepted
tokens come cheap, which is why this pays most where the engine is bandwidth-bound.
The B ≤ 64 crossover was tuned on an M5 Pro and needs re-measuring on the Max
(`bench-batch` prints E[L], acceptance and ms/step). Needs `mtp.safetensors`
(606 MiB).
**Parity rule:** verify runs different kernels, so greedy text can differ from the
non-speculative baseline through floating-point ordering. Use `check-spec` and
`check-verify`, and get Oskar's decision on whether the identical-text rule applies
to this item. Do this after 4.1 to 4.3; it is the largest port.

### 4.6 Lossy options (need Oskar's approval and a quality gate, not text parity)

- **dnQ4:** QuaRot WHT32 `moe_down` repacked to Q4_0 (`batch.rs:858-880`), about
  1.49 MB instead of about 2.07 MB per expert, so about 11 % fewer weight bytes per
  step.
- **WS3P stage-differential routing:** fewer experts per token in some stages. Eris'
  310 paired tasks: 85.2 % → 82.9 % (McNemar p = 0.28) for 1.8 times wall-clock
  speed, measured together with L17-Coda and DSpark.

### 4.7 Send single requests to the solo path

The lane engine at one lane runs 36.6 tok/s. The single-stream `Session` path on the
same Mac runs 90 to 105 tok/s (2026-11-28 measurement). Eris' lane engine at B=1 runs
31.8 on the Pro, so this is upstream design, not a local regression. Any MCP or
service call that runs one request through the lanes should use the solo path. Lanes
beat solo only from about 4 lanes (115 tok/s aggregate).

## 5. Deprioritized

- The KV-growth items (`multistream.rs:1293`, `local.rs:126`): they do not appear in
  the 32-lane profile. Keep them parked.
- More passes over `k_moe_dir_gu` load shapes, until M2 shows headroom.

## 6. Suggested order

M1, M2 and M4 (one session, no code changes), then M3, then 4.1 for ctrl_down and
router alone as the first code change, then the rest of 4.1, then 4.2 and 4.3 if
the measurements size them, 4.4 only if M2 shows headroom, then 4.5. 4.7 is a
routing change that can go in any time. 4.6 waits for Oskar. The findings §8 rules
apply throughout: greedy text at 8 lanes identical to baseline before any timing,
at least three interleaved runs per side, and no change to the project engine
without Oskar's approval.
