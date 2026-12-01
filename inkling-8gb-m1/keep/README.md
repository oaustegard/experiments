# KEEP on Inkling 2 Mini

Inkling 2 Mini is a mixture-of-experts model with 24 MoE layers of 128 routed experts each.
Its smallest usable file, Unsloth's 1-bit `UD-IQ1_S` GGUF (7.76 GB), is larger than an 8 GB
M1 Mac can hold next to macOS, so it runs at 2.3-4.6 tok/s while paging from SSD. Keeping 64
experts per layer makes the file 4.5 GB and runs at 9.5 tok/s. An earlier attempt
(`../RESULTS.md`) kept one fixed set of 64 experts for every prompt (`blend64`, chosen from
code and general text routing statistics), and its reasoning came out garbled.

[KEEP](https://arxiv.org/abs/2611.36547) chooses the 64 experts per prompt instead. The model
reads the prompt (prefill) with all experts and counts how often each expert is selected.
A learned per-layer map T (128x128, ridge regression) turns those counts into predicted
importance for the reply. Generation (decode) then routes only among the top-K predicted
experts, so only those need to stay in memory.

The plan has three steps: (1) measure offline whether KEEP's choice of experts preserves output
quality on this model; (2) implement it in llama.cpp and check it on the 1-bit file;
(3) measure speed and memory on the M1. Steps 1 and 2 are below; step 3 needs the Mac.

## Step 1: offline probe (2026-11-30)

`keep_probe.py` runs on a Colab L4 with transformers 5.24. It uses the released checkpoint,
whose experts are stored as NVFP4/MXFP8 and computed in bf16 (loader in `../heal96/heal.py`).
The data is 192 smoltalk (prompt, reference reply) pairs, teacher-forced: 160 are used to fit
T and 32 to evaluate. The prompt runs with all experts. On reply tokens, experts outside the
kept set are excluded from routing. Replies are capped at 384 tokens. The run takes about
11 minutes of GPU time:

```bash
# on the VM, with /content/ink (checkpoint), /content/heal.py and /content/keep_blended_64.json
NCAL=160 NEVAL=32 python keep_probe.py   # writes /content/keep/{stageA.json,results.json,routing.npz}
```

Definitions:
- **Saliency** of an expert over a span of tokens is the sum of its gate weight times the norm
  of its output, normalized over the 128 experts.
- **`r_prefill`** is each expert's share of the selections made over the prompt.
- **K** is the number of experts kept per layer: @64 means 50% sparsity, @32 means 75%.

Kept-set choices:
- **`oracle`**: the top-K experts by the reply's own saliency. This uses hindsight, so it is an
  upper bound.
- **`keep_T`**: the top-K experts by `r_prefill @ T`, with lambda 0.1 picked on held-out
  calibration items.
- **`prefill_freq`**: the top-K experts by `r_prefill` alone.
- **`static`**: one top-K set from summed calibration saliency, used for every prompt.
- **`blend64`**: the fixed set from the earlier M1 attempt.

Table columns:
- **saliency captured**: the share of the reply's saliency held by the kept set.
- **KL / token**: KL(dense ‖ masked) over the reply.
- **top-1 agree**: how often the masked model's top token matches the dense model's.
- **reply NLL**: the reference reply's negative log-likelihood. Lower is better.

| kept set | saliency captured | KL / token | top-1 agree | reply NLL |
|---|---|---|---|---|
| dense | 1 | 0 | 1 | 0.740 |
| oracle@64 | 0.969 | 0.023 | 0.973 | 0.747 |
| **keep_T@64** | **0.928** | **0.049** | **0.955** | **0.755** |
| prefill_freq@64 | 0.853 | 0.155 | 0.900 | 0.849 |
| static@64 | 0.849 | 0.115 | 0.923 | 0.800 |
| blend64@64 | 0.642 | 0.421 | 0.814 | 0.940 |
| oracle@32 | 0.836 | 0.137 | 0.913 | 0.825 |
| keep_T@32 | 0.771 | 0.251 | 0.875 | 0.920 |
| prefill_freq@32 | 0.666 | 0.583 | 0.791 | 1.217 |
| static@32 | 0.614 | 0.477 | 0.808 | 1.055 |

Step 1 passes. At K=64, KEEP's KL (0.049) is 2.4x lower than the static set's and 8.7x lower than
blend64's. KEEP beats static on 28 of 32 prompts (median KL 0.029 vs 0.063). For scale,
Unsloth reports the 1-bit file's own quantization loss at KLD 0.091 against Q8. At K=32, KEEP
reaches KL 0.251, which is too lossy. Raw prefill frequency does worse than the static set, so
the learned map T is what makes KEEP work. The top-64 experts of prompt and reply overlap by
72%, close to the 69-72% the paper reports for Qwen and DeepSeek models.

Limits: the replies are reference answers, not the model's own generations (which in real use
include a thinking trace); replies are 384 tokens or shorter; the data comes from one dataset
(smoltalk); the weights are the full-precision checkpoint, not the 1-bit file.

Files:
- `results/results.json`: the per-item metrics.
- `results/routing.npz`: per item, `R` holds `r_prefill` and `S` holds reply saliency, each
  shaped items x layers x experts (192 x 24 x 128; items 0-159 calibrate, 160-191 evaluate).
- `results/keep_T_f32.bin`: T as float32, 24 x 128 x 128. `fit_T.py` writes it from `routing.npz`
  with the same settings as the table (lambda 0.1, items 0-159). `llama-keep` reads it.
- `results/static64.json`: the `static@64` set.
- `results/probe.log`: the run log.

## Step 2: llama.cpp implementation (2026-12-01)

`llama-keep/` is a small llama.cpp tool (`keep.cpp`, built against llama.cpp `1f1e6cb`). It
prefills the prompt with all experts while counting each layer's expert selections, through an
eval callback on the `ffn_moe_topk-N` tensors. It then scores experts with T and keeps the top K.
To mask the rest, it lowers their entries in the layer's routing bias (`blk.N.exp_probs_b.bias`)
by 1e4. llama.cpp adds that bias only when selecting experts, not when weighting their outputs,
so the mask adds no cost during decode. The three passes of Inkling's loop share each physical
layer's tensors, so one bias edit covers all three passes. The original bias is restored after
each request.

`llama-keep/colab_validate.sh` builds it with CUDA on a Colab L4, rebuilds the probe's 32 eval
items with the same tokenizer, and runs the eval on `UD-IQ1_S` (KL of masked vs dense, both on
the 1-bit file; 7 s per item):

| K=64 on UD-IQ1_S | KL / token | top-1 agree |
|---|---|---|
| **keep_T** | **0.027** | **0.958** |
| static | 0.094 | 0.924 |
| blend64 | 0.383 | 0.808 |

At K=32 (first 16 items), keep_T has KL 0.180 and top-1 agreement 0.877. The ordering and gaps
match step 1, so the 1-bit quantization does not break KEEP's choice of experts. With greedy
decoding, `prompt_fib.txt` gives near-identical answers dense and at K=64. Per-item results:
`results/iq1s_eval64_items.txt`.

## Step 3: speed on the M1 (2026-11-30)

On Oskar's 8 GB M1 MacBook Air (macOS 27.2.1, CPU only, 4 threads), KEEP at K=64 decodes about
twice as fast as the dense model and gives the same answer to `prompt_fib.txt`. K=48 decodes at
the 9.5 tok/s that the 4.5 GB 64-expert file reached. Prefill stays at 2.8 tok/s, because it
still reads all 7.76 GB.

Oskar ran `llama-keep/bench_keep.sh` from Terminal with the Claude desktop app quit, 1,441 MB
unused at the start (greedy decoding, `-n 256`, replies end at the model's end token):

| K | decode tok/s | second half of reply | SSD page-ins | reply |
|---|---|---|---|---|
| 0 (dense) | 3.64 | 3.88 | 19.0 GB | correct |
| 64 | 6.45 | 7.40 | 13.0 GB | correct |
| 48 | 8.01 | 9.52 | 13.4 GB | correct after a stray `def def` |
| 32 | 9.58 | 10.18 | 11.7 GB | repeats `def fib_(n):` to the 256-token limit |

About 7.8 GB of each run's page-ins is the prefill. K=48 has been checked on this one prompt
only; it needs the step-2 KL eval before it replaces K=64.

Speed depends on how much RAM the rest of the machine leaves to the page cache, so rows compare
only within one run. A run that started with 415 MB unused gave dense 2.09 tok/s and K=64 4.31,
the same 2x ratio. With the Claude desktop app open (about 2.3 GB across its processes) and
Apple's on-device model service resident (`TGOnDeviceInferenceProviderService`, 3.67 GB
footprint, mostly compressed), llama-keep's resident set stayed near 2.5 GB, the SSD served
35-47 GB per run, and K=64 decoded at 1.5 tok/s against 0.9 for dense. `modelmanagerd` restarts
that service after a `sudo killall`; turning Siri off in System Settings (27.2 has no separate
Apple Intelligence pane) kept it out of the top memory users.

A longer prompt keeps the K=64 decode speed-up near 2x, and prefill time grows with prompt length.
One run with the Claude app quit, 1,795 MB unused at the start, on three prompts in
`llama-keep/` (`prompt_mid` is a log-parser code review that fits one 512-token batch;
`prompt_long` adds sample log lines and needs two batches):

| prompt | tokens | prefill dense / K=64 | decode dense | decode K=64 | K=64 / dense |
|---|---|---|---|---|---|
| `prompt_fib` | 41 | 14.8 s / 14.5 s | 3.64 tok/s | 6.33 tok/s | 1.74x |
| `prompt_mid` | 497 | 49.2 s / 46.5 s | 2.52 | 5.29 | 2.10x |
| `prompt_long` | 721 | 77.7 s / 76.6 s | 2.20 | 4.74 | 2.15x |

Prefill costs about 12 s plus 0.075 s per token within one batch; the second batch of
`prompt_long` costs 0.13 s per token. On both code-review prompts, dense and K=64 name the same
three real bugs (string comparison of the status code, response times kept as strings, the
even-length median indexing) and each adds a spurious one about `LINE.match`; K=64 states the
correct median fix, `(times[mid-1] + times[mid]) / 2`, on `prompt_long`.

`--evict dontneed` gives no measurable gain. After prefill it applies `MADV_DONTNEED` to the pages
wholly inside masked expert slabs (3,066 MiB at K=64) and `MADV_WILLNEED` to the kept slabs.
In one run with the Claude app quit, K=64 went from 6.24 to 6.61 tok/s and K=48 from 8.09 to
8.45, with SSD page-ins unchanged; macOS already evicts the masked experts unaided.
`--evict invalidate` adds `msync(MS_INVALIDATE)` and has only been run with the Claude app open.

`--prefetch` targets the prefill, which takes 14.5 s for the 41-token prompt. `seq` sets
`MADV_SEQUENTIAL` on all expert tensors for the prefill; `ahead` issues `MADV_WILLNEED` for the
next layer's experts when each layer's routing is computed; `both` does the two; `seq` and `ahead` alone have only been run with the Claude app open.
`both` does not speed up the prefill. In one run with the Claude app quit, it took 14.8 s for the 41-token prompt against 14.5 s for `none`, and it slowed decode at
K=64 from 6.69 to 5.58 tok/s while SSD page-ins rose from 14.5 to 19.5 GB, probably
because the readahead it triggers evicts kept experts. K=48 decode fell from 8.35 to 7.63 tok/s. The option
stays in the tool, off by default.

### Prefix cache with stored expert counts

`--save-prefix C` prefills a prompt prefix with all experts, writes the context state to `C`
(`llama_state_save_file`: KV, sliding-window and recurrent state, tokens) and the per-layer expert
selection counts to `C.counts`, then exits. `--load-prefix C` restores both and prefills
`--prompt-file` as the suffix. With `--suffix-mode masked` (the default) the kept set is predicted
from the prefix's counts and applied before the suffix prefill, so the suffix reads only kept
experts; `--suffix-mode dense` prefills the suffix with all experts and adds its counts first.
This is a fixed-position prefix cache: the prefix always sits at position 0, unlike ErisInky's
position-free `.ikv` cartridges.

The test prefix `cache_prefix.txt` is the log-parser function from `prompt_mid` as a 452-token
user message; `cache_q1.txt` (52 tokens) asks for the bugs and `cache_q2.txt` (39 tokens) for
pytest cases; `cache_full_q*.txt` are prefix and question in one file. A first check, run with
the Claude app open (so absolute times are slow), 48 generated tokens:

| run | prefill | first 48 tokens vs one-shot |
|---|---|---|
| save prefix | 452 tok, 58.2 s; state 88.4 MiB | |
| one-shot dense / K=64 | 504 tok, 61.7 s / 62.2 s | |
| cached, dense | load 0.13 s + 52 tok 15.8 s | same first bug, wording differs after 20 tokens |
| cached, K=64, dense suffix | load 0.13 s + 52 tok 19.0 s | byte-identical |
| cached, K=64, masked suffix | load 0.13 s + 52 tok 12.7 s | different: opens on a spurious `LINE.match` bug |

The cache restores exactly: K=64 with a dense suffix reproduces the one-shot reply byte for
byte. The kept set predicted from the prefix alone changes the reply, because the prefix holds
the code and not the question. A 52-token suffix still costs 13-19 s, close to the fixed part
of prefill, since even a short batch reads every expert it routes to. `llama-keep/bench_cache.sh`
repeats the comparison with 256 generated tokens for a run with the Claude app quit.

On CPU, llama.cpp maps the GGUF read-only, so `llama-keep` copies the 24 routing-bias tensors into
writable 64-byte-aligned buffers before editing them. Metal stays off: `../RESULTS.md` round 3
found that even `-ngl 0` reserves a 1.9 GB Metal buffer on this machine.

```bash
git clone https://github.com/ggml-org/llama.cpp && cd llama.cpp && git checkout 1f1e6cb
cp -r ../experiments/inkling-8gb-m1/keep/llama-keep tools/keep && echo 'add_subdirectory(keep)' >> tools/CMakeLists.txt
cmake -B build -DBUILD_SHARED_LIBS=OFF -DLLAMA_CURL=OFF -DGGML_METAL=OFF && cmake --build build --target llama-keep -j 8
# bench_keep.sh expects $INKLING_DIR (default ~/Projects/inkling) to hold models/ and this build as llama.cpp-keep/
tools/keep/bench_keep.sh 0 64 48
```

`results/m1_bench.log` holds every `bench_keep.sh` run, including the ones made with the Claude app
open (its `PhysMem` lines show how much RAM was unused).
