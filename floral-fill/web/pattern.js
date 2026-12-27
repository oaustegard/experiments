// Fills a shape with one plant: vines, leaves, buds and flowers that do not overlap.
//
// The method is Lingdong Huang's ("Filling Arbitrary Shapes with Non-Overlapping Procedural Floral Patterns", MIT Media
// Lab, 2026), written from the project page's description, not from its code:
//   blue-noise sites, heavier ones for flowers -> Voronoi cells -> even out the cells' corners -> vines walk the cell
//   borders, turning as little as possible -> splines -> each cell holds one leaf, bud or flower.
// Added here: a first row of sites along the outline, a distance field instead of polygon clipping, joining the vines into
// one tree so that the plant can grow from a single point, stems as thick as what they carry, leaf halves fitted
// separately, and small leaves in the space left over.
//
// Pure functions, no DOM: the page runs this in a worker, the tests run it in Node.
import Delaunator from './vendor/delaunator.js';
import { distanceTo, contours } from './field.js';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, TAU = Math.PI * 2, RAYS = 48;
const turn = (ax, ay, bx, by) => Math.acos(clamp((ax * bx + ay * by) / (Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by)) || 1), -1, 1)) * 180 / Math.PI;
const COS = Float64Array.from({ length: 48 }, (_, k) => Math.cos(k * Math.PI / 24)), SIN = Float64Array.from({ length: 48 }, (_, k) => Math.sin(k * Math.PI / 24));

// sdf: signed distance of the part to fill. r: size of one cell in pixels. scale(x,y): local multiplier of r.
// lie: { ang(x,y), sure(x,y) } the direction leaves should lie in, and how much that matters there (0 to 1).
// fixed: [{x, y, tag}] places where a flower must sit. root: where the plant starts.
// frame: { label(x,y), lines: [{ pts, sides: [a, b], w }] } borders between shapes, each of which becomes a vine of width w * r (times fine, if given). Cells
// keep to one shape each, their corners sit on the borders, and the vines inside a shape branch off its border.
export function fill({ sdf, r, seed = 1, flowers = 0.055, buds = 0.42, scale = () => 1, fixed = [], root = null, heavy = 1.75, lie = null, frame = null }) {
  const R = rng(seed), { w: W, h: H } = sdf, rad = (x, y) => r * scale(x, y), F = frame && rails(frame.lines, W, H, r), wall = F ? (x, y) => Math.min(sdf.at(x, y), F.dist.at(x, y)) : (x, y) => sdf.at(x, y), side = F ? frame.label : () => 0;
  // ---- sites ---------------------------------------------------------------------------------------
  const sx = [], sy = [], sr = [], tag = [], hv = [], cs = r * 1.0, gw = Math.ceil(W / cs) + 1, gh = Math.ceil(H / cs) + 1, grid = Array.from({ length: gw * gh }, () => []);
  const add = (x, y, q, h, t) => { grid[((y / cs) | 0) * gw + ((x / cs) | 0)].push(sx.length); sx.push(x); sy.push(y); sr.push(q); hv.push(h); tag.push(t || null); };
  let maxR = r * heavy; for (const f of fixed) maxR = Math.max(maxR, rad(f.x, f.y) * heavy);
  const free = (x, y, q, k) => { const m = Math.ceil(k * (maxR + q) / 2 / cs), gx = (x / cs) | 0, gy = (y / cs) | 0;
    for (let j = Math.max(0, gy - m); j <= Math.min(gh - 1, gy + m); j++) for (let i = Math.max(0, gx - m); i <= Math.min(gw - 1, gx + m); i++) for (const s of grid[j * gw + i]) { const d = k * (sr[s] + q) / 2; if ((sx[s] - x) ** 2 + (sy[s] - y) ** 2 < d * d) return false; }
    return true; };
  const pool = []; let area = 0, amount = 0;
  { const st = Math.max(1, Math.floor(r / 14)); for (let y = 1; y < H - 1; y += st) for (let x = 1; x < W - 1; x += st) if (sdf.d[y * W + x] > 0) { pool.push(x + R() * st, y + R() * st); area += st * st; amount += st * st / rad(x, y) ** 2; } }
  const order = new Uint32Array(pool.length / 2).map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  for (const f of fixed) add(f.x, f.y, rad(f.x, f.y) * heavy, true, f.tag);
  const want = Math.round(amount * flowers); let nh = 0; const apart = flowers > 0 ? 0.74 / Math.sqrt(flowers) : 0;
  for (const i of order) { if (nh >= want) break; const x = pool[2 * i], y = pool[2 * i + 1], q = rad(x, y); if (wall(x, y) < q * 0.85 || (lie && scale(x, y) < .95)) continue;
    let ok = true; for (let s = 0; s < sx.length; s++) if (hv[s] && Math.hypot(sx[s] - x, sy[s] - y) < apart * (tag[s] ? 0.6 : 1) * q) { ok = false; break; } if (ok) { add(x, y, q * heavy, true); nh++; } }
  for (const [lo, hi, k] of [[0.40, 0.54, 0.80], [0.46, 1e9, 0.83], [0.30, 1e9, 0.80]])
    for (const i of order) { const x = pool[2 * i], y = pool[2 * i + 1], q = rad(x, y), d = wall(x, y); if (d >= lo * q && d <= hi * q && free(x, y, q, k)) add(x, y, q, false); }
  const n = sx.length, out = { w: W, h: H, r, seed, edges: [], leaves: [], buds: [], flowers: [], nodes: null, stats: {} };
  if (n < 3) return lonely(out, sdf, sx, sy, R);

  // ---- Voronoi cells: corner t is the circumcentre of triangle t --------------------------------------
  const D = 20 * (W + H), P = new Float64Array(2 * (n + 8)); for (let i = 0; i < n; i++) { P[2 * i] = sx[i]; P[2 * i + 1] = sy[i]; }
  for (let k = 0; k < 8; k++) { P[2 * (n + k)] = W / 2 + D * Math.cos(k * TAU / 8 + .1); P[2 * (n + k) + 1] = H / 2 + D * Math.sin(k * TAU / 8 + .1); }
  const dl = new Delaunator(P), tri = dl.triangles, half = dl.halfedges, nt = tri.length / 3, N = nt + (F ? F.ends : 0), cx = new Float64Array(N), cy = new Float64Array(N), inner = new Uint8Array(N), fast = new Uint8Array(N);
  for (let t = 0; t < nt; t++) { const [x, y] = circum(P, tri[3 * t], tri[3 * t + 1], tri[3 * t + 2]); cx[t] = x; cy[t] = y; const real = tri[3 * t] < n && tri[3 * t + 1] < n && tri[3 * t + 2] < n; inner[t] = real && x > 0 && y > 0 && x < W && y < H && sdf.at(x, y) > 0.27 * rad(x, y) ? 1 : 0; }
  const start = new Int32Array(n + 8).fill(-1); for (let e = 0; e < tri.length; e++) { const p = tri[e % 3 === 2 ? e - 2 : e + 1]; if (start[p] < 0 || half[e] < 0) start[p] = e; }
  const cell = Array.from({ length: n }, (_, i) => { const c = []; let e = start[i]; const e0 = e; if (e < 0) return c; do { c.push((e / 3) | 0); e = half[e % 3 === 2 ? e - 2 : e + 1]; } while (e >= 0 && e !== e0); return c; });

  // corners between two shapes move onto the border between them; along every border they become the knots of one vine
  const own = F ? Int32Array.from({ length: n }, (_, i) => side(sx[i], sy[i])) : null, rep = new Int32Array(N).map((_, i) => i), strips = [];
  if (F) { const on = F.lines.map(() => []); for (let t = 0; t < nt; t++) { const [a, b, c] = [0, 1, 2].map(k => tri[3 * t + k]); if (a >= n || b >= n || c >= n) continue; const S = new Set([own[a], own[b], own[c]]); if (S.size < 2) continue; inner[t] = 0; const q = F.snap(cx[t], cy[t], S, 1.3 * r); if (!q || sdf.at(q.x, q.y) < .2 * rad(q.x, q.y)) continue; inner[t] = fast[t] = 1; cx[t] = q.x; cy[t] = q.y; on[q.line].push([q.s, t]); }
    F.lines.forEach((l, k) => { const A = nt + l.a, B = nt + l.b, P = l.pts, L = l.s.at(-1); for (const [v, i] of [[A, 0], [B, P.length - 1]]) { cx[v] = P[i][0]; cy[v] = P[i][1]; inner[v] = fast[v] = 1; } let last = [0, A]; const near = s => .3 * rad(...F.at(k, s)), cut = [last];
      for (const [s, t] of on[k].sort((p, q) => p[0] - q[0])) { if (s - last[0] < near(s)) { rep[t] = last[1]; } else if (L - s < near(s)) rep[t] = B; else cut.push(last = [s, t]); if (rep[t] !== t) { cx[t] = cx[rep[t]]; cy[t] = cy[rep[t]]; } } cut.push([L, B]);
      for (let i = 1; i < cut.length; i++) if (cut[i][0] - cut[i - 1][0] > 1e-3) strips.push({ line: k, a: cut[i - 1][1], b: cut[i][1], s0: cut[i - 1][0], s1: cut[i][0] }); }); }

  // ---- relax the corners: toward the centre of the room each one has, away from the flowers -------------
  const guard = []; for (const ring of contours(sdf)) { let acc = 1e9; for (let i = 0; i < ring.length; i++) { const q = ring[i], p = ring[i ? i - 1 : ring.length - 1]; acc += Math.hypot(q[0] - p[0], q[1] - p[1]); if (acc > 0.45 * r) { guard.push(q[0], q[1]); acc = 0; } } }
  if (F) F.lines.forEach((l, k) => { for (let s = 0; s < l.s.at(-1);) { const q = F.at(k, s); guard.push(q[0], q[1]); s += .45 * rad(q[0], q[1]); } });
  const mv = []; for (let t = 0; t < nt; t++) if (inner[t] && !fast[t]) mv.push(t);
  const near = mv.map(t => { let b = -1, bd = 1e9; for (let s = 0; s < n; s++) if (hv[s]) { const d = Math.hypot(sx[s] - cx[t], sy[s] - cy[t]) / sr[s]; if (d < bd) { bd = d; b = s; } } return bd < 1.5 ? b : -1; });
  if (mv.length > 3) for (let it = 0; it < 26; it++) {
    const Q = new Float64Array(2 * mv.length + guard.length); mv.forEach((t, i) => { Q[2 * i] = cx[t]; Q[2 * i + 1] = cy[t]; }); Q.set(guard, 2 * mv.length);
    const c = centroids(Q, mv.length);
    mv.forEach((t, i) => { const q = rad(cx[t], cy[t]); let dx = 0, dy = 0;
      if (c[2 * i] === c[2 * i]) { dx = c[2 * i] - cx[t]; dy = c[2 * i + 1] - cy[t]; const l = Math.hypot(dx, dy), m = Math.min(1, 0.4 * q / (l || 1)) * 0.34; dx *= m; dy *= m; }
      const s = near[i]; if (s >= 0) { const ex = cx[t] - sx[s], ey = cy[t] - sy[s], l = Math.hypot(ex, ey) || 1, want = sr[s] * 0.56; if (l < want) { dx += ex / l * (want - l) * .35; dy += ey / l * (want - l) * .35; } }
      let x = cx[t] + dx, y = cy[t] + dy; const d = wall(x, y), lim = 0.33 * q; if (d < lim) { const [gx, gy] = F && F.dist.at(x, y) < sdf.at(x, y) ? F.dist.grad(x, y) : sdf.grad(x, y); x += gx * (lim - d) * .8; y += gy * (lim - d) * .8; }
      if (wall(x, y) > 0.2 * q && (!F || side(x, y) === side(cx[t], cy[t]))) { cx[t] = x; cy[t] = y; } });
  }

  // ---- room in each cell, as distances along rays from its middle ------------------------------------
  const mx = new Float64Array(n), my = new Float64Array(n), room = new Float32Array(n * RAYS), carea = new Float64Array(n);
  const cast = (i, x, y, a, gap) => { const c = cell[i], ux = Math.cos(a), uy = Math.sin(a); let best = (lie ? 1.15 : 4) * sr[i];
    for (let k = 0; k < c.length; k++) { const A = c[k], B = c[(k + 1) % c.length], ax = cx[A] - x, ay = cy[A] - y, bx = cx[B] - cx[A], by = cy[B] - cy[A], den = ux * by - uy * bx; if (Math.abs(den) < 1e-9) continue; const t = (ax * by - ay * bx) / den, s = (ax * uy - ay * ux) / den; if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9 && t < best) best = t; }
    best -= gap; let t = 0; while (t < best) { const px = x + ux * t, py = y + uy * t; if (px < 0 || py < 0 || px >= W || py >= H) break; const d = sdf.at(px, py); if (d < 0.35) break; t += Math.max(0.4, d * 0.92); } return Math.max(0, Math.min(t, best)); };
  for (let i = 0; i < n; i++) { let x = sx[i], y = sy[i];
    for (let pass = 0; pass < 2; pass++) { let A = 0, X = 0, Y = 0; const gap = 0.045 * rad(x, y);
      for (let k = 0; k < RAYS; k++) { const d = room[i * RAYS + k] = cast(i, x, y, k * TAU / RAYS, gap); A += d * d; X += d * d * d * Math.cos(k * TAU / RAYS); Y += d * d * d * Math.sin(k * TAU / RAYS); }
      carea[i] = A * Math.PI / RAYS; if (pass || tag[i] || !A) break; const nx = x + X / A * 2 / 3, ny = y + Y / A * 2 / 3; if (sdf.at(nx, ny) > 0.5) { x = nx; y = ny; } else break; }
    mx[i] = x; my[i] = y; }

  // ---- vine graph: borders between two cells whose ends both lie well inside -----------------------------
  const adj = Array.from({ length: N }, () => []), ge = [];
  for (let e = 0; e < tri.length; e++) { const f = half[e]; if (f < e) continue; const a = rep[(e / 3) | 0], b = rep[(f / 3) | 0]; if (!inner[a] || !inner[b] || a === b) continue; if (F && own[tri[e]] !== own[tri[e % 3 === 2 ? e - 2 : e + 1]]) continue; const x = (cx[a] + cx[b]) / 2, y = (cy[a] + cy[b]) / 2; if (sdf.at(x, y) < 0.2 * rad(x, y)) continue; const id = ge.length; ge.push({ a, b, i: tri[e], j: tri[e % 3 === 2 ? e - 2 : e + 1], used: false }); adj[a].push(id); adj[b].push(id); }
  const other = (e, a) => ge[e].a === a ? ge[e].b : ge[e].a, dir = (a, b) => { const x = cx[b] - cx[a], y = cy[b] - cy[a], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const tan = new Map(), up = new Int32Array(N).map((_, i) => i), find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, stem = new Map(), shut = new Set();
  const heavyAt = Array.from({ length: N }, () => []); for (let i = 0; i < n; i++) if (hv[i] && carea[i] > 0) for (const t of cell[i]) heavyAt[rep[t]].push(i);
  const join = e => { ge[e].used = true; up[find(ge[e].a)] = find(ge[e].b); };
  for (const q of strips) { const id = ge.length; ge.push({ a: q.a, b: q.b, i: n, j: n, used: true, strip: q }); adj[q.a].push(id); adj[q.b].push(id); if (find(q.a) === find(q.b)) ge[id].extra = true; else join(id); const v = F.dir(q.line, q.s0), w = F.dir(q.line, q.s1); if (!tan.has(q.a)) tan.set(q.a, v); if (!tan.has(q.b)) tan.set(q.b, w); }
  const run = (a, e0, d) => {                                                 // walk on from node a over edge e0
    const curl = R() < .5 ? -1 : 1; let e = e0, len = 0;
    for (;;) { const b = other(e, a), nd = dir(a, b); join(e); len++; if (tan.has(b)) return; tan.set(b, nd); d = nd; a = b;
      if (len > 1) { const h = heavyAt[a].find(i => !stem.has(i) && turn(d[0], d[1], mx[i] - cx[a], my[i] - cy[a]) < 50); if (h !== undefined) { stem.set(h, a); shut.add(a); return; } }
      let best = null; for (const f of adj[a]) { if (ge[f].used) continue; const c = other(f, a), v = dir(a, c), t = turn(d[0], d[1], v[0], v[1]); if (find(c) === find(a) || shut.has(c)) continue;
        if (tan.has(c)) { const k = tan.get(c), m = turn(v[0], v[1], k[0], k[1]); if (len > 2 && t < 55 && Math.min(m, 180 - m) < 62 && (!best || best.s > 70)) best = { s: 70, f }; continue; }
        if (t > 74) continue; const s = t - 9 * curl * Math.sign(d[0] * v[1] - d[1] * v[0]); if (!best || s < best.s) best = { s, f }; }
      if (!best) return; e = best.f; } };
  const hs = []; for (let i = 0; i < n; i++) if (hv[i] && carea[i] > 0) hs.push([tag[i] ? -1 : R(), i]); hs.sort((a, b) => a[0] - b[0]);
  for (const [, h] of hs) { if (stem.has(h)) continue; let best = null;
    for (const a of cell[h]) if (inner[a] && !tan.has(a)) for (const e of adj[a]) { const g = ge[e], b = other(e, a); if (g.i === h || g.j === h || tan.has(b)) continue; const t = turn(cx[a] - mx[h], cy[a] - my[h], cx[b] - cx[a], cy[b] - cy[a]); if (!best || t < best.t) best = { t, a, e }; }
    if (best && best.t < 62) { stem.set(h, best.a); shut.add(best.a); const d = dir(best.a, other(best.e, best.a)); tan.set(best.a, d); run(best.a, best.e, d); } }
  // branches, straightest first: a heap of every edge that leaves a node already on a vine; stale ones are dropped when they come up
  const heap = [], less = (x, y) => x.t < y.t || (x.t === y.t && x.s < y.s), fresh = q => !shut.has(q.a) && !ge[q.e].used && !tan.has(other(q.e, q.a)); let known = 0, order2 = [];
  const push = q => { let i = heap.push(q) - 1; while (i && less(q, heap[(i - 1) >> 1])) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; } heap[i] = q; };
  const pop = () => { const top = heap[0], q = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], q)) break; heap[i] = heap[c]; i = c; } heap[i] = q; } return top; };
  const offer = a => { const d = tan.get(a); adj[a].forEach((e, k) => { const v = dir(a, other(e, a)); let t = turn(d[0], d[1], v[0], v[1]); t = Math.min(t, 180 - t) + (e * 7919 % 25); push({ t, a, e, s: known * 16 + k }); }); known++; };
  for (;;) { let best = null; if (tan.size > known) { order2 = [...tan.keys()]; while (known < order2.length) offer(order2[known]); }
    while (heap.length && !best) { const q = heap[0]; if (!fresh(q)) { pop(); continue; } best = q; }
    if (best && best.t < 112) { run(best.a, best.e, dir(best.a, other(best.e, best.a))); continue; }
    const a = mv.find(t => !tan.has(t) && adj[t].some(e => !tan.has(other(e, t)))); if (a === undefined) break;
    const e = adj[a].find(e => !tan.has(other(e, a))), d = dir(a, other(e, a)); tan.set(a, d); run(a, e, d); }
  // whatever is still separate joins its neighbour where the corner is widest, so one seed reaches everything
  for (const [least, ends] of [[34, 0], [15, 0], [0, 1]]) { const c = []; ge.forEach((g, e) => { if (g.used || !tan.has(g.a) || !tan.has(g.b) || (!ends && (shut.has(g.a) || shut.has(g.b))) || find(g.a) === find(g.b)) return; let m = 180; for (const [p, q] of [[g.a, g.b], [g.b, g.a]]) { const v = dir(p, q); for (const f of adj[p]) if (ge[f].used) { const k = dir(p, other(f, p)); m = Math.min(m, turn(v[0], v[1], k[0], k[1])); } } c.push([m, e]); });
    c.sort((a, b) => b[0] - a[0]); for (const [m, e] of c) if (m >= least && find(ge[e].a) !== find(ge[e].b)) join(e); }

  // ---- orient the trees from the root, split them into smooth runs, draw splines ----------------------------
  const nx = Array.from(cx), ny = Array.from(cy), nr = Array.from(cx, (x, i) => inner[i] ? rad(x, cy[i]) : r), tree = Array.from({ length: N }, (_, a) => adj[a].filter(e => ge[e].used && !ge[e].extra).map(e => [other(e, a), e]));
  const bloomOf = new Map(); for (const [h, a] of stem) if (tree[a].length) { const id = nx.length; nx.push(mx[h]); ny.push(my[h]); nr.push(sr[h]); tree.push([[a, -1]]); tree[a].push([id, -1]); bloomOf.set(id, h); }
  const px = root ? root[0] : W / 2, py = root ? root[1] : H, seen = new Uint8Array(nx.length), kids = tree.map(() => []), par = new Int32Array(nx.length).fill(-1), load = new Float64Array(nx.length), roots = [];
  const cand = (F ? [...mv, ...fast.keys()].filter(t => inner[t]) : mv).filter(t => tree[t].length).sort((a, b) => Math.hypot(nx[a] - px, ny[a] - py) - Math.hypot(nx[b] - px, ny[b] - py));
  for (const s of cand) { if (seen[s]) continue; roots.push(s); seen[s] = 1; const q = [s]; for (let k = 0; k < q.length; k++) for (const [b, e] of tree[q[k]]) if (!seen[b]) { seen[b] = 1; par[b] = q[k]; kids[q[k]].push([b, e]); q.push(b); }
    for (let k = q.length - 1; k >= 0; k--) { load[q[k]] += bloomOf.has(q[k]) ? 4 : 1; if (par[q[k]] >= 0) load[par[q[k]]] += load[q[k]]; } }
  const fine = frame?.fine ?? 1, wide = v => fine * nr[v] * ((F ? .065 : 0.060) + (F ? .085 : 0.080) * Math.min(1, Math.sqrt(load[v] / 160))), endT = new Map(), todo = roots.map(s => ({ s, t: null })), edgeAt = new Map();
  while (todo.length) { const { s, t } = todo.pop();
    const path = [s]; let d = t, v = s, first = true;
    for (;;) { const ks = kids[v].filter(([b]) => !edgeAt.has(b)); if (!ks.length) break; let best = null;
      for (const k of ks) { const e = [nx[k[0]] - nx[v], ny[k[0]] - ny[v]], a = d ? turn(d[0], d[1], e[0], e[1]) : 0, sc = a - 12 * Math.log(load[k[0]] + 1) + (bloomOf.has(k[0]) ? -25 : 0); if ((d === null || a < 100 || first) && (!best || sc < best.sc)) best = { sc, k, e }; }
      if (!best) break; const l = Math.hypot(best.e[0], best.e[1]) || 1; d = [best.e[0] / l, best.e[1] / l]; v = best.k[0]; path.push(v); edgeAt.set(v, best.k[1]); first = false; }
    if (path.length < 2) continue;
    const sp = spline(path.map(p => nx[p]), path.map(p => ny[p]), t);
    for (let k = 1; k < path.length; k++) { const v = path[k], a = path[k - 1], pts = sp(k - 1); const g = edgeAt.get(v); if (g >= 0 && ge[g].strip) out.edges.push(rail(g, a, v)); else out.edges.push({ a, b: v, pts, wa: k === 1 ? Math.min(wide(v) * 1.15, wide(a)) : wide(a), wb: wide(v), g, bloom: bloomOf.has(v) }); }
    endT.set(path.at(-1), sp.tangent(path.length - 1));
    for (let k = 0; k < path.length; k++) { const v = path[k], left = kids[v].filter(([b]) => !edgeAt.has(b)); for (const [b] of left) { const T = sp.tangent(k), e = [nx[b] - nx[v], ny[b] - ny[v]], l = Math.hypot(e[0], e[1]) || 1, a = turn(T[0], T[1], e[0], e[1]), m = a < 100 ? .55 : a > 150 ? 0 : .25; let tx = T[0] * m + e[0] / l * (1 - m), ty = T[1] * m + e[1] / l * (1 - m); const q = Math.hypot(tx, ty) || 1; todo.push({ s: v, t: [tx / q, ty / q] }); } } }

  if (F) ge.forEach((g, k) => { if (g.extra) out.edges.push(rail(k, g.a, g.b)); });
  function rail(g, a, b) { const q = ge[g].strip, back = q.a !== a, l = F.lines[q.line], w = p => l.w * fine * r * clamp(scale(...p), .55, 1), pts = F.cut(q.line, back ? q.s1 : q.s0, back ? q.s0 : q.s1); return { a, b, pts, wa: w(pts), wb: w(pts.slice(-2)), g, frame: true, line: q.line }; }

  // ---- what is already taken: ink of the vines, then each leaf as it is placed ------------------------------
  const ink = new Uint8Array(W * H), stamp = (x, y, q) => { const a = Math.max(0, Math.ceil(x - q)), b = Math.min(W - 1, Math.floor(x + q)), c = Math.max(0, Math.ceil(y - q)), d = Math.min(H - 1, Math.floor(y + q)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if ((i - x) ** 2 + (j - y) ** 2 <= q * q) ink[j * W + i] = 1; };
  for (const e of out.edges) if (!e.bloom) for (let k = 0; k < e.pts.length - 2; k += 2) { const l = Math.ceil(Math.hypot(e.pts[k + 2] - e.pts[k], e.pts[k + 3] - e.pts[k + 1]) / .7) || 1; for (let s = 0; s <= l; s++) { const u = s / l; stamp(e.pts[k] + (e.pts[k + 2] - e.pts[k]) * u, e.pts[k + 1] + (e.pts[k + 3] - e.pts[k + 1]) * u, Math.max(.75, (e.wa + (e.wb - e.wa) * (k / 2 + u) / (e.pts.length / 2 - 1)) / 2)); } }
  const vine = distanceTo(ink, W, H), full = new Uint8Array(W * H);
  const ok = (i, x, y, gap) => { if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false; if (full[(y + .5 | 0) * W + (x + .5 | 0)] || vine.at(x, y) <= gap) return false; const dx = x - mx[i], dy = y - my[i], a = (Math.atan2(dy, dx) / TAU + 1) % 1 * RAYS, k = a | 0, u = a - k, lim = room[i * RAYS + k % RAYS] * (1 - u) + room[i * RAYS + (k + 1) % RAYS] * u; return dx * dx + dy * dy < lim * lim; };
  const paint = (poly, gap) => { let y0 = 1e9, y1 = -1; for (const p of poly) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) { const xs = []; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[j], b = poly[i]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - gap)); x <= Math.min(W - 1, xs[k + 1] + gap); x++) full[y * W + x] = 1; }
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[j], b = poly[i], l = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1; for (let s = 0; s < l; s++) { const x = a[0] + (b[0] - a[0]) * s / l, y = a[1] + (b[1] - a[1]) * s / l; for (let v = Math.ceil(y - gap); v <= y + gap; v++) for (let u = Math.ceil(x - gap); u <= x + gap; u++) if (u >= 0 && v >= 0 && u < W && v < H) full[v * W + u] = 1; } } };

  // A leaf in its own frame: x from base (0) to tip (len), y across. Each half is as wide as its room allows.
  const US = [.1, .22, .36, .52, .68, .84], PROF = [.30, .42, .54].map(p => US.map(u => Math.sin(Math.PI * Math.pow(u, Math.log(.5) / Math.log(p))) ** .9 * (1 - .12 * u)));
  const fit = (i, bx, by, tx, ty, bend, cap, gap) => { const ax = tx - bx, ay = ty - by, L = Math.hypot(ax, ay), ux = ax / L, uy = ay / L, sides = []; let A = 0;
    const mid = US.map(u => bend * L * 4 * u * (1 - u)); for (let k = 0; k < US.length; k++) if (!ok(i, bx + ux * US[k] * L - uy * mid[k], by + uy * US[k] * L + ux * mid[k], gap * .6)) return null;
    if (lie) for (let u = .06; u < 1; u += .055) { const m = bend * L * 4 * u * (1 - u); if (!ok(i, bx + ux * u * L - uy * m, by + uy * u * L + ux * m, gap * .4)) return null; }      // where sizes change fast, a vine can pass between two of the six points
    for (const s of [1, -1]) { const room = US.map((u, k) => { let v = 0; const st = L * .035; while (v < cap * L && ok(i, bx + ux * u * L - uy * (mid[k] + s * (v + st)), by + uy * u * L + ux * (mid[k] + s * (v + st)), gap)) v += st; return v; });
      let bw = 0, bp = 0; PROF.forEach((p, q) => { let m = cap * L; p.forEach((f, k) => { m = Math.min(m, room[k] / f); }); const f = m * (q === 1 ? 1.06 : 1); if (f > bw) { bw = f; bp = q; } }); bw = Math.min(bw, cap * L); sides.push(US.map((u, k) => mid[k] + s * bw * PROF[bp][k])); A += bw * L * .62; }
    return { x: bx, y: by, a: Math.atan2(uy, ux), len: L, bend, l: sides[0], r: sides[1], area: A }; };
  const outline = f => { const c = Math.cos(f.a), s = Math.sin(f.a), g = (u, v) => [f.x + c * u * f.len - s * v, f.y + s * u * f.len + c * v]; return [g(0, 0), ...US.map((u, k) => g(u, f.l[k])), g(1, 0), ...US.map((u, k) => g(u, f.r[k])).reverse()]; };
  const edgesOf = Array.from({ length: n }, () => []), endsOf = Array.from({ length: n }, () => []);
  if (F) { const at = (x, y) => { let b = -1, bd = 1e9; const gx = (x / cs) | 0, gy = (y / cs) | 0; for (let m = 1; m < 5 && b < 0; m += 1.5) for (let j = Math.max(0, gy - m | 0); j <= Math.min(gh - 1, gy + m); j++) for (let i = Math.max(0, gx - m | 0); i <= Math.min(gw - 1, gx + m); i++) for (const s of grid[j * gw + i]) { const d = (sx[s] - x) ** 2 + (sy[s] - y) ** 2; if (d < bd) { bd = d; b = s; } } return b; };
    out.edges.forEach((e, k) => { if (!e.frame) return; const m = e.pts.length / 2 - 1, S = new Set(); for (const u of [.25, .5, .75]) { const p = Math.min(m - 1, u * m | 0), dx = e.pts[2 * p + 2] - e.pts[2 * p], dy = e.pts[2 * p + 3] - e.pts[2 * p + 1], l = Math.hypot(dx, dy) || 1, q = .3 * rad(e.pts[2 * p], e.pts[2 * p + 1]); for (const s of [1, -1]) S.add(at(e.pts[2 * p] - dy / l * q * s, e.pts[2 * p + 1] + dx / l * q * s)); } for (const i of S) if (i >= 0) edgesOf[i].push(k); }); }
  out.edges.forEach((e, k) => { if (e.g >= 0 && !e.frame) { edgesOf[ge[e.g].i].push(k); edgesOf[ge[e.g].j].push(k); } });
  const tips = []; out.edges.forEach((e, k) => { if (!e.bloom && !e.frame && !fast[e.b] && !kids[e.b].length) { tips.push(k); for (let t = 0; t < 3; t++) endsOf[tri[3 * e.b + t]]?.push(k); } });

  // ---- flowers ------------------------------------------------------------------------------------------
  const taken = new Uint8Array(n), edgeTo = new Map(); out.edges.forEach((e, k) => edgeTo.set(e.b, k));
  for (const [id, h] of [...bloomOf].concat(hs.filter(([, h]) => !stem.has(h) || !tree[stem.get(h)].length).map(([, h]) => [-1, h]))) { if (taken[h]) continue; const q = rad(mx[h], my[h]), reach = new Float32Array(RAYS);
    for (let k = 0; k < RAYS; k++) { const a = k * TAU / RAYS, ux = Math.cos(a), uy = Math.sin(a); let t = 0; while (t < room[h * RAYS + k] && vine.at(clamp(mx[h] + ux * t, 0, W - 1), clamp(my[h] + uy * t, 0, H - 1)) > .05 * q) t += .5; reach[k] = t; }
    const med = Array.from(reach).sort((a, b) => a - b)[RAYS >> 1]; if (med < .28 * q) continue; for (let k = 0; k < RAYS; k++) reach[k] = Math.min(reach[k], 1.32 * med);
    taken[h] = 1; out.flowers.push({ x: mx[h], y: my[h], size: med, reach: Array.from(reach), edge: id < 0 ? -1 : edgeTo.get(id) ?? -1, tag: tag[h], k: R(), spin: R() * TAU }); }

  // ---- buds at vine ends --------------------------------------------------------------------------------
  const gapAt = i => .05 * rad(mx[i], my[i]) + .25, bent = [0, .07, -.07], straight = [0];
  for (const k of tips) { const e = out.edges[k]; if (R() > buds) continue; const T = endT.get(e.b); if (!T) continue; let best = null;
    for (let t = 0; t < 3; t++) { const i = tri[3 * e.b + t]; if (i >= n || taken[i]) continue; const q = rad(mx[i], my[i]); if (carea[i] < .42 * q * q) continue; const a = turn(T[0], T[1], mx[i] - nx[e.b], my[i] - ny[e.b]); if (a < 52 && (!best || a < best.a)) best = { a, i, q }; }
    if (!best) continue; const { i, q } = best; let bl = null; for (let s = 0; s < RAYS; s++) { const a = s * TAU / RAYS, x = mx[i] + Math.cos(a) * room[i * RAYS + s] * .9, y = my[i] + Math.sin(a) * room[i * RAYS + s] * .9, dx = x - nx[e.b], dy = y - ny[e.b], l = Math.hypot(dx, dy), v = l * Math.cos(Math.min(1.5, turn(T[0], T[1], dx, dy) / 57.3 * 1.6)); if (!bl || v > bl.v) bl = { v, x: dx / l, y: dy / l, l }; }
    const L = Math.min(bl.l, 1.05 * q), s0 = .22 * L, f = fit(i, nx[e.b] + bl.x * s0, ny[e.b] + bl.y * s0, nx[e.b] + bl.x * L, ny[e.b] + bl.y * L, 0, .36, gapAt(i)); if (!f || f.area < .1 * q * q) continue;
    f.edge = k; f.f = 1; f.sx = nx[e.b]; f.sy = ny[e.b]; f.k = R(); taken[i] = 1; paint(outline(f), gapAt(i)); out.buds.push(f); }

  // ---- leaves -------------------------------------------------------------------------------------------
  const place = (i, small) => { const q = rad(mx[i], my[i]), gap = gapAt(i), c = []; const ca = lie ? Math.cos(lie.ang(mx[i], my[i])) : 0, sa = lie ? Math.sin(lie.ang(mx[i], my[i])) : 0, sure = lie ? .75 * lie.sure(mx[i], my[i]) : 0, along = (dx, dy, l) => sure ? 1 - sure * (1 - Math.abs(dx * ca + dy * sa) / l) : 1;
    const from = (k, u) => { const e = out.edges[k], p = Math.min(e.pts.length / 2 - 2, (u * (e.pts.length / 2 - 1)) | 0), x = e.pts[2 * p], y = e.pts[2 * p + 1], dx = e.pts[2 * p + 2] - x, dy = e.pts[2 * p + 3] - y, v = u * (e.pts.length / 2 - 1) - p, l = Math.hypot(dx, dy) || 1; return { x: x + dx * v, y: y + dy * v, tx: dx / l, ty: dy / l, k, u, w: (e.wa + (e.wb - e.wa) * u) / 2 }; };
    const B = []; for (const k of edgesOf[i]) for (const u of small ? [.15, .3, .45, .6, .75, .9] : [.2, .5, .8]) B.push(from(k, u)); for (const k of endsOf[i]) B.push({ ...from(k, 1), end: true });
    for (const b of B) { let t1 = null, t2 = null; for (let s = 0; s < RAYS; s++) { const m = room[i * RAYS + s] * .97, x = mx[i] + COS[s] * m, y = my[i] + SIN[s] * m, dx = x - b.x, dy = y - b.y, l = Math.sqrt(dx * dx + dy * dy); if (l < .3 * q) continue;
        const lean = turn(b.tx, b.ty, dx, dy), good = (b.end ? 1 - Math.max(0, lean - 25) / 120 : lean < 20 ? .55 : lean < 100 ? 1 : Math.max(.3, 1 - (lean - 100) / 90)) * along(dx, dy, l), v = (small ? .6 * l + .4 * q : l) * good; if (!t1 || v > t1.v) { t2 = t1; t1 = { v, x, y, good }; } else if (!t2 || v > t2.v) t2 = { v, x, y, good }; } if (t1) c.push([t1.v, b, t1]); if (t2) c.push([t2.v * .95, b, t2]); }
    c.sort((a, b) => b[0] - a[0]); let best = null;
    let tried = 0; for (const [, b, t] of c.slice(0, small ? 14 : 9)) { if (lie && best && ++tried > 4) break; for (const cut of small ? [1, .7, .45] : [1, .8]) { const dx = t.x - b.x, dy = t.y - b.y, full = Math.hypot(dx, dy), l = Math.min(full * cut, lie ? 1.75 * Math.min(rad(b.x, b.y), rad(t.x, t.y)) : 1e9), ux = dx / Math.hypot(dx, dy), uy = dy / Math.hypot(dx, dy), s0 = Math.min(.3 * l, b.w + gap * 1.5 + .04 * l); if (l < .28 * q) continue;
      for (const bend of lie ? straight : bent) { const f = fit(i, b.x + ux * s0, b.y + uy * s0, b.x + ux * l, b.y + uy * l, bend, .5, gap); if (!f) continue; const ratio = f.area / .62 / (f.len * f.len), v = f.area * t.good * Math.min(1, ratio / .34); if (!best || v > best.v) best = { v, f, b }; } } }
    if (lie && best) { const o = best.f; for (const bend of [.07, -.07]) { const f = fit(i, o.x, o.y, o.x + Math.cos(o.a) * o.len, o.y + Math.sin(o.a) * o.len, bend, .5, gap); if (f && f.area > best.f.area) best = { ...best, f }; } }          // a picture has thousands of leaves: bend only the best one
    const least = small ? .045 : .075; if (!best || best.f.area < least * q * q) return false;
    const { f, b } = best; f.edge = b.k; f.f = b.u; f.sx = b.x; f.sy = b.y; f.k = R(); f.small = !!small; paint(outline(f), gap); out.leaves.push(f); return true; };
  for (let i = 0; i < n; i++) if (!taken[i] && place(i, false)) taken[i] = 1;
  const flowerCells = new Set(hs.map(h => h[1])); let left = []; for (let i = 0; i < n; i++) if (!flowerCells.has(i) && (edgesOf[i].length || endsOf[i].length) && spare(i) > .16) left.push(i);
  for (let k = 0; k < 2; k++) left = left.filter(i => place(i, true));
  function spare(i) { let f = 0, a = 0; for (let s = 0; s < RAYS; s += 2) for (const u of [.3, .55, .75, .92]) { const m = room[i * RAYS + s] * u; a += u * room[i * RAYS + s] ** 2; if (ok(i, mx[i] + COS[s] * m, my[i] + SIN[s] * m, 0)) f += u * room[i * RAYS + s] ** 2; } return a ? f / a * carea[i] / rad(mx[i], my[i]) ** 2 : 0; }   // unused room, in cells
  // cells with no vine beside them get a loose leaf along their longest line
  let loose = 0; for (let i = 0; i < n; i++) { if (taken[i] || edgesOf[i].length || !carea[i]) continue; let b = null; for (let s = 0; s < RAYS / 2; s++) { const l = room[i * RAYS + s] + room[i * RAYS + s + RAYS / 2]; if (!b || l > b.l) b = { l, s }; } const a = b.s * TAU / RAYS, p = room[i * RAYS + b.s] * .94, m = room[i * RAYS + b.s + RAYS / 2] * .94, up = Math.sin(a) > 0 ? -1 : 1, g = up > 0 ? [m, p] : [p, m];
    const c = Math.cos(a) * up, s = Math.sin(a) * up, f = fit(i, mx[i] - c * g[0], my[i] - s * g[0], mx[i] + c * g[1], my[i] + s * g[1], 0, .42, gapAt(i)); if (!f || f.area < .05 * rad(mx[i], my[i]) ** 2) continue; f.edge = -1; f.f = 0; f.sx = f.x; f.sy = f.y; f.k = R(); f.loose = true; paint(outline(f), 1); out.leaves.push(f); loose++; }
  out.nodes = { x: Float32Array.from(nx), y: Float32Array.from(ny) }; out.US = US;
  out.stats = { cells: n, area, vines: out.edges.length, trees: roots.length, leaves: out.leaves.length, small: out.leaves.filter(l => l.small).length, loose, buds: out.buds.length, flowers: out.flowers.length };
  return out;
}

// A shape with room for one or two cells: a single leaf.
function lonely(out, sdf, sx, sy, R) { out.nodes = { x: new Float32Array(0), y: new Float32Array(0) }; out.US = [.1, .22, .36, .52, .68, .84];
  sx.forEach((x, i) => { const y = sy[i]; let best = null; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 24, go = s => { let t = 0; while (t < 1e3 && sdf.at(x + s * Math.cos(a) * t, y + s * Math.sin(a) * t) > .5) t += .5; return t; }, p = go(1), m = go(-1); if (!best || p + m > best.l) best = { l: p + m, a, m }; }
    const L = best.l * .9, bx = x - Math.cos(best.a) * best.m * .9, by = y - Math.sin(best.a) * best.m * .9, h = Math.min(.36 * L, sdf.at(x, y) * .8), pr = out.US.map(u => Math.sin(Math.PI * u ** .8) * h); out.leaves.push({ x: bx, y: by, a: best.a, len: L, bend: 0, l: pr, r: pr.map(v => -v), edge: -1, f: 0, sx: bx, sy: by, k: R(), loose: true }); });
  out.stats = { cells: sx.length, vines: 0, trees: 0, leaves: sx.length, small: 0, loose: sx.length, buds: 0, flowers: 0 }; return out; }

function circum(P, a, b, c) { const ax = P[2 * a], ay = P[2 * a + 1], dx = P[2 * b] - ax, dy = P[2 * b + 1] - ay, ex = P[2 * c] - ax, ey = P[2 * c + 1] - ay, bl = dx * dx + dy * dy, cl = ex * ex + ey * ey, d = .5 / (dx * ey - dy * ex); return [ax + (ey * bl - dy * cl) * d, ay + (dx * cl - ex * bl) * d]; }
// Centroids of the first m Voronoi cells of the points Q; NaN where a cell is open.
function centroids(Q, m) { const d = new Delaunator(Q), T = d.triangles, H = d.halfedges, out = new Float64Array(2 * m).fill(NaN), done = new Uint8Array(m), X = new Float64Array(T.length / 3), Y = new Float64Array(T.length / 3);
  for (let t = 0; t < X.length; t++) { const c = circum(Q, T[3 * t], T[3 * t + 1], T[3 * t + 2]); X[t] = c[0]; Y[t] = c[1]; }
  for (let e0 = 0; e0 < T.length; e0++) { const p = T[e0 % 3 === 2 ? e0 - 2 : e0 + 1]; if (p >= m || done[p]) continue; done[p] = 1; let e = e0, A = 0, SX = 0, SY = 0, pt = -1, first = -1; const x0 = Q[2 * p], y0 = Q[2 * p + 1]; let open = false;
    do { const t = (e / 3) | 0; if (first < 0) first = t; if (pt >= 0) acc(pt, t); pt = t; e = H[e % 3 === 2 ? e - 2 : e + 1]; if (e < 0) { open = true; break; } } while (e !== e0);
    if (open) continue; acc(pt, first); if (Math.abs(A) > 1e-9) { out[2 * p] = x0 + SX / (3 * A); out[2 * p + 1] = y0 + SY / (3 * A); }
    function acc(a, b) { const ax = X[a] - x0, ay = Y[a] - y0, bx = X[b] - x0, by = Y[b] - y0, c = ax * by - bx * ay; A += c; SX += (ax + bx) * c; SY += (ay + by) * c; } }
  return out; }

// Natural cubic spline through points, by chord length; the first tangent may be fixed. sp(k) samples piece k.
const STEPS = 8;
function spline(x, y, t0) { const n = x.length, h = []; for (let i = 0; i < n - 1; i++) h.push(Math.max(1e-6, Math.hypot(x[i + 1] - x[i], y[i + 1] - y[i])));
  const solve = (v, s) => { const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);      // second derivatives
    if (s === null) { b[0] = 1; } else { b[0] = 2 * h[0]; c[0] = h[0]; d[0] = 6 * ((v[1] - v[0]) / h[0] - s); } b[n - 1] = 1;
    for (let i = 1; i < n - 1; i++) { a[i] = h[i - 1]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i]; d[i] = 6 * ((v[i + 1] - v[i]) / h[i] - (v[i] - v[i - 1]) / h[i - 1]); }
    for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; d[i] -= m * d[i - 1]; } const M = new Float64Array(n); M[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i]; return M; };
  const mx = solve(x, t0 ? t0[0] : null), my = solve(y, t0 ? t0[1] : null), ev = (v, M, i, t) => { const H = h[i], u = H - t; return M[i] * u * u * u / (6 * H) + M[i + 1] * t * t * t / (6 * H) + (v[i] / H - M[i] * H / 6) * u + (v[i + 1] / H - M[i + 1] * H / 6) * t; }, dv = (v, M, i, t) => { const H = h[i], u = H - t; return -M[i] * u * u / (2 * H) + M[i + 1] * t * t / (2 * H) + (v[i + 1] - v[i]) / H - (M[i + 1] - M[i]) * H / 6; };
  const sp = k => { const o = new Float32Array(2 * (STEPS + 1)); for (let s = 0; s <= STEPS; s++) { const t = h[k] * s / STEPS; o[2 * s] = ev(x, mx, k, t); o[2 * s + 1] = ev(y, my, k, t); } return o; };
  sp.tangent = k => { const i = Math.min(k, n - 2), t = k > n - 2 ? h[n - 2] : 0, a = dv(x, mx, i, t), b = dv(y, my, i, t), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }; return sp; }

// The borders of a frame as rails: how far a point is from the nearest one, where on it the nearest place is, and pieces of it.
function rails(lines, W, H, r) { const ids = new Map(), id = p => { const k = `${p[0].toFixed(2)},${p[1].toFixed(2)}`; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); }, ink = new Uint8Array(W * H), cs = Math.max(4, r / 2), gw = Math.ceil(W / cs) + 1, gh = Math.ceil(H / cs) + 1, grid = new Map(), step = Math.max(1, r / 12);
  const L = lines.map((l, k) => { const s = [0]; for (let i = 1; i < l.pts.length; i++) s.push(s[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1])); return { ...l, s, a: id(l.pts[0]), b: id(l.pts.at(-1)) }; });
  const at = (k, s) => { const l = L[k], S = l.s; let i = 0, j = S.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (S[m] <= s) i = m; else j = m; } const u = clamp((s - S[i]) / (S[j] - S[i] || 1), 0, 1), p = l.pts[i], q = l.pts[j]; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; };
  L.forEach((l, k) => { const e = l.s.at(-1), n = Math.max(1, Math.ceil(e / step)); for (let i = 0; i <= n; i++) { const s = e * i / n, [x, y] = at(k, s), g = (y / cs | 0) * gw + (x / cs | 0); (grid.get(g) || grid.set(g, []).get(g)).push([x, y, k, s]); } for (let s = 0; s <= e; s += .7) { const [x, y] = at(k, s); if (x >= 0 && y >= 0 && x < W && y < H) ink[(y | 0) * W + (x | 0)] = 1; } });
  const snap = (x, y, S, far) => { let best = null, bd = far * far; const m = Math.ceil(far / cs), gx = x / cs | 0, gy = y / cs | 0; for (let j = gy - m; j <= gy + m; j++) for (let i = gx - m; i <= gx + m; i++) { if (i < 0 || i >= gw) continue; for (const q of grid.get(j * gw + i) || []) { const [a, b] = L[q[2]].sides; if (!S.has(a) || !S.has(b)) continue; const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; best = q; } } } return best && { x: best[0], y: best[1], line: best[2], s: best[3] }; };
  return { lines: L, ends: ids.size, dist: distanceTo(ink, W, H), at, snap, dir: (k, s) => { const a = at(k, Math.max(0, s - 1.5)), b = at(k, s + 1.5), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; },
    cut: (k, s0, s1) => { const n = Math.max(STEPS, Math.ceil(Math.abs(s1 - s0) / Math.max(1.5, r / 10))), o = new Float32Array(2 * n + 2); for (let i = 0; i <= n; i++) { const p = at(k, s0 + (s1 - s0) * i / n); o[2 * i] = p[0]; o[2 * i + 1] = p[1]; } return o; } }; }
