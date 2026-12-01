# olmicro-wgsl results

Can Ai2's Olmicro 275M (released 2026-11-30) be packed and served from a web page on hand-written WGSL (the
GPU shader language of WebGPU), and can it be made useful there? Olmicro is a base model, meaning it
continues text and was not trained to follow instructions. It has 8 Gated DeltaNet layers (linear attention
with a fixed-size state) and 2 ordinary attention layers without positional encoding, hidden size 640, and a
separate 100k-token output head.

## Answer

Yes. The page runs it on WebGPU from 184 MB of 4-bit weights, down from 551 MB in bf16, and the engine
matches a plain-PyTorch reference run on those same weights (logit cosine 1.00000000, 9/9 greedy tokens). On
the Mac (Chrome, Metal) a prefill of up to 192 tokens takes 15–36 ms. The packing costs little: WikiText-2
perplexity goes from 21.20 to 21.58.

Raw continuations looped. At the page's original sampling settings (temperature 0.7, top-k 40, repetition
penalty 1.1), 36% of 1,000-token continuations ended in a repeated block. Raising the penalty to 1.2 brings
that to 4%. The 4-bit packing does not cause the loops: the original bf16 weights loop about as often
(18/150 against 21/150 at 384 tokens).

The page has three modes. "Continue text" is the base model. "Answer questions" wraps the question in a
few-shot preamble (quiz style: 48/53 short factual questions right, but answers are often confidently
wrong). "Chat" runs an instruction-tuned copy, fine-tuned on Kaggle for 225 minutes; it follows
instructions and formats answers, and still gets facts wrong at this size.

What would change this: a larger Olmicro (450M to 2.7B use the same architecture and engine) or a longer
fine-tune.

## Findings

1. **The engine is exact on the shipped weights.** Logit cosine 1.00000000 and 9/9 greedy tokens against
   `run/olmicro.py` on the decoded .bin, for both the base and the chat pack, in headless Chromium on
   SwiftShader (`test/check.mjs`). `run/olmicro.py` itself matches the Hugging Face model at cosine 1.000000
   (worst |diff| 8.6e-6) (`run/ref.py`).
2. **Rotated GPTQ 4-bit ("gq4") for every matrix including lm_head, with an int8 token table, is the
   size/quality point.** 183.6 MB, KL 0.0248 against bf16 (KL measures how far the packed model's next-token
   distribution drifts from the original; 0 is identical), top-1 agreement 0.900, perplexity 21.58 vs 21.20.
   Plain 4-bit rounding on the layers has 2.8x the KL (0.0478 vs 0.0171) at the same size; a 4-bit token table alone
   costs KL 0.0123 (`results/quant.json`).
3. **128-wide Hadamard blocks work as well as 256.** Hidden size 640 is not a multiple of 256; on the
   matrices where both fit, KL 0.0171 (128) vs 0.0168 (256) (`results/quant.json`).
4. **Repetition penalty 1.2 fixes the loops; a loop-direction weight edit does not.** Shipped weights, 150
   prompts, 384 tokens: 21/150 loops at penalty 1.1, 3/150 at 1.2 (McNemar p 4e-5, a paired test on the same prompts); at 1,000 tokens 28/77
   → 3/77. The best weight edit reached 7/77 against 11/77 unedited, not significant (`results/loops.json`).
5. **4-bit packing did not raise the loop rate here.** Page sampling: release 18/150, shipped 21/150; greedy
   111/150 vs 116/150 (`results/loops.json`). This differs from Monad, a different model, where 4-bit tripled loops (`../monad-layer-parallel/`).
6. **Few-shot framing matters; the header wording does not.** Five worked Q/A pairs under any header score
   48/53 on short factual questions against 41/53 for the same pairs as bare `Q:`/`A:`, and zero-shot never
   stops (70% hit the token limit) (`results/qa_prompts_eval.json`). The shipped presets are four
   different answer styles (quiz, explain, steps, define) (`results/qa_styles_check.json`).
7. **Instruction tuning fixed format, not facts or loops.** 433 steps on 22.9M tokens of smol-smoltalk
   (one T4, 225 min). Chat-text perplexity of the packed model 9.52 vs 9.43 fp32; greedy still loops on
   13/50 chat prompts, 0/50 at penalty 1.2 (`results/sft/loops.json`, `results/sft/quant.json`).
8. **Real-GPU speed, chat pack, Mac (Chrome 157, Metal):** prefill 15–36 ms for 9–192 prompt tokens; 39–102
   tokens/s on replies of 7–55 tokens, where per-reply overhead dominates (page log, 2026-12-01).

## Method

- **Reference.** `run/olmicro.py` is the forward pass in plain PyTorch, written from the release's
  `modeling_olmicro.py`, with a prefill/decode state API and the token-by-token gated delta rule the GPU
  uses. `run/ref.py` checks it against the Hugging Face model in fp32.
- **Quantization.** `run/quant.py`: GPTQ (rounds weights one at a time, correcting later ones for the error) in a randomized-Hadamard basis (128-wide blocks) onto 16 Lloyd-Max
  levels with an fp16 scale per 32 weights, calibrated on 48 × 512 tokens (WikiText-2 train for the base
  model, ChatML smol-smoltalk for the chat model). Scored on 4,088 held-out tokens: KL over the reference's
  top 256 tokens, top-1 agreement, perplexity. Single runs, no confidence intervals.
- **Parity.** `run/export.py` writes the engine's buffer file; `run/ref_from_bin.py` decodes it back and
  runs the reference on exactly those weights; `test/check.mjs` compares the engine's logits per step
  (41-token prompt, prefill plus 8 greedy steps).
- **Loops.** `run/loops.py`: 150 prompts (story, fact, how-to, Q&A, code), 384 or 1,000 new tokens. A
  continuation loops when some 8-gram occurs 3 or more times in its last 256 tokens. Wilson 95% intervals,
  exact McNemar for paired settings. Edits were searched on a 77-prompt dev split only.
- **Q&A presets.** `run/qa_eval.py`: 53 short factual questions (substring match) and 10 open questions
  (hand-judged rubric), greedy, on the shipped weights.
- **Fine-tune.** `sft/train_sft.py` on Kaggle (one T4, fp16 autocast, flash-linear-attention kernels):
  smol-smoltalk conversations up to 1,024 tokens, loss on assistant turns, lr 3e-5 cosine, ChatML with the
  tokenizer's existing `<|im_start|>`/`<|im_end|>`.
- **Device timing.** The page logs each generation through `relay.js`; `scripts/gpu_bridge.py logs --page
  olmicro-wgsl` reads them back with the device named.

## Log

### 2026-11-30: pack and serve

Oskar: "Can we pack this and serve on a page with WGSL?" Built the reference (HF parity cosine 1.000000,
9/9), the quantization sweep (shipped: gq4 layers and head plus int8 token table, 183.6 MB), the engine (built on
lfm-wgsl's `lfm3.js`; new kernels for the delta rule, conv and gates) and the text page. First real-device
logs showed 65–71 tokens/s on 1,000-token continuations, which looped. The tokenizer matches Python on 40/40
strings (`test/tok_check.mjs`).

### 2026-11-30: Q&A mode and query-string settings

Added the Q&A toggle and URL parameters (`mode`, `q`, `prompt`, `preamble`, `temp`, `max`, `topk`, `rep`,
`run=1`). The preamble search ranked "quiz" first; the top four tied within noise because three were the
same five examples under different headers, so on 2026-12-01 they were replaced by four distinct styles.

### 2026-11-30 to 12-01: loops

Oskar asked whether the weight edit used on Monad (removing a "loop direction" from the weights) would help.
The loop direction exists (a probe separates looping from non-looping text at AUROC 0.94, layer 4, 2-fold) but Olmicro's post-norms mean an o_proj edit does not remove it, so edits were applied after the
post-norm. None beat repetition penalty 1.2 on dev, and the search stopped there. A container restart cut
the first run; it resumed from saved per-prompt files. Text mode now defaults to penalty 1.2 (the page began at 1.1); Q&A stays at
1.1 (0/25 Q&A prompts looped).

### 2026-12-01: chat model

Fine-tuned on Kaggle (`austegard/olmicro-sft-v1`), packed the same way, uploaded as a second pack
(`olmicro/sft-gq4-v1`), and added Chat mode. Before/after answers are in NOTES.md. Fine-tuning Olmicro as
a decision model was tested zero-shot first and came out near chance; see `../olmicro-decider/`.
