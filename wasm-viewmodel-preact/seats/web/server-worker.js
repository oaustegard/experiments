// The stand-in server. It loads the same vm.wasm as the page and runs its srv_* half: the crowd of bots, the
// authoritative ledger, and the commit guard for the user's commands. Every message to the page waits half the
// latency and every command waits half before it is checked, the way a network would. The page hears about each
// seat change as a versioned delta; nothing else changes the page's ledger.
import { loadModule } from "./vm.js";

let m = null;
let latency = 140;
let timer = 0;
let last = 0;
let seed = 20261219;
let n = 0;
let resetTimer = 0;

const later = (f) => (latency > 0 ? setTimeout(f, latency / 2) : f());
const post = (msg, transfer) => later(() => postMessage(msg, transfer));

function bookBytes() {
  return m.outBytes(m.x.srv_book()).slice();
}

function tick() {
  const now = performance.now();
  const dt = Math.min(250, Math.max(1, Math.round(now - last)));
  last = now;
  const t0 = performance.now();
  const deltas = m.outBytes(m.x.srv_tick(dt)).slice();
  const stats = m.out(m.x.srv_stats());
  const s = JSON.parse(stats);
  const ms = performance.now() - t0;
  post({ type: "tick", deltas, stats, now: s.now, commits: s.commits, sold: s.sold, ms, seats: deltas.length / 16 }, [deltas.buffer]);
  if (!resetTimer && s.sold >= 0.9 * s.n) {
    post({ type: "soldout", in: 12000 });
    resetTimer = setTimeout(newDrop, 12000);
  }
}

function newDrop() {
  resetTimer = 0;
  seed = (seed * 1664525 + 1013904223) >>> 0;
  m.x.srv_reset(seed, 0);
  post({ type: "reset" });
}

onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") {
      const t0 = performance.now();
      m = await loadModule();
      seed = msg.seed >>> 0;
      n = m.x.srv_init(seed, 0);
      m.x.srv_set_user(msg.fan ? 1 : 0, msg.access ? 1 : 0);
      if (msg.pace && msg.pace !== 1) m.x.srv_set_scale(msg.pace);
      latency = msg.latency ?? latency;
      post({ type: "ready", n, book: bookBytes(), initMs: performance.now() - t0 });
      last = performance.now();
      timer = setInterval(tick, 40);
    } else if (msg.type === "command") {
      // The command is checked when it arrives (after half the latency) and the answer takes the other half.
      later(() => {
        const t0 = performance.now();
        const reply = m.out(m.withStr(msg.json, (p, l) => m.x.srv_handle(p, l)));
        post({ type: "reply", json: reply, ms: performance.now() - t0 });
      });
    } else if (msg.type === "snipe") {
      // Someone else takes this seat now. The page hears about it one latency later, with the next delta.
      m.x.srv_snipe(msg.seat);
    } else if (msg.type === "latency") {
      latency = msg.ms;
    } else if (msg.type === "user") {
      m.x.srv_set_user(msg.fan ? 1 : 0, msg.access ? 1 : 0);
    } else if (msg.type === "pace") {
      m.x.srv_set_scale(msg.k);
    } else if (msg.type === "reset") {
      clearTimeout(resetTimer);
      newDrop();
    } else if (msg.type === "bench") {
      // A separate worker measures the ceiling: `n` bot attempts back to back, no clock between them.
      clearInterval(timer);
      const mm = m || (m = await loadModule());
      mm.x.srv_init(1, 0);
      const t0 = performance.now();
      const landed = mm.x.srv_bench(msg.n);
      postMessage({ type: "bench", landed, attempts: msg.n, ms: performance.now() - t0 });
    }
  } catch (err) {
    postMessage({ type: "error", message: String((err && err.stack) || err) });
  }
};
