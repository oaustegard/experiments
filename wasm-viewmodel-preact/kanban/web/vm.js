// A thin wrapper over vm.wasm's C ABI. The same module serves as the Lead's ViewModel on the page (vm_* exports) and,
// in server-worker.js, as the server that runs the bots and every commit (srv_* exports). Strings go in through
// alloc/dealloc; every answer is JSON in one output buffer, read once per call.
const enc = new TextEncoder();
const dec = new TextDecoder();

export async function loadModule(url = new URL("./vm.wasm", import.meta.url)) {
  let instance;
  try {
    ({ instance } = await WebAssembly.instantiateStreaming(fetch(url), {}));
  } catch (e) {
    // A server that does not send application/wasm: fall back to a byte copy.
    const bytes = await (await fetch(url)).arrayBuffer();
    ({ instance } = await WebAssembly.instantiate(bytes, {}));
  }
  const x = instance.exports;
  const outBytes = (len) => new Uint8Array(x.memory.buffer, x.out_ptr(), len);
  const out = (len) => (len ? dec.decode(outBytes(len)) : null);
  const withBytes = (b, f) => {
    const p = x.alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    try { return f(p, b.length); } finally { x.dealloc(p, b.length); }
  };
  const withStr = (s, f) => withBytes(enc.encode(s), f);
  return { x, out, outBytes, withBytes, withStr };
}

// The ViewModel as the view sees it. Each method either changes VM state or returns what crossed the boundary.
// `frame()` is the one read per update (the snapshot) and reports how long each part of it took; `offers()` is the
// one extra call while a card is held.
export class ViewModel {
  constructor(m) { this.m = m; this.x = m.x; }

  load(bytes) {
    const n = this.m.withBytes(bytes, (p, l) => this.x.vm_load(p, l));
    if (n < 0) throw new Error("vm_load could not parse the book: " + this.m.out(-n));
    return n;
  }
  meta() { return JSON.parse(this.m.out(this.x.vm_meta())); }
  setWindow(n) { this.x.vm_set_window(n); }
  memoryBytes() { return this.x.memory.buffer.byteLength; }

  pick(id) { return this.x.vm_pick(id) === 1; }
  cancel() { this.x.vm_cancel(); }
  // The held card's offers against all five columns, and whether a bot has moved it since it was picked up.
  offers() {
    const t0 = performance.now();
    const len = this.x.vm_offers();
    const t1 = performance.now();
    if (!len) return null;
    const o = JSON.parse(this.m.out(len));
    o.ms = performance.now() - t0;
    o.vmMs = t1 - t0;
    return o;
  }
  // Drop the held card on a column. Returns the command to send to the server, or null when the page refused it
  // (the reason is in the next snapshot's intents) or it was dropped where it already is.
  drop(col, intent) {
    const len = this.m.withStr(intent, (p, l) => this.x.vm_drop(col, p, l));
    return this.m.out(len);
  }
  apply(json) { return this.m.withStr(json, (p, l) => this.x.vm_apply(p, l)); }

  // One update's read: serialize the snapshot in Rust, decode it, parse it.
  frame() {
    const t0 = performance.now();
    const len = this.x.vm_snapshot();
    const t1 = performance.now();
    const text = this.m.out(len);
    const t2 = performance.now();
    const snap = JSON.parse(text);
    const t3 = performance.now();
    return { snap, cost: { serialize: t1 - t0, decode: t2 - t1, parse: t3 - t2, bytes: len } };
  }
}
