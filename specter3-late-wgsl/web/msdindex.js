// A compressed late-interaction index scored by MaxSim on WebGPU: remex's centred 2-bit codes of every document
// token (run/demo_export.py writes the file and documents its layout). The score of query token q against document
// token t is s_t * (q' . c[codes_t]) + b_t + q . mu with q' = q M^T, exactly what remex's RemexIndex.search
// computes; a document's score is the sum over query tokens of the best document token.
//
//   const ix = await MaxSimIndex.create(device, await (await fetch("msd-index.bin")).arrayBuffer());
//   const scores = await ix.score(vecs, n);       // vecs: Float32Array [n * 128] unit query tokens
//   ix.top(scores, 10)                            // [{ doc, score }] best first

const MAGIC = 0x3158534d;
const WG = 64;

const SCORE = /* wgsl */ `
struct P { nq: u32, ndocs: u32, _a: u32, _b: u32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> qp: array<f32>;      // nq x 128: q M^T
@group(0) @binding(2) var<storage, read> qmu: array<f32>;     // nq: q . mu
@group(0) @binding(3) var<storage, read> cent: array<f32>;    // 4 centroids
@group(0) @binding(4) var<storage, read> doff: array<u32>;    // ndocs + 1
@group(0) @binding(5) var<storage, read> sc: array<f32>;      // per token scale
@group(0) @binding(6) var<storage, read> bias: array<f32>;    // per token bias
@group(0) @binding(7) var<storage, read> words: array<u32>;   // per token 8 words of 16 2-bit codes
@group(0) @binding(8) var<storage, read_write> out: array<f32>;
var<workgroup> mx: array<f32, ${WG}>;

// One workgroup per document. With nq <= 64 query tokens, thread i takes query token i % nq and every P-th
// document token starting at i / nq (P = 64 / nq parts); the parts' maxima are then combined. With more query
// tokens they are taken 64 at a time, one per thread.
@compute @workgroup_size(${WG})
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) lid: u32) {
  let d = wg.x;
  let t0 = doff[d];
  let t1 = doff[d + 1u];
  let nq = p.nq;
  let span = min(nq, ${WG}u);
  let parts = ${WG}u / span;
  let groups = (nq + ${WG}u - 1u) / ${WG}u;
  let c = vec4f(cent[0], cent[1], cent[2], cent[3]);
  var total = 0.0;
  for (var g = 0u; g < groups; g++) {
    let qi = g * ${WG}u + lid % span;
    let part = lid / span;
    var m = -3.0e38;
    if (part < parts && qi < nq) {
      let qb = qi * 128u;
      for (var t = t0 + part; t < t1; t += parts) {
        var dot = 0.0;
        for (var w = 0u; w < 8u; w++) {
          let word = words[t * 8u + w];
          let base = qb + w * 16u;
          for (var k = 0u; k < 16u; k++) {
            dot += qp[base + k] * c[(word >> (2u * k)) & 3u];
          }
        }
        m = max(m, sc[t] * dot + bias[t]);
      }
    }
    mx[lid] = m;
    workgroupBarrier();
    if (lid < span && qi < nq) {
      var best = mx[lid];
      for (var k = 1u; k < parts; k++) { best = max(best, mx[lid + k * span]); }
      mx[lid] = best + qmu[qi];
    }
    workgroupBarrier();
    if (lid == 0u) {
      let live = min(span, nq - g * ${WG}u);
      for (var k = 0u; k < live; k++) { total += mx[k]; }
    }
    workgroupBarrier();
  }
  if (lid == 0u) { out[d] = total; }
}`;

export function parseIndex(buf) {
  const h = new Uint32Array(buf, 0, 4);
  if (h[0] !== MAGIC) throw new Error("not an MSX1 index file");
  const [, dim, nDocs, nTok] = h;
  if (dim !== 128) throw new Error(`index dim ${dim}, expected 128`);
  let o = 16;
  const take = (T, n) => { const a = new T(buf, o, n); o += n * 4; return a; };
  const ix = { dim, nDocs, nTok, M: take(Float32Array, dim * dim), mu: take(Float32Array, dim), c: take(Float32Array, 4),
    doff: take(Uint32Array, nDocs + 1), s: take(Float32Array, nTok), b: take(Float32Array, nTok), words: take(Uint32Array, nTok * 8) };
  if (o !== buf.byteLength) throw new Error(`index file is ${buf.byteLength} bytes, layout says ${o}`);
  return ix;
}

export class MaxSimIndex {
  static async create(device, buf, { maxQ = 256 } = {}) {
    const x = new MaxSimIndex();
    x.device = device; x.ix = parseIndex(buf); x.maxQ = maxQ;
    const { nDocs } = x.ix;
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST;
    const mk = (arr, usage = S) => {
      const b = device.createBuffer({ size: Math.max(16, Math.ceil(arr.byteLength / 4) * 4), usage, mappedAtCreation: true });
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
      b.unmap();
      return b;
    };
    x.bufs = {
      p: device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | D }),
      qp: device.createBuffer({ size: maxQ * 128 * 4, usage: S | D }),
      qmu: device.createBuffer({ size: maxQ * 4, usage: S | D }),
      c: mk(x.ix.c), doff: mk(x.ix.doff), s: mk(x.ix.s), b: mk(x.ix.b), words: mk(x.ix.words),
      out: device.createBuffer({ size: nDocs * 4, usage: S | GPUBufferUsage.COPY_SRC }),
      read: device.createBuffer({ size: nDocs * 4, usage: GPUBufferUsage.MAP_READ | D }),
    };
    x.gpuBytes = Object.values(x.bufs).reduce((a, b) => a + b.size, 0);
    const module = device.createShaderModule({ code: SCORE });
    x.pipe = await device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" } });
    const B = x.bufs;
    x.bg = device.createBindGroup({ layout: x.pipe.getBindGroupLayout(0), entries:
      [B.p, B.qp, B.qmu, B.c, B.doff, B.s, B.b, B.words, B.out].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    return x;
  }

  get nDocs() { return this.ix.nDocs; }

  // q' = q M^T and q . mu for each query token, on the CPU (n x 128 x 128 multiply-adds).
  project(vecs, n) {
    const { M, mu } = this.ix, qp = new Float32Array(n * 128), qmu = new Float32Array(n);
    for (let r = 0; r < n; r++) {
      const q = vecs.subarray(r * 128, r * 128 + 128);
      let m = 0;
      for (let j = 0; j < 128; j++) m += q[j] * mu[j];
      qmu[r] = m;
      for (let i = 0; i < 128; i++) {
        let acc = 0;
        const row = i * 128;
        for (let j = 0; j < 128; j++) acc += M[row + j] * q[j];
        qp[r * 128 + i] = acc;
      }
    }
    return { qp, qmu };
  }

  async score(vecs, n) {
    if (n < 1 || n > this.maxQ) throw new Error(`score: ${n} query tokens, index built for 1..${this.maxQ}`);
    const { device } = this, B = this.bufs, q = device.queue, nDocs = this.ix.nDocs;
    const { qp, qmu } = this.project(vecs, n);
    q.writeBuffer(B.p, 0, new Uint32Array([n, nDocs, 0, 0]));
    q.writeBuffer(B.qp, 0, qp);
    q.writeBuffer(B.qmu, 0, qmu);
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.pipe); pass.setBindGroup(0, this.bg); pass.dispatchWorkgroups(nDocs);
    pass.end();
    enc.copyBufferToBuffer(B.out, 0, B.read, 0, nDocs * 4);
    q.submit([enc.finish()]);
    await B.read.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(B.read.getMappedRange().slice(0));
    B.read.unmap();
    return out;
  }

  top(scores, k) {
    return Array.from(scores, (score, doc) => ({ doc, score })).sort((a, b) => b.score - a.score || a.doc - b.doc).slice(0, k);
  }

  destroy() { for (const b of Object.values(this.bufs)) b.destroy(); }
}
