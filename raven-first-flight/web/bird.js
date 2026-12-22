// The raven's body as a mesh, posed from the simulator's state. Lengths are in wing spans; pose() scales to metres.
// Body axes: X ahead, Y up, Z to the bird's right. Wings are laid out flat (s = out along the span, a = ahead),
// folded at the elbow and wrist in that plane, then twisted and flapped.

const D = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ---- body: rings from bill tip to tail root ------------------------------------------------------
//        x       y      half-width  half-height
const RINGS = [
  [0.258, -0.0105, 0.0006, 0.0008], [0.253, -0.0060, 0.0030, 0.0046], [0.241, -0.0008, 0.0052, 0.0094], [0.225, 0.0030, 0.0070, 0.0128],
  [0.210, 0.0056, 0.0096, 0.0150], [0.201, 0.0080, 0.0160, 0.0192], [0.187, 0.0112, 0.0222, 0.0242], [0.169, 0.0112, 0.0250, 0.0272],
  [0.150, 0.0062, 0.0262, 0.0304], [0.128, 0.0000, 0.0306, 0.0360], [0.102, -0.0040, 0.0392, 0.0424], [0.070, -0.0060, 0.0474, 0.0486],
  [0.034, -0.0075, 0.0508, 0.0510], [-0.006, -0.0070, 0.0492, 0.0484], [-0.046, -0.0050, 0.0440, 0.0416], [-0.084, -0.0020, 0.0370, 0.0326],
  [-0.118, 0.0010, 0.0296, 0.0232], [-0.150, 0.0030, 0.0220, 0.0140], [-0.184, 0.0030, 0.0130, 0.0050],
];
const AROUND = 16;

// ---- wing plan ------------------------------------------------------------------------------------
const SH = [0.030, 0.052], HUM = 0.088, FORE = 0.124, HAND = 0.066;       // shoulder (s, a), bone lengths
const HUM0 = -22 * D, FORE0 = 24 * D, HAND0 = -8 * D;                     // bone headings when spread, + is ahead
// outermost primary first: heading aft of the hand, length, half width, attachment from hand tip (0) to wrist (1)
const PRIM = [[-1, .142, .0075, 0], [4, .196, .0088, .04], [10, .226, .0094, .10], [17, .234, .0098, .18], [25, .224, .0102, .28], [35, .200, .0118, .40],
  [46, .180, .0128, .53], [57, .168, .0134, .67], [68, .160, .0138, .82], [77, .154, .0140, .96]];
const NSEC = 11, NTER = 5, ALONG = 6, FEATHERS = PRIM.length + NSEC + NTER;

function joints(flex) {                                                    // flex 0 spread, 1 closed
  const h = HUM0 - flex * 48 * D, f = FORE0 + flex * 46 * D, w = HAND0 - flex * 62 * D;
  const el = [SH[0] + HUM * Math.cos(h), SH[1] + HUM * Math.sin(h)], wr = [el[0] + FORE * Math.cos(f), el[1] + FORE * Math.sin(f)];
  return { h, f, w, el, wr, ti: [wr[0] + HAND * Math.cos(w), wr[1] + HAND * Math.sin(w)] };
}
function featherList(flex) {
  const j = joints(flex), out = [];
  const open = 1 - 0.62 * flex;
  PRIM.forEach(([aft, len, hw, at], k) => out.push({ root: [lerp(j.ti[0], j.wr[0], at), lerp(j.ti[1], j.wr[1], at)], dir: j.w - aft * D * open - flex * 6 * D, len, hw, finger: k < 6, k }));
  const secDir = i => lerp(-86, -97, i / (NSEC - 1)) * D - flex * 4 * D;
  for (let i = 0; i < NSEC; i++) { const t = (i + 0.4) / NSEC; out.push({ root: [lerp(j.wr[0], j.el[0], t), lerp(j.wr[1], j.el[1], t)], dir: lerp(secDir(i), j.w - 82 * D * open, 0.35 * flex * (1 - t)), len: lerp(.153, .150, t), hw: .0146, k: 10 + i }); }
  for (let i = 0; i < NTER; i++) { const t = (i + 0.6) / NTER; out.push({ root: [lerp(j.el[0], SH[0], t), lerp(j.el[1], SH[1] - .02, t)], dir: lerp(-98, -101, t) * D, len: lerp(.142, .116, t), hw: .0165, k: 21 + i }); }
  return { j, out };
}
const reach = flex => Math.max(...featherList(flex).out.map(f => f.root[0] + Math.cos(f.dir) * f.len));
const FLEX_N = 24, FLEX = Array.from({ length: FLEX_N + 1 }, (_, i) => reach(i / FLEX_N));
const SPREAD = 0.5 / FLEX[0];                                              // small stretch so the open wing spans exactly 1
const flexFor = fold => { const want = FLEX[0] * (1 - fold); for (let i = 1; i <= FLEX_N; i++) if (FLEX[i] <= want) return (i - (want - FLEX[i]) / (FLEX[i - 1] - FLEX[i])) / FLEX_N; return 1; };

// Feather outline: half width along the vane. Fingers are cut narrow over their outer half.
const vane = (u, finger) => (finger ? lerp(1.32, 0.80, clamp((u - 0.42) / 0.16, 0, 1)) : 1.12) * Math.pow(1 - Math.pow(Math.max(0, (u - 0.80) / 0.2), 2.4) * 0.96, 0.8) * Math.min(1, 0.45 + u * 3);

const COV_S = 11, COV_A = 7;
const VW = FEATHERS * ALONG * 3 + COV_S * (COV_A * 2 - 1);
// Flat wing for one flex: s, a, h (height off the wing plane), then normal (ns, na, nh), then a shade tag
function plan(flex) {
  const v = new Float32Array(VW * 7), { j, out } = featherList(flex); let o = 0;
  const put = (s, a, h, ns, na, nh, tag) => { v[o++] = s * SPREAD; v[o++] = a; v[o++] = h; v[o++] = ns; v[o++] = na; v[o++] = nh; v[o++] = tag; };
  for (const f of out) {
    const c = Math.cos(f.dir), s = Math.sin(f.dir), layer = 0.0028 - 0.00022 * f.k;
    for (let i = 0; i < ALONG; i++) { const u = i / (ALONG - 1), w = f.hw * vane(u, f.finger), sw = f.finger ? -0.010 * u * u : -0.004 * u * u;
      const px = f.root[0] + c * f.len * u - s * sw, pa = f.root[1] + s * f.len * u + c * sw;
      const camber = -0.012 * u * u;
      for (const e of [1, 0, -1]) { const tilt = 0.30 * e;                 // each vane is a shallow roof, so light separates the feathers
        put(px - s * w * e, pa + c * w * e, layer + camber + (e === 0 ? 0.0022 : e > 0 ? 0.0006 : -0.0016), -s * tilt, c * tilt, 1, 0.15 + 0.5 * u); } }
  }
  // arm, hand and coverts: an aerofoil lofted along the bones
  const stops = [[[0.004, SH[1] + 0.004], .118, .018], [SH, .116, .017], [[lerp(SH[0], j.el[0], .5), lerp(SH[1], j.el[1], .5) + .010], .112, .0155], [[j.el[0], j.el[1] + .016], .108, .0135], [[lerp(j.el[0], j.wr[0], .5), lerp(j.el[1], j.wr[1], .5) + .008], .100, .012], [[j.wr[0], j.wr[1] + .004], .088, .0105], [[lerp(j.wr[0], j.ti[0], .5), lerp(j.wr[1], j.ti[1], .5) + .002], .070, .008], [[j.ti[0], j.ti[1] + .001], .048, .005], [[j.ti[0] + .030 * Math.cos(j.w), j.ti[1] + .030 * Math.sin(j.w)], .020, .002]];
  const n = stops.length - 1;
  for (let i = 0; i < COV_S; i++) { const t = i / (COV_S - 1) * n, k = Math.min(n - 1, t | 0), q = t - k, A = stops[k], B = stops[k + 1];
    const e = [lerp(A[0][0], B[0][0], q), lerp(A[0][1], B[0][1], q)], ch = lerp(A[1], B[1], q), th = lerp(A[2], B[2], q);
    const lean = clamp((t - 4.5) / 4, 0, 1) * lerp(0.5, 0.15, flex);      // coverts on the hand run outward with the primaries
    for (let m = 0; m < COV_A * 2 - 1; m++) { const top = m < COV_A, w = top ? 1 - m / (COV_A - 1) : (m - COV_A + 1) / (COV_A - 1), x = w * w;   // trailing edge over the top to the nose, back underneath
      const y = th * (1.48 * Math.sqrt(x) - 0.63 * x - 0.85 * x * x), hh = top ? y + 0.0035 * Math.sin(Math.PI * x) : -y * 0.42 + 0.002 * Math.sin(Math.PI * x);
      const nx = clamp(1.0 - x * 2.6, -0.35, 1), nh = top ? 1 : -1;
      put(e[0] + ch * x * lean, e[1] - ch * x * (1 - 0.25 * lean), hh + (top ? 0.0030 : -0.0012), 0, nx * 0.75, nh * (0.35 + Math.min(1, x * 3)), top ? 0.05 : 0.0); } }
  return v;
}
const PLAN_N = 14, PLANS = Array.from({ length: PLAN_N + 1 }, (_, i) => plan(i / PLAN_N));

// ---- topology -------------------------------------------------------------------------------------
const NTAIL = 12, EYE_R = 4, EYE_N = 8, VR = RINGS.length * (AROUND + 1), VB = VR + 2 * EYE_R * EYE_N, VT = NTAIL * ALONG * 3;
export const VERTS = VB + VT + 2 * VW, STRIDE = 7;                          // position, normal, tag
const idx = [];
for (let i = 0; i < RINGS.length - 1; i++) for (let k = 0; k < AROUND; k++) { const a = i * (AROUND + 1) + k, b = a + AROUND + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
for (let e = 0; e < 2; e++) for (let i = 0; i < EYE_R - 1; i++) for (let k = 0; k < EYE_N; k++) { const a = VR + e * EYE_R * EYE_N + i * EYE_N + k, b = VR + e * EYE_R * EYE_N + i * EYE_N + (k + 1) % EYE_N; idx.push(a, a + EYE_N, b, b, a + EYE_N, b + EYE_N); }
const feathers = (base, n) => { for (let f = 0; f < n; f++) for (let i = 0; i < ALONG - 1; i++) for (let e = 0; e < 2; e++) { const a = base + (f * ALONG + i) * 3 + e, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); } };
feathers(VB, NTAIL);
for (let w = 0; w < 2; w++) { const base = VB + VT + w * VW; feathers(base, FEATHERS); const c0 = base + FEATHERS * ALONG * 3, m = COV_A * 2 - 1; for (let i = 0; i < COV_S - 1; i++) for (let k = 0; k < m - 1; k++) { const a = c0 + i * m + k, b = a + m; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
export const INDEX = idx;

const body = new Float32Array(VB * 7);
{ let o = 0; const shag = (x, c) => x > 0.095 && x < 0.165 && c < -0.2 ? 0.006 * Math.sin((x - 0.095) / 0.07 * Math.PI) * -c : 0;       // throat hackles
  for (let i = 0; i < RINGS.length; i++) { const [x, y, w, h] = RINGS[i], p = RINGS[Math.max(0, i - 1)], n = RINGS[Math.min(RINGS.length - 1, i + 1)], slope = ((n[2] + n[3]) - (p[2] + p[3])) / 2 / (p[0] - n[0] || 1);
    for (let k = 0; k <= AROUND; k++) { const a = k / AROUND * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), hh = h + shag(x, c); const nx = slope, ny = c / h, nz = s / w, l = Math.hypot(ny, nz), N = Math.hypot(nx, 1);
      body.set([x, y + c * hh, s * w, nx / N, ny / l / N, nz / l / N, x > 0.205 ? 0.9 : 0.02], o); o += 7; } }
  for (const z of [1, -1]) for (let i = 0; i < EYE_R; i++) for (let k = 0; k < EYE_N; k++) { const a = i / (EYE_R - 1) * Math.PI / 2, t = k / EYE_N * 2 * Math.PI, nx = Math.sin(a) * Math.cos(t), ny = Math.sin(a) * Math.sin(t), nz = Math.cos(a) * z, r = 0.0056; body.set([0.187 + nx * r, 0.0175 + ny * r, z * 0.0205 + nz * r * 0.75, nx, ny, nz, 1], o); o += 7; } }

// Where each vertex sits on the plumage, for texture: (toward the tail, around, kind). Kind 0 small feathers, 1 a long feather's vane, 2 bill and eye
export const MAP = new Float32Array(VERTS * 3);
{ let o = 0; const put = (a, b, c) => { MAP[o++] = a; MAP[o++] = b; MAP[o++] = c; }, long = n => { for (let f = 0; f < n; f++) for (let i = 0; i < ALONG; i++) for (const e of [1, 0, -1]) put(i / (ALONG - 1), e, 1); };
  for (const [x, , w, h] of RINGS) for (let k = 0; k <= AROUND; k++) put(-x / 0.016, k / AROUND * 26 * Math.min(1, (0.35 + (w + h) * 7)), x > 0.205 ? 2 : 0);
  for (let i = 0; i < 2 * EYE_R * EYE_N; i++) put(0, 0, 2); long(NTAIL);
  for (let w = 0; w < 2; w++) { long(FEATHERS); for (let i = 0; i < COV_S; i++) for (let m = 0; m < COV_A * 2 - 1; m++) { const u = m < COV_A ? 1 - m / (COV_A - 1) : (m - COV_A + 1) / (COV_A - 1); put(u * u * 7, i / (COV_S - 1) * 24, 0); } } }

// ---- pose -----------------------------------------------------------------------------------------
const NB = 16, cy = new Float32Array(NB + 1), cz = new Float32Array(NB + 1), ph = new Float32Array(NB + 1);
// q: { x, y, z, th, phi, dphi, fold, inc, twist, del, spread }; writes VERTS*7 floats at out[at]
export function pose(out, at, q, b) {
  const C = Math.cos(q.th), S = Math.sin(q.th), X = q.x, Y = q.y, Z = q.z; let o = at;
  const put = (x, y, z, nx, ny, nz, tag) => { out[o++] = X + (x * C - y * S) * b; out[o++] = Y + (x * S + y * C) * b; out[o++] = Z + z * b; out[o++] = nx * C - ny * S; out[o++] = nx * S + ny * C; out[o++] = nz; out[o++] = tag; };
  // the head stays level while the body pitches
  const hc = Math.cos(-q.th * 0.75), hs = Math.sin(-q.th * 0.75);
  for (let i = 0; i < body.length; i += 7) { let x = body[i], y = body[i + 1], nx = body[i + 3], ny = body[i + 4]; const w = clamp((x - 0.09) / 0.07, 0, 1);
    if (w > 0) { const c = 1 + (hc - 1) * w, s = hs * w, dx = x - 0.09, ex = 0.09 + dx * c - y * s, ey = dx * s + y * c, mx = nx * c - ny * s; ny = nx * s + ny * c; nx = mx; x = ex; y = ey; }
    put(x, y, body[i + 2], nx, ny, body[i + 5], body[i + 6]); }
  // tail: a wedge, longest in the middle
  const tc = Math.cos(-q.del), ts = Math.sin(-q.del), fan = (q.spread ?? 0.30);
  for (let f = 0; f < NTAIL; f++) { const e = (f + 0.5) / NTAIL * 2 - 1, an = e * fan, len = 0.192 - 0.062 * Math.pow(Math.abs(e), 1.35), ca = Math.cos(an), sa = Math.sin(an), lay = 0.004 - 0.0045 * Math.abs(e);
    for (let i = 0; i < ALONG; i++) { const u = i / (ALONG - 1), w = 0.0158 * vane(u, false) * (0.7 + 0.45 * u); for (const k of [1, 0, -1]) {
      const dx = -(u * len) * ca + sa * w * k, dz = u * len * sa + ca * w * k, dy = lay + (k === 0 ? 0.0016 : 0) - 0.010 * u * u, nk = 0.28 * k;
      put(-0.126 + dx * tc - dy * ts, 0.002 + dx * ts + dy * tc, dz + e * 0.016, -ts, tc, nk, 0.15 + 0.5 * u); } } }
  // wings
  const fx = clamp(flexFor(q.fold), 0, 1) * PLAN_N, k0 = Math.min(PLAN_N - 1, fx | 0), kt = fx - k0, P0 = PLANS[k0], P1 = PLANS[k0 + 1];
  const bend = clamp(-q.dphi * 0.016, -0.30, 0.34);                          // tips give a little with the load: for the eye only
  cy[0] = 0.018; cz[0] = 0.0; for (let i = 0; i <= NB; i++) { const s = i / NB; ph[i] = q.phi + bend * s * s; if (i) { const m = (ph[i] + ph[i - 1]) / 2, ds = 0.52 / NB; cy[i] = cy[i - 1] + Math.sin(m) * ds; cz[i] = cz[i - 1] + Math.cos(m) * ds; } }
  for (let side = 1; side >= -1; side -= 2) for (let i = 0; i < P0.length; i += 7) {
    const s = lerp(P0[i], P1[i], kt), a = lerp(P0[i + 1], P1[i + 1], kt), h = lerp(P0[i + 2], P1[i + 2], kt), ns = P0[i + 3], na = P0[i + 4], nh = P0[i + 5];
    const g = clamp(s / 0.52, 0, 1) * NB, gi = Math.min(NB - 1, g | 0), gt = g - gi, p = lerp(ph[gi], ph[gi + 1], gt), cp = Math.cos(p), sp = Math.sin(p);
    const tw = q.inc + q.twist * clamp(s * 2, 0, 1), ct = Math.cos(tw), st = Math.sin(tw), aa = a - 0.035;
    const x = 0.035 + aa * ct - h * st, hh = aa * st + h * ct, nx = na * ct - nh * st, nn = na * st + nh * ct;
    const y = lerp(cy[gi], cy[gi + 1], gt) + hh * cp, z = lerp(cz[gi], cz[gi + 1], gt) - hh * sp;
    put(x, y, z * side, nx, nn * cp + ns * sp, (ns * cp - nn * sp) * side, P0[i + 6]); }
  return o;
}
// Where the tip of the right (side 1) or left wing is, for the trail it draws.
export function tip(q, b, side) {
  const bend = clamp(-q.dphi * 0.016, -0.30, 0.34), s = 0.5 * (1 - q.fold), p = q.phi + bend * 0.45, C = Math.cos(q.th), S = Math.sin(q.th), y = 0.018 + s * Math.sin(p), x = -0.02 - 0.22 * q.fold;
  return [q.x + (x * C - y * S) * b, q.y + (x * S + y * C) * b, q.z + side * s * Math.cos(p) * b];
}
