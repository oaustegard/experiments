// Range coder of ilogs/native/range.c, ported to JS Numbers (no BigInt). See DESIGN-2.md section 3.1.
//
// Every state value (low, high, code) is an integer < 2^33 held in a double. The one inexact operation is
// scaled(), the same two IEEE-754 binary64 operations as range.c:97-100. Never use `<< 1` or `& 0x80000000` on a
// value that can reach 2^31 (JS bitwise results are int32): multiply by 2 as a Number and test top bits with `>>>`.
//
// Exports:
//   TOTAL                     2^30, the probability scale; intervals are [a, b) with 0 <= a < b <= TOTAL
//   scaled(b, w)              floor((b / 2^30) * w)                                  (range.c:97-100)
//   RangeEncoder              narrow(a, b); finish() -> [bytes: Uint8Array, padding]  (range.c:319-338, 215-229)
//   RangeDecoder              new RangeDecoder(bytes, padding); window() -> [width, pos];
//                             accept(a, b) -> boolean (false leaves state untouched)  (range.c:48-75, 319-338)
//   bstar(w, pos)             largest b in [0, 2^30) with scaled(b, w) <= pos
export const TOTAL = 1073741824;
const T31 = 2147483648;
const MAX32 = 4294967295;

export const scaled = (b, w) => Math.floor((b / TOTAL) * w); // range.c:97-100

export class RangeEncoder {
  constructor() {
    this.low = 0;
    this.high = MAX32;
    this.carry = 0;
    this.bits = [];
  }

  /** Narrow to [a, b) of 2^30 (range.c:319-338). Throws when the interval is invalid or collapses. */
  narrow(a, b) {
    const w = this.high - this.low + 1;
    const lo = scaled(a, w);
    const up = scaled(b, w);
    if (!(a >= 0 && a < b && b <= TOTAL) || lo >= up || up > w) throw new Error("interval");
    const old = this.low;
    this.low = old + lo;
    this.high = old + up - 1;
    while ((this.low >>> 31) === (this.high >>> 31)) { // range.c:103-119
      const bit = this.low >>> 31;
      this.bits.push(bit);
      const c = (1 + bit - (old >>> 31)) & 1;
      while (this.carry) { this.bits.push(c); this.carry--; }
      this.low = (this.low & 0x7fffffff) * 2;
      this.high = (this.high & 0x7fffffff) * 2 + 1;
    }
    while ((this.low >>> 30) + 1 === (this.high >>> 30)) { // range.c:120-130
      this.carry++;
      this.low = (this.low >>> 31) * T31 + (this.low & 0x3fffffff) * 2;
      this.high = (this.high >>> 31) * T31 + (this.high & 0x3fffffff) * 2 + 1;
    }
  }

  /** Terminate (range.c:215-229): bit `low >>> 31`, `carry` one bits, left-pad to a byte. Returns [bytes, padding]. */
  finish() {
    this.bits.push(this.low >>> 31);
    while (this.carry) { this.bits.push(1); this.carry--; }
    const n = this.bits.length;
    const pad = (8 - (n % 8)) % 8;
    const out = new Uint8Array((n + 7) >> 3);
    for (let i = 0; i < n; i++) {
      const p = i + pad;
      if (this.bits[i]) out[p >> 3] |= 0x80 >> (p & 7);
    }
    return [out, pad];
  }
}

export class RangeDecoder {
  /** `data` is a Uint8Array; reading starts at bit `padding`. Past the end: 31 one bits, then StopIteration (range.c:48-75). */
  constructor(data, padding) {
    this.d = data;
    this.pos = padding;
    this.end = data.length * 8;
    this.trail = 31;
    this.low = 0;
    this.high = MAX32;
    this.code = 0;
    for (let i = 0; i < 32; i++) this.code = this.code * 2 + this.readBit();
  }

  readBit() {
    if (this.pos < this.end) {
      const b = (this.d[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
      this.pos++;
      return b;
    }
    if (this.trail) { this.trail--; return 1; }
    throw new Error("StopIteration");
  }

  /** [width, pos]: the interval width and the code offset inside it, as the head search needs them. */
  window() { return [this.high - this.low + 1, this.code - this.low]; }

  /** narrow(test = 1): apply [a, b) only if the code value lies inside it; otherwise return false, state untouched. */
  accept(a, b) {
    if (!(a >= 0 && a < b && b <= TOTAL)) return false;
    const w = this.high - this.low + 1;
    const lo = scaled(a, w);
    const up = scaled(b, w);
    const p = this.code - this.low;
    if (!(lo <= p && p < up)) return false;
    if (lo >= up || up > w) throw new Error("collapsed");
    const old = this.low;
    this.low = old + lo;
    this.high = old + up - 1;
    while ((this.low >>> 31) === (this.high >>> 31)) { // range.c:103-119
      this.code = (this.code & 0x7fffffff) * 2 + this.readBit();
      this.low = (this.low & 0x7fffffff) * 2;
      this.high = (this.high & 0x7fffffff) * 2 + 1;
    }
    while ((this.low >>> 30) + 1 === (this.high >>> 30)) { // range.c:120-130
      this.code = (this.code >>> 31) * T31 + (this.code & 0x3fffffff) * 2 + this.readBit();
      this.low = (this.low >>> 31) * T31 + (this.low & 0x3fffffff) * 2;
      this.high = (this.high >>> 31) * T31 + (this.high & 0x3fffffff) * 2 + 1;
    }
    return true;
  }
}

/** Largest b in [0, 2^30) with (b / 2^30) * w < pos + 1, i.e. scaled(b, w) <= pos. Bisection, float64 as in range.c. */
export function bstar(w, pos) {
  let lo = 0;
  let hi = TOTAL;
  const p1 = pos + 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((mid / TOTAL) * w < p1) lo = mid; else hi = mid;
  }
  return lo;
}
