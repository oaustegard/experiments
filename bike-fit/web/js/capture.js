// The camera: finds the rider, says what to change about the picture, and records by itself once the rider pedals.
import { JOINTS as N, facing } from "./fit.js";

const SECONDS = 12, SEEN = .3;
const TYPES = ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp8", "video/webm"];

// ---- voice and beeps: the rider is on the bike, a few metres from the screen ---------------------------------------
let sound = null;
/** Call inside a tap: browsers let a page speak and beep only after one. As "playback", an iPhone with its ring switch off still sounds. */
export function wakeVoice() { try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {} try { sound ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); sound.resume(); } catch {} try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch {} }
export const say = (text) => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "en-US"; u.rate = 1.05; speechSynthesis.speak(u); } catch {} };
export function beep(hz = 880, s = .16, wait = 0) { try { const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + wait; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + s); o.connect(g).connect(sound.destination); o.start(t); o.stop(t + s + .05); } catch {} }

// ---- how far the phone leans ---------------------------------------------------------------------------------------
let gravity = null, listening = false;
/** Call inside a tap. Listens first and asks afterwards, because some browsers never answer the question. */
export function wakeLean() { if (!listening) { listening = true; addEventListener("devicemotion", (e) => { const g = e.accelerationIncludingGravity; if (g?.x == null) return; gravity = gravity ? [gravity[0] * .9 + g.x * .1, gravity[1] * .9 + g.y * .1, gravity[2] * .9 + g.z * .1] : [g.x, g.y, g.z]; }); } try { globalThis.DeviceMotionEvent?.requestPermission?.().catch(() => {}); } catch {} }
/** Degrees that the phone leans clockwise, seen from behind the camera; null when unknown or lying flat. */
export function lean(user) { if (!gravity || Math.hypot(gravity[0], gravity[1]) < 4) return null; let a = Math.atan2(-gravity[0], gravity[1]) * 180 / Math.PI + (screen.orientation?.angle || 0); a = ((a + 90) % 180 + 180) % 180 - 90; return Math.abs(a) > 25 ? null : user ? -a : a; }

// ---- is this a picture we can measure? -----------------------------------------------------------------------------
/** What to say about one frame's joints: { ok, hint }. */
export function check(k, w, h, view) {
  if (!k) return { ok: false, hint: "Get on the bike. The whole rider must be in the picture." };
  const need = view === "front" ? ["hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "toeL", "toeR"] : (() => { const s = facing(k) < 0 ? "L" : "R"; return ["shoulder", "elbow", "wrist", "hip", "knee", "ankle", "toe", "heel"].map((p) => p + s); })();
  const f = facing(k); if (view === "side" && !f) return { ok: false, hint: "Turn the camera so that it sees the bike from the side." }; if (view === "front" && f) return { ok: false, hint: "Put the camera straight ahead of the front wheel." };
  const feet = need.filter((p) => /toe|heel|ankle/.test(p)), bad = (p) => { const q = k[N[p]]; return q[2] < SEEN || q[0] < w * .015 || q[0] > w * .985 || q[1] < h * .015 || q[1] > h * .985; };
  if (feet.some(bad)) return { ok: false, hint: "The feet are not in the picture. Move the camera back or tilt it down." };
  if (need.some(bad)) return { ok: false, hint: view === "front" ? "Both knees must be visible." : "The hand, hip and knee nearest the camera must be visible." };
  const y = k.filter((q) => q[2] > SEEN).map((q) => q[1]), tall = (Math.max(...y) - Math.min(...y)) / Math.min(h, w * 1.6); if (tall < .33) return { ok: false, hint: "Move the camera closer." };
  return { ok: true, hint: "Start pedalling." };
}

/** Runs the camera. on(state) gets { phase: "opening"|"look"|"pedal"|"record", hint, left, lean, joints }. */
export class Capture {
  constructor(video, { view, pose, on, done, fail, log }) { Object.assign(this, { video, view, pose, on, done, fail, log: log || (() => {}) }); this.phase = "opening"; this.trail = []; this.okSince = 0; this.pedalSince = 0; this.said = ["", 0]; this.hint = ["", 0]; }
  async open(user) {
    this.user = user; const turn = (this.turn = (this.turn || 0) + 1); this.stream?.getTracks().forEach((t) => t.stop());
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser gives web pages no camera. You can still use a video from this device.");
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: user ? "user" : "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
    if (this.closed || turn !== this.turn) { s.getTracks().forEach((t) => t.stop()); return; }
    this.stream = s; this.video.muted = true; this.video.playsInline = true; this.video.srcObject = s; await this.video.play();
    const q = s.getVideoTracks()[0]?.getSettings?.() || {}; this.log("camera", { w: this.video.videoWidth, h: this.video.videoHeight, fps: q.frameRate, facing: q.facingMode }); this.set("look"); this.okSince = 0; if (!this.running) { this.running = true; this.loop(); }
    try { this.wake ||= await navigator.wakeLock?.request("screen"); } catch {}
  }
  set(phase, more = {}) { this.phase = phase; this.on({ phase, lean: lean(this.user), ...more }); }
  speak(text, now) { if (text === this.said[0] && now - this.said[1] < 9000) return; if (now - this.said[1] < 3500) return; this.said = [text, now]; say(text); }
  async loop() {
    while (!this.closed) {
      await new Promise((ok) => requestAnimationFrame(ok)); const v = this.video, w = v.videoWidth, h = v.videoHeight; if (!this.pose || this.phase === "record" || !w || v.readyState < 2) { if (this.phase !== "record" && !this.pose) this.set("look", { hint: "Loading the joint model" }); await new Promise((ok) => setTimeout(ok, 100)); continue; }
      let k; try { k = await this.pose.track(v, w, h); } catch (e) { this.fail(e); return; } if (this.closed || this.phase === "record") continue;
      const now = performance.now(), c = check(k, w, h, this.view); if (c.hint !== this.hint[0]) this.hint = [c.hint, now]; this.okSince = c.ok ? this.okSince || now : 0;
      const pedalling = this.pedalling(k, now); if (pedalling && c.ok) { this.pedalSince ||= now; } else if (!pedalling) this.pedalSince = 0;
      if (now - this.hint[1] > 1200) this.speak(c.hint, now);
      if (this.pedalSince && now - this.pedalSince > 2500 && now - this.okSince > 800) { this.record(); continue; }
      this.set(c.ok ? "pedal" : "look", { hint: c.ok && pedalling ? "Keep going. Recording starts in a moment." : c.hint, joints: k, w, h });
    }
  }
  pedalling(k, now) {       // the ankles move up and down by a good part of a thigh, again and again
    if (!k) { this.trail = []; return false; } const thigh = Math.max(...["L", "R"].map((s) => Math.hypot(k[N["hip" + s]][0] - k[N["knee" + s]][0], k[N["hip" + s]][1] - k[N["knee" + s]][1])));
    this.trail.push([now, k[N.ankleL][1] - k[N.hipL][1], k[N.ankleR][1] - k[N.hipR][1], thigh]); while (this.trail[0][0] < now - 2000) this.trail.shift(); if (this.trail.length < 6 || now - this.trail[0][0] < 1200) return false;
    const long = Math.max(...this.trail.map((q) => q[3])), spread = (i) => { const v = this.trail.map((q) => q[i]), m = v.reduce((a, b) => a + b) / v.length; return [Math.max(...v) - Math.min(...v), v.slice(1).filter((x, j) => (x - m) * (v[j] - m) < 0).length]; };
    return [1, 2].some((i) => { const [range, crossings] = spread(i); return range > .35 * long && crossings >= 2; });
  }
  /** Starts recording now; also the button for a helper. */
  record() {
    if (this.phase === "record" || !this.stream) return; const type = TYPES.find((t) => globalThis.MediaRecorder?.isTypeSupported(t)); if (!globalThis.MediaRecorder) { this.fail(new Error("This browser cannot record video. Record with the camera app and use that file.")); return; }
    const rec = new MediaRecorder(this.stream, { ...(type && { mimeType: type }), videoBitsPerSecond: 8e6 }), parts = [], leans = []; rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const t0 = performance.now(), tick = setInterval(() => { const left = Math.max(0, SECONDS - (performance.now() - t0) / 1000), l = lean(this.user); if (l !== null) leans.push(l); this.set("record", { left }); if (left <= 0 && rec.state === "recording") rec.stop(); }, 100);
    rec.onerror = (e) => { clearInterval(tick); this.fail(e.error || new Error("The recording failed.")); };
    rec.onstop = () => { clearInterval(tick); this.tick = null; if (this.closed) return; const seconds = (performance.now() - t0) / 1000, blob = new Blob(parts, { type: rec.mimeType || type }); beep(660); beep(990, .3, .18); say("Done. You can stop."); this.log("recorded", { type: blob.type, mb: +(blob.size / 1e6).toFixed(1), seconds: +seconds.toFixed(1), leans: leans.length }); this.close(); this.done({ blob, seconds, roll: leans.length ? leans.sort((a, b) => a - b)[leans.length >> 1] : 0 }); };
    this.rec = rec; this.tick = tick; this.set("record", { left: SECONDS }); beep(880); say("Recording. Keep pedalling."); rec.start(1000);
  }
  close() { this.closed = true; clearInterval(this.tick); if (this.rec?.state === "recording") this.rec.stop(); this.stream?.getTracks().forEach((t) => t.stop()); this.video.srcObject = null; this.wake?.release?.().catch(() => {}); }
}
