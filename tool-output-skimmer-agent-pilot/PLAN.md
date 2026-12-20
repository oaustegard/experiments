# tool-output-skimmer-agent-pilot — plan

## Question

Paper-watch feedback (2026-12-19) on tool-output-skimmer: ship the skimmer only if it beats a flat
output-length cap on agent-run cost at equal solve rate, per HarnessTax (arXiv 2612.05657): a flat
2,000-token tool-output cap alone cut cost 14-26% with no detectable success change.

## Design

A synthetic one-bug repo (`base/`: `calc/stats.py`'s `median` picks the wrong index on even-length
inputs; `tests/test_median.py`, 120 parametrized cases against `statistics.median`, 45 fail) and a
minimal MCP tool server (`run/mcp_tos.py`, stdio JSON-RPC, one `run` tool shelling out to `bash -lc`)
with three output policies selected by `ARM` env: `uncapped` (full output), `cap` (head-only flat
truncation at `TOS_BUDGET` characters, default 7,000), `skim` (keep the skimmer's highest-scoring
lines, original order, within the same budget; needs the int8 ONNX model from `tool-output-skimmer`).
Claude Code's built-in Bash is disabled (`--tools ""`, `--mcp-config` pointing only at `mcp_tos.py`),
so the arm's policy can't be bypassed by a call outside the tool.

## Status (2026-12-20)

Pilot run: 30 runs, three arms at budgets of 7,000 and 2,000 characters, five runs each; see RESULTS.md. The launcher
is `run/pilot.py`; solved means pytest exits 0 afterwards with the test file byte-identical.

## Next

- A fixture whose natural outputs exceed the budget, so the policies fire on most calls: a larger repository with a
  long test log, long source files or build output, and a bug that needs reading them.
- Give the skimmer the agent's last message as well as the command, as in training; the MCP tool does not see it, so
  this needs a hook or a proxy in front of the tool.
- Repeats sized from the noise floor measured here (cost SD about $0.0003-0.0014 per run at 7,000).
