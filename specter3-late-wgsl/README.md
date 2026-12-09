# specter3-late-wgsl

The query encoder of [allenai/specter3-late](https://huggingface.co/allenai/specter3-late) on hand-written WGSL, for
searching a late-interaction paper index from a browser tab. `web/late.js` turns a query's token ids into one
128-dim unit vector per query token, the vectors SPECTER3-late's MaxSim scoring takes; `web/tokenizer.js` produces
the ids. Documents are encoded once, offline, and their token vectors compressed with remex; measurements of both on
a biomedical catalog (MSD, Meso Scale Discovery) are in [shimmer/domain-msd Arm G](../shimmer/domain-msd/RESULTS.md).

SPECTER3-late is a fine-tune of perplexity-ai/pplx-embed-v2-late-0.6b: Qwen3.5's 12-layer text stack (hidden
1024), Gated DeltaNet on the even layers and gated attention on the odd ones, attention bidirectional, then a
1024 → 128 Dense head. The checkpoint also holds a vision tower, which the query encoder does not use.

## Use

A query is the token "[Q] " (id 248077), an instruction, then the question. The engine drops the instruction's
tokens from the output, as the checkpoint's InstructionMask module does, so the vectors cover "[Q] " and the
question.

```js
import { LateEngine } from "./late.js";
import { loadTokenizer } from "./tokenizer.js";
const m = await (await fetch("manifest.json")).json();
const tok = await loadTokenizer("./model/", m.q_token);          // tokenizer.json + tokenizer_config.json
const eng = await LateEngine.create(device, m, "weights.bin");     // device: a WebGPU GPUDevice
const instr = "Instruct: Given a biomedical question, find relevant scientific papers using their title and abstract.\nQuery: ";
const { vecs, n } = await eng.encode(tok.query(instr + "IL-6 in sepsis"));   // Float32Array(n * 128), unit rows
```

`encode` also returns `span`, the dropped instruction positions, and `raw`, the vectors before the drop and the
normalization. One query holds at most 256 tokens (`create(..., { maxTokens })` raises it).

## Weights

`run/export.py` writes one file that the page streams straight into GPU buffers, plus `web/manifest.json`. The layer
matrices are gq4 (4-bit codes on Lloyd-Max levels with an fp16 scale per 32 weights, stored in a randomized-Hadamard
basis that the engine applies to the activations) or int8 per output row. The token table, 248,320 × 1024, is most of
the file: 254 MB as int8, 147 MB at 4 bits. It is split into row ranges so no buffer passes WebGPU's default 128 MiB
binding limit.

The shipped pack, `web/manifest.json` with `out/late-gq4-embed_rtn4.bin` (283.5 MB), holds gq4 layer matrices fitted
by GPTQ (calibrated on 1,500 SPECTER-Bench queries) and a 4-bit token table (asymmetric, fp16 scale and 4-bit zero
point per 32). `run/quant.py` chose it by retrieval on the MSD fixture: 260 identifier and 181 description test
queries with the biomedical instruction, scored by MaxSim against bf16 document tokens. Change in R@10 against the
bf16 query encoder (paired bootstrap, 95% CI); token cosine to fp32 over all 634 queries:

| weights | size | token cosine mean / worst | identifier | description |
|---|---|---|---|---|
| bf16 (R@10) | 988 MB | 1 | 0.889 | 0.403 |
| int8 layers, bf16 table | 749 MB | 0.99987 / 0.997 | −0.000 [−0.002, +0.001] | −0.001 [−0.003, +0.002] |
| int8 table alone | 734 MB | 1.00000 / 1.000 | −0.001 [−0.002, 0.000] | −0.001 [−0.002, 0.000] |
| 4-bit table alone | 626 MB | 0.99963 / 0.981 | −0.001 [−0.002, 0.000] | −0.005 [−0.009, −0.001] |
| gq4 layers | 644 MB | 0.99659 / 0.946 | −0.003 [−0.005, −0.001] | −0.003 [−0.008, +0.002] |
| plain 4-bit layers (rounded, zero point per 32) | 648 MB | 0.96453 / 0.793 | −0.005 [−0.010, +0.001] | −0.025 [−0.039, −0.012] |
| int8 layers, 4-bit table | 388 MB | 0.99950 / 0.980 | −0.000 [−0.002, +0.001] | −0.005 [−0.009, −0.001] |
| **gq4 layers, 4-bit table (shipped)** | **283 MB** | 0.99617 / 0.888 | −0.003 [−0.005, −0.000] | −0.005 [−0.011, +0.002] |

GPTQ in the rotated basis takes 4-bit layers from −0.025 to −0.003 on description queries. The 4-bit table costs
0.005 on descriptions whatever the layers are. Results: `results/quant.json`.

## Status

The engine matches the PyTorch reference on the same weights for every format it reads: on the shipped pack the worst
token cosine is 0.99999993 over 90 token vectors, in headless Chromium on SwiftShader (a CPU WebGPU) at WebGPU's
default device limits. It has not run on a real GPU yet, and no page hosts it.

## Files

| File | What |
|---|---|
| `run/late.py` | The reference: the query encoder in plain PyTorch from `modeling_qwen3_5.py` and the checkpoint's sentence-transformers modules; worst 1 − cos 1.2e-7 against `MultiVectorEncoder.encode_query` in fp32 |
| `run/ref.py` | Writes `test/fixture.json` (5 queries: ids, instruction span, kept tokens) and `test/vectors.f32` from the HF model |
| `run/quant.py` | The weight-format sweep: calibration data, Hessians, GPTQ, MSD retrieval per variant (`results/quant.json`) |
| `run/export.py` | The `.bin` and manifest; `--check` decodes the file with numpy alone, compares it with the quantizer's weights and writes `test/vectors-<variant>.f32` from `run/late.py` on the decoded weights |
| `run/tok_cases.py` | `test/tok_cases.json`: Python token ids for 945 query strings |
| `web/late.js` | `LateEngine`: streaming loader, kernels, `encode(ids)` |
| `web/tokenizer.js` | `@huggingface/tokenizers` 0.2.0 wrapper; `query(text)` is 248077 then the text's ids |
| `test/check.html`, `test/check.mjs` | Engine parity: `check.mjs` serves the repo, opens `check.html` in headless Chromium and compares every token vector with `test/vectors-<variant>.f32` |
| `test/tok_check.mjs` | Tokenizer parity in Node: 945/945 queries give Python's ids |

## Checks

Needs the checkpoint (`huggingface-cli download allenai/specter3-late`, with `SPECTER3_LATE_DIR` set to the
directory holding its files), Python with torch, safetensors and tokenizers (sentence-transformers for `run/ref.py`),
and Node with Playwright's Chromium. From this directory:

```
python3 run/export.py gq4 --rtn --manifest web/manifest-rtn.json   # out/late-gq4-rtn-int8row.bin, 391 MB
python3 run/export.py --check --manifest web/manifest-rtn.json     # test/vectors-gq4-rtn-int8row.f32
node test/check.mjs --manifest web/manifest-rtn.json               # PASS at token cosine >= 0.99999
```

Without `--rtn`, gq4 needs `run/quant.py data`, `hess` and `gptq` first. The tokenizer check runs from a directory
where `@huggingface/tokenizers@0.2.0` is installed: `node <this dir>/test/tok_check.mjs`.
