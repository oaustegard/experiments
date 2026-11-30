# wsp-fact-table prior art (looked up 2026-11-30)

A literature search for the `wsp-fact-table` experiment, which tests arXiv 2611.22055 (Ok & Lee,
"Weight-Space Programming Doesn't Need Transformers"). In that paper an LLM writes a table of
plain-text science facts, and a fixed lookup answers four-option ARC (AI2 Reasoning Challenge)
questions from it. "The WSP paper" below means that paper. The search answered three questions:

1. Which published benchmark suits arm 3 of the experiment, where an LLM compiles a fact table
   from a supplied corpus and a retrieval solver or a small model answers from the table?
2. Has anyone compared dense or hybrid retrieval with BM25 as the retrieval solver on ARC?
3. What is known about LLM-written knowledge used as a retrieval corpus?

A fixture for question 1 had to meet five properties: (a) multiple-choice, ideally four options,
or short-answer with an established metric; (b) every answer supported by a corpus that ships
with the benchmark; (c) knowledge that is fictional or otherwise absent from LLM pretraining;
(d) a corpus under about 1 to 2 million tokens, or one that subsamples cleanly; (e) downloadable
with a clear license.

**Chosen: FictionalQA's multiple-choice set**, the only candidate that meets all five and shares
ARC's four-option format, so the same scorer runs on both.

[R] retrieved from the cited page. [I] inferred from the facts named. S-numbers map to the URLs at the end.

## Q1. Fixture, ranked

**1. FictionalQA, MCQ config.** HF `jwkirchenbauer/fictionalqa`, config `gend_mcq_w_grades_03-01-26`. MIT, not gated [R, S1].
- 100 invented events x 15 documents = 1,500 docs; 7,500 questions, one 4-option MCQ each [R, S2]. Docs average 3,545 characters [R, S3], so about 1.3M tokens total, 13K per event [I].
- Closed vs open book (4 blind and 4 informed attempts per question): mean blind 0.429, mean informed 0.926; 3,780 of 7,500 questions have blind <= 0.25 [R, S4]. The attempting model is not named in what I retrieved.
- Caveats: the paper keeps 3,036 unique questions after dedupe and a blind-fail filter [R, S5]. The MCQ split is unfiltered; distractors came from gpt-5-mini [R, S2]. Keeping only questions with a low blind grade and then reporting that grade is circular, so closed-book accuracy has to be measured again [I].
- Fit: same 4-way format as ARC, so the WSP paper's scorer (each option takes the score of its best-matching line) runs unchanged; subsample by event [I].

**2. SynthWorlds, synthetic-mapped (SM) world.** HF `kenqgu/synthworlds` (`qa-sm`, `qa-sm-docs`, `qa-sm-facts`), CC BY 4.0 [R, S6].
- 6,290 docs, over 1.5M tokens, 161K facts, 1.2K multi-hop questions, single-entity answers, token F1 [R, S7, S8]. The paper's intro says 6,920 docs.
- SM F1, closed-book / one-step RAG / IRCoT+RAG: GPT-5-mini 0.2 / 24.4 / 38.1; Gemini-2.0-Flash 0.6 / 17.2 / 38.3 [R, S8]. The real-mapped twin world scores about 20 F1 closed-book [R, S8]: a built-in provenance control for arm 3, with ground-truth fact triples to grade a compiled table [I].
- Fit: short-answer, multi-hop; corpus at the size limit in (d) [I].

**3. RepliQA.** HF `ServiceNow/repliqa`, CC BY 4.0, not gated [R, S9].
- Five splits, each about 3,591 docs and 17,955 questions; about 970 words per doc; 5 questions per doc; about 20% unanswerable; text in `document_extracted` [R, S10, S11]. Metrics: recall, F1, ROUGE-L [R, S11]. About 4.6M tokens per split, so subsample (300 docs is about 390K) [I].
- RepLiQA0 recall, with document vs none: GPT-4o 60.85 vs 8.59; Mistral Large 72.29 vs 26.54; GPT-3.5 Turbo Instruct 58.98 vs 34.67 [R, S11] (different paper tables).
- Public since 2024-25, so newer models may have trained on it [I].

Fourth, PhantomWiki: MIT, universes of 50/500/5,000 docs, about 160 tokens per article, answer-list F1, RAG F1 about 12-18 at 5,000 docs [R, S12, S13]. Templated text and relation-chain questions suit a best-line lookup poorly [I]. No closed-book number found.

Rejected, failed property: TOFU, QA pairs only, no source documents (b) [R, S14]. QuALITY, public Gutenberg and Slate texts, question-only 43.3% with DeBERTa (c) [R, S15, S16]. NovelQA, 89 novels over 200K tokens each (c, d) [R, S17]. FreshQA, no corpus (b) [R, S18]. DRAGOn, Russian real news [search summary, S19]. RIKER, SeedRG, ORDER-BENCH: no data release found [R, S20-S22]. FaithEval counterfactual: 1,000 ARC-Challenge questions, each with its own counterfactual passage; closest to ARC, but no license on the card (e) [R, S23].

## Q2. Dense or hybrid IR solver on ARC
- Did not find a corpus-based IR solver with a dense or hybrid retriever on ARC in 7 searches.
- Original IR solver: query is question plus one option; score is the top retrieved sentence sharing a non-stopword with the question and with the option. ARC Corpus (about 14M sentences) test: Challenge 20.26, Easy 62.55, guess 25.02 [R, S24].
- Nearest related work, which uses no corpus: RAR-b scores each option against the question with embedding models. ARC-C accuracy (random 25.00): Contriever 21.59, BGE-large 26.19, E5-Mistral 48.38, OpenAI-3-large 47.70 [R, S25]. No BM25 row in the part I read.

## Q3. LLM-written knowledge as a corpus
- Generated knowledge prompting (Liu 2022): T5-11b zero-shot QASC 44.89 to 55.00 with generated statements; on NumerSense generated beat retrieved knowledge by 7.37-8.83 points [R, S26].
- Generate rather than retrieve (Yu 2023): EM TriviaQA 71.6 (+4.0) and WebQ 54.4 (+3.9) over DPR-FiD, no retrieval [R, S27].
- Dense X (Chen 2023): proposition vs passage index over Wikipedia, average Recall@20 +10.1 unsupervised, +2.7 supervised [R, S28].
- 2026, LoCoMo memory benchmark: raw chunks matched or beat Mem0-style fact extraction; accuracy varied 3-8 points across write strategies and about 20 across retrieval methods [R, S29]. A second 2026 paper: verbatim 43.9 vs extracted 28.0 (LoCoMo), 67.4 vs 45.4 (LongMemEval-S) [R, S30].
- 2026, atomic claims vs chunks on 499 MediaSum questions (position paper): 85.2% from about 2.2K reader tokens vs 72.5% from 16.3K for the best chunk setup; against a contextualized-chunk stack (88.0%) the difference was not significant, p=0.202 [R, S31].
- Did not find in 5 searches a same-corpus fact-table vs chunk comparison with the same answering model on multiple-choice science questions.

## Searched, not found
Paper-reported FictionalQA MCQ blind accuracy; PhantomWiki closed-book baseline; modern-LLM closed-book on QuALITY and FaithEval; SynthWorlds question schema.

## URLs
S1 https://huggingface.co/api/datasets/jwkirchenbauer/fictionalqa
S2 https://huggingface.co/datasets/jwkirchenbauer/fictionalqa/raw/main/README.md
S3 https://datasets-server.huggingface.co/statistics?dataset=jwkirchenbauer/fictionalqa&config=fictions&split=train
S4 https://datasets-server.huggingface.co/statistics?dataset=jwkirchenbauer/fictionalqa&config=gend_mcq_w_grades_03-01-26&split=train
S5 https://arxiv.org/html/2506.05639v2
S6 https://huggingface.co/api/datasets/kenqgu/synthworlds
S7 https://github.com/behavioral-data/synthworlds
S8 https://arxiv.org/html/2510.24427v2
S9 https://huggingface.co/api/datasets/ServiceNow/repliqa
S10 https://huggingface.co/datasets/ServiceNow/repliqa
S11 https://arxiv.org/html/2406.11811v2
S12 https://arxiv.org/html/2502.20377v2
S13 https://huggingface.co/api/datasets/kilian-group/phantom-wiki-v1
S14 https://huggingface.co/api/datasets/locuslab/TOFU
S15 https://ar5iv.labs.arxiv.org/html/2112.08608
S16 https://github.com/nyu-mll/quality
S17 https://arxiv.org/html/2403.12766v3
S18 https://github.com/freshllms/freshqa
S19 https://arxiv.org/abs/2507.05713
S20 https://arxiv.org/html/2601.08847v2
S21 https://arxiv.org/html/2605.08838
S22 https://arxiv.org/abs/2609.22285
S23 https://huggingface.co/api/datasets/Salesforce/FaithEval-counterfactual-v1.0
S24 https://ar5iv.labs.arxiv.org/html/1803.05457
S25 https://arxiv.org/html/2404.06347
S26 https://arxiv.org/html/2110.08387
S27 https://arxiv.org/abs/2209.10063
S28 https://arxiv.org/html/2312.06648v3
S29 https://arxiv.org/abs/2603.02473
S30 https://arxiv.org/abs/2601.00821
S31 https://arxiv.org/html/2608.20845v1
