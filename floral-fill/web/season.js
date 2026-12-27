// The life of a flower: it blooms, withers, loses its petals to the wind, stands bare, buds and opens again.
// Every flower has its own clock, f.age, in seconds. Below 0 it is in bloom with -age seconds left; from 0 on it goes through the
// stages below, and at LIFE it is in bloom again. What is drawn depends only on f.age and the clock of the wind, so a picture
// saved half way shows that moment. An eye (f.tag) never withers.
import { drawFlower, petals, petalPath, drawHeart, reachAt, clamp, smooth, hex, mix, css } from './draw.js';
export const LIFE = 15, AIR = 5.6;                                                             // seconds from the first wilting to full bloom; seconds a petal flies
export const SHED = [2.3, 6.6]; const WILT = 3, BARE = [6.3, 8.2], BUD = [7.3, 11.6], OPEN = [11, LIFE], TAU = 2 * Math.PI;
const span = (t, a, b) => smooth((t - a) / (b - a)), wrap = a => a - TAU * Math.round(a / TAU), lerp = (a, b, u) => a + (b - a) * u;
const dice = seed => { let s = (seed * 1e6 | 0) + 77; return () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((s ^ s >>> 14) >>> 0) / 4294967296; }; };

// ---- colours -------------------------------------------------------------------------------------------------------------
const seen = new Map(), rgb = c => { let v = seen.get(c); if (!v) { if (seen.size > 4000) seen.clear(); seen.set(c, v = c[0] === '#' ? hex(c) : c.match(/\d+/g).slice(0, 3).map(Number)); } return v; };
const toward = (a, b, u) => u <= 0 ? a : css(mix(rgb(a), b, u)); export const dry = (c, w) => { if (w <= 0) return c; const v = rgb(c), g = .3 * v[0] + .59 * v[1] + .11 * v[2]; return css(mix(v, [g * .62 + 58, g * .56 + 34, g * .42 + 16], w)); };

// ---- the wind: always the same way, in gusts. blown(t) is how far it has gone by the time t, in seconds of steady wind. ---------
export const gust = t => 1 + .5 * Math.sin(.47 * t) + .3 * Math.sin(1.21 * t + 1), blown = t => t - .5 / .47 * Math.cos(.47 * t) - .3 / 1.21 * Math.cos(1.21 * t + 1);

// ---- what never changes about a flower: its place in the round, when each petal goes, and how it flies ----------------------
function prepare(p) { const own = p.flowers.filter(f => !f.tag), many = own.reduce((s, f) => s + (f.petals ||= petals(f)).length, 0) * AIR / (LIFE + 13), share = clamp(42 / Math.max(1, many), .22, 1);     // about 42 petals in the air; the others shrivel
  own.forEach((f, i) => { const R = dice(f.k + .13), e = p.edges[f.edge]; f.axis = f.spin;                                      // a bud points on along its stem
    if (e) { const P = e.pts, n = P.length / 2, far = j => Math.hypot(P[2 * j] - f.x, P[2 * j + 1] - f.y), rev = far(0) < far(n - 1); let j = rev ? 0 : n - 1; const step = rev ? 1 : -1; while (P[2 * (j + step)] !== undefined && far(j) < .7 * f.size) j += step; if (far(j) > 1e-3) f.axis = Math.atan2(f.y - P[2 * j + 1], f.x - P[2 * j]); }
    f.stay = 9 + 8 * R(); f.age = -.3 - ((i * .618034) % 1) * (LIFE + f.stay - 3);                                             // the first starts at once, the others spread over a whole round
    for (const q of f.petals) { q.off = lerp(...SHED, R()); q.fly = R() + .3 * q.L < share * 1.25; q.speed = .65 + .7 * R(); q.lift = -.22 + .62 * R(); q.turn = (R() < .5 ? -1 : 1) * (.5 + 1.3 * R()); q.flip = 1.6 + 2.2 * R(); q.rate = 1.5 + 1.2 * R(); q.ph = TAU * R(); q.droop = .30 * (R() - .5); } }); }

// Moves the flowers of p on by dt seconds. T: age of the plant. on: let new ones wither; when it is off, those under way finish at
// twice the pace and then stay in bloom. True while something still moves. p.loose: [flower, petal] for each petal that just came off.
export function pass(p, dt, on, T) { if (!p.life) { if (!on) return false; p.life = { clock: 0, air: 0 }; prepare(p); } const L = p.life, rate = on ? 1 : 2; L.clock += dt * rate; L.air = clamp(L.air + (on ? dt : -dt) / 1.5, 0, 1); let busy = on || L.air > 0; p.loose = [];
  for (const f of p.flowers) { if (f.tag) continue; f.rock = L.air * .05 * gust(L.clock) * Math.sin(L.clock * 1.7 - (f.x + .4 * f.y) / p.r * .12); if (T < f.t + 2.4 || (!on && f.age <= 0)) continue;
    const was = f.age; f.age += dt * rate; if (f.age > SHED[0] && was < SHED[1]) for (const q of f.petals) if (q.fly && was < q.off && f.age >= q.off) p.loose.push([f, q]); if (f.age >= LIFE) f.age = -f.stay; if (f.age > 0) busy = true; }
  return busy; }

// ---- one flower -----------------------------------------------------------------------------------------------------------
// How a petal hangs while the flower withers: angle, length, width.
export function hang(f, q, age) { const w = span(age, 0, WILT), a = q.a + q.droop * w + .12 * Math.sin((age - q.off) * 10) * span(age, q.off - 1.2, q.off), sx = 1 - .16 * w, sy = 1 - .40 * w; return { a, sx, sy, w }; }
const TIP = [[0, 0], [.17, .62], [.45, 1], [.78, .52], [.97, .08], [1, 0], [.97, -.08], [.78, -.52], [.45, -1], [.17, -.62]];       // a petal still folded in the bud
export function unfold(f, q, age) { const g = span(age, ...BUD), u = span(age, ...OPEN), h = q.L ? span(u, .16 * q.L, 1) : g, len = .80 * f.size, wid = .31 * f.size, a = f.axis + wrap(q.a - f.axis) * lerp(.055, 1, u), pts = u >= 1 ? q.pts : q.pts.map((v, i) => [lerp(TIP[i][0] * len, v[0], u), lerp(TIP[i][1] * wid, v[1], u)]);
  let k = 1; if (!q.L && u < 1) for (const [x, y] of pts) { const d = Math.hypot(x, y); if (d > 1e-6) k = Math.min(k, reachAt(f, a + Math.atan2(y, x)) * .985 / d); } return { a, h: h * k, pts, g, u }; }      // it stays in the flower's own cell on the way
function sepal(pen, M, f, a, len, wid) { const c = Math.cos(a), s = Math.sin(a), at = (x, y) => { M.put(f.x + c * x - s * y, f.y + s * x + c * y); return [M.X, M.Y]; }, o = at(0, 0), t = at(len, 0), l = at(len * .42, wid), r = at(len * .42, -wid); pen.begin(); pen.move(...o); pen.quad(...l, ...t); pen.quad(...r, ...o); pen.close(); }
export function drawLiving(pen, M, f, T, r, pal, k = M.scale) { if (f.tag || !(f.age > 0)) { drawFlower(pen, M, f, T, r, pal, k); return; } const G = smooth((T - f.t) / 1.2), y = f.age, green = pal.sepal || pal.ink, sway = (f.sway || 0) + (f.rock || 0); if (G <= 0) return;
  const star = span(y, .1, 2.2) * (1 - span(y, BARE[0] + .3, BARE[1])) * G; if (star > .01) for (let i = 0; i < 5; i++) { const a = f.axis + sway + (i + .5) * TAU / 5, len = Math.min(.62 * f.size, reachAt(f, a) * .9) * star; sepal(pen, M, f, a, len, len * .34); pen.fill(green); pen.stroke(pal.bg, r * .02 * k); }
  if (y < SHED[1]) for (const q of f.petals) { if (y >= q.off) continue; const { a, sx, sy, w } = hang(f, q, y), h = G * (q.fly ? 1 : 1 - span(y, q.off - 1.3, q.off)); if (h <= .02) continue; petalPath(pen, M, f.x, f.y, a + sway, q.pts, sx * h, sy * h); pen.fill(dry(pal.bloom[q.c], .38 * w)); pen.stroke(q.L ? dry(pal.bloom[Math.max(0, q.c - 1)], .5 * w) : pal.bg, r * (q.L ? .018 : .03) * k); }
  if (y > BUD[0]) { let g = 0, u = 0; for (const q of f.petals) { const s = unfold(f, q, y); g = s.g; u = s.u; const h = s.h * G; if (h <= .02) continue; petalPath(pen, M, f.x, f.y, s.a + sway, s.pts, h, h); pen.fill(toward(pal.bloom[q.c], rgb(green), .45 * (1 - g))); pen.stroke(q.L ? pal.bloom[Math.max(0, q.c - 1)] : pal.bg, r * (q.L ? .018 : .03) * k); }
    const cup = g * (1 - span(u, .08, .75)) * G; if (cup > .02) for (const d of [-1, 1, 0]) { sepal(pen, M, f, f.axis + sway + d * (.34 + 1.2 * u), .46 * f.size * cup, .17 * f.size * cup); pen.fill(green); } }
  const seed = y < BUD[0] + 1 ? 1 - span(y, ...BARE) : span(span(y, ...OPEN), .5, 1); if (seed * G > .02) drawHeart(pen, M, f, f.size * .17 * seed * G, false, { ...pal, pollen: dry(pal.pollen, y < BUD[0] + 1 ? .8 * span(y, 0, 5) : 0) }, k); }

// ---- the petals in the air --------------------------------------------------------------------------------------------------
// Where a petal is t seconds after it came off: middle, angle, length and width. wind: units of the plant a steady wind covers in a second.
export function adrift(f, q, t, clock, wind) { const s = hang(f, q, q.off), len = q.pts[4][0], m = .55 * len, d = (blown(clock) - blown(clock - t)) * smooth(t / 1.2) * q.speed, tum = Math.cos(q.flip * t * smooth(t / 1.5)), z = (1 + .6 * smooth(t / 2.2)) * (1 - smooth((t - AIR + 1.5) / 1.5));
  return { x: f.x + Math.cos(s.a) * m * s.sx + wind * d, y: f.y + Math.sin(s.a) * m * s.sx + wind * (d * q.lift + .17 * smooth(t / 1.4) * Math.sin(t * q.rate + q.ph)), a: s.a + q.turn * t * smooth(t / .9), m, sx: s.sx * z, sy: s.sy * z * Math.max(.14, Math.abs(tum)), back: tum < 0, up: smooth(t / 1.6) * z }; }
export function drawAdrift(pen, M, p, T, pal, wind, k = M.scale) { if (!p.life) return; for (const f of p.flowers) { if (f.tag || !(f.age > SHED[0]) || f.age > SHED[1] + AIR) continue; const G = smooth((T - f.t) / 1.2), own = f.pal || pal; if (G <= 0) continue;
    for (const q of f.petals) { const t = f.age - q.off; if (!q.fly || t < 0 || t >= AIR) continue; const s = adrift(f, q, t, p.life.clock, wind), sx = s.sx * G, sy = s.sy * G; if (sx < .02) continue;
      if (pen.c) { const h = f.size * .30 * s.up; petalPath(pen, M, s.x + h * .5, s.y + h, s.a, q.pts, sx, sy, s.m); pen.fill('rgba(18,12,28,.17)'); }          // its shadow, on the screen and in a PNG only
      const c = dry(own.bloom[q.c], lerp(.38, .22, smooth(t / 1.5))); petalPath(pen, M, s.x, s.y, s.a, q.pts, sx, sy, s.m); pen.fill(s.back ? toward(c, [255, 250, 240], .22) : c); pen.stroke(own.bg, p.r * .02 * k); } } }
// All flowers of a plant that lies flat, and above them the petals they have lost.
export function drawSeason(pen, M, p, T, pal, wind) { for (const f of p.flowers) if (!f.tag) drawLiving(pen, M, f, T, p.r, f.pal || pal); drawAdrift(pen, M, p, T, pal, wind); }
