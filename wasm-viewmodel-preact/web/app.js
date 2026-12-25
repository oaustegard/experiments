// The View. Preact renders whatever snapshot the Rust ViewModel last produced and sends user intent back to it;
// it holds no domain state and evaluates no rules. Every update is one call into WASM and one JSON snapshot out.
import { h, render, options } from "preact";
import { useRef, useEffect } from "preact/hooks";
import { signal } from "@preact/signals";
import htm from "htm";
import { loadModule, ViewModel, wasmName } from "./vm.js";

const html = htm.bind(h);
// Re-render synchronously, so one update's cost (query, snapshot, parse, render) can be timed end to end.
options.debounceRendering = (cb) => cb();

const relay = window.relay || { log() {} };
const ROW_H = 56;
const params = new URLSearchParams(location.search);
const N = Math.min(500000, Math.max(100, Number(params.get("n")) || 91054));
const SEED = Number(params.get("seed")) || 20261219;
const STAGE_NAMES = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("en-US");

const snap = signal(null);
const cost = signal(null);
const boot = signal({ phase: "Loading the ViewModel" });
const feed = signal([]);
const settings = signal({ latency: 150, others: false });

let vm = null;
let worker = null;
let listEl = null;
const sentAt = new Map();
const flashUntil = new Map();
window.__frames = [];
window.__roundtrips = [];

function update(change, why) {
  const t0 = performance.now();
  if (change) change();
  const f = vm.frame();
  const t1 = performance.now();
  snap.value = f.snap;
  const t2 = performance.now();
  const c = { ...f.cost, render: t2 - t1, total: t2 - t0, why, at: t0 };
  window.__frames.push(c);
  if (window.__frames.length > 2000) window.__frames.splice(0, 1000);
  cost.value = c;
  return c;
}
window.__update = (why) => update(null, why);

async function start() {
  const t0 = performance.now();
  const m = await loadModule();
  vm = new ViewModel(m);
  window.__vm = vm;
  const t1 = performance.now();
  boot.value = { phase: `Asking the server for ${num.format(N)} accounts` };
  relay.log("wasm ready", { ms: Math.round(t1 - t0) });
  worker = new Worker(new URL("./server-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => onServer(e.data, { t0, t1 });
  worker.onerror = (e) => { boot.value = { error: e.message || "worker failed" }; relay.log("worker error", { message: e.message }); };
  worker.postMessage({ type: "init", n: N, seed: SEED, wasm: wasmName() });
  worker.postMessage({ type: "latency", ms: settings.value.latency });
}

function onServer(msg, t) {
  if (msg.type === "book") {
    const t2 = performance.now();
    vm.load(msg.bytes);
    const t3 = performance.now();
    vm.setWindow(windowRows());
    update(null, "load");
    const stats = {
      ready: true,
      n: N,
      wasmMs: t.t1 - t.t0,
      serverMs: msg.generateMs + msg.serializeMs,
      bookBytes: msg.bytes.byteLength,
      bookGzip: msg.gz,
      loadMs: t3 - t2,
      firstPaintMs: performance.now() - t.t0,
      wasmMemory: vm.memoryBytes(),
      heap: vm.heapBytes(),
      wasm: wasmName(),
    };
    boot.value = stats;
    window.__ready = stats;
    relay.log("book loaded", stats);
  } else if (msg.type === "reply") {
    const r = JSON.parse(msg.json);
    const id = r.row && r.row.id;
    vm.apply(msg.json);
    if (r.intent && sentAt.has(r.intent)) {
      window.__roundtrips.push({ ms: performance.now() - sentAt.get(r.intent), kind: r.kind });
      sentAt.delete(r.intent);
      if (r.kind === "refused") relay.log("refused", { reason: r.reason });
    }
    if (id != null) flashUntil.set(id, performance.now() + 1200);
    if (r.by) feed.value = [{ by: r.by, id, name: r.row.name, at: Date.now() }, ...feed.value].slice(0, 5);
    update(null, r.intent ? "receipt" : "delta");
  } else if (msg.type === "error") {
    boot.value = { error: msg.message };
    relay.log("server error", { message: msg.message });
  }
}

function windowRows() {
  const h = listEl ? listEl.clientHeight : window.innerHeight;
  return Math.ceil(h / ROW_H) + 10;
}

function act(action) {
  const intent = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
  let cmd = null;
  update(() => { cmd = vm.dispatch(action, intent); }, "dispatch");
  if (!cmd) return;
  sentAt.set(intent, performance.now());
  worker.postMessage({ type: "command", json: cmd });
  relay.log("command", { action });
}

function setQuery(q) {
  if (listEl) listEl.scrollTop = 0;
  update(() => vm.setQuery(q), "query");
}

function setStage(i) {
  if (listEl) listEl.scrollTop = 0;
  update(() => vm.setStage(i), "stage");
}

function setSetting(k, v) {
  settings.value = { ...settings.value, [k]: v };
  if (k === "latency") worker.postMessage({ type: "latency", ms: v });
  if (k === "others") worker.postMessage({ type: "others", every: v ? 700 : 0 });
}

// ---------------------------------------------------------------- components

function Toolbar({ s }) {
  const st = settings.value;
  return html`
    <div class="toolbar">
      <label class="search">
        <span class="sr">Search accounts</span>
        <input type="search" placeholder="Search name, company, city" autofocus
          onInput=${(e) => setQuery(e.currentTarget.value)} />
      </label>
      <div class="chips" role="group" aria-label="Stage">
        <button class=${s.stage < 0 ? "chip on" : "chip"} onClick=${() => setStage(-1)}>
          All <b>${num.format(s.query_matched)}</b></button>
        ${STAGE_NAMES.map((name, i) => html`
          <button class=${"chip st" + i + (s.stage === i ? " on" : "")} onClick=${() => setStage(s.stage === i ? -1 : i)}>
            ${name} <b>${num.format(s.counts[i])}</b></button>`)}
      </div>
      <div class="controls">
        <label>Sort <select onChange=${(e) => { if (listEl) listEl.scrollTop = 0; update(() => vm.setSort(Number(e.currentTarget.value)), "sort"); }}>
          <option value="0">Value</option><option value="1">Name</option></select></label>
        <label>You are Ava, a <select onChange=${(e) => update(() => vm.setRole(e.currentTarget.value === "m"), "role")}>
          <option value="r">rep</option><option value="m">manager</option></select></label>
        <label>Latency <select onChange=${(e) => setSetting("latency", Number(e.currentTarget.value))}>
          ${[0, 150, 600, 2000].map((ms) => html`<option value=${ms} selected=${st.latency === ms}>${ms} ms</option>`)}
        </select></label>
        <label class="check"><input type="checkbox" checked=${st.others}
          onChange=${(e) => setSetting("others", e.currentTarget.checked)} /> Other users editing</label>
      </div>
    </div>`;
}

const ms = (x) => (x < 1 ? x.toFixed(2) : x.toFixed(1)) + " ms";

function Metrics() {
  const c = cost.value;
  const b = boot.value;
  if (!c || !b.ready) return null;
  return html`
    <div class="metrics" aria-live="off">
      <span>Last update (${c.why}):</span>
      <span title="vm_refresh: search, stage filter, counts">query <b>${c.ran ? ms(c.query) : "skipped"}</b></span>
      <span title="vm_snapshot: serde_json in Rust">snapshot <b>${ms(c.serialize)}</b> · ${(c.bytes / 1000).toFixed(1)} KB</span>
      <span title="TextDecoder + JSON.parse in JS">cross <b>${ms(c.decode + c.parse)}</b></span>
      <span title="Preact render, synchronous">render <b>${ms(c.render)}</b></span>
      <span>total <b>${ms(c.total)}</b></span>
      <span class="quiet">${num.format(b.n)} accounts, ${(b.heap.live / 1e6).toFixed(1)} MB of Rust heap · ${b.wasm} · 0 HTTP per update</span>
    </div>`;
}

function Row({ r, top, selected }) {
  const flash = (flashUntil.get(r.id) || 0) > performance.now();
  return html`
    <button class=${"row" + (selected ? " sel" : "") + (flash ? " flash" : "")} style=${`transform:translateY(${top}px)`}
      onClick=${() => update(() => vm.select(r.id), "select")} aria-pressed=${selected}>
      <span class="who"><b>${r.name}</b><small>${r.company} · ${r.city}</small></span>
      <span class="owner">${r.owner}</span>
      <span class=${"pill st" + r.stage_i}>${r.stage}${r.pending ? " …" : ""}</span>
      <span class="value">${money.format(r.value)}</span>
    </button>`;
}

function List({ s }) {
  const ref = useRef(null);
  useEffect(() => {
    listEl = ref.current;
    const onResize = () => update(() => vm.setWindow(windowRows()), "resize");
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const onScroll = (e) => {
    const o = Math.max(0, Math.floor(e.currentTarget.scrollTop / ROW_H) - 4);
    if (o !== snap.value.offset) update(() => vm.setOffset(o), "scroll");
  };
  const sel = s.selected && s.selected.row.id;
  return html`
    <div class="list" ref=${ref} onScroll=${onScroll} role="list">
      <div class="spacer" style=${`height:${s.matched * ROW_H}px`}></div>
      ${s.rows.map((r, i) => html`<${Row} key=${r.id} r=${r} top=${(s.offset + i) * ROW_H} selected=${r.id === sel} />`)}
      ${s.matched === 0 ? html`<p class="empty">No account matches.</p>` : null}
    </div>`;
}

function Detail({ s }) {
  const d = s.selected;
  if (!d) {
    return html`<aside class="detail empty-detail"><p>Select an account. Its buttons come from the same Rust
      <code>offer()</code> function the server runs before it commits.</p>${Feed()}</aside>`;
  }
  const r = d.row;
  const mine = s.intents.filter((t) => t.row === r.id);
  return html`
    <aside class="detail">
      <button class="close" onClick=${() => update(() => vm.select(-1), "select")} aria-label="Close">×</button>
      <h2>${r.name}</h2>
      <p class="sub">${r.company} · ${r.city}</p>
      <dl>
        <dt>Owner</dt><dd>${r.owner}</dd>
        <dt>Stage</dt><dd><span class=${"pill st" + r.stage_i}>${r.stage}</span></dd>
        <dt>Value</dt><dd>${money.format(r.value)}</dd>
        <dt>Version</dt><dd>v${r.version}</dd>
      </dl>
      <div class="offers">
        ${d.offers.map((o) => html`
          <div class="offer">
            <button class=${o.state} disabled=${o.state !== "enabled"} onClick=${() => act(o.action)}>${o.label}</button>
            ${o.reason ? html`<small>${o.reason}</small>` : null}
          </div>`)}
        ${d.offers.length === 0 ? html`<p class="quiet">No actions: this deal is closed.</p>` : null}
      </div>
      <button class="ghost" onClick=${() => worker.postMessage({ type: "touch", id: r.id })}>Someone else edits this account</button>
      ${mine.length ? html`
        <h3>Your commands</h3>
        <ol class="intents">${mine.map((t) => html`
          <li class=${t.status}><b>${t.label}</b> ${t.status === "sending" ? "sending…" : t.status}${t.reason ? html`: ${t.reason}` : ""}</li>`)}
        </ol>` : null}
      ${Feed()}
    </aside>`;
}

function Feed() {
  const f = feed.value;
  if (!f.length) return null;
  return html`<h3>Other users</h3><ul class="feed">${f.map((e) => html`
    <li><button class="link" onClick=${() => update(() => vm.select(e.id), "select")}>${e.name}</button>: ${e.by}</li>`)}</ul>`;
}

function App() {
  const b = boot.value;
  const s = snap.value;
  if (b.error) return html`<div class="boot error"><p>Something failed: ${b.error}</p></div>`;
  if (!s) return html`<div class="boot"><p>${b.phase}…</p></div>`;
  return html`
    <${Toolbar} s=${s} />
    <${Metrics} />
    <main class=${"grid" + (s.selected ? " has-detail" : "")}>
      <div class="listwrap">
        <p class="count">${num.format(s.matched)} of ${num.format(s.total)} accounts</p>
        <${List} s=${s} />
      </div>
      <${Detail} s=${s} />
    </main>`;
}

render(html`<${App} />`, document.getElementById("app"));
start().catch((e) => { boot.value = { error: String(e && e.message || e) }; relay.log("start failed", { message: String(e) }); });
