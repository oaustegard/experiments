// Page controller: starts the GPU worker, shows progress, reports every step to the agent log (relay.js).
const BUILD = document.documentElement.dataset.build;
Relay.start({ page: "ilogs-web", build: BUILD });

// A cached copy of this page reloads itself once when build.json says a newer build is out.
try {
  const b = (await (await fetch(new URL("../build.json", import.meta.url), { cache: "no-store" })).json()).build;
  if (b !== BUILD && sessionStorage.getItem("ilogs-web:reload") !== b) {
    sessionStorage.setItem("ilogs-web:reload", b);
    const u = new URL(location.href); u.searchParams.set("b", b); location.replace(u);
  }
} catch { /* offline or no build.json: run what we have */ }

const $ = (id) => document.getElementById(id);
const out = $("out"), bar = $("bar"), stage = $("stage");
const say = (msg, cls) => {
  const line = document.createElement("div");
  line.textContent = msg;
  if (cls) line.className = cls;
  out.append(line);
  out.scrollTop = out.scrollHeight;
};
const MB = (n) => (n / 1e6).toFixed(0);
const ZSTAGE = { prep: "preparing the text (fields, tokens, copies)", code: "range coding", write: "writing the archive", verify: "checking the archive (self-decode)" };
let zipping = false, lastStage = null, zipT0 = 0;
let modelReady = false, busy = false;   // busy: a self-test or a decompression is running

if (!("gpu" in navigator)) {
  say("This browser has no WebGPU, which the page needs.", "bad");
  Relay.log("no WebGPU");
}

const worker = new Worker(new URL(`worker.js?b=${BUILD}`, import.meta.url), { type: "module" });
const t0 = performance.now();
const pending = new Map();
let up, down;
const workerUp = new Promise((r, j) => { up = r; down = j; });   // the worker's { ev: "up" }: see worker.js
const call = async (op, args = {}, transfer = []) => {
  await workerUp;
  return new Promise((resolve, reject) => {
    pending.set(op, { resolve, reject });
    worker.postMessage({ op, ...args }, transfer);
  });
};

worker.onmessage = ({ data: m }) => {
  if (m.ev === "up") { up(); return; }
  if (m.ev === "log") { if (!m.quiet) say(m.msg); Relay.log("worker: " + m.msg); return; }
  if (m.ev === "progress") {
    bar.max = m.total; bar.value = m.got;
    stage.textContent = m.stage === "download" ? `downloading ${MB(m.got)} / ${MB(m.total)} MB`
      : m.stage === "cache" ? `reading from cache ${MB(m.got)} / ${MB(m.total)} MB`
      : m.stage === "upload" ? "uploading weights to the GPU"
      : m.stage === "decode" && zipping ? `verifying by full decode: ${m.got} / ${m.total} tokens`
      : m.stage === "decode" ? `decoding: ${m.got} / ${m.total} tokens`
      : m.stage === "model" ? `compressing: ${m.got} / ${m.total} rows through the model`
      : ZSTAGE[m.stage] ? ZSTAGE[m.stage] : `${m.stage} ${m.got} / ${m.total}`;
    if (zipping && m.stage !== lastStage) { lastStage = m.stage; Relay.log("zip stage", { stage: m.stage, at_ms: Math.round(performance.now() - zipT0) }); }
    return;
  }
  const op = m.ev === "ready" ? "load" : m.ev === "error" ? m.op : m.ev;
  const p = pending.get(op);
  pending.delete(op);
  if (m.ev === "error") {
    Relay.error(`${op} failed: ${m.name ?? "Error"}: ${m.msg}`, { stack: m.stack });
    p?.reject(Object.assign(new Error(m.msg), { kind: m.name }));
  }
  else p?.resolve(m);
};
worker.onerror = (e) => {
  say(`worker error: ${e.message}`, "bad");
  Relay.error(`worker error: ${e.message}`);
  down(new Error(`the worker did not start: ${e.message ?? "load error"}`));
};

$("load").onclick = async () => {
  $("load").disabled = true;
  try {
    const r = await call("load");
    stage.textContent = "ready";
    const a = r.adapter ? [r.adapter.vendor, r.adapter.arch, r.adapter.desc].filter(Boolean).join(" ") : "unknown GPU";
    say(`Model ready in ${(r.ms_total / 1000).toFixed(1)} s (${r.fromCache ? "from cache" : "downloaded"}) on ${a}.`, "ok");
    Relay.log("model ready", r);
    $("test").disabled = false;
    $("file").disabled = false;
    $("zfile").disabled = false;
    modelReady = true;
  } catch (e) {
    say(`Loading failed: ${e.message}`, "bad");
    stage.textContent = `loading failed: ${e.message} (press Load again to retry)`;
    Relay.error(`load failed: ${e.message}`);
    $("load").disabled = false;
  }
};

$("test").onclick = async () => {
  if (busy) return;
  busy = true;
  $("test").disabled = true;
  $("file").disabled = true;
  $("zfile").disabled = true;
  try {
    const r = await call("selftest");
    stage.textContent = "self-test done";
    say(r.pass ? `Self-test passed: ${r.steps} tokens, every coding bound equal to the reference (${r.ms_per_step} ms per token).`
      : `Self-test FAILED: ${r.mismatches} of ${2 * r.steps} bounds differ; first ${JSON.stringify(r.first)}; GPU errors ${r.gpuErrors.length}`,
    r.pass ? "ok" : "bad");
    Relay.log("selftest", r);
  } catch (e) {
    say(`Self-test failed: ${e.message}`, "bad");
  }
  $("test").disabled = false;
  $("file").disabled = false;
  $("zfile").disabled = false;
  busy = false;
};

// Decompress: the file goes to the worker (transferred, not copied), the bytes come back the same way.
const result = $("result"), preview = $("preview");
const KB = (n) => (n < 1e4 ? `${n} B` : n < 1e7 ? `${(n / 1e3).toFixed(1)} kB` : `${(n / 1e6).toFixed(1)} MB`);
const WHY = {
  CoderMismatch: "It was written by a different ilogs model or coder version than this page's.",
  Unsupported: "It uses an ilogs option this page does not support yet.",
  FormatError: "It is not an ilogs file, or it is damaged.",
  DecodeError: "Decoding went wrong: the file is damaged, or this GPU computed differently from the reference (run the self-test).",
};
let url = null;

async function decompress(file) {
  if (!modelReady) { say("Load the model first.", "bad"); return; }
  if (busy) { say("Wait for the current job to finish.", "bad"); return; }
  busy = true;
  $("file").disabled = true;
  $("zfile").disabled = true;
  $("test").disabled = true;
  if (url) URL.revokeObjectURL(url);
  result.replaceChildren(); preview.textContent = "";
  const name = file.name.replace(/\.ilogs?$/i, "") || "decompressed";
  const out_name = name === file.name ? `${name}.out` : name;
  Relay.log("unzip start", { name: file.name, size: file.size });
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const q = new URLSearchParams(location.search), decode = {};
    for (const k of ["D", "G", "slots"]) if (q.has(k)) decode[k] = Number(q.get(k));
    const r = await call("unzip", { bytes, decode }, [bytes.buffer]);
    const s = r.stats, sec = (r.ms / 1000).toFixed(1);
    const msg = `Decompressed ${file.name}: ${KB(r.bytesIn)} to ${KB(r.out.length)} in ${sec} s ` +
      `(${s.events} tokens in ${s.steps} steps, ${s.accepted} guessed ahead; ${(s.events / (r.ms / 1000)).toFixed(0)} tokens/s).`;
    say(msg, "ok");
    stage.textContent = "decompressed";
    url = URL.createObjectURL(new Blob([r.out], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url; a.download = out_name; a.textContent = `Save ${out_name} (${KB(r.out.length)})`;
    result.append(a);
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(r.out.subarray(0, 4096));
      preview.textContent = r.out.length > 4096 ? `${text}\n…` : text;
    } catch { preview.textContent = ""; }   // binary, or a cut inside a multibyte character: no preview
    Relay.log("unzip done", { name: file.name, bytesIn: r.bytesIn, bytesOut: r.out.length, ms: r.ms, plan: r.plan, stats: s });
  } catch (e) {
    const why = WHY[e.kind] ? ` ${WHY[e.kind]}` : "";
    say(`Decompressing ${file.name} failed: ${e.message}.${why}`, "bad");
    stage.textContent = `decompressing failed: ${e.message}`;
  }
  $("file").disabled = false;
  $("zfile").disabled = false;
  $("test").disabled = false;
  $("file").value = "";
  busy = false;
}

// Compress: a file (up to 4 MiB) to an ilogs archive. The bytes go to the worker (transferred) and the archive comes back.
const ZMAX = 4 * 1024 * 1024;
const zresult = $("zresult"), zstats = $("zstats");
let zurl = null;
const browserName = () => (/(Edg|Chrome|Firefox|Safari)\/(\d+)/.exec(navigator.userAgent) ?? [])[0]?.replace("/", "-") ?? "browser";

async function compress(file) {
  if (!modelReady) { say("Load the model first.", "bad"); return; }
  if (busy) { say("Wait for the current job to finish.", "bad"); return; }
  if (file.size > ZMAX) {
    const size = (n) => KB(file.size) === KB(ZMAX) ? `${n} bytes` : KB(n);
    say(`${file.name} is ${size(file.size)}: this page compresses inputs up to 4 MiB (${size(ZMAX)}); larger inputs are not supported yet.`, "bad");
    Relay.log("zip refused: too large", { name: file.name, size: file.size });
    return;
  }
  busy = true; zipping = true; lastStage = null; zipT0 = performance.now();
  for (const id of ["file", "test", "zfile"]) $(id).disabled = true;
  if (zurl) URL.revokeObjectURL(zurl);
  zresult.replaceChildren(); zstats.textContent = "";
  const verify = $("zverify").checked;
  Relay.log("zip start", { name: file.name, size: file.size, verify });
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const q = new URLSearchParams(location.search);
    const args = { bytes, verify, env: `ilogs-web ${BUILD} ${browserName()}` };
    if (q.get("lzma") === "stored") args.lzma = "stored";
    const r = await call("zip", args, [bytes.buffer]);
    const st = r.stats, n = r.out.length;
    const ms = Object.entries(st.stages).map(([k, v]) => `${k} ${v} ms`).join(", ");
    const lines = [`input ${r.bytesIn} B, output ${n} B, ratio ${(r.bytesIn / n).toFixed(2)}:1 (${(100 * n / r.bytesIn).toFixed(1)}% of the input)`,
      `${(r.ms / 1000).toFixed(1)} s in all: ${ms}`, `${st.rows} rows through the model${st.rows_per_s ? `, ${st.rows_per_s} rows/s` : ""}`,
      `${r.verified ? "verified by a full decode on this GPU" : "full decode skipped (self-decode only)"}; LZMA: ${st.lzma}; writer: ${r.env}`];
    zstats.textContent = lines.join("\n");
    say(`Compressed ${file.name}: ${KB(r.bytesIn)} to ${KB(n)} in ${(r.ms / 1000).toFixed(1)} s.`, "ok");
    stage.textContent = "compressed";
    zurl = URL.createObjectURL(new Blob([r.out], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = zurl; a.download = `${file.name}.ilog`; a.textContent = `Save ${file.name}.ilog (${KB(n)})`;
    zresult.append(a);
    Relay.log("zip done", { name: file.name, bytesIn: r.bytesIn, bytesOut: n, ms: r.ms, stages: st.stages, rows: st.rows, rows_per_s: st.rows_per_s,
      verified: r.verified, env: r.env, lzma: st.lzma });
  } catch (e) {
    say(`Compressing ${file.name} failed: ${e.message}`, "bad");
    stage.textContent = `compressing failed: ${e.message}`;
    Relay.error(`zip failed: ${e.message}`);
  }
  zipping = false;
  for (const id of ["file", "test", "zfile"]) $(id).disabled = false;
  $("zfile").value = "";
  busy = false;
}

$("zfile").onchange = () => { const f = $("zfile").files[0]; $("zfile").value = ""; if (f) compress(f); };
const zdrop = $("zdrop");
zdrop.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); zdrop.classList.add("over"); });
zdrop.addEventListener("dragleave", () => zdrop.classList.remove("over"));
zdrop.addEventListener("drop", (e) => {
  e.preventDefault(); e.stopPropagation();
  zdrop.classList.remove("over"); document.body.classList.remove("drag");
  const f = e.dataTransfer?.files?.[0];
  if (f) compress(f);
});

$("file").onchange = () => { const f = $("file").files[0]; $("file").value = ""; if (f) decompress(f); };
document.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drag"); });
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("drag"); });
document.addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  const f = e.dataTransfer?.files?.[0];
  if (f) decompress(f);
});

// The buttons start disabled in the HTML: a click that came before the handlers existed would be lost.
if ("gpu" in navigator) $("load").disabled = false;
Relay.log("page ready", { ms: Math.round(performance.now() - t0), coi: self.crossOriginIsolated });
