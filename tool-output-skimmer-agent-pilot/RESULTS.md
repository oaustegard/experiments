# tool-output-skimmer-agent-pilot — results

A coding agent reads the output of every command it runs. `tool-output-skimmer` trained a small model, the
skimmer, that scores which lines of that output the agent needs, so the rest can be hidden. HarnessTax (arXiv
2612.05657), a study of what agent harnesses cost, found that simply cutting every tool output to its first 2,000
tokens lowered an agent's cost by 14-26% with no detectable change in how often it solved its task. The skimmer is
worth keeping only if it beats that flat cap. This pilot gives an agent one shell tool whose output passes through
one of three policies (arms): returned in full (uncapped), cut to its first N characters (capped), or with the
skimmer's lowest-scoring lines hidden until it fits in N characters (skimmed). N is the budget.

## Answer

Does the skimmer save an agent more money than a flat cap, at the same solve rate? Not answered yet: this fixture
cannot separate the three policies. On a one-bug repository a Claude Code agent (Sonnet) solved all 30 runs.
<!-- @evidence[[results/summary.json#solved]] -->
A run cost about $0.017.
It kept its own outputs small by piping through `tail -30`, so no output in any run passed 2,404 characters.
<!-- @evidence[[results/summary.json#cells.b7000/uncapped.max_raw_chars]] -->
A 7,000-character budget therefore never cut anything. At a 2,000-character budget the cap and the skimmer each
cut one call per run, and the mean cost per run was $0.0168 uncapped, $0.0162 capped and $0.0145 skimmed.
<!-- @evidence[[results/summary.json#cells.b2000/skim.cost_usd_mean]] -->
That 10% gap over the cap is five runs of one task, and it comes with 4 of the 5 skimmed runs taking one fewer
tool call; why they did is not established. The full run needs a fixture whose natural outputs exceed the budget
(large test logs, long files, build output); the harness here is ready for one.

## Findings

1. Every run solved the task, so solve rate cannot discriminate the arms on this fixture (Round 1).
   Across three policies and two budgets, 30 of 30 runs solved it. <!-- @evidence[[results/summary.json#solved]] -->
2. The agent truncates for itself. Its first command in every run was `python3 -m pytest -q 2>&1 | tail -30; ls`,
   and no output passed 2,404 characters, against 25,411 for a plain `python3 -m pytest -q` (Round 1).
   <!-- @evidence[[results/summary.json#cells.b2000/cap.max_raw_chars]] -->
   A cap of 7,000 characters (about the 2,000 tokens HarnessTax used) cut 0 calls in 5 runs (Round 1).
   <!-- @evidence[[results/summary.json#cells.b7000/cap.bound_calls]] -->
3. Where the skimmer fired it may have saved a turn: 4 of 5 skimmed runs at the 2,000 budget used 3 tool calls,
   <!-- @evidence[[results/summary.json#three_call_runs.b2000/skim]] -->
   against 0 of the other 25 runs, and their mean cost was $0.0145 against $0.0162 for the cap. The cap had cut the
   test summary and a directory listing that the skimmer kept. That is one cut call per run on one task: a reason
   to run the full test, not a result (Round 1).
4. Most of a run's cost is the fixed start of the conversation (system prompt and tool definitions), which the
   model re-reads from cache on every turn: a run read 14-19k tokens from cache and wrote 400-570 output tokens
   (Round 1, `results/summary.json` runs). Trimming a few hundred characters of tool output changes little by
   comparison; one turn fewer skips one of those re-reads.
5. The 30 clean runs cost $0.49 in reported API cost (Round 1). <!-- @evidence[[results/summary.json#total_cost_usd]] -->

## Method

- **Fixture.** `base/`: `calc/stats.py`'s `median` returns the upper middle element on even-length input;
  `tests/test_median.py` checks it against `statistics.median` on 120 random lists (45 fail).
- **Agent.** `claude -p` (Claude Code 2.1.353, `--model sonnet`), built-in tools off (`--tools ""`), one MCP
  server (`--strict-mcp-config`), skills and slash commands off, no user settings and no `CLAUDE_CODE_PLUGIN_DIRS`,
  cwd a fresh copy of `base/` in a temp directory, at most 40 turns. Prompt: fix the library so
  `python3 -m pytest -q` passes, without changing the tests.
- **Arms.** `run/mcp_tos.py` exposes one tool, `run`, which runs a shell command and returns stdout, stderr and the
  exit code. `uncapped` returns everything; `cap` returns the first `TOS_BUDGET` characters and a truncation note;
  `skim` keeps the lines the int8 skimmer (`tool-output-skimmer`, `run/fetch_models.sh`) scores highest, in their
  original order, within the same budget, counting the `[... N lines hidden ...]` markers it inserts, and always keeps the exit-code line. The
  skimmer's query is the command alone (it was trained on the agent's last message plus the command).
- **Budgets.** 7,000 and 2,000 characters, five runs per arm and budget, arms interleaved.
- **Measures.** Solved: pytest exits 0 afterwards and the test file is byte-identical. Cost: `total_cost_usd` from
  the JSON result. Per call: raw and returned characters (`runs/*.tools.jsonl`, not committed).
  `results/summary.json` has the per-cell means and every run without its call log.

## Log

### Round 0: first pilot, one run per arm (2026-12-20)

Three runs at a 7,000 budget, all solved, $0.034-0.041 each, largest output 3,415 characters, so no policy fired.
Two leaks showed up in the call logs: the agent `cd`'d to the parent directory and read `mcp.json`, which named its
arm, and the shell it ran inherited `ARM` and `TOS_BUDGET`. The config now lives in a separate temp directory, the
agent's cwd is the repository copy, and the tool strips those variables. These runs (in `runs/pilot0/`, not
committed) are excluded.

A second batch was stopped after 11 runs: the headless children loaded the local Claude Code extensions
(mods) that `CLAUDE_CODE_PLUGIN_DIRS` in user settings points at. One of them changes reasoning effort per turn, and
in a test call it appended a note saying so to the reply. `pilot.py` now drops that variable and runs with
`--setting-sources local`. Those runs ($0.28) are excluded.

### Round 1: three arms at two budgets, five runs each (2026-12-20)

| budget | arm | solved | cost per run | tool calls | calls cut | chars returned per run |
|---|---|---|---|---|---|---|
| 7,000 | uncapped | 5/5 | $0.0173 | 4.0 | 0 | 3,248 |
| 7,000 | cap | 5/5 | $0.0168 | 4.0 | 0 | 3,256 |
| 7,000 | skim | 5/5 | $0.0167 | 4.0 | 0 | 3,238 |
| 2,000 | uncapped | 5/5 | $0.0168 | 4.0 | 0 (5 over budget) | 3,268 |
| 2,000 | cap | 5/5 | $0.0162 | 4.0 | 5 | 2,853 |
| 2,000 | skim | 5/5 | $0.0145 | 3.2 | 5 | 2,477 |

Every run began with the same command, `python3 -m pytest -q 2>&1 | tail -30; ls`, whose output (2,404
characters) was the only one over 2,000. Its exit code is `ls`'s, so no arm saw the tests' non-zero exit. The cap
kept the first 2,000 characters and cut the last five FAILED lines, the `45 failed, 75 passed` summary and the `ls`
listing; the skimmer returned 1,606 characters that kept the summary and the listing and hid 13 FAILED lines from
the middle. Four of the five skimmed runs then read the function with `grep -A15` in the same call as other
lookups and fixed it; most other runs listed files and then ran a separate `cat calc/stats.py` (two also used
`grep -A`, still in four calls). The uncapped runs saw the whole output and still took four calls, so the
skimmer's kept summary does not by itself explain the difference. At 7,000 the three arms are the same policy in
practice, and their spread ($0.0167-0.0173) is the noise floor.

Prediction before the run: the policies would fire on the full pytest log and cost would separate. Measured: the
agent never asked for the full log.
