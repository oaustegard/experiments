# Post brief: opus-fable

## Thesis

Working apart, two Claude models hand-write retrieval with no neural model that comes within 2 to 5 points of Astra's test-tuned scores on three BEIR datasets and beats or ties the neural CDE baseline, and their only scores above Astra's use training labels and rest mostly on test queries that nearly repeat a training query.

## Reader

Engineers and researchers who build search over a small, specialised collection or read retrieval benchmark claims like the gist's. Today they default to BM25 or a neural embedder, and compare systems by one nDCG@10 number per dataset.

## Findings

1. **A non-neural system with every setting fixed before its first test score lands within 4 points of Astra on all three datasets, and beats or ties CDE.** How sure: measured once on the full BEIR test sets (1,406, 300 and 323 queries) by the Fable attempt; the Opus attempt, which saw test scores while choosing settings, lands within 5 points. Evidence: `handwritten-retrieval-fable/RESULTS.md`, Answer and Findings 1; `handwritten-retrieval/RESULTS.md`, Answer.
2. **Training labels lift SciFact to about 86, above Astra, but the gain sits on test claims that nearly repeat a training claim.** 126 of the 300 test claims have a training claim at TF-IDF cosine 0.7 or more, often its negation, and 99% of those cite the same paper. On claims with nothing close in training, the label features add nothing. How sure: both attempts, built differently, score 85.7 and see the same pattern on 300 test claims (+0.3 on the 111 claims with no training claim above cosine 0.3; −3.3 on the 104 that share no relevant document with any training claim). NFCorpus shows a larger label gain on twins too, but has no clean control. Evidence: `handwritten-retrieval/RESULTS.md`, Findings 3; `handwritten-retrieval-fable/RESULTS.md`, Findings 5 and 6.
3. **Random validation folds hide this: a tree ranker on SciFact gains about 4 points under random folds and nothing under folds that keep claims sharing a relevant document together.** On test, the same ranker gains on claims with a twin and loses on the rest. How sure: cross-validation on the 809 training claims, one attempt (Fable); the Opus attempt sees the same memorisation through a document-length feature and a random early-stopping split (74 against 67), though that comparison changes two things at once. Evidence: `handwritten-retrieval-fable/RESULTS.md`, Findings 4; `handwritten-retrieval/RESULTS.md`, Findings 4.
4. **ArguAna is a matching problem, worth about 30 points over BM25.** Every query is an argument that also sits in the corpus, and its one relevant document is the reply written against it. Arguments open with a short heading and replies do not, so passages with a heading are demoted; Sinkhorn scaling then matches arguments to replies one-to-one across the whole corpus, so a reply that fits another argument better loses weight. The result scores about 74, some 19 points above CDE. How sure: measured on 1,406 test queries by both attempts (72 and 74); the Fable system, tuned on training pairs, scores 77 on 451 held-out validation pairs. Evidence: `handwritten-retrieval-fable/RESULTS.md`, Findings 2; `handwritten-retrieval/RESULTS.md`, Findings 1.
5. **About one ArguAna test query in six is scored against a duplicate, not a retrieval error.** 109 reply texts appear twice under different ids, because one debate is filed under two categories. The qrels mark one copy relevant and only the id says which, so a text-only system that finds the reply puts the right copy first half the time. Those 218 queries score about 20 points below the rest (56 against 77). `pytrec_eval` breaks exact score ties by document id, so the Fable ArguAna score is a mean over 10 random tie orders. How sure: measured on 1,406 test queries, one attempt; the Opus attempt lists the duplicates but does not measure their effect. Evidence: `handwritten-retrieval-fable/RESULTS.md`, Findings 3.

## Design

The task is the gist's: rank documents for each query on three BEIR datasets with no neural inference anywhere in the scoring path. ArguAna has 8,674 debate passages and 1,406 test queries. SciFact has 5,183 abstracts, 809 training claims and 300 test claims. NFCorpus has 3,633 abstracts and 2,590 training, 324 dev and 323 test queries. The score is nDCG@10 from `pytrec_eval`, on a 0 to 100 scale.

The systems use term counts, BM25, TF-IDF over words and character n-grams, LSA, Sinkhorn scaling and, in the label-based arms, gradient-boosted trees (LightGBM). The one outside resource is a sample of public PubMed abstracts (0.8 million in the Opus attempt, 1.5 million in the Fable attempt), turned into term vectors by counting and SVD, used for SciFact (both attempts) and NFCorpus (Fable only). ArguAna uses nothing external. No paid model or API runs; the work fits a 4-vCPU cloud machine, and the Fable attempt is one session of about two hours.

Two attempts work apart. An Opus 5.5 session writes `handwritten-retrieval/`; a Fable 5.2 session writes `handwritten-retrieval-fable/` without opening that directory before its own results are on `main`, then compares the two.

Results are reported in two classes. Label-free (text-only) systems let training labels tune only fusion weights and a few scalar settings (at most 19 weights per dataset). Label-based systems put training relevance labels into features or a trained ranker. A twin check splits test queries by the TF-IDF cosine to their nearest training query.

Scoreboard, nDCG@10 on test (ArguAna / SciFact / NFCorpus), reference rows copied from the gist:
- BM25, BEIR paper: 31.5 / 66.5 / 32.5. BM25 in these harnesses: about 42 / 67 to 70 / 32 to 33.
- CDE: 54.9 / 72.8 / 36.5.
- Astra, tuned with test feedback: 76.4 / 75.6 / 41.2.
- Fable, label-free, every setting fixed before test: 74.1 / 72.7 / 37.6.
- Opus, text features: 72.7 / 72.1 (73.1 averaged over ten training seeds, 74.3 with PubMed vectors) / 36.1.
- Label-based: SciFact 85.7 in both attempts; NFCorpus 46.2 (Opus) and 48.7 (Fable).

Protocols differ. The Fable attempt tunes ArguAna on 2,448 argument/reply pairs read from the corpus ids of the original training split, checks on 451 validation pairs, fits SciFact and NFCorpus weights on train (dev decides on NFCorpus), and changes nothing after a system's first test score except the ArguAna tie order. The Opus attempt chooses ArguAna settings on half of the test queries and checks them on 2,970 training-split pairs (75.3); its SciFact and NFCorpus rankers fit on training splits, but test scores are printed beside training scores while the tokenizer and features are chosen.

## Limits

- SciFact's 300 test claims cannot separate systems a point apart. One ranker's single-seed test scores range from 70.6 to 73.2 (standard deviation 0.8), and the PubMed gain's 95% interval runs from −0.2 to 2.5. "Ties CDE on SciFact" (72.7 against 72.8) means inside the noise, not equal.
- Only the Fable numbers are blind to test. The Opus ArguAna settings are chosen on half the test queries, and its SciFact and NFCorpus test scores are visible while features are chosen.
- The gap to Astra is not like for like. Astra's numbers come with repeated aggregate feedback on the test sets and with ConceptNet, MEDLINE term associations and citing passages; test feedback would change these systems' numbers too, by an unmeasured amount.
- CDE and Astra are quoted from the gist, not rerun. BM25 in these harnesses scores about 10 points above the BEIR paper's ArguAna BM25, so harness differences that large exist.
- The ArguAna system is transductive: it matches all passages at once and must rerun for a new passage. It also reads a formatting habit of the source site (a heading followed by a double space); a corpus without that habit loses the cue.
- The heading cue and corpus-wide Sinkhorn are not independent confirmations. The Fable session reads the Opus attempt's one-line index entry, which names both, before writing code. Its other ArguAna views and everything on SciFact and NFCorpus are its own, and each attempt reaches the SciFact twin finding on its own.
- NFCorpus has no twin-free control. All 323 test queries share a relevant document with some training query, and 2,567 of the 2,590 training queries are linked through shared relevant documents, so its label gains and tree rankers cannot be checked the SciFact way.
- By title, about 9% of SciFact and 8% of NFCorpus documents are in the Fable PubMed sample; whether the PubMed gain comes from them is untested.
- Three small datasets only.
- What would overturn the thesis: CDE rerun in this harness scoring well above 55 / 73 / 37, or label features that still gain on SciFact claims sharing no relevant document with training.

## Surprises

- The BEIR paper's ArguAna BM25 (31.5, an Elasticsearch run) understates BM25: plain BM25 at k1 1.2, b 0.75 scores about 42 in both harnesses.
- The two attempts' SciFact label-based scores agree to 0.01 (85.68 and 85.67), though they are built differently.
- The largest group of ArguAna misses is a reply arguing the query's own side: in 269 of the 614 queries where the top result is wrong, it is a reply from the same debate written against the other side, so it agrees with the query instead of rebutting it. A trained reranker does not fix these (+0.7).

## Ruled out

- PubMed term vectors add about 1 point on SciFact (95% interval −0.2 to 2.5, ten seeds) and 0.8 on NFCorpus, though their nearest neighbours look right by eye (statin: atorvastatin, simvastatin, ezetimibe). On SciFact the gain is all on claims with a training twin (71.1 against 71.3 on the 148 without one).
- A LambdaMART reranker on top of ArguAna matching, trained on 2,511 training pairs, adds 0.7 (interval 0.1 to 1.3).
- A logistic argument-or-reply classifier is right 96.6% of the time on validation passages, against 96.3% for the heading rule alone.
- A shared-neighbour "same debate" view and a consensus of per-view matchings lower ArguAna validation (76.5 and 76.7 against 77.2); term rarity measured within the query's nearest passages also scores below the plain system.
- Pseudo-relevance feedback on NFCorpus, tuned on one half of dev, changes the other half by −0.1 and −0.4.

## Use it

Before trusting a gain from a dataset's training labels, find each test query's nearest training query by TF-IDF cosine, report the score on queries without a close twin, and validate on folds that keep queries sharing a relevant document together. Before reaching for a neural embedder on a small collection, read the corpus for structure a few lines of code can use, as ArguAna's one-reply-per-argument layout is worth about 30 points.

## Terms

BEIR: a standard benchmark of retrieval datasets; ArguAna, SciFact and NFCorpus are three of its small ones.
ArguAna: debate passages; each query is an argument and the right answer is the reply written against it.
SciFact: scientific claims; the right answers are the abstracts that support or refute each claim.
NFCorpus: nutrition questions (titles of NutritionFacts.org pages) matched against medical abstracts.
nDCG@10: a 0 to 100 score for how well the top 10 results are ordered, giving more credit to relevant documents placed higher.
qrels: the dataset's relevance judgments, which documents count as right for each query.
BM25: the standard keyword-matching ranking formula, the usual baseline.
TF-IDF: a word-weighting scheme that rewards words frequent in a document and rare in the collection; cosine between TF-IDF vectors measures text overlap.
LSA: latent semantic analysis, a truncated SVD of the word-by-document matrix that groups words used together.
Sinkhorn scaling: repeatedly normalising the rows and columns of the argument-by-reply score matrix until each argument spreads one unit over the replies and each reply receives about one unit.
transductive: scores the whole fixed corpus at once rather than one new query at a time.
CDE: Contextual Document Embeddings, an unsupervised neural retriever and the strongest neural baseline in the gist's table.
Astra: GPT-6.2, the model in the gist that wrote the original non-neural systems with feedback from the test sets.
label-free: no relevance label enters any feature or trained ranker; training labels only tune fusion weights and a few settings.
label-based (label transfer, label vote): features built from training labels, so a test query borrows the documents judged relevant for similar training queries.
twin: a test query whose nearest training query has TF-IDF cosine of 0.5 or more.
LambdaMART: a learning-to-rank method built on gradient-boosted decision trees (here, LightGBM).
document-grouped folds: cross-validation folds in which queries that share a relevant document always land on the same side.
PubMed term vectors: word vectors built by counting which terms appear together, and with which MeSH headings, across a sample of PubMed abstracts, then compressing with SVD; no neural model.
MeSH: Medical Subject Headings, the controlled vocabulary used to tag PubMed abstracts.

## Links

- https://gist.github.com/jxmorris12/e46b73b75415f98a3e25c435a5d6f8d8 : jxmorris12's gist with Astra's systems and the BM25, CDE and Astra table.
- https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval/RESULTS.md : the Opus 5.5 attempt's write-up (Answer, Findings, Method).
- https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval-fable/RESULTS.md : the Fable 5.2 attempt's write-up; its last section, "Comparison with `handwritten-retrieval/`", sets the two attempts side by side.
- https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval/results/sibling_check.json : per-bucket SciFact and NFCorpus scores by nearest-training-query cosine (Opus).
- https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval-fable/results/summary.json : the Fable headline numbers, gaps to CDE and Astra, and label gains by twin split.
- https://github.com/oaustegard/experiments/tree/main/handwritten-retrieval and https://github.com/oaustegard/experiments/tree/main/handwritten-retrieval-fable : code for each attempt.
- Figures: none exist. The ArguAna step table and the SciFact twin-split table in the Fable RESULTS.md are the data for one.

## Credits

- jxmorris12 publishes the gist; GPT-6.2 "Astra" writes the systems it reports.
- Oskar Austegard sends the gist with "if Astra can do this you can do this", asks for a second, Fable run on the same task, and asks the Opus attempt to try MEDLINE term associations for SciFact.
- Muninn, Oskar's Claude-based agent, does the work in Claude Code on the web (CCotw) as two separate sessions: Opus 5.5 builds and writes up `handwritten-retrieval/`; Fable 5.2 builds and writes up `handwritten-retrieval-fable/`, including the side-by-side comparison.

## Answers

**Which twin threshold is the post's definition, and which count goes with it?**
The definition is cosine 0.5 or more to the nearest training query. At 0.5, SciFact splits 150 twin / 150 no twin in the Fable attempt and 152 / 148 in the Opus attempt (the 148 in Ruled out). The 126 claims at 0.7 or more are the closest-twin bucket, and the 111 claims with nothing above 0.3 are the farthest bucket; both come from the Opus sibling check. The strictest control is the 104 claims that share no relevant document with any training claim (Fable; it needs the test qrels).

**When did each attempt run, and when did Oskar send the gist?**
The Opus attempt's harness and baselines are dated 2026-12-06. The Fable attempt's date and the date Oskar sent the gist are unknown.

**Is there a figure?**
No figure exists. If one is made, the Fable SciFact twin-split table is the data (nDCG@10, all / twin / no twin / shares no relevant document): label-free fusion 72.73 / 74.89 / 70.57 / 74.43; with the label vote 85.67 / 96.15 / 75.18 / 71.18.

**Section anchors for the destination links?**
The RESULTS.md files use the H2 headings Answer, Findings, Method and Log, so GitHub gives them `#answer`, `#findings`, `#method`. Numbered findings have no anchors of their own. The anchor of the Fable "Comparison with `handwritten-retrieval/`" heading is unknown; link the file and name the section.

**What does label vote / label transfer compute, in one sentence?**
Label vote (Fable): the label-free score plus a vote from each training query for the documents it marked relevant, weighted by its text similarity to the test query (NFCorpus adds a second vote through training queries that marked one of the top 10 label-free documents relevant). Label transfer (Opus): each document is expanded with the text of training queries judged relevant to it, and BM25 against that expansion, a nearest-training-query vote and a citation-count prior become ranker features. In both, no training query sees its own labels.

**What is the label-based SciFact score on the 104 claims sharing no relevant document, in absolute terms?**
71.18 with the label vote, against 74.43 for the label-free system on the same claims.

**Does the ArguAna duplicate finding affect Astra's and CDE's published scores the same way?**
Unknown. The write-ups measure it only on the Fable system: any text-only ranker that finds the reply puts the id-marked copy first half the time, but Astra's and CDE's per-query scores are not examined.

Addendum from the session (dates the write-ups omit): Oskar sends the gist on 2026-12-06, and both the Opus 5.5 and the Fable 5.2 attempts run that day (oaustegard/experiments README index rows for handwritten-retrieval/ and handwritten-retrieval-fable/, both dated 2026-12-06).
