/* Sound recipes shared by the page (browser) and the model ear (node -> raw floats -> ear.py).
   Every recipe returns {L, R, sr, ...facts}. No Web Audio nodes, so both hear identical samples. */
(function (root) {
  const SR = 44100, TAU = 2 * Math.PI;
  const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const gauss = r => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
  const buf = sec => new Float32Array(Math.round(sec * SR));
  const fade = (x, ms = 15) => { const n = Math.round(ms / 1000 * SR); for (let i = 0; i < n; i++) { const g = .5 - .5 * Math.cos(Math.PI * i / n); x[i] *= g; x[x.length - 1 - i] *= g; } return x; };
  const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
  const scale = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
  const toRms = (x, r) => scale(x, r / rms(x));

  function biquad(x, type, f, Q) {
    const w = TAU * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Q); let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
    return x;
  }
  const BW8 = [.50979558, .60134489, .89997622, 2.5629154];           // 8th-order Butterworth Qs
  const steep = (x, type, f) => { BW8.forEach(q => biquad(x, type, f, q)); return x; };

  /* Second-order all-pass as a chain of two rotations (normalised lattice). Every step is an orthogonal
     matrix, so white Gaussian noise in is white Gaussian noise out even while the coefficients move.
     bOf(t) is the width in Hz of the 360-degree phase turn at f; as it goes to 0 the filter vanishes. */
  function phaseTurn(x, f, bOf, rand) {
    const cosT = Math.cos(TAU * f / SR); let s0 = rand(), s1 = rand();   // states start at the noise's own variance
    for (let i = 0; i < x.length; i++) {
      const r = Math.exp(-Math.PI * Math.max(.02, bOf(i / SR)) / SR), k2 = r * r, c2 = Math.sqrt(1 - k2 * k2);
      const k1 = -2 * r * cosT / (1 + k2), c1 = Math.sqrt(1 - k1 * k1), v = x[i];
      const f1 = c2 * v - k2 * s1; x[i] = k2 * v + c2 * s1;
      s1 = k1 * f1 + c1 * s0; s0 = c1 * f1 - k1 * s0;
    }
    return x;
  }

  /* Notes that exist only as phase differences between two ears full of noise. raw=true skips the
     final low-pass, so the whiteness claim can be tested on the bare construction. */
  function between(notes, { sec, partials, width, tau = 0, seed = 7, lp = 0, raw = false }) {
    const g = gauss(rng(seed)), L = buf(sec); for (let i = 0; i < L.length; i++) L[i] = g();
    const R = L.slice();
    for (const n of notes) for (let k = 1; k <= partials; k++) {
      const f = n.f * k, w = width * f, t0 = n.t, t1 = n.t + n.d, dec = tau ? tau / k : 0;
      phaseTurn(R, f, t => { if (t < t0 || t > t1 + .03) return 0; const a = Math.min(1, (t - t0) / .008), z = t > t1 ? Math.max(0, 1 - (t - t1) / .03) : 1; return w * a * z * (dec ? Math.exp(-(t - t0) / dec) : 1); }, g);
    }
    if (raw) return { L, R, sr: SR, notes };
    if (lp) { steep(L, 'lp', lp); steep(R, 'lp', lp); }
    toRms(L, .09); toRms(R, .09); fade(L, 60); fade(R, 60);
    return { L, R, sr: SR, notes };
  }
  const st = (f, n) => f * Math.pow(2, n / 12);

  const recipes = {
    // 1. Huggins pitch as a five-note scale
    huggins({ dir = 1, width = .1, seed = 11, raw = false } = {}) {
      const deg = [0, 2, 4, 7, 9]; if (dir < 0) deg.reverse();
      return between(deg.map((d, i) => ({ f: st(440, d), t: .7 + i * .75, d: .65 })), { sec: 5, partials: 1, width, seed, lp: 2000, raw });
    },
    // 2. A plucked string whose harmonics are phase turns
    pluckBetween({ dir = 1, deg = null, width = .12, partials = 5, tau = .9, seed = 23, raw = false } = {}) {
      deg = deg || (dir > 0 ? [0, 3, 7, 10, 12] : [12, 10, 7, 3, 0]);
      return between(deg.map((d, i) => ({ f: st(220, d), t: .7 + i * .8, d: .78 })), { sec: 1.2 + deg.length * .8, partials, width, tau, seed, lp: 3000, raw });
    },
    // 3. Two tones; the ghost rises while the moving tone falls
    ghost({ split = false, amp = .12 } = {}) {
      const sec = 4, L = buf(sec), R = buf(sec), f1 = 1600; let p1 = 0, p2 = 0;
      for (let i = 0; i < L.length; i++) {
        const u = Math.min(1, Math.max(0, (i / SR - .5) / 3)), f2 = f1 * (1.25 - .17 * u);
        p1 += TAU * f1 / SR; p2 += TAU * f2 / SR; const a = amp * Math.sin(p1), b = amp * Math.sin(p2);
        if (split) { L[i] = a; R[i] = b; } else { L[i] = a + b; R[i] = a + b; }
      }
      fade(L, 40); fade(R, 40); return { L, R, sr: SR, f1, sweep: [.5, 3.5, 1.25, 1.08] };
    },
    // 4. A gliding tone with holes, empty or filled
    holes({ fill = true } = {}) {
      const sec = 4, x = buf(sec), nz = buf(sec), g = gauss(rng(5)); let p = 0;
      for (let i = 0; i < x.length; i++) nz[i] = g();
      steep(nz, 'hp', 500); steep(nz, 'lp', 2200); toRms(nz, .2);
      const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / .006)) * Math.max(0, Math.min(1, (b - t) / .006));
      for (let i = 0; i < x.length; i++) {
        const t = i / SR, f = 1000 * Math.pow(2, .45 * Math.sin(TAU * t / 2)); p += TAU * f / SR;
        const c = (t + .25) % .5, hole = ramp(c, 0, .18); x[i] = .05 * Math.sin(p) * (1 - hole) + (fill ? nz[i] * hole : 0);
      }
      fade(x, 40); return { L: x, R: x.slice(), sr: SR };
    },
    // 5. Zwicker tone: notched noise, then nothing
    zwicker({ notch = true } = {}) {
      const n = 4, x = buf(n), hi = buf(n), g = gauss(rng(9)); for (let i = 0; i < x.length; i++) { x[i] = g(); hi[i] = g(); }
      steep(x, 'hp', 200); steep(hi, 'lp', 10000);
      if (notch) { steep(x, 'lp', 2400); steep(x, 'lp', 2400); steep(hi, 'hp', 3600); steep(hi, 'hp', 3600); for (let i = 0; i < x.length; i++) x[i] += hi[i]; } else steep(x, 'lp', 10000);
      toRms(x, .07); fade(x, 8);
      const y = buf(7); y.set(x); return { L: y, R: y.slice(), sr: SR, silenceFrom: n, notch: [2400, 3600] };
    },
    // 6. Three partials that climb while the f0 they share falls
    staircase({ ranks = [3, 4, 5, 6, 7, 8], low = 800, ratio = 1.12, width = 3 } = {}) {
      const d = .42, gap = .06, x = buf(.3 + ranks.length * (d + gap)), steps = [];
      ranks.forEach((n, i) => {
        const f0 = low * Math.pow(ratio, i) / n, a = Math.round((.15 + i * (d + gap)) * SR), m = Math.round(d * SR), y = new Float32Array(m);
        for (let k = 0; k < width; k++) for (let j = 0; j < m; j++) y[j] += Math.sin(TAU * f0 * (n + k) * j / SR + k * 1.3);
        fade(y, 25); for (let j = 0; j < m; j++) x[a + j] += .06 * y[j];
        steps.push({ t: a / SR, d, f0, partials: Array.from({ length: width }, (_, k) => f0 * (n + k)) });
      });
      return { L: x, R: x.slice(), sr: SR, steps };
    },
    // 7. One frozen click, repeated faster and faster (3 -> 150 per second)
    echo({ sec = 14, r0 = 3, r1 = 150, click = .0012, seed = 3 } = {}) {
      const x = buf(sec + .3), g = gauss(rng(seed)), m = Math.round(click * SR), c = new Float32Array(m), rate = t => r0 * Math.pow(r1 / r0, Math.min(1, t / sec));
      for (let j = 0; j < m; j++) c[j] = g() * Math.exp(-3 * j / m); let ph = 1;
      for (let i = 0; i < sec * SR; i++) { ph += rate(i / SR) / SR; if (ph >= 1) { ph -= 1; const gain = .35 * Math.pow(r0 / rate(i / SR), .3); for (let j = 0; j < m && i + j < x.length; j++) x[i + j] += gain * c[j]; } }
      fade(x, 10); return { L: x, R: x.slice(), sr: SR, sec, r0, r1 };
    },
    // 8. Karplus-Strong string, optionally through a speaker with no lows
    dying({ small = true, f0 = 110, damp = .68, cut = 300, sec = 4.5, seed = 41 } = {}) {
      const x = buf(sec), D = SR / f0 - damp / (1 - damp), N = Math.floor(D), fr = D - N, r = rng(seed), W = N + 2, line = new Float32Array(W);
      for (let i = 0; i < W; i++) line[i] = r() * 2 - 1; let w = 0, lp = 0;
      for (let i = 0; i < x.length; i++) {
        const a = line[(w - N + W) % W], b = line[(w - N - 1 + W) % W], v = a * (1 - fr) + b * fr;
        lp = v * (1 - damp) + lp * damp; line[w] = lp; x[i] = lp; w = (w + 1) % W;
      }
      if (small) { steep(x, 'hp', cut); steep(x, 'hp', cut); } else biquad(x, 'hp', 40, .7);
      let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); scale(x, .3 / pk); fade(x, 3); return { L: x, R: x.slice(), sr: SR, f0, cut: small ? cut : 0 };
    }
  };
  root.Synth = recipes; if (typeof module !== 'undefined') module.exports = recipes;
})(typeof window !== 'undefined' ? window : globalThis);
