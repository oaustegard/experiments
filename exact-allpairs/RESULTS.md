# exact-allpairs — the exact similarity graph of a personal corpus, what compression loses against it, and how far apart it puts two posts

55,314 Bluesky posts, one 768-dimension EmbeddingGemma 2 vector each. Comparing every post
to every other is 1,529,791,641 distinct pairs. This experiment computes that exact graph —
the ten nearest neighbours of every post, with nothing skipped and nothing approximated —
and uses it for two things: as the ground truth that the compressed indexes behind the
search pages on this site can finally be marked against, and as an object to measure the
shape of. It ships as two pages: one recomputes the graph on the visitor's own GPU and
checks itself while it runs, the other walks the finished graph from one post to another, where a path exists.

The claim it set out to test came from Oskar: 50,000 documents at 768 dimensions is about
1.2e9 pairs and 2e12 multiply-adds, "about 20 seconds on a Mac against hours of numpy".
Both halves of that were measured: on the container's four CPU cores, and on Oskar's own
Mac, which ran the page's kernel over the whole corpus through the GPU bridge. Round 3 then
asked how far apart two posts are in the graph the GPU produced, and whether a walk between
them is worth reading.

## Answer

A browser tab on a Mac builds this corpus's exact top-10 graph in **2.42 s** of compute, in a 9.2 s job whose remainder is the vector download; four container vCPUs take 36.7 s. <!-- @evidence[[results/gpu_timing.json#full_corpus.seconds]] --> The estimate under test, 20 seconds on a Mac against hours of numpy, is out 10× one way and 270× the other.

The exact graph makes a compressed index measurable: the 2-bit configuration the Bluesky search page ships (re-run here, not read off its own codes) recovers **0.850** of the exact top ten, against 0.913 on Quora. <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] -->

The graph is also long. With an edge only where both posts picked each other, two posts in its connected body (86% of rows) sit a median **10 hops** apart, exact over 2.28 billion ordered pairs, and 25.5% of corpus pairs have no path at all. <!-- @evidence[[results/hop_distance.json#median_hops]] --><!-- @evidence[[results/hop_distance.json#p_random_corpus_pair_unreachable]] --> The same degrees rewired at random give a sampled 7: of the 5.2 hops between the naive log n / log k ≈ 4.8 and the measured 10, reciprocity (4.33 neighbours a post, not ten) accounts for 2.2 and geometry for 3.0. Read it as "either picked the other" and the median is 5, mean 4.58, where that 4.8 lands. `walk/` walks it. Another corpus or edge rule moves every number here.

## Findings
1. **Two posts of this corpus are a median 10 hops apart in its mutual-10NN graph, and the distribution is tight.** <!-- @evidence[[results/hop_distance.json#median_hops]] --> Exact, not sampled: one breadth-first search from each of the 47,733 posts <!-- @evidence[[results/hop_distance.json#giant_component]] --> in the graph's one connected body, 2,278,391,556 ordered pairs, <!-- @evidence[[results/hop_distance.json#ordered_pairs_counted]] --> 412 s of scipy. <!-- @evidence[[results/hop_distance.json#bfs_seconds]] --> Mean 9.77, <!-- @evidence[[results/hop_distance.json#mean_hops]] --> p10 7, p90 12, <!-- @evidence[[results/hop_distance.json#p10_hops]] --><!-- @evidence[[results/hop_distance.json#p90_hops]] --> p99 15: <!-- @evidence[[results/hop_distance.json#p99_hops]] --> 70.6% of all pairs are 8 to 11 hops apart. Diameter 26, radius 16. <!-- @evidence[[results/hop_distance.json#diameter_giant]] --><!-- @evidence[[results/hop_distance.json#radius_giant]] --> (Round 3, `results/hop_distance.json`)
2. **The right null for a kNN graph is its own degree sequence rewired, and against that null the geometry is worth 1.43× on the median.** Requiring reciprocity cuts the mean degree inside the connected body to 4.33 <!-- @evidence[[results/hop_distance.json#mean_degree_giant]] --> rather than the 10 the name suggests, so the log(55,314)/log(10) ≈ 4.8 that a 10-regular random graph gives is the wrong comparison. That body holds 103,369 of the graph's 105,958 mutual edges, <!-- @evidence[[results/hop_distance.json#giant_edges]] --> with 2,589 outside it, <!-- @evidence[[results/hop_distance.json#edges_outside_giant]] --> so pairing the whole-graph edge count with the giant's node count would read 4.44 instead. A Maslov–Sneppen double-edge swap over those 103,369 edges (2,066,719 accepted swaps across 20 passes, <!-- @evidence[[results/null_rewire.json#swaps_accepted]] --> every node's degree asserted unchanged <!-- @evidence[[results/null_rewire.json#degree_sequence_preserved]] -->) gives median 7 and mean 7.25 <!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.median_hops]] --><!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.mean_hops]] --> from 2,000 sampled sources. <!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.sources]] --> So of the 5.2 hops between the naive 4.8 and the measured 10, the degree sequence accounts for about 2.2 and the geometry for about 3.0, a 1.43× median ratio <!-- @evidence[[results/null_rewire.json#median_ratio_real_over_null]] --> on top of a 1.46× one. Two caveats on the null: it is a single realization, not an ensemble, so there is no spread around the 7; and its own giant component is 47,509 nodes in 109 pieces <!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.giant_component]] --><!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.components]] --> (degrees are preserved node by node, which does not keep every node in one body), and its longest sampled path is 14 <!-- @evidence[[results/null_rewire.json#arms.degree_preserving_null.max_hops]] --> against the real graph's exact diameter of 26, which makes the 1.86× on diameter an upper bound rather than a measurement. (Round 3, `results/null_rewire.json`)

3. **One top-10 list is three graphs, and which one you walk changes the path length more than the geometry does.** From the same index: mutual (both must pick) has 105,958 edges, holds 86.3% of rows in one body and runs a median 10 hops, with 25.5% of blind corpus pairs having no path at all; <!-- @evidence[[results/walk_graphs.json#arms.mutual.p_random_corpus_pair_unreachable]] --> union (either picks) has 447,182 edges, <!-- @evidence[[results/walk_graphs.json#arms.union.edges]] --> 99.9% of rows <!-- @evidence[[results/walk_graphs.json#arms.union.giant_fraction]] --> and a median 5; <!-- @evidence[[results/walk_graphs.json#arms.union.median_hops]] --> following out-edges only gives a median 7 with 8.5% unreachable. <!-- @evidence[[results/walk_graphs.json#arms.directed.median_hops]] --><!-- @evidence[[results/walk_graphs.json#arms.directed.p_random_corpus_pair_unreachable]] --> Those three medians come from 1,500 sampled sources each; <!-- @evidence[[results/walk_graphs.json#arms.union.sources]] --> the page's own check over 4,000 random pairs reproduces the mutual 10 and the union 5. The union graph's median 5 and mean 4.58 <!-- @evidence[[results/walk_graphs.json#arms.union.mean_hops]] --> land on the ≈4.8 the naive null predicted for the mutual graph, by two errors cancelling: union's mean degree of 16.2 alone predicts 3.9, and its geometry adds 1.17× on top. Nothing separates these three numbers but the edge rule. (Round 3, `results/walk_graphs.json`)
4. **The corpus's most isolated posts are image descriptions, not unusual ideas.** Ranking every row by the cosine to its tenth neighbour (median 0.739, <!-- @evidence[[results/lonely_alttext.json#tenth_neighbour_cosine.p50]] --> minimum 0.596 <!-- @evidence[[results/lonely_alttext.json#tenth_neighbour_cosine.min]] -->), 62.3% of the 200 loneliest rows carry image alt text <!-- @evidence[[results/lonely_alttext.json#arms.loneliest.has_alt_text_fraction]] --> against 8.0% of 200 drawn at random — 199 of each arm still fetched from Bluesky, <!-- @evidence[[results/lonely_alttext.json#arms.loneliest.fetched]] --> the rest deleted: <!-- @evidence[[results/lonely_alttext.json#arms.random.has_alt_text_fraction]] --> and 54.3% are more alt text than post <!-- @evidence[[results/lonely_alttext.json#arms.loneliest.mostly_alt_text_fraction]] --> against 4.0%. <!-- @evidence[[results/lonely_alttext.json#arms.random.mostly_alt_text_fraction]] --> The harvest rule concatenates post text with its images' alt text, and a careful description of a hummingbird has nothing beside it in a corpus of people arguing about AI. An outlier score over a mixed-register corpus surfaces the register before it surfaces an unusual idea. (Round 3, `results/lonely_alttext.json`)
5. **The page that walks the graph downloads it rather than recomputing it, and the ratio is 77×.** The GPU kernel next door needs 169.9 MB of fp32 vectors to produce a graph that is 2.2 MB as `exact_idx.u32.bin`. With the snippets (3.5 MB gzipped), the scores and the labels the walk page loads 9.2 MB and answers a shortest-path query in 0.6 to 6.3 ms over 4,000 random pairs under node, at 48 MB of JavaScript heap; in an iPhone 13 viewport in Chromium the page reported 0.6 to 4.0 ms. A walk needs the graph in memory, and downloading one is cheaper than computing one, so the kernel's role here is having produced the index rather than running under the page. (Round 3, `walk/web/graph.js`, `run/test_walk_graph.mjs`)
6. **The exact all-pairs top-10 graph over 55,314 × 768 vectors takes 36.7 s on four vCPUs,** at 64.1 GMAC/s over the 2.35e12 multiply-adds of the full square. <!-- @evidence[[results/cpu_timing.json#seconds]] --><!-- @evidence[[results/cpu_timing.json#gmac_per_s]] --> Run at exactly the size the estimate named — 50,000 rows, 1,249,975,000 pairs, 1.92e12 multiply-adds, within 4% of the arithmetic it quotes — the same code takes 26.8 s. <!-- @evidence[[results/cpu_timing_50k.json#seconds]] --> "Hours of numpy" would be at least 7,200 s, so the estimate is out by a factor of 270. (Round 1, `results/cpu_timing_50k.json`)
7. **The same graph takes 2.42 s of compute in a browser tab on a Mac, 15× faster than the four vCPUs.** <!-- @evidence[[results/gpu_timing.json#full_corpus.seconds]] --><!-- @evidence[[results/gpu_timing.json#cpu_comparison.speedup_vs_cpu]] --><!-- @evidence[[results/gpu_timing.json#cpu_comparison.estimate_over_measured]] --> Apple Metal 3 under Chrome 159, 971 GMAC/s, <!-- @evidence[[results/gpu_timing.json#full_corpus.gmac_per_s]] --> 128 lanes, one storage binding. Throughput climbs with n — 759, 911, 948 and 971 GMAC/s at n = 8,192, 16,384, 32,768 and 55,314 <!-- @evidence[[results/gpu_timing.json#runs.0.gmac_per_s]] --><!-- @evidence[[results/gpu_timing.json#runs.1.gmac_per_s]] --> — so the small sizes are bound by dispatch and readback rather than by arithmetic. Scaled by pair count to the 50,000 rows the estimate named, 2.42 s becomes 1.98 s against the 20 s predicted, a factor of 10.1; <!-- @evidence[[results/gpu_timing.json#cpu_comparison.estimate_over_measured]] --> the unscaled ratio against 2.42 s would be 8.3×. The job took 9.2 s end to end <!-- @evidence[[results/gpu_timing.json#job_total_seconds]] --> against 2.42 s of compute, the rest being the 170 MB vector download: at this corpus size, moving the data costs more than comparing it. (Round 2, `results/gpu_timing.json`)
8. **The 2-bit configuration the shipped Bluesky search page uses recovers 0.850 of the exact top-10** <!-- @evidence[[results/approx_arms.json#arms.remex2.recall@10]] --> and puts the exact nearest neighbour first for 0.822 of rows, <!-- @evidence[[results/approx_arms.json#arms.remex2.top1_exact]] --> with every corpus row used as its own query. This is that configuration — remex, 2 bits, seed 42, rht rotation, corpus mean — re-run on the vectors available in R2, not a read of the page's own codes, which are built from document-prompt embeddings this experiment does not have. The ladder at the same k: 1 bit 0.708, <!-- @evidence[[results/approx_arms.json#arms.remex1.recall@10]] --> 4 bits 0.954, <!-- @evidence[[results/approx_arms.json#arms.remex4.recall@10]] --> int8 0.9993. <!-- @evidence[[results/approx_arms.json#arms.int8.recall@10]] --> (Round 1, `results/approx_arms.json`)
9. **The same codec is good at near-duplicates while being mediocre at neighbours.** Deciding "cos ≥ 0.90" from 2-bit codes finds 3,058 of the 3,069 true pairs <!-- @evidence[[results/dedup.json#arms.remex2.true_positives]] --> with 89 false positives <!-- @evidence[[results/dedup.json#arms.remex2.false_positives]] --> out of 1.53 billion: recall 0.996, precision 0.972. <!-- @evidence[[results/dedup.json#arms.remex2.precision]] --> Near-duplicates sit far outside the bulk of the distribution, so a coarse code separates them; top-10 neighbours sit inside it, where the gaps between candidates are smaller than the quantizer's error. (Round 1, `results/dedup.json`)
10. **The corpus explains the recall, more than the codec does.** Over all 1,529,791,641 pairs <!-- @evidence[[results/pair_distribution.json#pairs]] --> the median cosine is 0.580, <!-- @evidence[[results/pair_distribution.json#median_cosine]] --> the 0.1th percentile 0.447 <!-- @evidence[[results/pair_distribution.json#p001_cosine]] --> and the 99.9th 0.730 <!-- @evidence[[results/pair_distribution.json#p999_cosine]] --> — 99.8% of every pair in the corpus inside a band 0.283 wide. <!-- @evidence[[results/pair_distribution.json#central_998_width]] --> Only 3,069 pairs reach 0.90. <!-- @evidence[[results/pair_distribution.json#edges_above_tau]] --> Candidates for a row's tenth neighbour are routinely within 0.005 of each other there, which a 2-bit code cannot resolve, while 0.58 against 0.95 is easy for it. (Round 1, `results/pair_distribution.json`)
11. **The mutual-kNN partition degrades more slowly than the ranked list.** At k=10 the exact mutual graph has 105,958 edges <!-- @evidence[[results/structure.json#exact.edges]] --> and 6,094 components; <!-- @evidence[[results/structure.json#exact.components]] --> the 2-bit graph keeps 0.862 of those edges <!-- @evidence[[results/structure.json#arms.remex2.edge_recall]] --> and yields 6,497 components, <!-- @evidence[[results/structure.json#arms.remex2.components]] --> 6.6% more, with the giant component 0.8% smaller. So 13.8% of the neighbour relations move while the component count shifts 6.6%, about half as much — a compressed index meant for a clustering job is better scored on the partition it produces than on recall@k. (Round 1, `results/structure.json`)
12. **Every arm percolates between the same two k.** The exact mutual-kNN graph's largest component is 231 at k=3 and 32,207 at k=5; the 2-bit graph goes 143 → 30,916, and fp32, f16, int8 and remex at 1, 2 and 4 bits all make the jump in that same step. The sweep is k ∈ {1, 2, 3, 5, 10}, so "between 3 and 5" is the finest resolution available — k=4 was not run. Below percolation the arms do separate: the 2-bit giant component is 143 against 231, though both counts are small enough that the 38% reads larger than it is. (Round 1, `results/structure.json` `k_sweep`)
13. **Neither f16 nor f32 is an exact index, and the two floors are an order apart.** f16 storage costs 0.0024 of the top-10, recall@10 0.9976 <!-- @evidence[[results/approx_arms.json#arms.f16.recall@10]] --> — about one neighbour slot in 420, so a page that halves its download that way and calls the result exact is wrong. f32 has its own floor: against a float64 reference on 512 random rows the ordered top-10 agrees 0.9980 <!-- @evidence[[results/verify_f64.json#ordered_agreement]] --> and the sets 0.9996, <!-- @evidence[[results/verify_f64.json#set_agreement]] --> scores within 1.6e-06, <!-- @evidence[[results/verify_f64.json#max_abs_score_error_vs_f64]] --> so a recall measured against an f32 ground truth carries about 4e-4 of slack in the set and 2e-3 in the order. Whether that holds on other corpora was not tested. (Round 1, `results/approx_arms.json`, `results/verify_f64.json`)
14. **Running `knnWGSL` on a real corpus hits two device limits, and the first fails silently.** At d=768, K=11 and 256 lanes it needs 36,864 B of workgroup memory against the default 16,384. `createComputePipeline` does not throw: it returns an invalid pipeline, Chromium logs the reason as a console *warning*, and every dispatch that uses it is dropped, so the output buffer stays zeroed and the page appears to run — this draft's first page run verified at 0% agreement for that reason. Request `maxComputeWorkgroupStorageSize` from the adapter, size the workgroup to what is granted (`QB*d*4 + 8*WG*K + 8*WG` bytes — 128 lanes at 24,576 B where 32 KB is granted), and wrap the call in `pushErrorScope("validation")`. The second limit is the storage binding: 169.9 MB of fp32 against a 128 MiB default, so the page windows the docs and merges the per-window top-k in JavaScript. Metal grants 4,294,967,292 B, <!-- @evidence[[results/gpu_timing.json#limits.maxStorageBufferBindingSize]] --> so the Mac ran all 55,314 rows in one window <!-- @evidence[[results/gpu_timing.json#full_corpus.windows]] --> and the merge path is verified only by forcing three windows over a corpus that fits in one. A device that really holds to the default has not run it. (Round 1, `web/knn.js`)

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

**Hop distance.** `run/hop_distance.py` rebuilds the mutual-k graph as a sparse matrix, finds
its components, and runs one unweighted BFS from every node of the giant component in chunks,
keeping only the aggregated histogram and each node's eccentricity — so the distribution,
the diameter and the radius are exact over all 2.28e9 ordered pairs rather than sampled, at
the cost of about seven minutes (412 s here, 437 s on an earlier run of the same code on the
same graph) and no distance matrix ever held. It also reports the giant component's own edge
count, 103,369 of the 105,958, so the mean degree 4.33 is never read against the whole
graph's edges. `run/null_rewire.py` is the control: a
Maslov–Sneppen double-edge swap over the giant component's edges, 20 passes, which preserves
every node's degree exactly (asserted) and destroys the geometry; both arms are then measured
from 2,000 sampled sources for a like-for-like comparison, and the sampled mean for the real
graph (9.741) matches its exact mean (9.765) to 0.02 hops. `run/walk_graphs.py` builds all
three readings of the same top-k list (mutual, directed, union) and measures each of them.
`run/lonely_alttext.py` re-fetches the 200 rows with the most distant tenth neighbour, 200
random rows and the 200 with the nearest, and measures what share of each post's text came
from image alt text.

**Walk page.** `walk/web/` ships no vectors. It fetches the top-10 index, the top-10 scores,
the snippets and the labels (9.2 MB in all), builds both the mutual and the union adjacency
in JavaScript, and answers each shortest path with one BFS and a parent array.
`run/hydrate_snippets.py` re-fetches each row's post from Bluesky and applies the same
snippet rule the embeddings were computed from, so the text a reader sees is the text the
cosine scored; 373 of 55,314 posts have since been deleted and come back empty.
`run/pack_walk.py` gzips that and writes `walk_meta.json`, the one file the page's prose and
this writeup both read their numbers from. `run/test_walk_graph.mjs` runs the page's own
`graph.js` under node against local copies of those files and asserts its edge counts,
component counts and hop medians are the ones measured above.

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
windowing path exists for. The walk page does not touch that path at all, since it downloads a
finished graph and runs no WebGPU, so round 1's caveat stands exactly as it did, and
nothing here has exercised the multi-window merge on hardware that enforces the default. Any
GPU other than this one Mac. Whether the hop distribution holds on a corpus that is not
55,314 short posts by 512 people about one subject. The walk page on a real iPhone, which
was checked only under `phone_check` (an iPhone 13 viewport in Chromium) and in a desktop
browser, so every walk timing quoted here comes from node or from that viewport. And the
degree-preserving null as an ensemble: one rewire was measured, so nothing here says how much the 7 would move on another.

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
order as the f32-against-f64 slack in finding 13, which is what two independent exact f32
implementations should disagree by in a band this crowded, and row 0's ten neighbours come
back identical.

Prediction against measurement: the estimate under test said "about 20 seconds on a Mac
against hours of numpy". Scaled to the 50,000 rows it named, the Mac takes 1.98 s and the
container's CPU 26.8 s. Both halves were pessimistic. The ratio between them is 15×, where
pairing "seconds" with "hours" implies a thousandfold; at this scale numpy already finishes
in under a minute, so the GPU shortens a wait rather than making the job possible.

### Round 3 — 2026-12-29, the shape of the graph

Asked: measure the hop-distance distribution between random pairs in the mutual-10NN graph,
and build a page that walks it only if the walks are long enough to be worth reading. The
gate set beforehand: median ≥ 10 hops, build; ≤ 4, report the null and build nothing;
5 to 9, stop and ask.

The graph was regenerated from the R2 vectors first (34.0 s against round 1's 36.7 s on the
same machine class) and checked against the copy already on R2: all 553,140 top-10
indices match and the largest score difference is 0.0, so the measurements below are on exactly the
graph the pages serve.

| | edges | main body | degree | median | mean | diameter | no path |
|---|---:|---:|---:|---:|---:|---:|---:|
| **mutual-10NN** | 105,958 | 47,733 (86.3%) | 4.33 | **10** | 9.77 | 26 | 25.5% |
| same degrees, rewired | 103,369 | 47,509 | 4.35 | 7 | 7.25 | 14 | — |
| union-10NN | 447,182 | 55,258 (99.9%) | 16.17 | 5 | 4.58 | 9 | 0.2% |
| directed-10NN | 553,140 | 50,609 strong | 10 out | 7 | 7.02 | — | 8.5% |

The mutual row is exact — one BFS from each of its 47,733 nodes — and the rest are from
1,500 to 2,000 sampled sources. The gate cleared on its own terms, at exactly 10.

Two corrections to the question as it was put. The log(55,314)/log(10) ≈ 4.8 baseline it
named assumes degree 10; requiring reciprocity leaves 4.33, and the degree-matched null is
7, so the geometry is worth 1.43× rather than the 2× that framing implied. And the union
reading of the same index lands at median 5, mean 4.58 — the number the naive null
predicted, reached by two errors cancelling rather than by the geometry being random.

The page walks the mutual graph by default and offers the union one, builds both from the
same 2.2 MB index, and finds a path in 0.6 to 6.3 ms over 4,000 random pairs. It downloads
the finished graph rather than recomputing it on the GPU: the kernel needs 169.9 MB of fp32
vectors to produce 2.2 MB of answer, and on the target device — Oskar's phone — that trade
is not close. The page says so, since the brief for this round assumed the opposite.

The walks do not read the way the brief expected. This corpus is short
reaction posts, so a chain often drifts by register (tone, sentence shape, a shared
rhetorical move) as much as by subject. The clearest walks are the ones whose endpoints
are both substantive, and the link-preview card uses one of those.

The loneliest-post ranking was nearly free and turned out to measure something other than
what it promised. The 200 rows whose tenth neighbour is furthest away are image
descriptions: 62.3% carry alt text against 8.0% of a random 200 (199 of each arm still
fetched from Bluesky; the rest had been deleted). The harvest rule
concatenates a post's text with its images' alt text, and an alt-text paragraph is a
different kind of writing from the rest of the corpus. The page says so rather than
presenting the list as the corpus's strangest ideas.

Findings 13 and 14 merge pairs from round 1 (f16 and f32 precision floors; the two device
limits `knnWGSL` runs into). Nothing was overturned; the list had reached 16 items.

Two searches for prior art found the method and not the artefact. Shortest paths over a kNN
graph of documents is a named, mature technique: Isomap's construction, geodesic reranking
(arXiv 2602.15860), manifold retrieval (arXiv 2509.13562). None of the results was a page
that walks a personal corpus in the browser. Did not find it in two searches, which is
not a survey.

Review caught four arithmetic claims that the measurements do not support, all now
corrected above. The mean degree 4.33 is the giant component's, and the 105,958 edges it was
quoted beside are the whole graph's: the giant holds 103,369 of them and 2,589 lie outside,
so 2E/V would have read 4.44. The split of the 5.2-hop gap was first written as "most of
that distance is the degree … poor expansion is a third of the gap", which is backwards:
the degree sequence carries 2.2 hops and the geometry 3.0. "Two thirds of all pairs are 8
to 11 hops apart" is 70.6%. And finding 11's partition shift is 6.6% against 13.8% of
relations moved, about half, where it said a third. The 10× in finding 7 is the
pair-count-scaled 1.98 s against the estimate's 20 s, not 20/2.42, which is 8.3×; both
numbers now appear together. The page's own prose carried three of the same kind. It
credited the shipped index to the GPU when numpy on four cores produced it, promised a drift
by subject where the log had found register, and counted ten posts between the ends of a
ten-hop path instead of nine.
