// Time-boxed training loop and holdout evaluation on ConvTrainer, plus the headless smoke (train_run:smoke).
//
//   train(device, io, cfg) -> { state, loss[], l1[], lpips[], ms_per_step, steps_done, evals[] }
//   evalHoldout(trainer, params, holdoutIdx, ctx) -> mean PSNR (dB) of the net on holdout images
//
// cfg: { schedule: { idx, flip, sigma, blur } (typed arrays [steps_total * bs], or { dir } of idx/flip/sigma/blur .bin
//        files read through io.fetchBytes), seed (noise seed of the schedule), bs, micro (images per micro-batch,
//        divides bs), lr, steps (to run), minutes (wall-clock box), params0 | state { params, m, v, ema, step },
//        readEvery (steps per loss readback, default 16), evalEvery + holdout (idx array) + evalN, evalOn
//        ("ema" | "params"), cache (Map from loadShards, reused across calls), shardBase, manifest,
//        lpips (weight w: loss = L1 + w * LPIPS(clamp(sr), hi), as upsample.py; 0 or absent = L1 only, as before),
//        lpips_url (directory holding alex_weights.bin and alex_layout.json, read through io; default fixtures/lpips),
//        lpips_data ({ weights: Float32Array, layout } already loaded, e.g. cached by a bridge job; wins over lpips_url),
//        gan (weight w > 0: adds w * mean softplus(-D(sr)) once step >= gan_start, and trains the MP discriminator of
//        web/mpdisc.js on the batches as upsample.py with --r1-mode fd and no ADA; 0 or absent = no GAN, as before),
//        gan_start (2000), r1 (1.0; 0 = no R1), r1_every (4), r1_sigma (0.02), lr_d (1e-3), d_chans (channel list; default
//        by the output size, upsample.py's at 256), d_params0 (Float32Array, the D's flat initial weights, mpdisc_ref.py's
//        layout) | state.d_params (+ d_m, d_v) }
//        D trains from step gan_start - 500 with Adam (0, 0.99), clip 1, renorm; its Adam step count starts there.
//        R1's e: the data noise kernel with seed (cfg.seed ^ R1_SEED_XOR), step t * nm + micro-batch index (R1_SEED_XOR below).
// loss[] is the step's total (L1 + w * LPIPS + gan * gan_g); l1[] and lpips[] are its parts (lpips[] unweighted, [] without LPIPS);
// with the GAN, gan_g[] (0 before gan_start), gan_d[] (0 before D starts) and r1[] (0 on steps without R1) are the unweighted
// means over the batch (gan_d without the R1 term), and state also carries d_params, d_m, d_v.
// A step is global: state.step is the schedule row the next step uses and Adam's step count, so a returned state
// resumes the same trajectory. Per step: zero grads, micro-batches accumulate (loss and gradient scaled by the
// full batch), clip + Adam, EMA with d = min(0.999, (1 + t) / (10 + t)), as run/reference.py traj.
import { createUpsampler } from "./upsampler.js";
import { ConvTrainer } from "./convnet.js";
import { loadShards, shardsFor, BatchAssembler } from "./data.js";

// R1's e ~ N(0, I) is the data noise kernel's with this seed (cfg.seed ^ R1_SEED_XOR) and step t * nm + micro-batch index;
// run/reference.py traj --gan mirrors it.
export const R1_SEED_XOR = 0x2545f491;

async function scheduleArrays(io, sch) {
  if (!sch.dir) return sch;
  const get = async (n, T) => new T(await io.fetchBytes(`${sch.dir}/${n}.bin`));
  return { idx: await get("idx", Uint32Array), flip: await get("flip", Uint32Array),
    sigma: await get("sigma", Float32Array), blur: await get("blur", Uint32Array) };
}

// Mean PSNR over holdoutIdx (global image indices; their shards must be loaded in ctx.cache). The trainer's N is
// the chunk size; the last chunk is padded by repeating its first image and the padding is ignored.
// ctx: { cache, assembler? }. PSNR as upsample.py: clamp to [-1, 1], mse over CHW, 10 log10(4 / mse), mean over images.
export async function evalHoldout(trainer, params, holdoutIdx, ctx) {
  const N = trainer.N, CHW = 3 * 256 * 256;
  const asm = ctx.assembler?.bs === N ? ctx.assembler : new BatchAssembler(trainer, ctx.cache, { bs: N });
  trainer.setParams(params, { ema: false });
  const OUT = trainer.buf("psnr", N);
  const zeros = new Uint32Array(N), sig = new Float32Array(N);
  const psnr = [];
  for (let s = 0; s < holdoutIdx.length; s += N) {
    const ids = Array.from({ length: N }, (_, i) => holdoutIdx[Math.min(s + i, holdoutIdx.length - 1)]);
    const valid = Math.min(N, holdoutIdx.length - s);
    await asm.assemble({ ids, flip: zeros, sigma: sig, blur: zeros, degrade: false });
    await asm.toTrainer(trainer, 0, N);
    trainer.recordForward();
    trainer.op("sqdiff_img", [trainer.out.buf, trainer.T, OUT], { N, CHW }, N);
    const sq = await trainer.read(OUT, N);
    for (let i = 0; i < valid; i++) psnr.push(10 * Math.log10(4 / (sq[i] / CHW)));
  }
  OUT.destroy();
  return psnr.reduce((a, b) => a + b, 0) / psnr.length;
}

export async function train(device, io, cfg) {
  const { bs, micro = bs, lr = 2e-4, steps, minutes = Infinity, seed = 0, evalEvery = 0, holdout = null, evalN = 4,
    evalOn = "ema", shardBase = "fixtures/shards" } = cfg;
  if (bs % micro) throw new Error(`micro ${micro} does not divide bs ${bs}`);
  const nm = bs / micro;
  const sch = await scheduleArrays(io, cfg.schedule);
  const st = cfg.state ?? { params: cfg.params0, step: 0 };
  if (!st.params) throw new Error("train: params0 or state.params");
  const t0step = st.step ?? 0, end = t0step + steps;
  if (sch.idx.length < end * bs) throw new Error(`schedule has ${sch.idx.length / bs} steps, need ${end}`);
  const cache = cfg.cache ?? new Map();
  const used = new Set();
  for (let i = t0step * bs; i < end * bs; i++) used.add(sch.idx[i]);
  const { manifest } = await loadShards(device, io, { ids: shardsFor(cache.manifest ?? cfg.manifest ?? await io.fetchJson(`${shardBase}/manifest.json`), used),
    base: shardBase, manifest: cfg.manifest ?? null, cache });
  if (evalEvery && holdout) await loadShards(device, io, { ids: shardsFor(manifest, holdout), base: shardBase, manifest, cache });

  const lw = cfg.lpips > 0 ? cfg.lpips : 0;
  const lpdata = lw ? (cfg.lpips_data ?? await (await import("./lpips.js")).loadLpipsWeights(io, cfg.lpips_url ?? "fixtures/lpips")) : null;
  const gw = cfg.gan > 0 ? cfg.gan : 0;
  const gstart = cfg.gan_start ?? 2000, r1w = cfg.r1 ?? 1, r1e = cfg.r1_every ?? 4, r1s = cfg.r1_sigma ?? 0.02, lrd = cfg.lr_d ?? 1e-3;
  const dBase = Math.max(0, gstart - 500);
  const dp0 = gw ? (st.d_params ?? cfg.d_params0) : null;
  if (gw && !dp0) throw new Error("train: cfg.gan needs d_params0 or state.d_params");
  const tr = await createUpsampler(device, { N: micro, lpips: lw ? { w: lw, ...lpdata } : null,
    gan: gw ? { chans: cfg.d_chans ?? null, params: dp0, r1_sigma: r1s } : null });
  const asm = new BatchAssembler(tr, cache, { bs });
  tr.setParams(st.params, { ema: false });
  const wb = (b, a) => device.queue.writeBuffer(b, 0, a);
  wb(tr.EMA, st.ema ?? st.params);
  if (st.m) { wb(tr.AM, st.m); wb(tr.AV, st.v); }
  if (gw && st.d_m) { wb(tr.D.AM, st.d_m); wb(tr.D.AV, st.d_v); }
  const readEvery = Math.max(1, Math.min(cfg.readEvery ?? 16, Math.floor(64 / nm)));
  const inv = 1 / (bs * 3 * 256 * 256);
  const flags = [];
  const loss = [], l1s = [], lps = [], ggs = [], gds = [], r1s_ = [], evals = [];
  let evalTr = null, t = t0step;
  const T0 = performance.now();
  const doEval = async () => {
    evalTr ??= await createUpsampler(device, { N: evalN, train: false });
    const p = await tr.read(evalOn === "ema" ? tr.EMA : tr.PRM);
    const psnr = await evalHoldout(evalTr, p, holdout, { cache });
    evals.push({ step: t, psnr, on: evalOn });
    io.log?.(`eval step ${t}: ${psnr.toFixed(3)} dB`);
  };
  while (t < end && performance.now() - T0 < minutes * 60000) {
    const nb = Math.min(readEvery, end - t);
    for (let k = 0; k < nb; k++) {
      const rows = (a) => a.subarray(t * bs, (t + 1) * bs);
      tr.zeroGrad();
      const dOn = gw > 0 && t >= dBase, ganOn = gw > 0 && t >= gstart, doR1 = dOn && r1w > 0 && t % r1e === 0;
      if (dOn) tr.D.zeroGrad();
      await asm.assemble({ ids: rows(sch.idx), flip: rows(sch.flip), sigma: rows(sch.sigma), blur: rows(sch.blur), seed, step: t });
      for (let m = 0; m < nm; m++) {
        await asm.toTrainer(tr, m * micro, micro);
        tr.recordAccumulate({ inv, slot: k * nm + m, invImg: 1 / bs, gan: gw ? { w: gw, ganOn, dOn, doR1, nm, slot: k * nm + m,
          r1: r1w, r1_every: r1e, seed: (seed ^ R1_SEED_XOR) >>> 0, noiseStep: t * nm + m } : null });
      }
      tr.adamStep({ lr, step: t + 1 });
      tr.recordEma(ConvTrainer.emaDecay(t));
      if (dOn) tr.recordDStep({ lr: lrd, step: t - dBase + 1 });
      flags.push({ ganOn, dOn, doR1 });
      t++;
    }
    const l = await tr.read(tr.LOSS, nb * nm), lp = lw ? await tr.read(tr.LPLOSS, nb * nm) : null;
    const gl = gw ? await tr.read(tr.GLOSS, nb * nm * 4) : null;
    for (let k = 0; k < nb; k++) {
      let s = 0, q = 0, gg = 0, gd = 0, r1 = 0;
      for (let m = 0; m < nm; m++) {
        s += l[k * nm + m]; if (lp) q += lp[k * nm + m];
        if (gl) { const o = 4 * (k * nm + m); gg += gl[o] / nm; gd += gl[o + 1] / nm; r1 += gl[o + 2] / nm; }
      }
      const fl = flags[flags.length - nb + k];
      if (gl) { ggs.push(fl.ganOn ? gg : 0); gds.push(fl.dOn ? gd : 0); r1s_.push(fl.doR1 ? r1 : 0); }
      if (lp) { l1s.push(s); lps.push(q); loss.push(s + lw * q + (gl ? gw * ggs[ggs.length - 1] : 0)); }
      else if (gl) { l1s.push(s); loss.push(s + gw * ggs[ggs.length - 1]); }
      else loss.push(s);
    }
    cfg.progress?.(Math.min(0.99, Math.max((t - t0step) / (end - t0step), (performance.now() - T0) / (minutes * 60000))), `step ${t}/${end}`);
    io.log?.(`step ${t}/${end} loss ${loss[loss.length - 1].toFixed(6)}${lw ? ` (l1 ${l1s[l1s.length - 1].toFixed(6)} lpips ${lps[lps.length - 1].toFixed(6)})` : ""}${gw ? ` gan_g ${ggs[ggs.length - 1].toFixed(5)} gan_d ${gds[gds.length - 1].toFixed(5)} r1 ${r1s_[r1s_.length - 1].toFixed(4)}` : ""} ${((performance.now() - T0) / loss.length).toFixed(0)} ms/step`);
    if (evalEvery && holdout && Math.floor(t / evalEvery) > Math.floor((t - nb) / evalEvery)) await doEval();
  }
  const state = { params: await tr.read(tr.PRM), m: await tr.read(tr.AM), v: await tr.read(tr.AV), ema: await tr.read(tr.EMA), step: t };
  if (gw) Object.assign(state, { d_params: await tr.read(tr.D.W), d_m: await tr.read(tr.D.AM), d_v: await tr.read(tr.D.AV) });
  return { state, loss, l1: l1s, lpips: lps, ...(gw ? { gan_g: ggs, gan_d: gds, r1: r1s_ } : {}), ms_per_step: (performance.now() - T0) / Math.max(1, loss.length), steps_done: loss.length, evals, cache };
}

// ---- headless smoke: fixtures/smoke (run/smoke_ref.py) + fixtures/shards 0-1 + fixtures/traj/params0 -----------------
export async function smoke(device, io) {
  const sch = await io.fetchJson("fixtures/smoke/schedule.json"), exp = await io.fetchJson("fixtures/smoke/expected.json");
  const params0 = new Float32Array(await io.fetchBytes("fixtures/traj/params0.f32.bin"));
  const cache = new Map();
  const r = await train(device, io, { schedule: { dir: "fixtures/smoke" }, seed: sch.seed, bs: sch.bs, micro: sch.bs / 2,
    steps: sch.steps, params0, cache, readEvery: 1 });
  // the GPU data path against numpy's on step 2 (noise on both images, blur on one): elementwise
  const bs = sch.bs, ids = Array.from(new Uint32Array(await io.fetchBytes("fixtures/smoke/idx.bin"))).slice(bs, 2 * bs);
  const col = async (n, T) => Array.from(new T(await io.fetchBytes(`fixtures/smoke/${n}.bin`))).slice(bs, 2 * bs);
  const dtr = await createUpsampler(device, { N: bs, train: false });
  const asm = new BatchAssembler(dtr, cache, { bs });
  await asm.assemble({ ids, flip: await col("flip", Uint32Array), sigma: await col("sigma", Float32Array), blur: await col("blur", Uint32Array), seed: sch.seed, step: 1 });
  const gl = await dtr.read(asm.LO), gh = await dtr.read(asm.TGT);
  const nl = new Float32Array(await io.fetchBytes("fixtures/smoke/batch1_lo.f32.bin")), nh = new Float32Array(await io.fetchBytes("fixtures/smoke/batch1_hi.f32.bin"));
  const maxd = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
  const dataLo = maxd(gl, nl), dataHi = maxd(gh, nh);
  const rel = r.loss.map((l, i) => Math.abs(l - exp.loss[i]) / Math.abs(exp.loss[i]));
  // holdout eval on params0 (the same params torch scored), chunks of 2 so the last chunk is padded
  const tr = await createUpsampler(device, { N: 2, train: false });
  await loadShards(device, io, { ids: [0, 1], cache });
  const psnr = await evalHoldout(tr, params0, exp.holdout, { cache });
  const dPsnr = Math.abs(psnr - exp.psnr);
  const ok = rel.every((x) => x <= 1e-5) && dPsnr <= 0.01 && dataLo <= 1e-5 && dataHi <= 1e-6 && r.state.step === sch.steps && r.state.params.every(Number.isFinite);
  return { ok, dataLo, dataHi, loss: r.loss, torch_loss: exp.loss, rel, psnr, torch_psnr: exp.psnr, dPsnr, ms_per_step: r.ms_per_step,
    steps_done: r.steps_done };
}

// ---- headless smoke with LPIPS: the same 3-step schedule through train() with cfg.lpips, against run/smoke_ref.py --lpips ----
// (micro = bs / 2, so the LPIPS term is accumulated over two micro-batches per step; loss, L1 and LPIPS each within tol)
export async function smokeLpips(device, io, { tol = 1e-4 } = {}) {
  const sch = await io.fetchJson("fixtures/smoke/schedule.json"), exp = await io.fetchJson("fixtures/smoke/expected_lpips.json");
  const params0 = new Float32Array(await io.fetchBytes("fixtures/traj/params0.f32.bin"));
  const r = await train(device, io, { schedule: { dir: "fixtures/smoke" }, seed: sch.seed, bs: sch.bs, micro: sch.bs / 2,
    steps: sch.steps, params0, cache: new Map(), readEvery: 1, lpips: exp.lpips_w, lpips_url: "fixtures/lpips" });
  const rel = (a, b) => a.map((v, i) => Math.abs(v - b[i]) / Math.abs(b[i]));
  const rl = rel(r.loss, exp.loss), r1 = rel(r.l1, exp.l1), rp = rel(r.lpips, exp.lpips);
  const ok = [...rl, ...r1, ...rp].every((x) => x <= tol) && r.state.step === sch.steps && r.state.params.every(Number.isFinite);
  return { ok, tol, lpips_w: exp.lpips_w, loss: r.loss, torch_loss: exp.loss, relLoss: rl, l1: r.l1, torch_l1: exp.l1, relL1: r1,
    lpips: r.lpips, torch_lpips: exp.lpips, relLpips: rp, ms_per_step: r.ms_per_step, steps_done: r.steps_done };
}
