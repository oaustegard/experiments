// GPU Bridge job: one page through the docling-v2-pack engine, timed per stage, for each pack in `packs`.
// inputs: base (commit-pinned URL of docling-v2-pack/web/), packs (["bf16", "r63t4"]), image (URL), maxNew, runs
const { base, packs = ["r63t4", "bf16"], image, maxNew = 4096, runs = 2 } = ctx.inputs;
const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/docling-v2-pack/";
const { Docling } = await ctx.importModule(base + "docling.js");
const { preprocess, promptIds } = await ctx.importModule(base + "preprocess.js");
const device = await ctx.gpu();
const errors = [];
device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
const blob = await (await fetch(image)).blob();
const bmp = await createImageBitmap(blob);
const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext("2d");
cx.drawImage(bmp, 0, 0);
const d = cx.getImageData(0, 0, bmp.width, bmp.height).data, rgb = new Uint8Array(bmp.width * bmp.height * 3);
for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
const out = { describe: ctx.describe ? await ctx.describe() : null, packs: {}, errors };
for (const [pi, pack] of packs.entries()) {
  let t = performance.now();
  const m = await Docling.load(device, R2 + pack + "/", { cache: false, onProgress: (a, b) => ctx.progress((pi + 0.5 * a / b) / packs.length, "load " + pack) });
  await device.queue.onSubmittedWorkDone();
  const r = { loadMs: Math.round(performance.now() - t), runs: [] };
  const pre = preprocess(rgb, bmp.width, bmp.height, { image_processor: m.m.processor.image_processor, patch_size: 16 });
  for (let k = 0; k < runs; k++) {
    t = performance.now();
    const v = await m.vision(pre, { route: "auto" });
    const { map } = promptIds(m.vocab, pre, "<doclang>", v.fine);
    const g = await m.generate(map, { maxNew });
    const run = { totalMs: Math.round(performance.now() - t), tiles: pre.tiles, fine: v.fine, prob: v.prob, visionMs: Math.round(v.ms),
      prefillMs: Math.round(g.prefillMs), decodeMs: Math.round(g.decodeMs), tokens: g.ids.length, promptTokens: g.promptTokens,
      tokPerS: +((g.ids.length - 1) / (g.decodeMs / 1000)).toFixed(1), reason: g.reason };
    if (k === runs - 1) run.ids = Array.from(g.ids);
    r.runs.push(run);
    ctx.log(pack + " " + JSON.stringify({ ...run, ids: undefined }));
    ctx.progress((pi + 0.5 + 0.5 * (k + 1) / runs) / packs.length, pack + " run " + (k + 1));
  }
  m.destroy();
  out.packs[pack] = r;
}
return out;
