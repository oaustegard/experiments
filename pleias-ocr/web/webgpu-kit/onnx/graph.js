// An ONNX graph runner: the model's nodes in file order, every op in plain JS. It is the CPU executor,
// the fallback for ops gpu.js leaves on the CPU, and the reference the WGSL kernels are checked
// against. Constant subgraphs (weights behind DequantizeLinear and Cast, constant shape arithmetic)
// are folded once at load. Models from opset 11 up load. An op outside OPS fails at load; an attribute
// an op does not implement (auto_pad SAME_UPPER or SAME_LOWER, pooling dilations, Resize modes other
// than nearest-asymmetric-floor and linear-half_pixel) fails when it runs.
//
//   const g = Graph.fromBytes(bytes);
//   const out = g.run({ x: { dtype: "f32", dims: [1, 1, H, W], data } });   // {name: tensor}
//
// A tensor is {dtype, dims, data}: "f32" (Float32Array), "f16" (float16 values in a Float32Array,
// only for constants), "i64" (Float64Array: integers, exact to 2^53), "bool" (Uint8Array).

import { DT, f16Round, parseModel, tensorData } from "./onnx.js";

const f32 = Math.fround;
export const size = (dims) => dims.reduce((a, b) => a * b, 1);
export function stridesOf(dims) {
  const s = new Array(dims.length).fill(1);
  for (let i = dims.length - 2; i >= 0; i--) s[i] = s[i + 1] * dims[i + 1];
  return s;
}
const T = (dtype, dims, data) => ({ dtype, dims: dims.map(Number), data });
const alloc = (dtype, n) => (dtype === "f32" || dtype === "f16" ? new Float32Array(n) : dtype === "bool" ? new Uint8Array(n) : new Float64Array(n));
const axisOf = (a, rank) => (a < 0 ? a + rank : a);
const ints = (t) => Array.from(t.data, Number);

export function broadcastDims(...ds) {
  const r = Math.max(...ds.map((d) => d.length));
  const out = new Array(r).fill(1);
  for (const d of ds) {
    for (let i = 0; i < d.length; i++) {
      const j = r - d.length + i, v = d[i];
      if (v !== 1) {
        if (out[j] !== 1 && out[j] !== v) throw new Error(`broadcast ${ds.map((x) => `[${x}]`).join(" ")}`);
        out[j] = v;
      }
    }
  }
  return out;
}
// strides of `dims` read as a broadcast to `out` (0 on broadcast axes)
export function bstrides(dims, out) {
  const s = stridesOf(dims), r = out.length, b = new Array(r).fill(0);
  for (let i = 0; i < dims.length; i++) { const j = r - dims.length + i; b[j] = dims[i] === 1 ? 0 : s[i]; }
  return b;
}

// index maps of a broadcast: for each output element, the offset into each input
function bmap(out, ...ins) {
  const n = size(out), r = out.length;
  const bs = ins.map((d) => bstrides(d, out));
  const offs = ins.map(() => new Int32Array(n));
  const idx = new Array(r).fill(0);
  const cur = ins.map(() => 0);
  for (let e = 0; e < n; e++) {
    for (let k = 0; k < ins.length; k++) offs[k][e] = cur[k];
    // advance the multi-index
    for (let a = r - 1; a >= 0; a--) {
      idx[a]++;
      for (let k = 0; k < ins.length; k++) cur[k] += bs[k][a];
      if (idx[a] < out[a]) break;
      for (let k = 0; k < ins.length; k++) cur[k] -= bs[k][a] * out[a];
      idx[a] = 0;
    }
  }
  return offs;
}

function binary(a, b, fn, dtype = null) {
  const out = broadcastDims(a.dims, b.dims);
  const n = size(out);
  const od = dtype ?? (a.dtype === "f16" ? "f32" : a.dtype);
  const d = alloc(od, n);
  if (size(a.dims) === n && size(b.dims) === n && a.dims.length === b.dims.length) {
    for (let i = 0; i < n; i++) d[i] = fn(a.data[i], b.data[i]);
  } else if (size(b.dims) === 1) {
    const v = b.data[0];
    if (size(a.dims) === n) for (let i = 0; i < n; i++) d[i] = fn(a.data[i], v);
    else { const [oa] = bmap(out, a.dims); for (let i = 0; i < n; i++) d[i] = fn(a.data[oa[i]], v); }
  } else {
    const [oa, ob] = bmap(out, a.dims, b.dims);
    for (let i = 0; i < n; i++) d[i] = fn(a.data[oa[i]], b.data[ob[i]]);
  }
  return T(od, out, d);
}
const unary = (x, fn, dtype = null) => {
  const od = dtype ?? (x.dtype === "f16" ? "f32" : x.dtype);
  const d = alloc(od, x.data.length);
  for (let i = 0; i < d.length; i++) d[i] = fn(x.data[i]);
  return T(od, x.dims, d);
};
const isInt = (t) => t.dtype === "i64";

// erf to float64 precision (Abramowitz-Stegun 7.1.26 is too coarse; this is the W. J. Cody form)
export function erf(x) {
  const ax = Math.abs(x);
  if (ax > 6) return Math.sign(x);
  if (ax < 0.5) {
    const t = x * x;
    const p = (((0.185777706184603153 * t + 3.16112374387056560) * t + 113.864154151050156) * t + 377.485237685302021) * t + 3209.37758913846947;
    const q = (((t + 23.6012909523441209) * t + 244.024637934444173) * t + 1282.61652607737228) * t + 2844.23683343917062;
    return (x * p) / q;
  }
  // erfc for |x| >= 0.5
  let r;
  if (ax < 4) {
    const P = [5.64188496988670089e-1, 8.88314979438837594, 6.61191906371416295e1, 2.98635138197400131e2, 8.81952221241769090e2, 1.71204761263407058e3, 2.05107837782607147e3, 1.23033935479799725e3, 2.15311535474403846e-8];
    const Q = [1.57449261107098347e1, 1.17693950891312499e2, 5.37181101862009858e2, 1.62138957456669019e3, 3.29079923573345963e3, 4.36261909014324716e3, 3.43936767414372164e3, 1.23033935480374942e3];
    let p = P[8] * ax, q = ax;
    for (let i = 0; i < 7; i++) { p = (p + P[i]) * ax; q = (q + Q[i]) * ax; }
    r = (p + P[7]) / (q + Q[7]);
  } else {
    const P = [3.05326634961232344e-1, 3.60344899949804439e-1, 1.25781726111229246e-1, 1.60837851487422766e-2, 6.58749161529837803e-4, 1.63153871373020978e-2];
    const Q = [2.56852019228982242, 1.87295284992346725, 5.27905102951428412e-1, 6.05183413124413191e-2, 2.33520497626869185e-3];
    const z = 1 / (ax * ax);
    let p = P[5] * z, q = z;
    for (let i = 0; i < 4; i++) { p = (p + P[i]) * z; q = (q + Q[i]) * z; }
    r = (z * (p + P[4])) / (q + Q[4]);
    r = (0.564189583547756287 - r) / ax;
  }
  const z = Math.round(ax * 16) / 16;
  const erfc = Math.exp(-z * z) * Math.exp(-(ax - z) * (ax + z)) * r;
  return x > 0 ? 1 - erfc : erfc - 1;
}

// ------------------------------------------------------------------ ops

function reduceAxes(node, x, axesT) {
  let axes = axesT ? ints(axesT) : node.attrs.axes ? [...node.attrs.axes] : null;
  if (!axes || !axes.length) {
    if (node.attrs.noop_with_empty_axes) return null;
    axes = x.dims.map((_, i) => i);
  }
  return axes.map((a) => axisOf(a, x.dims.length)).sort((a, b) => a - b);
}

function reduce(x, axes, keep, init, step, fin) {
  const r = x.dims.length;
  const odims = x.dims.map((d, i) => (axes.includes(i) ? 1 : d));
  const n = size(odims);
  const acc = new Float64Array(n).fill(init);
  const os = bstrides(odims, x.dims);
  // walk x, add into the reduced slot
  const idx = new Array(r).fill(0);
  let o = 0;
  const N = x.data.length;
  for (let e = 0; e < N; e++) {
    acc[o] = step(acc[o], x.data[e]);
    for (let a = r - 1; a >= 0; a--) {
      idx[a]++; o += os[a];
      if (idx[a] < x.dims[a]) break;
      o -= os[a] * x.dims[a]; idx[a] = 0;
    }
  }
  const cnt = axes.reduce((p, a) => p * x.dims[a], 1);
  const d = alloc(isInt(x) ? "i64" : "f32", n);
  for (let i = 0; i < n; i++) d[i] = fin(acc[i], cnt);
  const dims = keep ? odims : x.dims.filter((_, i) => !axes.includes(i));
  return T(isInt(x) ? "i64" : "f32", dims, d);
}

function transpose(x, perm) {
  const r = x.dims.length;
  perm = perm ?? x.dims.map((_, i) => r - 1 - i);
  const od = perm.map((p) => x.dims[p]);
  const xs = stridesOf(x.dims);
  const ps = perm.map((p) => xs[p]);
  const n = size(od), d = alloc(x.dtype, n);
  const idx = new Array(r).fill(0);
  let o = 0;
  for (let e = 0; e < n; e++) {
    d[e] = x.data[o];
    for (let a = r - 1; a >= 0; a--) {
      idx[a]++; o += ps[a];
      if (idx[a] < od[a]) break;
      o -= ps[a] * od[a]; idx[a] = 0;
    }
  }
  return T(x.dtype, od, d);
}

// a strided view copy: out[i] = x[base + sum idx[a] * st[a]]
function gatherStrided(x, od, base, st) {
  const r = od.length, n = size(od), d = alloc(x.dtype, n);
  const idx = new Array(r).fill(0);
  let o = base;
  for (let e = 0; e < n; e++) {
    d[e] = x.data[o];
    for (let a = r - 1; a >= 0; a--) {
      idx[a]++; o += st[a];
      if (idx[a] < od[a]) break;
      o -= st[a] * od[a]; idx[a] = 0;
    }
  }
  return T(x.dtype, od, d);
}

export function sliceParams(x, starts, ends, axes, steps) {
  const r = x.dims.length;
  axes = axes ?? starts.map((_, i) => i);
  steps = steps ?? starts.map(() => 1);
  const od = x.dims.slice(), st = stridesOf(x.dims), ost = st.slice();
  let base = 0;
  axes.forEach((a0, k) => {
    const a = axisOf(a0, r), D = x.dims[a], s = steps[k];
    let b = starts[k], e = ends[k];
    if (b < 0) b += D;
    if (e < 0) e += D;
    if (s > 0) { b = Math.min(Math.max(b, 0), D); e = Math.min(Math.max(e, 0), D); od[a] = Math.max(0, Math.ceil((e - b) / s)); }
    else { b = Math.min(Math.max(b, -1), D - 1); e = Math.min(Math.max(e, -1), D - 1); od[a] = Math.max(0, Math.ceil((e - b) / s)); }
    base += b * st[a];
    ost[a] = st[a] * s;
  });
  return { od, base, st: ost };
}

// the attributes conv and pool do not implement: fail rather than compute something else
export function convUnsupported(at, rank, pool = false) {
  if (rank !== 4 && (pool || rank !== 3)) return `${rank - 2}-D ${pool ? "pooling" : "convolution"}`;
  if (at.auto_pad && at.auto_pad !== "NOTSET" && at.auto_pad !== "VALID") return `auto_pad ${at.auto_pad}`; // VALID: no padding
  if (pool && at.dilations && at.dilations.some((d) => d !== 1)) return `pooling dilations ${at.dilations}`;
  return null;
}

function conv(x, w, b, at) {
  const bad = convUnsupported(at, x.dims.length);
  if (bad) throw new Error(`Conv: ${bad} not supported`);
  const nd = x.dims.length - 2; // 1 or 2 spatial dims
  const [N, C] = x.dims;
  const H = nd === 2 ? x.dims[2] : 1, W = x.dims[nd + 1];
  const O = w.dims[0], cg = w.dims[1];
  const kh = nd === 2 ? w.dims[2] : 1, kw = w.dims[nd + 1];
  const g = at.group ?? 1;
  const st = at.strides ?? new Array(nd).fill(1), dl = at.dilations ?? new Array(nd).fill(1);
  const pads = at.pads ?? new Array(2 * nd).fill(0);
  const [sh, sw] = nd === 2 ? st : [1, st[0]], [dh, dw] = nd === 2 ? dl : [1, dl[0]];
  const [pt, pl, pb, pr] = nd === 2 ? pads : [0, pads[0], 0, pads[1]];
  const OH = Math.floor((H + pt + pb - dh * (kh - 1) - 1) / sh) + 1;
  const OW = Math.floor((W + pl + pr - dw * (kw - 1) - 1) / sw) + 1;
  const og = O / g;
  const out = new Float32Array(N * O * OH * OW);
  const wd = w.data, xd = x.data;
  for (let n = 0; n < N; n++)
    for (let o = 0; o < O; o++) {
      const gi = Math.floor(o / og), bias = b ? b.data[o] : 0;
      for (let oy = 0; oy < OH; oy++)
        for (let ox = 0; ox < OW; ox++) {
          let s = 0;
          for (let c = 0; c < cg; c++) {
            const xc = ((n * C + gi * cg + c) * H) * W;
            const wc = (o * cg + c) * kh * kw;
            for (let ky = 0; ky < kh; ky++) {
              const iy = oy * sh - pt + ky * dh;
              if (iy < 0 || iy >= H) continue;
              for (let kx = 0; kx < kw; kx++) {
                const ix = ox * sw - pl + kx * dw;
                if (ix < 0 || ix >= W) continue;
                s += xd[xc + iy * W + ix] * wd[wc + ky * kw + kx];
              }
            }
          }
          out[((n * O + o) * OH + oy) * OW + ox] = s + bias;
        }
    }
  return T("f32", nd === 2 ? [N, O, OH, OW] : [N, O, OW], out);
}

function pool(x, at, max) {
  const bad = convUnsupported(at, x.dims.length, true);
  if (bad) throw new Error(`${max ? "MaxPool" : "AveragePool"}: ${bad} not supported`);
  const [N, C, H, W] = x.dims;
  const [kh, kw] = at.kernel_shape, [sh, sw] = at.strides ?? [1, 1];
  const [pt, pl, pb, pr] = at.pads ?? [0, 0, 0, 0];
  const rnd = at.ceil_mode ? Math.ceil : Math.floor;
  const OH = rnd((H + pt + pb - kh) / sh) + 1, OW = rnd((W + pl + pr - kw) / sw) + 1;
  const out = new Float32Array(N * C * OH * OW);
  for (let nc = 0; nc < N * C; nc++)
    for (let oy = 0; oy < OH; oy++)
      for (let ox = 0; ox < OW; ox++) {
        let s = max ? -Infinity : 0, cnt = 0;
        for (let ky = 0; ky < kh; ky++) {
          const iy = oy * sh - pt + ky;
          for (let kx = 0; kx < kw; kx++) {
            const ix = ox * sw - pl + kx;
            const inside = iy >= 0 && iy < H && ix >= 0 && ix < W;
            if (inside) { const v = x.data[(nc * H + iy) * W + ix]; s = max ? Math.max(s, v) : s + v; cnt++; }
            else if (!max && at.count_include_pad) cnt++;
          }
        }
        out[(nc * OH + oy) * OW + ox] = max ? s : s / (at.count_include_pad ? kh * kw : cnt);
      }
  return T("f32", [N, C, OH, OW], out);
}

function matmul(a, b) {
  const A = a.dims.length === 1 ? [1, a.dims[0]] : a.dims, B = b.dims.length === 1 ? [b.dims[0], 1] : b.dims;
  const M = A.at(-2), K = A.at(-1), N = B.at(-1);
  if (B.at(-2) !== K) throw new Error(`MatMul [${a.dims}] x [${b.dims}]`);
  const batch = broadcastDims(A.slice(0, -2), B.slice(0, -2));
  const nb = size(batch);
  const [oa, ob] = bmap(batch, A.slice(0, -2), B.slice(0, -2));
  const out = new Float32Array(nb * M * N);
  for (let q = 0; q < nb; q++) {
    const ao = oa[q] * M * K, bo = ob[q] * K * N, oo = q * M * N;
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        let s = 0;
        for (let k = 0; k < K; k++) s += a.data[ao + i * K + k] * b.data[bo + k * N + j];
        out[oo + i * N + j] = s;
      }
  }
  let dims = [...batch, M, N];
  if (a.dims.length === 1) dims.splice(-2, 1);
  if (b.dims.length === 1) dims.splice(-1, 1);
  return T("f32", dims, out);
}

// Softmax from opset 13 normalizes along one axis; before 13 it flattens the input to 2-D at `axis`
// (default 1) and normalizes each row. Graph marks the older form with attrs._coerce2d.
export function softmaxAxis(n, dims) {
  const r = dims.length;
  if (n.attrs._coerce2d) { const a = axisOf(n.attrs.axis ?? 1, r); return { a, D: size(dims.slice(a)), inner: 1 }; }
  const a = axisOf(n.attrs.axis ?? -1, r);
  return { a, D: dims[a], inner: size(dims.slice(a + 1)) };
}

const CAST = { [DT.FLOAT]: "f32", [DT.INT64]: "i64", [DT.INT32]: "i64", [DT.BOOL]: "bool", [DT.FLOAT16]: "f16" };

// Resize's mode, output dims and scales. Two forms are implemented: nearest-neighbour with asymmetric
// coordinates and floor rounding, over any axes, and linear with half_pixel coordinates over the last two axes
// of a 4-D input (what torch's F.interpolate(mode="bilinear", align_corners=False) exports).
export function resizePlan(n, dims, scales, sizes) {
  const mode = n.attrs.mode ?? "nearest", ct = n.attrs.coordinate_transformation_mode ?? "half_pixel";
  const nearest = mode === "nearest" && ct === "asymmetric" && (n.attrs.nearest_mode ?? "round_prefer_floor") === "floor";
  const linear = mode === "linear" && ct === "half_pixel" && !n.attrs.antialias;
  if (!nearest && !linear)
    throw new Error(`Resize ${mode} ${ct} ${n.attrs.nearest_mode}: only nearest, asymmetric, floor and linear, half_pixel are supported`);
  if (n.attrs.axes) throw new Error("Resize: the axes attribute is not supported");
  let od, sc;
  if (sizes && size(sizes.dims)) { od = ints(sizes); sc = od.map((v, i) => v / dims[i]); }
  else { sc = Array.from(scales.data); od = dims.map((v, i) => Math.floor(v * sc[i])); }
  if (linear && (dims.length !== 4 || sc[0] !== 1 || sc[1] !== 1))
    throw new Error("Resize linear: only the last two axes of a 4-D input can be resized");
  return { mode, od, sc };
}
// For one axis: the two source indices of each output position and the weight of the second.
function linearMap(D, L, s) {
  const lo = new Int32Array(D), hi = new Int32Array(D), w = new Float32Array(D);
  for (let i = 0; i < D; i++) {
    const p = Math.min(Math.max(f32(f32((i + 0.5) / f32(s)) - 0.5), 0), L - 1);
    lo[i] = Math.floor(p); hi[i] = Math.min(lo[i] + 1, L - 1); w[i] = p - lo[i];
  }
  return { lo, hi, w };
}
function resizeLinear(x, od, sc) {
  const [N, C, H, W] = x.dims, [, , OH, OW] = od, d = new Float32Array(size(od));
  const my = linearMap(OH, H, sc[2]), mx = linearMap(OW, W, sc[3]);
  for (let q = 0, e = 0; q < N * C; q++)
    for (let i = 0; i < OH; i++) {
      const a = (q * H + my.lo[i]) * W, b = (q * H + my.hi[i]) * W, v = my.w[i];
      for (let j = 0; j < OW; j++, e++) {
        const l = mx.lo[j], h = mx.hi[j], u = mx.w[j];
        d[e] = (x.data[a + l] * (1 - u) + x.data[a + h] * u) * (1 - v) + (x.data[b + l] * (1 - u) + x.data[b + h] * u) * v;
      }
    }
  return T("f32", od, d);
}

export const OPS = {
  Constant: (n) => [tensorData(n.attrs.value)],
  Identity: (n, [x]) => [x],
  Shape: (n, [x]) => {
    const r = x.dims.length;
    let s = n.attrs.start ?? 0, e = n.attrs.end ?? r;
    s = Math.min(Math.max(s < 0 ? s + r : s, 0), r); e = Math.min(Math.max(e < 0 ? e + r : e, 0), r);
    const d = x.dims.slice(s, e);
    return [T("i64", [d.length], Float64Array.from(d))];
  },
  Cast: (n, [x]) => {
    const to = CAST[n.attrs.to];
    if (!to) throw new Error(`Cast to ${n.attrs.to}`);
    if (to === "bool") return [unary(x, (v) => (v ? 1 : 0), "bool")];
    if (to === "i64") return [unary(x, (v) => Math.trunc(v), "i64")];
    if (to === "f16") return [unary(x, (v) => f16Round(v), "f16")];
    return [unary(x, (v) => v, "f32")];
  },
  DequantizeLinear: (n, [x, s, zp]) => {
    // per tensor, per axis, or blocked (opset 21 block_size); the output has the scale's type
    const r = x.dims.length, axis = axisOf(n.attrs.axis ?? 1, r), bsz = n.attrs.block_size ?? 0;
    const st = stridesOf(x.dims), N = x.data.length;
    const out = new Float32Array(N), f16 = s.dtype === "f16";
    const perT = size(s.dims) === 1;
    for (let i = 0; i < N; i++) {
      let si = 0;
      if (!perT) {
        if (bsz) {
          // scale index: x's index with idx[axis] -> floor(idx[axis] / bsz)
          let rem = i, sIdx = 0;
          const sd = s.dims, sst = stridesOf(sd);
          for (let a = 0; a < r; a++) {
            const ia = Math.floor(rem / st[a]); rem -= ia * st[a];
            sIdx += (a === axis ? Math.floor(ia / bsz) : ia) * sst[a];
          }
          si = sIdx;
        } else si = Math.floor(i / st[axis]) % x.dims[axis];
      }
      const z = zp ? zp.data[perT ? 0 : si] : 0;
      const v = f32((x.data[i] - z) * s.data[si]);
      out[i] = f16 ? f16Round(v) : v;
    }
    return [T(f16 ? "f16" : "f32", x.dims, out)];
  },
  Reshape: (n, [x, shape]) => {
    const want = ints(shape);
    const dims = want.map((v, i) => (v === 0 && !n.attrs.allowzero ? x.dims[i] : v));
    const k = dims.indexOf(-1);
    if (k >= 0) dims[k] = size(x.dims) / dims.reduce((p, v, i) => (i === k ? p : p * v), 1);
    return [T(x.dtype, dims, x.data)];
  },
  Flatten: (n, [x]) => {
    const a = axisOf(n.attrs.axis ?? 1, x.dims.length);
    return [T(x.dtype, [size(x.dims.slice(0, a)), size(x.dims.slice(a))], x.data)];
  },
  Unsqueeze: (n, [x, axesT]) => {
    const axes = (axesT ? ints(axesT) : n.attrs.axes).map((a) => axisOf(a, x.dims.length + (axesT ? ints(axesT) : n.attrs.axes).length)).sort((a, b) => a - b);
    const dims = x.dims.slice();
    for (const a of axes) dims.splice(a, 0, 1);
    return [T(x.dtype, dims, x.data)];
  },
  Squeeze: (n, [x, axesT]) => {
    const given = axesT ? ints(axesT) : n.attrs.axes; // an input from opset 13, an attribute before
    const axes = given ? given.map((a) => axisOf(a, x.dims.length)) : x.dims.map((d, i) => (d === 1 ? i : -1)).filter((i) => i >= 0);
    return [T(x.dtype, x.dims.filter((_, i) => !axes.includes(i)), x.data)];
  },
  Transpose: (n, [x]) => [transpose(x, n.attrs.perm)],
  Slice: (n, [x, s, e, a, st]) => {
    const p = sliceParams(x, ints(s), ints(e), a ? ints(a) : null, st ? ints(st) : null);
    return [gatherStrided(x, p.od, p.base, p.st)];
  },
  Concat: (n, xs) => {
    // zero-length inputs add nothing, but when all are, the output still has their shape
    const some = xs.filter((x) => x && size(x.dims) > 0);
    xs = some.length ? some : xs.filter((x) => x);
    const r = xs[0].dims.length, a = axisOf(n.attrs.axis, r);
    const od = xs[0].dims.slice();
    od[a] = xs.reduce((s, x) => s + x.dims[a], 0);
    const dtype = xs[0].dtype === "f16" ? "f32" : xs[0].dtype;
    const d = alloc(dtype, size(od));
    const outer = size(od.slice(0, a)), inner = size(od.slice(a + 1));
    let off = 0;
    for (const x of xs) {
      const blk = x.dims[a] * inner;
      for (let o = 0; o < outer; o++) d.set(x.data.subarray(o * blk, (o + 1) * blk), o * od[a] * inner + off);
      off += blk;
    }
    return [T(dtype, od, d)];
  },
  Gather: (n, [x, ind]) => {
    const r = x.dims.length, a = axisOf(n.attrs.axis ?? 0, r);
    const outer = size(x.dims.slice(0, a)), inner = size(x.dims.slice(a + 1)), D = x.dims[a];
    const idx = ints(ind).map((i) => (i < 0 ? i + D : i));
    const od = [...x.dims.slice(0, a), ...ind.dims, ...x.dims.slice(a + 1)];
    const d = alloc(x.dtype, size(od));
    let p = 0;
    for (let o = 0; o < outer; o++)
      for (const i of idx) { d.set(x.data.subarray((o * D + i) * inner, (o * D + i + 1) * inner), p); p += inner; }
    return [T(x.dtype, od, d)];
  },
  Split: (n, [x, splitT]) => {
    const r = x.dims.length, a = axisOf(n.attrs.axis ?? 0, r), D = x.dims[a];
    let parts = splitT ? ints(splitT) : n.attrs.split;
    if (!parts || !parts.length) {
      const k = n.attrs.num_outputs ?? n.outputs.length, c = Math.ceil(D / k);
      parts = Array.from({ length: k }, (_, i) => Math.min(c, D - c * i));
    }
    let s = 0;
    return parts.map((len) => {
      const p = sliceParams(x, [s], [s + len], [a], null);
      s += len;
      return gatherStrided(x, p.od, p.base, p.st);
    });
  },
  Range: (n, [s, l, d]) => {
    const a = s.data[0], b = l.data[0], st = d.data[0];
    const k = Math.max(0, Math.ceil((b - a) / st));
    const out = alloc(s.dtype, k);
    for (let i = 0; i < k; i++) out[i] = a + i * st;
    return [T(s.dtype === "f16" ? "f32" : s.dtype, [k], out)];
  },
  ConstantOfShape: (n, [shape]) => {
    const v = n.attrs.value ? tensorData(n.attrs.value) : { dtype: "f32", data: [0] };
    const dims = ints(shape), dtype = v.dtype === "f16" ? "f32" : v.dtype;
    return [T(dtype, dims, alloc(dtype, size(dims)).fill(v.data[0]))];
  },
  Expand: (n, [x, shape]) => {
    const od = broadcastDims(x.dims, ints(shape));
    const [o] = bmap(od, x.dims);
    const d = alloc(x.dtype, size(od));
    for (let i = 0; i < d.length; i++) d[i] = x.data[o[i]];
    return [T(x.dtype, od, d)];
  },
  Add: (n, [a, b]) => [binary(a, b, (x, y) => x + y)],
  Sub: (n, [a, b]) => [binary(a, b, (x, y) => x - y)],
  Mul: (n, [a, b]) => [binary(a, b, (x, y) => x * y)],
  Div: (n, [a, b]) => [binary(a, b, isInt(a) ? (x, y) => Math.trunc(x / y) : (x, y) => x / y)],
  Mod: (n, [a, b]) => [binary(a, b, n.attrs.fmod ? (x, y) => x % y : (x, y) => { const m = x % y; return m !== 0 && (m < 0) !== (y < 0) ? m + y : m; })],
  Pow: (n, [a, b]) => [binary(a, b, (x, y) => (y === 2 ? x * x : y === 0.5 ? Math.sqrt(x) : Math.pow(x, y)))],
  Min: (n, xs) => [xs.slice(1).reduce((p, x) => binary(p, x, Math.min), xs[0])],
  Max: (n, xs) => [xs.slice(1).reduce((p, x) => binary(p, x, Math.max), xs[0])],
  Less: (n, [a, b]) => [binary(a, b, (x, y) => (x < y ? 1 : 0), "bool")],
  Greater: (n, [a, b]) => [binary(a, b, (x, y) => (x > y ? 1 : 0), "bool")],
  Equal: (n, [a, b]) => [binary(a, b, (x, y) => (x === y ? 1 : 0), "bool")],
  And: (n, [a, b]) => [binary(a, b, (x, y) => (x && y ? 1 : 0), "bool")],
  Or: (n, [a, b]) => [binary(a, b, (x, y) => (x || y ? 1 : 0), "bool")],
  Xor: (n, [a, b]) => [binary(a, b, (x, y) => (!!x !== !!y ? 1 : 0), "bool")],
  Not: (n, [x]) => [unary(x, (v) => (v ? 0 : 1), "bool")],
  Where: (n, [c, a, b]) => {
    const od = broadcastDims(c.dims, a.dims, b.dims);
    const [oc, oa, ob] = bmap(od, c.dims, a.dims, b.dims);
    const dtype = a.dtype === "f16" ? "f32" : a.dtype;
    const d = alloc(dtype, size(od));
    for (let i = 0; i < d.length; i++) d[i] = c.data[oc[i]] ? a.data[oa[i]] : b.data[ob[i]];
    return [T(dtype, od, d)];
  },
  Sqrt: (n, [x]) => [unary(x, Math.sqrt)],
  Abs: (n, [x]) => [unary(x, Math.abs)],
  Neg: (n, [x]) => [unary(x, (v) => -v)],
  Ceil: (n, [x]) => [unary(x, Math.ceil)],
  Sin: (n, [x]) => [unary(x, Math.sin)],
  Cos: (n, [x]) => [unary(x, Math.cos)],
  Exp: (n, [x]) => [unary(x, Math.exp)],
  Erf: (n, [x]) => [unary(x, erf)],
  Relu: (n, [x]) => [unary(x, (v) => (v > 0 ? v : 0))],
  Sigmoid: (n, [x]) => [unary(x, (v) => 1 / (1 + Math.exp(-v)))],
  HardSwish: (n, [x]) => [unary(x, (v) => v * Math.max(0, Math.min(1, f32(v * f32(1 / 6)) + 0.5)))],
  Softplus: (n, [x]) => [unary(x, (v) => (v > 20 ? v : Math.log1p(Math.exp(v))))],
  Clip: (n, [x, lo, hi]) => {
    const a = lo ? lo.data[0] : n.attrs.min ?? -Infinity, b = hi ? hi.data[0] : n.attrs.max ?? Infinity;
    return [unary(x, (v) => Math.min(Math.max(v, a), b))];
  },
  ReduceMean: (n, [x, axesT]) => {
    const axes = reduceAxes(n, x, axesT);
    if (!axes) return [x];
    return [reduce(x, axes, n.attrs.keepdims ?? 1, 0, (s, v) => s + v, (s, c) => s / c)];
  },
  ReduceSum: (n, [x, axesT]) => {
    const axes = reduceAxes(n, x, axesT);
    if (!axes) return [x];
    return [reduce(x, axes, n.attrs.keepdims ?? 1, 0, (s, v) => s + v, (s) => s)];
  },
  ReduceMax: (n, [x, axesT]) => {
    const axes = reduceAxes(n, x, axesT);
    if (!axes) return [x];
    return [reduce(x, axes, n.attrs.keepdims ?? 1, -Infinity, Math.max, (s) => s)];
  },
  ArgMax: (n, [x]) => {
    const r = x.dims.length, a = axisOf(n.attrs.axis ?? 0, r), keep = n.attrs.keepdims ?? 1;
    const outer = size(x.dims.slice(0, a)), D = x.dims[a], inner = size(x.dims.slice(a + 1));
    const d = new Float64Array(outer * inner);
    for (let o = 0; o < outer; o++)
      for (let i = 0; i < inner; i++) {
        let best = 0, bv = -Infinity;
        for (let k = 0; k < D; k++) {
          const v = x.data[(o * D + k) * inner + i];
          if (n.attrs.select_last_index ? v >= bv : v > bv) { bv = v; best = k; }
        }
        d[o * inner + i] = best;
      }
    const dims = keep ? x.dims.map((v, i) => (i === a ? 1 : v)) : x.dims.filter((_, i) => i !== a);
    return [T("i64", dims, d)];
  },
  Softmax: (n, [x]) => {
    const { a, D, inner } = softmaxAxis(n, x.dims);
    const outer = size(x.dims.slice(0, a));
    const d = new Float32Array(x.data.length);
    const e = new Float64Array(D);
    for (let o = 0; o < outer; o++)
      for (let i = 0; i < inner; i++) {
        let m = -Infinity;
        for (let k = 0; k < D; k++) m = Math.max(m, x.data[(o * D + k) * inner + i]);
        let s = 0;
        for (let k = 0; k < D; k++) { e[k] = f32(Math.exp(x.data[(o * D + k) * inner + i] - m)); s += e[k]; }
        for (let k = 0; k < D; k++) d[(o * D + k) * inner + i] = e[k] / s;
      }
    return [T("f32", x.dims, d)];
  },
  LayerNormalization: (n, [x, g, b]) => {
    const r = x.dims.length, a = axisOf(n.attrs.axis ?? -1, r), eps = n.attrs.epsilon ?? 1e-5;
    const D = size(x.dims.slice(a)), rows = size(x.dims.slice(0, a));
    const d = new Float32Array(x.data.length);
    for (let q = 0; q < rows; q++) {
      let m = 0, v = 0;
      for (let k = 0; k < D; k++) m += x.data[q * D + k];
      m /= D;
      for (let k = 0; k < D; k++) { const t = x.data[q * D + k] - m; v += t * t; }
      v /= D;
      const inv = 1 / Math.sqrt(v + eps);
      for (let k = 0; k < D; k++) d[q * D + k] = (x.data[q * D + k] - m) * inv * g.data[k] + (b ? b.data[k] : 0);
    }
    return [T("f32", x.dims, d)];
  },
  BatchNormalization: (n, [x, sc, b, mean, vr]) => {
    const eps = n.attrs.epsilon ?? 1e-5, C = x.dims[1], inner = size(x.dims.slice(2)), N = x.dims[0];
    const d = new Float32Array(x.data.length);
    for (let q = 0; q < N; q++)
      for (let c = 0; c < C; c++) {
        const k = f32(sc.data[c] / Math.sqrt(vr.data[c] + eps)), o = f32(b.data[c] - mean.data[c] * k);
        for (let i = 0; i < inner; i++) { const j = (q * C + c) * inner + i; d[j] = x.data[j] * k + o; }
      }
    return [T("f32", x.dims, d)];
  },
  MatMul: (n, [a, b]) => [matmul(a, b)],
  Gemm: (n, [a, b, c]) => {
    const A = n.attrs.transA ? transpose(a) : a, B = n.attrs.transB ? transpose(b) : b;
    const alpha = n.attrs.alpha ?? 1, beta = n.attrs.beta ?? 1;
    const y = matmul(A, B);
    if (alpha !== 1) for (let i = 0; i < y.data.length; i++) y.data[i] *= alpha;
    return [c ? binary(y, beta === 1 ? c : unary(c, (v) => v * beta), (p, q) => p + q) : y];
  },
  Conv: (n, [x, w, b]) => [conv(x, w, b, n.attrs)],
  MaxPool: (n, [x]) => [pool(x, n.attrs, true)],
  AveragePool: (n, [x]) => [pool(x, n.attrs, false)],
  GlobalAveragePool: (n, [x]) => [reduce(x, x.dims.map((_, i) => i).slice(2), 1, 0, (s, v) => s + v, (s, c) => s / c)],
  DepthToSpace: (n, [x]) => {
    const [N, C, H, W] = x.dims, bs = n.attrs.blocksize, crd = n.attrs.mode === "CRD";
    const c = C / (bs * bs);
    const t = crd ? T(x.dtype, [N, c, bs, bs, H, W], x.data) : T(x.dtype, [N, bs, bs, c, H, W], x.data);
    const p = transpose(t, crd ? [0, 1, 4, 2, 5, 3] : [0, 3, 4, 1, 5, 2]);
    return [T(x.dtype, [N, c, H * bs, W * bs], p.data)];
  },
  Resize: (n, [x, roi, scales, sizes]) => {
    const { mode, od, sc } = resizePlan(n, x.dims, scales, sizes);
    if (mode === "linear") return [resizeLinear(x, od, sc)];
    const r = x.dims.length;
    const xs = stridesOf(x.dims), n0 = size(od), d = alloc(x.dtype, n0);
    const maps = od.map((D, a) => Int32Array.from({ length: D }, (_, i) => Math.min(Math.floor(i / sc[a]), x.dims[a] - 1)));
    const idx = new Array(r).fill(0);
    for (let e = 0; e < n0; e++) {
      let o = 0;
      for (let a = 0; a < r; a++) o += maps[a][idx[a]] * xs[a];
      d[e] = x.data[o];
      for (let a = r - 1; a >= 0; a--) { if (++idx[a] < od[a]) break; idx[a] = 0; }
    }
    return [T(x.dtype, od, d)];
  },
};

// ------------------------------------------------------------------ the graph

export class Graph {
  // model: parseModel's output
  constructor(model) {
    this.meta = model.meta;
    this.opset = model.opset;
    // opset 10 and earlier give Resize, Slice and Upsample their inputs in another order
    if (model.opset && model.opset < 11) throw new Error(`opset ${model.opset}: models from opset 11 up are supported`);
    const g = model.graph;
    for (const n of g.nodes) if (n.op === "Softmax" && model.opset && model.opset < 13) n.attrs._coerce2d = 1;
    this.inputs = g.inputs.filter((i) => !g.inits.some((t) => t.name === i.name));
    this.outputs = g.outputs.map((o) => o.name);
    const consts = new Map();
    for (const t of g.inits) consts.set(t.name, tensorData(t));
    // fold every node whose inputs are all constant
    this.nodes = [];
    for (const n of g.nodes) {
      const ins = n.inputs.filter((i) => i);
      if (ins.every((i) => consts.has(i)) && n.op !== "Shape") {
        const op = OPS[n.op];
        if (!op) throw new Error(`op ${n.op} not supported`);
        const outs = op(n, n.inputs.map((i) => (i ? consts.get(i) : null)));
        n.outputs.forEach((o, k) => consts.set(o, outs[k]));
      } else {
        if (!OPS[n.op]) throw new Error(`op ${n.op} not supported`);
        this.nodes.push(n);
      }
    }
    // keep only the constants the remaining nodes read
    const used = new Set(this.nodes.flatMap((n) => n.inputs));
    this.consts = new Map([...consts].filter(([k]) => used.has(k) || this.outputs.includes(k)));
    // the last node that reads each value (to free intermediates)
    this.lastUse = new Map();
    this.nodes.forEach((n, i) => n.inputs.forEach((v) => v && this.lastUse.set(v, i)));
  }
  // append nodes after the graph's own (e.g. a reduction of an output that is cheaper to read back)
  append(nodes) {
    for (const n of nodes) {
      if (!OPS[n.op]) throw new Error(`op ${n.op} not supported`);
      const i = this.nodes.push(n) - 1;
      n.inputs.forEach((v) => v && this.lastUse.set(v, i));
    }
    return this;
  }
  static fromBytes(bytes) { return new Graph(parseModel(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))); }

  // feeds: {name: tensor}; returns {name: tensor} for the graph outputs (or `want`)
  run(feeds, want = this.outputs) {
    const v = new Map(this.consts);
    for (const [k, t] of Object.entries(feeds)) v.set(k, t);
    for (const n of this.nodes) {
      const ins = n.inputs.map((i) => (i ? v.get(i) : null));
      const outs = OPS[n.op](n, ins);
      n.outputs.forEach((o, k) => v.set(o, outs[k]));
    }
    return Object.fromEntries(want.map((k) => [k, v.get(k)]));
  }
}
