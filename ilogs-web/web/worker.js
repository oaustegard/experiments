// Module worker that owns the GPU and the engine, so the page stays responsive while the model loads and runs.
// Messages in:  { op: "load" }  { op: "selftest" }  { op: "unzip", bytes: Uint8Array (transferred), decode? }
// Messages out: { ev: "up" } once, when this worker can take messages; then
//               { ev: "log", msg }  { ev: "progress", stage, got, total }  { ev: "ready", ... }  { ev: "selftest", ... }
//               { ev: "unzip", out: Uint8Array (transferred), ms, stats }  { ev: "error", op, name, msg, stack }
import { initGpu } from "./gpu.js";
import { Engine } from "./engine.js";
import { safetensorsSource } from "./source.js";
import { loadModel, loadCodecFiles } from "./model.js";
import { buildDetokTable } from "./codec/detok.js";
import { parseNpy } from "./codec/npy.js";
import { unzip } from "./codec/unzip.js";

const post = (m, transfer) => self.postMessage(m, transfer ?? []);
const log = (msg) => post({ ev: "log", msg });
const quiet = (msg) => post({ ev: "log", msg, quiet: true });   // agent log only, not the page
let eng = null, gpu = null, codec = null;

// The decode schedule: D drafts per stream, G slot groups of `slots` streams each (web/codec/decode.js). The bytes do not
// depend on it. Each slot holds about 4.8 MB of attention cache, and the widest layer's cache is one buffer of
// slots x 1 MB, which must fit the device's storage binding limit.
function decodePlan(over = {}) {
  const lim = Math.min(gpu.device.limits.maxStorageBufferBindingSize, gpu.device.limits.maxBufferSize);
  const perSlot = 8 * (eng.model.sinks + Math.max(...eng.model.windows.map((w) => w ?? 0)) + 3) * 128;
  const D = over.D ?? 3, G = over.G ?? 2;
  const slots = Math.max(1, Math.min(over.slots ?? 32, Math.floor(lim / perSlot / G), Math.floor(eng.maxRows / (D + 1))));
  return { D, G, slots };
}

async function load() {
  if (eng) return { cached: true };
  const t0 = performance.now();
  gpu ??= await initGpu({ log });   // first, so a GPU without int8 dot products fails before the 405 MB download
  const { bytes, config, fromCache } = await loadModel({ onProgress: (got, total, cached) => post({ ev: "progress", stage: cached ? "cache" : "download", got, total }), log });
  const tDownload = performance.now() - t0;
  post({ ev: "progress", stage: "upload", got: 0, total: 1 });
  eng = await Engine.create(gpu, { wgsl: new URL("wgsl/", import.meta.url).href, source: safetensorsSource(bytes, config), maxRows: 256, log: quiet });
  if (gpu.errors.length) throw new Error(`GPU errors while creating the engine: ${gpu.errors.map((e) => e.msg).join("; ")}`);
  const f = await loadCodecFiles({ log });
  const dec = new TextDecoder();
  codec = { detok: buildDetokTable(JSON.parse(dec.decode(f.tokenizer)), JSON.parse(dec.decode(f.tokenizerConfig))),
    pairs: Int32Array.from(parseNpy(f.pairs).data, Number) };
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
  eng.setVocab(null);   // the fixture's head: every id (a decompression leaves its archive's packed vocabulary)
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
    eng.freeRCache(c);
  }
  const ms = performance.now() - t0;
  const gpuErrors = gpu.errors.map((e) => `${e.kind}: ${e.msg}`);
  return { pass: mismatches === 0 && !gpuErrors.length, steps: fx.tok.length, mismatches, first, gpuErrors,
    ms: Math.round(ms), ms_per_step: +(ms / fx.tok.length).toFixed(2) };
}

// An ilogs file to its bytes on this GPU (web/codec/unzip.js). Progress counts the decoded events of the frame.
async function unzipOp({ bytes, decode }) {
  if (!eng) throw new Error("load the model first");
  const plan = decodePlan(decode);
  const lines = [];
  const err0 = gpu.errors.length;
  let last = 0;
  const t0 = performance.now();
  const out = await unzip(bytes, {
    engine: eng, detok: codec.detok, pairs: codec.pairs, decode: plan,
    log: (m) => { lines.push(m); log(m); },
    onProgress: ({ events, total }) => {
      const now = performance.now();
      if (now - last > 200 || events === total) { last = now; post({ ev: "progress", stage: "decode", got: events, total }); }
    },
  });
  const ms = performance.now() - t0;
  const gpuErrors = gpu.errors.slice(err0).map((e) => `${e.kind}: ${e.msg}`);
  if (gpuErrors.length) throw new Error(`GPU errors while decoding: ${gpuErrors.join("; ")}`);
  const steps = lines.map((l) => /^decode: (\d+) steps, (\d+) rows, (\d+) drafts accepted/.exec(l)).filter(Boolean);
  const events = lines.map((l) => /^decode: \d+ segment\(s\), (\d+) events/.exec(l)).filter(Boolean);
  const sum = (a, k) => a.reduce((s, m) => s + Number(m[k]), 0);
  return { out, transfer: [out.buffer], ms: Math.round(ms), bytesIn: bytes.length, plan,
    stats: { events: sum(events, 1), steps: sum(steps, 1), rows: sum(steps, 2), accepted: sum(steps, 3) } };
}

const ops = { load, selftest, unzip: unzipOp };
let queue = Promise.resolve();   // one op at a time: the ops share the engine, its vocabulary and the GPU
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    const fn = ops[data.op];
    if (!fn) return post({ ev: "error", op: data.op, msg: `unknown op ${data.op}` });
    try {
      const { transfer, ...r } = await fn(data);
      post({ ev: data.op === "load" ? "ready" : data.op, ...r }, transfer);
    } catch (e) { post({ ev: "error", op: data.op, name: e.constructor?.name ?? e.name, msg: e.message, stack: e.stack }); }
  });
};
// A message the page posts while this module's imports are still loading is dropped (Chromium dispatches it before
// onmessage exists), so the page waits for this before it posts anything.
post({ ev: "up" });
