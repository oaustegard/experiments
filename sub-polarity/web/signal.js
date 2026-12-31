// The test sound and its measurement. Every tone is a whole number of Hz, so a two-second buffer loops without a click.
export const BASS = [45, 53, 62, 73, 86, 101, 119, 140, 165, 194];
export const CHECK = [523, 587, 659, 743, 811, 907, 1013, 1129];                 // too high for a subwoofer: these should not change when it is rewired
export const SETTLE = 2.5, LISTEN = 8;

export function testSound(rate) {
  const n = 2 * rate, out = new Float32Array(n); let seed = 7, peak = 0; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const f of [...BASS, ...CHECK]) { const a = f < 300 ? 1 : 0.25, p = 2 * Math.PI * random(); for (let i = 0; i < n; i++) out[i] += a * Math.sin(2 * Math.PI * f * i / rate + p); }
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] *= 0.7 / peak;
  return out;
}

function power(x, rate, f) {                                                      // Hann-windowed power at one frequency
  let c = 0, s = 0; const w = 2 * Math.PI * f / rate, h = 2 * Math.PI / x.length;
  for (let i = 0; i < x.length; i++) { const v = x[i] * (1 - Math.cos(h * i)); c += v * Math.cos(w * i); s += v * Math.sin(w * i); }
  return (c * c + s * s) / (x.length * x.length);
}
const dB = (p) => 10 * Math.log10(p + 1e-20);
export function measure(x, rate) {                                                // level of each tone, and how far it stands above the noise beside it
  const tones = {}; let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (const f of [...BASS, ...CHECK]) { const level = dB(power(x, rate, f)), noise = dB((power(x, rate, f - 2.5) + power(x, rate, f + 2.5)) / 2); tones[f] = { level, above: level - noise }; }
  return { tones, peak, clipped: peak > 0.985 };
}
export const heard = (m) => BASS.filter((f) => m.tones[f].above > 10).length;

const median = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Compares wiring B with wiring A. A tone counts if at least one recording has it clear of the noise: a tone that nearly vanishes is evidence too. */
export function compare(a, b) {
  const checks = CHECK.filter((f) => a.tones[f].above > 10 && b.tones[f].above > 10), shift = checks.length >= 3 ? median(checks.map((f) => b.tones[f].level - a.tones[f].level)) : null;
  const tones = BASS.filter((f) => Math.max(a.tones[f].above, b.tones[f].above) > 10).map((f) => ({ f, d: b.tones[f].level - a.tones[f].level - (shift ?? 0) }));
  const mean = tones.length ? tones.reduce((s, t) => s + Math.max(-12, Math.min(12, t.d)), 0) / tones.length : null, most = tones.length ? Math.max(...tones.map((t) => Math.abs(t.d))) : null;
  let verdict;
  if (shift === null || tones.length < 4) verdict = "unheard";
  else if (Math.abs(shift) > 4) verdict = "moved";
  else if (Math.abs(mean) >= 1.5 && most >= 3) verdict = mean > 0 ? "B" : "A";
  else verdict = most < 2 ? "same" : "mixed";
  return { verdict, mean, most, shift, tones };
}
