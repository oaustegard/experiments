// The WebGPU executor for graph.js's Graph: the float ops as WGSL kernels, with integer and shape
// arithmetic left on the CPU (it is a few numbers per op). A float tensor lives on the GPU from the
// op that makes it until its last reader; constants (weights) are uploaded once, on first use. An op
// or a form of one with no kernel here (integer inputs, Gemm with alpha, beta or transA, Slice with a
// negative step, non-contiguous reduction axes, ArgMax select_last_index) runs on the CPU in graph.js,
// its GPU inputs read back first; `stats.cpuOps` and `stats.reads` after a run count those.
//
//   const r = new GpuGraph(device, Graph.fromBytes(bytes));
//   const out = await r.run(feeds);        // same feeds and outputs as Graph.run, read back to the CPU
//
// Float and bool feeds are uploaded when the run starts. { uploadFeeds: false } leaves them on the
// CPU until an op that uploads its input (Conv) or reads a GPU tensor, which is how Indra Tiny ran
// before this module moved into webgpu-kit.
//
// A value one run makes and a later run reads (a KV cache) need not leave the GPU:
//   const a = await r.run(feeds, ["logits"], { hold: ["kv_out"] });     // a.kv_out is a GPU tensor
//   const b = await r.run({ ...next, kv_in: a.kv_out }, ["logits"], { hold: ["kv_out"] });
//   r.free(a.kv_out);                                                   // yours until you free it
//
// Each kernel is specialized only by its op (the WGSL source); shapes, strides and offsets go in a
// small storage buffer of u32 words, so an input of any size compiles nothing new after the first one.

import { OPS, bstrides, broadcastDims, convUnsupported, resizePlan, size, sliceParams, softmaxAxis, stridesOf } from "./graph.js";

const WG = 64;
const MAX_GROUPS = 65535; // WebGPU's default maxComputeWorkgroupsPerDimension
const MAXR = 6; // tensor rank the index kernels handle
const axisOf = (a, r) => (a < 0 ? a + r : a);
const ints = (t) => Array.from(t.data, Number);

// ------------------------------------------------------------------ WGSL

const HEAD = (nIn, extra = "") => `
@group(0) @binding(0) var<storage, read> P: array<u32>;
@group(0) @binding(1) var<storage, read_write> Y: array<f32>;
${Array.from({ length: nIn }, (_, i) => `@group(0) @binding(${i + 2}) var<storage, read> X${i}: array<f32>;`).join("\n")}
${extra}
fn pf(i: u32) -> f32 { return bitcast<f32>(P[i]); }
fn pi(i: u32) -> i32 { return bitcast<i32>(P[i]); }
`;
const MAIN = `@compute @workgroup_size(${WG}) fn main(@builtin(global_invocation_id) g: vec3<u32>, @builtin(num_workgroups) nw: vec3<u32>) {
  let e = g.x + g.y * nw.x * ${WG}u;`;

// float math shared by the elementwise kernels: erf and range-reduced sin/cos that do not depend on
// the device's builtins being accurate far from zero
const MATH = `
fn erf_(x: f32) -> f32 {
  // erf to ~1e-7: Abramowitz-Stegun 7.1.28 is too coarse; this is the W. J. Cody rational form for |x| < 0.5
  // and erfc = exp(-x^2) * R(1/x) beyond, in f32
  let ax = abs(x);
  if (ax < 0.5) {
    let t = x * x;
    let p = (((0.185777706 * t + 3.16112374) * t + 113.864154) * t + 377.485238) * t + 3209.37759;
    let q = (((t + 23.6012910) * t + 244.024638) * t + 1282.61653) * t + 2844.23683;
    return x * p / q;
  }
  if (ax > 6.0) { return sign(x); }
  // erfc(ax) by a rational in ax (Cody, 0.5 <= x <= 4) or in 1/x^2 beyond
  var r: f32;
  if (ax < 4.0) {
    var p = 2.15311535e-8 * ax;
    var q = ax;
    p = (p + 0.564188497) * ax; q = (q + 15.7449261) * ax;
    p = (p + 8.88314979) * ax; q = (q + 117.693951) * ax;
    p = (p + 66.1191906) * ax; q = (q + 537.181102) * ax;
    p = (p + 298.635138) * ax; q = (q + 1621.38957) * ax;
    p = (p + 881.952221) * ax; q = (q + 3290.79924) * ax;
    p = (p + 1712.04761) * ax; q = (q + 4362.61909) * ax;
    p = (p + 2051.07838) * ax; q = (q + 3439.36767) * ax;
    r = (p + 1230.33935) / (q + 1230.33935);
  } else {
    let z = 1.0 / (ax * ax);
    var p = 0.0163153871 * z;
    var q = z;
    p = (p + 0.305326635) * z; q = (q + 2.56852019) * z;
    p = (p + 0.360344900) * z; q = (q + 1.87295285) * z;
    p = (p + 0.125781726) * z; q = (q + 0.527905103) * z;
    p = (p + 0.0160837851) * z; q = (q + 0.0605183413) * z;
    r = z * (p + 0.000658749162) / (q + 0.00233520498);
    r = (0.564189584 - r) / ax;
  }
  let erfc = exp(-ax * ax) * r;
  return select(erfc - 1.0, 1.0 - erfc, x > 0.0);
}
// sin and cos with Cody-Waite reduction to [-pi/4, pi/4] and the cephes sinf/cosf polynomials
fn sc_(x: f32, want_cos: bool) -> f32 {
  let j = round(x * 0.636619772);   // nearest multiple of pi/2
  let r = ((x - j * 1.5703125) - j * 4.83751297e-4) - j * 7.54978995e-8;
  var q = i32(j);
  if (want_cos) { q = q + 1; }
  let z = r * r;
  let s = r + r * z * ((-1.9515295891e-4 * z + 8.3321608736e-3) * z - 1.6666654611e-1);
  let c = 1.0 - 0.5 * z + z * z * ((2.443315711809948e-5 * z - 1.388731625493765e-3) * z + 4.166664568298827e-2);
  let m = ((q % 4) + 4) % 4;
  if (m == 0) { return s; }
  if (m == 1) { return c; }
  if (m == 2) { return -s; }
  return -c;
}
`;

// elementwise over up to 3 broadcast inputs: P = [n, rank, dims[6], st0[6], st1[6], st2[6], f0, f1]
const ew = (expr, nIn) => HEAD(nIn) + MATH + `${MAIN}
  if (e >= P[0]) { return; }
  let r = P[1];
  var rem = e;
  var o0 = 0u; var o1 = 0u; var o2 = 0u;
  for (var k = 0u; k < r; k++) {
    let a = r - 1u - k;
    let d = P[2u + a];
    let i = rem % d;
    rem = rem / d;
    o0 += i * P[8u + a]; o1 += i * P[14u + a]; o2 += i * P[20u + a];
  }
  let f0 = pf(26u); let f1 = pf(27u);
  ${nIn > 0 ? "let a = X0[o0];" : ""} ${nIn > 1 ? "let b = X1[o1];" : ""} ${nIn > 2 ? "let c = X2[o2];" : ""}
  Y[e] = ${expr};
}`;

// elementwise, one input, written over that input: P = [n, f0, f1]. A buffer cannot be bound for reading
// and for writing in one dispatch, so this needs a kernel of its own.
const ewInPlace = (expr) => HEAD(0) + MATH + `${MAIN}
  if (e >= P[0]) { return; }
  let f0 = pf(1u); let f1 = pf(2u);
  let a = Y[e];
  Y[e] = ${expr};
}`;

// add a broadcast input to a tensor in its own buffer: P = [n, rank, dims[6], st[6]]
const ADD_TO = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let r = P[1];
  var rem = e;
  var o = 0u;
  for (var k = 0u; k < r; k++) {
    let a = r - 1u - k;
    o += (rem % P[2u + a]) * P[8u + a];
    rem = rem / P[2u + a];
  }
  Y[e] = Y[e] + X0[o];
}`;

// strided copy: P = [n, rank, dims[6], src st[6], src off, dst st[6], dst off]
const COPY = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let r = P[1];
  var rem = e;
  var s = P[14];
  var d = P[21];
  for (var k = 0u; k < r; k++) {
    let a = r - 1u - k;
    let n = P[2u + a];
    let i = rem % n;
    rem = rem / n;
    s += i * P[8u + a];
    d += i * P[15u + a];
  }
  Y[d] = X0[s];
}`;

// gather along one axis with an index list: P = [n, D, inner, nIdx] ; X1 = indices (as f32)
const GATHER = HEAD(2) + `${MAIN}
  if (e >= P[0]) { return; }
  let inner = P[2]; let nIdx = P[3];
  let i = e % inner;
  let j = (e / inner) % nIdx;
  let o = e / (inner * nIdx);
  var t = i32(X1[j]);
  if (t < 0) { t += i32(P[1]); }
  Y[e] = X0[(o * P[1] + u32(t)) * inner + i];
}`;

// nearest resize (asymmetric, floor): P = [n, rank, odims[6], istrides[6], idims[6]], scales f32 [6] at 26
const RESIZE = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let r = P[1];
  var rem = e;
  var s = 0u;
  for (var k = 0u; k < r; k++) {
    let a = r - 1u - k;
    let i = rem % P[2u + a];
    rem = rem / P[2u + a];
    let j = min(u32(floor(f32(i) / pf(26u + a))), P[14u + a] - 1u);
    s += j * P[8u + a];
  }
  Y[e] = X0[s];
}`;

// conv (1-D as H = 1): P = [n, C, H, W, O, cg, kh, kw, sh, sw, pt, pl, dh, dw, OH, OW, og, bias]
const CONV = HEAD(3) + `${MAIN}
  if (e >= P[0]) { return; }
  let C = P[1]; let H = i32(P[2]); let W = i32(P[3]); let O = P[4]; let cg = P[5];
  let kh = P[6]; let kw = P[7];
  let OH = P[14]; let OW = P[15];
  let ox = e % OW; let oy = (e / OW) % OH; let o = (e / (OW * OH)) % O; let n = e / (OW * OH * O);
  let gi = o / P[16];
  var s = 0.0;
  let y0 = i32(oy * P[8]) - i32(P[10]);
  let x0 = i32(ox * P[9]) - i32(P[11]);
  for (var c = 0u; c < cg; c++) {
    let xc = (n * C + gi * cg + c) * u32(H) * u32(W);
    let wc = (o * cg + c) * kh * kw;
    for (var ky = 0u; ky < kh; ky++) {
      let iy = y0 + i32(ky * P[12]);
      if (iy < 0 || iy >= H) { continue; }
      for (var kx = 0u; kx < kw; kx++) {
        let ix = x0 + i32(kx * P[13]);
        if (ix < 0 || ix >= W) { continue; }
        s += X0[xc + u32(iy * W + ix)] * X1[wc + ky * kw + kx];
      }
    }
  }
  if (P[17] != 0u) { s += X2[o]; }
  Y[e] = s;
}`;

// batched matmul, 16 x 16 tiles: P = [M, K, N, nb, brank, bdims[4], ast[4], bst[4], first[3]]  (batch
// strides in matrices); grid = (ceil(N/16), ceil(M/16), nb), split into several dispatches where a side is
// over MAX_GROUPS, each starting at workgroup `first`
const MM = `
@group(0) @binding(0) var<storage, read> P: array<u32>;
@group(0) @binding(1) var<storage, read_write> Y: array<f32>;
@group(0) @binding(2) var<storage, read> A: array<f32>;
@group(0) @binding(3) var<storage, read> B: array<f32>;
var<workgroup> ta: array<f32, 256>;
var<workgroup> tb: array<f32, 256>;
@compute @workgroup_size(16, 16) fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) {
  let wg = wid + vec3<u32>(P[17], P[18], P[19]);
  let M = P[0]; let K = P[1]; let N = P[2];
  let q = wg.z;
  // batch offsets
  var rem = q; var ao = 0u; var bo = 0u;
  let br = P[4];
  for (var k = 0u; k < br; k++) {
    let a = br - 1u - k;
    let i = rem % P[5u + a];
    rem = rem / P[5u + a];
    ao += i * P[9u + a]; bo += i * P[13u + a];
  }
  ao *= M * K; bo *= K * N;
  let row = wg.y * 16u + l.y; let col = wg.x * 16u + l.x;
  var s = 0.0;
  for (var t = 0u; t < K; t += 16u) {
    let ka = t + l.x; let kb = t + l.y;
    ta[l.y * 16u + l.x] = select(0.0, A[ao + row * K + ka], row < M && ka < K);
    tb[l.y * 16u + l.x] = select(0.0, B[bo + kb * N + col], kb < K && col < N);
    workgroupBarrier();
    for (var k = 0u; k < 16u; k++) { s += ta[l.y * 16u + k] * tb[k * 16u + l.x]; }
    workgroupBarrier();
  }
  if (row < M && col < N) { Y[q * M * N + row * N + col] = s; }
}`;

// short rows (D <= SHORT_ROW) of a [outer, D, inner] view, one thread per row: P = [rows, D, inner, mode]
// mode 0 sum, 1 mean, 5 max
const SHORT_ROW = 128;
const SROW = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let D = P[1]; let inner = P[2]; let mode = P[3];
  let base = (e / inner) * D * inner + e % inner;
  var acc = select(0.0, -3.4e38, mode == 5u);
  for (var k = 0u; k < D; k++) {
    let v = X0[base + k * inner];
    if (mode == 5u) { acc = max(acc, v); } else { acc += v; }
  }
  if (mode == 1u) { acc = acc / f32(D); }
  Y[e] = acc;
}`;

// one workgroup per row of a [outer, D, inner] view: P = [rows, D, inner, mode], f eps at 4
// mode 0 sum, 1 mean, 2 softmax, 3 layernorm (X1 gamma, X2 beta, over D), 4 argmax (index as f32), 5 max
const ROW = `
@group(0) @binding(0) var<storage, read> P: array<u32>;
@group(0) @binding(1) var<storage, read_write> Y: array<f32>;
@group(0) @binding(2) var<storage, read> X0: array<f32>;
@group(0) @binding(3) var<storage, read> X1: array<f32>;
@group(0) @binding(4) var<storage, read> X2: array<f32>;
var<workgroup> red: array<f32, 64>;
var<workgroup> ridx: array<u32, 64>;
fn sum64(v: f32, t: u32) -> f32 {
  red[t] = v;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s = s >> 1u) {
    if (t < s) { red[t] = red[t] + red[t + s]; }
    workgroupBarrier();
  }
  let r = red[0];
  workgroupBarrier();
  return r;
}
fn max64(v: f32, t: u32) -> f32 {
  red[t] = v;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s = s >> 1u) {
    if (t < s) { red[t] = max(red[t], red[t + s]); }
    workgroupBarrier();
  }
  let r = red[0];
  workgroupBarrier();
  return r;
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(num_workgroups) nw: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) {
  let row = wg.x + wg.y * nw.x;
  if (row >= P[0]) { return; }
  let D = P[1]; let inner = P[2]; let mode = P[3]; let t = l.x;
  let base = (row / inner) * D * inner + row % inner;
  if (mode == 4u) {
    var bv = -3.4e38; var bi = 0u;
    for (var k = t; k < D; k += 64u) { let v = X0[base + k * inner]; if (v > bv) { bv = v; bi = k; } }
    red[t] = bv; ridx[t] = bi;
    workgroupBarrier();
    for (var s = 32u; s > 0u; s = s >> 1u) {
      if (t < s) {
        let v = red[t + s]; let i = ridx[t + s];
        if (v > red[t] || (v == red[t] && i < ridx[t])) { red[t] = v; ridx[t] = i; }
      }
      workgroupBarrier();
    }
    if (t == 0u) { Y[row] = f32(ridx[0]); }
    return;
  }
  if (mode <= 1u || mode == 5u) {
    var s = select(0.0, -3.4e38, mode == 5u);
    for (var k = t; k < D; k += 64u) { let v = X0[base + k * inner]; if (mode == 5u) { s = max(s, v); } else { s += v; } }
    var r: f32;
    if (mode == 5u) { r = max64(s, t); } else { r = sum64(s, t); }
    if (t == 0u) { Y[row] = select(r, r / f32(D), mode == 1u); }
    return;
  }
  if (mode == 2u) {
    var m = -3.4e38;
    for (var k = t; k < D; k += 64u) { m = max(m, X0[base + k * inner]); }
    m = max64(m, t);
    var s = 0.0;
    for (var k = t; k < D; k += 64u) { s += exp(X0[base + k * inner] - m); }
    s = sum64(s, t);
    for (var k = t; k < D; k += 64u) { Y[base + k * inner] = exp(X0[base + k * inner] - m) / s; }
    return;
  }
  // layernorm over D (inner = 1)
  var s = 0.0;
  for (var k = t; k < D; k += 64u) { s += X0[base + k]; }
  let mean = sum64(s, t) / f32(D);
  var v = 0.0;
  for (var k = t; k < D; k += 64u) { let d = X0[base + k] - mean; v += d * d; }
  let inv = 1.0 / sqrt(sum64(v, t) / f32(D) + bitcast<f32>(P[4]));
  for (var k = t; k < D; k += 64u) { Y[base + k] = (X0[base + k] - mean) * inv * X1[k] + X2[k]; }
}`;

// 2-D pooling: P = [n, H, W, kh, kw, sh, sw, pt, pl, OH, OW, max, countPad]
const POOL = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let H = i32(P[1]); let W = i32(P[2]); let OH = P[9]; let OW = P[10];
  let ox = e % OW; let oy = (e / OW) % OH; let nc = e / (OW * OH);
  var s = select(0.0, -3.4e38, P[11] != 0u);
  var cnt = 0.0;
  for (var ky = 0u; ky < P[3]; ky++) {
    let iy = i32(oy * P[5] + ky) - i32(P[7]);
    for (var kx = 0u; kx < P[4]; kx++) {
      let ix = i32(ox * P[6] + kx) - i32(P[8]);
      if (iy >= 0 && iy < H && ix >= 0 && ix < W) {
        let v = X0[nc * u32(H * W) + u32(iy * W + ix)];
        if (P[11] != 0u) { s = max(s, v); } else { s += v; }
        cnt += 1.0;
      }
    }
  }
  if (P[11] == 0u) { s = s / select(cnt, f32(P[3] * P[4]), P[12] != 0u); }
  Y[e] = s;
}`;

// bilinear resize with half_pixel coordinates of [n / (OH OW), H, W]: P = [n, H, W, OH, OW, f sy, f sx]
const RESIZE_LINEAR = HEAD(1) + `${MAIN}
  if (e >= P[0]) { return; }
  let H = P[1]; let W = P[2]; let OH = P[3]; let OW = P[4];
  let q = e / (OH * OW); let oy = (e / OW) % OH; let ox = e % OW;
  let py = clamp((f32(oy) + 0.5) / bitcast<f32>(P[5]) - 0.5, 0.0, f32(H - 1u));
  let px = clamp((f32(ox) + 0.5) / bitcast<f32>(P[6]) - 0.5, 0.0, f32(W - 1u));
  let y0 = u32(py); let x0 = u32(px);
  let y1 = min(y0 + 1u, H - 1u); let x1 = min(x0 + 1u, W - 1u);
  let v = py - f32(y0); let u = px - f32(x0);
  let b = q * H * W;
  let top = X0[b + y0 * W + x0] * (1.0 - u) + X0[b + y0 * W + x1] * u;
  let bot = X0[b + y1 * W + x0] * (1.0 - u) + X0[b + y1 * W + x1] * u;
  Y[e] = top * (1.0 - v) + bot * v;
}`;

const UNARY = {
  Sigmoid: "1.0 / (1.0 + exp(-a))",
  HardSwish: "a * clamp(a * (1.0 / 6.0) + 0.5, 0.0, 1.0)",
  Relu: "max(a, 0.0)",
  Erf: "erf_(a)",
  Sqrt: "sqrt(a)",
  Abs: "abs(a)",
  Neg: "-a",
  Ceil: "ceil(a)",
  Exp: "exp(a)",
  Sin: "sc_(a, false)",
  Cos: "sc_(a, true)",
  Softplus: "select(log(1.0 + exp(a)), a, a > 20.0)",
  Clip: "clamp(a, f0, f1)",
  Not: "select(1.0, 0.0, a != 0.0)",
  CastBool: "select(0.0, 1.0, a != 0.0)",
  Identity: "a",
};
const BINARY = {
  Add: "a + b", Sub: "a - b", Mul: "a * b", Div: "a / b",
  Pow: "select(pow(a, b), a * a, b == 2.0)",
  Min: "min(a, b)", Max: "max(a, b)",
  Less: "select(0.0, 1.0, a < b)", Greater: "select(0.0, 1.0, a > b)", Equal: "select(0.0, 1.0, a == b)",
  And: "select(0.0, 1.0, a != 0.0 && b != 0.0)", Or: "select(0.0, 1.0, a != 0.0 || b != 0.0)",
  Xor: "select(0.0, 1.0, (a != 0.0) != (b != 0.0))",
};
const BOOL_OUT = new Set(["Less", "Greater", "Equal", "And", "Or", "Xor", "Not", "CastBool"]);

// ------------------------------------------------------------------ runtime

// The pool of freed intermediate buffers holds at most this many bytes. A buffer is reused only for a tensor of
// the same size (to 256 bytes), and a model fed inputs of varying shape (page crops, line batches) meets new
// sizes on every run, so an unbounded pool grew with every input: Indra Tiny's live GPU memory reached 1.1 GB
// after six pages of a scan, and an iPhone tab died after eight (2026-12-17). When release() takes the pool past
// the limit, the pass is submitted and the pool emptied; a run ends by trimming it back to the limit. Replaying
// 12 pages of that scan through this code, a run peaked at 62-198 MB live and left at most 31 MB pooled, where
// the unbounded pool held 1.04 GB after five pages.
export const POOL_LIMIT = 32 * 1024 * 1024;

export class Gpu {
  constructor(device, { poolLimit = POOL_LIMIT } = {}) {
    this.device = device;
    this.pipes = new Map();
    this.pool = new Map(); // byte size -> [GPUBuffer], least recently used size first
    this.poolBytes = 0;    // bytes held in this.pool
    this.poolLimit = poolLimit;
    this.enc = null;
    this.pass = null;
    this.dispatches = 0;
  }
  pipeline(code) {
    let p = this.pipes.get(code);
    if (!p) {
      const m = this.device.createShaderModule({ code });
      p = this.device.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: "main" } });
      this.pipes.set(code, p);
    }
    return p;
  }
  buffer(bytes) {
    bytes = Math.max(16, Math.ceil(bytes / 256) * 256);
    const list = this.pool.get(bytes);
    if (list && list.length) {
      // move the size to the recently used end, so trim() evicts sizes that stopped coming up first
      this.pool.delete(bytes);
      this.pool.set(bytes, list);
      this.poolBytes -= bytes;
      return list.pop();
    }
    return this.device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  }
  release(buf) {
    const list = this.pool.get(buf.size) ?? [];
    this.pool.delete(buf.size);   // re-inserted at the recently used end
    this.pool.set(buf.size, list);
    list.push(buf);
    this.poolBytes += buf.size;
    // a released buffer's last reader is already recorded, so submitting before destroying it is safe
    if (this.poolBytes > this.poolLimit) this.trim(0);
  }
  // Destroy pooled buffers, least recently used sizes first, until the pool holds at most `limit` bytes.
  // Recorded commands may still read a pooled buffer until they are submitted, so the open pass is
  // submitted first; a buffer destroyed after its last submit is freed once the queue is done with it.
  trim(limit = this.poolLimit) {
    if (this.poolBytes <= limit) return;
    this.submit();
    for (const [bytes, list] of this.pool) {
      while (list.length && this.poolBytes > limit) { list.pop().destroy(); this.poolBytes -= bytes; }
      if (!list.length) this.pool.delete(bytes);
      if (this.poolBytes <= limit) break;
    }
  }
  upload(f32data) {
    // a fresh buffer: writeBuffer runs before commands still being recorded, so a pooled buffer that
    // those commands use could be overwritten under them
    const b = this.device.createBuffer({ size: Math.max(16, Math.ceil(f32data.byteLength / 16) * 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(b, 0, f32data.buffer, f32data.byteOffset, f32data.byteLength);
    return b;
  }
  params(words) {
    // u32 words; floats are passed as {f: value}
    const a = new Uint32Array(Math.max(words.length, 4));
    const fv = new Float32Array(a.buffer);
    words.forEach((w, i) => { if (typeof w === "object") fv[i] = w.f; else a[i] = w >>> 0; });
    const b = this.device.createBuffer({ size: a.byteLength, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true });
    new Uint32Array(b.getMappedRange()).set(a);
    b.unmap();
    (this.temp ??= []).push(b);
    return b;
  }
  dispatch(code, words, out, ins, groups) {
    const pipe = this.pipeline(code);
    const entries = [{ binding: 0, resource: { buffer: this.params(words) } }, { binding: 1, resource: { buffer: out } }];
    ins.forEach((b, i) => entries.push({ binding: i + 2, resource: { buffer: b } }));
    const bg = this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries });
    if (!this.enc) { this.enc = this.device.createCommandEncoder(); this.pass = this.enc.beginComputePass(); }
    this.pass.setPipeline(pipe);
    this.pass.setBindGroup(0, bg);
    this.pass.dispatchWorkgroups(...groups);
    this.dispatches++;
  }
  // 1-D grid of n threads in workgroups of 64
  grid(n) {
    const g = Math.max(1, Math.ceil(n / WG));
    return g <= 65535 ? [g, 1, 1] : [65535, Math.ceil(g / 65535), 1];
  }
  rows(n) { return n <= 65535 ? [n, 1, 1] : [65535, Math.ceil(n / 65535), 1]; }
  submit() {
    if (!this.enc) return;
    this.pass.end();
    this.device.queue.submit([this.enc.finish()]);
    this.enc = this.pass = null;
    for (const b of this.temp ?? []) b.destroy();
    this.temp = [];
  }
  async read(buf, n) {
    this.submit();
    if (!n) return new Float32Array(0);
    const st = this.device.createBuffer({ size: n * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, st, 0, n * 4);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    return out;
  }
}

// GPU tensor: {gpu: true, dtype: "f32" | "bool", dims, buf, owner} (owner: the record that holds
// the buffer's reference count, shared by views such as Reshape). owner.holds counts the claims that outlive
// an op: one per held tensor not yet freed, and one per use as a feed while a run is in progress. A buffer
// with a claim on it is neither released nor written in place.
const isG = (t) => t && t.gpu;

function pad6(a, fill = 0) { const o = a.slice(); while (o.length < MAXR) o.push(fill); return o; }

export class GpuGraph {
  constructor(device, graph, { log = null, uploadFeeds = true } = {}) {
    this.g = graph;
    this.uploadFeeds = uploadFeeds;
    this.gpu = device instanceof Gpu ? device : new Gpu(device);
    this.wcache = new Map(); // constant name -> gpu tensor
    this.pending = [];       // uploads destroyed once the run that reads them is submitted
    this.log = log;
    // the constants a GPU op may read are uploaded on first use
    this.constNames = new Set(graph.consts.keys());
  }

  mk(dtype, dims) {
    const buf = this.gpu.buffer(size(dims) * 4 || 4);
    const owner = { buf, refs: 0 };
    return { gpu: true, dtype, dims, buf, owner };
  }
  view(t, dims, dtype = t.dtype) { return { gpu: true, dtype, dims, buf: t.buf, owner: t.owner }; }

  // a CPU tensor on the GPU (as f32)
  up(t, name = null) {
    if (isG(t)) return t;
    if (name && this.wcache.has(name)) return this.wcache.get(name);
    const data = t.data instanceof Float32Array ? t.data : Float32Array.from(t.data);
    const buf = this.gpu.upload(data.length ? data : new Float32Array(1));
    const g = { gpu: true, dtype: t.dtype === "bool" ? "bool" : "f32", dims: t.dims, buf, owner: { buf, refs: Infinity } };
    if (name) this.wcache.set(name, g);
    else {
      // An unnamed upload (a feed, or a CPU-computed input such as an attention mask) is destroyed when the run
      // ends. Ops upload CPU inputs without registering them as values, so nothing would ever drop them: Indra
      // Tiny's per-batch masks left about 20 MB a page to the garbage collector (2026-12-17).
      g.owner.refs = 0; g.owner.temp = true;
      this.pending.push(buf);
    }
    return g;
  }
  async down(t) {
    if (!isG(t)) return t;
    const d = await this.gpu.read(t.buf, size(t.dims));
    if (t.dtype === "bool") return { dtype: "bool", dims: t.dims, data: Uint8Array.from(d, (v) => (v ? 1 : 0)) };
    return { dtype: "f32", dims: t.dims, data: d };
  }

  // ---------------------------------------------------------------- kernels as ops
  ewOp(expr, xs, out, fs = [0, 0]) {
    const st = xs.map((x) => pad6(bstrides(x.dims, out.dims)));
    while (st.length < 3) st.push(pad6([]));
    const n = size(out.dims);
    const words = [n, out.dims.length, ...pad6(out.dims, 1), ...st[0], ...st[1], ...st[2], { f: fs[0] }, { f: fs[1] }];
    this.gpu.dispatch(ew(expr, xs.length), words, out.buf, xs.map((x) => x.buf), this.gpu.grid(n));
    return out;
  }
  // y = expr(x), into x's own buffer when the caller has established that nothing else reads it
  unaryOp(expr, x, dtype, inPlace, fs = [0, 0]) {
    if (!inPlace) return this.ewOp(expr, [x], this.mk(dtype, x.dims), fs);
    const n = size(x.dims);
    this.gpu.dispatch(ewInPlace(expr), [n, { f: fs[0] }, { f: fs[1] }], x.buf, [], this.gpu.grid(n));
    this.inPlaceOps++;
    return this.view(x, x.dims, dtype);
  }
  // y += b, for a bias on a product this op has just made: nothing else can be reading y
  addTo(y, b) {
    const n = size(y.dims);
    this.gpu.dispatch(ADD_TO, [n, y.dims.length, ...pad6(y.dims, 1), ...pad6(bstrides(b.dims, y.dims))], y.buf, [b.buf], this.gpu.grid(n));
    return y;
  }
  copy(x, dims, sst, soff, dst, dstSt, doff) {
    const n = size(dims);
    if (!n) return;
    const words = [n, dims.length, ...pad6(dims, 1), ...pad6(sst), soff, ...pad6(dstSt), doff];
    this.gpu.dispatch(COPY, words, dst.buf, [x.buf], this.gpu.grid(n));
  }
  rowOp(x, D, inner, mode, out, extra = [], eps = 0) {
    if (!size(out.dims)) return out; // D may be 0
    const rows = size(x.dims) / D;
    if (D <= SHORT_ROW && (mode === 0 || mode === 1 || mode === 5)) {
      this.gpu.dispatch(SROW, [rows, D, inner, mode], out.buf, [x.buf], this.gpu.grid(rows));
      return out;
    }
    const ins = [x.buf, ...(extra.length ? extra.map((t) => t.buf) : [x.buf, x.buf])];
    this.gpu.dispatch(ROW, [rows, D, inner, mode, { f: eps }], out.buf, ins, this.gpu.rows(rows));
    return out;
  }

  // a GPU implementation of node n, or null when the op runs on the CPU. inPlace: n is the only reader left of
  // its first input's buffer, so an elementwise op may overwrite it
  gpuOp(n, ins, inPlace = false) {
    const op = n.op, A = n.attrs;
    const f = ins[0];
    if (op === "Identity" && isG(f)) return [f];
    if (op in UNARY && op !== "Clip" && op !== "Identity" && isG(f)) {
      return [this.unaryOp(UNARY[op], f, BOOL_OUT.has(op) ? "bool" : "f32", inPlace)];
    }
    if (op === "Clip" && isG(f)) {
      const lo = ins[1] ? ins[1].data[0] : A.min ?? -3.4e38, hi = ins[2] ? ins[2].data[0] : A.max ?? 3.4e38;
      return [this.unaryOp(UNARY.Clip, f, "f32", inPlace, [lo, hi])];
    }
    if (op === "Cast" && isG(f)) {
      if (A.to === 9) return [this.unaryOp(UNARY.CastBool, f, "bool", inPlace)];
      if (A.to === 1) return [this.view(f, f.dims, "f32")];
      return null; // to int: CPU
    }
    if (op in BINARY && (isG(ins[0]) || isG(ins[1]))) {
      if (ins.some((t) => !isG(t) && t.dtype === "i64")) return null;
      const xs = ins.map((t, k) => this.up(t, n.inputs[k] && this.constNames.has(n.inputs[k]) ? n.inputs[k] : null));
      return [this.ewOp(BINARY[op], xs, this.mk(BOOL_OUT.has(op) ? "bool" : "f32", broadcastDims(xs[0].dims, xs[1].dims)))];
    }
    if (op === "Where" && ins.some(isG)) {
      if (ins.slice(1).some((t) => !isG(t) && t.dtype === "i64")) return null;
      const xs = ins.map((t, k) => this.up(t, n.inputs[k] && this.constNames.has(n.inputs[k]) ? n.inputs[k] : null));
      return [this.ewOp("select(c, b, a != 0.0)", xs, this.mk("f32", broadcastDims(...xs.map((x) => x.dims))))];
    }
    if (["Reshape", "Flatten", "Unsqueeze", "Squeeze"].includes(op) && isG(f)) {
      const meta = OPS[op](n, [{ dtype: f.dtype, dims: f.dims, data: null }, ...ins.slice(1)])[0];
      return [this.view(f, meta.dims)];
    }
    if (op === "Transpose" && isG(f)) {
      const r = f.dims.length, perm = A.perm ?? f.dims.map((_, i) => r - 1 - i);
      const od = perm.map((p) => f.dims[p]), xs = stridesOf(f.dims);
      const out = this.mk(f.dtype, od);
      this.copy(f, od, perm.map((p) => xs[p]), 0, out, stridesOf(od), 0);
      return [out];
    }
    if (op === "Slice" && isG(f)) {
      const p = sliceParams(f, ints(ins[1]), ints(ins[2]), ins[3] ? ints(ins[3]) : null, ins[4] ? ints(ins[4]) : null);
      if (p.st.some((s) => s < 0)) return null;
      const out = this.mk(f.dtype, p.od);
      this.copy(f, p.od, p.st, p.base, out, stridesOf(p.od), 0);
      return [out];
    }
    if (op === "Split" && isG(f)) {
      const meta = OPS.Split(n, [{ dtype: f.dtype, dims: f.dims, data: new Float32Array(size(f.dims)) }, ins[1]]);
      const a = axisOf(A.axis ?? 0, f.dims.length);
      let s = 0;
      return meta.map((m) => {
        const len = m.dims[a];
        const p = sliceParams(f, [s], [s + len], [a], null);
        s += len;
        const out = this.mk(f.dtype, p.od);
        this.copy(f, p.od, p.st, p.base, out, stridesOf(p.od), 0);
        return out;
      });
    }
    if (op === "Concat" && ins.some(isG)) {
      if (ins.some((t) => t && !isG(t) && t.dtype === "i64")) return null;
      const some = ins.filter((t) => t && size(t.dims) > 0);
      // zero-length inputs add nothing, but when all are, the output still has their shape
      const xs = (some.length ? some : ins.filter((t) => t)).map((t) => this.up(t));
      const r = xs[0].dims.length, a = axisOf(A.axis, r);
      const od = xs[0].dims.slice();
      od[a] = xs.reduce((s, x) => s + x.dims[a], 0);
      const out = this.mk(xs[0].dtype, od), ost = stridesOf(od);
      let off = 0;
      for (const x of xs) { this.copy(x, x.dims, stridesOf(x.dims), 0, out, ost, off * ost[a]); off += x.dims[a]; }
      return [out];
    }
    if (op === "Expand" && isG(f)) {
      const od = broadcastDims(f.dims, ints(ins[1]));
      const out = this.mk(f.dtype, od);
      this.copy(f, od, bstrides(f.dims, od), 0, out, stridesOf(od), 0);
      return [out];
    }
    if (op === "Gather" && (isG(f) || (this.constNames.has(n.inputs[0]) && f.dtype !== "i64" && size(f.dims) > 4096))) {
      const x = this.up(f, n.inputs[0]);
      const r = x.dims.length, a = axisOf(A.axis ?? 0, r);
      const idx = this.up({ dtype: "f32", dims: ins[1].dims, data: Float32Array.from(ins[1].data) });
      const od = [...x.dims.slice(0, a), ...ins[1].dims, ...x.dims.slice(a + 1)];
      const out = this.mk(x.dtype, od);
      const inner = size(x.dims.slice(a + 1)), nIdx = size(ins[1].dims);
      this.gpu.dispatch(GATHER, [size(od), x.dims[a], inner, nIdx], out.buf, [x.buf, idx.buf], this.gpu.grid(size(od)));
      this.drop(idx);
      return [out];
    }
    if (op === "DepthToSpace" && isG(f)) {
      const [N, C, H, W] = f.dims, bs = A.blocksize, c = C / (bs * bs);
      const v6 = A.mode === "CRD" ? [N, c, bs, bs, H, W] : [N, bs, bs, c, H, W];
      const perm = A.mode === "CRD" ? [0, 1, 4, 2, 5, 3] : [0, 3, 4, 1, 5, 2];
      const xs = stridesOf(v6), od = perm.map((p) => v6[p]);
      const out = this.mk(f.dtype, [N, c, H * bs, W * bs]);
      this.copy(f, od, perm.map((p) => xs[p]), 0, out, stridesOf(od), 0);
      return [out];
    }
    if (op === "Resize" && isG(f)) {
      const { mode, od, sc: scales } = resizePlan(n, f.dims, ins[2], ins[3]);
      if (mode === "linear") {
        const out = this.mk("f32", od), tot = size(od);
        this.gpu.dispatch(RESIZE_LINEAR, [tot, f.dims[2], f.dims[3], od[2], od[3], { f: scales[2] }, { f: scales[3] }], out.buf, [f.buf], this.gpu.grid(tot));
        return [out];
      }
      const out = this.mk(f.dtype, od);
      this.gpu.dispatch(RESIZE, [size(od), od.length, ...pad6(od, 1), ...pad6(stridesOf(f.dims)), ...pad6(f.dims, 1), 0, 0, 0, 0, 0, 0, ...pad6(scales.map((v) => ({ f: v })), { f: 1 })],
        out.buf, [f.buf], this.gpu.grid(size(od)));
      return [out];
    }
    if (op === "Conv") {
      if (convUnsupported(A, f.dims.length)) return null; // the CPU op raises the error
      const x = this.up(f), w = this.up(ins[1], n.inputs[1]), b = ins[2] ? this.up(ins[2], n.inputs[2]) : null;
      const nd = x.dims.length - 2;
      const [N, C] = x.dims, H = nd === 2 ? x.dims[2] : 1, W = x.dims[nd + 1];
      const O = w.dims[0], cg = w.dims[1], kh = nd === 2 ? w.dims[2] : 1, kw = w.dims[nd + 1];
      const g = A.group ?? 1, st = A.strides ?? new Array(nd).fill(1), dl = A.dilations ?? new Array(nd).fill(1);
      const pads = A.pads ?? new Array(2 * nd).fill(0);
      const [sh, sw] = nd === 2 ? st : [1, st[0]], [dh, dw] = nd === 2 ? dl : [1, dl[0]];
      const [pt, pl, pb, pr] = nd === 2 ? pads : [0, pads[0], 0, pads[1]];
      const OH = Math.floor((H + pt + pb - dh * (kh - 1) - 1) / sh) + 1, OW = Math.floor((W + pl + pr - dw * (kw - 1) - 1) / sw) + 1;
      const od = nd === 2 ? [N, O, OH, OW] : [N, O, OW];
      if (kh === 1 && kw === 1 && sh === 1 && sw === 1 && g === 1 && pt + pl + pb + pr === 0) {
        // pointwise: W [O, C] x X [N, C, H*W] on the tiled matmul kernel
        const y = this.matmul(this.view(w, [O, C]), this.view(x, [N, C, H * W]));
        if (!isG(f)) this.drop(x);
        if (b) this.addTo(this.view(y, [N, O, H * W]), this.view(b, [O, 1]));
        return [this.view(y, od)];
      }
      const out = this.mk("f32", od);
      const tot = size(od);
      this.gpu.dispatch(CONV, [tot, C, H, W, O, cg, kh, kw, sh, sw, pt, pl, dh, dw, OH, OW, O / g, b ? 1 : 0], out.buf, [x.buf, w.buf, (b ?? w).buf], this.gpu.grid(tot));
      if (!isG(f)) this.drop(x);
      return [out];
    }
    if (op === "MatMul" || op === "Gemm") {
      if (!isG(ins[0]) && !isG(ins[1])) return null;
      let a = this.up(ins[0], this.constNames.has(n.inputs[0]) ? n.inputs[0] : null);
      let b = this.up(ins[1], this.constNames.has(n.inputs[1]) ? n.inputs[1] : null);
      if (op === "Gemm") {
        if (A.transA || (A.alpha ?? 1) !== 1 || (A.beta ?? 1) !== 1) return null;
        if (A.transB) b = this.gemmB(b, n.inputs[1]);
      }
      const y = this.matmul(a, b);
      if (op === "Gemm" && ins[2]) {
        this.addTo(y, this.up(ins[2], n.inputs[2]));
      }
      return [y];
    }
    if ((op === "ReduceMean" || op === "ReduceSum" || op === "ReduceMax") && isG(f)) {
      const axesT = ins[1];
      let axes = axesT ? ints(axesT) : A.axes ? [...A.axes] : f.dims.map((_, i) => i);
      // no axes: all of them, or none with noop_with_empty_axes; both forms run on the CPU
      if (!axes.length || (A.noop_with_empty_axes && !(axesT && size(axesT.dims)) && !A.axes)) return null;
      axes = axes.map((a) => axisOf(a, f.dims.length)).sort((p, q) => p - q);
      const r = f.dims.length;
      const contiguous = axes.every((a, i) => i === 0 || a === axes[i - 1] + 1);
      if (!contiguous) return null;
      const a0 = axes[0], a1 = axes.at(-1);
      const D = size(f.dims.slice(a0, a1 + 1)), inner = size(f.dims.slice(a1 + 1));
      if (!D) return null; // reducing nothing gives the op's initial value: CPU
      const keep = A.keepdims ?? 1;
      const od = keep ? f.dims.map((d, i) => (axes.includes(i) ? 1 : d)) : f.dims.filter((_, i) => !axes.includes(i));
      return [this.rowOp(f, D, inner, op === "ReduceMean" ? 1 : op === "ReduceSum" ? 0 : 5, this.mk("f32", od))];
    }
    if (op === "GlobalAveragePool" && isG(f)) {
      const od = f.dims.map((d, i) => (i < 2 ? d : 1));
      return [this.rowOp(f, size(f.dims.slice(2)), 1, 1, this.mk("f32", od))];
    }
    if (op === "ArgMax" && isG(f) && !A.select_last_index) {
      const r = f.dims.length, a = axisOf(A.axis ?? 0, r);
      const D = f.dims[a], inner = size(f.dims.slice(a + 1));
      const od = (A.keepdims ?? 1) ? f.dims.map((v, i) => (i === a ? 1 : v)) : f.dims.filter((_, i) => i !== a);
      const out = this.rowOp(f, D, inner, 4, this.mk("f32", od));
      out.dtype = "i64f"; // integer values in f32, read back as i64
      return [out];
    }
    if (op === "Softmax" && isG(f)) {
      const { D, inner } = softmaxAxis(n, f.dims);
      return [this.rowOp(f, D, inner, 2, this.mk("f32", f.dims))];
    }
    if (op === "LayerNormalization" && isG(f)) {
      const a = axisOf(A.axis ?? -1, f.dims.length);
      const D = size(f.dims.slice(a));
      const g = this.up(ins[1], n.inputs[1]);
      const b = ins[2] ? this.up(ins[2], n.inputs[2]) : this.up({ dtype: "f32", dims: [D], data: new Float32Array(D) }, `__zeros${D}`);
      return [this.rowOp(f, D, 1, 3, this.mk("f32", f.dims), [g, b], A.epsilon ?? 1e-5)];
    }
    if (op === "BatchNormalization" && isG(f)) {
      const key = `__bn_${n.outputs[0]}`;
      if (!this.wcache.has(key)) {
        const [sc, b, mean, vr] = ins.slice(1);
        const C = sc.data.length, eps = A.epsilon ?? 1e-5;
        const k = new Float32Array(C), o = new Float32Array(C);
        for (let c = 0; c < C; c++) { k[c] = sc.data[c] / Math.sqrt(vr.data[c] + eps); o[c] = b.data[c] - mean.data[c] * k[c]; }
        const shape = [C, ...new Array(f.dims.length - 2).fill(1)];
        this.up({ dtype: "f32", dims: shape, data: k }, key);
        this.up({ dtype: "f32", dims: shape, data: o }, key + "o");
      }
      return [this.ewOp("a * b + c", [f, this.wcache.get(key), this.wcache.get(key + "o")], this.mk("f32", f.dims))];
    }
    if ((op === "MaxPool" || op === "AveragePool") && isG(f) && !convUnsupported(A, f.dims.length, true)) {
      const [N, C, H, W] = f.dims, [kh, kw] = A.kernel_shape, [sh, sw] = A.strides ?? [1, 1];
      const [pt, pl, pb, pr] = A.pads ?? [0, 0, 0, 0];
      const rnd = A.ceil_mode ? Math.ceil : Math.floor;
      const OH = rnd((H + pt + pb - kh) / sh) + 1, OW = rnd((W + pl + pr - kw) / sw) + 1;
      const out = this.mk("f32", [N, C, OH, OW]);
      const tot = N * C * OH * OW;
      this.gpu.dispatch(POOL, [tot, H, W, kh, kw, sh, sw, pt, pl, OH, OW, op === "MaxPool" ? 1 : 0, A.count_include_pad ? 1 : 0], out.buf, [f.buf], this.gpu.grid(tot));
      return [out];
    }
    return null;
  }

  gemmB(b, name) {
    const key = name ? `__T_${name}` : null;
    if (key && this.wcache.has(key)) return this.wcache.get(key);
    const [K0, N0] = b.dims;
    const out = this.mk("f32", [N0, K0]);
    this.copy(b, [N0, K0], [1, N0], 0, out, [K0, 1], 0);
    if (key) { out.owner.refs = Infinity; this.wcache.set(key, out); }
    return out;
  }

  matmul(a, b) {
    const A = a.dims.length === 1 ? [1, a.dims[0]] : a.dims, B = b.dims.length === 1 ? [b.dims[0], 1] : b.dims;
    const M = A.at(-2), K = A.at(-1), N = B.at(-1);
    const batch = broadcastDims(A.slice(0, -2), B.slice(0, -2));
    const nb = size(batch);
    if (batch.length > 4) throw new Error("MatMul batch rank > 4");
    const ast = bstrides(A.slice(0, -2), batch), bst = bstrides(B.slice(0, -2), batch);
    const pad4 = (v, f = 0) => { const o = v.slice(); while (o.length < 4) o.push(f); return o; };
    let dims = [...batch, M, N];
    if (a.dims.length === 1) dims.splice(-2, 1);
    if (b.dims.length === 1) dims.splice(-1, 1);
    const out = this.mk("f32", dims);
    const words = [M, K, N, nb, batch.length, ...pad4(batch, 1), ...pad4(ast), ...pad4(bst)];
    const [gx, gy, gz] = [Math.ceil(N / 16), Math.ceil(M / 16), nb], len = (g, i) => Math.min(g - i, MAX_GROUPS);
    for (let z = 0; z < gz; z += MAX_GROUPS)
      for (let y = 0; y < gy; y += MAX_GROUPS)
        for (let x = 0; x < gx; x += MAX_GROUPS)
          this.gpu.dispatch(MM, [...words, x, y, z], out.buf, [a.buf, b.buf], [len(gx, x), len(gy, y), len(gz, z)]);
    return out;
  }

  drop(t) {
    if (!isG(t) || t.owner.refs === Infinity) return;
    if (t.owner.dead || t.owner.holds > 0) return;
    t.owner.dead = true;
    // a computed buffer can be reused at once (dispatches in a pass run in order); an uploaded one is already
    // in this.pending, destroyed after the commands that read it are submitted
    if (!t.owner.temp) this.gpu.release(t.owner.buf);
  }

  // One claim on a tensor's buffer, and its end: the last one to go releases the buffer.
  #claim(t) { t.owner.holds = (t.owner.holds ?? 0) + 1; }
  #unclaim(t) { t.owner.holds--; this.drop(t); }

  // A value that outlives the run, as a GPU tensor of its own: free() it when done.
  #holdOut(t) {
    if (!isG(t)) {
      if (t.dtype === "i64") return t; // integers stay on the CPU, where the ops that read them run
      t = this.up(t);
    }
    const o = t.owner;
    if (o.temp) {
      // an upload would be destroyed when this run ends
      o.temp = false;
      this.pending = this.pending.filter((b) => b !== o.buf);
    }
    this.#claim(t);
    return this.view(t, t.dims);
  }

  // Give back a tensor that run() held. Safe while a run that was fed it is still in progress (the buffer goes
  // when that run ends), on a tensor already freed, and on a CPU tensor (nothing to do).
  free(t) {
    if (!isG(t) || t.freed) return;
    t.freed = true;
    this.#unclaim(t);
  }

  // feeds: {name: tensor}, a tensor being a CPU one or one an earlier run held (on this executor or another
  // sharing its Gpu), which the run reads and leaves alone. Returns {name: tensor} for `want`, read back to
  // the CPU, plus the values named in `hold`, left on the GPU; a name in both is held, not read back.
  async run(feeds, want = this.g.outputs, { hold = [] } = {}) {
    const g = this.g, gpu = this.gpu;
    const v = new Map(g.consts);
    const fed = Object.entries(feeds).filter(([, t]) => isG(t));
    for (const [k, t] of fed) if (t.freed || t.owner.dead) throw new Error(`feed ${k}: the tensor was freed`);
    for (const [, t] of fed) this.#claim(t);
    try {
      return await this.#run(g, gpu, v, feeds, [...want].filter((k) => !hold.includes(k)), [...new Set(hold)]);
    } catch (e) {
      // a failed run hands its live intermediates back to the pool, so the finally below frees them
      for (const t of v.values()) if (isG(t)) this.drop(t);
      throw e;
    } finally {
      for (const [, t] of fed) this.#unclaim(t);
      gpu.submit();
      for (const b of this.pending) b.destroy();
      this.pending = [];
      gpu.trim();
    }
  }

  async #run(g, gpu, v, feeds, want, hold) {
    // reference counts of GPU buffers: how many live values point at each owner
    const ownerUses = new Map();
    const keep = new Set([...want, ...hold]);
    for (const [k, t] of Object.entries(feeds)) {
      // a feed no node reads and no caller wants is not uploaded (nothing would release it)
      if (this.uploadFeeds && !isG(t) && (t.dtype === "f32" || t.dtype === "bool") && (g.lastUse.has(k) || keep.has(k))) {
        const u = this.up(t);
        ownerUses.set(u.owner, 1);
        v.set(k, u);
      } else v.set(k, t);
    }
    const release = (name) => {
      const t = v.get(name);
      if (!isG(t) || t.owner.refs === Infinity) return;
      const c = (ownerUses.get(t.owner) ?? 1) - 1;
      ownerUses.set(t.owner, c);
      if (c <= 0) this.drop(t);
    };
    // whether node i is the last to read its first input's buffer: no later reader of the value, no other live
    // value on the buffer (a Reshape of it), and not a weight, a feed, a held tensor or a wanted output
    const lastReader = (n, i) => {
      const x = n.inputs[0], t = v.get(x);
      if (!isG(t) || g.lastUse.get(x) !== i || keep.has(x)) return false;
      const o = t.owner;
      return o.refs !== Infinity && !o.temp && !(o.holds > 0) && ownerUses.get(o) === 1;
    };
    this.inPlaceOps = 0;
    let cpuOps = 0, reads = 0;
    for (let i = 0; i < g.nodes.length; i++) {
      const n = g.nodes[i];
      let ins = n.inputs.map((x) => (x ? v.get(x) : null));
      const tp = this.profile ? performance.now() : 0;
      let outs = this.gpuOp(n, ins, lastReader(n, i));
      if (!outs) {
        // the CPU op: bring GPU inputs back (Shape reads only the dims)
        if (n.op === "Shape") outs = OPS.Shape(n, [{ dims: ins[0].dims }]);
        else {
          if (ins.some(isG)) { ins = await Promise.all(ins.map((t) => (isG(t) ? this.down(t) : t))); reads++; }
          outs = OPS[n.op](n, ins);
          cpuOps++;
        }
      }
      if (this.profile) {
        gpu.submit();
        await gpu.device.queue.onSubmittedWorkDone();
        const k = n.op === "Conv" ? `Conv k${n.attrs.kernel_shape} g${n.attrs.group ?? 1} ${ins[0].dims}` : n.op === "MatMul" ? `MatMul ${ins[0].dims}x${ins[1].dims}` : n.op.startsWith("Reduce") ? `${n.op} ${ins[0].dims} ax${n.attrs.axes ?? (ins[1] ? Array.from(ins[1].data) : "")} ${outs ? "gpu" : "cpu"}` : n.op;
        this.profile[k] = (this.profile[k] ?? 0) + performance.now() - tp;
      }
      n.outputs.forEach((o, k) => {
        const t = outs[k];
        v.set(o, t);
        if (isG(t) && t.owner.refs !== Infinity) ownerUses.set(t.owner, (ownerUses.get(t.owner) ?? 0) + 1);
      });
      // free the values whose last reader this was
      for (const x of new Set(n.inputs)) if (x && g.lastUse.get(x) === i && !keep.has(x)) release(x);
      for (const o of n.outputs) if (!g.lastUse.has(o) && !keep.has(o)) release(o);
    }
    for (const k of hold) if (!v.get(k)) throw new Error(`hold: the graph has no value ${k}`);
    const res = {};
    for (const k of want) {
      const t = v.get(k);
      if (isG(t)) {
        const d = await this.down(t);
        res[k] = t.dtype === "i64f" ? { dtype: "i64", dims: t.dims, data: Float64Array.from(d.data) } : d;
        release(k);
      } else res[k] = t;
    }
    for (const k of hold) res[k] = this.#holdOut(v.get(k));
    this.stats = { cpuOps, reads, dispatches: gpu.dispatches, inPlace: this.inPlaceOps };
    return res;
  }
}
