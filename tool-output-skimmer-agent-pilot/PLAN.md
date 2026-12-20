# tool-output-skimmer-agent-pilot — plan (in progress, not yet run)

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

## Not done yet

- No agent run under any arm. No cost, token or solve-rate numbers exist.
- `TOS_BUDGET` not chosen from real output sizes (test run was 25,411 chars for 45 failures).
- No MCP client/launcher script wiring `claude -p` to `mcp_tos.py` with a repo copy per arm.
- No repeat count, seed, or judge for "did it fix the bug" (exit code of a rerun is the obvious check).
