# Plan, written 2026-12-31 before any held-out run

Question: does the procedure in the `reasoning-semiformally` skill (0.4.2) make Haiku 5.5 better at spotting which code edits change behaviour,
compared with a copy of the skill that keeps only its verdict definitions and output lines (`facts`)?

- Tasks: 8 held-out tasks of 5 edits to the `packaging` library, labels verified by execution (`check_edits.py`). A run passes when it names exactly
  the edits that change behaviour.
- Arms: `best` (the skill), `facts`, and `none` (no skill, same task without the line naming the skill). Haiku 5.5, `low` effort, 4 runs a task: 32 an arm.
- `low` was chosen on practice tasks: with no skill, Haiku passed 3/3 at `high` and 11/12 at `low`. That is close to the ceiling, so a benefit may
  be too small to see. If `facts` passes 30 or more of 32, the result can show harm or cost, and says nothing about harder tasks.
- `best` wins if it passes more runs than `facts` with one-sided p < 0.10 in a permutation test that shuffles arms within each task.
- If it does not win, 4 more runs a task for both, once, and the same test on all 64. If it still does not win, `facts` is the version to ship for this use.
- Also reported: errors per edit (missed, false alarm), cost and time per run.
- Budget: $5.

## Corrections after the first held-out runs

Two labels were wrong, and the model runs exposed both. `trim_zero` changes `VersionRange.to_specifier_set()` for a release of all zeros (`>=1!0.dev0` now raises IndexError), and
`lower_last` changes `canonicalize_name("AΣ.B")` (Python lowercases a final sigma differently). Both were labelled "no change" because `battery.py` did not
cover those inputs. They were relabelled after running the inputs, and all runs were regraded. `battery_ranges.py` (78,090 further results) then found no
difference for the other 22 edits labelled "no change". The inputs that runs gave for the remaining contested edits were run too, and none showed a difference
(`contains_pre`, `below_continue`), or were not valid specifiers (`nearest_local`). The pass rule above is unchanged.
