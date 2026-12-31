// WGSL for everything that is not the bird: numbers, noise, sky, eroded mountains, mist, water, rock, final image.

export const GX = 1536, GZ = 2064;          // height map cells, 8 m each
export const TX = 768, TZ = 1032;           // shadow and occlusion map (half that)
export const RN = 512;                      // rock grid

export const math = /* wgsl */`
const PI = 3.14159265;
struct Globals {
  S: vec3f, time: f32,          // direction to the sun; seconds since the page opened (moves mist and water)
  eye: vec3f, frame: f32,
  f: vec3f, th: f32,            // camera axes; tangent of half the vertical field of view
  rt: vec3f, aspect: f32,
  up: vec3f, nmax: f32,         // nmax: how many samples the landscape average remembers
  res: vec2f, tiles: vec2f,
  cursor: f32, tileCount: f32, tileStep: f32, reset: f32,
  flight: f32, idle: f32, sub: f32, shutter: f32,   // flight time, perched time, poses per frame, blur length
  fade: f32, look: f32, turn: f32, icy: f32,           // icy: 1 while the replay shows ice; turn: seconds the raven takes to face the sun
};
struct Light { sun: vec4f, amb: vec4f };
struct Step { i: u32, n: u32, a: f32, b: f32 };
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
fn rad(d: f32) -> f32 { return d * PI / 180.; }
fn hs(p: vec3i) -> f32 {
  let q = bitcast<vec3u>(p);
  var h = q.x * 374761393u + q.y * 668265263u + q.z * 3421609822u;
  h = (h ^ (h >> 13u)) * 1274126177u; h ^= h >> 16u;
  return f32(h & 0xffffffu) / 16777215.;
}
var<private> rs: u32;
fn seed(a: u32, b: u32) {
  var h = a * 2654435761u + b * 2246822519u + 99u;
  h = (h ^ (h >> 15u)) * 2246822519u; h = (h ^ (h >> 13u)) * 3266489917u; h ^= h >> 16u;
  rs = max(h, 1u);
}
fn rnd() -> f32 { rs ^= rs << 13u; rs ^= rs >> 17u; rs ^= rs << 5u; return f32(rs >> 8u) / 16777216.; }
`;

export const noise = /* wgsl */`
fn quint(x: vec2f) -> vec2f { return x * x * x * (x * (x * 6. - 15.) + 10.); }
fn layer(i: vec2i, u: vec2f, k: i32) -> f32 {
  return mix(mix(hs(vec3i(i, k)), hs(vec3i(i + vec2i(1, 0), k)), u.x), mix(hs(vec3i(i + vec2i(0, 1), k)), hs(vec3i(i + 1, k)), u.x), u.y);
}
fn ns2(p: vec2f) -> f32 { let f = floor(p); return layer(vec2i(f), quint(p - f), 0); }
fn ns3(p: vec3f) -> f32 {
  let f = floor(p); let r = p - f; let u = quint(r.xy); let i = vec2i(f.xy); let k = i32(f.z);
  return mix(layer(i, u, k), layer(i, u, k + 1), r.z * r.z * (3. - 2. * r.z));
}
fn turn(p: vec2f, k: f32, o: vec2f) -> vec2f { return vec2f(.8 * p.x - .6 * p.y, .6 * p.x + .8 * p.y) * k + o; }
fn fbm2(q: vec2f, n: i32) -> f32 { var p = q; var a = .5; var s = 0.; for (var i = 0; i < n; i++) { s += a * ns2(p); p = turn(p, 2.03, vec2f(3.7, 7.1)); a *= .5; } return s; }
fn fbm3(q: vec2f, z0: f32, n: i32) -> f32 { var p = q; var z = z0; var a = .5; var s = 0.; for (var i = 0; i < n; i++) { s += a * ns3(vec3f(p, z)); p = turn(p, 2.03, vec2f(3.7, 7.1)); z *= 2.01; a *= .5; } return s; }
fn ridge(q: vec2f, n: i32) -> f32 {
  var p = q; var a = .5; var s = 0.; var w = 1.;
  for (var i = 0; i < n; i++) { var r = 1. - abs(2. * ns2(p) - 1.); r *= r; s += a * r * w; w = clamp(r * 1.6, 0., 1.); p = turn(p, 2.07, vec2f(9., 5.)); a *= .5; }
  return s;
}
`;

// ---- atmosphere: single scattering through a round Earth's air and haze
export const scatter = /* wgsl */`
const bR = vec3f(5.8e-6, 13.5e-6, 33.1e-6); const bM = 9e-6; const RE = 6371e3; const RA = 6471e3;
fn hg(c: f32, g: f32) -> f32 { return (1. - g * g) / (4. * PI * pow(1. + g * g - 2. * g * c, 1.5)); }
fn leaveAir(o: vec3f, d: vec3f) -> f32 {      // distance to the top of the air, arranged so 32-bit floats survive it
  let b = dot(o, d); let r = length(o); let c = (r - RA) * (r + RA); return -b + sqrt(max(0., b * b - c));
}
fn opticalToSun(p: vec3f) -> vec3f {
  let o = p + vec3f(0., RE, 0.); let t = leaveAir(o, G.S); var dr = 0.; var dm = 0.;
  for (var i = 0; i < 16; i++) { let u = (f32(i) + .5) / 16.; let dt = t * 2. * u / 16.; let h = max(0., length(o + G.S * (t * u * u)) - RE); dr += exp(-h / 8000.) * dt; dm += exp(-h / 1200.) * dt; }
  return bR * dr + bM * 1.1 * dm;
}
`;

export const skyUse = /* wgsl */`
fn skyL(d: vec3f) -> vec3f {
  let v = sqrt(asin(clamp(d.y, 0., 1.)) / (PI / 2.)) * 255.; let u = atan2(d.x, d.z) / (2. * PI) + .5;
  return textureSampleLevel(skyT, lin, vec2f(u + .5 / 512., (v + .5) / 256.), 0.).rgb;
}
fn envL(d: vec3f) -> vec3f {                   // light arriving from a direction: sky above, dim hazy ground below
  if (d.y > 0.) {                              // thin clouds cover about a fifth of it
    let c = L.sun.rgb * (.03 + .085 * .046 / pow(1.4225 - 1.3 * dot(d, G.S), 1.5)) + L.amb.rgb * .24; return mix(skyL(d), c, .22 * ss(.012, .09, d.y));
  }
  return mix(vec3f(.05, .06, .07) * L.amb.rgb, skyL(normalize(vec3f(d.x, .01, d.z))), exp(d.y * 9.) * .6);
}
`;

export const skyPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  var e = f32(id.y) / 255.; e = e * e * PI / 2.; let a = (f32(id.x) / 512. - .5) * 2. * PI;
  let d = normalize(vec3f(sin(a) * cos(e), sin(e) + .0005, cos(a) * cos(e)));
  let o = vec3f(0., RE + 400., 0.); let t = leaveAir(o, d); let c = dot(d, G.S);
  let pr = 3. / (16. * PI) * (1. + c * c); let pm = hg(c, .78); var od = vec3f(0.); var s = vec3f(0.);
  for (var i = 0; i < 40; i++) {
    let u = (f32(i) + .5) / 40.; let dt = t * 2. * u / 40.; let p = o + d * (t * u * u); let h = max(0., length(p) - RE);
    let r1 = exp(-h / 8000.) * dt; let m = exp(-h / 1200.) * dt; od += bR * r1 + bM * 1.1 * m;
    s += exp(-(od + opticalToSun(p - vec3f(0., RE, 0.)))) * (bR * (r1 * pr) + bM * m * pm) + exp(-od) * bR * r1 * vec3f(.022, .024, .028) * 1.1;
  }
  textureStore(skyOut, id.xy, vec4f(s * 20., 1.));
}`;

export const lightPass = /* wgsl */`
@compute @workgroup_size(1) fn main() {
  LW.sun = vec4f(exp(-opticalToSun(vec3f(0., 500., 0.))) * 20., 1.); var s = vec3f(0.);
  for (var i = 0; i < 2048; i++) {
    let q = (f32(i) + .5) / 2048.; let a = f32(i) * 2.39996323; let r = sqrt(q); let d = vec3f(r * cos(a), sqrt(1. - q), r * sin(a));
    let v = sqrt(asin(d.y) / (PI / 2.)) * 255.; s += textureSampleLevel(skyT, lin, vec2f(atan2(d.x, d.z) / (2. * PI) + .5, (v + .5) / 256.), 0.).rgb;
  }
  LW.amb = vec4f(s * PI / 2048., 1.);
}`;

export const irrPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = (f32(id.x) / 64. - .5) * 2. * PI; let e = (f32(id.y) / 31. - .5) * PI; let n = vec3f(sin(a) * cos(e), sin(e), cos(a) * cos(e));
  let t = normalize(cross(n, select(vec3f(1., 0., 0.), vec3f(0., 1., 0.), abs(n.x) > .7))); let b = cross(n, t); var s = vec3f(0.);
  for (var i = 0; i < 384; i++) { let q = (f32(i) + .5) / 384.; let w = f32(i) * 2.39996323; let r = sqrt(q); s += min(envL(normalize(t * (r * cos(w)) + b * (r * sin(w)) + n * sqrt(1. - q))), vec3f(20.)); }
  textureStore(irrOut, id.xy, vec4f(s / 384., 1.));
}`;

// ---- mountains before the ice: noise, with a river valley through it
export const basePass = /* wgsl */`
fn centre(z: f32) -> f32 { return -.2 * z + 430. * sin(z / 1500. + .5) + 60.; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = -7500. + f32(id.x) * 8.; let z = -500. + f32(id.y) * 8.;
  let wx = x + 500. * (fbm2(vec2f(x, z) / 1400., 4) - .5); let wz = z + 500. * (fbm2(vec2f(x / 1400. + 40., z / 1400.), 4) - .5);
  let e = abs(wx - centre(wz)); let d = e - (430. + wz * .022); let r = ridge(vec2f(wx, wz) / 2600. + vec2f(3., 8.), 8);
  let h = 40. + wz * .004 + (800. * (1. - exp(-e / 800.)) + ss(0., 2600., d) * 370.) * (.45 + r) + ss(100., 1500., d) * 650. * (r - .25);
  HW[id.y * ${GX}u + id.x] = mix(h, 250. + 900. * r, ss(12500., 15000., z) * .8);
}`;

// 2.2 million water droplets, 16,384 at a time: each reads the heights and records what it digs or drops
export const erodePass = /* wgsl */`
fn dig(i: i32, j: i32, q: f32) { atomicAdd(&dh[j * ${GX} + i], i32(q * 4096.)); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  seed(id.x, K.i + 7u);
  var p = vec2f(rnd() * ${GX - 4}. + 1., rnd() * ${GZ - 4}. + 1.); var dir = vec2f(0.); var v = 1.; var w = 1.; var s = 0.;
  for (var k = 0; k < 48; k++) {
    let c = vec2i(p); let f = p - vec2f(c); let o = c.y * ${GX} + c.x; let a = HR[o]; let b = HR[o + 1]; let e = HR[o + ${GX}]; let g = HR[o + ${GX + 1}];
    let grad = vec2f((b - a) * (1. - f.y) + (g - e) * f.y, (e - a) * (1. - f.x) + (g - b) * f.x); let h0 = mix(mix(a, b, f.x), mix(e, g, f.x), f.y);
    if (h0 < -5.) { break; }
    dir = dir * .12 - grad * .88; let l = length(dir); if (l < 1e-6) { break; } dir /= l; p += dir;
    if (p.x < 1. || p.y < 1. || p.x > ${GX - 3}. || p.y > ${GZ - 3}.) { break; }
    let c2 = vec2i(p); let f2 = p - vec2f(c2); let o2 = c2.y * ${GX} + c2.x;
    let dhh = mix(mix(HR[o2], HR[o2 + 1], f2.x), mix(HR[o2 + ${GX}], HR[o2 + ${GX + 1}], f2.x), f2.y) - h0;
    let cap = max(-dhh, .05) * v * w * 1.2; var q: f32;
    if (dhh > 0. || s > cap) { q = select((s - cap) * .25, min(dhh, s), dhh > 0.); } else { q = -min((cap - s) * .22, -dhh * .8); }
    s -= q;
    dig(c.x, c.y, q * (1. - f.x) * (1. - f.y)); dig(c.x + 1, c.y, q * f.x * (1. - f.y)); dig(c.x, c.y + 1, q * (1. - f.x) * f.y); dig(c.x + 1, c.y + 1, q * f.x * f.y);
    v = sqrt(clamp(v * v - dhh * .15, .01, 16.)); w *= .97;
  }
}`;
export const settlePass = /* wgsl */`
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let i = id.x + id.y * nw.x * 256u; if (i >= ${GX * GZ}u) { return; }
  let q = atomicExchange(&dh[i], 0); if (q != 0) { HW[i] += clamp(f32(q) / 4096., -3., 3.); }
}`;

// how open each spot is to the sky (its height against a blurred height): the same for every position of the sun
export const smoothPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  var s = 0.; for (var j = 0u; j < 4u; j++) { for (var i = 0u; i < 4u; i++) { s += HR[(id.y * 4u + j) * ${GX}u + id.x * 4u + i]; } }
  BW[id.y * ${GX / 4}u + id.x] = s / 16.;
}`;
const hAt = /* wgsl */`
fn hAt(p: vec2f) -> f32 {
  let q = clamp((p - vec2f(-7500., -500.)) / 8., vec2f(0.), vec2f(${GX}. - 1.01, ${GZ}. - 1.01)); let c = vec2i(q); let f = q - vec2f(c); let o = c.y * ${GX} + c.x;
  return mix(mix(HR[o], HR[o + 1], f.x), mix(HR[o + ${GX}], HR[o + ${GX + 1}], f.x), f.y);
}
fn cell(id: vec2u) -> vec2f { return vec2f(-7500., -500.) + (vec2f(id) * 2. + .5) * 8.; }`;
export const openPass = hAt + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy / 2u); var s = 0.; var w = 0.;
  for (var j = -6; j <= 6; j++) { for (var i = -6; i <= 6; i++) { let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(${GX / 4 - 1}, ${GZ / 4 - 1})); let g = exp(-f32(i * i + j * j) / 11.5); s += g * BR[q.y * ${GX / 4} + q.x]; w += g; } }
  openW[id.y * ${TX}u + id.x] = clamp(.72 + (hAt(cell(id.xy)) - s / w) / 170., .2, 1.);
}`;

// Per cell, the height below which the sun is hidden. near looks 200 m towards the sun; each round of far then doubles the
// distance, by combining a cell's answer with the answer of the cell that far away. Seven rounds cover the whole map.
export const nearPass = hAt + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = cell(id.xy); let l = length(G.S.xz); let d = G.S.xz / l; let rise = G.S.y / l; var m = -1e4;
  for (var t = 16.; t < 208.; t += 12.) { let q = p + d * t; if (q.y > ${GZ * 8 - 500}. || q.x < -7500.) { break; } m = max(m, hAt(q) - t * rise); }
  shadeW[id.y * ${TX}u + id.x] = m;
}`;
export const farPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let l = length(G.S.xz); let q = vec2f(id.xy) + G.S.xz / l * K.a / 16.; let i = id.y * ${TX}u + id.x; var m = shadeR[i];
  if (q.x >= 0. && q.y >= 0. && q.x < ${TX - 1}. && q.y < ${TZ - 1}.) {
    let c = vec2u(q); let f = q - vec2f(c); let o = c.y * ${TX}u + c.x;
    m = max(m, mix(mix(shadeR[o], shadeR[o + 1u], f.x), mix(shadeR[o + ${TX}u], shadeR[o + ${TX + 1}u], f.x), f.y) - K.a * G.S.y / l);
  }
  shadeW[i] = m;
}`;
export const packPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.y * ${TX}u + id.x; textureStore(terrOut, id.xy, vec4f(openR[i], shadeR[i], 0., 1.)); }`;

// ---- the view down the fjord, one random sample per pixel per visit
export const landPass = /* wgsl */`
fn smp(p: vec2f) -> f32 {
  let q = clamp((p - vec2f(-7500., -500.)) / 8., vec2f(0.), vec2f(${GX}. - 1.01, ${GZ}. - 1.01)); let c = floor(q); let f = q - c;
  let g = textureGather(0, heightT, pt, (c + 1.) / vec2f(${GX}., ${GZ}.)); return mix(mix(g.w, g.z, f.x), mix(g.x, g.y, f.x), f.y);
}
fn terr(p: vec2f) -> vec2f { return textureSampleLevel(terrT, lin, ((p - vec2f(-7500., -500.)) / 16. + .25) / vec2f(${TX}., ${TZ}.), 0.).xy; }
fn conifer(p: vec2f) -> f32 {
  let x = p / 6.5; let c = vec2i(floor(x)); var m = 0.;
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let i = c + vec2i(a, b); let d = length(vec2f(i) + vec2f(hs(vec3i(i, 11)), hs(vec3i(i, 12))) - x); let q = .45 + .55 * hs(vec3i(i, 13)); m = max(m, q * (1. - d / (.45 + .4 * q))); } }
  return m;
}
fn detail(p: vec2f, h: f32, t: f32) -> f32 {
  if (t > 9000.) { return 0.; }
  var a = (fbm2(p / 38., select(3, 5, t < 3000.)) - .5) * 26.; let tree = ss(520., 330., h + 120. * (ns2(p / 170.) - .5)) * ss(2., 14., h);
  if (tree > 0.) { if (t < 6000.) { a += tree * 15. * conifer(p); } else { a += tree * 6.; } }
  return a * ss(-2., 25., h);
}
fn ht(p: vec2f, t: f32) -> f32 { let h = smp(p); return h + detail(p, h, t); }
fn lit(p: vec3f) -> f32 { return ss(-14., 14., p.y - terr(p.xz).y); }
fn march(o: vec3f, d: vec3f, tm: f32) -> f32 {
  var t = 3. + rnd() * 4.; var prev = t;
  for (var i = 0; i < 380 && t < tm; i++) {
    let p = o + d * t; if (p.y > 2300. && d.y > 0.) { return -1.; }
    let h = smp(p.xz); var e = p.y - h;
    if (e > 34.) { prev = t; t += (e - 30.) * .4 + 1.5; continue; }        // well clear of the trees: no need for the detail
    e -= detail(p.xz, h, t);
    if (e < .0008 * t) { var a = prev; var b = t; for (var k = 0; k < 7; k++) { let m = (a + b) / 2.; let q = o + d * m; if (q.y < ht(q.xz, m)) { b = m; } else { a = m; } } return b; }
    prev = t; t += max(e * .36, .0009 * t);
  }
  return -1.;
}
fn ground(p: vec3f, t: f32) -> vec3f {
  let e = max(1.2, t * .0011); let x = vec2f(e, 0.); let n = normalize(vec3f(ht(p.xz - x, t) - ht(p.xz + x, t), 2. * e, ht(p.xz - x.yx, t) - ht(p.xz + x.yx, t)));
  let hb = smp(p.xz); let n1 = fbm2(p.xz / 60., 4); let n2 = fbm3(vec2f(p.x / 9., p.y / 5.), p.z / 9., 3);
  let rock = mix(vec3f(.12, .115, .11), vec3f(.27, .25, .23), n2) * (.65 + .7 * n1); let w = vec2f(14., 0.);
  let ny = normalize(vec3f(smp(p.xz - w) - smp(p.xz + w), 28., smp(p.xz - w.yx) - smp(p.xz + w.yx))).y;
  let tr = ss(540., 330., hb + 260. * (n1 - .5)) * ss(.36, .56, ny + .3 * (n1 - .4)); var green = mix(vec3f(.018, .032, .012), vec3f(.06, .075, .022), ns2(p.xz / 23.));
  if (t < 6000.) { green *= .25 + 2.1 * conifer(p.xz); } green *= .7 + .6 * ns2(p.xz / 40.);
  var alb = mix(rock, green, tr); alb = mix(alb, vec3f(.10, .095, .04), ss(.6, .8, n.y) * (1. - tr) * .7);
  alb = mix(alb, vec3f(.82, .85, .9), ss(560., 860., hb + 420. * (n1 - .5)) * ss(.52, .72, n.y + .12 * (n2 - .5)));
  return alb / PI * L.sun.rgb * max(0., dot(n, G.S)) * lit(p + vec3f(0., 2., 0.)) + alb * L.amb.rgb * terr(p.xz).x * (.55 + .45 * n.y);
}
fn mist(p: vec3f) -> f32 {
  var b = exp(-max(0., p.y) / 420.) * 1.7e-5; let top = 95. + 140. * (ns2(p.xz / 700.) - .5);
  if (p.y < top + 60.) { let f = fbm3((p.xz + vec2f(-6., 3.) * G.time) / 330., p.y / 110. + 3. + G.time * .03, 4); b += ss(top + 60., top - 50., p.y) * ss(.42, .66, f) * ss(1500., 4200., p.z) * 1.5e-3; }
  return b;
}
fn air(o: vec3f, d: vec3f, t: f32, behind: vec3f) -> vec3f {
  let c = dot(d, G.S); let pm = .75 * hg(c, .72) + .25 * hg(c, -.1); let pr = 3. / (16. * PI) * (1. + c * c); var T = vec3f(1.); var A = vec3f(0.); let j = rnd();
  for (var i = 0; i < 32; i++) {
    let u = (f32(i) + j) / 32.; let s = t * pow(u, 1.5); let dt = t * 1.5 * sqrt(u) / 32.; let p = o + d * s; let m = mist(p); let sr = bR * 1.3 * exp(-p.y / 8000.); let k = sr + m;
    A += T * (L.sun.rgb * lit(p) * (sr * pr + m * pm) + L.amb.rgb / PI * k * .8) * dt; T *= exp(-k * dt);
  }
  return behind * T + A;
}
fn cloud(p: vec2f) -> f32 { let w = fbm3(p / 9000., 2., 3); return ss(.47, .80, fbm2(p / vec2f(3300., 1500.) + vec2f(3., 2.) * w, 6) + .25 * (w - .45)); }
fn heaven(d: vec3f, disk: bool) -> vec3f {
  var s = skyL(d); let c = dot(d, G.S);
  if (d.y > .012) { let p = d.xz * 5200. / d.y - vec2f(12. * G.time, 0.); let q = cloud(p);
    if (q > 0.) { let cc = L.sun.rgb * (exp(-1.6 * cloud(p + G.S.xz * 700.)) * (.055 + .16 * hg(c, .65))) + L.amb.rgb * .24; s = mix(s, cc, (1. - exp(-2.2 * q)) * ss(.012, .09, d.y) * .85); } }
  if (disk && c > .99996) { s += L.sun.rgb * 250.; }
  return s;
}
fn seen(o: vec3f, d0: vec3f) -> vec3f {            // what a reflection off the water sees
  var d = d0; let t = march(o, d, 17500.); if (t > 0.) { return air(o, d, t, ground(o + d * t, t)); }
  d = normalize(vec3f(d.x, max(d.y, .002), d.z)); return air(o, d, 16000., heaven(d, false));
}
fn wave(p: vec2f) -> f32 { return .55 * fbm3(vec2f(p.x / 9., (p.y + 2. * G.time) / 5.), 1.01 + G.time * .5, 4) + 1.3 * fbm3(vec2f(p.x / 60., (p.y + 3. * G.time) / 38.), 4.01 + G.time * .12, 2); }
fn view(o: vec3f, d0: vec3f) -> vec3f {
  var d = d0; let tw = select(1e9, -o.y / d.y, d.y < 0.); let t = march(o, d, min(tw, 17500.)); if (t > 0.) { return air(o, d, t, ground(o + d * t, t)); }
  if (tw < 30000.) {
    let p = o + d * tw; let e = .35 + tw * .0004; let k = .55 / (1. + tw / 5000.) * (.35 + ss(.35, .65, fbm2(p.xz / vec2f(420., 900.), 3))) / e * .5; let x = vec2f(e, 0.);
    let n = normalize(vec3f((wave(p.xz - x) - wave(p.xz + x)) * k + (rnd() - .5) * .035, 1., (wave(p.xz - x.yx) - wave(p.xz + x.yx)) * k + (rnd() - .5) * .06));
    let c = max(.02, -dot(d, n)); var q = normalize(d + n * (2. * c)); q.y = abs(q.y) + .002; q = normalize(q); let f = .02 + .98 * pow(1. - c, 5.); let s = vec3f(p.x, .05, p.z);
    var r = seen(s + vec3f(0., .5, 0.), q); let g = dot(q, G.S); if (g > .9985 && smp(p.xz) < 30.) { r += L.sun.rgb * 9. * lit(s); }
    return air(o, d, min(tw, 17500.), r * f + vec3f(.004, .013, .016) * L.amb.rgb * (1. - f));
  }
  d = normalize(vec3f(d.x, max(d.y, .002), d.z)); return air(o, d, 16000., heaven(d, true));
}
fn look(q: vec2f) -> vec3f { return view(vec3f(0., 560., 0.), normalize(G.f + G.rt * q.x * G.th * G.aspect - G.up * q.y * G.th)); }`;
export const tilePass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  let n = u32(G.tileCount); let k = ((u32(G.cursor) + wg.x) % n) * u32(G.tileStep) % n; let tw = u32(G.tiles.x);
  let px = vec2u(k % tw, k / tw) * 8u + lid.xy; if (px.x >= u32(G.res.x) || px.y >= u32(G.res.y)) { return; }
  let i = px.y * u32(G.res.x) + px.x; var a = acc[i]; seed(i, u32(G.frame));
  var c = look((vec2f(px) + vec2f(rnd(), rnd())) / G.res * 2. - 1.); let m = max(c.r, max(c.g, c.b)); if (!(m < 1e6)) { c = a.rgb; } else if (m > 60.) { c *= 60. / m; }
  var had = 0.; if (floor(a.w / 1000.) == G.reset) { had = a.w - 1000. * G.reset; }      // after the sun moves, a pixel's average starts again
  let cnt = min(had + 1., G.nmax); acc[i] = vec4f(mix(a.rgb, c, 1. / cnt), 1000. * G.reset + cnt);
}`;
// The whole view at a quarter of the width and height, two samples per pixel: shown wherever the full picture is not ready yet
export const draftPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let z = vec2f(textureDimensions(draftOut)); if (f32(id.x) >= z.x || f32(id.y) >= z.y) { return; } seed(id.y * 4096u + id.x, 77u); var s = vec3f(0.);
  for (var k = 0; k < 2; k++) { let c = look((vec2f(id.xy) + vec2f(rnd(), rnd())) / z * 2. - 1.); if (max(c.r, max(c.g, c.b)) < 1e6) { s += min(c, vec3f(40.)); } }
  textureStore(draftOut, id.xy, vec4f(s / 2., 1.));
}`;

// The camera has turned: every pixel takes over the average of the pixel that looked the same way before
export const turnPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = u32(G.res.x); if (id.x >= w || id.y >= u32(G.res.y)) { return; }
  let s = (vec2f(id.xy) + .5) / G.res * 2. - 1.; let k = vec2f(G.th * G.aspect, G.th); let d = G.f + G.rt * s.x * k.x - G.up * s.y * k.y;
  let z = dot(d, oldAxes[0].xyz); let q = (vec2f(dot(d, oldAxes[1].xyz), -dot(d, oldAxes[2].xyz)) / (z * k) * .5 + .5) * G.res - .5; var c = vec4f(0., 0., 0., -1000.);
  if (z > 0. && q.x >= 0. && q.y >= 0. && q.x <= G.res.x - 1.01 && q.y <= G.res.y - 1.01) {
    let i = vec2u(q); let f = q - floor(q); var sum = vec4f(0.); var n = 1e3;
    for (var j = 0u; j < 4u; j++) {
      let o = vec2u(j & 1u, j >> 1u); let a = acc[(i.y + o.y) * w + i.x + o.x]; let g = mix(1. - f.x, f.x, f32(o.x)) * mix(1. - f.y, f.y, f32(o.y));
      if (floor(a.w / 1000.) == G.reset) { sum += vec4f(a.rgb, 1.) * g; n = min(n, a.w - 1000. * G.reset); }
    }
    if (sum.w > .5) { c = vec4f(sum.rgb / sum.w, 1000. * G.reset + min(n, 5.)); }      // a short memory, so that new samples soon sharpen it
  }
  accW[id.y * w + id.x] = c;
}`;

// ---- the rock the raven stands on
export const rockShape = /* wgsl */`
fn rockXZ(i: vec2f) -> vec2f { return (i / ${RN - 1}. - vec2f(.42, .45)) * vec2f(2.4, 1.7); }
fn rockY(p: vec2f) -> f32 {
  let d = sqrt(p.x * p.x * .55 + p.y * p.y * 2.2); var y = -.02 - .42 * pow(max(0., d - .10), 1.35); let m = ss(.05, .22, length(p));
  let q = ((fbm3(vec2f(p.x * 3.1 + 5., p.y * 3.1), 2., 3) - .45) * .34 + y) / .055; let ter = (floor(q) + ss(.25, .8, fract(q))) * .055;
  y = mix(y + .02, ter, m * .85); return y + (ridge(vec2f(p.x * 7. + 2., p.y * 7.), 5) - .4) * .055 * (.12 + .88 * m) + (fbm3(p * 34., 1., 5) - .5) * .016;
}`;
export const rockPass = /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { RW[id.y * ${RN}u + id.x] = rockY(rockXZ(vec2f(id.xy))); }`;
export const rockRead = /* wgsl */`
fn rh(p: vec2f) -> f32 {
  let q = clamp((p / vec2f(2.4, 1.7) + vec2f(.42, .45)) * ${RN - 1}., vec2f(0.), vec2f(${RN}. - 1.01)); let c = vec2i(q); let f = q - vec2f(c); let o = c.y * ${RN} + c.x;
  return mix(mix(RR[o], RR[o + 1], f.x), mix(RR[o + ${RN}], RR[o + ${RN + 1}], f.x), f.y);
}
fn onRock(p: vec2f) -> bool { return p.x > -1. && p.x < 1.38 && p.y > -.76 && p.y < .93; }
fn rockSun(p: vec3f) -> f32 {                 // soft shadow of the rock on itself and on the bird's legs
  var t = .004; var v = 1.;
  for (var i = 0; i < 26; i++) { let q = p + G.S * t; if (!onRock(q.xz) || q.y > .12) { break; } v = min(v, .5 + (q.y - rh(q.xz)) / (t * .03 + .0012)); if (v <= 0.) { return 0.; } t *= 1.22; t += .002; }
  return clamp(v, 0., 1.);
}`;
// Skylight reaching each rock vertex, from 40 directions. Which of them the rock itself blocks never changes, so rockSeePass
// stores that once as 40 bits; rockLightPass adds up the sky in the open ones whenever the sun has moved.
const rockDirs = /* wgsl */`
struct Spot { n: vec3f, t: vec3f, b: vec3f, r: f32, q: f32 };
fn spot(p: vec2f, i: u32) -> Spot {
  let e = vec2f(.0047, .0034); let n = normalize(vec3f((rh(p - vec2f(e.x, 0.)) - rh(p + vec2f(e.x, 0.))) / e.x, 2., (rh(p - vec2f(0., e.y)) - rh(p + vec2f(0., e.y))) / e.y));
  let t = normalize(cross(n, vec3f(1., 0., .1))); seed(i, 5u); let r = rnd() * 6.283; return Spot(n, t, cross(n, t), r, rnd());
}
fn dirOf(s: Spot, k: u32) -> vec3f { let q = (f32(k) + s.q) / 40.; let a = f32(k) * 2.39996323 + s.r; let r = sqrt(q); return normalize(s.t * (r * cos(a)) + s.b * (r * sin(a)) + s.n * sqrt(1. - q)); }`;
export const rockSeePass = rockDirs + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + K.i); if (id.y >= ${RN}u) { return; }
  let i = id.y * ${RN}u + id.x; let p = rockXZ(vec2f(id)); let y = RR[i]; let s = spot(p, i); var bits = vec2u(0u);
  for (var k = 0u; k < 40u; k++) {
    let d = dirOf(s, k); var u = .008;
    for (var j = 0; j < 12; j++) { let g = vec3f(p.x, y + .002, p.y) + d * u; if (!onRock(g.xz)) { break; } if (g.y < rh(g.xz)) { bits[k / 32u] |= 1u << (k % 32u); break; } u *= 1.4; }
  }
  seeW[i] = bits;
}`;
export const rockLightPass = rockDirs + /* wgsl */`
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y * ${RN}u + id.x; let p = rockXZ(vec2f(id.xy)); let o = spot(p, i); let bits = seeR[i]; var s = vec3f(0.);
  for (var k = 0u; k < 40u; k++) { if (((bits[k / 32u] >> (k % 32u)) & 1u) == 1u) { s += L.amb.rgb * .035; } else { s += min(envL(dirOf(o, k)), vec3f(20.)); } }
  VW[i * 2u] = vec4f(p.x, RR[i], p.y, o.n.x); VW[i * 2u + 1u] = vec4f(s / 40., o.n.z);
}`;
export const rockDraw = /* wgsl */`
struct RV { @builtin(position) c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) irr: vec3f };
@vertex fn vs(@builtin(vertex_index) v: u32) -> RV {
  let q = v / 6u; let k = array<vec2u, 6>(vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1))[v % 6u]; let c = vec2u(q % ${RN - 1}u, q / ${RN - 1}u) + k; let i = (c.y * ${RN}u + c.x) * 2u;
  let a = VR[i]; let b = VR[i + 1u]; return RV(project(a.xyz), a.xyz, vec3f(a.w, sqrt(max(0., 1. - a.w * a.w - b.w * b.w)), b.w), b.rgb);
}
struct RO { @location(0) amb: vec4f, @location(1) sun: vec4f, @location(2) dist: f32 };
@fragment fn fs(v: RV) -> RO {
  let p = v.p; let g = p.xz; var n = normalize(v.n);
  let m = fbm3(g * 9., p.y * 9., 6); let k = fbm3(g * 60., p.y * 60., 4); var al = mix(vec3f(.13, .125, .12), vec3f(.34, .32, .30), k) * (.55 + .9 * m);
  let li = ss(.56, .62, fbm3(vec2f(g.x * 13. + 9., g.y * 13.), p.y * 7., 5)) * ss(.3, .7, n.y); al = mix(al, mix(vec3f(.42, .43, .33), vec3f(.50, .27, .05), ss(.45, .6, ns2(vec2f(g.x * 7. + 4., g.y * 7.)))), li * .75);
  let mo = ss(.52, .66, fbm3(vec2f(g.x * 5. + 31., g.y * 5.), 1., 5)) * ss(.6, .9, n.y); al = mix(al, vec3f(.045, .06, .015), mo * .85);
  // grain finer than the mesh: slope of a fine noise
  let e = .0011; let f = 210.; let h0 = fbm3(g * f, p.y * 160., 3); n = normalize(n + vec3f(h0 - fbm3((g + vec2f(e, 0.)) * f, p.y * 160., 3), 0., h0 - fbm3((g + vec2f(0., e)) * f, p.y * 160., 3)) * 1.5 + vec3f(k - .5, 0., ns2(g * 90.) - .5) * .28);
  let d = normalize(p - G.eye); let c = max(0., dot(n, G.S)); let hh = normalize(G.S - d); let sp = .03 * pow(max(0., dot(n, hh)), 12.) * 1.2;
  let sun = L.sun.rgb * c * (al / PI + sp) * rockSun(p + v.n * .0025);
  return RO(vec4f(al * v.irr * (.85 + .4 * (h0 - .4)), 1.), vec4f(sun, 1.), dot(p - G.eye, G.f));
}`;
export const project = /* wgsl */`
fn project(p: vec3f) -> vec4f { let d = p - G.eye; let z = dot(d, G.f); return vec4f(dot(d, G.rt) / (G.th * G.aspect), dot(d, G.up) / G.th, (z - .05) * 200. / 199.95, z); }`;

// ---- putting the picture together
export const full = /* wgsl */`
struct FO { @builtin(position) c: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FO { let p = vec2f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1.); return FO(vec4f(p, 0., 1.), vec2f(p.x * .5 + .5, .5 - p.y * .5)); }`;
export const addDraw = /* wgsl */`
@fragment fn fs(v: FO) -> @location(0) vec4f { return textureLoad(src, vec2i(v.c.xy), 0) * K.a; }`;
export const composeDraw = /* wgsl */`
@fragment fn fs(v: FO) -> @location(0) vec4f {
  let px = vec2i(v.c.xy); let full = acc[px.y * i32(G.res.x) + px.x]; var c = full.rgb; if (floor(full.w / 1000.) != G.reset) { c = textureSampleLevel(draftT, lin, v.uv, 0.).rgb; } var ra = vec4f(0.); var rs = vec3f(0.); var ds = 0.;
  for (var k = 0; k < 4; k++) { let q = px * 2 + vec2i(k & 1, k >> 1); let a = textureLoad(rockA, q, 0); ra += a; rs += textureLoad(rockS, q, 0).rgb; ds += textureLoad(rockD, q, 0).r * a.a; }
  if (ra.a > 0.) {
    let q = (v.c.xy / G.res * 2. - 1.) * vec2f(G.th * G.aspect, -G.th); let p = G.eye + (G.f + G.rt * q.x + G.up * q.y) * (ds / ra.a); let P = poses[u32(G.sub) / 2u];
    let to = P.pos.xyz + vec3f(0., -.03, 0.) - p; let r2 = dot(to, to); let open = mix(1., 1. - .75 * clamp(.0125 / r2 * (.4 + .6 * to.y / sqrt(r2)), 0., 1.), G.fade);
    c = mix(c, (ra.rgb * open + rs * mix(1., birdShadow(p, P.pos.xyz, .0006), G.fade)) / ra.a, ra.a / 4.);
  }
  let b = textureLoad(birdT, px, 0) * G.fade; return vec4f(c * (1. - b.a) + b.rgb, 1.);
}`;
export const downDraw = /* wgsl */`
@fragment fn fs(v: FO) -> @location(0) vec4f {
  let t = 1. / vec2f(textureDimensions(src)); var s = textureSampleLevel(src, lin, v.uv, 0.) * 4.;
  s += textureSampleLevel(src, lin, v.uv + t * vec2f(1.5, 0.), 0.) + textureSampleLevel(src, lin, v.uv - t * vec2f(1.5, 0.), 0.) + textureSampleLevel(src, lin, v.uv + t * vec2f(0., 1.5), 0.) + textureSampleLevel(src, lin, v.uv - t * vec2f(0., 1.5), 0.);
  return s / 8.;
}`;
export const toneDraw = /* wgsl */`
fn soft(t: texture_2d<f32>, uv: vec2f) -> vec3f {
  let s = 1. / vec2f(textureDimensions(t)); var c = textureSampleLevel(t, lin, uv, 0.).rgb * 4.;
  for (var i = 0; i < 4; i++) { let a = f32(i) * PI / 2.; let d = vec2f(cos(a), sin(a)); c += textureSampleLevel(t, lin, uv + d * s, 0.).rgb * 2. + textureSampleLevel(t, lin, uv + (d + vec2f(-d.y, d.x)) * s, 0.).rgb; }
  return c / 16.;
}
@fragment fn fs(v: FO) -> @location(0) vec4f {
  var c = textureLoad(src, vec2i(v.c.xy), 0).rgb * .89 + soft(b2, v.uv) * .05 + soft(b4, v.uv) * .035 + soft(b6, v.uv) * .025; c *= 1.15;
  // AgX film curve
  let m = mat3x3f(.842479, .0423283, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879142);
  let x = clamp((log2(max(m * c, vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0.), vec3f(1.)); let x2 = x * x; let x4 = x2 * x2;
  var y = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; y = pow(max(y, vec3f(0.)), vec3f(1.18));
  let l = dot(y, vec3f(.2126, .7152, .0722)); y = l + (y - l) * 1.35;
  let inv = mat3x3f(1.19687911, -.0528969, -.05297176, -.09802084, 1.15190266, -.09804351, -.09902981, -.09896121, 1.15107496);
  let g = (hs(vec3i(vec2i(v.c.xy), 3)) - .5) / 255.; return vec4f(clamp(inv * y, vec3f(0.), vec3f(1.)) + g, 1.);
}`;
