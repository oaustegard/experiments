# freehand-ablation — pre-registration

**Date**: 2026-12-04. Written after a one-task smoke run (python/dot-dsl, both
arms passed) and before the sweep.

## Question

Microsoft's [FreeHand](https://github.com/microsoft/FreeHand) (arXiv 2612.02442)
claims that a frontier model does better with less harness: a ~200-word system
prompt and one `bash` tool beat first-party harnesses by 5.1 points at 49% lower
cost on its benchmarks. Holding the model fixed, does stripping Claude Code down to
FreeHand's prompt and a single Bash tool change pass rate or cost?

This tests the harness thesis inside Claude Code's own loop. It does not run
FreeHand itself.

## Arms

Both arms: `claude -p`, `claude-opus-5-5`, `--effort high`, `--setting-sources ""`,
`--strict-mcp-config`, `--permission-mode bypassPermissions`, `CLAUDE_CODE_PLUGIN_DIRS`
unset (no local mods), working directory under `/tmp` (no CLAUDE.md, no repo above).
Same user prompt.

| arm | system prompt | tools offered |
|---|---|---|
| `stock` | Claude Code's default | 36 (Bash, Read, Edit, Write, Task, Skill, WebSearch, ...) |
| `bare` | FreeHand's `prompt.md`, adapted (`bare_prompt.md`) | Bash only |

`bare_prompt.md` is FreeHand's prompt (MIT, © Microsoft) with two passages cut,
because Claude Code cannot honour them: the editable transcript file, and the
per-turn status line of context size, cost and time.

What stays Claude Code's in the `bare` arm: the Bash tool's own description, the
CLI's preamble, its 2-minute default / 10-minute maximum command timeout, and
auto-compaction (never reached on tasks this size).

## Tasks

`tasks.json`: 12 Aider Polyglot exercises (2 python, 6 go, 4 rust). Eleven are the
exercises Opus 5 failed single-shot in `../harness-bench` (full run, 182/203),
minus `go/hexadecimal` and `go/trinary`, whose stubs cannot compile against their
suites. The twelfth is `go/zebra-puzzle`, which no arm solved at Haiku 4.5. All 12
were certified there (reference PASS, stub FAIL).

The agent gets the exercise directory without tests or `.meta`, is told a hidden
suite will run with the language's test command, and may run anything. Grading
rebuilds a pristine tree and overlays only the declared solution files (the
`harness-bench` grader), so editing or writing tests cannot score.

## Replicates

3 per task per arm: 36 paired runs. Arm order shuffled per pair with a fixed seed.
Concurrency 3.

## Metrics

- Pass rate per arm; paired exact McNemar over the 36 pairs.
- Cost per run (`total_cost_usd` from the CLI); paired sign test on which arm was cheaper.
- Turns, wall time, output tokens, tool calls.

## Pre-registered expectations and stops

- **Ceiling.** With tool access these tasks may be easy for Opus 5.5 (the smoke
  task, failed single-shot by Opus 5, passed in both arms). If both arms pass
  ≥ 34/36, pass rate does not discriminate, and the result is cost and time only.
- **Cost confound.** `stock` carries ~20k more system-prompt tokens per turn (smoke:
  58.7k cache reads against 8.8k over 3 turns). A `bare` cost advantage is expected
  from that alone. Report it split: prompt overhead (cache read + write) versus
  behaviour (output tokens, turns).
- **Null.** If the harness does not matter, pass rates are equal within McNemar
  noise and output tokens and turns do not differ by sign test.

## Limits known in advance

- Not FreeHand: no per-turn meter, no editable context, Claude Code's Bash tool.
- Not Terminal-Bench: single-file coding exercises, not multi-step terminal tasks.
- The grader and the agents run Exercism test code outside `scripts/jail.sh`: the
  agents need the model API, and the Rust toolchain under `/root` is unreadable to
  the jail's `nobody` user. Same exposure as `../harness-bench`.
