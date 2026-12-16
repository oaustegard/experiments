// Field restorers (kinds ts, hex with dec10, id) and the dispatcher. Oracle: vectors made by the reference `extract`
// (ref/gen_fields.py, run in the jail; test/codec/vectors/fields_*.json), each checked there against the reference
// `restore`, plus the golden archives that carry a typed-field blob (test/golden-arch/*/meta.json; either GB layout).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  CODE0, KINDS, XFORM_KINDS, kindName, civilFromDays, formatTs, parseSide, restoreFields, unxz,
} from "../../web/codec/fields.js";
import { headerOf } from "./golden.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const vectors = (name) => JSON.parse(fs.readFileSync(here(`./vectors/fields_${name}.json`), "utf8"));
const unhex = (h) => Uint8Array.from(Buffer.from(h, "hex"));
const HAVE_XFORMS = fs.existsSync(here("../../web/codec/xforms.js"));

test("kind table: field kinds by index, xform kinds from CODE0", () => {
  assert.equal(CODE0, 16);
  assert.deepEqual(KINDS, ["ts", "hex", "id"]);
  assert.deepEqual(XFORM_KINDS, ["lnum", "dline", "lnum2", "jkeys", "wdict", "wline", "ncol", "wcol", "b64"]);
  // DESIGN-2.md 2.1: the kind bytes the default coder writes
  assert.equal(CODE0 + XFORM_KINDS.indexOf("lnum2"), 18);
  assert.equal(CODE0 + XFORM_KINDS.indexOf("ncol"), 22);
  assert.equal(CODE0 + XFORM_KINDS.indexOf("b64"), 24);
  assert.deepEqual([0, 1, 2, 3, 15, 16, 18, 24, 25].map(kindName), ["ts", "hex", "id", null, null, "lnum", "lnum2", "b64", null]);
});

test("days-to-civil equals Date for every day from 0001-01-01 to 9999-12-31", () => {
  const DAYS_TO_1970 = 719162;
  let n = 0;
  for (let d = 0; d <= 3652058; d++) {
    const t = new Date((d - DAYS_TO_1970) * 86400000);
    const got = civilFromDays(d);
    if (got[0] !== t.getUTCFullYear() || got[1] !== t.getUTCMonth() + 1 || got[2] !== t.getUTCDate()) {
      assert.fail(`day ${d}: got ${got}, Date says ${t.toISOString()}`);
    }
    n++;
  }
  assert.equal(n, 3652059);
  assert.deepEqual(civilFromDays(0), [1, 1, 1]);
  assert.deepEqual(civilFromDays(3652058), [9999, 12, 31]);
});

test("formatTs equals the reference _ts_format (fields_ts_format.json)", () => {
  const rows = vectors("ts_format");
  assert.ok(rows.length >= 190);
  for (const [shape, v, want] of rows) assert.equal(formatTs(shape, BigInt(v)), want, `${shape} ${v}`);
  assert.throws(() => formatTs("T0Z", -1n), /outside years/);
  assert.throws(() => formatTs("T0Z", 315537897600n), /outside years/);
  assert.throws(() => formatTs("T", 0n), /bad shape/);
  assert.throws(() => formatTs("TxZ", 0n), /bad shape/);
});

// ---- round trips against the reference extract ------------------------------------------------------------------------
for (const file of ["ts", "hex", "id", "mixed"]) {
  for (const v of vectors(file)) {
    test(`${file}: ${v.name} round trip, xz payloads and raw payloads (kinds ${v.kinds.join(",")})`, () => {
      const xz = unhex(v.side_xz), raw = unhex(v.side_raw);
      // the side blob as the reference writes it: version-2 form holds xz streams, compact form 0x00 + raw
      const px = parseSide(xz), pr = parseSide(raw);
      assert.equal(px.length, v.pieces.length);
      assert.deepEqual(pr.map((p) => [p.kind, p.ph]), v.pieces.map(([kb, ph]) => [KINDS[kb], ph]));
      assert.deepEqual(px.map((p) => [p.kind, p.ph]), pr.map((p) => [p.kind, p.ph]));
      for (let i = 0; i < px.length; i++) assert.deepEqual(Buffer.from(px[i].raw), Buffer.from(pr[i].raw), `piece ${i}: xz payload decodes to the raw payload`);
      assert.deepEqual(restoreFields(v.extracted, raw), v.texts);
      assert.deepEqual(restoreFields(v.extracted, xz), v.texts);
      // a Buffer, a plain Uint8Array and a subarray at an offset all read the same
      const padded = new Uint8Array(raw.length + 7);
      padded.set(raw, 7);
      assert.deepEqual(restoreFields(v.extracted, padded.subarray(7)), v.texts);
      // the input array is left alone
      const before = v.extracted.slice();
      restoreFields(v.extracted, raw);
      assert.deepEqual(v.extracted, before);
    });
  }
}

test("vectors cover what they claim: placeholder counts, shapes past 255, dec10, upper case, UUIDs, prefixes", () => {
  const byName = (f, n) => vectors(f).find((v) => v.name === n);
  const count = (v, ph) => v.extracted.reduce((a, t) => a + t.split(ph).length - 1, 0);
  const v300 = byName("ts", "ts_300_shapes");
  assert.equal(count(v300, v300.pieces[0][1]), 300);
  // the shape table of the 300-shape vector holds 300 entries, so ids pass 255 (the escape byte)
  const raw300 = parseSide(unhex(v300.side_raw))[0].raw;
  assert.deepEqual([raw300[0], raw300[1]], [0xac, 0x02], "varint 300");
  const dec = byName("hex", "hex_dec10"), nodec = byName("hex", "hex_nodec10");
  assert.equal(count(dec, "\x1c"), 17);
  assert.notDeepEqual(dec.side_raw, nodec.side_raw, "dec10 changes the literal stream");
  assert.deepEqual(dec.extracted, nodec.extracted, "and nothing else");
  for (const s of ["-", "A", "0000000000000000"]) assert.ok(dec.texts.join("\n").includes(s));
  assert.equal(byName("mixed", "mixed_ph_exhausted").pieces.length, 1, "ts and id skipped when every placeholder candidate is taken");
  assert.equal(byName("mixed", "mixed_order").pieces.map((p) => p[0]).join(), "2,1,0");
});

// ---- the dispatcher ---------------------------------------------------------------------------------------------------
const uvBytes = (n) => { const o = []; while (n >= 128) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const piece = (kb, ph, pay) => [kb, ...uvBytes(ph.length), ...Buffer.from(ph), ...uvBytes(pay.length), ...pay];

test("xform kinds: raw payload as stored (no xz step), reverse order, kind name, texts from the restorers before it", () => {
  const v = vectors("mixed").find((x) => x.name === "mixed_log");
  const raw = unhex(v.side_raw);
  assert.equal(raw[0], 3);
  const body = raw.subarray(1);
  const payload = Uint8Array.from([0, 1, 2, 3, 0xfd, 255]); // not an xz stream: must reach the restorer untouched
  const calls = [];
  const spy = (kind, texts, r) => { calls.push({ kind, texts: texts.slice(), raw: Uint8Array.from(r) }); return texts.map((t) => t); };

  // xform piece extracted last: undone first, on the texts as they were extracted
  let side = Uint8Array.from([4, ...body, ...piece(18, "", payload)]);
  assert.deepEqual(restoreFields(v.extracted, side, { restoreXform: spy }), v.texts);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, "lnum2");
  assert.deepEqual(calls[0].texts, v.extracted);
  assert.deepEqual([...calls[0].raw], [...payload]);

  // extracted first: undone last, on the fully restored texts
  calls.length = 0;
  side = Uint8Array.from([4, ...piece(24, "", payload), ...body]);
  assert.deepEqual(restoreFields(v.extracted, side, { restoreXform: spy }), v.texts);
  assert.equal(calls[0].kind, "b64");
  assert.deepEqual(calls[0].texts, v.texts);

  // its result is what the next restorer gets: three xforms, each leaves its mark
  const order = [];
  const mark = (kind, texts) => { order.push(kind); return texts.map((t) => t + `<${kind}>`); };
  side = Uint8Array.from([3, ...piece(22, "", [9]), ...piece(18, "", [8]), ...piece(24, "", [7])]);
  assert.deepEqual(restoreFields(["a", "b"], side, { restoreXform: mark }), ["a<b64><lnum2><ncol>", "b<b64><lnum2><ncol>"]);
  assert.deepEqual(order, ["b64", "lnum2", "ncol"]);
});

test("an xform kind without ./xforms.js is a clear error, not a wrong answer", { skip: HAVE_XFORMS && "web/codec/xforms.js exists" }, () => {
  const side = Uint8Array.from([1, ...piece(22, "", [0, 1])]);
  assert.throws(() => restoreFields(["x"], side), /kind "ncol" is restored by \.\/xforms\.js, which did not load/);
  // field kinds do not need it
  assert.deepEqual(restoreFields(["x"], Uint8Array.from([0])), ["x"]);
});

test("refusals: truncated blobs, unknown kind bytes, bad payloads", () => {
  const v = vectors("mixed").find((x) => x.name === "mixed_log");
  const raw = unhex(v.side_raw), xz = unhex(v.side_xz);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([])), /truncated/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1])), /truncated/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1, 0, 1])), /truncated/);
  for (const cut of [1, 2, 5, 40, raw.length - 1]) assert.throws(() => restoreFields(v.extracted, raw.subarray(0, cut)), /fields:/, `cut at ${cut}`);
  for (const kb of [3, 15, 25, 200]) assert.throws(() => restoreFields(["x"], Uint8Array.from([1, ...piece(kb, "x", [0])])), /unknown kind byte/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1, ...piece(0, "", [0])])), /empty placeholder/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1, ...piece(0, "x", [1, 2, 3])])), /xz: bad magic/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1, ...piece(0, "x", [])])), /xz: bad magic/);
  assert.throws(() => restoreFields(["x"], Uint8Array.from([1, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])), /varint/);
  // a corrupt xz payload fails inside the xz decoder, not silently
  const bad = Uint8Array.from(xz);
  bad[bad.length - 1] ^= 0xff; bad[bad.length >> 1] ^= 0x55;
  let threw = false, same = false;
  try { same = JSON.stringify(restoreFields(v.extracted, bad)) === JSON.stringify(v.texts); } catch { threw = true; }
  assert.ok(threw || !same, "a flipped byte never restores the original silently");
  // placeholders the payload cannot serve: more fields than values
  const side = Uint8Array.from([1, ...piece(0, "\x1d", [0, 0, 0, 0, 0])]);
  assert.throws(() => restoreFields(["a\x1db"], side), /fields:/);
  // unxz: leading zero byte is raw, anything else is xz
  assert.deepEqual([...unxz(Uint8Array.from([0, 1, 2]))], [1, 2]);
  assert.deepEqual([...unxz(Uint8Array.from([0]))], []);
});

// ---- the golden archives ----------------------------------------------------------------------------------------------
// The blob is the dump's (compact layout: payloads behind a 0x00 byte) or the parser's (version 2: the xz streams the reference
// wrote, so `unxz` unwraps them here).
const goldenDir = here("../golden-arch/");
const goldens = fs.existsSync(goldenDir) ? fs.readdirSync(goldenDir).filter((d) => fs.existsSync(`${goldenDir}${d}/meta.json`)).sort() : [];
for (const g of goldens) {
  const meta = JSON.parse(fs.readFileSync(`${goldenDir}${g}/meta.json`, "utf8"));
  const side = meta.stages?.fields_restored && headerOf(meta, fs.readFileSync(`${goldenDir}${g}/archive.gb`)).fside;
  if (!side) continue;                                // no typed fields in this archive (flag 128 clear)
  test(`${g}: restoreFields(detok, fside) equals the dump's fields_restored`, (t) => {
    let p = 1; // list the kind bytes: n < 128 and every length here is a Number varint
    const rv = () => { let x = 0, m = 1, c; do { c = side[p++]; x += (c & 127) * m; m *= 128; } while (c >= 128); return x; };
    const kinds = [];
    for (let i = 0; i < side[0]; i++) { kinds.push(side[p++]); const lph = rv(); p += lph; const lpay = rv(); p += lpay; }
    const needsXforms = kinds.some((k) => k >= CODE0);
    if (needsXforms && !HAVE_XFORMS) { t.skip(`kinds ${kinds} need web/codec/xforms.js, which is missing`); return; }
    const got = restoreFields(meta.stages.detok[0], side);
    assert.equal(got.length, meta.stages.fields_restored[0].length);
    for (let i = 0; i < got.length; i++) assert.ok(got[i] === meta.stages.fields_restored[0][i], `text ${i} differs`);
  });
}
