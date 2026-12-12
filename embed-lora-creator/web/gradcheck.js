// Gradient check of web/trainer.js against PyTorch in float64: loss, every gradient tensor, one AdamW
// step, and embed() against the reference vectors, on the batch in fixtures/gradcheck (run/reference.py).
// Runs in headless Chromium (run/headless.mjs gradcheck) or as a GPU Bridge job; get(path) fetches a
// file relative to the experiment directory, with model/ mapped to the e17c-t4-w8L63 package.
import { EmbedLoraTrainer } from "./trainer.js";

export async function gradcheck(device, get) {
  const meta = JSON.parse(new TextDecoder().decode(await get("fixtures/gradcheck/meta.json")));
  const bin = async (n, T = Float32Array) => new T((await get(`fixtures/gradcheck/${n}.bin`)).buffer.slice(0));
  const man = JSON.parse(new TextDecoder().decode(await get("model/manifest.json")));
  const weights = await get("model/model.onnx");
  const t0 = performance.now();
  const tr = await EmbedLoraTrainer.create(device, { manifest: man, weights, maxSeqs: meta.B, maxLen: meta.S, rank: meta.rank });
  const initMs = performance.now() - t0;
  if (tr.nParams !== meta.nParams) throw new Error(`layout mismatch: ${tr.nParams} vs ${meta.nParams}`);
  meta.layout.forEach((x, i) => { if (x.name !== tr.layout[i].name || x.offset !== tr.layout[i].offset) throw new Error(`layout ${x.name}`); });
  const p0 = await bin("params0"), gref = await bin("grads"), p1ref = await bin("params1"), vref = await bin("vecs");
  tr.setParams(p0);
  // embed() first: forward only, its own batching (sorted by length)
  const v = await tr.embed(meta.seqs);
  const OUT = tr.C.OUT, cos = [];
  for (let b = 0; b < meta.B; b++) { let s = 0; for (let k = 0; k < OUT; k++) s += v[b * OUT + k] * vref[b * OUT + k]; cos.push(s); }
  tr.loadBatch({ ids: await bin("ids", Int32Array), B: meta.B, S: meta.S, lens: await bin("lens", Int32Array) });
  const t1 = performance.now();
  tr.forwardBackward({ scale: meta.scale, slot: 0 });
  await tr.flush();
  const stepMs = performance.now() - t1;
  const loss = (await tr.read(tr.LOSS, 1))[0];
  const g = await tr.read(tr.GRD);
  const a = meta.adam;
  tr.adamStep({ lr: a.lr, wd: a.wd, step: a.step, clip: a.clip });
  const p1 = await tr.read(tr.PRM);
  const norm = (await tr.read(tr.NRM, 1))[0];
  const rel = (x, y, o, n) => {
    let num = 0, den = 0;
    for (let i = o; i < o + n; i++) { num += (x[i] - y[i]) ** 2; den += y[i] ** 2; }
    return den ? Math.sqrt(num / den) : Math.sqrt(num);
  };
  const tensors = meta.layout.map((x) => {
    const n = x.shape.reduce((u, w) => u * w, 1);
    return { name: x.name, n, gradRelErr: rel(g, gref, x.offset, n) };
  });
  const du = new Float32Array(p0.length), dr = new Float32Array(p0.length);
  let flips = 0;
  for (let i = 0; i < p0.length; i++) { du[i] = p1[i] - p0[i]; dr[i] = p1ref[i] - p0[i]; if (Math.sign(du[i]) !== Math.sign(dr[i])) flips++; }
  return {
    loss, lossRef: meta.loss, lossRelErr: Math.abs(loss - meta.loss) / Math.abs(meta.loss),
    gradNorm: norm, gradNormRef: meta.grad_norm,
    maxGradRelErr: Math.max(...tensors.map((t) => t.gradRelErr)), allGradRelErr: rel(g, gref, 0, g.length),
    updateRelErr: rel(du, dr, 0, du.length), updateSignFlips: flips, updateN: du.length,
    embedMinCos: Math.min(...cos), initMs, stepMs, batch: { B: meta.B, S: meta.S, lens: meta.lens },
    worst: tensors.slice().sort((x, y) => y.gradRelErr - x.gradRelErr).slice(0, 3),
  };
}
