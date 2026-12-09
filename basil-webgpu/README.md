# basil-webgpu

Basil-1B ([Rhine-AI/basil-1b](https://huggingface.co/Rhine-AI/basil-1b), a 1B-parameter
block-diffusion language model for maths and code) exported as one int4-quantized
ONNX step graph for onnxruntime-web on WebGPU, with a CPU harness that checks it.

The graph runs one forward pass over one 32-token block. The decoding loop lives
in the host. **[CONTRACT.md](CONTRACT.md)** is the interface a browser page has
to implement; `stepwise.py` is the same thing in Python.

Nothing here has run on WebGPU yet. All numbers below are onnxruntime 1.29 on
CPU (4 vCPUs, no GPU), measured 2026-12-09.

## Files

| file | what |
|---|---|
| `basil_ref.py` | our fp32 PyTorch re-implementation of the backbone at decode time; loads the checkpoint with strict keys |
| `jail_ref_driver.py`, `parity.py` | run the reference repo's own model in a no-network jail on fixed inputs and compare |
| `export_onnx.py` | `basil_ref.StepGraph` to ONNX, opset 17, fp32, external data |
| `quantize.py` | MatMul to MatMulNBits (int4, block 32), embedding to GatherBlockQuantized |
| `eval_quant.py` | single-pass parity of a quantized graph against fp32 on real decode states |
| `prompt.py`, `stepwise.py`, `validate.py` | prompt builder, stepwise sampler, word-problem check |

Weights and ONNX files are not in the repo (the checkpoint states no license).
Rebuild them:

```sh
# config.json, model.safetensors and tokenizer/ from the HF repo into $A/hf
python3 parity.py --ckpt $A/hf
python3 export_onnx.py --ckpt $A/hf --out $A/basil1b_step_fp32.onnx
python3 quantize.py --src $A/basil1b_step_fp32.onnx --out $A/basil1b_step_int4.onnx
python3 eval_quant.py --make-probes --model $A/basil1b_step_int4.onnx
python3 validate.py --model $A/basil1b_step_int4.onnx --n 3
```

## Design choices

- **One graph, not two.** An extend pass is the same graph with `sigma=0`, a zero
  latent, and only the KV outputs fetched. A second graph would mean a second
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
and head moves the output probabilities by a further third. The clipping search
in `quantize.py` lowers weight error by about 6% over plain max-abs rounding and
made no measurable difference to these numbers.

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

One pass is 32 positions through 29 block executions. A 32-token block costs 32
denoise passes plus one extend pass, so the stepwise sampler on this CPU yields
about 2.4 tokens/s. The 8-bit MatMulNBits kernel is what makes the emb/head-int8
file slower on CPU.

## Not done

- No WebGPU run. Operator support was read from the onnxruntime source, not tested.
- No fp16 variant, no calibration-based quantization (GPTQ and the like).
- Only the stepwise sampler is ported. The reference's faster samplers commit
  several tokens per pass and use `entropy`, which the graph already returns.
