# A domain Shimmer for MSD: what it takes, and how it scores

Question (Oskar, 2026-12-07): what does it take to tune Shimmer for a specialty corpus full of biochemical and
product names and their synonyms, and could it replace BM25 as the lexical half of a hybrid search? The test set
is the MSD analyte catalog fixture from the earlier tag-vector work (`sparseup-v2-msd-vocab`): 1,241 catalog
documents, and queries that name an analyte by catalog name, gene symbol or MeSH heading (the three columns
below), with that analyte's documents as the relevant set. The tag vector is a binary vector of dictionary
concepts; SparseUp v2 is a learned sparse encoder, here with trained vocabulary rows.

## Answer

A domain Shimmer needs no sparse trainer. The cheap, decisive part is a dictionary: rewrite every catalog/HGNC spelling to
one canonical form in queries and documents (arm A, 11 s of Python, no model change) lifts R@10 from 0.623 to 0.768
(+0.145 [+0.110, +0.179]). One diagonal-only row per concept (B) adds +0.038 over A, and dictionary edges (C) a further
+0.013 [+0.002, +0.026] over B, ending at **0.819** (+0.196 [+0.153, +0.238] vs stock). That beats the tag vector (0.746,
+0.073 [+0.049, +0.098]), TF-IDF (0.646), BM25 (0.598 bm25s; 0.616 recorded) and vocab-tuned SparseUp v2 (0.800, point
estimate only: its per-query rows were not kept, so no CI). Beating BM25 is mostly the dictionary, though: **BM25 on the
same rewritten text scores 0.747**, so C's margin over an alias-aware BM25 is +0.072 [+0.040, +0.104]. A domain table
distilled from PubMedBERT (D) is no better than A (0.756, -0.012 [-0.034, +0.010]) at 4 minutes of distillation.
As a hybrid, z-fusing C with BM25 gives **0.841** (+0.022 [+0.007, +0.038] over C alone, +0.243 over raw BM25). So it
replaces BM25 as the lexical leg only once aliases are rewritten; fusing with BM25 still adds a little on top.
Total build cost: about 1 hour of labour if the alias dictionary exists (here it came from earlier work), about 2 CPU
minutes for A-C, ~10 CPU minutes for D. Without a curated dictionary the labour is the dictionary, not the model.

## Arms (test split: 91 concepts, 260 queries; R@10 / MRR; CI = paired bootstrap vs stock, 1,000 resamples, seed 0)

| arm | catalog | symbol | MeSH | **all R@10** | Δ vs stock [95% CI] | MRR | SciFact nDCG@10 |
|---|---|---|---|---|---|---|---|
| stock Shimmer | 0.692 | 0.540 | 0.625 | 0.6228 | - | 0.906 | 0.6884 |
| BM25 (bm25s, raw) | 0.664 | 0.504 | 0.612 | 0.5977 | -0.025 [-0.050, +0.001] | 0.861 | - |
| BM25 on rewritten text | 0.770 | 0.779 | 0.696 | 0.7468 | +0.124 [+0.083, +0.164] | 0.891 | - |
| A alias rewrite | 0.787 | 0.808 | 0.713 | 0.7675 | +0.145 [+0.110, +0.179] | 0.950 | 0.6918 (+0.003 [-0.000, +0.008]) |
| B A + diagonal rows | 0.833 | 0.887 | 0.709 | 0.8059 | +0.183 [+0.138, +0.228] | 0.954 | 0.6860 (-0.002 [-0.009, +0.004]) |
| C B + dictionary edges | 0.833 | 0.897 | 0.738 | 0.8192 | +0.196 [+0.153, +0.238] | 0.955 | 0.6846 (-0.004 [-0.011, +0.002]) |
| D PubMedBERT static table + rewrite | 0.779 | 0.800 | 0.694 | 0.7558 | +0.133 [+0.094, +0.173] | 0.943 | 0.6896 (+0.001 [-0.019, +0.021]) |
| E1 C + raw BM25, z-fused (λ=0.5 from dev) | 0.866 | 0.887 | 0.777 | **0.8411** | +0.218 [+0.180, +0.256] | 0.967 | - |
| E2 C + rewritten BM25 (λ=1) | 0.861 | 0.900 | 0.760 | 0.8370 | +0.214 [+0.172, +0.254] | 0.973 | - |
| ref: tag vector / TF-IDF | | | | 0.746 / 0.646 | | | |
| ref: tuned SparseUp v2 / stock | | | | 0.800 / 0.683 | | | 0.744 / 0.748 |

Pairwise (test, R@10): B-A +0.038 [+0.014, +0.063]; C-B +0.013 [+0.002, +0.026]; C-tag vector +0.073 [+0.049, +0.098];
C-TF-IDF +0.173 [+0.132, +0.214]; C-BM25(rewritten) +0.072 [+0.040, +0.104]; A-tag vector +0.022 [-0.013, +0.056];
D-A -0.012 [-0.034, +0.010]; E1-C +0.022 [+0.007, +0.038]; E1-tag vector +0.095 [+0.068, +0.124]; E2-C +0.018 [-0.001, +0.035].
SciFact: A-D change nothing beyond noise (all CIs span 0), so the domain rows cost no general retrieval.

## What each arm is, and what it cost

| arm | what changes | CPU | labour |
|---|---|---|---|
| A | `SpanTagger` (msd_vocab.py, 4,055 alias keys) rewrites spans to the ASCII first catalog name; stock model | 10.8 s rewrite, 0.1 s encode 1,241 docs | needs the alias dictionary (catalog + HGNC: ~20 min to rebuild from the downloaded HGNC file; the dictionary logic itself is prior work) |
| B | 696 whole-word tokens `msdcNNNN` appended to `tokenizer.json`, C[new,new]=1.0, matrix 30,696 square | 0.2 s build + encode | 15 lines; rewrite targets the new token |
| C | concept row codes its name/symbol/HGNC-name tokens at weight w; optional reverse edge. 16 configs swept on dev (115 queries, 39 concepts) | 3.3 s for the whole sweep | 30 lines |
| D | `NeuML/pubmedbert-base-embeddings` teacher, 31,066 rows x 256 (30,521 + 545 concept words; 151 already in vocabulary), PCA 256, SIF 1e-4, closed form | **234.6 s wall, 581 CPU s** distill (4 CPUs); 37 s closed-form sweep; 678 CPU s total | pip extras `model2vec[distill]`, ~45 lines; checkpointing added but the job never neared 40 min |
| E | z over the union of each side's top 100, per query, λ on dev | 1 s | 20 lines |

Timing note: the container is noisy. The same teacher pass ran at 4 s per 2,048-token chunk and at 113 s per chunk on
different minutes. Wall figures above are from the clean run.

## Findings

1. **The dictionary does most of the work.** A alone gives +0.145 and lifts BM25 by +0.150 (0.598 to 0.747). Against the
   fair BM25, the model-side gains are B +0.059 and C +0.072. Where stock Shimmer trails TF-IDF (0.623 vs 0.646), the cause is
   vocabulary: it scores gene-symbol queries at 0.54.
2. **Diagonal rows help here, unlike on the site-search probe** (ARCHITECTURE.md found them neutral): +0.038 [+0.014,
   +0.063], symbols 0.81 to 0.89. A concept's own dimension is the label; the probe's rows had no alias rewrite behind them.
3. **Dictionary edges are small.** Forward edges (concept row codes its name tokens) at w=1.0 were best on dev, but all
   forward configs sit within 0.002 on dev (0.850-0.852) and w=1.0 is the grid edge; the reverse edge (name token codes
   the concept) hurts, down to 0.744 at w=1.0. Test gain over B is +0.013, CI barely excludes 0.
4. **A distilled biomedical table does not add over aliasing.** D ties A. Its dev-chosen cosine floor was 0.7, the grid
   edge (dev 0.740, 0.778, 0.814, 0.829 at 0.4, 0.5, 0.6, 0.7): the stock 15 neighbours at cos 0.4 over-expand a
   PCA-256 table (1,503 non-zeros per document at 0.4, 314 at 0.7). A floor above 0.7 was not tried. Dev 0.829
   vs test 0.756 shows dev concepts are easier; compare arms within a split, not across.
5. **Fusion with BM25 helps modestly and is the best number.** z-fusion over RRF as in eval/msd.py. E1's gain over C is
   +0.022 [+0.007, +0.038]; with alias-rewritten BM25 the gain is +0.018 and the CI touches 0. MeSH queries gain most (0.738 to 0.777).
6. **Form pattern.** MeSH-heading queries stay the weakest (0.71-0.78): the heading often names a concept family, not
   an alias the dictionary holds.

## Caveats

- Aliases and relevance both derive from the same catalog/MeSH world: the tagger was built for the tag-vector study,
  and relevance is MeSH indexing. This measures learning the catalog, not generalising to analytes outside it.
- The HGNC file (gene nomenclature, from genenames.org) was re-downloaded on 2026-12-07; the rebuilt vocab matches the original exactly (696 concepts, 4,055 keys,
  concept idx alignment checked on all 130 concepts).
- The stock row reproduces eval/msd.py (0.6228). BM25 here is bm25s (0.598); the 0.616 recorded in the earlier tag-vector work is rank_bm25.
- Tuned SparseUp v2 has no per-query rows, hence no paired CI against it. Its 0.800 uses a 4,000-step training run and
  the same rewrite idea; Shimmer C reaches it with no training, which is not a like-for-like quality claim.
- One teacher (PubMedBERT) and one table size; D's grid edge is unresolved. The MRR gains are mostly from tied top ranks.
- The alias rewrite is run in Python (greedy longest match). Shipping it to a browser needs a JS port.
- Product names (MSD kit names) were not in this fixture; "product names and synonyms" here means analyte names, symbols
  and HGNC aliases. `../sparseup-v2-msd-probe/data/msd_products.txt` exists but was not used.

## Files

`lib.py` shared code; `run_abc.py` (A-C, dev sweep); `run_d.py` (distill, closed form, dev sweep; args: teacher tag 1);
`run_e.py` (fusion, `python3 run_e.py pubmedbert`); `scifact.py` (guard; with `pubmedbert` for D). `results/`: abc.json,
d_pubmedbert.json, e.json, c_vs_b.json, scifact.json, scifact_pubmedbert.json. `vb/` rebuilds vocab.json (from data/hgnc.txt,
gitignored along with model_pubmedbert/ and caches). Run order: run_abc, run_d, scifact, run_e.
