// Text completion and few-shot Q&A with Olmicro 275M Base, and multi-turn Chat with the SFT model, on the WGSL engine (olmicro.js). Settings live in the query string (see syncQS). Weights: manifest.parts (R2) or ?weights=<url of one .bin> (base) / ?sftweights= (chat). One pack is on the GPU at a time.
import { OlmicroEngine, partsSource, MAX_CTX } from "./olmicro.js";
import { loadTokenizer } from "./tokenizer.js";

const BUILD = "2026-12-25-b";   // keep equal to build.json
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
const QA_EXAMPLES = ["What is the capital of France?", "Why is the sky blue?", "How many legs does a spider have?", "Who wrote Romeo and Juliet?"];
// rep 1.2 in text mode: loops at 1,000 tokens 36% -> 4% (results/loops.json); Q&A looped 0/25 at 1.1
const CHAT_EXAMPLES = ["What is the capital of France?", "Write a haiku about the ocean.", "Explain recursion with a simple example.", "Give me three tips for a job interview."];
// chat defaults: results/sft/loops.json (50 prompts x 256 tokens, shipped SFT weights)
const DEF = { text: { max: 128, temp: 0.7, rep: 1.2 }, qa: { max: 64, temp: 0.3, rep: 1.1 }, chat: { max: 256, temp: 0.7, rep: 1.2 }, topk: 40 };
const IM_START = 100264, IM_END = 100265, EOT = 100257;   // ChatML per sft/README.md; stop on IM_END or EOT
const CHAT_LEAD = "A small chat model: Olmicro fine-tuned on 23M tokens of conversations. It runs on hand-written WebGPU shaders in this tab, and it is often wrong, so check anything that matters.";
const BASE_LEAD = "A base model: it continues your text, it does not chat. Runs on hand-written WebGPU shaders in this tab.";
const QA_DEFAULTS = { q_prefix: "Q: ", a_prefix: "\nA:", stop: ["\nQ:", "\n\n"] };
const START = new URLSearchParams(location.search);
let mode = "text", qaCfg = { default: null, prompts: {} };
const saved = { text: "The capital of France is", qa: "", chat: "" };   // textarea contents per mode
const edited = {};                                              // preamble name -> custom text (session only)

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

let eng = null, tok = null, abort = null, lost = null, device = null, packKind = null, loadingP = null, genP = null;
let chatHist = [];   // {role, content} of finished turns in this chat
const packOf = (m) => (m === "chat" ? "sft" : "base");

async function getDevice() {
  if (device) return device;
  if (!navigator.gpu) throw new Error("This browser has no WebGPU, which the model needs. Try a recent Chrome, Edge or Safari on a device with a GPU.");
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("No WebGPU adapter found. The GPU may be blocked or unsupported in this browser.");
  const info = adapter.info ?? {};
  device = await adapter.requestDevice();   // default limits: the largest buffer is 35 MiB
  device.lost.then((i) => { lost = i.message || "GPU device lost"; status(lost, true); });
  const desc = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(" / ") || "unknown adapter";
  $("device").textContent = "GPU: " + desc;
  log("adapter", { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description,
    maxBufferSize: device.limits.maxBufferSize, maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize });
  return device;
}

// Make `kind` ("base" | "sft") the pack on the GPU. The other pack's buffers are destroyed first, so switching back
// reloads from the Cache API (a few seconds) instead of holding two packs in GPU memory.
function ensurePack(kind) {
  loadingP = (loadingP ?? Promise.resolve()).catch(() => {}).then(async () => {
    await genP?.catch(() => {});
    $("retry").hidden = true;
    if (eng && packKind === kind) return;
    if (eng) { eng.destroy(); log("pack freed", { kind: packKind }); eng = null; packKind = null; }
    $("go").disabled = true;
    await loadPack(kind);
    packKind = kind;
  });
  return loadingP;
}

async function loadPack(kind) {
  const sft = kind === "sft";
  const dev = await getDevice();
  const manifest = await fetch(new URL(sft ? "manifest-sft.json" : "manifest.json", import.meta.url)).then((r) => r.json());
  const localUrl = START.get(sft ? "sftweights" : "weights");
  const total = localUrl ? manifest.file_bytes : manifest.parts?.reduce((s, p) => s + p.size, 0);
  if (!localUrl && !manifest.parts?.length) throw new Error("The weights are not published yet (manifest has no parts).");
  let tokP = null;
  if (!tok) { tokP = loadTokenizer(TOK_BASE); tokP.catch(() => {}); }   // the SFT model uses the base tokenizer.json unchanged
  try { await navigator.storage?.persist?.(); } catch {}
  const cache = await openCache();
  const mb = (b) => (b / 1e6).toFixed(0);
  $("bar").hidden = false;
  const t0 = performance.now();
  log("load start", { pack: kind, totalMB: total ? +(total / 1e6).toFixed(1) : null, source: localUrl ? "local" : "parts" });
  let hits = 0, nparts = 1;
  const what = sft ? "chat weights" : "weights";
  const onProgress = (loaded, tot) => {
    const t = tot || total;
    if (typeof loaded === "number" && t) { $("bar").max = t; $("bar").value = loaded; status(`Loading ${what}: ${mb(loaded)} of ${mb(t)} MB`); }
  };
  try {
    if (localUrl) {
      const r = await cachedFetch(null, localUrl);
      eng = await OlmicroEngine.create(dev, manifest, localUrl, { source: r.res, onProgress });
    } else {
      nparts = manifest.parts.length;
      const src = partsSource(manifest.parts, async (u) => { const r = await cachedFetch(cache, u); hits += r.cached; return r.res; });
      eng = await OlmicroEngine.create(dev, manifest, null, { source: src, onProgress });
    }
    if (tokP) tok = await tokP;
  } finally { $("bar").hidden = true; }
  const secs = (performance.now() - t0) / 1000;
  log("load end", { pack: kind, seconds: +secs.toFixed(1), MB: total ? +(total / 1e6).toFixed(1) : null, cachedParts: hits, parts: nparts });
  status(`Ready (loaded in ${secs.toFixed(1)} s${hits === nparts && !localUrl ? ", from cache" : ""}).`);
}

// ChatML, exactly as sft/README.md: per message [<|im_start|>] + tok(role + "\n") + tok(content.strip()) + [<|im_end|>] + tok("\n"),
// then the generation prompt [<|im_start|>] + tok("assistant\n"). No BOS.
function chatIds(msgs) {
  const enc = (t) => (t ? tok.encode(t) : []);
  const ids = [];
  for (const m of msgs) ids.push(IM_START, ...enc(m.role + "\n"), ...enc(m.content.trim()), IM_END, ...enc("\n"));
  ids.push(IM_START, ...enc("assistant\n"));
  return ids;
}

async function generateChat() {
  const text = $("prompt").value.trim();
  const maxTokens = Math.max(1, Math.floor(+$("max").value || 256));
  const s = { temperature: +$("temp").value, topK: Math.floor(+$("topk").value) || 0, repPenalty: +$("rep").value || 1 };
  const system = $("sys").value.trim();
  const hist = chatHist;   // New chat replaces the array, so a reply stopped by it is not carried over
  const turn = chatHist.filter((m) => m.role === "user").length;
  const mk = (cls, t) => { const d = document.createElement("div"); d.className = "msg " + cls; d.textContent = t; $("chat").append(d); return d; };
  const scroll = () => { $("chat").scrollTop = $("chat").scrollHeight; };
  let ub = null, ab = null;
  abort = new AbortController();
  $("go").disabled = true; $("stop").disabled = false; $("stats").textContent = "";
  try {
    if (!text) throw new Error("Write a message first.");
    const msgs = [...(system ? [{ role: "system", content: system }] : []), ...hist, { role: "user", content: text }];
    const ids = chatIds(msgs);
    if (ids.length + maxTokens > MAX_CTX) throw new Error(`This chat is too long for the ${MAX_CTX}-token window (prompt ${ids.length} + ${maxTokens} new). Start a new chat or lower max new tokens.`);
    ub = mk("user", text); ab = mk("bot", ""); ab.classList.add("pending"); scroll();
    $("prompt").value = ""; syncQS();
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
      if (next === IM_END) { reason = "im_end"; break; }
      if (next === EOT) { reason = "eos"; break; }
      out.push(next);
      const t = tok.decode(out).trim();
      if (t !== shown) { shown = t; ab.textContent = t; scroll(); }
      logits = await eng.forward([next]);
      if (out.length > 1) $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms, decode ${((out.length - 1) / ((performance.now() - tFirst) / 1000)).toFixed(1)} tokens/s`;
    }
    ab.classList.remove("pending");
    const tps = out.length > 1 ? (out.length - 1) / ((performance.now() - tFirst) / 1000) : null;
    $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms (${ids.length} tokens)` + (tps ? `, decode ${tps.toFixed(1)} tokens/s` : "") + `, ${out.length} new tokens, ${reason}`;
    if (!shown) ab.textContent = "(no reply)";
    hist.push({ role: "user", content: text }, { role: "assistant", content: shown });
    log("chat turn", { mode: "chat", turn, system: system || null, user: text, answer: shown, promptTokens: ids.length, newTokens: out.length, prefillMs: Math.round(prefillMs), tokensPerSec: tps && +tps.toFixed(2), reason, ...s });
    status("Ready.");
  } catch (e) {
    ub?.remove(); ab?.remove();
    status(e.message || String(e), true);
    log("generate error", { mode: "chat", message: String(e?.message || e) });
  } finally {
    $("go").disabled = false; $("stop").disabled = true; abort = null;
  }
}

function generate() {
  if (lost) { status(lost, true); return Promise.resolve(); }
  return (genP = mode === "chat" ? generateChat() : generateText());
}

async function generateText() {
  const qa = mode === "qa";
  const text = $("prompt").value;
  const maxTokens = Math.max(1, Math.floor(+$("max").value || 128));
  const s = { temperature: +$("temp").value, topK: Math.floor(+$("topk").value) || 0, repPenalty: +$("rep").value || 1 };
  abort = new AbortController();
  $("go").disabled = true; $("stop").disabled = false;
  $("stats").textContent = "";
  const outEl = $("out");
  outEl.textContent = "";
  const pre = document.createElement("span"); pre.className = "p"; pre.textContent = qa ? "Q: " + text.trim() + "\nA:" : text;
  const gen = document.createElement("span");
  outEl.append(pre, gen);
  try {
    const pName = $("preamble").value, P = qaCfg.prompts[pName] ?? {};
    const stops = qa ? (P.stop ?? QA_DEFAULTS.stop) : [];
    const full = qa ? preambleText() + (P.q_prefix ?? QA_DEFAULTS.q_prefix) + text.trim() + (P.a_prefix ?? QA_DEFAULTS.a_prefix) : text;
    if (qa && !text.trim()) throw new Error("Write a question first.");
    const ids = tok.encode(full);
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
    let shown = "", reason = "max tokens", answer = "";
    while (out.length < maxTokens) {
      if (abort.signal.aborted) { reason = "stopped"; break; }
      const next = sample(logits, out, s);
      if (next === tok.eosId) { reason = "eos"; break; }
      out.push(next);
      let t = tok.decode(out), hit = -1;
      for (const sv of stops) { const i = sv ? t.indexOf(sv) : -1; if (i >= 0 && (hit < 0 || i < hit)) hit = i; }
      if (hit >= 0) t = t.slice(0, hit);
      if (qa) t = t.trimStart();
      if (t !== shown) { shown = t; gen.textContent = t; }
      if (hit >= 0) { reason = "stop string"; break; }
      logits = await eng.forward([next]);
      if (out.length > 1) $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms, decode ${((out.length - 1) / ((performance.now() - tFirst) / 1000)).toFixed(1)} tokens/s`;
    }
    const tps = out.length > 1 ? (out.length - 1) / ((performance.now() - tFirst) / 1000) : null;
    $("stats").textContent = `prefill ${prefillMs.toFixed(0)} ms (${ids.length} tokens)` + (tps ? `, decode ${tps.toFixed(1)} tokens/s` : "") + `, ${out.length} new tokens, ${reason}`;
    log("generation", { mode, preamble: qa ? pName : null, question: qa ? text.trim() : null, answer: shown, promptTokens: ids.length, newTokens: out.length, prefillMs: Math.round(prefillMs), tokensPerSec: tps && +tps.toFixed(2), reason, ...s });
    status("Ready.");
  } catch (e) {
    status(e.message || String(e), true);
    log("generate error", { message: String(e?.message || e) });
  } finally {
    $("go").disabled = false; $("stop").disabled = true; abort = null;
  }
}

function preambleText() { const n = $("preamble").value; return n in edited ? edited[n] : (qaCfg.prompts[n]?.text ?? ""); }

function renderExamples() {
  $("examples").textContent = "";
  for (const ex of mode === "qa" ? QA_EXAMPLES : mode === "chat" ? CHAT_EXAMPLES : EXAMPLES) {
    const b = document.createElement("button");
    b.textContent = ex.split("\n")[0].slice(0, 30) + (ex.length > 30 || ex.includes("\n") ? "..." : "");
    b.title = ex;
    b.onclick = () => { $("prompt").value = ex; syncQS(); };
    $("examples").append(b);
  }
}

// Query string: mode=text|qa|chat, q= (Answer questions: the question; Chat: the message, sent when run=1), prompt=, preamble=, system= (Chat), temp=, max=, topk=, rep=, run=1 (read only), weights=, sftweights=, log= (passed through).
function num(v, lo, hi, def, int) {
  if (v === null || v.trim() === "") return def;
  const n = +v;
  if (!Number.isFinite(n) || n < lo || n > hi) return def;
  return int ? Math.floor(n) : n;
}
function syncQS() {
  const p = new URLSearchParams();
  for (const k of ["weights", "sftweights", "log"]) { const v = new URLSearchParams(location.search).get(k); if (v !== null) p.set(k, v); }
  p.set("mode", mode);
  saved[mode] = $("prompt").value;
  const q = mode === "chat" ? saved.chat : saved.qa;
  if (q) p.set("q", q);
  if (saved.text) p.set("prompt", saved.text);
  if ($("sys").value.trim()) p.set("system", $("sys").value);
  if ($("preamble").value) p.set("preamble", $("preamble").value);
  for (const k of ["temp", "max", "topk", "rep"]) p.set(k, $(k).value);
  try { history.replaceState(null, "", location.pathname + "?" + p.toString()); } catch {}
}
function setMode(m, init) {
  if (!init) saved[mode] = $("prompt").value;
  mode = m;
  $("mode-text").setAttribute("aria-pressed", m === "text");
  $("mode-qa").setAttribute("aria-pressed", m === "qa");
  $("mode-chat").setAttribute("aria-pressed", m === "chat");
  $("qa-box").hidden = m !== "qa";
  $("chat-box").hidden = m !== "chat";
  document.body.classList.toggle("chat", m === "chat");
  $("out").hidden = m === "chat";
  $("go").textContent = m === "chat" ? "Send" : "Generate";
  $("title").textContent = m === "chat" ? "Olmicro 275M Chat" : "Olmicro 275M Base";
  $("lead").textContent = m === "chat" ? CHAT_LEAD : BASE_LEAD;
  $("model-note").innerHTML = m === "chat"
    ? 'Model: <a href="https://huggingface.co/allenai/olmicro-275m-base">allenai/olmicro-275m-base</a> (Apache-2.0), fully fine-tuned here on <a href="https://huggingface.co/datasets/HuggingFaceTB/smol-smoltalk">smol-smoltalk</a> (Apache-2.0).'
    : 'Model: <a href="https://huggingface.co/allenai/olmicro-275m-base">allenai/olmicro-275m-base</a>, Apache-2.0.';
  $("prompt").value = saved[m];
  $("prompt").setAttribute("aria-label", m === "qa" ? "Question" : m === "chat" ? "Message" : "Prompt");
  $("prompt").placeholder = m === "qa" ? "Ask a question" : m === "chat" ? "Write a message" : "";
  if (!init) { $("max").value = DEF[m].max; $("temp").value = DEF[m].temp; $("rep").value = DEF[m].rep; }
  if (m !== "chat") $("out").textContent = "";
  $("stats").textContent = "";
  renderExamples();
  syncQS();
  if (!init) switchPack(m);
}
// Chat uses the SFT pack, the other two modes the base pack; a switch frees the other pack and loads this one.
function switchPack(m) {
  abort?.abort();
  const want = m;
  ensurePack(packOf(m)).then(() => { if (mode === want) { $("go").disabled = false; status("Ready."); } })
    .catch(loadError);
}
// A failed load leaves no pack on the GPU. Offer to run it again; the parts that arrived whole come from the Cache API.
function loadError(e) {
  status(e.message || String(e), true);
  log("load error", { message: String(e?.message || e) });
  $("retry").hidden = !navigator.gpu || !!lost;
}

async function initUI() {
  try {
    const r = await fetch("qa_prompts.json", { cache: "no-store" });
    if (r.ok) qaCfg = await r.json();
  } catch {}
  if (!qaCfg || typeof qaCfg.prompts !== "object" || !qaCfg.prompts) qaCfg = { default: null, prompts: {} };
  const names = Object.keys(qaCfg.prompts);
  for (const n of names) { const o = document.createElement("option"); o.value = n; o.textContent = qaCfg.prompts[n].label || n; $("preamble").append(o); }
  const want = START.get("preamble");
  $("preamble").value = names.includes(want) ? want : names.includes(qaCfg.default) ? qaCfg.default : (names[0] ?? "");
  const showPre = () => { $("preamble-text").value = preambleText(); };
  $("preamble").onchange = () => { showPre(); syncQS(); };
  $("preamble-text").oninput = () => { edited[$("preamble").value] = $("preamble-text").value; };
  showPre();
  const m = ["qa", "chat"].includes(START.get("mode")) ? START.get("mode") : "text";
  saved.text = START.get("prompt") ?? saved.text;
  saved.qa = m === "qa" ? (START.get("q") ?? "") : "";
  saved.chat = m === "chat" ? (START.get("q") ?? "") : "";
  $("sys").value = START.get("system") ?? "";
  $("sys").addEventListener("input", syncQS);
  $("newchat").onclick = () => { abort?.abort(); chatHist = []; $("chat").textContent = ""; $("stats").textContent = ""; };
  $("max").value = num(START.get("max"), 1, 1500, DEF[m].max, true);
  $("temp").value = num(START.get("temp"), 0, 2, DEF[m].temp);
  $("topk").value = num(START.get("topk"), 0, 200, DEF.topk, true);
  $("rep").value = num(START.get("rep"), 1, 2, DEF[m].rep);
  $("mode-text").onclick = () => mode !== "text" && setMode("text");
  $("mode-qa").onclick = () => mode !== "qa" && setMode("qa");
  $("mode-chat").onclick = () => mode !== "chat" && setMode("chat");
  $("prompt").addEventListener("keydown", (e) => { if (mode === "chat" && e.key === "Enter" && (e.ctrlKey || e.metaKey) && !$("go").disabled) { e.preventDefault(); generate(); } });
  for (const k of ["prompt", "max", "temp", "topk", "rep"]) $(k).addEventListener("input", syncQS);
  setMode(m, true);
}
$("go").onclick = generate;
$("stop").onclick = () => abort?.abort();
$("retry").onclick = () => { $("retry").hidden = true; status("Loading..."); switchPack(mode); };

initUI().then(() => ensurePack(packOf(mode))).then(() => {
  $("go").disabled = false;
  if (START.get("run") === "1") generate();
}).catch(loadError);
