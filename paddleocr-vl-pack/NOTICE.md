# Licences and third-party material in paddleocr-vl-pack

The experiment's own code is MIT (the repository's `LICENSE`, copyright Oskar Austegard). The models, and the
processing the code reproduces, come from Apache-2.0 projects. The full Apache-2.0 text is in `LICENSE-APACHE-2.0` in
the repository's `tesseract-gpu/` directory.

## PaddleOCR-VL-1.8 (Apache-2.0)

The weight packs the page downloads (Cloudflare R2, `models/paddleocr-vl-pack/{int8,q4,full}/`) are made by
`run/pack.py` from PaddlePaddle's [PaddleOCR-VL-1.8](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8)
(PaddlePaddle, Apache License 2.0). The changes: q, k and v are concatenated into one matrix per layer, as are the
decoder's gate and up projections; the vision MLP and patch embedding are zero-padded to multiples of 64 and 16; the
unused vision head is left out; and, in the int8 and 4-bit packs, the weights are rounded to integer codes with fp16
scales (`run/quant.py`). `vocab.json` is derived from the model's `tokenizer.json`. Distributed under Apache-2.0 with
this notice of modification.

## PP-DocLayoutV4 (Apache-2.0)

`models/paddleocr-vl-pack/layout/pp-doclayoutv4.onnx` is PaddlePaddle's
[PP-DocLayoutV4_onnx](https://huggingface.co/PaddlePaddle/PP-DocLayoutV4_onnx) (Apache License 2.0) with one change:
the stem MaxPool's `ceil_mode` attribute is set to 0 (`run/layout_onnx_webgpu.py`), which leaves its output unchanged
because that pool has stride 1 and SAME padding.
`layout/pp-doclayoutv4-int8.onnx`, which the page loads, is the same graph with its convolution and matrix weights
stored as int8 codes and per-channel scales behind `DequantizeLinear` nodes (`run/layout_quant.py`).

## Processing reproduced from transformers (Apache-2.0)

`web/preprocess.js` and the prompt layout in `web/paddle.js` follow transformers' PaddleOCR-VL image processor and
processor; `web/layout.js` follows its PP-DocLayoutV4 image processor (bicubic resize, box decoding and the
reading-order graph) ([huggingface/transformers](https://github.com/huggingface/transformers), Apache License 2.0).
`web/tokenizer.js` follows the decoder section of the model's `tokenizer.json`.

## Libraries loaded at run time

onnxruntime-web 1.31.1 (MIT, from jsDelivr) runs the layout model; KaTeX 0.16.9 (MIT) renders formulas and pdf.js
3.11.174 (Apache-2.0) renders PDF pages, both from cdnjs. The PP-OCRv6 readers come from this repository's `ppocr-pack/` (see its
`NOTICE.md`).

## Test data

The page's sample images load from their own hosts: `hf-internal-testing/transformers-synthetic-assets` on Hugging Face
(PaddleOCR's documentation examples) and the sample folder of IBM's Granite Docling V2 playground Space. The sweep and
the layout study read pages of [OmniDocBench](https://huggingface.co/datasets/opendatalab/OmniDocBench) (OpenDataLab),
which states no licence; no page or crop is committed, and `results/` holds only model outputs, scores and the short
ground-truth strings they are scored against.
