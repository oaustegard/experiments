# Loop count and GSM8K accuracy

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

The experiment plan set a stop rule for this sweep before it ran: if S = 2 came within 2 pp of S = 4 untrained,
ship S = 2 as is; if it lost 2 to 8 pp, try a retrofit (train a small set of extra weights so the model runs better
at S = 2); if it lost more, stop. S = 2 loses 5.0 pp, so the rule called for the retrofit. At 300 items the 95%
interval of that gap is roughly 0 to 10 points; a confirming run on the full GSM8K test set (1,319 items) has not
been done. The retrofit was tried and shelved; the next section has the details.

## Retrofit: distilling S = 4 into S = 2

**What was trained.** Basil is a diffusion transformer, so every layer is conditioned on the noise level sigma through
an adaLN projection: a linear map from the sigma embedding to per-channel shift, scale and gate vectors. The core
layers also share a DiagonalWrite, the gated per-channel step that writes the prelude's output back into the loop
state at every core visit (each of the S runs through layers 2 to 6). The retrofit (`LoopRetrofit` in
`basil_ref.py`, 12,173,568 parameters) holds trainable copies of the five core layers' adaLN projections and of the
DiagonalWrite, initialised to the checkpoint's values, plus a new loop-index embedding (49,408 parameters). The
embedding is added to the sigma embedding at each core visit, so a core layer can tell its first visit from its
second; the upstream Basil code has this as `loop_iter_conditioning`, switched off in the released checkpoint. Its
last layer starts at zero, so a fresh retrofit computes exactly what `Rhine-AI/basil-1b` computes. The rest of the
model stays frozen.

**How it was trained.** `loop_retrofit.py` runs the frozen model at S = 4 (the teacher) through the stepwise sampler
on GSM8K train-split questions, 8 or 16 questions in lock-step. On a random quarter of the denoise passes, the
student (S = 2, with the retrofit) runs on the same inputs, and the loss is the KL divergence from the teacher's to
the student's next-token distribution, averaged over the block's positions not yet committed. One optimizer step
covers a fixed number of such passes. Progress is measured on 16 train-split questions kept out of training: the
same KL over every denoise pass of their first 2 generated blocks, with fixed seeds. The untrained retrofit scores
0.0626 there, and the student's top token matches the teacher's at 85.0% of positions. All runs used one Colab L4 in
fp32.

**First run: fresh rollouts.** 400 optimizer steps of 64 passes each, new rollouts throughout, learning rate 5e-5
(5e-4 for the loop embedding), 20 warmup steps, cosine decay:

    python3 loop_retrofit.py --ckpt CKPT --batch 16 --accum 4 --steps 400 --lr 5e-5

Held-out KL rose to 0.090 by step 50 and returned to 0.064 by step 400, tracking the learning rate as it decayed.
Training KL stayed between 0.04 and 0.11 with no trend.

**Second run: a fixed pool.** To tell "there is no direction that helps" from "the gradient is too noisy to follow",
the trainer was given 64 decode states collected once and cycled for 150 steps of 16 passes. Two arms ran: A trains
the whole retrofit, B only the loop embedding. Before it ran, success was set as held-out KL at or below 0.058 by
step 150 (about 7% under the untrained 0.0626):

    python3 loop_retrofit.py --ckpt CKPT --batch 8 --pool 64 --gen-blocks 2 --accum 16 --steps 150 --warmup 10 \
        --lr 1e-5 --train-only all            # arm A; arm B: --lr 5e-5 --train-only loop_map

| step | 0 | 25 | 50 | 75 | 100 | 150 |
|---|---|---|---|---|---|---|
| A, whole retrofit, lr 1e-5: pool KL | 0.053 | 0.025 | 0.017 | 0.013 | 0.012 | 0.011 |
| A: held-out KL | 0.0626 | 0.0636 | 0.0641 | 0.0645 | 0.0653 | 0.0657 |
| B, loop embedding only, lr 5e-5: pool KL | 0.053 | 0.049 | 0.047 | 0.047 | 0.046 | 0.046 |
| B: held-out KL | 0.0626 | 0.0692 | 0.0707 | 0.0715 | 0.0722 | 0.0725 |

Arm A memorises the pool (its KL falls 80%), and held-out KL gets worse with every step. Arm B barely fits the pool
and still moves held-out KL the wrong way. Neither run ever scored below the untrained 0.0626.

**Conclusion.** For these parameters the checkpoint is already the best S = 2 configuration found. Basil was trained
with S drawn from 1 to 4 using these same adaLN and DiagonalWrite weights, so they already serve S = 2; only the
loop embedding is new, and it did not help. Closing the 5-point gap would take changes to the core layers' own
weights. Two options need no training. One is untrained S = 2, whose passes are 32% cheaper. The other is a mixed
schedule: S = 2 for a block's early denoise passes and S = 4 for its late ones. The mixed schedule needs a KV cache
holding a set of core slots for each S used, about 25% more cache memory than S = 4 alone. Mixed schedules are
untested. Training logs are in `results/retrofit_*_train_log.jsonl`.
