# RESULTS: SPARSEUP sparse vectors as predictors of Muninn's human tags

Issue: [muninn-utilities#137](https://github.com/oaustegard/muninn-utilities/issues/137).
Seven rounds, 2026-09-21 to 2026-12-23; predictions for each in [`PLAN.md`](PLAN.md),
errors in [`ERRORS.md`](ERRORS.md). This file has three parts: the answer as it
stands, the findings that support it, and the chronological log the answer was
extracted from. Only the first two are maintained; the log is append-only.

The corpus is Muninn's memory store: 3,457 notes that Muninn, an AI assistant,
wrote for itself, each tagged by the model that wrote it ("human tags" in the
title and older rounds means these). A note can cite earlier notes; the retrieval
tests ask whether a note finds the ones it cites. SPARSEUP is a sparse text
encoder whose dimensions are vocabulary tokens.

## Answer

Do a learned sparse encoder's vocabulary dimensions map onto a human tag
vocabulary? Not usefully: untrained, a memory's tags are among SPARSEUP's top-32
expansion terms 16 to 24% of the time, and trained, a linear map from its
vector to the tags (micro-AP 0.612) is below word and character n-gram TF-IDF
over the same text (0.664). An encoder built to have named concepts as
dimensions, UCE Gemma, does worse (0.572) than
the embedding it reads (0.622). The tags themselves are the finding. A binary
vector over the store's own tag inventory retrieves cited memories as well as a
dense text embedding, gte-small (R@10 0.667 vs 0.648), complements it (fusion +0.06), and
owes that to its rare members, not its frequent ones. A cheap model can write
such tags to within 0.06 of frontier-written ones when it is asked for proper
nouns, shown the tags of the memories the new one cites, and snapped onto the
existing vocabulary. Everything the 2024 design did to reduce the vocabulary
(parser extraction, frequency selection, dissimilarity pruning, co-occurrence
expansion) lost against the plain alternatives it replaced.

What would change this: a second corpus with several authors, or a relevance
set not derived from citations the same writer made after a lexical search.

## Findings

Ordered by weight, each with its round and the number that carries it.

1. **Human tags are a retrieval channel equal to the embedding.** Binary over
   5,827 tags, 5.7 active: R@10 0.667 vs gte-small 0.648, CI spans zero; holds
   on the recency-controlled half (0.534 vs 0.566) where nearest-in-time falls
   to 0.122; RRF of the two +0.059 [+0.015, +0.101]. (Round 3)
2. **The value is in the rare tags.** Tags with df < 20 alone: 0.742; df >= 20
   alone: 0.309. Cited pairs share 2.74 tags, a fifth of them used < 5 times.
   (Round 4)
3. **A cheap tagger reaches 0.617 to 0.629 given the cited memories' tags,
   against 0.674 to 0.697 for the originals**, in both directions; without
   context 0.461; with a frequent-tag hint list 0.331. Snapping written tags
   onto the vocabulary at cosine 0.85 is worth 0.08. A no-model union of the
   context tags matches at R@10 and loses MRR by 0.03 to 0.04. (Rounds 4 to 6)
4. **SPARSEUP's dimensions are not the tag vocabulary.** Untrained recall@32
   0.164 exact-token, 0.189 every BPE piece; 227 of 325 labels are two or more
   pieces. Trained probe micro-AP 0.612 vs TF-IDF 0.664 vs gte-small 0.576.
   Binarizing the encoder's vector costs 0.021. (Round 1)
5. **Reducing the vocabulary loses most of the signal.** Frequency-selected
   spaCy phrases as probe features: 0.369 at 512 dims, 0.481 with all 7,655;
   word unigrams beat phrases at every size (0.573 with all); the embedding
   dissimilarity filter costs up to 0.035. As a retrieval vector, 512 phrase
   dims score 0.223. (Rounds 2 and 3)
6. **PMI co-occurrence expansion of the tag vector never helps** and costs
   0.04 to 0.18 above weight 0.25. (Round 3)
7. **TF-IDF leads every single representation on this relevance set**
   (0.808 R@10), partly because refs are written after a lexical recall.
   (Round 3)
8. **Two metric artefacts flipped the round-1 headline before they were
   caught**: one C across arms with 30x different feature scales, and F1 at a
   fixed 0.5 threshold ordering arms by calibration. Both found by structure
   (a table read against the prediction; the scheduled adversarial pass), not
   by re-running. (ERRORS #3 to #5)

9. **Named concept dimensions predict the tags worse than the embedding they are computed from.**
   [UCE Gemma](https://huggingface.co/klpeng/uce-gemma) scores 62,311 labelled concepts from an
   EmbeddingGemma 2 (EG2) vector and keeps the top 128; by default it returns only which ones pass a cutoff (on/off).
   Micro-AP is 0.572 for the scores and 0.396 for on/off, against 0.622 for the mean-centred EG2 vector and 0.664 for TF-IDF. <!-- @evidence[[results/uce_probe.json#/arms/uce-scores_full/micro_ap]] --> <!-- @evidence[[results/uce_probe.json#/arms/uce-binary_full/micro_ap]] --> <!-- @evidence[[results/uce_probe.json#/arms/eg2-centred_full/micro_ap]] --> <!-- @evidence[[results/uce_probe.json#/arms/tfidf_word+char/micro_ap]] -->
   Retrieving cited memories, R@10 is 0.609 for the scores and 0.322 for IDF-weighted on/off, against 0.704 for EG2 and 0.667 for the store's tags. <!-- @evidence[[results/uce_retrieval.json#/metrics/uce-scores/recall@10]] --> <!-- @evidence[[results/uce_retrieval.json#/metrics/uce-binary idf/recall@10]] --> <!-- @evidence[[results/uce_retrieval.json#/metrics/eg2_full/recall@10]] --> <!-- @evidence[[results/uce_retrieval.json#/metrics/tag-binary/recall@10]] -->
   (Round 7)

## Method

Fixture: 3,457 memories (37 private excluded), tags cleaned of dates, numbers
and hex ids, per-memory sha256, text kept out of git. Round 1 probes: one
stratified 5-fold split shared by every arm, one-vs-rest LR, C swept per arm
and selected by micro-AP. Rounds 3 to 6 retrieval: 466 `refs` links inside the
fixture as relevance, each query against the other 3,456, paired bootstrap over
queries, a nearest-in-time control and a distant-half split. Per-round
details, tables and prediction scorecards are in the log below.
`recheck.py` recomputes the fixture hash, fold sizes and selected-arm metrics
and greps this file for every number in `results/headline.json`.

## Log

Chronological, append-only. Each round: what was asked, what ran, the table,
predictions against measurements, and the reading at the time.

### Round 1 (2026-09-21): SPARSEUP vectors against the 325-label tag set

#### Headline

A linear map from SPARSEUP's 50,370-dimension sparse vector to the 325-tag label
set exists (micro-AP 0.612 against 0.043 for the label-frequency prior and 0.018
for shuffled labels), and TF-IDF over the same text carries more of the same
information: word + char n-gram TF-IDF reaches micro-AP 0.664, and the paired
difference SPARSEUP - TF-IDF is -0.051 [-0.059, -0.044] over documents. Giving
TF-IDF only the 512-token window the encoder saw moves that to -0.044
[-0.051, -0.038], so truncation accounts for a seventh of the gap. On P@5 the
two tie (-0.002 [-0.005, +0.002]). gte-small, a 384-dimension dense encoder, is
below both on micro-AP (0.576) and P@5 (0.389). Dropping SPARSEUP's weights to
0/1 costs 0.021 [0.017, 0.025] micro-AP and 0.008 P@5.

Untrained, the tags are mostly not among a memory's expansion terms: at k = 32,
16.4% of tag instances appear as an exact token, 18.9% with every BPE piece
present, 23.6% with every hyphen-separated part present. Only 98 of the 325 tags
are a single token in SPARSEUP's vocabulary.

The pre-registered metric, micro-F1 at a 0.5 probability threshold, orders the
arms the other way (SPARSEUP 0.532, gte-small 0.516, TF-IDF 0.452). Under 1% of
probability cells cross 0.5 for the sparse and TF-IDF arms, so that ordering
reports calibration. At each arm's best single threshold the F1 ordering matches
AP: TF-IDF 0.627, SPARSEUP 0.612, gte-small 0.565.

#### Fixture

3,457 memories from the 3,494 live ones, after excluding 37 tagged
`confidential` or a registered private scope. Tag cleanup dropped 1,098 date
tags, 558 bare numbers and 2 hex ids. 325 tags have >= 10 uses; 3,315 memories
carry at least one and are the probe set. Memory text is not in git;
`fetch_text.py` re-fetches by id and checks the per-memory sha256
(`fixture.json`, corpus sha256 `b778fdb3…`).

Encoding: `Linkup-Platform/linkup-sparseup-embed-v1` via `encode_document`,
512-token maximum; 994 memories (28.8%) exceed it. Mean 522 active dimensions
per memory, 26,254 distinct dimensions used across the corpus. `thenlper/gte-small`
at the same 512 tokens. 44.6 minutes for both.

#### Arms

| arm | representation | micro-AP | macro-AP | F1 at best thr. | P@5 |
|---|---|---|---|---|---|
| SPARSEUP | log1p(relu) weights, 50,370-d | 0.612 | 0.511 | 0.612 | 0.430 |
| SPARSEUP binary | same, nonzero → 1 | 0.591 | 0.478 | 0.595 | 0.422 |
| TF-IDF word | uni+bigrams, sublinear, fit per fold | 0.652 | 0.577 | 0.618 | 0.426 |
| TF-IDF char | char_wb 3–5 | 0.655 | 0.580 | 0.621 | 0.428 |
| TF-IDF word+char | hstack of the two | **0.664** | **0.586** | **0.627** | **0.432** |
| TF-IDF word+char, 512-token view | same, on the encoder's token window | 0.656 | 0.580 | 0.621 | 0.428 |
| gte-small | 384-d dense, L2-normalised | 0.576 | 0.512 | 0.565 | 0.389 |
| prior | label frequency in the training fold | 0.043 | 0.008 | 0.115 | 0.091 |
| shuffled | SPARSEUP features, permuted labels | 0.018 | 0.011 | 0.051 | 0.052 |

One-vs-rest logistic regression (liblinear), one stratified 5-fold split shared
by every arm, pooled out-of-fold scores. C swept over {1, 10, 100, 1000, 10000}
and selected per arm by micro-AP; every arm except gte-small picked 10000, the
top of the grid, and gte-small picked 100 (its micro-AP falls from 0.576 at
C = 100 to 0.506 at C = 10000). The 512-token TF-IDF arm ran at 1000 and 10000
only. The full grid is in `results/selected.json`; `make_tables.py` prints it.

Paired bootstrap over documents, 1,000 resamples, each arm at its selected C:

| difference | micro-AP | P@5 |
|---|---|---|
| SPARSEUP - TF-IDF word+char | -0.051 [-0.059, -0.044] | -0.002 [-0.005, +0.002] |
| SPARSEUP - TF-IDF word+char, 512-token view | -0.044 [-0.051, -0.038] | +0.002 [-0.002, +0.005] |
| SPARSEUP - SPARSEUP binary | +0.021 [+0.017, +0.025] | +0.008 [+0.005, +0.011] |
| SPARSEUP - gte-small | +0.036 [+0.027, +0.044] | +0.041 [+0.036, +0.045] |

#### Predictions against measurements

| quantity | predicted | measured |
|---|---|---|
| memories truncated at 512 tokens | ~25% | 28.8% |
| arm 1 exact-token recall @16 / @32 / @64 | 0.15 / 0.20 / 0.30 | 0.127 / 0.164 / 0.203 |
| arm 1 all-parts recall @16 / @32 / @64 | 0.22 / 0.30 / 0.42 | 0.174 / 0.236 / 0.305 |
| SPARSEUP micro-F1@0.5 / macro-F1@0.5 / P@5 | 0.55 / 0.35 / 0.45 | 0.532 / 0.355 / 0.430 |
| TF-IDF ties or beats SPARSEUP on micro-F1 | yes, by 0–3 points | no at 0.5 (-0.079); yes at best threshold (+0.016) and on micro-AP (+0.051) |
| gte-small micro-F1 below both | 0.50 | 0.516 at 0.5, above TF-IDF; below both on AP and P@5 |
| binarization gap, micro-F1 | <= 0.02 | 0.056 at 0.5; 0.017 at best threshold; 0.021 micro-AP |
| where SPARSEUP beats TF-IDF | lexical labels only | nowhere: TF-IDF is ahead by 0.078 mean per-label AP on the 200 labels with a literal-mention rate >= 0.5 and by 0.071 on the other 125 |

Six of eight readings were wrong on the pre-registered F1@0.5 metric and four of
them come out as predicted once the threshold is removed. The prediction that
held everywhere was the direction of the untrained recall: below the guess, and
capped by tokenization. `remind-nag`, `zeitgeist-digest` and `perch-time` are
three and four BPE pieces; 227 of 325 tags are two pieces or more.

#### Arm 1 in detail

Three hit definitions on the top-k expansion terms, over 3,315 memories:

| k | exact token | every BPE piece | every hyphen part |
|---|---|---|---|
| 16 | 0.127 | 0.135 | 0.174 |
| 32 | 0.164 | 0.189 | 0.236 |
| 64 | 0.203 | 0.249 | 0.305 |

Tags that are one common word recall well: `sleep` and `sage` at 1.00,
`consolidation`, `anthropic` and `boot` at 0.92 (subword, k = 32, n >= 20).
Compound tags that name a Muninn concept recall at zero: `add_repo`,
`agent-memory`, `between-the-spokes`, `blog-publish`, `bike-coach`. Their pieces
are ordinary words and the encoder spends its per-position expansion budget
elsewhere. The literal-mention rate (the tag string appears in the memory text)
averages 0.586 across labels, so most of what arm 1 misses is present in the
input and not promoted to the top of the expansion.

#### Bearing on the 2024 tag-vector idea

The question was whether a learned sparse encoder's dimensions land on a human
tag vocabulary closely enough to stand in for a curated one. On this corpus they
land on it weakly untrained and no better than n-grams trained: the linear map
SPARSEUP supports is worth 0.05 micro-AP less than the one TF-IDF supports over
the same words, and a fifth of that is the 512-token window. What the expansion
adds over surface forms (`player → footballer`) is not what separates
`perch-time` from `session-log`. The binary version of the SPARSEUP vector loses
0.02 micro-AP and 0.008 P@5 to the weighted one, so the "bits, not weights" half
of the idea costs little; the "dimensions are concepts" half is where the gap
is. Taxonomy induction and prefix ordering stay out of scope: the mapping exists,
but not in a form that beats the lexical baseline it would replace.

#### Costs and what broke

Encode 44.6 min; five C sweeps 1,406 + 1,914 + 2,018 + 1,069 + 1,034 s plus 25
min for the 512-token TF-IDF arm; three `select.py` runs at ~24 min each, most
of it the eight bootstrap comparisons. Two Sonnet workers wrote the arm, selection
and check scripts (323k tokens) and one ran the adversarial read (123k tokens);
Fable wrote the fixture, encoder and this file.

Five errors logged. The two that changed the reading: one C across arms whose
feature scales differ by 30× (ERRORS #3, caught reading the C = 1 table against
the prediction), and F1 at a fixed 0.5 threshold ordering arms by calibration
(ERRORS #4, caught by the scheduled adversarial read). The 512-token TF-IDF arm
(ERRORS #5) came out of the same read. `recheck.py` recomputes the fixture hash,
the fold sizes, every selected arm's micro-AP from its cached probabilities, and
greps this file for every number in `results/headline.json`.

### Round 2: the 2024 map step as the first layer

Oskar, on the round-1 result: "is it feasible to do a two step — a multi tag
assignment by BPE pieces and from there actual tags?" Two quick measurements
on the fixture said the piece layer is the wrong intermediate: a probe on only
the 522 dims that are pieces of some tag reaches micro-AP 0.328 against 0.612
on the full vector, and the untrained rule "every piece active → tag" fires
12.5 tags per memory at 6% precision. Oskar: "First try the LR model", so this
round puts the same probe on the 2024 idea's own first layer.

Candidate phrases per memory are spaCy `en_core_web_sm` noun chunks and
entities, one to four words, edge stop-words stripped (median 48 per memory,
7,655 with df >= 3). A vocabulary of K dims is selected inside each training
fold by document frequency, with or without a dissimilarity filter (skip a
candidate whose gte-small cosine to a chosen dim exceeds 0.9), and the memory
becomes a binary presence vector. Controls at each K: frequency-only phrases and
document-frequency word unigrams. Same folds, same LR, C ∈ {1 … 10000} selected
by micro-AP. Predictions are in `PLAN.md`, round 2. `phrase_vocab.py`, 17.5 min.

| K | phrases + dissimilarity | phrases, frequency only | word unigrams |
|---|---|---|---|
| 128 | 0.242 | 0.240 | 0.274 |
| 256 | 0.309 | 0.302 | 0.332 |
| 512 | 0.358 | 0.369 | 0.395 |
| 1024 | 0.395 | 0.416 | 0.457 |
| 2048 | 0.418 | 0.453 | 0.506 |
| all (7,655 / 16,316) | — | 0.481 | 0.573 |

micro-AP, best C per cell; C = 1 wins everywhere below K = 2048, C = 10000 only
for the full unigram vocabulary. For comparison, round 1: SPARSEUP 0.612,
TF-IDF word+char 0.664, gte-small 0.576.

| quantity | predicted | measured |
|---|---|---|
| phrases, K = 512 | 0.50 | 0.369 |
| phrases, K = 2048 | 0.60 | 0.453 |
| phrases, all dims | 0.63 | 0.481 |
| dissimilarity filter over frequency-only, K = 512 | +0.01 to +0.02 | −0.011 (and −0.035 at K = 2048) |
| unigrams vs phrases, K = 512 | within 0.02 | unigrams +0.026 at K = 512 and +0.053 at K = 2048 |
| K at which phrases pass SPARSEUP's 0.612 | ~2048 | never; the full 7,655-phrase vocabulary reaches 0.481 |

Every prediction was too optimistic about the phrase layer, and by a margin
that grows with K. Three readings of the table:

- **A curated few-hundred-dim vocabulary loses most of the signal.** 512
  phrase dims carry 0.37 of the 0.66 a full TF-IDF matrix carries; 2,048 carry
  0.45. The tags depend on a long tail of words and on phrase-internal words the
  chunker keeps inside a longer span (`human-assigned tags` is one dim, `tags`
  is not).
- **Noun chunks are a worse dictionary than words.** At the same K, single
  words beat phrases by 0.03 to 0.05, and the full unigram vocabulary (0.573)
  beats the full phrase vocabulary (0.481) by 0.09. Chunking merges the units
  that predict tags into rarer compounds.
- **The dissimilarity filter costs, not buys.** Removing near-duplicates by
  gte-small cosine takes out phrases whose surface variants are separately
  predictive, and at K = 2048 the loss is 0.035. Selection by frequency alone is
  the better of the two.

Feasible, then, in the sense that the map step builds and trains in minutes.
As a replacement for the encoder or the n-gram matrix it is not: at every
vocabulary size the binary phrase vector is the weakest representation
measured, and the gap to SPARSEUP (0.612) is not closed by the whole phrase
inventory. What the 2024 design would need is the part this round did not
build — snapping unseen phrases onto selected dims — and the unigram column
puts an upper bound on what that could recover at each K.

### Round 2b: the TF-IDF + LR tagger

`tag_model.py` is the model round 1 pointed at: word + char TF-IDF and one
logistic regression per tag at C = 10000, trained on the 3,315 labelled
memories (344,968 features, 665 s single-threaded — the char n-grams and the
high C are what the last 0.05 AP costs; word unigrams at C = 100 fit in
seconds). Per-label thresholds come from this arm's out-of-fold scores, so the
out-of-fold numbers at those thresholds are optimistic by construction: micro
precision 0.667, recall 0.651, F1 0.659, 2.9 tags predicted per memory against
2.96 assigned. The fitted model holds n-grams of memory text and stays in
`data/`.

On the three memories written after the fixture was pinned, the only unseen
inputs available, it predicted `delegation` for the Muse note (its one tag in
the label set) and `experiments-repo` and `muninn-utilities` for the two
experiment write-ups, and missed `experiments`, `measured`, `negative-result`
and `ccotw` on them. Most of their tags (`sparseup`, `tag-vectors`, `muse`)
have fewer than ten uses and are outside the label set. Three long, atypical
memories are not an evaluation; the out-of-fold numbers are.

### Round 3: retrieval in the tag space

Oskar, after round 2: the tag vocabulary is whatever I assign at write time,
5,827 distinct tags of which 3,603 are used once, and a sparse vector has no
reason to prune it. The SPARSEUP-shaped object is a binary vector over the whole
inventory, expanded with co-occurring tags at PMI weight. The test is retrieval,
whether that space finds the memories a text embedding finds.

Relevance is the 466 `refs` links inside the fixture, from 235 memories to the
memories they cite, written at remember() time. Each query retrieves from the
other 3,456. Two caveats stated before the run: refs are chosen by me, often
after a recall() that ranks by tags and full-text search, so they favour what
lexical and tag retrieval already surface; and refs cite recent memories (median
age gap 0.1 days, 13% over 30 days), so a nearest-in-time ranking is a serious
control. `retrieval.py`, predictions in `PLAN.md` round 3.

| arm | R@10 | R@50 | MRR | R@10 vs gte-small |
|---|---|---|---|---|
| tag-binary (5,827 dims, 5.7 active) | 0.667 | 0.832 | 0.566 | +0.019 [−0.033, +0.069] |
| tag-expanded, α = 0.25 | 0.672 | 0.821 | 0.543 | +0.024 [−0.029, +0.079] |
| tag-expanded, α = 0.5 | 0.610 | 0.803 | 0.477 | −0.038 [−0.097, +0.021] |
| tag-expanded, α = 1.0 | 0.465 | 0.730 | 0.365 | −0.183 [−0.245, −0.117] |
| gte-small | 0.648 | 0.824 | 0.513 | — |
| TF-IDF word+char | **0.808** | 0.928 | **0.619** | +0.160 [+0.112, +0.207] |
| SPARSEUP doc–doc | 0.711 | 0.872 | 0.552 | +0.063 [+0.021, +0.104] |
| SPARSEUP query–doc | 0.657 | 0.828 | 0.509 | +0.009 [−0.035, +0.054] |
| RRF(tag-expanded α = 0.5, gte) | 0.707 | 0.903 | 0.577 | +0.059 [+0.015, +0.101] |
| RRF(TF-IDF, gte) | 0.753 | **0.937** | 0.595 | +0.105 [+0.072, +0.139] |
| nearest in time | 0.593 | 0.751 | 0.421 | −0.055 [−0.122, +0.013] |
| random | 0.005 | 0.015 | 0.004 | |

Recency check, pre-registered: on the half of the pairs whose age gap is above
the median (121 queries, 233 pairs), nearest-in-time falls to R@10 0.122 while
tag-binary holds at 0.534 against gte-small's 0.566 (−0.033 [−0.113, +0.045]),
TF-IDF 0.678 (+0.112 [+0.037, +0.183]), and RRF(tag-expanded α = 0.5, gte) 0.617
(+0.051 [−0.016, +0.116]). The tag-space result is not recency.

Of the 211 relevant memories gte-small misses at k = 10, tag-expanded (α = 0.5)
finds 79 and TF-IDF 111; the mean top-10 Jaccard between the tag space and
gte-small is 0.18, so the two rank different neighbourhoods.

| quantity | predicted | measured |
|---|---|---|
| gte-small R@10 / MRR | 0.45 / 0.30 | 0.648 / 0.513 |
| tag-binary R@10 | 0.30 | 0.667 |
| expansion (α = 0.5) over binary, R@10 | +0.05 | −0.057; α = 0.25 +0.005 |
| TF-IDF R@10 | within 0.03 of gte | +0.160 |
| SPARSEUP doc–doc | within 0.03 of gte; query mode no better | +0.063; query mode −0.054 below doc–doc |
| nearest in time R@10 | 0.15 | 0.593 (0.122 on the distant half) |
| RRF(tag-expanded, gte) over gte | +0.05 | +0.059 |
| gte misses rescued by the tag space at 10 | 15% | 37% |

Three readings:

- **Five or six human tags per memory retrieve as well as a 384-dim text
  embedding.** tag-binary ties gte-small on the full set and on the distant
  half, and fusing the two beats either. The tags carry a view of the memory
  the text embedding does not (top-10 Jaccard 0.18), and 37% of what gte misses
  at 10 the tag space has.
- **PMI expansion does not help this space.** At α = 0.25 it is within noise of
  the plain binary vector and every larger weight costs; three sparser
  exploratory variants (top 3–5 per tag, pair count >= 3–5, not pre-registered)
  land at 0.651–0.673, the same as binary. With 5.7 tags per memory and
  co-occurrence learned on 3,457 memories, the expansion adds neighbours faster
  than it adds relevant ones. The SPARSEUP analogy holds for the vector shape,
  not for the expansion step.
- **TF-IDF is the strongest single representation here, as in round 1.** Part of that is the ground truth: refs written after a lexical
  recall favour lexical neighbours. Part is that I cite in the same words I
  wrote. SPARSEUP in document mode is next; its query mode, meant for short
  queries against long documents, is worse when the query is itself a memory.

What this says for the store: the tags are already a retrieval channel worth
fusing with the embedding, unexpanded. Canonicalizing the 70 surface-variant
families is the one cleanup that would tighten it. Expansion, if wanted, should
be learned from text, not from co-occurrence over this few documents.

#### Round 3 addendum: the map step without the LLM

Oskar: "this seems promising for document tagging in general, my theory?" The
2024 page's map step was spaCy phrases, not a model assigning tags. The same
retrieval test with a binary vector over machine-extracted phrases (df >= 3,
selected by frequency) and over word unigrams:

| binary vector over | dims | R@10 | R@50 | MRR | R@10 vs gte-small |
|---|---|---|---|---|---|
| spaCy phrases, K = 512 | 512 | 0.223 | 0.401 | 0.195 | −0.425 |
| spaCy phrases, K = 2048 | 2048 | 0.377 | 0.589 | 0.315 | −0.271 |
| spaCy phrases, all | 9,865 | 0.517 | 0.724 | 0.448 | −0.131 [−0.193, −0.073] |
| word unigrams, K = 512 | 512 | 0.371 | 0.536 | 0.300 | −0.277 |
| word unigrams, K = 2048 | 2048 | 0.555 | 0.716 | 0.452 | −0.093 |
| word unigrams, all | 19,563 | 0.701 | 0.839 | 0.549 | +0.054 [−0.000, +0.103] |
| human tags (round 3) | 5,827 | 0.667 | 0.832 | 0.566 | +0.019 |

The six model-assigned tags per memory do what about 20,000 unigram dims do and
what 9,865 phrase dims do not. The compression is in the tagging, not in the
vocabulary selection.

### Round 4: flash-lite as the tag writer

Oskar: "Run the flash-lite test on 300 memories." The round-3 vector was built
from tags a frontier model assigned; the write-time cost of the design is
whether a cheap model can assign tags that retrieve as well. 300 memories, the
178 round-3 queries whose cited memories fit inside that budget plus those
cited memories; `gemini-3.5-flash-lite` through the Cloudflare gateway writes
four to seven tags each; each written tag snaps to the nearest existing tag by
gte-small cosine at >= 0.85 or stays new; the round-3 retrieval runs with the
model's tags substituted on the 300. `flashlite_tags.py`, predictions in
`PLAN.md` round 4; 300 calls take about five minutes.

| tags on the 300 memories | R@10 | R@50 | MRR | R@10 vs my tags |
|---|---|---|---|---|
| mine | 0.697 | 0.840 | 0.543 | |
| flash-lite, hint prompt, snapped (pre-registered) | 0.331 | 0.652 | 0.260 | −0.365 [−0.452, −0.287] |
| flash-lite, hint prompt, raw | 0.326 | 0.640 | 0.239 | −0.371 |
| flash-lite, specific-names prompt, snapped (post hoc) | 0.461 | 0.638 | 0.350 | −0.236 [−0.317, −0.157] |
| flash-lite, specific-names prompt, raw | 0.382 | 0.565 | 0.283 | −0.315 |
| gte-small on the same queries | 0.719 | 0.862 | 0.513 | +0.022 [−0.042, +0.084] |

The pre-registered prompt showed the 150 most used tags as register examples.
flash-lite took 62% of its tags from that list, wrote tags with a median
document frequency of 24 against 8 for mine, and its per-memory Jaccard with
mine was 0.19. The decomposition of my own tags says where the retrieval
lives: my tags with document frequency under 20 alone score R@10 0.742, my
tags with frequency 20 or more alone score 0.309, which is flash-lite's level.
Relevant pairs share 2.74 tags on average and 129 of the 666 shared instances
are tags used fewer than five times. The linking is in the specific names:
`pliny`, `remex-86`, `abliteration`.

The post-hoc prompt drops the hint and asks for the specific things the entry
names. Hint-tag use falls to 17%, R@10 rises to 0.461, and snapping is worth
0.08 on its own because the model's names land near canonical tags without
matching them. Two thirds of my tags' retrieval, from a model reading each
memory in isolation.

| quantity | predicted | measured |
|---|---|---|
| my tags, R@10 on these queries | 0.65 | 0.697 |
| flash-lite snapped, R@10 | 0.55 | 0.331 (hint prompt); 0.461 (specific-names prompt) |
| flash-lite raw, R@10 | 0.50 | 0.326; 0.382 |
| Jaccard(flash-lite snapped, mine) | 0.30 | 0.19; 0.21 |
| tags per memory written | 5.5 | 6.5; 6.4 |
| share of written tags new after snapping | 35% | 0.1%; 3.5% |

The refutation named in the plan, a flash-lite result carried by copied hint
tags, is what the pre-registered run was: it copied them and lost. The
remaining gap has a candidate cause this round did not test. My tags were
written with the cited memory in context, often by carrying its tags forward,
and a writer that sees only the memory cannot reproduce that. A tagger given
the tags of the memories a recall() surfaces at write time is the next
comparison, and the same mechanism is the cheap way to get consistency into
any store's tags.

### Round 5: the tagger with recall context

Oskar: "Run the tagger with recall context on the same 300." flash-lite now
sees what a write-time recall would give it: the five most similar older
memories by gte-small cosine (older only, so a cited memory never sees its
citer), each as its tags and a 150-character snippet, with the specific-names
prompt and an instruction to reuse a context tag exactly when it fits. Control
with no model: each memory tagged with the union of its five older neighbours'
tags, about 30 per memory. `flashlite_tags.py tag context`; predictions in
`PLAN.md` round 5.

| tags on the 300 memories | R@10 | R@50 | MRR | R@10 vs my tags |
|---|---|---|---|---|
| mine | 0.697 | 0.840 | 0.543 | |
| flash-lite + context, snapped | 0.565 | 0.725 | 0.397 | −0.132 [−0.205, −0.065] |
| flash-lite + context, raw | 0.531 | 0.699 | 0.348 | −0.166 |
| neighbour-tag inheritance, no model | 0.581 | 0.756 | 0.342 | −0.115 [−0.199, −0.037] |
| flash-lite, specific names, no context (round 4) | 0.461 | 0.638 | 0.350 | −0.236 |
| gte-small, same queries | 0.719 | 0.862 | 0.513 | +0.022 |

| quantity | predicted | measured |
|---|---|---|
| flash-lite + context, snapped, R@10 | 0.58 | 0.565 |
| neighbour-tag inheritance, R@10 | 0.50 | 0.581 |
| Jaccard(flash-lite + context, mine) | 0.30 | 0.337 |
| share of written tags taken from the context | 40% | 57% |

Context closes half the remaining gap: 0.461 to 0.565, and per-memory
agreement with my tags rises from 0.21 to 0.34 Jaccard. The refutation the
plan named is also present. Copying the neighbours' tags with no model at all
reaches 0.581 at k = 10 and 0.756 at k = 50, above the model on both; the model
is ahead only on MRR (0.397 against 0.342), where a six-tag vector ranks more
sharply than a thirty-tag union. Two readings of that:

- **On this relevance set, the inheritance control is embedding retrieval by
  proxy.** Its neighbours come from gte-small, which scores 0.719 on the same
  queries, and its tag union is a coarse projection of that neighbourhood. The
  model's contribution shows in MRR and in producing a tag set of normal size,
  which is the artefact the store would keep.
- **What my tags have that neither reproduces** is the remaining 0.13: I wrote
  the citing memory with the cited one open, and often carried its rare tags
  forward by hand. Five neighbours by cosine recover part of that; the exact
  memory being cited is the rest.

For the store, the cheap pieces are now measured: a tagger prompted for
specific names, shown the tags of the memories a recall() surfaces, and snapped
onto the existing vocabulary, retrieves at 0.565 against 0.697 for tags written
with full session context. Writing the tags at remember() time with the cited
memory's tags in the prompt, which is what `refs` already makes available, is
the step this round did not test and the one most likely to close the rest.

### Round 6: the tagger with the cited memories' tags

Oskar: "try the next logical thing." flash-lite's context is now the memories
the new one cites, first, topped up to five with older neighbours; a memory
with no refs gets the round-5 context. The forward test is partly circular
under this design, so the reverse direction is added: each cited memory
retrieves the memories in the 300 that cite it (194 queries, 243 pairs), and
its context never contained a citer. `flashlite_tags.py tag refs`; predictions
in `PLAN.md` round 6.

| tags on the 300 memories | forward R@10 | forward MRR | reverse R@10 | reverse MRR | Jaccard with mine |
|---|---|---|---|---|---|
| mine | 0.697 | 0.543 | 0.674 | 0.484 | |
| flash-lite + cited memories' tags, snapped | 0.629 | 0.408 | 0.617 | 0.402 | 0.339 |
| refs + neighbour tag union, no model | 0.640 | 0.383 | 0.640 | 0.358 | |
| flash-lite + neighbours only, snapped (round 5) | 0.565 | 0.397 | 0.560 | 0.353 | 0.337 |
| flash-lite, no context (round 4) | 0.461 | 0.350 | | | 0.207 |
| gte-small, same queries | 0.719 | 0.513 | 0.626 | 0.430 | |

Forward, flash-lite is −0.067 [−0.138, +0.000] from my tags; the no-model union
is −0.056 [−0.138, +0.022]. Reverse, where nothing leaks, the cited memories'
tags move flash-lite from 0.560 to 0.617, level with gte-small's 0.626, and
0.057 under my tags. 60% of its written tags came from the context.

| quantity | predicted | measured |
|---|---|---|
| forward R@10, flash-lite + refs context | 0.68 | 0.629 |
| forward R@10, refs + neighbour union, no model | 0.72 | 0.640 |
| Jaccard(flash-lite + refs context, mine) | 0.42 | 0.339 |
| reverse R@10 within 0.08 of my tags | yes | yes, 0.057 |
| refs context over neighbours-only context, reverse R@10 | <= +0.03 | +0.057 |

The reverse gain comes from consistency. A citer tagged from the
cited memory's tags shares them, so the cited memory finds its citers
whichever side the query is on. That is the mechanism my own tags had and the
cheap tagger lacked in rounds 4 and 5, and giving it the refs supplies it.
Jaccard with my tags did not move from round 5 (0.337 to 0.339): the tagger
converges on my rare tags through the context and still writes different
general ones.

The no-model union again matches the model at R@10 and loses on MRR by 0.03 to
0.04 in both directions, with thirty tags per memory against six. What the model adds is a tag set of the size a store would keep.

Where the series leaves the store, in one line each:

- fuse the binary tag vector with the embedding in recall, unexpanded (round 3);
- at remember(), pass the tags of the refs and of five older neighbours to a
  tagger prompted for proper nouns, snap the result onto the vocabulary, and
  keep four to seven tags (rounds 4 to 6);
- merge the 70 surface-variant tag families once (round 1 inventory).

What that buys, measured: a flash-lite tagger at a few cents per thousand
memories retrieves cited memories within 0.06 of tags written by a frontier
model with the session open, in both directions, and ties the text embedding.

### Round 7 (2026-12-23): UCE Gemma, dimensions that are named concepts

[`klpeng/uce-gemma`](https://huggingface.co/klpeng/uce-gemma) (Peng, Kleinberg,
Garg) turns a text into a sparse vector over 62,311 concepts, each with a
natural-language name. EmbeddingGemma 2 (EG2) embeds the text in 768 dimensions
and one linear layer scores the concepts; the top 128 are kept, and by default
a concept is on when its score passes 0.92278. The concepts come from a sparse
autoencoder trained on Gemini embeddings and were named by a language model.
Round 1 found that a learned sparse encoder's dimensions are not the tag
vocabulary. These dimensions were built to be concepts, so they get the same test.

Fixture, folds, classifier and per-arm C selection are round 1's; the retrieval
test is round 3's. The control is the EG2 vector itself, because every concept
score is computed from it. "Centred" means the corpus mean was subtracted.

**Tag prediction**, full text unless marked:

| representation | micro-AP | macro-AP | P@5 |
|---|---|---|---|
| TF-IDF word+char (re-run) | **0.664** | **0.586** | **0.432** |
| EG2 768-d, centred | 0.622 | 0.560 | 0.413 |
| EG2 768-d | 0.614 | 0.560 | 0.408 |
| EG2 768-d, centred, 512-token window | 0.614 | 0.552 | 0.410 |
| SPARSEUP (round 1, 512 tokens) | 0.612 | 0.511 | 0.430 |
| gte-small (round 1, 512 tokens) | 0.576 | 0.512 | 0.389 |
| UCE top-128 scores | 0.572 | 0.500 | 0.387 |
| UCE top-128 scores, 512-token window | 0.564 | 0.492 | 0.384 |
| UCE top 128, each set to 1 | 0.551 | 0.473 | 0.386 |
| UCE on/off at the released cutoff | 0.396 | 0.324 | 0.297 |

Paired bootstrap over memories, 100 resamples, micro-AP:

| difference | |
|---|---|
| UCE scores - TF-IDF | -0.092 [-0.099, -0.084] |
| UCE scores - EG2 centred | -0.050 [-0.055, -0.045] |
| EG2 centred - TF-IDF | -0.042 [-0.049, -0.035] |
| UCE scores - UCE on/off | +0.176 [+0.167, +0.185] |

**Citation retrieval**, 235 queries, 466 relevant pairs:

| representation | R@10 | MRR |
|---|---|---|
| TF-IDF word+char | 0.808 | 0.619 |
| the store's tags fused with EG2 (RRF) | 0.759 | 0.605 |
| EG2 centred | 0.716 | 0.564 |
| EG2 | 0.704 | 0.557 |
| the store's tags, binary | 0.667 | 0.566 |
| UCE top-128 scores | 0.609 | 0.442 |
| UCE top 128 set to 1, IDF-weighted | 0.606 | 0.472 |
| UCE on/off fused with EG2 (RRF) | 0.539 | 0.396 |
| UCE on/off, IDF-weighted | 0.322 | 0.265 |
| UCE on/off | 0.281 | 0.232 |

| quantity | predicted | measured |
|---|---|---|
| EG2 full text, best of raw and centred, micro-AP | 0.62 | 0.622 |
| UCE top-128 scores, micro-AP | 0.54 | 0.572 |
| UCE on/off, micro-AP | 0.48 | 0.396 |
| best UCE below TF-IDF | yes | yes, by 0.092 |
| best UCE below EG2 by 0.05 or more | yes | yes, by 0.050 |
| 512-token window within 0.015 of full text, EG2 | yes | yes, 0.007 |
| retrieval R@10, EG2 / UCE on/off with IDF | 0.70 / 0.55 | 0.704 / 0.322 |

- **The cutoff loses the most.** Keeping 128 concepts costs 0.05 micro-AP
  against EG2; applying the released cutoff costs another 0.18. It leaves 8.2
  concepts per memory, comparable to the 5.7 tags a memory carries, yet those concepts
  retrieve half as well as the tags.
- **The concepts that fire are general or lexical.** The most frequent is
  "Artificial intelligence and machine learning topics", on 649 of 3,457
  memories, followed by software bug reports on 600. Of all activations, 55%
  are in the package's lexical category (concepts such as "The word 'memory'"), which n-grams
  already cover. This fits finding 2: the retrieval value of tags is in the rare,
  specific ones, and a fixed general vocabulary has few for this store.
- **Scope.** One corpus, one author, technical notes. The package's own purpose,
  describing what is in a dataset, was not tested.

Checks and limits. Only the package's weights were used; `uce_encode.py`
re-implements the encoder and reproduces 66 of the 67 concepts active in the
published examples, with scores within 0.007. TF-IDF, tag and citation-pair
numbers match September's. Three memories were edited since the fixture was
pinned; they were kept with their new text. SPARSEUP and gte-small were not
re-run, so their rows have no paired interval. The on/off arm's C grid was
extended to 0.1 after its best value sat at the grid's lower edge.

Cost: 23 minutes of CPU encoding, about 50 minutes of classifier fits, no API spend.
Run: `uce_encode.py`, `uce_probe.py`.
