# docling-v2-pack: Granite Docling V2 500M in a browser tab

IBM released [Granite Docling V2 500M](https://huggingface.co/ibm-granite/granite-docling-v2-500m) on 2026-12-01. It
reads a page image and writes DocLang, an XML markup that gives every element on the page its type, its box and its
place in reading order. IBM distributes the weights as bf16 safetensors (for PyTorch and vLLM) and as an MLX build for
Apple machines, with no ONNX export and no browser build. This experiment asks whether the model can run in a browser
tab on the GPU, and from how small a download. It ports the model to hand-written WebGPU kernels, stores the weights
as 8-bit integers, and serves both the 8-bit and the original weights through a playground page:
[austegard.com/experiments/docling-v2-pack/web/](https://austegard.com/experiments/docling-v2-pack/web/).

Its predecessor, Granite-Docling 258M, is in [`granite-docling/`](../granite-docling/RESULTS.md): 27% of Omni Parse
Bench pages ran to the 8,192-token cap, nearly all of them repeating. How often V2 repeats has not been measured here.

## Answer

The page runs the model from either of two weight packs, stored as gzip shards in a public Cloudflare R2 bucket:

| pack | weights | download (gzip) | weights on the GPU |
|---|---|---:|---:|
| packed (default) | every matrix and the 133,800-token table as int8 codes, with one fp16 scale per row | 488 MB | 549 MB |
| full | IBM's bf16 weights, unchanged | 857 MB | 1,089 MB |

Both leave out the three multi-token-prediction heads (33M parameters), which serve only speculative decoding.

The engine reproduces the reference implementation, transformers 5.23.0 in fp32 on CPU. On one test page (a
500 x 500 crop of IBM's sample page, which the model reads as a single tile), the full pack gave the same 48 greedy
tokens as PyTorch, last-position logits within 1.0e-4 of PyTorch's (relative to the largest logit), and a density-router
logit within 2e-5 (`results/parity-square-full.json`). A pack with int8 matrices and a 4-bit token table gave the same
24 tokens as PyTorch running the same quantized weights (`results/parity-square-r63t4.json`); that pack checks the
engine's int8 and 4-bit kernels and is not offered on the page. The token counts are what each check was run for:
SwiftShader, Chromium's software GPU, needs about 10 s per token. These checks say nothing about speed.

The default int8 pack gave the same 24 tokens as PyTorch running its weights, with last-position logits within 7.8e-5
(`results/parity-square-int8.json`); that check covers the int8 token table, which serves both the input embedding and
the output head.

Not yet measured: speed on a real GPU, and how much each packing scheme changes the output across many pages (the sweep
below).

## Engine and preprocessing

The page takes a page image (or a PDF, rendered with pdf.js at 144 DPI, up to 10 pages) and a prompt. The prompt is
`<doclang>` for the whole page, or `<doclang>` followed by a list of tasks that limits the output: `<ocr>` (text),
`<table>`, `<formula>`, `<picture>`, `<code>`, `<layout>` (boxes) and `<detailed>` (adds a description of each
picture). `web/docling.js` holds every kernel. The model has three parts.

- **Vision encoder.** A 12-layer ViT (width 768, patch 16) reads the page as 512 x 512 tiles: up to 32 tiles on the
  grid closest to the page's aspect ratio, plus a thumbnail of the whole page. Tiles go through in pairs. Matrices use
  a 64 x 64 tiled matmul; attention is a flash-attention kernel over each tile's 1,024 patches.
- **Connector and density router.** The connector merges each 4 x 4 block of patch vectors into one token (64 tokens
  per tile, the coarse route) or each 2 x 2 block (256 per tile, the fine route), adds a fixed 2D position table and
  projects to the decoder width. Three DeepStack mergers do the same to the outputs of encoder layers 3, 7 and 10; the
  decoder adds those after its first three layers. The density router attention-pools each tile and decides from the
  page average whether the page is dense enough for the fine route. In transformers that decision costs a second
  encoder pass; the engine computes both routes in one pass, which adds about 5% to the vision compute, and runs the
  router's small MLP in JavaScript.
- **Decoder.** Granite 4.0 350M: 28 layers, width 1,024, 16 query and 4 key/value heads, RoPE with theta 1e7, and
  Granite's scale factors (embeddings x 12, residual branches x 0.263, attention scale 1/64, logits / 4). The prompt
  (image tokens and the chat template, 76 to about 8,600 tokens) is prefilled 256 tokens at a time with the tiled
  matmul and a causal flash attention over an fp16 key/value cache. Each new token is then one chain of about 260
  dispatches ending in a two-stage argmax that writes the token into a small state buffer the next chain reads, so
  the page queues 16 tokens per submit and reads them back while the next 16 run.

Weights stay in their stored format on the GPU: the matmul unpacks int8 codes and widens bf16 values with a 16-bit
shift. Activations are f32. q, k and v are fused into one matrix per layer, as are gate and up; per-row scales make
the fusion exact.

`web/preprocess.js` tiles and resizes the page as transformers' GraniteDoclingProcessor does. It reproduces PIL's
bicubic resampling (antialiased, 8-bit fixed point, horizontal pass first), so its pixel values equal those of the
processor's PIL backend exactly on four test pages. The torchvision backend, which transformers uses when torchvision
is installed, differs from both on 0.01% to 0.3% of values by one or two grey levels (`test/check_pre.mjs`). The
prompt's token ids, image placeholders included, equal the processor's for both routes.

The page has no BPE encoder (`web/tokenizer.js` only turns ids back into text), and some task names are not single
tokens: `<detailed>` is plain text whose merges depend on its neighbours (`" [<detailed>]"` becomes `Ġ[<`, `d`,
`etailed`, `>]`). The page therefore carries the token ids of all 128 task combinations, in one fixed task order,
computed with the model's tokenizer (`run/vocab.py`).

## Packing sweep (running)

The sweep generates greedy DocLang under each packing scheme and compares it with the unquantized model's output:
character-level similarity (1 minus the normalized edit distance) and the length of the identical token prefix.
`run/make_kaggle.py` runs it on two Kaggle T4 GPUs over all 34 sample pages in IBM's
[playground Space](https://huggingface.co/spaces/ibm-granite/granite-docling-v2-playground) (the page offers 16 of
them); `run/sweep.py` runs it on CPU over 13. Schemes, in `run/quant.py` notation (rL: integer codes in [-L, L] with
one scale per row; g32r7: 4-bit codes with one scale per 32 values):

- all r127 (the default pack); all r127 with a 4-bit table; all r63 with a 4-bit table (382 MB gzip) or an r127 table
- r63 for the vision encoder and connector with an r127 decoder, and the reverse; all r31 with an r127 table

First page done on CPU:

| page | r63 matrices, 4-bit table: similarity / identical prefix | all r127: similarity / prefix |
|---|---|---|
| arabic.png | 0.983 / 7 tokens | 0.996 / 147 tokens |

This page is why the default pack keeps the token table at 8 bits. In this repo's `nemotron-parse-pack`, all-int8
weights cost nothing measurable on Omni Parse Bench and a 4-bit image encoder cost 7.86 points.

## Files

- `web/`: the page (`index.html`, `app.js`), the engine (`docling.js`), `preprocess.js`, `tokenizer.js` (streaming
  detokenizer), `doclang.js` (DocLang to box overlays, an HTML preview and Markdown).
- `run/pack.py --scheme "all=r127,tab=r127" --out out/packs/int8` builds a pack from `model.safetensors`;
  `run/shard.py out/packs/int8 [--upload KEY]` cuts it into gzip shards at tensor boundaries, so the page uploads each
  shard to the GPU as it arrives and holds at most one shard (274 MB for the full pack's token table) in JavaScript
  memory. `run/vocab.py` writes the detokenizer table and the prompt ids.
- `run/ref.py IMAGE [--scheme S] [--dump F]`: the PyTorch reference, optionally with a scheme applied, with tensor
  dumps for parity checks. `run/quant.py`: the schemes. `run/sweep.py`, `run/make_kaggle.py`: the sweep.
- `test/check_engine.mjs --pack P --fx F` with `test/engine.html`: engine parity against a `run/ref.py` dump (made
  into a fixture by `test/make_fixture.py`) in headless Chromium. `test/check_pre.mjs`: preprocessing and prompt ids
  against the processor. `test/check_page.mjs`: converts one image through the page in headless Chromium.
- `bridge/page-job.js`: times one page per pack on a real GPU, as a job for the GPU bridge (a page on Oskar's
  laptop that runs WebGPU jobs pushed from a session, see `gpu-bridge/`).
- `results/`: parity results, reference outputs and the sweep's outputs.
