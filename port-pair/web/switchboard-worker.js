// SharedWorker that introduces switchboard popups to each other.
//
// Each Port Pair tab opens its own switchboard popup on this origin. The popups are top-level windows on the same
// origin, so they all reach this one worker (a SharedWorker inside a cross-site iframe would be partitioned per
// top-level site, which is why the switchboard is a popup and not a hidden frame). When two popups are registered,
// the worker creates a MessageChannel and gives one end to each; the popups pass their end on to the tab that opened
// them. After that the two tabs talk over the channel directly and nothing here sees their messages.
//
// Liveness: a closed popup sends no event, so each popup holds a Web Lock named after its id and the worker queues a
// request for the same lock. The request is granted only when the popup is gone.
const peers = new Map(); // id -> { port, host, label, title, at }

function roster() {
  const list = [...peers.entries()].map(([id, p]) => ({ id, host: p.host, label: p.label, title: p.title, at: p.at }));
  for (const p of peers.values()) p.port.postMessage({ t: "roster", list });
}

function introduce(a, b) {
  const A = peers.get(a), B = peers.get(b);
  if (!A || !B || a === b) return;
  const { port1, port2 } = new MessageChannel();
  A.port.postMessage({ t: "peer", id: b, host: B.host, label: B.label }, [port1]);
  B.port.postMessage({ t: "peer", id: a, host: A.host, label: A.label }, [port2]);
}

function watch(id) {
  if (!self.navigator.locks) return;
  navigator.locks.request("port-pair:" + id, () => {
    if (peers.delete(id)) roster();
  });
}

onconnect = (e) => {
  const port = e.ports[0];
  port.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.t === "register") {
      const fresh = !peers.has(m.id);
      peers.set(m.id, { port, host: m.host, label: m.label, title: m.title, at: Date.now() });
      if (fresh) watch(m.id); // the popup took its lock before registering
      roster();
      // Pair the newcomer with the most recent other registrant.
      const other = [...peers.entries()].filter(([id]) => id !== m.id).sort((x, y) => y[1].at - x[1].at)[0];
      if (other) introduce(m.id, other[0]);
    } else if (m.t === "pair") {
      introduce(m.id, m.with);
    } else if (m.t === "bye") {
      if (peers.delete(m.id)) roster();
    }
  };
  port.start();
};
