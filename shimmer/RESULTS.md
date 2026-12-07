# Shimmer: evaluation, site search, catalog and model tracks

Started and shipped 2026-12-07. Oskar asked how well `minishlab/shimmer` does on our corpora, and whether it could
be the search and cataloguing layer for austegard.com. The search was to cover austegard.com, every public oaustegard
repo and muninn.austegard.com.

Shimmer is a sparse retrieval model with no neural network at query time. Each of 30,000 WordPiece tokens has a
sparse "code": the token itself plus a few related tokens. A document vector is a sum of codes. A query is its
tokens times a per-token weight, and the score is a dot product. Every dimension is a readable vocabulary token.
Details are in `PLAN.md`, and the design record is `ARCHITECTURE.md`.

## How it scores (`eval/RESULTS.md`)

| set | Shimmer | BM25 | other |
|---|---|---|---|
| BEIR-4 macro nDCG@10 (SciFact, NFCorpus, FiQA, ArguAna) | 0.425 | 0.410 | SparseUp v2 0.552 |
| Muninn blog, reworded queries, hit@5 | 0.433 | 0.387 | Ettin hybrid 0.627 |
| Muninn blog, free-wording queries, hit@5 | ~0.99 | ~0.99 | |
| MSD analyte fixture, R@10 | 0.623 | 0.598 | tag vector 0.746 |

Stock Shimmer is a little better than BM25 and well short of the learned models on reworded queries. Its advantages
are elsewhere: no model download, and about 300 KB of query-side assets.

## Site search: austegard.com/search/

- **Index:** 1,817 documents and 19,483 chunks, served as a static index from the orphan branch `site-search-data` of
  `oaustegard.github.io`. A nightly workflow rebuilds it in about 70 seconds.
- **Cost per query:** the first query on a cold page fetches about 440 KB, and later queries about 150 KB.
- **Parity:** the browser ranks exactly as the Python reference. The CI gates check 5,319 tokenizer strings and 200
  ranked queries with 0 mismatches.
- **Phrases:** quoted phrases are verified by substring.
- Code lives in `oaustegard.github.io/scripts/site-search/` and `search/`.

## Catalog: a lexical multilabeler (`catalog.py`, `labels.yml`)

- **Labels:** 115 curated labels in 16 parents, with the nine tool districts pinned. Each document is scored against
  each label with Shimmer itself, so labels and search terms share one vocabulary.
- **Tags:** a one-off Haiku pass tagged the 180 tool pages (`data/tool-tags.json`), and the tags are snapped onto the
  labels.
- **Coverage:** 95.8% of documents get two or more labels.
- **Labels stay facets:** on internal hyperlinks as relevance (E3), adding labels to ranking lowered R@10, so they
  filter results and never rank them.

## Wider codebook (`codebook/RESULTS.md`), shipped to the site index

Stock codes are a closed form of `minishlab/blink-8M`'s embedding table: up to 15 neighbours with cosine at least
0.4. Rebuilding them down to cosine 0.2 and dropping near-zero-weight tokens keeps the index at the same size of 300
postings per chunk.

| set | stock | wider codebook |
|---|---|---|
| site reworded queries, hit@5 | 0.053 | 0.120 |
| Muninn reworded MRR@10 | 0.246 | 0.303 |
| BEIR-4 nDCG@10 | 0.425 | 0.435 |

Free and navigational queries are unchanged within 0.01. Reworded queries with no shared words remain the weak spot.
Vocabulary rows for our jargon failed the strict test and stay out. The catalog keeps stock codes, because with the
wider codes it assigned extra labels that were mostly wrong.

## Domain Shimmer for MSD (`domain-msd/RESULTS.md`)

No sparse trainer is needed. The work is a dictionary that rewrites every catalog and HGNC spelling to one form,
then adds one row per concept and the dictionary's edges as codes.

| arm | R@10 |
|---|---|
| stock Shimmer | 0.623 |
| alias rewrite | 0.768 |
| plus one row per concept and dictionary edges | 0.819 |
| z-fused with BM25 | 0.841 |
| BM25 on the rewritten text | 0.747 |
| tag vector | 0.746 |

A table distilled from PubMedBERT added nothing over the rewrite.

## Not done

- **E2:** label quality judged by a model (about 300 paid calls) was not run.
- **Dense rerank:** a static dense rerank leg (blink-8M) is designed in `ARCHITECTURE.md` §4 and not built.
- **Product names:** they are untested on MSD, because the fixture holds analyte names only.
