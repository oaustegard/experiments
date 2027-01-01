// The organ's wind, pipes and bells, as an AudioWorkletProcessor. organ.js voices the pipes (wavetables and speech
// parameters) and sends them here; this file only blows them. Everything runs in blocks of 32 samples, and process()
// allocates nothing.
// "organ":  output 0 = pipes, star bells and action noise (stereo); output 1 = tower bell (mono, for the reverb only)
// "master": a slow, shallow compressor for the whole church and a look-ahead peak limiter

const B = 32;
const P = { INC: 0, GL: 1, GR: 2, KA1: 3, KA2: 4, KA3: 5, KR1: 6, KR2: 7, KR3: 8, OV1: 9, OV2: 10, OV3: 11, KO: 12, SLIDE: 13, CF1: 14, CF2: 15, CA1: 16, CA2: 17, KC: 18, DELAY: 19, LOAD: 20, JIT: 21, N: 22 };
const E = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5, O: 6, G1: 7, G2: 8, G3: 9, J: 10, JG: 11, CH: 12, GC: 13, AMP: 14, N: 15 };
const SIN = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) SIN[i] = Math.sin(i / 4096 * 2 * Math.PI);

class Modes {                                            // a struck object: decaying sine partials, each a rotating pair
  constructor(list, sr) {                                // list of [freq, amplitude, seconds to fall 60 dB]
    const n = (this.n = list.length);
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.c = new Float64Array(n); this.s = new Float64Array(n); this.a = new Float64Array(n);
    list.forEach(([f, a, t], i) => {
      const r = Math.pow(10, -3 / (t * sr)), w = 2 * Math.PI * f / sr;
      this.c[i] = r * Math.cos(w); this.s[i] = r * Math.sin(w); this.a[i] = f < 0.45 * sr ? a : 0;
    });
    this.e = 0;
  }
  strike(g) { for (let i = 0; i < this.n; i++) this.x[i] += g * this.a[i] * (0.85 + 0.3 * Math.random()); this.e = 1; }
  add(out, o2, i0, n, g1, g2) {
    if (!this.e) return;
    let peak = 0;
    for (let m = 0; m < this.n; m++) {
      let x = this.x[m], y = this.y[m]; const c = this.c[m], s = this.s[m];
      for (let i = i0; i < i0 + n; i++) { const t = x * c - y * s; y = x * s + y * c; x = t; out[i] += y * g1; if (o2) o2[i] += y * g2; }
      this.x[m] = x; this.y[m] = y; peak += x * x + y * y;
    }
    if (peak < 1e-14) { this.e = 0; this.x.fill(0); this.y.fill(0); }
  }
}

class OrganProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ready = false; this.alive = true;
    this.q = []; this.qi = 0; this.seq = 0;
    this.load = 0; this.sag = 0; this.sagV = 0; this.wind = 0; this.windT = 0; this.windN = 0;
    this.star = { on: false, rate: 0, next: 0, k: 0 };
    this.port.onmessage = (e) => this.message(e.data);
  }
  message(d) {
    if (d.type === "build") {
      Object.assign(this, { par: d.par, tab: d.tab, off: d.off, len: d.len, stopOf: d.stopOf, divOf: d.divOf, keyOf: d.keyOf, pipesAt: d.pipesAt, couple: d.couple, zimbel: d.zimbel, clackAt: d.clackAt });
      const n = (this.n = d.off.length);
      this.env = new Float32Array(n * E.N); this.phase = new Float64Array(n); this.c1 = new Float64Array(n); this.c2 = new Float64Array(n);
      this.gate = new Uint8Array(n); this.wait = new Int32Array(n); this.steady = new Uint8Array(n); this.isOn = new Uint8Array(n); this.active = new Int32Array(n); this.na = 0;
      this.stops = new Uint8Array(d.nStops); this.held = new Int32Array(3 * 128); this.lastOff = new Float64Array(3 * 128).fill(-1);
      this.tower = new Modes(d.tower, sampleRate); this.bells = d.bells.map((b) => new Modes(b.modes, sampleRate)); this.bellPan = d.bells.map((b) => b.pan);
      this.knock = d.knock.map((m) => new Modes(m, sampleRate));
      this.ready = true; this.port.postMessage("ready");
    } else if (d.type === "events") {                    // [when, kind, a, b] * n; kinds: 0 off, 1 stop, 2 on, 3 bell, 4 clack
      const v = d.data, add = [];
      for (let i = 0; i < v.length; i += 4) add.push([v[i] || currentTime + ++this.seq * 1e-9, v[i + 1], v[i + 2], v[i + 3]]);   // "now" keeps the order of arrival
      this.q = this.q.slice(this.qi).concat(add).sort((a, b) => a[0] - b[0] || a[1] - b[1]); this.qi = 0;
    } else if (d.type === "silence") {
      this.q = []; this.qi = 0;
      if (this.ready) { this.held.fill(0); for (let p = 0; p < this.n; p++) this.regate(p, 0); }
    } else if (d.type === "stats") this.port.postMessage({ active: this.na, load: this.load, sag: this.sag, queued: this.q.length - this.qi });
    else if (d.type === "end") this.alive = false;
  }
  // A pipe speaks when its stop is drawn and its key is down, by hand or through the coupler. This is derived from the
  // state of keys and stops each time, so two causes holding one pipe cannot miscount.
  regate(p, extra) {
    const dv = this.divOf[p], k = this.keyOf[p];
    const want = this.stops[this.stopOf[p]] && (this.held[dv * 128 + k] > 0 || (dv === 2 && this.stops[this.couple] && this.held[128 + k] > 0)) ? 1 : 0;
    if (want === this.gate[p]) return;
    this.gate[p] = want;
    if (want) {
      this.wait[p] = Math.round((this.par[p * P.N + P.DELAY] * (0.7 + 0.6 * Math.random()) + extra) * sampleRate / B);
      if (!this.isOn[p]) { this.isOn[p] = 1; this.active[this.na++] = p; }
      const e = p * E.N;
      this.env[e + E.O] = 0.75 + 0.5 * Math.random(); this.env[e + E.CH] = 0.5 + 0.9 * Math.random(); this.env[e + E.AMP] = 0;
    }
    if (this.steady[p]) { const e = p * E.N; this.env[e + E.G1] = this.env[e + E.G2] = this.env[e + E.G3] = this.env[e + E.JG]; this.steady[p] = 0; }   // go on from the level it had
  }
  keyPipes(dv, k, extra) {
    const L = this.pipesAt[dv * 128 + k]; if (L) for (let i = 0; i < L.length; i++) this.regate(L[i], extra);
    if (dv === 1) { const M = this.pipesAt[256 + k]; if (M) for (let i = 0; i < M.length; i++) this.regate(M[i], extra); }
  }
  event(ev, now) {
    const a = ev[2], b = ev[3];
    if (ev[1] === 2) {
      const h = a * 128 + b;
      if (this.held[h]++ === 0) this.keyPipes(a, b, Math.max(0, 0.03 - (now - this.lastOff[h])));   // a repeated key must come up first
    } else if (ev[1] === 0) {
      const h = a * 128 + b;
      if (this.held[h] > 0 && --this.held[h] === 0) { this.lastOff[h] = now; this.keyPipes(a, b, 0); }
    } else if (ev[1] === 1) {
      if (this.stops[a] === b) return;
      this.stops[a] = b;
      if (a === this.zimbel) { this.star.on = !!b; if (b && this.star.rate < 0.05) this.star.next = now + 0.25; }
      else for (let p = 0; p < this.n; p++) if (this.stopOf[p] === a || (a === this.couple && this.divOf[p] === 2)) this.regate(p, a === this.couple ? 0 : 0.03 * Math.random());
    } else if (ev[1] === 3) this.tower.strike(a);
    else if (ev[1] === 4) { const m = this.knock[a ? 0 : 1]; m.strike(0.8 + 0.4 * Math.random()); this.again = now + (a ? 0.045 : 0.03); this.againOf = a ? 1 : 0; }
  }
  process(inputs, outputs) {
    const L = outputs[0][0], R = outputs[0][1] || L, T = outputs[1] && outputs[1][0];
    if (!this.ready || !L) return this.alive;
    const N = L.length, dt = 1 / sampleRate;
    for (let i0 = 0; i0 < N; i0 += B) {
      const now = currentTime + i0 * dt, lim = now + B * dt * 0.5;
      while (this.qi < this.q.length && this.q[this.qi][0] <= lim) this.event(this.q[this.qi++], now);
      if (this.again && now >= this.again) { this.again = 0; this.knock[this.againOf].strike(0.45); }
      this.windStep();
      this.pipes(L, R, i0);
      const s = this.star;
      if (s.on || s.rate > 0.05) {
        s.rate += ((s.on ? 1 : 0) - s.rate) * (s.on ? 0.0016 : 0.0007);
        if (now >= s.next && s.rate > 0.05) {
          const ORDER = [0, 3, 1, 4, 2, 5];
          this.bells[ORDER[s.k % 6]].strike((0.7 + 0.5 * Math.random()) * Math.min(1, 0.4 + s.rate)); s.k++;
          s.next = now + (0.142 + 0.03 * Math.sin(s.k * 2.1) + 0.022 * (Math.random() - 0.5)) / Math.max(0.3, s.rate);
        }
      }
      for (let b = 0; b < this.bells.length; b++) this.bells[b].add(L, R, i0, B, 1 - this.bellPan[b], this.bellPan[b]);
      this.knock[0].add(L, R, i0, B, 1, 0.8); this.knock[1].add(L, R, i0, B, 0.9, 1);
      if (T) this.tower.add(T, null, i0, B, 1, 0);
    }
    return this.alive;
  }
  windStep() {                                           // the bellows: a light damped spring that sags under load
    const target = 2.4 * (1 - Math.exp(-this.load / 30));                           // cents
    const w = 2 * Math.PI * 2.6, h = B / sampleRate;
    this.sagV += (w * w * (target - this.sag) - 2 * 0.55 * w * this.sagV) * h; this.sag += this.sagV * h;
    if (--this.windN <= 0) { this.windN = (0.35 + 0.5 * Math.random()) * sampleRate / B; this.windT = (Math.random() - 0.5) * 1.1; }
    this.wind += (this.windT - this.wind) * 0.0016;
    this.cents = this.wind - this.sag; this.press = 1 + this.cents * 0.004;
  }
  pipes(L, R, i0) {
    const { par, env, tab, off, len, phase, active, gate, wait, steady } = this;
    const wind = 1 + this.cents * 5.776e-4, press = this.press, i1 = i0 + B, iB = 1 / B;
    let load = 0;
    for (let a = 0; a < this.na; a++) {
      const p = active[a], q = p * P.N, e = p * E.N, n = len[p], o = off[p];
      // each pipe's own small unsteadiness: a slow random walk, a third of a cent and a tenth of a decibel
      let j = env[e + E.J]; j += (Math.random() - 0.5) * 0.034 - j * 0.0022; env[e + E.J] = j;
      const gj = press * (1 + j * 0.07 * par[q + P.JIT]), gj0 = env[e + E.JG] || gj; env[e + E.JG] = gj;
      let inc = par[q] * wind * (1 + j * 1.2e-3 * par[q + P.JIT]), ph = phase[p];
      const gl = par[q + P.GL], gr = par[q + P.GR];
      if (steady[p]) {
        load += par[q + P.LOAD];
        let g = gj0; const dg = (gj - gj0) * iB;
        inc *= n;
        for (let i = i0; i < i1; i++) {
          const k = ph | 0, f = ph - k, u = tab[o + k], s = (u + (tab[o + k + 1] - u) * f) * g;
          L[i] += s * gl; R[i] += s * gr; g += dg;
          ph += inc; if (ph >= n) ph -= n;
        }
        phase[p] = ph; continue;
      }
      let on = gate[p];
      if (on && wait[p] > 0) { wait[p]--; on = 0; }
      const K = on ? P.KA1 : P.KR1;
      let m = env[e + E.A2], lo = 1;
      const a1 = env[e + E.A1] += (on - env[e + E.A1]) * par[q + K], a2 = env[e + E.A2] += (a1 - env[e + E.A2]) * par[q + K];
      const b1 = env[e + E.B1] += (on - env[e + E.B1]) * par[q + K + 1], b2 = env[e + E.B2] += (b1 - env[e + E.B2]) * par[q + K + 1];
      const c1 = env[e + E.C1] += (on - env[e + E.C1]) * par[q + K + 2], c2 = env[e + E.C2] += (c1 - env[e + E.C2]) * par[q + K + 2];
      if (on) env[e + E.O] *= par[q + P.KO];
      const ov = on || wait[p] <= 0 ? env[e + E.O] : 0;
      const g1 = a2 * (1 + par[q + P.OV1] * ov) * gj, g2 = b2 * (1 + par[q + P.OV2] * ov) * gj, g3 = c2 * (1 + par[q + P.OV3] * ov) * gj;
      let h1 = env[e + E.G1], h2 = env[e + E.G2], h3 = env[e + E.G3];
      const d1 = (g1 - h1) * iB, d2 = (g2 - h2) * iB, d3 = (g3 - h3) * iB;
      env[e + E.G1] = g1; env[e + E.G2] = g2; env[e + E.G3] = g3;
      inc *= (1 + par[q + P.SLIDE] * (1 - a2)) * n;
      const o1 = o + n + 1, o2 = o1 + n + 1, o3 = o2 + n + 1;
      for (let i = i0; i < i1; i++) {
        const k = ph | 0, f = ph - k, u = tab[o1 + k], v = tab[o2 + k], w = tab[o3 + k];
        const s = (u + (tab[o1 + k + 1] - u) * f) * h1 + (v + (tab[o2 + k + 1] - v) * f) * h2 + (w + (tab[o3 + k + 1] - w) * f) * h3;
        L[i] += s * gl; R[i] += s * gr; h1 += d1; h2 += d2; h3 += d3;
        ph += inc; if (ph >= n) ph -= n;
      }
      phase[p] = ph;
      // speech: two inharmonic partials of the pipe's own resonance, excited before the tone has locked
      const cA = on ? c2 * ov * ov * env[e + E.CH] : 0; let c0 = env[e + E.GC];
      if (cA > 1e-4 || c0 > 1e-4) {
        const dc = (cA - c0) * iB, z1 = par[q + P.CA1], z2 = par[q + P.CA2], i1c = par[q + P.CF1] * 4096, i2c = par[q + P.CF2] * 4096;
        let x = this.c1[p], y = this.c2[p];
        for (let i = i0; i < i1; i++) {
          const s = (SIN[x | 0] * z1 + SIN[y | 0] * z2) * c0; L[i] += s * gl; R[i] += s * gr; c0 += dc;
          x += i1c; if (x >= 4096) x -= 4096; y += i2c; if (y >= 4096) y -= 4096;
        }
        this.c1[p] = x; this.c2[p] = y; env[e + E.GC] = cA;
      }
      load += par[q + P.LOAD] * a2;
      if (on) { if (a2 > 0.9997 && b2 > 0.9997 && c2 > 0.9997 && ov < 0.0004) steady[p] = 1; }
      else if (!gate[p] && g1 < 3e-6 && g2 < 3e-6 && g3 < 3e-6) {
        this.isOn[p] = 0; active[a--] = active[--this.na];
        for (let z = E.A1; z <= E.C2; z++) env[e + z] = 0;
        env[e + E.G1] = env[e + E.G2] = env[e + E.G3] = env[e + E.GC] = 0;
      }
    }
    this.load += (load - this.load) * 0.05;
  }
}

class MasterProcessor extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const p = o.processorOptions;
    this.pre = p.pre; this.ratio = p.ratio; this.th = p.threshold; this.ceil = p.ceiling;
    this.n = 256; this.bl = new Float32Array(this.n); this.br = new Float32Array(this.n); this.w = 0;
    this.pw = 0; this.cg = 1; this.lg = 1; this.hold = 0; this.target = 1;
  }
  process(inputs, outputs) {
    const I = inputs[0], L = outputs[0][0], R = outputs[0][1] || L; if (!L) return true;
    const il = I[0], ir = I[1] || il, N = L.length, n = this.n;
    let pw = 0; if (il) for (let i = 0; i < N; i++) pw += il[i] * il[i] + ir[i] * ir[i];
    pw *= this.pre * this.pre / (2 * N);
    this.pw += (pw - this.pw) * (pw > this.pw ? 0.02 : 0.0035);                     // about 130 ms up, 0.8 s down
    const want = this.pw > this.th * this.th ? Math.pow(this.pw / (this.th * this.th), (1 / this.ratio - 1) / 2) : 1;
    const g0 = this.cg, dg = (want - g0) / N; this.cg = want;
    for (let i = 0; i < N; i++) {
      const g = (g0 + dg * i) * this.pre, l = il ? il[i] * g : 0, r = ir ? ir[i] * g : 0;
      const a = Math.max(Math.abs(l), Math.abs(r));
      if (a * this.target > this.ceil) { this.target = this.ceil / a; this.hold = n; }
      else if (this.hold > 0) this.hold--; else this.target += (1 - this.target) * 0.00006;
      this.lg += (this.target - this.lg) * 0.018;                                   // arrives within the 256-sample look-ahead
      const w = this.w; let x = this.bl[w] * this.lg, y = this.br[w] * this.lg;
      this.bl[w] = l; this.br[w] = r; this.w = (w + 1) % n;
      L[i] = x > 0.97 ? 0.97 : x < -0.97 ? -0.97 : x; R[i] = y > 0.97 ? 0.97 : y < -0.97 ? -0.97 : y;
    }
    return true;
  }
}

registerProcessor("stops-organ", OrganProcessor);
registerProcessor("stops-master", MasterProcessor);
