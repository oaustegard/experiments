// F4 with the real encoder: liblzma 5.4.5 in WebAssembly decides the probe and writes the xz payloads, with no replay and no
// stub. Runs only inside scripts/jail.sh (as `nobody`; the wasm is built from third-party source), with web/, test/codec
// (this file, golden.js, vectors/b64.json) and test/golden-arch/G2, G7 copied under /tmp/jail/xz:
//   sh scripts/jail.sh -C /tmp/jail/xz -- node --test /tmp/jail/xz/test/codec/b64.jail.test.mjs
// Elsewhere it skips itself. The same cases against stubs are in b64.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const skip = os.userInfo().username === "nobody" ? false : "runs only inside scripts/jail.sh (the wasm is built from third-party source)";
const M = skip ? {} : {
  ...(await import("../../web/codec/b64.js")),
  ...(await import("../../web/codec/lzmaenc.js")),
  ...(await import("../../web/codec/fieldsenc.js")),
  ...(await import("../../web/codec/fields.js")),
  ...(await import("../../web/codec/xformsenc.js")),
  ...(await import("../../web/codec/xforms.js")),
  ...(await import("./golden.js")),
};
const lz = skip ? null : await M.loadLzma(fs.readFileSync(path.join(root, "web/codec/lzma.wasm")));
const hex = (u) => Buffer.from(u).toString("hex");
const expand = (t) => (typeof t === "string" ? t : t.map((p) => (typeof p === "string" ? p : p[1].repeat(p[2]))).join(""));
const V = skip ? { cases: [] } : JSON.parse(fs.readFileSync(path.join(here, "vectors/b64.json"), "utf8"));

for (const c of V.cases) {
  const texts = c.texts.map(expand);
  const want = c.out === null ? texts : c.out.map(expand);
  test(`${c.name}: probe decision, texts, raw and xz payloads equal the reference's`, { skip }, () => {
    const r = M.b64Extract(texts, lz);
    assert.equal(r.reason, c.reason);
    assert.equal(r.probe && r.probe.out, c.probe && c.probe.out, "the preset-6 probe's compressed size");
    assert.ok(r.texts.every((t, i) => t === want[i]), "texts");
    const h = M.b64Hook(texts, lz, { xz: true });
    if (!c.taken) { assert.equal(r.raw, null); assert.equal(h, null); return; }
    assert.equal(hex(r.raw), c.raw);
    assert.equal(hex(h.pay), c.xz, "xz payload");
    const f = M.extractFields(texts, { kinds: ["b64"], hooks: { b64: (t) => M.b64Hook(t, lz, { xz: true }) } });
    assert.equal(hex(f.side), c.side, "side blob of fields.extract");
  });
}

for (const g of ["G2", "G7"]) {
  test(`${g}: our lnum2 and b64 hooks, real encoder, no replay: the archive's side blob`, { skip }, () => {
    const dir = path.join(root, "test/golden-arch", g) + "/";
    const meta = JSON.parse(fs.readFileSync(dir + "meta.json", "utf8"));
    const gb = fs.readFileSync(dir + "archive.gb");
    const side = M.headerOf(meta, gb).fside;
    const names = M.parseSide(side).map((p) => p.kind);
    assert.ok(names.includes("b64"));
    const kinds = M.REFERENCE_KINDS.filter((k) => !M.XFORM_KINDS.includes(k) || names.includes(k));
    const r = M.extractFields(meta.stages.fields_restored[0], { kinds, hooks: { lnum2: M.lnum2Hook, b64: (t) => M.b64Hook(t, lz) } });
    assert.deepEqual(r.text, meta.stages.detok[0], "detok");
    assert.equal(hex(r.side), hex(side), "side blob byte for byte");
    // the probe's own verdict on the golden's runs: incompressible, as the reference found
    const b = M.parseSide(side).find((p) => p.kind === "b64");
    const before = M.restoreXform("b64", meta.stages.detok[0], b.raw);
    assert.equal(M.b64Extract(before, lz).reason, "taken");
  });
}
