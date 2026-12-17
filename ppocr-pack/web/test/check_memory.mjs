// Buffer pools, error path and batch splitting of the packed engine, on a mock GPUDevice in Node (no GPU, no network).
// The mock counts live bytes and is strict: a submit that uses a destroyed buffer, a write to one, and a pass ended
// twice are errors, so a destroy placed before the submit that recorded the buffer fails here. Runs the engines' own
// DetNet.forward and RecNet.run with the tiny and small manifests and weights in web/{det,rec}/models.
//
//   node web/test/check_memory.mjs        (exit 0 when every check passes)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

globalThis.GPUBufferUsage = { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUMapMode = { READ: 1, WRITE: 2 };
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { Gpu } = await import("../det/gpu.js");
const D = await import("../det/engine.js");
const R = await import("../rec/engine.js");
const P = await import("../pipeline.js");
const MiB = 1 << 20;

const S = { liveBytes: 0, submits: 0, submittedDispatches: 0, bad: [] };
function mkDevice(limit) {
  const makeEnc = () => {
    const enc = { refs: [], n: 0 };
    enc.beginComputePass = () => ({ ended: false, setPipeline() {}, dispatchWorkgroups() { enc.n++; },
      setBindGroup(_, bg) { for (const b of bg.bufs) enc.refs.push(b); },
      end() { if (this.ended) S.bad.push("pass ended twice"); this.ended = true; } });
    enc.copyBufferToBuffer = (src, so, dst) => { enc.refs.push(src, dst); };
    enc.finish = () => ({ refs: enc.refs, n: enc.n });
    return enc;
  };
  return {
    limits: { maxStorageBufferBindingSize: limit, maxBufferSize: Math.max(limit, 268435456) },
    createBuffer({ size, usage }) {
      S.liveBytes += size;
      return { size, usage, dead: false, destroy() { if (!this.dead) { this.dead = true; S.liveBytes -= this.size; } },
        mapAsync: async () => {}, getMappedRange: () => new ArrayBuffer(64), unmap() {} };
    },
    queue: {
      writeBuffer(b) { if (b.dead) S.bad.push("writeBuffer to a destroyed buffer"); },
      submit(cbs) { S.submits++; for (const cb of cbs) { S.submittedDispatches += cb.n; for (const b of cb.refs) if (b.dead) S.bad.push("submit uses a destroyed buffer"); } },
    },
    createCommandEncoder: makeEnc,
    createShaderModule() { return {}; },
    createComputePipeline() { return { getBindGroupLayout() { return {}; } }; },
    createBindGroup({ entries }) { return { bufs: entries.map((e) => e.resource.buffer) }; },
  };
}
const bytesOf = (f) => fs.readFileSync(path.join(WEB, f));
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
function load(tier, limit = 1024 * MiB) {
  const device = mkDevice(limit), gpu = new Gpu({ info: {} }, device);
  const dman = JSON.parse(bytesOf(`det/models/${tier}/manifest.json`));
  const det = new D.DetNet(gpu, dman, gpu.upload(D.unpackParams(dman, ab(bytesOf(`det/models/${tier}/weights.bin`)))));
  const rman = JSON.parse(bytesOf(`rec/models/${tier}/manifest.json`));
  const rec = new R.RecNet(device, rman, R.unpackParams(rman, ab(bytesOf(`rec/models/${tier}/weights.bin`))), new Array(rman.V).fill("a"));
  return { det, rec, gpu, device };
}
const pooled = (net) => {
  let t = 0, big = 0;
  const seen = new Set();
  for (const [size, l] of net.free) {
    t += size * l.length; if (size > R.POOL_BUF_MAX) big += l.length;
    for (const b of l) { assert.equal(b.size, size); assert.ok(!b.dead && !seen.has(b) && !net.out.has(b), "a pooled buffer is destroyed, pooled twice or also handed out"); seen.add(b); }
  }
  return { t, big };
};
const noBad = (what) => { assert.deepEqual(S.bad, [], what); };
let checks = 0;
const ok = (what) => { checks++; console.log("ok  ", what); };

// 1. trim(): least recently used size first, down to the limit, never above it
{
  const { rec } = load("tiny");
  const mk = (n) => rec.get(n);
  const a = mk(4096), b = mk(8192), c = mk(16384);
  rec.put(a); rec.put(b); rec.put(c);                     // LRU order: 4096, 8192, 16384
  rec.put(rec.get(4096));                                 // 4096 used again: now the most recent
  assert.deepEqual([...rec.free.keys()], [8192, 16384, 4096]);
  rec.trim(4096 + 16384);                                 // 8192 goes first
  assert.deepEqual([...rec.free.keys()], [16384, 4096]);
  assert.ok(b.dead && !a.dead && !c.dead);
  rec.trim(4096);
  assert.ok(c.dead && !a.dead && rec.poolBytes === 4096);
  rec.trim(0);
  assert.ok(a.dead && rec.poolBytes === 0 && rec.free.size === 0);
  ok("rec.trim: least recently used size first, exact byte accounting");
}

// 2. pools stay at or under the limit after every call, nothing over POOL_BUF_MAX is kept, nothing is left handed out
for (const tier of ["tiny", "small"]) {
  const { det, rec } = load(tier);
  const base = S.liveBytes;
  let maxDet = 0, maxRec = 0, calls = 0;
  for (const [H, W] of [[1280, 1280], [1280, 992], [640, 480], [1280, 1280], [320, 800]]) {
    await det.forward(new Float32Array(3 * H * W), H, W);
    const p = pooled(det);
    assert.ok(p.t <= det.poolLimit && p.t === det.poolBytes && p.big === 0 && det.out.size === 0 && det.uniforms.length === 0, `${tier} det ${W}x${H}`);
    maxDet = Math.max(maxDet, p.t); calls++;
  }
  for (const [B, W] of [[6, 1440], [6, 3200], [1, 320], [4, 2400], [6, 960], [2, 4000], [6, 1440]]) {
    await rec.run(new Float32Array(B * 3 * 48 * W), B, W);
    const p = pooled(rec);
    assert.ok(p.t <= rec.poolLimit && p.t === rec.poolBytes && p.big === 0 && rec.out.size === 0 && rec.uniforms.length === 0 && rec.pass === null, `${tier} rec B${B} W${W}`);
    maxRec = Math.max(maxRec, p.t); calls++;
  }
  noBad(`${tier}: mock device errors`);
  det.trim(0); rec.trim(0);
  assert.equal(S.liveBytes - base, 0, `${tier}: bytes live beyond the weights after trim(0)`);
  ok(`${tier}: ${calls} forwards and runs, pool at most ${(maxDet / MiB).toFixed(0)} MiB (det) and ${(maxRec / MiB).toFixed(0)} MiB (rec) of ${det.poolLimit / MiB}, none over ${R.POOL_BUF_MAX / MiB} MiB kept, no bad submits`);
}

// 3. the recognizer's batch fits(): lineBytes is the largest buffer a run asks for
for (const tier of ["tiny", "small"]) {
  const { rec } = load(tier);
  for (const W of [320, 800, 1440, 3200]) {
    let asked = 0;
    const get = rec.get.bind(rec);
    rec.get = (bytes) => { asked = Math.max(asked, bytes); return get(bytes); };
    const B = 3;
    await rec.run(new Float32Array(B * 3 * 48 * W), B, W);
    rec.get = get;
    assert.equal(rec.lineBytes(W) * B, asked, `${tier} W${W}`);
  }
  const lim = Math.floor(0.5 * 6 * 3200 * rec.V * 0.9);
  rec.device.limits.maxStorageBufferBindingSize = lim;
  assert.ok(!rec.fits(6, 3200) && rec.fits(4, 3200) && rec.fits(1, 3200), `${tier} fits at ${lim}`);
  ok(`${tier}: lineBytes(W) matches the largest buffer run() allocates; fits(B, W) follows the binding limit`);
}

// 4. the error path: a throw leaves no live buffer, no open pass and no uniform, and the next call succeeds
{
  const { det, rec, gpu, device } = load("small", 128 * MiB);
  const base = S.liveBytes;
  await det.forward(new Float32Array(3 * 640 * 640), 640, 640);
  const clean = S.submittedDispatches;
  await det.forward(new Float32Array(3 * 640 * 640), 640, 640);
  const detDispatches = S.submittedDispatches - clean;
  const left = () => S.liveBytes - base - pooled(det).t - pooled(rec).t;
  const cases = [
    ["batch over the binding limit", () => rec.run(new Float32Array(6 * 3 * 48 * 4000), 6, 4000)],
    ["throw at dispatch 30", async () => { const o = rec.dispatch.bind(rec); let n = 0; rec.dispatch = (...a) => { if (++n === 30) throw new Error("x"); return o(...a); }; try { await rec.run(new Float32Array(2 * 3 * 48 * 640), 2, 640); } finally { rec.dispatch = o; } }],
    ["throw in the trace callback", () => rec.run(new Float32Array(2 * 3 * 48 * 640), 2, 640, { trace: async (i) => { if (i === 12) throw new Error("x"); } })],
    ["mapAsync rejects", async () => { const cb = device.createBuffer; device.createBuffer = (d) => { const b = cb(d); if (d.usage & 1) b.mapAsync = async () => { throw new Error("x"); }; return b; }; try { await rec.run(new Float32Array(2 * 3 * 48 * 640), 2, 640); } finally { device.createBuffer = cb; } }],
  ];
  for (const [what, fn] of cases) {
    await assert.rejects(fn, undefined, what);
    assert.ok(rec.out.size === 0 && rec.uniforms.length === 0 && rec.pass === null && left() === 0, `${what}: ${rec.out.size} handed out, ${rec.uniforms.length} uniforms, ${left()} bytes live beyond the pools`);
    await rec.run(new Float32Array(2 * 3 * 48 * 640), 2, 640);
  }
  // the detector: the shared Gpu must not keep the failed pass for the next forward
  const ops = det.man.ops, saved = ops[40];
  ops[40] = { ...saved, op: "bogus" };
  await assert.rejects(() => det.forward(new Float32Array(3 * 640 * 640), 640, 640), /unknown op/);
  ops[40] = saved;
  assert.ok(gpu.pass === null && gpu.encoder === null && det.out.size === 0 && det.uniforms.length === 0 && left() === 0, "det: open pass or buffers left behind");
  const s0 = S.submittedDispatches;
  await det.forward(new Float32Array(3 * 640 * 640), 640, 640);
  assert.equal(S.submittedDispatches - s0, detDispatches, "the next forward submitted stale dispatches");
  await assert.rejects(() => det.forward(new Float32Array(3 * 640 * 640), 640, 640, async (i) => { if (i === 20) throw new Error("x"); }), /x/);
  assert.ok(gpu.pass === null && det.out.size === 0 && det.uniforms.length === 0 && left() === 0, "det trace: left behind");
  noBad("error path: mock device errors");
  ok("a throw (recognizer: over the limit, in an op, in trace, mapAsync; detector: unknown op, in trace) leaves nothing live and the next call runs");
}

// 5. recBatches: a chunk that fits is PaddleOCR's chunk unchanged; one that does not is cut, narrowest first; width capped
{
  const ratios = [3, 5, 8, 12, 15, 20, 22, 25, 30, 34, 40, 90, 130, 400];
  const crops = ratios.map((r) => ({ w: r * 10, h: 10 }));
  const order = ratios.map((_, i) => i);
  const flat = (bs) => bs.flat();
  const chunks = (n) => order.map((_, i) => i).filter((i) => i % n === 0).map((i) => order.slice(i, i + n));
  assert.deepEqual(P.recBatches(crops, order, 6), chunks(6));
  assert.deepEqual(P.recBatches(crops, order, 6, () => true), chunks(6));
  // a limit on B * W: every chunk of 6 whose padded width is over it is cut, the rest are untouched
  const fits = (B, W) => B * W <= 12000;
  const got = P.recBatches(crops, order, 6, fits);
  assert.deepEqual(flat(got), order, "order and coverage");
  assert.ok(got.every((b) => fits(b.length, Math.min(3200, P.recBatchWidth(b.map((i) => crops[i]))))), "every batch fits");
  for (const c of chunks(6)) if (fits(c.length, Math.min(3200, P.recBatchWidth(c.map((i) => crops[i]))))) assert.ok(got.some((b) => b.length === c.length && b.every((v, k) => v === c[k])), "a chunk that fit was changed");
  assert.ok(got.length > chunks(6).length, "nothing was split");
  // the narrowest lines of a cut chunk keep the smaller width
  const wOf = (b) => Math.min(3200, P.recBatchWidth(b.map((i) => crops[i])));
  assert.ok(wOf(got.find((b) => b.includes(6))) < wOf(got.find((b) => b.includes(11))), "the cut chunk's narrow lines were padded to its widest");
  // width cap: recInput squeezes a crop wider than the cap and the batch is padded to the cap, not further
  const wide = [{ w: 4000, h: 10, data: new Uint8Array(4000 * 10 * 3).fill(128) }];
  const W = Math.min(3200, P.recBatchWidth(wide));
  const { x, widths } = P.recInput(wide, W);
  assert.equal(W, 3200); assert.deepEqual(widths, [3200]); assert.equal(x.length, 3 * 48 * 3200);
  assert.equal(P.recBatchWidth(wide), 19200, "recBatchWidth itself is PaddleOCR's, uncapped");
  ok("recBatches keeps fitting chunks whole, cuts the others narrowest first; width capped at 3200");
}

// 6. the best-class readback decodes like the probabilities
{
  const { rec } = load("tiny");
  const T = 40, V = rec.V, B = 3;
  rec.chars = Array.from({ length: V }, (_, i) => (i ? String.fromCharCode(0x4e00 + i) : ""));
  let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const probs = new Float32Array(B * T * V);
  const best = new Int32Array(B * T), bestp = new Float32Array(B * T);
  for (let r = 0; r < B * T; r++) {
    let tot = 0;
    for (let v = 0; v < V; v++) { probs[r * V + v] = Math.floor(rnd() * 6) / 6 + (v === 0 && rnd() < 0.3 ? 2 : 0) + (rnd() < 0.002 ? 1 : 0); tot += probs[r * V + v]; }
    for (let v = 0; v < V; v++) probs[r * V + v] /= tot;
    let k = 0; for (let v = 1; v < V; v++) if (probs[r * V + v] > probs[r * V + k]) k = v;   // the first maximum, as decode scans
    best[r] = k; bestp[r] = probs[r * V + k];
  }
  const texts = rec.decode(probs, T);
  assert.ok(texts.every((t) => t.length > 0));
  assert.deepEqual(rec.decode({ best, T }), texts);
  for (let b = 0; b < B; b++) assert.equal(P.ctcConfidenceBest(best, bestp, T, b), P.ctcConfidence(probs, T, V, b));
  ok("decode and ctcConfidence over { best, bestp } equal the scan over probs (the kernel itself: web/test/check_best_gpu.mjs)");
}

console.log(`check_memory: ${checks} groups passed`);
