// Compare web/tokenizer.js against the HF reference in out/detok_fixture.json.
// Each case: push ids one at a time, concatenate push() outputs and flush(), compare with HF's decode.
// Run: node test/check_detok.mjs   (Node 18+; needs out/vocab.json and out/detok_fixture.json)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Tokenizer } from "../web/tokenizer.js";

const vocabUrl = new URL("../out/vocab.json", import.meta.url);
const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("../out/detok_fixture.json", import.meta.url)), "utf8"));

const tok = await Tokenizer.load(vocabUrl);
let same = 0;
const bad = [];
fixture.cases.forEach((c, k) => {
  const d = tok.decoder();
  let got = "";
  for (const id of c.ids) got += d.push(id);
  got += d.flush();
  if (got === c.text) {
    same++;
  } else {
    bad.push({ k, kind: c.kind, want: c.text, got });
  }
});

for (const b of bad.slice(0, 5)) {
  console.log(`case ${b.k} (${b.kind}): want ${JSON.stringify(b.want).slice(0, 120)}`);
  console.log(`          got  ${JSON.stringify(b.got).slice(0, 120)}`);
}
console.log(`${same}/${fixture.cases.length} identical`);
process.exitCode = same === fixture.cases.length ? 0 : 1;
