// Shapes as distance fields. A shape arrives as a coverage mask (0..1 per pixel); everything the generator asks about
// it ("how far to the edge?", "which way is out?") is answered from a signed distance grid, positive inside.

const INF = 1e20;
function edt1d(f, d, v, z, n, off, st) {                       // Felzenszwalb & Huttenlocher
  for (let q = 0; q < n; q++) f[q] = d[off + q * st];
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k2 = 0; q < n; q++) { while (z[k2 + 1] < q) k2++; const r = v[k2], e = q - r; d[off + q * st] = f[r] + e * e; }
}
function edt(d, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), z = new Float64Array(n + 1), v = new Uint16Array(n);
  for (let x = 0; x < w; x++) edt1d(f, d, v, z, h, x, w);
  for (let y = 0; y < h; y++) edt1d(f, d, v, z, w, y * w, 1);
}

export class Field {
  constructor(w, h, data) { this.w = w; this.h = h; this.d = data; }
  at(x, y) {
    const { w, h, d } = this; x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
    const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * w + i;
    return (d[o] * (1 - u) + d[o + 1] * u) * (1 - v) + (d[o + w] * (1 - u) + d[o + w + 1] * u) * v;
  }
  grad(x, y, e = 1.5) { const gx = this.at(x + e, y) - this.at(x - e, y), gy = this.at(x, y + e) - this.at(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l]; }
}

// Signed distance in pixels from an antialiased mask, sub-pixel at the edge (as in tiny-sdf).
export function signedDistance(mask, w, h) {
  const n = w * h, o = new Float64Array(n).fill(INF), i = new Float64Array(n), out = new Float32Array(n);
  for (let k = 0; k < n; k++) { const a = mask[k]; if (a <= 0) continue; if (a >= 1) { o[k] = 0; i[k] = INF; } else { const e = 0.5 - a; o[k] = e > 0 ? e * e : 0; i[k] = e < 0 ? e * e : 0; } }
  edt(o, w, h); edt(i, w, h);
  for (let k = 0; k < n; k++) out[k] = Math.sqrt(i[k]) - Math.sqrt(o[k]);
  return new Field(w, h, out);
}
// Distance to a set of pixels, given as a list of weights: 0 on the set, INF off it.
export function distanceTo(seed, w, h) {
  const d = new Float64Array(w * h); for (let k = 0; k < d.length; k++) d[k] = seed[k] ? 0 : INF;
  edt(d, w, h); const out = new Float32Array(d.length); for (let k = 0; k < d.length; k++) out[k] = Math.sqrt(d[k]);
  return new Field(w, h, out);
}

// Splits a shape into the part wide enough to hold leaves and the thin rest (legs, hairlines), which is inked solid.
// The wide part is a morphological opening: shrink by r, then grow back by r. r may vary over the shape.
export function splitThin(sdf, r, least = 0) {
  const { w, h, d } = sdf, n = w * h, core = new Uint8Array(n); let any = false;
  for (let k = 0; k < n; k++) if (d[k] > 0 && d[k] > r(k % w, (k / w) | 0)) { core[k] = 1; any = true; }
  const wide = new Float32Array(n), thin = new Float32Array(n), cov = v => v < -0.5 ? 0 : v > 0.5 ? 1 : v + 0.5;
  const back = any ? distanceTo(core, w, h).d : null;
  for (let k = 0; k < n; k++) { const m = cov(d[k]); if (m <= 0) continue; const g = back ? cov(r(k % w, (k / w) | 0) + 0.6 - back[k]) : 0; wide[k] = Math.min(m, g); thin[k] = m - wide[k]; }
  if (least && any) {
    const id = new Int32Array(n), st = []; let c = 0;
    for (let s = 0; s < n; s++) { if (id[s] || wide[s] < .5) continue; c++; id[s] = c; st.push(s); const all = [s]; let touch = 0;
      while (st.length) { const k = st.pop(), x = k % w; for (const q of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) { if (q < 0 || q >= n) continue; if (thin[q] > .5) touch++; if (!id[q] && wide[q] >= .5) { id[q] = c; st.push(q); all.push(q); } } }
      if (touch > 6 && all.length < least) for (const k of all) { thin[k] += wide[k]; wide[k] = 0; } }
  }
  return { wide, thin, any };
}

// Closed outlines of {field > level} by marching squares, holes included. Used for the inked parts and for export.
export function contours(field, level = 0, minArea = 0) {
  const { w, h, d } = field, V = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? -1e3 : d[y * w + x] - level;
  const next = new Map(), key = (x, y, e) => ((y + 1) * (w + 2) + x + 1) * 2 + e;           // e 0: edge to the right of (x,y), 1: edge below it
  const pt = k => { const e = k & 1, c = k >> 1, x = c % (w + 2) - 1, y = ((c / (w + 2)) | 0) - 1, a = V(x, y), b = e ? V(x, y + 1) : V(x + 1, y), t = Math.min(1, Math.max(0, a / (a - b))); return e ? [x, y + t] : [x + t, y]; };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = V(x, y) > 0, b = V(x + 1, y) > 0, c = V(x + 1, y + 1) > 0, e = V(x, y + 1) > 0, code = a | b << 1 | c << 2 | e << 3;
    if (code === 0 || code === 15) continue;
    const T = key(x, y, 0), R = key(x + 1, y, 1), B = key(x, y + 1, 0), L = key(x, y, 1), go = (p, q) => next.set(p, q);
    switch (code) {                                              // inside stays on the left
      case 1: go(L, T); break; case 2: go(T, R); break; case 3: go(L, R); break; case 4: go(R, B); break;
      case 5: go(L, T); go(R, B); break; case 6: go(T, B); break; case 7: go(L, B); break; case 8: go(B, L); break;
      case 9: go(B, T); break; case 10: go(T, R); go(B, L); break; case 11: go(B, R); break; case 12: go(R, L); break;
      case 13: go(R, T); break; case 14: go(T, L); break;
    }
  }
  const rings = [];
  while (next.size) {
    const s = next.keys().next().value, ring = []; let k = s;
    while (next.has(k)) { ring.push(pt(k)); const n = next.get(k); next.delete(k); k = n; }
    if (ring.length > 3 && Math.abs(area(ring)) >= minArea) rings.push(ring);
  }
  return rings;
}
export const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
// Douglas-Peucker on a closed ring
export function simplify(ring, tol) {
  const keep = new Uint8Array(ring.length), t2 = tol * tol; let far = 0, fd = -1;
  for (let i = 0; i < ring.length; i++) { const e = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2; if (e > fd) { fd = e; far = i; } }
  keep[0] = keep[far] = 1; const st = [[0, far], [far, ring.length]];
  while (st.length) { const [a, b] = st.pop(), A = ring[a], B = ring[b % ring.length], dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy || 1; let m = -1, md = t2;
    for (let i = a + 1; i < b; i++) { const u = Math.max(0, Math.min(1, ((ring[i][0] - A[0]) * dx + (ring[i][1] - A[1]) * dy) / L)), e = (ring[i][0] - A[0] - u * dx) ** 2 + (ring[i][1] - A[1] - u * dy) ** 2; if (e > md) { md = e; m = i; } }
    if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  return ring.filter((_, i) => keep[i]);
}
