// The page: an editor, a Run button and the output. PHP runs in a worker so that a
// runaway script can be stopped; each run gets a fresh worker, so memory is returned.
import { h, render } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { signal } from "@preact/signals";
import htm from "htm";
import { EXAMPLES } from "./examples.js";

const html = htm.bind(h);
const BUILD = "2026-12-21-9c55b3b";
const TIMEOUT_MS = 20000;
const Relay = window.Relay;
const log = (msg, attrs) => { console.log(msg, attrs ? JSON.stringify(attrs) : ""); Relay?.log(msg, attrs); };
try { Relay?.start({ page: "php-in-cobol", build: BUILD }); } catch (e) { console.warn(e); }

const code = signal(EXAMPLES[0].code);
const example = signal(EXAMPLES[0].id);
const engine = signal({ state: "loading", note: "Loading the interpreter…" });
const result = signal(null);
const asHtml = signal(false);
const copied = signal(false);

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

function finish(message) {
  if (!job) return;
  clearTimeout(job.timer);
  job = null;
  worker.terminate();
  worker = spawn();
  if (message.type === "done") {
    const decode = (b) => new TextDecoder().decode(b);
    result.value = {
      out: decode(message.stdout),
      err: decode(message.stderr),
      exit: message.exitCode,
      ms: message.ms,
      truncated: message.truncated,
    };
    log("result", { exit: message.exitCode, ms: message.ms, bytes: message.stdout.length });
  } else {
    result.value = { out: "", err: message.message, exit: null, ms: null, truncated: false };
    // "stop" is the user or the time limit; anything else is the interpreter failing
    if (message.type === "stop") log("run stopped", { why: message.message });
    else {
      Relay?.error?.("run failed", { message: message.message });
      console.error(message.message);
    }
  }
  engine.value = { state: "ready", note: "" };
}

function run() {
  if (engine.value.state !== "ready") return;
  engine.value = { state: "running", note: "Running…" };
  const source = new TextEncoder().encode(code.value);
  log("run", { example: example.value, bytes: source.length });
  job = { timer: setTimeout(() => finish({ type: "stop", message: `Stopped after ${TIMEOUT_MS / 1000} seconds.` }), TIMEOUT_MS) };
  worker.postMessage({ type: "run", source });
}

function stop() {
  if (job) finish({ type: "stop", message: "Stopped." });
}

compiled.then(
  () => {
    worker = spawn();
    engine.value = { state: "ready", note: "" };
    log("engine ready", { ms: Math.round(performance.now() - t0) });
    if (!shared) run();
  },
  (e) => {
    engine.value = { state: "failed", note: `The interpreter could not load: ${e.message || e}` };
    console.error(e);
    Relay?.error?.("engine failed", { message: String(e) });
  },
);

// ---- shareable links: the script travels in the address after # -----------------
const toBase64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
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

// ---- view ---------------------------------------------------------------------
function Editor() {
  const ref = useRef(null);
  const onKey = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault();
      run();
    }
  };
  const pick = (e) => {
    const chosen = EXAMPLES.find((x) => x.id === e.target.value);
    if (!chosen) return;
    example.value = chosen.id;
    code.value = chosen.code;
    asHtml.value = chosen.id === "html";
    history.replaceState(null, "", location.pathname + location.search);
    ref.current.scrollTop = 0;
    run();
  };
  return html`
    <div class="pane">
      <div class="bar">
        <label>Example
          <select value=${example.value} onChange=${pick}>
            ${example.value === "" && html`<option value="">shared script</option>`}
            ${EXAMPLES.map((x) => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}
          </select>
        </label>
        <button class="primary" onClick=${run} disabled=${engine.value.state !== "ready"}>Run</button>
        ${engine.value.state === "running" && html`<button onClick=${stop}>Stop</button>`}
        <button onClick=${copyLink}>${copied.value ? "Copied" : "Copy link"}</button>
      </div>
      <textarea ref=${ref} aria-label="PHP script" spellcheck="false" autocapitalize="off" autocomplete="off"
        autocorrect="off" wrap="off" value=${code.value}
        onInput=${(e) => { code.value = e.target.value; example.value = ""; }} onKeyDown=${onKey}></textarea>
      <p class="hint">Ctrl or ⌘ + Enter runs the script.</p>
    </div>`;
}

function status() {
  const r = result.value;
  if (engine.value.state !== "ready") return engine.value.note;
  if (!r) return "";
  if (r.ms === null) return "";
  return `Exit ${r.exit} · ${r.ms} ms${r.truncated ? " · output cut at 2 MB" : ""}`;
}

function Output() {
  const r = result.value;
  return html`
    <div class="pane">
      <div class="bar">
        <label class="check"><input type="checkbox" checked=${asHtml.value}
          onChange=${(e) => (asHtml.value = e.target.checked)} /> Show as HTML</label>
        <span class="status" role="status">${status()}</span>
      </div>
      ${asHtml.value
        ? html`<iframe title="Output shown as HTML" sandbox="" srcdoc=${r ? r.out : ""}></iframe>`
        : html`<pre class="screen" tabindex="0" aria-label="Output"><output>${r ? r.out : ""}</output>${
            r && r.err && html`<span class="stderr">${r.err}</span>`}</pre>`}
      ${asHtml.value && r && r.err && html`<p class="stderr">${r.err}</p>`}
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
  return html`<${Editor} /><${Output} />`;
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
