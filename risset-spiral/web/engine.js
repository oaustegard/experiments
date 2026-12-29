// The sound engine: fills the player's queue ahead of time. Runs in a worker, or on the page itself where workers have no WebGPU.
//   in  { params } { push: octaves } { hold } { wav: seconds }    out { ready } { state } { progress } { wav } { log } { error }
import { OscBank, reference } from "./webgpu-kit/oscbank.js";
import { Synth, wav } from "./synth.js";

// MOST leaves room for a full set fading out while another full set fades in.
const BLOCK = 512, BLOCKS = 2, FRAMES = BLOCK * BLOCKS, CAP_CPU = 96, CAP_GPU = 7680, MOST = 2 * CAP_GPU;

async function makeBank(device, inFlight) {
  if (device) return OscBank.create(device, { block: BLOCK, blocks: BLOCKS, maxPartials: MOST, inFlight });
  const u32 = new Uint32Array(MOST * BLOCKS * 8), counts = new Uint32Array(BLOCKS);
  return { input: () => ({ u32, f32: new Float32Array(u32.buffer), counts }), render: async (u, c) => Float32Array.from(reference(u, c, { block: BLOCK, maxPartials: MOST })), destroy() {} };
}
export async function startEngine({ port, player, sampleRate, params, forceCpu }) {
  const say = (m, t) => port.postMessage(m, t ?? []), log = (msg, attrs) => say({ log: msg, attrs });
  let device = null, name = "no WebGPU";
  try {
    const adapter = forceCpu ? null : await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (adapter) { device = await adapter.requestDevice(); const i = adapter.info ?? {}; name = [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "GPU"; }
  } catch (e) { log("no GPU device", { error: String(e) }); }
  device?.lost.then((i) => { if (i.reason !== "destroyed") say({ error: `The graphics card stopped (${i.message || i.reason}). Reload the page.` }); });
  device?.addEventListener("uncapturederror", (e) => log("GPU error", { error: e.error.message }));
  const bank = await makeBank(device, 3), io = bank.input();
  const synth = new Synth({ sampleRate, block: BLOCK, maxPartials: MOST, params, cap: device ? CAP_GPU : CAP_CPU });
  let sent = 0, played = 0, waiting = 0, goal = 3 * FRAMES, order = Promise.resolve(), cost = 0, dead = false, drops = 0;

  // Keep `goal` frames between the player and the last render. Every gap in the sound raises the goal, and gaps that go on lower the partial count.
  const pump = () => {
    while (!dead && waiting < 3 && sent - played < goal) {
      const frame = sent, t0 = performance.now(), state = { frame, ...synth.stacks.state() };
      for (let b = 0; b < BLOCKS; b++) io.counts[b] = synth.fill(io.u32, io.f32, b);
      sent += FRAMES; waiting++;
      const done = bank.render(io.u32, io.counts); done.catch(() => {});
      const partials = synth.count, voices = synth.stacks.target.voices;
      order = order.then(() => done).then((audio) => {
        waiting--; cost += (performance.now() - t0 - cost) * 0.05;
        player.postMessage({ audio, frame, goal }, [audio.buffer]);
        say({ state, partials, voices, buffer: goal / sampleRate, cost, drops, cap: synth.cap }); pump();
      }).catch((e) => { dead = true; say({ error: `Sound stopped: ${e.message || e}` }); });
    }
  };
  player.onmessage = ({ data }) => {
    played = data.played;
    if (data.dropped) { drops++; goal = Math.min(16 * FRAMES, goal + FRAMES); if (drops % 6 === 0) synth.cap = Math.max(64, Math.floor(synth.cap * 0.6)); log("gap in the sound", { drops, goal, cap: synth.cap, cost_ms: +cost.toFixed(1) }); }
    pump();
  };
  port.onmessage = async ({ data }) => {
    if (data.params) synth.set(data.params);
    if (data.push) synth.stacks.push += data.push;
    if ("hold" in data) synth.stacks.hold = data.hold;
    if (data.wav) try { await save(data.wav); } catch (e) { say({ wavError: String(e.message || e) }); }
  };
  async function save(seconds) {      // the same controls, rendered from a fresh start as fast as the GPU goes
    const b = await makeBank(device, 1), x = b.input(), n = Math.ceil(seconds * sampleRate / FRAMES), out = new Float32Array(2 * FRAMES * n), t0 = performance.now();
    const s = new Synth({ sampleRate, block: BLOCK, maxPartials: MOST, params: { ...synth.stacks.target, voices: synth.wanted, overtones: synth.rich }, cap: synth.cap });
    s.stacks.at = synth.stacks.at.map((a) => ({ ...a }));
    for (let i = 0; i < n; i++) { for (let k = 0; k < BLOCKS; k++) x.counts[k] = s.fill(x.u32, x.f32, k); out.set(await b.render(x.u32, x.counts), 2 * FRAMES * i); if (i % 32 === 0) say({ progress: i / n }); }
    b.destroy();
    const fade = sampleRate, last = FRAMES * n - 1; let peak = 0;
    for (let i = 0; i <= last; i++) { const g = Math.min(1, i / fade, (last - i) / fade); out[2 * i] *= g; out[2 * i + 1] *= g; peak = Math.max(peak, Math.abs(out[2 * i]), Math.abs(out[2 * i + 1])); }
    const k = 0.84 / Math.max(peak, 1e-6); for (let i = 0; i < out.length; i++) out[i] *= k;          // peak at -1.5 dB
    const file = wav(out, sampleRate), ms = performance.now() - t0; say({ wav: file, ms, seconds: n * FRAMES / sampleRate }, [file.buffer]);
  }
  say({ ready: true, gpu: !!device, name }); pump();
}
// As a worker, wait for the page to hand over the ports.
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = async ({ data }) => {
  if (!data.start) return;
  if (!navigator.gpu && !data.start.forceCpu && data.start.pageHasGpu) { data.start.port.postMessage({ noWorkerGpu: true, player: data.start.player }, [data.start.player]); return; }
  try { await startEngine(data.start); } catch (e) { data.start.port.postMessage({ error: String(e.message || e) }); }
};
