// GroupNorm (with fused SiLU), nearest 2x, loss, EMA and data kernels for training conv nets in WGSL.
//
// Kernels are in spec.js's format. Activations are NCHW f32. The scale/shift of a norm layer sit in
// the flat parameter buffer PRM at gOff (gamma, C values) and gOff + C (beta); the gradients go to a
// separate buffer GRD at the same offsets. GNS is the per-layer norm statistics buffer:
//   [2 (n*C + c)]     a = gamma_c * rstd,  [2 (n*C + c) + 1]  b = beta_c - a * mean     (z = a x + b)
//   [2NC + 2 (n*G + g)] mean,  [2NC + 2 (n*G + g) + 1] rstd                                (G = C / cpg)
// A consumer applies the norm on load (z, then SiLU when act = 1), so the normalized tensor is never
// stored. Stats come from the stored tensor itself; for a nearest-2x-upsampled input they are the
// stats of the low-res tensor (upsampling leaves mean and variance unchanged), and the low-res backward
// applied to the 2x2-summed upstream gradient equals the 2x2-sum of the hi-res backward.
//
// Backward of y = act(gamma xhat + beta), given upstream DA on y: gn_bwd_red writes per-(n,c) sums of
// dz and dz*xhat (dz = DA through SiLU), gn_bwd_dx combines them per (n,g), gn_pgrad sums over n into
// the gamma and beta gradients. No atomics anywhere: one workgroup per (n,g), partial buffers, then sums.

import { REDUCE } from "./spec.js";

// PCG hash and the Box-Muller noise, mirrored in JS below (uint32 arithmetic throughout).
const PCG = /* wgsl */ `
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}`;

const SILU = /* wgsl */ `
fn silu_(z: f32) -> f32 { return z / (1.0 + exp(-z)); }
fn dsilu_(z: f32) -> f32 { let s = 1.0 / (1.0 + exp(-z)); return s * (1.0 + z * (1.0 - s)); }`;

export function convNormKernels() {
  const K = {};
  // one workgroup per (n, g); two-pass mean and variance; writes a, b per channel and mean, rstd per group
  K.gn_stats = { u: ["N", "C", "HW", "cpg", "gOff", "eps:f"], b: [["X", "r", "f32"], ["PRM", "r", "f32"], ["GNS", "rw", "f32"]], wg: 256, pre: REDUCE(256), body: `
  let G = p.C / p.cpg;
  if (gi >= p.N * G) { return; }
  let t = lid.x;
  let n = gi / G;
  let g = gi % G;
  let cnt = p.cpg * p.HW;
  let base = (n * p.C + g * p.cpg) * p.HW;
  var s = 0.0;
  for (var j = t; j < cnt; j = j + 256u) { s = s + X[base + j]; }
  let mean = wsum(s, t) / f32(cnt);
  var v = 0.0;
  for (var j = t; j < cnt; j = j + 256u) { let d = X[base + j] - mean; v = v + d * d; }
  let rstd = 1.0 / sqrt(wsum(v, t) / f32(cnt) + p.eps);
  if (t < p.cpg) {
    let c = g * p.cpg + t;
    let a = PRM[p.gOff + c] * rstd;
    let idx = n * p.C + c;
    GNS[2u * idx] = a;
    GNS[2u * idx + 1u] = PRM[p.gOff + p.C + c] - a * mean;
  }
  if (t == 0u) {
    let o = 2u * p.N * p.C + 2u * gi;
    GNS[o] = mean;
    GNS[o + 1u] = rstd;
  }` };
  // PART[2 (n*C + c)] = sum_p dz, PART[2 (n*C + c) + 1] = sum_p dz * xhat
  K.gn_bwd_red = { u: ["N", "C", "HW", "cpg", "act"], b: [["X", "r", "f32"], ["GNS", "r", "f32"], ["DA", "r", "f32"], ["PART", "rw", "f32"]], wg: 256, pre: REDUCE(256) + SILU, body: `
  let G = p.C / p.cpg;
  if (gi >= p.N * G) { return; }
  let t = lid.x;
  let n = gi / G;
  let g = gi % G;
  let o = 2u * p.N * p.C + 2u * gi;
  let mean = GNS[o];
  let rstd = GNS[o + 1u];
  for (var ci = 0u; ci < p.cpg; ci = ci + 1u) {
    let idx = n * p.C + g * p.cpg + ci;
    let a = GNS[2u * idx];
    let b = GNS[2u * idx + 1u];
    var s0 = 0.0;
    var s1 = 0.0;
    for (var j = t; j < p.HW; j = j + 256u) {
      let x = X[idx * p.HW + j];
      var dz = DA[idx * p.HW + j];
      if (p.act == 1u) { dz = dz * dsilu_(a * x + b); }
      s0 = s0 + dz;
      s1 = s1 + dz * (x - mean) * rstd;
    }
    s0 = wsum(s0, t);
    s1 = wsum(s1, t);
    if (t == 0u) { PART[2u * idx] = s0; PART[2u * idx + 1u] = s1; }
  }` };
  // elementwise dx = rstd (gamma dz - M1 - xhat M2), M1, M2 the group means of gamma dz and gamma dz xhat
  K.gn_bwd_dx = { u: ["N", "C", "HW", "cpg", "gOff", "act", "acc"], b: [["X", "r", "f32"], ["GNS", "r", "f32"], ["DA", "r", "f32"], ["PART", "r", "f32"], ["PRM", "r", "f32"], ["DX", "rw", "f32"]], wg: 256, pre: SILU, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C * p.HW) { return; }
  let idx = e / p.HW;
  let n = idx / p.C;
  let c = idx % p.C;
  let G = p.C / p.cpg;
  let g = c / p.cpg;
  let o = 2u * p.N * p.C + 2u * (n * G + g);
  let mean = GNS[o];
  let rstd = GNS[o + 1u];
  var m1 = 0.0;
  var m2 = 0.0;
  for (var ci = 0u; ci < p.cpg; ci = ci + 1u) {
    let k = n * p.C + g * p.cpg + ci;
    let ga = PRM[p.gOff + g * p.cpg + ci];
    m1 = m1 + ga * PART[2u * k];
    m2 = m2 + ga * PART[2u * k + 1u];
  }
  let inv = 1.0 / f32(p.cpg * p.HW);
  m1 = m1 * inv;
  m2 = m2 * inv;
  let x = X[e];
  var dz = DA[e];
  if (p.act == 1u) { dz = dz * dsilu_(GNS[2u * idx] * x + GNS[2u * idx + 1u]); }
  var v = rstd * (PRM[p.gOff + c] * dz - m1 - (x - mean) * rstd * m2);
  if (p.acc == 1u) { v = v + DX[e]; }
  DX[e] = v;` };
  // GRD[gOff + c] (+)= sum_n dgamma, GRD[gOff + C + c] (+)= sum_n dbeta
  K.gn_pgrad = { u: ["N", "C", "gOff", "acc"], b: [["PART", "r", "f32"], ["GRD", "rw", "f32"]], wg: 256, body: `
  let c = gi * 256u + lid.x;
  if (c >= p.C) { return; }
  var dg = 0.0;
  var db = 0.0;
  for (var n = 0u; n < p.N; n = n + 1u) { db = db + PART[2u * (n * p.C + c)]; dg = dg + PART[2u * (n * p.C + c) + 1u]; }
  if (p.acc == 1u) { dg = dg + GRD[p.gOff + c]; db = db + GRD[p.gOff + p.C + c]; }
  GRD[p.gOff + c] = dg;
  GRD[p.gOff + p.C + c] = db;` };

  // nearest 2x: Y [N, C, 2H, 2W] from X [N, C, H, W]; up2_bwd sums 2x2 blocks of DY back to [N, C, H, W]
  K.up2 = { u: ["N", "C", "H", "W"], b: [["X", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  let W2 = 2u * p.W;
  if (e >= p.N * p.C * 4u * p.H * p.W) { return; }
  let x = e % W2;
  let y = (e / W2) % (2u * p.H);
  let nc = e / (W2 * 2u * p.H);
  Y[e] = X[(nc * p.H + y / 2u) * p.W + x / 2u];` };
  K.up2_bwd = { u: ["N", "C", "H", "W", "acc"], b: [["DY", "r", "f32"], ["DX", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C * p.H * p.W) { return; }
  let x = e % p.W;
  let y = (e / p.W) % p.H;
  let nc = e / (p.W * p.H);
  let r0 = (nc * 2u * p.H + 2u * y) * 2u * p.W + 2u * x;
  var v = DY[r0] + DY[r0 + 1u] + DY[r0 + 2u * p.W] + DY[r0 + 2u * p.W + 1u];
  if (p.acc == 1u) { v = v + DX[e]; }
  DX[e] = v;` };

  // DY = inv * sign(Y - T) (0 at equality, as torch); PART[wg] = sum |Y - T| over the workgroup's 256 values
  K.l1_loss = { u: ["n", "inv:f"], b: [["Y", "r", "f32"], ["T", "r", "f32"], ["DY", "rw", "f32"], ["PART", "rw", "f32"]], wg: 256, pre: REDUCE(256), body: `
  let e = gi * 256u + lid.x;
  var a = 0.0;
  if (e < p.n) {
    let d = Y[e] - T[e];
    a = abs(d);
    var s = 0.0;
    if (d > 0.0) { s = 1.0; }
    if (d < 0.0) { s = -1.0; }
    DY[e] = p.inv * s;
  }
  let tot = wsum(a, lid.x);
  if (lid.x == 0u) { PART[gi] = tot; }` };
  // LOSS[slot] = scale * sum_{i < n} PART[i]
  K.psum = { u: ["n", "slot", "scale:f"], b: [["PART", "r", "f32"], ["LOSS", "rw", "f32"]], wg: 256, pre: REDUCE(256), body: `
  var s = 0.0;
  for (var j = lid.x; j < p.n; j = j + 256u) { s = s + PART[j]; }
  s = wsum(s, lid.x);
  if (lid.x == 0u) { LOSS[p.slot] = p.scale * s; }` };
  // E = d E + (1 - d) P
  K.ema = { u: ["n", "d:f"], b: [["P", "r", "f32"], ["E", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.n) { return; }
  E[e] = p.d * E[e] + (1.0 - p.d) * P[e];` };
  // OUT[n] = sum_i (clamp(Y, -1, 1) - T)^2 over CHW values, one workgroup per image
  K.sqdiff_img = { u: ["N", "CHW"], b: [["Y", "r", "f32"], ["T", "r", "f32"], ["OUT", "rw", "f32"]], wg: 256, pre: REDUCE(256), body: `
  if (gi >= p.N) { return; }
  var s = 0.0;
  for (var j = lid.x; j < p.CHW; j = j + 256u) { let d = clamp(Y[gi * p.CHW + j], -1.0, 1.0) - T[gi * p.CHW + j]; s = s + d * d; }
  s = wsum(s, lid.x);
  if (lid.x == 0u) { OUT[gi] = s; }` };

  // u8 NHWC images packed 4 per word -> f32 NCHW in [-1, 1], with an optional horizontal flip per image
  K.img_load = { u: ["N", "H", "W"], b: [["SRC", "r", "u32"], ["FLIP", "r", "u32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * 3u * p.H * p.W) { return; }
  var x = e % p.W;
  let y = (e / p.W) % p.H;
  let c = (e / (p.W * p.H)) % 3u;
  let n = e / (p.W * p.H * 3u);
  if (FLIP[n] != 0u) { x = p.W - 1u - x; }
  let bi = ((n * p.H + y) * p.W + x) * 3u + c;
  let by = (SRC[bi >> 2u] >> ((bi & 3u) * 8u)) & 255u;
  Y[e] = f32(by) / 127.5 - 1.0;` };
  // Y = X + SIG[n] * g, g from a counter hash of (seed, step, n, element), Box-Muller
  K.noise = { u: ["N", "CHW", "seed", "step"], b: [["X", "r", "f32"], ["SIG", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, pre: PCG, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.CHW) { return; }
  let n = e / p.CHW;
  let i = e % p.CHW;
  let k = pcg(p.seed ^ pcg(p.step ^ pcg(n)));
  let h1 = pcg(k ^ (2u * i));
  let h2 = pcg(k ^ (2u * i + 1u));
  let u1 = f32((h1 >> 8u) + 1u) * 5.9604644775390625e-8;
  let u2 = f32(h2 >> 8u) * 5.9604644775390625e-8;
  // cos(2 pi u2): quadrant reduction, then Taylor polynomials on [0, pi/2) (the GPU's cos and sin are only good to ~1e-4)
  let q4 = u2 * 4.0;
  let qk = u32(q4);
  let ph = (q4 - f32(qk)) * 1.5707963267948966;
  let p2 = ph * ph;
  let cph = 1.0 - p2 * (0.5 - p2 * (0.041666666666666664 - p2 * (0.001388888888888889 - p2 * (2.48015873015873e-5 - p2 * (2.755731922398589e-7 - p2 * 2.08767569878681e-9)))));
  let sph = ph * (1.0 - p2 * (0.16666666666666666 - p2 * (0.008333333333333333 - p2 * (0.0001984126984126984 - p2 * (2.7557319223985893e-6 - p2 * (2.505210838544172e-8 - p2 * 1.6059043836821613e-10))))));
  var cs = cph;
  if (qk == 1u) { cs = -sph; }
  if (qk == 2u) { cs = -cph; }
  if (qk == 3u) { cs = sph; }
  // -ln(u1) from the float's exponent and mantissa (the GPU's log() is only good to ~1e-4 relative, and loses
  // everything near 1): u1 = m 2^e, m in [0.707, 1.414), ln m = 2 atanh(z), z = (m - 1) / (m + 1), |z| < 0.172
  let ub = bitcast<u32>(u1);
  var ex = i32(ub >> 23u) - 127;
  var m = bitcast<f32>((ub & 8388607u) | 1065353216u);
  if (m > 1.4142135) { m = m * 0.5; ex = ex + 1; }
  let z = (m - 1.0) / (m + 1.0);
  let z2 = z * z;
  let lnm = 2.0 * z * (1.0 + z2 * (0.3333333333333333 + z2 * (0.2 + z2 * (0.14285714285714285 + z2 * (0.1111111111111111 + z2 * 0.09090909090909091)))));
  let nl = -(f32(ex) * 0.6931471805599453 + lnm);
  let g = sqrt(2.0 * nl) * cs;
  Y[e] = X[e] + SIG[n] * g;` };
  // where FLAG[n] != 0: separable [1/4, 1/2, 1/4] blur with reflect padding (index -1 -> 1, H -> H - 2); else copy
  K.blur3 = { u: ["N", "C", "H", "W"], b: [["X", "r", "f32"], ["FLAG", "r", "u32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C * p.H * p.W) { return; }
  let x = e % p.W;
  let y = (e / p.W) % p.H;
  let nc = e / (p.W * p.H);
  let n = nc / p.C;
  if (FLAG[n] == 0u) { Y[e] = X[e]; return; }
  var v = 0.0;
  for (var dy = 0u; dy < 3u; dy = dy + 1u) {
    var yy = i32(y) + i32(dy) - 1;
    if (yy < 0) { yy = 1; }
    if (yy >= i32(p.H)) { yy = i32(p.H) - 2; }
    var wy = 0.5;
    if (dy != 1u) { wy = 0.25; }
    for (var dx = 0u; dx < 3u; dx = dx + 1u) {
      var xx = i32(x) + i32(dx) - 1;
      if (xx < 0) { xx = 1; }
      if (xx >= i32(p.W)) { xx = i32(p.W) - 2; }
      var wx = 0.5;
      if (dx != 1u) { wx = 0.25; }
      v = v + wy * wx * X[(nc * p.H + u32(yy)) * p.W + u32(xx)];
    }
  }
  Y[e] = v;` };
  return K;
}

// ---- JS mirrors -----------------------------------------------------------------------------------
export function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}

// The noise kernel's g for element i of image n, in float64 (the kernel computes it in f32).
export function noiseG(seed, step, n, i) {
  const k = pcg((seed ^ pcg((step ^ pcg(n)) >>> 0)) >>> 0);
  const h1 = pcg((k ^ ((2 * i) >>> 0)) >>> 0), h2 = pcg((k ^ ((2 * i + 1) >>> 0)) >>> 0);
  const u1 = ((h1 >>> 8) + 1) * 2 ** -24, u2 = (h2 >>> 8) * 2 ** -24;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Workgroup counts: n elements at 256 per workgroup, and n (n, g) pairs at one per workgroup.
export const g256 = (n) => Math.ceil(n / 256);
