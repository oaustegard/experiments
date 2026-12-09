# specter3-late-wgsl

The query encoder of [allenai/specter3-late](https://huggingface.co/allenai/specter3-late) on hand-written WGSL, for
searching a late-interaction paper index from a browser tab. `web/late.js` turns a query's token ids into one
128-dim unit vector per kept token, the vectors the model's MaxSim scoring takes; `web/tokenizer.js` produces the
ids. The document side is not here: documents are encoded once, offline, and the index is compressed with remex
(see [shimmer/domain-msd Arm G](../shimmer/domain-msd/RESULTS.md)).

SPECTER3-late is a fine-tune of perplexity-ai/pplx-embed-v2-late-0.6b: Qwen3.5's 12-layer text stack (hidden
1024), Gated DeltaNet on the even layers and gated attention on the odd ones, attention bidirectional, then a
1024 → 128 Dense head. The checkpoint also holds a vision tower, which the query encoder does not use.

## Status

The engine matches the PyTorch reference on the same weights (worst token cosine 0.99999988 over 90 token
vectors, in headless Chromium on SwiftShader) for every format it reads: gq4 and int8 layer matrices, int8 and
4-bit token tables. Which format ships is open: `run/quant.py` is measuring each on the MSD queries.

## Files

| File | What |
|---|---|
| `run/late.py` | The reference: the query encoder in plain PyTorch from `modeling_qwen3_5.py` and the checkpoint's sentence-transformers modules; worst 1 − cos 1.2e-7 against `MultiVectorEncoder.encode_query` in fp32 |
| `run/ref.py` | Writes `test/fixture.json` (5 queries: ids, instruction span, kept tokens) and `test/vectors.f32` from the HF model |
| `run/quant.py` | The weight-format sweep: calibration data, Hessians, rotated GPTQ, MSD retrieval per variant (`results/quant.json`) |
| `run/export.py` | One streamable `.bin` plus `web/manifest.json`; `--check` decodes the file with numpy alone, compares it with the quantizer's weights and writes `test/vectors-<variant>.f32` |
| `run/tok_cases.py` | `test/tok_cases.json`: Python token ids for 945 query strings |
| `web/late.js` | `LateEngine`: streaming loader, 14 kernels, `encode(ids)` |
| `web/tokenizer.js` | `@huggingface/tokenizers` 0.2.0 wrapper; a query is token 248077 ("[Q] ") then the text's ids |
| `test/check.mjs` | Engine parity in headless Chromium on SwiftShader WebGPU, at WebGPU's default device limits |
| `test/tok_check.mjs` | Tokenizer parity in Node: 945/945 queries identical to Python |

## Checks

```
python3 specter3-late-wgsl/run/export.py gq4 --rtn --manifest web/manifest-rtn.json   # 391 MB test pack
python3 specter3-late-wgsl/run/export.py --check --manifest web/manifest-rtn.json
node specter3-late-wgsl/test/check.mjs --manifest web/manifest-rtn.json                 # from the repo root
```

The token table, 248,320 × 1024, is most of the file: 254 MB as int8, 147 MB at 4 bits. It is split into row
ranges so no buffer passes WebGPU's default 128 MiB binding limit.
