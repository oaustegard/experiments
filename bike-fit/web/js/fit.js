// From the joints of each video frame to the angles of a bike fit. No DOM, so it also runs in Node (test/).
//
// A track is { w, h, frames: [{ t, k }] }: t in seconds, k the 26 joints of one frame as [x, y, score] rows in
// pixels, or null where no rider was found. `side` and `front` turn a track into numbers.
//
// The side view: every joint is fitted as a smooth function of the crank angle over all revolutions, and the
// angles are read off that mean stroke. One blurred frame then moves nothing, and the largest knee angle is not
// simply the noisiest one. The crank is also the ruler: its length in millimetres is known, its circle is seen.

// Halpe-26 joints, the order RTMPose returns them in
const N = { nose: 0, earL: 3, earR: 4, shoulderL: 5, shoulderR: 6, elbowL: 7, elbowR: 8, wristL: 9, wristR: 10, hipL: 11, hipR: 12, kneeL: 13, kneeR: 14, ankleL: 15, ankleR: 16, toeL: 20, toeR: 21, smallL: 22, smallR: 23, heelL: 24, heelR: 25 };
export const JOINTS = N;
const PARTS = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle", "heel", "toe"];
const BALL = .7;            // the pedal axle sits under the ball of the foot, this far from heel to big toe
const DEG = 180 / Math.PI, HARMONICS = 4, MIN_SCORE = .3;

// ---- small numerics ------------------------------------------------------------------------------------------------
export const median = (a) => { const b = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
/** The angle at b, in degrees, between the lines to a and c. */
export const angle = (a, b, c) => { const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1]; return Math.acos(clamp((ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy), -1, 1)) * DEG; };

function solve(A, b) {      // Gaussian elimination with pivoting; A is n rows of n
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const basis = (phi) => { const b = [1]; for (let k = 1; k <= HARMONICS; k++) b.push(Math.cos(k * phi), Math.sin(k * phi)); return b; };
// y as a smooth function of the crank angle, refitted a few times with less weight on what lies far off
function fourier(phi, y) {
  const at = phi.map(basis), n = at[0].length; let w = y.map((v) => (Number.isFinite(v) ? 1 : 0)), c = null;
  for (let round = 0; round < 4; round++) {
    const A = Array.from({ length: n }, () => new Array(n).fill(0)), r = new Array(n).fill(0);
    for (let i = 0; i < y.length; i++) if (w[i]) for (let a = 0; a < n; a++) { r[a] += w[i] * at[i][a] * y[i]; for (let b = 0; b < n; b++) A[a][b] += w[i] * at[i][a] * at[i][b]; }
    const next = solve(A, r); if (!next) return c; c = next;
    const e = y.map((v, i) => Math.abs(v - at[i].reduce((s, x, j) => s + x * c[j], 0))), s = 1.5 * Math.max(median(e) * 1.4826, .2);
    w = e.map((v) => (Number.isFinite(v) ? (v <= s ? 1 : s / v) : 0));
  }
  return c;
}
const read = (c, phi) => basis(phi).reduce((s, x, j) => s + x * c[j], 0);
// what to draw on a frame: the mean stroke at that crank angle, moved by whatever the joint does slowly on top of it
const slow = (c, phi, t, y) => smooth(t, y.map((v, i) => v - read(c, phi[i])), .45).map((v) => (Number.isFinite(v) ? v : 0));
const follow = (c, phi, t, y) => { const d = slow(c, phi, t, y); return phi.map((p, i) => read(c, p) + d[i]); };

// Weighted straight-line-plus-curve fit through the neighbours in time: smooths without flattening the peaks,
// and does not mind frames that came late or were skipped.
function smooth(t, y, half = .085) {
  return y.map((_, i) => {
    const S = [0, 0, 0, 0, 0], R = [0, 0, 0]; let n = 0;
    for (let j = i; j >= 0 && t[i] - t[j] <= half; j--) add(j); for (let j = i + 1; j < t.length && t[j] - t[i] <= half; j++) add(j);
    function add(j) { if (!Number.isFinite(y[j])) return; const d = (t[j] - t[i]) / half, w = (1 - Math.abs(d) ** 3) ** 3 + 1e-3; let p = w; for (let k = 0; k < 5; k++) { S[k] += p; if (k < 3) R[k] += p * y[j]; p *= d; } n++; }
    if (n < 2) return n ? R[0] / S[0] : NaN;
    if (n < 4) { const q = S[0] * S[2] - S[1] ** 2; return Math.abs(q) > 1e-9 ? (R[0] * S[2] - R[1] * S[1]) / q : R[0] / S[0]; }
    const c = solve([[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]], R); return c ? c[0] : R[0] / S[0];
  });
}

// ---- which leg is which --------------------------------------------------------------------------------------------
// A pose model sometimes gives the near leg's joints to the far leg. Of the two ways to read each frame, take the
// sequence in which the legs move least from frame to frame; reading a frame the other way costs a little.
function untangle(frames, unit) {
  const LEG = [[N.kneeL, N.kneeR], [N.ankleL, N.ankleR], [N.toeL, N.toeR], [N.heelL, N.heelR], [N.smallL, N.smallR]];
  const get = (k, s, j) => k[LEG[j][s]], move = (p, a, q, b) => { let m = 0; for (const s of [0, 1]) for (const j of [1, 2]) { const u = get(p, s ^ a, j), v = get(q, s ^ b, j); m += Math.hypot(u[0] - v[0], u[1] - v[1]); } return m; };
  let cost = [0, .3 * unit], back = [];
  for (let i = 1; i < frames.length; i++) {
    const next = [0, 0], from = [0, 0];
    for (const b of [0, 1]) { const c = [0, 1].map((a) => cost[a] + move(frames[i - 1].k, a, frames[i].k, b)); from[b] = c[1] < c[0] ? 1 : 0; next[b] = c[from[b]] + (b ? .3 * unit : 0); }
    cost = next; back.push(from);
  }
  let s = cost[1] < cost[0] ? 1 : 0, swapped = 0; const out = new Array(frames.length);
  for (let i = frames.length - 1; i >= 0; i--) {
    out[i] = frames[i]; if (s) { swapped++; const k = frames[i].k.map((p) => p); for (const [l, r] of LEG) [k[l], k[r]] = [k[r], k[l]]; out[i] = { ...frames[i], k }; }
    if (i) s = back[i - 1][s];
  }
  return { frames: out, swapped };
}

const seen = (track) => track.frames.filter((f) => f.k && PARTS.slice(3).every((p) => f.k[N[p + "L"]][2] > MIN_SCORE * .5 && f.k[N[p + "R"]][2] > MIN_SCORE * .5));
const series = (frames, joint, axis) => frames.map((f) => (f.k[joint][2] >= MIN_SCORE ? f.k[joint][axis] : NaN));
const ball = (heel, toe) => heel.map((h, i) => lerp(h, toe[i], BALL));

/** Which way a rider faces in one frame's joints: 1 to the right of the picture, -1 to the left, 0 when turned to the camera. */
export function facing(k) {
  const x = (a, b) => (k[a][0] + k[b][0]) / 2, y = (a, b) => (k[a][1] + k[b][1]) / 2, dx = x(N.shoulderL, N.shoulderR) - x(N.hipL, N.hipR), len = Math.hypot(dx, y(N.shoulderL, N.shoulderR) - y(N.hipL, N.hipR));
  return Math.abs(dx) < .3 * len ? 0 : Math.sign(dx);
}

export class FitError extends Error {}
const steady = (t, phi) => {      // the longest stretch in which the crank keeps turning forwards at much the same speed
  const step = t.map((_, i) => { const a = Math.max(0, i - 4), b = Math.min(t.length - 1, i + 4); return (phi[b] - phi[a]) / (t[b] - t[a]); }), typical = median(step.filter((v) => v > 2));
  let best = [0, -1], from = 0;
  for (let i = 0; i <= t.length; i++) { const ok = i < t.length && step[i] > .7 * typical && step[i] < 1.3 * typical && (i === 0 || t[i] - t[i - 1] < .4); if (!ok) { if (i - 1 - from > best[1] - best[0]) best = [from, i - 1]; from = i + (i < t.length && t[i] - t[i - 1] >= .4 ? 0 : 1); } }
  return best;
};

// ---- from the side -------------------------------------------------------------------------------------------------
/** o: { crank: mm, roll: how far the phone leaned clockwise, in degrees }. Throws FitError with a sentence for the rider. */
export function side(track, o = {}) {
  const crank = o.crank || 172.5; let F = seen(track);
  if (F.length < 30) throw new FitError("The rider was not found in enough of the video. Check that the whole body and both feet are in the picture, and that there is enough light.");
  const way = median(F.map((f) => facing(f.k)));
  if (!way) throw new FitError("This does not look like a view from the side. Put the camera level with the hips, looking straight at the side of the bike.");
  const near = way > 0 ? "R" : "L", far = way > 0 ? "L" : "R", unit = median(F.map((f) => Math.hypot(f.k[N["hip" + near]][0] - f.k[N["knee" + near]][0], f.k[N["hip" + near]][1] - f.k[N["knee" + near]][1])));
  const un = untangle(F, unit); F = un.frames;

  // turn the picture so that the rider faces right and the phone's lean is taken out; from here on y points down and x forwards
  const a = (o.roll || 0) / DEG, ca = Math.cos(a), sa = Math.sin(a), cx = track.w / 2, cy = track.h / 2, T = F.map((f) => f.t);
  const back = (p) => { const x = p[0] * way, y = p[1]; return [cx + x * ca + y * sa, cy - x * sa + y * ca]; };
  const path = {}; for (const s of [near, far]) for (const p of PARTS) { const x = series(F, N[p + s], 0), y = series(F, N[p + s], 1); path[p + (s === near ? "" : "Far")] = [x.map((v, i) => ((v - cx) * ca - (y[i] - cy) * sa) * way), y.map((v, i) => (x[i] - cx) * sa + (v - cy) * ca)]; }
  for (const s of ["", "Far"]) path["pedal" + s] = [0, 1].map((d) => ball(path["heel" + s][d], path["toe" + s][d]));

  // the crank angle: 0 at the top, 90 with the crank forward
  const P = [0, 1].map((d) => smooth(T, path.pedal[d])), mid = (v) => { const b = v.filter(Number.isFinite).sort((x, y) => x - y); return (b[Math.floor(b.length * .03)] + b[Math.floor(b.length * .97)]) / 2; };
  let c = [mid(P[0]), mid(P[1])], phi = null, on = null;
  const turn = () => { let q = NaN, k = 0; return T.map((_, i) => { const v = Math.atan2(P[0][i] - c[0], c[1] - P[1][i]); if (Number.isFinite(v)) { if (Number.isFinite(q)) { const d = v - q; if (d < -Math.PI) k++; else if (d > Math.PI) k--; } q = v; } return v + k * 2 * Math.PI; }); };
  phi = turn(); on = steady(T, phi);
  const revs = on[1] > on[0] ? (phi[on[1]] - phi[on[0]]) / 2 / Math.PI : 0;
  if (!(revs >= 3)) throw new FitError("There was not enough steady pedalling to measure. Keep pedalling at your usual pace until the recording stops.");

  // a camera held by hand drifts, a bottom bracket does not: follow the middle of the pedal's circle, one turn at a time
  const cut = (v) => v.slice(on[0], on[1] + 1), t = cut(T); phi = cut(phi); const q = [0, 1].map((d) => cut(P[d]));
  const drift = [0, 1].map((d) => phi.map((p) => { const lo = clamp(p - Math.PI, phi[0], phi.at(-1) - 2 * Math.PI), w = []; for (let i = 0; i < phi.length; i++) if (phi[i] >= lo && phi[i] <= lo + 2 * Math.PI && Number.isFinite(q[d][i])) w.push([phi[i], q[d][i]]); let s = 0, l = 0; for (let i = 1; i < w.length; i++) { const h = w[i][0] - w[i - 1][0]; s += h * (w[i][1] + w[i - 1][1]) / 2; l += h; } return l > 5 ? s / l : NaN; }));
  const rest = drift.map((v) => median(v)), J = {};
  for (const p in path) J[p] = [0, 1].map((d) => cut(path[p][d]).map((v, i) => v - (Number.isFinite(drift[d][i]) ? drift[d][i] - rest[d] : 0)));
  c = rest; phi = phi.map((_, i) => i).map((i) => Math.atan2(q[0][i] - (Number.isFinite(drift[0][i]) ? drift[0][i] : c[0]), (Number.isFinite(drift[1][i]) ? drift[1][i] : c[1]) - q[1][i]));

  // the mean stroke, in steps of 5 degrees
  const C = {}; for (const p in J) { const k = [0, 1].map((d) => fourier(phi, J[p][d])); if (!k[0] || !k[1]) throw new FitError("Some joints were hidden for most of the video. Check that the arm, hip, knee and foot nearest the camera stay in view."); C[p] = k; }
  const pose = (f) => Object.fromEntries(Object.keys(C).map((p) => [p, [read(C[p][0], f), read(C[p][1], f)]])), STEPS = 72, stroke = Array.from({ length: STEPS }, (_, i) => pose(i / STEPS * 2 * Math.PI));
  const radius = Math.sqrt((C.pedal[0][1] ** 2 + C.pedal[0][2] ** 2 + C.pedal[1][1] ** 2 + C.pedal[1][2] ** 2) / 2), mm = crank / radius;

  const A = (p) => ({ knee: angle(p.hip, p.knee, p.ankle), hip: angle(p.shoulder, p.hip, p.knee), torso: Math.atan2(p.hip[1] - p.shoulder[1], p.shoulder[0] - p.hip[0]) * DEG, shoulder: angle(p.hip, p.shoulder, p.elbow), elbow: angle(p.shoulder, p.elbow, p.wrist), ankle: angle(p.knee, p.ankle, [p.ankle[0] + p.toe[0] - p.heel[0], p.ankle[1] + p.toe[1] - p.heel[1]]) });
  const each = stroke.map(A), curve = (k) => each.map((e) => e[k]), top = (v) => v.reduce((b, x, i) => (x > v[b] ? i : b), 0), low = (v) => v.reduce((b, x, i) => (x < v[b] ? i : b), 0), knee = curve("knee"), hip = curve("hip"), iMax = top(knee), iMin = low(knee), quarter = pose(Math.PI / 2);
  // how much the same angle differs from one turn to the next
  const turns = [[], []]; { const sm = Object.fromEntries(["hip", "knee", "ankle"].map((p) => [p, [0, 1].map((d) => smooth(t, J[p][d]))])), k = t.map((_, i) => angle([sm.hip[0][i], sm.hip[1][i]], [sm.knee[0][i], sm.knee[1][i]], [sm.ankle[0][i], sm.ankle[1][i]])), n = Math.floor(revs), span = t.length / revs; for (let r = 0; r < n; r++) { const w = k.slice(Math.round(r * span), Math.round((r + 1) * span)).filter(Number.isFinite); if (w.length > 6) { turns[0].push(Math.max(...w)); turns[1].push(Math.min(...w)); } } }
  const len = (p, q) => median(stroke.map((s) => Math.hypot(s[p][0] - s[q][0], s[p][1] - s[q][1]))) * mm, thigh = len("hip", "knee"), shin = len("knee", "ankle");
  const m = {
    kneeMax: knee[iMax], kneeMin: knee[iMin], hipMin: Math.min(...hip), hipMax: Math.max(...hip), torso: mean(curve("torso")), shoulder: mean(curve("shoulder")), elbow: mean(curve("elbow")), ankleBottom: each[STEPS / 2].ankle, ankleRange: Math.max(...curve("ankle")) - Math.min(...curve("ankle")),
    kneeAhead: (quarter.knee[0] - quarter.pedal[0]) * mm, cadence: (revs / (t.at(-1) - t[0])) * 60, thigh, shin,
  };
  // the joints to draw on every frame, back in the pixels of the video. The leg moves as one piece, so that the knee angle
  // drawn is the one of the mean stroke and never passes the largest and smallest given
  const LEG = ["hip", "knee", "ankle"], sway = [0, 1].map((d) => { const e = LEG.map((p) => slow(C[p][d], phi, t, J[p][d])); return t.map((_, i) => mean(e.map((v) => v[i]))); });
  const draw = Object.fromEntries([...PARTS, "pedal"].map((p) => { const [x, y] = [0, 1].map((d) => (/shoulder|elbow|wrist/.test(p) ? follow(C[p][d], phi, t, J[p][d]) : phi.map((f, i) => read(C[p][d], f) + sway[d][i])).map((v, i) => v + (Number.isFinite(drift[d][i]) ? drift[d][i] - rest[d] : 0))); return [p, x.map((v, i) => back([v, y[i]]).map((q) => +q.toFixed(1)))]; }));
  // how far the leg is from where the mean stroke has it, in pixels: small on a frame that shows the stroke well
  const off = t.map((_, i) => { const s = pose(phi[i]), e = ["hip", "knee", "ankle"].reduce((z, p) => z + Math.hypot(J[p][0][i] - s[p][0], J[p][1][i] - s[p][1]), 0); return Number.isFinite(e) ? e / 3 : 99; });
  const flat = (p) => p.map((v, d) => +((v - c[d]) * mm).toFixed(1));      // millimetres from the bottom bracket, x forwards and y down
  return {
    view: "side", near, way, crank, roll: o.roll || 0, m, revs, frames: t.length, fps: (t.length - 1) / (t.at(-1) - t[0]), spread: { kneeMax: sd(turns[0]), kneeMin: sd(turns[1]) }, mmPerPx: mm, swapped: un.swapped / F.length,
    stroke: stroke.map((s) => Object.fromEntries([...PARTS, "pedal"].map((p) => [p, flat(s[p])]))), curves: { knee: knee.map((v) => +v.toFixed(1)), hip: hip.map((v) => +v.toFixed(1)) },
    bb: back(c), at: { bottom: iMax * 360 / STEPS, top: iMin * 360 / STEPS, forward: 90 },
    play: { t, crank: phi.map((v) => ((v * DEG) % 360 + 360) % 360), off, joints: draw }, window: [t[0], t.at(-1)],
  };
}

// ---- from the front ------------------------------------------------------------------------------------------------
/** How the knees travel, seen from ahead: sideways travel in mm and the lean of the path (positive: outwards at the top). */
export function front(track, o = {}) {
  const crank = o.crank || 172.5; let F = seen(track);
  if (F.length < 30) throw new FitError("The rider was not found in enough of the video. Check that the whole body and both feet are in the picture, and that there is enough light.");
  if (median(F.map((f) => Math.abs(facing(f.k)))) > 0) throw new FitError("This does not look like a view from the front. Stand the camera straight ahead of the front wheel.");
  const unit = median(F.map((f) => Math.abs(f.k[N.hipL][1] - f.k[N.shoulderL][1]))); F = untangle(F, unit).frames; const T = F.map((f) => f.t), out = {};
  // one foot is down when the other is up: their difference in height swings once a turn, and with its rate of change it makes a circle
  const y = { L: smooth(T, series(F, N.toeL, 1)), R: smooth(T, series(F, N.toeR, 1)) }, d = y.R.map((v, i) => v - y.L[i]), m0 = median(d), e = smooth(T, d).map((v) => v - m0), rate = e.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(e.length - 1, i + 1); return (e[b] - e[a]) / (T[b] - T[a]); }), scale = median(e.map(Math.abs)) / median(rate.map(Math.abs));
  let k = 0, p = NaN; let phi = e.map((v, i) => { const q = Math.atan2(rate[i] * scale, -v); if (Number.isFinite(q)) { if (Number.isFinite(p)) { if (q - p < -Math.PI) k++; else if (q - p > Math.PI) k--; } p = q; } return q + k * 2 * Math.PI; });
  const on = steady(T, phi), revs = on[1] > on[0] ? (phi[on[1]] - phi[on[0]]) / 2 / Math.PI : 0; if (!(revs >= 3)) throw new FitError("There was not enough steady pedalling to measure. Keep pedalling at your usual pace until the recording stops.");
  const cut = (v) => v.slice(on[0], on[1] + 1); phi = cut(phi); const t = cut(T), STEPS = 72, C = {};
  for (const s of ["L", "R"]) for (const j of ["hip", "knee", "ankle", "toe"]) { C[j + s] = [0, 1].map((a) => fourier(phi, cut(series(F, N[j + s], a)))); if (!C[j + s][0] || !C[j + s][1]) throw new FitError("The knees or feet were hidden for most of the video. Move the camera so that the handlebar does not cover them."); }
  const swing = (s) => { const v = Array.from({ length: STEPS }, (_, i) => read(C["toe" + s][1], i / STEPS * 2 * Math.PI)); return (Math.max(...v) - Math.min(...v)) / 2; }, mm = crank / ((swing("L") + swing("R")) / 2);
  // the crank angle of the right leg is phi, so the left one is half a turn on. In the picture the rider's left is on the right.
  for (const s of ["L", "R"]) {
    const off = s === "R" ? 0 : Math.PI, sign = s === "L" ? 1 : -1, mid = (C.ankleL[0][0] + C.ankleR[0][0]) / 2, P = Array.from({ length: STEPS }, (_, i) => { const f = i / STEPS * 2 * Math.PI - off; return [(read(C["knee" + s][0], f) - mid) * mm * sign, read(C["knee" + s][1], f) * mm]; });
    const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), mx = mean(xs), my = mean(ys), sxy = mean(P.map((q) => (q[0] - mx) * (q[1] - my))), syy = mean(ys.map((v) => (v - my) ** 2));
    out[s] = { travel: Math.max(...xs) - Math.min(...xs), tilt: Math.atan2(-sxy, syy) * DEG, stance: mx - (C["ankle" + s][0][0] - mid) * mm * sign, path: P.map(([x, y]) => [+x.toFixed(1), +(y - my).toFixed(1)]) };
  }
  const play = { t, crank: phi.map((v) => ((v * DEG) % 360 + 360) % 360), off: t.map(() => 0), joints: {} };
  for (const j in C) { const [x, y] = [0, 1].map((a) => follow(C[j][a], phi, t, cut(series(F, N[j], a)))); play.joints[j] = x.map((v, i) => [+v.toFixed(1), +y[i].toFixed(1)]); }
  return { view: "front", crank, m: { travelL: out.L.travel, travelR: out.R.travel, tiltL: out.L.tilt, tiltR: out.R.tilt, stanceL: out.L.stance, stanceR: out.R.stance, cadence: (revs / (t.at(-1) - t[0])) * 60 }, path: { L: out.L.path, R: out.R.path }, revs, frames: t.length, mmPerPx: mm, at: { bottom: 180, top: 0, forward: 90 }, play, window: [t[0], t.at(-1)] };
}

/** The same result for another crank length: everything in millimetres grows with it, no angle changes. */
export function rescale(r, crank) {
  const f = crank / r.crank, m = { ...r.m }; for (const k of ["kneeAhead", "thigh", "shin", "travelL", "travelR", "stanceL", "stanceR"]) if (k in m) m[k] *= f;
  const by = (p) => p.map((v) => +(v * f).toFixed(1)), out = { ...r, m, crank, mmPerPx: r.mmPerPx * f };
  if (r.stroke) out.stroke = r.stroke.map((s) => Object.fromEntries(Object.entries(s).map(([k, p]) => [k, by(p)]))); if (r.path) out.path = { L: r.path.L.map(by), R: r.path.R.map(by) }; return out;
}

// ---- what the numbers mean -----------------------------------------------------------------------------------------
// Ranges with a published source. H: Holliday & Swart 2021, table 2 (static, from fitters' books). R: the reference values
// of the Retül motion-capture system, as printed in table 2 of doi 10.1136/bmjsem-2021-001096 (mountain bikes).
// Knee and pedal ranges are used for every kind of bike.
export const KINDS = { race: "Road, fast", road: "Road, long days", mtb: "Mountain" };
export const RANGES = {
  kneeMax: { all: [138, 148], src: "R" }, kneeMin: { all: [67, 73], src: "R" }, kneeAhead: { all: [-35, -5], src: "R" },
  hipMin: { race: [55, 65], road: [55, 65], mtb: [66, 76], src: "H, R" }, torso: { race: [30, 45], road: [45, 55], mtb: [50, 65], src: "H, R" }, elbow: { race: [150, 160], road: [150, 160], src: "H" },
  ankleBottom: { all: [90, 100], src: "R" }, ankleRange: { all: [20, 30], src: "R" }, travel: { all: [5, 36], src: "R" }, tilt: { all: [-2, 4], src: "R" },
};
export const range = (key, kind) => RANGES[key]?.[kind] || RANGES[key]?.all || null;
/** How far a value lies outside its range: 0 inside, negative below, positive above, null without a range. */
export const outside = (key, v, kind) => { const r = range(key, kind); return !r || !Number.isFinite(v) ? null : v < r[0] ? v - r[0] : v > r[1] ? v - r[1] : 0; };
