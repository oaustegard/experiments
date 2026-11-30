/* Word, PowerPoint, Excel, OpenDocument, EPUB, RTF, HTML, LaTeX and the other formats pandoc
   reads, converted to Markdown or plain text by the official pandoc WebAssembly build
   (npm pandoc-wasm, pandoc 3.10). The router decides which files come here and with which
   pandoc reader (file.a2tFrom); this module only converts.

   pandoc runs in a module worker: one conversion is a synchronous call into the wasm and a
   large workbook can take seconds, which would freeze the page on the main thread. The
   58 MB binary (10.8 MB brotli on the wire) is kept in Cache Storage after the first
   download, so later visits start from disk. The worker keeps the bytes, so a conversion
   that kills the instance (pandoc exits on some malformed input) costs one fresh
   instantiation rather than another download. */
const relay = window.a2tRelay || { log() {}, warn() {}, error() {} };
const PANDOC_PKG = "pandoc-wasm@1.1.0";   /* pandoc 3.10 */
const PANDOC_QS = new URLSearchParams(location.search);
/* The npm binary unchanged (sha256 b47c9de52b5b...), stored in R2 brotli-compressed (q11): a 10.8 MB
   download where unpkg's gzip is 16 MB. unpkg is the fallback when R2 cannot be reached. */
const PANDOC_R2 = "https://model-packs.austegard.workers.dev/models/pandoc/pandoc-3.10-b47c9de52b5b.wasm";
const PANDOC_WASM = PANDOC_QS.get("pandocwasm") ? [PANDOC_QS.get("pandocwasm")] : [PANDOC_R2, "https://unpkg.com/" + PANDOC_PKG + "/src/pandoc.wasm"];
const PANDOC_CORE = "https://cdn.jsdelivr.net/npm/" + PANDOC_PKG + "/src/core.js/+esm";
const PANDOC_BYTES = 58580800;            /* unpacked size: the compressed Content-Length is useless for progress */
const FFLATE = "https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js";

/* A Lua filter shapes the text. Images cannot come along as files, so each becomes its alt
   text (default), a plain Markdown image link, or nothing; a figure becomes its caption, or
   the picture's alt text when it has no caption. Spans and divs are unwrapped: they carry
   only ids and classes (EPUB chapter anchors, ODT bookmarks), which GitHub Markdown would
   otherwise keep as raw HTML around the text. */
const IMAGE_FILTER = mode => [
  'local mode = "' + mode + '"',
  /* OCR: a marker naming the picture's path in the document and its alt text, both hex so no
     writer escapes them; the page swaps each marker for what OCR reads */
  "local function hex(s) return (s:gsub('.', function(c) return string.format('%02x', c:byte()) end)) end",
  /* two passes: figures first, so a captioned figure can clear its picture's alt text (the
     caption follows it, and would otherwise print twice); then the pictures themselves */
  "local function figure(el)",
  '  if mode == "drop" then return {} end',
  "  local c = pandoc.utils.blocks_to_inlines(el.caption.long)",
  '  if mode == "keep" or mode == "ocr" then',
  "    local out = pandoc.List(el.content)",
  '    if mode == "ocr" and #c > 0 then',
  "      out = out:map(function(b) return b:walk({ Image = function(i) i.caption = {} return i end }) end)",
  "    end",
  "    if #c > 0 then out:insert(pandoc.Plain(c)) end",
  "    return out",
  "  end",
  "  if #c > 0 then return pandoc.Plain(c) end",
  "  return el.content",
  "end",
  "local function image(el)",
  '  if mode == "drop" then return {} end',
  '  if mode == "keep" then el.attr = pandoc.Attr() return el end',
  '  if mode == "ocr" then return pandoc.Str("A2TIMG" .. hex(el.src) .. "Y" .. hex(pandoc.utils.stringify(el.caption)) .. "Z") end',
  "  return el.caption",
  "end",
  "return {",
  "  { Figure = figure },",
  "  { Span = function(el) return el.content end, Div = function(el) return el.content end, Image = image },",
  "}",
].join("\n");

/* The worker's code, written as a function so this module's parser checks it too; it runs
   only inside the worker, where it is the module body after the pandoc-wasm import. */
function pandocWorker(createPandocInstance, cfg) {
  const SOURCES = cfg.wasm, CACHE_KEY = SOURCES[0], TOTAL = cfg.total;
  let bytes = null, inst = null;
  /* Two kinds of Office file that pandoc 3.10 misreads, both written by openpyxl (and so by
     pandas): relationships with absolute part names (Target="/xl/worksheets/sheet1.xml") fail
     with "Entry not found: xl//xl/...", and text cells stored inline (t="inlineStr") come out
     empty, because the xlsx reader looks only at shared strings and formula results. Excel,
     LibreOffice and xlsxwriter write neither. Rewrite each absolute target relative to its
     .rels file's folder and each inline string as a formula-result string (t="str"); returns
     null when nothing needed changing. */
  async function normalizeOffice(blob) {
    const { unzipSync, zipSync, strFromU8, strToU8 } = await import(cfg.fflate);
    const z = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    let changed = false;
    const edit = (name, fn) => { const s = strFromU8(z[name]), t = fn(s); if (t !== s) { z[name] = strToU8(t); changed = true; } };
    for (const name of Object.keys(z)) {
      if (/\.rels$/.test(name)) {
        const dir = name.replace(/_rels\/[^/]*$/, "");
        edit(name, s => s.replace(/Target="\/([^"]*)"/g, (m, p) => 'Target="' + (dir && p.startsWith(dir) ? p.slice(dir.length) : p) + '"'));
      } else if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
        edit(name, s => s.replace(/<c([^>]*?)\st="inlineStr"([^>]*)>\s*<is>([\s\S]*?)<\/is>\s*<\/c>/g, (m, a, b, is) => {
          const text = [...is.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => x[1]).join("");
          return "<c" + a + ' t="str"' + b + "><v>" + text + "</v></c>";
        }));
      }
    }
    return changed ? new Blob([zipSync(z, { level: 0 })]) : null;
  }
  async function download() {
    let cache = null;
    try { cache = await caches.open("a2t-pandoc"); } catch (e) { cache = null; }
    if (cache) {
      try {
        const hit = await cache.match(CACHE_KEY);
        if (hit) { postMessage({ type: "progress", loaded: TOTAL, total: TOTAL, cached: true }); return { buf: await hit.arrayBuffer(), cached: true }; }
      } catch (e) { /* a broken cache entry: download again */ }
    }
    let res = null, why = [];
    for (const url of SOURCES) {
      try {
        const r = await fetch(url);
        if (r.ok) { res = r; break; }
        why.push(url + ": HTTP " + r.status);
      } catch (e) { why.push(url + ": " + (e && e.message || e)); }
      postMessage({ type: "note", text: "pandoc.wasm source failed, trying the next: " + why[why.length - 1] });
    }
    if (!res) throw new Error("pandoc.wasm download failed (" + why.join("; ") + ")");
    const reader = res.body.getReader(), parts = [];
    let loaded = 0, last = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); loaded += value.length;
      const now = Date.now();
      if (now - last > 150) { last = now; postMessage({ type: "progress", loaded, total: Math.max(TOTAL, loaded) }); }
    }
    const buf = new Uint8Array(loaded);
    let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    if (cache) {
      try { await cache.put(CACHE_KEY, new Response(buf, { headers: { "Content-Type": "application/wasm" } })); }
      catch (e) { postMessage({ type: "note", text: "could not keep pandoc.wasm in Cache Storage: " + (e && e.message || e) }); }
    }
    return { buf: buf.buffer, cached: false };
  }
  async function instance() {
    if (inst) return inst;
    let cached = null;
    if (!bytes) { const d = await download(); bytes = d.buf; cached = d.cached; }
    const t0 = performance.now();
    inst = await createPandocInstance(bytes);
    const version = inst.query({ query: "version" });
    postMessage({ type: "ready", version, ms: Math.round(performance.now() - t0), cached, bytes: bytes.byteLength });
    return inst;
  }
  self.onmessage = async (e) => {
    const m = e.data;
    try {
      const p = await instance();
      if (m.type === "load") return;
      const t0 = performance.now();
      const opts = { from: m.from, to: m.to, wrap: "none", "input-files": [m.name], filters: ["images.lua"] };
      /* a bibliography has no body: its entries are document metadata, which only a standalone
         Markdown file prints (as YAML front matter), so plain text falls back to Markdown */
      if (/^(biblatex|bibtex|ris)$/.test(m.from)) { opts.standalone = true; if (m.to === "plain") opts.to = "markdown"; }
      /* pictures for OCR: pandoc writes each to media/<its path in the document> */
      if (m.images === "ocr") opts["extract-media"] = "media";
      /* a workbook is checked before converting, since its inline strings vanish without an error;
         a document or deck only when pandoc fails on an absolute part name */
      let file = m.file, repaired = false;
      if (m.from === "xlsx") { const fixed = await normalizeOffice(file); if (fixed) { file = fixed; repaired = true; } }
      let r = await p.convert(opts, null, { [m.name]: file, "images.lua": m.filter });
      if (!r.stdout && !repaired && /Entry not found: \w+\/\//.test(r.stderr) && /^(docx|pptx)$/.test(m.from)) {
        const fixed = await normalizeOffice(file);
        if (fixed) { r = await p.convert(opts, null, { [m.name]: fixed, "images.lua": m.filter }); repaired = true; }
      }
      postMessage({ type: "result", id: m.id, text: r.stdout, stderr: r.stderr, warnings: r.warnings || [], media: r.mediaFiles || {}, repaired, ms: Math.round(performance.now() - t0) });
    } catch (err) {
      /* pandoc exiting or trapping leaves the instance unusable: start the next file on a new one */
      inst = null;
      postMessage({ type: m.type === "load" ? "fail" : "error", id: m.id, message: String(err && err.message || err) });
    }
  };
}
const WORKER_SRC = 'import { createPandocInstance } from "' + PANDOC_CORE + '";\n(' + pandocWorker.toString() + ")(createPandocInstance, " +
  JSON.stringify({ wasm: PANDOC_WASM, total: PANDOC_BYTES, fflate: FFLATE }) + ");\n";

const $ = id => document.getElementById(id);
const docSection = $("doc-section"), toSel = $("doc-to"), imgSel = $("doc-images");
const statusEl = $("doc-status"), barEl = $("doc-bar"), engineBadge = $("doc-engine");
const resultsEl = $("doc-results"), listEl = $("doc-list");

const docs = [];       /* { id, file, name, from, status: queued|working|done|error, text, warnings, ms, error } */
let seq = 0, worker = null, ready = null, busy = null;
const waiting = new Map();   /* conversion id -> resolve */

function setStatus(t) { statusEl.textContent = t; }
function setBar(frac) {
  barEl.style.display = frac == null ? "none" : "block";
  if (frac != null) barEl.firstElementChild.style.width = Math.round(Math.min(1, frac) * 100) + "%";
}
const fmtMB = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB";
const fmtSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : fmtMB(n);
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function ensureWorker() {
  if (worker) return ready;
  const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
  worker = new Worker(url, { type: "module" });
  ready = new Promise((resolve, reject) => {
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") {
        setBar(m.loaded / m.total);
        setStatus(m.cached ? "Starting pandoc from the browser cache…" : "Downloading pandoc " + fmtMB(m.loaded) + " of " + fmtMB(m.total) + " (once; it stays in the browser cache)…");
      } else if (m.type === "ready") {
        setBar(null);
        engineBadge.textContent = "pandoc " + m.version;
        engineBadge.className = "badge cpu";
        relay.log("pandoc ready", { version: m.version, init_ms: m.ms, cached: m.cached, bytes: m.bytes });
        resolve(m);
      } else if (m.type === "fail") {
        relay.error("pandoc load failed", { e: m.message });
        worker.terminate(); worker = null;
        setBar(null);
        reject(new Error(m.message));
      } else if (m.type === "note") {
        relay.warn("pandoc: " + m.text);
      } else if (m.type === "result" || m.type === "error") {
        const done = waiting.get(m.id);
        if (done) { waiting.delete(m.id); done(m); }
      }
    };
    worker.onerror = (e) => {
      const msg = (e && e.message) || "the pandoc worker failed to start";
      relay.error("pandoc worker error", { e: msg });
      for (const done of waiting.values()) done({ type: "error", message: msg });
      waiting.clear();
      worker.terminate(); worker = null;
      setBar(null);
      reject(new Error(msg));
    };
  });
  worker.postMessage({ type: "load" });
  return ready;
}

function convertOne(d) {
  const id = ++seq;
  return new Promise(resolve => {
    waiting.set(id, resolve);
    worker.postMessage({ type: "convert", id, name: d.name, from: d.from, to: toSel.value, images: imgSel.value, filter: IMAGE_FILTER(imgSel.value), file: d.file });
  });
}

/* Convert every queued document, one at a time (pandoc is single-threaded). A run that is
   already going picks up documents queued while it works. */
async function runQueue() {
  if (busy) return busy;
  busy = (async () => {
    try { await ensureWorker(); }
    catch (e) {
      for (const d of docs) if (d.status === "queued") { d.status = "error"; d.error = "pandoc did not load: " + e.message; }
      setStatus("pandoc did not load: " + e.message);
      render(); return;
    }
    for (let d; (d = docs.find(x => x.status === "queued")); ) {
      d.status = "working"; render();
      setStatus("Converting " + d.name + "…");
      const to = toSel.value, images = imgSel.value;
      const r = await convertOne(d);
      if (r.type === "error" || (!r.text && r.stderr)) {
        d.status = "error";
        d.error = (r.message || r.stderr || "pandoc produced no output").trim();
        relay.error("pandoc convert failed", { name: d.name, from: d.from, e: d.error });
      } else {
        d.status = "done"; d.text = r.text; d.warnings = r.warnings; d.ms = r.ms; d.to = to; d.repaired = r.repaired;
        if (images === "ocr") await sendImages(d, r.media);
        relay.log("pandoc convert", { name: d.name, from: d.from, to, images, bytes: d.file.size, chars: r.text.length, warnings: r.warnings.length, repaired: r.repaired, ms: r.ms });
      }
      /* a setting changed while this file converted: read it again with the new one */
      if (d.stale) { d.stale = false; d.status = "queued"; }
      render();
    }
    const ok = docs.filter(x => x.status === "done").length, bad = docs.filter(x => x.status === "error").length;
    setStatus(ok + " converted" + (bad ? " · " + bad + " failed" : "") + ".");
  })();
  try { await busy; } finally { busy = null; }
}

/* ---------- pictures inside documents, read by the OCR section ----------
   With Images set to Read with OCR, pandoc leaves a marker where each picture sat and hands
   over the pictures. Each raster picture big enough to hold text goes to the OCR section as
   a page; its reading comes back on an "ocr:page" event and replaces the marker. d.ocr keeps
   one entry per picture path for the life of the document, so converting it again (another
   Output setting) reuses the readings instead of sending the pictures a second time. */
const MARKER = /A2TIMG([0-9a-f]*)Y([0-9a-f]*)Z/g;
const unhex = h => { try { return new TextDecoder().decode(new Uint8Array((h.match(/../g) || []).map(x => parseInt(x, 16)))); } catch (e) { return ""; } };
const RASTER = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp" };
const MIN_SIDE = 24, MIN_AREA = 12000;   /* smaller pictures are bullets, icons and rules, not text */

async function sendImages(d, media) {
  d.ocr = d.ocr || {};
  const out = [];
  for (const m of d.text.matchAll(MARKER)) {
    const src = unhex(m[1]);
    if (d.ocr[src]) continue;
    const base = src.split("/").pop() || src;
    const entry = d.ocr[src] = { status: "skip", name: base };
    const blob = media["media/" + src] || Object.entries(media).find(([k]) => k.endsWith("/" + src))?.[1];
    const type = RASTER[(base.split(".").pop() || "").toLowerCase()];
    if (!blob) { entry.why = "not extracted"; continue; }
    if (!type) { entry.why = "not a raster image (" + (base.split(".").pop() || "?") + ")"; continue; }
    try {
      const bmp = await createImageBitmap(new Blob([blob], { type }));
      const w = bmp.width, h = bmp.height;
      bmp.close && bmp.close();
      if (Math.min(w, h) < MIN_SIDE || w * h < MIN_AREA) { entry.why = "too small to hold text (" + w + "×" + h + ")"; continue; }
    } catch (e) { entry.why = "could not decode"; continue; }
    const f = new File([blob], d.name + " › " + base, { type });
    f.a2tOrigin = { doc: d.id, key: src };
    entry.status = "pending";
    out.push(f);
  }
  if (out.length) {
    relay.log("doc images to ocr", { name: d.name, images: out.length });
    window.dispatchEvent(new CustomEvent("intake:ocr", { detail: out }));
  }
}

window.addEventListener("ocr:page", (e) => {
  const o = e.detail.origin, d = docs.find(x => x.id === o.doc);
  if (!d || !d.ocr || !d.ocr[o.key]) return;
  Object.assign(d.ocr[o.key], { status: e.detail.status, text: (e.detail.text || "").trim(), md: (e.detail.markdown || "").trim(), error: e.detail.error || null });
  render();
});

/* The document's text with each marker replaced: a picture's first appearance by what OCR
   read (quoted under the picture's name and alt text), a repeat or a picture with nothing
   to read by its alt text. Inside a table row the reading is folded onto one line. */
function docText(d) {
  if (!d.text || !d.ocr) return d.text || "";
  const plain = d.to === "plain", seen = new Set();
  const out = d.text.split("\n").map(line => line.replace(MARKER, (_, h, a) => {
    const src = unhex(h), alt = unhex(a), o = d.ocr[src] || {};
    const first = !seen.has(src); seen.add(src);
    const label = (o.name || src) + (alt && alt !== o.name ? ": " + alt : "");
    if (o.status === "pending") return "[image " + label + ", reading with OCR…]";
    const read = o.status === "done" && first ? (plain ? o.text : (o.md || o.text)) : "";
    if (!read) return alt || (!first && o.status === "done" && o.text ? "(image " + (o.name || src) + ", as above)" : "");
    if (/^\s*\|/.test(line)) return label + ": " + read.replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
    return plain ? "\n\n[image " + label + "]\n" + read + "\n\n"
                 : "\n\n> *image " + label + "*\n>\n" + read.split("\n").map(l => "> " + l).join("\n").replace(/> $/gm, ">") + "\n\n";
  })).join("\n");
  return out.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "");
}
function imageNote(d) {
  const all = Object.values(d.ocr || {});
  if (!all.length) return "";
  const sent = all.filter(o => o.status !== "skip"), read = sent.filter(o => o.status === "done").length;
  const parts = [];
  if (sent.length) parts.push(sent.length + " picture" + (sent.length > 1 ? "s" : "") + " sent to OCR, " + read + " read" + (read < sent.length ? " (the rest wait in the OCR section)" : ""));
  const skip = all.length - sent.length;
  if (skip) parts.push(skip + " left as alt text (" + [...new Set(all.filter(o => o.status === "skip").map(o => o.why))].join("; ") + ")");
  return parts.join(" · ");
}

function warningText(w) {
  if (!w) return "";
  if (typeof w === "string") return w;
  return w.type ? w.type + (w.contents != null ? ": " + (typeof w.contents === "string" ? w.contents : JSON.stringify(w.contents)) : "") : JSON.stringify(w);
}

function render() {
  resultsEl.hidden = docs.length === 0;
  listEl.innerHTML = docs.map(d => {
    const head = '<div class="result-head doc-head"><h3><span class="badge ' + (d.status === "done" ? "done" : d.status === "error" ? "error" : "pending") + '">' + d.status + "</span> " + esc(d.name) +
      ' <span class="doc-fmt">' + esc(d.from) + " &rarr; " + esc(d.to || toSel.value) + "</span></h3>" +
      (d.status === "done" ? '<button class="ghost" type="button" data-copy="' + d.id + '">Copy</button>' : "") + "</div>";
    let body = "";
    if (d.status === "done") {
      const text = docText(d);
      body = '<div class="plaintext doc-text">' + (text ? esc(text) : '<i class="doc-empty">pandoc found no text in this file.</i>') + "</div>";
      const meta = [fmtSize(d.file.size), text.length.toLocaleString() + " characters", d.ms + " ms"];
      const note = imageNote(d);
      if (note) meta.push(note);
      if (d.repaired) meta.push("file normalized for pandoc (openpyxl-style parts)");
      body += '<div class="meta-line">' + meta.join(" · ") + "</div>";
      if (d.warnings && d.warnings.length) body += '<details class="doc-warn"><summary>' + d.warnings.length + " pandoc warning" + (d.warnings.length > 1 ? "s" : "") + "</summary><ul>" + d.warnings.map(w => "<li>" + esc(warningText(w)) + "</li>").join("") + "</ul></details>";
    } else if (d.status === "error") {
      body = '<p class="doc-err">' + esc(d.error) + "</p>";
    }
    return '<div class="doc-item">' + head + body + "</div>";
  }).join("");
}

listEl.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  const d = docs.find(x => x.id === +b.dataset.copy);
  if (!d) return;
  try { await navigator.clipboard.writeText(docText(d)); b.textContent = "Copied"; }
  catch (err) { b.textContent = "Copy failed"; }
  setTimeout(() => (b.textContent = "Copy"), 1400);
});

/* all documents as one text: a single file as it is, several each under its own name */
function allText() {
  const done = docs.filter(d => d.status === "done");
  if (done.length === 1) return docText(done[0]);
  const plain = toSel.value === "plain";
  return done.map(d => (plain ? d.name + "\n" + "=".repeat(Math.min(72, d.name.length)) : "# " + d.name) + "\n\n" + docText(d).trim() + "\n").join("\n");
}
$("doc-copy").addEventListener("click", async () => {
  const b = $("doc-copy");
  try { await navigator.clipboard.writeText(allText()); b.textContent = "Copied"; }
  catch (err) { b.textContent = "Copy failed"; }
  setTimeout(() => (b.textContent = "Copy all"), 1400);
});
$("doc-dl").addEventListener("click", () => {
  const done = docs.filter(d => d.status === "done");
  if (!done.length) return;
  const ext = toSel.value === "plain" ? ".txt" : ".md";
  const name = done.length === 1 ? done[0].name.replace(/\.[^.]+$/, "") + ext : "documents" + ext;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([allText()], { type: ext === ".md" ? "text/markdown" : "text/plain" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
$("doc-clear").addEventListener("click", () => {
  docs.length = 0; render(); setStatus("Cleared. Drop a document.");
});

/* a changed output or image setting re-converts every document; the files are still in memory */
function settingsChanged() {
  A2T.sync();
  if (!docs.length) return;
  for (const d of docs) { if (d.status === "working") d.stale = true; else { d.status = "queued"; d.error = null; } }
  render(); runQueue();
}
toSel.addEventListener("change", settingsChanged);
imgSel.addEventListener("change", settingsChanged);

window.addEventListener("intake:doc", (e) => {
  docSection.hidden = false;
  for (const f of e.detail) docs.push({ id: ++seq, file: f, name: f.name || "document", from: f.a2tFrom, status: "queued", text: "", warnings: [] });
  render(); runQueue();
});

/* settings in the address bar (see A2T in the router): only when they differ from the default */
const DOC_URL = [["docto", toSel, "gfm"], ["docimg", imgSel, "ocr"]];
for (const [k, node] of DOC_URL) {
  const v = A2T.qs.get(k);
  if (v != null && [...node.options].some(o => o.value === v)) node.value = v;
}
A2T.register("doc", {
  el: docSection, keys: DOC_URL.map(x => x[0]),
  params: () => Object.fromEntries(DOC_URL.map(([k, node, def]) => [k, node.value === def ? null : node.value])),
  hasContent: () => docs.length > 0,
});
setStatus("Drop a Word, PowerPoint, Excel, OpenDocument, EPUB, HTML or LaTeX file. pandoc (11 MB) downloads on first use.");
console.log("[doc] ready");