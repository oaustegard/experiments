// GPU bridge job: web/bench_deskew.js on the reference pages, on the device's GPU: the preview, skew search and
// rotation as WGSL (webgpu-kit image.js) against JS, and whole pages both ways. Same inputs as job.js.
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
const { benchDeskew } = await ctx.importModule(resolve("bench_deskew.js"));
const device = await ctx.gpu();
const files = { "meta.json": ctx.inputs.meta, "table_verify.json": ctx.inputs.verify, "uexc.json": ctx.inputs.uexc };
for (const m of ["det", "rec", "orient", "order", "tsr_split", "tsr_rel"]) files[`${m}.onnx`] = ctx.inputs[m];
const fetchBytes = async (u) => { const f = files[u.split("/").pop()]; if (!f) throw new Error(`no input for ${u}`); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength); };
const ocr = await IndraTiny.load("https://x/models/", { fetchBytes, device, log: ctx.log });
const named = Object.fromEntries(Object.entries(pages).map(([n, { w, h }]) => [n, { w, h, data: ctx.inputs[`p_${n}`] }]));
return { adapter: ctx.describe ? (await ctx.describe()).adapter : null, pages: await benchDeskew(ocr, named, { reps: 5, log: ctx.log }) };
