// The phone's microphone as raw samples. Voice processing is switched off, since it removes a steady bass tone as if it were noise.
const TAP = `registerProcessor("tap", class extends AudioWorkletProcessor { process(i) { const c = i[0][0]; if (c) this.port.postMessage(c.slice()); return true; } });`;

export class Recorder {
  static async open(log = () => {}) {
    const r = new Recorder(), Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !Ctx) throw new Error("no microphone here");
    r.context = new Ctx({ latencyHint: "playback" }); const waking = r.context.resume();                    // inside the tap, or iOS leaves it suspended
    if (navigator.audioSession) navigator.audioSession.type = "play-and-record";                               // Safari: keeps the test sound playing while the microphone is open
    try {
      r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }); await waking;
      const track = r.stream.getAudioTracks()[0], s = track.getSettings(); r.settings = { rate: r.context.sampleRate, device: track.label, echo: s.echoCancellation, noise: s.noiseSuppression, gain: s.autoGainControl, trackRate: s.sampleRate, channels: s.channelCount };
      log("microphone open", r.settings); track.addEventListener("ended", () => { log("microphone ended"); r.onEnd?.(); });
      const url = URL.createObjectURL(new Blob([TAP], { type: "text/javascript" })); await r.context.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      const from = r.context.createMediaStreamSource(r.stream), tap = new AudioWorkletNode(r.context, "tap", { numberOfOutputs: 1 }), quiet = r.context.createGain(); quiet.gain.value = 0; from.connect(tap).connect(quiet).connect(r.context.destination);
      tap.port.onmessage = ({ data }) => { if (!r.on) return; r.blocks.push(data); r.count += data.length; let p = 0; for (const v of data) p = Math.max(p, Math.abs(v)); r.level = Math.max(p, r.level * 0.92); };
    } catch (e) { await r.close(); throw e; }
    return r;
  }
  constructor() { this.blocks = []; this.count = 0; this.level = 0; this.on = false; }
  get rate() { return this.context.sampleRate; }
  get seconds() { return this.count / this.rate; }
  start() { this.blocks = []; this.count = 0; this.level = 0; this.on = true; }
  samples() { const out = new Float32Array(this.count); let o = 0; for (const b of this.blocks) { if (o + b.length > out.length) break; out.set(b, o); o += b.length; } return out; }
  async close() { this.on = false; this.stream?.getTracks().forEach((t) => t.stop()); if (this.context && this.context.state !== "closed") await this.context.close().catch(() => {}); if (navigator.audioSession) navigator.audioSession.type = "auto"; }
}
