# Rung 2 predictions (written 2026-12-12, before the fit ran)

Shimmer is a sparse retrieval model with no network at query time. Each vocabulary token has a weight and links to
related tokens. `RESULTS.md` explains it and defines the terms used here ("wider", "hygiene", "pruned", BEIR-4).
"Rung 2" is step 2 of the pilot ladder in `DESIGN.md`, the design memo written by Fable (a Claude model consulted as
architect).

Rung 2 fits Shimmer's 30,000 query weights directly through its scoring formula. Documents stay frozen as the wider
codebook (`winner`: 15 neighbours, cosine at least 0.2, hygiene) encodes them, so a score is linear in the weights.
The training set is `lightonai/embeddings-fine-tuning-filtered-en`, split `nq_en`: 114,030 Natural Questions queries (104,030 to train, 10,000 held out),
each with one positive, 10 mined hard negatives, and cross-encoder scores from mxbai-rerank-large-v2. 10 random
passages are added per query as easy negatives. Arm A is cross-entropy on the positive. Arm B is KL to the
reranker's softmax. Both start from wider's weights, carry an L2 penalty on log-weight change, and take one learned
score scale. The penalty λ comes from {1e-5, 1e-4, 1e-3, 1e-2}, chosen by MRR on 10,000 held-out NQ queries, never
by BEIR. The metric is BEIR-4 macro nDCG@10 on the pruned index, against wider at 0.4353.

| who | prediction | stop rule |
|---|---|---|
| Fable (`DESIGN.md`) | 0.438 (0.433 to 0.444) | under 0.440 closes per-token weights for any teacher |
| Opus (running the experiment) | A 0.437, B 0.438. Gain on FiQA and SciFact; ArguAna flat or down, since its queries are whole arguments unlike NQ questions. P(either arm >= 0.440) = 0.3. P(CI vs wider excludes 0, in either direction) = 0.5 | as Fable's |

Before any update (step 0), the fit must reproduce wider's 0.4353 exactly (the weights are wider's at initialisation).
