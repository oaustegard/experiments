// The View. Preact draws whatever snapshot the Rust ViewModel last produced and sends gestures back to it; it holds
// no counts and applies no filters. A brush drag, a bar click or a keystroke is one call into WASM, one JSON snapshot
// out, and one render. Edits by other users reach the ViewModel only as what the server worker sent.
import { h, render, options } from "preact";
import { useRef, useLayoutEffect } from "preact/hooks";
import { signal } from "@preact/signals";
import htm from "htm";
import { loadModule, ViewModel, wasmName, STAGE, OWNER, CITY, BRUSH, QUERY, EVERYTHING } from "./vm.js";
import {
  STAGE_COLORS, OWNER_COLORS, PULSE_MS, VIEWS, drawHistogram, drawMap, makeLand, hitCity, valueToX, xToValue,
} from "./charts.js";

const html = htm.bind(h);
// Re-render synchronously, so one update's cost (pass, snapshot, parse, render) can be timed end to end.
options.debounceRendering = (cb) => cb();

const relay = window.relay || { log() {} };
const params = new URLSearchParams(location.search);
const N = Math.min(500000, Math.max(100, Number(params.get("n")) || 91054));
const SEED = Number(params.get("seed")) || 20261219;
const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const num = new Intl.NumberFormat("en-US");
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const kdollar = (v) => "$" + (v >= 1000 ? Math.round(v / 1000) + "k" : v);

const snap = signal(null);
const cost = signal(null);
const boot = signal({ phase: "Loading the ViewModel" });
const ui = signal({ autoplay: false, live: params.get("live") !== "0" });
const rate = signal({ fps: 0, live: false });

let vm = null, meta = null, worker = null, searchEl = null;
const pulses = [];            // recent edits, for the charts to animate: {seq, vis, id, city, bin0, bin1, ...t0}
const registry = new Set();   // canvas charts that redraw themselves while pulses fade
window.__frames = [];

// ---------------------------------------------------------------- the one update path

const brushTimes = [];

function update(change, why) {
  const t0 = performance.now();
  if (change) change();
  const f = vm.frame();
  const t1 = performance.now();
  for (const p of f.snap.pulses) {
    pulses.push({ seq: p[0], vis: p[1], id: p[2], city: p[3], bin0: p[4], bin1: p[5], s0: p[6], s1: p[7], o0: p[8], o1: p[9], t0: t1 });
  }
  prunePulses(t1);
  snap.value = f.snap;
  const t2 = performance.now();
  const c = { ...f.cost, render: t2 - t1, total: t2 - t0, why, at: t0 };
  const fr = window.__frames;
  fr.push(c);
  if (fr.length > 4000) fr.splice(0, 2000);
  if (why === "brush" || why === "autoplay" || why === "sweep") {
    // The frame rate of a continuous brush: the spacing of the last 40 brush updates, ignoring gaps over 250 ms
    // (a pause between two gestures is not a slow frame).
    brushTimes.push(t2);
    if (brushTimes.length > 40) brushTimes.shift();
    let sum = 0, n = 0;
    for (let i = 1; i < brushTimes.length; i++) { const d = brushTimes[i] - brushTimes[i - 1]; if (d < 250) { sum += d; n++; } }
    rate.value = { fps: n >= 6 ? 1000 / (sum / n) : rate.value.fps, live: true };
  } else if (rate.value.live && t2 - (brushTimes[brushTimes.length - 1] || 0) > 1200) {
    rate.value = { fps: rate.value.fps, live: false };
  }
  cost.value = c;
  if (pulses.length) pump();
  return c;
}

function prunePulses(now) {
  while (pulses.length && now - pulses[0].t0 > PULSE_MS) pulses.shift();
}

let pumping = false;
function pump() {
  if (pumping) return;
  pumping = true;
  const loop = (now) => {
    prunePulses(performance.now());
    for (const redraw of registry) redraw();
    if (pulses.length) requestAnimationFrame(loop); else pumping = false;
  };
  requestAnimationFrame(loop);
}

// A gesture can fire faster than the screen refreshes. Keep only the newest target and apply it once per frame.
let pending = null, pendingRaf = 0;
function schedule(change, why) {
  pending = { change, why };
  if (pendingRaf) return;
  pendingRaf = requestAnimationFrame(() => {
    pendingRaf = 0;
    const p = pending;
    pending = null;
    if (p) update(p.change, p.why);
  });
}

// ---------------------------------------------------------------- boot

async function start() {
  const t0 = performance.now();
  const m = await loadModule();
  vm = new ViewModel(m);
  meta = vm.meta();
  window.__vm = vm;
  window.__meta = meta;
  const t1 = performance.now();
  boot.value = { phase: `Asking the server for ${num.format(N)} accounts` };
  relay.log("wasm ready", { ms: Math.round(t1 - t0), wasm: wasmName() });
  worker = new Worker(new URL("./server-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => onServer(e.data, { t0, t1 });
  worker.onerror = (e) => { boot.value = { error: e.message || "worker failed" }; relay.log("worker error", { message: e.message }); };
  worker.postMessage({ type: "init", n: N, seed: SEED, wasm: wasmName() });
}

function onServer(msg, t) {
  if (msg.type === "book") {
    const t2 = performance.now();
    vm.load(msg.bytes);
    const t3 = performance.now();
    const c = update(null, "load");
    const t4 = performance.now();
    const stats = {
      ready: true, n: N, wasm: wasmName(),
      wasmMs: t.t1 - t.t0, serverMs: msg.generateMs + msg.serializeMs, bookBytes: msg.bytes.byteLength, bookGzip: msg.gz,
      loadMs: t3 - t2, firstFrameMs: t4, firstFrameCost: c, wasmMemory: vm.memoryBytes(), heap: vm.heapBytes(),
    };
    boot.value = stats;
    window.__ready = stats;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      stats.firstPaintMs = performance.now();
      relay.log("first frame", { firstFrameMs: Math.round(t4), firstPaintMs: Math.round(stats.firstPaintMs), bytes: c.bytes });
    }));
    relay.log("book loaded", { bookBytes: stats.bookBytes, loadMs: Math.round(stats.loadMs), heap: stats.heap });
    if (ui.value.live) worker.postMessage({ type: "feed", on: true });
    if (!REDUCED && params.get("autoplay") !== "0") startAutoplay();
  } else if (msg.type === "edit") {
    vm.apply(msg.json);
    update(null, "delta");
  } else if (msg.type === "error") {
    boot.value = { error: msg.message };
    relay.log("server error", { message: msg.message });
  }
}

// ---------------------------------------------------------------- autoplay: a brush that sweeps by itself

const auto = { on: false, raf: 0, t0: 0, k: -1 };

function autoplayStep(now) {
  if (!auto.on) return;
  const t = (now - auto.t0) / 1000;
  const ph = (t / 9) * 2 * Math.PI;
  const centre = 250000 + 228000 * Math.sin(ph - Math.PI / 2);
  const w = 84000 + 46000 * Math.sin(ph * 2.3 + 1);
  const lo = Math.max(0, Math.round((centre - w / 2) / 1000) * 1000);
  const hi = Math.min(500000, lo + Math.round(w / 1000) * 1000);
  // Every few seconds another chart joins in, so the page shows the others answering, not only the histogram.
  const k = Math.floor(t / 4.5) % 4;
  update(() => {
    if (k !== auto.k) {
      auto.k = k;
      vm.clear(STAGE); vm.clear(OWNER); vm.clear(CITY);
      if (k === 1) vm.only(STAGE, 4);
      if (k === 2) vm.only(OWNER, 5);
      if (k === 3) { vm.only(CITY, 0); vm.toggle(CITY, 1); vm.toggle(CITY, 28); vm.toggle(CITY, 29); vm.toggle(CITY, 9); vm.toggle(CITY, 12); vm.toggle(CITY, 13); }
    }
    vm.setBrush(lo, hi);
  }, "autoplay");
  auto.raf = requestAnimationFrame(autoplayStep);
}

function startAutoplay() {
  if (auto.on || !vm) return;
  auto.on = true;
  auto.k = -1;
  auto.t0 = performance.now();
  if (searchEl) searchEl.value = "";
  ui.value = { ...ui.value, autoplay: true };
  update(() => vm.clear(EVERYTHING), "autoplay");
  auto.raf = requestAnimationFrame(autoplayStep);
}

function stopAutoplay() {
  if (!auto.on) return;
  auto.on = false;
  cancelAnimationFrame(auto.raf);
  ui.value = { ...ui.value, autoplay: false };
  // The brush stays where it stopped; the chart filters autoplay added are its own and go with it.
  if (auto.k > 0) update(() => { vm.clear(STAGE); vm.clear(OWNER); vm.clear(CITY); }, "autoplay");
}

// Touching a chart or the search box takes over from autoplay.
document.addEventListener("pointerdown", (e) => { if (auto.on && e.target.closest && e.target.closest(".interactive")) stopAutoplay(); }, true);
document.addEventListener("keydown", (e) => { if (auto.on && e.target.closest && e.target.closest(".interactive")) stopAutoplay(); }, true);

// The bench drives these.
window.__brush = (lo, hi) => update(() => vm.setBrush(lo, hi), "brush");
window.__autoplay = (on) => (on ? startAutoplay() : stopAutoplay());
window.__snap = () => snap.value;
window.__clear = (kind) => update(() => vm.clear(kind), "reset");
window.__live = (on) => setLive(on);
window.__sweep = (ms, width = 110000) => new Promise((resolve) => {
  stopAutoplay();
  const frames = [];
  const t0 = performance.now();
  const step = (now) => {
    const t = now - t0;
    if (t >= ms) { resolve({ ms, frames }); return; }
    // two passes left to right and back, so the window crosses the whole chart twice in `ms`
    const u = (t / ms) * 4, tri = u % 2 < 1 ? u % 1 : 1 - (u % 1);
    const lo = Math.round(((500000 - width) * tri) / 1000) * 1000;
    const c = update(() => vm.setBrush(lo, lo + width), "sweep");
    frames.push({ raf: now, lo, vm: c.vm, bytes: c.bytes, cross: c.decode + c.parse, serialize: c.serialize, render: c.render, total: c.total });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

function setLive(on) {
  ui.value = { ...ui.value, live: on };
  worker.postMessage({ type: "feed", on });
}

// ---------------------------------------------------------------- canvas hook

function useCanvasChart({ pad, view, draw, onInit }) {
  const wrap = useRef(null), cv = useRef(null), g = useRef({ W: 0, H: 0, dpr: 1, s: null, land: null, hover: -1, hot: null });
  useLayoutEffect(() => {
    const st = g.current;
    const measure = () => {
      const r = wrap.current.getBoundingClientRect();
      const W = Math.round(r.width), H = Math.round(r.height), dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!W || !H || (W === st.W && H === st.H && dpr === st.dpr)) return false;
      Object.assign(st, { W, H, dpr });
      cv.current.width = Math.round(W * dpr);
      cv.current.height = Math.round(H * dpr);
      if (view) st.land = makeLand(W, H, dpr, view);
      return true;
    };
    st.redraw = () => {
      if (!st.W || !st.s) return;
      const ctx = cv.current.getContext("2d");
      draw(ctx, st);
    };
    const ro = new ResizeObserver(() => { if (measure()) st.redraw(); });
    ro.observe(wrap.current);
    measure();
    registry.add(st.redraw);
    if (onInit) onInit(st, cv.current);
    return () => { ro.disconnect(); registry.delete(st.redraw); };
  }, []);
  return { wrap, cv, g };
}

// ---------------------------------------------------------------- components

function Header() {
  const u = ui.value;
  return html`
    <header class="top">
      <div class="brand">
        <h1>Cross<span>filter</span></h1>
        <p>Linked charts over 91,054 made-up sales accounts. Drag or click in any chart and Rust recounts the others.</p>
      </div>
      <${Hud} />
      <div class="actions">
        <button class=${"btn" + (u.autoplay ? " on" : "")} data-keep onClick=${() => (u.autoplay ? stopAutoplay() : startAutoplay())} aria-pressed=${u.autoplay}>
          <i class="ic">${u.autoplay ? "❚❚" : "▶"}</i> Autoplay</button>
        <button class=${"btn" + (u.live ? " on" : "")} onClick=${() => setLive(!u.live)} aria-pressed=${u.live}>
          <i class=${"dot" + (u.live ? " live" : "")}></i> Live edits</button>
        <button class="btn quiet" onClick=${() => { stopAutoplay(); if (searchEl) searchEl.value = ""; update(() => vm.clear(EVERYTHING), "reset"); }}>Reset</button>
      </div>
    </header>`;
}

// performance.now() ticks in 0.1 ms steps in a page that is not cross-origin isolated, so anything below that is "<0.1".
const ms = (x) => (x < 0.1 ? "<0.1" : x < 0.995 ? x.toFixed(2) : x.toFixed(1)) + " ms";

function Hud() {
  const c = cost.value, r = rate.value, b = boot.value;
  if (!c || !b.ready) return html`<div class="hud"><span class="pill">starting…</span></div>`;
  return html`
    <div class="hud" role="status" aria-live="off">
      <span class="pill" title="vm_refresh: the one pass over 91,054 rows that counts every chart">ViewModel <b>${c.ran ? ms(c.vm) : "idle"}</b></span>
      <span class="pill" title="The snapshot handed from Rust to JavaScript: its size, and the time for vm_snapshot in Rust plus TextDecoder and JSON.parse in JS"><b>${(c.bytes / 1000).toFixed(1)} KB</b> in <b>${ms(c.serialize + c.decode + c.parse)}</b></span>
      <span class="pill" title="Preact render plus the canvas charts, synchronous">render <b>${ms(c.render)}</b></span>
      <span class=${"pill fps" + (r.live ? " hot" : "")} title="Updates rendered per second while a brush moves"><b>${r.fps ? Math.round(r.fps) : "–"}</b> fps${r.live ? "" : r.fps ? " last brush" : ""}</span>
    </div>`;
}

function Kpis({ s }) {
  const winRate = s.won_n + s.lost_n ? Math.round((100 * s.won_n) / (s.won_n + s.lost_n)) : null;
  const tile = (label, value, sub, cls) => html`
    <div class=${"kpi " + cls}><span class="kl">${label}</span><b class="kv">${value}</b><span class="ks">${sub}</span></div>`;
  return html`
    <div class="kpis">
      ${tile("Accounts", num.format(s.matched), `of ${num.format(s.total)} · ${((100 * s.matched) / s.total).toFixed(s.matched === s.total ? 0 : 1)}%`, "k1")}
      ${tile("Open pipeline", usd.format(s.open_sum), "Lead to Negotiation", "k2")}
      ${tile("Won", usd.format(s.won_sum), `${num.format(s.won_n)} deals`, "k3")}
      ${tile("Win rate", winRate == null ? "–" : winRate + "%", `${num.format(s.lost_n)} lost`, "k4")}
    </div>`;
}

function Chips({ s }) {
  const chips = [];
  const names = (arr, list) => arr.map((i) => list[i]).join(", ");
  if (s.brush) chips.push(["brush", BRUSH, `Value ${kdollar(s.brush[0])} – ${kdollar(s.brush[1])}`]);
  if (s.sel.stage.length) chips.push(["stage", STAGE, names(s.sel.stage, meta.stages)]);
  if (s.sel.owner.length) chips.push(["owner", OWNER, names(s.sel.owner, meta.owners)]);
  if (s.sel.city.length) chips.push(["city", CITY, s.sel.city.length > 3 ? `${s.sel.city.length} cities` : names(s.sel.city, meta.cities.map((c) => c.n))]);
  if (s.query.trim()) chips.push(["query", QUERY, `“${s.query.trim()}”`]);
  return html`
    <div class="chips" aria-label="Active filters">
      ${chips.length ? null : html`<span class="hint">No filters yet. <span class="wide">Drag the histogram, tap a bar or a dot, or type in the search.</span><span class="narrow">Drag the histogram or tap a bar.</span></span>`}
      ${chips.map(([key, kind, text]) => html`
        <button class=${"chip " + key} onClick=${() => { stopAutoplay(); if (kind === QUERY && searchEl) searchEl.value = ""; update(() => vm.clear(kind), "chip"); }}>
          ${text} <i>×</i></button>`)}
      ${chips.length > 1 ? html`<button class="chip clear" onClick=${() => { stopAutoplay(); if (searchEl) searchEl.value = ""; update(() => vm.clear(EVERYTHING), "chip"); }}>Clear all</button>` : null}
    </div>`;
}

function Histogram({ s }) {
  const drag = useRef(null);
  const { wrap, cv, g } = useCanvasChart({
    draw: (ctx, st) => {
      ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
      drawHistogram(ctx, st.W, st.H, st.s, meta, pulses, performance.now(), st);
    },
  });
  g.current.s = s;
  useLayoutEffect(() => { g.current.redraw(); });

  const xOf = (e) => e.clientX - cv.current.getBoundingClientRect().left;
  const vOf = (e) => Math.round(xToValue(xOf(e), g.current.W, meta.vmax) / 1000) * 1000;
  const MIN = 6000;

  const onDown = (e) => {
    const st = g.current, br = st.s.brush, x = xOf(e);
    const slop = e.pointerType === "touch" ? 26 : 12;
    let mode = null, grab = 0;
    if (br) {
      const xl = valueToX(br[0], st.W, meta.vmax), xh = valueToX(br[1], st.W, meta.vmax);
      if (Math.abs(x - xl) <= slop && Math.abs(x - xl) <= Math.abs(x - xh)) mode = "lo";
      else if (Math.abs(x - xh) <= slop) mode = "hi";
      else if (x > xl && x < xh) { mode = "move"; grab = vOf(e) - br[0]; }
    }
    drag.current = { mode: mode || "new", anchor: vOf(e), grab, startX: x, moved: false, id: e.pointerId };
    try { cv.current.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic pointer has nothing to capture */ }
    st.hot = mode === "lo" || mode === "hi" ? mode : null;
    e.preventDefault();
  };
  const onMove = (e) => {
    const d = drag.current, st = g.current;
    if (!d) {
      // cursor feedback
      const br = st.s.brush;
      let c = "crosshair";
      if (br) {
        const x = xOf(e), xl = valueToX(br[0], st.W, meta.vmax), xh = valueToX(br[1], st.W, meta.vmax);
        if (Math.abs(x - xl) <= 10 || Math.abs(x - xh) <= 10) c = "ew-resize"; else if (x > xl && x < xh) c = "grab";
      }
      cv.current.style.cursor = c;
      return;
    }
    if (Math.abs(xOf(e) - d.startX) > 3) d.moved = true;
    if (!d.moved) return;
    const v = vOf(e), br = st.s.brush || [0, meta.vmax];
    let lo, hi;
    if (d.mode === "new") { lo = Math.min(d.anchor, v); hi = Math.max(d.anchor, v); if (hi - lo < MIN) hi = Math.min(meta.vmax, lo + MIN); }
    else if (d.mode === "lo") { lo = Math.min(v, br[1] - MIN); hi = br[1]; }
    else if (d.mode === "hi") { lo = br[0]; hi = Math.max(v, br[0] + MIN); }
    else { const w = br[1] - br[0]; lo = Math.max(0, Math.min(meta.vmax - w, v - d.grab)); hi = lo + w; }
    lo = Math.max(0, lo); hi = Math.min(meta.vmax, hi);
    schedule(() => vm.setBrush(lo, hi), "brush");
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    g.current.hot = null;
    if (d && !d.moved && d.mode === "new") update(() => vm.clear(BRUSH), "brush");   // a tap on empty chart clears the brush
    else g.current.redraw();
  };
  return html`
    <div class="histo interactive" ref=${wrap}>
      <canvas ref=${cv} role="img" aria-label="Histogram of account value. Drag to brush a range." onPointerDown=${onDown} onPointerMove=${onMove}
        onPointerUp=${onUp} onPointerCancel=${onUp}></canvas>
    </div>`;
}

function Bars({ s, kind, title, names, counts, base, colors, sel }) {
  const max = Math.max(1, ...base) * 1.04;
  const recent = pulses.filter((p) => p.vis & (kind === STAGE ? 2 : 4));
  const total = counts.reduce((a, b) => a + b, 0);
  return html`
    <section class="card bars">
      <h2>${title}<small>${num.format(total)}</small></h2>
      <div class="rows">
        ${names.map((name, i) => {
          const on = sel.includes(i), color = colors[i % colors.length];
          const hit = recent.filter((p) => (kind === STAGE ? p.s0 === i || p.s1 === i : p.o0 === i || p.o1 === i));
          return html`
            <button class=${"bar interactive" + (on ? " on" : "") + (sel.length && !on ? " off" : "")} style=${`--c:${color}`}
              onClick=${() => update(() => vm.toggle(kind, i), "toggle")} aria-pressed=${on}>
              <span class="bl">${name}</span>
              <span class="track">
                <i class="ghost" style=${`width:${(100 * base[i]) / max}%`}></i>
                <i class="fill" style=${`width:${(100 * counts[i]) / max}%`}></i>
                ${hit.map((p) => html`<i key=${p.seq} class=${"spark " + ((kind === STAGE ? p.s1 : p.o1) === i ? "in" : "out")}></i>`)}
              </span>
              <span class="bn">${num.format(counts[i])}</span>
            </button>`;
        })}
      </div>
    </section>`;
}

function MapView({ s, name, labelAll }) {
  const view = VIEWS[name];
  const { wrap, cv, g } = useCanvasChart({
    view,
    draw: (ctx, st) => drawMap(ctx, st.W, st.H, st.dpr, view, st.land, st.s, meta, pulses, performance.now(), st),
  });
  const st = g.current;
  st.s = s;
  st.labelAll = labelAll && st.W > 300;
  useLayoutEffect(() => { g.current.redraw(); });
  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const onMove = (e) => {
    if (e.pointerType !== "mouse") return;
    const [x, y] = at(e), hit = hitCity(view, st.W, st.H, st.s, meta, x, y, 10);
    if (hit !== st.hover) { st.hover = hit; cv.current.style.cursor = hit >= 0 ? "pointer" : "default"; st.redraw(); }
  };
  const onLeave = () => { if (st.hover !== -1) { st.hover = -1; st.redraw(); } };
  const onClick = (e) => {
    const [x, y] = at(e), hit = hitCity(view, st.W, st.H, st.s, meta, x, y, e.pointerType === "mouse" ? 10 : 18);
    if (hit >= 0) update(() => vm.toggle(CITY, hit), "city");
  };
  return html`
    <div class=${"map interactive " + name} ref=${wrap}>
      <canvas ref=${cv} role="img" aria-label=${name === "europe" ? "Map of the European cities, sized by account count" : "World map of the 32 cities, sized by account count"}
        onPointerMove=${onMove} onPointerLeave=${onLeave} onClick=${onClick}></canvas>
      <span class="maplabel">${name === "europe" ? "Europe, enlarged" : "32 cities"}</span>
    </div>`;
}

function MapCard({ s }) {
  const sel = s.sel.city.length;
  return html`
    <section class="card mapcard">
      <h2>Accounts by city<small>${sel ? `${sel} selected` : html`size: accounts<span class="wide"> · colour: more or fewer of its accounts pass the filters than overall</span>`}</small></h2>
      <div class="maps">
        <${MapView} s=${s} name="world" />
        <${MapView} s=${s} name="europe" labelAll=${true} />
      </div>
    </section>`;
}

function Search({ s }) {
  return html`
    <section class="card search">
      <label class="find interactive">
        <span class="sr">Search name, company or city</span>
        <input type="search" ref=${(el) => { searchEl = el; }} placeholder="Search name, company or city" autocomplete="off" spellcheck="false"
          onInput=${(e) => update(() => vm.setQuery(e.currentTarget.value), "query")} />
        <small>${s.query.trim() ? `${num.format(s.query_hits)} match` : "all rows"}</small>
      </label>
      <h2>Top matches by value<small>${num.format(s.matched)} accounts</small></h2>
      <div class="table" role="table">
        ${s.top.map((r) => {
          const hot = pulses.some((p) => p.id === r[0]);
          return html`
            <div class=${"tr" + (hot ? " hot" : "")} role="row">
              <span class="who"><b>${r[1]}</b><small>${r[2]} · ${meta.cities[r[3]].n}</small></span>
              <span class="st" style=${`--c:${STAGE_COLORS[r[5]]}`}><i></i>${meta.stages[r[5]]}</span>
              <span class="val">${usd0.format(r[6])}</span>
            </div>`;
        })}
        ${s.top.length === 0 ? html`<p class="empty">Nothing passes every filter.</p>` : null}
      </div>
    </section>`;
}

function FeedCard({ s }) {
  const b = boot.value;
  return html`
    <section class="card feed">
      <h2>Edits by other users<small>${num.format(s.deltas)} so far</small></h2>
      <ul>
        ${s.feed.slice(0, 5).map((f) => {
          const [seq, , name, city, kind, by, v0, v1, st0, st1] = f;
          const what = kind === 4 ? `${kdollar(v0)} → ${kdollar(v1)}` : kind === 5 ? `to ${meta.owners[by]}` : kind <= 3 ? `→ ${meta.stages[st1]}` : "";
          return html`<li key=${seq}><b>${meta.owners[by]}</b> ${meta.kinds[kind]} ${name} <small>${meta.cities[city].n}</small><em>${what}</em></li>`;
        })}
        ${s.feed.length === 0 ? html`<li class="quiet">${ui.value.live ? "Waiting for the first edit…" : "Live edits are off."}</li>` : null}
      </ul>
    </section>`;
}

function App() {
  const b = boot.value, s = snap.value;
  if (b.error) return html`<div class="boot error"><p>Something failed: ${b.error}</p></div>`;
  if (!s) return html`<div class="boot"><div class="spin"></div><p>${b.phase}…</p></div>`;
  return html`
    <${Header} />
    <main class="layout">
      <div class="col main">
        <${Kpis} s=${s} />
        <${Chips} s=${s} />
        <section class="card histocard">
          <h2>Account value<small>stacked by stage<span class="wide"> · drag to filter the other charts</span></small></h2>
          <${Histogram} s=${s} />
        </section>
        <${MapCard} s=${s} />
      </div>
      <div class="col side">
        <div class="pair">
          <${Bars} s=${s} kind=${STAGE} title="Stage" names=${meta.stages} counts=${s.stage} base=${s.stage_base} colors=${STAGE_COLORS} sel=${s.sel.stage} />
          <${Bars} s=${s} kind=${OWNER} title="Owner" names=${meta.owners} counts=${s.owner} base=${s.owner_base} colors=${OWNER_COLORS} sel=${s.sel.owner} />
        </div>
        <${Search} s=${s} />
        <${FeedCard} s=${s} />
      </div>
    </main>
    <${Foot} />`;
}

function Foot() {
  const b = boot.value;
  if (!b.ready) return null;
  return html`
    <footer class="foot">
      ${b.wasm === "vm-simd.wasm" ? "SIMD build" : "build without SIMD"} · ${num.format(b.n)} rows in ${(b.heap.live / 1048576).toFixed(0)} MB of Rust heap · loaded once from the worker
      (${(b.bookBytes / 1e6).toFixed(1)} MB, ${(b.bookGzip / 1e6).toFixed(1)} MB gzipped) · no network request per update ·
      <a href="https://github.com/oaustegard/experiments/blob/main/wasm-viewmodel-preact/RESULTS.md">write-up</a>
    </footer>`;
}

render(html`<${App} />`, document.getElementById("app"));
start().catch((e) => { boot.value = { error: String(e && e.message || e) }; relay.log("start failed", { message: String(e && e.stack || e) }); });
