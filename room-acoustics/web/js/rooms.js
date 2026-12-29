// The rooms kept on this device: one entry in localStorage per room, holding everything entered and recorded for it.
//   bass-map:room:ID  a room      bass-map:open  the ID of the one shown      bass-map:2  the only room, as builds before 2026-12-29-c kept it
import { BANDS, FREQS } from "./acoustics.js";
import { WIDE } from "./sound.js";
const ROOM = "bass-map:room:", OPEN = "bass-map:open", OLD = "bass-map:2";

const START = {
  size: [4, 5.2, 2.5], trust: "tape", error: null, fitted: null, kind: "pair", find: "speaker", ear: 1.1, stand: { pair: 0.8, one: 0.8, sub: 0.2 }, off: 0.25, takes: [], tune: [],
  seat: [0.45, 0.7], at: { pair: [[0.22, 0.05], [0.78, 0.05]], one: [[0.5, 0.05]], sub: [[0.12, 0.09]] }, pieces: [{ wall: 0, u: 0.5, width: 1.8 }], openings: [],      // u: the middle as a fraction of the wall; acoustics.js says more
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const newRoom = (name, unit) => ({ ...START, id: newId(), name, unit, made: Date.now() });

// ---- checking what comes from storage or a file: anything out of place falls back to the starting value -----------------
const num = (v, a, b) => typeof v === "number" && v >= a && v <= b, nums = (v, n, a = -1e30, b = 1e30) => Array.isArray(v) && v.length === n && v.every((x) => num(x, a, b)), spot = (v) => nums(v, 2, 0, 1), one = (v, list) => list.includes(v), text = (v, n) => typeof v === "string" && v.length <= n;
const size = (v) => Array.isArray(v) && v.length === 3 && num(v[0], 1, 20) && num(v[1], 1, 20) && num(v[2], 1, 8), many = (v, most, f) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && f(x)).slice(0, most) : null), KIND = ["pair", "one", "sub"];
const points = (v) => Array.isArray(v) && v.length > 0 && v.length <= 2 && v.every((p) => nums(p, 3, 0, 20)), sound = (t) => nums(t.power, FREQS.length, 0) && nums(t.wide, WIDE.length, 0) && nums(t.weight, BANDS.length, 0, 1) && one(t.kind, KIND) && size(t.size);
const CHECK = {
  unit: (v) => one(v, ["m", "ft"]), size, trust: (v) => one(v, ["tape", "guess", "photo"]), error: (v) => nums(v, 3, 0, 1), kind: (v) => one(v, KIND), find: (v) => one(v, ["speaker", "seat"]), ear: (v) => num(v, 0.1, 3), off: (v) => num(v, 0.05, 1), seat: spot, made: (v) => num(v, 0, 1e15),
  stand: (v) => v && KIND.every((k) => num(v[k], 0.02, 3)), at: (v) => v && nums(v.pair?.map?.((p) => spot(p) ? 1 : 0), 2, 1, 1) && spot(v.one?.[0]) && spot(v.sub?.[0]),
  fitted: (v) => v && size(v.L) && nums(v.gam, 3, 0, 10) && nums(v.agree, 2, -1, 1) && num(v.count, 1, 1e4) && text(v.key, 1e5),
};
/** A complete room from whatever was read, or null if it is no room at all. */
export function clean(q) {
  if (!q || typeof q !== "object" || !size(q.size)) return null;
  const r = { ...START, id: text(q.id, 40) && /^\w+$/.test(q.id) ? q.id : newId(), name: text(q.name, 60) ? q.name : "", unit: "m", made: Date.now() };
  for (const k in CHECK) if (q[k] != null && CHECK[k](q[k])) r[k] = q[k];
  r.pieces = many(q.pieces, 30, (p) => num(p.width, 0.1, 20) && (one(p.wall, [0, 1, 2, 3]) ? num(p.u, 0, 1) : p.wall === -1 && spot(p.at))) ?? START.pieces;
  r.openings = many(q.openings, 30, (o) => one(o.wall, [0, 1, 2, 3]) && num(o.u, 0, 1) && num(o.width, 0.1, 20) && num(o.height, 0.1, 8)) ?? [];
  r.takes = many(q.takes, 500, (t) => sound(t) && text(t.id, 10) && text(t.plan, 400) && num(t.n, 0, 1e15) && Array.isArray(t.at) && t.at.length > 0 && t.at.length <= 2 && t.at.every(spot) && points(t.sources) && nums(t.phone, 3, 0, 20)) ?? [];
  r.tune = many(q.tune, 100, (t) => sound(t) && text(t.where, 400)) ?? []; return r;
}

// ---- storage: every call survives a browser that refuses it ---------------------------------------------------------------
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, parse = (t) => { try { return clean(JSON.parse(t)); } catch { return null; } };
export const read = (id) => parse(get(ROOM + id));
export const brief = (r) => ({ id: r.id, name: r.name, size: r.fitted?.L ?? r.size, made: r.made, takes: r.takes.length + r.tune.length });
const ids = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(ROOM)).map((k) => k.slice(ROOM.length)); } catch { return []; } };
export const all = () => ids().map(read).filter(Boolean).sort((a, b) => a.made - b.made);
/** false if the browser did not take it: storage switched off, or full */
export function save(r) { try { localStorage.setItem(ROOM + r.id, JSON.stringify(r, (k, v) => (typeof v === "number" && k !== "made" && k !== "n" ? +v.toPrecision(6) : v))); localStorage.setItem(OPEN, r.id); return true; } catch { return false; } }
export function remove(id) { try { localStorage.removeItem(ROOM + id); } catch {} }
/** the room to show first: the one last open, or else the one an older build kept, or else a new one */
export function first(unit) {
  const last = read(get(OPEN)) ?? all()[0]; if (last) return last;
  const old = parse(get(OLD)); if (old) { const r = { ...old, id: newId(), name: "Room 1", made: Date.now() }; if (save(r)) try { localStorage.removeItem(OLD); } catch {} return r; }
  return newRoom("Room 1", unit);
}
/** a name no other room has: the wanted one, or it with a number */
export function freeName(want, names) { if (want && !names.includes(want)) return want; const base = want || "Room"; for (let i = want ? 2 : names.length + 1; ; i++) if (!names.includes(`${base} ${i}`)) return `${base} ${i}`; }

// ---- a file ---------------------------------------------------------------------------------------------------------------
export const toFile = (rooms) => new Blob([JSON.stringify({ app: "bass-map", version: 1, rooms })], { type: "application/json" });
/** Adds the rooms of a file to those here. One that is here already is left out; one that has changed since is added beside it.
 *  Returns { added: [rooms], same: how many were left out, full: true if storage ran out }, or null if it is not such a file. */
export function fromFile(content) {
  let q; try { q = JSON.parse(content); } catch { return null; } if (q?.app !== "bass-map" || !Array.isArray(q.rooms)) return null;
  const list = q.rooms.map(clean).filter(Boolean); if (!list.length) return null; const here = all(), out = { added: [], same: 0, full: false }, still = get(OPEN), bare = (r) => JSON.stringify({ ...r, unit: 0 }, (_, v) => (typeof v === "number" ? +v.toPrecision(6) : v));
  for (const r of list) {
    if (here.some((h) => bare({ ...h, id: 0, name: 0, made: 0 }) === bare({ ...r, id: 0, name: 0, made: 0 }) && h.name.replace(/ \d+$/, "") === r.name.replace(/ \d+$/, ""))) { out.same++; continue; }
    const n = { ...r, id: here.some((h) => h.id === r.id) ? newId() : r.id, name: freeName(r.name, here.map((h) => h.name)) }; if (!save(n)) { remove(n.id); out.full = true; break; } here.push(n); out.added.push(n);
  }
  try { if (still) localStorage.setItem(OPEN, still); } catch {} return out;
}
