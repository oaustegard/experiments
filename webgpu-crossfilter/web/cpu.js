// The same crossfilter in plain JavaScript, with CrossFilter's interface: the fallback where WebGPU is missing, the
// reference the GPU's counts are checked against, and the CPU's entry in the page's comparison. One instance holds
// one chunk of the rows; cpu-pool.js runs one per core.
const NULL_CODE = 0xffffffff;
const SIZE = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array };

function encode(type, bytes, n, base, shift, valid) {
  const out = new Uint32Array(n), at = [bytes.buffer, bytes.byteOffset, n];
  if (type === "f64" || type === "f32") {
    const src = type === "f64" ? new Float64Array(...at) : new Float32Array(...at);
    const f = new Float32Array(n), bits = new Int32Array(f.buffer);
    f.set(src);
    for (let i = 0; i < n; i++) {
      const v = src[i];
      if (v !== v) { out[i] = NULL_CODE; continue; }
      if (f[i] > v) { if (f[i] === 0) bits[i] = -2147483647; else bits[i] += f[i] > 0 ? -1 : 1; }   // round down
      out[i] = f[i] === 0 ? 0x80000000 : bits[i] < 0 ? ~bits[i] : bits[i] | 0x80000000;
    }
  } else if (type === "i64" || type === "u64") {
    const w = new Uint32Array(bytes.buffer, bytes.byteOffset, 2 * n), b = BigInt.asUintN(64, base), bl = Number(b & 0xffffffffn), bh = Number(b >> 32n);
    for (let i = 0; i < n; i++) {
      const l = w[2 * i] - bl, h = (w[2 * i + 1] - bh - (l < 0 ? 1 : 0)) >>> 0;   // l wraps to 32 bits below
      out[i] = shift === 0 ? l >>> 0 : shift >= 32 ? h >>> (shift - 32) : ((l >>> shift) | (h << (32 - shift))) >>> 0;
    }
  } else {
    const src = new SIZE[type](...at), b = Number(base), div = 2 ** shift;
    for (let i = 0; i < n; i++) out[i] = (src[i] - b) / div;
  }
  if (valid) for (let i = 0; i < n; i++) if (!((valid[i >> 3] >> (i & 7)) & 1)) out[i] = NULL_CODE;
  return out;
}

export class CpuFilter {
  constructor({ rows, slots = 16, bins = 64 }) {
    Object.assign(this, { rows, slots, bins, columns: Array(slots).fill(null), fail: new Uint32Array(rows), dirty: new Set() });
    this.chunks = [{ start: 0, n: rows }];
  }
  define(slot, { type, base = 0n, shift = 0, edges, codes = true }) {
    if (this.columns[slot]) this.remove(slot);
    this.columns[slot] = { type, base, shift, edges: Uint32Array.from(edges), keep: codes, codes: null, bin: new Uint8Array(this.rows), filter: { mode: 0 } };
    this.loop = null;
  }
  load(slot, _, bytes, valid) {
    const c = this.columns[slot], n = this.rows, codes = encode(c.type, bytes, n, c.base, c.shift, valid), e = c.edges, bin = c.bin;
    for (let i = 0; i < n; i++) {
      const v = codes[i];
      if (v === NULL_CODE) { bin[i] = this.bins - 1; continue; }
      let lo = 0, hi = e.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (e[m] <= v) lo = m + 1; else hi = m; }
      bin[i] = lo;
    }
    if (c.keep) c.codes = codes;
  }
  setRange(slot, lo, hi = NULL_CODE) { this.columns[slot].filter = { mode: 1, lo, hi }; this.dirty.add(slot); }
  setBins(slot, list) { const keep = new Uint8Array(256); for (const b of list) keep[b] = 1; this.columns[slot].filter = { mode: 2, keep }; this.dirty.add(slot); }
  clear(slot) { if (this.columns[slot]?.filter.mode) { this.columns[slot].filter = { mode: 0 }; this.dirty.add(slot); } }
  remove(slot) {
    if (!this.columns[slot]) return;
    this.clear(slot); this._filter(slot); this.dirty.delete(slot);
    this.columns[slot] = null; this.loop = null;
  }
  _filter(slot) {
    const c = this.columns[slot], f = c.filter, fail = this.fail, n = this.rows, bit = 1 << slot, off = ~bit;
    if (f.mode === 0) for (let i = 0; i < n; i++) fail[i] &= off;
    else if (f.mode === 1) { const v = c.codes, lo = f.lo, hi = f.hi; for (let i = 0; i < n; i++) fail[i] = v[i] < lo || v[i] >= hi ? fail[i] | bit : fail[i] & off; }
    else { const v = c.bin, keep = f.keep; for (let i = 0; i < n; i++) fail[i] = keep[v[i]] ? fail[i] & off : fail[i] | bit; }
  }
  // One pass over the rows, unrolled over the loaded columns.
  _loop() {
    const s = this.columns.flatMap((c, i) => (c ? [i] : []));
    return new Function("n", "fail", "h", "col", `${s.map((i) => `const b${i} = col[${i}].bin;`).join(" ")}
      let all = 0;
      for (let i = 0; i < n; i++) {
        const f = fail[i];
        if (f === 0) { all++; ${s.map((k) => `h[${k * this.bins} + b${k}[i]]++;`).join(" ")} }
        else if ((f & (f - 1)) === 0) switch (31 - Math.clz32(f)) { ${s.map((k) => `case ${k}: h[${k * this.bins} + b${k}[i]]++; break;`).join(" ")} }
      }
      return all;`);
  }
  count() {
    for (const s of this.dirty) this._filter(s);
    this.dirty.clear();
    const counts = new Uint32Array(this.slots * this.bins);
    this.loop ??= this._loop();
    return { selected: this.loop(this.rows, this.fail, counts, this.columns), counts };
  }
}
