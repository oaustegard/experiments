# recall-ranking: how Muninn's memory search should order its matches

Muninn is an AI assistant's long-term memory: about 5,300 short notes in a SQLite (Turso) table, written and searched
by the assistant itself. Its search function, `recall()`, finds the notes that contain any of the query's words
(SQLite's FTS5 full-text index), scores each by BM25 (a standard word-match score), and multiplies that score by three
boosts. A note's `priority` (-1 to 2, set by whoever writes the note) multiplies it by up to 1.6, its age divides it by
`1 + 0.01 x age in days` (so a 100-day-old note keeps half), and its `confidence` (0 to 1) multiplies it by up to 1.15.
The same formula runs in Muninn's Python library (`remembering/scripts/turso.py`) and its hosted MCP server
(`muninn-mcp/src/turso.ts`). Comparing Muninn with another memory library, MnemoCore, raised two questions: do these
boosts help, and would Shimmer, a sparse retrieval model whose word lookups also cover related words, find more?

Names used below: **FTS5 BM25** is recall()'s own match and score with no boosts; **deployed** is the formula as it
runs today; **formula** is the same formula with three broken timestamps repaired (Finding 4).

## Answer

The boosts make search worse, and Shimmer does not make it better. recall() should rank by FTS5 BM25, optionally
times the harmless confidence boost.

On 160 queries for notes sampled evenly across the store ("free" queries, which may share words with the note), FTS5 BM25 puts the wanted note in the top five 86.9% of the time. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/fts5/hit@5]] -->
Deployed manages 65.0%. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/deployed/hit@5]] -->
Most of the loss is the age term: on notes older than 90 days the formula finds 51.4%. <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/deployed formula, t repaired/hit@5]] -->
FTS5 BM25 finds 87.5% of those notes. <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/raw bm25/hit@5]] -->
On notes under 30 days old it gains nothing reliable: 96.7% against 93.3% (30 queries). <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/0-30d/deployed formula, t repaired/hit@5]] -->
The rest is three notes whose broken timestamp puts them first in every search they match.
Shimmer alone finds 85.6%, no better than FTS5 BM25, and fused with it adds no top-five hits. <!-- @evidence[[results/results.json#/corpora/live/sets/free/arms/shimmer/hit@5]] -->

Evidence that real searches mostly want recent notes would change this; these queries ask for every note equally.

## Findings

1. Ranking by FTS5 BM25 times the confidence boost alone finds 0.169 more targets in the top five than the formula on the live corpus, 95% CI 0.113 to 0.231 (Round 1, `ablation_deltas_vs_repaired`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/ablation_deltas_vs_repaired/confidence only-deployed formula, t repaired/hit@5/d]] -->
   The same comparison on the fixture corpus gives 0.106 (CI 0.0625 to 0.156; Round 1). <!-- @evidence[[results/results.json#/corpora/fixture/sets/free/ablation_deltas_vs_repaired/confidence only-deployed formula, t repaired/hit@5/d]] -->
2. The age term costs most on old notes: the formula puts 0.514 of the 72 live targets older than 90 days in the top five, FTS5 BM25 0.875 (Round 1, `hit@5_by_target_age`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/90-maxd/deployed formula, t repaired/hit@5]] -->
   On the 58 targets aged 30 to 90 days the two are about level, 0.810 against 0.828 (Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/free/hit@5_by_target_age/30-90d/deployed formula, t repaired/hit@5]] -->
   Gentler settings recover most but not all of the loss: an age rate of 0.001 in place of 0.01 reaches 0.825, and priority 0.1 with age 0.001 reaches 0.844, against 0.875 for confidence alone (Round 1, `ablation`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/ablation/priority 0.1, recency 0.001/hit@5]] -->
3. The priority boost mostly records when a note was written. Among active notes, 60-75% of each month's notes from January to September have priority 1, against 9% of December's; both of today's write paths (the Python library and the MCP server) default to 0, and notes are rarely given a priority by hand (Round 1, store query grouped by `created_at` month).
   On the fixture, the formula puts 0.685 of priority-0 targets in the top five, against 0.944 for FTS5 BM25 (Round 1, `hit@5_by_target_priority`). <!-- @evidence[[results/results.json#/corpora/fixture/sets/free/hit@5_by_target_priority/0.0/deployed formula, t repaired]] -->
4. Three live notes hold note text in the timestamp column `t`. SQLite's FTS5 bm25 is negative (lower is better), so recall() sorts `ORDER BY composite ASC`; `julianday(t)` of text is NULL, the whole composite is NULL, and SQLite sorts NULL before every number in ascending order. Those three notes come first in every search they match (Round 1, checked against the live table).
   Repairing those three alone recovers 0.056 top-five hits on the live set (Round 1, `ablation_deltas_vs_deployed`). <!-- @evidence[[results/results.json#/corpora/live/sets/free/ablation_deltas_vs_deployed/deployed formula, t repaired-deployed/hit@5/d]] -->
5. Shimmer finds no more notes than FTS5 BM25: alone its top-five rate is lower on both corpora with intervals that include zero, and merged with FTS5 BM25 by reciprocal-rank fusion it adds no top-five hits on either (Round 1, `deltas_vs_fts5`).
   With a wider Shimmer codebook (more related words per word) the merge raises live MRR@10 by 0.039 (CI 0.014 to 0.068) but fixture MRR@10 by only 0.002 (CI −0.025 to 0.027; Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/free/deltas_vs_fts5/rrf(fts5,shimmer_w)-fts5/mrr@10/d]] -->
6. A query that shares no word with its note is found by none of the word-matching rankings tested. In the live "reworded" set, 76.9% of the queries share no word other than stopwords with their note (Round 1). <!-- @evidence[[results/results.json#/corpora/live/sets/reworded/query_content_overlap/share_zero]] -->
   Every ranking, Shimmer included, puts at most 1 of the set's 160 targets in the top five. A model that encodes the query (an embedding) might; none was tested.

## Method

Known-item search: each query targets one note, and the score is where that note ranks among all notes. Claude Haiku
wrote two queries per target from the note's first 1,500 characters, with the prompt in `query_prompt.md`: "free" (3
to 8 words, may share words with the note) and "reworded" (no word of the note other than stopwords). Targets were
sampled among notes of 150 to 5,000 characters. Two corpora, each with its own 160 targets:

- **live**: every note on 2026-12-18 that is neither deleted nor replaced by a newer version (5,336), targets sampled
  with seed 1, uniform over the store (ages 17 / 70 / 274 days at the 10th / 50th / 90th percentile). The Answer uses this.
- **fixture**: 3,457 notes pinned on an earlier date for other experiments here (`sparseup-tag-probe/fixture.json`,
  each text checked against its recorded sha256), targets sampled with seed 0. All are 103 to 276 days old, so it
  cannot show what the age term does for new notes, and its reworded queries share some words with their notes
  (21% of their words on average), so its reworded results are not reported above.

Rankings: **FTS5 BM25** rebuilds recall()'s index in a local SQLite with the production table definition (tokenizer
`porter unicode61`; columns id, summary and tags with BM25 weights 0, 1 and 1) and its query builder (the query's
words joined by OR, each as a prefix match). **Deployed** multiplies in the three boosts as the SQL does, with ages
from SQLite's `julianday()` and NULL scores sorted first. The variants below change the coefficients (priority, age
rate, confidence) and take the three broken timestamps from each note's `created_at`:

| variant | coefficients | live top five |
|---|---|---|
| formula | 0.3, 0.01, 0.15 | 0.706 |
| no priority boost | 0, 0.01, 0.15 | 0.713 |
| no age term | 0.3, 0, 0.15 | 0.819 |
| age rate 0.001 | 0.3, 0.001, 0.15 | 0.825 |
| priority 0.1, age rate 0.001 | 0.1, 0.001, 0.15 | 0.844 |
| confidence only | 0, 0, 0.15 | 0.875 |
| FTS5 BM25 | 0, 0, 0 | 0.869 |

Also run, each on its own and merged with FTS5 BM25 by reciprocal-rank and z-score fusion: a second BM25
implementation (bm25s, stemmed, live top five 0.844), Shimmer (`minishlab/shimmer`, 0.856), the wider Shimmer codebook
(`shimmer/codebook/model-winner`, 0.863) and a word plus character n-gram TF-IDF (0.856). Metrics: hit@k (the target is
in the top k) for k = 1, 5, 10, and MRR@10 (mean reciprocal rank of the target, 0 past rank 10); paired bootstrap 95%
CIs over queries (1,000 resamples, seed 0). Not modelled: recall()'s fallback that searches by the tags of the first
matches when fewer than three notes match, which these queries never trigger. Run: `python3 -I recall-ranking/run.py`.
It reads the memory store, so it needs Muninn's Turso credentials, and the fixture texts from
`shimmer/eval/fetch_memories.py`. Note texts and queries are private and stay in `data/`, which is gitignored.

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

### 2026-12-19: shipped

recall() and recall_batch() now rank by FTS5 BM25 times the confidence factor; the priority and age factors are
gone (muninn-utilities 28517e2, release v5.23.0). muninn-mcp's TypeScript copy of the query got the same change
(0df6b46), and the Worker was deployed the same day. A new test in muninn-utilities,
`remembering/tests/test_ranking.py`, runs the generated SQL on a local FTS5 table; it fails on the old formula and
passes on the new one. The three notes with text in the timestamp column were repaired: the text was appended to
each note and the timestamp set to the note's creation time. After the deploy, a live search that one of them
matches ranked it fifth behind closer matches instead of first.
