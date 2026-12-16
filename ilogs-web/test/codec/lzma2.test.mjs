import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lzma2Decode, xzDecode } from "../../web/codec/lzma2.js";
import { crc32 } from "../../web/codec/crc32.js";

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

// The xz container without vectors (the field payloads of a version-2 GB archive are xz streams, U14): streams written by hand
// around stored LZMA2 chunks, to cover the container's own bytes: block padding relative to the block's start, the check field of
// each type, several blocks, an empty one. The vectors above cover compressed data against Python's xz.
function xzStored(blocks, check = 1) {
  const checkLen = { 0: 0, 1: 4, 4: 8, 10: 32 }[check];
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
  const out = [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0, 0, check];
  out.push(...u32(crc32(Uint8Array.of(0, check))));
  const recs = [];
  for (const data of blocks) {
    const hdr = [2, 0, 0x21, 1, 0x16, 0, 0, 0];                       // 12 bytes with the CRC32: no sizes, one filter, LZMA2
    hdr.push(...u32(crc32(Uint8Array.from(hdr))));
    const z = [];
    for (let o = 0, first = true; o < data.length; o += 65536, first = false) {
      const c = data.subarray(o, o + 65536);
      z.push(first ? 1 : 2, (c.length - 1) >> 8, (c.length - 1) & 255, ...c);
    }
    z.push(0);
    const blk = [...hdr, ...z];
    while (blk.length % 4) blk.push(0);
    blk.push(...(check === 1 ? u32(crc32(data)) : new Array(checkLen).fill(0)));   // CRC64 and SHA-256 are skipped by the reader
    out.push(...blk);
    recs.push([hdr.length + z.length + checkLen, data.length]);
  }
  const vli = (n) => { const o = []; while (n >= 128) { o.push((n & 127) | 128); n >>= 7; } o.push(n); return o; };
  const idx = [0, ...vli(recs.length), ...recs.flatMap(([u, n]) => [...vli(u), ...vli(n)])];
  while ((idx.length + 4) % 4) idx.push(0);
  idx.push(...u32(crc32(Uint8Array.from(idx))));
  const back = u32(idx.length / 4 - 1);
  out.push(...idx, ...u32(crc32(Uint8Array.from([...back, 0, check]))), ...back, 0, check, 0x59, 0x5a);
  return Uint8Array.from(out);
}
test("xz container by hand: every check type, block padding, several blocks, an empty block", () => {
  const rnd = (n, k) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + k * 7 + (i >> 3)) & 255);
  for (const check of [0, 1, 4, 10]) {
    for (const lens of [[], [0], [1], [5], [4], [7, 3, 0, 65536 + 9], [100000]]) {
      const blocks = lens.map((n, k) => rnd(n, k));
      const want = Buffer.concat(blocks);
      const got = xzDecode(xzStored(blocks, check));
      assert.ok(Buffer.from(got).equals(want), `check ${check}, blocks ${lens}`);
    }
  }
});
test("xz container: refusals", () => {
  const ok = xzStored([Uint8Array.of(1, 2, 3)]);
  assert.deepEqual([...xzDecode(ok)], [1, 2, 3]);
  const bad = ok.slice(); bad[0] ^= 1;
  assert.throws(() => xzDecode(bad), /bad magic/);
  const delta = ok.slice(); delta[12 + 2] = 0x03;                       // block header: filter id 3 (delta), not LZMA2
  assert.throws(() => xzDecode(delta), /unsupported filter/);
  for (let n = 0; n < 12 + 12 + 4; n++) assert.throws(() => xzDecode(ok.subarray(0, n)), `cut ${n}`);   // inside the headers and the chunk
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
