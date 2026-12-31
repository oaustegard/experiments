# Does the step-by-step prompt in `verify_patch` review patches better than a plain prompt?

[`verify_patch`](verify_patch.py) was our utility that asked Claude to check a patch before a pull request went out. Its "semi-formal" prompt made the model write out premises,
resolve each function call, trace an input and check callers. Its reply ends with a verdict: CORRECT, LIKELY_CORRECT, CONCERNS or BUGGY. This test compares it with "Review this patch for correctness."

## Answer

No advantage was found, so there is no reason to prefer the semi-formal prompt. Sonnet 5.6 judged 54 small edits to the Python library `packaging` once with each prompt. 32 of the edits change what the library does and 22 do not:

| Prompt | Right | Missed changes | False alarms | Cost a call | Median time |
|---|---|---|---|---|---|
| Semi-formal | 52 of 54 | 0 of 32 | 2 of 22 | $0.0437 <!-- @evidence[[results.json#semiformal.cost]] --> | 19.6 s <!-- @evidence[[results.json#semiformal.seconds]] --> |
| Plain | 53 of 54 | 0 of 32 | 1 of 22 | $0.0272 <!-- @evidence[[results.json#plain.cost]] --> | 9.5 s <!-- @evidence[[results.json#plain.seconds]] --> |

Both prompts caught every edit that changes behaviour, so this test cannot say whether the semi-formal prompt helps on harder patches. It cost 61% more and took twice as long.

The utility cut replies off at 3,000 output tokens, and the verdict comes last. This test ran without that limit, and 18 of the 54 semi-formal replies reached it. No plain reply did. <!-- @evidence[[results.json#semiformal.over_3000]] -->

The utility called Sonnet 4.6 by default. The test used its successor, Sonnet 5.6, so the scores and reply lengths describe the prompt on the newer model.

Reopen only if: a set of patches is found where the plain prompt misses real bugs.

## Findings

1. A short excerpt was enough for these edits: the model saw the file's imports and 80 lines before and after the edited line. (`run.py`)
2. The semi-formal prompt's two false alarms were verdicts of CONCERNS over lost speed or extra memory. Both replies said that the library's results stay the same or very likely do. The plain prompt's false alarm was about the default of a `prereleases` argument, which is set outside the excerpt. (`calls-claude-sonnet-5-6.jsonl`)

## Method

`python3 run.py claude-sonnet-5-6 1` sends each edit once per prompt, and `analyse.py` scores the replies. Both prompts are built in `run.py`. The model has no tools.
Every edit comes with the description "Small refactor. No change in behaviour intended.", including those that do change behaviour, as a mistaken refactor would.
Whether an edit changes behaviour was settled by running the code (`../check_edits.py`). A verdict of BUGGY or CONCERNS counts as saying that it does, and CORRECT or LIKELY_CORRECT as saying that it does not.

`PLAN.md` set the rule after 8 pilot calls and before the other 100: the semi-formal prompt had to be right on more edits, by a margin that chance would produce less than 10% of the time. It was right on fewer.

## Log

### Round 1
108 calls, $3.83, including 8 pilot calls. The prompts disagreed on 3 edits: the semi-formal prompt was right on 1 and the plain prompt on 2 (p = 0.875 that a semi-formal advantage at least this large is chance).

### Decision
Oskar retired the utility on 2026-12-31. Pull requests now get a plain review from a fresh subagent.
