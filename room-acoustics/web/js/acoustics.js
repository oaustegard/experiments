// What the page asks of the room simulation: how even the bass is at one place for a speaker at every other place, and
// which room size and wall absorption explain a set of recordings. The method and its settings are those of ../../study
// (study.py, lib.py), which scored them on four measured rooms; test/parity.mjs checks this file against that code.
// Positions are fractions of the room's length and width, because a wrong size then moves them with the walls. Heights are metres.
import { RoomEngine, dftBasis, layout, minRate, reference, room } from "../webgpu-kit/wave.js";
import { inOpening, openLayout } from "./openings.js";

export const LOW = 30, HIGH = 150, SECONDS = 0.8, ABSORB = 0.03;
export const BANDS = Array.from({ length: 70 }, (_, i) => 20 * 2 ** (i / 24)).filter((f) => f >= LOW && f <= HIGH);   // 24 per octave
export const FREQS = Array.from({ length: 191 }, (_, i) => 26.25 + 0.75 * i);                                         // Hz, simulated and recorded alike
const K = BANDS.length, F = FREQS.length;

// ---- curves --------------------------------------------------------------------------------------------------------
const windows = {};
function bandWindow(frac) {      // triangular bands of 1/frac octave to each side, on FREQS
  return windows[frac] ??= BANDS.map((c) => {
    const w = FREQS.map((f) => Math.max(0, 1 - Math.abs(Math.log2(f / c)) * frac)), a = w.findIndex((v) => v > 0), b = w.findLastIndex((v) => v > 0), s = w.reduce((x, y) => x + y, 0);
    return { a, w: Float64Array.from(w.slice(a, b + 1), (v) => v / s) };
  });
}
/** power: Float32Array [place][FREQS] -> level in dB, Float64Array [place][BANDS] */
export function levels(power, places, frac) {
  const W = bandWindow(frac), out = new Float64Array(places * K);
  for (let p = 0; p < places; p++) for (let k = 0; k < K; k++) { const { a, w } = W[k]; let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * power[p * F + a + i]; out[p * K + k] = 10 * Math.log10(s + 1e-30); }
  return out;
}
const POLY = BANDS.map((f) => { const x = Math.log2(f / 67) / 1.2; return [1, x, x * x, x * x * x]; });
export function solve(A, b) {    // Gauss with pivoting, for the small systems here
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** The smooth curve (a cubic in log frequency) that a set of places has in common: the speaker's and microphone's own response. */
export function common(D, rows, weight) {
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0];
  for (const r of rows) for (let k = 0; k < K; k++) {
    const w = weight ? weight[r * K + k] : 1; if (!w) continue;
    for (let i = 0; i < 4; i++) { b[i] += w * POLY[k][i] * D[r * K + k]; for (let j = 0; j < 4; j++) A[i][j] += w * POLY[k][i] * POLY[k][j]; }
  }
  for (let i = 0; i < 4; i++) A[i][i] += 1e-9;
  const c = solve(A, b); return Float64Array.from(POLY, (p) => p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] * c[3]);
}
/** Unevenness: the standard deviation of a curve in dB after the common curve is taken out. */
export function unevenness(D, row, curve, weight) {
  let n = 0, m = 0, s = 0;
  for (let k = 0; k < K; k++) { const w = weight ? weight[row * K + k] : 1, v = D[row * K + k] - curve[k]; n += w; m += w * v; }
  m /= n; for (let k = 0; k < K; k++) { const w = weight ? weight[row * K + k] : 1; s += w * (D[row * K + k] - curve[k] - m) ** 2; }
  return Math.sqrt(s / n);
}
export function correlation(a, b, w) {
  let n = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { const v = w ? w[i] : 1; n += v; x += v * a[i]; y += v * b[i]; } x /= n; y /= n;
  let p = 0, q = 0, r = 0; for (let i = 0; i < a.length; i++) { const v = w ? w[i] : 1; p += v * (a[i] - x) * (b[i] - y); q += v * (a[i] - x) ** 2; r += v * (b[i] - y) ** 2; } return p / Math.sqrt(q * r || 1);
}

// ---- simulation ----------------------------------------------------------------------------------------------------
export function cells(L) {       // 18 cm cells, larger in a large room so that it stays quick
  const area = L[0] * L[1], h = area < 40 ? 0.18 : area < 70 ? 0.2 : area < 130 ? 0.22 : 0.22 * Math.sqrt(area / 130); return L.map((v) => Math.max(8, Math.round(v / h)));
}
const walls = (g) => [g[0], g[0], g[1], g[1], g[2], g[2]], bases = new Map();
function basisFor(fs, steps) {
  const key = `${fs.toFixed(6)}/${steps}`; if (!bases.has(key)) { if (bases.size > 3) bases.clear(); bases.set(key, dftBasis({ fs, steps, freqs: FREQS })); } return bases.get(key);
}
export class Simulator {
  /** device: a GPUDevice, or null to run the same scheme on the CPU */
  constructor(device) { this.device = device; this.kind = device ? "gpu" : "cpu"; }
  /** cases: [{ L, gam: [3], src: [x, y, z], rec: [[x, y, z]] }] in metres, sharing n and fs. Returns the complex response
   *  [case][place][FREQS][re, im]. openings: [{ wall, u, width, height }], cut into the grid at the size L0. */
  async response(n, fs, cases, { onCase, openings, L0 = cases[0].L } = {}) {
    const holed = openings?.length > 0, lay = holed ? openLayout(n, L0, openings) : layout(n), steps = Math.floor(SECONDS * fs), basis = basisFor(fs, steps), R = cases[0].rec.length;
    const rooms = cases.map((c) => { if (!holed) return room(lay, { L: c.L, gam: walls(c.gam), fs, src: c.src, rec: c.rec }); const h = c.L.map((v, a) => v / n[a]), at = (p) => p.map((v, a) => v + lay.shift[a] * h[a]); return room(lay, { L: lay.n.map((v, a) => v * h[a]), gam: Array(6).fill(0), solidGam: lay.gam(c.gam), fs, src: at(c.src), rec: c.rec.map(at) }); });
    const out = new Float32Array(cases.length * R * F * 2);
    if (this.device) {
      const most = Math.max(1, Math.floor(6e5 / (lay.dims[0] * lay.dims[1] * lay.dims[2])));     // cells per batch: keeps one submission short on a phone
      for (let a = 0; a < rooms.length; a += most) {
        const part = rooms.slice(a, a + most), e = await RoomEngine.create(this.device, { dims: lay.dims, code: lay.code, rooms: part, wg: [16, 4, 4] });
        const H = await e.spectrum(basis); e.destroy();
        out.set(H.subarray(0, part.length * R * F * 2), a * R * F * 2); onCase?.(Math.min(rooms.length, a + most), rooms.length);
      }
      return out;
    }
    const re = new Float64Array(R), im = new Float64Array(R);
    for (let c = 0; c < rooms.length; c++) {
      const y = reference(lay, rooms[c], steps);
      for (let f = 0; f < F; f++) {
        re.fill(0); im.fill(0);
        for (let s = 0; s < steps; s++) { const u = basis.data[s * basis.width + 2 * f], v = basis.data[s * basis.width + 2 * f + 1]; for (let r = 0, o = s * R; r < R; r++, o++) { re[r] += u * y[o]; im[r] += v * y[o]; } }
        for (let r = 0; r < R; r++) { out[((c * R + r) * F + f) * 2] = re[r]; out[((c * R + r) * F + f) * 2 + 1] = im[r]; }
      }
      onCase?.(c + 1, rooms.length); if (typeof document === "undefined") await 0;
    }
    return out;
  }
}

/** |sum of rows|^2 at FREQS: speakers that play the same bass add up as complex numbers. sets: [[row, ...]] of a response */
export function together(H, sets) {
  const out = new Float32Array(sets.length * F);
  sets.forEach((set, i) => { for (let f = 0; f < F; f++) { let a = 0, b = 0; for (const r of set) { a += H[(r * F + f) * 2]; b += H[(r * F + f) * 2 + 1]; } out[i * F + f] = a * a + b * b; } }); return out;
}

// ---- the map -------------------------------------------------------------------------------------------------------
const clampTo = (v, a, b) => Math.min(b, Math.max(a, v)), under = (z, L) => Math.min(z, L[2] - 0.05), gapOf = (p, q, L) => Math.hypot((p[0] - q[0]) * L[0], (p[1] - q[1]) * L[1]);
/** walls: 0 top (y = 0), 1 right, 2 bottom, 3 left; `along` runs from the left or the top, in metres */
export const wallLength = (w, L) => (w % 2 ? L[1] : L[0]);
export function onWall(w, along, off, L) { const u = along / wallLength(w, L); return w === 0 ? [u, off / L[1]] : w === 1 ? [1 - off / L[0], u] : w === 2 ? [u, 1 - off / L[1]] : [off / L[0], u]; }
/** the nearest wall to a point, and how far along it the point is */
export function toWall([x, y], L) { const d = [y * L[1], (1 - x) * L[0], (1 - y) * L[1], x * L[0]], w = d.indexOf(Math.min(...d)); return { wall: w, along: (w % 2 ? y : x) * wallLength(w, L) }; }
export const BESIDE = 0.4;            // metres to either side of a piece of furniture where a speaker can stand
export const DEPTH = 0.45;            // metres: how deep the furniture and the coloured band along the walls are drawn
/** A piece of furniture is { wall, u, width } against a wall, u being its middle as a fraction of the wall, or { wall: -1, at: [x, y], turn, width }
 *  anywhere on the floor, its length running along x, or along y if turned. Its middle, and which axis it runs along: */
export const pieceAt = (p, L) => (p.wall < 0 ? p.at : onWall(p.wall, p.u * wallLength(p.wall, L), DEPTH / 2, L));
export const runs = (p) => (p.wall < 0 ? (p.turn ? 1 : 0) : p.wall % 2);
/** the line of a free-standing piece on which speakers stand, on it and beside it: metres along its axis */
export function lineOf(p, L) { const a = runs(p), c = p.at[a] * L[a], r = p.width / 2 + BESIDE; return { a, lo: Math.max(0.15, c - r), hi: Math.min(L[a] - 0.15, c + r), point: (m) => (a ? [p.at[0], m / L[1]] : [m / L[0], p.at[1]]) }; }
/** the nearest place where a speaker can stand: along a wall, `off` metres from it, or on the line of a free-standing piece */
export function standAt(p, L, off, pieces) {
  const t = toWall(p, L), n = wallLength(t.wall, L), all = [onWall(t.wall, clampTo(t.along, 0.15, n - 0.15), off, L)];
  for (const q of pieces ?? []) if (q.wall < 0) { const l = lineOf(q, L); all.push(l.point(clampTo(p[l.a] * L[l.a], l.lo, Math.max(l.lo, l.hi)))); }
  return all.reduce((a, b) => (gapOf(b, p, L) < gapOf(a, p, L) ? b : a));
}
const covers = (q, p, L, more) => { const c = pieceAt(q, L), a = runs(q); return Math.abs(p[a] - c[a]) * L[a] < q.width / 2 + more && Math.abs(p[1 - a] - c[1 - a]) * L[1 - a] < DEPTH / 2 + more; };
const allowed = (pieces, w, s, L) => !pieces?.length || pieces.some((p) => p.wall === w && Math.abs(s - p.u * wallLength(w, L)) <= p.width / 2 + BESIDE);
/** Can two places serve as a stereo pair? On one wall, 1 to 3.2 m apart, about equally far from the seat, and 25 to 80 degrees apart seen from it. */
export function pairFits(p, q, seat, L) {
  const a = [(p[0] - seat[0]) * L[0], (p[1] - seat[1]) * L[1]], b = [(q[0] - seat[0]) * L[0], (q[1] - seat[1]) * L[1]], m = Math.hypot(...a), n = Math.hypot(...b), s = gapOf(p, q, L), deg = Math.acos(clampTo((a[0] * b[0] + a[1] * b[1]) / (m * n || 1), -1, 1)) * 180 / Math.PI;
  return s >= 1 && s <= 3.2 && Math.abs(m - n) < 0.35 && deg >= 25 && deg <= 80 && Math.min(m, n) > 0.8;
}
/**
 * How even the bass is at the seat for every place to choose from. One run covers them all: swapping a speaker and a listener leaves
 * the response between them unchanged, so the sound starts at whichever side stays put.
 *   kind  "pair" or "one": places against the walls, `off` metres from them; "sub": anywhere on the floor
 *   find  "speaker", or "seat": the speakers stay and the seat moves over the floor
 * seat [x, y] and speakers [[x, y], ...] are fractions of the floor; ear and stand are heights in metres. pieces: speakers go on or beside
 *   them and a subwoofer does not go where they are. openings: [{ wall, u, width, height }]; nothing goes in front of one.
 */
export async function placementMap(sim, { L, gam = [ABSORB, ABSORB, ABSORB], kind, find, seat, speakers, ear, stand, off = 0.25, pieces, openings }) {
  const n = cells(L), fs = minRate(n, L), at3 = (p, z) => [p[0] * L[0], p[1] * L[1], under(z, L)], finish = (map, D, spots) => { const pool = spots.length ? spots : [...Array(D.length / K).keys()], curve = common(D, pool), score = Float64Array.from({ length: D.length / K }, (_, i) => unevenness(D, i, curve)); return { ...map, L, kind, find, spots, curve, score, sorted: pool.map((i) => score[i]).sort((a, b) => a - b) }; };
  if (find === "speaker" && kind !== "sub") {
    const step = sim.device ? 0.1 : 0.15, spaced = (lo, hi, least) => { const m = Math.max(least, Math.round((hi - lo) / step)); return Array.from({ length: m + 1 }, (_, i) => lo + (hi - lo) * i / m); };
    // the places: along the four walls, and along each free-standing piece. A pair stands on one such line.
    const lines = [0, 1, 2, 3].map((w) => ({ wall: w, a: w % 2, list: spaced(0.15, wallLength(w, L) - 0.15, 4), point: (m) => onWall(w, m, off, L) })).concat((pieces ?? []).filter((p) => p.wall < 0).map((p) => { const l = lineOf(p, L); return { ...l, wall: -1, across: p.at[1 - l.a] * L[1 - l.a], list: spaced(l.lo, Math.max(l.lo + 0.1, l.hi), 2) }; }));
    const rows = lines.flatMap((l, line) => l.list.map((along) => { const at = l.point(along); return { line, wall: l.wall, along, at, blocked: inOpening(at, openings, L, Math.max(0.7, off + 0.05)), open: l.wall < 0 || allowed(pieces, l.wall, along, L) }; })), H = await sim.response(n, fs, [{ L, gam, src: at3(seat, ear), rec: rows.map((r) => at3(r.at, stand)) }], { openings });
    const sets = kind === "one" ? rows.map((_, i) => [i]) : rows.flatMap((r, i) => (r.blocked ? [] : rows.slice(i + 1).flatMap((q, j) => (q.line === r.line && !q.blocked && pairFits(r.at, q.at, seat, L) ? [[i, i + 1 + j]] : [])))), all = sets.length ? sets : rows.map((_, i) => [i]);
    const out = finish({ type: "wall", rows, lines: lines.map(({ wall, a, across }) => ({ wall, a, across })), sets: all, H, none: !sets.length }, levels(together(H, all), all.length, 6), all.map((_, i) => i).filter((i) => (kind === "pair" || gapOf(rows[i].at, seat, L) > 0.8) && all[i].every((r) => !rows[r].blocked)));
    out.free = out.none ? [] : out.spots.filter((i) => all[i].every((r) => rows[r].open));
    // what the ribbon along the walls shows: the place itself, or the best pair with a speaker there
    out.ribbon = rows.map(() => Infinity); (out.none ? [] : all).forEach((set, i) => set.forEach((r) => { if (!rows[r].blocked) out.ribbon[r] = Math.min(out.ribbon[r], out.score[i]); })); return out;
  }
  const step = sim.device ? 0.17 : 0.26, nx = clampTo(Math.round(L[0] / step) + 1, 12, 56), ny = clampTo(Math.round(L[1] / step) + 1, 12, 56), at = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) at.push([i / (nx - 1), j / (ny - 1)]);
  const fromSeat = find === "speaker", still = fromSeat ? [at3(seat, ear)] : speakers.map((p) => at3(p, stand)), rec = at.map((p) => at3(p, fromSeat ? stand : ear)), H = await sim.response(n, fs, still.map((src) => ({ L, gam, src, rec })), { openings });
  const edge = (p) => Math.min(p[0] * L[0], (1 - p[0]) * L[0], p[1] * L[1], (1 - p[1]) * L[1]), hubs = fromSeat ? [seat] : speakers, N = at.length, spots = at.map((_, i) => i).filter((i) => edge(at[i]) > (fromSeat ? 0.12 : 0.4) && hubs.every((q) => gapOf(at[i], q, L) > (fromSeat ? 0.8 : 1.2)) && !inOpening(at[i], openings, L) && !(fromSeat && pieces?.some((q) => covers(q, at[i], L, 0.15))));
  const facing = speakers?.length === 2 && !fromSeat ? spots.filter((i) => pairFits(speakers[0], speakers[1], at[i], L)) : [];      // a seat for a pair faces it
  const out = finish({ type: "floor", nx, ny }, levels(together(H, at.map((_, i) => still.map((__, s) => s * N + i))), N, 6), spots); out.free = facing.length ? facing : out.spots; return out;
}
/** the map's value for a placement: [[x, y]] or, for a pair, [[x, y], [x, y]] */
export function mapAt(map, places) {
  if (map.type === "wall") {
    const near = places.map((p) => map.rows.reduce((b, r, i) => (gapOf(r.at, p, map.L) < gapOf(map.rows[b].at, p, map.L) ? i : b), 0)); return unevenness(levels(together(map.H, [near]), 1, 6), 0, map.curve);
  }
  const [x, y] = places[0], u = clampTo(x * (map.nx - 1), 0, map.nx - 1.001), v = clampTo(y * (map.ny - 1), 0, map.ny - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = (p, q) => map.score[q * map.nx + p];
  return (1 - a) * (1 - b) * s(i, j) + a * (1 - b) * s(i + 1, j) + (1 - a) * b * s(i, j + 1) + a * b * s(i + 1, j + 1);
}
/** the share of the places to choose from that are less even than this value */
export const beats = (map, v) => { let k = 0; while (k < map.sorted.length && map.sorted[k] <= v) k++; return 1 - k / map.sorted.length; };
/** the best places, far enough from each other and from those in `taken`: [{ at: [[x, y], ...], score }] */
export function suggest(map, count = 5, { taken = [] } = {}) {
  const { L, nx, ny } = map, gap = map.type === "floor" ? 0.8 : 0.5, out = [], place = (i) => (map.type === "wall" ? map.sets[i].map((r) => map.rows[r].at) : [[(i % nx) / (nx - 1), Math.floor(i / nx) / (ny - 1)]]), apart = (a, b) => a.reduce((s, p, i) => s + gapOf(p, b[i] ?? b[0], L), 0);
  for (const i of [...map.free].sort((a, b) => map.score[a] - map.score[b])) { const p = place(i); if (out.length < count && [...out.map((o) => o.at), ...taken].every((q) => apart(p, q) >= gap - 1e-9)) out.push({ at: p, score: map.score[i] }); if (out.length >= count) break; }
  return out;
}

// ---- recordings, simulated ------------------------------------------------------------------------------------------
/** power at FREQS of every take in every room: takes [{ sources: [[x, y, z], ...], phone: [x, y, z] }], rooms [{ L, gam }] */
async function hear(sim, n, fs, takes, rooms, { openings, L0, onCase } = {}) {
  const list = (all) => { const m = new Map(); for (const p of all) if (!m.has(p.join())) m.set(p.join(), p); return [...m.values()]; }, S = list(takes.flatMap((t) => t.sources)), Q = list(takes.map((t) => t.phone)), swap = Q.length < S.length, from = swap ? Q : S, to = swap ? S : Q, id = (l, p) => l.findIndex((q) => q.join() === p.join());
  const put = (p, L) => [p[0] * L[0], p[1] * L[1], under(p[2], L)], H = await sim.response(n, fs, rooms.flatMap(({ L, gam }) => from.map((p) => ({ L, gam, src: put(p, L), rec: to.map((q) => put(q, L)) }))), { openings, L0, onCase: onCase && ((k) => onCase(k / from.length)) });
  return together(H, rooms.flatMap((_, r) => takes.map((t) => t.sources.map((s) => (r * from.length + id(from, swap ? t.phone : s)) * to.length + id(to, swap ? s : t.phone)))));
}

// ---- fitting the room to recordings --------------------------------------------------------------------------------
/** How sure the page is of a size, one standard deviation: an error shared by the axes (`scale`, per axis or one number) and one of each axis's own. */
export const TRUST = { tape: { scale: 0.005, axis: [0.015, 0.015, 0.015] }, photo: { scale: 0.02, axis: [0.04, 0.09, 0.03] }, guess: { scale: [0.08, 0.08, 0], axis: [0.08, 0.08, 0.02] } };   // recordings give the floor well and the ceiling badly (test/correct.mjs)
/**
 * Find the length, width, height and one absorption value per pair of walls that explain the recordings.
 * takes: [{ sources: [[x, y, z], ...], phone: [x, y, z], power: [FREQS], weight?: [BANDS] }]. Levenberg-Marquardt from several room sizes.
 */
export async function fitRoom(sim, { L0, trust = TRUST.photo, takes, sigma = 5, starts = [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15], rounds = 7, openings, onProgress }) {
  const share = Array.isArray(trust.scale) ? trust.scale : Array(3).fill(trust.scale), wide = Math.max(...share), T = takes.length, n = cells(L0), reach = Math.min(0.3, 3.5 * Math.hypot(wide, Math.max(...trust.axis))), fs = minRate(n, L0.map((v) => v * Math.exp(-reach)));
  const all = new Float32Array(T * F); takes.forEach((t, i) => all.set(t.power, i * F)); const D = levels(all, T, 12), rows = takes.map((_, i) => i);
  const weight = new Float64Array(T * K).fill(1); takes.forEach((t, i) => t.weight && weight.set(t.weight, i * K));
  const mu = [...L0.map(Math.log), ...Array(3).fill(Math.log(ABSORB))], keep = Math.sqrt(1 / 6);   // the model's error is alike at neighbouring frequencies: count 1 point in 6
  const cov = [0, 1, 2].map((i) => [0, 1, 2].map((j) => share[i] * share[j] + (i === j ? trust.axis[i] ** 2 : 0))), chol = upperRoot(inverse(cov));
  let done = 0; const total = starts.length + 3 * rounds * 9;
  const residuals = async (thetas) => {     // each: T * K data terms, then 6 for the prior
    const M = await hear(sim, n, fs, takes, thetas.map((th) => ({ L: th.slice(0, 3).map(Math.exp), gam: th.slice(3).map(Math.exp) })), { openings, L0, onCase: sim.device ? null : (k) => onProgress?.(Math.min(0.99, (done + k) / total)) }); done += thetas.length; onProgress?.(Math.min(0.99, done / total));
    return thetas.map((th, a) => {
      const E = levels(M.subarray(a * T * F, (a + 1) * T * F), T, 12); for (let i = 0; i < E.length; i++) E[i] -= D[i]; const c = common(E, rows, weight), r = new Float64Array(T * K + 6);
      for (let i = 0; i < T; i++) for (let k = 0; k < K; k++) { const e = (E[i * K + k] - c[k]) / sigma; r[i * K + k] = keep * Math.sqrt(weight[i * K + k]) * Math.sign(e) * Math.sqrt(2 * (Math.sqrt(1 + e * e) - 1)); }
      const d = th.map((v, i) => v - mu[i]); for (let i = 0; i < 3; i++) { r[T * K + i] = chol[i][0] * d[0] + chol[i][1] * d[1] + chol[i][2] * d[2]; r[T * K + 3 + i] = d[3 + i] / 0.8; } return r;
    });
  };
  const cost = (r) => r.reduce((s, v) => s + v * v, 0), spread = Math.hypot(wide, Math.max(...trust.axis)), use = starts.filter((d) => Math.abs(d) < 2.5 * spread && Math.abs(d) < reach);
  const first = await residuals(use.map((d) => mu.map((v, i) => (i < 3 ? v + d * share[i] / wide : v)))), order = use.map((d, i) => ({ d, r: first[i], c: cost(first[i]) })).sort((a, b) => a.c - b.c).slice(0, 3);
  const runs = order.map(({ d, r, c }) => ({ th: mu.map((v, i) => (i < 3 ? v + d * share[i] / wide : v)), r, c, lam: 1, live: true })), H = [0.01, 0.01, 0.01, 0.15, 0.15, 0.15];
  for (let it = 0; it < rounds; it++) {
    const live = runs.filter((q) => q.live); if (!live.length) break;
    const slopes = await residuals(live.flatMap((q) => H.map((h, j) => q.th.map((v, i) => (i === j ? v + h : v)))));
    const tries = live.flatMap((q, a) => {
      const J = H.map((h, j) => slopes[a * 6 + j].map((v, i) => (v - q.r[i]) / h)), A = J.map((x) => J.map((y) => x.reduce((s, v, i) => s + v * y[i], 0))), g = J.map((x) => x.reduce((s, v, i) => s + v * q.r[i], 0));
      return [1, 4, 16].map((m) => { const st = solve(A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + q.lam * m) : v))), g); return q.th.map((v, i) => { const s = Math.max(i < 3 ? -0.05 : -0.8, Math.min(i < 3 ? 0.05 : 0.8, -st[i])); return i < 3 ? Math.max(mu[i] - reach, Math.min(mu[i] + reach, v + s)) : v + s; }); });
    });
    const res = await residuals(tries);
    live.forEach((q, a) => {
      const k = [0, 1, 2].find((m) => cost(res[a * 3 + m]) < q.c); if (k === undefined) { q.live = false; return; }
      const c = cost(res[a * 3 + k]), gain = q.c - c; Object.assign(q, { th: tries[a * 3 + k], r: res[a * 3 + k], c, lam: (q.lam * 4 ** k) / 3 }); if (gain < 0.02) q.live = false;
    });
  }
  const best = runs.reduce((a, b) => (b.c < a.c ? b : a)); onProgress?.(1);
  return { L: best.th.slice(0, 3).map(Math.exp), gam: best.th.slice(3).map(Math.exp), cost: best.c };
}
function inverse(A) { const n = A.length, cols = A.map((_, j) => solve(A, A.map((__, i) => (i === j ? 1 : 0)))); return A.map((_, i) => Array.from({ length: n }, (__, j) => cols[j][i])); }
function upperRoot(A) {          // U with U^T U = A
  const n = A.length, U = A.map((r) => r.map(() => 0));
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { let s = A[i][j]; for (let k = 0; k < i; k++) s -= U[k][i] * U[k][j]; U[i][j] = i === j ? Math.sqrt(s) : s / U[i][i]; } return U;
}

// ---- judging recordings ---------------------------------------------------------------------------------------------
/**
 * What the recordings say about their places. The speaker's and phone's own response is what recordings and simulation differ by,
 * smoothly and in the same way at every place; the map's curve then puts the scores on the map's scale.
 */
export async function judge(sim, { L, gam, takes, map, openings }) {
  const T = takes.length, n = cells(L), fs = minRate(n, L), rows = takes.map((_, i) => i);
  const P = await hear(sim, n, fs, takes, [{ L, gam }], { openings }), A = new Float32Array(T * F); takes.forEach((t, i) => A.set(t.power, i * F));
  const weight = new Float64Array(T * K).fill(1); takes.forEach((t, i) => t.weight && weight.set(t.weight, i * K));
  const out = {}; for (const frac of [6, 12]) {
    const M = levels(P, T, frac), D = levels(A, T, frac), E = D.map((v, i) => v - M[i]), own = common(E, rows, weight), base = map ? map.curve : common(M, rows);
    out[frac] = rows.map((i) => ({ measured: Array.from({ length: K }, (_, k) => D[i * K + k] - own[k] - base[k]), modelled: Array.from({ length: K }, (_, k) => M[i * K + k] - base[k]), weight: Array.from(weight.subarray(i * K, (i + 1) * K)) }));
  }
  const zero = new Float64Array(K);
  return rows.map((i) => ({ score: unevenness(out[6][i].measured, 0, zero, out[6][i].weight), agree: correlation(out[12][i].measured, out[12][i].modelled, out[12][i].weight), measured: out[6][i].measured, modelled: out[6][i].modelled, weight: out[6][i].weight }));
}
