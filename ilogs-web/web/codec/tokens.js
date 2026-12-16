// CPU stages around the model decode (DESIGN-2 sections 1.3, 1.4, 2.1 stages 4-5; unit U4).
//
//   before the decode: vocabulary record -> present ids; copies -> keep mask -> splice markers (residual, then event
//                      coordinates) -> per-segment cuts and markers
//   after the decode:  events -> residual tokens (pair ids expand) -> tokens G (copies spliced in)
//
// Plain Numbers throughout. Every value read from an archive is a varint no larger than 2^53 (the container refuses
// more), and every total is bounded by 2^31 - 1 (frames hold at most 2^30 bytes), so no BigInt and no 32-bit wrap.
// Malformed input throws; nothing degrades to an empty or default answer. The reference is ilogs/archive/gb.py,
// compact.py, pairs.py, dedup.py and engine/framing.py (`_mk_cuts`); each function names its line.
//
// Where this module is stricter than the reference (and the reference could only have decoded garbage, ending in a
// CRC32 mismatch): a vocabulary bitmap shorter than V, an id of the vocabulary lists at or above V, a marker
// position that is negative, unsorted or at or past its input's event count, and markers so dense that a segment
// cannot make progress (the reference loops forever there).

export const MARKER = 151669;            // splice marker id (the archive's `marker` field)
export const PAIR_BASE = 151936;         // event id of pair r is PAIR_BASE + r
export const N_PAIRS = 4096;
export const V_DEFAULT = PAIR_BASE + N_PAIRS;
export const MAX_TOTAL = 2 ** 31 - 1;    // tokens or events in one frame

const isNat = (x) => Number.isSafeInteger(x) && x >= 0;

function readVarint(b, pos) { // little-endian base 128 (compact.py:43-49), Number only
  let v = 0, mul = 1;
  for (;;) {
    if (pos >= b.length) throw new RangeError("varint truncated");
    const x = b[pos++];
    v += (x & 0x7f) * mul;
    if (!(x & 0x80)) break;
    mul *= 128;
    if (mul > 2 ** 56) throw new RangeError("varint too large");
  }
  if (!Number.isSafeInteger(v)) throw new RangeError("varint too large");
  return [v, pos];
}

function bytesOf(x) {
  if (x instanceof Uint8Array) return x;
  if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  return Uint8Array.from(x);
}

// ---------------------------------------------------------------------------------------------------- vocabulary

/**
 * The present-id mask from the vocabulary record (compact.py:119-127, gb.py:121-130), raw (after LZMA2).
 * flag 16 clear: bitmap, one bit per id, MSB first; flag 16: varint gaps between increasing ids, the kept ids, or with
 * flag 32 the removed ids (every other id is present). V is the head size: 151936 + 4096.
 * Returns Uint8Array(V) of 0 / 1.
 */
export function vocabFromRaw(vraw, fl, V = V_DEFAULT) {
  const raw = bytesOf(vraw);
  if (!isNat(V) || V > MAX_TOTAL) throw new RangeError("vocabulary size");
  const present = new Uint8Array(V);
  if (!(fl & 16)) {
    if (raw.length * 8 < V) throw new RangeError("vocabulary bitmap shorter than the vocabulary");
    for (let i = 0; i < V; i++) present[i] = (raw[i >> 3] >> (7 - (i & 7))) & 1;
    return present;
  }
  const removed = (fl & 32) !== 0;
  if (removed) present.fill(1);
  let pos = 0, prev = -1;
  while (pos < raw.length) {
    let g;
    [g, pos] = readVarint(raw, pos);
    prev += g + 1;
    if (prev >= V) throw new RangeError("vocabulary id outside the vocabulary");
    present[prev] = removed ? 0 : 1;
  }
  return present;
}

// ---------------------------------------------------------------------------------------------------- copies

// A copy is (i, j, L): the L tokens at target i repeat the tokens from source j (j < i). Accepts an array of
// [i, j, L] rows or a flat array / typed array [i0, j0, L0, i1, ...]; returns the flat form.
function copyFlat(copies) {
  if (copies == null) throw new TypeError("copies missing");
  const n = copies.length;
  if (n === 0) return new Float64Array(0);
  const first = copies[0];
  if (typeof first === "bigint") throw new TypeError("copies must be Numbers");
  if (typeof first === "number") {
    if (n % 3 !== 0) throw new RangeError("bad copy list");
    return copies;
  }
  const flat = new Float64Array(3 * n);
  for (let r = 0; r < n; r++) {
    const row = copies[r];
    if (!row || row.length !== 3) throw new RangeError("bad copy list");
    flat[3 * r] = Number(row[0]); flat[3 * r + 1] = Number(row[1]); flat[3 * r + 2] = Number(row[2]);
  }
  return flat;
}

function checkTotal(total) {
  if (!isNat(total) || total > MAX_TOTAL) throw new RangeError("bad token total");
}

/** dedup.check_copies (dedup.py:77-85): targets in order and disjoint, 0 <= j < i, L >= 1, i + L <= total. */
export function checkCopies(copies, total) {
  const c = copyFlat(copies);
  if (!isNat(total)) throw new RangeError("bad token total");
  let end = 0;
  for (let r = 0; r < c.length; r += 3) {
    const i = c[r], j = c[r + 1], L = c[r + 2];
    if (!Number.isSafeInteger(i) || !Number.isSafeInteger(j) || !Number.isSafeInteger(L) ||
        j < 0 || j >= i || L < 1 || (r > 0 && i < end)) throw new Error("bad dedup copies");
    end = i + L;
  }
  if (c.length && end > total) throw new Error("bad dedup copies");
}

/** gb._keep_from (gb.py:153-157): Uint8Array(total), 1 where the token lies in no copy target. Checks the copies. */
export function keepFrom(copies, total) {
  checkTotal(total);
  checkCopies(copies, total);
  const c = copyFlat(copies);
  const keep = new Uint8Array(total).fill(1);
  for (let r = 0; r < c.length; r += 3) keep.fill(0, c[r], c[r] + c[r + 2]);
  return keep;
}

/** [0, c0, c0 + c1, ...] from the per-input token counts. */
export function offsets(counts) {
  const offs = new Array(counts.length + 1);
  let s = 0;
  offs[0] = 0;
  for (let k = 0; k < counts.length; k++) {
    if (!isNat(counts[k])) throw new RangeError("bad token count");
    s += counts[k];
    if (s > MAX_TOTAL) throw new RangeError("bad token total");
    offs[k + 1] = s;
  }
  return offs;
}

// ---------------------------------------------------------------------------------------------------- markers

/**
 * gb.markers (gb.py:160-170): per input, the residual indices (counted among the input's kept tokens) of the first
 * kept token after each removed span inside the input; the splice marker goes before it. keep: 0/1 per token, offs:
 * input boundaries [0, ..., total]. Returns an array of Int32Array.
 */
export function markers(keep, offs) {
  if (!(offs.length >= 1) || offs[0] !== 0) throw new RangeError("bad input offsets");
  if (keep.length > MAX_TOTAL) throw new RangeError("bad token total");
  const out = [];
  for (let k = 0; k + 1 < offs.length; k++) {
    const a = offs[k], b = offs[k + 1];
    if (!isNat(a) || !isNat(b) || a > b || b > keep.length) throw new RangeError("bad input offsets");
    let n = 0, c = 0, prev = 0;
    for (let t = a; t < b; t++) {
      const kp = keep[t] ? 1 : 0;
      if (kp && !prev && t > a) n++;
      prev = kp;
    }
    const m = new Int32Array(n);
    n = 0; prev = 0;
    for (let t = a; t < b; t++) {
      const kp = keep[t] ? 1 : 0;
      if (kp && !prev && t > a) m[n++] = c;
      c += kp; prev = kp;
    }
    out.push(m);
  }
  return out;
}

/**
 * pairs.unzip_mk (pairs.py:559-567): residual marker positions per input to event positions, subtracting the running
 * sum of the record's per-marker pair counts (restarting at each input). mkp holds one count per marker, in order.
 */
export function unzipMk(mk, mkp) {
  const out = [];
  let q = 0;
  for (const m of mk) {
    if (q + m.length > mkp.length) throw new Error("marker record length mismatch");
    const e = new Int32Array(m.length);
    let c = 0;
    for (let x = 0; x < m.length; x++) {
      const p = mkp[q + x];
      if (!isNat(p)) throw new RangeError("bad marker pair count");
      c += p;
      const v = m[x] - c;
      if (!(v >= 0)) throw new RangeError("marker record out of range");
      e[x] = v;
    }
    q += m.length;
    out.push(e);
  }
  if (q !== mkp.length) throw new Error("marker record length mismatch");
  return out;
}

/**
 * compact._event_markers (compact.py:130-140): the splice markers per input in the coordinates the decoder places
 * them (event positions with pairs, residual positions without), or null when the archive has no marker.
 * counts: token count per input; mkp: the pair record's marker counts, or null without pairs.
 */
export function eventMarkers(copies, counts, marker, mkp) {
  if (marker == null) return null;
  const offs = offsets(counts);
  const keep = keepFrom(copies, offs[offs.length - 1]);
  const mk = markers(keep, offs);
  return mkp == null ? mk : unzipMk(mk, mkp);
}

// ---------------------------------------------------------------------------------------------------- cuts

function lowerBound(m, x) { // number of entries of the sorted m below x
  let lo = 0, hi = m.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (m[mid] < x) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function checkMarkerPositions(n, m) {
  let prev = 0;
  for (let x = 0; x < m.length; x++) {
    const v = m[x];
    if (!(Number.isSafeInteger(v) && v >= prev && v < n)) throw new RangeError("marker outside its input");
    prev = v;
  }
}

/**
 * compact.mk_cuts = EngineCoder._mk_cuts (compact.py:52-64, framing.py:80-92): segment bounds [0, ..., n] of an input
 * of n events whose markers m (sorted event positions, the marker goes before that event) must also fit: a segment
 * holds at most `segment` positions, events plus markers. m == null: markers are off, plain cuts every `segment`.
 */
export function mkCuts(n, m, segment) {
  if (!isNat(n) || n > MAX_TOTAL) throw new RangeError("bad event count");
  if (!Number.isSafeInteger(segment) || segment < 1) throw new RangeError("bad segment length");
  const cuts = [0];
  if (m == null || m.length === 0) {
    for (let a = segment; a < n; a += segment) cuts.push(a);
    if (n > 0) cuts.push(n);
    return cuts;
  }
  checkMarkerPositions(n, m);
  let a = 0;
  while (a < n) {
    let b = Math.min(n, a + segment);
    const la = lowerBound(m, a);
    for (;;) {
      const ex = (b - a) + (lowerBound(m, b) - la) - segment;
      if (ex <= 0) break;
      b -= ex;
      if (b <= a) throw new RangeError("markers too dense for the segment length");
    }
    cuts.push(b);
    a = b;
  }
  return cuts;
}

/**
 * The decoder's segments, in the order its jobs run (compact.read bodies, mac/coder.py:294-308): per input the cuts of
 * mkCuts, and per segment the markers inside it, relative to its start. nev: events per input; mk: markers per input
 * in event coordinates (eventMarkers) or null; segment: the archive's segment length (16384, or the tier's).
 * Returns [{input, a, b, markers: Int32Array, rows}], a..b the event range, rows = b - a + markers.length (the
 * coded rows of the segment, marker rows included).
 */
export function deriveSegments(nev, mk, segment) {
  if (mk != null && mk.length !== nev.length) throw new RangeError("markers for a different number of inputs");
  const out = [];
  for (let i = 0; i < nev.length; i++) {
    const n = nev[i], m = mk ? mk[i] : null;
    const cuts = mkCuts(n, m, segment);
    let p = 0;
    for (let s = 0; s + 1 < cuts.length; s++) {
      const a = cuts[s], b = cuts[s + 1];
      let q = p;
      while (m && q < m.length && m[q] < b) q++;
      const rel = new Int32Array(q - p);
      for (let x = p; x < q; x++) rel[x - p] = m[x] - a;
      p = q;
      out.push({ input: i, a, b, markers: rel, rows: b - a + rel.length });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- expansion

/**
 * pairs.expand (pairs.py:308-322): events -> residual tokens of one input; event PAIR_BASE + r becomes the two tokens
 * pairs[2r], pairs[2r + 1] (pairs: flat Int32Array [N, 2], the archive's dictionary). Returns Int32Array.
 */
export function expandPairs(events, pairs) {
  const N = pairs.length >> 1;
  if (pairs.length !== 2 * N) throw new RangeError("bad pair dictionary");
  const n = events.length;
  let np = 0;
  for (let t = 0; t < n; t++) {
    const e = events[t];
    if (!Number.isInteger(e) || e < 0) throw new RangeError("bad event id");
    if (e >= PAIR_BASE) {
      if (e - PAIR_BASE >= N) throw new Error("pair id outside the dictionary");
      np++;
    }
  }
  const out = new Int32Array(n + np);
  let w = 0;
  for (let t = 0; t < n; t++) {
    const e = events[t];
    if (e >= PAIR_BASE) {
      const r = 2 * (e - PAIR_BASE);
      out[w++] = pairs[r]; out[w++] = pairs[r + 1];
    } else out[w++] = e;
  }
  return out;
}

/**
 * gb.expand (gb.py:56-76): the tokens G (Int32Array(total)) from the residual tokens R of all inputs and the copies.
 * Copies are in target order, sources earlier; a source that overlaps its target repeats with period i - j.
 */
export function expandCopies(R, copies, total) {
  checkTotal(total);
  const c = copyFlat(copies);
  const res = R instanceof Int32Array ? R : Int32Array.from(R);
  const out = new Int32Array(total);
  let o = 0, p = 0;
  for (let r = 0; r < c.length; r += 3) {
    const i = c[r], j = c[r + 1], L = c[r + 2];
    if (!Number.isSafeInteger(i) || !Number.isSafeInteger(j) || !Number.isSafeInteger(L) || L < 0) throw new Error("bad GB copy");
    const need = i - o;
    if (need < 0 || p + need > res.length || !(j >= 0 && j < i) || i + L > total) throw new Error("bad GB copy");
    out.set(res.subarray(p, p + need), o); p += need;
    if (j + L <= i) out.copyWithin(i, j, j + L);
    else { // source overlaps the target: the first d = i - j tokens, then the written prefix doubles (period d)
      const d = i - j;
      out.copyWithin(i, j, i);
      let m = d;
      while (m < L) {
        const n = Math.min(m, L - m);
        out.copyWithin(i + m, i, i + n);
        m += n;
      }
    }
    o = i + L;
  }
  if (total - o !== res.length - p) throw new Error("GB residual length mismatch");
  out.set(res.subarray(p), o);
  return out;
}
