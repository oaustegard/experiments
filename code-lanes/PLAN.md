# code-lanes: generate many candidates in local Inkling lanes, filter by tests, let Claude fix only what fails

## Question

Claude hands a task and its tests to a local tool. The tool samples many solutions in Inkling 2 Mini lanes, runs
every candidate against the visible tests, and returns the best passing one (or the closest failure). Does this
solve as many tasks as a Claude agent working alone, while Claude spends far fewer tokens per solved task?

This mirrors `transcript-lanes`, where the lanes' output was the weak link. Here the filter is a compiler and a
test suite, not another model, so the usual failure (wrong answer with a real-looking quote) should not apply.
The open risk is different: a candidate that passes the visible tests and fails the requirement the tests did not
state (`inkling-lane-batching` Finding 3: thinking off passed 0 of 16 on an unstated quote rule).

## What earlier experiments established

- A 41-test Swift CLI was drafted in lanes, but a human or Claude fixed the CRLF bug and two test expectations;
  mutation testing killed 11 of 11 seeded mutants after two test fixes (`inkling-lane-batching` Finding 6).
- 16 samples of one splitter task: plain prompt passed everything in 0 of 16 at thinking off, 11 of 16 at low;
  stating the missing rule gave 8 of 16 and 12 of 16, at 857 and 2,685 tokens per passing sample.
- Reasoning is about 80% of tokens at thinking low (841 to 2,867 per lane); 6,000 is the working cap.
- Lanes scale to 64 with no knee, so 16 or 32 samples per task cost wall time, not throughput.
- Nothing yet compares lanes with Claude on the same code tasks. That is the gap.

## Tasks: 60, two kinds, fixed before any run

Python and Swift both run on this machine; use Python for the bulk (fast tests, no module-cache gotchas) and
Swift for a minority so the earlier Swift results are not the only language.

1. **40 spec tasks, Python.** Short function or small module with a written spec. Source: write them fresh in
   this repo from the spec style of the splitter task (a function plus a handful of cases). Do not use
   HumanEval or MBPP: a 2026 model may have seen them, and a fresh set avoids contamination at no cost.
   Range: string and parsing (CSV, ISO dates, semver, glob), data structures (LRU, interval merge, trie),
   arithmetic edge cases (rounding, overflow, empty input).
2. **10 hidden-requirement tasks, Python.** Same shape, but the spec leaves one rule to convention (as the
   splitter did with a quote inside an unquoted field). The hidden tests encode that rule; the visible tests do
   not exercise it. This is where "passes visible tests" and "correct" come apart.
3. **10 Swift tasks.** Function plus `swiftc`-compiled harness, as `splitter/harness/main.swift`.

Each task directory holds: `spec.md`, `visible_tests` (6 to 10 cases, shown to every arm), `hidden_tests`
(15 to 30 cases, never shown). Hidden tests are written first, by a different Claude session from the one that
writes the visible tests and the spec, and are checked against a reference solution before use. Validate each
harness against two known-good and two known-bad solutions (the earlier harness check).

All tasks and tests are public (no private data), so they are committed.

## Arms

| arm | generation | filter | repair | final answer |
|---|---|---|---|---|
| `claude-solo` | Sonnet, spec and visible tests, may run the visible tests (up to 3 rounds) | visible tests | itself | the last version |
| `lanes-only` | N Inkling lanes, thinking low, one seed per lane | visible tests, pick any passer; if none, the one passing the most | none | the pick |
| `lanes-fix` | as `lanes-only` | as `lanes-only` | Sonnet gets the spec, visible tests and the closest candidate with its failures, one round | the repaired version |
| `lanes-fix-4k` | as `lanes-fix`, but N = 4 | | | (cost curve; see below) |

N = 16 by default (matches the earlier 16-sample runs). Sweep N in {1, 4, 16, 32} on the lanes-only arm to find
where pass rate stops rising; this is the code analogue of the lane sweep. Thinking off is run at N = 16 as a
side arm, since the splitter showed it can fail systematically.

`claude-solo` is the baseline. A second baseline, `claude-solo-sonnet-lowest-effort`, controls for Claude simply
being told to be terse.

## Scoring

Score every arm's final answer on **hidden tests**, never the visible ones. A task is solved when the final
code compiles and passes all hidden tests. Report:

- tasks solved of 60, overall and by kind (spec, hidden-requirement, Swift), with paired per-task differences
  against `claude-solo` and bootstrap 95% CIs (as in `transcript-lanes`);
- **visible-pass but hidden-fail rate**: the share of final answers that pass the visible tests and fail a
  hidden one. This is the cost of the filter's blind spot, and the main risk;
- **Claude tokens per solved task** (input total, input payload above the fixed `claude -p` overhead of about
  3,535, and output, from `claude -p` usage), alongside lane tokens and wall time per task. This is the cost the
  design is meant to cut;
- pass rate versus N (1, 4, 16, 32), with the share of tasks where at least one lane passes the visible tests;
- how often Claude's repair breaks a candidate that was already visible-passing, and how often it fixes a
  hidden-requirement failure (it can only do that if the visible failures hint at it).

## Method

- Run under one exclusive GPU lease, as `transcript-lanes` did; check `python3 -m _lib.gpulease status` first.
  Run the `claude -p` arms outside the lease, after the GPU phase.
- Generation: `batch_samples` at temperature 1, top-p 0.95, top-k 64, `max_tokens` 6,000 at thinking low. The
  prompt is fixed before any run: the spec, the visible tests, and "Output only one code block". No per-task
  prompt tuning, no rewording after seeing failures. If a prompt must change, change it for all tasks and log it
  as a deviation.
- Each candidate runs in a temporary directory with a timeout and no network; the sandbox is the only isolation.
- Extract the code block with one fixed rule; a candidate with no extractable block counts as failed.
- Keep per-task counts, token counts and timings in `results/counts.json`. Candidate code is generated, not
  private, so it can go in `out/` or be committed; tasks and tests are committed.
- One run per arm (seed fixed). Say so; add repeats only if a difference is near the CI edge.

## Predictions (written before any run)

- P1. `claude-solo` solves at least 50 of 60.
- P2. `lanes-only` at N = 16 solves fewer than `claude-solo`, by at least 8 tasks, and most of the gap is the
  10 hidden-requirement tasks.
- P3. At least one of 16 lanes passes the visible tests on at least 90% of spec tasks, but the first passer
  also passes the hidden tests on only about 80% of those (a visible-pass but hidden-fail rate near 20%).
- P4. `lanes-fix` closes at least half of the gap to `claude-solo` while using under a quarter of its Claude
  tokens per solved task.
- P5. Pass rate rises from N = 1 to N = 4 to N = 16 and gains less than 3 tasks from 16 to 32.
- P6. Thinking off at N = 16 solves at least 5 fewer tasks than thinking low, with the gap concentrated in the
  hidden-requirement tasks.

## What would change the conclusion

- If `lanes-fix` matches `claude-solo` on hidden tests at a small fraction of the Claude tokens, the design works
  for tasks with strong tests, and the next step is the real workflow: tests written first by Claude, then
  lanes.
- If hidden-requirement tasks fail in lanes and Claude's repair cannot fix them because the visible tests give no
  hint, the filter is the limit, not the generator; the fix is better tests, not more lanes.
- If the lanes pass visible tests easily but hidden pass rate drops sharply, report that as the headline, as it
  is the same shape as the quote-filter finding.

## Scope and cost

Roughly 60 tasks, 16 lanes, a sweep to 32: 60 x (16 + 4 + 32) candidates at about 3,000 tokens is under 10M
generated tokens, a few hours on the M5 Max at 800 tok/s aggregate. Claude arms: 60 x 3 `claude -p` runs at
5K-20K tokens each. Task writing (60 tasks, tests, reference solutions, harness checks) is the larger effort.
