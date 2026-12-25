// Bench and parity check for the WGSL engine against onnxruntime-web (WebGPU and wasm) on the same
// model file. Query token ids and their onnxruntime CPU vectors come from queries.json (run/ref.py),
// so tokenization is out of the measurement. Params: ?model=<dir with model_t3w.onnx[_data]>,
// &reps=N, &time=0 for parity only, &ort=0 to skip onnxruntime-web, &auto=1 to run on load (the headless check uses it).
// ?full=1 runs the full 24-layer model instead (manifest_full.json, queries_full.json), whose
// 174 MB model_q4.onnx_data comes from Hugging Face unless ?model= names another directory, and
// the comparison arm is transformers.js on WebGPU (the image-search page's full-model path).
import { Eg2Engine } from "./engine.js";

const P = new URLSearchParams(location.search);
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";
const FULL = P.get("full") === "1";
const HF_FULL = "https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/main/onnx/";
const MODEL = new URL(P.get("model") || (FULL ? (location.hostname.endsWith("austegard.com") ? HF_FULL : "../out/full/")
  : (location.hostname.endsWith("austegard.com") ? "https://austegard.com/bsky/image-search/model/ort/" : "../out/model/ort/")), location.href);
const SFX = FULL ? "_full" : "";
const HF_ID = "onnx-community/embeddinggemma-2-ONNX";
const TJS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.1"; // the image-search page's version
const REPS = +(P.get("reps") || 20);
const $ = (id) => document.getElementById(id);
const status = (t, bad = false) => { $("status").textContent = t; $("status").className = bad ? "bad" : ""; };
window.result = { phase: "idle" };

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const cos = (a, b) => { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / Math.sqrt(na * nb); };
const round = (x, n = 3) => +x.toFixed(n);

async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// Time fn() REPS times after 3 warm-up calls; returns the median and the spread.
async function time(fn) {
  for (let i = 0; i < 3; i++) await fn();
  const ms = [];
  for (let i = 0; i < REPS; i++) { const t0 = performance.now(); await fn(); ms.push(performance.now() - t0); }
  return { median: round(median(ms)), min: round(Math.min(...ms)), max: round(Math.max(...ms)) };
}

async function run() {
  $("run").disabled = true;
  const res = window.result = { phase: "loading", ua: navigator.userAgent, reps: REPS, model: MODEL.href, full: FULL };
  try {
    status("loading model, manifest and queries…");
    const [manifest, queries] = await Promise.all([
      fetch(`./manifest${SFX}.json`).then((r) => r.json()), fetch(`./queries${SFX}.json`).then((r) => r.json())]);
    const [graph, data] = await Promise.all([fetchBytes(new URL(manifest.source, MODEL)), fetchBytes(new URL(manifest.data, MODEL))]);
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no WebGPU adapter");
    const info = adapter.info || {};
    res.adapter = { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description };
    const device = await adapter.requestDevice();
    device.lost.then((l) => { res.device_lost = l.message; });
    let t0 = performance.now();
    const eng = await Eg2Engine.create(device, manifest, data, { maxTokens: 512, maxSeqs: 16 });
    res.engine_init_ms = round(performance.now() - t0, 1);
    const ids = queries.map((q) => q.ids);
    const ref = queries.map((q) => Float32Array.from(q.ort));

    status("WGSL engine: parity…");
    const single = [];
    for (const x of ids) single.push(await eng.embed([x]));
    const batch = await eng.embed(ids);
    res.wgsl = {
      cos_single: single.map((v, i) => round(cos(v, ref[i]), 7)),
      cos_batch_min: round(Math.min(...ids.map((_, i) => cos(batch.subarray(i * 768, (i + 1) * 768), ref[i]))), 7),
    };
    res.wgsl.cos_single_min = Math.min(...res.wgsl.cos_single);
    res.wgsl.ms_per_query = [];
    if (P.get("time") !== "0") {  // &time=0: parity only (the headless check of the full model)
      status("WGSL engine: timing…");
      for (const x of ids) res.wgsl.ms_per_query.push({ tokens: x.length, ...(await time(() => eng.embed([x]))) });
      res.wgsl.ms_batch12 = await time(() => eng.embed(ids));
    }

    // A comparison arm: vec(ids) -> Float32Array. A failure is recorded and the bench goes on.
    const arm = async (key, label, load) => {
      status(`${label}: loading…`);
      try {
        t0 = performance.now();
        const { vec, release } = await load();
        const r = res[key] = { init_ms: round(performance.now() - t0, 1) };
        const vs = [];
        for (const x of ids) vs.push(await vec(x));
        r.cos_single_min = round(Math.min(...vs.map((v, i) => cos(v, ref[i]))), 7);
        status(`${label}: timing…`);
        r.ms_per_query = [];
        for (const x of ids) r.ms_per_query.push({ tokens: x.length, ...(await time(() => vec(x))) });
        await release?.();
      } catch (e) {
        res[key] = { error: String(e?.message || e) };
      }
    };
    if (P.get("ort") !== "0" && FULL) {
      // onnxruntime-web 1.30 has no GatherBlockQuantized kernel for this graph's 4-bit token table;
      // transformers.js bundles its own onnxruntime build, and it is what the image-search page uses.
      await arm("tjs_webgpu", "transformers.js WebGPU", async () => {
        const T = await import(TJS);
        const config = await T.AutoConfig.from_pretrained(HF_ID);
        config.vision_config = config.audio_config = null;
        const model = await T.AutoModel.from_pretrained(HF_ID, { config, device: "webgpu", dtype: "q4" });
        const vec = async (x) => {
          const shape = [1, x.length];
          const out = await model({ input_ids: new T.Tensor("int64", BigInt64Array.from(x, BigInt), shape),
                                    attention_mask: new T.Tensor("int64", new BigInt64Array(x.length).fill(1n), shape) });
          return new Float32Array(out.sentence_embedding.data);
        };
        return { vec, release: () => model.dispose?.() };
      });
    } else if (P.get("ort") !== "0") {
      const ort = await import(ORT + "ort.webgpu.min.mjs");
      ort.env.wasm.wasmPaths = ORT;
      for (const ep of ["webgpu", "wasm"]) {
        await arm("ort_" + ep, `onnxruntime-web ${ep}`, async () => {
          const session = await ort.InferenceSession.create(graph, {
            executionProviders: [ep], logSeverityLevel: 3, externalData: [{ path: manifest.data, data }] });
          const vec = async (x) => {
            const shape = [1, x.length];
            const out = await session.run({ input_ids: new ort.Tensor("int64", BigInt64Array.from(x, BigInt), shape),
                                            attention_mask: new ort.Tensor("int64", new BigInt64Array(x.length).fill(1n), shape) });
            return new Float32Array(out.embedding.data);
          };
          return { vec, release: () => session.release() };
        });
      }
    }
    const typical = (k) => res[k]?.ms_per_query && round(median(res[k].ms_per_query.filter((q) => q.tokens <= 20).map((q) => q.median)));
    res.summary = { wgsl_ms: typical("wgsl"), ort_webgpu_ms: typical("ort_webgpu"), ort_wasm_ms: typical("ort_wasm"),
                    tjs_webgpu_ms: typical("tjs_webgpu"),
                    note: "median over the 10 queries of <= 20 tokens of each query's median ms, readback included" };
    res.phase = "done";
    status(FULL ? `done: WGSL ${res.summary.wgsl_ms} ms, transformers.js WebGPU ${res.summary.tjs_webgpu_ms ?? "–"} ms per short query`
      : `done: WGSL ${res.summary.wgsl_ms} ms, ORT-web WebGPU ${res.summary.ort_webgpu_ms ?? "–"} ms, wasm ${res.summary.ort_wasm_ms ?? "–"} ms per short query`);
    render(res);
  } catch (e) {
    res.phase = "error";
    res.error = String(e?.stack || e);
    status(String(e?.message || e), true);
  }
  $("json").textContent = JSON.stringify(res, null, 1);
  $("copy").disabled = false;
  $("run").disabled = false;
}

function render(res) {
  const arms = FULL ? [["tjs_webgpu", "transformers.js WebGPU ms"]] : [["ort_webgpu", "ORT WebGPU ms"], ["ort_wasm", "ORT wasm ms"]];
  const rows = [["query tokens", "WGSL ms", ...arms.map((a) => a[1])]];
  res.wgsl.ms_per_query.forEach((q, i) => rows.push([q.tokens, q.median, ...arms.map(([k]) => res[k]?.ms_per_query?.[i].median ?? "–")]));
  rows.push(["cos to CPU (min)", res.wgsl.cos_single_min, ...arms.map(([k]) => res[k]?.cos_single_min ?? res[k]?.error ?? "–")]);
  $("table").replaceChildren(...rows.map((r, i) => {
    const tr = document.createElement("tr");
    tr.append(...r.map((c) => Object.assign(document.createElement(i ? "td" : "th"), { textContent: c })));
    return tr;
  }));
}

$("run").onclick = run;
$("copy").onclick = () => navigator.clipboard.writeText($("json").textContent);
if (P.get("auto") === "1") run();
