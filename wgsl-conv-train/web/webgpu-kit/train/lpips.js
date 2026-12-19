// Kernels for LPIPS (the `lpips` package, net="alex", version 0.1) and its gradient with respect to an input
// image, in spec.js's format. The AlexNet weights are frozen, so there is no weight gradient. Activations
// are NCHW f32; a conv's weights sit in PRM at wOff as [Cin][K][K][Cout], the bias right after
// (wOff + Cin*K*K*Cout), as in conv.js. No atomics: every backward is a gather, one thread per element it writes.
// Simple one-thread-per-output kernels; correctness first, tuning later.
//
//   lconv       Y = [relu](b + sum W * pad0(X)), any K, stride, zero pad
//   lconv_dx    DX [+]= gather of DY * [Y > 0 when relu] through the flipped taps (stride-aware)
//   mpool       3x3 stride 2 maxpool, no padding; IDX = flat index (y*Win+x) of the first maximum in the plane
//   mpool_dx    DX [+]= the DY whose window's argmax is this element (gather over the overlapping windows)
//   lp_scale    ScalingLayer (X - shift) / scale per channel (bwd: DX = DY / scale; clamp = 1: of clamp(X, -1, 1))
//   lp_norm     per-pixel Y = X / (sqrt(sum_c X^2) + 1e-10); lp_norm_dx its backward
//   lp_lin      OUT[n] [+]= mean_pix sum_c w_c (F0 - F1)^2 (w at PRM[wOff + c]); lp_lin_dx: gradient w.r.t. F0
//               (sgn = -1 for F1), scaled by the upstream gradient GL[n]
//   clamp_dx    DX [+]= DY where -1 <= X <= 1, else 0
// The LPIPS value is the sum of lp_lin over the five layers relu1..relu5 (acc = 1 after the first).

import { REDUCE, grid } from "./spec.js";

export const LP_SHIFT = [-0.030, -0.088, -0.188];
export const LP_SCALE = [0.458, 0.448, 0.450];
export const LP_EPS = 1e-10;

const IDX = /* wgsl */ `
  let i = gi * 64u + lid.x;`;

export function lpipsKernels() {
  const K = {};
  K.lconv = { u: ["N", "Cin", "Hin", "Win", "Cout", "Hout", "Wout", "K", "stride", "pad", "wOff", "relu"], wg: 64,
    b: [["X", "r", "f32"], ["PRM", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.Cout * p.Hout * p.Wout) { return; }
  let x = i % p.Wout;
  let y = (i / p.Wout) % p.Hout;
  let co = (i / (p.Wout * p.Hout)) % p.Cout;
  let n = i / (p.Wout * p.Hout * p.Cout);
  var a = PRM[p.wOff + p.Cin * p.K * p.K * p.Cout + co];
  for (var ci = 0u; ci < p.Cin; ci = ci + 1u) {
    for (var ky = 0u; ky < p.K; ky = ky + 1u) {
      let iy = i32(y * p.stride + ky) - i32(p.pad);
      if (iy < 0 || iy >= i32(p.Hin)) { continue; }
      for (var kx = 0u; kx < p.K; kx = kx + 1u) {
        let ix = i32(x * p.stride + kx) - i32(p.pad);
        if (ix < 0 || ix >= i32(p.Win)) { continue; }
        a = a + PRM[p.wOff + ((ci * p.K + ky) * p.K + kx) * p.Cout + co] * X[((n * p.Cin + ci) * p.Hin + u32(iy)) * p.Win + u32(ix)];
      }
    }
  }
  if (p.relu == 1u) { a = max(a, 0.0); }
  Y[i] = a;` };

  K.lconv_dx = { u: ["N", "Cin", "Hin", "Win", "Cout", "Hout", "Wout", "K", "stride", "pad", "wOff", "relu", "acc"], wg: 64,
    b: [["DY", "r", "f32"], ["Y", "r", "f32"], ["PRM", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.Cin * p.Hin * p.Win) { return; }
  let x = i % p.Win;
  let y = (i / p.Win) % p.Hin;
  let ci = (i / (p.Win * p.Hin)) % p.Cin;
  let n = i / (p.Win * p.Hin * p.Cin);
  let ay = i32(y + p.pad);
  let ax = i32(x + p.pad);
  let ky0 = u32(ay) % p.stride;
  let kx0 = u32(ax) % p.stride;
  var a = 0.0;
  for (var ky = ky0; ky < p.K; ky = ky + p.stride) {
    let oy = (ay - i32(ky)) / i32(p.stride);
    if (ay - i32(ky) < 0) { break; }
    if (oy >= i32(p.Hout)) { continue; }
    for (var kx = kx0; kx < p.K; kx = kx + p.stride) {
      let ox = (ax - i32(kx)) / i32(p.stride);
      if (ax - i32(kx) < 0) { break; }
      if (ox >= i32(p.Wout)) { continue; }
      for (var co = 0u; co < p.Cout; co = co + 1u) {
        let yi = ((n * p.Cout + co) * p.Hout + u32(oy)) * p.Wout + u32(ox);
        if (p.relu == 1u && Y[yi] <= 0.0) { continue; }
        a = a + DY[yi] * PRM[p.wOff + ((ci * p.K + ky) * p.K + kx) * p.Cout + co];
      }
    }
  }
  if (p.acc == 1u) { a = a + DX[i]; }
  DX[i] = a;` };

  K.mpool = { u: ["N", "C", "Hin", "Win", "Hout", "Wout"], wg: 64,
    b: [["X", "r", "f32"], ["Y", "rw", "f32"], ["IDX", "rw", "u32"]], body: `${IDX}
  if (i >= p.N * p.C * p.Hout * p.Wout) { return; }
  let x = i % p.Wout;
  let y = (i / p.Wout) % p.Hout;
  let pl = i / (p.Wout * p.Hout);
  var best = -3.0e38;
  var bi = 0u;
  for (var ky = 0u; ky < 3u; ky = ky + 1u) {
    for (var kx = 0u; kx < 3u; kx = kx + 1u) {
      let pi = (2u * y + ky) * p.Win + 2u * x + kx;
      let v = X[pl * p.Hin * p.Win + pi];
      if (v > best) { best = v; bi = pi; }
    }
  }
  Y[i] = best;
  IDX[i] = bi;` };

  K.mpool_dx = { u: ["N", "C", "Hin", "Win", "Hout", "Wout", "acc"], wg: 64,
    b: [["DY", "r", "f32"], ["IDX", "r", "u32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.C * p.Hin * p.Win) { return; }
  let x = i % p.Win;
  let y = (i / p.Win) % p.Hin;
  let pl = i / (p.Win * p.Hin);
  let oy0 = select(0u, (y - 1u) / 2u, y >= 2u);
  let ox0 = select(0u, (x - 1u) / 2u, x >= 2u);
  let oy1 = min(y / 2u, p.Hout - 1u);
  let ox1 = min(x / 2u, p.Wout - 1u);
  var a = 0.0;
  for (var oy = oy0; oy <= oy1; oy = oy + 1u) {
    for (var ox = ox0; ox <= ox1; ox = ox + 1u) {
      let o = pl * p.Hout * p.Wout + oy * p.Wout + ox;
      if (IDX[o] == y * p.Win + x) { a = a + DY[o]; }
    }
  }
  if (p.acc == 1u) { a = a + DX[i]; }
  DX[i] = a;` };

  K.lp_scale = { u: ["N", "HW", "bwd", "clamp"], wg: 64, b: [["X", "r", "f32"], ["Y", "rw", "f32"]], pre: `
const SHIFT = array<f32, 3>(${LP_SHIFT.map((v) => v.toFixed(3)).join(", ")});
const SCALE = array<f32, 3>(${LP_SCALE.map((v) => v.toFixed(3)).join(", ")});`, body: `${IDX}
  if (i >= p.N * 3u * p.HW) { return; }
  let c = (i / p.HW) % 3u;
  let v = select(X[i], clamp(X[i], -1.0, 1.0), p.clamp == 1u);
  Y[i] = select((v - SHIFT[c]) / SCALE[c], X[i] / SCALE[c], p.bwd == 1u);` };

  K.lp_norm = { u: ["N", "C", "HW"], wg: 64, b: [["X", "r", "f32"], ["Y", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.HW) { return; }
  let n = i / p.HW;
  let q = i % p.HW;
  let base = n * p.C * p.HW + q;
  var s = 0.0;
  for (var c = 0u; c < p.C; c = c + 1u) { let v = X[base + c * p.HW]; s = s + v * v; }
  let d = sqrt(s) + ${LP_EPS};
  for (var c = 0u; c < p.C; c = c + 1u) { Y[base + c * p.HW] = X[base + c * p.HW] / d; }` };

  // dx_c = dy_c / d - x_c * (sum_k dy_k x_k) / (d^2 * norm), d = norm + eps
  K.lp_norm_dx = { u: ["N", "C", "HW", "acc"], wg: 64, b: [["X", "r", "f32"], ["DY", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.HW) { return; }
  let n = i / p.HW;
  let q = i % p.HW;
  let base = n * p.C * p.HW + q;
  var s = 0.0;
  var dot = 0.0;
  for (var c = 0u; c < p.C; c = c + 1u) { let v = X[base + c * p.HW]; s = s + v * v; dot = dot + v * DY[base + c * p.HW]; }
  let nr = sqrt(s);
  let d = nr + ${LP_EPS};
  let k = select(0.0, dot / (d * d * nr), nr > 0.0);
  for (var c = 0u; c < p.C; c = c + 1u) {
    var g = DY[base + c * p.HW] / d - X[base + c * p.HW] * k;
    if (p.acc == 1u) { g = g + DX[base + c * p.HW]; }
    DX[base + c * p.HW] = g;
  }` };

  K.lp_lin = { u: ["N", "C", "HW", "wOff", "acc"], wg: 256, pre: REDUCE(256),
    b: [["F0", "r", "f32"], ["F1", "r", "f32"], ["PRM", "r", "f32"], ["OUT", "rw", "f32"]], body: `
  if (gi >= p.N) { return; }
  let t = lid.x;
  var s = 0.0;
  for (var q = t; q < p.HW; q = q + 256u) {
    for (var c = 0u; c < p.C; c = c + 1u) {
      let d = F0[(gi * p.C + c) * p.HW + q] - F1[(gi * p.C + c) * p.HW + q];
      s = s + PRM[p.wOff + c] * d * d;
    }
  }
  let tot = wsum(s, t) / f32(p.HW);
  if (t == 0u) { OUT[gi] = select(0.0, OUT[gi], p.acc == 1u) + tot; }` };

  K.lp_lin_dx = { u: ["N", "C", "HW", "wOff", "sgn:f", "acc"], wg: 64,
    b: [["F0", "r", "f32"], ["F1", "r", "f32"], ["PRM", "r", "f32"], ["GL", "r", "f32"], ["DF", "rw", "f32"]], body: `${IDX}
  if (i >= p.N * p.C * p.HW) { return; }
  let c = (i / p.HW) % p.C;
  let n = i / (p.HW * p.C);
  var g = GL[n] * p.sgn * 2.0 * PRM[p.wOff + c] * (F0[i] - F1[i]) / f32(p.HW);
  if (p.acc == 1u) { g = g + DF[i]; }
  DF[i] = g;` };

  K.clamp_dx = { u: ["n", "acc"], wg: 64, b: [["X", "r", "f32"], ["DY", "r", "f32"], ["DX", "rw", "f32"]], body: `${IDX}
  if (i >= p.n) { return; }
  var g = select(0.0, DY[i], X[i] >= -1.0 && X[i] <= 1.0);
  if (p.acc == 1u) { g = g + DX[i]; }
  DX[i] = g;` };
  return K;
}

const g64 = (n) => grid(Math.ceil(n / 64));
export const convOut = (h, k, stride, pad) => Math.floor((h + 2 * pad - k) / stride) + 1;
export const poolOut = (h) => Math.floor((h - 3) / 2) + 1;

// Recording helpers for a SpecRunner `tr` compiled with lpipsKernels().
// s = { N, Cin, Hin, Win, Cout, K, stride, pad, wOff, relu, acc }; Hout/Wout are derived.
const cv = (s) => ({ ...s, Hout: convOut(s.Hin, s.K, s.stride, s.pad), Wout: convOut(s.Win, s.K, s.stride, s.pad), relu: s.relu ?? 0, acc: s.acc ?? 0 });
export function recordLconv(tr, s, { X, PRM, Y }) {
  const v = cv(s);
  tr.op("lconv", [X, PRM, Y], v, g64(v.N * v.Cout * v.Hout * v.Wout));
}
export function recordLconvDx(tr, s, { DY, Y, PRM, DX }) {
  const v = cv(s);
  tr.op("lconv_dx", [DY, Y, PRM, DX], v, g64(v.N * v.Cin * v.Hin * v.Win));
}
export function recordMpool(tr, s, { X, Y, IDX }) {
  const v = { ...s, Hout: poolOut(s.Hin), Wout: poolOut(s.Win) };
  tr.op("mpool", [X, Y, IDX], v, g64(v.N * v.C * v.Hout * v.Wout));
}
export function recordMpoolDx(tr, s, { DY, IDX, DX }) {
  const v = { ...s, Hout: poolOut(s.Hin), Wout: poolOut(s.Win), acc: s.acc ?? 0 };
  tr.op("mpool_dx", [DY, IDX, DX], v, g64(v.N * v.C * v.Hin * v.Win));
}
export function recordLpScale(tr, s, { X, Y }) { tr.op("lp_scale", [X, Y], { N: s.N, HW: s.HW, bwd: s.bwd ?? 0, clamp: s.clamp ?? 0 }, g64(s.N * 3 * s.HW)); }
export function recordLpNorm(tr, s, { X, Y }) { tr.op("lp_norm", [X, Y], s, g64(s.N * s.HW)); }
export function recordLpNormDx(tr, s, { X, DY, DX }) { tr.op("lp_norm_dx", [X, DY, DX], { acc: 0, ...s }, g64(s.N * s.HW)); }
export function recordLpLin(tr, s, { F0, F1, PRM, OUT }) { tr.op("lp_lin", [F0, F1, PRM, OUT], { acc: 0, ...s }, s.N); }
export function recordLpLinDx(tr, s, { F0, F1, PRM, GL, DF }) { tr.op("lp_lin_dx", [F0, F1, PRM, GL, DF], { sgn: 1, acc: 0, ...s }, g64(s.N * s.C * s.HW)); }
export function recordClampDx(tr, n, { X, DY, DX }, acc = 0) { tr.op("clamp_dx", [X, DY, DX], { n, acc }, g64(n)); }
