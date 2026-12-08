# unlimited-svg-pack: plan and shared contract

Goal (Oskar, 2026-12-08): run [baidu/Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG) (image -> editable SVG,
MIT) as a web app in a browser tab, on hand-written WGSL kernels, from a quantized pack. It follows the shape of
`paddleocr-vl-pack/` (read its `RESULTS.md`, `web/paddle.js`, `run/pack.py`, `run/shard.py`, `test/check_engine.mjs`
before writing code). The shared kernel library is `_lib/wgsl/` (README there). Several agents work in this directory
at once: **touch only the files your task names, do not edit `_lib/`, do not commit** (the coordinator commits).

## Local resources

| what | where |
|---|---|
| HF snapshot (bf16 safetensors 6.7 GB, modeling code, tokenizer) | `/home/user/models/usvg/` (`modeling_unlimitedsvg.py`, `deepencoder.py`, `modeling_deepseekv2.py`) |
| Python with the pinned reference stack (torch 2.6 CPU, transformers 4.46.3, cairosvg, scikit-image) | `/home/user/venvs/usvg/bin/python` |
| Quant arithmetic and scheme grammar (the contract; do not change it) | `run/quant.py` |
| Headless Chromium + Playwright for SwiftShader WebGPU checks | `require('playwright')`; see `paddleocr-vl-pack/test/check_engine.mjs` for flags |
| Machine | 4 vCPU, 15 GB RAM, no GPU. Long jobs: `nohup` is fine inside your own run, but keep peak RAM < 12 GB |

## Model facts (verify against the code; correct this table in your report if wrong)

- Input: `ImageOps.pad` to S x S (S = 2048 for the real model), bicubic, gray (127,127,127) fill, alpha flattened onto
  white first, then normalize mean 0.5 std 0.5. Prompt `"<image> SVG:"`, `crop_mode=False`, `base_size=image_size=S`.
- Vision ("DeepEncoder"): SAM ViT-B (patch 16, width 768, 12 blocks, 12 heads, windowed attention with window 14
  except global blocks 2/5/8/11, decomposed relative position bias, abs pos_embed 64x64 interpolated to the grid),
  neck (1x1 conv 768->256, LN2d, 3x3 conv, LN2d), net_2 (3x3 s2 256->512), net_3 (3x3 s2 512->1024): S/64 x S/64
  tokens of 1024. CLIP-L (24 layers, width 1024, 16 heads) takes those SAM features in place of its patch embedding,
  plus class token and interpolated position table. Concat CLIP (minus class token) and SAM features -> 2048 ->
  linear projector -> 1280. Then each row of the q x q grid (q = S/64) gets `image_newline` appended, and
  `view_seperator` follows the grid: q*(q+1)+1 image rows (1,057 at S = 2048, 73 at S = 512).
- Decoder: DeepSeek-V2 style, 12 layers, hidden 1280, MHA 10 heads x 128 (no MLA), RMSNorm, RoPE (check theta and
  any scaling), layer 0 dense SwiGLU MLP (6848), layers 1-11 MoE: router softmax over 64 experts, greedy top-6
  (check norm_topk_prob and routed_scaling_factor), plus 2 shared experts as one 1792-wide SwiGLU. Vocab 129,280,
  untied lm_head, bos 0, eos 1. Max context 32,768.

## Reference dumps (`out/ref/<case>/`, written by `run/ref.py`)

Cases: `icon512` and `icon2048` (the same simple synthetic fixture image at S = 512 and S = 2048; the image file
lives in `test/fixtures/`), plus `<case>-q4` variants made with `--scheme all=g32r7`. Each case dir holds
`meta.json` (S, prompt ids, image span start/length, eos, scheme, list of arrays with shape/dtype, the exact
module path each array came from) and `.npy` float32 arrays:
`pixels` [3,S,S] (model input), `sam_patch` (after patch embed + pos), `sam_block{1,2,11}` (after those blocks,
[Hp,Wp,768]), `sam_out` [1024,q,q] (after net_3), `clip_out` [q*q+1,1024], `proj_out` [q*q,1280],
`img_rows` [q*(q+1)+1,1280] (with newline and separator rows), `prompt_embeds` [T,1280], `dec_h{0,1,11}` [T,1280]
(after those layers, prefill), `router1` [T,64] (layer 1 router probabilities), `logits_last` [129280] (prefill),
`greedy_ids` [n] (first 64 greedy tokens; more for the 512 case is welcome), `greedy_logits` [n,129280] f16 OK.
The fp32 reference must not exceed RAM: run SAM's global attention per head or per query chunk (16,384 tokens at
S = 2048 makes a 12.9 GB score tensor otherwise), keep routed-expert weights in bf16 or as int8 codes and dequantize
per call (bf16 -> fp32 is exact; a `-q4` reference must dequantize codes with `quant.dequant`, never store c*s in bf16).

## Pack (`out/packs/<name>/`, written by `run/pack.py --scheme S --out ...`)

`manifest.json` + `weights.bin` (+ gzip shards from `run/shard.py`), paddleocr-vl-pack's record formats
(`i8`, `q4` low nibble = even column, code+8; `bf16`; `f32` vectors). Layout decisions:
- Decoder q|k|v fused [3840,1280]; MLP gate|up fused (dense [13696,1280]; shared [3584,1280]).
- Routed experts: per layer ONE gate|up record of N = 64*1792 rows (expert e owns rows e*1792 .. e*1792+1791, gate
  rows first then up rows) and ONE down record of N = 64*1280 rows, K = 896. q4 groups never straddle rows.
- SAM qkv [2304,768] as in the checkpoint; convs as [Cout, Cin*kh*kw]; vectors f32.
- Manifest also carries: config (all dims above), `prompt` (ids with the image span marked), `eos`, scheme, and per
  shard the tensor names it holds. Shards ~64 MB raw, cut at tensor boundaries, gzip.
- First packs: `q4` = `all=g32r7` (parity + default), `int8` = `all=r127` (fallback).

## Web interfaces (all ES modules in `web/`)

```js
// web/pack.js (pack agent)
const pack = await Pack.open(baseUrl, { onProgress(fraction, label) {} });   // reads manifest.json
pack.manifest; pack.has(name); const rec = pack.record(name);
const bytes = await pack.bytes(name);   // Uint8Array view; fetches + gunzips the shard holding it (Cache Storage),
                                        // never assembles the whole pack in one ArrayBuffer
// web/vision.js (vision agent)
const vis = await Vision.create(device, pack, { size: S });
const rows = await vis.encode(pixels);  // pixels Float32Array [3*S*S] normalized; returns GPUBuffer f32
                                        // [q*(q+1)+1, 1280] = img_rows, ready for the decoder (no readback)
// web/decoder.js (decoder agent)
const dec = await Decoder.create(device, pack, { maxCtx });
const out = await dec.generate(promptIds, imageStart, rows, { maxTokens, temperature, topK, seed, onTokens(ids), signal });
// out = { ids: Int32Array, prefillMs, decodeMs, tokPerS, stopped: "eos"|"max"|"abort" }
// web/usvg.js (decoder agent): USVG.load(device, packUrl, opts) wires the three; model.svg(pixels, opts)
// web/preprocess.js (web agent): toPixels(imageBitmapOrCanvas, S) -> Float32Array, matching PIL ImageOps.pad
// web/tokenizer.js (detok agent): const tok = await Tokenizer.load(url); const d = tok.decoder(); d.push(id) -> text; d.flush()
```

## Checks every engine must pass before it is called done

- SwiftShader parity against `out/ref/icon512-q4/` with the `q4` pack: each dumped intermediate within 1e-3 of max
  |ref| (report the actual numbers), prefill logits argmax equal, and the first 32 greedy ids identical.
- Kernel-level parity cases for every new kernel against a float64 JS or NumPy reference (`test/`).
- No full-pack ArrayBuffer, no per-token `mapAsync` stall that blocks the GPU queue (batch readbacks).
