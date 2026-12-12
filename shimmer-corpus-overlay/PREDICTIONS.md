# Predictions, written 2026-12-12 before any run

Shimmer is a sparse search model that runs no network on the query. An overlay is a set of extra vocabulary
rows and synonym links built for one corpus and laid beside the published model. The hand-built dictionary for
the MSD analyte catalog (`shimmer/domain-msd`) is the reference: R@10 0.623 stock, 0.768 with its alias rewrite,
0.819 with rows and links.

Terms, added after the runs; the eight predictions are as first written.

- **Sets:** the MSD analyte catalog (1,241 PubMed abstracts; queries are analyte names, gene symbols and MeSH
  headings; scored by R@10, the share of a query's relevant abstracts in the top 10), and the public test sets
  SciFact and NFCorpus (scored by nDCG@10). "Stock" is the published Shimmer model with no overlay.
- **Rows and links:** Shimmer gives each vocabulary token a row of weights over other tokens. A term row is a
  new row for a corpus word that the tokenizer breaks into pieces. A link is a weight from one row to another token.
- **Sources compared:** term rows, abbreviations found in the corpus text, links from co-occurrence, links from
  an embedding table (blink-8M or Ettin-17m), and alias lists written by Claude Haiku from the corpus's terms.
- **Embedders in 6 to 8:** Ettin-17m is the 17M-parameter text embedder of `embed-lora-creator/`, in its 11.6 MB
  packed file, with the rank-2 adapter that experiment trained from each corpus's text alone. It reads the first
  128 tokens of a text there; 512 is the comparison. Fusing adds the two systems' per-query z-scores. A
  late-interaction model keeps one vector per token and scores a document by MaxSim: each query token's best
  match among the document's tokens, summed. `mxbai-edge-colbert-v0-17m` is such a model built on Ettin-17m.
  The 32M sibling's scores are from `mxbai-edge-remex-quant/`.

1. **Term rows alone do nothing.** One row per fragmented corpus word, with no synonyms, stays within 0.01 of
   stock on all three sets.
2. **Abbreviations mined from the text recover part of the dictionary.** Pairs like "interleukin 6 (IL-6)"
   lift the MSD catalog to 0.66 to 0.70, a third to a half of the alias rewrite's +0.145.
3. **An agent-written alias list recovers most of it.** 0.72 to 0.77 on the MSD catalog.
4. **Neighbour links from co-occurrence or from an embedding table add at most 0.01** on the MSD catalog and
   can cost more than that, because they link relatives (IL-6 and IL-8) more than synonyms.
5. **On SciFact and NFCorpus no overlay moves nDCG@10 by more than 0.01** from stock (0.688 and 0.337).
6. **Fusing Shimmer with the single-vector Ettin-17m embedder adds little.** At 128 tokens: 0 to +0.01 over
   Shimmer alone on SciFact, and the text-only adapter adds at most 0.005 more. At 512 tokens: +0.01 to +0.02.
7. **Ettin-17m as a late-interaction model beats Shimmer.** `mxbai-edge-colbert-v0-17m` alone scores about
   0.72 on SciFact and 0.34 to 0.35 on NFCorpus (the 32M sibling scored 0.745 and 0.361 here in September).
   Fusing Shimmer into it adds at most 0.01.
8. **The packed embedder's own token vectors, scored by MaxSim with no training, score below its single
   vector**: under 0.51 on SciFact at 128 tokens.
