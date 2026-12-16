// Attention, pass 1 of 2 (DESIGN.md 1.2 L7): scores, row maximum, integer softmax weights and their sum.
// One workgroup of 128 threads per (row r, q head h); KV head j = h / (H / HK). Thread t owns keys t, t + 128, ...
//   vis[k] = kp >= 0 && kp <= p && (no window || kp >= p - W_j + 1 || kp < sinks), kp = kpos[slot, k]
//   S[k]   = vis ? sum_d Q8[r, h, d] * K8[slot, j, k, d] : NEG          (|S| <= 127^2 * 128 < 2^21)
//   M      = max over visible S
//   dd     = (M - S) >> qshift (left shift if qshift < 0); e' = dd >> 6, f = dd & 63
//   y      = 32768 - ((f (C1 - ((f (C2 - ((f C3) >> 6))) >> 6))) >> 6)
//   P[k]   = vis ? min(y >> 3, 4095) >> min(e', 31) : 0;  l = max(sum P, 1)   (l <= 4095 * 1028 < 2^23)
// The reference is iv2._softmax_pv (POLY = 22671, 7610, 1327); NEG = -2^31 is the dump's mask value and lies below
// every real score, so S doubles as the visibility mask for pass 2.

struct AttP { n: u32, sinks: i32, win: u32, _pad: u32, wj: array<vec4<i32>, 2> }

override H: u32 = 16u;
override HK: u32 = 8u;

@group(0) @binding(0) var<storage, read> pQ8: array<u32>;         // [R, H, 32] packed int8 (qk_head)
@group(0) @binding(1) var<storage, read> pK: array<u32>;          // [slots, HK, n, 32] packed int8 cache
@group(0) @binding(2) var<storage, read> pkpos: array<i32>;       // [slots, n], -1 = empty
@group(0) @binding(3) var<storage, read> prow: array<i32>;        // [R, 2]: slot, position
@group(0) @binding(4) var<storage, read> pqe: array<i32>;         // [R, H, 2]: e, SH - e (qk_head)
@group(0) @binding(5) var<storage, read_write> pS: array<i32>;    // [R, H, n]
@group(0) @binding(6) var<storage, read_write> pP: array<u32>;    // [R, H, n]
@group(0) @binding(7) var<storage, read_write> pML: array<i32>;   // [R, H, 2]: M, l
@group(0) @binding(8) var<uniform> ap: AttP;

const NEG: i32 = -2147483647 - 1;
const C1: i32 = 22671;
const C2: i32 = 7610;
const C3: i32 = 1327;

var<workgroup> qw: array<u32, 32>;
var<workgroup> rs: array<i32, 128>;
var<workgroup> ru: array<u32, 128>;

@compute @workgroup_size(128)
fn attn_p(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let r = wg.x;
  let h = wg.y;
  let j = h / (H / HK);
  let rh = r * H + h;
  if (t < 32u) { qw[t] = pQ8[rh * 32u + t]; }
  workgroupBarrier();
  let slot = u32(prow[r * 2u]);
  let p = prow[r * 2u + 1u];
  let n = ap.n;
  let W = ap.wj[j / 4u][j % 4u];
  let base = rh * n;
  let kb0 = (slot * HK + j) * n;
  var mx = NEG;
  for (var k = t; k < n; k = k + 128u) {
    let kp = pkpos[slot * n + k];
    var vis = kp >= 0 && kp <= p;
    if (ap.win != 0u) { vis = vis && (kp >= p - W + 1 || kp < ap.sinks); }
    var s = NEG;
    if (vis) {
      let kb = (kb0 + k) * 32u;
      var acc = 0;
      for (var w = 0u; w < 32u; w = w + 1u) { acc = acc + dot4I8Packed(qw[w], pK[kb + w]); }
      s = acc;
      mx = max(mx, s);
    }
    pS[base + k] = s;
  }
  rs[t] = mx;
  workgroupBarrier();
  for (var s = 64u; s > 0u; s = s >> 1u) {
    if (t < s) { rs[t] = max(rs[t], rs[t + s]); }
    workgroupBarrier();
  }
  let M = rs[0];
  let sh = pqe[rh * 2u + 1u];
  var lsum = 0u;
  for (var k = t; k < n; k = k + 128u) {
    let s = pS[base + k];
    var P = 0u;
    if (s != NEG) {
      var dd: i32;
      if (sh >= 0) { dd = (M - s) >> u32(sh); } else { dd = (M - s) << u32(-sh); }
      let e = dd >> 6u;
      let f = dd & 63;
      let y = 32768 - ((f * (C1 - ((f * (C2 - ((f * C3) >> 6u))) >> 6u))) >> 6u);
      P = u32(min(y >> 3u, 4095) >> u32(min(e, 31)));
    }
    pP[base + k] = P;
    lsum = lsum + P;
  }
  ru[t] = lsum;
  workgroupBarrier();
  for (var s = 64u; s > 0u; s = s >> 1u) {
    if (t < s) { ru[t] = ru[t] + ru[t + s]; }
    workgroupBarrier();
  }
  if (t == 0u) {
    pML[rh * 2u] = M;
    pML[rh * 2u + 1u] = i32(max(ru[0], 1u));
  }
}
