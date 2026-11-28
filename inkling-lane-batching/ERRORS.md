# inkling-lane-batching: errors

Each mistake, how it was caught, and which way it moved the conclusion.

1. **A timing benchmark was started while the GPU was at 100%.** `batch_status` reported no busy processes because it checks process names and CPU, not GPU use. The user stopped the run. Fix: read `ioreg` device utilization before and between runs; the repo's `_lib/gpulease.py` is the proper mechanism. Moved nothing in the results; no number from that run was kept.
2. **Two test strings in the splitter harness had the wrong number of quotes.** Caught by running two parsers already known to be right: both failed the same two cases. Fixed before any candidate result was recorded.
3. **Two sweep prompts did not fill the token cap.** A count-up prompt stopped at 100 numbers and a "write 1 to 1000" prompt was declined. Replaced with a story prompt that always hit 300 tokens. Aggregate throughput from the first, early-stopping runs was discarded.
4. **The first mutation script read a crashing test binary as "survived".** It looked only for a failure count. Fixed in `csvstat/mutate.py` (a nonzero exit with no failures is a kill).
5. **Nine of sixteen samples at the 4,000 cap were taken to be identical to the 2,000-cap run from equal token counts.** The text was not diffed. If any differed, the cap-4,000 pass count of 12 could be off by the difference.
6. **Large groups of samples were represented by one to three compiled files.** The groups are in `results/groups.json`; members were not individually compiled.
7. **An early estimate of the session transcript at about 320k tokens was wrong.** It included duplicated API-request records; the clipped chunks total about 92k tokens (19 chunks by the time of the last run).
8. **The ground-truth patterns for the transcript questions prove only that an answer string occurs in the transcript.** They do not prove a worker's answer is right; answers are to be graded by hand.
9. **The relevance-verifier prompt was written after seeing which wrong answers the pipeline produced and scored on the same 111 items.** Its wording names an estimate standing in for a measurement and a different occasion, both seen failures. The reported gain (precision 79.3% to 86.5%) is therefore an upper bound; a held-out set of questions would be the fair test.
