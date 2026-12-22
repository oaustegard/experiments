// GPU Bridge job: train Ettin-17m (rank-8 LoRA and decision head) on Jev's difficulty ratings, one run per fold and seed.
// inputs: ids, off (u32), gold (f32, n x 4), fold, val (i32) from student_data.py, meta {pos, pad},
//   cfg { sha, seeds, folds, epochs, lr, sizes }. sizes: training turns to use (0 = all). The trainer is ettin-wgsl-train's.
// returns z_<size>_<seed> (f32, n x 4 logits; each held-out turn from the run that did not see its session, others NaN)
//   and runs[] with each run's validation loss per epoch.
const { ids, off, gold, fold, val, meta, cfg } = ctx.inputs;
const root = cfg.root ?? `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/`, code = root + "decider-lora-creator/web/", base = root + "adapter-library/web/models/base31/";
ctx.progress(0.01, "loading code");
const C = await ctx.importModule(code + "creator.js"), Bk = await ctx.importModule(code + "backends.js");
const device = await ctx.gpu(), n = off.length - 1;
const manifest = JSON.parse(new TextDecoder().decode(await ctx.fetchBytes(base + "manifest.json"))), wb = await ctx.fetchBytes(base + "weights.bin");
const exs = Array.from({ length: n }, (_, i) => ({ i, key: String(i), q: "effort", type: "choice", ids: Array.from(ids.slice(off[i], off[i + 1])), pos: meta.pos, target: Array.from(gold.slice(i * 4, i * 4 + 4)) }));
const maxLen = Math.max(...exs.map((e) => e.ids.length));
const lb = await Bk.LoraBackend.create(device, manifest, wb.buffer.slice(wb.byteOffset, wb.byteOffset + wb.byteLength), { module: root + "ettin-wgsl-train/web/train.js", pad: meta.pad, maxSeqs: 16, maxRows: 16 * maxLen });
const { seeds = [0], folds = [0, 1, 2], epochs = 8, lr = 5e-4, sizes = [0], limit = 0 } = cfg;
const out = { sha: cfg.sha, maxLen, epochs, lr, runs: [] }, total = seeds.length * folds.length * sizes.length;
let k = 0;
for (const size of sizes) for (const seed of seeds) {
  const z = new Float32Array(n * 4).fill(NaN);
  for (const f of folds) {
    let tr = exs.filter((e) => fold[e.i] !== f && !val[e.i]), va = exs.filter((e) => fold[e.i] !== f && val[e.i]), te = exs.filter((e) => fold[e.i] === f);
    if (size) tr = C.shuffle(tr, C.rng(seed + 31)).slice(0, size);
    if (limit) { tr = tr.slice(0, limit); va = va.slice(0, limit); te = te.slice(0, limit); }
    const st = C.scratchSpike(manifest, { seed });
    await lb.loadSpike(st.sm, st.bytes);
    const t0 = performance.now(), hist = [];
    const res = await C.train(lb, { train: tr, val: va, test: te }, { epochs, lr, bs: 16, seed, startCandidate: false }, (e) => {
      if (e.kind === "step" && e.step % 20 === 0) ctx.progress(0.02 + 0.98 * (k + e.step / e.of) / total, `size ${size || "all"} seed ${seed} fold ${f}: step ${e.step}/${e.of}`);
      if (e.kind === "epoch") hist.push({ epoch: e.epoch, train: e.trainLoss, val_kl: e.val.kl, val_acc: e.val.accuracy });
    });
    const q = await lb.score(te);   // train() leaves the epoch with the lowest validation loss loaded
    te.forEach((e, j) => z.set(q[j], e.i * 4));
    out.runs.push({ size, seed, fold: f, n_train: tr.length, n_val: va.length, n_test: te.length, best_epoch: res.bestEpoch, temp: res.temps.choice, test_kl: res.test.kl, prior_kl: res.prior.kl, hist, ms: performance.now() - t0 });
    ctx.log(`size ${size || "all"} seed ${seed} fold ${f}: test KL ${res.test.kl.toFixed(3)} (prior ${res.prior.kl.toFixed(3)}), epoch ${res.bestEpoch}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    k++;
  }
  out[`z_${size}_${seed}`] = z;
}
return out;
