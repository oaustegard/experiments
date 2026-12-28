// JSON parser that runs on the GPU. Shaders and the tape format are in shaders.js.
//
//   const gj = await GpuJson.create(device);          // device: GPUDevice with the adapter's buffer limits
//   const tape = await gj.parse(bytes);               // { n, t0, t1 }; throws SyntaxError on invalid JSON
//                                                     // t0 and t1 view GPU-mapped memory: the next call on gj
//                                                     // empties them. parse(bytes, { copy: true }) to keep them
//   toJS(bytes, tape)                                 // tape.js: the same value JSON.parse returns
//   const col = await gj.column(bytes, "price");      // Float64Array of every "price": NaN where not a number
//
// One parse at a time per instance.
import { PARSE, COLUMN, BLOG, LANE, WG, PART, MAX_BYTES, MAX_TOKENS, ERRORS } from "./shaders.js";

const U = GPUBufferUsage;
const POW10 = Array.from({ length: 23 }, (_, i) => Number("1e" + i));
const td = new TextDecoder();

export function deviceDescriptor(adapter) {
  const l = adapter.limits;
  return {
    requiredFeatures: adapter.features.has("timestamp-query") ? ["timestamp-query"] : [],
    requiredLimits: { maxBufferSize: l.maxBufferSize, maxStorageBufferBindingSize: l.maxStorageBufferBindingSize },
  };
}

export class GpuJson {
  static async create(device) {
    const g = new GpuJson();
    g.device = device;
    g.buf = {}; g.size = {}; g.groups = new Map();
    g.pipes = {};
    g.tokensPerByte = 0.1;
    await g._compile(PARSE);
    g.maxBytes = Math.min(MAX_BYTES, device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) - 64;
    g.uni = device.createBuffer({ size: 80, usage: U.UNIFORM | U.COPY_DST });
    g.query = device.createBuffer({ size: 272, usage: U.UNIFORM | U.COPY_DST });
    if (device.features.has("timestamp-query")) {
      g.qs = device.createQuerySet({ type: "timestamp", count: 64 });
      g.qbuf = device.createBuffer({ size: 512, usage: U.QUERY_RESOLVE | U.COPY_SRC });
    }
    return g;
  }

  async _compile(shaders) {
    await Promise.all(Object.entries(shaders).map(async ([name, code]) => {
      if (this.pipes[name]) return;
      const module = this.device.createShaderModule({ code, label: name });
      const bad = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
      if (bad.length) throw new Error(`${name}: ` + bad.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; "));
      this.pipes[name] = await this.device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" }, label: name });
    }));
  }

  // A buffer of at least `bytes`, kept between parses. Growing one drops the cached bind groups.
  _need(name, bytes, usage = U.STORAGE | U.COPY_SRC | U.COPY_DST) {
    bytes = Math.max(256, Math.ceil(bytes / 256) * 256);
    if (this.size[name] >= bytes) return this.buf[name];
    if (bytes > this.device.limits.maxBufferSize) throw new RangeError(`${name} needs ${bytes} bytes, over this device's buffer limit`);
    this.buf[name]?.destroy();
    this.groups.clear();
    this.size[name] = bytes;
    return (this.buf[name] = this.device.createBuffer({ size: bytes, usage, label: name }));
  }

  _bind(pipe, map) {
    if (this.groups.has(pipe)) return this.groups.get(pipe);
    const entries = Object.entries(map).map(([b, r]) => ({ binding: +b, resource: { buffer: typeof r === "string" ? this.buf[r] : r } }));
    const g = this.device.createBindGroup({ layout: this.pipes[pipe].getBindGroupLayout(0), entries, label: pipe });
    this.groups.set(pipe, g);
    return g;
  }

  _alloc(n, cap) {
    const lanes = Math.ceil((Math.floor(n / 32) + 1) / 4), parts = Math.ceil(lanes / WG);
    this._need("src", (Math.floor(n / 32) + 1) * 32);
    this._need("lane1", parts * WG * 4); this._need("part1", parts * 4); this._need("carry1", parts * 4);
    this._need("lane2", parts * WG * 8); this._need("part2", parts * 8); this._need("carry2", parts * 8);
    this._need("masks", (Math.floor(n / 32) + 1) * 16);
    this._need("mid1", 1024); this._need("mid2", 2048);
    this._need("hdr", 16); this._need("err", 16);
    this._need("args", 96, U.STORAGE | U.INDIRECT);
    // the tree's levels: 256 entries a workgroup at levels 0, 4, 8; 64, 16 and 4 parents between them
    cap = Math.ceil(cap / 256) * 256;
    this._need("t0", cap * 4); this._need("t1", cap * 4);
    const lvl = new Uint32Array(16);
    let off = 0;
    for (let l = 0; l < 16; l++) {
      lvl[l] = off;
      off += Math.ceil(cap / 256 ** ((l >> 2) + 1)) * (256 >> (2 * (l & 3)));
    }
    this._need("tree", off * 4);
    return { parts, cap, lvl };
  }

  // Copy the document to the src buffer, padded with spaces to whole 32-byte blocks (one space at least). It
  // goes through one mapped buffer kept between calls: on a T4, 16 MB takes 7 ms this way and 20 ms with
  // queue.writeBuffer, which allocates and page-faults fresh memory every time.
  async _upload(enc, bytes) {
    const n = bytes.length, size = (Math.floor(n / 32) + 1) * 32;
    if (!this.stage || this.stage.size < size) {
      this.stage?.destroy();
      this.stage = this.device.createBuffer({ size: Math.ceil(size / 65536) * 65536, usage: U.MAP_WRITE | U.COPY_SRC, mappedAtCreation: true, label: "stage" });
    } else await this.stageReady;
    const m = new Uint8Array(this.stage.getMappedRange(0, size));
    m.set(bytes); m.fill(32, n);
    this.stage.unmap();
    enc.copyBufferToBuffer(this.stage, 0, this.buf.src, 0, size);
  }

  _submit(enc) {
    this.device.queue.submit([enc.finish()]);
    if (this.stage?.mapState === "unmapped") {         // ready for the next upload
      this.stageReady = this.stage.mapAsync(GPUMapMode.WRITE);
      this.stageReady.catch(() => {});
    }
  }

  // Unmap the last result.
  release() { if (this.buf.read?.mapState === "mapped") this.buf.read.unmap(); }

  _run(enc, steps, profile) {
    let pass = null;
    if (!profile) pass = enc.beginComputePass();
    steps.forEach(([name, map, grid], i) => {
      if (profile) pass = enc.beginComputePass({ timestampWrites: { querySet: this.qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } });
      pass.setPipeline(this.pipes[name]);
      pass.setBindGroup(0, this._bind(name, map));
      if (typeof grid === "number") pass.dispatchWorkgroups(grid);
      else pass.dispatchWorkgroupsIndirect(this.buf.args, grid.indirect * 16);
      if (profile) pass.end();
    });
    if (!profile) pass.end();
  }

  _parseSteps(parts) {
    const u = this.uni, g = Math.ceil(parts / 256), at = (i) => ({ indirect: i });
    return [
      ["lex1", { 0: u, 1: "src", 2: "lane1", 3: "part1" }, parts],
      ["up1", { 0: u, 1: "part1", 2: "mid1" }, g],
      ["top1", { 0: u, 2: "mid1" }, 1],
      ["down1", { 0: u, 1: "part1", 2: "mid1", 3: "carry1" }, g],
      ["lex2", { 0: u, 1: "src", 2: "lane1", 3: "carry1", 4: "masks", 5: "lane2", 6: "part2", 7: "err" }, parts],
      ["up2", { 0: u, 1: "part2", 2: "mid2" }, g],
      ["top2", { 0: u, 2: "mid2" }, 1],
      ["down2", { 0: u, 1: "part2", 2: "mid2", 3: "carry2" }, g],
      ["args", { 0: u, 1: "part1", 2: "carry1", 3: "part2", 4: "carry2", 5: "hdr", 6: "args" }, 1],
      ["emit", { 0: u, 1: "src", 2: "masks", 3: "lane2", 4: "carry2", 5: "t0", 6: "t1", 7: "tree", 8: "err" }, parts],
      ["tree0", { 0: u, 1: "tree" }, at(0)],
      ["tree1", { 0: u, 1: "tree" }, at(1)],
      ["tree2", { 0: u, 1: "tree" }, at(2)],
      ["match", { 0: u, 1: "t0", 2: "t1", 3: "tree", 4: "hdr", 5: "err" }, at(0)],
      ["grammar", { 1: "t0", 2: "t1", 3: "tree", 4: "hdr", 5: "err" }, at(0)],
      ["scalar", { 1: "src", 2: "t0", 3: "t1", 4: "hdr", 5: "err" }, at(0)],
    ];
  }

  // Record upload and parse. Leaves the encoder open for the caller's own copies or passes.
  async _begin(bytes, cap, profile, again) {
    const n = bytes.length, dev = this.device;
    if (n > this.maxBytes) throw new RangeError(`${n} bytes is over this device's ${this.maxBytes}`);
    const a = this._alloc(n, cap);
    const u = new Uint32Array(20);
    u.set([n, Math.floor(n / 32) + 1, a.parts, a.cap]); u.set(a.lvl, 4);
    dev.queue.writeBuffer(this.uni, 0, u);
    dev.queue.writeBuffer(this.buf.err, 0, new Uint32Array([0xffffffff]));
    const enc = dev.createCommandEncoder();
    if (!again) await this._upload(enc, bytes);
    this._run(enc, this._parseSteps(a.parts), profile);
    return { enc, cap: a.cap };
  }

  _cap(n) { return Math.min(MAX_TOKENS, n + 1, Math.max(1024, Math.ceil(n * this.tokensPerByte * 1.25))); }

  _check(hdr, err) {
    const [n, depth, last, str] = hdr;
    let msg = null, pos = null;
    if (err !== 0xffffffff) { msg = ERRORS[err & 7]; pos = err >>> 3; }
    else if (str) msg = "unterminated string";
    else if (!n) msg = "no value";
    else if (depth) msg = "unclosed bracket";
    else if (last !== 1) msg = "separator after the last value";
    if (msg) throw Object.assign(new SyntaxError(`JSON: ${msg}${pos === null ? "" : ` at byte ${pos}`}`), { position: pos });
  }

  // Parse to a tape. read: false leaves the tape on the GPU (this.buf.t0, t1) and returns only n.
  // copy: true returns arrays of their own. profile: true adds { stages: { pass: ms } }.
  async parse(bytes, { read = true, copy = false, profile = false } = {}) {
    profile = profile && !!this.qs;
    this.release();
    let cap = this._cap(bytes.length);
    for (let again = false; ; again = true) {
      const { enc, cap: got } = await this._begin(bytes, cap, profile, again);
      // guess how much tape there is, so that it usually arrives with the header in one round trip
      const guess = read ? Math.min(got, Math.ceil(bytes.length * this.tokensPerByte * 1.05) + 64) : 0;
      const steps = this._parseSteps(1), size = 1024 + guess * 8;
      const rb = this._need("read", size, U.MAP_READ | U.COPY_DST);
      enc.copyBufferToBuffer(this.buf.hdr, 0, rb, 0, 16);
      enc.copyBufferToBuffer(this.buf.err, 0, rb, 16, 4);
      if (guess) {
        enc.copyBufferToBuffer(this.buf.t0, 0, rb, 1024, guess * 4);
        enc.copyBufferToBuffer(this.buf.t1, 0, rb, 1024 + guess * 4, guess * 4);
      }
      if (profile) {
        enc.resolveQuerySet(this.qs, 0, steps.length * 2, this.qbuf, 0);
        enc.copyBufferToBuffer(this.qbuf, 0, rb, 256, steps.length * 16);
      }
      this._submit(enc);
      await rb.mapAsync(GPUMapMode.READ, 0, size);
      const m = rb.getMappedRange(0, size);
      const hdr = [...new Int32Array(m, 0, 4)], err = new Uint32Array(m, 16, 1)[0], n = hdr[0];
      const out = { n };
      if (profile) {
        const t = new BigUint64Array(m, 256, steps.length * 2);
        out.stages = Object.fromEntries(steps.map(([name], i) => [name, Number(t[2 * i + 1] - t[2 * i]) / 1e6]));
      }
      if (n > got) {                                   // more tokens than room: grow and run again
        this.release();
        if (n > MAX_TOKENS) throw new RangeError(`${n} tokens is over the limit of ${MAX_TOKENS}`);
        this.tokensPerByte = n / bytes.length;
        cap = n;
        continue;
      }
      try { this._check(hdr, err); } catch (e) { this.release(); throw e; }
      this.tokensPerByte = Math.max(0.01, n / bytes.length);
      if (!read) { this.release(); return out; }
      if (n <= guess) { out.t0 = new Uint32Array(m, 1024, n); out.t1 = new Uint32Array(m, 1024 + guess * 4, n); }
      else { this.release(); [out.t0, out.t1] = await this._readBack([["t0", n * 4], ["t1", n * 4]]); }
      if (copy) { out.t0 = out.t0.slice(); out.t1 = out.t1.slice(); this.release(); }
      return out;
    }
  }

  // Views of the first `b` bytes of each buffer, valid until release().
  async _readBack(list) {
    const total = list.reduce((s, [, b]) => s + b, 0);
    const rb = this._need("read", total, U.MAP_READ | U.COPY_DST);
    const enc = this.device.createCommandEncoder();
    let o = 0;
    for (const [name, b] of list) { enc.copyBufferToBuffer(this.buf[name], 0, rb, o, b); o += b; }
    this._submit(enc);
    await rb.mapAsync(GPUMapMode.READ, 0, total);
    const m = rb.getMappedRange(0, total);
    o = 0;
    return list.map(([, b]) => { const a = new Uint32Array(m, o, b / 4); o += b; return a; });
  }

  // Every value stored under `key` (at any depth) as doubles, in document order; NaN where the value is
  // not a number. Keys are compared as bytes, so one written with escapes does not match.
  async column(bytes, key) {
    await this._compile(COLUMN);
    const k = new TextEncoder().encode(key);
    if (k.length > 256) throw new RangeError("key over 256 bytes");
    const dev = this.device;
    this.release();
    let cap = this._cap(bytes.length), room = this.colRoom ?? 1024;
    for (let again = false; ; again = true) {
      const parts = Math.ceil(Math.ceil(cap / 256) * 256 / 1024);
      this._need("partC", parts * 8); this._need("carryC", parts * 8); this._need("midC", 2048); this._need("total", 16);
      this._need("col", room * 12);
      const rb = this._need("read", 1024 + room * 12, U.MAP_READ | U.COPY_DST);
      const q = new Uint32Array(68);
      q.set([k.length, room]);
      new Uint8Array(q.buffer, 16).set(k);
      dev.queue.writeBuffer(this.query, 0, q);
      dev.queue.writeBuffer(this.buf.total, 0, new Uint32Array(1));
      const { enc, cap: got } = await this._begin(bytes, cap, false, again);
      const doc = { 4: this.query, 5: "src", 6: "t0", 7: "t1", 8: "hdr" }, u = this.uni, at = (i) => ({ indirect: i });
      this._run(enc, [
        ["colCount", { ...doc, 1: "partC" }, at(4)],
        ["upC", { 1: "partC", 2: "midC", 4: "hdr" }, at(5)],
        ["topC", { 2: "midC", 4: "hdr" }, 1],
        ["downC", { 1: "partC", 2: "midC", 3: "carryC", 4: "hdr" }, at(5)],
        ["colEmit", { ...doc, 1: "carryC", 2: "col", 3: "total" }, at(4)],
      ]);
      enc.copyBufferToBuffer(this.buf.hdr, 0, rb, 0, 16);
      enc.copyBufferToBuffer(this.buf.err, 0, rb, 16, 4);
      enc.copyBufferToBuffer(this.buf.total, 0, rb, 20, 4);
      enc.copyBufferToBuffer(this.buf.col, 0, rb, 1024, room * 12);
      this._submit(enc);
      const size = 1024 + room * 12;
      await rb.mapAsync(GPUMapMode.READ, 0, size);
      const m = rb.getMappedRange(0, size);
      const hdr = [...new Int32Array(m, 0, 4)], [err, total] = new Uint32Array(m, 16, 2), n = hdr[0];
      let retry = false;
      if (n > got) {
        if (n > MAX_TOKENS) { rb.unmap(); throw new RangeError(`${n} tokens is over the limit of ${MAX_TOKENS}`); }
        cap = n; retry = true; this.tokensPerByte = n / bytes.length;
      } else {
        try { this._check(hdr, err); } catch (e) { rb.unmap(); throw e; }
        if (total > room) { room = Math.ceil(total * 1.1); retry = true; }
      }
      if (retry) { rb.unmap(); continue; }
      this.tokensPerByte = Math.max(0.01, n / bytes.length);
      this.colRoom = Math.max(1024, Math.ceil(total * 1.1));
      const r = new Uint32Array(m, 1024, total * 3), out = new Float64Array(total);
      for (let i = 0, j = 0; i < total; i++, j += 3) {
        const f = r[j + 2];
        if (!f) { out[i] = NaN; continue; }
        const e = (f >>> 4) - 512, hi = r[j + 1];
        // mantissa under 2^53 and |exponent| <= 22: both factors are exact doubles, so one rounding
        if (!(f & 4) && hi < 0x200000 && e >= -22 && e <= 22) {
          const v = hi * 4294967296 + r[j], x = e < 0 ? v / POW10[-e] : v * POW10[e];
          out[i] = f & 2 ? -x : x;
        } else out[i] = f & 4 ? Number(td.decode(bytes.subarray(r[j], hi)))
          : Number(`${f & 2 ? "-" : ""}${(BigInt(hi) << 32n) | BigInt(r[j])}e${e}`);
      }
      rb.unmap();
      return out;
    }
  }

  // The blog's step 1 as written, one invocation per byte: Uint32Array of 0 outside, 1 inside, 2 escaped.
  async blogStates(bytes) {
    await this._compile(BLOG);
    const n = bytes.length, dev = this.device, parts = Math.ceil(n / 256);
    if (parts > 65535) throw new RangeError("blogStates takes at most 16 MB");
    this.release();
    this._alloc(n, 1024);
    this._need("partB", parts * 12); this._need("carryB", parts * 12); this._need("midB", 3072); this._need("state", n * 4);
    dev.queue.writeBuffer(this.uni, 0, new Uint32Array([n]));
    const enc = dev.createCommandEncoder(), u = this.uni, g = Math.ceil(parts / 256);
    await this._upload(enc, bytes);
    this._run(enc, [
      ["blogReduce", { 0: u, 1: "partB", 4: "src" }, parts],
      ["upB", { 0: u, 1: "partB", 2: "midB" }, g], ["topB", { 0: u, 2: "midB" }, 1],
      ["downB", { 0: u, 1: "partB", 2: "midB", 3: "carryB" }, g],
      ["blogState", { 0: u, 1: "carryB", 2: "state", 4: "src" }, parts],
    ]);
    this._submit(enc);
    return (await this._readBack([["state", n * 4]]))[0];
  }

  destroy() {
    for (const b of Object.values(this.buf)) b.destroy();
    this.stage?.destroy();
    this.uni.destroy(); this.query.destroy(); this.qs?.destroy(); this.qbuf?.destroy();
  }
}
export { LANE, PART };
