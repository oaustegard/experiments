// Word error rate of an engine on the images of run/render.mjs, read whole and in slices.
//   node run/measure.mjs DIR ENGINE [name,name...] [--weights DIR] [--over N]     ENGINE: pleias | indra-tiny
// Prints one JSON line per image: { name, whole: [wer, found, ms], sliced: [...], slices }.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { load, names, wer, found } from "./lib.mjs";
import { planSlices, cutGray, joinMarkdown } from "../web/slices.js";
const [dir, engine, only] = process.argv.slice(2), opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const fetchBytes = async (u) => new Uint8Array(readFileSync(String(u).startsWith("file:") ? fileURLToPath(u) : u));
let read;
if (engine === "pleias") {
  const { PleiasOCR } = await import("../../pleias-ocr/web/engine.js"), { createOrtNets } = await import("../../pleias-ocr/run/nets-ort.mjs"), w = opt("--weights");
  const ocr = await PleiasOCR.load(w, { nets: createOrtNets(w), fetchBytes }); read = (g) => ocr.read(g, { furniture: true });
} else {
  const { IndraTiny } = await import("../../indra-tiny/web/tiny.js");
  const ocr = await IndraTiny.load(new URL("../../indra-tiny/web/models/", import.meta.url).href, { fetchBytes, backend: "cpu", furniture: true }); read = (g) => ocr.read(g);
}
for (const name of only && !only.startsWith("--") ? only.split(",") : names(dir)) {
  const { gray, text } = load(dir, name), row = { engine, name };
  const score = async (fn) => { const t = performance.now(); try { const md = await fn(); return [+wer(text, md).toFixed(3), +found(text, md).toFixed(3), Math.round(performance.now() - t)]; } catch (e) { return String(e).slice(0, 120); } };
  row.whole = await score(async () => (await read(gray)).markdown);
  const s = planSlices(gray, { over: +opt("--over", 1.6) });
  if (s) { row.slices = s.length; row.sliced = await score(async () => { const r = []; for (const x of s) r.push((await read(cutGray(gray, x))).markdown); return joinMarkdown(r, s); }); }
  console.log(JSON.stringify(row));
}
