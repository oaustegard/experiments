// WGSL for the replay of the ice and rain: the height map while it is being carved, seen from the air, and the falling drops.
// The carving itself is erodePass and settlePass in shaders-land.js, run again on a second height map.

export const GROUPS = 8, PER = 1536, STEPS = 48, TRAIL = 9;     // drops drawn: 8 groups that start one after another

export const heights = /* wgsl */`
fn at(m: texture_2d<f32>, p: vec2f) -> f32 {
  let q = clamp((p - vec2f(-7500., -500.)) / 8., vec2f(0.), vec2f(1534.99, 2062.99)); let c = floor(q); let f = q - c;
  let g = textureGather(0, m, pt, (c + 1.) / vec2f(1536., 2064.)); return mix(mix(g.w, g.z, f.x), mix(g.x, g.y, f.x), f.y);
}`;

// The way a drop runs downhill, by the same rule as erodePass, stored step by step. These drops are only drawn; they start
// in the part of the map the camera sees.
export const tracePass = /* wgsl */`
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  seed(id.x, K.i + 5000u); let i = (K.i % ${GROUPS}u) * ${PER}u + id.x; let far = rnd(); let z = -300. + 8800. * far * sqrt(far);
  var p = vec2f(-.2 * z + (rnd() - .5) * (4200. + z * 1.1), z); var dir = vec2f(0.); var run = true;
  for (var k = 0u; k < ${STEPS}u; k++) {
    dropsW[i * ${STEPS}u + k] = p; if (!run) { continue; }
    let h = at(now, p); let grad = vec2f(at(now, p + vec2f(8., 0.)) - h, at(now, p + vec2f(0., 8.)) - h);
    dir = dir * .12 - grad * .88; let l = length(dir); if (h < 0. || l < 1e-6) { run = false; continue; } dir /= l; p += dir * 8.;
  }
}`;

// look: how hard it rains; turn: how far the camera has come down to the raven's rock (0 to 1); fade: opacity
export const reliefDraw = /* wgsl */`
struct RO { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
fn sunC() -> vec3f { let l = dot(L.sun.rgb, vec3f(.3, .6, .1)); return mix(vec3f(1.12, 1., .84) * l * 1.5, L.sun.rgb, G.turn); }
@fragment fn fs(v: FO) -> RO {
  let s = (v.uv * 2. - 1.) * vec2f(G.th * G.aspect, -G.th); let d = normalize(G.f + G.rt * s.x + G.up * s.y); let o = G.eye;
  let flat = normalize(vec3f(d.x, max(d.y, .015), d.z)); let sky = skyL(flat); let hz = mix(skyL(normalize(vec3f(d.x, .03, d.z))), L.amb.rgb * .3, .35);
  var t = 1.; if (o.y > 2200.) { t = select(1e9, (o.y - 2200.) / max(1e-4, -d.y), d.y < 0.); } var prev = t; var hit = false;
  for (var i = 0; i < 190 && t < 24000.; i++) {
    let p = o + d * t; if (p.y > 2200. && d.y > 0.) { break; } let e = p.y - max(at(now, p.xz), 0.);
    if (e < .0004 * t) { hit = true; break; } prev = t; t += max(e * .42, 1.5 + .0008 * t);
  }
  if (!hit) { return RO(vec4f(sky, G.fade), 1.); }
  var a = prev; var b = t; for (var i = 0; i < 6; i++) { let m = (a + b) / 2.; let p = o + d * m; if (p.y < max(at(now, p.xz), 0.)) { b = m; } else { a = m; } } t = b;
  let p = o + d * t; let h = at(now, p.xz); var c: vec3f; let sun = sunC();
  var lit = 1.; var u = 22.; for (var i = 0; i < 30; i++) { let q = p + G.S * u; if (q.y > 2200.) { break; } lit = min(lit, .5 + (q.y - at(now, q.xz)) / (u * .05 + 5.)); if (lit <= 0.) { break; } u *= 1.2; } lit = clamp(lit, 0., 1.);
  if (h <= 0.) {
    let r = normalize(vec3f(d.x, max(.02, -d.y), d.z)); let f = .02 + .98 * pow(1. - max(0., -d.y), 5.);
    c = skyL(r) * f + vec3f(.010, .026, .032) * L.amb.rgb + sun * lit * .8 * pow(max(0., dot(r, G.S)), 90.) * f;
  } else {
    let e = max(8., t * .0012); let w = vec2f(e, 0.); let hx = at(now, p.xz - w); let hX = at(now, p.xz + w); let hy = at(now, p.xz - w.yx); let hY = at(now, p.xz + w.yx);
    let n = normalize(vec3f(hx - hX, 2. * e, hy - hY)); let k = vec2f(40., 0.); let hollow = (at(now, p.xz - k) + at(now, p.xz + k) + at(now, p.xz - k.yx) + at(now, p.xz + k.yx)) / 4. - h;
    let g = fbm2(p.xz / 90., 4); var al = mix(vec3f(.17, .165, .155), vec3f(.31, .295, .27), g); let change = h - at(was, p.xz);
    let steep = 1. - n.y;
    if (G.icy > .5) {      // snow and ice: bluer where it is steep, with cracks across the flow
      let crack = ss(.60, .72, fbm2(p.xz * vec2f(.006, .022), 4)) * ss(60., 160., change) * ss(9000., 3000., t);
      al = mix(al, mix(vec3f(.47, .52, .57), vec3f(.20, .34, .45), clamp(ss(.02, .3, steep + .25 * (g - .5)) + crack * .8, 0., 1.)) * (.8 + .4 * g), ss(0., 14., change));
    }
    else { al = mix(al, vec3f(.36, .155, .07), ss(1.5, 16., -change) * .85); al = mix(al, vec3f(.62, .53, .37), ss(.7, 7., change) * .9); }      // dug out; dropped
    c = al / PI * sun * max(0., dot(n, G.S)) * lit + al * L.amb.rgb * .6 * clamp(.8 - hollow / 40., .15, 1.1) * (.5 + .5 * n.y);
  }
  let edge = max(max(-5200. - p.x, p.x - 2900.) / 1900., (p.z - 13500.) / 2000.); c = mix(hz, c, exp(-t * mix(1.1e-5, 1.7e-5, G.look)));
  return RO(vec4f(mix(c, sky, ss(-.3, 1., edge)), G.fade), dot(p - o, G.f) / 30000.);
}`;

export const dropDraw = /* wgsl */`
struct DO { @builtin(position) c: vec4f, @location(0) a: f32, @location(1) x: f32 };
fn clip(p: vec3f) -> vec4f { let d = p - G.eye; let z = dot(d, G.f); return vec4f(dot(d, G.rt) / (G.th * G.aspect), dot(d, G.up) / G.th, max(0., z / 30000. - .0004) * z, z); }
fn place(i: u32, s: f32) -> vec3f {               // s counts steps downhill; below zero the drop is still falling
  let k = clamp(s, 0., ${STEPS - 1}.); let j = u32(k); let p = mix(drops[i * ${STEPS}u + j], drops[i * ${STEPS}u + min(j + 1u, ${STEPS - 1}u)], fract(k)); return vec3f(p.x, max(at(now, p), 0.) + 5. + max(0., -s) * 26., p.y);
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) n: u32) -> DO {
  let i = K.i * ${PER}u + n; let s = (K.a - hs(vec3i(i32(n), i32(K.i), 21)) * 3.5) * 14. - 26.; let g = v / 6u; let q = array<vec2f, 6>(vec2f(0., -1.), vec2f(1., -1.), vec2f(0., 1.), vec2f(0., 1.), vec2f(1., -1.), vec2f(1., 1.))[v % 6u];
  let step = select(1.3, .55, s < 0.); let a = place(i, s - f32(g) * step); let b = place(i, s - f32(g + 1u) * step); let ca = clip(a); let cb = clip(b);
  if (s < -26. || s > ${STEPS + 10}. || ca.w < 60. || cb.w < 60. || distance(a, b) < .05) { return DO(vec4f(2., 2., 2., 1.), 0., 0.); }
  let px = (ca.xy / ca.w - cb.xy / cb.w) * G.res; let l = max(length(px), 1e-3); let side = vec2f(-px.y, px.x) / l; let t = (f32(g) + q.x) / ${TRAIL}.;
  var c = select(ca, cb, q.x > .5); let wide = clamp(G.res.y / 640. * 3200. / c.w, .9, 3.2); c = vec4f(c.xy + side * q.y * (wide + .6) / G.res * c.w * 2. * .5, c.zw);
  return DO(c, (1. - t) * (1. - t) * select(1., .45, s < 0.) * ss(-26., -18., s) * G.fade * G.look * clamp(wide, .5, 1.), q.y * (wide + .6) / wide);
}
@fragment fn fs(v: DO) -> @location(0) vec4f { return vec4f(L.amb.rgb * .1 + vec3f(.75, 1.05, 1.35) * dot(L.amb.rgb, vec3f(.33)) * .8, v.a * ss(1.4, .5, abs(v.x))); }`;
