# model-router

Can a small trained model choose the Claude tier and reasoning effort for each Claude Code turn?

No: the hosted decision model Jev reads prompts better than any small model trained here (Haiku, Sonnet, Opus and Fable were the tiers). Short routine turns lose little when Opus runs them at low effort.

Started 2026-12-07, last updated 2026-12-21. Long tool-using turns are untested.

## Documents

- [`RESULTS.md`](RESULTS.md)
- [`PLAN.md`](PLAN.md): handoff plan and task list
- [`rubric.md`](rubric.md)

More in the repo [index](../README.md#index).
