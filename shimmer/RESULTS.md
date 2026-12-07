# Shimmer: evaluation, site search, catalog and model tracks

Started and shipped 2026-12-07. Oskar asked how well `minishlab/shimmer` does on our corpora, and whether it could
be the search and cataloguing layer for austegard.com. The search was to cover austegard.com, the markdown of every
public oaustegard repo (not code) and muninn.austegard.com.

Shimmer is a sparse retrieval model that runs no neural network at query time. Each of 30,000 WordPiece tokens
has a sparse "code": the token itself plus a few related tokens. A document vector is a sum of codes. A query is
its tokens times a per-token weight, and the score is a dot product. Every dimension is a readable vocabulary
token. "Stock" below means the published model. `PLAN.md` holds the project steps, and `ARCHITECTURE.md` is the
design record.

## How it scores (`eval/RESULTS.md`)

The comparison models are earlier work:
- **SparseUp v2:** a learned sparse encoder that runs a transformer on the query.
- **Ettin hybrid:** a small dense model fused with BM25. It runs Muninn's blog search.
- **Tag vector:** a binary vector of dictionary concepts.

Reworded queries describe the same need as a page with no content words in common. Free-wording queries use the
words a visitor who knows the page would use.

| set | stock Shimmer | BM25 | other |
|---|---|---|---|
| BEIR-4 macro nDCG@10 (public benchmarks SciFact, NFCorpus, FiQA, ArguAna) | 0.425 | 0.410 | SparseUp v2 0.552 |
| Muninn blog, reworded queries, hit@5 | 0.433 | 0.387 | Ettin hybrid 0.627 |
| Muninn blog, free-wording queries, hit@5 | ~0.99 | ~0.99 | |
| MSD analyte catalog (a domain set with gene and product synonyms), R@10 | 0.623 | 0.598 | tag vector 0.746 |

Stock Shimmer is a little better than BM25 everywhere and well short of models that run a network on the query.
In return the browser needs no model, only a tokenizer and a weight table of about 300 KB, which ship with the
index.

## Site search: austegard.com/search/

- **Index:** 1,817 documents and 19,483 passages, encoded with the wider codebook below. It is a static index on
  the orphan branch `site-search-data` of `oaustegard.github.io`.
- **Rebuild:** `.github/workflows/build-site-search.yml` rebuilds it nightly in about 70 seconds.
- **Cost per query:** the first query on a cold page fetches about 440 KB (tokenizer, weights and the query's
  postings), and later queries about 150 KB.
- **Parity gate:** `scripts/site-search/tests/` re-ranks 200 queries with a numpy implementation of the same
  scoring. The build fails unless the browser's top 10 is identical, and the last runs had 0 mismatches.
- **Phrases:** quoted phrases are verified by substring.
- **Kind prior:** the page multiplies scores by document kind: repo docs 0.85, skills 0.9, experiments 0.95,
  listing pages 0.85. Changelogs, templates and the tool index pages otherwise crowd out the posts and tools they
  point to.
  - On the 450 site queries, MRR@10 goes from 0.625 to 0.633.
  - These queries were written by Haiku over a frozen snapshot of the corpus: 150 free-wording, 150 reworded
    and 150 navigational.
- **Tool search:** the home page's "Find a tool" box opens this page with the tool filter set.

## Catalog: topic labels (`catalog.py`, `labels.yml`)

- **What it does:** the search page shows a topic tree when the box is empty, a Topic filter, and label chips on
  each result.
- **Labels:** 115 hand-curated labels in 16 groups. They include the nine "districts" that group tools on the
  home page; each district keeps its label whatever the scores say.
- **Scoring:** a label is a short phrase with aliases. It is scored against each document's passages with
  Shimmer weights, and a document keeps at most 8 labels.
- **Tags:** the 180 tool pages are short, so a one-off Haiku pass gave each 4–6 tags (`data/tool-tags.json`).
  Each tag that matches a label exactly, or comes close in Shimmer's weights (cosine ≥ 0.65), adds that label.
- **Coverage:** 95.8% of documents get two or more labels.
- **Not in ranking:** pages that link to each other were used as a stand-in for relevance. On that test, adding
  label overlap to the ranking lowered recall, so labels filter results and never rank them.

## Wider codebook (`codebook/RESULTS.md`), used by the site index

- **How it differs:** stock codes are an exact function of `minishlab/blink-8M`'s embedding table. Each token's
  code holds its up to 15 nearest neighbours with cosine at least 0.4. The wider codebook keeps neighbours down
  to cosine 0.2, and drops tokens whose query weight is under 0.1 (punctuation, stopwords).
- **Size:** the index still keeps at most 300 postings per passage. A posting is one (token, passage) entry.

| set | stock | wider codebook |
|---|---|---|
| site reworded queries, hit@5 | 0.053 | 0.120 |
| Muninn reworded MRR@10 | 0.246 | 0.303 |
| BEIR-4 nDCG@10 | 0.425 | 0.435 |

- **Other query types:** free and navigational queries are unchanged within 0.01.
- **Weak spot:** reworded queries remain poorly served. The site's reworded set is harder than the blog's (0.12
  against 0.43 hit@5), because its documents are short tool pages and repo files with little text to match.
- **Catalog:** it keeps stock codes. With the wider codes it assigned extra labels, and a spot check found most
  of them wrong.

## Domain Shimmer for MSD (`domain-msd/RESULTS.md`)

Oskar asked what it would take to tune Shimmer for a specialty corpus with product names and synonyms. The test
set is the MSD analyte catalog fixture from earlier tag-vector work: queries are analyte names, gene symbols or
MeSH headings, and the relevant documents are that analyte's catalog entries.

No sparse trainer is needed. The work is a dictionary that rewrites every catalog and HGNC (gene nomenclature)
spelling to one form. The model then gets one vocabulary row per concept, and the dictionary's synonym links
become entries in the codes.

| arm | R@10 |
|---|---|
| stock Shimmer | 0.623 |
| alias rewrite | 0.768 |
| plus one row per concept and dictionary links | 0.819 |
| z-fused with BM25 | 0.841 |
| BM25 on the rewritten text | 0.747 |
| tag vector | 0.746 |

Product names themselves are untested, because the fixture holds analyte names only.

## Not done

- **Model-judged label quality:** an evaluation of label quality by a model (about 300 paid calls) was not run.
- **Dense rerank:** a second pass with blink-8M's dense vectors over the top results is designed in
  `ARCHITECTURE.md` §3 (experiment 4) and not built.
