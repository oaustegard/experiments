import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { unhoist, dumps, MARK, SEP, END } from "../../web/codec/hoist.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(fs.readFileSync(path.join(here, "vectors", f), "utf8"));
const esc = load("json_escape_table.json"); // python json module: code points whose dumps(ensure_ascii=False) is not the char
const hv = load("hoist_cases.json"); // ref/hoist.py hoist and unhoist, copied into gen_hoist_pua.py

test("the escape table is the C0 controls, the quote and the backslash", () => {
  const cps = esc.escapes.map(([cp]) => cp);
  assert.deepEqual(cps, [...Array(32).keys(), 0x22, 0x5c]);
  const e = new Map(esc.escapes);
  assert.equal(e.get(8), "\\b"); assert.equal(e.get(9), "\\t"); assert.equal(e.get(10), "\\n");
  assert.equal(e.get(12), "\\f"); assert.equal(e.get(13), "\\r"); assert.equal(e.get(0x1f), "\\u001f");
  assert.equal(e.get(0x22), '\\"'); assert.equal(e.get(0x5c), "\\\\");
  assert.equal(esc.surrogates.slice(0, 3), "raw");
});

test("JSON.stringify equals json.dumps(ensure_ascii=False) on every code point outside the surrogates", () => {
  const table = new Map(esc.escapes);
  let n = 0;
  const bad = [];
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const ch = String.fromCodePoint(cp);
    const want = '"' + (table.get(cp) ?? ch) + '"';
    n++;
    if (JSON.stringify(ch) !== want || dumps(ch) !== want) bad.push(cp.toString(16));
  }
  assert.equal(n, 0x110000 - 2048);
  assert.deepEqual(bad, []);
});

test("dumps writes a lone surrogate raw, as Python does", () => {
  for (let c = 0xd800; c <= 0xdfff; c++) {
    const ch = String.fromCharCode(c);
    assert.equal(dumps(ch), '"' + ch + '"', c.toString(16));
  }
  // a text "\ud800" (backslash, u, d, 8, 0, 0) is not a surrogate: its backslash is escaped, nothing is undone
  assert.equal(dumps("\\ud800"), '"\\\\ud800"');
  assert.equal(dumps("\\\ud800"), '"\\\\\ud800"');
  assert.equal(dumps("\ud83d\ude00"), '"\ud83d\ude00"'); // a pair is one character
  assert.equal(dumps("\ud83d\ud83d\ude00\ude00"), '"\ud83d\ud83d\ude00\ude00"');
});

test("dumps equals a per-character table lookup on random strings, lone surrogates included", () => {
  const table = new Map(esc.escapes);
  let x = 12345;
  const rnd = (n) => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) % n;
  const pool = [0x22, 0x5c, 0x0a, 0x00, 0x1f, 0x75, 0x64, 0x38, 0x30, 0x61, 0x7f, 0xe9, 0x2028, 0xfeff, 0xd800, 0xdbff, 0xdc00, 0xdfff,
    0xdc80, 0x1f680, 0x10ffff, 0x65e5];
  for (let k = 0; k < 3000; k++) {
    const units = [];
    for (let i = rnd(40); i > 0; i--) {
      const cp = pool[rnd(pool.length)];
      if (cp > 0xffff) units.push(String.fromCodePoint(cp)); else units.push(String.fromCharCode(cp));
    }
    const s = units.join("");
    const want = '"' + [...s].map((ch) => table.get(ch.codePointAt(0)) ?? ch).join("") + '"'; // for..of keeps lone surrogates whole
    assert.equal(dumps(s), want, JSON.stringify(s));
  }
});

test("unhoist: the vectors from the reference's own hoist and unhoist", () => {
  assert.ok(hv.cases.length >= 120);
  let ok = 0, err = 0, flagged = 0, hoistedAndUnhoisted = 0;
  for (const c of hv.cases) {
    if ("text" in c) {
      assert.equal(c.flag, c.hoisted !== c.text, c.name); // the flag is exactly "the text changed"
      if (c.flag) flagged++;
    }
    const r = c.result;
    if (r.error !== undefined) {
      assert.throws(() => unhoist(c.hoisted), { name: "Error", message: r.error }, c.name);
      err++;
    } else {
      const want = r.roundtrip ? c.text : r.ok;
      assert.equal(typeof want, "string", c.name);
      assert.equal(unhoist(c.hoisted), want, c.name);
      ok++;
      if (c.flag) { assert.equal(want, c.text, c.name); hoistedAndUnhoisted++; }
    }
  }
  assert.ok(flagged >= 60, "hoisted cases: " + flagged);
  assert.equal(hoistedAndUnhoisted, flagged);
  assert.ok(err >= 10 && ok >= 60, `ok ${ok} error ${err}`);
});

test("unhoist: named shapes", () => {
  const byName = new Map(hv.cases.map((c) => [c.name, c]));
  const get = (n) => { const c = byName.get(n); assert.ok(c, n); return c; };
  // the long-key case keeps its key and value text in the skeleton only when nothing is hoisted
  assert.equal(get("long key, short value").flag, false);
  assert.equal(get("long key is not hoisted").flag, true);
  assert.equal(get("source escaped with ensure_ascii: not hoisted").flag, false);
  assert.equal(get("not JSON: plain log text").flag, false);
  assert.equal(get("text holds U+001E").flag, false);
  assert.equal(get("empty text").flag, false);
  for (const n of ["CJK", "emoji and astral", "escapes: quote backslash tab newline", "all C0 controls in one value", "value ends with a newline"]) {
    const c = get(n);
    assert.equal(c.flag, true, n);
    assert.equal(unhoist(c.hoisted), c.text, n);
    assert.ok(c.hoisted.includes(SEP) && c.hoisted.endsWith(END) && c.hoisted.includes(MARK), n);
  }
});

test("unhoist: by hand", () => {
  assert.equal(unhoist(`{"a":${MARK}}` + SEP + `x"y\n\tz` + END), '{"a":"x\\"y\\n\\tz"}');
  assert.equal(unhoist(`${MARK}|${MARK}` + SEP + "a" + END + "b\n" + END), '"a"|"b\\n"');
  assert.equal(unhoist(MARK + SEP + "\u0001\u007f\u2028é日\u{1f680}" + END), '"\\u0001\u007f\u2028é日\u{1f680}"');
  for (const bad of ["", "abc", SEP, SEP + END.slice(0, 1), "x" + SEP + "y", MARK + SEP + "a", MARK + SEP + END + END, "q" + SEP + "a" + END]) {
    assert.throws(() => unhoist(bad), Error, JSON.stringify(bad));
  }
  assert.throws(() => unhoist("q" + SEP + "a" + END), { message: "hoisted strings do not match the markers" });
  assert.throws(() => unhoist("q"), { message: "not a hoisted text" });
});
