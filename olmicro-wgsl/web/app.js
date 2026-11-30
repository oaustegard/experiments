// Text completion with Olmicro 275M Base on the WGSL engine (olmicro.js). Weights: manifest.parts (R2) or ?weights=<url of one .bin>.
import { OlmicroEngine, partsSource, MAX_CTX } from "./olmicro.js";
import { loadTokenizer } from "./tokenizer.js";

const BUILD = "2026-11-30-a";   // keep equal to build.json
const relay = window.Relay?.start?.({ page: "olmicro-wgsl", build: BUILD }) ?? null;
const log = (m, a) => { try { relay?.log?.(m, a); } catch {} };
const $ = (id) => document.getElementById(id);
const TOK_BASE = "https://huggingface.co/allenai/olmicro-275m-base/resolve/main/";
const CACHE = "olmicro-wgsl-weights-v1";
const EXAMPLES = [
  "The capital of France is",
  "Once upon a time, in a small village by the sea,",
  "def fibonacci(n):\n    \"\"\"Return the n-th Fibonacci number.\"\"\"\n",
  "The three main differences between a virus and a bacterium are",
];

fetch("build.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (b?.build && b.build !== BUILD) location.reload();
}).catch(() => {});

function status(s, err) {
  $("status").textContent = s; $("status").className = err ? "err" : "";
  try { err ? relay?.error?.(s) : null; } catch {}
}
async function openCache() { try { return await caches.open(CACHE); } catch { return null; } }
async function cachedFetch(cache, url) {
  const hit = cache && await cache.match(url).catch(() => null);
  if (hit) return { res: hit, cached: true };
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weights: HTTP ${res.status}`);
  if (!cache) return { res, cached: false };
  const [a, b] = res.body.tee();
  cache.put(url, new Response(b, { headers: res.headers })).catch(() => {});
  return { res: new Response(a, { headers: res.headers }), cached: false };
}

function sample(logits, prev, { temperature, topK, repPenalty }) {
  const l = logits;
  for (const id of new Set(prev)) l[id] = l[id] > 0 ? l[id] / repPenalty : l[id] * repPenalty;
  let mx = -Infinity, arg = 0;
  for (let i = 0; i < l.length; i++) if (l[i] > mx) { mx = l[i]; arg = i; }
  if (temperature <= 0) return arg;
  let cut = -Infinity;
  if (topK > 0) {
    const near = [];
    for (let i = 0; i < l.length; i++) if (l[i] >= mx - 30 * temperature) near.push(l[i]);
    near.sort((a, b) => b - a);
    cut = near[Math.min(topK, near.length) - 1];
  }
  const keep = [], w = [];
  let sum = 0;
  for (let i = 0; i < l.length; i++) if (l[i] >= cut) { const e = Math.exp((l[i] - mx) / temperature); keep.push(i); w.push(e); sum += e; }
  let r = Math.random() * sum;
  for (let j = 0; j < keep.length; j++) { r -= w[j]; if (r <= 0) return keep[j]; }
  return arg;
}

let eng = null, tok = null, abort = null, lost = null;

async function load() {
  if (!navigator.gpu) throw new Error("This browser has no WebGPU, which the model needs. Try a recent Chrome, Edge or Safari on a device with a GPU.");
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("No WebGPU adapter found. The GPU may be blocked or unsupported in this browser.");
  const info = adapter.info ?? {};
  const device = await adapter.requestDevice();   // default limits: the largest buffer is 35 MiB
  device.lost.then((i) => { lost = i.message || "GPU device lost"; status(lost, true); });
  const desc = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(" / ") || "unknown adapter";
  $("device").textContent = "GPU: " + desc;
  log("adapter", { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description,
    maxBufferSize: device.limits.maxBufferSize, maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize });

  const manifest = await fetch(new URL("manifest.json", import.meta.url)).then((r) => r.json());
  const localUrl = new URLSearchParams(location.search).get("weights");
  const total = localUrl ? manifest.file_bytes : manifest.parts?.reduce((s, p) => s + p.size, 0);
  if (!localUrl && !manifest.parts?.length) throw new Error("The weights are not published yet (manifest has no parts).");
  const tokP = loadTokenizer(TOK_BASE);
  tokP.catch(() => {});
  try { await navigator.storage?.persist?.(); } catch {}
  const cache = await openCache();
  const mb = (b) => (b / 1e6).toFixed(0);
  $("bar").hidden = false;
  const t0 = performance.now();
  log("load start", { totalMB: total ? +(total / 1e6).toFixed(1) : null, source: localUrl ? "local" : "parts" });
  let hits = 0, nparts = 1;
  const onProgress = (loaded, tot) => {
    const t = tot || total;
    if (typeof loaded === "number" && t) { $("bar").max = t; $("bar").value = loaded; status(`Loading weights: ${mb(loaded)} of ${mb(t)} MB`); }
  };
  if (localUrl) {
    const r = await cachedFetch(null, localUrl);
    eng = await OlmicroEngine.create(device, manifest, localUrl, { source: r.res, onProgress });
  } else {
    nparts = manifest.parts.length;
    const src = partsSource(manifest.parts, async (u) => { const r = await cachedFetch(cache, u); hits += r.cached; return r.res; });
    eng = await OlmicroEngine.create(device, manifest, null, { source: src, onProgress });
  }
  tok = await tokP;
  const secs = (performance.now() - t0) / 1000;
  $("bar").hidden = true;
  log("load end", { seconds: +secs.toFixed(1), MB: total ? +(total / 1e6).toFixed(1) : null, cachedParts: hits, parts: nparts });
  status(`Ready (loaded in ${secs.toFixed(1)} s${hits === nparts && !localUrl ? ", from cache" : ""}).`);
}

async function generate() {
  if (lost) { status(lost, true); return; }
  const text = $("prompt").value;
  const maxTokens = Math.max(1, Math.floor(+$("max").value || 128));
  const s = { temperature: +$("temp").value, topK: Math.floor(+$("topk").value) || 0, repPenalty: +$("rep").value || 1 };
  abort = new AbortController();
  $("go").disabled = true; $("stop").disabled = false;
  $("stats").textContent = "";
  const outEl = $("out");
  outEl.textContent = "";
  const pre = document.createElement("span"); pre.className = "p"; pre.textContent = text;
  const gen = document.createElement("span");
  outEl.append(pre, gen);
  try {
    const ids = tok.encode(text);
    if (!ids.length) throw new Error("Write a prompt first.");
    if (ids.length + maxTokens > MAX_CTX) throw new Error(`Prompt plus new tokens must fit in ${MAX_CTX} tokens (prompt is ${ids.length}).`);
    status("Generating...");
    const out = [];
    const t0 = performance.now();
    eng.reset();
    let logits = await eng.forward(ids);
    const tFirst = performance.now();
    const prefillMs = tFirst - t0;
    $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms (${ids.length} tokens)`;
    let shown = "", reason = "max tokens";
    while (out.length < maxTokens) {
      if (abort.signal.aborted) { reason = "stopped"; break; }
      const next = sample(logits, out, s);
      if (next === tok.eosId) { reason = "eos"; break; }
      out.push(next);
      const t = tok.decode(out);
      if (t !== shown) { shown = t; gen.textContent = t; }
      logits = await eng.forward([next]);
      if (out.length > 1) $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms, decode ${((out.length - 1) / ((performance.now() - tFirst) / 1000)).toFixed(1)} tokens/s`;
    }
    const tps = out.length > 1 ? (out.length - 1) / ((performance.now() - tFirst) / 1000) : null;
    $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms (${ids.length} tokens)` + (tps ? `, decode ${tps.toFixed(1)} tokens/s` : "") + `, ${out.length} new tokens, ${reason}`;
    log("generation", { promptTokens: ids.length, newTokens: out.length, prefillMs: Math.round(prefillMs), tokensPerSec: tps && +tps.toFixed(2), reason, ...s });
    status("Ready.");
  } catch (e) {
    status(e.message || String(e), true);
    log("generate error", { message: String(e?.message || e) });
  } finally {
    $("go").disabled = false; $("stop").disabled = true; abort = null;
  }
}

for (const ex of EXAMPLES) {
  const b = document.createElement("button");
  b.textContent = ex.split("\n")[0].slice(0, 30) + (ex.length > 30 || ex.includes("\n") ? "..." : "");
  b.title = ex;
  b.onclick = () => { $("prompt").value = ex; };
  $("examples").append(b);
}
$("go").onclick = generate;
$("stop").onclick = () => abort?.abort();

load().then(() => { $("go").disabled = false; }).catch((e) => {
  status(e.message || String(e), true);
  log("load error", { message: String(e?.message || e) });
});
