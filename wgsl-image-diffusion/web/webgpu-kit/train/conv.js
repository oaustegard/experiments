// Convolution kernels for training small conv nets in WebGPU: forward, input gradient and weight
// gradient, in spec.js's format. Tiling ported from wgsl-image-diffusion's WGSL_CONV2 (8x8 output
// pixels x 32 output channels per workgroup, 64 threads, input channels in blocks of CIB), minus its f16
// and split-K paths. Activations are NCHW f32; a conv's weights sit in PRM at wOff as [Cin][K][K][Cout],
// the bias right after (wOff + Cin*K*K*Cout), so the weight-gradient's bias row lands in place.
//
// The input transform T is fused into every kernel that reads the stored (low-res) activation X:
//   T(X)[n,ci,y,x] = act(a * X[n,ci,y>>up,x>>up] + b), (a, b) = GNS[2*(n*Cin+ci) + {0,1}]
//   xf 0 = identity, 1 = affine + SiLU, 2 = affine only; up 0/1 = nearest 2x replication.
// Zero padding applies after T (as torch pads the activated tensor). GNS is the GroupNorm state buffer:
// (a, b) per (n,c) in [0, 2NC), then (mean, rstd) per (n,g) (only the first 2NC values are read here).
//
// Kernels (K = 3 or 1; Hout = Hin << up, Wout = Win << up):
//   conv{K}     Y = [acc*Y] + hasB*b[co] + sum W * pad0(T(X)) + [res * R[n,co,y>>rShift,x>>rShift]]
//   conv{K}_dx  DX[n,ci,y,x] = [acc*DX] + sum over the up-children of (y,x) of the gradient w.r.t. T(X):
//               a transposed conv of DY with the flipped taps. With up, the 8x8 hi-res tile is summed 2x2 in
//               shared memory, so no hi-res gradient buffer exists. The output is dT, before xf's derivative.
//   conv{K}_dw  PART[z, r, co] = sum over slice z = (n, pixel chunk) of T(X)col[n,r,p] * DY[n,co,p]; row
//               r = ci*K*K + k, and row Cin*K*K (when hasB) is sum DY. No atomics: slices are reduced by the
//               kit's `sumz` (recordConvDw issues it) into the gradient buffer.
// Tile sizes are the named constants below; correctness first, tuning later.

export const CONV_PX = 8;     // output pixels per workgroup side
export const CONV_CO = 32;    // output channels per workgroup (forward) / input channels (dx)
export const CONV_CIB = 4;    // input channels per shared-memory block (forward, dx)
export const CONV_DW_RT = 32; // dw: weight rows per workgroup
export const CONV_DW_CT = 32; // dw: output channels per workgroup
export const CONV_DW_PB = 16; // dw: pixels per shared-memory block

const ZACC = `var acc: array<f32, 32>;`;

// Index math shared by the kernels: hi-res coordinates of tile element r (0..T*T) are
// (oy0 - hk + r / T, ox0 - hk + r % T).
function fwd(K) {
  const KK = K * K, T = CONV_PX + K - 1, hk = (K - 1) / 2;
  return {
    u: ["N", "Cin", "Hin", "Win", "Cout", "wOff", "hasB", "xf", "up", "res", "rShift", "acc"],
    b: [["X", "r", "f32"], ["PRM", "r", "f32"], ["GNS", "r", "f32"], ["R", "r", "f32"], ["Y", "rw", "f32"]],
    wg: 64,
    pre: /* wgsl */ `
const CIB = ${CONV_CIB}u;
var<workgroup> sIn: array<f32, ${CONV_CIB * T * T}>;
var<workgroup> sW: array<f32, ${CONV_CIB * KK * CONV_CO}>;`,
    body: /* wgsl */ `
  let cob = (p.Cout + ${CONV_CO - 1}u) / ${CONV_CO}u;
  let n = wid.z / cob;
  let co0 = (wid.z % cob) * ${CONV_CO}u;
  let Hout = p.Hin << p.up;
  let Wout = p.Win << p.up;
  let ox0 = wid.x * ${CONV_PX}u;
  let oy0 = wid.y * ${CONV_PX}u;
  let li = lid.x;
  let pg = li % 16u;
  let cog = li / 16u;
  let prow = pg / 2u;
  let pcol0 = (pg % 2u) * 4u;
  ${ZACC}
  for (var ci0 = 0u; ci0 < p.Cin; ci0 = ci0 + CIB) {
    for (var i = li; i < ${CONV_CIB * T * T}u; i = i + 64u) {
      let c = i / ${T * T}u;
      let r = i % ${T * T}u;
      let ci = ci0 + c;
      let iy = i32(oy0) - ${hk} + i32(r / ${T}u);
      let ix = i32(ox0) - ${hk} + i32(r % ${T}u);
      var v = 0.0;
      if (ci < p.Cin && iy >= 0 && iy < i32(Hout) && ix >= 0 && ix < i32(Wout)) {
        v = X[((n * p.Cin + ci) * p.Hin + (u32(iy) >> p.up)) * p.Win + (u32(ix) >> p.up)];
        if (p.xf != 0u) {
          let ab = 2u * (n * p.Cin + ci);
          let z = GNS[ab] * v + GNS[ab + 1u];
          v = select(z, z / (1.0 + exp(-z)), p.xf == 1u);
        }
      }
      sIn[i] = v;
    }
    for (var i = li; i < ${CONV_CIB * KK * CONV_CO}u; i = i + 64u) {
      let c = i / ${KK * CONV_CO}u;
      let r = i % ${KK * CONV_CO}u;
      let k = r / ${CONV_CO}u;
      let ci = ci0 + c;
      let co = co0 + r % ${CONV_CO}u;
      var w = 0.0;
      if (ci < p.Cin && co < p.Cout) { w = PRM[p.wOff + (ci * ${KK}u + k) * p.Cout + co]; }
      sW[i] = w;
    }
    workgroupBarrier();
    for (var c = 0u; c < CIB; c = c + 1u) {
      for (var ky = 0u; ky < ${K}u; ky = ky + 1u) {
        for (var kx = 0u; kx < ${K}u; kx = kx + 1u) {
          let wb = (c * ${KK}u + ky * ${K}u + kx) * ${CONV_CO}u + cog * 8u;
          for (var j = 0u; j < 4u; j = j + 1u) {
            let v = sIn[(c * ${T}u + prow + ky) * ${T}u + pcol0 + j + kx];
            for (var q = 0u; q < 8u; q = q + 1u) { acc[j * 8u + q] = acc[j * 8u + q] + v * sW[wb + q]; }
          }
        }
      }
    }
    workgroupBarrier();
  }
  let y = oy0 + prow;
  for (var j = 0u; j < 4u; j = j + 1u) {
    let x = ox0 + pcol0 + j;
    if (y < Hout && x < Wout) {
      for (var q = 0u; q < 8u; q = q + 1u) {
        let co = co0 + cog * 8u + q;
        if (co < p.Cout) {
          var v = acc[j * 8u + q];
          if (p.hasB == 1u) { v = v + PRM[p.wOff + p.Cin * ${KK}u * p.Cout + co]; }
          let yi = ((n * p.Cout + co) * Hout + y) * Wout + x;
          if (p.acc == 1u) { v = v + Y[yi]; }
          if (p.res == 1u) {
            let Hr = Hout >> p.rShift;
            let Wr = Wout >> p.rShift;
            v = v + R[((n * p.Cout + co) * Hr + (y >> p.rShift)) * Wr + (x >> p.rShift)];
          }
          Y[yi] = v;
        }
      }
    }
  }`,
  };
}

function dx(K) {
  const KK = K * K, T = CONV_PX + K - 1, hk = (K - 1) / 2;
  return {
    u: ["N", "Cin", "Hin", "Win", "Cout", "wOff", "up", "acc"],
    b: [["DY", "r", "f32"], ["PRM", "r", "f32"], ["DX", "rw", "f32"]],
    wg: 64,
    pre: /* wgsl */ `
const CIB = ${CONV_CIB}u;
var<workgroup> sIn: array<f32, ${CONV_CIB * T * T}>;
var<workgroup> sW: array<f32, ${CONV_CIB * KK * CONV_CO}>;
var<workgroup> sOut: array<f32, ${CONV_CO * CONV_PX * CONV_PX}>;`,
    body: /* wgsl */ `
  let cib = (p.Cin + ${CONV_CO - 1}u) / ${CONV_CO}u;
  let n = wid.z / cib;
  let ci0 = (wid.z % cib) * ${CONV_CO}u;
  let Hout = p.Hin << p.up;
  let Wout = p.Win << p.up;
  let ox0 = wid.x * ${CONV_PX}u;
  let oy0 = wid.y * ${CONV_PX}u;
  let li = lid.x;
  let pg = li % 16u;
  let cog = li / 16u;
  let prow = pg / 2u;
  let pcol0 = (pg % 2u) * 4u;
  ${ZACC}
  for (var co0 = 0u; co0 < p.Cout; co0 = co0 + CIB) {
    for (var i = li; i < ${CONV_CIB * T * T}u; i = i + 64u) {
      let c = i / ${T * T}u;
      let r = i % ${T * T}u;
      let co = co0 + c;
      let iy = i32(oy0) - ${hk} + i32(r / ${T}u);
      let ix = i32(ox0) - ${hk} + i32(r % ${T}u);
      var v = 0.0;
      if (co < p.Cout && iy >= 0 && iy < i32(Hout) && ix >= 0 && ix < i32(Wout)) {
        v = DY[((n * p.Cout + co) * Hout + u32(iy)) * Wout + u32(ix)];
      }
      sIn[i] = v;
    }
    for (var i = li; i < ${CONV_CIB * KK * CONV_CO}u; i = i + 64u) {
      let c = i / ${KK * CONV_CO}u;
      let r = i % ${KK * CONV_CO}u;
      let k = r / ${CONV_CO}u;
      let co = co0 + c;
      let ci = ci0 + r % ${CONV_CO}u;
      var w = 0.0;
      if (ci < p.Cin && co < p.Cout) { w = PRM[p.wOff + (ci * ${KK}u + k) * p.Cout + co]; }
      sW[i] = w;
    }
    workgroupBarrier();
    for (var c = 0u; c < CIB; c = c + 1u) {
      for (var ky = 0u; ky < ${K}u; ky = ky + 1u) {
        for (var kx = 0u; kx < ${K}u; kx = kx + 1u) {
          let tap = (${K - 1}u - ky) * ${K}u + (${K - 1}u - kx);
          let wb = (c * ${KK}u + tap) * ${CONV_CO}u + cog * 8u;
          for (var j = 0u; j < 4u; j = j + 1u) {
            let v = sIn[(c * ${T}u + prow + ky) * ${T}u + pcol0 + j + kx];
            for (var q = 0u; q < 8u; q = q + 1u) { acc[j * 8u + q] = acc[j * 8u + q] + v * sW[wb + q]; }
          }
        }
      }
    }
    workgroupBarrier();
  }
  if (p.up == 0u) {
    let y = oy0 + prow;
    for (var j = 0u; j < 4u; j = j + 1u) {
      let x = ox0 + pcol0 + j;
      if (y < p.Hin && x < p.Win) {
        for (var q = 0u; q < 8u; q = q + 1u) {
          let ci = ci0 + cog * 8u + q;
          if (ci < p.Cin) {
            let di = ((n * p.Cin + ci) * p.Hin + y) * p.Win + x;
            var v = acc[j * 8u + q];
            if (p.acc == 1u) { v = v + DX[di]; }
            DX[di] = v;
          }
        }
      }
    }
  } else {
    for (var j = 0u; j < 4u; j = j + 1u) {
      for (var q = 0u; q < 8u; q = q + 1u) {
        sOut[(cog * 8u + q) * ${CONV_PX * CONV_PX}u + prow * ${CONV_PX}u + pcol0 + j] = acc[j * 8u + q];
      }
    }
    workgroupBarrier();
    for (var i = li; i < ${CONV_CO * 16}u; i = i + 64u) {
      let cl = i / 16u;
      let r = i % 16u;
      let ly = r / 4u;
      let lx = r % 4u;
      let ci = ci0 + cl;
      let y = (oy0 >> 1u) + ly;
      let x = (ox0 >> 1u) + lx;
      if (ci < p.Cin && y < p.Hin && x < p.Win) {
        let sb = cl * ${CONV_PX * CONV_PX}u + 2u * ly * ${CONV_PX}u + 2u * lx;
        var v = sOut[sb] + sOut[sb + 1u] + sOut[sb + ${CONV_PX}u] + sOut[sb + ${CONV_PX + 1}u];
        let di = ((n * p.Cin + ci) * p.Hin + y) * p.Win + x;
        if (p.acc == 1u) { v = v + DX[di]; }
        DX[di] = v;
      }
    }
  }`,
  };
}

function dw(K) {
  const KK = K * K, hk = (K - 1) / 2, RT = CONV_DW_RT, CT = CONV_DW_CT, PB = CONV_DW_PB;
  return {
    u: ["N", "Cin", "Hin", "Win", "Cout", "xf", "up", "hasB", "pxChunk"],
    b: [["X", "r", "f32"], ["GNS", "r", "f32"], ["DY", "r", "f32"], ["PART", "rw", "f32"]],
    wg: 64,
    pre: /* wgsl */ `
var<workgroup> sA: array<f32, ${PB * RT}>;
var<workgroup> sB: array<f32, ${PB * CT}>;`,
    body: /* wgsl */ `
  let Hout = p.Hin << p.up;
  let Wout = p.Win << p.up;
  let HW = Hout * Wout;
  let chunks = (HW + p.pxChunk - 1u) / p.pxChunk;
  let n = wid.z / chunks;
  let p0 = (wid.z % chunks) * p.pxChunk;
  let p1 = min(HW, p0 + p.pxChunk);
  let CK = p.Cin * ${KK}u;
  let rows = CK + p.hasB;
  let rt0 = wid.x * ${RT}u;
  let co0 = wid.y * ${CT}u;
  let li = lid.x;
  let ty = li / 8u;
  let tx = li % 8u;
  var acc: array<f32, 16>;
  for (var pb = p0; pb < p1; pb = pb + ${PB}u) {
    for (var i = li; i < ${PB * RT}u; i = i + 64u) {
      let pp = i / ${RT}u;
      let r = rt0 + i % ${RT}u;
      let pix = pb + pp;
      var v = 0.0;
      if (pix < p1 && r < rows) {
        if (r < CK) {
          let ci = r / ${KK}u;
          let k = r % ${KK}u;
          let iy = i32(pix / Wout) + i32(k / ${K}u) - ${hk};
          let ix = i32(pix % Wout) + i32(k % ${K}u) - ${hk};
          if (iy >= 0 && iy < i32(Hout) && ix >= 0 && ix < i32(Wout)) {
            v = X[((n * p.Cin + ci) * p.Hin + (u32(iy) >> p.up)) * p.Win + (u32(ix) >> p.up)];
            if (p.xf != 0u) {
              let ab = 2u * (n * p.Cin + ci);
              let z = GNS[ab] * v + GNS[ab + 1u];
              v = select(z, z / (1.0 + exp(-z)), p.xf == 1u);
            }
          }
        } else {
          v = 1.0;
        }
      }
      sA[i] = v;
    }
    for (var i = li; i < ${PB * CT}u; i = i + 64u) {
      let pp = i / ${CT}u;
      let co = co0 + i % ${CT}u;
      let pix = pb + pp;
      var v = 0.0;
      if (pix < p1 && co < p.Cout) { v = DY[(n * p.Cout + co) * HW + pix]; }
      sB[i] = v;
    }
    workgroupBarrier();
    for (var pp = 0u; pp < ${PB}u; pp = pp + 1u) {
      for (var a = 0u; a < 4u; a = a + 1u) {
        let av = sA[pp * ${RT}u + ty * 4u + a];
        for (var b = 0u; b < 4u; b = b + 1u) { acc[a * 4u + b] = acc[a * 4u + b] + av * sB[pp * ${CT}u + tx * 4u + b]; }
      }
    }
    workgroupBarrier();
  }
  for (var a = 0u; a < 4u; a = a + 1u) {
    let r = rt0 + ty * 4u + a;
    for (var b = 0u; b < 4u; b = b + 1u) {
      let co = co0 + tx * 4u + b;
      if (r < rows && co < p.Cout) { PART[(wid.z * rows + r) * p.Cout + co] = acc[a * 4u + b]; }
    }
  }`,
  };
}

// The conv kernel specs: conv3, conv1, conv3_dx, conv1_dx, conv3_dw, conv1_dw.
export function convKernels() {
  const K = {};
  for (const k of [3, 1]) { K[`conv${k}`] = fwd(k); K[`conv${k}_dx`] = dx(k); K[`conv${k}_dw`] = dw(k); }
  return K;
}

// Workgroup grids. s = { N, Cin, Hin, Win, Cout, up = 0 }.
export function convGrid(op, s, pxChunk = 0) {
  const up = s.up ?? 0, Ho = s.Hin << up, Wo = s.Win << up;
  if (op === "fwd") return [Math.ceil(Wo / CONV_PX), Math.ceil(Ho / CONV_PX), s.N * Math.ceil(s.Cout / CONV_CO)];
  if (op === "dx") return [Math.ceil(Wo / CONV_PX), Math.ceil(Ho / CONV_PX), s.N * Math.ceil(s.Cin / CONV_CO)];
  if (op === "dw") {
    const rows = s.Cin * s.K * s.K + (s.hasB ?? 1), chunks = Math.ceil((Ho * Wo) / pxChunk);
    return [Math.ceil(rows / CONV_DW_RT), Math.ceil(s.Cout / CONV_DW_CT), s.N * chunks];
  }
  throw new Error(`convGrid: unknown op ${op}`);
}

// Number of weight-gradient slices Z for a pixel chunk, and the PART buffer size in floats.
export function convDwParts(s, pxChunk) {
  const up = s.up ?? 0, Z = s.N * Math.ceil(((s.Hin << up) * (s.Win << up)) / pxChunk);
  return { Z, n: Z * (s.Cin * s.K * s.K + (s.hasB ?? 1)) * s.Cout };
}

// Recording helpers for a SpecRunner `tr` compiled with convKernels() (+ the kit's `sumz` for dw).
// s = { K, N, Cin, Hin, Win, Cout, wOff, up, hasB, xf, res, rShift, acc }.
export function recordConv(tr, s, { X, PRM, GNS, R, Y }) {
  tr.op(`conv${s.K}`, [X, PRM, GNS, R, Y], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, wOff: s.wOff, hasB: s.hasB ?? 1,
    xf: s.xf ?? 0, up: s.up ?? 0, res: s.res ?? 0, rShift: s.rShift ?? 0, acc: s.acc ?? 0 }, convGrid("fwd", s));
}

export function recordConvDx(tr, s, { DY, PRM, DX }) {
  tr.op(`conv${s.K}_dx`, [DY, PRM, DX], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, wOff: s.wOff, up: s.up ?? 0, acc: s.acc ?? 0 }, convGrid("dx", s));
}

// dw into GRD (at wOff, rows of Cout; acc adds): the partial-sum kernel into PART (convDwParts(s, pxChunk).n
// floats), then sumz over the Z slices.
export function recordConvDw(tr, s, { X, GNS, DY, PART, GRD }, pxChunk = 256) {
  const { Z } = convDwParts(s, pxChunk), M = s.Cin * s.K * s.K + (s.hasB ?? 1);
  tr.op(`conv${s.K}_dw`, [X, GNS, DY, PART], { N: s.N, Cin: s.Cin, Hin: s.Hin, Win: s.Win, Cout: s.Cout, xf: s.xf ?? 0, up: s.up ?? 0,
    hasB: s.hasB ?? 1, pxChunk }, convGrid("dw", s, pxChunk));
  tr.op("sumz", [PART, GRD], { M, N: s.Cout, Z, cOff: s.wOff, cRS: s.Cout, cCS: 1, acc: s.acc ?? 1, alpha: 1 }, Math.ceil((M * s.Cout) / 256));
}
