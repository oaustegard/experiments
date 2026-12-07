# BM25 fusion on austegard.com site search (2026-12-07)

Deployed Shimmer model vs BM25 fused by z-score, min-max and RRF; 193 configs over the 450 site queries in `../eval/fixtures`. Weights tuned on even-numbered sample documents, reported on odd ones. No fusion config beats Shimmer alone by a margin whose CI excludes zero, and z-fusion is the worst of the three. Run: `python3 build_cache.py && python3 fuse.py ... && python3 aggregate.py`.

193 configs pooled

| family | config picked on tune half | held-out all | nav | free | reworded | Δ all vs Shimmer [95% CI] | Δ nav [95% CI] |
|---|---|---|---|---|---|---|---|
| Shimmer (deployed) | `shimmer:bm25:0` | 0.633 | 0.919 | 0.940 | 0.039 | +0.000 [+0.000, +0.000] | +0.000 [+0.000, +0.000] |
| z | `z:bm25:0.6:100` | 0.628 | 0.899 | 0.929 | 0.057 | -0.004 [-0.021, +0.014] | -0.020 [-0.050, +0.010] |
| minmax | `minmax:bm25_nostem:0.6:0` | 0.643 | 0.924 | 0.940 | 0.063 | +0.010 [-0.006, +0.028] | +0.006 [-0.025, +0.037] |
| rrf | `rrf:bm25_nostem:0.5` | 0.644 | 0.924 | 0.960 | 0.048 | +0.011 [-0.002, +0.026] | +0.006 [-0.023, +0.033] |
| bm25 alone | `bm25:bm25:0` | 0.610 | 0.859 | 0.907 | 0.064 | -0.022 [-0.045, +0.000] | -0.060 [-0.108, -0.014] |
| best for nav (tuned on nav) | `z:bm25_k09b04:0.3:0` | 0.629 | 0.896 | 0.947 | 0.043 | -0.004 [-0.014, +0.007] | -0.023 [-0.049, -0.003] |

Oracle (best config chosen on ALL queries, optimistic): rrf:bm25_nostem:0.5 0.640
