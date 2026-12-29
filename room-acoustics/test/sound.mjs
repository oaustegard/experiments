// The test sound through measured rooms: recordings are made from the ISOBEL impulse responses, with a small speaker's roll-off and
// distortion, a microphone's roll-off, room noise and a loop that starts at a random moment, then analysed as the page does.
//   python3 study/export.py DIR && node --experimental-default-type=module test/sound.mjs DIR [out.json]
import fs from "node:fs";
import { BANDS, FREQS, common, levels } from "../web/js/acoustics.js";
import { analyse, fft, tone, SWEEP } from "../web/js/sound.js";
const dir = process.argv[2], J = JSON.parse(fs.readFileSync(`${dir}/irs.json`)), raw = fs.readFileSync(`${dir}/irs.f32`), irs = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), F = FREQS.length;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
export function highpass(x, rate, f, order = 2) { const y = Float64Array.from(x), a = 1 / (1 + 2 * Math.PI * f / rate); for (let o = 0; o < order; o++) { let p = 0, q = 0; for (let i = 0; i < y.length; i++) { const v = y[i]; q = a * (q + v - p); p = v; y[i] = q; } } return y; }
/** a recording of `seconds` at `rate`, of the loop heard through impulse response `ir` (at irRate) */
export function record({ ir, irRate, rate = 48000, seconds = 11.6, start = rnd() * 6, gap = 0, speaker = 45, dirt = 0.06, mic = 25, noiseDb = -30, gain = 0.3 }) {
  const N = 2 ** Math.ceil(Math.log2((seconds + 3) * rate)), re = new Float64Array(N), im = new Float64Array(N), every = SWEEP.every + gap;
  let dry = Float64Array.from({ length: Math.round((seconds + 2) * rate) }, (_, i) => tone((i / rate + start + every * 10 - 2) % every)); dry = highpass(dry, rate, speaker).map((v) => v + dirt * (v * v + v * v * v));   // 2 s of lead-in
  re.set(dry); fft(re, im); const M = 2 ** 14, hr = new Float64Array(M), hi = new Float64Array(M); hr.set(ir); fft(hr, hi);    // the response's spectrum, read at the recording's frequencies
  for (let k = 0; k < N; k++) { const f = Math.min(k, N - k) * rate / N, u = f / irRate * M, i = Math.floor(u), b = u - i, s = k > N / 2 ? -1 : 1; let x = 0, y = 0; if (f < 0.47 * irRate) { x = hr[i] * (1 - b) + hr[i + 1] * b; y = s * (hi[i] * (1 - b) + hi[i + 1] * b); } const p = re[k] * x - im[k] * y; im[k] = re[k] * y + im[k] * x; re[k] = p; }
  fft(re, im, true); const wet = highpass(re.subarray(2 * rate, Math.round((2 + seconds) * rate)), rate, mic, 1); let rms = 0; for (const v of wet) rms += v * v; rms = Math.sqrt(rms / wet.length);
  let brown = 0; const amp = 10 ** (noiseDb / 20), nz = Float64Array.from(wet, () => (brown = 0.995 * brown + gauss())); let nr = 0; for (const v of nz) nr += v * v; nr = Math.sqrt(nr / nz.length);
  return Float32Array.from(wet, (v, i) => gain * (v / rms * 0.25 + 0.25 * amp * nz[i] / nr));
}
const truth = (ir, rate) => Float32Array.from(FREQS, (f) => { let c = 0, s = 0; for (let i = 0; i < ir.length; i++) { const a = 2 * Math.PI * f * i / rate; c += ir[i] * Math.cos(a); s -= ir[i] * Math.sin(a); } return c * c + s * s; });
export function compare(r, ir, rate) {          // rms difference in dB over the bands the page would use, both without their smooth part
  const w = Float64Array.from(r.weight), A = levels(r.power, 1, 6), B = levels(truth(ir, rate), 1, 6), d = A.map((v, i) => v - B[i]), c = common(d, [0], w); let s = 0, n = 0; d.forEach((v, i) => { s += w[i] * (v - c[i]) ** 2; n += w[i]; }); return Math.sqrt(s / n);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const say = [], ok = [], rec = {}; const cases = [["quiet room", {}], ["44.1 kHz", { rate: 44100 }], ["noise 15 dB down", { noiseDb: -15 }], ["pause between loops", { gap: 0.9, seconds: 12.5 }], ["two loops", { seconds: 16 }], ["phone with a 100 Hz roll-off", { mic: 100 }], ["much distortion", { dirt: 0.3 }], ["stopped too soon", { seconds: 6, cut: true }], ["no sound", { gain: 0, none: true }], ["noise only", { noiseDb: 60, none: true }]];
  for (const [name, o] of cases) { const e = [], b = []; let ms = 0, worst = 0;
    J.list.forEach((_, i) => { if (i % 3 && name !== "quiet room" && !o.cut) return; const ir = irs.subarray(i * J.n, (i + 1) * J.n), x = record({ ir, irRate: J.rate, ...o }), t = performance.now(), r = analyse(x, o.rate ?? 48000); ms += performance.now() - t; if (!r.ok) { e.push(r.reason); return; } const d = compare(r, ir, J.rate); e.push(d); worst = Math.max(worst, d); b.push(r.weight.reduce((s, v) => s + v, 0) / BANDS.length); });
    const nums = e.filter((v) => typeof v === "number"), pass = o.cut ? nums.every((v) => v < 1) : o.none ? nums.length === 0 : nums.length === e.length && worst < 1; ok.push(pass); rec[name] = nums.length ? { rms_db: +(nums.reduce((s, v) => s + v, 0) / nums.length).toFixed(2), worst_db: +worst.toFixed(2) } : { refused: [...new Set(e)] }; say.push(`${pass ? "ok  " : "FAIL"} ${name}: rms error ${(nums.reduce((s, v) => s + v, 0) / nums.length).toFixed(2)} dB, worst ${worst.toFixed(2)}; bands used ${(100 * b.reduce((s, v) => s + v, 0) / b.length).toFixed(0)}%; ${(ms / e.length).toFixed(0)} ms${nums.length < e.length ? "; " + [...new Set(e.filter((v) => typeof v === "string"))] : ""}`); }
  console.log(say.join("\n")); if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rec, null, 1) + "\n"); process.exit(ok.every(Boolean) ? 0 : 1);
}
