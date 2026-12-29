// The room's correction on measured rooms: five recordings at the places the page suggests from guessed sizes, then the fit, on the CPU.
//   python3 study/export.py DIR && node --experimental-default-type=module test/correct.mjs DIR out.json [part 0-2 of 3]
//   node --experimental-default-type=module test/correct.mjs merge out.json part0.json part1.json part2.json    (the parts and their means)
// Three rules for how far the ceiling may move: tied (with the floor, as a photo's sizes are), loose (4%, on its own), tight (2%, on its own; the page's rule).
import fs from "node:fs"; import { FREQS, Simulator, common, fitRoom, judge, levels, placementMap, suggest, unevenness } from "../web/js/acoustics.js";
if (process.argv[2] === "merge") {
  const rows = process.argv.slice(4).flatMap((f) => JSON.parse(fs.readFileSync(f))), avg = (f) => +(rows.reduce((a, r) => a + f(r), 0) / rows.length).toFixed(3), sum = (err, agree, pick) => ({ floor_err_pct: avg((r) => (Math.abs(err(r)[0]) + Math.abs(err(r)[1])) / 2), height_err_pct: avg((r) => Math.abs(err(r)[2])), agree: avg(agree), pick: avg(pick) });
  const m = { rooms: rows.length, start: sum((r) => r.start_error_pct, (r) => r.agree0, (r) => r.pick0) }; for (const k of ["tied", "loose", "tight"]) m[k] = sum((r) => r[k].error_pct, (r) => r[k].agree, (r) => r[k].pick);
  fs.writeFileSync(process.argv[3], JSON.stringify({ mean: m, rows }, null, 1) + "\n"); console.log(m); process.exit();
}
const [, , dir, out, part] = process.argv, I = JSON.parse(fs.readFileSync(`${dir}/index.json`)), sim = new Simulator(null), F = FREQS.length, rows = [], mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
for (const [k, [name, r]] of Object.entries(I).entries()) {
  const all = 0.06 * gauss(), L0 = r.L.map((v, i) => v * Math.exp(i < 2 ? all + 0.04 * gauss() : 0.025 * gauss())); if (part != null && k % 3 !== +part) continue;       // a guess: the floor 6% off as a whole, 4% on each side, the ceiling 2.5%
  const raw = fs.readFileSync(`${dir}/${name}.f32`), P = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), at = (i) => P.subarray(i * F, (i + 1) * F), map0 = { kind: "sub", find: "speaker", seat: r.speaker.slice(0, 2), ear: r.speaker[2], stand: r.z }, gam = [0.03, 0.03, 0.03];
  const near = (q) => r.places.map((p, i) => [Math.hypot((p[0] - q[0]) * r.L[0], (p[1] - q[1]) * r.L[1]), i]).sort((a, b) => a[0] - b[0])[0], m = await placementMap(sim, { L: L0, ...map0 }), takes = suggest(m, 12).map((s) => [s.at[0], near(s.at[0])]).filter((s) => s[1][0] < 0.25).slice(0, 5).map(([q, [, i]]) => ({ sources: [r.speaker], phone: [...q, r.z], power: at(i) }));
  const truth = (() => { const D = levels(P, r.places.length, 6), near1 = r.places.map((_, i) => i).filter((i) => { const p = r.places[i], w = Math.min(p[0], 1 - p[0]) * r.L[0], h = Math.min(p[1], 1 - p[1]) * r.L[1], d = Math.min(w, h); return d > 0.12 && d < 0.9 && Math.hypot((p[0] - r.speaker[0]) * r.L[0], (p[1] - r.speaker[1]) * r.L[1]) > 1; }), c = common(D, near1); return (q) => unevenness(D, near(q)[1], c); })();
  const row = { name, L: r.L, L0: L0.map((v) => +v.toFixed(3)), takes: takes.length, pick0: +truth(suggest(m, 1)[0].at[0]).toFixed(2), agree0: +mean((await judge(sim, { L: L0, gam, takes, map: m })).map((j) => j.agree)).toFixed(3) };
  for (const [label, trust] of [["tied", { scale: 0.08, axis: [0.08, 0.08, 0.04] }], ["loose", { scale: [0.08, 0.08, 0], axis: [0.08, 0.08, 0.04] }], ["tight", { scale: [0.08, 0.08, 0], axis: [0.08, 0.08, 0.02] }]]) { const t = Date.now(), f = await fitRoom(sim, { L0, trust, takes, starts: [-0.1, 0, 0.1], rounds: 4 }), m1 = await placementMap(sim, { L: f.L, gam: f.gam, ...map0 }); row[label] = { L: f.L.map((v) => +v.toFixed(3)), error_pct: f.L.map((v, i) => +(100 * (v / r.L[i] - 1)).toFixed(1)), agree: +mean((await judge(sim, { ...f, takes, map: m1 })).map((j) => j.agree)).toFixed(3), pick: +truth(suggest(m1, 1)[0].at[0]).toFixed(2), seconds: Math.round((Date.now() - t) / 1000) }; }
  row.start_error_pct = L0.map((v, i) => +(100 * (v / r.L[i] - 1)).toFixed(1)); console.log(JSON.stringify(row)); rows.push(row);
}
fs.writeFileSync(out, JSON.stringify(rows));
