// Exact top-k self-retrieval on WebGPU: every row of the corpus scored against every other.
//
// The n x n similarity matrix is never stored. For n = 55,314 it would be 12.2 GB; the
// kernel keeps only k scores per row in registers and workgroup memory. Rows are driven in
// tiles of queries; the corpus is split into windows that fit one storage binding, and the
// per-window top-k lists are merged on the CPU, which costs n*k*W comparisons.
import { knnWGSL } from "./webgpu-kit/retrieval.js";

export const QB = 4;     // queries per workgroup, fixed by the kernel's shared-memory layout

/** Workgroup bytes knnWGSL needs: the query tile, two k-lists per lane, and the reduction pair. */
export const wgslShared = (d, K, wg) => QB * d * 4 + 8 * wg * K + 8 * wg;

/** The largest power-of-two workgroup whose shared memory fits `limit`. */
export function pickWG(limit, d, K) {
  for (let wg = 256; wg >= 16; wg >>= 1) if (wgslShared(d, K, wg) <= limit) return wg;
  return 0;
}

export async function getDevice() {
  if (!navigator.gpu) throw new Error("This browser has no WebGPU.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("No WebGPU adapter. On Linux try chrome://flags Unsafe WebGPU.");
  const want = {};
  for (const lim of ["maxStorageBufferBindingSize", "maxBufferSize", "maxComputeWorkgroupStorageSize"]) {
    want[lim] = adapter.limits[lim];
  }
  const device = await adapter.requestDevice({ requiredLimits: want });
  const info = adapter.info || {};
  return { adapter, device, label: [info.vendor, info.architecture, info.description].filter(Boolean).join(" ") || "unknown" };
}

/** Exact top-k graph. vecs is n*d f32, unit norm, row major. Returns {idx, score, ms, windows}. */
export async function exactGraph(device, vecs, { n, d, k = 10, tileRows = 256, maxWindowRows = 0, onProgress } = {}) {
  const K = k + 1;                                   // the row itself takes one slot; dropped below
  const rowBytes = d * 4;
  const cap = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const fit = Math.floor(cap / rowBytes);
  const winRows = Math.min(n, Math.max(QB, maxWindowRows ? Math.min(fit, maxWindowRows) : fit));
  const windows = Math.ceil(n / winRows);
  tileRows = Math.max(QB, Math.floor(tileRows / QB) * QB);

  const WG = pickWG(device.limits.maxComputeWorkgroupStorageSize, d, K);
  if (!WG) {
    throw new Error(`k=${k} at ${d} dimensions needs more workgroup memory than this GPU allows ` +
      `(${device.limits.maxComputeWorkgroupStorageSize} B). Try a smaller k.`);
  }
  const wgsl = knnWGSL({ D: d, K, QB, WG, f16: false, excludeSelf: false });
  device.pushErrorScope("validation");
  const pipe = device.createComputePipeline({
    layout: "auto",
    compute: { module: device.createShaderModule({ code: wgsl }), entryPoint: "main" },
  });
  const err = await device.popErrorScope();
  if (err) throw new Error(`the kNN pipeline would not compile: ${err.message}`);

  const mk = (size, extra = 0) => device.createBuffer({
    size: Math.max(16, size),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST | extra,
  });
  const qBuf = mk((tileRows + QB) * rowBytes);
  const tIdx = mk(tileRows * K * 4);
  const tSco = mk(tileRows * K * 4);
  const fIdx = mk(n * K * 4);
  const fSco = mk(n * K * 4);
  const uni = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const readIdx = device.createBuffer({ size: n * K * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const readSco = device.createBuffer({ size: n * K * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });

  const best = new Int32Array(n * k).fill(-1);
  const bestS = new Float32Array(n * k).fill(-2);
  const tiles = Math.ceil(n / tileRows);
  let ms = 0;

  for (let w = 0; w < windows; w++) {
    const w0 = w * winRows, wn = Math.min(winRows, n - w0);
    const docBuf = mk(wn * rowBytes);
    device.queue.writeBuffer(docBuf, 0, vecs, w0 * d, wn * d);
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: docBuf } }, { binding: 1, resource: { buffer: qBuf } },
                { binding: 2, resource: { buffer: tIdx } }, { binding: 3, resource: { buffer: tSco } },
                { binding: 4, resource: { buffer: uni } }],
    });
    device.queue.writeBuffer(uni, 0, new Uint32Array([wn, 0]));

    const t0 = performance.now();
    for (let t = 0; t < tiles; t++) {
      const q0 = t * tileRows, qn = Math.min(tileRows, n - q0);
      device.queue.writeBuffer(qBuf, 0, vecs, q0 * d, qn * d);
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe); pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(qn / QB));
      pass.end();
      enc.copyBufferToBuffer(tIdx, 0, fIdx, q0 * K * 4, qn * K * 4);
      enc.copyBufferToBuffer(tSco, 0, fSco, q0 * K * 4, qn * K * 4);
      device.queue.submit([enc.finish()]);
      if (t % 16 === 15 || t === tiles - 1) {
        await device.queue.onSubmittedWorkDone();
        onProgress?.((w * tiles + t + 1) / (windows * tiles));
      }
    }
    await device.queue.onSubmittedWorkDone();
    ms += performance.now() - t0;

    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(fIdx, 0, readIdx, 0, n * K * 4);
    enc.copyBufferToBuffer(fSco, 0, readSco, 0, n * K * 4);
    device.queue.submit([enc.finish()]);
    await readIdx.mapAsync(GPUMapMode.READ);
    await readSco.mapAsync(GPUMapMode.READ);
    const wi = new Uint32Array(readIdx.getMappedRange().slice(0));
    const ws = new Float32Array(readSco.getMappedRange().slice(0));
    readIdx.unmap(); readSco.unmap();
    docBuf.destroy();

    for (let r = 0; r < n; r++) {                     // merge this window into the running top-k
      const b = r * k, o = r * K;
      for (let c = 0; c < K; c++) {
        const j = w0 + wi[o + c], s = ws[o + c];
        if (j === r || s <= bestS[b + k - 1]) continue;
        let p = k - 1;
        while (p > 0 && bestS[b + p - 1] < s) { bestS[b + p] = bestS[b + p - 1]; best[b + p] = best[b + p - 1]; p--; }
        bestS[b + p] = s; best[b + p] = j;
      }
    }
  }
  for (const b of [qBuf, tIdx, tSco, fIdx, fSco, readIdx, readSco]) b.destroy();
  return { idx: best, score: bestS, ms, windows, winRows, tileRows, k, wg: WG,
           sharedBytes: wgslShared(d, K, WG) };
}

/** A float64 reference for a few rows, in plain JS: the check that does not trust the GPU. */
export function referenceRows(vecs, { n, d, k, rows }) {
  const out = [];
  for (const r of rows) {
    const scores = new Float64Array(n);
    const off = r * d;
    for (let j = 0; j < n; j++) {
      let acc = 0; const jo = j * d;
      for (let t = 0; t < d; t++) acc += vecs[off + t] * vecs[jo + t];
      scores[j] = acc;
    }
    scores[r] = -2;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scores[b] - scores[a]).slice(0, k);
    out.push({ row: r, idx: order, score: order.map((i) => scores[i]) });
  }
  return out;
}

export function setAgreement(a, b, k) {
  const s = new Set(b.slice(0, k));
  let hit = 0;
  for (const x of a.slice(0, k)) if (s.has(x)) hit++;
  return hit / k;
}
