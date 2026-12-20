# tool-output-skimmer: a line-relevance model for agent tool output, on Ettin-17m

A coding agent runs commands and reads files, and each result (a tool output: test logs, grep hits, file views)
goes into its context. Stencil's Spotlight (stencil.so/blog/spotlight, 2026-12-19) scores every line of such an
output for relevance to what the agent is doing, so the irrelevant lines can be hidden; Stencil reports 47% fewer
tool-output tokens at an unchanged solve rate. This experiment builds a line scorer on a 17M-parameter encoder.

Terms used below. *Needed line*: a line a judge model marked as one the agent needed, given the agent's next turns.
*Macro ROC AUC*: for each output, the chance that a needed line outscores an unneeded one (0.5 is chance), averaged
over outputs. *BM25*: keyword matching of the agent's message against each line. *SparseUp*: a 150M-parameter
retrieval encoder, used as-is. *Shipped model*: the 17M model scoring 512-token windows, the one uploaded to R2.
*Fold*: half of the 150 Claude Code outputs, split by task. *Arm*: one trained or baseline scorer.

## Answer

Can Ettin-17m, a 17-million-parameter encoder, rank which lines of a coding agent's tool output the agent needs? Yes on output like its training data. On the one other setting tested, no, until it gets a few labels from there.

One pass reads the agent's last message and command, then the output's lines. Gemini 4 Helium marked each line needed or not on 1,099 outputs from public OpenHands runs. The shipped model (512-token windows) scores macro ROC AUC 0.809 <!-- @evidence[[results/eval_round3.json#arms.hall_17m_w512.main.macro_auc]] --> on 400 outputs from held-out repositories; 0.5 is chance; BM25, keyword matching, scores 0.509. Keeping the top half of the lines keeps 0.82 of the needed ones; random keeps 0.52. The int8 model is 19 MB and takes 42 ms per 512 tokens on 4 CPUs.

On 150 Claude Code outputs by other models it falls to 0.554 <!-- @evidence[[results/eval_ood_final.json#arms.hall17_w512.main.macro_auc]] -->, below SparseUp, a 150M retrieval encoder used as-is, at 0.688. About 75 labelled outputs from that setting lift it to 0.772 <!-- @evidence[[results/ood_adaptation.json#arms.adapt_17m.macro_auc]] -->; they reach 0.751 alone. Helium labels beat flash-lite labels by 0.052 on the same 700 outputs, scored on Helium's own labels.

Agent solve rate with lines hidden: one small pilot (`tool-output-skimmer-agent-pilot`). Helium both trains and scores the model; Sonnet cross-checked 76 outputs.

## Findings

1. **In-domain, the trained 17M model is far ahead of every model-free or zero-shot arm.** Macro AUC on the Helium-labelled test set: BM25 0.509 <!-- @evidence[[results/eval_round3.json#arms.bm25.main.macro_auc]] -->, SparseUp v2 zero-shot 0.542 <!-- @evidence[[results/eval_round1.json#arms.sparseup.main.macro_auc]] -->, a logistic-regression probe over stock Ettin attention 0.565 <!-- @evidence[[results/eval_round1.json#arms.attn_probe.main.macro_auc]] -->, trained skimmer 0.815 <!-- @evidence[[results/eval_round3.json#arms.hall_17m_s0.main.macro_auc]] --> (round 3). (Rounds 2 and 3, `results/eval_round3.json`)
2. **Labels from Helium help more than more labels from flash-lite, as scored against Helium's own test labels.** (So part of the gap is closeness to the test judge.) On the same 700 outputs, Helium labels give 0.809 <!-- @evidence[[results/eval_round2.json#arms.helium700.main.macro_auc]] --> and flash-lite labels 0.757 <!-- @evidence[[results/eval_round2.json#arms.lite700.main.macro_auc]] -->, a gap of 0.052 <!-- @evidence[[results/contrasts_round2.json#/helium700 - lite700/diff]] --> (95% CI 0.037 to 0.066). The two judges agree at F1 0.568 <!-- @evidence[[results/label_agreement.json#lite_vs_helium_test400.f1]] -->. From 300 to 1,500 flash-lite labels the gain is 0.010 <!-- @evidence[[results/contrasts_round2.json#/lite1500_s0 - lite300/diff]] --> (CI -0.003 to 0.024). (Rounds 2 and 3, `results/contrasts_round2.json`; flash-lite was never checked against Sonnet)
3. **Hindsight labels do not substitute for a judge.** Lines the agent reused in its next four turns, as labels, give 0.607 <!-- @evidence[[results/eval_round1.json#arms.silver1500.main.macro_auc]] --> on 1,500 outputs and 0.626 <!-- @evidence[[results/eval_round1.json#arms.silver20k.main.macro_auc]] --> on 20,000, against 0.771, the mean of three seeds, for flash-lite labels on the 1,500 (seeds 0.767 <!-- @evidence[[results/eval_round1.json#arms.lite1500_s0.main.macro_auc]] -->, 0.765 <!-- @evidence[[results/eval_round1.json#arms.lite1500_s1.main.macro_auc]] -->, 0.780 <!-- @evidence[[results/eval_round1.json#arms.lite1500_s2.main.macro_auc]] -->). (Round 2, `results/eval_round1.json`)
4. **Ettin-32m adds about 0.015** <!-- @evidence[[results/contrasts_round3.json#/hall_32m_s0 - hall_17m_s0/diff]] --> (CI 0.003 to 0.027) over 17m on the same labels: 0.830 <!-- @evidence[[results/eval_round3.json#arms.hall_32m_s0.main.macro_auc]] --> against 0.815; a second 32m seed gives 0.848 <!-- @evidence[[results/eval_round3.json#arms.hall_32m_s1.main.macro_auc]] -->, so the size effect is somewhere in 0.01 to 0.035. (Round 3, `results/contrasts_round3.json`)
5. **Out of domain the trained model loses its lead.** On 150 Claude Code outputs from five other models, 17m scores 0.554 <!-- @evidence[[results/eval_ood_final.json#arms.hall17_w512.main.macro_auc]] -->, BM25 0.592 <!-- @evidence[[results/eval_ood_final.json#arms.bm25.main.macro_auc]] -->, SparseUp zero-shot 0.688 <!-- @evidence[[results/eval_ood_final.json#arms.sparseup.main.macro_auc]] -->. It does best on shell-command output (0.793 on 28 outputs, for an earlier 17m trained on Helium plus flash-lite labels). It fails on file-edit confirmations, where the judge marks only the first line and the model scores that line lowest. (Round 4, `results/eval_ood_final.json`)
6. **A small labelled sample from the target setting repairs most of it.** Training on the OpenHands labels plus about 75 task-disjoint Claude Code outputs gives 0.772 <!-- @evidence[[results/ood_adaptation.json#arms.adapt_17m.macro_auc]] --> on the half of the outputs (a fold) it was not trained on, averaged over both folds, 0.222 <!-- @evidence[[results/ood_adaptation.json#/contrasts/adapt_17m - base_17m/diff]] --> above the unadapted 1,024-token model (0.550; the 0.554 above is the 512-token model) and 0.084 <!-- @evidence[[results/ood_adaptation.json#/contrasts/adapt_17m - sparseup/diff]] --> above SparseUp. Most of the lift comes from the target-setting labels: those 75 outputs alone reach 0.751 <!-- @evidence[[results/ood_adaptation.json#arms.cc_only_17m.macro_auc]] -->, and the OpenHands data adds only 0.022 <!-- @evidence[[results/ood_adaptation.json#/contrasts/adapt_17m - cc_only_17m/diff]] --> (CI -0.006 to 0.048). It is one other setting, 150 outputs. (Round 4, `results/ood_adaptation.json`)
7. **Windows of 512 tokens cost nothing measurable and make latency linear.** Training and scoring in 512-token windows: 0.809 <!-- @evidence[[results/eval_round3.json#arms.hall_17m_w512.main.macro_auc]] -->, a change of -0.006 from the 1,024-token model <!-- @evidence[[results/contrasts_round3.json#/hall_17m_w512 - hall_17m_s0/diff]] --> (CI -0.016 to 0.005). The int8 model takes 42 <!-- @evidence[[results/latency_final.json#/median_ms/model_int8.onnx|4t|512tok]] --> ms for 512 tokens and 144 <!-- @evidence[[results/latency_final.json#/median_ms/model_int8.onnx|4t|1024tok]] --> ms for 1,024 in one window (the ONNX graph runs sliding-window layers as dense attention), so two 512-token windows are cheaper. (Round 3, `results/latency_final.json`)
8. **int8 loses nothing measurable.** Every weight matrix is int8 except the MLP output projections, which stay fp32. On the first 100 test outputs, for the shipped model (no interval computed), macro AUC is 0.8279 <!-- @evidence[[results/parity_final.json#fp32.macro_auc]] --> in fp32 and 0.8283 <!-- @evidence[[results/parity_final.json#int8.macro_auc]] --> in int8. (Round 3, `results/parity_final.json`)
9. **The compression this buys is modest.** Keeping half the lines keeps 0.82 <!-- @evidence[[results/savings_final.json#/hall_17m_w512/recall/0.5]] --> of the needed ones and random keeps 0.52 <!-- @evidence[[results/savings_final.json#/random/recall/0.5]] -->. Reaching 0.90 of the needed lines takes 0.7 <!-- @evidence[[results/savings_final.json#/hall_17m_w512/f_for_recall_0.9/0]] --> of the lines (0.76 of the characters); random and head+tail (first-and-last lines) need 0.9. This is not a test of Stencil's 47% token cut, which was measured on agent runs. (Round 3, `results/savings_final.json`)
10. **One judge, with a thin cross-check.** The test labels and the training labels both come from Helium, so a model could be learning Helium's habits; the baselines sitting at 0.50 while the model reaches 0.8 does not rule that out. Helium agrees with Sonnet (run through the API, which refused most other calls) at F1 0.729 <!-- @evidence[[results/label_agreement.json#helium_vs_sonnet_76.f1]] --> on 76 outputs, and those 76 are the ones that got past API safeguards, so they are not a random sample. (Round 2, `results/label_agreement.json`)

## Method

**Data.** nebius/SWE-rebench-openhands-trajectories (CC-BY-4.0): the first 4,096 of its 67,074 Qwen3-Coder agent runs over 1,823 repositories, 108,010 tool outputs of 20 to 400 lines (bash output and editor views). Query = the agent's note, message and command before the output; the model sees at most its last 128 tokens. About 3,600 outputs were labelled: 400 test, 599 val (200 for early stopping, 399 as training data), 700 train, and 1,500 train with flash-lite. Splits by repository hash (75/10/15): train, val, test share no repository. Test: 400 outputs, 130 repositories, 375 with both classes. Out-of-domain: zai-org/CC-Bench-trajectories (MIT), real Claude Code sessions by DeepSeek-V3.1-Terminus, GLM-4.5, GLM-4.6, Kimi-K2 and Claude-Sonnet-4; 150 outputs, 30 per model, at most 4 per task, 65 tasks.

**Model.** `run/train.py`: `[CLS] query [SEP] line\n line\n ...` through the encoder (Ettin is a small ModernBERT-style family from jhu-clsp, MIT licence; 17M and 32M here), one linear layer per token, line score = mean token logit, class-balanced binary cross-entropy per line, AdamW 1e-4, 900 steps of 8 windows. Windows hold whole lines and repeat the query: 1,024 tokens for most arms, 512 for the shipped model. Early stopping on 200 val outputs.

**Labels.** One binary verdict per line, "needed", with the critique written before the verdict, from the agent's intent, the numbered output and the agent's next turns. Judges: Gemini 4 Helium (thinking low, $1.50/$7.50 per M input/output tokens) for the 400 test, 599 val and 700 train outputs (the 1,099 training outputs are the 700 plus 399 of the val) and for the 150 Claude Code outputs, including the 75 used to adapt; Gemini 3.5 Flash-Lite ($0.30/$2.50) for the 1,500 flash-lite training outputs plus the 400 test outputs as a cross-check; Sonnet, through the API, on 76 outputs.

**Arms.** Random; head+tail; BM25 of the query against each line; SparseUp v2 (one document pass; a line's vector is the per-dimension max over its tokens' 12 strongest expansions); logistic regression over 28 features (mean attention from query tokens to a line, per layer and head) of stock Ettin; models trained on Helium plus flash-lite labels, and on Helium labels plus 75 Claude Code outputs (the adaptation arms), appear in the findings; hindsight labels; flash-lite labels; Helium labels; sizes 17m and 32m; seeds.

**Metrics.** Macro ROC AUC over test outputs with both classes (blank lines excluded), recall of needed lines when keeping the top 30% or 50%, paired bootstrap over outputs (1,000 resamples). The intervals resample outputs; they ignore clustering by repository or task and seed variance. File names such as `eval_round1.json` follow the Kaggle job that produced them (job 1), not the Log's rounds. `run/evaluate.py`, `run/contrasts.py`, `run/savings.py`.

**Cost.** Gemini $14.73 <!-- @evidence[[results/spend.json#gateway_logs_usd.total_gemini]] --> by the Cloudflare AI Gateway logs (Helium 2,775 calls, flash-lite 3,138); the refused headless-Claude run $8.11 with its pilots ($7.99 for the batch itself). Training: four free Kaggle jobs on two T4s plus CPU.

**Use.** `run/fetch_models.sh` downloads the weights from R2 (`models/tool-output-skimmer/`, public bucket) into `out/models/`. `python3 run/skim.py --onnx out/models/skimmer-17m/model_int8.onnx --query "<what the agent is doing>" --file output.txt --keep 0.35` prints the output with the low-scoring lines replaced by `[... N lines hidden ...]`. It needs `onnxruntime` and `transformers`.

## Log

### Round 0: pilot (2026-12-19)

Asked: Oskar, on Spotlight: "we HAVE TO build a version of this type of model on top of ettin17m, or maybe sparseup?" Read the post (no model, data or loss are published), searched for prior art (Sentinel, SWE-Pruner, SWE-Pruner Pro, Provence), extracted 300 runs (8,029 outputs), tried Haiku and Sonnet as judges on 8 outputs each: Haiku $0.0014 an output, F1 0.75 against Sonnet on 7; hindsight labels F1 0.48. A 60-step CPU run reached 0.750 against the hindsight labels: a pipeline check only.

### Round 1: label batch and the judge refusals

Planned Haiku labels for 21,000 outputs plus Sonnet and Opus gold labels. All three were launched through headless `claude -p`; the API refused most calls (Haiku 736 of 967 attempts, Sonnet 355 of 431, Opus 482 of 482; the error text was "safeguards flagged this message" or "can't help with this", and the cause was not investigated), $7.99 spent, no usable sample. Nothing was reworded around the refusals. Two jobs had been launched from a turn the safety classifier cut off, and Opus ran against Oskar's instruction not to use it. Switched to Gemini on Oskar's instruction.

### Round 2: Gemini labels and the first arms

Helium and flash-lite both served through the Cloudflare gateway; 10-item pilot: Helium 1,978 prompt and 365 output tokens an item, F1 0.69 against Sonnet on 10. Rate limits (429) hit about one call in five and cost nothing; reruns resumed. Test labels: Helium on 400. Results above (findings 1 to 4).

### Round 3: Helium on training items, seeds, 32m, 512 windows

Helium labelled 700 of the 1,500 flash-lite training outputs (the same items) and the 399 spare val outputs joined as training data; the first 200 val outputs stayed for early stopping. Three seeds of 17m, two of 32m, one 512-window run.

### Round 4: out of domain

Helium labelled 150 Claude Code outputs from CC-Bench ($0.97); the models above were scored on them, then retrained with half the 150 (split by task) and tested on the other half, both ways. Findings 5 and 6.

### Predictions scored

Made before round 1 (PLAN.md), scored against the measurements:

| # | Prediction | Result |
|---|---|---|
| P1 | 17m with Haiku labels, 20K outputs, AUC 0.75 or more | Held in a different form: 0.815 with 1,099 Helium outputs; no 20K-label run |
| P2 | BM25 between 0.60 and 0.68 | Missed: 0.509 |
| P3 | head+tail 0.62 or less | Held: 0.500 |
| P4 | attention probe under 0.65 | Held: 0.565 |
| P5 | SparseUp within 0.03 of BM25 | Missed: +0.033, CI 0.012 to 0.055 |
| P6 | judge labels beat hindsight labels by 0.03 | Held, with flash-lite as the judge: +0.16 |
| P7 | 32m beats 17m by 0.01 to 0.03 | Held: +0.015 and +0.022 on two matched pairs |
| P8 | 17m int8 scores 1,024 tokens in 70 ms | Missed: 144 ms in one window; 83 ms as two windows of 512 |
| P9 | out-of-domain AUC at least 0.05 below in-domain | Missed in size: 0.26 below, and below BM25 |

Not run: P9's planned test on this account's own Claude Code transcripts, which would have sent private session text to an outside judge. CC-Bench replaced it.

A z-score fusion of the trained model with SparseUp (not above): in-domain 0.803 at weight 0.3 against 0.824 for the model alone; out of domain 0.701 against 0.688 for SparseUp alone. Not worth shipping.

A log line almost misread: the 0.46 in the first Kaggle log was the 20-step smoke run, not the silver arm (0.626).
