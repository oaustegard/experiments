// A small mesh builder: coloured boxes, lofts, tubes and prisms collected into one geometry per object, plus the material they share.
import * as T from "../vendor/three-lite.js";
import { mat, depthMat } from "./glsl.js";
// Surface codes, stored in the colour's fourth byte.
export const M = { matte: 0, glass: 1, tint: 2, glow: 3, cabin: 4, gloss: 5, tintgloss: 6, red: 7, head: 8, flag: 9, legA: 10, legB: 11, brolly: 12, wing: 13, cave: 14 };
export class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.m = new T.Matrix4(); this.st = []; this.col = [200, 200, 200, 0]; }
  color(hex, k = 0) { this.col = [hex >> 16, hex >> 8 & 255, hex & 255, k]; return this; }
  push(x = 0, y = 0, z = 0, rz = 0, rx = 0, ry = 0) { this.st.push(this.m.clone()); this.m.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, "ZYX")).setPosition(x, y, z)); return this; }
  pop() { this.m = this.st.pop(); return this; }
  v(x, y, z, nx, ny, nz) { const e = this.m.elements; this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); this.n.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz); this.c.push(...this.col); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; if (Math.hypot(...n) < 1e-9) n = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); const i = [a, b, c, d].map((q) => this.v(...q, ...n)); this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); return this; }
  tri(a, b, c) { return this.quad(a, b, c, c); }
  box(x, y, z, sx, sy, sz, skip = "") { const a = x - sx / 2, b = x + sx / 2, c = y - sy / 2, d = y + sy / 2, e = z, f = z + sz; if (!skip.includes("t")) this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f]); if (!skip.includes("b")) this.quad([a, d, e], [b, d, e], [b, c, e], [a, c, e]); this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f]); this.quad([b, d, e], [a, d, e], [a, d, f], [b, d, f]); this.quad([b, c, e], [b, d, e], [b, d, f], [b, c, f]); this.quad([a, d, e], [a, c, e], [a, c, f], [a, d, f]); return this; }
  // Tube between two points; r0, r1 end radii.
  tube(a, b, r0, r1 = r0, k = 6, cap = false) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, w = d.map((q) => q / L), h = Math.abs(w[2]) < .9 ? [0, 0, 1] : [1, 0, 0]; let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], s = this.p.length / 3;
    for (let i = 0; i <= k; i++) { const t = i / k * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), n = [0, 1, 2].map((j) => u[j] * c + v[j] * q); this.v(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, ...n); this.v(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, ...n); if (i) { const o = s + i * 2; this.i.push(o - 2, o, o + 1, o - 2, o + 1, o - 1); } }
    if (cap) { const c = this.v(...b, ...w); for (let i = 0; i < k; i++) this.i.push(c, s + i * 2 + 1, s + i * 2 + 3); } return this; }
  // Skin over cross-sections (arrays of equal length); smooth normals.
  loft(S, { close = false, flat = false } = {}) { const n = S.length, k = S[0].length; if (flat) { for (let i = 1; i < n; i++) for (let j = 1; j < k + (close ? 1 : 0); j++) this.quad(S[i - 1][j - 1], S[i - 1][j % k], S[i][j % k], S[i][j - 1]); return this; }
    const s = this.p.length / 3, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = sub(S[Math.min(n - 1, i + 1)][j], S[Math.max(0, i - 1)][j]), jn = close ? (j + 1) % k : Math.min(k - 1, j + 1), jp = close ? (j + k - 1) % k : Math.max(0, j - 1), b = sub(S[i][jn], S[i][jp]); let q = [b[1] * a[2] - b[2] * a[1], b[2] * a[0] - b[0] * a[2], b[0] * a[1] - b[1] * a[0]]; const l = Math.hypot(...q) || 1; this.v(...S[i][j], ...q.map((x) => x / l)); }
    for (let i = 1; i < n; i++) for (let j = 1; j < k + (close ? 1 : 0); j++) { const a = s + (i - 1) * k + j - 1, b = s + (i - 1) * k + j % k, c = s + i * k + j % k, d = s + i * k + j - 1; this.i.push(a, b, c, a, c, d); } return this; }
  // Vertical prism from a ring, with optional holes.
  prism(ring, z0, z1, holes = [], side = true) { const V = ring.map((q) => new T.Vector2(q[0], q[1])), Hh = holes.map((h) => h.map((q) => new T.Vector2(q[0], q[1]))); if (T.ShapeUtils.isClockWise(V)) V.reverse(); for (const h of Hh) if (!T.ShapeUtils.isClockWise(h)) h.reverse(); const f = T.ShapeUtils.triangulateShape(V, Hh), all = [...V, ...Hh.flat()], s = this.p.length / 3; for (const q of all) this.v(q.x, q.y, z1, 0, 0, 1); for (const t of f) this.i.push(s + t[0], s + t[1], s + t[2]); if (side) for (const r of [V, ...Hh]) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; this.quad([a.x, a.y, z0], [b.x, b.y, z0], [b.x, b.y, z1], [a.x, a.y, z1]); } return this; }
  geo() { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("nrm", new T.BufferAttribute(new Int8Array(this.n.length / 3 * 4).map((_, i) => i % 4 < 3 ? Math.round(this.n[(i >> 2) * 3 + i % 4] * 127) : 0), 4, true)); g.setAttribute("col", new T.BufferAttribute(new Uint8Array(this.c), 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
const VS = (inst) => /* glsl */`
#define ID ${inst ? "tint.w" : "uTint.w"}
in vec3 position; in vec3 nrm; in vec4 col; ${inst ? "in mat4 instanceMatrix; in vec4 tint;" : ""} uniform vec4 uTint; uniform float uWave;
out vec3 vR, vN, vC; out vec3 vL; flat out float vK; flat out float vId;
void main(){ vec3 p = position; float k = floor(col.w + .5); vec3 nn = nrm;
  if (k == 9.) { float s = uTime * 5. + p.x * 1.3; p.y += sin(s) * .13 * clamp(-p.x * .0 + 1., 0., 1.); nn = normalize(nn + vec3(cos(s) * .35, 0, 0)); }
  if (k == 10. || k == 11.) { float s = sin(uTime * 6.5 + ID * 40.) * (k == 10. ? .32 : -.32); float dz = p.z - .88; p.x += -dz * sin(s) * step(p.z, .88); }
  if (k == 12. && (uWet < .5 || fract(ID * 7.3) > .7)) p = vec3(0);
  if (k == 13.) p.z += abs(p.y) * sin(uTime * (7. + 3. * fract(ID * 5.)) + ID * 30.) * .55;
  mat4 mm = ${inst ? "modelMatrix * instanceMatrix" : "modelMatrix"}; vec4 w = mm * vec4(p, 1.); vR = w.xyz - cameraPosition; vN = mat3(mm) * nn; vec3 c = pow(col.rgb / 255., vec3(2.2)); vec3 t = ${inst ? "tint.rgb" : "uTint.rgb"}; vC = (k == 2. || k == 6. || k == 12.) ? c * t : c; vK = k; vL = position; vId = ${inst ? "tint.w" : "uTint.w"}; gl_Position = project(vR); }`;
const FS = /* glsl */`
in vec3 vR, vN, vC, vL; flat in float vK, vId;
void main(){ vec3 w = vR + cameraPosition; clipLow(w.z); vec3 N = normalize(vN), V = -normalize(vR); if (dot(N, V) < -.05) N = -N; float k = vK; vec3 a = vC, em = vec3(0); float gl = 0., g = texture(uNoise, vL.xz * .3 + vL.y * .17).r; a *= .88 + .24 * g;
  if (k == 1.) { a = vC * .35; gl = 1.; vec2 q = floor(vL.xz * vec2(.7, .5)); em = vec3(1., .74, .42) * uNight * .22 * step(.3, hash(q + vId)); }
  else if (k == 3.) em = vC * (.12 + 2.2 * uNight); else if (k == 4.) { vec2 q = floor(vec2(vL.x, vL.z) * vec2(.36, .345)); float h = hash(q + vId * 7. + step(0., vL.y) * 31.); gl = .8; a *= .5; em = vec3(1., .72, .4) * uNight * .5 * step(.45, h) * (.4 + .6 * hash(q + 3.)); }
  else if (k == 14.) { em = vC * vec3(1., .82, .58) * (.35 + .5 * smoothstep(.45, .9, fract(vL.x / 12.))) * mix(.25, 1., 1. - uNight); a *= .1; } else if (k == 5. || k == 6.) gl = .6; else if (k == 7.) em = vec3(1., .03, .01) * (.05 + .9 * uNight); else if (k == 8.) em = vec3(1., .93, .8) * (.35 + 2.6 * uNight); 
  vec3 c = lit(a, N, w, V, .82 + .18 * N.z, gl, 1.) + em; outC = finish(c, vR); }`;
const DV = (inst) => /* glsl */`in vec3 position; ${inst ? "in mat4 instanceMatrix;" : ""} void main(){ gl_Position = project((modelMatrix * ${inst ? "instanceMatrix *" : ""} vec4(position, 1.)).xyz - cameraPosition); }`;
export const propMat = (tint = [1, 1, 1], id = 0) => mat(VS(false), FS, { uTint: { value: new T.Vector4(...tint, id) } }, { side: T.DoubleSide });
export const instMat = mat(VS(true), FS, { uTint: { value: new T.Vector4(1, 1, 1, 0) } }, { side: T.DoubleSide }), propDepth = depthMat(DV(false)), instDepth = depthMat(DV(true));
// Thin rigging and cables: one-pixel lines whose opacity falls with distance.
export const lineMat = (rgb = [.03, .028, .025], alpha = .9, reach = 260) => mat(/* glsl */`in vec3 position; out vec3 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vR = w.xyz - cameraPosition; gl_Position = project(vR); }`, /* glsl */`in vec3 vR; uniform vec3 uRgb; uniform vec2 uA; void main(){ clipLow(vR.z + cameraPosition.z); vec4 c = finish(uRgb * (uAmbU + uSunC * .5), vR); outC = vec4(c.rgb, uA.x * clamp(uA.y / length(vR), .08, 1.)); }`, { uRgb: { value: new T.Vector3(...rgb) }, uA: { value: new T.Vector2(alpha, reach) } }, { transparent: true, depthWrite: false });
export function lines(segs, m) { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(segs.flat(2), 3)); const l = new T.LineSegments(g, m); l.renderOrder = 6; return l; }
