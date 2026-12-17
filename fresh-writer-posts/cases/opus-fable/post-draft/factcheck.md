# Fact-check: opus-fable draft

## Errors

1. Draft (line 9): "Oskar Austegard sent the gist on 2026-12-06 with \"if Astra can do this you can do this\", and both attempts ran that day."
   True: only the Opus attempt's harness and baselines are dated 2026-12-06. The date Oskar sent the gist and the Fable attempt's date are not in the write-ups. The Fable attempt follows the Opus one: it reads the Opus index row in the repo README at its start and compares against the Opus results, so "both ran that day" is unsupported.
   Source: source-RESULTS-opus.md, Log, "Round 1 — harness and baselines (2026-12-06)"; source-RESULTS-fable.md, Method, "Independence".

2. Draft (line 25): "The two steps are worth about 30 points over BM25."
   True: about 30 points (BM25 42.67 to 74.05) is the whole system. That includes six fused text views (42.67 to 53.91). The heading cue and Sinkhorn matching together are worth about 20 points (53.91 to 74.05), and matching alone is worth 8.83. The Opus attempt's numbers agree: word TF-IDF scores 51.6 and the full system 72.0.
   Source: source-RESULTS-fable.md, Findings 2 and the Log table in "Round 2 — ArguAna matching"; source-RESULTS-opus.md, Findings 1.

3. Draft (line 45): "The findings of the [Opus write-up] and the [Fable write-up] carry the full scoreboards and seed variance."
   True: the Opus scoreboard table comes before its Answer section, not under Findings. The Fable per-system tables are in its Log, and its Findings section has no seed variance. Only the Opus Findings (item 8) give seed variance.
   Source: source-RESULTS-opus.md, the table at the top and Findings 8; source-RESULTS-fable.md, Log "Round 2", "Round 4" and "Round 5".

## Misleading omissions

1. Draft (line 3): "the only scores above Astra come from training labels on test queries that nearly repeat a training query."
   This holds cleanly for SciFact only. On NFCorpus (48.67, above Astra's 41.18), the label features also add 7.95 on the 136 queries without a twin. The write-up says this gain is not shown to be free of overlap, but not that it is limited to twins. "Mostly" would be accurate.
   Source: source-RESULTS-fable.md, Findings 6.

2. Draft (line 33): "In the Fable attempt, the label vote lifts twins from about 75 to 96. On the 104 claims that share no relevant document with any training claim, it lowers the score from about 74 to 71."
   The draft leaves out that the 150 claims without a twin (by the cosine-0.5 definition) still gain, from 70.57 to 75.18. A reader could infer that every claim without a twin loses. The 104 claims are a stricter split, and making it needs the test qrels.
   Source: source-RESULTS-fable.md, Findings 5.

Count: 3 errors, 2 misleading omissions. Error 1 (the dates) did not stand: the session ran both attempts on 2026-12-06 (see the brief's Answers addendum), so 2 errors held.
