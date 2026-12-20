# tool-output-skimmer — plan

## Question

Can a 17M-parameter encoder (Ettin-17m, the base of browser-decider and dEttin) score which lines of a
coding agent's tool output the agent needs, well enough to hide the rest? The trigger is Stencil's Spotlight
("Whiskers 1.0", stencil.so/blog/spotlight, 2026-12-19): N lines × M questions in, one relevance score per line
out, read from the attention heads of a ~40-layer decoder with no post-training. They report line-ranking ROC
AUC 0.721 (12 layers, 11 ms) to 0.765 (36 layers, 80 ms) on 192 bash outputs judged by a strong model, against
BM25 0.639, head+tail 0.593 and per-line Qwen3 embeddings 0.624, and −47% tool-output tokens at an unchanged
solve rate over 2,268 SWE-bench / Terminal-Bench tasks. Oskar, 2026-12-19: "we HAVE TO build a version of this
type of model on top of ettin17m -- or maybe sparseup?"

## Prior art (4 searches, 2026-12-19)

- **Spotlight's mechanism is Sentinel** (arXiv 2505.23277): logistic regression over the attention of a 0.5B
  proxy decoder, no fine-tuning of the proxy. Spotlight applies it to tool-output lines.
- **SWE-Pruner** (arXiv 2601.16746): the trained route. Qwen3-Reranker-0.6B, token CRF head, line = mean of
  token scores, agent writes a goal hint; trained on 61K synthetic code-snippet queries labelled by
  Qwen3-Coder-30B. −23% to −38% tokens on SWE-bench Verified at −0.4 to −0.6 points of resolve rate.
- **SWE-Pruner Pro** (arXiv 2607.18213): a head on the agent's own hidden states (open models only), 22,609
  real-trajectory outputs labelled per line by Claude Sonnet 4.6. Linear probe line AUC 0.83.
- **Provence** (Naver, ICLR 2025): DeBERTa cross-encoder with a per-token pruning head for RAG sentences.

Components exist; I did not find a line skimmer under 100M parameters for agent tool output, nor one that runs
in a browser or on CPU in single-digit milliseconds.

## Why Ettin-17m and not SparseUp as the base

SparseUp v2 is a 150M bi-encoder: a line's vector cannot depend on the query. That is the shape of Spotlight's
per-line embedding baseline (0.624). Its doc side is contextual, though (pool the token expansions of one forward
pass over the whole output per line), so it enters as a zero-shot arm. Ettin-17m reads query and lines in one
pass (cross-encoder), costs 6–27 ms on 4 CPUs (128–512 tokens, int8, measured in encoder-platform-survey), has a
packed 10 MB browser build and a WGSL engine, and fine-tunes on CPU at ~1.5 s per batch of 8×1024 tokens.

A 17M encoder will not read relevance zero-shot the way a 40-layer decoder's heads do (browser-decider: no
transfer outside its training workflows), so the bet is SWE-Pruner's route at 1/35th the size: train on
judge-labelled lines from real trajectories.

## Data

- **Source:** nebius/SWE-rebench-openhands-trajectories (CC-BY-4.0): 67,074 OpenHands runs by
  Qwen3-Coder-480B over 1,823 repos. One sample per `execute_bash` or editor `view` output of 20–400 lines.
  Query = the preceding think note + the agent's text + the command (what the agent knew when it ran the
  command). One parquet row group (4,096 runs) gives ~110K outputs; 300 runs gave 8,029.
- **Split by repository** (sha1 of repo name: 15% test, 10% val, 75% train).
- **Labels, three kinds:**
  - *silver* (free): a line the agent used in its next 4 turns (verbatim copy, or a token rare in the output that
    reappears and was not in the query). Pilot: F1 0.48 against Sonnet on 7 outputs. Training arm only.
  - *train*: Haiku 5.5 judge, binary "needed" per line, critique before verdict, sees intent + numbered output +
    the next turns (hindsight). Pilot: $0.0014 per output, F1 0.75 against Sonnet on 7 outputs.
  - *gold* (test only): Sonnet 5.5 and Opus 5.5 labels on ~400 held-out-repo outputs; metrics on lines where
    they agree, and separately on all lines with each judge as reference.
- **Out of domain:** ~200 Bash outputs from this account's own Claude Code transcripts, gold-labelled the same
  way. Private: results only, no text in git.

## Arms

1. random, head+tail, BM25 (query vs each line, IDF within the output).
2. SparseUp v2 zero-shot: one pass over the output, token expansions max-pooled per line, dot with the query
   vector.
3. Ettin-17m zero-shot attention probe (Sentinel on Ettin): per head, attention mass from query tokens to each
   line; logistic regression over the 28 head features fit on train.
4. Ettin-17m fine-tuned, silver labels.
5. Ettin-17m fine-tuned, Haiku labels (the product candidate). Label curve at 2K / 8K / 20K outputs.
6. Ettin-32m fine-tuned, Haiku labels.

## Metrics

Macro ROC AUC over outputs (Spotlight's number; blank lines excluded), pooled AUC, recall of needed lines when
keeping the top 30% / 50%, paired bootstrap CIs over outputs. CPU latency per output (int8 ONNX, 4 vCPU) at
512 / 1024 / 2048 tokens.

## Predictions (before any gold label exists)

| # | Prediction | P |
|---|---|---|
| P1 | Arm 5 (17m, Haiku labels, 20K) reaches macro AUC ≥ 0.75 on gold agreement lines | 0.60 |
| P2 | BM25 lands in 0.60–0.68 | 0.65 |
| P3 | head+tail ≤ 0.62 | 0.70 |
| P4 | Attention probe (arm 3) < 0.65 | 0.70 |
| P5 | SparseUp zero-shot within ±0.03 of BM25 | 0.55 |
| P6 | Haiku labels beat silver labels by ≥ 0.03 AUC | 0.70 |
| P7 | Ettin-32m beats 17m by 0.01–0.03 | 0.55 |
| P8 | 17m int8 scores a 1,024-token window in ≤ 70 ms on 4 vCPU | 0.70 |
| P9 | AUC on our Claude Code transcripts is ≥ 0.05 below in-domain | 0.60 |

## Cost

Labels, from the pilot's measured per-output cost: Haiku on 20K outputs ≈ $28; Sonnet on 400 test outputs
≈ $5 (measured $0.012 each); Opus on the same 400 ≈ $8 (unmeasured, estimate); OOD gold 200 × both ≈ $6.
Total ≈ $47 list, capped at $55. Needs Oskar's go-ahead (over $5). Training: Kaggle T4 or Colab, free tier.

## Pilot so far (2026-12-19)

- Extraction: 300 trajectories → 8,029 outputs, median 37 lines, 58% bash / 42% editor views.
- Baselines on silver labels (circular for BM25, because silver excludes query tokens): random 0.499,
  head+tail 0.525, BM25 0.567 macro AUC.
- CPU smoke test: Ettin-17m, 60 steps × 8 windows on silver labels, test macro AUC 0.750 against silver. This
  checks the pipeline, not the model: silver is not the evaluation.

## Outcome (2026-12-20)

Run to completion; see [RESULTS.md](RESULTS.md). Differences from this plan: the labels came from Gemini 4 Helium and Gemini 3.5 Flash-Lite, not Haiku, Sonnet and Opus (headless Claude refused the judging calls); the out-of-domain set is public CC-Bench Claude Code sessions, not this account's transcripts; the SparseUp arm scored lines from one pass over the output.
