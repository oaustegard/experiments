# RESULTS: Cohere Transcribe 2 Nano from a 4-bit pack on hand-written WebGPU kernels

Cohere Transcribe 2 Nano runs in the browser from a 216 MB download: its weights stored as 4-bit codes and read by
our own WebGPU kernels. That costs +0.06 points of English word error rate (WER) against the full-precision model,
with a 95% interval from −0.07 to +0.20, and −0.01 points on 13 other languages. One pack serves all 14 languages
the model supports, with a language selector. The demo is [live](https://austegard.com/experiments/cohere-transcribe-pack/web/),
and [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html) offers it as an engine next to
`whisper-pack`. The model is Apache-2.0, from [CohereLabs](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano).

## Model

Nano has 456M parameters; at full precision its weights are 1,824 MB. The encoder is a 24-layer FastConformer
(width 768) over 128-bin log-mel features, followed by a projection to 1024 and a 4-layer decoder with grouped-query
self-attention and cross-attention. A CTC head on encoder layer 8 gives word timestamps at 80 ms resolution by
forced alignment. The decoder is prompted with the task, punctuation, verbatim or clean mode, and a language tag
or "unknown language"; the page's Auto option sends the latter.

The 14 languages share one vocabulary of 16,384 tokens, 10,130 of them pure ASCII. An English-only pack would drop
only the output rows of the non-ASCII tokens, about 6 MB of 216, so there is no English-only pack.

## Packing schemes

Each weight matrix is stored as small integers times scales. "r15" means codes in ±15 with one scale per row;
"g128r7m" means codes in ±7 (4 bits) with one scale per group of 128 weights along the row, the clipping range
chosen by a mean-squared-error search. "tab=r63" keeps the token embedding, which is also the output layer, at
±63. Changes are WER points against full precision, with paired bootstrap 95% intervals. English is 600
LibriSpeech utterances (300 test-clean, 300 test-other, 1.1 h); the other languages are 50 FLEURS test utterances
each for Arabic, German, Greek, Spanish, French, Italian, Japanese, Korean, Dutch, Polish, Portuguese, Vietnamese
and Chinese, pooled (650 utterances). Full precision scores 2.23% on English and 6.04% on the 13.

| scheme | download (gzip) | English | 13 languages |
|---|---:|---:|---:|
| full precision | 1,824 MB | 2.23% | 6.04% |
| all=r63 | 358 MB | +0.00 (−0.04, +0.04) | −0.06 (−0.14, +0.03) |
| all=r15,tab=r63 | 246 MB | +0.03 (−0.09, +0.14) | +0.01 (−0.23, +0.27) |
| **all=g128r7m,tab=r63** | **218 MB** | **+0.06 (−0.07, +0.20)** | **−0.01 (−0.36, +0.28)** |
| all=g128r7m | 213 MB | +0.04 (−0.09, +0.17) | +0.14 (−0.24, +0.49) |
| all=r7 | 180 MB | +0.28 (+0.11, +0.47) | +0.72 (+0.39, +1.13) |
| all=g32r3m | 183 MB | +0.45 (+0.23, +0.68) | +0.87 (+0.44, +1.26) |
| all=g64r3m | 167 MB | +0.43 (+0.24, +0.64) | +1.53 (+0.95, +2.15) |

The table holds 8 of the 20 schemes measured; all are in [`results/table.json`](results/table.json). Every
scheme with 4-bit or wider codes has an interval that includes zero on both sets. Per-row 4-bit (`r7`) and every
3-bit scheme cost measurable accuracy, and the other languages lose about twice as much as English. Grouping
the 4-bit scales in 128s removes that loss for 38 MB more than `r7`.

The shipped pack is `all=g128r7m,tab=r63`, named `nano-g128`: 243.7 MB of weights, 216.2 MB gzipped in four
shards. On the GPU the engine keeps the 4-bit codes packed eight to a 32-bit word, so the weights occupy 251.8 MB
there; the per-row 7-bit pack used before needed 458.2 MB.

## Engine

The engine is [`web/cohere.js`](web/cohere.js), with mel features in [`web/mel.js`](web/mel.js), the tokenizer in
[`web/tokenizer.js`](web/tokenizer.js), CTC alignment in [`web/align.js`](web/align.js) and long-audio handling in
[`web/transcribe.js`](web/transcribe.js). Audio over 35 s is cut at the quietest 0.1 s window within 5 s of each
35 s mark, as the reference implementation does. The kernels come from `_lib/wgsl`; the 4-bit matrix multiply
and matrix-vector kernels unpack codes in registers.

[`run/ref.py`](run/ref.py) is a NumPy reference that reads the pack. On 8 clips it produces the same tokens as
the Hugging Face model with the same weights (`--check --pack`). [`test/check.mjs`](test/check.mjs) runs the
WebGPU engine in headless Chromium on SwiftShader against fixtures from the reference: 5 cases pass with identical
text and word times within 0 ms. The published page, in the same headless setup, transcribed a 7.3 s
LibriSpeech clip from the 4-bit pack word for word.

## Speed

On one Mac (Apple, Chrome 158), from raw audio to text with word timestamps, median of repeated runs, the 7-bit
pack (`r15,tab=r63`):

| clip | mel | encode | decode | align | total |
|---|---:|---:|---:|---:|---:|
| 10 s | 49 ms | 30 ms | 66 ms | 4 ms | 141 ms |
| 26 s | 98 ms | 60 ms | 146 ms | 7 ms | 311 ms |
| 46 s, 2 pieces | 134 ms | 129 ms | 305 ms | 17 ms | 585 ms |

<!-- 4BIT -->

Loading the 7-bit pack from R2 took 39.2 s on that machine, cold. Text matched the Hugging Face model on all three
clips. The job is [`bridge/time-job.js`](bridge/time-job.js), run through the GPU Bridge.

## Limits

Speed is measured on one machine. WER is measured on read speech (LibriSpeech, FLEURS) only, with 50 utterances
per non-English language, which is why those intervals are wide. The page does not offer translation: the model
transcribes only. A browser port of the ONNX export exists as the Hugging Face Space
[hexbuild/cohere-transcribe-2-nano-browser](https://huggingface.co/spaces/hexbuild/cohere-transcribe-2-nano-browser);
it is not compared here.

## Reproducing

[`run/sweep.py`](run/sweep.py) scores a list of schemes with the Hugging Face model (transformers from git main,
`models/cohere_asr_v2`); [`run/make_kaggle.py`](run/make_kaggle.py) wraps it as a Kaggle notebook that splits the
schemes over two T4 GPUs. [`run/table.py`](run/table.py) builds the table. [`run/pack.py`](run/pack.py)
`--scheme` writes a pack and [`run/shard.py`](run/shard.py) `--upload` gzips and uploads it.
