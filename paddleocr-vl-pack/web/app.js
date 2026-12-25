// PaddleOCR-VL, packed: the page. Engine in paddle.js, preprocessing in preprocess.js, layout model in layout.js
// (onnxruntime-web), output rendering in render.js. Optional: PP-OCRv6 tiny/small from ../../ppocr-pack/web/ for
// the text regions of a page read through the layout model.
import { PaddleVL, prompt } from "./paddle.js";
import { preprocess } from "./preprocess.js";
import { Detok } from "./tokenizer.js";
import { Layout } from "./layout.js";
import { escH, taskHtml, taskMarkdown, regionHtml, regionMarkdown, taskFor, FIGURE, isOtsl } from "./render.js";
import { OVER, planSlices, cutCanvas, joinMarkdown } from "../../page-slices/web/slices.js";

const BUILD = "2026-12-25-s2";   // keep equal to build.json
const relay = (window.Relay && typeof Relay.start === "function" ? Relay : { start() { return this; }, log() {}, warn() {}, error() {} })
  .start({ page: "paddleocr-vl-pack", build: BUILD }) || { log() {}, warn() {}, error() {} };
const L = {
  log: (m, a) => { try { (relay.log || (() => {}))(m, a); } catch (e) {} },
  warn: (m, a) => { try { (relay.warn || (() => {}))(m, a); } catch (e) {} },
  error: (m, a) => { try { (relay.error || (() => {}))(m, a); } catch (e) {} },
};
fetch("build.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((b) => {
  if (!b || !b.build || b.build === BUILD) return;
  L.warn("stale page", { running: BUILD, current: b.build });
  let tried = null;
  try { tried = sessionStorage.getItem("paddlevl:reloaded-for"); sessionStorage.setItem("paddlevl:reloaded-for", b.build); } catch (e) {}
  if (tried === b.build) return;
  const url = new URL(location.href);
  url.searchParams.set("b", b.build);
  location.replace(url.href);
}).catch(() => {});

const params = new URLSearchParams(location.search);
const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/paddleocr-vl-pack/";
const BASE = params.get("packs") ? new URL(params.get("packs"), location.href).href : R2;
// mb: the download (gzip shards, run/shard.py)
export const PACKS = {
  q4: { dir: "q4/", mb: 441, label: "4-bit weights" },
  int8: { dir: "int8/", mb: 794, label: "8-bit weights" },
  bf16: { dir: "full/", mb: 1432, label: "Original bf16 weights" },
};
const LAYOUT_URL = params.get("layout") ? new URL(params.get("layout"), location.href).href : R2 + "layout/pp-doclayoutv4-int8.onnx";
const ORT_DIR = params.get("ort") ? new URL(params.get("ort"), location.href).href : "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const PPOCR = params.get("ppocr") ? new URL(params.get("ppocr"), location.href).href : new URL("../../ppocr-pack/web/", location.href).href;
const TF = "https://huggingface.co/datasets/hf-internal-testing/transformers-synthetic-assets/resolve/main/images/";
const SPACE = "https://huggingface.co/spaces/ibm-granite/granite-docling-v2-playground/resolve/main/data/samples/";
const SAMPLES = [
  { id: "layout", title: "Page with layout", sub: "Layout, then each region", url: TF + "paddle_layout_demo.jpg", mode: "layout" },
  { id: "table", title: "Table", sub: "Table Recognition", url: TF + "paddle_table_recognition.jpg", mode: "ocr", task: "table" },
  { id: "formula", title: "Formula", sub: "Formula Recognition", url: TF + "paddle_general_formula_rec_001.png", mode: "ocr", task: "formula" },
  { id: "chart", title: "Chart", sub: "Chart Recognition", url: TF + "paddle_chart_parsing_02.png", mode: "ocr", task: "chart" },
  { id: "text", title: "Text", sub: "OCR, whole image", url: TF + "paddle_general_ocr_001.png", mode: "ocr", task: "ocr" },
  { id: "invoice", title: "Invoice", sub: "Layout, then each region", url: TF + "invoicehome_template.png", mode: "layout" },
  { id: "arxiv", title: "arXiv page", sub: "Formulas, two columns", url: SPACE + "formulas-arxiv.png", mode: "layout" },
  { id: "zh-tables", title: "Chinese tables", sub: "Financial report", url: SPACE + "chinese-financial-tables.png", mode: "layout" },
  { id: "newspaper", title: "Newspaper", sub: "Many columns", url: SPACE + "weekly-bulletin.png", mode: "layout" },
  { id: "japanese", title: "Japanese", sub: "OCR, whole image", url: SPACE + "japanese.png", mode: "ocr", task: "ocr" },
];
const LABEL_COLORS = { text: "#2563eb", paragraph_title: "#c2410c", doc_title: "#b91c1c", table: "#15803d", display_formula: "#7c3aed",
  inline_formula: "#7c3aed", image: "#0891b2", chart: "#0e7490", header: "#6b7280", footer: "#6b7280", number: "#6b7280",
  figure_title: "#a16207", abstract: "#1d4ed8", reference_content: "#4338ca", footnote: "#6b7280", seal: "#be185d" };
const colorOf = (l) => LABEL_COLORS[l] || "#475569";

const $ = (id) => document.getElementById(id);
const state = { adapter: null, device: null, model: null, modelKey: null, layout: null, ocr: null, ocrKey: null, pages: [], cur: 0, abort: null, busy: false };
window.__paddle = state;

function setStatus(msg, err = false) { $("status").textContent = msg; $("status").className = err ? "err" : ""; }
function bar(v, max = 1) { const b = $("bar"); if (v === null) { b.hidden = true; return; } b.hidden = false; b.max = max; b.value = v; }

// --- UI wiring ---------------------------------------------------------------------------------------
for (const s of SAMPLES) {
  const b = document.createElement("button");
  b.innerHTML = `<span></span><small></small>`;
  b.querySelector("span").textContent = s.title;
  b.querySelector("small").textContent = s.sub;
  b.onclick = () => runSample(s);
  $("samples").appendChild(b);
}
for (const [k, p] of Object.entries(PACKS)) {
  const o = document.createElement("option");
  o.value = k;
  o.textContent = `${p.label} (${p.mb >= 1000 ? (p.mb / 1000).toFixed(2) + " GB" : p.mb + " MB"})`;
  $("model").appendChild(o);
}
$("model").value = params.get("pack") && PACKS[params.get("pack")] ? params.get("pack") : "q4";
for (const id of ["mode", "task", "reader"]) if ([...$(id).options].some((o) => o.value === params.get(id))) $(id).value = params.get(id);
const syncMode = () => { $("taskWrap").hidden = $("mode").value === "layout"; $("readerWrap").hidden = $("mode").value !== "layout"; };
$("mode").onchange = syncMode;
syncMode();
document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => {
  document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("show", p.id === "pane-" + b.dataset.pane));
});
$("showboxes").onchange = () => drawOverlay();
$("stop").onclick = () => { if (state.abort) state.abort.abort(); };
$("go").onclick = () => convertAll();
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  e.target.value = "";   // so the same file can be chosen again
  state.note = "";
  try {
    state.pages = await loadFile(f); state.cur = 0; showPage(); await convertAll();
    if (state.note && !$("status").className) setStatus(`${$("status").textContent} ${state.note}`);   // said again: reading overwrote it
  } catch (err) { fail(err); }
};
$("dlmd").onclick = () => download();

// --- WebGPU ------------------------------------------------------------------------------------------
async function initGPU() {
  if (!navigator.gpu) { $("nogpu").hidden = false; L.warn("no navigator.gpu"); return false; }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) { $("nogpu").hidden = false; L.warn("no adapter"); return false; }
  state.adapter = adapter;
  const info = adapter.info || {};
  L.log("adapter", { vendor: info.vendor, arch: info.architecture, desc: info.description, maxBinding: adapter.limits.maxStorageBufferBindingSize, maxBuffer: adapter.limits.maxBufferSize });
  return true;
}
async function device() {
  if (state.device) return state.device;
  const lim = state.adapter.limits;
  const dev = await state.adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize, maxBufferSize: lim.maxBufferSize } });
  dev.lost.then((i) => { L.error("device lost", { reason: i.reason, message: i.message }); setStatus("The GPU device was lost (" + (i.message || i.reason) + "). Reload the page.", true); state.device = null; state.model = null; });
  dev.addEventListener("uncapturederror", (e) => L.error("gpu error", { message: e.error.message }));
  state.device = dev;
  return dev;
}

async function ensureModel() {
  const key = $("model").value;
  if (state.model && state.modelKey === key) return state.model;
  if (state.model) { state.model.destroy(); state.model = null; }
  const dev = await device();
  if (key === "bf16" && dev.limits.maxStorageBufferBindingSize < 212e6)
    throw new Error("This GPU cannot bind the original model's 212 MB token table in one buffer; use the 8-bit or 4-bit model.");
  const url = BASE + PACKS[key].dir, t0 = performance.now();
  setStatus("Downloading the model…");
  bar(0);
  const m = await PaddleVL.load(dev, url, { signal: state.abort.signal, onProgress: (n, total) => {
    bar(n, total);
    setStatus(`Downloading the model: ${(n / 1e6).toFixed(0)} of ${(total / 1e6).toFixed(0)} MB (kept by your browser for next time)`);
  } });
  await dev.queue.onSubmittedWorkDone();
  L.log("model loaded", { key, url, ms: Math.round(performance.now() - t0) });
  state.model = m; state.modelKey = key;
  bar(null);
  return m;
}

let ortMod = null;
async function ensureLayout() {
  if (state.layout) return state.layout;
  setStatus("Loading onnxruntime-web for the layout model…");
  if (!ortMod) {
    ortMod = await import(ORT_DIR + "ort.all.min.mjs");
    ortMod.env.wasm.wasmPaths = ORT_DIR;
  }
  const t0 = performance.now();
  // R2 serves the model gzipped: content-length is the compressed size and the stream the inflated one (43 MB)
  const load = (ep) => Layout.load(ortMod, LAYOUT_URL, { ep, signal: state.abort.signal, onProgress: (n) => {
    bar(n, Math.max(n, 43.1e6));
    setStatus(`Downloading the layout model: ${(n / 1e6).toFixed(0)} of 43 MB`);
  } });
  let lay;
  try { lay = await load(params.get("layoutEp") || "webgpu"); }
  catch (e) { if (state.abort.signal.aborted) throw e; L.warn("layout webgpu failed, using wasm", { message: String(e.message || e) }); lay = await load("wasm"); }
  L.log("layout loaded", { ep: lay.ep, ms: Math.round(performance.now() - t0) });
  bar(null);
  state.layout = lay;
  return lay;
}

async function ensureOcr(size) {
  if (state.ocr && state.ocrKey === size) return state.ocr;
  setStatus(`Loading PP-OCRv6 ${size}…`);
  const [{ Gpu }, { DetNet }, { RecNet }, { TextPipeline }] = await Promise.all([
    import(PPOCR + "det/gpu.js"), import(PPOCR + "det/engine.js"), import(PPOCR + "rec/engine.js"), import(PPOCR + "pipeline.js")]);
  const gpu = await Gpu.create();
  const det = await DetNet.load(gpu, `${PPOCR}det/models/${size}/`), rec = await RecNet.load(gpu, `${PPOCR}rec/models/${size}/`);
  state.ocr = new TextPipeline({ det, rec, longSide: 960 });
  state.ocrKey = size;
  L.log("ppocr loaded", { size });
  return state.ocr;
}

// --- inputs ------------------------------------------------------------------------------------------
async function imagePage(blob, name) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  return pageFromDrawable(bmp, bmp.width, bmp.height, name);
}
function pageFromDrawable(src, w, h, name) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);   // transparent pixels are white paper, not black
  ctx.drawImage(src, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
  return { name, canvas: c, width: w, height: h, rgb, text: "", regions: null, stats: null };
}
// The slices of a page much longer than wide (page-slices/RESULTS.md), or null to read it whole. The VLM shrinks an image to
// about 1 megapixel (preprocess.js smartResize) and the layout model to 800 x 800 (layout.js).
function slicesOf(canvas) {
  const w = canvas.width, h = canvas.height;
  if (Math.max(w, h) <= OVER * Math.min(w, h)) return null;   // most pages: no pixels copied
  const d = canvas.getContext("2d").getImageData(0, 0, w, h).data, data = new Uint8Array(w * h);
  // transparent pixels count as white paper
  for (let i = 0, j = 0; j < data.length; i += 4, j++) data[j] = 255 + ((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] - 255) * d[i + 3]) / 255;
  return planSlices({ w, h, data });
}
// One slice as a page of its own: { rgb, width, height, x, y }, x and y its place on the page.
function slicePage(page, s) {
  const cv = cutCanvas(page.canvas, s), p = pageFromDrawable(cv, s.w, s.h, page.name);
  cv.width = cv.height = p.canvas.width = p.canvas.height = 0;
  return { rgb: p.rgb, width: s.w, height: s.h, x: s.x, y: s.y };
}
let pdfjs = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("could not load " + src)); document.head.appendChild(s); });
}
async function loadFile(f) {
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
    if (!pdfjs) {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
      pdfjs = window.pdfjsLib;
      pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    const n = Math.min(doc.numPages, 10), pages = [];
    if (doc.numPages > 10) setStatus(state.note = `The PDF has ${doc.numPages} pages; reading the first 10.`);
    for (let i = 1; i <= n; i++) {
      const pg = await doc.getPage(i);
      const vp = pg.getViewport({ scale: 2 });   // 144 DPI
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      pages.push(pageFromDrawable(c, c.width, c.height, `${f.name} p${i}`));
    }
    L.log("pdf", { pages: doc.numPages, used: n });
    return pages;
  }
  return [await imagePage(f, f.name)];
}

async function runSample(s) {
  if (state.busy) return;
  try {
    $("mode").value = s.mode;
    if (s.task) $("task").value = s.task;
    syncMode();
    setStatus("Fetching the sample…");
    const res = await fetch(s.url);
    if (!res.ok) throw new Error(`sample: HTTP ${res.status}`);
    state.pages = [await imagePage(await res.blob(), s.url.split("/").pop())];
    state.cur = 0;
    showPage();
    L.log("sample", { id: s.id });
    await convertAll();
  } catch (e) { fail(e); }
}

// --- reading -----------------------------------------------------------------------------------------
const CONTROLS = ["go", "model", "file", "mode", "task", "reader", "maxnew"];
async function convertAll() {
  if (state.busy || !state.pages.length) return;
  state.busy = true;
  state.abort = new AbortController();
  for (const id of CONTROLS) $(id).disabled = true;
  $("stop").disabled = false;
  document.querySelectorAll("#samples button").forEach((b) => b.disabled = true);
  try {
    const layoutMode = $("mode").value === "layout";
    const reader = $("reader").value;
    // the VLM loads only when something needs it: always in whole-image mode, and in layout mode for tables,
    // formulas, charts and seals, or for text when it is the chosen reader
    const lay = layoutMode ? await ensureLayout() : null;
    const ocr = layoutMode && reader !== "vl" ? await ensureOcr(reader.replace("+vl", "")) : null;
    for (let i = 0; i < state.pages.length; i++) {
      if (state.abort.signal.aborted) break;
      state.cur = i;
      showPage();
      if (layoutMode) await readLayout(ensureModel, lay, ocr, state.pages[i]);
      else await readImage(await ensureModel(), state.pages[i], $("task").value);
    }
  } catch (e) { if (state.abort.signal.aborted) setStatus("Stopped."); else fail(e); }
  finally {
    state.busy = false;
    for (const id of CONTROLS) $(id).disabled = false;
    $("stop").disabled = true;
    document.querySelectorAll("#samples button").forEach((b) => b.disabled = false);
    bar(null);
    $("dlmd").disabled = !state.pages.some((p) => p.text || p.regions);
    window.__done = { pages: state.pages.map((p) => ({ name: p.name, text: p.text, task: p.task, ids: p.ids, stats: p.stats,
      regions: p.regions && p.regions.map(({ label, score, box, order, task, text, reader, ms }) => ({ label, score, box, order, task, text, reader, ms })) })) };
  }
}

// One image (or crop) through the VLM. onText(text) streams.
async function vlRead(m, rgb, w, h, task, onText) {
  const signal = state.abort.signal;
  const t0 = performance.now();
  const pre = preprocess(rgb, w, h, { task });
  const v = await m.vision(pre, { signal });   // { tokens, ms }
  const pr = prompt(pre.gh, pre.gw, task);
  const dt = new Detok(m.vocab);
  let text = "";
  const out = await m.generate(pr, { maxNew: +$("maxnew").value, signal,
    onTokens: (all, fresh) => { text += dt.push(fresh); if (onText) onText(text, all.length); } });
  text += dt.flush();
  return { text, ids: out.ids, reason: out.reason, stats: { grid: `${pre.gw}x${pre.gh}`, patches: pre.gh * pre.gw, promptTokens: out.promptTokens,
    visionMs: Math.round(v.ms || 0), prefillMs: Math.round(out.prefillMs), decodeMs: Math.round(out.decodeMs), tokens: out.ids.length,
    totalMs: Math.round(performance.now() - t0) } };
}

// Text and tables of a very long image are read in slices. A formula, chart or seal is one object, and spotting writes
// positions relative to the image it saw, so those tasks take the image whole; so does a table cut between columns.
async function readImage(m, page, task) {
  const slices = task === "ocr" || (task === "table" && page.height > page.width) ? slicesOf(page.canvas) : null;
  if (!slices) return readWhole(m, page, task);
  L.log("slices", { name: page.name, slices: slices.map((s) => [s.w, s.h, s.crossed]) });
  page.regions = null; page.text = ""; page.task = task;
  const reads = [], n = slices.length;
  const join = (texts) => (texts.every(isOtsl) ? texts.map((t) => t.trim().replace(/(<nl>)?$/, "<nl>")).join("") : joinMarkdown(texts, slices).trim());
  for (let i = 0; i < n && !state.abort.signal.aborted; i++) {
    setStatus(`Part ${i + 1} of ${n}: vision encoder…`);
    await new Promise((r) => setTimeout(r, 0));
    const s = slicePage(page, slices[i]), before = reads.map((r) => r.text);
    reads.push(await vlRead(m, s.rgb, s.width, s.height, task, (text, k) => {
      page.text = join([...before, text]);
      setStatus(`Reading part ${i + 1} of ${n}: ${k} tokens`);
      render();
    }));
  }
  page.text = join(reads.map((r) => r.text));
  page.ids = reads.flatMap((r) => [...r.ids]);
  const sum = (k) => reads.reduce((a, r) => a + r.stats[k], 0), stats = { grid: reads.map((r) => r.stats.grid).join(" + ") };
  for (const k of ["patches", "promptTokens", "visionMs", "prefillMs", "decodeMs", "tokens", "totalMs"]) stats[k] = sum(k);
  const reason = reads.find((r) => r.reason !== "eos")?.reason ?? "eos";
  finishWhole(page, { ...stats, slices: n }, task, reason);
}

async function readWhole(m, page, task) {
  page.regions = null; page.text = ""; page.task = task;
  setStatus("Vision encoder…");
  await new Promise((r) => setTimeout(r, 0));
  let first = 0;
  const r = await vlRead(m, page.rgb, page.width, page.height, task, (text, n) => {
    if (!first) first = performance.now();
    page.text = text;
    const tps = n > 1 ? (n - 1) / ((performance.now() - first) / 1000) : 0;
    setStatus(`Reading: ${n} tokens${tps ? `, ${tps.toFixed(1)} per second` : ""}`);
    render();
  });
  page.text = r.text; page.ids = r.ids;
  finishWhole(page, r.stats, task, r.reason);
}

function finishWhole(page, stats, task, reason) {
  page.stats = { ...stats, task, model: state.modelKey, reason, tokPerS: +(stats.tokens > 1 ? (stats.tokens - 1) / (stats.decodeMs / 1000) : 0).toFixed(1) };
  L.log("page done", { name: page.name, ...page.stats });
  render(true);
  const why = { eos: "", length: " (stopped at the token limit)", repetition: " (stopped: the model started repeating itself)", stopped: " (stopped)" }[reason] || "";
  setStatus(`Done in ${(page.stats.totalMs / 1000).toFixed(1)} s${why}.`);
  showStats();
}

function cropRGB(page, box) {
  const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1]));
  const x1 = Math.min(page.width, Math.ceil(box[2])), y1 = Math.min(page.height, Math.ceil(box[3]));
  const w = x1 - x0, h = y1 - y0;
  if (w < 4 || h < 4) return null;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) rgb.set(page.rgb.subarray(((y0 + y) * page.width + x0) * 3, ((y0 + y) * page.width + x0 + w) * 3), y * w * 3);
  return { rgb, w, h, x0, y0 };
}

// The layout of each slice, its regions moved to the page's pixels and numbered on. A region is cropped from its slice
// (slice, sliceBox), where the neighbouring slice's text is painted over.
async function detectSlices(lay, page, slices) {
  L.log("slices", { name: page.name, slices: slices.map((s) => [s.w, s.h, s.crossed]) });
  const out = [], timing = {}, pages = [];
  for (const [i, s] of slices.entries()) {
    if (state.abort.signal.aborted) break;
    setStatus(`Finding the layout, part ${i + 1} of ${slices.length}…`);
    await new Promise((r) => setTimeout(r, 0));
    const slice = slicePage(page, s), found = await lay.detect(slice.rgb, slice.width, slice.height);
    const { x, y } = slice, first = out.reduce((m, r) => Math.max(m, r.order + 1), 0);
    pages.push(slice);
    for (const r of found) out.push({ ...r, order: r.order + first, slice, sliceBox: r.box,
      box: [r.box[0] + x, r.box[1] + y, r.box[2] + x, r.box[3] + y], quad: r.quad.map(([a, b]) => [a + x, b + y]) });
    for (const [k, v] of Object.entries(found.timing)) timing[k] = (timing[k] || 0) + v;
  }
  return Object.assign(out, { timing, slices: pages });
}

async function readLayout(getModel, lay, ocr, page) {
  const t0 = performance.now();
  page.text = ""; page.task = "layout";
  setStatus("Finding the layout…");
  await new Promise((r) => setTimeout(r, 0));
  const slices = slicesOf(page.canvas);
  const regions = slices ? await detectSlices(lay, page, slices) : await lay.detect(page.rgb, page.width, page.height);
  const timing = regions.timing;
  page.regions = regions.map((r, i) => ({ ...r, i, task: taskFor(r.label), text: "" }));
  L.log("layout", { name: page.name, regions: regions.length, ...timing, ep: lay.ep });
  render(true);
  const todo = page.regions.filter((r) => r.task);
  // "small+vl" / "tiny+vl": a text region goes to the VLM only when the layout model found an inline formula in it
  const hybrid = $("reader").value.endsWith("+vl");
  const inl = page.regions.filter((r) => r.label === "inline_formula").map((r) => [(r.box[0] + r.box[2]) / 2, (r.box[1] + r.box[3]) / 2]);
  const hasInline = (r) => inl.some(([x, y]) => x >= r.box[0] && x <= r.box[2] && y >= r.box[1] && y <= r.box[3]);
  let k = 0, vlTokens = 0, vlMs = 0, vlRegions = 0;
  for (const r of todo) {
    if (state.abort.signal.aborted) break;
    k++;
    setStatus(`Reading region ${k} of ${todo.length} (${r.label})`);
    bar(k - 1, todo.length);
    const c = r.slice ? cropRGB(r.slice, r.sliceBox) : cropRGB(page, r.box);
    if (!c) continue;
    const t1 = performance.now();
    if (ocr && r.task === "ocr" && !(hybrid && hasInline(r))) {
      const cv = document.createElement("canvas");
      cv.width = c.w; cv.height = c.h;
      const id = new ImageData(c.w, c.h);
      for (let i = 0, j = 0; j < c.rgb.length; i += 4, j += 3) { id.data[i] = c.rgb[j]; id.data[i + 1] = c.rgb[j + 1]; id.data[i + 2] = c.rgb[j + 2]; id.data[i + 3] = 255; }
      cv.getContext("2d").putImageData(id, 0, 0);
      const lines = await ocr.run(cv);
      r.text = lines.map((l) => l.text).join("\n");
      r.reader = "ppocr-" + state.ocrKey;
    } else {
      const m = await getModel();
      setStatus(`Reading region ${k} of ${todo.length} (${r.label})`);
      const out = await vlRead(m, c.rgb, c.w, c.h, r.task, (text) => { r.text = text; render(); });
      r.text = out.text; r.reader = "vl";
      vlRegions++;
      vlTokens += out.ids.length;
      vlMs += out.stats.totalMs;
    }
    r.ms = Math.round(performance.now() - t1);
    render();
  }
  const markdown = (rs) => rs.map(regionMarkdown).filter(Boolean).join("\n\n");
  page.joined = slices ? joinMarkdown(regions.slices.map((s) => markdown(page.regions.filter((r) => r.slice === s))), slices).trim() : null;
  page.text = page.joined ?? markdown(page.regions);
  page.stats = { regions: page.regions.length, read: k, layoutMs: timing.run_ms + timing.pre_ms + timing.post_ms, layoutEp: lay.ep, vlRegions, vlTokens, vlMs: Math.round(vlMs),
    totalMs: Math.round(performance.now() - t0), model: state.modelKey, reader: ocr ? "PP-OCRv6 " + $("reader").value.replace("+vl", ", VLM for inline math") : "vl" };
  L.log("page done", { name: page.name, ...page.stats });
  bar(null);
  render(true);
  setStatus(`Done in ${(page.stats.totalMs / 1000).toFixed(1)} s: ${page.stats.regions} regions.`);
  showStats();
}

function showStats() {
  const s = state.pages[state.cur]?.stats;
  if (!s) { $("stats").textContent = ""; return; }
  $("stats").textContent = s.regions !== undefined
    ? `${s.regions} regions · layout ${(s.layoutMs / 1000).toFixed(1)} s (${s.layoutEp}) · text regions read by ${s.reader === "vl" ? "PaddleOCR-VL" : s.reader} · ${s.vlRegions} regions and ${s.vlTokens} tokens through the VLM in ${(s.vlMs / 1000).toFixed(1)} s · total ${(s.totalMs / 1000).toFixed(1)} s`
    : `${s.patches} patches (${s.grid}) · ${s.promptTokens} prompt tokens · vision ${(s.visionMs / 1000).toFixed(1)} s · prefill ${(s.prefillMs / 1000).toFixed(1)} s · ${s.tokens} tokens at ${s.tokPerS}/s`;
}

function fail(e) {
  console.error(e);
  L.error("failure", { message: String(e && e.message || e), stack: e && e.stack ? String(e.stack).split("\n").slice(0, 4).join(" | ") : "" });
  setStatus(String(e && e.message || e), true);
  bar(null);
}

// --- rendering ---------------------------------------------------------------------------------------
function showPage() {
  const p = state.pages[state.cur];
  $("origEmpty").hidden = !!p;
  const pg = $("pages");
  pg.innerHTML = "";
  if (state.pages.length > 1) state.pages.forEach((x, i) => {
    const b = document.createElement("button");
    b.textContent = "p" + (i + 1);
    b.className = i === state.cur ? "on" : "";
    b.onclick = () => { state.cur = i; showPage(); };
    pg.appendChild(b);
  });
  if (!p) return;
  const c = $("orig");
  c.width = p.width; c.height = p.height;
  c.getContext("2d").drawImage(p.canvas, 0, 0);
  const o = $("overlay");
  o.width = p.width; o.height = p.height;
  render(true);
  showStats();
}

let raf = 0, lastFull = 0;
function render(force = false) {
  if (force) { cancelAnimationFrame(raf); raf = 0; draw(true); return; }
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; draw(false); });
}

let katexState = "none";
function ensureKatex() {
  if (katexState !== "none") return;
  katexState = "loading";
  const css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css";
  document.head.appendChild(css);
  loadScript("https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js").then(() => { katexState = "ready"; render(true); }).catch(() => { katexState = "failed"; });
}
function math(tex, display) {
  if (katexState === "ready") {
    try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" }); } catch (e) { /* fall through */ }
  } else ensureKatex();
  return `<code>${escH(display ? "$$" + tex + "$$" : "$" + tex + "$")}</code>`;
}

function cropper(page) {
  const cache = page._crops || (page._crops = new Map());
  return (box) => {
    const key = box.join(",");
    if (cache.has(key)) return cache.get(key);
    const [x0, y0, x1, y1] = box, sw = x1 - x0, sh = y1 - y0;
    if (sw < 4 || sh < 4) return null;
    const c = document.createElement("canvas"), scale = Math.min(1, 900 / sw);
    c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
    c.getContext("2d").drawImage(page.canvas, x0, y0, sw, sh, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.85);
    cache.set(key, url);
    return url;
  };
}

function rawText(p) {
  if (!p.regions) return p.text;
  return p.regions.map((r) => `[${r.order}] ${r.label}${r.task ? ` → ${r.reader === "vl" || !r.reader ? (r.task === "ocr" ? "OCR" : r.task) : r.reader}` : ""}\n${r.text || (FIGURE.has(r.label) ? "(picture)" : "")}`).join("\n\n");
}

function draw(full) {
  const p = state.pages[state.cur];
  if (!p) return;
  $("raw").textContent = rawText(p);
  drawOverlay();
  const now = performance.now();
  if (full || now - lastFull > 400) {
    lastFull = now;
    $("preview").innerHTML = state.pages.map((pg, i) => (i ? "<hr>" : "") +
      (pg.regions ? pg.regions.map((r) => regionHtml(r, math, cropper(pg))).join("") : taskHtml(pg.task, pg.text, math))).join("");
  }
}

function drawOverlay() {
  const p = state.pages[state.cur];
  const o = $("overlay"), ctx = o.getContext("2d");
  ctx.clearRect(0, 0, o.width, o.height);
  $("legend").innerHTML = "";
  if (!p || !p.regions || !$("showboxes").checked) return;
  const lw = Math.max(2, p.width / 500), fs = Math.max(12, p.width / 70);
  ctx.lineWidth = lw;
  ctx.font = `${fs}px system-ui, sans-serif`;
  const seen = new Set();
  for (const r of p.regions) {
    const col = colorOf(r.label);
    seen.add(r.label);
    ctx.strokeStyle = col;
    ctx.fillStyle = col + "22";
    ctx.beginPath();
    r.quad.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    const label = String(r.order + 1), tw = ctx.measureText(label).width + 6, th = fs + 4;
    ctx.fillStyle = col; ctx.fillRect(r.box[0], r.box[1], tw, th);
    ctx.fillStyle = "#fff"; ctx.fillText(label, r.box[0] + 3, r.box[1] + th - 5);
  }
  $("legend").innerHTML = [...seen].map((k) => `<span><i style="background:${colorOf(k)}"></i>${escH(k.replace(/_/g, " "))}</span>`).join("");
}

// --- download ----------------------------------------------------------------------------------------
function download() {
  const done = state.pages.filter((p) => p.text || p.regions);
  if (!done.length) return;
  const stem = (done[0].name || "document").replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, "-");
  const md = done.map((p) => p.regions ? p.joined ?? p.regions.map(regionMarkdown).filter(Boolean).join("\n\n") : taskMarkdown(p.task, p.text)).join("\n\n---\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([md + "\n"], { type: "text/markdown" }));
  a.download = `${stem}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// --- start -------------------------------------------------------------------------------------------
(async () => {
  const ok = await initGPU().catch((e) => { fail(e); return false; });
  if (!ok) { document.querySelectorAll("button, select, input").forEach((x) => x.disabled = true); return; }
  $("go").disabled = false;
  setStatus("Pick a sample or open an image or PDF. The model downloads on first use.");
  const img = params.get("img");   // ?img=URL reads that image (tests)
  if (img) {
    try {
      const res = await fetch(new URL(img, location.href));
      state.pages = [await imagePage(await res.blob(), img.split("/").pop())];
      state.cur = 0; showPage();
      if (params.get("maxnew")) $("maxnew").innerHTML += `<option selected>${+params.get("maxnew")}</option>`;
      await convertAll();
    } catch (e) { fail(e); }
  }
  const auto = params.get("auto");
  if (auto) {
    const s = SAMPLES.find((x) => x.id === auto);
    if (s) runSample(s);
  }
})();
