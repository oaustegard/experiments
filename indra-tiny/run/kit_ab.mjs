// webgpu-kit's ONNX executor (vendored in web/webgpu-kit/onnx/) against the page's own executor as it
// was before the move (web/onnx.js, graph.js, wgsl.js at a git ref), on each model with the inputs of
// check_gpu.mjs, in headless Chromium on SwiftShader. Both CPU executors and both GPU executors must
// give the same bits: the move changed no output.
//   node run/kit_ab.mjs [--ref c772330] [--kit web/webgpu-kit] [model ...]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { open, ROOT } from "./serve.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const ref = opt("--ref", "c772330"), kit = path.resolve(ROOT, opt("--kit", "web/webgpu-kit"));
const models = args.length ? args : ["det", "rec", "orient", "order", "tsr_split", "tsr_rel"];

const old = fs.mkdtempSync(path.join(os.tmpdir(), "kit-ab-"));
for (const f of ["onnx.js", "graph.js", "wgsl.js"])
  fs.writeFileSync(path.join(old, f), execFileSync("git", ["-C", ROOT, "show", `${ref}:indra-tiny/web/${f}`]));

const { page, close } = await open({ extraRoots: { "/old/": old, "/kit/": kit } });
const out = await page.evaluate(async (models) => {
  const O = { ...(await import("/old/graph.js")), ...(await import("/old/wgsl.js")) };
  const K = { ...(await import("/kit/onnx/graph.js")), ...(await import("/kit/onnx/gpu.js")) };
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  device.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
  const inputs = () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const f = (dims, g = rnd) => ({ dtype: "f32", dims, data: Float32Array.from({ length: dims.reduce((a, b) => a * b, 1) }, g) });
    const ink = (dims) => f(dims, () => (rnd() < 0.15 ? 0.6 + 0.4 * rnd() : 0.05 * rnd()));
    const N = 23, n = 31;
    return {
      det: { x: ink([1, 1, 192, 256]) },
      rec: { x: ink([3, 1, 96, 144]), widths: { dtype: "i64", dims: [3], data: Float64Array.from([144, 97, 40]) } },
      orient: { x: ink([1, 1, 768, 768]) },
      order: { feats: f([1, N, 16]), mask: { dtype: "bool", dims: [1, N], data: new Uint8Array(N).fill(1) }, thumbs: ink([1, N, 1, 12, 48]), has_img: f([1, N], () => 1) },
      tsr_split: { x: ink([1, 1, 96, 160]) },
      tsr_rel: { feat: f([1, n, 41]), box: f([1, n, 4], () => 10 * rnd()), wid: { dtype: "i64", dims: [1, n], data: Float64Array.from({ length: n }, () => Math.floor(rnd() * 4000)) } },
    };
  };
  const cases = inputs();
  const diff = (a, b) => {
    let md = 0, same = 0;
    for (let i = 0; i < b.data.length; i++) { const d = Math.abs(Number(a.data[i]) - Number(b.data[i])); if (!(d <= md)) md = d; same += Object.is(Number(a.data[i]), Number(b.data[i])); }
    return { md, same, n: b.data.length, dims: a.dims.join() === b.dims.join() };
  };
  const rep = [];
  let allSame = true;
  for (const m of models) {
    const bytes = new Uint8Array(await (await fetch(`/web/models/${m}.onnx`)).arrayBuffer());
    const go = O.Graph.fromBytes(bytes), gk = K.Graph.fromBytes(bytes);
    const co = go.run(cases[m]), ck = gk.run(cases[m]);
    const ro = new O.GpuGraph(new O.Gpu(device), go), rk = new K.GpuGraph(new K.Gpu(device), gk, { uploadFeeds: false });
    const uo = await ro.run(cases[m]), uk = await rk.run(cases[m]);
    const lines = go.outputs.map((k) => {
      const c = diff(ck[k], co[k]), g = diff(uk[k], uo[k]);
      if (c.md !== 0 || g.md !== 0 || c.same !== c.n || g.same !== g.n || !c.dims || !g.dims) allSame = false;
      return `${k}: cpu ${c.same}/${c.n} identical (max diff ${c.md}), gpu ${g.same}/${g.n} identical (max diff ${g.md})`;
    });
    rep.push(`${m}: gpu stats old ${JSON.stringify(ro.stats)} kit ${JSON.stringify(rk.stats)}\n  ${lines.join("\n  ")}`);
  }
  return { text: rep.join("\n"), allSame };
}, models);
console.log(out.text);
console.log(out.allSame ? "kit executor = page executor, bit for bit, on every output" : "DIFFERENT");
await close();
fs.rmSync(old, { recursive: true });
process.exit(out.allSame ? 0 : 1);
