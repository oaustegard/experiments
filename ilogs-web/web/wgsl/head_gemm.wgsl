// Head logits over the packed columns whose ids fall in one weight shard (cpu.py:109-125 set_vpack, 269-280 logits): for
// row r and packed column j = j0 + i, with id = cols[j] and shard row id - id0,
// l = clamp(requant(dot(X8[r], W[id - id0]) * mv[j] * hr[r], hsh[r]), +-2^30). Needs i64.wgsl prepended.
// |dot| < 2^24 and mv <= 43, so dot * mv < 2^30 is i32; times hr < 2^15 it needs I64. One invocation per (column, row).
// cols is sorted, so the columns of one shard are the contiguous range j0 .. j0 + nj - 1; mv is gathered per column.
// Logits row r is computed from row gsel[r] of X8 and hrow (the head rows a query asks about).

struct GemmP { j0: u32, nj: u32, P: u32, id0: u32 }

@group(0) @binding(0) var<storage, read> gX8: array<u32>;          // [R, 256]
@group(0) @binding(1) var<storage, read> gW: array<u32>;           // [shard rows, 256]
@group(0) @binding(2) var<storage, read> gmv: array<i32>;          // [P] packed
@group(0) @binding(3) var<storage, read> grow: array<i32>;         // [R, 4]: hr, hsh, rs, rs0
@group(0) @binding(4) var<storage, read_write> glg: array<i32>;    // [R, P]
@group(0) @binding(5) var<uniform> gp: GemmP;
@group(0) @binding(6) var<storage, read> gcols: array<i32>;        // [P] id of each packed column, sorted
@group(0) @binding(7) var<storage, read> gsel: array<u32>;         // [R]: head row of each logits row

@compute @workgroup_size(64)
fn head_gemm(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let r = id.y;
  if (i >= gp.nj) { return; }
  let j = gp.j0 + i;
  let hr = gsel[r];
  let xb = hr * 256u;
  let wb = (u32(gcols[j]) - gp.id0) * 256u;
  var acc = 0;
  for (var w = 0u; w < 256u; w = w + 1u) { acc = acc + dot4I8Packed(gX8[xb + w], gW[wb + w]); }
  let p = smul(acc * gmv[j], u32(grow[hr * 4u]));
  glg[r * gp.P + j] = clamp64(rq64(p, grow[hr * 4u + 1u]), 1 << 30u);
}
