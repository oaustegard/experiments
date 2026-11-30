# KEEP on Inkling 2 Mini

Can [KEEP](https://arxiv.org/abs/2611.36547) (dense prefill, decode restricted to a per-prompt kept
set of experts) make a 64-of-128-expert Inkling 2 Mini usable on the 8 GB M1? The static 64-expert
cut ran at 9.5 tok/s there but garbled its reasoning (`../RESULTS.md`).

## Step 1: offline probe (2026-11-30)

`keep_probe.py` on a Colab L4, bf16/NVFP4 checkpoint, transformers 5.24. 192 smoltalk
(prompt, reference reply) pairs, teacher-forced: 160 to fit T, 32 to evaluate. The prompt runs
dense; the router mask applies only to reply positions. Replies are capped at 384 tokens, and
the median reply is 359. About 11 minutes of GPU time.

Kept-set choices: `oracle` = top-K of the reply's own decode saliency (hindsight upper bound);
`keep_T` = top-K of `r_prefill @ T` (per-layer 128x128 ridge, lambda 0.1 picked on held-out
calibration); `prefill_freq` = top-K of raw prefill routing frequency; `static` = one top-K set
from calibration decode saliency; `blend64` = the static set used on the M1.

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

At 50% sparsity, KEEP's KL is 2.4x lower than the best static set and 8.7x lower than blend64,
and it beats static on 28 of 32 prompts (median KL 0.029 vs 0.063). For scale, Unsloth reports
the 1-bit UD-IQ1_S file itself at KLD 0.091 against Q8. At 75% sparsity KEEP is still well short
of dense. Raw prefill frequency is worse than a static set, so the learned T is essential. The
top-64 overlap between prefill and reply experts is 72%, the same as the paper's Qwen and
DeepSeek figures.

Limits: teacher-forced reference replies, not self-generated thinking traces; replies of 384
tokens or fewer; one dataset (smoltalk); bf16 weights, not IQ1_S.

Files: `results/results.json` (per-item), `results/routing.npz` (per-item prefill frequency and
reply saliency, 192 x 24 x 128), `results/keep_T_f32.bin` (T refit by `fit_T.py`), `results/probe.log`.
