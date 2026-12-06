// SharedWorker that introduces Port Pair tabs to each other.
//
// Each tab opens a switchboard popup on this origin and hands it one end of a fresh MessageChannel (the tab's link).
// The popup passes that link straight on to this worker and closes. The worker therefore holds a direct line to every
// waiting tab. When a second tab arrives, the worker checks that the waiting tab still answers, creates a new
// MessageChannel and sends one port down each tab's link. From then on the two tabs talk directly and nothing here
// sees their messages.
//
// Popups are top-level windows on one origin, so they all reach this one worker; a SharedWorker inside a cross-site
// iframe would be partitioned per top-level site. The worker is created with { extendedLifetime: true } so it can
// outlive the popup that started it; where that option is missing, the popup stays open until its tab is paired.
const tabs = new Map(); // id -> { link, host, label, title, at, popup, pong }

function ask(id, ms = 800) {
  const t = tabs.get(id);
  if (!t) return Promise.resolve(false);
  return new Promise((ok) => {
    const timer = setTimeout(() => { t.pong = null; ok(false); }, ms);
    t.pong = () => { clearTimeout(timer); t.pong = null; ok(true); };
    t.link.postMessage({ t: "ping" });
  });
}

function introduce(a, b) {
  const A = tabs.get(a), B = tabs.get(b);
  const { port1, port2 } = new MessageChannel();
  A.link.postMessage({ t: "peer", host: B.host, label: B.label }, [port1]);
  B.link.postMessage({ t: "peer", host: A.host, label: A.label }, [port2]);
  for (const [id, t] of [[a, A], [b, B]]) {
    try { t.popup.postMessage({ t: "paired", id, with: (id === a ? B : A).label }); } catch (e) {}
    try { t.link.close(); } catch (e) {}
    tabs.delete(id);
  }
}

async function pairNewcomer(id) {
  // Newest waiting tab first; drop any that no longer answer (closed or reloaded).
  const others = [...tabs.entries()].filter(([o]) => o !== id).sort((x, y) => y[1].at - x[1].at);
  for (const [o] of others) {
    if (!tabs.has(id)) return;
    if (await ask(o)) { introduce(id, o); return; }
    tabs.delete(o);
  }
}

onconnect = (e) => {
  const popup = e.ports[0];
  popup.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.t !== "register" || !ev.ports[0]) return;
    const link = ev.ports[0];
    tabs.set(m.id, { link, host: m.host, label: m.label, title: m.title, at: Date.now(), popup, pong: null });
    link.onmessage = (le) => {
      const r = le.data || {};
      const t = tabs.get(m.id);
      if (r.t === "pong" && t && t.pong) t.pong();
      else if (r.t === "ping") link.postMessage({ t: "pong" }); // the tab checking that its switchboard is still here
    };
    link.start();
    popup.postMessage({ t: "registered", id: m.id, waiting: tabs.size - 1 });
    pairNewcomer(m.id);
  };
  popup.start();
};
