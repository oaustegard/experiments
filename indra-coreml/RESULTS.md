# RESULTS: Indra OCR on the Neural Engine

Indra OCR (Datalab's `indra-ocr` 1.1.2, about 12 million parameters) reads a page with a line detector, a recogniser that reads
each line, and a small reading-order transformer. Earlier in this repo Apple Vision, run on the Neural Engine, scored well under
half of Indra on Omni Parse Bench (`ane-workloads`), and the loss was in Vision's recogniser. This experiment converts Indra's
detector, Latin recogniser and reading-order model to Core ML, runs them on an Apple M5 Max (128 GB, macOS 27.2.1), and asks
three things: do they land on the Neural Engine, does the output survive the conversion, and is it faster. The rest of Indra's
pipeline (page orientation, the other-script recognisers, the word model, cropping and markdown) is the package's own and stays
on the CPU. Everything was measured on a 250-page sample, not all 2,937 pages, and with the GPU at 98 to 99% busy from other work.

## Answer

The detector belongs on the Neural Engine; the recogniser does not. All three models convert and, in full precision, reproduce
Indra's output on 14 of 15 reference pages. <!-- @evidence[[results/parity-fp32-CPU_ONLY.json#summary.same_markdown]] -->
In the half precision the Neural Engine needs, only 2 of 15 pages are identical, but the benchmark score does not move:
60.9% on 250 pages for both Core ML and ONNX Runtime, against 40.8% for Apple Vision's better arm. <!-- @evidence[[results/opb.json#summaries.indra-coreml.score]] -->
The detector runs entirely on the Neural Engine, 7.8 ms a page against 38.7 on the CPU. <!-- @evidence[[results/runs.json#indra-coreml.stage_median_ms.det_ms]] -->
The recogniser is slower there than on the CPU, 68.9 ms for a 16-line batch against 7.8, <!-- @evidence[[results/microbench.json#/rec 16x512/coreml_CPU_AND_NE_ms/0]] -->
so all three on the Neural Engine takes 1,014 ms a page against 385 for ONNX Runtime on one CPU core. <!-- @evidence[[results/runs.json#indra-coreml.ms_median]] -->
The detector on the Neural Engine with the rest on the CPU takes 226 ms. <!-- @evidence[[results/runs.json#indra-coreml-hybrid.ms_median]] -->
The reading-order model has no operation on the Neural Engine.

What would change this: the recogniser rewritten in the Neural Engine's layout, and a run on an idle GPU.

## Findings

1. **The conversion is faithful; half precision is what changes the output.** In fp32 on the CPU, Core ML gives identical markdown on 14 of 15 reference pages; the 15th has the same text with one line in a different position (a reading-order tie).
   Half precision on the CPU gives 6 of 15, and on the Neural Engine 2 of 15. Moving one model at a time to the Neural Engine: detector alone 4, recogniser alone 6, reading-order alone 9. <!-- @evidence[[results/parity-order-CPU_AND_NE.json#summary.same_markdown]] -->
   (`results/parity-fp32-CPU_ONLY.json`, `parity-det+rec+order-CPU_ONLY.json`, `parity-all-ane.json`, `parity-det-CPU_AND_NE.json`, `parity-rec-CPU_AND_NE.json`, `parity-order-CPU_AND_NE.json`)
2. **The score does not move.** Headline (mean of text, tables and layout pass rates) on the same 250 pages: ONNX Runtime 60.9%, Core ML on the Neural Engine 60.9%, the hybrid 61.0%. The paired gap is 0.0001 with a 95% interval of about plus or minus 0.005.
   Apple Vision's text arm scores 26.1% and its documents arm 40.8%; Indra's published row scores 79.5% on these pages, but it reads PDF text layers and math, which this OCR-only run does not. (`results/opb.json`)
   <!-- @evidence[[results/opb.json#summaries.vision-docs.score]] -->
3. **Detector 153 of 153 operations on the Neural Engine; recogniser 215 of 227; reading-order 0 of 159.** Estimated cost share on the Neural Engine: 100%, 90% and 0%. The recogniser's CPU operations are the width mask, the decode bookkeeping and one convolution; the reading-order model's transformer layers (linear, matmul, softmax, layer norm) all stay on the CPU. <!-- @evidence[[results/placement.json#det.ops.MLNeuralEngineComputeDevice]] -->
   (`results/placement.json`, MLComputePlan, CPU and Neural Engine only)
4. **Per model, the Neural Engine wins on the detector and loses on the recogniser.** One warm call, Core ML on the Neural Engine, Core ML on the CPU, ONNX Runtime on one thread: detector at 1024 by 768 pixels 1.5, 7.6 and 7.9 ms; recogniser at 16 lines by 512 pixels 68.9, 7.8 and 10.6 ms; reading order at 128 lines 0.38, 0.41 and 0.95 ms. <!-- @evidence[[results/microbench.json#/det 1024x768/coreml_CPU_AND_NE_ms/0]] -->
   (`results/microbench.json`)
5. **Per page, the best arrangement is the detector on the Neural Engine and the rest on the CPU.** Median ms a page on the 250 pages: ONNX Runtime one process 385; all three models on the Neural Engine 1,014 (three passes within 0.5%); detector on the Neural Engine, recogniser and reading-order on the CPU through Core ML 226. Stage medians for that hybrid: detector 6.5, recogniser 173, reading-order 3.4 ms. Page orientation, 29 ms, runs in ONNX Runtime in every arrangement. <!-- @evidence[[results/runs.json#indra-ort-1w.ms_median]] -->
   (`results/runs.json`)
6. **A detector padded to a bigger canvas gives a different answer inside the page**, so each page size gets its own model. On one page, padding 800 by 1024 pixels to 1024 by 1024 moved the output by up to 47 on a range of 72, and by up to 36 more than 8 pixels from the edge; unpadded, PyTorch and ONNX Runtime agree to 8e-5. The 250 pages needed 85 models (60 detector sizes, 20 recogniser sizes, 5 reading-order sizes), 9 minutes of conversion and compile once. <!-- @evidence[[results/det_padding.json#padded_vs_onnxruntime_max_abs]] -->
   (`results/det_padding.json`, `results/runs.json`)
7. **No idle-GPU comparison exists.** The GPU was at 98 to 99% from other work during every run here. Three passes of the Core ML run, joined to a one-second GPU log, give 748 of 750 page observations under heavy load and none idle, so the run measures the Neural Engine models under a busy GPU and cannot say what an idle one would change. Whether the Neural Engine models slow the other work on the GPU was not measured. <!-- @evidence[[results/gpu_load.json#observations]] -->
   (`results/gpu_load.json`)

## Method

Models: `datalab-to/indra-ocr` revision v1.1.0, run by `indra-ocr` 1.1.2's own `OrtOCR` pipeline. `indra_coreml.py` swaps the detector, the Latin recogniser and the reading-order session for objects with the same `run` call, so
everything around them is unchanged. Conversion is ONNX to PyTorch (onnx2torch) to Core ML (coremltools 9.0, fp16 mlprogram, macOS 14 target), each model at a fixed shape: the detector at the exact page size, the recogniser in batch and width buckets (16 or 64 lines; 128 to 4096 pixels)
with its own width mask making padding inert, the reading-order model in line-count buckets (32 to 1024) with a mask. A shape outside the buckets runs on ONNX Runtime and is counted; none was needed.
`onnx_prep.py` rewrites what Core ML cannot take without changing values: a rank-6 space-to-depth and a DepthToSpace in the detector become grouped convolutions with one-hot weights, and `Clip` becomes Less, Greater and Where; `onnxsim` folds the size computations at each fixed shape.
Models convert in a separate process (`builders.py`).
Parity: the 15 pages of `indra-browser/results/parity_nolm.json`, rendered to the same grayscale pixels (`indra-browser/run/prerender.py`), math off, headers and footers kept; the reference is `OrtOCR` on ONNX Runtime CPU in the same process, the pipeline `indra-browser/run/ref_pages.py` records, not the NumPy forward passes in `run/ref.py`.
Score: the 250 pages the Apple Vision run used (seed 0), each system through `ocria-pack/run/grade.py` with omni-parse-bench 1.8.0, paired intervals by bootstrap over documents. Indra's blocks map to the benchmark's labels as its indra-ocr adapter maps them; a rotated page's boxes are not turned back, which affects every Indra row alike.
Speed: median ms a page from the pipeline's own timer with model conversion, loading and first-compile time taken out, one process. GPU load: `ioreg -c AGXAccelerator` device utilization once a second, joined to each page's start and end time.
Not run here: page orientation, script classification, the other-script recognisers, math and the word-model beam search stay on ONNX Runtime CPU, by design.

## Log

### Round 1: conversion, parity and a 250-page score, 2026-11-28

Asked for in `bonsai-metal-bench/PLAN.md`, Task 5. Two things differ from the plan. The plan scored all 2,937 pages; at Oskar's request this used the 250-page sample, which also gives the same pages as the Apple Vision row.
It asked for ms a page with the GPU idle and busy against a synthetic load; at Oskar's request the load is whatever else was on the GPU, logged, and it never went idle (Finding 7).

What broke. The detector's rank-6 reshapes and DepthToSpace, `Clip` nodes with a missing or computed bound, a `Min` that coremltools turned into an empty concat, the PyTorch ops `less` and `greater`, and a boolean mask input that Core ML cannot take all needed rewrites (`onnx_prep.py`, `coreml_ops.py`).
Two native crashes: PyTorch segfaulted in NNPACK's convolution kernels while tracing (macOS crash reports show `nnp_fft16x16` and `nnp_c4gemm`), fixed by turning NNPACK off in the converter process; and Core ML freed a Python object on its own execution queue without the GIL (`_PyObject_Free` under `MLE5ExecutionStream.resetQueue`), which `indra_coreml.py` avoids by keeping references to the last inputs.
The parity script crashed on the first four attempts before both were found.

The first half-precision reading, 2 of 15 pages identical, looked like a failed conversion. The ablation (one model at a time, CPU against Neural Engine, then fp32) shows it is precision: the detector's thresholded outputs shift at half precision and move a few lines, and the same fp32 models match on 14 of 15.
A page's markdown can differ by a character or one line with no change to the score.

The recogniser being slower on the Neural Engine than on the CPU was a surprise: the first guess, that its CPU operations were the slow part, was wrong, since Core ML on the CPU alone runs it in 7.8 ms. The reason was not isolated; the likeliest cause is its layout, which the cross-encoder rewrite in `ane-workloads` addresses and this experiment did not.
