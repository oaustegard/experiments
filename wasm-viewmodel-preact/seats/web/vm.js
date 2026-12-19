// A thin wrapper over vm.wasm's C ABI. The same module serves as the page's ViewModel (vm_* exports) and, in
// server-worker.js, as the stand-in server (srv_* exports). Strings go in through alloc/dealloc; JSON answers come
// out of one output buffer. The seat map is the exception: its per-seat bytes are read in place from WASM memory.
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

export class ViewModel {
  constructor(m) { this.m = m; this.x = m.x; }

  init() {
    this.n = this.x.vm_init();
    this.layout = JSON.parse(this.m.out(this.x.vm_layout()));
    this.ptr = { state: this.x.vm_ptr(0), heat: this.x.vm_ptr(1), x: this.x.vm_ptr(2), y: this.x.vm_ptr(3), tier: this.x.vm_ptr(4), price: this.x.vm_ptr(5) };
    return this.n;
  }

  // The per-seat arrays as typed views on WASM memory. Memory can grow (and detach older buffers), so a view is
  // made fresh for each frame; making one copies nothing.
  views() {
    const b = this.x.memory.buffer, n = this.n, p = this.ptr;
    return {
      state: new Uint8Array(b, p.state, n), heat: new Uint8Array(b, p.heat, n),
      x: new Float32Array(b, p.x, n), y: new Float32Array(b, p.y, n),
      tier: new Uint8Array(b, p.tier, n), price: new Uint16Array(b, p.price, n),
    };
  }

  setText(q) { this.m.withStr(q, (p, l) => this.x.vm_set_text(p, l)); }
  setMaxPrice(p) { this.x.vm_set_max_price(p); }
  setAisle(on) { this.x.vm_set_aisle(on ? 1 : 0); }
  setAccessOnly(on) { this.x.vm_set_access_only(on ? 1 : 0); }
  setN(n) { this.x.vm_set_n(n); }
  setGroup(fan, access) { this.x.vm_set_group(fan ? 1 : 0, access ? 1 : 0); }
  setNow(ms) { this.x.vm_set_now(Math.max(0, Math.round(ms))); }
  select(id) { this.x.vm_select(id); }
  pick(x, y, r) { return this.x.vm_pick(x, y, r); }
  tick(dt) { this.x.vm_tick(Math.round(dt)); }
  refresh() { return this.x.vm_refresh(); }
  reset() { this.x.vm_reset(); }
  best() { return this.x.vm_best(); }
  memoryBytes() { return this.x.memory.buffer.byteLength; }

  inspect(id) {
    const len = this.x.vm_inspect(id);
    return len ? JSON.parse(this.m.out(len)) : null;
  }
  applyDeltas(bytes) { return bytes.length ? this.m.withBytes(bytes, (p, l) => this.x.vm_apply_deltas(p, l)) : 0; }
  applyReply(json) { return this.m.withStr(json, (p, l) => this.x.vm_apply_reply(p, l)); }
  applyServer(json) { return this.m.withStr(json, (p, l) => this.x.vm_apply_server(p, l)); }

  // Commands come back as the JSON to send, or null when the rule does not offer them. The ledger is untouched.
  take(seat) { return this.m.out(this.x.vm_take(seat)); }
  release(seat) { return this.m.out(this.x.vm_release(seat)); }
  buy() { return this.m.out(this.x.vm_buy()); }

  // One update's read: bring the state bytes up to date, serialize the snapshot in Rust, decode it, parse it.
  frame() {
    const t0 = performance.now();
    const ran = this.x.vm_refresh();
    const t1 = performance.now();
    const len = this.x.vm_snapshot();
    const t2 = performance.now();
    const text = this.m.out(len);
    const t3 = performance.now();
    const snap = JSON.parse(text);
    const t4 = performance.now();
    return {
      snap,
      cost: { refresh: ran ? t1 - t0 : 0, ran: !!ran, serialize: t2 - t1, decode: t3 - t2, parse: t4 - t3, bytes: len, vm: t4 - t0 },
    };
  }
}
