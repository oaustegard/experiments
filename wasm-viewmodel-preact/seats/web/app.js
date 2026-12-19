// The View. Preact draws the panels from the JSON snapshot the Rust ViewModel last produced and sends the user's
// intent back to it; the canvas (map.js) reads the ViewModel's per-seat bytes in place. The view holds no domain
// state and evaluates no rules: what a seat's button says, and why it is off, comes out of Rust.
import { h, render, options } from "preact";
import { useRef, useEffect } from "preact/hooks";
import { signal } from "@preact/signals";
import htm from "htm";
import { loadModule, ViewModel } from "./vm.js";
import { MapView, TIER_COLORS } from "./map.js";

const html = htm.bind(h);
// Re-render synchronously, so one update's cost (Rust refresh, snapshot, parse, render) can be timed end to end.
options.debounceRendering = (cb) => cb();

const relay = window.relay || { log() {} };
const params = new URLSearchParams(location.search);
const SEED = Number(params.get("seed")) || 20261219;
const OPEN_MS = 16000;
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const num = new Intl.NumberFormat("en-US");
const ms = (x) => (x < 0.095 ? x.toFixed(3) : x < 10 ? x.toFixed(2) : x.toFixed(1));
const phone = () => window.matchMedia("(max-width: 820px)").matches;

const snap = signal(null);
const costUser = signal(null); // the last update the user caused (a keystroke, a click)
const costTick = signal(null); // the periodic panel refresh
const canvasMs = signal({ ms: 0, fps: 0, dots: false });
const boot = signal({ phase: "Loading the ViewModel" });
const tip = signal(null);
const banner = signal(null);
const wave = signal(null);
const ui = signal({ latency: 140, fan: true, access: false, more: false, filters: false });

let vm = null, map = null, worker = null;
let serverNow = 0, serverAt = 0, openFired = false, firstTick = true;
let hostEl = null;
let hostReady;
const hostPromise = new Promise((r) => { hostReady = r; });
window.__frames = [];
window.__refresh = [];
window.__roundtrips = [];
window.__refusals = [];
window.__statsHist = [];
const sentAt = new Map();
let lastWave = "";

const clockNow = () => serverNow + (performance.now() - serverAt) + ui.value.latency / 2;

function update(change, why) {
  const t0 = performance.now();
  if (change) change();
  const f = vm.frame();
  const t1 = performance.now();
  snap.value = f.snap;
  const t2 = performance.now();
  const w = f.snap.stats.wave;
  if (w && w !== lastWave) { lastWave = w; wave.value = { text: w, key: Math.random() }; }
  const c = { ...f.cost, render: t2 - t1, total: t2 - t0, why, at: t0 };
  window.__frames.push(c);
  if (window.__frames.length > 3000) window.__frames.splice(0, 1500);
  if (why === "tick") costTick.value = c; else costUser.value = c;
  syncOverlay();
  return c;
}

function syncOverlay() {
  const s = snap.value;
  if (!s || !map) return;
  map.overlay.sel = s.sel ? s.sel.id : -1;
  map.overlay.block = s.sel ? s.sel.block : [];
  map.overlay.cart = s.cart.held.map((x) => x.id).concat(s.cart.bought.map((x) => x.id));
  map.overlay.pending = s.intents.filter((i) => i.status === "sending").flatMap((i) => i.seats);
}

function safeRect() {
  if (phone()) {
    const open = snap.value && snap.value.sel;
    return { l: 0, t: 98, r: 0, b: open ? 345 : 290 };
  }
  return { l: 262, t: 68, r: 296, b: 50 };
}

// ---------------------------------------------------------------- the server worker

async function start() {
  const t0 = performance.now();
  const m = await loadModule();
  vm = new ViewModel(m);
  const n = vm.init();
  const t1 = performance.now();
  relay.log("wasm ready", { ms: Math.round(t1 - t0), seats: n });
  await hostPromise;
  map = new MapView(hostEl, vm, {
    onTap: (id, info) => {
      selectSeat(id);
      if (id >= 0 && info.touch && map.scale < 5) map.focus(id, 6.5);
    },
    onHover: (id, x, y) => {
      map.overlay.hover = id;
      if (id < 0) { if (tip.value) tip.value = null; return; }
      const t = tip.value;
      if (!t || t.id !== id || performance.now() - t.at > 250) tip.value = { id, x, y, at: performance.now(), seat: vm.inspect(id) };
      else if (t.x !== x || t.y !== y) tip.value = { ...t, x, y };
    },
  });
  map.setSafe(...Object.values(safeRect()));
  window.addEventListener("resize", () => { const r = safeRect(); map.setSafe(r.l, r.t, r.r, r.b); });
  vm.setNow(0);
  update(null, "load");
  map.frame(performance.now());
  const firstFrameMs = performance.now();
  boot.value = { ready: true, n, firstFrameMs };
  window.__ready = { ready: true, n, firstFrameMs, wasmMs: t1 - t0, memory: vm.memoryBytes() };
  relay.log("first frame", window.__ready);
  requestAnimationFrame(loop);

  worker = new Worker(new URL("./server-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => onServer(e.data);
  worker.onerror = (e) => { relay.log("worker error", { message: e.message }); boot.value = { ...boot.value, error: e.message || "worker failed" }; };
  worker.postMessage({ type: "init", seed: SEED, fan: ui.value.fan, access: ui.value.access, latency: ui.value.latency, pace: Number(params.get("pace")) || 1 });
}

let lastT = 0, lastSnap = 0, lastFps = 0, framesSince = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(100, t - lastT || 16);
  lastT = t;
  vm.setNow(clockNow());
  vm.tick(dt);
  const r0 = performance.now();
  if (vm.refresh()) {
    window.__refresh.push(performance.now() - r0);
    if (window.__refresh.length > 1500) window.__refresh.splice(0, 700);
  }
  map.frame(t);
  framesSince++;
  if (t - lastFps > 500) {
    canvasMs.value = { ms: map.medianFrame(60), fps: framesSince * 1000 / (t - lastFps), dots: map.last.dots };
    window.__fps = canvasMs.value.fps;
    lastFps = t; framesSince = 0;
  }
  if (t - lastSnap > 100) { lastSnap = t; update(null, "tick"); }
}

function onServer(msg) {
  if (msg.type === "tick") {
    serverNow = msg.now; serverAt = performance.now();
    vm.applyDeltas(msg.deltas);
    vm.applyServer(msg.stats);
    window.__serverStats = msg.stats;
    window.__serverTickMs = msg.ms;
    window.__statsHist.push([msg.now, msg.commits, msg.sold]);
    if (window.__statsHist.length > 20000) window.__statsHist.splice(0, 10000);
    if (msg.now >= OPEN_MS && !openFired) {
      openFired = true;
      if (!firstTick) { map.shock(); announce("20:00", "General sale: every tier is open"); }
    }
    firstTick = false;
  } else if (msg.type === "ready") {
    serverAt = performance.now();
    vm.applyDeltas(msg.book);
    relay.log("server ready", { seats: msg.n, initMs: Math.round(msg.initMs) });
    window.__ready = { ...window.__ready, serverReadyMs: performance.now() };
  } else if (msg.type === "reply") {
    const r = JSON.parse(msg.json);
    vm.applyReply(msg.json);
    const t0 = sentAt.get(r.intent);
    if (t0 != null) { window.__roundtrips.push({ ms: performance.now() - t0, kind: r.kind, action: r.action, reason: r.reason }); sentAt.delete(r.intent); }
    const seat = r.seats && r.seats.length ? r.seats[0].i : -1;
    if (r.kind === "refused") {
      const text = r.reason || "Refused";
      window.__refusals.push({ text, stale: r.stale, at: performance.now() });
      relay.log("refused", { reason: text, action: r.action, stale: r.stale });
      if (seat >= 0) map.addFx("refused", seat, text);
    } else if (seat >= 0) {
      map.addFx(r.action === "buy" ? "bought" : "ok", seat, r.action === "take" ? "Held for you" : r.action === "buy" ? "Bought" : "Released");
    }
    update(null, "reply");
  } else if (msg.type === "soldout") {
    banner.value = { big: "SOLD OUT", small: "A new drop opens in 12 s", until: performance.now() + 12000, key: Math.random() };
  } else if (msg.type === "reset") {
    vm.reset();
    openFired = false; firstTick = true;
    banner.value = null;
    update(null, "reset");
    announce("NEW DROP", "Every seat is free again, with new buyers");
  } else if (msg.type === "error") {
    boot.value = { ...boot.value, error: msg.message };
    relay.log("server error", { message: msg.message });
  }
}

let bannerTimer = 0;
function announce(big, small) {
  banner.value = { big, small, key: Math.random() };
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { if (banner.value && !banner.value.until) banner.value = null; }, 2600);
}

// ---------------------------------------------------------------- what the user does

function selectSeat(id) {
  update(() => vm.select(id), "select");
  const r = safeRect();
  if (map) { map.setSafe(r.l, r.t, r.r, r.b); if (phone() && id >= 0 && !map.userView) map.focus(id, Math.max(map.scale, 3)); }
}

function act(action, seat) {
  let cmd = null;
  update(() => { cmd = action === "take" ? vm.take(seat) : action === "release" ? vm.release(seat) : vm.buy(); }, "dispatch");
  if (!cmd) return;
  sentAt.set(JSON.parse(cmd).intent, performance.now());
  worker.postMessage({ type: "command", json: cmd });
  relay.log("command", { action, seat });
}

function grabBest() {
  const id = vm.best();
  if (id < 0) { announce("NOTHING LIT", "Loosen a filter or lower N"); return; }
  selectSeat(id);
  if (map) map.focus(id, Math.max(map.scale, 3.2));
  act("take", id);
}

function setFilter(change) { update(change, "filter"); }

function setUser(patch) {
  const u = { ...ui.value, ...patch };
  ui.value = u;
  if (patch.fan !== undefined || patch.access !== undefined) {
    update(() => vm.setGroup(u.fan, u.access), "filter");
    worker.postMessage({ type: "user", fan: u.fan, access: u.access });
  }
  if (patch.latency !== undefined) worker.postMessage({ type: "latency", ms: u.latency });
}

window.addEventListener("keydown", (e) => { if (e.key === "Escape" && vm && snap.value && snap.value.sel) selectSeat(-1); });

window.__app = {
  get vm() { return vm; }, get map() { return map; }, update, selectSeat, act, setFilter,
  snap: () => snap.value,
  snipe: (seat) => worker.postMessage({ type: "snipe", seat }),
  setLatency: (ms) => setUser({ latency: ms }),
  stress: (n) => new Promise((resolve) => {
    const w = new Worker(new URL("./server-worker.js", import.meta.url), { type: "module" });
    w.onmessage = (e) => { if (e.data.type === "bench") { w.terminate(); resolve(e.data); } };
    w.postMessage({ type: "bench", n });
  }),
};

// ---------------------------------------------------------------- components

function Brand() {
  return html`<div class="brand"><b>AURORA VEX</b><span>Glass City Tour · Meridian Arena · a made-up show</span></div>`;
}

function Stat({ label, value, sub, cls, onClick }) {
  return html`<div class=${"stat " + (cls || "") + (onClick ? " tap" : "")} onClick=${onClick}><span class="k">${label}</span><b>${value}</b>${sub ? html`<small>${sub}</small>` : null}</div>`;
}

function Top({ s }) {
  const pct = s.stats.sold_pct;
  return html`
    <header class="top">
      <${Brand} />
      <div class=${"clock " + (s.open ? "open" : "pre")}>
        <b>${s.clock}</b>
        <span>${s.open ? "General sale is open" : `Presale · general sale in 0:${String(s.opens_in).padStart(2, "0")}`}</span>
      </div>
      <div class="stats">
        <div class="sold" title="Seats sold of ${num.format(s.n)}">
          <span class="k">Sold</span><b>${pct.toFixed(1)}<i>%</i></b>
          <div class="bar"><div style=${`width:${Math.min(100, pct)}%`}></div><div class="held" style=${`width:${Math.min(100, pct + s.stats.held * 100 / s.n)}%`}></div></div>
        </div>
        <${Stat} label="Buyers active" value=${num.format(s.stats.active)} />
        <${Stat} cls="hide-sm" label="Commits/s" value=${num.format(s.stats.commits_s)} />
        <${Stat} cls="mine" label="Your cart" value=${s.cart.held.length ? money(s.cart.total) : "–"} sub=${s.cart.owned + "/" + s.cart.limit + " seats"}
          onClick=${() => { const x = s.cart.held[0] || s.cart.bought[0]; if (x) { selectSeat(x.id); map.focus(x.id, Math.max(map.scale, 3)); } }} />
      </div>
    </header>`;
}

function Filters({ s }) {
  const f = s.filter;
  const u = ui.value;
  const textRef = useRef(null);
  const setText = (v) => { if (textRef.current) textRef.current.value = v; setFilter(() => vm.setText(v)); };
  const quick = [["Floor", "floor"], ["100s", "100s"], ["200s", "200s"], ["300s", "300s"]];
  return html`
    <aside class=${"panel filters" + (u.filters ? " open" : "")}>
      <h2>Find seats <small>${num.format(f.lit)} seats match${f.lit ? ` · ${money(f.lit_min)}–${money(f.lit_max)}` : ""}</small></h2>
      <label class="field"><span>Section</span>
        <input ref=${textRef} type="text" id="section" placeholder="200s, floor, 214 …" autocomplete="off" autocapitalize="off" spellcheck="false"
          onInput=${(e) => setFilter(() => vm.setText(e.currentTarget.value))} />
      </label>
      <div class="chips">
        ${quick.map(([label, v]) => html`<button class=${"chip" + (f.text.trim() === v ? " on" : "")} onClick=${() => setText(f.text.trim() === v ? "" : v)}>${label}</button>`)}
        ${f.tokens.filter((t) => !t.ok).map((t) => html`<span class="chip bad" title="No section matches this">${t.t}?</span>`)}
      </div>
      <label class="field"><span>Max price <b id="maxp">${f.max_price >= 300 ? "any" : money(f.max_price)}</b></span>
        <input type="range" min="40" max="300" step="5" value=${f.max_price} onInput=${(e) => setFilter(() => vm.setMaxPrice(Number(e.currentTarget.value)))} />
      </label>
      <div class="field"><span>Together in one row</span>
        <div class="seg" role="group" aria-label="Seats together">
          ${[1, 2, 3, 4].map((k) => html`<button class=${f.n === k ? "on" : ""} onClick=${() => setFilter(() => vm.setN(k))}>${k}</button>`)}
        </div>
      </div>
      <div class="toggles">
        <label class="check"><input type="checkbox" checked=${f.aisle} onChange=${(e) => setFilter(() => vm.setAisle(e.currentTarget.checked))} /> Aisle</label>
        <label class="check"><input type="checkbox" checked=${f.access} onChange=${(e) => setFilter(() => vm.setAccessOnly(e.currentTarget.checked))} /> Accessible</label>
      </div>
      <button class="cta" onClick=${grabBest}>Grab the best ${f.n === 1 ? "seat" : f.n + " together"}</button>
      <button class="more" onClick=${() => ui.value = { ...u, more: !u.more }}>${u.more ? "Fewer settings" : "Buyer group, access code and network delay"}</button>
      ${u.more ? html`
        <div class="settings">
          <div class="seg wide" role="group" aria-label="Presale group">
            <button class=${u.fan ? "on" : ""} onClick=${() => setUser({ fan: true })}>Fan club</button>
            <button class=${!u.fan ? "on" : ""} onClick=${() => setUser({ fan: false })}>General public</button>
          </div>
          <label class="check"><input type="checkbox" checked=${u.access} onChange=${(e) => setUser({ access: e.currentTarget.checked })} /> I have an access code</label>
          <label class="field inline"><span>Latency</span>
            <select id="latency" onChange=${(e) => setUser({ latency: Number(e.currentTarget.value) })}>
              ${[0, 140, 600, 2000].map((v) => html`<option value=${v} selected=${u.latency === v}>${v} ms</option>`)}
            </select></label>
          <button class="ghost" onClick=${() => worker.postMessage({ type: "reset" })}>Start a new drop</button>
        </div>` : null}
    </aside>`;
}

function OfferButton({ o, seat }) {
  if (o.state === "hidden") return null;
  return html`
    <div class=${"offer " + o.state}>
      <button class=${"act " + o.action + " " + o.state} disabled=${o.state !== "enabled"} onClick=${() => act(o.action, seat)}>${o.label}</button>
      ${o.reason ? html`<small class="why">${o.reason}</small>` : null}
    </div>`;
}

const STATUS = { free: "Available", held: "Held by another buyer", sold: "Sold", cart: "In your cart", bought: "Yours" };

function SeatCard({ s }) {
  const d = s.sel;
  if (!d) {
    return html`<section class="card seatcard empty">
      <h3>Pick a seat</h3>
      <p>Hover or tap a seat to see whether you can take it. The button and the reason it is disabled come from a Rust function, and the server runs the same function before it sells the seat.</p>
    </section>`;
  }
  return html`
    <section class="card seatcard">
      <button class="close" onClick=${() => selectSeat(-1)} aria-label="Close">×</button>
      <div class="seathead">
        <span class="tier" style=${`background:${TIER_COLORS[d.tier]}`}></span>
        <div><h3>${d.label}</h3><p>${d.tier_name} · ${money(d.price)}${d.aisle ? " · aisle" : ""}${d.accessible ? " · accessible" : ""}</p></div>
      </div>
      <p class=${"status " + d.status}>${STATUS[d.status]} <small>v${d.ver}</small></p>
      ${d.offers.map((o) => html`<${OfferButton} o=${o} seat=${d.id} />`)}
      <button class="ghost" onClick=${() => worker.postMessage({ type: "snipe", seat: d.id })}>Send a bot for this seat, then try to take it first</button>
    </section>`;
}

function Cart({ s }) {
  const c = s.cart;
  const sending = s.intents.find((i) => i.status === "sending");
  return html`
    <section class="card cart">
      <h3>Your cart <small>${c.owned} of ${c.limit} seats</small></h3>
      <div class="meter">${Array.from({ length: c.limit }, (_, i) => html`<i class=${i < c.bought.length ? "b" : i < c.owned ? "h" : ""}></i>`)}</div>
      ${c.held.map((x) => html`<div class="line"><button class="link" onClick=${() => { selectSeat(x.id); map.focus(x.id, Math.max(map.scale, 4)); }}>${x.label}</button><span>${money(x.price)} · ${x.left_s}s</span></div>`)}
      ${c.bought.map((x) => html`<div class="line bought"><span>${x.label}</span><span>${money(x.price)} · yours</span></div>`)}
      ${!c.held.length && !c.bought.length ? html`<p class="quiet">Nothing yet. Pick a seat and add it.</p>` : null}
      ${c.held.length ? html`<${OfferButton} o=${c.buy} seat=${0} />` : null}
      ${sending ? html`<p class="sending">Sending to the server…</p>` : null}
    </section>`;
}

function Feed({ s }) {
  if (!s.events.length) return null;
  return html`
    <section class="card feed">
      <h3>Server replies</h3>
      <ul>${s.events.slice(0, 5).map((e) => html`<li class=${e.kind}>${e.text}</li>`)}</ul>
    </section>`;
}

function Side({ s }) {
  const sel = !!s.sel;
  return html`
    <aside class=${"panel side" + (sel ? " has-sel" : "")}>
      <${SeatCard} s=${s} />
      <${Cart} s=${s} />
      <${Feed} s=${s} />
    </aside>`;
}

function Legend() {
  const names = ["Floor", "Lower", "Club", "Upper", "Value"];
  return html`<div class="legend">
    ${TIER_COLORS.map((c, i) => html`<span><i style=${`background:${c}`}></i>${names[i]}</span>`)}
    <span><i class="d-sold"></i>Sold</span><span><i class="d-held"></i>Held</span><span><i class="d-mine"></i>Yours</span>
  </div>`;
}

function Metrics({ s }) {
  const u = costUser.value, t = costTick.value, c = canvasMs.value;
  return html`
    <footer class="metrics">
      <${Legend} />
      <div class="costs" aria-live="off">
        <span title="Rust: refresh the state bytes, serialize the snapshot, decode and parse it">ViewModel <b>${u ? ms(u.vm) : "–"}</b> ms${u ? html` <em>(${u.why})</em>` : null}</span>
        <span title="Preact rendering the panels from the snapshot">Preact <b>${u ? ms(u.render) : "–"}</b> ms</span>
        <span title="One frame of the map: ${num.format(s.n)} seats read from WASM memory, median of the last 60 frames">Canvas <b>${ms(c.ms)}</b> ms · ${c.fps.toFixed(0)} fps</span>
        <span class="hide-sm" title="Rust time to apply the bots' changes, per frame">bot changes <b>${t ? ms(t.vm) : "–"}</b> ms</span>
      </div>
    </footer>`;
}

function Tooltip() {
  const t = tip.value;
  if (!t || !t.seat || phone()) return null;
  const d = t.seat;
  const o = d.offers.find((x) => x.action === "take");
  const hostBox = hostEl ? hostEl.getBoundingClientRect() : { left: 0, top: 0 };
  return html`
    <div class="tip" style=${`left:${Math.min(window.innerWidth - 260, hostBox.left + t.x + 16)}px;top:${Math.max(8, hostBox.top + t.y - 8)}px`}>
      <b>${d.label}</b>
      <span>${d.tier_name} · ${money(d.price)} · ${STATUS[d.status]}</span>
      ${o && o.state === "disabled" ? html`<em class="no">${o.reason}</em>` : null}
      ${o && o.state === "enabled" ? html`<em class="yes">${o.label}</em>` : null}
    </div>`;
}

function Banner() {
  const b = banner.value;
  if (!b) return null;
  return html`<div class="banner" key=${b.key}><b>${b.big}</b><span>${b.small}</span></div>`;
}

function Wave() {
  const v = wave.value;
  if (!v) return null;
  return html`<div class="wave" key=${v.key}>${v.text}</div>`;
}

function MapHost() {
  const ref = useRef(null);
  useEffect(() => { hostEl = ref.current; hostReady(); }, []);
  return html`<div class="map" ref=${ref} aria-label="Seat map"></div>`;
}

function Zoom() {
  return html`<div class="zoom">
    <button onClick=${() => map && map.zoomAt(1.6, map.cw / 2, map.ch / 2)} aria-label="Zoom in">+</button>
    <button onClick=${() => map && map.zoomAt(1 / 1.6, map.cw / 2, map.ch / 2)} aria-label="Zoom out">−</button>
    <button onClick=${() => map && map.reset()} aria-label="Fit the arena">⤢</button>
  </div>`;
}

function App() {
  const b = boot.value;
  const s = snap.value;
  return html`
    <${MapHost} />
    ${b.error ? html`<div class="boot error"><p>Something failed: ${b.error}</p></div>` : null}
    ${!s ? html`<div class="boot"><p>Loading the arena…</p></div>` : html`
      <div class=${"ui" + (s.sel ? " has-sel" : "")}>
        <${Top} s=${s} />
        <${Filters} s=${s} />
        <${Side} s=${s} />
        <${Metrics} s=${s} />
        <${Zoom} />
        <${Wave} />
      </div>
      <${Tooltip} />
      <${Banner} />`}`;
}

render(html`<${App} />`, document.getElementById("app"));
start().catch((e) => { boot.value = { error: String((e && e.message) || e) }; relay.log("start failed", { message: String(e && e.stack || e) }); });
