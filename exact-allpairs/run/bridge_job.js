// Time the page's own exact-graph kernel on a real GPU through the GPU bridge.
// Runs it at four corpus sizes so the n^2 scaling is visible, and checks the largest
// run against the graph numpy produced on the container's four CPU cores.
const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/exact-allpairs/";
const SRC = "https://cdn.jsdelivr.net/gh/oaustegard/experiments@main/exact-allpairs/web/knn.js";

const { exactGraph, setAgreement } = await ctx.importModule(SRC);
const device = await ctx.gpu();
const info = ctx.describe();
const D = 768, N = 55314, K = 10;

ctx.log("fetching vectors (170 MB) from R2");
const raw = await ctx.fetchBytes(R2 + "vecs.f32.bin");
const vecs = new Float32Array(raw.buffer, raw.byteOffset, N * D);
const ref = new Uint32Array((await ctx.fetchBytes(R2 + "exact_idx.u32.bin")).buffer.slice(0));

const sizes = [8192, 16384, 32768, N];
const runs = [];
for (let s = 0; s < sizes.length; s++) {
  const n = sizes[s];
  ctx.progress(s / sizes.length, `n=${n}`);
  const r = await exactGraph(device, vecs, { n, d: D, k: K, tileRows: 256 });
  const macs = n * n * D;
  const row = {
    n, k: K, ms: r.ms, gmac_per_s: macs / (r.ms / 1000) / 1e9,
    windows: r.windows, winRows: r.winRows, wg: r.wg, sharedBytes: r.sharedBytes,
    pairs: n * (n - 1) / 2,
  };
  if (n === N) {                                   // only the full run is comparable to the reference
    let tot = 0;
    for (let i = 0; i < n; i++) {
      tot += setAgreement(Array.from(ref.slice(i * K, i * K + K)),
                          Array.from(r.idx.slice(i * K, i * K + K)), K);
    }
    row.agreement_with_numpy = tot / n;
    row.idxHash = Array.from(r.idx.slice(0, K));
  }
  ctx.log(JSON.stringify(row));
  runs.push(row);
  await ctx.checkpoint({ runs }, { everyMs: 60000 });
}
ctx.progress(1, "done");
return { runs, d: D, n: N, adapter: info.adapterInfo || info.adapter, limits: {
  maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize,
  maxComputeWorkgroupStorageSize: device.limits.maxComputeWorkgroupStorageSize,
} };
