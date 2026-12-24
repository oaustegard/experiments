// GPU bridge job: the page's engine (web/**/*.js, shipped as the "src" input; weights from R2) on reference pages, on
// the device's GPU. Each page is read twice; the first reading compiles the shaders and downloads the lazy models.
// A page that fails is reported and the next one is tried. Submit with run/bridge/submit.mjs.
const { cases, budgetMB } = ctx.inputs.cfg;
const src = JSON.parse(new TextDecoder().decode(ctx.inputs.src)), urls = {};
const blob = (text, type) => URL.createObjectURL(new Blob([text], { type }));
const uexc = blob(src["uexc.json"], "application/json");
// a file of web/ as a blob module, with its imports resolved the same way
function resolve(path) {
  if (!(path in src)) throw new Error(`job: ${path} not shipped in src`);
  const url = (spec) => resolve(new URL(spec, `https://x/${path}`).pathname.slice(1));
  return urls[path] ??= blob(src[path].replace(/(from |import\()"(\.{1,2}\/[^"]+)"/g, (_, how, spec) => `${how}"${url(spec)}"`)
    .replace('new URL("./uexc.json", import.meta.url).href', JSON.stringify(uexc)), "text/javascript");
}
const { PleiasOCR } = await import(resolve("engine.js"));
const t0 = performance.now();
const base = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/pleias-ocr/v2-int8/";
let ocr = await PleiasOCR.load(base, { log: ctx.log, budgetMB });
const out = { loadMs: performance.now() - t0, ua: navigator.userAgent, budgetMB, pages: {} };
for (const [i, { name, w, h }] of cases.entries()) {
  const row = out.pages[name] = { w, h, runs: [] };
  for (let r = 0; r < 2; r++) {
    ctx.progress((2 * i + r) / (2 * cases.length), name);
    ctx.log(`start ${name} ${w}x${h} run ${r}`);        // the last line in the log names the page a lost tab was on
    try {
      const t1 = performance.now(), p = await ocr.read({ w, h, data: ctx.inputs[`p_${name}`] });
      row.runs.push({ ms: performance.now() - t1, timings: p.timings });
      row.markdown = p.markdown;
      row.memory = ocr.nets.memory?.();
      ctx.log(`${name} run ${r}: ${JSON.stringify(p.timings)}`);
    } catch (e) {
      row.error = String(e?.stack ?? e);
      ctx.log(`${name} failed: ${e}`);
      if (e?.code === "device-lost") ocr = await PleiasOCR.load(base, { log: ctx.log, budgetMB });
      break;
    }
  }
}
return out;
