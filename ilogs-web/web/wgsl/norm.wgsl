// Static norm of one layer site (DESIGN.md 1.2, L1 and L10), one workgroup per row of 1024 values.
// Needs i64.wgsl prepended. Per row:
//   s0 = max(bitlen(max|x|) - 18, 0); xs = x >> s0; n = isqrt(sum xs^2) + 1; R = (mN << 30) // n
//   y = (xs * R + 2^15) >> 16; X8 = clamp((y * G + 2^(shN-1)) >> shN, +-127)
// Output X8 packed four int8 per u32 (the GEMM's operand layout). dbg gets (s0, n, R.lo, R.hi) per row.
// Bounds (DESIGN.md 2.2): abs(xs) <= 2^18, sum xs^2 <= 2^46, n <= 2^23 + 1, R < 2^45, abs(xs * R) < 2^45.

struct NormP { R: u32, mN: u32, shN: u32, _pad: u32 }

@group(0) @binding(0) var<storage, read> nx: array<i32>;          // [R, 1024]
@group(0) @binding(1) var<storage, read> nG: array<i32>;          // [1024]
@group(0) @binding(2) var<storage, read_write> nX8: array<u32>;   // [R, 256] packed int8
@group(0) @binding(3) var<storage, read_write> ndbg: array<u32>;  // [R, 4]
@group(0) @binding(4) var<storage, read> np: NormP;

var<workgroup> wmax: array<u32, 256>;
var<workgroup> wlo: array<u32, 256>;
var<workgroup> whi: array<u32, 256>;

@compute @workgroup_size(256)
fn norm8(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;                       // one workgroup per row; dispatch exactly R workgroups
  let base = r * 1024u + t * 4u;
  var v: array<i32, 4>;
  var m = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    v[i] = nx[base + i];
    m = max(m, mag32(v[i]));
  }
  wmax[t] = m;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) {
    if (t < s) { wmax[t] = max(wmax[t], wmax[t + s]); }
    workgroupBarrier();
  }
  let s0 = u32(max(i32(bitlen(wmax[0])) - 18, 0));
  var acc = I64(0u, 0u);
  for (var i = 0u; i < 4u; i = i + 1u) {
    let a = mag32(v[i] >> s0);
    acc = add64(acc, umul32(a, a));
  }
  wlo[t] = acc.lo;
  whi[t] = acc.hi;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) {
    if (t < s) {
      let z = add64(I64(wlo[t], whi[t]), I64(wlo[t + s], whi[t + s]));
      wlo[t] = z.lo;
      whi[t] = z.hi;
    }
    workgroupBarrier();
  }
  let n = isqrt64(I64(wlo[0], whi[0])) + 1u;
  let R = udiv64_24(shl64(i64_of_u32(np.mN), 30u), n);
  var word = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let xs = v[i] >> s0;
    let y = to_i32(asr64(add64(smul_i64(xs, R), I64(32768u, 0u)), 16u));
    let X = clamp64(rq64(smul_i64(nG[t * 4u + i], i64_of_i32(y)), i32(np.shN)), 127);
    word = word | ((bitcast<u32>(X) & 0xffu) << (8u * i));
  }
  nX8[r * 256u + t] = word;
  if (t == 0u) {
    ndbg[r * 4u] = s0;
    ndbg[r * 4u + 1u] = n;
    ndbg[r * 4u + 2u] = R.lo;
    ndbg[r * 4u + 3u] = R.hi;
  }
}
