// U4: vocabulary record, copies, keep, markers, cuts, pair and copy expansion (web/codec/tokens.js).
// Oracle: the dump of the ilogs CPU coder in test/golden-arch/<G>/ (ref/dump_archive.py), every G present.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseNpy } from "../../web/codec/npy.js";
import { MARKER as DETOK_MARKER, PAIR_BASE as DETOK_BASE } from "../../web/codec/detok.js";
import {
  MARKER, PAIR_BASE, V_DEFAULT, vocabFromRaw, checkCopies, keepFrom, offsets, markers, unzipMk, eventMarkers,
  mkCuts, deriveSegments, expandPairs, expandCopies,
} from "../../web/codec/tokens.js";
import { headerOf } from "./golden.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const GOLD = path.join(here, "..", "golden-arch");
const PAIRS = path.join(here, "..", "..", "model", "pairs", "p4096_a1bg", "pairs.npy");
const goldens = fs.existsSync(GOLD)
  ? fs.readdirSync(GOLD).filter((d) => fs.existsSync(path.join(GOLD, d, "meta.json"))).sort() : [];

const i32 = (a) => Int32Array.from(a, Number); // npy int64 arrives as BigInt64Array
const load = (G) => {
  const dir = path.join(GOLD, G);
  const npy = (n) => parseNpy(new Uint8Array(fs.readFileSync(path.join(dir, n + ".npy")))).data;
  return {
    meta: JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")),
    gb: new Uint8Array(fs.readFileSync(path.join(dir, "archive.gb"))),
    npy,
  };
};
const diffs = (off) => Array.from(off, Number).slice(1).map((x, k) => x - Number(off[k]));
const varint = (v) => { const o = []; while (v >= 128) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); return o; };
const gaps = (ids) => ids.flatMap((id, k) => varint(id - (k ? ids[k - 1] : -1) - 1));
const ids = (present, want) => { const o = []; present.forEach((p, i) => { if (!!p === want) o.push(i); }); return o; };

// The archive's segment length from its bytes: version 6 holds it after the flags byte, versions 5 and 2 use the coder's
// 16384, and version 7 wraps any of them (magic, 7, varint table id 1, then the inner archive from its version byte).
function archiveSegment(gb) {
  assert.equal(Buffer.from(gb.subarray(0, 4)).toString("latin1"), "ILGB");
  if (gb[4] === 7) { assert.equal(gb[5], 1); return archiveSegment(Buffer.concat([gb.subarray(0, 4), gb.subarray(6)])); }
  if (gb[4] === 5 || gb[4] === 2) return 16384;
  assert.equal(gb[4], 6);
  let v = 0, mul = 1, p = 14;
  for (;;) { const b = gb[p++]; v += (b & 127) * mul; mul *= 128; if (!(b & 128)) break; }
  return v;
}
// _tier_pick: the first tier (sorted by max bytes) that holds the input bytes
const tierSegment = (meta) => {   // size_tiers is null for an archive written without tiers
  const t = [...(meta.options.size_tiers ?? [])].sort((a, b) => a[0] - b[0]).find(([mx]) => meta.bytes <= mx);
  return t ? t[1].segment : null;
};

// Naive transliterations of the Python, the oracle for the property tests.
function naiveCuts(n, m, segment) {
  const cuts = [0];
  let a = 0;
  while (a < n) {
    let b = Math.min(n, a + segment);
    for (;;) {
      const ex = (b - a) + m.filter((x) => x >= a && x < b).length - segment;
      if (ex <= 0) break;
      b -= ex;
      if (b <= a) throw new Error("no progress"); // the Python loops forever here
    }
    cuts.push(b); a = b;
  }
  return cuts;
}
function naiveExpand(res, copies, total) {
  const out = []; let p = 0;
  for (const [i, j, L] of copies) {
    while (out.length < i) out.push(res[p++]);
    for (let t = 0; t < L; t++) out.push(out[j + t]);
  }
  while (out.length < total) out.push(res[p++]);
  assert.equal(p, res.length);
  return Int32Array.from(out);
}
function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32; }

test("constants agree with the detokenizer's", () => {
  assert.equal(MARKER, DETOK_MARKER); assert.equal(PAIR_BASE, DETOK_BASE); assert.equal(V_DEFAULT, 156032);
});
test("golden archives are present", () => assert.ok(goldens.length >= 1, "no test/golden-arch/<G>/meta.json"));

for (const G of goldens) {
  test(`${G}: vocabulary record equals dec_present, and every coding of it decodes alike`, () => {
    const { meta, gb, npy } = load(G);
    const want = npy("dec_present");
    const { fl, vraw } = headerOf(meta, gb);
    const got = vocabFromRaw(vraw, fl);
    assert.equal(got.length, 156032);
    assert.deepEqual(got, want);
    console.log(`${G}: flags ${fl} (${fl & 16 ? (fl & 32 ? "removed ids" : "kept ids") : "bitmap"}), ${got.reduce((a, b) => a + b, 0)} present`);
    // the three codings (compact._vocab_raws): MSB-first bitmap, kept-id gaps, removed-id gaps
    const bm = new Uint8Array(156032 / 8);
    want.forEach((p, i) => { if (p) bm[i >> 3] |= 128 >> (i & 7); });
    assert.deepEqual(vocabFromRaw(bm, 0), want);
    assert.deepEqual(vocabFromRaw(Uint8Array.from(gaps(ids(want, true))), 16), want);
    assert.deepEqual(vocabFromRaw(Uint8Array.from(gaps(ids(want, false))), 16 | 32), want);
  });

  test(`${G}: keep, markers and unzip_mk equal meta.mk`, () => {
    const { meta, gb } = load(G);
    const { copies, counts, mkp, marker } = headerOf(meta, gb);
    const total = counts.reduce((a, b) => a + b, 0);
    const offs = offsets(counts);
    const keep = keepFrom(copies, total);
    assert.equal(keep.length, total);
    assert.equal(keep.reduce((a, b) => a + b, 0), total - copies.reduce((a, c) => a + c[2], 0));
    const tok = markers(keep, offs);
    assert.equal(tok.length, counts.length);
    const ev = unzipMk(tok, mkp);
    assert.deepEqual(ev.map((m) => Array.from(m)), meta.mk);
    assert.deepEqual(eventMarkers(copies, counts, marker, mkp).map((m) => Array.from(m)), meta.mk);
    assert.equal(eventMarkers(copies, counts, null, mkp), null);
    // the marker sits before the first kept token after each removed span: token position minus the pairs before it
    tok.forEach((m, k) => m.forEach((r, x) => assert.equal(r - mkp.slice(0, x + 1).reduce((a, b) => a + b, 0), meta.mk[k][x])));
    console.log(`${G}: ${copies.length} copies, token markers ${JSON.stringify(tok.map((m) => Array.from(m)))}, event markers ${JSON.stringify(meta.mk)}`);
  });

  test(`${G}: derived segments equal zip_off, markers land on the right zip_ev rows`, () => {
    const { meta, gb, npy } = load(G);
    const segment = archiveSegment(gb);
    const fromOptions = tierSegment(meta);
    if (fromOptions !== null) assert.equal(segment, fromOptions, "archive bytes vs size tier");
    const nev = diffs(npy("dec_off"));
    const { copies, counts, mkp } = headerOf(meta, gb);
    const mk = unzipMk(markers(keepFrom(copies, counts.reduce((a, b) => a + b, 0)), offsets(counts)), mkp);
    const segs = deriveSegments(nev, mk, segment);
    const zipOff = Array.from(npy("zip_off"), Number);
    const zipEv = i32(npy("zip_ev")), decEv = i32(npy("dec_ev")), decOff = Array.from(npy("dec_off"), Number);
    // coded row boundaries per segment, in input order (every golden has its inputs back to back)
    let rows = 0;
    const bounds = [0];
    for (const s of segs) { rows += s.rows; bounds.push(rows); }
    assert.deepEqual(bounds, zipOff);
    assert.equal(zipEv.length, rows);
    let at = 0;
    for (const s of segs) {
      const coded = [];
      let mi = 0;
      for (let t = 0; t < s.b - s.a; t++) {
        while (mi < s.markers.length && s.markers[mi] === t) { coded.push(MARKER); mi++; }
        coded.push(decEv[decOff[s.input] + s.a + t]);
      }
      assert.equal(mi, s.markers.length);
      assert.deepEqual(Array.from(zipEv.subarray(at, at + s.rows)), coded, `rows of the segment at event ${s.a}`);
      at += s.rows;
    }
    assert.equal(zipEv.filter((x) => x === MARKER).length, mk.reduce((a, m) => a + m.length, 0));
    // no event was dropped or repeated
    assert.equal(segs.reduce((a, s) => a + s.b - s.a, 0), nev.reduce((a, b) => a + b, 0));
    console.log(`${G}: segment ${segment}, ${segs.length} segments, rows ${JSON.stringify(segs.map((s) => s.rows))}`);
  });

  test(`${G}: expandPairs(dec_ev) then expandCopies equals dec_tokens`, { skip: !fs.existsSync(PAIRS) && `no ${PAIRS}` }, () => {
    const { meta, gb, npy } = load(G);
    const pairs = parseNpy(new Uint8Array(fs.readFileSync(PAIRS))).data;
    const ev = i32(npy("dec_ev")), off = Array.from(npy("dec_off"), Number);
    const parts = [];
    for (let k = 0; k + 1 < off.length; k++) parts.push(expandPairs(ev.subarray(off[k], off[k + 1]), pairs));
    const R = Int32Array.from(parts.flatMap((p) => Array.from(p)));
    const { copies, counts } = headerOf(meta, gb);
    const total = counts.reduce((a, b) => a + b, 0);
    const need = total - copies.reduce((a, c) => a + c[2], 0);
    assert.equal(R.length, need, "residual length");
    const g = expandCopies(R, copies, total);
    assert.deepEqual(g, i32(npy("dec_tokens")));
    // a copy list with the wrong residual length is refused, in both directions
    assert.throws(() => expandCopies(R.subarray(1), copies, total), /GB (residual length mismatch|copy)/);
    assert.throws(() => expandCopies(Int32Array.from([...R, 7]), copies, total), /residual length mismatch/);
  });

  test(`${G}: checkCopies accepts the archive's copies and refuses damaged ones`, () => {
    const { meta, gb } = load(G);
    const { copies, counts } = headerOf(meta, gb);
    const total = counts.reduce((a, b) => a + b, 0);
    checkCopies(copies, total);
    checkCopies(copies.flat(), total); // flat form
    const bad = /bad dedup copies/;
    if (copies.length) {
      assert.throws(() => checkCopies(copies, total - 1), bad);                                // past total only if the last copy ends there
      const c = (f) => { const x = copies.map((r) => r.slice()); f(x); return x; };
      assert.throws(() => checkCopies(c((x) => { x[0][1] = x[0][0]; }), total), bad);          // j == i
      assert.throws(() => checkCopies(c((x) => { x[0][1] = -1; }), total), bad);              // j < 0
      assert.throws(() => checkCopies(c((x) => { x[0][2] = 0; }), total), bad);               // L < 1
      assert.throws(() => checkCopies(c((x) => { x[x.length - 1][2] += 1; }), total), bad);   // runs past total
      if (copies.length > 1) {
        assert.throws(() => checkCopies(c((x) => { x[1][0] = x[0][0] + x[0][2] - 1; }), total), bad); // overlaps the one before
        assert.throws(() => checkCopies(c((x) => x.reverse()), total), bad);                   // out of order
      }
    }
  });
}

// ------------------------------------------------------------------------------------------ hand-made vectors

test("vocabFromRaw: bitmap MSB first, kept list, removed list (small V, hand-derived)", () => {
  const V = 13;
  // present ids {0, 2, 3, 7, 8, 12}: bits 10110001 | 10001000 -> 0xb1 0x88 (pad bits ignored)
  const want = Uint8Array.from([1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1]);
  assert.deepEqual(vocabFromRaw(Uint8Array.from([0xb1, 0x88]), 0, V), want);
  assert.deepEqual(vocabFromRaw(Uint8Array.from([0xb1, 0x8f]), 0, V), want);
  assert.deepEqual(vocabFromRaw(Uint8Array.from([0xb1, 0x88, 0xff]), 0, V), want); // numpy drops the tail
  // kept ids as gaps: 0, 2, 3, 7, 8, 12 -> 0, 1, 0, 3, 0, 3
  assert.deepEqual(vocabFromRaw(Uint8Array.from([0, 1, 0, 3, 0, 3]), 16, V), want);
  // removed ids {1, 4, 5, 6, 9, 10, 11} -> gaps 1, 2, 0, 0, 2, 0, 0
  assert.deepEqual(vocabFromRaw(Uint8Array.from([1, 2, 0, 0, 2, 0, 0]), 16 | 32, V), want);
  // flag 32 alone is not a list: still a bitmap
  assert.deepEqual(vocabFromRaw(Uint8Array.from([0xb1, 0x88]), 32, V), want);
  assert.deepEqual(vocabFromRaw(new Uint8Array(0), 16, V), new Uint8Array(V));                  // kept list, none kept
  assert.deepEqual(vocabFromRaw(new Uint8Array(0), 16 | 32, V), new Uint8Array(V).fill(1));     // removed list, none removed
  // multi-byte gaps: 300 = 0xac 0x02
  const big = vocabFromRaw(Uint8Array.from([0xac, 0x02, 0]), 16, 1000);
  assert.deepEqual(ids(big, true), [300, 301]);
});

test("vocabFromRaw refuses what cannot be a record", () => {
  assert.throws(() => vocabFromRaw(Uint8Array.from([0xb1]), 0, 13), /shorter/);
  assert.throws(() => vocabFromRaw(Uint8Array.from([0, 12]), 16, 13), /outside the vocabulary/);   // id 13
  assert.throws(() => vocabFromRaw(Uint8Array.from([13]), 16 | 32, 13), /outside the vocabulary/);
  assert.throws(() => vocabFromRaw(Uint8Array.from([0x80]), 16, 13), /truncated/);
  assert.throws(() => vocabFromRaw(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f]), 16, 13), /too large/);
});

test("keepFrom and markers, hand-derived", () => {
  // copies cover [2, 4) and [6, 7) of 8 tokens
  const keep = keepFrom([[2, 0, 2], [6, 1, 1]], 8);
  assert.deepEqual(Array.from(keep), [1, 1, 0, 0, 1, 1, 0, 1]);
  assert.deepEqual(markers(keep, [0, 8]).map((m) => Array.from(m)), [[2, 4]]);
  // two inputs, [0, 3) and [3, 8): the first has a trailing removed token and no marker, the second starts removed
  assert.deepEqual(markers(keep, [0, 3, 8]).map((m) => Array.from(m)), [[], [0, 2]]);
  assert.deepEqual(markers(new Uint8Array(0), [0]).map((m) => Array.from(m)), []);
  assert.deepEqual(markers(new Uint8Array(0), [0, 0]).map((m) => Array.from(m)), [[]]);
  assert.deepEqual(Array.from(keepFrom([], 3)), [1, 1, 1]);
  assert.throws(() => markers(keep, [0, 9]), /offsets/);
  assert.throws(() => markers(keep, [1, 8]), /offsets/);
  assert.throws(() => keepFrom([[2, 0, 7]], 8), /bad dedup copies/);
});

test("unzipMk: running sum per input, record must be used up", () => {
  const mk = [Int32Array.from([10, 20, 30]), Int32Array.from([]), Int32Array.from([5, 9])];
  assert.deepEqual(unzipMk(mk, [1, 2, 3, 0, 4]).map((m) => Array.from(m)), [[9, 17, 24], [], [5, 5]]);
  assert.throws(() => unzipMk(mk, [1, 2, 3, 0]), /record length/);
  assert.throws(() => unzipMk(mk, [1, 2, 3, 0, 4, 0]), /record length/);
  assert.throws(() => unzipMk(mk, [1, 2, 30, 0, 4]), /out of range/);
  assert.throws(() => unzipMk(mk, [1, -2, 3, 0, 4]), /pair count/);
  assert.deepEqual(unzipMk([], []), []);
});

test("mkCuts: hand-derived, plain, and against the Python loop", () => {
  assert.deepEqual(mkCuts(0, [], 4), [0]);
  assert.deepEqual(mkCuts(0, null, 4), [0]);
  assert.deepEqual(mkCuts(10, null, 4), [0, 4, 8, 10]);
  assert.deepEqual(mkCuts(8, null, 4), [0, 4, 8]);
  assert.deepEqual(mkCuts(10, [], 4), [0, 4, 8, 10]);
  // markers before events 1 and 2, 4 positions per segment: [0,4) would hold 4 events + 2 markers, so b = 2 (2 + 1 <= 4);
  // [2,6) holds 4 + 1, so b = 5; then [5,9) and [9,10)
  assert.deepEqual(mkCuts(10, [1, 2], 4), [0, 2, 5, 9, 10]);
  assert.deepEqual(mkCuts(4, [0], 4), [0, 3, 4]);
  assert.deepEqual(mkCuts(3, [0], 4), [0, 3]);
  // G2's shape: 4174 events, segment 2048, one marker at 4115
  assert.deepEqual(mkCuts(4174, [4115], 2048), [0, 2048, 4096, 4174]);
  const rand = rng(7);
  let cases = 0;
  for (let r = 0; r < 400; r++) {
    const seg = 2 + Math.floor(rand() * 30), n = Math.floor(rand() * 400);
    const k = n ? Math.floor(rand() * Math.min(n, 3 * Math.max(1, n / seg))) : 0;
    const m = Array.from({ length: k }, () => Math.floor(rand() * n)).sort((a, b) => a - b);
    let want;
    try { want = naiveCuts(n, m, seg); } catch { continue; }
    if (want.length > n + 2) continue;
    assert.deepEqual(mkCuts(n, Int32Array.from(m), seg), want, `n=${n} seg=${seg} m=${m}`);
    // every segment fits, and the markers are all inside some segment
    const segs = deriveSegments([n], [Int32Array.from(m)], seg);
    assert.ok(segs.every((s) => s.rows <= seg));
    assert.equal(segs.reduce((a, s) => a + s.markers.length, 0), m.length);
    cases++;
  }
  assert.ok(cases > 300, `only ${cases} property cases`);
});

test("mkCuts and deriveSegments refuse what the reference cannot decode", () => {
  assert.throws(() => mkCuts(10, [3, 2], 4), /outside its input/);   // unsorted
  assert.throws(() => mkCuts(10, [10], 4), /outside its input/);     // marker with no event after it
  assert.throws(() => mkCuts(10, [-1], 4), /outside its input/);
  assert.throws(() => mkCuts(10, [5, 5, 5, 5], 4), /too dense/);     // the reference never leaves its loop here
  assert.throws(() => mkCuts(10, null, 0), /segment/);
  assert.throws(() => mkCuts(-1, null, 4), /event count/);
  assert.throws(() => deriveSegments([5, 5], [Int32Array.from([1])], 4), /different number/);
});

test("deriveSegments: per-segment markers are relative; several inputs; no markers", () => {
  const s = deriveSegments([10, 0, 6], [Int32Array.from([1, 2]), new Int32Array(0), Int32Array.from([5])], 4);
  assert.deepEqual(s.map((x) => [x.input, x.a, x.b, Array.from(x.markers), x.rows]), [
    [0, 0, 2, [1], 3], [0, 2, 5, [0], 4], [0, 5, 9, [], 4], [0, 9, 10, [], 1], [2, 0, 4, [], 4], [2, 4, 6, [1], 3],
  ]);
  const p = deriveSegments([5, 0, 4], null, 4);
  assert.deepEqual(p.map((x) => [x.input, x.a, x.b, x.rows]), [[0, 0, 4, 4], [0, 4, 5, 1], [2, 0, 4, 4]]);
  assert.ok(p.every((x) => x.markers.length === 0));
});

test("expandPairs, hand-made", () => {
  const pairs = Int32Array.from([10, 11, 20, 21, 30, 31]);
  assert.deepEqual(Array.from(expandPairs([5, PAIR_BASE + 1, 7, PAIR_BASE, PAIR_BASE + 2], pairs)), [5, 20, 21, 7, 10, 11, 30, 31]);
  assert.deepEqual(Array.from(expandPairs(Int32Array.from([1, 2, 151935]), pairs)), [1, 2, 151935]);
  assert.deepEqual(Array.from(expandPairs([], pairs)), []);
  const e = Int32Array.from([1, 2]); const o = expandPairs(e, pairs); o[0] = 9; assert.equal(e[0], 1); // a copy
  assert.throws(() => expandPairs([PAIR_BASE + 3], pairs), /outside the dictionary/);
  assert.throws(() => expandPairs([-1], pairs), /event id/);
  assert.throws(() => expandPairs([1], Int32Array.from([1, 2, 3])), /pair dictionary/);
});

test("expandCopies: overlapping sources repeat with period i - j", () => {
  assert.deepEqual(Array.from(expandCopies([1, 2, 3], [[3, 2, 5]], 8)), [1, 2, 3, 3, 3, 3, 3, 3]);   // d = 1
  assert.deepEqual(Array.from(expandCopies([1, 2], [[2, 0, 5]], 7)), [1, 2, 1, 2, 1, 2, 1]);          // d = 2
  assert.deepEqual(Array.from(expandCopies([1, 2, 3, 4, 8, 9], [[4, 1, 3], [9, 0, 2]], 11)), [1, 2, 3, 4, 2, 3, 4, 8, 9, 1, 2]); // no overlap
});

test("expandCopies against the token-by-token reference, 300 random lists", () => {
  const rand = rng(11);
  for (let r = 0; r < 300; r++) {
    const copies = [];
    let at = 0, resLen = 0;
    const nc = Math.floor(rand() * 6);
    for (let c = 0; c < nc; c++) {
      const gap = Math.floor(rand() * 20) + (at === 0 ? 1 : 0);
      const i = at + gap, j = Math.floor(rand() * i), L = 1 + Math.floor(rand() * 40);
      copies.push([i, j, L]); resLen += gap; at = i + L;
    }
    const tail = Math.floor(rand() * 10);
    resLen += tail;
    const total = at + tail;
    const R = Int32Array.from({ length: resLen }, () => 1 + Math.floor(rand() * 100000));
    checkCopies(copies, total);
    assert.deepEqual(expandCopies(R, copies, total), naiveExpand(R, copies, total), JSON.stringify(copies));
    assert.deepEqual(expandCopies(R, copies.flat(), total), naiveExpand(R, copies, total));
    const keep = keepFrom(copies, total);
    assert.equal(keep.reduce((a, b) => a + b, 0), resLen);
  }
});

test("expandCopies refuses damaged copies and mismatched residuals", () => {
  const R = [1, 2, 3];
  assert.throws(() => expandCopies(R, [[3, 3, 2]], 5), /bad GB copy/);   // source not before target
  assert.throws(() => expandCopies(R, [[3, -1, 2]], 5), /bad GB copy/);
  assert.throws(() => expandCopies(R, [[3, 0, 3]], 5), /bad GB copy/);   // runs past total
  assert.throws(() => expandCopies(R, [[5, 0, 1]], 6), /bad GB copy/);   // asks for more residual than there is
  assert.throws(() => expandCopies(R, [[2, 0, 1], [2, 0, 1]], 5), /bad GB copy/); // target before the end of the last
  assert.throws(() => expandCopies(R, [[3, 0, 2]], 6), /residual length mismatch/);
  assert.throws(() => expandCopies([1, 2], [], 3), /residual length mismatch/);
  assert.deepEqual(Array.from(expandCopies([], [], 0)), []);
  assert.throws(() => expandCopies(R, [[3, 0, 2]], 2 ** 31), /token total/);
  assert.throws(() => expandCopies(R, BigInt64Array.from([3n, 0n, 2n]), 5), /Numbers/);
  assert.throws(() => expandCopies(R, [[3, 0, 2 ** 60]], 5), /bad GB copy/);                  // unsafe integer
});

test("checkCopies, hand-made", () => {
  checkCopies([], 0);
  checkCopies([[1, 0, 1]], 2);
  checkCopies([[3, 1, 2], [5, 0, 4]], 9);                 // adjacent targets are fine
  const bad = /bad dedup copies/;
  assert.throws(() => checkCopies([[1, 0, 1]], 1), bad);
  assert.throws(() => checkCopies([[3, 1, 2], [4, 0, 4]], 9), bad);
  assert.throws(() => checkCopies([[3, 1, 2], [2, 0, 1]], 9), bad);
  assert.throws(() => checkCopies([[1.5, 0, 1]], 9), bad);
  assert.throws(() => checkCopies([[1, 0]], 9), /copy list/);
  assert.throws(() => checkCopies([1, 0, 1, 2], 9), /copy list/);
  assert.throws(() => checkCopies(null, 9), /copies/);
});
