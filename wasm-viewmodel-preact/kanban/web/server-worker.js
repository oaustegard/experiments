// The server. It loads the same vm.wasm as the page and uses its srv_* half: it generates the board and sends it once,
// runs the bots (one srv_tick at a time, at the speed the page asks for), checks each of the Lead's commands with the
// same rule the page's green and red columns come from, and pushes every committed change to the page. `latency`
// delays each message the way a network would; messages keep their order.
import { loadModule } from "./vm.js";

let m = null;
let latency = 120;
let speed = 1;
let autopilot = true;
let timer = 0;
let lastDue = 0;
const BASE_MS = 105;   // one bot step every BASE_MS / speed

// Deliver `json` to the page `delay` ms from now, never before an earlier message.
function deliver(json, delay) {
  const now = performance.now();
  const due = Math.max(now + delay, lastDue);
  lastDue = due;
  setTimeout(() => postMessage({ type: "reply", json }), due - now);
}

const ticks = { n: 0, ms: 0 };

function tick() {
  timer = 0;
  if (!m || speed <= 0) return;
  try {
    const t0 = performance.now();
    const len = m.x.srv_tick(autopilot ? 1 : 0);
    if (len) deliver(m.out(len), latency / 2);
    ticks.n++; ticks.ms += performance.now() - t0;
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.stack || err) });
    return;
  }
  schedule();
}
function schedule() {
  if (timer || !m || speed <= 0) return;
  // A little jitter so the agents do not tick like a metronome.
  timer = setTimeout(tick, (BASE_MS / speed) * (0.6 + Math.random() * 0.8));
}

async function gzipSize(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") {
      const t0 = performance.now();
      m = await loadModule();
      const cards = m.x.srv_init(msg.seed >>> 0, msg.n, msg.warm);
      const t1 = performance.now();
      const len = m.x.srv_book();
      const bytes = m.outBytes(len).slice();
      const t2 = performance.now();
      const gz = await gzipSize(bytes);
      postMessage({ type: "book", bytes, gz, cards, generateMs: t1 - t0, serializeMs: t2 - t1 }, [bytes.buffer]);
      schedule();
    } else if (msg.type === "command") {
      // The command is checked when it arrives (after half the latency) and the answer takes the other half.
      setTimeout(() => {
        const reply = m.out(m.withStr(msg.json, (p, l) => m.x.srv_handle(p, l)));
        deliver(reply, latency / 2);
      }, latency / 2);
    } else if (msg.type === "poke") {
      // A test hook: the card's claimer acts on it now, so a drop already on its way is raced by a bot.
      const len = m.x.srv_poke(msg.id);
      if (len) deliver(m.out(len), latency / 2);
      postMessage({ type: "poked", id: msg.id, ok: len > 0 });
    } else if (msg.type === "latency") {
      latency = msg.ms;
    } else if (msg.type === "speed") {
      speed = msg.value;
      clearTimeout(timer); timer = 0;
      schedule();
    } else if (msg.type === "autopilot") {
      autopilot = !!msg.on;
    } else if (msg.type === "ticks") {
      postMessage({ type: "ticks", n: ticks.n, ms: ticks.ms });
    }
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.stack || err) });
  }
};
