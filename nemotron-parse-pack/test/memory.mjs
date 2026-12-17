// GPU memory the engine holds across pages, counted on a fake GPUDevice: no weights, no WebGPU, no browser.
//   node test/memory.mjs [path/to/nemotron.js] [--json]
// Runs NemotronParse.parse() end to end (preprocess, plan, prefill, decode, teardown) with the real dimensions of the
// 3.5 pack (and a 2.0 one), the weights as buffers of their real sizes, and a readback that replays a scripted token
// count. The fake device counts live buffer bytes by kind (weights / encoder plan / decoder / small) and flags: a submit
// that uses a destroyed buffer, a buffer destroyed while an unsubmitted encoder records it, a copy or write past a
// buffer's end. What it cannot show: that the kernels compute the same numbers (test/check.mjs does, on a GPU, with the
// pack's weights) or how much a real driver / WebKit holds beyond the bytes asked for.
// Exit 0 when every invariant holds, 1 otherwise. Given an older nemotron.js (next to its postprocess.js) it shows
// which invariants that version breaks; --json prints per-page result hashes to diff two versions' parse() output.
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import crypto from "node:crypto";

globalThis.GPUBufferUsage = { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 };
globalThis.GPUMapMode = { READ: 1, WRITE: 2 };
const here = path.dirname(fileURLToPath(import.meta.url));
const enginePath = path.resolve(process.argv.slice(2).find((a) => a.endsWith(".js")) || path.join(here, "../web/engine/nemotron.js"));
const asJson = process.argv.includes("--json");
const { NemotronParse } = await import(pathToFileURL(enginePath).href);
const MB = 1048576, mb = (n) => +(n / MB).toFixed(1);

// ------------------------------------------------------------------ the fake page canvas
let canvases = [];
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.width = w; this.height = h; canvases.push(this); }
  getContext() {
    const cv = this;
    return {
      fillStyle: "", fillRect() {}, drawImage(img) { cv.img = img; },
      getImageData(x, y, w, h) {   // white with text-line-like stripes that depend on the page's seed
        const d = new Uint8ClampedArray(w * h * 4).fill(255), seed = cv.img.seed;
        for (let r = 0; r < h; r++) if ((r + seed) % 24 < 3) d.fill(30 + seed * 9, r * w * 4, (r + 1) * w * 4);
        return { data: d, width: w, height: h };
      },
    };
  }
};

// ------------------------------------------------------------------ the fake device
const PLAN = /^(patches|x0|x|xn|q|k|v|h|c1|c2|enc|d\d+\.x[kv])$/;
const DEC = /^(de|dx|dn|dq|da|dh|sc|hp|np|qp|ap|fp|logits|seen|pick|d\d+\.[kv]c)$/;

function makeDevice() {
  const st = {
    live: new Set(), bytes: { weight: 0, plan: 0, dec: 0, small: 0 }, total: 0, peak: 0, lastCat: "small", mkWeight: false,
    violations: [], open: new Set(), failIf: null, gen: null, reads: 0, pipelines: 0, replans: [], page: "", maxKc: 0,
    trace: null, patchHash: null, destroyed: false, created: 0,
  };
  const note = (m) => { if (st.violations.length < 20) st.violations.push(`[${st.page}] ${m}`); };
  const catOf = (label, usage) => st.mkWeight ? "weight" : PLAN.test(label) ? "plan" : DEC.test(label) ? "dec"
    : usage & GPUBufferUsage.MAP_READ ? "dec" : /^zero/.test(label || "") ? "small" : label === undefined ? st.lastCat : "small";
  class Buf {
    constructor(d) {
      if (st.failIf && st.failIf(d)) throw new RangeError(`mock: createBuffer failed (${d.label})`);
      this.size = d.size; this.label = d.label; this.usage = d.usage; this.dead = false;
      this.cat = catOf(d.label, d.usage);
      if (d.label !== undefined && !st.mkWeight) st.lastCat = this.cat;
      st.live.add(this); st.bytes[this.cat] += d.size; st.total += d.size; st.created++;
      if (st.total > st.peak) st.peak = st.total;
      if (d.label === "patches") st.replans.push({ page: st.page, dec: st.bytes.dec, plan: st.bytes.plan - d.size });
      if (/^d0\.kc$/.test(d.label || "")) st.maxKc = Math.max(st.maxKc, d.size);
      this.mapped = d.mappedAtCreation ? new ArrayBuffer(d.size) : null;
    }
    destroy() {
      if (this.dead) return;
      this.dead = true; st.live.delete(this); st.bytes[this.cat] -= this.size; st.total -= this.size;
      for (const e of st.open) if (e.refs.has(this)) note(`destroyed ${this.label} while an unsubmitted encoder records it`);
    }
    async mapAsync() { if (this.dead) throw new Error("mapAsync on a destroyed buffer"); st.reads++; }
    getMappedRange() {
      if (this.mapped) return this.mapped;
      const o = new Float32Array(this.size / 4);   // a readback of `pick`: chunk 0 wins with the scripted token
      o[0] = 1; o[1] = st.nextToken();
      return o.buffer;
    }
    unmap() {}
  }
  const device = {
    limits: { maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 2 ** 32 },
    createBuffer: (d) => new Buf(d),
    createShaderModule: () => ({}),
    createComputePipeline: () => { const id = ++st.pipelines; return { id, getBindGroupLayout: () => ({}) }; },
    createBindGroup: ({ entries }) => ({ buffers: entries.map((e) => e.resource.buffer) }),
    createCommandEncoder() {
      const enc = { refs: new Set() };
      st.open.add(enc);
      const ref = (...bs) => { for (const b of bs) enc.refs.add(b); };
      return {
        beginComputePass() {
          let pipe = null;
          return {
            setPipeline(p) { pipe = p; }, setBindGroup(i, bg) { ref(...bg.buffers); enc.bg = bg; },
            dispatchWorkgroups(x, y) { if (st.trace && st.reads < 3) st.trace.update(`${pipe.id},${x},${y},${enc.bg.buffers.map((b) => b.label + b.size).join(",")};`); },
            end() {},
          };
        },
        copyBufferToBuffer(src, so, dst, d0, n) {
          ref(src, dst);
          if (so + n > src.size || d0 + n > dst.size) note(`copy of ${n} B overruns ${src.label} (${src.size}) -> ${dst.label} (${dst.size})`);
        },
        clearBuffer(b) { ref(b); },
        finish: () => ({ enc }),
      };
    },
    queue: {
      writeBuffer(buf, off, data) {
        if (buf.dead) note(`writeBuffer to destroyed ${buf.label}`);
        if (off + data.byteLength > buf.size) note(`writeBuffer of ${data.byteLength} B past the end of ${buf.label} (${buf.size})`);
        if (buf.label === "patches") st.patchHash = crypto.createHash("sha1").update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).digest("hex").slice(0, 12);
      },
      submit(cbs) {
        for (const { enc } of cbs) {
          for (const b of enc.refs) if (b.dead) note(`submit uses destroyed ${b.label}`);
          st.open.delete(enc);
        }
      },
      onSubmittedWorkDone: async () => {},
    },
    addEventListener() {},
    destroy() { st.destroyed = true; },
  };
  return { device, st };
}

// ------------------------------------------------------------------ the fake pack: dims of the shipped packs, weights as buffers
const V = 72448, EOS = 2;
const PACKS = {
  np35: { E: 1152, F: 4304, layers: 27, pre: 10, size: { height: 2048, width: 1664 } },
  np2: { E: 1280, F: 5120, layers: 32, pre: 10, size: { height: 2048, width: 1664 } },
};
function manifest(arch) {
  const p = PACKS[arch];
  return {
    format: "nemotron-pack/1", arch, image: { ...p.size, mean: [0.48, 0.46, 0.41], std: [0.27, 0.26, 0.28] },
    dims: { patch: 16, enc_width: p.E, enc_heads: 16, enc_mlp: p.F, enc_layers: p.layers, enc_prefix: p.pre, enc_summary: 1, pos_grid: 128, enc_eps: 1e-6,
      neck_eps: 1e-6, d_model: 1024, dec_heads: 16, dec_kv_heads: 8, dec_ffn: 4096, dec_layers: 10, dec_eps: 1e-5, vocab: V, embed_scale: 32 },
    generation: { eos: EOS, repetition_penalty: 1.1, max_new_tokens: 9000, prompt: "p" },
  };
}
function shapeOf(name, arch, dm) {
  const E = dm.enc_width, F = dm.enc_mlp, D = dm.d_model, DK = arch === "np35" ? dm.dec_kv_heads * 64 : D;
  if (/\.bias$/.test(name) || /norm[^.]*\.weight$/.test(name)) return [4096];
  if (name === "decoder.embed_tokens.weight") return [V, D];
  if (/embedder\.weight$/.test(name)) return [E, 768];
  if (/attn\.qkv\.weight$/.test(name)) return [3 * E, E];
  if (/attn\.proj\.weight$/.test(name)) return [E, E];
  if (/mlp\.fc1\.weight$/.test(name)) return [F, E];
  if (/mlp\.fc2\.weight$/.test(name)) return [E, F];
  if (name === "encoder.conv1.weight" || name === "encoder.sum_proj.weight") return [D, E];
  if (name === "encoder.conv2.weight") return [D, 4 * D];
  if (/^decoder\.layers\.\d+\.(self_attn\.(k|v)_proj)\.weight$/.test(name)) return [DK, D];
  if (/^decoder\.layers\.\d+\.(self_attn|encoder_attn)\.(q|k|v|out)_proj\.weight$/.test(name)) return [D, D];
  if (/^decoder\.layers\.\d+\.fc1\.weight$/.test(name)) return [dm.dec_ffn, D];
  if (/^decoder\.layers\.\d+\.fc2\.weight$/.test(name)) return [D, dm.dec_ffn];
  return null;   // a tensor the engine asks for that this fake pack does not have: W() then throws "pack has no tensor"
}
function fakeWeights(st, device, arch, dm) {
  const store = {};
  const buf = (n, label) => { st.mkWeight = true; try { return device.createBuffer({ label, size: Math.max(16, n), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); } finally { st.mkWeight = false; } };
  return new Proxy(store, {
    get(t, n) {
      if (typeof n !== "string") return t[n];
      if (!(n in t)) {
        const sh = shapeOf(n, arch, dm);
        if (!sh) return undefined;
        t[n] = sh.length === 1 ? { B: buf(sh[0] * 4, n), N: sh[0] }   // int8 packs: per-row scales in S, weights one byte each
          : { fmt: "int8", N: sh[0], K: sh[1], G: 0, parts: [{ n0: 0, n: sh[0], buf: buf(sh[0] * sh[1], n) }], S: buf(sh[0] * 4, n + ".s") };
      }
      return t[n];
    },
  });
}
const stubTok = { encodePrompt: () => [0, 1, 2, 3, 4, 5], stream: () => ({ push: () => "" }), decode: (t) => `${t.length} tokens` };

function makeEngine(arch, { ownsDevice = false, size } = {}) {
  const { device, st } = makeDevice();
  const man = manifest(arch);
  const m = new NemotronParse(device, man, {});
  m.tok = stubTok;
  m.size = { ...(size || man.image) };
  m.ownsDevice = ownsDevice;
  m.w = fakeWeights(st, device, arch, man.dims);
  const R = "encoder.model_encoder.radio_model.model.patch_generator.";
  m.cpu = { [R + "cls_token.token"]: new Float32Array(man.dims.enc_prefix * man.dims.enc_width), [R + "pos_embed"]: new Float32Array(128 * 128 * man.dims.enc_width) };
  const pre0 = m.preprocess.bind(m);
  m.preprocess = (img, sz) => (st.pre = pre0(img, sz));
  return { m, st, device, man };
}

// pages: a letter page at 200 dpi (full size: H x W = 2048 x 1600, 3201 prefix rows) and a landscape one (1296 x 1664)
const PAGES = { letter: { width: 1700, height: 2200 }, wide: { width: 2200, height: 1700 } };
async function parsePage(E, name, kind, tokens, opts = {}) {
  const { m, st } = E;
  st.page = name; st.peak = st.total; st.maxKc = 0; st.reads = 0; st.patchHash = null;
  st.trace = crypto.createHash("sha1");
  let left = tokens, idx = 0;
  st.nextToken = () => (left-- > 0 ? 1000 + (idx++ % 50) : EOS);
  canvases = [];
  const seen = { patchesFreedAtStage1: null, canvasFreedAtStage1: null, patchesFreedAtDecode: null };
  // 2.0 pads every page to one canvas: a "new shape" is a new canvas size, passed with the page
  const canvas = m.arch === "np2" ? { size: kind === "wide" ? { height: 1024, width: 832 } : { height: 2048, width: 1664 } } : {};
  const r = await m.parse({ ...PAGES[kind], seed: name.length }, {
    maxTokens: 9000, ...canvas, ...opts,
    onStage: (i) => { if (i === 1) { seen.patchesFreedAtStage1 = st.pre.patches === null; seen.canvasFreedAtStage1 = canvases.every((c) => c.width === 0 && c.height === 0); } },
    onFirst: () => { seen.patchesFreedAtDecode = st.pre.patches === null; },
  });
  const kcRows = st.maxKc ? st.maxKc / ((E.m.arch === "np35" ? 512 : 1024) * 4) : 0;
  return { name, r, ...seen, live: { ...st.bytes, total: st.total }, peak: st.peak, kcRows, patchHash: st.patchHash, trace: st.trace.digest("hex").slice(0, 12),
    result: crypto.createHash("sha1").update(JSON.stringify({ t: r.tokens, raw: r.raw, b: r.blocks, k: Object.keys(r.ms) })).digest("hex").slice(0, 12) };
}

// ------------------------------------------------------------------ the checks
// the cache rows a fresh decoder starts with: the 3.5 visual prefix plus 1024 text rows, or 1024 on 2.0
const baseRows = (m) => (m.arch === "np35" ? m.plan.Te : 0) + 1024;
const failures = [];
let section = "";
const check = (ok, msg) => { if (!ok) failures.push(`${section}: ${msg}`); console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); };
const report = [];
const row = (p) => console.log(`  ${p.name.padEnd(22)} kv rows ${String(Math.round(p.kcRows)).padStart(6)}  live ${String(mb(p.live.total)).padStart(7)} MB (weights ${mb(p.live.weight)}, plan ${mb(p.live.plan)}, decoder ${mb(p.live.dec)}, small ${mb(p.live.small)})  peak ${mb(p.peak)} MB`);
const rec = (p) => { row(p); report.push({ section, page: p.name, result: p.result, patches: p.patchHash, trace: p.trace, tokens: p.r.tokens.length }); return p; };

// A normal page, a page that grows the cache (long), a normal page, a shape change, the same shape again, and back.
async function sequence(arch, label, size, longTokens) {
  section = label;
  console.log(`\n${label}`);
  const E = makeEngine(arch, { size });
  const { m, st } = E;
  const p1 = rec(await parsePage(E, "1 normal page", "letter", 300));
  const S1 = p1.live.total, base = baseRows(m);
  check(p1.kcRows === base || p1.kcRows === 0, `page 1 runs on the base cache (${p1.kcRows} rows; base ${base})`);
  check(p1.patchesFreedAtStage1 === true, "pre.patches is dropped once encode() has uploaded it (seen at the first stage callback)");
  check(p1.patchesFreedAtDecode === true, "pre.patches is still dropped when decode starts");
  check(p1.canvasFreedAtStage1 === true, "the page's OffscreenCanvas is sized to 0 x 0 once its pixels are read");
  if (arch === "np35") {   // the prefill scratch (4 x Te x D + Te x F floats) lives in encoder buffers, not in the decoder
    const kv = 10 * 2 * 512 * 4 * base;
    check(p1.live.dec - kv < 8 * MB, `the base decoder is its cache and little else (${mb(p1.live.dec)} MB, of which cache ${mb(kv)} MB)`);
  }
  const pipes1 = st.pipelines;
  const p2 = rec(await parsePage(E, "2 long page (grows)", "letter", longTokens));
  check(p2.kcRows > base, `page 2 grew the cache (${Math.round(p2.kcRows)} rows, base ${base})`);
  check(p2.live.total <= S1, `live bytes after the long page are at or below the steady state (${mb(p2.live.total)} MB vs ${mb(S1)} MB)`);
  check(p2.live.dec === 0, `the grown decoder is freed once the page ends (decoder ${mb(p2.live.dec)} MB left)`);
  const p3 = rec(await parsePage(E, "3 normal page", "letter", 300));
  check(p3.live.total === S1, `a normal page after it is back at the steady state (${mb(p3.live.total)} MB vs ${mb(S1)} MB)`);
  check(p3.kcRows === base || p3.kcRows === 0, `...on the base cache (${Math.round(p3.kcRows)} rows)`);
  check(p3.peak <= p1.peak, `...with no higher peak (${mb(p3.peak)} MB vs ${mb(p1.peak)} MB)`);
  const p4 = rec(await parsePage(E, "4 shape change", "wide", 300));
  const rp = st.replans.find((r) => r.page === p4.name);
  check(rp && rp.dec === 0 && rp.plan === 0, `when the new plan's first buffer is allocated no old decoder (${mb(rp?.dec)} MB) or old plan (${mb(rp?.plan)} MB) is alive`);
  const fresh = makeEngine(arch, { size });
  const f4 = await parsePage(fresh, "fresh engine, wide page", "wide", 300);
  check(p4.live.total === f4.live.total, `after a shape change, live bytes equal a fresh engine's on that page (${mb(p4.live.total)} MB vs ${mb(f4.live.total)} MB)`);
  const p5 = rec(await parsePage(E, "5 same shape again", "wide", 300));
  check(p5.live.total === p4.live.total, `the same shape twice holds the same bytes (${mb(p5.live.total)} MB)`);
  const p6 = rec(await parsePage(E, "6 back to page 1's shape", "letter", 300));
  check(p6.live.total === S1, `back to the first shape: the steady state again (${mb(p6.live.total)} MB vs ${mb(S1)} MB)`);
  check(st.pipelines === pipes1, `no new pipelines after page 1 (${pipes1} then ${st.pipelines})`);
  check(st.violations.length === 0, `no use of a destroyed buffer, no unsubmitted-encoder destroy, no out-of-range copy or write${st.violations.length ? ": " + st.violations.slice(0, 3).join(" | ") : ""}`);
  check(p1.r.ms && "decode" in p1.r.ms && Array.isArray(p1.r.blocks) && p1.r.tokens.length === 300, "parse() still returns { raw, tokens, ms, blocks }");

  // encode() called by itself keeps pre.patches: a caller that encodes the same page twice (run/bridge/np35_speed.js) needs it
  const pre = m.preprocess({ ...PAGES.letter, seed: 1 });
  await m.encode(pre);
  await m.encode(pre);
  check(pre.patches instanceof Float32Array, "encode(pre) alone does not drop pre.patches");

  // destroy(): everything, then everything but the weights
  m.destroy();
  check(st.total === 0 && st.live.size === 0, `destroy() leaves no live buffer (${mb(st.total)} MB, ${st.live.size} buffers)`);
  check(m.plan === null && m.dec === null, "...and no plan or decoder");
  check(st.destroyed === false, "...and keeps a device it was handed");
  const own = makeEngine(arch, { size, ownsDevice: true });
  await parsePage(own, "own device", "letter", 50);
  own.m.destroy();
  check(own.st.total === 0 && own.st.destroyed === true, "a device load() requested is destroyed with the engine");
  const keep = makeEngine(arch, { size });
  await parsePage(keep, "keep weights", "letter", 50);
  const w = keep.st.bytes.weight;
  keep.m.destroy({ weights: false });
  check(keep.st.total === w && w > 0 && keep.st.destroyed === false, `destroy({weights:false}) frees all but the weights (${mb(keep.st.total)} MB left = ${mb(w)} MB of weights)`);
  return { S1, p1, p2 };
}

// A failed allocation, an abort: nothing partial left behind, and the next page runs on live buffers.
async function errors(arch, label, size) {
  section = label;
  console.log(`\n${label}`);
  const E = makeEngine(arch, { size });
  const { m, st } = E;
  const p1 = rec(await parsePage(E, "1 normal page", "letter", 100));
  const S1 = p1.live.total, base = baseRows(m), kcBytes = (arch === "np35" ? 512 : 1024) * 4 * base;
  const small = () => st.bytes.weight + st.bytes.small;
  const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

  // a plan that cannot be allocated, on a page of a new shape
  st.failIf = (d) => d.label === "c2";
  let e = await rejects(() => parsePage(E, "2 plan fails", "wide", 100));
  st.failIf = null;
  check(e instanceof RangeError, "the allocation error reaches the caller");
  check(m.plan === null, "this.plan is cleared (a page of the old shape must not take the destroyed plan from the cache)");
  check(st.bytes.plan === 0 && st.bytes.dec === 0 && st.total === small(), `no plan or decoder buffer is left (${mb(st.total - small())} MB over weights and zero-bias)`);
  const p3 = rec(await parsePage(E, "3 old shape again", "letter", 100));
  check(p3.live.total === S1, `the page after it runs and holds the steady state (${mb(p3.live.total)} MB vs ${mb(S1)} MB)`);
  check(st.violations.length === 0, `...and computes on no destroyed buffer${st.violations.length ? ": " + st.violations.slice(0, 3).join(" | ") : ""}`);

  // a first decoder that cannot be allocated, after its logits / seen / pick and several layers exist
  const wideShape = makeEngine(arch, { size });
  await parsePage(wideShape, "wide reference", "wide", 100);
  st.failIf = (d) => d.label === "d4.vc";
  e = await rejects(() => parsePage(E, "4 decoder fails", "wide", 100));
  st.failIf = null;
  check(e instanceof RangeError, "the allocation error reaches the caller");
  check(m.dec === null && st.bytes.dec === 0, `no decoder buffer is left, the carried logits / seen / pick included (${mb(st.bytes.dec)} MB)`);
  check(m.plan !== null, "the plan, which was built whole, is kept");
  const p5 = rec(await parsePage(E, "5 same page again", "wide", 100));
  check(p5.live.total === wideShape.st.total, `the retry holds what a fresh engine holds on that page (${mb(p5.live.total)} MB vs ${mb(wideShape.st.total)} MB)`);

  // a grow that cannot be allocated: the old decoder is untouched, what the grow built is destroyed
  const p6 = rec(await parsePage(E, "6 normal page", "wide", 100));
  const before = { dec: st.bytes.dec, total: st.total };
  st.failIf = (d) => d.label === "d6.kc" && d.size > kcBytes * 0.9 && st.page.startsWith("7");
  e = await rejects(() => parsePage(E, "7 grow fails", "wide", 5000));
  st.failIf = null;
  check(e instanceof RangeError, "the allocation error reaches the caller");
  check(st.bytes.dec === before.dec && st.total === before.total, `the failed grow leaves the old decoder whole and nothing else (decoder ${mb(st.bytes.dec)} MB, was ${mb(before.dec)} MB)`);
  const p8 = rec(await parsePage(E, "8 normal page", "wide", 100));
  check(p8.live.total === p6.live.total, `the next page holds the steady state (${mb(p8.live.total)} MB vs ${mb(p6.live.total)} MB)`);

  // an abort after the cache grew
  const ac = new AbortController();
  e = await rejects(() => parsePage(E, "9 aborted after a grow", "wide", 5000, { signal: ac.signal, onToken: (id) => { if (st.maxKc > kcBytes * 0.9 * 1.5) ac.abort(); } }));
  check(e && e.name === "AbortError", "the abort reaches the caller");
  check(st.bytes.dec === 0, `an aborted page that had grown the cache frees the decoder too (${mb(st.bytes.dec)} MB left)`);
  const p10 = rec(await parsePage(E, "10 normal page", "wide", 100));
  check(p10.live.total === p6.live.total, `the next page holds the steady state (${mb(p10.live.total)} MB vs ${mb(p6.live.total)} MB)`);
  check(st.violations.length === 0, `no use of a destroyed buffer in the whole run${st.violations.length ? ": " + st.violations.slice(0, 3).join(" | ") : ""}`);
}

console.log(`engine: ${enginePath}`);
// full size: 3201 prefix rows, base cache 4225 rows; 1100 tokens crosses it once, 5300 twice (the runaway page, 16,900 rows)
const full = await sequence("np35", "3.5 at full size, one grow", undefined, 1100);
const runaway = await sequence("np35", "3.5 at full size, a runaway page (two grows)", undefined, 5300);
await sequence("np35", "3.5 at half size (a phone: 1024 x 832)", { height: 1024, width: 832 }, 1100);
await sequence("np2", "2.0 (padded canvas, decoder built at decode())", undefined, 1100);
await errors("np35", "3.5 error paths (half size)", { height: 1024, width: 832 });
await errors("np2", "2.0 error paths", undefined);

console.log(`\nfull size: steady state ${mb(full.S1)} MB with the base decoder ${mb(full.p1.live.dec)} MB; long page peak ${mb(full.p2.peak)} MB, left ${mb(full.p2.live.total)} MB`);
console.log(`runaway:   long page peak ${mb(runaway.p2.peak)} MB (old and new cache coexist while it grows), left ${mb(runaway.p2.live.total)} MB`);
if (asJson) console.log("JSON " + JSON.stringify(report));
console.log(failures.length ? `\nFAIL (${failures.length})\n  ` + failures.join("\n  ") : "\nPASS");
process.exit(failures.length ? 1 : 0);
