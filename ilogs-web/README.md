# ilogs-web

A WebGPU port of the integer language model inside [ilogs](https://github.com/voyage-ai/ilogs) (Voyage AI,
Apache-2.0), the lossless text compressor that codes each token with the probabilities of a small model. The port
computes the same integers as the ilogs CPU reference, bit for bit, from token ids through all 13 layers to the
coding bounds of the next token. Matching bounds are what a browser needs to decompress archives that the `ilogs`
CLI writes, and to write archives that the CLI can read.

The page is at [austegard.com/experiments/ilogs-web/](https://austegard.com/experiments/ilogs-web/). It downloads
the model, keeps it in the browser's cache, and runs a self-test. Decompression and compression are not built
yet.

## Status

| step | what | state |
|---|---|---|
| 1 | the model in WGSL, checked integer for integer against the reference | done: every kernel and the 13-layer engine with the output head match on golden scenarios A, B and C |
| 2 | decompress an archive made by the `ilogs` CLI | designing (range coder, tokenizer and pairs, decode loop) |
| 3 | compress in the browser | after step 2 |

All checks so far ran on SwiftShader, Chromium's CPU implementation of WebGPU. There the self-test takes about
0.5 s per token, which says nothing about a real GPU. `bench/bridge_job.js` measures a real GPU through the
GPU bridge; its first results are pending.

## The model

[imodels/ilogs-lm](https://huggingface.co/imodels/ilogs-lm) at revision `99b2285d538279cedc980d7236bd9801c9afc66b`:
Qwen3-0.6B pruned to 13 layers, quantized to int8 and run in integer arithmetic (format `ilogs-int-v3`).
`model.safetensors` is 405,275,820 bytes with sha256 `034f5cc8c83be1b2c9042ca94592b327ad9120c16722a1d963bcc3b032070d3d`.
The page fetches that file from Hugging Face, checks the hash, and stores it with the Cache API, so a second visit
loads it in about 2 s without the network. `web/source.js` lays the tensors out for the GPU in memory.

The GPU needs the WGSL feature `packed_4x8_integer_dot_product` (int8 dot products); the page reports it when a
browser lacks it.

## Layout

| path | contents |
|---|---|
| `index.html`, `web/app.js` | the page |
| `web/worker.js` | the module worker that owns the GPU: loads the model, runs the self-test |
| `web/engine.js` | the engine: `stepRows` runs a batch of tokens through the layers, `headCdf` gives coding bounds |
| `web/wgsl/` | the kernels: int8 GEMMs, norms, q/k norm and RoPE, integer softmax attention, MLP, head and CDF; `i64.wgsl` emulates 64-bit integers |
| `web/model.js`, `web/source.js` | download, hash check and cache of the weights; tensor layout |
| `web/selftest.json` | 64 tokens of golden scenario C and their reference bounds |
| `test/` | unit and page tests (below) |
| `ref/` | the scripts that produce golden data from the ilogs reference |
| `bench/` | the real-GPU check and benchmark job for the GPU bridge |
| `DESIGN.md` | the step-1 design: the op table, the integer recipes and the work units |

## Tests

    node test/run.mjs --unit gemm --unit attn --unit head        # one or more units from test/units/
    node test/run.mjs --unit engine --param scen=A,B,C           # all 13 layers and the head, step by step
    node test/page.mjs                                           # the page: load, self-test, reload from the cache

Both runners start headless Chromium on SwiftShader. Most units need the golden data in `golden/`, and the units
that load weights and the page test need the model in `model/`; neither is committed. `ref/dump_golden.py` and
`ref/dump_head.py` produce the golden data by running the ilogs source (`voyage-ai/ilogs` at commit `3a5538ef`) on the CPU, and the units compare every output against it.
`test/golden-smoke/` holds a small committed subset.

Opening `index.html?log=1` turns on the agent log, which records each step of the page for debugging (see
`../gpu-bridge/web/relay.js`).
