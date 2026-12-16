# Indra Tiny in a browser tab

## Answer

Datalab's Indra Tiny OCR runs in a browser tab at <https://austegard.com/experiments/indra-tiny/web/>. Its six networks, 952 KB in all, run on hand-written WGSL kernels with no onnxruntime. On all 10 test pages the page writes the same markdown as indra-ocr 1.3.1's Python package. <!-- @evidence[[results/parity.json#pages_same_markdown]] -->

On a Mac in Chrome 158 (Apple metal-3 adapter), a page takes 352 to 1,170 ms once the models are loaded, and loading them takes 60 ms. <!-- @evidence[[results/parity.json#model_load_ms]] --> Without WebGPU the networks run in JavaScript on the CPU, which took 30.5 s for one page in a 4-vCPU container.

Indra Tiny's recognizer knows 1,697 characters, mostly Latin, Cyrillic, Devanagari, Greek and Bengali. It has no Chinese, Japanese, Korean, Thai, Arabic or Hebrew characters, and on those scripts it writes Latin look-alikes. <!-- @evidence[[results/vocab_scripts.json#chars]] -->

[`indra-browser/`](../indra-browser/RESULTS.md), the full Indra model in the browser, reported 54 to 97 ms a page on a Mac on its own test pages. Indra Tiny's page runs two stages mostly in JavaScript on the CPU. The orientation stage, which includes a skew search, takes 191 to 272 ms on every page. The table reader takes up to 644 ms on pages that have tables.

Indra Tiny is also an OCR choice in [anything-to-text](https://austegard.com/web-utilities/anything-to-text.html).

## Findings

1. The JavaScript port reproduces the Python package on the same pixels. All 10 pages match on markdown, line count, every line's text, rotation and skew. (`results/parity.json`, `per_page.*.same_markdown`, `same_line_texts`) <!-- @evidence[[results/parity.json#pages]] --> The match holds for the same 8-bit gray pixels. A color PNG dropped on the page is converted with OpenCV's RGB-to-gray weights, while `cv2.imread(path, IMREAD_GRAYSCALE)`, which `run/ref.py` uses, goes through libpng's conversion. On `handwriting_letter.png` the two differ by one gray level on 44% of pixels, and the page then reads 24 lines where Python reads 25.
2. Each network matches its reference on seeded random inputs (`run/check_cpu.mjs`, `run/check_gpu.mjs`), and the recognizer's character ids match exactly.
   - The WGSL executor stays within 1.84e-5 of the JavaScript CPU executor. It was checked on SwiftShader in headless Chromium (`results/check_gpu_swiftshader.txt`).
   - The CPU executor stays within 1.53e-5 of onnxruntime-node (`results/check_cpu.txt`).
3. On the Mac, the page times split by stage as follows (`results/parity.json`, `per_page.*.js_stage_ms`):
   - Orientation and deskew take 191 to 272 ms on every page.
   - Recognition takes 107 to 551 ms. It scales with the number of lines: 25 lines on `handwriting_letter`, 139 on `multi_column`.
   - Line detection takes 37 to 96 ms.
   - The table reader takes 170 to 644 ms on the four pages where it finds a table.
   - A batch of 16 line crops, 400 pixels wide, goes through the recognizer in 37 ms. <!-- @evidence[[results/parity.json#rec_batch_16x400_ms]] -->
4. The orientation stage runs the orientation network on the GPU and a skew search on the CPU. The search rotates a 150-pixel thumbnail 46 times, then an 800-pixel thumbnail about 24 to 37 times, and scores the row profile of each rotation. In a 4-vCPU Linux container the search alone takes 529 to 935 ms a page (`results/skew_cpu.json`). <!-- @evidence[[results/skew_cpu.json#skew_ms_max]] --> indra-browser runs the same kind of sweep on the GPU; that port has not been tried here.
5. With the CPU backend (`?backend=cpu`), `tilted_memo` took 30.5 s in headless Chromium in the same container: 4.6 s for orientation, 8.5 s for detection and 17.3 s for recognition (`results/page_smoke_cpu.txt`).
6. Eight of the ten test pages are the example images in the datalab-to/indra repository, and Datalab drew its layout boxes and labels onto most of them. Indra Tiny reads those labels as text, for example "Section-Header". Four pages are mostly Chinese, Korean or Thai, which come out as Latin look-alikes because those scripts are not in Indra Tiny's vocabulary (`results/vocab_scripts.json`). The Python package writes the same output, so these pages test parity only. (`results/parity.json`)

## Method

**Reference.** `run/ref.py` runs indra-ocr 1.3.1 (`pip install indra-ocr==1.3.1`) with `OrtOCR(models, threads=1)` and its defaults:

- no running headers and footers (`furniture=False`);
- no word models, no math and no picture channel.

It runs on 8 example images from the [datalab-to/indra](https://github.com/datalab-to/indra) repository (`assets/examples/*.png`) and the 2 in `examples/samples/`. For each page it saves the 8-bit gray input and the Python result. All CPU-only runs, the Python reference included, ran in a 4-vCPU Linux container used for this work. The Python timings in `results/parity.json` come from that container, not the Mac, so they are not a speed comparison.

**Models.** The six ONNX files in `web/models/` are Datalab's [`datalab-to/indra-tiny`](https://huggingface.co/datalab-to/indra-tiny), unchanged:

| file | role |
|---|---|
| `det.onnx` (111 KiB) | line detector |
| `rec.onnx` (291 KiB) | CTC recognizer, 1,697 characters |
| `orient.onnx` (59 KiB) | page orientation, 5 classes |
| `order.onnx` (273 KiB) | reading-order and layout transformer; it also sees line thumbnails |
| `tsr_split.onnx` (77 KiB) | table row and column separators |
| `tsr_rel.onnx` (140 KiB) | table cell relations |

Together they are 952 KiB, which Datalab and this write-up call 952 KB.

`meta.json` holds the vocabulary and settings. `table_verify.json` holds the table verifier's logistic weights.

**Engine.** The engine is written fresh for this experiment:

- `web/onnx.js` reads the ONNX protobuf.
- `web/graph.js` folds constants and runs the graph on the CPU. It is both the reference executor and the fallback.
- `web/wgsl.js` runs the remaining graph on WebGPU, one WGSL kernel per op family. 1x1 convolutions run as matrix multiplies, and reductions over short rows use one thread per output.
- The recognizer gets two extra nodes, Softmax and ReduceMax, so the browser reads back the peak probability of each frame instead of the 1,698-way logits.

**Pipeline.** `web/tiny.js` ports the tiny path of `indra_ocr/pipeline.py`:

- skew search and orientation, including the 1.3.1 rule that sends sideways pages to a read-and-compare;
- tiled detection for pages whose long side exceeds 4,096 pixels;
- recognition with a line confidence floor of 0.5;
- reading order with line thumbnails;
- tables.

`web/tables.js` ports `table_rel.py` and `table_verify.py`. `web/layout.js`, `web/text.js`, `web/imgproc.js` and `web/uprops.js` come from `indra-browser/`. Two patches were needed:

- `uprops.js` gained the Unicode punctuation, symbol and Latin-name bits that the table word ids use. Exceptions to its regex approximations are taken from Python's `unicodedata` in `web/models/uexc.json`, by `run/unicode_props.py` and `run/unicode_exceptions.mjs`.
- `layout.js` gained the table blocks.

**Checks.**

- `run/check_cpu.mjs`: the CPU executor against onnxruntime-node.
- `run/check_gpu.mjs`: the WGSL executor against the CPU executor, in headless Chromium.
- `run/check_pages.mjs`: whole pages against the reference, in headless Chromium.
- `run/bridge/job.js`, sent by `run/bridge/submit.sh` over the GPU bridge to Oskar's Mac. It runs every page twice and times the second pass. `run/summarize.py` turns its result into `results/parity.json`.
- `run/skew_time.mjs`: times the skew search.
- `run/page_smoke.mjs`: drives `web/index.html` itself.

## Log

### 2026-12-16

Datalab released Indra Tiny under Apache-2.0 with indra-ocr 1.3.1, tagged 2026-12-15. Oskar asked for a dedicated page and an anything-to-text option, and then for a WGSL port rather than onnxruntime-web. The port and the checks were done in one Claude Code on the web session.

- Two bugs had to be fixed before the page matched Python.
  - A Resize kernel read its scales from the wrong word of the parameter buffer, which broke the detector and the table splitter.
  - The table reader's morphological run test did not match OpenCV's opening.
- The headless SwiftShader run matched Python on the first 5 pages before it was stopped to save time.
- The Mac run through the GPU bridge (job `indra-tiny-1`) then matched on all 10 pages.
