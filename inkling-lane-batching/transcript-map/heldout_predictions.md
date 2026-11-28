# Held-out verifier test: predictions, written before any run (2026-11-28, after the 11:10 transcript snapshot)

The relevance-verifier prompt in `verify_items.py` is frozen. New questions (`heldout_questions.json`) and new items; labels from a
fresh subagent that does not see the verifier's verdicts or the earlier labels.

Predictions for the thinking-low verifier on the held-out items, both arms pooled:
- wrong items rejected: at least 35% (development set: 47.8%)
- correct items kept: at least 80% (development set: 87.5%)
- precision gain: at least +3 points (development set: +7.2)
- every question still has a correct kept item: more than 15 of 18
Thinking-off verifier: rejects at most 15% of wrong items (development set: 8.7%).
Worker precision before verification is lower than the development 79.3%, because several of these questions ask for a number that
appears in two or more places (a sweep result and a published estimate, two GPU checks, two prep runs).

A result below the first three bars means the development gain was mostly tuning to the seen failures.
