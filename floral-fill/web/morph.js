// Turns one digit into the next. Every leaf, bud and flower of the first flies to a place in the second, paired so that the
// squared distances add up to as little as possible. Such paths do not cross at the same moment, so the parts stay apart on the
// way. Vines and thin strokes ride along with the leaves around them, thin out on the way and come back as those of the new digit.
import { drawLeaf, drawBud, drawFlower, petals, clamp, smooth } from './draw.js';
const lerp = (a, b, u) => a + (b - a) * u, TAU = 2 * Math.PI, turn = (a, b) => { const d = (b - a) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };

// The cheapest pairing of rows with columns, rows <= columns (Hungarian method). Returns the column of every row.
export function pair(cost, n, m) { const U = new Float64Array(n + 1), V = new Float64Array(m + 1), row = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) { row[0] = i; let j0 = 0; const low = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
    do { used[j0] = 1; const i0 = row[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= m; j++) if (!used[j]) { const c = cost(i0 - 1, j - 1) - U[i0] - V[j]; if (c < low[j]) { low[j] = c; way[j] = j0; } if (low[j] < d) { d = low[j]; j1 = j; } }
      for (let j = 0; j <= m; j++) if (used[j]) { U[row[j]] += d; V[j] -= d; } else low[j] -= d; j0 = j1; } while (row[j0]);
    do { const j = way[j0]; row[j0] = row[j]; j0 = j; } while (j0); }
  const out = new Int32Array(n); for (let j = 1; j <= m; j++) if (row[j]) out[row[j] - 1] = j - 1; return out; }

// A plant measured in heights of its digit, with the middle and the reach of every part.
export function pose(p) { if (p.pose) return p.pose; const k = 1 / p.h, [bx, by, bw, bh] = p.box, S = a => Array.from(a, v => v * k);
  const leaf = o => { const c = Math.cos(o.a), s = Math.sin(o.a), len = o.len * k, m = o.bend * len, x = o.x * k, y = o.y * k; return { x: x + c * len / 2 - s * m, y: y + s * len / 2 + c * m, a: o.a, len, bend: o.bend, l: S(o.l), r: S(o.r), k: o.k, tx: o.loose ? 0 : o.sx * k - x, ty: o.loose ? 0 : o.sy * k - y, long: len / 2, wide: (Math.max(...o.l.map(Math.abs)) + Math.max(...o.r.map(Math.abs))) * k / 2,
    hue: ((o.x - bx) / bw * .55 + (o.y - by) / bh * .45) + .10 * Math.sin(o.x / (p.r * 6) + o.y / (p.r * 8)) + (o.k - .5) * .12 }; };
  const flower = f => { const q = { ...f, k: .5 }; delete q.petals; return { x: f.x * k, y: f.y * k, size: f.size * k, spin: f.spin, long: f.size * k, wide: f.size * k, k: f.k, petals: petals(q).sort((a, b) => a.L - b.L || a.a - b.a).map(t => ({ ...t, a: t.a - f.spin, pts: t.pts.map(([x, y]) => [x * k, y * k]) })) }; };
  return p.pose = { r: p.r * k, US: p.US, leaves: p.leaves.map(leaf), buds: p.buds.map(leaf), flowers: p.flowers.map(flower), ink: (p.ink || []).map(q => { const n = q.length, out = []; q.forEach((a, i) => { const b = q[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / p.r)); for (let j = 0; j < m; j++) out.push([lerp(a[0], b[0], j / m) * k, lerp(a[1], b[1], j / m) * k]); }); return out; }), vines: p.edges.map(e => ({ w: (e.wa + e.wb) / 2 * k, pts: S(e.pts) })) }; }

export class Morph {
  constructor(p, q) { const A = this.A = pose(p), B = this.B = pose(q); this.US = A.US; this.kinds = {}; const move = [[], []];                         // move: where things went, for what rides along
    for (const kind of ['leaves', 'buds', 'flowers']) { const a = A[kind], b = B[kind], swap = a.length > b.length, [s, l] = swap ? [b, a] : [a, b], to = pair((i, j) => (s[i].x - l[j].x) ** 2 + (s[i].y - l[j].y) ** 2 + (kind === 'leaves' ? .004 * (1 - Math.cos(s[i].a - l[j].a)) : 0), s.length, l.length), hit = new Set(to), out = this.kinds[kind] = [];
      to.forEach((j, i) => { const [f, t] = swap ? [l[j], s[i]] : [s[i], l[j]]; out.push({ f, t }); move[0].push([f.x, f.y, t.x - f.x, t.y - f.y]); move[1].push([t.x, t.y, t.x - f.x, t.y - f.y]); }); l.forEach((o, j) => { if (!hit.has(j)) out.push(swap ? { f: o, t: null } : { f: null, t: o }); }); }
    const drift = (x, y, side, near = .009) => { let s = 1e-12, dx = 0, dy = 0; for (const [a, b, c, d] of move[side]) { const w = Math.exp(-((x - a) ** 2 + (y - b) ** 2) / near) + 1e-9; s += w; dx += w * c; dy += w * d; } return [dx / s, dy / s]; };
    for (const list of Object.values(this.kinds)) for (const o of list) if (!o.f || !o.t) { const g = o.f || o.t, [dx, dy] = drift(g.x, g.y, o.f ? 0 : 1), ghost = { ...g, x: g.x + (o.f ? dx : -dx), y: g.y + (o.f ? dy : -dy) }; o.gone = o.f ? 'out' : 'in'; if (o.f) o.t = ghost; else o.f = ghost; }
    this.ride = [A, B].map((P, side) => ({ vines: P.vines.map(v => { const d = new Float32Array(v.pts.length); for (let i = 0; i < d.length; i += 2) [d[i], d[i + 1]] = drift(v.pts[i], v.pts[i + 1], side); let l = 0; for (let i = 2; i < d.length; i += 2) l += Math.hypot(v.pts[i] - v.pts[i - 2], v.pts[i + 1] - v.pts[i - 1]); return { ...v, d, l: l || 1e-6 }; }), ink: P.ink.map(q => q.map(([x, y]) => [x, y, ...drift(x, y, side, .05)])) })); }

  // Every part as it is a share u of the way, 0 to 1; born: 0 to 1 while the digit first appears.
  parts(u, born = 1) { const flight = smooth(Math.min(u, 1 - u) / .28), all = [];
    for (const kind of ['leaves', 'buds', 'flowers']) for (const { f, t, gone } of this.kinds[kind]) { const size = (gone === 'out' ? clamp(1 - u / .6, 0, 1) : gone === 'in' ? clamp((u - .4) / .6, 0, 1) : 1) * born; if (size <= .01) continue; const o = { kind, f, t, size, x: lerp(f.x, t.x, u), y: lerp(f.y, t.y, u), long: lerp(f.long, t.long, u) * size, wide: lerp(f.wide, t.wide, u) * size, k: lerp(f.k, t.k, u), fit: 1 }; o.a = kind === 'flowers' ? 0 : f.a + turn(f.a, t.a) * u; all.push(o); }
    if (flight > 0) for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) { const a = all[i], b = all[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d > a.long + b.long) continue; const h = Math.atan2(dy, dx), reach = o => Math.hypot(o.long * Math.cos(h - o.a), o.wide * Math.sin(h - o.a)), q = d / (reach(a) + reach(b) + 1e-9); if (q < a.fit) a.fit = q; if (q < b.fit) b.fit = q; }
    for (const o of all) o.size *= lerp(1, Math.max(.25, o.fit), flight); return all; }

  draw(pen, M, u, pal, look, born = 1) { const r = lerp(this.A.r, this.B.r, u), all = this.parts(u, born), K = M.scale;
    const sides = [clamp(1 - u / .55, 0, 1), clamp((u - .45) / .55, 0, 1)].map((w, side) => ({ w: smooth(w) * born, go: side ? u - 1 : u, R: this.ride[side], r: [this.A.r, this.B.r][side] })).filter(q => q.w > 0);
    for (const { w, go, R, r } of sides) if (R.ink.length) { pen.begin(); for (const q of R.ink) { q.forEach(([x, y, dx, dy], i) => { M.put(x + dx * go, y + dy * go); i ? pen.line(M.X, M.Y) : pen.move(M.X, M.Y); }); pen.close(); } pen.fill(pal.ink, 'evenodd'); if (w < 1) pen.stroke(pal.bg, 1.9 * r * (1 - w) * K); }      // a line in the colour of the page eats the stroke away from its edges
    for (const { w, go, R } of sides) for (const v of R.vines) { let l = 0; for (let i = 2; i < v.pts.length; i += 2) l += Math.hypot(v.pts[i] - v.pts[i - 2] + (v.d[i] - v.d[i - 2]) * go, v.pts[i + 1] - v.pts[i - 1] + (v.d[i + 1] - v.d[i - 1]) * go); const thin = w * clamp(2 - l / v.l, 0, 1); if (thin < .04) continue;      // a vine that is pulled long fades
      pen.begin(); for (let i = 0; i < v.pts.length; i += 2) { M.put(v.pts[i] + v.d[i] * go, v.pts[i + 1] + v.d[i + 1] * go); i ? pen.line(M.X, M.Y) : pen.move(M.X, M.Y); } pen.stroke(pal.ink, v.w * thin * K); }
    for (const o of all) this.part(pen, M, o, u, r, pal, look); }
  part(pen, M, o, u, r, pal, look) { const { f, t, size: s } = o; if (o.kind === 'flowers') { const z = lerp(f.size, t.size, u) * s, spin = f.spin + turn(f.spin, t.spin) * u; drawFlower(pen, M, { x: o.x, y: o.y, size: z, t: 0, k: .5, sway: 0, petals: f.petals.map((q, i) => ({ ...q, a: q.a + spin, pts: q.pts.map((v, j) => [lerp(v[0], t.petals[i].pts[j][0], u) * s, lerp(v[1], t.petals[i].pts[j][1], u) * s]) })) }, 99, r, pal); return; }
    const len = lerp(f.len, t.len, u) * s, bend = lerp(f.bend, t.bend, u), c = Math.cos(o.a), n = Math.sin(o.a), m = bend * len, x = o.x - c * len / 2 + n * m, y = o.y - n * len / 2 - c * m;
    const g = { x, y, a: o.a, len, bend, l: f.l.map((v, i) => lerp(v, t.l[i], u) * s), r: f.r.map((v, i) => lerp(v, t.r[i], u) * s), k: o.k, t: 0, sx: x + lerp(f.tx, t.tx, u) * s, sy: y + lerp(f.ty, t.ty, u) * s, hue: lerp(f.hue, t.hue, u) };
    if (o.kind === 'buds') drawBud(pen, M, g, this.US, 99, r, pal); else drawLeaf(pen, M, g, this.US, 99, r, pal, (q, side) => look(q.hue, side ? .42 + q.k * .1 : -.06 + q.k * .1)); }
}
