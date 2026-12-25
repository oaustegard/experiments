// Runs inside the MoCo page. Puts the 2026-09-09 ride on the page's own roads and films it, one frame at a time.
// Each shot of shots.json starts at its own place on the ride and moves at the speed that was ridden there, times `pace`.
import { Route, project } from "/js/rides.js";
import { Streets } from "/js/streets.js";
import { unpack } from "/js/data.js";
import { Builder, M, printMat, propDepth } from "/js/build.js";
import { instanced, prop } from "/js/props.js";
import { scene, cast } from "/js/world.js";
const G = globalThis.moco, { nav, bike, cam, U, T, region, state } = G, DT = 1 / 30, PRE = 45, V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const WHO = ["angelo", "hulk", "gary", "phil", "karim", "sixth"], LINE = { karim: 0, hulk: -3.2, phil: -6.4, gary: -9.6, angelo: -12.8, sixth: -16, me: -19.2 };     // the named riders, in the page's order, and their usual places behind the front
const EXPOSE = 1.9;      // the page exposes this hour as dusk; the film wants the riders readable
let streets, ride, route, toRoute, d = 0, tick = 0, shot = null, bag = null, bagAt = null, lamps = null, group = [], props = [], subject = null, start = 0;
const grid = (a, x) => { const u = clamp((x - ride.grid[0]) / 10, 0, a.length - 1.001), i = u | 0; return a[i] + (a[i + 1] - a[i]) * (u - i); };
// A number, [from, to] eased over the shot, or [[seconds, value], ...].
const val = (v, tl, k) => { if (!Array.isArray(v)) return v; if (!Array.isArray(v[0])) return mix(v[0], v[1], ease(k)); let i = 1; while (i < v.length - 1 && v[i][0] < tl) i++; const [a, b] = [v[i - 1], v[i]]; return mix(a[1], b[1], ease((tl - a[0]) / (b[0] - a[0]))); };
const pace = (tl) => val(shot.pace ?? 1, tl, tl / (shot.t1 - shot.t0)), speed = (tl) => grid(ride.v, d) * pace(Math.max(tl, 0));

export async function init() {
  streets = new Streets(await unpack("data/streets.bin.gz"));
  const wait = performance.now(); while (!region.traffic && performance.now() - wait < 30000) await new Promise((r) => setTimeout(r, 100)); if (region.traffic) { region.traffic.cars.visible = region.traffic.bus.visible = false; region.traffic = null; }   // no cars: they pass through riders and ignore signals
  // the page rides on power; here the trace sets the pace
  const step = bike.step.bind(bike); let left = 0; bike.step = (dt) => { if (left < 1) left = dt > .01 ? 2 : 1; bike.v = dt < 1e-3 ? speed(seconds()) : clamp((lead() + mySlot() - bike.s) / (left * dt), 0, 25); left--; bike.shift = -.95 * col("me", 1); bike.held = 0; if (shot.file) bike.shift = line - bike.edge; step(dt); bike.w = 300; };
  bike.input = () => ({ watts: 300, steer: 0, brake: 0 });
}
const seconds = () => Math.max(0, tick) * DT, part = () => clamp(seconds() / (shot.t1 - shot.t0), 0, 1), slotOf = (n) => val(shot.named?.[n] ?? LINE[n], seconds(), part()), mySlot = () => slotOf("me"), lead = () => toRoute(d), col = (n, c) => shot.col?.[n] ?? c;
let line = 0;      // where the single file rides, in metres to the right of the drawn route
function lay(data) {
  ride = data; route = new Route({ name: "G2", points: data.points }); streets.fit(route); route.turns = [];
  // metres along the activity -> metres along the fitted line: nearest point, then evened out over 100 m
  const near = data.points.map(([a, b]) => { const [x, y] = project(a, b); let m = 1e9, s = 0; for (let i = 0; i < route.n; i++) { const q = Math.hypot(route.X[i] - x, route.Y[i] - y); if (q < m) { m = q; s = i * route.step; } } return [s, m]; });
  const raw = data.grid.map((g) => { let i = data.d.findIndex((q) => q >= g); i = Math.max(1, i < 0 ? data.d.length - 1 : i); const f = clamp((g - data.d[i - 1]) / (data.d[i] - data.d[i - 1]), 0, 1); return mix(near[i - 1][0], near[i][0], f); });
  const even = raw.map((_, i) => { let v = 0, n = 0; for (let k = -Math.min(5, i, raw.length - 1 - i), e = -k; k <= e; k++) { v += raw[i + k]; n++; } return v / n; }); toRoute = (x) => grid(even, x);
  return near.map((q) => q[1]).sort((a, b) => a - b)[near.length >> 1];
}

// ---- the group ------------------------------------------------------------------------------------------------------------
// Named riders keep the places the shot gives them; the rest fill the rows behind (or ahead of) them, two abreast, or one with `file`.
function muster() {
  const pack = bike.pack, L = pack.list, cols = shot.cols ?? (shot.file ? 1 : 2), gap = shot.gap ?? (shot.file ? 2.4 : 2.8), dir = shot.ahead ? 1 : -1, taken = [...WHO, "me"].map((n) => [n, shot.named?.[n] ?? LINE[n]]);
  const flat = (v) => (Array.isArray(v) ? (Array.isArray(v[0]) ? v.map((q) => q[1]) : v) : [v]), from = shot.extras ?? Math.min(...taken.filter(([n]) => n !== "me").flatMap(([, v]) => flat(v))) - gap;
  let row = 0, c = 0; const seats = []; if (!shot.ahead && !shot.file && shot.extras === undefined) for (let s = -1.4; s > from; s -= gap) seats.push([s, 0]);      // the second column beside the named riders
  while (seats.length < L.length) { const s = from + dir * row * gap + c / cols * gap * dir, n = shot.file ? 0 : c; if (!(n === 1 && taken.some(([, v]) => flat(v).some((q) => Math.abs(q - s) < 2.3)))) seats.push([s, n]); if (++c >= cols) { c = 0; row++; } }
  if (shot.file) { const order = Object.entries(LINE).map(([n]) => n); group = L.map((q, i) => i < 6 ? { name: WHO[i], slot: shot.named?.[WHO[i]] ?? -gap * order.indexOf(WHO[i]), col: 0 } : { slot: -gap * (i + 1), col: 0 }); if (!shot.named?.me) shot.named = { ...shot.named, me: -gap * 6 }; }
  else { const own = seats.filter(([s, n]) => !(n === 0 && taken.some(([w, v]) => col(w, 1) === 0 && flat(v).some((q) => Math.abs(q - s) < 2.3)))); group = L.map((q, i) => i < 6 ? { name: WHO[i], slot: null, col: col(WHO[i], 1) } : { slot: own[i - 6]?.[0] ?? -200, col: own[i - 6]?.[1] ?? 0, hide: i - 6 >= (shot.field ?? 99) || !own[i - 6] }); }
}
function ridePack(dt) {
  const pack = this, tl = seconds(), k = part(), s0 = lead(); pack.t += dt;
  pack.list.forEach((q, i) => {
    const g = group[i], slot = g.hide ? -240 : g.name && !(shot.file && !shot.named?.[g.name]) ? slotOf(g.name) : g.slot, sway = g.name ? 0 : .22 * Math.sin(tl * .7 * q.beat + i * 2.1), s = s0 + slot + sway;
    q.v = dt > 0 ? Math.max(0, (s - q.s) / dt) : speed(tl); q.s = s; if ((q.looked -= dt) < 0) { q.looked = .3; bike.lane(pack.pose(q.s + 3), q); }
    const half = q.wide / 2 - .45, to = shot.file ? line : clamp(q.edge - .95 * g.col + (g.name ? 0 : .12 * Math.sin(tl * .5 + i * 1.7)), q.mid - half, q.mid + half); q.off += (to - q.off) * (dt ? 1 - Math.exp(-1.6 * dt) : 1); pack.stand(q, dt);
  });
  pack.bunch.sent(); 
}
const lamp = (i, m) => { lamps.setMatrixAt(i, m); };

// ---- things beside the road -----------------------------------------------------------------------------------------------
const put = (m, x, y, z, a, s = 1) => { m.matrixAutoUpdate = false; m.frustumCulled = m.twin.frustumCulled = false; m.matrix.makeRotationZ(a).scale(V3(s, s, s)).setPosition(x, y, z); m.matrixWorld.copy(m.matrix); };
const made = {}, make = (k, f) => made[k] ||= f(), show = (m, v) => { m.visible = m.twin.visible = v; };
// A folding barricade: three boards in orange and white on two A-frames. y runs along the boards.
const barricade = () => { const b = new Builder(), w = 1.8; for (const y of [-.72, .72]) for (const s of [-1, 1]) b.color(0xd9d9d6).tube([s * .3, y, 0], [s * .03, y, 1.12], .024, .024, 6); for (const [z, h] of [[.82, .24], [.44, .2]]) for (let i = 0; i < 6; i++) b.color(i % 2 ? 0xf4f2ec : 0xf26a1b).box(.05, -w / 2 + (i + .5) * w / 6, z, .03, w / 6, h); for (const y of [-.75, .75]) b.color(0xffb000, M.glow).tube([0, y, 1.12], [0, y, 1.26], .06, .06, 10, true); return prop(b, [1, 1, 1], 99); };
// The arm of a park gate, swung open along the roadside: a steel pipe on a post.
const gateArm = () => { const b = new Builder(); b.color(0x5b4a33, M.gloss).tube([0, 0, -.3], [0, 0, 1.35], .09, .09, 10, true).tube([0, 0, 1.12], [4.4, 0, 1.0], .05, .05, 8, true).tube([0, 0, .55], [4.4, 0, 1.0], .035, .035, 8, true); for (let i = 0; i < 4; i++) b.color(i % 2 ? 0xf4f2ec : 0xd23a2a).tube([1.6 + i * .5, 0, 1.077 - .0136 * i], [2.1 + i * .5, 0, 1.063 - .0136 * i], .057, .057, 8); return prop(b, [1, 1, 1], 99); };
// A traffic light on a mast arm over the lane, facing the riders. The page's shader changes it with the clock.
const signal = () => { const b = new Builder(); b.color(0x8b9196, M.gloss).tube([0, 0, -.3], [0, 0, 5.4], .13, .1, 8).tube([0, 0, 5.0], [0, 4.2, 5.25], .08, .05, 8); for (const [y, z] of [[3.9, 4.15], [.0, 2.6]]) { b.color(0xe0a81c).box(0, y, z, .24, .42, 1.2); for (const [k, h] of [[0xff2a16, .92], [0xffb000, .54], [0x18e06a, .16]]) b.color(0x14161a).box(-.13, y, z + h - .05, .02, .34, .34).color(k, M.stop + (h > .8 ? 0 : h > .4 ? 1 : 2)).loft([.001, .13].map((r) => Array.from({ length: 14 }, (_, j) => [-.15, y + Math.cos(j * .4488) * r, z + h + .12 + Math.sin(j * .4488) * r])), { close: true }); } return prop(b, [1, 1, 1], 0); };
const pill = (b, p, q, r0, r1) => { b.tube(p, q, r0, r1, 10); for (const [o, r] of [[p, r0], [q, r1]]) b.push(...o).loft([-1.4, -.7, 0, .7, 1.4].map((e) => Array.from({ length: 10 }, (_, j) => [Math.cos(j * .6283) * Math.cos(e) * r, Math.sin(j * .6283) * Math.cos(e) * r, Math.sin(e) * r])), { close: true }).pop(); };
// Someone on foot, facing x. The page's shader swings what is marked legA and legB.
const person = (top, legs, hair, skin = 0xd8a688, push = false) => { const b = new Builder(); for (const [s, k] of [[-1, M.legA], [1, M.legB]]) { b.color(legs, k); pill(b, [0, s * .09, .86], [.02, s * .09, .48], .085, .062); pill(b, [.02, s * .09, .48], [0, s * .09, .1], .058, .042); b.color(0xe9e6de, k).box(.05, s * .09, 0, .27, .09, .09); } b.color(top); pill(b, [0, 0, .92], [.02, 0, 1.36], .15, .175); for (const s of [-1, 1]) { const e = push ? [.2, s * .2, 1.12] : [.02, s * .25, 1.1], h = push ? [.46, s * .18, 1.05] : [.14, s * .24, .88]; pill(b, [.0, s * .21, 1.38], e, .05, .043); b.color(skin); pill(b, e, h, .038, .034); b.color(top); } b.color(skin); pill(b, [.02, 0, 1.46], [.03, 0, 1.52], .055, .055); b.push(.04, 0, 1.64); b.loft([-1.4, -1, -.5, 0, .5, 1, 1.4].map((e) => Array.from({ length: 12 }, (_, j) => [Math.cos(j * .5236) * Math.cos(e) * .1, Math.sin(j * .5236) * Math.cos(e) * .085, Math.sin(e) * .12])), { close: true }).color(hair).loft([-.1, .4, .9, 1.4].map((e) => Array.from({ length: 12 }, (_, j) => [Math.cos(j * .5236) * Math.cos(e) * .108 - .018, Math.sin(j * .5236) * Math.cos(e) * .094, Math.sin(e) * .13])), { close: true }).pop(); return prop(b, [1, 1, 1], Math.random()); };
const stroller = () => { const b = new Builder(); b.color(0x22262b, M.gloss); for (const s of [-1, 1]) { b.tube([-.25, s * .24, .12], [.35, s * .2, .12], .012, .012, 6).tube([-.25, s * .24, .12], [.22, s * .22, .68], .014, .014, 6).tube([.35, s * .2, .12], [-.42, s * .22, 1.04], .014, .014, 6); for (const x of [-.25, .35]) b.color(0x1b1c1e).tube([x, s * .24 - .02, .12], [x, s * .24 + .02, .12], .12, .12, 14, true).color(0x22262b, M.gloss); } b.tube([-.42, -.22, 1.04], [-.42, .22, 1.04], .018, .018, 8).color(0x2a6fb0, M.cloth).box(.05, 0, .38, .55, .36, .22).loft([0, .5, 1, 1.5].map((a) => [-.2, -.1, 0, .1, .2].map((y) => [-.05 + .34 * Math.cos(a + .5), y, .62 + .34 * Math.sin(a + .5)]))); return prop(b, [1, 1, 1], 99); };
const dog = () => { const b = new Builder(); b.color(0xb07a3e); pill(b, [-.25, 0, .5], [.22, 0, .52], .13, .15); pill(b, [.3, 0, .62], [.42, 0, .76], .075, .08); pill(b, [.44, 0, .76], [.6, 0, .71], .07, .04); pill(b, [-.35, 0, .56], [-.55, 0, .78], .03, .018); for (const [x, s, k] of [[-.25, -1, M.legA], [-.25, 1, M.legB], [.2, -1, M.legB], [.2, 1, M.legA]]) { b.color(0xb07a3e, k); pill(b, [x, s * .08, .42], [x, s * .08, .05], .045, .03); } b.color(0x6d4a24).box(.4, .07, .74, .05, .02, .1).box(.4, -.07, .74, .05, .02, .1); return prop(b, [1, 1, 1], .3); };
function board(text) { const w = 2.5, h = .78, z = 1.75, g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([-.02, w / 2, z, -.02, -w / 2, z, -.02, -w / 2, z + h, -.02, w / 2, z + h], 3)); g.setAttribute("nrm", new T.Float32BufferAttribute([-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], 3)); g.setAttribute("uv", new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); const cv = Object.assign(document.createElement("canvas"), { width: 1000, height: 312 }), c = cv.getContext("2d"); c.fillStyle = "#0d5c36"; c.fillRect(0, 0, 1000, 312); c.strokeStyle = "#f5f5f0"; c.lineWidth = 10; c.beginPath(); c.roundRect(16, 16, 968, 280, 30); c.stroke(); c.fillStyle = "#f5f5f0"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 112px system-ui, sans-serif"; c.fillText(text, 500, 160); const t = new T.Texture(cv); Object.assign(t, { colorSpace: T.NoColorSpace, flipY: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 8, needsUpdate: true }); const m = cast(new T.Mesh(g, printMat(t, { glow: .4 })), propDepth); scene.add(m); const b = new Builder(); b.color(0x8b9196, M.gloss).box(0, 0, z - .02, .03, w + .04, h + .04); for (const s of [-.9, .9]) b.box(.03, s, -.3, .07, .07, z + h + .25); return [m, prop(b, [1, 1, 1], 99)]; }
const P = (s) => { const c = clamp(s, 0, route.L), [x, y, dx, dy] = route.pose(c), e = s - c; return { x: x + dx * e, y: y + dy * e, dx, dy }; };
const ground = (x, y, s) => bike.level(x, y, G.ground.at(x, y) + 1, s);
const at = (s, side, h) => { const p = P(s), x = p.x + p.dy * side, y = p.y - p.dx * side; return V3(x, y, ground(p.x, p.y, s) + h); };
function dress() {
  for (const o of props) show(o.m, false); props = []; const s0 = start, add = (m, s, side, turn = 0, v = 0, out = 0) => { props.push({ m, s, side, turn, v, out }); show(m, true); };
  if (shot.props === "gate") { const g = s0 + (shot.gateAt ?? 9); shot.gate = g; for (const k of [-1, 1]) { add(make("bar" + k, barricade), g, line + k * 1.95); if (k < 0) add(make("bar2", barricade), g + .6, line - 3.9); const p = P(g), w = region.way(p.x, p.y, p.dx, p.dy, 9, 0) || { left: 0, w: 6 }; add(make("arm" + k, gateArm), g + 1.6, -w.left + k * (w.w / 2 + .5), k * .06); } }
  if (shot.props === "sign") { for (const m of make("sign", () => board("Garrett Park"))) add(m, s0 + shot.signAt, line + shot.signSide); }
  if (shot.props === "light") { const q = {}, p = P(s0 + shot.lightAt); bike.lane([p.x, p.y, p.dx, p.dy], q); add(make("light", signal), s0 + shot.lightAt, q.mid + q.wide / 2 + 1.1); }
  const A = () => make("mum", () => person(0xc65a78, 0x2c3a55, 0x4a2f1c, 0xe0b091, true)), S = () => make("pram", stroller), B = () => make("man", () => person(0x4f7f59, 0x8b7b5e, 0x8a8580)), C = () => make("woman", () => person(0xe7b64a, 0x30343c, 0x23170f, 0x9a6a48)), K = () => make("dog", dog);
  if (shot.people === "stroller") { const g = s0 + (shot.gateAt ?? 9); add(A(), g + 5.2, line - 2.6, Math.PI, .5); add(S(), g + 4.55, line - 2.6, Math.PI, .5); add(B(), g + 6.4, line - 3.5, Math.PI, .5); }
  if (shot.people === "walkers") { add(B(), s0 + 21 + (shot.peopleAt || 0), line - 3.1, 0, 1.1); add(C(), s0 + 20.8 + (shot.peopleAt || 0), line - 3.85, 0, 1.1); add(K(), s0 + 22.6 + (shot.peopleAt || 0), line - 2.5, .25, 1.1); }
  if (shot.people === "scatter") { add(B(), s0 + 14, line - 1.5, .9, .9, -.8); add(C(), s0 + 17, line - 1.7, 1.1, .8, -.9); add(K(), s0 + 18.5, line - 1.3, 1.2, 1.0, -1.0); }
}
function stage() { const tl = seconds(); for (const o of props) { const s = o.s + (Math.cos(o.turn) < -.5 ? -1 : 1) * o.v * tl, side = o.side + o.out * Math.min(tl, 2.4), p = P(s), x = p.x + p.dy * side, y = p.y - p.dx * side; put(o.m, x, y, ground(x, y, s), Math.atan2(p.dy, p.dx) + o.turn); } }

// ---- cameras --------------------------------------------------------------------------------------------------------------
const look = (p, q, fov) => { nav.p.copy(p); cam.position.copy(p); cam.up.set(0, 0, 1); cam.lookAt(q); cam.fov = fov; cam.updateProjectionMatrix(); };
const whoAt = (n) => n === "me" ? bike : bike.pack.list[WHO.indexOf(n)];
const CAMS = {
  // Around a rider: az is the angle from straight ahead of them, over their left side; D how far, h how high, th the height looked at, tx how far ahead of them.
  orbit(c, tl, k) { const v = (n, e) => val(c[n] ?? e, tl, k), q = whoAt(c.who), p = P(q.s), a = Math.atan2(p.dy, p.dx) + v("az", 40) * Math.PI / 180, D = v("D", 4), e = V3(q.x + Math.cos(a) * D, q.y + Math.sin(a) * D, q.z + v("h", 1.2)), tx = v("tx", 0); e.z = Math.max(e.z, G.ground.at(e.x, e.y) + .3); U.uBare.value = Math.max(.5, D - .8); const f = P(q.s + tx); look(e, V3(q.x + f.x - p.x, q.y + f.y - p.y, q.z + v("th", 1.05)), v("fov", 46)); subject = V3(q.x, q.y, q.z + 1); },
  // On a crane, `s` metres ahead of the front rider (or of where they were at the cut, with `fixed`), `side` to the right of the route.
  crane(c, tl, k) { const v = (n) => val(c[n], tl, k), s0 = c.fixed ? start : lead(), e = at(s0 + v("s"), v("side") + (shot.file ? line : 0), v("up")); e.z = Math.max(e.z, G.ground.at(e.x, e.y) + .4); let f; const L = c.look; if (L.temple) f = at(s0 + L.s, 0, 1).lerp(V3(16162, -4634, val(L.z, tl, k)), ease((tl - L.from) / L.over)); else if (Array.isArray(L)) f = at(s0 + val(L[0], tl, k), val(L[1], tl, k) + (shot.file ? line : 0), val(L[2], tl, k)); else { const q = whoAt(L.who), w = ease((tl - L.until + .8) / 2.4), h = at(start + L.then, bike.edge - .5, L.h); f = V3(q.x, q.y, q.z + L.h).lerp(h, w); } U.uBare.value = Math.max(.5, Math.min(26, e.distanceTo(f) - 1.5)); look(e, f, v("fov")); subject = f; },
};
export async function begin(sh, data) {
  shot = JSON.parse(JSON.stringify(sh)); d = sh.at; tick = 0; const median = lay(data); const s1 = toRoute(d), at0 = P(s1);
  state.hour.value = sh.hour; G.relight(); U.uExp.value *= mix(EXPOSE, 1.35, U.uNight.value) * (sh.expose || 1);
  await region.settle({ x: at0.x, y: at0.y, z: 100 }, 2300); if (nav.ride) nav.ride = null; start = s1;
  const l0 = {}; bike.lane([at0.x, at0.y, at0.dx, at0.dy], l0); line = shot.file ? (l0.mid + l0.edge) / 2 : l0.edge ?? 1;
  const back = Math.min(PRE * DT * speed(0), 40); tick = -PRE; d = sh.at - back; const v0 = back / PRE;
  bike.start({ route, s: lead() + slotOf("me") }); nav.ride = { run: { update: (dt) => { bike.update(dt); film(); }, view: 0 } }; nav.chase = true; const pack = bike.pack;
  for (const f of [bike.figure, pack.bunch, pack.hulk]) await f.ready;      // until its mesh has loaded the page draws a figure from simple shapes
  if (!bag) {
    bag = pack.hulk.make((b) => { b.color(0x30343c, M.cloth).box(0, -.075, -.17, .29, .15, .42).box(0, -.165, -.14, .23, .05, .22).color(0xe9c46a, M.cloth).box(0, -.195, .0, .2, .012, .02); });
    const lb = new Builder(); lb.color(0xff1a10, M.red).box(-.33, 0, .76, .03, .045, .07).color(0xfff2d8, M.head).box(.47, 0, .9, .05, .05, .04); lamps = instanced(lb.geo(), pack.list.length + 1, () => [1, 1, 1, 99]);
    pack.update = ridePack; const st = pack.stand.bind(pack), up = {}; pack.stand = (q, dt) => { const n = WHO[q.i], want = n && shot.stand?.includes(n) && q.v > 1 ? .8 : 0; up[q.i] = dt ? (up[q.i] || 0) + (want - (up[q.i] || 0)) * (1 - Math.exp(-4 * dt)) : want; q.pose.stand = up[q.i]; st(q, dt); if (shot.tuck) q.pose.tuck = .8; if (q.i === 0) bagAt = pack.bunch.part.torso.matrix.clone(); lamp(q.i, (q.hulk ? pack.hulk : pack.bunch).part.frame.matrix); };
    const draw = bike.figure.draw; bike.figure.draw = function (...a) { this.pose.stand = shot.stand?.includes("me") && bike.v > 1 ? .8 : 0; draw.apply(this, a); };
  }
  muster(); pack.list.forEach((q, i) => { q.pose.crank = i * 1.3; q.pose.roll = i; q.pose.foot = pace(0) ? 0 : 1; q.z = null; q.looked = 0; q.lean = q.turn = q.pitch = 0; }); pack.t = 0; bike.pack.update(0); dress();
  for (let i = 0; i < PRE; i++) { d += v0; tick++; bike.update(DT); } d = sh.at; tick = 0; bike.update(1e-6);
  G.setT(sh.amber === undefined ? 100 + sh.t0 : 120.3 + sh.amber);      // lights turn amber 21 s into their 50 s round, half a round later on the crossing road
  return { id: sh.id, offRoute: +median.toFixed(1), L: Math.round(route.L), v: +speed(0).toFixed(1), line: +line.toFixed(2), wide: +(l0.wide ?? 0).toFixed(1), night: +U.uNight.value.toFixed(2), blocks: region.all.size };
}
// The view for the present frame; called by the page's frame function after the riders have moved.
function film() {
  const tl = seconds(), k = part(); stage(); if (lamps) { lamp(bike.pack.list.length, bike.figure.part.frame.matrix); lamps.instanceMatrix.needsUpdate = true; } CAMS[shot.cam.type](shot.cam, tl, k); cam.updateMatrixWorld(true);
  if (bag && bagAt) { const x = V3(), y = V3(), z = V3(); bagAt.extractBasis(x, y, z); bike.pack.hulk.put(bag, V3().setFromMatrixPosition(bagAt).addScaledVector(z, .24).addScaledVector(y, -.09), x, y, z); }
}
const move = () => { d += speed(seconds()) * DT; tick++; };
export function skip(n) { G.setT(G.t + n * DT); for (let i = 0; i < n; i++) { move(); bike.update(DT); } }
// Trunks and lamp posts between the camera and what it looks at, and how close the camera comes to one, over the whole shot.
export function survey(n) { let hid = 0, close = 99; const by = []; for (let i = 0; i < n; i++) { if (i) skip(1); film(); const e = cam.position, f = subject, u = f.x - e.x, v = f.y - e.y, l = Math.hypot(u, v) || 1; let h = false; for (const [a, b] of region.posts(e.x, e.y, l + 2)) { const t = ((a - e.x) * u + (b - e.y) * v) / l, q = Math.abs((a - e.x) * v - (b - e.y) * u) / l; close = Math.min(close, Math.hypot(a - e.x, b - e.y)); if (t > 0 && t < l - 1 && q < .4 + t * .06) h = true; } if (h) { hid++; by.push(i); } } return { hid, of: n, close: +close.toFixed(1), first: by[0], last: by.at(-1) }; }
const scr = (x, y, z) => { const v = V3(x, y, z).project(cam); return v.z < 1 ? [+((v.x + 1) / 2).toFixed(4), +((1 - v.y) / 2).toFixed(4), +cam.position.distanceTo(V3(x, y, z)).toFixed(1)] : null; };
// Move on without drawing, or draw. Returns what the overlay needs: where the named riders and the lights are in the picture.
export function draw(first) {
  if (!first) move(); const o = tick * 33.4 + 1e7 + shot.t0 * 1e3; G.frame(o, first ? 1e-6 : DT); const pts = {}, near = [], night = U.uNight.value;
  for (const n of [...WHO, "me"]) { const q = whoAt(n), p = P(q.s), on = (f, h) => scr(q.x + p.dx * f, q.y + p.dy * f, q.z + h); pts[n] = { head: on(.1, 1.78), front: on(.84, .34), rear: on(-.83, .34) }; }
  if (night > .3) for (const q of [...bike.pack.list, bike]) { if (group[bike.pack.list.indexOf(q)]?.hide) continue; const p = P(q.s), away = (cam.position.x - q.x) * p.dx + (cam.position.y - q.y) * p.dy, r = away < 0 ? scr(q.x - p.dx * .35, q.y - p.dy * .35, q.z + .8) : scr(q.x + p.dx * .5, q.y + p.dy * .5, q.z + .92); if (r) near.push([...r, away < 0 ? 0 : 1, +(Math.abs(away) / r[2]).toFixed(2), q.i ?? 40]); }
  return { pts, lights: near, night: +night.toFixed(2), v: +speed(seconds()).toFixed(2) };
}
