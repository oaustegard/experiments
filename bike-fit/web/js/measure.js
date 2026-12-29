// Plays a video through the joint finder and hands the joints to fit.js. A recording and a file take the same way in.
import { side, front, FitError, median } from "./fit.js";

const LONGEST = 1280, PER_SECOND = 36, TURNS = 10, GIVE_UP = 60;      // picture size, frames wanted per second of video (a little over 30, so that no frame of a 30 fps video is missed), turns that suffice, seconds looked at
const jpeg = (c) => new Promise((ok) => c.toBlob(ok, "image/jpeg", .82));
const nextFrame = (v) => new Promise((ok) => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback((_, m) => ok(m.mediaTime)) : requestAnimationFrame(() => ok(v.currentTime))));
const turnsOf = (r) => r.revs;

/** o: { view: "side"|"front", crank, roll, seconds (when known), onFrame(canvas, joints, share), blocked() (resolves after a tap), stop: AbortSignal, log } */
export async function analyse(video, blob, pose, o) {
  const url = URL.createObjectURL(blob), fit = (t) => (o.view === "front" ? front : side)(t, { crank: o.crank, roll: o.roll || 0 });
  try {
    video.muted = true; video.playsInline = true; video.src = url;
    await new Promise((ok, no) => { video.onloadeddata = ok; video.onerror = () => no(new FitError("This browser cannot play that video. Try one recorded with this device's camera app.")); o.stop?.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))); });
    const k = Math.min(1, LONGEST / Math.max(video.videoWidth, video.videoHeight)), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k), c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d");
    const frames = [], pictures = [], known = o.seconds || (Number.isFinite(video.duration) ? video.duration : 0), end = Math.min(known || GIVE_UP, GIVE_UP);
    let ended = false, last = -1, tried = 0, good = null; const halted = new Promise((ok) => o.stop?.addEventListener("abort", () => ok(null))), over = new Promise((ok) => { video.onended = () => { ended = true; ok(null); }; });
    pose.reset(); x.drawImage(video, 0, 0, w, h); const first = await pose.track(c, w, h), t0 = performance.now(); for (let i = 0; i < 3; i++) await pose.track(c, w, h);
    const cost = (performance.now() - t0) / 3 + 6, rate = () => Math.max(.1, Math.min(1, 1000 / PER_SECOND / Math.max(cost, spent())));      // slow the video down until the joint finder keeps up
    const took = []; const spent = () => (took.length > 5 ? median(took.slice(-20)) : cost);
    o.log?.("analyse", { w, h, known: +known.toFixed(1), kind: pose.kind, ms: Math.round(cost), found: !!first, rate: +rate().toFixed(2) });
    const resume = () => { if (!ended && !finished && !document.hidden) video.play().catch(() => {}); }; let finished = false; video.onpause = resume; document.addEventListener("visibilitychange", resume); o.stop?.addEventListener("abort", () => { finished = true; });
    video.playbackRate = rate(); await video.play().catch(async (e) => { if (e.name !== "NotAllowedError" || !o.blocked) throw e; o.log?.("play needs a tap"); await o.blocked(); await video.play(); });      // an iPhone in low power mode plays nothing without a tap
    while (!ended) {
      const t = await Promise.race([nextFrame(video), over, halted]); if (o.stop?.aborted) throw new DOMException("stopped", "AbortError"); if (t === null) break; if (t <= last) continue; last = t;
      const a = performance.now(); x.drawImage(video, 0, 0, w, h); const shot = jpeg(c), joints = await pose.track(c, w, h);
      frames.push({ t, k: joints }); pictures.push(await shot); took.push(performance.now() - a); o.onFrame?.(c, joints, Math.min(1, t / (end || 1)));
      if (took.length % 15 === 0) { const r = rate(); if (Math.abs(r - video.playbackRate) > .08) video.playbackRate = r; }
      if (t > end) break;
      if (t - tried > 2.5) { tried = t; try { const r = fit({ w, h, frames }); if (turnsOf(r) >= TURNS) { good = r; break; } } catch (e) { if (!(e instanceof FitError)) throw e; } }
    }
    finished = true; document.removeEventListener("visibilitychange", resume); video.pause();
    const r = good || fit({ w, h, frames });
    o.log?.("analysed", { frames: frames.length, seconds: +last.toFixed(1), turns: +r.revs.toFixed(1), perSecond: Math.round(frames.length / last), ms: Math.round(median(took)) });
    return flipbook(r, frames, pictures, w, h);
  } finally { video.onpause = video.onended = video.onerror = null; video.pause(); video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
}

// Keep the pictures of about three turns, and note which of them show the leg straight, bent and with the crank forward.
export function flipbook(r, frames, pictures, w, h) {
  const { play, ...rest } = r, turn = 60 / r.m.cadence, to = play.t.at(-1) - .2, from = Math.max(play.t[0], to - 3 * turn), keep = play.t.map((t, i) => (t >= from && t <= to ? i : -1)).filter((i) => i >= 0);
  const index = new Map(frames.map((f, i) => [f.t, i])), pick = (a) => keep.map((i, n) => [n, Math.abs(((play.crank[i] - a + 540) % 360) - 180) / 5 + play.off[i] * 60 / Math.max(w, h)]).reduce((b, q) => (q[1] < b[1] ? q : b))[0];
  return { r: rest, w, h, flip: { t: keep.map((i) => +(play.t[i] - from).toFixed(3)), crank: keep.map((i) => Math.round(play.crank[i])), joints: Object.fromEntries(Object.entries(play.joints).map(([p, v]) => [p, keep.map((i) => v[i])])), pictures: keep.map((i) => pictures[index.get(play.t[i])]) }, shots: { straight: pick(r.at.bottom), bent: pick(r.at.top), forward: pick(r.at.forward) } };
}
