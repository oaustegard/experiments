# docling-v2-pack: Granite Docling V2 500M in a browser tab

IBM released [Granite Docling V2 500M](https://huggingface.co/ibm-granite/granite-docling-v2-500m) on 2026-12-01. It
reads a page image and writes DocLang, an XML markup that gives every element its type, its box and its place in
reading order. IBM ships bf16 safetensors for PyTorch and vLLM and an MLX build for Apple machines; there is no ONNX
export and no browser build. This experiment ports the model to hand-written WebGPU kernels, packs its weights to
8-bit integers, and puts both behind a playground page:
[austegard.com/experiments/docling-v2-pack/web/](https://austegard.com/experiments/docling-v2-pack/web/).

## Answer

The model runs in the tab from two packs, both on R2 with gzip shards:

| pack | weights | download (gzip) | in memory |
|---|---|---:|---:|
| packed (default) | every matrix and the 133,800-token table as int8 codes with one fp16 scale per row | 488 MB | 549 MB |
| full | IBM's bf16 weights, unchanged | 857 MB | 1,089 MB |

Both leave out the three multi-token-prediction heads (33M parameters), which only serve speculative decoding.

The engine reproduces the reference implementation (transformers 5.23.0, fp32 on CPU). With the full pack it wrote
the same 48 greedy tokens as PyTorch on a one-tile page; its last-position logits are within 1.0e-4 of PyTorch's,
relative to their largest value, and the density router's logit within 2e-5 (`results/parity-square-full.json`).
With a quantized pack it writes the same tokens as PyTorch running the same quantized weights: 24 of 24 for the
int8-matrix, 4-bit-table pack (`results/parity-square-r63t4.json`). These checks ran in headless Chromium on
SwiftShader, so they say nothing about speed.

Not yet measured: speed on a real GPU, and how much each packing scheme changes the output across many pages (the
sweep below is running).

## How the engine works

`web/docling.js` holds every kernel. The model has three parts.

- **Vision encoder.** A 12-layer ViT (width 768, patch 16) reads each 512 x 512 tile: up to 32 tiles on the grid
  closest to the page's aspect ratio, plus a thumbnail. Tiles go through in pairs. Matrices use a 64 x 64 tiled
  matmul; attention is a flash-attention kernel that stays inside each tile's 1,024 patches.
- **Connector and density router.** The connector pixel-shuffles the encoder output to 64 tokens per tile (coarse)
  or 256 (fine), adds a fixed 2D position table, and projects to the decoder width. Three DeepStack mergers do the
  same to the outputs of encoder layers 3, 7 and 10; the decoder adds those after its first three layers. The router
  attention-pools each tile and decides from the page average whether it needs the fine route. In the reference that
  decision costs a second encoder pass; here both routes are computed in the one pass, which adds about 5% to the
  vision compute, and the router's small MLP runs in JavaScript.
- **Decoder.** Granite 4.0 350M: 28 layers, width 1,024, 16 query and 4 key/value heads, RoPE with theta 1e7, and
  Granite's scale factors (embeddings x 12, residual branches x 0.263, attention scale 1/64, logits / 4). The prompt
  (image tokens and the chat template, 76 to about 8,600 tokens) is prefilled 256 tokens at a time with the tiled
  matmul and a causal flash attention over an fp16 key/value cache. Each new token is then one chain of about 260
  dispatches ending in a two-stage argmax that writes the token into a small state buffer the next chain reads, so
  the page queues 16 tokens per submit and reads them back while the next 16 run.

Weights stay in their stored format on the GPU: int8 codes are unpacked in the matmul, bf16 values are widened by a
16-bit shift. Activations are f32. q, k and v are fused into one matrix per layer, as are gate and up; per-row
scales make the fusion exact.

`web/preprocess.js` tiles and resizes the page as the processor does. It reproduces PIL's bicubic resampling
(antialiased, 8-bit fixed point, horizontal pass first), so its pixel values equal the processor's PIL backend
exactly on four test pages. The torchvision backend, which transformers picks when torchvision is installed,
differs from both on 0.01% to 0.3% of values by one or two grey levels (`test/check_pre.mjs`). The prompt's token
ids, image placeholders included, equal the processor's for both routes.

Some task names are not single tokens: `<detailed>` is plain text whose BPE merges depend on its neighbours
(`" [<detailed>]"` tokenizes as `Ġ[<`, `d`, `etailed`, `>]`). The page therefore carries the token ids of every
task combination in one fixed order, computed with the model's own tokenizer (`run/vocab.py`).

## Packing sweep (running)

`run/sweep.py` (CPU) and `run/make_kaggle.py` (Kaggle T4s, all 34 of the playground Space's sample pages) generate
greedy DocLang under each scheme and compare it with the unquantized model's output: character-level similarity
(1 - normalized edit distance) and the length of the identical token prefix. First pages on CPU:

| page | int8 matrices, 4-bit table: similarity / identical prefix | all int8: similarity / prefix |
|---|---|---|
| arabic.png | 0.983 / 7 | 0.996 / 147 |

Results will replace this table. A related result from this repo: on Nemotron 3.5 Parse, all-int8 weights cost
nothing measurable on Omni Parse Bench and a 4-bit image encoder cost 7.86 points (`nemotron-parse-pack`).

## Files

- `web/`: the page (`index.html`, `app.js`), the engine (`docling.js`), `preprocess.js`, `tokenizer.js`
  (streaming detokenizer), `doclang.js` (DocLang to page overlays, an HTML preview and Markdown).
- `run/pack.py`, `run/shard.py`: build a pack from `model.safetensors` and cut it into gzip shards at tensor
  boundaries, so the page uploads each shard to the GPU as it arrives and holds at most one shard (274 MB for the
  full pack's token table) in JavaScript memory.
- `run/ref.py`: the PyTorch reference, optionally with a scheme applied, with tensor dumps for parity checks.
- `run/quant.py`: the schemes; `run/sweep.py`, `run/make_kaggle.py`: the sweep.
- `test/check_engine.mjs` + `test/engine.html`: engine parity against a `run/ref.py` dump in headless Chromium.
  `test/check_pre.mjs`: preprocessing and prompt ids. `test/check_page.mjs`: the page end to end.
- `bridge/page-job.js`: timing of one page per pack on a real GPU through the GPU bridge.
