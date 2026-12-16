# ilogs-web

An unofficial WebGPU port of the language model inside [ilogs](https://github.com/voyage-ai/ilogs) (Voyage AI,
Apache-2.0), a lossless text compressor. ilogs tokenizes the text, has a small model predict each next token, and
spends about -log2 p bits on it with a range coder. The model runs in integer arithmetic so that every machine computes
the same probabilities, which the decoder needs to retrace the encoder. This port computes the same integers
as ilogs's own CPU engine (PyTorch), bit for bit: from token ids, through all 13 layers, to the coding bounds of the
next token, which are the cumulative counts that bracket that token's probability interval. Matching bounds are what
a browser needs to decompress archives that the `ilogs` command-line tool writes, and to write archives that the tool
can read.

The page is at [austegard.com/experiments/ilogs-web/](https://austegard.com/experiments/ilogs-web/). It downloads the
model, keeps it in the browser's cache, and runs a self-test. Decompression and compression are not built yet.

## Status

| step | what | state |
|---|---|---|
| 1 | the model in WGSL, checked integer for integer against the ilogs CPU engine | done: every kernel, the 13-layer engine and the output head match on the three golden scenarios |
| 2 | decompress an archive made by the `ilogs` tool | designing: range coder, tokenizer with ilogs's 4,096 merged token pairs, decode loop |
| 3 | compress in the browser | after step 2 |

The golden scenarios are token streams that `ref/dump_golden.py` runs through the ilogs CPU engine, recording every
intermediate tensor: A interleaves three streams of single tokens and resets one of them, B feeds one stream four
tokens per step, and C runs one stream for 600 tokens. All checks so far ran on SwiftShader, Chromium's CPU
emulation of WebGPU, where the self-test takes about 0.5 s per token; real-GPU speed is not measured yet.
`bench/bridge_job.js` is the same check plus a benchmark for a real GPU, sent through the GPU bridge (a page on
Oskar's laptop that runs WebGPU jobs posted to a private GitHub repository).

## The model

[imodels/ilogs-lm](https://huggingface.co/imodels/ilogs-lm) at revision `99b2285d538279cedc980d7236bd9801c9afc66b`:
Qwen3-0.6B pruned to 13 layers, quantized to int8 and run in integer arithmetic (format `ilogs-int-v3`).
`model.safetensors` is 405,275,820 bytes with sha256
`034f5cc8c83be1b2c9042ca94592b327ad9120c16722a1d963bcc3b032070d3d`. The page fetches that file from Hugging Face,
checks the hash and stores the file with the Cache API; later visits read it from there. `web/source.js` converts its
tensors into the layout the kernels read.

The kernels need the WGSL feature `packed_4x8_integer_dot_product` (int8 dot products). In a browser without it,
loading the model fails with a message that names the feature; there is no fallback. It has been tested only in
Chromium so far.

## Layout

| path | contents |
|---|---|
| `index.html`, `web/app.js` | the page |
| `web/worker.js` | the module worker that owns the GPU: loads the model, runs the self-test |
| `web/engine.js` | the engine: `stepRows` runs a batch of tokens through the layers, `headCdf` gives coding bounds |
| `web/wgsl/` | the kernels: int8 GEMMs, norms, q/k norm and RoPE, integer softmax attention, MLP, head and CDF; `i64.wgsl` emulates 64-bit integers |
| `web/model.js`, `web/source.js` | download, hash check and cache of the weights; tensor layout |
| `web/selftest.json` | the first 64 tokens of golden scenario C and their reference bounds |
| `test/` | unit and page tests (below) |
| `tools/make_pack.py` | writes the same tensor layout to disk as a pack of shards, which the unit tests load |
| `ref/` | the scripts that record golden data from the ilogs CPU engine |
| `bench/` | the real-GPU check and benchmark job for the GPU bridge |
| `DESIGN.md` | the step-1 design: the op table, the integer recipes and the work units |

The debug log of the page and the unit tests comes from `../gpu-bridge/web/relay.js` in this repository.

## Tests

Run from `ilogs-web/` in a checkout of this repository, with Node and the `playwright` package and its Chromium
installed:

    node test/run.mjs --unit gemm --unit attn --unit head        # one or more units from test/units/
    node test/run.mjs --unit engine --param scen=A,B,C           # all 13 layers and the head, step by step
    node test/page.mjs                                           # the page: load, self-test, reload from the cache

Both runners start headless Chromium on SwiftShader. They need three things that are not committed:

- `model/`: `model.safetensors`, `config.json` and `ilogs.json` from the Hugging Face revision above.
- `pack/`: the output of `python3 tools/make_pack.py model pack`.
- `golden/`: the output of `python3 ref/dump_golden.py --out golden --model model/model.safetensors`, then
  `python3 ref/dump_head.py`. Both scripts import the ilogs source (`voyage-ai/ilogs` at commit `3a5538ef`, on
  `PYTHONPATH`) and need PyTorch.

Each unit compares every output it computes with the golden data. Without `golden/`, the gemm, norm, qk and attn
units fall back to `test/golden-smoke/`, a small committed slice of scenario A; they still need `pack/`.

`index.html?log=1` opens a panel that lists each step of the page as it happens, with a Copy button. Those records
are uploaded only from a browser that holds the GPU bridge's access token, which only Oskar's devices have.
