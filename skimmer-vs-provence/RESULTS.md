# skimmer-vs-provence — results

`tool-output-skimmer` is a 17M-parameter encoder trained to score which lines of a coding agent's tool output the
agent needs. Provence (Naver, ICLR 2025) is a 430M-parameter model trained to do the same for passages handed to a
question-answering model: keep the sentences that answer the question, drop the rest. Both are query-conditioned
pruners. The question: is the skimmer a general pruner whose domain is only its training labels, or does it only
work on tool output? The test runs it unchanged on HotpotQA, where human annotators marked which sentences of 10
Wikipedia paragraphs are needed to answer each question.

## Answer

Does the tool-output skimmer, used unchanged, rank the sentences that answer a question as well as a pruner built
for question answering? No. On 500 HotpotQA questions, how often a pruner ranks a needed sentence above an
unneeded one (ROC AUC, 0.5 = chance) is 0.564 for the skimmer, <!-- @evidence[[results/metrics.json#arms.skimmer.auc.0]] -->
0.502 for random order, <!-- @evidence[[results/metrics.json#arms.random.auc.0]] -->
0.861 for Provence, <!-- @evidence[[results/metrics.json#arms.provence.auc.0]] -->
and 0.881 for keyword matching (BM25). <!-- @evidence[[results/metrics.json#arms.bm25.auc.0]] -->
The skimmer is above chance but far below both. Why is not established: its training data (tool output), its
query format (trained on an agent's message plus a command) and per-paragraph scoring are all untested causes.
Only ranking against human labels was measured; no question-answering model read the pruned text. The skimmer is
45 times faster per paragraph on CPU (int8 ONNX against Provence in fp32 PyTorch).
<!-- @evidence[[results/timing.json#ratio_provence_over_skimmer]] -->

## Findings

1. The skimmer ranks needed sentences only a little better than chance (Round 1).
   Its per-question AUC is 0.564, against 0.502 for random. <!-- @evidence[[results/metrics.json#arms.skimmer.auc.0]] -->
   It is below BM25 on 455 of 500 questions. <!-- @evidence[[results/metrics.json#paired_auc.skimmer_minus_bm25.4]] -->
   Within the paragraphs that hold a supporting fact it scores 0.549 (Provence 0.796, BM25 0.822), so it fails
   both to pick the paragraph and to pick the sentence inside it (805 paragraphs with both kinds of sentence, recounted from `out/scores_*.json`).
2. Keeping the top third of sentences, the skimmer keeps every supporting fact for few questions (Round 1).
   That share is 14% for the skimmer, <!-- @evidence[[results/metrics.json#arms.skimmer.all_facts_at_33pct]] -->
   against 69% for Provence and 73% for BM25.
3. BM25's small lead over Provence comes from comparison questions (Round 1). On the 383 bridge questions the two
   tie (Provence 0.876, BM25 0.873); on the 117 comparison questions BM25 leads 0.905 to 0.812.
   <!-- @evidence[[results/metrics.json#by_type.bm25.comparison]] -->
   BM25 also saw all 10 paragraphs at once, each sentence prefixed with its title, while the models scored each
   paragraph alone; and Provence's score here is its mean token keep-probability, not its passage rerank score.
4. At its default threshold (0.1) Provence keeps 14.6% of the sentence text and a third of questions keep every
   supporting fact (Round 1). Its supporting-fact recall there is 0.615.
   <!-- @evidence[[results/metrics.json#/provence_operating_points/0.1/recall]] -->
   Given the same character budget per question, BM25 keeps 62% of supporting facts and the skimmer 17%.
5. On CPU the skimmer scores a paragraph in 0.009 s and Provence in 0.407 s, each run alone (Round 1,
   `results/timing.json`). <!-- @evidence[[results/timing.json#provence.sec_per_paragraph_median]] -->

## Method

- **Data.** HotpotQA distractor validation (CC BY-SA 4.0), 500 questions sampled with seed 0 (`run/prep.py`; 383
  bridge, 117 comparison). Each has 10 paragraphs, 40.8 sentences on average, 2.4 of them supporting facts.
- **Scoring.** Each paragraph is scored on its own with the question, as passages reach a pruner from a
  retriever; titles go in as context and are not scored (`run/score.py`).
  - Provence: `naver/provence-reranker-debertav3-v1`, loaded from its weights with stock `transformers` classes
    (`run/provence.py`), none of the repository's own code run. It reproduces the model card's example (rerank
    score 3.022727 against 3.022725, the same sentence kept). Sentence score: mean token keep-probability; its own
    keep rule at thresholds 0.1 and 0.5 for the operating points.
  - Skimmer: the shipped int8 ONNX model from `tool-output-skimmer` (fetch with
    `../tool-output-skimmer/run/fetch_models.sh`), query = the question, lines = title then sentences, score = mean
    token logit.
  - BM25 (`bm25s`, English stopwords) over all of a question's sentences, each prefixed with its title; random.
- **Metrics** (`run/evaluate.py`): per-question ROC AUC (the chance that a supporting-fact sentence outscores a
  sentence that is not one) over all sentences, with
  2,000-resample paired bootstraps; supporting-fact recall and all-facts-kept at the top 20% and 33% of sentences;
  the same at Provence's per-question character budget, other arms filling it in score order.
- **Timing** (`run/timing.py`): 20 questions per model, each run alone at 4 threads on a 4-vCPU container.

## Log

### Round 1: four arms on 500 questions (2026-12-20)

| arm | AUC (95% CI) | recall, top 20% | all facts, top 33% | recall at Provence's 0.1 budget | s per paragraph |
|---|---|---|---|---|---|
| Provence (430M) | 0.861 (0.849-0.874) | 0.735 | 0.686 | 0.615 | 0.407 |
| BM25 | 0.881 (0.870-0.891) | 0.774 | 0.732 | 0.620 | — |
| skimmer (17M) | 0.564 (0.546-0.583) | 0.255 | 0.140 | 0.175 | 0.009 |
| random | 0.502 | 0.207 | 0.086 | 0.149 | — |

By question type, AUC: Provence 0.876 bridge, 0.812 comparison; BM25 0.873 and 0.905; skimmer 0.564 and 0.565.

Predictions written before the run: Provence 0.88 (measured 0.861), BM25 0.72 (0.881, well above), skimmer 0.66
(0.564, below), and Provence keeping about 30% of characters at recall 0.85 at its default (14.6% at 0.62). The
decision rule in PLAN.md (skimmer within 0.05 of Provence or 0.03 above BM25) fails by a wide margin.

Reading the top-ranked sentences for two questions (items 6 and 7 of the sample, taken in order) showed no indexing
bug: for "What color clothing do people of
the Netherlands wear during Oranjegekte…" the skimmer's top four were all from a distractor paragraph about Basque
Christmas dress, while Provence put the gold sentence ("…the wearing of orange clothing…") first at 0.97.
