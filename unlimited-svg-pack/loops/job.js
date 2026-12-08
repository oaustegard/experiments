// GPU Bridge job (the body of async function (ctx)): Unlimited-SVG on the laptop's GPU, the way web/app.js runs it
// (2048 x 2048 input, greedy, the engine's default 20-gram block), on a few images per job, up to the model's full
// context. Returns the generated ids per image; loops/label.py finds the soft loops in them.
//
// inputs: meta = {web, pack, maxTokens, simplify ("off" | "light" | "medium" | "strong"), capture ({layers, every}, optional), ablate ({layers, alpha, where}, optional; its directions are the input abl, f32 [layers x H]), items: [{key, name, w, h}]}, and one u8 RGBA array per item under its key.
const { meta } = ctx.inputs;
// The tab keeps the loaded model across jobs. Key it by the module base too: a job that loads the code from another
// URL (a commit-pinned CDN copy, since import() caches each URL for the tab's lifetime) gets a model built from that
// code, and models built from other code are destroyed first to free their GPU memory.
const web = meta.web, cacheKey = "usvg:" + web + "|" + meta.pack;
for (const [k, m] of ctx.cache) if (k.startsWith("usvg:") && k !== cacheKey) { try { m.destroy?.(); } catch (e) { ctx.log("destroy", String(e)); } ctx.cache.delete(k); }
const KN = await ctx.importModule(web + "decoder-kernels.js");
if (typeof KN.ngramBanWGSL !== "function") throw new Error("the cached decoder-kernels.js predates the 20-gram block; reload the bridge page");
const PRE = await ctx.importModule(web + "preprocess.js");
let model = ctx.cache.get(cacheKey);
if (!model) {
  const { USVG } = await ctx.importModule(web + "usvg.js");
  const dev = await ctx.gpu();
  const t0 = performance.now();
  model = await USVG.load(dev, meta.pack, { maxCtx: 32768, vocab: meta.pack + "vocab.json",
    onProgress: (a, b) => { const f = typeof b === "number" && b > 0 ? a / b : a; if (f >= 0) ctx.progress(Math.min(1, f) * 0.05, "loading the model"); } });
  ctx.log("model loaded in", Math.round(performance.now() - t0), "ms");
  ctx.cache.set(cacheKey, model);
}
const out = { items: [] };
const n = meta.items.length;
for (let i = 0; i < n; i++) {
  const it = meta.items[i];
  const rgba = ctx.inputs[it.key];
  let src = { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width: it.w, height: it.h };
  if (meta.simplify && meta.simplify !== "off") src = (await ctx.importModule(web + "simplify.js")).simplify(src, meta.simplify);
  const pixels = PRE.toPixels(src, 2048);
  const t0 = performance.now();
  const r = await model.svg(pixels, { temperature: 0, seed: 0, size: 2048, maxTokens: meta.maxTokens, noRepeatNgram: meta.ngram ?? 20, capture: meta.capture,
    ablate: meta.ablate ? { layers: meta.ablate.layers, alpha: meta.ablate.alpha, where: meta.ablate.where, dirs: ctx.inputs.abl } : undefined,
    onText: (text, k) => ctx.progress(0.05 + 0.95 * (i + k / meta.maxTokens) / n, `${it.name}: ${k} tokens`) });
  const ms = Math.round(performance.now() - t0);
  ctx.log(it.name, r.tokens, "tokens,", r.stopped, ",", Math.round(r.tokPerS), "tok/s,", ms, "ms");
  out["ids_" + it.key] = Int32Array.from(r.ids ?? []);
  if (meta.capture && !r.capture) throw new Error("capture was asked for but the model returned none: its code predates capture (" + web + ")");
  if (r.capture) {   // residual stream rows, sent as fp16 bits: [layers, rows, H]
    const f = r.capture.data, h16 = new Uint16Array(f.length), fv = new Float32Array(1), iv = new Uint32Array(fv.buffer);
    for (let k = 0; k < f.length; k++) {
      fv[0] = f[k]; const x = iv[0], sgn = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
      h16[k] = e <= 0 ? sgn : e >= 31 ? sgn | 0x7c00 : sgn | (e << 10) | ((m + 0x1000) >>> 13);
    }
    out["cap_" + it.key] = h16;
    it.capture = { layers: r.capture.layers, every: r.capture.every, rows: r.capture.rows, H: r.capture.H };
  }
  out.items.push({ key: it.key, name: it.name, capture: it.capture, tokens: r.tokens, stopped: r.stopped, tokPerS: r.tokPerS, ms, visionMs: r.visionMs, prefillMs: r.prefillMs, decodeMs: r.decodeMs });
}
return out;
