# Shimmer from EmbeddingGemma-2: design memo

2026-12-12. Written by Fable, a Claude model consulted as architect, for the Opus session running the experiments and
for Oskar, who asked whether a Shimmer-like sparse model could be generated from a stronger upstream model such as
EmbeddingGemma-2 ("EG2"). `RESULTS.md` explains what Shimmer is and how it scores. In short, each vocabulary token has a
"code": its own weight ("diag", whose square is the token's query weight) plus links to related tokens, all derived from
blink-8M's static embedding table. Scores are BEIR-4 macro nDCG@10 unless stated. "Wider" is the codebook that
austegard.com's site search uses (15 neighbours, cosine at least 0.2, hygiene; arm `winner` in `results/2x2.json`).
"Rungs" are the steps of the pilot ladder in section 4. Times marked "est." are unmeasured.

## Bottom line

Not as posed. Rebuilding Shimmer's codes from EG2 replaces the one ingredient that was never the limit, and rung 1 has shown it: EG2's token neighbours score 0.005 below blink's at both codebook widths. Two cheap questions remain, and neither needs EG2 or a GPU: whether fitting Shimmer's query weights, and then its link values, directly through the scoring formula on LightOn's labelled set beats blink's closed form. I expect about +0.003 from the weights and +0.01 from the links. EG2 fits other roles: label source for a corpus with no relevance labels, a model at index time, or a dense second stage.

## 1. Where Shimmer's quality comes from

I ablated the stock codebook through the fixed formula (unpruned index, one CPU-minute; `decomp.py` and `decomp.json` beside this memo).

| codebook | nDCG@10 |
|---|---|
| every diag 1, no neighbours | 0.278 |
| blink diag as query weight only | 0.405 |
| blink diag, no neighbours | 0.409 |
| the corpus's own IDF as diag, no neighbours | 0.405 |
| IDF from the other three corpora, no neighbours | 0.392 |
| stock: blink diag and blink neighbours | 0.425 |
| BM25, for reference | 0.410 |

- **Diag:** worth 0.13, nearly all of it as a query-term weight. It matches each corpus's own IDF without seeing the corpus. That brings Shimmer level with BM25 and no further.
- **Neighbours:** the whole margin over BM25, +0.016 in stock and more in wider (0.435).
- **Formula:** no headroom in its scalars (225-point grid, `ARCHITECTURE.md` §0).

The lineage explains why a stronger teacher reaches neither part. blink's bge-base teacher only initialised the table, at potion-base-8M's level (MTEB retrieval 31.2). Teacher-free contrastive training on 96M pairs plus hard negatives took it to 38.9, so retrieval pairs shaped the norms (our diag) and the cosines (our links). Tables trained with no teacher land in the same place (Lattice 38.0, bekko 37.6), and Minish's stronger ModernBERT teachers gave worse static models.

Only the links could plausibly improve, and rung 1 tested that. With blink's diag, EG2 links score 0.4206 (pooled) and 0.4200 (word-mean) against stock's 0.4249, and 0.4296 and 0.4301 against wider's 0.4353. All four intervals exclude zero. EG2's top 15 already contain 82% of stock's links, so the loss sits in the other links and in the weights. I made no prediction before this result.

## 2. Getting a diag out of EG2

The vocabulary cache holds none. Its best proxy, the pooled vector's distance from the centroid, has Spearman 0.34 with blink's diag; a token's vocabulary rank alone has 0.55. Recipes, best first:

1. **Fit the 30,000 query weights through the formula (rung 2).**
   - Data: `lightonai/embeddings-fine-tuning-filtered-en`, split `nq_en`: 114k queries, 896k passages, 251 MB. Each `scores` row holds a positive, 10 mined negatives and their `rerank_scores` from the cross-encoder mxbai-rerank-large-v2, a stronger teacher than EG2 and already computed. Skip `fiqa_en`, a test domain.
   - Fit: encode the passages once with wider (about a minute). With documents frozen, the score is linear in the weights. Start each weight at blink's diag squared and assert that step 0 reproduces wider. Penalise distance from blink in log space, so unseen tokens keep blink's value; pick the penalty on 5k held-out queries.
   - Arms: A, cross-entropy on the positive against its negatives and the batch's other passages. B, KL to the reranker's scores.
   - Cost: under 30 minutes on this container's 4 CPUs (est.), scored with `run_2x2.py`'s harness against wider.
2. **Leave-one-out importance:** how far EG2's query embedding moves when a word is deleted. 20k queries make about 160k short encodes, 30 minutes on 4 CPUs at the measured 100 inputs a second. It needs no labels, so it suits rows blink lacks. For the 30k it would have to beat a diag that already equals IDF.
3. **Tokenlearn regression** to EG2 embeddings of 1.1M C4 passages: about an hour on a Kaggle T4 (est.). It repeats blink's stage 1, which reached only potion level. Our PubMedBERT table and Minish's ModernBERT test are both negative.

## 3. Vocabulary

Keep the 30k vocabulary. A teacher's one new offer is a vector for any string, so whole-word rows, and our evidence prices that low. Term rows gave +0.098 R@10 on MSD, nothing on SciFact or NFCorpus, and failed on the site. The MSD gain came from diag-only rows; embedding-neighbour links on them cost 0.015. bekko scored the Gemma tokenizer below a 200k uncased vocabulary (38.7 against 41.9). EG2 also cannot tell `##x` from `x`, and 6,213 tokens are continuation pieces. Moving costs a new JS tokenizer or a larger vocabulary file (30k is 104 KB of a 440 KB cold query), a full re-index, new parity fixtures, and comparability with stock. If whole words are wanted, append them as overlay rows as `add_jargon` does, with recipe 2 setting their diag in place of the dev-tuned `g`.

## 4. Pilot ladder

| rung | what | where, cost | prediction | stop if |
|---|---|---|---|---|
| 1 | EG2 neighbours, blink diag | CPU, run | none made before the run | (run: 0.005 below blink at both widths) |
| 1b | blink rows and columns for `##` pieces, EG2 elsewhere; also both graphs' union, at wider's size | CPU, 5 min | 0.432 (0.428 to 0.437) | best arm under 0.438: EG2's token graph is closed |
| 2 | recipe 1, both arms | CPU, 30 min (est.) | 0.438 (0.433 to 0.444) | under 0.440: the diag is closed for any teacher |
| 3 | add `msmarco_en` (606k queries, 1.1 GB); fit link values on the union of blink's and EG2's top-40 links, L1 holding wider's size | CPU 2 h or Kaggle T4 20 min (est.) | 0.446 (0.438 to 0.456) | under 0.443: the static form is at its ceiling |
| 4 | EG2 as label source on the site corpus: titles and headings as queries, EG2 scores as targets, fit a per-corpus correction to the links | Kaggle T4 minutes, or 1.5 h CPU (est.) | site reworded hit@5 0.12 to 0.15 | reworded MRR@10 gain under 0.03, or free or navigational down over 0.01 |
| 5 | EG2 in the nightly build: add each passage's nearest vocabulary tokens as postings; query path unchanged | Kaggle T4 for BEIR-4 | 0.445 (0.44 to 0.46) | Oskar's call: it puts a model at index time |

## 5. What would change my mind

- Rung 2 at 0.440 or above: per-token weights would hold signal the norms miss, and EG2 soft labels on more data would earn a T4 job.
- Rung 3 at 0.450 or above, with EG2's links in the support beating the same fit without them.
- A published static model distilled from a Gemma-family teacher that beats blink on retrieval.

Otherwise the wider codebook is the Shimmer to keep.
