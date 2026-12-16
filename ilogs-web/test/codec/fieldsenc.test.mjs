// Field extraction, the zip side. Oracles: the golden archives' side blobs (byte for byte for the compact layout) and the
// vectors of ref/gen_fields.py (the reference `extract`; `extracted` and `side_raw` are its output).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSide, restoreFields, CODE0 } from "../../web/codec/fields.js";
import { extractFields } from "../../web/codec/fieldsenc.js";
import { headerOf, layoutOf } from "./golden.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const unhex = (h) => Uint8Array.from(Buffer.from(h, "hex"));
const hex = (u) => Buffer.from(u).toString("hex");
const strip = (ps) => ps.map(({ kind, ph, raw }) => ({ kind, ph, raw: hex(raw) }));

const goldenDir = here("../golden-arch/");
const goldens = fs.readdirSync(goldenDir).filter((d) => fs.existsSync(`${goldenDir}${d}/meta.json`)).sort();
for (const g of goldens) {
  const meta = JSON.parse(fs.readFileSync(`${goldenDir}${g}/meta.json`, "utf8"));
  const gb = fs.readFileSync(`${goldenDir}${g}/archive.gb`);
  const side = meta.stages?.fields_restored && headerOf(meta, gb).fside;
  if (!side) continue;
  const want = parseSide(side);
  if (want.some((p) => p.x)) continue; // lnum2 / ncol / b64 are units F2-F4
  test(`${g}: extract(fields_restored) gives detok and the archive's side blob`, () => {
    const orig = meta.stages.fields_restored[0];
    const r = extractFields(orig);
    assert.equal(r.text.length, meta.stages.detok[0].length);
    r.text.forEach((t, i) => assert.ok(t === meta.stages.detok[0][i], `detok ${i} differs`));
    assert.deepEqual(strip(r.kinds), strip(want));
    assert.deepEqual(strip(parseSide(r.side)), strip(want));
    if (layoutOf(gb) === "compact") assert.equal(hex(r.side), hex(side), "side blob differs");
    restoreFields(r.text, r.side).forEach((t, i) => assert.ok(t === orig[i], `restoreFields does not invert text ${i}`));
  });
}

// vectors of the reference: kinds explicit (no `auto`), texts a list
for (const name of ["ts", "hex", "id", "mixed"]) {
  const vs = JSON.parse(fs.readFileSync(here(`./vectors/fields_${name}.json`), "utf8"));
  for (const v of vs) {
    test(`vector ${v.name}: extractFields equals the reference extract`, () => {
      const r = extractFields(v.texts, { kinds: v.kinds });
      assert.deepEqual(r.text, v.extracted);
      assert.equal(hex(r.side), v.side_raw);
      assert.deepEqual(restoreFields(r.text, r.side), v.texts);
    });
  }
}

test("auto: ts below 1% removed characters is dropped; hex and id are written with no field", () => {
  const text = "x".repeat(2000) + " 2026-12-16T05:29:57Z end";
  const r = extractFields(text, { kinds: ["auto"] });
  assert.equal(r.text, text);
  assert.deepEqual(r.kinds.map((k) => k.kind), ["hex", "id"]);
  assert.deepEqual(r.kinds.map((k) => k.ph), ["\x1c", "\x1f"]);
  assert.equal(hex(r.side), "0201" + "011c" + "02" + "0000" + "02" + "011f" + "02" + "0000".slice(0, 4)); // n=2, hex then id, payloads 00 + 00
  const dense = "2026-12-16T05:29:57Z\n".repeat(5);
  assert.deepEqual(extractFields(dense, { kinds: ["auto"] }).kinds.map((k) => k.kind), ["ts", "hex", "id"]);
});

test("placeholders move on when the text holds them; a kind with none left is skipped", () => {
  const r = extractFields("\x1c 0123456789abcdef \x14", { kinds: ["hex"] });
  assert.equal(r.kinds[0].ph, "\x13");
  const none = extractFields("\x1c\x14\x13\x12 0123456789abcdef", { kinds: ["hex"] });
  assert.equal(none.kinds.length, 0);
  assert.equal(hex(none.side), "00");
});

test("Unicode digits: Python \\d is Nd, and a refused timestamp still hides what lies inside it", () => {
  const arabic = "٢٠٢٦-12-16T05:29:57Z"; // matches TS_RE, refused by the round trip
  const r = extractFields(arabic + " 2026-12-16T05:29:57Z", { kinds: ["ts"] });
  assert.equal(r.text, arabic + " \x1d");
  assert.deepEqual(restoreFields([r.text], r.side), [arabic + " 2026-12-16T05:29:57Z"]);
  // an Nd digit before the year blocks the match
  const t = "١" + "2026-12-16T05:29:57Z";
  assert.equal(extractFields(t, { kinds: ["ts"] }).text, t);
  // a digit after the zone backtracks: the Z is not part of the match, the seconds are not followed by a digit
  assert.equal(extractFields("2026-12-16T05:29:57Z5", { kinds: ["ts"] }).text, "\x1dZ5");
});

test("round trip on mixed text with astral characters, all three kinds", () => {
  const body = "\u{1F600} 2026-12-16 05:29:57.250 id toolu_01AbCdEfGhIjKlMnOpQrStUvWx 123e4567-e89b-12d3-a456-426614174000 " +
    "0123456789012345 ABCDEF0123456789 toolu_01AbCdEfGhIjKlMnOpQrStUvWx";
  const r = extractFields(body, { kinds: ["ts", "hex", "id", "dec10"] });
  assert.deepEqual(r.kinds.map((k) => k.kind), ["ts", "hex", "id"]);
  assert.equal(restoreFields([r.text], r.side)[0], body);
});

test("a requested xform kind needs its hook; hooks run after the field kinds and b64 last", () => {
  assert.throws(() => extractFields("x", { kinds: ["auto", "lnum2"] }), /hooks\.lnum2/);
  const seen = [];
  const hook = (name) => (texts) => { seen.push(name); return name === "ncol" ? null : { texts: texts.map((t) => t + "!"), pay: Uint8Array.of(7, 7) }; };
  const r = extractFields("a", { kinds: ["b64", "auto", "lnum2", "ncol"], hooks: { lnum2: hook("lnum2"), ncol: hook("ncol"), b64: hook("b64") } });
  assert.deepEqual(seen, ["lnum2", "ncol", "b64"]);
  assert.equal(r.text, "a!!");
  assert.deepEqual(r.kinds.map((k) => k.kind), ["hex", "id", "lnum2", "b64"]);
  assert.deepEqual(parseSide(r.side).map((p) => p.kind), ["hex", "id", "lnum2", "b64"]);
  assert.equal(r.side[r.side.length - 5], CODE0 + 8);
});
