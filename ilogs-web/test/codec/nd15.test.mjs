import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { isNd, ND_RANGES, ND_COUNT, UNIDATA_VERSION, PYTHON_VERSION } from "../../web/codec/nd15.js";

const members = new Set();
for (let i = 0; i < ND_RANGES.length; i += 2) for (let c = ND_RANGES[i]; c <= ND_RANGES[i + 1]; c++) members.add(c);

test("the table is well formed: even length, ascending, no range adjacent to the next, 680 code points", () => {
  assert.equal(ND_RANGES.length % 2, 0);
  let n = 0;
  for (let i = 0; i < ND_RANGES.length; i += 2) {
    assert.ok(ND_RANGES[i] <= ND_RANGES[i + 1], "range " + i / 2);
    if (i) assert.ok(ND_RANGES[i] > ND_RANGES[i - 1] + 1, "range " + i / 2 + " follows the previous one too closely");
    n += ND_RANGES[i + 1] - ND_RANGES[i] + 1;
  }
  assert.equal(n, ND_COUNT);
  assert.equal(members.size, ND_COUNT);
  assert.equal(ND_COUNT, 680);
  assert.match(UNIDATA_VERSION, /^\d+\.\d+\.\d+$/);
  assert.match(PYTHON_VERSION, /^\d+\.\d+\.\d+$/);
});

test("isNd: known members and non-members", () => {
  // members: ASCII, Arabic-Indic, Devanagari, Tibetan, fullwidth, mathematical digits, and the ones Unicode 15.0 added
  // (Kawi 11F50, Nag Mundari 1E4F0)
  const yes = [0x30, 0x39, 0x660, 0x669, 0x6f0, 0x6f9, 0x966, 0x96f, 0xf20, 0xf29, 0xff10, 0xff19, 0x104a0, 0x1d7ce, 0x1d7ff, 0x1e950,
    0x1fbf0, 0x1fbf9, 0x11da9, 0x11f50, 0x11f59, 0x1e4f0, 0x1e4f9];
  // not members: neighbours of ranges, superscripts and fractions (No), circled digits (No), Ethiopic and Tibetan half digits
  // (No), CJK numerals (Lo, Nl), the fullwidth solidus and colon, the last code point
  const no = [0, 0x2f, 0x3a, 0x41, 0xb2, 0xb3, 0xb9, 0xbc, 0x65f, 0x66a, 0x6ef, 0x6fa, 0x965, 0x970, 0xf2a, 0x1369, 0x2070, 0x2080, 0x2460,
    0x2776, 0x3007, 0x4e00, 0x5341, 0xff0f, 0xff1a, 0x1d7cd, 0x1d800, 0x1f100, 0x1fbfa, 0x10ffff];
  for (const c of yes) assert.equal(isNd(c), true, "member " + c.toString(16));
  for (const c of no) assert.equal(isNd(c), false, "non-member " + c.toString(16));
});

test("isNd: binary search equals the set of members on every code point", () => {
  for (let c = 0; c <= 0x10ffff; c++) if (isNd(c) !== members.has(c)) assert.fail("code point " + c.toString(16));
});

test("isNd: not a code point is an error, not false", () => {
  for (const bad of [-1, 0x110000, 1.5, NaN, Infinity, "5", null, undefined]) assert.throws(() => isNd(bad), RangeError, String(bad));
});

test("isNd against the engine's \\p{Nd}: equal, or a superset by later Unicode versions only", (t) => {
  const re = /\p{Nd}/u;
  const extra = [];
  for (let c = 0; c <= 0x10ffff; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const e = re.test(String.fromCodePoint(c));
    if (members.has(c) && !e) assert.fail(`${c.toString(16)} is in the table but not Nd in this engine`);
    if (e && !members.has(c)) extra.push(c);
  }
  const v = process.versions.unicode;
  if (v === UNIDATA_VERSION || v === "15.0" || v === "15.1") assert.deepEqual(extra, [], `engine unicode ${v}`);
  else for (const c of extra) assert.ok(c >= 0x10000, "an old BMP digit missing from the table: " + c.toString(16)); // Unicode 16+ added astral digits only
  t.diagnostic(`node unicode ${v}: ${extra.length} code points are Nd there and not in the table (table: Unicode ${UNIDATA_VERSION})`);
});

// the interpreter on this machine, when its Unicode version is the table's: category Nd and re's \d, both recomputed
const py = spawnSync("python3", ["-I", "-c", [
  "import re, sys, unicodedata",
  "d = re.compile(r'\\d')",
  "a = [c for c in range(0x110000) if unicodedata.category(chr(c)) == 'Nd']",
  "b = [c for c in range(0x110000) if d.fullmatch(chr(c))]",
  "assert a == b",
  "print(unicodedata.unidata_version); print(','.join(map(str, a)))",
].join("\n")], { encoding: "utf8", timeout: 60000 });
const [pyVersion, pyList] = py.status === 0 ? py.stdout.trim().split("\n") : [null, null];
const pySkip = pyVersion === null ? "python3 not available here"
  : pyVersion !== UNIDATA_VERSION ? `python3 here has Unicode ${pyVersion}, the table is ${UNIDATA_VERSION}` : false;
test("isNd equals this machine's python3 (unicodedata Nd and re \\d) when the Unicode versions match", { skip: pySkip }, () => {
  const want = pyList.split(",").map(Number);
  assert.equal(want.length, ND_COUNT);
  assert.deepEqual([...members], want);
});
