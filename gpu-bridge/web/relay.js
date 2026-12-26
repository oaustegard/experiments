// relay.js: send a page's logs to the GPU bridge repo, so a Claude session can read what happened on a device.
//
//   <script src="https://austegard.com/experiments/gpu-bridge/web/relay.js"></script>
//   Relay.start({ page: "tiny-voca-tuner", build: "2026-11-17-x" });   // as early as possible
//   Relay.log("model ready", { ms: 812 });                               // anything else worth knowing
//
// Logging is on only while the address carries ?log=1. Nothing is remembered: the same page opened without it
// does not log. (Until 2026-12-18 ?log=1 was remembered per page path, so a page kept logging on every later
// visit until ?log=0 or Stop, which read as logging that could not be switched off.)
// Once on, a badge in the corner shows it, with a Stop link; tapping the badge opens the agent log, a panel that
// lists every record as it happens, with a Copy button. Where the records go depends on the browser:
//   - in a browser where the GPU Bridge page is connected (so only Oskar's devices), they are also uploaded to the
//     bridge repo and the badge counts them. The token is in localStorage of experiments.austegard.com, where the
//     bridge page runs. A page on austegard.com cannot read it there, so it hands its log to relay-frame.html, a
//     hidden frame on that address, and the frame uploads it. (Until 2026-12-22 such a page used a copy of the token from
//     when the bridge page itself was on austegard.com. That copy could not be renewed after the move.)
//   - without it, nothing is uploaded: the badge reads "log not sent" and has a "save log" link, which opens the share
//     sheet on a phone and downloads a file elsewhere. The file has the format of the uploaded ones, so it can be
//     attached to a chat or read with `gpu_bridge.py logs --file`. The last logs that were not sent are kept in
//     localStorage (relay:kept) of the page's address, so a log also survives a closed or crashed page: the next page
//     opened there with ?log=1 saves them along with its own.
//
// What it records: console.log/info/warn/error, uncaught errors, unhandled promise rejections and Relay.log()
// calls, each with the time since the page started. The first line of each file describes the device: user
// agent, screen, memory hints, WebGPU, cross-origin isolation, the page URL and build.
//
// Where it goes: logs/<page>/<YYYY-MM-DD>/<HHMMSS>-<device>-<session>.jsonl on the bridge repo's main branch,
// one file per page load. Each upload is a commit with the message "relay: <page> <session> (<n> records)",
// rewriting that one file with everything so far. Uploads happen 2 s after a warning or error, every 15 s while
// there is something new, and when the page is hidden or closed.
(function (root) {
  "use strict";
  const API = "https://api.github.com";
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  const HOME = "https://experiments.austegard.com", BRIDGE = HOME + "/gpu-bridge/web/";
  const viaFrame = /(^|\.)austegard\.com$/.test(location.hostname) && location.origin !== HOME;
  const token = viaFrame ? null : read("gpubridge:token");
  const repo = read("gpubridge:repo") || "oaustegard/gpu-bridge-comms";
  write("relay:on:" + location.pathname, null);   // the flag older versions remembered
  const wanted = new URLSearchParams(location.search).get("log") === "1";
  const t0 = performance.now();
  const session = Math.random().toString(36).slice(2, 8);
  const records = [];
  let page = "page", build = "", path = null, sha = null, sent = 0, timer = 0, busy = false, again = false, badge = null, panel = null, stopped = false;
  let frame = null;             // relay-frame.html, once it has said that it has the token
  let frameWanted = wanted && viaFrame;   // false once it turns out that the frame has none, or does not load
  const KEPT = "relay:kept", KEEP = 5, DAYS = 14, LONGEST = 300000;    // unsent logs: how many, for how long, and characters of each
  const active = () => wanted && !!(token || frame || frameWanted);
  const reason = () => !wanted ? "not switched on (add ?log=1)" : active() ? "on" : "on this page only (no GPU Bridge token in this browser)";

  function device() {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return "iPhone";
    if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
    if (/Android/.test(ua)) return "Android";
    if (/Mac/.test(ua)) return "Mac";
    if (/Windows/.test(ua)) return "Windows";
    return "Linux";
  }
  const text = (v) => {
    if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? "\n" + v.stack.split("\n").slice(0, 6).join("\n") : ""}`;
    if (typeof v === "string") return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  };
  function add(level, message, attrs) {
    if (stopped) return;   // Stop ends this page load's log too, after one last upload
    const r = { t: new Date().toISOString(), ms: Math.round(performance.now() - t0), level, msg: String(message).slice(0, 4000),
                   ...(attrs && Object.keys(attrs).length ? { attrs } : {}) };
    records.push(r);
    if (panel) append(r);
    if (!active()) { hold(); return; }
    if (frame) leave();
    if (level === "error" || level === "warn") schedule(2000); else schedule(15000);
  }
  // Never push back an upload that is already due: a page that warns more often than every 2 s
  // (an iPhone raising 50 GPU errors a second, 2026-12-10) would otherwise never upload at all.
  let due = 0;
  function schedule(ms) {
    const at = performance.now() + ms;
    if (timer && due <= at) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(() => { timer = 0; flush(); }, ms);
  }
  function b64(s) {
    const bytes = new TextEncoder().encode(s);
    let out = "";
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
  }
  function file(count) {
    const header = { relay: 1, page, build, session, device: device(), url: location.href, ua: navigator.userAgent,
      screen: [screen.width, screen.height, devicePixelRatio], deviceMemoryGB: navigator.deviceMemory || null,
      cores: navigator.hardwareConcurrency || null, webgpu: !!navigator.gpu, crossOriginIsolated: !!root.crossOriginIsolated,
      started: new Date(Date.now() - (performance.now() - t0)).toISOString() };
    return [header, ...records.slice(0, count)].map((r) => JSON.stringify(r)).join("\n") + "\n";
  }
  // ---- without a token: keep the log here, and hand it over as a file ----
  function kept() {
    let list = null;
    try { list = JSON.parse(read(KEPT)); } catch (e) {}
    return (Array.isArray(list) ? list : []).filter((k) => k && typeof k.text === "string" && k.id !== session && Date.now() - k.at < DAYS * 864e5);
  }
  let holding = 0;
  function keep() {
    holding = 0;
    if (!wanted || !path || active()) return;
    let text = file(records.length);
    // a very long log keeps its first line, which describes the device, and its end
    if (text.length > LONGEST) { const head = text.slice(0, text.indexOf("\n") + 1), end = text.slice(-LONGEST); text = head + end.slice(end.indexOf("\n") + 1); }
    write(KEPT, JSON.stringify([...kept(), { id: session, at: Date.now(), text }].slice(-KEEP)));
  }
  function hold() { if (wanted && !holding) holding = setTimeout(keep, 1000); }
  async function save() {
    const older = kept(), text = older.map((k) => k.text).join("") + file(records.length);
    const name = path.split("/").slice(1).join("-").replace(/jsonl$/, "txt"), blob = new File([text], name, { type: "text/plain" });
    let how = "saved";
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [blob] })) {
      try { await navigator.share({ files: [blob] }); how = "shared"; } catch (e) { if (e.name === "AbortError") return; how = ""; }
    } else how = "";
    if (!how) {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      how = "saved";
    }
    show(`log ${how}` + (older.length ? `, with ${older.length} earlier` : ""));
  }

  const commit = (count) => `relay: ${page} ${session} (${count} records)`;

  // ---- through the frame ----
  function openFrame() {
    const el = document.createElement("iframe");
    el.src = BRIDGE + "relay-frame.html";
    el.referrerPolicy = "origin";      // the frame checks who is asking
    el.setAttribute("aria-hidden", "true");
    el.tabIndex = -1;
    el.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    const giveUp = setTimeout(() => noFrame(), 15000);
    addEventListener("message", ({ source, origin, data }) => {
      if (source !== el.contentWindow || origin !== HOME || !data) return;
      if (data.relay === "ready") {
        clearTimeout(giveUp);
        if (!data.token) { noFrame(); return; }
        frame = el.contentWindow;
        show("logging on");
        schedule(1000);
      } else if (data.relay === "result") {
        clearTimeout(waiting);
        busy = false;
        if (data.ok) { sent = data.count; show(`logging to ${data.repo.split("/")[1]}: ${sent} sent`); }
        else failed(data.status, data.error);
        if (again || !data.ok) { again = false; schedule(data.ok ? 2000 : 15000); }
      }
    });
    document.body.appendChild(el);
  }
  function noFrame() { frame = null; frameWanted = false; unsent(); keep(); }
  function hand(upload) { frame.postMessage({ relay: "log", path, message: commit(records.length), body: file(records.length), count: records.length, upload }, HOME); }
  // Leave the newest log with the frame, which uploads it if the page is closed before the next upload.
  let leaving = 0, waiting = 0;
  function leave() { if (!leaving) leaving = setTimeout(() => { leaving = 0; if (frame && path) hand(false); }, 250); }

  function failed(status, error) {
    const refused = status === 401 || status === 403 || status === 404;
    show(status ? `logging failed: HTTP ${status}` + (refused ? ", token refused" : "") : "logging failed: " + error, true, refused);
  }

  async function flush({ keepalive = false } = {}) {
    if (!active() || !path || records.length === sent) return;
    if (busy) { again = true; return; }
    if (!token) {
      if (!frame) return;              // still loading: it asks for the log when it is ready
      busy = true;
      waiting = setTimeout(() => { busy = false; schedule(2000); }, 45000);
      hand(true);
      return;
    }
    busy = true;
    const count = records.length, body = file(count);
    // A PUT whose response never arrives (seen on iOS, 2026-12-10) would hold `busy` forever and
    // stop all later uploads, so give each attempt 20 s.
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const killer = ctl ? setTimeout(() => ctl.abort(), 20000) : 0;
    try {
      const res = await fetch(`${API}/repos/${repo}/contents/${path}`, {
        method: "PUT", keepalive, ...(ctl ? { signal: ctl.signal } : {}),
        headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify({ message: commit(count), content: b64(body), branch: "main",
                               ...(sha ? { sha } : {}) }),
      });
      if (res.ok) {
        sha = (await res.json()).content.sha;
        sent = count;
        show(`logging to ${repo.split("/")[1]}: ${sent} sent`);
      } else {
        failed(res.status);
        if (res.status === 409 || res.status === 422) sha = null;   // our sha went stale; next try re-reads it
        if (!sha && res.status !== 401 && res.status !== 403) {
          const head = await fetch(`${API}/repos/${repo}/contents/${path}?ref=main`, { headers: { Authorization: "Bearer " + token } });
          if (head.ok) sha = (await head.json()).sha;
        }
      }
    } catch (e) {
      show("logging failed: " + e.message, true);
      sha = null;   // the PUT may have landed; re-read the sha before the next try
      again = true;
    } finally {
      clearTimeout(killer);
      busy = false;
      if (again) { again = false; schedule(2000); }
    }
  }
  function unsent() { show("log not sent"); if (badge) badge.querySelector("[data-save]").hidden = false; }
  function show(message, bad = false, renew = false) {
    if (!badge) return;
    if (bad) badge.querySelector("[data-save]").hidden = false;
    badge.querySelector("span").textContent = message;
    badge.querySelector("[data-renew]").hidden = !renew;
    badge.style.borderColor = bad ? "#c0392b" : "#6a3fb5";
  }
  function mountBadge() {
    if (!wanted || badge || !document.body) return;
    badge = document.createElement("div");
    badge.setAttribute("role", "status");
    badge.style.cssText = "position:fixed;z-index:2147483647;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));" +
      "font:12px/1.3 system-ui,sans-serif;background:#fff;color:#1a1d24;border:2px solid #6a3fb5;border-radius:999px;padding:4px 10px;" +
      "box-shadow:0 1px 4px rgba(0,0,0,.2);display:flex;gap:8px;align-items:center";
    badge.innerHTML = '<b style="color:#6a3fb5">●</b><span style="cursor:pointer" title="show the agent log">' +
      (active() ? "logging on" : "log not sent") + '</span>' +
      '<a data-save href="#" hidden style="color:#6a3fb5">save log</a>' +
      '<a data-renew hidden target="_blank" rel="noopener" style="color:#6a3fb5" href="' + BRIDGE + '">renew it</a><a data-stop href="#" style="color:#6a3fb5">stop</a>';
    badge.querySelector("span").addEventListener("click", togglePanel);
    badge.querySelector("[data-stop]").addEventListener("click", (e) => {
      e.preventDefault(); flush(); badge.remove(); badge = null; stopped = true;
      const url = new URL(location.href); url.searchParams.delete("log");
      history.replaceState(history.state, "", url);
      if (panel) { panel.remove(); panel = null; }
    });
    badge.querySelector("[data-save]").addEventListener("click", (e) => { e.preventDefault(); save(); });
    document.body.appendChild(badge);
    if (frameWanted) openFrame(); else if (!token) { unsent(); keep(); }
  }

  const line = (r) => `${(r.ms / 1000).toFixed(2).padStart(7)}s ${r.level.padEnd(5)} ${r.msg}` +
    (r.attrs ? " " + text(r.attrs) : "");
  const colors = { error: "#e06c75", warn: "#e5c07b", info: "#d7dae0" };
  function append(r) {
    const list = panel.querySelector("pre");
    const row = document.createElement("div");
    row.textContent = line(r);
    row.style.color = colors[r.level] || colors.info;
    const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 4;
    list.appendChild(row);
    if (atEnd) list.scrollTop = list.scrollHeight;
  }
  // The agent log: every record of this page load, live, whether or not it is also sent to the bridge.
  function togglePanel() {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement("div");
    panel.style.cssText = "position:fixed;z-index:2147483646;left:max(8px,env(safe-area-inset-left));right:max(8px,env(safe-area-inset-right));" +
      "bottom:calc(max(8px,env(safe-area-inset-bottom)) + 36px);max-height:45vh;display:flex;flex-direction:column;" +
      "background:#1a1d24;color:#d7dae0;border:2px solid #6a3fb5;border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,.35);" +
      "font:12px/1.35 system-ui,sans-serif";
    panel.innerHTML = '<div style="display:flex;gap:10px;align-items:center;padding:6px 10px;border-bottom:1px solid #333">' +
      '<b style="flex:1">Agent log</b><a href="#" data-act="save" style="color:#b79cf0">save</a><a href="#" data-act="copy" style="color:#b79cf0">copy</a>' +
      '<a href="#" data-act="close" style="color:#b79cf0">close</a></div>' +
      (active() ? "" : '<div style="padding:6px 10px;border-bottom:1px solid #333">Nothing is uploaded from this browser. Save the log and send the file, or ' +
        '<a target="_blank" rel="noopener" style="color:#b79cf0" href="' + BRIDGE + '">connect this browser</a>.</div>') +
      '<pre style="margin:0;padding:6px 10px;overflow:auto;white-space:pre-wrap;word-break:break-word;' +
      'font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace"></pre>';
    panel.addEventListener("click", (e) => {
      const act = e.target.dataset && e.target.dataset.act;
      if (!act) return;
      e.preventDefault();
      if (act === "close") return togglePanel();
      if (act === "save") return save();
      const all = `${page} ${build} ${location.href}\n${navigator.userAgent}\n` + records.map(line).join("\n");
      navigator.clipboard.writeText(all).then(() => { e.target.textContent = "copied"; },
        () => { e.target.textContent = "copy failed"; });
    });
    for (const r of records) append(r);
    document.body.appendChild(panel);
    const list = panel.querySelector("pre"); list.scrollTop = list.scrollHeight;
  }

  // Capture console output and errors from the moment this script runs.
  for (const level of ["log", "info", "warn", "error"]) {
    const original = console[level].bind(console);
    console[level] = (...args) => { add(level === "log" ? "info" : level, args.map(text).join(" ")); original(...args); };
  }
  root.addEventListener("error", (e) => add("error", e.error ? text(e.error) : e.message,
    { source: (e.filename || "").split("/").pop(), line: e.lineno || undefined }));
  root.addEventListener("unhandledrejection", (e) => add("error", "unhandled rejection: " + text(e.reason)));
  root.addEventListener("pagehide", () => { add("info", "page hidden"); flush({ keepalive: true }); keep(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { flush(); keep(); } });

  root.Relay = {
    get active() { return active(); },
    get reason() { return reason(); },
    session,
    start(options = {}) {
      page = String(options.page || location.pathname.split("/").filter(Boolean).slice(-2).join("-") || "page").replace(/[^\w.-]+/g, "-");
      build = String(options.build || "");
      const d = new Date();
      const stamp = d.toISOString().slice(11, 19).replace(/:/g, "");
      path = `logs/${page}/${d.toISOString().slice(0, 10)}/${stamp}-${device()}-${session}.jsonl`;
      add("info", "relay started", { page, build });
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountBadge); else mountBadge();
      if (active()) schedule(1000);
      return this;
    },
    log(message, attrs) { add("info", message, attrs); },
    warn(message, attrs) { add("warn", message, attrs); },
    error(message, attrs) { add("error", message, attrs); },
    flush: () => flush(),
    save: () => save(),
    records,
  };
})(typeof window !== "undefined" ? window : self);
