// Unlimited-SVG, in a tab: the page. preprocess.js turns the image into the model's input, svgview.js turns the
// growing text into a safe, drawable SVG, and usvg.js (the engine: pack, vision encoder, decoder) writes the text.
// ?mock=1 swaps the engine for a stand-in that streams a canned SVG, so everything else can be tried without a GPU.
//
//   ?mock=1             mock engine (?mocktps=400 tokens per second, ?mockprefill=300 ms before the first token)
//   ?pack=q4|int8       which download to select; any other value is taken as the pack's base URL (with a / at the end)
//   ?size=512 ?temp=0.3 ?max=4096 ?seed=7     initial settings
//   ?log=1              the GPU bridge's page log (relay.js)
const BUILD = "2026-12-25-a";   // keep equal to build.json
const relay = (window.Relay && typeof Relay.start === "function" ? Relay : { start() { return this; }, log() {}, warn() {}, error() {} })
  .start({ page: "unlimited-svg", build: BUILD }) || { log() {}, warn() {}, error() {} };
const L = {
  log: (m, a) => { try { (relay.log || (() => {}))(m, a); } catch (e) {} },
  warn: (m, a) => { try { (relay.warn || (() => {}))(m, a); } catch (e) {} },
  error: (m, a) => { try { (relay.error || (() => {}))(m, a); } catch (e) {} },
};
// A cached copy of the page reloads itself when build.json names a newer build (once per build, so a CDN that lags cannot loop it).
fetch("build.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((b) => {
  if (!b || !b.build || b.build === BUILD) return;
  L.warn("stale page", { running: BUILD, current: b.build });
  let tried = null;
  try { tried = sessionStorage.getItem("usvg:reloaded-for"); sessionStorage.setItem("usvg:reloaded-for", b.build); } catch (e) {}
  if (tried === b.build) return;
  const url = new URL(location.href);
  url.searchParams.set("b", b.build);
  location.replace(url.href);
}).catch(() => {});

// The other modules load under the same ?b= as this one, so they are as fresh as it is.
const Q = new URL(import.meta.url).search;
const [PRE, SV, SIMP] = await Promise.all([import("./preprocess.js" + Q), import("./svgview.js" + Q), import("./simplify.js" + Q)]);

const params = new URLSearchParams(location.search);
const MOCK = ["1", "true", "yes"].includes(params.get("mock"));
const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/unlimited-svg-pack/";
// gb: the download, the sum of the gzip shards in each manifest on R2
export const PACKS = {
  q4: { dir: "q4/", gb: 1.6, label: "4-bit weights (default)" },
  int8: { dir: "int8/", gb: 3.0, label: "8-bit weights" },
};
const packParam = params.get("pack");
const PACK_OVERRIDE = packParam && !PACKS[packParam] ? new URL(packParam.endsWith("/") ? packParam : packParam + "/", location.href).href : null;
const packUrl = (key) => PACK_OVERRIDE || R2 + PACKS[key].dir;
const SAMPLES = [
  { id: "icon", file: "samples/icon.png", title: "Icon", sub: "flat shapes, transparent background" },
  { id: "chart", file: "samples/chart.png", title: "Bar chart", sub: "axes, labels, colors" },
  { id: "diagram", file: "samples/diagram.png", title: "Flowchart", sub: "boxes, a diamond, arrows" },
  { id: "drawing", file: "samples/drawing.png", title: "Line drawing", sub: "strokes only" },
];

const $ = (id) => document.getElementById(id);
const E = Object.fromEntries(["nogpu", "toosmall", "simplify", "mocknote", "pack", "packinfo", "packnote", "size", "temp", "maxtok", "seed", "reseed", "drop", "file", "imginfo", "samples",
  "go", "stop", "copy", "dl", "bar", "status", "stats", "inimg", "inempty", "inname", "preview", "outinfo", "outnote", "raw", "srcinfo"].map((k) => [k, $(k)]));   // looked up once: ids inside an SVG cannot shadow them
const state = { adapter: null, device: null, engine: null, engineKey: null, image: null, abort: null, busy: false, run: null, prep: null };
window.__usvg = { state, SV, PRE };

const nf = (n) => Math.round(n).toLocaleString("en-US");
function setStatus(msg, cls = "") { E.status.textContent = msg; E.status.className = cls; }
function bar(v, max = 1) { if (v === null) { E.bar.hidden = true; return; } E.bar.hidden = false; E.bar.max = max; E.bar.value = v; }
const frame = () => new Promise((r) => setTimeout(r, 0));
const abortError = () => Object.assign(new Error("Stopped."), { name: "AbortError" });
const isAbort = (e) => e && e.name === "AbortError";

// --- the engine: the only place that knows usvg.js's call signature ------------------------------------------
// USVG.load(device, packUrl, { onProgress }) -> model;  model.svg(pixels, { temperature, maxTokens, seed, signal, onText(textSoFar, tokens?) })
// -> the final text, or { text, tokens?, tokPerS?, stopped? }. onProgress may be (fraction, label) or (bytes, total).
async function loadEngine(device, url, onProgress, signal) {
  if (MOCK) return mock.load(device, url, { onProgress, signal });
  let mod;
  try { mod = await import("./usvg.js" + Q); }
  catch (e) { throw new Error("The model code (usvg.js) did not load: " + (e && e.message || e) + ". Add ?mock=1 to the address to try the page without it."); }
  const USVG = mod.USVG || mod.default || mod;
  if (!USVG || typeof USVG.load !== "function") throw new Error("usvg.js does not export USVG.load.");
  return USVG.load(device, url, { onProgress, signal, maxCtx: MAX_CTX });   // the KV cache grows as the SVG does
}
async function runModel(model, pixels, o, onText) {
  const r = await model.svg(pixels, { temperature: o.temperature, maxTokens: o.maxTokens, seed: o.seed, size: o.size, signal: o.signal, onText });
  return typeof r === "string" ? { text: r } : (r || {});
}

// --- the mock engine -----------------------------------------------------------------------------------------
function cannedSvg() {
  const bars = [42, 58, 51, 76, 69, 83, 61, 94], cols = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"];
  const s = ['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">',
    "  <defs>", '    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>', "  </defs>",
    '  <rect width="640" height="420" fill="#ffffff"/>',
    '  <text x="320" y="34" font-family="DejaVu Sans, sans-serif" font-size="22" font-weight="bold" text-anchor="middle" fill="#111111">Mock: a canned bar chart</text>'];
  for (let i = 0; i <= 5; i++) {
    const y = 360 - i * 56;
    s.push(`  <line x1="70" y1="${y}" x2="610" y2="${y}" stroke="#d1d5db" stroke-width="1"/>`);
    s.push(`  <text x="62" y="${y + 5}" font-family="DejaVu Sans, sans-serif" font-size="13" text-anchor="end" fill="#444444">${i * 20}</text>`);
  }
  s.push('  <line x1="70" y1="360" x2="610" y2="360" stroke="#111111" stroke-width="2"/>', '  <line x1="70" y1="70" x2="70" y2="360" stroke="#111111" stroke-width="2"/>');
  bars.forEach((v, i) => {
    const x = 88 + i * 65, h = Math.round(v * 2.8);
    s.push(`  <g id="bar${i + 1}">`, `    <rect x="${x}" y="${360 - h}" width="46" height="${h}" fill="${cols[i]}"/>`, `    <rect x="${x}" y="${360 - h}" width="46" height="${h}" fill="url(#sheen)"/>`,
      `    <text x="${x + 23}" y="${352 - h}" font-family="DejaVu Sans, sans-serif" font-size="13" text-anchor="middle" fill="#111111">${v}</text>`,
      `    <text x="${x + 23}" y="380" font-family="DejaVu Sans, sans-serif" font-size="13" text-anchor="middle" fill="#111111">P${i + 1}</text>`, "  </g>");
  });
  const pts = bars.map((v, i) => `${111 + i * 65},${360 - Math.round(v * 2.8) - 24}`);
  s.push(`  <polyline points="${pts.join(" ")}" fill="none" stroke="#111111" stroke-width="2" stroke-dasharray="6 4"/>`);
  pts.forEach((p) => s.push(`  <circle cx="${p.split(",")[0]}" cy="${p.split(",")[1]}" r="4" fill="#ffffff" stroke="#111111" stroke-width="2"/>`));
  s.push('  <text x="340" y="408" font-family="DejaVu Sans, sans-serif" font-size="13" text-anchor="middle" fill="#555555">units sold, in thousands</text>', "</svg>");
  return s.join("\n");
}
// roughly what a BPE tokenizer does: words with their leading space, single digits, single punctuation marks, runs of whitespace
const mockTokens = (text) => text.match(/ ?[A-Za-z]+|\d|\s+|="|"\s*\/?>|\/>|<\/|[^\sA-Za-z\d]/g);
const sleep = (ms, signal) => new Promise((res) => {
  const t = setTimeout(res, ms);
  if (signal) signal.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true });
});
const mock = {
  async load(device, url, { onProgress, signal } = {}) {
    for (let i = 1; i <= 8; i++) { await sleep(35, signal); if (onProgress) onProgress(i / 8, "mock"); }
    return {
      mock: true,
      destroy() {},
      // streams the canned SVG at ?mocktps tokens per second after a short "prefill", honouring maxTokens and the abort signal
      async svg(pixels, { maxTokens = 8192, size, onText, signal } = {}) {
        const S = size || Math.round(Math.sqrt(pixels.length / 3));
        if (!(pixels instanceof Float32Array) || pixels.length !== 3 * S * S) throw new Error(`mock engine: expected a Float32Array of 3 x ${S} x ${S}, got ${pixels && pixels.length}`);
        const toks = mockTokens(cannedSvg()), tps = +params.get("mocktps") || 400;
        await sleep(+params.get("mockprefill") || 300, signal);
        const t1 = performance.now();
        let i = 0, text = "";
        const limit = Math.min(toks.length, maxTokens);
        while (i < limit && !(signal && signal.aborted)) {
          const due = Math.min(limit, Math.floor((performance.now() - t1) / 1000 * tps) + 1);
          if (due > i) { text += toks.slice(i, due).join(""); i = due; if (onText) onText(text, i); }
          await sleep(16, signal);
        }
        const secs = (performance.now() - t1) / 1000;
        return { text, tokens: i, tokPerS: i > 1 ? (i - 1) / secs : 0, stopped: signal && signal.aborted ? "abort" : i >= toks.length ? "eos" : "max" };
      },
    };
  },
};

// --- WebGPU --------------------------------------------------------------------------------------------------
// Phones and tablets crash: the 4-bit model alone is 1.65 GB of GPU buffers, past what a mobile tab may hold, and the
// browser kills the tab rather than failing an allocation the page could catch. So the page refuses them before any
// download. WebGPU does not report GPU memory; navigator.deviceMemory (Chromium only, in GB, capped at 8) is the one
// size signal a page gets. ?force=1 skips the check, for a desktop it misjudges.
export const MIN_RAM_GB = 8;
// The decoder has 32,768 positions; the 2048 px image prompt takes 1,060 of them.
const MAX_CTX = 32768, MAX_TOKENS = MAX_CTX - 1060;
const FORCE = ["1", "true", "yes"].includes(params.get("force"));
function deviceTooSmall() {
  const ua = navigator.userAgent || "";
  const mobile = (navigator.userAgentData && navigator.userAgentData.mobile) || /iPhone|iPad|iPod|Android|Mobile/i.test(ua)
    || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);   // iPadOS asks for the desktop site and says it is a Mac
  if (mobile) return "a phone or tablet";
  const ram = navigator.deviceMemory;
  if (typeof ram === "number" && ram < MIN_RAM_GB) return `a device that reports ${ram} GB of memory`;
  return null;
}
async function initGPU() {
  const small = deviceTooSmall();
  if (small) {
    L.warn("device refused", { why: small, ua: navigator.userAgent, ram: navigator.deviceMemory ?? null, touch: navigator.maxTouchPoints, forced: FORCE });
    if (!FORCE) { E.toosmall.textContent = `This page needs a laptop or desktop with at least ${MIN_RAM_GB} GB of memory, and this looks like ${small}. The model takes about 1.7 GB of GPU memory, which crashes a phone's browser tab, so the page will not load it here.`; E.toosmall.hidden = false; return false; }
  }
  if (!navigator.gpu) { E.nogpu.hidden = false; L.warn("no navigator.gpu"); return false; }
  let adapter = null;
  try { adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }); } catch (e) { L.warn("requestAdapter failed", { message: String(e && e.message || e) }); }
  if (!adapter) { E.nogpu.hidden = false; L.warn("no adapter"); return false; }
  if ((adapter.info && adapter.info.isFallbackAdapter) || adapter.isFallbackAdapter) {
    L.warn("fallback adapter refused", { forced: FORCE });
    if (!FORCE) { E.toosmall.textContent = "This browser offers only a software GPU, which would take hours per image. Turn on hardware acceleration in its settings, or use another browser."; E.toosmall.hidden = false; return false; }
  }
  state.adapter = adapter;
  const info = adapter.info || {};
  L.log("adapter", { vendor: info.vendor, arch: info.architecture, desc: info.description, features: [...adapter.features].sort().join(","),
    maxBinding: adapter.limits.maxStorageBufferBindingSize, maxBuffer: adapter.limits.maxBufferSize });
  return true;
}
async function getDevice() {
  if (state.device) return state.device;
  const a = state.adapter, lim = a.limits, requiredLimits = {};
  for (const k of ["maxBufferSize", "maxStorageBufferBindingSize", "maxComputeWorkgroupStorageSize", "maxComputeInvocationsPerWorkgroup",
    "maxComputeWorkgroupSizeX", "maxComputeWorkgroupSizeY", "maxComputeWorkgroupSizeZ", "maxComputeWorkgroupsPerDimension", "maxStorageBuffersPerShaderStage"]) if (k in lim) requiredLimits[k] = lim[k];
  const requiredFeatures = ["shader-f16", "subgroups"].filter((f) => a.features.has(f));
  const dev = await a.requestDevice({ requiredFeatures, requiredLimits });
  dev.lost.then((i) => {
    L.error("device lost", { reason: i.reason, message: i.message });
    setStatus("The GPU device was lost (" + (i.message || i.reason) + "). Reload the page.", "err");
    state.device = null; state.engine = null; state.engineKey = null;
  });
  dev.addEventListener("uncapturederror", (e) => L.error("gpu error", { message: e.error.message }));
  state.device = dev;
  L.log("device", { features: requiredFeatures.join(","), limits: requiredLimits });
  return dev;
}

// --- the pack: choice, size and whether it is already here ------------------------------------------------------
for (const [k, p] of Object.entries(PACKS)) {
  const o = document.createElement("option");
  o.value = k;
  o.textContent = `${p.label}: about ${p.gb} GB download`;
  E.pack.appendChild(o);
}
E.pack.value = PACKS[packParam] ? packParam : "q4";
$("gb-q4").textContent = PACKS.q4.gb + " GB";
E.packinfo.textContent = PACK_OVERRIDE ? "A pack from the address you gave (?pack=)."
  : `4-bit is the default and the smaller download (about ${PACKS.q4.gb} GB). 8-bit is about ${PACKS.int8.gb} GB and draws like the original weights. On five test images, 4-bit kept every shape and label but let curves and proportions drift a little (a mast drawn twice, a circle slightly too big).`;
if (PACK_OVERRIDE) { E.pack.disabled = true; }
const flagKey = (url) => "usvg:loaded:" + url;
async function inBrowserCache(url) {   // does Cache Storage hold anything under the pack's URL? (null: cannot tell)
  try {
    if (typeof caches === "undefined") return null;
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      for (const r of await c.keys()) if (r.url.startsWith(url)) return true;
    }
    return false;
  } catch (e) { return null; }
}
async function refreshPackNote() {
  const key = E.pack.value, url = packUrl(key), size = PACK_OVERRIDE ? "the size of that pack" : `about ${PACKS[key].gb} GB`;
  if (MOCK) { E.packnote.textContent = "Mock mode: nothing is downloaded."; return; }
  if (state.engine && state.engineKey === url) { E.packnote.textContent = "Loaded into this tab's GPU memory; running again costs no download."; return; }
  let flag = null;
  try { flag = localStorage.getItem(flagKey(url)); } catch (e) {}
  const cached = await inBrowserCache(url);
  if (E.pack.value !== key) return;   // the choice changed while we looked
  E.packnote.textContent = cached ? "Already in this browser's cache: it loads from disk, with no download."
    : flag ? `Loaded here before (${flag.slice(0, 10)}); your browser should still have it, otherwise ${size} to download again.`
    : cached === false ? `Not downloaded yet: ${size} the first time, then kept by your browser for next time.`
    : `${size} the first time, then kept by your browser (this browser would not say whether it is cached already).`;
}
E.pack.onchange = () => { refreshPackNote(); L.log("pack chosen", { pack: E.pack.value }); };

async function ensureEngine(signal) {
  const key = E.pack.value, url = packUrl(key);
  if (state.engine && state.engineKey === url) return state.engine;
  if (state.engine && state.engine.destroy) { try { state.engine.destroy(); } catch (e) {} }
  state.engine = null; state.engineKey = null;
  const dev = MOCK ? null : await getDevice();
  const t0 = performance.now();
  setStatus(MOCK ? "Loading the mock…" : "Loading the model…");
  bar(0);
  L.log("engine load start", { pack: key, url, mock: MOCK });
  let lastLog = 0;
  const onProgress = (a, b) => {
    const f = typeof b === "number" && b > 0 ? a / b : a, label = typeof b === "string" ? b : "";
    if (!(f >= 0)) return;
    bar(Math.min(1, f));
    setStatus(f >= 1 ? "Preparing the model on the GPU…"
      : MOCK ? `Loading the mock: ${Math.round(f * 100)}%`
      : `Downloading the model: ${Math.round(f * 100)}%${PACK_OVERRIDE ? "" : ` of about ${PACKS[key].gb} GB`}${label ? " (" + label + ")" : ""}. Your browser keeps it for next time.`);
    if (performance.now() - lastLog > 5000) { lastLog = performance.now(); L.log("engine load progress", { fraction: +f.toFixed(3), label }); }
  };
  const m = await loadEngine(dev, url, onProgress, signal);
  if (dev) await dev.queue.onSubmittedWorkDone();
  const ms = Math.round(performance.now() - t0);
  L.log("engine loaded", { pack: key, ms, mock: MOCK });
  try { if (!MOCK) localStorage.setItem(flagKey(url), new Date().toISOString()); } catch (e) {}
  state.engine = m; state.engineKey = url;
  bar(null);
  refreshPackNote();
  return m;
}

// --- input ---------------------------------------------------------------------------------------------------
for (const s of SAMPLES) {
  const b = document.createElement("button");
  b.type = "button";
  b.innerHTML = `<img alt="" width="34" height="34"><span><span></span><small></small></span>`;
  b.querySelector("img").src = s.file;
  b.querySelector("span span").textContent = s.title;
  b.querySelector("small").textContent = s.sub;
  b.dataset.sample = s.id;
  b.onclick = () => loadSample(s);
  E.samples.appendChild(b);
}
async function loadSample(s) {
  if (state.busy) return;
  try {
    setStatus("Loading the sample…");
    const res = await fetch(s.file);
    if (!res.ok) throw new Error(`sample ${s.id}: HTTP ${res.status}`);
    await setImage(await res.blob(), s.file.split("/").pop());
    L.log("sample", { id: s.id });
  } catch (e) { fail(e); }
}
async function setImage(blob, name) {
  if (!blob.type.startsWith("image/") && !/\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(name)) throw new Error(`${name} is not an image.`);
  let bmp;
  try { bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }
  catch (e) { throw new Error(`The browser could not read ${name} as an image.`); }
  if (state.image && state.image.url) URL.revokeObjectURL(state.image.url);
  const url = URL.createObjectURL(blob);
  state.image = { name, bitmap: bmp, width: bmp.width, height: bmp.height, url, bytes: blob.size, simple: {} };
  E.inimg.src = url; E.inimg.hidden = false; E.inempty.hidden = true;
  E.inname.textContent = name;
  E.imginfo.textContent = `${name}: ${bmp.width} x ${bmp.height} px, ${nf(blob.size / 1024)} KB. It will be fitted to a square on gray, as the model expects.`;
  resetOutput();
  E.go.disabled = state.busy || !canRun();
  setStatus(canRun() ? "Ready. Press Generate." : "");
  L.log("image", { name, width: bmp.width, height: bmp.height, bytes: blob.size, type: blob.type });
  await showSimplified();
}
// The image the model gets: the original bitmap, or its simplified copy (web/simplify.js), made once per level.
async function modelSource() {
  const im = state.image, lv = E.simplify.value;
  if (!im || lv === "off") return im && im.bitmap;
  if (!im.simple[lv]) {
    const t0 = performance.now();
    const out = SIMP.simplify(PRE.rgbaOf(im.bitmap), lv);
    const c = new OffscreenCanvas(out.width, out.height);
    c.getContext("2d").putImageData(new ImageData(out.data, out.width, out.height), 0, 0);
    out.url = URL.createObjectURL(await c.convertToBlob({ type: "image/png" }));
    im.simple[lv] = out;
    L.log("simplify", { level: lv, ms: Math.round(performance.now() - t0), size: [out.width, out.height] });
  }
  return im.simple[lv];
}
async function showSimplified() {
  const im = state.image;
  if (!im) return;
  const lv = E.simplify.value;
  if (lv === "off") { E.inimg.src = im.url; E.inname.textContent = im.name; return; }
  E.inname.textContent = `${im.name}, simplifying…`;
  await frame();
  const s = await modelSource();
  if (state.image !== im || E.simplify.value !== lv) return;
  E.inimg.src = s.url;
  E.inname.textContent = `${im.name}, simplified (${lv})`;
}
E.simplify.onchange = () => { L.log("simplify chosen", { level: E.simplify.value }); showSimplified().catch(fail); };
const canRun = () => MOCK || !!state.adapter;
E.file.onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) try { await setImage(f, f.name); } catch (err) { fail(err); }
};
const imageFile = (dt) => dt && [...(dt.files || [])].find((f) => f.type.startsWith("image/"));
document.addEventListener("paste", async (e) => {
  if (state.busy) return;
  const f = imageFile(e.clipboardData);
  if (!f) return;
  e.preventDefault();
  try { await setImage(f, f.name && f.name !== "image.png" ? f.name : "pasted-image.png"); } catch (err) { fail(err); }
});
let dragDepth = 0;
const dragging = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
document.addEventListener("dragenter", (e) => { if (dragging(e)) { dragDepth++; E.drop.classList.add("over"); } });
document.addEventListener("dragleave", (e) => { if (dragging(e) && --dragDepth <= 0) { dragDepth = 0; E.drop.classList.remove("over"); } });
document.addEventListener("dragover", (e) => { if (dragging(e)) e.preventDefault(); });
document.addEventListener("drop", async (e) => {
  if (!dragging(e)) return;
  e.preventDefault();
  dragDepth = 0; E.drop.classList.remove("over");
  if (state.busy) return;
  const f = imageFile(e.dataTransfer) || (e.dataTransfer.files && e.dataTransfer.files[0]);
  if (!f) return;
  try { await setImage(f, f.name); } catch (err) { fail(err); }
});

// --- settings ------------------------------------------------------------------------------------------------
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function initial(id, name) { if (params.get(name) !== null) E[id].value = params.get(name); }
initial("temp", "temp"); initial("simplify", "simplify"); initial("maxtok", "max"); initial("seed", "seed"); initial("size", "size");
E.reseed.onclick = () => { E.seed.value = Math.floor(Math.random() * 1e6); };
function readSettings() {
  const num = (el, d) => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : d; };
  const o = { temperature: clamp(num(E.temp, 0), 0, 2), maxTokens: Math.round(clamp(num(E.maxtok, 8192), 16, MAX_TOKENS)),
    seed: Math.floor(clamp(num(E.seed, 0), 0, 4294967295)), size: +E.size.value || 2048 };
  E.temp.value = o.temperature; E.maxtok.value = o.maxTokens; E.seed.value = o.seed;
  return o;
}

// --- generating ----------------------------------------------------------------------------------------------
const CONTROLS = ["pack", "size", "simplify", "temp", "maxtok", "seed", "reseed", "file", "go"];
function lock(busy) {
  state.busy = busy;
  for (const id of CONTROLS) E[id].disabled = busy || (id === "pack" && !!PACK_OVERRIDE);
  E.go.disabled = busy || !state.image || !canRun();
  E.stop.disabled = !busy;
  E.samples.querySelectorAll("button").forEach((b) => b.disabled = busy);
}
function resetOutput() {
  state.run = null; state.prep = null;
  E.preview.replaceChildren(Object.assign(document.createElement("div"), { className: "empty", textContent: "The SVG draws itself here as the model writes it." }));
  E.raw.textContent = ""; E.outinfo.textContent = ""; E.srcinfo.textContent = ""; E.stats.textContent = "";
  E.outnote.hidden = true; E.copy.disabled = true; E.dl.disabled = true;
  window.__done = undefined;
}

async function generate() {
  if (state.busy || !state.image || !canRun()) return;
  const o = readSettings();
  state.abort = new AbortController();
  o.signal = state.abort.signal;
  lock(true);
  resetOutput();
  const run = state.run = { t0: performance.now(), text: "", n: 0, exact: false, firstAt: 0, firstN: 0, settings: { ...o, signal: undefined }, image: state.image.name };
  const tick = setInterval(showStats, 250);
  let res = null, error = null;
  try {
    const engine = await ensureEngine(o.signal);
    if (o.signal.aborted) throw abortError();
    setStatus("Preparing the image…");
    await frame();
    const t1 = performance.now();
    const pixels = PRE.toPixels(await modelSource(), o.size);
    run.preMs = Math.round(performance.now() - t1);
    L.log("preprocess", { size: o.size, ms: run.preMs, image: [state.image.width, state.image.height], simplify: E.simplify.value });
    run.genAt = performance.now();
    setStatus("Reading the image: vision encoder and prompt…");
    L.log("generate start", { temperature: o.temperature, maxTokens: o.maxTokens, seed: o.seed, size: o.size, mock: MOCK });
    res = await runModel(engine, pixels, o, (text, n) => {
      if (o.signal.aborted) throw abortError();   // an engine that ignores the signal still unwinds at its next token
      run.text = text;
      if (Number.isFinite(n)) { run.n = n; run.exact = true; } else run.n = Math.round(text.length / 3.2);   // no count from the engine: a rough one
      if (!run.firstAt) { run.firstAt = performance.now(); run.firstN = run.n; setStatus("Writing the SVG…"); L.log("first token", { ms: Math.round(run.firstAt - run.genAt) }); }
      if (run.n - (run.loggedN || 0) >= 1000) { run.loggedN = run.n; L.log("progress", { tokens: run.n, chars: text.length, tokPerS: +tokPerS(run).toFixed(1) }); }
      scheduleRender();
    });
  } catch (e) { error = e; }
  clearInterval(tick);
  clearTimeout(renderTimer); renderTimer = 0;
  if (res && typeof res.text === "string" && res.text.length >= run.text.length) run.text = res.text;
  if (res && Number.isFinite(res.tokens)) { run.n = res.tokens; run.exact = true; }
  run.ms = Math.round(performance.now() - run.t0);
  run.stopped = o.signal.aborted || (error && isAbort(error));
  run.tokPerS = res && Number.isFinite(res.tokPerS) && res.tokPerS > 0 ? res.tokPerS : tokPerS(run);
  render(true);
  finish(o, res, error);
  lock(false);
  bar(null);
  E.go.focus({ preventScroll: true });
}

function tokPerS(run) {
  if (!run.firstAt || run.n <= run.firstN) return 0;
  return (run.n - run.firstN) / ((performance.now() - run.firstAt) / 1000);
}
function showStats() {
  const run = state.run;
  if (!run) return;
  const secs = ((run.ms ?? (performance.now() - run.t0)) / 1000).toFixed(1), rate = run.stopped !== undefined && run.tokPerS ? run.tokPerS : tokPerS(run);
  const bits = [];
  bits.push(run.n ? `${run.exact ? "" : "about "}${nf(run.n)} tokens` : "no tokens yet");
  if (rate) bits.push(`${rate.toFixed(1)} tokens/s`);
  bits.push(`${secs} s`);
  if (run.text) bits.push(`${(run.text.length / 1024).toFixed(1)} KB of text`);
  E.stats.textContent = bits.join(" · ");
}

// The preview redraws at most a few times a second, and less often when drawing gets slow (a long SVG).
let renderTimer = 0, lastRender = 0, renderCost = 10;
function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = 0; render(false); }, Math.max(0, lastRender + Math.max(120, renderCost * 3) - performance.now()));
}
function render(final) {
  const run = state.run;
  if (!run) return;
  const t = performance.now();
  const near = E.raw.parentElement.scrollTop + E.raw.parentElement.clientHeight >= E.raw.parentElement.scrollHeight - 40;
  E.raw.textContent = run.text;
  if (near) E.raw.parentElement.scrollTop = E.raw.parentElement.scrollHeight;
  E.srcinfo.textContent = run.text ? `${(run.text.length / 1024).toFixed(1)} KB` : "";
  const p = state.prep = SV.prepare(run.text);
  if (p.ok) {
    E.preview.replaceChildren(SV.forDisplay(p.el));
    E.outinfo.textContent = `${nf(SV.countElements(p.el))} elements${p.complete ? "" : ", still being written"}`;
    const notes = [];
    if (p.removed.count) notes.push("Removed from the SVG for safety: " + Object.entries(p.removed.kinds).map(([k, n]) => `${k}${n > 1 ? " x" + n : ""}`).join(", ") + ".");
    if (p.complete && p.via === "html") notes.push("The model's SVG is not well-formed XML. The preview, Copy and Download use a repaired copy; the SVG text pane shows the original.");
    E.outnote.textContent = notes.join(" ");
    E.outnote.hidden = !notes.length;
    run.removed = p.removed.count;
  }
  E.copy.disabled = E.dl.disabled = !p.ok;
  showStats();
  renderCost = performance.now() - t; lastRender = performance.now();
  if (final) L.log("render", { ok: p.ok, complete: p.complete, via: p.via, removed: p.ok ? p.removed : null, ms: Math.round(renderCost) });
}

function finish(o, res, error) {
  const run = state.run, p = state.prep;
  let why = res && res.stopped;
  let msg, cls = "";
  if (error && !isAbort(error)) {
    fail(error);
  } else {
    const t = `${run.exact ? "" : "about "}${nf(run.n)} tokens in ${(run.ms / 1000).toFixed(1)} s${run.tokPerS ? ` (${run.tokPerS.toFixed(1)} tokens/s)` : ""}`;
    if (run.stopped) { msg = p && p.ok ? `Stopped after ${t}. The SVG so far is kept, with its open tags closed in the preview, Copy and Download.` : "Stopped."; why = "abort"; }
    else if (p && p.ok && p.complete) { msg = `Done: ${t}.`; why = "eos"; }
    else if (run.n >= o.maxTokens * 0.98 || why === "max" || why === "length") { msg = `Stopped at the token limit after ${t}. The SVG is cut off; the open tags are closed in the preview and downloads. Raise Max tokens to let it finish.`; cls = "warn"; why = "max"; }
    else if (p && p.ok) { msg = `The model stopped after ${t} without closing the SVG. The open tags are closed in the preview and downloads.`; cls = "warn"; why = why || "no-close"; }
    else { msg = `The model wrote ${t} but no <svg> element. See the SVG text pane.`; cls = "err"; why = "no-svg"; }
    setStatus(msg, cls);
  }
  const text = p && p.ok ? SV.svgText(p) : null;
  const result = { image: run.image, settings: run.settings, tokens: run.n, tokensExact: run.exact, tokPerS: +run.tokPerS.toFixed(2), ms: run.ms, preMs: run.preMs, stopped: why || (error ? "error" : null),
    complete: !!(p && p.complete), removed: p && p.ok ? p.removed : null, via: p && p.via, chars: run.text.length, svgChars: text ? text.length : 0, error: error && !isAbort(error) ? String(error.message || error) : null, mock: MOCK };
  L.log("result", result);
  window.__done = { ...result, text: run.text, svg: text };
}

function fail(e) {
  console.error(e);
  L.error("failure", { message: String(e && e.message || e), stack: e && e.stack ? String(e.stack).split("\n").slice(0, 4).join(" | ") : "" });
  setStatus(String(e && e.message || e), "err");
  bar(null);
}

// --- output --------------------------------------------------------------------------------------------------
function currentSvg() {
  const run = state.run;
  if (!run) return null;
  const p = SV.prepare(run.text);   // fresh: the preview may be a few hundred ms behind
  if (!p.ok) return null;
  let text = SV.svgText(p);
  // A stopped run's last tag is cut off and the parser drops it, and that tag is often the one the model was stuck
  // in (a path repeating its strokes): keep its text as a comment just before the closing </svg>.
  const tail = p.complete ? "" : p.source.slice(p.source.lastIndexOf(">") + 1).trim();
  if (tail.startsWith("<") && text.endsWith("</svg>"))
    text = text.slice(0, -6) + `\n<!-- cut off mid-tag when generation stopped (${tail.length} characters):\n${tail.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replace(/-(?=-)/g, "- ")}\n-->\n</svg>`;
  return { text, complete: p.complete };
}
E.copy.onclick = async () => {
  const s = currentSvg();
  if (!s) return;
  try { await navigator.clipboard.writeText(s.text); }
  catch (e) {
    const ta = Object.assign(document.createElement("textarea"), { value: s.text });
    ta.style.cssText = "position:fixed;left:-9999px";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand && document.execCommand("copy");
    ta.remove();
    if (!ok) { setStatus("The browser would not let this page copy. Use Download, or select the SVG text pane.", "err"); return; }
  }
  setStatus(`Copied ${nf(s.text.length / 1024)} KB of SVG${s.complete ? "" : " (partial, tags closed)"}.`);
  L.log("copy", { chars: s.text.length, complete: s.complete });
};
E.dl.onclick = () => {
  const s = currentSvg();
  if (!s) return;
  const base = (state.image ? state.image.name : "image").replace(/\.[^.]*$/, "") || "image";
  const a = Object.assign(document.createElement("a"), { download: `${base}${s.complete ? "" : "-partial"}.svg`, href: URL.createObjectURL(new Blob([s.text], { type: "image/svg+xml" })) });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  L.log("download", { name: a.download, chars: s.text.length, complete: s.complete });
};
E.go.onclick = () => generate();
E.stop.onclick = () => { if (state.abort && state.busy) { state.abort.abort(); E.stop.disabled = true; setStatus("Stopping…"); L.log("stop pressed"); } };
document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !E.go.disabled) { e.preventDefault(); generate(); } });
document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => {
  document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("show", p.id === "pane-" + b.dataset.pane));
});

// --- start ---------------------------------------------------------------------------------------------------
E.mocknote.hidden = !MOCK;
lock(false);
refreshPackNote();
if (MOCK) L.log("mock engine on");
else await initGPU();
E.go.disabled = state.busy || !state.image || !canRun();
L.log("page ready", { build: BUILD, mock: MOCK, webgpu: !!navigator.gpu, adapter: !!state.adapter });
window.__usvg.ready = true;
