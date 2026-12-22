// Post hoc, not in PREREG.md: fix each species' wingbeat at Pennycuick's 1996 regression and learn the other thirteen numbers.
// Tells a stuck learner apart from wrong physics.  node given_wingbeat.mjs <part> <parts>
import fs from 'node:fs'; import { makeBird, learner } from '../web/sim.js'; import { PASSERINES } from './passerines.mjs';
const [part, parts] = process.argv.slice(2).map(Number), all = JSON.parse(fs.readFileSync(new URL('../data/morphology.json', import.meta.url))), jobs = [], out = [];
for (const seed of [1, 2, 3]) for (const b of all) jobs.push([b, seed]);
for (let i = part; i < jobs.length; i += parts) { const [b, seed] = jobs[i], f = b.mass_kg ** (3 / 8) * 9.81 ** .5 * b.span_m ** (-23 / 24) * b.area_m2 ** (-1 / 3) * 1.225 ** (-3 / 8);
  const L = learner(makeBird({ ...b, passerine: PASSERINES.has(b.latin) }), { seed, lock: { f } }); for (let g = 0; g < 130; g++) L.step();
  out.push({ key: b.key, seed, f, cot: L.best.r.cot, speed: L.best.r.speed, St: L.best.r.strouhal }); fs.writeFileSync(new URL(`../results/given_wingbeat.part${part}.json`, import.meta.url), JSON.stringify(out)); }
