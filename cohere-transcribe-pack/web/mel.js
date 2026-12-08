// Log-mel features for Cohere Transcribe 2 (NeMo style), matching transformers'
// CohereAsrFeatureExtractor with dither 0. Dependency-free ES module: browsers, workers and Node.
//
//   const { data, frames } = logMel(pcm16k);   // Float32Array [frames * 128], frame-major
//
// Pre-emphasis 0.97 in float32 (as torch does it), a 512-point STFT every 160 samples with a
// symmetric 400-sample Hann window centred in the frame and zero padding at both ends, 128 Slaney
// mel filters on the power spectrum, log(x + 2^-24), then each mel bin normalized to zero mean and
// unit variance (N - 1) over the clip. Only the frames the extractor's attention mask keeps are
// returned: frames = floor(samples / 160). transformers returns one more, zeroed.
//
// Two real frames go through one complex FFT (x + iy, split by conjugate symmetry), and each mel
// filter is summed over its non-zero bins only.

export const SR = 16000, N_FFT = 512, WIN = 400, HOP = 160, N_MELS = 128;
const N_FREQ = N_FFT / 2 + 1, PREEMPH = Math.fround(0.97), LOG_GUARD = 2 ** -24, NORM_EPS = 1e-5;

// ---------- mel filterbank: transformers.audio_utils.mel_filter_bank(257, 128, 0, 8000, 16000, slaney, slaney, float32)
const hz2mel = (f) => (f >= 1000 ? 15 + Math.log(f / 1000) * (27 / Math.log(6.4)) : (3 * f) / 200);
const mel2hz = (m) => (m >= 15 ? 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)) : (200 * m) / 3);

let FB = null, SPAN = null;
/** Float64Array [128 * 257], row-major [mel, freq], values as the float32 filters transformers builds. */
export function melFilters() {
  if (FB) return FB;
  const fb = new Float64Array(N_MELS * N_FREQ), span = new Int32Array(2 * N_MELS);
  const lo = hz2mel(0), hi = hz2mel(SR / 2);
  const pts = new Float64Array(N_MELS + 2);
  for (let i = 0; i < pts.length; i++) pts[i] = mel2hz(lo + ((hi - lo) * i) / (N_MELS + 1));
  for (let m = 0; m < N_MELS; m++) {
    const f0 = pts[m], f1 = pts[m + 1], f2 = pts[m + 2], enorm = 2 / (f2 - f0);
    let a = N_FREQ, b = 0;
    for (let k = 0; k < N_FREQ; k++) {
      const f = (k * (SR / 2)) / (N_FREQ - 1);
      const tri = Math.fround(Math.max(0, Math.min((f - f0) / (f1 - f0), (f2 - f) / (f2 - f1))));
      const v = Math.fround(tri * enorm);
      fb[m * N_FREQ + k] = v;
      if (v !== 0) { a = Math.min(a, k); b = k + 1; }
    }
    span[2 * m] = Math.min(a, b); span[2 * m + 1] = b;
  }
  FB = fb; SPAN = span;
  return fb;
}

// ---------- radix-2 complex FFT, N = 512, in place
const BITS = 9, REV = new Uint16Array(N_FFT), COS = new Float64Array(N_FFT / 2), SIN = new Float64Array(N_FFT / 2);
for (let i = 0; i < N_FFT; i++) {
  let r = 0;
  for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b);
  REV[i] = r;
}
for (let i = 0; i < N_FFT / 2; i++) { COS[i] = Math.cos((2 * Math.PI * i) / N_FFT); SIN[i] = -Math.sin((2 * Math.PI * i) / N_FFT); }

function fft(re, im) {
  for (let i = 0; i < N_FFT; i++) {
    const j = REV[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= N_FFT; size <<= 1) {
    const half = size >> 1, step = N_FFT / size;
    for (let s = 0; s < N_FFT; s += size) {
      for (let k = 0, tw = 0; k < half; k++, tw += step) {
        const c = COS[tw], sn = SIN[tw], a = s + k, b = a + half;
        const xr = re[b] * c - im[b] * sn, xi = re[b] * sn + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

// torch.hann_window(400, periodic=False), centred in the 512-sample frame
const OFF = (N_FFT - WIN) / 2, HANN = new Float64Array(WIN);
for (let i = 0; i < WIN; i++) HANN[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1));

/** pcm: Float32Array, 16 kHz mono. Returns { data: Float32Array [frames * 128] (frame-major), frames }. */
export function logMel(pcm) {
  const n = pcm.length, L = Math.floor(n / HOP);
  if (L < 2) return { data: new Float32Array(L * N_MELS), frames: L };
  const fb = melFilters(), span = SPAN;
  // pre-emphasis in float32, into a buffer with the STFT's centre padding (256 zeros before, enough after)
  const pad = N_FFT / 2, x = new Float32Array(n + N_FFT + HOP);
  x[pad] = pcm[0];
  for (let i = 1; i < n; i++) x[pad + i] = pcm[i] - Math.fround(PREEMPH * pcm[i - 1]);
  const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT);
  const pa = new Float64Array(N_FREQ), pb = new Float64Array(N_FREQ);
  const mel = new Float64Array(L * N_MELS), sum = new Float64Array(N_MELS);
  const project = (p, t) => {
    const o = t * N_MELS;
    for (let m = 0; m < N_MELS; m++) {
      let s = 0;
      const row = m * N_FREQ;
      for (let k = span[2 * m], e = span[2 * m + 1]; k < e; k++) s += fb[row + k] * p[k];
      const v = Math.log(s + LOG_GUARD);
      mel[o + m] = v;
      sum[m] += v;
    }
  };
  for (let t = 0; t < L; t += 2) {
    const two = t + 1 < L, a = t * HOP + OFF, b = a + HOP;
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) { re[OFF + i] = x[a + i] * HANN[i]; if (two) im[OFF + i] = x[b + i] * HANN[i]; }
    fft(re, im);
    for (let k = 0; k < N_FREQ; k++) {
      const k2 = (N_FFT - k) & (N_FFT - 1);
      const zr = re[k], zi = im[k], cr = re[k2], ci = -im[k2];   // X = (Z + conj(Z[-k])) / 2, Y = (Z - conj(Z[-k])) / 2i
      const xr = (zr + cr) / 2, xi = (zi + ci) / 2;
      pa[k] = xr * xr + xi * xi;
      if (two) { const yr = (zi - ci) / 2, yi = (cr - zr) / 2; pb[k] = yr * yr + yi * yi; }
    }
    project(pa, t);
    if (two) project(pb, t + 1);
  }
  // per-bin mean and standard deviation (N - 1) over the clip
  const out = new Float32Array(L * N_MELS);
  for (let m = 0; m < N_MELS; m++) {
    const mean = sum[m] / L;
    let v = 0;
    for (let t = 0; t < L; t++) { const d = mel[t * N_MELS + m] - mean; v += d * d; }
    const inv = 1 / (Math.sqrt(v / (L - 1)) + NORM_EPS);
    for (let t = 0; t < L; t++) out[t * N_MELS + m] = (mel[t * N_MELS + m] - mean) * inv;
  }
  return { data: out, frames: L };
}
