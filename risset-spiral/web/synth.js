// Turns the stacks into partials for the oscillator bank, one block at a time, and WAV files.
import { packPartial } from "./webgpu-kit/oscbank.js";
import { C0, MAX_OVERTONES as H, MAX_VOICES as V, SLOTS, Stacks, VOICES, bell, overtoneGain, voiceGain } from "./stack.js";

const PL = VOICES.map((v) => Math.cos((v.pan + 1) * Math.PI / 4)), PR = VOICES.map((v) => Math.sin((v.pan + 1) * Math.PI / 4));
const LEVEL = 0.13;      // RMS of each channel, whatever the controls say
const QUIET = 1e-5;      // -100 dB: partials below this are not sent

export class Synth {
  constructor({ sampleRate, block, maxPartials, params, cap = maxPartials }) {
    Object.assign(this, { sampleRate, block, maxPartials, cap, stacks: new Stacks(params), wanted: params?.voices ?? 1, rich: params?.overtones ?? 1, k: 1, count: 0 });
    const n = 2 * SLOTS * V * H; this.ph = Float64Array.from({ length: n }, Math.random); this.f = new Float64Array(n); this.g = new Float64Array(n); this.seen = new Uint32Array(n);
  }
  set(params) { Object.assign(this.stacks.target, params); if ("voices" in params) this.wanted = params.voices; if ("overtones" in params) this.rich = params.overtones; }
  /** Fills block b of the bank's input and returns how many partials it holds. */
  fill(u32, f32, b) {
    const { stacks: S, sampleRate: sr, block, maxPartials, ph, f, g, seen } = this, P = S.P; S.step(block / sr);
    const tones = []; let harm = 0, power = 0;
    S.each((s, slot, x, level) => {
      const hs = []; for (let h = 1; h <= H; h++) { const og = overtoneGain(h, P); if (!og) break; const xh = x + Math.log2(h), q = level * og * bell(xh, P) * top(C0 * 2 ** xh / sr); if (q > QUIET) { hs.push(h, q); power += q * q; harm++; } }
      if (hs.length) tones.push({ at: (s * SLOTS + slot) * V * H, f: C0 * 2 ** x / sr, hs });
    });
    const room = Math.max(1, Math.floor(this.cap / Math.max(1, harm)));      // fewer voices rather than too many partials
    S.target.voices = Math.min(this.wanted, room); P.voices = Math.min(P.voices, room);
    S.target.overtones = Math.min(this.rich, Math.max(1, this.cap / Math.max(1, tones.length)));          // and then fewer overtones
    const vg = VOICES.map((_, v) => voiceGain(v, P)), had = this.had ?? 0; this.had = Math.ceil(P.voices); power *= vg.reduce((a, x) => a + x * x, 0);
    const norm = 2 * LEVEL / Math.sqrt(Math.max(power, 1e-3)), now = ++this.k; let i = 0;
    const det = VOICES.map((v) => 2 ** (v.detune * P.detune / 1200));
    for (const t of tones) for (let q = 0; q < t.hs.length; q += 2) {
      const h = t.hs[q], base = t.hs[q + 1] * norm;
      for (let v = 0; v < Math.max(had, this.had); v++) {      // a voice dropped this block still gets one block to fade
        const id = t.at + v * H + h - 1, f1 = t.f * h * det[v], g1 = base * vg[v], on = seen[id] === now - 1;
        if (i === maxPartials || (!g1 && !on)) continue;
        const f0 = on ? f[id] : f1, g0 = on ? g[id] : 0;
        ph[id] = packPartial(u32, f32, b * maxPartials + i++, ph[id], f0, f1, g0 * PL[v], g1 * PL[v], g0 * PR[v], g1 * PR[v], block);
        f[id] = f1; g[id] = g1; seen[id] = now;
      }
    }
    return this.count = i;
  }
}
const top = (f) => Math.min(1, Math.max(0, (0.46 - f) / 0.04));      // silence before half the sample rate, where a tone would fold back


/** 24-bit stereo WAV from interleaved floats. */
export function wav(samples, sampleRate) {
  const n = samples.length, bytes = new Uint8Array(44 + 3 * n), d = new DataView(bytes.buffer), s = (o, t) => [...t].forEach((c, i) => { bytes[o + i] = c.charCodeAt(0); });
  s(0, "RIFF"); d.setUint32(4, 36 + 3 * n, true); s(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, sampleRate, true);
  d.setUint32(28, sampleRate * 6, true); d.setUint16(32, 6, true); d.setUint16(34, 24, true); s(36, "data"); d.setUint32(40, 3 * n, true);
  for (let i = 0, o = 44; i < n; i++, o += 3) { const v = Math.round(Math.max(-1, Math.min(1, samples[i])) * 8388607); bytes[o] = v; bytes[o + 1] = v >> 8; bytes[o + 2] = v >> 16; }
  return bytes;
}
