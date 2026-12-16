// I64 library for ilogs-web: two's complement 64-bit integers on u32 pairs. No floats anywhere.
// Layout {lo, hi} is byte-identical to a little-endian int64.
// Prepend this file to a kernel's source. Tested by test/units/i64.js against JS BigInt.
// Traps (DESIGN.md 2.4): runtime shift counts are taken mod 32, so every variable shift
// branches on k == 0 and k >= 32; loop-local vars are explicitly initialised.

struct I64 { lo: u32, hi: u32 }

fn i64_of_i32(x: i32) -> I64 { return I64(bitcast<u32>(x), select(0u, 0xffffffffu, x < 0)); }
fn i64_of_u32(x: u32) -> I64 { return I64(x, 0u); }

fn is_neg64(a: I64) -> bool { return (a.hi >> 31u) != 0u; }

fn add64(a: I64, b: I64) -> I64 {
  let lo = a.lo + b.lo;
  let c = select(0u, 1u, lo < a.lo);
  return I64(lo, a.hi + b.hi + c);
}
fn sub64(a: I64, b: I64) -> I64 {
  let lo = a.lo - b.lo;
  let br = select(0u, 1u, a.lo < b.lo);
  return I64(lo, a.hi - b.hi - br);
}
fn neg64(a: I64) -> I64 { return sub64(I64(0u, 0u), a); }
fn abs64(a: I64) -> I64 {
  if (is_neg64(a)) { return neg64(a); }
  return a;
}

// signed compare: -1, 0, 1
fn cmp64(a: I64, b: I64) -> i32 {
  let ah = bitcast<i32>(a.hi);
  let bh = bitcast<i32>(b.hi);
  if (ah < bh) { return -1; }
  if (ah > bh) { return 1; }
  if (a.lo < b.lo) { return -1; }
  if (a.lo > b.lo) { return 1; }
  return 0;
}
// unsigned a <= b
fn ule64(a: I64, b: I64) -> bool {
  return (a.hi < b.hi) || (a.hi == b.hi && a.lo <= b.lo);
}

// k in 0..63 (k >= 64 gives 0)
fn shl64(a: I64, k: u32) -> I64 {
  if (k == 0u) { return a; }
  if (k >= 64u) { return I64(0u, 0u); }
  if (k >= 32u) { return I64(0u, a.lo << (k - 32u)); }
  return I64(a.lo << k, (a.hi << k) | (a.lo >> (32u - k)));
}
// logical right shift
fn lsr64(a: I64, k: u32) -> I64 {
  if (k == 0u) { return a; }
  if (k >= 64u) { return I64(0u, 0u); }
  if (k >= 32u) { return I64(a.hi >> (k - 32u), 0u); }
  return I64((a.lo >> k) | (a.hi << (32u - k)), a.hi >> k);
}
// arithmetic right shift = floor(a / 2^k) (the reference's fshr); k >= 64 gives 0 or -1
fn asr64(a: I64, k: u32) -> I64 {
  let sg = select(0u, 0xffffffffu, is_neg64(a));
  if (k == 0u) { return a; }
  if (k >= 64u) { return I64(sg, sg); }
  if (k >= 32u) { return I64(bitcast<u32>(bitcast<i32>(a.hi) >> (k - 32u)), sg); }
  return I64((a.lo >> k) | (a.hi << (32u - k)), bitcast<u32>(bitcast<i32>(a.hi) >> k));
}

// 32 x 32 -> 64 unsigned, four 16-bit limb products
fn umul32(a: u32, b: u32) -> I64 {
  let a0 = a & 0xffffu; let a1 = a >> 16u;
  let b0 = b & 0xffffu; let b1 = b >> 16u;
  let p00 = a0 * b0; let p01 = a0 * b1; let p10 = a1 * b0; let p11 = a1 * b1;
  let mid = (p00 >> 16u) + (p01 & 0xffffu) + (p10 & 0xffffu);
  return I64((p00 & 0xffffu) | (mid << 16u),
             p11 + (p01 >> 16u) + (p10 >> 16u) + (mid >> 16u));
}
fn mag32(x: i32) -> u32 { return select(bitcast<u32>(x), 0u - bitcast<u32>(x), x < 0); }

// i32 * u32, exact (sign-magnitude)
fn smul(a: i32, m: u32) -> I64 {
  let r = umul32(mag32(a), m);
  if (a < 0) { return neg64(r); }
  return r;
}
// i64 * u32 modulo 2^64 (exact whenever the true product fits in i64)
fn smul64(p: I64, m: u32) -> I64 {
  let q = abs64(p);
  var r = umul32(q.lo, m);
  r.hi = r.hi + q.hi * m;
  if (is_neg64(p)) { return neg64(r); }
  return r;
}
// i32 * i64 modulo 2^64 (exact whenever the true product fits in i64)
fn smul_i64(a: i32, p: I64) -> I64 {
  let mg = mag32(a);
  let q = abs64(p);
  var r = umul32(q.lo, mg);
  r.hi = r.hi + q.hi * mg;
  if ((a < 0) != is_neg64(p)) { return neg64(r); }
  return r;
}

// requant: floor(p / 2^sh + 1/2) = (p + 2^(sh-1)) >> sh; sh <= 0 shifts left by -sh. sh in -63..63
fn rq64(p: I64, sh: i32) -> I64 {
  if (sh <= 0) { return shl64(p, u32(-sh)); }
  let half = shl64(I64(1u, 0u), u32(sh - 1));
  return asr64(add64(p, half), u32(sh));
}

// range checks and conversions
fn fits_i32(a: I64) -> bool {
  return (a.hi == 0u && a.lo < 0x80000000u) || (a.hi == 0xffffffffu && a.lo >= 0x80000000u);
}
fn to_i32(a: I64) -> i32 { return bitcast<i32>(a.lo); }   // caller has checked fits_i32

// clamp a to [-lim, lim], lim >= 0
fn clamp64(a: I64, lim: i32) -> i32 {
  if (cmp64(a, i64_of_i32(lim)) > 0) { return lim; }
  if (cmp64(a, i64_of_i32(-lim)) < 0) { return -lim; }
  return bitcast<i32>(a.lo);
}
// clamp(x + y, -(2^31-1), 2^31-1); exact for every i64 y (an i64 overflow is detected)
fn sat_add(x: i32, y: I64) -> i32 {
  let xe = i64_of_i32(x);
  let s = add64(xe, y);
  if ((((xe.hi ^ s.hi) & (y.hi ^ s.hi)) >> 31u) != 0u) {
    return select(2147483647, -2147483647, x < 0);
  }
  return clamp64(s, 2147483647);
}

// floor(n / d), n unsigned 64-bit, 1 <= d < 2^24; base-256 long division (remainder < 2^24, r*256+digit fits u32)
fn udiv64_24(n: I64, d: u32) -> I64 {
  var rem = 0u;
  var qh = 0u;
  var ql = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let byte = (n.hi >> (24u - 8u * i)) & 0xffu;
    let cur = (rem << 8u) | byte;
    qh = (qh << 8u) | (cur / d);
    rem = cur % d;
  }
  for (var i = 0u; i < 4u; i = i + 1u) {
    let byte = (n.lo >> (24u - 8u * i)) & 0xffu;
    let cur = (rem << 8u) | byte;
    ql = (ql << 8u) | (cur / d);
    rem = cur % d;
  }
  return I64(ql, qh);
}

// floor(sqrt(n)), n unsigned 64-bit < 2^48 (24 iterations; 23 suffice below 2^46)
fn isqrt64(n: I64) -> u32 {
  var r = 0u;
  for (var i = 0u; i < 24u; i = i + 1u) {
    let c = r | (1u << (23u - i));
    if (ule64(umul32(c, c), n)) { r = c; }
  }
  return r;
}

fn bitlen(x: u32) -> u32 { return 32u - countLeadingZeros(x); }
