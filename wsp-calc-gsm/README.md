# wsp-calc-gsm: does a perfect calculator help a 3–4B model on word problems?

**Status (2026-12-14): step 0 is running. No result yet.** The full generation job is Kaggle notebook
`austegard/wsp-calc-gsm-step0`. This file holds the question, the prediction logged before the run, and
the method. The result goes in `RESULTS.md` when the job finishes.

## The question

Sah's preprint *A CPU Inside an LLM* ([arXiv 2611.26450](https://arxiv.org/abs/2611.26450), self-reported,
no code run here) compiles an exact `+ − ×` circuit into the weights of Granite 4.2 3B and Qwen 3.5 4B with
no training. On bare arithmetic it reports 15.7% → 97.1% (Granite) and 47.3% → 99.5% (Qwen). On 140 GSM8K
word problems it reports 68.6% → 70.7% and 71.4% → 72.9%: gains of 2.1 and 1.4 points on a sample whose
confidence interval is about ±8. The paper also says its trigger fires only on a bare `a op b =` and
abstains on `$` prefixes, chains and parentheses (`3 dozen * $68 = $204` never fired).

So there are two readings of the small GSM8K gain. Either the calculator rarely fires on what the model
actually writes, and a wider trigger would help; or arithmetic is not what these models get wrong on word
problems, and no calculator of any kind would help. Step 0 separates them without building anything:

> Give base Qwen 3.5 4B a **perfect** calculator on every equation it writes in its chain-of-thought,
> whatever the format. How many more GSM8K test problems does it get right?

That number is an upper bound on what an in-weights calculator can add on this task. It is the gate for
the rest of the experiment (reproducing the graft, widening its trigger, a paired end-to-end test).

**Gate:** if the oracle gain over base is under about 3 points, stop and write it up.

## Prediction, logged before running

Written 2026-12-13, before any generation existed (Muninn memory `5e102f0b`):

| claim | probability |
|---|---|
| The oracle gain over base accuracy is **3 points or less** (the gate fails, the experiment stops) | **65%** |

Reasons at the time: Sah's own gains are 1.4 and 2.1 points, and an earlier measurement on a smaller model
here found its failures were in format and routing, not computation.

## Method

**Generation (`gen_job.py`, Kaggle T4 x2).** Base `Qwen/Qwen3.5-4B`, no graft, no tools, thinking mode
off, fp16. All 1,319 GSM8K test problems. Prompt: *Solve the following math problem step by step. End your
response with a line of the form "Final answer: \<number\>".* followed by the question. Greedy decoding, up
to 2,048 new tokens. One worker per GPU; each appends every problem's full generation to
`generations_w<k>.jsonl` after each batch, so a failed run keeps what it finished. `ibm-granite/granite-4.2-3b`
is the fallback only if Qwen fails to load or fails a sanity question; `meta.json` records which model ran.

The prompt does not ask for equations in any particular form. What the model writes unprompted is the
thing being measured; asking for a canonical `a op b =` is a later step.

**Analysis (`analyze.py`, CPU, no dependencies).**

- **(a) Base accuracy.** The number on the model's "Final answer:" line (falling back to `\boxed{}`,
  "answer is", then the last number in the text; the report counts each) against the reference.
- **(b) Oracle-router accuracy.** Every equation in the generation is parsed and re-evaluated exactly with
  Python `Fraction`s. Where the model's stated result is wrong, the right value replaces it; every later
  equation that uses the wrong value as an operand is recomputed with the correction, and so on into the
  final answer. A stated result that is the true value rounded or truncated to its own precision
  (`10 / 3 ≈ 3.33`) counts as right and is not replaced.
- **(c) Slip or setup.** Each wrong answer is an *arithmetic slip* if at least one of its equations is wrong
  for the operands as written, and a *wrong setup* otherwise. Slips are split into rescued (the oracle
  answer is right) and not rescued; setups are split into those with correct equations and those with no
  equation to audit. "Base plus every wrong answer with a slip" is reported as a looser upper bound.
- **Equation coverage.** The extractor reads `$` and other currency prefixes, thousands commas, decimals,
  percents (`20% of 150`), units after a quantity (`3 dozen`, `60 miles / 1.5 hours`), `+ − × ÷ / * x ^`,
  the words plus, minus, times, "divided by", parentheses, LaTeX (`\frac`, `\times`, `\text`), chained
  operations (`204 + 160 + 330`), chained equalities (`2 * 3 + 4 = 6 + 4 = 10`) and an expression whose
  result is stated on a later line (`Remaining eggs = 16 - 7` then `Remaining eggs = 9`). The report counts
  the emitted equations in each category and the slips in each. `sah_proxy` marks equations in the one
  form Sah's trigger is described as accepting (two plain integers of at most six digits, ASCII `+`, `-`
  or `*`, nothing attached to either operand, not part of a chain, no LaTeX on the line).
  `sah_proxy_ignoring_math_delimiters` is the same but allows `$...$` or `\(...\)` around the equation.
  Both are this script's reading of the paper's description, not the paper's trigger.

`python3 analyze.py --self-test` runs 25 extractor cases and the 10-problem fixture in `fixture/fixture.json`
(synthetic problems written for the test, with expected scores per problem and in total).

## Checks made before the full run

- **The extractor against GSM8K's own reference solutions** (`analyze.py <generations> --references`, or
  any JSONL with `reference` and `gold`). Human-written, so every slip it reports is an extractor error
  or a dataset error. On all 1,319 test references: 4,310 equations found (the dataset annotates 4,282
  calculations), 9 flagged as slips (0.2%), and the oracle "breaks" 6 answers (0.45 points). One of the 9
  is real: test item 1024's reference reads `$32 - $20 = $300`. So the extractor's own noise is about
  half a point, in the direction of lowering the oracle's score.
- **A 48-problem smoke run** (Kaggle `austegard/wsp-calc-gsm-smoke`, first 48 test problems, 768-token
  cap, batch 8, 408 s end to end). Qwen 3.5 4B loaded in fp16 on a T4 and answered 46 of 48 (95.8%); the
  analysis found 209 equations and no slip, and both wrong answers were setup errors. Two generations hit
  the 768-token cap (the model re-checks its work at length), one of them losing its answer, so the full
  run allows 2,048. Of the 209 equations none was in the strict `sah_proxy` form and 17 were once maths
  delimiters are ignored: 90% sit inside LaTeX, 39% carry units, 22% a `$` prefix, 10% state the result
  on a later line. 48 problems is a pipeline check, not a result.

## What the oracle leaves out

- **It is a carry-forward, not a re-generation.** It assumes the model would have written the same later
  steps had an earlier result been corrected. A model continuing from a corrected number might do
  something else, in either direction.
- **Arithmetic done in prose is invisible.** "Half of 30 is 15, so the total is 20" has no equation to
  check. Such problems are counted (`no_equations`) and sit on the wrong-setup side, which understates
  slips. The share of problems with no parsed equation bounds how much.
- **Corrections travel by value.** A corrected `1100 → 1200` is applied wherever a later equation uses
  1100, even if that 1100 is a different quantity. The count of right answers the oracle breaks
  (`broken`) is the check on this and on parser errors.
- **Leading text can be read as part of an equation** (`In 2020 - 5 * 3 = 16`). When the longest reading
  disagrees with the stated result and a shorter one agrees, the shorter is used; the report counts these.

## Run it

```bash
# from the hub checkout (claude-workspace); see its docs/kaggle.md
scripts/kaggle_job.py push wsp-calc-gsm-step0 ../experiments/wsp-calc-gsm/gen_job.py --accel gpu --internet
scripts/kaggle_job.py status wsp-calc-gsm-step0
scripts/kaggle_job.py pull wsp-calc-gsm-step0 ../experiments/wsp-calc-gsm/generations/

# then, here
python3 analyze.py generations/generations_w*.jsonl --out results/step0.json --show 15
```

| file | what |
|---|---|
| `gen_job.py` | the Kaggle job: base-model generations, one JSON line per problem |
| `analyze.py` | scoring, oracle router, slip/setup split, equation categories, `--self-test` |
| `fixture/fixture.json` | 10 synthetic problems with expected scores |
| `generations/` | the job's output, once pulled: `generations_w0.jsonl`, `generations_w1.jsonl`, `meta.json` |
| `results/step0.json` | the analysis output |

## Later steps, only if the gate passes

1. Reproduce Sah's graft, if the code is released.
2. Measure how many of the model's own equations the graft's trigger fires on, by category; widen the
   parser or prompt for the canonical form.
3. Paired comparison of base, graft and oracle router on at least 1,000 problems and on an
   arithmetic-heavy set, with language-retention and false-trigger checks.
