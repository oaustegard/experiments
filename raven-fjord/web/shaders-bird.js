// WGSL for the raven: its body as a distance field, feathers grown on it, a jointed wing, legs that push off,
// and the flight itself. The only input per frame is the time.

const M = { skin: 0, feather: 1, bill: 2, eye: 3, leg: 4 };
// every surface is a grid of nu x nv points
export function layout(feathers) {
  const parts = {}; let v = 0; const idx = [];
  const add = (name, count, nu, nv) => {
    parts[name] = { at: v, count, nu, nv, per: nu * nv, verts: count * nu * nv };
    for (let k = 0; k < count; k++) for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const q = v + k * nu * nv + j * nu + i; idx.push(q, q + 1, q + nu, q + 1, q + nu + 1, q + nu); }
    v += count * nu * nv;
  };
  add("body", feathers, 7, 7); add("hull", 1, 49, 97); add("bill", 2, 25, 30); add("eye", 2, 25, 13); add("bristle", 68, 5, 5); parts.rest = v;
  add("wing", 2 * (85 + 52), 7, 14); add("arm", 2, 13, 13); add("tail", 12, 7, 12);
  add("thigh", 340, 7, 6); add("tube", 12, 13, 24); parts.total = v; parts.index = new Uint32Array(idx); return parts;
}
const BD = [[.215, .150, .030], [.13, .195, .066], [.03, .238, .092], [-.055, .285, .094], [-.118, .355, .070], [-.158, .412, .053], [-.188, .443, .047], [-.222, .444, .031]];
const step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// where feathers are rooted: rings along the body, staggered like roof tiles, denser and shorter toward the head
export function roots() {
  const out = []; let t = -.4, row = 0; let r = 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  while (t < 7.55) {
    const k = Math.min(6.999, Math.max(0, t)), s = Math.floor(k), f = k - s, e = t > 7 ? t - 7 : t < 0 ? -t : 0, a = BD[s], b = BD[s + 1], L = .052 + (.017 - .052) * step(4, 5.6, t), n = Math.max(6, Math.round(2 * Math.PI * (a[2] + (b[2] - a[2]) * f) * Math.cos(e * Math.PI / 2) / (L * .30)));
    for (let k = 0; k < n; k++) out.push(t + (rnd() - .5) * .05, (k + (row & 1) * .5 + (rnd() - .5) * .35) / n * 2 * Math.PI, L * (.92 + .16 * rnd()), rnd());
    t += L * .25 / (e ? a[2] * Math.PI / 2 : Math.hypot(b[0] - a[0], b[1] - a[1])); row++;
  }
  return new Float32Array(out);
}

export const shape = /* wgsl */`
struct Vx { p: vec4f, n: vec4f };              // p.w: across the feather, plus 4 x its number; n.w: along it, plus 4 x the material
struct Pose { pos: vec4f, a: vec4f, b: vec4f, c: vec4f };   // pos + heading | pitch roll neck head | spread open flap twist | bend tail tuck look
const YAW0 = .30;
const BP = array<vec4f, 8>(${BD.map(b => `vec4f(${b[0]}, ${b[1]}, 0., ${b[2]})`).join(", ")});
fn sd(q: vec3f) -> f32 {                       // smooth union of seven round cones
  let p = vec3f(q.xy, q.z * 1.08); var d = 1e9;
  for (var i = 0; i < 7; i++) { let a = BP[i]; let b = BP[i + 1] - a; let t = clamp(dot(p - a.xyz, b.xyz) / dot(b.xyz, b.xyz), 0., 1.); let e = length(p - a.xyz - b.xyz * t) - (a.w + b.w * t); let h = max(.03 - abs(d - e), 0.) / .03; d = min(d, e) - h * h * .0075; }
  return d;
}
fn sn(p: vec3f) -> vec3f { let e = vec2f(.001, 0.); return normalize(vec3f(sd(p + e.xyy) - sd(p - e.xyy), sd(p + e.yxy) - sd(p - e.yxy), sd(p + e.yyx) - sd(p - e.yyx))); }
fn rot(a: vec3f, y: f32) -> vec3f { let c = cos(y); let s = sin(y); return vec3f(a.x * c + a.z * s, a.y, -a.x * s + a.z * c); }
fn rz(q: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(q.x * c + q.y * s, -q.x * s + q.y * c, q.z); }
const PIV = vec3f(.03, .24, 0.); const FW = vec3f(-.8994, .4372, 0.); const UP = vec3f(.4372, .8994, 0.);
fn rigid(q: vec3f, P: Pose) -> vec3f { let c = cos(P.a.y); let s = sin(P.a.y); return rot(rz(vec3f(q.x, q.y * c - q.z * s, q.z * c + q.y * s), P.a.x), P.pos.w); }
fn toW(p: vec3f, P: Pose) -> vec3f { return rigid(p - PIV, P) + P.pos.xyz; }
fn vane(v: f32, tip: f32) -> f32 { return (.45 + .55 * ss(0., .3, v)) * pow(max(0., 1. - pow(v, tip)), .55); }
fn feather(c: vec3f, t: vec3f, up: vec3f, u: f32, v: f32, w: f32, tip: f32, camber: f32, id: f32) -> Vx {
  let s = normalize(cross(up, t)); let W = w * vane(v, tip);
  return Vx(vec4f(c + s * (u * W) - up * (u * u * W * camber), u + 4. * floor(id * 63.)), vec4f(normalize(up + s * (u * camber * 1.6)), v + ${M.feather * 4}.));
}
fn ring(a: vec3f, b: vec3f, p: vec3f, r: f32, th: f32, v: f32, m: f32) -> Vx {
  let t = normalize(b - a); let s = normalize(cross(t, select(vec3f(0., 1., 0.), vec3f(1., 0., 0.), abs(t.y) > .9))); let u = cross(s, t); let n = s * cos(th) + u * sin(th); return Vx(vec4f(p + n * r, 0.), vec4f(n, v + m * 4.));
}
`;

export const restPass = P => /* wgsl */`
fn axisAt(q0: f32) -> vec3f { let q = clamp(q0, 0., 7.); let s = min(i32(q), 6); return mix(BP[s].xyz, BP[s + 1].xyz, q - f32(s)); }
fn spine(q0: f32) -> vec3f { let q = clamp(q0, 0., 7.);      // direction toward the tail, turning smoothly so that rows of feathers stay closed at the neck
  let s = min(i32(q), 6); let a = normalize(BP[max(s, 1) - 1].xyz - BP[max(s, 1)].xyz); let b = normalize(BP[s].xyz - BP[s + 1].xyz); let c = normalize(BP[min(s, 5) + 1].xyz - BP[min(s, 5) + 2].xyz);
  return normalize(mix(normalize(a + b), normalize(b + c), q - f32(s)));
}
fn surface(q: f32, a: f32) -> vec3f {          // from the spine outward to the skin
  let C = axisAt(q); let T = spine(q); let e = max(q - 7., 0.) - max(-q, 0.); let c = cos(e * PI / 2.);      // past either end the rays tip over, to close the shape
  let d = (normalize(cross(T, vec3f(0., 0., 1.))) * cos(a) + vec3f(0., 0., sin(a))) * c - T * sin(e * PI / 2.); var lo = 0.; var hi = .16;
  for (var i = 0; i < 14; i++) { let m = (lo + hi) / 2.; if (sd(C + d * m) < 0.) { lo = m; } else { hi = m; } } return C + d * lo;
}
@compute @workgroup_size(64) fn body(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${P.body.verts}u) { return; }
  let k = id.x / 49u; let g = id.x % 49u; let u = f32(g % 7u) / 3. - 1.; let iv = i32(g / 7u); let r = roots[k]; let q = r.x; var x = surface(q, r.y); let n0 = sn(x); let ax = spine(q);
  seed(k, 3u); let hd = ss(4., 5.6, q); let thr = ss(.1, .7, dot(n0, normalize(vec3f(-.8, -.6, 0.)))) * ss(3.2, 4.2, q) * ss(6.3, 5.2, q); let hack = thr > .3; let L = select(r.z, .045, hack);
  let f = ax + vec3f(0., -.25 * (1. - hd), 0.) + (vec3f(rnd(), rnd(), rnd()) - .5) * .2; let lift = L * (.10 + .10 * rnd()) + thr * .009;
  let e = x.xy - vec2f(-.205, .453); let bare = dot(e, e) < .0088 * .0088 || (e.x > -.024 && e.x < 0. && abs(e.y - .002) < .007) || (q > 6.75 && x.x < -.245);
  var c: array<vec3f, 9>; var ups: array<vec3f, 9>;
  for (var j = 0; j < 8; j++) { let m = sn(x); let y = x - m * sd(x); c[j] = y + m * (.0015 + lift * f32(j) / 6.); ups[j] = m; x = y + normalize(f - m * dot(f, m)) * (L / 6.); }
  let a = max(iv - 1, 0); let w = select(select(L * .33, L * .13, hack), 0., bare);
  RESTW[id.x] = feather(c[iv], normalize(c[iv + 1] - c[a]), ups[iv], u, f32(iv) / 6., w, select(3.2, 1.5, hack), .28, r.w);
}
@compute @workgroup_size(64) fn hull(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${P.hull.verts}u) { return; } let q = f32(id.x / 49u) / 96. * 8.98 - .99; let x = surface(q, f32(id.x % 49u) / 48. * 2. * PI); let n = sn(x); RESTW[${P.hull.at}u + id.x] = Vx(vec4f(x - n * mix(.0065, .0035, ss(4., 6., q)), 0.), vec4f(n, 0.));
}
fn billAt(v: f32, a: f32, lower: bool) -> vec3f {
  let x = mix(-.215, select(-.342, -.326, lower), v); let mid = .4395 - .004 * v - select(.013 * pow(v, 4.), 0., lower);
  let hU = .0235 * pow(max(0., 1. - pow(v, 2.6)), .62); let hL = .0145 * pow(max(0., 1. - pow(v, 1.9)), .7); let w = .0165 * pow(max(0., 1. - pow(v, 1.7)), .75) + .0004; let s = sin(a);
  return vec3f(x, select(mid + select(s * .0012, s * hU, s > 0.), mid - .0008 + select(s * .001, s * hL, s < 0.), lower), cos(a) * w);
}
fn eyeAt(s: f32) -> vec3f { var z = .06; for (var i = 0; i < 120; i++) { if (sd(vec3f(-.205, .453, z)) <= 0.) { break; } z -= .0005; } return vec3f(-.205, .453, s * (z + .0012)); }
@compute @workgroup_size(64) fn head(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i < ${P.bill.verts}u) {
    let lower = i >= ${P.bill.per}u; let g = i % ${P.bill.per}u; let v = f32(g / 25u) / 29.; let a = f32(g % 25u) / 24. * 2. * PI; let p = billAt(v, a, lower);
    var n = cross(billAt(min(v + .01, .995), a, lower) - billAt(max(v - .01, 0.), a, lower), billAt(min(v, .99), a + .05, lower) - billAt(min(v, .99), a - .05, lower)); n = normalize(n + vec3f(1e-9)); if (dot(n, vec3f(0., sin(a), cos(a))) < 0.) { n = -n; }
    RESTW[${P.bill.at}u + i] = Vx(vec4f(p, 0.), vec4f(n, v + ${M.bill * 4}.)); }
  if (i < ${P.eye.verts}u) { let s = select(1., -1., i < ${P.eye.per}u); let g = i % ${P.eye.per}u; let a = f32(g % 25u) / 24. * 2. * PI; let b = f32(g / 25u) / 12. * PI; let n = vec3f(sin(b) * cos(a), cos(b), sin(b) * sin(a)); RESTW[${P.eye.at}u + i] = Vx(vec4f(eyeAt(s) + n * .008, 0.), vec4f(n, ${M.eye * 4}.)); }
  if (i < ${P.bristle.verts}u) {
    let k = i / 25u; let g = i % 25u; let s = select(1., -1., (k & 1u) == 0u); seed(k, 11u); let q = rnd(); let a = rnd(); let v = f32(g / 5u) / 4.; let c = vec3f(-.212 - .004 * q - .034 * v, .4420 + .0205 * a - .002 * v + .001 * q, s * (.0185 - .0125 * a * a - .0035 * v));
    RESTW[${P.bristle.at}u + i] = feather(c, vec3f(-1., 0., 0.), normalize(vec3f(0., .5, s)), f32(g % 5u) / 2. - 1., v, .0009, 2., .1, rnd()); }
}
// centre lines of the folded wing's feathers, laid on the flank
fn flank(x: f32, y: f32, off: f32, s: f32) -> vec3f {
  var z = 0.; for (var q = .13; q > 0.; q -= .002) { if (sd(vec3f(x, y, q)) < 0.) { z = q; break; } } let yc = mix(.27, .09, clamp((x + .08) / .44, 0., 1.)); return vec3f(x, y, s * (max(z * .985, mix(.094, .020, ss(-.02, .34, x)) - 1.6 * (y - yc) * (y - yc)) + .006 + off));
}
@compute @workgroup_size(64) fn fold(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${2 * 85 * 14}u) { return; } let f = id.x / 14u; let v = f32(id.x % 14u) / 13.; let s = select(1., -1., f < 85u); let i = f % 85u; var a: vec4f; var o: vec2f;   // a: root and tip; o: bow and height above the skin
  if (i < 9u) { let q = f32(i) / 8.; a = vec4f(.03 + .05 * q, .215 + .012 * q, .235 + .150 * q, .102 - .012 * q); o = vec2f(.012, .001 + .00072 * f32(8u - i)); }
  else if (i < 20u) { let n = f32(i - 9u); let q = n / 10.; a = vec4f(-.045 + .10 * q, .215 + .045 * q, .095 + .165 * q, .142 + .012 * q - .010 * q * q); o = vec2f(.010, .009 + .0009 * n); }
  else if (i < 33u) { let n = f32(i - 20u); let q = n / 12.; a = vec4f(-.075 + .10 * q, .225 + .065 * q, .012 + .135 * q, .176 + .045 * q); o = vec2f(.006, .0195 + .0005 * n); }
  else { let k = (i - 33u) / 13u; let n = f32((i - 33u) % 13u); let q = n / 12. + f32(k & 1u) * .04; let b = f32(k) * .020; a = vec4f(-.092 + .10 * q + b * .1, .236 + .066 * q + b, -.035 + .115 * q + b * .1, .208 + .056 * q + b); o = vec2f(.003, .0225 - .0035 * f32(k) + .0004 * n); }
  FOLDW[id.x] = vec4f(flank(mix(a.x, a.z, v), mix(a.y, a.w, v) + o.x * 4. * v * (1. - v), o.y + .002 * v, s), 0.);
}`;

// ---- the flight: a pose from the time alone
export const flyPass = /* wgsl */`
fn at(x: f32, n: i32, k: array<vec2f, 8>, smoothly: bool) -> f32 {
  var q = k; if (x <= q[0].x) { return q[0].y; }
  for (var i = 0; i < n - 1; i++) { if (x < q[i + 1].x) { let t = (x - q[i].x) / (q[i + 1].x - q[i].x); return mix(q[i].y, q[i + 1].y, select(t, t * t * (3. - 2. * t), smoothly)); } }
  return q[n - 1].y;
}
const NO = vec2f(0.);
fn heading(x: f32) -> f32 { return mix(-PI / 2. + YAW0, -.19, ss(.04, G.turn, x)); }
fn glance(i: f32) -> vec2f { let k = i32(i); if (k < 1) { return NO; } return vec2f(hs(vec3i(k, 5, 1)) - .42, hs(vec3i(k, 9, 2)) - .5) * vec2f(1.5, .35); }
@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let t = G.flight + (f32(id.x) + .5) / G.sub * G.shutter; let g = max(0., t - 1.);
  var u = clamp((t - .82) / .18, 0., 1.); u *= u; let cr = ss(.40, .78, t); let fwd = rot(vec3f(-1., 0., 0.), YAW0);
  // crouch, then push: the feet stay behind while the body travels forward
  var p = rot(PIV, YAW0) + vec3f(0., -.060 * cr + .030 * u, 0.) + fwd * (.040 * cr + .125 * u); let n = i32(g / .004);
  for (var i = 0; i <= n; i++) {               // drop off the edge, swoop, climb
    let x = f32(i) * .004; let h = select(.004, g - f32(n) * .004, i == n); let a = heading(x);
    let v = at(x, 5, array(vec2f(0., 1.4), vec2f(.35, 2.9), vec2f(.9, 4.6), vec2f(1.6, 6.), vec2f(3., 7.2), NO, NO, NO), false);
    let y = at(x, 8, array(vec2f(0., .33), vec2f(.14, -.35), vec2f(.38, -1.15), vec2f(.60, -1.05), vec2f(.95, .05), vec2f(1.4, 1.), vec2f(2.2, 1.25), vec2f(4., .9)), false);
    p += vec3f(sin(a) * v, y, cos(a) * v) * h;
  }
  let s = max(0., t - .97); let ph = select(.75 / .235 + (s - .75) / .275, s / .235, s < .75); let c = cos(2. * PI * ph); let w = sin(2. * PI * ph); let amp = mix(43., 39., ss(0., 1., s)); let mid = mix(22., 9., ss(.25, 1.2, s));
  let op = ss(.62, .97, t); let fr = fract(ph); let rise = select(0., sin(PI * (fr - .5) * 2.), fr > .5); let on = ss(0., .06, s);
  p.y += -.018 * (c - 1.) * on * ss(0., .3, s) + .0012 * sin(G.idle * 2.1) * (1. - cr);
  let turnRate = (heading(g + .05) - heading(max(0., g - .05))) / select(.1, .05 + g, g < .05);
  let pit = at(t, 8, array(vec2f(.40, 0.), vec2f(.78, -15.), vec2f(1., -25.), vec2f(1.38, -41.), vec2f(1.65, -34.), vec2f(2.2, -9.), vec2f(2.9, -13.), vec2f(4., -18.)), true);
  let nk = at(t, 4, array(vec2f(.40, 0.), vec2f(.80, -8.), vec2f(1.05, -16.), vec2f(2., -20.), NO, NO, NO, NO), true); let level = at(t, 3, array(vec2f(.8, .92), vec2f(1.3, .80), vec2f(2., 1.), NO, NO, NO, NO, NO), true);
  // while it waits, the head jumps from one thing to the next, as a bird's does
  let beat = G.idle / 1.7; let look = mix(glance(floor(beat)), glance(floor(beat) + 1.), ss(.80, .90, fract(beat))) * (1. - ss(.15, .45, t)) * G.look;
  var P: Pose; P.pos = vec4f(p, heading(g) + PI / 2.);
  P.a = vec4f(rad(pit), clamp(turnRate * .55, -.7, .7) * ss(.05, .3, g), rad(nk), rad(-(pit + nk) * level) + look.y);
  P.b = vec4f(ss(.58, .86, t), op * (1. - .5 * rise * on), mix(-62., mid + amp * select(1., c, s > 0.), op), (-17. * w - 3.) * on);
  P.c = vec4f(w * on * select(.55, 1., w > 0.), .15 * cr + at(t, 5, array(vec2f(.85, 0.), vec2f(1.05, .6), vec2f(1.4, .3), vec2f(1.9, .9), vec2f(2.7, .3), NO, NO, NO), true), ss(.03, .32, g), look.x);
  PW[id.x] = P;
}`;

export const posePass = P => /* wgsl */`
@compute @workgroup_size(64) fn body(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= ${P.rest}u) { return; } let P = poses[K.i]; let v = RESTR[i]; var p = v.p.xyz; var m = v.n.xyz;
  let s = dot(p - vec3f(-.07, .30, 0.), vec3f(-.6, .8, 0.)); let a = P.a.z * ss(0., .11, s); let b = P.a.w * ss(.11, .165, s); let y = P.c.w * ss(.03, .165, s); let hp = vec3f(-.165, .42, 0.); let np = vec3f(-.085, .32, 0.);
  p = rot(rz(p - hp, b), y) + hp; m = rot(rz(m, b), y); p = rz(p - np, a) + np; m = rz(m, a); VW[i] = Vx(vec4f(toW(p, P), v.p.w), vec4f(rigid(m, P), v.n.w));
}
struct Arm { e: f32, tw: f32, sa: vec3f, n: vec3f, sh: vec3f, el: vec3f, wr: vec3f, tp: vec3f };
var<private> A: Arm; var<private> bend: f32;
fn dirn(deg: f32, tw: f32) -> vec3f { let f = FW * cos(tw) + A.n * sin(tw); let a = rad(deg); return A.sa * cos(a) + f * sin(a); }
fn setArm(P: Pose, sz: f32) {
  let ph = rad(P.b.z); let side = vec3f(0., 0., sz); A.e = P.b.y; A.tw = rad(P.b.w); bend = P.c.x; A.sa = side * cos(ph) + UP * sin(ph); A.n = UP * cos(ph) - side * sin(ph);
  A.sh = vec3f(-.050, .312, sz * .050); A.el = A.sh + dirn(mix(-85., -22., A.e), A.tw * .3) * .095; A.wr = A.el + dirn(mix(78., 24., A.e), A.tw * .6) * .125; A.tp = A.wr + dirn(mix(-86., -10., A.e), A.tw) * .095;
}
fn bone(q: f32) -> vec3f { var L = q * .315; if (L < .095) { return mix(A.tp, A.wr, L / .095); } L -= .095; if (L < .125) { return mix(A.wr, A.el, L / .125); } return mix(A.el, A.sh, clamp((L - .125) / .095, 0., 1.)); }
fn fan(q: f32) -> f32 { return mix(-90., select(mix(-74., -97., (q - .30) / .7), mix(-16., -74., q / .30), q < .30), .15 + .85 * A.e); }   // direction a feather points, from wingtip to shoulder
fn quill(q: f32, L: f32, off: f32, ahead: f32, v: f32) -> vec3f { let sp = 1. - q; return bone(q) + dirn(90., A.tw) * ahead + A.n * off + dirn(fan(q), A.tw * (1.15 - q)) * (L * v) + A.n * (bend * L * v * v * (.25 + .75 * sp) * .55 - .10 * L * v * v * (1. - .7 * sp)); }
var<private> lies: vec4f;                      // the body's normal where a point was moved, and how much it counts
fn clear(p: vec3f, sz: f32, b: f32) -> vec3f {   // keep every point of the wing outside the body, in the order the layers had
  lies = vec4f(0.); if (b <= 0.) { return p; } var q = vec3f(p.xy, sz * max(p.z * sz, .02)); let d = sd(q);
  if (d < .03) { let g = sn(q); let n = normalize(vec3f(g.xy, sz * max(g.z * sz, .25))); q += n * ((.004 + .0045 * log(1. + exp(min((d - .004) / .0045, 30.))) - d) / max(.4, dot(n, g))); lies = vec4f(n, ss(.002, .015, distance(p, q)) * ss(0., .10, b)); } return mix(p, q, ss(0., .10, b));
}
@compute @workgroup_size(64) fn wing(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= ${P.wing.verts}u) { return; } let P = poses[K.i]; let f = i / 98u; let g = i % 98u; let u = f32(g % 7u) / 3. - 1.; let k = i32(g / 7u); let v = f32(k) / 13.; let b = P.b.x;
  let under = f >= 170u; var j = f % 85u; var sz = select(1., -1., f < 85u); if (under) { j = (f - 170u) % 52u + 20u; sz = select(1., -1., f < 222u); } setArm(P, sz);
  var q: f32; var L: f32; var off: f32; var ahead = 0.; var w: f32; var w0: f32; var tip: f32; var tip0: f32; let LL = array<f32, 5>(.105, .075, .056, .042, .032);
  if (j < 9u) { let c = f32(j) / 8.; q = .29 * (1. - c); L = .255 + .115 * sin(clamp(c * 1.12, 0., 1.) * PI * .62) - .06 * ss(.85, 1., c); off = -.0032 * (1. - c); w = .0195; tip = 5.; w0 = .0125; tip0 = 7.; }
  else if (j < 20u) { let c = f32(j - 9u) / 10.; q = .30 + .68 * c; L = mix(.215, .17, c); off = .002 + .004 * c; w = .0205; tip = 6.; w0 = .0165; tip0 = 6.; }
  else {
    let row = (j - 20u) / 13u; let c = f32((j - 20u) % 13u) / 12.; let r = f32(row); q = .02 + .96 * c; L = LL[row]; tip = 3.4; tip0 = select(3.4, 4., row == 0u); w = select(.0165, .0175, row == 0u); w0 = select(.0105, .0135, row == 0u); if (sz > 0. && row > 1u) { w0 = 0.; }
    if (under) { L *= 1.1; off = -.006 - .0018 * r; ahead = .002 + .003 * r; } else { if (q < .1) { L *= .85; } off = .006 + .0022 * r + .0024 * c; ahead = .003 + .0035 * r; }
  }
  let t1 = normalize(quill(q, L, off, ahead, f32(min(k + 1, 13)) / 13.) - quill(q, L, off, ahead, f32(max(k - 1, 0)) / 13.)); var c = quill(q, L, off, ahead, v); var x: Vx; let idn = hs(vec3i(i32(f), 3, 7));
  if (under) { x = feather(c, t1, -A.n, u, v, .0170 * b, 3.4, .16, idn); }
  else {
    let o = f * 14u; let c0 = foldR[o + u32(k)].xyz; let a0 = foldR[o + u32(max(k - 1, 0))].xyz; let a1 = foldR[o + u32(min(k + 1, 13))].xyz; c = mix(c0, c, b);
    let d = mix(a1 - a0, quill(q, L, off, ahead, f32(min(k + 1, 13)) / 13.) - quill(q, L, off, ahead, f32(max(k - 1, 0)) / 13.), b);
    let up = normalize(mix(normalize(vec3f(.1, .35, sz)), normalize(A.n - t1 * dot(A.n, t1)), b)); x = feather(c, normalize(d), up, u, v, mix(w0, w, b), mix(tip0, tip, b), .16, idn);
  }
  let at = clear(x.p.xyz, sz, b); let m = normalize(mix(select(x.n.xyz, -x.n.xyz, dot(x.n.xyz, lies.xyz) < 0.), lies.xyz, lies.w));
  VW[${P.wing.at}u + i] = Vx(vec4f(toW(at, P), x.p.w), vec4f(rigid(m, P), x.n.w));
}
@compute @workgroup_size(64) fn armTail(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let P = poses[K.i];
  if (i < ${P.arm.verts}u) {
    let sz = select(1., -1., i < ${P.arm.per}u); let g = i % ${P.arm.per}u; let v = f32(g / 13u) / 12.; setArm(P, sz); let q = 1. - v; let r = mix(.018, .0035, pow(v, .8)) * P.b.x; let x = ring(bone(min(q + .08, 1.)), bone(max(q - .08, 0.)), bone(q), r, f32(g % 13u) / 12. * 2. * PI, v, 0.);
    VW[${P.arm.at}u + i] = Vx(vec4f(toW(x.p.xyz, P), 0.), vec4f(rigid(x.n.xyz, P), 0.)); }
  if (i < ${P.tail.verts}u) {
    let f = i / 84u; let g = i % 84u; let s = select(-1., 1., (f & 1u) == 1u); let q = f32(f / 2u) / 5.; let v = f32(g / 7u) / 11.; let e = .08;
    let z = array<f32, 2>(.004 + .046 * q * (.35 + .65 * v) * (1. + 2.6 * P.c.y * v), .004 + .046 * q * (.35 + .65 * (v + e)) * (1. + 2.6 * P.c.y * (v + e)));
    let a = vec3f(mix(.17, .455 - .05 * q, v), mix(.162, .028 + .012 * q, v) - .00792 * q, s * z[0]); let b = vec3f(mix(.17, .455 - .05 * q, v + e), mix(.162, .028 + .012 * q, v + e) - .00792 * q, s * z[1]);
    let x = feather(a, normalize(b - a), normalize(vec3f(.42, .9, s * .25 * q)), f32(g % 7u) / 3. - 1., v, .021 * (1. + .25 * P.c.y), 7., .1, hs(vec3i(i32(f), 8, 1))); VW[${P.tail.at}u + i] = Vx(vec4f(toW(x.p.xyz, P), x.p.w), vec4f(rigid(x.n.xyz, P), x.n.w)); }
}
struct Leg { hip: vec3f, an: vec3f, ft: vec3f, tf: vec3f, ts: vec3f, tu: vec3f, air: f32 };
fn leg(P: Pose, s: f32) -> Leg {               // hip and foot are known, the ankle follows; the foot leaves the rock when the leg is straight
  let lz = s * .036; let hip = toW(vec3f(.035, .17, lz), P); let bk = normalize(rigid(-FW, P)); let dn = normalize(rigid(-UP, P)); let la = .120; let lb = .052;
  var ft = mix(rot(vec3f(s * .02, .010, lz), YAW0), hip + bk * .125 + dn * .045, P.c.z); let d = normalize(ft - hip); let l = clamp(length(ft - hip), .075, la + lb - .001); ft = hip + d * l;
  let ca = clamp((la * la + l * l - lb * lb) / (2. * la * l), -1., 1.); var pd = normalize(bk - d * dot(bk, d)); if (P.c.z > .5) { pd = normalize(dn - d * dot(dn, d)); }
  let an = hip + d * (la * ca) + pd * (la * sqrt(1. - ca * ca)); let sh = normalize(ft - an); let air = ss(0., .4, P.c.z); let tf = normalize(mix(rot(vec3f(-1., 0., 0.), YAW0), sh, air * .85));
  let ts = normalize(cross(tf, select(vec3f(0., 1., 0.), vec3f(1., 0., 0.), abs(tf.y) > .9))); var tu = normalize(cross(ts, tf)); if (tu.y < 0.) { tu = -tu; } return Leg(hip, an, ft, tf, ts, tu, air);
}
fn toe(l: Leg, t: u32, v: f32) -> vec3f {
  let a = select((f32(t) - 1.) * .42 * (1. - .6 * l.air), PI * (1. - .75 * l.air), t == 3u); let len = array<f32, 4>(.042, .052, .042, .034)[t];
  return l.ft + (l.tf * cos(a) + l.ts * sin(a)) * (len * v) + l.tu * (.00525 * sin(v * PI) - .003 - max(0., v - .75) * .05 - l.air * .014 * v * v);
}
@compute @workgroup_size(64) fn legs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let P = poses[K.i];
  if (i < ${P.thigh.verts}u) {
    let f = i / 42u; let g = i % 42u; let l = leg(P, select(1., -1., f < 170u)); seed(f, 21u); let ax = normalize(l.an - l.hip); let sx = normalize(cross(ax, vec3f(.3, .1, .9))); let sy = cross(ax, sx);
    let a = rnd() * 2. * PI; let q = rnd() * .85; let n = sx * cos(a) + sy * sin(a); let v = f32(g / 7u) / 5.; let c = mix(l.hip, l.an, q) + n * (mix(.031, .009, q) + .002 - .008 * v) + ax * (.034 * v);
    VW[${P.thigh.at}u + i] = feather(c, normalize(ax * .034 - n * .008), n, f32(g % 7u) / 3. - 1., v, .0065, 2.5, .2, rnd()); }
  if (i < ${P.tube.verts}u) {
    let f = i / 312u; let g = i % 312u; let l = leg(P, select(1., -1., f < 6u)); let e = f % 6u; let v = f32(g / 13u) / 23.; let th = f32(g % 13u) / 12. * 2. * PI; let odd = f32((g / 13u) & 1u); var x: Vx;
    if (e == 0u) { x = ring(l.hip, l.an, mix(l.hip, l.an, v), select(mix(.022, .009, v * 2. - 1.), mix(.03, .022, v * 2.), v < .5), th, v, 0.); }
    else if (e == 1u) { let top = l.an - normalize(l.ft - l.an) * .01; x = ring(top, l.ft, mix(top, l.ft, v), .0054 + .0007 * odd + .0015 * ss(.8, 1., v), th, v, ${M.leg}.); }
    else { let t = e - 2u; x = ring(toe(l, t, max(0., v - .04)), toe(l, t, min(1., v + .04)), toe(l, t, v), select(.0042 * pow(max(0., 1. - (v - .76) / .25), .7) + .0003, .0052 + .0008 * odd, v < .76), th, v, ${M.leg}.); }
    VW[${P.tube.at}u + i] = x; }
}`;

export const sunUse = /* wgsl */`
const SR = .72;                                // half-width of the shadow map, metres
fn sunView(p: vec3f, c: vec3f) -> vec3f { let r = normalize(cross(vec3f(0., 1., 0.), G.S)); let u = cross(G.S, r); let d = p - c; return vec3f(dot(d, r) / SR, dot(d, u) / SR, .5 - dot(d, G.S) / 3.); }
`;
export const shadowUse = /* wgsl */`
fn birdShadow(p: vec3f, c: vec3f, bias: f32) -> f32 {
  let q = sunView(p, c); if (abs(q.x) > .98 || abs(q.y) > .98) { return 1.; } let uv = vec2f(q.x * .5 + .5, .5 - q.y * .5); let z = min(q.z, .999) - bias; var s = 0.;
  for (var i = 0; i < 8; i++) { let a = f32(i) * 2.399963 + .4; let r = sqrt((f32(i) + .5) / 8.) * 1.5 / 2048.; s += textureSampleCompareLevel(sunMap, cmp, uv + vec2f(cos(a), sin(a)) * r, z); } return s / 8.;
}`;
export const shadowDraw = /* wgsl */`
@vertex fn vs(@location(0) p: vec4f, @location(1) n: vec4f) -> @builtin(position) vec4f { return vec4f(sunView(p.xyz, poses[K.i].pos.xyz), 1.); }`;

export const birdDraw = /* wgsl */`
struct BV { @builtin(position) c: vec4f, @location(0) @interpolate(perspective, centroid) p: vec3f, @location(1) @interpolate(perspective, centroid) n: vec3f, @location(2) @interpolate(perspective, centroid) uv: vec2f };
@vertex fn vs(@location(0) p: vec4f, @location(1) n: vec4f) -> BV { return BV(project(p.xyz), p.xyz, n.xyz, vec2f(p.w, n.w)); }
fn irr(n: vec3f) -> vec3f { return textureSampleLevel(irrT, lin, vec2f(atan2(n.x, n.z) / (2. * PI) + .5 + .5 / 64., (asin(clamp(n.y, -1., 1.)) / PI + .5) * 31. / 32. + .5 / 32.), 0.).rgb; }
@fragment fn fs(v: BV) -> @location(0) vec4f {
  let q = vec2i(v.c.xy) * 2; let far = dot(v.p - G.eye, G.f);
  if (textureLoad(rockA, q, 0).a > 0. && textureLoad(rockD, q, 0).r < far - .001) { discard; }      // behind the rock
  let mat = floor((v.uv.y + .5) / 4.); let y = v.uv.y - 4. * mat; let id = floor((v.uv.x + 2.) / 4.); let u = v.uv.x - 4. * id; let rid = id / 63.; let d = normalize(v.p - G.eye); var n = normalize(v.n);
  let phase = (y * 46. - abs(u) * 9.) * 5.65; let px = fwidth(phase); var flat = normalize(cross(dpdx(v.p), dpdy(v.p))); if (dot(flat, d) > 0.) { flat = -flat; } if (dot(n, flat) < 0.) { n = -n; }
  var al = vec3f(.006); var f0 = vec3f(.012); var ro = .5; var ao = .6; let fea = mat < 1.5;      // skin counts as plumage: only glimpses of it show
  if (mat > .5 && fea) {
    n = normalize(n + normalize(cross(n, vec3f(.8, -.5, 0.))) * (sin(phase) * .05 * sign(u) * clamp(1.5 - px * .6, 0., 1.)));
    al = vec3f(.011, .010, .0095) * (.7 + .7 * rid) + .012 * step(abs(u), .05) * clamp(1.5 - px * .6, 0., 1.);
    f0 = (mix(vec3f(.066, .046, .082), vec3f(.046, .058, .066), ss(.25, .8, abs(dot(n, d)) + .3 * (rid - .5))) * .42 + .012) * (1. - .65 * ss(.72, 1., max(abs(u), y))) * (.75 + .5 * rid); ro = .33 + .14 * rid;
    ao = mix(.45, 1., ss(0., .55, y)) * mix(1., .78, ss(.55, 1., abs(u)));
  } else if (!fea) { ao = 1.; }
  if (mat > 1.5 && mat < 2.5) { al = vec3f(.018, .018, .020); ro = .34; f0 = vec3f(.05); } else if (mat > 2.5 && mat < 3.5) { al = vec3f(.010, .005, .003); ro = .08; f0 = vec3f(.07); } else if (mat > 3.5) { al = vec3f(.02); ro = .42; f0 = vec3f(.05); }
  if (dot(n, d) > -.02) { n = normalize(n - d * (dot(n, d) + .02)); }
  let P = poses[K.i].pos.xyz; let nv = max(.02, -dot(n, d)); let nl = dot(n, G.S); var c = vec3f(0.);
  if (nl > 0. && dot(flat, G.S) > 0.) {
    var sh = birdShadow(v.p + flat * .0008, P, .00015); if (v.p.y < .32 && sh > 0. && onRock(v.p.xz)) { sh *= rockSun(v.p); }
    let hh = normalize(G.S - d); let nh = max(0., dot(n, hh)); let a2 = ro * ro * ro * ro; let e = nh * nh * (a2 - 1.) + 1.; let D = a2 / (PI * e * e); let k = ro * ro / 2.; let g = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k) * 4.);
    c += L.sun.rgb * nl * sh * (al / PI + (f0 + (1. - f0) * (pow(1. - max(0., dot(hh, G.S)), 5.) * select(1., .25, fea))) * min(D * g, 40.));
  }
  // sky, seen in the feather's gloss and as soft light; darker underneath, near the rock and deep between feathers
  let graze = select(1., ss(0., .3, dot(flat, G.S)), fea); c *= graze;
  let fr = f0 + (max(vec3f(1. - ro), f0) - f0) * (pow(1. - nv, 5.) * select(1., .35, fea)); let r = reflect(d, n); let t = normalize(cross(r, vec3f(.2, 1., .1))); let b = cross(r, t); var e = vec3f(0.); let w = ro * ro * 1.6;
  for (var i = 0; i < 5; i++) { let a = f32(i) * 1.2566; e += min(envL(normalize(r + (t * cos(a) + b * sin(a)) * w * select(.5, 1., (i & 1) == 0))), vec3f(12.)); }
  let near = select(1., mix(.35, 1., ss(0., .16, v.p.y - .0)), onRock(v.p.xz) && v.p.y < .16); let body = mix(.55, 1., ss(-1., .2, dot(flat, normalize(v.p - P))));
  let clearSky = ss(-.05, select(.25, .6, fea), dot(r, flat));      // a glancing ray meets the next feather before it meets the sky
  c += (e / 5. * fr * clearSky + al * irr(n)) * ao * near * body;
  return vec4f(c, 1.);
}`;
