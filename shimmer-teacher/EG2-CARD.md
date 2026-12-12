# google/embeddinggemma-2 as a teacher for static token embeddings

Retrieved 2026-12-12 with WebFetch and WebSearch only. No shell, so no file downloads and no local computation beyond hand arithmetic (shown where used).

Status tags: **[R]** = read in a fetched page or file, URL given. **[I]** = inferred, with the retrieved facts it rests on. **[S]** = search-result snippet only, page not opened. Dates are the page's own date when the page gives one.

---

## 0. Answer in brief

- **What it is.** A multimodal embedder (text, image, video, audio) whose stored weights total 744,371,512 BF16 parameters. Its text-only path is 271M. The text path is a 24-layer bidirectional Gemma-4-derived encoder with hidden size 512, projected to 768-d output, mean-pooled and L2-normalized, with an 8,192-token context. [R] sources in sections 1 and 2.
- **Access and license.** Apache-2.0 per HF metadata and the linked license page. Not gated (HF API `gated: false`). [R] section 3.
- **Quality versus EmbeddingGemma 1 (embeddinggemma-300m).** MTEB English v2 mean-task is slightly lower (68.46 vs 69.67). MTEB multilingual v2 is slightly higher (61.36 vs 61.15). MTEB code v1 is much higher (78.68 vs 68.76). [R]
- **English retrieval is the weak spot.** Ten retrieval tasks in MTEB English v2 average about 51.7 for EG2 (computed, [I]) against 55.7 reported for EG1 [R]. Per-task drops are large (for example FiQA2018 47.74 to 32.47 [R]). The two papers' appendices are the only per-task source I could open, so this is not fully resolved (section 8).
- **Lineage.** EG2 is itself a student. Its paper names Gemini Embedding 2 as the teacher, truncated to 768 dimensions. [R] sections 5 and 7.
- **Facts that bear on a static-token teacher.** The input table is 262,144 by 512 [I]. Ids are multiplied by sqrt(512) on entry [R code, then I for use]. The per-layer signal is derived from the input embedding with no token lookup table [R]. Attention is bidirectional, so a token's output depends on its context [R]. Prompts are optional but enter mean pooling [R]. Run in bf16 or fp32, never fp16 [R]. Section 7.
- **Not found.** BEIR numbers for either model. Any EG2 versus bge-base-en-v1.5 score. Tokenizer algorithm (BPE or Unigram) and casing. Contents of tokenizer.json (32 MB, over the WebFetch 10 MB limit). Section 9.

---

## 1. Sizes, architecture, dimensions, length, pooling

| Item | Value | Status | Source (date if given) |
|---|---|---|---|
| Variants on the card | text 270M (130M backbone + 140M embedder); text+image 440M; text+audio 570M; full 740M | R | https://huggingface.co/google/embeddinggemma-2 (no date on page; HF API lastModified 2026-10-28) |
| Same variants, card table | Text only 270M; text and image 440M; text and audio 570M; full 740M; the table gives config_kwargs for each | R | https://gemma.ai/models/embeddinggemma/model-card-v2/ (Google's EmbeddingGemma 2 model card, reached by redirect from https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2) |
| Stored params | 744,371,512 BF16 in one `model.safetensors` of 1,488,915,288 bytes | R | https://huggingface.co/api/models/google/embeddinggemma-2?blobs=true (createdAt 2026-09-14; lastModified 2026-10-28) |
| Paper's counts | text 271M; vision-language 439M; audio-language 577M; total 744M; vision encoder 167M; audio encoder 305M | R | https://arxiv.org/html/2610.37364v2 section 1 (arXiv v1 27 Oct 2026, v2 9 Nov 2026 per https://arxiv.org/abs/2610.37364) |
| Transformers docs counts | 744M total; 439M without audio tower; 271M with neither tower | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 (docs cite v5.27.0 source) |
| Architecture | Built on Gemma 4 architecture; paper says the backbone starts from a decoder-only Gemma 4 and the causal mask is switched to bidirectional (paper section 2.4) | R | https://arxiv.org/html/2610.37364v2 ; https://developers.googleblog.com/en/embeddinggemma-2-the-developer-guide/ (dated Oct. 6, 2026) |
| Bidirectional attention, confirmed in code | `EmbeddingGemma2Attention` sets `is_causal = False`; text model builds `create_bidirectional_mask` and `create_bidirectional_sliding_window_mask`; no causal mask constructor is used | R | https://raw.githubusercontent.com/huggingface/transformers/main/src/transformers/models/embedding_gemma2/modeling_embedding_gemma2.py (main branch, not a pinned version) |
| Encoder or decoder | "Encoder-only" wording is not used on the card. Transformers docs call it a "bidirectional text encoder". The dev guide calls the text part a "modified Gemma 4 decoder". Code says bidirectional. | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 ; https://developers.googleblog.com/en/embeddinggemma-2-the-developer-guide/ |
| Layers | 24 | R | https://huggingface.co/google/embeddinggemma-2/raw/main/config.json (single WebFetch extraction; values match transformers docs defaults at https://huggingface.co/docs/transformers/model_doc/embedding_gemma2) |
| Hidden size (text stream) | 512 | R | config.json (same) |
| FFN intermediate | 2048, gelu_pytorch_tanh gated MLP | R | config.json; transformers docs |
| Attention heads | 4 query heads; 2 KV heads on local layers; global layers have 1 KV head and head_dim 512 (per_layer_config keys 05, 11, 17, 23) | R | config.json (single extraction, not cross-checked) |
| Head dim | 256 (default in transformers config) | R | transformers docs |
| Local:global pattern | 5:1. Full attention at layers 6, 12, 18, 24 (1-indexed) | R | config.json layer_types (single extraction) |
| Sliding window | config value 512, described as an inclusive radius; the card calls it "1,024 tokens". Transformers says the reference window is 1024 wide and the config uses half because the mask is symmetric. | R (both values); I (reconciliation) | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 ; https://huggingface.co/google/embeddinggemma-2 |
| RoPE theta | 10,000 for sliding layers; 1,000,000 for full layers | R | config.json (single extraction) |
| Per-layer embeddings (PLE) | Yes, projection-only. Per-layer signal comes from `inputs_embeds` alone, with no token lookup table. `hidden_size_per_layer_input` = 512. | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 ; https://arxiv.org/html/2610.37364v2 section 2.1 |
| Output dimension | 768, via `embedding_projection` = Linear(512 to 768, no bias), applied per token after the final RMSNorm | R | modeling code (raw main branch, URL above); transformers docs `embedding_dim` = 768 |
| Pooling | Mean over tokens (mask-aware), then L2 normalization. Pooling is not inside the model file. | R | https://huggingface.co/google/embeddinggemma-2/raw/main/1_Pooling/config.json (pooling_mode mean; include_prompt true; embedding_dimension 768); 2_Normalize/config.json present in https://huggingface.co/api/models/google/embeddinggemma-2?blobs=true |
| Matryoshka dims | 512, 256, 128 (plus native 768) | R | https://huggingface.co/google/embeddinggemma-2 ; https://arxiv.org/html/2610.37364v2 section 2.3 |
| Max sequence length | 8,192 tokens, shared across modalities. Architectural default `max_position_embeddings` is 262,144. `sentence_bert_config.json` has no `max_seq_length` key. | R (card, paper, ST config); R (262,144 default) | https://huggingface.co/google/embeddinggemma-2 ; https://arxiv.org/html/2610.37364v2 section 2.2 ; https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 ; https://huggingface.co/google/embeddinggemma-2/raw/main/sentence_bert_config.json |
| Media budgets | Image 280 tokens default (70 to 1120); video 140 tokens per frame at 1 fps; audio 25 tokens per second, mono 16 kHz | R | https://huggingface.co/google/embeddinggemma-2 |
| Training data | Pre-training cutoff January 2025; the card says pre-trained only, with no post-training | R | https://gemma.ai/models/embeddinggemma/model-card-v2/ |

### EmbeddingGemma 1 (google/embeddinggemma-300m), for comparison

| Item | Value | Status | Source |
|---|---|---|---|
| Base | Built from Gemma 3, with T5Gemma-style encoder-decoder initialization. Final model is encoder-only, bidirectional. | R | https://huggingface.co/google/embeddinggemma-300m ; https://arxiv.org/html/2509.20354v3 section 2.1 |
| Size | Paper: 308M (Table 5, Table 7). Stored `model.safetensors` (F32): 302,863,104 params. | R | https://arxiv.org/html/2509.20354v3 ; https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true |
| Width and FFN | d_M 768, d_U 3072, 24 layers | R | https://arxiv.org/html/2509.20354v3 section 1 and section 2.1 |
| Dimension | 768 native, MRL 512 / 256 / 128 | R | https://huggingface.co/google/embeddinggemma-300m |
| Max length | 2,048 tokens | R | https://huggingface.co/google/embeddinggemma-300m |
| Pooling and projection | Mean pooling, then ST modules `2_Dense` and `3_Dense` (each 9,437,272 bytes) | R (dense folders); I (their shape) | https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true ; https://arxiv.org/html/2509.20354v3 section 2.1 |
| Release | arXiv 2509.20354 v1 24 Sep 2025; v3 1 Nov 2025 | R | https://arxiv.org/abs/2509.20354 |
| Gating | `gated: manual` | R | https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true |

Reconciliation of the EG1 count (I): 302,863,104 + 2 x (768 x 3072) = 302,863,104 + 4,718,592 = 307,581,696, which rounds to the paper's 308M. The file size of each Dense folder (9,437,272 bytes) is 768 x 3072 x 4 bytes plus a 88-byte header, which implies F32 weights with no bias. The Dense heads are separate files.

---

## 2. Tokenizer

| Item | Value | Status | Source |
|---|---|---|---|
| Class | `GemmaTokenizer` | R | https://huggingface.co/google/embeddinggemma-2/raw/main/tokenizer_config.json |
| Special tokens | pad `<pad>`, bos `<bos>`, eos `<eos>`, unk `<unk>`, mask `<mask>`; padding side right; `model_max_length` unset (1e30) | R | same |
| Vocabulary size | 262,144 | R | config.json `text_config.vocab_size`; transformers docs default https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 . The paper does not state it (https://arxiv.org/html/2610.37364v2 section 2). |
| tokenizer.json | 32,170,510 bytes (32.2 MB) | R | https://huggingface.co/api/models/google/embeddinggemma-2?blobs=true |
| tokenizer.model | 4,689,013 bytes (SentencePiece model file by name) | R | same |
| tokenizer_config.json | 1,599 bytes | R | same |
| Comparison, EG1 | tokenizer.json 33,385,008 bytes; tokenizer.model 4,689,074 bytes; tokenizer_config.json 1,155,346 bytes | R | https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true |
| Algorithm family | SentencePiece-based. Gemma 3 report: "a SentencePiece tokenizer", split digits, preserved whitespace, byte-level encodings. The same report says "262k entries" in text and "256k" in its Table 1 caption. | R | https://arxiv.org/html/2503.19786v1 section 2.2 |
| Gemma 4 tokenizer | Keras docs: Gemma 4 tokenizer is "based on SentencePiece"; no vocabulary size or casing given | R | https://keras.io/keras_hub/api/models/gemma4/gemma4_tokenizer |
| Shared with Gemma 4 | Blog and dev guide say EG2 shares the text tokenizer with Gemma 4 | R | https://blog.google/innovation-and-ai/technology/developers-tools/embeddinggemma-2 ; https://developers.googleblog.com/en/embeddinggemma-2-the-developer-guide/ |
| Gemma 4 vocab 262,144 | Search snippet only, fairseq2 docs | S | https://facebookresearch.github.io/fairseq2/nightly/reference/fairseq2.models.gemma4.html (not opened) |
| BPE or Unigram | Not stated in any source I opened | gap | — |
| Casing | Not stated in any source I opened (card, paper, Gemma 3 report, Keras page). I could not read tokenizer.json, so the normalizer is unchecked. Inference: a SentencePiece vocab with no lowercasing step would be cased. | gap; I (tentative) | — |
| Multimodal ids in the 262,144 vocab | Config defaults: image 258880, audio 258881, video 258884, begin-of-image 255999, end-of-image 258882, end-of-audio 258883, begin-of-audio 256000 | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 |

---

## 3. License and access

| Item | Value | Status | Source |
|---|---|---|---|
| Gated | `gated: false`, `private: false` | R | https://huggingface.co/api/models/google/embeddinggemma-2?blobs=true |
| License metadata | `cardData.license` = apache-2.0; card sidebar shows apache-2.0 | R | same; https://huggingface.co/google/embeddinggemma-2 |
| Linked license page | The card's "Apache 2.0" link goes to a Gemma 4 license path. It redirects to a page titled "Apache License 2.0 - Gemma Docs", whose body is the full Apache 2.0 text. No date shown; footer © 2026. | R | https://ai.google.dev/gemma/docs/gemma_4_license redirects to https://gemma.ai/resources/apache-2/ |
| Use policy | The card still points to the Gemma Prohibited Use Policy under Ethics and Safety | R | https://huggingface.co/google/embeddinggemma-2 ; https://ai.google.dev/gemma/prohibited_use_policy (link only, not opened) |
| Paper license | CC BY 4.0 (arXiv PDF metadata) | R | https://arxiv.org/pdf/2610.37364 (metadata fetch) |
| EG1 | `gated: manual`, license tag `gemma` | R | https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true |
| EG1 raw files | Raw `config.json`, `modules.json` and `sentence_bert_config.json` returned HTTP 401 to WebFetch. Consistent with EG1 being gated, but I did not confirm the cause. | R (401); I (cause) | https://huggingface.co/google/embeddinggemma-300m/raw/main/config.json |

---

## 4. Prompt and instruction format

Query and document formats are identical in EG1 and EG2.

| Role | Format | Status | Source |
|---|---|---|---|
| Query, search | `task: search result \| query: {text}` | R | https://huggingface.co/google/embeddinggemma-2 ; https://huggingface.co/google/embeddinggemma-300m |
| Document | `title: {title} \| text: {content}`, or `title: none \| text: ` when no title | R | same |
| Named prompt keys (SentenceTransformers) | `query`, `SearchQuery`, `Retrieval`, `Retrieval-query`, `Reranking`, `BitextMining` map to the search query; `document`, `Document`, `Retrieval-document` map to `title: none \| text: `. Also QuestionAnswering, FactChecking, CodeRetrieval, Classification, Clustering, SentenceSimilarity (STS, PairClassification, Summarization). Twenty entries in total. | R | https://huggingface.co/google/embeddinggemma-2/raw/main/config_sentence_transformers.json ; https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 |
| Prompt optional | The model "also works without" task prompts. Docs recommend evaluating both. | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 |
| Prompts enter pooling | `include_prompt: true` in the pooling config. Prompt tokens are part of the mean. | R | https://huggingface.co/google/embeddinggemma-2/raw/main/1_Pooling/config.json |
| Same strings in the EG2 paper | Appendix A, Table 12 (asymmetric and symmetric task formats; "title: none" when no title) | R | https://arxiv.org/html/2610.37364v2 Appendix A |
| Same strings in the EG1 paper | Section 2.2 gives the query and passage formats (per extraction) | R | https://arxiv.org/html/2509.20354v3 section 2.2 |
| Media | No prefix. Use placeholders `<\|image\|>`, `<\|video\|>`, `<\|audio\|>` to interleave. | R | https://huggingface.co/google/embeddinggemma-2 |

---

## 5. Reported scores

All numbers are at 768 dimensions and full precision, unless marked otherwise.

### 5a. MTEB English v2 and multilingual v2 (means as reported)

| Model | MTEB English v2 Mean(Task) | Mean(Type) | MTEB multilingual v2 Mean(Task) | Mean(Type) | Source |
|---|---|---|---|---|---|
| EmbeddingGemma 2 | 68.46 | 63.86 | 61.36 | 53.82 | Paper Table 6 (https://arxiv.org/html/2610.37364v2 section 4). English and multilingual task means also at https://huggingface.co/google/embeddinggemma-2 (truncation table and headline table). |
| EmbeddingGemma 1 (300m) | 69.67 | 65.11 | 61.15 | 54.31 | https://huggingface.co/google/embeddinggemma-300m ; EG1 paper Table 5 (https://arxiv.org/html/2509.20354v3) ; EG2 paper Table 6 |
| bge-base-en-v1.5 | 65.1 | 60.8 | not given | not given | EG1 paper Table 7 (https://arxiv.org/html/2509.20354v3). Not in any EG2 source. |

Cross-check that the benchmark version matches across the two papers (I): UAE-Large-V1 is 66.4 in both (EG2 Table 14; EG1 Table 7). mxbai-embed-large-v1 and GIST-large-Embedding-v0 are both 66.3. EG1 is 69.7 in both. So EG2 68.46 and bge-base 65.1 come from the same benchmark version.

### 5b. Retrieval: MTEB English v2, ten retrieval tasks

| Task | EG2 (Table 16, left) | EG1 (Table 11, left) | Delta EG2 minus EG1 [I] |
|---|---|---|---|
| ArguAna | 59.95 | 71.54 | -11.59 |
| CQADupstackGamingRetrieval | 56.90 | 59.52 | -2.62 |
| CQADupstackUnixRetrieval | 42.16 | 41.52 | +0.64 |
| ClimateFEVERHardNegatives | 23.08 | 26.71 | -3.63 |
| FEVERHardNegatives | 81.65 | 80.75 | +0.90 |
| FiQA2018 | 32.47 | 47.74 | -15.27 |
| HotpotQAHardNegatives | 78.25 | 71.48 | +6.77 |
| SCIDOCS | 18.16 | 18.43 | -0.27 |
| TRECCOVID | 79.33 | 80.35 | -1.02 |
| Touche2020Retrieval.v3 | 44.70 | 58.90 | -14.20 |
| **Mean of the ten** | **51.67 [I]** | **55.69 [I]; paper's "Retrieval" type mean 55.7 [R]** | **-4.03 [I]** |

- EG2 values: https://arxiv.org/html/2610.37364v2 Appendix C, Table 16 left (caption: "Results of EmbeddingGemma 2 on MTEB(English, v2) (left) and MTEB(Code) (right)"). Two separate extractions agreed.
- EG1 values: https://arxiv.org/html/2509.20354v3 Table 11 left, and the Retrieval column of Table 7 (EG1 55.7; bge-base-en-v1.5 54.8).
- The EG1 ten-task mean (55.69) matches its reported Retrieval type mean (55.7). That supports averaging the same ten tasks for EG2 (I). The EG2 mean of 51.67 is my hand computation: sum 516.65 divided by 10.
- A search snippet showed an English v2 leaderboard row for EG2 with Retrieval 51.7 and Mean(Task) 68.5. Source not identified; the page was not opened [S].
- The paper uses the same `.v3` suffix on Touche2020 in both papers, so the Touche drop is not a task-version change (I).
- bge-base-en-v1.5 Retrieval 54.8 appears only in EG1 Table 7. EG2 Table 14 does not list bge-base-en-v1.5.

Derived comparisons [I]:
- EG2 minus EG1, Mean(Task) English v2: 68.46 minus 69.67 = -1.21.
- EG2 minus bge-base-en-v1.5, Mean(Task) English v2: 68.46 minus 65.1 = +3.36. Basis: same-benchmark evidence above.
- EG2 retrieval (51.67) minus bge-base-en-v1.5 Retrieval 54.8 = -3.13.
- EG2 minus EG1 retrieval mean: -4.03 (above).

### 5c. MTEB code and truncation

| Item | EG2 | EG1 | Source |
|---|---|---|---|
| MTEB code, 768 | 78.68 (card: "MTEB code v1"; paper: "MTEB(Code)" with no version) | 68.76 | https://huggingface.co/google/embeddinggemma-2 ; https://huggingface.co/google/embeddinggemma-300m ; EG2 paper Table 6 |
| MTEB English v2 at 512 / 256 / 128 | 68.41 / 67.78 / 65.68 | 69.18 / 68.37 / 66.66 | https://huggingface.co/google/embeddinggemma-2 (truncation table) ; https://huggingface.co/google/embeddinggemma-300m |
| MTEB multilingual v2 at 512 / 256 / 128 | 61.17 / 60.41 / 57.89 | 60.71 / 59.68 / 58.23 | same |

### 5d. BEIR and other retrieval benchmarks

- **BEIR:** No BEIR numbers in the EG2 card, EG2 paper, EG1 card, or EG1 paper, as far as the pages I opened show. The EG2 paper does not use the label "BEIR" (per extraction).
- **EG2 multimodal scores** (MMEB-v2 overall 59.01, MIEB lite task 60.17, MSEB retrieval 69.54, etc.) exist but are not text retrieval. They have no EG1 counterpart. Source: EG2 paper Table 6 and the card.

---

## 6. Loading: sentence-transformers and transformers

| Item | Value | Status | Source |
|---|---|---|---|
| Loads in sentence-transformers | Yes. `SentenceTransformer("google/embeddinggemma-2")`; `encode_query`, `encode_document`, `similarity` | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 ; https://huggingface.co/google/embeddinggemma-2 |
| Minimum sentence-transformers | `>=6.1.0`, stated in the model's `config_sentence_transformers.json` `requirements`. The stated reason is that older releases mishandle multimodal dict inputs. | R | https://huggingface.co/google/embeddinggemma-2/raw/main/config_sentence_transformers.json ; dev guide "v6.1.0 or later" |
| ST v6.1.0 release notes | Dated "18 Sep" with no year on the page. Mentions multimodal input fixes. Does not mention EmbeddingGemma 2. | R | https://github.com/huggingface/sentence-transformers/releases/tag/v6.1.0 |
| ST pipeline | Transformer, then Pooling (mean, 768, include_prompt true), then Normalize. No Dense layers. | R | https://huggingface.co/google/embeddinggemma-2/raw/main/modules.json ; 1_Pooling and 2_Normalize configs |
| ST pipeline, EG1 | Transformer, Pooling, then `2_Dense` and `3_Dense`, then Normalize (Normalize not confirmed for EG1) | R (dense folders); I (rest) | HF API siblings for EG1 |
| ST max_seq_length | Not set in `sentence_bert_config.json`. Effective ST max length not verified. | R (absence); gap | https://huggingface.co/google/embeddinggemma-2/raw/main/sentence_bert_config.json |
| Minimum transformers | Not stated by Google or HF. First GitHub release whose notes list EmbeddingGemma2 is v5.19.0 (date "06 Oct", year not shown, footer © 2026). v5.18.0 notes do not list it. The checkpoint's config was written with transformers 5.18.0.dev0. | R (all three facts); I (minimum = 5.19.0) | https://github.com/huggingface/transformers/releases/tag/v5.19.0 ; https://github.com/huggingface/transformers/releases/tag/v5.18.0 ; https://huggingface.co/google/embeddinggemma-2/raw/main/config.json |
| Install line | `pip install -U sentence-transformers transformers` (card, no pins). Dev guide: `sentence-transformers[image,audio,video]`. | R | https://huggingface.co/google/embeddinggemma-2 ; https://developers.googleblog.com/en/embeddinggemma-2-the-developer-guide/ |
| Text-only load | `config_kwargs={"vision_config": None, "audio_config": None}` in ST; `vision_config=None, audio_config=None` in AutoModel. 271M. | R | https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 |
| AutoModel pooling | Mask-aware mean over `last_hidden_state`, then L2 normalize in float32 | R | same |
| Precision | Use bf16 or fp32. Do not use fp16: NaN or silently degraded output. | R | https://huggingface.co/google/embeddinggemma-2 ; https://gemma.ai/models/embeddinggemma/model-card-v2/ |
| Other runtimes | vLLM has an `EmbeddingGemma2Model` class; Ollama lists `embeddinggemma-2` | S (vLLM); R (Ollama, from dev guide) | https://docs.vllm.ai/en/latest/api/vllm/model_executor/models/embedding_gemma2/ (snippet only) ; dev guide |

Note that ST's `truncate_dim` slices the already-normalized output and does not re-normalize (transformers docs). Re-normalize after slicing.

---

## 7. What matters for a static token-embedding teacher

Facts are [R] unless marked. Implications are [I].

1. **Teacher lineage.** EG2 was trained by distilling from Gemini Embedding 2. Gemini's native dimension is 3072. Its embeddings are truncated to the student's size and unit-normalized before matching. The text pre-finetuning stage (about 300B tokens) is mostly distillation. [R] https://arxiv.org/html/2610.37364v2 sections 1, 2.3, 2.4 and Table 11. [I] Using EG2 as teacher gives targets that already approximate Gemini Embedding 2.

2. **Input table.** The text model's input embedding is a 262,144 by 512 table (vocab_size times hidden_size). [I] That is about 134.2M parameters, roughly half of the 271M text path and 18% of the 744M file. EG1's equivalent is 262,144 by 768, about 201.3M [I]. So a static student built on EG2 has a 512-d input stream and a 768-d output.

3. **Scale on entry.** The text embedding's forward multiplies the looked-up vector by `embed_scale` = hidden_size**0.5 = sqrt(512) ≈ 22.63 when the input is `input_ids`. Vectors passed as `inputs_embeds` are not scaled. [R] modeling code (main branch). [I] A stored row must be multiplied by sqrt(512) to match what the layers see for that token.

4. **No token-indexed PLE table.** The per-layer signal is a linear projection of `inputs_embeds`, scaled by hidden_size**-0.5, then RMSNorm. The model has no token lookup for PLE. [R] modeling code; transformers docs; paper section 2.1. [I] A token's contribution to the per-layer signals is fully set by its input row.

5. **Context dependence.** Attention is bidirectional. Each token's final state depends on every other token in the sequence. [R] modeling code, paper section 2.4. [I] A single-token teacher pass is a context-free input. The card and paper do not state that single-token inputs appear in training.

6. **Pooled output is linear before normalization.** Projection is applied per token, after the final RMSNorm. Mean pooling is applied after projection and is linear, so the pre-normalization pooled vector equals the projection applied to the mean of the normalized 512-d token states. [R] modeling code and 1_Pooling config. [I] The arithmetic follows from linearity. The final RMSNorm is per token, so it is applied before the mean.

7. **Prompt choice changes every output.** Prompts are optional, but they are part of the mean. A teacher target for a token would therefore depend on whether a prompt was prepended. [R] docs and 1_Pooling config. [I] The choice should be fixed and documented.

8. **Vocabulary entries to filter.** The 262,144-entry vocabulary includes multimodal placeholder ids (default config values listed in section 2). [R] transformers docs. [I] A text-only static table should drop or ignore these.

9. **Dimension and truncation cost.** English MTEB v2 mean-task for EG2 falls from 68.46 at 768 to 67.78 at 256 and 65.68 at 128. [R] card truncation table. The drops of 0.68 and 2.78 are [I]. Truncated vectors need re-normalization. [R] transformers docs.

10. **Precision.** Run the teacher in bf16 or fp32. Never fp16. [R] card and gemma.ai page.

11. **Model cost.** Text-only load is 271M parameters, which is the path that matters for a text static table. [R] transformers docs.

---

## 8. Conflicts and unresolved items

**Conflicts (reported, not resolved unless stated):**

- **English retrieval, EG2 versus EG1 per task.** EG2 Table 16 (EG2 paper appendix) and EG1 Table 11 (EG1 paper appendix) give large per-task differences: FiQA2018 47.74 to 32.47, Touche2020Retrieval.v3 58.90 to 44.70, ArguAna 71.54 to 59.95, HotpotQAHardNegatives 71.48 to 78.25. The EG2 paper's text describes its English score as "slightly below" EG1's. The mean-task gap is -1.21 and does not show the per-task retrieval drop. The mean retrieval drop is -4.03 [I]. Both papers use the same task names and version suffixes. I could not check the raw PDF text (the arXiv PDF fetch returned binary) and found no independent per-task leaderboard. Treat the per-task EG2 retrieval numbers as unverified until checked against the PDF or MTEB leaderboard.
- **Sliding window.** Config 512 versus card "1,024 tokens". Resolved in transformers docs as radius versus full width [R]. The reconciliation is [I].
- **Parameter counts.** Card: 270M / 440M / 570M / 740M. Paper: 271M / 439M / 577M / 744M. Vision 170M (card) versus 167M (paper). Audio 300M (card) versus 305M (paper). The stored count is 744,371,512 [R]. Likely rounding or counting differences. Not resolved.
- **EG1 size.** 300M (HF) versus 308M (paper). Reconciled in section 1 by the Dense heads [I].
- **Gemma 3 vocabulary.** Gemma 3 report text says "262k entries"; its Table 1 caption says "256k" (per extraction) [R, https://arxiv.org/html/2503.19786v1].
- **MTEB code version.** Card says "code v1"; paper says "MTEB(Code)" with no version. Not resolved.
- **Architecture wording.** "Gemma 4 decoder" (dev guide) versus "bidirectional text encoder" (docs, paper). Code confirms bidirectional. Not a factual conflict.

**Gaps:**

- BEIR for either model.
- Any EG2 versus bge-base-en-v1.5 score. Only the EG1 paper compares to bge-base-en-v1.5.
- Tokenizer algorithm (BPE or Unigram) and casing. tokenizer.json is 32,170,510 bytes, over WebFetch's 10 MB limit.
- Minimum transformers version (inferred 5.19.0; not checked against 5.18.x patch releases).
- ST max_seq_length for EG2 (not set in the ST config).
- EG1 raw config files (401).
- EG2 config's `per_layer_config` (head_dim 512 and 1 KV head on global layers) comes from one extraction and was not cross-checked.

---

## 9. What I searched for and did not find

Searches run (WebSearch):
1. "google embeddinggemma-2 embedding model"
2. "EmbeddingGemma 2 Google blog multimodal embedding 740M 768 dimensions"
3. "Gemma 4 tokenizer vocabulary size 262144 SentencePiece"
4. "sentence-transformers v6.1.0 release notes EmbeddingGemma 2 multimodal"
5. "transformers embedding_gemma2 EmbeddingGemma2Model release version support"
6. "transformers release notes EmbeddingGemma2 new model addition 5.x"
7. "embeddinggemma-2 MTEB English v2 FiQA2018 ArguAna retrieval score"

Found: the card, paper (v1 and v2 HTML), dev guide, launch blog, transformers docs and code, transformers v5.19.0 release, ST config files, HF API metadata, license page.

Not found:
- BEIR numbers for EG2 or EG1.
- bge-base-en-v1.5 numbers for EG2 on any benchmark.
- Tokenizer algorithm and casing for EG2.
- A primary-source minimum transformers version (only the v5.19.0 release listing).
- An independent per-task MTEB English v2 table for EG2 (one snippet, source unidentified).
- A sentence-transformers release note mentioning EG2.
- Raw EG1 config, modules and sentence_bert files (401).
- Any EG2 statement about single-token inputs.

---

## 10. Source list (URLs opened or cited, with dates when shown)

- https://huggingface.co/google/embeddinggemma-2 (HF model card; no date on page; lastModified 2026-10-28 per API)
- https://huggingface.co/api/models/google/embeddinggemma-2?blobs=true (HF API: gated false, sizes, params, tags; createdAt 2026-09-14)
- https://huggingface.co/google/embeddinggemma-300m (HF card for EG1; no date on page)
- https://huggingface.co/api/models/google/embeddinggemma-300m?blobs=true (HF API for EG1: gated manual, sizes; lastModified 2025-09-25)
- https://huggingface.co/google/embeddinggemma-2/raw/main/config.json
- https://huggingface.co/google/embeddinggemma-2/raw/main/tokenizer_config.json
- https://huggingface.co/google/embeddinggemma-2/raw/main/config_sentence_transformers.json
- https://huggingface.co/google/embeddinggemma-2/raw/main/sentence_bert_config.json
- https://huggingface.co/google/embeddinggemma-2/raw/main/modules.json
- https://huggingface.co/google/embeddinggemma-2/raw/main/1_Pooling/config.json
- https://huggingface.co/google/embeddinggemma-300m/raw/main/config.json (401)
- https://huggingface.co/docs/transformers/model_doc/embedding_gemma2 (transformers docs; cite v5.27.0 source)
- https://raw.githubusercontent.com/huggingface/transformers/main/src/transformers/models/embedding_gemma2/modeling_embedding_gemma2.py
- https://github.com/huggingface/transformers/releases/tag/v5.19.0 (release "06 Oct", year not shown, footer © 2026)
- https://github.com/huggingface/transformers/releases/tag/v5.18.0 ("30 Sep", year not shown)
- https://github.com/huggingface/sentence-transformers/releases/tag/v6.1.0 ("18 Sep", year not shown)
- https://gemma.ai/models/embeddinggemma/model-card-v2/ (Google's EG2 model card, redirected from https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2)
- https://gemma.ai/resources/apache-2/ (license page, redirected from https://ai.google.dev/gemma/docs/gemma_4_license)
- https://blog.google/innovation-and-ai/technology/developers-tools/embeddinggemma-2 (launch blog; "Oct 06, 2026")
- https://developers.googleblog.com/en/embeddinggemma-2-the-developer-guide/ (dev guide; "Oct. 6, 2026")
- https://arxiv.org/abs/2610.37364 (EG2 paper; v1 27 Oct 2026, v2 9 Nov 2026)
- https://arxiv.org/html/2610.37364v2 (EG2 paper HTML; read in two parts)
- https://arxiv.org/pdf/2610.37364 (PDF metadata only; body returned binary)
- https://arxiv.org/abs/2509.20354 (EG1 paper; v1 24 Sep 2025, v3 1 Nov 2025)
- https://arxiv.org/html/2509.20354v3 (EG1 paper HTML)
- https://arxiv.org/abs/2503.19786 and https://arxiv.org/html/2503.19786v1 (Gemma 3 report; 25 Mar 2025)
- https://keras.io/keras_hub/api/models/gemma4/gemma4_tokenizer
- https://facebookresearch.github.io/fairseq2/nightly/reference/fairseq2.models.gemma4.html ([S] snippet only)
- https://docs.vllm.ai/en/latest/api/vllm/model_executor/models/embedding_gemma2/ ([S] snippet only)
- Search-snippet leaderboard row for EG2 (English v2 retrieval 51.7): source not identified ([S])
