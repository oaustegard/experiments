// Zip-side archive assembly before the model (DESIGN-3.md 2.2 rows 8-11, unit V1). Inverse of the decoder's derivations.
//
// Exports:
//   copyColumns(copies)          rows [i, j, L] -> { gap, dist, len }: three raw varint columns (dedup.py:155-171;
//                                gap = i - previous copy's end, dist = i - j). Raw: the archive LZMA2-compresses them.
//   readCopyColumns(cols)        inverse (rows [i, j, L]); for tests and self-checks.
//   presentFor(events, opts)     Uint8Array(V) 0/1 (gb.py:235-258). events: array of Int32Array (every input's events).
//                                opts: tier (default true: every id < 151643 and every pair present), V.
//   vocabRaws(present)           Map flagBits -> raw record before LZMA2 (compact.py:108-116): 0 bitmap (MSB first), and
//                                16 | 32*removed gap list (removed ids when more than half are present, else kept ids).
//   bodyHead(nev, hoist, opts)   "LPV1" + fingerprint + varint nev + hoist byte + 0 (framing.py:57-59; opts.uniform:
//                                the cut-less form, varint(nev + 1) instead of 0, with opts.fingerprint a hex string).
//   zipRows(events, mk, segment) per input cuts (mkCuts), and the rows: { cuts, segs (as deriveSegments), ev (zip_ev: the
//                                coded sequence with markers inserted), feed (the model's input rows, [151643] + seq[:-1]
//                                per segment), off (zip_off: row bounds per segment, a leading 0), nev }.
import { encodeVarint, FINGERPRINT } from "./container.js";
import { mkCuts, deriveSegments, MARKER, PAIR_BASE, N_PAIRS, V_DEFAULT } from "./tokens.js";
import { readVarint } from "./container.js";

export const START = 151643; // the row every segment starts from (framing.py:94-114)
const concat = (parts) => {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export function copyColumns(copies) {
  const g = [], d = [], l = [];
  let end = 0;
  for (const [i, j, L] of copies) {
    g.push(encodeVarint(i - end)); d.push(encodeVarint(i - j)); l.push(encodeVarint(L));
    end = i + L;
  }
  return { gap: concat(g), dist: concat(d), len: concat(l) };
}

function varints(b) {
  const out = [];
  for (let p = 0; p < b.length;) { let v; [v, p] = readVarint(b, p); out.push(v); }
  return out;
}

export function readCopyColumns({ gap, dist, len }) {
  const g = varints(gap), d = varints(dist), L = varints(len);
  if (g.length !== d.length || g.length !== L.length) throw new RangeError("bad copy columns");
  const out = [];
  let end = 0;
  for (let k = 0; k < g.length; k++) {
    const i = end + g[k];
    out.push([i, i - d[k], L[k]]);
    end = i + L[k];
  }
  return out;
}

export function presentFor(events, { tier = true, V = V_DEFAULT } = {}) {
  const present = new Uint8Array(V);
  for (const e of events) for (let x = 0; x < e.length; x++) present[e[x]] = 1;
  if (tier) {
    present.fill(1, 0, START);
    present.fill(1, PAIR_BASE, PAIR_BASE + N_PAIRS);
  }
  return present;
}

export function vocabRaws(present) {
  const V = present.length, out = new Map();
  const bm = new Uint8Array((V + 7) >> 3);
  let cnt = 0;
  for (let i = 0; i < V; i++) if (present[i]) { bm[i >> 3] |= 128 >> (i & 7); cnt++; }
  out.set(0, bm);
  const removed = 2 * cnt > V;
  const parts = [];
  let prev = -1;
  for (let i = 0; i < V; i++) {
    if ((present[i] ? 1 : 0) === (removed ? 1 : 0)) continue;
    parts.push(encodeVarint(i - prev - 1)); prev = i;
  }
  out.set(16 | (removed ? 32 : 0), concat(parts));
  return out;
}

export function bodyHead(nev, hoist, { uniform = false, fingerprint = FINGERPRINT } = {}) {
  const fp = Uint8Array.from(fingerprint.match(/../g), (h) => parseInt(h, 16));
  return concat([Uint8Array.of(0x4c, 0x50, 0x56, 0x31), fp, encodeVarint(nev), Uint8Array.of(hoist ? 1 : 0),
    uniform ? encodeVarint(nev + 1) : Uint8Array.of(0)]);
}

export function zipRows(events, mk, segment) {
  const nev = events.map((e) => e.length);
  const cuts = events.map((e, k) => mkCuts(e.length, mk ? mk[k] : null, segment));
  const segs = deriveSegments(nev, mk, segment);
  let total = 0;
  for (const s of segs) total += s.rows;
  const ev = new Int32Array(total), feed = new Int32Array(total), off = [0];
  let at = 0;
  for (const s of segs) {
    const e = events[s.input];
    let mi = 0, q = at;
    for (let t = s.a; t < s.b; t++) {
      while (mi < s.markers.length && s.markers[mi] === t - s.a) { ev[q++] = MARKER; mi++; }
      ev[q++] = e[t];
    }
    feed[at] = START;
    for (let r = 1; r < s.rows; r++) feed[at + r] = ev[at + r - 1];
    at += s.rows;
    off.push(at);
  }
  return { cuts, segs, ev, feed, off, nev };
}
