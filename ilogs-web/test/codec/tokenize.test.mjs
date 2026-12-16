import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTokenizer } from "../../web/codec/tokenize.js";
import { detokenize } from "../../web/codec/detok.js";
import { parseNpy } from "../../web/codec/npy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const MODEL = path.join(here, "..", "..", "model");
const GOLD = path.join(here, "..", "golden-arch");
const have = fs.existsSync(path.join(MODEL, "tokenizer.json")) && fs.existsSync(path.join(MODEL, "tokenizer_config.json"));
const opts = { skip: have ? false : "model/tokenizer.json missing" };
const rd = (f) => JSON.parse(fs.readFileSync(path.join(MODEL, f), "utf8"));
let tk = null;
const get = () => (tk ??= buildTokenizer(rd("tokenizer.json"), rd("tokenizer_config.json")));

const goldens = fs.existsSync(GOLD) ? fs.readdirSync(GOLD).filter((d) => fs.existsSync(path.join(GOLD, d, "meta.json"))).sort() : [];

for (const G of goldens) {
  test(`golden ${G}: encode(detok) equals dec_tokens`, opts, () => {
    const meta = JSON.parse(fs.readFileSync(path.join(GOLD, G, "meta.json"), "utf8"));
    const want = parseNpy(new Uint8Array(fs.readFileSync(path.join(GOLD, G, "dec_tokens.npy")))).data;
    const texts = meta.stages.detok.flat();
    const t = get();
    const got = [];
    for (const x of texts) for (const id of t.encode(x)) got.push(id);
    assert.equal(got.length, want.length);
    for (let i = 0; i < got.length; i++) if (got[i] !== Number(want[i])) assert.fail(`${G}: id ${i}: ${got[i]} != ${want[i]}`);
    assert.equal(detokenize(t.table, Int32Array.from(got)), texts.join(""));
  });
}

test("fuzz: 5,000 strings equal tokenizers 0.23.3, and survive", opts, () => {
  const v = JSON.parse(fs.readFileSync(path.join(here, "vectors", "tok_cases.json"), "utf8"));
  assert.equal(v.cases.length, 5000);
  const t = get();
  let bad = 0;
  const msgs = [];
  v.cases.forEach((c, i) => {
    const got = t.encode(c);
    const want = v.ids[i];
    let same = got.length === want.length;
    for (let k = 0; same && k < got.length; k++) if (got[k] !== want[k]) same = false;
    if (!same) { bad++; if (msgs.length < 5) msgs.push(`case ${i} ${JSON.stringify(c).slice(0, 80)}: got ${[...got].slice(0, 12)} want ${want.slice(0, 12)}`); }
    else if (!c.includes("�") && detokenize(t.table, got) !== c) { bad++; msgs.push(`case ${i}: no survive`); }
  });
  assert.equal(bad, 0, msgs.join("\n"));
});

test("throughput", opts, () => {
  const g = goldens.length ? fs.readFileSync(path.join(GOLD, goldens[0], goldens.includes("G1") ? "text.txt" : "text.txt"), "utf8") : "x";
  let text = "";
  while (text.length < 2_000_000) text += g + "\n" + Math.random().toString(36).repeat(3);
  const t = get();
  const t0 = performance.now();
  const ids = t.encode(text);
  const s = (performance.now() - t0) / 1000;
  const mb = Buffer.byteLength(text) / 1e6;
  console.log(`tokenize: ${mb.toFixed(2)} MB, ${ids.length} ids in ${s.toFixed(2)} s = ${(mb / s).toFixed(2)} MB/s`);
  assert.ok(ids.length > 0);
});

test("encodeChecked rejects a lone surrogate", opts, () => {
  assert.throws(() => get().encodeChecked("a\ud800b"), /survive/);
  assert.equal(get().encodeChecked("ab").length, 1);
});
