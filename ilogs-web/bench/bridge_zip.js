// gpu-bridge job (body of `async function (ctx)`): compress files on a real GPU with the page's own code (web/codec/zip.js).
//   1. as bridge_unzip.js: imports web/ from austegard.com (golden data from raw GitHub at cfg.sha; cfg.root for a local run), the model and codec files
//      from Hugging Face with their sha256 checks, liblzma-in-wasm from web/codec/lzma.wasm
//   2. per input: the goldens in cfg.arch (test/golden-arch/<id>/, input.bin or text.txt) and a synthetic server log of about
//      cfg.synth bytes (default 1,000,000): zip with env "ilogs-web bridge", per-stage ms, rows/s, output size; for the goldens
//      whether the archive equals the golden's file.ilog with the env text masked; with cfg.verify (default true) the full
//      GPU decode of our archive compared with the input
// Input: cfg (JSON: sha, arch: ["G1", "G2"], synth, verify, maxRows). Submit (not done by the job's author):
//   gpu_bridge.py submit bench/bridge_zip.js --id ilogs-web-N --input cfg=@'{"sha": "<40 hex>", "arch": ["G1","G2"]}'
const { cfg } = ctx.inputs;
// Code from the published page (austegard.com, the bridge's own origin: jsDelivr answered 403 to the bridge tab on
// uncached files, 2026-12-16); golden data from raw GitHub at cfg.sha (.ilog files are not on the Pages site).
const root = cfg.root ?? "https://austegard.com/experiments/ilogs-web/";
const dataRoot = cfg.root ?? `https://raw.githubusercontent.com/oaustegard/experiments/${cfg.sha}/ilogs-web/`;
const base = root + "web/";
const { Engine } = await ctx.importModule(base + "engine.js");
const { safetensorsSource, HF } = await ctx.importModule(base + "source.js");
const { initGpu } = await ctx.importModule(base + "gpu.js");
const { CODEC_FILES } = await ctx.importModule(base + "model.js");
const { unzip } = await ctx.importModule(base + "codec/unzip.js");
const { zip } = await ctx.importModule(base + "codec/zip.js");
const { buildTokenizer } = await ctx.importModule(base + "codec/tokenize.js");
const { loadLzma } = await ctx.importModule(base + "codec/lzmaenc.js");
const { parseFile, parseModelPayload, encodeVarint, MODE } = await ctx.importModule(base + "codec/container.js");
const { buildDetokTable } = await ctx.importModule(base + "codec/detok.js");
const { parseNpy } = await ctx.importModule(base + "codec/npy.js");
const out = { device: null, files: [], runs: [], timings: {} };
const t0 = performance.now();
const lap = (k) => { out.timings[k] = Math.round(performance.now() - t0); };
const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");

let st = ctx.cache.get("ilogs-web");
if (!st || st.sha !== cfg.sha || !st.codec?.lz) {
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
    pairs: Int32Array.from(parseNpy(f.pairs).data, Number),
    tok: buildTokenizer(JSON.parse(dec.decode(f.tokenizer)), JSON.parse(dec.decode(f.tokenizerConfig))),
    lz: await loadLzma(await ctx.fetchBytes(base + "codec/lzma.wasm")) };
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


const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
function maskEnv(file) {   // the file with its env text replaced by "X"
  const F = parseFile(file), parts = [file.subarray(0, 6)];
  for (const f of F.frames) {
    let payload = f.payload;
    if (f.mode === MODE.MODEL || f.mode === MODE.MODEL_PUA) payload = cat(f.payload.subarray(0, 16), encodeVarint(1), Uint8Array.of(88), Uint8Array.of(0), parseModelPayload(f.payload).gb);
    parts.push(cat(Uint8Array.of(f.mode), encodeVarint(f.rawLen), Uint8Array.of(f.crc & 255, (f.crc >>> 8) & 255, (f.crc >>> 16) & 255, f.crc >>> 24), encodeVarint(payload.length), payload));
  }
  return cat(...parts);
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function synthLog(n) {   // deterministic server log text of about n bytes
  let x = 12345;
  const r = (m) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % m; };
  const paths = ["/api/v1/items", "/api/v1/users", "/static/app.js", "/login", "/health", "/api/v1/orders"];
  const lines = [];
  let len = 0, t = 1766000000;
  while (len < n) {
    t += r(3);
    const l = `2026-12-16T${String(10 + (t % 3)).padStart(2, "0")}:${String(r(60)).padStart(2, "0")}:${String(r(60)).padStart(2, "0")}Z ` +
      `host-${r(8)} nginx[${1000 + r(50)}]: ${["GET", "POST", "PUT"][r(3)]} ${paths[r(paths.length)]}/${r(5000)} ` +
      `status=${[200, 200, 200, 204, 301, 404, 500][r(7)]} bytes=${r(90000)} ms=${r(900)} req=${r(2 ** 30).toString(16)}\n`;
    lines.push(l); len += l.length;
  }
  return new TextEncoder().encode(lines.join(""));
}

const inputs = [];
for (const arch of cfg.arch ?? ["G1", "G2"]) {
  const dir = `${dataRoot}test/golden-arch/${arch}/`;
  let data;
  try { data = await ctx.fetchBytes(`${dir}input.bin`); } catch { data = await ctx.fetchBytes(`${dir}text.txt`); }
  inputs.push({ name: arch, data, golden: await ctx.fetchBytes(`${dir}file.ilog`) });
}
inputs.push({ name: `synth-${cfg.synth ?? 1000000}`, data: synthLog(cfg.synth ?? 1000000), golden: null });

const verify = cfg.verify ?? true;
out.runs = [];
for (const [i, inp] of inputs.entries()) {
  const err0 = gpu.errors.length;
  const r = { name: inp.name, bytes: inp.data.length, verify };
  const stages = {};
  let cur = null, curT = performance.now(), rows = 0;
  const lap = (next) => { const now = performance.now(); if (cur) stages[cur] = Math.round((stages[cur] ?? 0) + now - curT); cur = next; curT = now; };
  const a = performance.now();
  try {
    const file = await zip(inp.data, { engine: eng, tok: codec.tok, pairs: codec.pairs, lzma: codec.lz, env: "ilogs-web bridge", verify: verify
      ? async (f) => { lap("fullverify"); return unzip(f, { engine: eng, detok: codec.detok, pairs: codec.pairs, decode: { D: 3, G: 2, slots: 32 } }); } : true,
      schedule: { slots: 2, Z: 128, K: 2 },
      onProgress: (p) => { if (p.stage !== cur) lap(p.stage); if (p.stage === "model") { rows = p.total; ctx.progress((i + p.done / p.total) / inputs.length, `${inp.name} model rows`); } } });
    lap(null);
    r.ms = Math.round(performance.now() - a);
    r.out_bytes = file.length;
    r.ratio = +(inp.data.length / file.length).toFixed(3);
    r.stages = stages; r.rows = rows;
    r.rows_per_s = stages.model ? Math.round(rows / (stages.model / 1000)) : null;
    if (inp.golden) { r.identical_to_golden = same(maskEnv(file), maskEnv(inp.golden)); r.golden_bytes = inp.golden.length; }
    r.full_decode_ok = verify ? true : null;   // zip throws when the full decode differs from the input
  } catch (e) {
    r.ms = Math.round(performance.now() - a);
    r.error = `${e.constructor?.name ?? e.name}: ${e.message}`;
    r.full_decode_ok = verify ? !/full decode/.test(e.message) && null : null;
  }
  r.gpu_errors = gpu.errors.slice(err0).map((e) => `${e.kind}: ${e.msg}`);
  out.runs.push(r);
  ctx.log(`${inp.name}: ${r.error ?? `${r.out_bytes} B, ${r.ms} ms, ${r.rows_per_s} rows/s, identical ${r.identical_to_golden}`}`);
}
lap("done");
out.pass = out.runs.every((r) => !r.error && !r.gpu_errors.length && r.identical_to_golden !== false);
return out;
