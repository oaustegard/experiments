# metal-calib: measure an Apple GPU through Metal and through WebGPU

Two benchmarks that run the same kernels on the same GPU, one through native Metal and one through
WebGPU in a browser, and write the same JSON. They measure the constants a cost model of a GPU
needs: a model that predicts a kernel's time from its dispatches and the bytes it moves, so a kernel
design can be rejected before anyone builds it.
[A post on modeling an M5 Max GPU this way](https://dj.kz/posts/four-refuted-kernels-self-calibrating-adaptive-k/)
prompted the pair; no such model exists in this repository yet. Both halves have run on one M5 Max
with 128 GB of unified memory: WebGPU on 2026-12-11, Metal on 2026-12-12.

The [GPU Bridge](../gpu-bridge/README.md) lets a Claude Code session in the cloud run WGSL kernels
on the GPU of a Mac that has the bridge page open, and returns their timings. A browser puts its
WebGPU layer between the kernel and Metal, so those timings differ from native ones. On this M5
Max, the cost of a dispatch is the same through both, and kernel bodies take 1.3 to 1.4 times as
long through WebGPU when they stream memory and 1.4 to 1.6 times as long when they loop over
arithmetic or a matrix-vector product.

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

## Metal against WebGPU

Metal ran three times on 2026-12-12 under an exclusive GPU lease, on mains power, macOS 27.2.1
(build 26B131), thermal state nominal: [`metal.json`](results/metal.json) (Metal's default fast
math), [`metal-safe.json`](results/metal-safe.json) (safe math) and
[`metal-rerun.json`](results/metal-rerun.json) (fast math again, half an hour later). All three
match the CPU reference on all 25 checked rows. The WebGPU figures are from the job described in
the next section, run about 16 hours earlier on the same machine. Metal times are on
`gpuStartTime` and `gpuEndTime`, which step in tens of nanoseconds, so its kernels were repeated
within a pass the same way only to keep the two methods equal.

| test | Metal, three runs | WebGPU | WebGPU / Metal |
|---|---|---|---|
| tiny dispatch, bound again before each of 1,000 | 1.21 to 1.29 µs | 1.25 µs | 0.96 to 1.03 |
| tiny dispatch, bound once | 1.21 to 1.92 µs | 1.31 µs | 0.68 to 1.08 |
| one dispatch per command buffer, submitted and waited for (wall) | 0.13 to 0.14 ms | 0.2 ms | 1.41 to 1.52 |
| copy and triad, 64 and 256 MB per buffer | 534 to 560 GB/s | 391 to 429 GB/s | 1.28 to 1.38 |
| arithmetic, 4M threads by 4,096 multiply-adds, f32, f16, u32 | 11.4 to 11.5 ms | 17.3 to 18.2 ms | 1.52 to 1.58 |
| matvec f32, 1 to 8 token columns | 0.40 to 0.45 ms | 0.62 to 0.65 ms | 1.42 to 1.59 |
| matvec f16, 1 to 8 token columns | 0.24 to 0.30 ms | 0.36 to 0.44 ms | 1.42 to 1.61 |
| 64 MB copy at 32 threads per group | 0.37 ms | 0.62 ms | 1.70 |

The ratio for every row is in [`ratio.json`](results/ratio.json),
[`ratio-safe.json`](results/ratio-safe.json) and [`ratio-rerun.json`](results/ratio-rerun.json).

- **Dispatch cost transfers.** A dispatch inside a pass costs 1.2 to 1.3 µs on the GPU through
  either API. The bound-once figure varied from 1.21 to 1.92 µs across Metal runs, with single
  passes up to 4 µs, so the rebound figure is the steadier one. A round trip from submit to
  completion costs 0.13 to 0.14 ms through Metal and 0.2 ms through Chrome, whose wall clock steps
  by 0.1 ms.
- **Kernel bodies take longer through WebGPU.** The arithmetic kernel reads no memory inside its
  loop and still takes 1.52 to 1.58 times as long, so the extra time comes from the code Chrome
  generates and not from memory access. Which part of that code costs it was not measured here.
- **Math mode changes nothing measurable for these kernels.** Safe and fast math differ by under 5%
  on every row, and the second fast-math run differs from the first by as much (5% on the f32
  matvec).
- **The f16 matvec growth with width is native.** From 1 to 8 token columns it takes 22% longer on
  Metal (0.245 to 0.30 ms) and 23% longer through WebGPU, against 5% for f32 on Metal.
- **Small buffers stream faster natively.** At 4 MB per buffer the Metal copy reached 758 GB/s,
  against about 545 GB/s at 64 MB and up; the bandwidth row above leaves the 4 MB rows out.

To turn a bridge timing of kernels like these into a Metal estimate, divide by about 1.3 for one
that streams memory and about 1.5 for one that loops; carry dispatch counts across unchanged.

## WebGPU result

One job through the GPU Bridge on 2026-12-11, in Chrome 158 on an M5 Max with 128 GB of unified
memory; the full output is [`results/webgpu.json`](results/webgpu.json). WebGPU reports the adapter
only as `apple metal-3`, so the file's `device.machine` field was filled in from Oskar's statement of which machine ran it.

Chrome rounded timestamp queries to 65.536 µs in this job and `performance.now()`, the source of the
wall times, to 100 µs. Most kernels finish in under 2 ms, about 30 timestamp steps, so `job.js` dispatches a kernel several
times in one pass, enough to fill 20 ms, and divides the time by that count (`dispatches_per_pass`
in the output). Each figure below is the median of 9 such passes, on the GPU's timestamps unless it
says wall.

| test | result |
|---|---|
| tiny dispatch, 1,000 in one pass | 1.31 µs each with the pipeline bound once, 1.25 µs with it bound again before every dispatch (one timestamp step over 1,000 dispatches is 0.07 µs, so the two are one step apart and cannot be told apart); 2.0 to 2.1 µs wall |
| one dispatch per command buffer, submitted and waited for | 0.2 ms wall, the median of 200; the GPU time is below one timestamp step |
| copy, 64 and 256 MB per buffer | 391 and 393 GB/s |
| triad, 64 and 256 MB per buffer | 429 and 424 GB/s |
| arithmetic, 4M threads by 4,096 multiply-adds, 64 threads per group | 18.2 ms in f32 and in f16, 17.3 ms in u32 |
| arithmetic at 32, 64, 128, 256, 512 and 1,024 threads per group | 18.2, 18.1, 18.2, 18.2, 18.4 and 20.2 ms |
| 64 MB copy at the same six group sizes | 0.62, 0.34, 0.31, 0.33, 0.31 and 0.30 ms |
| matvec f32, W 8,192 by 4,096, at 1 and at 8 token columns | 0.62 and 0.64 ms |
| matvec f16, same W, at 1 and at 8 token columns | 0.36 and 0.44 ms |

GB/s is bytes read plus bytes written, divided by GPU time. The 4 MB bandwidth rows and matvec
widths 2 to 7 are in the output file.

What a cost model can take from it:

- A dispatch inside a pass costs about 1.3 µs on the GPU and 2 µs wall. A pass submitted on its
  own and waited for costs 0.2 ms wall, a hundred times that.
- A kernel that streams memory moves about 390 to 430 GB/s once its buffers are 64 MB or more.
- Multiplying 8 token columns by the weight matrix in one pass costs 3% more than 1 column in f32,
  which fits a pass whose time goes to reading the weights once. In f16 it costs 23% more, and this
  job does not say why.
- f16 arithmetic runs at the rate of f32. At 1 column the f16 matvec takes 0.58 of the f32
  time, with half the weight bytes to read.
- Threads per group change little between 64 and 512. A copy takes twice as long at 32, and
  arithmetic takes 10% longer at 1,024.

The post that prompted this measured the same chip through native Metal and gives about 1.75 µs
per tiny dispatch and 680 GB/s for one of its kernels. Native Metal here gave 1.2 to 1.3 µs and
about 545 GB/s, with different kernels from the post's.

The outputs of this job match a CPU reference. `test/ref.cpp` ran `kernels.metal` as C++ at the
same sizes (see Checks; `results/cpu_reference.json`), and `test/compare_checks.py` found the Mac's
`check` values equal for all 25 rows that have them (6 bandwidth, 3 arithmetic, 16 matvec):
integers exactly, floats to a relative 1e-4. That includes the f16 kernels, which the check below
cannot execute. The dispatch test checks itself: its counter read 22,420, the number of dispatches
issued across all its passes, warm-up included.

## Run the Metal half

On the Mac, from the repository root. The lease keeps other leased GPU jobs off the GPU while it
runs (`_lib/gpulease.py`).

```sh
(cd metal-calib && swiftc -O metal_bench.swift -o metal_bench)
python3 -m _lib.gpulease run --exclusive --name metal-calib -- metal-calib/metal_bench
python3 -m _lib.gpulease run --exclusive --name metal-calib -- metal-calib/metal_bench --safe-math
```

It reads `kernels.metal` from beside the binary, compiles it at start, and writes
`metal-calib/results/metal.json`. `--quick` uses small sizes. Metal compiles kernels in its fast
math mode by default, which lets the compiler fuse and reorder floating-point operations;
`--safe-math` turns that off and writes `results/metal-safe.json`. Run both, since it is not known
which mode the browser's WebGPU layer uses. Then check that Metal computed the same values as the
CPU reference, and divide the two results:

```sh
python3 metal-calib/test/compare_checks.py metal-calib/results/cpu_reference.json metal-calib/results/metal.json
python3 metal-calib/test/compare_checks.py metal-calib/results/cpu_reference.json metal-calib/results/metal-safe.json
python3 metal-calib/compare.py                                   # fast math
python3 metal-calib/compare.py metal-calib/results/metal-safe.json  # safe math
```

`compare.py` prints each row's median time on both sides and the ratio WebGPU / Metal, on GPU time
where both have it, and writes `results/ratio.json` (or `results/ratio-safe.json`).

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
  Metal module, so its Swift is checked there and its use of the real Metal API is not. It built
  and ran unchanged on the M5 Max.
- SwiftShader has no `shader-f16`, so the f16 WGSL kernels are validated by naga and not executed.
  In `job.js` a kernel that fails to compile reports the error in its own row.
- The sizes above assume a Mac. On a phone, pass smaller ones through `opts` (see the top of
  `job.js`).
