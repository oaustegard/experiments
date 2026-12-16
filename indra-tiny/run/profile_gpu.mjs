// Time per op kind of one model run on the GPU: node run/profile_gpu.mjs rec [B W]
import { open } from "./serve.mjs";
const [m = "rec", B = "16", W = "400"] = process.argv.slice(2);
const { page, close } = await open();
console.log(await page.evaluate(async ([m, B, W]) => {
  const { Graph } = await import("/web/webgpu-kit/onnx/graph.js");
  const { GpuGraph, Gpu } = await import("/web/webgpu-kit/onnx/gpu.js");
  const device = await (await navigator.gpu.requestAdapter()).requestDevice();
  const g = Graph.fromBytes(new Uint8Array(await (await fetch(`/web/models/${m}.onnx`)).arrayBuffer()));
  const gg = new GpuGraph(new Gpu(device), g, { uploadFeeds: false });
  const ink = (dims) => ({ dtype: "f32", dims, data: Float32Array.from({ length: dims.reduce((a, b) => a * b) }, () => (Math.random() < 0.15 ? 0.8 : 0.02)) });
  const feeds = m === "rec" ? { x: ink([B, 1, 96, W]), widths: { dtype: "i64", dims: [B], data: new Float64Array(B).fill(W) } }
    : m === "det" ? { x: ink([1, 1, W, W]) } : { x: ink([1, 1, 768, 768]) };
  await gg.run(feeds);
  gg.profile = {};
  const t0 = performance.now();
  await gg.run(feeds);
  const tot = performance.now() - t0;
  const rows = Object.entries(gg.profile).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${v.toFixed(0).padStart(7)} ms  ${k}`);
  return `total ${tot.toFixed(0)} ms\n` + rows.join("\n");
}, [m, +B, +W]));
await close();
