# inkling-lane-batching: results

Question: when real work (a small Swift command-line tool, its tests, and a CSV-line splitter generated many times over)
is run through the lane-batched Inkling 2 Mini tool `inkling-batch`, how many lanes, how many output tokens and how much
thinking does it take before the output is usable, and what does each cost? The model runs locally on an Apple M5 Max.

Terms. A *lane* is one prompt decoded in parallel with others on the same GPU (`inkling-batch` runs many lanes in one call). *Thinking* (off or low) is the model's reasoning phase before it answers. The *cap* is the maximum output tokens per lane, reasoning included; a lane that reaches it stops with `finish: length`. *Aggregate tok/s* is tokens per second summed over lanes. A *knee* is a lane count past which added lanes stop paying. An *edge case* here is a test the plain prompt never asked for (RFC 4180: a quote inside an unquoted field is literal).

## Answer

**Lanes scale to 64 with no knee (one prompt, one seed), so the token budget, not the lane count, is the binding limit.** On an idle GPU, 300-token lanes gave 38 tok/s aggregate at 1 lane and 827 at 64. <!-- @evidence[[results/lane_sweep.json#agg_tok_s.64]] --> The last doubling, 32 to 64 lanes, still added 1.6x. <!-- @evidence[[results/lane_sweep.json#doubling_gain.32_to_64]] -->

With thinking on, reasoning is 80% of generated tokens, up to 2,867 per lane. <!-- @evidence[[results/token_budget.json#thinking_low_cap4000.reasoning_share_pct]] --> A 2,000-token cap left 7 of 16 lanes without a complete answer; 4,000 finished all 16. <!-- @evidence[[results/token_budget.json#thinking_low_cap2000.no_complete_code]] -->

On a CSV-line splitter (16 samples per arm; compile, 26 core and 4 edge tests) the plain prompt passed everything in 0 of 16 samples at thinking off and 11 of 16 at thinking low, because it never said a quote inside an unquoted field is literal. <!-- @evidence[[results/parser_matrix.json#off_orig.all_pass]] --> <!-- @evidence[[results/parser_matrix.json#low_orig.all_pass]] --> Stating the rule gave 8 of 16 at off (857 tokens per pass) and 12 of 16 at low (2,685). <!-- @evidence[[results/parser_matrix.json#off_rule.all_pass]] --> <!-- @evidence[[results/parser_matrix.json#low_rule_cap4000.all_pass]] --> <!-- @evidence[[results/parser_matrix.json#low_rule_cap4000.tokens_per_all_pass]] -->

One task, one model, one sampler; the edge tests encode my reading of RFC 4180.

## Findings

1. **The token cap is the first failure, ahead of effort and lane count** (`results/token_budget.json`). With thinking low, reasoning took 841 to 2,867 tokens (median 1,563) against answers of 319 to 561. <!-- @evidence[[results/token_budget.json#thinking_low_cap4000.reasoning_median]] --> At a 2,000 cap, 3 lanes returned nothing and 4 were cut off mid-code. <!-- @evidence[[results/token_budget.json#thinking_low_cap2000.empty_all_tokens_in_reasoning]] --> Every one of the 16 lanes used at least 1,220 tokens, so the old defaults, 512 and 900 for `batch_split_ask`, would have cut off all of them. <!-- @evidence[[results/token_budget.json#thinking_low_cap4000.total_min]] -->
2. **More lanes always finished a batch sooner, at a lower speed per lane** (`results/lane_sweep.json`). Per-lane speed fell from 38 to 12.9 tok/s between 1 and 64 lanes. <!-- @evidence[[results/lane_sweep.json#per_lane_tok_s.64]] --> Sixty-four 300-token tasks would take 580 s on one lane (64 times its measured 9.07 s wall, which includes start-up and prefill), 60 s on 16 lanes and 24 s on 64 (waves of the measured wall time). <!-- @evidence[[results/lane_sweep.json#seconds_for_64_tasks.16]] --> <!-- @evidence[[results/lane_sweep.json#seconds_for_64_tasks.64]] --> There is no knee in this range for this prompt; the choice is batch work (64) against replies needed within about 20 s (16, at 21 tok/s per lane).
3. **On this task, thinking off missed an unstated requirement in every sample; thinking low met it in most** (`results/parser_matrix.json`). Original prompt: 0 of 16 passed everything at off, 11 of 16 at low. <!-- @evidence[[results/parser_matrix.json#low_orig.all_pass]] --> The failing parsers all compiled and passed every core case; they toggled quoting on any quote.
4. **Stating the rule in the prompt lifts thinking off from 0 to 8 of 16, with other failures appearing** (`results/parser_matrix.json`). Off with the rule: 8 of 16; 3 did not compile (a `String.Index` compared with an `Int`, a nonexistent `limitedBy:` overload) and 5 of the 13 that compiled lost core cases (at n=16 these may be sampling noise). <!-- @evidence[[results/parser_matrix.json#off_rule.all_pass]] --> Thinking low with the rule at a 4,000 cap: 12 of 16, at 3.1 times the tokens per passing parser. <!-- @evidence[[results/parser_matrix.json#low_rule_cap4000.all_pass]] -->
5. **False refusals appeared at 16, 32 and 64 lanes** (`results/lane_sweep.json`). A harmless story prompt drew a false refusal in 1 of 16 lanes, 3 of 32 and 3 of 64. <!-- @evidence[[results/lane_sweep.json#false_refusals_of_harmless_story_prompt.64]] --> Three of 64 is too few to say whether they rise with lane count. Here every sample was judged by compile and tests; a model as judge was not tried.
6. **A 41-test Swift CLI was built from lane output, with mutation testing finding two gaps** (`results/csvstat.json`, `csvstat/`). The first draft read CRLF input as one field because Swift treats `"\r\n"` as one `Character`. <!-- @evidence[[results/csvstat.json#tests]] --> All 11 seeded mutants were killed after two test fixes. <!-- @evidence[[results/csvstat.json#mutants_killed_final]] -->
7. **Chunk-per-lane extraction with quote checking found every fact but returned many wrong answers with real quotes** (`results/transcript_map.json`, `transcript-map/`). On 18 single-fact questions over a 17-chunk, about 92k-token transcript, every question had a correct verified answer in both arms and no distractor answer survived. Precision of the verified answers, hand-graded, was 72% at thinking off (44 of 61 items, 83 s) and 88% at low (44 of 50, 189 s). <!-- @evidence[[results/transcript_map.json#off.hand_precision_pct]] --> <!-- @evidence[[results/transcript_map.json#low.hand_precision_pct]] --> <!-- @evidence[[results/transcript_map.json#low.wall_s]] -->
   The wrong answers were real quotes from the wrong place: the server's published 830-910 tok/s estimate for a question about the measured 827 (1 correct of 8 items at off), and GPU readings from other moments; 17 of the 61 off-arm items were wrong. <!-- @evidence[[results/transcript_map.json#off.hand_wrong]] --> A verified quote proves the text exists, not that it answers the question, so a plurality vote over items would have been wrong on at least two questions. A second pass in which one small lane reads only the question, the candidate answer and the quote and says YES or NO (`transcript-map/verify_items.py`) rejected 47.8% of the wrong items and kept 87.5% of the correct ones at thinking low, moving precision from 79.3% to 86.5% over both arms in 65 s. <!-- @evidence[[results/verify_items.json#thinking_low.both.wrong_items_rejected_pct]] --> <!-- @evidence[[results/verify_items.json#thinking_low.both.correct_items_kept_pct]] --> <!-- @evidence[[results/verify_items.json#thinking_low.both.precision_after_pct]] --> At thinking off it answered YES to nearly everything and rejected 8.7% of the wrong items. <!-- @evidence[[results/verify_items.json#thinking_off.both.wrong_items_rejected_pct]] --> Its prompt was written after the failures were seen and scored on the same 111 items, so the gain is an upper bound, not a held-out result.
   The earlier `inkling-fact-forwarding` result (no gain from forwarding facts across lanes when the document fits one lane) is unaffected: a transcript beyond the 64k lane context cannot be read by one lane at all.

## Method

**Model and machine.** Inkling 2 Mini Q4_K_M, upstream erisinky with the repo's `batch-json` patch, Apple M5 Max, through the `inkling-batch` MCP server (`inkling-fact-forwarding/tooling/inkling_batch_mcp.py`; the copy used live was an older local one without the GPU lease).

**csvstat.** One `batch_map` call drafted four source files; a second drafted three test files; failures were fixed by hand or by regeneration. `csvstat/mutate.py` applies one seeded bug at a time and runs `swift test`.

**CSV-line splitter.** Prompt: "Write a Swift function `func splitCSVLine(_ line: String) -> [String]` that splits one CSV line into fields, honoring double-quoted fields with commas and doubled quotes. Output only one ```swift code block ..." The `rule` prompt adds: "A double quote that appears in the middle of an unquoted field (not at the very start of the field) is a literal character, not a quote delimiter." Sixteen samples per arm from one `batch_samples` call, seed 11, temperature 1, top-p 0.95, top-k 64. Arms: thinking off (cap 1,000) and low (caps 2,000 and 4,000) with each prompt. A sample passes if it compiles with `swiftc`, passes 26 core cases and passes 4 edge cases (`splitter/harness/main.swift`, run by `splitter/run_candidates.sh`). Six ambiguous inputs are printed but not scored. The harness was checked against two known-good parsers before use.

**Grouping.** In the two original-prompt arms many of the 16 samples were near-copies (same logic, different variable names or blank lines), so compiling all 32 was not needed. They were sorted by hand into behaviour groups; one to three samples per large group were compiled and agreed; the pass counts in `results/parser_matrix.json` are each group's measured result times its size. Members were not individually compiled (`results/groups.json`). Separately, the 4,000-cap run reuses a seed, so nine of its lanes are the same lanes as in the 2,000-cap run; they were matched by equal per-lane token counts, not by diffing the text, and their results are carried over.

**Lane sweep.** Prompt: a long lighthouse-keeper story; 300 tokens per lane, thinking off, seed 1; 1 lane through `batch_map`, others through `batch_samples`. A 1 Hz log of GPU device utilization showed 0% between runs.

**Transcript map.** The transcript of the session that produced this experiment, rendered as turns (tool output clipped to 1,200 characters), cut into 17 chunks of about 6k tokens at turn boundaries. Each chunk went to its own lane with all 21 questions in one prompt (18 real, 3 about things never discussed) and a request for one JSON line per question with a verbatim quote or `NOT IN THIS SECTION`. A quote counts as verified if it occurs in the chunk after whitespace is normalised. The answer patterns in `transcript-map/questions.json` check only that an answer string occurs somewhere in the transcript; all verified items were then graded by hand against the question as asked. The questions and the grading are the author's, not blind, and the transcript is the one the pipeline was built from.

**Contention.** The server's own process-name check flagged a competing job in two of the five parser runs (`server_flagged_contention` in `results/parser_matrix.json`), but it missed a job at 100% GPU utilization earlier in the session, so wall times for the parser runs are indicative only. No run took the GPU lease.

## Log

### Round 1: csvstat built from lane output
Four source files and three test files were generated in lanes. The CRLF bug, a mixed-column bug and two wrong test expectations were found by the tests and fixed. The suite grew to 41 tests.

### Round 2: mutation testing
Nine of 11 mutants were killed on the first run. One mutant crashed the test binary and the script reported it as survived (fixed in `csvstat/mutate.py`); another survived because the mean and median in a test were equal. Both were test fixes; final score 11 of 11.

### Round 3: first 4-sample look at the splitter
Four samples per mode, 16 core and 2 edge cases: thinking off passed neither edge case in any sample; thinking low passed both in 2 of 4. This prompted the 16-sample arms.

### Round 4: 16 samples, original prompt
Off: 15 compiled, all 15 passed core, none passed edge. Low (cap 2,000): 14 compiled, 12 passed edge, 11 passed everything, 1 returned nothing.

### Round 5: 16 samples, rule prompt, thinking off
Eight of 16 passed everything. Predicted before the run: nearly all would, since the rule was now stated. Measured: three compile errors and five core regressions.

### Round 6: rule prompt, thinking low, cap 2,000 then 4,000
At 2,000, 9 of 16 returned complete code and 6 passed everything. At 4,000, all 16 finished and 12 passed everything. A hypothesis that low would stack on the rule's gain was not supported at the 2,000 cap and was supported at 4,000.

### Round 7: lane sweep
1, 4, 8, 16, 32 and 64 lanes at 300 tokens: aggregate 38, 115, 195, 331, 525, 827 tok/s. The server's published idle numbers (830-910 at 64) agree.

### Round 8: defaults changed
`max_tokens` 512 became 2,048 with thinking off and 6,000 with thinking on; `deadline_s` 300 became 600 with thinking on; `batch_split_ask` round 2 follows the thinking values. Checked by calling the defaults function; the live MCP path was not re-run.

### Round 9: transcript map, run once per arm
`transcript-map/` chunks a transcript, asks every chunk the same 21 questions in one lane each, and keeps only answers whose quote appears verbatim in the chunk. The GPU read 0% before each arm (it had been at 95-97% an hour earlier while another job ran). Thinking off: 83 s wall, 3,707 tok/s prefill, 11,652 tokens generated, 2 quotes dropped as unverifiable, no lane cut off. Thinking low: 189 s, 28,578 tokens, 0 dropped. The automatic pattern check scored 17 of 18 in both arms but was wrong in both directions (of the 24 off-arm and 17 low-arm items it marked off-target, 7 and 11 were correct, including the only answer to one question in each arm: q03 at off, q17 at low), so the hand grade is the one reported: 18 of 18 recall, 72% and 88% precision. Prediction before the run: mechanical verification would remove most wrong answers. Measured: it removed only fabricated quotes (2 of 357 items); wrong answers with genuine quotes dominated. One run per arm, one transcript, 18 questions.

### Round 10: relevance verifier over the verified items
After Round 9, 111 verified items (61 off-arm, 50 low-arm) carried hand labels: 88 correct, 23 wrong. One lane per item saw only the question, the candidate answer and the quote and answered YES or NO. Prediction: it would reject most wrong items, because the wrong answers were adjacent numbers or other moments. Measured at thinking low: 47.8% of wrong items rejected, 12.5% of correct items lost, precision 79.3% to 86.5%, every question still answered, and kept items still included a wrong one for 3 of 18 questions (5 before). At thinking off: 8.7% rejected. Wall time 6 s (off) and 65 s (low, 28,213 tokens) on an idle GPU. Caveats: labels and verifier prompt are the author's; no held-out set; the quote alone often cannot say which occasion it came from.
