// Flatten a photo before the model sees it, so it draws fewer, larger shapes. Unlimited-SVG traces texture (fur,
// feathers, foliage) as long runs of near-identical strokes; on a busy photo that can exhaust the token budget or
// fall into a stroke that repeats until the limit. Simplifying removes the texture and keeps the edges:
//
//   1. shrink to the level's working size (PIL bicubic, as preprocess.js resizes)
//   2. Kuwahara filter: each pixel takes the mean colour of the least varied of the four quadrants around it,
//      which flattens texture into patches while keeping edges sharp
//   3. k-means in RGB to the level's number of colours (k-means++ start on a sample of pixels)
//   4. a 3 x 3 majority filter on the colour labels, to remove specks
//
//   const out = simplify(rgbaOf(bitmap), "medium");   // { data: RGBA bytes, width, height }, opaque
//
// The result goes to toPixels like any image; the model still sees it at 2048 x 2048.

import { flattenAlpha, resizeBicubic } from "./preprocess.js";

export const LEVELS = {
  light: { side: 1024, radius: 2, colors: 32, majority: 1, label: "Light: 32 colours" },
  medium: { side: 768, radius: 3, colors: 16, majority: 1, label: "Medium: 16 colours" },
  strong: { side: 512, radius: 4, colors: 8, majority: 2, label: "Strong: 8 colours" },
};

// Kuwahara over an RGB image with summed-area tables (cost independent of the radius).
function kuwahara(rgb, w, h, r) {
  const W = w + 1, n = W * (h + 1);
  const S = [new Float64Array(n), new Float64Array(n), new Float64Array(n)], L2 = new Float64Array(n), L1 = new Float64Array(n);
  for (let y = 0; y < h; y++) {
    let a0 = 0, a1 = 0, a2 = 0, l1 = 0, l2 = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, R = rgb[i], G = rgb[i + 1], B = rgb[i + 2], Y = 0.299 * R + 0.587 * G + 0.114 * B;
      a0 += R; a1 += G; a2 += B; l1 += Y; l2 += Y * Y;
      const o = (y + 1) * W + x + 1, u = y * W + x + 1;
      S[0][o] = S[0][u] + a0; S[1][o] = S[1][u] + a1; S[2][o] = S[2][u] + a2; L1[o] = L1[u] + l1; L2[o] = L2[u] + l2;
    }
  }
  const box = (T, x0, y0, x1, y1) => T[y1 * W + x1] - T[y0 * W + x1] - T[y1 * W + x0] + T[y0 * W + x0];   // [x0, x1) x [y0, y1)
  const out = new Uint8Array(rgb.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = Infinity, bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;
    for (let q = 0; q < 4; q++) {
      const x0 = Math.max(0, q & 1 ? x : x - r), x1 = Math.min(w, (q & 1 ? x + r : x) + 1);
      const y0 = Math.max(0, q & 2 ? y : y - r), y1 = Math.min(h, (q & 2 ? y + r : y) + 1);
      const c = (x1 - x0) * (y1 - y0), m = box(L1, x0, y0, x1, y1) / c, v = box(L2, x0, y0, x1, y1) / c - m * m;
      if (v < best) { best = v; bx0 = x0; by0 = y0; bx1 = x1; by1 = y1; }
    }
    const c = (bx1 - bx0) * (by1 - by0), i = (y * w + x) * 3;
    for (let k = 0; k < 3; k++) out[i + k] = Math.round(box(S[k], bx0, by0, bx1, by1) / c);
  }
  return out;
}

// A small deterministic generator, so the same image and level always give the same result.
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// k-means in RGB: k centres, and the index of the nearest centre for every pixel.
function kmeans(rgb, k, iters = 10, sample = 20000) {
  const n = rgb.length / 3, rand = rng(12345);
  const idx = n <= sample ? Array.from({ length: n }, (_, i) => i) : Array.from({ length: sample }, () => Math.floor(rand() * n));
  const P = new Float32Array(idx.length * 3);
  idx.forEach((p, j) => { P[j * 3] = rgb[p * 3]; P[j * 3 + 1] = rgb[p * 3 + 1]; P[j * 3 + 2] = rgb[p * 3 + 2]; });
  const m = idx.length, C = new Float32Array(k * 3), d2 = new Float32Array(m).fill(Infinity);
  // k-means++ start
  let first = Math.floor(rand() * m);
  C.set(P.subarray(first * 3, first * 3 + 3), 0);
  for (let c = 1; c < k; c++) {
    let tot = 0;
    for (let j = 0; j < m; j++) {
      const dr = P[j * 3] - C[(c - 1) * 3], dg = P[j * 3 + 1] - C[(c - 1) * 3 + 1], db = P[j * 3 + 2] - C[(c - 1) * 3 + 2];
      d2[j] = Math.min(d2[j], dr * dr + dg * dg + db * db); tot += d2[j];
    }
    let goal = rand() * tot, pick = m - 1;
    for (let j = 0; j < m; j++) { goal -= d2[j]; if (goal <= 0) { pick = j; break; } }
    C.set(P.subarray(pick * 3, pick * 3 + 3), c * 3);
  }
  const nearest = (r, g, b) => {
    let bi = 0, bd = Infinity;
    for (let c = 0; c < k; c++) { const dr = r - C[c * 3], dg = g - C[c * 3 + 1], db = b - C[c * 3 + 2], d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; bi = c; } }
    return bi;
  };
  for (let it = 0; it < iters; it++) {
    const acc = new Float64Array(k * 4);
    for (let j = 0; j < m; j++) { const c = nearest(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); acc[c * 4] += P[j * 3]; acc[c * 4 + 1] += P[j * 3 + 1]; acc[c * 4 + 2] += P[j * 3 + 2]; acc[c * 4 + 3]++; }
    for (let c = 0; c < k; c++) if (acc[c * 4 + 3] > 0) for (let q = 0; q < 3; q++) C[c * 3 + q] = acc[c * 4 + q] / acc[c * 4 + 3];
  }
  const lab = new Uint8Array(n);
  for (let p = 0; p < n; p++) lab[p] = nearest(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);
  return { C, lab };
}

// Each label becomes the most common label of its 3 x 3 neighbourhood (ties keep the pixel's own).
function majority(lab, w, h, k) {
  const out = new Uint8Array(lab.length), cnt = new Uint16Array(k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const seen = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
      const l = lab[yy * w + xx]; if (cnt[l]++ === 0) seen.push(l);
    }
    const own = lab[y * w + x]; let best = own;
    for (const l of seen) if (cnt[l] > cnt[best]) best = l;
    out[y * w + x] = best;
    for (const l of seen) cnt[l] = 0;
  }
  return out;
}

// rgba: { data, width, height } (RGBA bytes). Returns an opaque RGBA image of at most the level's working size.
export function simplify(rgba, level = "medium") {
  const L = LEVELS[level];
  if (!L) throw new Error(`simplify: unknown level ${level}`);
  let w = rgba.width, h = rgba.height;
  let rgb = flattenAlpha(rgba.data, w, h);
  const s = Math.min(1, L.side / Math.max(w, h));
  if (s < 1) {
    const ow = Math.max(1, Math.round(w * s)), oh = Math.max(1, Math.round(h * s));
    rgb = resizeBicubic(rgb, w, h, ow, oh); w = ow; h = oh;
  }
  rgb = kuwahara(rgb, w, h, L.radius);
  const k = L.colors;
  let { C, lab } = kmeans(rgb, k);
  for (let i = 0; i < L.majority; i++) lab = majority(lab, w, h, k);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const c = lab[p];
    data[p * 4] = Math.round(C[c * 3]); data[p * 4 + 1] = Math.round(C[c * 3 + 1]); data[p * 4 + 2] = Math.round(C[c * 3 + 2]); data[p * 4 + 3] = 255;
  }
  return { data, width: w, height: h };
}
