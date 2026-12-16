import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildDetokTable, detokenize, detokenizeBytes } from "../../web/codec/detok.js";
import { parseNpy } from "../../web/codec/npy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const M = path.join(here, "..", "..", "model");
const files = ["tokenizer.json", "tokenizer_config.json", "pairs/p4096_a1bg/pairs.npy"].map((f) => path.join(M, f));
const missing = files.filter((f) => !fs.existsSync(f));
const skip = missing.length ? "model files missing: " + missing.join(", ") : false;
const cases = path.join(here, "detok_cases.json");

let table;
const get = () => table ??= buildDetokTable(JSON.parse(fs.readFileSync(files[0], "utf8")), JSON.parse(fs.readFileSync(files[1], "utf8")));

test("tokenizer.json size", { skip }, () => assert.equal(fs.statSync(files[0]).size, 7031645));
test("table size and byte totals", { skip }, () => {
  const t = get();
  assert.equal(t.size, 151669);
  let s = 0; for (let i = 0; i < 151643; i++) s += t.bytesOf(i).length;
  assert.equal(s, 975969);
  assert.equal(t.pool.length, s + [...Array(26).keys()].reduce((a, k) => a + t.bytesOf(151643 + k).length, 0));
});
test("marker and pair ids are errors", { skip }, () => {
  const t = get();
  for (const id of [151669, 151936, 155000, -1]) assert.throws(() => detokenize(t, [id]), RangeError);
});
test("exact agreement with Python decoding", { skip: skip || (!fs.existsSync(cases) && "run gen_detok.py first") }, () => {
  const t = get(); const j = JSON.parse(fs.readFileSync(cases, "utf8"));
  let s = 0; for (let i = 0; i < 151643; i++) s += t.bytesOf(i).length;
  assert.equal(s, j.total_0_151642);
  assert.ok(j.cases.length >= 3000);
  for (const c of j.cases) assert.equal(Buffer.from(detokenizeBytes(t, c.ids)).toString("hex"), c.hex);
});
test("fatal UTF-8", { skip }, () => {
  const t = get();
  // a lone continuation byte: find a piece that is exactly one byte >= 0x80
  let id = -1;
  for (let i = 0; i < 151643; i++) { const b = t.bytesOf(i); if (b.length === 1 && b[0] >= 0x80) { id = i; break; } }
  assert.ok(id >= 0);
  assert.throws(() => detokenize(t, [id]), TypeError);
  assert.equal(detokenize(t, [151643]), "<|endoftext|>");
});
test("pairs.npy", { skip }, () => {
  const buf = fs.readFileSync(files[2]);
  assert.equal(buf.length, 32896);
  const { data, shape } = parseNpy(new Uint8Array(buf));
  assert.deepEqual(shape, [4096, 2]);
  assert.ok(data instanceof Int32Array);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  assert.equal(data[0], dv.getInt32(128, true)); assert.equal(data[1], dv.getInt32(132, true));
  assert.equal(data[8190], dv.getInt32(32896 - 8, true)); assert.equal(data[8191], dv.getInt32(32896 - 4, true));
  console.log("first", [data[0], data[1]], "last", [data[8190], data[8191]]);
});
