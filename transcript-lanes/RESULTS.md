# transcript-lanes: results

Question: if Claude hands a task and a transcript path to a local tool that reads every chunk in Inkling 2 Mini lanes and returns a short summary, does Claude find as many of the required facts as a Sonnet subagent given 10K tokens of filtered context, while spending far fewer tokens on transcript text?

Terms. A *lane* is one prompt decoded in parallel with others on the same GPU. A *section* is about 6,000 tokens of rendered transcript, cut on turn boundaries; one lane reads one section. A *fact* is one of 232 required items across 60 tasks on 19 sessions, scored by regex on the final deliverable. The *judge* is `claude -p --model sonnet` with no tools, given only the task and the tool's summary. The *pre-screen* is a per-item YES/NO from an Inkling lane on whether the quote gives a fact the task needs. Baselines (`ane-context-filter`, 10,000-token budget, Sonnet executor): Jev 217, student 178, recency 153.

## Answer

**Reading every section in lanes did not find enough facts: 139 of 232 at thinking low, level with recency (153) and well below Jev (217).** <!-- @evidence[[results/counts.json#arms.lanes-low.facts_found]] --> Against Jev the total difference was -78 (95% CI -102 to -55). <!-- @evidence[[results/counts.json#arms.lanes-low.vs_baseline.jev@10000.total_diff]] --> Thinking off found 138 and an Inkling-only answer with no Claude found 137, so neither effort nor the judge changed the count. <!-- @evidence[[results/counts.json#arms.lanes-off.facts_found]] --> <!-- @evidence[[results/counts.json#arms.lanes-low-inkling.facts_found]] -->

The cost goal held: Claude read 504 input tokens of payload and wrote 695 output tokens per task. <!-- @evidence[[results/counts.json#arms.lanes-low.claude_tokens_per_task.input_payload_mean]] --> <!-- @evidence[[results/counts.json#arms.lanes-low.claude_tokens_per_task.output_mean]] --> The ceiling is the summary: only 141 of 232 facts appeared in any returned candidate. <!-- @evidence[[results/counts.json#arms.lanes-low.summary_vs_deliverable.in_any_returned_candidate]] -->

One transcript set, one judge model, one run per arm; two harness settings were tuned on one pilot session (Method).

## Findings

1. **Facts found, out of 232** (`results/counts.json`): lanes-off 138, lanes-low 139, lanes-low-inkling 137; Jev 217, student 178, recency 153. <!-- @evidence[[results/counts.json#arms.lanes-low.facts_found]] --> Against recency the difference was -14 (95% CI -48 to +19) for lanes-low, so the data cannot separate them. <!-- @evidence[[results/counts.json#arms.lanes-low.vs_baseline.recency@10000.total_diff]] --> Against the student it was -39 (CI -66 to -13). <!-- @evidence[[results/counts.json#arms.lanes-low.vs_baseline.student17@10000.total_diff]] -->
2. **Thinking low did not beat off, and removing the judge cost almost nothing** (`results/arm_pairs.json`). Low minus off: +1 fact (CI -25 to +28). <!-- @evidence[[results/arm_pairs.json#lanes-low_minus_lanes-off.total_diff]] --> Inkling-only minus judge: -2 (CI -8 to +4), 2 tasks better and 5 worse. <!-- @evidence[[results/arm_pairs.json#lanes-low-inkling_minus_lanes-low.total_diff]] --> At 3x the lane tokens (282,798 against 85,392) thinking low bought nothing here. <!-- @evidence[[results/counts.json#arms.lanes-low.lane_work.gen_tokens_total]] --> <!-- @evidence[[results/counts.json#arms.lanes-off.lane_work.gen_tokens_total]] -->
3. **The loss happens before the judge** (`results/counts.json`). Of 232 facts, 141 appeared in some returned candidate and 110 in the top candidate; the judge's deliverable held 139. <!-- @evidence[[results/counts.json#arms.lanes-low.summary_vs_deliverable.in_top_candidate]] --> The judge found 32 facts that were below the top candidate and dropped 3 that were top candidates, so it reads the ranking well enough. <!-- @evidence[[results/counts.json#arms.lanes-low.summary_vs_deliverable.judge_found_fact_below_top_candidate]] --> <!-- @evidence[[results/counts.json#arms.lanes-low.summary_vs_deliverable.judge_dropped_top_candidate_fact]] -->
4. **The pre-screen kept correct items but rejected few wrong ones** (`results/counts.json`). At thinking low it kept 94.3% of 105 items the regexes mark correct and rejected 12.5% of the other 24; at off, 92.0% kept and 48.3% of 29 rejected. <!-- @evidence[[results/counts.json#arms.lanes-low.prescreen.correct_kept_pct]] --> <!-- @evidence[[results/counts.json#arms.lanes-low.prescreen.other_rejected_pct]] --> <!-- @evidence[[results/counts.json#arms.lanes-off.prescreen.other_rejected_pct]] --> The "other" class is small and includes items correct for a different task fact that the regexes do not cover, so these rates are rough.
5. **Claude tokens per task** (`results/counts.json`). Lanes-low: 4,039 input (504 above the 3,535 fixed Claude Code overhead of a `claude -p` call) and 695 output; lanes-off: 4,052 and 700. The summary averaged 237 tokens (max 582). <!-- @evidence[[results/counts.json#arms.lanes-low.claude_tokens_per_task.input_mean]] --> <!-- @evidence[[results/counts.json#arms.lanes-low.claude_tokens_per_task.summary_tokens_mean]] --> The Inkling-only arm used no Claude tokens. The baselines passed 10,000 tokens of transcript per task, so payload input fell by about 20 times, but the facts fell too.
6. **Lane cost** (`results/counts.json`). 485 sections for 60 tasks (tasks of one session share a pass); wall 23.5 s per task at off and 49.1 s at low, with 0 cut-off lanes. <!-- @evidence[[results/counts.json#arms.lanes-low.lane_work.wall_s_per_task]] --> <!-- @evidence[[results/counts.json#arms.lanes-off.lane_work.wall_s_per_task]] --> <!-- @evidence[[results/counts.json#arms.lanes-low.lane_work.truncated_lanes]] -->

### Predictions

- P1 (lanes-low beats recency and is within 10 of Jev): **failed**; 139 against 153 and 217.
- P2 (judge output under 400 tokens, input under 3,000): **failed**; 695 output and 4,039 input. The input figure includes the fixed 3,535-token overhead, so the payload alone (504) is under 3,000; the output miss stands.
- P3 (pre-screen keeps at least 90% of correct, rejects at least 40% of the rest): **failed** at low (kept 94.3%, rejected 12.5%); at off it held on rejection (48.3%) and kept 92.0%, but the arm named in the plan was low.
- P4 (Inkling-only finds fewer than judge): **held on the sign** (137 against 139), but the gap is 2 facts, inside noise, not the 12% the plan expected.

## Method

Data: the private `ctxfilter-data` branch of `oaustegard/claude-workspace`, cloned to a temp directory outside this repository and not copied here. Nothing derived from it except counts is committed.

Tool: `transcript_ask` in `inkling-fact-forwarding/tooling/inkling_batch_mcp.py` (offline tests in `test_transcript_ask.py`). `bench.py` re-chunks each session into sections of about 6,000 tokens (3 characters per token), runs one session at a time under one exclusive GPU lease, then scores. Arms: lanes-off (thinking off), lanes-low (thinking low), lanes-low-inkling (an Inkling lane at thinking low writes the answer from the lanes-low summary, in groups of 48). The judge was run four at a time, outside the lease, after the GPU phase. Scoring used each task's fact regexes, case-insensitive, as the baselines were. Paired differences are per task; CIs are 10,000 bootstrap resamples over tasks (seed 0 for arm pairs).

Deviations, all disclosed because they were set after seeing a pilot session (0c1d565f, which is in the 19):

- The quote check accepts quotes with `...` or `…` when each fragment is verbatim, in order, and at least 8 characters, because the first pilot dropped nearly every quote (the model elided with ellipses).
- The pre-screen prompt was reworded after the first wording said NO to almost every correct item on multi-fact tasks.
- The path `~/Documents/projects/experiments` did not exist; the repository clone used was `~/Documents/projects/personal/experiments`.
- Summaries containing transcript excerpts went to the Sonnet judge through `claude -p`.

Not tested: a different judge model, repeated runs, other section sizes, and the verifier as a ranking-only signal against a hard filter (the earlier held-out result suggests ranking is the safer use).

## Log

- 2026-11-28: `transcript_ask` built and tested offline (7 tests pass); one pilot session; full run of 19 sessions in about 2.5 hours on the M5 Max; judge: 120 calls, 0 errors; report written.
- The fact counts and per-task table are in `results/counts.json`; summaries, items and deliverables stay in an ignored `out/` outside the repository.
