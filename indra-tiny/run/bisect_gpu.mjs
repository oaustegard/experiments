// First node whose GPU output differs from the CPU's: node run/bisect_gpu.mjs MODEL
import { open } from "./serve.mjs";
const m = process.argv[2];
const { page, close } = await open();
console.log(await page.evaluate(async (m) => {
  const { Graph } = await import("/web/webgpu-kit/onnx/graph.js");
  const { GpuGraph, Gpu } = await import("/web/webgpu-kit/onnx/gpu.js");
  const device = await (await navigator.gpu.requestAdapter()).requestDevice();
  let seed = 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const x = { dtype: "f32", dims: [1, 1, 96, 128], data: Float32Array.from({ length: 96 * 128 }, () => (rnd() < 0.15 ? 0.8 : 0.02)) };
  const g = Graph.fromBytes(new Uint8Array(await (await fetch(`/web/models/${m}.onnx`)).arrayBuffer()));
  const names = g.nodes.flatMap((n) => n.outputs);
  const ref = g.run({ x }, names);
  const mine = await new GpuGraph(new Gpu(device), g, { uploadFeeds: false }).run({ x }, names);
  for (const n of g.nodes) for (const o of n.outputs) {
    const a = mine[o], b = ref[o];
    if (!a || !b) continue;
    let md = 0;
    for (let i = 0; i < b.data.length; i++) md = Math.max(md, Math.abs(Number(a.data[i]) - Number(b.data[i])));
    if (md > 1e-3 || String(a.dims) !== String(b.dims)) return `${n.op} ${o} dims ${a.dims} vs ${b.dims} maxdiff ${md} attrs ${JSON.stringify(n.attrs)} inputs ${n.inputs.map((i) => i + ":" + (ref[i] ?? g.consts.get(i) ?? {}).dims).join(" ")}`;
  }
  return "no difference";
}, m));
await close();
