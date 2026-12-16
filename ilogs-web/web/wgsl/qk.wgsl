// q and k heads (DESIGN.md 1.2, L3 and L5), one workgroup of 64 threads per (row, head); thread i owns the RoPE
// pair (i, i + 64). Needs i64.wgsl prepended. Heads 0..15 are q (Q15, then Q8 with one power-of-two step per row and
// head), heads 16..23 are k (K8). Per head, on its 128 values raw = yq[r, col0 + 128 h ...]:
//   s0 = max(bitlen(max|raw|) - 18, 0); xs = raw >> s0; s = isqrt(sum xs^2) + 1; Rn = (TQ << 30) // s
//   N = (xs * Rn + 2^29) >> 30; X = (N * G + 2^13) >> 14
//   Ra = (a c - b s + 2^13) >> 14, Rb = (b c + a s + 2^13) >> 14 with a = X[0:64], b = X[64:128]
//   q: Q15 = clamp(requant(R mq, shq), +-16383); e = max(bitlen(max|Q15|) - 7, 0); Q8 = clamp(requant(Q15, e), +-127)
//   k: K8 = clamp(requant(R mk, shk), +-127)
// i32 is exact from N on (DESIGN.md 2.2: N <= 32704, abs(G) <= 16384, RoPE sums <= 757,792,576, R m + half < 2^31).

struct QkP { R: u32, _h: u32, _hk: u32, mq: i32, shq: i32, mk: i32, shk: i32, SH: i32 }

// head counts are pipeline constants so the q/k branch, which holds barriers, is uniform
override H: u32 = 16u;
override HK: u32 = 8u;

@group(0) @binding(0) var<storage, read> qyq: array<i32>;        // [R, 4096] qkv output (q, k, v columns)
@group(0) @binding(1) var<storage, read> qG: array<i32>;         // [256]: Gq[128] then Gk[128]
@group(0) @binding(2) var<storage, read> qrope: array<u32>;      // [rows, 64]: cos low 16 bits, sin high 16 bits
@group(0) @binding(3) var<storage, read> qpos: array<i32>;       // [R]
@group(0) @binding(4) var<storage, read_write> qQ15: array<i32>; // [R, H, 128]
@group(0) @binding(5) var<storage, read_write> qQ8: array<u32>;  // [R, H, 32] packed int8
@group(0) @binding(6) var<storage, read_write> qK8: array<u32>;  // [R, HK, 32] packed int8
@group(0) @binding(7) var<storage, read_write> qexp: array<i32>; // [R, H, 2]: e, SH - e
@group(0) @binding(8) var<uniform> qp: QkP;

const TQ: u32 = 32704u;

var<workgroup> rmax: array<u32, 64>;
var<workgroup> rlo: array<u32, 64>;
var<workgroup> rhi: array<u32, 64>;
var<workgroup> outv: array<i32, 128>;

fn wg_max(t: u32, v: u32) -> u32 {
  rmax[t] = v;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s = s >> 1u) {
    if (t < s) { rmax[t] = max(rmax[t], rmax[t + s]); }
    workgroupBarrier();
  }
  let m = rmax[0];
  workgroupBarrier();
  return m;
}

fn rq32(x: i32, sh: i32) -> i32 {   // requant with sh >= 0, operands certified to fit i32
  if (sh <= 0) { return x; }
  return (x + (1 << u32(sh - 1))) >> u32(sh);
}

fn pack_out(t: u32) -> u32 {        // thread t < 32 packs outv[4t .. 4t + 3]
  var w = 0u;
  for (var i = 0u; i < 4u; i = i + 1u) { w = w | ((bitcast<u32>(outv[t * 4u + i]) & 0xffu) << (8u * i)); }
  return w;
}

@compute @workgroup_size(64)
fn qk_head(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let h = wg.y;                      // 0..H-1 q heads, H..H+HK-1 k heads
  let isq = h < H;
  let base = r * 4096u + h * 128u;   // q heads at cols 0.., k heads right after them (2048..)
  let a0 = qyq[base + t];
  let b0 = qyq[base + t + 64u];
  let s0 = u32(max(i32(bitlen(wg_max(t, max(mag32(a0), mag32(b0))))) - 18, 0));
  let xa = a0 >> s0;
  let xb = b0 >> s0;
  let sq = add64(umul32(mag32(xa), mag32(xa)), umul32(mag32(xb), mag32(xb)));
  rlo[t] = sq.lo;
  rhi[t] = sq.hi;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s = s >> 1u) {
    if (t < s) {
      let z = add64(I64(rlo[t], rhi[t]), I64(rlo[t + s], rhi[t + s]));
      rlo[t] = z.lo;
      rhi[t] = z.hi;
    }
    workgroupBarrier();
  }
  let sn = isqrt64(I64(rlo[0], rhi[0])) + 1u;
  let Rn = udiv64_24(shl64(i64_of_u32(TQ), 30u), sn);
  let half = I64(1u << 29u, 0u);
  let Na = to_i32(asr64(add64(smul_i64(xa, Rn), half), 30u));
  let Nb = to_i32(asr64(add64(smul_i64(xb, Rn), half), 30u));
  let goff = select(128u, 0u, isq);
  let Xa = (Na * qG[goff + t] + (1 << 13u)) >> 14u;
  let Xb = (Nb * qG[goff + t + 64u] + (1 << 13u)) >> 14u;
  let cw = qrope[u32(qpos[r]) * 64u + t];
  let c = bitcast<i32>(cw << 16u) >> 16u;
  let sn_ = bitcast<i32>(cw) >> 16u;
  let Ra = (Xa * c - Xb * sn_ + (1 << 13u)) >> 14u;
  let Rb = (Xb * c + Xa * sn_ + (1 << 13u)) >> 14u;
  if (isq) {
    let qa = clamp(rq32(Ra * qp.mq, qp.shq), -16383, 16383);
    let qb = clamp(rq32(Rb * qp.mq, qp.shq), -16383, 16383);
    let ob = (r * H + h) * 128u;
    qQ15[ob + t] = qa;
    qQ15[ob + t + 64u] = qb;
    let e = max(i32(bitlen(wg_max(t, max(mag32(qa), mag32(qb))))) - 7, 0);
    outv[t] = clamp(rq32(qa, e), -127, 127);
    outv[t + 64u] = clamp(rq32(qb, e), -127, 127);
    workgroupBarrier();
    if (t < 32u) { qQ8[(r * H + h) * 32u + t] = pack_out(t); }
    if (t == 0u) {
      qexp[(r * H + h) * 2u] = e;
      qexp[(r * H + h) * 2u + 1u] = qp.SH - e;
    }
  } else {
    outv[t] = clamp(rq32(Ra * qp.mk, qp.shk), -127, 127);
    outv[t + 64u] = clamp(rq32(Rb * qp.mk, qp.shk), -127, 127);
    workgroupBarrier();
    if (t < 32u) { qK8[(r * HK + (h - H)) * 32u + t] = pack_out(t); }
  }
}
