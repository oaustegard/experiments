// Checks of web/lpips.js and of the LPIPS term of the trainer, against torch (run/lpips_ref.py, run/reference.py traj --lpips).
//   node run/headless.mjs lpips_check:fixture [out.json] --kit /home/user/webgpu-kit   LPIPS alone vs torch float64
//   node run/headless.mjs lpips_check:traj16  [out.json] --kit /home/user/webgpu-kit   L1 + LPIPS trajectory vs torch
//
// fixture: value and d value / d x of fixtures/lpips (two 256 x 256 holdout pairs, float64 torch) against the module's
//   forward and backward (clamp on, scale 1); plus two self-checks the fixture cannot make: backward with acc = 1 adds
//   (scale changed to 0.25 in between), and pixels outside [-1, 1] give the value of the clamped image and a zero gradient.
// traj16: the 16 -> 64 upsampler for a few tens of steps with loss L1 + w * LPIPS(clamp(sr), hi) on ConvTrainer
//   (recordAccumulate, adamStep, recordEma) on the batches run/reference.py traj dumped (fixtures/traj/<tag>), against the
//   per-step losses torch recorded (results/torch_traj_<tag>.json).
import { SpecRunner } from "./webgpu-kit/train/spec.js";
import { Lpips, lpipsKernels, loadLpipsWeights } from "./lpips.js";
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
  return { relL2: Math.sqrt(num / Math.max(den, 1e-300)), maxOverMax: maxErr / Math.max(maxRef, 1e-300) };
}

export async function fixture(device, io, { dir = "fixtures/lpips", tol = 1e-4 } = {}) {
  const fx = await io.fetchJson(`${dir}/fixture.json`);
  const [N, , H] = fx.shape, CHW = 3 * H * H;
  const x = await f32(io, `${dir}/x.f32.bin`), y = await f32(io, `${dir}/y.f32.bin`);
  const gx = (await f64(io, `${dir}/fixture.bin`)).subarray(0, N * CHW);
  const rn = new SpecRunner(device);
  await rn.compile(lpipsKernels());
  const { weights, layout } = await loadLpipsWeights(io, dir);
  const lp = new Lpips(rn, { N, res: H, weights, layout });
  const bX = rn.buf("x", N * CHW, x), bY = rn.buf("y", N * CHW, y), bD = rn.buf("dx", N * CHW);
  const t0 = performance.now();
  lp.setScale(1);
  lp.recordForward({ SR: bX, T: bY });
  lp.recordBackward({ SR: bX, DSR: bD, acc: 0 });
  const val = await rn.read(lp.OUT, N), grad = await rn.read(bD, N * CHW);
  const ms = performance.now() - t0;
  const pairs = [];
  for (let n = 0; n < N; n++) {
    const e = errs(grad.subarray(n * CHW, (n + 1) * CHW), gx.subarray(n * CHW, (n + 1) * CHW));
    pairs.push({ idx: fx.idx[n], value: val[n], torch: fx.value[n], relValue: Math.abs(val[n] - fx.value[n]) / Math.abs(fx.value[n]),
      gradRelL2: e.relL2, gradMaxOverMax: e.maxOverMax });
    io.log(`pair ${n}: value ${val[n].toFixed(8)} torch ${fx.value[n].toFixed(8)} rel ${pairs[n].relValue.toExponential(2)}; grad relL2 ${e.relL2.toExponential(2)} max/max ${e.maxOverMax.toExponential(2)}`);
  }
  // acc = 1 adds, and the scale multiplies: after a second backward at scale 0.25 the buffer holds 1.25 x the gradient
  lp.setScale(0.25);
  lp.recordBackward({ SR: bX, DSR: bD, acc: 1 });
  const g2 = await rn.read(bD, N * CHW);
  const acc = errs(g2, Float64Array.from(gx, (v) => 1.25 * v));
  // clamp: push every 7th pixel of x to +-2; its value must be that of clamp(x2), the gradient zero at those pixels
  const x2 = Float32Array.from(x, (v, i) => (i % 7 === 0 ? (i % 2 ? 2 : -2) : v)), xc = x2.map((v) => Math.min(1, Math.max(-1, v)));
  const bX2 = rn.buf("x2", N * CHW, x2), bXc = rn.buf("xc", N * CHW, xc), bD2 = rn.buf("dx2", N * CHW), bDc = rn.buf("dxc", N * CHW);
  lp.setScale(1);
  lp.recordForward({ SR: bX2, T: bY }); lp.recordBackward({ SR: bX2, DSR: bD2, acc: 0 });
  const v2 = await rn.read(lp.OUT, N), d2 = await rn.read(bD2, N * CHW);
  lp.recordForward({ SR: bXc, T: bY }); lp.recordBackward({ SR: bXc, DSR: bDc, acc: 0 });
  const vc = await rn.read(lp.OUT, N), dc = await rn.read(bDc, N * CHW);
  let maxDv = 0, maxInside = 0, maxOutside = 0;
  for (let n = 0; n < N; n++) maxDv = Math.max(maxDv, Math.abs(v2[n] - vc[n]));
  for (let i = 0; i < N * CHW; i++) {
    if (Math.abs(x2[i]) > 1) maxOutside = Math.max(maxOutside, Math.abs(d2[i]));
    else maxInside = Math.max(maxInside, Math.abs(d2[i] - dc[i]));
  }
  const clamp = { maxValueDiff: maxDv, maxGradDiffInside: maxInside, maxGradOutside: maxOutside };
  const ok = pairs.every((p) => p.relValue <= tol && p.gradRelL2 <= tol && p.gradMaxOverMax <= tol) && acc.maxOverMax <= tol
    && maxDv === 0 && maxInside === 0 && maxOutside === 0;
  io.log(`acc/scale check rel ${acc.maxOverMax.toExponential(2)}; clamp ${JSON.stringify(clamp)}; ${ms.toFixed(0)} ms`);
  return { ok, tol, shape: fx.shape, pairs, acc, clamp, ms };
}

// ---- trajectory ----------------------------------------------------------------------------------------------
// opts: tag (fixtures/traj/<tag>/{lo,hi}.f32.bin and results/torch_traj_<tag>.json), tol (mean per-step relative loss difference)
export async function traj16(device, io, { tag = "lp16", tol = 1e-3 } = {}) {
  const ref = await io.fetchJson(`results/torch_traj_${tag}.json`);
  const { steps, bs, lpips_w: w, lo, hi } = ref;
  if (!(w > 0)) throw new Error(`results/torch_traj_${tag}.json has no lpips weight`);
  const lpdata = await loadLpipsWeights(io, "fixtures/lpips");
  const params0 = await f32(io, "fixtures/traj/params0.f32.bin");
  const LO = await f32(io, `fixtures/traj/${tag}/lo.f32.bin`), HI = await f32(io, `fixtures/traj/${tag}/hi.f32.bin`);
  const nLo = bs * 3 * lo * lo, nHi = bs * 3 * hi * hi;
  if (LO.length !== steps * nLo || HI.length !== steps * nHi) throw new Error(`batch files: ${LO.length}/${HI.length} floats, expected ${steps * nLo}/${steps * nHi}`);
  const tr = await ConvTrainer.create(device, { ops: upsampleLayout(), N: bs, res: lo, lpips: { w, ...lpdata } });
  tr.setParams(params0);
  const loss = [], l1 = [], lp = [];
  const t0 = performance.now();
  for (let t = 0; t < steps; t++) {
    tr.zeroGrad();
    tr.loadInput(LO.subarray(t * nLo, (t + 1) * nLo));
    tr.loadTarget(HI.subarray(t * nHi, (t + 1) * nHi));
    tr.recordAccumulate({ inv: 1 / (bs * 3 * hi * hi), invImg: 1 / bs, slot: 0 });
    const a = (await tr.read(tr.LOSS, 1))[0], b = (await tr.read(tr.LPLOSS, 1))[0];
    l1.push(a); lp.push(b); loss.push(a + w * b);
    tr.adamStep({ lr: ref.optim.lr, step: t + 1, b1: ref.optim.betas[0], b2: ref.optim.betas[1], eps: ref.optim.eps, clip: ref.optim.clip });
    tr.recordEma(ConvTrainer.emaDecay(t));
    if (t % 5 === 0) io.log(`step ${t + 1}/${steps} loss ${loss[t].toFixed(6)} torch ${ref.loss[t].toFixed(6)} (l1 ${a.toFixed(6)} lpips ${b.toFixed(6)})`);
  }
  const rel = loss.map((v, i) => Math.abs(v - ref.loss[i]) / Math.abs(ref.loss[i]));
  const relL1 = l1.map((v, i) => Math.abs(v - ref.l1[i]) / Math.abs(ref.l1[i]));
  const relLp = lp.map((v, i) => Math.abs(v - ref.lpips[i]) / Math.abs(ref.lpips[i]));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const finite = loss.every(Number.isFinite);
  return { ok: finite && mean(rel) <= tol, tol, steps, bs, lpips_w: w, lo, hi, meanRel: mean(rel), maxRel: Math.max(...rel),
    meanRelL1: mean(relL1), meanRelLpips: mean(relLp), loss, l1, lpips: lp, torch_loss: ref.loss, torch_l1: ref.l1, torch_lpips: ref.lpips,
    rel, ms_per_step: (performance.now() - t0) / steps };
}
