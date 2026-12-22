// How often does one run of the learner get there?  node rate.mjs lambda sigma gens seedFrom seedTo
import { makeBird, learner, decode } from '../web/sim.js';
const [la, si, ge, a, b] = process.argv.slice(2).map(Number);
const raven = makeBird({ mass_kg: 1.149, span_m: 1.21, area_m2: 0.2472, passerine: true });
for (let s = a; s <= b; s++) { const t = Date.now(), L = learner(raven, { seed: s, lambda: la, sigma: si }); let hit = null, alive = null; for (let g = 0; g < ge; g++) { const pop = L.step(); const up = pop.filter(p => !p.r.crashed && p.r.cot < 1).length; if (alive === null && up >= la / 2) alive = g; if (hit === null && L.best.r.cot < 0.13) hit = g; }
  const r = L.best.r; console.log(la, si, s, 'cot', r.cot?.toFixed(4), 'f', decode(L.best.x).f.toFixed(2), 'U', r.speed?.toFixed(2), 'St', r.strouhal?.toFixed(3), 'halfUp@', alive, 'near-best@', hit, ((Date.now() - t) / 1000).toFixed(1) + 's'); }
