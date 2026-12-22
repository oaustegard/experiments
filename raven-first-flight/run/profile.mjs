// Cheapest flight at each locked wingbeat: learn the other thirteen numbers.  node profile.mjs <part> <parts>
import fs from 'node:fs'; import { makeBird, learner } from '../web/sim.js';
const [part, parts] = process.argv.slice(2).map(Number), all = JSON.parse(fs.readFileSync(new URL('../data/morphology.json', import.meta.url)));
const by = l => all.find(b => b.latin.startsWith(l)), S = [['Carduelis spinus', true, [4, 6, 8, 11, 15, 20, 27, 36]], ['Corvus corax', true, [1.5, 2, 2.75, 3.5, 4.5, 6, 8, 11, 15]], ['Cygnus olor', false, [0.7, 1, 1.4, 2, 2.75, 3.75, 5, 7]]];
const jobs = []; for (let s = 1; s <= 4; s++) for (const [l, pas, fs_] of S) for (const f of fs_) jobs.push([l, pas, f, s]);
const out = [];
for (let i = part; i < jobs.length; i += parts) { const [l, pas, f, seed] = jobs[i], L = learner(makeBird({ ...by(l), passerine: pas }), { seed, lock: { f } }); for (let g = 0; g < 130; g++) L.step();
  out.push({ latin: l, f, seed, cot: L.best.r.cot, speed: L.best.r.speed, St: L.best.r.strouhal }); fs.writeFileSync(new URL(`../results/profile.part${part}.json`, import.meta.url), JSON.stringify(out)); }
