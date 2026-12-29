// The test sound, and what a recording of it says about the room. The sound is a rising tone that spends the same time in
// every octave, looped with a pause. Undoing it from a recording leaves the room's impulse response once per loop, wherever in the
// recording the loop started, so player and phone need no common clock. Distortion from the speaker lands before the response and is cut off.
import { BANDS, FREQS, common, levels, unevenness } from "./acoustics.js";

export const SWEEP = { from: 24, to: 400, seconds: 4.5, every: 6 }, NEEDED = SWEEP.seconds + 1;
const RATE = Math.log(SWEEP.to / SWEEP.from) / SWEEP.seconds;
export const WIDE = Array.from({ length: 86 }, (_, i) => 26 * 2 ** (i / 24));         // 26 to 302 Hz, for tuning

/** the test tone at time t (s) of its loop, -1 to 1 */
export function tone(t) {
  if (t < 0 || t >= SWEEP.seconds) return 0;
  const up = Math.min(1, t / 0.25), down = Math.min(1, (SWEEP.seconds - t) / 0.08), fade = (v) => 0.5 - 0.5 * Math.cos(Math.PI * v);
  return fade(up) * fade(down) * Math.sin((2 * Math.PI * SWEEP.from / RATE) * (Math.exp(RATE * t) - 1));
}
/** a mono 16-bit WAV file with `loops` repeats */
export function wav(loops = 1, rate = 44100, level = 0.6) {
  const one = Math.round(SWEEP.every * rate), n = one * loops, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + 2 * n, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, 2 * rate, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, 2 * n, true);
  const x = new Int16Array(b, 44, n); for (let i = 0; i < one; i++) x[i] = Math.round(32767 * level * tone(i / rate)); for (let k = 1; k < loops; k++) x.copyWithin(k * one, 0, one);
  return b;
}

export function fft(re, im, inverse = false) {      // in place, length a power of two
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, a = ((inverse ? 2 : -2) * Math.PI) / len, c = new Float64Array(h), s = new Float64Array(h); for (let k = 0; k < h; k++) { c[k] = Math.cos(a * k); s[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, x = re[q] * c[k] - im[q] * s[k], y = re[q] * s[k] + im[q] * c[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** low-pass at 480 Hz and keep one sample in d, for a rate between 1,300 and 1,500 Hz */
export function slow(x, rate) {
  const d = Math.max(1, Math.round(rate / 1400)), out = rate / d, half = 14 * d, w = new Float64Array(2 * half + 1); let s = 0;
  for (let i = -half; i <= half; i++) { const a = 2 * 540 / rate, v = i ? Math.sin(Math.PI * a * i) / (Math.PI * i) : a; w[i + half] = v * (0.5 + 0.5 * Math.cos(Math.PI * i / (half + 1))); s += w[i + half]; }
  const y = new Float64Array(Math.floor(x.length / d)); for (let k = 0; k < y.length; k++) { const c = k * d; let v = 0; for (let i = Math.max(-half, -c); i <= half && c + i < x.length; i++) v += w[i + half] * x[c + i]; y[k] = v / s; } return { y, rate: out };
}

/**
 * Find the test tones in a recording. Returns { ok, reason, heard, loops, power, noise, wide, wideNoise, weight, snr, clipped } with power at
 * FREQS and wide at WIDE, and weight (0 to 1 per band) falling to 0 where the room is louder than the speaker.
 */
export function analyse(samples, sampleRate) {
  let top = 0, hot = 0; for (const v of samples) { const a = Math.abs(v); if (a > top) top = a; if (a > 0.985) hot++; }
  const seconds = samples.length / sampleRate, info = { seconds, peak: top, clipped: hot > 20 };
  if (top < 1e-6) return { ok: false, reason: "silent", ...info };
  if (seconds < NEEDED) return { ok: false, reason: "short", ...info };
  const { y, rate } = slow(samples, sampleRate), m = Math.ceil(SWEEP.seconds * rate); let n = 1; while (n < y.length + m) n *= 2;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n); ar.set(y); for (let i = 0; i < m; i++) br[i] = tone(i / rate); fft(ar, ai); fft(br, bi);
  let most = 0; const e = new Float64Array(n); for (let i = 0; i < n; i++) { e[i] = br[i] ** 2 + bi[i] ** 2; most = Math.max(most, e[i]); }
  for (let i = 0; i < n; i++) {
    const f = Math.min(i, n - i) * rate / n, edge = Math.min(1, Math.max(0, (f - 20) / 5)) * Math.min(1, Math.max(0, (430 - f) / 40)), q = edge / (e[i] + 1e-4 * most), r = (ar[i] * br[i] + ai[i] * bi[i]) * q, s = (ai[i] * br[i] - ar[i] * bi[i]) * q; ar[i] = r; ai[i] = s;
  }
  fft(ar, ai, true); const h = ar, last = Math.floor(y.length - NEEDED * rate) + 1, far = Math.floor((SWEEP.every - 1) * rate);   // starts whose whole tone was recorded
  const mags = Float64Array.from({ length: Math.max(1, last) }, (_, i) => Math.abs(h[i])), sorted = Float64Array.from(mags).sort(), typical = sorted[Math.floor(sorted.length / 2)], at = [];
  for (let k = 0; k < 6; k++) { let b = -1; for (let i = 0; i < mags.length; i++) if ((b < 0 || mags[i] > mags[b]) && at.every((p) => Math.abs(p - i) > far)) b = i; if (b < 0 || (at.length && mags[b] < 0.4 * mags[at[0]])) break; at.push(b); }
  const clear = mags[at[0]] / (typical + 1e-30); let cut = 0;       // a tone whose start or end was missed peaks outside the starts allowed
  for (let i = 0; i < n; i++) { const t = i < y.length ? i : i - n; if (t < -20 || (t >= last + 20 && t < y.length)) cut = Math.max(cut, Math.abs(h[i])); }
  if (!(clear > 12)) return { ok: false, reason: cut > 12 * typical ? "partial" : "no tone", clear, ...info };
  if (cut > 1.5 * mags[at[0]]) return { ok: false, reason: "partial", clear, ...info };
  // the response from 0.12 s before its largest sample to 1 s after, and an equally long stretch of what is left later on
  const grab = (p, freqs) => { const a = Math.floor(0.12 * rate), b = Math.floor(rate), fade = Math.floor(0.1 * rate); return freqs.map((f) => { let c = 0, s = 0; for (let i = -a; i < b; i++) { const v = h[(p + i + n) % n] * Math.min(1, (i + a) / fade, (b - i) / fade), w = 2 * Math.PI * f * i / rate; c += v * Math.cos(w); s -= v * Math.sin(w); } return c * c + s * s; }); };
  const mean = (list) => list[0].map((_, i) => list.reduce((s, r) => s + r[i], 0) / list.length), later = Math.floor(1.4 * rate);
  const power = mean(at.map((p) => grab(p, FREQS))), noise = mean(at.map((p) => grab(p + later, FREQS))), wide = mean(at.map((p) => grab(p, WIDE))), wideNoise = mean(at.map((p) => grab(p + later, WIDE)));
  const S = levels(power, 1, 6), N = levels(noise, 1, 6), snr = Array.from(S, (v, i) => v - N[i]), weight = snr.map((v) => Math.min(1, Math.max(0, (v - 6) / 6)));
  const heard = weight.reduce((s, v) => s + v, 0) / weight.length; if (heard < 0.35) return { ok: false, reason: "weak", clear, heard, snr, ...info };
  return { ok: true, heard, loops: at.length, starts: at.map((p) => p / rate), clear, power, noise, wide, wideNoise, snr, weight, ...info };
}

// ---- tuning --------------------------------------------------------------------------------------------------------
/** the response in dB of one bell filter (Audio EQ Cookbook) at frequency f */
export function bell({ f: f0, gain, q }, f, rate = 48000) {
  const A = 10 ** (gain / 40), w0 = 2 * Math.PI * f0 / rate, al = Math.sin(w0) / (2 * q), w = 2 * Math.PI * f / rate, c = Math.cos(w0), mag = (b0, b1, b2) => (b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w)) ** 2 + (b1 * Math.sin(w) + b2 * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(mag(1 + al * A, -2 * c, 1 - al * A) / mag(1 + al / A, -2 * c, 1 - al / A));
}
const near = (f, g, wide) => Math.exp(-0.5 * (Math.log2(f / g) / wide) ** 2);
/** dB at WIDE after averaging power over 1/12 octave, and the broad trend it is measured against */
export function curveOf(powers) {
  const mean = WIDE.map((_, i) => powers.reduce((s, p) => s + p[i], 0) / powers.length), db = WIDE.map((f) => { let s = 0, n = 0; WIDE.forEach((g, j) => { const w = Math.max(0, 1 - Math.abs(Math.log2(f / g)) * 12); s += w * mean[j]; n += w; }); return 10 * Math.log10(s / n + 1e-30); });
  const trend = WIDE.map((f) => { let s = 0, n = 0; WIDE.forEach((g, j) => { const w = near(f, g, 0.6); s += w * db[j]; n += w; }); return s / n; }); return { db, trend };
}
/**
 * Up to `most` filters that lower the peaks. Dips are left alone: at a dip the direct and the reflected sound cancel, so extra
 * power goes into the walls and the speaker's limits.
 */
export function cuts(db, trend, { most = 4, weight, deepest = -12 } = {}) {
  const w = weight ?? WIDE.map(() => 1), use = WIDE.map((f, i) => (f >= 30 && f <= 260 ? w[i] : 0)), set = [];
  const cost = (list) => { let s = 0, n = 0; WIDE.forEach((f, i) => { if (!use[i]) return; let v = db[i] - trend[i]; for (const b of list) v += bell(b, f); s += use[i] * (v > 0 ? v * v : 0.35 * v * v); n += use[i]; }); return s / n; };
  let now = cost(set);
  while (set.length < most) {
    let best = null;
    for (const f of WIDE.filter((g, i) => use[i] && i % 2 === 0)) for (const q of [2, 4, 7]) for (const gain of [-3, -6, -9]) { const c = cost([...set, { f, gain, q }]); if (!best || c < best.c) best = { c, b: { f, gain, q } }; }
    if (!best) break; const list = [...set, best.b]; let c = best.c;
    for (let step = 1; step > 0.1; step *= 0.6) for (const b of list) for (const [key, move, lo, hi] of [["f", 2 ** (step / 12), 30, 260], ["q", 1.35 ** step, 1, 8], ["gain", null, deepest, -1]]) for (const sign of [1, -1]) {
      const old = b[key]; b[key] = Math.min(hi, Math.max(lo, move ? old * move ** sign : old + sign * 1.5 * step)); const d = cost(list); if (d < c) c = d; else b[key] = old;
    }
    if (c > now * 0.93 || now - c < 0.25) break; set.splice(0, set.length, ...list); now = c;
  }
  return set.filter((b) => b.gain < -1.2).sort((a, b) => a.f - b.f).map((b) => ({ f: b.f, gain: b.gain, q: b.q }));
}
/** unevenness (30 to 150 Hz, dB) of recorded power at FREQS with a set of filters applied */
export function unevenWith(power, list, weight) {
  const P = Float32Array.from(power, (p, i) => p * 10 ** (list.reduce((s, b) => s + bell(b, FREQS[i]), 0) / 10)), D = levels(P, 1, 6), w = weight && Float64Array.from(weight); return unevenness(D, 0, common(D, [0], w), w);
}
export { BANDS };
