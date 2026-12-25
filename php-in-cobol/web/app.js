// The page: an editor and a small web browser. The script is served like a web page:
// links and forms in its output send requests back to it, and cookies, sessions and
// files persist until Reset. PHP runs in a worker, so a runaway script can be stopped;
// each request gets a fresh worker, so memory is returned.
import { h, render } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { signal } from "@preact/signals";
import htm from "htm";
import { EXAMPLES } from "./examples.js";

const html = htm.bind(h);
const BUILD = "2026-12-25-s3";
const TIMEOUT_MS = 20000;
const MAX_REDIRECTS = 10;
const REASONS = {
  200: "OK", 201: "Created", 204: "No Content", 301: "Moved Permanently", 302: "Found", 303: "See Other",
  307: "Temporary Redirect", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found",
  405: "Method Not Allowed", 422: "Unprocessable Content", 500: "Internal Server Error",
};
const { newSite, cgiRequest, parseResponse, headerValue, receive, ORIGIN } = window;
const Relay = window.Relay;
const log = (msg, attrs) => { console.log(msg, attrs ? JSON.stringify(attrs) : ""); Relay?.log(msg, attrs); };
try { Relay?.start({ page: "php-in-cobol", build: BUILD }); } catch (e) { console.warn(e); }

const code = signal("");
const example = signal(EXAMPLES[0].id);
const engine = signal({ state: "loading", note: "Loading the interpreter…" });
const page = signal(null); // the last response shown
const address = signal("/");
const visited = signal([]); // GET addresses, for Back
const view = signal("page");
const notice = signal("");
const copied = signal(false);
let site = newSite();
let shown = 0;

// ---- the engine --------------------------------------------------------------
const t0 = performance.now();
const compiled = (async () => {
  const url = `phpcob.wasm?v=${BUILD}`;
  try {
    return await WebAssembly.compileStreaming(fetch(url));
  } catch (e) {
    log("streaming compile failed, retrying", { error: String(e) });
    return WebAssembly.compile(await (await fetch(url)).arrayBuffer());
  }
})();

let worker = null;
let job = null;

function spawn() {
  const w = new Worker(`worker.js?v=${BUILD}`);
  compiled.then((module) => w.postMessage({ type: "module", module }));
  w.onmessage = (e) => finish(e.data);
  w.onerror = (e) => finish({ type: "fail", message: e.message || "the worker could not start" });
  return w;
}

// ---- requests -----------------------------------------------------------------
function visit(req, hops = []) {
  if (engine.value.state !== "ready") return;
  engine.value = { state: "running", note: "Running…" };
  notice.value = "";
  const cgi = cgiRequest(site, req, navigator.userAgent);
  log("request", { example: example.value, method: req.method, url: req.url });
  job = {
    req, cgi, hops,
    timer: setTimeout(() => finish({ type: "stop", message: `Stopped after ${TIMEOUT_MS / 1000} seconds.` }), TIMEOUT_MS),
  };
  worker.postMessage({
    type: "run",
    source: new TextEncoder().encode(code.value),
    web: { request: cgi, session: site.session, files: site.files },
  });
}

function finish(message) {
  if (!job) return;
  const { req, cgi, hops, timer } = job;
  clearTimeout(timer);
  job = null;
  worker.terminate();
  worker = spawn();
  engine.value = { state: "ready", note: "" };
  if (message.type !== "done") {
    page.value = { id: ++shown, req, cgi, hops, status: null, headers: [], body: "", err: message.message };
    // "stop" is the user or the time limit; anything else is the interpreter failing
    if (message.type === "stop") log("run stopped", { why: message.message });
    else {
      Relay?.error?.("run failed", { message: message.message });
      console.error(message.message);
    }
    return;
  }
  const decode = (b) => new TextDecoder().decode(b);
  site.session = message.web.session;
  site.files = message.web.files;
  const res = parseResponse(message.web.response);
  const next = receive(site, req, res);
  log("response", { status: res.status, exit: message.exitCode, ms: message.ms, bytes: message.stdout.length });
  if (next && hops.length < MAX_REDIRECTS) {
    visit(next, [...hops, { method: req.method, url: req.url, status: res.status }]);
    return;
  }
  page.value = {
    id: ++shown, req, cgi, hops, status: res.status, headers: res.headers, body: decode(message.stdout),
    // The interpreter's test runner reads this stderr marker; the body already has PHP's own "Parse error".
    err: decode(message.stderr).replace(/^UNSUPPORTED: parse error at line \+?\d+\n/gm, ""), ms: message.ms, truncated: message.truncated,
  };
  address.value = req.url;
  if (req.method === "GET" && visited.value.at(-1) !== req.url) visited.value = [...visited.value, req.url];
}

const get = (url) => visit({ method: "GET", url, body: "" });
const run = () => get(address.value);
// on a narrow screen the page is below the editor: bring it into view
function runAndShow() {
  run();
  document.querySelector(".browser").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function back() {
  const stack = visited.value.slice(0, -1);
  if (!stack.length) return;
  visited.value = stack;
  get(stack.at(-1));
}

function reset() {
  if (engine.value.state !== "ready") return;
  site = newSite();
  visited.value = [];
  address.value = "/";
  get("/");
}

function stop() {
  if (job) finish({ type: "stop", message: "Stopped." });
}

// an address from a link, a form or the address bar, against the current one
function resolve(url) {
  try {
    return new URL(url, ORIGIN + address.value);
  } catch {
    notice.value = `Not a valid address: ${url}`;
    return null;
  }
}

// Links and forms inside the page frame ask for the next request.
addEventListener("message", (e) => {
  const frame = document.getElementById("frame");
  const nav = e.data?.phpcob;
  if (!frame || e.source !== frame.contentWindow || !nav) return;
  const target = resolve(nav.url || address.value);
  if (!target) return;
  if (target.origin !== ORIGIN) {
    notice.value = `Links to other sites are not followed here: ${target.href}`;
    return;
  }
  visit({ method: nav.method === "POST" ? "POST" : "GET", url: target.pathname + target.search, body: nav.body || "" });
});

// Added to each page so that its links and forms go back to the script.
const HOOK = `<script>
(() => {
  const send = (nav) => parent.postMessage({ phpcob: nav }, "*");
  addEventListener("click", (e) => {
    const a = e.composedPath().find((n) => n.nodeName === "A" && n.hasAttribute("href"));
    if (!a || e.defaultPrevented) return;
    const href = a.getAttribute("href");
    if (/^(javascript|mailto|tel):/i.test(href)) return;
    e.preventDefault();
    if (href.startsWith("#")) document.getElementById(href.slice(1))?.scrollIntoView();
    else send({ method: "GET", url: href });
  });
  addEventListener("submit", (e) => {
    const form = e.target, by = e.submitter;
    const method = (by?.getAttribute("formmethod") || form.getAttribute("method") || "get").toUpperCase();
    if (e.defaultPrevented || method === "DIALOG") return;
    e.preventDefault();
    const url = by?.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
    const fields = [...new FormData(form, by)].map(([k, v]) => [k, typeof v === "string" ? v : v.name]);
    const data = new URLSearchParams(fields).toString();
    if (method === "POST") send({ method, url, body: data });
    else send({ method: "GET", url: url.split(/[?#]/)[0] + "?" + data });
  });
})();
</script>`;

function frameDocument(p) {
  let body = p.body;
  const type = headerValue(p, "content-type") || "text/html";
  if (!/html/i.test(type) || !/<[a-z!/]/i.test(body)) {
    // plain text: keep its line breaks
    const text = body.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    body = `<!doctype html><meta charset="utf-8"><pre style="white-space:pre-wrap;font:14px/1.45 ui-monospace,monospace">${text}</pre>`;
  }
  // after the doctype, so that the page stays in standards mode
  return /^\s*<!doctype[^>]*>/i.test(body) ? body.replace(/^\s*<!doctype[^>]*>/i, (d) => d + HOOK) : HOOK + body;
}

// ---- examples and shareable links: a shared script travels in the address after # ---
const sources = new Map();
async function loadExample(id) {
  if (!sources.has(id)) {
    const res = await fetch(`examples/${id}.php?v=${BUILD}`);
    if (!res.ok) throw new Error(`could not load the example (${res.status})`);
    sources.set(id, await res.text());
  }
  return sources.get(id);
}

const toBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(""))
  .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const fromBase64 = (b64) => new TextDecoder().decode(
  Uint8Array.from(atob(b64.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));

let shared = false;
if (location.hash.startsWith("#code=")) {
  try {
    code.value = fromBase64(location.hash.slice(6));
    example.value = "";
    shared = true;
  } catch (e) {
    console.warn("the link's script could not be read", e);
  }
}

async function copyLink() {
  history.replaceState(null, "", `#code=${toBase64(code.value)}`);
  try {
    await navigator.clipboard.writeText(location.href);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch (e) {
    console.warn("clipboard unavailable; the link is in the address bar", e);
  }
}

Promise.all([compiled, shared ? null : loadExample(EXAMPLES[0].id)]).then(
  ([, first]) => {
    worker = spawn();
    engine.value = { state: "ready", note: "" };
    log("engine ready", { ms: Math.round(performance.now() - t0) });
    // a shared script runs only when the reader presses Run
    if (!shared) {
      code.value = first;
      reset();
    }
  },
  (e) => {
    engine.value = { state: "failed", note: `The interpreter could not load: ${e.message || e}` };
    console.error(e);
    Relay?.error?.("engine failed", { message: String(e) });
  },
);

// ---- view ---------------------------------------------------------------------
function Editor() {
  const ref = useRef(null);
  // an example that has just loaded is shown from its first line and column
  useLayoutEffect(() => {
    if (example.value) ref.current.scrollTo(0, 0);
  }, [example.value, code.value]);
  const onKey = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault();
      run();
    }
  };
  const pick = async (e) => {
    const chosen = EXAMPLES.find((x) => x.id === e.target.value);
    if (!chosen) return;
    stop();
    example.value = chosen.id;
    history.replaceState(null, "", location.pathname + location.search);
    try {
      code.value = await loadExample(chosen.id);
    } catch (err) {
      notice.value = err.message;
      return;
    }
    reset();
  };
  return html`
    <div class="pane">
      <div class="bar">
        <label>Example
          <select value=${example.value} onChange=${pick}>
            ${example.value === "" && html`<option value="">your script</option>`}
            ${EXAMPLES.map((x) => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}
          </select>
        </label>
        <button class="primary" onClick=${runAndShow} disabled=${engine.value.state !== "ready"}>Run</button>
        ${engine.value.state === "running" && html`<button onClick=${stop}>Stop</button>`}
        <button onClick=${copyLink}>${copied.value ? "Copied" : "Copy link"}</button>
      </div>
      <textarea ref=${ref} aria-label="index.php" spellcheck="false" autocapitalize="off" autocomplete="off"
        autocorrect="off" wrap="off" value=${code.value}
        onInput=${(e) => { code.value = e.target.value; example.value = ""; }} onKeyDown=${onKey}></textarea>
      <p class="hint">This is index.php. Ctrl or ⌘ + Enter saves it and reloads the page.</p>
    </div>`;
}

function status() {
  const p = page.value;
  if (engine.value.state !== "ready") return engine.value.note;
  if (!p || p.status === null) return "";
  const after = p.hops.length ? ` after ${p.hops.map((x) => x.status).join(", ")}` : "";
  return `${p.status} ${REASONS[p.status] || ""}${after} · ${p.ms} ms${p.truncated ? " · cut at 2 MB" : ""}`;
}

// The request and response, as a browser's developer tools show them.
function exchange(p) {
  const lines = [];
  for (const hop of p.hops) lines.push(`${hop.method} ${hop.url}  →  ${hop.status} ${REASONS[hop.status] || ""}`);
  if (lines.length) lines.push("");
  const env = Object.fromEntries(p.cgi.split("\n\n")[0].split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  lines.push(`> ${p.req.method} ${p.req.url} HTTP/1.1`, `> Host: ${env.HTTP_HOST}`);
  if (env.HTTP_COOKIE) lines.push(`> Cookie: ${env.HTTP_COOKIE}`);
  if (env.CONTENT_TYPE) lines.push(`> Content-Type: ${env.CONTENT_TYPE}`);
  if (p.req.body) lines.push(">", p.req.body);
  if (p.status !== null) {
    lines.push("", `< HTTP/1.1 ${p.status} ${REASONS[p.status] || ""}`, ...p.headers.map(([k, v]) => `< ${k}: ${v}`));
  }
  return lines.join("\n");
}

function Browser() {
  const p = page.value;
  const busy = engine.value.state !== "ready";
  const go = (e) => {
    e.preventDefault();
    const typed = e.currentTarget.elements.address.value.trim().replace(/^localhost/, ORIGIN);
    const target = resolve(typed || "/");
    if (!target) return;
    if (target.origin !== ORIGIN) notice.value = "Only your script, at http://localhost/, is served here.";
    else get(target.pathname + target.search);
  };
  return html`
    <div class="pane browser">
      <form class="bar" onSubmit=${go}>
        <button type="button" onClick=${back} disabled=${busy || visited.value.length < 2} aria-label="Back">←</button>
        <button type="button" onClick=${run} disabled=${busy} aria-label="Reload">⟳</button>
        <input class="address" name="address" aria-label="Address" spellcheck="false" autocapitalize="off"
          autocomplete="off" value=${ORIGIN + address.value} />
        <button type="button" onClick=${reset} disabled=${busy} title="Forget cookies, session and files">Reset</button>
      </form>
      <div class="bar">
        <fieldset class="segments">
          <legend>View</legend>
          ${[["page", "Page"], ["source", "Source"], ["headers", "Headers"]].map(([id, label]) => html`
            <label key=${id}><input type="radio" name="view" checked=${view.value === id}
              onChange=${() => (view.value = id)} />${label}</label>`)}
        </fieldset>
        <span class="status" role="status">${status()}</span>
      </div>
      ${view.value === "page" && html`<iframe key=${p ? p.id : 0} id="frame" title="The page your script sends"
        sandbox="allow-scripts allow-forms" srcdoc=${p ? frameDocument(p) : shared ? "<p>Press Run to start this script.</p>" : ""}></iframe>`}
      ${view.value === "source" && html`<pre class="screen" tabindex="0" aria-label="Response body"><output>${p ? p.body : ""}</output></pre>`}
      ${view.value === "headers" && html`<pre class="screen" tabindex="0" aria-label="Request and response headers">${p ? exchange(p) : ""}</pre>`}
      ${notice.value && html`<p class="notice" role="status">${notice.value}</p>`}
      ${p && p.err && html`<p class="notice error">${p.err}</p>`}
    </div>`;
}

function App() {
  useEffect(() => {
    document.getElementById("cobol")?.addEventListener("toggle", async (e) => {
      if (!e.target.open) return;
      const target = document.getElementById("excerpt");
      try {
        target.textContent = await (await fetch(`excerpt.txt?v=${BUILD}`)).text();
      } catch (err) {
        target.textContent = `Could not load the excerpt: ${err.message}`;
      }
    }, { once: true });
  }, []);
  return html`<${Editor} /><${Browser} />`;
}

const root = document.getElementById("app");
root.textContent = "";
render(html`<${App} />`, root);

// A tab left open reloads itself once when a newer build is published.
fetch("build.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((j) => {
    if (j.build && j.build !== BUILD && !sessionStorage.getItem(`phpcob:reloaded-for-${j.build}`)) {
      sessionStorage.setItem(`phpcob:reloaded-for-${j.build}`, "1");
      log("stale build, reloading", { have: BUILD, want: j.build });
      location.reload();
    }
  })
  .catch((e) => console.warn("build.json check failed", e));
fetch("scores.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((s) => { document.getElementById("scores").textContent = s.text; })
  .catch((e) => console.warn("scores.json missing", e));
