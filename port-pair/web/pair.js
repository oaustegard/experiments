/* @title: Port Pair */
/* @description: Let Claude (claude.ai chat or Claude Code on the web) talk to Gemini: Claude's ```gemini blocks go to Gemini, Gemini's answers come back as Claude's next message */
/* @domains: claude.ai, gemini.google.com */
(() => {
  "use strict";
  const SB = "https://austegard.com/experiments/port-pair/web/switchboard.html";
  const SB_ORIGIN = new URL(SB).origin;
  const BUILD = "2026-12-06e";
  const TAB_ID = crypto.randomUUID();
  const FENCE = "gemini"; /* the fenced-block language Claude uses to address Gemini */

  if (window.__portPair) { window.__portPair.show(); return; }

  /* Open the switchboard first, synchronously, while the bookmark click still counts as a user gesture. */
  const popup = window.open(SB + "?log=1", "port-pair-" + location.host, "popup,width=420,height=520");

  /* ---------- site adapters ----------
     Each selector list is tried in order; the first match is logged once, so a stale selector shows up in the log. */
  const ADAPTERS = {
    "claude-code": {
      label: "Claude Code", role: "lead",
      composer: ['[data-testid="code-prompt-input"]', 'div.ProseMirror[contenteditable="true"]'],
      send: [], /* Enter sends (the box says so); there is no stable send button to click */
      read: "fiber",
    },
    "claude-chat": {
      label: "Claude", role: "lead",
      composer: ['[data-testid="chat-input"]', 'div.ProseMirror[contenteditable="true"]'],
      send: ['button[aria-label="Send message"]', 'button[aria-label="Send Message"]'],
      replies: [".font-claude-response", ".font-claude-message", '[data-testid="assistant-message"]'],
      read: "dom",
    },
    "gemini": {
      label: "Gemini", role: "follow",
      composer: ['rich-textarea .ql-editor[contenteditable="true"]', '.ql-editor[contenteditable="true"]', '[contenteditable="true"][role="textbox"]'],
      send: ["button.send-button", 'button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
      replies: ["model-response message-content", "model-response .model-response-text", "model-response"],
      busy: ['button[aria-label="Stop response"]', "button.stop", ".stop-icon"],
    },
  };
  function siteKey() {
    const host = location.hostname === "localhost" ? (document.documentElement.dataset.ppSite || "") : location.hostname;
    if (host === "gemini.google.com") return "gemini";
    if (host === "claude.ai") return location.pathname.startsWith("/code") ? "claude-code" : "claude-chat";
    return "";
  }
  const KEY = siteKey();
  const A = ADAPTERS[KEY] || null;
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

  /* ---------- state, log ---------- */
  const S = { linkPong: 0, linked: false, peer: null, peerHost: "", lastPong: 0, rtt: 0, sent: 0, max: 12, busy: false, stopped: false, primed: false };
  let link = null, peerPort = null, ui = null;
  const pending = [];
  function log(level, msg, attrs) {
    (console[level] || console.log).call(console, "[port-pair]", msg, attrs || "");
    const rec = { t: "log", level, msg: String(msg), attrs: attrs || null };
    if (link) link.postMessage(rec); else if (pending.length < 200) pending.push(rec);
    if (ui) ui.line(level, msg);
  }

  /* ---------- reading Claude's own messages ---------- */
  /* Claude Code on the web: the React transcript holds raw markdown entries ({author, items:[{kind:"text", text}]}). */
  function fiberEntries() {
    const hosts = [...document.querySelectorAll('[data-testid="epitaxy-virtual-transcript"]')];
    const sess = (location.pathname.match(/session_[A-Za-z0-9_-]+/) || [])[0];
    let best = null;
    for (const h of hosts) {
      const k = Object.keys(h).find((x) => x.startsWith("__reactFiber$"));
      let node = k ? h[k] : null, hops = 0, entries = null, sid = null;
      while (node && hops++ < 80) {
        const p = node.memoizedProps;
        if (p && !entries && Array.isArray(p.entries) && p.entries.length) entries = p.entries;
        if (p && !sid) for (const v of Object.values(p)) { if (typeof v === "string" && /^session_[A-Za-z0-9_-]+$/.test(v)) { sid = v; break; } }
        if (entries && sid) break;
        node = node.return;
      }
      if (!entries) continue;
      const r = h.getBoundingClientRect();
      const score = (sess && sid === sess ? 1e9 : 0) + r.width * r.height;
      if (!best || score > best.score) best = { entries, score };
    }
    return best ? best.entries : null;
  }
  const isUser = (a) => /user|human/i.test(String(a || ""));
  let authorsLogged = false;
  /* Returns every block Claude addressed to Gemini, oldest first, each with a stable id. */
  function claudeBlocks() {
    const out = [];
    if (A && A.read === "fiber") {
      const entries = fiberEntries();
      if (!entries) return null;
      if (!authorsLogged) { authorsLogged = true; log("info", "transcript authors: " + [...new Set(entries.map((e) => String(e.author)))].join(", ")); }
      entries.forEach((e, i) => {
        if (isUser(e.author)) return;
        const text = (e.items || []).filter((it) => (it.kind || it.type) === "text").map((it) => String(it.text || "")).join("\n\n");
        const re = new RegExp("(^|\\n)(`{3,})" + FENCE + "[^\\n]*\\n([\\s\\S]*?)\\n\\2(?=\\n|$)", "g");
        let m, j = 0;
        while ((m = re.exec(text))) out.push({ id: `${e.sourceUuid || i}#${j++}`, text: m[3].trim(), entry: i });
      });
    } else {
      /* claude.ai chat: rendered markdown, so look for the code element of a ```gemini block. */
      const els = pick("replies", true);
      const outer = els.filter((x) => !els.some((o) => o !== x && o.contains(x)));
      outer.forEach((el, i) => {
        el.querySelectorAll(`code.language-${FENCE}, code[class*="language-${FENCE}"]`).forEach((c, j) => out.push({ id: `${i}#${j}`, text: c.innerText.trim(), entry: i }));
      });
    }
    return out;
  }

  /* Lead side: watch for new blocks; send each once it has stopped changing for 2.5 s. */
  const sentIds = new Set();
  const draft = new Map(); /* id -> { text, since } */
  function primeExisting() {
    const blocks = claudeBlocks();
    if (blocks === null) { log("warn", "could not find the transcript yet; will keep looking"); return false; }
    blocks.forEach((b) => sentIds.add(b.id));
    log("info", `watching Claude's replies (${blocks.length} earlier ${FENCE} block${blocks.length === 1 ? "" : "s"} ignored)`);
    return true;
  }
  function watchLead() {
    if (!S.primed) { S.primed = primeExisting(); return; }
    if (S.stopped || !peerPort) return;
    const blocks = claudeBlocks() || [];
    const now = Date.now();
    for (const b of blocks) {
      if (sentIds.has(b.id) || !b.text) continue;
      const d = draft.get(b.id);
      if (!d || d.text !== b.text) { draft.set(b.id, { text: b.text, since: now }); continue; }
      if (now - d.since < 2500) continue;
      if (S.sent >= S.max) { log("warn", `reached ${S.max} messages; press Stop then Resume to allow more`); S.stopped = true; render(); return; }
      sentIds.add(b.id); draft.delete(b.id); S.sent++;
      send({ t: "relay", text: b.text, from: me, first: S.sent === 1 });
      log("info", `sent block ${S.sent}/${S.max} to ${S.peer || "peer"} (${b.text.length} chars)`);
      render();
    }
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
    if (handled) return "paste (not visible in the box, likely attached)";
    document.execCommand("insertText", false, text);
    await sleep(150);
    if (norm(ed.innerText).includes(probe)) return "insertText";
    throw new Error("could not put text into the composer");
  }
  function pressEnter(ed) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      ed.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
  }
  async function submit() {
    const ed = pick("composer");
    const tries = (A.send || []).length ? 50 : 0;
    for (let i = 0; i < tries; i++) {
      const b = pick("send");
      if (b && !b.disabled && b.getAttribute("aria-disabled") !== "true") { b.click(); await sleep(300); if (!norm(ed && ed.innerText)) return "click"; }
      await sleep(100);
    }
    if (!ed) throw new Error("no composer to send from");
    ed.focus();
    pressEnter(ed);
    await sleep(400);
    if (norm(ed.innerText)) log("warn", "pressed Enter but the text is still in the box; send it by hand");
    return "Enter";
  }
  function lastReply() {
    const els = pick("replies", true);
    const outer = els.filter((e) => !els.some((o) => o !== e && o.contains(e)));
    const el = outer[outer.length - 1];
    return { count: outer.length, text: el ? el.innerText.trim() : "" };
  }
  async function awaitReply(before) {
    const t0 = Date.now();
    let last = "", stableSince = 0;
    while (Date.now() - t0 < 300000) {
      await sleep(500);
      if (S.stopped) throw new Error("stopped");
      const now = lastReply();
      if (!(now.count > before.count || (now.text && now.text !== before.text))) continue;
      if (now.text !== last) { last = now.text; stableSince = Date.now(); continue; }
      if (now.text && !pick("busy") && Date.now() - stableSince >= 2500) return now.text;
    }
    throw new Error("no finished reply after 300 s");
  }

  /* ---------- peer protocol ---------- */
  function send(msg) {
    if (!peerPort) { log("warn", "no peer yet"); return false; }
    peerPort.postMessage(msg);
    return true;
  }
  const GEMINI_PRIMER = "You are now talking with Claude, an AI model made by Anthropic. A small script relays messages between you: " +
    "each message you receive is from Claude, and your reply is sent back to Claude as written. The person who set this up can read both sides.\n\n";
  async function onRelay(m) {
    if (S.stopped) { log("info", `ignored a message from ${m.from}: stopped`); return; }
    S.busy = true; render();
    try {
      if (A && A.role === "follow") {
        /* Gemini: send what Claude wrote, wait for the answer, pass the answer back. */
        const body = (m.first ? GEMINI_PRIMER : "") + m.text;
        log("info", `inserted ${body.length} chars from ${m.from} via ${await insert(body)}`);
        const before = lastReply();
        log("info", `sent via ${await submit()}`);
        const reply = await awaitReply(before);
        log("info", `reply finished (${reply.length} chars), passing it to ${m.from}`);
        send({ t: "reply", text: reply, from: me });
      } else {
        log("warn", `${m.from} sent a relay to a ${me} tab; ignored`);
      }
    } catch (e) {
      log("error", "relay failed: " + e.message);
      send({ t: "error", text: e.message, from: me });
    } finally { S.busy = false; render(); }
  }
  async function onReply(m) {
    /* Claude: Gemini's answer becomes Claude's next user message. */
    try {
      const body = `${m.from}:\n\n${m.text}`;
      log("info", `inserted ${body.length} chars from ${m.from} via ${await insert(body)}`);
      log("info", `sent via ${await submit()}`);
    } catch (e) { log("error", "could not hand the reply to Claude: " + e.message); }
  }
  function onPeer(port, host) {
    if (peerPort) try { peerPort.close(); } catch (e) {}
    peerPort = port; S.peerHost = host; S.peer = null; S.lastPong = Date.now();
    port.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.t === "hi") { S.peer = m.label || m.host; log("info", `paired with ${S.peer} (${m.host})`); }
      else if (m.t === "ping") port.postMessage({ t: "pong", at: m.at });
      else if (m.t === "pong") { S.lastPong = Date.now(); S.rtt = Math.round(performance.now() - m.at); }
      else if (m.t === "relay") onRelay(m);
      else if (m.t === "reply") onReply(m);
      else if (m.t === "error") log("error", `${m.from}: ${m.text}`);
      else if (m.t === "stop") { S.stopped = true; log("info", "the other tab pressed Stop"); }
      else if (m.t === "resume") { S.stopped = false; log("info", "the other tab pressed Resume"); }
      render();
    };
    port.postMessage({ t: "hi", label: me, host: location.host, title: document.title, build: BUILD });
    render();
  }
  setInterval(() => {
    if (peerPort) peerPort.postMessage({ t: "ping", at: performance.now() });
    else if (link) link.postMessage({ t: "ping" }); /* is the switchboard still holding our place? */
    render();
  }, 4000);
  if (A && A.role === "lead") setInterval(watchLead, 1000);
  setInterval(render, 1000); /* picks up the switchboard closing itself */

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
        link = ch.port1; S.linked = true; waitingFor = 0; S.linkPong = Date.now();
        for (const rec of pending.splice(0)) link.postMessage(rec);
        log("info", `linked to switchboard (${me} on ${location.host}${location.pathname.startsWith("/code") ? "/code" : ""}, build ${BUILD})`);
        render();
      } else if (m.t === "ping" && ch.port1 === link) {
        link.postMessage({ t: "pong" });
      } else if (m.t === "pong" && ch.port1 === link) {
        S.linkPong = Date.now();
      } else if (m.t === "peer" && ch.port1 === link && ev.ports[0]) {
        onPeer(ev.ports[0], m.host);
      }
    };
    try { popup.postMessage({ t: "pp-hello", tabId: TAB_ID, label: me, title: document.title, build: BUILD }, SB_ORIGIN, [ch.port2]); } catch (e) {}
  }
  addEventListener("message", (ev) => {
    if (ev.source === popup && ev.origin === SB_ORIGIN && ev.data && ev.data.t === "pp-ready" && !S.linked) hello();
  });
  const retry = setInterval(() => {
    if (S.linked) return clearInterval(retry);
    if (Date.now() - lastHello > 1500) hello();
  }, 500);

  /* ---------- panel (shadow DOM, createElement only: Gemini enforces Trusted Types) ---------- */
  /* What Claude needs to hear before it will use the relay. Without the "no tools" line a model with a Gemini connector
     calls that instead, and without "end your reply" it may wait inside its turn for an answer that cannot arrive. */
  const PRIMER = "Gemini (gemini.google.com) is open in another tab of my browser, connected to this conversation by Port Pair, " +
    "a bookmarklet. You talk to Gemini by writing a fenced code block in your reply whose language tag is " + FENCE + ": three backticks, " +
    "the word " + FENCE + ", your message to Gemini, then three closing backticks. The bookmarklet copies each such block into Gemini's " +
    "input box and sends it once you have finished writing it. Gemini's answer will arrive here as my next message, starting with " +
    "\"Gemini:\".\n\n" +
    "Do not use any tool, connector, MCP server or API to reach Gemini, even if you have one: this relay is the conversation I want, " +
    "and it only works through blocks in your visible reply. After writing a block, end your reply and wait for the answer. " +
    "Put anything meant for me outside the block. To end the conversation with Gemini, reply without a " + FENCE + " block.\n\n";
  async function start(topic) {
    const t = (topic || "").trim();
    log("info", `primer inserted via ${await insert(PRIMER + (t ? "What I'd like you to take up with Gemini: " + t : ""))}`);
    if (!t) { log("info", "no topic given: the primer is in the box for you to finish and send"); return; }
    S.stopped = false; S.sent = 0;
    log("info", `started: sent via ${await submit()}`);
    render();
  }
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "text") e.textContent = v; else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  function buildUI() {
    const host = el("div", { id: "port-pair-host" });
    const root = host.attachShadow({ mode: "open" });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host { all: initial; }
      .box { position: fixed; right: 16px; top: 16px; z-index: 2147483647; width: 280px; font: 12px/1.4 system-ui, sans-serif;
             background: #111; color: #eee; border: 1px solid #444; border-radius: 10px; padding: 10px; box-shadow: 0 6px 24px #0008; }
      .row { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
      button { font: inherit; background: #2a2a2a; color: #eee; border: 1px solid #555; border-radius: 6px; padding: 3px 8px; cursor: pointer; }
      button:hover { background: #3a3a3a; }
      input[type=number] { width: 3.5em; font: inherit; } input[type=text] { flex: 1; min-width: 0; font: inherit; }
      .st { font-weight: 600; } .ok { color: #7fd17f; } .bad { color: #e88; } .muted { color: #999; }
      .log { margin-top: 6px; max-height: 100px; overflow: auto; color: #bbb; font: 11px/1.35 ui-monospace, monospace; white-space: pre-wrap; }
      .x { float: right; border: 0; background: none; color: #999; font-size: 14px; padding: 0 2px; }`);
    root.adoptedStyleSheets = [css];
    const status = el("div", { class: "st" });
    const peer = el("div", {});
    const count = el("span", { class: "muted" });
    const logBox = el("div", { class: "log" });
    const stopBtn = el("button", { text: "Stop", onclick: () => {
      S.stopped = !S.stopped; send({ t: S.stopped ? "stop" : "resume" });
      if (!S.stopped) { S.sent = 0; S.primed = false; }
      log("info", S.stopped ? "stopped" : "resumed"); render();
    } });
    const lead = A && A.role === "lead";
    const max = el("input", { type: "number", min: "1", max: "100", value: String(S.max), title: "Most blocks to send before stopping",
      onchange: () => { S.max = Math.max(1, +max.value | 0); render(); } });
    const topic = el("input", { type: "text", placeholder: "What should Claude take up with Gemini?" });
    topic.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") startBtn.click(); });
    const startBtn = el("button", { text: "Start", title: "Send Claude the instructions for talking to Gemini, with this topic. With no topic, the instructions are put in the input box for you to finish.",
      onclick: () => start(topic.value).then(() => { topic.value = ""; }, (e) => log("error", "start failed: " + e.message)) });
    const box = el("div", { class: "box" },
      el("button", { class: "x", text: "×", title: "Hide (run the bookmarklet again to show)", onclick: () => { host.style.display = "none"; } }),
      el("div", { text: `Port Pair · ${me}` }), status, peer,
      lead ? el("div", { class: "row" }, topic, startBtn) : null,
      lead ? el("div", { class: "row" }, stopBtn, el("span", { text: "max" }), max, count) : el("div", { class: "row" }, stopBtn),
      logBox);
    root.append(box);
    document.documentElement.append(host);
    return {
      host, status, peer, stopBtn, count,
      line: (level, msg) => {
        logBox.append(el("div", { class: level === "error" || level === "warn" ? "bad" : "", text: msg }));
        while (logBox.childNodes.length > 40) logBox.firstChild.remove();
        logBox.scrollTop = logBox.scrollHeight;
      },
    };
  }
  function render() {
    if (!ui) return;
    const alive = peerPort && Date.now() - S.lastPong < 12000;
    ui.status.textContent = !popup ? "Popup blocked: allow popups for this site and run it again"
      : peerPort ? "Paired"
      : S.linked ? (Date.now() - S.linkPong < 10000 ? "Waiting for the other tab: run Port Pair there" : "The switchboard stopped answering: run Port Pair again in both tabs")
      : popup.closed ? "The switchboard opened but this page has no handle to it (closed, or cut off by the site's opener policy)"
      : "Waiting for the switchboard popup…";
    ui.status.className = "st " + (S.linked ? "ok" : popup ? "muted" : "bad");
    ui.peer.textContent = !peerPort ? "No peer yet: run Port Pair in the other tab"
      : alive ? `Peer: ${S.peer || S.peerHost} ✓${S.busy ? " · waiting for its answer…" : ""}${S.stopped ? " · stopped" : ""}`
      : `Peer ${S.peer || S.peerHost} not answering (tab closed or asleep?)`;
    ui.peer.className = peerPort && alive && !S.stopped ? "ok" : "muted";
    ui.stopBtn.textContent = S.stopped ? "Resume" : "Stop";
    ui.count.textContent = `sent ${S.sent}`;
  }

  ui = buildUI();
  if (!A) log("warn", `no site adapter for ${location.hostname}${location.pathname}`);
  render();

  /* A small API for the console and for tests. */
  window.__portPair = {
    show: () => { ui.host.style.display = ""; },
    state: () => ({ ...S, hasPeer: !!peerPort, site: KEY }),
    blocks: claudeBlocks,
    stop: () => { S.stopped = true; send({ t: "stop" }); render(); },
    primer: PRIMER,
    start,
  };
})();
