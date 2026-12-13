# basil-webgpu

Basil-1B ([Rhine-AI/basil-1b](https://huggingface.co/Rhine-AI/basil-1b), a 1B-parameter
block-diffusion language model for maths and code) exported as one int4-quantized
ONNX step graph for onnxruntime-web on WebGPU, with a CPU harness that checks it.

The graph runs one forward pass over one 32-token block. The decoding loop lives
in the host. **[CONTRACT.md](CONTRACT.md)** is the interface a browser page has
to implement; `stepwise.py` is the same thing in Python.

"The reference" below means the upstream Basil inference code,
[github.com/Rhine-AI-Lab/basil](https://github.com/Rhine-AI-Lab/basil).

Verified headless, in Chromium on a box with no GPU: a full answer on the WASM
execution provider, and WebGPU through SwiftShader (a software renderer) for the
first block only. There has been no run on a real GPU, so no GPU speed is
measured. The tables below are onnxruntime 1.29 on CPU (4 vCPUs), measured
2026-12-09, except the browser table at the end.

## Files

| file | what |
|---|---|
| `basil_ref.py` | our fp32 PyTorch re-implementation of the backbone at decode time; loads the checkpoint with strict keys |
| `jail_ref_driver.py`, `parity.py` | run the reference's own model inside the jail (`scripts/jail.sh` in `oaustegard/claude-workspace`, which runs the upstream code with no network) on fixed inputs and compare |
| `export_onnx.py` | `basil_ref.StepGraph` to ONNX, opset 17, fp32, external data |
| `quantize.py` | MatMul to MatMulNBits (int4, block 32), embedding to GatherBlockQuantized |
| `eval_quant.py` | single-pass parity of a quantized graph against fp32 on real decode states |
| `prompt.py`, `stepwise.py`, `validate.py` | prompt builder, stepwise sampler, word-problem check |
| `loop_graphs.py`, `check_loop_graphs.py` | one graph per loop count S, all reading the default graph's weight shards, and their checks (see "Loop count") |
| `loop_sweep.py`, `summarize_sweep.py` | GSM8K (grade-school maths word problems) accuracy against loop count with the PyTorch reference on CUDA (one worker per GPU), and its summary |
| `loop_retrofit.py` | trains the loop retrofit (distils S = 4 into S = 2; shelved, see `LOOPS.md`) |
| `LOOPS.md`, `results/` | the loop-count sweep's and the retrofit's results and raw records |
| `shard.py` | split the `.onnx.data` into ≤90 MiB shards + `shards.json` for hosting on R2 |
| `web/` | the browser page: onnxruntime-web (WebGPU) + `@huggingface/tokenizers`, no build step. `test/` holds the headless check |

Weights and ONNX files are not in git. The int4 export is served from R2
(Cloudflare object storage, public URL under "The browser page" below); the
upstream checkpoint states no license. To rebuild them, `$A` is any scratch
directory with about 8 GB free. `parity.py` also needs a checkout of the upstream
repo and the jail; the other steps run without either.

```sh
A=/path/to/artifacts
# config.json, model.safetensors and tokenizer/ from the HF repo into $A/hf
python3 -c "from huggingface_hub import snapshot_download as d; d('Rhine-AI/basil-1b', local_dir='$A/hf')"
python3 parity.py --ckpt $A/hf
python3 export_onnx.py --ckpt $A/hf --out $A/basil1b_step_fp32.onnx
python3 quantize.py --src $A/basil1b_step_fp32.onnx --out $A/basil1b_step_int4.onnx
python3 eval_quant.py --make-probes --model $A/basil1b_step_int4.onnx
python3 validate.py --model $A/basil1b_step_int4.onnx --n 3
```

## Design choices

- **One graph, not two.** An extend pass (caching a finished block) is the same
  graph with `sigma=0`, a zero latent, and only the KV outputs fetched. The
  latent is the model's "loophole" (arXiv 2510.19304): the previous pass's last
  hidden state, fed back into the next pass's input. A second graph would mean a second
  copy of the weights on the GPU; the output head it would skip is about 4% of a
  pass.
- **fp32 activations.** Works without `shader-f16`, and the hidden state before
  the final norm reaches magnitudes of 400 to 700 in the parity inputs, a poor
  fit for fp16. fp16 was not measured.
- **Loop-entry noise is an input.** The model replaces its hidden state with
  Gaussian noise at the start of the looped core on every forward. The graph
  takes that as `loop_noise`, so a run is reproducible and no random op is needed.
- **Reduction in the graph.** Argmax, its probability and the entropy are
  computed inside; the reference stepwise sampler takes the argmax and never
  samples, so 32 ids and 32 probabilities are all the host needs.
- **Symmetric int4, block 32, no zero points**, and looped layers' weights are
  quantized once and shared by their four nodes.

## Parity with the reference (fp32, CPU)

`parity.py`, reference run inside `scripts/jail.sh`. Tolerance: max abs diff
below 1e-4 of the tensor's own max magnitude.

| check | max abs diff | max of reference | relative |
|---|---|---|---|
| KV after two extend passes, 29 keys | 4.1e-05 | 10.4 | 3.9e-06 |
| same, 29 values | 4.0e-05 | 9.2 | 4.3e-06 |
| noisy pass with past KV, no latent: logits | 4.6e-05 | 7.8 | 6.0e-06 |
| same: latent | 2.9e-03 | 429 | 6.7e-06 |
| noisy pass with past KV and latent: logits | 5.3e-05 | 8.8 | 6.0e-06 |
| same: latent | 7.0e-03 | 665 | 1.1e-05 |

Feeding a zero latent gives the same logits as feeding none. The prompt builder
matches the reference `build_prompt` on 3 prompts in both think modes. The fp32
ONNX graph matches `basil_ref.py` to 1e-6 on `prob` and 6e-5 on KV.

## Sizes

adaLN is the adaptive layer norm in each block, whose scale and shift come from
the noise level; its 15 projections are the "adaLN" column. The `_eh8` suffix
means int8 embedding and head.

| file | embedding | head | adaLN | size |
|---|---|---|---|---|
| `basil1b_step_fp32.onnx` | fp32 | fp32 | fp32 | 4001 MB |
| `basil1b_step_int4_eh8.onnx` | int8 | int8 | fp32 | 837 MB |
| **`basil1b_step_int4.onnx`** | int4 | int4 | fp32 | **703 MB** |
| `basil1b_step_int4_adaln4.onnx` | int4 | int4 | int4 | 627 MB |

The 14 blocks' attention and MLP weights are int4 in all three quantized files
(443 MB including scales). Each of the embedding and the head is 84 MB at int4
and 151 MB at int8, so int4 for both saves 134 MB. The 15 adaLN projections are
88 MB in fp32 and 11 MB at int4. On top of the weights, the KV cache costs
15.2 MB per cached 32-token block. None of these fits a 500 MB tab.

## Quantized vs fp32

Single pass, 6 passes of one block replayed with identical inputs (`eval_quant.py`,
192 positions, 136 of them with fp32 probability >= 0.5):

| file | top-1 agreement where fp32 p >= 0.5 | mean abs prob diff | max | latent rel. error |
|---|---|---|---|---|
| int4, emb/head int8 | 0.985 | 0.023 | 0.14 | 0.145 |
| int4 (default) | 0.949 | 0.033 | 0.24 | 0.146 |
| int4 + adaLN int4 | 0.949 | 0.035 | 0.25 | 0.158 |
| blocks int8, emb/head int4 | - | - | 0.20 | 0.015 |

Most of the hidden-state error comes from the int4 blocks; int4 on the embedding
and head moves the output probabilities by a further third.

End to end, stepwise sampler, no-think, 256-token budget, same seeds
(`validate.py --n 5`):

| question (expected) | fp32 | int4 (default) | int4 + adaLN int4 | int4, emb/head int8 |
|---|---|---|---|---|
| marbles (19) | 19 | 19 | 19 | 19 |
| muffins (14) | 14 | 14 | 14 | 14 |
| pages (75) | 75 | 75 | 75 | 75 |
| change (8) | 8 | 8 | 8 | 8 |
| books (37) | 37 | 37 | 37 | 29 |
| correct | 5/5 | 5/5 | 5/5 | 4/5 |
| s/pass, 4 vCPU | 0.41 | 0.39 | 0.40 | 0.72 |

Five questions cannot rank the variants: the one miss is in the variant with the
best single-pass parity. What they show is that every int4 file produces fluent,
mostly correct worked solutions, with wording that differs from fp32 after the
first sentence or two. The default is the int4 embedding and head because it is
134 MB smaller and nothing measured here argues against it; a real ranking needs
a few hundred GSM8K items.

One pass is 32 positions through 29 block executions (the model has 14 blocks;
layers 2 to 6 run 4 times: 2 + 5×4 + 7 = 29). A 32-token block costs 32
denoise passes plus one extend pass, so the stepwise sampler on this CPU yields
about 2.4 tokens/s. The 8-bit MatMulNBits kernel is what makes the emb/head-int8
file slower on CPU.

## Loop count (`?loops=N`, 1 to 11)

Basil's layers 2 to 6 form a core that runs S times in every pass. The model was trained with S drawn from 1 to 4 and
runs S = 4 by default. The page runs any S from 1 to 11: add `?loops=N` to the URL or turn the page's "loops" knob, which
loads the graph for that S and keeps the cached weights (see "The browser page" for the weight shards).

[`LOOPS.md`](LOOPS.md) measures accuracy against S on the first 300 GSM8K (grade-school maths word problems) test
items, with the fp32 PyTorch reference and the stepwise sampler, not the page's int4 graph. S = 4 scores 73.7%. S = 2
and 3 lose 4 to 5 points and S = 1 loses 24. S = 6, 8 and 11 score 75.0%, 71.3% and 77.7%; at 300 items a difference
needs about 5 points to be significant, so none of them differs from S = 4. S = 5, 7, 9 and 10 were not run.

A pass executes 2 + 5S + 7 blocks (2 before the core, 5 core layers S times, 7 after), and each executed block keeps
its own KV slot (one entry of the KV cache, see `CONTRACT.md`). The weights are the same for every S, since a core layer's weights are stored once however often it
runs, so each S needs only a small graph file, `basil1b_step_int4_L{S}.onnx` (0.3 to 0.9 MB; S = 4 is the default
`basil1b_step_int4.onnx`), which reads its tensors from the same eight R2 weight shards. `loop_graphs.py` builds these
graphs from the default graph's weights. Checked with `check_loop_graphs.py`: built this way, the S = 4 graph gives
bit-identical outputs to the default graph, and at S = 1, 8 and 11 the int4 graph agrees with the fp32 PyTorch model
at the same S on 0.80, 0.74 and 0.79 of top-1 tokens (192 positions), against 0.77 at S = 4. These count every position, including
the uncertain ones; the 0.949 in the quantization table counts only positions where fp32 gives p ≥ 0.5.

```sh
python3 loop_graphs.py --loops 1,2,3,5,6,7,8,9,10,11 --work $A --canon $A/canon --ckpt $A/hf
python3 check_loop_graphs.py agree --loops 4,1,8,11 --canon $A/canon --ckpt $A/hf
```

| S | steps = KV slots | KV per cached 32-token block | pass cost vs S=4 |
|---|---|---|---|
| 1 | 14 | 7.3 MB | 0.48 |
| 2 | 19 | 10.0 MB | 0.66 |
| 3 | 24 | 12.6 MB | 0.83 |
| 4 (default) | 29 | 15.2 MB | 1.00 |
| 5 | 34 | 17.8 MB | 1.17 |
| 6 | 39 | 20.4 MB | 1.34 |
| 7 | 44 | 23.1 MB | 1.52 |
| 8 | 49 | 25.7 MB | 1.69 |
| 9 | 54 | 28.3 MB | 1.86 |
| 10 | 59 | 30.9 MB | 2.03 |
| 11 | 64 | 33.6 MB | 2.21 |

Pass cost counts block executions relative to S = 4, (2 + 5S + 7)/29, and the embedding and output head cost the same
at every S. On a T4 in fp32 the measured time per pass was 64 ms at S = 4 and 135 ms at S = 11 (`LOOPS.md`).

## The browser page (`web/`)

Open https://austegard.com/experiments/basil-webgpu/web/ and press "Load Basil-1B int4", or go straight there
with `?model=default`. The default weights are on the austegard-media R2 bucket at
`https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/basil-1b-int4/`: the graph, `shards.json` and eight
weight shards of at most 90 MiB (`shard.py` splits the single `.onnx.data`), plus `tokenizer.json`. The
upstream checkpoint states no license.

`?model=<base URL>` loads another folder (it must allow CORS) holding the `.onnx` with either its single
`.onnx.data` or `shards.json` and the shards, and `tokenizer.json` (+ optional `tokenizer_config.json`).
Other query parameters: `onnx=<file name>` for another variant, `tok=<url>` for a tokenizer elsewhere (it
falls back to `<base>/tokenizer/` and `<base>/hf/tokenizer/`), `ep=wasm` for the slow CPU path, `seed=<n>` for a
reproducible run, `mode=thresh&th=0.9`, `log=1` for the page log (`relay.js`, a logging helper that sends the page's log to the author's session). The file picker takes the
`.onnx`, its `.onnx.data` or all `.bin` shards, and `tokenizer.json`.

The download streams into OPFS with a progress bar and is reused on the next visit ("Clear cache" deletes
it). Run shows each 32-token block being denoised (uncommitted positions are dots), commits tokens into the
output as blocks finish, and reports tok/s, passes/s, ms/pass and the adapter. The decoding loop is
`stepwise.py` ported line for line (`web/engine.js`): KV cache kept on the GPU, the 58 replaced tensors
disposed after each extend pass, only `token` and `prob` read back, fresh Box-Muller noise every pass.

The second decoding mode, multi-commit, commits every open position whose probability is at least the
threshold (default 0.9) in a pass, and always the single best one. It is an approximation, not the
reference's `gated_of` (the upstream repo's recommended multi-token decoder); sigma follows the number of
committed positions.

### Headless check

    python3 web/test/trace.py --seed 1 --out web/test/trace-marbles-seed1.json   # Python reference trace
    node web/test/run.mjs --ep wasm        # or --ep webgpu

`run.mjs` serves `web/` and `/home/user/basil-artifacts` on localhost, runs the marbles question in
Playwright Chromium with `?seed=1`, and compares the answer and every pass's 32 top-1 tokens against the
trace. Seeded noise is mulberry32 + Box-Muller (`web/prng.js`), reproduced in numpy by `trace.py`.

Results in this container (4 vCPU, no GPU; marbles question, no-think, `?seed=1`, Playwright Chromium):

| EP | model | run | per-pass tokens vs Python |
|---|---|---|---|
| WASM | `basil1b_step_int4_embfp32.onnx` | full answer, 96 denoise + 4 extend passes, "19" | 96/96 passes identical, text identical |
| WebGPU (SwiftShader, `--enable-unsafe-webgpu --enable-unsafe-swiftshader`) | `basil1b_step_int4.onnx` (default) | first block only (`--max 32`), 32 denoise + 2 extend, ~40 s/pass | 32/32 passes identical |

The WASM EP has no `GatherBlockQuantized`, so its run uses the fp32-embedding file
(`python3 quantize.py --emb fp32 --out .../basil1b_step_int4_embfp32.onnx`, 1.16 GB) and its own
trace (`web/test/trace-marbles-seed1-embfp32.json`). WebGPU runs the default int4 file with
`web/test/trace-marbles-seed1.json`. SwiftShader is a CPU renderer: a full WebGPU answer would take
about 1.5 hours here, so the headless WebGPU run checks one block. No real-GPU speed was measured.

## Not done

- No fp16 variant, no calibration-based quantization (GPTQ and the like).
- Only the stepwise sampler is ported. The reference's faster samplers commit
  several tokens per pass and use `entropy`, which the graph already returns.
