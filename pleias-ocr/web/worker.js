// The pipeline off the page: engine.js behind postMessage. app.js starts this file as a module worker; where a worker
// has no WebGPU, app.js imports it and calls createRuntime() on the main thread instead.
//   in:  {id, op: "probe"} | {id, op: "load", base} | {id, op: "read", gray, options} | {id, op: "markdown", doc, furniture}
//   out: {id, result} | {id, error} | {type: "log", level, message, attrs} | {type: "fetch", file, loaded, total, done}

import { joinMarkdown, readSliced } from "../../page-slices/web/slices.js";

// phones and iPads (iPadOS says Macintosh) close a tab that takes too much memory; see budgetMB in nets-gpu.js
const PHONE = /iPhone|iPad|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export async function hasWebGPU() {
  try { return !!(await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" })); } catch { return false; }
}

export function createRuntime(post) {
  let ocr = null;
  const log = (message, attrs) => post({ type: "log", level: "info", message: String(message), attrs });

  async function fetchBytes(url) {
    const file = String(url).split(/[?#]/)[0].split("/").pop(), t0 = performance.now();
    let r;
    try { r = await fetch(url); } catch (e) { throw new Error(`${file} did not download (${e.message})`); }
    if (!r.ok) throw new Error(`${file} did not download (HTTP ${r.status})`);
    const total = +r.headers.get("content-length") || 0, parts = [];
    let loaded = 0;
    post({ type: "fetch", file, loaded, total, done: false });
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      post({ type: "fetch", file, loaded, total, done: false });
    }
    const out = new Uint8Array(loaded);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    post({ type: "fetch", file, loaded, total, done: true });
    log("downloaded", { file, bytes: loaded, ms: Math.round(performance.now() - t0) });
    return out;
  }

  const ops = {
    probe: () => hasWebGPU(),
    async load({ base }) {
      const { PleiasOCR } = await import("./engine.js");
      ocr = await PleiasOCR.load(base, { log, fetchBytes, budgetMB: PHONE ? 96 : 256 });
      return true;
    },
    async read({ gray, options }) {
      const docs = [];
      const { markdown, doc, lines, blocks, size, rotation, skew, timings, slices, order, across } = await readSliced(gray, async (g) => { const p = await ocr.read(g, options); docs.push(p.doc); return p; },
        { onSlice: (i, n) => log("slice", { slice: i + 1, of: n }) });
      return { markdown, doc: slices ? { parts: order.map((i) => docs[i]), across } : doc, slices, lines, blocks, size, rotation, skew, timings };
    },
    // the headers and footers are in doc either way, so this needs no second reading
    async markdown({ doc, furniture }) {
      const { toMarkdown } = await import("./markdown.js");
      return doc.parts ? joinMarkdown(doc.parts.map((d) => toMarkdown(d, furniture)), [{ vertical: !doc.across }]) : toMarkdown(doc, furniture);
    },
  };

  return async ({ id, op, ...args }) => {
    try { post({ id, result: await ops[op](args) }); } catch (e) {
      post({ id, error: { message: e?.message ?? String(e), stack: e?.stack ?? "" } });
    }
  };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  const handle = createRuntime((m) => self.postMessage(m));
  self.addEventListener("message", (e) => handle(e.data));
  self.addEventListener("unhandledrejection", (e) =>
    self.postMessage({ type: "log", level: "error", message: `worker: unhandled rejection: ${e.reason?.stack ?? e.reason}` }));
}
