# docling-v2-pack: Granite Docling V2 500M in a browser tab

IBM released [Granite Docling V2 500M](https://huggingface.co/ibm-granite/granite-docling-v2-500m) on 2026-12-01. It
reads a page image and writes DocLang, an XML markup that gives every element on the page its type, its box and its
place in reading order. IBM distributes the weights as bf16 safetensors (for PyTorch and vLLM) and as an MLX build for
Apple machines, with no ONNX export and no browser build. This experiment asks whether the model can run in a browser
tab on the GPU, and from how small a download. It ports the model to hand-written WebGPU kernels, stores the weights
as 8-bit integers, and serves both the 8-bit and the original weights through a playground page:
[austegard.com/experiments/docling-v2-pack/web/](https://austegard.com/experiments/docling-v2-pack/web/).

Its predecessor, Granite-Docling 258M, is in [`granite-docling/`](../granite-docling/RESULTS.md): on Omni Parse Bench (Datalab's
document-parsing benchmark with ground-truth tests), 27% of its pages ran to the 8,192-token cap, nearly all of them repeating.

## Answer

Yes: Granite Docling V2 500M runs in a browser tab on hand-written WebGPU kernels, from an int8 pack of 488 MB <!-- @evidence[[results/summary.json#pack_mb.int8_gzip]] -->
(gzip) by default, or IBM's unchanged bf16 weights at 857 MB as an option. <!-- @evidence[[results/summary.json#pack_mb.bf16_gzip]] -->
With the bf16 weights the engine writes the same greedy tokens as transformers 5.23.0 (48 of 48 on a one-tile test
page), <!-- @evidence[[results/summary.json#parity.bf16_tokens]] -->
and with the int8 weights it matches PyTorch running those same int8 weights (24 of 24). Against bf16 on 30 sample
pages, int8 output has a mean character similarity of 0.945, <!-- @evidence[[results/summary.json#sweep.int8_mean_sim]] -->
and no other scheme tried is reliably closer; a 4-bit token table with 7-bit matrices, and 6-bit matrices, are
measurably further.

On Oskar's Mac (Apple Metal, Chrome 158) a 13-tile page takes 3.1 s with the int8 pack, <!-- @evidence[[results/summary.json#mac.int8_total_s]] -->
writing 263 tokens a second, <!-- @evidence[[results/summary.json#mac.int8_tok_s]] -->
and 3.5 s with the bf16 pack. <!-- @evidence[[results/summary.json#mac.bf16_total_s]] -->
Both wrote all 566 tokens identical to the PyTorch reference. <!-- @evidence[[results/summary.json#mac.tokens_identical]] -->

Not measured: accuracy against ground truth (the sweep measures closeness to bf16 output, not correctness), and any
device other than this Mac.

## Findings

1. **The engine reproduces PyTorch.** On a 500 x 500 crop that the model reads as one tile, the bf16 pack gave the
   same 48 greedy tokens as transformers 5.23.0 in fp32, <!-- @evidence[[results/summary.json#parity.bf16_tokens]] -->
   with last-position logits within 1.0e-4 of PyTorch's (relative to the largest) and a density-router logit within
   2e-5. The int8 pack gave the same 24 tokens as PyTorch running the same int8 weights, <!-- @evidence[[results/summary.json#parity.int8_tokens]] -->
   and so did a pack with a 4-bit token table (`results/parity-square-*.json`, headless Chromium on SwiftShader). On
   a 13-tile page (the technical report's first page, 872 prompt tokens) on Oskar's Mac GPU, the bf16 pack and the int8
   pack both wrote all 566 tokens identical to the PyTorch reference; the 4-bit-table pack matched for 17 of 566
   (`results/mac-page.json`).
2. **int8 is the smallest pack that stays as close to bf16 as anything tried.** Over 30 pages, int8's mean similarity
   to bf16 output is 0.945 and its median 0.980; <!-- @evidence[[results/summary.json#sweep.int8_median_sim]] -->
   3 pages come out identical. <!-- @evidence[[results/summary.json#sweep.int8_identical]] -->
   7-bit matrices (r63) in the vision encoder or in the decoder, or a 4-bit table with int8 matrices, differ from int8
   by less than the 95% intervals can resolve (`results/sweep_kaggle.json`). A 7-bit decoder scored a little higher
   than int8 (+0.016, interval -0.002 to +0.038) but was not built: the pack stores 7-bit codes one per byte, so it
   would save only what gzip finds, an estimated few tens of MB.
3. **A 4-bit token table with 7-bit matrices, the smallest pack built (382 MB), moves further.** Its mean similarity is
   0.035 below int8's, <!-- @evidence[[results/summary.json#sweep.r63t4_below_int8]] -->
   95% interval -0.063 to -0.005, and its identical prefix has a median of 15.5 tokens against int8's 45.5. 6-bit matrices
   (r31) are 0.061 below int8 <!-- @evidence[[results/summary.json#sweep.r31_below_int8]] -->
   and fall to 0.34 similarity on `annual-timesheet-billing.jpg`.
4. **Similarity to bf16 is a noisy measure.** Greedy decoding diverges at the first changed token, so a page either
   stays identical for hundreds of tokens or drifts. int8 itself scores 0.70 on `greek.png` and 0.79 on
   `formulas.png`, and a different set of pages drops for each scheme.
5. **V2 rarely runs away.** With bf16 weights, 1 of 30 sample pages hit the 4,096-token cap <!-- @evidence[[results/summary.json#sweep.bf16_cap_hits]] -->
   (`diario-de-reus.png`, a five-column 1913 newspaper); the median page wrote 712 tokens, and the density router sent
   8 pages to the fine route (256 instead of 64 image tokens per tile). The page also stops at 4,096 new tokens by
   default (selectable up to 16,384) and stops early when the last 400+ tokens repeat a short cycle. Its 258M predecessor capped 27% of Omni Parse Bench pages at 8,192, a different
   page set and cap.
6. **On a Mac GPU a dense page takes about 3 seconds.** The 13-tile page splits into 0.77 s of vision encoder,
   0.20 s of prompt prefill and 2.15 s of decoding at 263 tokens a second with int8 (bf16: 3.5 s at 227 tokens a
   second). Loading the int8 pack took 8.1 s from R2 with the browser's cache off. <!-- @evidence[[results/summary.json#mac.int8_load_s]] -->
   Phones and other GPUs are unmeasured.
7. **The page's image preprocessing equals the processor's PIL backend bit for bit** on four test pages; transformers'
   torchvision backend, used when torchvision is installed, differs from both by one or two grey levels on 0.01% to
   0.3% of values (`test/check_pre.mjs`).

## Method

**Reference.** transformers 5.23.0 with the bf16 checkpoint upcast to fp32 (exact), greedy, `<doclang>` prompt, the
density router deciding the route. `run/ref.py` adds optional fake quantization (`run/quant.py`: integer codes times an
fp16 scale, the arithmetic the pack stores) and tensor dumps.

**Parity.** `test/check_engine.mjs` loads a pack into `test/engine.html` in headless Chromium on SwiftShader, feeds the
reference's pixel values, and compares vision taps, image features, DeepStack features, the router logit, the
last-position logits and the greedy tokens.

**Sweep.** `run/make_kaggle.py` writes a Kaggle job that runs each scheme on two T4 GPUs over all 30 sample pages in
IBM's [playground Space](https://huggingface.co/spaces/ibm-granite/granite-docling-v2-playground), fp32, max 4,096 new
tokens, about 2.1 h for the bf16 arm and 7 schemes. `run/sweep_table.py` compares each with the bf16 arm on the same page: character
similarity (1 minus normalized Levenshtein distance), identical token prefix, identical pages, cap hits, and a paired
bootstrap (10,000 page resamples) of the mean similarity difference from int8. Schemes in `run/quant.py` notation (rL:
codes in [-L, L] with one fp16 scale per row, so r127 is 8-bit, r63 7-bit, r31 6-bit; "4-bit table" is g32r7, codes
in [-7, 7] with one scale per 32 values). `run/sweep.py` ran an earlier CPU pass over 13 of the pages
(`results/sweep.json`):

| scheme | mean sim. | median sim. | median identical prefix | identical pages | diff. vs int8 [95% CI] |
|---|---:|---:|---:|---:|---|
| all r127 (int8, default) | 0.945 | 0.980 | 45.5 | 3 | 0 |
| vision r127, decoder r63 | 0.961 | 0.989 | 39 | 2 | +0.016 [-0.002, +0.038] |
| vision r63, decoder r127 | 0.937 | 0.957 | 55 | 3 | -0.008 [-0.025, +0.009] |
| all r127, 4-bit table | 0.933 | 0.964 | 27 | 2 | -0.012 [-0.047, +0.017] |
| all r63, r127 table | 0.934 | 0.972 | 23.5 | 2 | -0.011 [-0.038, +0.014] |
| all r63, 4-bit table (382 MB) | 0.910 | 0.935 | 15.5 | 2 | -0.035 [-0.063, -0.005] |
| all r31, r127 table | 0.884 | 0.918 | 9.5 | 1 | -0.061 [-0.120, -0.013] |

### Engine and preprocessing (reference)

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

## Log

### 2026-12-01: port, parity, packs, sweep

Oskar asked for a client-side playground for Granite Docling V2 with a packed model by default and the full model as an
option. IBM publishes no ONNX or quantized web build, so the model was ported to WGSL (`web/docling.js`) and checked
against PyTorch dumps. The first packed candidate (7-bit matrices, 4-bit table, 382 MB) drifted from bf16 on the first
CPU sweep pages (similarity 0.983 and a 7-token identical prefix on `arabic.png`, against 0.996 and 147 for int8),
and [`nemotron-parse-pack`](../nemotron-parse-pack/RESULTS.md) (Nemotron 3.5 Parse in the browser) had found all-int8 free and a 4-bit image encoder costly on Omni Parse Bench, so the page
shipped int8 as the default while the Kaggle sweep ran. The sweep confirmed it (table above); the CPU sweep over 13
pages (`results/sweep.json`) agreed. The 382 MB pack stays in the Cloudflare R2 bucket at `models/docling-v2-pack/r63t4/` and is not
offered on the page. Kaggle GPU used: about 2.1 h.

### Files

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
