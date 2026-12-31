
import { PaddleOcrService } from "https://esm.sh/ppu-paddle-ocr@5.8.3/web";
import * as pdfjsLib from "https://esm.sh/pdfjs-dist@6.0.227";

/* pdf.js needs an explicit worker URL; module worker is fine over http(s) (SharePoint), not file://. */
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://esm.sh/pdfjs-dist@6.0.227/build/pdf.worker.min.mjs";
/* pdf.js 6 decodes JBIG2 and JPEG 2000 images with WebAssembly it fetches from wasmUrl.
   Without it those images are skipped with only a console warning, which drops the
   foreground of scanned (MRC) PDFs: a JPEG background with the text in a JBIG2 mask on
   top rendered as the background alone. cMaps, standard fonts and ICC profiles load from
   the same package. The version must match the import above. */
const PDFJS_ASSETS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.0.227/";
const PDF_DOC_OPTS = {
  wasmUrl: PDFJS_ASSETS + "wasm/",
  cMapUrl: PDFJS_ASSETS + "cmaps/", cMapPacked: true,
  standardFontDataUrl: PDFJS_ASSETS + "standard_fonts/",
  iccUrl: PDFJS_ASSETS + "iccs/",
};


const BUILD = "2026-12-31-tinyasr"; /* keep equal to anything-to-text_build.json */
const relay = (window.Relay || { start() { return this; }, log() {}, warn() {}, error() {} }).start({ page: "anything-to-text", build: BUILD });
window.a2tRelay = relay; /* the transcriber module below logs through the same relay */
/* With logging on (?log=1), count the GPU buffers every engine creates and destroys, so the log shows live
   GPU memory after each page. A buffer left to the garbage collector stays counted, which is what WebKit
   charges the tab for. An iPhone run died after 8 pages and its log held nothing past startup (2026-12-17). */
const gpuMem = (() => {
  if (!relay.active || typeof GPUDevice === "undefined" || typeof GPUBuffer === "undefined") return null;
  const live = new WeakMap();
  let bytes = 0, count = 0, peak = 0;
  const create = GPUDevice.prototype.createBuffer, destroy = GPUBuffer.prototype.destroy;
  GPUDevice.prototype.createBuffer = function (d) {
    const b = create.call(this, d);
    live.set(b, d.size); bytes += d.size; count++; if (bytes > peak) peak = bytes;
    return b;
  };
  GPUBuffer.prototype.destroy = function () {
    const n = live.get(this);
    if (n !== undefined) { live.delete(this); bytes -= n; count--; }
    return destroy.call(this);
  };
  const mb = v => Math.round(v / 1048576);
  return () => ({ gpu_mb: mb(bytes), gpu_buffers: count, gpu_peak_mb: mb(peak) });
})();
/* a cached copy of an older build reloads itself once */
fetch("anything-to-text_build.json", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(b => {
  if (!b || !b.build || b.build === BUILD) return;
  relay.warn("stale page", { running: BUILD, current: b.build });
  let tried = null;
  try { tried = sessionStorage.getItem("a2t:reloaded-for"); sessionStorage.setItem("a2t:reloaded-for", b.build); } catch (e) {}
  if (tried === b.build) return;
  const url = new URL(location.href);
  url.searchParams.set("b", b.build);
  location.replace(url.href);
}).catch(() => {});

const $ = s => document.querySelector(s);
const statusEl = $("#status"), etaEl = $("#eta"), pagesEl = $("#pages");
const estimateBtn = $("#estimate"), runBtn = $("#run"), stopBtn = $("#stop"), clearBtn = $("#clear"), resetBtn = $("#reset");
const copyBtn = $("#copy"), txtBtn = $("#txt"), mdBtn = $("#md"), jsonBtn = $("#json"), htmlBtn = $("#html");
const showJsonBtn = $("#show-json"), showHtmlBtn = $("#show-html");
const overlay = $("#overlay"), ovBody = $("#ov-body"), ovTitle = $("#ov-title"), ovClose = $("#ov-close");
const setStatus = m => { statusEl.textContent = m; console.log("[status]", m); };

const SECONDS_PER_PAGE = 10;   /* skill estimate: ~10s/page on CPU */
const LOAD_SECONDS = 6;        /* one-time model load */
const INDRA_SECONDS_PER_PAGE = 1;  /* Indra on WebGPU: 0.1-0.5 s per page warm, plus rendering */
const INDRA_LOAD_SECONDS = 4;
const TINY_SECONDS_PER_PAGE = 2;   /* Indra Tiny on WebGPU; without WebGPU it runs on the CPU, about a minute a page */
const TINY_CPU_SECONDS_PER_PAGE = 60;
const TINY_LOAD_SECONDS = 1;
const PLEIAS_SECONDS_PER_PAGE = 3; /* Pleias-OCR on WebGPU: a guess until it is timed on a real GPU */
const PLEIAS_LOAD_SECONDS = 5;
const OCRIA_SECONDS_PER_PAGE = 4;  /* OCRia-nano in single-threaded WebAssembly: 1-8 s per scanned page; about 1 s on WebGPU */
const OCRIA_LOAD_SECONDS = 10;
const NEMOTRON_SECONDS_PER_PAGE = 40; /* Nemotron Parse on WebGPU: encoder plus about 1-3k decoder tokens per dense page */
const NEMOTRON_LOAD_SECONDS = 60;
const PACKED_SECONDS_PER_PAGE = 2; /* packed PP-OCRv6 on WebGPU: detector plus recognizer, plus rendering */
const PACKED_LOAD_SECONDS = 3;

const paddles = {};            /* tier -> lazy PaddleOcrService */
let pages = [];                /* { id, image, kind, render, status, text, lines, meanConf, ms, error, alt } -- alt: the compare model's reading */
let nextIndex = 0;             /* pointer to the next unprocessed page */
const pdfDocs = [];            /* keep pdf documents alive so lazy page render works */

/* ---------- memory ----------
   Pages are read one at a time, and nothing a reading makes outlives it except the text and
   a small preview. A canvas keeps its pixels until the garbage collector reaches it, and
   WebKit counts every live canvas against one fixed budget per page, which the collector
   does not see; a page rendered at 200 DPI is about 15 MB, and its tiles and orientation
   copies add as much again. A 113-page scan crashed Safari on an iPhone before this
   (2026-12-17). So each canvas is emptied as soon as the reading is done with it, and the
   pdf.js page drops its decoded images. */
function freeCanvas(cv) { if (cv && cv.width) { cv.width = 0; cv.height = 0; } }
async function releasePdfPage(pg) {
  if (pg.kind !== "pdf" || !pg.pdfDoc) return;
  try {
    (await pg.getPdfPage()).cleanup();
    await pg.pdfDoc.cleanup(true);   /* the worker's caches too; keepLoadedFonts, so text pages do not re-add fonts */
  } catch (e) { console.warn("[memory] pdf cleanup", pg.image, e); }
}

/* ---------- OCR model selection ----------
   PP-OCRv6 in two tiers (medium was dropped: Indra reads better at a fraction of its
   35M parameters); weights stream from Hugging Face on first run.
   The 50-language recognition dictionary is fetched from inference.yml at init time
   because it contains non-ASCII characters that cannot live in this ASCII-only page.
   Set USE_V6 = false to fall back to the bundled PP-OCRv5 mobile (English only). */
const USE_V6 = true;
const HF_BASE = "https://huggingface.co/PaddlePaddle";
const V6_TIERS = {
  tiny:   { det: HF_BASE + "/PP-OCRv6_tiny_det_onnx/resolve/main/inference.onnx",
            rec: HF_BASE + "/PP-OCRv6_tiny_rec_onnx/resolve/main/inference.onnx",
            yml: HF_BASE + "/PP-OCRv6_tiny_rec_onnx/resolve/main/inference.yml" },
  small:  { det: HF_BASE + "/PP-OCRv6_small_det_onnx/resolve/main/inference.onnx",
            rec: HF_BASE + "/PP-OCRv6_small_rec_onnx/resolve/main/inference.onnx",
            yml: HF_BASE + "/PP-OCRv6_small_rec_onnx/resolve/main/inference.yml" },
};

function unquoteYaml(s) {
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'");
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') return s.slice(1, -1).replace(/\\(.)/g, "$1");
  return s;
}
/* Pull PostProcess.character_dict (a YAML list) out of a PaddleX inference.yml. */
function parseCharacterDict(yml) {
  const lines = yml.split(/\r?\n/);
  let i = lines.findIndex(l => /^\s*character_dict\s*:/.test(l));
  if (i < 0) throw new Error("character_dict not found in inference.yml");
  const out = [];
  for (i = i + 1; i < lines.length; i++) {
    const m = lines[i].match(/^\s*-\s?(.*)$/);
    if (!m) break;
    out.push(unquoteYaml(m[1]));
  }
  return out;
}
async function loadV6Dict(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("dictionary fetch HTTP " + res.status);
  const chars = parseCharacterDict(await res.text());
  if (chars.length < 100) throw new Error("dictionary parse produced only " + chars.length + " entries");
  /* PaddleOCR's CTC label layout for a use_space_char model (every PP-OCRv6 multilingual
     rec head is one) is  [blank] + character_dict + [space]  so numClasses === glyphs + 2.
     The inference.yml character_dict lists ONLY the real glyphs: neither the leading blank
     nor the trailing space is in it.

     ppu-paddle-ocr's decodeResults (core/recognition/ctc.js) auto-prepends the blank ONLY
     when (dict.length === numClasses - 1). Handing it the raw glyph list (length
     numClasses - 2) fails that test, so no blank is prepended and every class index
     resolves one slot early -> the uniform +1 shift. Appending the space sentinel makes
     dict.length === numClasses - 1, the decoder prepends the blank, and the layout lines
     up: index 0 = blank, 1..glyphs = real chars, last index = space (the decoder emits a
     literal space for its lastDictIndex class regardless of the stored value).

     Dict is returned as UTF-8 bytes because _loadResource treats a STRING as a URL to
     fetch and only accepts an ArrayBuffer as inline content. */
  chars.push(" ");
  console.log("[dict] v6 glyphs:", chars.length - 1, "| passing entries:", chars.length, "| expected model numClasses:", chars.length + 1);
  return new TextEncoder().encode(chars.join("\n")).buffer;
}

/* ---------- Indra engine ----------
   Indra OCR (datalab-to/indra-ocr) ported to WebGPU in oaustegard/experiments
   indra-browser. It deskews and turns the page, finds lines, reads them, and orders them
   with its own reading-order model, then writes the page as Markdown (headings,
   paragraphs, lists, tables). The core pack is about 2.3 MB gzipped; recognizers for other
   scripts and the n-gram word models load the first time a page needs them. The module
   and weights are served from austegard.com with CORS, so previews load them too.
   Math: with the Math select on Auto, a 90 KB classifier looks at every line of the first
   page Indra reads; only when it flags a line is the math reader (about 8 MB) fetched,
   and flagged lines it reads confidently come back as LaTeX ($...$, display equations as
   $$...$$). On fetches both at once; Off fetches neither. */
const INDRA_BASE = "https://austegard.com/experiments/indra-browser/web/";
/* indra-browser keeps its weights on R2 (austegard-media), not in the Pages bundle; the bucket's CORS allows
   austegard.com. The old models/mix8/ path under INDRA_BASE now returns 404. */
const INDRA_MODELS = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/indra-browser/models/mix8/";
let indra = null;              /* lazy Indra reader */
let indraLoading = null;
/* The page reads with two models when Compare is on: the primary ("tier") and the compare
   model ("ocr-vs"). Engine functions take the model name rather than reading a select. */
const tierSel = document.getElementById("tier"), vsSel = document.getElementById("ocr-vs");
const OCR_LABEL = { indra: "Indra", indratiny: "Indra Tiny", pleias: "Pleias-OCR", ocria: "OCRia-nano-1", tiny: "PP-OCRv6 tiny", small: "PP-OCRv6 small", tesseract: "Tesseract", nemotron: "Nemotron 3.5 Parse" };
function primaryModel() { return tierSel.value; }
function compareModel() { const v = vsSel.value; return v && v !== tierSel.value ? v : null; }
/* Tesseract on WebGPU: the tesseract-gpu experiment's reader, loaded from the experiments site on first use. */
const TESS_OCR = "https://austegard.com/experiments/tesseract-gpu/web/ocr.js";
let tess = null, tessLoading = null;
async function ensureTesseract() {
  if (tess) return tess;
  if (!tessLoading) {
    tessLoading = (async () => {
      setStatus("Loading Tesseract (layout engine and the fine-tuned English model, first run)...");
      const { createReader } = await import(window.TESS_OCR_URL || TESS_OCR);
      tess = await createReader({ model: "eng-ft" });
      relay.log("tesseract ready", { model: tess.name });
      return tess;
    })();
    tessLoading.catch(() => { tessLoading = null; });
  }
  return tessLoading;
}
function mathMode() { const el = document.getElementById("math"); return el ? el.value : "auto"; }
document.getElementById("math").onchange = () => {
  relay.log("math mode", { mode: mathMode() });
  if (indra) indra.setMath(mathMode());
};
async function ensureIndra() {
  if (indra) return indra;
  if (!indraLoading) {
    indraLoading = (async () => {
      setStatus("Loading Indra OCR (about 2.3 MB on first run)...");
      const mod = await import(INDRA_BASE + "indra.js");
      const r = await mod.Indra.load(INDRA_MODELS, {
        math: mathMode(),
        log: m => {
          console.log("[indra]", m);
          if (/math/.test(m)) { relay.log("indra: " + m); setStatus("Indra: " + m); }
        },
      });
      r.furniture = true;      /* keep running headers and footers: this tool extracts all text */
      return r;
    })();
  }
  try {
    indra = await indraLoading;
    console.log("[indra] ready on", indra.gpu.label || "WebGPU");
    relay.log("indra ready", { gpu: indra.gpu.label || "WebGPU", ms: Math.round(indra.loadMs), math: indra.mathMode });
    return indra;
  } catch (e) {
    /* no WebGPU, or the load failed: readOcr switches that model's select to PP-OCRv6 */
    indraLoading = null;
    indraError = (e && e.message) || String(e);
    console.error("[indra] load failed; falling back to PP-OCRv6", e);
    relay.error("indra load failed", { e: indraError });
    return null;
  }
}
let indraError = null;

/* ---------- Indra Tiny engine ----------
   Datalab's Indra Tiny (datalab-to/indra-tiny, Apache-2.0): six ONNX models, 952 KB, read by
   oaustegard/experiments indra-tiny, a JS port of indra-ocr 1.3.1's pipeline that runs the
   graphs on its own WGSL kernels (or a CPU executor without WebGPU). Latin, Cyrillic, Greek,
   Devanagari and Bengali; layout, reading order and tables (tsr_split + tsr_rel) as Markdown.
   The same page object as Indra's, so recognizeIndra reads it. */
const TINY_BASE = "https://austegard.com/experiments/indra-tiny/web/";
const TINY_MODELS = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/indra-tiny/models/";   /* R2, like INDRA_MODELS */
let tinyReader = null, tinyLoading = null;
async function ensureIndraTiny() {
  if (tinyReader) return tinyReader;
  if (!tinyLoading) {
    tinyLoading = (async () => {
      setStatus("Loading Indra Tiny (952 KB on first run)...");
      const mod = await import(window.TINY_URL || TINY_BASE + "tiny.js");
      let r;
      try { r = await mod.IndraTiny.load(TINY_MODELS, { log: m => console.log("[indra-tiny]", m), furniture: true }); }
      catch (e) {
        relay.warn("indra tiny: WebGPU failed, using the CPU", { e: (e && e.message) || String(e) });
        r = await mod.IndraTiny.load(TINY_MODELS, { log: m => console.log("[indra-tiny]", m), furniture: true, backend: "cpu" });
      }
      relay.log("indra tiny ready", { backend: r.backend, gpu: r.gpuLabel || null, ms: Math.round(r.loadMs) });
      return r;
    })();
    tinyLoading.catch(() => { tinyLoading = null; });
  }
  tinyReader = await tinyLoading;
  return tinyReader;
}
/* ---------- Pleias-OCR engine ----------
   PleIAs' Pleias-OCR 2.0.0 (MIT): 14 small networks for direction, lines, script, text, formulas,
   handwriting and layout, read by oaustegard/experiments pleias-ocr, a JS port of its Python pipeline
   that runs them on webgpu-kit with 8-bit weights from R2. worker.js there downloads the files and sets the
   memory budget (lower on phones); here it runs on the main thread, like the other engines. The page object
   is Indra's, so recognizeIndra reads it. */
const PLEIAS_RUNTIME = "https://experiments.austegard.com/pleias-ocr/web/worker.js";
const PLEIAS_MODELS = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/pleias-ocr/v2-int8/";
let pleias = null, pleiasLoading = null;
async function ensurePleias() {
  if (pleias) return pleias;
  if (!pleiasLoading) {
    pleiasLoading = (async () => {
      setStatus("Loading Pleias-OCR (about 10 MB on first run)...");
      const t0 = performance.now(), mod = await import(window.PLEIAS_URL || PLEIAS_RUNTIME);
      if (!(await mod.hasWebGPU())) throw new Error("this browser has no WebGPU");
      const waiting = new Map();
      let calls = 0;
      const handle = mod.createRuntime(m => {
        if (m.type === "log") { console.log("[pleias]", m.message, m.attrs || ""); return; }
        if (m.type === "fetch") { if (pleias && !m.done) setStatus("Pleias-OCR needs another model for this page: " + (m.loaded / 1e6).toFixed(1) + " MB..."); return; }
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
      });
      const call = (op, args) => new Promise((resolve, reject) => { const id = ++calls; waiting.set(id, { resolve, reject }); handle({ id, op, ...args }); });
      await call("load", { base: window.PLEIAS_MODELS_URL || PLEIAS_MODELS });
      relay.log("pleias ready", { ms: Math.round(performance.now() - t0) });
      return {
        backend: "gpu",
        async read(gray) {
          const page = await call("read", { gray, options: { furniture: true } });   /* this tool extracts all text */
          const t = page.timings || {};
          if (t.reduced) relay.warn("pleias read at reduced size", { w: gray.w, h: gray.h });
          return { ...page, timings: { ...t, total_ms: t.total, rec_ms: t.rec, math_ms: t.math } };
        },
      };
    })();
    pleiasLoading.catch(() => { pleiasLoading = null; });
  }
  pleias = await pleiasLoading;
  return pleias;
}
/* RGBA canvas -> 8-bit gray with OpenCV's RGB->GRAY weights in fixed point: 14-bit, the conversion
   Indra was scored with, or the 15-bit one PleIAs' code uses. */
const GRAY14 = [4899, 9617, 1868, 14], GRAY15 = [9798, 19235, 3735, 15];
function canvasToGray(canvas, [R, G, B, bits] = GRAY14) {
  const w = canvas.width, h = canvas.height;
  const rgba = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = (rgba[4 * i] * R + rgba[4 * i + 1] * G + rgba[4 * i + 2] * B + (1 << (bits - 1))) >> bits;
  return { w, h, data: g };
}
async function recognizeIndra(pg, canvas, reader = indra, engine = "indra") {
  const page = await reader.read(canvasToGray(canvas, engine === "pleias" ? GRAY15 : GRAY14));
  /* boxes are [x0, y0, x1, y1] in the upright page Indra read; a page it turned by 90 or
     270 degrees has its width and height swapped */
  const [sw, sh] = page.vertical ? [page.size[1], page.size[0]] : page.size;
  pg.pageW = sw; pg.pageH = sh;
  const items = page.lines.map(l => ({
    text: l.text, confidence: l.conf,
    box: { x: l.box[0], y: l.box[1], width: l.box[2] - l.box[0], height: l.box[3] - l.box[1] },
  }));
  buildResult(pg, items, "ocr", null);
  /* Indra's reading-order model replaces the geometric orderer, and the card shows its
     Markdown, which joins lines into paragraphs and keeps headings and tables */
  pg.lines = page.lines.map(l => l.text);
  pg.words = wordBoxes(items, sw, sh);
  /* boxes of a page Indra turned are in the turned frame, not the preview's */
  pg.turned = !!(page.rotation || page.vertical);
  pg.rotation = page.rotation || 0;
  pg.markdown = page.markdown;
  pg.text = page.markdown || pg.lines.join("\n");
  pg.engine = engine;
  console.log("[" + engine + "]", pg.image, page.lines.length + " lines", page.rotation ? "turned " + page.rotation : "", page.skew ? "skew " + page.skew : "", page.timings);
  const t = page.timings || {};
  relay.log(engine + " page", { image: pg.image, lines: page.lines.length, math: reader.mathMode ?? null, backend: reader.backend ?? "gpu", total_ms: t.total_ms != null ? Math.round(t.total_ms) : null, math_lines: t.math_lines ?? null,
                            math_used: t.math_used ?? null, math_ms: t.math_ms != null ? Math.round(t.math_ms) : null,
                            rec_ms: t.rec_ms != null ? Math.round(t.rec_ms) : null });
}

/* ---------- OCRia-nano engine ----------
   OCRia-nano-1 (LlamaIndex, 8.1M parameters) as LiteParse runs it: line detector, script
   router, four recognizers (Latin, world scripts, right-to-left, CJK) and LayoutNet, which
   finds tables (rows, columns, spanning cells), headings and lists and writes Markdown.
   It runs in LiteParse's own WebAssembly build (Apache-2.0, from jsdelivr) on one CPU
   thread, so it needs no WebGPU. The weights come packed to int8 from oaustegard/experiments
   ocria-pack and are rebuilt into the files LiteParse loads; the module hands each canvas
   to LiteParse as a one-page image PDF. Weights: OCRia-nano-1 Model License (modified
   OpenRAIL-M), use restrictions included; see the ocria-pack NOTICE.
   With WebGPU the same nets run instead from WGSL kernels (ocria-pack web/gpu) with a JS port
   of LiteParse's OCR page logic: about 4 MB, several times faster, no LiteParse runtime. That
   path has no LayoutNet, so it returns text lines (ordered here like the other line models)
   instead of Markdown tables. ?ocria=wasm forces the WebAssembly path; if the GPU path fails
   to load, this session falls back to it. */
const OCRIA_OCR = "https://austegard.com/experiments/ocria-pack/web/ocria.js";
const OCRIA_GPU = "https://austegard.com/experiments/ocria-pack/web/gpu/ocria-gpu.js";
let ocria = null, ocriaLoading = null;
function ocriaWantsGpu() {
  if (!navigator.gpu) return false;
  try { if (new URLSearchParams(location.search).get("ocria") === "wasm") return false; } catch (e) {}
  return true;
}
async function loadOcriaWasm() {
  setStatus("Loading OCRia-nano-1 (LiteParse WebAssembly runtime and packed weights, about 14 MB on first run)...");
  const { loadOcria } = await import(window.OCRIA_OCR_URL || OCRIA_OCR);
  const r = await loadOcria({ layout: true, scripts: ["world", "rtl", "cjk"], log: m => console.log("[ocria]", m) });
  r.kind = "wasm";
  return r;
}
async function ensureOcria() {
  if (ocria) return ocria;
  if (!ocriaLoading) {
    ocriaLoading = (async () => {
      let r = null;
      if (ocriaWantsGpu()) {
        try {
          setStatus("Loading OCRia-nano-1 on WebGPU (packed weights, about 4 MB on first run)...");
          const { loadOcriaGpu } = await import(window.OCRIA_GPU_URL || OCRIA_GPU);
          r = await loadOcriaGpu({ scripts: ["world", "rtl", "cjk"] });
          r.kind = "gpu";
        } catch (e) {
          console.warn("[ocria] WebGPU path failed, using WebAssembly", e);
          relay.error("ocria gpu load failed, using wasm", { e: String((e && e.message) || e) });
          r = null;
        }
      }
      if (!r) r = await loadOcriaWasm();
      relay.log("ocria ready", { kind: r.kind, ms: Math.round(r.loadMs), pack_bytes: r.packBytes ?? null });
      return r;
    })();
    ocriaLoading.catch(e => {
      ocriaLoading = null;
      relay.error("ocria load failed", { e: String((e && e.message) || e) });
    });
  }
  return (ocria = await ocriaLoading);
}
async function recognizeOcria(pg, canvas) {
  if (ocria.kind === "gpu") {
    const t0 = performance.now();
    const lines = await ocria.read(canvas);
    pg.pageW = canvas.width; pg.pageH = canvas.height;
    const items = lines.map(l => ({ text: l.text, confidence: l.confidence,
      box: { x: l.bbox[0], y: l.bbox[1], width: l.bbox[2] - l.bbox[0], height: l.bbox[3] - l.bbox[1] } }));
    buildResult(pg, items, "ocr", null);
    pg.engine = "ocria";
    const ms = Math.round(performance.now() - t0);
    console.log("[ocria]", pg.image, ms + "ms", items.length + " lines (WebGPU)");
    relay.log("ocria page", { kind: "gpu", image: pg.image, w: canvas.width, h: canvas.height, lines: items.length, ms });
    return;
  }
  const page = await ocria.read(canvas);
  pg.pageW = page.width; pg.pageH = page.height;
  buildResult(pg, page.items, "ocr", null);
  /* LiteParse's reading order and Markdown (tables as HTML, headings, lists) replace the geometric orderer */
  pg.lines = page.items.map(it => it.text);
  pg.words = wordBoxes(page.items, page.width, page.height);
  pg.markdown = page.markdown;
  pg.text = page.markdown || pg.lines.join("\n");
  pg.engine = "ocria";
  console.log("[ocria]", pg.image, Math.round(page.ms) + "ms", page.items.length + " items", page.blocks.length + " blocks");
  relay.log("ocria page", { image: pg.image, w: page.width, h: page.height, items: page.items.length,
                            blocks: page.blocks.length, ms: Math.round(page.ms) });
}

/* ---------- Nemotron Parse engine ----------
   NVIDIA Nemotron 3.5 Parse (631M parameters): a C-RADIOv4-SO400M ViT reads the page at up to 1664 x 2048, a convolution
   neck shrinks its patch features by 4, and a 10-layer decoder, reading them as a prefix, writes the page block
   by block: box, class (Title, Text, Table, Picture, Page-header, ...) and Markdown text, tables as HTML.
   The engine is oaustegard/experiments nemotron-parse-pack web/engine (hand-written WGSL); the weights come
   packed to 8 bits from R2 and are kept by the browser's Cache API.
   Needs WebGPU. Weights under the OpenMDW License 1.1 (permissive; NOTICE in nemotron-parse-pack). */
const NEMOTRON_ENGINE = "https://austegard.com/experiments/nemotron-parse-pack/web/engine/nemotron.js";
const NEMOTRON_PACK = "https://model-packs.austegard.workers.dev/nemotron-parse-pack/v35i8/";
let nemo = null, nemoLoading = null;
/* A phone reads at half size (1024 x 832), as nemotron-parse-pack's own page does: at full size the engine
   holds about 1.5 GB of GPU memory, which closed an iPhone tab (nemotron-parse-pack RESULTS.md finding 6).
   4,096 tokens, also as there: each doubling of the decoder's cache past that costs up to 346 MB more. */
const NEMOTRON_PHONE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const NEMOTRON_MAX_TOKENS = 4096;
async function ensureNemotron() {
  if (nemo) return nemo;
  if (!navigator.gpu) throw new Error("Nemotron Parse needs WebGPU, which this browser lacks");
  if (!nemoLoading) {
    nemoLoading = (async () => {
      setStatus("Loading Nemotron 3.5 Parse (packed weights, 561 MB on first use, then kept by the browser)...");
      const { NemotronParse } = await import(window.NEMOTRON_ENGINE_URL || NEMOTRON_ENGINE);
      const t0 = performance.now();
      const m = await NemotronParse.load({ base: window.NEMOTRON_PACK_URL || NEMOTRON_PACK,
        onProgress: ({ phase, loaded, total }) => setStatus(phase === "download"
          ? "Loading Nemotron 3.5 Parse: " + Math.round(loaded / 1e6) + " of " + Math.round(total / 1e6) + " MB..."
          : "Loading Nemotron 3.5 Parse: copying weights to the GPU...") });
      relay.log("nemotron ready", { ms: Math.round(performance.now() - t0), info: m.info || null });
      return m;
    })();
    nemoLoading.catch(e => { nemoLoading = null; relay.error("nemotron load failed", { e: String((e && e.message) || e) }); });
  }
  return (nemo = await nemoLoading);
}
async function recognizeNemotron(pg, canvas) {
  const t0 = performance.now();
  let n = 0;
  const r = await nemo.parse(canvas, { maxTokens: NEMOTRON_MAX_TOKENS, ...(NEMOTRON_PHONE ? { size: { height: 1024, width: 832 } } : {}),
    onToken: () => { if (++n % 64 === 0) setStatus("OCR " + pg.image + " (Nemotron Parse): " + n + " tokens written..."); } });
  pg.pageW = canvas.width; pg.pageH = canvas.height;
  /* one item per block with text; the decoder's block order is its reading order */
  const plain = t => t.replace(/<[^>]+>/g, " ").replace(/[#*_`|]+/g, " ").replace(/\s+/g, " ").trim();
  const items = r.blocks.filter(b => b.text && b.text.trim()).map(b => ({ text: plain(b.text), confidence: 1,
    box: { x: b.bbox[0], y: b.bbox[1], width: b.bbox[2] - b.bbox[0], height: b.bbox[3] - b.bbox[1] } }));
  buildResult(pg, items, "ocr", null);
  pg.lines = items.map(it => it.text);
  pg.words = wordBoxes(items, canvas.width, canvas.height);
  /* Markdown in the decoder's block order: titles and section headers as headings, tables as Markdown tables;
     text the model read inside pictures is left out */
  pg.markdown = r.blocks.filter(b => b.text && b.text.trim() && b.cls !== "Picture" && b.cls !== "Chart")
    .map(b => b.cls === "Title" && !b.text.startsWith("#") ? "# " + b.text
      : b.cls === "Section-header" && !b.text.startsWith("#") ? "## " + b.text : b.text).join("\n\n");
  pg.text = pg.markdown || pg.lines.join("\n");
  pg.engine = "nemotron";
  const ms = r.ms || {};
  relay.log("nemotron page", { image: pg.image, w: canvas.width, h: canvas.height, blocks: r.blocks.length, tokens: r.tokens.length,
                               encode_ms: ms.encode != null ? Math.round(ms.encode) : null, decode_ms: ms.decode != null ? Math.round(ms.decode) : null,
                               total_ms: Math.round(performance.now() - t0) });
}

/* ---------- packed PP-OCRv6 engine ----------
   The same PP-OCRv6 tiny/small models as the onnxruntime-web path below, repacked to int8
   weights and run by hand-written WGSL kernels (oaustegard/experiments ppocr-pack): about
   1.6 MB (tiny) / 6.3 MB (small) over the wire against 6.2 / 31 MB of ONNX. Used whenever
   WebGPU has an adapter and a PP-OCRv6 tier is chosen; if it cannot load, this session
   drops to onnxruntime-web. ?ort=1 forces that path. */
const PACKED_BASE = "https://austegard.com/experiments/ppocr-pack/web/";
const packedNets = {};         /* tier -> { pipe, loadMs } */
const packedLoading = {};
let packedGpu = null;
let packedFailed = false;
function usePacked(tier) {
  if (packedFailed || !navigator.gpu) return false;
  try { if (new URLSearchParams(location.search).get("ort") === "1") return false; } catch (e) {}
  return tier === "tiny" || tier === "small";
}
const PACKED_MB = { tiny: "1.6", small: "6.3" };
async function ensurePacked(tier) {
  if (packedNets[tier]) return packedNets[tier];
  if (!packedLoading[tier]) {
    packedLoading[tier] = (async () => {
      setStatus("Loading PP-OCRv6 " + tier + " (packed int8, about " + PACKED_MB[tier] + " MB on first run)...");
      const t0 = performance.now();
      const [{ Gpu }, { DetNet }, { RecNet }, { TextPipeline }] = await Promise.all(
        ["det/gpu.js", "det/engine.js", "rec/engine.js", "pipeline.js"].map(f => import(PACKED_BASE + f)));
      if (!packedGpu) packedGpu = await Gpu.create();
      const det = await DetNet.load(packedGpu, PACKED_BASE + "det/models/" + tier + "/");
      const rec = await RecNet.load(packedGpu, PACKED_BASE + "rec/models/" + tier + "/");
      const loadMs = performance.now() - t0;
      return { pipe: new TextPipeline({ det, rec, longSide: SINGLE_MAX }), loadMs };
    })();
  }
  try {
    packedNets[tier] = await packedLoading[tier];
    console.log("[packed] ready:", tier, Math.round(packedNets[tier].loadMs) + " ms");
    relay.log("packed ocr ready", { tier, ms: Math.round(packedNets[tier].loadMs) });
    return packedNets[tier];
  } catch (e) {
    packedLoading[tier] = null;
    packedFailed = true;
    console.error("[packed] load failed; falling back to onnxruntime-web", e);
    relay.error("packed ocr load failed, using onnxruntime-web", { tier, e: String((e && e.message) || e) });
    setStatus("The packed engine could not start (" + ((e && e.message) || e) + "); using onnxruntime-web instead.");
    return null;
  }
}
/* a reader that sends one canvas through the packed pipeline, returning the {text, confidence, box} items the page works with */
const packedReader = tier => async canvas => {
  const net = packedNets[tier];
  const t0 = performance.now();
  const lines = await net.pipe.run(canvas);
  const items = lines.map(l => {
    const xs = l.box.map(q => q[0]), ys = l.box.map(q => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { text: l.text, confidence: l.score, box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } };
  }).filter(it => it.text && it.text.length);
  const t = lines.timing || {};
  relay.log("packed page", { tier, w: canvas.width, h: canvas.height, lines: items.length,
    ms: Math.round(performance.now() - t0), det_ms: Math.round(t.det_ms || 0), post_ms: Math.round(t.post_ms || 0),
    crop_ms: Math.round(t.crop_ms || 0), rec_ms: Math.round(t.rec_ms || 0) });
  return items;
};

/* ---------- model ---------- */
/* one onnxruntime-web service per tier, so a primary and a compare model can both be loaded */
async function ensurePaddle(tier) {
  if (!V6_TIERS[tier]) tier = "small";
  if (paddles[tier]) return paddles[tier];
  let paddle = null;
  try {
    let opts = {};
    if (USE_V6) {
      const urls = V6_TIERS[tier];
      setStatus("Loading PP-OCRv6 " + tier + " dictionary...");
      const dict = await loadV6Dict(urls.yml);
      setStatus("Loading PP-OCRv6 " + tier + " weights (first run, may take a moment)...");
      opts = { model: { detection: urls.det, recognition: urls.rec, charactersDictionary: dict } };
    } else {
      setStatus("Loading PP-OCRv5 mobile weights (first run, ~10s)...");
    }
    paddle = new PaddleOcrService(opts);
    await paddle.initialize();
    console.log("[ocr] PaddleOcrService initialized; model:", USE_V6 ? "PP-OCRv6 " + tier : "PP-OCRv5 mobile");
  } catch (e) {
    console.error("[ocr] init failed", e);
    throw e;
  }
  return (paddles[tier] = paddle);
}

/* ---------- intake ---------- */
function addImage(file) {
  const id = pages.length;
  pages.push({
    id, image: file.name || ("image-" + (id + 1)), kind: "image",
    origin: file.a2tOrigin || null,   /* set by the document engine for an image taken out of a document */
    status: "pending", text: "", lines: [], segments: [], pageW: 0, pageH: 0,
    meanConf: 0, ms: 0, error: null, source: null, preview: null, forceOcr: false, forceText: false,
    render: async () => {
      const bmp = await createImageBitmap(file);
      const cv = document.createElement("canvas");
      cv.width = bmp.width; cv.height = bmp.height;
      cv.getContext("2d").drawImage(bmp, 0, 0);
      bmp.close && bmp.close();
      return cv;
    },
  });
}

/* ---------- PDF layers ----------
   "flat" reads a page the way a viewer shows it: every image in the content stream plus
   the appearance of each annotation, including filled-in form fields that were never
   flattened. "separate" splits a page that has annotations into two entries, the page
   content alone ("content") and the annotations alone ("annots"), so a filled form can
   be read apart from its blank template. Pages without annotations stay one entry. */
function pdfLayerMode() { const el = document.getElementById("pdflayers"); return el && el.value === "separate" ? "separate" : "flat"; }
const LAYER_SUFFIX = { flat: "", content: " (page content)", annots: " (fields & annotations)" };

async function addPdf(file) {
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf, ...PDF_DOC_OPTS }).promise;
  pdfDocs.push(doc);
  const label = file.name || "document.pdf";
  const mode = pdfLayerMode();
  console.log("[pdf]", label, "pages:", doc.numPages, "layers:", mode);
  if (mode === "separate") setStatus("Checking " + doc.numPages + " page(s) for form fields and annotations...");
  for (let p = 1; p <= doc.numPages; p++) {
    const pageNo = p;
    let layers = ["flat"];
    if (mode === "separate") {
      const anns = visibleAnnotations(await (await doc.getPage(pageNo)).getAnnotations({ intent: "display" }));
      if (anns.length) layers = ["content", "annots"];
    }
    for (const layer of layers) {
      pages.push({
        id: pages.length, image: label + " p." + pageNo + LAYER_SUFFIX[layer], kind: "pdf", layer,
        status: "pending", text: "", lines: [], segments: [], pageW: 0, pageH: 0,
        meanConf: 0, ms: 0, error: null, source: null, preview: null, forceOcr: false, forceText: false,
        pdfDoc: doc, getPdfPage: () => doc.getPage(pageNo),
        render: async (scale) => {
          const pdfPage = await doc.getPage(pageNo);
          const viewport = pdfPage.getViewport({ scale });
          return renderPdfCanvas(pdfPage, viewport, layer);
        },
      });
    }
  }
}

function renderPdfOnce(pdfPage, viewport, annotationMode) {
  const cv = document.createElement("canvas");
  cv.width = Math.round(viewport.width); cv.height = Math.round(viewport.height);
  return pdfPage.render({ canvasContext: cv.getContext("2d", { willReadFrequently: true }), viewport, annotationMode })
    .promise.then(() => cv);
}
/* AnnotationMode.ENABLE paints every annotation's appearance stream onto the canvas.
   pdf.js's default (ENABLE_FORMS) expects an HTML form layer on top, which this page
   does not build. The annotations-only layer is the difference between the page with
   and without annotations: pixels the annotations did not change become white. */
async function renderPdfCanvas(pdfPage, viewport, layer) {
  const AM = pdfjsLib.AnnotationMode;
  if (layer === "content") return renderPdfOnce(pdfPage, viewport, AM.DISABLE);
  if (layer !== "annots") return renderPdfOnce(pdfPage, viewport, AM.ENABLE);
  const [full, bare] = await Promise.all([renderPdfOnce(pdfPage, viewport, AM.ENABLE), renderPdfOnce(pdfPage, viewport, AM.DISABLE)]);
  const fctx = full.getContext("2d", { willReadFrequently: true });
  const f = fctx.getImageData(0, 0, full.width, full.height);
  const b = bare.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, bare.width, bare.height).data;
  const d = f.data;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.abs(d[i] - b[i]) + Math.abs(d[i + 1] - b[i + 1]) + Math.abs(d[i + 2] - b[i + 2]) < 24) {
      d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255;
    }
  }
  fctx.putImageData(f, 0, 0);
  freeCanvas(bare);
  return full;
}

/* Annotations a viewer would show: not flagged Hidden (2) or NoView (32). Popups and
   links carry no visible text of their own. */
function visibleAnnotations(anns) {
  return (anns || []).filter(a => a && !((a.annotationFlags || 0) & (2 | 32))
    && a.subtype !== "Popup" && a.subtype !== "Link");
}
/* The text an annotation shows on the page: a text or choice field's value, a check box
   or radio button's state, a FreeText note's contents. */
function annotationText(a) {
  if (a.subtype === "Widget") {
    if (a.fieldType === "Tx" || a.fieldType === "Ch") {
      const v = a.fieldValue;
      return Array.isArray(v) ? v.join(", ") : (typeof v === "string" ? v : "");
    }
    if (a.fieldType === "Btn" && a.checkBox) return a.fieldValue && a.fieldValue !== "Off" && a.fieldValue === a.exportValue ? "\u2612" : "\u2610";
    if (a.fieldType === "Btn" && a.radioButton) return a.fieldValue && a.fieldValue === a.buttonValue ? "\u25C9" : "\u25CB";
    return "";
  }
  if (a.subtype === "FreeText") {
    if (Array.isArray(a.textContent) && a.textContent.length) return a.textContent.join("\n");
    return (a.contentsObj && a.contentsObj.str) || "";
  }
  return "";
}
/* Annotation text as {text, box, confidence} items in canvas pixels, one item per line
   of a multi-line value, so it merges with the text layer and flows through the same
   reading-order step. */
async function extractAnnotText(pdfPage, viewport) {
  const items = [];
  for (const a of visibleAnnotations(await pdfPage.getAnnotations({ intent: "display" }))) {
    const t = annotationText(a);
    if (!t || !t.trim() || !a.rect) continue;
    const r = viewport.convertToViewportRectangle(a.rect);
    const x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]);
    const w = Math.abs(r[2] - r[0]), h = Math.abs(r[3] - r[1]);
    const lines = t.split(/\r\n|\r|\n/).filter(s => s.trim());
    const lh = h / Math.max(1, lines.length);
    lines.forEach((s, i) => items.push({ text: s, confidence: 1, box: { x, y: y + i * lh, width: w, height: lh } }));
  }
  return items;
}

async function accept(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  paused = false;
  setStatus("Reading input...");
  for (const f of files) {
    try {
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name || "")) await addPdf(f);
      else if (f.type.startsWith("image/")) addImage(f);
      else console.warn("[skip] unsupported type", f.name, f.type);
    } catch (e) {
      console.error("[intake] failed for", f.name, e);
      setStatus("Could not read " + (f.name || "a file") + ": " + (e && e.message || e));
      /* a card for it too: the status line moves on as soon as another file is read */
      addImage(f);
      pages[pages.length - 1].render = async () => { throw e; };
    }
  }
  renderPages();
  refreshControls();
  estimate();
  autoRun();
}

/* ---------- estimate (skill step 1) ---------- */
function estimate() {
  const remaining = pages.length - nextIndex;
  if (!pages.length) { etaEl.textContent = ""; return; }
  const cost = m => m === "indra" ? remaining * INDRA_SECONDS_PER_PAGE + (indra ? 0 : INDRA_LOAD_SECONDS)
    : m === "indratiny" ? remaining * ((tinyReader ? tinyReader.backend === "gpu" : !!navigator.gpu) ? TINY_SECONDS_PER_PAGE : TINY_CPU_SECONDS_PER_PAGE) + (tinyReader ? 0 : TINY_LOAD_SECONDS)
    : m === "pleias" ? remaining * PLEIAS_SECONDS_PER_PAGE + (pleias ? 0 : PLEIAS_LOAD_SECONDS)
    : m === "ocria" ? remaining * ((ocria ? ocria.kind === "gpu" : ocriaWantsGpu()) ? 1 : OCRIA_SECONDS_PER_PAGE) + (ocria ? 0 : OCRIA_LOAD_SECONDS)
    : m === "nemotron" ? remaining * NEMOTRON_SECONDS_PER_PAGE + (nemo ? 0 : NEMOTRON_LOAD_SECONDS)
    : m === "tesseract" ? remaining * PACKED_SECONDS_PER_PAGE + (tess ? 0 : PACKED_LOAD_SECONDS)
    : usePacked(m) ? remaining * PACKED_SECONDS_PER_PAGE + (packedNets[m] ? 0 : PACKED_LOAD_SECONDS)
    : remaining * SECONDS_PER_PAGE + (paddles[m] ? 0 : LOAD_SECONDS);
  const secs = cost(primaryModel()) + (compareModel() ? cost(compareModel()) : 0);
  const mins = secs / 60;
  const eta = mins >= 1 ? (mins.toFixed(1) + " min") : (secs + " s");
  let msg = pages.length + " page(s); " + remaining + " pending; about " + eta + " of processing.";
  etaEl.textContent = msg;
  console.log("[estimate]", msg);
}

/* ---------- OCR ---------- */
function clampDpi() {
  const v = parseInt($("#dpi").value, 10);
  return Math.min(400, Math.max(72, isNaN(v) ? 200 : v));
}

/* Group boxes into lines by vertical proximity, then sort top-to-bottom, left-to-right.
   Returns an array of line strings. This is the single-column primitive that the
   column-aware orderer composes per column band. */
function lineify(group) {
  if (!group.length) return [];
  const heights = group.map(r => r.box.height).filter(h => h > 0).sort((a, b) => a - b);
  const medH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
  const tol = Math.max(4, medH * 0.6);
  const byY = group.slice().sort((a, b) => a.box.y - b.box.y);
  const lines = [];
  for (const r of byY) {
    let line = null;
    for (const L of lines) { if (Math.abs(L.y - r.box.y) <= tol) { line = L; break; } }
    if (!line) { line = { y: r.box.y, items: [] }; lines.push(line); }
    line.items.push(r);
  }
  lines.sort((a, b) => a.y - b.y);
  return lines.map(L => {
    L.items.sort((a, b) => a.box.x - b.box.x);
    if (lineSink) lineSink.push(...L.items);
    return L.items.map(r => r.text).join(" ");
  });
}
/* While set, lineify appends each line's boxes in the order it emits them, which is the
   order of the words in the text readingOrder returns: buildResult uses it for word boxes. */
let lineSink = null;
/* One normalized box per word, in text order. A word's box is its share of the line box,
   by character offset: close enough on printed text to point at the word. */
function wordBoxes(items, W, H) {
  const out = [];
  for (const r of items) {
    if (!r || !r.box || typeof r.text !== "string") continue;
    const n = r.text.length || 1, re = /\S+/g;
    let m;
    while ((m = re.exec(r.text))) out.push({ t: m[0], x: (r.box.x + r.box.width * m.index / n) / W, y: r.box.y / H,
                                             w: r.box.width * m[0].length / n / W, h: r.box.height / H });
  }
  return out;
}

/* Auto-detect column gutters with a 2-D occupancy projection. A multi-column page has a
   vertical channel that is empty over most of the page HEIGHT; a height-weighted 1-D
   histogram is fooled by the handful of full-width elements (title, byline, section
   headers) that cross that channel at a few y's. So instead we tile the content box into
   rows and, per x-bin, count how many distinct rows hold any text: a gutter bin occupies
   far fewer rows than the column bins flanking it. The search is bounded to the content
   span [minX,maxX] (margins excluded by construction) and a candidate gutter is accepted
   only if tall columns flank it on BOTH sides (rejecting ragged right edges). Returns []
   (single column) when sparse or channel-free - the safe default the manual Columns
   control overrides. */
function detectColumnCuts(boxed, pageW) {
  if (boxed.length < 12) return [];
  const minX = Math.min.apply(null, boxed.map(r => r.box.x));
  const maxX = Math.max.apply(null, boxed.map(r => r.box.x + r.box.width));
  const minY = Math.min.apply(null, boxed.map(r => r.box.y));
  const maxY = Math.max.apply(null, boxed.map(r => r.box.y + r.box.height));
  const spanX = maxX - minX, spanY = maxY - minY;
  if (spanX <= 0 || spanY <= 0) return [];
  const BINS = 120, binW = spanX / BINS;
  const heights = boxed.map(r => r.box.height).filter(h => h > 0).sort((a, b) => a - b);
  const medH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
  const ROWS = Math.max(8, Math.min(240, Math.round(spanY / Math.max(4, medH))));
  const rowH = spanY / ROWS;
  const occ = Array.from({ length: BINS }, () => new Uint8Array(ROWS));
  for (const r of boxed) {
    const x0 = Math.max(0, Math.floor((r.box.x - minX) / binW));
    const x1 = Math.min(BINS - 1, Math.floor((r.box.x + r.box.width - minX) / binW));
    const y0 = Math.max(0, Math.floor((r.box.y - minY) / rowH));
    const y1 = Math.min(ROWS - 1, Math.floor((r.box.y + r.box.height - minY) / rowH));
    for (let b = x0; b <= x1; b++) { const col = occ[b]; for (let rr = y0; rr <= y1; rr++) col[rr] = 1; }
  }
  const rowCount = occ.map(col => { let s = 0; for (let i = 0; i < col.length; i++) s += col[i]; return s; });
  const peak = rowCount.slice().sort((a, b) => b - a)[Math.floor(BINS * 0.1)] || 1;
  const thresh = Math.max(1, peak * 0.25);    /* gutter bin: <25% of a column's row count
                                                 (loose enough to survive several full-width
                                                 headers crossing the channel) */
  const hi = peak * 0.5;                       /* a real column flank reaches >=50% of peak */
  const minRun = Math.max(2, Math.round(BINS * 0.015));
  const runs = [];
  let run = null;
  const close = () => { if (run) { runs.push(run); run = null; } };
  for (let i = 0; i < BINS; i++) { if (rowCount[i] <= thresh) { run ? (run.e = i) : (run = { s: i, e: i }); } else close(); }
  close();
  const cuts = [];
  for (const rn of runs) {
    if ((rn.e - rn.s + 1) < minRun) continue;
    if (!rowCount.slice(0, rn.s).some(v => v >= hi)) continue;
    if (!rowCount.slice(rn.e + 1).some(v => v >= hi)) continue;
    cuts.push(minX + ((rn.s + rn.e + 1) / 2) * binW);
  }
  return cuts.slice(0, 3);   /* up to 4 columns; more than that is almost always noise */
}

/* Column-aware reading order. With no cuts it is exactly the old single-column behaviour.
   With cuts, boxes that straddle a gutter (titles, full-width section headers, wide
   figures) are treated as band breaks: the page is sliced into horizontal stripes at each
   full-width element, and within every stripe the columns are emitted left-to-right, each
   line-grouped top-to-bottom. So a paper reads title -> left col -> right col -> next
   full-width header -> left col ..., instead of zig-zagging across the gutter. */
function orderByColumns(boxed, cuts) {
  if (!cuts.length) return lineify(boxed);
  const cx = r => r.box.x + r.box.width / 2;
  const cy = r => r.box.y + r.box.height / 2;
  const spans = r => cuts.some(c => r.box.x < c - 1 && r.box.x + r.box.width > c + 1);
  const colOf = r => { let i = 0; while (i < cuts.length && cx(r) >= cuts[i]) i++; return i; };
  const full = boxed.filter(spans).sort((a, b) => cy(a) - cy(b));
  const colBoxes = boxed.filter(r => !spans(r));
  const out = [];
  const emitStripe = (yTop, yBot) => {
    for (let ci = 0; ci <= cuts.length; ci++) {
      const g = colBoxes.filter(r => colOf(r) === ci && cy(r) >= yTop && cy(r) < yBot);
      for (const ln of lineify(g)) out.push(ln);
    }
  };
  let prevY = -Infinity;
  for (const f of full) {
    const fy = cy(f);
    emitStripe(prevY, fy);
    for (const ln of lineify([f])) out.push(ln);
    prevY = fy;
  }
  emitStripe(prevY, Infinity);
  return out;
}

/* Reading order over flattened boxes, honoring the Columns control (auto-detect, or a
   fixed 1/2/3). Used for OCR output and for geometric text-layer ordering. */
function readingOrder(items, opts) {
  opts = opts || {};
  const boxed = (items || []).filter(r => r && r.box && typeof r.text === "string" && r.text.length);
  if (!boxed.length) return (items || []).map(r => (r && r.text) || "").filter(Boolean);
  const pageW = opts.pageW || (boxed.reduce((m, r) => Math.max(m, r.box.x + r.box.width), 0) || 1);
  const mode = opts.columns || "auto";
  let cuts;
  if (mode === "auto") cuts = detectColumnCuts(boxed, pageW);
  else { const n = Math.max(1, parseInt(mode, 10) || 1); cuts = []; for (let i = 1; i < n; i++) cuts.push((pageW * i) / n); }
  return orderByColumns(boxed, cuts);
}

/* Preserve pdf.js's own emission order (content-stream order, which for born-digital
   documents is usually correct column-by-column reading order), only chunking the run
   sequence into lines where the baseline shifts. The escape hatch for pages where the
   geometric reorder does worse than the source's native order. */
function pdfOrderLines(items) {
  const seq = (items || []).filter(r => r && typeof r.text === "string" && r.text.length);
  if (!seq.length) return [];
  const heights = seq.map(r => (r.box ? r.box.height : 0)).filter(h => h > 0).sort((a, b) => a - b);
  const medH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
  const tol = Math.max(4, medH * 0.6);
  const lines = [];
  let cur = null, lastY = null;
  for (const r of seq) {
    const y = r.box ? r.box.y : (lastY == null ? 0 : lastY);
    if (cur && lastY != null && Math.abs(y - lastY) <= tol) cur.push(r.text);
    else { if (cur) lines.push(cur.join(" ")); cur = [r.text]; }
    lastY = y;
  }
  if (cur) lines.push(cur.join(" "));
  return lines;
}

/* current values of the PDF reading controls (absent elements -> safe defaults) */
function columnMode() { const el = document.getElementById("columns"); return el ? el.value : "auto"; }
function textOrderMode() { const el = document.getElementById("textorder"); return el ? el.value : "geometric"; }


function meanConfidence(res, items) {
  if (res && typeof res.confidence === "number") return res.confidence;
  if (!items || !items.length) return 0;
  return items.reduce((a, r) => a + (r.confidence || 0), 0) / items.length;
}

/* Manual rotation: pg.rot is 0, 90, 180 or 270 degrees clockwise, applied to the rendered page
   before any model reads it, so every model, the preview and the word boxes share one frame. */
function rotateCanvas(src, deg) {
  deg = ((deg % 360) + 360) % 360;
  if (!deg) return src;
  const swap = deg === 90 || deg === 270;
  const cv = document.createElement("canvas");
  cv.width = swap ? src.height : src.width; cv.height = swap ? src.width : src.height;
  const ctx = cv.getContext("2d");
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(deg * Math.PI / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return cv;
}
async function renderPage(pg, scale) {
  const src = await pg.render(scale);
  const cv = rotateCanvas(src, pg.rot || 0);
  if (cv !== src) freeCanvas(src);
  return cv;
}

/* ---------- automatic orientation ----------
   Run before the page is read, on a copy no longer than ORIENT_MAX, by the first PP-OCRv6
   model that is on (the primary, else the compare model; else Tesseract). Indra turns
   pages itself and is not asked.
   Sideways: read as it is, the detector's boxes come out taller than wide. Then the page is
   read turned 90 and 270 degrees and the more confident reading wins.
   Upside-down: the recognizer is far less sure of inverted text, so a page read at 0 degrees
   with a confidence under ORIENT_SURE is also read turned 180 degrees, and that wins only by
   ORIENT_MARGIN. Pages that read confidently upright cost one pass and no second look.
   Returns the clockwise turn (0, 90, 180, 270) or null when it cannot tell. */
const ORIENT_MAX = 1280;
const ORIENT_SURE = 0.85;
const ORIENT_MARGIN = 0.08;
const ORIENT_SIDE = 0.6;
function autoRotateOn() { const el = document.getElementById("autorot"); return !!el && el.value === "on"; }
function orientModel() {
  const ms = [primaryModel(), compareModel()].filter(Boolean);
  return ms.find(m => m === "tiny" || m === "small") || ms.find(m => m === "tesseract") || null;
}
function fitCanvas(src, maxLong) {
  const k = Math.min(1, maxLong / Math.max(src.width, src.height, 1));
  if (k === 1) return src;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(src.width * k)); cv.height = Math.max(1, Math.round(src.height * k));
  cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}
/* every line the model finds, empty readings included: [{ text, confidence, box: {x, y, width, height} }] */
async function orientReader(model) {
  if (model === "tesseract") { const r = await ensureTesseract(); return async c => ((await r.read(c)) || {}).items || []; }
  if (usePacked(model) && await ensurePacked(model)) {
    const net = packedNets[model];
    return async c => (await net.pipe.run(c)).map(l => {
      const xs = l.box.map(q => q[0]), ys = l.box.map(q => q[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      return { text: l.text || "", confidence: l.score, box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } };
    });
  }
  const paddle = await ensurePaddle(model);
  return async c => (((await paddle.recognize(c, { flatten: true, noCache: true })) || {}).results) || [];
}
/* mean recognizer confidence weighted by text length; null when nothing was read */
function orientScore(items) {
  let n = 0, w = 0;
  for (const it of items) { const L = (it.text || "").trim().length; if (L) { n += L * (it.confidence || 0); w += L; } }
  return w ? n / w : null;
}
/* share of the boxes' area that is taller than wide; null when there are too few boxes to say */
function tallShare(items) {
  let tall = 0, all = 0, n = 0;
  for (const it of items) { if (!it.box) continue; const a = it.box.width * it.box.height; all += a; n++; if (it.box.height > it.box.width * 1.2) tall += a; }
  return n >= 4 && all > 0 ? tall / all : null;
}
async function autoOrient(pg, canvas) {
  const model = orientModel();
  if (!model) return null;
  const t0 = performance.now();
  setStatus("Checking the orientation of " + pg.image + "...");
  const read = await orientReader(model);
  const small = fitCanvas(canvas, ORIENT_MAX);
  const readTurned = async d => { const c = rotateCanvas(small, d); try { return await read(c); } finally { freeCanvas(c); } };
  let r0, s0, tall, deg = null, s90 = null, s270 = null, s180 = null;
  try {
    r0 = await read(small);
    s0 = orientScore(r0); tall = tallShare(r0);
    if (tall !== null && tall > ORIENT_SIDE) {
      s90 = orientScore(await readTurned(90));
      s270 = orientScore(await readTurned(270));
      if (s90 !== null && (s270 === null || s90 > s270 + 0.05)) deg = 90;
      else if (s270 !== null && (s90 === null || s270 > s90 + 0.05)) deg = 270;
    } else if (s0 !== null && s0 >= ORIENT_SURE) {
      deg = 0;
    } else {
      s180 = orientScore(await readTurned(180));
      if (s180 !== null) deg = (s0 === null || s180 > s0 + ORIENT_MARGIN) ? 180 : 0;
      else if (s0 !== null) deg = 0;
    }
  } finally {
    if (small !== canvas) freeCanvas(small);
  }
  const r = v => v === null ? null : +v.toFixed(3);
  console.log("[orient]", pg.image, "model", model, "tall", r(tall), "s0", r(s0), "s90", r(s90), "s270", r(s270), "s180", r(s180), "->", deg);
  relay.log("auto-rotate", { image: pg.image, model, tall: r(tall), s0: r(s0), s90: r(s90), s270: r(s270), s180: r(s180), deg, ms: Math.round(performance.now() - t0) });
  return deg;
}
/* Applied once per page, before its first reading; a turn made by hand (rotManual) is never overridden. */
async function applyAutoRotate(pg, canvas) {
  if (!autoRotateOn() || pg.rotManual || pg.autoRot !== undefined || !orientModel()) return canvas;   /* no model to ask yet: not cached, asked again when one is on */
  let deg = null;
  try { deg = await autoOrient(pg, canvas); }
  catch (e) { console.error("[orient] failed for", pg.image, e); relay.error("auto-rotate failed", { image: pg.image, e: String((e && e.message) || e) }); }
  pg.autoRot = deg;            /* null: could not tell, left as it is */
  if (!deg) return canvas;
  pg.rot = deg;
  const turned = rotateCanvas(canvas, deg);
  freeCanvas(canvas);
  return turned;
}

/* Each card shows the rendered page next to its text. The preview is a JPEG no wider than
   PREVIEW_MAX, kept as a Blob (outside the JavaScript heap, as a data URL string would
   not be) behind an object URL; only cards near the viewport decode it (previewWindow). */
const PREVIEW_MAX = 1400;
function dropPreview(pg) {
  if (pg.preview && pg.preview.startsWith("blob:")) URL.revokeObjectURL(pg.preview);
  pg.preview = null;
}
async function setPreview(pg, canvas) {
  const scale = Math.min(1, PREVIEW_MAX / (canvas.width || 1));
  const pv = document.createElement("canvas");
  pv.width = Math.max(1, Math.round(canvas.width * scale));
  pv.height = Math.max(1, Math.round(canvas.height * scale));
  pv.getContext("2d").drawImage(canvas, 0, 0, pv.width, pv.height);
  const blob = await new Promise(res => pv.toBlob(res, "image/jpeg", 0.8));
  dropPreview(pg);
  if (blob) { pg.preview = URL.createObjectURL(blob); pg.previewW = pv.width; pg.previewH = pv.height; }
  freeCanvas(pv);
}

/* Extract pdf.js text-layer runs as uniform {text, box, confidence} items in canvas
   pixels for the given viewport, using pdf.js's own TextLayer geometry (build/pdf.mjs):
   tx = viewport.transform composed with the run transform; glyph height = hypot(tx[2],
   tx[3]); width = run width * scale; box top = baseline tx[5] minus height. Rotated and
   vertical runs are uncommon in documents and are placed at their origin without
   rotation. Whitespace-only runs are dropped. confidence is 1 - the text is exact. */
async function extractPdfText(pdfPage, viewport) {
  const tc = await pdfPage.getTextContent();
  const scale = viewport.scale;
  const items = [];
  for (const it of (tc.items || [])) {
    if (typeof it.str !== "string" || !it.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, it.transform);
    const h = Math.hypot(tx[2], tx[3]) || (it.height * scale) || 1;
    const w = (it.width * scale) || (it.str.length * h * 0.5);
    items.push({ text: it.str, confidence: 1, box: { x: tx[4], y: tx[5] - h, width: w, height: h } });
  }
  return items;
}
function hasUsableText(items) {
  return items.some(r => r.text && r.text.trim().length);
}

/* Shared assembly for both sources: reading-order lines, normalized segments stamped
   with their source, and mean confidence (exact text is 1). */
function buildResult(pg, items, source, res) {
  const W = pg.pageW || 1, H = pg.pageH || 1;
  pg.source = source;
  if (source === "text") { pg.markdown = null; pg.engine = null; pg.model = null; }
  /* born-digital text can keep pdf.js's native order when asked; everything else (and
     geometric text) flows through the column-aware orderer. */
  lineSink = source === "ocr" ? [] : null;
  pg.lines = (source === "text" && textOrderMode() === "pdf")
    ? pdfOrderLines(items)
    : readingOrder(items, { pageW: W, pageH: H, columns: columnMode() });
  pg.words = lineSink ? wordBoxes(lineSink, W, H) : null;   /* OCR only: the comparison draws on them */
  lineSink = null;
  pg.text = pg.lines.join("\n");
  pg.segments = items
    .filter(r => r && r.box && typeof r.text === "string" && r.text.length)
    .map(r => ({
      text: r.text, source,
      conf: typeof r.confidence === "number" ? r.confidence : 0,
      x: r.box.x / W, y: r.box.y / H, w: r.box.width / W, h: r.box.height / H,
    }));
  pg.meanConf = source === "text" ? 1 : meanConfidence(res, items);
}

/* One page: the primary reading (skipped when the page already has one), then the compare
   model's reading of the same render when Compare is on. */
async function processPage(pg) {
  let canvas = null;
  try {
    if (pg.status !== "done") {
      canvas = await readPrimary(pg);
      updatePage(pg);
    }
    await readCompare(pg, canvas);
  } finally {
    freeCanvas(canvas);
    await releasePdfPage(pg);
  }
}

/* The primary reading. Returns the rendered canvas when the page was OCRed, so the compare
   model reads the same pixels without a second render. */
async function readPrimary(pg) {
  const t0 = performance.now();
  const scale = clampDpi() / 72;
  pg.alt = null;

  /* Hybrid PDF path: prefer pdf.js's embedded text layer - exact, instant, and needs no
     model. Auto pages fall back to OCR when no usable text is found; a page the user has
     explicitly asked back to text (forceText) stops here even if empty, rather than
     bouncing straight back into the OCR it was trying to escape. */
  if (pg.kind === "pdf" && !pg.forceOcr) {
    const pdfPage = await pg.getPdfPage();
    const viewport = pdfPage.getViewport({ scale });
    /* Form-field values and FreeText notes live in annotations, not in the text layer.
       Whether the page has usable text is decided on the layer the entry reads: a
       scanned form with typed-in fields still goes to OCR (which sees the fields painted
       on the flattened render) rather than returning the field values alone. */
    const contentItems = pg.layer === "annots" ? [] : await extractPdfText(pdfPage, viewport);
    const annotItems = pg.layer === "content" ? [] : await extractAnnotText(pdfPage, viewport);
    const items = contentItems.concat(annotItems);
    if (hasUsableText(pg.layer === "annots" ? annotItems : contentItems)) {
      const canvas = await renderPdfCanvas(pdfPage, viewport, pg.layer);
      pg.pageW = canvas.width; pg.pageH = canvas.height;
      await setPreview(pg, canvas);
      freeCanvas(canvas);
      buildResult(pg, items, "text", null);
      pg.ms = Math.round(performance.now() - t0);
      pg.status = "done";
      console.log("[text]", pg.image, pg.ms + "ms", pg.lines.length + " lines (pdf.js text layer" + (annotItems.length ? " + " + annotItems.length + " from fields/annotations" : "") + ")");
      return null;
    }
    if (pg.forceText) {
      const canvas = await renderPdfCanvas(pdfPage, viewport, pg.layer);
      pg.pageW = canvas.width; pg.pageH = canvas.height;
      await setPreview(pg, canvas);
      freeCanvas(canvas);
      buildResult(pg, items, "text", null);
      pg.ms = Math.round(performance.now() - t0);
      pg.status = "done";
      console.log("[text]", pg.image, "no embedded text layer on this page (forced text)");
      return null;
    }
    console.log("[text]", pg.image, "no usable text layer - falling back to OCR");
  }

  /* OCR path: images, forced-OCR PDF pages, and text-less PDF pages. The model loads
     lazily here, so a PDF that is entirely born-digital never touches the weights. */
  const canvas = await applyAutoRotate(pg, await renderPage(pg, scale));
  try {
    await setPreview(pg, canvas);
    await readOcr(primaryModel(), pg, canvas, "primary");
  } catch (e) { freeCanvas(canvas); throw e; }
  pg.ms = Math.round(performance.now() - t0);
  pg.status = "done";
  return canvas;
}

/* The compare model's reading, kept in pg.alt. Only OCRed pages are compared: a page taken
   from the PDF text layer is exact. */
async function readCompare(pg, canvas) {
  const vs = compareModel();
  if (!vs || pg.status !== "done" || pg.source !== "ocr") return;
  if (pg.alt && pg.alt.model === vs && pg.alt.status === "done") return;
  pg.alt = { model: vs, image: pg.image, status: "pending" };
  updatePage(pg);
  const t0 = performance.now();
  const own = !canvas;
  try {
    if (own) canvas = await renderPage(pg, clampDpi() / 72);
    setStatus("Comparing " + pg.image + " with " + OCR_LABEL[vs] + "...");
    await readOcr(vs, pg.alt, canvas, "compare");
    pg.alt.status = "done";
  } catch (e) {
    pg.alt.status = "error";
    pg.alt.error = (e && e.message) || String(e);
    console.error("[compare] page failed", pg.image, e);
  } finally {
    if (own) freeCanvas(canvas);
  }
  pg.alt.ms = Math.round(performance.now() - t0);
  relay.log("compare page", { image: pg.image, a: pg.model, b: pg.alt.model, status: pg.alt.status, ms: pg.alt.ms });
}

/* Indra could not start (no WebGPU, or the load failed): move that model's select to
   PP-OCRv6 for the rest of the session, small unless the other select already has small. */
function indraFallback(role) {
  const sel = role === "compare" ? vsSel : tierSel;
  const other = role === "compare" ? tierSel.value : vsSel.value;
  const sub = other === "small" ? "tiny" : "small";
  sel.value = sub;
  syncVsOptions();
  A2T.sync();
  setStatus("Indra could not start (" + indraError + "); using PP-OCRv6 " + sub + " instead.");
  return sub;
}

/* ---------- very tall and very wide pages ----------
   Every OCR model shrinks a page until its longest side fits, so a screenshot of a whole article or a long
   receipt reaches it as a thin strip. Such a page is cut into slices first (oaustegard/experiments page-slices):
   each cut follows the emptiest path from edge to edge, so it runs between lines, also on a tilted page. The
   slices are read one by one and joined in order. SLICE_OVER: how many times longer than wide a page must be;
   Nemotron takes the whole page as one 1664 x 2048 image, so it loses print sooner. PP-OCRv6 is not here:
   recognizeTiled cuts every large page for it. */
const SLICES = "https://experiments.austegard.com/page-slices/web/slices.js";
const SLICE_OVER = { indra: 4, indratiny: 4, pleias: 4, ocria: 4, tesseract: 4, nemotron: 2.5 };
async function readOcr(model, out, canvas, role) {
  const over = SLICE_OVER[model], W = canvas.width, H = canvas.height;
  if (!over || Math.max(W, H) <= over * Math.min(W, H)) return readWhole(model, out, canvas, role);
  let mod, slices = null;
  try {
    mod = await import(window.SLICES_URL || SLICES);
    slices = mod.planSlices(canvasToGray(canvas), { over });
  } catch (e) { relay.warn("slicing failed, reading the page whole", { e: (e && e.message) || String(e) }); }
  if (!slices) return readWhole(model, out, canvas, role);
  relay.log("slices", { image: out.image, w: W, h: H, model, slices: slices.map(s => [s.w, s.h, s.crossed]) });
  const parts = [];
  for (let i = 0; i < slices.length; i++) {
    const part = { image: out.image + " (part " + (i + 1) + " of " + slices.length + ")" };
    const cv = mod.cutCanvas(canvas, slices[i]);
    /* a model that could not start hands the first part to its substitute; the rest go there too */
    try { await readWhole(i ? parts[0].model : model, part, cv, role); } finally { freeCanvas(cv); }
    parts.push(part);
  }
  const order = mod.sliceOrder(parts.map(p => ({ rotation: p.rotation, lines: p.lines }))), read = order.map(i => parts[i]);
  /* boxes from a part's own 0..1 to the page's; a part the model turned has them in another frame */
  const place = (list, i) => (list || []).map(b => ({ ...b, x: (b.x * parts[i].pageW + slices[i].x) / W, y: (b.y * parts[i].pageH + slices[i].y) / H,
                                                       w: b.w * parts[i].pageW / W, h: b.h * parts[i].pageH / H }));
  const count = parts.reduce((n, p) => n + p.lines.length, 0);
  Object.assign(out, {
    source: "ocr", model: parts[0].model, engine: parts[0].engine, pageW: W, pageH: H, turned: parts.some(p => p.turned),
    lines: read.flatMap(p => p.lines), words: order.flatMap(i => place(parts[i].words, i)), segments: order.flatMap(i => place(parts[i].segments, i)),
    markdown: parts.some(p => p.markdown) ? mod.joinMarkdown(read.map(p => p.markdown || p.text), order.turned % 180 ? null : slices) : null,
    meanConf: count ? parts.reduce((n, p) => n + (p.meanConf || 0) * p.lines.length, 0) / count : 0,
  });
  out.text = out.markdown || out.lines.join("\n");
}

/* Read one rendered page with one model. The result (source, lines, text, markdown,
   segments, meanConf, engine, model, pageW/H) is written onto `out`: the page itself for
   the primary model, page.alt for the compare model. */
async function readWhole(model, out, canvas, role) {
  const t0 = performance.now();
  out.markdown = null; out.engine = null; out.model = model; out.turned = false;
  if (model === "indratiny") {
    const r = await ensureIndraTiny();
    setStatus("OCR " + out.image + (r.backend === "gpu" ? " (Indra Tiny on WebGPU)..." : " (Indra Tiny on the CPU: no WebGPU here, about a minute a page)..."));
    await recognizeIndra(out, canvas, r, "indratiny");
    return;
  }
  if (model === "indra") {
    if (await ensureIndra()) { await recognizeIndra(out, canvas); return; }
    model = out.model = indraFallback(role);
  }
  if (model === "nemotron" || model === "pleias") {
    try { await (model === "pleias" ? ensurePleias() : ensureNemotron()); }
    catch (e) {
      relay.error(model + " load failed", { e: (e && e.message) || String(e) });
      const sub = role === "compare" ? (tierSel.value === "small" ? "tiny" : "small") : "small";
      (role === "compare" ? vsSel : tierSel).value = sub; syncVsOptions(); A2T.sync();
      setStatus(OCR_LABEL[model] + " could not start (" + ((e && e.message) || e) + "); using PP-OCRv6 " + sub + " instead.");
      model = out.model = sub;
    }
  }
  if (model === "pleias") {
    setStatus("OCR " + out.image + " (Pleias-OCR on WebGPU)...");
    await recognizeIndra(out, canvas, pleias, "pleias");
    return;
  }
  if (model === "nemotron") {
    setStatus("OCR " + out.image + " (Nemotron Parse on WebGPU, under a minute per dense page)...");
    await recognizeNemotron(out, canvas);
    return;
  }
  if (model === "ocria") {
    await ensureOcria();
    setStatus("OCR " + out.image + (ocria.kind === "gpu" ? " (OCRia-nano-1 on WebGPU)..." : " (OCRia-nano-1, WebAssembly on the CPU)..."));
    await recognizeOcria(out, canvas);
    return;
  }
  out.pageW = canvas.width; out.pageH = canvas.height;
  if (model === "tesseract") {
    const reader = await ensureTesseract();
    setStatus("OCR " + out.image + " (Tesseract on WebGPU)...");
    const { items, meanConf } = await reader.read(canvas);
    buildResult(out, items, "ocr", { confidence: meanConf });
    out.engine = "tesseract";
    console.log("[ocr]", out.image, Math.round(performance.now() - t0) + "ms", out.lines.length + " lines (Tesseract)");
    return;
  }
  const packed = usePacked(model) && await ensurePacked(model);
  let paddle = null;
  if (!packed) paddle = await ensurePaddle(model);
  /* Tile large renders before recognition. PP-OCR's detector resizes its input down to a
     fixed long side (~960 px), so a full A4/Letter page rendered at 200 DPI (~1700x2200)
     is shrunk to roughly half resolution before any box is found - which is why dense,
     small, multi-column body text scores badly. recognizeTiled feeds the model
     near-native-resolution tiles, offsets each tile's boxes back into page pixels, and
     dedupes the overlaps. noCache: same-size tiles would otherwise collide on
     ppu-paddle-ocr's 1 KB-prefix cache key. */
  const read = packed ? packedReader(model)
    : async c => (((await paddle.recognize(c, { flatten: true, noCache: true })) || {}).results) || [];
  const { items, meanConf } = await recognizeTiled(canvas, out.image, read);
  buildResult(out, items, "ocr", { confidence: meanConf });
  const ms = Math.round(performance.now() - t0);
  console.log("[ocr]", out.image, ms + "ms", out.lines.length + " lines", (out.meanConf * 100).toFixed(1) + "%", packed ? "(packed)" : "(onnxruntime-web)", role);
  relay.log("ocr page", { image: out.image, engine: packed ? "packed" : "ort", tier: model, role, ms, lines: out.lines.length });
}

/* ---------- tiled recognition ----------
   Below SINGLE_MAX (long side) a page is small enough that the detector's downscale is
   harmless, so it goes through in one pass (and keeps the old behaviour exactly). Larger
   pages are cut into TILE-sized cells overlapping by OVERLAP so a line split by one tile's
   hard edge is whole inside a neighbour. Each cell is recognized independently; boxes are
   translated from cell pixels to page pixels, then near-duplicate detections from the
   overlap seams are removed (highest confidence wins). noCache as in processPage:
   same-size tiles would otherwise collide on ppu-paddle-ocr's 1 KB-prefix cache key. */
const TILE = 1024;        /* target tile size in page pixels */
const OVERLAP = 192;      /* seam overlap; > a few text lines so most lines fall whole in a tile */
const SINGLE_MAX = 1280;  /* long side at/under which we skip tiling */

function tileGrid(w, h, tile, overlap) {
  const step = Math.max(1, tile - overlap);
  const origins = (extent) => {
    if (extent <= tile) return [0];
    const out = [];
    for (let p = 0; ; p += step) {
      if (p + tile >= extent) { out.push(extent - tile); break; }
      out.push(p);
    }
    return [...new Set(out)];
  };
  const xs = origins(w), ys = origins(h);
  const cells = [];
  for (const y of ys) for (const x of xs) cells.push({ x, y, w: Math.min(tile, w - x), h: Math.min(tile, h - y) });
  return cells;
}

function iou(a, b) {
  const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const uni = a.width * a.height + b.width * b.height - inter;
  return uni > 0 ? inter / uni : 0;
}

/* keep the highest-confidence box from each cluster of overlapping detections */
function dedupeBoxes(items) {
  const kept = [];
  for (const it of items.slice().sort((p, q) => (q.confidence || 0) - (p.confidence || 0))) {
    if (!it.box) continue;
    if (kept.some(k => iou(it.box, k.box) > 0.45)) continue;
    kept.push(it);
  }
  return kept;
}

async function recognizeTiled(canvas, label, read) {
  /* read: (canvas) => items, from the packed engine or onnxruntime-web */
  const readTile = read;
  const W = canvas.width, H = canvas.height;
  if (Math.max(W, H) <= SINGLE_MAX) {
    const items = await readTile(canvas);
    return { items, meanConf: meanConfidence(null, items) };
  }
  const cells = tileGrid(W, H, TILE, OVERLAP);
  const all = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    setStatus("OCR " + (label || "page") + " - tile " + (i + 1) + "/" + cells.length + "...");
    const sub = document.createElement("canvas");
    sub.width = c.w; sub.height = c.h;
    sub.getContext("2d").drawImage(canvas, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
    let got;
    try { got = await readTile(sub); } finally { freeCanvas(sub); }
    for (const r of got) {
      if (!r || !r.box) continue;
      all.push({
        text: r.text, confidence: r.confidence,
        box: { x: r.box.x + c.x, y: r.box.y + c.y, width: r.box.width, height: r.box.height },
      });
    }
  }
  const items = dedupeBoxes(all);
  console.log("[ocr]", label, cells.length + " tiles ->", all.length, "boxes,", items.length, "after dedupe");
  return { items, meanConf: meanConfidence(null, items) };
}

/* Read every pending page, one at a time, to the end or until Stop. Pages added during the
   run (a second file, pictures out of a document) are read in the same run. Memory stays
   flat however long the run is (see freeCanvas), so there is no batch to wait for. */
async function runAll() {
  if (nextIndex >= pages.length) return;
  setBusy(true);
  const t0 = performance.now(), from = nextIndex;
  relay.log("run start", { from, pages: pages.length });
  for (; nextIndex < pages.length && !paused; nextIndex++) {
    const pg = pages[nextIndex];
    setStatus("Page " + (nextIndex + 1) + " of " + pages.length + "...");
    try {
      await processPage(pg);
    } catch (e) {
      /* one bad page records its error and we keep going - never abort the run */
      pg.status = "error";
      pg.error = (e && e.message) || String(e);
      console.error("[process] page failed", pg.image, e);
      relay.error("page failed", { image: pg.image, e: pg.error });
    }
    updatePage(pg);
    estimate();
    if (relay.active) {
      /* one line per page, sent at once: a page that dies mid-run still leaves how far it got and what it held */
      relay.log("page done", { n: nextIndex + 1, of: pages.length, status: pg.status, engine: pg.engine || pg.source, ms: pg.ms,
                               lines: pg.lines.length, ...(gpuMem ? gpuMem() : {}) });
      relay.flush && relay.flush();
    }
    /* let the page paint, and the collector run, between pages */
    await new Promise(r => setTimeout(r, 0));
  }
  const remaining = pages.length - nextIndex;
  relay.log("run end", { from, to: nextIndex, remaining, stopped: paused, s: Math.round((performance.now() - t0) / 1000) });
  setStatus(remaining > 0 ? ("Stopped. " + remaining + " page(s) left - press Run to go on.") : "Done.");
  setBusy(false);
  estimate();
}

/* Force a single page through the OCR path - used when the pdf.js text layer was present
   but partial. Re-renders that page only and updates its card in place. */
/* Re-run a single PDF page through the other source. mode "ocr" forces recognition
   (used when the embedded text layer is present but partial); mode "text" forces the
   pdf.js text layer (the escape hatch from a bad OCR pass back to exact text). Re-renders
   that page only and updates its card in place. */
async function reprocessPage(id, mode) {
  const pg = pages[id];
  if (!pg) return;
  if (running) { setStatus("Read this page again once the current read has finished."); return; }
  if (mode === "text") { pg.forceOcr = false; pg.forceText = true; }
  else { pg.forceOcr = true; pg.forceText = false; }
  pg.status = "pending";
  pg.error = null;
  updatePage(pg);
  setBusy(true);
  setStatus((mode === "text" ? "Extracting embedded text on " : "Re-running OCR on ") + pg.image + "...");
  try {
    await processPage(pg);
  } catch (e) {
    pg.status = "error";
    pg.error = (e && e.message) || String(e);
    console.error("[reprocess] page failed", pg.image, e);
  }
  updatePage(pg);
  setBusy(false);
  setStatus("Done.");
  afterRun();   /* a file added or a setting changed meanwhile is read now */
}

/* Manual rotation. The preview turns at once; the page is read again once the clicks stop
   (so a half turn is two clicks and one read), by every model that is on. */
const rotTimers = new Map();
async function rotatePreview(pg, deg) {
  const img = new Image(); img.src = pg.preview; await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  cv.getContext("2d").drawImage(img, 0, 0);
  const turned = rotateCanvas(cv, deg);
  if (turned !== cv) freeCanvas(cv);
  await setPreview(pg, turned);
  freeCanvas(turned);
}
async function rotatePage(id, deg) {
  const pg = pages[id];
  if (!pg || (running && !rotTimers.has(id))) { if (running) setStatus("Rotate once the current read has finished."); return; }
  pg.rot = (((pg.rot || 0) + deg) % 360 + 360) % 360;
  pg.rotManual = true;
  if (pg.preview) { try { await rotatePreview(pg, deg); } catch (e) { console.error("[rotate] preview", e); } }
  pg.status = "pending"; pg.alt = null; pg.error = null; pg.text = ""; pg.lines = []; pg.segments = [];
  updatePage(pg);
  clearTimeout(rotTimers.get(id));
  const fire = () => {
    if (running) { rotTimers.set(id, setTimeout(fire, 500)); return; }
    rotTimers.delete(id);
    reprocessPage(id, "ocr");
  };
  rotTimers.set(id, setTimeout(fire, 700));
}

/* ---------- rendering (additive: each page block updates in place) ---------- */
/* Only previews within a couple of screens of the viewport have an image source; the rest
   drop theirs, so the browser can let go of the decoded pixels (about 8 MB a page at
   PREVIEW_MAX). The img keeps its size from width and height either way. */
const previewWindow = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
  for (const e of entries) {
    const img = e.target;
    if (e.isIntersecting) { if (img.getAttribute("src") !== img.dataset.src) img.src = img.dataset.src; }
    else if (img.hasAttribute("src")) img.removeAttribute("src");
  }
}, { rootMargin: "150% 0px" }) : null;
function watchPreviews(div) {
  for (const img of div.querySelectorAll("img[data-src]")) {
    if (previewWindow) previewWindow.observe(img); else img.src = img.dataset.src;
  }
}
function unwatchPreviews(div) {
  if (previewWindow) for (const img of div.querySelectorAll("img[data-src]")) previewWindow.unobserve(img);
}
function renderPages() {
  if (previewWindow) previewWindow.disconnect();
  pagesEl.innerHTML = "";
  for (const pg of pages) {
    const div = document.createElement("div");
    div.className = "page";
    div.id = "pg-" + pg.id;
    div.innerHTML = pageInner(pg);
    pagesEl.appendChild(div);
    watchPreviews(div);
  }
}
function updatePage(pg) {
  const div = $("#pg-" + pg.id);
  if (div) { unwatchPreviews(div); div.innerHTML = pageInner(pg); watchPreviews(div); }
  /* an image from a document: hand its reading back, so the document text carries it */
  if (pg.origin && (pg.status === "done" || pg.status === "error"))
    window.dispatchEvent(new CustomEvent("ocr:page", { detail: { origin: pg.origin, status: pg.status, text: pg.text || "", markdown: pg.markdown || null, error: pg.error } }));
}
function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function pageInner(pg) {
  const done = pg.status === "done";
  const srcBadge = done
    ? '<span class="src ' + (pg.source || "") + '">' + (pg.source === "text" ? "text layer" : (pg.engine === "indra" ? "OCR (Indra)" : pg.engine === "indratiny" ? "OCR (Indra Tiny)" : pg.engine === "pleias" ? "OCR (Pleias-OCR)" : pg.engine === "ocria" ? "OCR (OCRia-nano-1)" : pg.engine === "nemotron" ? "OCR (Nemotron Parse)" : pg.engine === "tesseract" ? "OCR (Tesseract)" : "OCR")) + '</span>'
    : "";
  const meta = done
    ? '<span class="meta">' + (pg.source === "text"
        ? pg.lines.length + ' lines | exact'
        : pg.ms + 'ms | ' + pg.lines.length + ' lines | conf ' + (pg.meanConf * 100).toFixed(1) + '%') + '</span>'
    : (pg.status === "error" ? '<span class="meta">failed</span>' : "");
  const rotMeta = pg.rot ? '<span class="meta">turned ' + pg.rot + '\u00b0' + (!pg.rotManual && pg.autoRot === pg.rot ? ' (auto)' : '') + '</span>' : "";
  /* PDF pages can swap source either way: text->OCR when the layer is partial, and
     OCR->text to escape a bad recognition back to the exact embedded text. */
  let convBtn = "";
  if (pg.kind === "pdf" && done) {
    if (pg.source === "text") convBtn = '<button class="ghost reocr" data-pg="' + pg.id + '">Re-run as OCR</button>';
    else if (pg.source === "ocr") convBtn = '<button class="ghost retext" data-pg="' + pg.id + '">Extract text instead</button>';
  }
  const copyBtn = done ? '<button class="ghost copy-page" data-pg="' + pg.id + '">Copy</button>' : "";
  /* a page read from a PDF's text layer is exact whatever its orientation; every other page can be turned */
  const rotBtns = (pg.preview && pg.source !== "text")
    ? '<button class="ghost rot" data-pg="' + pg.id + '" data-deg="-90" title="Rotate 90\u00b0 counter-clockwise and read again" aria-label="Rotate counter-clockwise">&#x21BA;</button>'
      + '<button class="ghost rot" data-pg="' + pg.id + '" data-deg="90" title="Rotate 90\u00b0 clockwise and read again" aria-label="Rotate clockwise">&#x21BB;</button>'
    : "";
  const preview = previewHtml(pg);
  const textOut = pg.status === "error"
    ? '<div class="out err">' + escapeHtml(pg.error || "error") + '</div>'
    : (done && pg.alt && pg.source === "ocr")
    ? compareInner(pg)
    : (done
        ? '<div class="out">' + (escapeHtml(pg.text) || "(no text)") + '</div>'
        : '<div class="out muted">working&#x2026;</div>');
  const body = '<div class="cols' + (done && pg.alt && pg.source === "ocr" ? ' has-cmp' : '') + '">' + preview + '<div class="col-text">' + textOut + '</div></div>';
  return '<h2><span class="badge ' + pg.status + '">' + pg.status + '</span> '
    + '<span class="pg-name">' + escapeHtml(pg.image) + '</span> ' + srcBadge + meta + rotMeta
    + '<span class="hdr-actions">' + rotBtns + convBtn + copyBtn + '</span></h2>' + body;
}

/* Both readings side by side, the words they disagree on marked. The diff is cached on the
   page and recomputed only when either text changes. */
function pageDiff(pg) {
  const a = pg.text || "", b = pg.alt.text || "";
  if (!pg._diff || pg._diff.ta !== a || pg._diff.tb !== b) {
    const d = A2T.diff(a, b);
    pg._diff = { ta: a, tb: b, d, boxes: [...diffBoxes(d.sideA, pg, "a"), ...diffBoxes(d.sideB, pg.alt, "b")] };
  }
  return pg._diff.d;
}
/* The words one reading disagrees on, as boxes on the page: each marked token is paired
   with the reading's word boxes (A2T.align) and its box kept. Readings without boxes, or
   whose boxes are in a turned frame, add none. */
function diffBoxes(side, reading, cls) {
  if (!side || !reading.words || !reading.words.length || reading.turned) return [];
  const map = A2T.align(side.keys, reading.words.map(w => w.t));
  if (!map) return [];
  const out = [];
  side.same.forEach((same, i) => {
    if (same || map[i] < 0) return;
    const w = reading.words[map[i]];
    out.push({ cls, t: w.t, x: w.x, y: w.y, w: w.w, h: w.h });
  });
  return out;
}
/* the page preview with the disagreeing words drawn over it */
function previewHtml(pg) {
  if (!pg.preview) return "";
  const dims = pg.previewW ? ' width="' + pg.previewW + '" height="' + pg.previewH + '" style="aspect-ratio:' + pg.previewW + ' / ' + pg.previewH + '"' : "";
  const img = '<img data-src="' + pg.preview + '"' + dims + ' alt="page preview" decoding="async">';
  if (!(pg.status === "done" && pg.alt && pg.alt.status === "done" && pg.source === "ocr")) return img.replace("<img ", '<img class="preview" ');
  pageDiff(pg);
  const pct = v => (v * 100).toFixed(3) + "%";
  const hl = pg._diff.boxes.map(b => '<span class="hl ' + b.cls + '" title="' + escapeHtml(b.t).replace(/"/g, "&quot;")
    + '" style="left:' + pct(b.x) + ';top:' + pct(b.y) + ';width:' + pct(b.w) + ';height:' + pct(b.h) + '"></span>').join("");
  return '<div class="preview pv" title="Words the models disagree on: red, ' + escapeHtml(OCR_LABEL[pg.model] || "")
    + '; blue outline, ' + escapeHtml(OCR_LABEL[pg.alt.model] || "") + '">' + img + hl + '</div>';
}
function diffSummary(d) {
  if (d.hunks == null) return "too long to compare word by word";
  if (!d.hunks) return "the two models agree";
  return d.hunks + (d.hunks > 1 ? " differences" : " difference") + " · " + (d.agree * 100).toFixed(1) + "% of words agree";
}
function compareInner(pg) {
  const alt = pg.alt;
  const pane = (label, inner, cls) => '<div><p class="cmp-lbl"><span class="sw ' + cls + '"></span>' + escapeHtml(label) + '</p>' + inner + '</div>';
  let a = escapeHtml(pg.text), b, stat = "";
  if (alt.status === "done") {
    const d = pageDiff(pg);
    a = d.a; b = '<div class="out">' + (d.b || "(no text)") + '</div>';
    stat = '<p class="cmp-stat' + (d.hunks === 0 ? ' same' : '') + '">' + diffSummary(d)
      + ' · ' + OCR_LABEL[alt.model] + ' ' + alt.ms + 'ms, conf ' + ((alt.meanConf || 0) * 100).toFixed(1) + '%</p>';
  } else if (alt.status === "error") {
    b = '<div class="out err">' + escapeHtml(alt.error || "error") + '</div>';
  } else {
    b = '<div class="out muted">working&#x2026;</div>';
  }
  return '<div class="cmp">' + pane(OCR_LABEL[pg.model] || "OCR", '<div class="out">' + (a || "(no text)") + '</div>', "a")
    + pane(OCR_LABEL[alt.model] || "Compare", b, "b") + '</div>' + stat;
}

/* ---------- exports ---------- */
function allText() {
  return pages.filter(p => p.status === "done").map(p => "=== " + p.image + " ===\n" + (p.text || "(no text)")).join("\n\n");
}
/* Markdown: Indra pages as the model wrote them; other pages as their text lines */
function allMarkdown() {
  return pages.filter(p => p.status === "done")
    .map(p => "<!-- " + p.image.replace(/--/g, "- -") + " -->\n\n" + (p.markdown || (p.lines || []).join("\n\n") || ""))
    .join("\n\n---\n\n") + "\n";
}
function asJson() {
  return JSON.stringify(pages.map((p, i) => ({
    page: i + 1, image: p.image, source: p.source, engine: p.engine || undefined, rotation: p.rot || undefined, rotation_auto: (p.rot && !p.rotManual && p.autoRot === p.rot) || undefined, text: p.text, lines: p.lines,
    markdown: p.markdown || undefined,
    mean_conf: p.meanConf,
    page_px: { w: p.pageW || 0, h: p.pageH || 0 },
    /* bbox is [x, y, w, h] normalized 0..1 against page_px; conf and source are per-segment. */
    segments: (p.segments || []).map(s => ({
      text: s.text, conf: s.conf, source: s.source,
      bbox: [+s.x.toFixed(5), +s.y.toFixed(5), +s.w.toFixed(5), +s.h.toFixed(5)],
    })),
    error: p.error,
    /* the compare model's reading, with how many places it differs from the primary one */
    compare: (p.alt && p.alt.status === "done" && p.source === "ocr") ? {
      model: p.alt.model, primary_model: p.model, text: p.alt.text, lines: p.alt.lines,
      markdown: p.alt.markdown || undefined, mean_conf: p.alt.meanConf,
      differences: pageDiff(p).hunks, agreement: pageDiff(p).agree,
    } : undefined,
  })), null, 2);
}
/* Absolutely-positioned text layer: one container per page, one div per detected
   segment placed by percentage so the markup carries the original geometry. A reader,
   the browser, and a downstream model all recover columns and tables from position
   alone - no layout heuristic. Font size tracks box height via container-query height
   units; segments below 60% confidence get a faint tint for triage. */
function asHtml() {
  const done = pages.filter(p => p.status === "done" && p.segments && p.segments.length);
  const head =
    '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n' +
    '<title>OCR layout export</title>\n<style>\n' +
    'body{margin:0;background:#525659;font-family:Arial,Helvetica,sans-serif;}\n' +
    'h2{color:#e8e8e8;font:13px Arial;font-weight:normal;margin:16px auto 6px;max-width:900px;}\n' +
    '.page{position:relative;width:100%;max-width:900px;margin:0 auto 24px;background:#fff;\n' +
    '  border:1px solid #222;box-shadow:0 1px 6px rgba(0,0,0,0.4);container-type:size;}\n' +
    '.seg{position:absolute;white-space:nowrap;overflow:visible;line-height:1;color:#111;}\n' +
    '.seg.low{background:rgba(214,40,40,0.13);}\n' +
    '</style>\n</head>\n<body>\n';
  const body = done.map(p => {
    const ar = (p.pageW && p.pageH) ? (p.pageW + " / " + p.pageH) : "1 / 1.4142";
    const segs = p.segments.map(s => {
      const left = (s.x * 100).toFixed(3), top = (s.y * 100).toFixed(3);
      const w = (s.w * 100).toFixed(3), h = (s.h * 100).toFixed(3);
      const fs = (s.h * 100 * 0.78).toFixed(3);
      const cls = (s.conf > 0 && s.conf < 0.6) ? "seg low" : "seg";
      const title = "conf " + (s.conf * 100).toFixed(0) + "%";
      return '<div class="' + cls + '" title="' + title + '" style="left:' + left +
        '%;top:' + top + '%;width:' + w + '%;height:' + h + '%;font-size:' + fs +
        'cqh;">' + escapeHtml(s.text) + '</div>';
    }).join("\n");
    return '<h2>' + escapeHtml(p.image) + (p.source ? ' (' + p.source + ')' : '') +
      '</h2>\n<div class="page" style="aspect-ratio:' + ar + ';">\n' + segs + '\n</div>';
  }).join("\n");
  return head + body + '\n</body>\n</html>\n';
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- control state ---------- */
let running = false;         /* pages are being read */
let paused = false;          /* Stop was pressed: the run ends after the current page, and nothing starts again by itself until Run */
let rerunAfter = false;      /* a setting changed during a run: re-read when it ends */
function setBusy(b) {
  running = b;
  resetBtn.disabled = b || !pages.some(p => p.status !== "pending");
  estimateBtn.disabled = b || !pages.length;
  runBtn.disabled = b || nextIndex >= pages.length;
  stopBtn.disabled = !b;
  clearBtn.disabled = b;
}
function refreshControls() {
  const has = pages.length > 0;
  const more = nextIndex < pages.length;
  const someDone = pages.some(p => p.status === "done");
  estimateBtn.disabled = running || !has;
  runBtn.disabled = running || !more;
  stopBtn.disabled = !running;
  clearBtn.disabled = running || !has;   /* files added during a run come through here too: Clear would pull the pages from under it */
  resetBtn.disabled = running || !pages.some(p => p.status !== "pending");
  copyBtn.disabled = !someDone;
  txtBtn.disabled = !someDone;
  mdBtn.disabled = !someDone;
  jsonBtn.disabled = !someDone;
  htmlBtn.disabled = !someDone;
  showJsonBtn.disabled = !someDone;
  showHtmlBtn.disabled = !someDone;
}

/* Clear the results and keep the files: every page goes back to pending and the next run starts from the first. */
function resetResults() {
  for (const p of pages) {
    Object.assign(p, { status: "pending", text: "", lines: [], segments: [], markdown: null, engine: null, source: null,
                       model: null, alt: null, ms: 0, error: null, meanConf: 0, forceOcr: false, forceText: false });
  }
  nextIndex = 0;
  renderPages();
  refreshControls();
  estimate();
}

/* Read whatever is pending straight away, unless Stop was pressed. */
function autoRun() {
  if (running || paused || !pages.length || nextIndex >= pages.length) return;
  runAll().then(afterRun);
}
function afterRun() {
  refreshControls();
  const what = rerunAfter;
  rerunAfter = false;
  if (what === "compare") compareChanged();
  else if (what) { resetResults(); autoRun(); }
  /* pages added while the batch ran (pictures from a second document, say) */
  else autoRun();
}

/* The compare model changed. The primary readings stay; readings by an old compare model
   are dropped, and the pages that now need a compare reading are read at once. */
function compareChanged() {
  syncVsOptions();
  A2T.sync();
  estimate();
  if (!pages.length) return;
  if (running) { if (!rerunAfter) rerunAfter = "compare"; setStatus("Compare model changed - comparing when this pass ends."); return; }
  const vs = compareModel();
  for (const p of pages) if (p.alt && p.alt.model !== vs) p.alt = null;
  renderPages();
  if (vs) {
    const first = pages.findIndex(p => p.status !== "done" || (p.source === "ocr" && !(p.alt && p.alt.status === "done")));
    if (first >= 0 && first < nextIndex) nextIndex = first;
  }
  refreshControls();
  estimate();
  autoRun();
}
/* the compare select cannot name the primary model */
function syncVsOptions() {
  for (const o of vsSel.options) o.disabled = !!o.value && o.value === tierSel.value;
  if (vsSel.value && vsSel.value === tierSel.value) vsSel.value = "";
}

/* A reading setting changed: results read with the old one are cleared and the pages are
   read again at once. During a run, this happens when the run ends. */
function settingsChanged() {
  if (!pages.length) return;
  if (running) { rerunAfter = true; setStatus("Settings changed - re-reading when this pass ends."); return; }
  if (pages.some(p => p.status !== "pending")) resetResults();
  if (paused) setStatus("Settings changed - results cleared. Press Run to read again.");
  autoRun();
}

function clearAll() {
  for (const p of pages) dropPreview(p);
  for (const d of pdfDocs) d.loadingTask.destroy().catch(() => {});   /* pdf.js 6 dropped destroy() on the document itself */
  pages = []; nextIndex = 0; pdfDocs.length = 0;
  if (previewWindow) previewWindow.disconnect();
  pagesEl.innerHTML = ""; etaEl.textContent = "";
  refreshControls();
  setStatus("Cleared. Choose images or a PDF.");
}

/* ---------- intake: files arrive from the shared router ---------- */
const ocrSection = document.getElementById("ocr-section");
window.addEventListener("intake:ocr", e => { ocrSection.hidden = false; accept(e.detail); });

estimateBtn.onclick = estimate;
tierSel.onchange = () => {
  syncVsOptions();
  A2T.sync();
  estimate();
  settingsChanged();
};
vsSel.onchange = compareChanged;
/* switching Auto-rotate drops the turns it made (never one made by hand); the pages are read again */
document.getElementById("autorot").addEventListener("change", () => {
  for (const p of pages) if (!p.rotManual) { p.rot = 0; p.autoRot = undefined; }
  A2T.sync(); settingsChanged();
});
for (const id of ["math", "dpi", "columns", "textorder"]) document.getElementById(id).addEventListener("change", () => { A2T.sync(); settingsChanged(); });
/* the layer mode decides how many entries a PDF becomes, so it applies at intake */
document.getElementById("pdflayers").onchange = () => {
  A2T.sync();
  if (pages.some(p => p.kind === "pdf")) setStatus("PDF layer mode applies to PDFs added from now on; Clear and add the file again to re-read it.");
};

/* ---------- settings in the address bar (see A2T in the router) ----------
   The OCR model is always written, so a shared link names it even when it is the default;
   the other settings only when they differ from the default. */
const OCR_URL = [
  ["ocr", tierSel, null], ["ocr2", vsSel, ""], ["math", document.getElementById("math"), "auto"],
  ["dpi", document.getElementById("dpi"), "200"],
  ["cols", document.getElementById("columns"), "auto"], ["order", document.getElementById("textorder"), "geometric"],
  ["layers", document.getElementById("pdflayers"), "flat"], ["rot", document.getElementById("autorot"), "on"],
];
for (const [k, node] of OCR_URL) {
  const v = A2T.qs.get(k);
  if (v == null) continue;
  if (node.tagName === "SELECT") { if ([...node.options].some(o => o.value === v)) node.value = v; }
  else if (/^\d+$/.test(v)) node.value = String(Math.min(+node.max, Math.max(+node.min, +v)));
}
syncVsOptions();
A2T.register("ocr", {
  el: ocrSection, keys: OCR_URL.map(x => x[0]),
  params: () => Object.fromEntries(OCR_URL.map(([k, node, def]) => [k, def !== null && node.value === def ? null : node.value])),
  hasContent: () => pages.length > 0,
});
/* Indra is the default; without WebGPU, readOcr switches the select to PP-OCRv6 small (packed engine when WebGPU has an adapter, else onnxruntime-web) */
runBtn.onclick = () => { paused = false; autoRun(); };
stopBtn.onclick = () => { if (!running) return; paused = true; stopBtn.disabled = true; setStatus("Stopping after this page..."); };
clearBtn.onclick = clearAll;
resetBtn.onclick = () => { resetResults(); setStatus("Results cleared. Press Run, or change a setting, to read again."); };
copyBtn.onclick = async () => {
  try { await navigator.clipboard.writeText(allText()); setStatus("Copied all text to clipboard."); }
  catch (e) { console.error("[copy] failed", e); setStatus("Copy failed: " + (e && e.message || e)); }
};
txtBtn.onclick = () => download("ocr.txt", allText(), "text/plain");
mdBtn.onclick = () => download("ocr.md", allMarkdown(), "text/markdown");
jsonBtn.onclick = () => download("ocr.json", asJson(), "application/json");
htmlBtn.onclick = () => download("ocr.html", asHtml(), "text/html;charset=utf-8");

/* In-page preview overlay: JSON as text, HTML rendered in an iframe so the positioned
   layout is shown as-is. srcdoc is set via property to avoid attribute escaping, and
   the iframe is sandboxed (no allow-* tokens) since the export is static markup only. */
function showOverlay(title, node) {
  ovTitle.textContent = title;
  ovBody.innerHTML = "";
  ovBody.appendChild(node);
  overlay.hidden = false;
}
function hideOverlay() { overlay.hidden = true; ovBody.innerHTML = ""; }
ovClose.onclick = hideOverlay;
overlay.addEventListener("click", e => { if (e.target === overlay) hideOverlay(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !overlay.hidden) hideOverlay(); });
showJsonBtn.onclick = () => {
  const pre = document.createElement("pre");
  pre.textContent = asJson();
  showOverlay("ocr.json", pre);
};
showHtmlBtn.onclick = () => {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "");
  iframe.srcdoc = asHtml();
  showOverlay("ocr.html", iframe);
};

pagesEl.addEventListener("click", async e => {
  const reBtn = e.target.closest(".reocr");
  if (reBtn) { await reprocessPage(Number(reBtn.dataset.pg), "ocr"); return; }
  const txBtn = e.target.closest(".retext");
  if (txBtn) { await reprocessPage(Number(txBtn.dataset.pg), "text"); return; }
  const rotBtn = e.target.closest(".rot");
  if (rotBtn) { await rotatePage(Number(rotBtn.dataset.pg), Number(rotBtn.dataset.deg)); return; }
  const prev = e.target.closest(".preview");
  if (prev) { const z = (Number(prev.dataset.zoom) || 0) + 1; prev.dataset.zoom = z > 2 ? 0 : z; return; }
  const btn = e.target.closest(".copy-page");
  if (!btn) return;
  const pg = pages[Number(btn.dataset.pg)];
  if (!pg) return;
  try {
    await navigator.clipboard.writeText(pg.text || "");
    const prev = btn.textContent; btn.textContent = "Copied";
    setTimeout(() => { btn.textContent = prev; }, 1200);
  } catch (err) { console.error("[copy-page] failed", err); setStatus("Copy failed: " + (err && err.message || err)); }
});


setStatus("Ready - choose images or a PDF.");
estimateBtn.disabled = true; runBtn.disabled = true; stopBtn.disabled = true; clearBtn.disabled = true; resetBtn.disabled = true;
