# memory-log-replay — pre-registration

**Date**: 2026-12-04. Written before any question was generated or any arm run.

## Question

Muninn answers questions about past work from distilled memories: notes a session
chose to write to Turso, searched by `recall`. On 2026-12-04 the hub gained
`scripts/sessions.py`, an FTS5 index over every archived session transcript (866
sessions since 2026-09-10). Hatchery's "The bitter lesson for agent memory"
(2026-12-02) reports that an agent searching its own raw event log beats specialised
memory stores. At a fixed model, does adding the archive change how many past-work
questions Muninn answers correctly, and what does it cost?

## Arms

All arms: `claude -p`, `claude-opus-5-5`, `--effort medium`, `--setting-sources ""`,
`--strict-mcp-config`, `--tools Bash`, a short system prompt that lists the arm's
commands and asks for a one- or two-sentence answer or "not found" with a marked
guess. Working directory under `/tmp`, no CLAUDE.md above it. Same question text.

| arm | commands offered |
|---|---|
| `recall` | `tools/recall.py` (search memories, `--get` one memory), read-only, access tracking off |
| `logs` | `scripts/sessions.py --no-update` search, read, list, query over a copy of the index |
| `both` | both sets |

The `recall` arm is today's practice. `logs` is the article's design. `both` is
what Muninn now has.

The index copy excludes session `11dae2e7`, the session that built this experiment.

## Questions

40 questions, 20 from each source, sampled with seed 20261204 from sources dated
2026-09-10 to 2026-12-02:

- **session**: archived sessions with at least 2 user prompts and 30 indexed
  entries, stratified by month. Sonnet reads a rendering of the session and writes
  one question with a short answer about a concrete fact established there.
- **memory**: memories of type analysis, experience, decision, world or anomaly,
  at least 300 characters, not superseded, excluding zeitgeist, perch, reminder,
  news, journal and inbox tags. Sonnet writes one question from the memory text.

The generator oversamples 2x; the first 20 usable questions per source, in sample
order, are used. A source with no checkable fact yields no question.

Each source favours one arm by construction: session questions have their answer
in the archive and only sometimes in a memory; memory questions have it in a
memory, and in the archive only when the memory was written from a hub session.
Results are reported per source, never only pooled.

## Grading

Sonnet (`claude -p`, no tools) compares each answer with the generator's reference
answer: correct, partial or wrong. "Not found" is wrong; a marked guess that
matches is correct. Primary metric: correct count. Secondary: partial counted as
half.

Each run's Bash commands are audited for reaching outside its arm (the other arm's
tool, the transcript files, the index directly, git, Turso, the question file).
Flagged runs are reported and kept in the counts.

## Predictions

- **P1**: on session questions, `both` answers at least 5 more correctly than `recall`.
- **P2**: on memory questions, `both` is within 1 of `recall` (the archive does not
  distract).
- **P3**: `logs` alone is at least as good as `recall` on session questions and
  worse on memory questions.
- **P4**: `both` costs more per question than `recall`, with a median under twice
  `recall`'s.

## Statistics

Paired exact McNemar on correct, per source and pooled, for `both` vs `recall`,
`logs` vs `recall`, `both` vs `logs`. 20 per source detects only large
differences; a null within ±4 is not evidence of no effect.

## Data handling

Questions, answers, memory text and run transcripts come from private sources.
They stay in `$MLR_DATA` (default `<hub checkout>/.sessions/mlr`, gitignored,
private repository) and are not committed here. This directory gets the code and
aggregate counts only (`results/summary.json`).

## Limits known in advance

- One model, one effort, one run per question per arm.
- Generated questions, not questions Oskar actually asked. They test recall of a
  stated fact, not judgment or transfer.
- `tools/recall.py` uses the remembering skill's `recall()`, the path most hub
  sessions use; the Muninn MCP `recall` tool may rank differently.
- Only hub (CCotw) sessions are archived; facts from claude.ai conversations reach
  the `logs` arm only if a hub session repeated them.

## Second model: Sonnet 5.5 (added 2026-12-04, before its runs)

The Opus 5.5 run is done (`RESULTS.md`). Hatchery's article reports a split by
model tier: on Continual Learning Bench a distilled wiki on top of raw logs helped
Sonnet 5.5 (+0.227) and did nothing for Opus 5.5 (−0.011), and raw-log search
gains more from stronger models. Memories play the wiki's part here. Same 40
questions, same arms, prompts, grader and effort, with `MLR_MODEL=sonnet`
(`claude-sonnet-5-5`). Output goes beside the Opus files with a `-sonnet` suffix.

If the tier claim carries over:

- **P5**: Sonnet's `logs` arm answers fewer session questions than Opus's (20/20).
- **P6**: on session questions, Sonnet gains less from `logs` over `recall` than
  Opus did (Opus: 8 to 0).
- **P7**: Sonnet's `both` arm stays at least 5 above its `recall` arm on session
  questions. The archive still helps; it helps less.

If P5 and P6 both fail, the tier claim does not show up at this ceiling. The
grader is Sonnet in both runs, so it grades its own tier's answers here; the
reference answers keep that check narrow.
