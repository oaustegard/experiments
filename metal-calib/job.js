// metal-calib, WebGPU half: a GPU Bridge job (the body of `async function (ctx)`). It runs the
// kernels of kernels.metal, rewritten in WGSL one for one, with the sizes metal_bench.swift uses,
// and returns the same JSON shape, so the two results can be divided to get what the browser's
// WebGPU layer costs on top of Metal.
//
//   python3 scripts/gpu_bridge.py submit job.js --id metal-calib-1 --target Mac --timeout 600000
//   optional: --input opts=@'{"quick": true}'   (also reps, nDispatch, nRound, megabytes, aluN, aluK,
//   mvRows, mvCols, sweepMB: the local SwiftShader test uses them to stay small)
const o = Object.assign({ quick: false }, (ctx.inputs && ctx.inputs.opts) || {});
const reps = o.reps || (o.quick ? 5 : 9);
const nDispatch = o.nDispatch || (o.quick ? 200 : 1000);   // tiny dispatches per command buffer
const nRound = o.nRound || (o.quick ? 50 : 200);           // single-dispatch command buffers
const megabytes = o.megabytes || (o.quick ? [4, 16] : [4, 64, 256]);
const aluN = o.aluN || (o.quick ? 1 << 18 : 1 << 22);      // threads
const aluK = o.aluK || (o.quick ? 1024 : 4096);            // multiply-adds per thread
const mvRows = o.mvRows || (o.quick ? 1024 : 8192);
const mvCols = o.mvCols || (o.quick ? 1024 : 4096);
const sweepMB = o.sweepMB || (o.quick ? 16 : 64);

const dev = await ctx.gpu();
const L = dev.limits;
const hasTs = dev.features.has("timestamp-query"), hasF16 = dev.features.has("shader-f16");

// ---------------------------------------------------------------- kernels (WGSL)

const HEAD = `struct P { n: u32, row: u32, k: u32, cols: u32, a: f32, b: f32, pad0: u32, pad1: u32 };
@group(0) @binding(0) var<uniform> p: P;
override WG: u32 = 64u;
fn hash32(i: u32) -> u32 { var h = i * 2654435761u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return h; }
fn unit(i: u32) -> f32 { return f32(hash32(i) & 0xFFFFu) / 65536.0 - 0.5; }
`;
const MAIN = "@compute @workgroup_size(WG) fn main(@builtin(global_invocation_id) g: vec3u)";
const rw = (i, name, type) => `@group(0) @binding(${i}) var<storage, read_write> ${name}: array<${type}>;\n`;
const ro = (i, name, type) => `@group(0) @binding(${i}) var<storage, read> ${name}: array<${type}>;\n`;
const f16 = (ft) => (ft === "f16" ? "enable f16;\n" : "");
const K = {
  tiny: () => HEAD + rw(1, "d", "f32") + `${MAIN} { if (g.x == 0u && g.y == 0u) { d[0] = d[0] + p.a; } }`,
  fill: (ft) => f16(ft) + HEAD + rw(1, "d", ft) + `${MAIN} {
  let i = g.y * p.row + g.x;
  if (i < p.n) { d[i] = ${ft}(unit(i)); } }`,
  copy_f32: () => HEAD + ro(1, "s", "f32") + rw(2, "d", "f32") + `${MAIN} {
  let i = g.y * p.row + g.x;
  if (i < p.n) { d[i] = s[i]; } }`,
  triad_f32: () => HEAD + ro(1, "s1", "f32") + ro(2, "s2", "f32") + rw(3, "d", "f32") + `${MAIN} {
  let i = g.y * p.row + g.x;
  if (i < p.n) { d[i] = s1[i] + p.a * s2[i]; } }`,
  alu: (ft) => f16(ft) + HEAD + rw(1, "d", "f32") + `${MAIN} {
  let i = g.y * p.row + g.x;
  if (i >= p.n) { return; }
  var x = ${ft}(f32(i & 1023u) / 1024.0);
  let a = ${ft}(p.a);
  let b = ${ft}(p.b);
  for (var j = 0u; j < p.k; j++) { x = x * a + b; }
  d[i] = f32(x); }`,
  alu_u32: () => HEAD + rw(1, "d", "u32") + `${MAIN} {
  let i = g.y * p.row + g.x;
  if (i >= p.n) { return; }
  var x = i;
  for (var j = 0u; j < p.k; j++) { x = x * 1664525u + 1013904223u; }
  d[i] = x; }`,
  matvec: (ft, T) => f16(ft) + HEAD + ro(1, "w", ft) + ro(2, "x", ft) + rw(3, "y", "f32") + `const T: u32 = ${T}u;
${MAIN} {
  let r = g.y * p.row + g.x;
  if (r >= p.n) { return; }
  var acc = array<f32, ${T}>();
  let base = r * p.cols;
  for (var c = 0u; c < p.cols; c++) {
    let wv = f32(w[base + c]);
    for (var t = 0u; t < T; t++) { acc[t] += wv * f32(x[t * p.cols + c]); }
  }
  for (var t = 0u; t < T; t++) { y[t * p.n + r] = acc[t]; } }`,
};

// ---------------------------------------------------------------- helpers

const pipes = new Map();
async function pipeline(code, wg = 64) {
  const key = wg + ":" + code;
  if (pipes.has(key)) return pipes.get(key);
  const module = dev.createShaderModule({ code });
  const errs = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
  if (errs.length) throw new Error("WGSL: " + errs.map((m) => m.lineNum + ":" + m.linePos + " " + m.message).join("; "));
  const p = await dev.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main", constants: { WG: wg } } });
  pipes.set(key, p);
  return p;
}
const made = [];
function buffer(bytes) {
  const b = dev.createBuffer({ size: Math.max(16, Math.ceil(bytes / 4) * 4), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  made.push(b);
  return b;
}
// The parameter block, laid out as struct P: 8 words. One uniform buffer per dispatch setup.
function params({ n, row, k = 0, cols = 0, a = 0, b = 0 }) {
  const raw = new ArrayBuffer(32), u = new Uint32Array(raw), f = new Float32Array(raw);
  u[0] = n; u[1] = row; u[2] = k; u[3] = cols; f[4] = a; f[5] = b;
  const buf = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(buf, 0, raw);
  made.push(buf);
  return buf;
}
// Elements are indexed as y * row + x, since a dimension holds at most 65,535 workgroups.
function grid(n, wg = 64) {
  const groups = Math.ceil(n / wg), gx = Math.min(groups, 32768, L.maxComputeWorkgroupsPerDimension);
  return { gx, gy: Math.ceil(groups / gx), wg, row: gx * wg };
}
// A dispatch ready to record: bound(pass) sets the pipeline and bind group, go(pass) dispatches.
async function setup(code, p, bufs, g) {
  const pipe = await pipeline(code, g.wg);
  const group = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [params(p), ...bufs].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const bind = (pass) => { pass.setPipeline(pipe); pass.setBindGroup(0, group); };
  const go = (pass) => pass.dispatchWorkgroups(g.gx, g.gy);
  return { bind, go, run: (pass) => { bind(pass); go(pass); } };
}

// One command buffer per repetition. enc: building the commands on the CPU. wall: submit until
// the queue reports the work done. gpu: the pass's own begin and end timestamps (null without the
// timestamp-query feature, or when a pair comes back out of order).
const query = hasTs ? dev.createQuerySet({ type: "timestamp", count: 2 }) : null;
const resolved = hasTs ? dev.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }) : null;
const stamps = hasTs ? dev.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) : null;
async function timed(n, encode, { warm = 2, ts = hasTs } = {}) {
  const t = { gpu: [], wall: [], enc: [] };
  for (let i = 0; i < warm + n; i++) {
    const t0 = performance.now();
    const enc = dev.createCommandEncoder();
    const pass = enc.beginComputePass(ts ? { timestampWrites: { querySet: query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : {});
    encode(pass);
    pass.end();
    if (ts) { enc.resolveQuerySet(query, 0, 2, resolved, 0); enc.copyBufferToBuffer(resolved, 0, stamps, 0, 16); }
    const commands = enc.finish();
    const t1 = performance.now();
    dev.queue.submit([commands]);
    await dev.queue.onSubmittedWorkDone();
    const t2 = performance.now();
    let gpu = null;
    if (ts) {
      await stamps.mapAsync(GPUMapMode.READ);
      const q = new BigUint64Array(stamps.getMappedRange().slice(0));
      stamps.unmap();
      if (q[1] >= q[0]) gpu = Number(q[1] - q[0]) / 1e6;
    }
    if (i >= warm) { t.enc.push(t1 - t0); t.wall.push(t2 - t1); t.gpu.push(gpu); }
  }
  return t;
}
const finite = (xs) => xs.filter((x) => typeof x === "number" && Number.isFinite(x));
function median(xs) { const s = finite(xs).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }
function stats(xs, samples = true) {
  const s = finite(xs), d = { median: median(s), min: s.length ? Math.min(...s) : null, max: s.length ? Math.max(...s) : null, n: s.length };
  if (samples) d.samples = xs;
  return d;
}
const report = (t, samples = true) => Object.assign({ gpu_ms: stats(t.gpu, samples), wall_ms: stats(t.wall, samples), enc_ms: stats(t.enc, samples) },
  t.inner ? { dispatches_per_pass: t.inner } : {});
// A kernel shorter than the clocks can resolve is dispatched several times in one pass and the
// times divided: enough repeats to fill TARGET_MS, found from a short probe. The first run on a
// Mac (2026-12-11) showed Chrome rounding timestamp queries to 65.536 us, and a 64 MB copy takes
// five of those.
const TARGET_MS = o.targetMs || 20;
async function measure(run) {
  const probe = await timed(3, run);
  const one = median(probe.gpu) ?? median(probe.wall);
  const inner = one >= TARGET_MS ? 1 : Math.min(256, Math.ceil(TARGET_MS / Math.max(one, 0.05)));
  const t = await timed(reps, (pass) => { for (let i = 0; i < inner; i++) run(pass); });
  for (const k of ["gpu", "wall", "enc"]) t[k] = t[k].map((x) => (x == null ? null : x / inner));
  t.inner = inner;
  return t;
}
const scaled = (x, f) => (x == null ? null : f(x));

// Read a few 4-byte elements back, as f32 or u32.
async function peek(buf, idx, Type = Float32Array) {
  const stage = dev.createBuffer({ size: 4 * idx.length, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = dev.createCommandEncoder();
  idx.forEach((i, j) => enc.copyBufferToBuffer(buf, i * 4, stage, j * 4, 4));
  dev.queue.submit([enc.finish()]);
  await stage.mapAsync(GPUMapMode.READ);
  const out = Array.from(new Type(stage.getMappedRange().slice(0)));
  stage.unmap(); stage.destroy();
  return out;
}
// A row whose kernel fails (f16 on a compiler that rejects it, say) reports the error; the rest still run.
async function row(base, fn) { try { return Object.assign(base, await fn()); } catch (err) { return Object.assign(base, { error: String((err && err.message) || err) }); } }
async function once(code, p, bufs, g) { const s = await setup(code, p, bufs, g); await timed(1, s.run, { warm: 0, ts: false }); }

const tests = {};
const sections = ["dispatch", "timers", "bandwidth", "alu", "threadgroup", "matvec"];
// A failed section is reported in place and the others still run. Validation and out-of-memory
// errors do not throw in WebGPU, so each section runs inside error scopes.
async function section(name, fn) {
  ctx.progress(sections.indexOf(name) / sections.length, name);
  dev.pushErrorScope("out-of-memory"); dev.pushErrorScope("validation");
  let out;
  try { out = await fn(); } catch (err) { out = { error: String((err && err.message) || err) }; }
  const bad = [await dev.popErrorScope(), await dev.popErrorScope()].filter(Boolean).map((e) => e.message);
  if (bad.length) { if (Array.isArray(out)) out = { rows: out }; out = Object.assign(out || {}, { gpu_errors: bad }); }
  tests[name] = out;
  made.splice(0).forEach((b) => b.destroy());
  ctx.log(name, out && out.error ? "failed: " + out.error : "done");
}

// ---------------------------------------------------------------- 1. dispatch cost

let roundtripGpu = [];
await section("dispatch", async () => {
  const d = buffer(16), one = { gx: 1, gy: 1, wg: 1, row: 1 };
  const s = await setup(K.tiny(), { n: 1, row: 1, a: 1 }, [d], one);
  const out = { dispatches_per_buffer: nDispatch };
  // The pipeline and bind group are set once; each dispatch is one call.
  const bound = await timed(reps, (pass) => { s.bind(pass); for (let i = 0; i < nDispatch; i++) s.go(pass); });
  // Everything is set again before each dispatch, as an engine that alternates kernels does.
  const rebind = await timed(reps, (pass) => { for (let i = 0; i < nDispatch; i++) s.run(pass); });
  for (const [name, t] of [["bound_once", bound], ["rebind", rebind]]) {
    const per = 1000 / nDispatch;
    out[name] = Object.assign(report(t), { us_per_dispatch: { enc: scaled(median(t.enc), (x) => x * per), gpu: scaled(median(t.gpu), (x) => x * per), wall: scaled(median(t.wall), (x) => x * per) } });
  }
  // One dispatch per command buffer: the cost of a round trip to the GPU. Measured without the
  // timestamp queries, which add a resolve and a copy, and then with them for the GPU time.
  const plain = await timed(nRound, s.run, { warm: 10, ts: false });
  out.roundtrip = report(plain);
  let stamped = 0;
  if (hasTs) { const t = await timed(nRound, s.run, { warm: 10 }); out.roundtrip.gpu_ms = stats(t.gpu); roundtripGpu = finite(t.gpu); stamped = nRound + 10; }
  out.count = (await peek(d, [0]))[0];
  out.count_expected = 2 * (reps + 2) * nDispatch + nRound + 10 + stamped;
  return out;
});

// ---------------------------------------------------------------- what the two clocks can resolve

await section("timers", async () => {
  // performance.now(): the smallest step seen across 200 changes of value.
  let step = Infinity, last = performance.now();
  for (let seen = 0; seen < 200;) { const t = performance.now(); if (t !== last) { step = Math.min(step, t - last); last = t; seen++; } }
  // Timestamp queries: the distinct GPU times of identical one-dispatch passes. A browser that
  // rounds timestamps shows a few values a fixed step apart.
  const distinct = [...new Set(roundtripGpu)].sort((a, b) => a - b);
  let gap = null;
  for (let i = 1; i < distinct.length; i++) gap = gap == null ? distinct[i] - distinct[i - 1] : Math.min(gap, distinct[i] - distinct[i - 1]);
  return { performance_now_step_ms: Number.isFinite(step) ? step : null, cross_origin_isolated: !!self.crossOriginIsolated,
    timestamp_query: hasTs, timestamp_distinct_ms: distinct.slice(0, 16), timestamp_distinct_count: distinct.length, timestamp_min_gap_ms: gap };
});

// ---------------------------------------------------------------- 2. memory bandwidth

await section("bandwidth", async () => {
  const cap = Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize);
  const sizes = megabytes.filter((mb) => mb * 2 ** 20 <= cap);
  const maxN = Math.max(...sizes) * 2 ** 20 / 4;
  const s1 = buffer(maxN * 4), s2 = buffer(maxN * 4), d = buffer(maxN * 4), g0 = grid(maxN);
  for (const b of [s1, s2]) await once(K.fill("f32"), { n: maxN, row: g0.row }, [b], g0);
  const rows = [];
  for (const mb of sizes) {
    const n = mb * 2 ** 20 / 4, g = grid(n);
    for (const [kernel, bufs, bytesPer] of [["copy_f32", [s1, d], 8], ["triad_f32", [s1, s2, d], 12]]) {
      rows.push(await row({ kernel, mb_per_buffer: mb }, async () => {
        const t = await measure((await setup(K[kernel](), { n, row: g.row, a: 3 }, bufs, g)).run);
        return Object.assign(report(t), { gb_per_s: scaled(median(t.gpu) ?? median(t.wall), (x) => n * bytesPer / (x / 1000) / 1e9),
          rate_from: median(t.gpu) == null ? "wall" : "gpu", check: await peek(d, [0, 1, n - 1]) });
      }));
    }
  }
  if (sizes.length < megabytes.length) rows.push({ skipped_mb: megabytes.filter((mb) => !sizes.includes(mb)), reason: "over the device's buffer limit" });
  return rows;
});

// ---------------------------------------------------------------- 3. arithmetic rate

const aluKernels = [["alu_f32", () => K.alu("f32")], ["alu_f16", () => K.alu("f16")], ["alu_u32", () => K.alu_u32()]];
await section("alu", async () => {
  const d = buffer(aluN * 4), g = grid(aluN), rows = [];
  for (const [kernel, code] of aluKernels) {
    if (kernel === "alu_f16" && !hasF16) { rows.push({ kernel, skipped: "no shader-f16" }); continue; }
    rows.push(await row({ kernel, threads: aluN, iterations: aluK }, async () => {
      const t = await measure((await setup(code(), { n: aluN, row: g.row, k: aluK, a: 0.999, b: 0.001 }, [d], g)).run);
      return Object.assign(report(t), { giga_iterations_per_s: scaled(median(t.gpu) ?? median(t.wall), (x) => aluN * aluK / (x / 1000) / 1e9),
        rate_from: median(t.gpu) == null ? "wall" : "gpu", check: await peek(d, [1, 2, aluN - 1], kernel === "alu_u32" ? Uint32Array : Float32Array) });
    }));
  }
  return rows;
});

// ---------------------------------------------------------------- 4. workgroup size

await section("threadgroup", async () => {
  const n = sweepMB * 2 ** 20 / 4, s = buffer(n * 4), d = buffer(Math.max(n, aluN) * 4), g0 = grid(n);
  await once(K.fill("f32"), { n, row: g0.row }, [s], g0);
  const limit = Math.min(L.maxComputeWorkgroupSizeX, L.maxComputeInvocationsPerWorkgroup), rows = [];
  for (const wg of [32, 64, 128, 256, 512, 1024].filter((w) => w <= limit)) {
    const ga = grid(aluN, wg), gc = grid(n, wg);
    const alu = await measure((await setup(K.alu("f32"), { n: aluN, row: ga.row, k: aluK, a: 0.999, b: 0.001 }, [d], ga)).run);
    const copy = await measure((await setup(K.copy_f32(), { n, row: gc.row }, [s, d], gc)).run);
    rows.push({ threads_per_group: wg, alu_f32: report(alu, false), copy_f32: report(copy, false) });
  }
  return { max_threads_per_group: limit, copy_mb: sweepMB, rows };
});

// ---------------------------------------------------------------- 5. matrix-vector product by width

await section("matvec", async () => {
  const runs = [], y = buffer(mvRows * 8 * 4);
  for (const [ft, size] of [["f32", 4], ["f16", 2]]) {
    if (ft === "f16" && !hasF16) { runs.push({ type: ft, skipped: "no shader-f16" }); continue; }
    const w = buffer(mvRows * mvCols * size), x = buffer(mvCols * 8 * size), gw = grid(mvRows * mvCols), gx = grid(mvCols * 8);
    const filled = await row({ type: ft }, async () => {
      await once(K.fill(ft), { n: mvRows * mvCols, row: gw.row }, [w], gw);
      await once(K.fill(ft), { n: mvCols * 8, row: gx.row }, [x], gx);
      return {};
    });
    if (filled.error) { runs.push(filled); continue; }
    const g = grid(mvRows);
    for (let width = 1; width <= 8; width++) runs.push(await row({ type: ft, width }, async () => {
      const t = await measure((await setup(K.matvec(ft, width), { n: mvRows, row: g.row, cols: mvCols }, [w, x, y], g)).run);
      return Object.assign(report(t), { weights_gb_per_s: scaled(median(t.gpu) ?? median(t.wall), (v) => mvRows * mvCols * size / (v / 1000) / 1e9),
        rate_from: median(t.gpu) == null ? "wall" : "gpu", check: await peek(y, [0, mvRows - 1, (width - 1) * mvRows]) });
    }));
  }
  return { rows: mvRows, cols: mvCols, runs };
});

ctx.progress(1, "done");
const info = await ctx.describe();
return {
  backend: "webgpu", schema: 1, quick: !!o.quick, date: new Date().toISOString(),
  device: { adapter: info, user_agent: self.navigator ? navigator.userAgent : null, timestamp_query: hasTs, shader_f16: hasF16,
    max_threads_per_group: [L.maxComputeWorkgroupSizeX, L.maxComputeWorkgroupSizeY, L.maxComputeWorkgroupSizeZ], max_buffer_gb: L.maxBufferSize / 1e9 },
  tests,
};
