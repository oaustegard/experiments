// How far the raven's answer moves when the least certain constants move.  node sensitivity.mjs <part> <parts>
import fs from 'node:fs'; import { makeBird, learner, decode } from '../web/sim.js';
const [part, parts] = process.argv.slice(2).map(Number), B = { mass_kg: 1.149, span_m: 1.21, area_m2: 0.2472, passerine: true };
const C = { 'wing inertia x0.5': { Jx: 0.5 }, 'wing inertia x2': { Jx: 2 }, 'braking work costs as much as pushing': { neg: 1 }, 'body drag 0.1': { CDb: 0.1 }, 'body drag 0.4': { CDb: 0.4 } }, jobs = [], out = [];
for (const [name, o] of Object.entries(C)) for (const seed of [1, 2, 3]) jobs.push([name, o, seed]);
for (let i = part; i < jobs.length; i += parts) { const [name, o, seed] = jobs[i], L = learner(makeBird(B, o), { seed }); for (let g = 0; g < 160; g++) L.step();
  out.push({ change: name, seed, cot: L.best.r.cot, speed: L.best.r.speed, f: decode(L.best.x).f, power: L.best.r.power }); fs.writeFileSync(new URL(`../results/sensitivity.part${part}.json`, import.meta.url), JSON.stringify(out)); }
