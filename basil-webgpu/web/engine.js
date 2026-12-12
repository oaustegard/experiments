// Host-side decoding loop over the ONNX step graph: port of stepwise.py (see ../CONTRACT.md).
// The KV cache stays on the GPU: present.* outputs are gpu-buffer tensors fed straight back as the
// next extend/denoise past. Only token/prob (32 numbers each) are downloaded per denoise pass.
export const N_STEPS = 29, MAX_LOOPS = 11, BLOCK = 32, DIM = 2048, HEADS = 32, HEAD_DIM = 64, VOCAB = 65536, NOISE_EPS = 1e-3;
// Executed steps for S core loops: 2 + 5S + 7 (29 at the trained S=4). KV slots are indexed by executed step.
export const stepsFor = (loops) => 2 + 5 * loops + 7;
const kvNames = (n) => {
  const kin = [], kout = [];
  for (let i = 0; i < n; i++) for (const k of ['key', 'value']) { kin.push(`past_key_values.${i}.${k}`); kout.push(`present.${i}.${k}`); }
  return { kin, kout };
};
// The step count a session was exported with, read from its input names (not a constant).
export const stepsOf = (session) => session.inputNames.filter((n) => n.startsWith('past_key_values.') && n.endsWith('.key')).length;

// alpha[s] = eps + (1-eps)*(1 - t[s]), t = linspace(1,0,33)  ->  sigma[s] = -ln(alpha[s])
export const sigmas = Array.from({ length: BLOCK + 1 }, (_, s) => -Math.log(Math.max(Math.fround(NOISE_EPS + (1 - NOISE_EPS) * (s / BLOCK)), 1e-12)));

// externalData: [{path, data}] — one entry per external-data file the graph names (one .data, or the R2 shards).
// loops: the graph's core loop count, only used to name the KV outputs that stay on the GPU.
export async function createSession(ort, { ep, modelBytes, externalData, loops = 4, log = () => {} }) {
  const opts = { executionProviders: [ep], graphOptimizationLevel: 'all', externalData };
  if (ep === 'webgpu') {
    const pref = { latent_out: 'gpu-buffer' };
    for (const n of kvNames(stepsFor(loops)).kout) pref[n] = 'gpu-buffer';
    opts.preferredOutputLocation = pref;
  }
  const t = performance.now();
  const session = await ort.InferenceSession.create(modelBytes, opts);
  log('session created', { ms: Math.round(performance.now() - t), ep, inputs: session.inputNames.length, outputs: session.outputNames.length });
  return session;
}

const isGpu = (t) => t && t.location === 'gpu-buffer';
const disposeAll = (ts) => { for (const t of ts) if (isGpu(t)) t.dispose(); };

export class Engine {
  constructor(ort, session) {
    this.ort = ort; this.session = session;
    this.steps = stepsOf(session);
    this.loops = (this.steps - 9) / 5;
    if (!Number.isInteger(this.loops) || this.loops < 1) throw new Error(`graph has ${this.steps} KV steps, not 2 + 5S + 7`);
    ({ kin: this.KV_IN, kout: this.KV_OUT } = kvNames(this.steps));
    this.zeros = new ort.Tensor('float32', new Float32Array(BLOCK * DIM), [1, BLOCK, DIM]);   // never disposed, reused
    this.resetCache();
  }
  // Free the GPU buffers and the session. Call before creating another session over the same weights.
  async dispose() {
    if (this.kv) disposeAll(this.kv);
    this.kv = [];
    await this.session.release();
  }
  resetCache() {
    if (this.kv) disposeAll(this.kv);
    // zero-length past: a CPU tensor (a zero-sized tensor cannot be a GPU buffer)
    this.kv = this.KV_IN.map(() => new this.ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_DIM]));
    this.cacheLen = 0;
  }
  _feeds(ids, lo, sigma, latent, noise) {
    const T = this.ort.Tensor;
    const f = {
      input_ids: new T('int64', BigInt64Array.from(ids, BigInt), [1, BLOCK]),
      positions: new T('int64', BigInt64Array.from({ length: BLOCK }, (_, i) => BigInt(lo + i)), [1, BLOCK]),
      sigma: new T('float32', new Float32Array([sigma]), [1]),
      latent, loop_noise: new T('float32', noise, [1, BLOCK, DIM]),
    };
    this.KV_IN.forEach((n, i) => { f[n] = this.kv[i]; });
    return f;
  }
  // Clean pass over one committed block: sigma 0, zero latent, fetch present.* only; they replace the cache.
  async extend(ids, noise) {
    const out = await this.session.run(this._feeds(ids, this.cacheLen, 0.0, this.zeros, noise), this.KV_OUT);
    const old = this.kv;
    this.kv = this.KV_OUT.map((n) => out[n]);
    disposeAll(old);
    this.cacheLen += BLOCK;
  }
  // Noisy pass: cache untouched; fetch token, prob, latent_out (latent_out stays on the GPU).
  async denoise(xt, sigma, latent, noise) {
    const out = await this.session.run(this._feeds(xt, this.cacheLen, sigma, latent, noise), ['token', 'prob', 'latent_out']);
    const token = out.token.data ?? await out.token.getData();
    const prob = out.prob.data ?? await out.prob.getData();
    return { token: Array.from(token), prob: Array.from(prob), latent: out.latent_out };
  }

  /**
   * opts: prompt (block-aligned ids), maxNew, stopId, padId, rng (Stream), mode 'step' | 'thresh', threshold,
   *       onPass({b, pass, xt, frozen, lo}), onBlock({b, tokens, ms, passes}), signal (AbortSignal), trace (array)
   * Returns {generated, passes, extendPasses, ms}.
   */
  async generate(o) {
    const { prompt, maxNew, stopId, padId, rng, mode = 'step', threshold = 0.9, onPass, onBlock, signal, trace } = o;
    const pLen = prompt.length;
    if (pLen % BLOCK) throw new Error('prompt must be block-aligned');
    const endPos = pLen + maxNew;
    const x0 = new Array(endPos + BLOCK).fill(padId);
    prompt.forEach((t, i) => { x0[i] = t; });
    this.resetCache();
    const generated = [];
    let passes = 0, extendPasses = 0;
    const t0 = performance.now();
    const gauss = () => rng.normals(BLOCK * DIM);
    for (let b = pLen / BLOCK; b <= Math.floor((endPos - 1) / BLOCK); b++) {
      const lo = b * BLOCK, hi = lo + BLOCK;
      while (this.cacheLen < lo) {
        if (signal?.aborted) return { generated, passes, extendPasses, ms: performance.now() - t0, aborted: true };
        const c = this.cacheLen;
        await this.extend(x0.slice(c, c + BLOCK), gauss()); extendPasses++;
      }
      const valid = Array.from({ length: BLOCK }, (_, i) => lo + i >= pLen && lo + i < endPos);
      const nValid = valid.filter(Boolean).length;
      const rnd = rng.ids(BLOCK, VOCAB);
      const xt = valid.map((v, i) => (v ? rnd[i] : x0[lo + i]));
      const frozen = new Array(BLOCK).fill(false);
      let latent = this.zeros, committed = 0, bp = 0;
      const tb = performance.now();
      while (committed < nValid) {
        if (signal?.aborted) { if (latent !== this.zeros) disposeAll([latent]); return { generated, passes, extendPasses, ms: performance.now() - t0, aborted: true }; }
        // 'step': committed === pass index, so this is the contract's sigma[s]. 'thresh': sigma follows the commit count.
        const r = await this.denoise(xt, sigmas[committed], latent, gauss());
        if (latent !== this.zeros) disposeAll([latent]);
        latent = r.latent; passes++; bp++;
        let best = -1, bp_ = -Infinity;
        for (let i = 0; i < BLOCK; i++) if (valid[i] && !frozen[i] && r.prob[i] > bp_) { bp_ = r.prob[i]; best = i; }
        const picks = [best];
        if (mode === 'thresh') for (let i = 0; i < BLOCK; i++) if (valid[i] && !frozen[i] && i !== best && r.prob[i] >= threshold) picks.push(i);
        for (const p of picks) { xt[p] = r.token[p]; frozen[p] = true; committed++; }
        trace?.push({ b, token: r.token, picks });
        onPass?.({ b, pass: passes, xt, frozen, lo, committed, nValid });
      }
      disposeAll([latent]);   // no-op for the zeros tensor (CPU)
      for (let i = 0; i < BLOCK; i++) if (valid[i]) x0[lo + i] = xt[i];
      const toks = x0.slice(Math.max(pLen, lo), Math.min(endPos, hi));
      const ms = performance.now() - tb;
      onBlock?.({ b, tokens: toks, ms, passes: bp });
      const si = toks.indexOf(stopId);
      if (si >= 0) { generated.push(...toks.slice(0, si)); break; }
      generated.push(...toks);
    }
    return { generated, passes, extendPasses, ms: performance.now() - t0 };
  }
}
