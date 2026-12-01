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

## Step 3: speed on the M1 (to do)

On the GPU every expert sits in VRAM, so step 2 shows no speed change (48 tok/s either way).
The gain should appear on the 8 GB M1, where memory-mapped experts outside the kept set are
never touched during decode and can drop out of the page cache:

```bash
git clone https://github.com/ggml-org/llama.cpp && cd llama.cpp && git checkout 1f1e6cb
cp -r ../experiments/inkling-8gb-m1/keep/llama-keep tools/keep && echo 'add_subdirectory(keep)' >> tools/CMakeLists.txt
cmake -B build -DBUILD_SHARED_LIBS=OFF -DLLAMA_CURL=OFF && cmake --build build --target llama-keep -j 8
for k in 0 64; do ./build/bin/llama-keep -m Inkling-2-Mini-UD-IQ1_S.gguf --T ../experiments/inkling-8gb-m1/keep/results/keep_T_f32.bin \
  --prompt-file tools/keep/prompt_fib.txt --k $k -n 256 -t 4; done
```

The line to compare is the `KEEP k=... decode ... tok/s` printout: about 2.3-4.6 tok/s for the
dense model and up to the 9.5 tok/s that the 4.5 GB 64-expert file reached. Prompt speed will
not improve, because prefill still reads all 7.76 GB.
