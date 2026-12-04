# memory-log-replay — results

**Date**: 2026-12-04. **Model**: `claude-opus-5-5`, `--effort medium`, in all three arms.
**Pre-registration**: [`PLAN.md`](PLAN.md). **Counts**: [`results/summary.json`](results/summary.json).
Questions, answers and transcripts are private and not committed.

Muninn is Oskar's Claude assistant. It keeps two records of past work:

- **Memories:** about 5,000 short notes in a Turso database. A session writes them
  through the `remember` tool, from claude.ai conversations, hub sessions and scripts.
- **The transcript archive:** the full transcript of every session run in the
  `claude-workspace` hub (Claude Code on the web), 866 sessions since 2026-09-10.
  Conversations on claude.ai are not archived.

Each question was answered by `claude -p` with one Bash tool and a short prompt
listing the commands for its arm. There were three arms:

- **`recall`:** `tools/recall.py` searches memories.
- **`logs`:** `claude-workspace/scripts/sessions.py` searches and reads the archive
  through an SQLite full-text index.
- **`both`:** both sets of commands.

Sonnet wrote the 40 questions. Twenty came from archived sessions and twenty from
memories, one concrete fact each, phrased as Oskar might ask weeks later. Sonnet also
graded each answer against the reference answer as correct, partial (part of the
fact) or wrong. Only correct counts below. To rerun, use `python3 mlr.py sample`,
then `gen`, `index`, `run`, `judge` and `summary`. Data goes to a private directory
(see `mlr.py`).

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

Paired exact McNemar on correct answers. "8 to 0" means 8 questions only the first arm got right and 0 only the second:

- `both` vs `recall`: 8 to 0 on session questions (p = 0.008), 0 to 0 on memory questions.
- `logs` vs `recall`: 8 to 0 on session questions (p = 0.008), 0 to 7 on memory questions (p = 0.016).
- `both` vs `logs`: 0 to 0 on session questions, 7 to 0 on memory questions (p = 0.016).

## Misses by arm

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

Each run's Bash commands were checked for reaching outside its arm's tools: the
other arm's script, the transcript files, the index file, git, Turso or the
question file. Four `recall` runs matched. Each had grepped the file where
Claude Code saved that same run's recall output when it was too large to show
inline. No other source was involved, so no run reached outside its arm.

## Sonnet 5.5 on the same questions

Pre-registered as P5–P7 in `PLAN.md` before the run. Hatchery's article reports
that a distilled wiki helps Sonnet 5.5 on top of raw logs while Opus 5.5 does
better from the logs alone. Memories play the wiki's part here, so if the claim
carried over, Sonnet would lean on memories and get less from the transcripts.
It did not. Sonnet's results match Opus's within one question per cell, at about
half the cost. Counts: [`results/summary-sonnet.json`](results/summary-sonnet.json).

| correct (of 20) | recall | logs | both |
|---|---|---|---|
| session questions, Sonnet | 11 (+3 partial) | **20** | **20** |
| session questions, Opus | 12 (+5 partial) | **20** | **20** |
| memory questions, Sonnet | **20** | 12 (+1 partial) | **20** |
| memory questions, Opus | **20** | 13 (+2 partial) | **20** |
| run cost, Sonnet | $2.16 | $1.86 | $1.47 |
| run cost, Opus | $5.25 | $3.64 | $2.93 |

On session questions, Sonnet's `both` arm beat its `recall` arm 9 to 0 (p = 0.004),
against Opus's 8 to 0.

- **P5** (Sonnet's `logs` below Opus's 20/20 on session questions): **failed**, 20/20.
- **P6** (Sonnet gains less from `logs` over `recall` than Opus's 8 to 0): **failed**, 9 to 0.
- **P7** (Sonnet's `both` at least 5 above its `recall` on session questions): **held**, 20 vs 11.

The tier split does not show up here. The test sits at the ceiling: questions
name their project, the archive search is a few commands deep, and both models
find every session answer. Hatchery's benchmark needed many queries over an
unfamiliar database schema, which is where a model's search skill would show.
No Sonnet run was flagged by the audit. The same Sonnet grader graded both models.

## Limits

- **Ceiling.** `both` scored 40/40, so this cannot rank variants of the combined
  setup. Generated questions name their project, which makes the right session
  easy to find. Real questions are vaguer.
- The questions test recall of one stated fact. Judgment and transfer are untested.
- One run per question per arm, at medium effort; 20 per source. Two models.
- Sonnet wrote and graded the questions. The grading was not checked against a
  human.
- `tools/recall.py` calls `recall()` from the Python library most hub sessions use.
  The `recall` tool on Muninn's MCP server may rank results differently.

## Cost

Opus runs $11.82, Sonnet runs $5.49, question generation $4.20, grading $1.66. Total $23.17.
