# specter3-remex-remax: SPECTER3-base through SPECTER3's own binary baselines, remax and remex

**Started:** 2026-12-09 · **Status:** done (SPECTER3-base, 29 of 54 test sets) · **Runtime:** encode 81 min on Kaggle T4 x2 (two jobs), benchmark 9 min on 4 vCPU

At 128 bytes per vector, the float query is what matters. SPECTER3's own float-query rescore beats its Hamming binary by +0.0066 nDCG@10 and +0.0128 Recall@100. A randomly rotated sign code (remax `SignBitQuantizer`) adds +0.002 to +0.004 nDCG@10 and +0.002 to +0.003 R@100 under Hamming, at every one of three rotation seeds. With a float query it ties rescore: +0.0005 to +0.0025 nDCG@10 across seeds, R@100 within ±0.001. For a middle ground, remex 2-bit at the full 1,024 dimensions (256 B of codes) is 16× smaller than float32 and loses 0.001 nDCG@10 and 0.002 R@100. That beats Matryoshka truncation to 512 floats (2 KB) on every metric at an eighth of the bytes. remex 3-bit (384 B) and 4-bit (512 B) match float within 0.0005.

## Question

Ai2 released SPECTER3 on 2026-12-08 ([results](https://huggingface.co/spaces/allenai/specter3-results), [models](https://huggingface.co/allenai/specter3-base), [SPECTER-Bench](https://huggingface.co/datasets/allenai/specter-bench), [code](https://github.com/allenai/specter3)). The models are Matryoshka-trained so that "truncated and binary embeddings stay usable for indexing at Semantic Scholar scale". The results page (table C3) compares three formats at each Matryoshka width:

- `float`: the first d dimensions, renormalised, cosine.
- `binary`: the sign of each raw dimension, ranked by Hamming distance. 1,024 bits = 128 B, which the page calls "S2's production index format".
- `rescore`: a float query scored against the binary documents.

For SPECTER3-base over all 54 test sets, the page reports float / binary / rescore nDCG@10 of .828 / .815 / .821 and whole-corpus R@100 of .824 / .802 / .816. The binary code has no centring and no rotation. This experiment asks two things. Do remax and remex improve on that code at the same 128 B? And what does a compressed format between 128 B and 4 KB cost in quality?

## Setup

- **Model:** `allenai/specter3-base` (0.6B, Qwen3, 1,024 dims, last-token pooling) through sentence-transformers 6.x, max length 4,096 tokens. Encoded in fp16 on Kaggle T4 GPUs (`encode_job.py`, `encode_worker.py`). The checks below compare it with a CPU fp32 encode of 64 texts and with the published bf16 numbers.
- **Prompts:** as SPECTER3 is evaluated (`src/specter3/prompts.py`, models.yaml `prompts: asymmetric`). Queries of asymmetric sets get `Instruct: <task instruction>\nQuery: `. Documents and both sides of symmetric sets get no prompt.
- **Sets:** 29 of the 54 test sets (`select_sets.py`). These are the sets whose text the release ships (route `data`), scored per query, on passages or abstracts. Not included:
  - sets released as ids only: SciDocs, NFCorpus, TREC-COVID, TREC BioGen, HealthVer, MeSH, BELB, PatenTEB, LR-Bench;
  - list-scored sets: S2AND, Assignee patent match, Same initial assignee;
  - the whole-paper set (Quote, long context);
  - three PatRepEval sets with 100k-document corpora, left out for encode cost (Same inventor, Patent and Paper co-citation).

  That leaves 292,849 unique texts.
- **Settings:**
  - **Ranking:** nDCG@10 of each labelled row against its own candidates.
  - **Retrieval:** each query against its split's whole corpus, R@100 and R@1000 on the 26 sets where every query ranks more than 1,000 documents (all but ADHTEB, LitSearch and MIR).

  `sbdata.py` re-implements the release readers. `bench.py`'s metrics agree with SPECTER3's `eval/metrics.py` on 2,300 tie-heavy random rows (0 mismatches). Ties favour positives in ranking and go against relevant documents in retrieval, as theirs do, which matters for Hamming scores.
- **Arms** (`bench.py` docstring):
  - **SPECTER3's three formats at d = 1,024 / 512 / 256:** float, binary (Hamming computed as ±1 dot products) and rescore.
  - **remax 0.3.0 `SignBitQuantizer`** (Haar rotation, seed 0). Symmetric (binarised query, Hamming) and asymmetric (rotated float query against the codes), each with and without centring on the corpus mean.
  - **remax `StackedSignBitQuantizer`** with k = 2.
  - **remex 2.2.1 `Quantizer`** (randomized Hadamard rotation) at 1/2/3/4/8 bits, centred and uncentred. Scored the way remex's search paths score (`_score_vectors`), float query.
  - **One global int8 scale.**
  - **Two-stage retrieval:** top 1,000 by a 1-bit code, reranked by float or by remex 4-bit.

  The centring mean is one vector per width, pooled over every retrieval-corpus document of every set.
- **Bytes:** codes per vector as stored. remex stores per-vector fp32 scalars as well: 4 B uncentred, 8 B centred. They are counted in the tables. For unit vectors the uncentred 4 B norm is always 1 and could be dropped.
- **Statistics:** macro mean over sets. The 95% CIs come from 2,000 paired bootstrap draws that resample queries within each set and re-average over sets (`report.py`).

## Checks

- **Encode fidelity:** T4 fp16 against CPU fp32 on 64 texts. Cosine ≥ 0.99976, 0.33% of sign bits differ, and pairwise similarities differ by at most 0.0009.
- **Reproduction:** our float1024 ranking nDCG@10 matches the published SPECTER3-base number on all 29 sets. Mean |Δ| is 0.0004 and the largest is 0.0017 (Search _out); `validate.py` prints the table.
- **Baseline gaps:** on our subset, binary and rescore trail float by 0.0147 and 0.0080 nDCG@10. On all 54 sets the page reports 0.013 and 0.007.

## Results

Each arm against SPECTER3's binary at 1,024 dims (`report.py results bin1024`):

| arm | B/vec | rank nDCG@10 | Δ vs binary [95% CI] | R@100 | Δ vs binary [95% CI] | R@1000 |
|---|---:|---:|---|---:|---|---:|
| float 1024 (fp32) | 4,096 | 0.8228 | +0.0147 [+0.0135, +0.0159] | 0.9013 | +0.0210 [+0.0198, +0.0223] | 0.9815 |
| float 512 (Matryoshka) | 2,048 | 0.8211 | +0.0130 [+0.0116, +0.0145] | 0.8920 | +0.0117 [+0.0103, +0.0131] | 0.9803 |
| float 256 (Matryoshka) | 1,024 | 0.8079 | −0.0003 [−0.0020, +0.0015] | 0.8732 | −0.0071 [−0.0088, −0.0056] | 0.9762 |
| int8, 1024 | 1,024 | 0.8228 | +0.0147 [+0.0135, +0.0159] | 0.9012 | +0.0208 [+0.0196, +0.0221] | 0.9815 |
| int8, 512 | 512 | 0.8210 | +0.0129 [+0.0115, +0.0143] | 0.8918 | +0.0115 [+0.0101, +0.0129] | 0.9803 |
| **remex 4-bit, 1024 uncentred** | 516 | 0.8229 | +0.0148 [+0.0135, +0.0160] | 0.9011 | +0.0207 [+0.0196, +0.0220] | 0.9815 |
| **remex 3-bit, 1024 centred** | 392 | 0.8227 | +0.0146 [+0.0134, +0.0159] | 0.9008 | +0.0204 [+0.0192, +0.0217] | 0.9815 |
| remex 4-bit, 512 centred | 264 | 0.8207 | +0.0125 [+0.0111, +0.0140] | 0.8916 | +0.0112 [+0.0099, +0.0126] | 0.9803 |
| **remex 2-bit, 1024 uncentred** | 260 | 0.8217 | +0.0136 [+0.0123, +0.0149] | 0.8993 | +0.0190 [+0.0178, +0.0203] | 0.9812 |
| remex 2-bit, 1024 centred | 264 | 0.8219 | +0.0138 [+0.0125, +0.0151] | 0.8992 | +0.0189 [+0.0177, +0.0201] | 0.9811 |
| remax k=2 asym, 1024 | 256 | 0.8204 | +0.0123 [+0.0110, +0.0136] | 0.8975 | +0.0172 [+0.0160, +0.0184] | 0.9805 |
| remex 1-bit, 1024 centred | 136 | 0.8174 | +0.0092 [+0.0078, +0.0107] | 0.8942 | +0.0139 [+0.0127, +0.0151] | 0.9800 |
| remex 2-bit, 512 centred | 136 | 0.8175 | +0.0094 [+0.0079, +0.0109] | 0.8890 | +0.0086 [+0.0072, +0.0100] | 0.9793 |
| remex 4-bit, 256 centred | 136 | 0.8074 | −0.0008 [−0.0026, +0.0011] | 0.8726 | −0.0077 [−0.0093, −0.0061] | 0.9761 |
| **remax 1-bit asym, 1024 uncentred** | 128 | 0.8173 | +0.0091 [+0.0077, +0.0105] | 0.8939 | +0.0135 [+0.0123, +0.0148] | 0.9797 |
| remax 1-bit asym, 1024 centred | 128 | 0.8172 | +0.0090 [+0.0077, +0.0103] | 0.8942 | +0.0138 [+0.0125, +0.0151] | 0.9798 |
| S3 rescore 1024 | 128 | 0.8148 | +0.0066 [+0.0056, +0.0077] | 0.8932 | +0.0128 [+0.0119, +0.0138] | 0.9794 |
| centred sign, no rotation, float query | 128 | 0.8151 | +0.0069 [+0.0058, +0.0080] | 0.8930 | +0.0127 [+0.0117, +0.0137] | 0.9792 |
| remax k=2 asym, 512 | 128 | 0.8140 | +0.0059 [+0.0043, +0.0075] | 0.8853 | +0.0049 [+0.0035, +0.0063] | 0.9791 |
| **remax 1-bit sym, 1024 uncentred** | 128 | 0.8126 | +0.0044 [+0.0029, +0.0059] | 0.8833 | +0.0030 [+0.0016, +0.0042] | 0.9770 |
| remax 1-bit sym, 1024 centred | 128 | 0.8119 | +0.0038 [+0.0022, +0.0052] | 0.8831 | +0.0028 [+0.0014, +0.0041] | 0.9770 |
| S3 binary 1024 | 128 | 0.8081 | — | 0.8803 | — | 0.9754 |
| remax 1-bit asym, 512 uncentred | 64 | 0.8068 | −0.0013 [−0.0029, +0.0004] | 0.8789 | −0.0014 [−0.0030, +0.0000] | 0.9772 |
| S3 rescore 512 | 64 | 0.8065 | −0.0016 [−0.0030, −0.0002] | 0.8778 | −0.0025 [−0.0038, −0.0012] | 0.9760 |
| S3 binary 512 | 64 | 0.7963 | −0.0118 [−0.0133, −0.0104] | 0.8545 | −0.0259 [−0.0273, −0.0244] | 0.9681 |
| remax 1-bit asym, 256 uncentred | 32 | 0.7856 | −0.0225 [−0.0246, −0.0205] | 0.8455 | −0.0348 [−0.0368, −0.0329] | 0.9698 |
| S3 rescore 256 | 32 | 0.7832 | −0.0249 [−0.0268, −0.0230] | 0.8444 | −0.0360 [−0.0379, −0.0342] | 0.9673 |
| S3 binary 256 | 32 | 0.7671 | −0.0410 [−0.0430, −0.0390] | 0.7947 | −0.0856 [−0.0882, −0.0831] | 0.9464 |

The rest are in `results.json` and `results_attr.json`. The 1-bit arms against S3 rescore 1024 (`report.py results rescore1024`):

| arm | rank Δ vs rescore [95% CI] | R@100 Δ | R@1000 Δ |
|---|---|---|---|
| remax 1-bit asym, uncentred | +0.0025 [+0.0012, +0.0037] | +0.0007 [−0.0003, +0.0017] | +0.0004 [−0.0001, +0.0008] |
| remex 1-bit centred (136 B) | +0.0026 [+0.0013, +0.0039] | +0.0011 [+0.0001, +0.0020] | +0.0006 [+0.0002, +0.0010] |
| centred sign, no rotation | +0.0003 [−0.0005, +0.0010] | −0.0002 [−0.0007, +0.0004] | −0.0002 [−0.0004, −0.0000] |
| remex 2-bit, 1024 uncentred | +0.0069 [+0.0059, +0.0080] | +0.0062 [+0.0052, +0.0071] | +0.0018 [+0.0014, +0.0022] |

Two-stage retrieval, against float 1024 (`report.py results_2stage float1024`):

| first stage (RAM) → rerank of top 1,000 (disk) | bytes | R@100 Δ vs float | R@1000 Δ vs float |
|---|---|---|---|
| S3 binary → float | 128 + 4,096 | −0.0001 | −0.0056 [−0.0062, −0.0051] |
| S3 binary → remex 4-bit | 128 + 520 | −0.0003 [−0.0006, −0.0001] | −0.0056 |
| remax 1-bit sym → remex 4-bit | 128 + 520 | −0.0003 [−0.0006, −0.0000] | −0.0041 [−0.0047, −0.0036] |

## Findings

1. **Rotation improves the Hamming 1-bit code; with a float query it ties rescore. Centring does nothing.**
   - SPECTER3-base vectors are close to isotropic: the corpus mean has norm 0.095 and two random documents have cosine 0.009.
   - Centring changes no 1-bit result at 1,024 dims by more than 0.0007.
   - A randomly rotated sign code beats the raw sign code with a binarised query too: +0.0044 [+0.0029, +0.0059] nDCG@10 and +0.0030 R@100, with the same 128 B, the same Hamming scan and no stored mean.
   - With a float query, rotation adds +0.0025 [+0.0012, +0.0037] nDCG@10 over SPECTER3's rescore at seed 0, but +0.0009 and +0.0005 at seeds 1 and 2, whose CIs span zero; R@100 is +0.0004 to +0.0008 at every seed. The float-query gain over rescore is within seed noise. A centred sign code without rotation ties rescore (+0.0003).
   - The Hamming gain holds at every seed: remax sym uncentred against S3 binary is +0.0044 / +0.0024 / +0.0028 nDCG@10 and +0.0030 / +0.0021 / +0.0027 R@100 at seeds 0 / 1 / 2, all CIs above zero (`results_seed1.json`, `results_seed2.json`, `run_seeds.sh`).
   - A plausible reason is unequal coordinate scales. Three output dimensions (2, 13 and 35) are zero to within 1e-36 in every vector of the 40,000-vector shard checked, so their sign bits carry nothing. The top 10% of dimensions hold 17% of the variance, against 10% if it were spread evenly. This was measured, but not tested as the cause.
   - At seed 0 the asymmetric gain is positive on 21 of 29 sets, largest on QASPER (+0.012), long-query quote (+0.010) and the PatRepEval paper-to-patent set (+0.008).

2. **At 128 B the float query matters more than the code.** SPECTER3's rescore recovers 0.0066 of the 0.0147 gap between binary and float. Rotation recovers 0.0005 to 0.0025 more depending on the seed, which leaves about 0.006. For SPECTER3 the headroom at 1 bit is small, which matches the remax README's note on GOR-style, uniformity-trained encoders. On SPECTER2, centring gave the largest 1-bit lift.

3. **Quantize all 1,024 dimensions rather than truncate the Matryoshka prefix.**
   - remex 2-bit at 1,024 dims (260 B) beats float at 512 dims (2,048 B): +0.0006 nDCG@10 and +0.0073 R@100.
   - remex 1-bit at 1,024 dims (136 B) beats float at 256 dims (1,024 B): +0.0095 nDCG@10 and +0.0210 R@100.
   - At 136 B, 2-bit × 512 ties 1-bit × 1,024 on ranking but loses 0.005 R@100. 4-bit × 256 loses 0.010 nDCG@10 and 0.022 R@100.
   - At the same bytes, more dimensions beat more bits. The EmbeddingGemma 2 evaluation found the same on 2026-10-10. Below 512 dims, SPECTER3's Matryoshka training does not make up for the dimensions it drops.

4. **remex 2-bit uncentred at 1,024 dims is the middle ground.**
   - It stores 256 B of codes plus a 4 B norm that is always 1 for unit vectors. That is 16× smaller than float32 and 2× the binary index.
   - Against float it changes nDCG@10 by −0.0011, R@100 by −0.0020 and R@1000 by −0.0003.
   - remex 3-bit (392 B centred, 388 B uncentred) and 4-bit (516 B) are within 0.0007 of float on every metric (`results_uncentred.json`).
   - int8 needs 1,024 B for the same quality.
   - Centring is not worth its extra 4 B here (2-bit centred 0.8219 against uncentred 0.8217).

5. **Two-stage retrieval reaches float quality within its first stage's recall.**
   - A 128 B binary index whose top 1,000 is reranked from remex 4-bit codes (520 B centred or 516 B uncentred, on disk) matches float R@100 within 0.0003 and float nDCG@10 within 0.0003.
   - R@1000 is set by the first stage. The rotated remax code lifts that ceiling by +0.0016 over SPECTER3's binary, at the same index format.

## Limits

- One model (SPECTER3-base). small (Gemma 3, eager attention) and large (4B) were not run.
- 29 of 54 test sets. The missing ones include the list-scored sets and all of PatenTEB.
- The encode is fp16 on T4, not the authors' bf16 on A100. Float numbers reproduce within 0.002 per set.
- The 1-bit arms and remex 2-bit were rerun at rotation seeds 1 and 2 (`run_seeds.sh`); remex 2-bit moves by at most 0.0007, the 1-bit arms by up to 0.002 nDCG@10. Other arms use seed 0 only.
- Bytes count codes and remex's per-vector scalars, not the centring mean (4 KB per index) or rotation parameters.
- The cause of the Hamming rotation gain (dead dimensions, unequal scales) is unproven. The dead-dimension check covered one shard of 40,000 vectors.

## Files

`select_sets.py`, `sbdata.py` (readers), `encode_job.py` + `encode_worker.py` + `make_job.py` (Kaggle encode), `fidelity_ref.py`, `bench.py` (rotation seed from `BENCH_SEED`), `report.py`, `validate.py`, `run_bench.sh`, `run_seeds.sh`. Results: `results.json`, `results_2stage.json`, `results_attr.json`, `results_seed1.json`, `results_seed2.json`, `results_uncentred.json` and their `_perquery.npz` (per-row nDCG@10, per-query R@100 / R@1000 / nDCG@10). Embeddings are not committed: 292,849 × 1,024 fp16, 0.6 GB.
