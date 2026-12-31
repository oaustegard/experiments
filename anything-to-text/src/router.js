  /* One drop zone, two engines. Classify each dropped file by type and fan out
     to the OCR engine (images / PDF) or the transcription engine (audio / video)
     via intake events; the engines reveal their own sections on receipt. */
  const drop = document.getElementById("drop");
  const fileInput = document.getElementById("file");
  const note = document.getElementById("route-note");
  const isOcr = f => f.type.startsWith("image/") || f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");
  const isAv  = f => f.type.startsWith("audio/") || f.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|mp3|wav|m4a|flac|ogg|opus|aac)$/i.test(f.name || "");
  /* Documents go to pandoc. Extension -> pandoc reader, for the formats pandoc 3.10 reads
     that have an unambiguous extension (.xml and .json could be several readers, .txt is
     already text). MIME types cover files a phone saved without an extension. */
  const DOC_EXT = {
    docx: "docx", docm: "docx", dotx: "docx", pptx: "pptx", pptm: "pptx", potx: "pptx", xlsx: "xlsx", xlsm: "xlsx",
    odt: "odt", ott: "odt", epub: "epub", rtf: "rtf", html: "html", htm: "html", xhtml: "html", xht: "html",
    tex: "latex", latex: "latex", ltx: "latex", rst: "rst", org: "org", textile: "textile", mediawiki: "mediawiki", wiki: "mediawiki",
    dbk: "docbook", docbook: "docbook", ipynb: "ipynb", fb2: "fb2", opml: "opml", csv: "csv", tsv: "tsv", typ: "typst",
    dj: "djot", djot: "djot", md: "markdown", markdown: "markdown", mkd: "markdown", mdown: "markdown", bib: "biblatex", ris: "ris",
    adoc: "asciidoc", asciidoc: "asciidoc", t2t: "t2t", muse: "muse", pod: "pod",
  };
  const DOC_MIME = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "application/vnd.oasis.opendocument.text": "odt", "application/epub+zip": "epub",
    "application/rtf": "rtf", "text/rtf": "rtf", "text/html": "html", "application/xhtml+xml": "xhtml",
    "text/markdown": "md", "text/csv": "csv", "text/tab-separated-values": "tsv",
    "application/x-ipynb+json": "ipynb", "application/x-tex": "tex", "application/x-latex": "tex", "text/x-tex": "tex",
  };
  const extOf = f => { const m = /\.([a-z0-9]+)$/i.exec(f.name || ""); return m ? m[1].toLowerCase() : ""; };
  const docFrom = f => DOC_EXT[extOf(f)] || DOC_EXT[DOC_MIME[f.type] || ""] || null;
  const isDoc = f => !isOcr(f) && !isAv(f) && !!docFrom(f);
  /* the binary Office formats before 2007 (and OpenDocument slides and sheets): pandoc reads none of them */
  const LEGACY = /\.(doc|dot|xls|xlt|ppt|pps|pot|odp|ods|pages|key|numbers)$/i;
  const LEGACY_MIME = new Set(["application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint"]);

  /* Content sniffing. A file's declared type/name is not always trustworthy: phones save a
     downloaded arXiv PDF as e.g. "2401.12345" (the ".12345" reads like an extension) with an
     empty or "application/octet-stream" MIME, so isOcr/isAv miss it. We read the first bytes
     and match the file's magic number instead. Only formats the OCR engine can actually
     handle are listed (PDF + the image types createImageBitmap decodes). */
  const MAGIC = [
    { mime: "application/pdf", ext: "pdf",  test: b => b[0]===0x25 && b[1]===0x50 && b[2]===0x44 && b[3]===0x46 },                                             // %PDF
    { mime: "image/png",       ext: "png",  test: b => b[0]===0x89 && b[1]===0x50 && b[2]===0x4E && b[3]===0x47 },                                             // \x89PNG
    { mime: "image/jpeg",      ext: "jpg",  test: b => b[0]===0xFF && b[1]===0xD8 && b[2]===0xFF },                                                            // JPEG SOI
    { mime: "image/gif",       ext: "gif",  test: b => b[0]===0x47 && b[1]===0x49 && b[2]===0x46 && b[3]===0x38 },                                             // GIF8
    { mime: "image/webp",      ext: "webp", test: b => b[0]===0x52 && b[1]===0x49 && b[2]===0x46 && b[3]===0x46 && b[8]===0x57 && b[9]===0x45 && b[10]===0x42 && b[11]===0x50 }, // RIFF....WEBP
    { mime: "image/bmp",       ext: "bmp",  test: b => b[0]===0x42 && b[1]===0x4D },                                                                           // BM
    { mime: "image/tiff",      ext: "tiff", test: b => (b[0]===0x49 && b[1]===0x49 && b[2]===0x2A && b[3]===0x00) || (b[0]===0x4D && b[1]===0x4D && b[2]===0x00 && b[3]===0x2A) }, // II*. / MM.*
  ];
  async function sniff(file) {
    try {
      const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      return MAGIC.find(m => m.test(buf)) || await sniffDoc(file, buf);
    } catch (e) { console.warn("[sniff] failed for", file && file.name, e); return null; }
  }
  /* A zip is a document when its member names say which kind: EPUB and OpenDocument store
     their mimetype first, and an Office file names word/, ppt/ or xl/ in the central
     directory at the end. An OLE2 compound file is a pre-2007 Office document. */
  async function sniffDoc(file, b) {
    if (b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) return { legacy: true };
    if (!(b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04)) return null;
    const latin = u => String.fromCharCode.apply(null, u);
    const head = latin(new Uint8Array(await file.slice(0, 128).arrayBuffer()));
    if (head.includes("mimetypeapplication/epub+zip")) return { mime: "application/epub+zip", ext: "epub" };
    if (head.includes("mimetypeapplication/vnd.oasis.opendocument.text")) return { mime: DOC_EXT_MIME.odt, ext: "odt" };
    if (head.includes("mimetypeapplication/vnd.oasis.opendocument")) return { legacy: true };
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65536)).arrayBuffer());
    let names = "";
    for (let i = 0; i < tail.length; i += 8192) names += latin(tail.subarray(i, i + 8192));
    if (names.includes("word/document")) return { mime: DOC_EXT_MIME.docx, ext: "docx" };
    if (names.includes("ppt/presentation")) return { mime: DOC_EXT_MIME.pptx, ext: "pptx" };
    if (names.includes("xl/workbook")) return { mime: DOC_EXT_MIME.xlsx, ext: "xlsx" };
    return null;
  }
  const DOC_EXT_MIME = Object.fromEntries(Object.entries(DOC_MIME).reverse().map(([m, e]) => [e, m]));
  const ensureExt = (name, ext) => {
    const base = (name && name.trim()) ? name : "file";
    return new RegExp("\\." + ext + "$", "i").test(base) ? base : base + "." + ext;
  };
  /* Re-tag files the quick check couldn't classify. A matched file is re-wrapped as a proper
     File with the right MIME and extension so the downstream OCR/transcribe engines accept it
     unchanged; unmatched files pass through untouched (and get counted as "unsupported"). */
  async function classify(fileList) {
    const out = [];
    for (const f of fileList) {
      if (isOcr(f) || isAv(f) || isDoc(f)) { out.push(f); continue; }
      if (LEGACY.test(f.name || "") || LEGACY_MIME.has(f.type)) { f.a2tLegacy = true; out.push(f); continue; }
      const m = await sniff(f);
      if (m && m.legacy) { f.a2tLegacy = true; out.push(f); continue; }
      if (m) {
        const tagged = new File([f], ensureExt(f.name, m.ext), { type: m.mime });
        console.log("[sniff]", (f.name || "(unnamed)"), (f.type || "no-type"), "->", m.mime, "as", tagged.name);
        out.push(tagged);
      } else {
        out.push(f);
      }
    }
    return out;
  }

  /* ---------- word diff between two models' readings ----------
     Tokens are whitespace-separated words, so line breaks and spacing never count as a
     difference. Indra writes Markdown (headings, lists, tables) and the other models write
     plain lines, so markup is left out of the comparison: a token that is only markup is
     shown but never compared, and markup around a word is stripped before comparing.
     Matching is a longest common subsequence after trimming the common head and tail. */
  const MARKUP_ONLY = /^[#>*_|`:=~+-]+$/;
  const DIFF_CELLS = 12e6;   /* LCS table cap (Uint16, about 24 MB): some 3400 x 3400 words */
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  function normTok(t) {
    return t.replace(/\\([\\`*_{}\[\]()#+\-.!|$])/g, "$1").replace(/^[#>*_|`]+/, "").replace(/[*_|`]+$/, "");
  }
  function tokenize(text) {
    const parts = String(text || "").split(/(\s+)/);   /* even: word, odd: the whitespace after it */
    const lead = parts[0] === "" && parts.length > 1 ? parts[1] : "";
    const toks = [];
    for (let i = lead ? 2 : 0; i < parts.length; i += 2) {
      if (!parts[i]) continue;
      const key = MARKUP_ONLY.test(parts[i]) ? "" : normTok(parts[i]);
      toks.push({ t: parts[i], ws: parts[i + 1] || "", key: key || null });
    }
    return { lead, toks };
  }
  /* matched flags for two key arrays, or null when the middle is too long for the table */
  function lcsMatch(a, b) {
    const n = a.length, m = b.length;
    const ma = new Uint8Array(n), mb = new Uint8Array(m);
    let s = 0;
    while (s < n && s < m && a[s] === b[s]) { ma[s] = mb[s] = 1; s++; }
    let ea = n, eb = m;
    while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; ma[ea] = mb[eb] = 1; }
    const N = ea - s, M = eb - s;
    if (N && M) {
      if ((N + 1) * (M + 1) > DIFF_CELLS) return null;
      const W = M + 1, L = new Uint16Array((N + 1) * W);
      for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--)
        L[i * W + j] = a[s + i] === b[s + j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
      for (let i = 0, j = 0; i < N && j < M; ) {
        if (a[s + i] === b[s + j]) { ma[s + i] = mb[s + j] = 1; i++; j++; }
        else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) i++;
        else j++;
      }
    }
    return [ma, mb];
  }
  /* one side as HTML, runs of words the other model did not read wrapped in <mark class="d"> */
  function markHtml(tk, same) {
    let html = esc(tk.lead), open = false;
    for (let i = 0; i < tk.toks.length; i++) {
      const x = tk.toks[i], d = !same[i];
      if (d && !open) { html += '<mark class="d">'; open = true; }
      if (!d && open) { html += "</mark>"; open = false; }
      html += esc(x.t);
      if (open && !(i + 1 < tk.toks.length && !same[i + 1])) { html += "</mark>"; open = false; }
      html += esc(x.ws);
    }
    return html + (open ? "</mark>" : "");
  }
  /* -> { a, b: HTML of each side; hunks: places they disagree; agree: share of words in
     common, 0..1; words: words compared on both sides }. hunks and agree are null when the
     texts are too long to align. */
  function diff(textA, textB) {
    const A = tokenize(textA), B = tokenize(textB);
    const ia = [], ib = [];
    A.toks.forEach((x, i) => { if (x.key) ia.push(i); });
    B.toks.forEach((x, i) => { if (x.key) ib.push(i); });
    const m = lcsMatch(ia.map(i => A.toks[i].key), ib.map(i => B.toks[i].key));
    if (!m) return { a: esc(textA || ""), b: esc(textB || ""), hunks: null, agree: null, words: ia.length + ib.length, sideA: null, sideB: null };
    const sameA = A.toks.map(x => !x.key), sameB = B.toks.map(x => !x.key);
    const pa = [], pb = [];
    ia.forEach((ti, k) => { if (m[0][k]) { sameA[ti] = true; pa.push(k); } });
    ib.forEach((ti, k) => { if (m[1][k]) { sameB[ti] = true; pb.push(k); } });
    /* a hunk is a gap between consecutive matched words on either side */
    let hunks = 0;
    for (let k = 0; k <= pa.length; k++) {
      const ga = (k < pa.length ? pa[k] : ia.length) - (k ? pa[k - 1] : -1);
      const gb = (k < pb.length ? pb[k] : ib.length) - (k ? pb[k - 1] : -1);
      if (ga > 1 || gb > 1) hunks++;
    }
    const total = ia.length + ib.length;
    return { a: markHtml(A, sameA), b: markHtml(B, sameB), hunks, agree: total ? (2 * pa.length) / total : 1, words: total,
             sideA: { keys: A.toks.map(x => x.key), same: sameA }, sideB: { keys: B.toks.map(x => x.key), same: sameB } };
  }
  /* Map each token of a diff side to a word of another token list of the same reading (the
     OCR words that carry page boxes): -> Int32Array, word index or -1 per token. The two
     lists hold the same words, so the LCS pairs them up; Markdown and joined hyphenation
     leave a few tokens unpaired. null when too long to align. */
  function align(keys, words) {
    const wk = words.map(w => MARKUP_ONLY.test(w) ? null : (normTok(w) || null));
    const ia = [], ib = [];
    keys.forEach((k, i) => { if (k) ia.push(i); });
    wk.forEach((k, j) => { if (k) ib.push(j); });
    const m = lcsMatch(ia.map(i => keys[i]), ib.map(j => wk[j]));
    if (!m) return null;
    const out = new Int32Array(keys.length).fill(-1);
    const pa = ia.filter((_, k) => m[0][k]), pb = ib.filter((_, k) => m[1][k]);
    pa.forEach((ti, k) => { out[ti] = pb[k]; });
    return out;
  }

  /* ---------- settings in the address bar ----------
     Each engine registers its section, the query keys it owns and a function returning its
     current settings; sync() rewrites the query (replaceState, no history entries) with the
     settings of every visible section, so the address bar is always a link to this exact
     setup. Keys the page does not own (?log, ?b, ?ort, ...) are kept.
     ?mode=ocr|transcribe opens the page on one engine: its section shows at once, before any
     file, and the drop zone asks for that kind of file. sync() writes it while only one
     engine is in use. Use all modes, or dropping a file of the other kind, leaves it; after
     that the session no longer writes a mode. */
  const MODES = { ocr: "images or a PDF", transcribe: "audio or video", doc: "a Word, PowerPoint, Excel or other document" };
  const MODE_NAMES = { ocr: "OCR", transcribe: "Transcription", doc: "Documents" };
  const qs0 = new URLSearchParams(location.search);
  const sections = {};
  let pinned = MODES[qs0.get("mode")] ? qs0.get("mode") : null;
  let allModes = false;
  const dropBig = drop.querySelector(".big");
  const DROP_ANY = dropBig.innerHTML;
  const scanBtn = document.getElementById("scan"), recBtn = document.getElementById("record");
  const modeBar = document.getElementById("mode-bar"), modeText = document.getElementById("mode-text");
  function showPin() {
    if (pinned) dropBig.textContent = "Drop " + MODES[pinned];
    else dropBig.innerHTML = DROP_ANY;
    modeBar.hidden = !pinned;
    /* a one-engine link offers the capture button that feeds that engine */
    scanBtn.hidden = !!pinned && pinned !== "ocr";
    document.getElementById("drop-kinds").hidden = !!pinned && pinned !== "doc";
    recBtn.hidden = !!pinned && pinned !== "transcribe";
    if (pinned) modeText.textContent = MODE_NAMES[pinned] + " only: this link opens the page in " + MODE_NAMES[pinned] + " mode, with the settings it carries.";
  }
  function sync() {
    const cur = new URLSearchParams(location.search), out = new URLSearchParams();
    const owned = new Set(["mode"]);
    for (const s of Object.values(sections)) s.keys.forEach(k => owned.add(k));
    const vis = Object.keys(sections).filter(n => !sections[n].el.hidden);
    if (vis.length === 1 && !allModes) out.set("mode", vis[0]);
    for (const n of vis) for (const [k, v] of Object.entries(sections[n].params())) if (v != null && v !== "") out.set(k, v);
    for (const [k, v] of cur) if (!owned.has(k)) out.append(k, v);
    const q = out.toString();
    if (q !== cur.toString()) history.replaceState(history.state, "", location.pathname + (q ? "?" + q : "") + location.hash);
  }
  /* def: { el: section, keys: [query keys], params: () => ({key: value}), hasContent: () => bool }.
     Without a mode, a section whose keys are in the address shows at load. */
  function register(name, def) {
    sections[name] = def;
    if (pinned ? pinned === name : def.keys.some(k => qs0.has(k))) def.el.hidden = false;
  }
  function release() {
    if (!pinned) return;
    const s = sections[pinned];
    pinned = null; allModes = true;
    if (s && !s.hasContent()) s.el.hidden = true;
    showPin(); showTabs(); sync();
  }
  /* A drop switches the page to the engines it feeds: the other sections hide and keep their
     work, and a button per engine with work brings it back. Before 2026-12-18 a drop only
     revealed its engine, so an m4a dropped after a 131-page PDF opened Transcription below
     the OCR models and their pages, off screen on a phone. */
  const tabs = document.getElementById("engine-tabs");
  function showOnly(names) {
    for (const [n, s] of Object.entries(sections)) s.el.hidden = !names.includes(n);
    showTabs();
  }
  function showTabs() {
    const names = Object.keys(sections).filter(n => !sections[n].el.hidden || sections[n].hasContent());
    tabs.hidden = !names.some(n => sections[n].el.hidden);
    tabs.replaceChildren(...names.map(n => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ghost"; b.textContent = MODE_NAMES[n];
      b.setAttribute("aria-pressed", String(!sections[n].el.hidden));
      b.addEventListener("click", () => { showOnly([n]); sync(); });
      return b;
    }));
  }
  document.getElementById("mode-exit").addEventListener("click", release);
  showPin();
  window.A2T = { qs: qs0, register, sync, diff, align, mode: () => pinned };

  async function route(fileList) {
    const files = await classify([...fileList]);
    if (!files.length) return;
    const ocr = files.filter(isOcr);
    const av  = files.filter(isAv);
    const doc = files.filter(isDoc);
    doc.forEach(f => { f.a2tFrom = docFrom(f); });
    const legacy = files.filter(f => f.a2tLegacy).length;
    /* a file of another kind takes the page out of a one-engine link */
    const kinds = { ocr: ocr.length, transcribe: av.length, doc: doc.length };
    if (pinned && Object.keys(kinds).some(k => k !== pinned && kinds[k])) release();
    const targets = Object.keys(kinds).filter(k => kinds[k]);
    if (targets.length) showOnly(targets);
    if (ocr.length) window.dispatchEvent(new CustomEvent("intake:ocr", { detail: ocr }));
    if (av.length)  window.dispatchEvent(new CustomEvent("intake:transcribe", { detail: av }));
    if (doc.length) window.dispatchEvent(new CustomEvent("intake:doc", { detail: doc }));
    sync();
    const parts = [];
    if (ocr.length) parts.push(ocr.length + " image/PDF \u2192 OCR");
    if (av.length)  parts.push((av.length > 1 ? "1 of " + av.length + " " : "") + "audio/video \u2192 transcript");
    if (doc.length) parts.push(doc.length + " document" + (doc.length > 1 ? "s" : "") + " \u2192 pandoc");
    if (legacy) parts.push(legacy + " older Office or OpenDocument slides/sheets file" + (legacy > 1 ? "s" : "") + " skipped: pandoc reads .docx, .pptx, .xlsx and .odt, so save it in one of those first");
    const skipped = files.length - ocr.length - av.length - doc.length - legacy;
    if (skipped > 0) parts.push(skipped + " unsupported skipped");
    note.textContent = parts.join("  \u00b7  ");
  }
  drop.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => { if (fileInput.files.length) route(fileInput.files); fileInput.value = ""; });
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  drop.addEventListener("dragleave", e => { e.preventDefault(); drop.classList.remove("over"); });
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files.length) route(e.dataTransfer.files); });
  window.addEventListener("paste", e => {
    const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.type.startsWith("image/"));
    if (it) { const f = it.getAsFile(); if (f) route([f]); }
  });

  /* ---------- Scan and Record ----------
     Scan takes a picture and Record a sound recording, and each goes through route() like a dropped
     file. The OCR engine reads what it is given at once; a recording is marked a2tRun, so that the
     transcriber starts on it without a press of Transcribe. */
  const relayed = (...a) => { if (window.a2tRelay) window.a2tRelay.log(...a); };
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  function captureFailed(what, err) {
    console.warn("[capture]", what, err);
    relayed("capture failed", { what, name: err && err.name, message: String(err && err.message || err) });
    const why = err && err.name === "NotAllowedError" ? "The browser was not allowed to use the " + what + ". Allow it in the browser's settings for this site and try again."
      : err && (err.name === "NotFoundError" || err.name === "OverconstrainedError") ? "No " + what + " was found on this device."
      : "The " + what + " did not start: " + (err && err.message || err);
    note.textContent = why;
  }

  /* A phone's own camera app takes better pictures of a page than a video frame does, so a
     touch device gets that. A computer ignores `capture`, so it gets a live view and a button. */
  const scanFile = document.getElementById("scan-file"), cam = document.getElementById("camera");
  const camView = document.getElementById("camera-view"), camTake = document.getElementById("camera-take");
  let camStream = null, camTurn = 0;   /* a new turn makes an older request for the camera stale */
  scanFile.addEventListener("change", () => {
    /* every picture an iPhone takes this way is called image.jpg */
    const shots = [...scanFile.files].map(f => new File([f], "scan-" + stamp() + "." + (extOf(f) || "jpg"), { type: f.type || "image/jpeg" }));
    scanFile.value = "";
    if (shots.length) { relayed("scan", { from: "camera app", bytes: shots[0].size, type: shots[0].type }); route(shots); }
  });
  scanBtn.addEventListener("click", async () => {
    if (!canCapture || matchMedia("(pointer: coarse)").matches) { scanFile.click(); return; }
    const turn = ++camTurn;
    camTake.disabled = true;
    cam.showModal();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (!cam.open || turn !== camTurn) { s.getTracks().forEach(t => t.stop()); return; }   /* cancelled while the browser asked */
      camStream = s;
      camView.srcObject = s;
      await camView.play();
      camTake.disabled = false;
      camTake.focus();
    } catch (err) {
      if (!cam.open || turn !== camTurn) return;
      cam.close();
      captureFailed("camera", err);
    }
  });
  cam.addEventListener("close", () => {
    if (camStream) camStream.getTracks().forEach(t => t.stop());
    camStream = null;
    camView.srcObject = null;
  });
  camTake.addEventListener("click", async () => {
    camTake.disabled = true;
    const c = document.createElement("canvas");
    c.width = camView.videoWidth; c.height = camView.videoHeight;
    c.getContext("2d").drawImage(camView, 0, 0);
    cam.close();
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.95));
    if (!blob) { captureFailed("camera", new Error("no picture came out")); return; }
    relayed("scan", { from: "live view", width: c.width, height: c.height, bytes: blob.size });
    route([new File([blob], "scan-" + stamp() + ".jpg", { type: "image/jpeg" })]);
  });

  const recLabel = document.getElementById("record-label");
  const clock = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const recList = document.getElementById("recordings");   /* a save link for each recording, kept until the page closes */
  let recorder = null, recLock = null;
  const lockScreen = async () => {   /* a phone that locks its screen stops the microphone */
    try { if (recorder && navigator.wakeLock && !document.hidden) { const l = await navigator.wakeLock.request("screen"); if (recorder) recLock = l; else l.release(); } } catch (e) {}
  };
  const holdPage = e => e.preventDefault();   /* the recording lives in this page only: ask before leaving */
  document.addEventListener("visibilitychange", lockScreen);
  recBtn.addEventListener("click", async () => {
    if (recorder) { if (recorder.state !== "inactive") recorder.stop(); return; }
    if (!canCapture || typeof MediaRecorder === "undefined") { captureFailed("microphone", new Error("this browser cannot record")); return; }
    recBtn.disabled = true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 64000 }), parts = [], began = performance.now();
      const tick = () => { recLabel.textContent = "Stop \u00b7 " + clock((performance.now() - began) / 1000); };
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      /* also fires when the microphone goes away (unplugged, a phone call): what was recorded is kept */
      r.onstop = async () => {
        const seconds = (performance.now() - began) / 1000;
        clearInterval(timer);
        stream.getTracks().forEach(t => t.stop());
        recorder = null;
        if (recLock) recLock.release().catch(() => {});
        recLock = null;
        window.removeEventListener("beforeunload", holdPage);
        recBtn.classList.remove("live");
        scanBtn.disabled = false;
        recLabel.textContent = "Record";
        const type = (r.mimeType || (parts[0] && parts[0].type) || "audio/webm").split(";")[0];
        const file = new File(parts, "recording-" + stamp() + (/mp4|aac/.test(type) ? ".m4a" : /ogg/.test(type) ? ".ogg" : ".webm"), { type });
        relayed("recording", { seconds: Math.round(seconds), bytes: file.size, type });
        if (!file.size) { captureFailed("microphone", new Error("nothing was recorded")); return; }
        const row = document.createElement("li");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file); a.download = file.name; a.textContent = "Save the recording";
        row.append(clock(seconds) + " at " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "  \u00b7  ", a);
        recList.append(row);
        file.a2tRun = true;
        await route([file]);
        if (file.a2tHeld) note.textContent = file.a2tHeld;
      };
      r.start();
      const timer = setInterval(tick, 250);
      recorder = r;
      lockScreen();
      window.addEventListener("beforeunload", holdPage);
      recBtn.classList.add("live");
      scanBtn.disabled = true;   /* a phone's camera app takes the microphone away */
      tick();
      /* shows the model, its download size and the language while there is time to change them */
      window.dispatchEvent(new Event("recording:start"));
      showOnly(["transcribe"]); sync();
      note.textContent = "Recording. Press Stop to transcribe it.";
    } catch (err) {
      if (stream) stream.getTracks().forEach(t => t.stop());
      captureFailed("microphone", err);
    } finally { recBtn.disabled = false; }
  });

  const credits = document.getElementById("credits");
  document.getElementById("credits-open").addEventListener("click", () => credits.showModal());
  if (!("closedBy" in HTMLDialogElement.prototype)) {   /* Safari: a tap outside closes it there too */
    const outside = e => { const r = credits.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    let pressed = false;
    credits.addEventListener("pointerdown", e => { pressed = outside(e); });
    credits.addEventListener("click", e => { if (pressed && outside(e)) credits.close(); });
  }
  console.log("[router] ready");