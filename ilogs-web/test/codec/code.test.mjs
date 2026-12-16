// M1: range coding of plain and mixed bounds and the mixture choice, against every golden archive.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseNpy } from "../../web/codec/npy.js";
import { parseGB } from "../../web/codec/container.js";
import { packVocab } from "../../web/codec/vocab.js";
import { codeSegments, codeBounds } from "../../web/codec/code.js";
import { codedSegments } from "./oracle.js";

const GOLD = new URL("../golden-arch/", import.meta.url);
const npy = (dir, k) => Float64Array.from(parseNpy(new Uint8Array(fs.readFileSync(new URL(`${k}.npy`, dir)))).data, Number);
const names = fs.readdirSync(GOLD).filter((d) => /^G\d+$/.test(d) && fs.existsSync(new URL(`${d}/zip_ev.npy`, GOLD))).sort();

for (const name of names) {
  const dir = new URL(`${name}/`, GOLD);
  const meta = JSON.parse(fs.readFileSync(new URL("meta.json", dir), "utf8"));
  const arch = parseGB(new Uint8Array(fs.readFileSync(new URL("archive.gb", dir))));
  const g = Object.fromEntries(["zip_ev", "zip_off", "zip_plo", "zip_phi", "zip_mlo", "zip_mhi", "dec_present"].map((k) => [k, npy(dir, k)]));
  const ref = codedSegments(arch);
  const segment = arch.segment ?? 16384;
  const vocab = packVocab(Uint8Array.from(g.dec_present));
  const sl = (a, k) => a.slice(g.zip_off[k], g.zip_off[k + 1]);
  const segs = ref.map((_, k) => ({ rows: sl(g.zip_ev, k), lo: sl(g.zip_plo, k), hi: sl(g.zip_phi, k) }));
  const same = (got, label) => {
    assert.equal(got.length, ref.length);
    got.forEach((s, k) => {
      assert.deepEqual(Buffer.from(s.payload), Buffer.from(ref[k].payload), `${label} segment ${k} payload`);
      assert.equal(s.bits, 8 * ref[k].payload.length + ref[k].padding, `${label} segment ${k} bits`);
    });
  };

  // a kept mixture in a golden may have been forced (G7: same text as G2, whose probe rejects it); the probe is the oracle
  // only where the archive has no mixture
  test(`${name}: probe choice (nmix_kept ${meta.nmix_kept}) and plain payloads equal the archive`, () => {
    const r = codeSegments(segs, { vocab, segment });
    assert.equal(r.nmixKept, r.bytesMixed + 2 < r.bytesPlain);
    if (arch.nmixTable == null) {
      assert.equal(r.nmixKept, !!meta.nmix_kept);
      same(r.segments, "plain");
    }
    if (name === "G2") assert.ok(!r.nmixKept && r.bytesMixed + 2 >= r.bytesPlain, "G2: probe ran and rejected");
  });

  test(`${name}: mixed bounds equal zip_mlo / zip_mhi`, () => {
    const r = codeSegments(segs, { vocab, segment });
    r.mixedBounds.forEach((b, k) => {
      assert.deepEqual(Array.from(b.lo), Array.from(sl(g.zip_mlo, k)), `segment ${k} lo`);
      assert.deepEqual(Array.from(b.hi), Array.from(sl(g.zip_mhi, k)), `segment ${k} hi`);
    });
  });

  if (arch.nmixTable != null) {
    test(`${name}: forceMix gives the archive's mixed payloads`, () => {
      const r = codeSegments(segs, { vocab, segment, forceMix: true });
      assert.ok(r.nmixKept);
      same(r.segments, "forced");
    });
  }
}

test("codeBounds: empty segment codes to a valid stream", () => {
  const r = codeBounds([], []);
  assert.equal((r.bits - 8 * r.payload.length) >= 0 && (r.bits - 8 * r.payload.length) < 8, true);
});
