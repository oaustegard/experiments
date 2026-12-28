# exact-allpairs — the exact similarity graph of a personal corpus, and what compression loses against it

55,314 Bluesky posts, one 768-dimension EmbeddingGemma 2 vector each. Comparing every post
to every other is 1,529,791,641 distinct pairs. This experiment computes that exact graph —
the ten nearest neighbours of every post, with nothing skipped and nothing approximated —
and uses it as the ground truth that the compressed indexes behind the search pages on
this site can finally be marked against. It ships as a page that recomputes the graph on
the visitor's own GPU and checks itself while it runs.

The claim it set out to test came from Oskar: 50,000 documents at 768 dimensions is about
1.2e9 pairs and 2e12 multiply-adds, "about 20 seconds on a Mac against hours of numpy".
Both halves of that were measured: on the container's four CPU cores, and on Oskar's own
Mac, which ran the page's kernel over the whole corpus through the GPU bridge.

## Answer

A browser tab on a Mac produces the full exact top-10 graph over 55,314 × 768 vectors in **2.42 s**, <!-- @evidence[[results/gpu_timing.json#full_corpus.seconds]] --> at 971 GMAC/s, <!-- @evidence[[results/gpu_timing.json#full_corpus.gmac_per_s]] --> agreeing with the numpy graph on 0.9990 of slots. <!-- @evidence[[results/gpu_timing.json#full_corpus.agreement_with_numpy]] --> Four container vCPUs take **36.7 s**, <!-- @evidence[[results/cpu_timing.json#seconds]] --> 15× slower. <!-- @evidence[[results/gpu_timing.json#cpu_comparison.speedup_vs_cpu]] --> Both halves of the estimate were pessimistic: "hours of numpy" by 270×, "about 20 seconds on a Mac" by 10. <!-- @evidence[[results/gpu_timing.json#cpu_comparison.estimate_over_measured]] --> Nothing anywhere holds the 12.2 GB matrix.

What the exact graph buys is the measurement. The 2-bit remex configuration the Bluesky search page ships — remex is Oskar's compression library — reaches **recall@10 = 0.850** on this corpus, <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] --> against 0.913 for the same codec and width on Quora. The gap is the corpus: 99.8% of these pairs fall in a band 0.283 wide <!-- @evidence[[results/pair_distribution.json#central_998_width]] --> around a median of 0.580, <!-- @evidence[[results/pair_distribution.json#median_cosine]] --> so competing neighbours are separated by less than the quantizer's error. The same codes decide near-duplicates at precision 0.972 <!-- @evidence[[results/dedup.json#arms.remex2.precision]] --> and leave the mutual-kNN partition within 7% of the exact one. A corpus with wider spread would move every number here.

## Findings

1. **The exact all-pairs top-10 graph over 55,314 × 768 vectors takes 36.7 s on four vCPUs,** at 64.1 GMAC/s over the 2.35e12 multiply-adds of the full square. <!-- @evidence[[results/cpu_timing.json#seconds]] --><!-- @evidence[[results/cpu_timing.json#gmac_per_s]] --> Run at exactly the size the estimate named — 50,000 rows, 1,249,975,000 pairs, 1.92e12 multiply-adds, within 4% of the arithmetic it quotes — the same code takes 26.8 s. <!-- @evidence[[results/cpu_timing_50k.json#seconds]] --> "Hours of numpy" would be at least 7,200 s, so the estimate is out by a factor of 270. (Round 1, `results/cpu_timing_50k.json`)
2. **The same graph takes 2.42 s in a browser tab on a Mac: 15× faster than the four vCPUs, and 10× faster than the estimate for it.** <!-- @evidence[[results/gpu_timing.json#full_corpus.seconds]] --><!-- @evidence[[results/gpu_timing.json#cpu_comparison.speedup_vs_cpu]] --><!-- @evidence[[results/gpu_timing.json#cpu_comparison.estimate_over_measured]] --> Apple Metal 3 under Chrome 159, 971 GMAC/s, <!-- @evidence[[results/gpu_timing.json#full_corpus.gmac_per_s]] --> 128 lanes, one storage binding. Throughput climbs with n — 759, 911, 948 and 971 GMAC/s at n = 8,192, 16,384, 32,768 and 55,314 <!-- @evidence[[results/gpu_timing.json#runs.0.gmac_per_s]] --><!-- @evidence[[results/gpu_timing.json#runs.1.gmac_per_s]] --> — so the small sizes are bound by dispatch and readback rather than by arithmetic. The job took 9.2 s end to end <!-- @evidence[[results/gpu_timing.json#job_total_seconds]] --> against 2.42 s of compute, the rest being the 170 MB vector download: at this corpus size, moving the data costs more than comparing it. (Round 2, `results/gpu_timing.json`)
3. **The 2-bit configuration the shipped Bluesky search page uses recovers 0.850 of the exact top-10** <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] --> and puts the exact nearest neighbour first for 0.822 of rows, <!-- @evidence[[results/approx_arms.json#arms.remex2.top1_exact]] --> with every corpus row used as its own query. This is that configuration — remex, 2 bits, seed 42, rht rotation, corpus mean — re-run on the vectors available in R2, not a read of the page's own codes, which are built from document-prompt embeddings this experiment does not have. The ladder at the same k: 1 bit 0.708, <!-- @evidence[[results/approx_arms.json#arms.remex1.recall@10]] --> 4 bits 0.954, <!-- @evidence[[results/approx_arms.json#arms.remex4.recall@10]] --> int8 0.9993. <!-- @evidence[[results/approx_arms.json#arms.int8.recall@10]] --> (Round 1, `results/approx_arms.json`)
4. **Half precision is not exact either: f16 storage costs 0.0024 of the top-10,** recall@10 0.9976. <!-- @evidence[[results/approx_arms.json#arms.f16.recall@10]] --> A page that halves its download by shipping f16 vectors and calls the result exact is wrong about 1 neighbour slot in 420. This experiment's page ships fp32 and splits it across several storage bindings instead (finding 11). (Round 1, `results/approx_arms.json`)
5. **The same codec is good at near-duplicates while being mediocre at neighbours.** Deciding "cos ≥ 0.90" from 2-bit codes finds 3,058 of the 3,069 true pairs <!-- @evidence[[results/dedup.json#arms.remex2.true_positives]] --> with 89 false positives <!-- @evidence[[results/dedup.json#arms.remex2.false_positives]] --> out of 1.53 billion: recall 0.996, precision 0.972. <!-- @evidence[[results/dedup.json#arms.remex2.precision]] --> Near-duplicates sit far outside the bulk of the distribution, so a coarse code separates them; top-10 neighbours sit inside it, where the gaps between candidates are smaller than the quantizer's error. (Round 1, `results/dedup.json`)
6. **The corpus explains the recall, more than the codec does.** Over all 1,529,791,641 pairs <!-- @evidence[[results/pair_distribution.json#pairs]] --> the median cosine is 0.580, <!-- @evidence[[results/pair_distribution.json#median_cosine]] --> the 0.1th percentile 0.447 <!-- @evidence[[results/pair_distribution.json#p001_cosine]] --> and the 99.9th 0.730 <!-- @evidence[[results/pair_distribution.json#p999_cosine]] --> — 99.8% of every pair in the corpus inside a band 0.283 wide. <!-- @evidence[[results/pair_distribution.json#central_998_width]] --> Only 3,069 pairs reach 0.90. <!-- @evidence[[results/pair_distribution.json#edges_above_tau]] --> Candidates for a row's tenth neighbour are routinely within 0.005 of each other there, which a 2-bit code cannot resolve, while 0.58 against 0.95 is easy for it. (Round 1, `results/pair_distribution.json`)
7. **The mutual-kNN partition degrades more slowly than the ranked list.** At k=10 the exact mutual graph has 105,958 edges <!-- @evidence[[results/structure.json#exact.edges]] --> and 6,094 components; <!-- @evidence[[results/structure.json#exact.components]] --> the 2-bit graph keeps 0.862 of those edges <!-- @evidence[[results/structure.json#arms.remex2.edge_recall]] --> and yields 6,497 components, <!-- @evidence[[results/structure.json#arms.remex2.components]] --> 6.6% more, with the giant component 0.8% smaller. 14% of the neighbour relations move and the partition shifts by a third as much, so a compressed index for a clustering job should be scored on the partition it produces rather than on recall@k. (Round 1, `results/structure.json`)
8. **Every arm percolates between the same two k.** The exact mutual-kNN graph's largest component is 231 at k=3 and 32,207 at k=5; the 2-bit graph goes 143 → 30,916, and fp32, f16, int8 and remex at 1, 2 and 4 bits all make the jump in that same step. The sweep is k ∈ {1, 2, 3, 5, 10}, so "between 3 and 5" is the finest resolution available — k=4 was not run. Below percolation the arms do separate: the 2-bit giant component is 143 against 231, though both counts are small enough that the 38% reads larger than it is. (Round 1, `results/structure.json` `k_sweep`)
9. **Exactness in f32 has its own floor.** Against a float64 reference on 512 random rows, the f32 graph's ordered top-10 agrees 0.9980 <!-- @evidence[[results/verify_f64.json#ordered_agreement]] --> and its sets 0.9996, <!-- @evidence[[results/verify_f64.json#set_agreement]] --> with scores within 1.6e-06. <!-- @evidence[[results/verify_f64.json#max_abs_score_error_vs_f64]] --> On this corpus and at this k, then, a recall measured against an f32 ground truth carries about 4e-4 of slack in the set and 2e-3 in the order. Whether that holds elsewhere was not tested. (Round 1, `results/verify_f64.json`)
10. **webgpu-kit's `knnWGSL` asks for more workgroup memory than a default WebGPU device grants, and the failure is quiet.** At d=768, K=11 and 256 lanes it needs 36,864 B against the default limit of 16,384. `createComputePipeline` does not throw: it returns an invalid pipeline, Chromium logs the reason as a console *warning*, and every dispatch that uses it is dropped, so the output buffer stays zeroed and the page appears to run — this draft's first page run verified at 0% agreement for that reason. Request `maxComputeWorkgroupStorageSize` from the adapter alongside the buffer limits, pick the largest power-of-two workgroup that fits what is granted (`QB*d*4 + 8*WG*K + 8*WG` bytes — 128 lanes and 24,576 B where 32 KB is granted), and wrap the call in `pushErrorScope("validation")` so it raises. (Round 1, `web/knn.js`)
11. **A corpus larger than one storage binding is run in windows, merged on the CPU.** 55,314 × 768 fp32 is 169.9 MB against a 128 MiB default binding, so the page sizes doc windows to the device's own limit and merges the per-window top-k lists in JavaScript. The Mac that ran the full corpus never needed it: Metal grants a 4,294,967,292 B binding, <!-- @evidence[[results/gpu_timing.json#limits.maxStorageBufferBindingSize]] --> so all 55,314 rows went in one window. <!-- @evidence[[results/gpu_timing.json#full_corpus.windows]] --> The multi-window path is therefore verified only by construction: forcing three windows over a corpus that fits in one returns the same top-10 as a single window and matches a float64 reference on 8 random rows. A device that really holds to the 128 MiB default has not run it. (Round 1, `web/knn.js`)

## Method

**Corpus.** 55,314 post snippets from Oskar's *Artificial (and real) Intelligence* Bluesky
list — the corpus behind `embeddinggemma2-webgpu-tail`'s search page — embedded with
EmbeddingGemma 2 (q4 ONNX), 768 dimensions, unit norm. The vectors are the `gpu_posts`
split of the R2 set `embeddings/bsky-ai-list/embeddinggemma-2-q4/query-targets-v1`, so
nothing was re-encoded. They are query-prompt embeddings of post text; the shipped index
stores document-prompt embeddings of the same posts, which are not in R2. The arms below
therefore reproduce the shipped codec and its configuration rather than reading its codes,
and every recall number is a property of that configuration on these vectors.

**Ground truth.** `run/exact_knn.py` streams row tiles of 1,024 through an OpenBLAS sgemm,
excludes the diagonal and keeps top-10 per row; the n×n matrix is never allocated.
`run/verify_f64.py` recomputes 512 random rows in float64 and compares.
`run/exact_edges.py` makes a second streaming pass that counts every distinct pair into a
2,000-bin histogram and collects the pairs at or above cos 0.90, asserting that it counted
exactly n(n−1)/2 pairs.

**Arms.** `run/approx_arms.py` scores every corpus row as its own query, fp32 on the query
side and compressed on the corpus side, which is how the pages work: remex at 1, 2 and 4
bits (`search_batch`, ADC scoring against the codes with no full-precision rerank, remex
2.2.1 against the index's 2.1.0), per-vector symmetric int8, and float16. Metric:
|exact top-10 ∩ arm top-10| / 10, averaged over all 55,314 rows, plus the rate at which the
arm's first result is the exact first result. The Quora comparison in the Answer is
`emeans-residual`'s 0.913 for remex 2-bit with a single corpus mean on 100,000
EmbeddingGemma 2 vectors at the same d — the same estimator as here (METHODS.md, "Residual
codes against K k-means centroids").

**Structure.** `run/structure.py` builds the mutual-kNN graph (i and j each in the other's
top-k), unions it, and reports components, the giant component and the edge recall and
precision of each arm against the exact edge set, swept over k ∈ {1, 2, 3, 5, 10}.
`run/dedup.py` turns each arm into a near-duplicate detector at cos ≥ 0.90 by taking a
50-deep window per row and keeping what it scores above the threshold; it asserts the 50th
score is below the threshold for every row, so no qualifying pair can sit outside the
window.

**Page.** `web/` computes the same exact graph on the visitor's GPU with webgpu-kit v0.8.0's
`knnWGSL` (vendored, unmodified), fp32 vectors fetched from R2 by HTTP range request. k+1
neighbours are taken and the row itself dropped, which avoids editing the kernel's
self-exclusion. The page checks itself two ways: a float64 reference for 8 random rows
computed in JavaScript in the page, and — on a full-corpus run — agreement with the numpy
graph it downloads.

**GPU timing.** `run/bridge_job.js` runs through the hub's GPU bridge: a tab on Oskar's Mac
claims the job, imports the page's own `knn.js` from jsDelivr, fetches the vectors and the
numpy graph from R2, and times n = 8,192, 16,384, 32,768 and 55,314 with `performance.now()`
around dispatch and readback. The full-corpus run is checked against the numpy graph it
downloaded. In the container the page runs on SwiftShader, a software rasterizer, which is
good for correctness and says nothing about speed, so every GPU number here is from the Mac
and every CPU number from the container's four vCPUs.

**Not measured.** A GPU with the 128 MiB default storage binding, which is the device the
windowing path exists for; and any GPU other than this one Mac.

## Log

### Round 1 — 2026-12-28

Asked: build the exact all-pairs structure over one of Oskar's own corpora on WebGPU and
measure how far approximate retrieval misses it; verify the "20 s on a Mac vs hours of
numpy" estimate rather than repeating it.

Corpus choice: of the eight sets in the R2 embedding store, six are BEIR benchmarks. The
`bsky-ai-list` set is the only personal corpus, and its `gpu_posts` split (55,314 × 768
fp32, unit norm) is both large enough for exactness to be a question and the corpus behind
a shipped approximate index.

What ran, in order: exact graph on CPU (36.7 s at 55,314 rows, 26.8 s at the 50,000 the
estimate named), float64 verification (0.9996 set agreement), the five approximate arms
over all 55,314 rows as queries, the streaming histogram and τ=0.90 edge list (25.5 s,
3,069 edges), the mutual-kNN structure with a k sweep, the near-duplicate decision test,
then the page.

| arm | bytes / post | recall@10 | top-1 exact | mutual edge recall |
|---|---:|---:|---:|---:|
| fp32 | 3,072 | 1.000 | 1.000 | 1.000 |
| float16 | 1,536 | 0.9976 | 0.9941 | 0.997 |
| int8 | 772 | 0.9993 | 0.9988 | 0.999 |
| remex 4-bit | 392 | 0.954 | 0.946 | 0.959 |
| **remex 2-bit (shipped configuration)** | **200** | **0.850** | **0.822** | **0.862** |
| remex 1-bit | 104 | 0.708 | 0.666 | 0.713 |

Prediction before running: the 2-bit arm would land near 0.913, the figure
`emeans-residual` reports for the same width and estimator on 100,000 Quora vectors. It
came in 6.3 points lower, and the pair histogram says why — 96.5% of all pairs here are
above cos 0.5, with a median of 0.580 and a 99.9th percentile of 0.730.

Two failures cost time. `knnWGSL` would not run: at d=768, K=11 and 256 lanes it wants
36,864 B of workgroup memory against a 16,384 B default, Chromium reports that as a console
warning rather than an exception, and the page then looked like it ran and verified at 0%
agreement. Sizing the workgroup to the device's granted limit, and wrapping pipeline
creation in an error scope, fixed it. The first streaming histogram also counted the pairs
inside each tile's leading square twice; the `assert total == n(n−1)/2` in
`exact_edges.py` is there because of that.

A fresh-eyes read of this writeup before publishing caught three claims that overstated
what had been measured: the Answer had turned "6.6% more components" into "6.6% of the
partition lost", the finding on the shipped 2-bit configuration described the page's own
codes rather than a reproduction of that configuration, and the finding on windowing said
the page runs the whole corpus when only the mechanism had been checked. All three are corrected above.

The GPU bridge was unreachable for most of the session (`bridge` reported no tab since
2026-12-21), so every number in this round is CPU, and `run/bridge_job.js` went into the
queue as `allpairs-1`.

### Round 2 — 2026-12-28, the GPU number

A tab opened on Oskar's Mac, claimed `allpairs-1` and finished in 9.2 s wall clock, 2.42 s
of it compute.

| n | pairs | ms | GMAC/s | windows |
|---:|---:|---:|---:|---:|
| 8,192 | 33,550,336 | 67.9 | 759 | 1 |
| 16,384 | 134,209,536 | 226.4 | 911 | 1 |
| 32,768 | 536,854,528 | 869.8 | 948 | 1 |
| **55,314** | **1,529,791,641** | **2,421.1** | **971** | **1** |

Apple Metal 3, Chrome 159, 128 lanes at 24,576 B of workgroup memory, a 4 GB storage
binding. The full run agrees with the numpy graph on 0.9990 of neighbour slots — the same
order as the f32-against-f64 slack in finding 9, which is what two independent exact f32
implementations should disagree by in a band this crowded, and row 0's ten neighbours come
back identical.

Prediction against measurement: the estimate under test said "about 20 seconds on a Mac
against hours of numpy". Scaled to the 50,000 rows it named, the Mac takes 1.98 s and the
container's CPU 26.8 s. Both halves were pessimistic, and the ratio between them — 15×, not
the thousandfold the pairing of "seconds" with "hours" implies — is the part worth keeping:
a GPU is the difference between a coffee and a wait, not between possible and impossible, at
a scale where numpy is already fine.
