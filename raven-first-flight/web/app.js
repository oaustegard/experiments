import { h, render } from 'preact'; import { useEffect, useState } from 'preact/hooks'; import htm from 'htm';
import { Scene } from './scene.js'; import { tip } from './bird.js';
const html = htm.bind(h), relay = window.relay ?? { log() {} };
const RAVEN = { mass_kg: 1.149, span_m: 1.21, area_m2: 0.2472, passerine: true }, B = RAVEN.span_m, SEA = 20 * B;
const GENS = 160, SHOWS = [0, 4, 10, 20, 38, 70, 159], K = 9, LANE = 1.36;
const WORLDS = { earth: { name: 'Earth', w: {}, rate: 1 }, titan: { name: 'Titan', w: { g: 1.352, rho: 5.3, nu: 1.25e-6 }, rate: 3 }, mars: { name: 'Mars', w: { g: 3.72, rho: 0.020, nu: 5.3e-4 }, rate: 1.5 } };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const params = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- state shared with the controls ---------------------------------------------------------------
const store = { gens: 0, ups: [], shown: 0, up: 0, flying: 0, mode: 'wait', scrub: false, paused: calm, slow: false, world: 'earth', f: 0, speed: 0, power: 0, best: null, failed: null, subs: new Set() };
let queued = false; const set = o => { Object.assign(store, o); if (!queued) { queued = true; queueMicrotask(() => { queued = false; store.subs.forEach(f => f({})); }); } };

// ---- the director: which flight is on, and where the camera stands ---------------------------------
const canvas = document.getElementById('sky'); let scene = null, worker, run = 0, seed = +(params.get('seed') || 0) || 1 + Math.floor(Math.random() * 99999);
let play = null, cruise = null, wanted = null, asked = null, busy = false, grip = false, clock = 0, sunEl = -0.078, ghosts = [], trail = null, bestX = null;
const cam = { eye: [14, 1, 34], at: [9, -5, -9], yaw: 0, pitch: 0, zoom: 1, idle: 0 };

function sample(o, t, i) {                                                    // pose of one bird at time t
  const q = clamp(t * o.hz, 0, o.n - 1.001), k = q | 0, u = q - k, d = o.data, a = Math.max(0, k - 1), e = Math.min(o.n - 1, k + 2), g = j => { const p0 = d[a * K + j], p1 = d[k * K + j], p2 = d[(k + 1) * K + j], p3 = d[e * K + j]; return p1 + .5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0))); };
  return { x: g(0), y: g(1), th: g(2), phi: g(3), dphi: g(4) * o.unit, fold: Math.max(0, g(5)), twist: g(6), del: g(7), V: g(8), inc: o.inc, z: laneOf(i) };
}
const laneOf = i => -9 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * LANE;   // the best bird flies in the middle
const settle = o => { o.unit = Math.sqrt(9.81 / (WORLDS[store.world].w.g ?? 9.81)); return o; };   // wings bend for the eye in the body's own time

function start(world = store.world) {
  run++; seed = play || cruise ? 1 + Math.floor(Math.random() * 99999) : seed; for (const g of ghosts) scene?.dropLine(g); ghosts = []; play = cruise = null; wanted = 0; asked = null; busy = false; bestX = null;
  set({ gens: 0, ups: [], shown: 0, up: 0, flying: 0, mode: 'wait', scrub: false, best: null, world, f: 0, speed: 0, power: 0 }); sunEl = -0.078; cam.cut = true; scene?.setWorld(world);
  relay.log('start', { seed, world }); worker.postMessage({ type: 'start', run, seed, gens: GENS, body: RAVEN, world: WORLDS[world].w });
}
// The worker needs a moment to fly 32 birds again, so only one request is out at a time; its answer asks for whatever is wanted by then.
function send(m) { busy = true; worker.postMessage({ ...m, run }); }
function ask(g) { asked = g; if (!busy) send({ type: 'flights', gen: g, time: 9 / 0.351 * Math.sqrt(B / (WORLDS[store.world].w.g ?? 9.81)) }); }
function want(g) { wanted = g; asked = null; if (g < store.gens) ask(g); }
function next() {
  if (store.shown >= GENS - 1) return toCruise();
  const n = play?.up >= 26 ? GENS - 1 : SHOWS.find(s => s > store.shown) ?? GENS - 1; if (n < store.gens) want(n);   // once most of the brood flies, skip to the last one else { wanted = n; asked = null; if (store.gens - 1 > store.shown && play?.done > 2.5) want(store.gens - 1); }
}
function toCruise() { if (!bestX) return; wanted = null; asked = 'cruise'; if (!busy) send({ type: 'cruise', x: bestX, time: 46 * Math.sqrt(9.81 / (WORLDS[store.world].w.g ?? 9.81)) }); }
// The slider: the scene follows it while it is dragged; let go, and that generation jumps and the show carries on from there.
function pick(g) { set({ shown: g, paused: false, scrub: grip, mode: 'flight' }); want(g); }
function release() { grip = false; if (!store.scrub) return; set({ scrub: false }); relay.log('slider', { gen: store.shown }); if (play?.gen === store.shown) { play.t = -0.5 * unitT(); back(); } }

function onWorker({ data: m }) {
  if (m.run !== run) return;
  if (m.type === 'gen') { bestX = m.best.x; const ups = [...store.ups, m.up]; set({ gens: m.gen + 1, ups, best: m.best }); if (wanted !== null && asked === null && m.gen >= wanted) ask(wanted); if (m.gen % 40 === 39 || m.gen === 0) relay.log('trained', { gen: m.gen, up: m.up, cot: m.best.cot, f: m.best.f, speed: m.best.speed }); }
  if (m.type === 'flights' || m.type === 'cruise') { busy = false; if (asked === 'cruise' && m.type !== 'cruise') return toCruise(); if (wanted !== null && m.gen !== wanted && wanted < store.gens) ask(wanted); }
  if (m.type === 'flights') { if (m.gen !== wanted && !store.scrub) return; m.birds.forEach(settle); showFlights(m); }
  if (m.type === 'cruise' && wanted === null) { asked = null; const o = settle(m.bird); const T = 1 / o.f, end = (o.n - 2) / o.hz, n = Math.floor(end * 0.35 / T); o.t1 = end; o.t0 = end - n * T; const a = sample(o, o.t0, 0), b = sample(o, o.t1, 0); o.dx = b.x - a.x; o.dy = b.y - a.y; o.y0 = a.y;
    cruise = { o, t: 0, x0: a.x }; play = null; if (store.paused) cam.cut = true; for (const g of ghosts) g.on = false; cam.idle = 0; if (!cam.touched) cam.yaw = cam.pitch = 0; set({ mode: 'cruise', f: o.f, speed: o.speed, flying: 1 }); relay.log('cruise', { f: o.f, speed: o.speed, cot: o.cot, amp: o.amp, crashed: o.crashed }); }
}

const EMBER = [[.95, .30, .16], [1.0, .55, .22], [1.0, .80, .45], [.92, .95, 1.0]];
const tint = g => { const u = clamp(Math.sqrt(g / 90), 0, 1) * 3, i = Math.min(2, u | 0), t = u - i; return EMBER[i].map((v, k) => mix(v, EMBER[i + 1][k], t)); };
function showFlights(m) {
  const birds = m.birds, up = birds.filter(b => !b.crashed).length, end = Math.max(...birds.map(b => b.end));
  for (const g of ghosts) { g.on = true; g.now = 1e9; g.col = [...g.tint, g.gen === m.gen ? 0 : 0.10]; }
  ghosts = ghosts.filter(g => SHOWS.includes(g.gen) || g.gen === m.gen || (scene.dropLine(g), false));   // only the scheduled generations leave traces behind
  const old = ghosts.find(g => g.gen === m.gen); let line = old;
  if (!line) { const paths = birds.map((b, i) => { const p = [], s = Math.max(1, Math.round(b.hz / 14)); for (let k = 0; k < b.n; k += s) p.push([b.data[k * K], b.data[k * K + 1], laneOf(i), k / b.hz]); return p; }); line = scene.addLine(paths, { width: 1.1 }); line.gen = m.gen; line.tint = tint(m.gen); ghosts.push(line); }
  line.now = 0; line.col = [...line.tint, .42];
  const lead = birds.reduce((a, b, i) => (b.crashed ? b.end : 1e3 - i) > (birds[a].crashed ? birds[a].end : 1e3 - a) ? i : a, 0);
  const stop = up ? Math.min(end, (up > 16 ? 6.4 : 7.5) * unitT()) : end + 1.3 * unitT(), t = store.scrub ? clamp(play?.t ?? 0, 1.1 * unitT(), stop) : -0.5 * unitT();   // while the slider moves, stay at the same moment of the flight
  play = { gen: m.gen, birds, line, t, end, up, lead, stop, done: 0, k: up / birds.length }; cruise = null; if (!store.scrub) back();
  set({ mode: 'flight', up, flying: birds.length, ...(!store.scrub && { shown: m.gen }) });
}
const back = () => { if (Math.abs(cam.at[0] - 9) > 25) cam.cut = true; };                  // a cut, when the camera is far from the cliff
const unitT = () => Math.sqrt(9.81 / (WORLDS[store.world].w.g ?? 9.81));

const OPEN = .52;
// Keep the camera out of the headland: in front of its face, or above its top, whichever is nearer.
function clear(e) { const q = clamp((-.3 - e[1]) / (SEA + 3.5), 0, 1), front = 3.5 + 6.5 * q * q; if (e[0] >= front) return; const top = 1.4 + 22 * Math.pow(clamp((4 - e[0]) / 95, 0, 1), .65); if (e[1] >= top) return; if (front - e[0] < (top - e[1]) * 1.5) e[0] = front; else e[1] = top; }

function frame(dt) {
  const asp = canvas.clientWidth / canvas.clientHeight, tall = clamp(1.5 / asp, 1, 2.3), poses = [], rings = []; let eye, at, follow = 3; const dry = store.world === 'mars'; clock += dt;
  const rate = WORLDS[store.world].rate * (store.slow ? 0.2 : 1), sdt = store.paused ? 0 : dt * rate; let lead = null, now = 0, span = null;
  if (play) { const p = play; p.t += sdt; let fly = 0;
    p.birds.forEach((b, i) => { const t = Math.max(0, p.t); if (b.crashed && t >= b.end) { const age = (t - b.end) / unitT(), e = sample(b, b.end, i); if (age < 3.2) rings.push({ x: e.x, z: e.z, r: .5 + 2.1 * age, a: .75 * Math.exp(-age * 1.1), age }); const c = clamp(age * 2.5, 0, 1);
        poses.push({ ...e, y: -SEA + .03 + (dry ? .04 : .05 * Math.sin(clock * 1.6 + i)), th: mix(clamp(e.th % 6.283, -1.2, 1.2), .04, c), phi: mix(e.phi, .10 + (dry ? 0 : .04 * Math.sin(clock * 1.3 + i * 2)), c), dphi: 0, fold: mix(e.fold, .46, c), twist: mix(e.twist, 0, c), del: mix(e.del, 0, c), inc: mix(e.inc, 0, c) }); }
      else { const q = sample(b, t, i); if (p.t < 0) { const c = -p.t / (.5 * unitT()); q.fold = mix(q.fold, .5, c); q.x -= .9 * c * c; q.phi = mix(q.phi, .25, c); } poses.push(q); fly++; } });
    p.line.now = p.t; now = p.t; lead = poses[p.lead]; span = t => sample(p.birds[p.lead], clamp(t, 0, p.birds[p.lead].end), p.lead); if (fly !== store.flying) set({ flying: fly });
    if (p.t > p.stop && store.scrub) p.t = -0.5 * unitT(); else if (p.t > p.stop) { p.done += dt; if (asked === p.gen || asked === null) next(); }
    // Every flight opens ahead of the birds, looking back at them and the cliff. While they fall the view stays there; when they fly it swings past them until it looks into the sunrise.
    const far = ease(clamp(p.k * 1.15, 0, 1)), L = lead ?? { x: 0, y: 0, z: 0 }; let mx = 0, my = 0, mz = -14, n = 0; for (const q of poses) if (q.y > -SEA + .5 && Math.abs(q.x - L.x) < 22 && Math.abs(q.y - L.y) < 9) { mx += q.x; my += q.y; n++; } if (n) { mx /= n; my /= n; } else { mx = L.x; my = L.y; }
    const fx = mix(L.x, mx, .6), fy = mix(L.y, my, .6), turn = far * ease(clamp((p.t / unitT() - .7) / 3.4, 0, 1)), az = mix(OPEN, -.62, turn), dist = mix(mix(33, 25, far), 15, turn) * tall;
    at = [mix(9, 0, far) + clamp(fx, 0, 900) * mix(.4, 1, far) + mix(0, 3, far), clamp(mix(-6.5, fy - 1.1, mix(.35, 1, far)), -SEA + 2.5, 40), L.z + mix(0, 1.5, far)];
    eye = [at[0] + Math.sin(az) * dist, at[1] + mix(3.6, 2.1, far) * Math.sqrt(tall), at[2] + Math.cos(az) * dist]; follow = mix(2.4, 7, far); store.sun = mix(-.078, .052, Math.pow(p.gen / (GENS - 1), .55));
  } else if (cruise) { const c = cruise, o = c.o, D = o.t1 - o.t0; c.t += sdt; const pos = t => { const u = t < 0 ? 0 : t, k = Math.floor(u / D), r = u - k * D, q = sample(o, o.t0 + r, 0); q.x += k * o.dx - c.x0 + 900; q.y = q.y - o.y0 - o.dy * r / D - SEA * .45; q.z = 0; return q; };
    lead = pos(c.t); poses.push(lead); now = c.t; span = pos; cam.idle += dt; const mid = [lead.x, -SEA * .45 + (lead.y + SEA * .45) * .4, 0], yaw = -.42 + .62 * Math.sin(cam.idle * .10 - .25), R = 3.5 * tall; at = [mid[0] - .1, mid[1] + .15, 0]; eye = [mid[0] + Math.sin(yaw) * R, mid[1] + .55 + .35 * Math.sin(cam.idle * .083), Math.cos(yaw) * R]; follow = 40; store.sun = .052; }
  else { const D = 33 * tall; at = [9, -6.5, -9]; eye = [9 + Math.sin(OPEN) * D, -6.5 + 3.6 * Math.sqrt(tall), -9 + Math.cos(OPEN) * D]; store.sun = -.078; }
  // the visitor may turn the view
  const v = eye.map((e, i) => e - at[i]), r = Math.hypot(...v), y0 = Math.atan2(v[0], v[2]) + cam.yaw, p0 = clamp(Math.asin(v[1] / r) + cam.pitch, -.75, 1.35), R = r * cam.zoom; eye = [at[0] + R * Math.cos(p0) * Math.sin(y0), Math.max(at[1] + R * Math.sin(p0), -SEA + .5), at[2] + R * Math.cos(p0) * Math.cos(y0)]; if (!cruise) clear(eye);
  const s = cam.cut ? 1 : 1 - Math.exp(-dt * follow); cam.cut = false; if (!store.paused || cam.drag || s === 1) for (let i = 0; i < 3; i++) { cam.at[i] += (at[i] - cam.at[i]) * s; cam.eye[i] += (eye[i] - cam.eye[i]) * s; }
  if (!cruise) clear(cam.eye);
  sunEl += clamp(store.sun - sunEl, -dt * .05, dt * .05) * (store.sun > sunEl ? .5 : 3);
  if (lead && span) { const T = 1.7 * unitT(), n = 240, L = [], Q = []; for (let k = 0; k <= n; k++) { const t = now - T * (1 - k / n); if (t < 0) continue; const q = span(t); L.push([...tip(q, B, 1), t]); Q.push([...tip(q, B, -1), t]); } trail ??= scene.addLine([], { width: 1.5, col: [1, .93, .80, .62] }); scene.setLine(trail, [L, Q]); trail.now = now + 1; trail.fade = T * .42; trail.on = L.length > 1; trail.col[3] = cruise ? .95 : .62; } else if (trail) trail.on = false;
  // one bird's speed for the readout, a few times a second
  if (lead && clock - (frame.hud ?? 0) > .25) { frame.hud = clock; const b = play ? play.birds[play.lead] : cruise.o; set({ f: b.f, speed: play ? lead.V : cruise.o.speed, power: b.crashed ? 0 : b.power }); }
  scene.resize(2); scene.draw({ cam: { eye: cam.eye, at: cam.at, fov: .60 }, birds: poses, span: B, rings, sunEl, time: clock, cliffOn: !cruise, rows: 2 });
}

// ---- clock: runs only while the scene is on screen, and lowers resolution on slow devices ----------
let last = 0, raf = 0, seen = true, slowFor = 0, fastFor = 0, ms = 16; const loop = t => { raf = 0; if (!seen || document.hidden || !scene || window.flight?.manual) return; const dt = Math.min(.05, (t - last) / 1000 || .016), real = t - last; last = t;
  if (real < 400) ms += (real - ms) * .05; slowFor = ms > 27 ? slowFor + dt : 0; if (slowFor > 1.2 && scene.scale > .45) { scene.scale *= .8; slowFor = 0; ms = 18; relay.log('lower resolution', { scale: scene.scale }); }
  try { frame(dt); } catch (e) { relay.log('frame failed', { error: String(e) }); console.error(e); set({ failed: 'The drawing stopped with an error.' }); return; } wake(); };
const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };

// ---- controls ---------------------------------------------------------------------------------------
const Icon = { pause: 'M5 3h4v14H5zM11 3h4v14h-4z', play: 'M5 3l12 7-12 7z' };
const watts = p => p < 1 ? p.toFixed(2) : p < 9.95 ? p.toFixed(1) : Math.round(p).toLocaleString('en');
function Hud() {
  const [, tickle] = useState({}); useEffect(() => { store.subs.add(tickle); tickle({}); return () => store.subs.delete(tickle); }, []);
  const s = store, done = s.gens >= GENS, W = GENS, cruiseOn = s.mode === 'cruise';
  document.body.classList.toggle('under-way', s.shown > 0 || cruiseOn);
  if (s.failed) return html`<p class="line" role="status">${s.failed} The results below do not need it.</p>`;
  const line = s.mode === 'wait' ? 'Thirty-two young ravens are walking to the edge.' : cruiseOn ? 'The best bird. Drag to look around.' : `${s.flying} of 32 in the air`;
  return html`
    ${!cam.touched && s.mode === 'flight' && html`<p class="look">Drag the view to look around</p>`}
    <p class="line"><strong>${cruiseOn ? 'Learned' : `Generation ${s.shown + 1}`}</strong><span>${line}</span></p>
    <dl class="read"><div><dt>Beats a second</dt><dd>${s.f ? s.f.toFixed(1) : '–'}</dd></div><div><dt>Speed</dt><dd>${s.speed ? s.speed.toFixed(s.speed < 9.95 ? 1 : 0) : '–'}<small> m/s</small></dd></div><div><dt>Power</dt><dd>${s.power ? watts(s.power) : '–'}<small> W</small></dd></div></dl>
    <div class="time">
      <svg viewBox="0 0 ${W} 32" preserveAspectRatio="none" aria-hidden="true">${s.ups.map((u, i) => html`<rect x=${i + .08} y=${32 - u} width=".84" height=${u} class=${!cruiseOn && i === s.shown ? 'on' : ''} />`)}</svg>
      <input type="range" min="1" max=${W} step="1" value=${cruiseOn ? W : s.shown + 1} disabled=${!s.gens} aria-label="Generation to watch" aria-valuetext=${`Generation ${s.shown + 1}`} onInput=${e => { const g = clamp(+e.target.value - 1, 0, s.gens - 1); e.target.value = g + 1; pick(g); }} onPointerDown=${() => { grip = true; }} onChange=${release} />
      <p class="key"><span>${done ? 'Birds still flying at the end, by generation' : `Practising: generation ${s.gens} of ${GENS}`}</span></p>
    </div>
    <div class="row">
      <button type="button" class="icon" aria-label=${s.paused ? 'Play' : 'Pause'} onClick=${() => set({ paused: !s.paused })}><svg viewBox="0 0 20 20" aria-hidden="true"><path d=${s.paused ? Icon.play : Icon.pause} /></svg></button>
      <button type="button" aria-pressed=${s.slow} onClick=${() => set({ slow: !s.slow })}>Slow motion</button>
      ${done && !cruiseOn && html`<button type="button" onClick=${toCruise}>Best bird</button>`}
      <button type="button" onClick=${() => start()}>New brood</button>
      <select aria-label="Air and gravity" value=${s.world} onChange=${e => start(e.target.value)}>${Object.entries(WORLDS).map(([k, w]) => html`<option value=${k}>On ${w.name}</option>`)}</select>
    </div>`;
}

// ---- start ------------------------------------------------------------------------------------------
render(html`<${Hud} />`, document.getElementById('hud'));
try { scene = new Scene(canvas, { seaDepth: SEA }); } catch (e) { relay.log('no webgl', { error: String(e) }); set({ failed: 'This browser cannot draw the scene (it needs WebGL 2).' }); }
if (scene) {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); worker.onmessage = onWorker; worker.onerror = e => { relay.log('worker error', { error: e.message }); set({ failed: 'The training stopped with an error.' }); };
  for (const e of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur']) addEventListener(e, release);
  const ptr = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); cam.drag = true; if (!cam.touched) { cam.touched = true; set({}); } });
  canvas.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) { cam.yaw -= dx * .006; cam.pitch = clamp(cam.pitch + dy * .005, -1.2, 1.3); } else { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.zoom = clamp(cam.zoom * pinch / d, .35, 3); pinch = d; } });
  const up = e => { ptr.delete(e.pointerId); pinch = 0; cam.drag = ptr.size > 0; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(e.deltaY * .01), .35, 3); if (store.paused) cam.cut = true; }, { passive: false });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); relay.log('context lost'); set({ failed: 'The browser took the graphics away. Reload to start again.' }); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = performance.now(); if (seen) wake(); }, { threshold: .02 }).observe(canvas); document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
  start(params.get('world') in WORLDS ? params.get('world') : 'earth'); wake();
  window.flight = { store, cam, scene, want, toCruise, frame, get play() { return play; }, get cruise() { return cruise; }, get seed() { return seed; }, get sunEl() { return sunEl; }, set sunEl(v) { sunEl = v; } };
}
