// ncol zip side (web/codec/ncol.js) against the vectors of ref/gen_ncol.py (the reference's numcol.extract): coded texts and the five
// streams before LZMA, byte for byte. The LZMA encoder is a stub that records its inputs and returns the vector's compressed bytes;
// ncol.jail.test.mjs runs the real wasm (payload equality). restoreXform must invert every case.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { ncolHook, find } from "../../web/codec/ncol.js";
import { restoreXform } from "../../web/codec/xforms.js";

const v = JSON.parse(fs.readFileSync(fileURLToPath(new URL("./vectors/ncol.json", import.meta.url)), "utf8"));
const hex = (u) => Buffer.from(u).toString("hex");

test("vectors: at least 30 cases, with no-ops and ncol payloads", () => {
  assert.ok(v.cases.length >= 30);
  assert.ok(v.cases.some((c) => c.pay === null) && v.cases.some((c) => c.pay !== null));
});

for (const c of v.cases) {
  test(`ncol/${c.name}: texts and raw streams equal the reference`, () => {
    const calls = [];
    const lz = {
      raw(data, o) {
        assert.equal(o.preset, (9 | 0x80000000) >>> 0);
        calls.push(hex(data));
        return Buffer.from(c.zs[calls.length - 1], "hex");
      },
    };
    const input = c.texts.slice();
    const r = ncolHook(input, lz);
    assert.deepEqual(input, c.texts, "input not modified");
    if (c.pay === null) {
      assert.equal(r, null);
      assert.equal(calls.length, 0);
      return;
    }
    assert.ok(r);
    assert.deepEqual(r.texts, c.coded);
    assert.deepEqual(calls, c.raws);
    assert.equal(hex(r.pay), c.pay);
    assert.deepEqual(restoreXform("ncol", r.texts, r.pay), c.texts);
  });
}

test("find: spans of the numbers", () => {
  assert.deepEqual(find("a 12345678.123456 b", 14), [[2, 17]]);
  assert.deepEqual(find("a 1234567.123456 b", 14), []);
  assert.deepEqual(find("x-12345678.123456", 14), []);
  assert.deepEqual(find("x -12345678.123456 ", 14), [[2, 18]]);
  assert.deepEqual(find("é12345678.123456 \u{1d7d8}12345678.123456", 14), []);
});
