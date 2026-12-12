// GPU Bridge job body (async function (ctx)): the page's whole pipeline on a public test set, on a real GPU.
// Inputs (run/bridge_inputs.py): cfg { sha, seed, runs: [{ name, mode, hard, steps, P, rank, lr }] }, docs
// (UTF-8 JSON lines { id, text }) and queries (UTF-8 JSON { test: [{ query, rel }], train: [{ query, doc }] }).
// It loads the packed model from austegard.com, embeds the corpus with the base model, and for each run
// trains an adapter the way index.html does (web/creator.js), embeds the corpus again, and returns the top
// 10 documents of every test query, the cloze-probe scores, timings and the adapter file. The session
// scores nDCG@10 from the lists and re-scores each adapter in PyTorch (run/bridge_score.py).
const { cfg } = ctx.inputs;
const code = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/embed-lora-creator/web/`;
ctx.progress(0.01, "loading code");
const C = await ctx.importModule(code + "creator.js");
const dec = (u8) => new TextDecoder().decode(u8);
const docs = dec(ctx.inputs.docs).trim().split("\n").map((l) => JSON.parse(l));
const Q = JSON.parse(dec(ctx.inputs.queries));
const device = await ctx.gpu();
const out = { sha: cfg.sha, cfg, describe: ctx.describe ? await ctx.describe() : null, n_docs: docs.length, runs: [] };
let t = performance.now();
const lap = () => { const d = performance.now() - t; t = performance.now(); return Math.round(d); };
const model = await C.loadModel(C.MODEL_BASE);
out.model = { sha256: model.sha256, bytes: model.weights.length, loadMs: lap() };
const chunks = docs.map((d) => ({ id: d.id, text: d.text, meta: {} }));
const qids = Q.test.map((q) => model.encode(q.query, model.queryPrompt));
const maxP = Math.max(...cfg.runs.map((r) => r.P ?? 32));
const creators = new Map();
let base = null;
const creator = async (rank) => {
  if (creators.has(rank)) return creators.get(rank);
  lap();
  const cr = await C.Creator.create(device, model, { rank, maxPairs: maxP });
  cr.setCorpus(chunks);
  cr.setQueries(Q.train.map((p) => ({ query: p.query, doc: p.doc })), cfg.seed);
  cr.planProbes(200, cfg.seed);
  out.setup ??= { trainerInitMs: Math.round(cr.initMs), tokenizeMs: lap(), truncated: cr.truncated, probes: cr.probes.length, qtrain: cr.qpairs.length, qtest: cr.qtest.length };
  creators.set(rank, cr);
  return cr;
};
const top = async (cr, D) => {
  const qv = await cr.trainer.embed(qids), o = new Int32Array(qids.length * 10);
  for (let i = 0; i < qids.length; i++) C.topK(qv.subarray(i * cr.dim, (i + 1) * cr.dim), D, cr.dim, 10).forEach((h, j) => { o[i * 10 + j] = h.doc; });
  return o;
};
{
  const cr = await creator(cfg.runs[0].rank ?? 2);
  lap();
  base = await cr.embedCorpus(null, (n, tot) => ctx.progress(0.02 + 0.08 * n / tot, `base vectors ${n}/${tot}`));
  out.embedBaseMs = lap();
  cr.baseVecs = base;
  out.before = await cr.evaluate(base);
  out.top_base = await top(cr, base);
  out.evalBaseMs = lap();
  ctx.log(`base: ${JSON.stringify(out.before)}; embed ${out.embedBaseMs} ms`);
}
for (let k = 0; k < cfg.runs.length; k++) {
  const r = cfg.runs[k], cr = await creator(r.rank ?? 2), f0 = 0.1 + 0.9 * k / cfg.runs.length, fw = 0.9 / cfg.runs.length;
  cr.baseVecs = base;
  const o = { name: r.name, run: r };
  try {
    const res = await cr.train({ steps: r.steps ?? 300, P: r.P ?? 32, lr: r.lr ?? 5e-4, mode: r.mode ?? "cloze", hard: r.hard !== false, seed: r.seed ?? cfg.seed,
      onStep: ({ step, steps, loss, msPerStep }) => ctx.progress(f0 + 0.7 * fw * step / steps, `${r.name}: step ${step}/${steps} loss ${loss.toFixed(3)} ${Math.round(msPerStep)} ms/step`) });
    o.trainMs = Math.round(res.ms); o.msPerStep = res.ms / res.steps; lap();
    const vecs = await cr.embedCorpus(res.flat, (n, tot) => ctx.progress(f0 + fw * (0.7 + 0.25 * n / tot), `${r.name}: vectors ${n}/${tot}`));
    o.embedMs = lap();
    o.after = await cr.evaluate(vecs);
    out[`top_${r.name}`] = await top(cr, vecs);
    out[`losses_${r.name}`] = Float32Array.from(res.losses);
    out[`adapter_${r.name}`] = cr.adapterFile({ job: "bridge_scifact", name: r.name, steps: res.steps, P: r.P ?? 32, mode: r.mode ?? "cloze", hard: r.hard !== false, seed: r.seed ?? cfg.seed });
    ctx.log(`${r.name}: ${JSON.stringify(o.after)}; ${o.msPerStep.toFixed(1)} ms/step`);
  } catch (e) { o.error = String(e?.stack ?? e); ctx.log(`${r.name}: FAILED ${o.error}`); }
  out.runs.push(o);
}
return out;
