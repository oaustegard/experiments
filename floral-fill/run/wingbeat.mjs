// Records one steady wingbeat from a raven that taught itself to fly (../raven-first-flight), as a periodic table
// for web/flight.js.   node run/wingbeat.mjs > web/wingbeat.json
import { makeBird, learner, decode, fly } from '../../raven-first-flight/web/sim.js';
const raven = makeBird({ mass_kg: 1.149, span_m: 1.21, area_m2: 0.2472, passerine: true });
let best = null;
for (const seed of [1, 2, 3]) { const L = learner(raven, { seed }); for (let g = 0; g < 160; g++) L.step(); if (!best || L.best.cost < best.cost) best = { ...L.best, seed }; }
const p = decode(best.x), T = 1 / p.f, rows = [];
const r = fly(raven, p, { time: 60, stepsPerBeat: 192, rec: (t, s) => rows.push([t, s]) });
const tEnd = Math.floor(r.t * p.f) * T, cyc = rows.filter(([t]) => t >= tEnd - T - 1e-9 && t <= tEnd + 1e-9), K = 48, keys = ['phi', 'dphi', 'fold', 'twist', 'del', 'th', 'z'];
const at = (t, k) => { let i = cyc.findIndex(c => c[0] >= t); if (i <= 0) i = 1; const [a, sa] = cyc[i - 1], [b, sb] = cyc[i], q = (t - a) / (b - a); return sa[k] + (sb[k] - sa[k]) * q; };
const out = { source: 'raven-first-flight/web/sim.js', seed: best.seed, hz: +p.f.toFixed(3), speed: +r.speed.toFixed(2), span: raven.b, inc: +p.inc.toFixed(4), amp: +p.amp.toFixed(3), down: +p.tau.toFixed(3) };
for (const k of keys) { const v = Array.from({ length: K }, (_, i) => at(tEnd - T + T * i / K, k)), drift = at(tEnd, k) - at(tEnd - T, k); out[k] = v.map((x, i) => +((x - (k === 'z' ? drift * i / K + v[0] : 0)) / (k === 'z' ? raven.b : 1)).toFixed(4)); if (k !== 'z') out['gap_' + k] = +drift.toFixed(4); }
console.log(JSON.stringify(out));
