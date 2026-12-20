// Replay check of web/train/tag_train.js against run/tag_ref.py's torch run (fixtures/tag<res>/), run by run/tag_check.mjs in headless
// Chromium on SwiftShader. Fresh from the teacher-derived init, the same schedule, the same steps: per-step loss, the EMA parameters
// after the last step, the f16 export and the resume-from-f16 path.
import { createSession, train, teacherInit, exportWeights, f32Array } from "./tag_train.js";
import { paramLayout } from "./unet.js";

const relL2 = (a, b, c = null) => { let n = 0, d = 0; for (let i = 0; i < b.length; i++) { const e = a[i] - b[i]; n += e * e; const r = c ? b[i] - c[i] : b[i]; d += r * r; } return Math.sqrt(n) / Math.max(Math.sqrt(d), 1e-30); };

export async function check(device, io, { res = 32, dirSuffix = "", lossTol = 1e-3, emaTol = 1e-3 } = {}) {
  const dir = `fixtures/tag${res}${dirSuffix}`, lines = [], say = (s) => { lines.push(s); io.log(s); };
  const ref = await io.fetchJson(`${dir}/ref.json`), cfg = ref.cfg;
  const man = await io.fetchJson(`${dir}/manifest.json`), teacherManifest = await io.fetchJson("web/model/manifest.json");
  const weights = new Uint16Array(await io.fetchBytes(`${dir}/teacher.bin`));
  const emaRef = new Float32Array(await io.fetchBytes(`${dir}/ema.bin`));
  const sch = { idx: new Uint32Array(await io.fetchBytes(`${dir}/schedule/idx.bin`)), flip: new Uint8Array(await io.fetchBytes(`${dir}/schedule/flip.bin`)),
    kept: new Uint8Array(await io.fetchBytes(`${dir}/schedule/kept.bin`)), drop: new Uint8Array(await io.fetchBytes(`${dir}/schedule/drop.bin`)) };
  const T = cfg.T, vocab = { names: man.names, slots: man.slots };
  const t0 = performance.now();
  const S = await createSession(device, { res: cfg.res, bs: cfg.bs, micro: cfg.micro, T, init: { teacher: { weights, manifest: teacherManifest, vocab } } });
  say(`tag${res}: T=${T}, batch ${cfg.bs} as ${cfg.bs / cfg.micro} micro-batch(es) of ${cfg.micro}, ${cfg.steps} steps, init "${S.how}", compiled in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  const init = teacherInit(weights, teacherManifest, vocab);
  const r = await train(device, io, { session: S, schedule: sch, dataBase: dir, cache: new Map(), seed: cfg.seed, steps: cfg.steps, lr: cfg.lr, lr_emb: cfg.lr_emb ?? cfg.lr, warmup: cfg.warmup, ema: cfg.ema, readEvery: 5 });
  say(`trained ${r.steps_done} steps in ${(r.wall_ms / 1000).toFixed(1)} s (SwiftShader, not a speed number)`);
  let sum = 0, worst = 0;
  say("step  wgsl loss   torch loss   rel diff");
  r.losses.forEach((l, i) => { const d = Math.abs(l - ref.loss[i]) / Math.abs(ref.loss[i]); sum += d; worst = Math.max(worst, d); say(`${String(i).padStart(4)}  ${l.toFixed(6)}  ${ref.loss[i].toFixed(6)}  ${d.toExponential(2)}`); });
  const meanLoss = sum / r.losses.length;
  const ema = await S.tr.read(S.tr.EMA);
  // the reference's flat order is named_parameters order; the trainer's flat layout (conv weights permuted) is compared tensor by tensor
  const { unpack } = await import("./unet.js");
  const ut = unpack(ema, T), ui = unpack(init, T);
  let o = 0, nn = 0, nd = 0, nr = 0;
  for (let k = 0; k < cfg.names.length; k++) {
    const nm = cfg.names[k], n = cfg.sizes[k], a = ut[nm], b = emaRef.subarray(o, o + n), c = ui[nm];
    if (a.length !== n) throw new Error(`${nm}: ${a.length} vs ${n}`);
    for (let i = 0; i < n; i++) { const e = a[i] - b[i]; nn += e * e; nr += b[i] * b[i]; const dd = b[i] - c[i]; nd += dd * dd; }
    o += n;
  }
  const emaRel = Math.sqrt(nn / nr), emaDelta = Math.sqrt(nn / Math.max(nd, 1e-30));
  say(`mean per-step loss rel diff ${meanLoss.toExponential(2)} (worst ${worst.toExponential(2)})`);
  say(`EMA vs torch after ${cfg.steps} steps: rel L2 ${emaRel.toExponential(2)}; relative to how far the EMA moved from the init (|ema - init| / |torch ema - init|): ${emaDelta.toExponential(2)} (movement itself ${(Math.sqrt(nd) / Math.sqrt(nr)).toExponential(2)} of |ema|)`);
  // f16 export, then resume from it
  const names = man.names, ex = exportWeights(ema, T, teacherManifest, names);
  const back = f32Array(ex.weights);
  let en = 0, ed = 0;
  const bt = unpack(ema, T); const dec = {}; for (const [k, [off, shape]] of Object.entries(ex.manifest.tensors)) dec[k] = back.subarray(off, off + shape.reduce((x, y) => x * y, 1));
  for (const k of Object.keys(bt)) for (let i = 0; i < bt[k].length; i++) { const e = dec[k][i] - bt[k][i]; en += e * e; ed += bt[k][i] * bt[k][i]; }
  const f16Rel = Math.sqrt(en / ed);
  const S2 = await createSession(device, { res: cfg.res, bs: cfg.bs, micro: cfg.micro, T, init: { ema16: ex.weights, teacherManifest, step: cfg.steps } });
  const p2 = await S2.tr.read(S2.tr.PRM), e2 = await S2.tr.read(S2.tr.EMA), v2 = await S2.tr.read(S2.tr.AV);
  const bp = unpack(p2, T); let rn = 0, rd = 0;
  for (const k of Object.keys(bp)) for (let i = 0; i < bp[k].length; i++) { const e = bp[k][i] - dec[k][i]; rn += e * e; rd += dec[k][i] * dec[k][i]; }
  const vmax = v2.reduce((a, b) => Math.max(a, Math.abs(b)), 0), emaEq = relL2(e2, p2);
  say(`f16 export: ${ex.weights.length} values, rel L2 vs the f32 EMA ${f16Rel.toExponential(2)}, manifest.n ${ex.manifest.n}, nclass ${ex.manifest.nclass}, names[0..2] ${names.slice(0, 3).join("|")}`);
  say(`resume from f16: init "${S2.how}", step ${S2.step}, params vs decoded f16 ${Math.sqrt(rn / rd).toExponential(2)}, EMA == params ${emaEq.toExponential(2)}, Adam v max ${vmax}`);
  const ok = Number.isFinite(meanLoss) && meanLoss <= lossTol && Number.isFinite(emaRel) && emaRel <= emaTol && f16Rel <= 1e-3 && S2.how === "ema16" && Math.sqrt(rn / rd) < 1e-6 && vmax === 0;
  say(`${ok ? "PASS" : "FAIL"}: mean loss rel diff ${meanLoss.toExponential(2)} (<= ${lossTol}), EMA rel L2 ${emaRel.toExponential(2)} (<= ${emaTol}), EMA movement rel ${emaDelta.toExponential(2)}`);
  return { ok, lines, meanLoss, worst, emaRel, emaDelta };
}
