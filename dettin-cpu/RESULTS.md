# dettin-cpu: CPU inference speed of the 17M decision model

The cheap changes buy at most 1.5x on one thread and nothing measurable on four. The packed dEttin-17M
decision model answers one Typed Decisions question in about 40 ms on one thread of a 2.1 GHz Xeon and in
17 to 20 ms on four. Half-precision (bf16) arithmetic brings one thread to 31 ms with the same answers. int8
on every linear layer except one brings it to 28 ms and costs 0.018 accuracy. True windowed attention and
ONNX Runtime change nothing. Cutting the input short is the only change that helps on four threads, and a
256-token cap costs 0.078 accuracy.

The model is the fully fine-tuned Ettin-17M cross-encoder from [`browser-decider`](../browser-decider/RESULTS.md):
7 layers, hidden size 256, 4 heads, 3 global-attention layers and 4 local ones with a 128-token window. It
reads a state and a typed question and returns a probability for each answer. Oskar asked for the measurement
on 2026-12-11, after a profile showed that attention takes 59% of this model's CPU time and before deciding
whether to replace attention with a cheaper layer.

## Setup

Every number is from one machine: a 4-vCPU cloud container, Intel Xeon at 2.10 GHz with AVX-512 VNNI and
AMX, PyTorch 2.15 and onnxruntime 1.29. The test set is the 500 questions in
`browser-decider/web/models/decider/cases.json` (100 cases, 5 questions each), run one question per call
with no padding. Inputs have a median of 308 tokens, a 95th percentile of 392 and a maximum of 596.
Times are the median over two passes of the encoder plus the answer head, without tokenization.

Accuracy is the share of questions where the top answer matches the gold label. Agreement is the share where
the top answer matches the fp32 Hugging Face model's. The unchanged ONNX Runtime model was timed four times
across the runs and ranged from 37.7 to 41.3 ms on one thread and from 16.2 to 18.9 ms on four, so a
difference under 10% is noise.

## Results

| variant | 1 thread, ms | 4 threads, ms | accuracy | agreement |
|---|---|---|---|---|
| Hugging Face `ModernBertModel`, PyTorch fp32 | 43.6 | 20.8 | 0.758 | 1.000 |
| lean forward pass (`run/lean.py`), PyTorch fp32 | 43.6 | 18.7 | 0.758 | 1.000 |
| lean, ONNX Runtime fp32 | 45.5 | 20.0 | 0.758 | 1.000 |
| true windowed attention, PyTorch fp32 | 44.2 | 20.7 | 0.758 | 1.000 |
| true windowed attention, ONNX Runtime fp32 | 41.3 | 18.9 | 0.758 | 1.000 |
| true windowed attention, PyTorch bf16 autocast | 30.7 | 19.1 | 0.758 | 0.996 |
| int8 on all linear layers, PyTorch dynamic | 33.1 | 17.4 | 0.532 | 0.586 |
| int8 on all linear layers, ONNX Runtime dynamic | 27.9 | 15.5 | 0.564 | 0.618 |
| int8 on all linear layers, per-channel weights, ONNX Runtime dynamic | 28.0 | 16.0 | 0.562 | 0.612 |
| int8 on all but the MLP output projection, ONNX Runtime | 27.6 | 16.5 | 0.740 | 0.954 |

Source: `results/bench_xeon4.json`, last row from `results/sweep_xeon4.json`.

## Findings

1. **The Hugging Face wrapper costs nothing.** A forward pass written from the weights alone runs at the same
   speed, and so does its ONNX Runtime export. The time is in the arithmetic.

2. **True windowed attention does not help at this input length.** Hugging Face runs the four local layers as
   full attention under a mask. `run/lean.py` in `band` mode gives the same logits (largest difference 8e-6)
   by letting each 64-token block of queries attend to its three neighbouring blocks. At 308 tokens that
   removes about a third of the attention arithmetic in four of seven layers, and the added slicing and
   concatenation take the saving back.

3. **bf16 is free on one thread.** PyTorch autocast to bf16 on this AMX-capable Xeon takes one thread from
   44 to 31 ms and flips 2 of 500 top answers. On four threads it gains nothing.

4. **Dynamic int8 breaks the model, and one layer type is the cause.** With int8 activations on every linear
   layer, accuracy falls from 0.758 to 0.564. Quantizing one class of layer at a time
   (`results/sweep_xeon4.json`):

   | int8 on | 1 thread, ms | accuracy | agreement |
   |---|---|---|---|
   | nothing | 40.4 | 0.758 | 1.000 |
   | attention Wqkv | 35.7 | 0.752 | 0.972 |
   | attention output projection | 37.7 | 0.760 | 0.982 |
   | MLP input projection | 31.5 | 0.760 | 0.962 |
   | MLP output projection | 34.5 | 0.540 | 0.606 |
   | answer head | 39.1 | 0.758 | 0.984 |
   | all but the MLP output projection | 27.6 | 0.740 | 0.954 |

   The MLP output projection reads the product of the two halves of the gated MLP, and a single per-tensor
   8-bit range does not hold it. With that layer left in fp32 the model loses 0.018 accuracy and runs 1.47x
   faster on one thread. The packed model's int8 weights are a different thing: there only the weights are
   8-bit, the activations stay in floating point, and accuracy is unchanged.

5. **Cutting the input short costs more than it saves.** The cap removes the tail of the state and keeps the
   question and its options whole.

   | cap, tokens | 1 thread, ms | 4 threads, ms | accuracy |
   |---|---|---|---|
   | none (median 308) | 37.8 | 16.9 | 0.758 |
   | 256 | 27.2 | 13.1 | 0.680 |
   | 192 | 21.7 | 10.7 | 0.612 |
   | 128 | 12.6 | 7.7 | 0.390 |

   Time falls roughly in proportion to length, so a caller who can write a shorter state gets the speed. A
   state cut after the fact does not keep its answers.

6. **On four threads less than half the time is matrix multiplication.** ONNX Runtime's own profile
   (`results/ort_profile_xeon4.json`) puts `MatMul` and `FusedMatMul` at 52% of one-thread time and 36% of
   four-thread time. `LayerNormalization` takes 15% and 11%, and the rest is `Slice`, `Concat`, `Add`, `Mul`,
   `Softmax` and `Transpose` on small tensors, which do not get faster with more threads. Four threads are
   2.3x faster than one (`threads` in the sweep file).

7. **Attention is 59% of the Hugging Face model's time on one thread and 60% on four**
   (`results/hf_hooks_xeon4.json`), split 34.4% local and 24.6% global on one thread. The MLP takes 32% on one thread.

## Limits

- One CPU model. bf16 depends on AMX and int8 on VNNI; an Apple or older x86 core will rank the variants
  differently.
- int8 was ONNX Runtime and PyTorch dynamic quantization only. Static quantization with calibrated
  per-channel activation ranges was not tried, and it is the usual fix for a layer like the MLP output.
- 500 questions give a standard error near 0.019 on accuracy, so the 0.018 loss from selective int8 is 23
  changed answers, within that error.
- Batching several questions into one call was not measured.

## Reproduce

```bash
pip install torch transformers tokenizers onnx onnxruntime
python3 run/bench.py --tag xeon4          # the first nine rows of the table
cd run && python3 sweep.py --tag xeon4    # int8 by layer class, thread counts, input caps
python3 ort_profile.py --tag xeon4        # time by ONNX operator
python3 hf_hooks.py --tag xeon4           # time by Hugging Face module
```

The scripts read the model from `browser-decider/web/models/decider` and the loader from
`dettin-68m/run/dettin.py`. ONNX files are written to `onnx/` and are not committed.
