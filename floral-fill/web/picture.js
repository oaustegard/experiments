// Reads a picture for the plant: where it has detail (smaller leaves there), which way its lines run (leaves lie along them)
// and what colour each leaf, vine and patch of ground takes. Pure functions on pixels, no DOM.
import { drawEdge, drawLeaf, drawBud, drawFlower, mix, hex, css } from './draw.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lum = (r, g, b) => .299 * r + .587 * g + .114 * b;

// Three passes of a box filter, close to a Gaussian of the given width.
export function blur(src, w, h, s) { let a = Float32Array.from(src), b = new Float32Array(a.length); const r = Math.max(1, Math.round(s * .95)), n = 2 * r + 1;
  for (let p = 0; p < 3; p++) { for (let y = 0; y < h; y++) { let q = 0; for (let k = -r; k <= r; k++) q += a[y * w + clamp(k, 0, w - 1)]; for (let x = 0; x < w; x++) { b[y * w + x] = q / n; q += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let q = 0; for (let k = -r; k <= r; k++) q += b[clamp(k, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = q / n; q += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } } }
  return a; }

// px: RGBA bytes of a picture w x h, a few hundred pixels across. Returns maps of the same size.
export function analyse(px, w, h) { const n = w * h, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lum(px[4 * i], px[4 * i + 1], px[4 * i + 2]);
  const m = Math.max(w, h), f = blur(L, w, h, m * .004), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n), e = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = f[i + 1] - f[i - 1], b = f[i + w] - f[i - w]; xx[i] = a * a; xy[i] = a * b; yy[i] = b * b; e[i] = Math.sqrt(a * a + b * b); }
  const near = blur(e, w, h, m * .016), wide = blur(e, w, h, m * .05), d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = Math.sqrt(near[i] * (near[i] + wide[i]) * .5);
  const sorted = Float32Array.from(d).sort(), lo = sorted[n * .25 | 0], hi = Math.max(lo + 1.2, sorted[n * .97 | 0]), scale = new Float32Array(n); for (let i = 0; i < n; i++) { const t = clamp((d[i] - lo) / (hi - lo), 0, 1); scale[i] = 1.5 * Math.pow(.44 / 1.5, Math.pow(t, .7)); }
  const A = blur(xx, w, h, m * .012), B = blur(xy, w, h, m * .012), C = blur(yy, w, h, m * .012), ang = new Float32Array(n), sure = new Float32Array(n);      // structure tensor: along the lines, not across
  for (let i = 0; i < n; i++) { const t = A[i] + C[i], q = Math.sqrt((A[i] - C[i]) ** 2 + 4 * B[i] * B[i]); ang[i] = .5 * Math.atan2(2 * B[i], A[i] - C[i]) + Math.PI / 2; sure[i] = t > .6 ? q / t : 0; }
  return { w, h, scale: blur(scale, w, h, m * .014), ang, sure }; }

// The mean colour under a leaf half (side 0 or 1), a flower or a point, from pixels cw x ch that cover the plant's own w x h.
export function painter(px, cw, ch, p) { const kx = cw / p.w, ky = ch / p.h, at = (x, y) => { const i = 4 * (clamp(y * ky | 0, 0, ch - 1) * cw + clamp(x * kx | 0, 0, cw - 1)); return [px[i], px[i + 1], px[i + 2]]; };
  const mean = P => { const s = [0, 0, 0]; for (const [x, y] of P) { const c = at(x, y); for (let k = 0; k < 3; k++) s[k] += c[k]; } return s.map(v => v / P.length); };
  const half = (o, side) => { const c = Math.cos(o.a), s = Math.sin(o.a), v = side ? o.r : o.l, P = []; p.US.forEach((u, k) => { const mid = o.bend * o.len * 4 * u * (1 - u); for (const q of [.2, .5, .85]) { const y = mid + (v[k] - mid) * q, x = u * o.len; P.push([o.x + c * x - s * y, o.y + s * x + c * y]); } }); return mean(P); };
  return { at, half, mean }; }

// ---- drawing a picture as sunlit leaves over shaded ground --------------------------------------------------------------
const K = [14, 16, 34], WHITE = [250, 243, 228], lift = (c, k, a) => c.map(v => Math.min(255, v * k + a));
const ground = c => mix(c.map(v => v * (.50 + .34 * lum(...c) / 255)), K, .10), leaf = (c, s) => mix(lift(c, 1.10, 7), s ? WHITE : K, s ? .13 : .03), vine = c => mix(c.map(v => v * .30), K, .35);

// Repaints pixels in a palette by lightness: ink in the shadows, paper in the highlights.
export function recolour(px, pal) { const L = c => lum(...c), stops = [pal.ink, pal.bg, pal.light, ...pal.leaf].map(hex).sort((a, b) => L(a) - L(b)), T = Array.from({ length: 256 }, (_, i) => { const u = i / 255 * (stops.length - 1), k = Math.min(stops.length - 2, u | 0); return mix(stops[k], stops[k + 1], u - k); }), hist = new Float64Array(256), out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) hist[lum(px[i], px[i + 1], px[i + 2]) | 0]++; let q = 0, lo = 0, hi = 255; const n = px.length / 4; for (let i = 0; i < 256; i++) { q += hist[i]; if (q < n * .02) lo = i; if (q < n * .98) hi = i; }
  for (let i = 0; i < px.length; i += 4) { const c = T[clamp((lum(px[i], px[i + 1], px[i + 2]) - lo) / Math.max(1, hi - lo) * 255, 0, 255) | 0]; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = px[i + 3]; } return out; }

export function groundPixels(px) { const out = new Uint8ClampedArray(px.length); for (let i = 0; i < px.length; i += 4) { const c = ground([px[i], px[i + 1], px[i + 2]]); out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = px[i + 3]; } return out; }

// Gives every part of plant p its colours, from pixels cw x ch that cover it.
export function dress(p, px, cw, ch) { const P = painter(px, cw, ch, p); p.edges.forEach(e => { const m = (e.pts.length >> 2) * 2; e.col = css(vine(P.at(e.pts[m], e.pts[m + 1]))); });
  for (const o of [...p.leaves, ...p.buds]) { const a = P.half(o, 0), b = P.half(o, 1), c = mix(a, b, .5); o.cols = [css(leaf(a, 0)), css(leaf(b, 1))]; o.pal = { ink: css(vine(c)), vein: css(mix(leaf(c, 1), WHITE, .28)) }; }
  for (const f of p.flowers) { const c = P.mean([[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].map(([x, y]) => [f.x + x * f.size, f.y + y * f.size])), l = leaf(c, 1), bloom = [mix(l, K, .12), l, mix(l, WHITE, .3)].map(css); f.pal = { bloom, eye: bloom, bg: css(ground(c)), ink: css(vine(c)), pollen: css(mix(c, WHITE, .55)), dark: false }; } return p; }

const tone = (o, side) => o.cols[side];
// The parts that are still growing after the moment T0, as they look at T. done: only those that have finished by T, which can
// go onto a layer and need no second drawing.
export function drawPicture(pen, M, p, T, T0 = -1, done = false) { const go = end => end > T0 && !(done && end > T);
  for (const e of p.edges) if (go(Math.min(e.ta, e.tb) + Math.max(1.6, Math.abs(e.ta - e.tb)))) drawEdge(pen, M, e, T, e.col); for (const o of p.leaves) if (go(o.t + 1.4)) drawLeaf(pen, M, o, p.US, T, p.r, o.pal, tone); for (const o of p.buds) if (go(o.t + 1.4)) drawLeaf(pen, M, o, p.US, T, p.r, o.pal, tone); for (const f of p.flowers) if (go(f.t + 2.4)) drawFlower(pen, M, f, T, p.r, f.pal); }
