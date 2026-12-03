/* global chrome, importScripts, PQPolicy */
// PQ Guard service worker.
//
// Chrome's extension APIs do not expose a connection's TLS key-exchange group, so the
// extension uses chrome.debugger (the DevTools protocol):
//   * Every http(s) tab is attached and its requests are paused at the Request stage
//     (Fetch.enable), before anything is sent.
//   * The verdict for a request's origin comes from a cache, or from a probe: a HEAD
//     request without cookies, sent by this service worker while it is attached to
//     itself, whose Network.responseReceived event carries securityDetails.
//   * Non-PQ requests are failed; a non-PQ top-level page is replaced by blocked.html.
importScripts("lib/policy.js");
const { classify, siteKey, originKey, isLocal } = PQPolicy;

const BLOCKED_PAGE = chrome.runtime.getURL("blocked.html");
const SELF_URL = chrome.runtime.getURL("background.js");
const EXTENSION_ORIGIN = chrome.runtime.getURL("");
const DEFAULTS = { enabled: true, allow: {}, mode: "kex", blockSubresources: true, exemptLocal: true };
const VERDICT_TTL_MS = 6 * 3600 * 1000;
const PROBE_TIMEOUT_MS = 8000;
const LOG_MAX = 300;

let settings = { ...DEFAULTS };
const verdicts = new Map(); // origin -> { tls: securityDetails|null, at, source }
const tabs = new Map(); // tabId -> tab state
const probes = new Map(); // origin -> Promise<entry|null>
const probeWaiters = new Map(); // probe URL -> { resolve, requestId }
let probeTarget = null; // { targetId } once the worker is attached to itself
let probeError = null;
const log = [];

const ready = (async () => {
  settings = { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
  const { verdicts: saved = {}, log: savedLog = [] } = await chrome.storage.session.get(["verdicts", "log"]);
  const now = Date.now();
  for (const [o, v] of Object.entries(saved)) if (now - v.at < VERDICT_TTL_MS) verdicts.set(o, v);
  log.push(...savedLog);
})();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue ?? DEFAULTS[k];
  if ("enabled" in changes) (settings.enabled ? attachAll() : detachAll());
  for (const id of tabs.keys()) updateBadge(id);
});

// ---------- persistence and log ----------

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    chrome.storage.session.set({ verdicts: Object.fromEntries(verdicts), log: log.slice(-LOG_MAX) }).catch(() => {});
  }, 500);
}

function note(entry) {
  log.push({ t: new Date().toISOString(), ...entry });
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  scheduleSave();
}

// ---------- tab state and badge ----------

function tabState(tabId) {
  if (!tabs.has(tabId)) {
    tabs.set(tabId, { site: null, origin: null, blocked: [], unverified: 0, attached: false, attaching: null, mainFrameId: null });
  }
  return tabs.get(tabId);
}

function updateBadge(tabId) {
  const t = tabs.get(tabId);
  let text = "";
  let color = "#c62828";
  if (!settings.enabled) {
    text = "off";
    color = "#757575";
  } else if (t && t.site && settings.allow[t.site]) {
    text = "allow";
    color = "#757575";
  } else if (t && t.blocked.length) {
    text = String(t.blocked.length);
  } else if (t && t.origin) {
    const e = verdicts.get(t.origin);
    if (e && classify(e.tls, settings.mode).pq) {
      text = "PQ";
      color = "#2e7d32";
    }
  }
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
}

// ---------- verdicts and probing ----------

function remember(origin, tls, source) {
  const entry = { tls, at: Date.now(), source };
  verdicts.set(origin, entry);
  scheduleSave();
  return entry;
}

function slimTls(sd) {
  return {
    protocol: sd.protocol,
    keyExchange: sd.keyExchange,
    keyExchangeGroup: sd.keyExchangeGroup,
    serverSignatureAlgorithm: sd.serverSignatureAlgorithm,
    cipher: sd.cipher,
    subjectName: sd.subjectName,
    issuer: sd.issuer,
  };
}

async function ensureProbeTarget() {
  if (probeTarget) return probeTarget;
  const targets = await chrome.debugger.getTargets();
  const me = targets.find((t) => t.url === SELF_URL);
  if (!me) throw new Error("service worker target not found");
  const target = { targetId: me.id };
  try {
    await chrome.debugger.attach(target, "1.3");
  } catch (e) {
    if (!/already attached/i.test(e.message)) throw e;
  }
  await chrome.debugger.sendCommand(target, "Network.enable", {});
  probeTarget = target;
  probeError = null;
  return target;
}

function onProbeEvent(method, p) {
  if (method === "Network.requestWillBeSent") {
    const w = probeWaiters.get(p.request.url);
    if (w) w.requestId = p.requestId;
    if (p.redirectResponse) {
      const r = probeWaiters.get(p.redirectResponse.url);
      if (r) r.resolve(p.redirectResponse);
    }
  } else if (method === "Network.responseReceived") {
    const w = probeWaiters.get(p.response.url);
    if (w) w.resolve(p.response);
  } else if (method === "Network.loadingFailed") {
    for (const w of probeWaiters.values()) if (w.requestId === p.requestId) w.resolve(null);
  }
}

// Resolves to a cache entry, or null when the origin could not be checked.
function probe(origin) {
  if (probes.has(origin)) return probes.get(origin);
  const run = (async () => {
    try {
      await ensureProbeTarget();
    } catch (e) {
      probeError = e.message;
      note({ kind: "error", where: "probe-attach", message: e.message });
      return null;
    }
    const url = `${origin}/?pq-guard-probe=${Math.random().toString(36).slice(2)}`;
    const response = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
      probeWaiters.set(url, { resolve: (r) => { clearTimeout(timer); resolve(r); }, requestId: null });
      fetch(url, { method: "HEAD", credentials: "omit", cache: "no-store", redirect: "manual" }).catch(() => {});
    });
    probeWaiters.delete(url);
    if (!response || !response.securityDetails) {
      note({ kind: "probe-failed", origin });
      return null;
    }
    const entry = remember(origin, slimTls(response.securityDetails), "probe");
    note({ kind: "probe", origin, group: entry.tls.keyExchangeGroup, sig: entry.tls.serverSignatureAlgorithm });
    return entry;
  })().finally(() => probes.delete(origin));
  probes.set(origin, run);
  return run;
}

async function verdictEntry(origin) {
  if (origin.startsWith("http:")) return { tls: null, at: Date.now(), source: "scheme" };
  const cached = verdicts.get(origin);
  if (cached && Date.now() - cached.at < VERDICT_TTL_MS) return cached;
  return probe(origin);
}

// ---------- decisions ----------

// Returns { action: "continue" | "fail" | "block-main", verdict?, site? }.
async function decide(tabId, url, isMain) {
  await ready;
  const t = tabState(tabId);
  const origin = originKey(url);
  if (!origin) return { action: "continue" };
  if (isMain) {
    t.site = siteKey(url);
    t.origin = origin;
    t.blocked = [];
    t.unverified = 0;
  }
  const site = t.site;
  if (!settings.enabled) return { action: "continue" };
  if (site && settings.allow[site]) return { action: "continue" };
  if (settings.exemptLocal && isLocal(new URL(url).hostname)) return { action: "continue" };
  if (!isMain && !settings.blockSubresources) return { action: "continue" };

  const entry = await verdictEntry(origin);
  if (!entry) {
    t.unverified++;
    return { action: "continue" };
  }
  const verdict = classify(entry.tls, settings.mode);
  if (verdict.pq) return { action: "continue", verdict };
  return { action: isMain ? "block-main" : "fail", verdict, site };
}

function blockedPageUrl(url, site, v, late = false) {
  const q = new URLSearchParams({ url, site, mode: settings.mode, reason: v.reason, group: v.group || "", sig: v.sig || "", protocol: v.protocol || "" });
  if (late) q.set("late", "1");
  return `${BLOCKED_PAGE}?${q}`;
}

function recordBlock(tabId, url, type, verdict) {
  const t = tabState(tabId);
  t.blocked.push({ url, host: new URL(url).host, type, reason: verdict.reason });
  if (t.blocked.length > 200) t.blocked.shift();
  note({ kind: "block", tabId, type, url: url.slice(0, 200), reason: verdict.reason });
  updateBadge(tabId);
}

async function onRequestPaused(src, e) {
  const target = src.sessionId ? { tabId: src.tabId, sessionId: src.sessionId } : { tabId: src.tabId };
  const t = tabState(src.tabId);
  const isMain = e.resourceType === "Document" && !src.sessionId && e.frameId === t.mainFrameId;
  let d;
  if (e.request.url.includes("pq-guard-probe=")) {
    d = { action: "continue" }; // never hold a probe, in case one is seen from a tab
  } else try {
    d = await decide(src.tabId, e.request.url, isMain);
  } catch (err) {
    note({ kind: "error", where: "decide", message: err.message });
    d = { action: "continue" };
  }
  const send = (m, p) => chrome.debugger.sendCommand(target, m, { requestId: e.requestId, ...p });
  try {
    if (d.action === "continue") {
      await send("Fetch.continueRequest");
    } else if (d.action === "fail") {
      recordBlock(src.tabId, e.request.url, e.resourceType, d.verdict);
      await send("Fetch.failRequest", { errorReason: "BlockedByClient" });
    } else {
      recordBlock(src.tabId, e.request.url, "Document", d.verdict);
      // Answer the navigation with a redirect to the block page; nothing reaches the server.
      await send("Fetch.fulfillRequest", {
        responseCode: 302,
        responseHeaders: [{ name: "Location", value: blockedPageUrl(e.request.url, d.site, d.verdict) }],
      });
    }
  } catch (err) {
    // The tab or frame went away while the request was paused.
    if (!/No tab|not attached|Invalid InterceptionId|Target closed/i.test(err.message)) {
      note({ kind: "error", where: d.action, message: err.message });
    }
  }
  if (isMain) updateBadge(src.tabId);
}

// A top-level page can commit without passing through onRequestPaused: a tab that was
// showing a chrome:// page cannot be attached until it starts navigating, so its first
// request can go out before interception starts. Check those after the fact.
async function checkCommitted(tabId, url) {
  const t = tabState(tabId);
  const d = await decide(tabId, url, true).catch(() => ({ action: "continue" }));
  if (d.action !== "continue" && d.verdict) {
    recordBlock(tabId, url, "Document (after load)", d.verdict);
    await chrome.tabs.update(tabId, { url: blockedPageUrl(url, t.site, d.verdict, true) }).catch(() => {});
  }
  updateBadge(tabId);
}

// ---------- attaching ----------

const isWeb = (url) => /^https?:/i.test(url || "");

async function enableInterception(target) {
  await chrome.debugger.sendCommand(target, "Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  // Out-of-process iframes and workers are separate targets; attach them too.
  await chrome.debugger.sendCommand(target, "Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
}

function attachTab(tabId) {
  const t = tabState(tabId);
  if (t.attached) return Promise.resolve(true);
  if (t.attaching) return t.attaching;
  t.attaching = (async () => {
    try {
      try {
        await chrome.debugger.attach({ tabId }, "1.3");
      } catch (e) {
        if (!/already attached/i.test(e.message)) throw e;
      }
      const { frameTree } = await chrome.debugger.sendCommand({ tabId }, "Page.getFrameTree");
      t.mainFrameId = frameTree.frame.id;
      await enableInterception({ tabId });
      t.attached = true;
      note({ kind: "attached", tabId });
      return true;
    } catch (e) {
      // chrome:// pages, the Web Store and other extensions cannot be attached.
      if (!/chrome:\/\/|chrome-extension:\/\/|Cannot access|Cannot attach/i.test(e.message)) {
        note({ kind: "error", where: "attach", tabId, message: e.message });
      }
      return false;
    } finally {
      t.attaching = null;
    }
  })();
  return t.attaching;
}

async function onChildAttached(src, p) {
  const child = { tabId: src.tabId, sessionId: p.sessionId };
  if (p.targetInfo.url.startsWith(EXTENSION_ORIGIN)) {
    // A tab showing blocked.html lists this service worker as a child target. Intercepting
    // it would pause the worker's own probe requests, so let it go.
    await chrome.debugger.sendCommand(child, "Runtime.runIfWaitingForDebugger").catch(() => {});
    await chrome.debugger.sendCommand({ tabId: src.tabId }, "Target.detachFromTarget", { sessionId: p.sessionId }).catch(() => {});
    return;
  }
  try {
    if (["iframe", "worker", "shared_worker", "service_worker"].includes(p.targetInfo.type)) {
      await enableInterception(child);
    }
  } catch (e) {
    note({ kind: "error", where: "child-attach", type: p.targetInfo.type, message: e.message });
  } finally {
    chrome.debugger.sendCommand(child, "Runtime.runIfWaitingForDebugger").catch((e) => note({ kind: "error", where: "run-if-waiting", message: e.message }));
  }
}

async function attachAll() {
  await ready;
  if (!settings.enabled) return;
  for (const tab of await chrome.tabs.query({})) {
    const t = tabState(tab.id);
    if (!t.site && isWeb(tab.url)) {
      t.site = siteKey(tab.url);
      t.origin = originKey(tab.url);
    }
    attachTab(tab.id);
  }
}

async function detachAll() {
  for (const [tabId, t] of tabs) {
    if (t.attached) await chrome.debugger.detach({ tabId }).catch(() => {});
    t.attached = false;
    updateBadge(tabId);
  }
}

let dbgCount = 0;
chrome.debugger.onEvent.addListener((src, method, params) => {
  if (self.PQ_DEBUG && dbgCount++ < 60 && !(probeTarget && src.targetId === probeTarget.targetId)) note({ kind: "dbg", src, method, type: params.targetInfo && params.targetInfo.type, url: (params.request && params.request.url) || (params.targetInfo && params.targetInfo.url) });
  if (probeTarget && src.targetId === probeTarget.targetId) return onProbeEvent(method, params);
  if (src.tabId == null) return;
  if (method === "Fetch.requestPaused") onRequestPaused(src, params);
  else if (method === "Target.attachedToTarget") onChildAttached(src, params);
});

chrome.debugger.onDetach.addListener((src, reason) => {
  if (probeTarget && src.targetId === probeTarget.targetId) {
    probeTarget = null;
    return;
  }
  if (src.tabId == null) return;
  const t = tabs.get(src.tabId);
  if (t) t.attached = false;
  if (reason === "canceled_by_user") {
    // The user dismissed Chrome's "started debugging this browser" bar: stop protecting
    // until they turn it back on in the popup, instead of re-attaching against their wish.
    note({ kind: "paused", reason });
    chrome.storage.local.set({ enabled: false });
  }
});

chrome.webNavigation.onBeforeNavigate.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0 && settings.enabled && isWeb(url)) attachTab(tabId);
});

chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, url }) => {
  if (frameId !== 0) return;
  if (url.startsWith(BLOCKED_PAGE)) {
    const t = tabState(tabId);
    t.site = new URL(url).searchParams.get("site");
    updateBadge(tabId);
    return;
  }
  if (!isWeb(url)) return;
  await ready;
  if (!settings.enabled) return;
  await attachTab(tabId);
  checkCommitted(tabId, url);
});

// Attach new tabs at once, whatever they show, so interception is on before the first
// request. Tabs on chrome:// pages refuse; they are attached when they navigate.
chrome.tabs.onCreated.addListener((tab) => {
  if (settings.enabled) attachTab(tab.id);
});
chrome.tabs.onReplaced.addListener((added, removed) => {
  tabs.delete(removed);
  if (settings.enabled) attachTab(added);
});
chrome.tabs.onRemoved.addListener((tabId) => tabs.delete(tabId));
chrome.runtime.onStartup.addListener(attachAll);
chrome.runtime.onInstalled.addListener(attachAll);
attachAll();

// ---------- messages from the popup and the block page ----------

async function setAllowed(site, allowed) {
  const allow = { ...settings.allow };
  if (allowed) allow[site] = { since: new Date().toISOString() };
  else delete allow[site];
  settings.allow = allow;
  await chrome.storage.local.set({ allow });
  note({ kind: allowed ? "allow" : "unallow", site });
}

async function reloadTab(tabId, originalUrl) {
  const tab = await chrome.tabs.get(tabId);
  const url = tab.url || tab.pendingUrl || "";
  if (url.startsWith(BLOCKED_PAGE)) {
    const target = originalUrl || new URL(url).searchParams.get("url");
    if (target) return chrome.tabs.update(tabId, { url: target });
  }
  return chrome.tabs.reload(tabId, { bypassCache: true });
}

async function status(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const t = tabState(tabId);
  let site = t.site;
  let origin = t.origin;
  if (tab && tab.url && tab.url.startsWith(BLOCKED_PAGE)) {
    const u = new URL(tab.url).searchParams.get("url");
    site = siteKey(u);
    origin = originKey(u);
  } else if (tab && isWeb(tab.url) && !site) {
    site = siteKey(tab.url);
    origin = originKey(tab.url);
  }
  const entry = origin ? verdicts.get(origin) || (origin.startsWith("http:") ? { tls: null } : null) : null;
  return {
    site,
    verdict: entry ? classify(entry.tls, settings.mode) : null,
    allowed: !!(site && settings.allow[site]),
    attached: !!t.attached,
    blocked: t.blocked,
    unverified: t.unverified,
    probeError,
    settings,
  };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    await ready;
    switch (msg.type) {
      case "status":
        return status(msg.tabId);
      case "allowAndReload": {
        const tabId = msg.tabId ?? sender.tab.id;
        await setAllowed(msg.site, true);
        await reloadTab(tabId, msg.url);
        return true;
      }
      case "blockAndReload":
        await setAllowed(msg.site, false);
        await reloadTab(msg.tabId);
        return true;
      case "remove":
        await setAllowed(msg.site, false);
        return true;
      case "settings":
        Object.assign(settings, msg.patch);
        await chrome.storage.local.set(msg.patch);
        return true;
      case "clearVerdicts":
        verdicts.clear();
        scheduleSave();
        return true;
      case "log":
        return log.slice(-LOG_MAX);
    }
    return null;
  })().then(reply, (e) => reply({ error: e.message }));
  return true;
});
