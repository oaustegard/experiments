# model-router

Can a small trained model choose the Claude tier and reasoning effort for each Claude Code turn?

No: the hosted decision model Jev reads prompts better than any small model trained here (Haiku, Sonnet, Opus and Fable were the tiers). Routine turns lose little when Opus runs them at low effort: it solved 19 of 20 multi-step coding tasks, against 20 of 20 at high, for 26% less.

Started 2026-12-07, last updated 2026-12-22.

## Documents

- [`RESULTS.md`](RESULTS.md)
- [`PLAN.md`](PLAN.md): handoff plan and task list
- [`HANDOFF.md`](HANDOFF.md): running the Nemotron stand-in on a Mac
- [`rubric.md`](rubric.md)

More in the repo [index](../README.md#index).
