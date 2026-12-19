// The stand-in server. It loads the same vm.wasm as the page and uses its srv_* half: it generates the book,
// sends it once, checks each command with the same `transition` the page's offers come from, and pushes every
// confirmed row back. `latency` delays each answer, the way a network would.
import { loadModule } from "./vm.js";

let m = null;
let latency = 150;
let others = 0;

const later = (f) => setTimeout(f, latency);
const send = (json) => postMessage({ type: "reply", json });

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
      m = await loadModule(new URL("./" + msg.wasm, import.meta.url));
      m.x.srv_init(msg.seed >>> 0, 0, msg.n);
      const t1 = performance.now();
      const len = m.x.srv_book();
      const bytes = m.outBytes(len).slice();
      const t2 = performance.now();
      const gz = await gzipSize(bytes);
      postMessage({ type: "book", bytes, gz, generateMs: t1 - t0, serializeMs: t2 - t1 }, [bytes.buffer]);
    } else if (msg.type === "command") {
      // The command is checked when it arrives (after half the latency) and the answer takes the other half.
      setTimeout(() => {
        const reply = m.out(m.withStr(msg.json, (p, l) => m.x.srv_handle(p, l)));
        setTimeout(() => send(reply), latency / 2);
      }, latency / 2);
    } else if (msg.type === "touch") {
      // Someone else edits this row now; the page hears about it one latency later.
      const len = m.x.srv_other(msg.id);
      if (len) { const reply = m.out(len); later(() => send(reply)); }
    } else if (msg.type === "latency") {
      latency = msg.ms;
    } else if (msg.type === "others") {
      clearInterval(others);
      others = msg.every ? setInterval(() => {
        const len = m.x.srv_other(-1);
        if (len) { const reply = m.out(len); later(() => send(reply)); }
      }, msg.every) : 0;
    }
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.stack || err) });
  }
};
