// Kernels for a magnitude-preserving GAN discriminator (arXiv 2612.25388 style: wgsl-image-diffusion's MPDisc), in
// spec.js's format. They are everything MPDisc needs beyond conv.js's 3x3 and 1x1 convolutions (xf 0, hasB 0), which
// consume the effective weights these kernels produce. Activations are NCHW f32. A conv's weights are stored in the
// kit's layout [Cin][K][K][Cout] at wOff of four same-shaped flat buffers:
//   W    the stored weights (what the optimizer updates; kept centered and unit-rms by mpw_renorm)
//   EFF  effective weights, EFF = mpw_fwd(W): what the conv kernels read as their PRM
//   GE   dL/dEFF, what conv's dw (and mpd_dw) accumulates into as their GRD
//   GRD  dL/dW = mpw_bwd(W, GE), what the optimizer reads
// Allocate each conv a [Cin*K*K*Cout] slice at the same offset in all four (no bias slot is needed: pass hasB 0 to conv.js).
//
//   mpw_fwd     per output filter (nel = Cin*K*K weights, stride Cout): EFF = center_normalize(W) / sqrt(nel), i.e.
//               c = W - mean(W), EFF = c / ((eps + |c| / sqrt(nel)) sqrt(nel)), eps = 1e-4 (EDM2's normalize())
//   mpw_bwd     GRD [+]= dL/dW from GE = dL/dEFF, the chain through the normalization and the centering
//   mpw_renorm  forced post-update normalization: W = center_normalize(W) = c / (eps + |c| / sqrt(nel)), in place
//   mp_lrelu    Y = lrelu(X, 0.2) * sqrt(2 / (1 + 0.2^2));  mp_lrelu_dx  DX [+]= DY * slope(X) * gain  (slope 1 for X > 0)
//   mp_sum      Y = lerp(A, B, t) / sqrt((1 - t)^2 + t^2) (t = 0.3 in MPDisc);  mp_sum_dx  DA [+]=, DB [+]=
//   mp_pool2    Y = 2 * avgpool2x2(X) = half the 2x2 sum (odd sizes drop the last row/column, as torch);  mp_pool2_dx
//   mpd_fwd     Y[b][co] = sum_k X[b][k] EFF[wOff + k Cout + co]: the conv's [K = Cin*Kh*Kw][Cout] weights as a matrix,
//               which is a 4x4 valid conv on a 4x4 map (X flattened [Cin][4][4]) and a 1x1 conv on a vector
//   mpd_dx      DX [+]= DY EFF^T;  mpd_dw  GE[wOff + k Cout + co] [+]= sum_b X[b][k] DY[b][co]
//   mp_softplus single workgroup over n logits D: OUT[outIdx] [+]= mean softplus(-sgn D) and
//               DD [+]= scale * d mean / dD  (sgn = +1 real, -1 fake: the non-saturating discriminator and generator terms)
//   mp_r1       finite-difference R1, r1 = mean(((D1 - D0) / sigma)^2): OUT[outIdx] [+]= r1, DD0, DD1 [+]= scale * dr1/dD
//   mp_gain     Y = PRM[gOff] X (MPDisc.gain, a scalar parameter);  mp_gain_bwd  DX [+]= gain DY, GRD[gOff] [+]= sum DY X
//   mp_scale    Y [+]= alpha X: MPDisc's constant input scale (x2) forward, and its own backward (DX [+]= alpha DY)
// No atomics: the weight-norm kernels use one workgroup per output filter, the losses and the gain gradient one
// workgroup in all, everything else one thread per element it writes. Simple kernels; correctness first, tuning later.

import { REDUCE, grid } from "./spec.js";

export const MP_EPS = 1e-4;                                  // normalize()'s eps, added to the rms
export const MP_LRELU_SLOPE = 0.2;
export const MP_LRELU_GAIN = Math.sqrt(2 / (1 + MP_LRELU_SLOPE * MP_LRELU_SLOPE));
export const MP_SUM_T = 0.3;

const IDX = /* wgsl */ `
  let i = gi * 64u + lid.x;`;
const F = (v) => v.toPrecision(9);

// The per-filter walk: filter co's weights are W[wOff + j * Cout + co], j < nel.
const WCONST = /* wgsl */ `
const MP_EPS: f32 = ${F(MP_EPS)};`;

export function mpganKernels() {
  const K = {};

  K.mpw_fwd = { u: ["nel", "Cout", "wOff"], wg: 256, pre: REDUCE(256) + WCONST, b: [["W", "r", "f32"], ["EFF", "rw", "f32"]], body: `
  if (gi >= p.Cout) { return; }
  let t = lid.x;
  let co = gi;
  var s = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) { s = s + W[p.wOff + j * p.Cout + co]; }
  let mean = wsum(s, t) / f32(p.nel);
  var q = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) { let c = W[p.wOff + j * p.Cout + co] - mean; q = q + c * c; }
  let nrm = sqrt(wsum(q, t));
  let a = sqrt(f32(p.nel));
  let sc = 1.0 / ((MP_EPS + nrm / a) * a);
  for (var j = t; j < p.nel; j = j + 256u) {
    let e = p.wOff + j * p.Cout + co;
    EFF[e] = (W[e] - mean) * sc;
  }` };

  // dEFF_i/dc_j = delta_ij / (d a) - c_i c_j / (d^2 a^2 |c|) with d = eps + |c| / a, a = sqrt(nel); the centering's
  // backward subtracts the mean of dc (the mean of the c-term is zero: sum c = 0)
  K.mpw_bwd = { u: ["nel", "Cout", "wOff", "acc"], wg: 256, pre: REDUCE(256) + WCONST,
    b: [["W", "r", "f32"], ["GE", "r", "f32"], ["GRD", "rw", "f32"]], body: `
  if (gi >= p.Cout) { return; }
  let t = lid.x;
  let co = gi;
  var s = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) { s = s + W[p.wOff + j * p.Cout + co]; }
  let mean = wsum(s, t) / f32(p.nel);
  var q = 0.0;
  var dg = 0.0;
  var sg = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) {
    let e = p.wOff + j * p.Cout + co;
    let c = W[e] - mean;
    q = q + c * c;
    dg = dg + GE[e] * c;
    sg = sg + GE[e];
  }
  let nrm = sqrt(wsum(q, t));
  let dot = wsum(dg, t);
  let gsum = wsum(sg, t);
  let a = sqrt(f32(p.nel));
  let d = MP_EPS + nrm / a;
  let k1 = 1.0 / (d * a);
  let k2 = select(0.0, dot / (d * d * a * a * nrm), nrm > 0.0);
  let m = gsum * k1 / f32(p.nel);
  for (var j = t; j < p.nel; j = j + 256u) {
    let e = p.wOff + j * p.Cout + co;
    var g = GE[e] * k1 - (W[e] - mean) * k2 - m;
    if (p.acc == 1u) { g = g + GRD[e]; }
    GRD[e] = g;
  }` };

  // each thread reads and rewrites only its own elements, after the reductions' barriers: safe in place
  K.mpw_renorm = { u: ["nel", "Cout", "wOff"], wg: 256, pre: REDUCE(256) + WCONST, b: [["W", "rw", "f32"]], body: `
  if (gi >= p.Cout) { return; }
  let t = lid.x;
  let co = gi;
  var s = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) { s = s + W[p.wOff + j * p.Cout + co]; }
  let mean = wsum(s, t) / f32(p.nel);
  var q = 0.0;
  for (var j = t; j < p.nel; j = j + 256u) { let c = W[p.wOff + j * p.Cout + co] - mean; q = q + c * c; }
  let nrm = sqrt(wsum(q, t));
  let sc = 1.0 / (MP_EPS + nrm / sqrt(f32(p.nel)));
  for (var j = t; j < p.nel; j = j + 256u) {
    let e = p.wOff + j * p.Cout + co;
    W[e] = (W[e] - mean) * sc;
  }` };

  K.mp_lrelu = { u: ["n"], wg: 64, b: [["X", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  let x = X[i];
  Y[i] = select(${F(MP_LRELU_SLOPE)} * x, x, x > 0.0) * ${F(MP_LRELU_GAIN)};` };

  K.mp_lrelu_dx = { u: ["n", "acc"], wg: 64, b: [["X", "r", "f32"], ["DY", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  var g = DY[i] * select(${F(MP_LRELU_SLOPE)}, 1.0, X[i] > 0.0) * ${F(MP_LRELU_GAIN)};
  if (p.acc == 1u) { g = g + DX[i]; }
  DX[i] = g;` };

  K.mp_sum = { u: ["n", "t:f"], wg: 64, b: [["A", "r", "f32"], ["B", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  let k = 1.0 / sqrt((1.0 - p.t) * (1.0 - p.t) + p.t * p.t);
  Y[i] = (A[i] + p.t * (B[i] - A[i])) * k;` };

  K.mp_sum_dx = { u: ["n", "t:f", "accA", "accB"], wg: 64, b: [["DY", "r", "f32"], ["DA", "rw", "f32"], ["DB", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  let k = 1.0 / sqrt((1.0 - p.t) * (1.0 - p.t) + p.t * p.t);
  var ga = DY[i] * (1.0 - p.t) * k;
  var gb = DY[i] * p.t * k;
  if (p.accA == 1u) { ga = ga + DA[i]; }
  if (p.accB == 1u) { gb = gb + DB[i]; }
  DA[i] = ga;
  DB[i] = gb;` };

  K.mp_pool2 = { u: ["N", "C", "Hin", "Win"], wg: 64, b: [["X", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  let Ho = p.Hin / 2u;
  let Wo = p.Win / 2u;
  if (i >= p.N * p.C * Ho * Wo) { return; }
  let x = i % Wo;
  let y = (i / Wo) % Ho;
  let pl = i / (Wo * Ho);
  let o = pl * p.Hin * p.Win + 2u * y * p.Win + 2u * x;
  Y[i] = 0.5 * (X[o] + X[o + 1u] + X[o + p.Win] + X[o + p.Win + 1u]);` };

  K.mp_pool2_dx = { u: ["N", "C", "Hin", "Win", "acc"], wg: 64, b: [["DY", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.C * p.Hin * p.Win) { return; }
  let Ho = p.Hin / 2u;
  let Wo = p.Win / 2u;
  let x = i % p.Win;
  let y = (i / p.Win) % p.Hin;
  let pl = i / (p.Win * p.Hin);
  var g = 0.0;
  if (y < 2u * Ho && x < 2u * Wo) { g = 0.5 * DY[pl * Ho * Wo + (y / 2u) * Wo + x / 2u]; }
  if (p.acc == 1u) { g = g + DX[i]; }
  DX[i] = g;` };

  // dense layer: thread per output; with b the slow index, neighbouring threads read neighbouring weights
  K.mpd_fwd = { u: ["B", "Kin", "Cout", "wOff"], wg: 64, b: [["X", "r", "f32"], ["EFF", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.B * p.Cout) { return; }
  let co = i % p.Cout;
  let b = i / p.Cout;
  var a = 0.0;
  for (var k = 0u; k < p.Kin; k = k + 1u) { a = a + X[b * p.Kin + k] * EFF[p.wOff + k * p.Cout + co]; }
  Y[i] = a;` };

  K.mpd_dx = { u: ["B", "Kin", "Cout", "wOff", "acc"], wg: 64, b: [["DY", "r", "f32"], ["EFF", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.B * p.Kin) { return; }
  let k = i % p.Kin;
  let b = i / p.Kin;
  var a = 0.0;
  for (var co = 0u; co < p.Cout; co = co + 1u) { a = a + DY[b * p.Cout + co] * EFF[p.wOff + k * p.Cout + co]; }
  if (p.acc == 1u) { a = a + DX[i]; }
  DX[i] = a;` };

  K.mpd_dw = { u: ["B", "Kin", "Cout", "wOff", "acc"], wg: 64, b: [["X", "r", "f32"], ["DY", "r", "f32"], ["GE", "rw", "f32"]], body: `${IDX}
  if (i >= p.Kin * p.Cout) { return; }
  let co = i % p.Cout;
  let k = i / p.Cout;
  var a = 0.0;
  for (var b = 0u; b < p.B; b = b + 1u) { a = a + X[b * p.Kin + k] * DY[b * p.Cout + co]; }
  if (p.acc == 1u) { a = a + GE[p.wOff + i]; }
  GE[p.wOff + i] = a;` };

  // numerically stable softplus(z) = max(z, 0) + log(1 + exp(-|z|)) and sigmoid(z)
  K.mp_softplus = { u: ["n", "sgn:f", "scale:f", "outIdx", "accV", "accG"], wg: 256, pre: REDUCE(256),
    b: [["D", "r", "f32"], ["OUT", "rw", "f32"], ["DD", "rw", "f32"]], body: `
  let t = lid.x;
  let inv = 1.0 / f32(p.n);
  var s = 0.0;
  for (var i = t; i < p.n; i = i + 256u) {
    let z = -p.sgn * D[i];
    let e = exp(-abs(z));
    s = s + max(z, 0.0) + log(1.0 + e);
    let sig = select(e / (1.0 + e), 1.0 / (1.0 + e), z >= 0.0);
    var g = -p.sgn * sig * inv * p.scale;
    if (p.accG == 1u) { g = g + DD[i]; }
    DD[i] = g;
  }
  let tot = wsum(s, t) * inv;
  if (t == 0u) { OUT[p.outIdx] = select(0.0, OUT[p.outIdx], p.accV == 1u) + tot; }` };

  K.mp_r1 = { u: ["n", "sigma:f", "scale:f", "outIdx", "accV", "accG"], wg: 256, pre: REDUCE(256),
    b: [["D0", "r", "f32"], ["D1", "r", "f32"], ["OUT", "rw", "f32"], ["DD0", "rw", "f32"], ["DD1", "rw", "f32"]], body: `
  let t = lid.x;
  let inv = 1.0 / f32(p.n);
  var s = 0.0;
  for (var i = t; i < p.n; i = i + 256u) {
    let q = (D1[i] - D0[i]) / p.sigma;
    s = s + q * q;
    let g = 2.0 * q / p.sigma * inv * p.scale;
    var g1 = g;
    var g0 = -g;
    if (p.accG == 1u) { g1 = g1 + DD1[i]; g0 = g0 + DD0[i]; }
    DD1[i] = g1;
    DD0[i] = g0;
  }
  let tot = wsum(s, t) * inv;
  if (t == 0u) { OUT[p.outIdx] = select(0.0, OUT[p.outIdx], p.accV == 1u) + tot; }` };

  K.mp_gain = { u: ["n", "gOff"], wg: 64, b: [["X", "r", "f32"], ["PRM", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  Y[i] = PRM[p.gOff] * X[i];` };

  K.mp_gain_bwd = { u: ["n", "gOff", "accX", "accG"], wg: 256, pre: REDUCE(256),
    b: [["X", "r", "f32"], ["DY", "r", "f32"], ["PRM", "r", "f32"], ["DX", "rw", "f32"], ["GRD", "rw", "f32"]], body: `
  let t = lid.x;
  let gain = PRM[p.gOff];
  var s = 0.0;
  for (var i = t; i < p.n; i = i + 256u) {
    s = s + DY[i] * X[i];
    var g = gain * DY[i];
    if (p.accX == 1u) { g = g + DX[i]; }
    DX[i] = g;
  }
  let tot = wsum(s, t);
  if (t == 0u) { GRD[p.gOff] = select(0.0, GRD[p.gOff], p.accG == 1u) + tot; }` };

  K.mp_scale = { u: ["n", "alpha:f", "acc"], wg: 64, b: [["X", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  var v = p.alpha * X[i];
  if (p.acc == 1u) { v = v + Y[i]; }
  Y[i] = v;` };

  return K;
}

const g64 = (n) => grid(Math.ceil(n / 64));

// Recording helpers for a SpecRunner `tr` compiled with mpganKernels(). A conv shape is s = { Cin, K, Cout, wOff }
// (K = 1 for a 1x1 conv); the weight kernels' buffers are W, EFF, GE, GRD as described at the top.
const nel = (s) => s.Cin * s.K * s.K;
export function recordMpwFwd(tr, s, { W, EFF }) { tr.op("mpw_fwd", [W, EFF], { nel: nel(s), Cout: s.Cout, wOff: s.wOff }, s.Cout); }
export function recordMpwBwd(tr, s, { W, GE, GRD }) { tr.op("mpw_bwd", [W, GE, GRD], { nel: nel(s), Cout: s.Cout, wOff: s.wOff, acc: s.acc ?? 0 }, s.Cout); }
export function recordMpwRenorm(tr, s, { W }) { tr.op("mpw_renorm", [W], { nel: nel(s), Cout: s.Cout, wOff: s.wOff }, s.Cout); }

// n = element count
export function recordMpLrelu(tr, n, { X, Y }) { tr.op("mp_lrelu", [X, Y], { n }, g64(n)); }
export function recordMpLreluDx(tr, n, { X, DY, DX }, acc = 0) { tr.op("mp_lrelu_dx", [X, DY, DX], { n, acc }, g64(n)); }
export function recordMpSum(tr, n, { A, B, Y }, t = MP_SUM_T) { tr.op("mp_sum", [A, B, Y], { n, t }, g64(n)); }
export function recordMpSumDx(tr, n, { DY, DA, DB }, { t = MP_SUM_T, accA = 0, accB = 0 } = {}) { tr.op("mp_sum_dx", [DY, DA, DB], { n, t, accA, accB }, g64(n)); }
export function recordMpScale(tr, n, { X, Y }, alpha, acc = 0) { tr.op("mp_scale", [X, Y], { n, alpha, acc }, g64(n)); }

// s = { N, C, Hin, Win }: the output is [N, C, Hin >> 1, Win >> 1]
export function recordMpPool2(tr, s, { X, Y }) { tr.op("mp_pool2", [X, Y], s, g64(s.N * s.C * (s.Hin >> 1) * (s.Win >> 1))); }
export function recordMpPool2Dx(tr, s, { DY, DX }) { tr.op("mp_pool2_dx", [DY, DX], { ...s, acc: s.acc ?? 0 }, g64(s.N * s.C * s.Hin * s.Win)); }

// Dense layer, s = { B, Kin, Cout, wOff }. dx acc defaults to 0, dw acc to 1 (gradients accumulate), as in conv.js.
export function recordMpdFwd(tr, s, { X, EFF, Y }) { tr.op("mpd_fwd", [X, EFF, Y], { ...s }, g64(s.B * s.Cout)); }
export function recordMpdDx(tr, s, { DY, EFF, DX }) { tr.op("mpd_dx", [DY, EFF, DX], { ...s, acc: s.acc ?? 0 }, g64(s.B * s.Kin)); }
export function recordMpdDw(tr, s, { X, DY, GE }) { tr.op("mpd_dw", [X, DY, GE], { ...s, acc: s.acc ?? 1 }, g64(s.Kin * s.Cout)); }

// Losses on n logits. s = { n, sgn, scale = 1, outIdx = 0, accV = 0, accG = 0 }; one workgroup.
export function recordMpSoftplus(tr, s, { D, OUT, DD }) { tr.op("mp_softplus", [D, OUT, DD], { scale: 1, outIdx: 0, accV: 0, accG: 0, ...s }, 1); }
// s = { n, sigma, scale = 1, outIdx = 0, accV = 0, accG = 0 }
export function recordMpR1(tr, s, { D0, D1, OUT, DD0, DD1 }) { tr.op("mp_r1", [D0, D1, OUT, DD0, DD1], { scale: 1, outIdx: 0, accV: 0, accG: 0, ...s }, 1); }

// The scalar gain at PRM[gOff] (gradient into GRD[gOff]); n = number of logits.
export function recordMpGain(tr, s, { X, PRM, Y }) { tr.op("mp_gain", [X, PRM, Y], { n: s.n, gOff: s.gOff }, g64(s.n)); }
export function recordMpGainBwd(tr, s, { X, DY, PRM, DX, GRD }) { tr.op("mp_gain_bwd", [X, DY, PRM, DX, GRD], { accX: 0, accG: 1, ...s }, 1); }
