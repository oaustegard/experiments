# remax-kb-lexical-ablation: stemming and stopwords in remax_kb's lexical leg

[remax_kb](https://github.com/oaustegard/remax_kb) is a single-file hybrid search index: a dense leg
on 1-bit codes and a BM25 leg built with `bm25s`, fused at query time. Its BM25 leg tokenizes with
no stemming and keeps stopwords. In `wsp-fact-table` that leg scored 7 points below a stemmed BM25
on ARC questions. This experiment asks whether stemming or stopword removal helps on remax_kb's own
kinds of queries, both alone and after fusion with the dense leg. Plan and predictions in
[`PLAN.md`](PLAN.md), committed before scoring. Run on 2026-11-30 by Muninn in a Claude Code cloud
session, at Oskar's request.

Terms: **L0** is remax_kb's lexical leg as it ships. **Snowball** is the English Snowball stemmer
(PyStemmer). The **light stemmer** handles plurals, -ed, -ing and final y (Porter's steps 1a-1c)
and is about 20 lines. That size matters because remax_kb also ships a JavaScript reader
(`js/kb-reader.js`, used by browser and Worker deployments), which must tokenize queries exactly as
the Python writer did. **RRF** is remax_kb's default fusion, reciprocal-rank fusion, which scores a
document by its rank in each leg. **Weighted** is remax_kb's other fusion mode: each leg's scores
are min-max normalized over that query's candidates and combined as `0.7 * dense + 0.3 * lexical`;
0.7 is the weight the muninn.austegard.com site search uses. The **skill docs** set is 799 queries
over `SKILL.md` chunks; the **reworded site queries** are 150 site-search queries written to avoid
their source passage's long words. All five sets are described under Method. Differences are in
points of each set's metric, paired bootstrap 95% interval, computed per query.

## Answer

Under RRF, stemming improves remax_kb; under weighted fusion it changes nothing measurable.
Under RRF, Snowball stemming raises recall@10 on the skill docs by 2.1 points [1.0, 3.3] and SciFact nDCG@10 by 2.6 [1.1, 4.1]; no set's interval falls below zero. <!-- @evidence[[results/summary.json#sets.skills.vs_L0.L2__rrf.diff]] --> <!-- @evidence[[results/summary.json#sets.scifact.vs_L0.L2__rrf.diff]] -->
That meets the pre-registered bar for changing the default.
The light stemmer gives +1.5 and +1.6, and Snowball is the one to ship if RRF stays the default. <!-- @evidence[[results/summary.json#sets.skills.vs_L0.L4__rrf.diff]] -->
Under weighted fusion no stemmer has an interval that excludes zero on any set, and stopword removal never does under either mode.

Post hoc, on the sets the 0.7 weight was not tuned on, weighted fusion with today's unstemmed leg beats RRF with it by 3.4 points [1.3, 5.7] on SciFact, and by about 1 point (intervals including zero) on the skill docs and NFCorpus. <!-- @evidence[[results/summary.json#posthoc.scifact.w07_L0_minus_rrf_L0.diff]] -->
On the skill docs, weighted with today's leg minus RRF with Snowball is −1.0 [−2.1, 0.0]. <!-- @evidence[[results/summary.json#posthoc.skills.w07_L0_minus_rrf_L2.diff]] -->
Choosing between the two needs the weight tuned on held-out queries and a second embedder.

## Findings

1. **Under RRF, both stemmers pass the decision rule; stopwords do not.** Snowball alone (L2): +2.1 [1.0, 3.3] on skills and +2.6 [1.1, 4.1] on SciFact, intervals above zero on two sets and below zero on none. <!-- @evidence[[results/summary.json#sets.skills.vs_L0.L2__rrf.diff]] --> <!-- @evidence[[results/summary.json#sets.scifact.vs_L0.L2__rrf.diff]] --> Snowball with stopwords (L3) and the light stemmer (L4) pass the same way. Stopwords alone (L1) move no set by more than 1.3 points (`results/summary.json`).
2. **The light stemmer misses the preference rule by a hair.** The rule prefers it if it is within 1 point of Snowball on every set. Snowball minus light under RRF: +0.6 [0.1, 1.3] on skills, +1.0 [−0.1, 2.1] on SciFact (exactly at the limit), and between −0.2 and +0.7 elsewhere. <!-- @evidence[[results/summary.json#posthoc.skills.rrf_L2_minus_rrf_L4.diff]] --> <!-- @evidence[[results/summary.json#posthoc.scifact.rrf_L2_minus_rrf_L4.diff]] --> Against Snowball with stopwords the SciFact gap is 1.5 [0.0, 3.0], which fails it. Snowball without stopwords (L2) is the arm to ship (`results/summary.json`).
3. **Under weighted fusion no arm passes.** Snowball minus today's leg: +0.5 on skills, 0.0 on SciFact, +0.3 on NFCorpus, −0.7 on both site sets, every interval including zero. Snowball with stopwords is 1.3 below today's leg on both site sets, also with intervals including zero. <!-- @evidence[[results/summary.json#posthoc.skills.w07_L2_minus_w07_L0.diff]] --> <!-- @evidence[[results/summary.json#posthoc.scifact.w07_L2_minus_w07_L0.diff]] --> (`results/summary.json`)
4. **Post hoc: weighted fusion with today's leg is ahead of RRF on SciFact and on the reworded site queries.** With today's leg, weighted minus RRF is +12.0 [4.0, 20.0] on reworded site queries, +3.4 [1.3, 5.7] on SciFact, +1.1 [−0.3, 2.5] on skills, +0.9 [−0.2, 2.0] on NFCorpus and −0.7 [−2.0, 0.0] on the free-wording site queries, which sit at the ceiling. <!-- @evidence[[results/summary.json#posthoc.muninn_hard.w07_L0_minus_rrf_L0.diff]] --> <!-- @evidence[[results/summary.json#posthoc.scifact.w07_L0_minus_rrf_L0.diff]] --> Weighted fusion with today's leg minus RRF with Snowball is −1.0 [−2.1, 0.0] on skills and level or positive on the other four sets. <!-- @evidence[[results/summary.json#posthoc.skills.w07_L0_minus_rrf_L2.diff]] --> The 0.7 weight came from `muninn-search-ettin`, tuned on the two site query sets, so only the skills and BEIR sets are held out for it (`results/summary.json`).
5. **On the lexical leg alone, stemming helps three of five sets.** Snowball with stopwords: +3.8 [1.9, 5.6] on skills, +2.5 [0.6, 4.5] on SciFact, +1.5 [0.6, 2.5] on NFCorpus; the site sets show no gain. <!-- @evidence[[results/summary.json#sets.skills.vs_L0.L3__alone.diff]] --> <!-- @evidence[[results/summary.json#sets.scifact.vs_L0.L3__alone.diff]] --> <!-- @evidence[[results/summary.json#sets.nfcorpus.vs_L0.L3__alone.diff]] --> (`results/summary.json`)
6. **The BEIR sanity check passed.** The plan required the lexical leg with Snowball and stopwords to land within 5 nDCG points of BEIR's published BM25. It scores 68.6 on SciFact and 32.2 on NFCorpus, against 66.5 and 32.5. <!-- @evidence[[results/summary.json#sets.scifact.accuracy.L3__alone]] --> <!-- @evidence[[results/summary.json#sets.nfcorpus.accuracy.L3__alone]] --> (`results/summary.json`)

## Method

**Query sets.**

| set | corpus | queries | gold | metric |
|---|---|---|---|---|
| skills | 1,871 chunks of 95 `SKILL.md` files, production chunker (`toc-path-remax_kb`) | 799 written by subagents from chunk bodies | one chunk | recall@10 |
| muninn | 3,265 chunks of 203 muninn.austegard.com pages, chunked by the site's `build_muninn_kb.py` | 150 written by Sonnet from sampled passages (`muninn-search-ettin`) | the page | page hit@5 |
| muninn_hard | same | 150 that reuse no word of five or more letters from their passage | the page | page hit@5 |
| scifact | BEIR SciFact, 5,183 abstracts | 300 test claims | qrels | nDCG@10 |
| nfcorpus | BEIR NFCorpus, 3,633 documents | 323 test queries | graded qrels | nDCG@10 |

The site corpus was rebuilt from the site's current pages; all 300 site queries still had their
page.

**Arms.** Six lexical legs, all `bm25s` with remax_kb's constants (`k1=1.5`, `b=0.75`) and token
pattern, the query tokenized like the documents:

| arm | stopwords | stemmer |
|---|---|---|
| L0 | none | none (remax_kb today) |
| L1 | bm25s English list | none |
| L2 | none | Snowball |
| L3 | English list | Snowball |
| L4 | none | light |
| L5 | English list | light |

Each is scored alone and fused with the production dense leg: a remax_kb v2 index at writer
defaults (1-bit SimHash, 256 dimensions, 8 projections) over jina-embeddings-v5-text-nano vectors,
searched with the reader's own query encoder and Hamming scan. Fusion is remax_kb's `_fuse_ranks`
over the top 80 of each leg, as the reader does for k = 10, in RRF and weighted (0.7) mode.

**Decision rule** (pre-registered). Change the default if, fused with RRF, an arm's interval is
above zero on at least two of the five sets and below zero on none; among passing arms prefer the
light stemmer if its point estimates are within 1 point of Snowball on every set.

**Statistics.** Paired bootstrap over queries, 10,000 resamples, seed 0. One embedder.

## Log

### 2026-11-30

Each set's metric ×100 (recall@10, page hit@5 or nDCG@10, per the Method table), one column per arm; differences against L0 are in `results/summary.json`.

| set | mode | L0 | L1 | L2 | L3 | L4 | L5 | dense alone |
|---|---|---|---|---|---|---|---|---|
| skills | alone | 88.5 | 88.5 | 91.6 | 92.2 | 91.4 | 91.7 | 89.4 |
| skills | RRF | 93.7 | 93.6 | 95.9 | 95.6 | 95.2 | 95.0 | |
| skills | weighted | 94.9 | 94.6 | 95.4 | 95.4 | 95.5 | 95.4 | |
| muninn | alone | 100.0 | 99.3 | 99.3 | 98.7 | 98.7 | 98.0 | 97.3 |
| muninn | RRF | 99.3 | 99.3 | 98.7 | 98.7 | 98.7 | 98.7 | |
| muninn | weighted | 98.7 | 98.7 | 98.0 | 97.3 | 98.0 | 97.3 | |
| muninn_hard | alone | 33.3 | 35.3 | 34.0 | 32.7 | 33.3 | 32.0 | 61.3 |
| muninn_hard | RRF | 50.7 | 52.0 | 55.3 | 54.7 | 54.7 | 54.0 | |
| muninn_hard | weighted | 62.7 | 64.0 | 62.0 | 61.3 | 63.3 | 63.3 | |
| scifact | alone | 66.1 | 66.2 | 68.4 | 68.6 | 67.3 | 67.0 | 71.7 |
| scifact | RRF | 70.4 | 70.2 | 72.9 | 73.4 | 71.9 | 71.5 | |
| scifact | weighted | 73.8 | 73.8 | 73.7 | 73.8 | 74.2 | 74.1 | |
| nfcorpus | alone | 30.7 | 30.6 | 32.1 | 32.2 | 32.1 | 32.1 | 35.3 |
| nfcorpus | RRF | 36.2 | 36.3 | 36.7 | 36.8 | 36.9 | 36.8 | |
| nfcorpus | weighted | 37.0 | 37.2 | 37.3 | 37.4 | 37.3 | 37.3 | |

On the reworded site queries, RRF with today's leg (50.7) scores below the dense leg alone (61.3),
where the lexical leg alone scores 33.3.

| prediction | measured | |
|---|---|---|
| lexical alone, L3 beats L0 by 1 to 4 points on skills, muninn and both BEIR sets | +3.8, −1.3, +2.5, +1.5 | hit except muninn, which is at the ceiling |
| less gain on muninn_hard | −0.7 | hit |
| stopwords alone change little | within 1.3 everywhere except muninn_hard alone, +2.0 [−0.7, 5.3] | hit |
| fused, every difference under 2 points | RRF: +3.0 on SciFact, +4.0 on muninn_hard | miss |
| no arm passes the decision rule | three pass under RRF | miss |
| light stemmer within 1 point of Snowball everywhere | yes against L2; 1.5 against L3 on SciFact | partial |

Wall-clock: the Jina embeddings of 13,952 documents and 1,722 queries took about 40 minutes on 4
CPU cores; scoring every arm took about 4 minutes.

### Not tested

A second embedder; tuning the fusion weight on held-out queries; Snowball in the JavaScript reader
(it needs a port) and the per-query latency of either stemmer there.
