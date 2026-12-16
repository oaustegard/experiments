// Range coding of a zipped archive's segments and the n-gram mixture probe (DESIGN-3.md 2.2 rows 12-13, 3.4; unit M1).
// Reference: native/range.c:97-129, 215-230 (encoder); gb.py:301-324, mac/coder.py:228-288 (probe); ngram_mix.py:138-236.
//
// Exports:
//   MARKER                                  151669, the copy-marker id; a row holding it is no event and is not coded
//   codeBounds(lo, hi) -> { payload, bits }  range-code one segment: narrow(lo[i], hi[i]) per row, finish();
//                                            bits = 8 * bytes + padding
//   mixedSegmentBounds(rows, lo, hi, { vocab, table, segment, marker }) -> { lo, hi }
//                                            the mixture's bounds from the plain ones (mac/coder.py _mixed): zipRows drafts,
//                                            mapped to packed columns via vocab.inv/ok, no draft where absent or L = 0,
//                                            Bq = 2^30 - 2 vocab.P. Marker rows keep their plain bounds (they are dropped
//                                            before coding anyway).
//   codeSegments(segs, { vocab, table = TABLES[1], segment, marker = MARKER, forceMix = false, probe = true })
//        -> { segments: [{ payload, bits }], nmixKept, bytesPlain, bytesMixed, plain, mixed, mixedBounds }
//        segs: [{ rows: events incl. markers, lo, hi }] (lo/hi per row, as encodePlain / zip_plo, zip_phi give them).
//        vocab: packVocab's { P, inv, ok }. The mixture is kept iff bytesMixed + 2 < bytesPlain over all segments, or
//        forceMix (G7). probe = false and no forceMix: plain only, no mixture computed. plain / mixed: the per-segment
//        { payload, bits } of both, mixedBounds: [{ lo, hi }] per segment (null when no probe ran).
import { RangeEncoder } from "./range.js";
import { zipRows, mixedBounds, TABLES } from "./nmix.js";

export const MARKER = 151669;

export function codeBounds(lo, hi) {
  const en = new RangeEncoder();
  for (let i = 0; i < lo.length; i++) en.narrow(lo[i], hi[i]);
  const [payload, padding] = en.finish();
  return { payload, bits: 8 * payload.length + padding };
}

export function mixedSegmentBounds(rows, lo, hi, { vocab, table = TABLES[1], segment, marker = MARKER }) {
  const { d, L } = zipRows(rows, marker, segment, table);
  const { inv, ok, P } = vocab;
  const Bq = 2 ** 30 - 2 * P;
  const n = rows.length, mlo = new Float64Array(n), mhi = new Float64Array(n);
  const col = (id) => (id >= 0 && id < ok.length && ok[id] !== 0 ? inv[id] : -1);
  for (let r = 0; r < n; r++) {
    if (rows[r] === marker) { mlo[r] = lo[r]; mhi[r] = hi[r]; continue; }
    const x = inv[Math.min(Math.max(rows[r], 0), inv.length - 1)];
    let dc = d[r] >= 0 ? col(d[r]) : -1, Lr = L[r];
    if (dc < 0 || Lr <= 0) { dc = -1; Lr = 0; }
    [mlo[r], mhi[r]] = mixedBounds(lo[r], hi[r], x, dc, Lr, Bq);
  }
  return { lo: mlo, hi: mhi };
}

const dropMarkers = (rows, a, marker) => {
  const keep = [];
  for (let r = 0; r < rows.length; r++) if (rows[r] !== marker) keep.push(r);
  return Float64Array.from(keep, (r) => a[r]);
};
const coded = (rows, lo, hi, marker) => codeBounds(dropMarkers(rows, lo, marker), dropMarkers(rows, hi, marker));
const total = (xs) => xs.reduce((a, s) => a + s.payload.length, 0);

export function codeSegments(segs, { vocab, table = TABLES[1], segment, marker = MARKER, forceMix = false, probe = true } = {}) {
  const plain = segs.map((s) => coded(s.rows, s.lo, s.hi, marker));
  if (!probe && !forceMix) return { segments: plain, nmixKept: false, bytesPlain: total(plain), bytesMixed: null, plain, mixed: null, mixedBounds: null };
  const mb = segs.map((s) => mixedSegmentBounds(s.rows, s.lo, s.hi, { vocab, table, segment, marker }));
  const mixed = segs.map((s, k) => coded(s.rows, mb[k].lo, mb[k].hi, marker));
  const bytesPlain = total(plain), bytesMixed = total(mixed);
  const nmixKept = forceMix || bytesMixed + 2 < bytesPlain;
  return { segments: nmixKept ? mixed : plain, nmixKept, bytesPlain, bytesMixed, plain, mixed, mixedBounds: mb };
}
