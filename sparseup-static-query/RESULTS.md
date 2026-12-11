# sparseup-static-query: SparseUp v2 queries from a static token table

A static table does not replace SparseUp v2's query encoder. Against the same document vectors, the best
table arm scores 0.459 macro nDCG@10 on four BEIR sets where the full query encoder scores 0.551, a loss of
0.092 [0.082, 0.101]. On MSD, a set of 1,241 biomedical abstracts searched by analyte name, the query's own
tokens with no table score higher than either table. Those tokens alone score 0.442 on the BEIR sets, above
Shimmer (0.425), a sparse retriever that runs no network at query time, and BM25 (0.410).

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
| tokens, binary | the query's own tokens, weight 1, after SparseUp's fold, which merges vocabulary entries that differ only in case or a leading space |
| tokens, IDF | the same tokens weighted by IDF over the searched corpus's document vectors |
| weight table | the same tokens, each weighted by one stored scalar: the mean weight the encoder gives that token's own dimension across the fitting queries |
| expansion table | each token looks up a stored row of up to 12 weighted terms; the query vector is the maximum over its tokens' rows |

The encoder emits at most 12 terms per token position and takes the maximum over positions, so the expansion
table is the encoder's own pooling rule with each position's output replaced by its average over contexts.
Both tables were fitted on 200,000 MS MARCO queries. 14,855 of the 50,370 vocabulary tokens occur at least
5 times there; the rest take their row and weight from encoding the token alone as a one-token query. The
expansion table has 483,451 entries, including rows for the [CLS] and [SEP] tokens that frame every query.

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

The Shimmer and BM25 figures above are from `shimmer/RESULTS.md`, on the same four sets.

## MSD results

The MSD fixture of `shimmer/domain-msd`: 1,241 PubMed abstracts that use Meso Scale Discovery assays, and
queries that name one analyte by catalog name, gene symbol or MeSH term. R@10 on the 260 test queries
(`results/msd.json`). "Alias text" is the abstracts and queries after that experiment's dictionary rewrite,
which replaces each known synonym with one canonical token; "raw text" is the text as published. "Fused" is a
z-score fusion with Shimmer C, that experiment's best Shimmer variant, with the fusion weight chosen on the
dev queries. Shimmer C alone scores 0.8192.

| arm | alias text, alone | alias text, fused | raw text, alone | raw text, fused |
|---|---|---|---|---|
| encoder | 0.7995 | 0.8634 | 0.6830 | 0.8502 |
| tokens, binary | 0.7351 | 0.8491 | 0.5918 | 0.8488 |
| tokens, IDF | 0.7329 | 0.8456 | 0.6059 | 0.8474 |
| weight table | 0.7249 | 0.8435 | 0.5866 | 0.8449 |
| expansion table | 0.6757 | 0.8434 | 0.5396 | 0.8363 |

On alias-rewritten text the fused binary-token arm is 0.0144 [0.0045, 0.0245] below the fused encoder. With BM25 as
the fusion partner, `shimmer/domain-msd/RESULTS.md` records 0.841.

## Findings

1. **The encoder arm matches earlier runs.** Macro 0.5511 against the 0.5521 recorded in `sparseup-v2/remex`
   (fp32 weights in this run, bf16 in that one). On MSD, 0.7995 alone and 0.8634 fused match
   `shimmer/domain-msd/results/f.json`.

2. **Both tables lose about 0.09 macro, and they tie each other.** The expansion table minus the weight
   table is −0.0018 [−0.0097, +0.0068]. The weight table beats IDF-weighted tokens by 0.0278
   [0.0217, 0.0347]. The expansion table is ahead on SciFact and FiQA and behind on NFCorpus and ArguAna.

3. **Most of an encoded query is expansion, and expansion depends on context.** On 5,000 held-out MS MARCO
   queries, 32% of the encoder's squared weight and 12% of its non-zero terms sit on the dimensions of the
   query's own tokens. The expansion table recovers much of the rest in its fitting domain: its vectors have
   cosine 0.79 to the encoder's there, against 0.44 for binary tokens. On the test sets that cosine falls to
   0.58 (SciFact), 0.63 (NFCorpus), 0.62 (FiQA), 0.39 (ArguAna) and 0.44 (MSD alias).

4. **Part of that drop in cosine is vocabulary coverage.** 2% of the tokens in the held-out MS MARCO queries
   (special tokens excluded) were
   seen fewer than 5 times in fitting. The share is 13% on FiQA, 18% on ArguAna, 19% on SciFact, 38% on
   NFCorpus and 35% on MSD. Rows from one-token encodes are a weak substitute: a table built only from them
   has cosine 0.52 on held-out MS MARCO and scores 0.438 macro.

5. **IDF hurts.** IDF-weighted tokens are 0.0102 [0.0042, 0.0161] below binary tokens macro, and multiplying
   the expansion table's vectors by IDF costs 0.020. SparseUp's document weights already carry term
   importance.

6. **On MSD the expansion table is worse than no table.** Alone, it is 0.059 below binary tokens on alias
   text; the weight table is 0.010 below. The queries are short (4.8 tokens) and a third of those tokens
   fall back to one-token rows. After fusion with Shimmer C, the two token arms and the two table arms sit
   between 0.843 and 0.849, just above the 0.841 of BM25 as the fusion partner.

7. **FiQA loses most.** Per-set loss of the expansion table: SciFact 0.046, NFCorpus 0.075, ArguAna 0.123,
   FiQA 0.131.

## Post hoc ablations

These variants were not in the plan. None closes the gap to the encoder (`results/beir.json`, macro nDCG@10).

| variant of the expansion table | macro |
|---|---|
| the planned table (12 terms per row, maximum over tokens, [CLS] and [SEP] rows included) | 0.4574 |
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
| P10 | at least 60% of the query's squared weight on its own tokens | wrong: 32% |

One of ten was right. Most of the wrong ones follow from P10: the plan assumed that the query encoder mostly
reweights the query's own words, and it mostly adds words that depend on the rest of the query.

## Limits

- The tables are averages of the encoder's outputs. A table trained with a retrieval loss, as Li-LSR does
  (Nardini et al., SIGIR 2025, arXiv 2505.01452), was not tried and could score higher.
- Fitting used MS MARCO queries only. A broader query set would cover more of the vocabulary; Finding 4 says
  how much of each test set that affects, not how much retrieval it would recover.
- No test set from the fitting domain was scored, so the 0.79 cosine there has no retrieval number beside it.
- Documents were encoded with the full model in every arm. Document-side changes were not tested.
- The table's size in bytes and the time per query of each arm were not measured.

## Follow-up: the two BM25 rankings Post Search runs without a model

Post Search (austegard.com/bsky/post-search/) searches 8,472 of Oskar's posts: his Bluesky posts and imported
Twitter and Mastodon archives. Each post has a SparseUp document vector, cut to its 128 heaviest terms. With no
model loaded the page fuses two rankings by reciprocal rank (1/(60 + rank) over the top 300 of each):

- **text BM25**: BM25 over the post text. When some posts contain every query word, only those are ranked.
- **terms BM25**: each query word is looked up as a whole word among the vocabulary strings of the posts'
  SparseUp terms and scored by BM25, with the term's SparseUp weight in the place of a term frequency. A post
  matches only on its 16 heaviest terms, so that a broad one-word query does not bring in every post that
  carries the word as a faint expansion.

Its Hybrid mode downloads the model and fuses text BM25 with the encoder's ranking instead. Oskar asked how
terms BM25 compares with the "tokens, binary" arm above, called tokens from here on (the query through the
SparseUp tokenizer, weight 1 per token, dot product with the document vector), and what a fusion of text BM25
with it reaches. The plan and eight predictions are the addendum in [`PLAN.md`](PLAN.md), committed before these
runs. `run/first_pass.py` ports both BM25 scorers from the page's `search.js`; on 15 queries over the posts its
scores match the page's own JavaScript, run in Node, to 2e-6.

Replacing terms BM25 with tokens is better on every data set here. On the posts, the page's current fusion puts
the wanted post in the top 10 less often than its text BM25 does alone, and text BM25 fused with tokens comes
within 0.02 of Hybrid mode on that measure.

### On the posts

There are no relevance judgments for the posts, so each query here is written to find one known post. 240 posts
of at least 80 characters were sampled (120 Bluesky, 90 Twitter, 30 Mastodon). For each, a small language model
(Claude Haiku) wrote a keyword query of 2 to 4 words and a natural-language query of 6 to 14 words that describes
the post in other words. The queries are in `data/post_queries.jsonl`, keyed by post id. Two scores: how often
that post is in the top 10, and MRR@10, the mean of 1/rank of that post, counted as 0 when it is below rank 10.
Brackets are 95% paired bootstrap intervals (`results/first_pass_posts.json`).

| ranking | keyword: in top 10 | keyword: MRR@10 | natural language: in top 10 | natural language: MRR@10 |
|---|---|---|---|---|
| text BM25 | 0.967 | 0.895 | 0.892 | 0.831 |
| terms BM25 | 0.758 | 0.614 | 0.688 | 0.534 |
| terms BM25 without the 16-term cut | 0.871 | 0.752 | 0.896 | 0.815 |
| tokens | 0.971 | 0.925 | 0.925 | 0.857 |
| text BM25 + terms BM25 (the page today) | 0.913 | 0.837 | 0.763 | 0.629 |
| text BM25 + tokens | 0.979 | 0.917 | 0.921 | 0.862 |
| encoder | 0.983 | 0.941 | 0.963 | 0.913 |
| text BM25 + encoder (Hybrid mode) | 0.979 | 0.924 | 0.942 | 0.868 |

| difference, in top 10 | keyword | natural language |
|---|---|---|
| the page today − text BM25 alone | −0.054 [−0.088, −0.025] | −0.129 [−0.183, −0.079] |
| text BM25 + tokens − the page today | +0.067 [+0.033, +0.100] | +0.158 [+0.108, +0.208] |
| Hybrid mode − text BM25 + tokens | 0.000 [−0.008, +0.013] | +0.021 [+0.004, +0.042] |
| tokens − terms BM25 | +0.213 [+0.158, +0.267] | +0.238 [+0.179, +0.296] |

Two things hold terms BM25 back. One is the 16-term cut, as the third row shows; the same cut applied to tokens
costs it 0.125 (keyword) and 0.133 (natural language) in top-10 rate. The other is the whole-word lookup: 21% of
the keyword queries' words and 8% of the natural-language queries' words have no entry among the term strings,
because SparseUp splits them into pieces. Tokens split the query the same way the documents were split.

### On the four BEIR sets and MSD

The same rankings on the data of the sections above (`results/first_pass_beir.json`,
`results/first_pass_msd.json`). These queries are sentences, so unlike on the posts text BM25 ranks any document
that matches a query word. Terms BM25 sees documents cut to 128 terms, as on the page; tokens and the encoder
see the full vectors. Text BM25 is the page's scorer and scores 0.427, where the 0.410 quoted at the top is a
different BM25 implementation with other settings.

| ranking | BEIR macro nDCG@10 | BEIR macro R@100 | MSD alias text R@10 | MSD raw text R@10 |
|---|---|---|---|---|
| text BM25 | 0.427 | 0.660 | 0.807 | 0.616 |
| terms BM25 | 0.267 | 0.548 | 0.253 | 0.191 |
| terms BM25 without the 16-term cut | 0.356 | 0.628 | 0.316 | 0.249 |
| tokens | 0.442 | 0.696 | 0.735 | 0.592 |
| text BM25 + terms BM25 | 0.369 | 0.682 | 0.661 | 0.532 |
| text BM25 + tokens | 0.470 | 0.706 | 0.814 | 0.653 |
| encoder | 0.551 | 0.785 | 0.800 | 0.683 |
| text BM25 + encoder | 0.500 | 0.765 | 0.824 | 0.687 |

| difference, BEIR macro nDCG@10 | |
|---|---|
| tokens − terms BM25 | +0.175 [+0.157, +0.191] |
| tokens − text BM25 | +0.015 [+0.004, +0.026] |
| text BM25 + tokens − text BM25 + terms BM25 | +0.100 [+0.088, +0.113] |
| text BM25 + tokens − tokens | +0.028 [+0.021, +0.036] |
| text BM25 + tokens − text BM25 | +0.043 [+0.037, +0.050] |
| text BM25 + encoder − text BM25 + tokens | +0.030 [+0.025, +0.035] |
| text BM25 + encoder − encoder | −0.052 [−0.060, −0.043] |

### Findings

1. **Tokens beat terms BM25 on every data set**: by 0.21 (keyword) and 0.24 (natural language) in top-10 rate
   on the posts, 0.175 macro nDCG@10 on the BEIR sets, and 0.48 R@10 on MSD alias text, where analyte names are
   split into word pieces that a whole-word lookup cannot find.
2. **The page's current fusion is worse than its text BM25 alone on the posts.** Reciprocal rank fusion gives
   both rankings equal say, so a much weaker second ranking pushes the wanted post down.
3. **Text BM25 fused with tokens beats both of its parts on the BEIR sets** (0.470 against 0.427 and 0.442). On
   the posts it beats text BM25 (+0.013 keyword and +0.029 natural language in top-10 rate, +0.02 and +0.03 in
   MRR@10) and is level with tokens alone: top-10 rate 0.979 against 0.971 for keyword queries and 0.921 against
   0.925 for natural-language ones, with every interval spanning zero.
4. **The model adds little on these post queries.** Hybrid mode is level with text BM25 + tokens on keyword
   queries and 0.021 ahead on natural-language ones. On the BEIR sets the encoder is worth more: text BM25 +
   encoder is 0.030 above text BM25 + tokens, and the encoder alone is 0.081 above it.
5. **Equal-weight fusion with text BM25 costs the encoder.** The encoder alone beats its fusion with text BM25
   on the BEIR sets (0.551 against 0.500) and on the posts' natural-language queries (MRR@10 0.913 against
   0.868; top-10 rate 0.963 against 0.942, where the interval spans zero).
6. **As a first stage whose top 100 a model would then re-rank, text BM25 + tokens keeps just under 90% of the
   encoder's recall at 100 on the BEIR sets** (0.706 against 0.785). On the posts it has the wanted post in its
   top 100 for 99.6% of keyword and 97.1% of natural-language queries.

For the page this points to replacing terms BM25 with tokens. The page would need the SparseUp tokenizer and
fold map in the tab without the model; the 128-term vectors it already has are the ones tokens were scored
against on the posts. The page is unchanged.

### Predictions for the follow-up

Four of eight right.

| | prediction | result |
|---|---|---|
| F1 | tokens beat terms BM25 on all four BEIR sets, by at least 0.10 macro | right: +0.175, all four |
| F2 | without the 16-term cut, terms BM25 is 0.01 to 0.05 below tokens | wrong: 0.085 below |
| F3 | text BM25 macro between 0.38 and 0.42 | wrong: 0.427 |
| F4 | text BM25 + tokens macro between 0.46 and 0.49, above both parts | right: 0.470 |
| F5 | text BM25 + tokens beats text BM25 + terms BM25 by at least 0.03 | right: +0.100 |
| F6 | text BM25 + encoder is below the encoder alone | right: 0.500 against 0.551 |
| F7 | R@100 of text BM25 + tokens is at least 90% of the encoder's | wrong, narrowly: 89.98% |
| F8 | MSD alias text, text BM25 + tokens between 0.75 and 0.79 | wrong: 0.814 |

### Limits of the follow-up

- The post queries were written by a model that had the post in front of it, so they share more words with
  the post than a person's memory would. That favours every word-matching ranking over the encoder.
- Each query is scored on one post. The test does not measure how many unrelated posts a broad one-word query
  brings in, which is what the page's 16-term cut limits. Tokens without that cut rank every post that carries
  the term anywhere among its 128.
- One sample of 240 posts and one set of queries. The intervals cover query sampling only.
- The encoder ran in fp32 on CPU; the page runs an int8 pack on WebGPU.

## Reproduce

```bash
pip install torch transformers datasets scipy safetensors huggingface_hub 'model2vec[sparse]==0.12.1' bm25s PyStemmer
# GPU: set MODE = "full" in a copy of run/su_job.py and run it with SU_OUT=cache/full (a Kaggle T4 took 38 minutes;
# on Kaggle it writes to /kaggle/working, and those files are then downloaded into cache/full)
sh run/msd_setup.sh                 # MSD fixture and SparseUp weights; needs shimmer/, sparseup-v2/, sparseup-v2-msd-probe/, sparseup-v2-msd-vocab/
python3 run/msd_encode.py           # MSD vectors on CPU, about 15 minutes
python3 run/evaluate.py beir        # -> results/beir.json
python3 run/evaluate.py msd         # -> results/msd.json
# follow-up: the page's BM25 rankings against tokens; the first two need cache/full and the MSD steps above
python3 run/first_pass.py beir      # -> results/first_pass_beir.json
python3 run/first_pass.py msd       # -> results/first_pass_msd.json
git clone --depth 1 -b bsky-post-search-data https://github.com/oaustegard/oaustegard.github.io cache/site-data
mkdir -p cache/posts && cp cache/site-data/post-search.bin cache/posts/
python3 run/first_pass.py posts     # -> results/first_pass_posts.json
```

The post snapshot is rebuilt and overwritten daily. The one of 2026-12-11 used here is not kept, so a rerun
scores a slightly larger set of posts and its numbers will differ a little.

`model2vec`, `bm25s` and `PyStemmer` are for the Shimmer side of the MSD fixture. `cache/` is not committed. The Kaggle run's vectors match a CPU run of the same code to 5e-5.
