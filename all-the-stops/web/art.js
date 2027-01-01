// All the Stops: ornament drawn in code. Two families:
//  * stained glass (roseWindow, lancet): RGB = transmitted light, black = stone or lead
//  * gilded carving (pipeShade, crest, sideWing, star): R,G = normal (y up), B = height, alpha = wood
// Carvings are swept ribbons rasterised into a float height field, so the relief stays
// smooth at 8 bits; normals are taken from that field at the end.

const TAU = Math.PI * 2, { sin, cos, abs, min, max, sqrt, PI, hypot, atan2, exp, pow } = Math;
const D = PI / 180;

function mkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/* ------------------------------------------------------------------ relief */

// cross-section profiles, v from -1 to 1
function lut(f) { const t = new Float32Array(260); for (let i = 0; i < 260; i++) t[i] = f(clamp((i - 128) / 128, -1, 1)); return t; }
const P = {
  round: lut(v => pow(max(0, 1 - v * v), 0.62)),
  dome: lut(v => 1 - v * v),
  // gouged lobe: raised rims, hollow either side of a fine centre vein
  gouge: lut(v => { const a = abs(v); return 0.95 * pow(max(0, 1 - pow(a, 6)), 0.8) * (0.42 + 0.58 * a * a) + 0.42 * exp(-pow(v / 0.13, 2)); }),
  // moulded stem: fat round with two flanking grooves
  stem: lut(v => pow(max(0, 1 - v * v), 0.55) - 0.30 * exp(-pow((abs(v) - 0.56) / 0.11, 2))),
  feather: lut(v => 0.62 * pow(max(0, 1 - v * v), 0.6) + 0.38 * exp(-pow(v / 0.1, 2))),
  ridge: lut(v => pow(1 - abs(v), 1.15)),
  flat: lut(() => 0),
};

class Relief {
  constructor(w, h) { this.w = w; this.h = h; this.H = new Float32Array(w * h).fill(-1); this.reset(); this.add = false; }
  reset() { this.m = [1, 0, 0, 1, 0, 0]; this.s = 1; this.zo = 0; }
  // place local drawing: rotate, scale, move; heights scale along
  at(x, y, s = 1, rot = 0, zo = 0) { const c = cos(rot) * s, n = sin(rot) * s; this.m = [c, n, -n, c, x, y]; this.s = s; this.zo = zo; }
  tri(x0, y0, U0, v0, z0, a0, x1, y1, U1, v1, z1, a1, x2, y2, U2, v2, z2, a2, prof, rip, fr) {
    const W = this.w, H = this.H, add = this.add;
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (abs(det) < 1e-4) return;
    const yMin = max(0, Math.ceil(min(y0, y1, y2) - 0.5)), yMax = min(this.h - 1, Math.ceil(max(y0, y1, y2) - 0.5) - 1);
    if (yMax < yMin) return;
    const id = 1 / det;
    const gx = (p0, p1, p2) => ((p1 - p0) * (y2 - y0) - (p2 - p0) * (y1 - y0)) * id;
    const gy = (p0, p1, p2) => ((p2 - p0) * (x1 - x0) - (p1 - p0) * (x2 - x0)) * id;
    const vx = gx(v0, v1, v2), vy = gy(v0, v1, v2), zx = gx(z0, z1, z2), zy = gy(z0, z1, z2);
    const ax = gx(a0, a1, a2), ay = gy(a0, a1, a2);
    const Ux = rip ? gx(U0, U1, U2) : 0, Uy = rip ? gy(U0, U1, U2) : 0;
    for (let y = yMin; y <= yMax; y++) {
      const py = y + 0.5; let xl = 1e9, xr = -1e9, t;
      if ((y0 <= py) !== (y1 <= py)) { t = x0 + (py - y0) * (x1 - x0) / (y1 - y0); if (t < xl) xl = t; if (t > xr) xr = t; }
      if ((y1 <= py) !== (y2 <= py)) { t = x1 + (py - y1) * (x2 - x1) / (y2 - y1); if (t < xl) xl = t; if (t > xr) xr = t; }
      if ((y2 <= py) !== (y0 <= py)) { t = x2 + (py - y2) * (x0 - x2) / (y0 - y2); if (t < xl) xl = t; if (t > xr) xr = t; }
      const a = max(0, Math.ceil(xl - 0.5)), b = min(W - 1, Math.ceil(xr - 0.5) - 1);
      const dx = a + 0.5 - x0, dy = py - y0;
      let v = v0 + vx * dx + vy * dy, z = z0 + zx * dx + zy * dy, am = a0 + ax * dx + ay * dy, U = rip ? U0 + Ux * dx + Uy * dy : 0;
      for (let x = a, i = y * W + a; x <= b; x++, i++) {
        let q = (v + 1) * 128; if (q < 0) q = 0; else if (q > 256) q = 256;
        const k = q | 0, p = prof[k], e = p + (prof[k + 1] - p) * (q - k);
        let hh = am * e;
        if (rip) hh += rip * sin(fr * U - 6 * (v < 0 ? -v : v)) * (am > 1 ? 1 : am);
        if (add) { if (H[i] >= 0) H[i] += hh; } else { hh += z; H[i] = hh > 0 ? hh : 0; }
        v += vx; z += zx; am += ax; U += Ux;
      }
    }
  }
  // swept ribbon along pts [[x,y],...]; wl/wr half widths left/right of travel, z base height, amp profile height
  rib(pts, wl, wr, z, amp, prof, rip = 0, fr = 0.9) {
    const n = pts.length, [a, b, c, d, e, f] = this.m, s = this.s, zo = this.zo; let L = 0;
    let px = 0, py = 0, plx, ply, prx, pry, pz, pa, pU;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q0 = pts[max(0, i - 1)], q1 = pts[min(n - 1, i + 1)], u = i / (n - 1);
      let tx = q1[0] - q0[0], ty = q1[1] - q0[1]; const tl = hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      if (i) L += hypot(p[0] - q0[0], p[1] - q0[1]);
      const l = wl(u), r = wr(u), lx = p[0] + ty * l, ly = p[1] - tx * l, rx = p[0] - ty * r, ry = p[1] + tx * r;
      const X = a * p[0] + c * p[1] + e, Y = b * p[0] + d * p[1] + f;
      const LX = a * lx + c * ly + e, LY = b * lx + d * ly + f, RX = a * rx + c * ry + e, RY = b * rx + d * ry + f;
      const Z = z(u) * s + zo, A = amp(u) * s, U = L;
      if (i) {
        const R = rip * s;
        this.tri(px, py, pU, 0, pz, pa, X, Y, U, 0, Z, A, LX, LY, U, -1, Z, A, prof, R, fr);
        this.tri(px, py, pU, 0, pz, pa, LX, LY, U, -1, Z, A, plx, ply, pU, -1, pz, pa, prof, R, fr);
        this.tri(px, py, pU, 0, pz, pa, X, Y, U, 0, Z, A, RX, RY, U, 1, Z, A, prof, R, fr);
        this.tri(px, py, pU, 0, pz, pa, RX, RY, U, 1, Z, A, prx, pry, pU, 1, pz, pa, prof, R, fr);
      }
      px = X; py = Y; plx = LX; ply = LY; prx = RX; pry = RY; pz = Z; pa = A; pU = U;
    }
  }
  // ellipsoid boss
  boss(x, y, rx, ry, z, amp, rot = 0) {
    const [a, b, c, d, e, f] = this.m, s = this.s, X = a * x + c * y + e, Y = b * x + d * y + f;
    const R = rot + atan2(b, a), cr = cos(R), sr = sin(R), A = rx * s, B = ry * s, m = max(A, B); z = z * s + this.zo; amp *= s;
    const flip = a * d - b * c < 0; if (flip) return;
    for (let j = max(0, (Y - m) | 0); j <= min(this.h - 1, Y + m); j++) for (let i = max(0, (X - m) | 0); i <= min(this.w - 1, X + m); i++) {
      const dx = i + 0.5 - X, dy = j + 0.5 - Y, u = (dx * cr + dy * sr) / A, v = (dy * cr - dx * sr) / B, q = u * u + v * v;
      if (q < 1) { const k = j * this.w + i, hh = amp * pow(1 - q, 0.55); if (this.add) { if (this.H[k] >= 0) this.H[k] += hh; } else this.H[k] = z + hh; }
    }
  }
  mirror() { const { w, h, H } = this; for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w >> 1; x++) H[o + w - 1 - x] = H[o + x]; }
  toCanvas(hmax, k = 1) {
    const { w, h, H } = this, cv = mkCanvas(w, h), cx = cv.getContext('2d'), im = cx.createImageData(w, h), px = new Uint32Array(im.data.buffer);
    const B = 255 / hmax, lim = 1.9;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const c = H[i]; if (c < 0) continue;
      let l = x ? H[i - 1] : c, r = x < w - 1 ? H[i + 1] : c, u = y ? H[i - w] : c, d = y < h - 1 ? H[i + w] : c;
      if (l < 0) l = c - 1.6; if (r < 0) r = c - 1.6; if (u < 0) u = c - 1.6; if (d < 0) d = c - 1.6;
      let nx = (l - r) * 0.5 * k, ny = (d - u) * 0.5 * k;
      if (nx > lim) nx = lim; else if (nx < -lim) nx = -lim; if (ny > lim) ny = lim; else if (ny < -lim) ny = -lim;
      const q = 127.5 / sqrt(nx * nx + ny * ny + 1), b = c * B;
      px[i] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((ny * q + 128) << 8) | (nx * q + 128);
    }
    cx.putImageData(im, 0, 0); return cv;
  }
}

/* ---- carving vocabulary ---- */

// curve that starts at x,y heading ang and turns by `curl` radians overall, more and more towards the end
function sweep(x, y, ang, len, curl, n, pw = 1.6) {
  const out = [[x, y]], st = len / (n - 1);
  for (let i = 1; i < n; i++) { const a = ang + curl * pow((i - 0.5) / (n - 1), pw); x += cos(a) * st; y += sin(a) * st; out.push([x, y]); }
  return out;
}
function spline(p, per = 8) { // Catmull-Rom
  const o = [], n = p.length;
  for (let i = 0; i < n - 1; i++) {
    const a = p[max(0, i - 1)], b = p[i], c = p[i + 1], d = p[min(n - 1, i + 2)];
    for (let j = 0; j < per; j++) { const t = j / per, t2 = t * t, t3 = t2 * t;
      o.push([0, 1].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3))); }
  }
  o.push(p[n - 1]); return o;
}

const lobeW = u => pow(sin(PI * pow(0.12 + 0.88 * u, 0.86)), 0.72);

// acanthus leaf: pairs of gouged lobes leaning forward off a curling midrib
function leaf(R, x, y, ang, len, o = {}) {
  const { w = len * 0.42, curl = 1.2, z = 6, amp = len * 0.07, side = 0, tip = 1 } = o;
  const n = max(3, Math.round((o.n || 6) * 0.9)), N = 22, sp = sweep(x, y, ang, len, curl, N, 1.7), rise = len * 0.06;
  const zAt = t => z + rise * sin(PI * min(1, t * 1.05));
  const lobe = (bx, by, a, L, W, cv, zz) => {
    if (L > 20) for (const q of [-1, 1]) for (const k of L > 46 ? [0.58, 0.28] : [0.42]) { // serration: leaflets either side of each lobe
      const A = a + cv * k * 0.5, l2 = L * (0.62 - 0.25 * k), w2 = W * 0.52, g = u => w2 * lobeW(u) + 0.01;
      R.rib(sweep(bx + cos(A) * L * k, by + sin(A) * L * k, A + q * 0.70, l2, -q * 0.7, 7, 1.1), g, g, u => zz + L * 0.07 * (1 - u), u => amp * 0.75 * (0.4 + 0.6 * sin(PI * (0.15 + 0.75 * u))), P.gouge);
    }
    const pts = sweep(bx, by, a, L, cv, 9, 1.2);
    const f = u => W * 0.86 * lobeW(u) + 0.01;
    R.rib(pts, f, f, u => zz + L * 0.10 * sin(PI * u) - L * 0.06 * u, u => amp * (0.35 + 0.75 * sin(PI * (0.12 + 0.8 * u))), P.gouge);
  };
  // continuous blade under the lobes, so the leaf is one piece cut into lobes and not a twig
  const bw = u => w * (0.16 + 0.42 * pow(sin(PI * pow(0.08 + 0.90 * u, 0.8)), 0.8)) * (1 - 0.25 * u * u) * min(1, 0.12 + u * 6) + 0.01;
  R.rib(sp, bw, bw, u => max(0, zAt(u) - 3), () => amp * 0.9, P.dome);
  const tp = sp[N - 3], ta = atan2(sp[N - 1][1] - tp[1], sp[N - 1][0] - tp[0]);
  for (let i = n - 1; i >= 0; i--) {
    const t = 0.06 + 0.84 * (i + 0.25) / n, k = t * (N - 1), i0 = k | 0, f = k - i0, a = sp[i0], b = sp[min(N - 1, i0 + 1)];
    const bx = lerp(a[0], b[0], f), by = lerp(a[1], b[1], f), ba = atan2(b[1] - a[1], b[0] - a[0]);
    const L = w * (0.40 + 0.75 * sin(PI * pow(0.10 + 0.84 * t, 0.85))), W = len / n * 0.50 * (1 - 0.25 * t);
    for (const s of [-1, 1]) {
      if (side && s === -side && i < n * 0.35) continue;
      const inner = curl * s > 0 ? 0.80 : 1.08; // lobes crowd on the hollow side of the curl
      lobe(bx, by, ba + s * (1.02 - 0.50 * t), L * inner, W, -s * 0.75, zAt(t) - 1);
    }
  }
  if (tip) lobe(tp[0], tp[1], ta, w * 0.62, len / n * 0.28, curl * 0.5, zAt(0.93));
  const mw = max(1.5, min(7, len * 0.026)), cap = u => mw * (1.2 - u) * min(1, 0.3 + u * 12);
  R.rib(sp, cap, cap, u => zAt(u) + amp * 0.5, u => mw * 1.1 * (1.1 - u), P.round);
  R.boss(x, y, mw * 1.7, mw * 1.7, z + 1, mw * 1.6);
}

// volute: stem that leaves `from` heading `fa`, then winds into a spiral round c
function volutePts(c, r, a0, turns, dir, from, k = 0.62) {
  const pts = [], n = Math.ceil(46 * turns);
  for (let i = 0; i <= n; i++) { const t = i / n, th = a0 + dir * turns * TAU * t, rr = r * pow(1 - t * 0.90, 1 + k * 0.5); pts.push([c[0] + rr * cos(th), c[1] + rr * sin(th)]); }
  if (!from) return { pts, lead: 0 };
  const s = pts[0], ta = a0 + dir * PI / 2, dl = hypot(s[0] - from[0], s[1] - from[1]) * 0.42, m = 22, lead = [];
  const p1 = [from[0] + cos(from[2]) * dl, from[1] + sin(from[2]) * dl], p2 = [s[0] - cos(ta) * dl, s[1] - sin(ta) * dl];
  for (let i = 0; i < m; i++) { const t = i / m, q = 1 - t; lead.push([0, 1].map(j => q * q * q * from[j] + 3 * q * q * t * p1[j] + 3 * q * t * t * p2[j] + t * t * t * s[j])); }
  return { pts: lead.concat(pts), lead: m };
}
function volute(R, c, r, a0, turns, dir, o = {}) {
  const { from, w = r * 0.17, z = 14, leaves = 4, leafLen = r * 0.75, start = 0.02, span = 0.62, eye = 1, k } = o;
  const { pts, lead } = volutePts(c, r, a0, turns, dir, from, k), n = pts.length, sn = n - lead;
  // leaves peel off the outside of the curve, drawn under the stem
  for (let j = leaves - 1; j >= 0; j--) {
    const i = lead + Math.floor(sn * (start + span * (j / max(1, leaves)) / turns)), p = pts[i], q = pts[min(n - 1, i + 1)], a = atan2(q[1] - p[1], q[0] - p[0]);
    const sc = 1 - 0.13 * j;
    leaf(R, p[0], p[1], a - dir * 0.12, leafLen * 1.45 * sc, { curl: -dir * 1.75, n: 5, z: z * 0.35, w: leafLen * 0.60 * sc });
  }
  const wf = u => w * (from ? min(1, 0.5 + u * 2.2) : 1) * (1 - 0.62 * u);
  R.rib(pts, wf, wf, u => z * (0.55 + 0.75 * u), u => wf(u) * 0.85, P.stem);
  if (eye) { const e = pts[n - 1]; R.boss(e[0], e[1], r * 0.20, r * 0.20, z * 1.1, r * 0.17); R.boss(e[0], e[1], r * 0.09, r * 0.09, z * 1.1 + r * 0.16, r * 0.07); }
  return pts;
}

/* ---- the raven, in a 1024 x 768 drawing space, facing right ---- */
const featherW = (u, blunt) => (0.5 + 0.5 * min(1, u * 3.2)) * (u > blunt ? sqrt(max(0, 1 - pow((u - blunt) / (1 - blunt), 2))) : 1);
function feather(R, x, y, a, len, w, curve, z, o = {}) { // samples crowd at the tip so it ends round
  const { amp = w * 0.55, blunt = 0.72, rip = 0.08, lift = w * 0.25 } = o;
  const pts = sweep(x, y, a, len, curve, 20, 1.3), f = u => w * featherW(u, blunt);
  const e = pts[18], g = pts[19]; pts.splice(19, 0, [lerp(e[0], g[0], 0.5), lerp(e[1], g[1], 0.5)], [lerp(e[0], g[0], 0.82), lerp(e[1], g[1], 0.82)]);
  R.rib(pts, f, f, u => z + lift * u, u => amp * (0.35 + 0.65 * min(1, u * 2)) * (u > 0.9 ? 1 - (u - 0.9) * 5 : 1), P.feather, rip, 1.1);
}
function wing(R, S, E, W, prim, sec, z, g = 1) {
  const np = prim.n, ns = sec.n;
  for (let i = 0; i < np; i++) { const t = i / (np - 1);
    const a = lerp(prim.a0, prim.a1, pow(t, 0.9)) * D, L = prim.len * (0.80 + 0.28 * sin(PI * (0.15 + 0.62 * t)));
    feather(R, lerp(W[0], W[0] * 0.75 + E[0] * 0.25, t), lerp(W[1], W[1] * 0.75 + E[1] * 0.25, t), a, L, prim.w, prim.cv, z + i * 0.7, { blunt: 0.45 }); }
  for (let i = 0; i < ns; i++) { const t = (i + 0.6) / ns;
    const bx = lerp(W[0], E[0], 0.25 + 0.75 * t), by = lerp(W[1], E[1], 0.25 + 0.75 * t);
    feather(R, bx, by, lerp(sec.a0, sec.a1, t) * D, sec.len * (1 - 0.25 * t), sec.w, sec.cv, z + 6 + i * 0.6, { blunt: 0.66 }); }
  // coverts: three shortening rows
  for (let row = 0; row < 3; row++) { const m = 12 - row, k = [0.50, 0.33, 0.19][row];
    for (let i = 0; i < m; i++) { const t = i / (m - 1), q = min(1, t * 1.9), wr = t < 0.35;
      const bx = wr ? W[0] : lerp(W[0], t > 0.85 ? S[0] : E[0], (t - 0.35) / 0.65), by = wr ? W[1] : lerp(W[1], t > 0.85 ? S[1] : E[1], (t - 0.35) / 0.65);
      const a = wr ? lerp(prim.a0, prim.a1, t / 0.35) : lerp(prim.a1, sec.a1, (t - 0.35) / 0.65);
      feather(R, bx, by, a * D, prim.len * k * (0.9 + 0.2 * q), sec.w * (1.0 - row * 0.14), prim.cv * 0.5, z + 11 + row * 5 + i * 0.3, { blunt: 0.62, rip: 0.12 }); } }
  const arm = spline([S, E, W, [lerp(W[0], W[0] + cos(prim.a0 * D) * prim.len, 0.35), lerp(W[1], W[1] + sin(prim.a0 * D) * prim.len, 0.35)]], 8);
  const f = u => g * (17 - 9 * u) * (u > 0.9 ? (1 - u) * 10 : 1); // leading edge, then small coverts over it
  R.rib(arm, f, f, () => z + 20, u => f(u) * 0.6, P.round);
  const n = arm.length - 1, sd = Math.sign((E[0] - S[0]) * (W[1] - S[1]) - (E[1] - S[1]) * (W[0] - S[0])) || 1;
  for (let row = 2; row >= 0; row--) for (let i = 30; i >= 0; i--) { const k = (i + (row & 1) * 0.5) / 31 * n * 0.93, j = k | 0, p = arm[j], q = arm[j + 1], a = atan2(q[1] - p[1], q[0] - p[0]), d = (row - 1) * 7 * g;
    feather(R, lerp(p[0], q[0], k - j) + sin(a) * d * sd, lerp(p[1], q[1], k - j) - cos(a) * d * sd, a - sd * (0.45 + row * 0.28), 44 * g, 9 * g, -sd * 0.3, z + 24 + (2 - row) * 2, { blunt: 0.45, rip: 0 }); }
}
function raven(R, seed = 5) {
  const r = rng(seed);
  // far wing, behind
  wing(R, [560, 330], [486, 292], [500, 205], { n: 9, a0: 281, a1: 218, len: 196, w: 17, cv: -0.2 }, { n: 6, a0: 212, a1: 190, len: 150, w: 18, cv: -0.15 }, 6, 0.8);
  // wedge tail: middle feathers longest
  for (const i of [-4, 4, -3, 3, -2, 2, -1, 1, 0]) feather(R, 408, 520, (139 + i * 5.2) * D, 262 - abs(i) * 17, 17, 0.06 * i, 16 + (4 - abs(i)) * 1.2, { blunt: 0.78 });
  // legs
  const leg = (x, y, x1, y1, z) => {
    for (const k of [-1, 1, 0]) { const toe = spline([[x1, y1], [x1 + 24 + k * 13, y1 - 3 + k * 5], [x1 + 46 + k * 18, y1 + 6 + k * 5], [x1 + 54 + k * 18, y1 + 30 + k * 5]], 5);
      R.rib(toe, u => 9 * (1.12 - u), u => 9 * (1.12 - u), () => z + 8, u => 9 * (1.12 - u), P.round, 0.5, 0.9); }
    R.rib(spline([[x1, y1], [x1 - 20, y1 + 4], [x1 - 34, y1 + 24]], 5), u => 8 * (1.1 - u), u => 8 * (1.1 - u), () => z + 8, u => 8 * (1.1 - u), P.round);
    R.rib([[x, y], [(x + x1) / 2, (y + y1) / 2], [x1, y1]], () => 8.5, () => 8.5, () => z + 6, () => 8, P.round, 0.8, 0.8);
    for (let i = 0; i < 7; i++) feather(R, x - 22 + i * 7, y - 62 + abs(i - 3) * 3, (97 - i * 3) * D, 74 - abs(i - 3) * 9, 10, 0, z + 9 + i * 0.3, { blunt: 0.3, rip: 0.1 });
  };
  leg(520, 575, 548, 632, 10); leg(452, 590, 462, 640, 20);
  // body, breast to the right
  const body = spline([[392, 556], [430, 505], [492, 440], [545, 372], [590, 300], [622, 238]], 8);
  const bl = u => 20 + 54 * sin(PI * pow(min(1, u * 0.98), 0.8)) * (1 - 0.3 * u) + 28 * u * u, br = u => 16 + 82 * pow(sin(PI * pow(0.03 + 0.93 * u, 0.95)), 0.9) + 30 * u * u;
  R.rib(body, bl, br, () => 20, u => 20 + 32 * sin(PI * pow(u, 0.9)), P.round);
  // breast plumage follows the volume
  R.add = true;
  for (let j = 15; j >= 0; j--) for (let i = 0; i < 9; i++) { const t = 0.90 - j * 0.056, k = t * (body.length - 1) | 0, p = body[k], q = body[k + 1] || p, a = atan2(q[1] - p[1], q[0] - p[0]);
    const v = (i + (j & 1) * 0.5) / 8.5 * 1.6 - 0.62, d = v < 0 ? v * bl(t) : v * br(t);
    const x = p[0] - sin(a) * d, y = p[1] + cos(a) * d;
    const pts = sweep(x, y, a + PI - v * 0.5 + (r() - 0.5) * 0.15, 44, 0, 8), f = u => 10.5 * featherW(u, 0.35);
    R.rib(pts, f, f, () => 0, u => 3.4 * u * (u > 0.9 ? (1 - u) * 10 : 1), P.feather); }
  R.add = false;
  // near wing, raised to the left
  wing(R, [536, 372], [424, 380], [338, 262], { n: 10, a0: 257, a1: 187, len: 262, w: 22, cv: -0.24 }, { n: 8, a0: 183, a1: 146, len: 214, w: 22, cv: -0.16 }, 30);
  for (let j = 2; j >= 0; j--) for (let i = 0; i < 6; i++) feather(R, 536 - j * 30 + i * 6, 338 + i * 11 + j * 9, (150 - i * 5) * D, 84, 13, 0.1, 54 + (2 - j) * 3, { blunt: 0.4, rip: 0.1 });
  // head, in its own frame: origin skull centre, bill along +x, tilted up to call
  const m0 = R.m.slice(), hx = 632, hy = 222, rot = -0.24, c = cos(rot), n = sin(rot);
  const tr = (x, y) => [hx + x * c - y * n, hy + x * n + y * c], T = a => a.map(p => tr(p[0], p[1]));
  // shaggy throat, outermost first
  for (let row = 0; row < 6; row++) for (let i = 0; i < 10; i++) { const t = i / 9, p = tr(lerp(-44, 46, t) - row * 2 + (row & 1) * 4, lerp(86, 30, t) - row * 13 + 14);
    R.rib(sweep(p[0], p[1], (118 - 50 * t + (r() - 0.5) * 18) * D, 88 - 30 * t - row * 5, 0.25 - 0.5 * t, 8), u => 9.5 * pow(1 - u, 0.6) * (0.6 + u), u => 9.5 * pow(1 - u, 0.6) * (0.6 + u), u => 44 + row * 3 - u * 8, u => 8 * (1 - u * 0.7), P.ridge); }
  // lower mandible, tongue, upper mandible
  const low = T(spline([[14, 24], [52, 35], [88, 46], [116, 52]], 14)), up = T(spline([[16, -2], [58, -1], [96, 3], [124, 9], [140, 19]], 20));
  R.rib(low, u => 11 * pow(1.01 - u, 0.6), u => 19 * pow(1.01 - u * u, 0.8), () => 40, u => 15 * (1.1 - u), P.round);
  R.rib(T(spline([[30, 16], [58, 21], [80, 24]], 5)), u => 5 * (1.1 - u), u => 5 * (1.1 - u), () => 36, u => 7 * (1.1 - u), P.round);
  R.rib(up, u => 31 * pow(1.002 - pow(u, 2.3), 0.8), u => 18 * pow(1.002 - pow(u, 1.8), 0.85), () => 46, u => 25 * pow(1.03 - u, 0.5), P.round);
  R.rib(T(spline([[30, 12], [60, 11], [92, 12], [118, 17]], 6)), u => 2.6 * (1.1 - u), u => 2.6 * (1.1 - u), () => 56, () => 4, P.round); // cutting edge
  // skull
  const hp = tr(-4, 0); R.boss(hp[0] - 2, hp[1] + 3, 64, 46, 40, 34, rot);
  R.add = true;
  for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) { const p = tr(18 - j * 15, -34 + i * 14 + (j & 1) * 7); const pts = sweep(p[0], p[1], rot + PI + (i - 2.5) * -0.16, 32, 0, 6), f = u => 6 * featherW(u, 0.2); R.rib(pts, f, f, () => 0, u => 1.5 * u * (u > 0.9 ? (1 - u) * 10 : 1), P.dome); }
  R.add = false;
  for (let j = 3; j >= 0; j--) for (let i = 0; i < 6; i++) { const p = tr(28 - j * 13, 6 + i * 8 + (j & 1) * 4); if (i > 4 && j < 1) continue; // cheek
    R.rib(sweep(p[0], p[1], rot + PI - 0.25 - i * 0.16, 30, -0.3, 7), u => 5.5 * featherW(u, 0.2), u => 5.5 * featherW(u, 0.2), u => 66 - i * 3.2 + (3 - j) * 0.8, u => 5, P.feather); }
  // crown, nape and cheek feathers run back into the neck and hide the join
  for (let j = 5; j >= 0; j--) for (let i = 0; i < 11; i++) { if (j < 2 && i & 1) continue; const t = (i + (j & 1) * 0.5) / 10.5, e = lerp(-1.45, 1.35, t), k = 0.16 + j * 0.182, p = tr(-4 - 62 * k * cos(e), 4 + 47 * k * sin(e));
    if (p[0] > 652 && p[1] > 200) continue; const dn = lerp(rot + PI - 0.35, 1.45, pow(t, 0.7) * (0.55 + j * 0.09));
    R.rib(sweep(p[0], p[1], dn + (r() - 0.5) * 0.16, 46 + j * 4, lerp(-0.6, 0.1, t), 9), u => 8.5 * pow(1 - u, 0.55) * (0.5 + u), u => 8.5 * pow(1 - u, 0.55) * (0.5 + u), u => 40 + 33 * sqrt(max(0, 1 - k * k)) + 3 - u * 7, u => 6 * (1 - u * 0.5), P.feather); }
  // bristles over the nostril
  for (let i = 0; i < 9; i++) { const p = tr(22, -25 + i * 4.6); R.rib(sweep(p[0], p[1], rot + (i - 3) * 0.045, 62 - abs(i - 3) * 5, 0.10, 7), u => 5 * (1.02 - u), u => 4.6 * (1.02 - u), u => 64 - u * 3, u => 6 * (1.02 - u), P.ridge); }
  // eye under a heavy brow
  const ey = tr(21, -13); R.boss(ey[0], ey[1], 12.5, 11, 62, 2); R.boss(ey[0], ey[1], 8, 8, 64, 10);
  R.rib(T(spline([[-2, -16], [14, -28], [38, -24]], 6)), u => 5 * sin(PI * (0.1 + 0.8 * u)), u => 5 * sin(PI * (0.1 + 0.8 * u)), () => 68, () => 6, P.round);
  R.m = m0;
}

/* ---- exported carvings ---- */

function strip(R, x0, y0, x1, y1, w, z) { const p = [[x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2], [x1, y1]], f = () => w; R.rib(p, f, f, () => z, () => w * 0.5, P.stem); }

export function pipeShade(w = 1024, h = 512, variant = 0) {
  const R = new Relief(w, h), s = w / 1024, sy = h / 512; R.at(0, 0, min(s, sy)); R.m = [s, 0, 0, sy, 0, 0];
  const B = (...a) => leaf(R, ...a);
  // hanging fringe behind
  B(40, 30, 92 * D, 430, { curl: -0.55, n: 9, w: 92, z: 3 });
  B(132, 240, 80 * D, 165, { curl: -1.2, n: 6, w: 58, z: 4 });
  B(232, 168, 84 * D, 190, { curl: 1.0, n: 6, w: 54, z: 4 });
  B(300, 130, 66 * D, 170, { curl: -1.5, n: 6, w: 56, z: 4 });
  if (variant === 0) { B(405, 100, 96 * D, 150, { curl: 1.3, n: 5, w: 46, z: 4 }); B(452, 60, 70 * D, 120, { curl: -1.1, n: 5, w: 38, z: 4 }); }
  // upper fillers that tie the scrolls to the frame
  B(215, 30, 120 * D, 110, { curl: 1.2, n: 5, w: 40, z: 5 }); B(250, 26, 40 * D, 110, { curl: -1, n: 5, w: 36, z: 5 });
  B(398, 26, 130 * D, 84, { curl: 1.2, n: 5, w: 30, z: 5 });
  volute(R, [128, 178], 98, 170 * D, 1.9, 1, { from: [34, 400, -80 * D], leaves: 4, leafLen: 92, w: 17, z: 20 });
  volute(R, [318, 138], 74, 200 * D, 1.75, -1, { from: [214, 112, 80 * D], leaves: 4, leafLen: 74, w: 13.5, z: 18 });
  if (variant === 0) volute(R, [436, 92], 44, 150 * D, 1.6, 1, { from: [392, 158, -70 * D], leaves: 3, leafLen: 50, w: 9.5, z: 16 });
  // frame strip with bead row
  strip(R, -10, 15, 1034, 15, 15.5, 10);
  for (let x = 502; x > 0; x -= 20) R.boss(x, 15, 7, 7, 18, 7);
  R.mirror();
  if (variant === 0) {
    const X = 512, Y = 176;
    B(X, Y - 20, 90 * D, 150, { curl: 0, n: 6, w: 56, z: 8 });
    for (const i of [-5, 5, -4, 4, -3, 3, -2, 2, -1, 1, 0]) { const a = -PI / 2 + i * 0.285, L = 128 - abs(i) * 5; // scallop ribs, hinge below
      R.rib(sweep(X, Y, a, L, i * 0.05, 14), u => 2.5 + 17 * u * (u > 0.86 ? sqrt(max(0, 1 - pow((u - 0.86) / 0.14, 2))) : 1), u => 2.5 + 17 * u * (u > 0.86 ? sqrt(max(0, 1 - pow((u - 0.86) / 0.14, 2))) : 1), u => 20 + 14 * sin(PI * 0.6 * u), u => 3 + 11 * u, P.round, 0.45, 0.35); }
    for (const q of [-1, 1]) volute(R, [X + q * 34, Y + 14], 21, q > 0 ? PI : 0, 1.3, q, { leaves: 0, w: 6.5, z: 30 });
    R.boss(X, Y + 2, 19, 16, 32, 15); for (let i = 0; i < 5; i++) R.boss(X, Y + 30 + i * 15, 8 - i, 8 - i, 26, 8);
  } else {
    // perch: a low double scroll slung between the big volutes
    for (const q of [-1, 1]) { volute(R, [512 + q * 104, 262], 27, -PI / 2, 1.5, q, { from: [512 - q * 12, 240, q > 0 ? 0 : PI], leaves: 3, leafLen: 34, w: 8, z: 14 }); B(512 + q * 104, 236, (q > 0 ? -38 : 218) * D, 84, { curl: q * 0.7, n: 5, w: 30, z: 6 }); }
    B(512, 244, 90 * D, 112, { curl: 0, n: 5, w: 46, z: 12 }); for (const q of [-1, 1]) B(512, 244, (90 - q * 42) * D, 82, { curl: -q * 0.6, n: 4, w: 32, z: 10 });
    R.at(512 * s - 440 * 0.335 * s, 25 * sy, 0.335 * s, 0, 14); raven(R);
    R.reset(); strip(R, 0, 15 * sy, w, 15 * sy, 15.5 * sy, 12); for (let x = 2; x < 1024; x += 20) R.boss(x * s, 15 * sy, 7 * s, 7 * s, 20, 7);
  }
  return R.toCanvas(66 * s);
}

export function crest(w = 1024, h = 768, variant = 0) {
  const R = new Relief(w, h), s = min(w / 1024, h / 768); R.at(0, 0, s);
  if (variant === 0) {
    leaf(R, 512, 742, -8 * D, 330, { curl: -0.7, n: 7, w: 70, z: 3 }); leaf(R, 512, 742, 188 * D, 330, { curl: 0.7, n: 7, w: 70, z: 3 });
    volute(R, [756, 672], 62, -95 * D, 1.75, 1, { from: [470, 660, 0], leaves: 4, leafLen: 62, w: 17, z: 12, start: 0.06, span: 0.5 });
    volute(R, [268, 672], 62, -85 * D, 1.75, -1, { from: [554, 660, PI], leaves: 4, leafLen: 62, w: 17, z: 12, start: 0.06, span: 0.5 });
    for (const a of [14, 166, 42, 138, 90]) leaf(R, 512, 668, a * D, a === 90 ? 84 : 128, { curl: (90 - a) * 0.008, n: 5, w: 46, z: 12 });
    R.boss(512, 668, 20, 16, 30, 12);
    strip(R, 170, 757, 850, 757, 11, 8);
    raven(R);
  } else {
    const L = (...a) => leaf(R, ...a);
    L(462, 640, 192 * D, 436, { curl: 0.9, n: 9, w: 96, z: 3 }); L(400, 560, 205 * D, 330, { curl: 1.3, n: 8, w: 84, z: 5 });
    L(392, 400, 200 * D, 240, { curl: 1.5, n: 7, w: 64, z: 5 });
    volute(R, [262, 560], 88, 60 * D, 1.8, 1, { from: [505, 706, 175 * D], leaves: 4, leafLen: 90, w: 17, z: 16 });
    volute(R, [318, 366], 62, 70 * D, 1.7, 1, { from: [404, 520, 210 * D], leaves: 4, leafLen: 70, w: 13, z: 16 });
    volute(R, [392, 214], 36, 80 * D, 1.5, 1, { from: [420, 330, 215 * D], leaves: 3, leafLen: 50, w: 9, z: 16 });
    strip(R, 130, 754, 900, 754, 14, 8);
    R.mirror();
    for (const q of [1, -1]) leaf(R, 512, 690, (90 + q * 62) * D, 110, { curl: -q * 1.2, n: 5, w: 44, z: 10 }); leaf(R, 512, 660, 90 * D, 92, { curl: 0, n: 5, w: 44, z: 14 });
    const el = []; for (let i = 0; i <= 72; i++) { const a = i / 72 * TAU; el.push([512 + 132 * cos(a), 462 + 176 * sin(a)]); }
    R.boss(512, 462, 130, 174, 12, 12);
    R.rib(el, () => 19, () => 17, () => 20, () => 17, P.stem);
    for (let i = 0; i < 44; i++) { const a = i / 44 * TAU; R.boss(512 + 110 * cos(a), 462 + 154 * sin(a), 5, 5, 22, 5); }
    // crown
    for (const i of [-2, 2, -1, 1, 0]) { const x = 512 + i * 46, H2 = 150 - abs(i) * 16; leaf(R, x, 268, (-90 + i * 13) * D, H2, { curl: i * 0.16, n: 4, w: 46, z: 16 }); const tx = x + sin((i * 15) * D) * H2 * 1.16; R.boss(tx, 268 - H2 * 1.02, 11, 11, 20, 11); }
    const band = spline([[396, 262], [450, 282], [512, 289], [574, 282], [628, 262]], 6); R.rib(band, () => 20, () => 20, () => 24, () => 12, P.stem);
    for (let i = -3; i <= 3; i++) R.boss(512 + i * 32, 289 - i * i * 2.6, i & 1 ? 7 : 11, 7.5, 36, 8);
    for (const q of [-1, 1]) volute(R, [512 + q * 40, 652], 28, -PI / 2, 1.4, q, { leaves: 0, w: 9, z: 26 });
  }
  return R.toCanvas(92 * s);
}

export function sideWing(w = 384, h = 1024) {
  const R = new Relief(w, h), s = min(w / 384, h / 1024); R.at(0, 0, s); R.m = [w / 384, 0, 0, h / 1024, 0, 0];
  const L = (...a) => leaf(R, ...a);
  L(14, 660, 62 * D, 340, { curl: 0.75, n: 9, w: 54, z: 3 });
  L(20, 330, 52 * D, 300, { curl: 0.9, n: 8, w: 76, z: 4 }); L(20, 130, -52 * D, 150, { curl: 1.1, n: 6, w: 50, z: 4 });
  L(20, 560, 40 * D, 190, { curl: 1.0, n: 6, w: 56, z: 4 });
  L(84, 356, -4 * D, 250, { curl: 1.1, n: 6, w: 70, z: 5 }); L(90, 620, 10 * D, 165, { curl: 1.1, n: 6, w: 54, z: 5 }); L(150, 110, -20 * D, 190, { curl: 1.2, n: 6, w: 62, z: 4 });
  volute(R, [176, 196], 108, 178 * D, 2.05, 1, { from: [14, 480, -58 * D], leaves: 5, leafLen: 100, w: 18, z: 20, span: 0.75 });
  volute(R, [136, 520], 74, 215 * D, 1.8, 1, { from: [14, 730, -72 * D], leaves: 5, leafLen: 78, w: 14, z: 18, span: 0.8 });
  volute(R, [88, 764], 46, 215 * D, 1.7, 1, { from: [12, 920, -75 * D], leaves: 4, leafLen: 54, w: 10, z: 16, span: 0.75 });
  L(12, 850, 78 * D, 160, { curl: 0.25, n: 7, w: 30, z: 8 });
  R.rib([[9, 0], [9, 500], [6, 1024]], u => 9.5, u => 10 - 6 * u, () => 10, () => 6, P.stem);
  return R.toCanvas(56 * s);
}

export function star(size = 512) {
  const R = new Relief(size, size), c = size / 2, Ro = c * 0.97, T = (x0, y0, z0, x1, y1, z1, x2, y2, z2) => R.tri(x0, y0, 0, 0, z0, 0, x1, y1, 0, 0, z1, 0, x2, y2, 0, 0, z2, 0, P.flat, 0, 0);
  const pt = (r, a) => [c + r * cos(a), c + r * sin(a)];
  for (const odd of [1, 0]) for (let i = 0; i < 4; i++) { const a = (i * 2 + odd) * PI / 4 - PI / 2, r = odd ? Ro * 0.80 : Ro, t = pt(r, a), zc = size * (odd ? 0.15 : 0.19);
    for (const q of [-1, 1]) { const n = pt(Ro * (odd ? 0.36 : 0.34), a + q * PI / 8 * (odd ? 1 : 1.0)); T(c, c, zc, t[0], t[1], size * 0.02, n[0], n[1], size * 0.02); } }
  const k = size / 512; for (let i = 0; i < 16; i++) { const p = pt(50 * k, i * TAU / 16); R.boss(p[0], p[1], 7 * k, 7 * k, 80 * k, 7 * k); }
  R.boss(c, c, 42 * k, 42 * k, 84 * k, 30 * k); R.boss(c, c, 15 * k, 15 * k, 112 * k, 12 * k);
  return R.toCanvas(128 * k);
}

/* ------------------------------------------------------------------- glass */

const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
function tint(c, r, v = 0.16) { // pane to pane variation: brightness, slight hue drift
  const [R0, G0, B0] = typeof c === 'string' ? hex(c) : c, k = 1 + (r() - 0.45) * v * 2, d = (r() - 0.5) * 26;
  return `rgb(${clamp(R0 * k + d, 4, 255) | 0},${clamp(G0 * k - d * 0.4, 4, 255) | 0},${clamp(B0 * k - d, 4, 255) | 0})`;
}
function glass(size) { const cv = mkCanvas(...size), x = cv.getContext('2d'); x.lineJoin = 'round'; return [cv, x]; }
const circ = (x, cx, cy, r) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); };
function poly(x, p) { x.beginPath(); for (const q of p) x.lineTo(q[0], q[1]); x.closePath(); }

// raven in profile for the glass, facing right; unit box, y down. 1 marks a sharp corner.
const RAVEN = [[1.05, .250, 1], [1.00, .150], [.89, .092], [.785, .085], [.70, .035], [.60, .018], [.50, .06], [.435, .15], [.37, .25], [.26, .385], [.16, .56], [.08, .74], [-.01, .90, 1], [-.09, 1.06, 1], [-.03, 1.085, 1], [.0, 1.15, 1], [.055, 1.10, 1], [.115, 1.11, 1], [.165, .97], [.25, .90], [.33, .875, 1], [.335, 1.0, 1], [.27, 1.045, 1], [.44, 1.045, 1], [.385, 1.0, 1], [.40, .87, 1], [.47, .85, 1], [.49, 1.0, 1], [.43, 1.045, 1], [.61, 1.045, 1], [.54, .995, 1], [.535, .82, 1], [.64, .72], [.72, .59], [.735, .50, 1], [.80, .525, 1], [.77, .45, 1], [.845, .46, 1], [.80, .39, 1], [.865, .38, 1], [.81, .325, 1], [.84, .298, 1], [.915, .290], [.99, .268, 1]];
function ravenPath(x) {
  const P0 = RAVEN, n = P0.length; x.beginPath(); x.moveTo(P0[0][0], P0[0][1]);
  for (let i = 0; i < n; i++) { const a = P0[(i + n - 1) % n], b = P0[i], c = P0[(i + 1) % n], d = P0[(i + 2) % n], k = 1 / 6;
    const b1 = b[2] ? [b[0], b[1]] : [b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k], c1 = c[2] ? [c[0], c[1]] : [c[0] - (d[0] - b[0]) * k, c[1] - (d[1] - b[1]) * k];
    x.bezierCurveTo(b1[0], b1[1], c1[0], c1[1], c[0], c[1]); }
  x.closePath();
}
function glassRaven(x, cx, cy, s, flip) {
  x.save(); x.translate(cx, cy); x.scale(flip ? -s : s, s); x.translate(-0.45, -0.58);
  ravenPath(x); x.fillStyle = '#000'; x.fill();
  // lines scratched out of the black paint
  x.strokeStyle = '#c98a1c'; x.lineWidth = 0.014; x.lineCap = 'round';
  for (const c of [[.52, .36, .36, .46, .22, .70, .06, .97], [.56, .44, .46, .60, .30, .74, .11, .94], [.55, .54, .48, .68, .36, .78, .18, .87], [.42, .36, .30, .46, .18, .62, .06, .82]]) { x.beginPath(); x.moveTo(c[0], c[1]); x.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); x.stroke(); }
  x.lineWidth = 0.011; x.beginPath(); x.moveTo(.80, .208); x.quadraticCurveTo(.90, .205, .985, .228); x.stroke();
  x.fillStyle = '#ffe9a8'; circ(x, .695, .135, .024); x.fill(); x.restore();
}

// one palette per month: ground, second ground, accent, medallion, light
const MONTHS = [
  ['#58bcff', '#1c62ea', '#d6f0ff', '#0d37c8', '#f2fbff'], ['#2c84ff', '#5a48dc', '#a9d4ff', '#7a1fc0', '#eef4ff'],
  ['#12b4a6', '#1d78de', '#9cf0b0', '#0a6ad0', '#f4ffe6'], ['#34cc55', '#0fa070', '#e6f56a', '#158f3a', '#ffffe0'],
  ['#1fc23c', '#7be02c', '#ff86b4', '#0f9a48', '#fff4f4'], ['#a8d81c', '#f0c81c', '#22a848', '#ff9420', '#fffbd2'],
  ['#ffcc1c', '#ffb010', '#fff2a0', '#f27a0a', '#fff6c0'], ['#ffa010', '#f47010', '#ffe680', '#d83c0c', '#fff0b4'],
  ['#f86418', '#d23210', '#ffc22c', '#b81820', '#ffe9b8'], ['#ea2018', '#be1030', '#ffa426', '#c81440', '#ffe2b0'],
  ['#c0144e', '#7a1cb0', '#ff8a4c', '#8a1670', '#ffdcd0'], ['#4226de', '#6a18c4', '#8fb6ff', '#2a18c0', '#eef0ff']];
const EMBLEM = [6, 6, 5, 5, 8, 8, 12, 10, 7, 5, 4, 6];

function rosette(x, cx, cy, r, n, rot, pal, rnd, lead) {
  for (let i = 0; i < n; i++) { const a = rot + i * TAU / n, w = TAU / n * 0.5; // outer wedges
    x.beginPath(); x.arc(cx, cy, r, a - w, a + w); x.lineTo(cx, cy); x.closePath(); x.fillStyle = tint(pal[i & 1 ? 0 : 3], rnd); x.fill(); x.lineWidth = lead; x.stroke(); }
  for (let i = 0; i < n; i++) { const a = rot + i * TAU / n, w = TAU / n * 0.42, q = r * 0.60; // petals
    x.beginPath(); x.moveTo(cx, cy); x.quadraticCurveTo(cx + q * cos(a - w), cy + q * sin(a - w), cx + r * 0.90 * cos(a), cy + r * 0.90 * sin(a)); x.quadraticCurveTo(cx + q * cos(a + w), cy + q * sin(a + w), cx, cy);
    x.fillStyle = tint(pal[i & 1 ? 2 : 4], rnd, 0.1); x.fill(); x.lineWidth = lead * 0.8; x.stroke(); }
  circ(x, cx, cy, r * 0.22); x.fillStyle = tint(pal[3], rnd); x.fill(); x.stroke();
}

export function roseWindow(size = 1024) {
  const [cv, x] = glass([size, size]), rnd = rng(1226), lead = 0.0044;
  const R = size / 2; x.translate(R, R); x.scale(R, R); x.strokeStyle = '#000';
  circ(x, 0, 0, 1); x.fillStyle = '#000'; x.fill(); // nothing below reaches past r = 0.99, and a clip here would cost 200 ms
  const pol = (r, a) => [r * cos(a), r * sin(a)], COB = '#1640e0', RUB = '#e01426';
  // ground glass behind the outer ring and the spandrels
  for (const [r0, r1, n] of [[0.655, 0.73, 72], [0.73, 0.80, 96]]) for (let i = 0; i < n; i++) { const a = -PI / 2 + i * TAU / n, b = a + TAU / n;
    x.beginPath(); x.arc(0, 0, r1, a, b); x.arc(0, 0, r0, b, a, true); x.closePath(); x.fillStyle = tint(i % 3 === 1 ? COB : RUB, rnd, 0.22); x.fill(); x.lineWidth = lead; x.stroke(); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 96; i++) { const a = -PI / 2 + (i + (j & 1) * 0.5) * TAU / 96, b = a + TAU / 96, pal = MONTHS[Math.floor((i + 4.5) / 8) % 12], r0 = 0.80 + j * 0.0633;
    x.beginPath(); x.arc(0, 0, r0 + 0.0633, a, b); x.arc(0, 0, r0, b, a, true); x.closePath(); const q = (i + j * 2) % 5; x.fillStyle = tint(q === 0 ? RUB : q === 2 ? COB : pal[q & 1], rnd, 0.2); x.fill(); x.lineWidth = lead; x.stroke(); }
  // petals
  const petal = new Path2D(); petal.moveTo(0.262, -0.057); petal.lineTo(0.60, -0.145);
  petal.bezierCurveTo(0.70, -0.168, 0.755, -0.100, 0.800, 0); petal.bezierCurveTo(0.755, 0.100, 0.70, 0.168, 0.60, 0.145); petal.lineTo(0.262, 0.057); petal.quadraticCurveTo(0.245, 0, 0.262, -0.057); petal.closePath();
  for (let m = 0; m < 12; m++) {
    const pal = MONTHS[m]; x.save(); x.rotate(-PI / 2 + m * TAU / 12);
    x.save(); x.clip(petal);
    // lozenge diaper
    const du = 0.058, dv = 0.046;
    for (let i = 0; i < 20; i++) for (let j = -4; j <= 4; j++) { const u = 0.24 + i * du / 2, v = (j + (i & 1) * 0.5) * dv; if (abs(v) > u * 0.27 + 0.03) continue;
      const k = (i + j * 2) % 7; poly(x, [[u - du / 2, v], [u, v - dv / 2], [u + du / 2, v], [u, v + dv / 2]]);
      x.fillStyle = tint(k === 0 ? pal[2] : (i & 1) ? pal[1] : pal[0], rnd, 0.2); x.fill(); x.lineWidth = lead * 0.85; x.stroke(); }
    // beaded border just inside the stone
    x.lineWidth = 0.066; x.strokeStyle = '#000'; x.stroke(petal); x.lineWidth = 0.056; x.strokeStyle = tint(pal[3], rnd, 0.1); x.stroke(petal);
    x.setLineDash([0.026, 0.030]); x.strokeStyle = tint(pal[0], rnd, 0.05); x.stroke(petal); x.setLineDash([0.008, 0.048]); x.lineDashOffset = -0.031; x.strokeStyle = pal[4]; x.stroke(petal); x.setLineDash([0.0055, 0.0225]); x.lineDashOffset = 0.002; x.strokeStyle = '#000'; x.stroke(petal); x.setLineDash([]); x.lineDashOffset = 0;
    x.restore();
    // medallions along the axis
    x.strokeStyle = '#000';
    const med = (u, r, n) => { circ(x, u, 0, r * 1.20); x.fillStyle = pal[4]; x.fill(); x.lineWidth = lead * 1.3; x.stroke();
      const nb = 20; for (let i = 0; i < nb; i++) { const a = i * TAU / nb; x.beginPath(); x.arc(u, 0, r * 1.19, a, a + TAU / nb); x.arc(u, 0, r, a + TAU / nb, a, true); x.closePath(); x.fillStyle = tint(i & 1 ? pal[4] : pal[2], rnd, 0.1); x.fill(); x.lineWidth = lead * 0.8; x.stroke(); }
      rosette(x, u, 0, r, n, 0, pal, rnd, lead); };
    med(0.628, 0.080, EMBLEM[m]); med(0.445, 0.044, 6);
    poly(x, [[0.315, 0], [0.348, -0.022], [0.381, 0], [0.348, 0.022]]); x.fillStyle = pal[4]; x.fill(); x.lineWidth = lead; x.stroke();
    x.lineWidth = 0.021; x.stroke(petal);
    x.restore();
    // roundel in the spandrel between petals, trefoil pierced
    x.save(); x.rotate(-PI / 2 + (m + 0.5) * TAU / 12); const nx = MONTHS[(m + 1) % 12];
    circ(x, 0.752, 0, 0.052); x.fillStyle = '#000'; x.fill();
    for (let i = 0; i < 3; i++) { const a = PI + i * TAU / 3; circ(x, 0.752 + 0.0215 * cos(a), 0.0215 * sin(a), 0.0195); x.fillStyle = tint(i ? (i & 1 ? pal[0] : nx[0]) : '#ffc93a', rnd); x.fill(); }
    circ(x, 0.752, 0, 0.010); x.fillStyle = '#fff3d0'; x.fill();
    x.restore();
  }
  // outer ring: 24 roundels, each taking the colour of its month
  for (let i = 0; i < 24; i++) { const a = -PI / 2 + (i + 0.5) * TAU / 24, [cx, cy] = pol(0.894, a), pal = MONTHS[Math.floor((i + 1) / 2) % 12], q = i & 1;
    circ(x, cx, cy, 0.090); x.fillStyle = '#000'; x.fill();
    for (let j = 0; j < 12; j++) { const b = a + j * TAU / 12; x.beginPath(); x.arc(cx, cy, 0.077, b, b + TAU / 12); x.arc(cx, cy, 0.056, b + TAU / 12, b, true); x.closePath(); x.fillStyle = tint(j % 3 ? (q ? RUB : COB) : '#ffd45a', rnd); x.fill(); x.lineWidth = lead * 0.9; x.stroke(); }
    rosette(x, cx, cy, 0.056, q ? 6 : 8, a, [pal[0], pal[1], pal[2], pal[1], pal[4]], rnd, lead * 0.8);
  }
  x.lineWidth = 0.020; circ(x, 0, 0, 0.990); x.stroke(); x.lineWidth = 0.014; circ(x, 0, 0, 0.806); x.stroke();
  // wedges between petal feet
  for (let m = 0; m < 12; m++) { const a = -PI / 2 + (m + 0.5) * TAU / 12; x.save(); x.rotate(a); for (let j = 0; j < 4; j++) { const u0 = 0.40 + j * 0.065, u1 = u0 + 0.065, h0 = (u0 - 0.37) * 0.035, h1 = (u1 - 0.37) * 0.035; poly(x, [[u0, -h0], [u1, -h1], [u1, h1], [u0, h0]]); x.fillStyle = tint(j & 1 ? RUB : '#ffb020', rnd); x.fill(); x.lineWidth = lead; x.stroke(); } x.restore(); }
  // centre: ravens on gold
  const rc = 0.236; circ(x, 0, 0, rc + 0.012); x.fillStyle = '#000'; x.fill();
  for (let i = 0; i < 36; i++) { const a = i * TAU / 36, b = a + TAU / 36; x.beginPath(); x.arc(0, 0, rc, a, b); x.arc(0, 0, rc - 0.026, b, a, true); x.closePath(); x.fillStyle = tint(i % 3 ? (i % 3 === 1 ? RUB : COB) : '#fff0c0', rnd); x.fill(); x.lineWidth = lead * 0.8; x.stroke(); }
  x.save(); circ(x, 0, 0, rc - 0.030); x.clip();
  for (let k = 0; k < 4; k++) for (let i = 0; i < 24; i++) { const a = (i + (k & 1) * 0.5) * TAU / 24, r0 = k * 0.053, r1 = r0 + 0.053; if (!k && i % 3) continue; const da = TAU / 24 * (k ? 1 : 3);
    x.beginPath(); x.arc(0, 0, r1, a, a + da); x.arc(0, 0, r0, a + da, a, true); x.closePath(); x.fillStyle = tint(k === 0 ? '#fff2b0' : k === 1 ? '#ffd858' : '#ffb41e', rnd, 0.12); x.fill(); x.lineWidth = 0.0022; x.strokeStyle = '#7a4a00'; x.stroke(); }
  x.strokeStyle = '#000';
  glassRaven(x, -0.110, -0.006, 0.180, false); glassRaven(x, 0.110, -0.006, 0.180, true);
  x.fillStyle = '#000'; x.fillRect(-0.21, 0.076, 0.42, 0.014);
  x.restore();
  paintWork(x, R, rnd, size); return cv;
}

// brush washes and bubbles: multiply-darken lightly, keeping colour; clipped to what is drawn
function paintWork(x, R, rnd, size, w = 2, h = 2, ox = -1, oy = -1) {
  x.save(); x.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 420; i++) { const px = ox + rnd() * w, py = oy + rnd() * h, a = rnd() * TAU, l = 0.01 + rnd() * 0.03; x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 0.0016 + rnd() * 0.0016; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + l * cos(a), py + l * sin(a), px + l * 1.6 * cos(a + 0.5), py + l * 1.6 * sin(a + 0.5)); x.stroke(); }
  x.restore();
}

export function lancet(w = 256, h = 1024, variant = 0) {
  const [cv, x] = glass([w, h]), rnd = rng(77 + variant * 31), s = w / 256; x.scale(s, h / 1024); const H = 1024, c = 128;
  const arch = (i) => { const p = new Path2D(), y = 236; p.moveTo(i, H - i); p.lineTo(i, y); p.bezierCurveTo(i, y - 110 + i * 0.3, 70 + i * 0.3, 50 + i, c, 2 + i * 1.5); p.bezierCurveTo(186 - i * 0.3, 50 + i, 256 - i, y - 110 + i * 0.3, 256 - i, y); p.lineTo(256 - i, H - i); p.closePath(); return p; };
  x.fillStyle = '#000'; x.fill(arch(0)); x.save(); x.clip(arch(7)); x.strokeStyle = '#000';
  const pale = ['#dfe9d6', '#e8ead0', '#cfe2dc', '#f0ecd6', '#d6e6c8', '#c8dcd8'], A = variant ? '#1a46dc' : '#d81a28', B = variant ? '#e0a01c' : '#1c48dc', C = variant ? '#d8202c' : '#22a04c';
  const du = variant ? 54 : 44, dv = variant ? 54 : 64;
  for (let i = -1; i < H / dv * 2 + 2; i++) for (let j = -1; j < 7; j++) { const X = c + (j - 3 + (i & 1) * 0.5) * du, Y = i * dv / 2;
    poly(x, [[X - du / 2, Y], [X, Y - dv / 2], [X + du / 2, Y], [X, Y + dv / 2]]); x.fillStyle = tint(pale[rnd() * 6 | 0], rnd, 0.07); x.fill(); x.lineWidth = 2.6; x.stroke();
    // painted leaf sprig
    x.strokeStyle = 'rgba(70,64,40,.55)'; x.lineWidth = 1.1; x.beginPath(); x.moveTo(X, Y + dv * 0.34); x.lineTo(X, Y - dv * 0.2); for (const q of [-1, 1]) for (const k of [0.14, -0.06]) { x.moveTo(X, Y + k * dv); x.quadraticCurveTo(X + q * du * 0.2, Y + k * dv, X + q * du * 0.2, Y + (k - 0.16) * dv); } x.stroke(); x.strokeStyle = '#000';
    if (!variant && !(i & 1) && (i >> 1) % 2 === 0 || variant && (i & 1)) { circ(x, X, Y, 6.5); x.fillStyle = tint((i >> 1) & 1 ? A : B, rnd); x.fill(); x.lineWidth = 2; x.stroke(); } }
  // border
  const b = arch(7); x.lineWidth = 56; x.stroke(b); x.lineWidth = 50; x.strokeStyle = B; x.stroke(b); x.setLineDash([24, 26]); x.strokeStyle = A; x.stroke(b); x.setLineDash([7, 43]); x.lineDashOffset = -34; x.strokeStyle = '#fff2c4'; x.stroke(b);
  x.setLineDash([2.4, 22.6]); x.lineDashOffset = 1; x.strokeStyle = '#000'; x.stroke(b); x.setLineDash([]); x.lineDashOffset = 0; x.lineWidth = 12; x.strokeStyle = '#000'; x.stroke(b);
  x.lineWidth = 2;
  for (const y of variant ? [250, 512, 774] : [214, 404, 594, 784]) { const pal = variant ? ['#3a7cff', '#1a3cd0', '#ffd24a', '#1a3cd0', '#f4f2ff'] : ['#ff5a30', '#c01428', '#ffd24a', '#c01428', '#fff4d8'];
    circ(x, c, y, 50); x.fillStyle = '#000'; x.fill(); for (let j = 0; j < 16; j++) { const a = j * TAU / 16; x.beginPath(); x.arc(c, y, 47, a, a + TAU / 16); x.arc(c, y, 36, a + TAU / 16, a, true); x.closePath(); x.fillStyle = tint(j & 1 ? C : '#ffe08a', rnd); x.fill(); x.stroke(); }
    rosette(x, c, y, 36, variant ? 6 : 8, -PI / 2, pal, rnd, 2); }
  for (let y = 130; y < H; y += 131) { x.fillStyle = '#000'; x.fillRect(0, y - 2.5 + (variant ? 1 : 51), 256, 5); } // iron saddle bars
  x.restore();
  return cv;
}
