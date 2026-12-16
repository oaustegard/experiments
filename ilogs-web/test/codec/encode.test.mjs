// Z2: web/codec/encode.js on the teacher-forced oracle (test/codec/oracle.js). For every golden with zip_plo / zip_phi,
// dec_tokens -> dedupParse -> zipPairs -> zipRows -> encodePlain gives zip_plo / zip_phi on every non-marker row for every
// slot and Z setting; the oracle's order checks never fire and nothing stays allocated.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGB } from "../../web/codec/container.js";
import { keepFrom, offsets, markers } from "../../web/codec/tokens.js";
import { parseNpy } from "../../web/codec/npy.js";
import { dedupParse } from "../../web/codec/parse.js";
import { zipPairs } from "../../web/codec/pairs.js";
import { zipRows } from "../../web/codec/zipside.js";
import { encodePlain, MARKER } from "../../web/codec/encode.js";
import { OracleEngine, OracleError } from "./oracle.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const gdir = path.join(root, "test", "golden-arch");
const pairsPath = path.join(root, "model", "pairs", "p4096_a1bg", "pairs.npy");
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const npy = (f) => Array.from(parseNpy(u8(fs.readFileSync(f))).data, Number);

function build(g) {
  const d = path.join(gdir, g), P = parseGB(u8(fs.readFileSync(path.join(d, "archive.gb")))), C = P.compact ?? P.v2;
  const segment = P.segment ?? 16384, pairs = Int32Array.from(npy(pairsPath));
  const tok = Int32Array.from(npy(path.join(d, "dec_tokens.npy")));
  const copies = dedupParse(tok, { segment, mFar: C.m_far, mNear: C.m_near });
  const offs = offsets(C.counts), keep = keepFrom(copies, offs[offs.length - 1]);
  const resid = [];
  for (let k = 0; k + 1 < offs.length; k++) {
    const r = [];
    for (let t = offs[k]; t < offs[k + 1]; t++) if (keep[t]) r.push(tok[t]);
    resid.push(Int32Array.from(r));
  }
  const Z = zipPairs(resid, pairs, markers(keep, offs));
  const R = zipRows(Z.events, Z.mk, segment);
  const plo = npy(path.join(d, "zip_plo.npy")), phi = npy(path.join(d, "zip_phi.npy"));
  const osegs = R.segs.map((_, k) => {
    const a = R.off[k], b = R.off[k + 1];
    return { ev: R.ev.subarray(a, b), plo: plo.slice(a, b), phi: phi.slice(a, b) };
  });
  return { R, osegs, plo, phi };
}
const first = (a, b) => a.findIndex((x, i) => x !== b[i]);

if (!fs.existsSync(pairsPath)) test("encode: pairs.npy absent, skipped", { skip: "pairs.npy not present" }, () => {});
else for (const g of fs.readdirSync(gdir).sort()) {
  const d = path.join(gdir, g);
  if (!["dec_tokens", "zip_plo", "zip_phi"].every((f) => fs.existsSync(path.join(d, `${f}.npy`)))) continue;
  const { R, osegs, plo, phi } = build(g);
  for (const slots of [1, 3, 8]) for (const Z of [1, 5, 128]) {
    test(`${g}: bounds equal zip_plo / zip_phi at slots ${slots}, Z ${Z}`, async () => {
      const e = new OracleEngine({ segs: osegs, teacher: true });
      let steps = 0;
      const out = await encodePlain(e, R, { slots, Z, onStep: () => steps++ });
      assert.equal(e.live, 0);
      e.assertAllFed();
      assert.equal(out.steps, steps);
      assert.ok(steps > 0 || R.off.at(-1) === 0);
      let checked = 0;
      R.segs.forEach((_, k) => {
        const a = R.off[k], n = R.off[k + 1] - a;
        const gl = [], gh = [], wl = [], wh = [];
        for (let p = 0; p < n; p++) {
          if (R.ev[a + p] === MARKER) { assert.equal(out.lo[k][p] + out.hi[k][p], 0); continue; }
          gl.push(out.lo[k][p]); gh.push(out.hi[k][p]); wl.push(plo[a + p]); wh.push(phi[a + p]);
        }
        checked += gl.length;
        assert.equal(first(gl, wl), -1, `segment ${k} lo`);
        assert.equal(first(gh, wh), -1, `segment ${k} hi`);
      });
      assert.ok(checked > 0);
    });
  }

  test(`${g}: a failing step stops the run and frees everything`, async () => {
    const e = new OracleEngine({ segs: osegs, teacher: true });
    e.failAt = 2;
    await assert.rejects(encodePlain(e, R, { slots: 3, Z: 5 }), OracleError);
    assert.equal(e.live, 0);
    assert.equal(e.calls.step, 2, "no step is submitted after the failure beyond those in flight");
  });
}

// the oracle's own order checks (a scheduler bug must show up here and not hide)
test("teacher oracle: out of order, twice, wrong token and wrong slot all throw", () => {
  const ev = Int32Array.from([5, 6, 7, 8]);
  const mk = () => {
    const e = new OracleEngine({ segs: [{ ev, plo: [0, 1, 2, 3], phi: [1, 2, 3, 4] }], teacher: true });
    const c = e.newRCache(2, 8, 4), h = e.newHeadState(4);
    e.assign(c, 0, 0);
    return { e, c, h };
  };
  const go = ({ e, c, h }, tok, slot, pos) => e.step(c, { tok, slot, pos }, { h, keep: [], q: null });
  const I = (...a) => Int32Array.from(a);
  assert.throws(() => go(mk(), I(5), I(0), I(1)), /fed before/);
  assert.throws(() => go(mk(), I(151643, 151643), I(0, 0), I(0, 0)), /fed twice/);
  assert.throws(() => go(mk(), I(9), I(0), I(0)), /true input/);
  assert.throws(() => go(mk(), I(151643), I(1), I(0)), /holds no segment/);
  assert.throws(() => go(mk(), I(151643), I(5), I(0)), /does not exist/);
  const m = mk();
  go(m, I(151643, 5), I(0, 0), I(0, 1));
  assert.throws(() => m.e.assign(m.c, 0, 1), /before segment 0 was fed/);
  assert.throws(() => m.e.assertAllFed(), /2 of 4 rows/);
});
