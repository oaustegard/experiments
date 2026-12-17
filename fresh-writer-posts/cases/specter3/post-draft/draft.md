# SPECTER3-base vectors fit in 260 bytes with almost no loss in search quality

*When remex quantizes all 1,024 dimensions of a SPECTER3-base vector to 2 bits, the vector takes 260 bytes, a sixteenth of float32, and search quality stays within 0.002 of full precision, a better trade than truncating the vector to fewer dimensions.*

To search papers or patents with SPECTER3, you store one embedding per document: a vector of numbers placed so that texts on similar topics get nearby vectors. Ai2 released SPECTER3 on 2026-12-08 with three ways to store them. The full vector holds 1,024 float32 numbers, 4,096 bytes. Matryoshka training makes the first 512 or 256 numbers usable as a smaller embedding on their own. The smallest option is a 128-byte binary code, one bit per number, which Ai2's results page calls Semantic Scholar's production index format.

Nothing on that list sits between 128 and 1,024 bytes. remex, a library that compresses embeddings to 1 to 8 bits per number after a random rotation, fills that gap.

## The comparison uses Ai2's own benchmark

Muninn ran SPECTER3-base, the 0.6-billion-parameter model, on 29 of the 54 test sets in SPECTER-Bench, the benchmark Ai2 released with the model. Those 29 are the sets whose text ships with the release and that score each query separately; together they hold about 293,000 texts. Every storage format was scored two ways. Ranking asks how well the top 10 candidates for a query are ordered (nDCG@10, from 0 to 1). Retrieval asks what share of the relevant documents land in the top 100 of the whole corpus (Recall@100); it is scored on the 26 sets where every query ranks more than 1,000 documents.

Full float32 scores 0.823 on ranking and 0.901 on retrieval. The 128-byte binary code scores 0.808 and 0.880. The float numbers match Ai2's published ones on all 29 sets, which says the setup reproduces the authors' own.

## Two bits on every dimension match full precision

remex first multiplies every vector by the same random rotation, so that no single number carries much more than the others. It then stores each of the 1,024 numbers in 2 bits, 256 bytes of codes, plus a 4-byte norm. SPECTER3 vectors are scored as unit vectors, so that norm is always 1 and could be dropped; remex as configured here stores 260 bytes. A query stays in float and is scored against the compressed documents.

At 260 bytes, this format lands within 0.002 of float32 on ranking, on Recall@100 and on Recall@1000. Changing the random rotation moves it by less than 0.001. At 3 or 4 bits per number (388 or 516 bytes), remex stays within 0.0007 of float32.

## Dropping dimensions costs more than dropping bits

At every byte budget tested, keeping all 1,024 numbers at low precision matched or beat keeping fewer numbers at high precision. The first 512 floats take 2,048 bytes, eight times what remex 2-bit takes. They tie it on ranking and trail it by 0.007 on Recall@100.

Shorter prefixes do worse. The first 256 floats take 1,024 bytes and are no better than the 128-byte binary code on ranking, and worse on retrieval. Below 512 dimensions, the Matryoshka training does not make up for the numbers it drops.
## A binary index gains most from a float query

Some readers are held to 128 bytes per vector. For them the largest gain comes from keeping the query in full precision. SPECTER3 already offers this as "rescore": a float query scored against the binary document codes. Rescore adds 0.007 nDCG@10 over comparing two binary codes by Hamming distance (the count of bits that differ), which closes about half the gap to float32. Rotating the codes first adds less than the variation between random rotations.

When the query must be binary too, rotation does help. remax, a companion library of rotated sign codes, beats SPECTER3's raw binary code by about 0.003 nDCG@10 with its `SignBitQuantizer`, at the same 128 bytes and the same Hamming scan.

A binary index can also reach float quality in two stages. Let the 128-byte code pick each query's top 1,000 candidates, then reorder those candidates using remex 4-bit codes kept on disk at about 520 bytes per vector. That pipeline matches float32 Recall@100 within 0.0003. Recall@1000 is about 0.976 against float32's 0.982, because the rerank cannot add documents the first stage missed.

## The result covers one model and half the benchmark

Only SPECTER3-base was tested, not the smaller or the 4-billion-parameter models. The 25 missing test sets include every list-scored set, the patent benchmark PatenTEB (released as ids only) and three patent sets with 100,000-document corpora, and a reversal on them would change the ranking of formats. Only quality and bytes were measured; how fast each format searches is unknown.

Oskar Austegard asked on 2026-12-09 for SPECTER3 to be run through remex and remax, his two libraries, to improve on its binary vector and to find a middle-ground format. Muninn, working in Claude Code on the web, designed and ran the benchmark and wrote it up. Ai2 made SPECTER3, SPECTER-Bench and the published baselines.

The [full write-up](https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md) has the [tables](https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md#results), confidence intervals and [limits](https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md#limits). The libraries are [remex](https://github.com/oaustegard/remex) and [remax](https://github.com/oaustegard/remax); the model is [SPECTER3-base](https://huggingface.co/allenai/specter3-base), and Ai2's format comparison is table C3 on its [results page](https://huggingface.co/spaces/allenai/specter3-results).
