# Does the `reasoning-semiformally` skill help Haiku 5.5 review code edits?

`reasoning-semiformally` was one of our Claude skills (instruction files that Claude loads for a task). It gave Haiku a step-by-step procedure for
checking a patch: resolve each function call, trace an input, check callers, check edge cases, then give a verdict. This test compares it with a copy
that keeps only what its verdicts (BUGGY, CONCERNS, LIKELY_CORRECT, CORRECT) mean and how to write them, and with no skill at all.

## Answer

No benefit was found. On 8 tasks run 8 times each with Haiku 5.5 at `low` effort (the setting for how much the model thinks):

| Version | Tasks passed | Wrong calls on single edits | Cost a run |
|---|---|---|---|
| The skill (0.4.2) | 42/64 <!-- @evidence[[results.json#best.passed]] --> | 22 of 320 <!-- @evidence[[results.json#best.edit_errors]] --> | $0.0134 <!-- @evidence[[results.json#best.cost]] --> |
| Verdict definitions only | 39/64 <!-- @evidence[[results.json#facts.passed]] --> | 31 of 320 <!-- @evidence[[results.json#facts.edit_errors]] --> | $0.0107 <!-- @evidence[[results.json#facts.cost]] --> |
| No skill | 50/64 <!-- @evidence[[results.json#none.passed]] --> | 14 of 320 <!-- @evidence[[results.json#none.edit_errors]] --> | $0.0139 <!-- @evidence[[results.json#none.cost]] --> |

The skill did not reliably beat the definitions-only copy: chance alone gives a lead this large about 29% of the time (one-sided p = 0.29). <!-- @evidence[[results.json#p.best>facts]] -->
A rule set before the runs chose between these two versions only, and it picks the shorter copy.

No skill scored highest, ahead of the skill (p = 0.036) <!-- @evidence[[results.json#p.none>best]] --> and the copy (p = 0.006). <!-- @evidence[[results.json#p.none>facts]] -->
Those tests and half of the no-skill runs were added after the first scores, so they do not prove harm.

This covers deciding whether an edit changes behaviour, on one library, model and effort level.

Reopen only if: a set of tasks is found that Haiku passes more often with the skill than without it.

## Findings

1. The runs did not write out the procedure. All 64 runs with the skill opened it, and none of their messages showed its steps. The logs hold messages and tool calls only, so they cannot show whether a run followed the steps silently. (`work/best-held/`, `work/best-held2/`)
2. Haiku found two errors in the answer key. Both were edits labelled "no change" whose effect lay in inputs the checking script did not try. (Round 1)
3. Four of the definitions-only copy's failures were numbering slips: the run explained edit 4's change correctly and listed it as edit 3. Counted as meant, the copy would have 43 passes to the skill's 42. (`work/facts-held/`, `work/facts-held2/`, task h2)
4. The most common mistake overall, 21 of 192 runs, was about pre-release versions. Runs said that after edit `contains_pre`, the check `python_version >= "3.8"` would turn false for Python 3.9a1. It stays true, because this version of `packaging` accepts a pre-release when it is the only candidate. (`edits.py`)

## Method

- **Tasks.** The 8 scored (held-out) tasks, h1 to h8, are separate from 3 practice tasks used for setting up. `edits.py` holds 54 small edits to the Python library `packaging`. Each task gives Haiku the library and 5 edits, and asks which ones change anything a user of the library could see. A run passes when it names exactly the right edits. It can read and search files but cannot run code.
- **Labels.** `check_edits.py` runs the original and the edited library on about 130,000 calls (`battery.py`). An edit that changes behaviour has a named input that shows it. An edit labelled "no change" showed no difference there or in 78,090 further calls (`battery_ranges.py`). The first script alone got 2 of 24 such labels wrong, so a further error is possible.
- **Runs.** `run.sh` starts Claude Code sessions without a user through `skill_loop.py` from the `optimizing-skills` skill. Both skill versions got the same prompt, which names the skill. The no-skill prompt lacks that line.
- **Rule.** `PLAN.md` was committed before the held-out runs. The skill had to win with one-sided p < 0.10 in a test that shuffles versions within each task, with one extension from 4 to 8 runs a task.
- **Statistics.** `analyse.py` recomputes every score from the saved answers and writes `results.json`. All sessions together cost $2.76. Median time a run was 45 s with the skill, 37 s with the copy and 49 s without either. Missed edits and false alarms were 9 and 13, 10 and 21, and 4 and 10.

## Log

### Practice
Without a skill, Haiku passed 3/3 at `high` effort and 11/12 at `low`, so the held-out runs used `low`.

### Round 1
Four runs a task. Two labels were corrected from "no change" to "changes behaviour": `trim_zero`, which makes
`SpecifierSet(">=1!0.dev0").to_range().to_specifier_set()` fail, and `lower_last`, which changes `canonicalize_name("AΣ.B")`. After that the skill passed 20/32, the definitions-only copy 19/32 and no skill 26/32. The size of the skill's lead
depended on the key: 5 passes with the original key, 5 with the first label corrected and 1 with both.

### Round 2
Four more runs a task: 22/32, 20/32 and 24/32. The plan covered only the two skill versions. The no-skill runs were added after seeing that they led in round 1.

The skill was corrected to 0.4.3 and 0.4.4 while this test ran (a wrong worked example, a wrong step count, undefined verdicts). The scores are for 0.4.2.

### Decision
Oskar retired the skill on 2026-12-31. Its last version is the `reasoning-semiformally-v0.4.4` release of `oaustegard/claude-skills`.
