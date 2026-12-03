// web/tokenizer.js against the processor's decode on every reference output in results/ref-*.json and the sweep files.
//   node test/check_detok.mjs [sweep.json ...]
import fs from "node:fs";
import { Detok } from "../web/tokenizer.js";
const vocab = JSON.parse(fs.readFileSync("out/packs/int8/vocab.json"));
const cases = [];
for (const f of fs.readdirSync("results").filter((f) => /^ref-.*\.json$/.test(f))) {
  const r = JSON.parse(fs.readFileSync("results/" + f));
  cases.push([f, r.generated_ids, r.text]);
}
for (const f of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(f));
  for (const [k, r] of Object.entries(d)) if (k[0] !== "_" && r.ids) cases.push([k, r.ids, r.text]);
}
let bad = 0;
for (const [name, ids0, want] of cases) {
  const ids = ids0[ids0.length - 1] === 2 ? ids0.slice(0, -1) : ids0;
  const dt = new Detok(vocab);
  let got = "";
  for (let i = 0; i < ids.length; i += 7) got += dt.push(ids.slice(i, i + 7));   // streamed in uneven chunks
  got += dt.flush();
  if (got !== want) { bad++; console.log("DIFF", name, JSON.stringify(got.slice(0, 120)), JSON.stringify(want.slice(0, 120))); }
}
console.log(`${cases.length - bad}/${cases.length} identical`);
fs.writeFileSync("results/detok.json", JSON.stringify({ cases: cases.length, identical: cases.length - bad, sweeps: process.argv.slice(2) }, null, 1));
process.exit(bad ? 1 : 0);
