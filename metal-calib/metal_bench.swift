// metal_bench.swift: the native Metal half of metal-calib. It measures the constants a model of the
// GPU needs: what a dispatch costs, memory bandwidth, arithmetic rate, threadgroup scaling and how
// a matrix-vector product scales with the number of token columns. job.js measures the same
// kernels through WebGPU and writes the same JSON shape.
//
//   cd metal-calib && swiftc -O metal_bench.swift -o metal_bench
//   python3 -m _lib.gpulease run --exclusive --name metal-calib -- metal-calib/metal_bench   (from the repo root)
//
// Options: --quick (small sizes), --safe-math (compile kernels.metal with Metal's safe math mode;
// the default is Metal's own, fast), --out PATH (default results/metal.json beside the binary, or
// results/metal-safe.json with --safe-math), --kernels PATH (default kernels.metal beside the binary).
import Foundation
import Metal

// ---------------------------------------------------------------- arguments

var quick = false
var safeMath = false
var outPath: String? = nil
var kernelsPath: String? = nil
do {
    var it = CommandLine.arguments.dropFirst().makeIterator()
    while let a = it.next() {
        switch a {
        case "--quick": quick = true
        case "--safe-math": safeMath = true
        case "--out": outPath = it.next()
        case "--kernels": kernelsPath = it.next()
        default:
            FileHandle.standardError.write("unknown argument \(a)\n".data(using: .utf8)!)
            exit(2)
        }
    }
}
let here = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()

func fail(_ msg: String) -> Never {
    FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
    exit(1)
}
func say(_ msg: String) { FileHandle.standardError.write((msg + "\n").data(using: .utf8)!) }

// ---------------------------------------------------------------- device and kernels

guard let device = MTLCreateSystemDefaultDevice() else { fail("no Metal device") }
guard let queue = device.makeCommandQueue() else { fail("no command queue") }

let kernelsURL = kernelsPath.map { URL(fileURLWithPath: $0) } ?? here.appendingPathComponent("kernels.metal")
guard let source = try? String(contentsOf: kernelsURL, encoding: .utf8) else { fail("cannot read \(kernelsURL.path)") }
let library: MTLLibrary
// Metal's default math mode is fast: the compiler may fuse and reorder floating-point operations.
// --safe-math turns that off, for comparison with a WebGPU implementation that compiles differently.
let compileOptions = MTLCompileOptions()
if safeMath {
    if #available(macOS 15.0, *) { compileOptions.mathMode = .safe } else { compileOptions.fastMathEnabled = false }
}
do { library = try device.makeLibrary(source: source, options: compileOptions) } catch { fail("kernels.metal did not compile: \(error)") }

var pipelines: [String: MTLComputePipelineState] = [:]
func pipeline(_ name: String) -> MTLComputePipelineState {
    if let p = pipelines[name] { return p }
    guard let f = library.makeFunction(name: name) else { fail("kernel \(name) is not in kernels.metal") }
    do {
        let p = try device.makeComputePipelineState(function: f)
        pipelines[name] = p
        return p
    } catch { fail("pipeline \(name): \(error)") }
}

func buffer(_ bytes: Int) -> MTLBuffer {
    guard let b = device.makeBuffer(length: bytes, options: .storageModeShared) else { fail("cannot allocate \(bytes) bytes") }
    return b
}

// ---------------------------------------------------------------- dispatch helpers

// Elements are indexed as y * row + x so that a count past the per-dimension limit WebGPU has
// still fits; the Metal side uses the same split to keep the two kernels identical.
struct Grid {
    let gx: Int
    let gy: Int
    let wg: Int
    var row: Int { gx * wg }
}
func grid(_ n: Int, _ wg: Int = 64) -> Grid {
    let groups = (n + wg - 1) / wg
    let gx = min(groups, 32768)
    return Grid(gx: gx, gy: (groups + gx - 1) / gx, wg: wg)
}

// The parameter block, laid out as struct P in kernels.metal: 8 words.
func params(n: Int, row: Int, k: Int = 0, cols: Int = 0, a: Float = 0, b: Float = 0) -> [UInt32] {
    return [UInt32(n), UInt32(row), UInt32(k), UInt32(cols), a.bitPattern, b.bitPattern, 0, 0]
}

func bind(_ enc: MTLComputeCommandEncoder, _ pso: MTLComputePipelineState, _ p: [UInt32], _ bufs: [MTLBuffer]) {
    enc.setComputePipelineState(pso)
    enc.setBytes(p, length: p.count * MemoryLayout<UInt32>.stride, index: 0)
    for (i, b) in bufs.enumerated() { enc.setBuffer(b, offset: 0, index: i + 1) }
}
func go(_ enc: MTLComputeCommandEncoder, _ g: Grid) {
    enc.dispatchThreadgroups(MTLSize(width: g.gx, height: g.gy, depth: 1),
                             threadsPerThreadgroup: MTLSize(width: g.wg, height: 1, depth: 1))
}
func run(_ name: String, _ p: [UInt32], _ bufs: [MTLBuffer], _ g: Grid) -> (MTLComputeCommandEncoder) -> Void {
    let pso = pipeline(name)
    return { enc in bind(enc, pso, p, bufs); go(enc, g) }
}

// ---------------------------------------------------------------- timing

func nowMs() -> Double { return Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }

// One command buffer per repetition. enc: building the commands on the CPU. wall: commit until
// the GPU reports done. gpu: Metal's own start and end stamps for the buffer on the GPU.
struct Timing {
    var gpu: [Double] = []
    var wall: [Double] = []
    var enc: [Double] = []
    var errors: [String] = []
    var inner = 0
}
func timed(reps: Int, warm: Int = 2, _ encode: (MTLComputeCommandEncoder) -> Void) -> Timing {
    var t = Timing()
    for i in 0..<(warm + reps) {
        autoreleasepool {
            let t0 = nowMs()
            guard let cb = queue.makeCommandBuffer(), let enc = cb.makeComputeCommandEncoder() else {
                t.errors.append("no command buffer")
                return
            }
            encode(enc)
            enc.endEncoding()
            let t1 = nowMs()
            cb.commit()
            cb.waitUntilCompleted()
            let t2 = nowMs()
            if let e = cb.error { t.errors.append(e.localizedDescription) }
            if i >= warm {
                t.enc.append(t1 - t0)
                t.wall.append(t2 - t1)
                t.gpu.append((cb.gpuEndTime - cb.gpuStartTime) * 1000)
            }
        }
    }
    return t
}

// A short kernel is dispatched several times in one command buffer and the times divided, enough
// repeats to fill targetMs. Metal's stamps do not need it; the WebGPU side does (its timestamps
// step by 65.536 us in Chrome), and both sides must measure the same thing.
let targetMs = 20.0
func measure(_ encode: (MTLComputeCommandEncoder) -> Void) -> Timing {
    let probe = timed(reps: 3, encode)
    let one = median(probe.gpu) ?? 0
    let inner = one >= targetMs ? 1 : min(256, Int((targetMs / max(one, 0.05)).rounded(.up)))
    var t = timed(reps: reps) { enc in for _ in 0..<inner { encode(enc) } }
    t.gpu = t.gpu.map { $0 / Double(inner) }
    t.wall = t.wall.map { $0 / Double(inner) }
    t.enc = t.enc.map { $0 / Double(inner) }
    t.inner = inner
    return t
}

func clean(_ x: Double?) -> Any {
    guard let x = x, x.isFinite else { return NSNull() }
    return x
}
func median(_ xs: [Double]) -> Double? {
    let s = xs.filter { $0.isFinite }.sorted()
    return s.isEmpty ? nil : s[s.count / 2]
}
func stats(_ xs: [Double], samples: Bool = true) -> [String: Any] {
    let s = xs.filter { $0.isFinite }
    var d: [String: Any] = ["median": clean(median(s)), "min": clean(s.min()), "max": clean(s.max()), "n": s.count]
    if samples { d["samples"] = xs.map { clean($0) } }
    return d
}
func report(_ t: Timing, samples: Bool = true) -> [String: Any] {
    var d: [String: Any] = ["gpu_ms": stats(t.gpu, samples: samples), "wall_ms": stats(t.wall, samples: samples),
                            "enc_ms": stats(t.enc, samples: samples)]
    if !t.errors.isEmpty { d["errors"] = Array(Set(t.errors)) }
    if t.inner > 0 { d["dispatches_per_pass"] = t.inner }
    return d
}

func floats(_ b: MTLBuffer, _ idx: [Int]) -> [Any] {
    return idx.map { clean(Double(b.contents().load(fromByteOffset: $0 * 4, as: Float.self))) }
}
func words(_ b: MTLBuffer, _ idx: [Int]) -> [Any] {
    return idx.map { Int(b.contents().load(fromByteOffset: $0 * 4, as: UInt32.self)) }
}

func sysctlString(_ name: String) -> Any {
    var size = 0
    guard sysctlbyname(name, nil, &size, nil, 0) == 0, size > 0 else { return NSNull() }
    var buf = [CChar](repeating: 0, count: size)
    guard sysctlbyname(name, &buf, &size, nil, 0) == 0 else { return NSNull() }
    return String(cString: buf)
}

// ---------------------------------------------------------------- sizes

let reps = quick ? 5 : 9
let nDispatch = quick ? 200 : 1000        // tiny dispatches per command buffer
let nRound = quick ? 50 : 200             // single-dispatch command buffers
let megabytes = quick ? [4, 16] : [4, 64, 256]
let aluN = quick ? 1 << 18 : 1 << 22      // threads
let aluK = quick ? 1024 : 4096            // multiply-adds per thread
let mvRows = quick ? 1024 : 8192
let mvCols = quick ? 1024 : 4096
let sweepMB = quick ? 16 : 64

var tests: [String: Any] = [:]

// ---------------------------------------------------------------- 1. dispatch cost

do {
    say("dispatch")
    let d = buffer(16)
    d.contents().storeBytes(of: Float(0), as: Float.self)
    let pso = pipeline("tiny")
    let p = params(n: 1, row: 1, a: 1)
    let one = Grid(gx: 1, gy: 1, wg: 1)
    var out: [String: Any] = ["dispatches_per_buffer": nDispatch]

    // The pipeline and buffers are bound once; each dispatch is one encoder call.
    let once = timed(reps: reps) { enc in
        bind(enc, pso, p, [d])
        for _ in 0..<nDispatch { go(enc, one) }
    }
    // Everything is bound again before each dispatch, as an engine that alternates kernels does.
    let rebind = timed(reps: reps) { enc in
        for _ in 0..<nDispatch { bind(enc, pso, p, [d]); go(enc, one) }
    }
    for (name, t) in [("bound_once", once), ("rebind", rebind)] {
        var r = report(t)
        let per = 1000.0 / Double(nDispatch)
        r["us_per_dispatch"] = ["enc": clean(median(t.enc).map { $0 * per }), "gpu": clean(median(t.gpu).map { $0 * per }),
                                "wall": clean(median(t.wall).map { $0 * per })] as [String: Any]
        out[name] = r
    }
    // One dispatch per command buffer: the cost of a synchronous round trip to the GPU.
    out["roundtrip"] = report(timed(reps: nRound, warm: 10) { enc in bind(enc, pso, p, [d]); go(enc, one) })
    let expected = 2 * (reps + 2) * nDispatch + nRound + 10
    out["count"] = floats(d, [0])[0]
    out["count_expected"] = expected
    tests["dispatch"] = out
}

// ---------------------------------------------------------------- 2. memory bandwidth

do {
    say("bandwidth")
    let maxN = (megabytes.max()! << 20) / 4
    let s1 = buffer(maxN * 4), s2 = buffer(maxN * 4), d = buffer(maxN * 4)
    let g0 = grid(maxN)
    for b in [s1, s2] { _ = timed(reps: 1, warm: 0, run("fill_f32", params(n: maxN, row: g0.row), [b], g0)) }
    var rows: [[String: Any]] = []
    for mb in megabytes {
        let n = (mb << 20) / 4
        let g = grid(n)
        for (name, bufs, bytesPer) in [("copy_f32", [s1, d], 8), ("triad_f32", [s1, s2, d], 12)] {
            let t = measure(run(name, params(n: n, row: g.row, a: 3), bufs, g))
            var r = report(t)
            r["kernel"] = name
            r["mb_per_buffer"] = mb
            r["gb_per_s"] = clean(median(t.gpu).map { Double(n * bytesPer) / ($0 / 1000) / 1e9 })
            r["check"] = floats(d, [0, 1, n - 1])
            rows.append(r)
        }
    }
    tests["bandwidth"] = rows
}

// ---------------------------------------------------------------- 3. arithmetic rate

let aluKernels = ["alu_f32", "alu_f16", "alu_u32"]
do {
    say("alu")
    let d = buffer(aluN * 4)
    let g = grid(aluN)
    var rows: [[String: Any]] = []
    for name in aluKernels {
        let t = measure(run(name, params(n: aluN, row: g.row, k: aluK, a: 0.999, b: 0.001), [d], g))
        var r = report(t)
        r["kernel"] = name
        r["threads"] = aluN
        r["iterations"] = aluK
        r["giga_iterations_per_s"] = clean(median(t.gpu).map { Double(aluN) * Double(aluK) / ($0 / 1000) / 1e9 })
        r["check"] = name == "alu_u32" ? words(d, [1, 2, aluN - 1]) : floats(d, [1, 2, aluN - 1])
        rows.append(r)
    }
    tests["alu"] = rows
}

// ---------------------------------------------------------------- 4. threadgroup size

do {
    say("threadgroup")
    let n = (sweepMB << 20) / 4
    let s = buffer(n * 4), d = buffer(max(n, aluN) * 4)
    let g0 = grid(n)
    _ = timed(reps: 1, warm: 0, run("fill_f32", params(n: n, row: g0.row), [s], g0))
    let limit = min(pipeline("alu_f32").maxTotalThreadsPerThreadgroup, pipeline("copy_f32").maxTotalThreadsPerThreadgroup)
    var rows: [[String: Any]] = []
    for wg in [32, 64, 128, 256, 512, 1024] where wg <= limit {
        let ga = grid(aluN, wg), gc = grid(n, wg)
        let alu = measure(run("alu_f32", params(n: aluN, row: ga.row, k: aluK, a: 0.999, b: 0.001), [d], ga))
        let copy = measure(run("copy_f32", params(n: n, row: gc.row), [s, d], gc))
        rows.append(["threads_per_group": wg, "alu_f32": report(alu, samples: false), "copy_f32": report(copy, samples: false)])
    }
    tests["threadgroup"] = ["max_threads_per_group": limit, "execution_width": pipeline("alu_f32").threadExecutionWidth,
                            "copy_mb": sweepMB, "rows": rows] as [String: Any]
}

// ---------------------------------------------------------------- 5. matrix-vector product by width

do {
    say("matvec")
    var rows: [[String: Any]] = []
    let y = buffer(mvRows * 8 * 4)
    for (ft, size) in [("f32", 4), ("f16", 2)] {
        let w = buffer(mvRows * mvCols * size), x = buffer(mvCols * 8 * size)
        let gw = grid(mvRows * mvCols), gx = grid(mvCols * 8)
        _ = timed(reps: 1, warm: 0, run("fill_" + ft, params(n: mvRows * mvCols, row: gw.row), [w], gw))
        _ = timed(reps: 1, warm: 0, run("fill_" + ft, params(n: mvCols * 8, row: gx.row), [x], gx))
        let g = grid(mvRows)
        for width in 1...8 {
            let t = measure(run("matvec_\(ft)_\(width)", params(n: mvRows, row: g.row, cols: mvCols), [w, x, y], g))
            var r = report(t)
            r["type"] = ft
            r["width"] = width
            r["weights_gb_per_s"] = clean(median(t.gpu).map { Double(mvRows * mvCols * size) / ($0 / 1000) / 1e9 })
            r["check"] = floats(y, [0, mvRows - 1, (width - 1) * mvRows])
            rows.append(r)
        }
    }
    tests["matvec"] = ["rows": mvRows, "cols": mvCols, "runs": rows] as [String: Any]
}

// ---------------------------------------------------------------- write the result

let info = ProcessInfo.processInfo
let maxGroup = device.maxThreadsPerThreadgroup
let result: [String: Any] = [
    "backend": "metal",
    "schema": 1,
    "quick": quick,
    "math_mode": safeMath ? "safe" : "fast (Metal's default)",
    "date": ISO8601DateFormatter().string(from: Date()),
    "device": [
        "name": device.name,
        "model": sysctlString("hw.model"),
        "chip": sysctlString("machdep.cpu.brand_string"),
        "os": info.operatingSystemVersionString,
        "memory_gb": Double(info.physicalMemory) / 1e9,
        "unified_memory": device.hasUnifiedMemory,
        "recommended_working_set_gb": Double(device.recommendedMaxWorkingSetSize) / 1e9,
        "max_buffer_gb": Double(device.maxBufferLength) / 1e9,
        "max_threads_per_group": [maxGroup.width, maxGroup.height, maxGroup.depth],
        "thermal_state": info.thermalState.rawValue,
        "low_power_mode": info.isLowPowerModeEnabled,
    ] as [String: Any],
    "tests": tests,
]
let outURL = outPath.map { URL(fileURLWithPath: $0) } ?? here.appendingPathComponent(safeMath ? "results/metal-safe.json" : "results/metal.json")
do {
    try FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    let data = try JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys])
    try data.write(to: outURL)
    say("wrote \(outURL.path)")
} catch { fail("cannot write \(outURL.path): \(error)") }
