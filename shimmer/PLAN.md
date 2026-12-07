# Shimmer: evaluation, site search and a lexical catalog

Started 2026-12-07. Oskar's ask: how well does `minishlab/shimmer` do on our corpora, and can it be the
search *and* cataloguing layer for austegard.com, spanning austegard.com, every public oaustegard repo
and muninn.austegard.com (blog, perch, scratch, references)?

## What Shimmer is (read from model2vec 0.12.1 `sparse.py` and the HF config)

- A 30,000 x 30,000 sparse "code" matrix over a lowercase BERT WordPiece vocabulary, 76,292 non-zeros
  (median 2 per row, max 16). Row t is token t's sparse code: itself plus up to 15 static-embedding
  neighbours with similarity >= 0.4 (`search` -> searching, searches, find, retrieval).
- Document: bag of token counts @ codes, each value ^0.7, times (sum of diag over tokens)^-0.4, then
  BM25 saturation with b = 0, k1 = 0.2: w(k1+1)/(w+k1). No corpus statistics.
- Query: sqrt(count) x diag(t)^2. No expansion at query time. Score = dot product.
- So the whole model is a lookup table; doc encoding runs ~30k docs/s in numpy, query encoding is a
  tokenizer plus a 30k-entry weight table. Every dimension is a readable vocabulary token.

## Prior work this builds on

- Oskar's binary tag vector idea and the SparseUp tag probe (memories 5312cc75, 4ba0ce46, 37dc9ebe):
  tags are a retrieval channel as good as a 384-d embedding and complementary to it; fuse unexpanded.
- jev-tag-encoder: z-scored additive fusion of a tag score onto BM25 beats RRF (+0.045 held out).
- sparseup-v2-msd-vocab: one new vocabulary row per domain concept, trained, lifts R@10 0.673 -> 0.800.
- muninn-search-ettin: 150 free-wording + 150 reworded queries over Muninn's blog; BM25 top-5 38.7% on
  reworded, Ettin hybrid 62.7%.
- Post Search (austegard.com/bsky/post-search): BM25 in the tab + SparseUp v2 hybrid, GLiNER facets.

## Plan

1. **Evaluate** (`shimmer/eval/`): BEIR SciFact, NFCorpus, FiQA, ArguAna (vs BM25 here and SparseUp v2's
   recorded numbers); muninn-search-ettin's 300 queries; MSD tag-vector fixture; Muninn memories refs
   fixture if its text can be fetched.
2. **Corpus** (`oaustegard.github.io/scripts/site-search/`): one JSONL of chunks over the three sources.
3. **Index + JS runtime**: postings sharded by token so a query fetches only its tokens' shards;
   uint8 impacts; WordPiece tokenizer in JS with a parity fixture against Python.
4. **Catalog (lexical multilabeler)**: label vocabulary mined from the corpus, each label scored against
   each document with Shimmer itself, so a document's labels and its search terms live in one
   interpretable space. Replaces the rigid district categories as browsable facets.
5. **Model improvement**: candidate is vocabulary rows for our jargon (bluesky -> blues + ##ky today;
   muninn, remex, sparseup, atproto, wgsl fragment the same way), following sparseup-v2-msd-vocab.
6. **Ship** on austegard.com with a scheduled workflow that rebuilds the index.
