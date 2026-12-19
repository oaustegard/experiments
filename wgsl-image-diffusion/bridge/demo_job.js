// GPU-bridge job: the demo page's own code (diffusion.js, sr/upsampler.js, imported from the live site) on real hardware.
// inputs: noise (1x3x64x64 f32), cfg (@json {site, teacher, student, upsampler, reps})
// returns: runs (median ms per whole sample: student 1/2/4, teacher 24 at guidance 1.5, the upsampler alone),
//          img_s2 and up_s2 (student 2 steps from `noise`, class 0, and its 256 upscale) for the torch parity check,
//          grid64 / grid256 (u8 HWC tiles: rows cat, dog, wild; columns student 1, 2, 4 steps, teacher 24; seed 11).
const P = ctx.inputs.cfg;   // @json inputs arrive parsed
const { ImageDiffusion, f16ToF32 } = await import(`${P.site}/diffusion.js`);
const { createUpsampler } = await import(`${P.site}/sr/upsampler.js`);
const device = await ctx.gpu();
const info = ctx.describe ? await ctx.describe() : null;
const errs = [];
device.addEventListener("uncapturederror", (e) => errs.push(e.error.message));
const out = { runs: [], errs };

async function bytes(u) {
  if (!ctx.cache.has(u)) ctx.cache.set(u, await ctx.fetchBytes(u));
  return ctx.cache.get(u);
}
const f16 = (b) => f16ToF32(new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
ctx.progress(0.02, "weights");
const man = JSON.parse(new TextDecoder().decode(await bytes(`${P.site}/model/manifest.json`)));
const nets = { teacher: new ImageDiffusion(device, man, f16(await bytes(P.teacher))),
               student: new ImageDiffusion(device, man, f16(await bytes(P.student))) };
const up = await createUpsampler(device, { N: 1, train: false });
const ub = await bytes(P.upsampler);
if (ub.byteLength !== 4 * up.nParams) throw new Error(`upsampler: ${ub.byteLength / 4} weights, page expects ${up.nParams}`);
up.setParams(new Float32Array(ub.buffer.slice(ub.byteOffset, ub.byteOffset + ub.byteLength)), { ema: false });
ctx.log("weights ready");

async function upscale(m) {
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(m.dBuf, 0, up.X, 0, 3 * 64 * 64 * 4);
  device.queue.submit([enc.finish()]);
  up.recordForward();
  await up.flush();
  await device.queue.onSubmittedWorkDone();
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const reps = P.reps || 7;
const configs = [{ net: "student", steps: 1, cfg: 1 }, { net: "student", steps: 2, cfg: 1 }, { net: "student", steps: 4, cfg: 1 },
                 { net: "teacher", steps: 24, cfg: 1.5 }];
for (const [ci, c] of configs.entries()) {
  const m = nets[c.net], ms = [], ums = [];
  for (let rep = 0; rep <= reps; rep++) {        // rep 0 warms pipelines and buffers
    let t0 = performance.now();
    await m.sample({ cls: 0, H: 64, W: 64, steps: c.steps, cfg: c.cfg, seed: 5 + rep });
    await device.queue.onSubmittedWorkDone();
    if (rep > 0) ms.push(performance.now() - t0);
    t0 = performance.now();
    await upscale(m);
    if (rep > 0) ums.push(performance.now() - t0);
  }
  out.runs.push({ ...c, median_ms: median(ms), min_ms: Math.min(...ms), ms, upscale_median_ms: median(ums) });
  ctx.progress(0.1 + 0.5 * (ci + 1) / configs.length, `${c.net} ${c.steps}`);
}

// parity: student 2 steps from the given noise, then its upscale
await nets.student.sample({ cls: 0, H: 64, W: 64, steps: 2, cfg: 1, noise: ctx.inputs.noise });
await device.queue.onSubmittedWorkDone();
out.img_s2 = await nets.student.read(nets.student.dBuf, 3 * 64 * 64);
await upscale(nets.student);
out.up_s2 = await nets.student.read(up.out.buf, 3 * 256 * 256);

// grid: 3 rows (classes) x 4 columns (student 1/2/4, teacher 24), same seed per row
const cols = [["student", 1, 1], ["student", 2, 1], ["student", 4, 1], ["teacher", 24, 1.5]];
const rows = man.names ? man.names.length : 3;
const g64 = new Uint8Array(rows * 64 * cols.length * 64 * 3), g256 = new Uint8Array(rows * 256 * cols.length * 256 * 3);
function put(g, S, r, c, chw) {
  const W = cols.length * S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let k = 0; k < 3; k++) {
    const v = chw[k * S * S + y * S + x];
    g[((r * S + y) * W + c * S + x) * 3 + k] = Math.max(0, Math.min(255, Math.round((v + 1) * 127.5)));
  }
}
for (let r = 0; r < rows; r++) {
  for (const [c, [net, steps, cfg]] of cols.entries()) {
    const m = nets[net];
    await m.sample({ cls: r, H: 64, W: 64, steps, cfg, seed: 11 + r });
    await device.queue.onSubmittedWorkDone();
    put(g64, 64, r, c, await m.read(m.dBuf, 3 * 64 * 64));
    await upscale(m);
    put(g256, 256, r, c, await m.read(up.out.buf, 3 * 256 * 256));
  }
  ctx.progress(0.65 + 0.3 * (r + 1) / rows, `grid row ${r + 1}`);
}
out.grid64 = g64; out.grid256 = g256;
out.grid_shape = { rows, cols: cols.length, order: cols.map(([n, s]) => `${n} ${s}`) };
ctx.progress(1, "done");
out.adapter = info && info.adapter;
return out;
