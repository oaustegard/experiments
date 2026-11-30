# wsp-fact-table: an LLM-written fact table against remax_kb

Ok & Lee ([arXiv 2611.22055](https://arxiv.org/abs/2611.22055)) asked three frontier LLMs to write
a model for ARC science questions with no training. All three wrote a text file of facts plus a
fixed lookup program over it. Claude Opus 5.5's best table answers 54.4% of the 3,530 four-option
ARC test questions, and the paper's only retrieval comparison, BM25 over the same text, answers
48.6%. This experiment asks whether that lead survives a dense or hybrid retriever
([remax_kb](https://github.com/oaustegard/remax_kb)), whether a small language model reading the
table does better than the lookup, and whether compiling a table still pays when the knowledge
comes from a supplied corpus. Issue [#117](https://github.com/oaustegard/experiments/issues/117);
plan and predictions in [`PLAN.md`](PLAN.md), committed before any arm was scored. Run 2026-11-30
by Muninn in a Claude Code cloud session, at Oskar's request.

## Answer

**The table's lead over BM25 does not survive a better retriever.**
On the paper's best table, remax_kb's fused retriever scores 55.5% against the table's 54.4%: table minus retriever is −1.1 points, 95% interval [−2.9, +0.7]. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.kb_fused]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.P1_table_minus_kb_fused.diff]] -->
On the three other paired tables the retriever wins outright.
Cosine similarity alone, same embedder, scores 59.3%. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.dense_fp32]] -->
The lookup the LLM designed adds nothing over a dense index of its text.

**A small reader gains little from the table on ARC, because it already knows the science.**
Qwen3-0.6B goes from 75.4% with no facts to 79.3% with retrieved facts; Haiku goes from 95.4% to 93.6%. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.accuracy.facts_opt]] -->

**Where no model holds the knowledge, the table carries it, and compiling one loses nothing.**
On questions about invented events, Qwen3-0.6B goes from 32.8% to 94.8% reading a fact table that Opus compiled from the source documents. <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_0_6B_Base.accuracy.table]] -->
The table serves that reader as well as the documents' sentences (0.0 points, [−1.2, +1.2]) at 4.8 times fewer characters.

The first answer would change for a table whose rules outweighed its facts, and the third for a
corpus with one-off details that the writer drops.

## Findings

1. **A hybrid retriever matches or beats every table.** Table minus remax_kb fused, Jina embedder, on the four tables with a released model: −1.1 [−2.9, +0.7] on the best table (generation 5), and −2.7, −3.5 and −3.1 on the others, each interval excluding zero. <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.designed_g5_r1.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.designed_g1_r0.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g1_r0.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.runs.assoc_g5_r0.paired.P1_table_minus_kb_fused.diff]] --> By the pre-registered reading that is a null on the headline run and "hybrid wins" on the three replications (`results/arm1_jina-onnx.json`).
2. **Float cosine alone beats the best table.** Table minus float cosine is −4.8 points [−6.7, −3.0], and float cosine scores between 56.5% and 59.3% across all eight released texts. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.table_minus_dense_fp32.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.dense_fp32_min]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.dense_fp32_max]] --> No lexical leg, no codec, no rules: each option takes the cosine of its nearest line (`results/arm1_jina-onnx.json`).
3. **The paper's own numbers reproduce exactly.** All 4 released table models rebuild to their stored accuracy, and the repo's BM25 solver matches its stored scores on 42 of 42 texts. <!-- @evidence[[results/summary.json#gate.table_models_exact]] --> <!-- @evidence[[results/summary.json#gate.bm25_files_exact]] --> Per question, the best table leads the repo's BM25 by 5.9 points [4.2, 7.6]; the paper reports 5.7 as the mean of two replicates. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.P3_table_minus_repo_bm25.diff]] --> (`results/gate/`)
4. **A 23-million-parameter embedder is enough to erase the lead.** With leaf-mt the table minus fused difference is +1.1 [−0.7, +3.0] on the best table, and all 4 paired runs are nulls. <!-- @evidence[[results/summary.json#arm1_leaf_mt.headline.paired.P1_table_minus_kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm1_leaf_mt.P1_null_runs]] --> (`results/arm1_leaf-mt.json`)
5. **remax_kb as shipped leaves about four points behind float cosine on this task.** Its fused score on the best table is 55.5% against 59.3% for float cosine. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.kb_fused]] --> Two parts of it cost accuracy here. The 1-bit codes cost 3.4 points [2.0, 4.8] against float vectors. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.dense_fp32_minus_kb_dense.diff]] --> Its lexical leg scores 41.5% alone against 48.6% for the repo's BM25 (−7.0 points, [−8.6, −5.4]), because it has no stemming, keeps stopwords and does not require a line to share a word with both the question and the option. <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.accuracy.kb_bm25]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.headline.paired.kb_bm25_minus_repo_bm25.diff]] --> (`results/arm1_jina-onnx.json`)
6. **Small readers gain 2 to 5 points from the table's facts on ARC.** Qwen3-0.6B: +3.9 [2.5, 5.2] over no facts. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.paired.facts_opt_minus_closed.diff]] --> Qwen3.5-0.8B: +2.1 [0.7, 3.4], from 80.9% to 83.0%. <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.paired.facts_opt_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.accuracy.closed]] --> Both already beat the table closed-book by more than 20 points, so most of the knowledge is in the reader. SmolLM2-360M stays at 26.2% to 26.5% in every condition; it cannot use the facts. <!-- @evidence[[results/summary.json#arm2.SmolLM2_360M.accuracy.closed]] --> <!-- @evidence[[results/summary.json#arm2.SmolLM2_360M.accuracy.facts_opt]] --> (`results/arm2.json`)
7. **Irrelevant lines hurt one reader and not the other.** Eight random lines of the table change Qwen3-0.6B by +0.9 [−0.2, +2.0] and Qwen3.5-0.8B by −4.1 [−5.3, −2.9]. <!-- @evidence[[results/summary.json#arm2.Qwen3_0_6B_Base.paired.random_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#arm2.Qwen3_5_0_8B_Base.paired.random_minus_closed.diff]] --> (`results/arm2.json`)
8. **Haiku does not need the table.** On 500 questions it scores 95.4% closed-book and 93.6% with facts, a difference of −1.8 [−4.4, +0.8]. <!-- @evidence[[results/summary.json#haiku.facts_opt_minus_closed.diff]] --> <!-- @evidence[[results/summary.json#haiku.facts_opt_minus_closed.lo]] --> (`results/haiku.json`)
9. **With supplied knowledge the table equals the corpus for a reader.** FictionalQA, 1,500 questions: Qwen3-0.6B scores 94.8% from the compiled table and 94.8% from the raw sentences; Qwen3.5-0.8B 95.1% and 95.8% (−0.7 [−1.9, +0.5]). <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_0_6B_Base.accuracy.raw_sent]] --> <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_5_0_8B_Base.accuracy.table]] --> <!-- @evidence[[results/summary.json#arm3_reader.Qwen3_5_0_8B_Base.paired.table_minus_raw_sent.diff]] --> The table is 1,805 lines against 9,400 sentences, and 97.8% of its lines pass an automatic check that every number and name in them occurs in the source documents. <!-- @evidence[[results/summary.json#arm3_corpus.table.lines]] --> <!-- @evidence[[results/summary.json#arm3_corpus.raw_sent.lines]] --> <!-- @evidence[[results/summary.json#arm3_corpus.provenance_share_pct]] --> (`results/arm3_reader.json`, `results/arm3_corpus.json`)
10. **Whether compiling helps retrieval depends on the embedder.** Table minus raw sentences under the fused retriever: +0.9 [−0.8, +2.6] with Jina, +7.7 [5.6, 9.7] with leaf-mt, and +0.1 under stemmed BM25. <!-- @evidence[[results/summary.json#arm3_jina_onnx.paired.table_minus_raw_sent__kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm3_leaf_mt.paired.table_minus_raw_sent__kb_fused.diff]] --> <!-- @evidence[[results/summary.json#arm3_jina_onnx.paired.table_minus_raw_sent__stem_bm25.diff]] --> Rewriting a corpus as self-contained facts rescues a weak embedder and does nothing for a strong one (`results/arm3_jina-onnx.json`, `results/arm3_leaf-mt.json`).
11. **Post hoc: the table and the retriever are right on different questions, and combining them still gains nothing.** On the best table, 532 questions are answered by the table alone and 572 by the fused retriever alone. <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.overlap_kb_fused.table_only]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.overlap_kb_fused.retriever_only]] --> Adding the table's own option scores to the float-cosine scores changes accuracy by 0.0 points [−1.3, +1.4] against cosine alone. <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.table_plus_dense_minus_dense.diff]] --> <!-- @evidence[[results/summary.json#arm1_jina_onnx.posthoc_headline.table_plus_dense_minus_dense.lo]] --> Not pre-registered (`results/explore_jina-onnx.json`).

## Method

**Material.** The paper's repo (`effl-lab/Weight-Space-Programming`, commit `c3324efa`) releases the
text Claude Opus 5.5 wrote for eight table-model runs: two replicates each of its LLM-designed model
at generations 1 and 5, and of the paper's associative-memory model at generations 1 and 5. A
generation is one round of the LLM revising its own model. Each text is 4,850 to 16,406 lines:
facts, plus word lists and rule tables the model's code reads. For four of the eight runs the built
model is released too, which allows a question-by-question pairing. The best is the generation-5
LLM-designed replicate at 54.4%; it is the "headline run" here.

**Gates.** Before anything else, the four released models were rebuilt with the paper's own
`build.py` and `arch.py` and scored with its encoder, and its `bm25/bm25.py` was rerun over all 42
released texts. Both had to match the stored numbers. This code is not ours, so it ran in
`scripts/jail.sh` (no network, unprivileged user). The gates also save each system's option scores
for every question.

**Arm 1: same text, different retriever.** Each text is indexed with remax_kb at its writer
defaults, one chunk per non-blank line: 1-bit SimHash codes (256 dimensions, 8 stacked rotations)
and a `bm25s` lexical leg. Options are scored as the repo's BM25 baseline scores them: the query is
the question plus one option, the option takes the score of its single best line, and the
highest-scoring option is the answer. Four ties count a quarter. Retrievers:

| name | option score |
|---|---|
| `repo_bm25` | the paper repo's stemmed BM25 |
| `kb_bm25` | best line under remax_kb's lexical leg |
| `kb_dense` | best line under remax_kb's 1-bit dense leg |
| `dense_fp32` | best line by float cosine, same embedder, no codec |
| `kb_fused` | primary. Over the union of each leg's top 64 lines, best line under `0.5*z(dense) + 0.5*z(bm25)` |
| `kb_fused_tuned`, `kb_rrf_pick`, `fp32_fused` | the dense weight tuned on ARC validation; the line remax_kb's own rank fusion picks; float vectors in place of codes |

`z` uses the mean and standard deviation of each leg's top score per query on the validation split.
remax_kb's own fused scores could not be used directly: reciprocal-rank fusion and its min-max
weighted fusion are normalized inside one query, so every query's top line scores about the same
and four options cannot be compared. A parity check ran first on every index: on 50 queries the
batched legs equal `KB._dense_search` and `KB._bm25_search`, and the rank-fusion pick equals
`KB.search`. Two embedders: `jina-onnx` (jina-embeddings-v5-text-nano, remax_kb's default, primary)
and `leaf-mt` (23M parameters, secondary).

**Arm 2: the table read by a small model.** Three base checkpoints on a Kaggle T4, scored as the
paper scores them: the plain prompt `Question: ... A. ... B. ... C. ... D. ... Answer:`, no examples,
the next-token logit of each letter. Conditions: no facts (`closed`); each option's two best lines
from the headline table under `kb_fused`, deduplicated (`facts_opt`, 4.4 facts on average); the same
from the lexical leg (`facts_bm25`); the top 8 lines for the question alone (`facts_q`); 8 random
lines (`random`). Facts go before the question, one per line. Haiku ran `closed` and `facts_opt` on
a fixed sample of 500 questions, 25 per call, through `claude -p`.

**Arm 3: knowledge the writer cannot bring.** FictionalQA (`jwkirchenbauer/fictionalqa`, MIT): 100
invented events, 15 documents each, five four-option questions per document. Twenty events were
sampled (seed 0): 300 documents and 1,500 questions. Claude Opus 5.5 compiled one fact table per
event from that event's documents alone, with no questions shown (prompt in `arm3_prep.py`). Three
representations were indexed in one remax_kb index each: the documents' sentences (`raw_sent`), the
documents under remax_kb's default 500-character chunker (`raw_chunk`), and the compiled table.
Scorers: arm 1's best-line solver, a stemmed BM25 that reproduces the repo's solver (identical
predictions on all 3,530 ARC questions), and arm 2's readers with each option's two best lines.

**Statistics.** Every comparison is a paired bootstrap over questions, 10,000 resamples, 95%
percentile interval. Differences are in percentage points.

**Departures from the plan.** Arm 3 has no validation split, so its `z` constants come from the
scored queries themselves (no labels involved); the plan did not say this. Prompt facts are
deduplicated by text, since the released texts repeat some lines; this changed after the 200-question
smoke run and before the full run. Qwen3.5-0.8B ran out of GPU memory on two arm 3 conditions at
batch 16 and was rerun at batch 4.

## Log

### Gates (2026-11-30)

The four models rebuilt to 50.80%, 54.43%, 49.59% and 52.37%, each equal to the stored
`result.json`. The repo's BM25 matched `bm25/results.json` on all 42 texts to the last bit, stemmed
and unstemmed. The repo's own scorer needs bubblewrap, which is not installed here, so
`gate_table.py` runs the same build and forward pass in-process inside the jail.

### Arm 1 (2026-11-30)

ARC test accuracy (%), 3,530 questions. "table" is blank where the paper released the text but not
the built model.

Jina embedder:

| text | lines | table | repo_bm25 | kb_bm25 | kb_dense | dense_fp32 | kb_fused | kb_fused_tuned | fp32_fused |
|---|---|---|---|---|---|---|---|---|---|
| designed, gen 1, r0 | 4,850 | 50.8 | 46.8 | 40.0 | 53.7 | 57.3 | 53.5 | 54.2 | 55.1 |
| designed, gen 1, r1 | 7,327 | | 47.2 | 41.1 | 54.8 | 58.9 | 54.4 | 55.1 | 56.3 |
| designed, gen 5, r0 | 11,042 | | 48.3 | 41.5 | 55.5 | 59.2 | 55.4 | 56.0 | 57.2 |
| designed, gen 5, r1 (headline) | 10,897 | 54.4 | 48.6 | 41.5 | 55.9 | 59.3 | 55.5 | 56.5 | 57.1 |
| associative, gen 1, r0 | 6,100 | 49.6 | 47.8 | 36.2 | 52.6 | 56.5 | 53.1 | 53.8 | 55.7 |
| associative, gen 1, r1 | 7,981 | | 49.0 | 38.9 | 53.7 | 57.0 | 52.7 | 54.2 | 54.9 |
| associative, gen 5, r0 | 16,406 | 52.4 | 49.1 | 37.6 | 53.9 | 58.2 | 55.4 | 54.7 | 56.7 |
| associative, gen 5, r1 | 15,331 | | 49.1 | 37.9 | 52.9 | 57.7 | 55.0 | 54.6 | 56.9 |

Paired differences, points [95% interval]:

| run | table − kb_fused (P1) | kb_fused − repo_bm25 (P2) | table − repo_bm25 (P3) | table − dense_fp32 |
|---|---|---|---|---|
| designed, gen 1 | −2.7 [−4.5, −0.9] | +6.7 [+4.9, +8.5] | +4.0 [+2.3, +5.7] | −6.5 [−8.3, −4.7] |
| designed, gen 5 (headline) | −1.1 [−2.9, +0.7] | +7.0 [+5.2, +8.8] | +5.9 [+4.2, +7.6] | −4.8 [−6.7, −3.0] |
| associative, gen 1 | −3.5 [−5.4, −1.6] | +5.3 [+3.5, +7.1] | +1.8 [−0.0, +3.5] | −6.9 [−8.8, −4.9] |
| associative, gen 5 | −3.1 [−5.0, −1.2] | +6.3 [+4.6, +8.1] | +3.2 [+1.4, +5.0] | −5.8 [−7.7, −3.9] |

leaf-mt embedder, same four runs: P1 is −0.4 [−2.2, +1.5], +1.1 [−0.7, +3.0], −1.8 [−3.7, +0.1]
and −0.3 [−2.2, +1.7]; float cosine scores 52.6, 54.6, 51.3 and 53.1. The full table is in
`results/summary.json`.

On the headline run with Jina, by ARC subset: Easy, table 62.6, `kb_fused` 63.7, `dense_fp32` 67.5;
Challenge, table 37.8, `kb_fused` 39.0, `dense_fp32` 42.6.

Predictions against measurements. I predicted `kb_fused` within 2 points of the table at
generation 1 and 1 to 3 points below it at generation 5, because the generation-5 model's notes
credit its gains to rule modules that a retriever cannot reproduce. With leaf-mt that held
(−0.4 at generation 1, 1.1 below at generation 5). With Jina it did not: the retriever is ahead at
both generations. The rules are worth less than a better embedder. `kb_bm25` below `repo_bm25`:
held, by 7 points. `dense_fp32` above `kb_dense` by 1 to 3: 3.4 with Jina, 1.8 with leaf-mt.

The validation-tuned dense weight was 0.7 or 0.8 with Jina on every text, which says the same thing
as finding 5: on this task the lexical leg mostly adds noise.

Post hoc, headline run. Summing the z-scored float cosine and the repo's stemmed BM25 per option
scores 57.6% with Jina, below cosine alone (59.3%). Summing the table's own option scores
(standardized within each question) and the cosine scores gives 59.3%, the same as cosine alone,
and 4.9 points [3.5, 6.2] above the table. With leaf-mt the same sum reaches 57.7%, 3.1 points above
its cosine alone, so the table's scores do carry signal that a weak embedder lacks.

### Arm 2 (2026-11-30)

ARC test accuracy (%), 3,530 questions, facts from the headline table retrieved with Jina.

| reader | closed | paper's closed | facts_opt | facts_bm25 | facts_q | random |
|---|---|---|---|---|---|---|
| Qwen3-0.6B-Base | 75.4 | 75.4 | 79.3 | 77.2 | 80.6 | 76.3 |
| Qwen3.5-0.8B-Base | 80.9 | 80.8 | 83.0 | 80.6 | 84.2 | 76.8 |
| SmolLM2-360M | 26.2 | 26.2 | 26.5 | 26.3 | 26.2 | 26.2 |

The closed-book column is the arm's gate, and it reproduces the paper's Table 21 to within 0.1.
Mean prompt length for Qwen3-0.6B: 59 tokens closed, 138 with `facts_opt`, 203 with `facts_q`, 190
with `random`.

`facts_opt` minus `random`: +3.0 [+1.7, +4.3] for Qwen3-0.6B and +6.2 [+4.8, +7.5] for
Qwen3.5-0.8B, so the gain comes from the retrieved lines and not from a longer prompt. `facts_q`,
which retrieves on the question alone and always supplies 8 lines, scored higher than `facts_opt`
for both Qwen models (80.6 and 84.2); the two were not compared as a pre-registered pair.

The plan's comparison "reader with facts minus the table model" came out at +24.8 and +28.5 points,
but the readers are already 20.9 and 26.5 points above the table with no facts, so that number
measures the reader's pretraining more than its reading.

Haiku 5.5, 500 questions: 95.4% closed, 93.6% with `facts_opt`, table model 54.1% on the same
sample. 40 calls, $0.06.

Predictions. Qwen models gain 0 to 3 points from facts: 2.1 and 3.9. They lose 0 to 2 from random
lines: Qwen3-0.6B gained 0.9 (interval includes zero) and Qwen3.5-0.8B lost 4.1, twice what I
allowed. SmolLM2-360M within 5 points of chance everywhere: held. Haiku closed-book at or above 95%:
held. Facts change Haiku by less than 1.5 points: the estimate is −1.8, with an interval from −4.4
to +0.8, so that prediction is neither confirmed nor refuted at 500 questions.

### Arm 3 (2026-11-30)

The writer: 20 calls to Claude Opus 5.5, $3.74, 83,038 output tokens, 66 to 117 facts per event.
The corpus is 1,061,517 characters; its sentence split is 9,400 lines, its 500-character chunks
2,761, and the compiled tables 1,805 lines and 219,462 characters. The automatic provenance check
flagged 40 of the 1,805 lines. I read the first 8: a possessive (`Ratchford's`), a month spelled
out where the document abbreviates it, and "Document 11", which is the prompt's own numbering. None
of the 8 was an outside fact. The other 32 were not read.

Best-line solver, accuracy (%), 1,500 questions. The dataset's own attempts average 42.0% without
the document and 92.0% with it.

| representation | lines | stem_bm25 | kb_bm25 | kb_dense | dense_fp32 | kb_fused | fp32_fused |
|---|---|---|---|---|---|---|---|
| Jina: raw_sent | 9,400 | 83.5 | 77.9 | 83.0 | 86.7 | 86.9 | 87.7 |
| Jina: raw_chunk | 2,761 | 79.3 | 82.0 | 76.9 | 81.6 | 83.7 | 86.7 |
| Jina: table | 1,805 | 83.7 | 83.7 | 82.8 | 86.9 | 87.7 | 89.7 |
| leaf-mt: raw_sent | 9,400 | 83.5 | 77.9 | 71.4 | 75.1 | 80.3 | 81.3 |
| leaf-mt: raw_chunk | 2,761 | 79.3 | 82.0 | 68.9 | 75.5 | 82.5 | 84.5 |
| leaf-mt: table | 1,805 | 83.7 | 83.7 | 80.7 | 84.1 | 88.0 | 87.4 |

Pre-registered comparison A1, table minus `raw_sent` under `kb_fused`, primary embedder: +0.9
[−0.8, +2.6], the null reading. Against `raw_chunk` the table leads by 4.1 [2.1, 5.9]. In every
representation more than 99% of the winning lines come from the question's own event, so finding
the right event among 20 was not the hard part.

Readers, accuracy (%), facts retrieved with Jina:

| reader | closed | raw_sent | raw_chunk | table |
|---|---|---|---|---|
| Qwen3-0.6B-Base | 32.8 | 94.8 | 95.2 | 94.8 |
| Qwen3.5-0.8B-Base | 35.9 | 95.8 | 96.7 | 95.1 |
| SmolLM2-360M | 25.4 | 25.1 | 24.8 | 25.5 |

Mean prompt length for Qwen3-0.6B: 43 tokens closed, 134 from the table, 169 from sentences, 382
from chunks. Table minus `raw_chunk` is −0.4 [−1.7, +0.9] for Qwen3-0.6B and −1.5 [−2.6, −0.4] for
Qwen3.5-0.8B, the one comparison where the corpus beats the table. On the table, the Qwen3-0.6B
reader beats the fused best-line solver by 7.1 points [5.3, 8.8]: with the knowledge held fixed,
reading a handful of retrieved lines is worth more than scoring one.

Predictions. I predicted `raw_sent` would beat the table by 2 to 6 points on the solver, because
each question was written from one document and the writer merges fifteen. That was wrong: the
table is level with Jina and 7.7 points ahead with leaf-mt. The reader gap under 3 points: held.
The table 3 to 6 times smaller: 4.8. Readers closed-book between 30% and 50%: 32.8 and 35.9.

### Failures and cost

- Two CPU jobs at once stalled: arm 1's per-query matrix products and the Jina encoder each took
  all four cores. Arm 1 with `OMP_NUM_THREADS=1` ran at about 460 queries a second beside it.
- The Jina embedding was stopped at the 30-minute limit on background commands and resumed from
  its checkpoint with a longer limit.
- Qwen3.5-0.8B asked for 9 GB in one allocation on the chunk prompts at batch 16 and failed; batch
  4 ran.
- Wall-clock and money: embedding 63,891 texts took about 9 minutes with leaf-mt and about 45 with
  Jina on 4 CPU cores; Kaggle T4 time was 63 minutes for arm 2, 25 for arm 3 plus 10 for the rerun;
  Opus $3.74 and Haiku $0.06.

### Not tested

The GPT-6.1 Sol and GPT-6 Astra tables (the repo's text release covers the Opus runs only). A
reader with weak science knowledge that can still read: every reader here either knew ARC already
or could not use context at all. A second writer pass on FictionalQA, or a corpus with less
redundancy than fifteen documents per event, where a compiled table might drop details.
