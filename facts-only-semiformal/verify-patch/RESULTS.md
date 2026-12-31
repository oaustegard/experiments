# Does the step-by-step prompt in `verify_patch` review patches better than a plain prompt?

`verify_patch` is our utility that asks Claude to check a patch before a pull request goes out. Its "semi-formal" prompt makes the model write out premises,
resolve each function call, trace an input and check callers before giving a verdict. This test compares it with "Review this patch for correctness."

## Answer

No advantage was found. Sonnet 5.6 judged 54 small edits to the Python library `packaging` once with each prompt:

| Prompt | Right | Missed changes | False alarms | Cost a call | Median time |
|---|---|---|---|---|---|
| Semi-formal | 52 of 54 | 0 of 32 | 2 of 22 | $0.0437 <!-- @evidence[[results.json#semiformal.cost]] --> | 19.6 s <!-- @evidence[[results.json#semiformal.seconds]] --> |
| Plain | 53 of 54 | 0 of 32 | 1 of 22 | $0.0272 <!-- @evidence[[results.json#plain.cost]] --> | 9.5 s <!-- @evidence[[results.json#plain.seconds]] --> |

Both prompts caught every edit that changes behaviour, so these edits were too easy to show a benefit on harder patches. The semi-formal prompt cost 61% more and took twice as long.

It also needs more room than the utility allows. 18 of its 54 replies used 3,000 output tokens or more, the utility's limit, and would have risked losing the verdict. No plain reply did. <!-- @evidence[[results.json#semiformal.over_3000]] -->

Reopen only if: a set of patches is found where the plain prompt misses real bugs.

## Findings

1. The review itself works on patches of this kind: a plain prompt found all 32 behaviour changes with only 80 lines of code each side. (`results.json`)
2. The semi-formal prompt's two false alarms were CONCERNS about speed and memory, and both summaries said that results stay the same or very likely do. The plain prompt's false alarm was about a default defined outside the code it was shown. (`calls-claude-sonnet-5-6.jsonl`)

## Method

`run.py` sends one edit a call, with the file's imports, 80 lines each side and the description "Small refactor. No change in behaviour intended." The model has no tools. The labels come from
`../edits.py` and were checked by running the code. BUGGY and CONCERNS count as flagging a change. `PLAN.md` set the rule before the full run: the semi-formal prompt had to be right on more edits with one-sided p < 0.10.
The utility's default is Sonnet 4.6, and this test used Sonnet 5.6. The calls had no 3,000-token limit. Each edit was judged once per prompt, and every edit is small and from one library.

## Log

### Round 1
108 calls, $3.83, including 8 pilot calls. The prompts disagreed on 3 edits: the semi-formal prompt was right on 1 and the plain prompt on 2 (p = 0.875 that a semi-formal advantage at least this large is chance).
