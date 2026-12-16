// Final norm of the head (iv2.norm8 with Gf, cpu.py:269-276), one workgroup of 256 threads per row of x [R, 1024].
// Needs i64.wgsl prepended. Per row:
//   s0 = max(bitlen(max|x|) - 18, 0); xs = x >> s0; n = isqrt(sum xs^2) + 1
//   u = xs * Gf (|u| < 2^32, I64); M = max(1, max|u|); X8 = sign(u) * ((254 |u| + M) // (2 M))   (quotient <= 127)
//   v = (M << 16) // n; rs0 = max(bitlen(v) - 16, 0); rs = v >> rs0                                (iv2 rowscale)
//   hs = rs * mh; hb = max(bitlen(hs) - 15, 0); hr = hs >> hb; hsh = shh - rs0 - hb                 (the head's row scale)
// Row r of the output is row hsel[r] of x (the rows a step keeps for the head).
// Out: X8 packed [R, 256]; hrow [R, 4] = (hr, hsh, rs, rs0).

struct HeadP { mh: u32, shh: i32, _a: u32, _b: u32 }

@group(0) @binding(0) var<storage, read> hx: array<i32>;          // [R, 1024]
@group(0) @binding(1) var<storage, read> hG: array<i32>;          // [1024] Gf
@group(0) @binding(2) var<storage, read_write> hX8: array<u32>;   // [R, 256]
@group(0) @binding(3) var<storage, read_write> hrow: array<i32>;  // [R, 4]
@group(0) @binding(4) var<uniform> hp: HeadP;
@group(0) @binding(5) var<storage, read> hsel: array<u32>;        // [R]: row of x for each output row

var<workgroup> wmax: array<u32, 256>;
var<workgroup> wlo: array<u32, 256>;
var<workgroup> whi: array<u32, 256>;

fn bitlen64(a: I64) -> u32 { return select(bitlen(a.lo), 32u + bitlen(a.hi), a.hi != 0u); }

fn wg_max(t: u32, v: u32) -> u32 {
  wmax[t] = v;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s = s >> 1u) {
    if (t < s) { wmax[t] = max(wmax[t], wmax[t + s]); }
    workgroupBarrier();
  }
  let m = wmax[0];
  workgroupBarrier();
  return m;
}

@compute @workgroup_size(256)
fn head_norm(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let base = hsel[r] * 1024u + t * 4u;
  var v: array<i32, 4>;
  var m = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) { v[i] = hx[base + i]; m = max(m, mag32(v[i])); }
  let s0 = u32(max(i32(bitlen(wg_max(t, m))) - 18, 0));
  var acc = I64(0u, 0u);
  var u: array<I64, 4>;
  var um = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let xs = v[i] >> s0;
    let a = mag32(xs);
    acc = add64(acc, umul32(a, a));
    u[i] = smul_i64(xs, i64_of_i32(hG[t * 4u + i]));
    um = max(um, abs64(u[i]).lo);          // |u| < 2^32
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
  let M = max(wg_max(t, um), 1u);
  var word = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let a = abs64(u[i]).lo;
    let num = add64(umul32(a, 254u), i64_of_u32(M));
    var q = 0u;
    for (var b = 7u; b > 0u; b = b - 1u) {
      let tq = q | (1u << (b - 1u));
      if (ule64(shl64(umul32(M, tq), 1u), num)) { q = tq; }
    }
    let X = select(i32(q), -i32(q), is_neg64(u[i]));
    word = word | ((bitcast<u32>(X) & 0xffu) << (8u * i));
  }
  hX8[r * 256u + t] = word;
  if (t == 0u) {
    let vq = udiv64_24(shl64(i64_of_u32(M), 16u), n);
    let rs0 = u32(max(i32(bitlen64(vq)) - 16, 0));
    let rs = lsr64(vq, rs0).lo;
    let hs = rs * hp.mh;
    let hb = u32(max(i32(bitlen(hs)) - 15, 0));
    hrow[r * 4u] = i32(hs >> hb);
    hrow[r * 4u + 1u] = hp.shh - i32(rs0) - i32(hb);
    hrow[r * 4u + 2u] = i32(rs);
    hrow[r * 4u + 3u] = i32(rs0);
  }
}
