// Reads a picture for the plant: where it has detail (smaller leaves there), which way its lines run (leaves lie along them)
// and what colour each leaf, vine and patch of ground takes. Pure functions on pixels, no DOM.
import { shapesIn, borders } from './outlines.js';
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

// Adds the picture's shapes to its maps: the lines between them, in the coordinates of a plant W wide, and leaves that lie along
// the nearest border. Shapes too narrow for a leaf of the size r get smaller ones. Call it with the maps from analyse().
export function outline(M, px, want) { const S = shapesIn(px, M.w, M.h, want), { w, h, label } = S, n = w * h, B = borders(S), edge = new Float32Array(n).fill(1e6);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if ((x + 1 < w && label[i] !== label[i + 1]) || (y + 1 < h && label[i] !== label[i + w]) || (x && label[i] !== label[i - 1]) || (y && label[i] !== label[i - w])) edge[i] = .5; }
  for (const [y0, y1, s] of [[0, h, 1], [h - 1, -1, -1]]) for (let y = y0; y !== y1; y += s) for (let x = s > 0 ? 0 : w - 1; x >= 0 && x < w; x += s) { const i = y * w + x, a = x - s, b = y - s, A = a >= 0 && a < w, B = b >= 0 && b < h; let d = edge[i]; if (A) d = Math.min(d, edge[i - s] + 1); if (B) d = Math.min(d, edge[i - s * w] + 1); if (A && B) d = Math.min(d, edge[i - s * w - s] + 1.4142); if (B && x + s >= 0 && x + s < w) d = Math.min(d, edge[i - s * w + s] + 1.4142); edge[i] = d; }
  const near = blur(edge, w, h, 2.5), cap = Math.max(w, h) / 14, half = new Float32Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, d = edge[i]; if (d >= edge[i - 1] && d >= edge[i + 1] && d >= edge[i - w] && d >= edge[i + w]) { const q = Math.min(d, cap), m = Math.ceil(q); for (let v = Math.max(0, y - m); v <= Math.min(h - 1, y + m); v++) for (let u = Math.max(0, x - m); u <= Math.min(w - 1, x + m); u++) if ((u - x) ** 2 + (v - y) ** 2 <= q * q + 1) { const j = v * w + u; if (half[j] < q) half[j] = q; } } }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = near[i + 1] - near[i - 1], b = near[i + w] - near[i - w], g = Math.hypot(a, b), t = Math.atan2(b, a) + Math.PI / 2, u = .35 * M.sure[i], v = Math.min(1, g) * .8 * Math.exp(-edge[i] / (.05 * Math.max(w, h))), X = u * Math.cos(2 * M.ang[i]) + v * Math.cos(2 * t), Y = u * Math.sin(2 * M.ang[i]) + v * Math.sin(2 * t); M.ang[i] = .5 * Math.atan2(Y, X); M.sure[i] = Math.min(1, Math.hypot(X, Y) * 1.15); }
  return { ...M, label, half, shapes: S.shapes, borders: B.filter(b => !b.rim) }; }

// Leaf sizes for a plant whose map pixels are k wide and whose cells measure r, and the borders as vines.
export const sized = (M, k, r) => M.half ? Float32Array.from(M.scale, (s, i) => Math.max(.3, Math.min(s, (M.half[i] || 9) * k / (.5 * r)))) : M.scale;
export const vines = (M, k) => M.borders.map(b => ({ pts: b.pts.map(([x, y]) => [x * k, y * k]), sides: b.sides, w: .10 + .17 * clamp(b.diff / 40, 0, 1) }));

// The outlines of the picture grow first, then the leaves fill them in. Takes a plant that has been through schedule().
export function framed(p) { if (!p.edges.some(e => e.frame)) return p; const d = p.total - 1.9, late = t => .30 * d + .70 * t; for (const e of p.edges) if (e.frame) { e.ta *= .55; e.tb *= .55; } else { e.ta = late(e.ta); e.tb = late(e.tb); } for (const o of [...p.leaves, ...p.buds, ...p.flowers]) o.t = late(o.t); return p; }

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

// The mean colour of every shape of M, from pixels cw x ch that cover the picture; at(u, v) looks it up for a place from 0 to 1.
export function flats(M, px, cw, ch) { const S = M.shapes.map(() => [0, 0, 0, 0]), at = (u, v) => M.label[clamp(v * M.h | 0, 0, M.h - 1) * M.w + clamp(u * M.w | 0, 0, M.w - 1)]; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = S[at((x + .5) / cw, (y + .5) / ch)], i = 4 * (y * cw + x); s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; s[3]++; } for (const s of S) for (let k = 0; k < 3; k++) s[k] /= s[3] || 1; return (u, v) => S[at(u, v)]; }

export function groundPixels(px, M, cw, ch) { const out = new Uint8ClampedArray(px.length), flat = M?.label && flats(M, px, cw, ch); for (let i = 0; i < px.length; i += 4) { let q = [px[i], px[i + 1], px[i + 2]]; if (flat) { const k = i / 4; q = mix(q, flat((k % cw + .5) / cw, ((k / cw | 0) + .5) / ch), .6); } const c = ground(q); out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = px[i + 3]; } return out; }

// Gives every part of plant p its colours, from pixels cw x ch that cover it.
export function dress(p, px, cw, ch, M) { const P = painter(px, cw, ch, p), flat = M?.label && flats(M, px, cw, ch), whole = (c, x, y) => flat ? mix(c, flat(x / p.w, y / p.h), .28) : c; p.edges.forEach(e => { const m = (e.pts.length >> 2) * 2, c = vine(P.at(e.pts[m], e.pts[m + 1])); e.col = css(e.frame ? mix(c, K, .45) : c); });
  for (const o of [...p.leaves, ...p.buds]) { const X = o.x + Math.cos(o.a) * o.len * .5, Y = o.y + Math.sin(o.a) * o.len * .5, a = whole(P.half(o, 0), X, Y), b = whole(P.half(o, 1), X, Y), c = mix(a, b, .5); o.cols = [css(leaf(a, 0)), css(leaf(b, 1))]; o.pal = { ink: css(vine(c)), vein: css(mix(leaf(c, 1), WHITE, .28)) }; }
  for (const f of p.flowers) { const c = P.mean([[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].map(([x, y]) => [f.x + x * f.size, f.y + y * f.size])), l = leaf(c, 1), bloom = [mix(l, K, .12), l, mix(l, WHITE, .3)].map(css); f.pal = { bloom, eye: bloom, bg: css(ground(c)), ink: css(vine(c)), pollen: css(mix(c, WHITE, .55)), dark: false }; } return p; }

const tone = (o, side) => o.cols[side];
// The parts that are still growing after the moment T0, as they look at T. done: only those that have finished by T, which can
// go onto a layer and need no second drawing.
export function drawPicture(pen, M, p, T, T0 = -1, done = false) { const go = end => end > T0 && !(done && end > T);
  for (const e of p.edges) if (go(Math.min(e.ta, e.tb) + Math.max(1.6, Math.abs(e.ta - e.tb)))) drawEdge(pen, M, e, T, e.col); for (const o of p.leaves) if (go(o.t + 1.4)) drawLeaf(pen, M, o, p.US, T, p.r, o.pal, tone); for (const o of p.buds) if (go(o.t + 1.4)) drawLeaf(pen, M, o, p.US, T, p.r, o.pal, tone); for (const f of p.flowers) if (go(f.t + 2.4)) drawFlower(pen, M, f, T, p.r, f.pal); }
