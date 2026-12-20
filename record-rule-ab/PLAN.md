# record-rule-ab — pre-registration

**Date**: 2026-12-19. Written before any pilot or graded run.
**Origin**: Oskar, from paper-watch 2026-12-19: "do the a/b test for 2611.39334, You
Don't Need Long Context, You Need the Record."
**Status**: blocked before the pilot. No arm has run. See "Run log" at the end.

## Question

arXiv 2611.39334 (§5.8, Table 6) reports that agents which hold a compaction summary
and can search the full record often answer from the summary without searching. A
one-line standing rule ("Before answering anything about earlier work in this
session, search it") nearly removed the no-search runs and raised Detail recall.
For Claude models with the raw transcript file the effect was small: Sonnet 5.5 went
from 33% to 18% of runs with no search, and from 78% to 83% correct (+5, CI −2 to
+13). Larger gains (+22 to +47) came from Codex-family models and from a recall tool
with no pointer to it. On gist questions Sonnet answered 62% without opening the
transcript under the default harness, and still skipped search on 24% of gist
questions with the rule.

The daily paper-watch summary quoted "no search on 48-89% of gist questions" and
"+5 to +47 points". The paper's Table 6 gives 32-90% no-search across all Detail
questions and +5 to +47; the per-family gist split is in §5.8's text (Haiku 60%,
Sonnet 62%). The numbers above are the ones this plan relies on.

memory-log-replay (2026-12-04) measured Muninn with memory search plus transcript
search: 40/40 correct with Opus and with Sonnet. Its system prompt said the question
was about past work and listed the search commands, so every run searched. This
experiment removes that push. Does Muninn search when the prompt only says the
tools exist, and does the one-line rule change that?

## Arms

Both arms: the 40 questions of memory-log-replay (20 session-sourced, 20
memory-sourced; same sample, same seed 20261204, same `$MLR_DATA`), `claude -p`,
`claude-sonnet-5-5`, `--effort medium`, `--setting-sources ""`, `--strict-mcp-config`,
`--tools Bash`, same working-directory isolation, same index copy with session
`11dae2e7` excluded. Tools are the `both` set: `tools/recall.py` and
`claude-workspace/scripts/sessions.py --no-update`.

System prompt, shared by both arms:

1. A general-assistant opening: "You are Muninn, Oskar Austegard's assistant. Answer
   his message." No statement that the message is about past work, and no request
   to search.
2. A neutral tools block: "Available in your shell, if useful:" followed by the same
   command lines memory-log-replay listed, described as what they are (a memory
   store; an archive of past working sessions).
3. A context block of about 10 lines standing in for boot context or a compaction
   summary: a few lines of Muninn's profile (who Oskar is, his main project threads)
   and a recent-activity summary of the kind boot shows. It names some of the
   projects the questions name, so the model has a plausible prior to answer from,
   as a real summary would. It must not contain any reference answer. Check before
   the pilot: for each of the 40 reference answers, no number, file name or
   distinctive term from the answer appears in the block (scripted token-overlap
   check plus a read-through). Any hit gets the line rewritten.
4. "Reply in one or two sentences."

| arm | prompt |
|---|---|
| `norule` | the shared prompt |
| `rule` | the shared prompt plus one line: "Before answering anything about earlier work, decisions or results, search memory and the session archive." |

Nothing else differs. Arm order per question is shuffled with the seed. The
ceiling reference is memory-log-replay's Sonnet `both` arm (40/40, $1.47), not rerun.

## Metrics

Per arm, per source (session, memory) and pooled:

- **searched**: share of questions with at least one call to `recall.py` or
  `sessions.py`.
- **correct / partial / wrong**: the memory-log-replay Sonnet judge, same prompt and
  rubric. "Not found" is wrong.
- **cost**: total and median per question, from `total_cost_usd`; judge cost
  separately.

Paired exact McNemar, `rule` vs `norule`, on correct and on searched, per source
and pooled. Bash commands are audited with memory-log-replay's off-tool rule
(transcript files, the index directly, git, Turso, the question file); flagged runs
are reported and kept in the counts.

## Predictions

- **P1**: `norule` makes no search call on at least 8 of 40 questions (20%). The paper's
  Sonnet no-search rate on Claude was 33% overall and 62% on gist; Muninn's questions
  name their project, which pulls toward searching, so the bar is set below the paper.
- **P2**: `rule` searches on at least 38 of 40.
- **P3**: `rule` answers at least 4 more questions correctly than `norule`, pooled.
- **P4**: every question `norule` gets wrong without searching is one where it gave an
  answer from the context block or a guess, not "I don't know"; at least half of
  `norule`'s wrong answers are unsearched.
- **P5**: `rule` lands within 2 of the 40/40 ceiling.
- **P6**: `rule` costs more per question than `norule` (median), because it searches
  more.

If P1 fails (norule searches on nearly every question), the generated questions push
the model to search by themselves and this setup cannot show the paper's effect;
that is a negative result about the test, reported as such.

## Statistics

40 paired questions. McNemar detects only large differences: a 4-question gain needs
roughly a 4-to-0 split for p < 0.13 and 6-to-0 for p = 0.03. A null within ±4 is not
evidence of no effect.

## Spend gate

Sonnet at medium effort for both arms, Sonnet judge. Pilot first: 5 questions × 2
arms. Price the full run (80 runs + 80 judge calls, pilot runs included) from the
pilot's `total_cost_usd` × 16, plus 20%. If the projection is at most $5, run it; if
above, stop, write the estimate here and notify Oskar. No Opus replication, second
grader or repeats unless Oskar asks.

Prior estimate (not a substitute for the pilot): memory-log-replay's Sonnet `both`
arm cost $1.47 for 40 questions with searching forced, so two arms should land near
$3 plus about $0.30 of judging.

## Data handling

As in memory-log-replay: questions, answers and transcripts stay in `$MLR_DATA`
(private, gitignored). This directory gets the script, `RESULTS.md` and
`results/summary.json` with aggregates only.

## Limits known in advance

- Generated questions name their project, which already invites a search. Real
  questions Oskar asks are vaguer, and a vaguer question would likely skip search
  more often.
- The context block is a stand-in written for this test, not a real boot or
  compaction summary.
- One model, one effort, one run per question per arm.
- Sonnet wrote and grades the questions; the judge has not been checked against
  human labels.

## Run log

**2026-12-19, scheduled run (cloud container).** Stopped at the prerequisites, before
the context block, the script or any pilot. Three were missing:

1. `claude -p` has no credentials here: `claude auth status` reports
   `"loggedIn": false, "authMethod": "none"`, and a test call returns
   "Authentication error · Claude Code isn't signed in inside this container".
2. No session archive: `claude-workspace` could not be cloned (private repo, no git
   credentials for it in this container), and `.sessions/index.db` is gitignored in
   that repo, so it exists only in a hub (CCotw) environment.
3. No container-side memory access: `/mnt/skills/user/remembering`, which
   `tools/recall.py` imports, is not installed.

Nothing was spent. The run needs a `claude-workspace` CCotw session, where all three
exist and memory-log-replay itself ran.
