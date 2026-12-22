// WebGL2 renderer: a scattering sky, sea, mountains, a sea cliff, ravens and the lines they leave.
// World axes: x along the flight, y up (0 = the cliff's edge), z toward the first camera. Metres.
import { pose, VERTS, STRIDE, INDEX, MAP } from './bird.js';

const { sin, cos, exp, sqrt, max, min, PI, hypot, abs } = Math;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;

// ---- sky: single scattering through Rayleigh, haze and ozone, solved on the CPU into a small table ----
const RE = 6360e3, RA = 6425e3;
// How each world looks. BR gas scattering, BM haze scattering, BE haze extinction, BO ozone (all per metre, for red, green, blue); hM height scale of the haze.
// Mars: dust takes the blue out of the sky but throws blue light forward, so the glow around its low sun is blue. Titan: thick orange haze.
export const LOOKS = {
  earth: { BR: [5.8e-6, 13.5e-6, 33.1e-6], BO: [0.65e-6, 1.881e-6, 0.085e-6], BM: [5.5e-6, 5.5e-6, 5.5e-6], BE: [6.05e-6, 6.05e-6, 6.05e-6], hM: 1100, again: .085, tint: [.24, .62, 1.20], gain: [1, 1], stars: 1, ring: [.86, .92, 1],
    u: { uDry: 0, uWave: 1, uFlow: 1, uVis: 1, uSnow: 1, uDisc: 1, uDeep: [.006, .020, .026], uRockA: [.070, .072, .078], uRockB: [.170, .163, .158], uTop: [.78, .82, .90], uNear: [1, 1, 1], uAway: [1, 1, 1], uAmb: [.82, .98, 1.22] } },
  titan: { BR: [.1e-6, .1e-6, .1e-6], BO: [0, 0, 0], BM: [1.35e-5, 1.12e-5, .70e-5], BE: [1.45e-5, 2.2e-5, 3.6e-5], hM: 14000, again: .30, tint: [1.20, .54, .14], gain: [.62, .27], stars: 0, ring: [.90, .66, .36],
    u: { uDry: 0, uWave: .42, uFlow: .55, uVis: .22, uSnow: .45, uDisc: .3, uDeep: [.010, .007, .004], uRockA: [.060, .040, .023], uRockB: [.130, .088, .050], uTop: [.33, .23, .125], uNear: [1.05, .74, .40], uAway: [1.05, .86, .6], uAmb: [1.05, 1, .92] } },
  mars: { BR: [.12e-6, .3e-6, .7e-6], BO: [0, 0, 0], BM: [.86e-5, .80e-5, .66e-5], BE: [.90e-5, .97e-5, 1.10e-5], hM: 11000, again: .12, tint: [1.10, .66, .38], gain: [.80, .25], stars: .8, ring: [.62, .36, .22],
    u: { uDry: 1, uWave: 1, uFlow: 0, uVis: .7, uSnow: .7, uDisc: .44, uDeep: [0, 0, 0], uRockA: [.085, .038, .021], uRockB: [.210, .100, .054], uTop: [.40, .205, .110], uNear: [.26, .46, .80], uAway: [1.22, .86, .56], uAmb: [1.06, 1, .94] } } };
export const LW = 48, LH = 40;
const density = (h, hM) => [exp(-h / 8000), exp(-h / hM), max(0, 1 - abs(h - 25000) / 15000)];
function depth(px, py, dx, dy, dz, n, hM) {                                     // optical depth to space; null when the ground is in the way
  const r2 = px * px + py * py, b = px * dx + py * dy, cg = r2 - RE * RE, dg = b * b - cg;
  if (b < 0 && dg > 0) return null;
  const L = -b + sqrt(b * b - (r2 - RA * RA)), ds = L / n; let R = 0, M = 0, O = 0;
  for (let i = 0; i < n; i++) { const t = (i + .5) * ds, h = max(0, hypot(px + dx * t, py + dy * t, dz * t) - RE), d = density(h, hM); R += d[0] * ds; M += d[1] * ds; O += d[2] * ds; }
  return [R, M, O];
}
export class Sky {
  constructor() { this.R = new Float32Array(LW * LH * 4); this.M = new Float32Array(LW * LH * 4); this.nR = this.R.slice(); this.nM = this.M.slice(); this.row = 0; this.el = null; this.target = 0; this.look = LOOKS.earth; }
  // one row of the table: v = sqrt(elevation), u = azimuth from the sun
  solveRow(j, el) {
    const { BR, BO, BM, BE, hM, again, tint } = this.look, se = sin(el), ce = cos(el), v = j / (LH - 1), e = v * v * PI / 2 + 0.002, N = 18;
    for (let i = 0; i < LW; i++) { const az = i / (LW - 1) * PI, dx = cos(e) * cos(az), dz = cos(e) * sin(az), dy = sin(e), h0 = 40, py = RE + h0;
      const b = py * dy, L = -b + sqrt(b * b - (py * py - RA * RA)); let oR = 0, oM = 0, oO = 0, r = [0, 0, 0], m = [0, 0, 0], tp = 0;
      for (let k = 0; k < N; k++) { const q = (k + 1) / N, t1 = L * q * q, ds = t1 - tp, t = tp + ds / 2; tp = t1; const x = dx * t, y = py + dy * t, z = dz * t, h = max(0, hypot(x, y, z) - RE), d = density(h, hM);
        oR += d[0] * ds; oM += d[1] * ds; oO += d[2] * ds;
        // rotate so the sun direction lies in the plane depth() expects
        const R0 = hypot(x, y, z), mu = (x * ce + y * se) / R0, sd = depth(0, R0, sqrt(max(0, 1 - mu * mu)), mu, 0, 7, hM);
        const multi = again * clamp((el / (PI / 180) + 7) / 7, 0.05, 1);
        for (let c = 0; c < 3; c++) { const view = BR[c] * (oR - d[0] * ds / 2) + BE[c] * (oM - d[1] * ds / 2) + BO[c] * oO, T = exp(-view);
          const S = sd ? exp(-(BR[c] * sd[0] + BE[c] * sd[1] + BO[c] * sd[2])) : 0;
          r[c] += T * BR[c] * d[0] * ds * S; m[c] += T * BM[c] * d[1] * ds * S;
          r[c] += T * (BR[c] * d[0] + BM[c] * 0.4 * d[1]) * ds * multi * exp(-BO[c] * 2.2e4 * 2) * tint[c] * exp(-max(0, -el) * 26); } }
      const o = (j * LW + i) * 4; for (let c = 0; c < 3; c++) { this.nR[o + c] = r[c] * 20; this.nM[o + c] = m[c] * 20; } }
  }
  // spreads the work over frames; returns true when a fresh table is ready
  update(el, rows = 4) {
    if (this.el === null) { for (let j = 0; j < LH; j++) this.solveRow(j, el); this.swap(el); return true; }
    if (this.row === 0) { if (abs(el - this.el) < 2e-4) return false; this.target = el; }
    for (let k = 0; k < rows && this.row < LH; k++) this.solveRow(this.row++, this.target);
    if (this.row >= LH) { this.row = 0; this.swap(this.target); return true; }
    return false;
  }
  swap(el) { [this.R, this.nR] = [this.nR, this.R]; [this.M, this.nM] = [this.nM, this.M]; this.el = el;
    const { BR, BO, BE, hM } = this.look, d = depth(0, RE + 40, cos(el), sin(el), 0, 24, hM), vis = clamp((el / (PI / 180) + 0.35) / 0.7, 0, 1);
    this.sun = d && vis > 0 ? BR.map((b, c) => vis * 20 * exp(-(b * d[0] + BE[c] * d[1] + BO[c] * d[2]))) : [0, 0, 0];
    let l = 0, w = 0; for (let j = 0; j < LH * 0.45; j++) for (let i = 0; i < LW; i++) { const o = (j * LW + i) * 4, k = i < LW / 2 ? 1 : 0.5; l += k * (this.R[o] * .21 + this.R[o + 1] * .72 + this.R[o + 2] * .07) * 0.06; w += k; }
    this.lum = l / w; const [g0, g1] = this.look.gain; this.exposure = mix(g0, g1, clamp((el + .078) / .13, 0, 1)) * 0.16 / Math.pow(this.lum + 1e-5, 0.86); }
}

const SKYLIB = `
uniform sampler2D uR, uM; uniform vec3 uSun, uSunCol, uNear, uAway, uRockA, uRockB, uTop; uniform float uTime, uSnow, uDry;
const float PI = 3.14159265;
vec2 skyUV(vec3 d){ vec2 h = normalize(d.xz + 1e-6), s = normalize(uSun.xz); float az = acos(clamp(dot(h, s), -1., 1.)) / PI, el = max(asin(clamp(d.y, -1., 1.)), 0.) ;
  return vec2((az * ${(LW - 1).toFixed(1)} + .5) / ${LW.toFixed(1)}, (sqrt(el / (PI * .5)) * ${(LH - 1).toFixed(1)} + .5) / ${LH.toFixed(1)}); }
vec3 skyAt(vec2 uv, float mu){ float g = .78, pr = 3. / (16. * PI) * (1. + mu * mu), pm = 3. / (8. * PI) * ((1. - g * g) * (1. + mu * mu)) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5));
  return texture(uR, uv).rgb * pr + texture(uM, uv).rgb * min(pm, 6.) * mix(uAway, uNear, smoothstep(.72, .985, mu)); }
vec3 sky(vec3 d){ return skyAt(skyUV(d), dot(normalize(d), uSun)); }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
vec3 vnd(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1)); return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx)); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; } return s; }
vec3 tone(vec3 c){ c = max(c, 0.); c = c * (c * 2.51 + .03) / (c * (c * 2.43 + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
`;

const FS_VERT = `#version 300 es
in vec2 p; out vec2 q; void main(){ q = p; gl_Position = vec4(p, 0.99999, 1.); }`;
const FS_FRAG = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform mat3 uCamR; uniform vec3 uCam; uniform vec2 uTan; uniform float uExp, uSea, uStars, uWave, uFlow, uVis, uDisc; uniform vec3 uDeep, uAmb;
${SKYLIB}
// three ranges of mountains around the fjord, lower where the sun comes up
float ridge(float a, float seed, float f){ float x = a * f + seed; float n = 0., w = .55; for (int i = 0; i < 6; i++) { n += w * (1. - abs(2. * vn(vec2(x, seed + float(i) * 3.7)) - 1.)); x = x * 2.07 + 3.1; w *= .47; } return n; }
vec3 range(vec3 col, vec3 d, float el, float az, float gap, float dist, float hgt, float seed, float f, float shift, float blur){
  float a = az + shift, h = (ridge(a, seed, f) - .32) * hgt * gap / dist; float px = max(fwidth(el) * .8 + 1e-5, blur);
  float cov = smoothstep(-px, px, h - el); if (cov <= 0.) return col;
  float rel = clamp(el / max(h, 1e-4), 0., 1.);
  // gullies run down the slope and break up toward the crest
  float down = el * dist / hgt; vec2 sp = vec2(a * f * 11. + .5 * vn(vec2(a * f * 6., down * 2.)), down * 1.3 + seed); vec3 n1 = vnd(sp * vec2(1.6, 2.)), n2 = vnd(sp * vec2(4.3, 5.) + 3.), n3 = vnd(sp * vec2(10.7, 9.) + 7.); float res = smoothstep(.004, .0004, blur) * smoothstep(.05, .008, fwidth(a) * f), relief = n1.y * .20 + n2.y * .20 + n3.y * .14 * res;
  float dh = (ridge(a + .004, seed, f) - ridge(a - .004, seed, f)) / .008 / f; vec3 toSun = uSun;
  vec2 hd = normalize(d.xz), tang = vec2(-hd.y, hd.x); float side = dot(tang, normalize(uSun.xz));
  float lit = clamp(.35 - side * (dh * .22 + relief * .9) - dot(hd, normalize(uSun.xz)) * .35, 0., 1.) ;
  float snow = smoothstep(.10, .34, rel * hgt / 1000. + .12 + .16 * (n1.x - .5) + .16 * (n2.x - .5) + .10 * (n3.x - .5) * res);
  vec3 amb = sky(vec3(-d.x * .3, .8, -d.z * .3)) * 2.6 * uAmb; vec3 alb = mix(uRockA * .52, uTop, snow * uSnow);
  vec3 c = alb * (amb * .55 + uSunCol * lit * .42 / PI);
  vec3 hz = sky(vec3(d.x, .012, d.z)); float T = exp(-dist / (52000. * uVis)) * (1. - .55 * exp(-el * dist / 110.));
  return mix(col, c * T + hz * (1. - T), cov); }
vec3 far(vec3 d, bool disc, float blur){
  vec3 c = sky(d); float el = d.y / length(d.xz), az = atan(d.x, -d.z), sa = atan(uSun.x, -uSun.z), da = abs(mod(az - sa + PI, 2. * PI) - PI);
  if (disc) { float m = dot(d, uSun); c += uSunCol * (smoothstep(1. - .000045 * uDisc, 1. - .000025 * uDisc, m) * 26. + .22 * pow(max(m, 0.), 3000.) + .010 * pow(max(m, 0.), 220.));
    if (uStars > .001 && d.y > 0.) { vec2 s = vec2(az * 60. , asin(d.y) * 60.); vec2 id = floor(s); float h = hash(id); if (h > .955) { vec2 f = fract(s) - .5 - (vec2(hash(id + 3.), hash(id + 9.)) - .5) * .6; float b = (h - .955) / .045; c += uStars * vec3(.8, .9, 1.) * exp(-dot(f, f) * 900.) * b * b * b * smoothstep(.02, .3, d.y) * (.8 + .2 * sin(uTime * 3. + h * 900.)); } } }
  if (el < .16) { float gap = mix(.16, 1., smoothstep(.10, .75, da)), gap2 = mix(.42, 1., smoothstep(.05, .5, da));
    c = range(c, d, el, az, gap2, 21000., 1500., 3.3, 5., uCam.x / 21000., blur); c = range(c, d, el, az, gap, 9500., 1050., 11.7, 3.6, uCam.x / 9500., blur); c = range(c, d, el, az, gap * smoothstep(.5, 1.3, da), 4200., 520., 27.1, 2.7, uCam.x / 4200., blur); }
  return c; }
// dry ground: low dunes, wind ripples across them, and stones with their shadows
float stones(vec2 p, float cell, float foot, inout vec3 n, inout float shade){ vec2 id = floor(p / cell); float hit = 0.; vec2 sd = normalize(uSun.xz); float vis = smoothstep(cell * .30, cell * .06, foot); if (vis <= 0.) return 0.;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 k = id + vec2(i, j); float h = hash(k + cell); if (h < .62) continue; vec2 o = (k + .2 + .6 * vec2(hash(k + 3.1), hash(k + 7.7))) * cell; float r = cell * (.05 + .16 * pow((h - .62) / .38, 3.)); vec2 e = p - o; e *= 1. + .35 * (vn(e / r * 1.3 + h * 50.) - .5); float l = length(e) / r;
    vec2 q = vec2(dot(e, sd), dot(e, vec2(-sd.y, sd.x))) / r; shade *= 1. - .45 * vis * smoothstep(1.1, .5, abs(q.y)) * smoothstep(.4, -.2, q.x) * smoothstep(-5., -.6, q.x) * step(1., l); if (l < 1.) { hit = vis; n = normalize(mix(n, vec3(e.x / r, sqrt(max(1. - l * l, .02)), e.y / r), vis)); } }
  return hit; }
vec3 plain(vec3 P, float foot){ vec2 p = P.xz, g = vec2(0.), w = p; float A[5] = float[5](.34, .30, .20, .15, .10), F[5] = float[5](.012, .035, .11, .42, 1.7); mat2 rot = mat2(.80, .60, -.60, .80);
  for (int i = 0; i < 5; i++) { float k = exp(-foot * foot * F[i] * F[i] * 5.); g += A[i] * vnd(w * F[i] + float(i) * 11.).yz * k; w = rot * w; }
  float ph = dot(p, vec2(.94, .34)) * 5.2 + 7. * vn(p * .13) + 2.5 * vn(p * .6), kr = exp(-foot * foot * 9.); g += vec2(.94, .34) * cos(ph) * .22 * kr * smoothstep(.25, .7, vn(p * .045 + 3.));
  vec3 n = normalize(vec3(-g.x, 1.3, -g.y)); float shade = 1., s1 = stones(p, 5.5, foot, n, shade), s2 = stones(p + 31., 1.7, foot, n, shade), big = fbm(p * .018), st = max(s1, s2 * .9);
  vec3 alb = mix(uRockB * .95, uTop, smoothstep(.30, .66, big + .22 * (vn(p * .4) - .5))); alb = mix(alb, mix(uRockA, uRockB, .55), st);
  vec3 amb = sky(normalize(vec3(n.x * 1.6, .7, n.z * 1.6))) * 1.9 + sky(vec3(0., 1., .01)) * .7;
  return alb * (amb * mix(1., shade, .5) + uSunCol * smoothstep(-.02, .9, dot(n, uSun)) * shade * .42); }
void main(){
  vec3 d = normalize(uCamR * vec3(q * uTan, -1.)); vec3 c;
  if (d.y >= -.0006) c = far(vec3(d.x, max(d.y, 0.), d.z), true, 0.);
  else { float H = uCam.y - uSea, t = H / -d.y; vec3 P = uCam + d * t; float foot = t * uTan.y * .0026 / max(-d.y, .015);
    if (uDry > .5) c = plain(P, foot); else {
    vec2 g = vec2(0.); float var = 0.; vec2 p = P.xz; float A[6] = float[6](.10, .13, .14, .125, .09, .055), F[6] = float[6](.05, .14, .37, .95, 2.4, 6.1); mat2 rot = mat2(.80, .60, -.60, .80);
    vec2 w = p; for (int i = 0; i < 6; i++) { float k = exp(-foot * foot * F[i] * F[i] * 5.); vec3 n = vnd(w * F[i] + vec2(uTime * uFlow * .35 * sqrt(F[i]) * 1.6, float(i) * 11.)); vec3 n2 = vnd(w.yx * F[i] * 1.27 - vec2(uTime * uFlow * .3 * sqrt(F[i]) * 1.5, float(i) * 5.)); vec2 s = uWave * A[i] * (n.yz + n2.zy) * .62; g += s * k; var += uWave * uWave * A[i] * A[i] * (1. - k * k) * .42; w = rot * w; }
    vec3 n = normalize(vec3(-g.x, 1.25, -g.y)), v = -d; float nv = max(dot(n, v), .02), Fr = .02 + .98 * pow(1. - nv, 5.) * (1. - .45 * smoothstep(0., .1, var));
    vec3 r = reflect(d, n); r.y = sqrt(r.y * r.y + .010 + var * .10); r = normalize(r); vec3 refl = far(r, false, .006 + sqrt(var) * .22 + .05 * exp(-t * .02));
    float a2 = .0016 + var * .30; vec3 hv = normalize(v + uSun); float nh = max(dot(n, hv), 0.), den = nh * nh * (a2 - 1.) + 1., Ds = a2 / (PI * den * den); float fs = .02 + .98 * pow(1. - max(dot(hv, v), 0.), 5.);
    vec3 deep = uDeep * (sky(vec3(0., 1., .01)) * 9. + uSunCol * max(uSun.y, 0.) * .5) + uDeep * .6 * sky(vec3(d.x, .2, d.z)) * 4.;
    c = mix(deep, refl, clamp(Fr, 0., 1.)) + uSunCol * min(Ds * fs * .25 / max(nv, .08), 60.) * .30;
    float edge = 7.5 - 26. * pow(max(0., abs(P.z + 2.) - 26.) / 49., 1.7), foam = smoothstep(edge + 5.5, edge - .5, P.x) * step(edge - 20., P.x) * smoothstep(74., 60., abs(P.z)); if (foam > 0.) { float f = fbm(P.xz * 1.1 + vec2(uTime * .16, 0.)) * .75 + .32 * fbm(P.xz * 4.3 - uTime * .1) + .12 * sin(P.x * 1.1 + uTime * .9 + 5. * vn(P.xz * .25)); c = mix(c, sky(vec3(0., 1., .01)) * vec3(3.0, 3.1, 3.0), foam * smoothstep(.66 - .20 * foam, .92, f) * .62 * uWave); }
    }
    vec3 hd = normalize(vec3(d.x, .0008, d.z)), hz = far(hd, false, .002); if (uDry > .5) { vec2 uv = skyUV(hd); hz *= skyAt(uv, dot(d, uSun)) / max(skyAt(uv, dot(hd, uSun)), 1e-6); }   // dust glows less the farther below the sun you look
    c = mix(c, hz, 1. - exp(-t / (14000. * uVis))); }
  c = tone(c * uExp); c += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.; o = vec4(c, 1.); }`;

const BIRD_VERT = `#version 300 es
in vec3 aP; in vec3 aN; in float aT; in vec3 aM; uniform mat4 uVP; out vec3 P, N, M; out float T; void main(){ P = aP; N = aN; T = aT; M = aM; gl_Position = uVP * vec4(aP, 1.); }`;
const BIRD_FRAG = `#version 300 es
precision highp float; in vec3 P, N, M; in float T; out vec4 o; uniform vec3 uCam; uniform float uExp, uSea;
${SKYLIB}
// what a black feather reflects: mostly the light, only partly its colour, so a sunrise does not turn it brown
vec3 cool(vec3 c){ return mix(vec3(dot(c, vec3(.25, .60, .15))) * vec3(.84, .99, 1.24), c, .27); }
vec3 env(vec3 r){ return cool(r.y > 0. ? sky(r) : mix(sky(vec3(r.x, -r.y * .5, r.z)) * .35, sky(vec3(r.x, .02, r.z)), exp(r.y * 7.))); }
void main(){ vec3 v = normalize(uCam - P), n = normalize(N); if (dot(n, v) < 0.) n = -n;
  float hard = step(1.5, M.z), lng = step(.5, M.z) * (1. - hard), lit = 1., tilt = 0.;
  // small feathers lie in rounded, overlapping rows; long ones have a shaft and fine barbs
  vec2 q = M.xy * vec2(1.5, 1.45) + .35 * vec2(vn(M.xy * .7), vn(M.yx * .8 + 5.)); float row = floor(q.x), fw = fwidth(q.x) + fwidth(q.y), near = smoothstep(.9, .25, fw);
  if (M.z < .5) { float w = fract(q.y + .5 * mod(row, 2.)) - .5, t = fract(q.x + 1.7 * w * w); lit = mix(1., .70 + .48 * smoothstep(0., .75, t) - .34 * smoothstep(.84, 1., t), near); tilt = (t - .5) * .20 * near; }
  else if (lng > .5) { float e = abs(M.y), fe = fwidth(M.y); lit = 1. - .35 * smoothstep(.55, 1., e) + .55 * smoothstep(.10 + fe, .02, e) * smoothstep(.8, .2, fe); float bb = sin((M.x * 34. - e * 2.4) * 6.283); lit += .10 * bb * smoothstep(.5, .1, fwidth(M.x * 34.)); }
  vec3 up = normalize(cross(cross(n, v), n) + 1e-4); n = normalize(n + up * tilt);
  float nv = max(dot(n, v), 0.), nl = dot(n, uSun);
  // black feathers with a violet to blue-green gloss that follows the angle of view
  vec3 gloss = mix(vec3(.30, .34, .80), vec3(.20, .55, .66), smoothstep(.2, .9, nv)); gloss = mix(gloss, vec3(.42, .35, .76), smoothstep(.55, .95, 1. - nv) * .6);
  vec3 amb = env(normalize(n + vec3(0., .35, 0.))) * 2.6; vec3 r = reflect(-v, n);
  float fr = .035 + .55 * pow(1. - nv, 5.);
  vec3 c = vec3(.0105, .0108, .0135) * (amb + cool(uSunCol) * max(nl, 0.) * .9) * lit;
  c += (env(r) * mix(gloss * .085, vec3(.06), hard) + env(r) * fr * .24 + cool(sky(vec3(0., 1., .01))) * gloss * gloss * .18 * (1. - hard)) * mix(1., lit, .85);
  vec3 h = normalize(v + uSun); float nh = max(dot(n, h), 0.), sp = pow(nh, mix(22., 90., hard)); c += mix(cool(uSunCol), uSunCol, .45) * sp * mix(gloss * .060, vec3(.06), hard) * smoothstep(-.1, .2, nl) * lit;
  c += uSunCol * vec3(.0030, .0022, .0020) * pow(max(dot(-v, uSun), 0.), 5.) * smoothstep(.15, .6, T) * lng;       // light through the thin vanes
  float d = length(uCam - P); c = mix(sky(normalize(vec3(P.x - uCam.x, 8., P.z - uCam.z))), c, exp(-d / 5200.));
  o = vec4(tone(c * uExp), 1.); }`;

const ROCK_FRAG = `#version 300 es
precision highp float; in vec3 P, N; in float T; out vec4 o; uniform vec3 uCam; uniform float uExp, uSea;
${SKYLIB}
void main(){ vec3 n0 = normalize(N); vec2 w = P.zy + vec2(P.x * .45, P.x * .2);
  vec3 a = vnd(w * vec2(.55, 1.1)), b = vnd(w * vec2(1.7, 3.1) + 4.), e = vnd(w * vec2(5.3, 8.1) + 9.), g = vnd(P.xz * 1.9);
  vec3 n = normalize(n0 + vec3(.12, .42, .25) * a.z * .5 + vec3(.1, .40, .1) * b.z * .45 + vec3(0., .1, .5) * (a.y * .4 + b.y * .4) + vec3(.1, .3, .3) * (e.y + e.z) * .16);
  float h = P.y - uSea, strata = vn(vec2(P.y * 1.15 + 1.3 * vn(P.xz * .16), 3.)), big = fbm(w * .16);
  vec3 alb = mix(uRockA, uRockB, strata) * (.55 + .9 * big) * (.75 + .5 * b.x); alb = mix(alb, uRockA * .38, smoothstep(3.4, .5, h + a.x * 2.4) * (1. - uDry));
  float snow = smoothstep(.50, .86, n0.y * .92 + n.y * .30 + .26 * (big - .5) + .20 * (b.x - .5)) * smoothstep(3., 9., h + 3. * a.x); alb = mix(alb, uTop, snow * mix(.8, 1., uSnow));
  n = normalize(mix(n, normalize(n0 + .10 * vec3(g.y, 0., g.z)), snow));
  float occ = .40 + .60 * smoothstep(-.4, .8, n.y); vec3 amb = sky(normalize(vec3(n.x, abs(n.y) + .45, n.z))) * mix(2.4, 1.1, uDry) * occ + sky(vec3(0., 1., .01)) * 1.1 + sky(normalize(vec3(n0.x, .05, n0.z))) * mix(1.5, .30, uDry) * smoothstep(.9, .2, abs(n0.y)) * smoothstep(-.3, .5, dot(n0.xz, normalize(uSun.xz)));
  vec3 c = alb * (amb + uSunCol * vec3(.62, .84, 1.) * smoothstep(0., 1., dot(n, uSun)) * .30); float d = length(uCam - P); c = mix(sky(normalize(vec3(P.x - uCam.x, 6., P.z - uCam.z))), c, exp(-d / 3800.));
  o = vec4(tone(c * uExp), 1.); }`;

const LINE_VERT = `#version 300 es
in vec3 a; in vec3 b; in vec2 s; uniform mat4 uVP; uniform vec2 uPx; uniform float uW; out float t; out float e; out float dist;
void main(){ vec4 p = uVP * vec4(a, 1.), q = uVP * vec4(b, 1.); t = s.y; e = s.x; dist = p.w; if (p.w < .05 || q.w < .05) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 d = (q.xy / q.w - p.xy / p.w) / uPx; d = length(d) < 1e-6 ? vec2(1., 0.) : normalize(d); p.xy += vec2(-d.y, d.x) * s.x * uW * uPx * p.w; gl_Position = p; }`;
const LINE_FRAG = `#version 300 es
precision highp float; in float t, e, dist; out vec4 o; uniform vec4 uCol; uniform float uNow, uFade, uFrom;
void main(){ if (t > uNow || t < uFrom) discard; float a = uCol.a * (1. - e * e) * (uFade > 0. ? exp(-(uNow - t) / uFade) : 1.) * smoothstep(.4, 3., dist); o = vec4(uCol.rgb * a, a); }`;
const RING_VERT = `#version 300 es
in vec2 p; uniform mat4 uVP; uniform vec4 uC; out vec2 q; void main(){ q = p; gl_Position = uVP * vec4(uC.x + p.x * uC.w, uC.y, uC.z + p.y * uC.w, 1.); }`;
const RING_FRAG = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec4 uCol; uniform float uAge, uDry; void main(){ float r = length(q); if (r > 1.) discard; if (uDry > .5) { float d = uCol.a * .7 * pow(1. - r * r, 1.5); o = vec4(uCol.rgb * d * .55, d); return; } float w = .10 + .05 * uAge; float a = exp(-pow((r - .88) / w, 2.)) + .55 * exp(-pow((r - .52) / w, 2.)) + .3 * exp(-pow((r - .22) / w, 2.)); a *= uCol.a; o = vec4(uCol.rgb * a, a); }`;

// ---- maths ----------------------------------------------------------------------------------------
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const norm = v => { const l = hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function cliff(H) {                                                          // the headland the birds leave from
  const nu = 150, nv = 84, pos = [], idx = []; const h2 = (x, y) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const z = (i / nu - .5) * 150, v = j / nv; let x, y; const lip = -1.6 - 5.5 * vn(z * .09, 2) * min(1, abs(z + 2) / 16) - 26 * Math.pow(max(0, abs(z + 2) - 26) / 49, 1.7);
    if (v < .42) { const q = 1 - v / .42; x = lip - 95 * q * q; y = -.25 - 1.0 * vn(x * .22, z * .22) * min(1, q * 9) + 17 * Math.pow(q, 1.3) * (.4 + .9 * vn(z * .035, 5.)) - 6 * Math.pow(max(0, abs(z + 2) - 26) / 49, 1.4); }
    else { const q = (v - .42) / .58, led = Math.floor(q * 9 + 1.6 * vn(z * .12, 1)) / 9; y = -.3 - (H + 3.5) * q - 6 * Math.pow(max(0, abs(z + 2) - 26) / 49, 1.4) * (1 - q); x = lip + .6 + 5.8 * q * q + 1.5 * (led - q) * 1.6 + 3.8 * (vn(z * .20 + 9, y * .16) - .5) + 1.7 * (vn(z * .62, y * .55 + 4) - .5) * min(1, q * 8); }
    pos.push([x, y, z]); }
  const at = (i, j) => pos[clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)], data = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), n = norm(cross(b.map((v, k) => v - a[k]), d.map((v, k) => v - c[k])));   // out of the rock
    data.push(...at(i, j), ...n, 0); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return { data: new Float32Array(data), idx: new Uint32Array(idx) };
}

export class Scene {
  constructor(canvas, { maxBirds = 33, seaDepth = 24.2 } = {}) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available'); this.canvas = canvas; this.maxBirds = maxBirds; this.H = seaDepth; this.sky = new Sky(); this.look = LOOKS.earth; this.lines = []; this.scale = 1; this.time = 0;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) + s.split('\n').slice(0, 2)); gl.attachShader(p, sh); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); } return { p, u }; };
    this.pSky = prog(FS_VERT, FS_FRAG); this.pBird = prog(BIRD_VERT, BIRD_FRAG); this.pRock = prog(BIRD_VERT, ROCK_FRAG); this.pLine = prog(LINE_VERT, LINE_FRAG); this.pRing = prog(RING_VERT, RING_FRAG);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const vaoQuad = P => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad); const l = gl.getAttribLocation(P.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); return v; };
    this.vSky = vaoQuad(this.pSky); this.vRing = vaoQuad(this.pRing);
    const mesh = (P, buf, ib) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [n, s, o] of [['aP', 3, 0], ['aN', 3, 12], ['aT', 1, 24]]) { const l = gl.getAttribLocation(P.p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, STRIDE * 4, o); } } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); return v; };
    this.birdData = new Float32Array(maxBirds * VERTS * STRIDE); this.birdBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.birdBuf); gl.bufferData(gl.ARRAY_BUFFER, this.birdData.byteLength, gl.DYNAMIC_DRAW);
    const ib = gl.createBuffer(), ia = new Uint32Array(INDEX.length * maxBirds); for (let b = 0; b < maxBirds; b++) for (let i = 0; i < INDEX.length; i++) ia[b * INDEX.length + i] = INDEX[i] + b * VERTS; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ia, gl.STATIC_DRAW); this.vBird = mesh(this.pBird, this.birdBuf, ib);
    const mb = gl.createBuffer(), ma = new Float32Array(MAP.length * maxBirds), ml = gl.getAttribLocation(this.pBird.p, 'aM'); for (let b = 0; b < maxBirds; b++) ma.set(MAP, b * MAP.length); gl.bindBuffer(gl.ARRAY_BUFFER, mb); gl.bufferData(gl.ARRAY_BUFFER, ma, gl.STATIC_DRAW); gl.enableVertexAttribArray(ml); gl.vertexAttribPointer(ml, 3, gl.FLOAT, false, 0, 0);
    const c = cliff(seaDepth), cb = gl.createBuffer(), ci = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, c.data, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ci); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, c.idx, gl.STATIC_DRAW); this.vRock = mesh(this.pRock, cb, ci); this.nRock = c.idx.length;
    this.tR = gl.createTexture(); this.tM = gl.createTexture();
  }
  setWorld(name) { this.look = this.sky.look = LOOKS[name]; this.sky.el = null; this.sky.row = 0; }
  upload() { const gl = this.gl; for (const [t, d] of [[this.tR, this.sky.R], [this.tM, this.sky.M]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, LW, LH, 0, gl.RGBA, gl.FLOAT, d); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); } }
  // paths: [[[x, y, z, t], ...], ...] drawn as one strip, joined by zero-area triangles
  static strip(paths) { let n = 0; for (const p of paths) if (p.length > 1) n += p.length * 2 + 2; const d = new Float32Array(max(0, n) * 8); let o = 0;
    const put = (a, b, s) => { d[o] = a[0]; d[o + 1] = a[1]; d[o + 2] = a[2]; d[o + 3] = b[0]; d[o + 4] = b[1]; d[o + 5] = b[2]; d[o + 6] = s; d[o + 7] = a[3]; o += 8; };
    for (const p of paths) { const m = p.length; if (m < 2) continue; for (let i = 0; i < m; i++) { const a = p[i], q = p[i - 1], b = i < m - 1 ? p[i + 1] : [2 * a[0] - q[0], 2 * a[1] - q[1], 2 * a[2] - q[2]]; if (i === 0) put(a, b, -1); put(a, b, -1); put(a, b, 1); if (i === m - 1) put(a, b, 1); } }
    return { d, n }; }
  addLine(paths, style = {}) { const gl = this.gl, buf = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [k, s, q] of [['a', 3, 0], ['b', 3, 12], ['s', 2, 24]]) { const l = gl.getAttribLocation(this.pLine.p, k); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 32, q); } gl.bindVertexArray(null);
    const line = { vao, buf, n: 0, col: [1, 1, 1, .5], width: 1.5, now: 1e9, fade: 0, from: -1e9, on: true, ...style }; this.lines.push(line); this.setLine(line, paths, gl.STATIC_DRAW); return line; }
  setLine(line, paths, usage) { const gl = this.gl, { d, n } = Scene.strip(paths); line.n = n; gl.bindBuffer(gl.ARRAY_BUFFER, line.buf); gl.bufferData(gl.ARRAY_BUFFER, d, usage ?? gl.DYNAMIC_DRAW); }
  dropLine(l) { if (!l) return; this.gl.deleteBuffer(l.buf); this.gl.deleteVertexArray(l.vao); this.lines = this.lines.filter(x => x !== l); }
  resize(dprCap = 2) { const c = this.canvas, r = min(window.devicePixelRatio || 1, dprCap) * this.scale, w = max(2, Math.round(c.clientWidth * r)), h = max(2, Math.round(c.clientHeight * r)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  // cam: { eye, at, fov (vertical, radians) }; birds: poses; rings: [{x, z, r, a, age}]
  draw({ cam, birds, span, rings = [], sunEl, sunAz = 0.62, time, cliffOn = true, rows = 4 }) {
    const gl = this.gl, c = this.canvas, asp = c.width / c.height; if (this.sky.update(sunEl, rows)) this.upload();
    const f = norm(cam.at.map((v, i) => v - cam.eye[i])), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), ty = Math.tan(cam.fov / 2), tx = ty * asp, n = .25, F = 4000, e = cam.eye;
    const V = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1]);
    const Pm = new Float32Array([1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, -(F + n) / (F - n), -1, 0, 0, -2 * F * n / (F - n), 0]), VP = mul(Pm, V); this.VP = VP;
    const el = max(sunEl, -0.004), sd = [sin(sunAz) * cos(el), sin(el), -cos(sunAz) * cos(el)], sc = this.sky.sun, ex = this.sky.exposure;
    const common = P => { gl.useProgram(P.p); const U = P.u; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tR); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tM); if (U.uR) gl.uniform1i(U.uR, 0); if (U.uM) gl.uniform1i(U.uM, 1); if (U.uSun) gl.uniform3fv(U.uSun, sd); if (U.uSunCol) gl.uniform3fv(U.uSunCol, sc); if (U.uTime) gl.uniform1f(U.uTime, time % 4096); if (U.uExp) gl.uniform1f(U.uExp, ex); if (U.uCam) gl.uniform3fv(U.uCam, e); if (U.uSea) gl.uniform1f(U.uSea, -this.H); if (U.uVP) gl.uniformMatrix4fv(U.uVP, false, VP); for (const [k, v] of Object.entries(this.look.u)) if (U[k]) Array.isArray(v) ? gl.uniform3fv(U[k], v) : gl.uniform1f(U[k], v); return U; };
    gl.viewport(0, 0, c.width, c.height); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.LEQUAL);
    if (cliffOn && e[0] < 700) { common(this.pRock); gl.bindVertexArray(this.vRock); gl.drawElements(gl.TRIANGLES, this.nRock, gl.UNSIGNED_INT, 0); }
    if (birds.length) { const k = min(birds.length, this.maxBirds); let o = 0; for (let i = 0; i < k; i++) o = pose(this.birdData, o, birds[i], span * (birds[i].size ?? 1)); gl.bindBuffer(gl.ARRAY_BUFFER, this.birdBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.birdData, 0, o); common(this.pBird); gl.bindVertexArray(this.vBird); gl.drawElements(gl.TRIANGLES, INDEX.length * k, gl.UNSIGNED_INT, 0); }
    { const U = common(this.pSky); gl.uniformMatrix3fv(U.uCamR, false, new Float32Array([...r, ...u, -f[0], -f[1], -f[2]])); gl.uniform2f(U.uTan, tx, ty); gl.uniform1f(U.uStars, clamp((-sunEl * 180 / PI - 1.5) / 3.5, 0, 1) * .55 / ex * 1.2 * this.look.stars); gl.bindVertexArray(this.vSky); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (rings.length) { const U = common(this.pRing); gl.bindVertexArray(this.vRing); for (const g of rings) { gl.uniform4f(U.uC, g.x, -this.H + .03, g.z, g.r); gl.uniform4f(U.uCol, ...this.look.ring, g.a); gl.uniform1f(U.uAge, g.age); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    { const U = common(this.pLine); gl.uniform2f(U.uPx, 2 / c.width, 2 / c.height); const k = c.height / 900 * .5 + .5 * (c.width / c.clientWidth || 1); for (const l of this.lines) { if (!l.on || !l.n) continue; gl.uniform4fv(U.uCol, l.col); gl.uniform1f(U.uNow, l.now); gl.uniform1f(U.uFade, l.fade); gl.uniform1f(U.uFrom, l.from); gl.uniform1f(U.uW, l.width * k); gl.bindVertexArray(l.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, l.n); } }
    gl.depthMask(true); gl.bindVertexArray(null);
  }
}
