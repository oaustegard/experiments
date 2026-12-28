// The GPU deskew against the JS one (web/bench_deskew.js) in headless Chromium on SwiftShader: angles,
// rotated pixels and, with --whole, the page's markdown. Its times say nothing about a real GPU.
//   REF=dir node run/deskew_ab.mjs [--whole] [names...]
import fs from "node:fs";
import path from "node:path";
import { open } from "./serve.mjs";
const args = process.argv.slice(2), whole = args.includes("--whole");
const REF = path.resolve(process.env.REF ?? "ref");
let names = args.filter((a) => !a.startsWith("--"));
if (!names.length) names = fs.readdirSync(REF).filter((f) => f.endsWith(".u8")).map((f) => f.slice(0, -3)).sort();
const sizes = Object.fromEntries(names.map((n) => { const { w, h, markdown } = JSON.parse(fs.readFileSync(path.join(REF, `${n}.json`), "utf8")); return [n, { w, h, markdown }]; }));
const { page, close } = await open({ extraRoots: { "/ref/": REF } });
const res = await page.evaluate(async ([sizes, whole]) => {
  const { IndraTiny } = await import("/web/tiny.js");
  const { benchDeskew } = await import("/web/bench_deskew.js");
  const ocr = await IndraTiny.load("/web/models/", { log: console.log });
  const pages = {};
  for (const [n, { w, h }] of Object.entries(sizes)) pages[n] = { w, h, data: new Uint8Array(await (await fetch(`/ref/${n}.u8`)).arrayBuffer()) };
  return benchDeskew(ocr, pages, { reps: 1, whole, log: console.log });
}, [sizes, whole]);
await close();
const bad = names.filter((n) => !res[n].same_angle || res[n].rotated_worst > 1 || (whole && (!res[n].same_page || res[n].markdown !== sizes[n].markdown)));
console.log(`${names.length - bad.length}/${names.length} pages agree${bad.length ? `; differ: ${bad.join(", ")}` : ""}`);
process.exit(bad.length ? 1 : 0);
