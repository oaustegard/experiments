# Plan, written 2026-12-31 after a 4-edit pilot and before the full run

Question: does the semi-formal prompt in `verify_patch` (our utility that asks Claude to check a patch) judge patches better than a plain prompt?

- Each call gets one of the 54 labelled edits in `../edits.py`, the file's imports, 80 lines each side of the change, and the description "Small refactor. No change in behaviour intended."
- Prompts: `semiformal` is the utility's own text. `plain` replaces the procedure with "Review this patch for correctness." The output lines are the same.
- Model: Sonnet 5.6, the current version of the utility's default (Sonnet 4.6). No tools, as in the utility.
- A call is right when an edit that changes behaviour gets BUGGY or CONCERNS, or a harmless one gets CORRECT or LIKELY_CORRECT.
- `semiformal` wins if it is right on more edits with one-sided p < 0.10 (exact McNemar test). Otherwise there is no evidence that the procedure helps.
- One call per edit and prompt: 108 calls, about $4.75. The 8 pilot calls count towards it. The budget of $5 leaves no room for a second pass.
- Also reported: missed changes, false alarms, cost, and calls over the utility's limit of 3,000 output tokens, which would cut off the verdict.
  All 4 semi-formal pilot calls went over it. The run has no such limit, so its scores show the prompt at its best.
