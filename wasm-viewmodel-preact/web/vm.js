// A thin wrapper over vm.wasm's C ABI. The same module serves as the browser's ViewModel (vm_* exports) and, in
// server-worker.js, as the stand-in server (srv_* exports). Strings go in through alloc/dealloc; every answer is
// JSON in one output buffer, read once per call.
const enc = new TextEncoder();
const dec = new TextDecoder();

// A module whose one function uses SIMD (i8x16.splat, i8x16.popcnt), as in wasm-feature-detect; browsers without
// SIMD reject it.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0,
  65, 0, 253, 15, 253, 98, 11]);
export const hasSimd = () => { try { return WebAssembly.validate(SIMD_PROBE); } catch (e) { return false; } };

// ?wasm=vm.wasm or ?wasm=vm-simd.wasm picks a build; otherwise SIMD where the browser has it.
export function wasmName() {
  const want = typeof location !== "undefined" ? new URLSearchParams(location.search).get("wasm") : null;
  if (want === "vm.wasm" || want === "vm-simd.wasm") return want;
  return hasSimd() ? "vm-simd.wasm" : "vm.wasm";
}

export async function loadModule(url = new URL("./" + wasmName(), import.meta.url)) {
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

export const ACTIONS = ["claim", "advance", "lose", "reopen"];

// The ViewModel as the view sees it. Each method either changes VM state (no return) or returns what crossed the
// boundary; `frame()` is the one read per update and reports how long each part of it took.
export class ViewModel {
  constructor(m) { this.m = m; this.x = m.x; }

  load(bytes) {
    const n = this.m.withBytes(bytes, (p, l) => this.x.vm_load(p, l));
    if (n < 0) throw new Error("vm_load could not parse the book");
    return n;
  }
  setQuery(q) { this.m.withStr(q, (p, l) => this.x.vm_set_query(p, l)); }
  setStage(i) { this.x.vm_set_stage(i); }
  setSort(i) { this.x.vm_set_sort(i); }
  setOffset(o) { this.x.vm_set_offset(o); }
  setWindow(w) { this.x.vm_set_window(w); }
  select(id) { this.x.vm_select(id); }
  setRole(manager) { this.x.vm_set_role(manager ? 1 : 0); }
  memoryBytes() { return this.x.memory.buffer.byteLength; }
  heapBytes() { return { live: this.x.vm_heap_live(), peak: this.x.vm_heap_peak() }; }
  setStrategy(k) { this.x.vm_set_strategy(k); }
  weigh() { return JSON.parse(this.m.out(this.x.vm_weigh())); }

  dispatch(action, intent) {
    const i = ACTIONS.indexOf(action);
    const len = this.m.withStr(intent, (p, l) => this.x.vm_dispatch(i, p, l));
    return this.m.out(len);
  }
  apply(json) { return this.m.withStr(json, (p, l) => this.x.vm_apply(p, l)); }

  // One update's read: run the query if anything changed, serialize the snapshot in Rust, decode it, parse it.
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
      cost: { query: ran ? t1 - t0 : 0, ran: !!ran, serialize: t2 - t1, decode: t3 - t2, parse: t4 - t3, bytes: len },
    };
  }
}
