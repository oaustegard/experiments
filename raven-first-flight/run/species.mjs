// One species, several broods, frozen protocol.  node species.mjs <part> <parts>  -> results/species.part<k>.json
import fs from 'node:fs'; import { makeBird, learner, decode } from '../web/sim.js';
const [part, parts] = process.argv.slice(2).map(Number), all = JSON.parse(fs.readFileSync(new URL('../data/morphology.json', import.meta.url)));
export const PASSERINES = new Set(['Parus ater', 'Carduelis spinus', 'Hirundo rustica', 'Fringilla coelebs', 'Turdus iliacus', 'Sturnus vulgaris', 'Corvus monedula', 'Corvus frugilegus', 'Corvus corone', 'Corvus corax']);
const jobs = []; for (let s = 1; s <= 6; s++) for (const b of all) jobs.push([b, s]);
const out = [], file = new URL(`../results/species.part${part}.json`, import.meta.url);
for (let i = part; i < jobs.length; i += parts) { const [b, seed] = jobs[i], pas = [...PASSERINES].some(n => b.latin.startsWith(n)), L = learner(makeBird({ ...b, passerine: pas }), { seed });
  for (let g = 0; g < 160; g++) L.step(); const r = L.best.r, p = decode(L.best.x);
  out.push({ key: b.key, passerine: pas, seed, cot: r.cot, speed: r.speed, f: p.f, amp: p.amp, St: r.strouhal, power: r.power, x: L.best.x }); fs.writeFileSync(file, JSON.stringify(out)); }
