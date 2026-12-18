# recall-ranking: how Muninn's memory search should order its matches

Muninn is an AI assistant's long-term memory: about 5,300 short notes in a SQLite (Turso) table. Its search tool,
`recall()`, finds the notes that contain any of the query's words (SQLite's FTS5 full-text index) and orders them
by a score: BM25 (a standard word-frequency match score), multiplied by three boosts. A note gains up to 1.6x for a high `priority` field
(0, 1 or 2), loses value with age (`1 / (1 + 0.01 x age in days)`, so half at 100 days), and gains up to 1.15x for
a high `confidence`. The same formula runs in the Python library (`remembering/scripts/turso.py`) and in the hosted
MCP server (`muninn-mcp/src/turso.ts`). The question came from comparing Muninn with another memory library: do the
boosts help, and would Shimmer, a sparse retrieval model that also matches related words a note does not contain, find more?

## Answer

The boosts make search worse, and Shimmer does not make it better.

On 160 queries for notes sampled across Muninn's memory store, plain text-match score puts the wanted note in the top five 86.9% of the time. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/fts5/hit@5]] -->
The deployed formula manages 65.0%. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/deployed/hit@5]] -->
The age term does most of the damage: for notes older than 90 days the formula finds 51.4% in the top five. <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/deployed formula, t repaired/hit@5]] -->
Without any boost the same notes reach 87.5%. <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/raw bm25/hit@5]] -->
On notes under 30 days old the formula gains nothing reliable: 96.7% against 93.3%, over 30 queries. <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/0-30d/deployed formula, t repaired/hit@5]] -->
Three notes hold text in their timestamp column, which makes the formula NULL; SQLite sorts NULL first, so they lead every search they match.
Shimmer alone finds 85.6%, below the text index, and fused with it adds no top-five hits. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/shimmer/hit@5]] -->

Evidence that real searches mostly want notes from the last few weeks would change this; these queries ask for any note equally.

## Findings

1. Dropping the priority and age boosts (keeping confidence) raises live top-five hits by 0.169, 95% CI 0.113 to 0.231, with the bad timestamps repaired in both arms (Round 1, `results.json` `ablation_deltas_vs_repaired`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/ablation_deltas_vs_repaired/confidence only-deployed formula, t repaired/hit@5/d]] -->
   On the second, older corpus (the fixture; see Method), removing all three boosts gains 0.1125 (CI 0.0625 to 0.1625; Round 1). <!-- @evidence[[results/results.json#/corpora/fixture/sets/free/ablation_deltas_vs_repaired/raw bm25-deployed formula, t repaired/hit@5/d]] -->
2. The age term costs most on old notes: 0.514 top-five for the 72 live targets older than 90 days, against 0.875 without boosts (Round 1, `hit@5_by_target_age`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/deployed formula, t repaired/hit@5]] -->
   It is about level on the 58 targets aged 30 to 90 days: 0.810 under the formula, 0.828 without (Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/30-90d/deployed formula, t repaired/hit@5]] -->
3. The priority boost tracks when a note was written more than how much it matters: priority 1 was the norm until September (60-75% of each month's notes) and is 9% of December's, as both write paths default to 0 (Round 1, store query by `created_at` month).
   On the fixture, priority-0 targets fall to 0.685 top-five under the formula, from 0.944 without it (Round 1, `hit@5_by_target_priority`). <!-- @evidence[[results/results.json#/corpora/fixture/sets/free/hit@5_by_target_priority/0.0/deployed formula, t repaired]] -->
4. Three live notes written on 2026-08-03 hold note text in the timestamp column `t`; `julianday(t)` is NULL, the composite is NULL, and `ORDER BY composite ASC` puts them first (Round 1, checked against the live table).
   Repairing those three alone recovers 0.056 top-five hits on the live set (Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/free/ablation_deltas_vs_deployed/deployed formula, t repaired-deployed/hit@5/d]] -->
5. Shimmer does not help recall: alone it scores no better than the text index on either corpus (lower point estimates, CIs touching zero), and merging its ranking with the text index's (reciprocal-rank fusion) adds no top-five hits on either (Round 1, `deltas_vs_fts5`).
   The same merge with a wider variant of Shimmer (its codebook, the table of word vectors it looks up) raises live MRR@10 by 0.039 (CI 0.014 to 0.068) but fixture MRR@10 by only 0.002 (CI −0.025 to 0.027; Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/free/deltas_vs_fts5/rrf(fts5,shimmer_w)-fts5/mrr@10/d]] -->
6. When a query shares no word with its note, no word-matching method finds it. Of the live reworded queries, 76.9% share no content word with their note (Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/reworded/query_content_overlap/share_zero]] -->
   Every arm, Shimmer included, puts at most 1 of those 160 notes in the top five; a model that encodes the query (an embedding) might find them; this experiment did not test one.

## Method

Known-item search: each query targets one note, and the score is where that note ranks among all notes.
Claude Haiku wrote two queries per target from the note's first 1,500 characters: "free" (3 to 8 words, may share
words with the note) and "reworded" (no content word of the note). Two corpora, each with its own 160 targets:

- **fixture**: the 3,457 notes of `sparseup-tag-probe/fixture.json` (texts verified by hash), targets sampled
  with seed 0. All are 103 to 276 days old on 2026-12-18, so this set cannot show what the age term does for new notes.
  Its reworded queries leak (21% of their stemmed content words occur in the note).
- **live**: every active note on 2026-12-18 (5,336), targets sampled uniformly with seed 1 (ages 17 / 70 / 274 days at
  the 10th / 50th / 90th percentile).

Arms: `fts5` reproduces recall()'s match and BM25 in a local SQLite with the production table definition
(`porter unicode61`, summary + tags, column weights 0/1/1) and query builder (OR of quoted prefix terms). `deployed`
multiplies in the boosts as the SQL does, with ages from SQLite's own `julianday()` and NULL rows sorted first.
Ablation variants change the three coefficients; every variant except `deployed` takes the three bad timestamps from
`created_at`. Also: BM25 (bm25s), unmodified Shimmer, the wider Shimmer codebook (`shimmer/codebook/model-winner`), a
word + character TF-IDF, and reciprocal-rank and z-score fusions of each with `fts5`. Metrics: hit@k (the target is in the top k) for k = 1, 5, 10, and MRR@10 (mean reciprocal rank of the target, 0 past rank 10);
paired bootstrap 95% CIs over queries (1,000 resamples, seed 0). Not modelled: recall()'s tag-expansion stage, which
fires only below three matches. Run: `python3 -I recall-ranking/run.py` (needs `shimmer/eval/fetch_memories.py`
first and the remembering skill's Turso credentials). Note text and queries stay in `data/`, which is gitignored.

## Log

### 2026-12-18: round 1

Asked: run Shimmer against BM25 on Muninn's memories. The existing Shimmer suites tested the Muninn blog (shimmer
+0.047 top-five on reworded queries, CI spanning zero) and a citation task where a whole note is the query (Shimmer
0.675 R@10 against BM25 0.714 and TF-IDF 0.823). Neither looks like a recall() query, so this round wrote short
queries and added recall()'s own ranking as the baseline. That baseline turned out to be the finding.

Live free queries, top-five hits / MRR@10: text index 0.869 / 0.737, deployed formula 0.650 / 0.408, confidence only
0.875 / 0.743, priority 0.1 + age 0.001 0.844 / 0.711, Shimmer 0.856 / 0.737, wider Shimmer 0.863 / 0.739,
reciprocal-rank fusion with wider Shimmer 0.869 / 0.776. Fixture free: text index 0.956 / 0.871, deployed 0.744 / 0.589.

Bugs in this round's own code, both fixed before the numbers above: confidence values stored as text ("high") raised
in Python where SQLite reads them as 0; and in numpy `NaN x 0` stays NaN, so variants without the age term at first
also floated the bad-timestamp rows to the top. A check that "raw bm25" equals the `fts5` arm caught the second.

Cost: four Haiku subagent runs to write 320 queries (about 0.9M subagent tokens), about 20 minutes of CPU.
