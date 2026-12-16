// Values and the key/value cache write (DESIGN.md 1.2, L4 and L6; cache layout 4.3).
// kv_write: for every row of the step, before any row attends: cs = slot_of(pos); K[slot, j, cs] = K8[r, j];
//   V[slot, j, cs] = V8[r, j]; kpos[slot, cs] = pos. slot_of(pos) = pos < sinks + Wr ? pos : sinks + (pos - sinks) % Wr
//   for a ring layer, else pos. Cache: K, V u32 [slots, HK, n, 32]; kpos i32 [slots, n]; cslot i32 [R] for the taps.

struct KvP { R: u32, n: u32, ring: u32, sinks: u32, Wr: u32, HK: u32, vcol: u32, _pad: u32 }

@group(0) @binding(0) var<storage, read> kK8: array<u32>;           // [R, HK, 32]
@group(0) @binding(1) var<storage, read> kV8: array<u32>;           // [R, HK, 32]
@group(0) @binding(2) var<storage, read> kslot: array<i32>;         // [R]
@group(0) @binding(3) var<storage, read> kpos_in: array<i32>;       // [R]
@group(0) @binding(4) var<storage, read_write> cK: array<u32>;      // [slots, HK, n, 32]
@group(0) @binding(5) var<storage, read_write> cV: array<u32>;
@group(0) @binding(6) var<storage, read_write> ckpos: array<i32>;   // [slots, n]
@group(0) @binding(7) var<storage, read_write> kcs: array<i32>;     // [R]
@group(0) @binding(8) var<uniform> kp: KvP;

fn slot_of(pos: u32) -> u32 {
  if (kp.ring == 0u || pos < kp.sinks + kp.Wr) { return pos; }
  return kp.sinks + (pos - kp.sinks) % kp.Wr;
}

@compute @workgroup_size(256)
fn kv_write(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let sl = u32(kslot[r]);
  let pos = u32(kpos_in[r]);
  let cs = slot_of(pos);
  let j = t >> 5u;
  let w = t & 31u;
  if (j < kp.HK) {
    let dst = ((sl * kp.HK + j) * kp.n + cs) * 32u + w;
    cK[dst] = kK8[(r * kp.HK + j) * 32u + w];
    cV[dst] = kV8[(r * kp.HK + j) * 32u + w];
  }
  if (t == 0u) {
    ckpos[sl * kp.n + cs] = i32(pos);
    kcs[r] = i32(cs);
  }
}
