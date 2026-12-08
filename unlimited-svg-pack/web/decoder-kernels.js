// WGSL kernels of the Unlimited-SVG decoder (web/decoder.js): a DeepSeek-V2-style mixture-of-experts language model
// with a KV cache. Every kernel takes one uniform (binding 0) and storage buffers from binding 1 up.
//
// Weights stay in their packed format on the GPU. A matrix is two buffers, codes W and scales S:
//   q4    4-bit codes, two per byte, low nibble = even column, value = (code - 8) * scale, one fp16 scale per G
//         columns of a row (G a multiple of 32)
//   i8    int8 codes, one f32 scale per row
//   bf16  the exact bf16 values
// weightFns() emits the accessors a kernel uses for one matrix, so a kernel can bind several matrices in different
// formats (the expert stack and the shared expert, say).
//
// Decode (one token per chain of dispatches, nothing read back):
//   mv        Y[n] (+)= dot(W[n], x), or the SwiGLU pair silu(dot(W[n], x)) * dot(W[n + N], x)
//   mvqkv     the fused q|k|v matvec with RoPE in its epilogue: q stays f32, k and v go to the fp16 cache
//   dattn1/2  attention of one query over the cache, split over chunks of 256 keys and then combined
//   route     RMS norm + router matvec + softmax + top-k in one workgroup: expert ids and weights into SEL
//   moegu     gate|up matvec of the selected experts (rows SEL[k] * 2I of the expert stack) and of the shared expert
//   moedown   down matvec of the selected experts and the shared expert, routing-weighted, added to the residual
//   sample    greedy argmax or temperature / top-k sampling over the logits, and the next token's embedding row
// Prefill (many tokens):
//   embed, norm, mm (64 x 64 tiled matmul, optionally SwiGLU-fused and/or grouped by expert), ropekv, attn (causal
//   flash attention over the fp16 cache), route (per token), plan (per-expert row lists and the tile list), combine.

export const HEAD = /* wgsl */ `
struct P { a: vec4<u32>, b: vec4<u32>, c: vec4<u32>, f: vec4<f32> }
@group(0) @binding(0) var<uniform> p: P;
fn silu(x: f32) -> f32 { return x / (1.0 + exp(-x)); }
fn nib4(w: u32) -> vec4<f32> { return vec4<f32>((vec4<u32>(w) >> vec4<u32>(0u, 4u, 8u, 12u)) & vec4<u32>(15u)) - 8.0; }
fn i8x4(w: u32) -> vec4<f32> {
  let i = bitcast<i32>(w);
  return vec4<f32>(vec4<i32>((i << 24u) >> 24u, (i << 16u) >> 24u, (i << 8u) >> 24u, i >> 24u));
}
fn bf2(w: u32) -> vec2<f32> { return vec2<f32>(bitcast<f32>(w << 16u), bitcast<f32>(w & 0xffff0000u)); }
`;

// Element type of the scale buffer per format (bf16 has none; a 16-byte dummy is bound).
export const STYPE = { q4: "u32", i8: "f32", bf16: "u32" };
// Bytes of codes per weight, for sizing checks.
export const CODE_BYTES = { q4: 0.5, i8: 1, bf16: 2 };

// Accessors for the matrix bound as W (codes) and S (scales), with the activations it multiplies bound as X
// (array<vec4<f32>>); t prefixes the function names.
//   t_dot(row, g, ng, xo)  sum over the 32 columns of group g: W[row, 32 g + j] * X[4 xo + 32 g + j]; ng = K / 32
//   t_ld(row, k, K)        the 4 weights W[row, k .. k + 3], k a multiple of 4
//   t_rs(row)              the factor both still need (the i8 row scale; 1 otherwise)
export function weightFns(fmt, t, W, S, X, G = 32) {
  if (fmt === "q4") {
    if (G % 32) throw new Error(`q4 group ${G} is not a multiple of 32`);
    return /* wgsl */ `
fn ${t}_sc(i: u32) -> f32 { return unpack2x16float(${S}[i >> 1u])[i & 1u]; }
fn ${t}_dot(row: u32, g: u32, ng: u32, xo: u32) -> f32 {
  let wo = (row * ng + g) * 4u; let xb = xo + g * 8u;
  var s = 0.0;
  for (var w = 0u; w < 4u; w++) {
    let word = ${W}[wo + w];
    s += dot(nib4(word), ${X}[xb + 2u * w]) + dot(nib4(word >> 16u), ${X}[xb + 2u * w + 1u]);
  }
  return s * ${t}_sc(row * (ng / ${G / 32}u) + g / ${G / 32}u);
}
fn ${t}_ld(row: u32, k: u32, K: u32) -> vec4<f32> {
  let word = ${W}[row * (K / 8u) + k / 8u];
  return nib4(word >> ((k & 4u) * 4u)) * ${t}_sc(row * (K / ${G}u) + k / ${G}u);
}
fn ${t}_rs(row: u32) -> f32 { return 1.0; }`;
  }
  if (fmt === "i8") {
    return /* wgsl */ `
fn ${t}_dot(row: u32, g: u32, ng: u32, xo: u32) -> f32 {
  let wo = (row * ng + g) * 8u; let xb = xo + g * 8u;
  var s = 0.0;
  for (var w = 0u; w < 8u; w++) { s += dot(i8x4(${W}[wo + w]), ${X}[xb + w]); }
  return s;
}
fn ${t}_ld(row: u32, k: u32, K: u32) -> vec4<f32> { return i8x4(${W}[row * (K / 4u) + k / 4u]); }
fn ${t}_rs(row: u32) -> f32 { return ${S}[row]; }`;
  }
  if (fmt === "bf16") {
    return /* wgsl */ `
fn ${t}_dot(row: u32, g: u32, ng: u32, xo: u32) -> f32 {
  let wo = (row * ng + g) * 16u; let xb = xo + g * 8u;
  var s = 0.0;
  for (var w = 0u; w < 8u; w++) { s += dot(vec4<f32>(bf2(${W}[wo + 2u * w]), bf2(${W}[wo + 2u * w + 1u])), ${X}[xb + w]); }
  return s;
}
fn ${t}_ld(row: u32, k: u32, K: u32) -> vec4<f32> {
  let o = row * (K / 2u) + k / 2u;
  return vec4<f32>(bf2(${W}[o]), bf2(${W}[o + 1u]));
}
fn ${t}_rs(row: u32) -> f32 { _ = ${S}[0]; return 1.0; }`;
  }
  throw new Error(`unknown weight format ${fmt}`);
}

// One element of a token table (same three formats; q4 is paddleocr-vl-pack's "t4").
function tableFn(fmt, TB, TS, G = 32) {
  if (fmt === "q4") return /* wgsl */ `
fn tb(id: u32, h: u32, H: u32) -> f32 {
  let code = (${TB}[id * (H / 8u) + h / 8u] >> (4u * (h % 8u))) & 15u;
  let si = id * (H / ${G}u) + h / ${G}u;
  return (f32(code) - 8.0) * unpack2x16float(${TS}[si >> 1u])[si & 1u];
}`;
  if (fmt === "i8") return /* wgsl */ `
fn tb(id: u32, h: u32, H: u32) -> f32 { return i8x4(${TB}[(id * H + h) / 4u])[h % 4u] * ${TS}[id]; }`;
  if (fmt === "bf16") return /* wgsl */ `
fn tb(id: u32, h: u32, H: u32) -> f32 { _ = ${TS}[0]; return bf2(${TB}[(id * H + h) / 2u])[h % 2u]; }`;
  throw new Error(`unknown table format ${fmt}`);
}

const TREE = (n, op) => `for (var st = ${n / 2}u; st > 0u; st >>= 1u) { if (li < st) { ${op} } workgroupBarrier(); }`;

// Preludes that build a kernel's input vector in workgroup memory (X: array<vec4<f32>, K / 4>), for 256 threads.
// RMS norm of the K floats of XR with gains GN: X = XR * rsqrt(mean(XR^2) + eps) * GN. Uses red[0 .. 255].
const normPre = (XR, GN, X, K, eps) => `{
    var q = 0.0;
    for (var j = li; j < ${K / 4}u; j += 256u) { let v = ${XR}[j]; q += dot(v, v); }
    red[li] = q;
    workgroupBarrier();
    ${TREE(256, "red[li] += red[li + st];")}
    let inv = inverseSqrt(red[0] / ${K}.0 + ${eps});
    workgroupBarrier();
    for (var j = li; j < ${K / 4}u; j += 256u) { ${X}[j] = ${XR}[j] * inv * ${GN}[j]; }
  }
  workgroupBarrier();`;
// Decode attention's output [heads, HD] from dattn1's per-chunk (max, sum) pairs PML and weighted value sums PA
// (array<vec4<f32>>): chunks are rescaled to the common max and the total normalized. ST[0] is the position.
const attnPre = (X, K, HD, maxChunks) => `{
    let nc = ST[0] / 256u + 1u;
    for (var j = li; j < ${K / 4}u; j += 256u) {
      let base = (j / ${HD / 4}u) * ${maxChunks}; let d4 = j % ${HD / 4}u;
      var M = -1.0e30;
      for (var c = 0u; c < nc; c++) { M = max(M, PML[base + c].x); }
      var L = 0.0; var A = vec4<f32>(0.0);
      for (var c = 0u; c < nc; c++) {
        let ml = PML[base + c];
        let w = exp(ml.x - M);
        L += ml.y * w; A += PA[(base + c) * ${HD / 4}u + d4] * w;
      }
      ${X}[j] = A / L;
    }
  }
  workgroupBarrier();`;

// KV cache element access. The cache is array<u32>; per position and head it holds HD values as fp16 pairs (HD / 2
// words, the default) or, with f32 set, as float bits (HD words). hw = words per head.
const kvHW = (HD, f32) => (f32 ? HD : HD / 2);
// 4 consecutive values from word offset `w` (the head's base) at value index 4 * e
const kv4 = (buf, w, e, f32) => (f32
  ? `bitcast<vec4<f32>>(vec4<u32>(${buf}[${w} + (${e}) * 4u], ${buf}[${w} + (${e}) * 4u + 1u], ${buf}[${w} + (${e}) * 4u + 2u], ${buf}[${w} + (${e}) * 4u + 3u]))`
  : `vec4<f32>(unpack2x16float(${buf}[${w} + (${e}) * 2u]), unpack2x16float(${buf}[${w} + (${e}) * 2u + 1u]))`);
// 2 consecutive values at value index 2 * i
const kv2 = (buf, w, i, f32) => (f32 ? `vec2<f32>(bitcast<f32>(${buf}[${w} + (${i}) * 2u]), bitcast<f32>(${buf}[${w} + (${i}) * 2u + 1u]))` : `unpack2x16float(${buf}[${w} + (${i})])`);
// store the pair v (vec2) at value index 2 * i
const kvPut = (buf, w, i, v, f32) => (f32 ? `${buf}[${w} + (${i}) * 2u] = bitcast<u32>(${v}.x); ${buf}[${w} + (${i}) * 2u + 1u] = bitcast<u32>(${v}.y);` : `${buf}[${w} + (${i})] = pack2x16float(${v});`);

// ---- decode ----------------------------------------------------------------------------------------------------

// One row of activations through a matrix: 32 output rows per workgroup, 8 threads per row taking the row's
// 32-column groups in turn (each group: one scale, 32 codes).
//   glu: Y[n] = silu(dot(W[n], x)) * dot(W[n + N], x) over a [2N, K] gate|up matrix.
// a = (N, K / 32, x offset in vec4s, y offset in floats)
//   pre "norm" (K given): the input is rms-normed first, x = XR / sqrt(mean(XR^2) + f.x) * GN, in every workgroup
//            (K reads on top of the 32 K a workgroup's rows cost), which saves the norm's own dispatch.
//            Bindings: W, S, XR, Y, GN.
//   pre "attn" (K, HD given): the input is decode attention's output, combined here from dattn1's per-chunk
//            partial sums (the work of dattn2). Bindings: W, S, ST, Y, PML, PA.  b.x = max chunks
// With a prelude the x offset a.z must be 0.
export const mvWGSL = (fmt, { glu = false, acc = false, G = 32, pre = null, K = 0, HD = 0 } = {}) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> W: array<u32>;
@group(0) @binding(2) var<storage, read> S: array<${STYPE[fmt]}>;
${pre === "norm" ? `@group(0) @binding(3) var<storage, read> XR: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> GN: array<vec4<f32>>;
var<workgroup> X: array<vec4<f32>, ${K / 4}>;`
  : pre === "attn" ? `@group(0) @binding(3) var<storage, read> ST: array<u32>;
@group(0) @binding(5) var<storage, read> PML: array<vec2<f32>>;
@group(0) @binding(6) var<storage, read> PA: array<vec4<f32>>;
var<workgroup> X: array<vec4<f32>, ${K / 4}>;`
  : "@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;"}
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
${weightFns(fmt, "w", "W", "S", "X", G)}
var<workgroup> red: array<f32, ${glu ? 512 : 256}>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let N = p.a.x; let ng = p.a.y;
  ${pre === "norm" ? normPre("XR", "GN", "X", K, "p.f.x") : pre === "attn" ? attnPre("X", K, HD, "p.b.x") : ""}
  let lane = li & 7u;
  let n = (wg.x + wg.y * 65535u) * 32u + (li >> 3u);
  let nn = min(n, N - 1u);
  var a = 0.0;${glu ? " var u = 0.0;" : ""}
  for (var g = lane; g < ng; g += 8u) {
    a += w_dot(nn, g, ng, p.a.z);
    ${glu ? "u += w_dot(nn + N, g, ng, p.a.z);" : ""}
  }
  red[li] = a;${glu ? " red[256u + li] = u;" : ""}
  workgroupBarrier();
  if (lane == 0u && n < N) {
    var y = 0.0;${glu ? " var z = 0.0;" : ""}
    for (var j = 0u; j < 8u; j++) { y += red[li + j];${glu ? " z += red[256u + li + j];" : ""} }
    y *= w_rs(n);
    ${glu ? "y = silu(y) * (z * w_rs(n + N));" : ""}
    ${acc ? "Y[p.a.w + n] += y;" : "Y[p.a.w + n] = y;"}
  }
}`;

// The fused q|k|v matvec of one token ([3 heads HD, K], rows q then k then v) with RoPE and the cache write in its
// epilogue. A workgroup takes 16 dims of one head and their rotation partners (dims d and d + HD/2), so the
// rotate-half pair is at hand once the rows are summed: q is rotated into Q [heads, HD] (f32); k is rotated and
// stored, and v stored, as fp16 at cache position ST[0]. CS rows: [cos (HD/2) | sin (HD/2)] per position.
// a = (heads, K / 32, cache words per position)
// With K given the input is rms-normed first in every workgroup (see mv's "norm" prelude): binding 3 is the raw
// x, and the gains are the K floats of CS from float offset b.x (decoder.js appends every layer's gains to the RoPE
// table, which keeps this kernel at 8 storage buffers, the default per-stage limit).  f.x = eps
export const mvqkvWGSL = (fmt, HD, G = 32, K = 0, f32 = false) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> W: array<u32>;
@group(0) @binding(2) var<storage, read> S: array<${STYPE[fmt]}>;
${K ? `@group(0) @binding(3) var<storage, read> XR: array<vec4<f32>>;
var<workgroup> X: array<vec4<f32>, ${K / 4}>;` : "@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;"}
@group(0) @binding(4) var<storage, read_write> Q: array<f32>;
@group(0) @binding(5) var<storage, read_write> KC: array<u32>;
@group(0) @binding(6) var<storage, read_write> VC: array<u32>;
@group(0) @binding(7) var<storage, read> CS: array<f32>;
@group(0) @binding(8) var<storage, read> ST: array<u32>;
${weightFns(fmt, "w", "W", "S", "X", G)}
const HD = ${HD}u; const H2 = ${HD / 2}u; const WPH = ${HD / 32}u;
var<workgroup> red: array<f32, 256>;
var<workgroup> rs: array<f32, 32>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let heads = p.a.x; let ng = p.a.y; let kvw = p.a.z;
  ${K ? `{
    var q = 0.0;
    for (var j = li; j < ${K / 4}u; j += 256u) { let v = XR[j]; q += dot(v, v); }
    red[li] = q;
    workgroupBarrier();
    ${TREE(256, "red[li] += red[li + st];")}
    let inv = inverseSqrt(red[0] / ${K}.0 + p.f.x);
    workgroupBarrier();
    for (var j = li; j < ${K / 4}u; j += 256u) {
      let go = p.b.x + j * 4u;
      X[j] = XR[j] * inv * vec4<f32>(CS[go], CS[go + 1u], CS[go + 2u], CS[go + 3u]);
    }
  }
  workgroupBarrier();` : ""}
  let lane = li & 7u; let r = li >> 3u;
  let hp = wg.x / WPH;                       // part * heads + head
  let d0 = (wg.x % WPH) * 16u;
  let d = d0 + select(r, r - 16u + H2, r >= 16u);
  let row = hp * HD + d;
  var a = 0.0;
  for (var g = lane; g < ng; g += 8u) { a += w_dot(row, g, ng, 0u); }
  red[li] = a;
  workgroupBarrier();
  if (lane == 0u) {
    var y = 0.0;
    for (var j = 0u; j < 8u; j++) { y += red[li + j]; }
    rs[r] = y * w_rs(row);
  }
  workgroupBarrier();
  if (lane == 0u && r < 16u && (r & 1u) == 0u) {
    let part = hp / heads; let h = hp % heads;
    let pos = ST[0];
    let dd = d0 + r;
    var lo = vec2<f32>(rs[r], rs[r + 1u]);
    var hi = vec2<f32>(rs[r + 16u], rs[r + 17u]);
    if (part < 2u) {
      let co = pos * HD + dd;
      let c = vec2<f32>(CS[co], CS[co + 1u]);
      let s = vec2<f32>(CS[co + H2], CS[co + H2 + 1u]);
      let nlo = lo * c - hi * s;
      hi = hi * c + lo * s;
      lo = nlo;
    }
    if (part == 0u) {
      let qo = h * HD + dd;
      Q[qo] = lo.x; Q[qo + 1u] = lo.y; Q[qo + H2] = hi.x; Q[qo + H2 + 1u] = hi.y;
    } else {
      let w = pos * kvw + h * ${kvHW(HD, f32)}u;
      if (part == 1u) { ${kvPut("KC", "w", "dd / 2u", "lo", f32)} ${kvPut("KC", "w", `dd / 2u + ${HD / 4}u`, "hi", f32)} }
      else { ${kvPut("VC", "w", "dd / 2u", "lo", f32)} ${kvPut("VC", "w", `dd / 2u + ${HD / 4}u`, "hi", f32)} }
    }
  }
}`;

// Decode attention: one query (Q [heads, HD]) over cache keys 0 .. ST[0]. Stage 1 runs one workgroup per (chunk of
// 256 keys, head): scores, the chunk's own max m and sum l of exp(score - m), and the exp-weighted sum of its
// values. Stage 2 rescales the chunks to the common max and normalizes. The grid of stage 1 grows with the position.
// a = (heads, 0, cache words per position, max chunks)  f.x = score scale
export const dattn1WGSL = (HD, f32 = false) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ST: array<u32>;
@group(0) @binding(2) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> KC: array<u32>;
@group(0) @binding(4) var<storage, read> VC: array<u32>;
@group(0) @binding(5) var<storage, read_write> PML: array<vec2<f32>>;
@group(0) @binding(6) var<storage, read_write> PA: array<f32>;
var<workgroup> sc: array<f32, 256>;
var<workgroup> red: array<f32, ${HD}>;
@compute @workgroup_size(${HD})
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let c = wg.x; let h = wg.y; let kvw = p.a.z;
  let nk = ST[0] + 1u;
  var mx = -1.0e30;
  for (var r = 0u; r < ${256 / HD}u; r++) {
    let j = li + ${HD}u * r;
    let key = c * 256u + j;
    var s = -1.0e30;
    if (key < nk) {
      var a = 0.0;
      let w = key * kvw + h * ${kvHW(HD, f32)}u;
      for (var e = 0u; e < ${HD / 4}u; e++) {
        a += dot(Q[h * ${HD / 4}u + e], ${kv4("KC", "w", "e", f32)});
      }
      s = a * p.f.x;
    }
    sc[j] = s;
    mx = max(mx, s);
  }
  red[li] = mx;
  workgroupBarrier();
  ${TREE(HD, "red[li] = max(red[li], red[li + st]);")}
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
  ${TREE(HD, "red[li] += red[li + st];")}
  let slot = h * p.a.w + c;
  if (li == 0u) { PML[slot] = vec2<f32>(m, red[0]); }
  if (li < ${HD / 2}u) {
    let n = min(256u, nk - c * 256u);
    var acc = vec2<f32>(0.0);
    for (var j = 0u; j < n; j++) { let w = (c * 256u + j) * kvw + h * ${kvHW(HD, f32)}u; acc += sc[j] * ${kv2("VC", "w", "li", f32)}; }
    PA[slot * ${HD}u + 2u * li] = acc.x; PA[slot * ${HD}u + 2u * li + 1u] = acc.y;
  }
}`;
export const dattn2WGSL = (HD) => HEAD + /* wgsl */ `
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

// Router: logits = R xn (R f32 [E, H]), softmax, the TOPK largest probabilities. One workgroup per token.
//   fused (decode): the RMS norm runs first, xn = x / rms(x) * G, written to XN for the expert kernels.
//   otherwise (prefill): reads row t of XN; T = p.a.x.
// SEL[t * 2 TOPK + k] = expert id, SEL[t * 2 TOPK + TOPK + k] = its probability (f32 bits), k by descending
// probability, ties to the lower id. Weights are the softmax probabilities themselves (norm_topk_prob is off and
// routed_scaling_factor is 1 in this model). PROB (prefill only) gets all E probabilities.
// f.x = eps
export const routeWGSL = ({ H, E, topk, fused }) => HEAD + /* wgsl */ `
${fused ? `@group(0) @binding(1) var<storage, read> G: array<f32>;
@group(0) @binding(2) var<storage, read> R: array<f32>;
@group(0) @binding(3) var<storage, read> X: array<f32>;
@group(0) @binding(4) var<storage, read_write> XN: array<f32>;
@group(0) @binding(5) var<storage, read_write> SEL: array<u32>;`
  : `@group(0) @binding(1) var<storage, read> R: array<f32>;
@group(0) @binding(2) var<storage, read> XN: array<f32>;
@group(0) @binding(3) var<storage, read_write> SEL: array<u32>;
@group(0) @binding(4) var<storage, read_write> PROB: array<f32>;`}
const H = ${H}u; const E = ${E}u; const TOPK = ${topk}u; const SPL = ${Math.floor(256 / E)}u;
var<workgroup> xs: array<f32, ${H}>;
var<workgroup> red: array<f32, 256>;
var<workgroup> lg: array<f32, ${E}>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  ${fused ? `let t = 0u;
  var q = 0.0;
  for (var j = li; j < H; j += 256u) { let v = X[j]; q += v * v; }
  red[li] = q;
  workgroupBarrier();
  ${TREE(256, "red[li] += red[li + st];")}
  let inv = inverseSqrt(red[0] / f32(H) + p.f.x);
  workgroupBarrier();
  for (var j = li; j < H; j += 256u) { let v = X[j] * inv * G[j]; xs[j] = v; XN[j] = v; }`
  : `let t = wg.x + wg.y * 65535u;
  if (t >= p.a.x) { return; }
  for (var j = li; j < H; j += 256u) { xs[j] = XN[t * H + j]; }`}
  workgroupBarrier();
  let e = li % E; let sp = li / E;
  var a = 0.0;
  if (sp < SPL) { for (var j = sp; j < H; j += SPL) { a += xs[j] * R[e * H + j]; } }
  red[li] = a;
  workgroupBarrier();
  if (li < E) {
    var s = 0.0;
    for (var i = 0u; i < SPL; i++) { s += red[i * E + li]; }
    lg[li] = s;
  }
  workgroupBarrier();
  if (li == 0u) {
    var mx = -3.0e38;
    for (var i = 0u; i < E; i++) { mx = max(mx, lg[i]); }
    var pr: array<f32, ${E}>;
    var z = 0.0;
    for (var i = 0u; i < E; i++) { pr[i] = exp(lg[i] - mx); z += pr[i]; }
    for (var i = 0u; i < E; i++) { pr[i] = pr[i] / z;${fused ? "" : " PROB[t * E + i] = pr[i];"} }
    let so = t * 2u * TOPK;
    for (var k = 0u; k < TOPK; k++) {
      var best = -1.0; var bi = 0u;
      for (var i = 0u; i < E; i++) { if (pr[i] > best) { best = pr[i]; bi = i; } }
      SEL[so + k] = bi; SEL[so + TOPK + k] = bitcast<u32>(best);
      pr[bi] = -2.0;
    }
  }
}`;

// Decode, the selected experts' gate|up rows plus the shared expert's, SwiGLU applied: the routed part reads rows
// SEL[k] * 2I + n (gate) and SEL[k] * 2I + I + n (up) of the expert stack [E * 2I, H]; the shared part rows n and
// IS + n of [2 IS, H]. HID = [topk * I | IS]. The first ceil(topk * I / 32) workgroups are routed, the rest shared.
// a = (I, IS, H / 32, topk)
export const moeguWGSL = (fe, fs, { Ge = 32, Gs = 32 } = {}) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> SEL: array<u32>;
@group(0) @binding(2) var<storage, read> WE: array<u32>;
@group(0) @binding(3) var<storage, read> SE: array<${STYPE[fe]}>;
@group(0) @binding(4) var<storage, read> WS: array<u32>;
@group(0) @binding(5) var<storage, read> SS: array<${STYPE[fs]}>;
@group(0) @binding(6) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(7) var<storage, read_write> HID: array<f32>;
${weightFns(fe, "we", "WE", "SE", "X", Ge)}
${weightFns(fs, "ws", "WS", "SS", "X", Gs)}
var<workgroup> red: array<f32, 512>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let I = p.a.x; let IS = p.a.y; let ng = p.a.z; let topk = p.a.w;
  let nr = (topk * I + 31u) / 32u;
  let lane = li & 7u;
  let routed = wg.x < nr;
  var v = wg.x * 32u + (li >> 3u);
  var lim = topk * I; var gr = 0u; var ur = 0u; var o = 0u;
  if (routed) {
    v = min(v, lim - 1u);
    let k = v / I; let n = v % I;
    gr = SEL[k] * 2u * I + n; ur = gr + I; o = v;
  } else {
    v = v - nr * 32u; lim = IS;
    gr = min(v, IS - 1u); ur = gr + IS; o = topk * I + v;
  }
  var a = 0.0; var u = 0.0;
  if (routed) {
    for (var g = lane; g < ng; g += 8u) { a += we_dot(gr, g, ng, 0u); u += we_dot(ur, g, ng, 0u); }
  } else {
    for (var g = lane; g < ng; g += 8u) { a += ws_dot(gr, g, ng, 0u); u += ws_dot(ur, g, ng, 0u); }
  }
  red[li] = a; red[256u + li] = u;
  workgroupBarrier();
  if (lane == 0u && wg.x * 32u + (li >> 3u) - select(nr * 32u, 0u, routed) < lim) {
    var y = 0.0; var z = 0.0;
    for (var j = 0u; j < 8u; j++) { y += red[li + j]; z += red[256u + li + j]; }
    if (routed) { y *= we_rs(gr); z *= we_rs(ur); } else { y *= ws_rs(gr); z *= ws_rs(ur); }
    HID[o] = silu(y) * z;
  }
}`;

// Decode, the down projections and the combine: x[n] += sum_k w_k dot(D[SEL[k] * H + n], hid_k) + dot(DS[n], hid_s),
// the expert down stack D [E * H, I] and the shared down matrix DS [H, IS]. HID = [topk * I | IS] from moegu.
// A thread takes its row's (expert slot, group) pairs in turn, then the shared row's groups.
// a = (H, I, IS, topk)
export const moedownWGSL = (fe, fs, { topk, Ge = 32, Gs = 32 }) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> SEL: array<u32>;
@group(0) @binding(2) var<storage, read> WE: array<u32>;
@group(0) @binding(3) var<storage, read> SE: array<${STYPE[fe]}>;
@group(0) @binding(4) var<storage, read> WS: array<u32>;
@group(0) @binding(5) var<storage, read> SS: array<${STYPE[fs]}>;
@group(0) @binding(6) var<storage, read> HID: array<vec4<f32>>;
@group(0) @binding(7) var<storage, read_write> Y: array<f32>;
${weightFns(fe, "we", "WE", "SE", "HID", Ge)}
${weightFns(fs, "ws", "WS", "SS", "HID", Gs)}
const TOPK = ${topk}u;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let H = p.a.x; let I = p.a.y; let IS = p.a.z;
  let nge = I / 32u; let ngs = IS / 32u;
  let lane = li & 7u;
  let n = wg.x * 32u + (li >> 3u);
  let nn = min(n, H - 1u);
  var a = 0.0;
  for (var c = lane; c < TOPK * nge; c += 8u) {
    let k = c / nge;
    let row = SEL[k] * H + nn;
    a += bitcast<f32>(SEL[TOPK + k]) * we_rs(row) * we_dot(row, c % nge, nge, k * (I / 4u));
  }
  var b = 0.0;
  for (var g = lane; g < ngs; g += 8u) { b += ws_dot(nn, g, ngs, TOPK * (I / 4u)); }
  red[li] = a + b * ws_rs(nn);
  workgroupBarrier();
  if (lane == 0u && n < H) {
    var y = 0.0;
    for (var j = 0u; j < 8u; j++) { y += red[li + j]; }
    Y[n] += y;
  }
}`;

// Next token from the logits, and its embedding row. One workgroup: every thread scans its share of the V logits
// for its best candidate; then k rounds each take the best candidate overall (value descending, ties to the lower
// id) and let its owner find its next one, which gives the top k exactly. k = 1 is the greedy argmax. For k > 1
// the token is drawn from softmax(top-k logits / temperature) with a counter-based hash of (seed, tokens so far),
// so a seed reproduces the same text whatever the readback batching.
// State ST = [cache position of the current token, current token, tokens written, ...]: the token goes to
// OUT[ST[2]] and ST advances; X [H] becomes the token's embedding for the next step.
// a = (V, k, seed, OUT capacity)  b.x = H  f.x = 1 / temperature
export const MAXK = 256;
export const sampleWGSL = (fmt, G = 32) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> L: array<f32>;
@group(0) @binding(2) var<storage, read_write> ST: array<u32>;
@group(0) @binding(3) var<storage, read_write> OUT: array<u32>;
@group(0) @binding(4) var<storage, read> TB: array<u32>;
@group(0) @binding(5) var<storage, read> TS: array<${STYPE[fmt]}>;
@group(0) @binding(6) var<storage, read_write> X: array<f32>;
${tableFn(fmt, "TB", "TS", G)}
var<workgroup> bv: array<f32, 256>;
var<workgroup> bi: array<u32, 256>;
var<workgroup> rv: array<f32, 256>;
var<workgroup> ri: array<u32, 256>;
var<workgroup> tv: array<f32, ${MAXK}>;
var<workgroup> ti: array<u32, ${MAXK}>;
var<workgroup> tok: u32;
fn mix(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
fn rnd(seed: u32, n: u32) -> f32 { return f32(mix(seed ^ mix(n + 0x9e3779b9u)) >> 8u) * (1.0 / 16777216.0); }
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  let V = p.a.x; let k = p.a.y;
  var m = -3.0e38; var mi = 0xffffffffu;
  for (var v = li; v < V; v += 256u) { let x = L[v]; if (x > m) { m = x; mi = v; } }
  bv[li] = m; bi[li] = mi;
  for (var r = 0u; r < k; r++) {
    rv[li] = bv[li]; ri[li] = bi[li];
    workgroupBarrier();
    for (var st = 128u; st > 0u; st >>= 1u) {
      if (li < st) {
        let x = rv[li + st]; let xi = ri[li + st];
        if (x > rv[li] || (x == rv[li] && xi < ri[li])) { rv[li] = x; ri[li] = xi; }
      }
      workgroupBarrier();
    }
    let wv = rv[0]; let wi = ri[0];
    workgroupBarrier();
    if (li == 0u) { tv[r] = wv; ti[r] = wi; }
    if (wi != 0xffffffffu && (wi & 255u) == li) {
      var m2 = -3.0e38; var mi2 = 0xffffffffu;
      for (var v = li; v < V; v += 256u) {
        let x = L[v];
        if ((x < wv || (x == wv && v > wi)) && x > m2) { m2 = x; mi2 = v; }
      }
      bv[li] = m2; bi[li] = mi2;
    }
  }
  if (li == 0u) {
    var choice = ti[0];
    if (k > 1u) {
      var tot = 0.0;
      for (var r = 0u; r < k; r++) { if (ti[r] != 0xffffffffu) { tot += exp((tv[r] - tv[0]) * p.f.x); } }
      let goal = rnd(p.a.z, ST[2]) * tot;
      var cum = 0.0;
      for (var r = 0u; r < k; r++) {
        if (ti[r] == 0xffffffffu) { break; }
        choice = ti[r];
        cum += exp((tv[r] - tv[0]) * p.f.x);
        if (cum > goal) { break; }
      }
    }
    let n = ST[2];
    if (n < p.a.w) { OUT[n] = choice; }
    ST[0] = ST[0] + 1u; ST[1] = choice; ST[2] = n + 1u;
    tok = choice;
  }
  workgroupBarrier();
  let id = tok;
  let H = p.b.x;
  for (var h = li; h < H; h += 256u) { X[h] = tb(id, h, H); }
}`;

// No repeated n-gram (Hugging Face's no_repeat_ngram_size, which Baidu's infer() sets to 20): a token that would
// complete an n-gram already in the output gets logit -1e30 before sample picks. Thread t checks whether the n-gram
// starting at OUT[t] has the same first n - 1 tokens as the output's last n - 1; if so its last token is banned.
// Only generated tokens are scanned: the prompt ends in " SVG:", so no n-gram reaching into it can recur.
// a = (n, OUT capacity)  ST[2] = tokens written so far
export const ngramBanWGSL = () => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ST: array<u32>;
@group(0) @binding(2) var<storage, read> OUT: array<u32>;
@group(0) @binding(3) var<storage, read_write> L: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let n = p.a.x; let w = min(ST[2], p.a.y);
  let t = gid.x;
  if (n < 2u || w < n || t + n > w) { return; }   // the n-gram at t must end before the last n - 1 tokens start
  let tail = w - n + 1u;
  if (t == tail) { return; }
  for (var j = 0u; j < n - 1u; j++) { if (OUT[t + j] != OUT[tail + j]) { return; } }
  L[OUT[t + n - 1u]] = -1.0e30;
}`;

// Activation capture for analysis: when the tokens written so far (ST[2]) are a multiple of `every`, copy the
// residual stream X [H] into row ST[2] / every of slot `slot` of CAP [slots, rows, H]. In a decode step the residual
// belongs to the last token written, and the step's output is token ST[2].
// a = (H, every, slot, rows)
export const captureWGSL = () => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> ST: array<u32>;
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> CAP: array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  let n = ST[2]; let H = p.a.x;
  if (n % p.a.y != 0u) { return; }
  let r = n / p.a.y;
  if (r >= p.a.w) { return; }
  for (var h = li; h < H; h += 256u) { CAP[(p.a.z * p.a.w + r) * H + h] = X[h]; }
}`;

// Directional ablation, the runtime form of a weight edit (a loop direction removed from what a layer writes).
// D [n, H] holds unit directions; a = (H, which direction, mode), f.x = alpha. One workgroup.
//   mode 0: S = X, the residual before the attention output is added
//   mode 1: X -= alpha (((X - S) . d) d): the direction is taken out of the attention output only
//   mode 2: X -= alpha ((X . d) d): out of the whole residual
export const ablateWGSL = () => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> D: array<f32>;
@group(0) @binding(2) var<storage, read_write> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> S: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) li: u32) {
  let H = p.a.x; let off = p.a.y * H; let mode = p.a.z;
  if (mode == 0u) {
    for (var h = li; h < H; h += 256u) { S[h] = X[h]; }
    return;
  }
  var acc = 0.0;
  for (var h = li; h < H; h += 256u) {
    var v = X[h];
    if (mode == 1u) { v = v - S[h]; }
    acc += v * D[off + h];
  }
  red[li] = acc;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) {
    if (li < s) { red[li] += red[li + s]; }
    workgroupBarrier();
  }
  let c = red[0] * p.f.x;
  for (var h = li; h < H; h += 256u) { X[h] -= c * D[off + h]; }
}`;

// ---- prefill ---------------------------------------------------------------------------------------------------

// Decoder input rows: Y[t] = token table row MAP[t], or image row (MAP[t] & 0x7fffffff) when its top bit is set.
// a = (T, H, map offset)
export const embedWGSL = (fmt, G = 32) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> MAP: array<u32>;
@group(0) @binding(2) var<storage, read> IMG: array<f32>;
@group(0) @binding(3) var<storage, read> TB: array<u32>;
@group(0) @binding(4) var<storage, read> TS: array<${STYPE[fmt]}>;
@group(0) @binding(5) var<storage, read_write> Y: array<f32>;
${tableFn(fmt, "TB", "TS", G)}
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let H = p.a.y;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * H) { return; }
  let t = i / H; let h = i % H;
  let id = MAP[p.a.z + t];
  if ((id & 0x80000000u) != 0u) { Y[i] = IMG[(id & 0x7fffffffu) * H + h]; }
  else { Y[i] = tb(id, h, H); }
}`;

// RMS norm of rows: y = x / sqrt(mean(x^2) + eps) * g. One workgroup per row.
// a = (D, rows)  b = (x row offset, y row offset)  f.x = eps
export const NORM = HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> G: array<f32>;
@group(0) @binding(2) var<storage, read> X: array<f32>;
@group(0) @binding(3) var<storage, read_write> Y: array<f32>;
var<workgroup> red: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let D = p.a.x;
  let row = min(wg.x + wg.y * 65535u, p.a.y - 1u);
  let xo = (p.b.x + row) * D; let yo = (p.b.y + row) * D;
  var v = 0.0;
  for (var k = li; k < D; k += 256u) { let e = X[xo + k]; v += e * e; }
  red[li] = v;
  workgroupBarrier();
  ${TREE(256, "red[li] += red[li + st];")}
  let r = inverseSqrt(red[0] / f32(D) + p.f.x);
  for (var k = li; k < D; k += 256u) { Y[yo + k] = X[xo + k] * r * G[k]; }
}`;

// Tiled matmul for many rows: a 64 x 64 output tile per workgroup of 16 x 16 threads, each thread 4 x 4 outputs, K
// in steps of 16 through workgroup memory (weights are decoded once per tile). Threads skip tile rows past the end.
//   glu      the tile's columns are 32 gate columns and the 32 matching up columns of a [2N, K] matrix, and the
//            epilogue writes silu(gate) * up: Y[r, n], n < N.
//   grouped  rows are the routed (token, expert) slots of one expert: tile wg.y is TILES[1 + wg.y] = (expert e,
//            first row, the expert's row count); LIST[e * cap + i] is its i-th slot. X row = slot / xdiv (a token
//            row for the gate|up product, the slot itself for the down product), Y row = slot, and weight rows
//            are offset by e * rpe (rows per expert in the stack).
// a = (rows, K, N, 0)  b = (x row offset, y row offset, rpe, xdiv)  c = (list cap)
export const mmWGSL = (fmt, { glu = false, grouped = false, acc = false, G = 32 } = {}) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> W: array<u32>;
@group(0) @binding(2) var<storage, read> S: array<${STYPE[fmt]}>;
@group(0) @binding(3) var<storage, read> X: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> Y: array<f32>;
${grouped ? `@group(0) @binding(5) var<storage, read> LIST: array<u32>;
@group(0) @binding(6) var<storage, read> TILES: array<vec4<u32>>;` : ""}
${weightFns(fmt, "w", "W", "S", "X", G)}
var<workgroup> As: array<f32, 1024>;
var<workgroup> Bs: array<f32, 1024>;
@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let K = p.a.y; let N = p.a.z;
  ${grouped ? `if (wg.y >= TILES[0].x) { return; }
  let tile = TILES[1u + wg.y];
  let r0 = tile.y; let rows = tile.z;
  let lb = tile.x * p.c.x; let wb = tile.x * p.b.z;`
  : `let r0 = wg.y * 64u; let rows = p.a.x; let wb = 0u;`}
  let n0 = wg.x * ${glu ? 32 : 64}u;
  let tx = lid.x; let ty = lid.y;
  let lr = li / 4u; let lq = li % 4u;
  let rl = min(r0 + lr, rows - 1u);
  ${grouped ? "let xr = (LIST[lb + rl] / p.b.w) * (K / 4u);" : "let xr = (p.b.x + rl) * (K / 4u);"}
  ${glu ? "let wn = wb + min(n0 + (lr & 31u), N - 1u) + (lr >> 5u) * N;" : "let wn = wb + min(n0 + lr, N - 1u);"}
  var nr = 0u;
  if (r0 + ty < rows) { nr = min(4u, (rows - r0 - ty + 15u) / 16u); }
  var cs: array<vec4<f32>, 4>;
  for (var k0 = 0u; k0 < K; k0 += 16u) {
    let base = lq * 256u + lr;
    let xv = X[xr + k0 / 4u + lq];
    As[base] = xv.x; As[base + 64u] = xv.y; As[base + 128u] = xv.z; As[base + 192u] = xv.w;
    let wv = w_ld(wn, k0 + lq * 4u, K);
    Bs[base] = wv.x; Bs[base + 64u] = wv.y; Bs[base + 128u] = wv.z; Bs[base + 192u] = wv.w;
    workgroupBarrier();
    if (nr == 4u) {
      for (var kk = 0u; kk < 16u; kk++) {
        let o = kk * 64u;
        let b = vec4<f32>(Bs[o + tx], Bs[o + tx + 16u], Bs[o + tx + 32u], Bs[o + tx + 48u]);
        cs[0] += As[o + ty] * b; cs[1] += As[o + ty + 16u] * b; cs[2] += As[o + ty + 32u] * b; cs[3] += As[o + ty + 48u] * b;
      }
    } else if (nr > 0u) {
      for (var kk = 0u; kk < 16u; kk++) {
        let o = kk * 64u;
        let b = vec4<f32>(Bs[o + tx], Bs[o + tx + 16u], Bs[o + tx + 32u], Bs[o + tx + 48u]);
        for (var i = 0u; i < nr; i++) { cs[i] += As[o + ty + 16u * i] * b; }
      }
    }
    workgroupBarrier();
  }
  for (var i = 0u; i < nr; i++) {
    let r = r0 + ty + 16u * i;
    ${grouped ? "let yo = LIST[lb + r] * N;" : "let yo = (p.b.y + r) * N;"}
    ${glu ? `for (var j = 0u; j < 2u; j++) {
      let n = n0 + tx + 16u * j;
      if (n >= N) { continue; }
      Y[yo + n] = silu(cs[i][j] * w_rs(wb + n)) * (cs[i][j + 2u] * w_rs(wb + N + n));
    }` : `for (var j = 0u; j < 4u; j++) {
      let n = n0 + tx + 16u * j;
      if (n >= N) { continue; }
      let y = cs[i][j] * w_rs(wb + n);
      ${acc ? "Y[yo + n] += y;" : "Y[yo + n] = y;"}
    }`}
  }
}`;

// RoPE (rotate-half, as LlamaAttention applies it) on the q part of fused f32 rows [T, 3 heads HD] in place, and
// on k on its way into the fp16 cache; v goes to the cache unchanged. Row t is position and cache slot b.x + t.
// Each thread takes dims 2j, 2j + 1 and their partners + HD/2 of one (row, part, head).
// a = (T, heads)  b = (first position, cache words per position)
export const ropekvWGSL = (HD, f32 = false) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> QKV: array<f32>;
@group(0) @binding(2) var<storage, read_write> KC: array<u32>;
@group(0) @binding(3) var<storage, read_write> VC: array<u32>;
@group(0) @binding(4) var<storage, read> CS: array<f32>;
const HD = ${HD}u; const H2 = ${HD / 2}u; const Q4 = ${HD / 4}u;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let heads = p.a.y;
  let per = 3u * heads * Q4;
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= p.a.x * per) { return; }
  let t = i / per; let u = i % per;
  let hh = u / Q4; let j = u % Q4;
  let part = hh / heads; let h = hh % heads;
  let pos = p.b.x + t;
  let base = (t * 3u * heads + hh) * HD + 2u * j;
  var lo = vec2<f32>(QKV[base], QKV[base + 1u]);
  var hi = vec2<f32>(QKV[base + H2], QKV[base + H2 + 1u]);
  if (part < 2u) {
    let co = pos * HD + 2u * j;
    let c = vec2<f32>(CS[co], CS[co + 1u]);
    let s = vec2<f32>(CS[co + H2], CS[co + H2 + 1u]);
    let nlo = lo * c - hi * s;
    hi = hi * c + lo * s;
    lo = nlo;
  }
  if (part == 0u) {
    QKV[base] = lo.x; QKV[base + 1u] = lo.y; QKV[base + H2] = hi.x; QKV[base + H2 + 1u] = hi.y;
  } else {
    let w = pos * p.b.y + h * ${kvHW(HD, f32)}u;
    if (part == 1u) { ${kvPut("KC", "w", "j", "lo", f32)} ${kvPut("KC", "w", "j + Q4", "hi", f32)} }
    else { ${kvPut("VC", "w", "j", "lo", f32)} ${kvPut("VC", "w", "j + Q4", "hi", f32)} }
  }
}`;

// Causal flash attention for a chunk of queries over the fp16 cache (from paddleocr-vl-pack): one workgroup of 64
// threads per (64 queries, head), one query per thread; keys in blocks of KB through workgroup memory with an
// online softmax. Query t sits at position pos0 + t and sees keys 0 .. pos0 + t.
// a = (Tq, q row stride in floats, heads, cache words per position)  b.x = pos0  f.x = score scale
export const attnWGSL = (HD, KB = 8, f32 = false) => {
  const E4 = HD / 4;
  return HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> Q: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> KC: array<u32>;
@group(0) @binding(3) var<storage, read> VC: array<u32>;
@group(0) @binding(4) var<storage, read_write> O: array<vec4<f32>>;
var<workgroup> Ks: array<vec4<f32>, ${KB * E4}>;
var<workgroup> Vs: array<vec4<f32>, ${KB * E4}>;
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let Tq = p.a.x; let h = wg.y; let kvw = p.a.w;
  let i = wg.x * 64u + li;
  let ic = min(i, Tq - 1u);
  let qpos = p.b.x + ic;
  let kEnd = p.b.x + min(wg.x * 64u + 63u, Tq - 1u) + 1u;
  let qo = (ic * p.a.y) / 4u + h * ${E4}u;
  var q: array<vec4<f32>, ${E4}>;
  for (var e = 0u; e < ${E4}u; e++) { q[e] = Q[qo + e] * p.f.x; }
  var acc: array<vec4<f32>, ${E4}>;
  var m = -1.0e30; var l = 0.0;
  for (var kb = 0u; kb < kEnd; kb += ${KB}u) {
    for (var idx = li; idx < ${KB * E4}u; idx += 64u) {
      let key = kb + idx / ${E4}u;
      let e = idx % ${E4}u;
      if (key < kEnd) {
        let w = key * kvw + h * ${kvHW(HD, f32)}u;
        Ks[idx] = ${kv4("KC", "w", "e", f32)};
        Vs[idx] = ${kv4("VC", "w", "e", f32)};
      } else { Ks[idx] = vec4<f32>(0.0); Vs[idx] = vec4<f32>(0.0); }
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
    let oo = (i * p.a.z + h) * ${E4}u;
    let inv = 1.0 / l;
    for (var e = 0u; e < ${E4}u; e++) { O[oo + e] = acc[e] * inv; }
  }
}`;
};

// Group the routed (token, expert) slots by expert, in token order, and cut each expert's rows into tiles of 64
// for the grouped matmuls. One workgroup; thread e owns expert e. slot = t * TOPK + k.
// LIST[e * cap + i] = i-th slot of expert e; TILES[0].x = tile count, TILES[1 + i] = (e, first row, rows of e, 0).
// a = (T, cap)
export const planWGSL = ({ E, topk }) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> SEL: array<u32>;
@group(0) @binding(2) var<storage, read_write> LIST: array<u32>;
@group(0) @binding(3) var<storage, read_write> TILES: array<vec4<u32>>;
const E = ${E}u; const TOPK = ${topk}u;
var<workgroup> cnt: array<u32, ${E}>;
@compute @workgroup_size(${E})
fn main(@builtin(local_invocation_index) li: u32) {
  let T = p.a.x; let cap = p.a.y;
  var n = 0u;
  for (var t = 0u; t < T; t++) {
    for (var k = 0u; k < TOPK; k++) {
      if (SEL[t * 2u * TOPK + k] == li) { LIST[li * cap + n] = t * TOPK + k; n++; }
    }
  }
  cnt[li] = n;
  workgroupBarrier();
  if (li == 0u) {
    var nt = 0u;
    for (var e = 0u; e < E; e++) {
      for (var r = 0u; r < cnt[e]; r += 64u) { nt++; TILES[nt] = vec4<u32>(e, r, cnt[e], 0u); }
    }
    TILES[0] = vec4<u32>(nt, 0u, 0u, 0u);
  }
}`;

// x[t] += sum_k w[t, k] * OD[t * TOPK + k] (the routed experts' down outputs, one row per slot).  a = (T, H)
export const combineWGSL = (topk) => HEAD + /* wgsl */ `
@group(0) @binding(1) var<storage, read> SEL: array<u32>;
@group(0) @binding(2) var<storage, read> OD: array<f32>;
@group(0) @binding(3) var<storage, read_write> X: array<f32>;
const TOPK = ${topk}u;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let H = p.a.y;
  let i = gid.x + gid.y * 65535u * 256u;
  if (i >= p.a.x * H) { return; }
  let t = i / H; let j = i % H;
  var s = 0.0;
  for (var k = 0u; k < TOPK; k++) { s += bitcast<f32>(SEL[t * 2u * TOPK + TOPK + k]) * OD[(t * TOPK + k) * H + j]; }
  X[i] += s;
}`;

// ---- host helpers ----------------------------------------------------------------------------------------------

// Inverse frequencies and [cos | sin] rows per position, formed in float32 as transformers' LlamaRotaryEmbedding
// does (inv_freq = 1 / theta^(2i / dim) and position * inv_freq, both in float32).
export function invFreq(theta, dim) {
  return Float32Array.from({ length: dim / 2 }, (_, i) => Math.fround(1 / Math.fround(Math.pow(theta, Math.fround(Math.fround(2 * i) / dim)))));
}
export function ropeRows(n, inv) {
  const half = inv.length, out = new Float32Array(n * 2 * half);
  for (let pos = 0; pos < n; pos++) for (let i = 0; i < half; i++) {
    const a = Math.fround(pos * inv[i]);
    out[pos * 2 * half + i] = Math.cos(a); out[pos * 2 * half + half + i] = Math.sin(a);
  }
  return out;
}

// The sampler's uniform draw, for host-side replays and the parity cases.
export function mix32(x) {
  x >>>= 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16;
  return x >>> 0;
}
export const rnd01 = (seed, n) => (mix32((seed ^ mix32((n + 0x9e3779b9) >>> 0)) >>> 0) >>> 8) / 16777216;
