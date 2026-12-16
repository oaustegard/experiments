// gpu-bridge job (body of `async function (ctx)`): decompress golden .ilog files on a real GPU with the page's own code.
//   1. imports web/ from jsDelivr at the commit in cfg.sha; downloads model.safetensors, the tokenizer files and the pair
//      dictionary from Hugging Face and checks their sha256 (the weights are kept in ctx.cache across jobs)
//   2. per golden (test/golden-arch/<arch>/file.ilog at the same commit, or test/<dir>/<id>/ for an arch given as
//      "<dir>/<id>", such as "golden-bench/G8") and per decode plan { D, G, slots }: unzip, check the bytes against the
//      golden input, and time it
// Input: cfg (JSON: sha, arch: ["G1", "golden-bench/G8", ...], plans: [{ D, G, slots }, ...], maxRows, reps).
// Submit: gpu_bridge.py submit bench/bridge_unzip.js --id ilogs-web-N --input cfg=@'{"sha": "<40 hex>", ...}'
const { cfg } = ctx.inputs;
const root = cfg.root ?? `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/ilogs-web/`;   // root: a local test
const base = root + "web/";
// jsDelivr answers 403 now and then on a file it has not cached yet (seen from Oskar's Mac, 2026-12-16, while the same
// URL loaded in a tab): data files fall back to raw.githubusercontent.com, which sends CORS headers. Modules can't (text/plain).
const rawRoot = cfg.root ? null : `https://raw.githubusercontent.com/oaustegard/experiments/${cfg.sha}/ilogs-web/`;
const fetchData = async (u) => {
  try { return await ctx.fetchBytes(u); }
  catch (e) {
    if (!rawRoot || !u.startsWith(root) || /HTTP 404/.test(String(e))) throw e;
    ctx.log(`jsDelivr failed (${e.message}); raw: ${u.slice(root.length)}`);
    return await ctx.fetchBytes(rawRoot + u.slice(root.length));
  }
};
const { Engine } = await ctx.importModule(base + "engine.js");
const { safetensorsSource, HF } = await ctx.importModule(base + "source.js");
const { initGpu } = await ctx.importModule(base + "gpu.js");
const { CODEC_FILES } = await ctx.importModule(base + "model.js");
const { unzip } = await ctx.importModule(base + "codec/unzip.js");
const { buildDetokTable } = await ctx.importModule(base + "codec/detok.js");
const { parseNpy } = await ctx.importModule(base + "codec/npy.js");
const out = { device: null, files: [], runs: [], timings: {} };
const t0 = performance.now();
const lap = (k) => { out.timings[k] = Math.round(performance.now() - t0); };
const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");

let st = ctx.cache.get("ilogs-web");
if (!st || st.sha !== cfg.sha || !st.codec) {
  ctx.progress(null, "downloading the model");
  let bytes = ctx.cache.get("ilogs-lm-bytes");
  if (!bytes) {
    bytes = await ctx.fetchBytes(HF.url("model.safetensors"));
    const h = await hex(bytes);
    if (h !== HF.sha256) throw new Error(`model sha256 ${h} != ${HF.sha256}`);
    ctx.cache.set("ilogs-lm-bytes", bytes);
  }
  lap("model_bytes");
  const config = JSON.parse(new TextDecoder().decode(await ctx.fetchBytes(HF.url("config.json"))));
  const f = {};
  for (const [k, { f: name, sha256 }] of Object.entries(CODEC_FILES)) {
    f[k] = await ctx.fetchBytes(HF.url(name));
    const h = await hex(f[k]);
    if (h !== sha256) throw new Error(`${name} sha256 ${h} != ${sha256}`);
  }
  const dec = new TextDecoder();
  const codec = { detok: buildDetokTable(JSON.parse(dec.decode(f.tokenizer)), JSON.parse(dec.decode(f.tokenizerConfig))),
    pairs: Int32Array.from(parseNpy(f.pairs).data, Number) };
  ctx.cache.delete("ilogs-web");   // let a previous job's engine go before this one allocates
  const gpu = await initGpu({ log: (s) => ctx.log(s) });
  ctx.progress(null, "uploading weights");
  const eng = await Engine.create(gpu, { wgsl: base + "wgsl/", source: safetensorsSource(bytes, config), maxRows: cfg.maxRows ?? 256 });
  st = { sha: cfg.sha, gpu, eng, codec };
  ctx.cache.set("ilogs-web", st);
  lap("engine_created");
}
const { gpu, eng, codec } = st;
const ai = gpu.adapter.info;
out.device = { adapter: ai ? { vendor: ai.vendor, arch: ai.architecture, desc: ai.description } : null, limits: gpu.info.limits };

const total = cfg.arch.length * cfg.plans.length * (cfg.reps ?? 1);
for (const arch of cfg.arch) {
  const dir = `${root}test/${arch.includes("/") ? arch : `golden-arch/${arch}`}/`;
  const file = await fetchData(`${dir}file.ilog`);
  let want;
  try { want = await fetchData(`${dir}input.bin`); }
  catch { want = await fetchData(`${dir}text.txt`); }
  out.files.push({ arch, ilog: file.length, bytes: want.length });
  for (const plan of cfg.plans) {
    for (let rep = 0; rep < (cfg.reps ?? 1); rep++) {
      const lines = [];
      const err0 = gpu.errors.length;
      const r = { arch, plan, rep };
      const a = performance.now();
      try {
        const got = await unzip(file, { engine: eng, detok: codec.detok, pairs: codec.pairs, decode: plan, log: (m) => lines.push(m),
          onProgress: ({ events, total: n }) => ctx.progress((out.runs.length + events / n) / total, `${arch} D=${plan.D} G=${plan.G} slots=${plan.slots}`) });
        r.ms = Math.round(performance.now() - a);
        let first = -1;
        for (let i = 0; i < Math.max(got.length, want.length); i++) if (got[i] !== want[i]) { first = i; break; }
        r.identical = first < 0;
        if (first >= 0) r.first_diff = first;
      } catch (e) {
        r.ms = Math.round(performance.now() - a);
        r.error = `${e.constructor?.name ?? e.name}: ${e.message}`;
      }
      r.gpu_errors = gpu.errors.slice(err0).map((e) => `${e.kind}: ${e.msg}`);
      const m = lines.map((l) => /^decode: (\d+) steps, (\d+) rows, (\d+) drafts accepted, (\d+) readbacks/.exec(l)).find(Boolean);
      const ev = lines.map((l) => /^decode: (\d+) segment\(s\), (\d+) events/.exec(l)).find(Boolean);
      if (m) Object.assign(r, { steps: +m[1], rows: +m[2], accepted: +m[3], readbacks: +m[4] });
      if (ev) Object.assign(r, { segments: +ev[1], events: +ev[2], tok_per_s: Math.round(+ev[2] / (r.ms / 1000)),
        ms_per_step: m ? +(r.ms / +m[1]).toFixed(2) : null });
      r.log = lines;
      out.runs.push(r);
      ctx.log(`${arch} ${JSON.stringify(plan)}: ${r.identical ? "identical" : r.error ?? `differs at ${r.first_diff}`}, ${r.ms} ms, ${r.tok_per_s} tok/s`);
    }
  }
}
lap("done");
out.pass = out.runs.every((r) => r.identical && !r.gpu_errors.length);
return out;
