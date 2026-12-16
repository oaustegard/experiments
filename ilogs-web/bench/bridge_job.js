// gpu-bridge job (body of `async function (ctx)`): the ilogs-web engine on a real GPU.
//   1. imports web/engine.js, source.js, gpu.js from jsDelivr at the commit in cfg.sha
//   2. downloads imodels/ilogs-lm model.safetensors from Hugging Face (kept in ctx.cache) and checks its sha256
//   3. runs the golden scenarios step by step and compares x_final of every row and the head's bounds, bit for bit
//   4. times whole steps for several (slots, E) shapes, and each pass of one layer on its own
// Inputs: cfg (JSON: sha, scen {name: meta}, bench [[slots, E, positions], ...], profileRows [R, ...]);
// per scenario <S>_tok, <S>_rslot, <S>_rpos, <S>_x (i32), and optionally <S>_key (next token ids) and <S>_m1 (their
// golden cdf(s), cdf(s + 1), i32 [rows, 2]) to check the head after every step.
const { cfg } = ctx.inputs;
const base = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/ilogs-web/web/`;
const { Engine } = await ctx.importModule(base + "engine.js");
const { safetensorsSource, HF } = await ctx.importModule(base + "source.js");
const { initGpu } = await ctx.importModule(base + "gpu.js");
const out = { device: null, golden: {}, bench: [], profile: [], timings: {} };
const t0 = performance.now();
const lap = (k) => { out.timings[k] = Math.round(performance.now() - t0); };

let st = ctx.cache.get("ilogs-web");
if (!st || st.sha !== cfg.sha) {
  ctx.progress(null, "downloading the model");
  let bytes = ctx.cache.get("ilogs-lm-bytes");
  if (!bytes) {
    bytes = await ctx.fetchBytes(HF.url("model.safetensors"));
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (h !== HF.sha256) throw new Error(`model sha256 ${h} != ${HF.sha256}`);
    ctx.cache.set("ilogs-lm-bytes", bytes);
  }
  lap("model_bytes");
  const config = JSON.parse(new TextDecoder().decode(await ctx.fetchBytes(HF.url("config.json"))));
  const gpu = await initGpu({ log: (s) => ctx.log(s) });
  ctx.progress(null, "uploading weights");
  const eng = await Engine.create(gpu, { wgsl: base + "wgsl/", source: safetensorsSource(bytes, config), maxRows: cfg.maxRows ?? 256 });
  st = { sha: cfg.sha, gpu, eng };
  ctx.cache.set("ilogs-web", st);
  lap("engine_created");
}
const { gpu, eng } = st;
out.device = { adapter: gpu.adapter.info ? { vendor: gpu.adapter.info.vendor, arch: gpu.adapter.info.architecture, desc: gpu.adapter.info.description } : null,
  limits: gpu.info.limits };
const freeCache = (c) => { for (const L of c.layers) { L.K.destroy(); L.V.destroy(); L.kpos.destroy(); } c.S8.destroy(); c.P.destroy(); };

// 3. golden
for (const [sc, meta] of Object.entries(cfg.scen)) {
  const tok = ctx.inputs[`${sc}_tok`], rslot = ctx.inputs[`${sc}_rslot`], rpos = ctx.inputs[`${sc}_rpos`], want = ctx.inputs[`${sc}_x`];
  const cache = eng.newRCache(meta.slots, meta.S, meta.E);
  const resets = new Map(meta.resets.map(([t, s]) => [t, s]));
  let bad = 0, first = null, hbad = 0, hfirst = null;
  const hkey = ctx.inputs[`${sc}_key`], hm1 = ctx.inputs[`${sc}_m1`];
  const t1 = performance.now();
  for (let t = 0; t < meta.steps; t++) {
    if (resets.has(t)) eng.resetSlots(cache, [resets.get(t)]);
    const a = meta.step_offsets[t], e = meta.step_offsets[t + 1];
    const x = (await eng.stepRows(tok.slice(a, e), rslot.slice(a, e), rpos.slice(a, e), cache, { taps: [[-1, "x"]] }))["-1/x"];
    for (let i = 0; i < x.length; i++) if (x[i] !== want[a * 1024 + i]) { bad++; first ??= { row: a + Math.floor(i / 1024), col: i % 1024, got: x[i], want: want[a * 1024 + i] }; }
    if (hkey) {
      const b = await eng.headCdf(Array.from(hkey.subarray(a, e)), 1, { fresh: true, R: e - a });
      for (let i = 0; i < e - a; i++) for (let q = 1; q < 3; q++) {
        const w = hm1[(a + i) * 2 + q - 1];
        if (b[i * 3 + q] !== w) { hbad++; hfirst ??= { row: a + i, q, got: b[i * 3 + q], want: w }; }
      }
    }
    ctx.progress(t / meta.steps, `golden ${sc}`);
  }
  out.golden[sc] = { rows: tok.length, steps: meta.steps, mismatches: bad, first, head_checked: !!hkey, head_mismatches: hbad, head_first: hfirst,
    ms: Math.round(performance.now() - t1) };
  ctx.log(`golden ${sc}: ${bad} mismatches over ${tok.length} rows`);
  freeCache(cache);
}
lap("golden");

// 4a. whole steps: `slots` sequences advanced E positions per step from position 0 to `positions`
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % 151669;
for (const [slots, E, P] of cfg.bench) {
  const R = slots * E, cache = eng.newRCache(slots, P + E + 1, E);
  const ms = [];
  for (let p0 = 0; p0 < P; p0 += E) {
    const tok = new Int32Array(R), rs = new Int32Array(R), rp = new Int32Array(R);
    for (let s = 0; s < slots; s++) for (let e = 0; e < E; e++) { const r = s * E + e; tok[r] = rnd(); rs[r] = s; rp[r] = p0 + e; }
    const a = performance.now();
    await eng.stepRows(tok, rs, rp, cache);
    ms.push(performance.now() - a);
  }
  const tot = ms.reduce((a, b) => a + b, 0), late = ms.slice(Math.floor(ms.length / 2)).sort((a, b) => a - b);
  const r = { slots, E, R, positions: P, steps: ms.length, total_ms: Math.round(tot), tok_per_s: Math.round((R * ms.length) / (tot / 1000)),
    step_ms_median_late: +late[late.length >> 1].toFixed(2), step_ms_first: +ms[0].toFixed(2) };
  out.bench.push(r);
  ctx.log(`bench ${JSON.stringify(r)}`);
  freeCache(cache);
  ctx.progress(out.bench.length / cfg.bench.length, "bench");
}
lap("bench");

// 4b. each pass of layer 0 on its own, repeated in one encoder, for R rows at a cache filled to ~1100 positions
for (const R of cfg.profileRows ?? []) {
  const E = R, cache = eng.newRCache(1, 2048, E);
  // fill the cache's position table so attention sees a full window (the keys themselves are zeros)
  for (const L of cache.layers) eng.dev.queue.writeBuffer(L.kpos, 0, Int32Array.from({ length: L.n }, (_, i) => i));
  const rows = Int32Array.from({ length: R }, (_, i) => 1100 + i);
  eng.dev.queue.writeBuffer(eng.s.rslot, 0, new Int32Array(R));
  eng.dev.queue.writeBuffer(eng.s.rpos, 0, rows);
  eng.dev.queue.writeBuffer(eng.s.rows, 0, Int32Array.from({ length: 2 * R }, (_, i) => (i & 1 ? rows[i >> 1] : 0)));
  const reps = 20, prof = { R };
  for (const [name, p, bg, dims] of cache.plan[0]) {
    if (!p) continue;
    const time = async () => {
      const enc = eng.dev.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(p); pass.setBindGroup(0, bg);
      for (let i = 0; i < reps; i++) pass.dispatchWorkgroups(...dims(R));
      pass.end();
      const a = performance.now();
      eng.dev.queue.submit([enc.finish()]);
      await eng.dev.queue.onSubmittedWorkDone();
      return (performance.now() - a) / reps;
    };
    await time();
    prof[name] = +(await time()).toFixed(3);
  }
  out.profile.push(prof);
  ctx.log(`profile ${JSON.stringify(prof)}`);
  freeCache(cache);
}
lap("profile");
return out;
