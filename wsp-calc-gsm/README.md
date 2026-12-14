# wsp-calc-gsm: does a perfect calculator help a 3–4B model on word problems?

**Status (2026-12-14): done. Step 0, the first of the four stages below, stopped the experiment at its
gate.** The experiment asks whether a calculator compiled into a small language model's weights (as in Sah's
preprint, arXiv 2611.26450) would raise its accuracy on GSM8K, a set of grade-school math word problems. Step 0
bounds the answer from above with an *oracle*, a simulated perfect calculator that re-evaluates every equation
the unmodified model wrote. The gate: if the oracle raises accuracy by 3 points or less (about 40 of the 1,319
test problems), nothing further runs.

The model scored 93.25%. The oracle's measured gain was -0.38 points, which is the noise of the *extractor*
(the part of `analyze.py` that finds equations in the model's text and checks them). To avoid relying on the
extractor, a second reader (Fable, an Anthropic model, run as a subagent) classified all 89 wrong answers
from the full generations: 1 would be fixed by a calculator. [RESULTS.md](RESULTS.md) has the numbers and
caveats. This file holds the question, the prediction recorded before the run, and the method. `wsp` in the
name is weight-space programming: writing a model's weights by hand instead of training them.

## The question

GSM8K is a set of grade-school math word problems; 1,319 of them form its test split. Sah's preprint
*A CPU Inside an LLM* ([arXiv 2611.26450](https://arxiv.org/abs/2611.26450); self-reported, and this
experiment has not run its code) compiles an exact `+ − ×` circuit, called a graft, into the weights of
Granite 4.2 3B and Qwen 3.5 4B with no training. On bare arithmetic it reports 15.7% → 97.1% (Granite) and
47.3% → 99.5% (Qwen). On 140 GSM8K problems it reports 68.6% → 70.7% and 71.4% → 72.9%: gains of 2.1 and
1.4 points on a sample whose 95% confidence interval is about ±8 percentage points. The paper also says
the circuit's trigger, the pattern that switches it on, fires only on a bare `a op b =` and abstains on `$`
prefixes, chains and parentheses (`3 dozen * $68 = $204` never fired).

So there are two readings of the small GSM8K gain. Either the circuit rarely fires on what the model
actually writes, and a wider trigger would help; or arithmetic is not what these models get wrong on word
problems, and no calculator of any kind would help. Step 0 separates them without building the graft:

> Give the unmodified Qwen 3.5 4B a **perfect** calculator on every equation it writes in its
> chain-of-thought, whatever the format. How many more GSM8K test problems does it get right?

That number, the *oracle gain* (accuracy with the perfect calculator minus accuracy without it, in
percentage points), is an upper bound on what an in-weights calculator can add on this task. It gates the
later steps listed at the end.

**Gate:** if the oracle gain is 3 points or less, stop and write it up. Three points is about the size of
Sah's reported GSM8K gains (1.4 and 2.1), which a sample of this size cannot tell from zero.

## Prediction, recorded before running

Written 2026-12-13, before any generation existed, and stored in the author's memory store as `5e102f0b`
(not public). Claim: the oracle gain is **3 points or less**, so the gate stops the experiment. Confidence:
**65%**.

Reasons: Sah's own gains are 1.4 and 2.1 points, and an earlier experiment by the same author on Monad, a
small language model, found its failures were in output format and in routing operands to an exact
circuit, not in computation.

## Method

**Generation (`gen_job.py`, Kaggle T4 x2).** The unmodified `Qwen/Qwen3.5-4B` (no graft, no tools), with
Qwen's optional thinking mode off, in fp16. All 1,319 GSM8K test problems. Prompt: *Solve the following
math problem step by step. End your response with a line of the form "Final answer: \<number\>".* followed
by the question. Greedy decoding, up to 2,048 new tokens: the 48-problem trial run under Checks, which
capped output at 768 tokens, cut off two answers because the model re-checks its work at length. One
worker per GPU; each appends the full generation of each problem it handles to `generations_w<k>.jsonl`
after every batch, so a failed run keeps what it finished. `ibm-granite/granite-4.2-3b` is the fallback
only if Qwen fails to load or fails the sanity check in `gen_job.py`; `meta.json` records which model ran.

The prompt does not ask for equations in any particular form. What the model writes in whatever form it
chooses is the thing being measured; asking for the bare `a op b =` form is a later step.

**Analysis (`analyze.py`, CPU, no dependencies).**

- **(a) Base accuracy.** The number on the model's "Final answer:" line (falling back to `\boxed{}`,
  "answer is", then the last number in the text; the report counts how many answers came from each source)
  against the reference.
- **(b) Oracle accuracy** (the script prints it as "oracle-router"). Every equation in the generation is
  parsed and re-evaluated exactly with Python `Fraction`s. Where the model's stated result is wrong, the
  right value replaces it; every later equation that uses the wrong value as an operand is recomputed with
  the correction, and so on into the final answer. A stated result that is the true value rounded or
  truncated to its own precision (`10 / 3 ≈ 3.33`) counts as right and is not replaced. Answers the
  correction turns from right to wrong are counted as `broken`; they measure the extractor's errors.
- **(c) Slip or setup.** Each wrong answer is an *arithmetic slip* if at least one of its equations is wrong
  for the operands as written, and a *wrong setup* otherwise. Slips are split into rescued (the oracle
  answer is right) and not rescued; setups are split into those with correct equations and `no_equations`,
  those with no equation to audit. Base accuracy plus every wrong answer that contains a slip, as if all
  of them were rescued, is reported as a looser upper bound.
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

- **How much the extractor itself mis-scores.** Run `analyze.py --references` to audit GSM8K's own
  human-written reference solutions instead of generations, so every slip it reports is an extractor error
  or a dataset error. On all 1,319 test references it found 4,310 equations (the dataset annotates 4,282
  calculations) and flagged 9 as slips (0.2%); the correction turned 6 right answers wrong (`broken`,
  0.45 points). The extractor's own noise therefore lowers the measured oracle gain by up to about half a
  point.
- **A 48-problem trial run of the whole pipeline** (Kaggle `austegard/wsp-calc-gsm-smoke`, the first 48
  test problems, 768-token cap, batch of 8, 408 s in total), to confirm the job runs and to see what format
  the model writes equations in. Qwen 3.5 4B loaded in fp16 on a T4 and answered 46 of 48 (95.8%). The
  analysis found 209 equations and no slip, and both wrong answers were setup errors. None of the 209 was
  in the strict `sah_proxy` form; 17 (8%) were once `$...$` and `\(...\)` delimiters are ignored. Of the
  209: 90% sit inside LaTeX, 39% carry units, 22% have a `$` prefix, and 10% state the result on a later
  line. The extractor covered 330 of the 492 `=` signs in these generations; the rest are not audited.
  48 problems is a pipeline check, not a result.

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
# from the claude-workspace checkout (its docs/kaggle.md describes the Kaggle wrapper)
scripts/kaggle_job.py push wsp-calc-gsm-step0 ../experiments/wsp-calc-gsm/gen_job.py --accel gpu --internet
scripts/kaggle_job.py status wsp-calc-gsm-step0
scripts/kaggle_job.py pull wsp-calc-gsm-step0 ../experiments/wsp-calc-gsm/generations/

# then, from the wsp-calc-gsm/ directory of the experiments checkout
cd ../experiments/wsp-calc-gsm
python3 analyze.py generations/generations_w*.jsonl --out results/step0.json --show 15
```

The full job should take roughly 40 to 90 minutes (an estimate extrapolated from the trial run). The
report's `gain` line is the oracle gain, with a 95% interval; compare it with the 3-point gate.

| file | what |
|---|---|
| `gen_job.py` | the Kaggle job: base-model generations, one JSON line per problem |
| `analyze.py` | scoring, oracle accuracy, slip/setup split, equation categories, `--self-test` |
| `fixture/fixture.json` | 10 synthetic problems with expected scores |
| `generations/` | the job's output, once pulled: `generations_w0.jsonl`, `generations_w1.jsonl`, `meta.json` |
| `results/step0.json` | the analysis output |

## Later steps, only if the gate passes

1. Reproduce Sah's graft, if the code is released.
2. Measure how many of the model's own equations the graft's trigger fires on, by category; widen the
   parser, or prompt the model for the bare `a op b =` form.
3. Compare the unmodified model, the graft and the oracle on the same problems (at least 1,000, plus an
   arithmetic-heavy set), and check that accuracy on ordinary text is unchanged and that the circuit does
   not fire on text with no arithmetic.
