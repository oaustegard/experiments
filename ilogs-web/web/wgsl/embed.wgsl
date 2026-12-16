// Embedding rows (DESIGN.md 1.2, L0): x = w8[t] * m[t] * 4, one workgroup per output row, 256 threads x 4 values.
// The weight rows live in several pack shards (head.w.0..2, pair.in.w), so the caller binds one shard and its m
// table and passes, per output row, (row within the bound shard, index into the bound m, output row).
// abs(x) <= 127 * 43 * 4 = 21,844, so i32 is exact.

@group(0) @binding(0) var<storage, read> ew: array<u32>;          // [rows, 256] packed int8
@group(0) @binding(1) var<storage, read> em: array<i32>;          // m table of the bound shard
@group(0) @binding(2) var<storage, read> esel: array<vec4u>;      // (w row, m index, out row, 0) per dispatched row
@group(0) @binding(3) var<storage, read_write> ex: array<i32>;    // [R, 1024]

@compute @workgroup_size(256)
fn embed(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let s = esel[wg.x];
  let word = ew[s.x * 256u + t];
  let m4 = em[s.y] * 4;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let w8 = (bitcast<i32>(word << (24u - 8u * i))) >> 24u;   // sign-extend byte i
    ex[s.z * 1024u + t * 4u + i] = w8 * m4;
  }
}
