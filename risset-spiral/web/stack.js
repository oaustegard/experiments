// Where the sliding tones are. A stack is a ladder of tones a fixed interval apart that climbs (or falls) as one. A tone that
// leaves at the top is replaced by one at the bottom, and both ends are silent, so the ladder is always the same ladder.
// Pitch x is in octaves above C0 (16.35 Hz): x = 4 is middle C, and the fraction of x is the note name.
export const C0 = 440 * 2 ** (-57 / 12), SPAN = 10, SLOTS = 128, MAX_VOICES = 64, MAX_OVERTONES = 12, ANCHOR = 4;

export const DEFAULTS = { speed: 1 / 16, interval: 12, voices: 1, detune: 0, overtones: 1, centre: 4.9, width: 1.5, mirror: 0 };
const TAU = { speed: 0.12, interval: 0.25, voices: 0.12, detune: 0.12, overtones: 0.12, centre: 0.12, width: 0.12, mirror: 0.2 };   // seconds each control takes to follow

// Voices of a tone: the first is dead centre, the rest are scattered in tuning and across the stereo field, the same every time.
export const VOICES = (() => {
  let a = 0x51ed270b; const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: MAX_VOICES }, (_, v) => ({ detune: v ? 2 * r() - 1 : 0, pan: v ? 0.9 * (2 * r() - 1) : 0 }));
})();

const ramp = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export const edge = (x) => ramp(x / 0.8) * ramp((SPAN - x) / 0.8);
/** The loudness curve: a bell over pitch, forced to silence at both ends. */
export const bell = (x, P) => edge(x) * Math.exp(-0.5 * ((x - P.centre) / P.width) ** 2);
export const overtoneGain = (h, P) => h ** -1.1 * Math.min(1, Math.max(0, P.overtones - h + 1));
export const voiceGain = (v, P) => Math.min(1, Math.max(0, P.voices - v));

export class Stacks {
  constructor(params = DEFAULTS) { this.P = { ...DEFAULTS, ...params }; this.target = { ...this.P }; this.at = [{ u: 0, base: 0 }, { u: 0.5, base: 0 }]; this.push = 0; this.hold = false; }
  static from(s) { const k = new Stacks(s.P); k.at = s.at.map((a) => ({ ...a })); return k; }
  state() { return { P: { ...this.P }, at: this.at.map((a) => ({ ...a })) }; }
  /** Move on by dt seconds: the controls glide toward their targets, then both ladders slide. */
  step(dt) {
    const P = this.P, T = this.target;
    for (const k in TAU) { const goal = k === "speed" && this.hold ? 0 : T[k], tau = k === "speed" && this.hold ? 0.03 : TAU[k]; P[k] += (goal - P[k]) * (1 - Math.exp(-dt / tau)); if (Math.abs(goal - P[k]) < 1e-5) P[k] = goal; }
    const pushed = this.push * (1 - Math.exp(-dt / 0.035)); this.push -= pushed;
    const d = (P.speed * dt + pushed) * 12 / P.interval;
    this.at.forEach((a, s) => { a.u += s ? -d : d; const n = Math.floor(a.u); a.u -= n; a.base += n; });
  }
  /** Calls f(stack, slot, x, level) for every tone inside the span. A tone keeps its slot from one end to the other. */
  each(f) {
    const sp = this.P.interval / 12;
    for (let s = 0; s < 2; s++) {
      const level = s ? this.P.mirror : 1; if (level < 1e-4) continue;
      const { u, base } = this.at[s], last = Math.floor((SPAN - ANCHOR) / sp - u);
      for (let n = Math.ceil(-ANCHOR / sp - u); n <= last; n++) f(s, (((n - base) % SLOTS) + SLOTS) % SLOTS, ANCHOR + (n + u) * sp, level);
    }
  }
}
