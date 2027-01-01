// WGSL for the path tracer. It never mixes light: each pass traces one light group (candles, moon, three places
// where fireworks burst outside, the lamps inside the three parts of the case) into its own accumulator, and the
// page mixes the finished groups live, in the rhythm of the music. Light adds up, so the mix is exact.
export const GROUPS = 8;                                     // 0 candles, 1 moon, 2-4 fireworks, 5 Hauptwerk, 6 Oberwerk, 7 Pedal
export const TRACER = /* wgsl */ `
struct Node { mn: vec3f, first: u32, mx: vec3f, count: u32 }
struct Prim { a: vec3f, ra: f32, b: vec3f, rb: f32, c: vec3f, kind: u32, id: u32, layer: u32, p0: u32, p1: u32 }
struct Uni {
  pos: vec3f, tanX: f32, right: vec3f, tanY: f32, up: vec3f, lens: f32, fwd: vec3f, focus: f32,
  size: vec2u, row0: u32, seed: u32, grp: u32, n: u32, bounces: u32, pad: u32,
  moon: vec4f, fw: array<vec4f, 3>, lamps: array<vec4u, 4>,
}
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> prims: array<Prim>;
@group(0) @binding(3) var<storage, read> lamps: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> accum: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> gbuf: array<vec4u>;
@group(0) @binding(6) var art: texture_2d_array<f32>;
@group(0) @binding(7) var smp: sampler;

const PI = 3.14159265;
const EPS = 0.0006;
const NOHIT = 0xffffffffu;
const SHELL = 0x80000000u;
var<private> rng: u32;
fn rand() -> f32 {
  rng = rng * 747796405u + 2891336453u;
  let w = ((rng >> ((rng >> 28u) + 4u)) ^ rng) * 277803737u;
  return f32((w >> 22u) ^ w) * 2.3283064e-10;
}
fn hash3(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn noise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3f(1, 0, 0)), u.x), mix(hash3(i + vec3f(0, 1, 0)), hash3(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(hash3(i + vec3f(0, 0, 1)), hash3(i + vec3f(1, 0, 1)), u.x), mix(hash3(i + vec3f(0, 1, 1)), hash3(i + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
fn fbm(p: vec3f) -> f32 { return 0.53 * noise(p) + 0.27 * noise(p * 2.1 + 7.0) + 0.14 * noise(p * 4.3 + 3.0) + 0.06 * noise(p * 9.1); }

// ---- the building's shell ---------------------------------------------------------------------------------------
const XI = 6.2; const XO = 6.8; const ARCH = 2.25; const SPRING = 4.6; const VR = 6.2; const ROSE = vec3f(0.0, 10.6, 4.2);
fn bay(z: f32) -> f32 { return (floor((z - 5.5) / 5.5) + 0.5) * 5.5 + 5.5; }
fn inArch(z: f32, y: f32) -> bool {
  if (z < 5.5 || z > 44.0) { return false; }
  let d = z - bay(z); let h = max(y - SPRING, 0.0);
  return d * d + h * h < ARCH * ARCH;
}
struct ShellHit { t: f32, code: u32 }
fn shellHit(ro: vec3f, rd: vec3f) -> ShellHit {
  var h = ShellHit(1e9, 0u);
  if (rd.y < 0.0) { let t = -ro.y / rd.y; if (t > EPS) { h = ShellHit(t, 0u); } }
  if (rd.z < 0.0) { let t = -ro.z / rd.z; if (t > EPS && t < h.t) { h = ShellHit(t, 1u); } }
  if (rd.z > 0.0) { let t = (44.0 - ro.z) / rd.z; if (t > EPS && t < h.t) { h = ShellHit(t, 2u); } }
  for (var k = 0; k < 2; k++) {
    let s = select(-1.0, 1.0, k == 1); let dx = rd.x * s; let ox = ro.x * s;
    if (abs(dx) < 1e-6) { continue; }
    let ti = (XI - ox) / dx; let to = (XO - ox) / dx;
    if (dx > 0.0) {
      if (ti > EPS && ti < h.t) { let p = ro + rd * ti; if (p.y < 10.0 && !inArch(p.z, p.y)) { h = ShellHit(ti, 3u); } }
      let t2 = (11.0 - ox) / dx; if (t2 > EPS && t2 < h.t) { let y = ro.y + rd.y * t2; if (y < 7.0) { h = ShellHit(t2, 8u); } }
    } else if (to > EPS && to < h.t) { let p = ro + rd * to; if (p.y < 7.0 && !inArch(p.z, p.y)) { h = ShellHit(to, 3u); } }
    // the thickness of the wall inside an arch
    let t0 = max(min(ti, to), 0.0); let t1 = max(ti, to);
    if (t1 > EPS && t0 < h.t) {
      let q = ro + rd * (t0 + 1e-4);
      if (inArch(q.z, q.y)) {
        let zc = bay(q.z); var t = 1e9; let oz = ro.z - zc;
        if (abs(rd.z) > 1e-6) { let tj = (sign(rd.z) * ARCH - oz) / rd.z; if (ro.y + rd.y * tj <= SPRING) { t = tj; } }
        if (t > 1e8) { let oy = ro.y - SPRING; let A = rd.z * rd.z + rd.y * rd.y; let B = oz * rd.z + oy * rd.y; let C = oz * oz + oy * oy - ARCH * ARCH; let D = B * B - A * C; if (D > 0.0) { let tc = (-B + sqrt(D)) / A; if (ro.y + rd.y * tc >= SPRING) { t = tc; } } }
        if (t > EPS && t > t0 && t < t1 && t < h.t) { h = ShellHit(t, 4u); }
      }
    }
  }
  if (rd.y > 0.0) {
    let t = (7.0 - ro.y) / rd.y; if (t > EPS && t < h.t) { if (abs(ro.x + rd.x * t) > XO) { h = ShellHit(t, 7u); } }
  }
  let oy = ro.y - 10.0; let A = rd.x * rd.x + rd.y * rd.y;
  if (A > 1e-8) {
    let B = ro.x * rd.x + oy * rd.y; let c0 = ro.x * ro.x + oy * oy;
    for (var k = 0; k < 2; k++) {
      let r = select(VR, VR - 0.28, k == 1); let D = B * B - A * (c0 - r * r); if (D <= 0.0) { continue; }
      let t = (-B + sqrt(D)) / A; if (t <= EPS || t >= h.t) { continue; }
      let p = ro + rd * t; if (p.y < 10.0) { continue; }
      if (k == 1 && abs(p.z - round(p.z / 5.5) * 5.5) > 0.27) { continue; }
      h = ShellHit(t, 5u + u32(k));
    }
  }
  return h;
}

// ---- primitives -----------------------------------------------------------------------------------------------
fn cone(ro: vec3f, rd: vec3f, a: vec3f, ra: f32, y1: f32, rb: f32, tmax: f32) -> f32 {
  let H = y1 - a.y; let k = (rb - ra) / H; let o = ro.xz - a.xz; let oy = ro.y - a.y; let r0 = ra + k * oy;
  var A = dot(rd.xz, rd.xz) - k * k * rd.y * rd.y; if (abs(A) < 1e-9) { A = 1e-9; }
  let B = dot(o, rd.xz) - k * rd.y * r0; let C = dot(o, o) - r0 * r0; let D = B * B - A * C;
  var best = tmax;
  if (D >= 0.0) {
    let s = sqrt(D);
    let t0 = (-B - s) / A; let y0 = oy + t0 * rd.y; if (t0 > EPS && t0 < best && y0 >= 0.0 && y0 <= H && r0 + k * rd.y * t0 >= 0.0) { best = t0; }
    let t1 = (-B + s) / A; let y2 = oy + t1 * rd.y; if (t1 > EPS && t1 < best && y2 >= 0.0 && y2 <= H && r0 + k * rd.y * t1 >= 0.0) { best = t1; }
  }
  if (abs(rd.y) > 1e-7) {
    let tb = -oy / rd.y; if (tb > EPS && tb < best) { let q = o + rd.xz * tb; if (dot(q, q) < ra * ra) { best = tb; } }
    let tt = (H - oy) / rd.y; if (tt > EPS && tt < best) { let q = o + rd.xz * tt; if (dot(q, q) < rb * rb) { best = tt; } }
  }
  return best;
}
fn rod(ro: vec3f, rd: vec3f, a: vec3f, b: vec3f, r: f32, tmax: f32) -> f32 {
  let ba = b - a; let oc = ro - a; let baba = dot(ba, ba); let bard = dot(ba, rd); let baoc = dot(ba, oc);
  let k2 = baba - bard * bard; let k1 = baba * dot(oc, rd) - baoc * bard; let k0 = baba * dot(oc, oc) - baoc * baoc - r * r * baba;
  var h = k1 * k1 - k2 * k0; if (h < 0.0) { return tmax; } h = sqrt(h);
  let t = (-k1 - h) / k2; let y = baoc + t * bard;
  if (y > 0.0 && y < baba) { return select(tmax, t, t > EPS && t < tmax); }
  let tc = (select(baba, 0.0, y < 0.0) - baoc) / bard;
  if (abs(k1 + k2 * tc) < h && tc > EPS && tc < tmax) { return tc; }
  return tmax;
}
fn artAt(layer: u32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(art, smp, uv, i32(layer), lod); }
fn hitPrim(i: u32, ro: vec3f, rd: vec3f, tmax: f32) -> f32 {
  let kind = prims[i].kind & 255u;
  if (kind == 1u || kind == 5u) { return cone(ro, rd, prims[i].a, prims[i].ra, prims[i].b.y, prims[i].rb, tmax); }
  if (kind == 0u) {
    let c = prims[i].ra; let s = prims[i].rb; let o0 = ro - prims[i].a;
    let o = vec3f(c * o0.x - s * o0.z, o0.y, s * o0.x + c * o0.z); let d = vec3f(c * rd.x - s * rd.z, rd.y, s * rd.x + c * rd.z);
    let inv = 1.0 / (d + vec3f(1e-9)); let t0 = (-prims[i].b - o) * inv; let t1 = (prims[i].b - o) * inv; let lo = min(t0, t1); let hi = max(t0, t1);
    let n = max(lo.x, max(lo.y, lo.z)); let f = min(hi.x, min(hi.y, hi.z));
    if (n > f || f < EPS) { return tmax; }
    let t = select(f, n, n > EPS); return min(t, tmax);
  }
  if (kind == 3u) {
    let n = cross(prims[i].b, prims[i].c); let dn = dot(rd, n); if (abs(dn) < 1e-9) { return tmax; }
    let t = dot(prims[i].a - ro, n) / dn; if (t < EPS || t >= tmax) { return tmax; }
    let q = ro + rd * t - prims[i].a; let u = dot(q, prims[i].b) / dot(prims[i].b, prims[i].b); let v = dot(q, prims[i].c) / dot(prims[i].c, prims[i].c);
    if (abs(u) > 1.0 || abs(v) > 1.0) { return tmax; }
    if (((prims[i].kind >> 8u) & 255u) == 17u) { return t; }
    if (artAt(prims[i].layer, vec2f(u, -v) * 0.5 + 0.5, 0.0).a < 0.5) { return tmax; }
    return t;
  }
  if (kind == 4u) { return rod(ro, rd, prims[i].a, prims[i].b, prims[i].ra, tmax); }
  let oc = ro - prims[i].a; let b = dot(oc, rd); let h = b * b - dot(oc, oc) + prims[i].ra * prims[i].ra; if (h < 0.0) { return tmax; }
  let t = -b - sqrt(h); return select(tmax, t, t > EPS && t < tmax);
}
fn boxT(mn: vec3f, mx: vec3f, ro: vec3f, inv: vec3f, tmax: f32) -> f32 {
  let a = (mn - ro) * inv; let b = (mx - ro) * inv; let lo = min(a, b); let hi = max(a, b);
  let n = max(max(lo.x, lo.y), max(lo.z, 0.0)); let f = min(min(hi.x, hi.y), min(hi.z, tmax));
  return select(1e30, n, n <= f);
}
struct Hit { t: f32, prim: u32 }
fn walk(ro: vec3f, rd: vec3f, tmax: f32, shadow: bool) -> Hit {
  let inv = 1.0 / (rd + select(vec3f(-1e-9), vec3f(1e-9), rd >= vec3f(0.0)));
  var h = Hit(tmax, NOHIT); var stack: array<u32, 28>; var sp = 0; var cur = 0u;
  if (boxT(nodes[0].mn, nodes[0].mx, ro, inv, tmax) > 1e29) { return h; }
  loop {
    let first = nodes[cur].first; let count = nodes[cur].count;
    if (count > 0u) {
      for (var i = first; i < first + count; i++) { let t = hitPrim(i, ro, rd, h.t); if (t < h.t) { h = Hit(t, i); if (shadow) { return h; } } }
    } else {
      let tl = boxT(nodes[first].mn, nodes[first].mx, ro, inv, h.t); let tr = boxT(nodes[first + 1u].mn, nodes[first + 1u].mx, ro, inv, h.t);
      let near = select(first + 1u, first, tl <= tr); let far = select(first, first + 1u, tl <= tr);
      if (min(tl, tr) < 1e29) { if (max(tl, tr) < 1e29 && sp < 28) { stack[sp] = far; sp++; } cur = near; continue; }
    }
    if (sp == 0) { break; } sp--; cur = stack[sp];
  }
  return h;
}
fn closest(ro: vec3f, rd: vec3f) -> Hit {
  let s = shellHit(ro, rd); var h = walk(ro, rd, s.t, false);
  if (h.prim == NOHIT) { h.prim = SHELL | s.code; } return h;
}
fn blocked(ro: vec3f, rd: vec3f, tmax: f32) -> bool {
  if (shellHit(ro, rd).t < tmax) { return true; }
  return walk(ro, rd, tmax, true).prim != NOHIT;
}

// ---- windows --------------------------------------------------------------------------------------------------
fn glass(q: vec2f) -> vec3f {                                  // light let through the east wall at (x, y)
  let d = (q - ROSE.xy) / ROSE.z;
  if (dot(d, d) < 0.985) { let c = artAt(0u, vec2f(d.x, -d.y) * 0.5 + 0.5, 1.0); return c.rgb * c.a; }
  for (var k = -1; k <= 1; k++) {
    let u = vec2f((q.x - f32(k) * 2.6) / 1.5 + 0.5, 1.0 - (q.y - 1.7) / 4.1);
    if (all(u > vec2f(0.0)) && all(u < vec2f(1.0))) { let c = artAt(1u, u, 1.0); return c.rgb * c.a; }
  }
  return vec3f(0.0);
}
fn sideWindow(q: vec2f, w: f32, y0: f32, h: f32, layer: u32) -> vec4f {
  let u = vec2f(q.x / w + 0.5, 1.0 - (q.y - y0) / h);
  if (any(u < vec2f(0.0)) || any(u > vec2f(1.0))) { return vec4f(0.0); }
  return artAt(layer, u, 1.0);
}

// ---- surfaces -------------------------------------------------------------------------------------------------
struct Surf { n: vec3f, rough: f32, alb: vec3f, metal: f32, emis: vec3f, mask: f32, tag: u32, id: u32, mat: u32 }
fn stoneWall(u: vec2f, p: vec3f) -> vec3f {
  let row = floor(u.y / 0.46); let x = u.x / 0.95 + 0.5 * (row % 2.0) + 0.13 * hash3(vec3f(row, 3.0, 1.0)); let c = vec2f(fract(x), fract(u.y / 0.46));
  let id = hash3(vec3f(floor(x), row, 9.0)); let j = min(min(c.x, 1.0 - c.x) * 0.95, min(c.y, 1.0 - c.y) * 0.46);
  let k = mix(0.62, 1.0, smoothstep(0.004, 0.016, j)) * (0.86 + 0.2 * id) * (0.72 + 0.5 * fbm(p * 3.1));
  return mix(vec3f(0.58, 0.53, 0.45), vec3f(0.50, 0.48, 0.45), id) * k;
}
fn wood(p: vec3f, axis: u32, dark: vec3f, light: vec3f) -> vec3f {
  var q = p; if (axis == 1u) { q = p.yxz; } if (axis == 2u) { q = p.zyx; }
  let g = noise(vec3f(q.x * 1.3, q.y * 34.0, q.z * 34.0) + 2.0 * noise(q * vec3f(0.8, 6.0, 6.0)));
  let f = noise(vec3f(q.x * 9.0, q.y * 240.0, q.z * 240.0));
  return mix(dark, light, clamp(g * 0.8 + 0.3 * f - 0.08, 0.0, 1.0));
}
fn ink(c: vec3f) -> f32 { return max(dot(c, vec3f(0.3, 0.6, 0.1)) * 1.4, 0.05); }   // writing is kept apart from the light on it, so smoothing the light leaves it sharp
fn surface(h: Hit, p: vec3f, rd: vec3f) -> Surf {
  var s = Surf(vec3f(0, 1, 0), 0.8, vec3f(0.5), 0.0, vec3f(0.0), 0.0, 0u, 0u, 0u);
  let isMoon = U.grp == 1u; let isFw = U.grp >= 2u && U.grp <= 4u;
  if ((h.prim & SHELL) != 0u) {
    let code = h.prim & 15u; var win = vec4f(0.0); var sky = 1.0;
    if (code == 0u) {
      let q = vec2f(p.x + p.z, p.x - p.z) * 0.80; let c = floor(q); let f = fract(q); let id = hash3(vec3f(c, 5.0));
      let dark = (i32(c.x) + i32(c.y)) % 2 == 0; let j = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
      let v = fbm(vec3f(p.x, id * 20.0, p.z) * 2.6); let vein = smoothstep(0.06, 0.0, abs(v - 0.5));
      s.alb = select(vec3f(0.52, 0.47, 0.39), vec3f(0.055, 0.058, 0.062), dark) * (0.72 + 0.4 * id + 0.25 * v) + vein * select(vec3f(-0.06), vec3f(0.05), dark);
      s.alb *= smoothstep(0.0, 0.012, j) * 0.7 + 0.3; s.rough = 0.13 + 0.2 * fbm(p * 1.7) + 0.12 * (1.0 - smoothstep(0.0, 0.02, j)); s.n = vec3f(0, 1, 0);
    } else if (code == 1u || code == 2u) {
      s.n = vec3f(0, 0, select(1.0, -1.0, code == 2u)); s.alb = stoneWall(p.xy, p); s.rough = 0.85;
      if (code == 2u) {
        let g = glass(p.xy); let d = length(p.xy - ROSE.xy) / ROSE.z;
        if (dot(g, g) > 0.0004) {
          s.alb = g * 0.06; s.rough = 0.2; s.mat = 30u; if (isMoon) { s.emis = g * vec3f(0.10, 0.14, 0.24); }
          if (isFw) { let k = U.fw[U.grp - 2u]; let al = max(dot(rd, normalize(k.xyz - p)), 0.0); s.emis = g * (0.35 + 1.6 * pow(al, 24.0) + 5.0 * pow(al, 400.0)); }
        } else if (d < 1.0) { s.alb = vec3f(0.10, 0.095, 0.085); }
        else if (d < 1.1) { s.alb *= 1.15; s.n = normalize(vec3f((p.xy - ROSE.xy) / ROSE.z * select(-0.8, 0.8, d > 1.05), -1.0)); }
      }
    } else if (code == 3u) {
      s.n = vec3f(-sign(rd.x), 0, 0); s.alb = stoneWall(p.zy, p); s.rough = 0.85;
      if (abs(p.x) < 6.5) { win = sideWindow(vec2f(p.z - bay(p.z), p.y), 1.3, 7.35, 2.3, 2u); }
      let a = length(vec2f(p.z - bay(p.z), max(p.y - SPRING, 0.0))); if (a < ARCH + 0.34 && p.z > 5.5) { s.alb = vec3f(0.5, 0.46, 0.4) * (0.8 + 0.4 * fbm(p * 5.0)); let e = (a - ARCH) / 0.34; s.n = normalize(s.n + vec3f(0.0, 0.0, 0.0) + 0.6 * cos(e * 12.0) * vec3f(0.0, max(p.y - SPRING, 0.0), p.z - bay(p.z)) / max(a, 0.1)); }
    } else if (code == 4u) {
      let zc = bay(p.z); s.n = -normalize(vec3f(0.0, max(p.y - SPRING, 0.0), p.z - zc)); s.alb = vec3f(0.5, 0.46, 0.4) * (0.75 + 0.5 * fbm(p * 4.0)); s.rough = 0.85;
    } else if (code == 5u) { s.n = normalize(vec3f(-p.x, 10.0 - p.y, 0.0)); s.alb = vec3f(0.66, 0.62, 0.54) * (0.72 + 0.5 * fbm(p * 1.3)); s.rough = 0.9; }
    else if (code == 6u) { let d = p.z - round(p.z / 5.5) * 5.5; s.n = normalize(vec3f(normalize(vec2f(-p.x, 10.0 - p.y)), 3.0 * d * abs(d) / 0.073 * 0.3)); s.alb = vec3f(0.5, 0.45, 0.38) * (0.75 + 0.5 * fbm(p * 4.0)); s.rough = 0.85; }
    else if (code == 7u) { s.n = vec3f(0, -1, 0); s.alb = vec3f(0.6, 0.56, 0.5) * (0.75 + 0.4 * fbm(p * 1.5)); s.rough = 0.9; }
    else { s.n = vec3f(-sign(p.x), 0, 0); s.alb = stoneWall(p.zy, p); s.rough = 0.85; win = sideWindow(vec2f(p.z - bay(p.z), p.y), 1.5, 1.9, 4.2, 2u); sky = 1.3; }
    if (win.a > 0.5) { s.alb = win.rgb * 0.05; s.rough = 0.25; s.mat = 30u; if (isMoon) { s.emis = win.rgb * vec3f(0.045, 0.07, 0.13) * sky; } if (isFw) { s.emis = win.rgb * 0.10 * sky; } }
    return s;
  }
  let i = h.prim; let kind = prims[i].kind & 255u; s.mat = (prims[i].kind >> 8u) & 255u; s.tag = (prims[i].kind >> 16u) & 255u; s.id = prims[i].id;
  var axis = 1u;
  if (kind == 0u) {
    let c = prims[i].ra; let sn = prims[i].rb; let o0 = p - prims[i].a; let o = vec3f(c * o0.x - sn * o0.z, o0.y, sn * o0.x + c * o0.z) / prims[i].b; let a = abs(o);
    var n = vec3f(0, 0, sign(o.z)); if (a.x > a.y && a.x > a.z) { n = vec3f(sign(o.x), 0, 0); } else if (a.y > a.z) { n = vec3f(0, sign(o.y), 0); }
    s.n = vec3f(c * n.x + sn * n.z, n.y, -sn * n.x + c * n.z);
    let b = prims[i].b; if (b.x > b.y && b.x > b.z) { axis = 0u; } else if (b.z > b.y) { axis = 2u; }
  } else if (kind == 1u || kind == 5u) {
    let q = p.xz - prims[i].a.xz; let H = prims[i].b.y - prims[i].a.y; let k = (prims[i].rb - prims[i].ra) / H;
    if (p.y > prims[i].b.y - 1e-3 && dot(q, q) < prims[i].rb * prims[i].rb * 0.998) { s.n = vec3f(0, 1, 0); if (kind == 5u && prims[i].c.y > 0.0) { s.mat = 13u; } }
    else if (p.y < prims[i].a.y + 1e-3 && dot(q, q) < prims[i].ra * prims[i].ra * 0.998) { s.n = vec3f(0, -1, 0); }
    else { s.n = normalize(vec3f(q.x, -k * length(q), q.y)); }
  } else if (kind == 2u) { s.n = normalize(p - prims[i].a); }
  else if (kind == 4u) {
    let ba = prims[i].b - prims[i].a; let y = dot(p - prims[i].a, ba) / dot(ba, ba); let q = p - prims[i].a - ba * y;
    if (y > 0.999 && dot(q, q) < prims[i].ra * prims[i].ra * 0.998) { s.n = normalize(ba); } else if (y < 0.001) { s.n = -normalize(ba); } else { s.n = normalize(q); }
  }
  switch (s.mat) {
    case 0u: { s.alb = vec3f(0.54, 0.49, 0.42) * (0.72 + 0.5 * fbm(p * 3.4)) * mix(0.7, 1.0, smoothstep(0.003, 0.012, abs(fract(p.y / 0.7) - 0.5) * 0.7)); s.rough = 0.8; }
    case 3u: { s.alb = wood(p, axis, vec3f(0.050, 0.021, 0.010), vec3f(0.165, 0.078, 0.036)); s.rough = 0.34; }
    case 4u: {                                                 // polished tin with a slight hammered wobble
      s.metal = 1.0; s.alb = vec3f(0.83, 0.81, 0.77) * (0.9 + 0.12 * noise(p * vec3f(40.0, 3.0, 40.0))); s.rough = 0.15 + 0.1 * noise(p * 7.0);
      s.n = normalize(s.n + 0.035 * (vec3f(noise(p * vec3f(9.0, 5.0, 9.0)), 0.5, noise(p * vec3f(9.0, 5.0, 9.0) + 40.0)) - 0.5));
    }
    case 5u: { s.metal = 1.0; s.alb = vec3f(0.50, 0.51, 0.53) * (0.8 + 0.3 * fbm(p * 11.0)); s.rough = 0.34; }
    case 6u: { s.alb = wood(p, axis, vec3f(0.20, 0.105, 0.045), vec3f(0.42, 0.25, 0.12)); s.rough = 0.5; }
    case 7u: { s.metal = 1.0; s.alb = vec3f(1.0, 0.70, 0.29) * (0.82 + 0.2 * noise(p * 60.0)); s.rough = 0.27; }
    case 8u: { s.metal = 1.0; s.alb = vec3f(0.88, 0.66, 0.31); s.rough = 0.2; }
    case 9u: { s.alb = vec3f(0.66, 0.62, 0.54); s.rough = 0.13; if (prims[i].layer == 9u && s.n.z > 0.9) { let q = (p.xy - prims[i].a.xy) / prims[i].ra * 0.5; let c = vec2f(f32(s.id % 5u), f32(s.id / 5u)); let t = artAt(9u, (c + vec2f(q.x, -q.y) + 0.5) / 5.0, 0.0); s.alb = mix(s.alb, t.rgb, t.a); s.mat = 29u; s.mask = ink(s.alb); } }
    case 10u: { s.alb = vec3f(0.022, 0.018, 0.016); s.rough = 0.24; }
    case 11u: { s.alb = vec3f(0.74, 0.66, 0.50) * (0.9 + 0.15 * noise(p * vec3f(200.0, 200.0, 20.0))); s.rough = 0.3; }
    case 12u: { s.alb = vec3f(0.86, 0.78, 0.60); s.rough = 0.4; if (U.grp == 0u) { s.emis = vec3f(1.0, 0.50, 0.17) * 1.5 * exp(-(prims[i].b.y - p.y) * 22.0); } }
    case 13u: { s.alb = vec3f(0.01); s.rough = 0.9; }
    case 14u: {
      let T = normalize(prims[i].b); let B = normalize(prims[i].c); var N = cross(T, B); if (dot(N, rd) > 0.0) { N = -N; }
      let q = p - prims[i].a; let uv = vec2f(dot(q, prims[i].b) / dot(prims[i].b, prims[i].b), -dot(q, prims[i].c) / dot(prims[i].c, prims[i].c)) * 0.5 + 0.5;
      let t = textureLoad(art, clamp(vec2i(uv * 1024.0), vec2i(0), vec2i(1023)), i32(prims[i].layer), 0); let m = t.xy * 2.0 - 1.0; s.n = normalize(T * m.x + B * m.y + N * sqrt(max(1.0 - dot(m, m), 0.06)));
      s.metal = 1.0; s.rough = 0.30; s.alb = vec3f(1.0, 0.69, 0.28) * mix(0.35, 1.0, smoothstep(0.0, 0.5, t.z)) * (0.85 + 0.2 * noise(p * 45.0));
    }
    case 15u: { s.alb = vec3f(0.03); s.rough = 0.5; }
    case 16u: { s.alb = wood(p, axis, vec3f(0.085, 0.040, 0.019), vec3f(0.23, 0.125, 0.06)); s.rough = 0.3; }
    case 17u: {
      let q = p - prims[i].a; let uv = vec2f(dot(q, prims[i].b) / dot(prims[i].b, prims[i].b), -dot(q, prims[i].c) / dot(prims[i].c, prims[i].c)) * 0.5 + 0.5;
      s.n = normalize(cross(prims[i].b, prims[i].c)); if (dot(s.n, rd) > 0.0) { s.n = -s.n; } s.alb = artAt(10u, uv, 0.0).rgb * 0.5; s.rough = 0.7; s.mat = 29u; s.mask = ink(s.alb);
    }
    default: {}
  }
  if (kind == 5u && s.mat != 13u) {                            // the pipe's mouth: a dark slot between two lips
    let f = prims[i].c.xz; let q = p.xz - prims[i].a.xz; let phi = abs(atan2(q.x * f.y - q.y * f.x, dot(q, f))); let gilt = prims[i].layer == 1u;
    let F = vec3f(f.x, 0.0, f.y); let fr = exp(-phi * phi * 1.3);
    if (prims[i].c.y > 0.0) {
      let r = prims[i].ra; let y = p.y - prims[i].a.y; let cut = 0.44 * r; let u = (y - cut) / (3.4 * r);
      if (y < cut && phi < 0.72) { s.mat = 13u; s.alb = vec3f(0.006); s.metal = 0.0; s.rough = 0.9; s.mask = 1.0; }
      else {
        s.mask = 0.20 * fr * exp(-y / (5.0 * r));
        if (u >= 0.0 && u < 1.0) { let w = 0.80 * pow(1.0 - u, 0.62); if (phi < w) { s.mask = 0.42 * exp(-2.2 * u); let e = smoothstep(0.0, 0.1, w - phi); if (gilt) { s.alb = vec3f(1.0, 0.70, 0.29); s.rough = 0.24; s.metal = 1.0; } s.n = normalize(mix(s.n + vec3f(0.0, 0.5, 0.0), F - vec3f(0.0, 0.07, 0.0), e)); } }
      }
    } else {
      let r = prims[i].rb; let y = prims[i].b.y - p.y; let u = y / (2.5 * r); s.mask = 0.12 * fr * exp(-y / (2.0 * r));
      if (u < 1.0) { let w = 0.80 * pow(1.0 - u, 0.55); if (phi < w) { s.mask = 0.3 * exp(-3.0 * u); let e = smoothstep(0.0, 0.1, w - phi); if (gilt) { s.alb = vec3f(1.0, 0.70, 0.29); s.rough = 0.24; } s.n = normalize(mix(s.n - vec3f(0.0, 0.5, 0.0), F - vec3f(0.0, 0.28, 0.0), e)); } }
    }
  }
  if (dot(s.n, rd) > 0.0 && kind != 5u) { s.n = -s.n; }
  return s;
}

// ---- light ----------------------------------------------------------------------------------------------------
fn fresnel(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(clamp(1.0 - c, 0.0, 1.0), 5.0); }
fn brdf(s: Surf, v: vec3f, l: vec3f) -> vec3f {                // times cosine
  let nl = dot(s.n, l); let nv = max(dot(s.n, v), 0.02); if (nl <= 0.0) { return vec3f(0.0); }
  let h = normalize(v + l); let nh = max(dot(s.n, h), 0.0); let a = max(s.rough * s.rough, 0.012); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d); let k = a * 0.5; let G = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  let f0 = mix(vec3f(0.04), s.alb, s.metal); let F = fresnel(f0, max(dot(h, v), 0.0));
  return ((1.0 - F) * (1.0 - s.metal) * s.alb / PI + F * min(D * G * 0.25, 60.0)) * nl;
}
fn jitter(d: vec3f, r: f32) -> vec3f { return normalize(d + r * (vec3f(rand(), rand(), rand()) - 0.5)); }
fn beam(p: vec3f, l: vec3f) -> vec3f {                         // what reaches p from direction l through the east windows
  if (l.z <= 0.01) { return vec3f(0.0); }
  let t = (43.99 - p.z) / l.z; let q = p + l * t; let c = glass(q.xy); if (dot(c, c) < 1e-4) { return vec3f(0.0); }
  if (blocked(p, l, t - 0.01)) { return vec3f(0.0); } return c;
}
fn outside(p: vec3f) -> vec4f {                                // direction and strength of this group's light from outside
  if (U.grp == 1u) { return vec4f(jitter(U.moon.xyz, 0.010), U.moon.w); }
  let f = U.fw[U.grp - 2u]; return vec4f(jitter(normalize(f.xyz - p), 0.007), f.w);
}
fn direct(p: vec3f, s: Surf, v: vec3f) -> vec3f {
  if (U.grp >= 1u && U.grp <= 4u) {
    let o = outside(p); let f = brdf(s, v, o.xyz); if (max(f.x, max(f.y, f.z)) <= 0.0) { return vec3f(0.0); }
    let tint = select(vec3f(1.0), vec3f(0.72, 0.84, 1.12), U.grp == 1u); return f * beam(p + s.n * EPS * 2.0, o.xyz) * o.w * tint;
  }
  let L = U.lamps[select(U.grp - 4u, 0u, U.grp == 0u)]; var W = 0.0; var pick = 0u; var pw = 0.0;   // choose one lamp in proportion to what it could give
  for (var i = L.x; i < L.x + L.y; i++) { let d = lamps[i].xyz - p; let d2 = dot(d, d) + 0.004; let w = lamps[i].w / d2 * (max(dot(s.n, d) / sqrt(d2), 0.0) + 0.03); W += w; if (rand() * W < w) { pick = i; pw = w; } }
  if (W <= 0.0) { return vec3f(0.0); }
  let size = select(0.05, 0.022, U.grp == 0u); let to = lamps[pick].xyz + size * (vec3f(rand(), rand(), rand()) - 0.5) - p; let d2 = dot(to, to); let d = sqrt(d2); let l = to / d;
  let f = brdf(s, v, l); if (max(f.x, max(f.y, f.z)) <= 0.0) { return vec3f(0.0); }
  if (blocked(p + s.n * EPS * 2.0, l, d - 0.03)) { return vec3f(0.0); }
  let col = select(vec3f(1.0, 0.64, 0.30), vec3f(1.0, 0.57, 0.24), U.grp == 0u);
  return f * col * lamps[pick].w / max(d2, 0.0025) * W / pw;
}
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
fn clampLum(c: vec3f, m: f32) -> vec3f { let l = max(c.x, max(c.y, c.z)); return select(c, c * (m / l), l > m); }

fn radiance(ro0: vec3f, rd0: vec3f) -> vec3f {
  var ro = ro0; var rd = rd0; var T = vec3f(1.0); var L = vec3f(0.0);
  for (var b = 0u; b < U.bounces; b++) {
    let h = closest(ro, rd); let p = ro + rd * h.t;
    if (b == 0u && U.grp >= 1u && U.grp <= 4u) {               // one scattering event in the dusty air: the shafts of light
      let seg = min(h.t, 40.0); let x = ro + rd * seg * rand(); let o = outside(x); let c = dot(rd, o.xyz);
      L += beam(x, o.xyz) * o.w * seg * 0.0011 * (0.6 + 1.5 * pow(max(c, 0.0), 4.0));
    }
    let s = surface(h, p, rd); let v = -rd;
    L += clampLum(T * s.emis, select(3.0, 20.0, b == 0u)) * select(1.0, 0.2, b == 0u && U.grp >= 2u && U.grp <= 4u);   // a camera would stop down for the window itself
    L += clampLum(T * direct(p, s, v), select(1.5, 12.0, b == 0u));
    if (b + 1u == U.bounces) { break; }
    let f0 = mix(vec3f(0.04), s.alb, s.metal); let nv = max(dot(s.n, v), 0.02); let F = fresnel(f0, nv);
    let ps = select(clamp((F.x + F.y + F.z) / 3.0 * (1.4 - s.rough), 0.08, 0.6), 1.0, s.metal > 0.5);
    let M = basis(s.n); var nd: vec3f;
    if (rand() < ps) {
      let a = max(s.rough * s.rough, 0.002); let u = rand(); let ph = 2.0 * PI * rand(); let ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)); let st = sqrt(max(1.0 - ct * ct, 0.0));
      let m = M * vec3f(st * cos(ph), st * sin(ph), ct); nd = reflect(rd, m); let nl = dot(s.n, nd); if (nl <= 0.0) { break; }
      let k = a * 0.5; let vh = max(dot(v, m), 0.0); let G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
      T *= fresnel(f0, vh) * min(G * vh / max(nv * ct, 1e-3), 3.0) / ps;
    } else {
      let u = sqrt(rand()); let ph = 2.0 * PI * rand(); nd = M * vec3f(u * cos(ph), u * sin(ph), sqrt(max(1.0 - u * u, 0.0))); T *= s.alb * (1.0 - s.metal) * (1.0 - F) / (1.0 - ps);
    }
    let q = clamp(max(T.x, max(T.y, T.z)) * 1.3, 0.05, 1.0); if (b > 0u) { if (rand() > q) { break; } T /= q; }
    ro = p + s.n * EPS * 2.0; rd = nd;
  }
  return L;
}
fn camRay(px: vec2f) -> vec3f { let q = (px / vec2f(U.size) * 2.0 - 1.0) * vec2f(U.tanX, -U.tanY); return U.fwd + U.right * q.x + U.up * q.y; }

@compute @workgroup_size(8, 8) fn trace(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2u(id.x, id.y + U.row0); if (any(px >= U.size)) { return; }
  rng = (px.x * 1973u + px.y * 9277u + U.seed * 26699u) | 1u; rand(); rng ^= px.y * 7919u; rand();
  var d = camRay(vec2f(px) + vec2f(rand(), rand()) * 1.15 - 0.075); var o = U.pos;
  if (U.lens > 0.0) { let f = o + d * U.focus; let a = 2.0 * PI * rand(); let r = U.lens * sqrt(rand()); o += (U.right * cos(a) + U.up * sin(a)) * r; d = f - o; }
  var c = radiance(o, normalize(d)); if (!(c.x + c.y + c.z < 1e6)) { c = vec3f(0.0); }
  let i = U.grp * U.size.x * U.size.y + px.y * U.size.x + px.x; let old = vec3f(unpack2x16float(accum[i].x), unpack2x16float(accum[i].y).x);
  let m = select(old + (c - old) / f32(U.n + 1u), c, U.n == 0u); accum[i] = vec2u(pack2x16float(m.xy), pack2x16float(vec2f(m.z, 0.0)));
}
fn packTag(s: Surf) -> u32 { return s.id | (s.tag << 11u) | (u32(clamp(s.mask, 0.0, 1.0) * 255.0) << 13u) | (s.mat << 21u); }
@compute @workgroup_size(8, 8) fn prepass(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2u(id.x, id.y + U.row0); if (any(px >= U.size)) { return; }
  let rd = normalize(camRay(vec2f(px) + 0.5)); let h = closest(U.pos, rd); let p = U.pos + rd * h.t; var s = surface(h, p, rd);
  if (s.mat == 29u) {
    var m = s.mask; var n = 1.0;
    for (var k = 0u; k < 12u; k++) { let e = normalize(camRay(vec2f(px) + fract(vec2f(0.7549, 0.5698) * f32(k + 1u)) * 1.15 - 0.075)); let h3 = closest(U.pos, e); let t = surface(h3, U.pos + e * h3.t, e); if (t.mat == 29u) { m += t.mask; n += 1.0; } }
    s.mask = m / n;
  }
  var refl = 0u;
  if ((s.metal > 0.5 && s.rough < 0.3) || (s.mat == 0u && h.prim == SHELL)) {   // what a polished surface mirrors, for glowing pipes
    let r = reflect(rd, s.n); let h2 = closest(p + s.n * EPS * 2.0, r);
    if ((h2.prim & SHELL) == 0u) { var q = surface(h2, p + r * h2.t, r); if (q.tag == 1u) { q.mask *= select(0.10, 0.5, s.metal > 0.5); refl = packTag(q); } }
  }
  gbuf[px.y * U.size.x + px.x] = vec4u(bitcast<u32>(h.t), pack2x16snorm(s.n.xy), packTag(s) | (select(0u, 1u, s.n.z < 0.0) << 27u), refl);
}
`;
