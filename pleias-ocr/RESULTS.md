# Pleias-OCR in a browser tab

## Answer

[This page](https://experiments.austegard.com/pleias-ocr/web/) turns a scan, photo or PDF page into markdown in a browser with WebGPU, without sending it anywhere. It is an unofficial port of Pleias-OCR, PleIAs' set of small MIT-licensed models. It reads most major scripts and downloads 9.7 MB first.

**Use it for formulas and handwriting; for tables and multilingual pages, [Indra](../indra-browser/web/) did better.** Those categories were picked after seeing the scores, so treat them as leads. On 480 pages of Omni Parse Bench, a public test of document reading, Pleias-OCR scored 66.2 out of 100 <!-- @evidence[[results/scores.json#overall.browser_int8]] --> and Datalab's Indra 69.5. <!-- @evidence[[results/scores.json#overall.indra]] -->

**The port matches PleIAs' Python program when both use the same weights.** With the original weights, the markdown and document structure were identical on 36 of 36 test pages <!-- @evidence[[results/parity.json#fixtures_fp32.identical]] --> and on 120 of 120 pages from the benchmark. <!-- @evidence[[results/parity.json#bench_fp32.identical]] --> The page downloads smaller 8-bit weights, which score about the same but change some words on most pages (finding 3).

**No whole page has been checked on WebGPU yet.** The matches and the 66.2 come from running the models in onnxruntime, a CPU library. On WebGPU each model was tested separately and gave the same answers, on a GPU emulated in software. Speed on a real GPU is not measured, and phones are untested.

## Findings

1. **It scores below Indra overall.** The gap is 3.3 points, with a 95% interval of 1.0 to 5.9. (`results/opb480_browser.json`) On the same 480 pages:

   | system | overall | text | tables | layout |
   |---|---|---|---|---|
   | Pleias-OCR, 8-bit weights, in Python with the page's arithmetic | 66.2 | 72.3 | 56.5 | 69.7 |
   | Pleias-OCR, original weights | 65.7 | 72.3 | 55.3 | 69.5 |
   | Indra | 69.5 | 75.1 | 65.3 | 68.1 |
   | OCRia-nano-1.5 | 68.2 | 73.0 | 68.4 | 63.1 |
   | Nemotron 3.5 Parse | 69.5 | 66.3 | 67.7 | 74.5 |

   The last three rows are other document readers, with the results the benchmark publishes for these pages. PleIAs' model card gives higher scores, 73.5 for Pleias-OCR and 74.7 for Indra 1.2 (`results/model_card_scores.json`). We have not found out why, so compare the scores here only with each other. (`results/scores.json`, `results/opb480_fp32_systems.json`)
2. **Formulas and handwriting are its strengths; tables and multilingual pages are its weak spots.** These categories were picked out of 29 after seeing the scores, and have no intervals, so read them as leads and not as tested claims. Scores are for the 8-bit weights. (`results/scores.json`, `categories`)

   | category | tests | Pleias-OCR | Indra |
   |---|---|---|---|
   | arXiv formulas (`olmo_arxiv_math`) | 385 | 84.2 | 69.6 |
   | formulas in old scans (`olmo_old_scans_math`) | 37 | 43.2 | 24.3 |
   | handwriting (`frbench_handwriting`) | 81 | 51.8 | 37.0 |
   | handwriting (`handwriting_samples`) | 64 | 37.5 | 20.3 |
   | tables (`tables_derived`) | 1444 | 78.2 | 87.0 |
   | multilingual PDFs (`multiling_finepdfs`) | 149 | 64.4 | 85.2 |
   | multilingual, retypeset (`multiling_retypeset`) | 75 | 49.3 | 78.7 |

3. **Storing the weights as 8-bit integers cost no accuracy that this test can detect, but it changes the text of most pages.** The files shrink from 114.4 to 31.4 MB, <!-- @evidence[[results/weights.json#total_mb.served]] --> of which 9.7 MB is downloaded first and the rest when a page needs it. <!-- @evidence[[results/weights.json#first_mb]] --> The score moved by +0.5 points, with a 95% interval of −0.4 to +1.3. The markdown itself is identical on only 47 of 480 pages. <!-- @evidence[[results/int8_text_change.json#identical_markdown]] --> The median page shares 97.6% of its words with the original weights' output, and 57 pages share less than 80%. <!-- @evidence[[results/int8_text_change.json#overlap_below_80pct]] --> (`results/int8_text_change.json`)
4. **With the 8-bit weights, 118 of 120 benchmark pages match Python.** <!-- @evidence[[results/parity.json#bench_int8.identical]] --> The other two are a dense page of numbers and an old algebra page. On both, the networks' outputs differ from Python's only in the last digits of a float, and that is enough to change the text. Given Python's recorded network outputs, the JavaScript writes Python's document on both. (`results/parity_diagnosis.txt`)
5. **One known gap remains: OpenCV's cubic resize.** The port is one gray level off on 1,041 pixels of the formula crops, 0.0046% of them. (`results/check_img.txt`) That changed no compared page with the page's arithmetic, but it could change a symbol on another page of formulas.
6. **Each network gives Python's answers on WebGPU in the cases that were run.** On a software GPU, 51 recorded calls covering all 14 networks matched: no character id differed, and the floats were within 1.2e-4. A second run of 98 calls, which left out page orientation, line detection and the handwriting line finder, matched too. Line detection was computed at only one of the page sizes it uses. No whole page has been compared with Python on WebGPU. (`results/nets_gpu_swiftshader.txt`, `results/nets_gpu_classes_swiftshader.txt`)
7. **Three networks can need more than 256 MB of GPU memory.** The page aims for 256 MB, or 96 MB on phones, by splitting batches. The first three networks in this table cannot be split, and their need grows with the page. Peaks count everything on the device, including the weights of the networks loaded so far. They were counted with the original weight files and without running the networks; the 8-bit files take the same space, because they are unpacked to 32-bit floats on the GPU. (`results/gpu_memory.json`)

   | network | peak at the 256 MB setting | peak at the 96 MB setting |
   |---|---|---|
   | handwriting line finder (`linenet`) | 769 MB | 769 MB |
   | line detection (`det`) | 443 MB | 442 MB |
   | reading order and tables (`rel2`) | 402 MB | 402 MB |
   | formula encoder (`mathEnc`) | 220 MB | 149 MB |
   | Chinese, Japanese and Korean (`rec_cjk`) | 210 MB | 119 MB |
   | handwriting (`rec_hw_latin`) | 206 MB | 120 MB |
   | Latin, Cyrillic and Greek (`rec_base`) | 177 MB | 134 MB |

   All seven miss the 96 MB target in this test, which loads the weights of all 14 networks one after another. A phone may fail on large pages, and on handwriting first.
## Method

**What was ported.** Upstream's Python pipeline around 14 ONNX networks: page and line orientation, line detection, script routing, five recognizers, a formula reader (encoder and decoder), a handwriting line finder, and `rel2`, which finds reading order and tables. Page orientation, line orientation and the two halves of script routing are separate networks. `web/engine.js` runs it in JavaScript. The networks run on the ONNX executor of [webgpu-kit](https://github.com/oaustegard/webgpu-kit) (`web/nets-gpu.js`).

**Weights.** `run/pack.py` stores each weight matrix of 1,024 or more values as 8-bit integers with a scale per output channel, and the other weights as 16-bit floats. The values passed between layers stay 32-bit floats in the browser. `run/pack.py --fold` writes the same rounded weights back as 32-bit floats; Python runs on those files to compute what the browser does. File sizes are in `results/weights.json`.

**Parity.** `run/ref.py` records upstream's unmodified Python on 36 pages: the 8 upstream samples, some of them also turned, and pages with handwriting, formulas, newspapers, single lines and other scripts. The 120 further pages are benchmark pages, listed in `results/parity.json`. `run/parity.mjs` feeds the same gray pixels to `web/engine.js`, with the networks on onnxruntime-node, and compares the markdown, the markdown with page headers, and the document JSON. All three must be equal. This does not cover the page's own image decoding or PDF rendering.

    node run/parity.mjs FX --ort
    node run/parity.mjs --cases DIR --want DIR --weights DIR --ort

`FX` is the folder `run/ref.py` writes; it is not in the repository. Use NumPy 2.2.6 to write it: 2.5.2 averages long float32 arrays differently, and the last digit changed on 36 of 100 random arrays (`results/numpy_mean.txt`).

**Scoring 8-bit files in Python.** Run the files `--fold` writes. onnxruntime's default session also rounds the inputs of matrix multiplications to 8 bits when it is given the 8-bit files, and the page does not. Python in that session scores 66.6 <!-- @evidence[[results/scores.json#overall.int8_ort_default]] --> and gives the page's text on only 13 of 36 reference pages. <!-- @evidence[[results/parity.json#fixtures_int8_mixed.identical]] --> With the page's arithmetic on both sides, 36 of 36 match. <!-- @evidence[[results/parity.json#fixtures_int8.identical]] -->

**Benchmark.** [Omni Parse Bench](https://huggingface.co/datasets/datalab-to/omni_parse_bench) with its own scorer (`run/opb_eval.py`), on 480 pages drawn at random (`results/opb480_pages.txt`). The overall score is the mean of text, tables and layout. Intervals are the scorer's own 95% intervals for a paired difference, with 1,000 resamples. The page's score was measured in Python on the folded weights; it applies to the browser as far as the parity checks reach.

**Word overlap** in finding 3 is the number of words two texts share, whatever their order, as a share of their average length (`results/int8_text_change.py`).

**GPU checks.** `node run/check_nets.mjs FX --gpu` replays recorded network calls in headless Chromium on SwiftShader, a software implementation of WebGPU. Memory was counted for all 1,020 recorded calls with the original weight files, leaving the computation out.

## Log

### 2026-12-24: port, benchmark and checks

- Ported, scored and checked against Python.
- The 120 benchmark pages found a bug that the 36 reference pages missed: 119 matched. <!-- @evidence[[results/parity.json#bench_fp32_before_fix.identical]] --> OpenCV computes a resize scale as `1 / (dst / src)`, and `src / dst` can differ in the last bit and pick another row. With that fixed, all pages were run again.
- Next: a run on a real GPU (`run/bridge/`), for speed, for memory, and for whole pages compared with Python.
