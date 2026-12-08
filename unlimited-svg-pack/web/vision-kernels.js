// WGSL kernels and host-side tables for the Unlimited-SVG vision encoder (web/vision.js), with the small
// recorder both the engine and the parity cases (test/vision_ops.mjs) dispatch them through.
//
// Activations are f32 rows [tokens, width]. Weights stay in the pack's format on the GPU: "q4" (4-bit codes,
// low nibble = even column, value = code - 8, one fp16 scale per G values of a row), "i8" (int8 codes, one f32
// scale per row) or "bf16". Every kernel takes one uniform P { a, b, c: vec4<u32>, f: vec4<f32> } at binding 0.
// The tiled matmul and the flash attention follow paddleocr-vl-pack/web/paddle.js; the attention here also takes
// SAM's decomposed relative-position bias from a per-query table, and a second kernel does SAM's 14 x 14 windows.

import { GELU } from "../../_lib/wgsl/kernels.js";
import { compile, split } from "../../_lib/wgsl/runtime.js";

export const HD = 64;        // head dim of both towers (SAM 768 / 12, CLIP 1024 / 16)
export const WIN = 14;       // SAM window side
const E4 = HD / 4;

export const HEAD = /* wgsl */ `
struct P { a: vec4<u32>, b: vec4<u32>, c: vec4<u32>, f: vec4<f32> }
@group(0) @binding(0) var<uniform> p: P;
`;
// Flat element index of an elementwise kernel with workgroups of wg threads, dispatched on grid(count, wg).
const FLAT = (wg) => `gid.x + gid.y * ${65535 * wg}u`;
export const grid = (threads, wg = 256) => split(Math.ceil(threads / wg));

const WFN = /* wgsl */ `
fn i8x4(w: u32) -> vec4<f32> {
  let i = bitcast<i32>(w);
  return vec4<f32>(vec4<i32>((i << 24u) >> 24u, (i << 16u) >> 24u, (i << 8u) >> 24u, i >> 24u));
}
fn bf2(w: u32) -> vec2<f32> { return vec2<f32>(bitcast<f32>(w << 16u), bitcast<f32>(w & 0xffff0000u)); }
fn q4x4(w: u32, k: u32) -> vec4<f32> {
  let x = w >> (((k % 8u) / 4u) * 16u);
  return vec4<f32>(f32(x & 15u), f32((x >> 4u) & 15u), f32((x >> 8u) & 15u), f32((x >> 12u) & 15u)) - 8.0;
}
`;
// Four consecutive weights W[n, k .. k+3] (k a multiple of 4) of a matrix with rows of K; q4 group size in p.c.x.
const LOAD4 = {
  i8: (n, k) => `i8x4(W[(${n}) * (K / 4u) + (${k}) / 4u])`,
  bf16: (n, k) => `vec4<f32>(bf2(W[(${n}) * (K / 2u) + (${k}) / 2u]), bf2(W[(${n}) * (K / 2u) + (${k}) / 2u + 1u]))`,
  q4: (n, k) => `(q4x4(W[(${n}) * (K / 8u) + (${k}) / 8u], ${k}) * sc16((${n}) * (K / p.c.x) + (${k}) / p.c.x))`,
};
const ACT = { none: "", gelu: "y = gelu(y);", qgelu: "y = y / (1.0 + exp(-1.702 * y));" };

// Y[yrow + r, n] (+)= act(sum_k X[xrow + r, k] W[n0 + n, k] (* rowscale) (+ B[n0 + n])) for r < T, n < N.
// One 64 x 64 output tile per workgroup of 16 x 16 threads, 4 x 4 outputs each; K in steps of 16 through workgroup
// memory, so every thread decodes 4 weights and loads 4 activations per 64 multiply-adds it does.
// N % 64 = 0, K % 16 = 0 (q4: K % G = 0, G % 8 = 0). Bindings: W, S (q4: fp16 scales, i8: f32 row scales), B
// (if bias), X, Y.   a = (T, K, N, n0)  b = (xrow, yrow)  c.x = q4 group
export function mmWGSL(fmt, bias, act, acc) {
  if (!LOAD4[fmt] || !(act in ACT)) throw new Error(`mm: format ${fmt}, activation ${act}`);
  let b = 1;
  const decl = [`@group(0) @binding(${b++}) var<storage, read> W: array<u32>;`];
  if (fmt === "q4") decl.push(`@group(0) @binding(${b++}) var<storage, read> S: array<u32>;
fn sc16(i: u32) -> f32 { return unpack2x16float(S[i / 2u])[i % 2u]; }`);
  if (fmt === "i8") decl.push(`@group(0) @binding(${b++}) var<storage, read> S: array<f32>;`);
  if (bias) decl.push(`@group(0) @binding(${b++}) var<storage, read> B: array<f32>;`);
  decl.push(`@group(0) @binding(${b++}) var<storage, read> X: array<vec4<f32>>;`);
  decl.push(`@group(0) @binding(${b++}) var<storage, read_write> Y: array<f32>;`);
  return HEAD + WFN + (act === "gelu" ? GELU : "") + decl.join("\n") + /* wgsl */ `
var<workgroup> As: array<f32, 1024>;
var<workgroup> Bs: array<f32, 1024>;
@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let T = p.a.x; let K = p.a.y; let N = p.a.z;
  let n0 = wg.x * 64u; let r0 = wg.y * 64u;
  let tx = lid.x; let ty = lid.y;
  let lr = li / 4u; let lq = li % 4u;
  let xr = (min(r0 + lr, T - 1u) + p.b.x) * (K / 4u);
  let wn = p.a.w + n0 + lr;
  var c0 = vec4<f32>(0.0); var c1 = vec4<f32>(0.0); var c2 = vec4<f32>(0.0); var c3 = vec4<f32>(0.0);
  for (var k0 = 0u; k0 < K; k0 += 16u) {
    let xv = X[xr + k0 / 4u + lq];
    let base = lq * 256u + lr;
    As[base] = xv.x; As[base + 64u] = xv.y; As[base + 128u] = xv.z; As[base + 192u] = xv.w;
    let wv = ${LOAD4[fmt]("wn", "k0 + lq * 4u")};
    Bs[base] = wv.x; Bs[base + 64u] = wv.y; Bs[base + 128u] = wv.z; Bs[base + 192u] = wv.w;
    workgroupBarrier();
    for (var kk = 0u; kk < 16u; kk++) {
      let o = kk * 64u;
      let b = vec4<f32>(Bs[o + tx], Bs[o + tx + 16u], Bs[o + tx + 32u], Bs[o + tx + 48u]);
      c0 += As[o + ty] * b; c1 += As[o + ty + 16u] * b; c2 += As[o + ty + 32u] * b; c3 += As[o + ty + 48u] * b;
    }
    workgroupBarrier();
  }
  var cs = array<vec4<f32>, 4>(c0, c1, c2, c3);
  for (var i = 0u; i < 4u; i++) {
    let r = r0 + ty + 16u * i;
    if (r >= T) { continue; }
    let yo = (p.b.y + r) * N;
    for (var j = 0u; j < 4u; j++) {
      let n = n0 + tx + 16u * j;
      var y = cs[i][j];
      ${fmt === "i8" ? "y = y * S[p.a.w + n];" : ""}
      ${bias ? "y = y + B[p.a.w + n];" : ""}
      ${ACT[act]}
      ${acc ? "Y[yo + n] = Y[yo + n] + y;" : "Y[yo + n] = y;"}
    }
  }
}`;
}

// LayerNorm over rows of D with weight and bias, one workgroup of 64 per row (LayerNorm2d is the same thing on
// channels-last rows).   a = (D, rows, xrow, yrow)  f.x = eps
export const NORM = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> G: array<f32>;
@group(0) @binding(2) var<storage, read> Bb: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 64>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let D = p.a.x;
  let row = wg.x + wg.y * 65535u;
  if (row >= p.a.y) { return; }
  let xo = (p.a.z + row) * D; let yo = (p.a.w + row) * D;
  var s = 0.0;
  for (var k = li; k < D; k += 64u) { s += X[xo + k]; }
  red[li] = s;
  workgroupBarrier();
  for (var st = 32u; st > 0u; st >>= 1u) { if (li < st) { red[li] += red[li + st]; } workgroupBarrier(); }
  let mean = red[0] / f32(D);
  workgroupBarrier();
  var v = 0.0;
  for (var k = li; k < D; k += 64u) { let e = X[xo + k] - mean; v += e * e; }
  red[li] = v;
  workgroupBarrier();
  for (var st = 32u; st > 0u; st >>= 1u) { if (li < st) { red[li] += red[li + st]; } workgroupBarrier(); }
  let r = inverseSqrt(red[0] / f32(D) + p.f.x);
  for (var k = li; k < D; k += 64u) { Y[yo + k] = (X[xo + k] - mean) * r * G[k] + Bb[k]; }
}`;

// Planar pixels [C, S, S] -> patch rows [g * g, C * ps * ps] in conv-weight order (c, ky, kx).
// a = (S, ps, C, g)
export const PATCHIFY = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> PX: array<f32>;
@group(0) @binding(2) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let S = p.a.x; let ps = p.a.y; let g = p.a.w;
  let K = p.a.z * ps * ps;
  let i = ${FLAT(256)};
  if (i >= g * g * K) { return; }
  let t = i / K; let k = i % K;
  let c = k / (ps * ps); let ky = (k / ps) % ps; let kx = k % ps;
  Y[i] = PX[(c * S + (t / g) * ps + ky) * S + (t % g) * ps + kx];
}`;

// Y[yrow + t, e] += sum_{a, b} wy[a] wx[b] PT[prow + (y0 + a) * src + x0 + b, e]: a learned src x src position
// table resampled to dst x dst with separable taps (resizeTaps). TP holds, per output index, [first source index,
// tap count, M weights as f32 bits].   a = (dst, E, src, M)  b = (prow, yrow)
export const RESAMPLE = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> PT: array<f32>;
@group(0) @binding(2) var<storage, read> TP: array<u32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let dst = p.a.x; let E = p.a.y; let src = p.a.z; let st = p.a.w + 2u;
  let i = ${FLAT(256)};
  if (i >= dst * dst * E) { return; }
  let t = i / E; let e = i % E;
  let ty = (t / dst) * st; let tx = (t % dst) * st;
  let y0 = TP[ty]; let ny = TP[ty + 1u]; let x0 = TP[tx]; let nx = TP[tx + 1u];
  var s = 0.0;
  for (var a = 0u; a < ny; a++) {
    let rb = (p.b.x + (y0 + a) * src + x0) * E + e;
    var r = 0.0;
    for (var b = 0u; b < nx; b++) { r += bitcast<f32>(TP[tx + 2u + b]) * PT[rb + b * E]; }
    s += bitcast<f32>(TP[ty + 2u + a]) * r;
  }
  let o = (p.b.y + t) * E + e;
  Y[o] = Y[o] + s;
}`;

// Flash attention, head dim 64: one workgroup of 64 queries per (64-query block, head), keys in blocks of KB
// through workgroup memory with an online softmax, so no score matrix exists anywhere. With G > 0 the keys are a
// G x G grid and the score gets SAM's decomposed relative-position bias TB[i, kh] + TB[i, G + kw] from the
// per-query table relbias wrote for this head (TB holds one head: dispatch one head at a time, b.w = head).
// Strides and offsets are in vec4s.   a = (Tq, Tk, q stride, q offset)  b = (kv stride, k offset, v offset, head0)
// c.x = o stride  f.x = score scale
export function attnWGSL(G = 0, KB = 16) {
  const bias = G > 0;
  return HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> KBUF: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> VBUF: array<vec4<f32>>;
${bias ? "@group(0) @binding(4) var<storage, read> TB: array<f32>;" : ""}
@group(0) @binding(${bias ? 5 : 4}) var<storage, read_write> O: array<vec4<f32>>;
var<workgroup> Ks: array<vec4<f32>, ${KB * E4}>;
var<workgroup> Vs: array<vec4<f32>, ${KB * E4}>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let Tq = p.a.x; let Tk = p.a.y; let h = wg.y + p.b.w;
  let i = wg.x * 64u + li;
  let ic = min(i, Tq - 1u);
  let qb = ic * p.a.z + p.a.w + h * ${E4}u;
  let kb0 = p.b.y + h * ${E4}u; let vb0 = p.b.z + h * ${E4}u;
  var q: array<vec4<f32>, ${E4}>;
  var acc: array<vec4<f32>, ${E4}>;
  for (var e = 0u; e < ${E4}u; e++) { q[e] = Q[qb + e] * p.f.x; acc[e] = vec4<f32>(0.0); }
  ${bias ? `let tb = ic * ${2 * G}u;` : ""}
  var m = -1.0e30; var l = 0.0;
  for (var kb = 0u; kb < Tk; kb += ${KB}u) {
    for (var idx = li; idx < ${KB * E4}u; idx += 64u) {
      let key = kb + idx / ${E4}u;
      let e = idx % ${E4}u;
      if (key < Tk) { Ks[idx] = KBUF[key * p.b.x + kb0 + e]; Vs[idx] = VBUF[key * p.b.x + vb0 + e]; }
      else { Ks[idx] = vec4<f32>(0.0); Vs[idx] = vec4<f32>(0.0); }
    }
    workgroupBarrier();
    var s: array<f32, ${KB}>;
    var bm = -1.0e30;
    for (var j = 0u; j < ${KB}u; j++) {
      let key = kb + j;
      var sc = 0.0;
      for (var e = 0u; e < ${E4}u; e++) { sc += dot(q[e], Ks[j * ${E4}u + e]); }
      ${bias ? `let kc = min(key, Tk - 1u); sc += TB[tb + kc / ${G}u] + TB[tb + ${G}u + kc % ${G}u];` : ""}
      if (key >= Tk) { sc = -1.0e30; }
      s[j] = sc; bm = max(bm, sc);
    }
    let mn = max(m, bm);
    let corr = exp(m - mn);
    l *= corr;
    for (var e = 0u; e < ${E4}u; e++) { acc[e] *= corr; }
    for (var j = 0u; j < ${KB}u; j++) {
      let pj = select(0.0, exp(s[j] - mn), s[j] > -1.0e29);
      l += pj;
      for (var e = 0u; e < ${E4}u; e++) { acc[e] += pj * Vs[j * ${E4}u + e]; }
    }
    m = mn;
    workgroupBarrier();
  }
  if (i < Tq) {
    let ob = i * p.c.x + h * ${E4}u;
    let inv = 1.0 / l;
    for (var e = 0u; e < ${E4}u; e++) { O[ob + e] = acc[e] * inv; }
  }
}`;
}

// The bias table of one head for attnWGSL(G): TB[i, j] = q_i . Rh[qh - j + G - 1] for j < G and
// q_i . Rw[qw - (j - G) + G - 1] for j >= G, with the unscaled query, as SAM's add_decomposed_rel_pos does.
// R: [2 (2G - 1), 64] f32, the height table then the width table (relPosTable).
// a = (T, G, head, q stride in vec4)
export const RELBIAS = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> R: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> TB: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let T = p.a.x; let G = p.a.y;
  let idx = ${FLAT(256)};
  if (idx >= T * 2u * G) { return; }
  let i = idx / (2u * G); let j = idx % (2u * G);
  var row = i / G + G - 1u - j;
  if (j >= G) { row = (2u * G - 1u) + i % G + G - 1u - (j - G); }
  let qb = i * p.a.w + p.a.z * ${E4}u;
  var s = 0.0;
  for (var e = 0u; e < ${E4}u; e++) { s += dot(Q[qb + e], R[row * ${E4}u + e]); }
  TB[idx] = s;
}`;

// SAM's windowed attention, one workgroup of 196 queries per (14 x 14 window, head). The G x G grid is cut into
// ceil(G / 14)^2 windows; a window position beyond the grid is a padded token, which SAM pads after norm1, so
// its q, k and v are the qkv bias: row `pad` of the three buffers (the matmul of a zero row). Keys go through
// workgroup memory one window row (14 keys) at a time, where the height bias is one value per query.
// R: [2 * 27, 64] f32 (rel_pos_h rows then rel_pos_w rows). Q, K, V, O rows of `stride` vec4s.
// a = (G, windows per side, stride, pad row)  f.x = score scale
export const WATTN = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> KBUF: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> VBUF: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> R: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> O: array<vec4<f32>>;
const WS = ${WIN}u;
const NR = ${2 * WIN - 1}u;
var<workgroup> Ks: array<vec4<f32>, ${WIN * E4}>;
var<workgroup> Vs: array<vec4<f32>, ${WIN * E4}>;
@compute @workgroup_size(${WIN * WIN})
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let G = p.a.x; let st = p.a.z; let h = wg.y;
  let y0 = (wg.x / p.a.y) * WS; let x0 = (wg.x % p.a.y) * WS;
  let ly = li / WS; let lx = li % WS;
  let valid = y0 + ly < G && x0 + lx < G;
  let tq = select(p.a.w, (y0 + ly) * G + x0 + lx, valid);
  var q: array<vec4<f32>, ${E4}>;
  var acc: array<vec4<f32>, ${E4}>;
  for (var e = 0u; e < ${E4}u; e++) { q[e] = Q[tq * st + h * ${E4}u + e]; acc[e] = vec4<f32>(0.0); }
  var rh: array<f32, ${WIN}>;
  var rw: array<f32, ${WIN}>;
  for (var k = 0u; k < WS; k++) {
    let ih = (ly + WS - 1u - k) * ${E4}u; let iw = (NR + lx + WS - 1u - k) * ${E4}u;
    var sh = 0.0; var sw = 0.0;
    for (var e = 0u; e < ${E4}u; e++) { sh += dot(q[e], R[ih + e]); sw += dot(q[e], R[iw + e]); }
    rh[k] = sh; rw[k] = sw;
  }
  for (var e = 0u; e < ${E4}u; e++) { q[e] *= p.f.x; }
  var m = -1.0e30; var l = 0.0;
  for (var ky = 0u; ky < WS; ky++) {
    for (var idx = li; idx < ${WIN * E4}u; idx += ${WIN * WIN}u) {
      let kx = idx / ${E4}u;
      let tk = select(p.a.w, (y0 + ky) * G + x0 + kx, y0 + ky < G && x0 + kx < G);
      let o = tk * st + h * ${E4}u + idx % ${E4}u;
      Ks[idx] = KBUF[o]; Vs[idx] = VBUF[o];
    }
    workgroupBarrier();
    var s: array<f32, ${WIN}>;
    var bm = -1.0e30;
    for (var j = 0u; j < WS; j++) {
      var sc = rh[ky] + rw[j];
      for (var e = 0u; e < ${E4}u; e++) { sc += dot(q[e], Ks[j * ${E4}u + e]); }
      s[j] = sc; bm = max(bm, sc);
    }
    let mn = max(m, bm);
    let corr = exp(m - mn);
    l *= corr;
    for (var e = 0u; e < ${E4}u; e++) { acc[e] *= corr; }
    for (var j = 0u; j < WS; j++) {
      let pj = exp(s[j] - mn);
      l += pj;
      for (var e = 0u; e < ${E4}u; e++) { acc[e] += pj * Vs[j * ${E4}u + e]; }
    }
    m = mn;
    workgroupBarrier();
  }
  if (valid) {
    let inv = 1.0 / l;
    for (var e = 0u; e < ${E4}u; e++) { O[tq * st + h * ${E4}u + e] = acc[e] * inv; }
  }
}`;

// im2col for a 3 x 3 convolution with padding 1: X [wi * wi, C] (channels-last rows) -> Y [rows, 9 C] in
// conv-weight order (c, ky, kx), for output rows row0 .. row0 + rows - 1 of the wo x wo output grid.
// a = (wi, C, stride, wo)  b = (row0, rows)
export const UNFOLD3 = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> X: array<f32>;
@group(0) @binding(2) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let wi = p.a.x; let C = p.a.y; let K = 9u * C;
  let i = ${FLAT(256)};
  if (i >= p.b.y * K) { return; }
  let r = p.b.x + i / K; let k = i % K;
  let c = k / 9u; let ky = (k % 9u) / 3u; let kx = k % 3u;
  let iy = (r / p.a.w) * p.a.z + ky; let ix = (r % p.a.w) * p.a.z + kx;   // input coordinate + 1
  var v = 0.0;
  if (iy >= 1u && iy <= wi && ix >= 1u && ix <= wi) { v = X[((iy - 1u) * wi + ix - 1u) * C + c]; }
  Y[i] = v;
}`;

// CLIP's input rows: Y[0] = CLS + POS[0], Y[1 + t] = X[t].   a = (T, E)
export const CLSROWS = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> CLS: array<f32>;
@group(0) @binding(2) var<storage, read> POS: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let E = p.a.y;
  let i = ${FLAT(256)};
  if (i >= (p.a.x + 1u) * E) { return; }
  if (i < E) { Y[i] = CLS[i] + POS[i]; } else { Y[i] = X[i - E]; }
}`;

// Projector input: Y[t] = [A[arow + t] (Ea) | B[t] (Eb)].   a = (T, Ea, Eb, arow)
export const CAT2 = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> A: array<f32>;
@group(0) @binding(2) var<storage, read> B: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let Ea = p.a.y; let Eb = p.a.z; let E = Ea + Eb;
  let i = ${FLAT(256)};
  if (i >= p.a.x * E) { return; }
  let t = i / E; let e = i % E;
  if (e < Ea) { Y[i] = A[(p.a.w + t) * Ea + e]; } else { Y[i] = B[t * Eb + e - Ea]; }
}`;

// The decoder's image rows: each row of the q x q grid followed by NL, then SEP: [q (q + 1) + 1, D].
// a = (q, D)
export const IMGROWS = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> X: array<f32>;
@group(0) @binding(2) var<storage, read> NL: array<f32>;
@group(0) @binding(3) var<storage, read> SEP: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let q = p.a.x; let D = p.a.y;
  let i = ${FLAT(256)};
  let rows = q * (q + 1u) + 1u;
  if (i >= rows * D) { return; }
  let r = i / D; let d = i % D;
  let gy = r / (q + 1u); let gx = r % (q + 1u);
  if (r == rows - 1u) { Y[i] = SEP[d]; }
  else if (gx == q) { Y[i] = NL[d]; }
  else { Y[i] = X[(gy * q + gx) * D + d]; }
}`;

// ---- host-side tables ---------------------------------------------------------------------------------------

// Separable taps of F.interpolate(mode="bicubic", antialias=True, align_corners=False) from src to dst along one
// axis (PyTorch's upsample_bicubic2d_aa: Keys cubic with a = -0.5, support 2 * max(scale, 1), weights
// normalized per output). Returns { M, taps: Uint32Array [dst, 2 + M] } = [first index, count, weights as f32
// bits]. src == dst gives the identity, which is also what the model does (it skips the interpolation).
export function resizeTaps(src, dst) {
  const scale = src / dst, support = scale >= 1 ? 2 * scale : 2, inv = scale >= 1 ? 1 / scale : 1;
  const cubic = (x) => { x = Math.abs(x); return x < 1 ? (1.5 * x - 2.5) * x * x + 1 : x < 2 ? (((x - 5) * x + 8) * x - 4) * -0.5 : 0; };
  const rows = [];
  let M = 1;
  for (let i = 0; i < dst; i++) {
    const center = scale * (i + 0.5);
    const lo = Math.max(Math.trunc(center - support + 0.5), 0), n = Math.min(Math.trunc(center + support + 0.5), src) - lo;
    const w = Array.from({ length: n }, (_, j) => cubic((j + lo - center + 0.5) * inv));
    const tot = w.reduce((a, b) => a + b, 0);
    rows.push({ lo, w: w.map((x) => x / tot) });
    M = Math.max(M, n);
  }
  const taps = new Uint32Array(dst * (2 + M)), f = new Float32Array(taps.buffer);
  rows.forEach((r, i) => {
    const o = i * (2 + M);
    taps[o] = r.lo; taps[o + 1] = r.w.length;
    r.w.forEach((x, j) => { f[o + 2 + j] = x; });
  });
  return { M, taps };
}

// F.interpolate(mode="linear", align_corners=False) of the rows of a [L, C] table to n rows, as SAM's
// get_rel_pos resizes a relative-position table (float32 arithmetic as PyTorch's, source index clamped at 0).
export function resizeLinear(tab, L, C, n) {
  if (L === n) return Float32Array.from(tab.subarray(0, L * C));
  const out = new Float32Array(n * C), scale = Math.fround(L / n);
  for (let i = 0; i < n; i++) {
    const src = Math.max(0, Math.fround(Math.fround(scale * Math.fround(i + 0.5)) - 0.5));
    const i0 = Math.min(Math.floor(src), L - 1), i1 = Math.min(i0 + 1, L - 1);
    const l1 = Math.fround(Math.min(Math.max(src - i0, 0), 1)), l0 = Math.fround(1 - l1);
    for (let c = 0; c < C; c++) out[i * C + c] = Math.fround(l0 * tab[i0 * C + c]) + Math.fround(l1 * tab[i1 * C + c]);
  }
  return out;
}

// The R table of relbias / wattn for a side of g tokens: rel_pos_h then rel_pos_w, each [Lh | Lw, 64] resized to
// 2 g - 1 rows. Entry [qh - kh + g - 1] is the embedding of that offset.
export function relPosTable(relH, relW, g) {
  const n = 2 * g - 1, out = new Float32Array(2 * n * HD);
  out.set(resizeLinear(relH, relH.length / HD, HD, n), 0);
  out.set(resizeLinear(relW, relW.length / HD, HD, n), n * HD);
  return out;
}

// ---- recorder -----------------------------------------------------------------------------------------------

const U = () => GPUBufferUsage;

// Records dispatches as { kind, entries, grid } into lists, compiles the shaders they use (finish), and replays
// a list into a compute pass. One 64-byte uniform and one bind group per dispatch, made once.
export class Runner {
  constructor(device) {
    this.dev = device;
    this.shaders = {};
    this.pipes = {};
    this.owned = [];
    this.pending = [];
  }
  // A zeroed storage buffer of n f32.
  buf(n, label) {
    const size = Math.max(16, n * 4);
    if (size > this.dev.limits.maxStorageBufferBindingSize) throw new Error(`${label}: ${size} bytes is over this device's maxStorageBufferBindingSize (${this.dev.limits.maxStorageBufferBindingSize}); request a higher limit or a smaller image`);
    const b = this.dev.createBuffer({ label, size, usage: U().STORAGE | U().COPY_SRC | U().COPY_DST });
    this.owned.push(b);
    return b;
  }
  // A storage buffer holding a typed array (padded to 4 bytes).
  data(view, label) {
    const u8 = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    const b = this.dev.createBuffer({ label, size: Math.max(16, Math.ceil(u8.byteLength / 4) * 4), usage: U().STORAGE | U().COPY_SRC | U().COPY_DST, mappedAtCreation: true });
    new Uint8Array(b.getMappedRange()).set(u8);
    b.unmap();
    this.owned.push(b);
    return b;
  }
  // Append a dispatch to list. make() returns the WGSL of shader `kind` (called once per kind);
  // params = { a, b, c: u32[<=4], f: f32[<=4] }; bufs bind from 1 up; grid = workgroup counts.
  step(list, kind, make, params, bufs, grid) {
    this.shaders[kind] ??= make();
    const u = new ArrayBuffer(64), u32 = new Uint32Array(u), f32 = new Float32Array(u);
    u32.set(params.a || [], 0); u32.set(params.b || [], 4); u32.set(params.c || [], 8); f32.set(params.f || [], 12);
    const ub = this.dev.createBuffer({ size: 64, usage: U().UNIFORM, mappedAtCreation: true, label: kind });
    new Uint8Array(ub.getMappedRange()).set(new Uint8Array(u));
    ub.unmap();
    this.owned.push(ub);
    if (grid.some((g) => !(g >= 1 && g <= 65535))) throw new Error(`${kind}: dispatch grid ${grid}`);
    const st = { kind, grid, entries: [{ binding: 0, resource: { buffer: ub } }, ...bufs.map((b, i) => ({ binding: i + 1, resource: { buffer: b } }))] };
    list.push(st);
    this.pending.push(st);
    return st;
  }
  // Compile the shaders recorded since the last call and make the pending bind groups.
  async finish() {
    const fresh = Object.fromEntries(Object.entries(this.shaders).filter(([k]) => !this.pipes[k]));
    Object.assign(this.pipes, await compile(this.dev, fresh));
    for (const s of this.pending) {
      s.pipe = this.pipes[s.kind];
      s.group = this.dev.createBindGroup({ layout: s.pipe.getBindGroupLayout(0), entries: s.entries, label: s.kind });
      delete s.entries;
    }
    this.pending = [];
  }
  encode(list, enc) {
    const pass = enc.beginComputePass();
    for (const s of list) { pass.setPipeline(s.pipe); pass.setBindGroup(0, s.group); pass.dispatchWorkgroups(...s.grid); }
    pass.end();
  }
  submit(list) {
    const enc = this.dev.createCommandEncoder();
    this.encode(list, enc);
    this.dev.queue.submit([enc.finish()]);
  }
  // Read n f32 of a buffer, from float offset `at`.
  async read(buf, n, at = 0) {
    const rb = this.dev.createBuffer({ size: n * 4, usage: U().MAP_READ | U().COPY_DST });
    const enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(buf, at * 4, rb, 0, n * 4);
    this.dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(rb.getMappedRange().slice(0));
    rb.destroy();
    return out;
  }
  destroy() {
    for (const b of this.owned) b.destroy();
    this.owned = [];
  }
}

// Recording helpers shared by the engine and the parity cases. w = { fmt, N, K, G, W, S, B } with GPU buffers.
// opts: T rows, n0 / N a window of the matrix's rows, xrow / yrow, act "none" | "gelu" | "qgelu", acc.
export function mm(r, list, w, X, Y, { T, n0 = 0, N = w.N, xrow = 0, yrow = 0, act = "none", acc = false }) {
  if (N % 64 || w.K % 16 || (w.fmt === "q4" && (w.K % w.G || w.G % 8))) throw new Error(`mm: N ${N} must be a multiple of 64 and K ${w.K} of 16${w.fmt === "q4" ? " and of the group " + w.G : ""}`);
  const bias = !!w.B;
  const bufs = [w.W];
  if (w.fmt === "q4" || w.fmt === "i8") bufs.push(w.S);
  if (bias) bufs.push(w.B);
  r.step(list, `mm_${w.fmt}_${+bias}_${act}_${+acc}`, () => mmWGSL(w.fmt, bias, act, acc),
    { a: [T, w.K, N, n0], b: [xrow, yrow], c: [w.G || 0] }, [...bufs, X, Y], [N / 64, Math.ceil(T / 64)]);
}
export function norm(r, list, n, X, Y, { D, rows, eps, xrow = 0, yrow = 0 }) {
  r.step(list, "norm", () => NORM, { a: [D, rows, xrow, yrow], f: [eps] }, [n.G, n.B, X, Y], split(rows));
}
// Flash attention over Tk keys for Tq queries and `heads` heads starting at head0. Q, K, V are [rows, stride]
// f32 buffers (strides and column offsets in floats, multiples of 4). With G and TB, the relative-position bias
// of the one head the table holds (heads must be 1).
export function attention(r, list, Q, K, V, O, { Tq, Tk, heads, head0 = 0, qs, qo = 0, ks, ko = 0, vo = 0, os, G = 0, TB = null }) {
  if (G && heads !== 1) throw new Error("attention: the bias table holds one head");
  r.step(list, `attn_${G}`, () => attnWGSL(G), { a: [Tq, Tk, qs / 4, qo / 4], b: [ks / 4, ko / 4, vo / 4, head0], c: [os / 4], f: [HD ** -0.5] },
    G ? [Q, K, V, TB, O] : [Q, K, V, O], [Math.ceil(Tq / 64), heads]);
}
export function relbias(r, list, Q, R, TB, { T, G, head, qs }) {
  r.step(list, "relbias", () => RELBIAS, { a: [T, G, head, qs / 4] }, [Q, R, TB], grid(T * 2 * G));
}
// Windowed attention on a G x G grid; `pad` is the row of Q, K and V that holds the qkv bias.
export function windowAttention(r, list, Q, K, V, R, O, { G, heads, stride, pad }) {
  const nw = Math.ceil(G / WIN);
  r.step(list, "wattn", () => WATTN, { a: [G, nw, stride / 4, pad], f: [HD ** -0.5] }, [Q, K, V, R, O], [nw * nw, heads]);
}
