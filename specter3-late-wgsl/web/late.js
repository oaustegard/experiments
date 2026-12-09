// SPECTER3-late's query encoder (allenai/specter3-late, a fine-tune of perplexity-ai/pplx-embed-v2-late-0.6b) on
// hand-written WGSL, weights in the format of run/export.py (web/manifest.json). Prefill only: one pass over the
// query's tokens returns one 128-dim unit vector per kept token, for MaxSim against a late-interaction index.
//
//   const eng = await LateEngine.create(device, manifest, url, { onProgress });   // or partsSource(manifest.parts)
//   const { vecs, n, span } = await eng.encode(ids);   // ids = [manifest.q_token, ...tokenizer(text)]
//
// The model is Qwen3.5's text stack, 12 layers of hidden 1024, attention bidirectional:
//   x = table[ids] (no scale); per layer (pre-norm):
//   x += op(rms1p(x, input_layernorm)); x += mlp(rms1p(x, post_attention_layernorm)); rms1p(x, w) = rms(x) (1 + w),
//   the (1 + w) added at export.
//   op, Gated DeltaNet (even layers): in_proj_qkv | in_proj_z fused (8192 rows); causal depthwise conv4 + SiLU on
//     q | k | v (6144 channels, zeros before the first token); 16 heads of 128 x 128; beta = sigmoid(in_proj_b h),
//     g = -exp(A_log) softplus(in_proj_a h + dt_bias); q = l2norm(q) / sqrt(128), k = l2norm(k); per head
//     S *= exp(g); kv = S^T k; S += k (x) ((v - kv) beta); o = S^T q; rms(o) * norm.weight * silu(z); out_proj.
//     One workgroup per head, one thread per v column holding its 128 k-values of S in registers.
//   op, gated attention (odd layers): q_proj rows are [8 heads x (256 query | 256 gate)], k_proj and v_proj 2 heads
//     of 256 (each serves 4 query heads); rms1p per head on q and k (q_norm, k_norm); rotate_half RoPE on the first
//     64 dims (theta 1e7, table built in float64); softmax over all tokens (no causal mask), scale 1/16; output
//     times sigmoid(gate); o_proj.
//   mlp: gate | up fused, silu(gate) up, down.
// Then rms1p(x, norm), the Dense head 1024 -> 128 (f32), and on the CPU: drop the "Instruct ... Query:" span,
// L2-normalize each row.
//
// Layer matrices are gq4 (4-bit Lloyd-Max codes, fp16 scale per 32, in a randomized-Hadamard basis: the
// activations are rotated per R-wide block before the matmul, kernel rot<R>) or int8row (int8, fp16 scale per
// row). The token table is gathered per token from row-range parts (int8row or rtn4g32).
// Kernels rot, the gq4 matmul, rms, the gathers and swiglu are olmicro-wgsl/web/olmicro.js's, resized.

import { HEADER, BYTE, compile, split } from "../../_lib/wgsl/runtime.js";

const U = GPUBufferUsage;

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

// Y[r, n] (=, or += when p.b.z == 1) sum_k w[n, k] X[r, k] for every row r of the pass. Workgroup: 32 columns x 8
// k-splits (blocks of 32 strided by 8), TILE rows. p.a = (codes word offset, scales word offset, 0, N), p.b.x = K.
// gq4: codes [N, K/8] words (code k at bits 4 (k % 8)), fp16 scales [N, K/32], w' = LV[code] * scale on rotated X.
// int8row: int8 codes [N, K/4] words, fp16 scale per row.
function matWGSL(fmt, levels, TILE) {
  const body = fmt === "gq4" ? /* wgsl */ `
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
      for (var t = 0u; t < ${TILE}u; t++) { acc[t] += sc * part[t]; }` : /* wgsl */ `
      for (var w = 0u; w < 8u; w++) {
        let iw = bitcast<i32>(W[p.a.x + n * (K / 4u) + b * 8u + w]);
        let c = vec4<f32>(f32((iw << 24u) >> 24u), f32((iw << 16u) >> 24u), f32((iw << 8u) >> 24u), f32(iw >> 24u));
        for (var t = 0u; t < ${TILE}u; t++) { acc[t] += dot(c, X[rr[t] + b * 8u + w]); }
      }`;
  const lv = fmt === "gq4" ? `const LV = array<f32, 16>(${levels.map((x) => x.toFixed(9)).join(", ")});` : "";
  const fin = fmt === "gq4" ? "s" : "s * unpack2x16float(W[p.a.y + n / 2u])[n % 2u]";
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
${lv}
var<workgroup> red: array<f32, ${256 * TILE}>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let N = p.a.w; let K = p.b.x; let K4 = K / 4u;
  let rows = dn.n.x;
  let nl = l % 32u; let ks = l / 32u;
  let n = (wid.x + wid.z * 65535u) * 32u + nl;
  let r0 = wid.y * ${TILE}u;
  let nb = K / 32u;
  var rr: array<u32, ${TILE}>;
  for (var t = 0u; t < ${TILE}u; t++) { rr[t] = min(r0 + t, rows - 1u) * K4; }
  var acc: array<f32, ${TILE}>;
  for (var t = 0u; t < ${TILE}u; t++) { acc[t] = 0.0; }
  if (n < N) {
    for (var b = ks; b < nb; b += 8u) {${body}
    }
  }
  for (var t = 0u; t < ${TILE}u; t++) { red[(ks * ${TILE}u + t) * 32u + nl] = acc[t]; }
  workgroupBarrier();
  if (l >= 32u * ${TILE}u || n >= N) { return; }
  let t = l / 32u; let r = r0 + t;
  if (r >= rows) { return; }
  var s = 0.0;
  for (var j = 0u; j < 8u; j++) { s += red[(j * ${TILE}u + t) * 32u + nl]; }
  let o = ${fin};
  if (p.b.z == 1u) { Y[r * N + n] += o; } else { Y[r * N + n] = o; }
}`;
}

// Token rows of one table part (rows p.b.x .. p.b.x + p.b.y) into Y [T, D]; tokens outside the part are left
// alone. p.a = (codes, scales, zeros, D) word offsets in the part's buffer. Grid (T).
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
  let D = p.a.w; let r = wid.x;
  if (tok[r] < p.b.x || tok[r] >= p.b.x + p.b.y) { return; }
  let id = tok[r] - p.b.x;
  for (var k = l; k < D; k += 128u) {${val}
    Y[r * D + k] = v;
  }
}`;
}

// RMS norm of the pass's rows of D: Y = norm(X) * w, w at word p.a.x (the (1 + w) of rms1p), eps p.f.x.
function rmsWGSL(D) {
  const WG = 128, per = D / WG;
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> x: array<f32>;
@group(0) @binding(4) var<storage, read_write> y: array<f32>;
var<workgroup> red: array<f32, ${WG}>;
@compute @workgroup_size(${WG})
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let r = wid.x + wid.y * 65535u;
  if (r >= dn.n.x) { return; }
  let base = r * ${D}u;
  var v: array<f32, ${per}>;
  var s = 0.0;
  for (var i = 0u; i < ${per}u; i++) { let a = x[base + l + ${WG}u * i]; v[i] = a; s += a * a; }
  red[l] = s;
  workgroupBarrier();
  for (var k = ${WG / 2}u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let inv = inverseSqrt(red[0] / ${D}.0 + p.f.x);
  for (var i = 0u; i < ${per}u; i++) {
    let j = l + ${WG}u * i;
    y[base + j] = v[i] * inv * bitcast<f32>(W[p.a.x + j]);
  }
}`;
}

// DeltaNet gates from the normed input H [T, 1024]: rows 0-15 of AB are in_proj_a, 16-31 in_proj_b.
// GB[t, 0..15] = g = -exp(A_log) softplus(a + dt_bias), GB[t, 16..31] = beta = sigmoid(b). Grid (T): 32 rows x 8
// k-splits. p.a = (ab, A_log, dt_bias) word offsets in the layer's small buffer.
const GATES = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> H: array<f32>;
@group(0) @binding(4) var<storage, read_write> GB: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let row = l / 8u; let sp = l % 8u;
  var s = 0.0;
  for (var k = sp; k < 1024u; k += 8u) { s += bitcast<f32>(W[p.a.x + row * 1024u + k]) * H[t * 1024u + k]; }
  red[l] = s;
  workgroupBarrier();
  if (l >= 32u) { return; }
  var a = 0.0;
  for (var j = 0u; j < 8u; j++) { a += red[l * 8u + j]; }
  if (l < 16u) {
    let x = a + bitcast<f32>(W[p.a.z + l]);
    let soft = max(x, 0.0) + log(1.0 + exp(-abs(x)));
    GB[t * 32u + l] = -exp(bitcast<f32>(W[p.a.y + l])) * soft;
  } else {
    GB[t * 32u + l] = 1.0 / (1.0 + exp(-a));
  }
}`;

// Causal depthwise conv, kernel 4, + SiLU on the q | k | v columns (0..6143) of BIG rows (RS = p.a.w wide), zeros
// before the first token: Y[t, c] = silu(sum_j w[c, j] BIG[t - 3 + j, c]). Grid (6144 / 64, T).
const CONV = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> BIG: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let c = wid.x * 64u + l; let t = wid.y;
  var o = 0.0;
  for (var j = 0u; j < 4u; j++) {
    if (t + j >= 3u) { o += bitcast<f32>(W[p.a.x + c * 4u + j]) * BIG[(t + j - 3u) * p.a.w + c]; }
  }
  Y[t * 6144u + c] = o / (1.0 + exp(-o));
}`;

// Gated delta rule plus the gated output norm. Grid (16 heads), workgroup 128: thread l owns column l of the
// head's S [128 k, 128 v] in registers; the pass's tokens run in order inside the dispatch. Per token: q, k from
// the conv output, l2-normalized (eps p.f.y under the root), q * p.f.x; S *= exp(g); kv = S^T k;
// S += k (x) ((v - kv) beta); o = S^T q; O = rms(o over the head's 128, eps p.f.z) * norm.weight * silu(z).
// C rows: q (2048) | k (2048) | v (2048); BIG rows (RS = p.a.w): z at 6144. norm.weight at W word p.a.x.
const DELTA = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> C: array<f32>;
@group(0) @binding(4) var<storage, read> BIG: array<f32>;
@group(0) @binding(5) var<storage, read> GB: array<f32>;
@group(0) @binding(6) var<storage, read_write> O: array<f32>;
var<workgroup> kk: array<f32, 128>;
var<workgroup> qq: array<f32, 128>;
var<workgroup> red: array<vec2<f32>, 128>;
var<workgroup> red1: array<f32, 128>;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let h = wid.x; let T = dn.n.x; let RS = p.a.w;
  var s: array<f32, 128>;
  for (var i = 0u; i < 128u; i++) { s[i] = 0.0; }
  let ow = bitcast<f32>(W[p.a.x + l]);
  for (var t = 0u; t < T; t++) {
    let row = t * 6144u;
    let qv = C[row + h * 128u + l];
    let kv0 = C[row + 2048u + h * 128u + l];
    red[l] = vec2<f32>(qv * qv, kv0 * kv0);
    workgroupBarrier();
    for (var m = 64u; m > 0u; m >>= 1u) { if (l < m) { red[l] += red[l + m]; } workgroupBarrier(); }
    let ss = red[0];
    qq[l] = qv * inverseSqrt(ss.x + p.f.y) * p.f.x;
    kk[l] = kv0 * inverseSqrt(ss.y + p.f.y);
    workgroupBarrier();
    let gt = exp(GB[t * 32u + h]); let bt = GB[t * 32u + 16u + h];
    let vt = C[row + 4096u + h * 128u + l];
    var kv = 0.0;
    for (var i = 0u; i < 128u; i++) { s[i] *= gt; kv += s[i] * kk[i]; }
    let d = (vt - kv) * bt;
    var o = 0.0;
    for (var i = 0u; i < 128u; i++) { s[i] += kk[i] * d; o += s[i] * qq[i]; }
    red1[l] = o * o;
    workgroupBarrier();
    for (var m = 64u; m > 0u; m >>= 1u) { if (l < m) { red1[l] += red1[l + m]; } workgroupBarrier(); }
    let z = BIG[t * RS + 6144u + h * 128u + l];
    O[t * 2048u + h * 128u + l] = o * inverseSqrt(red1[0] / 128.0 + p.f.z) * ow * (z / (1.0 + exp(-z)));
    workgroupBarrier();
  }
}`;

// Attention q and k: rms1p per 256-wide head (q_norm at W word p.a.x, k_norm at p.a.y, eps p.f.x), then RoPE
// (rotate_half) on the first 64 dims from the table RT [t, 64] (cos 32 | sin 32); v copied. Grid (T, 8 + 2).
// BIG rows (RS = p.a.w): q_proj as 8 x (256 query | 256 gate), then k (2 x 256), v (2 x 256).
const QK = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> BIG: array<f32>;
@group(0) @binding(4) var<storage, read> RT: array<f32>;
@group(0) @binding(5) var<storage, read_write> Q: array<f32>;
@group(0) @binding(6) var<storage, read_write> Kb: array<f32>;
@group(0) @binding(7) var<storage, read_write> Vb: array<f32>;
var<workgroup> red: array<f32, 256>;
var<workgroup> nv: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let h = wid.y; let RS = p.a.w;
  let isq = h < 8u;
  let kh = h - select(8u, 0u, isq);
  let src = select(4096u + kh * 256u, h * 512u, isq);
  let x = BIG[t * RS + src + l];
  red[l] = x * x;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let o = x * inverseSqrt(red[0] / 256.0 + p.f.x) * bitcast<f32>(W[select(p.a.y, p.a.x, isq) + l]);
  nv[l] = o;
  workgroupBarrier();
  var r = o;
  if (l < 32u) { r = o * RT[t * 64u + l] - nv[l + 32u] * RT[t * 64u + 32u + l]; }
  else if (l < 64u) { r = o * RT[t * 64u + l - 32u] + nv[l - 32u] * RT[t * 64u + l]; }
  if (isq) {
    Q[(t * 8u + h) * 256u + l] = r;
  } else {
    Kb[(t * 2u + kh) * 256u + l] = r;
    Vb[(t * 2u + kh) * 256u + l] = BIG[t * RS + 4608u + kh * 256u + l];
  }
}`;

// Bidirectional attention: query head h over every token of the pass with kv head h / 4, scale p.f.x, then
// times sigmoid(gate). Grid (T, 8), workgroup 256 (thread d sums column d of V).
function attnWGSL(maxT) {
  return HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> Q: array<f32>;
@group(0) @binding(3) var<storage, read> Kb: array<f32>;
@group(0) @binding(4) var<storage, read> Vb: array<f32>;
@group(0) @binding(5) var<storage, read> BIG: array<f32>;
@group(0) @binding(6) var<storage, read_write> O: array<f32>;
var<workgroup> sc: array<f32, ${maxT}>;
var<workgroup> q: array<f32, 256>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x; let h = wid.y; let T = dn.n.x; let kh = h / 4u;
  q[l] = Q[(t * 8u + h) * 256u + l];
  workgroupBarrier();
  var m = -3.0e38;
  for (var j = l; j < T; j += 256u) {
    let ko = (j * 2u + kh) * 256u;
    var d = 0.0;
    for (var e = 0u; e < 256u; e++) { d += q[e] * Kb[ko + e]; }
    d *= p.f.x;
    sc[j] = d; m = max(m, d);
  }
  red[l] = m;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (l < k) { red[l] = max(red[l], red[l + k]); } workgroupBarrier(); }
  let mx = red[0];
  workgroupBarrier();
  var s = 0.0;
  for (var j = l; j < T; j += 256u) { let e = exp(sc[j] - mx); sc[j] = e; s += e; }
  red[l] = s;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (l < k) { red[l] += red[l + k]; } workgroupBarrier(); }
  let tot = red[0];
  var acc = 0.0;
  for (var j = 0u; j < T; j++) { acc += sc[j] * Vb[(j * 2u + kh) * 256u + l]; }
  let g = BIG[t * p.a.w + h * 512u + 256u + l];
  O[t * 2048u + h * 256u + l] = acc / tot / (1.0 + exp(-g));
}`;
}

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

// The Dense head: Y[t, n] = sum_k D[n, k] H[t, k], D f32 [128, 1024] at word p.a.x of the final buffer. Grid (T).
const DENSE = HEADER + /* wgsl */ `
@group(0) @binding(2) var<storage, read> W: array<u32>;
@group(0) @binding(3) var<storage, read> H: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
var<workgroup> hr: array<f32, 1024>;
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let t = wid.x;
  for (var k = l; k < 1024u; k += 128u) { hr[k] = H[t * 1024u + k]; }
  workgroupBarrier();
  var s = 0.0;
  for (var k = 0u; k < 1024u; k++) { s += bitcast<f32>(W[p.a.x + l * 1024u + k]) * hr[k]; }
  Y[t * 128u + l] = s;
}`;

// The weight file is hosted as parts (manifest `parts`: url, size); this joins their bodies into one stream.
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

// The checkpoint's InstructionMask rule: "Instruct" within the first 8 tokens, the first "Query:" after it,
// span under instr_max. Returns [start, end] inclusive, or null.
export function instructionSpan(m, ids) {
  const n = ids.length, [a, b] = m.instr_start, [c, d] = m.instr_end;
  let s = -1;
  for (let i = 0; i < Math.min(9, n - 1); i++) if (ids[i] === a && ids[i + 1] === b) { s = i; break; }
  if (s < 0) return null;
  let e = -1;
  for (let i = s + 1; i < n - 1; i++) if (ids[i] === c && ids[i + 1] === d) { e = i + 1; break; }
  if (e < 0 || e - s >= m.instr_max) return null;
  return [s, e];
}

export class LateEngine {
  // urlOrSource: the .bin URL, or a Response / { body: ReadableStream } (e.g. partsSource(manifest.parts)).
  // opts.maxTokens bounds one query (default 256; attention holds every token of the pass in workgroup memory).
  static async create(device, manifest, urlOrSource, opts = {}) {
    const e = new LateEngine(device, manifest, opts);
    const src = typeof urlOrSource === "string" || urlOrSource instanceof URL ? null : urlOrSource;
    await e._load(src ? null : urlOrSource, { ...opts, source: opts.source ?? src });
    e._build();
    const used = new Set(e.steps.map((s) => s.kind));
    e.pipes = await compile(device, Object.fromEntries(Object.entries(e.shaders).filter(([k]) => used.has(k))));
    for (const s of e.steps) {
      s.bg = device.createBindGroup({ layout: e.pipes[s.kind].getBindGroupLayout(0), entries: s.entries, label: s.kind });
      delete s.entries;
    }
    await device.queue.onSubmittedWorkDone();
    return e;
  }

  constructor(device, m, opts) {
    this.device = device; this.m = m; this.owned = [];
    this.maxT = opts.maxTokens ?? 256;
    const own = { embed: embedWGSL(m.embed.fmt), rms: rmsWGSL(m.hidden), gates: GATES, conv: CONV, delta: DELTA, qk: QK,
      attn: attnWGSL(this.maxT), swiglu: SWIGLU, dense: DENSE };
    for (const f of ["gq4", "int8row"]) { own[f + "_1"] = matWGSL(f, m.levels, 1); own[f + "_8"] = matWGSL(f, m.levels, 8); }
    for (const R of Object.keys(m.signs)) own["rot" + R] = rotWGSL(Number(R));
    // layout "auto" drops bindings a shader never reads, and every step binds both uniforms
    for (const k in own) own[k] = own[k].replace(/(fn main\([^)]*\)[^{]*\{)/, "$1\n  _ = p.a.x; _ = dn.n.x;");
    this.shaders = own;
  }

  buf(bytes, label, usage = U.STORAGE | U.COPY_DST | U.COPY_SRC) {
    const b = this.device.createBuffer({ size: Math.max(16, Math.ceil(bytes / 4) * 4), usage, label });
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

  _build() {
    const m = this.m, D = m.hidden, F = m.ffn, T0 = this.maxT, f = 4;
    this.dyn = this.device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST, label: "dyn" });
    this.owned.push(this.dyn);
    const maxN = Math.max(...m.layers.map((L) => L.mix.N));
    const maxK = Math.max(...m.layers.flatMap((L) => [L.mix.K, L.out.K, L.gu.K, L.down.K]));
    const b = this.b = {
      tok: this.buf(T0 * 4, "tok"), x: this.buf(T0 * D * f, "x"), h: this.buf(T0 * D * f, "h"),
      hr: this.buf(T0 * maxK * f, "hr"), big: this.buf(T0 * maxN * f, "big"), c: this.buf(T0 * 6144 * f, "c"),
      gb: this.buf(T0 * 32 * f, "gb"), y: this.buf(T0 * 2048 * f, "y"),
      q: this.buf(T0 * 8 * 256 * f, "q"), k: this.buf(T0 * 2 * 256 * f, "k"), v: this.buf(T0 * 2 * 256 * f, "v"),
      u: this.buf(T0 * 2 * F * f, "u"), mm: this.buf(T0 * F * f, "mm"), out: this.buf(T0 * m.out_dim * f, "out"),
    };
    // RoPE table [t, rot/2 cos | rot/2 sin] in float64, as the reference computes it
    const half = m.rot_dim / 2, rt = new Float32Array(T0 * m.rot_dim);
    for (let t = 0; t < T0; t++) for (let j = 0; j < half; j++) {
      const a = t * (1 / Math.pow(m.rope_theta, (2 * j) / m.rot_dim));
      rt[t * m.rot_dim + j] = Math.cos(a); rt[t * m.rot_dim + half + j] = Math.sin(a);
    }
    b.rope = this.upload(rt, "rope");
    this.signs = {};
    for (const [R, s] of Object.entries(m.signs)) this.signs[R] = this.upload(new Float32Array(s), "signs" + R);
    this.read = this.buf(T0 * m.out_dim * f, "readback", U.MAP_READ | U.COPY_DST);

    const W = this.W, T = (n) => n[0];
    this.steps = [];
    const rot = (X, Y, K, R) => this.step("rot" + R, { a: [K] }, [this.signs[R], X, Y], (n) => [K / R, T(n)]);
    const mm = (spec, X, Y, add = false) => {
      const g = split(spec.N / 32);
      const go = (one) => this.step(`${spec.fmt}_${one ? 1 : 8}`, { a: [spec.codes, spec.scales, 0, spec.N], b: [spec.K, 0, add ? 1 : 0] },
        [W[spec.buf], X, Y], (n) => [g[0], one ? 1 : Math.ceil(T(n) / 8), g[1] ?? 1]);
      go(false);
    };
    const mat = (spec, X, Y, add = false) => {
      if (spec.fmt === "gq4") { rot(X, b.hr, spec.K, spec.block); mm(spec, b.hr, Y, add); } else mm(spec, X, Y, add);
    };
    const rms = (wbuf, off, X, Y) => this.step("rms", { a: [off], f: [m.eps] }, [wbuf, X, Y], (n) => split(T(n)));

    const e = m.embed;
    for (const pt of e.parts) {
      this.step("embed", { a: [pt.codes, pt.scales, pt.zeros, D], b: [pt.row0, pt.rows] }, [W[pt.buf], b.tok, b.x], (n) => [T(n)]);
    }
    m.layers.forEach((L) => {
      const sw = W[L.small.buf], so = L.small, RS = L.mix.N;
      rms(sw, so.in_norm, b.x, b.h);
      mat(L.mix, b.h, b.big);
      if (L.kind === "delta") {
        this.step("gates", { a: [so.ab, so.A_log, so.dt_bias] }, [sw, b.h, b.gb], (n) => [T(n)]);
        this.step("conv", { a: [so.conv, 0, 0, RS] }, [sw, b.big, b.c], (n) => [6144 / 64, T(n)]);
        this.step("delta", { a: [so.o_norm, 0, 0, RS], f: [m.lin_dk ** -0.5, m.l2_eps, m.eps] }, [sw, b.c, b.big, b.gb, b.y], () => [16]);
      } else {
        this.step("qk", { a: [so.q_norm, so.k_norm, 0, RS], f: [m.eps] }, [sw, b.big, b.rope, b.q, b.k, b.v], (n) => [T(n), 10]);
        this.step("attn", { a: [0, 0, 0, RS], f: [m.head_dim ** -0.5] }, [b.q, b.k, b.v, b.big, b.y], (n) => [T(n), 8]);
      }
      mat(L.out, b.y, b.x, true);
      rms(sw, so.post_norm, b.x, b.h);
      mat(L.gu, b.h, b.u);
      this.step("swiglu", { a: [F] }, [b.u, b.mm], (n) => split(Math.ceil(T(n) * F / 256)));
      mat(L.down, b.mm, b.x, true);
    });
    rms(W.final, 0, b.x, b.h);
    this.step("dense", { a: [D] }, [W.final, b.h, b.out], (n) => [T(n)]);
  }

  // Token vectors for one query: ids must start with manifest.q_token. Returns { vecs: Float32Array [n * out_dim]
  // (kept tokens, unit length), n, span (the dropped instruction tokens, or null), raw (before mask and norm) }.
  async encode(ids) {
    const m = this.m, n0 = ids.length, d = m.out_dim;
    if (!n0) throw new Error("encode: no token ids");
    if (n0 > this.maxT) throw new Error(`encode: ${n0} tokens, engine built for ${this.maxT}`);
    const q = this.device.queue;
    q.writeBuffer(this.b.tok, 0, new Uint32Array(ids));
    q.writeBuffer(this.dyn, 0, new Uint32Array([n0, 1, 0, 0]));
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    for (const s of this.steps) { pass.setPipeline(this.pipes[s.kind]); pass.setBindGroup(0, s.bg); pass.dispatchWorkgroups(...s.grid([n0, 1])); }
    pass.end();
    enc.copyBufferToBuffer(this.b.out, 0, this.read, 0, n0 * d * 4);
    q.submit([enc.finish()]);
    await this.read.mapAsync(GPUMapMode.READ, 0, n0 * d * 4);
    const raw = new Float32Array(this.read.getMappedRange(0, n0 * d * 4).slice(0));
    this.read.unmap();
    const span = instructionSpan(m, ids);
    const keep = [];
    for (let i = 0; i < n0; i++) if (!span || i < span[0] || i > span[1]) keep.push(i);
    const vecs = new Float32Array(keep.length * d);
    keep.forEach((i, r) => {
      let s = 0;
      for (let j = 0; j < d; j++) s += raw[i * d + j] ** 2;
      const inv = 1 / Math.max(Math.sqrt(s), 1e-12);
      for (let j = 0; j < d; j++) vecs[r * d + j] = raw[i * d + j] * inv;
    });
    return { vecs, n: keep.length, span, raw };
  }

  destroy() { for (const x of this.owned) x.destroy(); this.owned = []; }
}
