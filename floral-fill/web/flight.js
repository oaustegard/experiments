// The flying raven. Its body and wings are two flat sheets, filled by pattern.js like any other shape and then bent into
// place: sheet 0 is the back, head and wings, sheet 1 the belly. Bending moves the leaves without making them overlap.
// Body and wing proportions come from ../../raven-first-flight/web/bird.js; the wingbeat is one that a simulated raven
// there worked out for itself (run/wingbeat.mjs). Axes: X ahead, Y up, Z to the bird's right; the unit is one wing span.
import { drawEdge, drawLeaf, drawBud, petalPath, halfLeaf, vein, schedule, clamp, back, ease, smooth, mix, hex, css } from './draw.js'; import { drawLiving, hang, dry } from './season.js';

const RINGS = [[.258, -.0105, .0006, .0008], [.253, -.006, .003, .0046], [.241, -.0008, .0052, .0094], [.225, .003, .007, .0128], [.21, .0056, .0096, .015], [.201, .008, .016, .0192], [.187, .0112, .0222, .0242], [.169, .0112, .025, .0272], [.15, .0062, .0262, .0304], [.128, 0, .0306, .036], [.102, -.004, .0392, .0424], [.07, -.006, .0474, .0486], [.034, -.0075, .0508, .051], [-.006, -.007, .0492, .0484], [-.046, -.005, .044, .0416], [-.084, -.002, .037, .0326], [-.118, .001, .0296, .0232], [-.15, .003, .022, .014], [-.184, .003, .013, .005]];
const D = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, step = (a, b, x) => smooth((x - a) / (b - a));
// ---- the body by station along X, tabulated ---------------------------------------------------------------------------
const NX = 512, A0 = -.40, A1 = .30, col = () => new Float32Array(NX + 1), YC = col(), HW = col(), HH = col(), AM = col(), LD = col(), LV = col(), SHIFT = col(), WIN = col(), AV = col();   // AM, AV: how far round the body (from the top) the back ends and the belly begins
for (let i = 0; i <= NX; i++) { const x = lerp(A0, A1, i / NX); let k = 0; while (k < RINGS.length - 2 && x < RINGS[k + 1][0]) k++; const p = RINGS[k], q = RINGS[k + 1], t = clamp((p[0] - x) / (p[0] - q[0]), 0, 1), g = j => lerp(p[j], q[j], smooth(t) * .5 + t * .5);
  YC[i] = g(1); HW[i] = g(2); HH[i] = g(3); AM[i] = lerp(92, 140, step(.085, .15, x)) * D; const rms = Math.sqrt((HW[i] ** 2 + HH[i] ** 2) / 2); LD[i] = AM[i] * rms; SHIFT[i] = Math.max(0, LD[i] - .9 * HW[i]) * step(.13, .06, x); WIN[i] = step(-.175, -.125, x) * step(.105, .06, x); AV[i] = lerp(AM[i], 60 * D, WIN[i]); LV[i] = (Math.PI - AV[i]) * rms; }                   // under a wing the belly reaches up to the shoulder
const tab = (T, x) => { const u = clamp((x - A0) / (A1 - A0), 0, 1) * NX, i = Math.min(NX - 1, u | 0); return T[i] + (T[i + 1] - T[i]) * (u - i); };

// ---- wing plan, spread -------------------------------------------------------------------------------------------------
const SH = [.030, .052], HUM = .088, FORE = .124, HAND = .066, H0 = -22 * D, F0 = 24 * D, W0 = -8 * D;
const joints = f => { const h = H0 - f * 48 * D, g = F0 + f * 46 * D, w = W0 - f * 62 * D, el = [SH[0] + HUM * Math.cos(h), SH[1] + HUM * Math.sin(h)], wr = [el[0] + FORE * Math.cos(g), el[1] + FORE * Math.sin(g)]; return { h, g, w, el, wr, ti: [wr[0] + HAND * Math.cos(w), wr[1] + HAND * Math.sin(w)] }; };
const J0 = joints(0), PRIM = [[-1, .150, 0], [5, .202, .04], [12, .230, .10], [19, .236, .18], [27, .226, .28], [37, .204, .40], [48, .184, .53], [58, .170, .67], [68, .160, .82], [77, .154, .96]];
const quill = k => { const [aft, len, at] = PRIM[k], d = J0.w - aft * D; return { x: lerp(J0.ti[0], J0.wr[0], at), y: lerp(J0.ti[1], J0.wr[1], at), d, len }; };
const FINGERS = 7;

// The sheets in pixels: px per span, and the outline of what is to be filled.
export const PPS = 900, SHEETS = [{ w: Math.ceil(1.12 * PPS), h: Math.ceil(.50 * PPS), ox: .56, oy: .275 }, { w: Math.ceil(.24 * PPS), h: Math.ceil(.50 * PPS), ox: .12, oy: .275 }];
const toPx = (S, s, a) => [(s + S.ox) * PPS, (S.oy - a) * PPS];
export function outlines(ctx, sheet) { const S = SHEETS[sheet], poly = p => { ctx.beginPath(); p.forEach(([s, a], i) => { const [x, y] = toPx(S, s, a); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill(); };
  const L = sheet ? LV : LD, lo = -.165, right = []; for (let x = .258; x >= lo; x -= .004) right.push([tab(L, x), x]); poly([...right, ...right.map(([s, a]) => [-s, a]).reverse()]); if (sheet) return;
  for (const side of [1, -1]) { const W = p => p.map(([s, a]) => [side * (s + tab(SHIFT, a)), a]), dense = p => p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return Array.from({ length: 8 }, (_, k) => [lerp(a[0], b[0], k / 8), lerp(a[1], b[1], k / 8)]); });
    // front edge along the bones, back edge along the ends of the flight feathers, scalloped
    const front = [[.0, .068], [SH[0], .074], [lerp(SH[0], J0.el[0], .55), .060], [J0.el[0] + .012, .052], [lerp(J0.el[0], J0.wr[0], .55), .066], [J0.wr[0], .086], [lerp(J0.wr[0], J0.ti[0], .5), .083], [J0.ti[0] + .012, .070]];
    const q = PRIM.map((_, k) => quill(k)), hand = q.slice(0, FINGERS).map((f, k) => { const u = [.42, .40, .42, .44, .47, .53, .66][k]; return [f.x + Math.cos(f.d) * f.len * u, f.y + Math.sin(f.d) * f.len * u]; });
    const backs = []; for (let k = FINGERS; k < PRIM.length; k++) backs.push([q[k].x + Math.cos(q[k].d) * q[k].len, q[k].y + Math.sin(q[k].d) * q[k].len]); for (let i = 0; i <= 10; i++) { const t = i / 10; backs.push([lerp(J0.wr[0] - .004, .0, t), lerp(-.106, -.128, t) + .010 * Math.sin(Math.PI * t)]); }
    poly(W(dense([...front, ...hand, ...backs]))); } }
// Long leaves for the feathers at the wing tips and in the tail, in sheet coordinates (sheet 2 is the tail).
export function longLeaves() { const out = [], US = [.1, .22, .36, .52, .68, .84], blade = [.50, .78, .96, 1, .86, .54], make = (sheet, s, a, d, len, hw, k, o) => { const S = SHEETS[sheet === 2 ? 0 : sheet], [x, y] = toPx(S, s, a); out.push({ sheet, x, y, a: -d, len: len * PPS, bend: o.bend, l: blade.map(v => v * hw * PPS), r: blade.map(v => -v * hw * PPS), sx: x, sy: y, k, edge: -1, f: 0, long: true, ...o }); };
  for (const side of [1, -1]) for (let k = 0; k < FINGERS; k++) { const f = quill(k), u = [.36, .34, .36, .38, .42, .47, .60][k], s = f.x + Math.cos(f.d) * f.len * u, a = f.y + Math.sin(f.d) * f.len * u; make(0, side * (s + tab(SHIFT, a)), a, side > 0 ? f.d : Math.PI - f.d, f.len * (1 - u) * 1.02, k < 5 ? .0112 : .0125, .3 + .05 * k, { bend: side * .035, order: k * .0004, tone: .80 - k * .03 }); }
  const NT = 9; for (let i = 0; i < NT; i++) { const e = i / (NT - 1) * 2 - 1, d = -Math.PI / 2 + e * .47, len = .205 - .052 * Math.abs(e) ** 1.4; make(2, e * .012, -.120, d, len, .0148, .5 + .04 * i, { bend: 0, order: Math.abs(e) * .003 + .001 * (i & 1), tone: .30 + .42 * Math.abs(e) + (i & 1 ? .07 : 0), pale: i & 1 ? .16 : 0 }); }
  return { list: out, US }; }
export const EYES = [-1, 1].map(side => { const x = .184, a = 84 * D, s = side * a / tab(AM, x) * tab(LD, x), [px, py] = toPx(SHEETS[0], s, x); return { x: px, y: py, tag: 'eye' }; });
export const HEAD = (() => { const [x, y] = toPx(SHEETS[0], 0, .19); return [{ x, y, r: .13 * PPS, k: .62 }]; })();
export const HEART = [toPx(SHEETS[0], 0, -.01), toPx(SHEETS[1], 0, .03)];

// ---- the wingbeat ----------------------------------------------------------------------------------------------------
// The recorded beat is a table of 48 samples. Played slowly, its corners would show as small jerks, so each curve is
// replaced by its first few harmonics, which have no corners at any speed.
export function harmonics(v, n) { const N = v.length, c = []; for (let k = 0; k <= n; k++) { let a = 0, b = 0; v.forEach((x, i) => { a += x * Math.cos(2 * Math.PI * k * i / N); b += x * Math.sin(2 * Math.PI * k * i / N); }); c.push([a * (k ? 2 : 1) / N, k ? b * 2 / N : 0]); } return p => { let s = 0; for (let k = 0; k <= n; k++) s += c[k][0] * Math.cos(2 * Math.PI * k * p) + c[k][1] * Math.sin(2 * Math.PI * k * p); return s; }; }
export function wingbeat(rec) { const phi = harmonics(rec.phi, 4), dphi = harmonics(rec.dphi, 4), fold = harmonics(rec.fold, 5), tw = harmonics(rec.twist, 4), del = harmonics(rec.del, 3), th = harmonics(rec.th, 3), z = harmonics(rec.z, 3); return p => ({ phi: phi(p) + .10, dphi: dphi(p), fold: Math.max(0, fold(p)), twist: tw(p), del: del(p), th: th(p), z: z(p), inc: rec.inc }); }

// ---- from a sheet to space to the screen --------------------------------------------------------------------------------
const NB = 40, bz = new Float64Array(NB + 1), by = new Float64Array(NB + 1), bp = new Float64Array(NB + 1);
export class Bird {
  constructor() { this.sheet = 0; this.X = this.Y = this.Z = 0; this.x = this.y = this.z = 0; this.scale = 1; this.yaw = 2.4; this.pitch = .3; this.roll = 0; this.dist = 3.1; }
  // q: a wingbeat pose; view: canvas size; sway: slow drift of the whole bird
  pose(q, w, h, size, lift = .5) { this.q = q; this.w = w; this.h = h; this.f = size * this.dist; this.cx = w / 2; this.cy = h * lift; this.scale = size / PPS;
    const flex = clamp(q.fold * .95, 0, .8); this.J = joints(flex); this.flex = flex; const bend = clamp(-q.dphi * .020, -.34, .36);
    by[0] = .018; bz[0] = 0; for (let i = 0; i <= NB; i++) { const s = i / NB; bp[i] = q.phi + bend * s * s; if (i) { const m = (bp[i] + bp[i - 1]) / 2; by[i] = by[i - 1] + Math.sin(m) * .56 / NB; bz[i] = bz[i - 1] + Math.cos(m) * .56 / NB; } }
    const c = Math.cos, s = Math.sin, Y = this.yaw, P = this.pitch; // camera basis
    this.R = [c(Y), 0, -s(Y)]; this.F = [s(Y) * c(P), s(P), c(Y) * c(P)]; this.U = [-s(Y) * s(P), c(P), -c(Y) * s(P)]; this.ct = c(q.th); this.st = s(q.th); this.cr = c(this.roll); this.sr = s(this.roll); }
  wing(sw, a) { const { J, q } = this, wr = J0.wr[0], el = J0.el[0]; let s = sw, b = a;                          // folding, in the plane of the wing
    if (this.flex > .001) { const t = sw < SH[0] ? 0 : sw < el ? (sw - SH[0]) / (el - SH[0]) : 1, u = sw < el ? 0 : clamp((sw - el) / (wr - el), 0, 1), ax = sw < el ? lerp(SH[0], J.el[0], t) : lerp(J.el[0], J.wr[0], u), ay = sw < el ? lerp(SH[1], J.el[1], t) : lerp(J.el[1], J.wr[1], u), rx = sw < el ? lerp(SH[0], el, t) : lerp(el, wr, u), ry = sw < el ? lerp(SH[1], J0.el[1], t) : lerp(J0.el[1], J0.wr[1], u);
      const s1 = ax + (sw < SH[0] ? sw - SH[0] : 0), b1 = a + ay - ry, g = J.w - W0, dx = sw - wr, dy = a - J0.wr[1], s2 = J.wr[0] + dx * Math.cos(g) - dy * Math.sin(g), b2 = J.wr[1] + dx * Math.sin(g) + dy * Math.cos(g), k = step(wr - .055, wr + .05, sw + .25 * dy); s = lerp(s1, s2, k); b = lerp(b1, b2, k); }
    const g = clamp(s / .56, 0, 1) * NB, i = Math.min(NB - 1, g | 0), t = g - i, p = lerp(bp[i], bp[i + 1], t), tw = q.inc + q.twist * clamp(s * 2, 0, 1), camber = .020 * (1 - ((b + .02) / .10) ** 2) * (1 - .6 * clamp(s * 2, 0, 1)), aa = b - .035, hgt = Math.max(-.03, camber), ct = Math.cos(tw), st = Math.sin(tw), hh = aa * st + hgt * ct;
    this.x = .035 + aa * ct - hgt * st; this.y = lerp(by[i], by[i + 1], t) + hh * Math.cos(p); this.z = lerp(bz[i], bz[i + 1], t) - hh * Math.sin(p); }
  // sheet pixel -> space, in the bird's own axes
  at(px, py) { const S = SHEETS[this.sheet === 1 ? 1 : 0], s = px / PPS - S.ox, a = S.oy - py / PPS, as = Math.abs(s), side = s < 0 ? -1 : 1, q = this.q;
    if (this.sheet === 2) { const v = -.126 - a, d = -q.del * .8; this.x = -.126 - v * Math.cos(d); this.y = .004 + v * Math.sin(-d) - .10 * v * v; this.z = s * (1 + .5 * (q.spread ?? .3)); return; }
    const w = tab(HW, a), h = tab(HH, a), yc = tab(YC, a);
    if (this.sheet === 1) { this.on = 0; const L = tab(LV, a), al = Math.PI - clamp(as / (L || 1), 0, 1.05) * (Math.PI - tab(AV, a)); this.x = a; this.y = yc + h * Math.cos(al); this.z = side * w * Math.sin(al); return; }
    const L = tab(LD, a), al = as / (L || 1) * tab(AM, a), on = this.on = step(.42 * L, 1.15 * L, as) * Math.max(tab(WIN, a), step(1.08 * L, 1.7 * L, as)); let x = a, y = yc + h * Math.cos(Math.min(al, 2.6)), z = w * Math.sin(Math.min(al, 2.6));
    if (on > 0) { this.wing(Math.max(0, as - tab(SHIFT, a)), a); x = lerp(x, this.x, on); y = lerp(y, this.y, on); z = lerp(z, this.z, on); } this.x = x; this.y = y; this.z = side * z; }
  // space -> screen
  show(x, y, z) { const { ct, st, cr, sr, R, U, F } = this, y1 = y * cr - z * sr, z1 = y * sr + z * cr, X = x * ct - y1 * st, Y = x * st + y1 * ct + this.q.z, Z = z1; this.wx = X; this.wy = Y; this.wz = Z;
    const d = this.dist - (X * F[0] + Y * F[1] + Z * F[2]), k = this.f / d; this.Z = d; this.X = this.cx + (X * R[0] + Y * R[1] + Z * R[2]) * k; this.Y = this.cy - (X * U[0] + Y * U[1] + Z * U[2]) * k; }
  put(px, py) { this.at(px, py); this.show(this.x, this.y, this.z); }
  // depth, facing and light of a small patch around (px, py)
  patch(px, py, e = 5) { this.put(px - e, py); const ax = this.wx, ay = this.wy, az = this.wz, d1 = this.Z; this.put(px + e, py); const bx = this.wx - ax, by = this.wy - ay, bz = this.wz - az, d2 = this.Z; this.put(px, py - e); this.wingish = this.on; const cx = this.wx - ax - bx / 2, cy = this.wy - ay - by / 2, cz = this.wz - az - bz / 2;
    let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; const l = Math.hypot(nx, ny, nz) || 1, s = this.sheet === 1 ? -1 : 1; this.nx = s * nx / l; this.ny = s * ny / l; this.nz = s * nz / l; this.depth = (d1 + d2) / 2; this.face = this.nx * this.F[0] + this.ny * this.F[1] + this.nz * this.F[2]; }
}

// ---- one frame ---------------------------------------------------------------------------------------------------------
const SUN = (() => { const v = [.35, .86, .36], l = Math.hypot(...v); return v.map(x => x / l); })();
export class Flock {                                             // the plant on the bird, and the leaves it has shed
  constructor(plants, pal) { this.plants = plants; this.bird = new Bird(); this.long = longLeaves(); this.fallen = []; this.items = []; this.retime(); this.phase = .15; this.clock = 0; }
  retime(from) { const [a, b] = this.plants; schedule(a, ...(from || HEART[0]), 6.0); schedule(b, ...HEART[1], 3.6); for (const o of [...b.edges]) { o.ta += .9; o.tb += .9; } for (const o of [...b.leaves, ...b.buds, ...b.flowers]) o.t += .9;
    for (const o of this.long.list) { let best = 1e9, t = 0; const y = o.sheet === 2 ? o.y - 12 : o.y; for (const e of a.edges) { const d = Math.hypot(a.nodes.x[e.b] - o.x, a.nodes.y[e.b] - y); if (d < best) { best = d; t = Math.max(e.ta, e.tb); } } o.t = t + .25 + .1 * (o.k % .3); }
    this.total = Math.max(a.total, b.total + .9, ...this.long.list.map(o => o.t + 1.2)); this.build(); }
  build() { const I = this.items = [], push = (kind, sheet, o, x, y, p, bias) => I.push({ kind, sheet, o, x, y, p, bias, key: 0 }); this.plants.forEach((p, s) => { for (const e of p.edges) { const m = e.bloom ? 2 * (p.nodes.x[e.b] === e.pts.at(-2) ? e.pts.length / 2 - 1 : 0) : 2 * (e.pts.length >> 2); push(0, s, e, e.pts[m], e.pts[m + 1], p, .004); }
      for (const o of p.leaves) push(1, s, o, o.x + Math.cos(o.a) * o.len * .5, o.y + Math.sin(o.a) * o.len * .5, p, 0); for (const o of p.buds) push(2, s, o, o.x, o.y, p, -.001); for (const o of p.flowers) push(3, s, o, o.x, o.y, p, -.003); for (const ring of p.ink) { let x = 0, y = 0; for (const q of ring) { x += q[0] / ring.length; y += q[1] / ring.length; } let t = 0, best = 1e9; for (const o of p.leaves) { const d = Math.hypot(o.x - x, o.y - y); if (d < best) { best = d; t = o.t; } } push(4, s, { ring, t }, x, y, p, .002); } });
    for (const o of this.long.list) push(1, o.sheet, o, o.x + Math.cos(o.a) * o.len * .5, o.y + Math.sin(o.a) * o.len * .5, this.plants[0], .006 + o.order); }
  shed(T) { const L = this.plants[0].leaves; for (let k = 0; k < 12; k++) { const o = L[(Math.random() * L.length) | 0]; if (o.small || o.loose || T < o.t + 2) continue; const B = this.bird; B.sheet = 0; B.at(o.x, o.y); const x = B.x, y = B.y + B.q.z, z = B.z; B.at(o.x + Math.cos(o.a) * o.len, o.y + Math.sin(o.a) * o.len); const d = [B.x - x, B.y + B.q.z - y, B.z - z];
      this.fallen.push({ o, p: [x, y, z], v: [0, 0, 0], d, age: 0, spin: Math.random() * 6.28, rate: 1.3 + Math.random(), h: this.hue(o, 0) }); o.t = T + 1.1; return; } }
  // The petals that have just come off (season.js) join the leaves in the air.
  strew() { const B = this.bird; this.plants.forEach((p, s) => { if (!p.loose?.length) return; for (const [f, q] of p.loose) { const h = hang(f, q, q.off), len = q.pts[4][0] * h.sx, c = Math.cos(h.a), n = Math.sin(h.a), m = .5 * len; B.sheet = s; B.at(f.x + c * m, f.y + n * m); const x = B.x, y = B.y + B.q.z, z = B.z; B.at(f.x + c * len, f.y + n * len);
      this.fallen.push({ o: { len: m || 1 }, petal: q, wide: h.sy / h.sx, r: p.r, p: [x, y, z], v: [0, 0, 0], d: [B.x - x, B.y + B.q.z - y, B.z - z], age: 0, end: 6, spin: q.ph, rate: 1.3 + .6 * q.speed }); } p.loose = []; }); }
  hue(o, face) { const p = this.plants[0], u = Math.abs(o.x - p.w / 2) / (p.w / 2), v = o.y / p.h; return .10 + .62 * u + .16 * v + (o.k - .5) * .10 + .16 * (1 - Math.abs(face)); }
  // T: age of the plant. hz: wingbeats a second. calm 0..1: how slow the beat is, which lets the colours drift more.
  draw(pen, T, w, h, size, pal, look, calm, flow) { const B = this.bird, c = this.items, n = c.length; let m = 0; const order = this.order ||= []; order.length = 0;
    for (let i = 0; i < n; i++) { const it = c[i], t0 = it.kind === 0 ? Math.min(it.o.ta, it.o.tb) : it.o.t; if (T <= t0) continue; B.sheet = it.sheet; B.patch(it.x, it.y); if (it.kind < 4 && !it.o.long && B.face < -.10 - 3 * B.wingish) continue; it.key = B.depth + it.bias * (B.face >= 0 ? 1 : -1); it.face = B.face; it.nx = B.nx; it.ny = B.ny; it.nz = B.nz; it.k = B.f / B.depth / PPS; order.push(it); }
    order.sort((a, b) => b.key - a.key);
    const wave = (.05 + .13 * calm), tone = (o, side) => { const it = tone.it, s = it.face >= 0 ? 1 : -1, lit = (it.nx * SUN[0] + it.ny * SUN[1] + it.nz * SUN[2]) * s, u = Math.abs(o.x - tone.p.w / 2) / PPS; const hue = o.long ? o.tone + .14 * (1 - Math.abs(it.face)) : this.hue(o, it.face);
      const drift = wave * Math.sin(2 * Math.PI * (u * 1.5 + o.y / PPS * .7 - flow)); const tilt = (o.pale || 0) + (side ? (o.long ? .48 : .30) : -.10) * (.7 + .3 * Math.sin(2 * Math.PI * (u * 1.1 - flow * .8))); return look(hue * .92 + drift, (.42 * lit - .02) * (.65 + .35 * smooth((it.face + .25) / .5)) + tilt - .34 * smooth((-it.face + .05) / .3)); };
    for (const it of order) { const o = it.o, p = it.p; B.sheet = it.sheet; tone.it = it; tone.p = p;
      if (it.kind === 0) drawEdge(pen, B, o, T, pal.ink, it.k); else if (it.kind === 1) drawLeaf(pen, B, o, p.US, T, p.r, pal, tone, it.k); else if (it.kind === 2) drawBud(pen, B, o, p.US, T, p.r, pal, it.k); else if (it.kind === 3) drawLiving(pen, B, o, T, p.r, pal, it.k);
      else { pen.begin(); const g = ease((T - o.t) / 1.2); o.ring.forEach(([x, y], i) => { B.put(it.x + (x - it.x) * g, it.y + (y - it.y) * g); i ? pen.line(B.X, B.Y) : pen.move(B.X, B.Y); }); pen.close(); pen.fill(pal.ink); } }
    this.drawFallen(pen, pal, look); }
  fall(dt) { for (const f of this.fallen) { f.age += dt; const a = Math.min(1, f.age / 1.4), sw = Math.sin(f.age * f.rate * 1.7 + f.spin); f.v[0] += (-.34 - f.v[0]) * dt * .9; f.v[1] += (-.11 - .05 * sw - f.v[1]) * dt * 1.1; f.v[2] += (.10 * Math.cos(f.age * f.rate + f.spin) - f.v[2]) * dt; for (let i = 0; i < 3; i++) f.p[i] += f.v[i] * dt; f.turn = a * (f.age * .55 * f.rate); f.tilt = a * .9 * sw; } this.fallen = this.fallen.filter(f => f.age < (f.end || 9)); }
  drawFallen(pen, pal, look) { const B = this.bird, US = this.plants[0].US, th = B.st; for (const f of this.fallen) { const o = f.o, L = Math.hypot(...f.d) || .02, t = f.turn || 0, ct = Math.cos(t), st = Math.sin(t), dx = f.d[0] * ct - f.d[2] * st, dz = f.d[0] * st + f.d[2] * ct, dy = f.d[1] * Math.cos(f.tilt || 0) + L * .5 * Math.sin(f.tilt || 0), l = Math.hypot(dx, dy, dz) || 1, ux = dx / l * L, uy = dy / l * L, uz = dz / l * L; let nx = -uz, nz = ux, ny = L * .5 * Math.sin((f.tilt || 0) * 1.4); const nl = Math.hypot(nx, ny, nz) || 1, fade = ease(Math.min(1, ((f.end || 9) - f.age) / 2.5));
      const M = { scale: B.scale, X: 0, Y: 0, put(x, y) { const u = x / o.len, v = y / o.len * L; const q = B.q.z; B.show(f.p[0] + ux * u + nx / nl * v, f.p[1] + uy * u + ny / nl * v - q, f.p[2] + uz * u + nz / nl * v); this.X = B.X; this.Y = B.Y; } }, flat = { ...o, x: 0, y: 0, a: 0 };
      B.show(f.p[0], f.p[1], f.p[2]); const lit = .25 * Math.sin((f.tilt || 0) * 2); if (pen.c) pen.c.globalAlpha = fade; if (f.petal) { const q = f.petal; petalPath(pen, M, 0, 0, 0, q.pts, 1, f.wide, q.pts[4][0] / 2); pen.fill(dry(pal.bloom[q.c], .38)); pen.stroke(pal.bg, f.r * .02 * B.f / B.depth / PPS); if (pen.c) pen.c.globalAlpha = 1; continue; } halfLeaf(pen, M, flat, US, 0, 1, 1, 0); pen.fill(look(f.h, lit - .1)); halfLeaf(pen, M, flat, US, 1, 1, 1, 0); pen.fill(look(f.h, lit + .25)); if (pen.c) pen.c.globalAlpha = 1; } }
}

// A pale sun and slow ridges far below. The ridges move a little with the bird's flight, never fast.
export function sky(c, w, h, pal, flow, yaw) { const bg = hex(pal.bg), warm = hex(pal.eye[1]), ink = hex(pal.leaf[1]), k = pal.dark ? .10 : .34, R = Math.min(w, h) * .30, sx = w * .5 - Math.sin(yaw - 2.4) * w * .30, sy = h * .34; c.fillStyle = pal.bg; c.fillRect(0, 0, w, h); c.fillStyle = css(mix(bg, warm, k)); c.beginPath(); c.arc(sx, sy, R, 0, 7); c.fill();
  for (let L = 0; L < 3; L++) { const base = h * (.80 + .075 * L), amp = h * (.055 - .008 * L), v = flow * (.10 + .10 * L) + yaw * .12 * (L + 1); c.fillStyle = css(mix(bg, ink, (pal.dark ? .05 : .055) * (L + 1))); c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 64; i++) { const x = i / 64, q = x * (1.2 + .3 * L) * Math.max(1, w / h) + v + L * 3.7; c.lineTo(x * w, base - amp * (Math.sin(q * 2.1) + .55 * Math.sin(q * 4.7 + 1.3) + .28 * Math.sin(q * 9.1 + 2.2))); } c.lineTo(w, h); c.fill(); } }
