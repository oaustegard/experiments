// N-gram draft mixture: which draft token and weight each predicting row carries. This is archive FORMAT (version-7
// wrapper, DESIGN-2.md 2.3): every value must equal the reference bit for bit.
// Reference: ilogs/engine/ngram_mix.py (TABLES, _zip_rows, qm_np, mixed_bounds_np) and ilogs/mac/nmix.py (_step, Tracker).
//
// Per segment, over its committed coded events (markers are NOT events; the caller leaves them out of every list here):
//   * six direct-mapped int16 tables of 2^tb cells, one per order 32, 16, 8, 4, 2, 1; tb = max(8, bitlen(segment - 1));
//   * prefix hashes H[i + 1] = H[i] * 1000003 + y[i] + 1, wrapping int64; the window hash of y[i - m, i) is
//     H[i] - H[i - m] * 1000003^m; its cell is _slot(w * 31 + m), a 64-bit xorshift-multiply mix, masked.
// A row predicting event i takes the longest order whose cell holds a position q (stored q + 1, newest insert wins) with
// the same window hash. The draft is y[q]; its weight is L = table[3 * orderIndex + (i - q > 256) + (i - q > 2048)].
// An insert for event i writes q = i into the cell of the window y[i - m, i), for every order m <= i.
//
// Integer arithmetic. The reference is wrapping int64. Here every int64 is a pair of int32 limbs (low, high word) held
// in an Int32Array, and the products are built from Math.imul and 16-bit pieces: no BigInt, no allocation in the loops
// (several times faster than BigInt.asIntN: see the "ns per row" test, which times a BigInt oracle against this).
// test/codec/nmix.test.mjs proves the limbs equal that oracle on random operands and streams and on every golden row.
// The mixed bounds are plain Numbers (A * L < 2^46).

export const ORDERS = Int32Array.of(32, 16, 8, 4, 2, 1);
const NO = 6;
const HB = 1000003;
const NDC = 3;
const NB = NO * NDC;

// L (weight x 2^16) per bucket (order index * 3 + distance class), ngram_mix.TABLES; id 1 is the only one a version uses.
export const TABLES = {
  1: [5333, 19843, 18517, 18517, 24418, 32199, 4334, 24418, 34505, 157, 12228, 24418, 1337, 6124, 12228, 292, 883, 3286],
};

export function tbits(segment) {
  return Math.max(8, 32 - Math.clz32(segment - 1));           // bitlen(segment - 1)
}

// ---- int64 as (low, high) int32 limbs -------------------------------------------------------------------------------

// powers of the hash base per order, and the slot mixer's multiplier -49064778989728563 (ngram_mix._slot), as limbs
const M64 = (1n << 64n) - 1n;
const lo32 = (v) => Number(v & 0xffffffffn) | 0;
const hi32 = (v) => Number((v >> 32n) & 0xffffffffn) | 0;
const PWL = new Int32Array(NO), PWH = new Int32Array(NO);
for (let o = 0; o < NO; o++) {
  const v = BigInt(HB) ** BigInt(ORDERS[o]) & M64;
  PWL[o] = lo32(v); PWH[o] = hi32(v);
}
const MULT = BigInt.asUintN(64, -49064778989728563n);
const CL = lo32(MULT), CH = hi32(MULT);

let RL = 0, RH = 0;                                            // result registers of mul64
let WL = 0, WH = 0;                                            // result registers of win

// (a * b) mod 2^64 into RL, RH
function mul64(al, ah, bl, bh) {
  const a0 = al & 0xffff, a1 = al >>> 16, b0 = bl & 0xffff, b1 = bl >>> 16;
  const t = a0 * b0;
  const w1 = a1 * b0 + (t >>> 16);
  const w2 = a0 * b1 + (w1 & 0xffff);
  RL = Math.imul(al, bl);
  RH = (a1 * b1 + (w1 >>> 16) + (w2 >>> 16) + Math.imul(al, bh) + Math.imul(ah, bl)) | 0;   // mulhu(al, bl) + cross terms
}

// w = H[i] - H[i - m] * PW[o] (window hash of y[i - m, i)) into WL, WH; H interleaved (low, high)
function win(H, i, m, o) {
  const a = i << 1, b = (i - m) << 1;
  mul64(H[b], H[b + 1], PWL[o], PWH[o]);
  const lo = (H[a] >>> 0) - (RL >>> 0);
  WL = lo | 0;
  WH = (H[a + 1] - RH - (lo < 0 ? 1 : 0)) | 0;
}

// cell of the window hash in WL, WH: _slot(w * 31 + m, mask)
function cellOf(m, mask) {
  const p = (WL >>> 0) * 31 + m;                               // < 2^37
  const klo = p | 0;
  const khi = (WH * 31 + Math.floor(p / 4294967296)) | 0;
  mul64(klo ^ (khi >>> 1), khi, CL, CH);                       // x = key ^ ((key >> 33) & 0x7fffffff); x * C
  return (RL ^ (RH >>> 1)) & mask;                             // x ^= (x >> 33) & 0x7fffffff, low bits only
}

// H[i + 1] = H[i] * 1000003 + tok + 1
function extend(H, i, tok) {
  const a = i << 1;
  const p = (H[a] >>> 0) * HB;                                 // < 2^52
  const lo = (p | 0) >>> 0;
  const s = lo + tok + 1;
  H[a + 2] = s | 0;
  H[a + 3] = (H[a + 1] * HB + Math.floor(p / 4294967296) + Math.floor(s / 4294967296)) | 0;
}

function checkTable(table) {
  if (!table || table.length !== NB) throw new RangeError(`nmix: table needs ${NB} weights`);
  const lam = new Int32Array(NB);
  for (let b = 0; b < NB; b++) {
    const v = table[b];
    if (!Number.isInteger(v) || v < 0 || v > 65535) throw new RangeError("nmix: weights are integers in 0 .. 65535");
    lam[b] = v;
  }
  return lam;
}

const goodTok = (t) => Number.isInteger(t) && t >= 0 && t < 2147483647;        // an id fits one int32 limb with room for + 1

function checkSegment(segment) {
  if (!Number.isInteger(segment) || segment < 2 || segment > 16384) throw new RangeError("nmix: segment is 2 .. 16384");
}

// Test hooks: the limb primitives on BigInt values, to be checked against BigInt.asIntN arithmetic. Not for callers.
export const limbs = {
  mul(a, b) {                                                  // (a * b) wrapped to int64
    const A = BigInt.asUintN(64, a), B = BigInt.asUintN(64, b);
    mul64(lo32(A), hi32(A), lo32(B), hi32(B));
    return BigInt.asIntN(64, (BigInt(RH >>> 0) << 32n) | BigInt(RL >>> 0));
  },
  cell(w, m, tb) {                                             // _slot(w * 31 + m) & (2^tb - 1)
    const W = BigInt.asUintN(64, w);
    WL = lo32(W); WH = hi32(W);
    return cellOf(m, (1 << tb) - 1);
  },
  prefixHashes(events) {                                       // H[0 .. n] as a BigInt64Array
    const n = events.length, H = new Int32Array(2 * (n + 1));
    for (let i = 0; i < n; i++) extend(H, i, events[i]);
    const out = new BigInt64Array(n + 1);
    for (let i = 0; i <= n; i++) out[i] = BigInt.asIntN(64, (BigInt(H[2 * i + 1] >>> 0) << 32n) | BigInt(H[2 * i] >>> 0));
    return out;
  },
  window(events, i, o) {                                       // H[i] - H[i - ORDERS[o]] * HB^ORDERS[o]
    const H = new Int32Array(2 * (events.length + 1));
    for (let k = 0; k < events.length; k++) extend(H, k, events[k]);
    win(H, i, ORDERS[o], o);
    return BigInt.asIntN(64, (BigInt(WH >>> 0) << 32n) | BigInt(WL >>> 0));
  },
};

// ---- zip side -------------------------------------------------------------------------------------------------------

// ngram_mix.zip_rows for one coded segment: rows (markers included, a row equal to `marker` gets no draft and is no event)
// -> { d, L } per row: draft token id (-1 none) and weight (0 none). Teacher forced: all events are known.
export function zipRows(events, marker, segment, table) {
  checkSegment(segment);
  const lam = checkTable(table);
  const n = events.length;
  if (n > 32766) throw new RangeError("nmix: a segment holds at most 32766 rows");
  const mk = marker == null ? -1 : marker;
  const d = new Int32Array(n).fill(-1), L = new Int32Array(n);
  const tb = tbits(segment), TBS = 1 << tb, mask = TBS - 1;
  const tab = new Int16Array(NO * TBS), H = new Int32Array(2 * (n + 2)), yc = new Int32Array(n + 1);
  let i = 0;
  for (let r = 0; r < n; r++) {
    const y = events[r];
    if (y === mk) continue;
    if (!goodTok(y)) throw new RangeError(`nmix: bad event ${y}`);
    for (let o = 0; o < NO; o++) {                             // lookup: the table holds the inserts of positions < i
      const m = ORDERS[o];
      if (m > i) continue;
      win(H, i, m, o);
      const wl = WL, wh = WH;
      const q = tab[o * TBS + cellOf(m, mask)] - 1;
      if (q >= m) {
        win(H, q, m, o);
        if (WL === wl && WH === wh) {
          const dist = i - q;
          d[r] = yc[q];
          L[r] = lam[o * NDC + (dist > 256 ? 1 : 0) + (dist > 2048 ? 1 : 0)];
          break;
        }
      }
    }
    for (let o = 0; o < NO; o++) {                             // insert position i
      const m = ORDERS[o];
      if (m > i) continue;
      win(H, i, m, o);
      tab[o * TBS + cellOf(m, mask)] = i + 1;
    }
    yc[i] = y;
    extend(H, i, y);
    i++;
  }
  return { d, L };
}

// ngram_mix.qm_np on Numbers: the mixed quantised CDF value at column j from A = ((P >> k) * Bq) // Cs (plain: A + 2 j);
// draft column d (< 0: none), weight L (/ 2^16), Bq = 2^30 - 2 * (present columns). A * L < 2^46, so floor(x / 65536) is >> 16.
export function qm(A, j, d, L, Bq) {
  if (j <= 0) return 0;
  if (d < 0) L = 0;
  return A - Math.floor(A * L / 65536) + 2 * j + (j > d ? Math.floor(Bq * L / 65536) : 0);
}

// ngram_mix.mixed_bounds_np for one row: [lo', hi'] of the coded packed column x from its plain int-v2 bounds (lo, hi)
// (A(x) = lo - 2 x, A(x + 1) = hi - 2 (x + 1)); d, L as the head takes them (mac/coder.py _mixed: d = -1 and L = 0 when
// the draft is absent from the packed vocabulary or L = 0).
export function mixedBounds(lo, hi, x, d, L, Bq) {
  const Alo = x <= 0 ? 0 : lo - 2 * x;
  const Ahi = hi - 2 * (x + 1);
  return [qm(Alo, x, d, L, Bq), qm(Ahi, x + 1, d, L, Bq)];
}

// ---- unzip side -----------------------------------------------------------------------------------------------------

// mac/nmix.py Tracker for ONE stream (one cache slot, one segment at a time). Per decode step the caller does
//   tracker.step(commits, drafts, nrow)    or    tracker.commit(commits); tracker.rows(drafts, nrow)
// with `commits`: the coded events accepted since the last call (markers left out), `drafts`: the speculated tokens of
// this step's rows after the first predicting row (markers left out), `nrow`: predicting rows. Row j predicts event
// p + j (p = events committed) from the table after the inserts < p plus the pending inserts of drafts[0 .. j - 1] at
// positions p .. p + j - 1: the table state sequential coding has, so the row equals zipRows' wherever its drafts are
// right (the rows a step uses). Rows after a wrong draft are garbage the caller ignores.
// inv / ok (optional): packed column and presence (0 / 1) per token id, as mac/decode.py gives the tracker: a draft whose
// id is >= inv.length or not present, or whose weight is 0, is no draft. Without them d is the raw token id.
export class Tracker {
  constructor({ segment, table, inv = null, ok = null, maxEvents = segment }) {
    checkSegment(segment);
    if (!Number.isInteger(maxEvents) || maxEvents < 1 || maxEvents > 32766) throw new RangeError("nmix: maxEvents is 1 .. 32766");
    if ((inv === null) !== (ok === null) || (inv && inv.length !== ok.length)) throw new RangeError("nmix: inv and ok go together");
    this.lam = checkTable(table);
    this.inv = inv; this.ok = ok;
    this.tb = tbits(segment);
    this.TBS = 1 << this.tb;
    this.maxEvents = maxEvents;
    this.tab = new Int16Array(NO * this.TBS);
    this.H = new Int32Array(2 * (maxEvents + 2));
    this.Y = new Int32Array(maxEvents + 2);
    this.n = 0;                                                // committed events
    this.cap = 8;
    this.d = new Int32Array(this.cap); this.L = new Int32Array(this.cap);
    this.pend = new Int32Array(this.cap * NO);
  }

  // a new segment takes the slot
  reset() {
    this.tab.fill(0);
    this.H[0] = 0; this.H[1] = 0;
    this.n = 0;
  }

  // the events accepted since the last call: inserted (position i = the event's index) and hashed
  commit(events) {
    const { H, Y, tab, TBS } = this, mask = TBS - 1;
    let i = this.n;
    if (i + events.length > this.maxEvents) throw new RangeError("nmix: more events than the segment holds");
    for (let u = 0; u < events.length; u++, i++) {
      const tk = events[u];
      if (!goodTok(tk)) throw new RangeError(`nmix: bad event ${tk}`);
      for (let o = 0; o < NO; o++) {
        const m = ORDERS[o];
        if (m > i) continue;
        win(H, i, m, o);
        tab[o * TBS + cellOf(m, mask)] = i + 1;
      }
      Y[i] = tk;
      extend(H, i, tk);
    }
    this.n = i;
  }

  // (draft, weight) of the nrow predicting rows; drafts: the speculated tokens (>= nrow - 1 of them).
  // Writes d[0 .. nrow) and L[0 .. nrow) (default: this.d, this.L, valid until the next call) and returns { d, L }.
  rows(drafts, nrow, d = null, L = null) {
    const p = this.n;
    if (!Number.isInteger(nrow) || nrow < 1 || p + nrow > this.maxEvents) throw new RangeError("nmix: bad row count");
    if (drafts.length < nrow - 1) throw new RangeError("nmix: fewer drafts than rows - 1");
    if (nrow > this.cap) {
      this.cap = nrow;
      this.d = new Int32Array(nrow); this.L = new Int32Array(nrow); this.pend = new Int32Array(nrow * NO);
    }
    if (d === null) d = this.d;
    if (L === null) L = this.L;
    const { H, Y, tab, TBS, pend, lam, inv, ok } = this, mask = TBS - 1;
    for (let u = 0; u < nrow - 1; u++) {                       // the speculated tokens extend the hashes past p
      const tk = drafts[u];
      if (!goodTok(tk)) throw new RangeError(`nmix: bad draft ${tk}`);
      Y[p + u] = tk;
      extend(H, p + u, tk);
    }
    for (let u = 0; u < nrow - 1; u++) {                       // cells of the pending inserts p .. p + nrow - 2
      const qq = p + u;
      for (let o = 0; o < NO; o++) {
        const m = ORDERS[o];
        if (m > qq) { pend[u * NO + o] = -1; continue; }
        win(H, qq, m, o);
        pend[u * NO + o] = cellOf(m, mask);
      }
    }
    for (let j = 0; j < nrow; j++) {
      const i = p + j;
      d[j] = -1; L[j] = 0;
      for (let o = 0; o < NO; o++) {
        const m = ORDERS[o];
        if (m > i) continue;
        win(H, i, m, o);
        const wl = WL, wh = WH;
        const cell = cellOf(m, mask);
        let q = tab[o * TBS + cell] - 1;
        for (let u = 0; u < j; u++) if (pend[u * NO + o] === cell) q = p + u;      // pending inserts, newer wins
        if (q >= m) {
          win(H, q, m, o);
          if (WL === wl && WH === wh) {
            const tk = Y[q], dist = i - q;
            const w = lam[o * NDC + (dist > 256 ? 1 : 0) + (dist > 2048 ? 1 : 0)];
            if (w > 0) {
              if (inv === null) { d[j] = tk; L[j] = w; }
              else if (tk < inv.length && ok[tk] !== 0) { d[j] = inv[tk]; L[j] = w; }
            }
            break;
          }
        }
      }
    }
    return { d, L };
  }

  // mac/nmix.py Tracker.step for this stream: commit, then the rows
  step(commits, drafts, nrow) {
    this.commit(commits);
    return this.rows(drafts, nrow);
  }
}
