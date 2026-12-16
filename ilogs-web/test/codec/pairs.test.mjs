// P1: pairs zip side against the goldens. Run: node --test test/codec/pairs.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGB } from "../../web/codec/container.js";
import { keepFrom, offsets, markers, expandPairs, eventMarkers } from "../../web/codec/tokens.js";
import { parseNpy } from "../../web/codec/npy.js";
import { zipPairs, pairRecordHead } from "../../web/codec/pairs.js";
import { headerOf } from "./golden.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const gdir = path.join(root, "test", "golden-arch");
const pairsPath = path.join(root, "model", "pairs", "p4096_a1bg", "pairs.npy");
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const npy = (f) => parseNpy(u8(fs.readFileSync(f))).data;

if (!fs.existsSync(pairsPath)) {
  test("pairs: model/pairs/p4096_a1bg/pairs.npy absent, skipped", { skip: "pairs.npy not present" }, () => {});
} else {
  const pairs = Int32Array.from(npy(pairsPath), Number);
  for (const g of fs.readdirSync(gdir).sort()) {
    describe(g, () => {
      const d = path.join(gdir, g);
      const meta = JSON.parse(fs.readFileSync(path.join(d, "meta.json"), "utf8"));
      const gb = u8(fs.readFileSync(path.join(d, "archive.gb")));
      const H = headerOf(meta, gb);
      const tok = Int32Array.from(npy(path.join(d, "dec_tokens.npy")), Number);
      const decEv = Int32Array.from(npy(path.join(d, "dec_ev.npy")), Number);
      const offs = offsets(H.counts);
      const keep = keepFrom(H.copies, offs[offs.length - 1]);
      const resid = [];
      for (let k = 0; k + 1 < offs.length; k++) {
        const r = [];
        for (let t = offs[k]; t < offs[k + 1]; t++) if (keep[t]) r.push(tok[t]);
        resid.push(Int32Array.from(r));
      }
      const mkRes = markers(keep, offs);
      const Z = zipPairs(resid, pairs, mkRes);
      test("events equal dec_ev", () => {
        assert.deepEqual(Array.from(Z.events[0]), Array.from(decEv));
        assert.equal(Z.events.length, 1);
      });
      test("mk and mkp equal the archive's", () => {
        assert.deepEqual(Array.from(Z.mkp), Array.from(H.mkp ?? []));
        assert.deepEqual(Z.mk.map((m) => Array.from(m)), meta.mk);
        assert.deepEqual(Z.mk.map((m) => Array.from(m)), eventMarkers(H.copies, H.counts, H.marker, H.mkp).map((m) => Array.from(m)));
      });
      test("expandPairs inverts", () => {
        Z.events.forEach((e, k) => assert.deepEqual(Array.from(expandPairs(e, pairs)), Array.from(resid[k])));
      });
      test("record head sits in the archive", async () => {
        const head = await pairRecordHead(pairs);
        assert.notEqual(Buffer.from(gb).indexOf(Buffer.from(head)), -1);
        const P = parseGB(gb), C = P.compact ?? P.v2;
        assert.equal(Buffer.from(head.subarray(3, 11)).toString("hex"), C.pr.sha8);
      });
    });
  }
}
