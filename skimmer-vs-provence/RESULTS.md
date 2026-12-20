# skimmer-vs-provence — results

`tool-output-skimmer` is a 17M-parameter encoder trained to score which lines of a coding agent's tool output the
agent needs. Provence (Naver, ICLR 2025) is a 430M-parameter model trained to do the same for passages handed to a
question-answering model: keep the sentences that answer the question, drop the rest. Both are query-conditioned
pruners. The question: is the skimmer's method general, so that it would prune prose given prose labels, or does
it only work on tool output? Round 1 runs it unchanged on HotpotQA, where human annotators marked which sentences of 10
Wikipedia paragraphs are needed to answer each question. Round 2 retrains it with question-answering prose added to
its tool-output data and tests it on HotpotQA and on 2WikiMultihopQA, a multi-hop set neither retrained model saw.

## Answer

Can the tool-output skimmer's recipe (a 17M encoder scoring lines against a query) prune prose for question
answering as well as Provence? Unchanged, no. Retrained with prose, yes on the kind of questions it trained on,
and not yet on a kind it never saw.

Unchanged, it ranks HotpotQA's needed sentences at ROC AUC 0.564 (random 0.502, Provence 0.861, BM25 0.881).
<!-- @evidence[[results/metrics.json#arms.skimmer.auc.0]] -->
Retrained with 3,000 SQuAD and 3,000 HotpotQA paragraphs added to its tool-output data, it reaches 0.906 on
HotpotQA, above Provence (trained on MS MARCO passages, per its paper) by 0.045. <!-- @evidence[[results/metrics_hotpot_round2.json#paired_auc.mix_squad_hotpot_minus_provence.0]] -->
On 2WikiMultihopQA, which it never trained on, it scores 0.776 against Provence's 0.836, still above BM25's 0.738.
<!-- @evidence[[results/metrics_2wiki.json#arms.mix_squad_hotpot.auc.0]] -->
The arm with only SQuAD added, the planned test of generality, falls to 0.673 there.
<!-- @evidence[[results/metrics_2wiki.json#arms.mix_squad.auc.0]] -->
The prose did not cost the original task: tool-output AUC is 0.827 against the shipped model's 0.809.
<!-- @evidence[[results/tool_retention.json#mix_squad_hotpot.helium_test.macro_auc]] -->
The model is 25 times smaller than Provence. One seed per arm; only ranking was measured, no reader model.

## Findings

1. Retrained on tool output plus SQuAD and HotpotQA, the skimmer ranks HotpotQA's needed sentences better than
   Provence and BM25 (Round 2). Its AUC is 0.906; <!-- @evidence[[results/metrics_hotpot_round2.json#arms.mix_squad_hotpot.auc.0]] -->
   it beats Provence on 286 of 500 questions and loses on 173.
   <!-- @evidence[[results/metrics_hotpot_round2.json#paired_auc.mix_squad_hotpot_minus_provence.3]] -->
   HotpotQA was in its training data (other questions from the train split), so this is in-domain.
2. On 2WikiMultihopQA, which neither retrained model saw, the HotpotQA-trained model falls below Provence and
   stays above BM25 (Round 2): 0.776, <!-- @evidence[[results/metrics_2wiki.json#arms.mix_squad_hotpot.auc.0]] -->
   against 0.836 and 0.738.
   Its weakest question types there are inference (0.625) and compositional (0.715), where BM25 and Provence
   both do better on inference. <!-- @evidence[[results/metrics_2wiki.json#by_type.mix_squad_hotpot.inference]] -->
3. Single-hop SQuAD data alone does not carry to multi-hop questions (Round 2). The SQuAD-only arm scores 0.822 on
   HotpotQA <!-- @evidence[[results/metrics_hotpot_round2.json#arms.mix_squad.auc.0]] -->
   and 0.673 on 2Wiki, 0.163 below Provence, so the pre-registered rule for "general" (within 0.05 of Provence
   on both) fails. <!-- @evidence[[results/metrics_2wiki.json#paired_auc.mix_squad_minus_provence.0]] -->
4. Adding prose did not hurt the tool-output task (Round 2). On tool-output-skimmer's 400 held-out outputs the
   retrained `mix_squad` and `mix_squad_hotpot` score 0.817 and 0.827 against 0.809 for the shipped model;
   <!-- @evidence[[results/tool_retention.json#shipped_fp32.helium_test.macro_auc]] -->
   on 150 Claude Code outputs all three sit near 0.54-0.55. The gains on the 400 are within the 0.015 seed-to-seed
   spread tool-output-skimmer measured.
   <!-- @evidence[[results/tool_retention.json#mix_squad_hotpot.cc150.macro_auc]] -->
5. The shipped skimmer, unchanged, ranks needed sentences only a little better than chance (Round 1).
   Its per-question AUC is 0.564 on HotpotQA, against 0.502 for random, <!-- @evidence[[results/metrics.json#arms.skimmer.auc.0]] -->
   and below BM25 on 455 of 500 questions. <!-- @evidence[[results/metrics.json#paired_auc.skimmer_minus_bm25.4]] -->
   On 2Wiki it scores 0.567. <!-- @evidence[[results/metrics_2wiki.json#arms.skimmer.auc.0]] -->
6. Scoring a line by its highest token logit instead of the mean changes little for the retrained models (Round 2):
   0.908 against 0.906 on HotpotQA. <!-- @evidence[[results/metrics_hotpot_round2.json#arms.mix_squad_hotpot_max.auc.0]] -->
7. BM25's lead over Provence in round 1 comes from comparison questions (Round 1). On the 383 bridge questions the
   two tie (Provence 0.876, BM25 0.873); on the 117 comparison questions BM25 leads 0.905 to 0.812.
   <!-- @evidence[[results/metrics.json#by_type.bm25.comparison]] -->
   BM25 saw all 10 paragraphs at once, each sentence prefixed with its title, while the models scored each
   paragraph alone.
8. At its default threshold (0.1) Provence keeps 14.6% of the sentence text, and a third of questions keep every
   supporting fact (Round 1). Its supporting-fact recall there is 0.615.
   <!-- @evidence[[results/metrics.json#/provence_operating_points/0.1/recall]] -->
9. On CPU the shipped skimmer scores a paragraph in 0.009 s and Provence in 0.407 s, each run alone (Round 1).
   <!-- @evidence[[results/timing.json#provence.sec_per_paragraph_median]] -->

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
- **Round 2 training** (`run/build_prose.py`, `run/train_mixed.sh`): tool-output-skimmer's own trainer and recipe
  (Ettin-17m, 512-token windows, batch 8, and its labels on 1,099 OpenHands outputs, where a Gemini model marked
  the lines an agent needed), with labelled prose added.
  SQuAD v1.1 train: 1,500 questions, each with its own paragraph (answer sentence positive) and one other paragraph
  of the same article (all negative). HotpotQA distractor train: 750 questions, each with its 2 gold and 2
  distractor paragraphs, supporting facts positive. `mix_squad` gets the SQuAD part for 2,000 steps,
  `mix_squad_hotpot` both parts for 3,000; early stopping on held-out tool outputs and held-out SQuAD and HotpotQA
  train questions (HotpotQA's validation split, where the test questions come from, is never read in training).
  Round 2 scores every skimmer checkpoint, the shipped one included, in PyTorch at full precision ("fp32" in the
  tables); round 1 used the shipped int8 ONNX file, which is why the shipped model reads 0.564 there and 0.559 here.
  None of the 500 evaluation questions is in either training set. Checkpoints are on R2 at
  `models/skimmer-vs-provence/ckpt/<arm>/best.pt`.
- **2WikiMultihopQA**: validation split, 500 questions with seed 0, the same 10-paragraph layout and per-paragraph
  scoring (`run/prep.py --dataset 2wiki`).
- **Tool-output retention** (`run/eval_tool.py`): macro ROC AUC on tool-output-skimmer's 400 held-out OpenHands
  outputs and its 150 Claude Code outputs, as that experiment measured them.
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

### Round 2: retrained on mixed-domain data (2026-12-20)

Oskar: retrain the skimmer on mixed-domain data and rerun. Plan and predictions in PLAN.md, written before the runs.
Both arms trained on the 4-vCPU container; scoring in PyTorch fp32.

| arm | HotpotQA AUC | 2Wiki AUC | tool test AUC | Claude Code AUC |
|---|---|---|---|---|
| Provence | 0.861 | 0.836 | — | — |
| BM25 | 0.881 | 0.738 | — | — |
| shipped skimmer (fp32) | 0.559 | 0.561 | 0.809 | 0.554 |
| `mix_squad` | 0.822 | 0.673 | 0.817 | 0.538 |
| `mix_squad_hotpot` | 0.906 | 0.776 | 0.827 | 0.542 |
| random | 0.502 | 0.507 | — | — |

Paired against Provence: `mix_squad_hotpot` +0.045 [0.031, 0.060] on HotpotQA and -0.061 [-0.080, -0.041] on
2Wiki; `mix_squad` -0.039 and -0.163. Against BM25, `mix_squad_hotpot` is +0.026 and +0.038.

Predictions against measurements: `mix_squad` HotpotQA 0.78 (0.822), 2Wiki 0.75 (0.673); `mix_squad_hotpot`
HotpotQA 0.86 (0.906), 2Wiki 0.80 (0.776); Provence on 2Wiki 0.84 (0.836); BM25 0.82 (0.738, the one large miss:
2Wiki's comparison and inference questions share fewer words with their evidence); shipped skimmer 0.56 (0.561);
tool test 0.80 (0.817 and 0.827). The decision rule fails on `mix_squad`'s 2Wiki score.

Max pooling (each line scored by its highest token logit), added at Oskar's request after the runs: 0.908 and
0.780 for `mix_squad_hotpot`, 0.814 and 0.664 for `mix_squad`; on tool output `mix_squad_hotpot` scores lower
with max pooling (0.817 against 0.827). It helps only the shipped model on 2Wiki (0.615 against 0.561).

The `mix_squad_hotpot` checkpoint was packed to int8 for the browser (tool-output-skimmer's `run/pack_web.py`,
11.2 MB) and became Page Skimmer's model (oaustegard/browser-extensions). On 100 HotpotQA questions the packed
model's AUC was 0.903 against 0.909 in fp32, a check run at packing time whose output was not saved.
