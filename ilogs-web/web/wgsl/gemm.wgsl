// U5 GEMM: int8 activations X [R, K] x int8 weights W [N, K] (both row-major, packed 4 per u32,
// little-endian, so K4 = K/4 words per row) -> i32 accumulators. dot4I8Packed needs the
// WGSL feature packed_4x8_integer_dot_product. Exact because 127^2 * K < 2^31 (DESIGN 3).
// No epilogue here: requant (acc*m etc.) belongs to the U7/U9 kernels (DESIGN 4.4 fuses it
// only for the qkv/o/gu sites, which those units own).
//
// Entry points (all one invocation per output; any tiling gives the same integers):
//   gemm         acc[r*N + n]                    plain GEMM
//   gemm_blk     part[(r*N + n)*NB + c]          int-v3 down GEMM: per-block i32 partials,
//                                                block = BLK/4 words (BLK = 128 -> 32 words)
//   gemm_blk_sum p[r*N + n] = sum_c part_c << e[r*NB + c] as I64 {lo, hi} (2 u32 per element).
//                Needs web/wgsl/i64.wgsl prepended (i64.wgsl exists; the test prepends it).
// Bindings: 0 X, 1 W, 2 out, 3 dims (u32 [R, N, K4, NB]), 4 e (i32 [R*NB], gemm_blk_sum only).
// Tiling hook: WG (workgroup size over n) is overridable; rows go on dispatch y, so a tiled
// variant can later map a tile of rows per workgroup without changing the bindings.
override WG: u32 = 64u;
override BLK4: u32 = 32u;   // words per block (128 / 4)

@group(0) @binding(0) var<storage, read> X: array<u32>;
@group(0) @binding(1) var<storage, read> W: array<u32>;
@group(0) @binding(2) var<storage, read_write> OUT: array<u32>;
@group(0) @binding(3) var<storage, read> DIMS: array<u32>;

fn dot_range(r: u32, n: u32, k4: u32, w0: u32, w1: u32) -> i32 {
  var acc: i32 = 0;
  let xb = r * k4;
  let wb = n * k4;
  for (var w = w0; w < w1; w++) {
    acc += dot4I8Packed(X[xb + w], W[wb + w]);
  }
  return acc;
}

@compute @workgroup_size(WG)
fn gemm(@builtin(global_invocation_id) id: vec3u) {
  let N = DIMS[1];
  let n = id.x; let r = id.y;
  if (n >= N || r >= DIMS[0]) { return; }
  OUT[r * N + n] = bitcast<u32>(dot_range(r, n, DIMS[2], 0u, DIMS[2]));
}

@compute @workgroup_size(WG)
fn gemm_blk(@builtin(global_invocation_id) id: vec3u) {
  let N = DIMS[1]; let NB = DIMS[3];
  let n = id.x; let r = id.y;
  if (n >= N || r >= DIMS[0]) { return; }
  for (var c = 0u; c < NB; c++) {
    OUT[(r * N + n) * NB + c] = bitcast<u32>(dot_range(r, n, DIMS[2], c * BLK4, (c + 1u) * BLK4));
  }
}

