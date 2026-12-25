// PaddleOCR-VL-1.8 (0.9B) on hand-written WebGPU kernels, reading a paddleocr-vl-pack/1 pack (run/pack.py).
//
//   const m = await PaddleVL.load(device, "https://.../packs/int8/", { onProgress });
//   const pre = preprocess(rgb, w, h, { task: "ocr" });          // preprocess.js
//   await m.vision(pre);
//   const pr = prompt(pre, "ocr");                                // { map, pos, delta }
//   const out = await m.generate(pr, { maxNew: 2048, onTokens(ids) {} });
//
// Weights stay in their stored format on the GPU: int8 codes with one f32 scale per output row ("i8"), 4-bit codes
// with one fp16 scale per G values of a row ("q4"), or the exact bf16 values ("bf16"). Activations are f32; the
// decoder's KV cache is fp16.
//
// Vision: a NaViT-style SigLIP encoder (27 layers, width 1152, 16 heads of 72) over the whole image at its own
// aspect ratio, with a learned 27 x 27 position table resampled bilinearly to the patch grid and a 2-D RoPE on q and
// k. The projector merges 2 x 2 patches into one decoder token. Decoder: ERNIE-4.5 0.3B (18 layers, width 1024, 16
// query and 2 key/value heads of 128) with 3-D M-RoPE (sections 16/24/24 of the 64 frequencies for t/h/w) and an
// untied output head over 103,424 tokens. The prompt is prefilled in chunks with a tiled matmul and causal flash
// attention; each new token is one chain of dispatches whose greedy argmax stays on the GPU.

const MMW = 64;   // matmul tile (rows and columns)

const HEAD = /* wgsl */ `
struct P { a: vec4<u32>, b: vec4<u32>, c: vec4<u32>, f: vec4<f32> }
@group(0) @binding(0) var<uniform> p: P;
fn erf_(x: f32) -> f32 {
  let a = abs(x);
  let t = 1.0 / (1.0 + 0.3275911 * a);
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return select(-y, y, x >= 0.0);
}
fn gelu_erf(x: f32) -> f32 { return 0.5 * x * (1.0 + erf_(x * 0.7071067811865476)); }
fn gelu_tanh(x: f32) -> f32 {
  let u = clamp(0.7978845608028654 * (x + 0.044715 * x * x * x), -15.0, 15.0);
  return 0.5 * x * (1.0 + tanh(u));
}
fn silu(x: f32) -> f32 { return x / (1.0 + exp(-x)); }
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

// Four consecutive weights W[n, k..k+3] of a matrix in format fmt (K is the row length; q4 group size in p.c.x).
const LOAD4 = {
  i8: (n, k, K) => `i8x4(W[${n} * (${K} / 4u) + (${k}) / 4u])`,
  bf16: (n, k, K) => `vec4<f32>(bf2(W[${n} * (${K} / 2u) + (${k}) / 2u]), bf2(W[${n} * (${K} / 2u) + (${k}) / 2u + 1u]))`,
  q4: (n, k, K) => `(q4x4(W[${n} * (${K} / 8u) + (${k}) / 8u], ${k}) * sc16(${n} * (${K} / p.c.x) + (${k}) / p.c.x))`,
};
const SDECL = (fmt) => fmt === "q4" ? `@group(0) @binding(2) var<storage, read> S: array<u32>;
fn sc16(i: u32) -> f32 { return unpack2x16float(S[i / 2u])[i % 2u]; }` : "@group(0) @binding(2) var<storage, read> S: array<f32>;";

const ACTS = ["", "y = gelu_tanh(y);", "y = gelu_erf(y);"];

// Y[r, n] (+)= epi(sum_k X[r, k] W[n, k]): 64 x 64 output tile per workgroup of 16 x 16 threads, each 4 x 4.
// a = (T, K, N, 0)  b = (x row offset, y row offset, 0, 0)  c.x = q4 group  f.x = alpha (accumulate: Y += alpha * y)
const mmWGSL = (fmt, bias, act, acc) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> W: array<u32>;
${SDECL(fmt)}
@group(0) @binding(3) var<storage, read> B: array<f32>;
@group(0) @binding(4) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
var<workgroup> As: array<f32, 1024>;
var<workgroup> Bs: array<f32, 1024>;
@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let T = p.a.x; let K = p.a.y; let N = p.a.z;
  let n0 = wg.x * 64u; let r0 = wg.y * 64u;
  let tx = lid.x; let ty = lid.y;
  let lr = li / 4u; let lq = li % 4u;
  let xr = (min(r0 + lr, T - 1u) + p.b.x) * (K / 4u);
  let wn = n0 + lr;
  var c0 = vec4<f32>(0.0); var c1 = vec4<f32>(0.0); var c2 = vec4<f32>(0.0); var c3 = vec4<f32>(0.0);
  for (var k0 = 0u; k0 < K; k0 += 16u) {
    let xv = X[xr + k0 / 4u + lq];
    let base = lq * 256u + lr;
    As[base] = xv.x; As[base + 64u] = xv.y; As[base + 128u] = xv.z; As[base + 192u] = xv.w;
    let wv = ${LOAD4[fmt]("wn", "k0 + lq * 4u", "K")};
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
      ${fmt === "i8" ? "y = y * S[n];" : "_ = S[0];"}
      ${bias ? "y = y + B[n];" : "_ = B[0];"}
      ${ACTS[act]}
      ${acc ? "Y[yo + n] = Y[yo + n] + p.f.x * y;" : "Y[yo + n] = y;"}
    }
  }
}`;

// One row: Y[n] (+)= epi(dot(X, W[n])). 8 rows per workgroup, 32 lanes per row.
// a = (N, K, 0, 0)  c.x = q4 group  f.x = alpha. glu: rows n and n + N of a [2N, K] matrix, Y[n] = silu(gate) * up.
const mvWGSL = (fmt, bias, acc, glu) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> W: array<u32>;
${SDECL(fmt)}
@group(0) @binding(3) var<storage, read> B: array<f32>;
@group(0) @binding(4) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, ${glu ? 512 : 256}>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let N = p.a.x; let K = p.a.y;
  let row = li / 32u; let lane = li % 32u;
  let n = (wg.x + wg.y * 65535u) * 8u + row;
  let nn = min(n, N - 1u);
  var a = 0.0; var g = 0.0;
  for (var q = lane; q < K / 4u; q += 32u) {
    let x = X[q];
    a += dot(${LOAD4[fmt]("nn", "q * 4u", "K")}, x);
    ${glu ? `g += dot(${LOAD4[fmt]("(nn + N)", "q * 4u", "K")}, x);` : ""}
  }
  red[li] = a;
  ${glu ? "red[256u + li] = g;" : ""}
  workgroupBarrier();
  for (var s = 16u; s > 0u; s >>= 1u) {
    if (lane < s) {
      red[li] += red[li + s];
      ${glu ? "red[256u + li] += red[256u + li + s];" : ""}
    }
    workgroupBarrier();
  }
  if (lane == 0u && n < N) {
    var y = red[li];
    ${fmt === "i8" ? "y = y * S[n];" : "_ = S[0];"}
    ${bias ? "y = y + B[n];" : "_ = B[0];"}
    ${glu ? `var u = red[256u + li];${fmt === "i8" ? " u = u * S[n + N];" : ""} y = silu(y) * u;` : ""}
    ${acc ? "Y[n] = Y[n] + p.f.x * y;" : "Y[n] = p.f.x * y;"}
  }
}`;

// Greedy argmax over V logits, in two stages; the second appends the token to OUT and advances the state
// ST = [cache slot of the current token, current token, tokens out, rope delta (i32)]. a = (V, partials, out cap)
const ARGMAX1 = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> L: array<f32>;
@group(0) @binding(2) var<storage, read_write> PART: array<vec2<u32>>;
var<workgroup> bv: array<f32, 256>;
var<workgroup> bi: array<u32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let V = p.a.x; let per = (V + p.a.y - 1u) / p.a.y;
  let lo = wg.x * per; let hi = min(lo + per, V);
  var m = -3.0e38; var mi = 0xffffffffu;
  for (var v = lo + li; v < hi; v += 256u) { let x = L[v]; if (x > m) { m = x; mi = v; } }
  bv[li] = m; bi[li] = mi;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) {
      let x = bv[li + s]; let xi = bi[li + s];
      if (x > bv[li] || (x == bv[li] && xi < bi[li])) { bv[li] = x; bi[li] = xi; }
    }
    workgroupBarrier();
  }
  if (li == 0u) { PART[wg.x] = vec2<u32>(bitcast<u32>(bv[0]), bi[0]); }
}`;
const ARGMAX2 = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> PART: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> ST: array<u32>;
@group(0) @binding(3) var<storage, read_write> OUT: array<u32>;
var<workgroup> bv: array<f32, 256>;
var<workgroup> bi: array<u32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  let n = p.a.y;
  var m = -3.0e38; var mi = 0xffffffffu;
  for (var i = li; i < n; i += 256u) {
    let pr = PART[i];
    let x = bitcast<f32>(pr.x); let xi = pr.y;
    if (x > m || (x == m && xi < mi)) { m = x; mi = xi; }
  }
  bv[li] = m; bi[li] = mi;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) {
      let x = bv[li + s]; let xi = bi[li + s];
      if (x > bv[li] || (x == bv[li] && xi < bi[li])) { bv[li] = x; bi[li] = xi; }
    }
    workgroupBarrier();
  }
  if (li == 0u) {
    let k = ST[2];
    if (k < p.a.z) { OUT[k] = bi[0]; }
    ST[1] = bi[0]; ST[2] = k + 1u; ST[0] = ST[0] + 1u;
  }
}`;

// Row norm, one workgroup per row. a = (D, rows, flags, 0) flags: 1 LayerNorm (else RMS), 2 bias.
// b = (x row offset, y row offset)  f.x = eps
const NORM = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> G: array<f32>;
@group(0) @binding(2) var<storage, read> Bb: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let D = p.a.x; let fl = p.a.z;
  let row = min(wg.x + wg.y * 65535u, p.a.y - 1u);
  let xo = (p.b.x + row) * D; let yo = (p.b.y + row) * D;
  var mean = 0.0;
  if ((fl & 1u) != 0u) {
    var s = 0.0;
    for (var k = li; k < D; k += 256u) { s += X[xo + k]; }
    red[li] = s;
    workgroupBarrier();
    for (var st = 128u; st > 0u; st >>= 1u) { if (li < st) { red[li] += red[li + st]; } workgroupBarrier(); }
    mean = red[0] / f32(D);
    workgroupBarrier();
  }
  var v = 0.0;
  for (var k = li; k < D; k += 256u) { let e = X[xo + k] - mean; v += e * e; }
  red[li] = v;
  workgroupBarrier();
  for (var st = 128u; st > 0u; st >>= 1u) { if (li < st) { red[li] += red[li + st]; } workgroupBarrier(); }
  let r = inverseSqrt(red[0] / f32(D) + p.f.x);
  for (var k = li; k < D; k += 256u) {
    var y = (X[xo + k] - mean) * r * G[k];
    if ((fl & 2u) != 0u) { y += Bb[k]; }
    Y[yo + k] = y;
  }
}`;

// Flash attention for many queries, head dim HD. One workgroup of 64 threads per (64 queries, query head); keys in
// blocks of KB through workgroup memory, online softmax.
// a = (Tq, q stride in floats, q column offset, kv group)  b = (k col offset, v col offset, kv stride, 0)
// c = (pos0, sequence length or 0 for causal, heads, 0)  f.x = score scale
// kv "f32": K and V are columns of the fused f32 qkv buffer (vision); "f16": the fp16 cache, stride in words.
const attnWGSL = (kv, HD, KB) => {
  const E4 = HD / 4;
  return HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> KBUF: array<${kv === "f32" ? "vec4<f32>" : "u32"}>;
@group(0) @binding(3) var<storage, read> VBUF: array<${kv === "f32" ? "vec4<f32>" : "u32"}>;
@group(0) @binding(4) var<storage, read_write> O: array<vec4<f32>>;
var<workgroup> Ks: array<vec4<f32>, ${KB * E4}>;
var<workgroup> Vs: array<vec4<f32>, ${KB * E4}>;
fn loadK(key: u32, h: u32, e: u32) -> vec4<f32> {
  ${kv === "f32" ? `return KBUF[(key * p.b.z + p.b.x) / 4u + h * ${E4}u + e];`
    : `let w = key * p.b.z + h * ${HD / 2}u + e * 2u; return vec4<f32>(unpack2x16float(KBUF[w]), unpack2x16float(KBUF[w + 1u]));`}
}
fn loadV(key: u32, h: u32, e: u32) -> vec4<f32> {
  ${kv === "f32" ? `return VBUF[(key * p.b.z + p.b.y) / 4u + h * ${E4}u + e];`
    : `let w = key * p.b.z + h * ${HD / 2}u + e * 2u; return vec4<f32>(unpack2x16float(VBUF[w]), unpack2x16float(VBUF[w + 1u]));`}
}
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let Tq = p.a.x; let h = wg.y; let kvh = h / p.a.w;
  let i = wg.x * 64u + li;
  let ic = min(i, Tq - 1u);
  var kStart = 0u; var kEnd = 0u; var qpos = 0xffffffffu;
  if (p.c.y != 0u) {
    kStart = (wg.x * 64u) / p.c.y * p.c.y; kEnd = kStart + p.c.y;
  } else {
    qpos = p.c.x + ic; kEnd = p.c.x + min(wg.x * 64u + 63u, Tq - 1u) + 1u;
  }
  let qo = (ic * p.a.y + p.a.z) / 4u + h * ${E4}u;
  var q: array<vec4<f32>, ${E4}>;
  for (var e = 0u; e < ${E4}u; e++) { q[e] = Q[qo + e] * p.f.x; }
  var acc: array<vec4<f32>, ${E4}>;
  for (var e = 0u; e < ${E4}u; e++) { acc[e] = vec4<f32>(0.0); }
  var m = -1.0e30; var l = 0.0;
  for (var kb = kStart; kb < kEnd; kb += ${KB}u) {
    for (var idx = li; idx < ${KB * E4}u; idx += 64u) {
      let key = kb + idx / ${E4}u;
      let e = idx % ${E4}u;
      if (key < kEnd) { Ks[idx] = loadK(key, kvh, e); Vs[idx] = loadV(key, kvh, e); }
      else { Ks[idx] = vec4<f32>(0.0); Vs[idx] = vec4<f32>(0.0); }
    }
    workgroupBarrier();
    var s: array<f32, ${KB}>;
    var bm = -1.0e30;
    for (var j = 0u; j < ${KB}u; j++) {
      let key = kb + j;
      var sc = 0.0;
      for (var e = 0u; e < ${E4}u; e++) { sc += dot(q[e], Ks[j * ${E4}u + e]); }
      if (key >= kEnd || key > qpos) { sc = -1.0e30; }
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
    let oo = (i * p.c.z + h) * ${E4}u;
    let inv = 1.0 / l;
    for (var e = 0u; e < ${E4}u; e++) { O[oo + e] = acc[e] * inv; }
  }
}`;
};

// Decode attention, one query over the fp16 cache, split over chunks of 256 keys (HD threads), then combined.
// a = (heads, kv group, kv stride words, max chunks)  f.x = scale. Keys 0..ST[0].
const dattn1WGSL = (HD) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ST: array<u32>;
@group(0) @binding(2) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> KB: array<u32>;
@group(0) @binding(4) var<storage, read> VB: array<u32>;
@group(0) @binding(5) var<storage, read_write> PML: array<vec2<f32>>;
@group(0) @binding(6) var<storage, read_write> PA: array<f32>;
var<workgroup> sc: array<f32, 256>;
var<workgroup> red: array<f32, ${HD}>;
@compute @workgroup_size(${HD})
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let c = wg.x; let h = wg.y; let kvh = h / p.a.y; let ks = p.a.z;
  let nk = ST[0] + 1u;
  var mx = -1.0e30;
  for (var r = 0u; r < ${256 / HD}u; r++) {
    let key = c * 256u + li + ${HD}u * r;
    var s = -1.0e30;
    if (key < nk) {
      var a = 0.0;
      let w = key * ks + kvh * ${HD / 2}u;
      for (var e = 0u; e < ${HD / 4}u; e++) {
        a += dot(Q[h * ${HD / 4}u + e], vec4<f32>(unpack2x16float(KB[w + e * 2u]), unpack2x16float(KB[w + e * 2u + 1u])));
      }
      s = a * p.f.x;
    }
    sc[li + ${HD}u * r] = s;
    mx = max(mx, s);
  }
  red[li] = mx;
  workgroupBarrier();
  for (var st = ${HD / 2}u; st > 0u; st >>= 1u) { if (li < st) { red[li] = max(red[li], red[li + st]); } workgroupBarrier(); }
  let m = red[0];
  workgroupBarrier();
  var sum = 0.0;
  for (var r = 0u; r < ${256 / HD}u; r++) {
    let j = li + ${HD}u * r;
    let pj = select(0.0, exp(sc[j] - m), sc[j] > -1.0e29);
    sc[j] = pj; sum += pj;
  }
  red[li] = sum;
  workgroupBarrier();
  for (var st = ${HD / 2}u; st > 0u; st >>= 1u) { if (li < st) { red[li] += red[li + st]; } workgroupBarrier(); }
  let l = red[0];
  var acc = 0.0;
  let half = li % 2u;
  for (var j = 0u; j < 256u; j++) {
    let key = c * 256u + j;
    if (key < nk) { acc += sc[j] * unpack2x16float(VB[key * ks + kvh * ${HD / 2}u + li / 2u])[half]; }
  }
  let slot = h * p.a.w + c;
  if (li == 0u) { PML[slot] = vec2<f32>(m, l); }
  PA[slot * ${HD}u + li] = acc;
}`;
const dattn2WGSL = (HD) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ST: array<u32>;
@group(0) @binding(2) var<storage, read> PML: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read> PA: array<f32>;
@group(0) @binding(4) var<storage, read_write> O: array<f32>;
@compute @workgroup_size(${HD})
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let h = wg.x; let nc = ST[0] / 256u + 1u; let base = h * p.a.w;
  var M = -1.0e30;
  for (var c = 0u; c < nc; c++) { M = max(M, PML[base + c].x); }
  var L = 0.0; var A = 0.0;
  for (var c = 0u; c < nc; c++) {
    let ml = PML[base + c];
    let w = exp(ml.x - M);
    L += ml.y * w; A += PA[(base + c) * ${HD}u + li] * w;
  }
  O[h * ${HD}u + li] = A / L;
}`;

// Decoder RoPE (3-D M-RoPE, rotate-half) on q in place and on k, then k and v into the fp16 cache. Row t of the
// fused qkv buffer [T, (Hq + 2 Hkv) * HD] goes to cache slot b.x + t, or ST[0] when b.y = 1. Frequency i (of HD/2)
// takes its position from component 0 (t) for i < S0, 1 (h) for i < S1, else 2 (w): POS[(c.x + t) * 4 + comp], or
// ST[0] + delta (ST[3]) for every component when b.y = 1. CS rows: [cos (HD/2) | sin (HD/2)] per position.
// Each thread rotates dims 2j, 2j+1 and their partners 2j + HD/2, 2j + HD/2 + 1. a = (T, Hq, Hkv, 0)
// b = (slot0, use ST, cache stride words, 0)  c = (pos row offset, 0, 0, 0)
const ropekvWGSL = (HD, S0, S1) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> QKV: array<f32>;
@group(0) @binding(2) var<storage, read_write> KC: array<u32>;
@group(0) @binding(3) var<storage, read_write> VC: array<u32>;
@group(0) @binding(4) var<storage, read> CS: array<f32>;
@group(0) @binding(5) var<storage, read> ST: array<u32>;
@group(0) @binding(6) var<storage, read> POS: array<u32>;
const HD = ${HD}u; const H2 = ${HD / 2}u; const Q4 = ${HD / 4}u;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let Hq = p.a.y; let Hkv = p.a.z;
  let per = (Hq + 2u * Hkv) * Q4;
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= p.a.x * per) { return; }
  let t = i / per; let u = i % per;
  let hh = u / Q4; let j = u % Q4;
  var slot = p.b.x + t;
  var pt = 0u; var ph = 0u; var pw = 0u;
  if (p.b.y != 0u) {
    slot = ST[0];
    pt = u32(i32(ST[0]) + bitcast<i32>(ST[3])); ph = pt; pw = pt;
  } else {
    let r = (p.c.x + t) * 4u;
    pt = POS[r]; ph = POS[r + 1u]; pw = POS[r + 2u];
  }
  let ro = t * (Hq + 2u * Hkv) * HD;
  let ks = p.b.z;
  if (hh >= Hq + Hkv) {
    let vh = hh - Hq - Hkv;
    let vb = ro + (Hq + Hkv) * HD + vh * HD;
    VC[slot * ks + vh * H2 + j] = pack2x16float(vec2<f32>(QKV[vb + 2u * j], QKV[vb + 2u * j + 1u]));
    VC[slot * ks + vh * H2 + Q4 + j] = pack2x16float(vec2<f32>(QKV[vb + H2 + 2u * j], QKV[vb + H2 + 2u * j + 1u]));
    return;
  }
  let base = ro + hh * HD;
  var o0: array<f32, 2>; var o1: array<f32, 2>;
  for (var z = 0u; z < 2u; z++) {
    let d = 2u * j + z;
    var pos = pw;
    if (d < ${S0}u) { pos = pt; } else if (d < ${S1}u) { pos = ph; }
    let c = CS[pos * HD + d]; let s = CS[pos * HD + H2 + d];
    let x0 = QKV[base + d]; let x1 = QKV[base + d + H2];
    o0[z] = x0 * c - x1 * s;
    o1[z] = x1 * c + x0 * s;
  }
  if (hh < Hq) {
    QKV[base + 2u * j] = o0[0]; QKV[base + 2u * j + 1u] = o0[1];
    QKV[base + H2 + 2u * j] = o1[0]; QKV[base + H2 + 2u * j + 1u] = o1[1];
  } else {
    let kh = hh - Hq;
    KC[slot * ks + kh * H2 + j] = pack2x16float(vec2<f32>(o0[0], o0[1]));
    KC[slot * ks + kh * H2 + Q4 + j] = pack2x16float(vec2<f32>(o1[0], o1[1]));
  }
}`;

// Vision 2-D RoPE (rotate-half over head dim HD) on the q and k columns of the fused f32 qkv buffer [T, 3E], in
// place. VCS rows: [cos (HD/2) | sin (HD/2)] per patch. a = (T, heads, E, 0)
const vropeWGSL = (HD) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> X: array<f32>;
@group(0) @binding(2) var<storage, read> VCS: array<f32>;
const H2 = ${HD / 2}u;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let NH = p.a.y; let E = p.a.z;
  let per = 2u * NH * H2;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * per) { return; }
  let t = i / per; let u = i % per;
  let w = u / (NH * H2); let hh = (u / H2) % NH; let d = u % H2;
  let base = t * 3u * E + w * E + hh * ${HD}u;
  let c = VCS[t * ${HD}u + d]; let s = VCS[t * ${HD}u + H2 + d];
  let x0 = X[base + d]; let x1 = X[base + d + H2];
  X[base + d] = x0 * c - x1 * s;
  X[base + d + H2] = x1 * c + x0 * s;
}`;

// Y[t, e] += sum_j w[t, j] * PT[idx[t, j], e]: the learned position table resampled to the patch grid.
// IW[t * 8 + j] = idx (j < 4), IW[t * 8 + 4 + j] = weight bits. a = (T, E)
const VPOS = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> PT: array<f32>;
@group(0) @binding(2) var<storage, read> IW: array<u32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let E = p.a.y;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * E) { return; }
  let t = i / E; let e = i % E;
  var s = 0.0;
  for (var j = 0u; j < 4u; j++) { s += PT[IW[t * 8u + j] * E + e] * bitcast<f32>(IW[t * 8u + 4u + j]); }
  Y[i] = Y[i] + s;
}`;

// 2 x 2 patch merge for the projector: X [gh * gw, E] -> Y [(gh/2) * (gw/2), 4E], inner order (dy, dx).
// a = (rows out, E, gw, 0)
const MERGE = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> X: array<f32>;
@group(0) @binding(2) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let E = p.a.y; let gw = p.a.z; let F = 4u * E;
  let o = gid.x + gid.y * 65535u * 256u;
  if (o >= p.a.x * F) { return; }
  let r = o / F; let f = o % F;
  let bw = gw / 2u;
  let by = r / bw; let bx = r % bw;
  let q = f / E; let e = f % E;
  Y[o] = X[((2u * by + q / 2u) * gw + 2u * bx + q % 2u) * E + e];
}`;

// Decoder input rows: Y[t] = image feature row, or token table row. MAP[t] = id, or 0x80000000 | image row.
// a = (T, H, map offset, use ST). Table formats: t4 (codes, fp16 scale per 32), i8 (codes, f32 row scale), bf16.
const embedWGSL = (fmt) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> MAP: array<u32>;
@group(0) @binding(2) var<storage, read> IMG: array<f32>;
@group(0) @binding(3) var<storage, read> TB: array<u32>;
@group(0) @binding(4) var<storage, read> TS: array<${fmt === "i8" ? "f32" : "u32"}>;
@group(0) @binding(5) var<storage, read> ST: array<u32>;
@group(0) @binding(6) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let H = p.a.y;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * H) { return; }
  let t = i / H; let h = i % H;
  var id = 0u;
  if (p.a.w != 0u) { id = ST[1]; } else { id = MAP[p.a.z + t]; }
  var v = 0.0;
  if ((id & 0x80000000u) != 0u) {
    v = IMG[(id & 0x7fffffffu) * H + h];
  } else {
    ${fmt === "t4" ? `let w = TB[id * (H / 8u) + h / 8u];
    let code = (w >> (4u * (h % 8u))) & 15u;
    let si = id * (H / 32u) + h / 32u;
    v = (f32(code) - 8.0) * unpack2x16float(TS[si / 2u])[si % 2u];`
    : fmt === "i8" ? `v = i8x4(TB[(id * H + h) / 4u])[h % 4u] * TS[id];`
    : `v = bf2(TB[(id * H + h) / 2u])[h % 2u]; _ = TS[0];`}
  }
  Y[t * H + h] = v;
}`;

// H[t, n] = silu(GU[t, n]) * GU[t, N + n]. a = (T, N)
const SILUMUL = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> GU: array<f32>;
@group(0) @binding(2) var<storage, read_write> Y: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let N = p.a.y;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * N) { return; }
  let t = i / N; let n = i % N;
  Y[i] = silu(GU[t * 2u * N + n]) * GU[t * 2u * N + N + n];
}`;

const FIXED = { argmax1: ARGMAX1, argmax2: ARGMAX2, norm: NORM, vpos: VPOS, merge: MERGE, silumul: SILUMUL };

// --- host helpers ------------------------------------------------------------------------------------
// cos | sin rows (HD/2 each) for positions 0..n-1 of inverse frequencies inv, in float32 as transformers computes.
function ropeRows(n, inv) {
  const half = inv.length, out = new Float32Array(n * 2 * half);
  for (let p = 0; p < n; p++) for (let i = 0; i < half; i++) {
    const a = Math.fround(p * inv[i]);
    out[p * 2 * half + i] = Math.cos(a); out[p * 2 * half + half + i] = Math.sin(a);
  }
  return out;
}
const invFreq = (theta, dim, count) => Float32Array.from({ length: count }, (_, i) => Math.fround(1 / Math.fround(Math.pow(theta, Math.fround(Math.fround(2 * i) / dim)))));

// Vision: per patch (raster order over gh x gw), the 2-D RoPE rows and the bilinear taps into the side x side table.
export function visionTables(gh, gw, side, HD, theta) {
  const q = HD / 4, inv = invFreq(theta, HD / 2, q);   // spatial_dim = HD/2, arange(0, HD/2, 2) / (HD/2)
  const T = gh * gw, cs = new Float32Array(T * HD), iw = new Uint32Array(T * 8), f = new Float32Array(1), fu = new Uint32Array(f.buffer);
  const taps = (idx, size) => {   // _interpolation_axis_taps_weights, bilinear, align_corners=False, border
    const src = Math.fround(Math.fround(Math.fround(idx + 0.5) * side) / size - 0.5), fl = Math.floor(src);
    return [0, 1].map((o) => [Math.min(side - 1, Math.max(0, fl + o)), Math.max(0, Math.fround(1 - Math.abs(Math.fround(src - fl - o))))]);
  };
  const th = Array.from({ length: gh }, (_, r) => taps(r, gh)), tw = Array.from({ length: gw }, (_, c) => taps(c, gw));
  for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
    const t = r * gw + c, o = t * HD;
    for (let i = 0; i < q; i++) {
      const ah = Math.fround(r * inv[i]), aw = Math.fround(c * inv[i]);
      cs[o + i] = Math.cos(ah); cs[o + q + i] = Math.cos(aw);
      cs[o + 2 * q + i] = Math.sin(ah); cs[o + 3 * q + i] = Math.sin(aw);
    }
    let j = 0;
    for (const [hi, hw] of th[r]) for (const [wi, ww] of tw[c]) {
      iw[t * 8 + j] = hi * side + wi;
      f[0] = Math.fround(hw * ww); iw[t * 8 + 4 + j] = fu[0];
      j++;
    }
  }
  return { cs, iw };
}

const U = () => GPUBufferUsage;

export class PaddleVL {
  // base: the pack directory URL (manifest.json, vocab.json, weight shards). opts.onProgress(loaded, total);
  // opts.cache: a Cache Storage name to keep the shards in (default "paddleocr-vl-pack"; false to skip).
  static async load(device, base, opts = {}) {
    const manifest = await (await fetch(base + "manifest.json", { cache: "no-cache" })).json();
    if (manifest.format !== "paddleocr-vl-pack/1") throw new Error("not a paddleocr-vl-pack/1 manifest");
    const vocabP = opts.vocabData ? Promise.resolve(opts.vocabData) : fetch(opts.vocab || base + "vocab.json").then((r) => r.json());
    const m = new PaddleVL(device, manifest, opts);
    const shards = manifest.shards || [{ file: "weights.bin", offset: 0, bytes: manifest.bytes }];
    const total = shards.reduce((n, s) => n + s.bytes, 0);
    let cache = null;
    if (opts.cache !== false && typeof caches !== "undefined") { try { cache = await caches.open(opts.cache || "paddleocr-vl-pack"); } catch (e) { cache = null; } }
    const counts = new Map();
    const report = () => { if (opts.onProgress) opts.onProgress([...counts.values()].reduce((a, b) => a + b, 0), total); };
    const fetchShard = async (s) => {
      const url = new URL(base + s.file, location.href).href;
      let res = null;
      if (cache) { try { res = await cache.match(url); } catch (e) { res = null; } }
      const hit = !!res;
      if (!res) {
        res = await fetch(url, { signal: opts.signal });
        if (!res.ok) throw new Error(s.file + ": HTTP " + res.status);
        if (cache) { try { await cache.put(url, res.clone()); } catch (e) { /* quota: keep going uncached */ } }
      }
      if (!s.gzip && s.bytes > 256e6) {   // the unsharded local pack: stream tensor by tensor
        await m._ingestStream(res.body, s.offset, (n) => { counts.set(s.file, n); report(); });
        return;
      }
      const buf = new Uint8Array(s.bytes);
      let at = 0, gz = null;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (at + value.length > s.bytes || gz) { (gz || (gz = [])).push(value); continue; }   // a host that sent the gzip bytes undecoded
        buf.set(value, at); at += value.length;
        counts.set(s.file, at); report();
      }
      let bytes = buf;
      if (gz || (at !== s.bytes && buf[0] === 0x1f && buf[1] === 0x8b)) {
        const raw = new Blob([buf.subarray(0, at), ...(gz || [])]);
        bytes = new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      }
      if (bytes.length !== s.bytes) throw new Error(`${s.file}: ${bytes.length} bytes, expected ${s.bytes}${hit ? " (cached)" : ""}`);
      counts.set(s.file, s.bytes); report();
      m._ingest(bytes, s.offset);
    };
    let next = 0;
    const par = Math.min(opts.parallel ?? 3, shards.length);
    try { await Promise.all(Array.from({ length: par }, async () => { while (next < shards.length) await fetchShard(shards[next++]); })); }
    catch (e) { next = shards.length; m.destroy(); throw e; }
    m.vocab = await vocabP;
    m._build();
    return m;
  }

  constructor(device, manifest, opts = {}) {
    this.dev = device;
    this.m = manifest;
    this.opts = opts;
    this.cfg = manifest.config;
    this.pipes = {};
    this.owned = [];
    this.gpu = new Map();   // tensor offset -> GPU buffer
    this.cpu = new Map();   // tensor offset -> bytes, for small float32 tensors
    this.tensors = [];
    const walk = (o) => {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === "object") { if ("offset" in o && "length" in o) this.tensors.push(o); else Object.values(o).forEach(walk); }
    };
    walk({ v: manifest.vision, p: manifest.projector, d: manifest.decoder });
    this.tensors.sort((a, b) => a.offset - b.offset);
  }

  // Upload every tensor inside bytes (which start at byte offset base of the weight file).
  _ingest(bytes, base) {
    for (const t of this.tensors) {
      if (t.offset < base || t.offset + t.length > base + bytes.length) continue;
      const v = bytes.subarray(t.offset - base, t.offset - base + t.length);
      this.gpu.set(t.offset, this._own(this._data(v, "w" + t.offset)));
    }
  }

  // An unsharded weights.bin: read the stream and upload each tensor as soon as its bytes are in.
  async _ingestStream(body, base, progress) {
    const reader = body.getReader();
    let ti = 0, at = base, cur = null, fill = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let o = 0;
      while (o < value.length) {
        while (ti < this.tensors.length && this.tensors[ti].offset + this.tensors[ti].length <= at) ti++;
        const t = this.tensors[ti];
        if (!t) { at += value.length - o; o = value.length; break; }
        if (at < t.offset) { const skip = Math.min(t.offset - at, value.length - o); at += skip; o += skip; continue; }
        if (!cur) { cur = new Uint8Array(t.length); fill = 0; }
        const n = Math.min(t.length - fill, value.length - o);
        cur.set(value.subarray(o, o + n), fill);
        fill += n; o += n; at += n;
        if (fill === t.length) { this.gpu.set(t.offset, this._own(this._data(cur, "w" + t.offset))); cur = null; ti++; }
      }
      progress(at - base);
    }
  }

  // --- buffers and pipelines ---
  _buf(bytes, label) {
    return this.dev.createBuffer({ label, size: Math.max(16, Math.ceil(bytes / 4) * 4), usage: U().STORAGE | U().COPY_SRC | U().COPY_DST });
  }
  _own(b) { this.owned.push(b); return b; }
  _data(view, label) {
    const u8 = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    const b = this.dev.createBuffer({ label, size: Math.max(16, Math.ceil(u8.byteLength / 4) * 4), usage: U().STORAGE | U().COPY_DST, mappedAtCreation: true });
    new Uint8Array(b.getMappedRange()).set(u8);
    b.unmap();
    return b;
  }
  _pipe(name, make) {
    if (!this.pipes[name]) {
      const code = make ? make() : FIXED[name];
      const module = this.dev.createShaderModule({ code, label: name });
      this.pipes[name] = this.dev.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" }, label: name });
    }
    return this.pipes[name];
  }

  // A recorded dispatch: { pipe, group, x, y }. params = { a, b, c, f }.
  _step(name, make, params, bufs, x, y = 1, list = this.list) {
    const pipe = this._pipe(name, make);
    const u = new ArrayBuffer(64), u32 = new Uint32Array(u), f32 = new Float32Array(u);
    u32.set(params.a || [], 0); u32.set(params.b || [], 4); u32.set(params.c || [], 8); f32.set(params.f || [], 12);
    const ub = this.dev.createBuffer({ size: 64, usage: U().UNIFORM, mappedAtCreation: true });
    new Uint8Array(ub.getMappedRange()).set(new Uint8Array(u));
    ub.unmap();
    (list.uniforms || (list.uniforms = [])).push(ub);
    const entries = [{ binding: 0, resource: { buffer: ub } }, ...bufs.map((b, i) => ({ binding: i + 1, resource: { buffer: b } }))];
    const st = { pipe, group: this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }), x, y };
    list.push(st);
    return st;
  }
  _grid(threads, wg) {
    const g = Math.ceil(threads / wg);
    return g <= 65535 ? [g, 1] : [65535, Math.ceil(g / 65535)];
  }
  _run(list, enc) {
    const pass = enc.beginComputePass();
    for (const s of list) { pass.setPipeline(s.pipe); pass.setBindGroup(0, s.group); pass.dispatchWorkgroups(s.x, s.y); }
    pass.end();
  }
  _free(list) { for (const u of list.uniforms || []) u.destroy(); list.length = 0; list.uniforms = []; }
  async _submit(list) {
    const enc = this.dev.createCommandEncoder();
    this._run(list, enc);
    this.dev.queue.submit([enc.finish()]);
    await this.dev.queue.onSubmittedWorkDone();
    this._free(list);
  }

  _build() {
    const m = this.m;
    const get = (r) => { const b = this.gpu.get(r.offset); if (!b) throw new Error("tensor at " + r.offset + " was not loaded"); return b; };
    const vec = (r) => { if (r.dtype !== "float32") throw new Error("vector tensors are float32"); return get(r); };
    this.zero = this._own(this._buf(16, "zero"));
    const mat = (r) => ({ fmt: r.fmt, N: r.N, K: r.K, G: r.G || 0, W: get(r.w), S: r.s ? get(r.s) : this.zero, B: r.b ? vec(r.b) : null });
    const ln = (r) => ({ G: vec(r.w), B: r.b ? vec(r.b) : null });
    const v = m.vision;
    this.vis = { patch: mat(v.patch), pos: vec(v.pos), post: ln(v.post),
      layers: v.layers.map((L) => ({ ln1: ln(L.ln1), ln2: ln(L.ln2), qkv: mat(L.qkv), o: mat(L.o), fc1: mat(L.fc1), fc2: mat(L.fc2) })) };
    const P = m.projector;
    this.prj = { ln: ln(P.ln), l1: mat(P.l1), l2: mat(P.l2) };
    const d = m.decoder;
    this.dec = { norm: vec(d.norm), head: mat(d.head), layers: d.layers.map((L) => ({ ln1: vec(L.ln1), ln2: vec(L.ln2),
      qkv: mat(L.qkv), o: mat(L.o), gu: mat(L.gu), down: mat(L.down) })) };
    const t = d.table;
    this.table = { fmt: t.fmt, V: t.V, H: t.H,
      TB: get(t.fmt === "t4" ? t.codes : t.w), TS: t.fmt === "t4" ? get(t.scales) : t.fmt === "i8" ? get(t.s) : this.zero };
    this.bytes = this.tensors.reduce((n, x) => n + x.length, 0);
    this.cpu.clear();
  }

  // --- recording helpers ---
  _mm(w, X, Y, T, { xrow = 0, yrow = 0, act = 0, acc = false, alpha = 1, list } = {}) {
    const bias = !!w.B;
    this._step(`mm_${w.fmt}_${+bias}${act}${+acc}`, () => mmWGSL(w.fmt, bias, act, acc), { a: [T, w.K, w.N], b: [xrow, yrow], c: [w.G], f: [alpha] },
      [w.W, w.S, w.B || this.zero, X, Y], w.N / MMW, Math.ceil(T / MMW), list);
  }
  _mv(w, X, Y, { acc = false, alpha = 1, glu = false, list } = {}) {
    const bias = !!w.B, N = glu ? w.N / 2 : w.N, [x, y] = this._grid(N, 8);
    this._step(`mv_${w.fmt}_${+bias}${+acc}${+glu}`, () => mvWGSL(w.fmt, bias, acc, glu), { a: [N, w.K], c: [w.G], f: [alpha] },
      [w.W, w.S, w.B || this.zero, X, Y], x, y, list);
  }
  _norm(n, X, Y, rows, D, eps, { ln = true, xrow = 0, yrow = 0, list } = {}) {
    const fl = (ln ? 1 : 0) | (n.B ? 2 : 0);
    const [x, y] = this._grid(rows, 1);
    this._step("norm", null, { a: [D, rows, fl], b: [xrow, yrow], f: [eps] }, [n.G, n.B || this.zero, X, Y], x, y, list);
  }
  _elem(name, threads, params, bufs, list, make = null, wg = 256) {
    const [x, y] = this._grid(threads, wg);
    this._step(name, make, params, bufs, x, y, list);
  }

  // --- vision ---
  // pre: preprocess.js result { gh, gw, pixels: Float32Array [gh * gw, K] }. opts.layersPerSubmit (4), onProgress.
  // The image features stay on the GPU for generate(). Returns { tokens, ms }.
  async vision(pre, opts = {}) {
    const t0 = performance.now();
    this._dropPage();
    const vc = this.cfg.vision_config, E = vc.hidden_size, NH = vc.num_attention_heads, HD = E / NH, I = this.vis.layers[0].fc1.N;
    const T = pre.gh * pre.gw, Kp = this.vis.patch.K, side = Math.round(Math.sqrt(this.m.vision.pos.dims[0]));
    if (pre.pixels.length !== T * Kp) throw new Error(`pixels: ${pre.pixels.length} values, expected ${T} x ${Kp}`);
    const theta = (vc.rope_parameters && vc.rope_parameters.rope_theta) || vc.rope_theta || 10000;
    const tabs = visionTables(pre.gh, pre.gw, side, HD, theta);
    const tmp = [];
    const B = (n, label) => { const b = this._buf(n * 4, label); tmp.push(b); return b; };
    const Dm = 4 * E, R = T / 4, D = this.cfg.hidden_size;
    const b = { px: this._data(pre.pixels, "px"), cs: this._data(tabs.cs, "vcs"), iw: this._data(tabs.iw, "viw"),
      x: B(T * E, "x"), xn: B(T * E, "xn"), qkv: B(Math.max(T * 3 * E, R * Dm), "qkv"), att: B(T * E, "att"), h: B(Math.max(T * I, R * Dm), "h") };
    tmp.push(b.px, b.cs, b.iw);
    const img = this._buf(R * D * 4, "img");
    const page = this.page = { tokens: R, img, owned: [img], gh: pre.gh, gw: pre.gw };
    const list = this.list = [];
    const eps = vc.layer_norm_eps, per = opts.layersPerSubmit ?? 4;
    this._mm(this.vis.patch, b.px, b.x, T);
    this._elem("vpos", T * E, { a: [T, E] }, [this.vis.pos, b.iw, b.x]);
    if (opts.keep) { await this._submit(list); this.emb = await this._read(b.x, T * E); }
    const nl = this.vis.layers.length;
    for (let li = 0; li < nl; li++) {
      const Ly = this.vis.layers[li];
      this._norm(Ly.ln1, b.x, b.xn, T, E, eps);
      this._mm(Ly.qkv, b.xn, b.qkv, T);
      this._elem("vrope", T * 2 * NH * HD / 2, { a: [T, NH, E] }, [b.qkv, b.cs], list, () => vropeWGSL(HD));
      this._step(`attn_f32_${HD}`, () => attnWGSL("f32", HD, 16), { a: [T, 3 * E, 0, 1], b: [E, 2 * E, 3 * E], c: [0, T, NH], f: [HD ** -0.5] },
        [b.qkv, b.qkv, b.qkv, b.att], Math.ceil(T / 64), NH);
      this._mm(Ly.o, b.att, b.x, T, { acc: true });
      this._norm(Ly.ln2, b.x, b.xn, T, E, eps);
      this._mm(Ly.fc1, b.xn, b.h, T, { act: 1 });
      this._mm(Ly.fc2, b.h, b.x, T, { acc: true });
      if (opts.keep && li === 0) { await this._submit(list); this.l0 = await this._read(b.x, T * E); }
      if ((li + 1) % per === 0 || li === nl - 1) {
        await this._submit(list);
        if (opts.onProgress) opts.onProgress(li + 1, nl);
        if (opts.signal?.aborted) throw new Error("stopped");
      }
    }
    this._norm(this.vis.post, b.x, b.xn, T, E, eps);
    // projector: LayerNorm, 2 x 2 merge, linear_1 + GELU, linear_2
    this._norm(this.prj.ln, b.xn, b.att, T, E, 1e-5);
    this._elem("merge", R * Dm, { a: [R, E, pre.gw] }, [b.att, b.h]);
    this._mm(this.prj.l1, b.h, b.qkv, R, { act: 2 });
    this._mm(this.prj.l2, b.qkv, img, R);
    await this._submit(list);
    if (opts.keep) this.visBufs = b;   // parity checks read the activations
    else for (const x of tmp) x.destroy();
    page.visionMs = performance.now() - t0;
    return { tokens: R, ms: page.visionMs };
  }

  _dropPage() {
    if (this.page) for (const b of this.page.owned) b.destroy();
    if (this.gen) for (const b of this.gen.owned) b.destroy();
    this.page = null; this.gen = null;
  }

  async _read(buf, floats, offset = 0, type = Float32Array) {
    const rb = this.dev.createBuffer({ size: floats * 4, usage: U().MAP_READ | U().COPY_DST });
    const enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(buf, offset, rb, 0, floats * 4);
    this.dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new type(rb.getMappedRange().slice(0));
    rb.unmap(); rb.destroy();
    return out;
  }

  // --- decoder ---
  // pr: prompt() result { map, pos, delta }. opts: maxNew (2048), chunk (256), onTokens(allIds, newIds), signal,
  // perSubmit (16), stopOnLoop (true), prefillOnly. Returns { ids, reason, prefillMs, decodeMs, promptTokens }.
  async generate(pr, opts = {}) {
    if (!this.page) throw new Error("run vision() first");
    const tc = this.cfg, D = tc.hidden_size, Hq = tc.num_attention_heads, Hkv = tc.num_key_value_heads, hd = tc.head_dim;
    const map = pr.map, Pn = map.length, maxNew = opts.maxNew ?? 2048, C = opts.chunk ?? 256, eos = 2;
    const ctx = Pn + maxNew + 1, kvw = Hkv * hd / 2;   // cache words per position
    const sec = (tc.rope_scaling && tc.rope_scaling.mrope_section) || [16, 24, 24];
    if (this.gen) for (const b of this.gen.owned) b.destroy();
    const own = [];
    const B = (bytes, label) => { const b = this._buf(bytes, label); own.push(b); return b; };
    const g = this.gen = { owned: own };
    const kv = this.dec.layers.map((_, i) => ({ K: B(ctx * kvw * 4, "k" + i), V: B(ctx * kvw * 4, "v" + i) }));
    const theta = (tc.rope_parameters && tc.rope_parameters.rope_theta) || tc.rope_theta;
    const cs = this._data(ropeRows(ctx + Math.max(0, pr.delta), invFreq(theta, hd, hd / 2)), "rope"); own.push(cs);
    const mapb = this._data(map, "map"); own.push(mapb);
    const posb = this._data(pr.pos, "pos"); own.push(posb);
    const qkvN = (Hq + 2 * Hkv) * hd, I = tc.intermediate_size, V = this.dec.head.N;
    const x = B(C * D * 4, "dx"), xn = B(C * D * 4, "dxn"), qkv = B(C * qkvN * 4, "dqkv"), att = B(C * Hq * hd * 4, "datt"),
      gu = B(C * 2 * I * 4, "dgu"), hh = B(C * I * 4, "dhh"), logits = B(V * 4, "logits");
    const NP = 256, part = B(NP * 8, "part"), st = B(16, "state"), out = B((maxNew + 64) * 4, "out");
    const maxC = Math.ceil(ctx / 256), pml = B(Hq * maxC * 8, "pml"), pa = B(Hq * maxC * hd * 4, "pa");
    const scale = hd ** -0.5, eps = tc.rms_norm_eps, tb = this.table, img = this.page.img;
    const ropeName = `ropekv_${hd}`, ropeMake = () => ropekvWGSL(hd, sec[0], sec[0] + sec[1]);
    const head = (list) => {
      this._mv(this.dec.head, xn, logits, { list });
      this._step("argmax1", null, { a: [V, NP] }, [logits, part], NP, 1, list);
      this._step("argmax2", null, { a: [V, NP, maxNew + 64] }, [part, st, out], 1, 1, list);
    };
    const t0 = performance.now();
    this.dev.queue.writeBuffer(st, 0, new Int32Array([Pn - 1, 0, 0, pr.delta]));
    const list = this.list = [];
    for (let c0 = 0; c0 < Pn; c0 += C) {
      const T = Math.min(C, Pn - c0);
      this._elem("embed_" + tb.fmt, T * D, { a: [T, D, c0, 0] }, [mapb, img, tb.TB, tb.TS, st, x], list, () => embedWGSL(tb.fmt));
      this.dec.layers.forEach((Ly, li) => {
        this._norm({ G: Ly.ln1 }, x, xn, T, D, eps, { ln: false });
        this._mm(Ly.qkv, xn, qkv, T);
        this._elem(ropeName, T * (Hq + 2 * Hkv) * hd / 4, { a: [T, Hq, Hkv], b: [c0, 0, kvw], c: [c0] }, [qkv, kv[li].K, kv[li].V, cs, st, posb], list, ropeMake, 64);
        this._step(`attn_f16_${hd}`, () => attnWGSL("f16", hd, 8), { a: [T, qkvN, 0, Hq / Hkv], b: [0, 0, kvw], c: [c0, 0, Hq], f: [scale] },
          [qkv, kv[li].K, kv[li].V, att], Math.ceil(T / 64), Hq);
        this._mm(Ly.o, att, x, T, { acc: true });
        this._norm({ G: Ly.ln2 }, x, xn, T, D, eps, { ln: false });
        this._mm(Ly.gu, xn, gu, T);
        this._elem("silumul", T * I, { a: [T, I] }, [gu, hh]);
        this._mm(Ly.down, hh, x, T, { acc: true });
      });
      if (c0 + T >= Pn) {
        this._norm({ G: this.dec.norm }, x, xn, 1, D, eps, { ln: false, xrow: T - 1 });
        head(list);
      }
      await this._submit(list);
      if (opts.onPrefill) opts.onPrefill(c0 + T, Pn);
      if (opts.signal?.aborted) return { ids: [], reason: "stopped", promptTokens: Pn, prefillMs: performance.now() - t0, decodeMs: 0 };
    }
    const prefillMs = performance.now() - t0;
    g.logits = logits; g.state = st; g.out = out;
    if (opts.prefillOnly) return { ids: [], reason: "prefill", prefillMs, decodeMs: 0, promptTokens: Pn };
    // decode: one recorded chain per token; dattn1's grid is set per step from the known position
    const dec = [];
    this._elem("embed_" + tb.fmt, D, { a: [1, D, 0, 1] }, [mapb, img, tb.TB, tb.TS, st, x], dec, () => embedWGSL(tb.fmt));
    const att1 = [];
    this.dec.layers.forEach((Ly, li) => {
      this._norm({ G: Ly.ln1 }, x, xn, 1, D, eps, { ln: false, list: dec });
      this._mv(Ly.qkv, xn, qkv, { list: dec });
      this._elem(ropeName, (Hq + 2 * Hkv) * hd / 4, { a: [1, Hq, Hkv], b: [0, 1, kvw] }, [qkv, kv[li].K, kv[li].V, cs, st, posb], dec, ropeMake, 64);
      att1.push(this._step(`dattn1_${hd}`, () => dattn1WGSL(hd), { a: [Hq, Hq / Hkv, kvw, maxC], f: [scale] }, [st, qkv, kv[li].K, kv[li].V, pml, pa], 1, Hq, dec));
      this._step(`dattn2_${hd}`, () => dattn2WGSL(hd), { a: [Hq, 0, 0, maxC] }, [st, pml, pa, att], Hq, 1, dec);
      this._mv(Ly.o, att, x, { acc: true, list: dec });
      this._norm({ G: Ly.ln2 }, x, xn, 1, D, eps, { ln: false, list: dec });
      this._mv(Ly.gu, xn, hh, { glu: true, list: dec });
      this._mv(Ly.down, hh, x, { acc: true, list: dec });
    });
    this._norm({ G: this.dec.norm }, x, xn, 1, D, eps, { ln: false, list: dec });
    head(dec);
    const per = opts.perSubmit ?? 16;
    const reads = [0, 1].map(() => this.dev.createBuffer({ size: (per + 4) * 4 + 16, usage: U().MAP_READ | U().COPY_DST }));
    const ids = [];
    let pos = Pn, produced = 1, reason = "length";   // tokens in OUT after prefill: 1
    const t1 = performance.now();
    const first = await this._read(out, 1, 0, Uint32Array);
    ids.push(first[0]);
    if (opts.onTokens) opts.onTokens(ids, [first[0]]);
    if (first[0] === eos) reason = "eos";
    const enqueue = (k, slot) => {
      const enc = this.dev.createCommandEncoder();
      const pass = enc.beginComputePass();
      for (let s = 0; s < k; s++) {
        for (const a of att1) a.x = Math.floor((pos + s) / 256) + 1;
        for (const d of dec) { pass.setPipeline(d.pipe); pass.setBindGroup(0, d.group); pass.dispatchWorkgroups(d.x, d.y); }
      }
      pass.end();
      enc.copyBufferToBuffer(out, produced * 4, reads[slot], 0, k * 4);
      this.dev.queue.submit([enc.finish()]);
      const from = produced;
      pos += k; produced += k;
      return { slot, k, from };
    };
    const inflight = [];
    let stop = reason === "eos";
    while (!stop) {
      while (inflight.length < 2 && produced < maxNew && pos < ctx - 1) {
        const k = Math.min(per, maxNew - produced, ctx - 1 - pos);
        if (k <= 0) break;
        inflight.push(enqueue(k, inflight.length ? 1 - inflight[inflight.length - 1].slot : 0));
      }
      if (!inflight.length) break;
      const job = inflight.shift();
      const rb = reads[job.slot];
      await rb.mapAsync(GPUMapMode.READ, 0, job.k * 4);
      const got = Array.from(new Uint32Array(rb.getMappedRange(0, job.k * 4).slice(0)));
      rb.unmap();
      const fresh = [];
      for (const t of got) {
        if (stop) break;
        ids.push(t); fresh.push(t);
        if (t === eos) { reason = "eos"; stop = true; }
      }
      if (opts.onTokens && fresh.length) opts.onTokens(ids, fresh);
      if (!stop && opts.stopOnLoop !== false && loops(ids)) { reason = "repetition"; stop = true; }
      if (!stop && opts.signal?.aborted) { reason = "stopped"; stop = true; }
      if (!stop && produced >= maxNew && !inflight.length) stop = true;
    }
    for (const j of inflight) { await reads[j.slot].mapAsync(GPUMapMode.READ); reads[j.slot].unmap(); }
    reads.forEach((r) => r.destroy());
    this._free(dec);
    const decodeMs = performance.now() - t1;
    if (ids[ids.length - 1] === eos) ids.pop();
    return { ids, reason, prefillMs, decodeMs, promptTokens: Pn };
  }

  // Debugging: read floats from a page / generation buffer.
  probe(buf, floats, offset = 0) { return this._read(buf, floats, offset); }

  destroy() {
    this._dropPage();
    for (const b of this.owned) b.destroy();
    this.owned = [];
  }
}

// --- prompt ------------------------------------------------------------------------------------------
// Token ids of the chat template with the image block expanded, the decoder's embedding map and the 3-D rope
// positions (get_rope_index): text tokens count up on all three axes; image token (r, c) of a gh/2 x gw/2 grid sits
// at (s, s + r, s + c) where s is the position after the text before it; the text after the image starts at
// s + max(gh, gw) / 2.
export const TASKS = {
  ocr: [93972, 2497, 93963], table: [2567, 93514, 93963], formula: [59352, 93514, 93963], chart: [17720, 93514, 93963],
  spotting: [4844, 31422, 93963], seal: [1244, 286, 93514, 93963],
};
const PREFIX = [100273, 2969, 93963, 93919, 101305], IMAGE = 100295, IMAGE_END = 101306, SUFFIX = [23, 92267, 93963, 23];
export function prompt(gh, gw, task = "ocr") {
  const rh = gh / 2, rw = gw / 2, n = rh * rw;
  const ids = [...PREFIX, ...Array(n).fill(IMAGE), IMAGE_END, ...TASKS[task], ...SUFFIX];
  const map = Uint32Array.from(ids), pos = new Uint32Array(ids.length * 4);
  let row = 0;
  for (let t = 0; t < ids.length; t++) if (ids[t] === IMAGE) map[t] = (0x80000000 | row++) >>> 0;
  const s = PREFIX.length;
  for (let t = 0; t < s; t++) pos.set([t, t, t], t * 4);
  for (let r = 0; r < rh; r++) for (let c = 0; c < rw; c++) pos.set([s, s + r, s + c], (s + r * rw + c) * 4);
  let p = s + Math.max(rh, rw);
  for (let t = s + n; t < ids.length; t++, p++) pos.set([p, p, p], t * 4);
  return { ids, map, pos, delta: p - ids.length };
}

// A cycle of period p <= 80 tokens repeated over the last max(400, 12 p) tokens.
export function loops(ids) {
  const n = ids.length;
  if (n < 400) return false;
  for (let p = 1; p <= 80; p++) {
    const span = Math.max(400, 12 * p);
    if (n < span + p) continue;
    let ok = true;
    for (let i = n - span; i < n; i++) if (ids[i] !== ids[i - p]) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}
