// The stand-in server. It loads the same vm.wasm as the page and uses its srv_* half: it generates the book, sends
// it once, then plays other users, pushing one edit at a time every few hundred milliseconds. The page applies
// exactly what arrives here and nothing else.
import { loadModule } from "./vm.js";

let m = null;
let feed = 0;
let sent = 0;

async function gzipSize(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

// Edits arrive at random gaps between `min` and `max` ms, with an occasional pair close together.
function tick(min, max) {
  const gap = min + Math.random() * (max - min);
  feed = setTimeout(() => {
    const n = Math.random() < 0.12 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const json = m.out(m.x.srv_edit());
      postMessage({ type: "edit", json, n: ++sent, at: performance.now() });
    }
    tick(min, max);
  }, gap);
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
    } else if (msg.type === "feed") {
      clearTimeout(feed);
      feed = 0;
      if (msg.on) tick(msg.min || 180, msg.max || 520);
    }
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.stack || err) });
  }
};
