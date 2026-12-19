// GPU Bridge job: web/train_run.js's training loop on a real GPU, code at a pushed experiments commit.
// Inputs: cfg = { sha, steps, bs, micro, lr, minutes, seed, readEvery, evalEvery, evalN, holdout?, lpips?, lpips_url? },
// schedule files idx/flip/sigma/blur (u8 views of the .bin files), and either params0 or a state
// (state_params, state_m, state_v, state_ema + cfg.state_step). Shards come from R2 and stay in ctx.cache
// (when the page keeps one) so a chained job does not download them again.
// cfg.lpips (weight w > 0) trains on L1 + w * LPIPS(alex) as upsample.py; cfg.lpips_url is then required: a directory URL
// holding alex_weights.bin and alex_layout.json (run/lpips_ref.py's files). Both are fetched with ctx.fetchBytes once and
// kept in ctx.cache. The result's loss is then the total, with l1 and lpips (unweighted) per step beside it.
const { cfg } = ctx.inputs;
const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/data/wgsl-conv-train/afhq256-v1";
const base = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/wgsl-conv-train/`;
ctx.progress(0.01, "loading code");
const { train } = await ctx.importModule(base + "web/train_run.js");
const f32 = (k) => { const v = ctx.inputs[k]; return v && new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)); };
const u32 = (k) => { const v = ctx.inputs[k]; return new Uint32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)); };
const io = {
  fetchBytes: async (p) => {
    const b = await ctx.fetchBytes(p.startsWith("r2/") ? `${R2}/${p.slice(3)}` : base + p);
    return b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b;
  },
  fetchJson: async (p) => JSON.parse(new TextDecoder().decode(new Uint8Array(await io.fetchBytes(p)))),
  log: (m) => ctx.log(String(m)),
};
const store = (ctx.cache ??= {});
const cache = (store.wctShards ??= new Map());
const device = await ctx.gpu();
ctx.log(`device reused: ${store.wctDevice === device}; cached shards: ${[...cache.keys()].filter((k) => k !== "manifest").length}`);
store.wctDevice = device;
let lpips_data;
if (cfg.lpips > 0) {
  if (!cfg.lpips_url) throw new Error("cfg.lpips_url is required with cfg.lpips (a directory with alex_weights.bin and alex_layout.json)");
  const key = cfg.lpips_url.replace(/\/$/, ""), lc = (store.wctLpips ??= new Map());
  const cached = lc.has(key);
  if (!cached) {
    const [wb, lb] = await Promise.all([ctx.fetchBytes(`${key}/alex_weights.bin`), ctx.fetchBytes(`${key}/alex_layout.json`)]);
    lc.set(key, { weights: new Float32Array(wb.buffer ? wb.buffer.slice(wb.byteOffset, wb.byteOffset + wb.byteLength) : wb),
      layout: JSON.parse(new TextDecoder().decode(lb)) });
  }
  lpips_data = lc.get(key);
  ctx.log(`lpips weights: ${lpips_data.weights.length} floats from ${key} (cached: ${cached})`);
}
const state = ctx.inputs.state_params
  ? { params: f32("state_params"), m: f32("state_m"), v: f32("state_v"), ema: f32("state_ema"), step: cfg.state_step }
  : null;
const t0 = performance.now();
const r = await train(device, io, {
  ...cfg, lpips_data, shardBase: "r2", cache,
  schedule: { idx: u32("idx"), flip: u32("flip"), sigma: f32("sigma"), blur: u32("blur") },
  params0: state ? undefined : f32("params0"), state,
  progress: (f, l) => ctx.progress(f, l),
});
const s = r.state;
return {
  steps_done: r.steps_done, ms_per_step: r.ms_per_step, evals: r.evals, step: s.step, wall_ms: performance.now() - t0,
  loss: Float32Array.from(r.loss), ...(r.lpips.length ? { l1: Float32Array.from(r.l1), lpips: Float32Array.from(r.lpips) } : {}), params: s.params, m: s.m, v: s.v, ema: s.ema,
};
