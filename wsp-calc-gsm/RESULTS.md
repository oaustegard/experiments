# wsp-calc-gsm step 0: results

**Result (2026-12-14): step 0 stops the experiment at its gate. A simulated perfect calculator added
nothing measurable for Qwen 3.5 4B on GSM8K, but the script that finds equations in the model's text
makes mistakes, so how large the true ceiling is remains uncertain.**

The question and method are in [README.md](README.md). In short: Sah's preprint
([arXiv 2611.26450](https://arxiv.org/abs/2611.26450)) compiles an exact `+ − ×` circuit (a *graft*) into
the weights of two small language models, and reports that it helps little on GSM8K, a set of
grade-school math word problems. Step 0 asks how much *any* calculator could help the unmodified model.
It answers with an *oracle*: a simulated perfect calculator that re-evaluates every equation the model
wrote and carries each correction through to the final answer. **Gate:** if the oracle gains 3 points or
less (about 40 of the 1,319 test problems), the experiment stops there.

## What ran

The unmodified `Qwen/Qwen3.5-4B` (fp16, thinking mode off, greedy decoding, up to 2,048 new tokens) solved
all 1,319 GSM8K test problems on one Colab T4 in 6,887 s. Each prompt asked for a step-by-step solution
ending in a line `Final answer: <number>`. The generations are in `generations/generations_w0.jsonl`, and
`generations/meta.json` records the model and library versions. `analyze.py` scored them with
`python3 analyze.py generations/generations_w*.jsonl --out results/step0.json`. The *extractor* is the
part of `analyze.py` that finds equations in the model's text and checks them.

## Numbers

| quantity | value |
|---|---|
| Base accuracy | **93.25%** (1,230 of 1,319) |
| Oracle accuracy | 91.58% (1,208) |
| Oracle gain | **−1.67 points**, 95% interval [−2.43, −0.99]; 0 answers rescued, 22 broken |
| Upper bound: base accuracy plus every wrong answer that contains a flagged equation | 94.01% (+0.76 points) |
| Wrong answers | 89: 10 contain a flagged equation, 79 do not |
| Equations parsed | 5,717 (4.3 per problem); 8,973 of the 13,528 `=` signs were covered (66%) |
| Equations written in LaTeX (`\frac`, `$...$`, `\(...\)`) | 92.9% |
| Equations in the bare `a op b =` form that Sah's circuit switches on (`sah_proxy`, this script's reading of the paper) | 24 (0.4%); 618 (10.8%) if `$...$` and `\(...\)` delimiters are ignored |

A *flagged* equation is one whose stated result differs from the exact value. A *rescued* answer is a wrong
one that becomes right after the oracle's corrections; a *broken* answer is a right one that becomes wrong.

Prediction: an oracle gain of 3 points or less, at 65% confidence. The prediction held, though the gain
came out negative for a reason that is not about the model (next section).

## Why the negative gain is not a finding

A perfect calculator cannot lower accuracy, so the −1.67 comes from the extractor misreading equations. In
12 of the 22 broken answers, the flagged equations looked like misreads, not model errors (the per-problem
equations are in `results/step0.json`): a LaTeX fraction `\frac{1}{2}` read as `((1)/(2))` with a stray
number in front (`32 = ((1)/(2))`), and left-hand sides cut off (`45 + 5 = 2`, `21 - 3 = 2`). Each was
read as written, not checked against its full generation. Of the 10 wrong answers with a flagged equation,
most are misreads or rounding (`42,000 × 4.33 ≈ 181,950`), and none could be confirmed as the cause of the
wrong answer. For comparison, the extractor flags 0.2% of equations in GSM8K's human-written reference
solutions, so model-written LaTeX is where it fails.

## What the result supports

- **Headroom is small.** The model gets 93.25% right, so at most 89 answers (6.75 points) can be gained by
  any means. The parsed equations put the arithmetic share of that below 1 point: 79 of the 89 wrong
  answers contain no flagged equation at all.
- **The parsed evidence agrees with the prediction.** The prediction rested on Sah's reported GSM8K gains
  (1.4 and 2.1 points) and on an earlier experiment by the same author on Monad, a small language model,
  whose failures were in output format and in routing operands to an exact circuit, not in arithmetic.
- **Not comparable with Sah's baseline.** Sah reports 71.4% for the unmodified Qwen 3.5 4B on a 140-problem
  subset; this run scored 93.25% on the full test split with a different prompt. A graft has less room
  here than their numbers suggest.

## What it does not settle

- 34% of `=` signs were not parsed, so slips inside them are invisible, and a wrong answer with an
  unparsed slip counts as a wrong setup.
- Arithmetic done in prose, with no `=`, is invisible for the same reason.
- The measured gain depends on an extractor that misreads LaTeX, so the ceiling of +0.76 points is itself
  uncertain in both directions.

## What would settle it

The saved generations can be rescored on a CPU in minutes without a new run. Fix the extractor's handling
of LaTeX fractions and cut-off left-hand sides, then read all 89 wrong answers by hand or with a second
reader. The number of those answers whose error is an arithmetic slip is what step 0 set out to measure.
The README's steps 1 to 3 (reproduce the graft, widen its trigger, compare base, graft and oracle) follow
only if that number exceeds the gate: about 40 answers, or 3 points.
