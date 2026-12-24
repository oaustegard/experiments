# Licences and third-party material in pleias-ocr

This folder is a web page that reads a scanned page into markdown in the browser. It is an unofficial port of PleIAs' Pleias-OCR, a set of small OCR models with Python code around them. PleIAs did not make or review it.

## Pleias-OCR models and code (MIT)

The web page downloads the weights of PleIAs' Pleias-OCR (https://huggingface.co/PleIAs/Pleias-OCR) from Cloudflare R2 storage. They are changed from the original: `run/pack.py` stored them as 8-bit integers. `run/fetch_models.sh` puts a local copy in `web/models/`.

`web/engine.js`, `web/det.js`, `web/route.js`, `web/crops.js`, `web/rec.js`, `web/hw.js`, `web/math1d.js`, `web/layout.js`, `web/tablefmt.js` and `web/markdown.js` port to JavaScript the Python code in PleIAs' repository. PleIAs' code uses ONNX Runtime and OpenCV; the port uses WebGPU and JavaScript.

Upstream's model card says `license: mit` and, under "License", "MIT License." PleIAs' repository has no licence file and no copyright line for Pleias-OCR (checked 2026-12-24). The publisher is PleIAs. The standard MIT text is:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## webgpu-kit (MIT)

`web/webgpu-kit/` is a vendored copy of the `onnx/` module of webgpu-kit (https://github.com/oaustegard/webgpu-kit, MIT, copyright 2026 Oskar Austegard; text in `web/webgpu-kit/LICENSE`).

## pdf.js (Apache-2.0)

For a PDF, the page loads Mozilla's pdf.js 4.10.38 from cdnjs. This folder has no copy of it.

## Everything else (MIT)

The rest of `web/` and `run/` is under the MIT licence of `oaustegard/experiments`. `web/uexc.json` lists the characters that Python and JavaScript classify differently, generated from Python's `unicodedata`.
