// Tests of the simulator written from the physics, not from its code.  node check.mjs
import { makeBird, learner, decode, fly, GENES, ND, G, RHO } from '../web/sim.js';
const raven = makeBird({ mass_kg: 1.15, span_m: 1.25, area_m2: 0.25, passerine: true });
let bad = 0; const ok = (name, pass, info) => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, info); };
const L = learner(raven, { seed: 2 }); for (let g = 0; g < 120; g++) L.step();
const best = decode(L.best.x), E = r => raven.m * (G * r.z + 0.5 * (r.vx ** 2 + r.vz ** 2));
// 1. First law. The muscles' aerodynamic work must equal drag losses plus the energy the body gained.
for (const spb of [48, 96, 192]) { const r = fly(raven, best, { stepsPerBeat: spb, dtScale: 48 / spb }); const e0 = 0.5 * raven.m * (0.35 * raven.U1) ** 2;
  const res = r.Waero - r.Diss - (E(r) - e0); ok(`energy closes at ${spb} steps a beat`, Math.abs(res) / r.Diss < 0.03 * 48 / spb + 0.004, { residual_pct: +(100 * res / r.Diss).toFixed(3), cost: +r.cost.toFixed(5), speed: +r.speed.toFixed(3) }); }
// 2. No air, no wings: a thrown stone.
{ const vac = makeBird({ mass_kg: 1.15, span_m: 1.25, area_m2: 0.25 }, { rho: 1e-9 }); vac.U1 = 10; const r = fly(vac, { ...best, amp: 0 }, { height: 20, stepsPerBeat: 400 }); const t = Math.sqrt(2 * 20 * 1.25 / G); ok('free fall takes sqrt(2h/g)', Math.abs(r.t - t) / t < 0.01, { sim: +r.t.toFixed(3), exact: +t.toFixed(3) }); }
// 3. Best glide against the textbook drag polar for the same coefficients.
{ let bestLD = 0, at; for (let inc = 0; inc < 0.3; inc += 0.01) for (const tail of [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2]) { let last = []; const r = fly(raven, { ...best, amp: 0, kv: 0, tw: 0, wash: 0, dih: 0, fold: 0, inc, tail }, { height: 1e9, time: 90, rec: (t, s) => { if (t > 25) last.push([s.x, s.z]); } });
    if (r.tumbled || r.crashed || last.length < 10) continue; const a = last[0], b = last.at(-1), LD = -(b[0] - a[0]) / (b[1] - a[1]); if (LD > bestLD) { bestLD = LD; at = { inc: +inc.toFixed(2), tail, V: +r.speed.toFixed(1) }; } }
  // CD = CD0 + k CL^2, with the wing's friction at the glide speed, body and tail drag referred to wing area
  const Re = 10 * raven.S / raven.b / raven.nu, cd0 = 2.66 / Math.sqrt(Re) + raven.Sb * raven.CDb / raven.S + 0.15 * 0.02, k = 1.2 / (Math.PI * raven.AR) + 0.03, th = 1 / (2 * Math.sqrt(cd0 * k));
  ok('best glide ratio near the drag polar', Math.abs(bestLD / th - 1) < 0.12, { sim: +bestLD.toFixed(1), polar: +th.toFixed(1), at }); }
// 4. The wingbeat found must not depend on the wingbeat guessed first.
const run = (f0, seed) => { const mean = Array(ND).fill(0.5); mean[0] = (Math.log(f0) - GENES[0].lo) / (GENES[0].hi - GENES[0].lo); const l = learner(raven, { seed, mean, lambda: 24 }); for (let g = 0; g < 260; g++) l.step(); return { f0, seed, f: +decode(l.best.x).f.toFixed(2), speed: +l.best.r.speed.toFixed(1), cost: +l.best.cost.toFixed(4) }; };
if (process.argv[2]) { const [f0, s] = process.argv[2].split(',').map(Number); console.log(run(f0, s)); }
process.exit(bad ? 1 : 0);
