# sparseup-static-query: plan and predictions

Written 2026-12-11 before any run. Oskar: "could we convert the query side sparseup into a static token table
to avoid its (relatively) massive model overhead?" and then "run the four arms on BEIR-4 and MSD".

SparseUp v2 (`Linkup-Platform/linkup-sparseup-embed-v2`, ModernBERT-base, 150M parameters) encodes queries
and documents with the same network. Each token position emits at most 12 weighted vocabulary terms, the
text's vector is the maximum over positions, and vocabulary entries that differ only in case or leading space
are folded together. Documents are encoded once, offline. This experiment keeps those document vectors and
replaces the query encoder with something that needs only the tokenizer.

## Arms

All four score the same document vectors by dot product.

1. **encoder**: the full query encoder (the upper bound).
2. **tokens**: the query's own tokens after the fold, weighted 1 (`binary`) or by IDF over the document
   vectors of the corpus being searched (`idf`). No table.
3. **weight table**: one scalar per vocabulary token, the mean weight the encoder gives that token's own
   dimension across the fitting queries. No expansion.
4. **expansion table**: one sparse row per vocabulary token, the mean of the encoder's per-position output
   at that token across the fitting queries, cut to its 12 largest terms. A query vector is the maximum over
   its tokens' rows, which is the encoder's own pooling rule with context removed.

Fitting queries: 200,000 MS MARCO queries, none from the test sets. A token seen fewer than 5 times takes its
row and weight from encoding that token alone as a one-token query. The table's settings (row length, the
5-occurrence floor, whether the constant [CLS] and [SEP] rows are included) are fixed here: 12, 5, included.
Other settings are reported as post hoc ablations.

## Data

BEIR SciFact, NFCorpus, FiQA and ArguAna, test queries with at least one positive, documents as title plus
text at 512 tokens, nDCG@10 (the fixture of `sparseup-v2/remex`). MSD: the 1,241-abstract fixture of
`shimmer/domain-msd`, alias-rewritten text, R@10 on the 375 identifier test-and-dev queries' test split, alone
and z-fused with Shimmer arm C as in `run_f.py` (weight chosen on dev).

## Predictions

| | prediction | confidence |
|---|---|---|
| P1 | encoder reproduces the recorded macro nDCG@10 0.5521 within 0.005 (fp32 here, bf16 there) | 0.8 |
| P2 | tokens/binary macro 0.45 to 0.49 | 0.6 |
| P3 | tokens/idf beats tokens/binary by at least 0.01 macro | 0.7 |
| P4 | weight table within 0.01 of tokens/idf, either side | 0.6 |
| P5 | expansion table macro 0.52 to 0.54, a loss of 0.01 to 0.03 from the encoder | 0.5 |
| P6 | expansion table beats the weight table on all four sets | 0.6 |
| P7 | ArguAna loses least in the table arms (long queries carry their own terms); FiQA loses most | 0.5 |
| P8 | MSD alone, alias text: expansion table R@10 within 0.02 of the encoder's 0.7995 | 0.5 |
| P9 | MSD fused with Shimmer C: expansion table within 0.01 of the encoder's 0.863 | 0.6 |
| P10 | at least 60% of the encoder's query weight mass sits on dimensions of the query's own tokens | 0.6 |
