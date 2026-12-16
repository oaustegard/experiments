// V1: zip-side assembly against the goldens. Run: node --test test/codec/zipside.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGB, bodyBytes } from "../../web/codec/container.js";
import { keepFrom, offsets, markers, vocabFromRaw, deriveSegments } from "../../web/codec/tokens.js";
import { parseNpy } from "../../web/codec/npy.js";
import { dedupParse } from "../../web/codec/parse.js";
import { zipPairs } from "../../web/codec/pairs.js";
import { packVocab } from "../../web/codec/vocab.js";
import { copyColumns, readCopyColumns, presentFor, vocabRaws, bodyHead, zipRows, START } from "../../web/codec/zipside.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const gdir = path.join(root, "test", "golden-arch");
const pairsPath = path.join(root, "model", "pairs", "p4096_a1bg", "pairs.npy");
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const npy = (f) => parseNpy(u8(fs.readFileSync(f))).data;
const arr = (x) => Array.from(x, Number);
// a failing deepEqual on big arrays builds a huge diff; report the first mismatch instead
const same = (a, b, what) => {
  a = arr(a); b = arr(b);
  assert.equal(a.length, b.length, `${what}: length`);
  const i = a.findIndex((x, k) => x !== b[k]);
  assert.equal(i, -1, `${what}: first difference at ${i}`);
};

if (!fs.existsSync(pairsPath)) {
  test("zipside: pairs.npy absent, skipped", { skip: "pairs.npy not present" }, () => {});
} else {
  const pairs = Int32Array.from(npy(pairsPath), Number);
  for (const g of fs.readdirSync(gdir).sort()) {
    describe(g, () => {
      const d = path.join(gdir, g);
      if (!fs.existsSync(path.join(d, "dec_tokens.npy"))) return;
      const gb = u8(fs.readFileSync(path.join(d, "archive.gb")));
      const P = parseGB(gb), C = P.compact ?? P.v2;
      const segment = P.segment ?? 16384;
      const tok = Int32Array.from(npy(path.join(d, "dec_tokens.npy")), Number);
      const copies = dedupParse(tok, { segment, mFar: C.m_far, mNear: C.m_near });
      const offs = offsets(C.counts);
      const keep = keepFrom(copies, offs[offs.length - 1]);
      const resid = [];
      for (let k = 0; k + 1 < offs.length; k++) {
        const r = [];
        for (let t = offs[k]; t < offs[k + 1]; t++) if (keep[t]) r.push(tok[t]);
        resid.push(Int32Array.from(r));
      }
      const Z = zipPairs(resid, pairs, markers(keep, offs));
      const R = zipRows(Z.events, Z.mk, segment);

      test("copy columns", () => {
        assert.deepEqual(readCopyColumns(copyColumns(copies)), C.copies);
        if (!copies.length) assert.equal(copyColumns(copies).gap.length, 0);
      });
      test("present equals dec_present, vocabulary records equal the archive's", () => {
        const present = presentFor(Z.events, { tier: P.segment !== null });
        const want = npy(path.join(d, "dec_present.npy"));
        same(present, arr(want).slice(0, present.length), "present");
        const raws = vocabRaws(present);
        const fl = C.fl & 48;
        assert.ok(raws.has(fl), "the archive's coding is among ours");
        same(raws.get(fl), C.vraw, "vocabulary record");
        for (const [f, raw] of raws) same(vocabFromRaw(raw, f), present, "vocabFromRaw");
        assert.equal(packVocab(present).P, arr(present).reduce((a, b) => a + b, 0));
      });
      test("rows equal zip_ev and zip_off; segments agree", () => {
        same(R.ev, npy(path.join(d, "zip_ev.npy")), "zip_ev");
        assert.deepEqual(R.off, arr(npy(path.join(d, "zip_off.npy"))));
        assert.deepEqual(R.segs, deriveSegments(R.nev, Z.mk, segment));
        assert.deepEqual(R.cuts.map((c) => c.length - 1).reduce((a, b) => a + b, 0), R.segs.length);
        for (let s = 0; s < R.segs.length; s++) {
          const a = R.off[s], b = R.off[s + 1];
          assert.equal(R.feed[a], START);
          same(R.feed.subarray(a + 1, b), R.ev.subarray(a, b - 1), "feed");
        }
      });
      test("body heads equal the archive's", () => {
        C.inputs.forEach((inp, k) => {
          if (inp.mode !== 0) return;
          const head = bodyHead(R.nev[k], inp.hoist);
          const full = bodyBytes(inp, R.cuts[k].slice(1).map((c, i) => c - R.cuts[k][i]));
          assert.deepEqual(Array.from(full.subarray(0, head.length)), Array.from(head));
        });
      });
    });
  }
}
