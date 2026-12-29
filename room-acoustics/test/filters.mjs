// How far the page's filters carry: cuts worked out from one recording, or from three close together, tried on the seat itself and on
// measured places 15 to 45 cm away that were not recorded.
//   python3 study/export.py DIR && node --experimental-default-type=module test/filters.mjs DIR [out.json]
import fs from "node:fs";
import { cuts, curveOf, unevenWith } from "../web/js/sound.js";
const [, , dir, out] = process.argv, J = JSON.parse(fs.readFileSync(`${dir}/eq.json`)), NW = J.nw, N = NW + 191, sum = {}, add = (k, v) => (sum[k] ??= []).push(v);
let seed = 3; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
for (const [name, { L, places }] of Object.entries(J.rooms)) {
  const raw = fs.readFileSync(`${dir}/eq_${name}.f32`), X = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), wide = (i) => X.subarray(i * N, i * N + NW), low = (i) => X.subarray(i * N + NW, (i + 1) * N), far = (a, b) => Math.hypot((places[a][0] - places[b][0]) * L[0], (places[a][1] - places[b][1]) * L[1]);
  const inner = places.map((_, i) => i).filter((i) => places[i].every((v, k) => v * L[k] > 0.6 && (1 - v) * L[k] > 0.6)); let n = 0;
  for (let t = 0; t < 400 && n < 25; t++) {
    const seat = inner[Math.floor(rnd() * inner.length)], close = places.map((_, i) => i).filter((i) => i !== seat && far(i, seat) < 0.45).sort((a, b) => far(a, seat) - far(b, seat)); if (close.length < 6) continue; n++;
    const mates = close.slice(0, 2), rest = close.slice(2);
    for (const [k, set] of [["one", [seat]], ["three", [seat, ...mates]]]) { const c = curveOf(set.map((i) => Float64Array.from(wide(i)))), list = cuts(c.db, c.trend); add(`${k} filters`, list.length); add(`${k} at the seat`, unevenWith(low(seat), list)); for (const i of rest) add(`${k} nearby`, unevenWith(low(i), list)); }
    add("none at the seat", unevenWith(low(seat), [])); for (const i of rest) add("none nearby", unevenWith(low(i), []));
  }
}
const mean = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)]));
mean["share nearby made worse, one"] = +(sum["one nearby"].filter((v, i) => v > sum["none nearby"][i] + 0.1).length / sum["one nearby"].length).toFixed(3); mean["share nearby made worse, three"] = +(sum["three nearby"].filter((v, i) => v > sum["none nearby"][i] + 0.1).length / sum["three nearby"].length).toFixed(3); mean.seats = sum["none at the seat"].length;
console.log(mean); if (out) fs.writeFileSync(out, JSON.stringify(mean, null, 1) + "\n");
