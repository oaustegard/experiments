import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lzma2Decode, xzDecode } from "../../web/codec/lzma2.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "lzma2-vectors");
const idx = path.join(dir, "index.json");
const skip = fs.existsSync(idx) ? false : "vectors missing: run python3 test/codec/gen_lzma2.py first";
const cases = skip ? [] : JSON.parse(fs.readFileSync(idx, "utf8"));
const rd = (n, e) => new Uint8Array(fs.readFileSync(path.join(dir, n + e)));

test("vectors present", { skip }, () => assert.ok(cases.length > 0));
for (const name of cases) {
  test(name, () => {
    const want = rd(name, ".out"), got0 = rd(name, ".bin");
    const got = name.startsWith("xz_") ? xzDecode(got0) : lzma2Decode(got0, { dictSize: 1 << 24 });
    assert.equal(got.length, want.length);
    assert.ok(Buffer.from(got).equals(Buffer.from(want)));
    if (name.startsWith("raw_")) {
      const g2 = lzma2Decode(got0, { dictSize: 1 << 24, outSize: want.length });
      assert.ok(Buffer.from(g2).equals(Buffer.from(want)));
    }
  });
}
test("corrupt input throws", { skip }, () => {
  assert.throws(() => lzma2Decode(new Uint8Array([0xe0, 0, 5, 0, 3, 0x5d, 0, 1, 2, 3]), {}));
  assert.throws(() => xzDecode(new Uint8Array(20)));
});

const tiny = "/tmp/jail/ilogs/tiny.log.ilog";
test("tiny.log.ilog mode-3 frame", { skip: fs.existsSync(tiny) ? false : "tiny.log.ilog not found" }, () => {
  const b = new Uint8Array(fs.readFileSync(tiny));
  assert.equal(Buffer.from(b.subarray(0, 4)).toString(), "ILGZ");
  let p = 6;
  assert.equal(b[p++], 3);
  const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return r; };
  const rawLen = v(); p += 4; const plen = v();
  const out = lzma2Decode(b.subarray(p, p + plen), { dictSize: 1 << 20 });
  assert.equal(rawLen, 130);
  assert.equal(out.length, 130);
});
