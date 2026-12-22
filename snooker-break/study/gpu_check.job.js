// The page's two breaks on a real GPU, 50,000 plays each, and how long rounds of random breaks take, as in the page's search.
const device = await ctx.gpu(); const errs = []; device.addEventListener('uncapturederror', e => errs.push(String(e.error.message).slice(0, 400)));
const aimAt = (y0, red, off) => { const [rx, ry] = rackHome(red), dx = rx - BAULK, dy = ry - y0; return Math.atan2(dy, dx) - Math.asin(off * D / Math.hypot(dx, dy)); };
const mk = (dy, red, off, v, side, vert) => { const y0 = W / 2 + placeWhite(dy); return { y0, aim: aimAt(y0, red, off), v, side, vert }; };
const skill = { aim: 0.0005, speed: 0.05, tip: 0.04 }, e = await GpuEngine.create(device, 4096), breaks = {}, rounds = [];
for (const [name, shot] of [['end', mk(-0.056, 11, 0.697, 3.26, 0.5, -0.18)], ['third', mk(-0.235, 4, 0.615, 3.32, 0.5, -0.03)]]) {
  const r = await e.run({ shots: [shot], reps: 50000, seed: 20000000, skill }); let foul = 0, pot = 0, short = 0, loose = 0, wrong = 0;
  for (let i = 0; i < r.count; i++) { const o = i * 8, q = r.data[o + 2]; loose += r.u32[o + 7] & 255; if (q < 0) { foul++; wrong++; } else { pot += q; if (r.data[o] > BAULK) { short++; wrong++; } else wrong += q; } }
  breaks[name] = { n: r.count, foul: foul / r.count, pot: pot / (r.count - foul), short: short / r.count, wrong: wrong / r.count, loose: loose / r.count, seconds: +r.seconds.toFixed(2) };
}
let z = 5; const rnd = () => { z = (Math.imul(z, 1103515245) + 12345) & 0x7fffffff; return z / 0x7fffffff; };
for (let g = 0; g < 4; g++) {
  const shots = Array.from({ length: g ? 256 : 1024 }, () => { const y0 = W / 2 + placeWhite(-0.235 + 0.47 * rnd()); return { y0, aim: Math.atan2(W / 2 - 0.17 + 0.34 * rnd() - y0, rackHome(5)[0] - BAULK), v: 2.2 + 2.4 * rnd(), side: rnd() - 0.5, vert: rnd() - 0.5 }; });
  const r = await e.run({ shots, reps: 10, seed: 1 + g * 1000, skill }); rounds.push({ breaks: r.count, seconds: +r.seconds.toFixed(2) });
}
return { errs, breaks, rounds };
