# freehand-ablation — stock Claude Code vs FreeHand's prompt and one Bash tool

**Date**: 2026-12-04. **Model**: `claude-opus-5-5`, `--effort high`, identical in
both arms. **Pre-registration**: [`PLAN.md`](PLAN.md). **Raw runs**:
`results/runs.jsonl` (72 runs), summary in `results/summary.json`.

Prompted by Microsoft's [FreeHand](https://github.com/microsoft/FreeHand)
(arXiv 2612.02442), which reports that a frontier model scores higher at lower
cost with a ~200-word prompt and a single `bash` tool than inside first-party
harnesses. Both arms here run `claude -p`. `stock` keeps Claude Code's system
prompt and its 36 default tools; `bare` gets FreeHand's prompt (`bare_prompt.md`)
and Bash only. 12 hard Aider Polyglot exercises, 3 replicates per arm, graded
from a pristine tree.

## Result

Pass rates tied. `bare` was cheaper in every one of the 36 pairs.

| | stock | bare | paired, bare vs stock |
|---|---|---|---|
| passed | **34/36** | **34/36** | 1 stock-only, 1 bare-only; McNemar p = 1.0 |
| total cost | $5.43 | $3.28 (−40%) | bare cheaper 36/36; sign p = 2.9e-11 |
| median cost per run | $0.126 | $0.072 | |
| output tokens, total | 106,203 | 89,004 (−16%) | bare fewer 29/36; sign p = 0.0003 |
| turns, total | 134 | 124 | bare fewer 9, more 3, tied 24; p = 0.15 |
| wall time, total | 1,102 s | 901 s (−18%) | bare faster 30/35; p = 2e-5 |
| cache-read tokens | 2.80 M | 0.49 M | |
| cache-write tokens | 343 k | 175 k | |

The pre-registered ceiling stop fired: both arms passed ≥ 34/36, so pass rate does
not discriminate on this task set, and the comparison is cost and time.

## Where the cost difference comes from

Most of it is the size of the system prompt. Weighting tokens by Anthropic's
price ratios (cache read 0.1×, 1-hour cache write 2×, output 5× the input
price), the stock-minus-bare gap splits about 87% cache reads and writes, which
is the larger prompt and tool list re-sent every turn, and 13% output tokens.

The output-token difference is behavioural and small: `stock` produced 16% more
output for the same number of turns. Turn counts did not differ.

`stock` offered 36 tools and the model used two: 97 Bash calls and one Write.
It never called Read or Edit. On these tasks the extra tools cost tokens on every
turn and were not used.

## Failures

All four failures are on two exercises, and three of them are the same spec
ambiguity:

- `go/poker`, 1 stock and 2 bare: `BestHand` accepts a hand with an `H` or `♥`
  suit where the suite expects an error (the exercise uses `♡`). The hidden test
  decides; the instructions do not say which glyphs are invalid.
- `go/robot-simulator`, 1 stock: an undefined command emitted two error messages
  where the suite wants one.

Opus 5 failed all 12 of these exercises single-shot in `../harness-bench`. With a
shell and the ability to write its own tests, Opus 5.5 passes 34 of 36 runs in
either harness.

## Limits

- **Ceiling.** 34/36 in both arms. This shows the stripped harness loses nothing
  on these tasks; it cannot show whether it gains anything on harder ones, which
  is FreeHand's headline claim (+5.1 points).
- **Not FreeHand.** No per-turn meter of context, cost and time, no editable
  context file, and Claude Code's own Bash tool description and timeouts remain.
  This tests stripping the prompt and tools inside Claude Code's loop.
- **Short tasks.** Median 3 turns. Fixed prompt overhead dominates cost at this
  length; on long tasks its share shrinks and the behavioural part grows.
- **Single-file coding exercises**, not Terminal-Bench. 12 tasks, 3 replicates.
- **Cost split** uses list-price ratios applied to the CLI's token counts, not a
  billing breakdown.
