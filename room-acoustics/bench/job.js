// GPU Bridge job: times the 3D engine on real hardware. web/webgpu-kit/wave.js arrives as a string in the meta input.
//   big    one 256^3 grid of air (a few hundred steps, not a full second), several workgroup shapes
//   batch  B copies of one fitting-sized room in a dispatch
const { src, big = [], batch = [] } = ctx.inputs.meta;
const E = await import(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
const dev = await ctx.gpu(), rows = []; dev.addEventListener?.("uncapturederror", (e) => ctx.log("GPU " + e.error.message));
const all = [...big.map((o) => ({ kind: "big", ...o })), ...batch.map((o) => ({ kind: "batch", ...o }))];
for (const [i, o] of all.entries()) {
  ctx.progress(i / all.length, JSON.stringify(o));
  try {
    const lay = E.layout(o.n), h = o.h, L = o.n.map((v) => v * h), fs = Math.ceil(343 * Math.sqrt(3) / h * 1.0005), steps = o.steps;
    const mk = (b) => { const s = 1 + 0.1 * (b / (o.B || 1)); return E.room(lay, { L: L.map((v) => v * s), gam: Array(6).fill(0.03), fs, src: [0.4, 0.5, 0.3], rec: Array.from({ length: o.R || 1 }, (_, r) => [L[0] * 0.8, L[1] * (0.1 + 0.8 * r / (o.R || 1)), 1.1]) }); };
    const rooms = Array.from({ length: o.B || 1 }, (_, b) => mk(o.B ? b : 0));
    const t0 = performance.now(), e = await E.RoomEngine.create(dev, { dims: lay.dims, code: lay.code, rooms, chunk: o.chunk || 128, wg: o.wg || [32, 4, 2] });
    await dev.queue.onSubmittedWorkDone(); const tc = performance.now() - t0, t = performance.now(), y = await e.run(steps), ms = performance.now() - t;
    let pk = 0, first = -1, bad = 0; const w = (o.R || 1) * (o.B || 1);
    y.forEach((v, j) => { if (!Number.isFinite(v)) bad++; const q = Math.abs(v); if (q > pk) pk = q; if (first < 0 && j % w === 0 && q > 1e-4) first = j / w; }); e.destroy();
    const tail = y.slice(-w * 200).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const cells = o.n[0] * o.n[1] * o.n[2] * (o.B || 1), r = { ...o, fs, cells, setupMs: Math.round(tc), ms: +ms.toFixed(1), msPerStep: +(ms / steps).toFixed(4), gcups: +(cells * steps / ms / 1e6).toFixed(2), peak: pk, tailPeak: tail, nonFinite: bad, firstStep: first, expectStep: Math.round(Math.hypot(L[0] * 0.8 - 0.4, L[1] * 0.1 - 0.5, 0.8) / 343 * fs) };
    rows.push(r); ctx.log(JSON.stringify(r));
  } catch (err) { rows.push({ ...o, error: String(err.message || err) }); ctx.log(String(err.stack || err)); }
}
return { rows, adapter: await ctx.describe() };
