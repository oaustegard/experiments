# unlimited-svg-pack: Unlimited-SVG in a browser tab

[Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG) is Baidu's 3.3B-parameter image-to-SVG model (MIT). It
takes an image and writes a structured, editable SVG, token by token. It is built on DeepSeek-OCR: a vision encoder
(SAM ViT-B, then CLIP-L, then a linear projector) turns a 2048 x 2048 image into 1,057 rows of image embeddings, and a
12-layer DeepSeek-V2 mixture-of-experts decoder (64 routed experts per layer, 6 chosen per token, plus 2 shared) writes
the SVG from them. Baidu ships bf16 safetensors and Python code. The browser builds found on 2026-12-08 run exported ONNX graphs through
onnxruntime-web or transformers.js; the fastest reported one computes all 64 experts for every token.

This experiment runs it on hand-written WebGPU kernels from a weight pack, and measures what the pack costs in drawing
quality. The page: [austegard.com/experiments/unlimited-svg-pack/web/](https://austegard.com/experiments/unlimited-svg-pack/web/).

## Answer

The model runs in a browser tab on WGSL kernels written for it, from a 4-bit pack of 1,647 MB gzipped <!-- @evidence[[results/summary.json#packs.q4.gzip_mb]] -->
or an 8-bit pack of 3,035 MB. <!-- @evidence[[results/summary.json#packs.int8.gzip_mb]] -->
On a 512 x 512 test image, the page's engine wrote the same 148 of 148 tokens as the PyTorch reference running the 4-bit arithmetic, <!-- @evidence[[results/summary.json#end_to_end.same]] -->
from pixels to SVG text. At the model's native 2048 x 2048 input, scored on five test images against the input,
8-bit draws like the original bf16 weights (mean SSIM 0.973 against 0.971), <!-- @evidence[[results/summary.json#ladder.int8.ssim]] -->
and 4-bit is 0.03 lower (0.940): every shape and label survives, but curves and proportions drift. <!-- @evidence[[results/summary.json#ladder.q4.ssim]] -->
Plain rounding to 3 bits in the experts breaks the model. Not measured: speed on a real GPU.

## Findings

1. **The engine reproduces PyTorch.** The vision encoder matches the reference's arrays at every checkpoint
   (`results/parity/vision-512.json`, S = 512); the worst, CLIP's output, is off by 3.43e-5 of its largest value. <!-- @evidence[[results/summary.json#vision_512.clip_out]] -->
   The decoder takes the same argmax after prefill and writes the same 148 greedy tokens, then end-of-sequence. <!-- @evidence[[results/summary.json#decoder_fp16kv.greedy.same]] -->
   With its default fp16 key/value cache, two arrays sit just over the 1e-3 check bar, at one prompt position (the last
   image row): the last hidden state at 1.15e-3 <!-- @evidence[[results/summary.json#decoder_fp16kv.dec_h11]] -->
   and the prefill logits at 1.11e-3. <!-- @evidence[[results/summary.json#decoder_fp16kv.logits_last]] -->
   With an f32 cache (`Decoder.create(..., { kvF32: true })`) the same arrays are within 4.7e-6, <!-- @evidence[[results/summary.json#decoder_f32kv.dec_h11]] -->
   so the excess is the cache's rounding. The page keeps fp16, which halves the cache bytes each step reads. All of this
   ran in headless Chromium on SwiftShader, Chrome's software GPU, against `run/ref.py`'s dumps of Baidu's own model
   code with the pack's dequantized weights patched in.

2. **The input must be 2048 x 2048.** Baidu's README runs the model only at 2048 (`ImageOps.pad` onto gray, no tiles).
   At 1024 the 4-bit model put the zigzag on top of the shapes and wrote "SVC" for "SVG" (SSIM 0.843); <!-- @evidence[[results/summary.json#quality.fix1024-q4.ssim]] -->
   at 512 it drew nothing recognisable, and bf16 does no better there (`results/sizes-*.png`). The page feeds 2048 only;
   `?size=` reaches the other sizes for testing.

3. **8-bit is as good as bf16; 4-bit costs a visible but small amount.** Greedy output at 2048 on five images (two
   icons, a bar chart, a flowchart and a line drawing, `web/samples/` and `test/fixtures/`), rendered with cairosvg and
   compared with the input over the image's own area (SSIM on grey, mean absolute error in grey levels):

   | image | bf16 | int8 | 4-bit | empty SVG |
   |---|---|---|---|---|
   | shapes and "SVG" | 0.961 | 0.966 | 0.926 | 0.814 |
   | map-pin icon | 0.986 | 0.986 | 0.978 | 0.730 |
   | bar chart | 0.955 | 0.958 | 0.925 | |
   | flowchart | 0.980 | 0.980 | 0.945 | |
   | line drawing | 0.974 | 0.976 | 0.924 | |

   The table's SSIM values are in `results/quality.json`; the empty-SVG column is what a blank white render scores, the
   floor. The 4-bit renders keep every bar, label, box and arrow; the line drawing's mast comes out doubled and the
   shapes image's circle a little large (`results/quality-*.png`). Mean MAE is 2.39 for bf16 <!-- @evidence[[results/summary.json#ladder.bf16.mae]] -->
   and 4.37 for 4-bit. <!-- @evidence[[results/summary.json#ladder.q4.mae]] -->
   Five images is a small sample, chosen as clean graphics; photos and dense illustrations were not scored here.

4. **Mixed scheme, experts at 4 bits and the rest at 8.** The routed experts are 72% of the 4-bit pack. <!-- @evidence[[results/summary.json#packs.q4.exp_share]] -->
   A mixed scheme (experts at 4 bits, everything else at 8) comes to an estimated 2,293 MB raw. <!-- @evidence[[results/summary.json#packs.mix_raw_mb_estimate]] -->
   It recovered most of the flowchart (0.970 against bf16's 0.980) <!-- @evidence[[results/summary.json#quality.diagram2048-mix.ssim]] -->
   but almost none of the line drawing (0.931 against 4-bit's 0.924), <!-- @evidence[[results/summary.json#quality.drawing2048-mix.ssim]] -->
   so it was not built.

5. **Round-to-nearest below 4 bits fails.** With the routed experts at 3-bit codes (7 levels, an fp16 scale per 32
   weights) and the rest as the 4-bit pack, the model ended the shapes image after 4 tokens, `<svg xmlns="ins`, <!-- @evidence[[results/summary.json#quality.fix2048-e3.tokens]] -->
   and drew a squashed pin on the icon (0.964). <!-- @evidence[[results/summary.json#quality.pin2048-e3.ssim]] -->
   A smaller pack would need calibrated quantization (GPTQ- or AWQ-style), which was not tried.

6. **Lazy-loading experts would save little.** A KEEP-style study (predicting decode's experts from prefill's routing)
   on 24 images with 1,024 new tokens each, on a Colab T4: prefill alone routes to 54.75 of 64 experts per layer on average, <!-- @evidence[[results/summary.json#keep.prefill_touched]] -->
   and decoding one image needs 48.64 experts per layer for 95% of its routing weight. <!-- @evidence[[results/summary.json#keep.cover95_per_image]] -->
   Restricting decode to 32 predicted experts per layer kept 78% of the routing weight <!-- @evidence[[results/summary.json#keep.recall_k32]] -->
   and broke every test output (0/8 well-formed SVGs against 6/8 unmasked). <!-- @evidence[[results/summary.json#keep.masked_wellformed_k32_keep]] -->
   A bug in the masking was not ruled out; the coverage numbers alone leave little to prune. `results/keep.json`.

7. **One decode step is 73 GPU dispatches.** <!-- @evidence[[results/summary.json#decoder_fp16kv.dispatches_per_step]] -->
   RMS norms run inside the matrix-vector kernels that consume them, and the attention-chunk combine runs inside the
   output projection. The engine submits once per 16 tokens and reads back 4 bytes per token.
   The decoder's 1,654 MB of 4-bit weights load into GPU buffers. <!-- @evidence[[results/summary.json#decoder_fp16kv.weight_mb]] -->
   Each token reads about 286 MB of them, the output head and the six chosen experts per layer by the decoder's own count.
   No timing on a real GPU exists yet: `bridge/decode-bench.js` measures prefill and decode on a GPU-bridge device and has
   not been run.

## Method

- **Reference** (`run/ref.py`): Baidu's own modeling code under transformers 4.46.3 on CPU, weights upcast to fp32, with
  the pack's arithmetic patched in (`run/quant.py` dequantizes; the routed experts stay as int8 codes and fp16 scales
  and are expanded per call). Forward hooks dump each checkpoint as `.npy`; greedy generation records every step's
  logits. The model code runs inside `scripts/jail.sh` (no network, unprivileged). Cases at 512, 1024 and 2048 and in
  bf16, int8 (`all=r127`), 4-bit (`all=g32r7`), mixed and 3-bit schemes are in its `CASES`.
- **Packs** (`run/pack.py`, `run/shard.py`): 4-bit is a signed code in [-7, 7] with an fp16 scale per 32 weights;
  int8 is [-127, 127] with one scale per row. Norms, the router, position tables and biases stay exact. Each layer's 64
  experts are one record, so a token's six experts are six row ranges of one buffer. Shards of about 64 MB, gzipped,
  on R2 under `models/unlimited-svg-pack/{q4,int8}/`.
- **Engine** (`web/`): `vision.js` (386 dispatches at S = 512), `decoder.js` (prefill groups the routed tokens per
  expert; decode matvecs read only the six chosen experts), `tokenizer.js` (streaming detokenizer, identical to the
  Python tokenizer on 200 cases), `preprocess.js` (the README's pad and resize, identical to Pillow 13 on 58 cases),
  `svgview.js` (a sanitizer that renders the partial SVG as it grows), `usvg.js` (the page's model API).
- **Checks** (`test/`): `check_vision.mjs`, `check_decoder.mjs` (kernel cases against float64, a tiny random model, and
  the real pack against the reference), `check_usvg.mjs` (end to end), `check_pre.mjs`, `check_detok.mjs`,
  `check_page.mjs` (the page in mock mode).
- **Quality** (`run/score_svg.py`): renders the greedy SVG with cairosvg at 512 x 512 inside the jail and compares it
  with the padded input over the image's own area, plus a blank-white render as each image's floor.
  `run/summarize.py` writes `results/summary.json`, which the numbers above cite.

## Log

### 2026-12-08: build log

Oskar: "we HAVE to make this a webapp, with a quant and a custom wgsl kernel", then "Could we try KEEP to lazy load
experts?" and, on the 4-bit pack, "Do minimal testing with bf16". Claude Code on the web built it with subagents for
the pack, the vision encoder, the decoder, the page and the KEEP job. The quality cases at 512 first looked like a
4-bit failure; bf16 was equally blank there, and the model card's 2048-only usage explained it.

### Files

- `PLAN.md`: the contract the parts were built against.
- `run/`: `quant.py`, `pack.py`, `shard.py`, `ref.py`, `vocab.py`, `score_svg.py`, `summarize.py`, `keep_job.py`,
  `keep_analyze.py`.
- `web/`: the page and the engine. `bridge/decode-bench.js`: a GPU-bridge timing job.
- `test/`: the checks above.
- `results/`: `summary.json`, `quality.json`, `sizes.json`, contact sheets, `parity/`, `keep.json` and `keep/`.
