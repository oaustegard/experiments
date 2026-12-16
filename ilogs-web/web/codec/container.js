// ilogs containers, read side (DESIGN-2.md 1.1-1.3, 1.5; unit U3). Plain ES module, no DOM or GPU.
//
//   parseFile(bytes)          ILGZ file (api.py:11-24, 833-873)      -> { format, coderId, frames: [{ mode, rawLen, crc, payload }] }
//   parseModelPayload(p)      model frame payload (api.py:729-733)   -> { weightsSha8, tokenizerSha8, env, gb }
//   parseGB(gb, opts)         GB archive: version 7 / 6 / 5 (gb.py:624-649, compact.py `read`) or 2 (gb.py:569-621)
//   parseBody(body, segment)  one input's coder body (vllm_coder.py:1216-1249): version 2 inputs and compact mode 1
//   checkFrame(frame, bytes)  length and CRC32 of a decoded frame (api.py:919-921)
//
// Everything is parsed into plain Numbers, arrays and views of the input; nothing is decoded beyond the one LZMA2 block
// of a compact archive and the LZMA2 records of a version-2 one (its xz field payloads are left to fields.js). Values reach
// 2^34 (`bits`), so varints are built by multiplication, never `<<`. Every length, flag and count is checked: a reader that
// runs past the end, leaves bytes over, or meets a version or mode it does not know throws FormatError.
import { lzma2Decode } from "./lzma2.js";
import { crc32 } from "./crc32.js";

export { crc32 };

export class FormatError extends Error {
  constructor(msg) { super(msg); this.name = "FormatError"; }
}

export const FORMAT = 4;
export const MODE = Object.freeze({ MODEL: 0, STORED: 2, LZMA2: 3, MODEL_PUA: 4 });
export const FRAME_MAX = 2 ** 30; // api.py:91: raw bytes per frame
// The constants of ilogs-gpu-v21.1 (DESIGN-2.md 1.5): the frame's two hashes, the coder fingerprint, the splice marker.
export const WEIGHTS_SHA8 = "034f5cc8c83be1b2";
export const TOKENIZER_SHA8 = "c0382117ea329cdf";
export const FINGERPRINT = "c58980362f1a75c3";
export const MARKER = 151669;
export const SEGMENT_MAX = 16384; // the coder's own segment length; a tier archive carries a shorter one (16 .. 16384)
export const NMIX_TABLE = 1; // the only mixture table a version-7 archive may name (ngram_mix.py:47-51)
export const PAIR_SEGS = ["tokens", "events"]; // pairs.py:43, index = the record's byte
export const PAIR_RULES = ["file", "a", "mean", "c1"]; // pairs.py:42

const MODES = new Set([MODE.MODEL, MODE.STORED, MODE.LZMA2, MODE.MODEL_PUA]);
const BODY_MAGIC = [0x4c, 0x50, 0x56, 0x31]; // "LPV1": vllm_coder.MAGIC, the coder container of one input
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

// ---------------------------------------------------------------------------------------------------- bytes
function asU8(b) {
  if (b instanceof Uint8Array) return b.constructor === Uint8Array ? b : new Uint8Array(b.buffer, b.byteOffset, b.length);
  if (b instanceof ArrayBuffer) return new Uint8Array(b);
  if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  throw new TypeError("container: expected a Uint8Array or ArrayBuffer");
}

export function hex(b) {
  let s = "";
  for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16);
  return s;
}

function concat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const isMagic = (b, m) => b.length >= 4 && b[0] === m.charCodeAt(0) && b[1] === m.charCodeAt(1) && b[2] === m.charCodeAt(2) && b[3] === m.charCodeAt(3);

// Little-endian base-128, as api.py:611-631. Longer than 10 bytes, or above 2^53 - 1, is refused (Python's int would go on;
// no field of a real archive comes near).
export function encodeVarint(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("varint: not a non-negative safe integer: " + n);
  const out = [];
  while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
  out.push(n);
  return Uint8Array.from(out);
}

class Reader {
  constructor(b, p, what) { this.b = b; this.p = p; this.what = what; }
  get left() { return this.b.length - this.p; }
  trunc() { throw new FormatError(`truncated ${this.what}`); }
  u8() {
    if (this.p >= this.b.length) this.trunc();
    return this.b[this.p++];
  }
  varint() {
    const b = this.b;
    let v = 0, m = 1;
    for (let i = 0; i < 10; i++) {
      if (this.p >= b.length) this.trunc();
      const c = b[this.p++];
      v += (c & 127) * m;
      if (!(c & 128)) {
        if (v > MAX_SAFE) break;
        return v;
      }
      m *= 128;
    }
    throw new FormatError(`corrupted ${this.what} (varint)`);
  }
  bytes(n) {
    if (n > this.left) this.trunc();
    const s = this.b.subarray(this.p, this.p + n);
    this.p += n;
    return s;
  }
  vbytes() { return this.bytes(this.varint()); } // varint length + bytes (compact._rv)
}

// [value, next position] of the varint at b[pos]
export function readVarint(b, pos = 0) {
  const r = new Reader(asU8(b), pos, "varint");
  const v = r.varint();
  return [v, r.p];
}

// every varint of a byte string (dedup._varints, pairs._read_varints)
function varintList(b, what) {
  const out = [];
  let v = 0, m = 1, run = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    v += (c & 127) * m;
    if (c < 128) {
      if (v > MAX_SAFE) throw new FormatError(`corrupted ${what} (varint)`);
      out.push(v); v = 0; m = 1; run = 0;
    } else {
      m *= 128;
      if (++run >= 10) throw new FormatError(`corrupted ${what} (varint)`);
    }
  }
  if (run) throw new FormatError(`corrupted ${what} (truncated varint)`);
  return out;
}

// ---------------------------------------------------------------------------------------------------- the file
export function parseFile(bytes) {
  const b = asU8(bytes);
  if (b.length < 6 || !isMagic(b, "ILGZ")) throw new FormatError("not an ilogs archive");
  const format = b[4];
  if (format !== FORMAT) {
    throw new FormatError(`ilogs archive format ${format}; this reader handles format ${FORMAT}` +
      (format > FORMAT ? " (upgrade)" : " (written by an unreleased research build of ilogs)"));
  }
  const coderId = b[5];
  if (coderId !== 0 && coderId !== 1) {
    throw new FormatError(coderId === 2 ? "coder id 2 (ilogs-gpu-v21-long-window) is not supported"
      : coderId === 255 ? "a named research coder is not supported"
        : `unknown coder id ${coderId} (a newer ilogs?)`);
  }
  const r = new Reader(b, 6, "ilogs archive");
  const frames = [];
  while (r.left > 0) { // like api._frames: frames to the end of the file
    const mode = r.u8();
    if (!MODES.has(mode)) throw new FormatError(`unknown frame mode ${mode} (a newer ilogs?)`);
    const rawLen = r.varint();
    if (rawLen > FRAME_MAX) throw new FormatError("corrupted ilogs archive (frame length)");
    const c = r.bytes(4);
    const crc = (c[0] | (c[1] << 8) | (c[2] << 16) | (c[3] << 24)) >>> 0;
    const payload = r.vbytes();
    if ((mode === MODE.MODEL || mode === MODE.MODEL_PUA) && coderId === 0) {
      throw new FormatError("corrupted ilogs archive (model frame without a coder)");
    }
    frames.push({ mode, rawLen, crc, payload });
  }
  return { format, coderId, frames };
}

// api._meta and the reserved varint of api._decode: weights sha8, tokenizer sha8, writer environment, 0, GB archive
export function parseModelPayload(payload) {
  const p = asU8(payload);
  const r = new Reader(p, 0, "model frame");
  const weightsSha8 = hex(r.bytes(8));
  const tokenizerSha8 = hex(r.bytes(8));
  const e = r.vbytes();
  let env = "";
  for (let i = 0; i < e.length; i++) env += e[i] < 128 ? String.fromCharCode(e[i]) : "�"; // ascii, errors="replace"
  if (r.varint() !== 0) throw new FormatError("corrupted ilogs archive (reserved field)");
  return { weightsSha8, tokenizerSha8, env, gb: p.subarray(r.p) };
}

// api.py:919-921. Returns the bytes; throws when the length or the CRC32 differ.
export function checkFrame(frame, decoded) {
  const d = asU8(decoded);
  if (d.length !== frame.rawLen || crc32(d) !== frame.crc) {
    throw new FormatError("ilogs archive check failed (length or CRC32 of the decoded data)");
  }
  return d;
}

// ---------------------------------------------------------------------------------------------------- GB archive
// The offset after an LZMA2 stream's end marker (walks the chunk headers as lzma2.js does). dedup._unlz insists that the
// stream ends exactly where its bytes end, which lzma2Decode does not report.
function lzma2End(b) {
  let p = 0;
  for (;;) {
    if (p >= b.length) throw new Error("missing end marker");
    const c = b[p];
    if (c === 0) return p + 1;
    if (c === 1 || c === 2) {
      if (p + 3 > b.length) throw new Error("truncated chunk header");
      p += 3 + ((b[p + 1] << 8) | b[p + 2]) + 1;
    } else if (c >= 0x80) {
      const hl = c >= 0xc0 ? 6 : 5;
      if (p + hl > b.length) throw new Error("truncated chunk header");
      p += hl + ((b[p + 3] << 8) | b[p + 4]) + 1;
    } else throw new Error("bad control byte " + c);
    if (p > b.length) throw new Error("truncated chunk");
  }
}

// dedup._unlz (dedup.py:129-139): one raw LZMA2 stream that ends exactly where its bytes end. The error names the stream
// (`what`) and the layout it came from.
function unlz(z, what = "LZMA2 block", archive = "compact archive") {
  if (z.length === 0) return new Uint8Array(0);
  try {
    if (lzma2End(z) !== z.length) throw new Error("bytes after the end marker");
    return lzma2Decode(z);
  } catch (e) {
    throw new FormatError(`bad ${archive} (${what}: ${e.message})`);
  }
}

// dedup.check_copies (dedup.py:77-85): rows [i, j, L] fit an input of `total` tokens
export function checkCopies(copies, total) {
  let prevEnd = 0;
  for (let k = 0; k < copies.length; k++) {
    const [i, j, L] = copies[k];
    if (j < 0 || j >= i || L < 1 || i < prevEnd || i + L > total) throw new FormatError("bad dedup copies");
    prevEnd = i + L;
  }
}

function readPairRecord(r, fl) {
  if (!(fl & 64)) return null;
  const mode = r.u8(), segId = r.u8(), ruleId = r.u8();
  if (segId >= PAIR_SEGS.length) throw new FormatError(`unknown pair record segment unit ${segId}`);
  if (ruleId >= PAIR_RULES.length) throw new FormatError(`unknown pair record rule ${ruleId}`);
  const pr = { mode, seg: PAIR_SEGS[segId], rule: PAIR_RULES[ruleId], segId, ruleId, sha8: null, n: 0, pairs: null };
  if (mode === 1) { pr.sha8 = hex(r.bytes(8)); pr.n = r.varint(); }
  else if (mode === 2) pr.n = r.varint();
  else throw new FormatError(`unknown pair dictionary mode ${mode}`);
  return pr;
}

// a mode-2 record's dictionary: the varints of `raw` as n rows of two ids (compact.py:340, pairs.py:491)
function readPairList(raw, pr) {
  const list = varintList(raw, "pair list");
  if (list.length !== 2 * pr.n) throw new FormatError("bad pair record (pair list length)");
  pr.pairs = new Int32Array(list.length);
  for (let i = 0; i < list.length; i++) {
    if (list[i] > 0x7fffffff) throw new FormatError("bad pair record (id)");
    pr.pairs[i] = list[i];
  }
}

// the three varint columns of the copy list (gap since the previous copy's end, distance, length), as byte strings ->
// rows [i, i - distance, length] (compact.py:355-360; dedup.py:191-194 gives the same rows)
function readCopies(cols) {
  const [g, d, L] = cols.map((c) => varintList(c, "copy columns"));
  if (!(g.length === d.length && d.length === L.length)) throw new FormatError("bad copy columns");
  const copies = [];
  let i = 0;
  for (let k = 0; k < g.length; k++) {
    i += g[k] + (k ? L[k - 1] : 0);
    if (i > MAX_SAFE) throw new FormatError("bad copy columns");
    copies.push([i, i - d[k], L[k]]);
  }
  return copies;
}

function readMarker(r) {
  const marker = r.varint();
  if (marker !== MARKER) throw new FormatError(`splice marker id ${marker} is not ${MARKER}`);
  return marker;
}

// compact.read for a version-5 archive `blob` ("ILGB", 5, fp[8], flags, ...). opts.segCounts(k, compact) -> the number of
// range-coded segments of input k, needed only when two or more inputs are coded by the model (the count comes from the
// coder's cuts, which depend on the markers; the caller derives them from the compact fields read so far).
function readCompact(blob, opts) {
  const fl = blob[13];
  const r = new Reader(blob, 14, "GB archive");
  const R = { fl, marker: null, pr: null, pseg: null, prule: null, mkp: null, fside: null, vraw: null };
  if (fl & 4) throw new FormatError("GB archive with per-archive gains (flag 4) is not supported");
  if (fl & 2) R.marker = readMarker(r);
  const pr = readPairRecord(r, fl);
  if (pr) { R.pr = pr; R.pseg = pr.seg; R.prule = pr.rule; }
  R.m_far = r.varint();
  R.m_near = r.varint();
  const n = r.varint();
  const blk = unlz(r.vbytes());
  const payloadStart = r.p;
  const q = new Reader(blk, 0, "compact block");
  if (fl & 1) R.vraw = q.vbytes();
  if (fl & 64) {
    if (pr.mode === 2) readPairList(q.vbytes(), pr);
    R.mkp = varintList(q.vbytes(), "marker pair counts");
  }
  if (fl & 128) { // the side blob as gb_fields reads it: every payload behind a 0x00 byte (compact.py:343-351)
    const nk = q.varint();
    const parts = [encodeVarint(nk)];
    for (let k = 0; k < nk; k++) {
      const kb = q.u8();
      const ph = q.vbytes();
      const raw = q.vbytes();
      parts.push(Uint8Array.of(kb), encodeVarint(ph.length), ph, encodeVarint(raw.length + 1), Uint8Array.of(0), raw);
    }
    R.fside = concat(...parts);
  }
  R.copies = readCopies([q.vbytes(), q.vbytes(), q.vbytes()]);
  const inputs = [];
  R.counts = [];
  for (let k = 0; k < n; k++) {
    const count = q.varint(), nev = q.varint();
    const hoist = q.u8(); // the coder's `hoist` option is 1 (part of the fingerprint): a hoist byte per input
    const mode = q.u8();
    if (mode !== 0 && mode !== 1) throw new FormatError("bad compact body mode");
    R.counts.push(count);
    inputs.push({ count, nev, hoist, mode, segments: null, body: null });
  }
  R.inputs = inputs;
  if (fl & 8 && !(fl & 1)) throw new FormatError("packed vocabulary without a bitmap");
  let total = 0;
  for (const c of R.counts) total += c;
  checkCopies(R.copies, total);

  // the tail of the block: per input in order, mode 0: one varint `bits` per segment; mode 1: the varint length of an explicit body
  const zero = inputs.filter((x) => x.mode === 0).length;
  let inferred = null;
  if (!opts.segCounts && zero === 1) { // one model-coded input takes every varint the others leave
    let T = 0;
    for (let i = q.p; i < blk.length; i++) T += blk[i] < 128;
    inferred = T - (inputs.length - 1);
    if (inferred < 0) throw new FormatError("truncated compact block");
  } else if (!opts.segCounts && zero > 1) {
    throw new FormatError(`${zero} inputs are coded by the model: pass opts.segCounts, their segment counts follow from the coder's cuts`);
  }
  let pp = payloadStart;
  for (let k = 0; k < n; k++) {
    const x = inputs[k];
    if (x.mode === 1) {
      const L = q.varint();
      if (L > blob.length - pp) throw new FormatError("truncated GB archive");
      x.body = blob.subarray(pp, pp + L); pp += L;
      continue;
    }
    const ns = opts.segCounts ? opts.segCounts(k, R) : inferred;
    if (!Number.isSafeInteger(ns) || ns < 0) throw new FormatError("bad segment count");
    x.segments = [];
    for (let s = 0; s < ns; s++) {
      const bits = q.varint();
      const nb = Math.floor(bits / 8);
      if (nb > blob.length - pp) throw new FormatError("truncated GB archive");
      x.segments.push({ bits, padding: bits % 8, payload: blob.subarray(pp, pp + nb) });
      pp += nb;
    }
  }
  if (q.p !== blk.length || pp !== blob.length) throw new FormatError("bad compact archive (trailing data)");
  return R;
}

// One input's coder body (vllm_coder.decompress_tokens_many, vllm_coder.py:1216-1249, for the default coder: a hoist byte, frame2,
// no per-input copies), as a version-2 archive carries it and compact mode 1 stores it whole: varint nev, hoist byte, varint r,
// then per segment [varint n] varint bits + payload. r != 0: the segments are uniform cuts of the r - 1 residual events, their
// lengths implied; r = 0: each carries its own n. -> { nev, hoist, segs: [{ n, data, padding }] }
export function parseBody(body, segment = SEGMENT_MAX) {
  const r = new Reader(asU8(body), 0, "coder body");
  const nev = r.varint(), hoist = r.u8();
  const total = r.varint();
  const nseg = total ? Math.ceil((total - 1) / segment) : null; // segments the implied lengths account for
  const segs = [];
  while (r.left > 0) {
    if (nseg !== null && segs.length >= nseg) throw new FormatError("trailing data in coder body");
    const n = nseg !== null ? Math.min(segment, total - 1 - segs.length * segment) : r.varint();
    const bits = r.varint();
    segs.push({ n, data: r.bytes(Math.floor(bits / 8)), padding: bits % 8 });
  }
  return { nev, hoist, segs };
}

// gb._read_v2 (gb.py:569-621) for a version-2 archive `blob` ("ILGB", 2, fp[8], flags, ...), the layout the compact one transcodes
// (compact.py:150-178). Every side stream is a length-prefixed record of its own: the vocabulary, the pair lists and each of the
// three copy columns are raw LZMA2 streams (dedup._lz), the typed-field blob keeps its xz payloads (fields.js unwraps them), and
// each input's coder body comes whole, so every input is a compact "mode 1" input: { count, nev, hoist, mode: 1, body }.
function readV2(blob) {
  const fl = blob[13];
  const r = new Reader(blob, 14, "GB archive");
  const R = { fl, marker: null, pr: null, pseg: null, prule: null, mkp: null, fside: null, vraw: null };
  if (fl & 4) throw new FormatError("GB archive with per-archive gains (flag 4) is not supported");
  if (fl & 1) R.vraw = unlz(r.vbytes(), "LZMA2 vocabulary record", "GB archive"); // gb.py:580-583
  if (fl & 2) R.marker = readMarker(r);                                     // gb.py:584-585
  if (fl & 64) {                                                            // gb.py:599-603; pairs.py:480-499 reads the record
    const q = new Reader(r.vbytes(), 0, "pair record");
    const pr = readPairRecord(q, fl);
    if (pr.mode === 2) readPairList(unlz(q.vbytes(), "LZMA2 pair list", "GB archive"), pr);
    R.mkp = varintList(unlz(q.vbytes(), "LZMA2 marker pair counts", "GB archive"), "marker pair counts");
    if (q.left) throw new FormatError("bad pair record");
    R.pr = pr; R.pseg = pr.seg; R.prule = pr.rule;
  }
  if (fl & 128) R.fside = r.vbytes();                                       // gb.py:605-607
  R.m_far = r.varint();
  R.m_near = r.varint();
  const n = r.varint();
  const cb = r.vbytes();                                                    // gb.py:610-613; dedup.py:174-194: no bytes, no copies
  let cols = [new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)];
  if (cb.length) {
    const c = new Reader(cb, 0, "copy columns");
    cols = [0, 1, 2].map(() => unlz(c.vbytes(), "LZMA2 copy column", "GB archive"));
    if (c.left) throw new FormatError("bad dedup copy stream (trailing data)");
  }
  R.copies = readCopies(cols);
  R.counts = [];
  R.inputs = [];
  for (let k = 0; k < n; k++) {                                             // gb.py:614-618
    const count = r.varint(), body = r.vbytes();
    const q = new Reader(body, 0, "coder body");                            // the body opens with its event count and the hoist byte
    const nev = q.varint(), hoist = q.u8();                                 // (vllm_coder.py:1222-1225)
    R.counts.push(count);
    R.inputs.push({ count, nev, hoist, mode: 1, segments: null, body });
  }
  if (r.left) throw new FormatError("trailing data in GB archive");         // gb.py:619-620
  if (fl & 8 && !(fl & 1)) throw new FormatError("packed vocabulary without a bitmap");
  checkCopies(R.copies, R.counts.reduce((a, c) => a + c, 0));
  return R;
}

// parseGB(gb, { fingerprint = FINGERPRINT, segCounts }) -> { nmixTable, segment, fingerprint, version, layout, compact, v2 }
//   nmixTable: 1 when the archive is wrapped in version 7, else null
//   segment:   the tier's segment length (version 6), else null (the coder's 16384)
//   version:   5 for the compact layout (version 6 is a 5 with a segment), 2 for the layout of frames of 32 MiB or more;
//   layout:    "compact" or "v2", the name tests and callers use; exactly one of `compact` and `v2` is set, the other is null
//   compact, v2: { fl, marker, pr, pseg, prule, mkp, fside, vraw, m_far, m_near, copies, counts, inputs }, the same record from
//              either layout (what gb._decompress_archive reads, gb.py:654-670); only the inputs differ:
//     pr:      null or { mode, seg, rule, segId, ruleId, sha8 (hex, mode 1), n, pairs (Int32Array, mode 2) }
//     mkp:     null (no pair record) or the marker pair counts; copies: rows [i, i - distance, length]
//     vraw:    the vocabulary record after LZMA2; fside: the typed-field blob, payloads behind 0x00 (compact) or xz (v2)
//     inputs:  per input { count (tokens), nev (events), hoist (byte), mode, segments, body }; mode 0: segments
//              [{ bits, padding, payload }]; mode 1: body, an explicit version-2 body of the coder container, for
//              parseBody. Version 2 has only mode 1; a compact archive may have either
// gb.py:624-649 peels the wrappers by rebuilding the bytes of the archive underneath; so does this.
export function parseGB(gb, opts = {}) {
  const want = opts.fingerprint === undefined ? FINGERPRINT : opts.fingerprint;
  let blob = asU8(gb);
  let nmixTable = null, segment = null;
  if (blob.length > 5 && isMagic(blob, "ILGB") && blob[4] === 7) {
    const r = new Reader(blob, 5, "GB archive");
    const tid = r.varint();
    if (tid !== NMIX_TABLE) throw new FormatError(`unknown n-gram mixture table id ${tid}`);
    nmixTable = tid;
    blob = concat(blob.subarray(0, 4), blob.subarray(r.p));
  }
  if (blob.length > 14 && isMagic(blob, "ILGB") && blob[4] === 6) {
    const r = new Reader(blob, 14, "GB archive");
    const seg = r.varint();
    if (seg > SEGMENT_MAX || seg < 16) throw new FormatError(`archive segment ${seg} outside 16 .. ${SEGMENT_MAX}`);
    segment = seg;
    blob = concat(blob.subarray(0, 4), Uint8Array.of(5), blob.subarray(5, 14), blob.subarray(r.p));
  }
  if (blob.length < 5 || !isMagic(blob, "ILGB")) throw new FormatError("not a GB archive");
  const v = blob[4];
  if (v === 3 || v === 4) throw new FormatError(`GB archive version ${v} (research) is not supported`);
  if (v !== 5 && v !== 2) throw new FormatError(`not a GB archive of this coder (version ${v})`);
  if (blob.length <= 13) throw new FormatError("truncated GB archive");
  const fingerprint = hex(blob.subarray(5, 13));
  if (want !== null && fingerprint !== want) {
    throw new FormatError(`not a GB archive of this coder (fingerprint ${fingerprint}, expected ${want})`);
  }
  return v === 5
    ? { nmixTable, segment, fingerprint, version: 5, layout: "compact", compact: readCompact(blob, opts), v2: null }
    : { nmixTable, segment, fingerprint, version: 2, layout: "v2", compact: null, v2: readV2(blob) };
}

// The coder container of input `input` as compact.read puts it in "bodies": "LPV1" + fingerprint + version-2 body. For mode 0
// the body is varint nev, hoist byte, 0x00, then per segment varint length + varint bits + payload; `lengths` are the segment
// lengths of the coder's cuts (they sum to nev). Not needed to decode; it lets a test compare whole bodies with the reference.
export function bodyBytes(input, lengths, fingerprint = FINGERPRINT) {
  const head = concat(Uint8Array.from(BODY_MAGIC), Uint8Array.from(fingerprint.match(/../g), (h) => parseInt(h, 16)));
  if (input.mode === 1) return concat(head, input.body);
  if (lengths.length !== input.segments.length) throw new RangeError("bodyBytes: one length per segment");
  const parts = [head, encodeVarint(input.nev), Uint8Array.of(input.hoist, 0)];
  input.segments.forEach((s, k) => parts.push(encodeVarint(lengths[k]), encodeVarint(s.bits), s.payload));
  return concat(...parts);
}
