# Basil-1B step graph: I/O contract

One ONNX graph, `basil1b_step_int4.onnx` (+ `.onnx.data`), runs **one forward pass
over one 32-token block**. The host (JS) owns everything else: the prompt, the
KV cache, the random numbers and the decoding loop. `stepwise.py` in this folder
is this contract as running code; when the two disagree, the code is right.
"The reference" below is the upstream Basil inference code,
github.com/Rhine-AI-Lab/basil.

The same graph does both kinds of pass. They differ only in what you feed and
which outputs you fetch:

| pass | `input_ids` | `sigma` | `latent` | fetch |
|---|---|---|---|---|
| **extend** (cache a finished block) | the block's 32 committed tokens | `0.0` | zeros | `present.*` only |
| **denoise** (refine the current block) | the block's current 32 tokens `xt` | `-ln(alpha)` | zeros on the block's first pass, else the previous pass's `latent_out` | `token`, `prob`, `entropy`, `latent_out` |

## Inputs (5 fixed + 2 per KV slot: 63 at the trained S=4, see KV layout)

| name | dtype | shape | meaning |
|---|---|---|---|
| `input_ids` | int64 | `[1, 32]` | token ids of this block |
| `positions` | int64 | `[1, 32]` | absolute positions `lo .. lo+31`, where `lo` = number of tokens already in the cache |
| `sigma` | float32 | `[1]` | noise level; `0.0` for extend, `-ln(alpha_step)` for denoise |
| `latent` | float32 | `[1, 32, 2048]` | loophole self-conditioning: the previous pass's last hidden state, fed back into this pass's input (arXiv 2510.19304). All zeros means "no latent" exactly: the model's norm has no learned bias, so a zero latent normalizes to zero (the graph passes an explicit zero bias to its LayerNormalization nodes) |
| `loop_noise` | float32 | `[1, 32, 2048]` | **standard normal** N(0,1), freshly drawn for every pass, extend passes included. The graph scales it by `2048^-0.5` itself |
| `past_key_values.{i}.key` | float32 | `[1, 32, past_len, 64]` | i = 0..28; `past_len` is the number of cached positions, 0 when empty |
| `past_key_values.{i}.value` | float32 | `[1, 32, past_len, 64]` | i = 0..28 |

## Outputs (62)

| name | dtype | shape | meaning |
|---|---|---|---|
| `token` | **int32** | `[1, 32]` | argmax token per position (lowest id on ties). The sampler never samples: this is the reference's `drawn` |
| `prob` | float32 | `[1, 32]` | softmax probability of that token. This is the reference's `scores` |
| `entropy` | float32 | `[1, 32]` | entropy of the full softmax, nats, clamped at 0. Not used by the stepwise sampler; the reference's faster samplers use it |
| `latent_out` | float32 | `[1, 32, 2048]` | hidden state before the final norm; next denoise pass's `latent` for the same block |
| `present.{i}.key` | float32 | `[1, 32, past_len+32, 64]` | past concatenated with this pass's keys |
| `present.{i}.value` | float32 | `[1, 32, past_len+32, 64]` | same for values |

Full `[32, 65536]` logits never leave the graph.

## KV layout

- 2 + 5S + 7 slots for a graph with S core loops (29 slots at the trained S=4; S is 1..11), **indexed by executed step, not by layer**.
  `past_key_values.{i}.*` / `present.{i}.*` run over i in 0..2+5S+6, and a host reads S from the graph's input names.
  The KV size per cached block scales with the slot count: 0.524 MB per slot (7.3 MB at S=1, 15.2 MB at S=4, 33.6 MB at S=11).
  The text below describes S=4. Execution order is layers
  `0,1 | 2,3,4,5,6 | 2,3,4,5,6 | 2,3,4,5,6 | 2,3,4,5,6 | 7,...,13`. The looped
  layers produce different keys on each of their 4 visits, so slots 2..21 are
  four separate sets. Treat the 58 tensors as opaque.
- Axes are `[batch=1, heads=32, tokens, head_dim=64]`. Keys already have the
  rotary rotation applied.
- **Only an extend pass's `present.*` goes into the cache.** A denoise pass
  attends over the cache plus its own block; its own keys are of noisy tokens and
  are thrown away. After an extend pass, replace all 58 cache tensors with the
  58 `present.*` outputs.
- The empty cache is 58 tensors of shape `[1, 32, 0, 64]`. In onnxruntime-web
  create these as CPU tensors (`new ort.Tensor('float32', new Float32Array(0), [1,32,0,64])`);
  a zero-length tensor cannot be a GPU buffer.
- Size: 15.2 MB per cached block at S=4 (58 x 32 heads x 32 tokens x 64 x 4 bytes); 2 x (2 + 5S + 7) tensors in general.
  A 64-token prompt plus 256 new tokens is 10 blocks = 152 MB.

## Prompt token ids

Text template, then **left**-pad with `<|pad|>` to a multiple of 32:

```
<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n            think mode
<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n     no-think mode
```

Special ids: `<|endoftext|>`=0, `<|pad|>`=1, `<|im_start|>`=2, `<|im_end|>`=3,
`<think>`=4, `</think>`=5. Fixed pieces: `"user\n"`=[3269, 217], `"\n"`=[217],
`"assistant\n"`=[59901, 217], `"\n\n"`=[294].

Example, `"What is 2+2?"`, no-think, 32 tokens:

```
[1 x13, 2, 3269, 217, 4073, 320, 239, 36, 29, 36, 49, 3, 217, 2, 59901, 217, 4, 294, 5, 294]
```

Rules:

- The reference encodes `"user\n" + prompt` as **one** string, with a copy of the
  tokenizer whose added (special) tokens are removed, so markup a user types is
  never turned into a control token. Encoding the whole template with the normal
  tokenizer gives the same ids for ordinary prompts, and different ids if the
  user text contains `<|im_end|>` and the like.
- No BOS, no system turn by default.
- Padding goes on the left, so the prompt always ends on a block boundary and
  generation starts a fresh block. Pad tokens are real cache entries with real
  positions 0..k: do not skip or mask them.
- In no-think mode the empty think block is part of the prompt. In think mode
  the model writes `<think>` itself and the answer follows `</think>\n\n`.
- Context limit: 16384 positions (trained at up to 16384; pre-trained at 4096).

`parity.py` checks `prompt.py` against the reference `build_prompt` token for
token.

## Schedule

```
t[s]     = 1 - s/32                 s = 0..32          (linspace(1, 0, 33))
alpha[s] = 0.001 + 0.999 * (1 - t[s])
sigma[s] = -ln(alpha[s])
```

Pass `s` of a block (0-based) uses `sigma[s]`: 6.9078 on the first pass, 0.0317
on the 32nd. `alpha[32]` is never used. Extend passes use `sigma = 0` exactly.

## Stepwise loop

In the loop, `x0` is the committed token sequence so far, `xt` the current
block's tokens (random until committed), `lo` the block's first absolute
position, and `n_valid` the number of in-budget positions in the block.

```
prompt  = build_prompt(text)                      # length is a multiple of 32
x0      = prompt
cache   = 58 empty tensors;  cache_len = 0
out     = []

for block b = len(prompt)/32, ... while tokens remain in the budget:
    lo = 32*b

    # 1. cache every finished block before lo (the prompt blocks first time round,
    #    then the block generated last iteration), one block per pass, in order
    while cache_len < lo:
        run(input_ids = x0[cache_len : cache_len+32],
            positions = cache_len .. cache_len+31,
            sigma = 0, latent = zeros, loop_noise = randn(),
            past = cache)                          -> fetch present.*
        cache = present;  cache_len += 32

    # 2. denoise the new block: one token committed per pass
    xt      = 32 uniform random ids in [0, 65536)  # drawn once per block
    frozen  = [false] * 32
    latent  = zeros
    for s = 0 .. 31:
        token, prob, _, latent = run(input_ids = xt,
                                     positions = lo .. lo+31,
                                     sigma = sigma[s], latent = latent,
                                     loop_noise = randn(),      # fresh each pass
                                     past = cache)              # cache unchanged
        p = argmax over NOT-frozen positions of prob
        xt[p] = token[p];  frozen[p] = true

    # 3. commit
    x0 += xt
    if 3 (<|im_end|>) in xt:  out += xt[: first index of 3];  stop
    out += xt
```

Things in this loop that are easy to get wrong:

1. **Commit one position per pass**: the open position with the highest `prob`.
   Every other open position keeps its *original random token* until its turn.
   Positions are never re-noised and committed tokens are never revised.
2. **`loop_noise` is redrawn every pass**, extend passes too, as N(0,1) without
   scaling. Reusing one tensor, feeding zeros, or pre-scaling by `2048^-0.5`
   all run without error and all degrade the output.
3. **`latent` resets to zeros at the start of each block** and is otherwise the
   previous pass's `latent_out` unchanged. It is never carried across blocks and
   never used in an extend pass.
4. **`positions` are absolute** and equal `cache_len .. cache_len+31` in both
   kinds of pass.
5. **Never write a denoise pass's `present.*` into the cache.**
6. A block containing `<|im_end|>` is cut at the first one; what follows it in
   that block is filler. The reference still runs all 32 passes of that block.
7. If the token budget ends mid-block, only the in-budget positions are "valid":
   they alone start as noise and get committed, the rest hold `<|pad|>`, and the
   block runs `n_valid` passes with `sigma[0 .. n_valid-1]`. A budget that is a
   multiple of 32 avoids the case.
8. `input_ids` and `positions` are int64 (`BigInt64Array`); `token` comes back
   int32.

Difference from the reference engine, on purpose: the compute is fp32 rather
than bf16.

## Running it under onnxruntime-web / WebGPU

Verified headless: the full run on the WASM execution provider, and WebGPU through
SwiftShader (a software renderer) for the first block only, both matching the
Python trace pass for pass (see README). No run on a real GPU yet.

- Opset 17 plus `com.microsoft` v1. A WebGPU runtime must support: Add, ArgMax,
  Cast, Concat, Constant, Cos, Div, Exp, Gather, Gemm, LayerNormalization (the
  graph always passes an explicit bias input), Log, MatMul, Mul, Reciprocal,
  ReduceMax, ReduceSum, Relu, Reshape, Sigmoid, Sin, Slice, Softmax, Sub, Tanh,
  Transpose, Unsqueeze, and from `com.microsoft`: MatMulNBits (118 nodes) and
  GatherBlockQuantized (1 node, the token embedding).
- MatMulNBits is `bits=4, block_size=32`, symmetric, no `zero_points` input:
  the configuration the WebGPU provider has its fast paths for.
- If a runtime build lacks GatherBlockQuantized, re-run `quantize.py --emb fp32`
  (+450 MB).
- All activations and all graph inputs/outputs are float32. No `shader-f16`
  needed, and the pre-norm hidden state reaches magnitudes of several hundred,
  where fp16's precision is poor.
- Load with `externalData: [{ path: 'basil1b_step_int4.onnx.data', data: <url or buffer> }]`
  (one entry per file; for the sharded export, one per shard listed in `shards.json`).
- Keep the cache on the GPU: `preferredOutputLocation: 'gpu-buffer'` for the
  `present.*` outputs (and `latent_out`), feed the returned tensors straight
  back, and dispose the previous 58 after each extend pass. Download only
  `token` and `prob` (32 numbers each).
- Fetch selectively: `session.run(feeds, ['token','prob','latent_out'])` for
  denoise, the 58 `present.*` names for extend. A denoise pass that fetches
  `present.*` allocates the whole cache again each pass.
- `past_len` changes once per block, so expect shader/pipeline work on the
  first pass of each block. Graph capture needs static shapes and cannot be
  used.
