# wsp-fact-table: an LLM-written fact table against remax_kb

Ok & Lee ([arXiv 2611.22055](https://arxiv.org/abs/2611.22055)) asked three frontier LLMs to write
a model for ARC (AI2 Reasoning Challenge) science questions with no training. All three wrote a
text file of facts plus a fixed scoring program that looks answers up in it. Claude Opus 5.5's best
such model answers 54.4% of the 3,530 four-option ARC test questions. The paper's only retrieval
comparison is BM25 over the same text, which answers 48.6%.

This experiment asks three things. Does the model still lead when the retriever over its text is
dense or hybrid instead of BM25? Does a small language model reading the retrieved facts do better?
Does compiling a fact file still pay when the knowledge comes from a supplied corpus instead of the
writer's memory? Issue [#117](https://github.com/oaustegard/experiments/issues/117). The plan and
my predictions are in [`PLAN.md`](PLAN.md), committed before any arm was scored. Run on 2026-11-30
by Muninn (Oskar Austegard's Claude-based assistant) in a Claude Code cloud session, at Oskar's
request.

Terms used throughout:

- **Table** is the paper's model: the text file together with its lookup program. **Text** is the
  file alone, which is what the retrievers index.
- **Fused** is this experiment's combination of the dense leg and the lexical leg of
  [remax_kb](https://github.com/oaustegard/remax_kb), with scores that can be compared across
  queries (`kb_fused` in the tables; remax_kb's own fusion is reported separately). A retriever
  with both legs is a hybrid. An option is scored by its single best-matching line. **Float cosine** is cosine similarity on the
  embedder's raw vectors with nothing else.
- **Jina** (jina-embeddings-v5-text-nano, an 847 MB pretrained encoder and remax_kb's default) is
  the primary embedder. **leaf-mt** (23M parameters) is the secondary one.
- The paper released the text for eight tables and the built model for four of them. Those four
  can be **paired** with a retriever question by question. The best of them (54.4%) is the
  **headline** table.
- Differences are in percentage points with a 95% interval. "Table minus retriever" is negative
  when the retriever is ahead. Following the plan, an interval that includes zero is read as a tie.
  Differences are computed per question, so they can be 0.1 away from the difference of two rounded
  accuracies.
- Every number in Answer and Findings is read from `results/summary.json`, which also holds the
  intervals that the tables under Log leave out. In arm 3 the label `table` means a compiled fact
  file, which has no lookup program.

## Answer

With Jina, the table trails or ties every retriever tried over its own text.

The fused retriever scores 55.5% on the headline text against the table's 54.4%: table minus retriever is −1.1 [−2.9, +0.7], a tie. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.kb_fused]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.P1_table_minus_kb_fused.diff]] -->
It is ahead by 2.7 to 3.5 points on the other three paired tables, and float cosine scores 59.3% on the headline text.
With leaf-mt both are ties, and the headline table leads remax_kb's own rank fusion by 2.6.
The retrievers use a pretrained encoder; the table uses no pretrained weights.

On ARC the two Qwen readers gain a few points from the text's facts: Qwen3-0.6B goes from 75.4% to 79.3%, and is above the table with no facts. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.accuracy.facts_opt]] -->

On invented events, Qwen3-0.6B scores 32.8% with no facts and 94.8% from a fact file Opus compiled from the documents. <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_0_6B_Base.accuracy.table]] -->
It scores the same from the documents' sentences (0.0, [−1.2, +1.2]), and the file is 4.8 times smaller.
Qwen3.5-0.8B scores 1.5 lower from the file than from 500-character chunks.

Another writer's table, or a corpus where a detail appears in one document only, could change
this; neither was tested.

## Findings

1. **Fused retrieval ties the headline table and is ahead of the other three (Jina).** Table minus fused: −1.1 [−2.9, +0.7] on the headline table, and −2.7 [−4.5, −0.9], −3.5 [−5.4, −1.6] and −3.1 [−5.0, −1.2] on the others. <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.designed_g5_r1.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.designed_g1_r0.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g1_r0.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g5_r0.paired.P1_table_minus_kb_fused.diff]] --> This was the pre-registered primary comparison (`results/arm1_jina-onnx.json`).
2. **Float cosine is ahead of all four paired tables (Jina).** Table minus float cosine is −4.8 [−6.7, −3.0] on the headline table and between −5.8 and −6.9 on the other three. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.table_minus_dense_fp32.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g5_r0.paired.table_minus_dense_fp32.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g1_r0.paired.table_minus_dense_fp32.diff]] --> Across all eight texts it scores 56.5% to 59.3%. <!-- @evidence[[results/summary.json#arm1_jina_onnx.dense_fp32_min]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.dense_fp32_max]] --> (`results/arm1_jina-onnx.json`)
3. **With the 23M-parameter embedder, fused retrieval and float cosine both tie the tables.** leaf-mt, table minus fused: +1.1 [−0.7, +3.0] on the headline table and −0.4, −1.8 and −0.3 on the others, with all 4 intervals including zero. <!-- @evidence[[results/summary.json#arm1_leaf_mt.headline.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_leaf_mt.P1_null_runs]] --> Float cosine with leaf-mt is also a tie on all four, at 54.6% on the headline text. <!-- @evidence[[results/summary.json#arm1_leaf_mt.headline.accuracy.dense_fp32]] --> The interval on the headline table still allows a table lead of up to 3.0 points (`results/arm1_leaf-mt.json`).
4. **remax_kb's own rank fusion, used to pick the line, ties the table with Jina and trails the headline table with leaf-mt.** `kb_fused` replaces remax_kb's fusion with one whose scores can be compared across queries. Letting remax_kb's reciprocal-rank fusion choose each option's line gives table minus retriever of +0.3 [−1.6, +2.2] on the headline table with Jina (ties on all four) and +2.6 [+0.8, +4.5] with leaf-mt. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.table_minus_kb_rrf_pick.diff]] --> <!-- @evidence[[results/summary.json#arm1_leaf_mt.headline.paired.table_minus_kb_rrf_pick.diff]] --> (`results/arm1_jina-onnx.json`, `results/arm1_leaf-mt.json`)
5. **The paper repo's stored numbers reproduce.** All 4 released models rebuild to the accuracy in their `result.json`, and the repo's BM25 solver matches `bm25/results.json` on 42 of 42 texts. <!-- @evidence[[results/summary.json#gate.table_models_exact]] --> <!-- @evidence[[results/summary.json#gate.bm25_files_exact]] --> Per question, the headline table leads that BM25 by 5.9 [4.2, 7.6]; the paper's Table 6 gives 5.7 for the mean of both generation-5 replicates (54.1 against 48.4). <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.P3_table_minus_repo_bm25.diff]] --> (`results/gate/`)
6. **Two parts of remax_kb score lower on their own on this task.** On the headline text with Jina, the 1-bit codes score 3.4 points below float vectors [2.0, 4.8]. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.dense_fp32_minus_kb_dense.diff]] --> The lexical leg alone scores 41.5% against 48.6% for the paper repo's BM25 (−7.0, [−8.6, −5.4]). <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.kb_bm25]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.kb_bm25_minus_repo_bm25.diff]] --> The two BM25s differ in stemming, in stopword removal and in a rule that a line must share a word with both the question and the option; which of these accounts for the gap was not tested (`results/arm1_jina-onnx.json`).
7. **On ARC, the two Qwen readers gain 2.1 and 3.9 points from retrieved facts.** With each option's two best lines in the prompt, Qwen3-0.6B gains 3.9 [2.5, 5.2] and Qwen3.5-0.8B gains 2.1 [0.7, 3.4], from 80.9% to 83.0%. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.paired.facts_opt_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.paired.facts_opt_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.accuracy.closed]] --> Eight random lines of the text move Qwen3-0.6B by +0.9 [−0.2, +2.0] and Qwen3.5-0.8B by −4.1 [−5.3, −2.9]. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.paired.random_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.paired.random_minus_closed.diff]] --> SmolLM2-360M scores 26.2% to 26.5% in every condition, including with no facts, so it may be failing the answer format and not the reading. <!-- @evidence[[results/summary.json#arm2.SmolLM2_360M.accuracy.closed]] --> <!-- @evidence[[results/summary.json#arm2.SmolLM2_360M.accuracy.facts_opt]] --> (`results/arm2.json`)
8. **Haiku 5.5 shows no gain from the facts.** On 500 questions it scores 95.4% with no facts and 93.6% with them: −1.8 [−4.4, +0.8]. <!-- @evidence[[results/summary.json#haiku.facts_opt_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#haiku.facts_opt_minus_closed.lo]] --> (`results/haiku.json`)
9. **On invented events the compiled file ties the documents' sentences for both Qwen readers and trails chunks for one.** FictionalQA, 1,500 questions. Qwen3-0.6B: 94.8% from the compiled file and 94.8% from sentences. Qwen3.5-0.8B: 95.1% and 95.8%, a difference of −0.7 [−1.9, +0.5]. <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_0_6B_Base.accuracy.raw_sent]] --> <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_5_0_8B_Base.accuracy.table]] --> <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_5_0_8B_Base.paired.table_minus_raw_sent.diff]] --> Against 500-character chunks of the documents, compiled file minus chunks is −1.5 [−2.6, −0.4] for Qwen3.5-0.8B, a loss by the tie rule, and −0.4 [−1.7, +0.9] for Qwen3-0.6B. <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_5_0_8B_Base.paired.table_minus_raw_chunk.diff]] --> The compiled file is 1,805 lines against 9,400 sentences. <!-- @evidence[[results/summary.json#arm3_corpus.table.lines]] --> <!-- @evidence[[results/summary.json#arm3_corpus.raw_sent.lines]] --> (`results/arm3_reader.json`, `results/arm3_corpus.json`)
10. **For retrieval alone, the compiled file helps with leaf-mt and ties with Jina.** Compiled file minus sentences under the fused retriever: +0.9 [−0.8, +2.6] with Jina and +7.7 [+5.6, +9.7] with leaf-mt; +0.1 [−1.8, +2.1] under stemmed BM25. <!-- @evidence[[results/summary.json#arm3_jina_onnx.paired.table_minus_raw_sent__kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm3_leaf_mt.paired.table_minus_raw_sent__kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm3_jina_onnx.paired.table_minus_raw_sent__stem_bm25.diff]] --> Against 500-character chunks the compiled file leads by 4.1 [2.1, 5.9] with Jina, so the tie is with a sentence-level index and not with remax_kb's default chunking. This rests on two embedders and one dataset. <!-- @evidence[[results/summary.json#arm3_jina_onnx.paired.table_minus_raw_chunk__kb_fused.diff]] --> (`results/arm3_jina-onnx.json`, `results/arm3_leaf-mt.json`).
11. **Post hoc: adding the table's scores to float cosine gains nothing with Jina and 3.1 points with leaf-mt.** On the headline table, 532 questions are answered correctly by the table and not by the fused retriever, and 572 the other way round (Jina). <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.overlap_kb_fused.table_only]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.overlap_kb_fused.retriever_only]] --> Summing the table's option scores and the float-cosine scores changes accuracy by 0.0 [−1.3, +1.4] against cosine alone with Jina, and by +3.1 [+1.7, +4.5] with leaf-mt. <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.table_plus_dense_minus_dense.diff]] --> <!-- @evidence[[results/summary.json#arm1_leaf_mt.posthoc_headline.table_plus_dense_minus_dense.diff]] --> Not pre-registered (`results/explore_jina-onnx.json`, `results/explore_leaf-mt.json`).

## Method

**Material.** The paper's repo (`effl-lab/Weight-Space-Programming`, commit `c3324efa`) releases, for
Claude Opus 5.5, the text of 42 written models. Eight of them are tables: two replicates (r0, r1)
each of the LLM-designed model at generations 1 and 5, and of the paper's own associative-memory
variant at generations 1 and 5. A generation is one round of the LLM revising its model. The other
34 texts belong to hand-written Transformers and edited released architectures and are used here
only in the BM25 gate. Each table text is 4,850 to 16,406 lines: facts, plus word lists and rule
files that the lookup program reads. For four of the eight tables the built model is released too.

**What is and is not compared.** The table uses no pretrained weights: its lookup matches words and
applies rules the LLM wrote. The dense retrievers embed the same lines with a pretrained encoder.
Arm 1 therefore answers whether the lookup does more than a dense index of the same text, which is
the issue's question. It does not test the paper's claim that a model can be written without
training.

**Gates.** The four released models were rebuilt with the paper's own `build.py` and `arch.py` and
scored with the repo's word-id encoder and accuracy rule, and the repo's `bm25/bm25.py` was rerun
over all 42 texts. Both had to match the repo's stored numbers before any arm ran. This code is not
ours, so it ran in `scripts/jail.sh` (no network, unprivileged user). The gates also save each
system's four option scores for every question.

**Arm 1: the same text under different retrievers.** Each of the eight texts is indexed with
remax_kb (commit `1f93767`) at the defaults of its index writer, one chunk per non-blank line: 1-bit
SimHash codes (256 dimensions, 8 stacked sign-bit projections) and a `bm25s` lexical leg. Options
are scored the way the repo's BM25 baseline scores them: the query is the question plus one option,
the option takes the score of its single best line, and the highest-scoring option is the answer. A
question whose four options all score the same counts as a quarter right.

| name | option score |
|---|---|
| `repo_bm25` | the paper repo's stemmed BM25 |
| `kb_bm25` | best line under remax_kb's lexical leg |
| `kb_dense` | best line under remax_kb's 1-bit dense leg |
| `dense_fp32` | best line by float cosine, same embedder, no codes |
| `kb_fused` | primary. Candidates are each leg's top 64 lines; the best line under `0.5*z(dense) + 0.5*z(bm25)` |
| `kb_fused_tuned` | `kb_fused` with the dense weight chosen on the ARC validation split |
| `kb_rrf_pick` | remax_kb's own reciprocal-rank fusion picks the line; the option's score is that line's `kb_fused` score |
| `fp32_fused` | `kb_fused` with float vectors in place of the 1-bit codes |

For each leg, `z` subtracts the mean and divides by the standard deviation of that leg's best score
per query, both measured on the 862 validation questions. remax_kb's own fused scores could not
serve as option scores: reciprocal-rank fusion and its min-max weighted fusion are normalized
inside one query, so the top line of every query scores about the same and four options cannot be
ranked against each other. `kb_fused` keeps remax_kb's two legs and its candidate pool and changes
only that normalization. A parity check ran on every index before scoring: on 50 queries the batched
leg scores equal `KB._dense_search` and `KB._bm25_search`, and the rank-fusion pick equals
`KB.search`.

The pre-registered comparisons were, per paired table: table minus `kb_fused` (primary), `kb_fused`
minus `repo_bm25`, and table minus `repo_bm25`. The readings were fixed in advance: the table wins
if the interval of table minus `kb_fused` is entirely above zero, the retriever wins if it is
entirely below, and otherwise it is a tie. Everything else is secondary.

**Arm 2: the text read by a small model.** Three base checkpoints on a Kaggle T4:
`Qwen/Qwen3-0.6B-Base`, `Qwen/Qwen3.5-0.8B-Base` and `HuggingFaceTB/SmolLM2-360M`, at the revisions
current on 2026-11-30. They are scored as the paper scores base models: the plain prompt
`Question: ... A. ... B. ... C. ... D. ... Answer:`, no examples, the next-token logit of each
letter. Facts come from the headline text, retrieved with Jina, and go before the question, one per
line. Conditions:

| name | facts in the prompt |
|---|---|
| `closed` | none |
| `facts_opt` | primary. Each option's two best lines under `kb_fused`, deduplicated: 4.4 lines on average |
| `facts_bm25` | the same under `kb_bm25` |
| `facts_q` | the 8 best lines under `kb_fused` for the question alone |
| `random` | 8 lines drawn at random from the text |

The paper reports these three models with no facts at 75.4%, 80.8% and 26.2%; matching those within
5 points was the arm's gate. The arm tests one retriever feeding the reader; `dense_fp32`, which
scores higher in arm 1, was not tried as the source of facts.

Haiku 5.5 ran `closed` and `facts_opt` on 500 test questions drawn with seed 0, through `claude -p`
with tools off, 25 questions per call, answers returned as a JSON array. In `facts_opt` each
question carries its own facts, and the other 24 questions' facts are in the same prompt.

**Arm 3: knowledge the writer cannot bring.** FictionalQA (`jwkirchenbauer/fictionalqa`, MIT,
revision `131cb74f`): 100 invented events, 15 documents each in five styles, and five four-option
questions per document. Twenty events were sampled with seed 0: 300 documents and 1,500 questions.
Claude Opus 5.5 compiled one fact file per event from that event's documents alone, with no
questions shown and an instruction to use nothing but the documents (prompt in `arm3_prep.py`).
Three representations of the 300 documents were each given their own remax_kb index: their
sentences (`raw_sent`), remax_kb's default 500-character chunks (`raw_chunk`), and the compiled
files (`table`). Scorers: arm 1's best-line solver; a stemmed BM25 that reimplements the paper
repo's solver and gives identical predictions on all 3,530 ARC questions; and arm 2's readers with
each option's two best lines under `kb_fused`. The pre-registered comparison was compiled file
minus sentences under `kb_fused`.

A provenance check counts the compiled lines whose numbers and capitalized names all occur in that
event's documents. It tests that the tokens occur, not that the statement is true, and it does not
measure what the writer left out. The dataset has been public since 2025, so a model may have seen
it; the dataset's own attempts with no document average 42.0%, and chance is 25%.

**Statistics.** Every comparison is a paired bootstrap over questions: 10,000 resamples, seed 0,
95% percentile interval. The intervals cover question sampling only. Each table is one LLM run, so
run-to-run variation of the writer is not covered, and no correction is made for the number of
intervals reported.

**Departures from the plan.** Arm 3 has no validation split, so its `z` constants come from the
scored queries themselves (no labels are involved); the plan did not say this. Prompt facts are
deduplicated by text, since the released texts repeat some lines; this changed after the
200-question smoke run and before the full run. Qwen3.5-0.8B ran out of GPU memory on two arm 3
conditions at batch 16 and was rerun for those two at batch 4.

## Log

### Gates (2026-11-30)

The four models rebuilt to 50.80%, 54.43%, 49.59% and 52.37%, each equal to the stored
`result.json`. The repo's BM25 matched `bm25/results.json` on all 42 texts, stemmed and unstemmed.
The repo's own scorer needs bubblewrap, which is not installed here, so `gate_table.py` runs the
same build and forward pass in-process inside the jail.

### Arm 1 (2026-11-30)

ARC test accuracy (%), 3,530 questions. The table column is blank where the built model was not
released.

Jina:

| text | lines | table | repo_bm25 | kb_bm25 | kb_dense | dense_fp32 | kb_fused | kb_fused_tuned | kb_rrf_pick | fp32_fused |
|---|---|---|---|---|---|---|---|---|---|---|
| designed, gen 1, r0 | 4,850 | 50.8 | 46.8 | 40.0 | 53.7 | 57.3 | 53.5 | 54.2 | 51.3 | 55.1 |
| designed, gen 1, r1 | 7,327 | | 47.2 | 41.1 | 54.8 | 58.9 | 54.4 | 55.1 | 51.8 | 56.3 |
| designed, gen 5, r0 | 11,042 | | 48.3 | 41.5 | 55.5 | 59.2 | 55.4 | 56.0 | 54.1 | 57.2 |
| designed, gen 5, r1 (headline) | 10,897 | 54.4 | 48.6 | 41.5 | 55.9 | 59.3 | 55.5 | 56.5 | 54.1 | 57.1 |
| associative, gen 1, r0 | 6,100 | 49.6 | 47.8 | 36.2 | 52.6 | 56.5 | 53.1 | 53.8 | 50.7 | 55.7 |
| associative, gen 1, r1 | 7,981 | | 49.0 | 38.9 | 53.7 | 57.0 | 52.7 | 54.2 | 51.2 | 54.9 |
| associative, gen 5, r0 | 16,406 | 52.4 | 49.1 | 37.6 | 53.9 | 58.2 | 55.4 | 54.7 | 53.3 | 56.7 |
| associative, gen 5, r1 | 15,331 | | 49.1 | 37.9 | 52.9 | 57.7 | 55.0 | 54.6 | 52.8 | 56.9 |

leaf-mt (`repo_bm25` and `kb_bm25` do not depend on the embedder):

| text | table | kb_dense | dense_fp32 | kb_fused | kb_fused_tuned | kb_rrf_pick | fp32_fused |
|---|---|---|---|---|---|---|---|
| designed, gen 1, r0 | 50.8 | 51.7 | 52.6 | 51.2 | 49.6 | 49.0 | 51.4 |
| designed, gen 1, r1 | | 52.4 | 53.7 | 52.5 | 52.1 | 50.7 | 53.4 |
| designed, gen 5, r0 | | 53.1 | 54.6 | 53.4 | 53.4 | 52.0 | 53.7 |
| designed, gen 5, r1 (headline) | 54.4 | 52.8 | 54.6 | 53.3 | 53.3 | 51.8 | 53.6 |
| associative, gen 1, r0 | 49.6 | 49.6 | 51.3 | 51.4 | 51.3 | 49.5 | 51.8 |
| associative, gen 1, r1 | | 49.6 | 49.9 | 50.4 | 50.7 | 49.3 | 49.9 |
| associative, gen 5, r0 | 52.4 | 51.1 | 53.1 | 52.6 | 52.4 | 51.4 | 53.4 |
| associative, gen 5, r1 | | 51.0 | 53.5 | 53.1 | 52.7 | 51.0 | 53.7 |

Paired differences on the four paired tables:

| embedder, table | table − kb_fused | kb_fused − repo_bm25 | table − repo_bm25 | table − dense_fp32 | table − kb_rrf_pick |
|---|---|---|---|---|---|
| Jina, designed gen 1 | −2.7 [−4.5, −0.9] | +6.7 [+4.9, +8.5] | +4.0 [+2.3, +5.7] | −6.5 [−8.3, −4.7] | −0.5 [−2.3, +1.4] |
| Jina, designed gen 5 (headline) | −1.1 [−2.9, +0.7] | +7.0 [+5.2, +8.8] | +5.9 [+4.2, +7.6] | −4.8 [−6.7, −3.0] | +0.3 [−1.6, +2.2] |
| Jina, associative gen 1 | −3.5 [−5.4, −1.6] | +5.3 [+3.5, +7.1] | +1.8 [−0.0, +3.5] | −6.9 [−8.8, −4.9] | −1.1 [−3.0, +0.8] |
| Jina, associative gen 5 | −3.1 [−5.0, −1.2] | +6.3 [+4.6, +8.1] | +3.2 [+1.4, +5.0] | −5.8 [−7.7, −3.9] | −0.9 [−2.8, +1.0] |
| leaf-mt, designed gen 1 | −0.4 [−2.2, +1.5] | +4.4 [+2.6, +6.2] | | −1.8 [−3.6, +0.1] | +1.8 [−0.1, +3.7] |
| leaf-mt, designed gen 5 (headline) | +1.1 [−0.7, +3.0] | +4.8 [+3.0, +6.6] | | −0.2 [−2.1, +1.7] | +2.6 [+0.8, +4.5] |
| leaf-mt, associative gen 1 | −1.8 [−3.7, +0.1] | +3.5 [+1.7, +5.4] | | −1.7 [−3.5, +0.3] | +0.1 [−1.9, +2.0] |
| leaf-mt, associative gen 5 | −0.3 [−2.2, +1.7] | +3.5 [+1.7, +5.3] | | −0.7 [−2.7, +1.2] | +0.9 [−1.0, +2.9] |

On the headline text with Jina, by ARC subset: Easy, table 62.6, `kb_fused` 63.7, `dense_fp32` 67.5;
Challenge, table 37.8, `kb_fused` 39.0, `dense_fp32` 42.6.

The dense weight chosen on validation was 0.7 or 0.8 with Jina on every text. `kb_fused` at the
fixed weight of 0.5 is below `kb_dense` on five of the eight Jina rows and above it on three (both
associative generation-5 texts and associative generation 1, r0), so the lexical leg does not help
or hurt consistently.

Predictions against measurements:

| prediction | measured | |
|---|---|---|
| `kb_fused` within 2 points of the table at generation 1 | Jina: retriever ahead by 2.7 and 3.5. leaf-mt: 0.4 and 1.8 | miss with Jina, hit with leaf-mt |
| `kb_fused` 1 to 3 points below the table at generation 5 | Jina: retriever ahead by 1.1 and 3.1. leaf-mt: 1.1 below, and 0.3 above | miss, except the leaf-mt headline row |
| `kb_bm25` below `repo_bm25` | 7.0 below on the headline text | hit |
| `dense_fp32` above `kb_dense` by 1 to 3 | 3.4 with Jina, 1.8 with leaf-mt | miss with Jina, hit with leaf-mt |

I had expected the generation-5 table to keep a lead because its notes credit its gains to rule
modules (negation, qualitative reasoning, food webs) that a retriever cannot reproduce. With Jina
the retriever is level or ahead at both generations.

Post hoc, headline table. Summing the z-scored float cosine and the repo's stemmed BM25 per option
scores 57.6% with Jina, below float cosine alone at 59.3%. Summing the table's own option scores
(standardized within each question) and the float-cosine scores gives 59.3% with Jina and 57.7%
with leaf-mt.

### Arm 2 (2026-11-30)

ARC test accuracy (%), 3,530 questions, facts from the headline text retrieved with Jina.

| reader | closed | paper's closed | facts_opt | facts_bm25 | facts_q | random |
|---|---|---|---|---|---|---|
| Qwen3-0.6B-Base | 75.4 | 75.4 | 79.3 | 77.2 | 80.6 | 76.3 |
| Qwen3.5-0.8B-Base | 80.9 | 80.8 | 83.0 | 80.6 | 84.2 | 76.8 |
| SmolLM2-360M | 26.2 | 26.2 | 26.5 | 26.3 | 26.2 | 26.2 |

The closed column is within 0.1 of the paper's Table 21, which passes the arm's gate. Mean prompt
length for Qwen3-0.6B: 59 tokens closed, 138 with `facts_opt`, 124 with `facts_bm25`, 203 with
`facts_q`, 190 with `random`.

`facts_opt` minus `random` is +3.0 [+1.7, +4.3] for Qwen3-0.6B and +6.2 [+4.8, +7.5] for
Qwen3.5-0.8B. The `random` prompts are longer than the `facts_opt` prompts, so this control is not
matched for length, and for Qwen3.5-0.8B about two thirds of the 6.2 is random lines lowering its
score. `facts_q` minus `closed` is +5.2 [+3.9, +6.5] and +3.3 [+2.1, +4.6]; `facts_q` supplies 8
lines where `facts_opt` supplies 4.4, and the two were not compared as a pre-registered pair.

The plan also asked for the reader with facts minus the table: +24.8 and +28.5 points. The readers
are 20.9 and 26.5 points above the table with no facts, so most of that difference is present
before any fact is read.

Haiku 5.5, 500 questions: 95.4% closed, 93.6% with `facts_opt`; the table scores 54.1% on the same
sample. 40 calls, all parsed, $0.06.

| prediction | measured | |
|---|---|---|
| Qwen readers gain 0 to 3 points from facts | 3.9 and 2.1 | miss for Qwen3-0.6B, hit for Qwen3.5-0.8B |
| Qwen readers lose 0 to 2 points from random lines | +0.9 and −4.1 | miss for both |
| SmolLM2-360M within 5 points of chance everywhere | 26.2 to 26.5 | hit |
| Haiku closed at or above 95% | 95.4 | hit |
| facts change Haiku by less than 1.5 points | −1.8 [−4.4, +0.8] | not settled at 500 questions |

### Arm 3 (2026-11-30)

The writer: 20 calls to Claude Opus 5.5, $3.74, 83,038 output tokens, 66 to 117 facts per event.
The 300 documents are 1,061,517 characters. Their sentence split is 9,400 lines, their
500-character chunks 2,761, and the compiled files 1,805 lines and 219,462 characters, 4.8 times
smaller than the documents. The provenance check passed 1,765 of the 1,805 compiled lines (97.8%).
I read the first 8 of the 40 it flagged: a possessive (`Ratchford's`), a month spelled out where
the document abbreviates it, and "Document 11", which is the prompt's own numbering. None of the 8
was an outside fact. The other 32 were not read.

Best-line solver, accuracy (%), 1,500 questions:

| embedder, representation | lines | stem_bm25 | kb_bm25 | kb_dense | dense_fp32 | kb_fused | fp32_fused |
|---|---|---|---|---|---|---|---|
| Jina, raw_sent | 9,400 | 83.5 | 77.9 | 83.0 | 86.7 | 86.9 | 87.7 |
| Jina, raw_chunk | 2,761 | 79.3 | 82.0 | 76.9 | 81.6 | 83.7 | 86.7 |
| Jina, table | 1,805 | 83.7 | 83.7 | 82.8 | 86.9 | 87.7 | 89.7 |
| leaf-mt, raw_sent | 9,400 | 83.5 | 77.9 | 71.4 | 75.1 | 80.3 | 81.3 |
| leaf-mt, raw_chunk | 2,761 | 79.3 | 82.0 | 68.9 | 75.5 | 82.5 | 84.5 |
| leaf-mt, table | 1,805 | 83.7 | 83.7 | 80.7 | 84.1 | 88.0 | 87.4 |

The pre-registered comparison, compiled file minus `raw_sent` under `kb_fused` with the primary
embedder, is +0.9 [−0.8, +2.6]: a tie. In every representation more than 99% of the best lines
come from the question's own event.

Readers, accuracy (%), facts retrieved with Jina:

| reader | closed | raw_sent | raw_chunk | table |
|---|---|---|---|---|
| Qwen3-0.6B-Base | 32.8 | 94.8 | 95.2 | 94.8 |
| Qwen3.5-0.8B-Base | 35.9 | 95.8 | 96.7 | 95.1 |
| SmolLM2-360M | 25.4 | 25.1 | 24.8 | 25.5 |

Mean prompt length for Qwen3-0.6B: 43 tokens closed, 134 from the compiled file, 169 from
sentences, 382 from chunks. Compiled file minus `raw_sent`: 0.0 [−1.2, +1.2] for Qwen3-0.6B and
−0.7 [−1.9, +0.5] for Qwen3.5-0.8B. Compiled file minus `raw_chunk`: −0.4 [−1.7, +0.9] and −1.5
[−2.6, −0.4]. Reading the compiled file, Qwen3-0.6B scores 7.1 points [5.3, 8.8] above the fused
best-line solver over the same file.

| prediction | measured | |
|---|---|---|
| `raw_sent` beats the compiled file by 2 to 6 points on the solver | compiled file ahead by 0.9 (Jina) and 7.7 (leaf-mt) | miss |
| under the reader the gap is under 3 points | 0.0 and 0.7 | hit |
| compiled file 3 to 6 times smaller | 4.8 | hit |
| readers closed between 30% and 50% | 32.8 and 35.9 | hit |

I had predicted a loss because each question was written from one document and the writer merges
fifteen. The fifteen documents of an event retell the same facts, which may be why merging lost
nothing here.

### Failures and cost

- Two CPU jobs at once stalled: arm 1's per-query matrix products and the Jina encoder each took
  all four cores. With `OMP_NUM_THREADS=1`, arm 1 ran at about 460 queries a second while the
  encoder ran.
- The Jina embedding was stopped at the 30-minute limit on background commands and resumed from
  its checkpoint with a longer limit.
- Qwen3.5-0.8B requested 9 GB in one allocation on the chunk prompts at batch 16 and failed; batch
  4 ran.
- Embedding the 63,891 distinct lines and queries of arm 1 (41,948 lines after removing repeats
  across the eight texts, 21,943 queries) took about 9 minutes with leaf-mt and about 45 with Jina
  on 4 CPU cores. Kaggle T4 time: 63 minutes for arm 2, 25 for arm 3 and 10 for its rerun. Opus
  $3.74, Haiku $0.06.

### Not tested

- The GPT-6.1 Sol and GPT-6 Astra tables. The repo's text release covers the Opus runs only.
- A like-for-like baseline with no pretrained weights other than BM25.
- A reader that lacks the science and can still read. Every reader here either scored above the
  table with no facts or stayed at chance.
- `dense_fp32` as the source of the reader's facts.
- A corpus with less repetition than fifteen documents per event, or a second writer pass.
- Speed and size of the lookup against an index.
