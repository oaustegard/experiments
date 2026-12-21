# downskill-shots

How much of a prompt for a smaller Claude model should be rules, and how much worked examples?

Mostly rules. One rule per house convention and per close call between two labels, with no examples, got
every test item right on Haiku 5.5, Sonnet 5.6 and Opus 5.6. The result feeds the
[`down-skilling`](https://github.com/oaustegard/claude-skills/tree/main/down-skilling) skill.

Started 2026-10-07; status: done (2026-12-21).

## Documents

- [`RESULTS.md`](RESULTS.md): answer, findings, method and log

To rerun the latest tests: `python3 round4/run.py run --reps 4`, then `python3 round4/run.py grade`. The
first resumes from `round4/runs.jsonl`, which holds every reply.

More in the repo [index](../README.md#downskill-shots--rules-or-worked-examples-in-a-prompt-for-a-smaller-claude-model).
