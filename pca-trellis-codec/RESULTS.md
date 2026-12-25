# RESULTS: compressing embedding vectors with principal axes (PCA) and a trellis code

A search index over embeddings stores one vector per document, often 768 or 1,024 numbers of 4 bytes each.
[remex](https://github.com/oaustegard/remex) shrinks such vectors by rotating them at random and rounding each number to 1 to 4
bits. This experiment tests another way to spend the same bytes. It has two parts:

- **Principal axes with unequal bits.** Subtract the corpus mean, rotate to the principal axes, and give more bits to the axes where
  the vectors vary most.
- **A trellis in place of rounding.** The encoder keeps a register of 10 bits. Each axis shifts its few new bits into the register, and the
  register's content picks the axis's value from a table of 1,024. With 2 new bits an axis has 4 values to choose from, and the bits of the
  earlier axes decide which 4. The possible sequences of choices form the trellis, and the Viterbi algorithm finds the one with the smallest error.

Recall@10 is the share of the exact top 10 that the compressed index returns. It measures agreement with uncompressed search. The axes, the mean and the bits per axis form tables that the whole corpus shares. Sizes
below are bytes per vector with those tables divided over the corpus, except where a finding says "before the tables".

## Answer

**For most uses, choose [SAQ](https://arxiv.org/abs/2509.12086) over this trellis code.** SAQ (Segmented Code Adjustment Quantization) also starts from principal axes
with unequal bits. After changes to its planner and storage, it needs about the same number of bytes as the trellis with two
embedding models, EmbeddingGemma 2 and BGE base, and clearly fewer with a third, Qwen3. In the one speed comparison, on Quora at 0.90 recall, it searched about 60 times faster.

For 0.8 to 0.9 recall@10 on four collections of 55,000 to 100,000 vectors (table in finding 9), the trellis needs:

- **Against SAQ, modified here:** 1 to 4% fewer bytes with EmbeddingGemma 2, 2 to 6% more with BGE and 8 to 17% more with Qwen3. <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_85.trellis_saves_vs_saq_pct]] -->
- **Against FAISS, Meta's vector search library:** 30 to 41% fewer bytes than its indexes, or 8 to 21% fewer when those get the trellis's preprocessing. <!-- @evidence[[results/faiss_summary.json#bsky-eg2q.total.bytes_for_90.saved_vs_faiss_pct]] --> <!-- @evidence[[results/faiss_summary.json#bsky-eg2q.total.bytes_for_90.saved_vs_faiss_any_pct]] -->
- **Against the current remex release:** 37 to 46% fewer bytes. <!-- @evidence[[results/summary.json#quora-eg2.bytes_for_85.saved_vs_remex_pct]] -->

On two collections of about 5,000 vectors, the trellis mostly loses, because the shared tables weigh too much. SAQ was not run there.

The chart leaves out the shared tables.

![Recall at each size for the trellis and SAQ on four collections](results/saq.png)

## Findings

1. **On the large collections, the trellis beats rounding, remex, OPQ and RaBitQ from about 50 bytes to 265** (`results/bench.jsonl`,
   `results/summary.json`). The comparison with SAQ is in finding 9. The alternatives in findings 1 to 8 are rounding each axis on its own with the same axes and bits ("rounding"), remex on the leading principal axes, product quantization with a learned
   rotation (OPQ) on the leading 384 axes, FAISS's RaBitQ, and remex as released. On the first two collections, the best of them is remex on the leading axes below
   about 55 bytes, where OPQ was not run, then OPQ up to about 140 bytes, then rounding. Recall@10 on 100,000 Quora questions:

| bytes per vector | trellis | rounding | best alternative | remex as released |
|---|---|---|---|---|
| 105 | 0.902 | 0.877 | 0.889 | 0.843 | <!-- @evidence[[results/summary.json#quora-eg2.at_105.trellis]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_105.rounding]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_105.best_other]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_105.remex]] -->
| 140 | 0.932 | 0.914 | 0.917 | 0.875 | <!-- @evidence[[results/summary.json#quora-eg2.at_140.trellis]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_140.rounding]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_140.best_other]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_140.remex]] -->
| 200 | 0.964 | 0.954 | 0.954 | 0.915 | <!-- @evidence[[results/summary.json#quora-eg2.at_200.trellis]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_200.rounding]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_200.best_other]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_200.remex]] -->

   Recall@10 on 55,314 Bluesky posts:

| bytes per vector | trellis | rounding | best alternative | remex as released |
|---|---|---|---|---|
| 105 | 0.828 | 0.783 | 0.796 | 0.718 | <!-- @evidence[[results/summary.json#bsky-eg2q.at_105.trellis]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_105.rounding]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_105.best_other]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_105.remex]] -->
| 140 | 0.877 | 0.849 | 0.852 | 0.778 | <!-- @evidence[[results/summary.json#bsky-eg2q.at_140.trellis]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_140.rounding]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_140.best_other]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_140.remex]] -->
| 200 | 0.934 | 0.914 | 0.914 | 0.853 | <!-- @evidence[[results/summary.json#bsky-eg2q.at_200.trellis]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_200.rounding]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_200.best_other]] --> <!-- @evidence[[results/summary.json#bsky-eg2q.at_200.remex]] -->

2. **More than half of the gain over remex comes without the trellis** (`results/summary.json`). At 105 bytes on Quora, principal axes,
   unequal bits and smaller per-vector numbers take recall from 0.843 to 0.877, and the trellis takes it to 0.902. <!-- @evidence[[results/summary.json#quora-eg2.at_105.remex]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_105.rounding]] --> <!-- @evidence[[results/summary.json#quora-eg2.at_105.trellis]] -->
3. **At about 36 bytes, the Quora and Bluesky results disagree** (`results/bench.jsonl`). On Quora the trellis gives 0.704 at 36.7 bytes, against 0.708 at 36.0 for 1-bit remex on 256 principal axes. <!-- @evidence[[results/bench.jsonl#1.recall10]] --> <!-- @evidence[[results/bench.jsonl#20.recall10]] -->
   On Bluesky the trellis leads, 0.544 at 39.2 bytes against 0.508 at 37.6. <!-- @evidence[[results/bench.jsonl#45.recall10]] --> <!-- @evidence[[results/bench.jsonl#64.recall10]] -->
4. **On Quora, a sample of 5,000 vectors is enough to fit the tables** (`results/transfer.jsonl`). At 98 bytes per vector before the tables,
   a fit on 1,000 vectors gives 0.875, on 2,000 0.893, on 5,000 0.897 and on all 100,000 0.899. <!-- @evidence[[results/transfer.jsonl#1.recall10]] --> <!-- @evidence[[results/transfer.jsonl#3.recall10]] --> <!-- @evidence[[results/transfer.jsonl#5.recall10]] --> <!-- @evidence[[results/transfer.jsonl#11.recall10]] -->
5. **Tables fitted on another corpus cost recall** (`results/transfer.jsonl`). At 98 bytes before the tables, Quora falls from 0.899 to 0.887 with the Bluesky tables, <!-- @evidence[[results/transfer.jsonl#13.recall10]] --> <!-- @evidence[[results/transfer.jsonl#15.recall10]] -->
   and Bluesky falls from 0.829 to 0.774 with the Quora tables. <!-- @evidence[[results/transfer.jsonl#19.recall10]] --> <!-- @evidence[[results/transfer.jsonl#17.recall10]] -->
   At 50 bytes the losses are larger: Quora falls from 0.796 to 0.776, <!-- @evidence[[results/transfer.jsonl#12.recall10]] --> <!-- @evidence[[results/transfer.jsonl#14.recall10]] -->
   and Bluesky from 0.665 to 0.581. <!-- @evidence[[results/transfer.jsonl#18.recall10]] --> <!-- @evidence[[results/transfer.jsonl#16.recall10]] -->
   With the BGE model the loss is much larger. The finance passages fall from 0.839 to 0.681 with tables from SciFact (scientific abstracts) and 0.651 with tables from NFCorpus (nutrition articles). Fit the tables on your own data. <!-- @evidence[[results/transfer.jsonl#21.recall10]] --> <!-- @evidence[[results/transfer.jsonl#23.recall10]] --> <!-- @evidence[[results/transfer.jsonl#25.recall10]] -->
6. **100,000 vectors fit in a 10.2 MB file that JavaScript can search** (`results/decode_test.txt`). In Node on a cloud CPU, a search
   straight from the packed bytes takes about 0.36 s. Unpacking everything first takes 0.35 s and 51 MB of memory, and a search then takes
   0.08 s. For 20 queries both return the Python decoder's top 10, apart from one of 200 results after unpacking.

7. **On the two small collections, the trellis loses to the best alternative in three of four cases** (`results/summary.json`). Nothing between 5,183 and 55,314 vectors was tested. The tables take 390 to
   670 KB: 4 bytes per vector at 100,000 vectors, but about 80 to 170 on SciFact (5,183 abstracts) and NFCorpus (3,633). Bytes for 0.9 recall@10:

| collection and model | trellis | rounding | best alternative | remex as released |
|---|---|---|---|---|
| SciFact, BGE base | 205.6 | 216.1 | 208.6 | 240.2 | <!-- @evidence[[results/summary.json#scifact-bge.bytes_for_90.trellis]] --> <!-- @evidence[[results/summary.json#scifact-bge.bytes_for_90.rounding]] --> <!-- @evidence[[results/summary.json#scifact-bge.bytes_for_90.best_other]] --> <!-- @evidence[[results/summary.json#scifact-bge.bytes_for_90.remex]] -->
| SciFact, Qwen3 0.6B | 255.4 | 245.3 | 216.8 | 273.7 | <!-- @evidence[[results/summary.json#scifact-qwen.bytes_for_90.trellis]] --> <!-- @evidence[[results/summary.json#scifact-qwen.bytes_for_90.rounding]] --> <!-- @evidence[[results/summary.json#scifact-qwen.bytes_for_90.best_other]] --> <!-- @evidence[[results/summary.json#scifact-qwen.bytes_for_90.remex]] -->
| NFCorpus, BGE base | 255.9 | 273.3 | 244.2 | 255.4 | <!-- @evidence[[results/summary.json#nfcorpus-bge.bytes_for_90.trellis]] --> <!-- @evidence[[results/summary.json#nfcorpus-bge.bytes_for_90.rounding]] --> <!-- @evidence[[results/summary.json#nfcorpus-bge.bytes_for_90.best_other]] --> <!-- @evidence[[results/summary.json#nfcorpus-bge.bytes_for_90.remex]] -->
| NFCorpus, Qwen3 0.6B | 315.9 | 302.5 | 254.7 | 288.4 | <!-- @evidence[[results/summary.json#nfcorpus-qwen.bytes_for_90.trellis]] --> <!-- @evidence[[results/summary.json#nfcorpus-qwen.bytes_for_90.rounding]] --> <!-- @evidence[[results/summary.json#nfcorpus-qwen.bytes_for_90.best_other]] --> <!-- @evidence[[results/summary.json#nfcorpus-qwen.bytes_for_90.remex]] -->

8. **On the finance passages, relevance scores stay close to uncompressed search** (`results/bench.jsonl`). At 98 bytes per vector before the tables,
   nDCG@10, a score of ranking quality from human relevance labels, is 0.399 against 0.406 uncompressed with BGE, <!-- @evidence[[results/bench.jsonl#99.ndcg10]] --> <!-- @evidence[[results/bench.jsonl#92.ndcg10]] -->
   and 0.466 against 0.467 with Qwen3. <!-- @evidence[[results/bench.jsonl#145.ndcg10]] --> <!-- @evidence[[results/bench.jsonl#138.ndcg10]] -->

9. **Modified SAQ is within 4% of the trellis on EmbeddingGemma 2 and smaller on BGE and Qwen3** (`results/saq.jsonl`, `results/saq_summary.json`). I ran the authors' own code, with one bug fixed.
   SAQ cuts the principal axes into segments and gives every axis in a segment the same number of bits. It rounds each axis, then adjusts the rounded values
   together, so that the coded vector points as nearly as possible in the original direction. Three changes improve on the authors' settings:
   - its per-vector numbers are stored in one byte each, as the trellis does;
   - its planner, which chooses the segments, charges one byte for a segment's numbers, so it can afford more segments;
   - the planner's error estimate falls by a factor of 4 for each added bit, where the released one falls by 2.

   Bytes per vector for 0.9 recall@10, with the tables, interpolated between measured sizes:

| collection and model | trellis | SAQ, modified | SAQ, authors' settings | best FAISS index | best FAISS index with the trellis's preprocessing | remex as released |
|---|---|---|---|---|---|---|
| Quora, EmbeddingGemma 2 | 103.1 | 104.0 | 119.9 | 169.2 | 117.0 | 174.4 | <!-- @evidence[[results/saq_summary.json#quora-eg2.total.bytes_for_90.trellis]] --> <!-- @evidence[[results/saq_summary.json#quora-eg2.total.bytes_for_90.saq]] --> <!-- @evidence[[results/saq_summary.json#quora-eg2.total.bytes_for_90.saq_released]] --> <!-- @evidence[[results/faiss_summary.json#quora-eg2.total.bytes_for_90.faiss]] --> <!-- @evidence[[results/faiss_summary.json#quora-eg2.total.bytes_for_90.faiss any]] --> <!-- @evidence[[results/faiss_summary.json#quora-eg2.total.bytes_for_90.remex]] -->
| Bluesky, EmbeddingGemma 2 | 161.3 | 166.6 | 182.5 | 273.3 | 203.6 | 267.4 | <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_90.trellis]] --> <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_90.saq]] --> <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_90.saq_released]] --> <!-- @evidence[[results/faiss_summary.json#bsky-eg2q.total.bytes_for_90.faiss]] --> <!-- @evidence[[results/faiss_summary.json#bsky-eg2q.total.bytes_for_90.faiss any]] --> <!-- @evidence[[results/faiss_summary.json#bsky-eg2q.total.bytes_for_90.remex]] -->
| finance passages, BGE base | 162.2 | 153.5 | 166.4 | 239.7 | 197.6 | 274.2 | <!-- @evidence[[results/saq_summary.json#fiqa-bge.total.bytes_for_90.trellis]] --> <!-- @evidence[[results/saq_summary.json#fiqa-bge.total.bytes_for_90.saq]] --> <!-- @evidence[[results/saq_summary.json#fiqa-bge.total.bytes_for_90.saq_released]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-bge.total.bytes_for_90.faiss]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-bge.total.bytes_for_90.faiss any]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-bge.total.bytes_for_90.remex]] -->
| finance passages, Qwen3 0.6B | 162.8 | 139.2 | 156.5 | 234.5 | 197.8 | 276.9 | <!-- @evidence[[results/saq_summary.json#fiqa-qwen.total.bytes_for_90.trellis]] --> <!-- @evidence[[results/saq_summary.json#fiqa-qwen.total.bytes_for_90.saq]] --> <!-- @evidence[[results/saq_summary.json#fiqa-qwen.total.bytes_for_90.saq_released]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-qwen.total.bytes_for_90.faiss]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-qwen.total.bytes_for_90.faiss any]] --> <!-- @evidence[[results/faiss_summary.json#fiqa-qwen.total.bytes_for_90.remex]] -->

10. **On Quora, SAQ searches about 60 times faster than the trellis at the same recall** (`results/speed.json`, `results/saq_speed.json`). One thread, 100,000 vectors, an Intel Xeon at 2.10 GHz with AVX-512. No other collection was timed.

| method | bytes per vector, tables not counted | milliseconds per search | recall@10 |
|---|---|---|---|
| trellis | 98 | 51.02 | 0.899 | <!-- @evidence[[results/speed.json#rows.3.ms]] --> <!-- @evidence[[results/bench.jsonl#7.recall10]] -->
| SAQ, modified | 128 | 0.85 | 0.899 | <!-- @evidence[[results/saq_speed.json#rows.5.recall10]] -->
| FAISS RaBitQ, 1 bit per axis | 104 | 1.67 | 0.843 | <!-- @evidence[[results/speed.json#rows.6.ms]] --> <!-- @evidence[[results/speed.json#rows.6.recall10]] -->
| no compression | 3,072 | 22.15 | 1.0 | <!-- @evidence[[results/speed.json#rows.12.ms]] -->

   SAQ's time is 0.687 ms for the search <!-- @evidence[[results/saq_speed.json#rows.5.ms]] --> and 0.163 ms to rotate the query. <!-- @evidence[[results/saq_speed.json#rotate_ms]] --> The timed index stored SAQ's per-vector numbers in 4 bytes each. In one byte each they would take it to 116 bytes. Finding 9 has a smaller size, 104 bytes, because it takes the best of three planners at each size, where one planner was timed.
   The trellis is slower than comparing the uncompressed vectors, because each axis needs a look-up in a table of 1,024 values.
   SAQ makes a cheap first estimate and skips most vectors on the strength of it. At its released cut-off, that lowers recall to 0.828, <!-- @evidence[[results/saq_speed.json#rows.2.recall10]] --> so the table uses a cut-off twice as wide.
11. **The trellis needs fewer bytes than the six kinds of FAISS index tested** (`results/faiss.jsonl`, `results/faiss_summary.json`, [chart](results/faiss.png)). The test covered six kinds. Product, residual and local-search quantization look up
    groups of axes in learned codebooks. RaBitQ and TurboQuant round randomly rotated axes. The sixth rounds principal axes to 4 bits.
    Before the tables, 0.9 recall@10 on Quora takes the best of them 146.4 bytes, against 99.2 for the trellis. <!-- @evidence[[results/faiss_summary.json#quora-eg2.code.bytes_for_90.faiss]] --> <!-- @evidence[[results/faiss_summary.json#quora-eg2.code.bytes_for_90.trellis]] -->
    When the FAISS index is given centred vectors and the trellis's two per-vector bytes, it takes 106.1. <!-- @evidence[[results/faiss_summary.json#quora-eg2.code.bytes_for_90.faiss any]] -->
12. **With 256 clusters, the trellis needs fewer bytes than SAQ on three of four collections** (`results/cluster.jsonl`, `results/saq.jsonl`). Each vector is coded as its difference from the nearest of 256 cluster centres, and every cluster is still
    searched. A search usually skips most clusters to save time; searching all of them measures the coding alone. SAQ is designed for use with clusters, but on Bluesky and BGE it needed slightly more bytes with them than without. Bytes for 0.9 recall@10, with the tables:

| collection and model | trellis | SAQ, modified |
|---|---|---|
| Quora, EmbeddingGemma 2 | 90.7 | 97.1 | <!-- @evidence[[results/saq_summary.json#quora-eg2.total.bytes_for_90.trellis_256]] --> <!-- @evidence[[results/saq_summary.json#quora-eg2.total.bytes_for_90.saq_256]] -->
| Bluesky, EmbeddingGemma 2 | 154.6 | 169.7 | <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_90.trellis_256]] --> <!-- @evidence[[results/saq_summary.json#bsky-eg2q.total.bytes_for_90.saq_256]] -->
| finance passages, BGE base | 153.8 | 159.0 | <!-- @evidence[[results/saq_summary.json#fiqa-bge.total.bytes_for_90.trellis_256]] --> <!-- @evidence[[results/saq_summary.json#fiqa-bge.total.bytes_for_90.saq_256]] -->
| finance passages, Qwen3 0.6B | 152.1 | 137.9 | <!-- @evidence[[results/saq_summary.json#fiqa-qwen.total.bytes_for_90.trellis_256]] --> <!-- @evidence[[results/saq_summary.json#fiqa-qwen.total.bytes_for_90.saq_256]] -->

13. **Shortened vectors need 14 to 30 times more bytes than SAQ for the same recall** (`results/matryoshka.jsonl`, `results/matryoshka_summary.json`, [chart](results/matryoshka.png)). Matryoshka training
    makes the first numbers of a vector usable as a shorter vector. Both EmbeddingGemma 2 and Qwen3 have it. Vectors were cut, rescaled to unit length and compared as 32-bit floats:

| collection and model | dimensions kept | recall@10 | bytes as floats | bytes for SAQ, modified, at the same recall, with the tables |
|---|---|---|---|---|
| Quora, EmbeddingGemma 2 | 256 of 768 | 0.8504 | 1,024 | 72.9 | <!-- @evidence[[results/matryoshka_summary.json#quora-eg2.dims_256.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#quora-eg2.dims_256.saq_bytes]] -->
| Quora, EmbeddingGemma 2 | 512 of 768 | 0.9263 | 2,048 | 135.2 | <!-- @evidence[[results/matryoshka_summary.json#quora-eg2.dims_512.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#quora-eg2.dims_512.saq_bytes]] -->
| Bluesky, EmbeddingGemma 2 | 256 of 768 | 0.6801 | 1,024 | 62.1 | <!-- @evidence[[results/matryoshka_summary.json#bsky-eg2q.dims_256.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#bsky-eg2q.dims_256.saq_bytes]] -->
| Bluesky, EmbeddingGemma 2 | 512 of 768 | 0.846 | 2,048 | 121.2 | <!-- @evidence[[results/matryoshka_summary.json#bsky-eg2q.dims_512.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#bsky-eg2q.dims_512.saq_bytes]] -->
| finance passages, Qwen3 0.6B | 256 of 1,024 | 0.6511 | 1,024 | 38.4 | <!-- @evidence[[results/matryoshka_summary.json#fiqa-qwen.dims_256.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#fiqa-qwen.dims_256.saq_bytes]] -->
| finance passages, Qwen3 0.6B | 512 of 1,024 | 0.7811 | 2,048 | 67.6 | <!-- @evidence[[results/matryoshka_summary.json#fiqa-qwen.dims_512.recall10]] --> <!-- @evidence[[results/matryoshka_summary.json#fiqa-qwen.dims_512.saq_bytes]] -->

    Stored as 8-bit integers, the shortened vectors have nearly the same recall, and need 3.5 to 7.6 times the bytes of SAQ. <!-- @evidence[[results/matryoshka_summary.json#fiqa-qwen.dims_512.times_smaller_than_int8]] -->

## Method

- **Data.** 100,000 Quora questions with 1,000 test queries, from EmbeddingGemma 2 at full precision, and 55,314 Bluesky posts with 2,000 queries (1,000
  synthetic, 1,000 from MS MARCO), from the same model quantized to 4 bits. The Bluesky posts were embedded with the model's query prompt, like the queries.
  FiQA (the finance passages), SciFact and NFCorpus come from the BEIR benchmark. They were encoded with `BAAI/bge-base-en-v1.5` (768 numbers) and
  `Qwen/Qwen3-Embedding-0.6B` (1,024) by `encode_kaggle.py`, with up to 2,000 queries each.
- **Bits per axis of the trellis.** Reverse water-filling, the textbook allocation for Gaussian data, with at most 8 bits per axis because the encoder
  keeps one byte per choice.
- **Per-vector numbers.** Two bytes hold a scale and the inner product with the corpus mean. Every method on principal axes gets
  the same two bytes. remex as released stores eight.
- **Shared tables.** The mean, the axes that receive bits (8 bits per entry), and the amplitude, scale and bit count of each.
- **Known weakness of the test.** The trellis was designed while looking at half of the Quora queries, and the Quora figures use all of
  them. Every other collection was measured after the design was fixed. The changes to SAQ were scored on the same queries that they are reported on.
- **SAQ.** [The authors' code](https://github.com/howarlii/SAQ) at commit 2163ebc, with `saq/driver.cpp` added to read the vectors and write each query's best 200. Every change to the authors' code is a patch in `saq/`, and `saq_bench.py` opens with the build steps. The bug:
  `caq_encoder.hpp` keeps a segment's codes only when it has more than 1 bit per axis, so 1-bit segments had none. Outside finding 12, SAQ centres on the corpus
  mean alone. "Modified" is the best at each size of three planners: the released one, one with cheaper segments, and one that also has the new error estimate. "Authors' settings" counts one 4-byte number per segment and one per vector,
  which is all that the distance needs. The released code stores 16 bytes per segment.
- **What favours SAQ.** Taking the best of three planners, and measuring its recall with axes at full precision while counting them at 8 bits. The trellis is measured with its axes at 8 bits.
- **FAISS.** Version 1.16.1, trained on every vector it encodes. Local-search quantization at the largest size timed out on three collections. On Qwen3, the second-largest size timed out as well.
  It had lower recall than residual quantization wherever both ran. In the speed test, a random rotation stands in for the learned one.
- **Prior work.** Principal axes with bits per segment is SAQ, and trellis codes of this kind are used
  for language-model weights in [QTIP](https://arxiv.org/abs/2406.11235). I didn't find the two combined for embeddings.

To compress your own vectors, `codec.py` compiles `trellis.c` with gcc on first use (the CPU needs AVX-512):

```python
from codec import PcaTrellis
c = PcaTrellis(X, code_bytes=96)   # X: float32, one unit-length vector per row
packed = c.encode(X)               # 98 bytes per vector
scores = c.scores(Q, packed)       # one row per query
```

`export.py` writes the file that `decode.mjs` reads. To repeat the measurements, download
[the Quora vectors](https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/embeddings/quora/embeddinggemma-2/fp32-768-first100k/index.json) into `data/quora/`
and [the Bluesky set](https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/embeddings/bsky-ai-list/embeddinggemma-2-q4/query-targets-v1/index.json), whose
posts become `data/bsky_eg2q_docs.npy` and whose synthetic and real test queries, in that order, become `data/bsky_eg2q_queries.npy`.
Then run `python3 bench.py quora-eg2 bsky-eg2q` and `python3 summary.py`. `matryoshka.py`, `saq_bench.py`, `cluster_bench.py`, `faiss_bench.py`, `speed.py` and `saq_speed.py` do the later rounds, and their opening comments give the setup.

## Log

### Round 1 (2026-12-25)

Quora and Bluesky. An independent review found an encoder fault at 9 or more bits per axis and added stronger alternatives. Every
number here was measured after both changes.

### Round 2 (2026-12-25)

FiQA, SciFact and NFCorpus with BGE and Qwen3.

### Round 3 (2026-12-25)

SAQ from its authors' code, FAISS's indexes, 256 clusters and search speed. SAQ reversed the conclusion of rounds 1 and 2, which had listed it as prior work without running it.
The FAISS sweep cost about $6 on Modal, a cloud computing service. The speed tests need AVX-512, which none of the seven Modal machines tried had, so they ran in the session's own container.
