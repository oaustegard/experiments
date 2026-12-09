// Seeded noise for the sampler. mulberry32 uniforms + Box-Muller normals.
// Counter-based on purpose: output k depends only on (seed, k), so test/trace.py reproduces the
// stream exactly with vectorised numpy. One stream per run, consumed in order, never rewound,
// so no pass ever sees the same noise twice.
export class Stream {
  constructor(seed) { this.seed = seed >>> 0; this.a = this.seed; }
  u32() {
    this.a = (this.a + 0x6D2B79F5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  uniform() { return this.u32() / 4294967296; }            // [0, 1)
  // n standard normals (n even): pair (u1, u2) -> r = sqrt(-2 ln(1-u1)), r cos(2 pi u2), r sin(2 pi u2)
  normals(n) {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 2) {
      const u1 = this.uniform(), u2 = this.uniform();
      const r = Math.sqrt(-2 * Math.log(1 - u1)), th = 2 * Math.PI * u2;
      out[i] = r * Math.cos(th); out[i + 1] = r * Math.sin(th);
    }
    return out;
  }
  // n uniform token ids in [0, vocab)
  ids(n, vocab) { const o = new Array(n); for (let i = 0; i < n; i++) o[i] = Math.floor(this.uniform() * vocab); return o; }
}
export function randomSeed() { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0]; }
