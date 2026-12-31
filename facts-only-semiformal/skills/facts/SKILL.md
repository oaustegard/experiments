---
name: reasoning-semiformally
description: Apply semi-formal certificate reasoning to code analysis — patch verification, fault localization, patch equivalence. Use when reviewing patches, hunting bugs across scopes, comparing fixes, or when code reasoning requires tracing execution across files/modules. Triggers on code review, bug localization, patch comparison, name shadowing, scope analysis, regression checking.
metadata:
  version: 0.4.2
---

# Semi-Formal Code Reasoning

A review of a patch or proposed fix ends with one of these verdicts, a confidence and a one-sentence summary:

- BUGGY: the change breaks behaviour, or does not fix the problem.
- CONCERNS: some inputs could fail.
- LIKELY_CORRECT: nothing is wrong in the code provided, but not every caller is visible.
- CORRECT: the code provided is enough to verify the change fully.

```
VERDICT: [CORRECT | LIKELY_CORRECT | CONCERNS | BUGGY]
CONFIDENCE: [high | medium | low]
SUMMARY: [one sentence]
```

A search for a bug ends with `BUGGY LINES: [line numbers]` and `REASON: [one sentence per line]`. A comparison of two patches ends with
"YES, patches are equivalent modulo tests." or "NO, patches are not equivalent." and a counterexample.
