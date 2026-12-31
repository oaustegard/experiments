import { testSound, measure, compare, heard, SETTLE, LISTEN } from "./signal.js";
const $ = (id) => document.getElementById(id), KEY = "sub-polarity:1", log = (m, a) => globalThis.Relay?.log?.(m, a);
let saved = {}, busy = false, player = null;
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* a blocked or damaged store only loses the first recording */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* still in memory */ } };
const session = (type) => { if (navigator.audioSession) navigator.audioSession.type = type; };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const TAP = `registerProcessor("tap", class extends AudioWorkletProcessor { process(i) { const c = i[0][0]; if (c) this.port.postMessage(c.slice()); return true; } });`;

function play(context) {
  const x = testSound(context.sampleRate), buffer = context.createBuffer(1, x.length, context.sampleRate); buffer.copyToChannel(x, 0);
  const source = context.createBufferSource(), gain = context.createGain(); source.buffer = buffer; source.loop = true;
  gain.gain.setValueAtTime(0, context.currentTime); gain.gain.linearRampToValueAtTime(1, context.currentTime + 0.5);
  source.connect(gain).connect(context.destination); source.start();
}

async function record(local, say) {
  const context = new AudioContext({ latencyHint: "playback" }), waking = context.resume(); let stream;   // started inside the tap, or iOS leaves it suspended
  session("play-and-record");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("no microphone");
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }); await waking;
    const track = stream.getAudioTracks()[0], s = track.getSettings(); log("microphone open", { rate: context.sampleRate, device: track.label, echo: s.echoCancellation, noise: s.noiseSuppression, gain: s.autoGainControl });
    const url = URL.createObjectURL(new Blob([TAP], { type: "text/javascript" })); await context.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    const tap = new AudioWorkletNode(context, "tap"), mute = context.createGain(); mute.gain.value = 0; context.createMediaStreamSource(stream).connect(tap).connect(mute).connect(context.destination);
    const blocks = []; let on = false; tap.port.onmessage = ({ data }) => { if (on) blocks.push(data); };
    if (local) play(context);
    say("Keep still and quiet…"); await wait(SETTLE); on = true;
    for (let t = LISTEN; t > 0; t--) { say(`Listening, ${t} s left`); await wait(1); }
    on = false; const x = new Float32Array(blocks.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of blocks) { x.set(b, o); o += b.length; }
    if (x.length < 0.7 * LISTEN * context.sampleRate) throw new Error("interrupted");
    say("Measuring…"); await wait(0.05); return measure(x, context.sampleRate);
  } finally { stream?.getTracks().forEach((t) => t.stop()); await context.close().catch(() => {}); session("auto"); }
}

const WHY = {
  NotAllowedError: "The microphone was not allowed. Allow it for this site in your browser's settings, then try again.",
  NotFoundError: "This device has no microphone.",
  interrupted: "The recording was interrupted. Keep this page open and the screen on, then try again.",
  "no microphone": "This browser cannot use the microphone.",
};
async function take(which) {
  if (busy) return;
  busy = true; const out = $(`say${which}`), local = document.querySelector("[name=from]:checked").value === "here"; stopTone(); draw();
  try {
    const m = await record(local, (t) => { out.textContent = t; });
    log(`recorded ${which}`, { peak: m.peak, heard: heard(m), tones: Object.fromEntries(Object.entries(m.tones).map(([f, t]) => [f, [+t.level.toFixed(1), +t.above.toFixed(1)]])) });
    if (m.clipped) out.textContent = "Too loud for the microphone. Turn the amp down a little and record both wirings again.";
    else if (heard(m) < 4) out.textContent = "The bass tones were too faint. Check that the sound comes from the speakers, turn the amp up a little and record both wirings again.";
    else { if (which === "A") { delete saved.B; $("sayB").textContent = ""; } saved[which] = m; keep(); out.textContent = "Recorded."; }
  } catch (e) { log("recording failed", { name: e.name, message: e.message }); out.textContent = WHY[e.name] ?? WHY[e.message] ?? `The recording failed: ${e.message}`; }
  busy = false; draw(true);
}
function stopTone() { if (!player) return; player.close(); player = null; session("auto"); }
function toggleTone() { if (player) stopTone(); else { session("playback"); player = new AudioContext(); player.resume(); play(player); log("tone on"); } draw(); }

const SAY = {
  A: ["Swap the wires back", (d) => `The first wiring (A) gave ${d} dB more bass at the phone. Unplug the amp, swap the two wires back, and you are done.`],
  B: ["Keep the wires as they are now", (d) => `The swapped wiring (B) gave ${d} dB more bass at the phone. You are done.`],
  same: ["No real difference", () => "The bass measured the same both ways. Either wiring is fine if you can feel the sub working. If you can't, turn its level up on the amp and start over."],
  mixed: ["Too close to call", () => "Some notes may be louder and others quieter. Repeat both recordings with the phone somewhere else you sit. If it stays close, keep whichever sounds fuller."],
  moved: ["The two recordings don't match", () => "The higher notes changed too, and the sub doesn't play those. The volume or the phone's position probably changed. Record both again without touching either."],
  unheard: ["Not enough sound to compare", () => "Turn the amp up a little and record both again."],
};
function draw(fresh) {
  const { A, B } = saved; $("recA").disabled = busy; $("recB").disabled = busy || !A; $("tone").disabled = busy;
  $("recA").textContent = A ? "Record A again" : "Record wiring A"; $("recB").textContent = B ? "Record B again" : "Record wiring B";
  $("tone").textContent = player ? "Stop the test sound" : "Play the test sound"; $("again").hidden = !A || busy; $("result").hidden = !(A && B) || busy;
  if (A && !busy && !$("sayA").textContent) $("sayA").textContent = "Recorded.";
  if (!(A && B) || busy) return;
  const r = compare(A, B), [head, text] = SAY[r.verdict]; $("verdict").textContent = head; $("why").textContent = text(Math.abs(r.mean ?? 0).toFixed(1));
  $("bars").replaceChildren(...r.tones.map(({ f, d }) => {
    const li = document.createElement("li"); li.className = d > 0 ? "up" : "down"; li.style.setProperty("--h", Math.min(1, Math.abs(d) / 12));
    li.innerHTML = `<i></i><b>${f}</b><span class="hide"> Hz: B is ${Math.abs(d).toFixed(1)} dB ${d > 0 ? "louder" : "quieter"}</span>`; return li;
  }));
  if (fresh) { log("verdict", { verdict: r.verdict, mean: r.mean, most: r.most, shift: r.shift }); $("result").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
}
$("recA").onclick = () => take("A"); $("recB").onclick = () => take("B"); $("tone").onclick = toggleTone;
$("again").onclick = () => { saved = {}; keep(); $("sayA").textContent = $("sayB").textContent = ""; draw(); scrollTo(0, 0); };
draw(); log("page ready", { mic: !!navigator.mediaDevices?.getUserMedia, hasA: !!saved.A });
fetch("build.json", { cache: "no-store" }).then((r) => r.json()).then(({ build }) => { if (build !== globalThis.BUILD && sessionStorage.getItem("reloaded") !== build) { sessionStorage.setItem("reloaded", build); location.reload(); } }).catch(() => {});
