// Runs web/bench.js in headless Chromium. On this repo's containers that is SwiftShader, so it only shows
// that the bench works. node run/bench.mjs [--sizes 16000,64000] [--data DIR]
import fs from "node:fs";
import { open } from "./browser.mjs";
const opt = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const data = opt("--data"), sizes = opt("--sizes", "16000,1000000").split(",").map(Number);
const b = await open(data ? { "/data/": data } : {});
await b.page.goto(b.url + "/run/gpu.html");
const rows = await b.page.evaluate(async ({ names, sizes }) => {
  const { GpuJson, deviceDescriptor } = await import("/web/gpujson.js");
  const { bench } = await import("/web/bench.js");
  const ad = await navigator.gpu.requestAdapter(), dev = await ad.requestDevice(deviceDescriptor(ad));
  const files = {};
  for (const n of names) files[n] = new Uint8Array(await (await fetch("/data/" + n)).arrayBuffer());
  return bench(await GpuJson.create(dev), { sizes, files, fileBytes: 2e6, budgetMs: 200, minReps: 3 });
}, { names: data ? fs.readdirSync(data) : [], sizes });
await b.close();
console.log(JSON.stringify(rows, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v), 1));
