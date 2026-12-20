// Kernels a diffusion U-Net needs beyond conv.js, convnorm.js and kernels.js (wgsl-image-diffusion's trainer):
// the stride-2 3x3 conv (forward, input gradient, weight gradient), per-(image, channel) FiLM on the GroupNorm
// state and its backward, NCHW <-> token-major transposes for attention (kernels.js attn on S = H*W pixel
// tokens), nearest-up + channel concat and its backward, bias and SiLU helpers for the embedding MLP, and the
// mean-squared-error loss. Spec format of spec.js; activations NCHW f32.
//
// Stride-2 conv: pad 1, Hout = Hin / 2. Weights in PRM at wOff as [Cin][3][3][Cout] then the bias row (as conv.js).
//   conv3s2     Y = [acc*Y] + b + sum W X(2y + ky - 1, 2x + kx - 1)           thread per output element
//   conv3s2_dx  DX = [acc*DX] + the transposed conv of DY                      thread per input element
//   conv3s2_dw  GRD[wOff + r*Cout + co] (+)= sum over n and output pixels      thread per (row r, co); row Cin*9 is the bias
// FiLM: z = a x + b is the GroupNorm affine in GNS (convnorm.js layout, interleaved a, b per (n, c)); FiLM scales and
// shifts the norm output, z' = z (1 + sc) + sh, so the conv that applies z' on load needs only a' = a (1 + sc),
// b' = b (1 + sc) + sh. E[n, 0..C) = sc, E[n, C..2C) = sh (the emb Linear's output).
//   film        GF = film(GN, E): writes the modified (a', b') pairs; GN stays untouched for the backward
//   film_bwd    per (n, c) workgroup: dz' = DA * silu'(a' x + b'); DZ = dz' (1 + sc) (the gradient w.r.t. the plain GroupNorm
//               output, to be fed to gn_bwd_red / gn_bwd_dx with act = 0); DE[n, c] = sum dz' z, DE[n, C + c] = sum dz'
//               (z = a x + b of the unmodified GN).

import { REDUCE } from "./spec.js";

const SILU = /* wgsl */ `
fn silu_(z: f32) -> f32 { return z / (1.0 + exp(-z)); }
fn dsilu_(z: f32) -> f32 { let s = 1.0 / (1.0 + exp(-z)); return s * (1.0 + z * (1.0 - s)); }`;

export function unetKernels() {
  const K = {};
  K.conv3s2 = { u: ["N", "Cin", "Hin", "Win", "Cout", "wOff", "hasB", "acc"], b: [["X", "r", "f32"], ["PRM", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let Ho = p.Hin / 2u;
  let Wo = p.Win / 2u;
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.Cout * Ho * Wo) { return; }
  let x = e % Wo;
  let y = (e / Wo) % Ho;
  let co = (e / (Wo * Ho)) % p.Cout;
  let n = e / (Wo * Ho * p.Cout);
  var s = 0.0;
  if (p.hasB == 1u) { s = PRM[p.wOff + p.Cin * 9u * p.Cout + co]; }
  for (var ci = 0u; ci < p.Cin; ci = ci + 1u) {
    for (var ky = 0u; ky < 3u; ky = ky + 1u) {
      let iy = i32(2u * y + ky) - 1;
      if (iy < 0 || iy >= i32(p.Hin)) { continue; }
      for (var kx = 0u; kx < 3u; kx = kx + 1u) {
        let ix = i32(2u * x + kx) - 1;
        if (ix < 0 || ix >= i32(p.Win)) { continue; }
        s = s + PRM[p.wOff + (ci * 9u + ky * 3u + kx) * p.Cout + co] * X[((n * p.Cin + ci) * p.Hin + u32(iy)) * p.Win + u32(ix)];
      }
    }
  }
  if (p.acc == 1u) { s = s + Y[e]; }
  Y[e] = s;` };
  K.conv3s2_dx = { u: ["N", "Cin", "Hin", "Win", "Cout", "wOff", "acc"], b: [["DY", "r", "f32"], ["PRM", "r", "f32"], ["DX", "rw", "f32"]], wg: 256, body: `
  let Ho = p.Hin / 2u;
  let Wo = p.Win / 2u;
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.Cin * p.Hin * p.Win) { return; }
  let x = e % p.Win;
  let y = (e / p.Win) % p.Hin;
  let ci = (e / (p.Win * p.Hin)) % p.Cin;
  let n = e / (p.Win * p.Hin * p.Cin);
  var s = 0.0;
  for (var ky = 0u; ky < 3u; ky = ky + 1u) {
    let ty = i32(y) + 1 - i32(ky);
    if (ty < 0 || (ty & 1) != 0 || ty / 2 >= i32(Ho)) { continue; }
    for (var kx = 0u; kx < 3u; kx = kx + 1u) {
      let tx = i32(x) + 1 - i32(kx);
      if (tx < 0 || (tx & 1) != 0 || tx / 2 >= i32(Wo)) { continue; }
      let ob = u32(ty / 2) * Wo + u32(tx / 2);
      let wb = p.wOff + (ci * 9u + ky * 3u + kx) * p.Cout;
      for (var co = 0u; co < p.Cout; co = co + 1u) { s = s + PRM[wb + co] * DY[(n * p.Cout + co) * Ho * Wo + ob]; }
    }
  }
  if (p.acc == 1u) { s = s + DX[e]; }
  DX[e] = s;` };
  K.conv3s2_dw = { u: ["N", "Cin", "Hin", "Win", "Cout", "wOff", "hasB", "acc"], b: [["X", "r", "f32"], ["DY", "r", "f32"], ["GRD", "rw", "f32"]], wg: 256, body: `
  let Ho = p.Hin / 2u;
  let Wo = p.Win / 2u;
  let e = gi * 256u + lid.x;
  let rows = p.Cin * 9u + p.hasB;
  if (e >= rows * p.Cout) { return; }
  let co = e % p.Cout;
  let r = e / p.Cout;
  var s = 0.0;
  for (var n = 0u; n < p.N; n = n + 1u) {
    let db = (n * p.Cout + co) * Ho * Wo;
    if (r == p.Cin * 9u) {
      for (var j = 0u; j < Ho * Wo; j = j + 1u) { s = s + DY[db + j]; }
    } else {
      let ci = r / 9u;
      let ky = (r % 9u) / 3u;
      let kx = r % 3u;
      for (var y = 0u; y < Ho; y = y + 1u) {
        let iy = i32(2u * y + ky) - 1;
        if (iy < 0 || iy >= i32(p.Hin)) { continue; }
        for (var x = 0u; x < Wo; x = x + 1u) {
          let ix = i32(2u * x + kx) - 1;
          if (ix < 0 || ix >= i32(p.Win)) { continue; }
          s = s + X[((n * p.Cin + ci) * p.Hin + u32(iy)) * p.Win + u32(ix)] * DY[db + y * Wo + x];
        }
      }
    }
  }
  let gi2 = p.wOff + e;
  if (p.acc == 1u) { s = s + GRD[gi2]; }
  GRD[gi2] = s;` };

  K.film = { u: ["N", "C"], b: [["GN", "r", "f32"], ["E", "r", "f32"], ["GF", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C) { return; }
  let n = e / p.C;
  let c = e % p.C;
  let sc = 1.0 + E[n * 2u * p.C + c];
  let sh = E[n * 2u * p.C + p.C + c];
  GF[2u * e] = GN[2u * e] * sc;
  GF[2u * e + 1u] = GN[2u * e + 1u] * sc + sh;` };
  K.film_bwd = { u: ["N", "C", "HW"], b: [["X", "r", "f32"], ["GN", "r", "f32"], ["GF", "r", "f32"], ["E", "r", "f32"], ["DA", "r", "f32"], ["DZ", "rw", "f32"], ["DE", "rw", "f32"]],
    wg: 256, pre: REDUCE(256) + SILU, body: `
  if (gi >= p.N * p.C) { return; }
  let n = gi / p.C;
  let c = gi % p.C;
  let sc = 1.0 + E[n * 2u * p.C + c];
  let a0 = GN[2u * gi];
  let b0 = GN[2u * gi + 1u];
  let a1 = GF[2u * gi];
  let b1 = GF[2u * gi + 1u];
  var s0 = 0.0;
  var s1 = 0.0;
  for (var j = lid.x; j < p.HW; j = j + 256u) {
    let x = X[gi * p.HW + j];
    let d = DA[gi * p.HW + j] * dsilu_(a1 * x + b1);
    s0 = s0 + d * (a0 * x + b0);
    s1 = s1 + d;
    DZ[gi * p.HW + j] = d * sc;
  }
  s0 = wsum(s0, lid.x);
  s1 = wsum(s1, lid.x);
  if (lid.x == 0u) { DE[n * 2u * p.C + c] = s0; DE[n * 2u * p.C + p.C + c] = s1; }` };

  // NCHW <-> token-major rows. to_tok: Y[(n*HW + p)*ld + colOff + c] (+)= X[(n*Cx + cxOff + c)*HW + p], c < C.
  // from_tok: Y[(n*Cy + cyOff + c)*HW + p] (+)= X[(n*HW + p)*ld + colOff + c].
  K.to_tok = { u: ["N", "C", "HW", "Cx", "cxOff", "ld", "colOff", "acc"], b: [["X", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C * p.HW) { return; }
  let c = e % p.C;
  let q = (e / p.C) % p.HW;
  let n = e / (p.C * p.HW);
  let yi = (n * p.HW + q) * p.ld + p.colOff + c;
  var v = X[(n * p.Cx + p.cxOff + c) * p.HW + q];
  if (p.acc == 1u) { v = v + Y[yi]; }
  Y[yi] = v;` };
  K.from_tok = { u: ["N", "C", "HW", "Cy", "cyOff", "ld", "colOff", "acc"], b: [["X", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C * p.HW) { return; }
  let c = e % p.C;
  let q = (e / p.C) % p.HW;
  let n = e / (p.C * p.HW);
  let yi = (n * p.Cy + p.cyOff + c) * p.HW + q;
  var v = X[(n * p.HW + q) * p.ld + p.colOff + c];
  if (p.acc == 1u) { v = v + Y[yi]; }
  Y[yi] = v;` };

  // Y [N, C1 + C2, Ho, Wo] = [A replicated 2^sh times nearest (A is [N, C1, Ho >> sh, Wo >> sh]), B [N, C2, Ho, Wo]]
  K.cat_up = { u: ["N", "C1", "C2", "Ho", "Wo", "sh"], b: [["A", "r", "f32"], ["B", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  let C = p.C1 + p.C2;
  if (e >= p.N * C * p.Ho * p.Wo) { return; }
  let x = e % p.Wo;
  let y = (e / p.Wo) % p.Ho;
  let c = (e / (p.Wo * p.Ho)) % C;
  let n = e / (p.Wo * p.Ho * C);
  if (c < p.C1) {
    let Hl = p.Ho >> p.sh;
    let Wl = p.Wo >> p.sh;
    Y[e] = A[((n * p.C1 + c) * Hl + (y >> p.sh)) * Wl + (x >> p.sh)];
  } else {
    Y[e] = B[((n * p.C2 + c - p.C1) * p.Ho + y) * p.Wo + x];
  }` };
  // DA (+)= the 2^sh x 2^sh block sums of DY's first C1 channels; DB (+)= its last C2 channels
  K.cat_bwd_a = { u: ["N", "C1", "C2", "Ho", "Wo", "sh", "acc"], b: [["DY", "r", "f32"], ["DA", "rw", "f32"]], wg: 256, body: `
  let Hl = p.Ho >> p.sh;
  let Wl = p.Wo >> p.sh;
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C1 * Hl * Wl) { return; }
  let x = e % Wl;
  let y = (e / Wl) % Hl;
  let c = (e / (Wl * Hl)) % p.C1;
  let n = e / (Wl * Hl * p.C1);
  let m = 1u << p.sh;
  var s = 0.0;
  for (var dy = 0u; dy < m; dy = dy + 1u) {
    for (var dx = 0u; dx < m; dx = dx + 1u) {
      s = s + DY[((n * (p.C1 + p.C2) + c) * p.Ho + y * m + dy) * p.Wo + x * m + dx];
    }
  }
  if (p.acc == 1u) { s = s + DA[e]; }
  DA[e] = s;` };
  K.cat_bwd_b = { u: ["N", "C1", "C2", "Ho", "Wo", "acc"], b: [["DY", "r", "f32"], ["DB", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.C2 * p.Ho * p.Wo) { return; }
  let q = e % (p.Ho * p.Wo);
  let c = (e / (p.Ho * p.Wo)) % p.C2;
  let n = e / (p.Ho * p.Wo * p.C2);
  var s = DY[((n * (p.C1 + p.C2) + p.C1 + c) * p.Ho * p.Wo) + q];
  if (p.acc == 1u) { s = s + DB[e]; }
  DB[e] = s;` };

  // Y[r*C + c] += PRM[bOff + c]
  K.bias_add = { u: ["R", "C", "bOff"], b: [["PRM", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.R * p.C) { return; }
  Y[e] = Y[e] + PRM[p.bOff + e % p.C];` };
  // G[gOff + c] (+)= sum_r X[r*C + c]
  K.colsum_g = { u: ["R", "C", "gOff", "acc"], b: [["X", "r", "f32"], ["G", "rw", "f32"]], wg: 256, body: `
  let c = gi * 256u + lid.x;
  if (c >= p.C) { return; }
  var s = 0.0;
  for (var r = 0u; r < p.R; r = r + 1u) { s = s + X[r * p.C + c]; }
  if (p.acc == 1u) { s = s + G[p.gOff + c]; }
  G[p.gOff + c] = s;` };
  K.silu_f = { u: ["n"], b: [["X", "r", "f32"], ["Y", "rw", "f32"]], wg: 256, pre: SILU, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.n) { return; }
  Y[e] = silu_(X[e]);` };
  // DX (+)= DA * silu'(X)
  K.silu_bwd = { u: ["n", "acc"], b: [["X", "r", "f32"], ["DA", "r", "f32"], ["DX", "rw", "f32"]], wg: 256, pre: SILU, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.n) { return; }
  var v = DA[e] * dsilu_(X[e]);
  if (p.acc == 1u) { v = v + DX[e]; }
  DX[e] = v;` };
  // mean-squared error: DY = 2 inv (Y - T), PART[wg] = sum (Y - T)^2 over the workgroup's 256 values (psum scales by inv)
  K.mse_loss = { u: ["n", "inv:f"], b: [["Y", "r", "f32"], ["T", "r", "f32"], ["DY", "rw", "f32"], ["PART", "rw", "f32"]], wg: 256, pre: REDUCE(256), body: `
  let e = gi * 256u + lid.x;
  var a = 0.0;
  if (e < p.n) {
    let d = Y[e] - T[e];
    a = d * d;
    DY[e] = 2.0 * p.inv * d;
  }
  let tot = wsum(a, lid.x);
  if (lid.x == 0u) { PART[gi] = tot; }` };
  // rectified-flow batch: XT = (1 - t[n]) X0 + t[n] EPS, TGT = EPS - X0, for N images of CHW values
  K.flow_mix = { u: ["N", "CHW"], b: [["X0", "r", "f32"], ["EPS", "r", "f32"], ["TT", "r", "f32"], ["XT", "rw", "f32"], ["TGT", "rw", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.N * p.CHW) { return; }
  let t = TT[e / p.CHW];
  XT[e] = (1.0 - t) * X0[e] + t * EPS[e];
  TGT[e] = EPS[e] - X0[e];` };
  // AdamW over the range lo <= e < hi only: the maths of kernels.js's adamw (same clip from NRM, same bias corrections), one learning rate
  // lr for the range. Dispatch it over the whole of n (or just the range's workgroups, with an e offset of gi * 256 as in adamw).
  K.adamw_seg = { u: ["n", "lo", "hi", "lr:f", "wd:f", "b1:f", "b2:f", "eps:f", "bc1:f", "bc2s:f", "clip:f"],
    b: [["P", "rw", "f32"], ["G", "r", "f32"], ["M", "rw", "f32"], ["V", "rw", "f32"], ["NRM", "r", "f32"]], wg: 256, body: `
  let e = gi * 256u + lid.x;
  if (e >= p.n || e < p.lo || e >= p.hi) { return; }
  let cf = min(1.0, p.clip / (NRM[0] + 1e-6));
  let g = G[e] * cf;
  let lr = p.lr;
  let w = P[e] * (1.0 - lr * p.wd);
  let m = p.b1 * M[e] + (1.0 - p.b1) * g;
  let v = p.b2 * V[e] + (1.0 - p.b2) * g * g;
  M[e] = m;
  V[e] = v;
  P[e] = w - (lr / p.bc1) * m / (sqrt(v) / p.bc2s + p.eps);` };
  return K;
}

export const g256 = (n) => Math.ceil(n / 256);

// Recording helpers for a SpecRunner `tr` compiled with unetKernels(). s = { N, Cin, Hin, Win, Cout, wOff, hasB, acc }.
export function recordConv3s2(tr, s, { X, PRM, Y }) {
  tr.op("conv3s2", [X, PRM, Y], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, wOff: s.wOff, hasB: s.hasB ?? 1, acc: s.acc ?? 0 },
    g256(s.N * s.Cout * (s.Hin / 2) * (s.Win / 2)));
}
export function recordConv3s2Dx(tr, s, { DY, PRM, DX }) {
  tr.op("conv3s2_dx", [DY, PRM, DX], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, wOff: s.wOff, acc: s.acc ?? 0 }, g256(s.N * s.Cin * s.Hin * s.Win));
}
export function recordConv3s2Dw(tr, s, { X, DY, GRD }) {
  tr.op("conv3s2_dw", [X, DY, GRD], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, wOff: s.wOff, hasB: s.hasB ?? 1, acc: s.acc ?? 1 },
    g256((s.Cin * 9 + (s.hasB ?? 1)) * s.Cout));
}
