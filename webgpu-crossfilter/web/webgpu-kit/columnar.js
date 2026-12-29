// Columnar ops for WebGPU: turn Arrow-layout column buffers into sortable 32-bit codes, cut the codes into
// histogram bins, and keep a crossfilter over them: one histogram per column, each counting the rows that pass
// every OTHER column's filter. The rows stay on the GPU; a filter step reads back only the counts.
//
//   const cf = await CrossFilter.create(device, { rows, slots: 8, bins: 64 });
//   cf.define(0, { type: "f64", edges: Uint32Array.from([10, 20, 30], (v) => codeOf("f64", v)) });
//   for (const [c, { start, n }] of cf.chunks.entries()) cf.load(0, c, values.subarray(start, start + n), validityBits);
//   cf.setRange(0, codeOf("f64", 12), codeOf("f64", 25));
//   const { selected, counts } = await cf.count();        // counts[slot * bins + bin]
//
// Codes. Every value becomes a u32 that sorts as the value does, so one integer comparison serves every type.
//   integers, dates and timestamps (i8 to u64): (value - base) >> shift. Pass the column's minimum as `base` and
//     codeShift(min, max) as `shift`, which is 0 unless the column spans 2^32 - 1 or more.
//   f32: its bits, flipped so that they sort. f64: the largest f32 at or below it, then the same.
//   null and NaN: NULL_CODE, the largest u32, which no range filter matches.
// An f64 or a shifted integer loses its low bits, so put bin edges and filter bounds on values that have a code of
// their own: snap() returns the largest one at or below a value. For a snapped bound b, value >= b exactly when
// code >= codeOf(b), and a filter on codes then selects the same rows as the comparison on the original values.
import { compile } from "./retrieval.js";

export const NULL_CODE = 0xffffffff;
export const COLUMN_TYPES = { bool: 1, i8: 8, u8: 8, i16: 16, u16: 16, i32: 32, u32: 32, f32: 32, i64: 64, u64: 64, f64: 64 };   // bits a value
const isFloat = (t) => t === "f32" || t === "f64";

// ---- the code of one value, on the CPU ------------------------------------------------------
const F = new Float32Array(1), B = new Uint32Array(F.buffer);
const floorF32 = (v) => {                                   // the largest f32 <= v
  F[0] = v;
  if (F[0] > v) { if (F[0] > 0) B[0] -= 1; else if (F[0] === 0) B[0] = 0x80000001; else B[0] += 1; }
  return F[0];
};
export const codeShift = (min, max) => { let s = 0; for (let r = BigInt(max) - BigInt(min); r >> BigInt(s) >= 0xffffffffn; s++); return s; };
// Integers go in as a BigInt or an integral number; a value under `base` gets code 0, one over the top NULL_CODE.
export function codeOf(type, v, { base = 0n, shift = 0 } = {}) {
  if (isFloat(type)) {
    if (Number.isNaN(v)) return NULL_CODE;
    F[0] = floorF32(v) + 0;                                 // + 0 turns -0 into 0
    return B[0] >>> 31 ? ~B[0] >>> 0 : (B[0] | 0x80000000) >>> 0;
  }
  const d = BigInt(v) - BigInt(base);
  if (d < 0n) return 0;
  const c = d >> BigInt(shift);
  return c >= 0xffffffffn ? NULL_CODE : Number(c);
}
export function snap(type, v, { base = 0n, shift = 0 } = {}) {
  if (isFloat(type)) return floorF32(v);
  const s = BigInt(shift), b = BigInt(base);
  return (((BigInt(v) - b) >> s) << s) + b;
}

// ---- shaders ----------------------------------------------------------------------------------
const LOAD = {
  bool: "return vec2u((raw[i >> 5u] >> (i & 31u)) & 1u, 0u);",
  u8: "return vec2u((raw[i >> 2u] >> ((i & 3u) * 8u)) & 255u, 0u);",
  i8: "let v = bitcast<i32>(raw[i >> 2u] << (24u - (i & 3u) * 8u)) >> 24u; return vec2u(bitcast<u32>(v), bitcast<u32>(v >> 31u));",
  u16: "return vec2u((raw[i >> 1u] >> ((i & 1u) * 16u)) & 65535u, 0u);",
  i16: "let v = bitcast<i32>(raw[i >> 1u] << (16u - (i & 1u) * 16u)) >> 16u; return vec2u(bitcast<u32>(v), bitcast<u32>(v >> 31u));",
  u32: "return vec2u(raw[i], 0u);",
  i32: "return vec2u(raw[i], bitcast<u32>(bitcast<i32>(raw[i]) >> 31u));",
  f32: "return vec2u(raw[i], 0u);",
};
LOAD.u64 = LOAD.i64 = LOAD.f64 = "return vec2u(raw[2u * i], raw[2u * i + 1u]);";     // (low word, high word)

const CODE_INT = /* wgsl */ `
fn code(v: vec2u) -> u32 {                              // (v - base) >> shift on 64 bits
  let lo = v.x - p.base.x;
  let hi = v.y - p.base.y - select(0u, 1u, v.x < p.base.x);
  if (p.shift == 0u) { return lo; }
  if (p.shift >= 32u) { return hi >> (p.shift - 32u); }
  return (lo >> p.shift) | (hi << (32u - p.shift));
}`;
// Integer arithmetic only: WGSL lets an implementation assume that no float is NaN or infinite.
const SORTABLE = /* wgsl */ `
fn sortable(neg: bool, mag: u32) -> u32 {               // mag: the f32's bits without its sign
  if (mag > 0x7f800000u) { return NULL_CODE; }          // NaN
  if (neg && mag != 0u) { return 0x7fffffffu - mag; }
  return mag | 0x80000000u;
}`;
const CODE_F32 = SORTABLE + /* wgsl */ `
fn code(v: vec2u) -> u32 { return sortable((v.x >> 31u) == 1u, v.x & 0x7fffffffu); }`;
const CODE_F64 = SORTABLE + /* wgsl */ `
fn code(v: vec2u) -> u32 {                              // round toward -infinity to f32
  let neg = (v.y >> 31u) == 1u;
  let e = i32((v.y >> 20u) & 0x7ffu);
  let frac = v.y & 0xfffffu;
  if (e == 0x7ff) { return sortable(neg, select(0x7f800000u, 0x7fffffffu, (frac | v.x) != 0u)); }
  if (e == 0 && (frac | v.x) == 0u) { return 0x80000000u; }
  let top = (frac << 3u) | (v.x >> 29u);                // the 23 fraction bits an f32 keeps
  var lost = (v.x & 0x1fffffffu) != 0u;
  var mag: u32;
  if (e > 1150) { mag = 0x7f7fffffu; lost = true; }     // beyond the largest f32
  else if (e >= 897) { mag = (u32(e - 896) << 23u) | top; }
  else {                                                // an f32 subnormal, or smaller than all of them
    let s = u32(897 - e);
    let m = top | 0x800000u;
    if (s > 23u) { mag = 0u; lost = true; }
    else { mag = m >> s; lost = lost || (m & ((1u << s) - 1u)) != 0u; }
  }
  return sortable(neg, mag + select(0u, 1u, neg && lost));
}`;

// Every per-row shader below runs PER rows an invocation, so a chunk needs at most rows / (WG * PER) workgroups.
const WG = 256, PER = 4;
const ROWS = (body) => /* wgsl */ `
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) id: vec3u) {
  for (var k = 0u; k < ${PER}u; k++) {
    let i = id.x * ${PER}u + k;
    if (i >= p.n) { return; }
    ${body}
  }
}`;
export const encodeWGSL = ({ type }) => /* wgsl */ `
const NULL_CODE = ${NULL_CODE}u;
struct P { n: u32, nulls: u32, shift: u32, pad: u32, base: vec2u, pad2: vec2u }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> raw: array<u32>;      // the Arrow value buffer
@group(0) @binding(2) var<storage, read> valid: array<u32>;    // the Arrow validity bits, 1 = present
@group(0) @binding(3) var<storage, read_write> codes: array<u32>;
fn load(i: u32) -> vec2u { ${LOAD[type]} }
${type === "f64" ? CODE_F64 : type === "f32" ? CODE_F32 : CODE_INT}
${ROWS(`if (p.nulls == 1u && ((valid[i >> 5u] >> (i & 31u)) & 1u) == 0u) { codes[i] = NULL_CODE; } else { codes[i] = code(load(i)); }`)}`;

// A code's bin is the number of edges at or below it, so m sorted edges make m + 1 bins and both end bins are open.
// Edges 1, 2, ..., k turn dictionary codes into themselves, with every code from k up in bin k. Nulls go in the
// last bin. A lane word holds four columns' bins for one row, a byte each.
export const binWGSL = ({ bins }) => /* wgsl */ `
struct P { n: u32, edges: u32, shift: u32, pad: u32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> codes: array<u32>;
@group(0) @binding(2) var<storage, read> edges: array<u32>;
@group(0) @binding(3) var<storage, read_write> lanes: array<u32>;
${ROWS(`let c = codes[i];
    var lo = 0u; var hi = p.edges;
    while (lo < hi) { let m = (lo + hi) >> 1u; if (edges[m] <= c) { lo = m + 1u; } else { hi = m; } }
    let b = select(lo, ${bins - 1}u, c == ${NULL_CODE}u);
    lanes[i] = (lanes[i] & ~(255u << p.shift)) | (b << p.shift);`)}`;

// fail[row] has bit s set when the row fails slot s's filter. mode 0 clears the bit in every row; 1 keeps codes in
// [lo, hi); 2 keeps the bins in a 256-bit set, and reads lanes instead of codes.
export const filterWGSL = () => /* wgsl */ `
struct P { n: u32, mode: u32, lo: u32, hi: u32, bit: u32, shift: u32, pad: vec2u, keep: array<vec4u, 2> }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> fail: array<u32>;
fn fails(v: u32) -> bool {
  if (p.mode == 0u) { return false; }
  if (p.mode == 1u) { return v < p.lo || v >= p.hi; }
  let b = (v >> p.shift) & 255u;
  return ((p.keep[b >> 7u][(b >> 5u) & 3u] >> (b & 31u)) & 1u) == 0u;
}
${ROWS(`fail[i] = select(fail[i] & ~p.bit, fail[i] | p.bit, fails(src[i]));`)}`;

// The histograms of up to 16 slots in one pass over the rows. A row that fails nothing counts in every slot, a row
// that fails exactly one filter counts in that slot alone, and any other row counts nowhere.
export const crossShared = ({ groups, bins }) => (groups * 4 * bins + 1) * 4;
const COUNT_PER = 64;                                     // rows an invocation
export const crossCountWGSL = ({ groups, bins, per = COUNT_PER }) => /* wgsl */ `
const COLS = ${groups * 4}u; const BINS = ${bins}u; const N = COLS * BINS;
struct P { n: u32, used: u32, first: u32, pad: u32 }     // used: bit s set when slot first + s holds a column
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> fail: array<u32>;
@group(0) @binding(2) var<storage, read_write> total: array<atomic<u32>>;   // total[0]: rows that pass every filter
${Array.from({ length: groups }, (_, g) => `@group(0) @binding(${3 + g}) var<storage, read> lanes${g}: array<u32>;`).join("\n")}
var<workgroup> wb: array<atomic<u32>, N>;
var<workgroup> pass_all: atomic<u32>;
fn lane(g: u32, i: u32) -> u32 {
  switch (g) {
    ${Array.from({ length: groups - 1 }, (_, g) => `case ${g + 1}u: { return lanes${g + 1}[i]; }`).join("\n    ")}
    default: { return lanes0[i]; }
  }
}
@compute @workgroup_size(${WG})
fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) t: u32) {
  for (var k = 0u; k < ${per}u; k++) {
    let i = (w.x * ${per}u + k) * ${WG}u + t;
    if (i >= p.n) { break; }
    let f = fail[i];
    if (f == 0u) {
      atomicAdd(&pass_all, 1u);
      ${Array.from({ length: groups }, (_, g) => `{ let v = lanes${g}[i];
        ${[0, 1, 2, 3].map((c) => `if ((p.used & ${2 ** (g * 4 + c)}u) != 0u) { atomicAdd(&wb[${(g * 4 + c) * bins}u + ((v >> ${c * 8}u) & 255u)], 1u); }`).join("\n        ")} }`).join("\n      ")}
    } else if ((f & (f - 1u)) == 0u) {
      let s = firstTrailingBit(f) - p.first;
      if (s < COLS && ((p.used >> s) & 1u) == 1u) { atomicAdd(&wb[s * BINS + ((lane(s >> 2u, i) >> ((s & 3u) * 8u)) & 255u)], 1u); }
    }
  }
  workgroupBarrier();
  if (t == 0u && p.first == 0u) { atomicAdd(&total[0], atomicLoad(&pass_all)); }
  for (var b = t; b < N; b += ${WG}u) {
    let c = atomicLoad(&wb[b]);
    if (c != 0u) { atomicAdd(&total[1u + p.first * BINS + b], c); }
  }
}`;

// ---- the crossfilter --------------------------------------------------------------------------
const U = () => GPUBufferUsage;
const words = (a) => {   // the bytes of a typed array as whole u32s (writeBuffer takes multiples of 4)
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  if (u.byteLength % 4 === 0) return u;
  const w = new Uint8Array(Math.ceil(u.byteLength / 4) * 4); w.set(u); return w;
};

export class CrossFilter {
  // slots: how many columns can be loaded at once, up to 32. bins: histogram length per slot, up to 256, the last
  // one for nulls. Rows are cut into chunks of chunkRows with buffers of their own, so the row count is bounded by
  // memory and not by the size limit of one binding.
  static async create(device, { rows, slots = 16, bins = 64, chunkRows = 1 << 22 }) {
    if (!(rows > 0)) throw new RangeError("CrossFilter: rows must be positive");
    if (slots < 1 || slots > 32) throw new RangeError("CrossFilter: 1 to 32 slots");
    if (bins < 2 || bins > 256) throw new RangeError("CrossFilter: 2 to 256 bins");
    const cf = new CrossFilter();
    Object.assign(cf, { device, rows, bins, chunkRows: Math.min(chunkRows, Math.floor(device.limits.maxStorageBufferBindingSize / 8), 65535 * WG * PER) });
    cf.groups = Math.ceil(slots / 4); cf.slots = cf.groups * 4;
    cf.columns = Array(cf.slots).fill(null);
    cf.encoders = {};                                     // compiled per type, on first use
    const G = Math.min(4, Math.max(1, Math.floor((device.limits.maxComputeWorkgroupStorageSize / 4 - 1) / (4 * bins))), device.limits.maxStorageBuffersPerShaderStage - 2);
    cf.passes = [];
    for (let g = 0; g < cf.groups; g += G) cf.passes.push({ first: g, groups: Math.min(G, cf.groups - g) });
    const sizes = [...new Set(cf.passes.map((p) => p.groups))];
    const [[bin], [filter], ...count] = await Promise.all([compile(device, binWGSL({ bins })), compile(device, filterWGSL()), ...sizes.map((groups) => compile(device, crossCountWGSL({ groups, bins })))]);
    cf.pipes = { bin, filter };
    for (const p of cf.passes) p.pipe = count[sizes.indexOf(p.groups)][0];
    cf.outWords = 1 + cf.slots * bins;
    cf.out = cf._buf(cf.outWords * 4, U().STORAGE | U().COPY_SRC | U().COPY_DST);
    cf.zero = cf._buf(16, U().STORAGE);
    cf.staging = [];
    cf.chunks = [];
    for (let start = 0; start < rows; start += cf.chunkRows) {
      const n = Math.min(cf.chunkRows, rows - start);
      const k = { start, n, fail: cf._buf(n * 4, U().STORAGE), lanes: Array.from({ length: cf.groups }, () => cf._buf(n * 4, U().STORAGE)) };
      k.count = cf.passes.map((p) => {
        const u = cf._buf(16, U().UNIFORM | U().COPY_DST);
        return { u, bg: cf._bind(p.pipe, [u, k.fail, cf.out, ...k.lanes.slice(p.first, p.first + p.groups)]) };
      });
      cf.chunks.push(k);
    }
    cf.dirty = new Set();
    cf._used();
    return cf;
  }
  _buf(size, usage) { return this.device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage }); }
  _bind(pipe, bufs) { return this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) }); }
  _run(enc, pipe, bg, groups) { const p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(groups); p.end(); }
  _used() {
    for (const k of this.chunks) this.passes.forEach((p, j) => {
      let used = 0;
      for (let s = 0; s < p.groups * 4; s++) if (this.columns[p.first * 4 + s]) used |= 1 << s;
      this.device.queue.writeBuffer(k.count[j].u, 0, new Uint32Array([k.n, used, p.first * 4, 0]));
    });
  }
  // GPU memory for `columns` columns of which `coded` keep their codes
  static bytes({ rows, slots = 16, coded = slots }) { return rows * 4 * (1 + Math.ceil(slots / 4) + coded); }

  // Put a column in a slot. edges: sorted codes, at most bins - 2 of them (see binWGSL). codes: false drops the codes
  // once they are binned, which saves 4 bytes a row and leaves the column with bin filters only (setBins).
  async define(slot, { type, base = 0n, shift = 0, edges, codes = true }) {
    if (!(type in COLUMN_TYPES)) throw new TypeError(`CrossFilter: no column type ${type}`);
    if (edges.length > this.bins - 2) throw new RangeError(`CrossFilter: ${edges.length} edges, at most ${this.bins - 2}`);
    if (this.columns[slot]) this.remove(slot);
    this.encoders[type] ??= compile(this.device, encodeWGSL({ type })).then(([p]) => p);
    const encoder = await this.encoders[type];
    const col = { type, base: BigInt.asUintN(64, BigInt(base)), shift, encoder, edges: Uint32Array.from(edges), keep: codes, codes: [], filter: { mode: 0 } };
    col.u = this.chunks.map(() => this._buf(64, U().UNIFORM | U().COPY_DST));
    this.columns[slot] = col;
    this._used();
  }
  // One chunk of a column, as Arrow lays it out: `values` holds chunk.n values (bits for bool), `valid` the validity
  // bits as a Uint8Array or Uint32Array, or null when nothing is missing.
  load(slot, chunk, values, valid = null) {
    const col = this.columns[slot], k = this.chunks[chunk], q = this.device.queue, S = U().STORAGE | U().COPY_DST;
    const need = Math.ceil((k.n * COLUMN_TYPES[col.type]) / 8), bits = Math.ceil(k.n / 8);
    if (values.byteLength < need) throw new RangeError(`CrossFilter: ${values.byteLength} bytes of ${col.type}, chunk ${chunk} needs ${need}`);
    if (valid && valid.byteLength < bits) throw new RangeError(`CrossFilter: ${valid.byteLength} bytes of validity, chunk ${chunk} needs ${bits}`);
    const v = words(values), raw = this._buf(v.byteLength, S), codes = this._buf(k.n * 4, U().STORAGE | U().COPY_SRC), temps = [raw];
    q.writeBuffer(raw, 0, v);
    let mask = this.zero;
    if (valid) { const w = words(valid); mask = this._buf(w.byteLength, S); q.writeBuffer(mask, 0, w); temps.push(mask); }
    const u = this._buf(32, U().UNIFORM | U().COPY_DST); temps.push(u);
    q.writeBuffer(u, 0, new Uint32Array([k.n, valid ? 1 : 0, col.shift, 0, Number(col.base & 0xffffffffn), Number(col.base >> 32n), 0, 0]));
    const enc = this.device.createCommandEncoder();
    this._run(enc, col.encoder, this._bind(col.encoder, [u, raw, mask, codes]), Math.ceil(k.n / (WG * PER)));
    this._bin(enc, slot, chunk, codes, temps);
    q.submit([enc.finish()]);
    col.codes[chunk]?.destroy();
    if (col.keep) col.codes[chunk] = codes; else temps.push(codes);
    for (const t of temps) t.destroy();
    this.dirty.add(slot);
  }
  _bin(enc, slot, chunk, codes, temps) {
    const col = this.columns[slot], k = this.chunks[chunk], q = this.device.queue;
    const u = this._buf(16, U().UNIFORM | U().COPY_DST), e = this._buf(col.edges.byteLength, U().STORAGE | U().COPY_DST);
    q.writeBuffer(u, 0, new Uint32Array([k.n, col.edges.length, (slot & 3) * 8, 0]));
    if (col.edges.length) q.writeBuffer(e, 0, col.edges);
    this._run(enc, this.pipes.bin, this._bind(this.pipes.bin, [u, codes, e, k.lanes[slot >> 2]]), Math.ceil(k.n / (WG * PER)));
    temps.push(u, e);
  }
  // New bin edges for a loaded column that kept its codes.
  setEdges(slot, edges) {
    const col = this.columns[slot], temps = [];
    if (!col.keep) throw new Error("CrossFilter: this column dropped its codes");
    if (edges.length > this.bins - 2) throw new RangeError(`CrossFilter: ${edges.length} edges, at most ${this.bins - 2}`);
    col.edges = Uint32Array.from(edges);
    const enc = this.device.createCommandEncoder();
    this.chunks.forEach((_, c) => this._bin(enc, slot, c, col.codes[c], temps));
    this.device.queue.submit([enc.finish()]);
    for (const t of temps) t.destroy();
    if (col.filter.mode === 2) this.dirty.add(slot);
  }
  setRange(slot, lo, hi = NULL_CODE) {                     // keep lo <= code < hi
    if (!this.columns[slot].keep) throw new Error("CrossFilter: this column dropped its codes");
    this.columns[slot].filter = { mode: 1, lo, hi }; this.dirty.add(slot);
  }
  setBins(slot, list) {                                    // keep these bins
    const keep = new Uint32Array(8);
    for (const b of list) keep[b >> 5] |= 1 << (b & 31);
    this.columns[slot].filter = { mode: 2, keep }; this.dirty.add(slot);
  }
  clear(slot) { if (this.columns[slot].filter.mode) { this.columns[slot].filter = { mode: 0 }; this.dirty.add(slot); } }
  remove(slot) {                                           // its filter goes with it
    const col = this.columns[slot];
    if (!col) return;
    if (col.filter.mode) { col.filter = { mode: 0 }; const enc = this.device.createCommandEncoder(); this._filter(enc, slot); this.device.queue.submit([enc.finish()]); }
    for (const b of [...col.codes, ...col.u]) b?.destroy();
    this.columns[slot] = null; this.dirty.delete(slot);
    this._used();
  }
  _filter(enc, slot) {
    const col = this.columns[slot], f = col.filter;
    this.chunks.forEach((k, c) => {
      const u = new Uint32Array(16);
      u.set([k.n, f.mode, f.lo ?? 0, f.hi ?? 0, (1 << slot) >>> 0, (slot & 3) * 8]);
      if (f.keep) u.set(f.keep, 8);
      this.device.queue.writeBuffer(col.u[c], 0, u);
      const src = f.mode === 1 ? col.codes[c] : k.lanes[slot >> 2];
      this._run(enc, this.pipes.filter, this._bind(this.pipes.filter, [col.u[c], src, k.fail]), Math.ceil(k.n / (WG * PER)));
    });
  }
  // Apply the filters that changed, count, and read the counts back. Calls may overlap; each sees the filters set
  // before it.
  async count() {
    const enc = this.device.createCommandEncoder(), bytes = this.outWords * 4;
    for (const s of this.dirty) this._filter(enc, s);
    this.dirty.clear();
    enc.clearBuffer(this.out);
    for (const k of this.chunks) this.passes.forEach((p, j) => this._run(enc, p.pipe, k.count[j].bg, Math.ceil(k.n / (WG * COUNT_PER))));
    const rb = this.staging.pop() ?? this._buf(bytes, U().MAP_READ | U().COPY_DST);
    enc.copyBufferToBuffer(this.out, 0, rb, 0, bytes);
    this.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const a = new Uint32Array(rb.getMappedRange(0, bytes).slice(0));
    rb.unmap(); this.staging.push(rb);
    return { selected: a[0], counts: a.subarray(1) };
  }
  destroy() {
    for (const c of this.columns) if (c) for (const b of [...c.codes, ...c.u]) b?.destroy();
    for (const k of this.chunks) for (const b of [k.fail, ...k.lanes, ...k.count.map((c) => c.u)]) b.destroy();
    for (const b of [this.out, this.zero, ...this.staging]) b.destroy();
    this.columns = []; this.chunks = []; this.staging = [];
  }
}
