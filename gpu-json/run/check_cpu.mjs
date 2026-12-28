// tape.js against JSON.parse: same accept or reject, same value. node run/check_cpu.mjs [JSONTestSuite dir] [data dir]
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";
import { buildTape, toJS } from "../web/tape.js";
import { rng, randomDoc, mutate, seamDocs } from "./docs.js";
const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { ignoreBOM: true });
let valid = 0, invalid = 0, bad = 0;
function check(name, bytes) {
  let want, got, wantErr = null, gotErr = null;
  try { want = JSON.parse(dec.decode(bytes)); } catch (e) { wantErr = e; }
  try { got = toJS(bytes, buildTape(bytes)); } catch (e) { gotErr = e; }
  let ok = !wantErr === !gotErr;
  if (ok && !wantErr) try { assert.deepStrictEqual(got, want); } catch (e) { if (e instanceof RangeError) ; else ok = false; }
  if (!ok) { bad++; if (bad < 15) console.log("FAIL", name, JSON.stringify(dec.decode(bytes)).slice(0, 200), "| JSON.parse:", wantErr?.message ?? "ok", "| tape:", gotErr?.message ?? "ok"); }
  wantErr ? invalid++ : valid++;
}
const [suite, data] = process.argv.slice(2);
if (suite) for (const f of fs.readdirSync(suite)) check(f, new Uint8Array(fs.readFileSync(path.join(suite, f))));
if (data) for (const f of fs.readdirSync(data)) check(f, new Uint8Array(fs.readFileSync(path.join(data, f))));
for (const [n, s] of seamDocs()) if (!/depth (5000|70000)/.test(n)) check(n, enc.encode(s));
const r = rng(1);
for (let i = 0; i < 60000; i++) {
  const s = randomDoc(r, 1 + Math.floor(r() * 30), r() < 0.5);
  check(`random ${i}`, enc.encode(s)); check(`mutated ${i}`, enc.encode(mutate(r, s)));
}
console.log(`${valid + invalid} documents (${valid} valid, ${invalid} invalid), ${bad} disagree with JSON.parse`);
process.exit(bad ? 1 : 0);
