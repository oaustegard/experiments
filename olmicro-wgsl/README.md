# olmicro-wgsl

Ai2's [Olmicro 275M Base](https://huggingface.co/allenai/olmicro-275m-base) (released 2026-11-30, Apache-2.0)
running in a web page on a hand-written WebGPU engine. The page streams 184 MB of 4-bit weights from R2
straight into GPU buffers. It has three modes: "Continue text" (the base model), "Answer questions" (the base
model behind a few-shot preamble) and "Chat" (an instruction-tuned copy, a second 184 MB pack). Every
setting is a URL parameter: `mode=text|qa|chat`, `q=`, `prompt=`, `preamble=`, `temp=`, `max=`, `topk=`,
`rep=`, and `run=1` to generate as soon as the model loads.

The answer and findings are in [RESULTS.md](RESULTS.md).

Page: [austegard.com/experiments/olmicro-wgsl/web/](https://austegard.com/experiments/olmicro-wgsl/web/)

Oskar, 2026-11-30: "Can we pack this and serve on a page with WGSL? https://huggingface.co/allenai/olmicro-275m-base"

## The model

Ten layers at hidden size 640. Eight are Gated DeltaNet linear-attention layers and two (layers 4 and 9) are
full attention without positional encoding. Both kinds use pre- and post-norms on each sub-block, and the MLP is
SwiGLU at 5,120. The token table and lm_head are separate 100,352 x 640 matrices, together 47% of the weights.

A DeltaNet layer keeps a fixed state per head instead of a growing cache: a 128 x 256 matrix S, updated per
token by decaying S, predicting v from k, and writing the error back as a rank-1 update. Only the two attention
layers keep K and V per position, so context costs 8 KiB per token at 16 bits (16 KiB here, cached in f32).

## Prior art

A Haiku research agent ran four searches on 2026-11-30 and found no browser, ONNX or GGUF build of
Olmicro. Gated DeltaNet has run on WebGPU before: borkiss/qwen35-2b-webgpu is a hand-written WGSL engine for
Qwen3.5 2B. webml-community/Olmo-Hybrid-WebGPU runs Ai2's Olmo 3 7B Hybrid through Transformers.js v4; whether
its DeltaNet layers run on the GPU was not confirmed. WebLLM's Qwen3.5 request (mlc-ai/web-llm#778) waited on
TVM compile fixes. This engine reuses this repo's WGSL kernels and its rotated-GPTQ format, and streams weights
straight into GPU buffers so a phone tab never holds a second copy.

## Pieces

| file | what |
|---|---|
| `run/olmicro.py` | the forward pass in plain PyTorch, written from the release's `modeling_olmicro.py`, with a prefill/decode state API and the token-by-token delta rule the GPU uses |
| `run/ref.py` | checks `olmicro.py` against the Hugging Face model; writes `test/fixture.json` and `test/logits.f32` |
| `run/quant.py` | the quantization sweep and the packed export of the chosen variant |
| `run/export.py` | packs weights into the engine's buffer file `out/*.bin` and writes `web/manifest.json` |
| `run/ref_from_bin.py` | decodes the .bin back to weights and runs `olmicro.py` on them, so parity is judged on the shipped weights |
| `run/upload.py` | splits the .bin into 32 MB parts on R2 (`austegard-media`, `olmicro/gq4-v1/`) and records them in the manifest |
| `web/olmicro.js` | the engine: `OlmicroEngine.create(device, manifest, source)`, `reset()`, `forward(ids)` returning the last token's logits |
| `web/tokenizer.js` | the tokenizer through `@huggingface/tokenizers` 0.2.0 |
| `web/index.html`, `web/app.js` | the page: three modes, sampling settings, streamed output, load and speed figures |
| `web/qa_prompts.json` | the Q&A presets (quiz, explain, steps, define) |
| `web/manifest-sft.json` | the chat pack (`olmicro/sft-gq4-v1/` on R2) |
| `run/qa_eval.py` | scores few-shot preambles on short questions |
| `run/loops.py`, `run/loop_edit.py`, `run/sft_loops.py` | loop rates per weight format and sampling setting, and the loop-direction edit search |
| `sft/train_sft.py` | the instruction fine-tune (Kaggle T4); `sft/README.md` has the ChatML template |
| `test/check.mjs`, `test/page.mjs`, `test/tok_check.mjs` | engine parity, page smoke test and tokenizer parity in headless Chromium |

`NOTES.md` has the exact math per sub-block, the kernel list, buffer sizes and the full sweep.

## Results

**Reference.** `olmicro.py` matches the Hugging Face model in fp32 at logits cosine 1.000000 (worst |diff|
8.6e-6) over a 41-token prefill and 8 greedy steps, with 9/9 greedy tokens identical. Its token-by-token prefill
matches Hugging Face's chunked delta-rule kernel within 2.6e-5 on a 177-token passage.

**Weights.** The release is bf16, 551 MB. The sweep scored each format against it on 4,088 tokens of WikiText-2
test: KL over the release's top 256 tokens, top-1 agreement and perplexity.

| format | MB | KL | top-1 | ppl |
|---|---|---|---|---|
| release bf16 | 551.0 | 0 | 1 | 21.20 |
| int8 per row, layer matrices only | 404.5 | 0.0008 | 0.979 | 21.22 |
| **gq4 layers and lm_head, int8 token table (shipped)** | **183.6** | **0.0248** | **0.900** | **21.58** |
| gq4 layers, int8 lm_head and token table | 211.9 | 0.0180 | 0.921 | 21.44 |
| gq4 layers and lm_head, gq4 token table | 155.3 | 0.0307 | 0.889 | 21.88 |
| gq3 (3-bit) layers, gq4 lm_head, int8 token table | 165.3 | 0.0879 | 0.837 | 22.94 |

"gq4" in the table is the rotated GPTQ format from [`lfm-wgsl`](../lfm-wgsl/README.md): weights rotated by a randomized
Walsh-Hadamard transform, quantized by GPTQ onto 16 Lloyd-Max levels, one fp16 scale per 32 weights. Hidden size
640 is not a multiple of 256, so the rotation works in 128-wide blocks; on the matrices where both fit, 128 and
256 scored the same (KL 0.0171 vs 0.0168). On the layer matrices gq4 has a third of the KL of plain 4-bit
rounding (0.0171 vs 0.0478) at the same size. The token table is only gathered, so it stays at int8: 4-bit
rounding there alone costs KL 0.0123. These are single runs on one 4,088-token set, with no confidence intervals.

**Engine parity.** `test/check.mjs` runs the engine in headless Chromium on SwiftShader against `olmicro.py` on the
same decoded weights: cosine 1.00000000 at all 9 steps, worst |diff| 1.3e-5, greedy 9/9, and a second prefill
after `reset()` matches. On those weights the first 7 greedy tokens equal the release's.

**GPU memory.** 245 MB of buffers: 184 MB of weights, 33.6 MB of attention cache for 2,048 positions, 8.4 MB of
DeltaNet state and about 19 MB of activations. The largest buffer is the 61.4 MiB token table, under WebGPU's
default 128 MiB binding limit, so the page asks for no raised limits.

**Speed.** On the Mac (Chrome 157, Metal) the chat pack prefills 9–192 tokens in 15–36 ms and replies at
39–102 tokens/s on replies of 7–55 tokens. The first text-mode logs showed 65–71 tokens/s on 1,000-token
continuations. SwiftShader in the container (CPU emulation) took 35 s to prefill 41 tokens; that says
nothing about a real GPU.

## Run

```bash
python3 olmicro-wgsl/run/ref.py                 # needs the release in /home/user/olmicro-dl (hf download allenai/olmicro-275m-base)
python3 olmicro-wgsl/run/quant.py all           # sweep; see run/quant.py for stages
python3 olmicro-wgsl/run/export.py --packed olmicro-wgsl/out/olmicro-gq4-head_gq4-embed_int8.safetensors
python3 olmicro-wgsl/run/ref_from_bin.py
node olmicro-wgsl/test/check.mjs
node olmicro-wgsl/test/page.mjs
```
