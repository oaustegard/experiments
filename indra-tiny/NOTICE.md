# Licences and third-party material in indra-tiny

## Indra Tiny model files (Apache-2.0)

`web/models/{det,rec,orient,order,tsr_split,tsr_rel}.onnx`, `web/models/meta.json` and `web/models/table_verify.json` are Datalab's Indra Tiny release (https://huggingface.co/datalab-to/indra-tiny), copyright Datalab, unchanged. They are under the Apache License 2.0, whose text ships beside them as `web/models/LICENSE.txt`. `web/models/uexc.json` is generated here from Python's `unicodedata` by `run/unicode_props.py` and `run/unicode_exceptions.mjs`.

## Indra OCR code (Apache-2.0)

`web/tiny.js`, `web/tables.js`, `web/layout.js`, `web/text.js`, `web/imgproc.js`, `web/uprops.js` and `run/ref.py` port the tiny path of Datalab's indra-ocr 1.3.1 (https://github.com/datalab-to/indra, Apache License 2.0, copyright Datalab) to JavaScript. They follow its source closely, so they are treated as derivative works and are distributed under Apache-2.0 terms as well as the repository's MIT licence. The full Apache text is in `web/models/LICENSE.txt`. The changes against indra-ocr: the networks run as WebGPU kernels (`web/wgsl.js`) or a JavaScript graph executor (`web/graph.js`) instead of ONNX Runtime, and image operations run in JavaScript instead of OpenCV. `web/layout.js`, `web/text.js`, `web/imgproc.js` and `web/uprops.js` started as `indra-browser/`'s ports of indra-ocr 1.1.2.
