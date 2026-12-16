// The CPU graph runner (web/webgpu-kit/onnx/graph.js) against onnxruntime-node on each model, random inputs.
//   NODE_PATH=<dir with onnxruntime-node> node run/check_cpu.mjs [model ...]
import fs from "node:fs";
import { createRequire } from "node:module";
import { Graph } from "../web/webgpu-kit/onnx/graph.js";
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + "/" : import.meta.url);
const ort = require("onnxruntime-node");
const dir = new URL("../web/models/", import.meta.url).pathname;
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
const toOrt = (t) => t.dtype === "i64" ? new ort.Tensor("int64", BigInt64Array.from(Array.from(t.data, (v) => BigInt(v))), t.dims)
  : t.dtype === "bool" ? new ort.Tensor("bool", t.data, t.dims) : new ort.Tensor("float32", t.data, t.dims);
for (const m of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(cases)) {
  const bytes = fs.readFileSync(dir + m + ".onnx");
  const t0 = performance.now();
  const g = Graph.fromBytes(bytes);
  const t1 = performance.now();
  const mine = g.run(cases[m]);
  const t2 = performance.now();
  const s = await ort.InferenceSession.create(bytes);
  const ref = await s.run(Object.fromEntries(Object.entries(cases[m]).map(([k, v]) => [k, toOrt(v)])));
  const rep = [];
  for (const k of g.outputs) {
    const a = mine[k].data, b = ref[k].data;
    let md = 0, mx = 0, same = 0;
    for (let i = 0; i < b.length; i++) { const d = Math.abs(Number(a[i]) - Number(b[i])); md = Math.max(md, d); mx = Math.max(mx, Math.abs(Number(b[i]))); same += Number(a[i]) === Number(b[i]); }
    rep.push(`${k} [${mine[k].dims}] vs [${ref[k].dims}] maxdiff ${md.toExponential(2)} (max |ref| ${mx.toFixed(2)}) exact ${same}/${b.length}`);
  }
  console.log(`${m}: load ${(t1 - t0).toFixed(0)} ms, run ${(t2 - t1).toFixed(0)} ms, ${g.nodes.length} nodes left of the file's\n  ` + rep.join("\n  "));
}
