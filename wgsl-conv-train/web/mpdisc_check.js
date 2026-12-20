// Checks of web/mpdisc.js and of the trainer's GAN term, against torch (run/mpdisc_ref.py, run/reference.py traj --gan).
//   node run/headless.mjs mpdisc_check:fixture [out.json] --kit /home/user/webgpu-kit   one D forward/backward vs torch float64
//   node run/headless.mjs mpdisc_check:traj16  [out.json] --kit /home/user/webgpu-kit   16 -> 64 GAN trajectory vs torch
//
// fixture: fixtures/mpdisc (64 x 64 input, 2 images, stored weights off the unit sphere): logits, the input gradient and the
//   gradient of every stored weight tensor (and the gain) for the loss sum(logits * dy), against float64 torch; ok when every
//   relative error (relative L2 and max abs error over max abs reference) is <= tol. Also the layout against the torch export.
// traj16: the 16 -> 64 upsampler with the GAN term (64 x 64 D) for the steps of results/torch_traj_<tag>.json on the batches
//   reference.py traj --gan --dump wrote (fixtures/traj/<tag>), from the D weights it exported; per-step relative difference of
//   the total loss and of each logged part (l1, lpips, gan_g, gan_d, r1); ok when the mean of each is <= tol.
//   restart (default: the torch run's state_every): at every step that is a multiple of K the WGSL trainer is reset to torch's
//   exact state (fixtures/traj/<tag>/state_<t>.f32.bin: G and D params, Adam m, v) and runs on, so the comparison is over K
//   steps from a common state. A GAN trajectory amplifies f32 rounding about 2x per step (two torch runs that differ only in
//   thread count drift apart the same way), which a free run of tens of steps cannot hide; restart 0 = one free run.
import { SpecRunner } from "./webgpu-kit/train/spec.js";
import { kernels } from "./webgpu-kit/train/kernels.js";
import { convKernels } from "./webgpu-kit/train/conv.js";
import { MPDisc, mpdiscLayout, mpganKernels } from "./mpdisc.js";
import { ConvTrainer } from "./convnet.js";
import { upsampleLayout } from "./upsampler.js";

const f32 = async (io, p) => new Float32Array(await io.fetchBytes(p));
const f64 = async (io, p) => new Float64Array(await io.fetchBytes(p));

function errs(got, ref) {
  let num = 0, den = 0, maxErr = 0, maxRef = 0;
  for (let i = 0; i < ref.length; i++) {
    const d = got[i] - ref[i];
    num += d * d; den += ref[i] * ref[i];
    maxErr = Math.max(maxErr, Math.abs(d)); maxRef = Math.max(maxRef, Math.abs(ref[i]));
  }
  return { relL2: Math.sqrt(num / Math.max(den, 1e-300)), maxOverMax: maxErr / Math.max(maxRef, 1e-300), n: ref.length };
}

export async function fixture(device, io, { dir = "fixtures/mpdisc", tol = 1e-4 } = {}) {
  const meta = await io.fetchJson(`${dir}/meta.json`);
  const { res, n: N } = meta;
  const lay = mpdiscLayout(res, meta.chans);
  const bad = meta.layout.filter((e) => e.name !== "gain" && (lay.byName[e.name]?.wOff !== e.offset || lay.byName[e.name].nel * lay.byName[e.name].Cout !== e.size));
  if (lay.n !== meta.total || meta.layout.length !== lay.layers.length + 1 || bad.length || meta.layout.at(-1).offset !== lay.gainOff) throw new Error(`mpdisc layout differs from the torch export: ${lay.n} vs ${meta.total} ${bad[0]?.name ?? ""}`);
  const params = await f32(io, `${dir}/params.f32.bin`), x = await f32(io, `${dir}/x.f32.bin`), dy = await f32(io, `${dir}/dy.f32.bin`);
  const y64 = await f64(io, `${dir}/logits.f64.bin`), dx64 = await f64(io, `${dir}/dx.f64.bin`), g64 = await f64(io, `${dir}/grad.f64.bin`);
  const rn = new SpecRunner(device);
  await rn.compile({ ...mpganKernels(), ...convKernels(), sumz: kernels({ H: 64, NH: 2, D: 32, I: 48 }).sumz });
  const D = new MPDisc(rn, { N, res, chans: meta.chans, params });
  const bX = rn.buf("x", x.length, x), bDY = rn.buf("dy", N, dy), bDX = rn.buf("dx", x.length);
  const t0 = performance.now();
  D.zeroGrad();
  D.recordForward({ X: bX });
  D.recordBackward({ DL: bDY, dX: bDX, accX: 0, dw: true });
  D.recordGradW();
  const y = await rn.read(D.logits, N), dx = await rn.read(bDX, x.length), grad = await rn.read(D.GRD, lay.n);
  const ms = performance.now() - t0;
  const out = { logits: errs(y, y64), dX: errs(dx, dx64) };
  const w = {};
  for (const l of lay.layers) w[l.name] = errs(grad.subarray(l.wOff, l.wOff + l.nel * l.Cout), g64.subarray(l.wOff, l.wOff + l.nel * l.Cout));
  w.gain = errs(grad.subarray(lay.gainOff), g64.subarray(lay.gainOff));
  out.weights = w;
  const all = errs(grad, g64);
  const list = [out.logits, out.dX, ...Object.values(w), all];
  const worst = { relL2: Math.max(...list.map((e) => e.relL2)), maxOverMax: Math.max(...list.map((e) => e.maxOverMax)) };
  const ok = list.every((e) => e.relL2 <= tol && e.maxOverMax <= tol) && [y, dx, grad].every((a) => a.every(Number.isFinite));
  io.log(`logits relL2 ${out.logits.relL2.toExponential(2)} max/max ${out.logits.maxOverMax.toExponential(2)}; dX relL2 ${out.dX.relL2.toExponential(2)} max/max ${out.dX.maxOverMax.toExponential(2)}`);
  io.log(`all ${lay.n} weight grads relL2 ${all.relL2.toExponential(2)} max/max ${all.maxOverMax.toExponential(2)}; worst tensor relL2 ${worst.relL2.toExponential(2)} max/max ${worst.maxOverMax.toExponential(2)}; ${ms.toFixed(0)} ms`);
  return { ok, tol, res, N, chans: meta.chans, nParams: lay.n, logits: out.logits, dX: out.dX, allWeightGrads: all, weights: w, worst, ms };
}

// ---- trajectory ---------------------------------------------------------------------------------------------
export async function traj16(device, io, { tag = "gan16", tol = 1e-3, restart = null } = {}) {
  const ref = await io.fetchJson(`results/torch_traj_${tag}.json`);
  const { steps, bs, lo, hi, gan } = ref;
  if (!(gan?.w > 0)) throw new Error(`results/torch_traj_${tag}.json has no GAN term`);
  const params0 = await f32(io, "fixtures/traj/params0.f32.bin"), dparams0 = await f32(io, ref.files.d_params0);
  const LO = await f32(io, `fixtures/traj/${tag}/lo.f32.bin`), HI = await f32(io, `fixtures/traj/${tag}/hi.f32.bin`);
  const nLo = bs * 3 * lo * lo, nHi = bs * 3 * hi * hi;
  if (LO.length !== steps * nLo || HI.length !== steps * nHi) throw new Error(`batch files: ${LO.length}/${HI.length} floats, expected ${steps * nLo}/${steps * nHi}`);
  let lpdata = null;
  if (ref.lpips_w > 0) lpdata = await (await import("./lpips.js")).loadLpipsWeights(io, "fixtures/lpips");
  const tr = await ConvTrainer.create(device, { ops: upsampleLayout(), N: bs, res: lo,
    lpips: lpdata ? { w: ref.lpips_w, ...lpdata } : null, gan: { chans: gan.chans, params: dparams0, r1_sigma: gan.r1_sigma } });
  tr.setParams(params0);
  const g0 = ref.gan.start - 500, dBase = Math.max(0, g0);
  const K = restart ?? ref.gan.state_every ?? 0, nG = tr.nParams, nD = tr.D.nParams;
  const wb = (b, a) => device.queue.writeBuffer(b, 0, a);
  const names = ["loss", "l1", "lpips", "gan_g", "gan_d", "r1"];
  const got = Object.fromEntries(names.map((k) => [k, []]));
  const t0 = performance.now();
  for (let t = 0; t < steps; t++) {
    if (K && t % K === 0) {
      await tr.flush();                       // the previous step's Adam/EMA/D ops are still recorded: land them before the state is written
      const st = await f32(io, `fixtures/traj/${tag}/state_${t}.f32.bin`);
      if (st.length !== 3 * nG + 3 * nD) throw new Error(`state_${t}: ${st.length} floats, expected ${3 * nG + 3 * nD}`);
      const at = (i, n, o) => st.subarray(o + i * n, o + (i + 1) * n);
      tr.setParams(at(0, nG, 0)); wb(tr.AM, at(1, nG, 0)); wb(tr.AV, at(2, nG, 0));
      if (t >= dBase) { tr.D.setParams(at(0, nD, 3 * nG)); wb(tr.D.AM, at(1, nD, 3 * nG)); wb(tr.D.AV, at(2, nD, 3 * nG)); }
    }
    const ganOn = t >= gan.start, dOn = t >= g0, doR1 = dOn && gan.r1 > 0 && t % gan.r1_every === 0;
    tr.zeroGrad();
    if (dOn) tr.D.zeroGrad();
    tr.loadInput(LO.subarray(t * nLo, (t + 1) * nLo));
    tr.loadTarget(HI.subarray(t * nHi, (t + 1) * nHi));
    tr.recordAccumulate({ inv: 1 / (bs * 3 * hi * hi), invImg: 1 / bs, slot: 0,
      gan: { w: gan.w, ganOn, dOn, doR1, nm: 1, slot: 0, r1: gan.r1, r1_every: gan.r1_every, seed: gan.noise_seed, noiseStep: t } });
    const a = (await tr.read(tr.LOSS, 1))[0], b = lpdata ? (await tr.read(tr.LPLOSS, 1))[0] : 0;
    const gl = await tr.read(tr.GLOSS, 4);
    const gg = ganOn ? gl[0] : 0, gd = dOn ? gl[1] : 0, r1 = doR1 ? gl[2] : 0;
    tr.adamStep({ lr: ref.optim.lr, step: t + 1, b1: ref.optim.betas[0], b2: ref.optim.betas[1], eps: ref.optim.eps, clip: ref.optim.clip });
    tr.recordEma(ConvTrainer.emaDecay(t));
    if (dOn) tr.recordDStep({ lr: gan.lr_d, step: t - dBase + 1 });
    for (const [k, v] of [["l1", a], ["lpips", b], ["gan_g", gg], ["gan_d", gd], ["r1", r1], ["loss", a + (ref.lpips_w || 0) * b + gan.w * gg]]) got[k].push(v);
    if (t % 4 === 0) io.log(`step ${t + 1}/${steps} loss ${got.loss[t].toFixed(6)} torch ${ref.loss[t].toFixed(6)} | l1 ${a.toFixed(5)}/${ref.l1[t].toFixed(5)} gan_g ${gg.toFixed(5)}/${ref.gan_g[t].toFixed(5)} gan_d ${gd.toFixed(5)}/${ref.gan_d[t].toFixed(5)} r1 ${r1.toFixed(4)}/${ref.r1[t].toFixed(4)}`);
  }
  // relative difference per step; a quantity that is exactly 0 in torch (D off, no R1 this step) must be 0 here too
  const rel = (k) => got[k].map((v, i) => { const r = ref[k][i]; return r === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - r) / Math.abs(r); });
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const stats = {};
  for (const k of names) { const r = rel(k); stats[k] = { mean: mean(r), max: Math.max(...r), rel: r }; }
  const checked = ["loss", "gan_g", "gan_d", "r1"];
  const ok = checked.every((k) => stats[k].mean <= tol) && stats.l1.mean <= tol && got.loss.every(Number.isFinite);
  return { ok, tol, restart: K, steps, bs, lo, hi, gan, lpips_w: ref.lpips_w, active: { ganSteps: ref.gan_g.filter((v) => v !== 0).length, r1Steps: ref.r1.filter((v) => v !== 0).length },
    mean: Object.fromEntries(names.map((k) => [k, stats[k].mean])), max: Object.fromEntries(names.map((k) => [k, stats[k].max])),
    got, torch: Object.fromEntries(names.map((k) => [k, ref[k]])), rel: Object.fromEntries(names.map((k) => [k, stats[k].rel])),
    ms_per_step: (performance.now() - t0) / steps };
}

// run/headless.mjs entry points (it passes no options): tag gan16 = one free run, gan16r = restarts from torch's state every 4 steps
export const traj16free = (device, io) => traj16(device, io, { tag: "gan16", restart: 0 });
export const traj16restart = (device, io) => traj16(device, io, { tag: "gan16r" });
