import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../../web/codec/tok_tables.js";

const h = readFileSync(new URL("./vectors/tok_tables.h", import.meta.url), "utf8");
const hdr = (name) => {
  const m = h.match(new RegExp(`TOK_${name}_RANGES\\[\\]\\[2\\] = \\{(.*?)\\};`));
  return Array.from(m[1].matchAll(/\d+/g), (x) => Number(x[0]));
};
const fold = (name) => Array.from(h.match(new RegExp(`TOK_FOLD_${name}\\[\\] = \\{(.*?)\\};`))[1].matchAll(/\d+/g), (x) => Number(x[0]));

for (const [name, arr, cnt] of [["L", T.LETTER, 677], ["N", T.NUMBER, 144], ["S", T.WHITESPACE, 10]]) {
  test(`${name}: sorted, disjoint, equals tok_tables.h`, () => {
    assert.equal(arr.length, cnt * 2);
    for (let i = 0; i < arr.length; i += 2) {
      assert.ok(arr[i] <= arr[i + 1]);
      if (i) assert.ok(arr[i] > arr[i - 1] + 1, "sorted, non-overlapping, non-adjacent");
    }
    assert.deepEqual(Array.from(arr), hdr(name));
  });
}

test("fold sets equal tok_tables.h and are sorted", () => {
  for (const k of ["S", "T", "M", "D", "R", "V", "L", "E", "L2"]) {
    const a = T["FOLD_" + k];
    assert.deepEqual(Array.from(a), fold(k), k);
    for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]);
  }
});

test("spot checks", () => {
  assert.ok(T.inFold(T.FOLD_S, 0x17f));
  assert.ok(T.inFold(T.FOLD_S, 0x53) && T.inFold(T.FOLD_S, 0x73));
  assert.ok(!T.inFold(T.FOLD_S, 0x41));
  assert.ok(T.isLetter(0x17f) && T.isLetter(0x41) && !T.isLetter(0x30));
  for (const cp of [0xa0, 0x85, 0x3000, 0x20, 0x0a]) assert.ok(T.isSpace(cp), cp.toString(16));
  assert.ok(!T.isSpace(0x41));
  for (let c = 0x30; c <= 0x39; c++) assert.ok(T.isNumber(c));
  assert.ok(T.isNumber(0x660) && !T.isLetter(0x660));
  assert.ok(!T.isNumber(0x41));
});
