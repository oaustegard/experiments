// Two trial breaks, 1,000 plays each, and the speed at three queue sizes. gpu_compare.py reads the output.
const device = await ctx.gpu(); const errs = []; device.addEventListener('uncapturederror', e => errs.push(String(e.error.message).slice(0, 400)));
const aimAt = (y0, red, off) => { const [rx, ry] = rackHome(red), dx = rx - BAULK, dy = ry - y0; return Math.atan2(dy, dx) - Math.asin(off * D / Math.hypot(dx, dy)); };
const mk = (dy, red, off, v, side, vert) => ({ y0: W / 2 + dy, aim: aimAt(W / 2 + dy, red, off), v, side, vert });
const shots = [mk(-0.138, 11, 0.863, 3.04, -0.07, 0.06), mk(-0.23, 4, 0.64, 3.2, 0.46, 0.05)], skill = { aim: 0.0005, speed: 0.02, tip: 0.02 };
const timing = [];
for (const slots of [1024, 4096, 16384]) { const e = await GpuEngine.create(device, slots); for (const reps of [1000, 10000]) { const r = await e.run({ shots, reps, seed: 1, skill }); timing.push({ slots, breaks: r.count, s: +r.seconds.toFixed(3), perSecond: Math.round(r.count / r.seconds), itersPerBreak: Math.round(r.iterations / r.count) }); } }
const e = await GpuEngine.create(device, 4096), r = await e.run({ shots, reps: 1000, seed: 1, skill });
return { errs, timing, data: r.data };
