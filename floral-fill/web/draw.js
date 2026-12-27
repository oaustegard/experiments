// Draws a plant from pattern.js at any moment of its growth. Everything goes through a small "pen" (fill, stroke, disc),
// so the same code paints a canvas and writes an SVG file, and through a "map" (put), so the same plant can lie flat or
// ride on a flying bird.

export const PALETTES = {
  raven:  { name: 'Raven',  bg: '#f4eddf', ink: '#151a30', leaf: ['#1b2140', '#243a6b', '#1f5a72', '#2f3170', '#4a2f6b'], light: '#8fc7cf', vein: '#f4eddf', bloom: ['#c8452f', '#dd6a45', '#ef9a66'], eye: ['#f2c14e', '#f8dc8a', '#fdf0c4'], pollen: '#f2c14e', dark: false },
  night:  { name: 'Night',  bg: '#0d1117', ink: '#d9c28c', leaf: ['#7fc6a4', '#a8dcc0', '#6fb7a6', '#8fd0b5', '#bfe6cf'], light: '#eefaf0', vein: '#0d1117', bloom: ['#ee6f57', '#f58c72', '#fbb6a0'], eye: ['#ffd76a', '#ffe7a3', '#fff6d9'], pollen: '#ffd76a', dark: true },
  autumn: { name: 'Autumn', bg: '#efe3cf', ink: '#3a2118', leaf: ['#7d2a1c', '#b3471f', '#cf7a26', '#a3551f', '#6b3a24'], light: '#f3c46b', vein: '#f7ecd6', bloom: ['#2f4a4c', '#4b6f6c', '#8fab9c'], eye: ['#f0b83a', '#f6d27b', '#fbeac0'], pollen: '#f0b83a', dark: false },
  tile:   { name: 'Tile',   bg: '#f3f5f7', ink: '#123a7a', leaf: ['#1c57ad', '#2f74c9', '#174a98', '#3f86d6', '#1f5fb8'], light: '#a9cdf0', vein: '#f3f5f7', bloom: ['#123a7a', '#5f97d8', '#bcd8f3'], eye: ['#c98a2b', '#e3b764', '#f5e0b4'], pollen: '#ffffff', dark: false },
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ease = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3, back = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// Leaf colours as a table: hue position along the palette (256 steps) by light (48 steps). Fine enough that a slow change has no steps.
export function table(p) { const stops = p.leaf.map(hex), L = hex(p.light), I = p.dark ? hex(p.bg) : hex(p.ink), T = new Array(256 * 48);
  for (let h = 0; h < 256; h++) { const u = h / 255 * (stops.length - 1), k = Math.min(stops.length - 2, u | 0), c = mix(stops[k], stops[k + 1], u - k); for (let l = 0; l < 48; l++) { const v = l / 47 * 2 - 1; T[h * 48 + l] = css(v < 0 ? mix(c, I, -v * .55) : mix(c, L, v * .62)); } }
  return (h, l) => T[(clamp(h, 0, 1) * 255 | 0) * 48 + (clamp(l * .5 + .5, 0, 1) * 47 | 0)]; }

// ---- when does each part grow? The plant spreads from (x, y) along its own vines. ------------------------------------
export function schedule(p, x, y, seconds = 6.5) {
  const n = p.nodes.x.length, t = new Float32Array(n).fill(Infinity), nb = Array.from({ length: n }, () => []);
  p.edges.forEach(e => { let l = 0; for (let k = 2; k < e.pts.length; k += 2) l += Math.hypot(e.pts[k] - e.pts[k - 2], e.pts[k + 1] - e.pts[k - 1]); e.len = l; nb[e.a].push([e.b, l]); nb[e.b].push([e.a, l]); });
  const near = p.edges.length ? [...new Set(p.edges.flatMap(e => e.bloom ? [e.a] : [e.a, e.b]))].sort((a, b) => d(a) - d(b)) : [], d0 = near.length ? d(near[0]) : 0; function d(a) { return Math.hypot(p.nodes.x[a] - x, p.nodes.y[a] - y); }
  for (const s of near) { if (t[s] < Infinity) continue; t[s] = (d(s) - d0) * .9; const q = [s]; for (let k = 0; k < q.length; k++) for (const [b, l] of nb[q[k]]) if (t[b] === Infinity) { t[b] = t[q[k]] + l; q.push(b); } }
  let far = 1; for (const v of t) if (v < Infinity && v > far) far = v; const span = Math.max(1.6, seconds), S = v => span * (v / far) ** .82;
  for (const e of p.edges) { e.ta = S(t[e.a]); e.tb = S(t[e.b]); }
  const when = o => { if (o.edge < 0) return S(Math.min(far, Math.hypot(o.x - x, o.y - y))); const e = p.edges[o.edge]; return e.ta + (e.tb - e.ta) * (o.f ?? 1); };
  for (const o of p.leaves) o.t = when(o) + .12 + o.k * .3 + (o.small ? .5 : 0); for (const o of p.buds) o.t = when(o) + .25 + o.k * .3; for (const o of p.flowers) o.t = when(o) + .1 + o.k * .4;
  p.reach = Math.max(...[0, p.w].flatMap(a => [0, p.h].map(b => Math.hypot(a - x, b - y)))); p.from = [x, y]; p.total = span + 1.9; for (const g of inkParts(p)) { let best = Infinity; for (const o of p.leaves) for (const q of g.near) { const d = (o.x - q[0]) ** 2 + (o.y - q[1]) ** 2; if (d < best) { best = d; g.at = q; g.t = o.t; } } if (best === Infinity) { g.at = g.near[0]; g.t = 0; } { const q = g.near.reduce((a, b) => Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a); if (Math.hypot(q[0] - x, q[1] - y) < 2.5 * p.r) { g.at = q; g.t = 0; } } g.far = Math.max(...g.rings[0].map(q => Math.hypot(q[0] - g.at[0], q[1] - g.at[1]))) + 2; } return p; }

// The solid thin parts (legs, hairlines), each outline with its holes. Each starts where the plant first comes near it.
function inkParts(p) { if (p.parts) return p.parts; const A = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s; }, all = (p.ink || []).map(r => ({ r, a: A(r) })).sort((x, y) => Math.abs(y.a) - Math.abs(x.a)), sign = Math.sign(all[0]?.a || 1), out = all.filter(q => Math.sign(q.a) === sign).map(q => ({ rings: [q.r] }));
  const inside = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  for (const q of all) if (Math.sign(q.a) !== sign) (out.findLast(g => inside(...q.r[0], g.rings[0])) || out[0]).rings.push(q.r); for (const g of out) { const r = g.rings[0], n = Math.max(1, Math.floor(r.length / 24)); g.near = r.filter((_, i) => i % n === 0); } return p.parts = out; }

// ---- petals: outlines in the flower's own frame, inside the room its cell leaves ---------------------------------------
export const reachAt = (f, a) => { const n = f.reach.length, u = ((a / (2 * Math.PI)) % 1 + 1) % 1 * n, k = u | 0; return f.reach[k % n] * (1 - u + k) + f.reach[(k + 1) % n] * (u - k); };      // room of the flower's cell in the direction a
export function petals(f) { const at = a => reachAt(f, a), out = [];
  let s = f.k * 1e6 | 0; const R = () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return (s >>> 0) / 4294967296; };
  const layers = f.tag ? [[10, .97, 0], [8, .68, 1]] : [[8, .97, 0], [7, .69, 1], [6, .45, 2]];
  layers.forEach(([m, sc, c], L) => { const order = Array.from({ length: m }, (_, i) => i).sort(() => R() - .5);
    for (const i of order) { const a = f.spin + L * .42 + i * 2 * Math.PI / m, w = Math.PI / m * 1.22; let len = 0; if (!L) { len = Math.min(at(a), (at(a - w * .5) + at(a + w * .5)) / 2 * 1.12); } else len = f.size; len *= sc; const wid = Math.min(len * .42, f.size * sc * Math.sin(w) * .82), notch = .93 + .05 * R();
      out.push({ a, L, c, tint: R(), pts: [[0, 0], [.30 * len, .34 * wid], [.62 * len, .95 * wid], [.88 * len, .82 * wid], [len, .30 * wid], [len * notch, 0], [len, -.30 * wid], [.88 * len, -.82 * wid], [.62 * len, -.95 * wid], [.30 * len, -.34 * wid]] }); } });
  // keep every petal of the outer ring inside the cell
  for (const q of out) if (!q.L) { let k = 1; for (const [x, y] of q.pts) { const r = Math.hypot(x, y); if (r > 1e-6) k = Math.min(k, at(q.a + Math.atan2(y, x)) * .985 / r); } if (k < 1) for (const v of q.pts) { v[0] *= k; v[1] *= k; } }
  return out; }

// ---- pens ------------------------------------------------------------------------------------------------------
export const canvasPen = c => ({ c, begin() { c.beginPath(); }, move(x, y) { c.moveTo(x, y); }, line(x, y) { c.lineTo(x, y); }, quad(a, b, x, y) { c.quadraticCurveTo(a, b, x, y); }, close() { c.closePath(); }, fill(s, rule) { c.fillStyle = s; c.fill(rule || 'nonzero'); }, stroke(s, w) { c.strokeStyle = s; c.lineWidth = w; c.stroke(); }, disc(x, y, r) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * Math.PI); } });
export function svgPen() { let d = ''; const f = v => +v.toFixed(2), out = []; return { out, begin() { d = ''; }, move(x, y) { d += `M${f(x)} ${f(y)}`; }, line(x, y) { d += `L${f(x)} ${f(y)}`; }, quad(a, b, x, y) { d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`; }, close() { d += 'Z'; }, fill(s, rule) { out.push(`<path fill="${s}"${rule ? ' fill-rule="evenodd"' : ''} d="${d}"/>`); }, stroke(s, w) { out.push(`<path fill="none" stroke="${s}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`); }, disc(x, y, r) { d += `M${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 1 1 ${f(x - r)} ${f(y)}A${f(r)} ${f(r)} 0 1 1 ${f(x + r)} ${f(y)}Z`; } }; }

// ---- parts --------------------------------------------------------------------------------------------------------
// M.put(x, y) maps a point of the shape to the screen and leaves it in M.X, M.Y.
const PX = new Float64Array(32), PY = new Float64Array(32);
function through(pen, n) {                                      // smooth line through PX,PY[0..n], sharp at both ends
  for (let i = 1; i < n - 1; i++) pen.quad(PX[i], PY[i], (PX[i] + PX[i + 1]) / 2, (PY[i] + PY[i + 1]) / 2); pen.quad(PX[n - 1], PY[n - 1], PX[n], PY[n]); }
export function halfLeaf(pen, M, o, US, side, gl, gw, da, shrink = 1) {
  const c = Math.cos(o.a + da), s = Math.sin(o.a + da), L = o.len * gl, v = side ? o.r : o.l, n = US.length, B = o.bend * o.len * gw, at = (u, w, k) => { const x = u * L, m = B * 4 * u * (1 - u), y = m + (w - o.bend * o.len * 4 * u * (1 - u)) * gw * shrink; M.put(o.x + c * x - s * y, o.y + s * x + c * y); PX[k] = M.X; PY[k] = M.Y; };
  at(0, 0, 0); for (let k = 0; k < n; k++) at(US[k], v[k], k + 1); M.put(o.x + c * L, o.y + s * L); PX[n + 1] = M.X; PY[n + 1] = M.Y;
  pen.begin(); pen.move(PX[0], PY[0]); through(pen, n + 1); M.put(o.x + c * L / 2 - s * 2 * B, o.y + s * L / 2 + c * 2 * B); pen.quad(M.X, M.Y, PX[0], PY[0]); pen.close(); }
export function vein(pen, M, o, gl, gw, da) { const c = Math.cos(o.a + da), s = Math.sin(o.a + da), L = o.len * gl, B = o.bend * o.len * gw, at = u => { const x = u * L, y = B * 4 * u * (1 - u); M.put(o.x + c * x - s * y, o.y + s * x + c * y); return [M.X, M.Y]; };
  const a = at(.05), m = at(.45), b = at(.84); pen.begin(); pen.move(a[0], a[1]); pen.quad(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, b[0], b[1]); }

export function flatMap(scale, ox, oy) { return { scale, X: 0, Y: 0, put(x, y) { this.X = x * scale + ox; this.Y = y * scale + oy; } }; }

export function drawEdge(pen, M, e, T, ink, k = M.scale) {
  const fwd = e.ta <= e.tb, t0 = fwd ? e.ta : e.tb, t1 = fwd ? e.tb : e.ta; if (T <= t0) return; const g = T >= t1 ? 1 : (T - t0) / (t1 - t0), n = e.pts.length / 2 - 1, m = g * n, age = clamp((T - t0) / 1.6, 0, 1), P = i => 2 * (fwd ? i : n - i);
  pen.begin(); M.put(e.pts[P(0)], e.pts[P(0) + 1]); pen.move(M.X, M.Y); for (let i = 1; i <= m; i++) { M.put(e.pts[P(i)], e.pts[P(i) + 1]); pen.line(M.X, M.Y); }
  if (g < 1) { const i = m | 0, u = m - i, a = P(i), b = P(i + 1); M.put(e.pts[a] + (e.pts[b] - e.pts[a]) * u, e.pts[a + 1] + (e.pts[b + 1] - e.pts[a + 1]) * u); pen.line(M.X, M.Y); }
  pen.stroke(ink, (e.wa + e.wb) / 2 * k * (.45 + .55 * age)); }

export function drawLeaf(pen, M, o, US, T, r, pal, tone, k = M.scale) {
  const g = (T - o.t) / 1.15; if (g <= 0) return; const gl = back(g), gw = back(g * .9 - .05) || .02, da = (o.sway || 0) + (1 - ease(g)) * (o.k > .5 ? .7 : -.7) * .6;
  if (!o.loose) { M.put(o.sx, o.sy); const x = M.X, y = M.Y, c = Math.cos(o.a + da), s = Math.sin(o.a + da); M.put(o.x + c * o.len * gl * .08, o.y + s * o.len * gl * .08); pen.begin(); pen.move(x, y); pen.line(M.X, M.Y); pen.stroke(pal.ink, r * .05 * k); }
  halfLeaf(pen, M, o, US, 0, gl, gw, da); pen.fill(tone(o, 0)); halfLeaf(pen, M, o, US, 1, gl, gw, da); pen.fill(tone(o, 1));
  if (g > .5) { vein(pen, M, o, gl, gw, da); pen.stroke(pal.vein, r * .032 * k * Math.min(1, g)); } }

export function drawBud(pen, M, o, US, T, r, pal, k = M.scale) {
  const g = (T - o.t) / 1.1; if (g <= 0) return; const gl = back(g), da = o.sway || 0;
  M.put(o.sx, o.sy); const x = M.X, y = M.Y; M.put(o.x, o.y); pen.begin(); pen.move(x, y); pen.line(M.X, M.Y); pen.stroke(pal.ink, r * .075 * k);
  halfLeaf(pen, M, o, US, 0, gl, gl, da); pen.fill(pal.bloom[0]); halfLeaf(pen, M, o, US, 1, gl, gl, da); pen.fill(pal.bloom[1]);
  const cup = { ...o, len: o.len * .46, bend: 0, l: o.l.map(v => v * .98), r: o.r.map(v => v * .98) }; for (const s of [0, 1]) { halfLeaf(pen, M, cup, US, s, gl, gl, da); pen.fill(pal.ink); } }

// One petal: pts in its own frame, turned by a around (x, y), stretched by sx and sy. m: the point along it that lies on (x, y).
export function petalPath(pen, M, x, y, a, pts, sx = 1, sy = 1, m = 0) { const c = Math.cos(a), s = Math.sin(a), n = pts.length, P = i => { const v = pts[i % n], u = (v[0] - m) * sx, w = v[1] * sy; M.put(x + c * u - s * w, y + s * u + c * w); return [M.X, M.Y]; };
  pen.begin(); let p = P(0); pen.move(p[0], p[1]); p = P(1); for (let i = 1; i < n - 1; i++) { const z = P(i + 1); if (i === 5) { pen.line(p[0], p[1]); p = z; continue; } if (i === 4) { pen.quad(p[0], p[1], z[0], z[1]); p = z; continue; } pen.quad(p[0], p[1], (p[0] + z[0]) / 2, (p[1] + z[1]) / 2); p = z; } const z = P(0); pen.quad(p[0], p[1], z[0], z[1]); pen.close(); }
// The heart of a flower, R wide, with its ring of pollen.
export function drawHeart(pen, M, f, R, eye, pal, k = M.scale) { const ring = (rad, m, dot, col) => { pen.begin(); for (let i = 0; i < m; i++) { const a = i * 2 * Math.PI / m; M.put(f.x + Math.cos(a) * rad, f.y + Math.sin(a) * rad); pen.disc(M.X, M.Y, dot * k); } pen.fill(col); };
  pen.begin(); for (let i = 0; i <= 12; i++) { const a = i * Math.PI / 6; M.put(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R); i ? pen.line(M.X, M.Y) : pen.move(M.X, M.Y); } pen.fill(eye && pal.dark ? pal.bg : pal.ink); ring(R * .68, 9, R * .15, pal.pollen); if (eye) { M.put(f.x - R * .22, f.y - R * .25); pen.begin(); pen.disc(M.X, M.Y, R * .2 * k); pen.fill('#ffffff'); } }

export function drawFlower(pen, M, f, T, r, pal, k = M.scale) {
  const g = T - f.t; if (g <= 0) return; f.petals ||= petals(f); const cols = f.tag ? pal.eye : pal.bloom, eye = !!f.tag;
  for (const q of f.petals) { const h = back((g - q.L * .22 - q.tint * .15) / 1.15); if (h <= 0) continue; petalPath(pen, M, f.x, f.y, q.a + (1 - h) * .9 + (f.sway || 0) + (f.rock || 0), q.pts, h, h);
    pen.fill(cols[q.c]); pen.stroke(q.L ? cols[Math.max(0, q.c - 1)] : pal.bg, r * (q.L ? .018 : .03) * k); }
  const h = back((g - .5) / .9); if (h > 0) drawHeart(pen, M, f, f.size * (eye ? .42 : .17) * h, eye, pal, k); }

// The whole plant, lying flat. bare: without its flowers, but for the eye.
export function drawFlat(pen, M, p, T, pal, look, bare = false) {
  for (const g of p.parts || []) { const age = (T - g.t) / 1.5, c = pen.c, part = c && age < 1; if (age <= 0) continue; if (part) { c.save(); c.beginPath(); M.put(...g.at); c.arc(M.X, M.Y, ease(age) * g.far * M.scale, 0, 7); c.clip(); }
    pen.begin(); for (const ring of g.rings) { ring.forEach(([x, y], i) => { M.put(x, y); i ? pen.line(M.X, M.Y) : pen.move(M.X, M.Y); }); pen.close(); } pen.fill(pal.ink, 'evenodd'); if (part) c.restore(); }
  const [bx, by, bw, bh] = p.box, tone = (o, side) => look(((o.x - bx) / bw * .55 + (o.y - by) / bh * .45) + .10 * Math.sin(o.x / (p.r * 6) + o.y / (p.r * 8)) + (o.k - .5) * .12, side ? .42 + o.k * .1 : -.06 + o.k * .1);
  for (const e of p.edges) drawEdge(pen, M, e, T, pal.ink); for (const o of p.leaves) drawLeaf(pen, M, o, p.US, T, p.r, pal, tone); for (const o of p.buds) drawBud(pen, M, o, p.US, T, p.r, pal); for (const f of p.flowers) if (!bare || f.tag) drawFlower(pen, M, f, T, p.r, pal); }
export { smooth, mix, hex, css };
