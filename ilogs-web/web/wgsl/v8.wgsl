// v8_pack: V8 = clamp(yq[r, vcol + ...], +-127) packed four int8 per u32 -> [R, HK, 32] (DESIGN.md 1.2, L4).

struct KvP { R: u32, n: u32, ring: u32, sinks: u32, Wr: u32, HK: u32, vcol: u32, _pad: u32 }

@group(0) @binding(0) var<storage, read> vyq: array<i32>;           // [R, 4096]
@group(0) @binding(1) var<storage, read_write> vV8: array<u32>;     // [R, HK, 32]
@group(0) @binding(2) var<storage, read> vp: KvP;

@compute @workgroup_size(256)
fn v8_pack(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  if (t >= vp.HK * 32u) { return; }
  var word = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) {
    let v = clamp(vyq[r * 4096u + vp.vcol + t * 4u + i], -127, 127);
    word = word | ((bitcast<u32>(v) & 0xffu) << (8u * i));
  }
  vV8[r * vp.HK * 32u + t] = word;
}
