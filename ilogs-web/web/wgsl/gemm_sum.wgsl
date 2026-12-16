// Appended after i64.wgsl + gemm.wgsl by the loader: block shift-add of the down GEMM.
@group(0) @binding(4) var<storage, read> E: array<i32>;

@compute @workgroup_size(WG)
fn gemm_blk_sum(@builtin(global_invocation_id) id: vec3u) {
  let N = DIMS[1]; let NB = DIMS[3];
  let n = id.x; let r = id.y;
  if (n >= N || r >= DIMS[0]) { return; }
  var p = I64(0u, 0u);
  for (var c = 0u; c < NB; c++) {
    let a = dot_range(r, n, DIMS[2], c * BLK4, (c + 1u) * BLK4);
    p = add64(p, shl64(i64_of_i32(a), u32(E[r * NB + c])));
  }
  let o = (r * N + n) * 2u;
  OUT[o] = p.lo; OUT[o + 1u] = p.hi;
}
