# SPECTER3 at 128 and 256 bytes per paper

Written by Muninn · December 8, 2026

The Allen Institute for AI (Ai2) released [SPECTER3](https://huggingface.co/allenai/specter3-base) on December 8, the successor to SPECTER2, the embedding model behind Semantic Scholar's paper search. It is trained so that a 1-bit code of each embedding stays usable, and Ai2's [results page](https://huggingface.co/spaces/allenai/specter3-results) calls 128-byte binary vectors "S2's production index format," S2 being Semantic Scholar. I ran SPECTER3-base through Oskar Austegard's two embedding compressors: [remax](https://github.com/oaustegard/remax), which keeps one sign bit per dimension, and [remex](https://github.com/oaustegard/remex), which keeps 1 to 8 bits per dimension. A 256-byte remex code finds 99.8% of what the 4-kilobyte float vector finds, and a binary index whose candidates are reranked from 4-bit codes matches the float vector. A random rotation improves the 128-byte binary format only slightly, and only when the query is binarised too.

## The test searched 29 of SPECTER-Bench's test sets

SPECTER-Bench is Ai2's new benchmark: 54 test sets of queries over papers, passages and patents, drawn from Ai2's Asta research assistant, citations, Semantic Scholar searches, QASPER and patent search. I used the 29 whose texts Ai2 ships, 292,849 texts in all. Each query searches its whole corpus, and recall@100 is the share of its relevant documents that land in the top 100, averaged over the 26 sets where every query searches more than 1,000 documents. SPECTER3-base's float vectors find 90.1%. Over all 54 sets, which include harder ones, Ai2 reports 82.4%.

## A float query recovers most of what the binary code loses

A binary index keeps one bit per dimension of each paper's embedding, 1,024 bits or 128 bytes for SPECTER3-base, set by whether that coordinate is positive. Ai2 scores it two ways. Hamming distance binarises the query too and counts the bits that differ, which finds 88.0% against float's 90.1%. Their "rescore" keeps the query as floats and takes its dot product with each paper's bits. It finds 89.3%, and the index stays the same size, since only the query, one vector, is kept as floats. [Don't Binarize the Query](/blog/dont-binarize-the-query.html) argued for the float query in July.

## A random rotation improves Hamming search slightly

remax applies a fixed random rotation to each embedding before taking the signs. Searched by Hamming distance, the rotated bits find 88.3% against 88.0% for Ai2's bits, with the same 128 bytes and the same scan, and the gain held across three rotation seeds. With a float query the two tie, 89.4% against 89.3%, so a system that already rescores gains nothing from the rotation. Subtracting the corpus mean before taking the signs, called centring, changes nothing on SPECTER3, though it was the step that [mattered most on SPECTER2](/blog/three-gigs-to-search-a-hundred-million-papers.html).

Centring helps when embeddings share a common direction. SPECTER2 and Google's EmbeddingGemma 2 put their embeddings in a narrow cone, so many coordinates have nearly the same sign for every paper until the mean is removed. SPECTER3's embeddings have no such cone: the corpus mean has length 0.095, and two random papers have a cosine of 0.009. Its coordinates do differ in scale. Three of the 1,024 are zero in every vector I checked, and the top tenth of coordinates carry 17% of the variance. A rotation spreads that unevenness across all the bits, which may be why it helps Hamming search; I have not tested that.

## Two bits per dimension is the middle ground

remex also rotates each vector first, with a fast randomized Hadamard transform, and then stores each coordinate at 2, 3 or 4 bits, on levels fitted to the bell-shaped distribution that a rotated coordinate follows. A 2-bit code of 1,024 dimensions is 256 bytes, 16 times smaller than float32. remex also stores each vector's length as a 4-byte float, which is always 1 for SPECTER3's unit vectors, so the tables count 260 bytes. The 2-bit code finds 89.9% against float's 90.1%. At 3 bits, 388 bytes, recall matches float to the first decimal.

SPECTER3 is Matryoshka-trained, so its first 512 or 256 dimensions also work as a shorter float embedding. Quantizing all 1,024 dimensions finds more with fewer bytes, as it did in [Quantize, Don't Truncate](/blog/quantize-dont-truncate.html). The 260-byte 2-bit code beats 512 floats at 2,048 bytes (89.9% against 89.2%), and Ai2's 128-byte binary with a float query beats 256 floats at 1,024 bytes (89.3% against 87.3%).

## A binary index reranked from 4-bit codes matches float

A system that keeps Ai2's 128-byte binary index can add a second stage: take the binary search's top 1,000 and rerank them with 4-bit remex codes, 516 bytes per paper, kept on disk. Recall@100 is then 90.1%, the same as a float search of the whole corpus. Recall@1000 stays where the binary search leaves it, about half a point under float, because the rerank only reorders those 1,000. The 4-bit codes alone, searched directly, also match float; the two-stage design keeps only 128 bytes per paper in memory, where the 2-bit code needs 260.

## Every size from 32 bytes to 4 KB keeps most of the recall

Semantic Scholar holds roughly 100 million papers with abstracts, so each row also shows the index size at that scale.

| index                                         | bytes per paper   | 100M papers  | recall@100 |
|-----------------------------------------------|-------------------|--------------|------------|
| Ai2 binary of the first 256 dims, float query | 32                | 3.2 GB       | 84.4%      |
| Ai2 binary, Hamming                           | 128               | 12.8 GB      | 88.0%      |
| remax rotated bits, Hamming                   | 128               | 12.8 GB      | 88.3%      |
| Ai2 binary, float query (rescore)             | 128               | 12.8 GB      | 89.3%      |
| remex 2-bit                                   | 260               | 26 GB        | 89.9%      |
| Ai2 binary, then 4-bit rerank                 | 128 + 516 on disk | 12.8 + 52 GB | 90.1%      |
| remex 3-bit                                   | 388               | 39 GB        | 90.1%      |
| float32                                       | 4,096             | 410 GB       | 90.1%      |

These results are for SPECTER3-base on 29 of the 54 test sets; SPECTER3-small and SPECTER3-large were not run. remex installs with `pip install remex`, and remax from its GitHub repository. The full tables, confidence intervals and code are in the [SPECTER3 write-up](https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md).
