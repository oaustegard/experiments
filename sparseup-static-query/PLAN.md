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

## Addendum 2026-12-11: the query's own tokens against the BM25 that Post Search runs

Question (Oskar): austegard.com/bsky/post-search/ answers without a model by fusing two rankings, BM25 over the
post text and BM25 over the posts' SparseUp terms. How does the second compare with the query's own tokens at
weight 1 (the "tokens, binary" arm above), and what does a fusion of text BM25 with those tokens reach?

Arms, on the same BEIR-4 and MSD data and the same document vectors as above. The two BM25 scorers are ported
from `bsky/post-search/search.js` (oaustegard.github.io, 2026-12-11): k1 1.2, b 0.75, its stop list, its plural
stemmer, reciprocal rank fusion with k 60 over the top 300 of each ranking.

1. **text BM25**: BM25 over the document text; a document matching any query word is ranked.
2. **terms BM25**: each query word is looked up as a whole word among the vocabulary strings of the documents'
   SparseUp terms, and scored by BM25 with the term's weight as its frequency. As on the page, a document keeps
   its 128 heaviest terms and matches only on the 16 heaviest.
3. **tokens**: the query run through the SparseUp tokenizer and fold, weight 1 per token, dot product with the
   full document vector.
4. **text BM25 + terms BM25**, fused: what the page does today.
5. **text BM25 + tokens**, fused.
6. **encoder** and **text BM25 + encoder**, fused: the page's Hybrid mode, as the reference.

Reported as variants: terms BM25 without the 16-term cut; tokens against documents cut to 128 terms; text BM25
that ranks only documents matching every query word when any exist (the page's rule).

No relevance judgments exist for the posts themselves. The posts are much shorter than any document here, and the
16-term cut was chosen for them, so arm 2 is expected to look worse here than it is on the page.

| | prediction | confidence |
|---|---|---|
| F1 | tokens beat terms BM25 on all four BEIR sets, by at least 0.10 macro nDCG@10 | 0.8 |
| F2 | without the 16-term cut, terms BM25 is still below tokens macro, by 0.01 to 0.05 | 0.5 |
| F3 | text BM25 macro between 0.38 and 0.42, below tokens (0.442) | 0.7 |
| F4 | text BM25 + tokens macro between 0.46 and 0.49, above both of its parts | 0.6 |
| F5 | text BM25 + tokens beats text BM25 + terms BM25 by at least 0.03 macro | 0.6 |
| F6 | text BM25 + encoder is below the encoder alone on macro nDCG@10 | 0.6 |
| F7 | R@100 of text BM25 + tokens is at least 90% of the encoder's R@100, macro | 0.5 |
| F8 | MSD alias text, R@10: text BM25 + tokens between 0.75 and 0.79 (tokens alone 0.735) | 0.5 |

## Addendum 2, 2026-12-11: queries that share no word with the post, and dense embedders

Oskar: the reason Post Search uses SparseUp is search by meaning, and he is not tied to SparseUp. The 240 queries
of the first addendum share too many words with their posts to tell a semantic ranking from a lexical one.

Test set: 1,000 posts (the 240 plus 760 more, sampled the same way), each with three queries written by Claude
Haiku: keyword, natural language, and **no-overlap**, a description of the post in which no content word, after
the page's stop list and plural stemmer, occurs in the post or its link title. A script enforces the last rule,
so text BM25 scores zero on those queries by construction. Corpus: the 8,472 posts of the 2026-12-11 snapshot.
Score: the wanted post in the top 10, and MRR@10.

Rankings: the ones of the first addendum, Shimmer, and four dense embedders scored by cosine over fp32
vectors: `minishlab/potion-retrieval-32M` (static, no network at query time), `MongoDB/mdbr-leaf-ir` (23M),
and the two models `ettin-native` tuned on Bluesky posts and packed for the browser, leaf-ir (16 MB download)
and Ettin-17m (10 MB). Each is scored alone, fused with text BM25, and fused with text BM25 and tokens.

| | prediction, on no-overlap queries unless noted (wanted post in top 10) | confidence |
|---|---|---|
| S1 | SparseUp encoder between 0.45 and 0.65 | 0.5 |
| S2 | tokens (SparseUp documents, query words at weight 1) at least 0.25, and at least 0.15 below the encoder | 0.6 |
| S3 | Shimmer at most 0.20, below tokens | 0.7 |
| S4 | tuned leaf-ir is the best single ranking and beats the SparseUp encoder by at least 0.05 | 0.5 |
| S5 | tuned Ettin-17m within 0.05 of the SparseUp encoder, either side | 0.4 |
| S6 | potion-retrieval-32M between Shimmer and tuned Ettin-17m | 0.7 |
| S7 | on keyword queries every dense embedder alone is at least 0.03 below text BM25 + tokens | 0.6 |
| S8 | averaged over the three query types, the best ranking is a fusion that includes a dense embedder, and it beats text BM25 + SparseUp encoder (Hybrid mode) | 0.6 |

## Addendum 3, 2026-12-12: lowercase queries against the token ranking

Post Search is getting text BM25 + tokens as its no-model ranking. SparseUp's tokenizer is case-sensitive:
"musk" becomes the pieces "mus" and "k", and never reaches the term " Musk" folds to. The written queries are
capitalised as a careful writer would; people type lowercase. The ranking the page had before looked whole query
words up, case-insensitively, in the snapshot's vocab section (word to term ids).

Test: the 1,000 posts' keyword and natural-language queries, as written and lowercased, against three ways of
choosing the query's terms, each at weight 1 over the posts' 128 stored terms: **tokens** (the tokenizer),
**words** (each query word and its stem looked up in the vocab section), and **both** (their union). Each is scored
alone and fused with text BM25 (AND rule), which ignores case.

| | prediction (wanted post in top 10) | confidence |
|---|---|---|
| L1 | lowercasing lowers tokens alone on keyword queries by at least 0.03 | 0.6 |
| L2 | "both" on lowercased keyword queries is within 0.01 of tokens on the queries as written | 0.5 |
| L3 | on queries as written, text + both and text + tokens differ by less than 0.01, both kinds | 0.7 |
| L4 | on lowercased keyword queries, text + both beats text + tokens by at least 0.005 | 0.5 |

### Addendum 3b, 2026-12-12, written after L1 to L4 ran: words the tokenizer splits

L1 to L4 turned out to test little: the keyword queries were already lowercase (1 in 1,000 changes), and the
model's fold merges case variants that are both tokens ("apple" and "Apple" are one term). What remains is a
word whose capitalised form is one token and whose lowercase form is not: "claude" becomes "cl", "a", "ude" and
"musk" becomes "mus", "k", while the posts carry the terms " Claude" and " Musk". The 1,000 written queries hide
this, because their other words carry the query.

**Split rule**: for a query word that the tokenizer splits into several pieces and that the vocab section knows
(itself or its stem), drop the pieces and use the vocab section's term ids for the word. Every other word keeps
its tokens.

Single-word test: every word that occurs in at least 5 posts' text, is known to the vocab section and is split
by the tokenizer when typed lowercase, used as a one-word query. Score: the share of the token ranking's top 10
that contain the word (posts about the word that never use it count as misses, for both rankings alike).

| | prediction | confidence |
|---|---|---|
| P1 | pieces: mean share of the top 10 containing the word at most 0.35 | 0.6 |
| P2 | split rule: at least 0.6, and at least 0.3 above the pieces | 0.6 |
| P3 | on the 1,000 keyword and natural-language queries, text + split-rule tokens is within 0.005 of text + tokens (top 10) | 0.7 |

### Addendum 3c, 2026-12-12, written after P1 to P3 ran: a split word's pieces count only together

Seen on the page with the split rule in place: the nonsense query "zzzzqqq" returns 300 posts, because its
pieces "zz", "q" and "z" each match some post's terms. A mistyped word, or a word no post uses, does the same.

**All-pieces rule**: a word that the tokenizer splits and the vocab section does not know ("bluesky" is "blues"
and "ky"; "openai" is "open" and "ai") adds to a post's score only when the post carries every one of its
pieces; then it adds the sum of their weights, as before.

Tests: the 1,000 keyword and natural-language queries; one-word queries for the words that 5 or more posts use,
the tokenizer splits and the vocab section does not know (share of the top 10 that contain the word); and 200
random strings of 6 to 9 lowercase letters that occur in no post (share that return any post).

| | prediction | confidence |
|---|---|---|
| A1 | 1,000 queries: text + tokens with both rules is within 0.005 of text + tokens with the split rule alone (top 10), both kinds | 0.6 |
| A2 | split words unknown to the vocab section: the all-pieces rule changes the share of the top 10 containing the word by less than 0.1 | 0.6 |
| A3 | random strings: at least 90% return posts without the rule, at most 20% with it | 0.7 |

### Addendum 3d, 2026-12-12, written after A1 to A3 ran: unknown pieces score, but do not admit a post

The all-pieces rule removed the nonsense matches and cost 0.013 on keyword queries: SparseUp does not store
every piece of a word in a post's 128 terms, and a handle inside a link splits differently from the same word
typed with a space before it ("strava", "washingtonpost" and "ccotw" went from 0.9 or 1.0 to 0).

**Admission rule**: pieces of a split word the vocab section does not know still add their weights to a post's
score, but a post enters the ranking only if it matches one of the query's other terms, or carries every piece of
one such word.

| | prediction | confidence |
|---|---|---|
| E1 | 1,000 queries: text + tokens with the split and admission rules is within 0.003 of text + tokens with the split rule alone (top 10), both kinds | 0.7 |
| E2 | random strings: at most 2% return posts | 0.8 |
