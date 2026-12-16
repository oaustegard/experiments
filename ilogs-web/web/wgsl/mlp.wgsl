// silu(g) * u and the block-scaled d site (DESIGN.md 1.2, L12 and L13). Needs i64.wgsl prepended.
// One workgroup of 128 threads per (row, 128-block); thread i owns channel 128 j + i. Per channel, from the gu
// epilogue's output gu = [g (3072) | u (3072)]:
//   a = |g|; idx = min(a >> 6, 1024); fr = idx >= 1024 ? 0 : a & 63; s0 = sig[idx]
//   sg = s0 + (((sig[idx + 1] - s0) * fr + 32) >> 6); g < 0: sg = 65536 - sg
//   t = (g * sg + 2^15) >> 16; h = (t * u + 2^11) >> 12                      (I64: g * sg < 2^44, t * u < 2^56)
//   hb = clamp(h, +-(127 << 20)); per block: e = max(bitlen(max|hb|) - 7, 0); D8 = clamp(requant(hb, e), +-127)
// Outputs D8 packed four int8 per u32 [R, 768], De [R, 24], and h as I64 pairs [R, 3072, 2] for the taps.


@group(0) @binding(0) var<storage, read> mgu: array<i32>;          // [R, 6144]
@group(0) @binding(1) var<storage, read> msig: array<i32>;         // [1026]
@group(0) @binding(2) var<storage, read_write> mD8: array<u32>;    // [R, 768]
@group(0) @binding(3) var<storage, read_write> mDe: array<i32>;    // [R, 24]
@group(0) @binding(4) var<storage, read_write> mh: array<u32>;     // [R, 3072, 2]

const CAP: i32 = 127 << 20u;

var<workgroup> bmax: array<u32, 128>;
var<workgroup> bout: array<i32, 128>;

@compute @workgroup_size(128)
fn silu_block(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let j = wg.y;
  let c = j * 128u + t;
  let g = mgu[r * 6144u + c];
  let u = mgu[r * 6144u + 3072u + c];
  let a = mag32(g);
  let idx = min(a >> 6u, 1024u);
  let fr = select(i32(a & 63u), 0, idx >= 1024u);
  let s0 = msig[idx];
  var sg = s0 + (((msig[idx + 1u] - s0) * fr + 32) >> 6u);
  if (g < 0) { sg = 65536 - sg; }
  let tt = to_i32(rq64(smul(g, u32(sg)), 16));
  let h = rq64(smul_i64(tt, i64_of_i32(u)), 12);
  mh[(r * 3072u + c) * 2u] = h.lo;
  mh[(r * 3072u + c) * 2u + 1u] = h.hi;
  let hb = clamp64(h, CAP);
  bmax[t] = mag32(hb);
  workgroupBarrier();
  for (var s = 64u; s > 0u; s = s >> 1u) {
    if (t < s) { bmax[t] = max(bmax[t], bmax[t + s]); }
    workgroupBarrier();
  }
  let e = max(i32(bitlen(bmax[0])) - 7, 0);
  var d = hb;
  if (e > 0) { d = (hb + (1 << u32(e - 1))) >> u32(e); }
  bout[t] = clamp(d, -127, 127);
  workgroupBarrier();
  if (t < 32u) {
    var w = 0u;
    for (var i = 0u; i < 4u; i = i + 1u) { w = w | ((bitcast<u32>(bout[t * 4u + i]) & 0xffu) << (8u * i)); }
    mD8[r * 768u + j * 32u + t] = w;
  }
  if (t == 0u) { mDe[r * 24u + j] = e; }
}
