// The page: an image or a PDF page in, Pleias-OCR (engine.js, in worker.js) on WebGPU, the page with its blocks boxed
// and the markdown out. Logs go through relay.js, the worker's too (?log=1 shows them).
//   ?models=models/  reads the weights from another folder (run/fetch_models.sh fills web/models/)
//   ?thread=main     runs the pipeline on the main thread
import { createRuntime, hasWebGPU } from "./worker.js";

const BUILD = "2026-12-24-a"; // keep equal to build.json
const QUERY = new URLSearchParams(location.search);
const MODELS = new URL(QUERY.get("models") || "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/pleias-ocr/v2-int8/", location.href).href;
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
const DPI = 200, MAX_PDF_PIXELS = 16e6;   // 16 MP is the largest canvas on older iPhones
const PREVIEW = 1400, STRIP = 1024;

// The weights in bytes, by set: for the progress bar, and to name what is loading. run/page_smoke.mjs checks the sizes.
const SETS = {
  core: { name: "the models", files: { "det.onnx": 283924, "orient2_page.onnx": 674089, "orient2_line.onnx": 176414, "route_v2_enc.onnx": 205624,
    "route_v2_page.onnx": 300907, "rel2.onnx": 3357264, "rel2_gemb.npy": 1572992, "rec_base.onnx": 2915080, "vocabs.json": 171746,
    "manifest.json": 1908, "accept_v2.json": 1644, "pregate_v0.json": 1248, "math1d_v2_config.json": 205, "math1d_v2_vocab.json": 45831,
    "uexc.json": 110421 } },
  cjk: { name: "the Chinese, Japanese and Korean reader", files: { "rec_cjk.onnx": 3030165 } },
  rtl: { name: "the Arabic and Hebrew reader", files: { "rec_rtl.onnx": 1353552 } },
  world: { name: "the reader for other scripts", files: { "rec_world.onnx": 1558170 } },
  math: { name: "the formula reader", files: { "math1d_v2_enc.onnx": 3152955, "math1d_v2_dec_step_kv.onnx": 2943240 } },
  hand: { name: "the handwriting reader", files: { "rec_hw_latin.onnx": 9050358, "linenet_v4.onnx": 647334 } },
};
window.PLEIAS_SETS = SETS;
const setOf = (file) => Object.values(SETS).find((s) => file in s.files) ?? null;
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const MB = (n) => `${(n / 1e6).toFixed(1)} MB`;

const $ = (id) => document.getElementById(id);
const relay = (window.Relay || { start() { return this; }, log() {}, warn() {}, error() {} }).start({ page: "pleias-ocr", build: BUILD });
$("build").textContent = BUILD;
fetch("build.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (!b || !b.build || b.build === BUILD) return;
  relay.warn("stale page", { running: BUILD, current: b.build });
  let tried = null;
  try { tried = sessionStorage.getItem("pleias-ocr:reloaded-for"); sessionStorage.setItem("pleias-ocr:reloaded-for", b.build); } catch {}
  if (tried === b.build) return;
  const url = new URL(location.href);
  url.searchParams.set("b", b.build);
  location.replace(url.href);
}).catch(() => {});

// frac: null hides the bar. The amount is outside the live region, so a screen reader hears each step once.
function status(text, kind = "", frac = null, amount = "") {
  $("status").className = `status ${kind}`;
  if ($("status-text").textContent !== text) $("status-text").textContent = text;
  $("status-bar").hidden = frac === null;
  if (frac !== null) $("status-bar").value = Math.min(1, frac);
  $("status-amount").textContent = amount;
}

// ------------------------------------------------------------------ the pipeline, in a worker or here

const waiting = new Map();
let send = null, calls = 0, stage = "load", reading = "";
const call = (op, args = {}, transfer = []) => new Promise((resolve, reject) => {
  const id = ++calls;
  waiting.set(id, { resolve, reject });
  send({ id, op, ...args }, transfer);
});
function failAll(error) {
  for (const w of waiting.values()) w.reject(error);
  waiting.clear();
}

function receive(m) {
  if (m.type === "log") return void (relay[m.level === "info" ? "log" : m.level] ?? relay.log).call(relay, m.message, m.attrs);
  if (m.type === "fetch") return onFetch(m);
  const w = waiting.get(m.id);
  if (!w) return;
  waiting.delete(m.id);
  if (m.error) w.reject(Object.assign(new Error(m.error.message), { stack: m.error.stack })); else w.resolve(m.result);
}

const fetching = new Map();   // file -> bytes so far, for the files of the current load or read
let fetchedInRead = false;
function onFetch({ file, loaded, total, done }) {
  fetching.set(file, loaded);
  if (stage === "load") {
    const all = sum(SETS.core.files), got = [...fetching.values()].reduce((a, b) => a + b, 0);
    return status("Loading the models…", "", got / all, `${MB(Math.min(got, all))} of ${MB(all)}`);
  }
  fetchedInRead = true;
  const set = setOf(file), all = set?.files[file] ?? total;
  if (done) return status(reading);
  status(`This page needs ${set?.name ?? file}. Loading it…`, "", all ? loaded / all : 0, `${MB(loaded)} of ${MB(all)}`);
}

function startWorker() {
  return new Promise((resolve) => {
    let worker, up = false;
    const giveUp = (why) => {
      clearTimeout(timer);
      worker?.terminate();
      waiting.clear();
      relay.warn("no worker, using the main thread", { why });
      resolve(false);
    };
    const timer = setTimeout(() => giveUp("no answer in 15 s"), 15000);
    try { worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" }); } catch (e) { return giveUp(String(e)); }
    worker.addEventListener("message", (e) => receive(e.data));
    worker.addEventListener("error", (e) => {
      if (!up) return giveUp(e.message || "the worker did not start");
      relay.error(`worker: ${e.message}`, { source: (e.filename || "").split("/").pop(), line: e.lineno });
      failAll(new Error(e.message || "the worker stopped"));
    });
    send = (m, transfer) => worker.postMessage(m, transfer);
    call("probe").then((gpu) => {
      if (!gpu) return giveUp("the worker has no WebGPU");
      clearTimeout(timer);
      up = true;
      resolve(true);
    });
  });
}

let ready = false;
async function boot() {
  const t0 = performance.now();
  try {
    if (!(await hasWebGPU())) {
      relay.warn("no WebGPU", { secure: isSecureContext, api: !!navigator.gpu });
      for (const el of document.querySelectorAll(".input input, .input select")) el.disabled = true;
      $("drop").classList.add("off");
      return status("This browser has no WebGPU, which this page needs, so it cannot read pages here. "
        + "A current version of Chrome, Edge or Safari usually has it.", "error");
    }
    status("Loading the models…", "", 0);
    const inWorker = QUERY.get("thread") !== "main" && await startWorker();
    if (!inWorker) {
      const handle = createRuntime(receive);
      send = (m) => { handle(m); };
    }
    relay.log("loading", { models: MODELS, thread: inWorker ? "worker" : "main" });
    await call("load", { base: MODELS });
    const ms = Math.round(performance.now() - t0), bytes = [...fetching.values()].reduce((a, b) => a + b, 0);
    relay.log("ready", { ms, bytes, thread: inWorker ? "worker" : "main" });
    ready = true;
    stage = "read";
    status(`Ready: ${MB(bytes)} of models loaded. Choose a page.`, "ready");
    pump();
  } catch (e) {
    relay.error(e);
    status(`The models did not load: ${e.message}. Reload the page to try again.`, "error");
  }
}

// ------------------------------------------------------------------ input

// Gray in strips, so that a large photo needs no canvas of its full size, and a small colour copy for the screen
function fromSource(source, w, h) {
  const data = new Uint8Array(w * h), strip = new OffscreenCanvas(w, Math.min(STRIP, h));
  const ctx = strip.getContext("2d", { willReadFrequently: true });
  for (let y = 0; y < h; y += STRIP) {
    const n = Math.min(STRIP, h - y);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, n);
    ctx.drawImage(source, 0, -y);
    const p = ctx.getImageData(0, 0, w, n).data;
    // OpenCV's RGB to gray, 15-bit fixed point (PLAN.md 4.11)
    for (let i = 0, o = y * w; i < p.length; i += 4) data[o++] = (p[i] * 9798 + p[i + 1] * 19235 + p[i + 2] * 3735 + 16384) >> 15;
  }
  const k = Math.min(1, PREVIEW / Math.max(w, h));
  const preview = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const pc = preview.getContext("2d");
  pc.fillStyle = "#fff";
  pc.fillRect(0, 0, preview.width, preview.height);
  pc.imageSmoothingQuality = "high";
  pc.drawImage(source, 0, 0, preview.width, preview.height);
  return { gray: { w, h, data }, preview };
}

async function openImage(file) {
  let bm;
  try { bm = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) {   // from-image: turned as its EXIF says
    relay.warn("decode failed", { e: String(e), type: file.type });
    throw new Error("this browser cannot open it as an image");
  }
  try { return fromSource(bm, bm.width, bm.height); } finally { bm.close(); }
}

let pdf = null, pdfPage = 1, pdfName = "";
async function openPdf(file) {
  status("Opening the PDF…");
  const lib = await import(PDFJS);
  lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  pdfPage = 1;
  pdfName = file.name;
  relay.log("pdf", { pages: pdf.numPages, bytes: file.size });
}
function showPdfNav() {
  $("pdf-nav").hidden = !pdf || pdf.numPages < 2;
  if (!pdf) return;
  $("page-of").textContent = `page ${pdfPage} of ${pdf.numPages}`;
  // aria-disabled, not disabled: a disabled button would drop the keyboard focus on the first and last page
  $("prev").setAttribute("aria-disabled", pdfPage <= 1);
  $("next").setAttribute("aria-disabled", pdfPage >= pdf.numPages);
}
async function renderPdfPage(n) {
  status(`Drawing page ${n}…`);
  const page = await pdf.getPage(n), one = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(DPI / 72, Math.sqrt(MAX_PDF_PIXELS / (one.width * one.height))) });
  const c = new OffscreenCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvasContext: c.getContext("2d"), viewport, background: "white" }).promise;
  return fromSource(c, c.width, c.height);
}

// ------------------------------------------------------------------ reading, one job at a time; the newest waits

let busy = false, next = null, last = null;
const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
function request(job) {
  if (job.kind !== "again" || !next) next = job;
  if (!ready && job.file && !$("file").disabled) relay.log("waiting for the models", { name: job.file.name });
  pump();
}
async function pump() {
  if (!ready || busy || !next) return;
  busy = true;
  const job = next;
  next = null;
  let name = job.file?.name || "the page";
  try {
    if (job.kind === "file") {
      pdf = null;
      showPdfNav();
      if (isPdf(job.file)) await openPdf(job.file);
      else {
        status(`Opening ${name}…`);
        last = { ...(await openImage(job.file)), name };
        relay.log("image", { w: last.gray.w, h: last.gray.h, bytes: job.file.size, type: job.file.type });
      }
    }
    if (pdf && job.kind !== "again") {
      showPdfNav();
      name = `page ${pdfPage}`;
      const n = pdfPage;
      last = { ...(await renderPdfPage(n)), name: `${pdfName.replace(/\.pdf$/i, "")}-${n}`, title: name };
    }
    if (last) await read(last);
  } catch (e) {
    relay.error(e);
    status(`Could not read ${name}: ${e.message}${/\blost\b/.test(e.message) ? ". Reload the page to try again." : ""}`, "error");
  } finally {
    busy = false;
  }
  pump();
}

async function read(page) {
  const { gray } = page, title = page.title ?? page.name, hand = $("handwriting").value;
  const options = { script: $("script").value, handwriting: hand === "auto" ? "auto" : hand === "yes", furniture: $("furniture").checked, regions: true };
  reading = `Reading ${title} (${gray.w} × ${gray.h})…`;
  status(reading);
  fetching.clear();
  fetchedInRead = false;
  $("result").setAttribute("aria-busy", "true");
  relay.log("reading", { name: title, w: gray.w, h: gray.h, ...options });
  try {
    const copy = gray.data.slice(), t0 = performance.now();   // the buffer moves to the worker; ours is kept to read again
    const r = await call("read", { gray: { w: gray.w, h: gray.h, data: copy }, options }, [copy.buffer]);
    const ms = performance.now() - t0;
    page.result = r;
    relay.log("page", { name: title, lines: r.lines.length, blocks: r.blocks?.length, chars: r.markdown.length, ms: Math.round(ms), timings: r.timings,
      rotation: r.rotation, skew: r.skew, downloaded: fetchedInRead });
    if (r.timings?.reduced) relay.warn("read at reduced size");
    show(page, ms);
    if ($("furniture").checked !== options.furniture) await remark();
    const found = r.markdown.trim() ? `${r.lines.length} line${r.lines.length === 1 ? "" : "s"} read in ${(ms / 1000).toFixed(1)} s` : "No text found";
    status(`${found}${r.rotation ? `. The page was turned ${r.rotation}°` : ""}.`, "ready");
  } finally {
    $("result").setAttribute("aria-busy", "false");
  }
}

async function remark() {
  const r = last?.result;
  if (!r) return;
  const furniture = $("furniture").checked;
  try {
    r.markdown = await call("markdown", { doc: r.doc, furniture });
    if (last.result === r) $("md").textContent = r.markdown;
    relay.log("markdown", { furniture, chars: r.markdown.length });
  } catch (e) {
    relay.error(e);
    status(`Could not rewrite the markdown: ${e.message}`, "error");
  }
}

// ------------------------------------------------------------------ output

const KINDS = [   // colour, name, block labels
  ["#c4610f", "heading", ["title", "heading"]],
  ["#3b6fd9", "text", ["paragraph", "drop_capital"]],
  ["#a8328f", "table", ["table"]],
  ["#6b46c1", "formula", ["equation"]],
  ["#b4372b", "form field", ["field", "label"]],
  ["#13808c", "caption or note", ["caption", "footnote", "marginalia"]],
  ["#8f7400", "handwriting", ["handwritten_note", "signature"]],
  ["#2b8a3e", "picture or code", ["image", "barcode", "qr_code"]],
  ["#77776f", "header or footer", ["header", "footer", "page_number"]],
];
const OTHER = ["#4a5568", "other"];
const kindOf = (label) => KINDS.find((k) => k[2].includes(label)) ?? OTHER;

const STAGES = { orient: "First look: lines and direction", det: "Finding lines", route: "Telling scripts apart", rec: "Reading lines", math: "Formulas",
  layout: "Order, blocks and tables" };
const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

function show(page, ms) {
  const { result: r, preview } = page;
  $("result").hidden = false;
  $("md").textContent = r.markdown;
  $("reduced").hidden = !r.timings?.reduced;

  // the page in the frame of the boxes: rotation = degrees counter-clockwise it was turned to make it upright
  const k = (((r.rotation || 0) / 90) % 4 + 4) % 4, pw = preview.width, ph = preview.height, cv = $("canvas");
  [cv.width, cv.height] = k % 2 ? [ph, pw] : [pw, ph];
  const ctx = cv.getContext("2d");
  ctx.save();
  if (k === 1) { ctx.translate(0, cv.height); ctx.rotate(-Math.PI / 2); }
  else if (k === 2) { ctx.translate(cv.width, cv.height); ctx.rotate(Math.PI); }
  else if (k === 3) { ctx.translate(cv.width, 0); ctx.rotate(Math.PI / 2); }
  ctx.drawImage(preview, 0, 0);
  ctx.restore();

  const sx = cv.width / r.size[0], sy = cv.height / r.size[1], counts = new Map();
  ctx.fillStyle = "rgb(47 95 208 / .16)";
  for (const { box: [x0, y0, x1, y1] } of r.lines) ctx.fillRect(x0 * sx, y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy);
  ctx.lineWidth = Math.max(2, cv.width / 400);
  for (const { label, box: [x0, y0, x1, y1] } of r.blocks ?? []) {
    const kind = kindOf(label);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    ctx.strokeStyle = kind[0];
    ctx.strokeRect(x0 * sx - 2, y0 * sy - 2, (x1 - x0) * sx + 4, (y1 - y0) * sy + 4);
  }
  const kinds = [...KINDS, OTHER].filter((x) => counts.has(x));
  $("legend").replaceChildren(...kinds.map((kind) => {
    const li = document.createElement("li"), dot = document.createElement("i");
    dot.style.background = kind[0];
    li.append(dot, `${kind[1]} (${counts.get(kind)})`);
    return li;
  }));
  cv.setAttribute("aria-label", `The page, with its blocks boxed: ${kinds.map((x) => `${x[1]} ${counts.get(x)}`).join(", ") || "none found"}`);

  const rows = Object.entries(r.timings ?? {}).filter(([key, v]) => typeof v === "number" && v >= 0.5 && !/^total/.test(key))
    .map(([key, v]) => [STAGES[key] ?? key, v]);
  $("times").replaceChildren(...[...rows, ["Total", ms]].map(([name, v]) => {
    const tr = document.createElement("tr"), th = document.createElement("th"), td = document.createElement("td");
    th.scope = "row";
    th.textContent = name;
    td.textContent = seconds(v);
    tr.append(th, td);
    return tr;
  }));
  $("times-note").hidden = !fetchedInRead;
}

let tipTimer = 0;
function tip(text) {
  clearTimeout(tipTimer);
  $("tip").textContent = text;
  tipTimer = setTimeout(() => { $("tip").textContent = ""; }, 2000);
}
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("md").textContent); tip("Copied"); } catch (e) { relay.warn("copy failed", { e: String(e) }); tip("Copy failed"); }
});
$("save").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([$("md").textContent], { type: "text/markdown" }));
  a.download = `${(last?.name ?? "page").replace(/\.(png|jpe?g|webp|gif|avif|heic|bmp|tiff?)$/i, "").replace(/[^\p{L}\p{N}.-]+/gu, "_")}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

const take = (file) => { if (file && !$("file").disabled) request({ kind: "file", file }); };
$("file").addEventListener("change", (e) => { take(e.target.files[0]); e.target.value = ""; });   // cleared, so the same file can be chosen again
const turn = (by) => {
  const n = pdfPage + by;
  if (!pdf || n < 1 || n > pdf.numPages) return;
  pdfPage = n;
  showPdfNav();
  request({ kind: "page" });
};
$("prev").addEventListener("click", () => turn(-1));
$("next").addEventListener("click", () => turn(1));
for (const id of ["script", "handwriting"]) $(id).addEventListener("change", () => { if (last) request({ kind: "again" }); });
$("furniture").addEventListener("change", () => { if (!busy) remark(); });   // a reading under way picks it up when it ends

// the whole window takes a drop, so a near miss does not replace the page with the file
const drop = $("drop");
window.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("over"); });
window.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files[0]); });
window.addEventListener("paste", (e) => { const f = e.clipboardData?.files?.[0]; if (f) { e.preventDefault(); take(f); } });

boot();
