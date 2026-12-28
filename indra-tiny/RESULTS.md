# Indra Tiny in a browser tab

## Answer

Datalab's Indra Tiny OCR turns a scan, photo or PDF into markdown in a browser tab at <https://austegard.com/experiments/indra-tiny/web/>. Its six networks, 952 KB in all, run on WebGPU shaders from [webgpu-kit](https://github.com/oaustegard/webgpu-kit), a library written for pages like this one. Given the same gray pixels, the browser writes the same markdown as Datalab's Python package, indra-ocr 1.3.1, on all 10 test pages. <!-- @evidence[[results/parity.json#pages_same_markdown]] --> Reading accuracy was not measured.

On Oskar's Mac in Chrome 159 (WebGPU adapter "apple metal-3"), reading one document page takes 181 to 990 ms. <!-- @evidence[[results/deskew_mac.json#page_gpu_ms_max]] --> Without WebGPU the networks run in JavaScript: 30.5 s for one page in a 4-vCPU container.

Indra Tiny's recognizer knows 1,697 characters, mostly Latin, Cyrillic, Devanagari, Greek and Bengali. It has no Chinese, Japanese, Korean, Thai, Arabic or Hebrew characters, and on those scripts it writes Latin look-alikes. <!-- @evidence[[results/vocab_scripts.json#chars]] -->

Before reading, the page detects a sideways or upside-down scan and straightens a tilted one. That takes 7 to 15 ms on the Mac. <!-- @evidence[[results/deskew_mac.json#orient_gpu_ms_max]] -->

Indra Tiny is also an OCR choice in [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html).

## Findings

1. Given the same pixels, the JavaScript port reproduces the Python package. All 10 pages match on markdown, line count, every line's text, rotation and skew. (`results/parity.json`, `per_page.*.same_markdown`, `same_line_texts`) <!-- @evidence[[results/parity.json#pages]] --> For this check the browser was fed the 8-bit gray pixels that `run/ref.py` saved, which skips the page's own color-to-gray step. That step uses OpenCV's RGB-to-gray weights. `run/ref.py` reads the file with `cv2.imread(path, IMREAD_GRAYSCALE)`, which uses libpng's conversion. On `handwriting_letter.png` the two conversions differ by one gray level on 44% of pixels. Dropped on the page as a PNG, that letter reads as 24 lines where Python reads 25.
2. Each network matches its reference on seeded random inputs (`run/check_cpu.mjs`, `run/check_gpu.mjs`), and the recognizer's character ids match exactly.
   - The WebGPU executor's largest absolute difference from the JavaScript CPU executor is 1.84e-5. This was checked in headless Chromium on SwiftShader, Chromium's software implementation of WebGPU (`results/check_gpu_swiftshader.txt`).
   - The CPU executor's largest absolute difference from onnxruntime-node is 1.53e-5 (`results/check_cpu.txt`).
3. On the Mac, each stage's time per page is in `results/parity.json`, `per_page.*.js_stage_ms`:
   - Orientation and deskew: 191 to 272 ms on every page in that run, which did the deskew in JavaScript. Finding 4 has the current times.
   - Recognition: 107 to 551 ms. It grows with the number of lines, from 107 ms for the 25 lines of `handwriting_letter` to 551 ms for the 139 lines of `multi_column`.
   - Line detection: 37 to 96 ms.
   - Reading order: 5 to 13 ms.
   - The table reader: 170 to 644 ms on the four pages where it finds a table.
   - The recognizer takes 37 ms for a batch of 16 line crops 400 pixels wide, which sets the cost of one recognition step. <!-- @evidence[[results/parity.json#rec_batch_16x400_ms]] -->
4. Straightening on the GPU takes 7 to 15 ms a page on the Mac, against 214 to 314 ms in JavaScript. The skew search finds how many degrees a page is tilted. It turns a thumbnail 150 pixels on its long side through 46 angles, then one of 800 pixels through about 24 to 37, and keeps the angle where the ink per pixel row varies most from row to row, because level text lines alternate with white gaps. The orientation stage is this search, the page downscale and rotation, and the network that detects sideways and upside-down pages. The table gives the range over the 10 pages, in ms a page. The JavaScript columns have the search, downscale and rotation in JavaScript and every network on the GPU.

   | machine | search, GPU | search, JavaScript | stage, GPU | stage, JavaScript |
   |---|---|---|---|---|
   | Mac, Chrome 159 | 2 to 3 <!-- @evidence[[results/deskew_mac.json#skew_gpu_ms_max]] --> | 171 to 265 <!-- @evidence[[results/deskew_mac.json#skew_js_ms_max]] --> | 7 to 15 <!-- @evidence[[results/deskew_mac.json#orient_gpu_ms_max]] --> | 214 to 314 <!-- @evidence[[results/deskew_mac.json#orient_js_ms_max]] --> |
   | Google Colab, Nvidia T4, Chrome 161 | 26 to 47 <!-- @evidence[[results/deskew_t4.json#skew_gpu_ms_max]] --> | 818 to 2,195 <!-- @evidence[[results/deskew_t4.json#skew_js_ms_max]] --> | 136 to 208 <!-- @evidence[[results/deskew_t4.json#orient_gpu_ms_max]] --> | 1,112 to 2,595 <!-- @evidence[[results/deskew_t4.json#orient_js_ms_max]] --> |

   A whole page on the Mac takes 181 to 990 ms, against 394 to 1,197 ms with the JavaScript deskew. <!-- @evidence[[results/deskew_mac.json#page_js_ms_max]] --> On both machines the two versions find the same angle on all 10 pages <!-- @evidence[[results/deskew_mac.json#same_angle]] --> and the markdown is the Python package's. <!-- @evidence[[results/deskew_mac.json#markdown_is_python]] --> The rotated image of `tilted_memo`, the one tilted page, differs between the versions in 69 of 866,700 pixels on the Mac <!-- @evidence[[results/deskew_mac.json#rotated_pixels_off_max]] --> and 25 on the T4, <!-- @evidence[[results/deskew_t4.json#rotated_pixels_off_max]] --> each by one gray level.
5. With the CPU backend (`?backend=cpu`), `tilted_memo` took 30.5 s in headless Chromium in the container: 4.6 s for orientation, 8.5 s for detection and 17.3 s for recognition (`results/page_smoke_cpu.txt`).
6. The ten test pages are listed below. Datalab drew its layout boxes and labels onto most of its example images, and Indra Tiny reads those labels as text, for example "Section-Header". `chinese_essay`, `korean_letter`, `scan` and `thai_calendar` are mostly in scripts outside Indra Tiny's vocabulary (`results/vocab_scripts.json`). They come out as Latin look-alikes, in Python and in the browser alike.

| page | size (px) | content | from datalab-to/indra |
|---|---|---|---|
| `chinese_essay` | 900 x 1273 | Chinese essay, layout labels drawn on | `assets/examples/` |
| `handwriting_letter` | 900 x 1273 | English handwritten letter, labels drawn on | `assets/examples/` |
| `korean_letter` | 900 x 1272 | Korean letter with English letterhead, labels drawn on | `assets/examples/` |
| `multi_column` | 900 x 1200 | English multi-column article, labels drawn on | `assets/examples/` |
| `rotated_letter` | 900 x 1173 | English report page, labels drawn on | `assets/examples/` |
| `table_pmc` | 900 x 1168 | English medical table, labels drawn on | `assets/examples/` |
| `thai_calendar` | 900 x 1273 | Thai academic calendar table, labels drawn on | `assets/examples/` |
| `tilted_memo` | 900 x 963 | English government memo photographed at 30° | `assets/examples/` |
| `equations` | 1654 x 2339 | English math paper page | `examples/samples/` |
| `scan` | 1653 x 2337 | Korean letter scan | `examples/samples/` |

## Method

**Reference.** `run/ref.py` runs indra-ocr 1.3.1 (`pip install indra-ocr==1.3.1`) with `OrtOCR(models, threads=1)` and its default settings. Those drop running headers and footers (`furniture=False`), which is also the browser page's default ("keep page headers and footers" unchecked). Indra Tiny has no word models, math reader or picture detector, so none of those run. `run/ref.py` reads the ten pages listed above from Datalab's [datalab-to/indra](https://github.com/datalab-to/indra) repository and saves each one's 8-bit gray pixels and the Python result. Every CPU-only run, the Python reference included, ran in a 4-vCPU Linux cloud container. The Python timings in `results/parity.json` come from that container, not the Mac, so they are not a speed comparison.

**Models.** The page reads Datalab's [`datalab-to/indra-tiny`](https://huggingface.co/datalab-to/indra-tiny) files, unchanged, from Cloudflare R2 storage. `run/fetch_models.sh` puts a local copy in `web/models/` for the checks.

| file | role |
|---|---|
| `det.onnx` (111 KiB) | line detector |
| `rec.onnx` (291 KiB) | CTC recognizer: 1,697 characters plus the CTC blank, so 1,698 outputs a frame |
| `orient.onnx` (59 KiB) | page orientation: upright, turned 90°, 180° or 270°, or vertical text |
| `order.onnx` (273 KiB) | reading-order and layout transformer; it also sees a thumbnail of each line |
| `tsr_split.onnx` (77 KiB) | table row and column separators |
| `tsr_rel.onnx` (140 KiB) | which words share a table cell, row or column |

`meta.json` holds the vocabulary and settings. `table_verify.json` holds the weights of a logistic classifier that turns blocks which only look like tables back into text.

**Engine.** The networks run on the ONNX executor of [webgpu-kit](https://github.com/oaustegard/webgpu-kit) v0.9.0, vendored in `web/webgpu-kit/`. Its three ONNX modules, under `web/webgpu-kit/onnx/`:

- `onnx.js` reads the ONNX protobuf.
- `graph.js` folds constants and runs a whole network on the CPU. It is the reference for the GPU executor and the backend for browsers without WebGPU.
- `gpu.js` runs a network on WebGPU, with one WGSL kernel per op family and integer shape arithmetic on the CPU. It runs 1x1 convolutions as matrix multiplies and gives reductions over short rows one thread per output. The page passes `{ uploadFeeds: false }`, so a network's inputs stay on the CPU until an op uploads them; the parity results in this file were measured that way. The kit's default uploads them when a run starts.

The kit's `image.js` downscales the page, scores the skew angles and rotates the page. It follows OpenCV's float32 arithmetic, because the Python package does these steps with OpenCV. Without WebGPU, `web/imgproc.js` does the same in JavaScript.

When the recognizer loads, the page appends two nodes to its graph in memory, Softmax and ReduceMax. The browser then reads back one peak probability per frame instead of 1,698 logits.

**Pipeline.** `web/tiny.js` ports the code path that indra-ocr 1.3.1 runs for the tiny models:

- skew search, then orientation. When the orientation network is unsure and leans sideways, the page is read turned each way and the most confident reading wins.
- line detection, in tiles for pages whose long side exceeds 4,096 pixels;
- recognition. A line whose mean peak probability is below 0.5 is kept with empty text.
- reading order and layout labels;
- tables.

`web/tables.js` ports indra-ocr's `table_rel.py` and `table_verify.py`. Four modules are shared with [`indra-browser/`](../indra-browser/RESULTS.md), the full Indra model in the browser:

- `web/layout.js` turns the reading-order output into markdown;
- `web/text.js` decodes the recognizer's output, flips right-to-left runs and joins lines;
- `web/imgproc.js` resizes, rotates and crops images as OpenCV does;
- `web/uprops.js` answers Unicode property questions.

`web/models/uexc.json` lists the characters where `uprops.js`'s regex approximations disagree with Python's `unicodedata`. `run/unicode_props.py` and `run/unicode_exceptions.mjs` regenerate it.

**Checks.**

- `run/check_cpu.mjs`: the CPU executor against onnxruntime-node.
- `run/check_gpu.mjs`: the WebGPU executor against the CPU executor, in headless Chromium.
- `run/kit_ab.mjs`: the vendored executor against the copy of it this experiment ran from at git ref `c772330`, CPU and GPU, on every model output (`results/kit_ab.txt`).
- `run/check_pages.mjs`: whole pages against the reference, in headless Chromium.
- `run/bridge/job.js` measures real GPU timings. `run/bridge/submit.sh` sends it through the GPU bridge, a job queue that runs browser code on Oskar's Mac. The job runs every page twice and times the second pass. `run/summarize.py` turns its result into `results/parity.json`.
- `run/skew_time.mjs`: times the JavaScript skew search in Node.
- `web/bench_deskew.js`: compares the GPU and JavaScript versions of the page downscale, skew search and rotation, then whole pages with each. `run/deskew_ab.mjs` runs it on SwiftShader, `run/colab/run.sh` on a Colab GPU and `run/bridge/deskew_job.js` on Oskar's devices; `run/deskew_summary.py` writes `results/deskew_t4.json` and `results/deskew_mac.json` from it.
- `run/page_smoke.mjs`: drives `web/index.html` itself.

## Log

### 2026-12-16

Datalab released Indra Tiny under Apache-2.0 with indra-ocr 1.3.1, tagged 2026-12-15. Oskar asked for a dedicated page and an Anything to Text option, with the networks on WGSL kernels. The port and the checks were done in one Claude Code on the web session.

- Two bugs had to be fixed before the page matched Python.
  - A Resize kernel read its scales from the wrong word of the parameter buffer, which broke the detector and the table splitter.
  - The table reader's morphological run test did not match OpenCV's opening.
- The headless SwiftShader run matched Python on the first 5 pages before it was stopped to save time.
- The Mac run through the GPU bridge (job `indra-tiny-1`) then matched on all 10 pages.
- The model files moved from the repository to R2 the same day, as they have for the other experiments' weights.
- The ONNX executor (`web/onnx.js`, `graph.js`, `wgsl.js`) then moved into webgpu-kit as its `onnx/` module, released as v0.2.0 and vendored back into `web/webgpu-kit/`. On every output of the six models, the vendored executor gives the same bits as the page's own executor did, on the CPU and on SwiftShader's WebGPU, with the same 0 to 122 ops left on the CPU per model (`results/kit_ab.txt`). <!-- @evidence[[results/kit_ab.txt]] -->
- The Mac then ran the vendored build (job `indra-tiny-2`, `results/parity_kit.json`). It matched Python on all 10 pages. <!-- @evidence[[results/parity_kit.json#pages_same_markdown]] --> Each page took 4.5 to 5.6 times as long as in `indra-tiny-1`. To see whether the kit caused that, a second job sent right after it ran the older build from before the executor moved into webgpu-kit (commit `c772330`, job `indra-tiny-1-control`, `results/parity_control.json`). That build was slow by the same factor, 4.1 to 5.8 times `indra-tiny-1`; per page, the kit build ran between 6% faster and 19% slower than it. The recognizer batch took 142 ms on the old build and 164 ms on the kit build, against 37 ms in `indra-tiny-1`. <!-- @evidence[[results/parity_control.json#rec_batch_16x400_ms]] --> The kit does not explain the slowdown, which points to the Mac's state that afternoon (heat, power or a background tab, none of them checked). The timings in the sections above come from `indra-tiny-1`.

### 2026-12-28

Oskar asked to try a WGSL version of the skew search. `indra-browser/`, the experiment that runs the full Indra model, already ran its search on the GPU (`web/deskew.js`). Its kernels moved into webgpu-kit as `image.js` (v0.9.0), with two additions: downscales by a whole-number ratio, and reading an image inverted, so the thumbnails never leave the GPU between steps.

- The page now vendors webgpu-kit v0.9.0 where it had v0.2.1, which also updates its ONNX executor. On SwiftShader the six networks differ from the CPU executor by at most 1.84e-5, the same as with v0.2.1.
- Colab T4: search 818–2,195 ms in JavaScript, 26–47 ms on the GPU; orientation stage 1,112–2,595 ms and 136–208 ms (`results/deskew_t4.json`). Search times are the median of 5 runs; stage times come from whole-page runs, the slower of 2. The VM's CPU is slower than the Mac's, and the JavaScript search was not tuned for speed, so the ratio does not carry over to the Mac.
- What is left of the stage on the GPU is mostly the orientation network.
- Oskar's Mac (GPU bridge job `indra-tiny-deskew-2`, `results/deskew_mac.json`): search 171–265 ms in JavaScript, 2–3 ms on the GPU; orientation stage 214–314 ms and 7–15 ms; whole page 394–1,197 ms and 181–990 ms.
