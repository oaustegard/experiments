# memory-log-replay — results

**Date**: 2026-12-04. **Model**: `claude-opus-5-5`, `--effort medium`, the same in every arm.
**Pre-registration**: [`PLAN.md`](PLAN.md). **Counts**: [`results/summary.json`](results/summary.json).
Questions, answers and transcripts are private and not committed.

Muninn answered 40 generated questions about past work three ways: with memory
search only (`recall`), with search over the archived session transcripts only
(`logs`, `claude-workspace/scripts/sessions.py`), or with both. Twenty questions
came from sessions and twenty from memories.

## Result

With both tools it answered all 40 correctly. Memory search alone answered 32 and
transcript search alone 33, and each missed what the other covered.

| correct (of 20) | recall | logs | both |
|---|---|---|---|
| session questions | 12 (+5 partial) | **20** | **20** |
| memory questions | **20** | 13 (+2 partial) | **20** |
| all 40 | 32 | 33 | **40** |
| run cost, total | $5.25 | $3.64 | $2.93 |
| median cost per question | $0.098 | $0.052 | $0.067 |

Paired exact McNemar on correct answers:

- `both` vs `recall`: 8 to 0 on session questions (p = 0.008), 0 to 0 on memory questions.
- `logs` vs `recall`: 8 to 0 on session questions (p = 0.008), 0 to 7 on memory questions (p = 0.016).
- `both` vs `logs`: 0 to 0 on session questions, 7 to 0 on memory questions (p = 0.016).

## What the misses were

- **`recall` on session questions:** 8 of 20 were not fully answered (5 partial, 3 wrong).
  These facts were said in a session and never written to a memory, or only a
  summary of them was. The `recall` arm also cost the most on these questions
  (median $0.217, 5 turns), because it searched again and again before giving up
  or guessing.
- **`logs` on memory questions:** 7 of 20 were not fully answered. None of the
  7 memories had been written from an archived session: they came from claude.ai
  conversations or scripts, which the archive does not hold. Of the 13 that `logs`
  answered, 11 also had no archived origin. It found those facts because a later
  hub session had discussed them.

## Predictions

- **P1** (`both` at least 5 above `recall` on session questions): **held**, 20 vs 12.
- **P2** (`both` within 1 of `recall` on memory questions): **held**, 20 vs 20.
- **P3** (`logs` at least as good as `recall` on session questions, worse on memory
  questions): **held**, 20 vs 12 and 13 vs 20.
- **P4** (`both` costs more per question than `recall`, under twice its median):
  **failed in the cheaper direction**. `both` cost less in total ($2.93 vs $5.25) and
  at the median ($0.067 vs $0.098). Transcript search ended the session-question
  searches early that recall prolonged.

## Audit

Four `recall` runs were flagged (s04, s08, s09, s14). Each grepped a tool-result
file that Claude Code had saved for that same run under `~/.claude/projects/`,
because the result was too large to show inline. That re-reads the run's own
recall output and reaches no other source, so these are false positives of the
audit pattern. No `logs` or `both` run was flagged.

## Limits

- **Ceiling.** `both` scored 40/40, so this cannot rank variants of the combined
  setup. Generated questions name their project, which makes the right session
  easy to find. Real questions are vaguer.
- The questions test recall of one stated fact. Judgment and transfer are untested.
- One run per question per arm at one model and effort; 20 per source.
- Sonnet wrote and graded the questions. The grading was not checked against a
  human.
- `tools/recall.py` calls the remembering skill's `recall()`. The Muninn MCP
  `recall` tool may rank differently.

## Cost

Runs $11.82, question generation $4.20, grading $0.83. Total $16.85.
