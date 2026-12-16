// W1: the GB archive writer against every golden. Run: node --test test/codec/writegb.test.mjs
// (1) with an lzma stub that answers each raw block with the archive's own compressed bytes: byte identity and sha256;
// (2) with storedLzma2: parseGB round trip and the decode pipeline on the oracle engine (needs model/ files; skips without);
// (3) wrappers 6 and 7 against the goldens' heads; the full chain for G1 (and every golden with its dec_tokens).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { parseNpy } from "../../web/codec/npy.js";
import { buildDetokTable } from "../../web/codec/detok.js";
import { parseFile, parseModelPayload, parseGB, encodeVarint, readVarint, hex } from "../../web/codec/container.js";
import { lzma2Decode } from "../../web/codec/lzma2.js";
import { unzip } from "../../web/codec/unzip.js";
import { writeGB, storedLzma2, chooseBlock } from "../../web/codec/writegb.js";
import { dedupParse } from "../../web/codec/parse.js";
import { zipPairs, pairRecordHead } from "../../web/codec/pairs.js";
import { keepFrom, offsets, markers } from "../../web/codec/tokens.js";
import { packVocab } from "../../web/codec/vocab.js";
import { presentFor, vocabRaws, zipRows } from "../../web/codec/zipside.js";
import { codeSegments } from "../../web/codec/code.js";
import { OracleEngine, goldenSegments, codedSegments } from "./oracle.js";

const ROOT = new URL("../../", import.meta.url), GOLD = new URL("test/golden-arch/", ROOT);
const tokJ = new URL("model/tokenizer.json", ROOT), tokC = new URL("model/tokenizer_config.json", ROOT);
const pairsF = new URL("model/pairs/p4096_a1bg/pairs.npy", ROOT);
const have = fs.existsSync(tokJ) && fs.existsSync(tokC) && fs.existsSync(pairsF);
const NPY = ["zip_ev", "zip_off", "zip_plo", "zip_phi", "zip_mlo", "zip_mhi", "zip_d", "zip_L"];
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const npy = (f) => parseNpy(u8(fs.readFileSync(f))).data;
const detok = have ? buildDetokTable(JSON.parse(fs.readFileSync(tokJ, "utf8")), JSON.parse(fs.readFileSync(tokC, "utf8"))) : null;
const pairs = have ? Int32Array.from(npy(pairsF), Number) : null;
const cat = (...p) => Buffer.concat(p.map((x) => Buffer.from(x)));

// the golden archive's own compressed block: raw block bytes (hex) -> compressed, found by walking the compact header
function blockOf(gb) {
  let p = 4;
  if (gb[p] === 7) { p++; p = readVarint(gb, p)[1]; }            // wrapper 7: version, table id
  const ver = gb[p++];
  assert.ok(ver === 5 || ver === 6, `compact layout, got version ${ver}`);
  p += 8;
  const fl = gb[p++];
  if (ver === 6) p = readVarint(gb, p)[1];                       // tier segment
  if (fl & 2) p = readVarint(gb, p)[1];
  if (fl & 64) {
    const mode = gb[p]; p += 3;
    if (mode === 1) { p += 8; p = readVarint(gb, p)[1]; } else p = readVarint(gb, p)[1];
  }
  for (let i = 0; i < 3; i++) p = readVarint(gb, p)[1];          // m_far, m_near, n inputs
  const [L, q] = readVarint(gb, p);
  return gb.subarray(q, q + L);
}
function stubFor(gb) {
  const z = blockOf(gb), raw = lzma2Decode(z);
  const known = new Map([[Buffer.from(raw).toString("hex"), z]]);
  let calls = 0;
  const lzma = (r) => {
    calls++;
    const hit = known.get(Buffer.from(r).toString("hex"));
    return hit ?? cat(storedLzma2(r), new Uint8Array(1)); // a block the archive did not choose: longer than any stored stream
  };
  return { lzma, calls: () => calls };
}

// the pieces a golden's parse gives, as writeGB's parts
function partsOf(P) {
  const C = P.compact;
  return { fl: C.fl, fingerprint: P.fingerprint, marker: C.marker, vraw: C.vraw, pr: C.pr, mkp: C.mkp, fside: C.fside,
    m_far: C.m_far, m_near: C.m_near, copies: C.copies, inputs: C.inputs, segment: P.segment, nmix: P.nmixTable != null };
}

// a file whose GB archive is `gb`: the golden's frames with the model frame's payload tail replaced
function refile(file, gb) {
  const F = parseFile(file), out = [file.subarray(0, 6)];
  for (const f of F.frames) {
    let payload = f.payload;
    if (f.mode === 0 || f.mode === 4) {
      const old = parseModelPayload(f.payload).gb;
      payload = cat(f.payload.subarray(0, f.payload.length - old.length), gb);
    }
    out.push(cat(Uint8Array.of(f.mode), encodeVarint(f.rawLen), Uint8Array.of(f.crc & 255, (f.crc >>> 8) & 255, (f.crc >>> 16) & 255, f.crc >>> 24),
      encodeVarint(payload.length), payload));
  }
  return new Uint8Array(cat(...out));
}
function oracleFor(dir, file) {
  const g = {};
  for (const k of NPY) g[k] = Array.from(npy(new URL(`${k}.npy`, dir)), Number);
  const fr = parseFile(file).frames.find((f) => f.mode === 0 || f.mode === 4);
  return new OracleEngine({ segs: goldenSegments(g, codedSegments(parseGB(parseModelPayload(fr.payload).gb))).osegs });
}

const goldens = fs.readdirSync(GOLD).filter((d) => /^G\d+$/.test(d) && fs.existsSync(new URL(`${d}/archive.gb`, GOLD))).sort();
for (const name of goldens) {
  const dir = new URL(`${name}/`, GOLD);
  const meta = JSON.parse(fs.readFileSync(new URL("meta.json", dir), "utf8"));
  const gb = new Uint8Array(fs.readFileSync(new URL("archive.gb", dir)));
  const P = parseGB(gb);
  if (P.layout !== "compact") { test(`${name}: version-2 layout is not written`, () => assert.throws(() => writeGB({ fl: 0, layout: "v2", inputs: [] }), /not written/)); continue; }

  test(`${name}: the stub's blocks give archive.gb byte for byte and meta.sha256`, () => {
    const { lzma } = stubFor(gb);
    const out = writeGB(partsOf(P), { lzma });
    assert.equal(Buffer.compare(Buffer.from(out), Buffer.from(gb)), 0, "bytes differ");
    assert.equal(crypto.createHash("sha256").update(out).digest("hex"), meta.sha256);
  });

  test(`${name}: with both vocabulary codings the block choice lands on the archive's`, () => {
    const present = Uint8Array.from(npy(new URL("dec_present.npy", dir)), Number);
    const vocab = vocabRaws(present);
    const { lzma } = stubFor(gb);
    const out = writeGB({ ...partsOf(P), vraw: undefined, vocab }, { lzma });
    assert.equal(Buffer.compare(Buffer.from(out), Buffer.from(gb)), 0, "bytes differ");
  });

  test(`${name}: stored chunks round trip through parseGB`, () => {
    const parts = partsOf(P);
    const out = writeGB(parts);
    const Q = parseGB(out);
    for (const k of ["nmixTable", "segment", "fingerprint", "version", "layout"]) assert.deepEqual(Q[k], P[k], k);
    for (const k of ["fl", "marker", "pseg", "prule", "mkp", "vraw", "m_far", "m_near", "copies", "counts"]) assert.deepEqual(Q.compact[k], P.compact[k], k);
    assert.deepEqual(Q.compact.pr, P.compact.pr);
    assert.equal(Buffer.compare(Buffer.from(Q.compact.fside ?? []), Buffer.from(P.compact.fside ?? [])), 0, "fside");
    assert.equal(Q.compact.inputs.length, P.compact.inputs.length);
    Q.compact.inputs.forEach((x, k) => {
      const y = P.compact.inputs[k];
      assert.deepEqual([x.count, x.nev, x.hoist, x.mode], [y.count, y.nev, y.hoist, y.mode]);
      if (y.mode === 1) assert.equal(Buffer.compare(Buffer.from(x.body), Buffer.from(y.body)), 0);
      else x.segments.forEach((s, j) => {
        assert.equal(s.bits, y.segments[j].bits);
        assert.equal(Buffer.compare(Buffer.from(s.payload), Buffer.from(y.segments[j].payload)), 0);
      });
    });
  });

  test(`${name}: wrapper heads (version ${gb[4] === 7 ? "7" : P.segment != null ? "6" : "5"})`, () => {
    const { lzma } = stubFor(gb);
    const out = writeGB(partsOf(P), { lzma });
    const wrap = (P.nmixTable != null ? 2 : 0) + (P.segment != null ? 1 + encodeVarint(P.segment).length : 0);
    assert.deepEqual(Array.from(out.subarray(0, 14 + wrap)), Array.from(gb.subarray(0, 14 + wrap)));
    // the reference's formulas on the plain archive
    const plain = writeGB({ ...partsOf(P), segment: null, nmix: false }, { lzma: stubFor(gb).lzma });
    let b = plain;
    if (P.segment != null) b = cat(b.subarray(0, 4), [6], b.subarray(5, 14), encodeVarint(P.segment), b.subarray(14));
    if (P.nmixTable != null) b = cat(b.subarray(0, 4), [7], encodeVarint(1), b.subarray(4));
    assert.equal(Buffer.compare(Buffer.from(b), Buffer.from(gb)), 0);
  });

  const fileUrl = new URL("file.ilog", dir);
  const why = !have ? "model/ tokenizer files or pairs.npy missing" : !fs.existsSync(fileUrl) ? "no file.ilog" : false;
  test(`${name}: stored-chunk archive decodes to the input on the oracle engine`, { skip: why }, async () => {
    const file = new Uint8Array(fs.readFileSync(fileUrl));
    const inp = new URL(fs.existsSync(new URL("input.bin", dir)) ? "input.bin" : "text.txt", dir);
    const want = new Uint8Array(fs.readFileSync(inp));
    const mine = refile(file, writeGB(partsOf(P)));
    const got = await unzip(mine, { engine: oracleFor(dir, mine), detok, pairs, decode: { D: 3, G: 2 } });
    assert.equal(Buffer.compare(Buffer.from(got), Buffer.from(want)), 0, "bytes differ");
  });
}

// the whole chain, dec_tokens -> dedupParse -> zipPairs -> zipRows -> codeSegments -> writeGB, for every golden that has them
for (const name of goldens) {
  const dir = new URL(`${name}/`, GOLD);
  const ok = have && fs.existsSync(new URL("dec_tokens.npy", dir)) && fs.existsSync(new URL("zip_plo.npy", dir));
  const gb = new Uint8Array(fs.readFileSync(new URL("archive.gb", dir)));
  const P = parseGB(gb);
  if (P.layout !== "compact") continue;
  test(`${name}: full chain from dec_tokens writes archive.gb`, { skip: ok ? false : "model/ or arrays missing" }, async () => {
    const meta = JSON.parse(fs.readFileSync(new URL("meta.json", dir), "utf8"));
    const C = P.compact, segment = P.segment ?? 16384;
    const tok = Int32Array.from(npy(new URL("dec_tokens.npy", dir)), Number);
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
    const present = presentFor(Z.events, { tier: P.segment !== null });
    const f = (k) => Float64Array.from(npy(new URL(`${k}.npy`, dir)), Number);
    const plo = f("zip_plo"), phi = f("zip_phi");
    const segs = R.off.slice(0, -1).map((a, k) => ({ rows: R.ev.subarray(a, R.off[k + 1]), lo: plo.subarray(a, R.off[k + 1]), hi: phi.subarray(a, R.off[k + 1]) }));
    const cs = codeSegments(segs, { vocab: packVocab(present), segment, forceMix: name === "G7" });
    const parts = {
      fl: C.fl, marker: 151669, vocab: vocabRaws(present), pr: { head: await pairRecordHead(pairs, "events", "file") }, mkp: Array.from(Z.mkp ?? []),
      fside: C.fside, m_far: C.m_far, m_near: C.m_near, copies,
      inputs: C.inputs.map((x, k) => ({ count: C.counts[k], nev: Z.events[k].length, hoist: x.hoist, segments: cs.segments })),
      segment: P.segment, nmix: cs.nmixKept,
    };
    const { lzma } = stubFor(gb);
    const out = writeGB(parts, { lzma });
    assert.equal(Buffer.compare(Buffer.from(out), Buffer.from(gb)), 0, "bytes differ");
    assert.equal(crypto.createHash("sha256").update(out).digest("hex"), meta.sha256);
  });
}
