# pplx-pool-remex — plan and pre-registered predictions

Written 2026-12-10, before any pooled pplx number was seen.

## Question

Oskar, 2026-12-09: did the pplx-embed-v2-late index work try token pooling, and is the model worth revisiting?
It did not: `pplx-embed-v2-quant` compared remex bit widths, PLAID residuals and dimension truncation only.
`lateon-pool-remex` (2026-11-12) then found on LateOn that half the tokens at 2 bits beat every token at 1 bit
(+0.012 SciFact, +0.008 NFCorpus, intervals clear of zero, 16% fewer bytes).

Two things suggest pplx gains at least as much:

1. Its last bit cost more. `pplx-embed-v2-quant` measured −0.015 to −0.021 nDCG@10 for 2 → 1 bit on SciFact
   (LateOn: −0.010). That run scored codes as q·decode(x), which `lateon-pool-remex` ERRORS.md #2 found
   understates 1-bit codes by about 0.03 on LateOn, so the pplx 1-bit cost must be measured again through
   `RemexIndex` search before the comparison means anything.
2. Its tokens are more redundant. Two random tokens average cosine 0.89; the mean token is 94.5% of a token's
   length (LateOn: 0.972 mean length, centered). Ward pooling merges near-duplicates first.

## Arms

`bench.py`: LateOn round 3's arms (`none` at 1/2/4/8 bits, pool factor 2 at 2/4, pool factor 4 at 2/4/8, all
`RemexIndex(similarity="maxsim", center=True)`, seeds 42/1/2/3), plus pool factor 2 at 1 bit and the three
token sets in float32 with exact MaxSim. SciFact and NFCorpus, encoded in float32 on Kaggle T4
(`encode_job.py`) at the model card's settings.

## Predictions

| # | quantity | prediction |
|---|---|---|
| P1 | unpooled fp32, SciFact | 0.780 ± 0.003 (CPU encode of 2026-10-10: 0.7802) |
| P2 | none 2-bit − none 1-bit, RemexIndex search, SciFact | −0.020 to −0.005 below 2-bit, i.e. +0.005 to +0.020 |
| P3 | st pf2 fp32 − none fp32 | −0.005 to +0.003 on both corpora |
| P4 | st pf2 2-bit − none 1-bit | +0.005 to +0.020, interval clear of zero on SciFact |
| P5 | st pf4 4-bit − none 1-bit | −0.005 to +0.015 |
| P6 | tokens per doc after pool factor 2 / 4 | 50% / 25% of unpooled (the library's factor is exact up to rounding) |

## What would change the plan

If P1 misses by more than 0.005, the GPU encode differs from the CPU one: compare a sample against a CPU encode
before benching. If unpooled 2 → 1 bit costs under 0.005 through RemexIndex, pooling has little to recover and
the answer is "1-bit unpooled is enough".
