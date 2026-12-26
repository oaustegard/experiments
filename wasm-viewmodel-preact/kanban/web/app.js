// The View. Preact draws whatever snapshot the Rust ViewModel last produced and sends the Lead's intent back to it;
// it holds no board state and evaluates no rules. Every update is one call into WASM and one JSON snapshot out; while
// a card is held there is one more call, the card's offers against every column. The server (a worker running the
// same vm.wasm) runs the bots and every commit, and a card moves on the page only when the server's reply says so.
import { h, render, options } from "preact";
import { useRef, useLayoutEffect } from "preact/hooks";
import { signal, batch, effect } from "@preact/signals";
import htm from "htm";
import { loadModule, ViewModel } from "./vm.js";

const html = htm.bind(h);
// Re-render synchronously, so one update's cost (apply, snapshot, parse, render) can be timed end to end.
options.debounceRendering = (cb) => cb();

const relay = window.relay || { log() {} };
const params = new URLSearchParams(location.search);
const clampN = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const N = clampN(Number(params.get("n")) || 240, 40, 400);
const WARM = Number(params.get("warm") ?? 1500);
const SEED = Number(params.get("seed")) || 20261219;
const laneMode = matchMedia("(max-width: 559px), (max-width: 820px) and (min-height: 481px)");   // as in style.css
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const num = new Intl.NumberFormat("en-US");

const snap = signal(null);
const meta = signal(null);
const boot = signal({ phase: "Starting the board" });
const offers = signal(null);       // the held card's offers against every column (one vm.offers() call)
const hover = signal(-1);          // the column under the pointer while dragging
const mode = signal("idle");       // idle | drag (a pointer is dragging) | pick (tap-to-pick, tap-to-place)
const speed = signal(1);
const autopilot = signal(true);
const latency = signal(120);
const toasts = signal([]);
const stats = signal({ vm: 0, cross: 0, render: 0, bytes: 0, offers: null, rate: 0, botRate: 0, updates: 0 });

let vm = null;
let worker = null;
const sentAt = new Map();
const seenIntent = new Map();
const moveTimes = [];
const botTimes = [];
window.__frames = [];
window.__roundtrips = [];
window.__refusals = [];
window.__counters = { bot: 0, moves: 0, refused: 0, applied: 0, replies: 0 };

// ---------------------------------------------------------------- one update

function update(change, why, applyMs = 0) {
  const t0 = performance.now();
  if (change) change();
  const tc = performance.now() - t0;
  const f = vm.frame();
  let off = null;
  if (f.snap.held !== null) off = vm.offers();
  const t1 = performance.now();
  batch(() => { snap.value = f.snap; offers.value = off; });
  syncToasts(f.snap);
  const t2 = performance.now();
  const c = {
    why,
    vm: applyMs + tc + f.cost.serialize + (off ? off.vmMs : 0),
    cross: f.cost.decode + f.cost.parse + (off ? off.ms - off.vmMs : 0),
    render: t2 - t1,
    total: applyMs + (t2 - t0),
    bytes: f.cost.bytes,
    offers: off ? off.vmMs : null,
    held: f.snap.held !== null,
    at: t0,
  };
  window.__frames.push(c);
  if (window.__frames.length > 4000) window.__frames.splice(0, 2000);
  return c;
}
window.__update = (why) => update(null, why || "manual");

// A rolling mean over the last 60 updates, shown twice a second so the numbers can be read.
function refreshStats() {
  const now = performance.now();
  while (moveTimes.length && now - moveTimes[0] > 5000) moveTimes.shift();
  while (botTimes.length && now - botTimes[0] > 5000) botTimes.shift();
  const fr = window.__frames.slice(-60);
  if (!fr.length) return;
  const mean = (k) => fr.reduce((a, c) => a + c[k], 0) / fr.length;
  const offs = fr.filter((c) => c.offers !== null);
  stats.value = {
    vm: mean("vm"), cross: mean("cross"), render: mean("render"), bytes: mean("bytes"),
    offers: offs.length ? offs.reduce((a, c) => a + c.offers, 0) / offs.length : stats.value.offers,
    rate: moveTimes.length / 5, botRate: botTimes.length / 5, updates: window.__frames.length,
  };
}

// ---------------------------------------------------------------- start up and the server's messages

async function start() {
  const t0 = performance.now();
  const m = await loadModule();
  vm = new ViewModel(m);
  window.__vm = vm;
  meta.value = vm.meta();
  window.__meta = meta.value;
  relay.log("wasm ready", { ms: Math.round(performance.now() - t0) });
  worker = new Worker(new URL("./server-worker.js", import.meta.url), { type: "module" });
  window.__worker = worker;
  worker.onmessage = (e) => onServer(e.data, t0);
  worker.onerror = (e) => { boot.value = { error: e.message || "worker failed" }; relay.log("worker error", { message: e.message }); };
  worker.postMessage({ type: "init", n: N, warm: WARM, seed: SEED });
  worker.postMessage({ type: "latency", ms: latency.value });
}

function onServer(msg, t0) {
  if (msg.type === "book") {
    const t2 = performance.now();
    const cards = vm.load(msg.bytes);
    const t3 = performance.now();
    vm.setWindow(laneMode.matches ? 14 : 9);
    shown = laneMode.matches ? 14 : 9;
    update(null, "load");
    requestAnimationFrame(fitWindow);
    const stats0 = {
      ready: true, cards, agents: meta.value.agents.length, columns: meta.value.columns.length,
      wasmMs: t2 - t0, serverMs: msg.generateMs + msg.serializeMs, bookBytes: msg.bytes.byteLength, bookGzip: msg.gz,
      loadMs: t3 - t2, renderedMs: performance.now(), wasmMemory: vm.memoryBytes(),
    };
    window.__ready = stats0;
    boot.value = stats0;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      stats0.firstFrameMs = performance.now();
      relay.log("board loaded", stats0);
    }));
    setInterval(refreshStats, 500);
  } else if (msg.type === "reply") {
    const t = performance.now();
    const flags = vm.apply(msg.json);
    const applyMs = performance.now() - t;
    const k = window.__counters;
    k.replies++;
    if (flags & 1) { k.bot++; botTimes.push(t); if (!window.__firstBot) window.__firstBot = t; }
    if (flags & 2 && flags & 1) { k.moves++; moveTimes.push(t); }
    if (flags & 4) k.refused++;
    if (flags & 8) k.applied++;
    if (flags < 0) { relay.log("reply unreadable", { json: String(msg.json).slice(0, 200) }); return; }
    update(null, flags & 4 ? "refused" : flags & 8 ? "receipt" : flags & 16 ? "note" : "bot", applyMs);
  } else if (msg.type === "error") {
    boot.value = { error: msg.message };
    relay.log("server error", { message: msg.message });
  }
}

const post = (m) => worker && worker.postMessage(m);
function setSpeed(v) { speed.value = v; post({ type: "speed", value: v }); }
function setAutopilot(on) { autopilot.value = on; post({ type: "autopilot", on }); }
function setLatency(ms) { latency.value = ms; post({ type: "latency", ms }); }
window.__poke = (id) => post({ type: "poke", id });
window.__snap = () => snap.value;

effect(() => document.getElementById("app").classList.toggle("picking", mode.value === "pick"));

// The Backlog and Done columns show as many cards as the column is tall; the ViewModel is told how many.
let shown = 0;
function fitWindow() {
  if (!vm) return;
  let n = 14;
  if (!laneMode.matches) {
    const st = document.querySelector(".col.c0 .stack");
    const card = st && st.querySelector(".card");
    const pitch = card ? card.offsetHeight + (parseFloat(getComputedStyle(st).rowGap) || 0) : 56;
    if (st) n = Math.max(5, Math.min(18, Math.floor((st.clientHeight - 34) / pitch)));
  }
  if (n === shown) return;
  shown = n;
  update(() => vm.setWindow(n), "window");
}
let fitTimer = 0;
addEventListener("resize", () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitWindow, 120); });

// A page nobody is looking at pauses the agents, and resumes them when it is shown again.
document.addEventListener("visibilitychange", () => post({ type: "speed", value: document.hidden ? 0 : speed.value }));

// ---------------------------------------------------------------- toasts: what the server said to the Lead's moves

// A refused drop shakes the card and the column it was dropped on.
function shake(el) {
  if (!el || reduceMotion.matches) return;
  el.animate(
    [{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(2px)" }, { transform: "translateX(0)" }],
    { duration: 420, easing: "ease-out" },
  );
}

function pushToast(kind, title, text, ms) {
  const t = { id: Math.random().toString(36).slice(2), kind, title, text };
  toasts.value = [...toasts.value, t].slice(-3);
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== t.id); }, ms);
  const live = document.getElementById("live");
  if (live) live.textContent = `${title}${text ? ". " + text : ""}`;
}

function syncToasts(s) {
  const cols = meta.value.columns;
  for (let i = s.intents.length - 1; i >= 0; i--) {
    const t = s.intents[i];
    if (seenIntent.get(t.id) === t.status) continue;
    seenIntent.set(t.id, t.status);
    if (t.status === "sending") continue;
    const label = `${t.title} (#${t.card}) to ${cols[t.to].name}`;
    const wasSent = sentAt.has(t.id);
    if (wasSent) {
      window.__roundtrips.push({ ms: performance.now() - sentAt.get(t.id), kind: t.status });
      sentAt.delete(t.id);
    }
    if (t.status === "refused") {
      window.__refusals.push({ card: t.card, to: t.to, reason: t.reason, local: !wasSent });
      pushToast("no", `Refused: ${label}`, t.reason, 7000);
      shake(document.querySelector(`.board .card[data-id="${t.card}"]`));
      shake(document.querySelector(`.board .col[data-col="${t.to}"]`));
      relay.log("refused", { card: t.card, to: t.to, reason: t.reason, by: wasSent ? "server" : "page" });
    } else {
      pushToast("ok", `Confirmed: ${label}`, "", 2200);
      relay.log("confirmed", { card: t.card, to: t.to });
    }
  }
}

// ---------------------------------------------------------------- moves that glide (FLIP, with a flying copy)

const flights = new Map();   // card id -> { clone, anim, el, to }
window.__flights = flights;
const prevRects = new Map(); // card id -> { x, y, w, h, col }
let flipReady = false;

function measure(board) {
  const els = [...board.querySelectorAll(".card")];
  const rects = els.map((el) => el.getBoundingClientRect());
  const now = new Map();
  els.forEach((el, k) => {
    const r = rects[k];
    now.set(+el.dataset.id, { x: r.left, y: r.top, w: r.width, h: r.height, col: +el.dataset.col, el });
  });
  return now;
}

const EASE = "cubic-bezier(.2,.85,.25,1)";

function fly(el, from, to, id) {
  const old = flights.get(id);
  if (old) { flights.delete(id); old.anim.onfinish = old.anim.oncancel = null; old.anim.cancel(); old.clone.remove(); }
  const clone = el.cloneNode(true);
  clone.removeAttribute("data-flying");
  clone.removeAttribute("tabindex");
  clone.classList.add("flying");
  Object.assign(clone.style, { left: to.x + "px", top: to.y + "px", width: to.w + "px", height: to.h + "px" });
  document.getElementById("fly").append(clone);
  el.setAttribute("data-flying", "");
  const dx = from.x - to.x, dy = from.y - to.y;
  const dist = Math.hypot(dx, dy);
  const anim = clone.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: 0 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - Math.min(26, dist * 0.08)}px) scale(1.07)`, offset: 0.4 },
      { transform: "translate(0, 0) scale(1)", offset: 1 },
    ],
    { duration: Math.min(1000, 420 + dist * 0.45), easing: EASE },
  );
  const f = { clone, anim, el, to };
  flights.set(id, f);
  // Only the flight that is still current unhides the card; a replaced flight must not unhide its successor's card.
  const done = () => { clone.remove(); if (flights.get(id) === f) { flights.delete(id); el.removeAttribute("data-flying"); } };
  anim.onfinish = done;
  anim.oncancel = done;
}

function flip(board) {
  const now = measure(board);
  if (flipReady && !reduceMotion.matches) {
    for (const [id, n] of now) {
      const p = prevRects.get(id);
      const fl = flights.get(id);
      if (fl) {
        const same = fl.el === n.el && Math.abs(fl.to.x - n.x) < 1.5 && Math.abs(fl.to.y - n.y) < 1.5;
        if (same) continue;
        const cr = fl.clone.getBoundingClientRect();
        fly(n.el, { x: cr.left, y: cr.top }, n, id);
      } else if (p) {
        const dx = p.x - n.x, dy = p.y - n.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        if (p.col !== n.col) fly(n.el, p, n, id);
        else n.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 340, easing: EASE });
      } else {
        n.el.animate([{ opacity: 0, transform: "translateY(8px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: EASE });
      }
    }
  }
  prevRects.clear();
  for (const [id, n] of now) prevRects.set(id, n);
  flipReady = true;
}

let remeasureQueued = false;
function remeasure() {
  if (remeasureQueued) return;
  remeasureQueued = true;
  requestAnimationFrame(() => {
    remeasureQueued = false;
    const board = document.querySelector(".board");
    if (!board || flights.size) return;
    prevRects.clear();
    for (const [id, n] of measure(board)) prevRects.set(id, n);
  });
}
addEventListener("resize", remeasure);
document.addEventListener("scroll", remeasure, { capture: true, passive: true });

// ---------------------------------------------------------------- drag, tap-to-pick and tap-to-place

let drag = null;     // a pointer is down on a card
let ghost = null;    // the floating copy of the card while it is dragged
let grab = { dx: 0, dy: 0 };
let pickedAt = 0;

function uid() { return crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2); }

function colAt(x, y) {
  const cols = document.querySelectorAll(".col");
  for (let i = 0; i < cols.length; i++) {
    const r = cols[i].getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return i;
  }
  return -1;
}

function makeGhost(el, x, y) {
  const r = el.getBoundingClientRect();
  ghost = el.cloneNode(true);
  ghost.removeAttribute("data-flying");
  ghost.removeAttribute("tabindex");
  ghost.classList.remove("held");
  ghost.classList.add("ghost");
  ghost.style.width = r.width + "px";
  ghost.style.height = r.height + "px";
  grab = { dx: x - r.left, dy: y - r.top };
  document.getElementById("fly").append(ghost);
  moveGhost(x, y);
}
function moveGhost(x, y) {
  if (ghost) ghost.style.transform = `translate(${x - grab.dx}px, ${y - grab.dy}px) rotate(-2.5deg) scale(1.05)`;
}
// The ghost goes back where the card is: the card moves only when the server says so.
function returnGhost() {
  const g = ghost; ghost = null;
  if (!g) return;
  const id = drag ? drag.id : +g.dataset.id;
  const home = document.querySelector(`.board .card[data-id="${id}"]`);
  const from = g.style.transform;
  if (!home || reduceMotion.matches) { g.remove(); return; }
  const r = home.getBoundingClientRect();
  const a = g.animate([{ transform: from }, { transform: `translate(${r.left}px, ${r.top}px) rotate(0deg) scale(1)` }], { duration: 260, easing: EASE });
  a.onfinish = a.oncancel = () => g.remove();
}

function onCardPointerDown(e, c) {
  if (!vm || (e.pointerType === "mouse" && e.button !== 0)) return;
  if (mode.value === "pick" || (drag && drag.started)) return;   // a second finger does not take over a drag
  const r = e.currentTarget.getBoundingClientRect();
  drag = { id: c.id, pid: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, started: false, el: e.currentTarget, r };
  addEventListener("pointermove", onMove);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onCancel);
}

function releaseListeners() {
  removeEventListener("pointermove", onMove);
  removeEventListener("pointerup", onUp);
  removeEventListener("pointercancel", onCancel);
}

function onMove(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  if (!drag.started) {
    const mx = e.clientX - drag.x0, my = e.clientY - drag.y0;
    const dist = Math.hypot(mx, my);
    if (drag.type === "touch") {
      if (dist < 8) return;
      // A swipe along the lane or the column scrolls it, and the browser takes that swipe; one across it picks the card
      // up. Where the card is touch-action: none nothing scrolls, so any direction picks it up.
      const pan = getComputedStyle(drag.el).touchAction;
      const scrolls = pan === "pan-x" ? Math.abs(mx) > Math.abs(my) : pan === "pan-y" ? Math.abs(my) > Math.abs(mx) : false;
      if (scrolls) { releaseListeners(); drag = null; return; }
    } else if (dist < 5) return;
    drag.started = true;
    makeGhost(drag.el, drag.x0, drag.y0);
    mode.value = "drag";
    document.body.classList.add("dragging");
    update(() => vm.pick(drag.id), "pick");
    relay.log("pick", { card: drag.id, how: drag.type });
  }
  moveGhost(e.clientX, e.clientY);
  const c = colAt(e.clientX, e.clientY);
  if (c !== hover.value) hover.value = c;
}

function onUp(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  releaseListeners();
  const d = drag;
  if (!d.started) {
    drag = null;
    // A tap picks the card up; the next tap on a column puts it there.
    pickedAt = performance.now();
    mode.value = "pick";
    update(() => vm.pick(d.id), "pick");
    return;
  }
  const col = colAt(e.clientX, e.clientY);
  document.body.classList.remove("dragging");
  returnGhost();
  drag = null;
  hover.value = -1;
  if (col >= 0) place(col); else cancelHold("dropped outside");
}

function onCancel(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  releaseListeners();
  const wasDragging = drag.started;
  document.body.classList.remove("dragging");
  returnGhost();
  drag = null;
  hover.value = -1;
  if (wasDragging) cancelHold("pointer cancelled");
}

function cancelHold(why) {
  mode.value = "idle";
  hover.value = -1;
  update(() => vm.cancel(), "cancel");
  if (why) relay.log("cancel", { why });
}

// The Lead puts the held card on a column. The page checks the rule at once; an allowed move goes to the server, and
// the card stays where it is, marked as sending, until the server answers.
function place(col) {
  const intent = uid();
  let cmd = null;
  mode.value = "idle";
  hover.value = -1;
  update(() => { cmd = vm.drop(col, intent); }, "drop");
  if (cmd) {
    sentAt.set(intent, performance.now());
    post({ type: "command", json: cmd });
    relay.log("command", { col });
  }
}

function onBoardClick(e) {
  if (mode.value !== "pick" || performance.now() - pickedAt < 350) return;
  const colEl = e.target.closest(".col");
  const cardEl = e.target.closest(".card.held");
  if (cardEl) { cancelHold("tapped the held card"); return; }
  if (colEl) place(+colEl.dataset.col);
}

addEventListener("keydown", (e) => {
  if (!vm || e.ctrlKey || e.metaKey || e.altKey) return;
  const held = snap.value && snap.value.held !== null;
  if (e.key === "Escape" && held) { cancelHold("escape"); return; }
  if (held && mode.value === "pick" && /^[1-5]$/.test(e.key)) { e.preventDefault(); place(Number(e.key) - 1); return; }
  const card = e.target.closest && e.target.closest(".card");
  if (card && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    if (held) { cancelHold("toggled"); return; }
    pickedAt = performance.now() - 1000;
    mode.value = "pick";
    update(() => vm.pick(+card.dataset.id), "pick");
  }
});

window.__drag = {
  // Used by the bench: put a card in hand without a pointer, then drop it.
  pick: (id) => { mode.value = "pick"; pickedAt = 0; update(() => vm.pick(id), "pick"); },
  place,
  cancel: () => cancelHold("api"),
};

// ---------------------------------------------------------------- components

const ms = (x) => (x < 0.095 ? "<0.1" : x.toFixed(x < 1 ? 2 : 1)) + " ms";

function Header() {
  const s = snap.value;
  const st = stats.value;
  const sp = speed.value;
  return html`
    <header class="top">
      <div class="brand">
        <span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>
        <div>
          <h1>Agent Board</h1>
          <p><span class="d">Drag a card. Each column turns green or red, and a red one shows the reason from a Rust rule.</span><span class="t">Tap a card, then a lane. Red lanes say why.</span></p>
        </div>
      </div>
      <dl class="kpis">
        <div><dt>bots</dt><dd>${meta.value.agents.length}</dd></div>
        <div><dt>cards</dt><dd>${num.format(s.total)}</dd></div>
        <div><dt>done</dt><dd>${num.format(s.done)}</dd></div>
        <div><dt>moves/s</dt><dd>${st.rate.toFixed(1)}</dd></div>
      </dl>
      <div class="controls">
        <div class="seg" role="group" aria-label="Agent speed">
          ${[[0, "Pause"], [0.5, "0.5×"], [1, "1×"], [2, "2×"], [4, "4×"], [8, "8×"]].map(([v, label]) => html`
            <button class=${sp === v ? "on" : ""} aria-pressed=${sp === v} onClick=${() => setSpeed(v)}>${v === 0 ? html`<span class="pause" aria-label="Pause"></span>` : label}</button>`)}
        </div>
        <label class="switch" title="When on, a Lead autopilot approves cards in Review. Turn it off and review them yourself.">
          <input type="checkbox" checked=${autopilot.value} onChange=${(e) => setAutopilot(e.currentTarget.checked)} />
          <span class="knob"></span><span class="lbl">Auto<span class="pilot">pilot</span></span>
        </label>
        <label class="net" title="Delay on every message between the page and the server. Slow it down to race the bots.">
          <span class="lbl">Network</span>
          <select onChange=${(e) => setLatency(Number(e.currentTarget.value))}>
            ${[[0, "instant"], [120, "120 ms"], [600, "600 ms"], [2000, "2 s"]].map(([v, l]) => html`<option value=${v} selected=${latency.value === v}>${l}</option>`)}
          </select>
        </label>
      </div>
    </header>`;
}

function Roster() {
  const s = snap.value, m = meta.value;
  return html`
    <ul class="roster" aria-label="Agents">
      ${m.agents.map((a, i) => {
        const v = s.agents[i];
        return html`
          <li class=${v.load ? "busy" : ""} style=${`--agent:${a.color}`}>
            <span class="av">${a.name[0]}${v.last ? html`<i class="ping" key=${v.last}></i>` : null}</span>
            <span class="who"><b>${a.name}</b><small>${v.holds.length ? v.holds.map((id) => "#" + id).join(" ") : "idle"}</small></span>
            <span class="pips">${Array.from({ length: m.agentLimit }, (_, k) => html`<i class=${k < v.load ? "on" : ""}></i>`)}</span>
          </li>`;
      })}
    </ul>`;
}

function Card({ c, col }) {
  const s = snap.value, m = meta.value;
  const agent = c.claimer === 255 ? null : m.agents[c.claimer];
  const epic = m.epics[c.epic];
  const held = s.held === c.id;
  const cls = ["card"];
  if (held) cls.push("held");
  if (c.blocked !== null && col <= 1) cls.push("blocked");
  if (c.sending !== null) cls.push("sending");
  return html`
    <article class=${cls.join(" ")} data-id=${c.id} data-col=${col} tabindex="0" role="button"
      aria-label=${`${c.title}, card ${c.id}, ${epic.name}${agent ? ", " + agent.name : ""}`}
      style=${`--epic:${epic.color};--agent:${agent ? agent.color : "#8793b5"}`}
      onPointerDown=${(e) => onCardPointerDown(e, c)}>
      <div class="t"><span>${c.title}</span><em class="pts" title="story points">${c.points}</em></div>
      <div class="foot">
        ${c.sending !== null
          ? html`<span class="send">sending to ${m.columns[c.sending].name}…</span>`
          : c.blocked !== null && col <= 1
            ? html`<span class="blk">blocked by #${c.blocked}</span>`
            : agent
              ? html`<span class="av">${agent.name[0]}</span>${col === 2 || col === 3
                  ? html`<span class="bar"><b style=${`width:${c.progress}%`}></b></span><small>${c.progress}%</small>`
                  : html`<span class="nm">${agent.name}</span>`}`
              : html`<span class="id">#${c.id}</span><span class="ep">${epic.name}</span>`}
      </div>
    </article>`;
}

function Column({ i, col }) {
  const m = meta.value;
  const def = m.columns[i];
  const off = offers.value;
  const o = off ? off.offers[i] : null;
  const hot = hover.value === i;
  const cls = ["col", "c" + i];
  if (o) cls.push(o.state);
  if (hot) cls.push("hot");
  const full = def.limit > 0 && col.count >= def.limit;
  return html`
    <section class=${cls.join(" ")} data-col=${i} aria-label=${def.name}>
      <header>
        <h2>${def.name}</h2>
        <span class=${"count" + (full ? " full" : "")}>${num.format(col.count)}${def.limit ? html`<small>/${def.limit}</small>` : null}</span>
        ${def.limit ? html`<span class="meter" aria-hidden="true">${Array.from({ length: def.limit }, (_, k) => html`<i class=${k < col.count ? "on" : ""}></i>`)}</span>` : null}
      </header>
      <div class="stack">
        ${col.cards.map((c) => html`<${Card} key=${c.id} c=${c} col=${i} />`)}
        ${col.more ? html`<div class="more">+${num.format(col.more)} more</div>` : null}
      </div>
      ${o && o.state !== "here" ? html`
        <div class="verdict" aria-hidden="true"><b>${o.state === "ok" ? "✓" : "✕"}</b><p>${o.text}</p></div>` : null}
    </section>`;
}

// Which cards are in which column, in order: when this has not changed, nothing moved, so there is nothing to animate
// and no reason to measure the board (a progress bar growing moves no card).
let lastLayout = "";

function Board() {
  const s = snap.value;
  const off = offers.value;
  const ref = useRef(null);
  const layout = s.cols.map((c) => c.cards.map((x) => x.id).join(",")).join("|");
  useLayoutEffect(() => {
    if (flipReady && layout === lastLayout) return;
    lastLayout = layout;
    flip(ref.current);
  });
  return html`
    <div class=${"board" + (s.held !== null ? " holding" : "")} ref=${ref} onClick=${onBoardClick}>
      ${s.cols.map((col, i) => html`<${Column} key=${i} i=${i} col=${col} />`)}
      ${off && off.stale ? html`<div class="stale" role="status">${off.stale}</div>` : null}
    </div>`;
}

function Feed() {
  const s = snap.value, m = meta.value;
  return html`
    <aside class="feed" aria-label="Activity">
      <h2>Activity</h2>
      <ol>
        ${s.feed.map((e) => html`
          <li key=${e.n} class=${"t-" + e.tone} style=${`--agent:${e.who >= 0 ? m.agents[e.who].color : "#8793b5"}`}>
            <span class="dot"></span>
            <span class="msg"><b>${e.name}</b> ${e.text}<span class="ref"> #${e.card}</span> <span class="ttl">${e.title}</span></span>
          </li>`)}
      </ol>
    </aside>`;
}

function Cost() {
  const st = stats.value;
  const b = boot.value;
  return html`
    <footer class="cost" aria-label="Cost of each update">
      <span title="Applying the server's reply and serializing the snapshot, inside WebAssembly">ViewModel <b>${ms(st.vm)}</b></span>
      <span title="Decoding and parsing the snapshot in JavaScript">to JS <b>${ms(st.cross)}</b></span>
      <span title="Preact's synchronous render, including the move animations' setup">render <b>${ms(st.render)}</b></span>
      <span class="opt" title="One Rust call that checks the held card against all five columns">drag check <b>${st.offers === null ? "none yet" : ms(st.offers)}</b></span>
      <span class="opt">snapshot <b>${(st.bytes / 1024).toFixed(1)} KB</b></span>
      <span class="opt">${num.format(st.updates)} updates</span>
      <span class="quiet">mean of the last 60 updates, 0 HTTP per update${b.wasmMemory ? ` · ${(b.wasmMemory / 1048576).toFixed(0)} MB wasm memory` : ""}</span>
    </footer>`;
}

function Toasts() {
  return html`
    <div class="toasts">
      ${toasts.value.map((t) => html`<div key=${t.id} class=${"toast " + t.kind} role="status"><b>${t.title}</b>${t.text ? html`<p>${t.text}</p>` : null}</div>`)}
    </div>`;
}

function PickBar() {
  const s = snap.value;
  if (mode.value !== "pick" || s.held === null) return null;
  const card = s.cols.flatMap((c) => c.cards).find((c) => c.id === s.held);
  return html`
    <div class="pickbar" role="status">
      <div><b>Moving #${s.held}</b> ${card ? card.title : ""}<small>Tap a column to move the card there. Green columns take it; red ones show why not. Keys 1 to 5 also work.</small></div>
      <button onClick=${() => cancelHold("cancel button")}>Cancel</button>
    </div>`;
}

function App() {
  const b = boot.value;
  const s = snap.value;
  if (b.error) return html`<div class="boot error"><p>Something failed: ${b.error}</p></div>`;
  if (!s || !meta.value) return html`<div class="boot"><i></i><p>${b.phase}…</p></div>`;
  return html`
    <${Header} />
    <${Roster} />
    <main class="stage">
      <${Board} />
      <${Feed} />
    </main>
    <${Cost} />
    <${PickBar} />
    <${Toasts} />`;
}

render(html`<${App} />`, document.getElementById("app"));
start().catch((e) => { boot.value = { error: String((e && e.message) || e) }; relay.log("start failed", { message: String(e) }); });
