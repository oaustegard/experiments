# Rebuilding Shimmer from a stronger teacher (EmbeddingGemma-2)

2026-12-12. Oskar asked whether a Shimmer-like sparse retrieval model could be generated from a stronger upstream
model than the one Shimmer descends from, using EmbeddingGemma-2 (`google/embeddinggemma-2`) as the example.

Shimmer (`minishlab/shimmer`) is a sparse retrieval model that runs no neural network. It holds a 30,000 x 30,000
sparse matrix over a WordPiece vocabulary. Each token's row, its "code", holds the token itself (the diagonal, its
"weight") and up to 15 related tokens (its "links", which expand a document). A document vector is the sum of its
tokens' codes. A query is its tokens times their squared weights, and the score is a dot product. The codes are a
closed form of blink-8M's static embedding table (`../shimmer/probe/p14.py`). A token's weight is its norm in that
table, and its links are its nearest neighbours there with cosine at least 0.4. blink-8M is the static embedding
model Shimmer is published alongside.

**Answer: not as posed.** Weights alone bring Shimmer level with BM25, and the links supply its margin. Neither came
from blink's teacher: bge-base-en-v1.5 only initialised the table, and teacher-free contrastive training on 96M text
pairs shaped it (`LINEAGE.md`). Replacing blink's neighbour graph with EmbeddingGemma-2's lowers the score by 0.005 at
both codebook widths. EmbeddingGemma-2 also offers no usable weights: its outputs are unit-normalised, and its best
proxy correlates 0.34 (Spearman) with blink's weights, below a token's vocabulary rank alone (0.55). `DESIGN.md` is
the design memo that Fable, a Claude model consulted as architect, wrote for the follow-ups.

Scores are macro nDCG@10 over four BEIR test sets (SciFact, NFCorpus, FiQA and ArguAna; "BEIR-4"). "Full" scores an
unpruned index. "Pruned" quantizes impacts and keeps at most 300 postings per passage, as austegard.com's site search
does. "Wider" is the codebook that site search uses: links down to cosine 0.2, with "hygiene", meaning tokens whose
query weight is under 0.1 (stopwords, punctuation) get no links and no postings.

## Where Shimmer's score comes from (`decomp.py`, unpruned index)

| codebook through Shimmer's fixed formula | BEIR-4 macro nDCG@10 |
|---|---|
| every weight 1, no neighbours | 0.278 |
| blink weights as query weights only | 0.405 |
| blink weights, no neighbours | 0.409 |
| each corpus's own IDF as weights, no neighbours | 0.405 |
| IDF from the other three corpora, no neighbours | 0.392 |
| stock Shimmer (blink weights and neighbours) | 0.425 |
| BM25 | 0.410 |

Blink's per-token weights match each corpus's own IDF without seeing the corpus. That brings Shimmer level with BM25.
The neighbours supply the rest: +0.016 in stock, and +0.026 in the wider codebook that austegard.com ships.

## Neighbours from EmbeddingGemma-2 (`distill_vocab.py`, `run_2x2.py`)

Each of Shimmer's 30,000 WordPiece tokens went through EmbeddingGemma-2's text tower on its own. The tower was the ONNX
export `onnx-community/embeddinggemma-2-ONNX`, run on 4 CPUs (about 50 minutes) with its document prompt
(`title: none | text: `). A continuation piece `##x` was embedded as `x`. Two vectors were kept per token: the pooled
output and the mean of the word's hidden states. For each, the rows were centred, the top 40 neighbours found, and the
cosines quantile-matched to blink's top-40 distribution, so the stock thresholds (0.4) and the wider ones (0.2 plus
hygiene) mean the same thing. Term weights come from blink in every arm. Deltas carry paired bootstrap 95% CIs.

| arm | code nnz | nDCG@10 pruned | full | delta vs its blink counterpart (pruned) |
|---|---|---|---|---|
| stock (blink, 15 neighbours, cos >= 0.4) | 76,292 | 0.4249 | 0.4251 | |
| EG2 pooled, stock setting | 74,459 | 0.4206 | 0.4204 | -0.0043 [-0.0083, -0.0007] |
| EG2 word-mean, stock setting | 76,018 | 0.4200 | 0.4201 | -0.0049 [-0.0088, -0.0012] |
| wider (blink, 15, cos >= 0.2, hygiene) | 474,397 | 0.4353 | 0.4294 | |
| EG2 pooled, wider setting | 470,105 | 0.4296 | 0.4234 | -0.0057 [-0.0103, -0.0014] |
| EG2 word-mean, wider setting | 471,429 | 0.4301 | 0.4258 | -0.0053 [-0.0095, -0.0009] |

The harness reproduces stock exactly: code
nnz 76,292, max |diff| 0, and per-dataset nDCG 0.6884, 0.3374, 0.2516 and 0.4230.

EmbeddingGemma-2's top 15 already hold 82% of stock's 46,292 links (stock's nnz less its 30,000 diagonal entries).
One confound remains. The vocabulary has 6,213 continuation pieces (`##x`, a word fragment that follows another), and
each was embedded as the bare string `x`, so a piece and its word-initial twin get the same vector: 6,090 word-mean rows
have a top-1 cosine above 0.999. Keeping blink's rows for `##` pieces and taking the union of both graphs would close it
(rung 1b in `DESIGN.md`). It is not run.

## Rung 2: query weights fitted to reranker labels (`fit_qw.py`)

Rung 2 (step 2 of `DESIGN.md`'s ladder; predictions in `PREDICTIONS-rung2.md`) asks whether a stronger teacher can improve the weights, which carry most of Shimmer's score. The documents
stay frozen as the wider codebook encodes them, so a score is linear in the 30,000 query weights. The weights were fit
directly on `lightonai/embeddings-fine-tuning-filtered-en`, split `nq_en`: 104,030 Natural Questions training queries,
each with a positive, 10 mined hard negatives scored by the mxbai-rerank-large-v2 cross-encoder, and 10 random
passages. Arm A is cross-entropy on the positive. Arm B is KL to the reranker's softmax. Both start from wider's
weights, with an L2 penalty λ on the change in log weight. λ was chosen by MRR on 10,000 held-out NQ queries, as
registered in `PREDICTIONS-rung2.md` before the run. Each (query, passage) pair is stored as a per-token feature vector
whose dot product with the weights gives the score; these reproduce the model's own scores to 2.4e-7, and the
unfitted weights reproduce wider exactly (0.4353). 19,541 tokens appear in the training queries; the other weights
cannot move.

| λ | arm A: NQ val MRR | arm A: BEIR-4 pruned (delta vs wider [CI]) | arm B: NQ val MRR | arm B: BEIR-4 pruned (delta [CI]) |
|---|---|---|---|---|
| none (wider) | 0.653 | 0.4353 | 0.653 | 0.4353 |
| 1e-5 (selected) | 0.697 | 0.4153 (-0.020 [-0.027, -0.014]) | 0.692 | 0.4234 (-0.012 [-0.017, -0.007]) |
| 1e-4 | 0.693 | 0.4255 (-0.010 [-0.014, -0.006]) | 0.687 | 0.4291 (-0.006 [-0.009, -0.003]) |
| 1e-3 | 0.681 | 0.4300 (-0.005 [-0.008, -0.003]) | 0.678 | 0.4322 (-0.003 [-0.005, -0.001]) |
| 1e-2 | 0.664 | 0.4341 (-0.001 [-0.003, -0.000]) | 0.657 | 0.4351 (-0.000 [-0.001, +0.000]) |

On NQ the fit works: held-out MRR rises from 0.653 to 0.697. On BEIR-4 every fitted weight table scores below
blink's, and the further the weights move, the larger the loss. All four sets lose at the selected λ. Arm A loses
SciFact 0.695 to 0.669, NFCorpus 0.338 to 0.328, FiQA 0.264 to 0.241 and ArguAna 0.445 to 0.424. Weights fit to one
labelled domain (104k NQ questions) transfer worse than blink's norms, which came from contrastive training on 96M
pairs across many sources. Both predictions were wrong. Fable predicted 0.438, and Opus (running the experiment)
predicted 0.437 to 0.438 with gains on FiQA and SciFact. Under the registered stop rule (below 0.440), the weights are closed for this method.

Not tried: a multi-domain fit (the set's MS MARCO, HotpotQA, FEVER and TriviaQA splits, about 1.3M more queries)
with early stopping on a held-out domain rather than held-out NQ, and fitting document-side weights.

## What a stronger teacher could still do

The remaining rungs in `DESIGN.md` are not run. They are fitted link values on the union of both graphs (predicted
0.446), EmbeddingGemma-2 as a label source for a corpus with no relevance labels, and EmbeddingGemma-2 at index time.
Rung 2's result lowers the odds for rung 3, which would fit the link values the same way on similar data. None of these
rebuilds Shimmer from the teacher.

## Prior evidence pointing the same way

- **Minish, January 2025:** stronger ModernBERT teachers produced worse static models than bge-base.
- **Our MSD analyte-catalog work (`../shimmer/domain-msd/`):** a PubMedBERT-distilled table added nothing.
- **Corpus overlay (`../shimmer-corpus-overlay/`):** embedding-neighbour links cost 0.015 where co-occurrence links
  gained 0.020.
- **EmbeddingGemma-2 itself (`EG2-CARD.md`, from its tech report, not verified against the PDF):** its English
  retrieval mean is about 51.7, below EmbeddingGemma-300m's 55.7 and bge-base-en-v1.5's 54.8, though its MTEB means
  are higher. It is not clearly a stronger retrieval teacher.
- **bekko:** its authors scored the Gemma-2 tokenizer below a 200k uncased vocabulary (38.7 against 41.9).

## Files

- `distill_vocab.py`: the vocabulary distill.
- `run_2x2.py`: builds the codebooks and scores them through `../shimmer/codebook/eval_grid.py`.
- `results/2x2.json` and `results/perq/`: per-arm scores and per-query arrays.
- `decomp.py` and `decomp.json`: the ablation above.
- `peek.py`: reads the schema of the LightOn labelled set.
- `fit_qw.py`, `PREDICTIONS-rung2.md`, `results/rung2_fit.json`, `results/rung2.json`, `results/qw/`: rung 2.
- `DESIGN.md`: Fable's memo.
- `LINEAGE.md`: sourced notes on how blink-8M and Shimmer were made; its "Short answers" section is the summary.
- `EG2-CARD.md`: sourced notes on EmbeddingGemma-2.
- `cache/` (gitignored, 204 MB): the EG2 vectors, which `distill_vocab.py` rebuilds.
