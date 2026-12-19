// GPU-bridge job: the distilled student against the teacher on real hardware.
// inputs: src (diffusion.js bytes), man (manifest.json bytes; teacher and student share it),
//         noise (1x3x64x64 f32), cfg (@json {teacher: url, student: url, reps})
// returns: img_s1, img_s2, img_s4 (student from `noise`, class 0, guidance 1, 1/2/4 steps),
//          img_t24 (teacher, 24 steps, guidance 1.5) for the torch parity check, and the median
//          wall-clock of a whole sample (page path: FiLM, steps, final sync) per config.
const td = new TextDecoder();
const P = ArrayBuffer.isView(ctx.inputs.cfg) ? JSON.parse(td.decode(ctx.inputs.cfg)) : ctx.inputs.cfg;   // @json inputs arrive parsed
const url = URL.createObjectURL(new Blob([td.decode(ctx.inputs.src)], { type: "text/javascript" }));
const { ImageDiffusion, f16ToF32 } = await import(url);
const device = await ctx.gpu();
const man = JSON.parse(td.decode(ctx.inputs.man));
const info = ctx.describe ? await ctx.describe() : null;
const errs = [];
device.addEventListener("uncapturederror", (e) => errs.push(e.error.message));
const out = { runs: [], errs };

async function weights(u) {
  if (!ctx.cache.has(u)) {
    const b = await ctx.fetchBytes(u);
    ctx.cache.set(u, f16ToF32(new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))));
  }
  return ctx.cache.get(u);
}
ctx.progress(0.02, "weights");
const nets = { teacher: new ImageDiffusion(device, man, await weights(P.teacher)),
               student: new ImageDiffusion(device, man, await weights(P.student)) };
ctx.log("weights ready");

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const configs = [{ net: "student", steps: 1, cfg: 1 }, { net: "student", steps: 2, cfg: 1 }, { net: "student", steps: 4, cfg: 1 },
                 { net: "teacher", steps: 24, cfg: 1.5 }, { net: "teacher", steps: 24, cfg: 2 }, { net: "teacher", steps: 40, cfg: 2 }];
const reps = P.reps || 7;
for (const [ci, c] of configs.entries()) {
  const m = nets[c.net];
  const ms = [];
  for (let rep = 0; rep <= reps; rep++) {        // rep 0 warms pipelines and buffers
    const t0 = performance.now();
    await m.sample({ cls: 0, H: 64, W: 64, steps: c.steps, cfg: c.cfg, seed: 5 + rep });
    await device.queue.onSubmittedWorkDone();
    if (rep > 0) ms.push(performance.now() - t0);
  }
  out.runs.push({ ...c, median_ms: median(ms), min_ms: Math.min(...ms), ms });
  ctx.progress(0.1 + 0.7 * (ci + 1) / configs.length, `${c.net} ${c.steps}`);
}
for (const [key, c] of [["img_s1", { net: "student", steps: 1, cfg: 1 }], ["img_s2", { net: "student", steps: 2, cfg: 1 }],
                        ["img_s4", { net: "student", steps: 4, cfg: 1 }], ["img_t24", { net: "teacher", steps: 24, cfg: 1.5 }]]) {
  const m = nets[c.net];
  await m.sample({ cls: 0, H: 64, W: 64, steps: c.steps, cfg: c.cfg, noise: ctx.inputs.noise });
  await device.queue.onSubmittedWorkDone();
  out[key] = await m.read(m.dBuf, 3 * 64 * 64);
}
ctx.progress(1, "done");
out.adapter = info && info.adapter;
return out;
