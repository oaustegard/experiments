# Shimmer codebook experiments 1-3 (ARCHITECTURE section 3)

Shimmer (`minishlab/shimmer`, "stock") gives each vocabulary token a sparse code: the token plus up to 15 nearest
neighbours in `minishlab/blink-8M`'s static embedding table, kept when their cosine is at least 0.4. Fable (a Claude model consulted as architect) showed the
codes are a closed form of that table (`../probe/p14.py`), so `build_codebook.py` rebuilds them with other settings and
no training. "Hygiene" drops tokens whose query weight is under 0.1 (punctuation, stopwords). The index keeps at most
300 postings per chunk by raising an impact floor; that is "pruned". Query sets: BEIR-4 (SciFact, NFCorpus, FiQA,
ArguAna), the muninn-search-ettin blog queries, and the 450 site queries in `../eval/fixtures/` (free wording,
reworded with no shared content words, and navigational). Shipped 2026-12-07 as
`oaustegard.github.io/scripts/site-search/model-wide/` (search index only; the catalog stays on stock).

**Ship N=15 neighbours, min cosine 0.2, hygiene** (`model-winner/`, 4.4 MB and gitignored; rebuild it with
`build_codebook.py --neighbours 15 --min-cos 0.2 --hygiene --out model-winner`). Same index budget as ARCHITECTURE.md §1.4
(<= 300 postings per chunk, impact floor 51/255 on blog chunks, 56/255 on site chunks), paired 95% CIs vs stock Shimmer:

| set (pruned index) | stock | winner | delta [CI] |
|---|---|---|---|
| BEIR-4 macro nDCG@10 | 0.4249 | 0.4353 | +0.0105 [+0.0064, +0.0146] |
| BEIR-4 macro R@100 | 0.6760 | 0.6898 | +0.0138 [+0.0078, +0.0204] |
| muninn reworded MRR@10 | 0.2458 | 0.3026 | +0.0568 [+0.0260, +0.0906] |
| muninn free MRR@10 | 0.9454 | 0.9410 | -0.0044 [-0.0140, +0.0008] |
| site reworded MRR@10 (held out) | 0.0479 | 0.0830 | +0.0351 [+0.0121, +0.0638] |
| site reworded hit@5 | 0.0533 | 0.1200 | +0.0667 [+0.0333, +0.1067] |
| site nav MRR@10 | 0.8891 | 0.8928 | +0.0037 [-0.0030, +0.0142] |
| site free MRR@10 | 0.9472 | 0.9489 | +0.0017 [-0.0067, +0.0117] |
| site all 450 MRR@10 / hit@5 | 0.6281 / 0.6711 | 0.6416 / 0.6933 | +0.0135 [+0.0047, +0.0240] / +0.0222 [+0.0111, +0.0378] |

Postings per chunk: 295.7 (blog), 298.5 (site), 293-296 (BEIR docs); stock after the same pruning: 181 / 262 / 240-299.
Unpruned the winner holds 770 / 1,228 per chunk: reworded +0.0746 [+0.0423, +0.1119], site all +0.0159 [+0.0053, +0.0279],
so the extra postings add little. Held to stock's own unpruned size (`iso`): BEIR +0.0112 [+0.0069, +0.0156], muninn
reworded +0.0394 [+0.0115, +0.0717], site reworded +0.0349 [+0.0121, +0.0637].

**Experiment verdicts.** 1, the wider codebook: PASS (reworded +0.03 with CI above 0 on both muninn and site; free and nav within 0.01; BEIR
above stock, not below). 2, hygiene alone: PASS (below). 3, a vocabulary row per jargon word plus aliases: FAIL on the
strict test (below), so jargon rows stay out of the search model. The alias table is the one part of exp 3 worth keeping, as a rewrite applied to queries and documents alike.
## Stock reproduction (asserted on every build)

    stock reproduction: nnz stock 76292 rebuilt 76292, max |diff| 0.000e+00

Stock per-dataset BEIR nDCG here equals `eval/results/beir.json` (0.6884/0.3374/0.2516/0.4230).
`model-winner` reloads via `SparseStaticModel.from_pretrained` and reproduces the grid run exactly.
## Grid (pruned, <= 300 postings/chunk; deltas vs stock pruned; CIs in `results/grid.json`)

Below, C is the minimum cosine for a neighbour to enter a code. N=25 and 40 at C=0.4 equal N=15 (omitted); at C=0.3 they differ from N=15 by <= +0.005 on reworded (omitted).

| config | BEIR nDCG | muninn rew | muninn free | site rew | site nav | site free | postings blog/site |
|---|---|---|---|---|---|---|---|
| stock (15, 0.4) | 0 | 0 | 0 | 0 | 0 | 0 | 181/262 |
| 15, 0.4 hyg | +0.005 | +0.001 | -0.004 | +0.001 | -0.001 | 0.000 | 161/238 |
| 15, 0.3 | +0.005 | +0.025 | -0.004 | +0.011 | +0.001 | +0.004 | 299/298 |
| 15, 0.3 hyg | +0.006 | +0.031 | -0.004 | +0.016 | 0.000 | +0.004 | 298/298 |
| 15, 0.25 / hyg | +0.006 / +0.008 | +0.040 / +0.045 | -0.004 | +0.030 / +0.030 | +0.004 | +0.004 | 299 / 296 |
| 25 and 40, 0.25 / hyg | +0.006 / +0.009 | +0.049 / +0.055 | -0.004 | +0.034 / +0.035 | +0.004 | +0.004 | 296/298 |
| 15, 0.2 / hyg | +0.007 / **+0.011** | +0.055 / **+0.057** | -0.004 | +0.028 / **+0.035** | +0.004 | +0.002 | 293 / 296 |
| 25 and 40, 0.2 / hyg | +0.003..+0.006 / +0.008..+0.009 | +0.052..+0.060 / +0.057..+0.060 | -0.004..-0.003 / -0.001..-0.008 | +0.039..+0.040 / +0.044..+0.046 | +0.004 | +0.002 | 293 / 298 |

Selection rule, fixed before opening the site set: among configs passing the exp 1 gates on muninn and BEIR, maximise
(muninn reworded + BEIR nDCG delta), pruned index, and take the smallest N within 0.005 of the top (15/0.2/hyg 0.067,
40/0.2/hyg 0.068, 25/0.2/hyg 0.066). Site then confirmed it; it alone would have favoured 25/0.2/hyg (+0.0465), within the CIs.
Hygiene adds +0.001 to +0.005 BEIR at every C and costs nothing elsewhere except N=40 muninn free (-0.008).
C=0.2 is the grid edge and the trend is still rising, so a C of 0.15 is untested and may be better.
## Experiment 2: hygiene (rows with query weight < 0.1 lose expansion; those dimensions leave the index)

Isolated on the stock codebook (15, 0.4, hyg) against stock, pruned index: BEIR +0.0047 [+0.0030, +0.0064], muninn free
-0.0039 [-0.0106, 0.0000], muninn reworded +0.0013, site free 0.000, nav -0.0008, reworded +0.0006: all inside 0.005.
Largest posting list as a share of chunks, stock vs hygiene: blog 99% (`.`, `the`, `,`) vs 67% (`is`); site 91% vs 65%.
Gate (under 80%) passes for hygiene only. Postings per chunk fall 181 -> 161 (blog) and 262 -> 238 (site). The winner's
largest list is 66% (blog) and 62% (site); without hygiene at C=0.2 it is 98% and 91%.
The dimension cut (`qw >= 0.1`) is an index-builder step (zeroing a diagonal would change the length norm); the model
config records it as `hygiene` and `eval_grid.py` applies it.
## Experiment 3: jargon rows (diagonal 1.0 only) plus alias table

Mined 1,211 whole words from the site corpus (`mine_jargon.py`: WordPiece-fragmented, document df >= 5, alphabetic, not an
inflection of a one-token stem; top: oskar, austegard, muninn, webgpu, cosine, haiku, remex, llm, bluesky, wgsl).
35 aliases (`jargon.json`): `bsky`->`bluesky`, `at protocol`->`atproto`, `web gpu`->`webgpu`, `llms`/`repos`->`llm`/`repo`,
plus bigram merges mined from the corpus (`hugging face`, `onnx runtime`; some noise: `per query`). Not hand-pruned.

Metric: literal AP of the 40 most frequent jargon words as one-word queries over site chunks (relevant = whole-word match).
Stock gets 0.9335 here (ARCHITECTURE quotes 0.952 on its own term list).

| variant (vs base) | literal AP | alias-target AP | BEIR | muninn free / rew | site free / rew / nav |
|---|---|---|---|---|---|
| stock | 0.9335 | 0.386 | | | |
| rows + aliases on stock | 0.9769 (+0.043 [-0.000, +0.089]) | 0.822 | -0.0007 | -0.005 / +0.013 | -0.002 / -0.001 / +0.005 [-0.000, +0.014] |
| rows only on stock | 0.9974 (+0.064 [+0.030, +0.107]) | 0.213 | -0.0007 | -0.005 / +0.013 | -0.002 / -0.001 / +0.005 |
| aliases only on stock | 0.9152 (-0.018 [-0.044, -0.002]) | 0.700 | 0 | 0 / 0 | -0.003 / 0 / 0 |
| rows + aliases on winner | 0.9769 (vs 0.9208: +0.056 [+0.008, +0.107]) | 0.820 | 0.000 | 0.000 / 0.000 | -0.006 / +0.007 / +0.008 [0.000, +0.019] |
| rows only on winner | 0.9974 | 0.213 | 0.000 | 0.000 / 0.000 | -0.006 / +0.007 / +0.008 |

Criteria: literal AP to 0.98 (rows + aliases reach 0.977: miss by 0.003; rows alone 0.997), nav +0.005 (met on stock,
+0.0049, and on the winner, +0.0081, but both CIs touch 0), free and reworded within 0.005 (muninn free -0.0047 on stock
and site free -0.0056 on the winner are at or past the line, with CIs of +-0.01). Fable's earlier probe saw reworded fall by 0.008 to 0.020 with jargon rows; here,
reworded here is flat to positive (+0.013 muninn on stock, +0.007 site on the winner, CIs include 0). Aliases lower literal AP (they rewrite `repository`
to `repo`, so queries for the longer word lose exact matches) but lift alias-target AP from 0.39 to 0.70 (aliases only).
Rows alone lower alias-target AP (0.213 vs 0.386): a whole-word `bluesky` row no longer matches `bsky`'s old pieces; the
alias table carries that. Verdict: FAIL as a search change. What shipped (2026-12-07): no jargon rows anywhere (the catalog runs on stock
Shimmer), and eight hand-picked aliases from the table (`bsky`, AT Protocol, WebGPU, WebAssembly and SparseUp spellings)
in `oaustegard.github.io/scripts/site-search/aliases.json`.
## Caveats

- Site queries: 150 per type, one author, one corpus; reworded CIs (0.05 MRR base) are wide.
- Jargon words were mined from the site corpus the queries run on: the nav gain is partly in-sample.
- muninn corpus is the 180-page 2026-11-05 snapshot (`eval/muninn.py` primary); BEIR docs are long, so the 300 cap bites
  stock too (stock floors 16-37). The `iso` columns in `results/grid.json` give the equal-size comparison.
- `model-winner` has the stock tokenizer; jargon variants need `aliases.json` applied to text first (JS must replicate).
## Files

`build_codebook.py` (builder + stock assertion), `eval_grid.py` (scoring through `eval/` helpers; per-query arrays in
`results/perq/`), `aggregate.py` -> `results/grid.json`, `postings_stats.py`, `mine_jargon.py` -> `jargon.json`,
`jargon_ap.py`, `run_*.sh`. `cache/` (9 MB blink neighbours) is gitignored.
