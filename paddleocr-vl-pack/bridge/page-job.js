// GPU Bridge job: PaddleOCR-VL-1.8 through the paddleocr-vl-pack engine on a real GPU, timed per stage, for each pack
// in `packs` and each image in `images`; optionally PP-DocLayoutV4 through onnxruntime-web's WebGPU backend.
// inputs: base (commit-pinned URL of paddleocr-vl-pack/web/), packs (["int8"]), images ([{url, task}]), maxNew, runs,
//         layout (URL of an image for the layout model, or false), layoutEps (["webgpu", "wasm"]),
//         layoutModels (file names under layout/ on R2: the int8 file the page loads and the fp32 original)
const { base, packs = ["int8"], images = [], maxNew = 1024, runs = 2, layout = false, layoutEps = ["webgpu", "wasm"],
        layoutModels = ["pp-doclayoutv4-int8.onnx", "pp-doclayoutv4.onnx"] } = ctx.inputs;
const R2 = ctx.inputs.r2 || "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/paddleocr-vl-pack/";
const DIRS = { int8: "int8/", q4: "q4/", bf16: "full/" };
const { PaddleVL, prompt } = await ctx.importModule(base + "paddle.js");
const { preprocess } = await ctx.importModule(base + "preprocess.js");
const device = await ctx.gpu();
const errors = [];
device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
async function rgbOf(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext("2d");
  cx.drawImage(bmp, 0, 0);
  const d = cx.getImageData(0, 0, bmp.width, bmp.height).data, rgb = new Uint8Array(bmp.width * bmp.height * 3);
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
  return { rgb, w: bmp.width, h: bmp.height };
}
const pics = [];
for (const im of images) pics.push({ ...im, ...(await rgbOf(im.url)) });
const out = { describe: ctx.describe ? await ctx.describe() : null, packs: {}, layout: null, errors };
const steps = packs.length * (1 + images.length * runs);
let step = 0;
for (const pack of packs) {
  let t = performance.now();
  const m = await PaddleVL.load(device, R2 + DIRS[pack], { cache: false, onProgress: (a, b) => ctx.progress((step + a / b) / steps, "load " + pack) });
  await device.queue.onSubmittedWorkDone();
  const r = { loadMs: Math.round(performance.now() - t), images: [] };
  ctx.progress(++step / steps, pack + " loaded");
  for (const im of pics) {
    const pre = preprocess(im.rgb, im.w, im.h, { task: im.task });
    const rec = { url: im.url, task: im.task, grid: `${pre.gw}x${pre.gh}`, runs: [] };
    for (let k = 0; k < runs; k++) {
      t = performance.now();
      const v = await m.vision(pre);
      const g = await m.generate(prompt(pre.gh, pre.gw, im.task), { maxNew });
      const run = { totalMs: Math.round(performance.now() - t), visionMs: Math.round(v.ms), prefillMs: Math.round(g.prefillMs),
        decodeMs: Math.round(g.decodeMs), tokens: g.ids.length, promptTokens: g.promptTokens,
        tokPerS: +((g.ids.length - 1) / (g.decodeMs / 1000)).toFixed(1), reason: g.reason };
      if (k === runs - 1) run.ids = Array.from(g.ids);
      rec.runs.push(run);
      ctx.log(pack + " " + im.task + " " + JSON.stringify({ ...run, ids: undefined }));
      ctx.progress(++step / steps, `${pack} ${im.task} run ${k + 1}`);
    }
    r.images.push(rec);
  }
  m.destroy();
  out.packs[pack] = r;
}
if (layout) {
  const ORT = ctx.inputs.ort || "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
  const ort = await ctx.importModule(ORT + "ort.all.min.mjs");
  ort.env.wasm.wasmPaths = ORT;
  const { Layout } = await ctx.importModule(base + "layout.js");
  const im = await rgbOf(layout);
  const res = {};
  for (const file of layoutModels) for (const ep of layoutEps) {
    const key = file + " " + ep;
    try {
      let t = performance.now();
      const lay = await Layout.load(ort, R2 + "layout/" + file, { ep });
      const e = { loadMs: Math.round(performance.now() - t), runs: [] };
      for (let k = 0; k < 3; k++) {
        const regions = await lay.detect(im.rgb, im.w, im.h);
        e.runs.push({ ...regions.timing, regions: regions.length });
      }
      e.labels = (await lay.detect(im.rgb, im.w, im.h)).map((r) => r.label);
      res[key] = e;
      ctx.log("layout " + key + " " + JSON.stringify(e.runs));
    } catch (err) { res[key] = { error: String(err.message || err) }; }
  }
  out.layout = res;
}
return out;
