// WGSL for the GPU JSON parser. Every shader is one entry point, `main`.
//
// The document is cut into blocks of 32 bytes (one u32 bitmask per class of byte), 4 blocks per invocation
// (LANE = 128 bytes) and 128 invocations per workgroup (PART = 16 KB, "a partition"). The passes:
//
//   lex1   per lane: the string-state transition function of its 128 bytes; scanned inside the partition
//   scan1  exclusive scan of the partitions' functions (up, top, down)
//   lex2   with the state known: masks of token starts, token ends and separators; string checks;
//          per lane (token count, depth change, last separator), scanned inside the partition
//   scan2  exclusive scan of those
//   args   token count -> indirect dispatch sizes
//   emit   writes the tape words and each token's nesting depth
//   tree   4-ary tree of minimum depths
//   match  links each closing bracket to its opener, found with the tree
//   grammar  checks each token against its neighbours, marks keys
//   scalar checks numbers and literals
//
// Tape: tokens other than , and :  Token i is two words.
//   t0 = start offset | kind << 29       kind: 0 {  1 [  2 }  3 ]  4 string  5 scalar
//   t1 = index of the matching bracket, or end offset (exclusive) | flag << 29
//        flag: string 1 = key; scalar 1 null, 2 false, 3 true, 4 integer, 5 number with . or e

export const LANE = 128, WG = 128, PART = LANE * WG;
export const MAX_BYTES = 2 ** 29 - 64, MAX_TOKENS = 2 ** 26;
export const ERRORS = ["bad escape in string", "control character in string", "unexpected separator",
  "unexpected token", "bad number or literal", "mismatched bracket"];

const UNI = /* wgsl */ `
struct U { bytes: u32, blocks: u32, parts: u32, cap: u32, lvl: array<vec4u, 4> };
@group(0) @binding(0) var<uniform> u: U;
`;

// Byte classes for 16 bytes at a time. eq() sets the high bit of each byte equal to c; bits() gathers them.
const CLASSES = /* wgsl */ `
const K = vec4u(0x7f7f7f7fu);
fn eq(v: vec4u, c: u32) -> vec4u { let x = v ^ vec4u(c * 0x01010101u); return ~(((x & K) + K) | x | K); }
fn bits(h: vec4u) -> u32 {
  let n = ((h >> vec4u(7u)) * 0x10204080u) >> vec4u(28u);
  return n.x | (n.y << 4u) | (n.z << 8u) | (n.w << 12u);
}
fn both(a: vec4u, b: vec4u) -> u32 { return bits(a) | (bits(b) << 16u); }
// Bytes escaped by a backslash (simdjson's carry-less form). Returns (escaped mask, carry out).
fn escapes(B: u32, e: u32) -> vec2u {
  if (B == 0u) { return vec2u(e, 0u); }
  let pot = B & ~e;
  let code = (((pot << 1u) | 0xaaaaaaaau) - pot) ^ 0xaaaaaaaau;
  return vec2u(code ^ (B | e), (code & B) >> 31u);
}
`;

// The string-state monoid. The blog's machine has 3 states (outside, inside, escaped). Whether a byte is escaped does
// not depend on being inside a string (outside one, a backslash is an error anyway), so the state splits into
// an escape bit e and a string bit s, and s only ever flips. A function is then 4 bits: for e = 0 and e = 1,
// (e after, flips of s).
const MONOID1 = /* wgsl */ `
alias M = u32;
const ID: M = 4u;
fn op(a: M, b: M) -> M {
  let a0 = a & 3u; let a1 = (a >> 2u) & 3u;
  let r0 = ((b >> (2u * (a0 & 1u))) & 3u) ^ (a0 & 2u);
  let r1 = ((b >> (2u * (a1 & 1u))) & 3u) ^ (a1 & 2u);
  return r0 | (r1 << 2u);
}
`;

// (tokens << 2 | last, depth change). last: 0 nothing seen, 1 a token, 2 comma, 3 colon.
const MONOID2 = /* wgsl */ `
alias M = vec2u;
const ID: M = vec2u(0u, 0u);
fn op(a: M, b: M) -> M {
  let last = select(a.x & 3u, b.x & 3u, (b.x & 3u) != 0u);
  return vec2u((((a.x >> 2u) + (b.x >> 2u)) << 2u) | last, a.y + b.y);
}
`;

// The blog's transition as written: the state reached from each of the 3 states.
const MONOID3 = /* wgsl */ `
struct M { from_outside: u32, from_inside: u32, from_escaped: u32 };
const OUTSIDE = 0u; const INSIDE = 1u; const ESCAPED = 2u;
const ID = M(OUTSIDE, INSIDE, ESCAPED);
fn apply(f: M, s: u32) -> u32 { return select(select(f.from_escaped, f.from_inside, s == INSIDE), f.from_outside, s == OUTSIDE); }
fn op(a: M, b: M) -> M { return M(apply(b, a.from_outside), apply(b, a.from_inside), apply(b, a.from_escaped)); }
`;

// Inclusive scan of wm[0 .. 2^log) across the workgroup (Sklansky: in each round, the right half of
// every group takes the last value of the left half, which that round does not write).
const local = (n) => /* wgsl */ `
var<workgroup> wm: array<M, ${n}>;
fn localScan(i: u32) {
  for (var d = 0u; d < ${Math.log2(n)}u; d++) {
    workgroupBarrier();
    if (((i >> d) & 1u) == 1u) { wm[i] = op(wm[((i >> d) << d) - 1u], wm[i]); }
  }
  workgroupBarrier();
}
`;

const lex1 = /* wgsl */ `${UNI}${CLASSES}${MONOID1}${local(WG)}
@group(0) @binding(1) var<storage, read> src: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> lane: array<M>;
@group(0) @binding(3) var<storage, read_write> part: array<M>;
@compute @workgroup_size(${WG}) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let l = w.x * ${WG}u + i;
  var e = vec2u(0u, 1u);
  var flips = vec2u(0u);
  for (var k = 0u; k < 4u; k++) {
    let b = l * 4u + k;
    if (b >= u.blocks) { break; }
    let x = src[2u * b]; let y = src[2u * b + 1u];
    let Q = both(eq(x, 0x22u), eq(y, 0x22u));
    let B = both(eq(x, 0x5cu), eq(y, 0x5cu));
    let r0 = escapes(B, e.x); let r1 = escapes(B, e.y);
    e = vec2u(r0.y, r1.y);
    flips ^= vec2u(countOneBits(Q & ~r0.x), countOneBits(Q & ~r1.x));
  }
  flips &= vec2u(1u);
  wm[i] = e.x | (flips.x << 1u) | (e.y << 2u) | (flips.y << 3u);
  localScan(i);
  if (i == 0u) { lane[l] = ID; } else { lane[l] = wm[i - 1u]; }
  if (i == ${WG - 1}u) { part[w.x] = wm[i]; }
}`;

const lex2 = /* wgsl */ `${UNI}${CLASSES}
fn op1(a: u32, b: u32) -> u32 { let a0 = a & 3u; return ((b >> (2u * (a0 & 1u))) & 3u) ^ (a0 & 2u); }
${MONOID2}${local(WG)}
@group(0) @binding(1) var<storage, read> src: array<vec4u>;
@group(0) @binding(2) var<storage, read> lane1: array<u32>;
@group(0) @binding(3) var<storage, read> carry1: array<u32>;
@group(0) @binding(4) var<storage, read_write> masks: array<vec4u>;
@group(0) @binding(5) var<storage, read_write> lane2: array<M>;
@group(0) @binding(6) var<storage, read_write> part2: array<M>;
@group(0) @binding(7) var<storage, read_write> err: atomic<u32>;
fn byte(p: u32) -> u32 { return (src[p >> 4u][(p >> 2u) & 3u] >> ((p & 3u) * 8u)) & 255u; }
fn hex(c: u32) -> bool { return (c - 48u) < 10u || ((c | 32u) - 97u) < 6u; }
fn structural(c: u32) -> bool {  // whitespace, brackets, separators, quote
  return c == 32u || c == 9u || c == 10u || c == 13u || (c | 32u) == 0x7bu || (c | 32u) == 0x7du || c == 44u || c == 58u || c == 34u;
}
@compute @workgroup_size(${WG}) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let l = w.x * ${WG}u + i;
  let st = op1(carry1[w.x], lane1[l]);
  var e = st & 1u;
  var inside = 0u - (st >> 1u);                       // all ones when the block starts inside a string
  var run = 0u;                                       // 1 when the byte before the block is in a scalar
  if (inside == 0u && l > 0u && l * 4u < u.blocks) { run = select(1u, 0u, structural(byte(l * ${LANE}u - 1u))); }
  var sum = ID;
  for (var k = 0u; k < 4u; k++) {
    let b = l * 4u + k;
    if (b >= u.blocks) { break; }
    let x = src[2u * b]; let y = src[2u * b + 1u];
    let Q = both(eq(x, 0x22u), eq(y, 0x22u));
    let B = both(eq(x, 0x5cu), eq(y, 0x5cu));
    let r = escapes(B, e);
    e = r.y;
    let q = Q & ~r.x;
    var t = q ^ (q << 1u); t ^= t << 2u; t ^= t << 4u; t ^= t << 8u; t ^= t << 16u;
    t ^= inside;                                      // opening quote up to the byte before the closing one
    inside = 0u - (t >> 31u);
    let outside = ~(t | q);
    let xo = x | vec4u(0x20202020u); let yo = y | vec4u(0x20202020u);
    let open = both(eq(xo, 0x7bu), eq(yo, 0x7bu)) & outside;
    let close = both(eq(xo, 0x7du), eq(yo, 0x7du)) & outside;
    let comma = both(eq(x, 44u), eq(y, 44u)) & outside;
    let colon = both(eq(x, 58u), eq(y, 58u)) & outside;
    let ws = both(eq(x, 32u) | eq(x, 10u) | eq(x, 13u) | eq(x, 9u), eq(y, 32u) | eq(y, 10u) | eq(y, 13u) | eq(y, 9u));
    let scalar = outside & ~(open | close | comma | colon | ws);
    let before = (scalar << 1u) | run;
    run = scalar >> 31u;
    let starts = (q & t) | open | close | (scalar & ~before);
    let ends = (q & ~t) | (before & ~scalar);
    let seps = comma | colon;
    masks[b] = vec4u(starts, ends, seps, colon);

    let ev = starts | seps;
    if (ev != 0u) {
      let top = 1u << firstLeadingBit(ev);
      let last = select(select(2u, 3u, (colon & top) != 0u), 1u, (starts & top) != 0u);
      sum = op(sum, vec2u((countOneBits(starts) << 2u) | last, countOneBits(open) - countOneBits(close)));
    }
    let lo = vec4u(0xe0e0e0e0u);                      // a byte below 0x20 has its top 3 bits clear
    let ctl = both(eq(x & lo, 0u), eq(y & lo, 0u)) & t;
    if (ctl != 0u) { atomicMin(&err, ((b * 32u + countTrailingZeros(ctl)) << 3u) | 1u); }
    var esc = r.x & t & ~q;
    while (esc != 0u) {
      let p = b * 32u + countTrailingZeros(esc);
      esc &= esc - 1u;
      let c = byte(p);
      var ok = c == 34u || c == 92u || c == 47u || c == 98u || c == 102u || c == 110u || c == 114u || c == 116u;
      if (c == 117u) { ok = hex(byte(p + 1u)) && hex(byte(p + 2u)) && hex(byte(p + 3u)) && hex(byte(p + 4u)); }
      if (!ok) { atomicMin(&err, (p << 3u) | 0u); }
    }
  }
  wm[i] = sum;
  localScan(i);
  if (i == 0u) { lane2[l] = ID; } else { lane2[l] = wm[i - 1u]; }
  if (i == ${WG - 1}u) { part2[w.x] = wm[i]; }
}`;

// Exclusive scan over partitions in three dispatches, 256 at a time: reduce each group of 256, scan the (at
// most 256) group totals, scan each group from its total. count is a WGSL expression.
const scan = (monoid, count, extra = "") => {
  const head = `${UNI}${extra}${monoid}${local(256)}`;
  return {
    up: /* wgsl */ `${head}
@group(0) @binding(1) var<storage, read> part: array<M>;
@group(0) @binding(2) var<storage, read_write> mid: array<M>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let k = w.x * 256u + i;
  if (k < ${count}) { wm[i] = part[k]; } else { wm[i] = ID; }
  localScan(i);
  if (i == 255u) { mid[w.x] = wm[i]; }
}`,
    top: /* wgsl */ `${head}
@group(0) @binding(2) var<storage, read_write> mid: array<M>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) i: u32) {
  if (i * 256u < ${count}) { wm[i] = mid[i]; } else { wm[i] = ID; }
  localScan(i);
  if (i == 0u) { mid[i] = ID; } else { mid[i] = wm[i - 1u]; }
}`,
    down: /* wgsl */ `${head}
@group(0) @binding(1) var<storage, read> part: array<M>;
@group(0) @binding(2) var<storage, read> mid: array<M>;
@group(0) @binding(3) var<storage, read_write> carry: array<M>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let k = w.x * 256u + i;
  if (k < ${count}) { wm[i] = part[k]; } else { wm[i] = ID; }
  localScan(i);
  if (k < ${count}) {
    if (i == 0u) { carry[k] = mid[w.x]; } else { carry[k] = op(mid[w.x], wm[i - 1u]); }
  }
}`,
  };
};

// hdr: 0 tokens, 1 depth at the end, 2 last (as in MONOID2), 3 string state at the end
// args: indirect sizes, 4 words each: 0 tokens/256, 1-2 the tree's upper builds, 4 tokens/1024, 5 (tokens/1024)/256
const args = /* wgsl */ `${UNI}${MONOID2}
fn op1(a: u32, b: u32) -> u32 { let a0 = a & 3u; return ((b >> (2u * (a0 & 1u))) & 3u) ^ (a0 & 2u); }
@group(0) @binding(1) var<storage, read> part1: array<u32>;
@group(0) @binding(2) var<storage, read> carry1: array<u32>;
@group(0) @binding(3) var<storage, read> part2: array<M>;
@group(0) @binding(4) var<storage, read> carry2: array<M>;
@group(0) @binding(5) var<storage, read_write> hdr: array<u32>;
@group(0) @binding(6) var<storage, read_write> args: array<vec4u>;
fn grid(n: u32) -> vec4u {  // over 65535 workgroups: rows of 32768
  if (n <= 65535u) { return vec4u(n, 1u, 1u, 0u); }
  return vec4u(32768u, (n + 32767u) / 32768u, 1u, 0u);
}
@compute @workgroup_size(1) fn main() {
  let last = u.parts - 1u;
  let s = op(carry2[last], part2[last]);
  let n = s.x >> 2u;
  hdr[0] = n; hdr[1] = s.y; hdr[2] = s.x & 3u; hdr[3] = op1(carry1[last], part1[last]);
  let m = select(n, 0u, n > u.cap);
  let a = (m + 255u) / 256u;
  args[0] = grid(a);
  args[1] = grid((a + 255u) / 256u);
  args[2] = grid((a + 65535u) / 65536u);
  let k = (m + 1023u) / 1024u;
  args[4] = grid(k);
  args[5] = grid((k + 255u) / 256u);
}`;

const emit = /* wgsl */ `${UNI}${MONOID2}
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read> masks: array<vec4u>;
@group(0) @binding(3) var<storage, read> lane2: array<M>;
@group(0) @binding(4) var<storage, read> carry2: array<M>;
@group(0) @binding(5) var<storage, read_write> t0: array<u32>;
@group(0) @binding(6) var<storage, read_write> t1: array<u32>;
@group(0) @binding(7) var<storage, read_write> tree: array<i32>;   // level 0: depth << 2 | separator before
@group(0) @binding(8) var<storage, read_write> err: atomic<u32>;
@compute @workgroup_size(${WG}) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let l = w.x * ${WG}u + i;
  if (l * 4u >= u.blocks) { return; }
  let s = op(carry2[w.x], lane2[l]);
  var n = s.x >> 2u;
  var sep = max(s.x & 3u, 1u) - 1u;                   // 0 none, 1 comma, 2 colon
  var depth = bitcast<i32>(s.y);
  for (var k = 0u; k < 4u; k++) {
    let b = l * 4u + k;
    if (b >= u.blocks) { break; }
    let m = masks[b];
    var ev = m.x | m.y | m.z;
    while (ev != 0u) {
      let i = countTrailingZeros(ev);
      let bit = 1u << i;
      ev &= ev - 1u;
      let p = b * 32u + i;
      let c = (src[p >> 2u] >> ((p & 3u) * 8u)) & 255u;
      let isStart = (m.x & bit) != 0u;
      if ((m.y & bit) != 0u && n - 1u < u.cap) { t1[n - 1u] = p + select(0u, 1u, c == 34u && !isStart); }
      if (isStart) {
        var kind = 5u;
        if (c == 34u) { kind = 4u; }
        let o = c | 32u;
        if (o == 0x7bu) { kind = select(0u, 1u, c == 0x5bu); }
        if (o == 0x7du) { kind = select(2u, 3u, c == 0x5du); }
        if (n < u.cap) {
          t0[n] = p | (kind << 29u);
          tree[n] = (depth << 2u) | i32(sep);
        }
        n++;
        sep = 0u;
        if (kind < 2u) { depth++; } else if (kind < 4u) { depth--; }
      } else if ((m.z & bit) != 0u) {
        if (sep != 0u) { atomicMin(&err, (p << 3u) | 2u); }
        sep = select(1u, 2u, (m.w & bit) != 0u);
      }
    }
  }
}`;

// Four levels of the minimum tree per dispatch: 256 entries of level g*4 give 64, 16, 4 and 1 parents.
const tree = (g) => /* wgsl */ `${UNI}
@group(0) @binding(1) var<storage, read_write> tree: array<i32>;
var<workgroup> wm: array<i32, 256>;
fn off(l: u32) -> u32 { return u.lvl[l >> 2u][l & 3u]; }
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let base = w.y * 32768u + w.x;
  wm[i] = tree[off(${g * 4}u) + base * 256u + i];
  var n = 256u;
  for (var k = 1u; k <= 4u; k++) {
    workgroupBarrier();
    n = n / 4u;
    if (i < n) {
      // the children sit at stride 1 in wm; parents overwrite wm[0..n), so read before the barrier below
      let v = min(min(wm[4u * i], wm[4u * i + 1u]), min(wm[4u * i + 2u], wm[4u * i + 3u]));
      tree[off(${g * 4}u + k) + base * n + i] = v;
      next[i] = v;
    }
    workgroupBarrier();
    if (i < n) { wm[i] = next[i]; }
  }
}
var<workgroup> next: array<i32, 64>;`;

const TOKENS = /* wgsl */ `
fn token(w: vec3u, i: u32) -> u32 { return (w.y * 32768u + w.x) * 256u + i; }
`;

const TREE_READ = /* wgsl */ `
@group(0) @binding(3) var<storage, read> tree: array<vec4i>;
fn sepOf(i: u32) -> u32 { return u32(tree[i >> 2u][i & 3u]) & 3u; }
`;

// Each closing bracket finds its opener: the nearest earlier token at a smaller depth. Climb the tree until a
// left sibling holds a smaller minimum, then descend to its rightmost such leaf.
const match = /* wgsl */ `${UNI}${TOKENS}${TREE_READ}
@group(0) @binding(1) var<storage, read> t0: array<u32>;
@group(0) @binding(2) var<storage, read_write> t1: array<u32>;
@group(0) @binding(4) var<storage, read> hdr: array<u32>;
@group(0) @binding(5) var<storage, read_write> err: atomic<u32>;
const NONE = 0xffffffffu;
fn quad(l: u32, g: u32) -> vec4i { return tree[(u.lvl[l >> 2u][l & 3u] >> 2u) + g]; }
fn opener(i: u32, depth: i32) -> u32 {
  let t = depth << 2u;
  var x = i; var l = 0u;
  loop {
    let r = x & 3u; x = x >> 2u;
    if (r > 0u) {
      let lt = quad(l, x) < vec4i(t);
      if (r > 2u && lt.z) { x = x * 4u + 2u; break; }
      if (r > 1u && lt.y) { x = x * 4u + 1u; break; }
      if (lt.x) { x = x * 4u; break; }
    }
    if (x == 0u) { return NONE; }
    l++;
  }
  while (l > 0u) {
    l--;
    let lt = quad(l, x) < vec4i(t);
    x = x * 4u + select(select(select(0u, 1u, lt.y), 2u, lt.z), 3u, lt.w);
  }
  return x;
}
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = token(w, li);
  if (i >= hdr[0]) { return; }
  let v = t0[i]; let kind = v >> 29u;
  if (kind != 2u && kind != 3u) { return; }
  let depth = tree[i >> 2u][i & 3u] >> 2u;
  var p = NONE;
  if (depth > 0) { p = opener(i, depth); }
  if (p == NONE) { atomicMin(&err, ((v & 0x1fffffffu) << 3u) | 5u); return; }
  t1[i] = p; t1[p] = i;
}`;

// The grammar, checked against neighbours only. Each value claims the kind of container it sits in: object when it
// follows a colon or is a string with a colon after it (a key), else array. The first value must agree with the
// bracket before it, each later one with the sibling before it, and the closing bracket with the last, so
// by induction every claim is true. A sibling that is itself a container is read through its opener.
const grammar = /* wgsl */ `${UNI}${TOKENS}${TREE_READ}
@group(0) @binding(1) var<storage, read> t0: array<u32>;
@group(0) @binding(2) var<storage, read_write> t1: array<u32>;
@group(0) @binding(4) var<storage, read> hdr: array<u32>;
@group(0) @binding(5) var<storage, read_write> err: atomic<u32>;
const OBJECT = 0u; const ARRAY = 1u; const ROOT = 2u;
fn kindOf(i: u32) -> u32 { return t0[i] >> 29u; }
fn colonAfter(i: u32) -> bool { return i + 1u < hdr[0] && sepOf(i + 1u) == 2u; }
fn claim(i: u32) -> u32 {                             // i: { [ string scalar
  if (i == 0u) { return ROOT; }
  return select(ARRAY, OBJECT, sepOf(i) == 2u || (kindOf(i) == 4u && colonAfter(i)));
}
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = token(w, li);
  if (i >= hdr[0]) { return; }
  let kind = kindOf(i);
  let sep = sepOf(i);
  let key = kind == 4u && colonAfter(i);
  var ok = true;
  var code = 3u;
  if (i == 0u) {
    ok = sep == 0u && kind != 2u && kind != 3u && !key;
  } else {
    let prev = kindOf(i - 1u);
    let closes = kind == 2u || kind == 3u;
    if (prev < 2u) {                                  // the first thing in a container
      ok = sep == 0u && select(key == (prev == OBJECT), kind == prev + 2u, closes);
      if (closes) { code = 5u; }
    } else if (sep == 2u) {
      ok = prev == 4u && !closes && !key;
    } else {
      ok = sep == select(1u, 0u, closes);             // a comma before a value, nothing before a bracket
      if (ok) {
        var last = i - 1u;
        if (prev < 4u) { last = t1[last]; }           // the sibling before is a container
        if (last >= i) { ok = false; }                // its bracket never opened
        else if (closes) { ok = claim(last) + 2u == kind; code = 5u; }
        else { ok = claim(last) == select(ARRAY, OBJECT, key); }
      }
    }
  }
  if (key) { t1[i] |= 1u << 29u; }
  if (!ok) { atomicMin(&err, ((t0[i] & 0x1fffffffu) << 3u) | code); }
}`;

const scalar = /* wgsl */ `${UNI}${TOKENS}
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read> t0: array<u32>;
@group(0) @binding(3) var<storage, read_write> t1: array<u32>;
@group(0) @binding(4) var<storage, read> hdr: array<u32>;
@group(0) @binding(5) var<storage, read_write> err: atomic<u32>;
fn byte(p: u32) -> u32 { return (src[p >> 2u] >> ((p & 3u) * 8u)) & 255u; }
fn four(p: u32) -> u32 { return byte(p) | (byte(p + 1u) << 8u) | (byte(p + 2u) << 16u) | (byte(p + 3u) << 24u); }
// 0 when the bytes are not a number, else 4 (integer) or 5 (has a fraction or an exponent)
fn number(a: u32, e: u32) -> u32 {
  var s = 0u;                                         // 0 start 1 - 2 zero 3 digits 4 . 5 frac 6 e 7 sign 8 exp
  for (var p = a; p < e; p++) {
    let c = byte(p);
    if (c - 48u < 10u) {
      switch s {
        case 0u, 1u: { s = select(3u, 2u, c == 48u); }
        case 2u: { return 0u; }
        case 4u: { s = 5u; }
        case 6u, 7u: { s = 8u; }
        default: {}
      }
    } else if (c == 45u) { if (s == 0u) { s = 1u; } else if (s == 6u) { s = 7u; } else { return 0u; } }
    else if (c == 46u) { if (s == 2u || s == 3u) { s = 4u; } else { return 0u; } }
    else if ((c | 32u) == 101u) { if (s == 2u || s == 3u || s == 5u) { s = 6u; } else { return 0u; } }
    else if (c == 43u) { if (s == 6u) { s = 7u; } else { return 0u; } }
    else { return 0u; }
  }
  if (s == 2u || s == 3u) { return 4u; }
  return select(0u, 5u, s == 5u || s == 8u);
}
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = token(w, li);
  if (i >= hdr[0]) { return; }
  let v = t0[i];
  if (v >> 29u != 5u) { return; }
  let a = v & 0x1fffffffu; let e = t1[i];
  let c = byte(a);
  var f = 0u;
  if (c == 110u) { if (e - a == 4u && four(a) == 0x6c6c756eu) { f = 1u; } }
  else if (c == 102u) { if (e - a == 5u && four(a + 1u) == 0x65736c61u) { f = 2u; } }
  else if (c == 116u) { if (e - a == 4u && four(a) == 0x65757274u) { f = 3u; } }
  else { f = number(a, e); }
  if (f == 0u) { atomicMin(&err, (a << 3u) | 4u); } else { t1[i] = e | (f << 29u); }
}`;

// ---- column extraction: every number stored under one key, in document order ---------------------------
const QUERY = /* wgsl */ `
struct Q { len: u32, cap: u32, a: u32, b: u32, key: array<vec4u, 16> };
@group(0) @binding(4) var<uniform> q: Q;
@group(0) @binding(5) var<storage, read> src: array<u32>;
@group(0) @binding(6) var<storage, read> t0: array<u32>;
@group(0) @binding(7) var<storage, read> t1: array<u32>;
@group(0) @binding(8) var<storage, read> hdr: array<u32>;
fn byte(p: u32) -> u32 { return (src[p >> 2u] >> ((p & 3u) * 8u)) & 255u; }
fn hit(i: u32) -> bool {
  if (i >= hdr[0] || t0[i] >> 29u != 4u) { return false; }
  let e = t1[i];
  if (e >> 29u != 1u) { return false; }
  let a = (t0[i] & 0x1fffffffu) + 1u;
  if ((e & 0x1fffffffu) - 1u - a != q.len) { return false; }
  let sh = (a & 3u) * 8u;
  for (var k = 0u; k < q.len; k += 4u) {
    let w = (a + k) >> 2u;
    var x = src[w] >> sh;
    if (sh > 0u) { x |= src[w + 1u] << (32u - sh); }
    let left = q.len - k;
    if (left < 4u) { x &= (1u << (8u * left)) - 1u; }
    if (x != q.key[k >> 4u][(k >> 2u) & 3u]) { return false; }
  }
  return true;
}
`;
const HDR_PARTS = "((hdr[0] + 1023u) / 1024u)";

const colCount = /* wgsl */ `${UNI}${MONOID2}${QUERY}
@group(0) @binding(1) var<storage, read_write> part: array<M>;
var<workgroup> total: atomic<u32>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let g = w.y * 32768u + w.x;
  var c = 0u;
  for (var k = 0u; k < 4u; k++) { if (hit(g * 1024u + i * 4u + k)) { c++; } }
  atomicAdd(&total, c);
  workgroupBarrier();
  if (i == 0u) { part[g] = vec2u(atomicLoad(&total) << 2u, 0u); }
}`;

// Per value 3 words: mantissa low and high, then flags | (decimal exponent + 512) << 4.
// flags: 1 number, 2 negative, 4 = JS must convert the text itself (words 0 and 1 are its byte range).
const colEmit = /* wgsl */ `${UNI}${MONOID2}${QUERY}${local(256)}
@group(0) @binding(1) var<storage, read> carry: array<M>;
@group(0) @binding(2) var<storage, read_write> col: array<u32>;
@group(0) @binding(3) var<storage, read_write> total: atomic<u32>;
fn mul10(m: vec2u, d: u32) -> vec2u {
  let lo = (m.x & 0xffffu) * 10u + d; let hi = (m.x >> 16u) * 10u + (lo >> 16u);
  return vec2u((lo & 0xffffu) | (hi << 16u), m.y * 10u + (hi >> 16u));
}
fn parse(a: u32, e: u32) -> vec3u {
  var m = vec2u(0u); var digits = 0u; var ex = 0i; var frac = false; var flag = 1u;
  var p = a;
  if (byte(p) == 45u) { flag |= 2u; p++; }
  for (; p < e; p++) {
    let c = byte(p);
    if (c == 46u) { frac = true; continue; }
    if ((c | 32u) == 101u) { break; }
    if (digits > 0u || c != 48u) { digits++; }
    if (digits > 18u) { return vec3u(a, e, 5u); }
    m = mul10(m, c - 48u);
    if (frac) { ex--; }
  }
  if (p < e) {
    p++;
    var neg = false; var x = 0i;
    if (byte(p) == 45u) { neg = true; p++; } else if (byte(p) == 43u) { p++; }
    for (; p < e; p++) { x = min(x * 10 + i32(byte(p) - 48u), 100000); }
    ex += select(x, -x, neg);
  }
  if (ex < -500 || ex > 500) { return vec3u(a, e, 5u); }
  return vec3u(m, flag | (u32(ex + 512) << 4u));
}
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let g = w.y * 32768u + w.x;
  let first = g * 1024u + i * 4u;
  var hits = 0u;
  for (var k = 0u; k < 4u; k++) { if (hit(first + k)) { hits |= 1u << k; } }
  wm[i] = vec2u(countOneBits(hits) << 2u, 0u);
  localScan(i);
  let base = carry[g].x >> 2u;
  var o = base;
  if (i > 0u) { o += wm[i - 1u].x >> 2u; }
  if (i == 255u) { atomicMax(&total, base + (wm[i].x >> 2u)); }
  while (hits != 0u) {
    let j = first + countTrailingZeros(hits) + 1u;    // the value is the token after its key
    hits &= hits - 1u;
    var r = vec3u(0u);
    if (t0[j] >> 29u == 5u && (t1[j] >> 29u) >= 4u) { r = parse(t0[j] & 0x1fffffffu, t1[j] & 0x1fffffffu); }
    if (o < q.cap) { col[3u * o] = r.x; col[3u * o + 1u] = r.y; col[3u * o + 2u] = r.z; }
    o++;
  }
}`;

// ---- the blog's step 1 as written: one transition per byte, scanned, read at from_outside ----------------
const byteOf = /* wgsl */ `
@group(0) @binding(4) var<storage, read> src: array<u32>;
fn transition(k: u32) -> M {
  if (k >= u.bytes) { return ID; }
  let c = (src[k >> 2u] >> ((k & 3u) * 8u)) & 255u;
  let quote = c == 34u; let backslash = c == 92u;
  return M(select(OUTSIDE, INSIDE, quote), select(select(INSIDE, ESCAPED, backslash), OUTSIDE, quote), INSIDE);
}
`;
const blogReduce = /* wgsl */ `${UNI}${MONOID3}${local(256)}${byteOf}
@group(0) @binding(1) var<storage, read_write> part: array<M>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  wm[i] = transition(w.x * 256u + i);
  localScan(i);
  if (i == 255u) { part[w.x] = wm[i]; }
}`;
const blogState = /* wgsl */ `${UNI}${MONOID3}${local(256)}${byteOf}
@group(0) @binding(1) var<storage, read> carry: array<M>;
@group(0) @binding(2) var<storage, read_write> state: array<u32>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) i: u32) {
  let k = w.x * 256u + i;
  wm[i] = transition(k);
  localScan(i);
  var prefix = carry[w.x];
  if (i > 0u) { prefix = op(prefix, wm[i - 1u]); }
  if (k < u.bytes) { state[k] = prefix.from_outside; }
}`;

const s1 = scan(MONOID1, "u.parts"), s2 = scan(MONOID2, "u.parts");
const sc = scan(MONOID2, HDR_PARTS, "@group(0) @binding(4) var<storage, read> hdr: array<u32>;\n");
const sb = scan(MONOID3, "((u.bytes + 255u) / 256u)");
export const PARSE = {
  lex1, up1: s1.up, top1: s1.top, down1: s1.down, lex2, up2: s2.up, top2: s2.top, down2: s2.down,
  args, emit, tree0: tree(0), tree1: tree(1), tree2: tree(2), match, grammar, scalar,
};
export const COLUMN = { colCount, upC: sc.up, topC: sc.top, downC: sc.down, colEmit };
export const BLOG = { blogReduce, upB: sb.up, topB: sb.top, downB: sb.down, blogState };
