# pplx-pool-remex — token pooling and remex bits on pplx-embed-v2-late-0.6b

**Started:** 2026-12-10 · **Status:** done (SciFact, NFCorpus) · **Runtime:** encode 7.3 min on Kaggle T4 x2, bench 27 min on 4 vCPU

## Answer

pplx-embed-v2-late-0.6b is Perplexity's late-interaction (ColBERT-style) embedder: it stores one 128-number vector per token. The index shrinks two ways: pooling merges each document's most similar token vectors, and remex quantization stores each number in fewer bits. On LateOn, another ColBERT, pooled tokens at 2 to 4 bits beat every token at 1 bit in fewer bytes (`lateon-pool-remex`). Does the same hold for pplx?

Yes on NFCorpus; on SciFact the margin's interval touches zero. A quarter of each document's tokens at 4 bits (5.8 KB per document) scores +0.023 nDCG@10 over every token at 1 bit (7.7 KB) on NFCorpus <!-- @evidence[[summary.json#nfcorpus.pairs.st pf4 4-bit vs none 1-bit.delta.0]] --> (+0.017 to +0.031) and ties float32 at 1/28 of its size. On SciFact the same arm scores +0.0065 <!-- @evidence[[summary.json#scifact.pairs.st pf4 4-bit vs none 1-bit.delta.0]] -->, and half the tokens at 2 bits +0.0075 <!-- @evidence[[summary.json#scifact.pairs.st pf2 2-bit vs none 1-bit.delta.0]] -->, both intervals starting just below zero.

Halving the tokens is free in float32 (+0.0008, +0.0009); going from 2 bits to 1 costs 0.014 to 0.015. Use half the tokens at 2 bits or a quarter at 4 bits, about 6 KB per document. A third collection would settle SciFact.

## Findings

1. **A quarter of the tokens at 4 bits beats every token at 1 bit on NFCorpus by +0.023, interval clear of zero, at 75% of the bytes** <!-- @evidence[[summary.json#nfcorpus.pairs.st pf4 4-bit vs none 1-bit.delta.0]] -->, ahead in 4 of 4 rotation seeds. Half the tokens at 2 bits: +0.019 <!-- @evidence[[summary.json#nfcorpus.pairs.st pf2 2-bit vs none 1-bit.delta.0]] -->. A quarter at 2 bits, 3.2 KB: +0.016 <!-- @evidence[[summary.json#nfcorpus.pairs.st pf4 2-bit vs none 1-bit.delta.0]] -->. (`results_nfcorpus.jsonl`)
2. **On SciFact the pooled arms lead every-token-at-1-bit by under 0.01, intervals touching zero.** Half the tokens at 2 bits +0.0075 [−0.0011, +0.0153], 4 of 4 seeds; a quarter at 4 bits +0.0065 [−0.0033, +0.0163], 3 of 4, at 6.0 and 5.4 KB against 7.2 KB. (`results_scifact.jsonl`)
3. **Pooling by two is free in floats; pooling by four costs SciFact 0.007.** Float32 MaxSim on half the tokens: +0.0008 SciFact <!-- @evidence[[summary.json#scifact.pairs.st pf2 fp32 vs none fp32.delta.0]] -->, +0.0009 NFCorpus <!-- @evidence[[summary.json#nfcorpus.pairs.st pf2 fp32 vs none fp32.delta.0]] -->. A quarter: −0.0071 SciFact <!-- @evidence[[summary.json#scifact.pairs.st pf4 fp32 vs none fp32.delta.0]] --> (interval −0.016 to +0.001), +0.0019 NFCorpus. SciFact's quarter-token cost is why its 4-bit arm gains less there.
4. **Going from 2 bits to 1 costs 0.014 on SciFact and 0.015 on NFCorpus** <!-- @evidence[[summary.json#scifact.pairs.none 2-bit vs none 1-bit.delta.0]] --> <!-- @evidence[[summary.json#nfcorpus.pairs.none 2-bit vs none 1-bit.delta.0]] -->, both intervals clear of zero and 4 of 4 seeds, against 0.010 and 0.0085 on LateOn.
5. **Unpooled 2-bit codes score −0.0069 against float32 on NFCorpus** <!-- @evidence[[summary.json#nfcorpus.pairs.none 2-bit vs none fp32.delta.0]] -->, interval clear of zero, and tie it on SciFact (+0.0017). 8 bits matches float32 on both corpora (+0.0001, +0.0003).
6. **The Kaggle T4 encode reproduces the CPU encode of `pplx-embed-v2-quant` (2026-10-10)**: SciFact float32 nDCG@10 0.7802 <!-- @evidence[[summary.json#scifact.rows.none fp32.ndcg]] --> and 1,559,411 tokens, both identical. NFCorpus float32 scores 0.4069 (320 tokens per document).

## Method

- **Model:** `perplexity-ai/pplx-embed-v2-late-0.6b`, sentence-transformers 6.3 `MultiVectorEncoder`, transformers 5.27, float32 on Kaggle T4 x2 (`encode_job.py`, one corpus per GPU). Card settings: `[Q] `/`[D] ` prompts, query length 1024, document length 4096, no query expansion, document-side punctuation skiplist. Every token vector has length 1 to within 2e-7.
- **Corpora:** BEIR SciFact (5,183 docs, 300 test queries, 300.9 tokens/doc) and NFCorpus (3,633 docs, 323 queries, graded qrels, 319.6 tokens/doc).
- **Pooling:** sentence-transformers `HierarchicalTokenPooling` at pool factor 2 and 4 (Ward on 1 − cos, first token kept, cluster means renormalised), applied to the stored unpooled tokens.
- **Codec and scoring:** remex 2.2.1 `RemexIndex(similarity="maxsim", center=True, dim=128)` at 1, 2, 4 and 8 bits, which subtracts the corpus mean token, rotates and rounds each coordinate, and scores queries from the codes directly. Rotation seeds 42, 1, 2, 3. A document's score is MaxSim: each query token takes its highest similarity over the document's tokens, summed. Float arms compute it exactly on float32 tokens. Every query against every document; query-time cost not measured.
- **Bytes per document:** remex's `nbytes` (codes plus two float32 per vector), the count `lateon-pool-remex` round 3 used. The "codes only" column drops the two floats, the count `pplx-embed-v2-quant` used (9.6 KB at 2 bits there).
- **Statistics:** nDCG@10. Each quantized arm's per-query score is its mean over the four seeds; differences get a 5,000-resample paired bootstrap over queries (95% CI), with the count of seeds in which a beat b.
- **Arms:** `none` (every token) at 1, 2, 4, 8 bits; `st pf2` (half the tokens) at 1, 2, 4 bits; `st pf4` (a quarter) at 2, 4, 8 bits; and each of the three token sets in float32. `st` is sentence-transformers pooling. The quantized arms other than `st pf2 1-bit` are `lateon-pool-remex` round 3's, so the two models compare row for row.

Reproduce:

```
pip install "sentence-transformers>=6.3" "remex>=2.2" kagglesdk requests
# Kaggle API token saved for the proxy (claude-workspace docs/kaggle.md)
sed 's/__LIMIT__/0/' encode_job.py > /tmp/job.py      # 0 = every document; 100 = pilot (100 shortest + 100 longest)
python3 <claude-workspace>/scripts/kaggle_job.py push pplx-pool-encode /tmp/job.py --accel gpu --internet
python3 <claude-workspace>/scripts/kaggle_job.py pull pplx-pool-encode .work/
python3 bench.py      # reads .work/<corpus>/tokens.npy etc.; writes results_<corpus>.jsonl, resumable
python3 report.py     # tables + summary.json
```

## Log

### 2026-12-10 — round 1

Asked by Oskar on 2026-12-09: did the pplx index work try token pooling, and is the model worth revisiting? Predictions were written in `PLAN.md` before the encode. The pilot (200 shortest and longest documents per corpus) ran in 1.3 min. The full encode took 7.3 min (about 4,400 tokens/s per T4) and the bench took 27 min.

| # | prediction | measured | |
|---|---|---|---|
| P1 | SciFact fp32 0.780 ± 0.003 | 0.7802 | hit |
| P2 | 2 → 1 bit costs 0.005–0.020, SciFact | 0.0140 | hit |
| P3 | pool factor 2 in fp32: −0.005 to +0.003 | +0.0008, +0.0009 | hit |
| P4 | half at 2 bits − every token at 1 bit: +0.005 to +0.020, CI clear on SciFact | +0.0075, CI −0.0011 to +0.0153 (SciFact); +0.0190 (NFCorpus) | point hit, CI miss on SciFact |
| P5 | quarter at 4 bits − every token at 1 bit: −0.005 to +0.015 | +0.0065 (SciFact); +0.0233 (NFCorpus) | hit on SciFact, above range on NFCorpus |
| P6 | 50% / 25% tokens kept | 50.1% / 25.1% (SciFact) | hit |

SciFact, mean over seeds:

| arm | tok/doc | B/doc (remex) | B/doc (codes only) | nDCG@10 |
|---|---:|---:|---:|---:|
| none fp32 | 300.9 | 154,046 | 154,046 | 0.7802 |
| st pf2 fp32 | 150.7 | 77,149 | 77,149 | 0.7809 |
| st pf4 fp32 | 75.6 | 38,702 | 38,702 | 0.7731 |
| none 1-bit | 300.9 | 7,221 | 4,814 | 0.7678 |
| none 2-bit | 300.9 | 12,035 | 9,628 | 0.7818 |
| none 4-bit | 300.9 | 21,663 | 19,256 | 0.7807 |
| none 8-bit | 300.9 | 40,918 | 38,511 | 0.7802 |
| st pf2 1-bit | 150.7 | 3,616 | 2,411 | 0.7584 |
| st pf2 2-bit | 150.7 | 6,027 | 4,822 | 0.7754 |
| st pf2 4-bit | 150.7 | 10,849 | 9,644 | 0.7813 |
| st pf4 2-bit | 75.6 | 3,024 | 2,419 | 0.7698 |
| st pf4 4-bit | 75.6 | 5,442 | 4,838 | 0.7743 |
| st pf4 8-bit | 75.6 | 10,280 | 9,675 | 0.7729 |

NFCorpus, mean over seeds:

| arm | tok/doc | B/doc (remex) | B/doc (codes only) | nDCG@10 |
|---|---:|---:|---:|---:|
| none fp32 | 319.6 | 163,649 | 163,649 | 0.4069 |
| st pf2 fp32 | 160.1 | 81,952 | 81,952 | 0.4078 |
| st pf4 fp32 | 80.3 | 41,103 | 41,103 | 0.4088 |
| none 1-bit | 319.6 | 7,671 | 5,114 | 0.3851 |
| none 2-bit | 319.6 | 12,785 | 10,228 | 0.4000 |
| none 4-bit | 319.6 | 23,013 | 20,456 | 0.4060 |
| none 8-bit | 319.6 | 43,469 | 40,912 | 0.4072 |
| st pf2 1-bit | 160.1 | 3,842 | 2,561 | 0.3861 |
| st pf2 2-bit | 160.1 | 6,402 | 5,122 | 0.4041 |
| st pf2 4-bit | 160.1 | 11,524 | 10,244 | 0.4072 |
| st pf4 2-bit | 80.3 | 3,211 | 2,569 | 0.4009 |
| st pf4 4-bit | 80.3 | 5,780 | 5,138 | 0.4084 |
| st pf4 8-bit | 80.3 | 10,918 | 10,276 | 0.4085 |

Paired differences, Δ a − b [95% CI], seeds with a > b:

| a | b | SciFact | NFCorpus |
|---|---|---|---|
| none 2-bit | none 1-bit | +0.0140 [+0.0065, +0.0217] 4/4 | +0.0149 [+0.0096, +0.0203] 4/4 |
| st pf2 2-bit | none 1-bit | +0.0075 [−0.0011, +0.0153] 4/4 | +0.0190 [+0.0130, +0.0252] 4/4 |
| st pf4 4-bit | none 1-bit | +0.0065 [−0.0033, +0.0163] 3/4 | +0.0233 [+0.0165, +0.0306] 4/4 |
| st pf4 2-bit | none 1-bit | +0.0020 [−0.0071, +0.0106] 3/4 | +0.0157 [+0.0097, +0.0219] 4/4 |
| st pf2 1-bit | none 1-bit | −0.0094 [−0.0166, −0.0026] 0/4 | +0.0010 [−0.0027, +0.0047] 2/4 |
| st pf4 4-bit | st pf2 2-bit | −0.0010 [−0.0082, +0.0064] 2/4 | +0.0043 [+0.0001, +0.0086] 3/4 |
| st pf2 4-bit | none 2-bit | −0.0005 [−0.0057, +0.0043] 2/4 | +0.0072 [+0.0030, +0.0115] 4/4 |
| st pf4 4-bit | none 8-bit | −0.0059 [−0.0151, +0.0025] 0/4 | +0.0012 [−0.0034, +0.0058] 3/4 |
| none 1-bit | none fp32 | −0.0123 [−0.0232, −0.0016] | −0.0218 [−0.0293, −0.0146] |
| st pf2 fp32 | none fp32 | +0.0008 [−0.0051, +0.0063] | +0.0009 [−0.0028, +0.0046] |
| st pf4 fp32 | none fp32 | −0.0071 [−0.0162, +0.0012] | +0.0019 [−0.0041, +0.0074] |

Reading at the time: NFCorpus rewards pooling more than LateOn did (+0.019 against +0.008 for half the tokens at 2 bits), and SciFact less (+0.0075 against +0.012). The quarter-token float cost on SciFact (−0.007) is the visible difference between the two corpora. Pooling by two at 1 bit does not help: halving the bytes again below 1-bit codes loses 0.009 on SciFact.
