# metal-calib: measure an Apple GPU through Metal and through WebGPU

Two benchmarks that run the same kernels on the same GPU, one through native Metal and one through
WebGPU in a browser, and write the same JSON. They measure the constants a cost model of a GPU
needs: a model that predicts a kernel's time from its dispatches and the bytes it moves, so an idea
can be rejected before anyone builds it.
[A post on modeling an M5 Max GPU this way](https://dj.kz/posts/four-refuted-kernels-self-calibrating-adaptive-k/)
prompted the pair; no such model exists in this repository yet. The WebGPU half ran on a Mac on
2026-12-11 (`results/webgpu.json`). The Metal half has not run.

The [GPU Bridge](../gpu-bridge/README.md) lets a Claude Code session in the cloud run WGSL kernels
on the GPU of a Mac that has the bridge page open, and returns their timings. A browser puts its
WebGPU layer between the kernel and Metal, so those timings may differ from native ones. Once both
halves have run on one machine, dividing the two results test by test will say which bridge timings
can stand in for Metal ones and by how much the others are off.

## Tests and the constants they give

| test | kernel | constant it gives a model |
|---|---|---|
| `dispatch` | one thread adds 1 to a counter | cost per dispatch: 1,000 in one command buffer, bound once or rebound each time, and 200 single-dispatch round trips |
| `timers` (WebGPU only) | none | the step of `performance.now()` and of timestamp queries, which bounds what the bridge can resolve |
| `bandwidth` | copy (8 bytes per element), triad (12) | GB/s at 4, 64 and 256 MB per buffer |
| `alu` | 4,096 multiply-adds per thread, 4M threads, in f32, f16 and u32 | arithmetic rate with no memory traffic |
| `threadgroup` | the f32 arithmetic kernel and a 64 MB copy | time against 32 to 1,024 threads per group |
| `matvec` | y = W x for 1 to 8 token columns (vectors x multiplied in the same pass), W 8,192 by 4,096 in f32 and f16 | how a verify pass grows with its width when the weights are read once |

Every timed run reports three clocks: `enc_ms` (building the commands on the CPU), `wall_ms`
(submit until the GPU reports done) and `gpu_ms` (the GPU's own stamps: `gpuStartTime` and
`gpuEndTime` in Metal, a timestamp query in WebGPU). Each kernel also reports a few output values
as `check`, so two results can be confirmed to have computed the same thing.

## WebGPU result

One run through the GPU Bridge on 2026-12-11, in Chrome 158 on a Mac. The chip is not recorded:
WebGPU reports the adapter only as `apple metal-3`. Each figure is the median of 9 runs on the
GPU's own timestamps unless it says wall.

| test | result |
|---|---|
| tiny dispatch, 1,000 in one pass | 1.31 µs each with the pipeline bound once, 1.25 µs with it bound again before every dispatch; 2.0 to 2.1 µs wall |
| one dispatch per command buffer | 0.2 ms wall; the GPU time is below one timestamp step |
| copy, 64 and 256 MB per buffer | 391 and 393 GB/s |
| triad, 64 and 256 MB per buffer | 429 and 424 GB/s |
| arithmetic, 4M threads by 4,096 multiply-adds | 18.2 ms in f32 and in f16, 17.3 ms in u32 |
| arithmetic at 32, 64, 128, 256, 512 and 1,024 threads per group | 18.2, 18.1, 18.2, 18.2, 18.4 and 20.2 ms |
| 64 MB copy at the same six sizes | 0.62, 0.34, 0.31, 0.33, 0.31 and 0.30 ms |
| matvec f32 at 1 and at 8 token columns | 0.62 and 0.64 ms |
| matvec f16 at 1 and at 8 token columns | 0.36 and 0.44 ms |

What a cost model can take from it:

- A dispatch costs about 1.3 µs on the GPU and 2 µs end to end, so folding a hundred small
  dispatches into one saves about 0.2 ms.
- Multiplying 8 token columns by the weight matrix in one pass costs 3% more than 1 column in f32
  and 23% more in f16, because the pass is spent reading the weights once.
- f16 arithmetic runs at the rate of f32. The f16 matvec is faster because its weights are half
  the bytes.
- Threads per group matter only at 32 for a copy, which takes twice as long there.

Chrome rounded timestamp queries to 65.536 µs in this run and `performance.now()` to 100 µs. Most
kernels here finish in under 2 ms, a few dozen timestamp steps, so `job.js` dispatches a kernel
several times in one pass, enough to fill 20 ms, and divides the time (`dispatches_per_pass` in the
result). The copies and matvecs were repeated 12 to 62 times and the arithmetic kernels twice.

The outputs of this run match a CPU reference. `test/ref.cpp` ran `kernels.metal` as C++ at the
same sizes (`results/cpu_reference.json`), and `test/compare_checks.py` found the Mac's `check`
values equal for all 25 timed rows (6 bandwidth, 3 arithmetic, 16 matvec), f16 kernels included:
integers exactly, floats to a relative 1e-4.

## Run the Metal half

On the Mac, from the repository root. The lease keeps other leased GPU jobs off the GPU while it
runs (`_lib/gpulease.py`).

```sh
(cd metal-calib && swiftc -O metal_bench.swift -o metal_bench)
python3 -m _lib.gpulease run --exclusive --name metal-calib -- metal-calib/metal_bench
```

It reads `kernels.metal` from beside the binary, compiles it at start, and writes
`metal-calib/results/metal.json`. `--quick` uses small sizes.

## Run the WebGPU half

With the bridge page open in a tab on the same Mac, from a session whose working directory is
`claude-workspace` and which has this repository checked out beside it:

```sh
python3 scripts/gpu_bridge.py submit ../experiments/metal-calib/job.js --id metal-calib-3 --target Mac --timeout 600000   # any unused id
python3 scripts/gpu_bridge.py fetch metal-calib-3 --out ../experiments/metal-calib/results
```

## Checks

`sh test/check.sh` needs no GPU. It compiles `kernels.metal` as C++ against a nine-line stand-in
for `<metal_stdlib>` and runs every kernel on the CPU (`test/ref.cpp`), runs `job.js` on
SwiftShader through the bridge's local runner, and compares the `check` values: 14 kernels agree,
and a WGSL kernel with one constant changed fails the comparison. Timings from that run mean
nothing.

Not covered by the check:

- `metal_bench.swift` compiles with Swift 6.0.3 on Linux against a hand-written stand-in for the
  Metal module, so its Swift is checked and its use of the real Metal API is not.
- SwiftShader has no `shader-f16`, so the f16 WGSL kernels are validated by naga and not executed.
  In `job.js` a kernel that fails to compile reports the error in its own row.
- The sizes above assume a Mac. On a phone, pass smaller ones through `opts` (see the top of
  `job.js`).
