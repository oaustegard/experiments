// GEMM epilogues (DESIGN.md 1.2, L2, L9, L11, L14). Needs i64.wgsl prepended. One invocation per (row, column).
// col_rq:  y = requant(acc * m[c], sh[c]); columns >= clampFrom are clamped to +-127 (the v columns of qkv), the
//          others are certified to fit i32 (DESIGN.md 2.3).
// res_rq:  x = clamp(x + requant(acc * m[c], sh[c]), +-(2^31 - 1))       (o site)
// res_rq64: x = clamp(x + requant(p * m[c], sh[c]), +-(2^31 - 1)), p I64  (down site after the block sum)

struct EpiP { R: u32, N: u32, clampFrom: u32, _pad: u32 }

@group(0) @binding(0) var<storage, read> eacc: array<i32>;          // [R, N] (res_rq64: [R, N, 2] u32 pairs)
@group(0) @binding(1) var<storage, read> em: array<u32>;            // [N]
@group(0) @binding(2) var<storage, read> esh: array<i32>;           // [N]
@group(0) @binding(3) var<storage, read_write> eout: array<i32>;    // [R, N]: y (col_rq) or x in place
@group(0) @binding(4) var<storage, read> ep: EpiP;

@compute @workgroup_size(64)
fn col_rq(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x;
  let r = g.y;
  if (c >= ep.N) { return; }
  let i = r * ep.N + c;
  let y = rq64(smul(eacc[i], em[c]), esh[c]);
  if (c >= ep.clampFrom) { eout[i] = clamp64(y, 127); } else { eout[i] = to_i32(y); }
}

@compute @workgroup_size(64)
fn res_rq(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x;
  let r = g.y;
  if (c >= ep.N) { return; }
  let i = r * ep.N + c;
  eout[i] = sat_add(eout[i], rq64(smul(eacc[i], em[c]), esh[c]));
}

@compute @workgroup_size(64)
fn res_rq64(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x;
  let r = g.y;
  if (c >= ep.N) { return; }
  let i = r * ep.N + c;
  let p = I64(bitcast<u32>(eacc[2u * i]), bitcast<u32>(eacc[2u * i + 1u]));
  eout[i] = sat_add(eout[i], rq64(smul64(p, em[c]), esh[c]));
}
