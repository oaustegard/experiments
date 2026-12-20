# skimmer-vs-provence — plan

Status 2026-12-20: run on 500 questions; see RESULTS.md. The predictions below were written before the run.

## Question

`tool-output-skimmer` is a 17M-parameter encoder (Ettin-17m) trained to score which lines of a coding agent's tool
output the agent needs. Is that a general query-conditioned pruner, or only a tool-output one? The test: run it,
unchanged, on a standard sentence-pruning task for question answering, against Provence (Naver, ICLR 2025,
`naver/provence-reranker-debertav3-v1`), a 430M-parameter DeBERTa-v3 reranker trained to prune retrieved
passages sentence by sentence.

## Benchmark

HotpotQA distractor, validation split (7,405 questions): each question comes with 10 Wikipedia paragraphs, two of
which hold the answer, and gold labels for the supporting-fact sentences. 500 questions sampled with seed 0.
Each paragraph is scored separately with the question, as a retriever would hand passages to a pruner; the title is
given to both models but not scored.

Gold labels instead of a downstream reader: it isolates the pruner, costs nothing per call, and HotpotQA's
supporting facts are human-annotated. A downstream reader test is a possible second round.

## Arms

- **Provence**, loaded with stock `transformers` classes (`DebertaV2Model`, `ContextPooler`, two linear heads) from
  its safetensors; none of the repository's own code runs. Sentence score: mean token keep-probability. Its own
  decision rule (share of tokens over the threshold, over the threshold) at 0.1 (its default) and 0.5.
- **Skimmer**, the shipped int8 ONNX model, query = the question, lines = title then sentences. Sentence score:
  mean token logit (its training scale).
- **BM25** over the question's sentences (bm25s), each sentence prefixed with its paragraph title.
- **Random**, for the floor.

## Metrics

1. Sentence-level ROC AUC per question over all its sentences (titles excluded), averaged; paired bootstrap CIs.
2. Supporting-fact recall and the share of questions with every supporting fact kept, at fixed keep fractions
   (20%, 33% of sentences).
3. At Provence's own operating points: compression (share of sentence characters dropped) and supporting-fact
   recall; the other arms at the same per-question character budget.
4. CPU time per paragraph (4 cores).

Parity check first: the loader must reproduce the model card's example (rerank score 3.022725 and the pruned
sentence).

## Predictions (written before any run)

- Provence AUC 0.88; BM25 0.72; skimmer 0.66; random 0.50.
- The skimmer beats BM25: no. It was 0.809 in its own domain but untrained on prose questions.
- At Provence's default threshold, Provence keeps about 30% of sentence characters with supporting-fact recall
  about 0.85.

Decision rule: the technique counts as general if the skimmer lands within 0.05 AUC of Provence, or at least 0.03
above BM25, without retraining. Below BM25 means the skimmer learned tool output, not relevance.

## Round 2: retrain on mixed-domain data (written before the runs)

Oskar, after round 1: retrain the skimmer on mixed-domain data and rerun.

**Arms** (same trainer, recipe and tool-output data as the shipped skimmer: Ettin-17m, 512-token windows, batch 8,
Helium labels on 1,099 OpenHands outputs, the same 200 early-stopping outputs held out; `run/train_mixed.sh`):
- `mix_squad`: plus 3,000 SQuAD v1.1 train paragraphs (1,500 questions, each with its own paragraph labelled at the
  answer sentence and one other paragraph of the same article as an all-negative), 2,000 steps. It never sees
  multi-hop questions, so HotpotQA and 2WikiMultihopQA are both out of domain for it.
- `mix_squad_hotpot`: plus 2,997 HotpotQA distractor train paragraphs (750 questions, each with its 2 gold and 2
  distractor paragraphs), 3,000 steps. HotpotQA is then in domain, 2WikiMultihopQA still held out.
Steps keep tool-output exposure close to the shipped model's (about 7,900 tool windows against 7,200).

**Tests:** HotpotQA (the same 500 questions as round 1); 2WikiMultihopQA validation (500 questions, seed 0, same
layout; Provence, BM25 and the shipped skimmer also scored); tool-output retention on tool-output-skimmer's 400
held-out OpenHands outputs and 150 Claude Code outputs (`run/eval_tool.py`).

**Predictions:**
- `mix_squad`: HotpotQA 0.78, 2Wiki 0.75; tool test 0.80 (shipped 0.809), Claude Code 0.57 (shipped 0.554).
- `mix_squad_hotpot`: HotpotQA 0.86, 2Wiki 0.80; tool test 0.80.
- 2Wiki: Provence 0.84, BM25 0.82, shipped skimmer 0.56.

**Decision rule:** the technique counts as general if `mix_squad`, which saw no multi-hop data, comes within 0.05
AUC of Provence on both HotpotQA and 2Wiki while its tool-test AUC stays within 0.02 of 0.809. One seed per arm;
seed-to-seed spread on the tool test was about 0.015 in tool-output-skimmer.
