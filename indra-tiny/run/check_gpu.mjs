// webgpu-kit's GPU executor (web/webgpu-kit/onnx/gpu.js) against its CPU executor (onnx/graph.js) on each model, random inputs, in headless Chromium.
//   node run/check_gpu.mjs [model ...]
import { open } from "./serve.mjs";
const models = process.argv.slice(2).length ? process.argv.slice(2) : ["det", "rec", "orient", "order", "tsr_split", "tsr_rel"];
const { page, close } = await open();
const out = await page.evaluate(async (models) => {
  const { Graph } = await import("/web/webgpu-kit/onnx/graph.js");
  const { GpuGraph, Gpu } = await import("/web/webgpu-kit/onnx/gpu.js");
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  device.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
  const gpu = new Gpu(device);
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const f = (dims, g = rnd) => ({ dtype: "f32", dims, data: Float32Array.from({ length: dims.reduce((a, b) => a * b, 1) }, g) });
  const ink = (dims) => f(dims, () => (rnd() < 0.15 ? 0.6 + 0.4 * rnd() : 0.05 * rnd()));
  const N = 23, n = 31;
  const cases = {
    det: { x: ink([1, 1, 192, 256]) },
    rec: { x: ink([3, 1, 96, 144]), widths: { dtype: "i64", dims: [3], data: Float64Array.from([144, 97, 40]) } },
    orient: { x: ink([1, 1, 768, 768]) },
    order: { feats: f([1, N, 16]), mask: { dtype: "bool", dims: [1, N], data: new Uint8Array(N).fill(1) }, thumbs: ink([1, N, 1, 12, 48]), has_img: f([1, N], () => 1) },
    tsr_split: { x: ink([1, 1, 96, 160]) },
    tsr_rel: { feat: f([1, n, 41]), box: f([1, n, 4], () => 10 * rnd()), wid: { dtype: "i64", dims: [1, n], data: Float64Array.from({ length: n }, () => Math.floor(rnd() * 4000)) } },
  };
  const rep = [];
  for (const m of models) {
    const bytes = new Uint8Array(await (await fetch(`/web/models/${m}.onnx`)).arrayBuffer());
    const g = Graph.fromBytes(bytes);
    const ref = g.run(cases[m]);
    const r = new GpuGraph(gpu, g, { uploadFeeds: false }); // as the page runs it
    let mine;
    try { mine = await r.run(cases[m]); } catch (e) { rep.push(`${m}: ERROR ${e.message}\n${e.stack}`); continue; }
    const t0 = performance.now();
    await r.run(cases[m]);
    const ms = performance.now() - t0;
    const lines = [];
    for (const k of g.outputs) {
      const a = mine[k].data, b = ref[k].data;
      let md = 0, mx = 0, same = 0;
      for (let i = 0; i < b.length; i++) { const d = Math.abs(a[i] - b[i]); if (!(d <= md)) md = d; mx = Math.max(mx, Math.abs(b[i])); same += a[i] === b[i]; }
      lines.push(`${k} [${mine[k].dims}] vs [${ref[k].dims}] maxdiff ${md.toExponential(2)} (|ref| ${mx.toFixed(2)}) exact ${same}/${b.length}`);
    }
    rep.push(`${m}: warm ${ms.toFixed(0)} ms, ${JSON.stringify(r.stats)}\n  ` + lines.join("\n  "));
  }
  return rep.join("\n");
}, models);
console.log(out);
await close();
