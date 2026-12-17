# Post brief: specter3

## Thesis

SPECTER3-base embeddings shrink from 4,096 to 260 bytes per vector with almost no loss when remex quantizes all 1,024 dimensions to 2 bits, a better trade than Matryoshka truncation, while SPECTER3's own 128-byte binary format gains most from a float query and only a little from a better code.

## Reader

People who search scientific papers or patents with SPECTER3, or another Matryoshka-trained embedding model, and have to decide how to store the vectors. Today the options on offer are SPECTER3's float vectors (4 KB each), the first 512 or 256 dimensions of them, and the 128-byte sign-bit code that Ai2's results page calls Semantic Scholar's production index format; the reader cares about what each option buys and what is now possible, not about how the comparison was run.

## Findings

1. **The middle ground is remex 2-bit on all 1,024 dimensions: 260 bytes per vector, 16× smaller than float32, within 0.002 of float32** on nDCG@10, Recall@100 and Recall@1000. Sure: measured on 29 test sets (26 for recall); it moves by at most 0.0007 across three rotation seeds. Evidence: `specter3-remex-remax/RESULTS.md` → Findings 4, and Results (first table, rows "float 1024 (fp32)" and "remex 2-bit, 1024 uncentred").
2. **Spend bytes on dimensions, not on precision: quantizing all 1,024 dimensions matches or beats keeping fewer, more precise dimensions at every byte budget tested.** remex 2-bit at 260 B ties float32 truncated to 512 dimensions on ranking and beats it by 0.007 Recall@100, at one-eighth of its 2,048 bytes. Sure: measured on 29 sets; the Recall@100 margin is large next to the table's CIs, the ranking margin (+0.0006) is not, and no paired CI is computed for this gap. Evidence: `RESULTS.md` → Findings 3, and Results (first table).
3. **A 128-byte binary index plus a rerank of its top 1,000 from remex 4-bit codes (516–520 B per vector, on disk) matches float32 Recall@100 within 0.0003.** Recall@1000 stays capped by what the binary first stage finds. Sure: measured on 26 retrieval sets at one rotation seed; 95% CI on the Recall@100 gap is −0.0006 to −0.0001. Evidence: `RESULTS.md` → Findings 5, and Results (two-stage table); `results_2stage.json`.
4. **At 128 bytes the float query matters more than the code.** Scoring a float query against SPECTER3's binary documents (its "rescore" format) adds 0.007 nDCG@10 over a Hamming scan, about half the gap between binary and float32; a random rotation of the codes adds less than seed noise on top. Sure: measured on 29 sets, 95% CI +0.0056 to +0.0077. Evidence: `RESULTS.md` → Findings 2, and Results (first table, row "S3 rescore 1024"; second table).
5. **When the query must be binary too, a randomly rotated sign code (remax `SignBitQuantizer`) beats SPECTER3's raw sign code by about 0.003 nDCG@10**, with the same 128 bytes, the same Hamming scan and no stored mean. Sure: positive at each of three rotation seeds (+0.002 to +0.004 nDCG@10, +0.002 to +0.003 Recall@100), every 95% CI above zero, measured on 29 sets. Evidence: `RESULTS.md` → Findings 1 (third and fifth bullets); `results_seed1.json`, `results_seed2.json`.

## Design

- **Model:** SPECTER3-base (0.6B parameters, 1,024 dimensions), with the prompts SPECTER3 is evaluated with: an instruction on the query side of asymmetric sets, no prompt elsewhere.
- **Data:** 29 of SPECTER-Bench's 54 test sets, 292,849 unique texts. These are the sets whose text the release ships and that are scored per query. Not included: sets released as ids only, list-scored sets, the whole-paper set, and three patent sets with 100,000-document corpora (left out for encode cost).
- **Two scores:** ranking, the nDCG@10 of each labelled query against its own candidates (29 sets); and retrieval, the Recall@100 and Recall@1000 of each query against its split's whole corpus (26 sets, those where every query ranks more than 1,000 documents).
- **Formats compared:** SPECTER3's own three (float, binary under Hamming distance, rescore) at 1,024, 512 and 256 dimensions; remax 1-bit rotated sign codes with a binary or a float query, with and without centring, plus its stacked 2-bit version; remex at 1, 2, 3, 4 and 8 bits; int8 with one global scale; and two-stage retrieval (top 1,000 from a 1-bit code, reranked by float or by remex 4-bit).
- **Baseline:** SPECTER3's binary code at 1,024 dimensions, 128 bytes. On these sets it scores 0.808 nDCG@10 and 0.880 Recall@100; float32 scores 0.823 and 0.901.
- **Bytes:** codes as stored, plus remex's per-vector scalars (4 B, or 8 B when centred).
- **Statistics:** macro mean over sets; 95% CIs from 2,000 paired bootstrap draws that resample queries within each set.
- **Checks:** the float nDCG@10 matches Ai2's published SPECTER3-base number on all 29 sets (mean difference 0.0004, largest 0.0017). The metric code agrees with SPECTER3's own on 2,300 tie-heavy rows with 0 mismatches. On this subset binary and rescore trail float by 0.015 and 0.008 nDCG@10; Ai2 reports 0.013 and 0.007 over all 54 sets.

## Limits

- One model, SPECTER3-base. The small and the large (4B) SPECTER3 models are not tested.
- 29 of 54 test sets. The missing ones include every list-scored set and all of PatenTEB. A reversal on those sets, or on the other model sizes, would overturn the ranking of formats.
- Quality and bytes only: no search speed is measured.
- The vectors are encoded in fp16 on T4 GPUs, not in the authors' bf16 on A100; the float numbers reproduce within 0.002 per set.
- Only the 1-bit arms and remex 2-bit run at three rotation seeds. The other rotated arms (remex 3- and 4-bit, two-stage, stacked 2-bit) run at one. The 1-bit arms move by up to 0.002 nDCG@10 between seeds.
- Byte counts cover the codes and remex's per-vector scalars, not the centring mean (4 KB per index) or the rotation parameters. For unit vectors the uncentred 4-byte norm is always 1 and could be dropped.
- Why rotation helps the Hamming code is not established: the dead dimensions and unequal variances under Surprises are measured but not tested as the cause, and the dead-dimension check covers one shard of 40,000 vectors.

## Surprises

- Three of SPECTER3-base's 1,024 output dimensions (numbers 2, 13 and 35) are zero to within 1e-36 in every vector of a 40,000-vector shard, so their sign bits carry nothing. The top 10% of dimensions hold 17% of the variance, against 10% if it were spread evenly.
- Centring on the corpus mean, which gives the largest 1-bit lift on SPECTER2, does nothing for SPECTER3-base: its vectors are close to isotropic (the corpus mean has norm 0.095, and two random documents have cosine 0.009).
- Matryoshka truncation to 256 floats (1,024 bytes) is no better than the 128-byte binary code on ranking (−0.0003 nDCG@10) and worse on retrieval (−0.007 Recall@100). Below 512 dimensions, SPECTER3's Matryoshka training does not make up for the dimensions it drops.

## Ruled out

- Centring does not help: it changes no 1-bit result at 1,024 dimensions by more than 0.0007, and remex 2-bit centred (0.8219 nDCG@10) is not worth its extra 4 bytes over uncentred (0.8217). Measured on 29 sets.
- Rotation does not improve on SPECTER3's rescore when the query is float: +0.0005 to +0.0025 nDCG@10 across three seeds, with CIs spanning zero at two of them. A centred sign code without rotation ties rescore (+0.0003).
- int8 is not competitive: it needs 1,024 bytes for the quality remex 4-bit reaches at 516 and remex 3-bit at 388.
- remax's stacked 2-bit code (256 B, float query) trails remex 2-bit (260 B): 0.8204 against 0.8217 nDCG@10, and 0.8975 against 0.8993 Recall@100.

## Use it

To store SPECTER3 vectors compactly, quantize all 1,024 dimensions with remex (`Quantizer`) at 2 bits, or at 3 to 4 bits to stay within 0.0007 of float32, rather than truncating to fewer dimensions. If you are held to a 128-byte binary index, score it with a float query; if queries must be binary too, rotate the codes with remax `SignBitQuantizer`; and to reach float Recall@100, rerank the top 1,000 from remex 4-bit codes kept on disk.

## Terms

SPECTER3: Ai2's embedding models for scientific papers and patents, released 2026-12-08; the base model has 0.6B parameters and makes vectors of 1,024 numbers.
embedding: a vector of numbers that stands for a text, so that texts on similar topics get nearby vectors; search ranks documents by how close their vector is to the query's.
float32: full precision, 4 bytes per number, so 4,096 bytes for one SPECTER3-base vector.
Matryoshka training, truncation: training that makes the first 512 or 256 numbers of a vector usable as a smaller embedding on their own; truncation keeps only that prefix.
quantization: storing each number in fewer bits; "n-bit" means n bits per dimension.
binary code, sign code: one bit per dimension, set when the number is positive; 1,024 bits make 128 bytes.
Hamming distance: the count of bits that differ between two binary codes; a cheap way to compare them.
rescore: SPECTER3's name for scoring a full-precision (float) query against binary document codes.
asymmetric, symmetric: an asymmetric code keeps the query in float and only the documents compressed; a symmetric code compresses the query too and compares by Hamming distance.
rotation: multiplying every vector by the same random orthogonal matrix before quantizing, so that no coordinate carries much more than the others; remax uses a Haar-random rotation, remex a randomized Hadamard rotation.
centring: subtracting the mean vector of the corpus before quantizing.
isotropic: spread evenly in every direction, with a mean near zero.
remex: a library that compresses embeddings to 1 to 8 bits per dimension after a random rotation and scores a float query against the codes (version 2.2.1, class `Quantizer`).
remax: a library of rotated 1-bit sign codes (`SignBitQuantizer`) and stacked versions with more bits (`StackedSignBitQuantizer`), version 0.3.0.
int8: 8 bits per dimension, here with one scale shared by all vectors.
nDCG@10: how well the top 10 results are ordered, from 0 to 1, higher is better.
Recall@100, Recall@1000 (R@100, R@1000): the share of relevant documents found in the top 100 or top 1,000 of the whole corpus.
two-stage retrieval: a cheap index picks the top 1,000 candidates, then a richer code reorders them.
SPECTER-Bench: the benchmark of 54 test sets Ai2 released with SPECTER3.
Semantic Scholar (S2): the scholarly search engine whose production index, per Ai2's results page, uses the 128-byte binary format; "Semantic Scholar scale" is the scale SPECTER3's truncated and binary formats are meant for.
95% CI, paired bootstrap: the range a difference likely falls in, from resampling the queries 2,000 times and scoring both formats on the same draws.
macro mean: the average over test sets, each set weighted equally.

## Links

- https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md: the full write-up (setup, checks, every table, findings, limits).
- https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md#results: the tables (every format against SPECTER3's binary, the 1-bit formats against rescore, two-stage retrieval). These are the data for any chart; no figures exist.
- https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md#findings: the five findings with their supporting numbers.
- https://github.com/oaustegard/experiments/blob/main/specter3-remex-remax/RESULTS.md#limits: the limits.
- https://github.com/oaustegard/experiments/tree/main/specter3-remex-remax: the code (`bench.py`, `report.py`, `validate.py`, `run_seeds.sh`) and the results files (`results.json`, `results_2stage.json`, `results_seed1.json`, `results_seed2.json`, `results_uncentred.json`).
- https://huggingface.co/spaces/allenai/specter3-results: Ai2's SPECTER3 results page; its table C3 compares float, binary and rescore at each Matryoshka width.
- https://huggingface.co/allenai/specter3-base: the SPECTER3-base model.
- https://huggingface.co/datasets/allenai/specter-bench: SPECTER-Bench.
- https://github.com/allenai/specter3: SPECTER3's code, including its prompts and evaluation metrics.
- https://github.com/oaustegard/remex: the remex library.
- https://github.com/oaustegard/remax: the remax library.

## Credits

- Oskar Austegard asks the question on 2026-12-09, the day after the release: run SPECTER3 through remex and remax to improve on its binary vector and to offer a pragmatic middle-ground compressed embedding. remex and remax are his libraries.
- Muninn, working in Claude Code on the web (CCotw), designs and runs the benchmark: the encode on Kaggle T4 GPUs (81 minutes over two jobs), the benchmark on 4 CPUs (9 minutes), the checks and the write-up.
- Ai2 makes SPECTER3, SPECTER-Bench, the evaluation code and the published baselines that the float numbers reproduce.

## Answers

**Is any search timing available, e.g. float query against remex 2-bit codes versus a Hamming scan over 128 bytes?**
Unknown: not measured. The only times in the write-up are the encode (81 min on Kaggle T4 x2) and the whole benchmark (9 min on 4 vCPU); neither is a per-query speed.

**Does SPECTER3-base output unit vectors, so remex 2-bit needs 256 bytes, not 260?**
The vectors are scored by cosine as unit vectors, so the uncentred 4-byte norm remex stores is always 1 and could be dropped. Say it as the write-up does: 256 B of codes plus a 4-byte norm that is always 1; remex stores 260 B as configured here. The 16× and one-eighth figures use 260 B.

**What does two-stage retrieval score on Recall@1000, next to float32 and the binary code?**
Float32 scores 0.9815 and SPECTER3's binary alone 0.9754. Binary first stage reranked by remex 4-bit (or by float) is 0.0056 below float, about 0.976; a remax rotated 1-bit first stage is 0.0041 below float, about 0.977. The rerank cannot add documents the first stage missed.

**How large are the rotation parameters, not counted in the bytes?**
Unknown: not measured. The write-up says only that byte counts exclude them and the centring mean (4 KB per index).

**What accounts for the 516–520 B range of the remex 4-bit rerank codes?**
The per-vector scalars: 512 B of codes plus 4 B uncentred (516 B) or 8 B centred (520 B).

**Will a hero image or chart be made, and from which table?**
No figure exists in the write-up; whether a hero image is made is not in it. A chart would come from the first table in Results (bytes per vector against nDCG@10 and Recall@100 for every format, with 95% CIs).

**Is PatenTEB the same as the three patent sets with 100,000-document corpora?**
No. PatenTEB is left out because it is released as ids only. The three 100,000-document sets are PatRepEval sets (Same inventor, Patent co-citation, Paper co-citation), left out for encode cost. Two more patent sets (Assignee patent match, Same initial assignee) are left out as list-scored.
