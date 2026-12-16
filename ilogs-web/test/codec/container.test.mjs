// U3, U14: container parsing (web/codec/container.js, crc32.js) against the golden archives in test/golden-arch/<G>/ and against
// mutated and synthetic bytes, in both GB layouts: the compact one (versions 5-7; compared with the reference's own dump of
// compact.read in meta.json) and version 2 (gb.py:569-621; no such dump, so compared with the dumped arrays and with the compact
// golden of the same input). Run: node --test test/codec/container.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  parseFile, parseModelPayload, parseGB, parseBody, checkFrame, checkCopies, bodyBytes, encodeVarint, readVarint, hex, crc32,
  FormatError, FINGERPRINT, WEIGHTS_SHA8, TOKENIZER_SHA8, MARKER, SEGMENT_MAX,
} from "../../web/codec/container.js";
import { crc32 as crc32Direct } from "../../web/codec/crc32.js";
import { xzDecode } from "../../web/codec/lzma2.js";
import { parseNpy } from "../../web/codec/npy.js";
import { layoutOf } from "./golden.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const goldenDir = path.join(root, "test", "golden-arch");
const pairsPath = path.join(root, "model", "pairs", "p4096_a1bg", "pairs.npy");

const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const fromHex = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const withByte = (b, i, v) => { const c = b.slice(); c[i] = v; return c; };
const rejects = (fn, re) => assert.throws(fn, (e) => e instanceof FormatError && (re ? re.test(e.message) : true), re ? String(re) : "FormatError");

// an independent varint reader for the reference side of the comparisons
function rv(b, p) {
  let v = 0, m = 1;
  for (;;) { const c = b[p++]; v += (c & 127) * m; m *= 128; if (c < 128) return [v, p]; }
}

// raw LZMA2 made only of stored chunks (control 1 then 2): the test writes its own blocks without an encoder
function lzma2Stored(raw) {
  const parts = [];
  for (let o = 0, first = true; o < raw.length; o += 65536, first = false) {
    const c = raw.subarray(o, o + 65536);
    parts.push(Uint8Array.of(first ? 1 : 2, (c.length - 1) >> 8, (c.length - 1) & 255), c);
  }
  parts.push(Uint8Array.of(0));
  return cat(...parts);
}

// a version-5 GB archive from its parts (compact.py layout); `block` is the raw (decoded) block
function synth({ fl = 0, marker, pairHead = [], mfar = 48, mnear = 128, n = 1, block = [], z, payload = [], version = 5, fp = FINGERPRINT }) {
  const zb = z ?? lzma2Stored(Uint8Array.from(block));
  return cat(ascii("ILGB"), Uint8Array.of(version), fromHex(fp), Uint8Array.of(fl),
    marker === undefined ? new Uint8Array(0) : encodeVarint(marker), Uint8Array.from(pairHead),
    encodeVarint(mfar), encodeVarint(mnear), encodeVarint(n), encodeVarint(zb.length), zb, Uint8Array.from(payload));
}
const vb = (bytes) => [...encodeVarint(bytes.length), ...bytes]; // varint length + bytes
const NOCOLS = [0, 0, 0]; // three empty copy columns
// one input: count 2, nev 1, hoist 0, mode 0, then one segment of 24 bits (3 bytes)
const MIN_BLOCK = [...NOCOLS, 2, 1, 0, 0, 24];
const MIN_PAYLOAD = [7, 8, 9];

// ---------------------------------------------------------------------------------------------------- crc32
describe("crc32", () => {
  const naive = (b) => {
    let c = 0xffffffff;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
    return (c ^ 0xffffffff) >>> 0;
  };
  test("check value and the empty string", () => {
    assert.equal(crc32(ascii("123456789")), 0xcbf43926);
    assert.equal(crc32(new Uint8Array(0)), 0);
    assert.equal(crc32Direct, crc32);
  });
  test("every length 0..70 and 100 KB of noise against a bitwise CRC and zlib", () => {
    const noise = crypto.randomBytes(100_000);
    for (let n = 0; n <= 70; n++) assert.equal(crc32(u8(noise.subarray(3, 3 + n))), naive(noise.subarray(3, 3 + n)), `n=${n}`);
    assert.equal(crc32(u8(noise)), naive(noise));
    if (typeof zlib.crc32 === "function") assert.equal(crc32(u8(noise)), zlib.crc32(noise));
    assert.equal(crc32(new Uint8Array(1000).fill(255)), naive(new Uint8Array(1000).fill(255)));
  });
  test("continues over chunks like zlib.crc32(data, value)", () => {
    const d = crypto.randomBytes(5000);
    for (const cut of [0, 1, 7, 8, 9, 2500, 4999, 5000]) {
      assert.equal(crc32(u8(d.subarray(cut)), crc32(u8(d.subarray(0, cut)))), crc32(u8(d)), `cut=${cut}`);
    }
  });
  test("works on a Node Buffer and on an offset view", () => {
    const d = crypto.randomBytes(64);
    assert.equal(crc32(d), naive(d));
    assert.equal(crc32(d.subarray(5, 40)), naive(d.subarray(5, 40)));
  });
});

// ---------------------------------------------------------------------------------------------------- varints
describe("varints", () => {
  const big = (n) => { // reference encoder on BigInt
    let v = BigInt(n); const out = [];
    do { let b = Number(v & 127n); v >>= 7n; if (v) b |= 128; out.push(b); } while (v);
    return Uint8Array.from(out);
  };
  test("round trip and agreement with a BigInt encoder across 2^7k boundaries up to 2^53 - 1", () => {
    const vals = [0, 1, 127, 128, 255, 16383, 16384, 2 ** 21 - 1, 2 ** 21, 2 ** 28, 2 ** 31 - 1, 2 ** 31, 2 ** 32 - 1, 2 ** 32,
      2 ** 34 - 1, 2 ** 34, 2 ** 34 + 5, 2 ** 35 + 12345, 2 ** 49, 2 ** 52 + 1, 2 ** 53 - 1];
    for (const v of vals) {
      const e = encodeVarint(v);
      assert.deepEqual(e, big(v), `encode ${v}`);
      assert.deepEqual(readVarint(cat(Uint8Array.of(9), e, Uint8Array.of(9)), 1), [v, 1 + e.length], `decode ${v}`);
    }
  });
  test("refusals: above 2^53 - 1, over 10 bytes, truncated", () => {
    assert.throws(() => encodeVarint(2 ** 53), RangeError);
    assert.throws(() => encodeVarint(-1), RangeError);
    assert.throws(() => encodeVarint(1.5), RangeError);
    rejects(() => readVarint(big(2n ** 53n)), /varint/);
    rejects(() => readVarint(big(2n ** 63n)), /varint/);
    rejects(() => readVarint(new Uint8Array(11).fill(0x80)), /varint/);
    rejects(() => readVarint(Uint8Array.of(0x80, 0x80)), /truncated/);
    rejects(() => readVarint(new Uint8Array(0)), /truncated/);
    assert.deepEqual(readVarint(Uint8Array.of(0x80, 0x80, 0)), [0, 3]); // non-canonical but short: accepted, as in Python
  });
});

// ---------------------------------------------------------------------------------------------------- golden archives
const gDirs = fs.existsSync(goldenDir)
  ? fs.readdirSync(goldenDir).filter((d) => fs.existsSync(path.join(goldenDir, d, "meta.json"))).sort()
  : [];

test("golden archives are present", () => assert.ok(gDirs.length >= 1, "no test/golden-arch/<G>/meta.json"));

// per golden: its layout (from the bytes), and a hash of its input, so that a version-2 golden can be compared with a compact one
// of the same input
const inputFile = (g) => path.join(goldenDir, g, fs.existsSync(path.join(goldenDir, g, "input.bin")) ? "input.bin" : "text.txt");
const gInfo = gDirs.map((g) => ({
  g, layout: layoutOf(fs.readFileSync(path.join(goldenDir, g, "archive.gb"))),
  input: crypto.createHash("sha256").update(fs.readFileSync(inputFile(g))).digest("hex"),
}));
test("a golden archive of each GB layout is present: compact (versions 5-7) and version 2", () => {
  for (const layout of ["compact", "v2"]) assert.ok(gInfo.some((o) => o.layout === layout), `no ${layout} golden in test/golden-arch`);
});

function expectedSegment(meta) { // the tier the writer applied to this input, null on the untiered path
  const tiers = meta.options.size_tiers;
  if (!tiers || !tiers.length) return null;
  const t = [...tiers].sort((a, b) => a[0] - b[0]).find(([limit]) => meta.bytes <= limit);
  return t ? t[1].segment : null;
}

// the reference's body of one input (compact.read "bodies"): "LPV1" fp nev hoist 0x00 { len bits payload }*
function refBody(h) {
  const b = fromHex(h);
  assert.equal(Buffer.from(b.subarray(0, 4)).toString("latin1"), "LPV1");
  let [nev, p] = rv(b, 12);
  const hoist = b[p++];
  assert.equal(b[p++], 0, "frame2 flag");
  const segs = [];
  while (p < b.length) {
    const [L, p1] = rv(b, p); const [bits, p2] = rv(b, p1);
    const nb = Math.floor(bits / 8);
    segs.push({ L, bits, payload: hex(b.subarray(p2, p2 + nb)) });
    p = p2 + nb;
  }
  assert.equal(p, b.length);
  return { nev, hoist, segs };
}

// the typed-field blob as [{ kind byte, placeholder, payload after unwrapping, xz }]: a payload is b"\x00" + raw (compact) or an xz
// stream (version 2, first byte 0xFD), fields.py:31-33
function sidePieces(side) {
  let [n, p] = rv(side, 0);
  const out = [];
  for (; n > 0; n--) {
    const kind = side[p++];
    let L; [L, p] = rv(side, p);
    const ph = hex(side.subarray(p, p + L)); p += L;
    [L, p] = rv(side, p);
    const pay = side.subarray(p, p + L); p += L;
    out.push({ kind, ph, xz: pay[0] !== 0, raw: hex(pay[0] === 0 ? pay.subarray(1) : xzDecode(pay)) });
  }
  assert.equal(p, side.length, "the blob is consumed exactly");
  return out;
}

const summary = (c) => ({ // a compact reduced to JSON for whole-object comparison
  ...c,
  pr: c.pr && { ...c.pr, pairs: c.pr.pairs && [...c.pr.pairs] },
  fside: c.fside && hex(c.fside), vraw: c.vraw && hex(c.vraw),
  inputs: c.inputs.map((x) => ({ ...x, segments: x.segments && x.segments.map((s) => ({ ...s, payload: hex(s.payload) })), body: x.body && hex(x.body) })),
});

for (const g of gDirs) {
  describe(`golden ${g}`, () => {
    const d = path.join(goldenDir, g);
    const meta = JSON.parse(fs.readFileSync(path.join(d, "meta.json"), "utf8"));
    const file = u8(fs.readFileSync(path.join(d, "file.ilog")));
    const gb = u8(fs.readFileSync(path.join(d, "archive.gb")));
    const orig = u8(fs.readFileSync(path.join(d, fs.existsSync(path.join(d, "input.bin")) ? "input.bin" : "text.txt")));
    const pf = parseFile(file);
    const mp = parseModelPayload(pf.frames[0].payload);

    test("the file: one frame whose mode, length and CRC32 match the input", () => {
      assert.equal(pf.format, 4);
      assert.equal(pf.coderId, 1);
      assert.equal(pf.frames.length, 1);
      const f = pf.frames[0];
      assert.equal(f.mode, meta.mode);
      assert.equal(f.rawLen, orig.length);
      assert.equal(f.crc, typeof zlib.crc32 === "function" ? zlib.crc32(orig) : crc32(orig));
      assert.equal(f.crc, crc32(orig));
      assert.equal(checkFrame(f, orig), orig);
      assert.equal(f.payload.length, file.length - 6 - 1 - encodeVarint(f.rawLen).length - 4 - encodeVarint(f.payload.length).length);
    });
    test("checkFrame refuses a changed byte, a short and a long result", () => {
      const f = pf.frames[0];
      rejects(() => checkFrame(f, withByte(orig, 0, orig[0] ^ 1)), /check failed/);
      rejects(() => checkFrame(f, orig.subarray(0, orig.length - 1)), /check failed/);
      rejects(() => checkFrame(f, cat(orig, Uint8Array.of(0))), /check failed/);
      rejects(() => checkFrame(f, new Uint8Array(0)), /check failed/);
    });
    test("the model payload: hashes equal meta, GB archive equals archive.gb", () => {
      assert.equal(mp.weightsSha8, meta.weights_sha8);
      assert.equal(mp.tokenizerSha8, meta.tokenizer_sha8);
      assert.equal(mp.weightsSha8, WEIGHTS_SHA8);
      assert.equal(mp.tokenizerSha8, TOKENIZER_SHA8);
      assert.match(mp.env, /^ilogs [^;]+; torch /);
      assert.deepEqual(mp.gb, gb);
    });

    const P = parseGB(gb);
    const layout = layoutOf(gb);                                            // from the bytes, not from the parser under test
    const C = P.compact ?? P.v2;                                            // the header, whichever layout wrote it
    const compactOnly = layout === "compact" ? false : "compact layout only: meta.compact is the dump of compact.read";
    test("the GB header: version, layout, tier, mixture, fingerprint", () => {
      assert.equal(P.layout, layout);
      assert.equal(P.version, layout === "v2" ? 2 : 5);
      assert.equal(P[layout === "v2" ? "compact" : "v2"], null);
      assert.equal(P.fingerprint, meta.fingerprint);
      assert.equal(P.fingerprint, FINGERPRINT);
      assert.equal(P.nmixTable, meta.nmix_kept ? 1 : null);
      assert.equal(P.segment, expectedSegment(meta));
      assert.deepEqual([gb[4], gb[5]], meta.version_bytes);
    });
    test("compact fields equal meta.compact one by one", { skip: compactOnly }, () => {
      const m = meta.compact;
      assert.equal(C.fl, m.fl);
      assert.equal(C.marker, m.marker);
      assert.equal(C.marker, MARKER);
      assert.equal(C.m_far, m.m_far);
      assert.equal(C.m_near, m.m_near);
      assert.equal(C.pseg, m.pseg);
      assert.equal(C.prule, m.prule);
      assert.deepEqual(C.mkp, m.mkp);
      assert.deepEqual(C.copies, m.copies);
      assert.deepEqual(C.counts, m.counts);
      assert.equal(C.fside && hex(C.fside), m.fside && m.fside.hex);
      assert.equal(C.vraw && hex(C.vraw), m.vraw && m.vraw.hex);
    });
    test("the pair dictionary record is the shared one of the right size and hash", () => {
      if (layout === "compact") {                                            // the dump of compact.read
        const stub = meta.compact.pr;
        assert.deepEqual(stub.ndarray[1], 2);
        assert.equal(C.pr.n, stub.ndarray[0]);
        assert.equal(C.pr.seg, meta.compact.pseg);
        assert.equal(C.pr.rule, meta.compact.prule);
      }
      assert.equal(C.pr.mode, 1);                                            // the writer's options, both layouts
      assert.equal(C.pr.n, meta.options.pairs.n);
      assert.equal(C.pr.seg, meta.options.pairs.seg);
      assert.equal(C.pr.rule, meta.options.pairs.rule);
      assert.equal(C.pseg, C.pr.seg);
      assert.equal(C.prule, C.pr.rule);
      assert.match(C.pr.sha8, /^[0-9a-f]{16}$/);
      assert.equal(C.pr.pairs, null);
      if (!fs.existsSync(pairsPath)) return; // model files are not in the repo: checked where they are
      const { data } = parseNpy(u8(fs.readFileSync(pairsPath)));
      const rows = Buffer.from(data.buffer, data.byteOffset, C.pr.n * 8);
      assert.equal(crypto.createHash("sha256").update(rows).digest("hex").slice(0, 16), C.pr.sha8);
    });
    test("inputs: counts, events, hoist flag and mode; bodies equal meta.bodies", { skip: compactOnly }, () => {
      assert.equal(C.inputs.length, meta.bodies.length);
      assert.equal(C.inputs.length, C.counts.length);
      C.inputs.forEach((x, k) => {
        const want = refBody(meta.bodies[k].hex);
        assert.equal(x.count, C.counts[k]);
        assert.equal(x.mode, 0);
        assert.equal(x.body, null);
        assert.equal(x.nev, want.nev);
        assert.equal(x.hoist, want.hoist);
        assert.equal(x.segments.length, want.segs.length);
        x.segments.forEach((s, i) => {
          assert.equal(s.bits, want.segs[i].bits);
          assert.equal(s.padding, want.segs[i].bits % 8);
          assert.equal(hex(s.payload), want.segs[i].payload);
        });
        assert.equal(want.segs.reduce((n, s) => n + s.L, 0), x.nev, "segment lengths cover the events");
        assert.equal(hex(bodyBytes(x, want.segs.map((s) => s.L))), meta.bodies[k].hex);
      });
    });
    test("a caller-supplied segment count gives the same parse; one too many or too few is refused", { skip: compactOnly }, () => {
      const nseg = C.inputs.map((x) => x.segments.length);
      assert.deepEqual(summary(parseGB(gb, { segCounts: (k) => nseg[k] }).compact), summary(C));
      rejects(() => parseGB(gb, { segCounts: (k) => nseg[k] + 1 }), /truncated|trailing/);
      rejects(() => parseGB(gb, { segCounts: (k) => nseg[k] - 1 }), /trailing data/);
    });
    test("the version-7 wrapper and the plain version-5 form unwrap to the same compact", { skip: compactOnly }, () => {
      const v6 = gb[4] === 7 ? cat(gb.subarray(0, 4), gb.subarray(readVarint(gb, 5)[1])) : gb;   // a mixture golden: peel it
      assert.equal(v6[4], 6);
      const [seg, p] = readVarint(v6, 14);
      assert.equal(seg, P.segment);
      const w7 = cat(v6.subarray(0, 4), Uint8Array.of(7), encodeVarint(1), v6.subarray(4));
      const a = parseGB(w7);
      assert.equal(a.nmixTable, 1);
      assert.equal(a.segment, P.segment);
      assert.deepEqual(summary(a.compact), summary(C));
      const v5 = cat(v6.subarray(0, 4), Uint8Array.of(5), v6.subarray(5, 14), v6.subarray(p));
      const b = parseGB(v5);
      assert.equal(b.segment, null);
      assert.equal(b.nmixTable, null);
      assert.deepEqual(summary(b.compact), summary(C));
      assert.deepEqual(summary(parseGB(cat(v6.subarray(0, 4), Uint8Array.of(7), encodeVarint(1), v5.subarray(4))).compact), summary(C));
    });
    // Version 2 (gb.py:569-621) has no meta.compact / meta.bodies: its tests compare with the dumped arrays and with the compact
    // golden of the same input. Registered for the version-2 goldens only.
    if (layout === "v2") {
      const input = gInfo.find((x) => x.g === g).input;
      const sib = gInfo.find((o) => o.g !== g && o.layout === "compact" && o.input === input);
      test("version 2 equals the compact layout of the same input in what neither the layout nor the size tier decides", { skip: !sib && "no compact-layout golden of the same input" }, () => {
        const sm = JSON.parse(fs.readFileSync(path.join(goldenDir, sib.g, "meta.json"), "utf8")), sc = sm.compact;
        const sp = parseGB(u8(fs.readFileSync(path.join(goldenDir, sib.g, "archive.gb")))).compact;
        const KEEP = 1 | 2 | 8 | 64 | 128;             // vocabulary, marker, packed, pairs, fields; 16 and 32 are the record's coding
        assert.equal(C.fl & KEEP, sc.fl & KEEP);
        assert.equal(C.fl & 4, 0);
        for (const f of ["marker", "m_far", "m_near", "counts", "copies", "mkp", "pseg", "prule"]) assert.deepEqual(C[f], sc[f], f);
        assert.deepEqual({ ...C.pr }, { ...sp.pr });
        const want = refBody(sm.bodies[0].hex);
        assert.deepEqual(C.inputs.map((x) => [x.count, x.nev, x.hoist]), [[sc.counts[0], want.nev, want.hoist]]);
        const a = sidePieces(C.fside), b = sidePieces(sp.fside);
        assert.ok(a.length > 0 && a.every((x) => x.xz), "every payload of a version-2 blob is an xz stream");
        assert.ok(b.every((x) => !x.xz), "every payload of a compact blob is behind a 0x00 byte");
        assert.deepEqual(a.map(({ kind, ph, raw }) => ({ kind, ph, raw })), b.map(({ kind, ph, raw }) => ({ kind, ph, raw })));
      });
      test("version 2: every input is a coder body whole; its counts, events, hoist flag and segment lengths equal the dump's", () => {
        const npy = (n) => Array.from(parseNpy(u8(fs.readFileSync(path.join(d, n + ".npy")))).data, Number);
        const decOff = npy("dec_off"), zipOff = npy("zip_off"), zipEv = npy("zip_ev");
        assert.equal(C.inputs.length, 1);
        assert.equal(C.counts.length, 1);
        assert.equal(C.counts[0], npy("dec_tokens").length);
        const x = C.inputs[0];
        assert.deepEqual([x.count, x.nev, x.mode, x.segments], [C.counts[0], decOff[1] - decOff[0], 1, null]);
        assert.equal(x.hoist, meta.stages.unhoisted ? 1 : 0);   // the dump keeps the unhoisted text only of a hoisted input
        const b = parseBody(x.body);
        assert.deepEqual([b.nev, b.hoist], [x.nev, x.hoist]);
        const rows = []; // events per segment: the rows of zip_ev between two cuts of zip_off, the markers not counted
        for (let s = 0; s + 1 < zipOff.length; s++) rows.push(zipEv.slice(zipOff[s], zipOff[s + 1]).filter((t) => t !== MARKER).length);
        assert.deepEqual(b.segs.map((s) => s.n), rows);
        assert.equal(rows.reduce((p, q) => p + q, 0), x.nev);
        assert.equal(hex(bodyBytes(x)), "4c505631" + FINGERPRINT + hex(x.body));
        // a prefix of the body is refused, or holds fewer events than the header says (unzip refuses that)
        for (let n = 0; n < x.body.length; n++) {
          let got;
          try { got = parseBody(x.body.subarray(0, n)); } catch (e) { assert.ok(e instanceof FormatError, `cut ${n}: ${e}`); continue; }
          assert.ok(got.segs.reduce((p, s) => p + s.n, 0) < x.nev, `cut ${n} parsed whole`);
        }
        rejects(() => parseBody(cat(x.body, Uint8Array.of(0))), /trailing data|truncated/);
      });
      test("version 2: the version-7 wrapper unwraps over it", () => {
        const plain = gb[4] === 7 ? cat(gb.subarray(0, 4), gb.subarray(readVarint(gb, 5)[1])) : gb;
        assert.equal(plain[4], 2);
        const w7 = parseGB(cat(plain.subarray(0, 4), Uint8Array.of(7), encodeVarint(1), plain.subarray(4)));
        assert.deepEqual([w7.nmixTable, w7.segment, w7.version, w7.layout, w7.compact], [1, null, 2, "v2", null]);
        assert.deepEqual(summary(w7.v2), summary(C));
        assert.deepEqual(summary(parseGB(plain).v2), summary(C));
        rejects(() => parseGB(cat(plain.subarray(0, 4), Uint8Array.of(7), encodeVarint(2), plain.subarray(4))), /table id 2/);
      });
      test("version 2: every truncation, byte by byte, throws FormatError", () => {
        for (let n = 0; n < gb.length; n++) rejects(() => parseGB(gb.subarray(0, n)), undefined);
      });
      test("version 2: a flipped bit in any byte throws FormatError or parses (never another error)", () => {
        for (let i = 0; i < gb.length; i++) {
          try { parseGB(withByte(gb, i, gb[i] ^ (1 << (i % 8)))); } catch (e) { assert.ok(e instanceof FormatError, `byte ${i}: ${e}`); }
        }
      });
    }
    test("every truncation of the GB archive throws FormatError", () => {
      const step = Math.max(1, Math.floor(gb.length / 400));
      for (let n = 0; n < gb.length; n += n < 40 ? 1 : step) rejects(() => parseGB(gb.subarray(0, n)), undefined);
      rejects(() => parseGB(gb.subarray(0, gb.length - 1)));
    });
    test("a flipped bit anywhere throws FormatError or parses (never another error)", () => {
      const step = Math.max(1, Math.floor(gb.length / 600));
      for (let i = 0; i < gb.length; i += step) {
        const m = withByte(gb, i, gb[i] ^ (1 << (i % 8)));
        try { parseGB(m); } catch (e) { assert.ok(e instanceof FormatError, `byte ${i}: ${e}`); }
      }
    });
    test("trailing bytes after the GB archive are refused", () => {
      rejects(() => parseGB(cat(gb, Uint8Array.of(0))), /trailing data/);
    });
    test("file mutations: a changed byte of the payload or hash is caught by a later check, not by parsing", () => {
      const m = parseFile(withByte(file, file.length - 1, file[file.length - 1] ^ 1));
      assert.equal(m.frames.length, 1);
      assert.notEqual(hex(m.frames[0].payload), hex(pf.frames[0].payload));
    });
    test("reserved varint of the model payload must be 0", () => {
      const p = pf.frames[0].payload;
      const [elen, q] = readVarint(p, 16);
      const at = q + elen;
      assert.equal(p[at], 0);
      rejects(() => parseModelPayload(withByte(p, at, 1)), /reserved/);
      rejects(() => parseModelPayload(p.subarray(0, at)), /truncated/);
      rejects(() => parseModelPayload(p.subarray(0, 15)), /truncated/);
      rejects(() => parseModelPayload(p.subarray(0, 16)), /truncated/);
    });
  });
}

// ---------------------------------------------------------------------------------------------------- file refusals
describe("file refusals", () => {
  const g = gDirs[0];
  const file = g ? u8(fs.readFileSync(path.join(goldenDir, g, "file.ilog"))) : null;
  const skip = file ? false : "no golden archive";
  const hdr = (format = 4, coder = 1) => Uint8Array.of(0x49, 0x4c, 0x47, 0x5a, format, coder); // "ILGZ"
  const stored = (data, mode = 2) => cat(Uint8Array.of(mode), encodeVarint(data.length), Uint8Array.of(...(() => { const c = crc32(data); return [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24]; })()), encodeVarint(data.length), data);

  test("bad magic, too short, format 3 and 5", { skip }, () => {
    rejects(() => parseFile(withByte(file, 0, 0x49 ^ 1)), /not an ilogs archive/);
    rejects(() => parseFile(withByte(file, 3, 0x59)), /not an ilogs archive/);
    rejects(() => parseFile(file.subarray(0, 5)), /not an ilogs archive/);
    rejects(() => parseFile(new Uint8Array(0)), /not an ilogs archive/);
    rejects(() => parseFile(withByte(file, 4, 3)), /format 3/);
    rejects(() => parseFile(withByte(file, 4, 5)), /format 5.*upgrade/);
    rejects(() => parseFile(withByte(file, 4, 0)), /format 0/);
    assert.throws(() => parseFile("ILGZ"), TypeError);
  });
  test("coder ids 2 and 255 and unknown ones", { skip }, () => {
    rejects(() => parseFile(withByte(file, 5, 2)), /long-window/);
    rejects(() => parseFile(withByte(file, 5, 255)), /named research coder/);
    rejects(() => parseFile(withByte(file, 5, 3)), /unknown coder id 3/);
    rejects(() => parseFile(withByte(file, 5, 128)), /unknown coder id 128/);
  });
  test("a model frame under coder id 0", { skip }, () => {
    rejects(() => parseFile(withByte(file, 5, 0)), /model frame without a coder/);
    assert.equal(file[6], 0); // mode 0 or 4 in these files; both are model frames
  });
  test("unknown frame modes", { skip }, () => {
    for (const m of [1, 5, 6, 7, 128, 255]) rejects(() => parseFile(withByte(file, 6, m)), new RegExp(`unknown frame mode ${m}\\b`));
    rejects(() => parseFile(cat(hdr(), stored(ascii("abc"), 1))), /unknown frame mode 1/);
  });
  test("truncated varints, CRC, payload", { skip }, () => {
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2, 0x80))), /truncated/); // length varint cut inside
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2))), /truncated/); // length missing
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2, 3, 1, 2, 3))), /truncated/); // CRC cut
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2, 3, 1, 2, 3, 4, 0x80))), /truncated/); // payload length cut
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2, 3, 1, 2, 3, 4, 5, 65, 66))), /truncated/); // payload cut
    rejects(() => parseFile(file.subarray(0, file.length - 1)), /truncated/);
    for (let n = 6; n < file.length; n++) {
      let got;
      try { got = parseFile(file.subarray(0, n)); } catch (e) { assert.ok(e instanceof FormatError, `cut ${n}: ${e}`); continue; }
      assert.equal(got.frames.length, 0, `cut ${n} parsed with frames`); // only the header-only cut is a valid prefix
      assert.equal(n, 6);
    }
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2), new Uint8Array(11).fill(0x80))), /varint/);
  });
  test("frame length above 2^30", { skip }, () => {
    const ok = cat(hdr(), Uint8Array.of(2), encodeVarint(2 ** 30), new Uint8Array(4), encodeVarint(0));
    assert.equal(parseFile(ok).frames[0].rawLen, 2 ** 30);
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2), encodeVarint(2 ** 30 + 1), new Uint8Array(4), encodeVarint(0))), /frame length/);
    rejects(() => parseFile(cat(hdr(), Uint8Array.of(2), encodeVarint(2 ** 40), new Uint8Array(4), encodeVarint(0))), /frame length/);
  });
  test("synthetic stored and LZMA2 frames, several in a row, and a file of only a header", { skip }, () => {
    const a = ascii("hello"), b = ascii("world!");
    const r = parseFile(cat(hdr(4, 0), stored(a), stored(b), stored(lzma2Stored(a), 3)));
    assert.equal(r.coderId, 0);
    assert.deepEqual(r.frames.map((f) => f.mode), [2, 2, 3]);
    assert.deepEqual(r.frames.map((f) => f.rawLen), [5, 6, 5 + 0 + 0 + (lzma2Stored(a).length - 5)]);
    assert.equal(checkFrame(r.frames[0], r.frames[0].payload).length, 5);
    assert.equal(hex(r.frames[1].payload), hex(b));
    assert.equal(parseFile(hdr(4, 0)).frames.length, 0); // like api._frames: no frame, no output
  });
  test("buffers: a Node Buffer and an offset view parse alike", { skip }, () => {
    const buf = Buffer.concat([Buffer.from([1, 2, 3]), Buffer.from(file)]);
    assert.deepEqual(parseFile(buf.subarray(3)).frames, parseFile(file).frames);
    assert.deepEqual(parseFile(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)).frames, parseFile(file).frames);
  });
});

// ---------------------------------------------------------------------------------------------------- GB refusals and synthetic archives
describe("GB archives, synthetic", () => {
  const g = gDirs[0];
  const gb = g ? u8(fs.readFileSync(path.join(goldenDir, g, "archive.gb"))) : null;
  const skip = gb ? false : "no golden archive";

  test("the minimal archive parses: one input, one segment, nothing else", () => {
    const P = parseGB(synth({ block: MIN_BLOCK, payload: MIN_PAYLOAD }));
    const C = P.compact;
    assert.deepEqual([P.nmixTable, P.segment, P.fingerprint, P.version], [null, null, FINGERPRINT, 5]);
    assert.deepEqual([C.fl, C.marker, C.pr, C.mkp, C.fside, C.vraw, C.pseg, C.prule], [0, null, null, null, null, null, null, null]);
    assert.deepEqual([C.m_far, C.m_near, C.copies, C.counts], [48, 128, [], [2]]);
    assert.equal(C.inputs.length, 1);
    const x = C.inputs[0];
    assert.deepEqual([x.count, x.nev, x.hoist, x.mode, x.body], [2, 1, 0, 0, null]);
    assert.deepEqual(x.segments.map((s) => [s.bits, s.padding, [...s.payload]]), [[24, 0, [7, 8, 9]]]);
    assert.equal(hex(bodyBytes(x, [1])), "4c505631" + FINGERPRINT + "01" + "00" + "00" + "01" + "18" + "070809");
  });
  test("bits with padding and a size above 2^32: the byte count is bits / 8, not a 32-bit shift", () => {
    const C = parseGB(synth({ block: [...NOCOLS, 2, 1, 0, 0, ...encodeVarint(8 * 2 + 5)], payload: [1, 2] })).compact;
    assert.deepEqual([C.inputs[0].segments[0].bits, C.inputs[0].segments[0].padding, C.inputs[0].segments[0].payload.length], [21, 5, 2]);
    const huge = 2 ** 34 + 3; // 2^31 bytes would follow
    rejects(() => parseGB(synth({ block: [...NOCOLS, 2, 1, 0, 0, ...encodeVarint(huge)], payload: [1, 2, 3] })), /truncated GB archive/);
    rejects(() => parseGB(synth({ block: [...NOCOLS, 2, 1, 0, 0, ...encodeVarint(2 ** 32 + 8)], payload: [1, 2, 3] })), /truncated GB archive/);
  });
  test("two segments of one input and an empty segment", () => {
    const C = parseGB(synth({ block: [...NOCOLS, 5, 3, 0, 0, 16, 0, 8], payload: [1, 2, 3] })).compact;
    assert.deepEqual(C.inputs[0].segments.map((s) => [...s.payload]), [[1, 2], [], [3]]);
  });
  test("not consumed exactly: extra byte in the block, missing byte, short and long payload area", () => {
    const ok = { block: MIN_BLOCK, payload: MIN_PAYLOAD };
    parseGB(synth(ok));
    rejects(() => parseGB(synth({ ...ok, block: [...MIN_BLOCK, 0] }), { segCounts: () => 1 }), /trailing data/);
    rejects(() => parseGB(synth({ ...ok, block: MIN_BLOCK.slice(0, -1) })), /trailing data/); // no bits varint: zero segments, payload left over
    rejects(() => parseGB(synth({ ...ok, block: MIN_BLOCK.slice(0, -1) }), { segCounts: () => 1 }), /truncated/);
    rejects(() => parseGB(synth({ ...ok, payload: [7, 8] })), /truncated/);
    rejects(() => parseGB(synth({ ...ok, payload: [7, 8, 9, 10] })), /trailing data/);
    rejects(() => parseGB(synth({ ...ok, n: 2 })), /truncated|inputs are coded/);
    rejects(() => parseGB(synth({ ...ok, block: MIN_BLOCK.slice(0, 4) })), /truncated/); // block ends inside the heads
  });
  test("the LZMA2 block must end exactly at its length", () => {
    const z = lzma2Stored(Uint8Array.from(MIN_BLOCK));
    parseGB(synth({ z, payload: MIN_PAYLOAD }));
    rejects(() => parseGB(synth({ z: cat(z, Uint8Array.of(0)), payload: MIN_PAYLOAD })), /end marker/);
    rejects(() => parseGB(synth({ z: cat(z, Uint8Array.of(9, 9)), payload: MIN_PAYLOAD })), /end marker/);
    rejects(() => parseGB(synth({ z: z.subarray(0, z.length - 1), payload: MIN_PAYLOAD })), /LZMA2 block/); // no end marker
    rejects(() => parseGB(synth({ z: z.subarray(0, 3), payload: MIN_PAYLOAD })), /LZMA2 block/);
    rejects(() => parseGB(synth({ z: Uint8Array.of(0x55), payload: MIN_PAYLOAD })), /LZMA2 block/); // bad control byte
    rejects(() => parseGB(synth({ z: Uint8Array.of(0xe0, 0, 5), payload: MIN_PAYLOAD })), /LZMA2 block/); // truncated header
  });
  test("an empty block is empty (and then too short for the heads)", () => {
    rejects(() => parseGB(synth({ z: new Uint8Array(0) })), /truncated/);
    rejects(() => parseGB(synth({ z: Uint8Array.of(0) })), /truncated/); // a stream of only its end marker
    assert.equal(parseGB(synth({ block: NOCOLS, n: 0 })).compact.inputs.length, 0);
  });
  test("flags: gains refused, packed vocabulary needs its bitmap, marker must be 151669", () => {
    rejects(() => parseGB(synth({ fl: 4, block: MIN_BLOCK, payload: MIN_PAYLOAD })), /gains/);
    rejects(() => parseGB(synth({ fl: 8, block: MIN_BLOCK, payload: MIN_PAYLOAD })), /packed vocabulary without a bitmap/);
    const C = parseGB(synth({ fl: 1 | 8 | 16, block: [...vb([9, 8, 7]), ...MIN_BLOCK], payload: MIN_PAYLOAD })).compact;
    assert.deepEqual([...C.vraw], [9, 8, 7]);
    assert.equal(parseGB(synth({ fl: 2, marker: MARKER, block: MIN_BLOCK, payload: MIN_PAYLOAD })).compact.marker, MARKER);
    rejects(() => parseGB(synth({ fl: 2, marker: MARKER + 1, block: MIN_BLOCK, payload: MIN_PAYLOAD })), /splice marker/);
    rejects(() => parseGB(synth({ fl: 2, marker: 0, block: MIN_BLOCK, payload: MIN_PAYLOAD })), /splice marker/);
  });
  test("pair record mode 2 carries its list in the block; mode 1 carries sha8; bad ones are refused", () => {
    const sha = [1, 2, 3, 4, 5, 6, 7, 8];
    const m1 = parseGB(synth({ fl: 64, pairHead: [1, 1, 0, ...sha, ...encodeVarint(4096)], block: [...vb([]), ...MIN_BLOCK], payload: MIN_PAYLOAD })).compact;
    assert.deepEqual({ ...m1.pr }, { mode: 1, seg: "events", rule: "file", segId: 1, ruleId: 0, sha8: "0102030405060708", n: 4096, pairs: null });
    assert.deepEqual([m1.pseg, m1.prule, m1.mkp], ["events", "file", []]);
    const m2 = parseGB(synth({ fl: 64, pairHead: [2, 0, 3, 2], block: [...vb([10, 20, 30, 0x80 | 1, 1]), ...vb([3, 0, 5]), ...MIN_BLOCK], payload: MIN_PAYLOAD })).compact;
    assert.deepEqual([m2.pr.mode, m2.pr.seg, m2.pr.rule, m2.pr.n, [...m2.pr.pairs], m2.mkp], [2, "tokens", "c1", 2, [10, 20, 30, 129], [3, 0, 5]]);
    const blk = (pl) => [...vb(pl), ...vb([]), ...MIN_BLOCK];
    rejects(() => parseGB(synth({ fl: 64, pairHead: [2, 0, 0, 2], block: blk([1, 2, 3]), payload: MIN_PAYLOAD })), /pair list length/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [2, 0, 0, 1], block: blk([1, 2, 3]), payload: MIN_PAYLOAD })), /pair list length/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [3, 0, 0, 1], block: blk([1, 2]), payload: MIN_PAYLOAD })), /pair dictionary mode 3/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [2, 2, 0, 1], block: blk([1, 2]), payload: MIN_PAYLOAD })), /segment unit 2/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [2, 0, 4, 1], block: blk([1, 2]), payload: MIN_PAYLOAD })), /rule 4/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [2, 0, 0, 1], block: blk([1, 0x80]), payload: MIN_PAYLOAD })), /truncated varint/);
    rejects(() => parseGB(synth({ fl: 64, pairHead: [1, 0, 0, 1, 2], block: blk([]), payload: MIN_PAYLOAD })), /truncated/); // sha8 cut
  });
  test("field side streams come out as gb_fields reads them: a 0x00 byte in front of each payload", () => {
    const block = [2, 3, ...vb([0x1d]), ...vb([1, 2, 3]), 9, ...vb([]), ...vb([]), ...NOCOLS, 2, 1, 0, 0, 24];
    const C = parseGB(synth({ fl: 128, block, payload: MIN_PAYLOAD })).compact;
    assert.deepEqual([...C.fside], [2, /* kind */ 3, 1, 0x1d, 4, 0, 1, 2, 3, /* kind */ 9, 0, 1, 0]);
    rejects(() => parseGB(synth({ fl: 128, block: [2, 3, ...vb([0x1d])], payload: [] })), /truncated/);
  });
  test("copy columns become rows [i, i - distance, length] and are validated", () => {
    const vv = (vals) => vb(vals.flatMap((v) => [...encodeVarint(v)])); // a column of varints behind its length
    const cols = (g, d, L) => [...vv(g), ...vv(d), ...vv(L)];
    const mk = (g, d, L, count = 16) => synth({ block: [...cols(g, d, L), ...encodeVarint(count), 1, 0, 0, 24], payload: MIN_PAYLOAD });
    assert.deepEqual(parseGB(mk([5, 1], [3, 10], [4, 6])).compact.copies, [[5, 2, 4], [10, 0, 6]]);
    assert.deepEqual(parseGB(mk([5, 0], [3, 9], [4, 6])).compact.copies, [[5, 2, 4], [9, 0, 6]]); // adjacent copies
    assert.deepEqual(parseGB(mk([300, 0], [1, 2], [128, 200], 700)).compact.copies, [[300, 299, 128], [428, 426, 200]]); // 2-byte varints
    rejects(() => parseGB(mk([5, 1], [3, 10], [4, 6], 15)), /bad dedup copies/); // i + L > total
    rejects(() => parseGB(mk([5], [0], [4])), /bad dedup copies/); // distance 0: j == i
    rejects(() => parseGB(mk([5], [6], [4])), /bad dedup copies/); // j < 0
    rejects(() => parseGB(mk([5], [3], [0])), /bad dedup copies/); // length 0
    rejects(() => parseGB(mk([5, 1], [3], [4, 6])), /bad copy columns/);
    rejects(() => parseGB(mk([5], [3, 4], [4])), /bad copy columns/);
    rejects(() => parseGB(mk([5], [3], [])), /bad copy columns/);
    rejects(() => parseGB(synth({ block: [...vb([5, 0x80]), ...vv([3]), ...vv([4]), 16, 1, 0, 0, 24], payload: MIN_PAYLOAD })), /truncated varint/);
    rejects(() => parseGB(mk([5], [3], [4], 8)), /bad dedup copies/);
  });
  test("checkCopies directly", () => {
    checkCopies([], 0);
    checkCopies([[5, 2, 4], [9, 0, 6]], 15);
    for (const [c, t] of [[[[5, 2, 4]], 8], [[[5, 5, 1]], 9], [[[5, -1, 1]], 9], [[[5, 2, 0]], 9], [[[5, 2, 4], [8, 0, 1]], 20]]) {
      rejects(() => checkCopies(c, t), /bad dedup copies/);
    }
  });
  test("several inputs: two coded by the model need segCounts; one model input and an explicit body do not", () => {
    const heads = (m0, m1) => [2, 4, 0, m0, 3, 2, 0, m1];
    // inputs 0 and 1 both mode 0: tails 16 8 | 24 -> payload 2 + 1 + 3 bytes
    const both = { n: 2, block: [...NOCOLS, ...heads(0, 0), 16, 8, 24], payload: [1, 2, 3, 4, 5, 6] };
    rejects(() => parseGB(synth(both)), /inputs are coded by the model/);
    const counts = [2, 1];
    const C = parseGB(synth(both), { segCounts: (k, c) => { assert.equal(c.inputs.length, 2); assert.equal(c.counts[k], [2, 3][k]); return counts[k]; } }).compact;
    assert.deepEqual(C.inputs.map((x) => x.segments.map((s) => [...s.payload])), [[[1, 2], [3]], [[4, 5, 6]]]);
    assert.deepEqual(C.inputs.map((x) => [x.count, x.nev, x.mode]), [[2, 4, 0], [3, 2, 0]]);
    // input 0 is an explicit body of 5 bytes (mode 1: its length in the tail), input 1 one segment
    const mixed = { n: 2, block: [...NOCOLS, ...heads(1, 0), 5, 24], payload: [10, 11, 12, 13, 14, 1, 2, 3] };
    const M = parseGB(synth(mixed)).compact;
    assert.deepEqual([M.inputs[0].mode, [...M.inputs[0].body], M.inputs[0].segments], [1, [10, 11, 12, 13, 14], null]);
    assert.deepEqual(M.inputs[1].segments.map((s) => [...s.payload]), [[1, 2, 3]]);
    assert.equal(hex(bodyBytes(M.inputs[0])), "4c505631" + FINGERPRINT + "0a0b0c0d0e");
    // input 1 is the explicit one, input 0 the model-coded one
    const m2 = { n: 2, block: [...NOCOLS, ...heads(0, 1), 24, 2], payload: [1, 2, 3, 20, 21] };
    const M2 = parseGB(synth(m2)).compact;
    assert.deepEqual([[...M2.inputs[0].segments[0].payload], [...M2.inputs[1].body]], [[1, 2, 3], [20, 21]]);
    rejects(() => parseGB(synth({ ...m2, block: [...NOCOLS, ...heads(0, 1), 2] })), /trailing data|truncated/); // no bits varint left for input 0: zero segments, payload over
    rejects(() => parseGB(synth({ n: 2, block: [...NOCOLS, ...heads(2, 0), 8], payload: [1] })), /bad compact body mode/);
    rejects(() => parseGB(synth({ n: 1, block: [...NOCOLS, 2, 1, 0, 3, 8], payload: [1] })), /bad compact body mode/);
    rejects(() => parseGB(synth({ ...mixed, payload: [10, 11, 12] })), /truncated/);
  });
  test("an input of zero segments", () => {
    const C = parseGB(synth({ block: [...NOCOLS, 0, 0, 0, 0] })).compact;
    assert.deepEqual([C.inputs[0].segments, C.counts], [[], [0]]);
  });

  test("version dispatch: 2, 3, 4, others, bad magic", { skip }, () => {
    rejects(() => parseGB(withByte(gb, 4, 2))); // version 2 is read (U14): the bytes of a compact archive under a 2 are not one
    rejects(() => parseGB(withByte(gb, 4, 3)), /version 3 \(research\)/);
    rejects(() => parseGB(withByte(gb, 4, 4)), /version 4 \(research\)/);
    for (const v of [0, 1, 8, 9, 255]) rejects(() => parseGB(withByte(gb, 4, v)), new RegExp(`not a GB archive of this coder \\(version ${v}\\)`));
    rejects(() => parseGB(withByte(gb, 0, 0x4a)), /not a GB archive/);
    rejects(() => parseGB(new Uint8Array(0)), /not a GB archive/);
    rejects(() => parseGB(gb.subarray(0, 4)), /not a GB archive/);
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(5, 1, 2, 3))), /truncated GB archive/);
    const v5 = synth({ block: MIN_BLOCK, payload: MIN_PAYLOAD });
    for (const v of [2, 3, 4]) rejects(() => parseGB(withByte(v5, 4, v)));
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(7, 1), ascii("ILGB"), Uint8Array.of(7, 1), v5.subarray(4))), /version 7/); // 7 inside 7
  });
  test("version 7 unwrapping: the table id must be 1", { skip }, () => {
    const w = (tid) => cat(gb.subarray(0, 4), Uint8Array.of(7), encodeVarint(tid), gb.subarray(4));
    assert.equal(parseGB(w(1)).nmixTable, 1);
    rejects(() => parseGB(w(0)), /table id 0/);
    rejects(() => parseGB(w(2)), /table id 2/);
    rejects(() => parseGB(w(300)), /table id 300/);
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(7))), /not a GB archive/);
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(7, 1))), /not a GB archive/);
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(7, 0x80))), /truncated|not a GB archive/);
    rejects(() => parseGB(cat(ascii("ILGB"), Uint8Array.of(7, 1, 5))), /not a GB archive|truncated/);
  });
  test("version 6: the segment must lie in 16 .. 16384", { skip }, () => {
    const [, p] = readVarint(gb, 14);
    const w = (seg) => cat(gb.subarray(0, 14), encodeVarint(seg), gb.subarray(p));
    for (const seg of [16, 17, 2048, 8192, 16383, 16384]) assert.equal(parseGB(w(seg)).segment, seg);
    for (const seg of [0, 1, 15, 16385, 100000]) rejects(() => parseGB(w(seg)), new RegExp(`archive segment ${seg} outside 16 \\.\\. 16384`));
    rejects(() => parseGB(gb.subarray(0, 14)), /truncated|not a GB archive/);
    rejects(() => parseGB(cat(gb.subarray(0, 14), Uint8Array.of(0x80))), /truncated/);
  });
  test("the fingerprint must be this coder's unless the caller opts out", { skip }, () => {
    const bad = withByte(gb, 6, gb[6] ^ 0xff);
    rejects(() => parseGB(bad), /fingerprint/);
    assert.equal(parseGB(bad, { fingerprint: null }).fingerprint.length, 16);
    assert.equal(parseGB(gb, { fingerprint: parseGB(gb).fingerprint }).version, 5);
    rejects(() => parseGB(gb, { fingerprint: "0000000000000000" }), /fingerprint/);
  });
  test("a mutated block-length varint or flag byte is refused", { skip }, () => {
    for (const fl of [0, 1, 2, 3, 4, 8, 64, 128, 0x7f, 0xfe]) {
      if (fl === gb[13]) continue;
      try { parseGB(withByte(gb, 13, fl)); } catch (e) { assert.ok(e instanceof FormatError, `flags ${fl}: ${e}`); continue; }
      assert.fail(`flags ${fl} parsed`);
    }
  });
});

// ---------------------------------------------------------------------------------------------------- version 2, synthetic
// A version-2 GB archive from its records (gb.py:569-621; the order of the fields is gb._read_v2's). Each record is given as
// the bytes written: `lz(raw)` makes a raw LZMA2 stream of stored chunks, so a record can also be given broken.
const lz = (raw) => lzma2Stored(Uint8Array.from(raw));
const V2_BODY = [1, 0, 2, 24, 7, 8, 9]; // a coder body: nev 1, hoist 0, r = 2 (one event, uniform cuts), one segment of 24 bits
function synth2({ fl = 0, vocab = [], marker, pair = [], fside = [], mfar = 48, mnear = 128, cols = [], inputs = [[2, V2_BODY]], n = inputs.length,
  version = 2, fp = FINGERPRINT, tail = [] } = {}) {
  return Uint8Array.from([
    ...ascii("ILGB"), version, ...fromHex(fp), fl,
    ...(fl & 1 ? vb(vocab) : []), ...(fl & 2 ? encodeVarint(marker) : []), ...(fl & 64 ? vb(pair) : []), ...(fl & 128 ? vb(fside) : []),
    ...encodeVarint(mfar), ...encodeVarint(mnear), ...encodeVarint(n), ...vb(cols),
    ...inputs.flatMap(([count, body]) => [...encodeVarint(count), ...vb(body)]), ...tail]);
}

describe("GB archives, synthetic, version 2", () => {
  test("the minimal archive parses: one input, its coder body kept whole", () => {
    const P = parseGB(synth2());
    assert.deepEqual([P.nmixTable, P.segment, P.fingerprint, P.version, P.layout, P.compact], [null, null, FINGERPRINT, 2, "v2", null]);
    const C = P.v2;
    assert.deepEqual([C.fl, C.marker, C.pr, C.mkp, C.fside, C.vraw, C.pseg, C.prule], [0, null, null, null, null, null, null, null]);
    assert.deepEqual([C.m_far, C.m_near, C.copies, C.counts], [48, 128, [], [2]]);
    assert.equal(C.inputs.length, 1);
    const x = C.inputs[0];
    assert.deepEqual([x.count, x.nev, x.hoist, x.mode, x.segments, [...x.body]], [2, 1, 0, 1, null, V2_BODY]);
    assert.deepEqual(parseBody(x.body).segs.map((s) => [s.n, s.padding, [...s.data]]), [[1, 0, [7, 8, 9]]]);
    assert.equal(hex(bodyBytes(x)), "4c505631" + FINGERPRINT + "01000218070809");
  });
  test("flags: gains refused, packed vocabulary needs its record, the vocabulary record is LZMA2, marker must be 151669", () => {
    rejects(() => parseGB(synth2({ fl: 4 })), /gains/);
    rejects(() => parseGB(synth2({ fl: 8 })), /packed vocabulary without a bitmap/);
    assert.deepEqual([...parseGB(synth2({ fl: 1 | 8 | 16, vocab: lz([9, 8, 7]) })).v2.vraw], [9, 8, 7]);
    assert.equal(parseGB(synth2({ fl: 1, vocab: [] })).v2.vraw.length, 0);
    assert.equal(parseGB(synth2({ fl: 2, marker: MARKER })).v2.marker, MARKER);
    rejects(() => parseGB(synth2({ fl: 2, marker: MARKER + 1 })), /splice marker/);
    rejects(() => parseGB(synth2({ fl: 2, marker: 0 })), /splice marker/);
  });
  test("an LZMA2 record must end exactly at its length and is named in the error", () => {
    const z = lz([9, 8, 7]);
    const v = (vocab) => synth2({ fl: 1 | 8 | 16, vocab });
    parseGB(v(z));
    rejects(() => parseGB(v([...z, 0])), /GB archive \(LZMA2 vocabulary record: bytes after the end marker/);
    rejects(() => parseGB(v(z.subarray(0, z.length - 1))), /LZMA2 vocabulary record/);   // no end marker
    rejects(() => parseGB(v([0x55])), /LZMA2 vocabulary record/);                          // bad control byte
    rejects(() => parseGB(v([0xe0, 0, 5])), /LZMA2 vocabulary record/);                    // truncated header
  });
  test("pair record: mode 1 carries sha8, mode 2 its list; both end in the marker pair counts; bad ones are refused", () => {
    const sha = [1, 2, 3, 4, 5, 6, 7, 8];
    const rec1 = (mkp = []) => [1, 1, 0, ...sha, ...encodeVarint(4096), ...vb(mkp.length ? lz(mkp) : [])];
    const m1 = parseGB(synth2({ fl: 64, pair: rec1() })).v2;
    assert.deepEqual({ ...m1.pr }, { mode: 1, seg: "events", rule: "file", segId: 1, ruleId: 0, sha8: "0102030405060708", n: 4096, pairs: null });
    assert.deepEqual([m1.pseg, m1.prule, m1.mkp], ["events", "file", []]);
    assert.deepEqual(parseGB(synth2({ fl: 64, pair: rec1([3, 0, 5]) })).v2.mkp, [3, 0, 5]);
    const rec2 = [2, 0, 3, 2, ...vb(lz([10, 20, 30, 0x80 | 1, 1])), ...vb(lz([3, 0, 5]))];
    const m2 = parseGB(synth2({ fl: 64, pair: rec2 })).v2;
    assert.deepEqual([m2.pr.mode, m2.pr.seg, m2.pr.rule, m2.pr.n, [...m2.pr.pairs], m2.mkp], [2, "tokens", "c1", 2, [10, 20, 30, 129], [3, 0, 5]]);
    const rec = (mode, seg, rule, n, list) => [mode, seg, rule, n, ...vb(lz(list)), 0];
    const bad = (pair, re) => rejects(() => parseGB(synth2({ fl: 64, pair })), re);
    bad(rec(2, 0, 0, 2, [1, 2, 3]), /pair list length/);
    bad(rec(2, 0, 0, 1, [1, 2, 3]), /pair list length/);
    bad(rec(3, 0, 0, 1, [1, 2]), /pair dictionary mode 3/);
    bad(rec(2, 2, 0, 1, [1, 2]), /segment unit 2/);
    bad(rec(2, 0, 4, 1, [1, 2]), /rule 4/);
    bad(rec(2, 0, 0, 1, [1, 0x80]), /truncated varint/);
    bad([1, 0, 0, 1, 2], /truncated/);                                   // sha8 cut
    bad([], /truncated/);                                               // no record at all
    bad(rec1().slice(0, -1), /truncated/);                              // the marker pair counts missing
    bad([...rec1(), 0], /bad pair record/);                             // bytes left in the record
    bad([1, 1, 0, ...sha, 4096 & 127 | 128, 32, ...vb([0x55])], /LZMA2 marker pair counts/);
  });
  test("the typed-field blob is kept as written, xz payloads and all", () => {
    const fside = [2, 3, 1, 0x1d, 4, 0xfd, 1, 2, 3, 9, 0, 1, 0xfd];
    const C = parseGB(synth2({ fl: 128, fside })).v2;
    assert.deepEqual([...C.fside], fside);
    rejects(() => parseGB(synth2({ fl: 128, fside }).subarray(0, 14 + 5)), /truncated/);
  });
  test("copy columns: three LZMA2 records; rows [i, i - distance, length]; validated", () => {
    const col = (vals) => vb(lz(vals.flatMap((v) => [...encodeVarint(v)])));
    const cols = (g, d, L) => [...col(g), ...col(d), ...col(L)];
    const mk = (g, d, L, count = 16, extra = []) => synth2({ cols: [...cols(g, d, L), ...extra], inputs: [[count, V2_BODY]] });
    assert.deepEqual(parseGB(mk([5, 1], [3, 10], [4, 6])).v2.copies, [[5, 2, 4], [10, 0, 6]]);
    assert.deepEqual(parseGB(mk([5, 0], [3, 9], [4, 6])).v2.copies, [[5, 2, 4], [9, 0, 6]]);          // adjacent copies
    assert.deepEqual(parseGB(mk([300, 0], [1, 2], [128, 200], 700)).v2.copies, [[300, 299, 128], [428, 426, 200]]);
    assert.deepEqual(parseGB(synth2({ cols: [] })).v2.copies, []);                                    // no bytes, no copies
    assert.deepEqual(parseGB(mk([], [], [])).v2.copies, []);                                          // three empty columns
    rejects(() => parseGB(mk([5, 1], [3, 10], [4, 6], 15)), /bad dedup copies/);                      // i + L > total
    rejects(() => parseGB(mk([5], [0], [4])), /bad dedup copies/);                                    // distance 0
    rejects(() => parseGB(mk([5], [6], [4])), /bad dedup copies/);                                    // j < 0
    rejects(() => parseGB(mk([5], [3], [0])), /bad dedup copies/);                                    // length 0
    rejects(() => parseGB(mk([5, 1], [3], [4, 6])), /bad copy columns/);
    rejects(() => parseGB(mk([5], [3, 4], [4])), /bad copy columns/);
    rejects(() => parseGB(mk([5], [3], [])), /bad copy columns/);
    rejects(() => parseGB(synth2({ cols: [...vb(lz([5, 0x80])), ...col([3]), ...col([4])] })), /truncated varint/);
    rejects(() => parseGB(synth2({ cols: [...vb([0x55]), ...col([3]), ...col([4])] })), /LZMA2 copy column/);
    rejects(() => parseGB(synth2({ cols: [...col([5]), ...col([3])] })), /truncated copy columns/);   // two columns of three
    rejects(() => parseGB(mk([5], [3], [4], 16, [0])), /bad dedup copy stream/);                      // a byte left in the blob
  });
  test("inputs: several, none, a short body, trailing data", () => {
    const B2 = [4, 1, 0, 3, 16, 1, 2, 1, 8, 9];                        // nev 4, hoist 1, r = 0: explicit lengths 3 and 1
    const C = parseGB(synth2({ inputs: [[2, V2_BODY], [3, B2]] })).v2;
    assert.deepEqual(C.counts, [2, 3]);
    assert.deepEqual(C.inputs.map((x) => [x.count, x.nev, x.hoist, x.mode]), [[2, 1, 0, 1], [3, 4, 1, 1]]);
    assert.deepEqual(parseBody(C.inputs[1].body).segs.map((s) => [s.n, [...s.data]]), [[3, [1, 2]], [1, [9]]]);
    const none = parseGB(synth2({ inputs: [] })).v2;
    assert.deepEqual([none.inputs, none.counts], [[], []]);
    rejects(() => parseGB(synth2({ n: 2 })), /truncated/);
    rejects(() => parseGB(synth2({ tail: [0] })), /trailing data in GB archive/);
    rejects(() => parseGB(synth2({ inputs: [[2, []]] })), /truncated coder body/);
    rejects(() => parseGB(synth2({ inputs: [[2, [5]]] })), /truncated coder body/);                  // no hoist byte
    rejects(() => parseGB(synth2({ inputs: [[2, [0x80]]] })), /truncated coder body/);               // nev cut
  });
  test("dispatch: the fingerprint, versions 3, 4 and the others, the version-7 wrapper", () => {
    const a = synth2();
    rejects(() => parseGB(synth2({ fp: "0123456789abcdef" })), /fingerprint/);
    assert.equal(parseGB(synth2({ fp: "0123456789abcdef" }), { fingerprint: null }).fingerprint, "0123456789abcdef");
    rejects(() => parseGB(withByte(a, 4, 3)), /version 3 \(research\)/);
    rejects(() => parseGB(withByte(a, 4, 4)), /version 4 \(research\)/);
    for (const v of [0, 1, 8, 255]) rejects(() => parseGB(withByte(a, 4, v)), new RegExp(`not a GB archive of this coder \\(version ${v}\\)`));
    rejects(() => parseGB(withByte(a, 4, 5)));                                                     // the bytes of version 2 under a 5 are no archive
    rejects(() => parseGB(withByte(a, 4, 6)));                                                     // nor under a 6
    const w7 = parseGB(cat(a.subarray(0, 4), Uint8Array.of(7, 1), a.subarray(4)));
    assert.deepEqual([w7.nmixTable, w7.segment, w7.version], [1, null, 2]);
    assert.deepEqual(summary(w7.v2), summary(parseGB(a).v2));
    rejects(() => parseGB(cat(a.subarray(0, 4), Uint8Array.of(7, 1), a.subarray(0, 4), Uint8Array.of(7, 1), a.subarray(4))), /version 7/);
    for (let n = 0; n < a.length; n++) rejects(() => parseGB(a.subarray(0, n)));                  // every cut, with the fixed fields
  });
});

describe("parseBody (vllm_coder.py:1216-1249)", () => {
  const segs = (b, seg) => parseBody(Uint8Array.from(b), seg).segs.map((s) => [s.n, s.padding, [...s.data]]);
  test("uniform cuts of the r - 1 events, lengths implied; padding is bits mod 8", () => {
    const p = parseBody(Uint8Array.from([10, 0, 11, 8, 1, 19, 2, 3, 8, 4]), 4);
    assert.deepEqual([p.nev, p.hoist], [10, 0]);
    assert.deepEqual(p.segs.map((s) => [s.n, s.padding, [...s.data]]), [[4, 0, [1]], [4, 3, [2, 3]], [2, 0, [4]]]);
    assert.deepEqual(segs([8, 1, 9, 8, 5], 8), [[8, 0, [5]]]);                       // r - 1 = 8 events: one cut of the default-sized kind
    assert.deepEqual(segs([0, 0, 1], 4), []);                                         // r = 1: no event, no segment
    assert.equal(parseBody(Uint8Array.from([1, 0, 2, 8, 5])).segs[0].n, 1);          // the default segment is the coder's 16384
    assert.equal(SEGMENT_MAX, 16384);
  });
  test("r = 0: every segment carries its own length", () => {
    const p = parseBody(Uint8Array.from([5, 1, 0, 3, 8, 7, 2, 16, 8, 9]));
    assert.equal(p.hoist, 1);
    assert.deepEqual(p.segs.map((s) => [s.n, s.padding, [...s.data]]), [[3, 0, [7]], [2, 0, [8, 9]]]);
    assert.deepEqual(segs([0, 0, 0], 4), []);
  });
  test("refusals: more segments than the lengths account for, a cut payload, a head cut short", () => {
    rejects(() => parseBody(Uint8Array.from([10, 0, 11, 8, 1, 8, 2, 8, 3, 8, 4]), 4), /trailing data in coder body/);
    rejects(() => parseBody(Uint8Array.from([0, 0, 1, 8, 1])), /trailing data in coder body/);
    rejects(() => parseBody(Uint8Array.from([1, 0, 2, 24, 1, 2])), /truncated coder body/);
    rejects(() => parseBody(Uint8Array.from([1, 0, 0, 1, ...encodeVarint(2 ** 34 + 3)])), /truncated coder body/); // bits / 8, not a 32-bit shift
    rejects(() => parseBody(new Uint8Array(0)), /truncated coder body/);
    rejects(() => parseBody(Uint8Array.of(1)), /truncated coder body/);
    rejects(() => parseBody(Uint8Array.of(1, 0)), /truncated coder body/);
    rejects(() => parseBody(Uint8Array.of(1, 0, 0x80)), /truncated coder body/);
  });
  test("a huge r costs nothing: the lengths are computed as the segments are read", () => {
    const p = parseBody(Uint8Array.from([1, 0, ...encodeVarint(2 ** 52), 8, 5]));
    assert.deepEqual(p.segs.map((s) => [s.n, [...s.data]]), [[16384, [5]]]);
    const q = parseBody(Uint8Array.from([1, 0, ...encodeVarint(16384 * 3 + 1 + 5), 8, 5, 8, 6, 8, 7, 8, 9]));
    assert.deepEqual(q.segs.map((s) => s.n), [16384, 16384, 16384, 5]);
  });
});
