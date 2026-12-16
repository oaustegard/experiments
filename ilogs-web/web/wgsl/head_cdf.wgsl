// Integer CDF of the head and the symbol search (cpu.py:283-340; metal.py head_cdf, 592-690), one workgroup of 256
// threads per query row. Needs i64.wgsl prepended. Over the Vc packed columns of the logits row l:
//   M = max l; w_j = tab[min(M - l_j, 17407)] (<= 2^24); P_j = w_0 + .. + w_j (I64); C = P_{Vc-1}
//   k = max(bitlen(C) - 32, 0); Cs = C >> k; Bq = 2^30 - 2 Vc
//   q(P, j) = 0 for j <= 0, else A - ((A Lm) >> 16) + 2 j + [j > dd] Rm, A = ((P >> k) Bq) // Cs, Rm = (Bq Lm) >> 16
//     (the v20 n-gram mixture: dd the draft column, -1 none, Lm its weight; Lm = 0 is the plain CDF)
//   cdf(j) = q(P_{j-1}, j). mode 0: s = #{j in 1..Vc : cdf(j) <= b*}; mode 1: s = the key (a packed column)
//   out (s, cdf(s), cdf(s + 1)), with P indices clamped to 0..Vc-1 as the reference's gather.
// The plain search needs no division: cdf(j) <= b iff (P_{j-1} >> k) Bq < (b - 2j + 1) Cs (both sides < 2^62).
// Thread t owns the contiguous columns [t per, (t + 1) per); only the thread holding the boundary walks its range.

struct CdfP { Vc: u32, mode: u32, useSel: u32, mix: u32 }

@group(0) @binding(0) var<storage, read> clg: array<i32>;          // [rows, Vc] logits
@group(0) @binding(1) var<storage, read> ctab: array<i32>;         // [17408] exp_cdf
@group(0) @binding(2) var<storage, read> ckey: array<i32>;         // [n]: b* (mode 0) or packed column (mode 1)
@group(0) @binding(3) var<storage, read> csel: array<u32>;         // [n]: logits row of each query (useSel)
@group(0) @binding(4) var<storage, read> cdl: array<i32>;          // [n, 2]: draft column (-1 none), weight L (mix)
@group(0) @binding(5) var<storage, read_write> cout: array<i32>;   // [n, 4]: s, cdf(s), cdf(s + 1), M
@group(0) @binding(6) var<uniform> cp: CdfP;

var<workgroup> slo: array<u32, 256>;
var<workgroup> shi: array<u32, 256>;
var<workgroup> red: array<i32, 256>;
var<workgroup> fnd: array<u32, 4>;

fn bitlen64(a: I64) -> u32 { return select(bitlen(a.lo), 32u + bitlen(a.hi), a.hi != 0u); }

// floor(n / d) for a quotient below 2^32 (n.hi < d): restoring division over the 32 low bits
fn udiv_q32(n: I64, d: u32) -> u32 {
  var r = n.hi;
  var q = 0u;
  for (var i = 0u; i < 32u; i = i + 1u) {
    let top = r >> 31u;
    r = (r << 1u) | ((n.lo >> (31u - i)) & 1u);
    q = q << 1u;
    if (top != 0u || r >= d) { r = r - d; q = q | 1u; }
  }
  return q;
}

struct Q { k: u32, Cs: u32, Bq: u32, Lm: u32, dd: i32, Rm: u32 }

fn qmix(P: I64, jq: i32, c: Q) -> i32 {
  if (jq <= 0) { return 0; }
  let A = udiv_q32(umul32(lsr64(P, c.k).lo, c.Bq), c.Cs);
  return i32(A - lsr64(umul32(A, c.Lm), 16u).lo) + 2 * jq + select(0, i32(c.Rm), jq > c.dd);
}

fn qle(P: I64, jq: i32, b: i32, c: Q) -> bool {
  if (c.Lm != 0u) { return qmix(P, jq, c) <= b; }
  if (jq <= 0) { return 0 <= b; }
  let rr = b - 2 * jq + 1;
  if (rr <= 0) { return false; }
  return !ule64(umul32(u32(rr), c.Cs), umul32(lsr64(P, c.k).lo, c.Bq));
}

@compute @workgroup_size(256)
fn head_cdf(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let row = wg.x;
  let Vc = cp.Vc;
  let ar = select(row, csel[row], cp.useSel != 0u);
  let base = ar * Vc;
  // row max
  var mx = -2147483647 - 1;
  for (var j = t; j < Vc; j = j + 256u) { mx = max(mx, clg[base + j]); }
  red[t] = mx;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) {
    if (t < s) { red[t] = max(red[t], red[t + s]); }
    workgroupBarrier();
  }
  let M = red[0];
  workgroupBarrier();
  // per-thread sums of w over contiguous ranges, then an inclusive scan of them
  let per = (Vc + 255u) / 256u;
  let j0 = min(t * per, Vc);
  let j1 = min(j0 + per, Vc);
  var loc = I64(0u, 0u);
  for (var j = j0; j < j1; j = j + 1u) {
    loc = add64(loc, i64_of_u32(u32(ctab[min(bitcast<u32>(M) - bitcast<u32>(clg[base + j]), 17407u)])));
  }
  slo[t] = loc.lo;
  shi[t] = loc.hi;
  workgroupBarrier();
  for (var o = 1u; o < 256u; o = o << 1u) {
    var v = I64(0u, 0u);
    if (t >= o) { v = I64(slo[t - o], shi[t - o]); }
    workgroupBarrier();
    if (t >= o) { let z = add64(I64(slo[t], shi[t]), v); slo[t] = z.lo; shi[t] = z.hi; }
    workgroupBarrier();
  }
  let C = I64(slo[255], shi[255]);
  var c: Q;
  c.k = u32(max(i32(bitlen64(C)) - 32, 0));
  c.Cs = lsr64(C, c.k).lo;
  c.Bq = (1u << 30u) - 2u * Vc;
  c.dd = -1;
  c.Lm = 0u;
  if (cp.mix != 0u) {
    c.dd = cdl[row * 2u];
    c.Lm = select(0u, u32(cdl[row * 2u + 1u]), c.dd >= 0);
  }
  c.Rm = lsr64(umul32(c.Bq, c.Lm), 16u).lo;
  let Pin = I64(slo[t], shi[t]);                                       // P_{j1 - 1}
  var Pex = I64(0u, 0u);                                               // P_{j0 - 1}
  if (t > 0u) { Pex = I64(slo[t - 1u], shi[t - 1u]); }
  var s: i32;
  if (cp.mode == 0u) {
    let b = ckey[row];
    var cnt = 0;
    if (j0 < j1) {
      if (qle(Pin, i32(j1), b, c)) {
        cnt = i32(j1 - j0);
      } else if (t == 0u || qle(Pex, i32(j0), b, c)) {
        var P = Pex;
        for (var j = j0; j < j1; j = j + 1u) {
          P = add64(P, i64_of_u32(u32(ctab[min(bitcast<u32>(M) - bitcast<u32>(clg[base + j]), 17407u)])));
          if (qle(P, i32(j) + 1, b, c)) { cnt = cnt + 1; }
        }
      }
    }
    workgroupBarrier();
    red[t] = cnt;
    workgroupBarrier();
    for (var o = 128u; o > 0u; o = o >> 1u) {
      if (t < o) { red[t] = red[t] + red[t + o]; }
      workgroupBarrier();
    }
    s = red[0];
  } else {
    s = ckey[row];
  }
  // P_{min(s, Vc) - 1} and P_{min(s + 1, Vc) - 1}; an index below 0 leaves 0
  let ilo = min(s, i32(Vc)) - 1;
  let ihi = min(s + 1, i32(Vc)) - 1;
  if (t == 0u) { fnd[0] = 0u; fnd[1] = 0u; fnd[2] = 0u; fnd[3] = 0u; }
  workgroupBarrier();
  let has = (ilo >= i32(j0) && ilo < i32(j1)) || (ihi >= i32(j0) && ihi < i32(j1));
  if (has) {
    var P = Pex;
    for (var j = j0; j < j1; j = j + 1u) {
      P = add64(P, i64_of_u32(u32(ctab[min(bitcast<u32>(M) - bitcast<u32>(clg[base + j]), 17407u)])));
      if (i32(j) == ilo) { fnd[0] = P.lo; fnd[1] = P.hi; }
      if (i32(j) == ihi) { fnd[2] = P.lo; fnd[3] = P.hi; }
    }
  }
  workgroupBarrier();
  if (t == 0u) {
    cout[row * 4u] = s;
    cout[row * 4u + 1u] = qmix(I64(fnd[0], fnd[1]), s, c);
    cout[row * 4u + 2u] = qmix(I64(fnd[2], fnd[3]), s + 1, c);
    cout[row * 4u + 3u] = M;
  }
}
