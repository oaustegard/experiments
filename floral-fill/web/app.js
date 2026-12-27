import { PALETTES, table, schedule, drawFlat, flatMap, canvasPen, svgPen, clamp, ease, smooth } from './draw.js';
import { Flock, SHEETS, EYES, HEAD, HEART, outlines, wingbeat, sky } from './flight.js';
import { RAVEN } from './shapes.js';

const $ = s => document.querySelector(s), log = (m, a) => { try { relay.log(m, a); } catch {} };
const canvas = $('#view'), ctx = canvas.getContext('2d'), pen = canvasPen(ctx), calmly = matchMedia('(prefers-reduced-motion: reduce)');
const S = { shape: 'raven', word: 'Wild', size: 55, bloom: 50, beat: 38, pal: 'raven', seed: 11, strokes: [], image: null };
let W = 0, H = 0, DPR = 1, look, pal, plant = null, flock = null, job = 0, T = 0, dir = 1, last = 0, raf = 0, map = null, busy = false, beatOf = null, cam = { yaw: 2.38, pitch: .27 }, sway = false;

// ---- shapes: each draws itself in black on a w x h canvas ------------------------------------------------------------
const ravenPath = new Path2D(RAVEN.d), scratch = document.createElement('canvas'), sc = scratch.getContext('2d', { willReadFrequently: true });
const fitWord = () => { const words = S.word.trim().split(/\s+/).filter(Boolean); if (!words.length) return null; const face = '"Abril", Didot, "Bodoni 72", Georgia, serif', asp = clamp(W / Math.max(1, H - 90), .5, 2.6); sc.font = `400 100px ${face}`; let best = null;
  for (let n = 1; n <= words.length; n++) { const lines = []; let i = 0; const total = words.join(' ').length; for (let l = 0; l < n; l++) { let s = words[i++] || ''; while (i < words.length && words.length - i > n - l - 1 && s.length < total / n - 1) s += ' ' + words[i++]; lines.push(s); } if (i < words.length) lines[n - 1] += ' ' + words.slice(i).join(' ');
    const m = lines.map(s => sc.measureText(s)), w = Math.max(...m.map(q => q.actualBoundingBoxLeft + q.actualBoundingBoxRight)), up = m[0].actualBoundingBoxAscent, down = m.at(-1).actualBoundingBoxDescent, h = up + down + 92 * (n - 1), k = Math.min(asp / w, 1 / h); if (!best || k > best.k) best = { k, lines, m, w, h, up }; }
  return { asp: best.w / best.h, draw(c, w, h) { const k = Math.min(w / best.w, h / best.h) * .97; c.font = `400 ${100 * k}px ${face}`; c.textBaseline = 'alphabetic'; best.lines.forEach((s, i) => { const q = best.m[i], lw = q.actualBoundingBoxLeft + q.actualBoundingBoxRight; c.fillText(s, w / 2 - lw * k / 2 + q.actualBoundingBoxLeft * k, h / 2 - best.h * k / 2 + (best.up + 92 * i) * k); }); } }; };
const SHAPES = {
  raven: () => ({ asp: RAVEN.w / RAVEN.h, seconds: 7, knot: 7, root: [.555, .765], fixed: [[.2565, .150]], zones: [[.12, .12, .34, .74]], draw(c, w, h) { const k = Math.min(w / RAVEN.w, h / RAVEN.h) * .985; c.setTransform(k, 0, 0, -k, (w - RAVEN.w * k) / 2, h - (h - RAVEN.h * k) / 2); c.fill(ravenPath); c.setTransform(1, 0, 0, 1, 0, 0); } }),
  word: fitWord,
  draw: () => S.strokes.length ? { asp: W / H, stage: true, draw(c, w, h) { drawStrokes(c, w, h); } } : null,
  picture: () => S.image ? { asp: S.image.w / S.image.h, draw(c, w, h) { c.drawImage(S.image.c, 0, 0, w, h); } } : null,
};
function drawStrokes(c, w, h) { c.lineCap = c.lineJoin = 'round'; for (const s of S.strokes) { c.lineWidth = s.b * Math.min(w, h); c.beginPath(); s.p.forEach(([x, y], i) => i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h)); if (s.p.length === 1) c.lineTo(s.p[0][0] * w + .1, s.p[0][1] * h); c.stroke(); } }
function raster(shape, w, h) { scratch.width = w; scratch.height = h; sc.fillStyle = sc.strokeStyle = '#000'; shape.draw(sc, w, h); const d = sc.getImageData(0, 0, w, h).data, m = new Float32Array(w * h); let n = 0; for (let i = 0; i < m.length; i++) { m[i] = d[4 * i + 3] / 255; n += m[i]; } return { mask: m, n, w }; }
// Typical half width of the strokes: area over outline length. Leaves wider than the strokes of a letter would leave it solid.
function halfWidth({ mask: m, n, w }) { let c = 0; for (let i = w; i < m.length; i++) { if ((m[i] > .5) !== (m[i - w] > .5)) c++; if (i % w && (m[i] > .5) !== (m[i - 1] > .5)) c++; } return n / Math.max(1, c * Math.PI / 4); }

// How many cells: from about 130 large ones to about 1,500 small ones.
const cells = () => 130 * Math.pow(1500 / 130, S.size / 100), flowersAt = () => S.bloom === 0 ? 0 : .012 * Math.pow(12, S.bloom / 100);

// ---- worker ------------------------------------------------------------------------------------------------------------
const worker = new Worker('worker.js', { type: 'module' }), waiting = new Map(); let calls = 0;
worker.onmessage = e => { const { id, p, ms, error } = e.data, q = waiting.get(id); waiting.delete(id); if (!q) return; error ? q.no(new Error(error)) : q.yes({ p, ms }); };
worker.onerror = e => { log('worker failed', { message: e.message }); for (const q of waiting.values()) q.no(new Error(e.message || 'worker failed')); waiting.clear(); };
const ask = o => new Promise((yes, no) => { const id = ++calls; waiting.set(id, { yes, no }); worker.postMessage({ id, job: o }, [o.mask.buffer]); });

function flatJob(shape) {
  const box = a => a >= 1 ? [1, 1 / a] : [a, 1], [bw, bh] = box(shape.asp), probe = raster(shape, Math.max(8, Math.round(360 * bw)), Math.max(8, Math.round(360 * bh))); if (probe.n < 60) return null;
  const seen = probe.n / (360 * bw) ** 2 * Math.min(W, shape.stage ? W : (H - 88) * shape.asp) ** 2, few = clamp(Math.pow(seen / 170000, .35), .4, 1.1);        // fewer, larger leaves when the shape is small on the screen
  let r = Math.min(Math.sqrt(probe.n / cells() / few), 1.15 * halfWidth(probe)), L = 360 * 17 / r; L = clamp(L, 420, 1150); r *= L / 360;                       // a cell is about 17 pixels, whatever its size on screen
  const w = Math.max(16, Math.round(L * bw)), h = Math.max(16, Math.round(L * bh)), { mask } = raster(shape, w, h);
  return { mask, w, h, r, seed: S.seed, flowers: flowersAt(), stroke: true, knot: shape.knot, fixed: S.bloom ? (shape.fixed || []).map(([x, y]) => ({ x: x * w, y: y * h, tag: 'eye' })) : [], zones: shape.zones ? shape.zones.map(([x, y, q, k]) => ({ x: x * w, y: y * h, r: q * w, k })) : null, root: shape.root ? [shape.root[0] * w, shape.root[1] * h] : [w / 2, h] }; }
function sheetJob(i) { const s = SHEETS[i], c = document.createElement('canvas'); c.width = s.w; c.height = s.h; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; outlines(g, i); const d = g.getImageData(0, 0, s.w, s.h).data, mask = new Float32Array(s.w * s.h); let n = 0; for (let k = 0; k < mask.length; k++) { mask[k] = d[4 * k + 3] / 255; n += mask[k]; }
  const r = clamp((W < 600 ? 22 : 19.5) * Math.pow(cells() / 500, -.36), 12.5, 27); return { mask, w: s.w, h: s.h, r, thin: .55, knot: 7, seed: S.seed + i, flowers: flowersAt() * (i ? .8 : .72), buds: .22, fixed: i || !S.bloom ? [] : EYES, zones: i ? null : HEAD, root: HEART[i] }; }

async function regrow(why) {
  const id = ++job, shape = S.shape === 'fly' ? null : SHAPES[S.shape](); hash(); hint();
  if (S.shape !== 'fly' && !shape) { plant = flock = null; busy = false; paint(); return; }
  busy = true; dir = -1; wake();                                                                                            // the old plant draws back while the new one is worked out
  try { if (S.shape === 'word') await document.fonts.load('100px Abril', S.word || 'a').catch(() => {});
    if (id !== job) return; let got, ms = 0;
    if (S.shape === 'fly') { beatOf ||= wingbeat(await (await fetch('wingbeat.json')).json()); const a = await Promise.all([ask(sheetJob(0)), ask(sheetJob(1))]); if (id !== job) return; ms = a[0].ms + a[1].ms; got = new Flock(a.map(x => x.p)); }
    else { const j = flatJob(shape); if (!j) { if (id === job) { plant = flock = null; busy = false; paint(); } return; } const a = await ask(j); if (id !== job) return; ms = a.ms; got = a.p; got.stage = !!shape.stage; schedule(got, ...j.root, shape.seconds || 6); got.home = j.root; }
    while (T > 0 && (plant || flock) && !calmly.matches && document.visibilityState === 'visible') { await new Promise(r => setTimeout(r, 30)); if (id !== job) return; }
    const old = flock; plant = flock = null; if (S.shape === 'fly') { flock = got; if (old) { flock.phase = old.phase; flock.clock = old.clock; } } else plant = got;
    T = calmly.matches ? 1e3 : 0; dir = 1; busy = false; place(); log('grown', { why, shape: S.shape, ms: Math.round(ms), ...(got.stats || got.plants[0].stats) }); window.__stats = got.stats || got.plants.map(p => p.stats); wake();
  } catch (e) { busy = false; log('failed', { error: String(e) }); console.error(e); $('#hint').textContent = 'That shape did not work. Try another size of leaf.'; }
}

// ---- drawing --------------------------------------------------------------------------------------------------------------
function place() { if (!plant) return; const top = 54, pad = 16, w = W - 2 * pad, h = H - top - 34; if (plant.stage) { const k = Math.min(W / plant.w, H / plant.h); map = flatMap(k, (W - plant.w * k) / 2, (H - plant.h * k) / 2); return; } const [bx, by, bw, bh] = plant.box, k = Math.min(w / bw, h / bh); map = flatMap(k, W / 2 - (bx + bw / 2) * k, top + h / 2 - (by + bh / 2) * k); }
const birdSize = (w, h) => { const { yaw, pitch } = flock.bird, s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw)), p = Math.abs(Math.sin(pitch)); return Math.min(w * .455 / (.5 * s + .26 * c), h * .42 / (.5 * c * p + .24 * s * p + .17 * Math.cos(pitch))); }, lookNow = () => { const f = flock, t = f.clock; f.bird.yaw = cam.yaw + (calmly.matches ? 0 : .20 * Math.sin(t * .13)); f.bird.pitch = clamp(cam.pitch + (calmly.matches ? 0 : .07 * Math.sin(t * .097 + 1)), -1.35, 1.45); f.bird.roll = calmly.matches ? 0 : .07 * Math.sin(t * .31); };
function flying(p, c, w, h, svg) { const f = flock, amp = smooth(f.hz / .22), q = beatOf(f.phase), k = 1 - amp, t = f.clock, g = calmly.matches ? 0 : 1; const glide = { phi: .13 + g * .02 * Math.sin(t * .6), dphi: -1.5, fold: .03, twist: .02 * Math.sin(t * .5), del: .04, th: -.01, z: g * .010 * Math.sin(t * .45), inc: q.inc }; for (const n in glide) q[n] = q[n] * amp + glide[n] * k; q.spread = .30;
  lookNow(); if (c) sky(c, w, h, pal, f.ground || 0, f.bird.yaw); f.bird.pose(q, w, h, birdSize(w, h), .47); f.draw(p, T, w, h, birdSize(w, h), pal, look, 1 - smooth(f.hz / 2.6), (f.flow || 0)); }
function paint() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.lineCap = ctx.lineJoin = 'round'; if (flock) { flying(pen, ctx, W, H); return; }
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H); if (S.shape === 'draw' && S.strokes.length && (!plant || T < 1.5 || inking)) { ctx.save(); ctx.globalAlpha = plant && !inking ? .16 * clamp(1 - T / 1.5, 0, 1) : .16; const c = layer(); ctx.drawImage(c, 0, 0, W, H); ctx.restore(); }
  if (plant && T > 0) drawFlat(pen, map, plant, T, pal, look); }
let lay = null; function layer() { lay ||= document.createElement('canvas'); lay.width = W; lay.height = H; const c = lay.getContext('2d'); c.strokeStyle = pal.ink; drawStrokes(c, W, H); return lay; }

let slow = 0, frames = 0;
function frame(now) { raf = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; const t0 = performance.now();
  T = dir > 0 ? T + dt : Math.max(0, Math.min(T, (flock || plant)?.total || 0) - dt * ((flock || plant)?.total || 1) / .5);
  if (flock) { const f = flock, want = hz(); f.hz ??= want; f.hz += (want - f.hz) * (1 - Math.exp(-dt / .7)); f.phase = (f.phase + f.hz * dt) % 1; f.clock += dt; if (!calmly.matches || S.beat > 0) { f.flow = (f.flow || 0) + dt * .055; f.ground = (f.ground || 0) + dt * .22 * Math.cos(f.bird.yaw); } if (dir > 0 && T > f.total && !calmly.matches && (f.next ??= 1, (f.next -= dt) < 0)) { f.shed(T); f.next = 1.1 + Math.random() * 1.4; } f.fall(dt); }
  const moving = plant && rustle(dt); if (flock || plant || inking) paint();
  if (flock) { slow = slow * .95 + (performance.now() - t0) * .05; if (++frames === 300) log('speed', { ms: +slow.toFixed(1), dpr: DPR, w: W, h: H }); if (frames > 90 && slow > 15 && DPR > 1) { DPR = Math.max(1, DPR - .5); frames = 0; size(true); log('lower resolution', { ms: +slow.toFixed(1), dpr: DPR }); } }
  if ((flock && !resting()) || busy || moving || (plant && (dir < 0 ? T > 0 : T < plant.total))) wake(); else if (plant && dir > 0) window.__done = true; }
const resting = () => calmly.matches && hz() === 0 && flock.hz < .002 && dir > 0 && T > flock.total && !flock.fallen.length;
function wake() { window.__done = false; if (!raf && document.visibilityState === 'visible') { raf = requestAnimationFrame(frame); } }
document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });

// Leaves give way to a passing pointer and swing back.
const gust = []; function rustle(dt) { if (dir < 0) return false; let on = false; const parts = [plant.leaves, plant.buds, plant.flowers]; for (const g of gust) for (const list of parts) for (const o of list) { const dx = o.x - g.x, dy = o.y - g.y, d = Math.hypot(dx, dy), R = plant.r * 3.2; if (d < R) { const cx = Math.cos(o.a || 0), sy = Math.sin(o.a || 0); o.vs = (o.vs || 0) + clamp((cx * g.vy - sy * g.vx) / plant.r, -6, 6) * (1 - d / R) * .22; sway = true; } } gust.length = 0; if (!sway) return false;
  for (const list of parts) for (const o of list) { if (!o.vs && !o.sway) continue; o.vs = (o.vs || 0) + (-60 * (o.sway || 0) - 5 * (o.vs || 0)) * dt; o.sway = clamp((o.sway || 0) + o.vs * dt, -.35, .35); if (Math.abs(o.sway) < .002 && Math.abs(o.vs) < .02) { o.sway = 0; o.vs = 0; } else on = true; } sway = on; return on; }

function size(keep) { const r = canvas.getBoundingClientRect(); if (!keep) DPR = Math.min(window.devicePixelRatio || 1, flock || S.shape === 'fly' ? 2 : 3); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height)); canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); place(); paint(); }

// ---- pointer ----------------------------------------------------------------------------------------------------------------
let hold = null, inking = null, later = 0; const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('pointerdown', e => { if (e.button) return; const [x, y] = pos(e); canvas.setPointerCapture(e.pointerId); hold = { x, y, px: x, py: y, moved: 0, yaw: cam.yaw, pitch: cam.pitch, id: e.pointerId }; if (S.shape === 'draw') { clearTimeout(later); inking = { b: .115, p: [[x / W, y / H]] }; S.strokes.push(inking); hint(); paint(); } });
canvas.addEventListener('pointermove', e => { const [x, y] = pos(e); if (hold && e.pointerId !== hold.id) return; if (hold) { hold.moved = Math.max(hold.moved, Math.hypot(x - hold.x, y - hold.y)); if (inking) { inking.p.push([x / W, y / H]); paint(); hold.px = x; hold.py = y; return; } if (flock) { cam.yaw = hold.yaw - (x - hold.x) * .008; cam.pitch = clamp(hold.pitch + (y - hold.y) * .006, -1.3, 1.4); wake(); return; } }
  if (plant && map && dir > 0 && !calmly.matches) { const p = hold || (canvas._p ||= { px: x, py: y }); gust.push({ x: (x - map_ox()) / map.scale, y: (y - map_oy()) / map.scale, vx: (x - p.px) / map.scale * 6, vy: (y - p.py) / map.scale * 6 }); p.px = x; p.py = y; if (gust.length > 6) gust.shift(); wake(); } });
const map_ox = () => { map.put(0, 0); return map.X; }, map_oy = () => { map.put(0, 0); return map.Y; };
const up = e => { if (!hold || e.pointerId !== hold.id) return; const h = hold; hold = null; if (inking) { inking = null; later = setTimeout(() => regrow('drawing'), 650); return; } if (h.moved < 7 && plant && !busy) seedAt((h.x - map_ox()) / map.scale, (h.y - map_oy()) / map.scale); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => { if (hold?.id === e.pointerId) { hold = null; if (inking) { inking = null; later = setTimeout(() => regrow('drawing'), 650); } } });
async function seedAt(x, y) { const p = plant, id = job; if (!calmly.matches) { dir = -1; wake(); while (T > 0) { await new Promise(r => setTimeout(r, 25)); if (id !== job || plant !== p) return; } } schedule(p, x, y, 5.5); T = calmly.matches ? 1e3 : 0; dir = 1; tapped = true; hint(); log('seed', { x: Math.round(x), y: Math.round(y) }); wake(); }

// ---- controls -----------------------------------------------------------------------------------------------------------------
let tapped = false; const REAL = 3.86, hz = () => S.beat <= 2 ? 0 : REAL * Math.pow((S.beat - 2) / 98, 2.1);
function hint() { const h = $('#hint'), draw = S.shape === 'draw' && !S.strokes.length; h.classList.toggle('centre', draw || (S.shape === 'picture' && !S.image)); h.textContent = draw ? 'Draw a shape here' : S.shape === 'picture' && !S.image ? matchMedia('(pointer: coarse)').matches ? 'Choose a picture' : 'Choose a picture, or drop one here' : S.shape === 'fly' ? (turned ? '' : 'Drag to look around') : S.shape === 'draw' || tapped ? '' : 'Tap where the plant should start'; }
let turned = false; canvas.addEventListener('pointerup', () => { if (flock) { turned = true; hint(); } });
function labels() { const v = hz(); $('#beat-out').textContent = v === 0 ? 'gliding' : v > 3.8 ? '3.9 a second, full speed' : `${v < 1 ? v.toFixed(2) : v.toFixed(1)} a second`; $('#size-out').textContent = S.size < 34 ? 'large' : S.size > 72 ? 'small' : 'medium'; $('#bloom-out').textContent = S.bloom === 0 ? 'none' : S.bloom < 34 ? 'few' : S.bloom > 72 ? 'many' : 'some'; $('#beat').setAttribute('aria-valuetext', $('#beat-out').textContent); $('#size').setAttribute('aria-valuetext', $('#size-out').textContent); $('#bloom').setAttribute('aria-valuetext', $('#bloom-out').textContent); }
function colours() { pal = PALETTES[S.pal]; look = table(pal); const r = document.documentElement, s = r.style; s.setProperty('--bg', pal.bg); s.setProperty('--ink', pal.dark ? '#ece6d6' : pal.ink); s.setProperty('--leaf', pal.dark ? pal.leaf[1] : pal.leaf[2]); s.setProperty('--bloom', pal.bloom[0]); r.classList.toggle('dark', pal.dark); $('meta[name=theme-color]').content = pal.bg; }
function shown() { for (const el of document.querySelectorAll('[data-for]')) el.hidden = el.dataset.for !== S.shape; $('#ctx').hidden = S.shape === 'raven'; canvas.setAttribute('aria-label', { raven: 'A perched raven filled with vines, leaves and flowers', fly: 'A raven made of vines, leaves and flowers, flying', word: `The word ${S.word} filled with vines, leaves and flowers`, draw: 'Your drawing, filled with vines, leaves and flowers', picture: 'Your picture’s outline, filled with vines, leaves and flowers' }[S.shape]); }
function hash() { const q = new URLSearchParams({ shape: S.shape, ...(S.shape === 'word' ? { word: S.word } : {}), leaves: S.size, flowers: S.bloom, colour: S.pal, seed: S.seed, ...(S.shape === 'fly' ? { beat: S.beat } : {}) }); try { history.replaceState(null, '', location.pathname + location.search + '#' + q); } catch {} }
function read() { const q = new URLSearchParams(location.hash.slice(1)), n = (k, d) => q.has(k) && Number.isFinite(+q.get(k)) ? clamp(+q.get(k), 0, 100) : d; if (['raven', 'fly', 'word'].includes(q.get('shape'))) S.shape = q.get('shape'); if (q.get('word')) S.word = q.get('word').slice(0, 24); S.size = n('leaves', S.size); S.bloom = n('flowers', S.bloom); S.beat = n('beat', calmly.matches ? 0 : S.beat); if (Object.hasOwn(PALETTES, q.get('colour') || '')) S.pal = q.get('colour'); if (/^\d{1,9}$/.test(q.get('seed') || '')) S.seed = +q.get('seed'); }
$('#palettes').insertAdjacentHTML('beforeend', Object.entries(PALETTES).map(([k, p]) => `<label title="${p.name}"><input type="radio" name="pal" value="${k}" aria-label="${p.name}"><span style="background:conic-gradient(${p.leaf[2]} 0 38%,${p.leaf[0]} 0 62%,${p.bloom[0]} 0 82%,${p.bg} 0)"></span></label>`).join(''));
let wait = 0; const soon = why => { clearTimeout(wait); wait = setTimeout(() => regrow(why), 320); };
$('#shapes').addEventListener('change', e => { S.shape = e.target.value; if (plant || flock) { dir = -1; } shown(); size(); regrow('shape'); if (S.shape === 'picture' && !S.image) $('#pick').focus(); });
$('#palettes').addEventListener('change', e => { S.pal = e.target.value; colours(); hash(); paint(); });
$('#size').addEventListener('input', e => { S.size = +e.target.value; labels(); soon('size'); }); $('#bloom').addEventListener('input', e => { S.bloom = +e.target.value; labels(); soon('flowers'); });
$('#beat').addEventListener('input', e => { S.beat = +e.target.value; labels(); hash(); wake(); });
$('#word').addEventListener('input', e => { S.word = e.target.value; shown(); clearTimeout(wait); wait = setTimeout(() => regrow('word'), 550); });
$('#dock').addEventListener('submit', e => { e.preventDefault(); if (document.activeElement === $('#word')) $('#word').blur(); S.seed = 1 + (Math.random() * 99999 | 0); regrow('again'); });
$('#clear').addEventListener('click', () => { S.strokes = []; regrow('clear'); }); $('#pick').addEventListener('click', () => $('#file').click()); $('#file').addEventListener('change', e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; });
$('#about-open').addEventListener('click', () => $('#about').showModal()); $('#about').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---- pictures: whatever differs from the background becomes the shape -------------------------------------------------------------
async function load(file) { try { const url = URL.createObjectURL(file), im = new Image(); im.src = url; await im.decode(); const iw = im.naturalWidth || 800, ih = im.naturalHeight || 800, k = 900 / Math.max(iw, ih), w = Math.max(8, Math.round(iw * k)), h = Math.max(8, Math.round(ih * k)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h); URL.revokeObjectURL(url); const px = g.getImageData(0, 0, w, h); cutout(px, w, h); g.putImageData(px, 0, 0); S.image = { c, w, h }; S.shape = 'picture'; $('input[value=picture]').checked = true; shown(); size(); log('picture', { w: iw, h: ih, type: file.type }); regrow('picture'); } catch (e) { log('picture failed', { error: String(e), type: file?.type }); $('#hint').textContent = 'That file could not be read as a picture.'; } }
export function cutout(px, w, h) { const d = px.data, n = w * h; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++; if (clear > n * .02) { for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0; return 'alpha'; }
  const rim = [[], [], []]; for (let x = 0; x < w; x += 3) for (const y of [0, h - 1]) for (let c = 0; c < 3; c++) rim[c].push(d[4 * (y * w + x) + c]); for (let y = 0; y < h; y += 3) for (const x of [0, w - 1]) for (let c = 0; c < 3; c++) rim[c].push(d[4 * (y * w + x) + c]); const bg = rim.map(v => v.sort((a, b) => a - b)[v.length >> 1]);
  const v = new Float32Array(n), hist = new Float64Array(256); for (let i = 0; i < n; i++) { v[i] = Math.min(255, Math.hypot(d[4 * i] - bg[0], d[4 * i + 1] - bg[1], d[4 * i + 2] - bg[2]) / 1.732); hist[v[i] | 0]++; } let sum = 0, wB = 0, sB = 0, best = 0, thr = 60; for (let i = 0; i < 256; i++) sum += i * hist[i]; for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB || wB === n) continue; sB += i * hist[i]; const m = wB * (n - wB) * (sB / wB - (sum - sB) / (n - wB)) ** 2; if (m > best) { best = m; thr = i; } }
  thr = Math.max(14, thr); for (let i = 0; i < n; i++) { d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = 0; d[4 * i + 3] = clamp((v[i] - thr) / 14 + .5, 0, 1) * 255; } return 'contrast'; }
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/')); if (f) load(f); }); addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); load(f); } });

// ---- saving -------------------------------------------------------------------------------------------------------------------------
async function give(blob, name) { const f = new File([blob], name, { type: blob.type }); log('save', { name, bytes: blob.size }); if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); }
const fname = x => `overgrown-${S.shape === 'word' ? S.word.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'word' : S.shape}.${x}`;
export function frameBox() { if (flock) return { w: W, h: H, m: null }; const [bx, by, bw, bh] = plant.box, pad = Math.max(bw, bh) * .07, k = 2400 / (Math.max(bw, bh) + 2 * pad); return { w: Math.round((bw + 2 * pad) * k), h: Math.round((bh + 2 * pad) * k), m: flatMap(k, (pad - bx) * k, (pad - by) * k) }; }
$('#png').addEventListener('click', () => { if (!plant && !flock) return; const b = frameBox(), k = flock ? Math.min(3, 2400 / Math.max(W, H)) : 1, c = document.createElement('canvas'); c.width = Math.round(b.w * k); c.height = Math.round(b.h * k); const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round'; if (flock) flying(canvasPen(g), g, W, H); else { g.fillStyle = pal.bg; g.fillRect(0, 0, b.w, b.h); drawFlat(canvasPen(g), b.m, plant, T, pal, look); } c.toBlob(x => x && give(x, fname('png')), 'image/png'); });
export function svgText() { const b = frameBox(), p = svgPen(); if (flock) flying(p, null, W, H); else drawFlat(p, b.m, plant, T, pal, look); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w} ${b.h}"><rect width="${b.w}" height="${b.h}" fill="${pal.bg}"/>${p.out.join('')}</svg>`; }
$('#svg').addEventListener('click', () => { if (plant || flock) give(new Blob([svgText()], { type: 'image/svg+xml' }), fname('svg')); });

// ---- start ---------------------------------------------------------------------------------------------------------------------------
read(); $(`input[name=shape][value=${S.shape}]`).checked = true; $('#word').value = S.word; $('#size').value = S.size; $('#bloom').value = S.bloom; $('#beat').value = S.beat; colours(); $(`input[name=pal][value=${S.pal}]`).checked = true; labels(); shown(); size(); new ResizeObserver(() => size()).observe(canvas); addEventListener('hashchange', () => { read(); location.reload(); }); regrow('open');
window.__app = { S, get plant() { return plant; }, get flock() { return flock; }, get T() { return T; }, set T(v) { T = v; }, cam, paint, svgText, get W() { return W; }, get H() { return H; } };
