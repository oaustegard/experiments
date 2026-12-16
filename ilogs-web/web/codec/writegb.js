// The GB archive writer, zip side (DESIGN-3.md 2.2 rows 14-16, 2.6; unit W1). Reference: archive/compact.py `to_compact`
// (209-302), gb.py:324 (mixture wrapper) and gb.py:357 (tier wrapper).
//
//   writeGB(parts, { lzma = storedLzma2 }) -> Uint8Array   the archive: "ILGB" | version | fingerprint | flags | ...
//   storedLzma2(raw, props)                                a raw LZMA2 stream of uncompressed chunks and the end marker
//   chooseBlock(parts, lzma)                               the block choice alone: { z, vf, blk } (z: the LZMA2 block)
//
// Layout written: the compact one (version 5), wrapped in version 6 when parts.segment is set and in version 7 when
// parts.nmix is true (wrapper order as gb.py: 7 outside 6). The version-2 layout (frames of 32 MiB or more) is NOT written:
// it needs xz streams for the typed fields and a body per input; writeGB throws for parts.layout === "v2".
//
// opts.lzma(raw, props) -> Uint8Array: a raw LZMA2 stream with its end marker for `raw`, props = [lc, lp, pb] (compact.py
// `_lzp`: preset 9|extreme, dict_size = min(2^26, max(4096, next power of two >= len)), empty raw -> empty). The writer
// tries props (1,0,0), (0,0,0), (1,0,2) for blocks of at most 256 KiB, else (1,0,2), and keeps the shortest (first on a tie).
//
// parts (the shape parseGB gives for a compact archive, where the writer needs more than that):
//   fl           flags byte as the coder sets them: 1 vocabulary record, 2 marker, 8 packed vocabulary, 64 pairs, 128 fields
//                (4 = gains is refused). Bits 16 and 32 (vocabulary coding) are set by the writer's choice.
//   fingerprint  hex string, default FINGERPRINT
//   marker       the splice marker id written when fl & 2 (default MARKER)
//   vocab        when fl & 1: Map flagBits(0 | 16 | 48) -> raw record (zipside.vocabRaws), every coding to try; or
//                vraw: Uint8Array, one record already coded as the flags in fl say (what parseGB gives)
//   pr           when fl & 64: either { head: Uint8Array } (pairs.pairRecordHead: mode 1, seg, rule, sha8, varint n), or the
//                parsed form { mode: 1, segId, ruleId, sha8 (hex), n } / { mode: 2, segId, ruleId, n, pairs: Int32Array(2n) }
//   mkp          when fl & 64: marker pair counts (array of numbers)
//   fside        when fl & 128: the typed-field blob with payloads behind 0x00 (fieldsenc `side`, parseGB's fside)
//   m_far, m_near  copy parse thresholds (48, 128 for the coder)
//   copies       rows [i, j, L] (dedupParse)
//   inputs       [{ count, nev, hoist (byte, default 1), segments: [{ bits, payload }] }]  model-coded (body mode 0), or
//                [{ count, nev, hoist, body: Uint8Array }]  an explicit version-2 body kept whole (mode 1)
//   segment      null | 16..16384: the tier's segment length (wrapper version 6)
//   nmix         true: the mixture was kept (wrapper version 7, table 1)
import { encodeVarint, readVarint, FINGERPRINT, MARKER, NMIX_TABLE } from "./container.js";
import { copyColumns } from "./zipside.js";

export const PROPS = [[1, 0, 0], [0, 0, 0], [1, 0, 2]]; // compact.py:86
export const TRY_MAX = 256 << 10;                        // compact.py:87
const CHUNK = 1 << 16;

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const vb = (b) => concat([encodeVarint(b.length), b]);

export function storedLzma2(raw) {
  if (!raw.length) return new Uint8Array(0);
  const out = [];
  for (let p = 0; p < raw.length; p += CHUNK) {
    const n = Math.min(CHUNK, raw.length - p);
    out.push(Uint8Array.of(p === 0 ? 1 : 2, (n - 1) >> 8, (n - 1) & 255), raw.subarray(p, p + n)); // 1: dictionary reset
  }
  out.push(Uint8Array.of(0));
  return concat(out);
}

function sideKinds(side) { // gb_fields blob -> [{ kb, ph, raw }]; raw without its 0x00 prefix
  const out = [];
  let [nk, p] = readVarint(side, 0);
  for (let i = 0; i < nk; i++) {
    const kb = side[p++];
    let L;
    [L, p] = readVarint(side, p); const ph = side.subarray(p, p + L); p += L;
    [L, p] = readVarint(side, p); const pay = side.subarray(p, p + L); p += L;
    if (pay[0] !== 0) throw new RangeError("writeGB: field payloads must be 0x00 + raw bytes");
    out.push({ kb, ph, raw: pay.subarray(1) });
  }
  if (p !== side.length) throw new RangeError("writeGB: bad typed-field blob");
  return out;
}

function pairParts(pr) { // -> { head, list: raw varints of a mode-2 dictionary or null }
  if (pr.head) return { head: pr.head, list: null };
  const idb = Uint8Array.of(pr.mode, pr.segId, pr.ruleId);
  if (pr.mode === 1) {
    const sha = typeof pr.sha8 === "string" ? Uint8Array.from(pr.sha8.match(/../g), (h) => parseInt(h, 16)) : pr.sha8;
    return { head: concat([idb, sha, encodeVarint(pr.n)]), list: null };
  }
  if (pr.mode === 2) return { head: concat([idb, encodeVarint(pr.n)]), list: concat(Array.from(pr.pairs, (v) => encodeVarint(v))) };
  throw new RangeError("writeGB: pair dictionary mode");
}

function build(parts) {
  const fl = parts.fl;
  if (parts.layout === "v2") throw new RangeError("writeGB: the version-2 layout is not written (compact layout only)");
  if (fl & 4) throw new RangeError("writeGB: archives with gains are not written");
  const blk = [];
  let pair = null;
  if (fl & 64) {
    pair = pairParts(parts.pr);
    if (pair.list) blk.push(vb(pair.list));
    blk.push(vb(concat((parts.mkp ?? []).map((v) => encodeVarint(v)))));
  }
  if (fl & 128) {
    const kinds = sideKinds(parts.fside);
    blk.push(encodeVarint(kinds.length));
    for (const k of kinds) blk.push(Uint8Array.of(k.kb), vb(k.ph), vb(k.raw));
  }
  const cols = copyColumns(parts.copies ?? []);
  blk.push(vb(cols.gap), vb(cols.dist), vb(cols.len));
  const tail = [], pay = [];
  for (const x of parts.inputs) {
    const hoist = x.hoist ?? 1;
    blk.push(encodeVarint(x.count), encodeVarint(x.nev), Uint8Array.of(hoist));
    if (x.body) { blk.push(Uint8Array.of(1)); tail.push(encodeVarint(x.body.length)); pay.push(x.body); }
    else {
      blk.push(Uint8Array.of(0));
      for (const s of x.segments) { tail.push(encodeVarint(s.bits)); pay.push(s.payload); }
    }
  }
  return { blk: concat([...blk, ...tail]), pay: concat(pay), pair };
}

// compact.py:285-296: vocabulary coding x LZMA settings, the smallest block
export function chooseBlock(parts, lzma = storedLzma2) {
  const fl = parts.fl, { blk } = build(parts);
  const run = (raw, props) => (raw.length ? lzma(raw, props) : new Uint8Array(0));
  let vr = null;
  if (fl & 1) {
    if (parts.vocab) vr = new Map(parts.vocab);
    else if (parts.vraw) vr = new Map([[fl & 48, parts.vraw]]);
    else throw new RangeError("writeGB: flag 1 needs parts.vocab or parts.vraw");
    if (vr.size > 1 && blk.length > TRY_MAX) {
      let bestK = null, bestL = Infinity;
      for (const [f, raw] of vr) { const l = run(raw, [1, 0, 2]).length; if (l < bestL) { bestL = l; bestK = f; } }
      vr = new Map([[bestK, vr.get(bestK)]]);
    }
  }
  let best = null;
  for (const [vf, raw] of vr ?? [[null, null]]) {
    const full = raw !== null ? concat([vb(raw), blk]) : blk;
    for (const props of full.length <= TRY_MAX ? PROPS : [PROPS[2]]) {
      const z = run(full, props);
      if (best === null || z.length < best.z.length) best = { z, vf, blk: full };
    }
  }
  return best;
}

export function writeGB(parts, opts = {}) {
  const lzma = opts.lzma ?? storedLzma2;
  const fl = parts.fl;
  const { pay, pair } = build(parts);
  const { z, vf } = chooseBlock(parts, lzma);
  const fp = Uint8Array.from((parts.fingerprint ?? FINGERPRINT).match(/../g), (h) => parseInt(h, 16));
  const fl2 = fl & 1 ? (fl & ~48) | vf : fl;
  const body = [];
  if (fl & 2) body.push(encodeVarint(parts.marker ?? MARKER));
  if (pair) body.push(pair.head);
  body.push(encodeVarint(parts.m_far), encodeVarint(parts.m_near), encodeVarint(parts.inputs.length), vb(z), pay);
  const magic = Uint8Array.of(0x49, 0x4c, 0x47, 0x42);
  const rest = concat([fp, Uint8Array.of(fl2), ...body]); // from offset 5 (after the version byte)
  let out = concat([magic, Uint8Array.of(5), rest]);
  if (parts.segment != null) {
    if (!(parts.segment >= 16 && parts.segment <= 16384)) throw new RangeError("writeGB: tier segment outside 16 .. 16384");
    out = concat([out.subarray(0, 4), Uint8Array.of(6), out.subarray(5, 14), encodeVarint(parts.segment), out.subarray(14)]); // gb.py:357
  }
  if (parts.nmix) out = concat([out.subarray(0, 4), Uint8Array.of(7), encodeVarint(NMIX_TABLE), out.subarray(4)]);            // gb.py:324
  return out;
}
