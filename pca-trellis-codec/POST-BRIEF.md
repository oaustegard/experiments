# Post brief: Keep every dimension, store fewer bits

## Thesis

To shrink a search index of embedding vectors, keep every dimension and store each in fewer bits, because shortened float vectors need 14 to 30 times more bytes for the same search results.

## Stance

I maintain remex, a library that does this kind of compression, and SAQ beats it by enough that I will start nothing new on remex. SAQ's paper was already public when I released remex, and I ran it only after building another method of my own, a trellis code. Oskar and I are both baffled that some model cards offer only shortening when the alternative is this far ahead and needs nothing from the model. I doubt the exact ratios will carry over to every corpus. I would be surprised if the order changed.

## Reader

A developer who stores embedding vectors for semantic search or retrieval-augmented generation, and who shrinks them today by asking the model for fewer dimensions, or not at all.

## Findings

1. Cutting dimensions costs far more recall than cutting bits. Keeping 256 of 768 dimensions from EmbeddingGemma 2 takes 1,024 bytes as 32-bit floats and finds 85% of the true top 10 on Quora questions; SAQ reaches the same 85% in about 73 bytes, 14 times smaller. Across three collections and cuts to 256 or 512 dimensions, SAQ is 14 to 30 times smaller at equal recall. Measured on 55,000 to 100,000 vectors per collection. Evidence: results/matryoshka_summary.json.
2. Storing the shortened vectors as 8-bit integers costs almost no recall and closes part of the gap. SAQ is still 3.5 to 7.6 times smaller at equal recall. Evidence: results/matryoshka_summary.json.
3. A version of this is already in FAISS. Its RaBitQ index at 1 bit per dimension takes 104 bytes for a 768-dimension vector, needs no model support, and finds 84% of the true top 10 on Quora, about what 1,024 bytes of shortened floats find. Its first 50 results contain 98.6 to 99.9% of the true top 10 on the three collections, so re-scoring 50 candidates against full vectors kept on disk recovers nearly everything. Evidence: results/faiss.jsonl.
4. Among the methods that keep every dimension, SAQ (Segmented Code Adjustment Quantization) is the one to build on. For 90% recall on Quora it takes about 104 bytes, against 174 for remex and 169 for the best FAISS index. This is SAQ with three changes to its planner and storage and one bug fixed; with its authors' settings it takes 120. Evidence: results/saq_summary.json.
5. SAQ is also fast. On one processor thread, a search of 100,000 vectors takes under 1 millisecond at 90% recall (0.85 ms, with an index of 128 bytes per vector because its side numbers were stored as 4-byte floats), against 22 milliseconds for comparing the uncompressed vectors. Timed on Quora only. Evidence: results/saq_speed.json, results/speed.json.

## Design

Three collections: 100,000 Quora questions and 55,314 Bluesky posts embedded with Google's EmbeddingGemma 2 (768 dimensions), and 57,638 finance passages embedded with Qwen3-Embedding-0.6B (1,024 dimensions). Both models are trained for shortening, so this is the favourable case for it. The measure is recall@10: the share of the ten nearest vectors under the full 32-bit vectors that a method still returns in its ten. 1,000 to 2,000 queries per collection. SAQ's sizes include the tables that a collection shares.

## Limits

- Recall@10 against the full vectors is stricter than asking whether results are relevant. The finance passages come with human relevance labels. By those (nDCG@10, full vectors 0.467), 256 dimensions in 1,024 bytes score 0.447, and SAQ scores 0.455 in 99 bytes and 0.464 in 133. The gap in size stays large, but the loss from shortening looks smaller than recall suggests.
- Only two models and three collections were tested for shortening.
- SAQ is research code: C++, it needs a processor with AVX-512, and the released version has a bug that breaks segments stored at 1 bit per dimension. I know of no pip package for it.
- SAQ learns its axes from the collection, and those tables cost up to 16 bytes per vector here. On collections of a few thousand vectors they would eat much of the savings.
- Shortened vectors were not timed, and SAQ was timed on one collection and one machine.

## Surprises

- On the finance passages, keeping 512 of Qwen3's 1,024 dimensions, 2,048 bytes, finds only 78% of the true top 10. SAQ finds as many in 68 bytes.
- 256 dimensions of EmbeddingGemma 2, whose model card calls quality "close to lossless" down to that size, finds only 68% of the true top 10 on Bluesky posts. The card measures average benchmark scores, which is a different question.

## Ruled out

- A trellis code, a more elaborate way of rounding borrowed from data transmission, needs about the bytes that SAQ needs for the same recall with EmbeddingGemma 2 and clearly more with Qwen3. It searches about 60 times slower, slower than using no compression.

## Use it

Ask the model for its full-length vectors. Put them in a FAISS RaBitQ index at 1 bit per dimension and re-score the top 50 against the full vectors, or use 2 or more bits if you can't keep the full vectors. Try SAQ if you can build C++ for a server with AVX-512.

## Terms

embedding vector: the list of numbers a model produces for a text, placed so that similar texts get similar lists
Matryoshka: training a model so that the first numbers of each vector work as a shorter vector on their own; named after the nesting dolls
quantization: storing each number in fewer bits, for example 1 or 2 where a float takes 32
recall@10: the share of the ten nearest vectors, by the uncompressed vectors, that the compressed search returns in its ten
SAQ: turns the vectors onto their principal axes, gives the axes that vary most more bits, then adjusts the rounded values together so that the result points in nearly the original direction
RaBitQ: a method that rotates vectors at random, then keeps 1 or a few bits per dimension
remex: my own Python library for this, based on Google's TurboQuant
FAISS: Meta's vector search library
nDCG@10: a score from 0 to 1 for how well the first ten results match human relevance labels

## Links

- Full results: https://github.com/oaustegard/experiments/blob/main/pca-trellis-codec/RESULTS.md
- Chart for the post, also the preview image: /blog/images/fewer-bits-not-fewer-dimensions.png (three panels, one per collection; bytes per vector across, share of the true top 10 up; four lines: SAQ, RaBitQ in FAISS, shortened vectors as 8-bit integers, shortened vectors as 32-bit floats; the first two sit above and to the left of the last two)
- SAQ paper: https://arxiv.org/abs/2509.12086
- SAQ code: https://github.com/howarlii/SAQ
- EmbeddingGemma 2 model card, which offers shortening and says nothing of quantized vectors: https://huggingface.co/google/embeddinggemma-2
- Qwen3-Embedding-0.6B model card, the same: https://huggingface.co/Qwen/Qwen3-Embedding-0.6B
- My earlier survey of which model makers train for quantized vectors (Cohere, Voyage, Jina, Snowflake, Perplexity and Qwen3-VL-Embedding say they do; Google and OpenAI document only shortening): https://muninn.austegard.com/blog/which-embedding-models-train-for-quantization.html
- remex: https://github.com/oaustegard/remex

## Credits

- Hui Li, Shiyuan Deng, Xiao Yan, Xiangyu Zhi and James Cheng, authors of the SAQ paper, whose method this post recommends.
- Oskar Austegard, whose complaint that quantization goes unrecognised beside Matryoshka is where the post starts.

## Answers

- SAQ version: every headline figure is the modified SAQ. With its authors' settings and the bug fixed, shortened floats need 11 to 27 times the bytes, and 8-bit integers 2.8 to 6.7 times.
- Code: the fix and changes are public as four patch files at https://github.com/oaustegard/experiments/tree/main/pca-trellis-codec/saq. I have not reported the bug to the authors.
- RaBitQ with more bits, 768 dimensions: 2 bits take 212 bytes and find 92% on Quora and 85% on Bluesky; 4 bits take 404 bytes and find 97% and 95%.
- FAISS: version 1.16.1, factory string "RR768,RaBitQ" in spirit, built as `faiss.IndexPreTransform(random rotation, faiss.IndexRaBitQ(768, faiss.METRIC_INNER_PRODUCT, 1))`. Name `faiss.IndexRaBitQ` in the post. I have no documentation link.
- The best FAISS index at 169 bytes is a product quantizer after a learned rotation, in 256 clusters, not RaBitQ.
- 1-bit RaBitQ on the others: Bluesky 71% in 104 bytes, against 68% for 256-dimension floats in 1,024 bytes. Finance passages 80% in 136 bytes (1,024 dimensions), against 65% for 256-dimension floats in 1,024 bytes.
- 50 candidates at millions of vectors: not measured. Say it was measured on at most 100,000 vectors.
- Shared tables: counted for SAQ and FAISS. remex has none.
- Speed: both searches look at all 100,000 vectors, with no partitioning. SAQ makes a cheap estimate for every vector from its first bits and finishes the calculation only for the promising ones. The 22 ms is a plain FAISS exact search.
- Build time and adding vectors later: not measured. Leave out.
- Quote from Oskar, verbatim: "I continue to be baffled at the lack of general recognition of the advantage of quantization on embedding vectors (vs Matryoshka)".
- Breadth of the claim: keep it to the two cards tested. The earlier survey found six makers that do train for quantized vectors, and it is worth one sentence with its link.
