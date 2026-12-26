// The lanes of the region's cars: joins the lines that extras.py writes into data/region/roads.bin.gz, with the missing carriageways from links.json, so that no car vanishes where a road splits in two.
// The work is done by the page's own js/routes.js, which joins Flatøy's roads in the same way when the page loads.
//   node --no-warnings lanes.mjs PAGE loose > loose.json    the ends that still lack a way on, for links.py
//   node --no-warnings lanes.mjs PAGE write                 joins the lines in place, puts Knarvik's pieces into flatoy/scene.json and the past years; run it on a fresh file of extras.py
//   node --no-warnings lanes.mjs PAGE check                 exits 1 if a lane stops beside one that goes on, or runs on the wrong side; `write dry` tests the jumps too
import { existsSync, readFileSync, writeFileSync } from "node:fs"; import { gunzipSync, gzipSync } from "node:zlib"; import { pathToFileURL } from "node:url"; import { resolve, dirname } from "node:path";
const web = resolve(process.argv[2]), what = process.argv[3], mod = (f) => import(pathToFileURL(`${web}/js/${f}`)), { routes } = await mod("routes.js"), FILE = `${web}/data/region/roads.bin.gz`, C = 2000;
const flat = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), wrap = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), TYPE = { uint8: Uint8Array, uint16: Uint16Array };
const open = (f) => { const b = gunzipSync(readFileSync(f)), n = b.readUInt32LE(0); return [JSON.parse(b.subarray(4, 4 + n)), b.subarray(4 + n)]; };
const close = (f, h, B) => { let j = Buffer.from(JSON.stringify(h)); j = Buffer.concat([j, Buffer.alloc((8 - (j.length + 4) % 8) % 8, 32)]); const n = Buffer.alloc(4); n.writeUInt32LE(j.length); writeFileSync(f, gzipSync(Buffer.concat([n, j, B]), { level: 9 })); };
const long = (p) => p.slice(1).reduce((s, q, i) => s + flat(p[i], q), 0);
function read() {
  const [h, B] = open(FILE), A = Object.fromEntries(Object.entries(h.arrays).map(([k, [t, s, o]]) => [k, new TYPE[t](Uint8Array.from(B.subarray(o, o + s.reduce((a, c) => a * c) * TYPE[t].BYTES_PER_ELEMENT)).buffer)])), M = A.p.length / 4, v = (i) => A.p[i] | A.p[M + i] << 8 | A.p[2 * M + i] << 16 | A.p[3 * M + i] << 24, R = []; let o = 0;
  for (let k = 0; k < A.n.length; k++) { let x = 0, y = 0, z = 0; const p = [], mid = []; for (let i = 0; i < A.n[k]; i++, o++) { p.push([(x += v(o)) / 4, (y += v(o + M / 3)) / 4, (z += v(o + 2 * M / 3)) / 32]); mid.push(A.o ? A.o[o] / 255 : 1); } R.push({ fast: !!(A.k[k] & 1), one: !!(A.k[k] >> 1), w: A.w[k] / 10, p, mid }); }
  return [h.meta, R];
}
const dense = (p) => { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const n = Math.max(1, Math.round(flat(p[i - 1], p[i]) / 5)); for (let j = 1; j <= n; j++) q.push(p[i - 1].map((a, k) => a + (p[i][k] - a) * j / n)); } return q; };
const soft = (p) => { for (let t = 0; t < 2; t++) p = p.map((q, i) => i && i < p.length - 1 ? q.map((v, k) => (p[i - 1][k] + 2 * v + p[i + 1][k]) / 4) : q); return p; };
// Heights for new pieces: the page's own ground, and between the ends of a bridge a straight line.
const { ground, heightAt } = await mod("cellwork.js"), { Ground } = await mod("data.js"), cells = new Map(), load = (f) => { const [h, B] = open(f), D = { meta: h.meta }; for (const [k, [t, s, o]] of Object.entries(h.arrays)) D[k] = new TYPE[t](Uint8Array.from(B.subarray(o, o + s.reduce((a, c) => a * c, 1) * TYPE[t].BYTES_PER_ELEMENT)).buffer); return D; };
function level(x, y) { const i = Math.floor(x / C), j = Math.floor(y / C), id = i + "_" + j; if (!cells.has(id)) cells.set(id, ground(load(`${web}/data/region/${id}.bin.gz`)).hg); return heightAt(cells.get(id), (x - i * C - C / 2) * 32, (y - j * C - C / 2) * 32) / 32 + 480; }
function raise(p, bridge, height = level) { const q = p.map(([x, y], i) => [x, y, bridge?.[i] ? NaN : height(x, y)]), s = [0]; for (let i = 1; i < q.length; i++) s.push(s[i - 1] + flat(q[i - 1], q[i])); q.forEach((v, i) => { if (v[2] === v[2]) return; let a = i, b = i; while (a > 0 && q[a][2] !== q[a][2]) a--; while (b < q.length - 1 && q[b][2] !== q[b][2]) b++; const za = q[a][2], zb = q[b][2]; v.z = za !== za ? zb : zb !== zb ? za : za + (zb - za) * (s[i] - s[a]) / (s[b] - s[a] || 1); }); return q.map((v) => [v[0], v[1], v.z ?? v[2]]); }

// The two one-way lines north of Eikangervåg that Flatøy's own cars replace (Traffic in js/cells.js) stay as they are, and so does the road between them and Nordhordlandsbrua.
const apart = (r) => r.p.every(([x, y]) => x > -1740 && y > 13690 && x < -1370 && y < 13965);
const FORK = [-1889.7, -4497];
// Junctions where a lane does end: one-way streets that a two-way road leads into, side roads that meet a main road there, two carriageways that become one, a fork, and roundabouts, which the lines leave out.
const END = [[1436, -3093], [2844, -3450], [2470, -2920], [-938, 3424], [1851, -4377], [1784, -4288], [1031, -3726], [1940, 9021], [847, -4425], [2254, 8953], [-2136, -5050]];
const LINKS = () => JSON.parse(readFileSync(new URL("links.json", import.meta.url)));
function join(R, links) {
  // At Straume the map has a two-way road beside the last of the southbound carriageway: only northbound cars use that part.
  R = R.map((r) => ({ ...r, p: dense(r.p) })).flatMap((r) => { const i = r.p.findIndex((q) => flat(q, FORK) < 3); return r.one || i < 1 || i > r.p.length - 2 ? [r] : [{ ...r, one: true, p: r.p.slice(0, i + 1).reverse() }, { ...r, p: r.p.slice(i) }]; });
  const L = R.map((r) => ({ ...r, side: Math.max(1.3, r.w / 4), mixed: true })), ways = L.filter((r) => r.one);
  for (const l of links) { const p = soft(dense(raise(l.p, l.bridge))), end = (q) => ways.reduce((m, w) => { const d = Math.min(flat(w.p[0], q), flat(w.p.at(-1), q)); return d < m[0] ? [d, w] : m; }, [1e9])[1]; const w = Math.min(end(p[0]).w, end(p.at(-1)).w); L.push({ fast: l.fast, one: l.one, w, side: Math.max(1.3, w / 4), p, mixed: true }); }
  return [L, routes(L.filter((r) => !apart(r))).concat(R.filter(apart).map((r) => ({ ...r, p: dense(r.p) })))];
}
// Where a lane stops, or starts, right beside one that runs the other way and goes on: cars vanish there, or come out of nowhere.
const dir = (p, i) => { const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
function stops(J, wide = 12) {
  const one = J.filter((r) => r.one), box = one.map((r) => [0, 1].flatMap((k) => [Math.min(...r.p.map((q) => q[k])) - 20, Math.max(...r.p.map((q) => q[k])) + 20])), E = [];
  one.forEach((r, a) => { if (!apart(r)) for (const [on, i] of [[true, r.p.length - 1], [false, 0]]) { const q = r.p[i], u = dir(r.p, i); if (one.some((o, b) => { if (a === b || q[0] < box[b][0] || q[0] > box[b][1] || q[1] < box[b][2] || q[1] > box[b][3]) return false; const k = o.p.reduce((m, v, j) => flat(v, q) < flat(o.p[m], q) ? j : m, 0); return flat(o.p[k], q) < wide && k > 8 && k < o.p.length - 9 && Math.cos(dir(o.p, k) - u) < -.7; })) E.push({ fast: r.fast, at: q.slice(0, 2), on, dir: u }); } }); return E;
}
// Those, and the ends of two-way roads at a carriageway that does not lead on.
function loose(L, J) {
  const E = [], one = L.filter((r) => r.one), F = J.filter((r) => r.one), put = (e) => { if (!apart({ p: [e.at] }) && !END.some((q) => flat(q, e.at) < 9) && !E.some((q) => q.on === e.on && flat(q.at, e.at) < 8)) E.push(e); };
  L.forEach((r) => { if (r.one || apart(r)) return; for (const q of [r.p[0], r.p.at(-1)]) { const out = q === r.p[0] ? dir(r.p, 0) + Math.PI : dir(r.p, r.p.length - 1); if (!one.some((o) => flat(o.p[0], q) < 6 || flat(o.p.at(-1), q) < 6)) continue; if (F.some((o) => flat(o.p.at(-1), q) < 8)) put({ fast: r.fast, at: q.slice(0, 2), on: true, dir: out }); if (F.some((o) => flat(o.p[0], q) < 8)) put({ fast: r.fast, at: q.slice(0, 2), on: false, dir: out + Math.PI }); } }); stops(J, 15).forEach(put); return E;
}
function write(J) {
  const P = [], N = [], K = [], W = [], O = [];
  for (const r of J) {      // points that the straight line between their neighbours already gives are left out
    const p = r.p, m = p.map((_, i) => r.one ? r.mid?.[i] ?? 1 : 1), g = [0];
    for (let i = 1; i < p.length - 1; i++) { const a = g.at(-1), A = p[a], B = p[i + 1], l = flat(A, B) || 1; let e = flat(A, B) > 120 ? 9 : 0; for (let k = a + 1; k <= i; k++) { const t = flat(A, p[k]) / l; e = Math.max(e, Math.abs(A[0] + (B[0] - A[0]) * t - p[k][0]) / .25, Math.abs(A[1] + (B[1] - A[1]) * t - p[k][1]) / .25, Math.abs(A[2] + (B[2] - A[2]) * t - p[k][2]) / .05, Math.abs(m[a] + (m[i + 1] - m[a]) * t - m[k]) / .1); } if (e > 1) g.push(i); }
    g.push(p.length - 1); let l = [0, 0, 0]; for (const i of g) { const q = p[i].map((v, k) => Math.round(v * [4, 4, 32][k])); P.push(q.map((v, k) => v - l[k])); l = q; O.push(Math.round(m[i] * 255)); } N.push(g.length); K.push(r.one << 1 | r.fast); W.push(Math.min(255, Math.round((r.w ?? 0) * 10)));
  }
  const n = P.length, p = Buffer.alloc(n * 12); P.forEach((q, i) => q.forEach((v, k) => { for (let b = 0; b < 4; b++) p[b * n * 3 + k * n + i] = v >> 8 * b & 255; })); const arrays = {}, parts = []; let at = 0;
  for (const [k, t, s, b] of [["p", "uint8", [4, n * 3], p], ["n", "uint16", [N.length], Buffer.from(Uint16Array.from(N).buffer)], ["k", "uint8", [K.length], Buffer.from(K)], ["w", "uint8", [W.length], Buffer.from(W)], ["o", "uint8", [n], Buffer.from(O)]]) { const pad = (8 - at % 8) % 8; at += pad; parts.push(Buffer.alloc(pad), b); arrays[k] = [t, s, at]; at += b.length; }
  close(FILE, { arrays, meta: { lanes: 1 } }, Buffer.concat(parts)); return n;
}
const dense2 = (R) => R.map((r) => ({ ...r, p: dense(r.p) }));
const steep = (R) => R.flatMap((r) => r.p.filter((q, i) => i && Math.abs(q[2] - r.p[i - 1][2]) > Math.max(1, .25 * flat(r.p[i - 1], q))));
const tight = (R) => R.flatMap((r) => r.p.filter((q, i) => i > 2 && i < r.p.length - 3 && wrap(Math.atan2(r.p[i + 2][1] - q[1], r.p[i + 2][0] - q[0]) - Math.atan2(q[1] - r.p[i - 2][1], q[0] - r.p[i - 2][0])) > 1.7));
// `old` are the lines before they were joined. Their own steps in height and hairpins are not counted against the lanes.
function check(J, old) {
  let bad = 0; const no = (...m) => { bad++; console.log("  WRONG", ...m); }, at = (q) => q.map(Math.round).join(), D = dense2(J), one = D.filter((r) => r.one), S = steep(D), T = tight(D);
  if (old) { const was = [steep(old), tight(old)]; [S, T].forEach((F, k) => F.filter((q) => !was[k].some((o) => flat(o, q) < 20)).forEach((q) => no(k ? "turns back at" : "a step in height at", at(q)))); J.forEach((r) => r.p.forEach((q, i) => i && flat(r.p[i - 1], q) > 13 && no("a jump of", flat(r.p[i - 1], q).toFixed(1), "m at", at(q)))); }
  for (const e of stops(D)) if (!END.some((q) => flat(q, e.at) < 9) && !apart({ p: [e.at] })) no("a lane", e.on ? "ends" : "starts", "beside one that goes on:", at(e.at));
  // of two lanes that run against each other side by side, the other one is on the left
  const G = new Map(), key = (x, y) => Math.floor(x / 14) + "_" + Math.floor(y / 14); let left = 0, all = 0; one.forEach((r, k) => r.p.forEach((q, i) => { const c = key(q[0], q[1]); (G.get(c) || G.set(c, []).get(c)).push([k, i]); }));
  one.forEach((r, k) => { for (let i = 3; i < r.p.length - 3; i += 4) { const q = r.p[i], a = dir(r.p, i); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const [m, n] of G.get(key(q[0] + u * 14, q[1] + v * 14)) || []) { const o = one[m].p, dx = o[n][0] - q[0], dy = o[n][1] - q[1]; if (m === k || Math.cos(a - dir(o, n)) > -.95 || Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) > 2.6 || Math.abs(o[n][2] - q[2]) > 2 || Math.hypot(dx, dy) > 14) continue; all++; if (dy * Math.cos(a) - dx * Math.sin(a) > 1.5) left++; else if (process.argv[4] === "dry") console.log("    oncoming on the right at", at(q)); } } });
  if (left < all * .995) no("oncoming lanes on the wrong side"); console.log(J.length, "routes,", one.length, "of them one way; oncoming lane on the left at", left, "of", all, "places;", S.length, "steep places,", T.length, "points in hairpins;", bad ? bad + " wrong" : "all right"); return bad;
}

const [meta, R] = read();
if (what === "check") process.exit(check(R) ? 1 : 0);
if (meta.lanes) { console.error("the lines are joined already; extras.py roads writes them afresh"); process.exit(1); }
if (what === "loose") { const [L, J] = join(R, existsSync(new URL("links.json", import.meta.url)) ? LINKS().region : []), ends = (k) => J.flatMap((r) => (r.one ? [k] : [0, -1]).map((i) => r.p.at(i).slice(0, 2))); console.log(JSON.stringify({ loose: loose(L, J), starts: ends(0), ends: ends(-1) })); }
if (what === "write") {
  const links = LINKS(), before = loose(...join(R, [])), [L, J] = join(R, links.region), after = loose(L, J); console.log("two-way ends where a lane stops:", before.length, "->", after.length); for (const e of after) console.log("  ", e.at.map(Math.round).join(), e.on ? "ends" : "starts");
  if (process.argv[4] === "dry") { process.exit(check(J, dense2(R)) ? 1 : 0); } if (check(J, dense2(R))) process.exit(1); console.log(write(J), "points");
  const f = `${web}/data/flatoy/scene.json`, S = JSON.parse(readFileSync(f)), G = new Ground(load(`${web}/data/flatoy/height.bin.gz`), S), top = (x, y) => G.top(x, y, 1e3), add = (S) => { S.links = links.flatoy.map((l) => ({ fast: true, one: l.one, p: soft(raise(dense(l.p), null, top)).map((q) => q.map((v) => Math.round(v * 100) / 100)) })); };
  add(S); writeFileSync(f, JSON.stringify(S)); for (const y of [1996, 1984]) { const g = `${web}/data/flatoy/past/${y}.bin.gz`, [h, B] = open(g); add(h.meta.scene); close(g, h, B); }
}
