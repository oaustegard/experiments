// U11, U14: web/codec/unzip.js, an ilogs file to its bytes, on the oracle engine (test/codec/oracle.js). Every golden, in
// either GB layout (compact, version 2), must give back input.bin byte for byte; damage must be refused. Needs the model's
// tokenizer files and pair dictionary under model/ (gitignored); skips without them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseNpy } from "../../web/codec/npy.js";
import { buildDetokTable } from "../../web/codec/detok.js";
import { parseFile, parseModelPayload, parseGB } from "../../web/codec/container.js";
import { unzip } from "../../web/codec/unzip.js";
import { OracleEngine, goldenSegments, codedSegments } from "./oracle.js";

const ROOT = new URL("../../", import.meta.url), GOLD = new URL("test/golden-arch/", ROOT);
const tokJ = new URL("model/tokenizer.json", ROOT), tokC = new URL("model/tokenizer_config.json", ROOT);
const pairsF = new URL("model/pairs/p4096_a1bg/pairs.npy", ROOT);
const have = fs.existsSync(tokJ) && fs.existsSync(tokC) && fs.existsSync(pairsF);
const NPY = ["zip_ev", "zip_off", "zip_plo", "zip_phi", "zip_mlo", "zip_mhi", "zip_d", "zip_L"];

const detok = have ? buildDetokTable(JSON.parse(fs.readFileSync(tokJ, "utf8")), JSON.parse(fs.readFileSync(tokC, "utf8"))) : null;
const pairs = have ? Int32Array.from(parseNpy(new Uint8Array(fs.readFileSync(pairsF))).data, Number) : null;

function oracleFor(name, file) {
  const dir = new URL(`${name}/`, GOLD), g = {};
  for (const k of NPY) g[k] = Array.from(parseNpy(new Uint8Array(fs.readFileSync(new URL(`${k}.npy`, dir)))).data, Number);
  const fr = parseFile(file).frames.find((f) => f.mode === 0 || f.mode === 4);
  const { osegs } = goldenSegments(g, codedSegments(parseGB(parseModelPayload(fr.payload).gb)));
  return new OracleEngine({ segs: osegs });
}

const goldens = fs.readdirSync(GOLD).filter((d) => /^G\d+$/.test(d) && fs.existsSync(new URL(`${d}/file.ilog`, GOLD))).sort();
for (const name of goldens) {
  const dir = new URL(`${name}/`, GOLD);
  const inp = new URL(fs.existsSync(new URL("input.bin", dir)) ? "input.bin" : "text.txt", dir);   // input.bin: inputs that are not UTF-8
  const file = new Uint8Array(fs.readFileSync(new URL("file.ilog", dir))), want = new Uint8Array(fs.readFileSync(inp));
  let engine, bad, why = have ? null : "model/ tokenizer files or pairs.npy missing";
  if (!why) try { engine = oracleFor(name, file); } catch (e) { bad = e; }   // a container the reader cannot parse fails the test
  test(`${name}: file.ilog decodes to input.bin (${want.length} B)`, { skip: why ?? false }, async () => {
    if (bad) throw bad;
    const logs = [];
    const got = await unzip(file, { engine, detok, pairs, decode: { D: 3, G: 2 }, log: (m) => logs.push(m) });
    assert.equal(got.length, want.length);
    assert.ok(Buffer.from(got).equals(Buffer.from(want)), "bytes differ");
    assert.ok(logs.some((l) => l.startsWith("decode:")), logs.join("\n"));
  });
  test(`${name}: a damaged file is refused`, { skip: why ?? false }, async () => {
    if (bad) throw bad;
    const dmg = file.slice();
    dmg[dmg.length - 9] ^= 0x04;                            // inside the last segment's payload
    await assert.rejects(unzip(dmg, { engine: oracleFor(name, file), detok, pairs, decode: { D: 1, G: 1 } }));
    const crc = file.slice();
    crc[6 + 1 + 2] ^= 0x01;                                // a byte of the first frame's CRC32 (mode, 2-byte length varint)
    await assert.rejects(unzip(crc, { engine: oracleFor(name, file), detok, pairs, decode: { D: 1, G: 1 } }), /check failed|CRC|corrupt/i);
  });
}
