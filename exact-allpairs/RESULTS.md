# exact-allpairs — the exact similarity graph of a personal corpus, and what compression loses against it

55,314 Bluesky posts, one 768-dimension EmbeddingGemma 2 vector each. Comparing every
post to every other is 1,529,791,641 distinct pairs. The claim this started from was that
a corpus this size needs a GPU — about 20 seconds on a Mac against *hours* of numpy — and
that having the exact graph is worth the trouble because every approximate index can then
be marked against it.

## Answer

The exact graph is cheap and the GPU is not what makes it cheap. Four container vCPUs produce the full exact top-10 graph over 55,314 × 768 vectors in **36.7 s** <!-- @evidence[[results/cpu_timing.json#seconds]] --> — 64 GMAC/s of ordinary OpenBLAS sgemm — so "hours of numpy" is wrong by about two orders of magnitude, and a browser tab is a convenience rather than a necessity at this scale. A second streaming pass counts all 1,529,791,641 pairs <!-- @evidence[[results/pair_distribution.json#pairs]] --> into a histogram in 25.5 s. <!-- @evidence[[results/pair_distribution.json#seconds]] --> Neither pass ever holds the 12.2 GB matrix.

What the exact graph buys is the measurement. On this corpus the 2-bit remex codes the Bluesky search page ships reach **recall@10 = 0.850** against it, <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] --> well below the 0.91–0.94 the same codec scores on Quora — because 99.9% of these pairs sit between cos 0.33 and 0.730 <!-- @evidence[[results/pair_distribution.json#p999_cosine]] --> and the ranking signal lives inside a band narrower than the quantizer's error. The same codes decide "is this pair a near-duplicate" at precision 0.972 <!-- @evidence[[results/dedup.json#arms.remex2.precision]] --> and lose only 6.6% of the mutual-kNN partition. A corpus with wider spread would move every number here.

## Findings

1. **The exact all-pairs top-10 graph over 55,314 × 768 vectors takes 36.7 s on four vCPUs,** at 64.1 GMAC/s over the 2.35e12 multiply-adds of the full square. <!-- @evidence[[results/cpu_timing.json#seconds]] --><!-- @evidence[[results/cpu_timing.json#gmac_per_s]] --> The estimate this experiment set out to test — 50,000 documents at 768 dimensions being "about 20 seconds on a Mac against hours of numpy" — has the GPU number plausible and the CPU number wrong: scaled to 50,000 rows the same code takes about 30 s. The hub's own note from an earlier job (65k × 256: 18.0 s on the iPhone GPU against 17.9 s on the 4 vCPUs) already said this and was not believed. (Round 1, `results/cpu_timing.json`)
2. **The 2-bit codes behind the shipped Bluesky search page recover 0.850 of the exact top-10** <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] --> and put the exact nearest neighbour first for 0.822 of rows, <!-- @evidence[[results/approx_arms.json#arms.remex2.top1_exact]] --> with every corpus row used as its own query. The ladder at the same k: 1 bit 0.708, <!-- @evidence[[results/approx_arms.json#arms.remex1.recall@10]] --> 4 bits 0.954, <!-- @evidence[[results/approx_arms.json#arms.remex4.recall@10]] --> int8 0.9993. <!-- @evidence[[results/approx_arms.json#arms.int8.recall@10]] --> (Round 1, `results/approx_arms.json`)
3. **Half precision is not exact either: f16 storage costs 0.0024 of the top-10,** recall@10 0.9976. <!-- @evidence[[results/approx_arms.json#arms.f16.recall@10]] --> A page that halves its download by shipping f16 vectors and calls the result exact is wrong about 1 neighbour slot in 420. This experiment's page ships fp32 and windows it across storage bindings for that reason. (Round 1, `results/approx_arms.json`)
4. **The same codec is good at near-duplicates and mediocre at neighbours.** Deciding "cos ≥ 0.90" from 2-bit codes finds 3,058 of the 3,069 true pairs <!-- @evidence[[results/dedup.json#arms.remex2.true_positives]] --> with 89 false positives <!-- @evidence[[results/dedup.json#arms.remex2.false_positives]] --> out of 1.53 billion: recall 0.996, precision 0.972. <!-- @evidence[[results/dedup.json#arms.remex2.precision]] --> Near-duplicates sit far outside the bulk of the distribution, so a coarse code separates them; top-10 neighbours sit inside it, where the gaps between candidates are smaller than the quantizer's error. (Round 1, `results/dedup.json`)
5. **The reason is the corpus, not the codec.** Over all 1,529,791,641 pairs <!-- @evidence[[results/pair_distribution.json#pairs]] --> the median cosine is 0.580, <!-- @evidence[[results/pair_distribution.json#median_cosine]] --> the 99th percentile 0.687 <!-- @evidence[[results/pair_distribution.json#p99_cosine]] --> and the 99.9th 0.730. <!-- @evidence[[results/pair_distribution.json#p999_cosine]] --> Only 3,069 pairs reach 0.90. <!-- @evidence[[results/pair_distribution.json#edges_above_tau]] --> A quantizer accurate to ±0.02 absolute is useless for separating candidates 0.005 apart and ample for separating 0.58 from 0.95. (Round 1, `results/pair_distribution.json`)
6. **The mutual-kNN partition survives compression much better than recall@10 suggests.** At k=10 the exact mutual graph has 105,958 edges <!-- @evidence[[results/structure.json#exact.edges]] --> and 6,094 components; <!-- @evidence[[results/structure.json#exact.components]] --> the 2-bit graph keeps 0.862 of those edges <!-- @evidence[[results/structure.json#arms.remex2.edge_recall]] --> yet yields 6,497 components, <!-- @evidence[[results/structure.json#arms.remex2.components]] --> 6.6% more, with the giant component 0.8% smaller. Judge a compressed index for a clustering job by the partition it produces, not by its recall@k. (Round 1, `results/structure.json`)
7. **The percolation point is identical under every arm.** The mutual-kNN graph's largest component goes 231 at k=3 to 32,207 at k=5 for exact fp32, and 143 → 30,916 for 2-bit codes: the transition sits between the same two k for fp32, f16, int8 and remex at 1, 2 and 4 bits. Where the arms separate is below percolation, where the 2-bit giant component is 38% smaller than the exact one. (Round 1, `results/structure.json` `k_sweep`)
8. **Exactness in f32 has its own floor.** Against a float64 reference on 512 random rows, the f32 graph's ordered top-10 agrees 0.9980 <!-- @evidence[[results/verify_f64.json#ordered_agreement]] --> and its sets 0.9996, <!-- @evidence[[results/verify_f64.json#set_agreement]] --> with scores within 1.6e-06. <!-- @evidence[[results/verify_f64.json#max_abs_score_error_vs_f64]] --> Any recall measured against an f32 ground truth carries that 4e-4 of slack. (Round 1, `results/verify_f64.json`)
9. **webgpu-kit's `knnWGSL` needs 24–36 KB of workgroup memory at d=768 and will not compile on a default device.** At K=11 and 256 lanes it asks for 36,864 B against the WebGPU default of 16,384. The page picks the largest power-of-two workgroup that fits `maxComputeWorkgroupStorageSize` (128 lanes, 24,576 B where 32 KB is granted) and requests that limit explicitly. Without the request the pipeline fails validation and every dispatch silently produces nothing. (Round 1, `web/knn.js`)
10. **The page runs the whole corpus without a storage binding big enough to hold it.** 55,314 × 768 fp32 is 169.9 MB against a 128 MiB default binding, so the corpus is read in windows that fit the device's limit and the per-window top-k lists are merged on the CPU; the merge was verified by forcing three windows over a corpus that fits in one and getting the same answer. (Round 1, `web/knn.js`)

## Method

**Corpus.** 55,314 post snippets from Oskar's *Artificial (and real) Intelligence* Bluesky
list — the corpus behind `embeddinggemma2-webgpu-tail`'s search page — embedded with
EmbeddingGemma 2 (q4 ONNX), 768 dimensions, unit norm. The vectors are the `gpu_posts`
split of the R2 set `embeddings/bsky-ai-list/embeddinggemma-2-q4/query-targets-v1`, so
nothing was re-encoded. These are query-prompt embeddings of post text; the shipped index
stores document-prompt embeddings of the same posts, so the arms below reproduce its
codec and configuration (remex 2 bits, seed 42, rht rotation, corpus mean) rather than
reading its codes.

**Ground truth.** `run/exact_knn.py` streams row tiles of 1,024 through an OpenBLAS sgemm,
excludes the diagonal and keeps top-10 per row; the n×n matrix is never allocated.
`run/verify_f64.py` recomputes 512 random rows in float64 and compares.
`run/exact_edges.py` makes a second streaming pass that counts every distinct pair into a
2,000-bin histogram and collects the pairs at or above cos 0.90, asserting that it counted
exactly n(n−1)/2 pairs.

**Arms.** `run/approx_arms.py` scores every corpus row as its own query, fp32 on the query
side and compressed on the corpus side, which is how the pages work: remex at 1, 2 and 4
bits (`search_batch`, pure ADC, no rerank), per-vector symmetric int8, and float16.
Metric: |exact top-10 ∩ arm top-10| / 10, averaged over all 55,314 rows, plus the rate at
which the arm's first result is the exact first result.

**Structure.** `run/structure.py` builds the mutual-kNN graph (i and j each in the other's
top-k), unions it, and reports components, the giant component and the edge recall and
precision of each arm against the exact edge set, swept over k ∈ {1, 2, 3, 5, 10}.
`run/dedup.py` turns each arm into a near-duplicate detector at cos ≥ 0.90 by taking a
50-deep window per row and keeping what it scores above the threshold; it asserts the
50th score is below the threshold for every row, so no qualifying pair can sit outside
the window.

**Page.** `web/` computes the same exact graph on the visitor's GPU with webgpu-kit v0.8.0's
`knnWGSL` (vendored, unmodified), fp32 vectors fetched from R2 by HTTP range request. k+1
neighbours are taken and the row itself dropped, which avoids editing the kernel's
self-exclusion. The page checks itself two ways: a float64 reference for 8 random rows
computed in JavaScript in the page, and — on a full-corpus run — agreement with the numpy
graph it downloads. Correctness was confirmed on SwiftShader in the container; SwiftShader
says nothing about speed.

**Not measured.** Wall clock on real GPU hardware. The GPU bridge had no tab open for the
six days to 2026-12-28, so `run/bridge_job.js` is written and queued rather than run; the
numbers above are the container's four vCPUs and the page's own self-check.

## Log

### Round 1 — 2026-12-28

Asked: build the exact all-pairs structure over one of Oskar's own corpora on WebGPU and
measure how far approximate retrieval misses it; verify the "20 s on a Mac vs hours of
numpy" estimate rather than repeating it.

Corpus choice: of the eight sets in the R2 embedding store, six are BEIR benchmarks. The
`bsky-ai-list` set is the only personal corpus, and its `gpu_posts` split (55,314 × 768
fp32, unit norm) is both large enough for exactness to be a question and the corpus behind
a shipped approximate index. Its document-side vectors are not in R2 — only the 2-bit codes
in the repo — so the arms reproduce the shipped configuration instead of reading it.

What ran, in order: exact graph on CPU (36.7 s), float64 verification (0.9996 set
agreement), the five approximate arms over all 55,314 rows as queries, the streaming
histogram and τ=0.90 edge list (25.5 s, 3,069 edges), the mutual-kNN structure with a k
sweep, the near-duplicate decision test, then the page.

| arm | bytes / post | recall@10 | top-1 exact | mutual edge recall |
|---|---:|---:|---:|---:|
| fp32 | 3,072 | 1.000 | 1.000 | 1.000 |
| float16 | 1,536 | 0.9976 | 0.9941 | 0.997 |
| int8 | 772 | 0.9993 | 0.9988 | 0.999 |
| remex 4-bit | 392 | 0.954 | 0.946 | 0.959 |
| **remex 2-bit (shipped)** | **200** | **0.850** | **0.822** | **0.862** |
| remex 1-bit | 104 | 0.708 | 0.666 | 0.713 |

Prediction before running: the 2-bit arm would land near 0.91, the figure `emeans-residual`
reports for the same width on Quora. It came in 6 points lower, and the pair histogram says
why — this corpus is far more anisotropic than Quora, with 96.5% of all pairs above cos 0.5
and a 99.9th percentile of 0.73.

Two things cost time. `knnWGSL` would not compile: at d=768, K=11 and 256 lanes it wants
36,864 B of workgroup memory against a 16,384 B default, and Chromium reports this as a
warning while every later dispatch produces a buffer of zeros — the page looked like it ran
and verified at 0% agreement. Sizing the workgroup to the device's granted limit fixed it.
The first streaming histogram also counted the pairs inside each tile's leading square
twice; the `assert total == n(n−1)/2` in `exact_edges.py` is there because of it.

The GPU bridge was unreachable all session (`bridge` reports no tab since 2026-12-21), so
the headline comparison is CPU-only and `run/bridge_job.js` waits in the queue.
