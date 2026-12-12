# Lineage notes: minishlab blink-8M, shimmer, and the teacher question

Retrieved 2026-12-12. Question: how blink-8M was built, how shimmer was derived from it, whether the recipe is portable to another base, and what the record says about stronger teachers. Decision it feeds: whether a Shimmer-like model can be rebuilt from Google EmbeddingGemma 2.

**Summary for the decision is in "Short answers" below; the rest is the sourced detail behind it.**


Method caveat: every page was read through a WebFetch summarizer, not as raw text. Quotes are short (under 15 words) and used at most once per source; everything else is paraphrased. Numbers that two independent fetches agreed on: shimmer tables (model card and blog) and the blink MTEB summary (two fetches). Re-check exact wording against the live pages before publishing anything.

Tags: [retrieved] = stated on a fetched page. [inferred] = my reasoning, with the retrieved facts it rests on named. [secondary] = from a search excerpt or aggregator, not a fetched primary page.

---

## Short answers

- **blink-8M** is a 30k x 256 static table. Stage 1 distills bge-base-en-v1.5 on Tokenlearn C4 features. Stage 2 is contrastive training on 96M LightOn text pairs, 3 epochs. Stage 3 is hard-negative fine-tuning on LightOn's 11.1M-row set. Stage 4 averages weights 30/70. No loss name, temperature value, batch size, compute, or training time is published. [retrieved: blink card]
- **shimmer** is not trained. It is a V x V sparse code matrix (V = 30,000) built from blink-8M's embeddings: each token keeps its k=15 nearest neighbours above cosine 0.4, plus a self-code scaled by embedding norm. Documents and queries are scored by a BM25-style dot product. The exponents (γ=0.7, α=0.4, β=2) and k1=0.2 are fixed defaults; the page does not say how they were chosen. [retrieved: sparse blog; sparse.py]
- **Released code** covers inference only (model2vec/sparse.py). I found no released builder for the token codes. [inferred from absence in the file and repo listings]
- **Different base:** Minish does not claim the recipe is portable. It did apply the same sparse construction to blink-multilingual-64M for shimmer-multilingual. [retrieved: sparse blog]
- **Stronger teacher:** Minish's own test (Jan 2025) found stronger ModernBERT-based teachers produced worse static models than bge-base-en-v1.5. Later teacher-free static recipes (Lattice, bekko) were trained from scratch. [retrieved: ModernBERT post; lattice blog; bekko blog]

---

## 1. blink-8M

Source: https://huggingface.co/minishlab/blink-8M (no release date on page; collection "updated about 6 hours ago," relative only)

**Architecture and tokenizer**
- Single 30,000 x 256 token embedding table, mean pooling, about 7.7M params, about 31MB float32. [retrieved: blink card]
- Tokenizer: a 30k WordPiece tokenizer trained on LightOn's English pre-training data. [retrieved: blink card] The vocabulary is therefore trained, not inherited from bge-base. [inferred: that trained-on-LightOn statement, with no mention of the teacher's tokenizer]
- That LightOn data is probably lightonai/embeddings-pre-training-curated. [inferred: the same card names that dataset in stage 2]

**Stage 1: distillation ("potion" initialization)**
- Teacher: bge-base-en-v1.5. Samples: 1.1M from the Tokenlearn C4 data. [retrieved: blink card]
- Source dataset: minishlab/tokenlearn-c4-en-bge-base-en-v1.5 has 10,000,000 rows of 768-dim bge-base mean-pooled targets (BOS/EOS excluded), built from allenai/c4 en train with the Tokenlearn featurize CLI. [retrieved: https://huggingface.co/datasets/minishlab/tokenlearn-c4-en-bge-base-en-v1.5]
- So 1.1M is probably a subset of the 10M-row feature set. [inferred: blink card 1.1M vs dataset card 10M rows]
- The blink card says the authors found this stage matched potion-base-8M on MTEB and retrieval. [retrieved: blink card; no numbers in the summary]

**Stage 2: contrastive training**
- Data: 96M text pairs from lightonai/embeddings-pre-training-curated. [retrieved: blink card]
- That dataset has 664,884,524 rows from 34 sources. Every pair was scored by the cross-encoder mxbai-rerank-large-v2, and pairs scoring 3.0 or more were kept. [retrieved: https://huggingface.co/datasets/lightonai/embeddings-pre-training-curated]
- Epochs: 3 (the earlier recipe used 1). [retrieved: blink card]
- Ablations on NanoBEIR, as the card reports them:
  - MRL was disabled because it had a slightly negative effect.
  - No learning-rate scheduler was needed.
  - Lowering the temperature sharply helped a lot. The temperature value is not given.
  - Token dropping and other regularization had little or negative effect. [retrieved: blink card]
- Recipe lineage: follows Erik Kaunismäki's Lattice training; the temperature idea follows Hotchpotch's bekko recipe. [retrieved: blink card; see section 4 for both]
- No teacher model is used in this stage. The supervision is the text pairs plus the mxbai-rerank filter above. [inferred: no teacher named on the card; the dataset card lists the reranker as a filter]

**Stage 3: hard-negative fine-tuning**
- Data: lightonai/embeddings-fine-tuning-filtered-en, with 10 mined hard negatives per query. [retrieved: blink card]
- Count conflict: the blink card says 1.57M queries. The dataset card says about 1.0M queries and 1.57M score rows. [retrieved: both; see conflicts]
- Dataset sources: FiQA, NQ, HotpotQA, MS MARCO, FEVER, SQuAD v2, TriviaQA, MIRACL, MLDR. Total 11,069,751 rows. [retrieved: https://huggingface.co/datasets/lightonai/embeddings-fine-tuning-filtered-en]
- Miner: gte-modernbert-base for most splits; snowflake-arctic-embed-l-v2.0 for MIRACL and MLDR. Negatives filtered at a 0.95 threshold (NV-Retriever style). Cross-encoder mxbai-rerank-large-v2 scores are included for knowledge distillation. [retrieved: dataset card]
- Epochs: 3, constant learning rate 0.2. [retrieved: blink card]

**Stage 4: weight averaging**
- Final weights = 30% of the stage-2 model + 70% of the stage-3 model. The authors report an MTEB gain with no loss in retrieval. [retrieved: blink card]

**Not reported on the blink card:** loss function name, temperature value, batch size, optimizer, hardware, training time, total compute. [retrieved: blink card, absence]

**Scores (authors' numbers, retrieved from blink card)**

MTEB(eng, v2), 41 tasks, mteb 2.27.1, 256 dims:

| Model | Mean (task) | Retrieval |
|---|---|---|
| blink-8M | 55.35 | 38.86 |
| lattice-retrieval | 55.24 | 38.01 |
| bekko-static-embedding-v1 | 55.21 | 37.62 |
| potion-base-32M | 54.02 | 31.94 |
| potion-retrieval-32M | 53.70 | 34.64 |
| potion-base-8M | 53.30 | 31.22 |
| static-retrieval-mrl-en-v1 | 52.00 | 33.87 |

Other retrieval suites, blink-8M figures (mean nDCG@10 unless stated):
- RTEB (15 public English tasks): blink-8M 30.76, bekko 30.32, lattice 29.31, potion-retrieval-32M 26.57, static-retrieval-mrl-en-v1 26.41, potion-base-32M 24.33, potion-base-8M 24.16.
- Decontaminated BEIR (12 datasets): blink-8M 46.71 (Recall@100 64.95). lattice 46.26, bekko 45.47, potion-retrieval-32M 43.68, static-retrieval-mrl-en-v1 42.14, potion-base-32M 40.35, potion-base-8M 39.95.
- BrowseComp-Plus evidence nDCG@10: blink-8M 2.12; bekko 2.09; potion-retrieval-32M 1.73.
- BRIGHT (12 tasks): blink-8M 10.50 / Recall@100 33.92; lattice 9.81; potion-base-32M 8.58.
- FreshStack (5 topics): blink-8M 15.71; bekko 14.81; potion-base-8M 12.97.
- Source for all of the above: blink card. The card's own caveats: its intro claims blink beats potion-base-8M on every task, but the table shows potion-base-8M ahead on Summarization (25.14 vs 22.47) and blink behind on Classification (67.88 vs 70.41). The MTEB lead is small (55.35 vs 55.24 and 55.21). [retrieved: blink card]

**Comparison-model specs (blink card):** potion-base-8M 30k/256; potion-base-32M 65k/512; potion-retrieval-32M 65k/512; static-retrieval-mrl-en-v1 30k/1024; bekko-static-embedding-v1 200k/1024 (multilingual); lattice-retrieval 30k/1024. [retrieved: blink card]

---

## 2. shimmer

Primary sources: https://minish.ai/blog/2026-12-11-sparse-models/ (dated Dec 11, 2026) and https://huggingface.co/minishlab/shimmer (no date). Code: https://github.com/MinishLab/model2vec/blob/main/model2vec/sparse.py

**Base and nature**
- Built from the static embeddings of blink-8M. The post says shimmer models are not trained; it calls the construction a sparse instantiation of a dense model, and only the scoring function changes. [retrieved: sparse blog; shimmer card]
- Vocabulary is blink-8M's 30,000 tokens. [retrieved: shimmer card]

**Token code matrix (sparse, V x V)**
- One output dimension per vocabulary token. Each token activates itself, so the diagonal is nonzero. [retrieved: sparse blog]
- For each token, keep its k nearest neighbours by cosine similarity. Default k = 15; many tokens have fewer. [retrieved: sparse blog]
- Threshold τ = 0.4 by default. Neighbours below τ get 0. Those above are rescaled linearly from 0 at τ to 1. [retrieved: sparse blog]
- Self-code = token's embedding norm divided by m, where m = the median norm over the vocabulary. [retrieved: sparse blog]
- Neighbour code = rescaled similarity times the source token's norm/m. [retrieved: sparse blog]
- The neighbour-search code is not in model2vec/sparse.py. The file takes the code matrix as input. [retrieved: sparse.py, via fetch summary]

**Document formula**
- Sum the codes weighted by term count. [retrieved: sparse blog]
- Mass M_d = (sum over tokens of count x self-code)^α, α = 0.4. Only self-values count toward mass, so frequent stopwords add little. [retrieved: sparse blog]
- Divide the summed codes by the mass, raise entries to γ = 0.7, then saturate with k1 = 0.2. Length normalization comes before saturation, unlike BM25. [retrieved: sparse blog]
- Code matches: length norm = max(length,1)^(-length_exponent), pool exponent 0.7 as a module constant, saturation out = w(k1+1)/(w+k1). [retrieved: sparse.py, via fetch summary]

**Query formula**
- Each query token activates only itself. Value = sqrt(query count) x (self-code)^β, β = 2. [retrieved: sparse blog]
- Code matches: sqrt(count) x query_weight, where query_weight = diagonal^norm_coefficient, or 0 if not positive. [retrieved: sparse.py, via fetch summary]

**Scoring:** dot product of query and document sparse vectors, so an inverted index works. [retrieved: sparse blog; model2vec README]

**Parameter selection:** The blog "lists default hyperparameters but does not say how they were chosen or tuned." The shimmer card does not describe tuning either. sparse.py treats k1, norm_coefficient, and length_exponent as required caller inputs, and the file contains no fitting code. [retrieved: sparse blog; shimmer card; sparse.py]

**Size:** The card prose says 76k parameters and 851KB on disk; the repo is about 1.5MB. The Safetensors header lists 183k params. The README says 76k parameters and under 1 MB. [retrieved: shimmer card; model2vec README]

**Scores (authors' numbers, nDCG@10 x 100; retrieved from shimmer card and blog, which agree)**

| Suite | blink-8M | BM25 | shimmer |
|---|---|---|---|
| BEIR-15 | 37.7 | 41.3 | 43.0 |
| Decontaminated BEIR | 45.0 | 48.5 | 50.8 |
| RTEB (eng, beta) | 30.8 | 32.2 | 39.6 |
| MTEB (eng, v2) retrieval | 38.9 | 43.2 | 44.7 |
| BRIGHT | 10.5 | 14.2 | 17.2 |
| BrowseComp-Plus (evidence) | 2.1 | 1.7 | 8.3 |
| MIRACL-en | 25.1 | 34.6 | 36.2 |

- Shimmer beats BM25 and blink-8M on all seven benchmarks (blog). The blog also says BM25 is better on some individual datasets: FEVER, HotpotQA, and Touché-2020.
- BEIR-15 per-dataset: shimmer 43.0 mean vs BM25 41.3. BM25 is ahead on FEVER (63.79 vs 63.64), HotpotQA (62.91 vs 61.06) and Touché-2020 (44.24 vs 43.53). [retrieved: shimmer card table]
- RTEB per-task highlights: MBPP retrieval shimmer 56.05 vs BM25 11.65; FinanceBench 55.72 vs 43.74. [retrieved: shimmer card]
- BM25 baseline (blog and card): bm25s, Pyserini defaults k1 = 0.9, b = 0.4, stemmed English, stopwords removed. The card's BrowseComp-Plus BM25 with k1 = 16, b = 1 gives 10.71. [retrieved: shimmer card]
- Dense and learned-sparse comparators (the card says they are 150M-parameter transformers): BEIR-15 DenseOn 56.2, LateOn 57.2. [retrieved: shimmer card]
- SPARSEUP-v2 abstract: 57.2 average nDCG@10 on BEIR-15. [retrieved: https://arxiv.org/abs/2611.09680] This matches the number the shimmer card gives for LateOn. See conflicts.

**Multilingual sibling:** shimmer-multilingual is built on blink-multilingual-64M (dense base bge-m3 per model2vec README), 3.0M params per README. Scores vs BM25 baseline (k1 1.5, b 0.75): MIRACL 34.4 vs 20.4; NanoMIRACL 66.2 vs 52.3; MNanoBEIR 48.1 vs 43.9; MMTEB retrieval 51.9 vs 44.2; RTEB 38.6 vs 36.8. [retrieved: sparse blog; model2vec README]

**Independent evaluation:** none found. All numbers are Minish's self-report. [inferred: search returned only Minish, aggregator, and mirror pages]

---

## 3. Different base model, or a released script?

- Minish does not state that the construction works with other base models. The blog only describes blink-8M and blink-multilingual-64M. [retrieved: sparse blog; absence]
- The blog reports no conversion script. The shimmer card links usage snippets and Colab and Kaggle notebooks, which I did not open. [retrieved: shimmer card; notebooks not verified]
- Released code: model2vec/sparse.py (inference, from_pretrained, encode_document/encode_query). No builder for token codes was found in model2vec/train/ (files: base, classifier, dataset, pairs, regression, similarity, trainer, utils, README), in model2vec/distill/, or in the 10 of 12 repos visible on the MinishLab org page. [retrieved: GitHub tree and org pages]
- model2vec README: users can distill their own static model from any Sentence Transformer, pointing to its distillation docs. [retrieved: https://github.com/MinishLab/model2vec]
- tokenlearn README: the featurize and train CLIs take a --model-name argument. The examples use baai/bge-base-en-v1.5. [retrieved: https://github.com/MinishLab/tokenlearn] [inferred: the model name is a parameter, so another sentence-transformer should be accepted]
- Lattice and bekko use no teacher (section 4), so the contrastive stages do not need one.

---

## 4. potion models' teachers, and evidence on stronger teachers

**Teachers of released potion and related models (retrieved)**
- potion-base-8M: distilled from the bge-base-en-v1.5 Sentence Transformer, Tokenlearn data minishlab/tokenlearn-c4-en-bge-base-en-v1.5. Vocab and dims not stated on the card. Avg(MTEB) 51.08, Ret 31.11, Avg(All) 51.32. [https://huggingface.co/minishlab/potion-base-8M]
- potion-base-32M: distilled from bge-base-en-v1.5 (same pipeline). Card: 32.3M params. Avg(MTEB) 52.13, Ret 32.67, Avg(All) 52.83. The page says the vocabulary is larger than potion-base-8M's; the blink card gives 65k. [https://huggingface.co/minishlab/potion-base-32M]
- potion-retrieval-32M: starts from potion-base-32M, then retrieval fine-tuning. The card names its teacher only as an unnamed sentence-transformer. MTEB retrieval 35.06 (potion-retrieval-32M), 32.67 (potion-base-32M), 34.95 (static-retrieval-mrl-en-v1), 42.92 (all-MiniLM-L6-v2). [https://huggingface.co/minishlab/potion-retrieval-32M]
  - Retrieval fine-tune settings (from the card's reproducibility script): MultipleNegativesRankingLoss in MatryoshkaLoss (dims 32–512), LR 0.05, 3 epochs, batch 2048, warmup 0.1, bf16. Data: 13 sets listed in the script (gooaq, MS MARCO, SQuAD, S2ORC, AllNLI, PAQ, TriviaQA, msmarco-10m, SWIM-IR, PubMedQA, MIRACL, MLDR, Mr. TyDi). The card's "Datasets used" lists only three. [retrieved: potion-retrieval-32M card]
  - Teacher of potion-retrieval-32M: inferred to be bge-base-en-v1.5 through potion-base-32M. [inferred: the card's base-model link plus the potion-base-32M card]
- potion-multilingual-128M: distilled from BAAI/bge-m3; 2 million C4 sentences across 101 languages; 256 dims; MTEB Mean(Task) 47.31 (card). [https://huggingface.co/minishlab/potion-multilingual-128M]
- potion-science-32M: bge-base-en-v1.5 teacher. [secondary: search excerpt only, not fetched]
- Tokenlearn's pipeline: distill with Model2Vec, featurize with the teacher's mean output embeddings, then train with Tokenlearn. Post-processing includes frequency weighting, PCA, and SIF. [retrieved: potion cards]

**Tokenlearn 0.2.0 blog (May 31, 2025)** [retrieved: https://minish.ai/blog/2025-05-31-tokenlearn-release/]
- Objective: mean squared error between the static model's output vectors and the base model's output vectors.
- PCA on both target and output embeddings is required; without it the distillation step fails outright. The post quotes this as "does not work at all."
- Pipeline: Model2Vec distill, optional vocab expansion, PCA on targets, then training. Version 0.2.0 drops the old PCA-plus-SIF post-processing.
- Data: tutorial uses allenai/c4 en train with max_means=2,000,000. The flagship potion-multilingual-128M used 2 million C4 passages.
- No numerical benchmarks in the post.

**Feb 5, 2025 improvement post** [retrieved: https://minish.ai/blog/2025-02-05-improvements/]
- All experiments distill bge-base-en-v1.5. The post tests no other teacher.
- MTEB average: baseline 45.34 → mean pooling 45.91 → SIF 47.40 → normalization 47.79.
- Rejected PCA alternatives (ICA, UMAP, t-SNE) all did worse, per the post.

**The stronger-teacher test (Jan 29, 2025)** [retrieved: https://minish.ai/blog/2025-01-29-modernbert/]
- Teachers: bge-base-en-v1.5 (BERT-based) vs gte-modernbert-base and modernbert-embed-base (both ModernBERT, both higher on the MTEB leaderboard).
- Distilled static model scores (STS / WordSim / Classification):
  - bge-base-en-v1.5: 69.3 / 49.7 / 62.4
  - gte-modernbert-base: 66.5 (−2.8) / 25.6 (−24.1) / 60.4 (−2.0)
  - modernbert-embed-base: 65.1 (−4.2) / 26.1 (−23.6) / 59.4 (−3.0)
- Minish's conclusion: a stronger transformer teacher did not give a better static model. They attribute the failure to the base model's cased BPE tokenizer, and say BERT-based encoders worked best in earlier experiments.
- Pooling variants, BOS/EOS reversal, and no-PCA or no-Zipf variants were tried, but the post gives no numbers for them.
- This is the only direct stronger-teacher test I found from Minish. It is a single architecture pair and pre-dates blink-8M.

**Teacher-free static recipes (relevant to whether blink's approach needs a teacher)**
- Lattice (Erik Kaunismäki), published Aug 7, 2026. Trained from scratch, no distillation teacher. Uses a BERT-uncased vocabulary and mean pooling. Stage 1 contrastive on about 660M pairs (cross-encoder mxbai-rerank-large-v2 filter); stage 2 hard-negative fine-tuning, 10 epochs, MNRL with Matryoshka. Throughput quoted as about 360–370K pairs/sec on four A100s. [retrieved: https://huggingface.co/blog/erikkaum/lattice-blog]
- bekko (Hotchpotch), published Oct 21, 2026. Says outright there is no distillation from a teacher model. Random-init static table. Tokenizer ablation: a 200k uncased vocabulary scored 41.89 at 1,024 dims vs 38.73 for a Gemma 2 tokenizer, under a different contrastive loss from the final model. Temperature 0.03. [retrieved: https://huggingface.co/blog/hotchpotch/bekko-static-embedding]
- sentence-transformers static-embeddings post, Jan 15, 2025. Random init with a bert-base-uncased tokenizer, no teacher. [retrieved: https://huggingface.co/blog/static-embeddings]

**Does any source test a stronger teacher for static models?**
- Minish's ModernBERT test (above): stronger teacher, worse result.
- Blink card: no teacher comparison reported. [inferred from the summary; the card names only bge-base-en-v1.5]
- Searches for a teacher-size ablation on Model2Vec found nothing. [searched, not found]

---

## 5. EmbeddingGemma 2 (the decision's proposed teacher)

- Model: EmbeddingGemma 2, Hugging Face ID google/embeddinggemma-2. Total 740M; text component 270M (130M transformer backbone + 140M embedder); vision encoder 170M; audio encoder 300M. Native dim 768 with MRL truncation at 512, 256, 128. Context 8,192 tokens. Apache 2.0. [retrieved: https://gemma.ai/models/embeddinggemma/model-card-v2/ (redirect from https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2)]
- The card describes the architecture as built on Gemma 4 and names no teacher or distillation. Training data cutoff January 2025. [retrieved: https://gemma.ai/models/embeddinggemma/ and model card v2]
- Scores (card, 768d): MTEB multilingual v2 Mean(Task) 61.36 (EmbeddingGemma 1: 61.15); MTEB code NDCG@10 78.68 (EG1: 68.76); MTEB eng at 768d 68.46. The only comparison is with EmbeddingGemma 1. [retrieved: model card v2]
- arXiv:2610.37364, "EmbeddingGemma 2: Unified and Efficient Multimodal Representations." v1 submitted Oct 27, 2026; v2 Nov 9, 2026. The abstract mentions a multi-stage curriculum and no teacher. [retrieved: https://arxiv.org/abs/2610.37364]
- Original EmbeddingGemma: 308M params, based on Gemma 3. [retrieved: https://gemma.ai/models/embeddinggemma/]
- Gemma tokenizer: the Gemma 3 tech report describes a 262k-entry SentencePiece vocabulary. [secondary: search excerpt of arXiv 2503.19786; not fetched]
- The EmbeddingGemma 2 tokenizer and vocabulary were not verified.
- The DeepMind page gives "740M parameter form factor" and a chart labelled about 300M for "EmbeddingGemma." It states no training method. [retrieved: https://deepmind.google/models/gemma/embeddinggemma/]

---

## Conflicts (both sides, with URLs)

1. **Shimmer release date:** The Minish blog says Dec 11, 2026 [https://minish.ai/blog/2026-12-11-sparse-models/]. A search aggregator says it was announced December 7, 2026 [secondary: https://agihunt.info/en/e/1a24fcc9033fe3564479a9299d2; the page returned 403 on fetch]. I used Dec 11.
2. **Shimmer size:** 76k params / 851KB [https://huggingface.co/minishlab/shimmer; model2vec README]; 183k params in Safetensors metadata [https://huggingface.co/minishlab/shimmer]; 72k params per a secondary X summary [secondary: search excerpt]. The 76k figure is the one Minish states in prose.
3. **BEIR-15 57.2:** The SPARSEUP-v2 abstract gives 57.2 as average nDCG@10 on BEIR-15 [https://arxiv.org/abs/2611.09680]. The shimmer card gives 57.2 for LateOn on BEIR-15 [https://huggingface.co/minishlab/shimmer]. Possibly a copy error, or two different systems with the same number. I did not check the SPARSEUP full table.
4. **blink-8M hard-negative count:** The blink card says 1.57M queries [https://huggingface.co/minishlab/blink-8M]. The dataset card says about 1.0M queries and 1.57M score rows [https://huggingface.co/datasets/lightonai/embeddings-fine-tuning-filtered-en].
5. **Intro vs table (blink):** The blink card's intro claims blink beats potion-base-8M on every task, but its own table shows potion-base-8M ahead on Summarization and blink behind on Classification [https://huggingface.co/minishlab/blink-8M].
6. **potion-retrieval-32M fine-tune datasets:** the script lists 13 sets; the hub's "Datasets used" lists 3 (all-nli, miracl, s2orc) [https://huggingface.co/minishlab/potion-retrieval-32M].
7. **potion-multilingual-128M languages:** the card text says 101; the tag says 102 [https://huggingface.co/minishlab/potion-multilingual-128M].
8. **EmbeddingGemma 2 parameters:** 270M text / 740M total [model card v2]; about 300M in a DeepMind chart label [https://deepmind.google/models/gemma/embeddinggemma/].
9. **Potion release dates (search excerpts, not fetched):** a PyPI changelog excerpt gives 30/10/2024 for potion-base-8M/4M/2M; a GitHub README excerpt gives 30/01/2025 for potion-base-32M and potion-retrieval-32M [secondary].
10. **Teacher for potion-retrieval-32M:** the card names no teacher. Lineage points to bge-base via potion-base-32M [inferred].

---

## Not found (searched, not found or not retrieved)

- Tokenlearn 2.0: no announcement on the minish.ai blog listing or in search. Listing checked: https://minish.ai/blog/
- The original 2024-10-29 potion blog post: not found. Search only gave PyPI changelog excerpts.
- A builder script for shimmer's token codes (kNN, threshold, median norm): not in model2vec/sparse.py, model2vec/train/, or the visible MinishLab repos.
- Shimmer's parameter-tuning procedure (k, τ, α, β, k1): not described anywhere I could read.
- Blink-8M compute, hardware, training time, loss name, temperature value, batch size: not published.
- Teacher-size ablation for static models: none found.
- Hard-negative miner for blink's stage 3: named in the dataset card, not the blink card (gte-modernbert-base).
- Independent evaluation of shimmer or blink: none found.
- EmbeddingGemma 2 teacher or distillation details: none in the model card or arXiv abstract. Full paper (arXiv 2610.37364) not read.
- EmbeddingGemma 2 tokenizer and vocabulary: not verified.
- agihunt aggregator page: 403 on fetch.
- SPARSEUP full table: not fetched (abstract only).
- Shimmer's Colab and Kaggle notebooks: not opened.

---

## What the record implies for a rebuild on EmbeddingGemma 2 (inferred)

- The shimmer construction needs only a V x d static embedding table and its norms. [inferred: the sparse blog's formulas use embeddings, norms, cosine neighbours, and a median norm; sparse.py takes codes as input.] Getting that table from EmbeddingGemma 2 would itself be a static distillation step. I found no Minish or other record of distilling static models from a Gemma-family teacher. [inferred: absence in searched sources]
- Minish's only stronger-teacher test is negative (ModernBERT, Jan 2025). Minish attributes that failure to the base model's cased BPE tokenizer [retrieved: ModernBERT post]. The bekko tokenizer ablation also scored a Gemma 2 tokenizer lower, under a different loss [retrieved: bekko blog]. Whether either carries over to EmbeddingGemma 2's tokenizer is untested. [inferred]
- The blink-8M static vocabulary was trained on LightOn data, not taken from the bge-base teacher [retrieved: blink card]. So the teacher's tokenizer does not fix the static vocabulary in the blink recipe. [inferred]
- The shimmer defaults (k=15, τ=0.4, α=0.4, γ=0.7, k1=0.2, β=2) were set for blink-8M, and the blog does not say they were tuned. Any rebuild would need its own validation on the target base. [inferred: blog text]
- Minish has no released sparse builder, so a rebuild would mean writing the neighbour-code step from the blog's formulas. [inferred: section 3]
- Minish's shimmer numbers are self-reported, with no independent check found. [inferred: section 2]

---

Sources (all URLs cited above):
- https://huggingface.co/minishlab/blink-8M
- https://huggingface.co/minishlab/shimmer
- https://minish.ai/blog/2026-12-11-sparse-models/
- https://minish.ai/blog/
- https://github.com/MinishLab/model2vec
- https://github.com/MinishLab/model2vec/blob/main/model2vec/sparse.py
- https://github.com/MinishLab/model2vec/tree/main/model2vec/train
- https://github.com/MinishLab/tokenlearn
- https://github.com/MinishLab
- https://minish.ai/blog/2025-01-29-modernbert/
- https://minish.ai/blog/2025-02-05-improvements/
- https://minish.ai/blog/2025-05-31-tokenlearn-release/
- https://huggingface.co/minishlab/potion-base-8M
- https://huggingface.co/minishlab/potion-base-32M
- https://huggingface.co/minishlab/potion-retrieval-32M
- https://huggingface.co/minishlab/potion-multilingual-128M
- https://huggingface.co/datasets/minishlab/tokenlearn-c4-en-bge-base-en-v1.5
- https://huggingface.co/datasets/lightonai/embeddings-pre-training-curated
- https://huggingface.co/datasets/lightonai/embeddings-fine-tuning-filtered-en
- https://huggingface.co/blog/erikkaum/lattice-blog
- https://huggingface.co/blog/hotchpotch/bekko-static-embedding
- https://huggingface.co/blog/static-embeddings
- https://arxiv.org/abs/2611.09680
- https://arxiv.org/abs/2610.37364
- https://gemma.ai/models/embeddinggemma/model-card-v2/
- https://gemma.ai/models/embeddinggemma/
- https://deepmind.google/models/gemma/embeddinggemma/
- https://agihunt.info/en/e/1a24fcc9033fe3564479a9299d2 (secondary, 403)
