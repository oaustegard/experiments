# RESULTS: a vocabulary and synonym edit for Shimmer, built from the corpus

Shimmer (`minishlab/shimmer`) is a sparse search model with no network: a text becomes a bag of its 30,000
WordPiece tokens, a fixed sparse matrix spreads each token's weight to related tokens on the document side,
and the score is a dot product. It cannot be given a LoRA. The edit it can take is to its vocabulary: new
rows for terms its tokenizer breaks into pieces, and groups of surface forms that should count as one term.

Three questions. Which way of deriving that edit from a corpus improves search, when the edit is built with no relevance
labels and a few development queries pick two or three settings,
and how close does it come to a hand-built dictionary? Does a small embedder add anything when its scores are
fused with Shimmer's? And can Ettin-17m, the embedder from `embed-lora-creator/`, be a late-interaction
model?

Terms used below. The three test sets are *MSD* (1,241 analytes from a life-science assay catalog, each with PubMed abstract text, searched by
catalog names, gene symbols and MeSH terms; a query often uses a synonym of what the document says), *SciFact*
(scientific claims against paper abstracts) and *NFCorpus* (nutrition and medical questions against papers).
MSD is scored by recall@10 (the share of a query's relevant documents in the top 10), the two others by
nDCG@10 (0 to 1, how well the top 10 match the known relevant documents). *Stock* is Shimmer unchanged. An *overlay* is the
edit: a list of *concepts*, each a set of surface forms, and optional weighted *links* between concepts. Each
concept gets one new vocabulary row; wherever one of its surfaces appears in a document or a query, the
concept's token is appended after it. *Term rows* are concepts with one surface each: corpus words of three or more
characters that the tokenizer splits into two or more pieces, and hyphenated symbols that contain a digit,
two capitals or a Greek letter. The *hand dictionary* is the alias
dictionary built for this catalog in `shimmer/domain-msd/` from catalog names and HGNC, the human gene
naming database. *Packed* Ettin-17m is the 11.6 MB int8 file of that embedder from `embed-lora-creator/`;
it makes one vector per text by averaging its token states (*pooling*). A *late-interaction* model keeps one
vector per token and scores a query by summing, over its tokens, the best match among the document's tokens
(MaxSim). Intervals are 95% paired bootstrap intervals over queries. Settings were picked on each set's
development queries; the Log says how the grid changed after a first run.

## Answer

On the catalog, a corpus-derived overlay lifts stock Shimmer from 0.623 recall@10 <!-- @evidence[[results/msd.json#arms.stock.test]] -->
to 0.864, <!-- @evidence[[results/msd.json#arms.agent.test]] -->
against 0.842 for the hand dictionary (+0.022 [-0.002, 0.043], not separable). <!-- @evidence[[results/msd.json#arms.hand.test]] -->
That overlay is an alias list Claude Haiku wrote for the corpus's fragmented terms ($0.11). With no
model call, term rows plus mined abbreviations reach 0.760.
<!-- @evidence[[results/msd.json#arms.abbrev1+terms.test]] -->
Co-occurrence links add 0.020 over term rows; embedding-neighbour links cost 0.015.

On SciFact and NFCorpus no overlay moves more than 0.006 except the alias list on SciFact (+0.012).

Fusing single-vector Ettin-17m into Shimmer adds 0.016 to 0.026 on SciFact, where BM25 adds 0.015, and
0.010 to 0.014 on NFCorpus, where BM25 adds 0.002.

Ettin-17m exists as a late-interaction model, `mxbai-edge-colbert-v0-17m`, scoring 0.731 on SciFact <!-- @evidence[[results/partners_scifact.json#alone.late17.test]] -->
and 0.361 on NFCorpus, above Shimmer (0.688, 0.337). The best fusions without it reach 0.717 and 0.358, not separable from it. <!-- @evidence[[results/partners_nfcorpus.json#alone.late17.test]] -->
Packed Ettin-17m, untrained, scores 0.587 on SciFact under MaxSim over its token states, <!-- @evidence[[results/partners_scifact.json#alone.ettin_maxsim128.test]] -->
against 0.510 pooled (+0.077 [0.043, 0.108]).

## Findings

1. **Term rows alone add 0.098 on the catalog and nothing on the two paper sets.** Adding 2,864 one-surface
   concepts (2,454 fragmented words, 410 hyphenated symbols) takes MSD from 0.623 to
   0.721, <!-- @evidence[[results/msd.json#arms.terms.test]] -->
   a gain of +0.098 [0.076, 0.121]. <!-- @evidence[[results/msd.json#arms.terms.vs_stock.d]] -->
   Words alone give 0.669 <!-- @evidence[[results/msd_extra.json#words_only.test]] -->
   and symbols alone 0.673, <!-- @evidence[[results/msd_extra.json#symbols_only.test]] -->
   so the two halves add up. On SciFact term rows score 0.688 against stock's 0.688, <!-- @evidence[[results/scifact.json#arms.terms.test]] -->
   and on NFCorpus 0.336 against 0.337. <!-- @evidence[[results/nfcorpus.json#arms.terms.test]] -->
   A whole-term row helps the catalog because a gene symbol split into pieces matches other symbols that
   share pieces. The row's weight `g`, picked on development queries, was 2 on MSD for every overlay but the
   alias list and the hand dictionary with term rows (8), and 0.5 or 1 on the paper sets. (`results/msd.json`, `results/msd_extra.json`)
2. **Mined abbreviations add 0.038 more.** Pairs like "tumor necrosis factor (TNF)" are found with the
   Schwartz–Hearst rule and merged into concepts. With term rows they score 0.760 on MSD,
   +0.038 [0.020, 0.057] over term rows alone. <!-- @evidence[[results/msd_extra.json#paired.abbrev1+terms - terms.d]] -->
   Requiring a pair to occur twice gives 0.743: <!-- @evidence[[results/msd.json#arms.abbrev2+terms.test]] -->
   1,483 concepts fall to 387 under that rule. The hand dictionary with term rows scores
   0.848, <!-- @evidence[[results/msd.json#arms.hand+terms.test]] -->
   which is 0.088 [0.058, 0.122] higher. (`results/msd_extra.json`)
3. **A Haiku-written alias list is not separable from the hand dictionary.** Claude Haiku was sent the corpus's fragmented
   terms, 150 per call with one sentence of context each, and asked for the other names of each term it
   knew. It returned 1,140 rows for MSD, which merge into 799 concepts. Twenty calls cost $0.108.

   | MSD overlay | concepts | recall@10 | catalog names | gene symbols | MeSH terms |
   |---|---|---|---|---|---|
   | stock | 0 | 0.623 | 0.692 | 0.540 | 0.625 |
   | term rows | 2,864 | 0.721 | 0.806 | 0.643 | 0.704 |
   | abbreviations + term rows | | 0.760 | | | |
   | hand dictionary (HGNC + catalog) | 695 | 0.842 | | | |
   | hand dictionary + term rows | | 0.848 | | | |
   | Haiku alias list | 799 | 0.864 | 0.889 | 0.902 | 0.806 |
   | Haiku alias list + term rows | 2,668 | 0.860 | | | |
   | Haiku alias list + term rows + co-occurrence links | 2,668 | 0.872 | | | |

   The last three columns split the queries by what they are: a catalog name, a gene symbol or a MeSH term.

   The alias list minus the hand dictionary is +0.022 [-0.002, 0.043]; <!-- @evidence[[results/msd_extra.json#paired.agent - hand.d]] -->
   against the hand dictionary with term rows it is +0.016 [-0.008, 0.037]. <!-- @evidence[[results/msd_extra.json#paired.agent - hand+terms.d]] -->
   Both intervals include zero, so the two are not separable. Each arm ran at the row weight its development
   queries picked: 8 for the alias list and for the hand dictionary with term rows, 2 for the hand dictionary alone. On gene-symbol queries the alias list scores 0.902. <!-- @evidence[[results/msd.json#arms.agent.by_form.symbol]] -->
   The prompt gives Haiku each term and one sentence, so the aliases come from what it already knows about
   gene and protein names. A corpus of names no model has seen, such as internal product codes, was not
   tested and should not be expected to gain as much. (`results/msd.json`, `agent/log_msd.json`)
4. **Co-occurrence links help a little; embedding-neighbour links hurt.** Links join each term to its 8
   nearest terms under some similarity and add a fraction of the neighbour's weight to the document. All
   are added on top of term rows.

   | link source (MSD) | recall@10 | minus term rows |
   |---|---|---|
   | terms in the same sentence, weighted by PPMI (how much more often two terms share a sentence than chance) | 0.741 | +0.020 [0.009, 0.032] |
   | terms with similar sentence neighbours | 0.722 | +0.001 |
   | neighbours in blink-8M, a static word-vector table | 0.707 | -0.014 |
   | packed Ettin-17m neighbours | 0.706 | -0.015 |

   A likely cause, not checked term by term: an embedder puts a gene symbol nearest to other genes of its
   family, which are wrong answers in a catalog. With the alias list and term rows, co-occurrence links score
   0.872, +0.008 [-0.004, 0.019] over the alias list alone (row weight 2 against 8, each picked on development queries). <!-- @evidence[[results/msd_extra.json#paired.agent+cooc1 - agent.d]] -->
   (`results/msd.json`, arms `cooc1`, `cooc2`, `blink`, `ettin`)
5. **On SciFact and NFCorpus the overlays are flat.**

   | overlay | SciFact | NFCorpus |
   |---|---|---|
   | stock | 0.688 | 0.337 |
   | term rows | 0.688 | 0.336 |
   | abbreviations | 0.691 | 0.338 |
   | Haiku alias list | 0.700 | 0.338 |
   | co-occurrence links | 0.690 | 0.337 |
   | Ettin neighbour links | 0.688 | 0.336 |

   The alias list on SciFact is +0.012 [0.004, 0.020]; <!-- @evidence[[results/scifact.json#arms.agent.vs_stock.d]] -->
   on NFCorpus +0.001 [-0.002, 0.004]. <!-- @evidence[[results/nfcorpus.json#arms.agent.vs_stock.d]] -->
   Every other single overlay is within 0.004 of stock, and the combinations within 0.006 (alias list with
   term rows +0.004, with co-occurrence links +0.006 on SciFact). Stock Shimmer already leads BM25 on both
   sets, which fits queries and documents sharing their vocabulary. (`results/scifact.json`, `results/nfcorpus.json`)
6. **A single-vector embedder adds 0.01 to 0.03 when fused with Shimmer; on SciFact BM25 adds as much.** Scores are z-scored per query
   over the union of each side's top 100 and summed, with the partner's weight picked on development
   queries. "128" and "512" are the token limit; "+ adapter" is the text-only LoRA from
   `embed-lora-creator/`.

   | partner | SciFact alone | fused with Shimmer | NFCorpus alone | fused with Shimmer |
   |---|---|---|---|---|
   | (Shimmer alone) | 0.688 | | 0.337 | |
   | BM25 | 0.676 | 0.703 | 0.318 | 0.340 |
   | Ettin 128 | 0.510 | 0.705 | 0.256 | 0.348 |
   | Ettin 128 + adapter | 0.548 | 0.715 | 0.276 | 0.350 |
   | Ettin 512 | 0.575 | 0.708 | 0.249 | 0.350 |
   | Ettin 512 + adapter | 0.602 | 0.711 | 0.274 | 0.351 |
   | Ettin 128, MaxSim over tokens, untrained | 0.587 | 0.707 | 0.290 | 0.341 |
   | mxbai-edge-colbert-v0-17m | 0.731 | 0.735 | 0.361 | 0.366 |

   Fused Ettin 128 minus fused BM25 is +0.002 [-0.014, 0.017] on SciFact <!-- @evidence[[results/partners_extra.json#scifact.shimmer+ettin128 - shimmer+bm25.d]] -->
   and +0.008 [0.001, 0.016] on NFCorpus. <!-- @evidence[[results/partners_extra.json#nfcorpus.shimmer+ettin128 - shimmer+bm25.d]] -->
   The adapter adds 0.038 to the embedder alone on SciFact and 0.010 after fusion, 0.705 to 0.715 <!-- @evidence[[results/partners_scifact.json#fused.shimmer+ettin128_lora.test]] -->
   (+0.010 [-0.001, 0.021]); <!-- @evidence[[results/partners_extra.json#scifact.shimmer+ettin128_lora - shimmer+ettin128.d]] -->
   on NFCorpus 0.348 to 0.350 <!-- @evidence[[results/partners_nfcorpus.json#fused.shimmer+ettin128_lora.test]] -->
   (+0.002 [-0.002, 0.006]).
   Reading 512 tokens instead of 128 helps the embedder alone on SciFact by 0.065 and adds 0.003 after
   fusion. The best fusions without the late-interaction model use Shimmer with the alias list: with Ettin
   512 on SciFact, 0.717, <!-- @evidence[[results/partners_scifact.json#fused.shimmer_agent+ettin512.test]] -->
   and with Ettin 128 and its adapter on NFCorpus, 0.358. <!-- @evidence[[results/partners_nfcorpus.json#fused.shimmer_agent+ettin128_lora.test]] -->
   (`results/partners_scifact.json`, `results/partners_nfcorpus.json`, `results/partners_extra.json`)
7. **Ettin-17m as a late-interaction model beats Shimmer and scores highest of any single model.**
   `mixedbread-ai/mxbai-edge-colbert-v0-17m` (Apache-2.0) is `jhu-clsp/ettin-encoder-17m` with two bias-free
   layers, 256 to 512 to 48, applied to every token, trained with a MaxSim loss. It scores 0.731 on SciFact,
   +0.043 [0.021, 0.066] over Shimmer, <!-- @evidence[[results/partners_scifact.json#alone.late17.vs_shimmer.d]] -->
   and 0.361 on NFCorpus, +0.023 [0.010, 0.036]. <!-- @evidence[[results/partners_nfcorpus.json#alone.late17.vs_shimmer.d]] -->
   Fusing Shimmer into it gives 0.735 <!-- @evidence[[results/partners_scifact.json#fused.shimmer+late17.test]] -->
   and 0.366; <!-- @evidence[[results/partners_nfcorpus.json#fused.shimmer+late17.test]] -->
   neither gain is separable from zero. Against the best fusion without it, the late-interaction model alone
   is +0.014 [-0.006, 0.035] on SciFact <!-- @evidence[[results/partners_extra.json#scifact.late17 - shimmer_agent+ettin512.d]] -->
   and +0.003 [-0.010, 0.016] on NFCorpus, <!-- @evidence[[results/partners_extra.json#nfcorpus.late17 - shimmer_agent+ettin128_lora.d]] -->
   so it is not shown to beat Shimmer with the alias list fused with the single-vector embedder.
   The cost is index size and time. It keeps 267 (SciFact) and 286 (NFCorpus) vectors of 48 numbers per
   document, where the single-vector model keeps one of 768. On 4 CPUs, encoding and scoring took 129 s for
   SciFact against 24 s for Ettin at 128 tokens and 0.5 s for Shimmer. (`results/partners_scifact.json`, `meta`)
8. **The packed single-vector model's token states already work under MaxSim.** Taking the packed model
   from `embed-lora-creator/`, dropping mean pooling and its head, and scoring MaxSim over the 256-wide
   last-layer token states at 128 tokens gives 0.587 on SciFact <!-- @evidence[[results/partners_scifact.json#alone.ettin_maxsim128.test]] -->
   and 0.290 on NFCorpus, <!-- @evidence[[results/partners_nfcorpus.json#alone.ettin_maxsim128.test]] -->
   against 0.510 and 0.256 for its pooled vector: +0.077 [0.043, 0.108] <!-- @evidence[[results/partners_extra.json#scifact.ettin_maxsim128 - ettin128.d]] -->
   and +0.034 [0.012, 0.056]. <!-- @evidence[[results/partners_extra.json#nfcorpus.ettin_maxsim128 - ettin128.d]] -->
   No weight was trained. That is 0.14 short of the trained
   late-interaction model on SciFact, which also reads 512 tokens. A conversion of the packed model would
   replace mean pooling and the 256 to 768 head with a per-token projection to 48 or so dimensions
   and train with a MaxSim loss. Not done here; the page trainer in `embed-lora-creator/` has no MaxSim
   loss. (`partners.py`, arm `ettin_maxsim128`)

## Method

- **Shimmer.** `model2vec` 0.12.1 `SparseStaticModel`, stock settings. An overlay extends the tokenizer with
  one token per concept and Shimmer's token-to-token matrix with one row and column per concept: diagonal `g`, off-diagonal
  entries from the links times `w` (`lib.py: build_model`).
- **Matching.** Surfaces are matched as whole words after folding case, hyphens, spaces and Greek letters,
  longest match first, up to 6 words. A one-word capitalised surface whose lowercase is a stock vocabulary
  word matches case-sensitively. The grid picked appending the concept token over replacing the surface with it for every arm on every set; the replace scores were not saved.
- **Sources** (`mine.py`, `agent_aliases.py`). Term rows: document frequency at least 2 (MSD) or 3. Abbreviations: Schwartz–Hearst, groups
  capped at 6 surfaces (`abbrev1`: a pair seen once; `abbrev2`: twice). Co-occurrence (`cooc1`, `cooc2`): sentence-level PPMI, first order and cosine of PPMI rows. Embedding
  neighbours (`blink`, `ettin`): cosine in the blink-8M static table and in the packed Ettin-17m embedder. Alias list (`agent`): Claude
  Haiku through `claude -p` with no tools, prompt in `agent/PROMPT.md`, raw replies in `agent/raw/`, at most
  3,000 terms per set. Hand dictionary (`hand`, MSD only): HGNC aliases and catalog names, rebuilt with
  `shimmer/domain-msd/vb/tv/build_vocab.py`.
- **Selection.** Grid on development queries (MSD 115, SciFact 809 train, NFCorpus 324): append or replace;
  `g` in 0.5, 1, 2, 4, 8; for links, the fraction of links kept (0.25, 0.5, 1) and `w` in 0.1, 0.25, 0.5, 1.
  Test: MSD 260 queries, SciFact 300, NFCorpus 323. Bootstrap: 1,000 resamples, seed 0 (`run_overlay.py`).
- **Partners** (`partners.py`). BM25 is `bm25s` with stemming. Ettin is the packed `e17c-t4-w8L63` read by
  `embed-lora-creator/run/model.py`; adapters in `adapters/` are from that experiment's Mac runs. The
  late-interaction model runs under PyLate, its own library, with query length 48 and document length 512.
- **Reproduce.** `python3 mine.py <set>`, `python3 agent_aliases.py <set>`, `python3 run_overlay.py <set>`,
  `python3 partners.py <set>`. MSD needs `shimmer/eval/fetch_msd.py` run first. The packed Ettin file is
  built by `embed-lora-creator/` and is not in the repository. The `blink`, `ettin` and `cooc2` overlays
  (9 MB) are not committed; `mine.py` rebuilds them.

## Log

### Round 1 (2026-12-12)

Predictions were written to `PREDICTIONS.md` before any run.

| # | prediction | measured | |
|---|---|---|---|
| 1 | term rows within 0.01 of stock on all sets | +0.098 on MSD; within 0.002 on the paper sets | wrong on MSD |
| 2 | abbreviations lift MSD to 0.66–0.70 | 0.748 alone, 0.760 with term rows | low |
| 3 | alias list 0.72–0.77 on MSD | 0.864 | low |
| 4 | neighbour links add at most 0.01 on MSD | co-occurrence +0.020; embedding neighbours -0.015 | partly |
| 5 | no overlay moves SciFact or NFCorpus by more than 0.01 | alias list +0.012 on SciFact; the rest within 0.006 | right but for one |
| 6 | Shimmer + Ettin: 0 to +0.01 at 128 tokens on SciFact, adapter 0.005 more, +0.01–0.02 at 512 | +0.016, +0.026 with adapter, +0.020 at 512 | low |
| 7 | late 17M about 0.72 SciFact, 0.34–0.35 NFCorpus; Shimmer adds at most 0.01 | 0.731, 0.361; adds 0.004, 0.005 | right, NFCorpus 0.01 high |
| 8 | untrained token MaxSim under 0.51 on SciFact | 0.587 | wrong |

What broke or changed during the round:

- The first grid stopped at `g` = 2 and `w` = 0.25 and the picks sat on those edges, so it was widened to
  `g` = 8 and `w` = 0.1 and everything was run again. The first run had already scored the test queries at
  its picks; the numbers here are all from the second run.
- The first similarity step built a dense terms-by-terms matrix that did not fit in memory; it now works in
  blocks of 1,000 rows.
- `pip install pylate` downgraded torch to 2.11.0. Restored with the 2.15.0 CPU wheel.
- The hand dictionary here scores 0.842 in append mode. The earlier `shimmer/domain-msd` harness, which
  replaced surfaces, measured 0.806 for the same dictionary as rows.
- The arms `hand` and `hand+terms` were run with a source filter after the main MSD run, so they carry no
  `vs_terms` field; their paired comparisons are in `results/msd_extra.json`.

Cost: $0.29 of Claude Haiku across the three sets (MSD $0.108, SciFact $0.090, NFCorpus $0.091). Mining MSD
took 9 s on 4 CPUs.

Limits. The synonym gain is measured on one catalog. The alias list and hand dictionary differ by less than
the interval. The fusion comparisons in `results/partners_extra.json` were computed after the cold read, from the saved per-query scores. Fusion weights come from development queries of the same set; a corpus with no queries would
have to use a fixed weight (0.5 was picked for 8 of 14 fusions on SciFact; NFCorpus picks ranged from 0.125 to 4). The MaxSim
probe of the packed model was run at 128 tokens only.

### Round 2 (2026-12-12): a recipe for any corpus

`RECIPE.md` and `recipe.py` turn the alias list into a build step for any JSONL corpus: mine terms, ask Haiku,
apply the alias overlay, save the model and index, search. Questions: what row weight to use when a corpus
has no labelled queries, and does the build reproduce Round 1.

- **Row weight.** Development-query scores by `g` for each overlay are in `results/g_sweep_dev.json`. The
  alias list at `g` = 1 is at or above stock on all three sets (MSD 0.773 against 0.627, SciFact 0.722
  against 0.711, NFCorpus 0.321 against 0.319); at `g` = 8 SciFact falls to 0.622. On test, the alias list at
  `g` = 1 scores MSD 0.812 (+0.189 [0.158, 0.218]), SciFact 0.700 (+0.012 [0.004, 0.020]) and NFCorpus 0.338
  (+0.001 [-0.002, 0.004]). This is the recipe's default. (`results/g_sweep_dev.json`, `default_g1_test`)
- **Reproduction.** From the MSD corpus as JSONL, its 115 development queries, the Round 1 term list and the
  cached replies, `recipe.py build` picks the alias list at `g` = 8 and the saved model scores 0.8639 on test,
  as in Round 1.
- **Haiku variance.** A build that mined the terms afresh asked Haiku again ($0.108): 804 groups and 0.8618 on
  test, against 799 and 0.8639. Those replies are not kept in the repository.
- **Term order.** `mine_terms` ordered terms of equal document frequency by Python's string-hash order, which
  changes between processes, so the batches sent to Haiku differed between runs. It now orders them by
  frequency, then alphabetically; rerunning `mine.py` gives a different order from the committed term lists.
  Cached replies are now named by a hash of the prompt and the batch they answer.
- **Late interaction on MSD.** `mxbai-edge-colbert-v0-17m` on raw text scores 0.701 on MSD, below Shimmer with
  the alias list (0.864). Fused with it, 0.868 (+0.004 over the alias list); BM25 fused with the alias list
  scores 0.859. (`results/partners_msd.json`)

