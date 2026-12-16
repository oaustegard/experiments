// Module worker that owns the GPU and the engine, so the page stays responsive while the model loads and runs.
// Messages in:  { op: "load" }  { op: "selftest" }
// Messages out: { ev: "log", msg }  { ev: "progress", stage, got, total }  { ev: "ready", ... }  { ev: "selftest", ... }
//               { ev: "error", op, msg, stack }
import { initGpu } from "./gpu.js";
import { Engine } from "./engine.js";
import { safetensorsSource } from "./source.js";
import { loadModel } from "./model.js";

const post = (m) => self.postMessage(m);
const log = (msg) => post({ ev: "log", msg });
const quiet = (msg) => post({ ev: "log", msg, quiet: true });   // agent log only, not the page
let eng = null, gpu = null;

async function load() {
  if (eng) return { cached: true };
  const t0 = performance.now();
  gpu ??= await initGpu({ log });   // first, so a GPU without int8 dot products fails before the 405 MB download
  const { bytes, config, fromCache } = await loadModel({ onProgress: (got, total, cached) => post({ ev: "progress", stage: cached ? "cache" : "download", got, total }), log });
  const tDownload = performance.now() - t0;
  post({ ev: "progress", stage: "upload", got: 0, total: 1 });
  eng = await Engine.create(gpu, { wgsl: new URL("wgsl/", import.meta.url).href, source: safetensorsSource(bytes, config), maxRows: 256, log: quiet });
  if (gpu.errors.length) throw new Error(`GPU errors while creating the engine: ${gpu.errors.map((e) => e.msg).join("; ")}`);
  const ai = gpu.adapter.info;
  return {
    fromCache, ms_model: Math.round(tDownload), ms_total: Math.round(performance.now() - t0),
    adapter: ai ? { vendor: ai.vendor, arch: ai.architecture, desc: ai.description } : null,
  };
}

// End-to-end check: 64 tokens of golden scenario C through all 13 layers and the head, one token per step; the
// coding bounds of the next token after each step must equal the reference's bit for bit.
async function selftest() {
  if (!eng) throw new Error("load the model first");
  const fx = await (await fetch(new URL("selftest.json", import.meta.url))).json();
  const c = eng.newRCache(1, fx.S, fx.E);
  let mismatches = 0, first = null;
  const t0 = performance.now();
  try {
    for (let t = 0; t < fx.tok.length; t++) {
      await eng.stepRows([fx.tok[t]], [0], [t], c);
      const b = await eng.headCdf([fx.key[t]], 1, { fresh: true, R: 1 });
      for (let q = 1; q < 3; q++) {
        const want = fx.bounds[2 * t + q - 1];
        if (b[q] !== want) { mismatches++; first ??= { step: t, q, got: b[q], want }; }
      }
      if ((t & 7) === 7) post({ ev: "progress", stage: "selftest", got: t + 1, total: fx.tok.length });
    }
  } finally {
    for (const L of c.layers) { L.K.destroy(); L.V.destroy(); L.kpos.destroy(); }
    c.S8.destroy(); c.P.destroy();
  }
  const ms = performance.now() - t0;
  const gpuErrors = gpu.errors.map((e) => `${e.kind}: ${e.msg}`);
  return { pass: mismatches === 0 && !gpuErrors.length, steps: fx.tok.length, mismatches, first, gpuErrors,
    ms: Math.round(ms), ms_per_step: +(ms / fx.tok.length).toFixed(2) };
}

const ops = { load, selftest };
self.onmessage = async ({ data }) => {
  const fn = ops[data.op];
  if (!fn) return post({ ev: "error", op: data.op, msg: `unknown op ${data.op}` });
  try { post({ ev: data.op === "load" ? "ready" : data.op, ...(await fn(data)) }); }
  catch (e) { post({ ev: "error", op: data.op, msg: e.message, stack: e.stack }); }
};
