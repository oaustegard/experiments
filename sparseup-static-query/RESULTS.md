# sparseup-static-query: SparseUp v2 queries from a static token table

A static table does not replace SparseUp v2's query encoder. Against the same document vectors, the best
table arm scores 0.459 macro nDCG@10 on four BEIR sets where the full query encoder scores 0.551, a loss of
0.092 [0.082, 0.101]. On the MSD fixture the query's own tokens with no table at all do as well as either
table. The table arms still beat Shimmer (0.425) and BM25 (0.410) on the same BEIR sets, so SparseUp's
document expansion alone is worth about 0.03 over Shimmer with nothing but a tokenizer at query time.

SparseUp v2 (`Linkup-Platform/linkup-sparseup-embed-v2`, ModernBERT-base, 150M parameters, a 151 MB browser
pack) is a learned sparse retriever: a text becomes weighted vocabulary terms and scoring is a dot product.
Documents are encoded once, offline. Oskar asked on 2026-12-11 whether the query side could become a static
token table so that a query needs no model. [`PLAN.md`](PLAN.md) holds the design and ten predictions,
committed before any run.

## Arms

All arms score the same SparseUp document vectors.

| arm | query vector |
|---|---|
| encoder | the full query encoder |
| tokens, binary | the query's own tokens after SparseUp's case-and-space fold, weight 1 |
| tokens, IDF | the same tokens weighted by IDF over the searched corpus's document vectors |
| weight table | the same tokens, each weighted by one stored scalar: the mean weight the encoder gives that token's own dimension |
| expansion table | each token looks up a stored row of up to 12 weighted terms; the query vector is the maximum over its tokens' rows |

The encoder emits at most 12 terms per token position and takes the maximum over positions, so the expansion
table is the encoder's own pooling rule with each position's output replaced by its average over contexts.
Both tables were fitted on 200,000 MS MARCO queries. 14,855 of the 50,370 vocabulary tokens occur at least
5 times there; the rest take their row and weight from encoding the token alone as a one-token query. The
expansion table has 483,451 entries.

## BEIR results

nDCG@10, test queries, documents at 512 tokens (`results/beir.json`). Brackets are 95% paired bootstrap
intervals on the difference from the encoder.

| arm | SciFact | NFCorpus | FiQA | ArguAna | macro | macro vs encoder |
|---|---|---|---|---|---|---|
| encoder | 0.7476 | 0.3894 | 0.5060 | 0.5616 | 0.5511 | |
| tokens, binary | 0.6819 | 0.3163 | 0.3332 | 0.4349 | 0.4416 | −0.1095 [−0.1197, −0.1005] |
| tokens, IDF | 0.6796 | 0.3112 | 0.3008 | 0.4340 | 0.4314 | −0.1197 [−0.1311, −0.1102] |
| weight table | 0.6998 | 0.3201 | 0.3607 | 0.4564 | 0.4592 | −0.0919 [−0.1014, −0.0824] |
| expansion table | 0.7012 | 0.3147 | 0.3751 | 0.4387 | 0.4574 | −0.0937 [−0.1031, −0.0849] |

For scale, `shimmer/RESULTS.md` records Shimmer at 0.425 and BM25 at 0.410 macro on the same four sets.

## MSD results

The 1,241-abstract MSD fixture of `shimmer/domain-msd`, identifier queries, test split, R@10
(`results/msd.json`). "Fused" is a z-score fusion with Shimmer arm C, weight chosen on dev. Shimmer C alone
scores 0.8192.

| arm | alias text, alone | alias text, fused | raw text, alone | raw text, fused |
|---|---|---|---|---|
| encoder | 0.7995 | 0.8634 | 0.6830 | 0.8502 |
| tokens, binary | 0.7351 | 0.8491 | 0.5918 | 0.8488 |
| tokens, IDF | 0.7329 | 0.8456 | 0.6059 | 0.8474 |
| weight table | 0.7249 | 0.8435 | 0.5866 | 0.8449 |
| expansion table | 0.6757 | 0.8434 | 0.5396 | 0.8363 |

On alias-rewritten text the fused binary-token arm is 0.0144 [0.0045, 0.0245] below the fused encoder. The
earlier fusion of Shimmer C with BM25 scored 0.841.

## Findings

1. **The encoder reproduces.** Macro 0.5511 against the 0.5521 recorded in `sparseup-v2/remex`, in fp32
   here and bf16 there. MSD reproduces 0.7995 alone and 0.8634 fused.

2. **Both tables lose about 0.09 macro, and they tie each other.** The expansion table minus the weight
   table is −0.0018 [−0.0097, +0.0068]. The weight table beats IDF-weighted tokens by 0.0278
   [0.0217, 0.0347]. The expansion table is ahead on FiQA and behind on NFCorpus and ArguAna.

3. **Most of an encoded query is expansion, and expansion depends on context.** On 5,000 held-out MS MARCO
   queries, 32% of the encoder's squared weight and 12% of its non-zero terms sit on the dimensions of the
   query's own tokens. The expansion table recovers much of the rest in its fitting domain: its vectors have
   cosine 0.79 to the encoder's there, against 0.44 for binary tokens. On the test sets that cosine falls to
   0.58 (SciFact), 0.63 (NFCorpus), 0.62 (FiQA), 0.39 (ArguAna) and 0.44 (MSD alias).

4. **Vocabulary coverage is part of the fall.** 2% of content tokens in the held-out MS MARCO queries were
   seen fewer than 5 times in fitting. The share is 13% on FiQA, 18% on ArguAna, 19% on SciFact, 38% on
   NFCorpus and 35% on MSD. Rows from one-token encodes are a weak substitute: a table built only from them
   has cosine 0.52 on held-out MS MARCO and scores 0.438 macro.

5. **IDF hurts.** IDF-weighted tokens are 0.0102 [0.0042, 0.0161] below binary tokens macro, and multiplying
   the expansion table's vectors by IDF costs 0.020. SparseUp's document weights already carry term
   importance.

6. **On MSD the table is worse than no table.** Alone, the expansion table is 0.059 below binary tokens on
   alias text. Identifier queries are short (4.8 content tokens) and a third of those tokens fall back to
   one-token rows. After fusion with Shimmer C the four table-free and table arms sit between 0.843 and
   0.849, which is where BM25 as the fusion partner sits.

7. **FiQA loses most.** Per-set loss of the expansion table: SciFact 0.046, NFCorpus 0.075, ArguAna 0.123,
   FiQA 0.131.

## Post hoc ablations

Added after the first results; none changes the answer (`results/beir.json`, macro nDCG@10).

| variant of the expansion table | macro |
|---|---|
| as planned (12 terms per row, maximum over tokens, [CLS] and [SEP] rows included) | 0.4574 |
| without the [CLS] and [SEP] rows | 0.4578 |
| 4 / 8 / 24 terms per row | 0.4584 / 0.4582 / 0.4580 |
| sum over tokens | 0.4678 |
| rows from one-token encodes only | 0.4383 |
| vectors multiplied by IDF | 0.4374 |

Summing gains 0.010 macro, all of it on ArguAna (0.4946 against 0.4387), whose queries are whole arguments
of 240 tokens.

## Predictions

| | prediction | outcome |
|---|---|---|
| P1 | encoder within 0.005 of 0.5521 | right: 0.5511 |
| P2 | binary tokens 0.45 to 0.49 macro | wrong: 0.4416 |
| P3 | IDF beats binary by 0.01 or more | wrong: 0.010 worse |
| P4 | weight table within 0.01 of IDF tokens | wrong: 0.028 better |
| P5 | expansion table 0.52 to 0.54 macro | wrong: 0.4574 |
| P6 | expansion table beats the weight table on all four sets | wrong: on two |
| P7 | ArguAna loses least, FiQA most | half: FiQA loses most, ArguAna second most |
| P8 | MSD alone within 0.02 of the encoder | wrong: 0.124 below |
| P9 | MSD fused within 0.01 of the encoder | wrong: 0.020 below |
| P10 | at least 60% of query weight on the query's own tokens | wrong: 32% |

One of ten was right. Most of the wrong ones follow from P10: I expected the query encoder to mostly
reweight the query's own words, and it mostly adds words that depend on the rest of the query.

## Limits

- The tables are averages of the encoder's outputs. A table trained with a retrieval loss, as Li-LSR does
  (Nardini et al., SIGIR 2025, arXiv 2505.01452), was not tried and could score higher.
- Fitting used MS MARCO queries only. A broader query set would cover more of the vocabulary; Finding 4 says
  how much of each test set that affects, not how much retrieval it would recover.
- No test set from the fitting domain was scored, so the 0.79 cosine there has no retrieval number beside it.
- Documents were encoded with the full model in every arm. Document-side changes were not tested.

## Reproduce

```bash
pip install torch transformers datasets scipy safetensors huggingface_hub 'model2vec[sparse]==0.12.1' bm25s PyStemmer
# GPU: set MODE = "full" in a copy of run/su_job.py and run it (a Kaggle T4 took 38 minutes); outputs go to cache/full
sh run/msd_setup.sh                 # MSD fixture and SparseUp weights
python3 run/msd_encode.py           # MSD vectors on CPU, about 15 minutes
python3 run/evaluate.py beir        # -> results/beir.json
python3 run/evaluate.py msd         # -> results/msd.json
```

`cache/` is not committed. The Kaggle run's vectors match a CPU run of the same code to 5e-5.
