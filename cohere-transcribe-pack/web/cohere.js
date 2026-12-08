// Cohere Transcribe 2 Nano on hand-written WebGPU kernels, reading a cohere-transcribe-pack/1 pack
// (run/pack.py). Built on the shared kernel library in _lib/wgsl: its tiled int8 matmul, RMS norm,
// long-sequence attention and gated SiLU carry the 24 conformer blocks; the kernels below are the
// model's own (subsampler, per-head QK norm with RoPE, the conv module, a one-row decoder with a KV
// cache, greedy argmax and the CTC head's log-softmax).
//
//   const m = await Cohere.load(device, "packs/nano-r63/");
//   await m.encode(logMel(pcm));                         // mel.js: { data, frames }
//   const { ids } = await m.decode(m.prompt("en", "verbatim"));
//   const lp = await m.ctcLogProbs(classes);             // [frames * classes.length], for align.js
//
// Weights stay quantized on the GPU, in the pack's own layout. A matrix is either int8 codes [N, K]
// (4 per u32) with one scale per output row ("i8": the token table, which also serves as the output
// projection, and every matrix of an r<L> pack), or 4-bit codes (8 per u32, two's complement nibbles,
// low bits first) with one scale per group of G inputs of each row ("nib4": the matrices of a g<G>r7
// pack, half the bytes). Each has a tiled whole-sequence kernel (the library's matmul_i8, MM_G4 here)
// and a one-row kernel for the decoder (GEMV, GEMV_G4). Activations are f32.
// The encoder is recorded once as a list of dispatches whose grids follow the clip's frame count.
// The decoder keeps its position and current token in a GPU buffer and picks the next token with an
// argmax kernel, so several tokens run in one submit and only the token ids are read back.

import { SeqEngine, HEADER, NONE, split } from "../../_lib/wgsl/runtime.js";
import { KERNELS, matmul, norm, gated, attentionLong, ropeTable } from "../../_lib/wgsl/kernels.js";

const I8X4 = /* wgsl */ `
fn i8x4(w: u32) -> vec4<f32> {
  return vec4<f32>(f32(bitcast<i32>(w << 24u) >> 24u), f32(bitcast<i32>(w << 16u) >> 24u),
                   f32(bitcast<i32>(w << 8u) >> 24u), f32(bitcast<i32>(w) >> 24u));
}`;
const SILU = /* wgsl */ `
fn silu(x: f32) -> f32 { return x / (1.0 + exp(-x)); }
fn silu4(x: vec4<f32>) -> vec4<f32> { return x / (vec4<f32>(1.0) + exp(-x)); }`;

// ---- subsampler ----------------------------------------------------------------------------------
// The encoder's dyn uniform is n = (T frames, L mel frames, T2 * 32, T * 16): the last two are the
// row counts of the two pointwise convolutions.
//
// Conv2d(1 -> C, 3x3, stride 2) + SiLU + depthwise Conv2d(3x3, stride 2), fused: each output reads its
// 7 x 7 mel patch, so the [L / 2, 64, C] map between the two is never stored. One workgroup per output
// position (t2, f2), 4 channels per thread. Weights are f32 [tap][channel].
// p.a = (conv0 w, conv0 b, depthwise w, depthwise b), offsets in vec4s. Y: [T2 * 32, C].
const sub01WGSL = (C) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> M: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<vec4<f32>>;
${SILU}
@compute @workgroup_size(${C / 4})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) c4: u32) {
  let row = wid.x + wid.y * 65535u;
  if (row >= dn.n.z) { return; }
  let L = i32(dn.n.y);
  let T1 = (L - 1) / 2 + 1;
  let t2 = i32(row / 32u); let f2 = i32(row % 32u);
  var m: array<f32, 49>;
  for (var a = 0; a < 7; a++) {
    for (var b = 0; b < 7; b++) {
      let tm = 4 * t2 - 3 + a; let fm = 4 * f2 - 3 + b;
      var v = 0.0;
      if (tm >= 0 && tm < L && fm >= 0 && fm < 128) { v = M[u32(tm) * 128u + u32(fm)]; }
      m[a * 7 + b] = v;
    }
  }
  var acc = W[p.a.w + c4];
  for (var i = 0; i < 3; i++) {
    for (var j = 0; j < 3; j++) {
      let t1 = 2 * t2 - 1 + i; let f1 = 2 * f2 - 1 + j;
      if (t1 < 0 || t1 >= T1 || f1 < 0 || f1 >= 64) { continue; }
      var s = W[p.a.y + c4];
      for (var a = 0; a < 3; a++) {
        for (var b = 0; b < 3; b++) {
          s += W[p.a.x + u32(a * 3 + b) * ${C / 4}u + c4] * m[(2 * i + a) * 7 + 2 * j + b];
        }
      }
      acc += W[p.a.z + u32(i * 3 + j) * ${C / 4}u + c4] * silu4(s);
    }
  }
  Y[row * ${C / 4}u + c4] = acc;
}`;

// SiLU + depthwise Conv2d(3x3, stride 2): X [T2 * 32, C] -> Y [T * 16, C]. p.a = (w, b) in vec4s.
const dw2WGSL = (C) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> Y: array<vec4<f32>>;
${SILU}
@compute @workgroup_size(${C / 4})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) c4: u32) {
  let row = wid.x + wid.y * 65535u;
  if (row >= dn.n.w) { return; }
  let T2 = i32(dn.n.z / 32u);
  let t3 = i32(row / 16u); let f3 = i32(row % 16u);
  var acc = W[p.a.y + c4];
  for (var i = 0; i < 3; i++) {
    for (var j = 0; j < 3; j++) {
      let t2 = 2 * t3 - 1 + i; let f2 = 2 * f3 - 1 + j;
      if (t2 < 0 || t2 >= T2 || f2 < 0 || f2 >= 32) { continue; }
      acc += W[p.a.x + u32(i * 3 + j) * ${C / 4}u + c4] * silu4(X[u32(t2 * 32 + f2) * ${C / 4}u + c4]);
    }
  }
  Y[row * ${C / 4}u + c4] = acc;
}`;

// SiLU and the (frame, channel, frequency) layout the linear layer reads: Y[t, c * 16 + f] = silu(X[t * 16 + f, c]).
const subOutWGSL = (C) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
${SILU}
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let idx = (wid.x + wid.y * 65535u) * 256u + l;
  if (idx >= dn.n.x * ${C * 16}u + p.a.x) { return; }
  let t = idx / ${C * 16}u; let r = idx % ${C * 16}u;
  Y[idx] = silu(X[(t * 16u + r % 16u) * ${C}u + r / 16u]);
}`;

// ---- conformer block -----------------------------------------------------------------------------
// Per-head RMS norm of q and k, then RoPE, in place on the fused [T, (q k v)] rows. One workgroup of
// 2 * nh threads per frame. p.a = (q_norm w, k_norm w) word offsets, p.f.x = eps.
const qkRopeWGSL = (nh, hd, maxT) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> rope: array<f32>;
@group(0) @binding(4) var<storage, read_write> x: array<f32>;
const HD = ${hd}u; const HALF = ${hd / 2}u; const NH = ${nh}u;
@compute @workgroup_size(${2 * nh})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x + wid.y * 65535u;
  if (t >= dn.n.x) { return; }
  let part = l / NH; let h = l % NH;
  let base = t * (3u * NH * HD) + part * NH * HD + h * HD;
  let wo = select(p.a.x, p.a.y, part == 1u);
  var s = 0.0;
  for (var d = 0u; d < HD; d++) { let v = x[base + d]; s += v * v; }
  let inv = inverseSqrt(s / f32(HD) + p.f.x);
  let tb = t * HALF; let so = ${maxT}u * HALF;
  for (var d = 0u; d < HALF; d++) {
    let a = x[base + d] * inv * bitcast<f32>(W[wo + d]);
    let b = x[base + d + HALF] * inv * bitcast<f32>(W[wo + d + HALF]);
    let c = rope[tb + d]; let sn = rope[so + tb + d];
    x[base + d] = a * c - b * sn;
    x[base + d + HALF] = b * c + a * sn;
  }
}`;

// GLU over the channels: Y[t, c] = X[t, c] * sigmoid(X[t, D + c]).
const gluWGSL = (D) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let idx = (wid.x + wid.y * 65535u) * 256u + l;
  if (idx >= dn.n.x * ${D}u + p.a.x) { return; }
  let t = idx / ${D}u; let c = idx % ${D}u;
  Y[idx] = X[t * ${2 * D}u + c] / (1.0 + exp(-X[t * ${2 * D}u + ${D}u + c]));
}`;

// Depthwise Conv1d over time (kernel k, zero padded) with the BatchNorm folded in, then SiLU.
// Weights f32 [channel][tap]. p.a = (w, b) word offsets.
const dwConvWGSL = (D, k) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
${SILU}
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let idx = (wid.x + wid.y * 65535u) * 256u + l;
  let T = i32(dn.n.x);
  if (idx >= dn.n.x * ${D}u) { return; }
  let t = i32(idx / ${D}u); let c = idx % ${D}u;
  var s = bitcast<f32>(W[p.a.y + c]);
  for (var j = 0; j < ${k}; j++) {
    let tt = t + j - ${(k - 1) / 2};
    if (tt >= 0 && tt < T) { s += bitcast<f32>(W[p.a.x + c * ${k}u + u32(j)]) * X[u32(tt) * ${D}u + c]; }
  }
  Y[idx] = silu(s);
}`;

// Per-head RMS norm in place over rows of nh heads (cross-attention keys). p.a.x = weight word offset,
// p.a.y = row stride, p.f.x = eps. One thread per (row, head).
const headNormWGSL = (nh, hd) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read_write> x: array<f32>;
@compute @workgroup_size(${nh})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) h: u32) {
  let t = wid.x + wid.y * 65535u;
  if (t >= dn.n.x) { return; }
  let base = t * p.a.y + h * ${hd}u;
  var s = 0.0;
  for (var d = 0u; d < ${hd}u; d++) { let v = x[base + d]; s += v * v; }
  let inv = inverseSqrt(s / ${hd}.0 + p.f.x);
  for (var d = 0u; d < ${hd}u; d++) { x[base + d] = x[base + d] * inv * bitcast<f32>(W[p.a.x + d]); }
}`;

// ---- CTC head ------------------------------------------------------------------------------------
// Y[t] = log sum exp of the first p.a.x values of row t (stride p.a.y). One workgroup of 256 per frame.
const LSE = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x + wid.y * 65535u;
  if (t >= dn.n.x) { return; }
  let n = p.a.x; let base = t * p.a.y;
  var mx = -3.0e38;
  for (var j = l; j < n; j += 256u) { mx = max(mx, X[base + j]); }
  red[l] = mx;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (l < k) { red[l] = max(red[l], red[l + k]); } workgroupBarrier(); }
  let M = red[0];
  workgroupBarrier();
  var s = 0.0;
  for (var j = l; j < n; j += 256u) { s += exp(X[base + j] - M); }
  red[l] = s;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  if (l == 0u) { Y[t] = M + log(red[0]); }
}`;
// Y[t, c] = X[t, cls[c]] - lse[t] for the dn.n.y classes in cls: the log-probabilities forced alignment reads.
const CTC_GATHER = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read> lse: array<f32>;
@group(0) @binding(4) var<storage, read> cls: array<u32>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let idx = (wid.x + wid.y * 65535u) * 256u + l;
  let C = dn.n.y;
  if (idx >= dn.n.x * C) { return; }
  let t = idx / C;
  Y[idx] = X[t * p.a.y + cls[idx % C]] - lse[t];
}`;

// ---- decoder (one token per pass; st = (position, token, prompt length, 0)) -----------------------
// Y = scale[token] * codes[token]: the token's row of the int8 table. p.a = (scales word offset, D / 4).
const EMBED = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> Wt: array<u32>;
@group(0) @binding(4) var<storage, read> st: array<u32>;
@group(0) @binding(5) var<storage, read_write> Y: array<vec4<f32>>;
${I8X4}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  if (g.x >= p.a.y * dn.n.x) { return; }
  let tok = st[1];
  Y[g.x] = i8x4(Wt[tok * p.a.y + g.x]) * bitcast<f32>(W[p.a.x + tok]);
}`;

// One-row int8 matmul: Y[n] (+)= alpha * scale[n] * sum_k W[n, k] X[k] (+ bias). One thread per output.
// p.a = (codes word offset, scales word offset, bias word offset or NONE, N), p.b = (K / 4, accumulate), p.f.x = alpha.
const GEMV = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> Wt: array<u32>;
@group(0) @binding(4) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
${I8X4}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let n = g.x;
  if (n >= p.a.w * dn.n.x) { return; }
  let K4 = p.b.x; let wo = p.a.x + n * K4;
  var acc = vec4<f32>(0.0);
  for (var b = 0u; b < K4; b++) { acc += i8x4(Wt[wo + b]) * X[b]; }
  var y = (acc.x + acc.y + acc.z + acc.w) * bitcast<f32>(W[p.a.y + n]) * p.f.x;
  if (p.a.z != ${NONE}u) { y += bitcast<f32>(W[p.a.z + n]); }
  if (p.b.y != 0u) { Y[n] += y; } else { Y[n] = y; }
}`;

// ---- 4-bit grouped matrices ("nib4") ---------------------------------------------------------------
// Eight codes of one word as two vec4: sign-extend each nibble by shifting it to the top of an i32.
const NIB = /* wgsl */ `
fn nibLo(w: u32) -> vec4<f32> { return vec4<f32>(bitcast<vec4<i32>>(vec4<u32>(w) << vec4<u32>(28u, 24u, 20u, 16u)) >> vec4<u32>(28u)); }
fn nibHi(w: u32) -> vec4<f32> { return vec4<f32>(bitcast<vec4<i32>>(vec4<u32>(w) << vec4<u32>(12u, 8u, 4u, 0u)) >> vec4<u32>(28u)); }`;

// The library's tiled matmul (workgroup: 32 outputs x 8 k-splits, 8 rows; each thread decodes its
// weights once and applies them to all 8 rows) for nib4 codes in Wt: Y[r, n] (+)= alpha * sum over
// groups of scale[n, g] * sum_k code[n, k] X[r, k] (+ bias). Blocks of 32 codes (4 words); a block lies
// inside one group (G a multiple of 32), whose scale multiplies the block's partial sums.
// p.a = (codes word offset in Wt, scales word offset in W, groups per row, N),
// p.b = (K, rows selector, bias word offset or NONE, bit 1: accumulate), p.f.x = alpha.
const mmG4WGSL = (G) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> Wt: array<u32>;
@group(0) @binding(4) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 2048>;
${NIB}
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let N = p.a.w; let K = p.b.x; let K4 = K / 4u;
  let rows = dn.n[p.b.y];
  let nl = l % 32u; let ks = l / 32u;
  let n = wid.x * 32u + nl;
  let r0 = wid.y * 8u;
  let bps = K / 256u;
  let wo = p.a.x + n * (K / 8u); let so = p.a.y + n * p.a.z;
  var rr: array<u32, 8>;
  for (var t = 0u; t < 8u; t++) { rr[t] = min(r0 + t, rows - 1u) * K4; }
  var acc = array<f32, 8>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  for (var b = ks * bps; b < (ks + 1u) * bps; b++) {
    var part = array<f32, 8>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for (var w = 0u; w < 4u; w++) {
      let word = Wt[wo + b * 4u + w];
      let lo = nibLo(word); let hi = nibHi(word);
      let k4 = b * 8u + w * 2u;
      for (var t = 0u; t < 8u; t++) { part[t] += dot(lo, X[rr[t] + k4]) + dot(hi, X[rr[t] + k4 + 1u]); }
    }
    let sc = bitcast<f32>(W[so + b / ${G / 32}u]);
    for (var t = 0u; t < 8u; t++) { acc[t] += sc * part[t]; }
  }
  for (var t = 0u; t < 8u; t++) { red[(ks * 8u + t) * 32u + nl] = acc[t]; }
  workgroupBarrier();
  let t = l / 32u;
  let r = r0 + t;
  if (r >= rows) { return; }
  var s = 0.0;
  for (var j = 0u; j < 8u; j++) { s += red[(j * 8u + t) * 32u + nl]; }
  s = s * p.f.x;
  if (p.b.z != ${NONE}u) { s += bitcast<f32>(W[p.b.z + n]); }
  if ((p.b.w & 2u) != 0u) { Y[r * N + n] += s; } else { Y[r * N + n] = s; }
}`;

// One-row nib4 matmul, one thread per output walking its row a group at a time.
// p.a = (codes word offset, scales word offset, bias word offset or NONE, N),
// p.b = (K / 8, accumulate, groups per row, G / 8).
const GEMV_G4 = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> Wt: array<u32>;
@group(0) @binding(4) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
${NIB}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let n = g.x;
  if (n >= p.a.w * dn.n.x) { return; }
  let K8 = p.b.x; let wo = p.a.x + n * K8; let so = p.a.y + n * p.b.z;
  var y = 0.0;
  for (var gi = 0u; gi < p.b.z; gi++) {
    var acc = vec4<f32>(0.0);
    let end = min((gi + 1u) * p.b.w, K8);
    for (var b = gi * p.b.w; b < end; b++) {
      let word = Wt[wo + b];
      acc += nibLo(word) * X[2u * b] + nibHi(word) * X[2u * b + 1u];
    }
    y += (acc.x + acc.y + acc.z + acc.w) * bitcast<f32>(W[so + gi]);
  }
  if (p.a.z != ${NONE}u) { y += bitcast<f32>(W[p.a.z + n]); }
  if (p.b.y != 0u) { Y[n] += y; } else { Y[n] = y; }
}`;

// Self-attention inputs for the token at st.position, from X = [q (nh heads) | k (nkv) | v (nkv)]:
// q and k get the per-head RMS norm and RoPE; q goes to Q, k and v to the cache row of this position.
// p.a = (q_norm w, k_norm w) word offsets, p.f.x = eps.
const decPrepWGSL = (nh, nkv, hd, maxP) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> rope: array<f32>;
@group(0) @binding(4) var<storage, read> st: array<u32>;
@group(0) @binding(5) var<storage, read> X: array<f32>;
@group(0) @binding(6) var<storage, read_write> Q: array<f32>;
@group(0) @binding(7) var<storage, read_write> KC: array<f32>;
@group(0) @binding(8) var<storage, read_write> VC: array<f32>;
const HD = ${hd}u; const HALF = ${hd / 2}u; const NH = ${nh}u; const NKV = ${nkv}u;
@compute @workgroup_size(${nh + 2 * nkv})
fn main(@builtin(local_invocation_index) l: u32) {
  let pos = st[0] * dn.n.x;
  let row = pos * NKV * HD;
  if (l >= NH + NKV) {
    let h = l - NH - NKV;
    for (var d = 0u; d < HD; d++) { VC[row + h * HD + d] = X[(NH + NKV + h) * HD + d]; }
    return;
  }
  let isK = l >= NH;
  let h = select(l, l - NH, isK);
  let src = l * HD;
  let wo = select(p.a.x, p.a.y, isK);
  var s = 0.0;
  for (var d = 0u; d < HD; d++) { let v = X[src + d]; s += v * v; }
  let inv = inverseSqrt(s / f32(HD) + p.f.x);
  let tb = pos * HALF; let so = ${maxP}u * HALF;
  for (var d = 0u; d < HALF; d++) {
    let a = X[src + d] * inv * bitcast<f32>(W[wo + d]);
    let b = X[src + d + HALF] * inv * bitcast<f32>(W[wo + d + HALF]);
    let c = rope[tb + d]; let sn = rope[so + tb + d];
    let ra = a * c - b * sn; let rb = b * c + a * sn;
    if (isK) { KC[row + h * HD + d] = ra; KC[row + h * HD + d + HALF] = rb; }
    else { Q[h * HD + d] = ra; Q[h * HD + d + HALF] = rb; }
  }
}`;

// Attention for one query row. One workgroup of 128 per head: each thread scores every 128th key,
// then accumulates one output dimension over all keys (head dim 128).
// Keys: the first st.position + 1 rows of a cache (self) or dn.n.y encoder frames (cross, which also
// applies the per-head RMS norm to q first). Up to 1024 keys.
// p.a = (key row stride, key offset, value offset, q heads per kv head), p.b = (q_norm w word offset), p.f = (scale, eps).
const attn1WGSL = (hd, cross) => HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> st: array<u32>;
@group(0) @binding(4) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> KK: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read> V: array<f32>;
@group(0) @binding(7) var<storage, read_write> O: array<f32>;
var<workgroup> qs: array<vec4<f32>, ${hd / 4}>;
var<workgroup> pr: array<f32, 1024>;
var<workgroup> red: array<f32, 128>;
const HD = ${hd}u; const HD4 = ${hd / 4}u;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) i: u32) {
  let h = wid.x; let kvh = h / p.a.w;
  ${cross ? "let n = min(dn.n.y + st[3], 1024u);" : "let n = min(st[0] * dn.n.x + 1u, 1024u);"}
  if (i < HD4) { qs[i] = Q[h * HD4 + i]; }
  workgroupBarrier();
  ${cross ? `
  var sq = 0.0;
  if (i < HD4) { sq = dot(qs[i], qs[i]); }
  red[i] = sq;
  workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (i < s) { red[i] += red[i + s]; } workgroupBarrier(); }
  let qinv = inverseSqrt(red[0] / f32(HD) + p.f.y);
  workgroupBarrier();
  if (i < HD4) {
    let o = p.b.x + 4u * i;
    qs[i] = qs[i] * qinv * vec4<f32>(bitcast<f32>(W[o]), bitcast<f32>(W[o + 1u]), bitcast<f32>(W[o + 2u]), bitcast<f32>(W[o + 3u]));
  }
  workgroupBarrier();` : "let unused = W[0];"}
  var mx = -3.0e38;
  for (var j = i; j < n; j += 128u) {
    let kb = (j * p.a.x + p.a.y + kvh * HD) / 4u;
    var d = 0.0;
    for (var c = 0u; c < HD4; c++) { d += dot(qs[c], KK[kb + c]); }
    let s = d * p.f.x;
    pr[j] = s;
    mx = max(mx, s);
  }
  red[i] = mx;
  workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (i < s) { red[i] = max(red[i], red[i + s]); } workgroupBarrier(); }
  let M = red[0];
  workgroupBarrier();
  var sum = 0.0;
  for (var j = i; j < n; j += 128u) { let e = exp(pr[j] - M); pr[j] = e; sum += e; }
  red[i] = sum;
  workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) { if (i < s) { red[i] += red[i + s]; } workgroupBarrier(); }
  let inv = 1.0 / red[0];
  var a = 0.0;
  for (var j = 0u; j < n; j++) { a += pr[j] * V[j * p.a.x + p.a.z + kvh * HD + i]; }
  O[h * HD + i] = a * inv;
}`;

// Greedy step: the argmax of the logits (first index on ties) becomes the next token, unless the next
// position is still inside the forced prompt; position advances and the token is appended to hist.
// p.a.x = vocabulary size.
const ARGMAX = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read> prm: array<u32>;
@group(0) @binding(4) var<storage, read_write> st: array<u32>;
@group(0) @binding(5) var<storage, read_write> hist: array<u32>;
var<workgroup> rv: array<f32, 256>;
var<workgroup> ri: array<u32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) l: u32) {
  let n = p.a.x * dn.n.x;
  var bv = -3.0e38; var bi = 0u;
  for (var j = l; j < n; j += 256u) { let v = X[j]; if (v > bv) { bv = v; bi = j; } }
  rv[l] = bv; ri[l] = bi;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) {
    if (l < k) {
      let v2 = rv[l + k]; let i2 = ri[l + k];
      if (v2 > rv[l] || (v2 == rv[l] && i2 < ri[l])) { rv[l] = v2; ri[l] = i2; }
    }
    workgroupBarrier();
  }
  if (l == 0u) {
    let np = st[0] + 1u;
    var tok = ri[0];
    if (np < st[2]) { tok = prm[np]; }
    st[0] = np; st[1] = tok; hist[np] = tok;
  }
}`;
// The same step inside the prompt, where no logits are needed.
const ADVANCE = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> prm: array<u32>;
@group(0) @binding(3) var<storage, read_write> st: array<u32>;
@group(0) @binding(4) var<storage, read_write> hist: array<u32>;
@compute @workgroup_size(1)
fn main() {
  let np = st[0] + dn.n.x + p.a.x;
  let tok = prm[np];
  st[0] = np; st[1] = tok; hist[np] = tok;
}`;

const SHADERS = { lse: LSE, ctc_gather: CTC_GATHER, embed: EMBED, gemv: GEMV, gemv_g4: GEMV_G4, argmax: ARGMAX, advance: ADVANCE };
const U = GPUBufferUsage;

function halfToFloat(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    out[i] = e === 0 ? s * f * 5.960464477539063e-8 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

// One GPU buffer pair under construction: f32 parameters (norm weights, scales, biases, small
// convolutions) and matrix codes (int8 or 4-bit, as the pack stores them). Offsets are in 32-bit words.
class Group {
  constructor() { this.f = []; this.fn = 0; this.c = []; this.cn = 0; }
  addF(arr) {
    const at = this.fn;
    this.f.push([at, arr]);
    this.fn += Math.ceil(arr.length / 4) * 4;
    return at;
  }
  addC(u8) {
    if (u8.length % 4) throw new Error("matrix codes must fill whole words");
    const at = this.cn;
    this.c.push([at, u8]);
    this.cn += u8.length / 4;
    return at;
  }
  finish(e, label) {
    const f = new Float32Array(Math.max(4, this.fn));
    for (const [at, a] of this.f) f.set(a, at);
    const out = { P: e.upload(f, label + ".p") };
    e.weightBytes.f32 += f.byteLength;
    if (this.cn) {
      const c = new Uint8Array(this.cn * 4);
      for (const [at, a] of this.c) c.set(a, at * 4);
      out.Wt = e.upload(c, label + ".q");
      e.weightBytes.codes += c.byteLength;
    }
    return out;
  }
}

// fetch() and read the body, retrying network failures (Safari reports them as "Load failed") with a
// short backoff; the error names the file, so a failure on a phone says which download broke.
export async function fetchBytes(url, tries = 4) {
  const name = url.slice(url.lastIndexOf("/") + 1);
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw Object.assign(new Error(name + ": HTTP " + res.status), { status: res.status });
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      if (i >= tries || (e.status && e.status < 500)) throw new Error(`${name}: ${e.message} (attempt ${i})`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
}

async function fetchWeights(base, manifest, onProgress) {
  const inflate = async (part) => new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  if (manifest.shards) {   // hosted packs: gzip shards, fetched in order
    const total = manifest.shards.reduce((n, s) => n + s.bytes, 0);
    const all = new Uint8Array(total);
    let at = 0;
    for (const s of manifest.shards) {
      let part = await fetchBytes(base + s.file);
      // a host that did not send Content-Encoding: gzip leaves the shard compressed
      if (part.length !== s.bytes && part[0] === 0x1f && part[1] === 0x8b) part = await inflate(part);
      if (part.length !== s.bytes) throw new Error(`${s.file}: ${part.length} bytes, expected ${s.bytes}`);
      all.set(part, at);
      at += part.length;
      if (onProgress) onProgress(at, total);
    }
    return all.buffer;
  }
  const res = await fetch(base + (manifest.weights_file || "weights.bin"));
  if (!res.ok) throw new Error("weights: HTTP " + res.status);
  const total = manifest.weights_bytes || +res.headers.get("content-length") || 0;
  if (!onProgress || !res.body || !total) return res.arrayBuffer();
  const all = new Uint8Array(total);
  let at = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    all.set(value, at);
    at += value.length;
    onProgress(at, total);
  }
  return all.buffer;
}

export class Cohere extends SeqEngine {
  // `base`: the pack directory URL (manifest.json, weights.bin or shards). opts.onProgress(loaded, total),
  // opts.maxSeconds (longest clip one encode() takes, default the pack's 35 s), opts.timestamps (false
  // leaves the CTC head out).
  static async load(device, base, opts = {}) {
    const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes(base + "manifest.json")));
    if (manifest.format !== "cohere-transcribe-pack/1") throw new Error("not a cohere-transcribe-pack/1 manifest");
    return Cohere.fromBytes(device, manifest, await fetchWeights(base, manifest, opts.onProgress), opts);
  }

  // manifest: the parsed manifest.json; bytes: weights.bin as an ArrayBuffer.
  static fromBytes(device, manifest, bytes, opts = {}) {
    return Cohere.create(device, manifest, bytes, opts);
  }

  constructor(device, manifest, opts) {
    super(device, manifest, { maxSeqs: 1, maxSeq: 1024, ...opts });
    this.opts = opts;
    this.dims = manifest.dims;
    this.gen = manifest.generation;
    this.dim = manifest.dims.vocab;                 // sizes SeqEngine's readback buffer: one row of logits
    const ft = manifest.features;
    this.maxMel = Math.floor(((opts.maxSeconds ?? ft.max_audio_clip_s) * ft.sampling_rate) / ft.hop_length);
    this.maxT = Math.ceil(this.maxMel / 8);
    if (this.maxT > 1024) throw new Error("clips over 1024 encoder frames (81 s) are not supported");
    this.burst = 16;                                // most decoder tokens one submit may carry
    this.cap = this.gen.max_length + this.burst;    // decoder positions with room for a burst past the end
    this.T = 0;
    this.ph = {};
    // GPU bytes the weights take: quantized matrix codes, and everything stored as f32 (scales, biases,
    // norms, convolutions). gpuBytes (set by _build) adds the activation buffers, caches and tables.
    this.weightBytes = { codes: 0, f32: 0 };
  }

  async _build(bytes) {
    const dev = this.device, m = this.m, d = this.dims, w = m.weights;
    const D = d.enc_d, H = d.enc_heads, hd = D / H, F = d.enc_ff, C = d.sub_channels, KS = d.enc_kernel;
    const DD = d.dec_d, DH = d.dec_heads, DKV = d.dec_kv_heads, dhd = d.dec_head_dim, DF = d.dec_ff, V = d.vocab;
    const maxT = this.maxT, T2max = Math.ceil(this.maxMel / 4);
    if (DH * dhd !== DD || dhd !== 128) throw new Error("decoder head dim must be 128 and fill the hidden size");
    this.shaders = { ...KERNELS, ...SHADERS };
    const use = (name, make) => { this.shaders[name] ??= make(); return name; };

    const f32of = (r) => {
      const raw = bytes.slice(r.offset, r.offset + r.length);
      if (r.dtype === "float16") return halfToFloat(new Uint16Array(raw.buffer));
      if (r.dtype === "float32") return new Float32Array(raw.buffer);
      throw new Error("unexpected dtype " + r.dtype);
    };
    // Several matrices with the same K as one [sum N, K] matmul (gate | up, q | k | v). biasScale folds a
    // residual factor into the bias, since the kernel applies alpha before adding it.
    const mat = (g, recs, biasScale = 1) => {
      let N = 0;
      const K = recs[0].K, scales = [], biases = [], codes = [];
      const fmt = recs[0].fmt ?? "i8", G = recs[0].group ?? 0;   // packs from before "fmt" are all int8
      if (fmt === "nib4" && (G % 32 || K % 256)) throw new Error(`4-bit matrices need groups of a multiple of 32 and K a multiple of 256 (G ${G}, K ${K})`);
      for (const r of recs) {
        if (!r.q || (fmt !== "i8" && fmt !== "nib4") || (fmt === "i8" && r.group))
          throw new Error(`this engine reads int8 matrices with one scale per row and 4-bit matrices with group scales (scheme ${m.scheme})`);
        if ((r.fmt ?? "i8") !== fmt || (r.group ?? 0) !== G) throw new Error("fused matrices need one format");
        if (r.K !== K) throw new Error("fused matrices need one K");
        const rows = r.rows ?? r.N;
        codes.push(bytes.subarray(r.q.offset, r.q.offset + r.q.length));
        scales.push(f32of(r.s));
        biases.push(r.b ? f32of(r.b) : null);
        N += rows;
      }
      const cat = (parts, n) => { const o = new Float32Array(n); let at = 0; for (const p of parts) { if (p) o.set(p, at); at += (p ? p.length : 0); } return o; };
      const ng = fmt === "nib4" ? Math.ceil(K / G) : 1;
      const offs = [0, g.addF(cat(scales, N * ng)), ng];
      let bias = NONE;
      if (biases.some(Boolean)) {
        const b = new Float32Array(N);
        let at = 0;
        recs.forEach((r, i) => { if (biases[i]) b.set(biases[i], at); at += r.rows ?? r.N; });
        if (biasScale !== 1) for (let i = 0; i < N; i++) b[i] *= biasScale;
        bias = g.addF(b);
      }
      offs[0] = codes.map((c) => g.addC(c))[0];
      return { fmt: fmt === "nib4" ? "g4" : "i8", offs, N, K, bias, G, ng };
    };
    const vec = (g, r) => g.addF(f32of(r));
    // conv weights [out, taps] as [tap][out], so 4 channels of one tap are one vec4
    const taps = (g, r) => {
      const a = f32of(r), [out, k] = r.dims, o = new Float32Array(out * k);
      for (let c = 0; c < out; c++) for (let j = 0; j < k; j++) o[j * out + c] = a[c * k + j];
      return g.addF(o) / 4;
    };

    const b = this.b = {};
    const buf = (n, name, extra = U.COPY_DST) => (b[name] = this.buf(n, name, extra));
    this.dynDec = dev.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST, label: "dyn.dec" });
    this._owned.push(this.dynDec);
    const phase = (name, dyn, fn) => {
      const from = this.steps.length, keep = this.dyn;
      this.dyn = dyn;
      fn();
      this.dyn = keep;
      return (this.ph[name] = [from, this.steps.length]);
    };
    const mm = (g, w_, X, Y, o = {}) => {
      if (w_.fmt !== "g4") return matmul(this, w_, g.P, X, Y, { Wt: g.Wt, bias: w_.bias, ...o });
      if (w_.N % 32) throw new Error("matmul g4: N must be a multiple of 32");
      this.step(use("mm_g4_" + w_.G, () => mmG4WGSL(w_.G)), { a: [w_.offs[0], w_.offs[1], w_.ng, w_.N], b: [w_.K, 0, w_.bias, o.accumulate ? 2 : 0], f: [o.alpha ?? 1] },
        [g.P, g.Wt, X, Y], (n) => [w_.N / 32, Math.ceil(n[0] / 8)]);
    };
    const rms = (g, off, X, Y, Dn, eps) => norm(this, "rms", g.P, off, X, Y, { D: Dn, eps });
    const flat = (count) => (n) => split(Math.ceil(count(n) / 256));

    // ---- encoder buffers; tok / seqs are what the library's attention reads: one sequence of T frames
    buf(this.maxMel * d.n_mels, "mel");
    buf(T2max * 32 * C, "s1"); buf(T2max * 32 * C, "s2"); buf(maxT * 16 * C, "s3"); buf(maxT * 16 * C, "s4");
    buf(maxT * 16 * C, "s5");
    buf(maxT * D, "x"); buf(maxT * D, "xn"); buf(maxT * 2 * F, "gu"); buf(maxT * F, "h");
    buf(maxT * 3 * D, "qkv"); buf(maxT * D, "att"); buf(maxT * 2 * D, "c1"); buf(maxT * D, "g"); buf(maxT * D, "dw");
    buf(maxT * D, "enc"); buf(maxT * DD, "mem");
    b.out = b.enc;
    const tok = new Uint32Array(maxT * 4);
    for (let t = 0; t < maxT; t++) tok[4 * t + 1] = t;
    b.tok = this.upload(tok, "tok");
    buf(4, "seqs");
    const ropeE = this.upload(ropeTable([d.enc_theta], hd, maxT), "rope.enc");

    // ---- subsampler
    {
      const g = new Group(), s = w.sub;
      const c0w = taps(g, s.c0.w), c0b = vec(g, s.c0.b) / 4, d1w = taps(g, s.dw1.w), d1b = vec(g, s.dw1.b) / 4;
      const p1w = vec(g, s.pw1.w), p1b = vec(g, s.pw1.b), d2w = taps(g, s.dw2.w), d2b = vec(g, s.dw2.b) / 4;
      const p2w = vec(g, s.pw2.w), p2b = vec(g, s.pw2.b);
      const out = mat(g, [s.out]);
      const G = g.finish(this, "sub");
      phase("sub", this.dyn, () => {
        this.step(use("sub01", () => sub01WGSL(C)), { a: [c0w, c0b, d1w, d1b] }, [G.P, b.mel, b.s1], (n) => split(n[2]));
        matmul(this, { fmt: "f32", offs: [p1w], N: C, K: C }, G.P, b.s1, b.s2, { rowsSel: 2, bias: p1b });
        this.step(use("dw2", () => dw2WGSL(C)), { a: [d2w, d2b] }, [G.P, b.s2, b.s3], (n) => split(n[3]));
        matmul(this, { fmt: "f32", offs: [p2w], N: C, K: C }, G.P, b.s3, b.s4, { rowsSel: 3, bias: p2b });
        this.step(use("subout", () => subOutWGSL(C)), {}, [b.s4, b.s5], flat((n) => n[0] * C * 16));
        mm(G, out, b.s5, b.x);
      });
    }

    // ---- conformer blocks; the CTC head reads the output of block `ctc_layer`
    const timestamps = this.opts.timestamps !== false && !!w.ctc;
    this.ph.enc = w.enc.map((L, i) => {
      const g = new Group();
      const n1 = vec(g, L.n_ff1), n2 = vec(g, L.n_att), n3 = vec(g, L.n_conv), n4 = vec(g, L.n_ff2);
      const qn = vec(g, L.qn), kn = vec(g, L.kn), dww = vec(g, L.dw.w32), dwb = vec(g, L.dw.b32);
      const gu1 = mat(g, [L.ff1_gate, L.ff1_up]), dn1 = mat(g, [L.ff1_down], 0.5);
      const qkv = mat(g, [L.q, L.k, L.v]), o = mat(g, [L.o]);
      const pw1 = mat(g, [L.pw1]), pw2 = mat(g, [L.pw2]);
      const gu2 = mat(g, [L.ff2_gate, L.ff2_up]), dn2 = mat(g, [L.ff2_down], 0.5);
      const G = g.finish(this, "enc" + i);
      const ff = (nw, gu, down) => {
        rms(G, nw, b.x, b.xn, D, d.enc_eps);
        mm(G, gu, b.xn, b.gu);
        gated(this, b.gu, b.gu, b.h, { I: F, act: "silu", sa: 2 * F, sb: 2 * F, ob: F });
        mm(G, down, b.h, b.x, { accumulate: true, alpha: 0.5 });
      };
      return phase("enc" + i, this.dyn, () => {
        ff(n1, gu1, dn1);
        rms(G, n2, b.x, b.xn, D, d.enc_eps);
        mm(G, qkv, b.xn, b.qkv);
        this.step(use("qkrope", () => qkRopeWGSL(H, hd, maxT)), { a: [qn, kn], f: [d.enc_eps] }, [G.P, ropeE, b.qkv], (n) => split(n[0]));
        attentionLong(this, b.qkv, b.att, { nh: H, hd });
        mm(G, o, b.att, b.x, { accumulate: true });
        rms(G, n3, b.x, b.xn, D, d.enc_eps);
        mm(G, pw1, b.xn, b.c1);
        this.step(use("glu", () => gluWGSL(D)), {}, [b.c1, b.g], flat((n) => n[0] * D));
        this.step(use("dwconv", () => dwConvWGSL(D, KS)), { a: [dww, dwb] }, [G.P, b.g, b.dw], flat((n) => n[0] * D));
        mm(G, pw2, b.dw, b.x, { accumulate: true });
        ff(n4, gu2, dn2);
      });
    });
    if (timestamps) {
      const g = new Group(), ctc = mat(g, [w.ctc]);
      const G = g.finish(this, "ctc");
      this.ctcN = ctc.N;
      buf(maxT * ctc.N, "ctc"); buf(maxT, "lse"); buf(1024, "cls"); buf(maxT * 1024, "ctcout", U.COPY_DST);
      phase("ctc", this.dyn, () => {
        mm(G, ctc, b.x, b.ctc);
        this.step("lse", { a: [w.ctc.N, ctc.N] }, [b.ctc, b.lse], (n) => split(n[0]));
      });
      phase("gather", this.dyn, () => {
        this.step("ctc_gather", { a: [0, ctc.N] }, [b.ctc, b.lse, b.cls, b.ctcout], flat((n) => n[0] * n[1]));
      });
    }

    // ---- decoder weights, then the encoder's tail: final norm, projector, cross-attention keys and values
    const gt = new Group();
    const tabScale = gt.addF(f32of(w.tab.s)), dnorm = vec(gt, w.dec_norm);
    if (!w.tab.q || w.tab.group || (w.tab.fmt ?? "i8") !== "i8") throw new Error("the token table must be int8 with one scale per row");
    const tabCodes = gt.addC(bytes.subarray(w.tab.q.offset, w.tab.q.offset + w.tab.q.length));
    const GT = gt.finish(this, "table");
    const layers = w.dec.map((L, i) => {
      const g = new Group(), o = { kc: this.buf(this.cap * DKV * dhd, `d${i}.kc`), vc: this.buf(this.cap * DKV * dhd, `d${i}.vc`),
        xkv: this.buf(maxT * 2 * DD, `d${i}.xkv`) };
      for (const k of ["n1", "n2", "n3", "sqn", "skn", "cqn", "ckn"]) o[k] = vec(g, L[k]);
      o.sqkv = mat(g, [L.sq, L.sk, L.sv]); o.so = mat(g, [L.so]); o.cq = mat(g, [L.cq]); o.ckv = mat(g, [L.ck, L.cv]);
      o.co = mat(g, [L.co]); o.gu = mat(g, [L.gate, L.up]); o.down = mat(g, [L.down]);
      o.G = g.finish(this, "dec" + i);
      return o;
    });
    {
      const g = new Group(), on = vec(g, w.out_norm), proj = mat(g, [w.proj]);
      const G = g.finish(this, "proj");
      phase("tail", this.dyn, () => {
        rms(G, on, b.x, b.enc, D, d.enc_eps);
        mm(G, proj, b.enc, b.mem);
        for (const o of layers) {
          mm(o.G, o.ckv, b.mem, o.xkv);
          this.step(use("headnorm", () => headNormWGSL(DH, dhd)), { a: [o.ckn, 2 * DD], f: [d.dec_eps] }, [o.G.P, o.xkv], (n) => split(n[0]));
        }
      });
    }

    // ---- decoder: one token per pass. dyn = (1, encoder frames, 0, 0); position and token live in st.
    buf(4, "st"); buf(16, "prm"); buf(this.cap + 4, "hist");
    buf(DD, "dx"); buf(DD, "dn"); buf(DD + 2 * DKV * dhd, "dqkv"); buf(DD, "dq"); buf(DD, "da");
    buf(2 * DF, "dgu"); buf(DF, "dh"); buf(V, "logits");
    const ropeD = this.upload(ropeTable([d.dec_theta], dhd, this.cap), "rope.dec");
    const scale = 1 / Math.sqrt(dhd);
    const gemv = (G, w_, X, Y, accumulate = false) => w_.fmt === "g4"
      ? this.step("gemv_g4", { a: [w_.offs[0], w_.offs[1], w_.bias, w_.N], b: [w_.K / 8, accumulate ? 1 : 0, w_.ng, w_.G / 8] }, [G.P, G.Wt, X, Y], () => [Math.ceil(w_.N / 64)])
      : this.step("gemv", { a: [w_.offs[0], w_.offs[1], w_.bias, w_.N], b: [w_.K / 4, accumulate ? 1 : 0], f: [1] }, [G.P, G.Wt, X, Y], () => [Math.ceil(w_.N / 64)]);
    phase("body", this.dynDec, () => {
      this.step("embed", { a: [tabScale, DD / 4] }, [GT.P, GT.Wt, b.st, b.dx], () => [Math.ceil(DD / 4 / 64)]);
      for (const o of layers) {
        rms(o.G, o.n1, b.dx, b.dn, DD, d.dec_eps);
        gemv(o.G, o.sqkv, b.dn, b.dqkv);
        this.step(use("decprep", () => decPrepWGSL(DH, DKV, dhd, this.cap)), { a: [o.sqn, o.skn], f: [d.dec_eps] },
          [o.G.P, ropeD, b.st, b.dqkv, b.dq, o.kc, o.vc], () => [1]);
        this.step(use("attn_self", () => attn1WGSL(dhd, false)), { a: [DKV * dhd, 0, 0, DH / DKV], f: [scale, d.dec_eps] },
          [o.G.P, b.st, b.dq, o.kc, o.vc, b.da], () => [DH]);
        gemv(o.G, o.so, b.da, b.dx, true);
        rms(o.G, o.n2, b.dx, b.dn, DD, d.dec_eps);
        gemv(o.G, o.cq, b.dn, b.dq);
        this.step(use("attn_cross", () => attn1WGSL(dhd, true)), { a: [2 * DD, 0, DD, 1], b: [o.cqn], f: [scale, d.dec_eps] },
          [o.G.P, b.st, b.dq, o.xkv, o.xkv, b.da], () => [DH]);
        gemv(o.G, o.co, b.da, b.dx, true);
        rms(o.G, o.n3, b.dx, b.dn, DD, d.dec_eps);
        gemv(o.G, o.gu, b.dn, b.dgu);
        gated(this, b.dgu, b.dgu, b.dh, { I: DF, act: "silu", sa: 2 * DF, sb: 2 * DF, ob: DF });
        gemv(o.G, o.down, b.dh, b.dx, true);
      }
    });
    phase("head", this.dynDec, () => {
      rms(GT, dnorm, b.dx, b.dn, DD, d.dec_eps);
      gemv(GT, { offs: [tabCodes, tabScale], bias: NONE, N: V, K: DD }, b.dn, b.logits);
      this.step("argmax", { a: [V] }, [b.logits, b.prm, b.st, b.hist], () => [1]);
    });
    phase("advance", this.dynDec, () => {
      this.step("advance", {}, [b.prm, b.st, b.hist], () => [1]);
    });
    this.readHist = dev.createBuffer({ size: (this.cap + 4) * 4, usage: U.MAP_READ | U.COPY_DST, label: "hist.read" });
    this._owned.push(this.readHist);
    this.gpuBytes = this._owned.reduce((n, x) => n + x.size, 0);
  }

  // Record the dispatches of one phase ([from, to) of this.steps) with grids for the sizes n.
  _run(pass, range, n) {
    for (let i = range[0]; i < range[1]; i++) {
      const s = this.steps[i];
      pass.setPipeline(this.pipes[s.kind]);
      pass.setBindGroup(0, s.bg);
      pass.dispatchWorkgroups(...s.grid(n));
    }
  }

  _submit(ranges, n) {
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    for (const r of ranges) this._run(pass, r, n);
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  /** Encoder frames for a clip of `melFrames` spectrogram frames. */
  frames(melFrames) { return Math.ceil(melFrames / 8); }

  /**
   * Run the encoder on one clip. mel: { data: Float32Array [frames * 128] frame-major, frames } from mel.js.
   * Leaves the cross-attention keys and values (and the CTC head's logits) on the GPU for decode() and
   * ctcLogProbs(). opts.wait = false returns once submitted.
   */
  async encode(mel, opts = {}) {
    const L = mel.frames, q = this.device.queue;
    if (L < 2 || L > this.maxMel) throw new Error(`clip of ${L} spectrogram frames is outside 2..${this.maxMel}`);
    const T1 = ((L - 1) >> 1) + 1, T2 = ((T1 - 1) >> 1) + 1, T = ((T2 - 1) >> 1) + 1;
    const n = [T, L, T2 * 32, T * 16];
    this.T = T; this.L = L;
    q.writeBuffer(this.b.mel, 0, mel.data, 0, L * this.dims.n_mels);
    q.writeBuffer(this.b.seqs, 0, new Uint32Array([0, T, 0, 0]));
    q.writeBuffer(this.dyn, 0, new Uint32Array(n));
    q.writeBuffer(this.dynDec, 0, new Uint32Array([1, T, 0, 0]));
    this._submit([this.ph.sub], n);
    this.ph.enc.forEach((r, i) => this._submit(i === this.dims.ctc_layer && this.ph.ctc ? [r, this.ph.ctc] : [r], n));
    this._submit([this.ph.tail], n);
    if (opts.wait !== false) await q.onSubmittedWorkDone();
    return T;
  }

  /** The forced decoder prompt: language "auto" (or null) asks the model to detect it. */
  prompt(language = "auto", mode = "verbatim") {
    const g = this.gen;
    const lang = !language || language === "auto" ? g.unklang : g.languages[language];
    if (lang === undefined) throw new Error("unsupported language " + language);
    if (g.modes[mode] === undefined) throw new Error("unsupported mode " + mode);
    return [g.start, ...g.prefix, g.modes[mode], lang];
  }

  /**
   * Greedy decode of the clip last given to encode(). Returns { ids, eos }: the generated ids without the
   * end-of-text token, and whether it stopped on one (otherwise at maxLength, prompt included).
   * opts.burst: tokens per GPU submit (default 4; tokens after an end-of-text inside a burst are dropped);
   * opts.onTokens(ids so far); opts.onLogits(Float32Array, step) reads every step's logits back (burst 1).
   */
  async decode(prompt, opts = {}) {
    const q = this.device.queue, b = this.b, P = prompt.length;
    const maxLength = Math.min(opts.maxLength ?? this.gen.max_length, this.gen.max_length);
    const burst = opts.onLogits ? 1 : Math.max(1, Math.min(opts.burst ?? 4, this.burst));
    if (P > 16 || P >= maxLength) throw new Error("prompt too long");
    const prm = new Uint32Array(16);
    prm.set(prompt);
    q.writeBuffer(b.prm, 0, prm);
    q.writeBuffer(b.st, 0, new Uint32Array([0, prompt[0], P, 0]));
    const n = [1, this.T, 0, 0], ids = [];
    let pos = 0;   // decoder steps recorded so far: step s feeds position s and, from P - 1 on, picks position s + 1
    for (;;) {
      const enc = this.device.createCommandEncoder();
      const pass = enc.beginComputePass();
      let made = 0;
      while (made < burst && pos <= maxLength - 2) {
        this._run(pass, this.ph.body, n);
        if (pos < P - 1) this._run(pass, this.ph.advance, n);
        else { this._run(pass, this.ph.head, n); made++; }
        pos++;
      }
      pass.end();
      const bytes = (pos + 1) * 4;
      enc.copyBufferToBuffer(b.hist, 0, this.readHist, 0, bytes);
      if (opts.onLogits) enc.copyBufferToBuffer(b.logits, 0, this.read, 0, this.dims.vocab * 4);
      q.submit([enc.finish()]);
      await this.readHist.mapAsync(GPUMapMode.READ, 0, bytes);
      const got = new Uint32Array(this.readHist.getMappedRange(0, bytes).slice(0));
      this.readHist.unmap();
      if (opts.onLogits) {
        await this.read.mapAsync(GPUMapMode.READ);
        opts.onLogits(new Float32Array(this.read.getMappedRange().slice(0)), ids.length);
        this.read.unmap();
      }
      for (let i = pos + 1 - made; i <= pos; i++) {
        if (got[i] === this.gen.eos) return { ids, eos: true };
        ids.push(got[i]);
      }
      if (opts.onTokens) opts.onTokens(ids);
      if (pos > maxLength - 2) return { ids, eos: false };
    }
  }

  /**
   * Log-probabilities of the CTC head for the given class ids, [frames * classes.length] frame-major, for the
   * clip last given to encode(). At most 1024 classes.
   */
  async ctcLogProbs(classes) {
    if (!this.ph.gather) throw new Error("this engine was built without the CTC head (timestamps: false)");
    const C = classes.length, T = this.T, q = this.device.queue;
    if (C < 1 || C > 1024) throw new Error("1 to 1024 classes");
    q.writeBuffer(this.b.cls, 0, new Uint32Array(classes));
    q.writeBuffer(this.dyn, 0, new Uint32Array([T, C, 0, 0]));
    this._submit([this.ph.gather], [T, C]);
    const out = await this.probe("ctcout", T * C);
    q.writeBuffer(this.dyn, 0, new Uint32Array([T, this.L, 0, 0]));
    return out;
  }

  /** Copy `floats` f32 of the activation buffer this.b[name] back (parity checks, CTC readback). */
  async probe(name, floats) {
    const rb = this.device.createBuffer({ size: floats * 4, usage: U.MAP_READ | U.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.b[name], 0, rb, 0, floats * 4);
    this.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    rb.destroy();
    return out;
  }
}
