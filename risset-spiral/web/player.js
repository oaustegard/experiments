// AudioWorklet: plays queued chunks of interleaved stereo and reports how far it has got.
registerProcessor("player", class extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.at = 0; this.queued = 0; this.played = 0; this.goal = 3072; this.on = false; this.gain = 0; this.begun = false;
    this.port.onmessage = ({ data }) => { if (data.engine) { this.engine = data.engine; this.engine.onmessage = (e) => this.take(e.data); } };
  }
  take({ audio, goal }) { this.q.push(audio); this.queued += audio.length / 2; this.goal = goal; }
  process(_, [[L, R = L]]) {
    const n = L.length; let dropped = false;
    if (!this.on && this.queued >= this.goal - 1024) this.on = this.begun = true;
    if (this.on && this.queued < n) { this.on = false; this.gain = 0; dropped = this.begun; }
    if (this.on) {
      const last = this.queued < 2 * n;        // nothing behind this block: fade out, so a gap does not click
      for (let i = 0; i < n; i++) {
        const c = this.q[0]; this.gain = last ? Math.max(0, this.gain - 1 / n) : Math.min(1, this.gain + 1 / n);
        L[i] = soft(c[this.at++] * this.gain); R[i] = soft(c[this.at++] * this.gain);
        if (this.at === c.length) { this.q.shift(); this.at = 0; }
      }
      this.queued -= n; this.played += n;
    }
    if (dropped || this.played % 512 < n) { this.engine?.postMessage({ played: this.played, dropped }); this.port.postMessage({ played: this.played, time: currentTime }); }
    return true;
  }
});
const soft = (x) => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((a - 0.7) / 0.29)); };   // rounds off rare peaks
