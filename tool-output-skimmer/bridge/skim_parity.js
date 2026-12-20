// skim_parity: SkimmerEngine (tool-output-skimmer/web/engine.js, WGSL) on this GPU. Token logits against the packed
// NumPy reference in fixtures.json, the JS window layout against Python's, line scores against the reference, then timing.
// Code and weights come from R2 (public bucket, versioned prefix); the tokenizer module comes from jsDelivr.
const V = 'v1';
const BASE = `https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/tool-output-skimmer/web-test-${V}/`;
const t0 = performance.now();
ctx.log('start', V);
const tokMod = await ctx.importModule('https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@0.2.0/dist/tokenizers.mjs');
const { skimmerFrom } = await ctx.importModule(BASE + 'code/skimmer.js');
ctx.log('modules loaded in', Math.round(performance.now() - t0), 'ms');
const jsonOf = async (f) => JSON.parse(new TextDecoder().decode(await ctx.fetchBytes(BASE + 'data/' + f)));
const manifest = await jsonOf('manifest.json');
const tj = await jsonOf('tokenizer.json');
const fx = await jsonOf('fixtures.json');
const weights = await ctx.fetchBytes(BASE + 'data/weights.bin');
ctx.log('fetched', weights.byteLength, 'weight bytes;', fx.windows.length, 'windows,', fx.cases.length, 'cases');
ctx.progress(0.25, 'model fetched');
const device = await ctx.gpu();
const gpuErrs = [];
device.onuncapturederror = (e) => gpuErrs.push(e.error.message);
const ti = performance.now();
const sk = await skimmerFrom({ manifest, tj, data: weights }, { device, tokenizers: tokMod });
const initMs = Math.round(performance.now() - ti);
ctx.log('engine ready in', initMs, 'ms');
ctx.progress(0.35, 'engine ready');

// 1. token logits against the packed reference
let maxTok = 0;
for (let n = 0; n < fx.windows.length; n++) {
  const w = fx.windows[n];
  const ts = performance.now();
  const [z] = await sk.engine.score([{ ids: w.ids }]);
  for (let k = 0; k < z.length; k++) maxTok = Math.max(maxTok, Math.abs(z[k] - w.ref[k]));
  ctx.log('window', n, w.ids.length, 'tokens', Math.round(performance.now() - ts), 'ms; max diff so far', maxTok.toExponential(2));
  ctx.progress(0.35 + 0.3 * (n + 1) / fx.windows.length, 'token logits');
}

// 2. window layout against Python's
let layoutOk = 0;
for (const c of fx.cases) {
  const wins = sk.windows(c.query, c.lines);
  layoutOk += JSON.stringify(wins.map((w) => w.ids)) === JSON.stringify(c.window_ids);
}

// 3. line scores against the reference
let maxLine = 0;
for (const c of fx.cases) {
  const { scores } = await sk.score(c.query, c.lines);
  scores.forEach((v, i) => { maxLine = Math.max(maxLine, Math.abs(v - c.ref_scores[i])); });
  ctx.log('case', c.id, c.lines.length, 'lines scored');
}
ctx.progress(0.8, 'line scores');

// 4. timing on one output: one warm-up, then five runs
const c0 = fx.cases[0];
await sk.score(c0.query, c0.lines);
const ms = [];
for (let r = 0; r < 5; r++) ms.push((await sk.score(c0.query, c0.lines)).ms);
ms.sort((a, b) => a - b);
const adapter = typeof ctx.describe === 'function' ? await ctx.describe() : null;
return {
  version: V, maxTokenLogitDiff: maxTok, nWindows: fx.windows.length,
  windowIdsMatch: layoutOk, nCases: fx.cases.length, maxLineScoreDiff: maxLine,
  initMs, warmMsMedian: ms[2], timedLines: c0.lines.length, gpuErrors: gpuErrs, adapter,
};
