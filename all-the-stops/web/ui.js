// The page's controls: title, recital caption, drawknobs, keyboard. Nothing here makes sound or draws the church;
// everything the visitor does goes out through `handlers`, and the recital comes back in through the returned methods.
import { STOPS, DIV_NAME, RANGE } from "./stops.js";

const PED = 0, HW = 1, OW = 2, ORDER = [HW, OW, PED];
const SHY = "\u00AD";
// Where a long name may be divided when the porcelain is small.
const BREAKS = { Principalbass: [9], Superoctava: [5], Sesquialtera: [6], Quintadena: [6], Octavbass: [5], Choralbass: [6], Zimbelstern: [6], Krummhorn: [5], Gemshorn: [4], Rohrflöte: [4] };
const REEDS = new Set(["trumpet", "krummhorn", "posaune"]);   // engraved in red, as organ builders do
const isSharp = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clock = (sec) => {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};

// Computer keys by position, in semitones above the chosen C: the lower two rows, then the upper two an octave higher.
const CODES = {};
"KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM Comma KeyL Period Semicolon Slash".split(" ").forEach((c, i) => (CODES[c] = i));
"KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI Digit9 KeyO Digit0 KeyP BracketLeft Equal BracketRight".split(" ").forEach((c, i) => (CODES[c] = 12 + i));
const CAP = { Comma: ",", Period: ".", Semicolon: ";", Slash: "/", BracketLeft: "[", BracketRight: "]", Equal: "=" };
const capOf = (c) => CAP[c] ?? c.replace(/^(Key|Digit)/, "").toLowerCase();

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.filter((k) => k != null));
  return e;
}

function engraved(name) {
  const at = BREAKS[name];
  return at ? name.slice(0, at[0]) + SHY + name.slice(at[0]) : name;
}
function footage(feet) {                                     // the face has no 2⅔ glyph, so the fraction is set from figures
  const s = h("span", { class: "feet" });
  if (feet.includes("⅔")) s.append("2", h("span", { class: "frac" }, "2⁄3"), "′");
  else s.append(feet);
  return s;
}
const spokenFeet = (f) => (f.endsWith("′") ? f.slice(0, -1).replace("2⅔", "2 2/3") + " foot" : f === "" ? "" : { II: "2 ranks", III: "3 ranks", IV: "4 ranks" }[f] ?? f);

export function mountUI(root, handlers = {}) {
  const call = (name, ...a) => handlers[name]?.(...a);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let mode = "title", isReady = false, failed = false;

  // ---------------------------------------------------------------- title
  const choice = (cls, label, note, go) => {
    const b = h("button", { class: `choice knob ${cls}`, type: "button", disabled: true, onclick: () => { b.classList.add("out"); go(); } },
      h("span", { class: "turning" }, h("span", { class: "head" }, h("span", { class: "face" }, h("span", { class: "name" }, label)))),
      h("span", { class: "note" }, note));
    return b;
  };
  const choices = [
    choice("first", "Hear the recital", "Two preludes by Bach for the turn of the year. 6 minutes.", () => call("onRecital", "now")),
    choice("", "Wait for midnight", "The old year’s prelude is timed to end just before your midnight. The bell strikes twelve, and the stops come out.", () => call("onRecital", "midnight")),
    choice("", "Play it yourself", "Two keyboards, a pedal and every stop, under your fingers.", () => { api.setMode("play"); call("onPlay"); call("onDivision", div); }),
  ];
  const loadText = h("p", { class: "load-text" }, "Building the organ");
  const loadBar = h("span", { class: "load-bar", role: "progressbar", "aria-label": "Loading", "aria-valuemin": 0, "aria-valuemax": 100 }, h("i"));
  const loading = h("div", { class: "loading" }, loadBar, loadText);
  const failText = h("p", { class: "fail", role: "alert", hidden: true });
  const title = h("main", { class: "title" },
    h("div", { class: "words" },
      h("h1", {}, "All the Stops"),
      h("p", { class: "lead" }, "A pipe organ of 1,368 pipes in a stone church. Every pipe is synthesized separately, and the church is traced twice, once for the light and once for the sound."),
      loading, failText),
    h("div", { class: "choices" }, ...choices),
    h("footer", { id: "credits", html: `Score typeset by Gérard Gréco and Urs Metzger for <a href="https://www.mutopiaproject.org/">Mutopia</a>, <a href="https://creativecommons.org/licenses/by-sa/2.5/">CC BY-SA 2.5</a> and <a href="https://creativecommons.org/licenses/by-sa/3.0/">3.0</a>, edited.` }));

  // ---------------------------------------------------------------- bar: camera, seat, end
  const shot = h("select", { "aria-label": "Camera", onchange: () => { call("onShot", shot.value); shot.blur(); } }, h("option", { value: "auto" }, "Moving camera"));
  const seats = ["nave", "bench"].map((id) => h("button", { type: "button", "aria-pressed": String(id === "nave"), onclick: () => { setSeat(id); call("onSeat", id); } }, id === "nave" ? "Nave" : "Bench"));
  const setSeat = (id) => seats.forEach((b, i) => b.setAttribute("aria-pressed", String((i === 0) === (id === "nave"))));
  const endBtn = h("button", { type: "button", class: "end", onclick: () => { api.setMode("title"); call("onEnd"); } }, "End");
  const bar = h("div", { class: "bar chrome" }, h("span", { class: "select" }, shot), h("div", { class: "seat", role: "group", "aria-label": "Where you sit" }, ...seats), endBtn);

  // ---------------------------------------------------------------- recital
  const nowTitle = h("p", { class: "now-title", lang: "de" }), nowEnglish = h("p", { class: "now-english" }), nowOpus = h("p", { class: "now-opus" });
  const now = h("div", { class: "now", "aria-live": "polite" }, nowTitle, nowEnglish, nowOpus);
  const left = h("span", { class: "left" }), line = h("i");
  const progress = h("div", { class: "progress chrome" }, left, h("span", { class: "line" }, line));

  // ---------------------------------------------------------------- waiting
  const digits = h("p", { class: "digits", role: "timer" }), eve = new Date().getMonth() === 11 && new Date().getDate() === 31;
  const waiting = h("div", { class: "waiting" },
    h("p", { class: "until" }, eve ? "The old year ends in" : "Midnight in"), digits,
    h("p", { class: "what" }, "The prelude begins by itself and ends just before midnight. Leave this page open, with the sound on."));

  // ---------------------------------------------------------------- stops
  const on = {}, knobs = {};
  const knob = (s) => {
    on[s.id] = false;
    const ranks = spokenFeet(s.feet);
    return (knobs[s.id] = h("button", { class: "knob" + (REEDS.has(s.family) ? " reed" : ""), type: "button", "aria-pressed": "false", "aria-label": s.name + (ranks ? ", " + ranks : ""), "data-id": s.id,
      onclick: () => { show(s.id, !on[s.id]); call("onStop", s.id, on[s.id]); } },
      h("span", { class: "turning" }, h("span", { class: "head" }, h("span", { class: "face" }, h("span", { class: s.name.length > 9 ? "name long" : "name", lang: "de" }, engraved(s.name)), s.feet ? footage(s.feet) : null)))));
  };
  let full = false, sweep = 0;
  function show(id, v) {
    if (!knobs[id]) return;
    on[id] = !!v;
    knobs[id].setAttribute("aria-pressed", String(!!v));
    const n = STOPS.reduce((c, s) => c + on[s.id], 0);
    if (!sweep) setFull(n === STOPS.length ? true : n === 0 ? false : full);
  }
  const allName = h("span", { class: "name" }, "Pull out all the stops");
  const all = h("button", { class: "knob all", type: "button", onclick: () => {
    const want = !full, run = ++sweepId;
    setFull(want); call("onAllStops", want);
    sweep = 1;
    const list = ORDER.flatMap((d) => STOPS.filter((s) => s.div === d));
    list.forEach((s, i) => setTimeout(() => { if (run !== sweepId) return; if (i === list.length - 1) sweep = 0; show(s.id, want); }, reduced.matches ? 0 : i * 32));
  } }, h("span", { class: "turning" }, h("span", { class: "head" }, h("span", { class: "face" }, allName))));
  let sweepId = 0;
  function setFull(v) { full = v; all.classList.toggle("out", v); allName.textContent = v ? "Push them all in" : "Pull out all the stops"; }
  const group = (d) => h("section", { class: "group", "data-div": d, "aria-label": DIV_NAME[d] + " stops" }, h("h2", { lang: "de" }, DIV_NAME[d]), h("div", { class: "knobs" }, ...STOPS.filter((s) => s.div === d).map(knob)));

  // ---------------------------------------------------------------- keyboard
  let div = HW, base = 48, first = 0, count = 15;            // base: midi of the computer keyboard's lowest C
  const keysEl = h("div", { class: "keys", role: "group", "aria-label": "Keyboard" });
  const tabs = ORDER.map((d) => h("button", { type: "button", lang: "de", "aria-pressed": String(d === div), onclick: () => { chooseDiv(d); call("onDivision", d); } }, DIV_NAME[d]));
  const down = h("button", { type: "button", class: "shift", "aria-label": "One octave lower", onclick: () => shift(-1) }, "Lower");
  const up = h("button", { type: "button", class: "shift", "aria-label": "One octave higher", onclick: () => shift(1) }, "Higher");
  const midiBtn = h("button", { type: "button", class: "midi", hidden: !navigator.requestMIDIAccess, onclick: startMidi }, "MIDI");
  const play = h("div", { class: "play" },
    h("div", { class: "jamb jamb-l" }, group(HW), group(PED)),
    h("div", { class: "jamb jamb-r" }, group(OW), h("div", { class: "pull" }, all)),
    h("div", { class: "console" }, h("div", { class: "rail" }, h("div", { class: "tabs", role: "group", "aria-label": "Which keyboard you play" }, ...tabs), h("div", { class: "tools" }, midiBtn, down, up)), keysEl));

  const held = new Map();                                    // source ("p3", "kKeyZ", "m0:60") -> {div, midi}
  const sounding = new Map();                                // "div:midi" -> how many sources hold it
  const shown = new Set();                                   // keys the recital holds down
  const keyEls = new Map();
  const paint = (d, m) => { if (d === div) { const e = keyEls.get(m); e?.classList.toggle("down", sounding.has(d + ":" + m) || shown.has(d + ":" + m)); } };
  function press(src, d, m) {
    const was = held.get(src);
    if (was && was.div === d && was.midi === m) return;
    if (was) release(src);
    if (m < RANGE[d][0] || m > RANGE[d][1]) return;
    held.set(src, { div: d, midi: m });
    const k = d + ":" + m, n = (sounding.get(k) ?? 0) + 1;
    sounding.set(k, n);
    if (n === 1) { call("onKey", d, m, true); paint(d, m); silentHint(d); }
  }
  function release(src) {
    const was = held.get(src);
    if (!was) return;
    held.delete(src);
    const k = was.div + ":" + was.midi, n = sounding.get(k) - 1;
    if (n > 0) return void sounding.set(k, n);
    sounding.delete(k);
    call("onKey", was.div, was.midi, false);
    paint(was.div, was.midi);
  }
  const releaseAll = () => { pointers.clear(); for (const s of [...held.keys()]) release(s); };
  let hinted = -1e9;
  function silentHint(d) {
    const speaks = (x) => STOPS.some((s) => s.div === x && s.ranks.length && on[s.id]);
    if (speaks(d) || (d === HW && on.couple && speaks(OW)) || performance.now() - hinted < 8000) return;
    hinted = performance.now();
    api.toast(`No stop is out on the ${DIV_NAME[d]}. Pull one to hear it.`);
  }

  let naturals = [], view = [], unit = 0;
  function layout() {
    if (mode !== "play") return;
    naturals = [];
    for (let m = RANGE[div][0]; m <= RANGE[div][1]; m++) if (!isSharp(m)) naturals.push(m);
    const w = keysEl.clientWidth || 1, phone = w < 560;
    count = phone ? 15 : w / naturals.length >= 30 ? naturals.length : clamp(Math.floor(w / 34), 15, naturals.length);
    first = clamp(Math.max(0, naturals.findIndex((m) => m >= base)), 0, naturals.length - count);
    if (count === naturals.length) first = 0;
    view = naturals.slice(first, first + count);
    unit = Math.min(w / count, 64);
    const x0 = (w - unit * count) / 2, kids = [];
    keyEls.clear();
    const caps = {};
    for (const [c, s] of Object.entries(CODES)) (caps[base + s] ??= []).push(capOf(c));
    const add = (m, x, wide, cls) => {
      const e = h("div", { class: "key " + cls, style: `left:${(x0 + x).toFixed(2)}px;width:${wide.toFixed(2)}px`, "aria-hidden": "true" }, h("b", {}, caps[m]?.at(-1) ?? ""));
      keyEls.set(m, e); kids.push(e);
    };
    view.forEach((m, i) => add(m, i * unit, unit, "natural"));
    view.forEach((m, i) => { if (i < view.length - 1 && isSharp(m + 1)) add(m + 1, (i + 1) * unit - unit * 0.29, unit * 0.58, "sharp"); });
    keysEl.replaceChildren(...kids);
    keysEl.x0 = x0;
    for (const m of keyEls.keys()) paint(div, m);
    const [lo, hi] = RANGE[div];
    down.disabled = base - 12 < lo;
    up.disabled = base + 12 > hi - 11;
  }
  function shift(n) {
    const [lo, hi] = RANGE[div], b = base + 12 * n;
    if (b < lo || b > hi - 11) return;
    releaseAll(); base = b; layout();
  }
  function chooseDiv(d) {
    releaseAll(); div = d;
    base = d === PED ? 36 : Math.max(base, 48);
    tabs.forEach((t, i) => t.setAttribute("aria-pressed", String(ORDER[i] === d)));
    ui.dataset.div = d;
    layout();
  }
  function hit(x, y) {
    const r = keysEl.getBoundingClientRect(), px = x - r.left - keysEl.x0, py = y - r.top;
    if (py < -6 || py > r.height + 30 || px < 0 || px >= unit * view.length) return null;
    const i = Math.floor(px / unit), f = px / unit - i;
    if (py < r.height * 0.6) {
      if (f > 0.71 && i < view.length - 1 && isSharp(view[i] + 1)) return view[i] + 1;
      if (f < 0.29 && i > 0 && isSharp(view[i] - 1)) return view[i] - 1;
    }
    return view[i];
  }
  const pointers = new Set();
  const track = (e) => { const m = hit(e.clientX, e.clientY); m == null ? release("p" + e.pointerId) : press("p" + e.pointerId, div, m); };
  keysEl.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try { keysEl.setPointerCapture(e.pointerId); } catch {}  // a finger that has already lifted cannot be captured
    pointers.add(e.pointerId); track(e);
  });
  keysEl.addEventListener("pointermove", (e) => { if (pointers.has(e.pointerId)) for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) track(c); });
  const lift = (e) => { pointers.delete(e.pointerId); release("p" + e.pointerId); };
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, lift, true);
  keysEl.addEventListener("lostpointercapture", lift);
  for (const t of ["touchstart", "contextmenu", "selectstart", "dragstart"]) keysEl.addEventListener(t, (e) => e.preventDefault(), { passive: false });

  addEventListener("keydown", (e) => {
    wake();
    if (mode !== "play" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
      if (e.target instanceof HTMLSelectElement) return;
      e.preventDefault(); if (!e.repeat) shift(e.code === "ArrowLeft" ? -1 : 1); return;
    }
    if (!(e.code in CODES)) return;
    e.preventDefault();
    if (!e.repeat) press("k" + e.code, div, base + CODES[e.code]);
  });
  addEventListener("keyup", (e) => {
    release("k" + e.code);
    if (e.key === "Meta") for (const s of [...held.keys()]) if (s[0] === "k") release(s);   // macOS sends no keyup while Command is down
  });
  addEventListener("blur", releaseAll);
  addEventListener("pagehide", releaseAll);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(); });

  // ---------------------------------------------------------------- MIDI
  let midi = null;
  async function startMidi() {
    try { midi ??= await navigator.requestMIDIAccess(); }
    catch { return api.toast("The browser did not allow MIDI."); }
    const wire = () => {
      const names = [];
      for (const i of midi.inputs.values()) if (i.state === "connected") { names.push(i.name || "a keyboard"); i.onmidimessage = (e) => onMidi(i.id, e.data); }
      midiBtn.setAttribute("aria-pressed", String(names.length > 0));
      return names;
    };
    midi.onstatechange = (e) => {
      if (e.port.type !== "input") return;
      if (e.port.state === "disconnected") for (const s of [...held.keys()]) if (s.startsWith(`m${e.port.id}:`)) release(s);
      wire();
    };
    const names = wire();
    api.toast(names.length ? `Listening to ${names.join(" and ")}. Channels 1, 2 and 3 play Hauptwerk, Oberwerk and Pedal.` : "No MIDI keyboard found. Connect one and it will be picked up.");
  }
  function onMidi(port, data) {
    const [st, n, v] = data, kind = st & 0xf0, ch = st & 15, src = `m${port}:${ch}:${n}`;
    if (kind === 0x90 && v > 0) { if (mode === "play") press(src, [HW, OW, PED][ch] ?? div, n); }
    else if (kind === 0x80 || kind === 0x90) release(src);
    else if (kind === 0xb0 && (n === 120 || n === 123)) for (const s of [...held.keys()]) if (s.startsWith(`m${port}:${ch}:`)) release(s);
  }

  // ---------------------------------------------------------------- idle, messages, modes
  const toastEl = h("div", { class: "toast", role: "status", "aria-live": "polite" });
  const ui = h("div", { class: "ui", "data-mode": "title", "data-div": HW }, title, waiting, now, progress, play, bar, toastEl);
  root.replaceChildren(ui);

  let idleT = 0, nowT = 0, toastT = 0;
  const canIdle = () => mode === "recital" || mode === "waiting";
  function wake() {
    ui.classList.remove("idle"); clearTimeout(idleT);
    if (canIdle()) idleT = setTimeout(() => { if (CSS.supports("selector(:open)") && shot.matches(":open")) return wake(); ui.classList.add("idle"); }, 3000);
  }
  let mx = -1, my = -1;
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" && e.clientX === mx && e.clientY === my) return; mx = e.clientX; my = e.clientY; wake(); }, { passive: true });
  for (const t of ["pointerdown", "wheel", "touchstart"]) addEventListener(t, wake, { passive: true });
  new ResizeObserver(() => { releaseAll(); layout(); }).observe(keysEl);

  const api = {
    setLoading(f, text) {
      const p = clamp(f || 0, 0, 1);
      loadBar.firstChild.style.transform = `scaleX(${p})`;
      loadBar.setAttribute("aria-valuenow", Math.round(p * 100));
      if (text != null) loadText.textContent = text;
    },
    ready() { isReady = true; if (failed) return; loading.classList.add("done"); choices.forEach((c) => (c.disabled = false)); },
    setStop(id, v) { show(id, v); },
    setKey(d, m, v) { shown[v ? "add" : "delete"](d + ":" + m); paint(d, m); },
    setMode(m) {
      if (m === mode) return;
      releaseAll();
      if (m === "recital" || mode === "recital") { const old = [...shown]; shown.clear(); for (const k of old) paint(...k.split(":").map(Number)); }
      mode = ui.dataset.mode = m;
      choices.forEach((c) => c.classList.remove("out"));
      endBtn.textContent = { recital: "End", waiting: "Stop waiting", play: "Leave" }[m] ?? "End";
      if (m !== "recital") { now.classList.remove("fresh"); clearTimeout(nowT); }
      wake(); layout();
    },
    setNow({ title: t, english, opus, section } = {}) {
      nowTitle.textContent = t ?? ""; nowEnglish.textContent = english ?? ""; nowOpus.textContent = [opus, section].filter(Boolean).join(", ");
      now.classList.toggle("fresh", !!t); clearTimeout(nowT);
      nowT = setTimeout(() => now.classList.remove("fresh"), 9000);
    },
    setProgress(f, sec) {
      line.style.transform = `scaleX(${clamp(f || 0, 0, 1)})`;
      const s = sec == null ? "" : clock(sec) + " left";
      if (left.textContent !== s) left.textContent = s;
    },
    setCountdown(ms) { const s = ms == null ? "" : clock(Math.ceil(ms / 1000)); if (digits.textContent !== s) digits.textContent = s; waiting.classList.toggle("unset", ms == null); },
    setShots(list, current) {
      const all = list.some((s) => s.id === "auto") ? list : [{ id: "auto", label: "Moving camera" }, ...list];
      shot.replaceChildren(...all.map((s) => h("option", { value: s.id }, s.label)));
      shot.value = current ?? "auto";
    },
    setSeat,
    toast(text) { toastEl.textContent = text; toastEl.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("on"), 5000); },
    fail(text) { failed = true; api.setMode("title"); ui.classList.add("failed"); loading.hidden = true; failText.hidden = false; failText.textContent = text; },
    hideChrome(v) { if (v) { clearTimeout(idleT); ui.classList.add("idle"); } else wake(); },
    // Pixels of the picture that the controls cover on each side, so that the camera can centre the organ in the rest.
    insets() {
      const H = innerHeight;
      if (mode === "title") return { top: 0, right: 0, bottom: H - title.querySelector("h1").getBoundingClientRect().top, left: 0 };
      if (mode !== "play") return { top: 0, right: 0, bottom: 0, left: 0 };
      const c = play.querySelector(".console").getBoundingClientRect(), l = play.querySelector(".jamb-l").getBoundingClientRect(), r = play.querySelector(".jamb-r").getBoundingClientRect();
      const wide = getComputedStyle(play).getPropertyValue("--wide").trim() === "1";
      return wide ? { top: 0, right: innerWidth - r.left, bottom: H - c.top, left: l.right } : { top: 0, right: 0, bottom: H - play.querySelector(".rail").getBoundingClientRect().top, left: 0 };
    },
  };
  return api;
}
