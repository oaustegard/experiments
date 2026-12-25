// Streaming loader for unlimited-svg-pack packs (manifest.json + gzip shards cut by run/shard.py).
//
//   import { Pack } from "./pack.js";
//   const pack = await Pack.open("https://.../packs/q4/", { onProgress(fraction, label) {} });
//   pack.manifest; pack.has(name); const rec = pack.record(name);
//   const u8 = await pack.bytes("model.layers.1.mlp.experts.gate_up_proj.w");   // Uint8Array view into one decoded shard
//   const f32 = await pack.typed("model.norm.weight");                          // typed view by the record's dtype
//   const { w, s, b } = await pack.arrays("model.layers.0.self_attn.qkv_proj"); // every array of a matrix record
//
// Names: a vector record is its own name (a bare {offset, length, dims, dtype} descriptor); a matrix record's arrays
// are "<record>.w", ".s", ".b" (or bytes(record, "w"), or bytes(record.w)). run/pack.py's docstring lists the records.
//
// Streaming: bytes(name) fetches only the shard that holds the array, inflates it with DecompressionStream straight
// into one preallocated Uint8Array of the shard's size, and keeps the *compressed* shard in Cache Storage (cache name
// "usvg-pack-" + a hash of the manifest text, so a rebuilt pack never reads a stale shard). Inflated shards stay in a
// small LRU (decodedCap bytes, always at least the latest one) so the arrays of one shard cost one inflate; views
// already handed out stay valid after eviction. No call ever builds a whole-pack ArrayBuffer. A manifest without
// "shards" falls back to HTTP Range requests on weights.bin, one array at a time.
//
// Works in browsers and in Node 18+ (no Cache Storage there: shards are fetched every time they are not in the LRU).

const FORMAT = "unlimited-svg-pack/1";
const VIEW = { float32: Float32Array, float16: Uint16Array, bfloat16: Uint16Array, int8: Int8Array, uint8: Uint8Array,
  int16: Int16Array, uint16: Uint16Array, int32: Int32Array, uint32: Uint32Array };

function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// SHA-256 hex of the manifest text (crypto.subtle needs a secure context; the fallback is a 53-bit hash of both seeds).
async function hashText(text) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle) {
    const d = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(text)));
    return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return "x" + cyrb53(text).toString(16).padStart(14, "0") + cyrb53(text, 1).toString(16).padStart(14, "0") + text.length.toString(16);
}

class Gate {   // at most n concurrent loads
  constructor(n) { this.n = n; this.q = []; }
  async run(fn) {
    while (this.n <= 0) await new Promise((r) => this.q.push(r));
    this.n--;
    try { return await fn(); } finally { this.n++; const r = this.q.shift(); if (r) r(); }
  }
}

export class Pack {
  static async open(base, opts = {}) {
    const fetchFn = opts.fetch || globalThis.fetch.bind(globalThis);
    const root = globalThis.location ? globalThis.location.href : undefined;
    const baseUrl = new URL(String(base).replace(/\/?$/, "/"), root).href;
    const res = await fetchFn(baseUrl + "manifest.json", { cache: "no-cache", signal: opts.signal });
    if (!res.ok) throw new Error(`manifest.json: HTTP ${res.status}`);
    const text = await res.text();
    const manifest = JSON.parse(text);
    if (manifest.format !== FORMAT) throw new Error(`not a ${FORMAT} manifest (format ${manifest.format})`);
    const pack = new Pack(baseUrl, manifest, (await hashText(text)).slice(0, 16), opts, fetchFn);
    await pack._openCache();
    return pack;
  }

  constructor(baseUrl, manifest, hash, opts, fetchFn) {
    this.base = baseUrl; this.manifest = manifest; this.hash = hash; this.opts = opts; this._fetch = fetchFn;
    this.cacheName = "usvg-pack-" + hash;
    this.cache = null;
    this.shards = manifest.shards || null;
    this._leaves = new Map(); this._records = new Map();
    for (const [name, rec] of Object.entries(manifest.tensors)) {
      this._records.set(name, rec);
      if (rec.offset !== undefined) this._leaves.set(name, rec);
      else for (const k of ["w", "s", "b"]) if (rec[k]) this._leaves.set(`${name}.${k}`, rec[k]);
    }
    this._dec = new Map();          // shard index -> Promise<Uint8Array> (insertion order = recency)
    this._decSize = new Map();      // shard index -> inflated bytes, once known
    this._gate = new Gate(opts.parallel ?? 2);
    this._loaded = new Map();       // shard index -> compressed bytes delivered so far
    this.total = this.shards ? this.shards.reduce((n, s) => n + (s.gzip ?? s.bytes), 0) : manifest.bytes;
    this.stats = { network: [], cache: [], inflated: 0, ranges: 0 };   // shard files by source, for tests and the UI
  }

  async _openCache() {
    if (this.opts.cache === false || typeof caches === "undefined") return;
    try { this.cache = await caches.open(this.cacheName); } catch (e) { this.cache = null; }
  }

  has(name) { return this._records.has(name) || this._leaves.has(name); }

  record(name) {
    const r = this._records.get(name);
    if (!r) throw new Error(`pack has no record "${name}"`);
    return r;
  }

  // The array a call names: bytes("a.b.w"), bytes("a.b", "w"), or bytes(rec.w).
  _desc(name, field) {
    if (name && typeof name === "object") {
      if (typeof name.offset !== "number" || typeof name.length !== "number") throw new Error("not an array descriptor");
      return name;
    }
    const key = field ? `${name}.${field}` : name;
    const d = this._leaves.get(key);
    if (d) return d;
    if (this._records.has(name)) throw new Error(`"${name}" is a matrix record: ask for ${name}.w, .s or .b (or arrays("${name}"))`);
    throw new Error(`pack has no tensor "${key}"`);
  }

  shardIndex(name, field) {
    if (!this.shards) return -1;
    const d = this._desc(name, field);
    let lo = 0, hi = this.shards.length - 1;
    while (lo < hi) {   // last shard whose offset <= d.offset
      const mid = (lo + hi + 1) >> 1;
      if (this.shards[mid].offset <= d.offset) lo = mid; else hi = mid - 1;
    }
    const s = this.shards[lo];
    if (d.offset < s.offset || d.offset + d.length > s.offset + s.bytes) throw new Error(`array at ${d.offset} straddles shards`);
    return lo;
  }

  async bytes(name, field) {
    const d = this._desc(name, field);
    if (!this.shards) return this._range(d);
    const i = this.shardIndex(d);
    const buf = await this._shard(i);
    const rel = d.offset - this.shards[i].offset;
    return buf.subarray(rel, rel + d.length);
  }

  async typed(name, field) {
    const d = this._desc(name, field);
    const u8 = await this.bytes(d);
    const T = VIEW[d.dtype];
    if (!T) throw new Error(`no typed view for dtype ${d.dtype}`);
    if (u8.byteOffset % T.BYTES_PER_ELEMENT) return new T(u8.slice().buffer);
    return new T(u8.buffer, u8.byteOffset, u8.byteLength / T.BYTES_PER_ELEMENT);
  }

  async arrays(name) {
    const rec = this.record(name);
    if (rec.offset !== undefined) return { w: await this.bytes(name) };
    const out = {};
    await Promise.all(["w", "s", "b"].filter((k) => rec[k]).map(async (k) => { out[k] = await this.bytes(rec[k]); }));
    return out;
  }

  // Drop the inflated shards this pack holds (views already handed out keep their memory until released).
  release() { this._dec.clear(); this._decSize.clear(); }

  async deleteCache() { if (typeof caches !== "undefined") await caches.delete(this.cacheName); this.cache = null; }

  // Put every shard into Cache Storage without keeping the bytes; resolves with how many came from the network.
  async prefetch(opts = {}) {
    if (!this.shards) return { fetched: 0, cached: 0, skipped: true };
    if (!this.cache) return { fetched: 0, cached: 0, skipped: true };
    let next = 0, fetched = 0, cached = 0;
    const work = async () => {
      while (next < this.shards.length) {
        const i = next++;
        const url = this.base + this.shards[i].file;
        if (await this.cache.match(url)) { cached++; this._loaded.set(i, this.shards[i].gzip); this._report(this.shards[i].file, true); continue; }
        const res = await this._get(url);
        const put = this.cache.put(url, res.clone());
        await this._drain(res.body, i);
        await put;
        fetched++; this.stats.network.push(this.shards[i].file);
      }
    };
    await Promise.all(Array.from({ length: opts.parallel ?? 3 }, work));
    return { fetched, cached, skipped: false };
  }

  _report(label, force) {   // throttled to ~15 Hz unless a shard just completed
    if (!this.opts.onProgress) return;
    const now = Date.now();
    if (!force && now - (this._last || 0) < 60) return;
    this._last = now;
    let n = 0;
    for (const v of this._loaded.values()) n += v;
    this.opts.onProgress(Math.min(1, n / this.total), label);
  }

  async _drain(body, i) {   // read a compressed body to its end, counting bytes
    const reader = body.getReader();
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      at += value.length; this._loaded.set(i, at); this._report(this.shards[i].file);
    }
    this._report(this.shards[i].file, true);
  }

  async _get(url, init = {}) {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try { res = await this._fetch(url, { cache: "no-store", signal: this.opts.signal, ...init }); } catch (e) {   // network error: retry
        if (this.opts.signal?.aborted) throw e;
        last = e;
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        continue;
      }
      if (res.ok) return res;
      last = new Error(`${url}: HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
    throw last;
  }

  _shard(i) {
    const hit = this._dec.get(i);
    if (hit) { this._dec.delete(i); this._dec.set(i, hit); return hit; }   // refresh recency
    const p = this._gate.run(() => this._loadShard(i)).then((buf) => {
      this._decSize.set(i, buf.length);
      this._evict();
      return buf;
    }, (e) => { this._dec.delete(i); throw e; });
    this._dec.set(i, p);
    return p;
  }

  _evict() {   // oldest first; the most recent shard always stays
    const cap = this.opts.decodedCap ?? 200e6;
    const idx = [...this._dec.keys()].filter((i) => this._decSize.has(i));
    let size = idx.reduce((n, i) => n + this._decSize.get(i), 0);
    while (idx.length > 1 && size > cap) {
      const i = idx.shift();
      size -= this._decSize.get(i);
      this._dec.delete(i); this._decSize.delete(i);
    }
  }

  async _loadShard(i) {
    const s = this.shards[i];
    const url = this.base + s.file;
    if (this.cache) {
      let cached = null;
      try { cached = await this.cache.match(url); } catch (e) { cached = null; }
      if (cached) {
        try {
          const buf = await this._inflate(cached, s, i);
          this.stats.cache.push(s.file);
          return buf;
        } catch (e) {
          try { await this.cache.delete(url); } catch (e2) { /* nothing to do */ }
          this._loaded.set(i, 0);
        }
      }
    }
    const res = await this._get(url);
    let put = null;
    if (this.cache) put = this.cache.put(url, res.clone()).catch(() => { /* quota: keep going uncached */ });
    const buf = await this._inflate(res, s, i);
    if (put) await put;
    this.stats.network.push(s.file);
    return buf;
  }

  // Body -> counted -> gunzip -> one Uint8Array of the shard's size. A response that arrives already inflated
  // (Content-Encoding: gzip, which fetch undoes) is read as is.
  async _inflate(res, s, i) {
    const decoded = /gzip/i.test(res.headers.get("content-encoding") || "") || s.gzip === undefined;
    const counter = new TransformStream({
      transform: (chunk, ctl) => {
        this._loaded.set(i, (this._loaded.get(i) || 0) + chunk.length);
        this._report(s.file);
        ctl.enqueue(chunk);
      },
    });
    this._loaded.set(i, 0);
    let stream = res.body.pipeThrough(counter);
    if (!decoded) stream = stream.pipeThrough(new DecompressionStream("gzip"));
    const out = new Uint8Array(s.bytes);
    let at = 0;
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > out.length) { reader.cancel().catch(() => {}); throw new Error(`${s.file}: more than the expected ${s.bytes} bytes`); }
      out.set(value, at);
      at += value.length;
    }
    if (at !== s.bytes) throw new Error(`${s.file}: ${at} bytes after inflating, expected ${s.bytes}`);
    if (s.gzip !== undefined) this._loaded.set(i, s.gzip);
    this._report(s.file, true);
    this.stats.inflated += at;
    return out;
  }

  async _range(d) {
    const res = await this._get(this.base + "weights.bin", { headers: { Range: `bytes=${d.offset}-${d.offset + d.length - 1}` } });
    if (res.status !== 206) {
      try { await res.body.cancel(); } catch (e) { /* ignore */ }
      throw new Error("weights.bin: server ignored the Range request (status " + res.status + "); cut shards with run/shard.py");
    }
    const u8 = new Uint8Array(await res.arrayBuffer());
    if (u8.length !== d.length) throw new Error(`weights.bin range gave ${u8.length} bytes, expected ${d.length}`);
    this.stats.ranges++;
    return u8;
  }
}

export default Pack;
if (typeof window !== "undefined") window.Pack = Pack;
