// Finds a rider's 26 joints in a picture with RTMPose-m (OpenMMLab, Apache-2.0), on the GPU through webgpu-kit,
// or on the processor through ONNX Runtime where the browser has no WebGPU.
//
// The model looks at one upright 192x256 crop around the person. There is no separate person detector: the first
// crop is the whole picture, and each next crop is the box around the joints just found.
import { Graph } from "../webgpu-kit/onnx/graph.js";
import { GpuGraph } from "../webgpu-kit/onnx/gpu.js";

const HOST = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/bike-fit/", FILE = "rtmpose-m-halpe26-256x192-fp16.onnx", BYTES = 27861446;
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/";
const W = 192, H = 256, JOINTS = 26, MEAN = [123.675, 116.28, 103.53], SD = [58.395, 57.12, 57.375], GOOD = .3, ENOUGH = 10;

const STALL = 15000;      // a download that brings nothing for so long (ms) is dropped and started again
async function download(url, onProgress) {
  const c = new AbortController(); let timer; const wait = () => { clearTimeout(timer); timer = setTimeout(() => c.abort(new Error("The model download stopped. Check the connection and try again.")), STALL); };
  try {
    wait(); const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(`The model did not download (${r.status}).`);
    const out = new Uint8Array(BYTES), reader = r.body.getReader(); let n = 0;
    for (;;) { wait(); const { done, value } = await reader.read(); if (done) break; if (n + value.length > BYTES) throw new Error("The model file is not the expected one."); out.set(value, n); n += value.length; onProgress(n / BYTES); }
    if (n !== BYTES) throw new Error("The model download was cut short.");
    return out;
  } finally { clearTimeout(timer); }
}
/** The model file, from the browser's cache after the first visit. onProgress gets 0..1. */
export async function fetchModel(onProgress = () => {}, base = HOST) {
  const url = base + FILE, store = await globalThis.caches?.open("bike-fit-model").catch(() => null);
  const kept = await store?.match(url).catch(() => null); if (kept) { const b = new Uint8Array(await kept.arrayBuffer()); if (b.length === BYTES) { onProgress(1); return b; } }
  let out; for (let left = 2; !out; left--) try { out = await download(url, onProgress); } catch (e) { if (!left) throw e; }
  await store?.put(url, new Response(out, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
  return out;
}

async function onGpu(bytes) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }); if (!adapter) return null;
  const device = await adapter.requestDevice(), g = new GpuGraph(device, Graph.fromBytes(bytes)); let lost = null; device.lost.then((i) => { lost = i.message || i.reason || "unknown"; });
  return { kind: "webgpu", async run(data) { if (lost) throw new Error("The graphics processor stopped: " + lost); const o = await g.run({ input: { dtype: "f32", dims: [1, 3, H, W], data } }); return [o.simcc_x.data, o.simcc_y.data]; } };
}
async function onCpu(bytes) {
  const ort = await import(ORT + "ort.wasm.min.mjs"); ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  return { kind: "wasm", async run(data) { const o = await s.run({ input: new ort.Tensor("float32", data, [1, 3, H, W]) }); return [o.simcc_x.data, o.simcc_y.data]; } };
}

// The model answers with one row of scores per joint along x and one along y, two bins to a pixel. The position is
// the centre of mass of the scores around the highest one, which is steadier than the highest bin alone.
function peak(v, from, n) {
  let j = 0; for (let i = 1; i < n; i++) if (v[from + i] > v[from + j]) j = i;
  let s = 0, m = 0; for (let i = Math.max(0, j - 2); i <= Math.min(n - 1, j + 2); i++) { const w = Math.max(0, v[from + i]) ** 2; s += w; m += w * i; }
  return [s > 0 ? m / s : j, v[from + j]];
}

export class Pose {
  constructor(engine) { this.engine = engine; this.kind = engine.kind; this.box = null; this.ms = 0; this.queue = Promise.resolve(); this.c = Object.assign(document.createElement("canvas"), { width: W, height: H }); this.x = this.c.getContext("2d", { willReadFrequently: true }); this.x.imageSmoothingQuality = "high"; this.input = new Float32Array(3 * W * H); }
  static async load(bytes, { force = null, log = () => {} } = {}) {
    let e = null;
    if (force !== "wasm") try { e = await onGpu(bytes); if (e) await e.run(new Float32Array(3 * W * H)); } catch (err) { log("no gpu engine", { error: String(err).slice(0, 300) }); e = null; }
    if (!e) { if (force === "webgpu") throw new Error("No WebGPU here."); e = await onCpu(bytes); await e.run(new Float32Array(3 * W * H)); }
    return new Pose(e);
  }
  reset() { this.box = null; }
  /** One look at the box: the joints as [x, y, score] in the source's pixels. */
  async look(src, w, h, box) {
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2; let bw = (box[2] - box[0]) * 1.25, bh = (box[3] - box[1]) * 1.25; if (bw > bh * W / H) bh = bw * H / W; else bw = bh * W / H;
    const k = W / bw, x0 = cx - bw / 2, y0 = cy - bh / 2, { x: c, input } = this;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); c.drawImage(src, 0, 0, w, h);
    const p = c.getImageData(0, 0, W, H).data, n = W * H; for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) input[a * n + i] = (p[i * 4 + a] - MEAN[a]) / SD[a];
    const t = performance.now(), [sx, sy] = await this.engine.run(input); this.ms = this.ms ? this.ms * .9 + (performance.now() - t) * .1 : performance.now() - t;
    return Array.from({ length: JOINTS }, (_, j) => { const [px, a] = peak(sx, j * W * 2, W * 2), [py, b] = peak(sy, j * H * 2, H * 2); return [px / 2 / k + x0, py / 2 / k + y0, Math.min(a, b)]; });
  }
  /** The joints in the next picture of a video, or null where there is nobody. src: anything drawImage takes, w x h pixels. */
  track(src, w, h) { return (this.queue = this.queue.catch(() => {}).then(() => this.find(src, w, h))); }      // one picture at a time, whoever asks
  async find(src, w, h) {
    let k = null; for (let pass = this.box ? 2 : 0; pass < 3; pass++) {
      k = await this.look(src, w, h, this.box || [0, 0, w, h]); const g = k.filter((p) => p[2] > GOOD);
      this.box = g.length > ENOUGH ? [Math.min(...g.map((p) => p[0])), Math.min(...g.map((p) => p[1])), Math.max(...g.map((p) => p[0])), Math.max(...g.map((p) => p[1]))] : null;
      if (!this.box) return null;
    }
    return k;
  }
}
