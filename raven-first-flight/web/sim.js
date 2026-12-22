// A bird's body in air, and an optimiser that has to discover how to fly it.
//
// Nothing here says how fast a bird flaps, how far, or how it holds its wings. The simulator takes a
// body (mass, wing span, wing area) and a control vector, and integrates Newton's laws for the body in
// the vertical plane while blade-element aerodynamics act on the wings and tail. learner() is CMA-ES.
// The same file runs in the page's worker, on the page, and under Node for the published numbers.

export const G = 9.81, RHO = 1.225, NU = 1.46e-5;
const NS = 10;                       // strips per wing
const PI = Math.PI;

// ---- the body ------------------------------------------------------------------------------------

// Relative chord along the half span: broad arm, rounded hand. One shape for every species.
const shape = e => Math.pow(1 - Math.pow(e, 4), 0.6);
const ETA = [], SHAPE = [];
let shapeMean = 0;
for (let i = 0; i < NS; i++) { const e = (i + 0.5) / NS; ETA.push(e); SHAPE.push(shape(e)); shapeMean += shape(e) / NS; }

export function makeBird({ mass_kg: m, span_m: b, area_m2: S, passerine = false }, o = {}) {
  const AR = b * b / S;
  return {
    m, b, S, AR, g: o.g ?? G, rho: o.rho ?? RHO, nu: o.nu ?? NU,
    c0: S / b / shapeMean,                       // root chord, from the measured area
    J: (o.Jx ?? 1) * 3.76e-3 * Math.pow(m, 2.05),      // one wing about the shoulder (van den Berg & Rayner 1995)
    Sb: passerine ? 0.0129 * Math.pow(m, 0.614) : 0.00813 * Math.pow(m, 0.666),
    CDb: o.CDb ?? 0.2, kp: o.kp ?? 0.03, cf: o.cf ?? 2.66, kInd: o.kInd ?? 1.2,
    neg: o.neg ?? 0,                             // price of a joule the muscle absorbs, against 1 for a joule it does
    St: 0.15 * S, lt: 0.25 * b, zs: 0.03 * b, Iyy: m * Math.pow(0.08 * b, 2),
    // scales used to give every species the same launch: length b, time sqrt(b/g), speed at CL = 1
    tScale: Math.sqrt(b / (o.g ?? G)),
    U1: Math.sqrt(2 * m * (o.g ?? G) / ((o.rho ?? RHO) * S)),
  };
}

// ---- the control vector --------------------------------------------------------------------------
// Fourteen numbers, each searched as x in [0,1] between the limits given. The frequency limits are the
// same in hertz for every species, so a small bird is not told that it should flap faster.
export const GENES = [
  { k: 'f',    lo: Math.log(0.5), hi: Math.log(40), exp: true, label: 'wingbeats per second' },
  { k: 'amp',  lo: 0,    hi: 1.30, label: 'stroke half-amplitude (rad)' },
  { k: 'dih',  lo: -0.5, hi: 0.7,  label: 'mean wing elevation (rad)' },
  { k: 'tau',  lo: 0.3,  hi: 0.7,  label: 'share of the beat spent on the downstroke' },
  { k: 'inc',  lo: -0.2, hi: 0.5,  label: 'wing root incidence (rad)' },
  { k: 'wash', lo: -0.5, hi: 0.5,  label: 'steady twist, root to tip (rad)' },
  { k: 'tw',   lo: 0,    hi: 1.0,  label: 'beating twist, root to tip (rad)' },
  { k: 'twp',  lo: -PI,  hi: PI,   label: 'phase of the beating twist (rad)' },
  { k: 'fold', lo: 0,    hi: 0.7,  label: 'span folded away on the upstroke' },
  { k: 'xw',   lo: -0.12, hi: 0.12, label: 'wing position ahead of the centre of mass (spans)' },
  { k: 'tail', lo: -0.6, hi: 0.6,  label: 'tail angle (rad)' },
  { k: 'kth',  lo: 0,    hi: 2.0,  label: 'tail response to pitch' },
  { k: 'kq',   lo: 0,    hi: 2.0,  label: 'tail response to pitch rate' },
  { k: 'kv',   lo: 0,    hi: 3.0,  label: 'stroke response to sinking' },
];
export const ND = GENES.length;
export function decode(x) {
  const p = {};
  for (let i = 0; i < ND; i++) {
    const g = GENES[i], u = x[i] < 0 ? 0 : x[i] > 1 ? 1 : x[i], v = g.lo + u * (g.hi - g.lo);
    p[g.k] = g.exp ? Math.exp(v) : v;
  }
  return p;
}

// ---- the flight ----------------------------------------------------------------------------------

export const LAUNCH = { height: 20, time: 24, speed: 0.35, measureFrom: 0.5 };   // in spans, sqrt(b/g), U1

// Integrates one flight. rec(t, state) is called every step when given.
// Cost: positive muscle work, plus three times any mechanical energy (height and speed) lost over the
// measured second half, divided by weight times distance. Falling into the sea costs 3 to 7.
export function fly(bird, p, o = {}) {
  const { m, b, g, rho, nu, c0, J, AR, Sb, CDb, kp, cf, kInd, St, lt, zs, Iyy, tScale, U1, neg } = bird;
  const spb = o.stepsPerBeat ?? 48;
  const f = p.f, T = 1 / f, dt = Math.min(T / spb, 0.012 * tScale * (o.dtScale ?? 1));
  const tEnd = (o.time ?? LAUNCH.time) * tScale, H = (o.height ?? LAUNCH.height) * b, tM = tEnd * LAUNCH.measureFrom;
  const aW = 2 * PI * AR / (AR + 2), aT = 2 * PI * 1.5 / 3.5, half = b / 2, ds0 = half / NS;
  const x0 = o.init;
  let x = 0, z = 0, vx = x0 ? x0.vx : LAUNCH.speed * U1, vz = x0 ? x0.vz : 0, th = x0 ? x0.th : 0, q = 0, t = 0;
  let Wpos = 0, Waero = 0, Diss = 0, KEwPrev = null, xM = 0, eM = 0, wM = 0, started = false, crashed = false;
  let sumV = 0, nV = 0, steps = 0, maxQ = 0;
  const out = {};
  while (t < tEnd) {
    // wing kinematics
    const s = (t * f) % 1, down = s < p.tau;
    const ph = down ? PI * s / p.tau : PI + PI * (s - p.tau) / (1 - p.tau);
    const phd = down ? PI * f / p.tau : PI * f / (1 - p.tau);
    let amp = p.amp * (1 - p.kv * vz / U1); if (amp < 0) amp = 0; else if (amp > 1.3) amp = 1.3;
    const phi = p.dih + amp * Math.cos(ph), dphi = -amp * phd * Math.sin(ph);
    const sf = down ? 0 : Math.sin(ph - PI), fold = p.fold * sf * sf;
    const twist = p.wash + p.tw * Math.sin(ph + p.twp);
    const ct = Math.cos(th), st = Math.sin(th), cphi = Math.cos(phi), sphi = Math.sin(phi);
    // velocity of the body in body axes
    const u = vx * ct + vz * st, w = -vx * st + vz * ct, xw = p.xw * b;
    const span = 1 - fold, ds = ds0 * span, kI = kInd / (PI * AR * span);
    let Fx = 0, Fz = 0, M = 0, Q = 0, D0 = 0;
    for (let i = 0; i < NS; i++) {
      const r = ETA[i] * half * span, c = c0 * SHAPE[i], zz = zs + r * sphi;
      const Vc = u - q * zz, Vn = (w + q * xw) * cphi + r * dphi, V2 = Vc * Vc + Vn * Vn + 1e-9, V = Math.sqrt(V2);
      let al = p.inc + ETA[i] * twist - Math.atan2(Vn, Vc);
      if (al > PI) al -= 2 * PI; else if (al < -PI) al += 2 * PI;
      const sa = Math.sin(al), ca = Math.cos(al);
      const sig = 1 / (1 + Math.exp(-((al < 0 ? -al : al) - 0.28) / 0.04));   // stall near 16 degrees
      const cla = aW * sa, cl = (1 - sig) * cla + sig * 2.0 * sa * ca;
      const cd = cf / Math.sqrt(V * c / nu + 1) + (kp + kI) * cl * cl + sig * 2.0 * sa * sa;
      const qd = 0.5 * rho * V * c * ds;                       // times V below
      const L = qd * cl, D = qd * cd;                          // per unit speed
      const Fc = -L * Vn - D * Vc, Fn = L * Vc - D * Vn;
      Fx += Fc; Fz += Fn * cphi; Q += Fn * r;
      M += xw * Fn * cphi - zz * Fc; D0 += D * V2;
    }
    Fx *= 2; Fz *= 2; M *= 2; Q *= 2; D0 *= 2;
    const Paero = -Q * dphi;
    // tail
    let del = p.tail + p.kth * th + p.kq * q * tScale; if (del > 0.7) del = 0.7; else if (del < -0.7) del = -0.7;
    {
      const Vc = u, Vn = w - q * lt, V2 = Vc * Vc + Vn * Vn + 1e-9, V = Math.sqrt(V2);
      let al = del - Math.atan2(Vn, Vc); if (al > PI) al -= 2 * PI; else if (al < -PI) al += 2 * PI;
      const sa = Math.sin(al), ca = Math.cos(al), sig = 1 / (1 + Math.exp(-(Math.abs(al) - 0.4) / 0.06));
      const cl = (1 - sig) * aT * sa + sig * 2 * sa * ca, cd = 0.02 + cl * cl / (PI * 1.5) + sig * 2 * sa * sa;
      const qd = 0.5 * rho * V * St, L = qd * cl, D = qd * cd;
      const Fc = -L * Vn - D * Vc, Fn = L * Vc - D * Vn;
      Fx += Fc; Fz += Fn; M += -lt * Fn; D0 += D * V2;
    }
    const V = Math.sqrt(vx * vx + vz * vz), Db = 0.5 * rho * V * Sb * CDb;
    D0 += Db * V * V;
    const ax = (Fx * ct - Fz * st - Db * vx) / m, az = (Fx * st + Fz * ct - Db * vz) / m - g, aq = M / Iyy;
    // muscle: aerodynamic work plus the work of swinging the wings; absorbing work costs nothing
    const KEw = J * span * span * dphi * dphi;                 // both wings, 2 * 1/2 J w^2
    const Pin = KEwPrev === null ? 0 : (KEw - KEwPrev) / dt; KEwPrev = KEw;
    const P = Paero + Pin;
    if (P > 0) Wpos += P * dt; else Wpos -= neg * P * dt;
    Waero += Paero * dt; Diss += D0 * dt;
    if (!started && t >= tM) { started = true; xM = x; eM = g * z + 0.5 * V * V; wM = Wpos; out.zM = z; out.tM = t; }
    if (started) { sumV += V; nV++; }
    if (o.rec) o.rec(t, { x, z, vx, vz, th, q, phi, dphi, fold, twist, del, P, Paero, V, amp });
    vx += ax * dt; vz += az * dt; q += aq * dt;                // semi-implicit Euler
    x += vx * dt; z += vz * dt; th += q * dt; t += dt; steps++;
    if (Math.abs(q) * tScale > maxQ) maxQ = Math.abs(q) * tScale;
    if (z < -H) { crashed = true; break; }
    if (!(Math.abs(vx) < 1e3) || !(Math.abs(q) < 1e4)) { crashed = true; break; }
  }
  out.t = t; out.x = x; out.z = z; out.vx = vx; out.vz = vz; out.th = th; out.crashed = crashed; out.steps = steps;
  out.Waero = Waero; out.Diss = Diss; out.Wpos = Wpos;
  out.tumbled = Math.abs(th) > PI / 2;
  if (crashed || !started) { out.cost = 3 + 4 * (1 - t / tEnd); return out; }
  const V = Math.sqrt(vx * vx + vz * vz), e = g * z + 0.5 * V * V, d = x - xM, lost = Math.max(0, eM - e);
  out.speed = sumV / nV; out.dist = d; out.work = Wpos - wM; out.lost = lost * m; out.power = (Wpos - wM) / (t - out.tM);
  out.climb = (z - out.zM) / (t - out.tM);
  // cot is the published quantity. cost is what the learner ranks by: the same order, squeezed under 3 so that the
  // worst flight that stays up still beats the best one that ends in the sea.
  out.cot = (Wpos - wM + 3 * m * lost) / (m * g * Math.max(d, 0.05 * b));
  out.cost = 3 * out.cot / (3 + out.cot);
  if (out.tumbled) out.cost = Math.max(out.cost, 2) + 0.5;
  out.strouhal = f * b * Math.sin(Math.min(p.amp, PI / 2)) / out.speed;
  return out;
}

// ---- the learner: CMA-ES (Hansen 2016), full covariance ------------------------------------------

export function rng(seed) {                                    // mulberry32
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let spare = null;
  u.normal = () => { if (spare !== null) { const s = spare; spare = null; return s; } const r = Math.sqrt(-2 * Math.log(1 - u())), a2 = 2 * PI * u(); spare = r * Math.sin(a2); return r * Math.cos(a2); };
  return u;
}

function eigSym(A, n) {                                        // Jacobi
  const a = A.map(r => r.slice()), v = a.map((_, i) => a.map((_, j) => +(i === j)));
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) off += a[i][j] * a[i][j];
    if (off < 1e-22) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
    }
  }
  return { d: a.map((r, i) => r[i]), v };
}

export function learner(bird, { seed = 1, lambda = 32, sigma = 0.22, mean, simOpts, lock } = {}) {
  const n = ND, R = rng(seed), mu = lambda >> 1;
  const wr = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1)), ws = wr.reduce((a, b) => a + b), W = wr.map(w => w / ws);
  const mueff = 1 / W.reduce((a, w) => a + w * w, 0);
  const cc = (4 + mueff / n) / (n + 4 + 2 * mueff / n), cs = (mueff + 2) / (n + mueff + 5), c1 = 2 / ((n + 1.3) ** 2 + mueff);
  const cmu = Math.min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((n + 2) ** 2 + mueff)), damps = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (n + 1)) - 1) + cs;
  const chiN = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
  let m = mean ? mean.slice() : Array(n).fill(0.5), sig = sigma, pc = Array(n).fill(0), ps = Array(n).fill(0);
  let C = m.map((_, i) => m.map((_, j) => +(i === j))), B = C.map(r => r.slice()), Dg = Array(n).fill(1), gen = 0;
  const st = { gen: 0, best: null };
  st.step = () => {
    const pop = [];
    for (let k = 0; k < lambda; k++) {
      const zv = Array.from({ length: n }, () => R.normal()), y = Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) y[i] += B[i][j] * Dg[j] * zv[j];
      const x = m.map((v, i) => v + sig * y[i]);
      let pen = 0; for (const v of x) pen += v < 0 ? v * v : v > 1 ? (v - 1) ** 2 : 0;
      const r = fly(bird, lock ? { ...decode(x), ...lock } : decode(x), simOpts);
      pop.push({ x, y, r, cost: Number.isFinite(r.cost) ? r.cost + pen : 10 });
    }
    pop.sort((a, b) => a.cost - b.cost);
    const yw = Array(n).fill(0); for (let k = 0; k < mu; k++) for (let i = 0; i < n; i++) yw[i] += W[k] * pop[k].y[i];
    m = m.map((v, i) => v + sig * yw[i]);
    const tmp = Array(n).fill(0); for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += B[i][j] * yw[i]; tmp[j] = s / Dg[j]; }
    const k1 = Math.sqrt(cs * (2 - cs) * mueff); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += B[i][j] * tmp[j]; ps[i] = (1 - cs) * ps[i] + k1 * s; }
    const pn = Math.sqrt(ps.reduce((a, v) => a + v * v, 0)), hs = pn / Math.sqrt(1 - Math.pow(1 - cs, 2 * (gen + 1))) / chiN < 1.4 + 2 / (n + 1) ? 1 : 0;
    const k2 = hs * Math.sqrt(cc * (2 - cc) * mueff); pc = pc.map((v, i) => (1 - cc) * v + k2 * yw[i]);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = 0; for (let k = 0; k < mu; k++) s += W[k] * pop[k].y[i] * pop[k].y[j];
      C[i][j] = C[j][i] = (1 - c1 - cmu) * C[i][j] + c1 * (pc[i] * pc[j] + (1 - hs) * cc * (2 - cc) * C[i][j]) + cmu * s;
    }
    sig = Math.min(1, sig * Math.exp((cs / damps) * (pn / chiN - 1)));
    const e = eigSym(C, n); B = e.v; Dg = e.d.map(v => Math.sqrt(Math.max(v, 1e-16)));
    st.gen = ++gen; st.sigma = sig; st.mean = m;
    if (!st.best || pop[0].cost < st.best.cost) st.best = { x: pop[0].x, cost: pop[0].cost, r: pop[0].r, gen };
    return pop;
  };
  return st;
}
