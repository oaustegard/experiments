// Search page: the query is alias-rewritten (rewrite.js), tokenized (tokenizer.js), encoded on the GPU by the WGSL
// query encoder (late.js) and scored by MaxSim against the 2-bit document index (msdindex.js). Weights and index
// stream from R2 through the Cache API. ?weights=<url of one .bin> and ?index=<url> replace them (the headless
// check uses ../out/). ?q=<query> runs a search once loaded.
import { LateEngine, partsSource } from "./late.js";
import { loadTokenizer } from "./tokenizer.js";
import { makeRewriter } from "./rewrite.js";
import { MaxSimIndex } from "./msdindex.js";

const BUILD = "2026-12-25-a";   // keep equal to build.json
const relay = window.Relay?.start?.({ page: "specter3-late-wgsl", build: BUILD }) ?? null;
const log = (m, a) => { try { relay?.log?.(m, a); } catch {} };
const $ = (id) => document.getElementById(id);
const INSTR = "Instruct: Given a biomedical question, find relevant scientific papers using their title and abstract.\nQuery: ";
const TOK_BASE = "https://huggingface.co/allenai/specter3-late/resolve/main/";
const INDEX_URL = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/specter3-late/msd-v1/msd-index.bin";
const CACHE = "specter3-late-wgsl-v1";
const TOPK = 20;
const START = new URLSearchParams(location.search);

fetch("build.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (b?.build && b.build !== BUILD) location.reload();
}).catch(() => {});

function status(s, err) {
  $("status").textContent = s; $("status").className = err ? "err" : "";
  if (err) { try { relay?.error?.(s); } catch {} }
}
async function openCache() { try { return await caches.open(CACHE); } catch { return null; } }
async function cachedFetch(cache, url) {
  const hit = cache && await cache.match(url).catch(() => null);
  if (hit) return { res: hit, cached: true };
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url.split("/").pop()}: HTTP ${res.status}`);
  if (!cache) return { res, cached: false };
  const [a, b] = res.body.tee();
  cache.put(url, new Response(b, { headers: res.headers })).catch(() => {});
  return { res: new Response(a, { headers: res.headers }), cached: false };
}
const getJSON = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };

let device = null, eng = null, ix = null, tok = null, rw = null, data = null, loadP = null, lost = null;

async function getDevice() {
  if (device) return device;
  if (!navigator.gpu) throw new Error("This browser has no WebGPU, which the model needs. Try a recent Chrome, Edge or Safari on a device with a GPU.");
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("No WebGPU adapter found. The GPU may be blocked or unsupported in this browser.");
  const info = adapter.info ?? {};
  device = await adapter.requestDevice();   // default limits: the largest buffer is 70 MiB (one half of the token table)
  device.lost.then((i) => { lost = i.message || "GPU device lost"; status(lost + ". Reload the page to start again.", true); });
  device.onuncapturederror = (e) => log("gpu error", { message: e.error?.message });
  $("device").textContent = "GPU: " + ([info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(" / ") || "unknown adapter");
  log("adapter", { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description,
    maxBufferSize: device.limits.maxBufferSize, maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize });
  return device;
}

async function allCached(manifest) {
  const cache = await openCache();
  if (!cache || !manifest.parts?.length) return false;
  for (const u of [...manifest.parts.map((p) => p.url), INDEX_URL]) if (!(await cache.match(u).catch(() => null))) return false;
  return true;
}

function load() {
  loadP ??= (async () => {
    const dev = await getDevice();
    const manifest = await getJSON("manifest.json");
    const weightsUrl = START.get("weights"), indexUrl = START.get("index") ?? INDEX_URL;
    if (!weightsUrl && !manifest.parts?.length) throw new Error("The weights are not published yet (manifest has no parts).");
    try { await navigator.storage?.persist?.(); } catch {}
    const cache = await openCache();
    const t0 = performance.now();
    const total = manifest.file_bytes;
    log("load start", { MB: +(total / 1e6).toFixed(1), source: weightsUrl ? "local" : "parts" });
    const tokP = loadTokenizer(TOK_BASE, manifest.q_token);
    const rwP = getJSON("rewrite.json").then(makeRewriter);
    const ixP = cachedFetch(START.get("index") ? null : cache, indexUrl).then((r) => r.res.arrayBuffer()).then((b) => MaxSimIndex.create(dev, b));
    [tokP, rwP, ixP].forEach((p) => p.catch(() => {}));
    let hits = 0;
    $("bar").hidden = false; $("bar").max = total;
    const onProgress = (loaded) => { $("bar").value = loaded; status(`Loading the query encoder: ${(loaded / 1e6).toFixed(0)} of ${(total / 1e6).toFixed(0)} MB`); };
    try {
      const src = weightsUrl ? partsSource([{ url: weightsUrl }])
        : partsSource(manifest.parts, async (u) => { const r = await cachedFetch(cache, u); hits += r.cached; return r.res; });
      eng = await LateEngine.create(dev, manifest, src, { onProgress, maxTokens: 256 });
      status("Loading the tokenizer, the index and the alias table...");
      [tok, rw, ix] = await Promise.all([tokP, rwP, ixP]);
    } finally { $("bar").hidden = true; }
    const secs = (performance.now() - t0) / 1000;
    log("load end", { seconds: +secs.toFixed(1), cachedParts: hits, parts: weightsUrl ? 1 : manifest.parts.length,
      gpuMB: +((eng.gpuBytes + ix.gpuBytes) / 1e6).toFixed(1) });
    status(`Ready: loaded in ${secs.toFixed(1)} s${hits && hits === manifest.parts?.length ? " from the browser's cache" : ""}.`);
  })();
  loadP.catch(() => { loadP = null; });
  return loadP;
}

function render(top, about) {
  const list = $("results");
  list.replaceChildren();
  for (const [r, { doc, score }] of top.entries()) {
    const d = data.docs[doc];
    const li = document.createElement("li");
    if (d.c.some((c) => about.has(c))) li.className = "hit";
    li.dataset.score = score;
    const rank = Object.assign(document.createElement("span"), { className: "rank", textContent: r + 1 + "." });
    const a = Object.assign(document.createElement("a"), { href: `https://pubmed.ncbi.nlm.nih.gov/${d.pmid}/`, textContent: d.title, target: "_blank", rel: "noopener" });
    const sc = Object.assign(document.createElement("span"), { className: "score", textContent: score.toFixed(2) });
    const chips = Object.assign(document.createElement("div"), { className: "chips" });
    for (const c of d.c) chips.append(Object.assign(document.createElement("span"), { className: "chip" + (about.has(c) ? " on" : ""), textContent: data.concepts[c] ?? c }));
    li.append(rank, a, sc, chips);
    list.append(li);
  }
  $("legend").hidden = !top.length;
}

let busy = false, again = false, exampleOf = new Map();
async function search() {
  const text = $("q").value.trim();
  if (busy) again = true;   // asked for during a load or a search: run it next
  if (!text || busy || lost) return;
  busy = true; $("go").disabled = true;
  try {
    await load();
    const tStart = performance.now();
    const rewritten = rw(text);
    const about = new Set(rw.spans(text).map((s) => s[2]));
    if (exampleOf.has(text)) about.add(exampleOf.get(text));
    const ids = tok.query(INSTR + rewritten);
    if (ids.length > eng.maxT) throw new Error(`The query is ${ids.length} tokens with the instruction; the encoder takes ${eng.maxT}. Shorten it.`);
    const t1 = performance.now();
    const r = await eng.encode(ids);
    const t2 = performance.now();
    const scores = await ix.score(r.vecs, r.n);
    const t3 = performance.now();
    const top = ix.top(scores, TOPK);
    render(top, about);
    const shown = rewritten.replace(/\s+/g, " ").trim();
    $("rewritten").hidden = shown === text.replace(/\s+/g, " ");
    $("rewritten").textContent = `Encoded as: ${shown}`;
    $("stats").textContent = `${r.n} query vectors · encode ${(t2 - t1).toFixed(0)} ms · score all ${ix.nDocs.toLocaleString()} papers ${(t3 - t2).toFixed(0)} ms`;
    status("Ready.");
    log("search", { chars: text.length, rewritten: rewritten !== text, tokens: ids.length, kept: r.n,
      prepMs: +(t1 - tStart).toFixed(1), encodeMs: +(t2 - t1).toFixed(1), scoreMs: +(t3 - t2).toFixed(1),
      top3: top.slice(0, 3).map((x) => data.docs[x.doc].pmid), labelledInTop10: top.slice(0, 10).filter((x) => data.docs[x.doc].c.some((c) => about.has(c))).length });
    const u = new URL(location.href); u.searchParams.set("q", text); history.replaceState(null, "", u);
  } catch (e) {
    status(e.message || String(e), true);
    log("search error", { message: String(e?.message ?? e), stack: String(e?.stack ?? "").slice(0, 800) });
  } finally {
    busy = false; $("go").disabled = false;
    if (again) { again = false; if ($("q").value.trim() !== text) search(); }
  }
}

async function init() {
  data = await getJSON("msd-docs.json");
  for (const ex of data.examples) {
    exampleOf.set(ex.text, ex.c);
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: ex.text });
    b.onclick = () => { $("q").value = ex.text; search(); };
    $(ex.kind === "identifier" ? "ex-id" : "ex-desc").append(b);
  }
  $("go").onclick = search;
  $("q").addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
  const q = START.get("q");
  if (q) { $("q").value = q; search(); return; }
  const manifest = await getJSON("manifest.json");
  if (START.get("weights") || await allCached(manifest)) load().catch((e) => status(e.message || String(e), true));
}

init().catch((e) => { status(e.message || String(e), true); log("init error", { message: String(e?.message ?? e) }); });
