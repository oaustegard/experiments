// The page: loads the organ, runs the recital's timeline and the camera, and turns every sounding pipe into light.
import { STOPS, STOP, PIPES, PIPES_OF, RANGE } from "./stops.js";
import { Organ } from "./organ.js";
import { mountUI } from "./ui.js";
import { View, SHOTS, N_KEYS } from "./view.js";
import { knobAtlas, musicPage } from "./labels.js";
import * as art from "./art.js";

const query = new URLSearchParams(location.search), log = (m, d) => { if (window.Relay?.log) Relay.log(m, d); else if (query.has("debug")) console.log(m, JSON.stringify(d || {})); };
try { window.Relay?.start({ page: "all-the-stops", build: window.BUILD }); } catch {}
const $ = (s) => document.querySelector(s), canvas = $("#view"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const LOUD = 1.1, QUIET = 1.5;                                // the first prelude is turned up a little, so that it can be heard on a phone
let out = null, view = null, organ = null, ctx = null, score = null, mode = "title", shotChoice = "auto", timeline = null, waitUntil = 0;

// ---- sound --------------------------------------------------------------------------------------------------------
const awake = () => { navigator.wakeLock?.request("screen").then((l) => { unlock.lock?.release?.().catch(() => {}); if (mode === "title") l.release().catch(() => {}); else unlock.lock = l; }).catch(() => {}); };
function unlock() {                                          // inside a tap: start audio, past the iPhone's silent switch too
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  if (!unlock.el) { const n = 2205, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); w(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 44100, true); b.setUint32(28, 88200, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, n * 2, true); unlock.el = new Audio(URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }))); }
  unlock.el.play().catch(() => {}); const p = ctx.resume(); awake();
  setTimeout(() => { const t = ctx.currentTime; setTimeout(() => { if (ctx.currentTime - t < 0.2 && ctx.state !== "suspended") ui.toast("The browser says it is playing, but no sound is leaving it. Try another output device or restart the browser."); log("audio clock", { state: ctx.state, moved: +(ctx.currentTime - t).toFixed(2), sr: ctx.sampleRate }); }, 1500); }, 600);
  return p;
}
function thump(when, gain) {                                 // a firework's report, heard through the walls about a second after its flash
  const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(72, when); o.frequency.exponentialRampToValueAtTime(31, when + 0.35); g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(gain, when + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.9); o.connect(g).connect(ctx.destination); o.start(when); o.stop(when + 1);
}

// ---- what is sounding, for the picture --------------------------------------------------------------------------
const held = [new Map(), new Map(), new Map()], drawn = new Set(), knob = new Float32Array(24), level = new Float32Array(PIPES.length), want = new Uint8Array(PIPES.length), keyPos = new Float32Array(N_KEYS), keyWant = new Uint8Array(N_KEYS);
const HUE = { principal: [1.0, 0.66, 0.26], stopped: [0.52, 0.72, 1.0], chimney: [0.55, 0.80, 0.95], quintadena: [0.62, 0.70, 1.0], taper: [0.66, 0.95, 0.72], trumpet: [1.0, 0.36, 0.13], posaune: [1.0, 0.28, 0.10], krummhorn: [1.0, 0.45, 0.22] };
const keyId = (div, midi) => (div === 0 ? midi - 36 : (div - 1) * 54 + midi - 36 + 30);
let dirty = true;
function press(div, midi, on) { const m = held[div], n = (m.get(midi) || 0) + (on ? 1 : -1); if (n > 0) m.set(midi, n); else m.delete(midi); if (midi >= RANGE[div][0] && midi <= RANGE[div][1]) keyWant[keyId(div, midi)] = n > 0 ? 1 : 0; dirty = true; }
function draw(id, on) { if (on) drawn.add(id); else drawn.delete(id); dirty = true; }
function clearLive() { held.forEach((m) => m.clear()); keyWant.fill(0); dirty = true; }
function resolve() {
  want.fill(0); dirty = false;
  for (const id of drawn) { const s = STOP[id]; if (!s.ranks.length) continue; const from = s.div === 2 && drawn.has("couple") ? [held[2], held[1]] : [held[s.div]]; for (const m of from) for (const k of m.keys()) for (const i of PIPES_OF[id][k] || []) want[i] = 1; }
}
const energy = [0, 0, 0];
function animate(dt) {
  if (dirty) resolve(); const up = 1 - Math.exp(-dt / 0.035), dn = 1 - Math.exp(-dt / 0.16), L = view.live; const sum = [0, 0, 0];
  for (let i = 0; i < PIPES.length; i++) {
    const t = want[i]; if (!t && level[i] < 0.002) { if (L[i * 4] !== 0) L.fill(0, i * 4, i * 4 + 3); level[i] = 0; continue; }
    level[i] += (t - level[i]) * (t ? up : dn); const p = PIPES[i], h = HUE[p.family], a = level[i] * 6; sum[p.div] += level[i] * 10 ** (p.level / 14) * (p.feet >= 8 ? 1 : 0.5); L[i * 4] = h[0] * a; L[i * 4 + 1] = h[1] * a; L[i * 4 + 2] = h[2] * a;
  }
  const u2 = 1 - Math.exp(-dt / 0.03), o = PIPES.length * 4; for (let k = 0; k < N_KEYS; k++) { keyPos[k] += (keyWant[k] - keyPos[k]) * u2; L[o + k * 4] = keyPos[k]; }
  STOPS.forEach((s, i) => { knob[i] += ((drawn.has(s.id) ? 1 : 0) - knob[i]) * (1 - Math.exp(-dt / 0.07)); L[o + (N_KEYS + i) * 4] = knob[i]; });
  for (let d = 0; d < 3; d++) { const t = Math.sqrt(sum[d]) * [0.5, 0.36, 0.5][d]; energy[d] += (t - energy[d]) * (1 - Math.exp(-dt / (t > energy[d] ? 0.05 : 0.22))); }
}

// ---- fireworks outside, seen only as light through the window ----------------------------------------------------
const SPARK = [[1, 0.93, 0.8], [1, 0.62, 0.25], [1, 0.3, 0.22], [0.45, 1, 0.55], [0.5, 0.7, 1.3], [1.1, 0.5, 1.1]]; let bursts = [];
function skyLight(now) {
  const g = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; bursts = bursts.filter((b) => now < b.t + 4);
  for (const b of bursts) { const a = now - b.t; if (a < 0) continue; const e = b.p * (Math.min(a / 0.04, 1) * (1.5 * Math.exp(-a / 0.12) + Math.exp(-a / 0.75) * (1 + 0.25 * Math.sin(a * 53 + b.t * 9) * Math.sin(a * 31)))); for (let k = 0; k < 3; k++) g[b.g][k] += e * b.c[k]; }
  return g.map((c) => { const k = 1 / (1 + 0.28 * Math.max(...c)); return c.map((x) => x * k); });      // several at once must not wash the picture out
}
function plan(t0, from, to, every, power, audible) {          // random bursts between two times
  const out = []; let t = from; while (t < to) { out.push({ t: t0 + t, g: (Math.random() * 3) | 0, p: power * (0.5 + 0.8 * Math.random()), c: SPARK[(Math.random() * SPARK.length) | 0], a: audible, d: 0.8 + Math.random() * 0.9 }); t += every * (0.25 + 1.5 * Math.random() ** 1.5); } return out;
}

// ---- the recital --------------------------------------------------------------------------------------------------
// Times in seconds from the recital's zero. The old year's prelude, twelve strokes while the stops are pulled, the new year's.
const PRE = 4.5, STROKE = 2.35;
function compose(skipFirst = false) {
  const [old, neu] = score.pieces, ev = [], shots = [], captions = []; const first = old.stops.filter((s) => s[0] <= 0.01 && s[2]).map((s) => s[1]); let bell = 0;
  if (!skipFirst) {
    first.forEach((id, i) => ev.push([1.1 + i * 0.42, "knob", id, true])); for (const [a, b, m, d] of old.notes) ev.push([PRE + a, "on", d, m], [PRE + b, "off", d, m]); for (const [t, id, on] of old.stops) if (t > 0.01) ev.push([PRE + t, "knob", id, on]);
    captions.push([PRE - 2.2, { title: old.title, english: old.english, opus: old.opus }]); const e = PRE + old.duration; first.forEach((id, i) => ev.push([e + 2.6 + i * 0.22, "knob", id, false])); bell = e + 7.5;
    shots.push([0, "nave"], [PRE + 24.9, "front"], [PRE + 44.3, "console"], [PRE + 66.5, "upper"], [PRE + 88.7, "inside"], [PRE + 111, "nave"], [PRE + 130, "front"]);
  }
  shots.push([bell - 1.6, "rose"], [bell + STROKE * 2 + 0.2, "console"], [bell + STROKE * 10 - 0.1, "front"]); captions.push([bell + 0.6, { title: "Midnight", english: "Twelve strokes, and all the stops" }]);
  const order = ["pd-sub16", "hw-bord16", "hw-princ8", "ow-ged8", "hw-rohr8", "ow-quint8", "pd-oct8", "hw-oct4", "ow-princ4", "pd-princ16", "ow-nasat", "hw-quint", "ow-gems2", "hw-oct2", "pd-chor4", "ow-sesq", "ow-krumm8", "hw-tromp8", "pd-tromp8", "ow-cymb", "hw-mix", "pd-pos16", "couple", "zimbel"];
  for (let k = 0; k < 12; k++) { ev.push([bell + k * STROKE, "bell", 1]); ev.push([bell + k * STROKE + 0.95, "knob", order[2 * k], true], [bell + k * STROKE + 1.5, "knob", order[2 * k + 1], true]); }
  const s = bell + 12 * STROKE + 0.5; for (const [a, b, m, d] of neu.notes) ev.push([s + a, "on", d, m], [s + b, "off", d, m]); for (const [t, id, on] of neu.stops) if (t > 0.01) ev.push([s + t, "knob", id, on]);
  captions.push([s + 0.2, { title: neu.title, english: "In thee is joy", opus: neu.opus }]); const end = s + neu.duration;
  shots.push([s - 0.3, "nave"], [s + 11.5, "console"], [s + 28.3, "inside"], [s + 40.1, "front"], [s + 54, "tower"], [s + 68, "rose"], [s + 82, "lips"], [s + 97, "inside"], [s + 108, "console"], [s + 117.8, "front"], [s + 133, "nave"]);
  const fw = [...plan(0, bell + 0.25, s, 0.75, 1, 1), ...plan(0, s, s + 60, 2.2, 0.8, 0), ...plan(0, s + 60, s + 117, 4, 0.7, 0), ...plan(0, s + 117, end, 1.3, 0.95, 0), ...plan(0, end, end + 9, 0.7, 1.05, 1)];
  ev.sort((a, b) => a[0] - b[0]); return { ev, shots, captions, fw, bell, start615: s, end, total: end + 10, i: 0, c: 0 };
}
function start(how, offset = 0) {
  const now = new Date(); let tl, zero;
  if (how === "midnight") {
    const inS = query.has("in") ? +query.get("in") : (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000; tl = compose(); let lead = tl.bell; if (inS < lead + 1) { tl = compose(true); lead = 0; } const hit = Date.now() + inS * 1000;
    timeline = null; waitUntil = hit - lead * 1000; start.hit = hit; start.tl = tl; mode = "waiting"; start.at = performance.now(); ui.setMode("waiting"); return;
  }
  tl = compose(); zero = ctx.currentTime + 0.3 - offset; begin(tl, zero, offset);
}
function begin(tl, zero, offset = 0) {
  organ.silence(); clearLive(); for (const s of STOPS) { organ.setStop(s.id, false); draw(s.id, false); ui.setStop(s.id, false); }
  const list = []; for (const e of tl.ev) { const late = e[0] < offset; const t = late ? 0 : zero + e[0]; if (e[1] === "knob") { list.push([t, "stop", e[2], e[3]]); if (!late) organ.clack(t, e[3]); } else if (!late) list.push([t, ...e.slice(1)]); }
  organ.schedule(list); const g = out.gain, now = ctx.currentTime, soft = tl.bell > 0 && offset < tl.bell - 7; g.cancelScheduledValues(now); g.setValueAtTime(soft ? LOUD * QUIET : LOUD, now); if (soft) { g.setValueAtTime(LOUD * QUIET, zero + tl.bell - 6); g.linearRampToValueAtTime(LOUD, zero + tl.bell - 1); }
  for (const f of tl.fw) if (f.a && f.t > offset) thump(zero + f.t + f.d, 0.16 * f.p);
  timeline = Object.assign(tl, { zero, offset }); while (tl.i < tl.ev.length && tl.ev[tl.i][0] < offset) { const e = tl.ev[tl.i++]; if (e[1] === "knob") draw(e[2], e[3]); } bursts = tl.fw.filter((f) => f.t > offset).map((f) => ({ ...f, t: f.t + zero })); mode = "recital"; ui.setMode("recital"); log("recital", { offset, bell: tl.bell, total: tl.total });
}
function stop() { timeline = null; waitUntil = 0; bursts = []; organ?.silence(); if (out) { out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(LOUD, ctx.currentTime, 0.5); } clearLive(); for (const s of STOPS) { organ?.setStop(s.id, false); draw(s.id, false); ui.setStop(s.id, false); } mode = "title"; cutTo = null; unlock.lock?.release?.().catch(() => {}); }

const revive = () => { if (ctx && mode !== "title" && ctx.state !== "running") ctx.resume().catch(() => {}); };
document.addEventListener("pointerdown", revive); document.addEventListener("visibilitychange", () => { if (document.hidden || mode === "title") return; revive(); awake(); log("back", { mode, state: ctx?.state }); });   // a phone stops the sound when it locks

// ---- camera ------------------------------------------------------------------------------------------------------
let cutTo = null, next = null, budget = 0, lastCut = 0;
const pixels = () => { const phone = Math.min(screen.width, screen.height) < 600; const cap = phone ? 480e3 : 1.5e6; if (query.has("px")) return +query.get("px"); if (!view.rate) return 170e3; return clamp(view.rate * 600 * 16 / (5.5 * 36), 170e3, cap); };
function wanted(t) {                                         // [shot now, shot after it, seconds until the change]
  if (mode === "recital" && timeline && shotChoice === "auto") { const s = timeline.shots; let i = 0; while (i + 1 < s.length && s[i + 1][0] <= t) i++; return [s[i][1], s[i + 1]?.[1], s[i + 1] ? s[i + 1][0] - t : 1e9]; }
  if (shotChoice !== "auto") return [shotChoice, null, 1e9]; if (mode === "waiting") { const l = ["nave", "front", "rose", "lips", "console", "tower"], k = Math.floor(performance.now() / 30000); return [l[k % 6], l[(k + 1) % 6], 30 - (performance.now() / 1000) % 30]; }
  return [mode === "play" ? "front" : "nave", mode === "title" ? "front" : null, 1e9];
}
function direct(t) {
  const [now, then, left] = wanted(t), cur = view.cur, key = (s) => s && s.id + s.tag; const tag = JSON.stringify(view.inset) + canvas.width + "x" + canvas.height, is = (s, id) => s && s.id === id && s.tag === tag;
  if (next && !is(next, now) && !is(next, then)) { view.drop(next); next = null; }
  const make = (id) => { const s = view.prepare(id, pixels()); s.tag = tag; return s; };
  if (!is(cur, now)) { if (!next) next = make(now); const q = view.quality(next), late = (performance.now() - lastCut) / 1000; if (is(next, now) && (q >= 26 || (!cur && q >= 1) || (next.born < performance.now() - 7000 && q >= 5))) { view.show(next, mode === "recital" ? 0.9 : 0.6); lastCut = performance.now(); next = null; } }
  else if (!next && then && then !== now && left < 40) next = make(then);
  else if (!next && mode !== "recital" && view.quality(cur) > 24 && cur.w * cur.h * 1.6 < Math.min(pixels(), canvas.width * canvas.height)) next = make(now);      // the same picture again, sharper
  if (next && is(cur, now) && is(next, now) && next.w > cur.w && view.quality(next) >= 40) { view.show(next, 0.8); next = null; }
  view.work(next && !is(cur, now) ? [[next, 40], [view.cur, 400]] : [[view.cur, 20], [next, 90], [view.cur, 420], [next, 200]], 11);
}
function size() {
  const d = Math.min(devicePixelRatio || 1, 2.5); let w = innerWidth * d, h = innerHeight * d; const k = Math.min(1, Math.sqrt(2.6e6 / (w * h))); w = Math.round(w * k); h = Math.round(h * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const i = ui.insets(), r = (x) => Math.round(clamp(x, 0, 0.72) * 50) / 50; view.inset = { top: r(i.top / innerHeight), right: r(i.right / innerWidth), bottom: r(i.bottom / innerHeight), left: r(i.left / innerWidth) };
}

// ---- every frame --------------------------------------------------------------------------------------------------
let last = performance.now(), star = 0, frames = 0, slow = 0, black = 0;
function tick() {
  requestAnimationFrame(tick); const p = performance.now();
  if (mode === "waiting" && p - last < 45 && p - start.at > 6e4 && waitUntil - Date.now() > 2e4) return;      // a long wait draws 20 pictures a second, to spare the battery
  const dt = Math.min((p - last) / 1000, 0.1); last = p; if (!view || view.lost) return; const at = ctx ? ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) : 0; let t = 0;
  if (mode === "waiting" && waitUntil) { const ms = start.hit - Date.now(); ui.setCountdown(ms); if (Date.now() >= waitUntil - 4000 && ctx.state === "running") { const tl = start.tl, due = (waitUntil - Date.now()) / 1000, late = Math.max(0, -due); waitUntil = 0; if (late > tl.total) { stop(); ui.setMode("title"); } else begin(tl, ctx.currentTime + due, late > 1 ? late : 0); } }
  if (timeline) {
    t = at - timeline.zero; const tl = timeline;
    while (tl.i < tl.ev.length && tl.ev[tl.i][0] <= t) { const e = tl.ev[tl.i++]; if (e[1] === "on" || e[1] === "off") { press(e[2], e[3], e[1] === "on"); ui.setKey(e[2], e[3], e[1] === "on"); } else if (e[1] === "knob") { draw(e[2], e[3]); ui.setStop(e[2], e[3]); } }
    while (tl.c < tl.captions.length && tl.captions[tl.c][0] <= t) ui.setNow(tl.captions[tl.c++][1]); ui.setProgress(clamp(t / tl.total, 0, 1), Math.max(0, tl.total - t)); if (t > tl.total) { stop(); ui.setMode("title"); }
  }
  size(); animate(dt); direct(t);
  const sky = skyLight(at), fl = 1 + 0.035 * Math.sin(p * 0.0113) * Math.sin(p * 0.0047) + 0.02 * Math.sin(p * 0.031), on = drawn.has("zimbel"); star += dt * (on ? 1.9 : 0); const warm = (e, b) => { const k = b + e; return [k, k * 0.96, k * 0.9]; };
  const ok = view.frame({ time: p / 1000, weights: [[fl * 1.0, fl * 1.0, fl * 1.0], [1, 1, 1], sky[0], sky[1], sky[2], warm(energy[1], 0.22), warm(energy[2], 0.2), warm(energy[0], 0.16)], star, starOn: on ? 1 : 0, flicker: fl, exposure: 4.3, black }, dt);
  if (ok) { black = Math.min(1, black + dt / 1.2); frames++; slow += dt > 0.03 ? 1 : 0; if (frames === 300 || frames % 3600 === 0) log("frames", { frames, slow, rate: Math.round(view.rate), rows: view.rows, ms: +(view.lastMs || 0).toFixed(1), slot: [view.cur.w, view.cur.h], q: Math.round(view.quality(view.cur)), canvas: [canvas.width, canvas.height], level: organ ? +organ.level.toFixed(4) : null }); }
}

// ---- start ----------------------------------------------------------------------------------------------------------
const ui = mountUI($("#ui"), {
  onRecital: (how) => { unlock(); start(how, +(new URLSearchParams(location.search).get("at") || 0)); },
  onPlay: () => { unlock(); mode = "play"; for (const id of ["hw-princ8", "hw-rohr8", "hw-oct4", "ow-ged8", "ow-princ4", "pd-sub16", "pd-oct8"]) { organ.setStop(id, true); draw(id, true); ui.setStop(id, true); } },
  onStop: (id, on) => { organ.setStop(id, on); organ.clack(0, on); draw(id, on); }, onAllStops: (on) => { STOPS.forEach((s, i) => setTimeout(() => { organ.setStop(s.id, on); if (i % 2 === 0) organ.clack(0, on); draw(s.id, on); ui.setStop(s.id, on); }, i * 32)); },
  onKey: (div, midi, on) => { organ[on ? "noteOn" : "noteOff"](div, midi); press(div, midi, on); }, onDivision: () => {}, onSeat: (s) => organ.setSeat(s, 1.2), onShot: (id) => { shotChoice = id; }, onEnd: () => stop(),
});
ui.setShots(Object.entries(SHOTS).map(([id, s]) => ({ id, label: s.label })), "auto");
(async () => {
  ui.setLoading(0.02, "Building the church"); await document.fonts?.load("40px Fell").catch(() => {});
  const music = fetch("./score.json").then((r) => r.json()).then((j) => (score = j));
  try { view = await View.create(canvas, log); view.onLost = () => ui.toast("The graphics device was lost. Reload the page to get the picture back; the sound goes on."); } catch (e) { log("no picture", { why: e.message }); ui.toast("The live picture needs WebGPU, which did not start here, so you see a still. The organ plays as usual."); document.body.classList.add("dark"); }
  if (view) {
    await music; const list = [() => art.roseWindow(1024), () => art.lancet(256, 1024, 0), () => art.lancet(256, 1024, 1), () => art.pipeShade(1024, 512, 0), () => art.pipeShade(1024, 512, 1), () => art.crest(1024, 768, 0), () => art.crest(1024, 768, 1), () => art.sideWing(384, 1024), () => art.star(512), knobAtlas, () => musicPage(score)];
    for (let i = 0; i < list.length; i++) { view.setArt(i, list[i]()); ui.setLoading(0.05 + 0.3 * i / list.length, "Glazing the windows"); await sleep(0); } requestAnimationFrame(tick);
  }
  ui.setLoading(0.4, "Voicing 1,368 pipes"); ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 0.06 }); organ = new Organ(ctx); const t0 = performance.now(); await organ.init((f) => ui.setLoading(0.4 + 0.6 * f, "Voicing 1,368 pipes")); out = ctx.createGain(); out.gain.value = LOUD; organ.output.connect(out).connect(ctx.destination); await music;
  log("organ ready", { ms: Math.round(performance.now() - t0), sr: ctx.sampleRate }); ui.ready(); window.__stops = { ui, view, organ, ctx, start, stop, get timeline() { return timeline; }, get energy() { return energy; } };
})().catch((e) => { log("failed", { why: e.message, stack: e.stack?.slice(0, 500) }); ui.fail("The organ could not be built in this browser: " + e.message); });
