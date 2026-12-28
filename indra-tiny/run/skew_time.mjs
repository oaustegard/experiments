// JS time of the page preview and skew search (tiny.js estimateSkew) per reference page, in Node.
//   node run/skew_time.mjs REF_DIR > results/skew_cpu.json
import fs from "node:fs";
import { preview, estimateSkew } from "../web/tiny.js";
const R = process.argv[2].replace(/\/?$/, "/");
const out = { machine: "4-vCPU Linux container, Node " + process.version, pages: {} };
for (const f of fs.readdirSync(R).filter((f) => f.endsWith(".u8")).sort()) {
  const n = f.slice(0, -3), h = JSON.parse(fs.readFileSync(R + n + ".json"));
  const g = { w: h.w, h: h.h, data: new Uint8Array(fs.readFileSync(R + f)) };
  await estimateSkew(await preview(g));  // warm the JIT
  const t0 = performance.now(), s = await preview(g), t1 = performance.now(), a = await estimateSkew(s), t2 = performance.now();
  out.pages[n] = { preview_ms: Math.round(t1 - t0), skew_ms: Math.round(t2 - t1), angle: Math.round(a * 10) / 10, python_skew: h.skew };
}
const ms = Object.values(out.pages).map((p) => p.skew_ms);
out.skew_ms_min = Math.min(...ms); out.skew_ms_max = Math.max(...ms);
console.log(JSON.stringify(out, null, 1));
