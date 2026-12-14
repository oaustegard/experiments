# wsp-calc-gsm step 0: results

**Result (2026-12-14): step 0 stops the experiment at its gate. A perfect calculator would fix at most
1 of the 89 wrong answers Qwen 3.5 4B gives on GSM8K (0.08 points), against a gate of 3 points. The
model's errors are in reading the problem, not in arithmetic.**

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
| Oracle accuracy | 92.87% (1,225) |
| Oracle gain | −0.38 points, 95% interval [−0.76, −0.08]; 0 answers rescued, 5 broken |
| Wrong answers | 89, each read against GSM8K's reference solution by a second reader (below) |
| Wrong answers a calculator would fix | **0 purely arithmetic, 1 mixed with a setup error** (idx 162: `1.2^18 ≈ 15.40701`, true value 26.62; the answer is also wrong because it compounds where the problem says "20% of the original price") |
| Equations parsed | 5,613 (4.3 per problem); 8,856 of the 13,528 `=` signs in the generations sit in a parsed equation (65%) |
| Equations written in LaTeX (`\frac`, `$...$`, `\(...\)`) | 92.9% |
| Equations in the bare `a op b =` form that Sah's circuit switches on (`sah_proxy`, `analyze.py`'s reading of the paper) | 17 (0.3%); 600 (10.7%) if `$...$` and `\(...\)` delimiters are ignored. Either way the graft's trigger would rarely fire on this model's text |

A *rescued* answer is a wrong one that becomes right after the oracle's corrections; a *broken* answer is
a right one that becomes wrong.

Prediction: an oracle gain of 3 points or less, at 65% confidence. It held.

## The audit of the 89 wrong answers

A second reader (Fable, an Anthropic model, run as a subagent and given the question, gold answer, GSM8K reference solution and the
model's full generation) classified every wrong answer. Each piece of evidence is a verbatim quote from
the generation, checked by a short script that confirms each quote appears in the generation. The reader's file is `results/audit_verdicts.json`.

| cause | answers |
|---|---|
| Setup: misread quantity, compounding where the problem is linear, answered a different question | 56 |
| Gold or reference questionable: reference wrong (7), ambiguous wording (10), format mismatch (1) | 18 |
| Truncated: a "let's re-read" loop hit the 2,048-token limit | 14 |
| Slip and setup | 1 |
| Arithmetic slip alone | 0 |

13 setup verdicts and two gold verdicts (problem indices 187 and 1048) are judgment calls that could flip between setup and
the neighbouring category. None could flip to arithmetic.

## The negative gain is extractor noise

A perfect calculator cannot lower accuracy, so the −0.38 comes from the extractor misreading equations.
All 5 broken answers are misreads: `44 seniors = 24 × 44` (a word before the `=`), `400 = ((1)/(2))`
(a LaTeX fraction), `$10 × 6 = $6`, `00 pm - 3 hours = 2` (a clock time) and `350 ft ^2 × 4`. Running the
same extractor on GSM8K's human-written reference solutions gives the same noise floor: 5 broken of 1,319
and 6 flagged equations (stated result differs from the exact value) among 4,296.

## What the result supports

- **Headroom is small and it is not arithmetic.** At most 89 answers (6.75 points) can be gained by any
  means, and the audit puts the arithmetic share at 1 answer.
- **Sah's GSM8K gains (1.4 and 2.1 points, for Granite 4.2 3B and Qwen 3.5 4B) may reflect a weaker
  baseline.** Their unmodified models scored about 70%, so there were more wrong answers to fix. This run does
  not test their graft.
- **Not comparable with Sah's baseline.** Sah reports 71.4% for the unmodified Qwen 3.5 4B on a
  140-problem subset; this run scored 93.25% on the full test split with a different prompt. A graft has
  less room here than their numbers suggest.

## What it does not settle

- 35% of `=` signs were not parsed, so slips inside them are invisible to the oracle. The audit does not
  depend on the parse: the second reader read the whole generation.
- The audit is one reader. Its 13 borderline setup calls and 2 borderline gold calls are listed above.
- This tests Qwen 3.5 4B on GSM8K with one prompt. A weaker model (Sah's Granite 4.2 3B scores 15.7% on
  bare arithmetic) or a harder benchmark may have more arithmetic headroom.

## Next

The README's steps 1 to 3 (reproduce the graft, widen its trigger, compare base, graft and oracle) do not
follow: the gate needed about 40 answers and the audit found 1. If this is picked up again, the cheapest
test is the same oracle on a model that fails more often on arithmetic.
