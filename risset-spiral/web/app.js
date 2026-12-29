import { h, render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import htm from "htm";
import { DEFAULTS, Stacks } from "./stack.js";
import { createSpiral } from "./spiral.js";

const BUILD = "2026-12-29-a", html = htm.bind(h), query = new URLSearchParams(location.search);
globalThis.Relay?.start({ page: "risset-spiral", build: BUILD });
const log = (msg, attrs) => { console.info(msg, attrs ?? ""); globalThis.Relay?.log?.(msg, attrs); };
fetch("build.json", { cache: "no-store" }).then((r) => r.json()).then(({ build }) => { if (build !== BUILD && sessionStorage.getItem("risset:reloaded") !== build) { sessionStorage.setItem("risset:reloaded", build); location.reload(); } }).catch(() => {});

const NOTES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const PRESETS = {
  "Endless rise": {},
  "Endless fall": { speed: -1 / 16 },
  "Choir": { speed: 1 / 24, voices: 40, detune: 16, overtones: 6, centre: 4.6, width: 1.4 },
  "Fifths": { speed: 1 / 20, interval: 7, voices: 6, detune: 7, overtones: 2, centre: 4.6 },
  "Both ways": { speed: 1 / 14, mirror: 1, voices: 4, detune: 6 },
  "Swarm": { speed: -1 / 40, interval: 2, voices: 64, detune: 45, overtones: 2, centre: 5.4, width: 1.1 },
};
// The speed slider runs -1..1 and is squared, so slow speeds get most of its travel.
const speedOf = (v) => Math.sign(v) * v * v, sliderOf = (s) => Math.sign(s) * Math.sqrt(Math.abs(s));
const INTERVALS = { 1: "semitone", 2: "whole tone", 3: "minor third", 4: "major third", 5: "fourth", 6: "tritone", 7: "fifth", 8: "minor sixth", 9: "major sixth", 10: "minor seventh", 11: "major seventh", 12: "octave", 19: "octave and a fifth", 24: "two octaves" };
const noteAt = (x) => { const k = Math.round(x * 12); return `${NOTES[((k % 12) + 12) % 12]}${Math.floor(k / 12)}`; };
const CONTROLS = [
  ["speed", "Speed and direction", -1, 1, 0.01, (s) => (Math.abs(s) < 5e-4 ? "standing still" : `${s > 0 ? "up" : "down"} an octave in ${(1 / Math.abs(s)).toFixed(Math.abs(s) > 0.1 ? 1 : 0)} s`)],
  ["interval", "Distance between tones", 1, 24, 1, (v) => INTERVALS[v] ?? `${v} semitones`],
  ["voices", "Copies of each tone", 1, 64, 1, (v) => `${v}`],
  ["detune", "Detuning of the copies", 0, 100, 1, (v) => (v ? `±${v}% of a semitone` : "none")],
  ["overtones", "Overtones", 1, 12, 1, (v) => (v === 1 ? "none, pure sines" : `${v - 1}`)],
  ["centre", "Loudest pitch", 2, 8, 0.05, (v) => `around ${noteAt(v)}`],
  ["width", "Range of pitches you hear", 0.4, 3, 0.05, (v) => `${(2.355 * v).toFixed(1)} octaves`],
];

// Everything that outlives a render: the audio graph, the engine and what it last said.
const live = { stacks: new Stacks(), states: [], clock: null, ctx: null, port: null, playing: false };

async function startAudio(params, volume, on) {
  if (navigator.audioSession) navigator.audioSession.type = "playback";      // iPhone: sound even with the ring switch off
  const ctx = live.ctx = new AudioContext({ latencyHint: "interactive" }), resumed = ctx.resume();
  await ctx.audioWorklet.addModule("player.js"); await resumed;
  const node = new AudioWorkletNode(ctx, "player", { numberOfInputs: 0, outputChannelCount: [2] }), gain = live.gain = new GainNode(ctx, { gain: 0 }); node.connect(gain).connect(ctx.destination);
  node.port.onmessage = ({ data }) => { live.clock = data; };
  const audio = new MessageChannel(), talk = new MessageChannel(); live.port = talk.port1; node.port.postMessage({ engine: audio.port1 }, [audio.port1]);
  const start = { port: talk.port2, player: audio.port2, sampleRate: ctx.sampleRate, params, forceCpu: query.has("cpu"), pageHasGpu: !!navigator.gpu };
  talk.port1.onmessage = async ({ data }) => {
    if (data.log) log(data.log, data.attrs);
    if (data.noWorkerGpu) { log("no WebGPU in workers, so the engine runs on the page"); const { startEngine } = await import("./engine.js"), again = new MessageChannel(); again.port1.onmessage = talk.port1.onmessage; live.port = again.port1; await startEngine({ ...start, port: again.port2, player: data.player }); return; }
    if (data.state) { live.states.push(data.state); if (live.states.length > 64) live.states.shift(); }
    on(data);
  };
  const worker = live.worker = new Worker("engine.js", { type: "module" });
  worker.onerror = (e) => on({ error: `The sound engine did not start: ${e.message || "unknown error"}` });
  worker.postMessage({ start }, [talk.port2, audio.port2]);
  log("audio started", { sampleRate: ctx.sampleRate, base: ctx.baseLatency, output: ctx.outputLatency });
  gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.08);
}

// What is sounding now: the engine works ahead, so look up the state of the frame that is leaving the speaker.
function heard() {
  const { ctx, clock, states } = live; if (!ctx || !clock || !states.length) return null;
  const frame = clock.played + (ctx.currentTime - clock.time - (ctx.outputLatency || 0)) * ctx.sampleRate;
  let s = states[0]; for (const t of states) if (t.frame <= frame) s = t;
  const k = Stacks.from(s), ahead = Math.min(0.1, Math.max(0, (frame - s.frame) / ctx.sampleRate)); k.target = { ...k.P }; k.step(ahead); return k;
}

function Dial({ onFail }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current; let raf = 0, view = null, before = 0, gone = false, frames = 0;
    const fit = () => { const px = Math.min(devicePixelRatio || 1, 2), w = Math.max(64, Math.round(canvas.clientWidth * px)); if (canvas.width !== w) { canvas.width = canvas.height = w; } };
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const frame = (now) => {
      raf = requestAnimationFrame(frame); const dt = Math.min(0.1, (now - before) / 1000 || 0.016); before = now; fit();
      if (!live.playing) live.stacks.step(still.matches && !live.stacks.hold ? 0 : dt);
      const s = (live.playing && heard()) || live.stacks; view.draw(s, dt); live.shown = s;
      if (++frames === 120) log("display running", { kind: view.kind, width: canvas.width, frame_ms: +(1000 * dt).toFixed(1) });
    };
    fit(); createSpiral(canvas, log, { flat: query.has("flat") }).then((v) => { if (gone) return; view = v; log("display ready", { kind: v.kind }); raf = requestAnimationFrame(frame); }).catch((e) => { log("display failed", { error: String(e) }); onFail(`The picture could not be drawn: ${e.message || e}`); });

    // Turning the dial by hand moves the pitch: once round is one octave.
    let last = null; const angle = (e) => { const r = canvas.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) / (2 * Math.PI); };
    const hold = (on) => { live.stacks.hold = on; if (live.playing) live.port?.postMessage({ hold: on }); };
    const down = (e) => { last = angle(e); canvas.setPointerCapture(e.pointerId); hold(true); };
    const move = (e) => { if (last === null) return; const a = angle(e); let d = a - last; d -= Math.round(d); last = a; if (live.playing) live.port?.postMessage({ push: d }); else live.stacks.push += d; };
    const up = () => { if (last !== null) { last = null; hold(false); } };
    canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); for (const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, up);
    return () => { gone = true; cancelAnimationFrame(raf); };
  }, []);
  return html`<div class="dial"><canvas ref=${ref} role="img" aria-label="A spiral of lights, one for each sine wave. Once round the spiral is one octave, and further out is higher. Drag to turn it."></canvas>
    ${NOTES.map((n, i) => { const a = i / 12 * 2 * Math.PI; return html`<span class="note" aria-hidden="true" style=${`left:${50 + 48.4 * Math.sin(a)}%;top:${50 - 48.4 * Math.cos(a)}%`}>${n}</span>`; })}</div>`;
}

function App() {
  const [P, setP] = useState({ ...DEFAULTS }), [playing, setPlaying] = useState(false), [volume, setVolume] = useState(0.7), [error, setError] = useState(""), [stats, setStats] = useState(null), [saving, setSaving] = useState(null), [engine, setEngine] = useState(null);
  const seen = useRef(0), started = useRef(false);
  const change = (next) => { setP(next); live.stacks.target = { ...next }; live.port?.postMessage({ params: next }); };
  const hear = (m) => {
    if (m.error) { setError(m.error); log("engine error", { error: m.error }); }
    if (m.ready) { setEngine(m); log("engine ready", { gpu: m.gpu, name: m.name }); }
    if (m.state && performance.now() - seen.current > 250) { seen.current = performance.now(); setStats(m); }
    if ("progress" in m) setSaving(m.progress);
    if (m.wavError) { setSaving(null); setError(`The recording failed: ${m.wavError}`); }
    if (m.wav) {
      setSaving(null); log("wav saved", { ms: Math.round(m.ms), seconds: m.seconds }); live.wav = m.wav;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([m.wav], { type: "audio/wav" })); a.download = "endless-glissando.wav"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    }
  };
  const toggle = async () => {
    const on = !playing; setPlaying(on); setError("");
    try {
      if (on && !started.current) { started.current = true; await startAudio(P, volume, hear); live.playing = true; }
      else if (on) { live.port.postMessage({ params: P }); await live.ctx.resume(); live.gain.gain.setTargetAtTime(volume, live.ctx.currentTime, 0.05); live.playing = true; }
      else { live.gain?.gain.setTargetAtTime(0, live.ctx.currentTime, 0.04); setTimeout(() => { if (!live.want) live.ctx?.suspend(); }, 250); if (live.shown) live.stacks.at = live.shown.at.map((a) => ({ ...a })); live.playing = false; }
      live.want = on; log(on ? "play" : "stop", { P });
    } catch (e) { started.current = false; setPlaying(false); setError(`The sound could not start: ${e.message || e}`); log("audio failed", { error: String(e) }); }
  };
  const loud = (v) => { setVolume(v); if (live.gain && playing) live.gain.gain.setTargetAtTime(v, live.ctx.currentTime, 0.03); };
  const preset = Object.keys(PRESETS).find((k) => Object.entries({ ...DEFAULTS, ...PRESETS[k] }).every(([a, v]) => P[a] === v));
  return html`
    <div class="stage"><${Dial} onFail=${setError} /></div>
    <main class="side">
      <h1>Endless Glissando</h1>
      <p>A sound that can climb or fall forever and never get anywhere. Each light is one sine wave, a pure tone. Press play, then drag the spiral to turn it by hand.</p>
      <div class="row"><button type="button" class="play" onClick=${toggle}>${playing ? "Stop" : "Play"}</button>
        <label class="ctl"><span>Volume</span><input type="range" min="0" max="1" step="0.01" value=${volume} onInput=${(e) => loud(+e.target.value)} /></label></div>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <h2>Start from</h2>
      <div class="presets">${Object.keys(PRESETS).map((k) => html`<button type="button" aria-pressed=${preset === k} onClick=${() => { change({ ...DEFAULTS, ...PRESETS[k] }); log("preset", { k }); }}>${k}</button>`)}</div>
      <h2>Shape the sound</h2>
      ${CONTROLS.map(([k, name, min, max, step, say]) => { const v = k === "speed" ? sliderOf(P[k]) : P[k], text = say(P[k]); return html`<label class="ctl"><span>${name}<output>${text}</output></span><input type="range" name=${k} min=${min} max=${max} step=${step} value=${v} aria-valuetext=${text} onInput=${(e) => change({ ...P, [k]: k === "speed" ? speedOf(+e.target.value) : +e.target.value })} /></label>`; })}
      <label class="check"><input type="checkbox" checked=${P.mirror === 1} onChange=${(e) => change({ ...P, mirror: +e.target.checked })} /> Add a second set moving the other way</label>
      <p class="stats" aria-live="off">${stats ? html`${stats.partials.toLocaleString("en")} sine waves now${stats.voices < P.voices && html`, held to ${stats.voices === 1 ? "one copy" : `${stats.voices} copies`} of each tone to keep up`}. ${engine?.gpu ? "Your graphics card" : "The processor"} works ${Math.round(stats.buffer * 1000)} ms ahead.${engine && !engine.gpu ? " This browser has no WebGPU, so the count is limited." : ""}` : navigator.gpu ? "The sound is computed on your graphics card as it plays." : "This browser has no WebGPU, so the processor computes a simpler sound."}</p>
      <button type="button" disabled=${!stats || saving !== null} onClick=${() => { setSaving(0); live.port.postMessage({ wav: 30 }); }}>${saving === null ? "Save 30 seconds as a WAV" : `Rendering ${Math.round(100 * saving)}%`}</button>
      <div class="about">
        <p>The trick is a ladder of tones, usually an octave apart, all sliding together. Each one fades in at one end of the range and out at the other, so no tone is ever heard to leave and the ladder is always the same. Roger Shepard made the stepped version in 1964, and Jean-Claude Risset made it slide.</p>
        <p>Set the distance to anything but an octave and the tones pass through different notes, but the climb still never ends. Many copies, wide detuning and overtones turn it from an illusion into a texture.</p>
        <p><a href="https://github.com/oaustegard/experiments/tree/main/risset-spiral">Code and notes</a></p>
      </div>
    </main>`;
}
render(html`<${App} />`, document.getElementById("app"));
globalThis.risset = live;      // for the tests
