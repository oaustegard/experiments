# Loop count and GSM8K accuracy, untrained

Basil-1B runs its core (layers 2 to 6) S times per pass. It was trained with S drawn from 1 to 4 and runs S = 4 by
default. This sweep measures what changing S does to GSM8K accuracy with no training at all, to decide whether a
cheaper S is usable as is, or whether a retrofit is worth training.

## Setup

- Model: `Rhine-AI/basil-1b`, fp32 PyTorch reference (`loop_sweep.py`), stepwise sampler, at most 256 new tokens.
- Items: the first 300 of the GSM8K test split. Every S runs the same items, so the comparisons below are paired.
- S = 1, 2, 3, 4, 6, 8, 11 with seed 0 (it sets the loop-entry noise and sampling), plus S = 4 with seed 1 to measure
  how much the answers move from noise alone.
- Hardware: Kaggle, 2 x T4, one worker per GPU. 2,400 generations in about 4.5 h. Raw records are in `results/`;
  `python3 summarize_sweep.py results/sweep_base.jsonl` reproduces the table.

## Results

| S | accuracy | 95% Wilson | vs S = 4 (paired) | items gained / lost | McNemar p | ms/pass (T4, fp32) |
|---|---|---|---|---|---|---|
| 1 | 0.500 | 0.444 to 0.556 | −23.7 pp | 10 / 81 | < 0.001 | 33.1 |
| 2 | 0.687 | 0.632 to 0.737 | −5.0 pp | 22 / 37 | 0.067 | 43.1 |
| 3 | 0.693 | 0.639 to 0.743 | −4.3 pp | 19 / 32 | 0.092 | 53.3 |
| 4 (trained, default) | 0.737 | 0.684 to 0.783 | — | — | — | 63.5 |
| 6 | 0.750 | 0.698 to 0.796 | +1.3 pp | 25 / 21 | 0.66 | 83.8 |
| 8 | 0.713 | 0.660 to 0.762 | −2.3 pp | 15 / 22 | 0.32 | 104.2 |
| 11 | 0.777 | 0.726 to 0.820 | +4.0 pp | 33 / 21 | 0.13 | 134.9 |
| 4, seed 1 | 0.730 | 0.677 to 0.777 | −0.7 pp | 21 / 23 | 0.88 | 62.9 |

The paired standard error of a difference against S = 4 is 2.0 to 2.9 pp at 300 items. Changing only the seed at
S = 4 flips 44 of 300 items (15%) and moves accuracy by 0.7 pp, so differences of a few points are within what a
reseed does. Every S used about the same number of passes per item (183 to 189), so time per answer scales with
ms/pass.

## What the curve says

- **S = 1 breaks the model**: 24 points down, far outside noise.
- **S = 2 and S = 3 cost about 4 to 5 points** for a pass that is 32% and 16% cheaper. Neither difference reaches
  p < 0.05 on 300 items, but both point the same way and both lose more items than they gain.
- **S above 4 does not degrade**, though the model never saw it in training. S = 6 and S = 11 score slightly above
  S = 4, S = 8 slightly below; none of the three differs from S = 4 by more than the paired noise, and S = 11 costs
  2.1 times the time. The page's "this one goes to 11" setting is safe to use and gives no measured gain.

## Decision

The design's stop rule was: S = 2 within 2 pp of S = 4 means ship S = 2 untrained; a loss of 2 to 8 pp means train
the retrofit (per-S loop conditioning plus distilling S = 4 into S = 2, about 12.2 M trainable parameters on a frozen
base); a larger loss means stop. S = 2 loses 5.0 pp, so the rule calls for the retrofit. The confirming run the design
planned (full GSM8K and MATH-500 on the finalists) has not been done, and at 300 items the 5-point gap has a 95%
interval of roughly 0 to 10 points.

## Retrofit: distilling S = 4 into S = 2

The retrofit trains a `LoopRetrofit` (`basil_ref.py`) on a frozen base. It holds 12,173,568 parameters: copies of the
core layers' adaLN projections and of the DiagonalWrite, plus a zero-initialised loop-index embedding (upstream's
`loop_iter_conditioning`). A fresh retrofit reproduces the checkpoint exactly. `loop_retrofit.py` trains it on KL
from the frozen S = 4 model to the S = 2 student, over the open positions of decode states from the model's own
stepwise rollouts of GSM8K *train* questions. Progress is measured as the KL on 16 held-out train questions
(2 generated blocks, fixed seeds, every pass), where the untrained retrofit scores 0.0626, with top-1 agreement 0.850.
All runs were on one Colab L4 in fp32.

**v1, streaming rollouts.** 400 steps of 64 passes, lr 5e-5 (loop embedding 5e-4), warmup 20, cosine decay. Held-out
KL rose to 0.090 by step 50 and only returned to 0.064 by step 400, tracking the learning rate as it decayed;
training KL stayed between 0.04 and 0.11 with no trend. The best checkpoint was step 0.

**v2, fixed pool of 64 decode states,** 150 steps of 16 passes, cycling the pool with no new rollouts. This removes
sampling noise, to tell "no descent direction" from "too noisy to follow":

| step | 0 | 25 | 50 | 75 | 100 | 150 |
|---|---|---|---|---|---|---|
| A, all parameters, lr 1e-5: pool KL | 0.053 | 0.025 | 0.017 | 0.013 | 0.012 | 0.011 |
| A: held-out KL | 0.0626 | 0.0636 | 0.0641 | 0.0645 | 0.0653 | 0.0657 |
| B, loop embedding only, lr 5e-5: pool KL | 0.053 | 0.049 | 0.047 | 0.047 | 0.046 | 0.046 |
| B: held-out KL | 0.0626 | 0.0692 | 0.0707 | 0.0715 | 0.0722 | 0.0725 |

Arm A memorises the pool (KL down 80%), and every step of that makes held-out KL worse. Arm B, at 49k parameters,
barely fits the pool and still moves held-out KL the wrong way. The stop rule required held-out KL at or below 0.058
by step 150; neither arm got below 0.0626, the untrained value.

**Conclusion.** For this parameter set, the checkpoint is already the best S = 2 configuration we could find. Basil
was trained with S drawn from 1 to 4 using these same adaLN and DiagonalWrite weights, so they already serve S = 2
as well as they serve S = 4, and only the loop-index embedding is new. The S = 2 deficit (5.0 pp at 300 items) is not
recoverable by retuning per-visit conditioning; closing it would take changes to the core weights themselves. The
retrofit is shelved. The cheap options are untrained S = 2 (32% cheaper per pass, about 5 points down) or the
mixed-S schedules the design lists (S = 2 early in a block's passes, S = 4 late), which need no training. Logs are in
`results/retrofit_*_train_log.jsonl`.
