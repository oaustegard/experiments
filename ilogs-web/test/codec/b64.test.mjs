// F4: the b64 zip side (web/codec/b64.js) against the reference (ref/gen_b64.py -> vectors/b64.json). lz is a stub here: the
// preset-6 probe returns a buffer of the recorded compressed length, the 9e wrapper the recorded xz stream; each checks that it
// is handed the bytes the reference compressed (length and sha256 of the probe, the raw payload). The real wasm is in
// b64.jail.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseSide, restoreFields, XFORM_KINDS } from "../../web/codec/fields.js";
import { extractFields, REFERENCE_KINDS } from "../../web/codec/fieldsenc.js";
import { restoreXform } from "../../web/codec/xforms.js";
import { lnum2Hook } from "../../web/codec/xformsenc.js";
import { b64Extract, b64Hook, MAX_SAVE } from "../../web/codec/b64.js";
import { headerOf } from "./golden.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const hex = (u) => Buffer.from(u).toString("hex");
const unhex = (h) => Uint8Array.from(Buffer.from(h, "hex"));
const sha = (u) => crypto.createHash("sha256").update(u).digest("hex");
const E9 = (9 | 0x80000000) >>> 0;
const expand = (t) => (typeof t === "string" ? t : t.map((p) => (typeof p === "string" ? p : p[1].repeat(p[2]))).join(""));

const V = JSON.parse(fs.readFileSync(here("./vectors/b64.json"), "utf8"));

// a stub that answers for one case; `calls` records what it was asked
function stubFor(c, calls = []) {
  return {
    xz(data, preset, opts) {
      calls.push(preset);
      assert.equal(opts?.smallDict, true);
      if (preset === 6) {
        assert.ok(c.probe, "the reference ran no probe here");
        assert.equal(data.length, c.probe.n);
        assert.equal(sha(data), c.probe.sha256);
        return new Uint8Array(c.probe.out);
      }
      assert.equal(preset, E9);
      assert.equal(hex(data), c.raw, "the wrapper compresses the raw payload");
      return unhex(c.xz);
    },
  };
}

test("vectors: at least 30, both probe decisions and every reason", () => {
  assert.ok(V.cases.length >= 30);
  const reasons = new Set(V.cases.map((c) => c.reason));
  for (const r of ["taken", "compressible", "small", "not_sampled", "no_ph"]) assert.ok(reasons.has(r), r);
});

for (const c of V.cases) {
  const texts = c.texts.map(expand);
  const want = c.out === null ? texts : c.out.map(expand);
  test(`${c.name}: texts, raw payload and probe decision equal the reference's (${c.reason})`, () => {
    const calls = [];
    const input = texts.slice();
    const r = b64Extract(input, stubFor(c, calls));
    assert.deepEqual(input, texts, "input not modified");
    assert.equal(r.reason, c.reason);
    assert.equal(r.texts.length, want.length);
    r.texts.forEach((t, i) => assert.ok(t === want[i], `text ${i} differs`));
    if (c.taken) assert.equal(hex(r.raw), c.raw); else assert.equal(r.raw, null);
    assert.equal(r.probe && r.probe.out, c.probe && c.probe.out);
    assert.deepEqual(calls, c.probe ? [6] : [], "the probe runs only when the earlier gates pass");
  });
  if (!c.taken) {
    test(`${c.name}: hook is null`, () => assert.equal(b64Hook(texts, stubFor(c)), null));
    continue;
  }
  test(`${c.name}: hook payloads (compact 0x00 + raw, xz) and the side blob of fields.extract`, () => {
    const h = b64Hook(texts, stubFor(c));
    assert.equal(hex(h.pay), "00" + c.raw);
    assert.deepEqual(h.texts, want);
    assert.deepEqual(restoreXform("b64", h.texts, h.pay), texts, "compact payload inverts");
    const x = b64Hook(texts, stubFor(c), { xz: true });
    assert.equal(hex(x.pay), c.xz);
    assert.deepEqual(restoreXform("b64", x.texts, x.pay), texts, "xz payload inverts");
    const f = extractFields(texts, { kinds: ["b64"], hooks: { b64: (t) => b64Hook(t, stubFor(c), { xz: true }) } });
    assert.equal(hex(f.side), c.side, "side blob byte for byte");
    assert.deepEqual(f.text, want);
    assert.deepEqual(restoreFields(f.text, f.side, { restoreXform }), texts);
  });
}

test("the probe decision follows from the compressed size: taken iff size >= 0.95 * input", () => {
  const c = V.cases.find((x) => x.name === "probe_random_taken");
  const texts = c.texts.map(expand);
  const n = c.probe.n;
  const at = (out) => b64Extract(texts, { xz: () => new Uint8Array(out) }).reason;
  const edge = Math.ceil((1 - MAX_SAVE) * n);
  assert.equal(at(edge), "taken");
  assert.equal(at(edge - 1), "compressible");
  assert.equal(at(n), "taken");
  assert.equal(at(0), "compressible");
});

test("the probe is the first 1 MiB of the decoded bytes", () => {
  let x = 12345;
  const rnd = (k) => { const a = new Uint8Array(k); for (let i = 0; i < k; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; a[i] = x & 255; } return a; };
  const bytes = rnd((1 << 20) + 3000);
  const text = Buffer.from(bytes).toString("base64") + "\n";
  let seen = null;
  const r = b64Extract([text], { xz: (d, p) => { seen = d; return new Uint8Array(d.length); } });
  assert.equal(r.reason, "taken");
  assert.equal(seen.length, 1 << 20);
  assert.equal(hex(seen), hex(bytes.subarray(0, 1 << 20)));
  assert.equal(hex(r.raw.subarray(r.raw.length - bytes.length)), hex(bytes), "the payload holds every byte, not just the probe");
});

test("no texts and an empty text: null", () => {
  assert.equal(b64Hook([], { xz() { throw new Error("no"); } }), null);
  assert.equal(b64Hook([""], { xz() { throw new Error("no"); } }), null);
});

// G2 and G7 hold a b64 payload beside lnum2 and the field kinds. The hook gets the texts the reference gave it (the golden's
// detok restored backwards through the other xforms); the probe stub says "incompressible", so the decision is the stub's and
// the rest (runs, padding, payload, side blob) is ours. The real probe is in b64.jail.test.mjs.
for (const g of ["G2", "G7"]) {
  test(`${g}: extractFields with our lnum2 and b64 hooks gives the archive's side blob`, () => {
    const dir = here(`../golden-arch/${g}/`);
    const meta = JSON.parse(fs.readFileSync(`${dir}meta.json`, "utf8"));
    const gb = fs.readFileSync(`${dir}archive.gb`);
    const side = headerOf(meta, gb).fside;
    const want = parseSide(side);
    const names = want.map((p) => p.kind);
    assert.ok(names.includes("b64") && !names.includes("ncol"));
    const orig = meta.stages.fields_restored[0];
    const detok = meta.stages.detok[0];
    const b = want.find((p) => p.kind === "b64");
    const beforeB64 = restoreXform("b64", detok, b.raw);
    const stub = { xz: (d) => new Uint8Array(d.length) };
    const h = b64Hook(beforeB64, stub);
    assert.deepEqual(h.texts, detok);
    assert.equal(hex(h.pay), hex(b.raw), "b64 payload on its own");
    const kinds = REFERENCE_KINDS.filter((k) => !XFORM_KINDS.includes(k) || names.includes(k));
    const r = extractFields(orig, { kinds, hooks: { lnum2: lnum2Hook, b64: (t) => b64Hook(t, stub) } });
    assert.deepEqual(r.text, detok, "detok");
    assert.equal(hex(r.side), hex(side), "side blob byte for byte");
  });
}
