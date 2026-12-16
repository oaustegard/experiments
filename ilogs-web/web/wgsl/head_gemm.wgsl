// Head logits over one shard of head rows (cpu.py:269-280, iv3 logits): for row r and packed column c = col0 + i
// (shard row i), l = clamp(requant(dot(X8[r], W[i]) * mv[c] * hr[r], hsh[r]), +-2^30). Needs i64.wgsl prepended.
// |dot| < 2^24 and mv <= 43, so dot * mv < 2^30 is i32; times hr < 2^15 it needs I64. One invocation per (column, row).
// The packed columns are the V real tokens (head.w rows 0 .. V - 1) and then the pairs (pair.out.w), as cpu.set_full_pack.

struct GemmP { col0: u32, ncols: u32, Vc: u32, _a: u32 }

@group(0) @binding(0) var<storage, read> gX8: array<u32>;          // [R, 256]
@group(0) @binding(1) var<storage, read> gW: array<u32>;           // [shard rows, 256]
@group(0) @binding(2) var<storage, read> gmv: array<i32>;          // [Vc]
@group(0) @binding(3) var<storage, read> grow: array<i32>;         // [R, 4]: hr, hsh, rs, rs0
@group(0) @binding(4) var<storage, read_write> glg: array<i32>;    // [R, Vc]
@group(0) @binding(5) var<uniform> gp: GemmP;

@compute @workgroup_size(64)
fn head_gemm(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let r = id.y;
  if (i >= gp.ncols) { return; }
  let xb = r * 256u;
  let wb = i * 256u;
  var acc = 0;
  for (var w = 0u; w < 256u; w = w + 1u) { acc = acc + dot4I8Packed(gX8[xb + w], gW[wb + w]); }
  let c = gp.col0 + i;
  let p = smul(acc * gmv[c], u32(grow[r * 4u]));
  glg[r * gp.Vc + c] = clamp64(rq64(p, grow[r * 4u + 1u]), 1 << 30u);
}
