# Task format for code-lanes

One directory per task under `code-lanes/tasks/<id>/`. ids: `s01`..`s40` (spec, Python), `h01`..`h10`
(hidden requirement, Python), `w01`..`w10` (Swift).

| file | holds |
|---|---|
| `meta.json` | `{"id","kind":"spec"\|"hidden_requirement","language":"python"\|"swift","entry":"<function name>","hidden_rule":"<hidden_requirement only: the unstated rule, one sentence>"}` |
| `spec.md` | the task as shown to every arm: signature, behaviour, 2 or 3 worked examples. Under 250 words. |
| `reference.py` / `.swift` | a correct solution |
| `naive.py` / `.swift` | hidden_requirement only: a plausible solution that follows the spec literally, passes all visible tests, and fails at least one hidden test because of the hidden rule |
| `visible_tests.py` / `.swift` | 6 to 10 tests, shown to every arm |
| `hidden_tests.py` / `.swift` | 15 to 30 tests, never shown, never in a prompt |

Python tests: functions named `test_*`, no arguments, using plain `assert`; the solution's public names are
already in scope (no import needed). Standard library only. No test may take over 2 s.

Swift tests: a `main.swift` that is compiled with the solution file (`solution.swift`, the function declared at
top level) and prints `PASS <n>/<m>` as its last line, `n` tests passed of `m`. No `@main`. Foundation only.

Rules:
- The spec states the behaviour fully except, for hidden_requirement tasks, one rule left to convention.
- The visible tests never exercise the hidden rule. Hidden tests exercise it in at least 3 tests.
- Hidden tests are written from the spec and the reference, by a different author from the visible tests, and
  the visible-test author never sees the hidden tests or the reference.
- No private data, no copying from HumanEval, MBPP, LeetCode or a textbook problem statement.

Check: `python3 code-lanes/validate.py [id ...]`.
