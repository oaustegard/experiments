// U10: web/codec/decode.js on the oracle engine (test/codec/oracle.js). For every golden archive the container parser can
// read, the decoder must give each segment's events for any slot grouping G, drafts D and slots per group (the bytes
// depend on none of them, decode.py:46), slot recycling included; and it must stop on a damaged payload.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseNpy } from "../../web/codec/npy.js";
import { parseGB } from "../../web/codec/container.js";
import { TABLES } from "../../web/codec/nmix.js";
import { packVocab } from "../../web/codec/vocab.js";
import { decodeSegments, DecodeError, MARKER } from "../../web/codec/decode.js";
import { RangeEncoder } from "../../web/codec/range.js";
import { OracleEngine, OracleError, goldenSegments } from "./oracle.js";

const GOLD = new URL("../golden-arch/", import.meta.url);
const NPY = ["zip_ev", "zip_off", "zip_plo", "zip_phi", "zip_mlo", "zip_mhi", "zip_d", "zip_L", "dec_ev", "dec_off", "dec_present"];

function load(name) {
  const dir = new URL(`${name}/`, GOLD), g = {};
  for (const k of NPY) {
    const f = new URL(`${k}.npy`, dir);
    if (fs.existsSync(f)) g[k] = Array.from(parseNpy(new Uint8Array(fs.readFileSync(f))).data, Number);
  }
  g.meta = JSON.parse(fs.readFileSync(new URL("meta.json", dir), "utf8"));
  g.gb = new Uint8Array(fs.readFileSync(new URL("archive.gb", dir)));
  return g;
}

function setup(name) {
  const g = load(name);
  const arch = parseGB(g.gb);
  const coded = arch.compact.inputs.filter((x) => x.segments);
  assert.equal(coded.length, 1, "one model-coded input");
  const { segs, osegs } = goldenSegments(g, coded[0].segments);
  const vocab = packVocab(Uint8Array.from(g.dec_present));
  const nm = arch.nmixTable != null ? { table: TABLES[arch.nmixTable], segment: arch.segment } : null;
  return { g, arch, segs, osegs, vocab, nm };
}

const goldens = fs.readdirSync(GOLD).filter((d) => /^G\d+$/.test(d) && fs.existsSync(new URL(`${d}/zip_ev.npy`, GOLD))).sort();
const CONFIGS = [
  { G: 1, D: 0, slots: 64 }, { G: 1, D: 1, slots: 64 }, { G: 1, D: 3, slots: 64 },
  { G: 2, D: 3, slots: 64 }, { G: 4, D: 3, slots: 64 },
  { G: 1, D: 3, slots: 1 }, { G: 2, D: 1, slots: 1 },        // one slot per group: segments recycle slots
];

for (const name of goldens) {
  let s;
  try { s = setup(name); } catch (e) {
    test(`${name}: decode`, { skip: `container: ${e.message}` }, () => {});
    continue;
  }
  const { g, segs, osegs, vocab, nm } = s;
  const nev = segs.reduce((a, x) => a + x.n, 0), nmk = segs.reduce((a, x) => a + x.mk.length, 0);

  test(`${name}: the golden segments agree with the decode-side dump (${segs.length} segments, ${nev} events, ${nmk} markers${nm ? ", mixture" : ""})`, () => {
    assert.equal(nev, g.dec_off.at(-1));                    // dec_off: per input; one input here
    assert.deepEqual(osegs.flatMap((x) => x.events), g.dec_ev);
  });

  for (const cfg of CONFIGS) {
    test(`${name}: events of every segment at G = ${cfg.G}, D = ${cfg.D}, ${cfg.slots} slot(s) per group`, async () => {
      const e = new OracleEngine({ segs: osegs, vocab });
      const st = {};
      const done = [];
      const seen = [];
      const out = await decodeSegments(e, segs, { vocab, nm, ...cfg, stats: st, onDone: (i) => done.push(i), onStep: (x) => seen.push(x.events) });
      out.forEach((t, k) => assert.deepEqual(Array.from(t), osegs[k].events, `segment ${k}`));
      assert.equal(e.live, 0, "the cache and head states are freed");
      assert.ok(seen.every((v, j) => j === 0 || v >= seen[j - 1]), "onStep's event count only grows");
      assert.equal(seen.at(-1), nev, "the last onStep has every event");
      assert.deepEqual(done.slice().sort((a, b) => a - b), segs.map((_, k) => k), "onDone once per segment");
      assert.equal(st.events, nev);
      if (cfg.D === 0 && nmk === 0) assert.equal(st.accepted, 0);
      if (cfg.D > 0) assert.ok(st.steps < nev, `drafts save steps: ${st.steps} steps for ${nev} events (${st.accepted} accepted)`);
      assert.equal(st.groups, Math.min(cfg.G, segs.length, cfg.G * cfg.slots));
    });
  }

  test(`${name}: a flipped payload bit stops the decoder`, async () => {
    const k = segs.findIndex((x) => x.n > 64);
    const bad = segs.map((x, i) => {
      if (i !== k) return x;
      const data = x.data.slice();
      data[data.length >> 1] ^= 0x10;
      return { ...x, data };
    });
    const e = new OracleEngine({ segs: osegs, vocab });
    await assert.rejects(decodeSegments(e, bad, { vocab, nm, G: 2, D: 3 }), (err) => err instanceof OracleError || err instanceof DecodeError);
    assert.equal(e.live, 0, "a failed decode frees the cache and head states too");
  });

  if (segs.length >= 2) test(`${name}: a group that fails stops the other group`, async () => {
    const clean = new OracleEngine({ segs: osegs, vocab });
    await decodeSegments(clean, segs, { vocab, nm, G: 2, slots: 1, D: 3 });
    const k = segs.reduce((b, x, i) => (x.n > segs[b].n ? i : b), 0);     // the longest goes first, to group 0
    const bad = segs.map((x, i) => (i === k ? { ...x, data: Uint8Array.from(x.data, (v, j) => (j === 1 ? v ^ 0x80 : v)) } : x));
    const e = new OracleEngine({ segs: osegs, vocab });
    await assert.rejects(decodeSegments(e, bad, { vocab, nm, G: 2, slots: 1, D: 3 }));
    assert.ok(e.calls.step < clean.calls.step / 2, `${e.calls.step} steps after the failure, ${clean.calls.step} in a clean run`);
    assert.equal(e.live, 0);
  });
}

test("a stream refuses a draft outside the vocabulary and a key that is not the event", async () => {
  // engine stub: every mode-1 query refuses (empty interval); decoding still advances one event per step by the search
  const { segs, osegs, vocab, nm } = setup(goldens[0]);
  const e = new OracleEngine({ segs: osegs, vocab });
  const q0 = e.query.bind(e);
  e.query = (h, q) => q0(h, q).then((rs) => rs.map((r, i) => {
    if (q[i].mode !== 1) return r;
    const z = r.slice();
    for (let j = 0; j < z.length; j += 3) z[j + 2] = z[j + 1];
    return z;
  }));
  const st = {};
  const out = await decodeSegments(e, segs, { vocab, nm, D: 3, stats: st });
  out.forEach((t, k) => assert.deepEqual(Array.from(t), osegs[k].events));
  assert.equal(st.accepted, 0);
});

// Synthetic archives: periodic events (so drafts hit) with markers every few events, coded with RangeEncoder over made-up
// intervals; segments of different lengths, more segments than slots. Covers drafts next to and across markers, which
// the goldens (one marker in G2) do not reach.
function synthetic(lens, { period = 7, mkEvery = 11, seed = 1 } = {}) {
  let x = seed;
  const rnd = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const segs = [], osegs = [];
  for (const n of lens) {
    const ev = [], plo = [], phi = [], mk = [];
    const enc = new RangeEncoder();
    for (let i = 0; i < n; i++) {
      if (i > 0 && i % mkEvery === 0) { mk.push(i); ev.push(MARKER); plo.push(0); phi.push(0); }
      const v = rnd() < 0.85 ? i % period : 40 + Math.floor(rnd() * 20);
      const lo = v * 2 ** 24 + Math.floor(rnd() * 2 ** 22), hi = lo + 2 ** 20 + Math.floor(rnd() * 2 ** 22);
      enc.narrow(lo, hi);
      ev.push(v); plo.push(lo); phi.push(hi);
    }
    const [data, padding] = enc.finish();
    segs.push({ n, data, padding, mk });
    osegs.push({ ev, plo, phi, events: ev.filter((t) => t !== MARKER) });
  }
  return { segs, osegs };
}

test("synthetic: drafts next to markers, recycling; every grouping gives the events", async () => {
  const { segs, osegs } = synthetic([300, 37, 1, 0, 120, 120, 64, 5, 250]);
  const vocab = packVocab(null);
  for (const cfg of [...CONFIGS, { G: 3, D: 3, slots: 2 }]) {
    const st = {};
    const out = await decodeSegments(new OracleEngine({ segs: osegs, vocab }), segs, { vocab, ...cfg, stats: st });
    out.forEach((t, k) => assert.deepEqual(Array.from(t), osegs[k].events, `segment ${k} at ${JSON.stringify(cfg)}`));
    if (cfg.D === 3) assert.ok(st.accepted > st.events / 5, `drafts accepted: ${st.accepted} of ${st.events}`);
  }
});
