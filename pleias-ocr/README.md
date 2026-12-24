# pleias-ocr

A web page that turns a scan, a photo of a page or a PDF into markdown inside the browser tab. It is an unofficial port
of [Pleias-OCR](https://huggingface.co/PleIAs/Pleias-OCR), PleIAs' set of small OCR models (MIT), to JavaScript and
WebGPU. PleIAs did not make or review it.

Input is an image or a PDF, one page at a time. Output is markdown, with formulas in LaTeX and tables in HTML. It reads
Latin, Cyrillic, Greek, Chinese, Japanese, Korean, Arabic, Hebrew and a set of other scripts such as Devanagari and Thai.
It needs a browser with WebGPU.

Started 2026-12-24; status: built and checked against the Python original, not yet run on a real GPU. It scores 66.2 on 480
pages of Omni Parse Bench, against 69.5 for Datalab's Indra.

## Documents

- [`RESULTS.md`](RESULTS.md): how closely it matches the original, how it scores, how much GPU memory it takes
- [`NOTICE.md`](NOTICE.md): licences

## Folders

- `web/`: the page. `engine.js` reads a page, `nets-gpu.js` runs the networks on WebGPU, `worker.js` keeps both off the
  main thread.
- `run/`: the checks, the Python reference recorder (`ref.py`), the benchmark (`opb_eval.py`) and the weight packer
  (`pack.py`). Each file starts with how to run it.
- `results/`: the files behind the numbers in `RESULTS.md`.

To try it locally, run `sh run/fetch_models.sh` and then `node run/page_smoke.mjs IMAGE`, which opens the page in headless
Chromium on a software GPU and takes many minutes for a page.

More in the repo [index](../README.md#pleias-ocr--pleias-ocr-in-a-browser-tab).
