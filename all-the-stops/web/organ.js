// The organ as an instrument: voices 1368 pipes one by one, builds the church's impulse responses from ray-traced
// energy (acoustics.json, made by run/trace_ir.py) and passes keys and stops to the worklet that blows the pipes.
import { STOPS, STOP, PIPES, DIV } from "./stops.js";

const B = 32;                                                                   // the worklet's block, in samples
const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = (r) => Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())));
const db = (x) => 10 ** (x / 20);
const curve = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return p + (q - p) * (x - a) / (b - a); } return pts.at(-1)[1]; };
const oct = (f) => Math.log2(f / 32.7);                                         // octaves above 16-foot C
const pause = () => new Promise((r) => setTimeout(r, 0));

// ---- voicing ---------------------------------------------------------------------------------------------------

// Loudness over the compass (dB, by octaves above 32.7 Hz)
const LOUD = [[0, 7], [1, 5], [2, 3], [3, 1.5], [4, 0], [5, -2.2], [6, -6.5], [7, -13], [8, -22], [8.6, -30]];
// Open principals: level of harmonic n is -a log2(n) - b (n-1), bass rich and keen, treble nearly pure
const PRINC_A = [[0, 0.5], [1, 1.4], [2, 2.8], [3, 4.4], [4, 5.6], [5, 7.5], [7, 11]];
const PRINC_B = [[0, 0.95], [1, 1.25], [2, 1.6], [3, 2.1], [4, 2.7], [5, 3.8], [6, 5], [7, 7]];
// The closed and conical families, as levels of harmonics 1, 2, 3 ... at c' and how many dB per harmonic number they lose or gain per octave
const SHAPE = {
  stopped:    { h: [0, -30, -13, -40, -25, -47, -34, -52, -41, -58, -48], t: 1.3, T: 1.3 },
  chimney:    { h: [0, -21, -15, -33, -18, -25, -31, -42, -38, -48, -45, -54], t: 1.2, T: 1.15 },
  quintadena: { h: [0, -24, 3, -27, -8, -32, -17, -38, -25, -44, -32, -50, -40], t: 0.9, T: 1.2 },
  taper:      { h: [0, -8, -15, -21, -28, -33, -39, -44, -50, -56], t: 1.3, T: 1.0 },
};
const bump = (f, c, w, g) => g * Math.exp(-((Math.log2(f / c) / w) ** 2));       // a formant, width in octaves

function spectrum(family, f, n) {                                                // dB of harmonic n of a pipe of pitch f
  const o = oct(f), F = n * f;
  if (family === "principal") return -curve(PRINC_A, o) * Math.log2(n) - curve(PRINC_B, o) * (n - 1) - (n === 1 ? curve([[0, 4], [1, 2.5], [2, 1], [3, 0]], o) : 0);
  if (family === "trumpet") return -2.2 * Math.log2(n) - 0.16 * n * f / 262 * 2 + bump(F, 950, 1.1, 9) + bump(F, 2700, 0.7, 4) - Math.max(0, F - 3600) / 420 - (n === 1 ? 3 : 0);
  if (family === "posaune") return -3.0 * Math.log2(n) + bump(F, 420, 1.2, 8) + bump(F, 1250, 0.8, 8) - Math.max(0, F - 1900) / 190 - (n === 1 ? 2 : 0);
  if (family === "krummhorn") return -2.0 * Math.log2(n) - (n % 2 ? 0 : Math.max(5, 15 - n * 0.7)) + bump(F, 1150, 0.75, 6.5) + bump(F, 2900, 0.5, 5) - Math.max(0, F - 3800) / 330;
  const s = SHAPE[family]; if (n > s.h.length) return -99;
  return s.h[n - 1] - (o - 3) * s.t * (n - 1) * (o > 3 ? 1.4 : n % 2 ? 1 : 0.6);
}
const TRIM = { principal: 0.5, stopped: -3, chimney: -3, quintadena: -3.5, taper: -2, trumpet: 2, posaune: 2.5, krummhorn: -2 };

// How a pipe comes to speak. Group 1 is the fundamental, group 2 the next harmonics, group 3 the rest:
// each group's rise time relative to the pipe's, its overshoot, and the cough (two partials of the pipe's own resonances)
const SPEECH = {
  principal:  { T: 1.0,  k: [1.15, 0.55, 0.8], ov: [-0.3, 0.7, 0.1], f: [2.04, 3.11], c: [0.34, 0.16], slide: [-12, 5] },
  stopped:    { T: 1.2,  k: [1.0, 0.45, 0.6],  ov: [-0.2, 2.2, 0.8], f: [3.06, 5.17], c: [0.75, 0.40], slide: [-10, 8] },
  chimney:    { T: 1.1,  k: [1.0, 0.45, 0.6],  ov: [-0.2, 1.6, 0.6], f: [3.07, 5.12], c: [0.75, 0.42], slide: [-10, 8] },
  quintadena: { T: 1.2,  k: [1.3, 0.5, 0.6],   ov: [-0.4, 0.5, 0.5], f: [3.04, 5.10], c: [0.60, 0.35], slide: [-8, 8] },
  taper:      { T: 1.0,  k: [1.0, 0.6, 0.8],   ov: [-0.2, 0.6, 0.2], f: [2.05, 3.12], c: [0.30, 0.14], slide: [-10, 5] },
  trumpet:    { T: 0.75, k: [1.0, 0.85, 0.7],  ov: [0.0, 0.1, 0.22], f: [1.5, 2.61],  c: [0.05, 0.05], slide: [-4, 12] },
  posaune:    { T: 0.65, k: [1.0, 0.85, 0.7],  ov: [0.0, 0.1, 0.22], f: [1.5, 2.61],  c: [0.05, 0.05], slide: [-4, 12] },
  krummhorn:  { T: 0.6,  k: [1.0, 0.85, 0.75], ov: [0.0, 0.1, 0.25], f: [1.5, 2.61],  c: [0.06, 0.06], slide: [-3, 8] },
};

const NP = 22;
export async function voicePipes(sr, progress = () => {}) {
  const n = PIPES.length, par = new Float32Array(n * NP), off = new Int32Array(n), len = new Int32Array(n);
  const plan = []; let size = 0;
  const stopTone = {};                                                          // a rank is voiced as a whole, then pipe by pipe
  for (const p of PIPES) {
    const r = rng(7919 * (p.i + 1)), f = p.freq, H = [], reed = p.family === "trumpet" || p.family === "posaune" || p.family === "krummhorn";
    const tone = stopTone[p.stop] ??= (() => { const q = rng(101 * STOP[p.stop].index + 5); return Array.from({ length: 64 }, (_, k) => (q() - 0.5) * (k < 4 ? 1.5 : 3)); })();
    let top = -99;
    const max = Math.min(reed ? 120 : 64, Math.floor(Math.min(0.45 * sr, 15000) / f));
    for (let h = 1; h <= Math.max(1, max); h++) {
      const a = spectrum(p.family, f, h) + (h > 1 ? gauss(r) * (h < 4 ? 0.9 : reed ? 1.1 : 1.7) + (tone[h - 1] || 0) * (reed ? 0.6 : 1) : 0);
      H.push(a); top = Math.max(top, a);
    }
    while (H.length > 1 && H.at(-1) < top - 64) H.pop();
    const L = Math.max(128, Math.min(2048, 2 ** Math.ceil(Math.log2(H.length * 14))));
    off[p.i] = size; len[p.i] = L; size += 4 * (L + 1);
    plan.push([H, r]);
  }
  const tab = new Float32Array(size), S = new Float32Array(2048);
  for (let i = 0; i < 2048; i++) S[i] = Math.sin(2 * Math.PI * i / 2048);
  let clock = performance.now();
  for (const p of PIPES) {
    const [H, r] = plan[p.i], L = len[p.i], o = off[p.i], step = 2048 / L, f = p.freq, reed = p.family === "trumpet" || p.family === "posaune" || p.family === "krummhorn";
    let e = 0; for (const a of H) e += db(a) ** 2 / 2;
    const norm = 1 / Math.sqrt(e), split = reed ? 6 : p.family === "principal" || p.family === "taper" ? 3 : 5;
    H.forEach((a, h0) => {
      const h = h0 + 1, g = h === 1 ? 1 : h <= split ? 2 : 3, A = db(a) * norm, O = o + g * (L + 1);
      // reeds are pulses, smeared by the tube; flues have no special phase
      let ph = h === 1 ? 0 : reed ? Math.round(2048 * (0.25 + Math.min(0.012, f / 20000) * h * h + 0.08 * r())) : (r() * 2048) | 0; const d = h * step;
      for (let i = 0; i < L; i++) { tab[O + i] += A * S[ph & 2047]; ph += d; }
    });
    for (let g = 1; g < 4; g++) { const O = o + g * (L + 1); for (let i = 0; i < L; i++) tab[o + i] += tab[O + i]; tab[O + L] = tab[O]; }
    tab[o + L] = tab[o];

    const sp = SPEECH[p.family], q = p.i * NP, big = Math.min(1, 120 / f);
    const T = (0.014 + 3.5 / f) * sp.T * (0.85 + 0.3 * r()), rel = 0.008 + 1.5 / f, k = (tau) => 1 - Math.exp(-B / (tau * sr));
    const level = curve(LOUD, oct(f)) + p.level + TRIM[p.family] + gauss(r) * 0.45;
    const side = p.key % 2 ? 1 : -1, up = (p.key - 36) / 53;                     // C side left, C sharp side right, basses outside
    const x = p.div === DIV.PED ? side * (0.66 + 0.16 * up) : side * (0.5 - 0.42 * up) * (p.div === DIV.OW ? 0.8 : 1) + (r() - 0.5) * 0.06;
    const a = (x + 1) * Math.PI / 4, g = db(level) * 0.02;
    par.set([f * 2 ** (gauss(r) * 0.75 / 1200) / sr, g * Math.cos(a), g * Math.sin(a),
      k(T * sp.k[0] / 3.9), k(T * sp.k[1] / 3.9), k(T * sp.k[2] / 3.9), k(rel), k(rel * 0.7), k(rel * 0.5),
      sp.ov[0], sp.ov[1] * (0.6 + 0.8 * r()), sp.ov[2], Math.exp(-B / (T * (reed ? 0.55 : 0.75) * sr)),
      (sp.slide[0] + (sp.slide[1] - sp.slide[0]) * r()) * 5.78e-4 * (0.6 + big)], q);
    const c = (m, z) => m * f < 0.42 * sr && m * f < 9000 ? z * (0.6 + 0.8 * r()) : 0;
    par.set([Math.min(0.5, sp.f[0] * f * (1 + 0.01 * gauss(r)) / sr), Math.min(0.5, sp.f[1] * f * (1 + 0.01 * gauss(r)) / sr), c(sp.f[0], sp.c[0]), c(sp.f[1], sp.c[1]), 0,
      0.001 + 0.006 * r() + (p.div === DIV.PED ? 0.004 : 0), Math.min(3, 60 / f) * (reed ? 1.3 : 1), reed ? 1.5 : 1], q + 14);
    if (performance.now() - clock > 24) { progress(p.i / n); await pause(); clock = performance.now(); }
  }
  return { par, tab, off, len };
}

// Little bells of the Zimbelstern, and the great bell in the tower (strike note e, hum an octave below, minor third)
const STAR = [[2637, 0.25], [2960, 0.4], [3136, 0.7], [3520, 0.35], [3951, 0.6], [4699, 0.75]].map(([f, pan], i) => ({ pan, modes: [[f, 1, 1.5], [f * 1.0017, 0.5, 1.3], [f * (2.38 + 0.03 * i), 0.5, 0.6], [f * 4.07, 0.2, 0.25]].map(([a, b, c]) => [a, b * 0.028, c]) }));
const TOWER = [[0.5, 0.75, 26], [1, 0.55, 13], [1.19, 1, 11], [1.5, 0.22, 7], [2, 1.3, 6.5], [2.52, 0.24, 3.6], [2.67, 0.2, 3.2], [3.01, 0.75, 3], [4.16, 0.42, 1.9], [5.43, 0.2, 1.2], [6.79, 0.07, 0.8], [0.37, 0.5, 0.35], [0.71, 0.4, 0.25]]
  .flatMap(([r, a, t], i) => [[164.8 * r, a * 0.62, t], [164.8 * r + 0.25 + 0.13 * (i % 4), a * 0.38, t * 0.93]]).map(([f, a, t]) => [f, a * 0.085, t]);
const KNOCK = [[[168, 1, .09], [395, .8, .06], [720, .5, .045], [1180, .35, .03], [1900, .16, .02]], [[142, 1, .11], [340, .9, .07], [655, .5, .05], [1010, .3, .035], [1650, .12, .02]]].map((m) => m.map(([f, a, t]) => [f, a * 0.03, t]));

// ---- the church ------------------------------------------------------------------------------------------------

// What the microphones do with the traced room: dry = boost of the direct sound over its true share, early = boost of
// the first 80 ms, width = how wide the case looks from there, level = loudness of the seat
const SEATS = { nave: { dry: 2.3, early: 1.35, width: 0.72, level: 1, shelf: -3.5 }, bench: { dry: 1.0, early: 1, width: 1, level: 1.15, shelf: -1.5 } };
const EDGE = (b) => b * Math.SQRT2;

function butter4(x, n, type, fc, sr) { biquad(x, n, type, fc, sr, 1.84776); biquad(x, n, type, fc, sr, 0.76537); }   // 24 dB per octave, so a band's long tail stays in its band
function biquad(x, n, type, fc, sr, d) {                                         // in place; d = 1/Q
  const w = Math.tan(Math.PI * Math.min(fc, 0.47 * sr) / sr), k = 1 / (1 + d * w + w * w), a1 = 2 * (w * w - 1) * k, a2 = (1 - d * w + w * w) * k;
  const b0 = type === "low" ? w * w * k : k, b1 = type === "low" ? 2 * b0 : -2 * b0;
  let u = 0, v = 0; for (let i = 0; i < n; i++) { const s = x[i], y = b0 * s + u; u = b1 * s - a1 * y + v; v = b0 * s - a2 * y; x[i] = y; }
}

async function buildSeat(ctx, room, name, progress) {                            // 4 channels: left pipes to ears L, R; right pipes to ears L, R
  const sr = ctx.sampleRate, seat = room.seats[name], set = SEATS[name], secs = 4.6, N = Math.round(secs * sr), grid = room.grid, nb = room.bands.length;
  const ir = ctx.createBuffer(4, N, sr), band = new Float32Array(N), common = new Float32Array(N);
  const width = [0.75, 0.55, 0.2, 0, 0, 0, 0];                                   // ears agree more in the bass
  let energy = 0;
  for (let s = 0; s < 2; s++) {
    const src = seat.sources[s], td = src.direct[0];
    for (let b = 0; b < nb; b++) {
      const r0 = rng(31 * b + 977 * s + 5); const co = width[b];
      let n0 = N;
      if (co) for (let i = 0; i < N; i++) common[i] = r0() * 2 - 1;
      for (let ear = 0; ear < 2; ear++) {
        const late = src.late[ear][b], r = rng(1e4 * (ear + 1) + 131 * b + 7 * s), out = ir.getChannelData(2 * s + ear);
        band.fill(0);
        const cut = Math.max(...late) - 84; n0 = N;
        // diffuse sound: noise under the traced decay (uniform noise, variance 1/3)
        for (let g = 0; g < grid.length; g++) {
          const t0 = g ? grid[g - 1] : 0, t1 = grid[g], d0 = late[Math.max(0, g - 1)], d1 = late[g];
          if (d1 < -100 && d0 < -100) continue;
          if (d0 < cut && t0 > 0.5) { n0 = Math.min(N, Math.round((t0 - td) * sr)); break; }
          const i0 = Math.max(0, Math.round((t0 - td) * sr)), i1 = Math.min(N, Math.round((t1 - td) * sr)); if (i1 <= i0) continue;
          const lo = Math.max(d0, -100), hi = Math.max(d1, -100), q = db((hi - lo) / (i1 - i0)); let a = db(lo) * Math.sqrt(3 / sr) * (t1 < 0.08 + td ? set.early : 1);
          const w1 = Math.sqrt(co), w2 = Math.sqrt(1 - co);
          for (let i = i0; i < i1; i++) { band[i] = a * (co ? w1 * common[i] + w2 * (r() * 2 - 1) : r() * 2 - 1); a *= q; }
        }
        // mirrored sound: single reflections, each roughened by the stone into a main arrival and a few after it
        const jr = rng(77 + s);
        for (const e of src.early) {
          const share = Math.sqrt(0.5 + (ear ? 0.32 : -0.32) * e[1]), A = db(e[2 + b]) * share * (e[0] < 0.08 ? set.early : 1), t = e[0] + (ear ? -1 : 1) * 0.00028 * e[1];
          const sg = jr() < 0.5 ? -1 : 1, rough = Math.min(0.8, 0.3 + b * 0.06 + e[0] * 4);
          const at = (x, v) => { const k = Math.max(0, Math.round(x * sr)); if (k < N) band[k] += v; };
          at(t, sg * A * Math.sqrt(1 - rough));
          for (let j = 0; j < 6; j++) at(t + 0.0003 + 0.0045 * jr() * jr(), (jr() < 0.5 ? -1 : 1) * A * Math.sqrt(rough / 6));
        }
        const n1 = Math.min(N, n0 + 2000);
        if (b > 0) butter4(band, n1, "high", EDGE(room.bands[b - 1]), sr);
        if (b < nb - 1) butter4(band, n1, "low", EDGE(room.bands[b]), sr);
        for (let i = 0; i < n1; i++) out[i] += band[i];
        if (b === 2 || b === 3) for (let i = 0; i < n1; i++) energy += band[i] * band[i] * sr / (2 * 2 * (room.bands[b] * 0.7071));   // as if the band were the whole spectrum
      }
      progress((s * nb + b) / (2 * nb)); await pause();
    }
  }
  const fade = Math.round(0.9 * sr);
  for (let c = 0; c < 4; c++) { const x = ir.getChannelData(c); for (let i = 0; i < fade; i++) x[N - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fade); }
  const reverb = energy / 2 / 2, total = set.dry ** 2 + reverb, k = set.level / Math.sqrt(total);
  return { ir, k, dry: set.dry * k, width: set.width, drr: 10 * Math.log10(set.dry ** 2 / reverb) };
}

// ---- the instrument --------------------------------------------------------------------------------------------

const KIND = { off: 0, stop: 1, on: 2, bell: 3, clack: 4 };

export class Organ {
  constructor(ctx) { this.ctx = ctx; this.seat = "nave"; this.output = ctx.createGain(); this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048; this.output.connect(this.analyser); this._buf = new Float32Array(2048); }

  async init(progress = () => {}) {
    const ctx = this.ctx, url = (p) => new URL(p, import.meta.url), v = new URL(import.meta.url).search;
    const [room] = await Promise.all([fetch(url("acoustics.json" + v)).then((r) => r.json()), ctx.audioWorklet.addModule(url("organ-worklet.js" + v))]);
    progress(0.1);
    const voices = await voicePipes(ctx.sampleRate, (x) => progress(0.1 + 0.4 * x));
    const node = (this.node = new AudioWorkletNode(ctx, "stops-organ", { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1] }));
    const pipesAt = Array.from({ length: 3 * 128 }, () => null);
    for (const p of PIPES) (pipesAt[p.div * 128 + p.key] ??= []).push(p.i);
    const ready = new Promise((ok) => { node.port.onmessage = (e) => { if (e.data === "ready") ok(); else this.onstats?.(e.data); }; });
    node.port.postMessage({ type: "build", ...voices, stopOf: Int16Array.from(PIPES, (p) => STOP[p.stop].index), divOf: Uint8Array.from(PIPES, (p) => p.div), keyOf: Uint8Array.from(PIPES, (p) => p.key), pipesAt, nStops: STOPS.length, couple: STOP.couple.index, zimbel: STOP.zimbel.index, tower: TOWER, bells: STAR, knock: KNOCK }, [voices.par.buffer, voices.tab.buffer, voices.off.buffer, voices.len.buffer]);

    const master = (this.master = new AudioWorkletNode(ctx, "stops-master", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { pre: 1.5, ratio: 1.25, threshold: 0.06, ceiling: 0.89 } }));
    master.connect(this.output);
    this.seats = {};
    for (const [i, name] of Object.keys(SEATS).entries()) {
      const b = await buildSeat(ctx, room, name, (x) => progress(0.5 + 0.25 * (i + x)));
      const inp = ctx.createGain(), bell = ctx.createGain(), conv = ctx.createConvolver(), wet = ctx.createGain(), out = ctx.createGain();
      conv.normalize = false; conv.buffer = b.ir; wet.gain.value = b.k; out.gain.value = name === this.seat ? 1 : 0;
      inp.channelCount = 2; inp.channelCountMode = "explicit"; bell.channelCount = 2; bell.channelCountMode = "explicit";
      inp.connect(conv); bell.connect(conv); conv.connect(wet).connect(out);
      const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2), near = (1 + b.width) / 2 * b.dry, far = (1 - b.width) / 2 * b.dry;
      inp.connect(split);
      for (let c = 0; c < 2; c++) for (let e = 0; e < 2; e++) { const g = ctx.createGain(); g.gain.value = c === e ? near : far; split.connect(g, c); g.connect(merge, 0, e); }
      const shelf = ctx.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = 2400; shelf.gain.value = SEATS[name].shelf;   // the case and the pews take the edge off
      merge.connect(out); out.connect(shelf).connect(master);
      this.seats[name] = { inp, bell, out, drr: b.drr, ir: b.ir, gain: b.k, dry: b.dry };
    }
    this._plug(this.seat, true);
    await Promise.race([ready, new Promise((r) => setTimeout(r, 400))]);          // a suspended context may not answer before the first tap
    progress(1);
  }

  _plug(name, on) {
    const s = this.seats[name]; if (!!s.on === on) return; s.on = on;
    if (on) { this.node.connect(s.inp, 0); this.node.connect(s.bell, 1); } else { this.node.disconnect(s.inp, 0); this.node.disconnect(s.bell, 1); }
  }
  setSeat(name, seconds = 1) {
    if (!SEATS[name] || name === this.seat) return;
    this.seat = name; if (!this.seats) return;
    const t = this.ctx.currentTime; this._plug(name, true);
    for (const [k, s] of Object.entries(this.seats)) {
      const g = s.out.gain, v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(k === name ? 1 : 0, t + Math.max(0.02, seconds));
    }
    clearTimeout(this._unplug);
    this._unplug = setTimeout(() => { for (const k in this.seats) if (k !== this.seat) this._plug(k, false); }, seconds * 1000 + 300);
  }

  schedule(events) {
    const d = new Float64Array(events.length * 4); let n = 0;
    for (const [t, kind, a, b] of events) {
      const k = KIND[kind]; if (k === undefined) continue;
      const s = k === 1 ? STOP[a]?.index : a; if (s === undefined && k === 1) continue;
      d[n++] = t || 0; d[n++] = k; d[n++] = k === 3 ? a ?? 1 : Number(s ?? 0); d[n++] = Number(b ?? 0);
    }
    this.node.port.postMessage({ type: "events", data: d.slice(0, n) });
  }
  setStop(id, on, when = 0) { this.schedule([[when, "stop", id, on]]); }
  noteOn(div, midi, when = 0) { this.schedule([[when, "on", div, midi]]); }
  noteOff(div, midi, when = 0) { this.schedule([[when, "off", div, midi]]); }
  bell(when = 0, strength = 1) { this.schedule([[when, "bell", strength]]); }
  clack(when = 0, out = true) { this.schedule([[when, "clack", out ? 1 : 0]]); }
  silence() { this.node.port.postMessage({ type: "silence" }); }
  stats() { this.node.port.postMessage({ type: "stats" }); }                     // answered through organ.onstats
  get level() { this.analyser.getFloatTimeDomainData(this._buf); let e = 0; for (const x of this._buf) e += x * x; return Math.sqrt(e / this._buf.length); }
}
