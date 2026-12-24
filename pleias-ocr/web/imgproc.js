// The OpenCV, NumPy and Pillow image operations Pleias-OCR's pipeline uses (PLAN.md 4.1; from indra-tiny's file), on 8-bit grayscale images
// ({data: Uint8Array, w, h}), following OpenCV's own arithmetic where it is cheap to:
// INTER_AREA decimation by exact area weights (float32 accumulation, round half to even),
// INTER_LINEAR and INTER_AREA upscaling with 11-bit fixed-point coefficients, warpAffine
// in float32 as OpenCV 5 does, and connected components labelled
// in raster order. Results can still differ from cv2 by one grey level where OpenCV takes a
// vectorized or IPP path.

export const img = (w, h, data = new Uint8Array(w * h)) => ({ w, h, data });

// Python's round(): half to even
export function pyRound(x) {
  const f = Math.floor(x), d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
const sat8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const f32 = Math.fround;
// round half to even, for hot loops (|v| < 2^51)
const rint = (v) => (v + 6755399441055744) - 6755399441055744;

// cv2.resize(src, (dw, dh), interpolation) for INTER_AREA ("area") or INTER_LINEAR ("linear")
// whether resize() takes the area-decimation path (the one deskew.js also runs on the GPU)
export function isAreaDecimate(src, dw, dh, interp) {
  const sx = src.w / dw, sy = src.h / dh;
  if (interp !== "area" || sx < 1 || sy < 1 || (dw === src.w && dh === src.h)) return false;
  return !(Math.abs(sx - Math.round(sx)) < 1e-12 && Math.abs(sy - Math.round(sy)) < 1e-12);
}

// fx: the scale factor given to cv2.resize(fx=, fy=); the source step is 1/fx, not src/dst
export function resize(src, dw, dh, interp, fx = 0) {
  if (interp === "linear") return linearResize(src, dw, dh, fx);
  if (interp === "cubic") return cubicResize(src, dw, dh, fx);
  if (dw === src.w && dh === src.h) return img(dw, dh, src.data.slice());
  const sx = 1 / (fx || dw / src.w), sy = 1 / (fx || dh / src.h); // scale = source / destination
  if (interp === "area" && sx >= 1 && sy >= 1) {
    const ix = Math.round(sx), iy = Math.round(sy);
    if (Math.abs(sx - ix) < 1e-12 && Math.abs(sy - iy) < 1e-12) return areaFast(src, dw, dh, ix, iy);
    return areaDecimate(src, dw, dh, sx, sy);
  }
  return bilinear(src, dw, dh, interp === "area");
}

// one axis, OpenCV INTER_LINEAR as in D/resize2.mjs: x clamps the weight at the edges, y only the row index
function linAxis(ss, ds, inv, isY) {
  const scale = 1 / inv, idx = new Int32Array(ds), a0 = new Int32Array(ds), a1 = new Int32Array(ds);
  for (let d = 0; d < ds; d++) {
    let f = f32((d + 0.5) * scale - 0.5), s = Math.floor(f);
    f = f32(f - s);
    if (!isY) { if (s < 0) { f = 0; s = 0; } if (s >= ss - 1) { f = 0; s = ss - 1; } }
    idx[d] = s;
    a0[d] = pyRound(f32(f32(1 - f) * 2048));
    a1[d] = pyRound(f32(f * 2048));
  }
  return { idx, a0, a1 };
}

function linearResize(src, dw, dh, fx) {
  const w = src.w, h = src.h, s = src.data;
  const X = linAxis(w, dw, fx || dw / w, false), Y = linAxis(h, dh, fx || dh / h, true);
  const out = img(dw, dh);
  const clip = (v, n) => Math.min(Math.max(v, 0), n - 1);
  const row = (y) => {
    const r = new Int32Array(dw), o = clip(y, h) * w;
    for (let x = 0; x < dw; x++) {
      const i = X.idx[x];
      r[x] = s[o + i] * X.a0[x] + s[o + Math.min(i + 1, w - 1)] * X.a1[x];
    }
    return r;
  };
  for (let y = 0; y < dh; y++) {
    const r0 = row(Y.idx[y]), r1 = row(Y.idx[y] + 1), b0 = Y.a0[y], b1 = Y.a1[y];
    for (let x = 0; x < dw; x++)
      out.data[y * dw + x] = sat8((((r0[x] >> 4) * b0 >> 16) + ((r1[x] >> 4) * b1 >> 16) + 2) >> 2);
  }
  return out;
}

// INTER_CUBIC: Intel IPP in the wheel, so float32 weights (A = -0.75) and float64 sums, no
// fixed-point rounding between passes; rounded once at the end (D/resize2.mjs, vec = 0)
const CA = -0.75;
function cubCoef(x) {
  const c0 = f32(f32(f32(f32(f32(CA * f32(x + 1)) - f32(5 * CA)) * f32(x + 1)) + f32(8 * CA)) * f32(x + 1) - f32(4 * CA));
  const c1 = f32(f32(f32(f32(f32(CA + 2) * x) - f32(CA + 3)) * x) * x + 1);
  const y = f32(1 - x);
  const c2 = f32(f32(f32(f32(f32(CA + 2) * y) - f32(CA + 3)) * y) * y + 1);
  return [c0, c1, c2, f32(f32(f32(1 - c0) - c1) - c2)];
}

// float32 weights, float64 sums: horizontal, then vertical, no rounding between; rint once at the end
function cubAxis(ss, ds, inv) {
  const scale = 1 / inv, idx = new Int32Array(ds), a = new Float64Array(ds * 4);
  for (let d = 0; d < ds; d++) {
    let f = f32((d + 0.5) * scale - 0.5), s = Math.floor(f);
    f = f32(f - s);
    idx[d] = s;
    cubCoef(f).forEach((c, k) => { a[d * 4 + k] = c; });
  }
  return { idx, a };
}

function cubicResize(src, dw, dh, fx) {
  const w = src.w, h = src.h, s = src.data;
  const X = cubAxis(w, dw, fx || dw / w), Y = cubAxis(h, dh, fx || dh / h);
  const clip = (v, n) => Math.min(Math.max(v, 0), n - 1);
  const rows = [];
  for (let y = 0; y < h; y++) {
    const r = new Float64Array(dw);
    for (let x = 0; x < dw; x++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += s[y * w + clip(X.idx[x] - 1 + k, w)] * X.a[x * 4 + k];
      r[x] = v;
    }
    rows.push(r);
  }
  const out = img(dw, dh);
  for (let y = 0; y < dh; y++) {
    const R = [0, 1, 2, 3].map((k) => rows[clip(Y.idx[y] - 1 + k, h)]);
    const b = [0, 1, 2, 3].map((k) => Y.a[y * 4 + k]);
    for (let x = 0; x < dw; x++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += R[k][x] * b[k];
      out.data[y * dw + x] = sat8(pyRound(v));
    }
  }
  return out;
}

function areaFast(src, dw, dh, kx, ky) {
  const out = img(dw, dh), s = src.data, W = src.w;
  const area = kx * ky, inv = f32(1 / area);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      let sum = 0;
      for (let j = 0; j < ky; j++) {
        const r = (y * ky + j) * W + x * kx;
        for (let i = 0; i < kx; i++) sum += s[r + i];
      }
      out.data[y * dw + x] = kx === 2 && ky === 2 ? (sum + 2) >> 2 : sat8(pyRound(f32(sum * inv)));
    }
  }
  return out;
}

// computeResizeAreaTab for one axis, as typed arrays: entry k adds source si[k] * a[k] to destination di[k]
export function areaTab(ssize, dsize, scale) {
  const cap = Math.ceil(dsize * (scale + 2)) + 2;
  const di = new Int32Array(cap), si = new Int32Array(cap), a = new Float32Array(cap);
  let n = 0;
  const put = (d, s, v) => { di[n] = d; si[n] = s; a[n++] = v; };
  for (let dx = 0; dx < dsize; dx++) {
    const fsx1 = dx * scale, fsx2 = fsx1 + scale;
    const cellWidth = Math.min(scale, ssize - fsx1);
    let sx1 = Math.ceil(fsx1), sx2 = Math.floor(fsx2);
    sx2 = Math.min(sx2, ssize - 1);
    sx1 = Math.min(sx1, sx2);
    if (sx1 - fsx1 > 1e-3) put(dx, sx1 - 1, (sx1 - fsx1) / cellWidth);
    for (let sx = sx1; sx < sx2; sx++) put(dx, sx, 1.0 / cellWidth);
    if (fsx2 - sx2 > 1e-3) put(dx, sx2, Math.min(Math.min(fsx2 - sx2, 1), cellWidth) / cellWidth);
  }
  return { n, di, si, a };
}

function areaDecimate(src, dw, dh, sx, sy) {
  const X = areaTab(src.w, dw, sx), Y = areaTab(src.h, dh, sy);
  const { n: nx, di, si, a } = X;
  const out = img(dw, dh), o = out.data, s = src.data, W = src.w;
  const buf = new Float32Array(dw), sum = new Float32Array(dw);
  const flush = (dy) => { for (let x = 0, q = dy * dw; x < dw; x++) o[q + x] = sat8(rint(sum[x])); };
  let prev = -1, have = -1;
  for (let k = 0; k < Y.n; k++) {
    const dy = Y.di[k], beta = Y.a[k];
    if (Y.si[k] !== have) {                       // a row on a cell boundary serves two destination rows
      have = Y.si[k];
      const r = have * W;
      for (let i = 0; i < nx;) {
        const d = di[i];
        let v = f32(0);
        do { v = f32(v + f32(s[r + si[i]] * a[i])); i++; } while (i < nx && di[i] === d);
        buf[d] = v;
      }
    }
    if (dy !== prev) {
      if (prev >= 0) flush(prev);
      for (let x = 0; x < dw; x++) sum[x] = f32(beta * buf[x]);
      prev = dy;
    } else {
      for (let x = 0; x < dw; x++) sum[x] = f32(sum[x] + f32(beta * buf[x]));
    }
  }
  if (prev >= 0) flush(prev);
  return out;
}

// separable linear interpolation, OpenCV's coordinate rules for INTER_LINEAR or INTER_AREA
// (upscaling), 11-bit fixed-point coefficients, scalar rounding
export function coefs(ssize, dsize, areaMode) {
  const inv = dsize / ssize, scale = 1 / inv; // as OpenCV rounds it: ssize / dsize can pick another source row
  const idx = new Int32Array(dsize), a0 = new Int32Array(dsize), a1 = new Int32Array(dsize);
  for (let d = 0; d < dsize; d++) {
    let s, f;
    if (!areaMode) {
      f = f32((d + 0.5) * scale - 0.5);
      s = Math.floor(f);
      f = f32(f - s);
    } else {
      s = Math.floor(d * scale);
      f = f32(d + 1 - (s + 1) * inv);
      f = f <= 0 ? 0 : f32(f - Math.floor(f));
    }
    if (s < 0) { f = 0; s = 0; }
    if (s >= ssize - 1) { f = 0; s = ssize - 1; }
    idx[d] = s;
    a0[d] = pyRound(f32(1 - f) * 2048);
    a1[d] = pyRound(f * 2048);
  }
  return { idx, a0, a1 };
}

function bilinear(src, dw, dh, areaMode) {
  const X = coefs(src.w, dw, areaMode), Y = coefs(src.h, dh, areaMode);
  const s = src.data, W = src.w, out = img(dw, dh);
  const rows = new Map();
  const hrow = (sy) => {
    let r = rows.get(sy);
    if (!r) {
      r = new Int32Array(dw);
      const o = sy * W;
      for (let x = 0; x < dw; x++) {
        const i = X.idx[x];
        r[x] = s[o + i] * X.a0[x] + (i + 1 < W ? s[o + i + 1] : s[o + i]) * X.a1[x];
      }
      rows.set(sy, r);
      if (rows.size > 4) rows.delete(rows.keys().next().value);
    }
    return r;
  };
  for (let y = 0; y < dh; y++) {
    const sy = Y.idx[y];
    const r0 = hrow(sy), r1 = hrow(Math.min(sy + 1, src.h - 1));
    const b0 = Y.a0[y], b1 = Y.a1[y];
    for (let x = 0; x < dw; x++) {
      // VResizeLinear's vector path: ((S0 >> 4) * b0 >> 16) + ((S1 >> 4) * b1 >> 16), then (+ 2) >> 2
      const v = (((r0[x] >> 4) * b0) >> 16) + (((r1[x] >> 4) * b1) >> 16);
      out.data[y * dw + x] = sat8((v + 2) >> 2);
    }
  }
  return out;
}

// cv2.getRotationMatrix2D(center, angle, scale)
export function rotationMatrix(cx, cy, angle, scale = 1) {
  const a = (angle * Math.PI) / 180;
  const al = scale * Math.cos(a), be = scale * Math.sin(a);
  return [al, be, (1 - al) * cx - be * cy, -be, al, be * cx + (1 - al) * cy];
}

// cv2.warpAffine(src, M, (dw, dh), INTER_LINEAR, border): border "replicate" or a constant value.
// OpenCV 5's 8-bit linear warp maps each destination pixel through the inverse matrix in float32
// and interpolates in float32; this matches cv2 5.1 on all but ~0.01% of pixels (off by 1).
export function warpAffine(src, Mf, dw, dh, border = 0) {
  const D = Mf[0] * Mf[4] - Mf[1] * Mf[3];
  const id = D !== 0 ? 1 / D : 0;
  const a11 = Mf[4] * id, a22 = Mf[0] * id, a12 = -Mf[1] * id, a21 = -Mf[3] * id;
  const M = [a11, a12, -a11 * Mf[2] - a12 * Mf[5], a21, a22, -a21 * Mf[2] - a22 * Mf[5]].map(f32);
  const out = img(dw, dh), s = src.data, W = src.w, H = src.h;
  const rep = border === "replicate";
  const px = (x, y) => {
    if (x >= 0 && x < W && y >= 0 && y < H) return s[y * W + x];
    if (!rep) return border;
    return s[Math.min(Math.max(y, 0), H - 1) * W + Math.min(Math.max(x, 0), W - 1)];
  };
  for (let y = 0; y < dh; y++) {
    const by0 = f32(M[1] * y), by1 = f32(M[4] * y);
    for (let x = 0; x < dw; x++) {
      const sx = f32(f32(f32(M[0] * x) + by0) + M[2]), sy = f32(f32(f32(M[3] * x) + by1) + M[5]);
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = f32(sx - x0), fy = f32(sy - y0);
      const p00 = px(x0, y0), p01 = px(x0 + 1, y0), p10 = px(x0, y0 + 1), p11 = px(x0 + 1, y0 + 1);
      const top = f32(p00 + f32(fx * f32(p01 - p00))), bot = f32(p10 + f32(fx * f32(p11 - p10)));
      out.data[y * dw + x] = sat8(pyRound(f32(top + f32(fy * f32(bot - top)))));
    }
  }
  return out;
}

// np.rot90(a, k): k quarter turns counter-clockwise
export function rot90(src, k) {
  k = ((k % 4) + 4) % 4;
  if (k === 0) return img(src.w, src.h, src.data.slice());
  const { w, h, data } = src;
  if (k === 2) {
    const out = img(w, h);
    for (let i = 0; i < w * h; i++) out.data[i] = data[w * h - 1 - i];
    return out;
  }
  const out = img(h, w); // width h, height w
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // k=1: out[w-1-x, y] = a[y, x]; k=3: out[x, h-1-y] = a[y, x]
      if (k === 1) out.data[(w - 1 - x) * h + y] = data[y * w + x];
      else out.data[x * h + (h - 1 - y)] = data[y * w + x];
    }
  return out;
}

// ---- binary morphology, thresholds and statistics (PLAN.md 4.1) ----

// cv2.adaptiveThreshold(MEAN, THRESH_BINARY_INV, 31, C): 1 where src - mean <= -C; the mean is
// floor((2S + 961) / 1922) over a replicate-padded 31x31 window, S the integer window sum
export function adaptiveInv(src, C) {
  const w = src.w, h = src.h, s = src.data, R = 15;
  const out = new Uint8Array(w * h), col = new Int32Array(w);     // col: sum of the 31 rows around y
  const row = (y) => Math.min(Math.max(y, 0), h - 1) * w;
  for (let y = -R; y <= R; y++) for (let x = 0, r = row(y); x < w; x++) col[x] += s[r + x];
  for (let y = 0, i = 0; y < h; y++) {
    if (y) for (let x = 0, a = row(y + R), b = row(y - R - 1); x < w; x++) col[x] += s[a + x] - s[b + x];
    let S = 0;
    for (let x = -R; x <= R; x++) S += col[Math.min(Math.max(x, 0), w - 1)];
    for (let x = 0; x < w; x++, i++) {
      out[i] = s[i] - (((2 * S + 961) / 1922) | 0) <= -C ? 1 : 0;
      S += col[x + R + 1 < w ? x + R + 1 : w - 1] - col[x > R ? x - R : 0];
    }
  }
  return out;
}

// morphological opening with a 1-by-L line (vertical when asked), as indra's and upstream's
// reflected-border erosion: a run touching an image edge counts as infinite; an even L shifts it by +1
export function openLine(mask, w, h, L, vertical) {
  const out = new Uint8Array(w * h), a = L >> 1;
  const nLines = vertical ? w : h, n = vertical ? h : w;
  const at = (l, i) => (vertical ? i * w + l : l * w + i);
  for (let l = 0; l < nLines; l++) {
    let x = 0;
    while (x < n) {
      if (!mask[at(l, x)]) { x++; continue; }
      const s = x;
      while (x < n && mask[at(l, x)]) x++;
      const e = x;
      const e0 = Math.max(0, (s === 0 ? -1e6 : s) + a);
      const e1 = Math.min(n - 1, (e === n ? 1e6 : e) - 1 + a - L + 1);
      if (e1 >= e0) {
        const lo = Math.max(0, e0 - (L - 1 - a)), hi = Math.min(n, e1 + a + 1);
        for (let i = lo; i < hi; i++) out[at(l, i)] = 1;
      }
    }
  }
  return out;
}

// 15x15 ellipse as row spans (PLAN.md 4.1): dilation with 0 outside, erosion with 1 outside
const ELL15 = [[7, 7], [3, 11], [2, 12], [1, 13], [1, 13], [0, 14], [0, 14], [0, 14], [0, 14], [0, 14], [1, 13], [1, 13], [2, 12], [3, 11], [7, 7]];

export function closeEllipse15(mask, w, h) {
  const D = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!mask[i]) continue;
      for (let r = 0; r < 15; r++) {              // the element is symmetric, so painting it is the dilation
        const yy = y + r - 7;
        if (yy >= 0 && yy < h) D.fill(1, yy * w + Math.max(0, x + ELL15[r][0] - 7), yy * w + Math.min(w, x + ELL15[r][1] - 6));
      }
    }
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      let v = D[i];
      for (let r = 0; r < 15 && v; r++) {
        const yy = y + r - 7;
        if (yy < 0 || yy >= h) continue;
        const e = yy * w + Math.min(w, x + ELL15[r][1] - 6);
        for (let p = yy * w + Math.max(0, x + ELL15[r][0] - 7); p < e; p++) if (!D[p]) { v = 0; break; }
      }
      out[i] = v;
    }
  return out;
}

// dilation with a 3-wide, 5-high rectangle; outside is 0
export function dilate3x5(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!mask[i]) continue;
      const a = Math.max(0, x - 1), b = Math.min(w, x + 2);
      for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) out.fill(1, yy * w + a, yy * w + b);
    }
  return out;
}

// 8-connected labels, numbered in raster order of each component's first 2x2 block (y>>1, x>>1)
export function components(mask, w, h) {
  const lab0 = new Int32Array(w * h), stack = [];
  let n = 0;
  const blocks = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab0[i]) continue;
    n++;
    let key = Infinity;
    lab0[i] = n; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), y = (p / w) | 0, x = p - y * w;
      const bk = (y >> 1) * (((w - 1) >> 1) + 1) + (x >> 1);
      if (bk < key) key = bk;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (mask[q] && !lab0[q]) { lab0[q] = n; stack.push(q); }
        }
    }
    blocks.push(key);
  }
  const order = [...blocks.keys()].sort((a, b) => blocks[a] - blocks[b]);
  const remap = new Int32Array(n + 1);
  order.forEach((old, k) => { remap[old + 1] = k + 1; });
  const lab = new Int32Array(w * h), stats = new Int32Array(5 * (n + 1));
  const minx = new Int32Array(n + 1).fill(w), miny = new Int32Array(n + 1).fill(h);
  const maxx = new Int32Array(n + 1).fill(-1), maxy = new Int32Array(n + 1).fill(-1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l = lab0[y * w + x];
      if (!l) continue;
      const k = remap[l];
      lab[y * w + x] = k;
      if (x < minx[k]) minx[k] = x;
      if (y < miny[k]) miny[k] = y;
      if (x > maxx[k]) maxx[k] = x;
      if (y > maxy[k]) maxy[k] = y;
      stats[5 * k + 4]++;
    }
  for (let k = 1; k <= n; k++) {
    stats[5 * k] = minx[k]; stats[5 * k + 1] = miny[k];
    stats[5 * k + 2] = maxx[k] - minx[k] + 1; stats[5 * k + 3] = maxy[k] - miny[k] + 1;
  }
  // row 0 is the background, as cv2.connectedComponentsWithStats gives it
  let fg = 0;
  for (let k = 1; k <= n; k++) fg += stats[5 * k + 4];
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) continue;
      if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x > bx1) bx1 = x; if (y > by1) by1 = y;
    }
  stats[0] = bx0; stats[1] = by0; stats[2] = bx1 - bx0 + 1; stats[3] = by1 - by0 + 1; stats[4] = w * h - fg;
  return { n, lab, stats };
}

// np.percentile with linear interpolation on a sorted histogram or array (PLAN.md 4.1)
export function percentileHist(hist, n, q) {
  const v = (q / 100) * (n - 1), lo0 = Math.floor(v), t = v - lo0;
  const at = (r) => { let c = 0; for (let g = 0; g < 256; g++) { c += hist[g]; if (c > r) return g; } return 255; };
  const lo = at(lo0), hi = at(Math.min(lo0 + 1, n - 1));
  return t >= 0.5 ? hi - (hi - lo) * (1 - t) : lo + (hi - lo) * t;
}

export function histogram(data) {
  const h = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) h[data[i]]++;
  return h;
}

// np.percentile(linear) on float32: the quantile, the virtual index, gamma and the lerp are all float32
export function percentileF32(a, q) {
  const s = Float32Array.from(a).sort(), n = s.length;
  const qf = f32(q / 100), v = f32(qf * (n - 1)), l = Math.floor(v), t = f32(v - l);
  const lo = s[l], hi = s[Math.min(l + 1, n - 1)], d = f32(hi - lo);
  return t >= 0.5 ? f32(hi - f32(d * f32(1 - t))) : f32(lo + f32(d * t));
}

// np.median: the mean of the two middle values, in float32 for a Float32Array
export function median(a) {
  const s = (a instanceof Float32Array ? a.slice() : Float64Array.from(a)).sort(), m = s.length >> 1;
  if (s.length % 2) return s[m];
  return s instanceof Float32Array ? f32(f32(s[m - 1] + s[m]) / 2) : (s[m - 1] + s[m]) / 2;
}

// ---- perspective warp (PLAN.md 4.1) ----

// cv2.getPerspectiveTransform(q, dst): 8x8 LU with partial pivoting in float64, points and the
// -x*u products in float32
export function perspective(q, dst) {
  const A = Array.from({ length: 8 }, () => new Float64Array(8)), b = new Float64Array(8);
  for (let i = 0; i < 4; i++) {
    const x = f32(q[i][0]), y = f32(q[i][1]), u = f32(dst[i][0]), v = f32(dst[i][1]), P = A[i], Q = A[i + 4];
    P[0] = Q[3] = x; P[1] = Q[4] = y; P[2] = Q[5] = 1;
    P[6] = f32(-x * u); P[7] = f32(-y * u); Q[6] = f32(-x * v); Q[7] = f32(-y * v);
    b[i] = u; b[i + 4] = v;
  }
  for (let i = 0; i < 8; i++) {
    let k = i;
    for (let j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j;
    if (k !== i) { const r = A[i]; A[i] = A[k]; A[k] = r; const t = b[i]; b[i] = b[k]; b[k] = t; }
    const d = -1 / A[i][i];
    for (let j = i + 1; j < 8; j++) {
      const al = A[j][i] * d;
      for (let c = i + 1; c < 8; c++) A[j][c] += al * A[i][c];
      b[j] += al * b[i];
    }
  }
  const M = new Float64Array(9);
  for (let i = 7; i >= 0; i--) {
    let t = b[i];
    for (let k = i + 1; k < 8; k++) t -= A[i][k] * M[k];
    M[i] = t / A[i][i];
  }
  M[8] = 1;
  return M;
}

// cv2.invert of a 3x3 matrix: cofactors times 1/det
export function invert3(M) {
  const [a, b, c, d, e, f, g, h, i] = M;
  const t = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g));
  return Float64Array.of(
    (e * i - f * h) * t, (c * h - b * i) * t, (b * f - c * e) * t,
    (f * g - d * i) * t, (a * i - c * g) * t, (c * d - a * f) * t,
    (d * h - e * g) * t, (b * g - a * h) * t, (a * e - b * d) * t);
}

// cv2.warpPerspective (4.12, INTER_LINEAR; INTER_AREA is the same): coordinates in 32nds of a pixel,
// evaluated from the start of each block of columns, as OpenCV does. border: "replicate" or a gray value
export function warpPerspective(src, M, dw, dh, border) {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = invert3(M);
  const out = img(dw, dh), o = out.data, s = src.data, W = src.w, H = src.h;
  const rep = border === "replicate", bw = Math.min((1024 / Math.min(16, dh)) | 0, dw);
  const px = (x, y) => {
    if (x >= 0 && x < W && y >= 0 && y < H) return s[y * W + x];
    return rep ? s[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)] : border;
  };
  for (let y = 0, i = 0; y < dh; y++)
    for (let bx = 0; bx < dw; bx += bw) {
      const X0 = m0 * bx + m1 * y + m2, Y0 = m3 * bx + m4 * y + m5, W0 = m6 * bx + m7 * y + m8;
      for (let x1 = 0, n = Math.min(bw, dw - bx); x1 < n; x1++, i++) {
        let w = W0 + m6 * x1;
        w = w ? 32 / w : 0;
        const X = rint((X0 + m0 * x1) * w) | 0, Y = rint((Y0 + m3 * x1) * w) | 0;
        const ix = X >> 5, iy = Y >> 5, fx = X & 31, fy = Y & 31;
        let a, b, c, d;
        if (ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
          const p = iy * W + ix;
          a = s[p]; b = s[p + 1]; c = s[p + W]; d = s[p + W + 1];
        } else { a = px(ix, iy); b = px(ix + 1, iy); c = px(ix, iy + 1); d = px(ix + 1, iy + 1); }
        // (32 * sum + 16384) >> 15
        o[i] = ((a * (32 - fx) + b * fx) * (32 - fy) + (c * (32 - fx) + d * fx) * fy + 512) >> 10;
      }
    }
  return out;
}

// ---- Pillow's ImageDraw.polygon(points, fill): a 0/1 mask (PLAN.md 4.1) ----
export function fillPolygon(points, w, h) {
  const out = new Uint8Array(w * h), n = points.length, E = [];
  const hline = (x0, y, x1) => {
    if (y >= 0 && y < h && x1 >= 0 && x0 < w && x1 >= x0) out.fill(1, y * w + Math.max(0, x0), y * w + Math.min(w, x1 + 1));
  };
  let ymin = h, ymax = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[(i + 1) % n];
    const x0 = Math.trunc(p[0]), y0 = Math.trunc(p[1]), x1 = Math.trunc(q[0]), y1 = Math.trunc(q[1]);
    if (y0 === y1) { hline(Math.min(x0, x1), y0, Math.max(x0, x1)); continue; }
    const e = { x0, y0, lo: Math.min(y0, y1), hi: Math.max(y0, y1), dx: f32((x1 - x0) / (y1 - y0)) };
    E.push(e);
    if (e.lo < ymin) ymin = e.lo;
    if (e.hi > ymax) ymax = e.hi;
  }
  const at = (e, y) => f32(f32((y - e.y0) * e.dx) + e.x0);
  const up = (v) => (v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5));
  const down = (v) => (v >= 0 ? Math.ceil(v - 0.5) : -Math.ceil(-v - 0.5));
  ymin = Math.max(ymin, 0); ymax = Math.min(ymax, h);
  for (let y = ymin; y <= ymax; y++) {
    const xx = [];
    for (const e of E) {
      if (y < e.lo || y > e.hi) continue;
      const v = at(e, y);
      xx.push(v);
      if (y === e.hi && y < ymax) xx.push(v);    // an edge that ends here counts twice, so spans stay paired
    }
    xx.sort((a, b) => a - b);
    let pos = 0;
    for (let i = 1; i < xx.length; i += 2) {
      const e = down(xx[i]), b = Math.max(up(xx[i - 1]), pos);
      if (e < pos || e < b) continue;
      hline(b, y, e);
      pos = e + 1;
    }
  }
  return out;
}
