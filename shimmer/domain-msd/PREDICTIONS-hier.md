# Predictions: hierarchy dimensions in the MSD Shimmer (arm H), written 2026-12-08 before the run

Shimmer is a static sparse retrieval model. Every token has a row in a square code matrix that lists the
dimensions the token writes into a document vector. Documents are encoded by summing their tokens' rows, with
a per-dimension saturation. Queries are not expanded: a query token contributes only its own dimension, at a
fixed per-token weight. The test set is the MSD fixture described in RESULTS.md: 1,241 PubMed abstracts and
130 analytes from the MSD catalogue (the "fixture concepts"). Each concept has a dev or test split and is
queried three ways, by catalogue name, gene symbol and MeSH heading. These are the identifier queries: 115 dev
and 260 test. A concept's relevant documents are the abstracts NLM indexed with its MeSH heading.

The baseline is arm C from RESULTS.md, at test R@10 0.8192. Arm C rewrites every known spelling of the 696 MSD
concepts (catalogue plus HGNC aliases) to one token per concept. Each concept token gets its own dimension,
and its row also writes the tokens of the concept's names.

**Arm H** adds one dimension per hierarchy node, from two sources:
- MeSH: tree ancestors of the 130 fixture concepts' headings. Only the fixture concepts have a MeSH heading.
- HGNC: gene groups and their parent groups, for the 488 concepts that have a group.

A concept's direct parent is depth 1. Nodes covering more than 20% of a source's concepts (for example
"Proteins") are dropped as too generic. In H, a concept token's row also writes each of its ancestor nodes at
weight alpha^depth, with alpha in {0.1, 0.25, 0.5, 0.75, 1.0}. A node's name appearing in a document or query
adds that node's token alongside the words. The variants are:
- **H0:** node-name tokens only, alpha 0.
- **H(alpha):** document side only.
- **Depth-limited:** ancestors of depth at most 1 or 2.
- **S(alpha):** symmetric. Query concept tokens are also expanded to their ancestors.
- **Top-k:** each document vector cut to its k largest weights, k in {8, 16, 32, 64, 128}, applied to C and
  to the dev-chosen H.

Family queries are new. There is one per kept node with at least two fixture concepts. The query text is the
node name, and the relevant documents are the union of the member concepts' relevant documents. Each node goes
to dev (30%) or test by a hash of its name. Alpha is chosen on dev, by mean family-query R@10 over the two sources.

Because queries are not expanded, document-side ancestors can change an identifier query's scores only when the
query text itself contains a node name. P1 and P3a follow from that by construction and are kept as checks. P3b
tests the concern raised when this arm was proposed (2026-12-07): expanding to ancestors would blur siblings (IL-17A into IL-17F) and cost
identifier queries.

All deltas are test R@10 against C, and p is the probability that the statement holds.

| # | prediction | p |
|---|---|---|
| P1 | H at alpha 0.25 keeps identifier R@10 within 0.01 of C | 0.90 |
| P2 | H with HGNC nodes, on MeSH-node family queries, gains > 0.10 at the dev-chosen alpha. Its edges and relevance labels come from different sources | 0.55 |
| P3a | H at alpha >= 0.5 costs identifier queries >= 0.02 | 0.10 |
| P3b | S at alpha >= 0.5 costs identifier queries >= 0.02 | 0.70 |
| P4 | H0 gives at least half of the best family-query gain of any H | 0.40 |
| P5 | top-32 documents hold identifier R@10 within 0.01 of the full vector | 0.60 |
| P6 | depth-1 ancestors alone give at least 80% of the all-depth family-query gain at the same alpha | 0.50 |
| P7 | on MeSH-node family queries, MeSH nodes beat HGNC nodes. This is circular, since the edges and the labels share a source | 0.80 |
