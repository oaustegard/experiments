# ilogs-web

An unofficial WebGPU port of the language model inside [ilogs](https://github.com/voyage-ai/ilogs) (Voyage AI,
Apache-2.0), a lossless text compressor. ilogs tokenizes the text, has a small model predict each next token, and
spends about -log2 p bits on it with a range coder. The model runs in integer arithmetic so that every machine computes
the same probabilities, which the decoder needs to retrace the encoder. This port computes the same integers
as the ilogs CPU engine (PyTorch), bit for bit: from token ids, through all 13 layers, to the coding bounds of the
next token, which are the cumulative counts that bracket that token's probability interval. Matching bounds are what
a browser needs to decompress archives that the `ilogs` command-line tool writes, and to write archives that the tool
can read.

The page is at [austegard.com/experiments/ilogs-web/](https://austegard.com/experiments/ilogs-web/). It downloads the
model, keeps it in the browser's cache, runs a self-test, and decompresses `.ilog` files that the `ilogs` tool wrote
with its default coder, `ilogs-gpu-v21.1` (the model and coding settings the tool uses unless told otherwise; its
name says nothing about the machine that wrote the file). It also compresses files of up to 4 MiB into `.ilog`
archives; for the golden inputs (below) these are byte for byte what the tool writes, except for the short
free-text field in which each archive names the program that wrote it.

## Status

| step | what | state |
|---|---|---|
| 1 | the model in WGSL, checked integer for integer against the ilogs CPU engine | done: every kernel, the 13-layer engine and the output head match on the three golden scenarios (below) |
| 2 | decompress an archive made by the `ilogs` tool | done for inputs under 32 MiB: every golden archive (below) decodes byte-identical; the version-2 layout, which the tool writes only for larger inputs, is not read yet |
| 3 | compress in the browser | done for inputs up to 4 MiB: on the golden inputs the archives equal the tool's except for the writer-name field; not yet done: a run on a real GPU (`bench/bridge_zip.js`) and decompressing a page-made archive with the tool itself (`ilogs -d`) |

Decompression lives in `web/codec/`, plain ES modules that also run under Node. An ilogs archive splits the token
stream into segments of up to 16,384 tokens, each range-coded on its own, so the page decodes many segments at once:
each step runs one batch on the GPU that holds the next positions of every segment in progress. The range decoder
runs on the CPU, and so do a cheap guesser (the drafter) that proposes up to three next tokens (the model then checks all of them in
the same step, so a good guess saves steps) and the n-gram statistics some archives mix into the model's
probabilities. Two halves of the segments take turns, so the CPU work of one half overlaps the GPU work of the other.
Before the model runs, ilogs rewrites the text in ways the decoder undoes afterwards: it moves typed values such as
timestamps and long JSON strings into side streams, replaces repeated runs with copies of earlier ones, and merges
frequent token pairs into single ids. The page reverses each of these and checks the result against the length and
CRC32 the file records.

Compression (`web/codec/zip.js`) runs the same stages forwards. Because every token is known in advance, each GPU step
feeds up to 128 positions of a segment at once rather than one, and the range coder, the LZMA2 blocks (a WebAssembly
build of liblzma 5.4.5, `web/codec/lzma.wasm`, so the blocks match the tool's) and the archive writer run on the CPU.
The page can then decode its own archive on the GPU and compare it with the input before offering the download; that
check is on by default. The 4 MiB limit is the largest of the tool's size tiers covered by tests so far.

`test/golden-arch/` holds golden archives that `ref/dump_archive.py` wrote with the ilogs source itself, each with
every intermediate stage of the reference's compression and decompression: G1 (log lines), G2 (the short segments
ilogs uses for small inputs, and marker tokens between repeated blocks), G4 (bytes that are not valid UTF-8), G6
(JSON lines) and G7 (n-gram statistics mixed in). The script also writes G3, self-test variants kept out of the
repository, and G5, the version-2 layout. The Node tests decode each archive byte-identical on a stand-in engine that
answers from the recorded intervals, and `test/units/unzip.js` decodes G1 on the WebGPU engine: byte-identical, in
614 s on SwiftShader, Chromium's CPU emulation of WebGPU.

The golden scenarios are token streams that `ref/dump_golden.py` runs through the ilogs CPU engine, recording every
intermediate tensor: A interleaves three streams of single tokens and resets one of them, B feeds one stream four
tokens per step, and C runs one stream for 600 tokens. All checks so far ran on SwiftShader; real-GPU speed is not
measured yet. `bench/bridge_job.js` (the engine check against the scenarios, plus a benchmark) and
`bench/bridge_unzip.js` and `bench/bridge_zip.js` (decompress and compress the golden archives) are jobs for the GPU bridge, a page on the author's laptop that runs
WebGPU jobs posted to a private GitHub repository.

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
| `web/worker.js` | the module worker that owns the GPU: loads the model, runs the self-test, decompresses and compresses |
| `web/engine.js` | the engine: `step` runs a batch of rows through the layers and queries the head, `query` asks the head again |
| `web/codec/` | the codec: `unzip.js` (a file to its bytes), `decode.js` (the segment scheduler), `zip.js` (bytes to a file), `encode.js` (the compression schedule), the range coder, drafter, n-gram mixture, tokenizer, ilogs's text stages, the archive writer and `lzma.wasm` with its build in `lzmawasm/` |
| `web/wgsl/` | the kernels: int8 GEMMs, norms, q/k norm and RoPE, integer softmax attention, MLP, head and CDF; `i64.wgsl` emulates 64-bit integers |
| `web/model.js`, `web/source.js` | download, hash check and cache of the weights; tensor layout |
| `web/selftest.json` | the first 64 tokens of golden scenario C and their reference bounds |
| `test/` | unit and page tests (below) |
| `tools/make_pack.py` | writes the same tensor layout to disk as a pack of shards, which the unit tests load |
| `ref/` | the scripts that record golden data from the ilogs CPU engine |
| `bench/` | jobs for the GPU bridge: `bridge_job.js` checks the engine and times it, `bridge_unzip.js` decompresses the goldens, `bridge_zip.js` compresses them |
| `DESIGN.md`, `DESIGN-2.md` | the designs of step 1 (the op table, the integer recipes) and step 2 (the decoder) |

The debug log of the page and the unit tests comes from `../gpu-bridge/web/relay.js` in this repository.

## Tests

Run from `ilogs-web/` in a checkout of this repository, with Node and the `playwright` package and its Chromium
installed:

    node test/run.mjs --unit gemm --unit attn --unit head        # one or more units from test/units/
    node test/run.mjs --unit engine --param scen=A,B,C           # all 13 layers and the head, step by step
    node test/run.mjs --unit unzip --param arch=G1               # decompress a golden archive on the WebGPU engine
    node test/page.mjs                                           # the page: load, decompress G1, self-test, reload from the cache
    node --test test/codec/*.test.mjs                            # the decoder under Node, on a stand-in engine

The first four start headless Chromium on SwiftShader and need the three things below, none of them committed; the
codec tests need only Node and `model/`.

- `model/`: `model.safetensors`, `config.json`, `ilogs.json`, `tokenizer.json`, `tokenizer_config.json` and
  `pairs/p4096_a1bg/pairs.npy` from the Hugging Face revision above.
- `pack/`: the output of `python3 tools/make_pack.py model pack`.
- `golden/`: the output of `python3 ref/dump_golden.py --out golden --model model/model.safetensors`, then
  `python3 ref/dump_head.py`. Both scripts import the ilogs source (`voyage-ai/ilogs` at commit `3a5538ef`, on
  `PYTHONPATH`) and need PyTorch.

Each unit compares every output it computes with the golden data. Without `golden/`, the gemm, norm, qk and attn
units fall back to `test/golden-smoke/`, a small committed slice of scenario A; they still need `pack/`.

`index.html?log=1` opens a panel that lists each step of the page as it happens, with a Copy button. Those records
are uploaded only from a browser that holds the GPU bridge's access token, which only Oskar's devices have.
