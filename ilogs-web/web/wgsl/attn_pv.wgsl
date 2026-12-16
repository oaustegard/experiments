// Attention, pass 2 of 2 (DESIGN.md 1.2 L7 and L8): weighted values, the rounded divide by l, and the a site.
// One workgroup of 128 threads per (row r, q head h); thread d owns output dimension d.
//   acc[d] = sum_k P[k] * V8[slot, j, k, d]                    (|acc| <= 4095 * 127 * 1028 < 2^29)
//   o[d]   = sign(acc) * (((|acc| << 16) + (l >> 1)) // l)    (three u32 divides, valid for l < 2^23)
//   A8     = clamp(requant(o << ev[j, d], sa), +-127)          (o << ev <= 8,323,073 << 3 < 2^27)
// P comes from attn_p, zero for keys the row does not see.

struct PvP { n: u32, sa: i32, _a: u32, _b: u32 }

override H: u32 = 16u;
override HK: u32 = 8u;

@group(0) @binding(0) var<storage, read> vP: array<u32>;          // [R, H, n]
@group(0) @binding(1) var<storage, read> vV: array<u32>;          // [slots, HK, n, 32] packed int8 cache
@group(0) @binding(2) var<storage, read> vrow: array<i32>;        // [R, 2]: slot, position
@group(0) @binding(3) var<storage, read> vML: array<i32>;         // [R, H, 2]: M, l
@group(0) @binding(4) var<storage, read> vev: array<i32>;         // [HK, 128]
@group(0) @binding(5) var<storage, read_write> vacc: array<i32>;  // [R, H, 128] tap
@group(0) @binding(6) var<storage, read_write> vo: array<i32>;    // [R, H, 128] tap
@group(0) @binding(7) var<storage, read_write> vA8: array<u32>;   // [R, H * 32] packed int8
@group(0) @binding(8) var<uniform> vp: PvP;

var<workgroup> pw: array<u32, 128>;
var<workgroup> ab: array<i32, 128>;

@compute @workgroup_size(128)
fn attn_pv(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let h = wg.y;
  let j = h / (H / HK);
  let rh = r * H + h;
  let n = vp.n;
  let slot = u32(vrow[r * 2u]);
  let vb = (slot * HK + j) * n * 32u + t / 4u;
  let bsh = 8u * (3u - t % 4u);
  let pb = rh * n;
  var acc = 0;
  for (var k0 = 0u; k0 < n; k0 = k0 + 128u) {
    workgroupBarrier();
    pw[t] = select(0u, vP[pb + k0 + t], k0 + t < n);
    workgroupBarrier();
    let kn = min(128u, n - k0);
    for (var i = 0u; i < kn; i = i + 1u) {
      let P = pw[i];
      if (P != 0u) {
        let v = bitcast<i32>(vV[vb + (k0 + i) * 32u] << bsh) >> 24u;
        acc = acc + i32(P) * v;
      }
    }
  }
  let l = u32(vML[rh * 2u + 1u]);
  let A = u32(abs(acc));
  let q1 = A / l;
  let t2 = (A % l) << 8u;
  let t3 = ((t2 % l) << 8u) + (l >> 1u);
  let mag = i32((q1 << 16u) + ((t2 / l) << 8u) + t3 / l);
  let o = select(mag, -mag, acc < 0);
  vacc[rh * 128u + t] = acc;
  vo[rh * 128u + t] = o;
  let x = o << u32(vev[j * 128u + t]);
  var a: i32;
  if (vp.sa > 0) { a = (x + (1 << u32(vp.sa - 1))) >> u32(vp.sa); } else { a = x << u32(-vp.sa); }
  ab[t] = clamp(a, -127, 127);
  workgroupBarrier();
  if (t < 32u) {
    var w = 0u;
    for (var i = 0u; i < 4u; i = i + 1u) { w = w | ((bitcast<u32>(ab[t * 4u + i]) & 0xffu) << (8u * i)); }
    vA8[rh * 32u + t] = w;
  }
}
