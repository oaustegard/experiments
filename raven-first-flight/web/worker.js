// Trains in the background and hands the page flights to draw.
import { makeBird, learner, decode, fly } from './sim.js';

let L = null, bird = null, run = 0, gens = [], target = 0, paused = false;
const strip = p => ({ x: p.x, cot: p.r.crashed ? null : p.r.cot, crashed: p.r.crashed, t: p.r.t, speed: p.r.speed, f: decode(p.x).f });

// One bird's flight sampled evenly in time: x, z, pitch, flap angle, flap speed, fold, twist, tail, speed
const K = 9;
function trace(x, time) {
  const p = decode(x), hz = Math.min(240, Math.max(72, p.f * 20)), step = 1 / hz, rows = []; let next = 0, prev = null;
  const r = fly(bird, p, { time: time / bird.tScale, rec: (t, s) => { const v = [t, s.x, s.z, s.th, s.phi, s.dphi, s.fold, s.twist, s.del, s.V];
    while (next <= t) { const q = prev && t > prev[0] ? (next - prev[0]) / (t - prev[0]) : 1; for (let k = 1; k <= K; k++) rows.push(prev ? prev[k] + (v[k] - prev[k]) * q : v[k]); next += step; } prev = v; } });
  return { hz, data: new Float32Array(rows), n: rows.length / K, end: r.t, crashed: r.crashed, inc: p.inc, f: p.f, amp: p.amp, tau: p.tau, cot: r.cot, speed: r.speed, power: r.power, strouhal: r.strouhal };
}

const chan = new MessageChannel(), tick = () => chan.port2.postMessage(0);
chan.port1.onmessage = () => { if (!L || gens.length >= target) return; const id = run, pop = L.step(); if (id !== run) return;
  gens.push(pop.map(strip)); postMessage({ type: 'gen', run, gen: gens.length - 1, up: pop.filter(p => !p.r.crashed).length, best: { cot: L.best.r.crashed ? null : L.best.r.cot, f: decode(L.best.x).f, speed: L.best.r.speed, x: L.best.x } }); tick(); };

onmessage = e => { const m = e.data;
  if (m.type === 'start') { run = m.run; bird = makeBird(m.body, m.world); L = learner(bird, { seed: m.seed }); gens = []; target = m.gens; tick(); }
  if (m.type === 'flights') { const g = gens[m.gen]; if (!g || m.run !== run) return; const out = g.map(p => trace(p.x, m.time)); postMessage({ type: 'flights', run, gen: m.gen, birds: out }, out.map(o => o.data.buffer)); }
  if (m.type === 'cruise') { const o = trace(m.x, m.time); postMessage({ type: 'cruise', run, bird: o }, [o.data.buffer]); }
};
