# Licences and third-party material in indra-tiny

## Indra Tiny model files (Apache-2.0)

The page reads Datalab's Indra Tiny release (https://huggingface.co/datalab-to/indra-tiny), copyright Datalab, unchanged, from Cloudflare R2 storage: `det.onnx`, `rec.onnx`, `orient.onnx`, `order.onnx`, `tsr_split.onnx`, `tsr_rel.onnx`, `meta.json` and `table_verify.json`. They are under the Apache License 2.0, whose full text is in `web/models/LICENSE.txt`. `run/fetch_models.sh` puts a local copy in `web/models/`.

## Indra OCR code (Apache-2.0)

`web/tiny.js`, `web/tables.js`, `web/layout.js`, `web/text.js`, `web/imgproc.js` and `web/uprops.js` port to JavaScript the code that Datalab's indra-ocr 1.3.1 runs for the Indra Tiny models (https://github.com/datalab-to/indra, Apache License 2.0, copyright Datalab). They follow its source closely, so they are treated as derivative works and are distributed under Apache-2.0 terms as well as the repository's MIT licence; the Apache text is in `web/models/LICENSE.txt`. The changes against indra-ocr are that the networks run as WebGPU kernels (`web/webgpu-kit/onnx/gpu.js`) or a JavaScript graph executor (`web/webgpu-kit/onnx/graph.js`) instead of ONNX Runtime, and that image operations run in JavaScript instead of OpenCV. `web/layout.js`, `web/text.js`, `web/imgproc.js` and `web/uprops.js` are shared with the sibling experiment `indra-browser/`, which ported indra-ocr 1.1.2.

## webgpu-kit (MIT)

`web/webgpu-kit/` is a vendored copy of the `onnx/` module of webgpu-kit v0.2.0 (https://github.com/oaustegard/webgpu-kit, MIT, its licence in `web/webgpu-kit/LICENSE`). `web/webgpu-kit/webgpu-kit.lock.json` pins the release commit and each file's hash.

## Everything else (MIT)

`web/app.js`, `web/index.html`, `web/style.css` and everything under `run/` are under the repository's MIT licence. `run/ref.py` runs indra-ocr itself as the reference. `web/models/uexc.json`, also served from R2, lists Unicode property exceptions generated here from Python's `unicodedata` by `run/unicode_props.py` and `run/unicode_exceptions.mjs`; it is MIT.
