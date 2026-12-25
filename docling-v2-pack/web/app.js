// Granite Docling, packed: the page. Engine in docling.js, preprocessing in preprocess.js, DocLang in doclang.js.
import { Docling } from "./docling.js";
import { preprocess, promptIds } from "./preprocess.js";
import { Detok } from "./tokenizer.js";
import { parse, wellFormed, renderHTML, toMarkdown, boxes, colorOf, KIND_COLORS } from "./doclang.js";

const BUILD = "2026-12-25-s2";   // keep equal to build.json
const relay = (window.Relay && typeof Relay.start === "function" ? Relay : { start() { return this; }, log() {}, warn() {}, error() {} })
  .start({ page: "docling-v2-pack", build: BUILD }) || { log() {}, warn() {}, error() {} };
const L = {
  log: (m, a) => { try { (relay.log || (() => {}))(m, a); } catch (e) {} },
  warn: (m, a) => { try { (relay.warn || (() => {}))(m, a); } catch (e) {} },
  error: (m, a) => { try { (relay.error || (() => {}))(m, a); } catch (e) {} },
};
fetch("build.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((b) => {
  if (!b || !b.build || b.build === BUILD) return;
  L.warn("stale page", { running: BUILD, current: b.build });
  let tried = null;
  try { tried = sessionStorage.getItem("doclingpack:reloaded-for"); sessionStorage.setItem("doclingpack:reloaded-for", b.build); } catch (e) {}
  if (tried === b.build) return;
  const url = new URL(location.href);
  url.searchParams.set("b", b.build);
  location.replace(url.href);
}).catch(() => {});

const BASE = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/docling-v2-pack/";
const PACKS = { packed: { dir: "int8/", mb: 488 }, full: { dir: "bf16/", mb: 857 } };
const SPACE = "https://huggingface.co/spaces/ibm-granite/granite-docling-v2-playground/resolve/main/data/samples/";
const FULL = "<doclang>";
const SAMPLES = [
  { id: "report", title: "Technical report", sub: "Granite Docling V2", file: "granite-docling-v2-technical-report.jpg" },
  { id: "page-layout", title: "Page layout", sub: "Reading order, 12 types", file: "page-layout.png" },
  { id: "fine-grained", title: "Fine-grained prompt", sub: "[<ocr>, <layout>, <picture>]", file: "page-layout.png", prompt: ["<ocr>", "<picture>", "<layout>"] },
  { id: "tables", title: "Table", sub: "Merged header cells", file: "tables.jpg" },
  { id: "chinese-tables", title: "Chinese tables", sub: "Tables only", file: "chinese-financial-tables.png", prompt: ["<table>", "<layout>"] },
  { id: "formulas", title: "Formulas", sub: "arXiv first page", file: "formulas-arxiv.png" },
  { id: "long-formula", title: "Long formula", sub: "Nine aligned lines", file: "long-formula.png" },
  { id: "code", title: "Code", sub: "Indent + language", file: "code.png" },
  { id: "handwritten", title: "Handwriting", sub: "Engineering notebook, 1974", file: "handwritten-notes.jpg" },
  { id: "lists", title: "Lists", sub: "Markers and numbering", file: "lists-exam.png" },
  { id: "datasheet", title: "Datasheet", sub: "Bourns fuse", file: "bourns-fuse-datasheet.jpg" },
  { id: "japanese", title: "Japanese", sub: "Mixed with Latin", file: "japanese.png" },
  { id: "greek", title: "Greek", sub: "Bank of Greece report", file: "greek.png" },
  { id: "arabic", title: "Arabic scan", sub: "Right to left", file: "arabic-print-scan.jpg" },
  { id: "newspaper", title: "Newspaper", sub: "The Weekly Bulletin", file: "weekly-bulletin.png" },
  { id: "captioning", title: "Captioning", sub: "Plain photograph", file: "captioning.jpg", prompt: ["<detailed>"] },
];
const TASKS = ["<ocr>", "<table>", "<formula>", "<picture>", "<code>", "<layout>", "<detailed>"];

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const state = { adapter: null, device: null, model: null, modelKey: null, pages: [], cur: 0, abort: null, busy: false };
window.__docling = state;

function setStatus(msg, err = false) { $("status").textContent = msg; $("status").className = err ? "err" : ""; }
function bar(v, max = 1) { const b = $("bar"); if (v === null) { b.hidden = true; return; } b.hidden = false; b.max = max; b.value = v; }

// --- UI wiring ---------------------------------------------------------------------------------------
for (const t of TASKS) {
  const l = document.createElement("label");
  l.innerHTML = `<input type="checkbox" value="${t}"> ${t.replace(/[<>]/g, "")}`;
  $("tasks").appendChild(l);
}
for (const s of SAMPLES) {
  const b = document.createElement("button");
  b.innerHTML = `<span>${s.title}</span><small></small>`;
  b.querySelector("small").textContent = s.sub;
  b.onclick = () => runSample(s);
  $("samples").appendChild(b);
}
for (const k of Object.keys(PACKS)) {
  const o = $("model").querySelector(`option[value=${k}]`);
  o.textContent += ` (${PACKS[k].mb >= 1000 ? (PACKS[k].mb / 1000).toFixed(2) + " GB" : PACKS[k].mb + " MB"})`;
}
document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => {
  document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("show", p.id === "pane-" + b.dataset.pane));
});
document.querySelectorAll("#pane-markup .seg button").forEach((b) => b.onclick = () => {
  document.querySelectorAll("#pane-markup .seg button").forEach((x) => x.classList.toggle("on", x === b));
  $("raw").hidden = b.dataset.view !== "raw";
  $("tokens").hidden = b.dataset.view !== "tokens";
  render(true);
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
$("dlmd").onclick = () => download("md");
$("dlhtml").onclick = () => download("html");
$("dldl").onclick = () => download("doclang");
$("legend").innerHTML = Object.entries({ heading: 1, text: 1, picture: 1, caption: 1, table: 1, formula: 1, code: 1, list: 1, page_header: 1 })
  .map(([k]) => `<span><i style="background:${KIND_COLORS[k]}"></i>${k.replace("_", " ")}</span>`).join("");

function promptText(tasks) {
  const sel = tasks || [...document.querySelectorAll("#tasks input:checked")].map((x) => x.value);
  const ordered = TASKS.filter((t) => sel.includes(t));
  return ordered.length ? `${FULL} [${ordered.join(", ")}]` : FULL;
}
function setTasks(list) { document.querySelectorAll("#tasks input").forEach((x) => { x.checked = !!list && list.includes(x.value); }); }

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

async function ensureModel(signal) {
  const key = params.get("pack") || $("model").value;
  if (state.model && state.modelKey === key) return state.model;
  if (state.model) { state.model.destroy(); state.model = null; }
  const dev = await device();
  if (key === "full" && dev.limits.maxStorageBufferBindingSize < 274e6)
    throw new Error("This GPU cannot bind the full model's 274 MB token table in one buffer; use the packed model.");
  const url = params.get("pack") ? new URL(params.get("pack"), location.href).href : BASE + PACKS[key].dir;
  const t0 = performance.now();
  setStatus("Downloading the model…");
  bar(0);
  const m = await Docling.load(dev, url, { signal, onProgress: (n, total) => {
    bar(n, total);
    setStatus(`Downloading the model: ${(n / 1e6).toFixed(0)} of ${(total / 1e6).toFixed(0)} MB (kept by your browser for next time)`);
  } });
  await dev.queue.onSubmittedWorkDone();
  const ms = performance.now() - t0;
  L.log("model loaded", { key, url, ms: Math.round(ms), bytes: m.bytes });
  state.model = m; state.modelKey = key;
  bar(null);
  return m;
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
  ctx.drawImage(src, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
  return { name, canvas: c, width: w, height: h, rgb, text: "", ids: [], stats: null };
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
    if (doc.numPages > 10) setStatus(state.note = `The PDF has ${doc.numPages} pages; converting the first 10.`);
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
    setTasks(s.prompt || null);
    setStatus("Fetching the sample…");
    const res = await fetch(SPACE + s.file);
    if (!res.ok) throw new Error(`sample ${s.file}: HTTP ${res.status}`);
    state.pages = [await imagePage(await res.blob(), s.file)];
    state.cur = 0;
    showPage();
    L.log("sample", { id: s.id });
    await convertAll(s.prompt);
  } catch (e) { fail(e); }
}

// --- conversion --------------------------------------------------------------------------------------
async function convertAll(tasks) {
  if (state.busy || !state.pages.length) return;
  state.busy = true;
  state.abort = new AbortController();
  for (const id of ["go", "model", "file", "route", "maxnew"]) $(id).disabled = true;
  $("stop").disabled = false;
  document.querySelectorAll("#samples button").forEach((b) => b.disabled = true);
  try {
    const m = await ensureModel(state.abort.signal);
    for (let i = 0; i < state.pages.length; i++) {
      if (state.abort.signal.aborted) break;
      state.cur = i;
      showPage();
      await convertPage(m, state.pages[i], promptText(tasks));
    }
  } catch (e) { if (state.abort.signal.aborted && e.name === "AbortError") setStatus("Stopped."); else fail(e); }
  finally {
    state.busy = false;
    for (const id of ["go", "model", "file", "route", "maxnew"]) $(id).disabled = false;
    $("stop").disabled = true;
    document.querySelectorAll("#samples button").forEach((b) => b.disabled = false);
    bar(null);
    const any = state.pages.some((p) => p.text);
    for (const id of ["dlmd", "dlhtml", "dldl"]) $(id).disabled = !any;
    window.__done = { pages: state.pages.map((p) => ({ name: p.name, text: p.text, ids: p.ids, stats: p.stats })) };
  }
}

async function convertPage(m, page, prompt) {
  const signal = state.abort.signal;
  const t0 = performance.now();
  setStatus("Preparing tiles…");
  await new Promise((r) => setTimeout(r, 0));
  const pre = preprocess(page.rgb, page.width, page.height, { image_processor: m.m.processor.image_processor, patch_size: m.cfg.vision_config.patch_size });
  const tPre = performance.now() - t0;
  setStatus(`Vision encoder: 0 of ${pre.tiles} tiles`);
  bar(0, pre.tiles);
  const v = await m.vision(pre, { route: $("route").value, signal, onProgress: (k, n) => { bar(k, n); setStatus(`Vision encoder: ${k} of ${n} tiles`); } });
  const { map } = promptIds(m.vocab, pre, prompt, v.fine, m.m.processor.image_seq_len || 64);
  const dt = new Detok(m.vocab);
  page.text = ""; page.ids = []; page.prompt = prompt;
  setStatus(`Reading the page: ${map.length} prompt tokens`);
  bar(0, map.length);
  let first = 0;
  const out = await m.generate(map, {
    maxNew: +$("maxnew").value, signal,
    onPrefill: (k, n) => bar(k, n),
    onTokens: (all, fresh) => {
      if (!first) { first = performance.now(); bar(null); }
      page.ids = all.slice();
      page.text += dt.push(fresh);
      const tps = all.length > 1 ? (all.length - 1) / ((performance.now() - first) / 1000) : 0;
      setStatus(`Writing DocLang: ${all.length} tokens${tps ? `, ${tps.toFixed(1)} per second` : ""}`);
      render();
    },
  });
  page.text = (page.text + dt.flush()).replace(/<\|end_of_text\|>$/, "");
  page.ids = out.ids;
  const tok = out.ids.length, decS = out.decodeMs / 1000;
  page.stats = { tiles: pre.tiles, grid: `${pre.cols}x${pre.rows}`, route: v.fine ? "fine" : "coarse", router: +v.prob.toFixed(3), promptTokens: out.promptTokens,
    preMs: Math.round(tPre), visionMs: Math.round(v.ms), prefillMs: Math.round(out.prefillMs), tokens: tok, tokPerS: +(tok > 1 ? (tok - 1) / decS : 0).toFixed(1),
    totalS: +((performance.now() - t0) / 1000).toFixed(1), reason: out.reason, model: state.modelKey, prompt };
  L.log("page done", { name: page.name, ...page.stats });
  render(true);
  const why = { eos: "", length: " (stopped at the token limit)", repetition: " (stopped: the model started repeating itself)", stopped: " (stopped)" }[out.reason] || "";
  setStatus(`Done in ${page.stats.totalS} s${why}.`);
  showStats();
}

function showStats() {
  const s = state.pages[state.cur]?.stats;
  $("stats").textContent = s ? `${s.tiles} tiles (${s.grid}${s.tiles > 1 ? " + thumbnail" : ""}) · ${s.route} route, router p=${s.router} · ${s.promptTokens} prompt tokens · ` +
    `vision ${(s.visionMs / 1000).toFixed(1)} s · prefill ${(s.prefillMs / 1000).toFixed(1)} s · ${s.tokens} tokens at ${s.tokPerS}/s` : "";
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

const escH = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function highlight(text) {
  return escH(text).replace(/&lt;location value="(\d+)"\/&gt;/g, '<span class="lc">⌖$1</span>')
    .replace(/(&lt;!\[CDATA\[|\]\]&gt;)/g, '<span class="cd">$1</span>')
    .replace(/(&lt;\/?[a-zA-Z_][\w-]*(?:\s+[\w-]+="[^"]*")*\s*\/?&gt;)/g, '<span class="tg">$1</span>');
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

const cropCache = new WeakMap();   // per page: two different files can share a name
function cropper(page) {
  return (box) => {
    if (!cropCache.has(page)) cropCache.set(page, new Map());
    const crops = cropCache.get(page), key = box.join(",");
    if (crops.has(key)) return crops.get(key);
    const [x0, y0, x1, y1] = box, W = page.width, H = page.height;
    const sx = Math.max(0, x0 / 512 * W), sy = Math.max(0, y0 / 512 * H), sw = Math.min(W - sx, (x1 - x0) / 512 * W), sh = Math.min(H - sy, (y1 - y0) / 512 * H);
    if (sw < 4 || sh < 4) return null;
    const c = document.createElement("canvas");
    const scale = Math.min(1, 900 / sw);
    c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
    c.getContext("2d").drawImage(page.canvas, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.85);
    crops.set(key, url);
    return url;
  };
}

let tokCount = 0;
function draw(full) {
  const p = state.pages[state.cur];
  if (!p) return;
  const doc = parse(p.text);
  if (!$("raw").hidden) $("raw").innerHTML = highlight(p.text);
  if (!$("tokens").hidden && state.model) {
    const box = $("tokens");
    if (full || tokCount > p.ids.length) { box.textContent = ""; tokCount = 0; }
    const dt = new Detok(state.model.vocab), frag = document.createDocumentFragment();
    for (; tokCount < p.ids.length; tokCount++) {
      const s = document.createElement("span");
      s.textContent = dt.piece(p.ids[tokCount]);
      s.title = "id " + p.ids[tokCount];
      frag.appendChild(s);
    }
    box.appendChild(frag);
  }
  drawOverlay(doc);
  const now = performance.now();
  if (full || now - lastFull > 400) {
    lastFull = now;
    $("preview").innerHTML = state.pages.map((pg, i) => (i ? "<hr>" : "") + renderHTML(i === state.cur ? doc : parse(pg.text), { crop: cropper(pg), math })).join("");
  }
}

function drawOverlay(doc) {
  const p = state.pages[state.cur];
  const o = $("overlay"), ctx = o.getContext("2d");
  ctx.clearRect(0, 0, o.width, o.height);
  if (!p || !$("showboxes").checked) return;
  doc = doc || parse(p.text);
  const lw = Math.max(2, p.width / 500);
  ctx.lineWidth = lw;
  ctx.font = `${Math.max(12, p.width / 70)}px system-ui, sans-serif`;
  let n = 0;
  for (const { el, box, depth } of boxes(doc)) {
    const [x0, y0, x1, y1] = box.map((v, i) => v / 512 * (i % 2 ? p.height : p.width));
    const col = colorOf(el.tag);
    ctx.strokeStyle = col;
    ctx.fillStyle = col + "22";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    if (!depth) {
      n++;
      const label = String(n), tw = ctx.measureText(label).width + 6, th = Math.max(12, p.width / 70) + 4;
      ctx.fillStyle = col; ctx.fillRect(x0, y0, tw, th);
      ctx.fillStyle = "#fff"; ctx.fillText(label, x0 + 3, y0 + th - 5);
    }
  }
}

// --- downloads ---------------------------------------------------------------------------------------
function download(kind) {
  const done = state.pages.filter((p) => p.text);
  if (!done.length) return;
  const stem = (done[0].name || "document").replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, "-");
  let blob;
  if (kind === "md") blob = new Blob([done.map((p) => toMarkdown(parse(p.text))).join("\n---\n\n")], { type: "text/markdown" });
  else if (kind === "doclang") {
    const pages = done.map((p) => p.text.replace(/^\s*<doclang[^>]*>|<\/doclang>\s*$/g, ""));
    const isXml = (s) => !new DOMParser().parseFromString(`<doclang>${s}</doclang>`, "application/xml").getElementsByTagName("parsererror").length;
    blob = new Blob(["<doclang>" + pages.map((s) => isXml(s) ? s : wellFormed(s)).join("<page_break/>") + "</doclang>\n"], { type: "application/xml" });
  }
  else {
    const body = done.map((p) => renderHTML(parse(p.text), { crop: cropper(p), math })).join("<hr>");
    blob = new Blob([`<!doctype html><meta charset="utf-8"><title>${escH(stem)}</title>` +
      `<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css">` +
      `<style>body{font:16px/1.5 system-ui,sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:3px 6px}figure img{max-width:100%}.dl-furniture,figcaption{color:#666;font-size:.85em}.dl-list{list-style:none;padding-left:0}</style>${body}`], { type: "text/html" });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${stem}.${kind === "doclang" ? "doclang.xml" : kind}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// --- start -------------------------------------------------------------------------------------------
(async () => {
  const ok = await initGPU().catch((e) => { fail(e); return false; });
  if (!ok) { document.querySelectorAll("button, select, input").forEach((x) => x.disabled = true); return; }
  $("go").disabled = false;
  setStatus("Pick a sample or open a page. The model downloads on first use.");
  const img = params.get("img");   // ?img=URL converts that image (tests)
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
