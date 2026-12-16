import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pua, puaWithCount, unpua } from "../../web/codec/pua.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const pv = JSON.parse(fs.readFileSync(path.join(here, "vectors", "pua_cases.json"), "utf8")); // api.py _pua/_unpua via gen_hoist_pua.py
const hex = (u8) => Buffer.from(u8).toString("hex");
const fromHex = (h) => new Uint8Array(Buffer.from(h, "hex"));
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

test("pua: the vectors from api.py _pua, and unpua inverts them", () => {
  assert.ok(pv.pua.length >= 300);
  let withBad = 0, withE0 = 0;
  for (const c of pv.pua) {
    const data = fromHex(c.hex);
    const [text, nbad] = puaWithCount(data);
    assert.equal(text, c.text, c.name);
    assert.equal(nbad, c.nbad, c.name);
    assert.equal(pua(data), c.text, c.name);
    assert.equal(hex(unpua(c.text)), c.hex, c.name);
    if (c.nbad) withBad++;
    if (/[-]/.test(c.text)) withE0++;
  }
  assert.ok(withBad >= 150 && withE0 >= 100, `cases with bad bytes ${withBad}, with PUA chars ${withE0}`);
});

test("pua: bad bytes become U+E000+b, an existing U+E080..U+E0FF becomes its three UTF-8 bytes", () => {
  assert.equal(pua(Uint8Array.of(0x61, 0xff, 0x80, 0x62)), "ab");
  assert.deepEqual(puaWithCount(Uint8Array.of(0xc3)), ["", 1]);
  assert.equal(pua(new TextEncoder().encode("")), "");
  assert.equal(pua(new TextEncoder().encode("")), "");
  assert.equal(pua(new TextEncoder().encode("")), ""); // outside the range: untouched
  assert.equal(pua(Uint8Array.of(0xef, 0xbb, 0xbf, 0x41)), "﻿A"); // a BOM is kept, as Python's decode does
  assert.equal(pua(Uint8Array.of(0x41, 0xff, 0xef, 0xbb, 0xbf)), "A﻿");
  assert.equal(pua(new Uint8Array(0)), "");
});

test("unpua: the vectors from api.py _unpua", () => {
  let errors = 0;
  for (const c of pv.unpua) {
    if (c.result.error) {
      assert.throws(() => unpua(c.text), RangeError, c.name);
      errors++;
    } else {
      assert.equal(hex(unpua(c.text)), c.result.hex, c.name);
    }
  }
  assert.ok(errors >= 5 && pv.unpua.length >= 15);
});

test("unpua: returns bytes, and plain text takes the UTF-8 path", () => {
  const u = unpua("héllo 日本 \u{1f680}");
  assert.ok(u instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(u), "héllo 日本 \u{1f680}");
  assert.deepEqual(unpua("ab"), Uint8Array.of(0x61, 0x80, 0x62));
  assert.deepEqual(unpua("\u{1f680}"), Uint8Array.of(0xff, 0xf0, 0x9f, 0x9a, 0x80, 0xaa));
  assert.deepEqual(unpua("éࠀ퟿￿"), Uint8Array.of(0xc3, 0xa9, 0xc3, 0xe0, 0xa0, 0x80, 0xa9, 0xed, 0x9f, 0xbf, 0xef, 0xbf, 0xbf));
});

// the families of gen_hoist_pua.py systematic_pua(), rebuilt here byte for byte; Python's _pua text is checked by sha256
function family(name) {
  const out = [];
  const enc = new TextEncoder();
  if (name.startsWith("all pairs")) {
    for (let a = 0; a < 256; a++) for (let b = 0; b < 256; b++) out.push([a, b, 0x41]);
  } else if (name.startsWith("triples")) {
    for (const a of [0xe0, 0xe1, 0xec, 0xed, 0xee, 0xef, 0xf0, 0xf1, 0xf3, 0xf4, 0xf5]) {
      for (let b = 0; b < 256; b++) {
        for (const c of [0x00, 0x7f, 0x80, 0x82, 0x83, 0x8f, 0x90, 0x9f, 0xa0, 0xbf, 0xc0, 0xff]) out.push([a, b, c, 0x41]);
      }
    }
  } else if (name.startsWith("quads")) {
    for (const a of [0xf0, 0xf1, 0xf3, 0xf4, 0xf5, 0xf7, 0xf8, 0xff]) {
      for (const b of [0x7f, 0x80, 0x8f, 0x90, 0xbf, 0xc0]) {
        for (const c of [0x7f, 0x80, 0xbf, 0xc0]) for (const d of [0x7f, 0x80, 0xbf, 0xc0]) out.push([a, b, c, d, 0x41]);
      }
    }
  } else if (name.startsWith("all of U+E000")) {
    for (let i = 0xe000; i < 0xe200; i++) {
      const b = enc.encode(String.fromCodePoint(i));
      out.push([...b], [b[0], 0x41]);
    }
  } else throw new Error("unknown family " + name);
  return Uint8Array.from(out.flat());
}

test("pua: systematic byte patterns equal Python's decode with surrogateescape (sha256 of the text, bad count)", () => {
  assert.equal(pv.systematic.length, 4);
  for (const f of pv.systematic) {
    const data = family(f.name);
    assert.equal(data.length, f.bytes, f.name);
    const [text, nbad] = puaWithCount(data);
    assert.equal(nbad, f.nbad, f.name);
    assert.equal(sha(text), f.text_sha256, f.name);
    assert.equal(hex(unpua(text)), hex(data), f.name + ": round trip");
  }
});

test("pua then unpua is the identity on random byte strings that mix valid UTF-8, bad bytes and U+E080..U+E0FF", () => {
  let x = 777;
  const rnd = (n) => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) % n;
  const enc = new TextEncoder();
  const chars = ["a", "\n", "é", "日", "\u{1f680}", "", "", "", "", "﻿", "ࠀ", "￿"];
  for (let k = 0; k < 2000; k++) {
    const parts = [];
    for (let i = rnd(30); i > 0; i--) {
      const r = rnd(4);
      parts.push(r === 0 ? Uint8Array.of(0x80 + rnd(128)) : r === 1 ? enc.encode(chars[rnd(chars.length)]).subarray(0, 1 + rnd(2)) : enc.encode(chars[rnd(chars.length)]));
    }
    const data = Uint8Array.from(parts.flatMap((p) => [...p]));
    const text = pua(data);
    assert.ok(!/[\ud800-\udfff]/u.test(text), "no lone surrogate in the PUA text");
    assert.equal(hex(unpua(text)), hex(data));
  }
});

test("pua: a text of 3% bad bytes, 1 MB, converts in one pass each way", () => {
  const n = 1 << 20;
  const data = new Uint8Array(n);
  let x = 99;
  for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; data[i] = (x >>> 24) % 100 < 3 ? 0x80 + ((x >>> 8) % 128) : 0x20 + ((x >>> 16) % 90); }
  const [text, nbad] = puaWithCount(data);
  assert.ok(text.length <= n && text.length > n * 0.96, "text length " + text.length); // two adjacent bad bytes can form a valid character
  assert.ok(nbad > n * 0.02 && nbad < n * 0.04, "bad bytes " + nbad);
  assert.ok(Buffer.from(unpua(text)).equals(Buffer.from(data)));
});

const g4 = path.join(here, "..", "golden-arch", "G4");
const g4skip = fs.existsSync(path.join(g4, "text.txt")) && fs.existsSync(path.join(g4, "input.bin"))
  ? false : "golden archive G4 is not in test/golden-arch yet (text.txt, input.bin)";
test("G4: unpua of the PUA text of the golden archive equals its input bytes", { skip: g4skip }, () => {
  const text = fs.readFileSync(path.join(g4, "text.txt"), "utf8");
  const input = fs.readFileSync(path.join(g4, "input.bin"));
  const u = unpua(text);
  assert.equal(u.length, input.length);
  assert.ok(Buffer.from(u).equals(input));
});
