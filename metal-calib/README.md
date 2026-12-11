# metal-calib: measure an Apple GPU through Metal and through WebGPU

Two benchmarks that run the same kernels on the same GPU, one through native Metal and one through
WebGPU in a browser, and write the same JSON. Their purpose is to supply measured constants to a
cost model of the GPU, of the kind that rejects a kernel idea before anyone builds it. The WebGPU half
ran on a Mac on 2026-12-11 (`results/webgpu.json`); the Metal half has not run yet, so there is no
ratio between them so far.

The [GPU Bridge](../gpu-bridge/README.md) can time WGSL kernels on
an Apple GPU from a cloud session, but a browser puts its own WebGPU layer between the kernel and
Metal. Once both have run, dividing the two results per test will say which bridge numbers can stand in
for Metal ones and by how much the others are off.

## Tests and the constants they give

| test | kernel | constant it gives a model |
|---|---|---|
| `dispatch` | one thread adds 1 to a counter | cost per dispatch: 1,000 in one command buffer, bound once or rebound each time, and 200 single-dispatch round trips |
| `timers` (WebGPU only) | none | the step of `performance.now()` and of timestamp queries, which bounds what the bridge can resolve |
| `bandwidth` | copy (8 bytes per element), triad (12) | GB/s at 4, 64 and 256 MB per buffer |
| `alu` | 4,096 multiply-adds per thread, 4M threads, in f32, f16 and u32 | arithmetic rate with no memory traffic |
| `threadgroup` | the f32 arithmetic kernel and a 64 MB copy | time against 32 to 1,024 threads per group |
| `matvec` | y = W x for 1 to 8 token columns, W 8,192 by 4,096 in f32 and f16 | how a verify pass grows with its width when the weights are read once |

Every timed run reports three clocks: `enc_ms` (building the commands on the CPU), `wall_ms`
(submit until the GPU reports done) and `gpu_ms` (the GPU's own stamps: `gpuStartTime` and
`gpuEndTime` in Metal, a timestamp query in WebGPU). Each kernel also reports a few output values
as `check`, so two results can be confirmed to have computed the same thing.

## First WebGPU result

Run `metal-calib-2` through the GPU Bridge, 2026-12-11: a Mac in Chrome 158, adapter `apple metal-3`.
WebGPU does not report which Apple chip it is. Times are the GPU's own timestamps, medians of 9.

| test | result |
|---|---|
| tiny dispatch, 1,000 in one pass | 1.31 µs each bound once, 1.25 µs rebound each time; 2.0 to 2.1 µs wall |
| single-dispatch round trip | 0.2 ms wall |
| copy, 64 and 256 MB per buffer | 391 and 393 GB/s |
| triad, 64 and 256 MB per buffer | 429 and 424 GB/s |
| arithmetic, 4M threads by 4,096 multiply-adds | 18.2 ms in f32 and in f16, 17.3 ms in u32 |
| threads per group, 32 to 1,024 | arithmetic 18.1 to 20.2 ms; 64 MB copy 0.62 ms at 32, 0.30 to 0.34 ms from 64 up |
| matvec f32, 1 to 8 columns | 0.62 to 0.65 ms |
| matvec f16, 1 to 8 columns | 0.36 ms at 1 column, 0.44 ms at 8 |

Chrome rounded timestamp queries to 65.536 µs and `performance.now()` to 100 µs in this run. A
kernel shorter than 20 ms is therefore dispatched several times in one pass and its time divided
(`dispatches_per_pass` in the result). The `alu_u32` check values equal the same recurrence
computed in Python.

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
python3 scripts/gpu_bridge.py submit ../experiments/metal-calib/job.js --id metal-calib-1 --target Mac --timeout 600000
python3 scripts/gpu_bridge.py fetch metal-calib-1 --out ../experiments/metal-calib/results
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
