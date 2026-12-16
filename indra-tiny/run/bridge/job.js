// GPU bridge job: the Indra Tiny pipeline (web/**/*.js, the vendored webgpu-kit included, shipped as the
// "src" input keyed by path under web/ and loaded as blob modules) on the reference pages, on the device's
// GPU. Returns per page the timings, markdown and lines.
const src = JSON.parse(new TextDecoder().decode(ctx.inputs.src));
const pages = ctx.inputs.pages;
const urls = {};
// path: a key of src, e.g. "webgpu-kit/onnx/gpu.js"; relative imports resolve against it
const resolve = (path) => {
  if (urls[path]) return urls[path];
  if (!(path in src)) throw new Error(`job: ${path} not shipped in src`);
  const code = src[path].replace(/from "(\.{1,2}\/[^"]+)"/g, (_, spec) => `from "${resolve(new URL(spec, "https://x/" + path).pathname.slice(1))}"`);
  urls[path] = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  return urls[path];
};
const { IndraTiny } = await ctx.importModule(resolve("tiny.js"));
const device = await ctx.gpu();
const files = { "meta.json": ctx.inputs.meta, "table_verify.json": ctx.inputs.verify, "uexc.json": ctx.inputs.uexc };
for (const m of ["det", "rec", "orient", "order", "tsr_split", "tsr_rel"]) files[`${m}.onnx`] = ctx.inputs[m];
const fetchBytes = async (u) => { const f = files[u.split("/").pop()]; if (!f) throw new Error(`no input for ${u}`); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength); };
const t0 = performance.now();
const ocr = await IndraTiny.load("https://x/models/", { fetchBytes, device, log: ctx.log });
const loadMs = performance.now() - t0;
const out = { loadMs, adapter: ctx.describe ? (await ctx.describe()).adapter : null, pages: {} };
const names = Object.keys(pages);
for (let r = 0; r < 2; r++)  // the first pass compiles the pipelines
  for (const [i, name] of names.entries()) {
    const { w, h } = pages[name];
    const data = ctx.inputs[`p_${name}`];
    ctx.progress((r * names.length + i) / (2 * names.length), `${r ? "timed" : "warm-up"}: ${name}`);
    const t1 = performance.now();
    const p = await ocr.read({ w, h, data });
    const ms = performance.now() - t1;
    if (r === 1) out.pages[name] = { ms, timings: p.timings, markdown: p.markdown, lines: p.lines, rotation: p.rotation, skew: p.skew };
    ctx.log(`${r ? "timed" : "warm"} ${name}: ${ms.toFixed(0)} ms ${JSON.stringify(p.timings)}`);
  }
// one rec batch, op by op
const gg = ocr.nets.rec.gg;
const B = 16, W = 400, x = new Float32Array(B * 96 * W).map(() => (Math.random() < 0.15 ? 0.8 : 0.02));
const feeds = { x: { dtype: "f32", dims: [B, 1, 96, W], data: x }, widths: { dtype: "i64", dims: [B], data: new Float64Array(B).fill(W) } };
gg.profile = {};
const tp = performance.now();
await gg.run(feeds, ["ids", "lengths", "peak"]);
out.recProfile = { totalMs: performance.now() - tp, ops: Object.entries(gg.profile).sort((a, b) => b[1] - a[1]).slice(0, 25) };
gg.profile = null;
const tq = performance.now();
await gg.run(feeds, ["ids", "lengths", "peak"]);
out.recBatchMs = performance.now() - tq;
return out;
