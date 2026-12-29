// Doorways and other openings: the room's grid of air cells, with a hole in the wall and some of the space behind it added.
// Walls are 0 top (y = 0), 1 right, 2 bottom, 3 left, as on the plan.
//
// Bass reaching an opening is partly sent back and partly lost to the other side, more so the wider the opening. A block of air behind it, whose
// far sides let the sound go, gives both. The page asks nothing about that space: a wrong guess at its size does more harm than none (test/openings.mjs).

/** What is simulated behind an opening. across, deep: metres; walls: how much the far sides absorb (rho c / Z; 1 = a wave that meets one head-on does not come back). */
const behindOf = (o) => ({ across: o.width + 2, deep: 1.5, walls: 1 });
const ROOM = [2, 3, 4], BEYOND = 5;     // face codes of wave.js: 0 air, 1 the grid's own edge, 2 + m a wall of material m

/**
 * n: the room's cells per axis; L: its size in metres; openings: [{ wall, u, width, height, behind? }], u being the middle as a fraction of the wall.
 * Returns a cell layout as wave.js `layout` does, with `shift`, the cells before the room on each axis, and `gam`, which turns the room's
 * three absorption values into the list `room` of wave.js expects as solidGam.
 */
export function openLayout(n, L, openings) {
  const h = L.map((v, a) => v / n[a]), holes = openings.map((o) => {
    const v = o.wall % 2, a = v ? 1 : 0, far = o.wall === 1 || o.wall === 2, b = o.behind ?? behindOf(o), count = (m, ax, least = 1) => Math.max(least, Math.round(m / h[ax]));
    const wide = Math.min(n[a], count(o.width, a)), from = Math.max(0, Math.min(n[a] - wide, Math.round(o.u * n[a] - wide / 2))), across = Math.max(wide, count(b.across, a)), left = from - Math.round((across - wide) / 2), deep = count(b.deep, 1 - a, 2);
    return { a, far, from, to: from + wide, top: Math.min(n[2], count(o.height, 2)), left, right: left + across, deep, walls: b.walls };
  });
  const lo = [0, 0, 0], hi = [...n];
  for (const q of holes) { const d = 1 - q.a; lo[q.a] = Math.min(lo[q.a], q.left); hi[q.a] = Math.max(hi[q.a], q.right); if (q.far) hi[d] = Math.max(hi[d], n[d] + 1 + q.deep); else lo[d] = Math.min(lo[d], -1 - q.deep); }
  const size = hi.map((v, a) => v - lo[a]), dims = size.map((v) => v + 2), [nx, ny, nz] = dims, N = nx * ny * nz, kind = new Int8Array(N).fill(-1), at = (x, y, z) => ((x - lo[0] + 1) * ny + y - lo[1] + 1) * nz + z - lo[2] + 1;   // kind: -1 solid, 0 the room, 1 + i behind opening i
  const fill = (x0, x1, y0, y1, z1, v) => { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = 0; z < z1; z++) kind[at(x, y, z)] = v; };
  holes.forEach((q, i) => {
    const wall = q.far ? n[1 - q.a] : -1, d0 = q.far ? wall + 1 : wall - q.deep, d1 = q.far ? wall + 1 + q.deep : wall;
    if (q.a === 0) { fill(q.left, q.right, d0, d1, n[2], i + 1); fill(q.from, q.to, wall, wall + 1, q.top, i + 1); } else { fill(d0, d1, q.left, q.right, n[2], i + 1); fill(wall, wall + 1, q.from, q.to, q.top, i + 1); }
  });
  fill(0, n[0], 0, n[1], n[2], 0);
  const keys = new Map(), code = new Uint8Array(N), faces = [null], step = [ny * nz, nz, 1], mats = [...new Set(holes.map((q) => q.walls))], matOf = holes.map((q) => mats.indexOf(q.walls));      // one material per absorption, so that any number of openings fits the table
  for (let i = 0; i < N; i++) {
    if (kind[i] < 0) continue; const f = [];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) f.push(kind[i + s * step[a]] >= 0 ? 0 : kind[i] === 0 ? ROOM[a] : BEYOND + (a === 2 && holes[kind[i] - 1].walls === 1 && s < 0 ? mats.length : matOf[kind[i] - 1]));   // behind an opening to the outdoors there is still a floor
    const key = f.join(); if (!keys.has(key)) { keys.set(key, faces.length); faces.push(f); } code[i] = keys.get(key);
  }
  if (faces.length > 128) throw new Error("too many different openings");
  return { dims, n: size, solids: [], code, faces, shift: lo.map((v) => -v), gam: (g) => [...g, ...mats, 0.03] };
}

/** Is a place in the way: in an opening, or within `deep` metres in front of it? p is a fraction of the floor. */
export function inOpening(p, openings, L, deep = 0.7) {
  return !!openings?.some((o) => { const v = o.wall % 2, len = L[v ? 1 : 0], along = p[v ? 1 : 0] * len, d = (o.wall === 1 || o.wall === 2 ? 1 - p[v ? 0 : 1] : p[v ? 0 : 1]) * L[v ? 0 : 1]; return d < deep && Math.abs(along - o.u * len) < o.width / 2 + 0.1; });
}
