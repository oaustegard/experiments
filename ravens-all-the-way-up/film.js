// Ravens all the way up: a self-similar zoom. Every raven is a flock of N ravens; all motion is a pure
// function of a raven's apparent size, so the shot repeats exactly after each factor-S zoom.
const S = 1000, G0 = 0.36, P0 = [0.06, 0, -0.01], TANV = 0.364;
const D2R = Math.PI / 180;

// ---- the raven: a table of parts, each a (u, v) patch -----------------------------------------
// row: kind, side, bone, s | psi, len, halfwidth, z | emarg, foldK, areaWeight, group | 4 spare
export function ravenParts() {
  const P = [];
  const add = (kind, side, bone, s, psi, len, hw, z, em, fk, grp, area) =>
    P.push({ row: [kind, side, bone, s, psi * D2R, len, hw, z, em, fk, 0, grp, 0, 0, 0, 0], area, kind, grp });
  const lerp = (a, b, t) => a + (b - a) * t;
  for (const sd of [1, -1]) {
    for (let i = 0; i < 10; i++) { const t = i / 9; // P1 (wrist) .. P10 (tip)
      const len = [.30, .315, .33, .345, .36, .375, .385, .38, .36, .30][i];
      add(0, sd, 2, t, lerp(-84, -20, Math.pow(t, .9)), len, lerp(.033, .025, t), -.0012 * i, lerp(.1, .55, t), 1, 1, len * .055); }
    for (let i = 0; i < 12; i++) { const t = i / 11;
      add(0, sd, 1, t, lerp(-97, -86, t), lerp(.27, .30, t), .029, -.0012 * (i - 12), 0, .3, 2, .3 * .055); }
    for (let i = 0; i < 4; i++) { const t = i / 4;
      add(0, sd, 0, t, lerp(-101, -97, t), lerp(.22, .27, t), .044, .001 * (4 - i), 0, .1, 3, .25 * .08); }
    for (const tb of [1, -1]) for (const [n, len, hw, z] of [[22, .150, .025, .007], [20, .100, .024, .013], [18, .062, .024, .018], [20, .048, .020, .024]])
      for (let i = 0; i < n; i++) { const a = (i + .5) / n * 3, b = Math.min(2, Math.floor(a)), s = a - b;
        const psi = b === 0 ? -98 : b === 1 ? lerp(-96, -86, s) : lerp(-84, -28, s);
        const hand = b === 2 ? lerp(1.1, .8, s) : 1;
        add(0, sd, b, s, psi, len * hand, hw, tb * z, 0, b === 2 ? 1 : .3, 4, len * .045); }
    add(4, sd, 0, 0, 0, 0, 0, 0, 0, 0, 5, .02);
  }
  for (let i = 0; i < 12; i++) { const t = (i - 5.5) / 5.5;
    add(0, 1, 3, t, -90 + 21 * t, .37 - .10 * Math.abs(t) ** 1.3, .034, .004 - .004 * Math.abs(t), 0, 0, 6, .022); }
  add(1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 7, .05);
  for (let r = 0; r < 17; r++) { const t = r / 16, u0 = lerp(.17, .81, t), n = Math.round(lerp(13, 15, t)); // contour feathers, tail to head
    for (let i = 0; i < n; i++) P.push({ row: [3, 1, 0, (i + (r % 2) / 2) / n, u0, lerp(.105, .040, t), lerp(.030, .012, t * t), .0035, 0, 0, 0, 4.2, 0, 0, 0, 0], area: lerp(.0012, .0005, t), kind: 3, grp: 4.2 }); }
  add(2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 8, .012);
  add(6, 1, 0, 0, 0, 0, 0, 0, 0, 0, 9, .0004); add(6, -1, 0, 0, 0, 0, 0, 0, 0, 0, 9, .0004);
  add(5, 1, 0, 0, 0, 0, 0, 0, 0, 0, 7, .016);               // birds filling the body, never drawn as mesh
  add(7, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0); add(7, -1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0); // wing cards (far LODs)
  add(8, 1, 0, 0, 0, 0, 0, 0, 0, 0, 6, 0); add(9, 1, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0); // tail card, body card
  if (P.length > 1023) throw new Error('too many parts');
  let sum = P.reduce((a, p) => a + p.area, 0), c = 0;
  for (const p of P) { c += p.area / sum; p.row[10] = c; p.row[12] = p.area / sum; }
  return P;
}
function meshes(P) {
  const grids = [
    { 0: [9, 2], 3: [5, 2], 4: [14, 8], 1: [30, 20], 2: [10, 10], 6: [6, 6] },
    { 0: (p) => p.grp === 4 ? null : [3, 1], 4: [4, 4], 1: [9, 7], 2: [3, 4] },
    { 7: [4, 1], 8: [1, 1], 1: [4, 4] },
    { 7: [2, 1], 9: [1, 1] }];
  const out = [], range = [];
  for (const g of grids) { const first = out.length;
    P.forEach((p, k) => { let q = g[p.kind]; if (typeof q === "function") q = q(p); if (!q) return;
      const [nu, nv] = q;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++)
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]])
          out.push(((k << 22) | (Math.round((i + a) / nu * 2047) << 11) | Math.round((j + b) / nv * 2047)) >>> 0); });
    range.push([first, out.length - first]); }
  return { verts: new Uint32Array(out), range };
}

// ---- WGSL ---------------------------------------------------------------------------------------
const COMMON = /* wgsl */`
struct Lev { g: f32, phi: f32, tau: f32, amp: f32, phi2: f32, tau2: f32, amp2: f32, seed: f32 };
struct G { vp: mat4x4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, sun: vec4f, sunCol: vec4f,
  hor: vec4f, zen: vec4f, low: vec4f, sheenA: vec4f, sheenB: vec4f,
  res: vec4f /* w h pxPerUnit@1 night */, misc: vec4f /* haze k, N, nparts, time */, lev: array<Lev, 4> };
struct Inst { c: vec3f, s: f32, q: vec4f, ph: f32, flap: f32, shade: u32, wp: f32 };
struct Pose { a: f32, b: f32, f: f32, down: f32, bob: f32 };
const PI = 3.14159265;
fn h1(n: u32) -> f32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return f32((x >> 22u) ^ x) / 4294967296.0; }
fn h3(n: u32) -> vec3f { return vec3f(h1(n * 3u + 11u), h1(n * 3u + 12u), h1(n * 3u + 13u)); }
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn pose(ph: f32, k: f32) -> Pose { var p: Pose;
  p.a = 0.13 + k * 0.52 * cos(ph); p.b = 0.12 + k * 0.62 * cos(ph - 1.15);
  p.f = k * 0.75 * smoothstep(0.15, 1.0, -sin(ph - 0.25)); p.down = k * sin(ph); p.bob = -k * 0.035 * cos(ph - 0.5); return p; }
fn dirA(a: f32) -> vec2f { return vec2f(sin(a), cos(a)); }
fn joints(f: f32) -> array<vec2f, 4> { var j: array<vec2f, 4>;
  j[0] = vec2f(0.17, 0.055); j[1] = j[0] + 0.22 * dirA(-0.61 - 0.30 * f);
  j[2] = j[1] + 0.30 * dirA(0.49 + 0.25 * f); j[3] = j[2] + 0.16 * dirA(-0.14 - 0.75 * f); return j; }
fn bend(x: f32, y: f32, z: f32, side: f32, p: Pose) -> vec3f {
  let yy = max(y - 0.055, 0.0); let b = select(p.b, 1e-3, abs(p.b) < 1e-3); let t = p.a + b * yy;
  let z1 = z - 0.30 * p.down * (x - 0.12) * yy;
  return vec3f(x, side * (min(y, 0.055) + (sin(t) - sin(p.a)) / b - z1 * sin(t)), (cos(p.a) - cos(t)) / b + z1 * cos(t) + p.bob + 0.025); }
const BX = array<f32, 10>(-0.33, -0.25, -0.12, 0.04, 0.16, 0.235, 0.295, 0.345, 0.385, 0.405);
const BR = array<f32, 10>(0.004, 0.036, 0.074, 0.096, 0.088, 0.066, 0.061, 0.055, 0.034, 0.012);
const BZ = array<f32, 10>(0.004, 0.0, -0.006, -0.012, -0.004, 0.010, 0.020, 0.024, 0.017, 0.012);
fn body(u: f32) -> vec3f { let t = clamp(u, 0.0, 0.9999) * 9.0; let i = u32(t); let f = t - f32(i);
  let i0 = max(i, 1u) - 1u; let i3 = min(i + 2u, 9u);
  let a = vec3f(BX[i0], BR[i0], BZ[i0]); let b = vec3f(BX[i], BR[i], BZ[i]);
  let c = vec3f(BX[i + 1u], BR[i + 1u], BZ[i + 1u]); let d = vec3f(BX[i3], BR[i3], BZ[i3]);
  var r = 0.5 * (2.0 * b + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
  r.y = max(r.y, 0.0); return r; }
// the surface point of part k at (u, v) in [0,1]^2; x forward, y left, z up, half-span 1
fn raven(k: u32, u: f32, v01: f32, p: Pose) -> vec3f {
  let A = parts[4u * k]; let B = parts[4u * k + 1u]; let C = parts[4u * k + 2u];
  let side = A.y; let v = v01 * 2.0 - 1.0; let kind = u32(A.x);
  if (kind == 0u) {
    let tip = 1.0 - smoothstep(0.80, 1.0, u); let round_ = sqrt(max(0.0, 1.0 - pow(max(u - 0.80, 0.0) / 0.20, 2.0)));
    var w = B.z * mix(0.55, 1.0, smoothstep(0.0, 0.3, u)) * round_ * (1.0 - C.x * smoothstep(0.42, 0.68, u));
    if (A.z > 2.5) {                                   // tail
      let d = dirA(B.x); let root = vec2f(-0.215 - 0.02 * abs(A.w), 0.030 * A.w);
      let q = root + d * (u * B.y) + vec2f(d.y, -d.x) * (v * w * 1.05);
      return vec3f(q.x, q.y, B.w + p.bob * (1.0 - u) + v * w * 0.10 * sign(A.w + 0.001) + 0.03 * p.down * u * u); }
    let j = joints(p.f); let b = u32(A.z); let root = mix(j[b], j[b + 1u], A.w);
    let psi = B.x - p.f * 0.95 * C.y; let curv = -0.22 * C.y * u * u * select(0.0, 1.0, C.w < 1.5);
    let d = dirA(psi + curv); let q = root + d * (u * B.y) + vec2f(d.y, -d.x) * (v * w);
    var z = B.w * mix(1.0, 0.35, u) - v * w * 0.16;
    if (C.w < 1.5) { z += u * u * (0.035 + 0.055 * p.down) * (0.4 + A.w); }
    return bend(q.x, q.y, z, side, p); }
  if (kind == 1u) { let r = body(u); let a = v01 * 2.0 * PI; let e = 1.0 - 0.10 * smoothstep(0.2, 0.7, u) ;
    return vec3f(r.x, r.y * e * sin(a), r.z - r.y * 0.98 * cos(a) + p.bob * (1.0 - u * 0.4)); }
  if (kind == 3u) { let uu = clamp(B.x - u * B.y / 0.72, 0.0, 1.0); let r = body(uu);
    let w = B.z * sqrt(max(0.0, 1.0 - pow(max(u - 0.55, 0.0) / 0.45, 2.0))) * mix(0.6, 1.0, smoothstep(0.0, 0.3, u));
    let rad = max(r.y, 0.03); let a = A.w * 2.0 * PI + v * w / rad; let lift = B.w + 0.011 * u - 0.004 * v * v;
    let e = 1.0 - 0.10 * smoothstep(0.2, 0.7, uu);
    return vec3f(r.x, (r.y * e + lift) * sin(a), r.z - (r.y * 0.98 + lift) * cos(a) + p.bob * (1.0 - uu * 0.4)); }
  if (kind == 2u) { let a = v01 * 2.0 * PI; let t = 1.0 - u; let r = vec2f(0.017, 0.024) * pow(max(t, 0.0), 0.62);
    return vec3f(0.385 + 0.125 * u, r.x * sin(a), 0.017 - 0.022 * u * u - r.y * cos(a) + p.bob * 0.6); }
  if (kind == 4u) { let j = joints(p.f); let t = u * 3.0; let b = min(u32(t), 2u); let c = mix(j[b], j[b + 1u], t - f32(b));
    let a = v01 * 2.0 * PI; let r = mix(0.062, 0.016, u); let patag = 0.030 * sin(clamp(u * 1.5, 0.0, 1.0) * PI);
    return bend(c.x + patag * 0.9 - 0.45 * r + r * cos(a), c.y, mix(0.024, 0.010, u) * sin(a), side, p); }
  if (kind == 5u) { let r = body(0.12 + 0.72 * u); let a = v01 * 2.0 * PI; let q = 0.93 * sqrt(fract(v01 * 977.0 + u * 53.0));
    return vec3f(r.x, q * r.y * sin(a), r.z - q * r.y * cos(a) + p.bob); }
  if (kind == 6u) { let a = v01 * 2.0 * PI; let b = u * PI;
    return vec3f(0.345, side * 0.047, 0.036 + p.bob * 0.6) + 0.0095 * vec3f(sin(b) * cos(a), side * cos(b), sin(b) * sin(a)); }
  if (kind == 7u) { let y = u * 0.94 + 0.05; let s = p.f * 0.55 * max(y - 0.3, 0.0);
    let le = 0.17 + 0.03 * smoothstep(0.1, 0.5, y) - 0.17 * smoothstep(0.6, 1.0, y);
    let te = mix(-0.20, -0.13, smoothstep(0.05, 0.55, y)) + 0.14 * smoothstep(0.6, 1.0, y);
    return bend(mix(le, te, v01) - s, y * (1.0 - 0.22 * p.f), 0.0, side, p); }
  if (kind == 8u) { return vec3f(mix(-0.2, -0.56, u), v * mix(0.045, 0.17, u), 0.0); }
  return vec3f(mix(-0.32, 0.48, u), v * 0.055, 0.02 * v); }
fn flapOf(id: u32) -> f32 { return mix(0.75, 1.1, h1(id * 7u + 3u)); }
fn haze(d: vec3f) -> vec3f {
  let e = d.z; let up = 1.0 - exp(-max(e, 0.0) * 2.6); let dn = 1.0 - exp(-max(-e, 0.0) * 3.2);
  var c = mix(G_.hor.rgb, G_.zen.rgb, up); c = mix(c, G_.low.rgb, dn);
  let m = max(dot(d, G_.sun.xyz), 0.0);
  return c + G_.sunCol.rgb * (0.055 * pow(m, 6.0) + 0.10 * pow(m, 40.0)) * (1.0 - 0.7 * dn); }
fn shadeRaven(n0: vec3f, wd: vec3f, u: f32, v01: f32, grp: f32, detail: f32) -> vec3f {
  let V = -wd; var n = n0; if (dot(n, V) < 0.0) { n = -n; }
  let v = v01 * 2.0 - 1.0; let feather = select(0.0, 1.0, grp < 4.5 || (grp > 5.5 && grp < 6.5));
  let L = G_.sun.xyz; let sc = G_.sunCol.rgb;
  let nv = clamp(dot(n, V), 0.0, 1.0); let nl = dot(n, L);
  let amb = mix(mix(G_.low.rgb, G_.hor.rgb, 0.45), G_.zen.rgb * 1.3 + 0.12 * G_.hor.rgb, smoothstep(-0.7, 0.8, n.z));
  let H = normalize(L + V); let nh = max(dot(n, H), 0.0);
  let irid = mix(G_.sheenA.rgb, G_.sheenB.rgb, smoothstep(0.15, 0.95, nv + 0.25 * v * feather));
  let R = reflect(wd, n); let fr = 0.05 + 0.75 * pow(1.0 - nv, 4.0);
  var c = vec3f(0.030, 0.031, 0.038) * (amb * 1.5 + sc * max(nl, 0.0) * 0.9);
  c += irid * (amb * 0.10 + sc * (0.13 * pow(nh, 9.0) + 0.10 * pow(nh, 60.0)) * smoothstep(-0.1, 0.25, nl));
  c += fr * 0.42 * haze(R);
  c += feather * vec3f(0.9, 0.55, 0.35) * sc * 0.030 * max(-nl, 0.0) * smoothstep(0.2, 1.0, u);
  let edge = mix(1.0, mix(0.34, 1.12, smoothstep(1.0, 0.62, abs(v))), feather * detail);
  let quill = 1.0 + 0.7 * feather * detail * (1.0 - smoothstep(0.02, 0.07, abs(v)));
  let root = mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 0.45, u)), feather * detail);
  if (grp > 8.5) { return vec3f(0.01) + sc * pow(nh, 90.0) * 1.5 + 0.5 * fr * haze(R); }
  return c * edge * quill * root; }
fn pack(c: vec3f) -> u32 { return pack4x8unorm(vec4f(sqrt(clamp(c * 0.5, vec3f(0.0), vec3f(1.0))), 0.0)); }
fn unpackC(x: u32) -> vec3f { let q = unpack4x8unorm(x).rgb; return 2.0 * q * q; }
`;
const EXPAND = /* wgsl */`${COMMON}
struct Exp { c: vec3f, g: f32, q: vec4f, id: u32, lev: u32, n: u32, solid: f32 };
@group(0) @binding(0) var<uniform> G_: G;
@group(0) @binding(1) var<storage, read> parts: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> inst: array<Inst>;
@group(0) @binding(3) var<storage, read_write> cnt: array<atomic<u32>, 8>;
@group(0) @binding(4) var<storage, read> src: array<Exp>;
@group(0) @binding(5) var<storage, read_write> dst: array<Exp>;
@group(0) @binding(6) var<uniform> slot_: array<vec4u, 3>;   // (slot, 0, dst capacity, 0), capacity per lod, offset per lod
fn warp(q: vec3f, tau: f32, amp: f32, seed: f32) -> vec3f { if (amp <= 0.0) { return q; }
  var p = q; var f = 2.0; var a = 0.21;
  for (var i = 0; i < 7; i++) { let s = seed * 1.7 + f32(i) * 2.399; let r = p * f + vec3f(s, s * 1.3, s * 0.7) + tau * (1.0 + 0.35 * f32(i)) * vec3f(0.9, -0.7, 1.1);
    p += amp * a * vec3f(sin(r.z) + 0.8 * cos(r.y * 1.13), sin(r.x) + 0.8 * cos(r.z * 0.91), 0.62 * (sin(r.y) + 0.8 * cos(r.x * 1.07)));
    p = vec3f(p.y, p.z, p.x); f *= 1.72; a *= 0.58; }
  return vec3f(p.z, p.x, p.y); }
fn at(j: u32, k: u32, u: f32, v: f32, phi: f32, tau: f32, amp: f32, fl: f32, seed: f32, d0: vec3f) -> vec3f {
  let t = raven(k, u, v, pose(phi, fl)); let puff = (h3(j) - 0.5) * (0.004 + 0.030 * amp);
  return warp(t + puff, tau, amp, seed) - d0; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let slot = slot_[0]; let j = gid.x + gid.y * 4194240u; let E = src[slot.x]; if (j >= E.n || j == 0u) { return; }
  let L = G_.lev[E.lev]; let B = G_.lev[E.lev + 1u];
  let r = fract(vec3f(0.5) + vec3f(f32(j & 4095u), f32(j & 4095u), f32(j & 4095u)) * vec3f(0.8191725134, 0.6710436067, 0.5497004779)
        + fract(f32(j >> 12u) * vec3f(0.3306149, 0.5946135, 0.5731575)));   // R3 sequence, any prefix is even
  var lo = 0u; var hi = u32(G_.misc.z) - 1u;
  for (; lo < hi;) { let m = (lo + hi) / 2u; if (parts[4u * m + 2u].z < r.x) { lo = m + 1u; } else { hi = m; } }
  let k = lo; let u = r.y; let v = r.z;
  let seed = L.seed + select(0.0, h1(E.id) * 40.0, E.id != 0u); let fl = select(flapOf(E.id), 1.0, E.id == 0u);
  let off = select((h1(E.id * 5u + 1u)) * 6.28, 0.0, E.id == 0u);
  let p0 = vec3f(${P0.join(",")}); let w0 = warp(p0, L.tau, L.amp, seed) - p0; let w1 = warp(p0, L.tau2, L.amp2, seed) - p0;
  let a = at(j, k, u, v, L.phi + off, L.tau, L.amp, fl, seed, w0); if (E.lev < 2u && length(a - p0) < 0.0042) { return; }
  let s = L.g / ${S}.0; let c = E.c + qrot(E.q, a * E.g);
  let rel = c - G_.cam.xyz; let z = dot(rel, G_.fwd.xyz); let dist = length(rel);
  let grow = sqrt(G_.misc.y / f32(E.n)); let fade = clamp((f32(E.n) - f32(j)) / (0.15 * f32(E.n)), 0.0, 1.0);
  let bs = s * grow * mix(0.85, 1.15, h1(j * 3u + 1u)) * select(1.0, fade, E.n < u32(G_.misc.y)) * select(smoothstep(600.0, 1100.0, E.solid), smoothstep(420.0, 700.0, E.solid), E.id == 0u);
  if (bs <= 0.0) { return; }
  if (z < 0.004 + bs * 0.2 || dist > G_.misc.x * 4.4) { return; }
  let m = bs * 1.2 / z; let sx = abs(dot(rel, G_.right.xyz)) / z; let sy = abs(dot(rel, G_.up.xyz)) / z;
  let ty = ${TANV}; if (sx > ty * G_.res.x / G_.res.y + m || sy > ty + m) { return; }
  let b = at(j, k, u, v, L.phi2 + off, L.tau2, L.amp2, fl, seed, w1);
  var t = (b - a) * E.g / 0.05 * 1.15; t = t / (1.0 + length(t)) * 0.75;
  // heading, then bank into the turn
  let hd = normalize(vec3f(1.0, 0.0, 0.0) + vec3f(-abs(t.x) * 0.3, t.y, t.z * 0.8));
  let yaw = atan2(hd.y, hd.x); let pit = -asin(clamp(hd.z, -1.0, 1.0)); let rol = -yaw * 0.9 + (h1(j * 9u) - 0.5) * 0.25;
  var q = qmul(vec4f(0.0, 0.0, sin(yaw / 2.0), cos(yaw / 2.0)), vec4f(0.0, sin(pit / 2.0), 0.0, cos(pit / 2.0)));
  q = qmul(E.q, qmul(q, vec4f(sin(rol / 2.0), 0.0, 0.0, cos(rol / 2.0))));
  var I: Inst; I.c = c; I.s = bs; I.q = q; I.ph = B.phi + h1(j * 5u + 1u) * 6.28; I.flap = flapOf(j);
  let wp = (1.0 - smoothstep(0.0, 0.5, L.amp)) * smoothstep(10.0, 2.2, bs * G_.res.z / z * 2.0 * 1080.0 / G_.res.y);
  if (wp > 0.0) { let e = 0.004; let p = pose(L.phi + off, fl); let q0 = raven(k, u, v, p);
    let u1 = select(u + e, u - e, u > 0.5); let v1 = select(v + e, v - e, v > 0.5);
    let n = normalize(cross((raven(k, u1, v, p) - q0) * sign(u1 - u), (raven(k, u, v1, p) - q0) * sign(v1 - v)) + vec3f(0.0, 0.0, 1e-9));
    I.shade = pack(shadeRaven(qrot(E.q, n), rel / dist, u, v, parts[4u * k + 2u].w, 1.0)); }
  I.wp = wp;
  let px = bs * 2.0 * G_.res.z / z; let pn = px * 1080.0 / G_.res.y;   // pn: pixels at 1080p
  if (pn > 600.0 && slot.z > 0u) { let i = atomicAdd(&cnt[4], 1u); if (i < slot.z) { var X: Exp; X.c = c; X.g = bs; X.q = q; X.id = j + E.id * 7919u; X.lev = E.lev + 1u;
      X.n = u32(G_.misc.y * clamp(pow(pn / ${S}.0 / 2.2, 2.0), 0.02, 1.0)); X.solid = pn; dst[i] = X; I.wp = -pn; I.ph = B.phi + h1(X.id * 5u + 1u) * 6.28; I.flap = flapOf(X.id); } }
  let lod = select(select(select(3u, 2u, px > 4.0), 1u, px > 15.0), 0u, px > 110.0);
  let i = atomicAdd(&cnt[lod], 1u); if (i < slot_[1][lod]) { inst[slot_[2][lod] + i] = I; } }
`;
const ARGS = /* wgsl */`
struct Exp { c: vec3f, g: f32, q: vec4f, id: u32, lev: u32, n: u32, solid: f32 };
@group(0) @binding(0) var<storage, read_write> cnt: array<u32, 8>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;   // K x 3
@group(0) @binding(2) var<storage, read> dst: array<Exp>;
@group(0) @binding(3) var<uniform> k: array<vec4u, 2>;              // K; capacity per lod
@group(0) @binding(4) var<storage, read_write> draw: array<u32>;    // 4 lods x 4
@group(0) @binding(5) var<storage, read> range: array<vec4u>;
@compute @workgroup_size(1) fn main() {
  for (var i = 0u; i < k[0].x; i++) { let on = i < min(cnt[4], k[0].x); let n = select(0u, dst[i].n, on);
    let w = (n + 63u) / 64u; args[3u * i] = min(w, 65535u); args[3u * i + 1u] = select(1u, (w + 65534u) / 65535u, w > 0u); args[3u * i + 2u] = select(0u, 1u, on); }
  for (var l = 0u; l < 4u; l++) { draw[4u * l] = range[l].y; draw[4u * l + 1u] = min(cnt[l], k[1][l]); draw[4u * l + 2u] = range[l].x; draw[4u * l + 3u] = 0u; } }
`;
const DRAW = /* wgsl */`${COMMON}
@group(0) @binding(0) var<uniform> G_: G;
@group(0) @binding(1) var<storage, read> parts: array<vec4f>;
@group(0) @binding(2) var<storage, read> inst: array<Inst>;
@group(0) @binding(3) var<storage, read> verts: array<u32>;
@group(0) @binding(4) var<uniform> lod: vec4u;
struct VO { @builtin(position) p: vec4f, @location(0) n: vec3f, @location(1) w: vec3f, @location(2) uv: vec2f, @location(3) @interpolate(flat) ps: vec4f, @location(4) @interpolate(flat) grp: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let I = inst[lod.y + ii]; let c = verts[vi]; let k = c >> 22u; let u = f32((c >> 11u) & 2047u) / 2047.0; let v = f32(c & 2047u) / 2047.0;
  let P = pose(I.ph, I.flap); let e = 0.02; let a = raven(k, u, v, P);
  let us = select(e, -e, u > 0.5); let vs_ = select(e, -e, v > 0.5);
  let n = cross((raven(k, u + us, v, P) - a) * sign(us), (raven(k, u, v + vs_, P) - a) * sign(vs_));
  var o: VO; o.w = I.c + qrot(I.q, a * I.s); o.p = G_.vp * vec4f(o.w - G_.cam.xyz, 1.0); o.n = qrot(I.q, n * 1e4); o.uv = vec2f(u, v);
  o.ps = vec4f(unpackC(I.shade), I.wp); o.grp = vec2f(parts[4u * k + 2u].w, select(0.0, 1.0, lod.x < 1u)); return o; }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let rel = i.w - G_.cam.xyz; let d = length(rel); let wd = rel / d; let n = normalize(i.n + vec3f(0.0, 0.0, 1e-12));
  if (i.ps.w < 0.0) { let q = vec2u(i.p.xy); let h = fract(52.9829189 * fract(dot(vec2f(q) + G_.misc.w * 5.588, vec2f(0.06711056, 0.00583715))));
    if (h < smoothstep(1300.0, 3200.0, -i.ps.w)) { discard; } }
  var c = shadeRaven(n, wd, i.uv.x, i.uv.y, i.grp.x, i.grp.y);
  if (i.ps.w > 0.0) { let l = dot(c, vec3f(0.3, 0.5, 0.2)); c = mix(c, i.ps.rgb * clamp(0.62 + 7.0 * l, 0.6, 1.7), i.ps.w); }
  let T = exp(-pow(d / G_.misc.x, 1.25)); return vec4f(mix(haze(wd), c, T), 1.0); }
`;
const SKY = /* wgsl */`${COMMON}
@group(0) @binding(0) var<uniform> G_: G;
@group(0) @binding(1) var<storage, read> parts: array<vec4f>;
struct VO { @builtin(position) p: vec4f, @location(0) q: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { var o: VO; o.q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0; o.p = vec4f(o.q, 0.0, 1.0); return o; }
fn hh(p: vec3i) -> f32 { return h1(u32(p.x * 73856093) ^ u32(p.y * 19349663) ^ u32(p.z * 83492791)); }
fn vn(x: vec3f) -> f32 { let i = vec3i(floor(x)); let f = fract(x); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hh(i), hh(i + vec3i(1,0,0)), w.x), mix(hh(i + vec3i(0,1,0)), hh(i + vec3i(1,1,0)), w.x), w.y),
             mix(mix(hh(i + vec3i(0,0,1)), hh(i + vec3i(1,0,1)), w.x), mix(hh(i + vec3i(0,1,1)), hh(i + vec3i(1,1,1)), w.x), w.y), w.z); }
fn fbm(p0: vec3f) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var i = 0; i < 6; i++) { s += a * vn(p); p = vec3f(0.8 * p.x + 0.6 * p.y, -0.6 * p.x + 0.8 * p.y, p.z) * 2.03 + 7.1; a *= 0.5; } return s; }
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d = normalize(G_.fwd.xyz + G_.right.xyz * i.q.x * ${TANV} * G_.res.x / G_.res.y + G_.up.xyz * i.q.y * ${TANV});
  var c = haze(d); let m = max(dot(d, G_.sun.xyz), 0.0);
  let night = G_.res.w;
  if (night > 0.0) { let g = d * 210.0; let id = vec3i(floor(g)); let r = hh(id); let f = fract(g) - 0.5; 
    c += night * smoothstep(0.985, 1.0, r) * exp(-dot(f, f) * 38.0) * vec3f(0.9, 0.95, 1.1) * 1.6 * smoothstep(0.0, 0.35, d.z + 0.1); }
  c += G_.sunCol.rgb * (smoothstep(0.99955, 0.99975, m) * 1.6);
  // cloud streaks at infinity, so they look the same from every scale
  let el = d.z; let q = vec3f(d.xy / (abs(el) + 0.22), el * 1.5) * vec3f(1.1, 1.1, 1.0);
  let w = fbm(q * 0.9 + 3.0); let n = fbm(q * 1.7 + vec3f(w * 2.2, w * 1.4, 0.0) + G_.misc.w * 0.0);
  let cov = smoothstep(0.46, 0.78, n) * smoothstep(0.0, 0.16, abs(el) + 0.05);
  let lit = mix(G_.hor.rgb, G_.zen.rgb, 0.35) * 0.9 + G_.sunCol.rgb * (0.05 + 0.20 * pow(m, 5.0)) * smoothstep(0.9, 0.5, n);
  c = mix(c, lit, cov * select(0.62, 0.40, el < 0.0) * (1.0 - 0.55 * night));
  return vec4f(c, 1.0); }
`;
const ACC = /* wgsl */`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<uniform> k: vec4u;   // out w, out h, ss, reset
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= k.x || g.y >= k.y) { return; }
  var c = vec3f(0.0); for (var y = 0u; y < k.z; y++) { for (var x = 0u; x < k.z; x++) { c += min(textureLoad(t, g.xy * k.z + vec2u(x, y), 0).rgb, vec3f(12.0)); } }
  let i = g.y * k.x + g.x; let o = select(acc[i], vec4f(0.0), k.w == 1u); acc[i] = o + vec4f(c / f32(k.z * k.z), 1.0); }
`;
const POST = /* wgsl */`
@group(0) @binding(0) var<storage, read> acc: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> o: array<u32>;
@group(0) @binding(2) var<uniform> k: vec4u;
@group(0) @binding(3) var<uniform> e: vec4f;
fn at(p: vec2i) -> vec3f { let q = clamp(p, vec2i(0), vec2i(k.xy) - 1); let c = acc[u32(q.y) * k.x + u32(q.x)]; return c.rgb / max(c.a, 1.0); }
fn aces(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= k.x || g.y >= k.y) { return; }
  let p = vec2i(g.xy); var c = at(p); var b = vec3f(0.0); let u = f32(k.y) / 1080.0;
  for (var i = 0; i < 28; i++) { let r = sqrt((f32(i) + 0.5) / 28.0) * 46.0 * u; let a = f32(i) * 2.39996; b += max(at(p + vec2i(vec2f(cos(a), sin(a)) * r)) - 0.8, vec3f(0.0)); }
  c += b / 28.0 * 0.30; let q = (vec2f(g.xy) + 0.5) / vec2f(k.xy) - 0.5; c *= e.x * (1.0 - 0.55 * dot(q, q));
  c = aces(c); let lm = dot(c, vec3f(0.2, 0.7, 0.1)); c = max(mix(vec3f(lm), c, 1.22), vec3f(0.0)); c = pow(c, vec3f(1.0 / 2.2)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.38); let n = fract(52.9829189 * fract(dot(vec2f(g.xy), vec2f(0.06711056, 0.00583715)))) - 0.5;
  o[g.y * k.x + g.x] = pack4x8unorm(vec4f(c + n / 255.0, 1.0)); }
`;

// ---- time -------------------------------------------------------------------------------------------
const PAL = [ // dawn, steel, violet dusk
  { hor: [1.00, .56, .34], zen: [.13, .24, .47], low: [.30, .21, .26], sun: [1.0, .60, .34], k: 5.0, night: 0, a: [.42, .16, .85], b: [.05, .42, .62] },
  { hor: [.66, .78, .84], zen: [.16, .30, .46], low: [.24, .32, .38], sun: [1.0, .93, .80], k: 4.2, night: 0, a: [.20, .25, .80], b: [.04, .50, .52] },
  { hor: [.62, .20, .33], zen: [.022, .032, .115], low: [.07, .04, .13], sun: [1.0, .42, .40], k: 3.4, night: 1, a: [.60, .16, .70], b: [.10, .28, .85] }];
const mod = (a, n) => ((a % n) + n) % n, mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10); };
export const CAM = { keys: [ // per level: [z, azimuth turns, elevation deg]; az and el repeat after one level + the turn
  [0, .34, -40], [.2, .52, -17], [.42, .74, 9], [.62, .94, 12], [.80, 1.13, -28], [.92, 1.265, -48], [1, 1.34, -40]] };
function camAt(z) { const m = Math.floor(z), f = z - m, K = CAM.keys, n = K.length - 1;
  let i = 0; while (i < n - 1 && f >= K[i + 1][0]) i++;
  const tan = (j) => { const wrap = (q) => q < 0 ? K[n + q].map((v, c) => c === 0 ? v - 1 : c === 1 ? v - 1 : v) : q > n ? K[q - n].map((v, c) => c < 2 ? v + 1 : v) : K[q];
    const a = wrap(j - 1), b = wrap(j + 1); return [1, 2].map((c) => (b[c] - a[c]) / (b[0] - a[0])); };
  const a = K[i], b = K[i + 1], h = b[0] - a[0], t = (f - a[0]) / h, ma = tan(i), mb = tan(i + 1);
  const H = [0, 1].map((c) => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[c + 1] + (t3 - 2 * t2 + t) * h * ma[c] + (-2 * t3 + 3 * t2) * b[c + 1] + (t3 - t2) * h * mb[c]; });
  return { az: H[0] * 2 * Math.PI, el: H[1] * D2R }; }
// wingbeat phase as a function of apparent size: slow when large, and still for a raven far bigger than the frame
const PHI = (() => { const n = 6000, a = Math.log(1e6), b = Math.log(1e-8), d = (a - b) / n, t = new Float64Array(n + 1);
  const om = (lg) => { const g = Math.exp(lg); return 2 * Math.PI * .72 * Math.pow(g / .4, -.16) / (1 + Math.pow(g / 1.2, 1.6)); };
  for (let i = 0; i < n; i++) t[i + 1] = t[i] + d * (om(a - i * d) + 4 * om(a - (i + .5) * d) + om(a - (i + 1) * d)) / 6;
  return (lg) => { const x = Math.min(n - 1e-9, Math.max(0, (a - lg) / d)), i = Math.floor(x); return t[i] + (t[i + 1] - t[i]) * (x - i); }; })();
export function frameState(z, T) {
  const lnS = Math.log(S), m = Math.floor(z), f = z - m, tz = T / lnS;
  const lev = (n, zz) => { const lg = Math.log(G0) + lnS * (n - zz), g = Math.exp(lg);
    return { g, phi: tz * PHI(lg), tau: tz * .36 / g, amp: sss(Math.log(.50), Math.log(5), lg) }; };
  const L = [2, 1, 0, -1].map((n) => { const a = lev(n, f), b = lev(n, f + .05 / T); return [a.g, mod(a.phi, 2 * Math.PI), a.tau, a.amp, mod(a.phi, 2 * Math.PI) + (b.phi - a.phi), b.tau, b.amp, mod(m + n, 3) * 3.1]; });
  const w = sss(.35, .95, f), g1 = L[1][0], g2 = L[0][0];
  const c0 = P0.map((p) => p * g1 * w), c1 = P0.map((p) => -p * g1 * (1 - w)), c2 = P0.map((p, i) => c1[i] - p * g2);
  const { az, el } = camAt(z), o = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  const t = ss(.22, .62, f), A = PAL[mod(m, 3)], B = PAL[mod(m + 1, 3)], pm = (k) => A[k].map((v, i) => mix(v, B[k][i], t));
  return { L, c0, c1, c2, cam: o, sunCol: pm("sun").map((v) => v * mix(A.k, B.k, t)), hor: pm("hor"), zen: pm("zen"), low: pm("low"), a: pm("a"), b: pm("b"), night: mix(A.night, B.night, t) }; }

// ---- renderer ---------------------------------------------------------------------------------------
export async function createFilm(device, { w = 1920, h = 1080, ss: SSF = 2, N = 1 << 22, T = 25, caps = [150000, 1000000, 4000000, 17000000], K = 48, exposure = 0.86 } = {}) {
  const off = [0, caps[0], caps[0] + caps[1], caps[0] + caps[1] + caps[2]], total = off[3] + caps[3];
  const U = GPUBufferUsage, W = w * SSF, H = h * SSF, P = ravenParts(), M = meshes(P);
  const buf = (size, usage, data) => { const b = device.createBuffer({ size: Math.ceil(size / 16) * 16, usage: usage | U.COPY_DST }); if (data) device.queue.writeBuffer(b, 0, data); return b; };
  const parts = buf(P.length * 64, U.STORAGE, new Float32Array(P.flatMap((p) => p.row))), verts = buf(M.verts.byteLength, U.STORAGE, M.verts);
  const range = buf(64, U.STORAGE, new Uint32Array(M.range.flatMap(([a, n]) => [a, n, 0, 0])));
  const inst = buf(total * 48, U.STORAGE), cnt = buf(32, U.STORAGE | U.COPY_SRC), EXPB = 48;
  const lists = [0, 1, 2].map(() => buf((K + 1) * EXPB, U.STORAGE)), args = buf(K * 12, U.STORAGE | U.INDIRECT), draw = buf(64, U.STORAGE | U.INDIRECT);
  const GSZ = 64 + 13 * 16 + 4 * 32, gbuf = buf(GSZ, U.UNIFORM);
  const slots = [0, 1].map((dst) => { const d = new Uint32Array((K + 1) * 64); for (let i = 0; i <= K; i++) d.set([i, 0, dst ? K : 0, 0, ...caps, ...off], i * 64); return buf(d.byteLength, U.UNIFORM, d); });
  const mk = async (code, opt) => { const module = device.createShaderModule({ code }); const e = (await module.getCompilationInfo()).messages.filter((x) => x.type === "error");
    if (e.length) throw new Error(e.map((x) => `${x.lineNum}:${x.linePos} ${x.message} | ${code.split("\n")[x.lineNum - 1].slice(0, 200)}`).join("\n")); return opt(module); };
  const comp = (code) => mk(code, (module) => device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" } }));
  const V = GPUShaderStage, bl = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: V.COMPUTE, buffer: { type: "uniform" } }, { binding: 1, visibility: V.COMPUTE, buffer: { type: "read-only-storage" } },
    { binding: 2, visibility: V.COMPUTE, buffer: { type: "storage" } }, { binding: 3, visibility: V.COMPUTE, buffer: { type: "storage" } },
    { binding: 4, visibility: V.COMPUTE, buffer: { type: "read-only-storage" } }, { binding: 5, visibility: V.COMPUTE, buffer: { type: "storage" } },
    { binding: 6, visibility: V.COMPUTE, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 48 } }] });
  const pExp = await mk(EXPAND, (module) => device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [bl] }), compute: { module, entryPoint: "main" } }));
  const pArgs = await comp(ARGS), pAcc = await comp(ACC), pPost = await comp(POST);
  const rp = (code, depth) => mk(code, (module) => device.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: "vs" }, fragment: { module, entryPoint: "fs", targets: [{ format: "rgba16float" }] },
    primitive: { topology: "triangle-list" }, multisample: { count: 4 }, depthStencil: { format: "depth32float", depthWriteEnabled: depth, depthCompare: depth ? "greater" : "always" } }));
  const pDraw = await rp(DRAW, true), pSky = await rp(SKY, false);
  const tex = (format, usage, sampleCount = 1) => device.createTexture({ size: [W, H], format, usage, sampleCount });
  const RA = GPUTextureUsage.RENDER_ATTACHMENT, ms = tex("rgba16float", RA, 4), dp = tex("depth32float", RA, 4), rs = tex("rgba16float", RA | GPUTextureUsage.TEXTURE_BINDING);
  const acc = buf(w * h * 16, U.STORAGE), out = buf(w * h * 4, U.STORAGE | U.COPY_SRC);
  const bg = (p, ...bs) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bs.map((b, binding) => ({ binding, resource: b instanceof GPUBuffer ? { buffer: b } : b })) });
  const exB = (src, dst, sl) => device.createBindGroup({ layout: bl, entries: [gbuf, parts, inst, cnt, src, dst].map((buffer, binding) => ({ binding, resource: { buffer } })).concat([{ binding: 6, resource: { buffer: sl, size: 48 } }]) });
  // pass A: giant m+2 -> lists[1]; pass B: lists[1] -> lists[2]; pass C: lists[2] -> nothing further
  const eA = exB(lists[0], lists[1], slots[1]), eB = exB(lists[1], lists[2], slots[1]), eC = exB(lists[2], lists[0], slots[0]);
  const ku = buf(32, U.UNIFORM, new Uint32Array([K, 0, 0, 0, ...caps]));
  const aB = bg(pArgs, cnt, args, lists[1], ku, draw, range), aC = bg(pArgs, cnt, args, lists[2], ku, draw, range);
  const lodU = [0, 1, 2, 3].map((l) => buf(16, U.UNIFORM, new Uint32Array([l, off[l], 0, 0])));
  const dB = lodU.map((u) => bg(pDraw, gbuf, parts, inst, verts, u)), sB = device.createBindGroup({ layout: pSky.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: gbuf } }] });
  const au = [0, 1].map((r) => buf(16, U.UNIFORM, new Uint32Array([w, h, SSF, r]))), acB = au.map((u) => bg(pAcc, rs.createView(), acc, u));
  const eu = buf(16, U.UNIFORM, new Float32Array([exposure, 0, 0, 0])), poB = bg(pPost, acc, out, au[0], eu);
  const HZ = 14;
  function pushList(b, xs) { const d = new ArrayBuffer(EXPB * Math.max(1, xs.length)), F = new Float32Array(d), I = new Uint32Array(d);
    xs.forEach((x, i) => { F.set([...x.c, x.g, 0, 0, 0, 1], i * 12); I.set([x.id, x.lev, x.n], i * 12 + 8); F[i * 12 + 11] = x.px; }); device.queue.writeBuffer(b, 0, d); }
  function sub(z, k, first, jit) {
    const s = frameState(z, T), o = s.cam, fw = o.map((v) => -v), rl = Math.hypot(fw[0], fw[1]), rt = [fw[1] / rl, -fw[0] / rl, 0];
    const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
    const ay = 1 / TANV, ax = ay * h / w, near = .004, jx = jit[0] * 2 / w, jy = jit[1] * 2 / h;
    const vp = new Float32Array(16); for (let c = 0; c < 3; c++) { vp[c * 4] = rt[c] * ax + fw[c] * jx; vp[c * 4 + 1] = up[c] * ay + fw[c] * jy; vp[c * 4 + 3] = fw[c]; } vp[14] = near; // reversed infinite z
    const pxu = h / (2 * TANV), F = new Float32Array(GSZ / 4); F.set(vp); const sl = Math.hypot(.80, .42, .20), sun = [.80 / sl, -.42 / sl, .20 / sl];
    [[...o, 0], [...rt, 0], [...up, 0], [...fw, 0], [...sun, 0], [...s.sunCol, 0], [...s.hor, 0], [...s.zen, 0], [...s.low, 0], [...s.a, 0], [...s.b, 0], [w, h, pxu, s.night], [HZ, N, P.length, k]].forEach((v, i) => F.set(v, 16 + 4 * i));
    s.L.forEach((l, i) => F.set(l, 16 + 52 + 8 * i)); device.queue.writeBuffer(gbuf, 0, F);
    const g1 = s.L[1][0], g0 = s.L[2][0], pn = 1080 / (2 * TANV), px0 = 2 * g0 * pn, px1 = 2 * g1 * pn, nOf = (px) => Math.round(N * Math.min(1, Math.max(.02, (px / S / 1.1) ** 2)));
    const wide = g1 < 16; // the next flock out shows once its birds are near enough to clear the haze
    pushList(lists[0], [{ c: s.c2, g: s.L[0][0], id: 0, lev: 0, n: N, px: 1e9 }]);
    pushList(lists[1], [{ c: s.c1, g: g1, id: 0, lev: 1, n: nOf(px1), px: px1 }]);
    const exp0 = px0 > 420; if (exp0) pushList(lists[2], [{ c: s.c0, g: g0, id: 0, lev: 2, n: nOf(px0), px: px0 }]);
    // the two chain ravens themselves, as mesh instances: they sit at slot 0 of LOD lists
    const lod = (px) => px > 110 ? 0 : px > 15 ? 1 : px > 4 ? 2 : 3, C = [0, 0, 0, 0];
    const chain = (c, g, L, px) => { const l = lod(px * h / 1080), d = new Float32Array([...c, g, 0, 0, 0, 1, L[1], 1, 0, px > 420 ? -px : 0]); device.queue.writeBuffer(inst, (off[l] + C[l]) * 48, d); C[l]++; };
    chain(s.c0, g0, s.L[2], px0); if (px1 < 3300) chain(s.c1, g1, s.L[1], px1);
    const reset1 = new Uint32Array([...C, 1, 0, 0, 0]); device.queue.writeBuffer(cnt, 0, reset1);
    const groups = (n) => { const q = Math.ceil(n / 64); return [Math.min(q, 65535), Math.ceil(q / 65535)]; };
    const four = device.createBuffer({ size: 16, usage: U.COPY_SRC, mappedAtCreation: true }); new Uint32Array(four.getMappedRange()).set([exp0 ? 1 : 0, 0, 0, 0]); four.unmap();
    const enc = device.createCommandEncoder(); let c = enc.beginComputePass();
    if (wide) { c.setPipeline(pExp); c.setBindGroup(0, eA, [0]); c.dispatchWorkgroups(...groups(N)); }
    c.setPipeline(pArgs); c.setBindGroup(0, aB); c.dispatchWorkgroups(1); c.end();
    enc.copyBufferToBuffer(four, 0, cnt, 16, 4); c = enc.beginComputePass(); c.setPipeline(pExp);
    for (let i = 0; i < K; i++) { c.setBindGroup(0, eB, [i * 256]); c.dispatchWorkgroupsIndirect(args, i * 12); }
    c.setPipeline(pArgs); c.setBindGroup(0, aC); c.dispatchWorkgroups(1); c.setPipeline(pExp);
    for (let i = 0; i < K; i++) { c.setBindGroup(0, eC, [i * 256]); c.dispatchWorkgroupsIndirect(args, i * 12); }
    c.setPipeline(pArgs); c.setBindGroup(0, aC); c.dispatchWorkgroups(1); c.end();
    const r = enc.beginRenderPass({ colorAttachments: [{ view: ms.createView(), resolveTarget: rs.createView(), loadOp: "clear", storeOp: "discard", clearValue: [0, 0, 0, 1] }],
      depthStencilAttachment: { view: dp.createView(), depthLoadOp: "clear", depthClearValue: 0, depthStoreOp: "discard" } });
    r.setPipeline(pSky); r.setBindGroup(0, sB); r.draw(3); r.setPipeline(pDraw);
    for (let l = 0; l < 4; l++) { r.setBindGroup(0, dB[l]); r.drawIndirect(draw, l * 16); } r.end();
    c = enc.beginComputePass(); c.setPipeline(pAcc); c.setBindGroup(0, acB[first ? 1 : 0]); c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); c.end();
    device.queue.submit([enc.finish()]); four.destroy(); }
  const read = async (b, size) => { const s = device.createBuffer({ size, usage: U.COPY_DST | U.MAP_READ }), e = device.createCommandEncoder(); e.copyBufferToBuffer(b, 0, s, 0, size); device.queue.submit([e.finish()]);
    await s.mapAsync(GPUMapMode.READ); const a = new Uint8Array(s.getMappedRange().slice(0)); s.destroy(); return a; };
  return { w, h, async frame(z, { subs = 4, dz = 0 } = {}) {
      for (let i = 0; i < subs; i++) sub(z + dz * (i + .5) / subs, i, i === 0, [(i * .7549 + .25) % 1 - .5, (i * .5698 + .25) % 1 - .5].map((v) => v * .5));
      const e = device.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pPost); c.setBindGroup(0, poB); c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); c.end(); device.queue.submit([e.finish()]);
      return read(out, w * h * 4); }, counts: async () => new Uint32Array((await read(cnt, 32)).buffer) };
}
