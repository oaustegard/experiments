// web/codec/xforms.js: the restorers of lnum2, ncol and b64 against vectors made by the reference transforms
// (ref/gen_xforms.py, run in the jail; vectors in test/codec/vectors/xforms_*.json). ncol's column key folds digit runs with the
// fixed Unicode Nd table of web/codec/nd15.js, which one test checks against the reference's own \d.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { restoreXform } from "../../web/codec/xforms.js";
import { lzma2Decode } from "../../web/codec/lzma2.js";
import { isNd } from "../../web/codec/nd15.js";

const vdir = path.join(path.dirname(fileURLToPath(import.meta.url)), "vectors");

function load(kind) {
  const f = path.join(vdir, `xforms_${kind}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
}
const hex = (h) => new Uint8Array(Buffer.from(h, "hex"));
const NO_VEC = "vectors missing: run ref/gen_xforms.py in the jail (see its header) and copy xforms_*.json to test/codec/vectors";

for (const kind of ["lnum2", "ncol", "b64"]) {
  const v = load(kind);
  const skip = v ? false : NO_VEC;
  test(`${kind}: vectors present`, { skip: v ? false : NO_VEC }, () => assert.ok(v.cases.length >= 5));
  for (const c of v ? v.cases : []) {
    test(`${kind}/${c.name}: compact payload`, { skip }, () => {
      const coded = c.coded.slice();
      assert.notDeepEqual(c.coded, c.texts, "the vector must hold something to restore");
      assert.deepEqual(restoreXform(kind, coded, hex(c.pay)), c.texts);
      assert.deepEqual(coded, c.coded, "the input texts are not modified");
    });
    if (c.xz) {
      test(`${kind}/${c.name}: version-2 (xz) payload`, { skip }, () => {
        assert.deepEqual(restoreXform(kind, c.coded, hex(c.xz)), c.texts);
      });
    }
    test(`${kind}/${c.name}: truncated payload throws`, { skip }, () => {
      const pay = hex(c.pay);
      assert.throws(() => restoreXform(kind, c.coded, pay.subarray(0, pay.length >> 1)), /xforms|lzma2|xz/);
    });
  }
  test(`${kind}: a payload that is neither 0x00 + raw nor xz throws`, { skip }, () => {
    const pay = hex(v.cases[0].pay);
    pay[0] = 1;
    assert.throws(() => restoreXform(kind, v.cases[0].coded, pay), /xz/);
    assert.throws(() => restoreXform(kind, v.cases[0].coded, new Uint8Array(0)), /xz/);
  });
}

test("kinds other than lnum2, ncol and b64 are refused", () => {
  for (const k of ["lnum", "dline", "jkeys", "wdict", "wline", "wcol", "ts", "hex", "id", "", "constructor", "__proto__", "toString"]) {
    assert.throws(() => restoreXform(k, ["x"], new Uint8Array([0])), /xforms: kind/, k);
  }
});

test("lnum2: texts without numbered runs come back as they are", { skip: load("lnum2") ? false : NO_VEC }, () => {
  const v = load("lnum2");
  const c = v.cases.find((x) => x.name === "multi_texts");
  // texts the transform did not touch come back identical, whatever the position in the list
  assert.equal(restoreXform("lnum2", c.coded, hex(c.pay))[1], c.texts[1]);
  assert.equal(restoreXform("lnum2", c.coded, hex(c.pay))[3], "");
});

// b64: the base64 encoder against Node's Buffer, every length around the padding cases, with hand-built payloads
test("b64: encoder equals Buffer for lengths 1..200 (padding 0, 1, 2)", () => {
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) & 255;
  for (let n = 1; n <= 200; n++) {
    const data = Uint8Array.from({ length: n }, rnd);
    const pad = (3 - (n % 3)) % 3;
    const chars = (n + pad) / 3 * 4;
    const raw = new Uint8Array([0, 1, 0x07, 1, ...varint(((chars / 4) << 2) | pad), ...data]);
    const [out] = restoreXform("b64", ["<\x07>"], new Uint8Array([0, ...raw]));
    assert.equal(out, `<${Buffer.from(data).toString("base64")}>`, `n=${n}`);
  }
});

test("b64: more placeholders than runs throws", () => {
  const raw = new Uint8Array([0, 0, 1, 7, 1, 4, 1, 2, 3]); // one run of 3 bytes
  assert.throws(() => restoreXform("b64", ["\x07 \x07"], raw), /b64/);
  assert.throws(() => restoreXform("b64", ["\x07"], new Uint8Array([0, 1, 1, 7, 0])), /b64: unknown version/);
});

function varint(x) {
  const out = [];
  while (x >= 128) {
    out.push((x & 127) | 128);
    x >>>= 7;
  }
  out.push(x);
  return out;
}

// ncol: what the vectors cover. The op counts come from decoding the op stream here, apart from the restorer.
function ncolOps(payHex) {
  const raw = hex(payHex).subarray(1);
  let p = 0;
  const uv = () => {
    let x = 0, m = 1, c;
    do {
      c = raw[p++];
      x += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    return x;
  };
  const phLen = uv();
  p += phLen; // placeholder
  uv(); // min_sig
  const L = uv();
  const ops = lzma2Decode(raw.subarray(p, p + L));
  const n = [0, 0, 0, 0, 0];
  for (const o of ops) n[o]++;
  return n;
}

test("ncol: the vectors use every op byte, wide shapes and BigInt-sized deltas", { skip: load("ncol") ? false : NO_VEC }, () => {
  const v = load("ncol");
  const tot = [0, 0, 0, 0, 0];
  for (const c of v.cases) {
    const ops = ncolOps(c.pay);
    assert.deepEqual(ops, c.ops, c.name);
    ops.forEach((x, i) => (tot[i] += x));
  }
  assert.ok(tot.every((x) => x > 0), `op counts ${tot}`);
  const all = v.cases.flatMap((c) => c.texts).join("\n");
  assert.match(all, /(?<![0-9])[0-9]{127,}\.[0-9]{6}/, "an integer part of 127+ digits");
  assert.match(all, /-[0-9]{131,}\.[0-9]{6}/, "a negative one of 131+");
  assert.match(all, /(?<![0-9])[0-9]{20}\.[0-9]{20}(?![0-9])/, "40-digit numbers");
  assert.match(all, /[\u{1d7ce}-\u{1d7ff}]/u, "an astral digit in a key window");
});

test("ncol: isNd agrees with Python's \\d over every code point (the vectors carry the reference's table)", { skip: load("ncol") ? false : NO_VEC }, () => {
  const v = load("ncol");
  const want = new Uint8Array(0x110000);
  for (const [lo, hi] of v.nd) want.fill(1, lo, hi + 1);
  const bad = [];
  for (let c = 0; c < 0x110000 && bad.length < 10; c++) if (Boolean(isNd(c)) !== Boolean(want[c])) bad.push(c.toString(16));
  assert.deepEqual(bad, [], `Python ${v.python} / Unicode ${v.unidata}`);
});
