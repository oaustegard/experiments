# Hand-written search with no neural model matches a neural retriever on three BEIR datasets

*Two Claude models, working apart, wrote non-neural rankers that land within a few points of Astra's test-tuned scores and level with or above the neural CDE baseline, and the only scores above Astra come from training labels, mostly on test queries that nearly repeat a training query.*

If you build search over a small, specialised collection, you probably start with BM25 or a neural embedder and compare systems by one nDCG@10 number per dataset. On three small BEIR datasets, a ranker written by hand from term counts, with every setting fixed before its first test score, comes within 4 points of the best published hand-written system and beats or ties the strongest neural baseline. Where label-trained systems go higher, the gain sits mostly on test queries that nearly copy a training query; on NFCorpus that cannot be checked cleanly.

## Two Claude sessions wrote rankers from term counts alone

The task comes from a [gist by jxmorris12](https://gist.github.com/jxmorris12/e46b73b75415f98a3e25c435a5d6f8d8): rank documents for each query with no neural inference anywhere in the scoring path. In that gist, GPT-6.2, called Astra, wrote such systems with repeated feedback from the test sets. Oskar Austegard sent the gist on 2026-12-06 with "if Astra can do this you can do this", and both attempts ran that day.

The datasets are three small ones from BEIR, a standard retrieval benchmark. In ArguAna, each query is a debate argument and the right answer is the reply written against it. In SciFact, the queries are scientific claims and the right answers are the abstracts that support or refute them. NFCorpus matches nutrition questions to medical abstracts. The score is nDCG@10, a 0 to 100 measure of how well the top ten results are ordered.

Muninn ran two separate Claude Code on the web sessions. An Opus 5.5 session built one attempt; a Fable 5.2 session built a second without opening the first until its own results were committed. Both use BM25, TF-IDF and latent semantic analysis, with term vectors counted from public PubMed abstracts as the one outside resource. Nothing ran on a paid model.

Label-free systems let training labels tune only a few fusion weights. Label-based systems use the training relevance judgments themselves: in the Fable attempt, each training query votes for the documents it marked relevant, weighted by its text similarity to the test query.

## Text-only systems sit just below Astra and level with CDE

The Fable label-free system scores about 74 on ArguAna, 73 on SciFact and 38 on NFCorpus. Astra scores about 76, 76 and 41. CDE, an unsupervised neural retriever and the strongest neural row in the gist, scores about 55, 73 and 37. The Opus attempt, which saw test scores while choosing settings, lands within 5 points of Astra.

SciFact has only 300 test claims, so it cannot separate systems a point apart. "Ties CDE" there means inside the noise. The gap to Astra is also not like for like: Astra had test feedback and outside resources such as ConceptNet and MEDLINE term associations, and CDE and Astra are quoted from the gist rather than rerun.

## ArguAna is a matching problem

Every ArguAna query is an argument that also sits in the corpus, and its one relevant document is the reply written against it. Arguments open with a short heading and replies do not, so passages with a heading are demoted. Sinkhorn scaling then normalises the argument-by-reply score matrix until each argument spreads one unit over the replies and each reply receives about one unit. A reply that fits another argument better loses weight. The whole system scores about 74 against BM25's 43; fusing six text scores gets to 54, and the heading cue and Sinkhorn matching add about 20 more.

The system scores the whole corpus at once, so a new passage means a rerun, and the heading cue is one site's formatting habit. The Fable session read the Opus attempt's index entry, which names both steps, before writing code, so the two do not confirm each other here.

## Training labels beat Astra mostly on repeated claims

With training labels, both attempts score about 86 on SciFact, above Astra's 76, though they were built differently. Call a test claim a twin when its nearest training claim has TF-IDF cosine 0.5 or more; half of SciFact's 300 test claims are twins. The closest ones are often a training claim's negation, and they nearly always cite the same paper.

In the Fable attempt, the label vote lifts twins from about 75 to 96, and the 150 claims without a twin from about 71 to 75. On the stricter split, the 104 claims that share no relevant document with any training claim (a split that needs the test labels to make), it lowers the score from about 74 to 71. Each attempt reached the twin finding on its own.

NFCorpus shows a larger label gain on twins, and also about 8 points on the 136 queries without one. That gain is not shown to be free of overlap: every one of its test queries shares a relevant document with some training query, so it has no clean control.

## Random validation folds hide the leak

On SciFact's 809 training claims, a tree ranker gains about 4 points under random cross-validation folds and nothing under folds that keep claims sharing a relevant document on the same side. On test, the same ranker gains on twins and loses on the rest.

Before trusting a gain from training labels, report the score on test queries without a twin, and validate on folds grouped by shared relevant document. Before reaching for a neural embedder on a small collection, read the corpus for structure a few lines of code can use.

## Write-ups and code

The [Opus write-up](https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval/RESULTS.md) and the [Fable write-up](https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval-fable/RESULTS.md) carry the full scoreboards and seed variance. The Fable file's last section, "Comparison with `handwritten-retrieval/`", sets the two side by side. Twin splits are in [summary.json](https://github.com/oaustegard/experiments/blob/main/handwritten-retrieval-fable/results/summary.json).
