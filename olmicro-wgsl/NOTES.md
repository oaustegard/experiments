
## Reference forward pass (run/olmicro.py, run/ref.py)

`run/olmicro.py` is the model in plain torch, written from `modeling_olmicro.py`, taking a flat fp32
state dict keyed like the release. `st = m.new_state(); m.forward(ids, st)` is prefill for several ids
and a decode step for one; the recurrent delta rule runs token by token in both. `python3
olmicro-wgsl/run/ref.py` checks it against Hugging Face (torch fallback, no flash-linear-attention),
prints the tables and writes `test/fixture.json` and `test/logits.f32` (9 x 100352 float32, row 0 =
last prefill position, row i = decode step i, which consumes `greedy[i-1]`).

The math as implemented (x is the residual stream [T, 640]; every norm is `x * rsqrt(mean(x^2) + eps) * w`):

- **Embedding.** `x = table[id] * 25.298...` (sqrt 640), then `embed_norm` (eps 1e-6). The scale is
  redundant after an RMSNorm (dropping it moves logits by 8e-6) but is in the model.
- **Layer.** `x += post_attention_layernorm(op(input_layernorm(x)))`, then
  `x += post_feedforward_layernorm(mlp(ffn_layernorm(x)))`; eps 1e-6 for all four. `op` is DeltaNet on
  layers 0-3 and 5-8, attention on 4 and 9.
- **MLP.** `down(silu(gate(h)) * up(h))`, 640 -> 5120 -> 640, no biases anywhere.
- **DeltaNet, inputs.** `q, k = q_proj h, k_proj h` (1024 = 8 heads x 128), `v = v_proj h` (2048 = 8 x
  256). Each goes through its own causal depthwise conv, kernel 4, no bias, then SiLU:
  `out[t] = silu(sum_j w[c,0,j] * xin[t+j])` over `xin = [3-row tail; x]`, so `w[:,0,3]` hits the
  current token. The tail is the last 3 conv inputs (pre-SiLU), zeros at the start.
- **DeltaNet, gates.** `beta = 2 * sigmoid(b_proj h)` and `g = -exp(A_log) * softplus(a_proj h + dt_bias)`,
  one scalar of each per head per token (A_log, dt_bias are [8]).
- **DeltaNet, recurrence.** `q = l2norm(q) * 128^-0.5`, `k = l2norm(k)`, where `l2norm(x) = x *
  rsqrt(sum(x^2) + 1e-6)`. Per head, with S [128 k, 256 v]: `S *= exp(g)`; `kv = S^T k`;
  `S += k (x) ((v - kv) * beta)`; `out = S^T q` (read AFTER the write).
- **DeltaNet, output.** Per 256-wide head row: `rms(out, eps 1e-5) * o_norm.weight [256] * silu(g_proj h)`
  (norm, then weight, then gate; the weight is shared by all heads), concatenated to 2048, `o_proj`.
- **Attention.** `q, k, v = q_proj h, k_proj h, v_proj h` (8 heads x 128), RMSNorm(128, eps 1e-6) on each
  q and k head (weights [128]), no positional encoding at all, scores `q.k / sqrt(128)`, causal softmax over
  the K/V cache (K stored post-norm), then the 1024-wide output times `sigmoid(attn_gate h)`
  elementwise, then `o_proj`.
- **Head.** `model.norm` (1e-6), then `lm_head` (separate [100352, 640] matrix; it differs from the embedding).
- **Tokens.** The tokenizer adds no BOS or EOS (`bos_token` null, post-processor is an empty template), so
  ids are the bare text; eos is 100257.

Checked against HF on the 41-token prompt plus 8 greedy steps: cosine 1.0 (1-cos <= 7e-14), max |logit
diff| <= 8.6e-6, greedy 9/9. Recurrent prefill vs HF's chunked prefill at every position: max |diff| 1.7e-5
(41 tokens) and 2.6e-5 (177 tokens, three 64-chunks); the states after prefill (S, conv tails, K, V) agree to
1.4e-6 (S, scale 0.9-5.1) and 5.3e-6 (conv tails, K, V); per-layer hidden states to 2.4e-7 (final norm 4.8e-6).

Things a WGSL port must not miss (the first four were injected into olmicro.py and scored against the fixture):
- `o_norm` eps is 1e-5, hard-coded in the release; `rms_norm_eps` (1e-6) never reaches it. With 1e-6:
  cosine 0.9982.
- `beta` is `2 * sigmoid`, not `sigmoid` (allow_neg_eigval): cosine 0.9989 without the 2.
- The conv taps are in cross-correlation order (`w[:,0,3]` on the current token); reversed: cosine 0.936.
- `l2norm` puts the eps under the rsqrt on the sum of squares. `x / (|x| + eps)` keeps cosine 1.0000007
  but moves logits by 9.4e-3, so a cosine gate alone will not catch it; compare max |diff| too.
- Only q is scaled by 128^-0.5 (after its l2norm); k is not. HF runs the rule, `g` and `beta` in fp32; torch's
  softplus is linear above 20, so use `max(x,0) + log(1 + exp(-|x|))` rather than `log(1 + exp(x))`.
- The two attention layers are 4 and 9, so layer 9 (last) is attention. No RoPE and no position input:
  the K/V cache holds nothing positional, and only those two layers grow with context.
- Every tensor in the release is bf16, including A_log, dt_bias, the norms and the conv taps. Upcast to
  fp32 is exact. Ranges on the prompt: residual stream <= 4.8, raw MLP output <= 98 (before its post-norm),
  final-norm output <= 21, logits within +-13, |S| <= 5.1.

## Engine (web/olmicro.js)

`web/olmicro.js` is Olmicro in hand-written WGSL, built on lfm-wgsl's `lfm3.js`. It has the same surface:
`OlmicroEngine.create(device, manifest, urlOrSource, {onProgress})`, `reset()`, and `forward(ids)`, which returns
the last token's logits as a Float32Array. Several ids are a prefill, run in chunks of 128 tokens. One id is a
decode step. The weights stream from a URL or from `partsSource(manifest.parts)` straight into per-op GPU buffers.

**Files.**
- `run/export.py` writes `out/olmicro-<variant>.bin` and `web/manifest.json`.
  - With no flags, it quantizes the release itself. The layer matrices and lm_head are round-to-nearest onto
    the 4-bit Lloyd-Max levels in the rotated basis (block 128, one fp16 scale per 32, scale = max |w'| / max
    |level|). embed_tokens is rtn4g32.
  - `--packed out/olmicro-<variant>.safetensors` takes `run/quant.py export`'s codes, scales and signs unchanged.
    A mock file in that layout, built from the RTN codes, exported to a .bin byte-identical to the default one.
  - `--head {gq4,rtn4g32,int8row}`, `--embed {rtn4g32,int8row}` and `--r256` choose formats for the
    quantize-here path.
- `run/ref_from_bin.py` decodes the .bin back to a release-keyed fp32 state dict. It runs `run/olmicro.py` on the
  fixture prompt (41 tokens) for prefill plus 8 greedy steps and writes `test/fixture_bin.json` and
  `test/logits_bin.f32`. The release fixture is left alone.
- `node test/check.mjs` runs `test/check.html` in headless Chromium on SwiftShader. It requests the device with
  default limits and loads through `partsSource`. It prints a per-step table and exits 0 when every step has
  cosine >= 0.99999, greedy agrees at every step, and a second prefill after `reset()` matches.

**Format.** The .bin is the engine's weight buffers back to back, each 256-byte aligned. Section offsets inside a
buffer are u32 words in the manifest.
- gq4 is the sweep's layout. Codes are nibbles, low nibble = even k. Scales are fp16 [N, K/32]. W' = LEVELS[code]
  * scale, and the activations are rotated per R-wide block: x' = FWHT(signs_R * x) / sqrt(R), with signs_R =
  `np.random.default_rng(0).choice([-1, 1], R)`. R is the per-matrix `block`, and the manifest carries one sign
  vector per R used. The engine compiles a `rot<R>` kernel for each, so 128 and 256 can mix.
- Fused matrices: DeltaNet q | k | v | g_proj (6144 rows), attention q | k | v | attn_gate (4096), MLP gate | up
  (10240).
- `L{i}.small` holds the f32 small tensors:
  - the four peri-norms
  - DeltaNet: conv taps q | k | v [4096 x 4] (index c*4 + j, j = 3 the current token), A_log, dt_bias, o_norm,
    and a_proj | b_proj [16 x 640]
  - attention: q_norm and k_norm
- `final` holds model.norm, then embed_norm.

**Kernels** (one dispatch each; per layer 14 for DeltaNet, 13 for attention):

| kernel | what | grid |
|---|---|---|
| `embed` | gather token rows (rtn4g32 or int8row) times sqrt(640) | T x 128 threads |
| `rms`, `rmsadd` | RMSNorm over 640 into a buffer, or added to the residual (peri-norm) | T |
| `rot128` (`rot256`) | sign flip, in-workgroup FWHT, / sqrt(R) per block | K/R x T |
| `gq8`, `gq1` | 4-bit Lloyd-Max matmul, 32 columns x 8 k-splits per workgroup (blocks of 32 strided by 8, so K = 640 works), 8 rows per workgroup in prefill, 1 in decode and for lm_head | N/32 x ceil(T/8) |
| `gates` | a_proj, b_proj on the unrotated normed input: g = -exp(A_log) softplus(a + dt_bias), beta = 2 sigmoid(b), softplus as max(x,0) + log(1 + exp(-abs(x))) | T |
| `conv`, `conv_state` | depthwise conv4 + SiLU over q, k and v, with a 3-row tail of pre-SiLU inputs; then the tail update | 64 x T, 64 |
| `delta` | the whole gated delta rule plus the gated o_norm: one workgroup per head, one thread per v column holding its 128 S values in registers, looping over the pass's tokens in order. Per token: l2norm of q and k in workgroup memory (eps inside the rsqrt, q / sqrt(128)); decay; kv = S^T k; rank-1 write; out = S^T q; then rms(out, 1e-5) * o_norm * silu(g) over the head's 256 columns | 8 |
| `qk`, `attn` | per-head RMSNorm of q and k, K and V into a 2048-position cache; causal softmax attention without positions, times sigmoid(attn_gate) elementwise | T x 16, T x 8 |
| `swiglu`, `last` | silu(gate) * up; copy the last row | |
| `head` | only when lm_head is rtn4g32 or int8row (unrotated GEMV); a gq4 head is `rot` + `gq1` | V/32 |

**Choosing the delta kernel.** Kernel cost was measured by ablation on SwiftShader: each kernel was dropped in turn
and the prefill (16 tokens) and decode step were timed again. The 4-bit matmuls take about 80% of prefill
(`gq8`, 12.7 of 15.9 s) and about 95% of a decode step (`gq1`, which includes the 100,352-row lm_head). `delta`
takes about 5% of prefill (0.8 s). So the one-thread-per-(head, v column) recurrence, serial over tokens inside a
single dispatch, does not limit speed, and a chunked prefill form was not written. Real-GPU proportions will
differ, since SwiftShader's numbers come from CPU emulation.

**Buffers** for the default export (`olmicro-rtn.bin`, 156.8 MB, 53 weight buffers):

| buffer | size |
|---|---|
| embed (rtn4g32: codes 32.1 MB, fp16 scales 4.0 MB, zero points 1.0 MB) | 35.4 MiB, the largest |
| head (gq4: codes 32.1 MB, scales 4.0 MB) | 34.5 MiB |
| per layer: qkvg 2.46 MB (DeltaNet) or 1.64 MB (attention), out 0.74 / 0.37 MB, gu 3.69 MB, down 1.84 MB, small 0.10 MB / 10 KB | |
| DeltaNet state, 8 layers: S [8, 128, 256] f32 1 MiB + conv tail 48 KiB each | 8.4 MB |
| attention K and V caches, 2 layers x 2 x [2048, 8, 128] f32 | 33.6 MB (8 MiB each) |
| activations at 128 tokens per pass: x, h, hr, big, c, gb, y, o, q, u, mm, logits and others | about 19 MB |

GPU total (from `create`, without the 0.4 MB readback buffer): 217.8 MB.

The largest binding is 35.4 MiB, well under WebGPU's default `maxStorageBufferBindingSize` of 128 MiB, so the
check runs with default limits and lm_head did not need splitting. Workgroup memory peaks at 9 KB in `attn`
(16 KiB default), and no shader binds more than 6 storage buffers (8 default). With `--head int8row --embed
int8row` the file is 212.4 MB and the largest buffer 61.4 MiB, still under the default. MAX_CTX (2048) only
limits the two attention layers. Each doubling adds 16.8 MB of cache, and `attn` keeps the scores in workgroup
memory, 4 bytes per position, so 4096 is the limit at the default 16 KiB.

**Parity** (`check.mjs`, SwiftShader, default export, against `ref_from_bin.py` on the same dequantized weights;
41-token prompt, prefill plus 8 greedy steps):

```
step       input     cosine    1-cos  max|diff|  engine     ref agree
   0  prefill 41 1.00000000  1.1e-13    7.63e-6    1283    1283   yes
   1        1283 1.00000000  7.5e-14    7.63e-6     574     574   yes
   2         574 1.00000000  9.7e-14    8.58e-6     264     264   yes
   3         264 1.00000000  1.1e-13    8.58e-6     893     893   yes
   4         893 1.00000000  5.6e-14    7.63e-6     315     315   yes
   5         315 1.00000000  8.7e-14    8.58e-6     279     279   yes
   6         279 1.00000000  1.1e-13    1.14e-5    9581    9581   yes
   7        9581 1.00000000  1.2e-13    1.14e-5      11      11   yes
   8          11 1.00000000  5.7e-14    6.68e-6     323     323   yes
```

All nine steps agree on greedy, the worst |diff| is 1.1e-5 on logits within +-13, and a prefill after `reset()`
matches. The int8row head + int8row embed, rtn4g32 head and `--r256` (rot256 on K = 1024 / 2048 / 5120) exports
also pass at cosine 1.00000000 and 9/9.

The weight quantizers themselves are not judged here. Plain RTN moves the prefill logits to cosine 0.9975
against the release (its top-1 is 1283 where the release has 578; the release scores them 11.51 and 11.86), and the sweep's GPTQ
variant should do better.

SwiftShader timings, which say nothing about a real GPU: load 2.7 s from localhost, prefill of 41 tokens 47 s,
decode 3.8 s per token, peak PSS 694 MB against a 152 MB baseline.

## Quantization sweep (run/quant.py, results/quant.json, results/quant_gen.json)

**Recommendation: `gq4+head_gq4+embed_int8`, 183.6 MB.** gq4 (rotated GPTQ onto Lloyd-Max levels, fp16 scale per 32) for
all 80 layer matrices and for lm_head, int8 per row for embed_tokens. Text KL 0.0248, top-1 0.900, ppl 21.58 against the
release's 21.20 (+1.8%), at a third of the release's 551 MB. Files: `out/olmicro-gq4-head_gq4-embed_int8.safetensors`
(packed, 184.0 MB) and `...-deq.safetensors` (dequantized fp32, release tensor names, 1.10 GB). Scoring the deq file
through the reference gives the sweep's numbers exactly (KL 0.024791306712156173, ppl 21.5796).

**Setup.** The release is BF16 for all 192 tensors; the reference is those weights upcast to fp32. Scores are on 8 x 512
tokens of WikiText-2 test (4,088 predictions; each sequence starts with EOS 100257 since the tokenizer has no BOS):
KL(ref || variant) over the ref's top 256, top-1 agreement with ref, perplexity. GPTQ calibration is 48 x 512 tokens of
WikiText-2 train, Hessians from the fp32 model's own activations (one pass), damp 0.01. MB = 1e6 B of codes + scales
(+ zero points) for quantized matrices, 2 B per weight for anything held at the release precision, incl. the small
tensors (norms, conv taps, a/b_proj, A_log, dt_bias). One test set, no confidence intervals.

**K = 640: 128-wide rotation blocks for every matrix** (640 = 5 x 128; 128 divides 640, 1024, 2048 and 5120), so one
block FWHT specialization serves all. Measured against 256 where K % 256 == 0 and 128 for K = 640 (`gq4_r256m`): KL 0.0168
vs 0.0171, top-1 0.9247 vs 0.9244, ppl 21.49 vs 21.42, and the Hessian-weighted output error of the 20 matrices that
have both is 0.995x. A tie, so 128 everywhere.

| variant (layers / lm_head / embed) | MB | text KL | top-1 | ppl |
|---|---|---|---|---|
| ref (bf16 release in fp32) | 551.0 | 0 | 1 | 21.20 |
| rtn8 layers | 404.5 | 0.0008 | 0.979 | 21.22 |
| rtn4 g32 layers | 342.3 | 0.0478 | 0.868 | 22.16 |
| gq4 layers (R=128) | 340.0 | 0.0171 | 0.924 | 21.42 |
| gq4 layers (R=256 where K%256==0) | 340.0 | 0.0168 | 0.925 | 21.49 |
| gq3 layers | 321.6 | 0.0798 | 0.846 | 22.75 |
| lm_head gq4 only | 458.7 | 0.0068 | 0.945 | 21.33 |
| lm_head rtn4 g32 only | 459.7 | 0.0151 | 0.908 | 21.61 |
| lm_head int8 only | 487.0 | 0.0001 | 0.990 | 21.19 |
| embed rtn4 g32 only | 459.7 | 0.0123 | 0.939 | 21.26 |
| embed int8 only | 487.0 | 0.0008 | 0.986 | 21.23 |
| embed Lloyd-Max 4-bit (rotated, no GPTQ) only | 458.7 | 0.0069 | 0.958 | 21.51 |
| gq4 / gq4 head / ref embed | 247.6 | 0.0240 | 0.902 | 21.55 |
| gq4 / rtn4 head / ref embed | 248.6 | 0.0327 | 0.879 | 21.85 |
| gq4 / int8 head / ref embed | 275.9 | 0.0172 | 0.924 | 21.41 |
| gq3 / gq4 head / ref embed | 229.3 | 0.0871 | 0.838 | 22.92 |
| gq4 / gq4 head / Lloyd-Max-4 embed | 155.3 | 0.0307 | 0.889 | 21.88 |
| **gq4 / gq4 head / int8 embed** | **183.6** | **0.0248** | **0.900** | **21.58** |
| gq4 / int8 head / int8 embed | 211.9 | 0.0180 | 0.921 | 21.44 |
| gq3 / gq4 head / int8 embed | 165.3 | 0.0879 | 0.837 | 22.94 |

**Why this one.**
- gq beats plain 4-bit by 2.8x in KL at fewer bytes (0.0171 at 4.50 bits per layer weight vs 0.0478 for rtn4 g32 at
  4.625), so the rotation earns its kernel. gq3 saves 18 MB (10%) over gq4 in the full stack for 3.5x the KL (0.0879 vs 0.0248, ppl 22.94 vs 21.58): not worth it.
- lm_head at gq4 beats rtn4 g32 at the same size (0.0068 vs 0.0151 alone, 0.0240 vs 0.0327 stacked), and uses the layers' own
  decode path. int8 per row is near lossless (0.0001) but costs 28 MB more.
- embed at 4 bits is not cheap: rtn4 g32 costs 0.0123 KL alone (as much as 70% of all the layers at gq4), the rotated
  Lloyd-Max version 0.0069, int8 0.0008. The embedding is scaled by 25.3 and RMS-normalised, and its error goes through all
  ten layers. int8 per row costs +27 MB over 4-bit and needs only a row gather with a per-row scale (`t8` in `_lib/wgsl/kernels.js`, f32 scale there, fp16 here).
- Every upgrade over this point costs about 4 to 5 MB per 0.001 KL (int8 head 28 MB for 0.0068, rtn8 layers 65 MB for
  0.0163, int8 vs Lloyd-Max-4 embed 28 MB for 0.0059), so the frontier is smooth and this is a choice of operating
  point: 155 MB (KL 0.031) if the download matters most, 212 MB (KL 0.018) if quality does.
- Greedy 40-token continuations (`quant_gen.json`) diverge from the release within 1 to 16 tokens at 4 bits, but the recommended
  stack's four stay fluent and on topic ("The capital of France is the city of Paris, ..."; the release itself writes a quiz
  stem; its fibonacci is complete, its "Once upon a time" loops on John, as the release's does). gq3 degrades: repeated sentences and a `# print(n)` loop for `def fibonacci(n):`.

**Packed layout** (`out/olmicro-gq4-head_gq4-embed_int8.safetensors`, read by `run/export.py --packed`). For each of the
81 gq4 matrices `<release name>` (80 layer matrices and `lm_head.weight`):
- `<name>.codes` uint8 [N, K/2]: code k in byte k/2, low nibble = even k (as little-endian u32 words, code k is at bits
  4 (k % 8) of word k / 8). `<name>.scales` fp16 [N, K/32], row-major. `<name>.signs` f32 [128].
- `quant.lloyd4` f32 [16], the Lloyd-Max levels for N(0,1): +-0.12839, 0.38805, 0.65676, 0.94234, 1.25623, 1.61804,
  2.06901, 2.73259. A weight in the rotated basis is `lloyd4[code] * scale`.
- Rotation: block-diagonal along K, 128-wide, Rot = H diag(s) / sqrt(128), H the Sylvester Hadamard in natural order,
  `s = np.random.default_rng(0).choice([-1.0, 1.0], 128)` (the same vector for every matrix; it is stored once per matrix
  anyway). Activations are rotated per block, x' = FWHT(s * x) / sqrt(128), and the matrix acts on x', so W = W' Rot per block.
- `model.embed_tokens.weight.codes` int8 [100352, 640] and `.scales` fp16 [100352] (symmetric, scale = max|w| / 127, w = code * scale).
- Everything else under its release name: fp16, except 33 small tensors that bf16 -> fp16 does not hold exactly (conv taps,
  b_proj, q_norm / k_norm, two a_proj), kept fp32. Metadata `formats` (per matrix: fmt, block, shape), `layout`.
- File 184.03 MB against 183.61 MB counted: the 33 fp32 tensors, the signs and the header.

`python3 run/quant.py export gq4+head_gq4+embed_int8` also checks the file: an independent unpack and dequant equals the
deq file to 7e-8 (fp32 rounding), and a numpy block FWHT on random activations times the rotated-basis weights equals the
deq matmul to 8e-8, i.e. the path the WGSL kernel runs.

**Cost.** On 4 CPUs: Hessians 161 s, GPTQ 332 s for all matrices at 4 bits R=128, 3 bits R=128 and 4 bits R=256
(first layer 28 s for its 18 jobs, so the full 48 x 512 calibration stayed; lm_head 25 s), each variant 15 to 20 s to score
and generate in most runs (ref, rtn8, gq4, gq4_r256m, gq3 and embed_rtn4 took 129 to 202 s; probably other jobs on the
CPUs, not checked), export and check 23 s. Reproduce: `quant.py data`, `hess`, `gptq`, `eval`, `export`; every stage resumes per matrix or variant.
