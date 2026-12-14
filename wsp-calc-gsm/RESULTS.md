# wsp-calc-gsm step 0: results

**Result (2026-12-14): the gate stops the experiment. A perfect calculator added nothing measurable
for Qwen 3.5 4B on GSM8K, but the equation reader that decides this has errors, so the size of the
ceiling is uncertain.** The question, prediction and method are in [README.md](README.md).

## What ran

The unmodified `Qwen/Qwen3.5-4B` (fp16, thinking mode off, greedy decoding, up to 2,048 new tokens)
solved all 1,319 GSM8K test problems on one Colab T4 in 6,887 s, with the prompt given in the README. The
generations are in `generations/generations_w0.jsonl`; `generations/meta.json` records the model and
versions. The scores are in `results/step0.json`, produced by `python3 analyze.py
generations/generations_w*.jsonl --out results/step0.json`.

## Numbers

| quantity | value |
|---|---|
| Base accuracy | **93.25%** (1,230 of 1,319) |
| Oracle accuracy (every parsed equation re-evaluated exactly, corrections carried forward) | 91.58% (1,208) |
| Oracle gain | **−1.67 points**, 95% interval [−2.43, −0.99]; 0 answers rescued, 22 broken |
| Upper bound: base plus every wrong answer containing a flagged equation | 94.01% (+0.76 points) |
| Wrong answers | 89: 10 contain an equation flagged as an arithmetic slip, 79 do not |
| Equations parsed | 5,717 (4.3 per problem); 8,973 of the 13,528 `=` signs were covered (66%) |
| Equations inside LaTeX | 92.9% |
| Equations in the bare `a op b =` form Sah's trigger accepts (`sah_proxy`) | 24 (0.4%); 618 (10.8%) if `$...$` and `\(...\)` delimiters are ignored |

Prediction: an oracle gain of 3 points or less, at 65% confidence. **It held**, though the gain came out
negative for a reason that is not about the model (next section).

## Why the negative gain is not a finding

The oracle replaces a stated result with the exact one wherever they differ. It "broke" 22 correct
answers because the extractor misread their equations. The flagged equations I read in 12 of those 22
looked like misreads, not model errors: a LaTeX fraction `\frac{1}{2}` read as `((1)/(2))` with a stray number
in front (`32 = ((1)/(2))`), and left-hand sides cut off (`45 + 5 = 2`, `21 - 3 = 2`). I did not check
each against its full generation. Of the 10 wrong answers with a flagged equation I read all 10: most are
misreads or rounding (`42,000 × 4.33 ≈ 181,950`), and I could not confirm any as the cause of the wrong
answer. On GSM8K's human-written reference solutions the same extractor flags 0.2% of equations, so
model-written LaTeX is where it fails.

## What the result supports

- **Headroom is small.** The model gets 93.25% right, so at most 89 answers (6.75 points) can be gained
  by any means. The parsed equations put the arithmetic share of that below 1 point: 79 of the 89 wrong
  answers contain no flagged equation at all.
- **The parsed evidence agrees with the prediction**, which was based on Sah's reported GSM8K gains
  (1.4 and 2.1 points) and an earlier finding that the failures of a small model were in format and
  routing, not computation.
- **Not comparable with Sah's baseline.** Sah reports 71.4% for the unmodified Qwen on a 140-problem
  subset; this run scored 93.25% on the full test split with a different prompt. The room a graft would
  have on this prompt is smaller than their numbers suggest.

## What it does not settle

- 34% of `=` signs were not parsed, so slips inside them are invisible, and a wrong answer with an
  unparsed slip counts as a wrong setup.
- Arithmetic done in prose, with no `=`, is invisible for the same reason.
- The measured gain depends on an extractor that misreads LaTeX, so the ceiling of +0.76 points is
  itself uncertain in both directions.

## What would settle it

The saved generations can be rescored on a CPU in minutes without a new run. Fix the extractor's
handling of LaTeX fractions and cut-off left-hand sides, then read all 89 wrong answers by hand or with
a second reader: the count of answers whose error is an arithmetic slip is the number step 0 asked for.
Steps 1 to 3 in the README follow only if that count is more than about 40 answers (3 points of 1,319).
