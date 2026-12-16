// The JS pipeline (web/tiny.js) against indra-ocr 1.3.1's output (run/ref.py) on reference pages, in
// headless Chromium: markdown, line texts and boxes, rotation and skew.
//   REF=dir node run/check_pages.mjs [--cpu] [names...]   (writes REF/<name>.js.json)
import fs from "node:fs";
import path from "node:path";
import { open } from "./serve.mjs";
const args = process.argv.slice(2);
const cpu = args.includes("--cpu");
const REF = path.resolve(process.env.REF ?? "ref");
let names = args.filter((a) => !a.startsWith("--"));
if (!names.length) names = fs.readdirSync(REF).filter((f) => f.endsWith(".u8")).map((f) => f.slice(0, -3)).sort();
const { page, close } = await open({ extraRoots: { "/ref/": REF } });
await page.evaluate(async (cpu) => {
  const { IndraTiny } = await import("/web/tiny.js");
  window.ocr = await IndraTiny.load("/web/models/", { backend: cpu ? "cpu" : "gpu", log: console.log });
}, cpu);
let same = 0;
for (const name of names) {
  const ref = JSON.parse(fs.readFileSync(path.join(REF, `${name}.json`), "utf8"));
  const got = await page.evaluate(async ([name, w, h]) => {
    const data = new Uint8Array(await (await fetch(`/ref/${name}.u8`)).arrayBuffer());
    const t0 = performance.now();
    const p = await window.ocr.read({ w, h, data });
    p.ms = performance.now() - t0;
    return p;
  }, [name, ref.w, ref.h]);
  fs.writeFileSync(path.join(REF, `${name}.js.json`), JSON.stringify(got, null, 1));
  const texts = (p) => p.lines.map((l) => l.text);
  const tr = texts(ref), tg = texts(got);
  let textSame = 0;
  const n = Math.min(tr.length, tg.length);
  for (let i = 0; i < n; i++) if (tr[i] === tg[i]) textSame++;
  let boxDiff = 0;
  if (tr.length === tg.length) for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) boxDiff = Math.max(boxDiff, Math.abs(ref.lines[i].box[k] - got.lines[i].box[k]));
  const md = ref.markdown === got.markdown;
  if (md) same++;
  console.log(`${md ? "SAME" : "DIFF"} ${name}: lines ${tg.length}/${tr.length}, texts equal ${textSame}/${tr.length}, box diff ${boxDiff.toFixed(1)}, ` +
    `rot ${got.rotation}/${ref.rotation} skew ${got.skew}/${ref.skew}, ${got.ms.toFixed(0)} ms (python ${ref.ms.toFixed(0)} ms)`);
}
console.log(`${same}/${names.length} pages with the same markdown`);
await close();
