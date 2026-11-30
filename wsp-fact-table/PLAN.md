# wsp-fact-table: plan and pre-registration

Issue: [experiments#117](https://github.com/oaustegard/experiments/issues/117). Paper: Ok & Lee,
*Weight-Space Programming Doesn't Need Transformers* ([arXiv 2611.22055](https://arxiv.org/abs/2611.22055)),
code at `effl-lab/Weight-Space-Programming`, commit `c3324efa` (2026-11-21).

Written 2026-11-30, before any arm was scored. The two gates had run by then (they reproduce
published numbers and involve none of our retrievers). The arm 3 fixture is fixed in its own
section, added before arm 3 is scored.

## The claim under test

An LLM asked to write a model for ARC science questions, with no training, writes a table of
plain-text facts and a fixed lookup over it. Claude Opus 5.5's best table scores 54.4% on the
3,530 four-option ARC test questions. The paper's only retrieval comparison is BM25 over the same
written text, which the table beats by 3.7 points at generation 1 and 5.7 at generation 5
(its Table 6). The table was never compared with dense or hybrid retrieval over that text.

## Gates (run first; stop if either fails)

1. Rebuild a released table model with the paper's own `build.py` and `arch.py` and score it with
   the paper's encoder and accuracy rule. Pass: ARC test accuracy within 0.4 points of the stored
   `result.json` (the repo's README reports up to 0.4 across CPU types).
2. Rerun the repo's `bm25/bm25.py` solver over its released text. Pass: stemmed and unstemmed ARC
   test accuracy equal to `bm25/results.json` to four decimals.

Both run inside `scripts/jail.sh` (no network, user `nobody`), because they execute code and
LLM-written model files from a repo we did not write. Each also saves per-question logits, which
is what lets every later comparison be paired.

## Material

Eight Opus 5.5 table-model runs have released text (`bm25/text/`): two replicates each of the
LLM-designed model at generations 1 and 5 and of the paper's associative-memory model at
generations 1 and 5. For four of them the built model is released too, so a per-question pairing
exists: `free-arc r0` (50.8%), `free5-arc r1` (54.4%, the headline), `mem_assoc2 r0` (49.6%),
`mem_assoc2_g5 r0` (52.4%). For the other four only the aggregate accuracy is stored.

## Arm 1: same text, better retriever

**Index.** One `remax_kb` v2 index per run text, one chunk per non-blank line, writer defaults
(1-bit centered-SimHash codes, `dim=256`, `k=8`, SRHT projection; BM25 via `bm25s`, `k1=1.5`,
`b=0.75`, no stopwords, no stemming). Embedder: `jina-onnx` (remax_kb's quality default) is
primary and `leaf-mt` (23M parameters) secondary; if the Jina weights cannot be fetched or its
encoding does not finish in this session, `leaf-mt` becomes primary and that is reported.

**Scoring an option**, as the repo's BM25 baseline does: the query is the question plus one
option, the option's score is the score of its single best line, the answer is the highest-scoring
option. An item whose four options tie counts 1/4 (the repo's rule).

Retrievers:

| name | option score |
|---|---|
| `repo_bm25` | the paper repo's stemmed BM25 solver (gate 2). The reference |
| `kb_bm25` | best line's BM25 score from the remax_kb lexical leg |
| `kb_dense` | best line's similarity from the remax_kb dense leg (fraction of agreeing code bits) |
| `dense_fp32` | best line's cosine with the same embedder, no codec. The dense ceiling |
| **`kb_fused`** | **primary.** Candidate lines are the union of each leg's top 64 (remax_kb's default fusion pool). Each line scores `0.5*z(dense) + 0.5*z(bm25)`, and the option takes its best line |
| `kb_fused_tuned` | as `kb_fused` with the dense weight chosen from {0.1, ..., 0.9} on ARC validation (862 questions) |
| `kb_rrf_pick` | remax_kb's own reciprocal-rank fusion picks the line; the option's score is that line's `kb_fused` score |
| `fp32_fused` | as `kb_fused` with `dense_fp32` in place of the 1-bit leg |

`z` standardizes a leg with the mean and standard deviation of its per-query top-1 score on the
validation split, per index. remax_kb's own fused scores cannot be used as option scores directly:
reciprocal-rank fusion and its min-max weighted fusion are normalized within one query, so the top
line of every query scores about the same and the four options could not be compared. The
fusion above keeps remax_kb's legs and candidate pool and replaces only that normalization. A line
missing from one leg's pool takes that leg's actual score, since both legs are scored in full.

A parity check runs first: for 50 queries the batched scores must equal `KB._dense_search` and
`KB._bm25_search` on the same index.

**Comparisons.** Paired bootstrap over the 3,530 questions (10,000 resamples, seed 0, 95%
percentile interval), per paired run:

- P1 (primary): table model minus `kb_fused`.
- P2: `kb_fused` minus `repo_bm25`.
- P3: table model minus `repo_bm25` (the paper's own gap, reproduced per question).

Everything else is secondary and reported as such. The headline run is `free5-arc r1`; the three
other paired runs are replications, and the four unpaired runs get accuracies only.

**Readings fixed in advance** (P1 on the headline run, and how many of the four paired runs agree):

- *Lead survives*: table minus `kb_fused` is positive and its interval excludes 0. The designed
  lookup does something a hybrid index over the same text does not.
- *Null*: the interval includes 0. A hybrid index over the text matches the table, so the
  LLM-designed lookup adds nothing measurable beyond dense plus lexical retrieval. With 3,530
  paired questions the interval should be about plus or minus 2 points, so a null here is
  informative down to that size and no smaller.
- *Hybrid wins*: the interval excludes 0 on the negative side.

Prediction (mine, recorded so it can be wrong): `kb_fused` lands within 2 points of the table at
generation 1 and 1 to 3 points below it at generation 5, because the notes of the generation-5
model attribute its gains to rule modules (negation, qualitative reasoning, food webs) that no
retriever reproduces. `kb_bm25` lands below `repo_bm25`, since it has no stemming and no
requirement that a line share a word with both question and option. `dense_fp32` beats `kb_dense`
by 1 to 3 points.

## Arm 2: the table read by a small reasoner

The retrieved facts go into the prompt of a small language model, which picks the answer. Scoring
is the paper's for pretrained models: a plain prompt, no examples, the logit of each answer letter
at the last position.

**Reasoners** (base checkpoints, run on a Kaggle T4): `Qwen/Qwen3-0.6B-Base`,
`Qwen/Qwen3.5-0.8B-Base` and `HuggingFaceTB/SmolLM2-360M`. The paper reports them closed-book at
75.4%, 80.8% and 26.2% on this test set, so the first two already know more than the table (54.4%)
and the third is at chance. If one cannot be loaded it is dropped and that is reported.
(Corrected before any arm 2 run: the first draft named the instruct repos `Qwen/Qwen3-0.6B` and
`Qwen/Qwen3.5-0.8B`; the paper's 75.4 and 80.8 are its base checkpoints, per `wsp/lm_archs/` in
its repo, and it reports the 0.8B instruct model separately at 73.5.)

The prompt is the paper's plain one, `Question: ...\nA. ...\nB. ...\nC. ...\nD. ...\nAnswer:`.
With facts, the facts come first, one per line, then a blank line, then that prompt.

**Conditions**, all 3,530 questions, facts from the headline run's text (`free5-arc r1`):

| name | facts in the prompt |
|---|---|
| `closed` | none |
| `facts_opt` | **primary.** For each option, its top 2 lines under `kb_fused` (query: question plus option), deduplicated: up to 8 facts |
| `facts_q` | top 8 lines under `kb_fused` with the question alone as the query |
| `facts_bm25` | as `facts_opt` with `kb_bm25` as the retriever |
| `random` | 8 lines drawn uniformly from the same text (controls for prompt length and format) |

Comparisons, paired bootstrap as above, per reasoner: `facts_opt` minus `closed` (does the table
add knowledge the reasoner lacks), `facts_opt` minus the table model (does a small reasoner get
more from the facts than the fixed lookup), `facts_opt` minus `random`.

Gate for this arm: `closed` must land within 5 points of the paper's number for that model, or the
prompt is wrong and the arm stops there.

**Readings.** The thesis "knowledge in the table, reasoning in the small model" predicts
`facts_opt` above both `closed` and the table model. For the two Qwen models a null on
`facts_opt` minus `closed` means the table holds nothing they lack. For SmolLM2-360M, which is at
chance closed-book, `facts_opt` minus `closed` measures reading alone.

Prediction: the Qwen models gain 0 to 3 points from facts and lose 0 to 2 from random lines;
SmolLM2-360M stays within 5 points of chance in every condition, because a model that cannot
produce a calibrated answer letter closed-book will not start doing so with facts in the prompt.

**Haiku** (the issue names it): a fixed random sample of 500 test questions, `closed` against
`facts_opt`, through `claude -p --model haiku`, 25 questions per call, answers parsed from a JSON
reply. Prediction: closed-book at or above 95%, and facts change it by less than 1.5 points. If
that holds, Haiku is not a small reasoner in the sense the thesis needs: it already holds the
knowledge.

## Arm 3: knowledge source control

In the paper the facts come from the writer's pretraining, so the table's score mixes what the
writer knows with how well the table is read. Arm 3 fixes the knowledge: the writer compiles a
fact table from a supplied corpus and may use nothing else. The comparison is the compiled table
against the raw corpus, both indexed by the same retrievers and read by the same reasoner, on
questions whose answers are in the corpus.

**Fixture** (fixed 2026-11-30 after a literature search, before any arm 3 scoring; no arm 1 or 2
number entered the choice). FictionalQA (`jwkirchenbauer/fictionalqa`, MIT, dataset revision
`131cb74f`): 100 invented events, 15 documents each in five styles (news, blog, encyclopedia,
corporate, social), and 7,500 four-option questions, five per document
(config `gend_mcq_w_grades_03-01-26`). The events are fiction, so a model cannot hold the answers
from pretraining; the dataset's own blind attempts average 0.429 against 0.926 with the document,
which means some distractors can be ruled out without reading. It is the same four-option format
as ARC, so arm 1's scorer and arm 2's reader run unchanged. Alternatives examined and why they
lost are in `prior_art.md`.

**Sample.** 20 events drawn with seed 0: 300 documents (about 1.06M characters) and 1,500
questions. One index holds all 20 events, so retrieval has to find the right event as well as
the right line.

**Writer.** Claude Opus 5.5 through `claude -p`, one call per event, shown that event's 15
documents and nothing else: no questions, no examples. It writes one self-contained fact per
line, using only what the documents state. No line budget, as in the paper.

**Corpus representations**, each indexed by remax_kb with arm 1's primary embedder and settings:

| name | lines |
|---|---|
| `raw_sent` | the documents split into sentences. The reference: the corpus itself at fact granularity |
| `raw_chunk` | the documents under remax_kb's default chunker (about 500 characters) |
| `table` | the writer's fact lines |

**Scorers.** Arm 1's best-line solver under `kb_bm25`, `kb_dense`, `dense_fp32` and `kb_fused`,
plus a stemmed BM25 with the paper repo's tokenizer and overlap rule, reimplemented here because
the repo's solver is tied to ARC. Arm 2's reader (`closed`, and `facts_opt` built from each
representation) with the same base models.

**Comparisons**, paired bootstrap over the 1,500 questions:

- A1 (primary): `table` minus `raw_sent` under `kb_fused`.
- A2: the same under the reader with `facts_opt`, per reasoner.
- A3: reader `facts_opt` on `table` minus reader `closed` (provenance check: the gain has to come
  from the table, since the events are invented).

Also reported: lines and bytes of each representation; an automatic provenance audit of the table
(the share of its lines whose numbers and capitalized names all occur in that event's
documents); and the dataset's own blind grade, as a check on how much is answerable without
the corpus.

**Readings fixed in advance** (A1):

- *Compilation helps*: `table` minus `raw_sent` is positive and its interval excludes 0. Rewriting
  a supplied corpus as atomic facts improves a retrieval solver over the corpus itself.
- *Null*: the interval includes 0. The table is an equivalent index, and the result to report is
  its size relative to the corpus.
- *Compilation loses*: negative with the interval excluding 0. The writer dropped or blurred
  facts the questions need.

Prediction: `raw_sent` beats `table` by 2 to 6 points on the retrieval solver, because each
question was written from one document and the writer will merge 15 overlapping documents into
one account, losing detail that appears once. Under the reader the gap shrinks to under 3 points.
The table will be 3 to 6 times smaller than the corpus. The reader closed-book lands between
0.30 and 0.50.

## What is not being tested

- No new table is written for ARC; arms 1 and 2 use the released text only.
- The GPT-6.1 Sol and GPT-6 Astra tables are not covered: the repo's `bm25/text/` holds the Opus
  runs only.
- Speed, model size and the paper's interference analysis are out of scope.
