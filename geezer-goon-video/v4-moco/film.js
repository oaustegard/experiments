// Runs inside the MoCo page. Puts the 2026-09-09 ride on the page's own roads and films it, one frame at a time.
// Each shot starts at the place the song's anchor table gives for its first frame and then moves at the speed that was ridden there.
import { Route, project } from "/js/rides.js";
import { Streets } from "/js/streets.js";
import { unpack } from "/js/data.js";
import { M } from "/js/build.js";
const G = globalThis.moco, { nav, bike, cam, U, T, region, state } = G, DT = 1 / 30, PRE = 45, V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
const WHO = ["angelo", "hulk", "gary", "phil", "karim", "sixth"];     // the page's six companions, in its order
let route, ride, toRoute, d = 0, shot = null, tick = 0, bag = null, bagAt = null;
const grid = (a, x) => { const u = clamp((x - ride.grid[0]) / 10, 0, a.length - 1.001), i = u | 0; return a[i] + (a[i + 1] - a[i]) * (u - i); };

const EXPOSE = 1.9;      // the page exposes this hour as dusk; the film wants the riders readable
export async function load(data) {
  U.uExp.value *= EXPOSE;
  ride = data; route = new Route({ name: "G2", points: data.points }); new Streets(await unpack("data/streets.bin.gz")).fit(route); route.turns = [];
  // metres along the activity -> metres along the fitted line: nearest point, then evened out over 100 m
  const near = data.points.map(([a, b]) => { const [x, y] = project(a, b); let m = 1e9, s = 0; for (let i = 0; i < route.n; i++) { const q = Math.hypot(route.X[i] - x, route.Y[i] - y); if (q < m) { m = q; s = i * route.step; } } return [s, m]; });
  const raw = data.grid.map((g) => { let i = data.d.findIndex((q) => q >= g); i = Math.max(1, i < 0 ? data.d.length - 1 : i); const f = clamp((g - data.d[i - 1]) / (data.d[i] - data.d[i - 1]), 0, 1); return mix(near[i - 1][0], near[i][0], f); });
  const even = raw.map((_, i) => { let v = 0, n = 0; for (let k = -Math.min(5, i, raw.length - 1 - i), e = -k; k <= e; k++) { v += raw[i + k]; n++; } return v / n; }); toRoute = (x) => grid(even, x);
  // the page rides on power; here the trace sets the pace
  const step = bike.step.bind(bike); bike.step = (dt) => { d += grid(ride.v, d) * dt; bike.v = Math.max(0, (toRoute(d) - (shot.meBack || 0) - bike.s) / dt); step(dt); bike.w = 300; };
  bike.input = () => ({ watts: 300, steer: 0, brake: 0 });
  const wait = performance.now(); while (!region.traffic && performance.now() - wait < 30000) await new Promise((r) => setTimeout(r, 100)); if (region.traffic) { region.traffic.cars.visible = region.traffic.bus.visible = false; region.traffic = null; }   // no cars: they pass through riders and ignore signals
  const off = near.map((q) => q[1]).sort((a, b) => a - b); return { L: route.L, medianOffset: off[off.length >> 1], p95: off[Math.floor(off.length * .95)] };
}

const P = (s) => { const [x, y, dx, dy] = route.pose(clamp(s, 0, route.L)); return { x, y, dx, dy }; };
const at = (s, side, h) => { const p = P(s), x = p.x + p.dy * side, y = p.y - p.dx * side; return V3(x, y, bike.level(p.x, p.y, G.ground.at(p.x, p.y) + 1, s) + h); };
const look = (p, q, fov) => { nav.p.copy(p); cam.position.copy(p); cam.up.set(0, 0, 1); cam.lookAt(q); cam.fov = fov; cam.updateProjectionMatrix(); };
// k: 0..1 through the shot; tl: seconds into it; s0: where the lead group was at the cut
const CAMS = {
  drone(k, tl, s0) { const s = bike.s + 10; U.uBare.value = 0; look(at(s0 - 40 + 13 * k, 14 + k, 31 - 3 * k), at(s + 24, -8, 11.5 - 1.5 * k), 60); },
  chase(k, tl) { const q = bike.pack.list[0], e = ease(k), a = mix(-1.0, -2.5, e), D = mix(4.4, 3.9, e), p = P(q.s), h = Math.atan2(p.dy, p.dx) + a * -1, c = V3(q.x + Math.cos(h) * D, q.y + Math.sin(h) * D, q.z + mix(1.1, 1.75, e)); U.uBare.value = 3; c.z = Math.max(c.z, G.ground.at(c.x, c.y) + .5); look(c, V3(q.x + p.dx * mix(.2, .8, e), q.y + p.dy * mix(.2, .8, e), q.z + 1.02), 46); },
  bars(k, tl) { const f = bike.figure, X = V3(Math.cos(bike.h), Math.sin(bike.h), 0); U.uBare.value = .6; const p = f.head.clone().addScaledVector(X, -.55); p.z += .1 + .008 * Math.sin(tl * 11); look(p, p.clone().addScaledVector(X, 8).add(V3(0, 0, 8 * Math.tan(bike.pitch) - 3.0)), 74); },
  roadside(k, tl, s0) { const s = s0 + 13, p = at(s, -3.6, 0); p.z = Math.max(p.z, G.ground.at(p.x, p.y)) + 1.0; U.uBare.value = 2; const f = P(bike.s + 1.5 - 12 * ease(clamp((tl - 2.6) / 4, 0, 1))), off = bike.off; look(p, V3(f.x + f.dy * off, f.y - f.dx * off, bike.z + 1.0), mix(38, 46, k)); },
};
// The lead rider's mesh has its shoulders cut away in first person, and the handlebar camera sits far enough back to see the cut. There the simple shapes stand in for it.
function plain(f, on) {
  if (!f.bodies) return; const body = f.bodies[0]; f.show0 ||= body.show; body.show = on ? function () { f.show0.call(this, false); } : f.show0; body.show(!on);
  for (const n of ["foot", "shin", "thigh", "hips", "torso", "upper", "fore", "neck"]) for (const m of [f.part[n] || []].flat()) for (const q of [m, m.twin]) Object.defineProperty(q, "visible", on ? { value: true, writable: true, configurable: true } : { get: () => false, set() {}, configurable: true });
}
export async function begin(sh, dist) {
  shot = sh; d = dist; const s1 = toRoute(dist); for (let i = 0; i < PRE; i++) d -= grid(ride.v, d) * DT;
  const at0 = P(s1); await region.settle({ x: at0.x, y: at0.y, z: 100 }, 2300); if (nav.ride) nav.ride = null;
  bike.start({ route, s: toRoute(d) - (sh.meBack || 0) }); nav.ride = { run: { update: (dt) => { bike.update(dt); film(); }, view: 0 } }; nav.chase = sh.id !== "bars"; const pack = bike.pack; pack.swap = 1e9;
  for (const f of [bike.figure, pack.bunch, ...(pack.figures || [])]) await f?.ready;      // until its mesh has loaded the page draws a figure from simple shapes
  plain(bike.figure, sh.id === "bars");
  if (!bag) { bag = pack.hulk.make((b) => { b.color(0x30343c, M.cloth).box(0, -.075, -.17, .29, .15, .42).box(0, -.165, -.14, .23, .05, .22).color(0xe9c46a, M.cloth).box(0, -.195, .0, .2, .012, .02); }); const st = pack.stand.bind(pack); pack.stand = (q, dt) => { q.pose.stand = q.i === 0 ? .8 : 0; st(q, dt); if (q.i === 0) bagAt = pack.bunch.part.torso.matrix.clone(); }; }
  pack.list.forEach((q, i) => { q.slot = sh.slots[WHO[i]]; q.s = bike.s + q.slot; q.v = grid(ride.v, d); q.pose.crank = i * 1.3; q.pose.roll = 0; q.pose.foot = 0; q.z = null; bike.lane(pack.pose(q.s), q); pack.stand(q, 0); });
  for (let i = 0; i < PRE; i++) bike.update(DT); tick = 0; shot.s0 = bike.s; G.setT(100 + sh.t0); return { d, s: bike.s, L: route.L };
}
// The view for the present frame; called by the page's frame function after the riders have moved.
function film() {
  const tl = tick * DT, k = clamp(tl / (shot.t1 - shot.t0), 0, 1); CAMS[shot.id](k, tl, shot.s0); cam.updateMatrixWorld(true);
  if (bag && bagAt) { const x = V3(), y = V3(), z = V3(); bagAt.extractBasis(x, y, z); bike.pack.hulk.put(bag, V3().setFromMatrixPosition(bagAt).addScaledVector(z, .24).addScaledVector(y, -.09), x, y, z); }
}
// Move on without drawing, or draw. Returns what the overlay needs.
export function skip(n) { for (let i = 0; i < n; i++) { bike.update(DT); tick++; } }
export function draw(first) {
  if (!first) tick++; const o = tick * 33.4 + 1e7 + shot.t0 * 1e3; G.frame(o, first ? 1e-6 : DT); const q = bike.pack.list[0], v = V3(q.x, q.y, q.z + 1.75).project(cam);
  return { d, v: grid(ride.v, d), clock: grid(ride.clock, d), angelo: v.z < 1 ? [(v.x + 1) / 2, (1 - v.y) / 2] : null };
}
