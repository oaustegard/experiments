// The markdown web/engine.js gives on onnxruntime-node with a weight set, as the reference for a GPU run of the same files
// (activations stay float32, as in the browser; see nets-ort.mjs).
//   node run/expect.mjs FX WEIGHTS_DIR OUT_DIR page,page,...
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPage } from "./fx.mjs";
import { createOrtNets } from "./nets-ort.mjs";
import { PleiasOCR } from "../web/engine.js";
const [fx, weights, out, list] = process.argv.slice(2);
const fetchBytes = async (url) => new Uint8Array(readFileSync(url.startsWith("file:") ? fileURLToPath(url) : url));
const ocr = await PleiasOCR.load(weights, { nets: createOrtNets(weights), fetchBytes });
mkdirSync(out, { recursive: true });
for (const name of list.split(",")) {
  const g = loadPage(join(fx, name)).get("gray");
  const r = await ocr.read({ w: g.dims[1], h: g.dims[0], data: g.data });
  writeFileSync(join(out, `${name}.md`), r.markdown);
  console.log(name, r.lines.length, "lines", Math.round(r.timings.total), "ms");
}
