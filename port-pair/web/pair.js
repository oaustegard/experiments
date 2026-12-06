/* @title: Port Pair */
/* @description: Connect this Claude or Gemini tab to the other one over a private MessagePort, introduced by a switchboard popup */
/* @domains: claude.ai, gemini.google.com */
(() => {
  "use strict";
  const SB = "https://austegard.com/experiments/port-pair/web/switchboard.html";
  const SB_ORIGIN = new URL(SB).origin;
  const BUILD = "2026-12-06a";

  if (window.__portPair) { window.__portPair.show(); return; }

  /* Open the switchboard first, synchronously, while the bookmark click still counts as a user gesture. */
  const popup = window.open(SB + "?log=1", "port-pair-" + location.host, "popup,width=440,height=600");

  /* Site adapters. Every selector list is tried in order; the first that matches wins and is logged once,
     so a selector that has gone stale shows up in the switchboard log instead of failing silently. */
  const ADAPTERS = {
    "claude.ai": {
      label: "Claude",
      composer: ['div.ProseMirror[contenteditable="true"]', '[contenteditable="true"][role="textbox"]', 'fieldset [contenteditable="true"]'],
      send: ['button[aria-label="Send message"]', 'button[aria-label="Send Message"]', 'fieldset button[type="submit"]'],
      replies: [".font-claude-response", ".font-claude-message", '[data-testid="assistant-message"]'],
      busy: ['[data-is-streaming="true"]', 'button[aria-label="Stop response"]'],
    },
    "gemini.google.com": {
      label: "Gemini",
      composer: ['rich-textarea .ql-editor[contenteditable="true"]', '.ql-editor[contenteditable="true"]', '[contenteditable="true"][role="textbox"]'],
      send: ["button.send-button", 'button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
      replies: ["model-response message-content", "model-response .model-response-text", "model-response"],
      busy: ['button[aria-label="Stop response"]', "button.stop", ".stop-icon"],
    },
  };
  /* Test pages run on localhost:<port>; they declare which real site they imitate. */
  const siteKey = ADAPTERS[location.hostname] ? location.hostname : (document.documentElement.dataset.ppSite || "");
  const A = ADAPTERS[siteKey] || null;
  const me = A ? A.label : location.hostname;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const seen = new Set();
  function pick(kind, all) {
    for (const sel of (A && A[kind]) || []) {
      const found = all ? [...document.querySelectorAll(sel)] : document.querySelector(sel);
      if (all ? found.length : found) {
        if (!seen.has(kind + sel)) { seen.add(kind + sel); log("info", `${kind} selector: ${sel}`); }
        return found;
      }
    }
    return all ? [] : null;
  }
  function lastReply() {
    const els = pick("replies", true);
    const outer = els.filter((e) => !els.some((o) => o !== e && o.contains(e)));
    const el = outer[outer.length - 1];
    return { count: outer.length, text: el ? el.innerText.trim() : "" };
  }

  /* ---------- state, log ---------- */
  const S = { linked: false, peer: null, peerHost: "", lastPong: 0, rtt: 0, auto: false, turns: 3, running: false, stopped: false };
  let link = null, peerPort = null, ui = null;
  const pending = [];
  function log(level, msg, attrs) {
    (console[level] || console.log).call(console, "[port-pair]", msg, attrs || "");
    const rec = { t: "log", level, msg: String(msg), attrs: attrs || null };
    if (link) link.postMessage(rec); else if (pending.length < 200) pending.push(rec);
    if (ui) ui.line(level, msg);
  }

  /* ---------- composer automation ---------- */
  async function insert(text) {
    const ed = pick("composer");
    if (!ed) throw new Error("composer not found");
    ed.focus();
    const sel = getSelection(), r = document.createRange();
    r.selectNodeContents(ed); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
    const probe = norm(text).slice(0, 40);
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const handled = !ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    for (let i = 0; i < (handled ? 10 : 2); i++) {
      await sleep(100);
      if (norm(ed.innerText).includes(probe)) return "paste";
    }
    /* The editor took the paste but the text is not in the box: claude.ai turns a long paste into an attachment. */
    if (handled) return "paste (not visible in the box, likely attached)";
    document.execCommand("insertText", false, text);
    await sleep(150);
    if (norm(ed.innerText).includes(probe)) return "insertText";
    throw new Error("could not put text into the composer");
  }
  async function submit() {
    for (let i = 0; i < 150; i++) {
      const b = pick("send");
      if (b && !b.disabled && b.getAttribute("aria-disabled") !== "true") { b.click(); return "click"; }
      await sleep(100);
    }
    const ed = pick("composer");
    if (!ed) throw new Error("no send button and no composer");
    ed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    return "enter key";
  }
  async function awaitReply(before) {
    const t0 = Date.now();
    let last = "", stableSince = 0;
    while (Date.now() - t0 < 240000) {
      await sleep(500);
      if (S.stopped) throw new Error("stopped");
      const now = lastReply();
      if (!(now.count > before.count || (now.text && now.text !== before.text))) continue;
      if (now.text !== last) { last = now.text; stableSince = Date.now(); continue; }
      if (now.text && !pick("busy") && Date.now() - stableSince >= 2000) return now.text;
    }
    throw new Error("no finished reply after 240 s");
  }

  /* ---------- peer protocol ---------- */
  function send(msg) {
    if (!peerPort) { log("warn", "no peer yet"); return false; }
    peerPort.postMessage(msg);
    return true;
  }
  function relayLast() {
    const { text } = lastReply();
    if (!text) { log("warn", "no reply on this page to send"); return; }
    S.stopped = false;
    const left = S.auto ? S.turns : 0;
    if (send({ t: "relay", text, from: me, left })) log("info", `sent last reply (${text.length} chars, ${left} hops left)`);
  }
  async function onRelay(m) {
    const body = `${m.from} said:\n\n${m.text}`;
    try {
      const how = await insert(body);
      log("info", `inserted ${body.length} chars from ${m.from} via ${how}`);
      if (!S.auto || S.stopped) { if (ui) ui.flash(`${m.from}'s reply is in the box. Review it and send.`); return; }
      S.running = true; render();
      const before = lastReply();
      log("info", `submitted via ${await submit()}`);
      const reply = await awaitReply(before);
      log("info", `reply finished (${reply.length} chars)`);
      if (m.left > 0 && !S.stopped) send({ t: "relay", text: reply, from: me, left: m.left - 1 });
      else log("info", "auto loop finished");
    } catch (e) {
      log("error", "relay failed: " + e.message);
    } finally { S.running = false; render(); }
  }
  function onPeer(port, host) {
    if (peerPort) try { peerPort.close(); } catch (e) {}
    peerPort = port; S.peerHost = host; S.peer = null; S.lastPong = Date.now();
    port.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.t === "hi") { S.peer = m.label || m.host; log("info", `paired with ${S.peer} (${m.host})`); }
      else if (m.t === "ping") port.postMessage({ t: "pong", at: m.at });
      else if (m.t === "pong") { S.lastPong = Date.now(); S.rtt = Math.round(performance.now() - m.at); }
      else if (m.t === "chat") { log("info", `${S.peer || "peer"}: ${m.text}`); if (ui) ui.flash(`${S.peer || "peer"}: ${m.text}`); }
      else if (m.t === "relay") onRelay(m);
      else if (m.t === "stop") { S.stopped = true; log("info", "peer stopped the loop"); }
      render();
    };
    port.postMessage({ t: "hi", label: me, host: location.host, title: document.title, build: BUILD });
    render();
  }
  setInterval(() => {
    if (peerPort) peerPort.postMessage({ t: "ping", at: performance.now() });
    render();
  }, 4000);

  /* ---------- switchboard handshake ----------
     The popup announces itself; we answer with a fresh channel and keep resending until it acks that exact channel. */
  let n = 0, waitingFor = 0, lastHello = 0;
  function hello() {
    if (!popup || popup.closed) return;
    const ch = new MessageChannel();
    waitingFor = ++n; lastHello = Date.now();
    const myN = n;
    ch.port1.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.t === "ack" && myN === waitingFor && !S.linked) {
        link = ch.port1; S.linked = true; waitingFor = 0;
        for (const rec of pending.splice(0)) link.postMessage(rec);
        log("info", `linked to switchboard (${me} on ${location.host}, build ${BUILD})`);
        render();
      } else if (m.t === "peer" && ch.port1 === link && ev.ports[0]) {
        onPeer(ev.ports[0], m.host);
      }
    };
    try { popup.postMessage({ t: "pp-hello", label: me, title: document.title, build: BUILD }, SB_ORIGIN, [ch.port2]); } catch (e) {}
  }
  addEventListener("message", (ev) => {
    if (ev.source === popup && ev.origin === SB_ORIGIN && ev.data && ev.data.t === "pp-ready" && !S.linked) hello();
  });
  const retry = setInterval(() => {
    if (S.linked) return clearInterval(retry);
    if (Date.now() - lastHello > 1500) hello();
  }, 500);

  /* ---------- panel (shadow DOM, createElement only: Gemini enforces Trusted Types) ---------- */
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "text") e.textContent = v; else e.setAttribute(k, v);
    }
    for (const k of kids) e.append(k);
    return e;
  }
  function buildUI() {
    const host = el("div", { id: "port-pair-host" });
    const root = host.attachShadow({ mode: "open" });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host { all: initial; }
      .box { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 300px; font: 12px/1.4 system-ui, sans-serif;
             background: #111; color: #eee; border: 1px solid #444; border-radius: 10px; padding: 10px; box-shadow: 0 6px 24px #0008; }
      .row { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
      button { font: inherit; background: #2a2a2a; color: #eee; border: 1px solid #555; border-radius: 6px; padding: 3px 8px; cursor: pointer; }
      button:hover { background: #3a3a3a; } button:disabled { opacity: .5; cursor: default; }
      input[type=number] { width: 3.5em; font: inherit; } input[type=text] { flex: 1; font: inherit; min-width: 0; }
      .st { font-weight: 600; } .ok { color: #7fd17f; } .bad { color: #e88; } .muted { color: #999; }
      .log { margin-top: 6px; max-height: 110px; overflow: auto; color: #bbb; font: 11px/1.35 ui-monospace, monospace; white-space: pre-wrap; }
      .flash { margin-top: 6px; color: #ffd27f; }
      .x { float: right; border: 0; background: none; color: #999; font-size: 14px; padding: 0 2px; }`);
    root.adoptedStyleSheets = [css];
    const status = el("div", { class: "st" });
    const peer = el("div", {});
    const flash = el("div", { class: "flash" });
    const logBox = el("div", { class: "log" });
    const auto = el("input", { type: "checkbox", onchange: () => { S.auto = auto.checked; render(); } });
    const turns = el("input", { type: "number", min: "0", max: "20", value: String(S.turns), onchange: () => { S.turns = Math.max(0, +turns.value | 0); } });
    const sendBtn = el("button", { text: "Send last reply →", onclick: relayLast });
    const stopBtn = el("button", { text: "Stop", onclick: () => { S.stopped = true; send({ t: "stop" }); log("info", "stopped"); } });
    const say = el("input", { type: "text", placeholder: "say something to the other tab" });
    const sayBtn = el("button", { text: "Say", onclick: () => { if (say.value && send({ t: "chat", text: say.value })) { log("info", `me: ${say.value}`); say.value = ""; } } });
    say.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") sayBtn.click(); });
    const box = el("div", { class: "box" },
      el("button", { class: "x", text: "×", title: "Hide (run the bookmarklet again to show)", onclick: () => { host.style.display = "none"; } }),
      el("div", { text: `Port Pair · ${me}` }), status, peer,
      el("div", { class: "row" }, sendBtn, stopBtn),
      el("div", { class: "row" }, el("label", {}, auto, " Auto-send what arrives, then reply back for"), turns, el("span", { text: "hops" })),
      el("div", { class: "row" }, say, sayBtn), flash, logBox);
    root.append(box);
    document.documentElement.append(host);
    return {
      host, status, peer, sendBtn, flash: (t) => { flash.textContent = t; },
      line: (level, msg) => {
        logBox.append(el("div", { class: level === "error" ? "bad" : level === "warn" ? "bad" : "", text: msg }));
        while (logBox.childNodes.length > 40) logBox.firstChild.remove();
        logBox.scrollTop = logBox.scrollHeight;
      },
    };
  }
  function render() {
    if (!ui) return;
    const alive = peerPort && Date.now() - S.lastPong < 12000;
    ui.status.textContent = !popup ? "Popup blocked: allow popups for this site and run it again"
      : S.linked ? "Switchboard linked"
      : popup.closed ? "The switchboard opened but this page has no handle to it (closed, or cut off by the site's opener policy)"
      : "Waiting for the switchboard popup…";
    ui.status.className = "st " + (S.linked ? "ok" : popup ? "muted" : "bad");
    ui.peer.textContent = !peerPort ? "No peer yet: run Port Pair in the other tab"
      : alive ? `Peer: ${S.peer || S.peerHost} ✓ ${S.rtt} ms${S.running ? " · working…" : ""}`
      : `Peer ${S.peer || S.peerHost} not answering (tab closed or asleep?)`;
    ui.peer.className = peerPort && alive ? "ok" : "muted";
  }

  ui = buildUI();
  if (!A) log("warn", `no site adapter for ${location.hostname}: chat works, composer automation does not`);
  render();

  /* A small API for the console and for tests. */
  window.__portPair = {
    show: () => { ui.host.style.display = ""; },
    state: () => ({ ...S, hasPeer: !!peerPort }),
    say: (text) => send({ t: "chat", text }),
    relayLast,
    setAuto: (on, turns) => { S.auto = !!on; if (turns != null) S.turns = turns; render(); },
    stop: () => { S.stopped = true; send({ t: "stop" }); },
    lastReply,
  };
})();
