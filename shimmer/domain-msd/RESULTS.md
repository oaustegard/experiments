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
**Fusing C with stock SparseUp v2 on alias-rewritten text instead of BM25 gives 0.863** (+0.044 [+0.025, +0.062] over C, +0.022 [+0.011, +0.034] over C + BM25), and that SparseUp arm alone, with no training, scores 0.7995, a tie with the 4,000-step vocab-tuned SparseUp (0.800). Arm F below. **Adding SPECTER3-base, a dense embedder,
to F4 (arm G) holds the identifier queries above at 0.867 (+0.004, within noise).** On a second set of 181 queries that
describe an analyte without naming it, it lifts R@10 from 0.323 to 0.365 (+0.042 [+0.027, +0.058]); SPECTER3 also does
better on alias-rewritten text. Arm G below. Total build cost: about 1 hour of labour if the alias dictionary exists (here it came from earlier work), about 2 CPU
minutes for A-C, ~10 CPU minutes for D, ~25 CPU minutes for G (SPECTER3 is a 0.6B model, also run on every query). Without a curated dictionary the labour is the dictionary, not the model.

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
| F1 stock SparseUp v2, raw text | 0.740 | 0.601 | 0.696 | 0.6830 | +0.060 [+0.037, +0.082] | 0.928 | - |
| F2 stock SparseUp v2, alias-rewritten text | 0.810 | 0.829 | 0.764 | 0.7995 | +0.177 [+0.142, +0.212] | 0.977 | - |
| F3 C + F1, z-fused (λ=0.25 from dev) | 0.875 | 0.907 | 0.777 | 0.8502 | +0.227 | 0.978 | - |
| F4 C + F2, z-fused (λ=1 from dev) | 0.885 | 0.915 | 0.798 | **0.8634** | +0.241 | 0.984 | - |
| F5 C + raw BM25 (0.5) + F2 (λ=1 from dev) | 0.885 | 0.907 | 0.803 | 0.8627 | +0.240 | 0.980 | - |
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

## Arm F: SparseUp v2 as the fusion partner (2026-12-08)

Question (Oskar): z-fusing C with BM25 helped; would C + SparseUp v2 help too? The tuned SparseUp checkpoint was never
saved, so this uses the stock model (`Linkup-Platform/linkup-sparseup-embed-v2`, PyTorch reference `sparseup-v2/pack/ref.py`,
CPU fp32), on the raw texts and on arm A's alias-rewritten texts. Same fusion protocol as E; partner weight from dev.

| test, R@10 (CI paired, 1,000 resamples) | all | vs C | vs E1 (C + BM25) |
|---|---|---|---|
| F1 SparseUp, raw | 0.683 | -0.136 [-0.177, -0.095] | |
| F2 SparseUp, alias text | 0.7995 | -0.020 [-0.047, +0.007] | |
| F3 C + F1 | 0.850 | +0.031 [+0.018, +0.046] | +0.009 [-0.001, +0.019] |
| **F4 C + F2** | **0.863** | +0.044 [+0.025, +0.062] | **+0.022 [+0.011, +0.034]** |
| F5 C + BM25 + F2 | 0.863 | +0.043 [+0.023, +0.063] | +0.022 [+0.012, +0.033] |

1. **The alias rewrite does for stock SparseUp what fine-tuning did.** F2 (0.7995, MRR 0.977) ties the vocab-tuned model
   (0.800, MRR 0.969) that needed 696 new rows and two GPU training stages. F1 reproduces the recorded stock 0.683 exactly.
2. **SparseUp on rewritten text is a better partner for C than BM25.** F4 beats E1 by +0.022 with the CI clear of 0, and the
   gain is spread across forms (catalog +0.019, symbol +0.028, MeSH +0.021), not only MeSH as with BM25.
3. **BM25 adds nothing once SparseUp is in** (F5 = F4). Without the rewrite, SparseUp as partner ties BM25 (F3 vs E1).
4. Cost: SparseUp needs its 150M-parameter encoder at query time (~39-43 active terms per query; 1,241 abstracts encoded in
   ~7 min on 4 CPUs). BM25 needs nothing. The inference-free (tokenizer-only query) mode remains untested.

## Arm H: hierarchy nodes as dimensions (2026-12-08)

Question (Oskar): should the domain vector be hierarchical (MeSH-style) and matryoshka-ordered? Predictions in
PREDICTIONS-hier.md, written before the run. Arm H adds one dimension per hierarchy node to C: MeSH tree ancestors of the
130 fixture headings (197 nodes kept) and HGNC gene groups with their parents (296 nodes, 488 concepts). A concept row codes
each ancestor at alpha^depth; a node name in text adds the node token. Nodes covering >20% of a source's concepts are dropped.
New query sets: one family query per node with >= 2 fixture concepts (text = node name, relevant = union of members'
documents): MeSH 30 dev / 72 test, HGNC 13 / 38. Test R@10, paired CI vs C:

| arm | identifier (260) | MeSH families (72) | HGNC families (38) | nnz/doc |
|---|---|---|---|---|
| C | 0.819 | 0.431 | 0.484 | 418 |
| BM25 raw | 0.598 | 0.397 | 0.484 | |
| H0 both (node-name tokens, no edges) | 0.808 (-0.011 [-0.022, -0.001]) | 0.431 | 0.503 | 420 |
| H HGNC, alpha 1 | 0.822 | 0.456 (+0.025 [+0.010, +0.043]) | 0.771 (+0.287) | 423 |
| H MeSH, alpha 1 | 0.818 | 0.807 (+0.376) | 0.574 (+0.090 [+0.026, +0.158]) | 425 |
| **H both, alpha 1 (dev choice)** | **0.819 (-0.000 [-0.010, +0.010])** | **0.814 (+0.383 [+0.325, +0.443])** | **0.795 (+0.311 [+0.240, +0.382])** | 429 |
| H both, alpha 0.25 | 0.812 | 0.585 | 0.682 | 429 |
| S both (queries expanded too), alpha 0.5 | 0.814 (-0.005 [-0.018, +0.009]) | 0.699 | 0.721 | |
| S both, alpha 0.75 | 0.780 (-0.039 [-0.056, -0.021]) | 0.771 | 0.753 | |
| S both, alpha 1 | 0.748 (-0.071 [-0.094, -0.048]) | 0.797 | 0.758 | |
| H both alpha 1, depth <= 1 / <= 2 | | 0.604 / 0.700 | 0.697 / 0.729 | |

Truncation to each document's top-k weights (test R@10, identifier / MeSH families / HGNC families):

| k | C | H both, alpha 1 |
|---|---|---|
| 8 | 0.583 / 0.325 / 0.416 | 0.518 / **0.843** / **0.863** |
| 32 | 0.749 / 0.397 / 0.487 | 0.739 / 0.815 / 0.818 |
| 64 | 0.797 / 0.406 / 0.490 | 0.791 / 0.793 / 0.795 |
| 128 | 0.818 / 0.425 / 0.492 | 0.819 / 0.811 / 0.795 |
| all (~420) | 0.819 / 0.431 / 0.484 | 0.819 / 0.814 / 0.795 |

1. **Document-side ancestors are free for identifier queries.** Shimmer does not expand queries, so an IL-17A query never
   carries the IL-17 family dimension and siblings cannot blur into it. H both at alpha 1 keeps identifier R@10 at 0.819
   while family queries rise by 0.31-0.38. The sibling-blur cost is real only when queries are expanded too (S): -0.039 at
   alpha 0.75, -0.071 at alpha 1. Alpha 1, the grid edge, won on dev: with nothing to lose on the identifier side, decay only
   lowers a member-mentioning document below one that names the family outright.
2. **The gain belongs to the taxonomy the query is phrased in.** HGNC groups lift HGNC-family queries by +0.287 but MeSH-family
   queries by only +0.025; MeSH nodes lift HGNC families by +0.090. Same-source cells are partly circular (the family's
   relevant set is defined by membership in that same tree), so the cross-source numbers are the conservative ones. Loading
   both trees gets both gains and costs nothing measurable.
3. **The node edges do the work, not the node names.** Node-name tokens alone (H0) add nothing to family queries and cost
   identifier queries 0.011 (MeSH-heading queries contain node names such as "Antigens").
4. **Depth matters.** Parents alone give 45% (MeSH) and 64% (HGNC) of the all-depth gain at alpha 1.
5. **Weight-ordered truncation is already a matryoshka.** Cutting H documents to their 8 largest weights keeps family queries at
   0.84-0.86 (above the full vector) while identifier queries fall to 0.52; identifier fidelity needs about 128 of ~420
   dimensions (top-64 -0.028, top-128 -0.000). The hierarchy puts coarse dimensions at the top of the weight order, so a
   prefix by weight is a coarse view without any matryoshka training.

Predictions: P1 right (identifier within 0.01); P2 wrong (cross-source gain +0.025, predicted > 0.10); P3a right (no
doc-side cost); P3b half (S costs 0.039-0.071 at alpha 0.75-1, not at 0.5); P4 wrong (H0 ~0); P5 wrong (top-32 -0.070); P6
wrong (45-64%); P7 right. Caveats: family relevance is the union of members' MeSH indexing, not judged family relevance; 72
and 38 test family queries; MeSH nodes exist only for the 130 fixture concepts; multi-comma MeSH names are reordered crudely
("Differentiation, T-Lymphocyte Antigens"). Files: hier_sources.py (builds data/hier.json from NLM SPARQL and HGNC tables),
run_h.py, results/h.json; 19 min on 4 CPUs, mostly re-running the family-name regex per arm.

## Arm G: SPECTER3-base as the dense partner (2026-12-09)

Question (Oskar): for a niche domain like MSD, is the right search a hybrid of the sparse arms, which carry the MSD
vocabulary and synonym table, and SPECTER3 (Ai2's scientific-paper embedder, released 2026-12-08)? The fixture's
queries all name the analyte, which is the sparse arms' strength, so this arm adds a second query set that describes the
analyte without naming it. Claude Haiku, given only each concept's catalog name, symbol and MeSH heading (no documents), wrote two per concept by
function, cell source, partner, pathway or disease use (prompt in `dense/queries/PROMPT.md`; e.g. "tyrosine kinase targeted by crizotinib in non-small-cell lung cancer
patients carrying a gene rearrangement" for ALK). Of these 260 description queries (130 concepts × 2), the alias tagger found
a name in one, which was dropped, leaving 78 dev and 181 test queries with the same relevance sets as the identifier queries (median 10 relevant documents).

The dense arm is `allenai/specter3-base` on CPU in bf16, documents as `Title: ...\n\nAbstract: ...`.
Every choice was made on the dev split pooled over both query sets: documents and queries alias-rewritten (arm A's
rewrite), the search instruction "Given a query, find relevant scientific papers using their title and abstract.", and a weight of 2 on the dense z-score (grid 0.25-8). Fusion is
run_f.py's z-score fusion over the union of each side's top 100. G below is SPECTER3 alone; SU is arm F2.

| test | identifier R@10 (260) | MRR | description R@10 (181) | MRR |
|---|---|---|---|---|
| C, Shimmer + dictionary | 0.819 | 0.955 | 0.276 | 0.576 |
| SU, SparseUp on alias text | 0.800 | 0.977 | 0.336 | 0.679 |
| F4 = C + SU | 0.863 | 0.984 | 0.323 | 0.638 |
| G, SPECTER3-base alone | 0.780 | 0.986 | 0.348 | 0.642 |
| C + G | 0.867 | 0.990 | 0.358 | 0.660 |
| **F4 + G** | **0.867** | 0.989 | **0.365** | 0.668 |
| Gs, SPECTER3-small alone | 0.758 | 0.975 | 0.322 | 0.627 |
| C + Gs | 0.863 | 0.985 | 0.323 | 0.624 |
| F4 + Gs | 0.866 | 0.985 | 0.340 | 0.645 |

Paired against F4 (R@10, 1,000 resamples): F4 + G is +0.004 [-0.005, +0.013] on identifier queries and +0.042
[+0.027, +0.058] on description queries; over both sets +0.020 [+0.011, +0.028]. Against SPECTER3 alone on
descriptions it is +0.017 [-0.000, +0.033]. The Gs rows use SPECTER3-small, chosen the same way on dev (alias text,
search instruction; weight 1 with C, 0.5 with F4).

1. **The dense arm adds to description queries and costs nothing on identifier queries.** On identifier queries, SPECTER3 alone
   trails F4 by 0.084, and fusing it in changes F4 by +0.004. On descriptions SPECTER3 alone beats F4 by +0.025 [+0.001,
   +0.049], and the fusion beats both.
2. **The dictionary helps the dense arm too.** Alias-rewritten documents and queries lift SPECTER3's identifier
   R@10 on the dev split from 0.678 to 0.794; on descriptions, which carry no aliases, the rewrite changes 0.307 to 0.300
   (dev). The instruction adds 0.03-0.07 on identifier queries over none; the biomedical-question wording ties it.
3. **Description queries are hard for every arm.** The best R@10 is 0.365, with an MRR of 0.67: the first relevant
   paper is often near the top while most of the ten are missed. The relevant documents are papers MeSH-indexed
   with the analyte; a likely reason, not checked, is that many measure it as one marker among several, so a
   description of its biology matches only part of them. SparseUp's term
   expansion (0.336) reaches about as far as SPECTER3 (0.348); Shimmer C, whose rows only reach a word's near
   neighbours, gets 0.276.
4. **C + G is nearly as good as F4 + G** (identifier 0.867 both, description 0.358 against 0.365). Dropping SparseUp
   removes its 150M-parameter query encoder at a cost of 0.007 on descriptions, leaving SPECTER3-base (0.6B) as the only
   query-time network. A network at query time rules out the serverless in-browser
   search that stock Shimmer allows, since Shimmer runs none. Each document then also stores a
   1,024-dim vector, which [`specter3-remex-remax/`](../../specter3-remex-remax/RESULTS.md)
   compresses to 260 B with R@100 0.899 against float 0.901 on SPECTER-Bench (not measured on this fixture). Query
   latency on CPU was not measured.

5. **SPECTER3-small gives up most of the gain.** On descriptions it scores 0.322 alone, level with F4, and in fusion it
   adds +0.017 [+0.009, +0.025] to F4 against base's +0.042; F4 + Gs trails F4 + G by 0.025 [+0.012, +0.038]. Fused with C
   alone it adds nothing. On identifier queries small and base fuse to the same 0.866-0.867. Small (270M parameters,
   640 dims) encoded each version of the documents (raw and alias-rewritten) in about 2.5 min against roughly 7 for
   base; for this domain the extra encode time buys
   the description-query gain, so base is the dense arm to use.

Caveats: the description queries are one model's wording, written from the names without seeing any document; relevance is MeSH
indexing, as before. SPECTER3-large was not run. Files: `dense/setup.sh` (rebuilds every gitignored cache
from scratch and re-runs run_f.py, which reproduces F4 = 0.8634), `dense/encode.py` (`DENSE=small` for SPECTER3-small), `dense/run_g.py` (which, like `results/g.json`, labels SPECTER3-base alone `D` and -small `Ds`),
`dense/queries/` (the Haiku queries and the concept list they came from), `results/g.json`. Run order: `bash dense/setup.sh`, then `python3 dense/encode.py` (and again with `DENSE=small`), then
`python3 dense/run_g.py`. Run time on 4 CPUs:
rebuilding the gitignored sparse caches 9.5 min, SPECTER3-base encode 14.6 min and -small 5.2 min (raw and
alias-rewritten documents each), fusion 1 min.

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
`run_e.py` (fusion, `python3 run_e.py pubmedbert`); `run_f_encode.py` + `run_f.py` (SparseUp fusion, after run_abc; needs `transformers` and the weights in `../../sparseup-v2/pack/hf`); `scifact.py` (guard; with `pubmedbert` for D). `results/`: abc.json,
d_pubmedbert.json, e.json, f.json, c_vs_b.json, scifact.json, scifact_pubmedbert.json. `vb/` rebuilds vocab.json (from data/hgnc.txt,
gitignored along with model_pubmedbert/ and caches). Run order: run_abc, run_d, scifact, run_e.
