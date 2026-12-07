# model-router: a trained router across the four Claude tiers

Oskar asked whether a small trained model can route Claude Code work between Haiku, Sonnet, Opus and Fable. Run 2026-12-07 by Muninn in a Claude Code on the web session, on Oskar's archive of his own sessions.

## Answer

No, with the labels that exist. On 270 held-out turns, a hand-written non-neural model and an Ettin-17m LoRA spike both pick the judged tier less often than always answering "Opus" (0.48 and 0.51 against 0.52). Jev, the decision model the two current advisors already call, reads the prompt better than either. Its own top pick scores 0.535, and a 13-weight logistic layer over its outputs scores 0.604 and halves the under-calls (0.233 to 0.114); the gain in exact matches is +0.069 with a 95% interval of -0.010 to +0.144.

Two checks limit what any of these numbers are worth. On 295 SWE-bench tasks where the outcome is known, no score computed from the issue text predicts which 39 tasks Haiku 5.5 failed. And turns judged to need only Haiku or Sonnet hold 8% of the archive's output tokens, so perfect routing downward would save about 4% against running everything on Opus.

One change is supported: the effort-escalator's firing rule misses most turns that needed high effort, and a one-line change to the rule raises recall from 0.28 to 0.46 at nearly the same precision.

## Data

`extract.py` reads the `transcripts` branch of `oaustegard/claude-workspace` and writes one record per human-typed prompt: 1,078 turns in 412 sessions, 2026-09-10 to 2026-12-07. Each record holds what a hook sees when the prompt arrives (the prompt, its position in the session, the previous exchange) and what the turn turned out to be (requests, tool calls, errors, output tokens, files edited, subagents, final reply, next prompt). The data is transcript-derived and is not in the repo.

Turns before 2026-11-20 are the training period (805 turns). Turns from that date on are the test period (270 turns). The split date was fixed before any model was scored, and every choice below was made on the training period.

## Labels

Opus 5.5 and Sonnet 5.5 each labelled every turn in hindsight, seeing the prompt and the outcome, through headless `claude -p` in batches of 8 (`label.py`, prompt in `rubric.md`). They labelled the tier the work needed, the effort it needed, its kind, and whether it ran into trouble. The model that ran the turn and the current advisors' own verdict lines were removed from what the judges saw.

| label | judges agree | within one level |
|---|---|---|
| tier (4 levels) | 0.772 | 0.997 |
| effort (4 levels) | 0.693 | 0.993 |
| kind (5 classes) | 0.789 | |
| trouble | 0.877 | |

Gold is the label both judges gave: 826 turns for tier, 202 of them in the test period. Models train on Opus's labels.

## Arms

All arms see only what is known when the prompt arrives.

- **Jev, top pick.** The model advisor's tier question and the effort-escalator's effort question, replayed with each hook's own state (`jev_baseline.py`).
- **Jev, advisor rule.** `model_advisor.floor_tier`: the strongest tier with P(that tier or above) ≥ 0.75.
- **Jev + calibrator.** A logistic model over Jev's 13 outputs (tier, scope, judgeable and effort probabilities), fit on the training period.
- **Non-neural.** Fifty-one counts and lexicon flags over the prompt and the session so far, alone and with word and character n-grams (`nonneural.py`).
- **Ettin spike.** Stock `jhu-clsp/ettin-encoder-17m`, frozen, with a rank-8 LoRA (245,761 trainable weights) in the decision format of `browser-decider` and `adapter-library`. It trains on five decisions per turn, three from the hindsight labels and two that distil Jev (`ettin.py`). The epoch with the lowest validation loss is scored; that was the third of 12 epochs, after which the spike overfits.
- **Haiku 5.5.** One call per turn at low effort, as a hook would make it (`haiku_foresight.py`).

## Tier on the held-out period

202 gold turns. Intervals are 95% bootstrap; the last column is a paired difference in exact matches against Jev's top pick.

| arm | exact | under-call | over-call | AUROC needs Opus | exact minus Jev |
|---|---|---|---|---|---|
| always the most common label (Opus) | 0.520 | 0.030 | 0.450 | | |
| Jev, top pick | 0.535 | 0.233 | 0.233 | 0.754 | |
| Jev, advisor rule | 0.450 | 0.431 | 0.119 | 0.630 | -0.084 [-0.149, -0.015] |
| Jev + calibrator | 0.604 | 0.114 | 0.282 | 0.796 | +0.069 [-0.010, +0.144] |
| Jev + calibrator + session history | 0.579 | 0.139 | 0.282 | 0.792 | +0.045 [-0.030, +0.119] |
| non-neural, counts and lexicons | 0.480 | 0.178 | 0.342 | 0.585 | -0.054 [-0.134, +0.015] |
| non-neural, with n-grams | 0.485 | 0.193 | 0.322 | 0.602 | -0.050 [-0.124, +0.025] |
| Ettin spike | 0.510 | 0.168 | 0.322 | 0.649 | -0.025 [-0.109, +0.064] |
| Ettin + Jev, calibrated on validation | 0.599 | 0.114 | 0.287 | 0.794 | +0.064 [-0.015, +0.134] |
| Haiku 5.5, top pick | 0.604 | 0.208 | 0.188 | 0.716 | +0.069 [-0.010, +0.144] |

The two models trained on 805 turns rank turns worse than either zero-shot reader. Adding the Ettin spike's outputs to Jev's changes nothing. The advisor's 0.75 rule is the worst arm: it under-calls 43% of turns.

In cross-validation on the training period the calibrator's gain was larger (0.546 to 0.651 exact). Session-history features and features of the turn's first 1 to 20 tool calls added nothing on top of Jev there. The one in-flight signal is that the turn is still running: 38% of all turns were judged to need high effort, 63% of turns that reached 10 tool calls, and 77% of those that reached 20. The judges saw the tool count, so that relation is partly built into the label.

## Effort

169 gold turns; 36% need high or xhigh by both judges.

| rule for raising a turn above the default | fires | precision | recall |
|---|---|---|---|
| escalator today: top level is not low and has p ≥ 0.8 | 0.130 | 0.773 | 0.279 |
| P(high) + P(xhigh) ≥ 0.8 | 0.225 | 0.737 | 0.459 |
| P(high) + P(xhigh) ≥ 0.5 | 0.432 | 0.616 | 0.738 |
| calibrated P(needs high) ≥ 0.7 | 0.237 | 0.700 | 0.459 |

The current rule asks one level to reach 0.8, so a turn Jev splits between high and xhigh does not fire. Summing the two levels fires on those turns and needs no trained weights. Jev's AUROC for "needs high or more" is 0.834; Haiku's pick gives 0.712 and the Ettin spike 0.688.

## The session-start decision

The model advisor acts once, on the first prompt, and the model then serves the whole session. `session_eval.py` scores that decision: from the first prompt, predict the strongest tier any turn of the session was judged to need. On the 92 sessions that started in the test period, always answering "Opus" is right 63% of the time, Jev's top pick 57% and the calibrator 55%. Jev's AUROC for picking out the 12 Fable-level sessions is 0.77, with an interval of 0.61 to 0.91.

## Outcome check on SWE-bench tasks

The labels above are judges' opinions. `swe-ladder` has outcomes: on 295 SWE-bench Verified tasks, Haiku 5.5 resolved 256 on its first attempt. `swe_eval.py` asks whether anything computed from the issue text scores the 39 failures higher.

| score | AUROC | 95% interval |
|---|---|---|
| repository (sympy or django) | 0.560 | 0.481 to 0.639 |
| issue length | 0.473 | 0.375 to 0.565 |
| Jev, expected tier | 0.564 | 0.465 to 0.659 |
| Jev + the calibrator above | 0.553 | 0.450 to 0.649 |
| logistic over Jev outputs, trained on the outcomes | 0.467 | 0.359 to 0.572 |
| word n-grams of the issue, trained on the outcomes | 0.525 | 0.417 to 0.622 |

Every interval includes 0.5. Jev's top pick is above Haiku for 293 of the 295 tasks; Haiku resolved 87% of them. Where a test decides correctness, the tier a reader assigns to a task says little about whether the cheap model will pass.

## Token share by tier

| tier Opus judged the turn to need | share of turns | share of output tokens |
|---|---|---|
| Haiku | 0.085 | 0.004 |
| Sonnet | 0.349 | 0.075 |
| Opus | 0.523 | 0.663 |
| Fable | 0.043 | 0.258 |

Pricing each turn's output tokens at list ratios (Haiku 0.1, Sonnet 2, Opus 4, Fable 10), a router that sent every turn to its judged tier but never above Opus would spend 0.958 of what always-Opus spends. The archive has 17 turns judged Opus-level that ran on Sonnet; the user corrected 18% of them against 11% of the 368 that ran on Opus, too few to separate.

## Recommendations

1. **Change the effort-escalator's rule** to fire on P(high) + P(xhigh). The weights of the calibrated version are in `results/test.json` under `escalate.calibrator`, though the plain sum does as well.
2. **Keep Jev as the reader.** Neither local model trained on 805 turns approaches it. Haiku 5.5 matches it on tier at $0.0003 and about 4 seconds a call and is the fallback when Jev is unavailable.
3. **Do not ship a first-prompt tier router yet.** Nothing beats the prior at session start, and the labels it would train on fail the outcome check.
4. **Collect outcomes.** A router that predicts success needs per-tier outcomes on this workload. The archive holds 1,424 subagent dispatches, 1,029 of them to Haiku; recording whether each result was accepted or redone would label the decision that carries the 100-fold price gap.

Published results point the same way: prompt-only routers sit within about a point of each other and well under the oracle, and the agentic-coding routers that beat the strongest single model used a signal the first prompt does not carry, such as a partial trajectory or a verifier.

## Limits

- Gold is two models' agreement. A judge sees the tool count and length of the turn, so "needed" follows "happened". The effort-advisor study of 2026-11-15 found hindsight judges and replays disagree about effort.
- A fresh reader of `rubric.md` found overlaps: "look up" appears under both chat and mechanical, "trouble" includes what "corrected" measures, and effort's "per step" is undefined. The file is left as the judges received it.
- One user, one seed for the Ettin spike, one split. Most tier differences have intervals that include zero.
- The session-start scores were read on the test period without a prior run on the training period; the arms and their settings were fixed beforehand.
- Cost shares use output tokens only.
- The SWE-bench check covers test-checked coding in two repositories, and Haiku against the rest. It says nothing about Opus against Fable.

## Costs

The hindsight labels cost $8.95 on Opus and $4.50 on Sonnet at list price, the Haiku reader $0.13, and the Jev arms took about 2,450 calls. The Ettin spike trained on 4 CPUs in 26 minutes.

## Files

- `extract.py`, `digest.py`: turns and the two views of a turn.
- `label.py`, `rubric.md`, `llm.py`: hindsight labels.
- `jev_baseline.py`, `incumbent.py`, `haiku_foresight.py`: zero-shot readers.
- `nonneural.py`, `feats.py`, `ettin.py`: trained arms.
- `devlib.py`: cross-validation on the training period.
- `evaluate.py`, `session_eval.py`, `swe_check.py`, `swe_eval.py`: the tables above, written to `results/`.
