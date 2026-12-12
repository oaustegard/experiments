// GPU Bridge job body (async function (ctx)): the page's whole pipeline on a public test set, on a real GPU.
// Inputs (run/bridge_inputs.py): cfg { sha, data, seeds, runs: [{ name, mode, hard, steps, P, rank, lr, seeds }] }, docs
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
// The corpus goes up once per tab: a job that sends docs and queries caches them under cfg.data, and a
// later job with the same cfg.data and no such inputs reads the cache.
const key = `elc:data:${cfg.data ?? "default"}`;
if (ctx.inputs.docs) ctx.cache.set(key, { docs: ctx.inputs.docs, queries: ctx.inputs.queries });
const data = ctx.cache.get(key);
if (!data) throw new Error(`no docs input and nothing cached for ${key} in this tab`);
const docs = dec(data.docs).trim().split("\n").map((l) => JSON.parse(l));
const Q = JSON.parse(dec(data.queries));
const device = await ctx.gpu();
const out = { sha: cfg.sha, cfg, describe: ctx.describe ? await ctx.describe() : null, n_docs: docs.length, runs: [] };
let t = performance.now();
const lap = () => { const d = performance.now() - t; t = performance.now(); return Math.round(d); };
const model = await C.loadModel(C.MODEL_BASE);
out.model = { sha256: model.sha256, bytes: model.weights.length, loadMs: lap() };
const chunks = docs.map((d) => ({ id: d.id, text: d.text, meta: {} }));
const qids = Q.test.map((q) => model.encode(q.query, model.queryPrompt));
const maxP = Math.max(...cfg.runs.map((r) => r.P ?? 32));
const seeds = cfg.seeds ?? [cfg.seed ?? 0];
const creators = new Map();
const creator = async (rank) => {
  if (creators.has(rank)) return creators.get(rank);
  lap();
  const cr = await C.Creator.create(device, model, { rank, maxPairs: maxP });
  cr.setCorpus(chunks);
  out.setup ??= { trainerInitMs: Math.round(cr.initMs), tokenizeMs: lap(), truncated: cr.truncated };
  creators.set(rank, cr);
  return cr;
};
const top = async (cr, D) => {
  const qv = await cr.trainer.embed(qids), o = new Int32Array(qids.length * 10);
  for (let i = 0; i < qids.length; i++) C.topK(qv.subarray(i * cr.dim, (i + 1) * cr.dim), D, cr.dim, 10).forEach((h, j) => { o[i * 10 + j] = h.doc; });
  return o;
};
// the split of the imported queries and the cloze probes depend on the seed; the base vectors do not
const forSeed = (cr, seed) => {
  cr.setQueries(Q.train.map((p) => ({ query: p.query, doc: p.doc })), seed);
  cr.planProbes(200, seed);
  cr.baseVecs = base;
};
const cr0 = await creator(cfg.runs[0].rank ?? 2);
lap();
const base = await cr0.embedCorpus(null, (n, tot) => ctx.progress(0.02 + 0.08 * n / tot, `base vectors ${n}/${tot}`));
out.embedBaseMs = lap();
out.top_base = await top(cr0, base);
out.before = {};
const jobs = [];
for (const seed of seeds) for (const r of cfg.runs) if (!r.seeds || r.seeds.includes(seed)) jobs.push({ seed, r });
let seedNow = null;
for (let k = 0; k < jobs.length; k++) {
  const { seed, r } = jobs[k], cr = await creator(r.rank ?? 2), f0 = 0.1 + 0.9 * k / jobs.length, fw = 0.9 / jobs.length;
  const name = seeds.length > 1 ? `${r.name}_s${seed}` : r.name;
  forSeed(cr, seed);
  if (seed !== seedNow) {
    seedNow = seed;
    cr.trainer.setParams(cr.zero);
    out.before[seed] = { ...(await cr.evaluate(base)), probes: cr.probes.length, qtrain: cr.qpairs.length, qtest: cr.qtest.length };
    ctx.log(`base, seed ${seed}: ${JSON.stringify(out.before[seed])}`);
  }
  const o = { name, seed, run: r };
  try {
    const res = await cr.train({ steps: r.steps ?? 300, P: r.P ?? 32, lr: r.lr ?? 5e-4, mode: r.mode ?? "cloze", hard: r.hard !== false, seed,
      onStep: ({ step, steps, loss, msPerStep }) => ctx.progress(f0 + 0.7 * fw * step / steps, `${name}: step ${step}/${steps} loss ${loss.toFixed(3)} ${Math.round(msPerStep)} ms/step`) });
    o.trainMs = Math.round(res.ms); o.msPerStep = res.ms / res.steps; lap();
    const vecs = await cr.embedCorpus(res.flat, (n, tot) => ctx.progress(f0 + fw * (0.7 + 0.25 * n / tot), `${name}: vectors ${n}/${tot}`));
    o.embedMs = lap();
    o.after = await cr.evaluate(vecs);
    out[`top_${name}`] = await top(cr, vecs);
    out[`losses_${name}`] = Float32Array.from(res.losses);
    out[`adapter_${name}`] = cr.adapterFile({ job: "bridge_scifact", name, steps: res.steps, P: r.P ?? 32, mode: r.mode ?? "cloze", hard: r.hard !== false, seed });
    ctx.log(`${name}: ${JSON.stringify(o.after)}; ${o.msPerStep.toFixed(1)} ms/step`);
  } catch (e) { o.error = String(e?.stack ?? e); ctx.log(`${name}: FAILED ${o.error}`); }
  out.runs.push(o);
}
return out;
