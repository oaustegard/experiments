// GPU-bridge job: the per-frame work of the demo page's Live mode, on real hardware. Jobs run in a Worker (no DOM),
// so this repeats app.js toggleLive's loop without the canvas: slerp the noise between two keyframes, ease the class
// weights, sample the student, upscale to 256. Reports frames/s at 1/2/4 steps, with and without the upscale, and a
// morph strip (8 frames of one cat -> wild keyframe pair, 2 steps, upscaled) as u8 HWC.
// inputs: cfg (@json {site, student, upsampler, frames})
const P = ctx.inputs.cfg;
const { ImageDiffusion, f16ToF32, gaussian } = await ctx.importModule(`${P.site}/diffusion.js`);
const { createUpsampler } = await ctx.importModule(`${P.site}/sr/upsampler.js`);
const device = await ctx.gpu();
async function bytes(u) {
  if (!ctx.cache.has(u)) ctx.cache.set(u, await ctx.fetchBytes(u));
  return ctx.cache.get(u);
}
const man = JSON.parse(new TextDecoder().decode(await bytes(`${P.site}/model/manifest.json`)));
const sb = await bytes(P.student);
const m = new ImageDiffusion(device, man, f16ToF32(new Uint16Array(sb.buffer.slice(sb.byteOffset, sb.byteOffset + sb.byteLength))));
const up = await createUpsampler(device, { N: 1, train: false });
const ub = await bytes(P.upsampler);
up.setParams(new Float32Array(ub.buffer.slice(ub.byteOffset, ub.byteOffset + ub.byteLength)), { ema: false });
const names = man.names || ["cat", "dog", "wild"];
const S = 64, n = 3 * S * S;

function slerpInto(out, a, b, t) {   // as in app.js
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const th = Math.acos(Math.max(-1, Math.min(1, dot / Math.sqrt(na * nb)))), s = Math.sin(th);
  const wa = s < 1e-6 ? 1 - t : Math.sin((1 - t) * th) / s, wb = s < 1e-6 ? t : Math.sin(t * th) / s;
  for (let i = 0; i < a.length; i++) out[i] = wa * a[i] + wb * b[i];
}
async function upscale() {
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(m.dBuf, 0, up.X, 0, n * 4);
  device.queue.submit([enc.finish()]);
  up.recordForward();
  await up.flush();
  await device.queue.onSubmittedWorkDone();
}
const A = gaussian(n, 101), B = gaussian(n, 202), noise = new Float32Array(n);
async function frame(u, k, hi, ca = 0, cb = 2) {
  slerpInto(noise, A, B, u);
  const e = u * u * (3 - 2 * u), w = new Array(names.length + 1).fill(0);
  w[ca] += 1 - e; w[cb] += e;
  await m.sample({ cls: w, H: S, W: S, steps: k, cfg: 1, noise });
  if (hi) await upscale(); else await device.queue.onSubmittedWorkDone();
}
const F = P.frames || 60, out = { runs: [] };
for (const k of [1, 2, 4]) for (const hi of [false, true]) {
  await frame(0, k, hi);                                     // warm-up
  const t0 = performance.now();
  for (let f = 0; f < F; f++) await frame(f / F, k, hi);
  const ms = (performance.now() - t0) / F;
  out.runs.push({ steps: k, size: hi ? 256 : 64, ms_per_frame: ms, fps: 1000 / ms });
  ctx.progress(out.runs.length / 8, `steps ${k} ${hi ? 256 : 64}`);
}
const strip = new Uint8Array(256 * 8 * 256 * 3);
for (let j = 0; j < 8; j++) {
  await frame(j / 7, 2, true);
  const rb = device.createBuffer({ size: 3 * 256 * 256 * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(up.out.buf, 0, rb, 0, 3 * 256 * 256 * 4);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const d = new Float32Array(rb.getMappedRange().slice(0)); rb.destroy();
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) for (let c = 0; c < 3; c++)
    strip[(y * 2048 + j * 256 + x) * 3 + c] = Math.max(0, Math.min(255, Math.round((d[c * 65536 + y * 256 + x] + 1) * 127.5)));
}
out.strip = strip;
ctx.progress(1, "done");
return out;
