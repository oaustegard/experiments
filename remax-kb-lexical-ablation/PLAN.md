# remax-kb-lexical-ablation: plan and pre-registration

Written 2026-11-30, before any arm was scored.

## Question

remax_kb's lexical leg tokenizes with `bm25s.tokenize(texts, stopwords=None)`: no stemming, stopwords
kept. In `wsp-fact-table` it scored 41.5% on ARC against 48.6% for a stemmed BM25 with stopwords
removed, but that solver also required each line to share a word with both the question and the
answer option, a rule specific to multiple-choice scoring. Does adding stemming or stopword removal
to remax_kb's lexical leg improve retrieval on remax_kb's own kinds of queries, alone and after
fusion with the dense leg?

## Query sets

| name | corpus | queries | gold | metric |
|---|---|---|---|---|
| `skills` | 1,871 chunks of 95 `SKILL.md` files (`toc-path-remax_kb`, arm A, the production chunker) | 799 written by subagents from chunk bodies | one chunk | Recall@10 |
| `muninn` | muninn.austegard.com pages, chunked by the site's own `build_muninn_kb.py` | 150 written by Sonnet from sampled passages (`muninn-search-ettin`) | the page | page hit@5 |
| `muninn_hard` | same | 150 that reuse no word of five or more letters from their passage | the page | page hit@5 |
| `scifact` | BEIR SciFact, 5,183 abstracts | 300 test claims | qrels | nDCG@10 |
| `nfcorpus` | BEIR NFCorpus, 3,633 documents | 323 test queries | graded qrels | nDCG@10 |

The muninn corpus is rebuilt from today's site; a query whose page no longer exists is dropped and
the count is reported. Also reported for every set: Recall@1 or hit@1, MRR@10, Recall@100.

## Arms

Lexical leg, all `bm25s` with remax_kb's constants (`k1=1.5`, `b=0.75`) and its token pattern; the
query is tokenized the same way as the documents:

| arm | stopwords | stemmer |
|---|---|---|
| `L0` | none | none (remax_kb today) |
| `L1` | bm25s English list | none |
| `L2` | none | Snowball English (PyStemmer) |
| `L3` | bm25s English list | Snowball English |
| `L4` | none | light: Porter steps 1a-1c (plurals, -ed/-ing, final y), as in the WSP paper's repo |
| `L5` | bm25s English list | light |

The light stemmer is included because remax_kb's JavaScript reader must tokenize queries exactly as
the Python writer does, and steps 1a-1c are about 20 lines to port where Snowball is a library.

Each lexical arm is scored alone and fused with remax_kb's production dense leg (1-bit SimHash codes,
writer defaults, `jina-onnx`), through remax_kb's own `_fuse_ranks` in both modes it ships:
reciprocal-rank fusion (the reader's default) and weighted fusion at alpha 0.7 (the weight the
muninn site's Worker uses). Fusion takes the top `max(k*8, 64)` of each leg as the reader does, with
k = 10.

## Comparisons and decision rule

Primary: `L3` minus `L0`, fused with RRF, on each set's metric, paired bootstrap over queries
(10,000 resamples, seed 0, 95% interval). Secondary: every other arm minus `L0`, fused and alone.

A change to remax_kb's default is recommended if, fused with RRF, an arm's interval is above zero
on at least two of the five sets and below zero on none. Among arms that pass, prefer the light
stemmer over Snowball when its point estimates are within 1 point on every set, because of the
JavaScript reader. If nothing passes, the recommendation is to leave the default alone and say so
in the remax_kb issue.

Gate: `L3` alone must land within 0.05 nDCG@10 of BEIR's published BM25 (SciFact 0.665, NFCorpus
0.325). If it does not, the BEIR loaders or metrics are wrong and those sets are dropped.

## Predictions (mine, recorded so they can be wrong)

- Lexical alone: `L3` beats `L0` by 1 to 4 points on `skills`, `muninn` and both BEIR sets, and by
  less on `muninn_hard`, whose queries avoid the passage's long words and so their stems too.
- Stopword removal alone (`L1`) changes little: BM25's IDF already discounts frequent words.
- Fused: every difference shrinks to under 2 points, because the dense leg already covers word
  variants. I expect no arm to pass the decision rule.
- The light stemmer lands within 1 point of Snowball everywhere.
