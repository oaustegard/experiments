// Olmicro (allenai/olmicro-275m-base) on hand-written WGSL, weights in the format of run/export.py
// (web/manifest.json). Same streaming loader and surface as lfm-wgsl's lfm3.js:
//
//   const eng = await OlmicroEngine.create(device, manifest, url, { onProgress });   // or { source: partsSource(manifest.parts) }
//   eng.reset();
//   let logits = await eng.forward(promptIds);   // prefill; Float32Array(vocab) for the last token
//   logits = await eng.forward([next]);          // one decode step
//
// Every layer matrix (and lm_head when it is gq4) is stored in a randomized-Hadamard basis: before each
// matmul the activations are rotated in R-wide blocks (x' = FWHT(signs_R * x) / sqrt(R), kernel rot<R>, R a
// per-matrix manifest field, 128 by default since 640 = 5 x 128), then the matmul decodes 4-bit codes to
// Lloyd-Max levels times an fp16 scale per 32 weights. The token table is gathered per token (rtn4g32 or
// int8row).
//
// Embedding: x = table[id] * sqrt(640), embed_norm. Per layer (peri-norm):
//   x += post_attention_layernorm(op(input_layernorm(x))); x += post_feedforward_layernorm(mlp(ffn_layernorm(x)))
//   op, Gated DeltaNet (layers 0-3, 5-8): fused q | k | v | g_proj projection; causal depthwise conv4 + SiLU
//     on q, k, v (3-row tail of pre-SiLU inputs); beta = 2 sigmoid(b_proj h), g = -exp(A_log) softplus(a_proj h
//     + dt_bias); q = l2norm(q) / sqrt(128), k = l2norm(k); per head S [128 k, 256 v]: S *= exp(g);
//     kv = S^T k; S += k (x) ((v - kv) beta); out = S^T q; rms(out, 1e-5) * o_norm * silu(g); o_proj.
//     The recurrence runs one thread per (head, v column), each holding its 128 k-values of S in
//     registers, looping over the pass's tokens inside one dispatch (prefill and decode alike).
//   op, attention (layers 4, 9): fused q | k | v | attn_gate; RMS norm per 128-wide head on q and k; no
//     positional encoding; causal softmax over the K/V cache (K stored post-norm); output * sigmoid(gate)
//     elementwise; o_proj
//   mlp: fused gate | up, silu(gate) * up, down
// Final norm, then the untied lm_head.

import { HEADER, BYTE, compile, split } from "../../_lib/wgsl/runtime.js";

const U = GPUBufferUsage;
export const MAX_T = 128;      // tokens per pass; longer prompts run in chunks
export const MAX_CTX = 2048;   // attention cache length (DeltaNet state is fixed-size)

// Rotate rows of X [rows, K] in R-wide blocks into Y: signs, fast Walsh-Hadamard transform, / sqrt(R).
// Grid (K / R, rows). p.a.x = K.
function rotWGSL(R) {
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> S: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
var<workgroup> v: array<f32, ${R}>;
@compute @workgroup_size(${R})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let K = p.a.x; let i = wid.y * K + wid.x * ${R}u + l;
  v[l] = X[i] * S[l];
  for (var h = 1u; h < ${R}u; h <<= 1u) {
    workgroupBarrier();
    let a = v[l]; let b = v[l ^ h];
    workgroupBarrier();
    v[l] = select(b - a, a + b, (l & h) == 0u);
  }
  Y[i] = v[l] * ${(1 / Math.sqrt(R)).toFixed(10)};
}`;
}

// 4-bit Lloyd-Max matmul, Y[r, n] = sum_k scale * LV[code] X'[r, k]. Layout per matrix: codes [N, K/8] words
// (code k at bits 4 (k % 8)), then fp16 scales [N, K/32]. Workgroup: 32 columns x 8 k-splits (blocks of 32
// strided by 8, so any K divisible by 32), TILE rows (1 for decode). p.a = (codes word offset, scales word
// offset, 0, N), p.b.x = K, p.b.y = 1: one row whatever the pass length (lm_head).
function gqWGSL(levels, TILE) {
  const lv = levels.map((x) => x.toFixed(9)).join(", ");
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
const LV = array<f32, 16>(${lv});
var<workgroup> red: array<f32, ${256 * TILE}>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let N = p.a.w; let K = p.b.x; let K4 = K / 4u;
  let rows = select(dn.n.x, 1u, p.b.y == 1u);
  let nl = l % 32u; let ks = l / 32u;
  let n = (wid.x + wid.z * 65535u) * 32u + nl;
  let r0 = wid.y * ${TILE}u;
  let nb = K / 32u;
  var rr: array<u32, ${TILE}>;
  for (var t = 0u; t < ${TILE}u; t++) { rr[t] = min(r0 + t, rows - 1u) * K4; }
  var acc: array<f32, ${TILE}>;
  for (var t = 0u; t < ${TILE}u; t++) { acc[t] = 0.0; }
  if (n < N) {
    for (var b = ks; b < nb; b += 8u) {
      let si = n * nb + b;
      let sc = unpack2x16float(W[p.a.y + si / 2u])[si % 2u];
      var part: array<f32, ${TILE}>;
      for (var t = 0u; t < ${TILE}u; t++) { part[t] = 0.0; }
      for (var w = 0u; w < 4u; w++) {
        let word = W[p.a.x + n * (K / 8u) + b * 4u + w];
        let lo = vec4<f32>(LV[word & 15u], LV[(word >> 4u) & 15u], LV[(word >> 8u) & 15u], LV[(word >> 12u) & 15u]);
        let hi = vec4<f32>(LV[(word >> 16u) & 15u], LV[(word >> 20u) & 15u], LV[(word >> 24u) & 15u], LV[word >> 28u]);
        let k4 = b * 8u + w * 2u;
        for (var t = 0u; t < ${TILE}u; t++) { part[t] += dot(lo, X[rr[t] + k4]) + dot(hi, X[rr[t] + k4 + 1u]); }
      }
      for (var t = 0u; t < ${TILE}u; t++) { acc[t] += sc * part[t]; }
    }
  }
  for (var t = 0u; t < ${TILE}u; t++) { red[(ks * ${TILE}u + t) * 32u + nl] = acc[t]; }
  workgroupBarrier();
  if (l >= 32u * ${TILE}u || n >= N) { return; }
  let t = l / 32u; let r = r0 + t;
  if (r >= rows) { return; }
  var s = 0.0;
  for (var j = 0u; j < 8u; j++) { s += red[(j * ${TILE}u + t) * 32u + nl]; }
  Y[r * N + n] = s;
}`;
}

// lm_head in a plain (unrotated) format, one row: rtn4g32 (codes, fp16 scales, packed 4-bit zero points) or
// int8row (int8 codes, one fp16 scale per row). Grid split(N / 32). p.a = (codes, scales, zeros, N), p.b.x = K.
function headWGSL(fmt) {
  const body = fmt === "rtn4g32" ? /* wgsl */ `
      let sc = wf16(p.a.y * 4u + (n * nb + b) * 2u);
      let zb = wbyte(p.a.z * 4u + n * ((nb + 1u) / 2u) + b / 2u);
      let z = f32((zb >> (4u * (b % 2u))) & 15u);
      var part = 0.0;
      for (var w = 0u; w < 4u; w++) {
        let word = W[p.a.x + n * (K / 8u) + b * 4u + w];
        let lo = vec4<f32>(f32(word & 15u), f32((word >> 4u) & 15u), f32((word >> 8u) & 15u), f32((word >> 12u) & 15u)) - z;
        let hi = vec4<f32>(f32((word >> 16u) & 15u), f32((word >> 20u) & 15u), f32((word >> 24u) & 15u), f32(word >> 28u)) - z;
        let k4 = b * 8u + w * 2u;
        part += dot(lo, X[k4]) + dot(hi, X[k4 + 1u]);
      }
      acc += sc * part;` : /* wgsl */ `
      var part = 0.0;
      for (var w = 0u; w < 8u; w++) {
        let iw = bitcast<i32>(W[p.a.x + n * (K / 4u) + b * 8u + w]);
        let c = vec4<f32>(f32((iw << 24u) >> 24u), f32((iw << 16u) >> 24u), f32((iw << 8u) >> 24u), f32(iw >> 24u));
        part += dot(c, X[b * 8u + w]);
      }
      acc += part;`;
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 256>;
${BYTE}
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let N = p.a.w; let K = p.b.x;
  let nl = l % 32u; let ks = l / 32u;
  let n = (wid.x + wid.y * 65535u) * 32u + nl;
  let nb = K / 32u;
  var acc = 0.0;
  if (n < N) {
    for (var b = ks; b < nb; b += 8u) {${body}
    }
  }
  red[l] = acc;
  workgroupBarrier();
  if (ks != 0u || n >= N) { return; }
  var s = 0.0;
  for (var j = 0u; j < 8u; j++) { s += red[j * 32u + nl]; }
  ${fmt === "int8row" ? "Y[n] = s * wf16(p.a.y * 4u + n * 2u);" : "Y[n] = s;"}
}`;
}

// Token rows of the table times p.f.x (embed_scale) into Y [T, D]. p.a = (codes, scales, zeros, D) words.
function embedWGSL(fmt) {
  const val = fmt === "rtn4g32" ? /* wgsl */ `
    let nb = D / 32u; let b = k / 32u;
    let q = f32((wbyte(p.a.x * 4u + id * (D / 2u) + k / 2u) >> (4u * (k % 2u))) & 15u);
    let z = f32((wbyte(p.a.z * 4u + id * ((nb + 1u) / 2u) + b / 2u) >> (4u * (b % 2u))) & 15u);
    let v = (q - z) * wf16(p.a.y * 4u + (id * nb + b) * 2u);` : /* wgsl */ `
    let q = f32((bitcast<i32>(wbyte(p.a.x * 4u + id * D + k)) << 24u) >> 24u);
    let v = q * wf16(p.a.y * 4u + id * 2u);`;
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> tok: array<u32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
${BYTE}
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let D = p.a.w; let r = wid.x; let id = tok[r];
  for (var k = l; k < D; k += 128u) {${val}
    Y[r * D + k] = v * p.f.x;
  }
}`;
}

// RMS norm of rows of D: mode 0 Y = norm(X) * w; mode 1 Y += norm(X) * w (the peri-norms' residual add).
// Rows: dn.n[p.b.x] * p.b.y. Weight at word p.a.x, eps p.f.x.
function rmsWGSL(D, mode) {
  const WG = 128, per = D / WG;
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> x: array<f32>;
@group(0) @binding(4) var<storage, read_write> y: array<f32>;
var<workgroup> red: array<f32, ${WG}>;
@compute @workgroup_size(${WG})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let r = wid.x + wid.y * 65535u;
  if (r >= dn.n[p.b.x] * p.b.y) { return; }
  let base = r * ${D}u;
  var v: array<f32, ${per}>;
  var s = 0.0;
  for (var i = 0u; i < ${per}u; i++) { let a = x[base + l + ${WG}u * i]; v[i] = a; s += a * a; }
  red[l] = s;
  workgroupBarrier();
  for (var k = ${WG / 2}u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let inv = 1.0 / sqrt(red[0] / ${D}.0 + p.f.x);
  for (var i = 0u; i < ${per}u; i++) {
    let j = l + ${WG}u * i;
    let o = v[i] * inv * bitcast<f32>(W[p.a.x + j]);
    ${mode ? "y[base + j] += o;" : "y[base + j] = o;"}
  }
}`;
}

// DeltaNet gates from the normed input H [T, 640]: rows 0-7 of AB are a_proj, 8-15 b_proj. GB[t, 0..7] =
// g = -exp(A_log) * softplus(a + dt_bias), GB[t, 8..15] = beta = 2 sigmoid(b). Grid (T): 16 rows x 16 k-splits.
// p.a = (a_proj|b_proj, A_log, dt_bias) word offsets in W.
const GATES = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> H: array<f32>;
@group(0) @binding(4) var<storage, read_write> GB: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let row = l / 16u; let sp = l % 16u;
  var s = 0.0;
  for (var k = sp; k < 640u; k += 16u) { s += bitcast<f32>(W[p.a.x + row * 640u + k]) * H[t * 640u + k]; }
  red[l] = s;
  workgroupBarrier();
  if (l >= 16u) { return; }
  var a = 0.0;
  for (var j = 0u; j < 16u; j++) { a += red[l * 16u + j]; }
  if (l < 8u) {
    let x = a + bitcast<f32>(W[p.a.z + l]);
    let soft = max(x, 0.0) + log(1.0 + exp(-abs(x)));
    GB[t * 16u + l] = -exp(bitcast<f32>(W[p.a.y + l])) * soft;
  } else {
    GB[t * 16u + l] = 2.0 / (1.0 + exp(-a));
  }
}`;

// Causal depthwise conv, kernel 4, + SiLU on the q | k | v columns (0..4095) of BIG rows (RS = p.a.w wide):
// Y[t, c] = silu(sum_j w[c, j] ext[t + j, c]), ext = the 3-row tail, then this pass's rows. Grid (4096 / 64, T).
const CONV = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> St: array<f32>;
@group(0) @binding(4) var<storage, read> BIG: array<f32>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
const C = 4096u;
fn ext(i: u32, c: u32) -> f32 {
  if (i < 3u) { return St[i * C + c]; }
  return BIG[(i - 3u) * p.a.w + c];
}
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let c = wid.x * 64u + l; let t = wid.y;
  var o = 0.0;
  for (var j = 0u; j < 4u; j++) { o += bitcast<f32>(W[p.a.x + c * 4u + j]) * ext(t + j, c); }
  Y[t * C + c] = o / (1.0 + exp(-o));
}`;

// Conv tail after the pass: the last 3 rows of [tail; this pass's inputs], per channel. Grid (4096 / 64).
const CONV_STATE = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read_write> St: array<f32>;
@group(0) @binding(3) var<storage, read> BIG: array<f32>;
const C = 4096u;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let c = wid.x * 64u + l; let T = dn.n.x;
  var old: array<f32, 3>;
  for (var i = 0u; i < 3u; i++) { old[i] = St[i * C + c]; }
  for (var i = 0u; i < 3u; i++) {
    let e = T + i;
    var v = 0.0;
    if (e < 3u) { v = old[e]; } else { v = BIG[(e - 3u) * p.a.w + c]; }
    St[i * C + c] = v;
  }
}`;

// Gated delta rule plus the gated output norm. Grid (8 heads), workgroup 256: thread l owns column l of the
// head's S [128 k, 256 v] in registers, and the pass's tokens run in order inside the dispatch. Per token:
// q, k from the conv output, l2-normalized (eps under the rsqrt), q * p.f.x; S *= exp(g); kv = S^T k;
// S += k (x) ((v - kv) beta); o = S^T q; then O = rms(o over the head's 256, eps p.f.z) * o_norm * silu(gate).
// C rows: q (1024) | k (1024) | v (2048); BIG rows (RS = p.a.w): gate at 4096. o_norm at W word p.a.x.
const DELTA = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> C: array<f32>;
@group(0) @binding(4) var<storage, read> BIG: array<f32>;
@group(0) @binding(5) var<storage, read> GB: array<f32>;
@group(0) @binding(6) var<storage, read_write> S: array<f32>;
@group(0) @binding(7) var<storage, read_write> O: array<f32>;
var<workgroup> kq: array<f32, 256>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let h = wid.x; let T = dn.n.x; let RS = p.a.w;
  let sb = h * 32768u + l;
  var s: array<f32, 128>;
  for (var i = 0u; i < 128u; i++) { s[i] = S[sb + i * 256u]; }
  let ow = bitcast<f32>(W[p.a.x + l]);
  let isk = l < 128u;
  let lj = l & 127u;
  for (var t = 0u; t < T; t++) {
    let row = t * 4096u;
    let a = C[row + select(h * 128u + lj, 1024u + h * 128u + lj, isk)];     // k in 0..127, q in 128..255
    red[l] = a * a;
    workgroupBarrier();
    for (var m = 64u; m > 0u; m >>= 1u) { if (lj < m) { red[l] += red[l + m]; } workgroupBarrier(); }
    let ss = select(red[128], red[0], isk);
    kq[l] = a / sqrt(ss + p.f.y) * select(p.f.x, 1.0, isk);
    workgroupBarrier();
    let gt = exp(GB[t * 16u + h]); let bt = GB[t * 16u + 8u + h];
    let vt = C[row + 2048u + h * 256u + l];
    var kv = 0.0;
    for (var i = 0u; i < 128u; i++) { s[i] *= gt; kv += s[i] * kq[i]; }
    let d = (vt - kv) * bt;
    var o = 0.0;
    for (var i = 0u; i < 128u; i++) { s[i] += kq[i] * d; o += s[i] * kq[128u + i]; }
    red[l] = o * o;
    workgroupBarrier();
    for (var m = 128u; m > 0u; m >>= 1u) { if (l < m) { red[l] += red[l + m]; } workgroupBarrier(); }
    let z = BIG[t * RS + 4096u + h * 256u + l];
    O[t * 2048u + h * 256u + l] = o / sqrt(red[0] / 256.0 + p.f.z) * ow * (z / (1.0 + exp(-z)));
    workgroupBarrier();
  }
  for (var i = 0u; i < 128u; i++) { S[sb + i * 256u] = s[i]; }
}`;

// Attention q and k: RMS norm per 128-wide head (q_norm at W word p.a.x, k_norm at p.a.y, eps p.f.x), q into
// Q, k into the cache at its position, v copied into the cache. Grid (T, 8 + 8). QKVG rows (RS = p.a.w):
// q (1024) | k (1024) | v (1024) | gate (1024).
const QK = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> QKVG: array<f32>;
@group(0) @binding(4) var<storage, read_write> Q: array<f32>;
@group(0) @binding(5) var<storage, read_write> Kc: array<f32>;
@group(0) @binding(6) var<storage, read_write> Vc: array<f32>;
var<workgroup> red: array<f32, 128>;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let h = wid.y; let RS = p.a.w;
  let pos = dn.n.z + t;
  let isq = h < 8u;
  let x = QKVG[t * RS + h * 128u + l];          // q heads 0..7, k heads 8..15: contiguous
  red[l] = x * x;
  workgroupBarrier();
  for (var k = 64u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let o = x / sqrt(red[0] / 128.0 + p.f.x) * bitcast<f32>(W[select(p.a.y, p.a.x, isq) + l]);
  if (isq) {
    Q[(t * 8u + h) * 128u + l] = o;
  } else {
    let kh = h - 8u; let co = (pos * 8u + kh) * 128u;
    Kc[co + l] = o;
    Vc[co + l] = QKVG[t * RS + 2048u + kh * 128u + l];
  }
}`;

// Causal attention over the cache (8 heads, no grouping, no positions), then times sigmoid(gate)
// elementwise. Grid (T, 8), one workgroup of 128 (thread d sums column d of V). Scale p.f.x.
const ATTN = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> Q: array<f32>;
@group(0) @binding(3) var<storage, read> Kc: array<f32>;
@group(0) @binding(4) var<storage, read> Vc: array<f32>;
@group(0) @binding(5) var<storage, read> QKVG: array<f32>;
@group(0) @binding(6) var<storage, read_write> O: array<f32>;
var<workgroup> sc: array<f32, ${MAX_CTX}>;
var<workgroup> q: array<f32, 128>;
var<workgroup> red: array<f32, 128>;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let h = wid.y;
  let pos = dn.n.z + t;
  q[l] = Q[(t * 8u + h) * 128u + l];
  workgroupBarrier();
  var m = -3.0e38;
  for (var j = l; j <= pos; j += 128u) {
    let ko = (j * 8u + h) * 128u;
    var d = 0.0;
    for (var e = 0u; e < 128u; e++) { d += q[e] * Kc[ko + e]; }
    d *= p.f.x;
    sc[j] = d; m = max(m, d);
  }
  red[l] = m;
  workgroupBarrier();
  for (var k = 64u; k > 0u; k >>= 1u) { if (l < k) { red[l] = max(red[l], red[l + k]); } workgroupBarrier(); }
  let mx = red[0];
  workgroupBarrier();
  var s = 0.0;
  for (var j = l; j <= pos; j += 128u) { let e = exp(sc[j] - mx); sc[j] = e; s += e; }
  red[l] = s;
  workgroupBarrier();
  for (var k = 64u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let tot = red[0];
  var acc = 0.0;
  for (var j = 0u; j <= pos; j++) { acc += sc[j] * Vc[(j * 8u + h) * 128u + l]; }
  let g = QKVG[t * p.a.w + 3072u + h * 128u + l];
  O[(t * 8u + h) * 128u + l] = acc / tot / (1.0 + exp(-g));
}`;

// M[t, i] = silu(U[t, i]) * U[t, F + i] over T * F values (U rows are gate | up outputs).
const SWIGLU = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> Uu: array<f32>;
@group(0) @binding(3) var<storage, read_write> M: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let F = p.a.x;
  let i = (wid.x + wid.y * 65535u) * 256u + l;
  if (i >= dn.n.x * F) { return; }
  let t = i / F; let c = i % F;
  let g = Uu[t * 2u * F + c];
  M[i] = g / (1.0 + exp(-g)) * Uu[t * 2u * F + F + c];
}`;

// The pass's last row of X [T, D] into L [D]. Grid (ceil(D / 128)).
const LAST = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> L: array<f32>;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let i = wid.x * 128u + l;
  if (i < p.a.x) { L[i] = X[(dn.n.x - 1u) * p.a.x + i]; }
}`;

// The weight file is hosted as parts (manifest `parts`: url, size); this joins their bodies into one
// stream for _load. `fetchPart(url)` may return a cached Response.
export function partsSource(parts, fetchPart = (u) => fetch(u)) {
  let k = 0, reader = null;
  return { body: new ReadableStream({
    async pull(ctrl) {
      for (;;) {
        if (!reader) {
          if (k >= parts.length) { ctrl.close(); return; }
          const res = await fetchPart(parts[k].url);
          if (!res.ok) throw new Error(`weights part ${k}: HTTP ${res.status}`);
          reader = res.body.getReader();
        }
        const { done, value } = await reader.read();
        if (done) { reader = null; k++; continue; }
        ctrl.enqueue(value); return;
      }
    },
  }) };
}

export class OlmicroEngine {
  // urlOrSource: the .bin URL, or a Response / { body: ReadableStream } (e.g. partsSource(manifest.parts)).
  static async create(device, manifest, urlOrSource, opts = {}) {
    const e = new OlmicroEngine(device, manifest);
    const src = typeof urlOrSource === "string" || urlOrSource instanceof URL ? null : urlOrSource;
    try { await e._load(src ? null : urlOrSource, { ...opts, source: opts.source ?? src }); }
    catch (err) { e.destroy(); throw err; }   // a retry allocates again
    e._build();
    const used = new Set(Object.values(e.lists).flat().map((s) => s.kind));
    e.pipes = await compile(device, Object.fromEntries(Object.entries(e.shaders).filter(([k]) => used.has(k))));
    for (const list of Object.values(e.lists)) for (const s of list) {
      s.bg = device.createBindGroup({ layout: e.pipes[s.kind].getBindGroupLayout(0), entries: s.entries, label: s.kind });
      delete s.entries;
    }
    await device.queue.onSubmittedWorkDone();
    return e;
  }

  constructor(device, m) {
    this.device = device; this.m = m; this.owned = []; this.past = 0;
    const own = { embed: embedWGSL(m.embed.fmt), gq1: gqWGSL(m.levels, 1), gq8: gqWGSL(m.levels, 8),
      rms: rmsWGSL(m.hidden, 0), rmsadd: rmsWGSL(m.hidden, 1), gates: GATES, conv: CONV, conv_state: CONV_STATE,
      delta: DELTA, qk: QK, attn: ATTN, swiglu: SWIGLU, last: LAST };
    for (const R of Object.keys(m.signs)) own["rot" + R] = rotWGSL(Number(R));
    if (m.head.fmt !== "gq4") own.head = headWGSL(m.head.fmt);
    // layout "auto" drops bindings a shader never reads, and every step binds both uniforms
    for (const k in own) own[k] = own[k].replace(/(fn main\([^)]*\)[^{]*\{)/, "$1\n  _ = p.a.x; _ = dn.n.x;");
    this.shaders = own;
  }

  buf(bytes, label) {
    const b = this.device.createBuffer({ size: Math.max(16, Math.ceil(bytes / 4) * 4), usage: U.STORAGE | U.COPY_DST | U.COPY_SRC, label });
    this.owned.push(b);
    this.gpuBytes = (this.gpuBytes ?? 0) + b.size;
    this.maxBuffer = Math.max(this.maxBuffer ?? 0, b.size);
    return b;
  }

  upload(arr, label) { const b = this.buf(arr.byteLength, label); this.device.queue.writeBuffer(b, 0, arr); return b; }

  // Stream the weight file; every chunk goes straight to the buffers whose byte ranges it covers.
  async _load(url, { onProgress, source } = {}) {
    const m = this.m, dev = this.device;
    this.W = {};
    const B = m.buffers.slice().sort((a, b) => a.offset - b.offset);
    for (const b of B) this.W[b.name] = this.buf(b.size, b.name);
    const res = source ?? await fetch(url);
    if (res.ok === false) throw new Error(`weights: HTTP ${res.status}`);
    const reader = (res.body ?? res).getReader();
    let pos = 0, bi = 0, carry = new Uint8Array(0), sinceDrain = 0;
    for (;;) {
      const { done, value } = await reader.read();
      let chunk = value ?? new Uint8Array(0);
      if (carry.length) { const c = new Uint8Array(carry.length + chunk.length); c.set(carry); c.set(chunk, carry.length); chunk = c; }
      const use = done ? chunk.length : chunk.length - (chunk.length % 4);
      const end = pos + use;
      while (bi < B.length && B[bi].offset + B[bi].size <= pos) bi++;
      for (let k = bi; k < B.length && B[k].offset < end; k++) {
        const a = Math.max(pos, B[k].offset), b = Math.min(end, B[k].offset + B[k].size);
        if (b > a) dev.queue.writeBuffer(this.W[B[k].name], a - B[k].offset, chunk, a - pos, b - a);
      }
      pos = end; sinceDrain += use;
      carry = chunk.slice(use);
      onProgress?.(pos, m.file_bytes);
      if (sinceDrain > 32e6) { await dev.queue.onSubmittedWorkDone(); sinceDrain = 0; }
      if (done || pos >= m.file_bytes) { if (!done) reader.cancel().catch(() => {}); break; }
    }
    if (pos < m.file_bytes) throw new Error(`weights: stream ended at ${pos} of ${m.file_bytes} bytes`);
    await dev.queue.onSubmittedWorkDone();
  }

  _build() {
    const m = this.m, D = m.hidden, F = m.ffn, f = 4;
    this.dyn = this.device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST, label: "dyn" });
    this.owned.push(this.dyn);
    const maxN = Math.max(...m.layers.map((L) => L.qkvg.N));
    const maxK = Math.max(...m.layers.flatMap((L) => [L.qkvg.K, L.out.K, L.gu.K, L.down.K]));
    this.b = {
      tok: this.buf(MAX_T * 4, "tok"), x: this.buf(MAX_T * D * f, "x"), h: this.buf(MAX_T * D * f, "h"),
      hr: this.buf(MAX_T * maxK * f, "hr"), big: this.buf(MAX_T * maxN * f, "big"), c: this.buf(MAX_T * 4096 * f, "c"),
      gb: this.buf(MAX_T * 16 * f, "gb"), y: this.buf(MAX_T * 2048 * f, "y"), o: this.buf(MAX_T * D * f, "o"),
      q: this.buf(MAX_T * 1024 * f, "q"), u: this.buf(MAX_T * 2 * F * f, "u"), mm: this.buf(MAX_T * F * f, "mm"),
      last: this.buf(D * f, "last"), lastn: this.buf(D * f, "lastn"), lastr: this.buf(D * f, "lastr"),
      logits: this.buf(m.vocab * f, "logits"),
    };
    this.signs = {};
    for (const [R, s] of Object.entries(m.signs)) this.signs[R] = this.upload(new Float32Array(s), "signs" + R);
    this.read = this.device.createBuffer({ size: m.vocab * f, usage: U.MAP_READ | U.COPY_DST, label: "readback" });
    this.owned.push(this.read);
    const kv = MAX_CTX * 8 * 128 * f;
    this.state = m.layers.map((L, i) => L.kind === "delta"
      ? { tail: this.buf(3 * 4096 * f, `tail${i}`), S: this.buf(8 * 128 * 256 * f, `S${i}`) }
      : { kc: this.buf(kv, `kc${i}`), vc: this.buf(kv, `vc${i}`) });
    this.lists = { prefill: this._record(false), decode: this._record(true) };
  }

  step(kind, params, bufs, grid) {
    const pad = (x) => (x ?? []).concat(Array(4 - (x ?? []).length).fill(0));
    const u = new ArrayBuffer(48);
    new Uint32Array(u, 0, 8).set(pad(params.a).concat(pad(params.b)));
    new Float32Array(u, 32, 4).set(pad(params.f));
    const ub = this.device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST, label: kind });
    this.device.queue.writeBuffer(ub, 0, u);
    this.owned.push(ub);
    const entries = [{ binding: 0, resource: { buffer: ub } }, { binding: 1, resource: { buffer: this.dyn } }]
      .concat(bufs.map((x, i) => ({ binding: i + 2, resource: { buffer: x } })));
    this.steps.push({ kind, entries, grid });
  }

  _record(single) {
    const m = this.m, b = this.b, W = this.W, D = m.hidden, F = m.ffn;
    this.steps = [];
    const T = (n) => n[0];
    const rot = (X, Y, K, R, one = false) => this.step("rot" + R, { a: [K] }, [this.signs[R], X, Y], (n) => [K / R, one ? 1 : T(n)]);
    const gq = (spec, X, Y, one = false) => {
      const g = split(spec.N / 32);
      this.step(single || one ? "gq1" : "gq8", { a: [spec.codes, spec.scales, 0, spec.N], b: [spec.K, one ? 1 : 0] },
        [W[spec.buf], X, Y], (n) => [g[0], single || one ? 1 : Math.ceil(T(n) / 8), g[1] ?? 1]);
    };
    // rotate X into hr with the matrix's block, then the matmul
    const mat = (spec, X, Y) => { rot(X, b.hr, spec.K, spec.block); gq(spec, b.hr, Y); };
    const rms = (kind, wbuf, off, X, Y, eps, sel = 0) => this.step(kind, { a: [off], b: [sel, 1], f: [eps] }, [wbuf, X, Y], (n) => split(n[sel]));

    const e = m.embed;
    this.step("embed", { a: [e.codes, e.scales, e.zeros ?? 0, D], f: [m.embed_scale] }, [W.embed, b.tok, b.h], (n) => [T(n)]);
    rms("rms", W.final, D, b.h, b.x, m.embed_eps);
    m.layers.forEach((L, i) => {
      const sw = W[L.small.buf], st = this.state[i], so = L.small, RS = L.qkvg.N;
      rms("rms", sw, 0, b.x, b.h, m.eps);
      mat(L.qkvg, b.h, b.big);
      if (L.kind === "delta") {
        this.step("gates", { a: [so.ab, so.A_log, so.dt_bias] }, [sw, b.h, b.gb], (n) => [T(n)]);
        this.step("conv", { a: [so.conv, 0, 0, RS] }, [sw, st.tail, b.big, b.c], (n) => [4096 / 64, T(n)]);
        this.step("conv_state", { a: [0, 0, 0, RS] }, [st.tail, b.big], () => [4096 / 64]);
        this.step("delta", { a: [so.o_norm, 0, 0, RS], f: [m.head_dim ** -0.5, m.l2_eps, m.o_norm_eps] },
          [sw, b.c, b.big, b.gb, st.S, b.y], () => [8]);
      } else {
        this.step("qk", { a: [so.q_norm, so.k_norm, 0, RS], f: [m.eps] }, [sw, b.big, b.q, st.kc, st.vc], (n) => [T(n), 16]);
        this.step("attn", { a: [0, 0, 0, RS], f: [m.head_dim ** -0.5] }, [b.q, st.kc, st.vc, b.big, b.y], (n) => [T(n), 8]);
      }
      mat(L.out, b.y, b.o);
      rms("rmsadd", sw, D, b.o, b.x, m.eps);
      rms("rms", sw, 2 * D, b.x, b.h, m.eps);
      mat(L.gu, b.h, b.u);
      this.step("swiglu", { a: [F] }, [b.u, b.mm], (n) => split(Math.ceil(T(n) * F / 256)));
      mat(L.down, b.mm, b.o);
      rms("rmsadd", sw, 3 * D, b.o, b.x, m.eps);
    });
    this.step("last", { a: [D] }, [b.x, b.last], () => [Math.ceil(D / 128)]);
    rms("rms", W.final, 0, b.last, b.lastn, m.eps, 1);
    const hd = m.head;
    if (hd.fmt === "gq4") {
      rot(b.lastn, b.lastr, D, hd.block, true);
      gq(hd, b.lastr, b.logits, true);
    } else {
      this.step("head", { a: [hd.codes, hd.scales, hd.zeros ?? 0, m.vocab], b: [D] }, [W.head, b.lastn, b.logits], () => split(m.vocab / 32));
    }
    const s = this.steps; this.steps = null;
    return s;
  }

  reset() {
    this.past = 0;
    const enc = this.device.createCommandEncoder();
    for (const st of this.state) if (st.S) { enc.clearBuffer(st.tail); enc.clearBuffer(st.S); }
    this.device.queue.submit([enc.finish()]);
  }

  async forward(ids, { read = true } = {}) {
    if (!ids.length) throw new Error("forward: no token ids");
    if (this.past + ids.length > MAX_CTX) throw new Error(`context full (${MAX_CTX} tokens)`);
    for (let o = 0; o < ids.length; o += MAX_T) {
      const chunk = ids.slice(o, o + MAX_T), n = chunk.length, final = o + MAX_T >= ids.length;
      const q = this.device.queue;
      q.writeBuffer(this.b.tok, 0, new Uint32Array(chunk));
      q.writeBuffer(this.dyn, 0, new Uint32Array([n, 1, this.past, 0]));
      const enc = this.device.createCommandEncoder();
      const pass = enc.beginComputePass();
      for (const s of (n === 1 ? this.lists.decode : this.lists.prefill)) {
        pass.setPipeline(this.pipes[s.kind]); pass.setBindGroup(0, s.bg); pass.dispatchWorkgroups(...s.grid([n, 1]));
      }
      pass.end();
      if (final && read) enc.copyBufferToBuffer(this.b.logits, 0, this.read, 0, this.m.vocab * 4);
      q.submit([enc.finish()]);
      this.past += n;
    }
    if (!read) return null;
    await this.read.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(this.read.getMappedRange().slice(0));
    this.read.unmap();
    return out;
  }

  destroy() { for (const x of this.owned) x.destroy(); this.owned = []; }
}
