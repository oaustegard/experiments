// GPU Bridge worker runtime: holds the GPU device and a cache across jobs.
// The page fetches this file's text and starts it as a Worker (or prepends it to a job when
// importScripts of blob URLs is refused). A job is the BODY of `async function (ctx)`.
"use strict";
let adapter = null, device = null;
const cache = new Map();
const TYPES = { f32: Float32Array, f16: Uint16Array, u32: Uint32Array, i32: Int32Array, u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, f64: Float64Array };
async function gpu() {
  if (device) return device;
  if (!self.navigator || !navigator.gpu) throw new Error("WebGPU is not available in this browser's workers");
  adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("No WebGPU adapter");
  const want = ["shader-f16", "timestamp-query", "subgroups"].filter((f) => adapter.features.has(f));
  const L = adapter.limits, requiredLimits = {};
  for (const k of ["maxBufferSize", "maxStorageBufferBindingSize", "maxComputeWorkgroupStorageSize", "maxComputeInvocationsPerWorkgroup",
    "maxComputeWorkgroupSizeX", "maxComputeWorkgroupSizeY", "maxComputeWorkgroupSizeZ", "maxComputeWorkgroupsPerDimension", "maxStorageBuffersPerShaderStage"]) if (k in L) requiredLimits[k] = L[k];
  device = await adapter.requestDevice({ requiredFeatures: want, requiredLimits });
  device.lost.then((i) => { postMessage({ t: "lost", s: i.message }); device = null; cache.clear(); });
  return device;
}
async function describe() {
  const d = await gpu(), info = adapter.info || {};
  const L = {}; for (const k of ["maxBufferSize", "maxStorageBufferBindingSize", "maxComputeWorkgroupStorageSize", "maxComputeInvocationsPerWorkgroup", "maxComputeWorkgroupsPerDimension"]) L[k] = d.limits[k];
  return { vendor: info.vendor || "", architecture: info.architecture || "", device: info.device || "", description: info.description || "", features: [...d.features].sort(), limits: L };
}
const pad4 = (n) => Math.max(4, Math.ceil(n / 4) * 4);
// One compute dispatch with group(0) bindings. Returns the read-back arrays and per-iteration wall times.
async function compute({ wgsl, entry = "main", bindings = [], dispatch = [1, 1, 1], read, iterations = 1, constants }) {
  const d = await gpu();
  const key = "pipe:" + entry + ":" + JSON.stringify(constants || {}) + ":" + wgsl;
  let pipe = cache.get(key);
  if (!pipe) {
    const module = d.createShaderModule({ code: wgsl });
    const info = await module.getCompilationInfo();
    const errs = info.messages.filter((m) => m.type === "error");
    if (errs.length) throw new Error("WGSL: " + errs.map((m) => m.lineNum + ":" + m.linePos + " " + m.message).join("; "));
    pipe = await d.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: entry, constants } });
    cache.set(key, pipe);
  }
  const bufs = [], kinds = [];
  bindings.forEach((b, i) => {
    let arr = null, size, usage, ctor = Float32Array, uniform = false;
    if (ArrayBuffer.isView(b)) { arr = b; ctor = b.constructor; }
    else if (b && b.uniform) { arr = b.uniform; ctor = arr.constructor; uniform = true; }
    else if (b && b.size != null) { ctor = TYPES[b.type || "f32"] || Float32Array; size = b.size * ctor.BYTES_PER_ELEMENT; }
    else throw new Error("binding " + i + ": pass a typed array, {uniform: typedArray} or {size, type}");
    size = uniform ? Math.ceil(arr.byteLength / 16) * 16 : pad4(arr ? arr.byteLength : size);
    usage = uniform ? GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST : GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    const buf = d.createBuffer({ size, usage });
    if (arr) d.queue.writeBuffer(buf, 0, arr.buffer, arr.byteOffset, arr.byteLength);
    bufs.push(buf); kinds.push({ ctor, n: arr ? arr.length : b.size, uniform, sized: !arr });
  });
  const bg = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const times = [];
  for (let it = 0; it < Math.max(1, iterations); it++) {
    const enc = d.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(...dispatch); pass.end();
    const t0 = performance.now(); d.queue.submit([enc.finish()]); await d.queue.onSubmittedWorkDone(); times.push(performance.now() - t0);
  }
  const which = read || kinds.map((k, i) => k.sized ? i : -1).filter((i) => i >= 0);
  const enc = d.createCommandEncoder(), stage = {};
  for (const i of which) { stage[i] = d.createBuffer({ size: bufs[i].size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); enc.copyBufferToBuffer(bufs[i], 0, stage[i], 0, bufs[i].size); }
  d.queue.submit([enc.finish()]);
  const out = {};
  for (const i of which) { await stage[i].mapAsync(GPUMapMode.READ); const k = kinds[i]; out[i] = new k.ctor(stage[i].getMappedRange().slice(0, k.n * k.ctor.BYTES_PER_ELEMENT)); stage[i].unmap(); stage[i].destroy(); }
  bufs.forEach((b) => b.destroy());
  const sorted = times.slice(iterations > 1 ? 1 : 0).sort((a, b) => a - b);
  return { out, ms: times, medianMs: sorted[Math.floor(sorted.length / 2)] };
}
self.__jobs = {};
const saving = new Map(); let saveSeq = 0;   // checkpoints sent to the page and not yet answered
onmessage = async (e) => {
  const m = e.data;
  if (m.t === "probe") {
    try { importScripts(URL.createObjectURL(new Blob(["self.__probe = 1;"], { type: "text/javascript" }))); postMessage({ t: "probe", ok: self.__probe === 1 }); }
    catch (err) { postMessage({ t: "probe", ok: false, s: String(err) }); }
    return;
  }
  if (m.t === "describe") { try { postMessage({ t: "describe", info: await describe() }); } catch (err) { postMessage({ t: "describe", err: String(err.message || err) }); } return; }
  if (m.t === "ping") { let ok = false; try { const r = await fetch(m.url); ok = r.ok && (await r.text()) === "gpu-bridge-mirror"; } catch {} postMessage({ t: "ping", ok }); return; }
  if (m.t === "checkpointed") { const f = saving.get(m.seq); saving.delete(m.seq); if (f) f({ saved: m.saved, n: m.n, reason: m.reason }); return; }
  if (m.t !== "run") return;
  const id = m.id;
  const log = (...a) => postMessage({ t: "log", id, s: a.map((x) => typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })()).join(" ") });
  try {
    if (m.src) importScripts(URL.createObjectURL(new Blob([m.src], { type: "text/javascript" })));
    const fn = self.__jobs[id]; delete self.__jobs[id];
    if (typeof fn !== "function") throw new Error("job did not load");
    // progress(f, label): f in [0, 1], or null for "busy, amount unknown"; the page shows it on the job's bar.
    let lastP = 0;
    const progress = (f, s = "") => {
      const now = performance.now();
      if (f !== 1 && now - lastP < 200) return;   // a few updates a second is plenty for a bar
      lastP = now;
      postMessage({ t: "progress", id, f: f == null ? null : Math.max(0, Math.min(1, f)), s: String(s) });
    };
    // Network and CDN failures are often transient: a fresh commit on jsDelivr answers 403 or fails the
    // fetch for a minute or so (wgsl-ab-5..8, 2026-10-26). Retry those with backoff and log each retry;
    // a 404 or any other 4xx fails at once, since that is usually a wrong URL.
    const transient = (err) => err && (err.status ? err.status === 403 || err.status === 408 || err.status === 425 || err.status === 429 || err.status >= 500
      : /failed to fetch|load failed|networkerror|network connection|dynamically imported module|importing a module script/i.test(String(err.message || err)));
    const withRetry = async (what, fn, waits = [2000, 6000, 15000]) => {
      for (let attempt = 0; ; attempt++) {
        try { return await fn(attempt); }
        catch (err) {
          if (attempt >= waits.length || !transient(err)) throw err;
          log(`retry ${attempt + 1}/${waits.length} in ${waits[attempt] / 1000} s: ${String(err.message || err).includes(what) ? "" : what + ": "}${err.message || err}`);
          await new Promise((r) => setTimeout(r, waits[attempt]));
        }
      }
    };
    // fetchBytes(url, label): a Uint8Array of the response, reporting download progress as it streams.
    // A retry of a jsDelivr GitHub URL reads the same file from raw.githubusercontent.com, which has a commit at once.
    // sw.js does this for every request where the browser lets it; this covers the ones where it does not.
    const mirror = (url) => url.replace(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/@]+\/[^/@]+)@([^/]+)\//, "https://raw.githubusercontent.com/$1/$2/");
    const fetchBytes = (url, label = url.split("/").pop()) => withRetry(url, async (attempt) => {
      const r = await fetch(attempt % 2 ? mirror(url) : url);
      if (!r.ok) throw Object.assign(new Error(`${url}: HTTP ${r.status}`), { status: r.status });
      const total = +r.headers.get("content-length") || 0;
      if (!r.body) return new Uint8Array(await r.arrayBuffer());
      const parts = []; let got = 0;
      for (const rd = r.body.getReader(); ;) {
        const { done, value } = await rd.read();
        if (done) break;
        parts.push(value); got += value.length;
        progress(total ? got / total : null, `downloading ${label}: ${(got / 2 ** 20).toFixed(1)}${total ? " of " + (total / 2 ** 20).toFixed(1) : ""} MiB`);
      }
      const out = new Uint8Array(got); let o = 0;
      for (const x of parts) { out.set(x, o); o += x.length; }
      return out;
    });
    // importModule(url): import() with the same retries. A browser may keep a failed module import in its
    // module map, so a retry adds ?retry=N to get a fresh entry (relative imports inside still resolve).
    const importModule = (url) => withRetry(url, (attempt) => import(attempt ? url + (url.includes("?") ? "&" : "?") + "retry=" + attempt : url));
    // checkpoint(value | () => value, { everyMs }): save partial results, so a timeout, a crash or a cancel does not lose
    // them. Each one replaces the last. It does nothing until everyMs (default 5 min, at least m.checkpointMs) has passed
    // since the job started or last saved, and a function is called only then, so it can go in every step of a loop.
    let lastSave = performance.now(), inFlight = false;
    const checkpoint = async (value, { everyMs = 300000 } = {}) => {
      if (!m.checkpointMs) return { saved: false, reason: "this page does not take checkpoints" };
      if (inFlight) return { saved: false, reason: "the previous checkpoint is still uploading" };
      if (performance.now() - lastSave < Math.max(everyMs, m.checkpointMs)) return { saved: false, reason: "too soon" };
      inFlight = true;
      try {
        const v = typeof value === "function" ? await value() : value, seq = ++saveSeq;
        const r = await new Promise((resolve) => {
          saving.set(seq, resolve);
          // a value that can't be sent (a function, a GPUBuffer) is logged; it does not end a job that has run for minutes
          try { postMessage({ t: "checkpoint", id, seq, value: v }); } catch (err) { saving.delete(seq); resolve({ saved: false, reason: String((err && err.message) || err) }); }
        });
        if (!r.saved) log("checkpoint not saved: " + r.reason);
        return r;
      } finally { inFlight = false; lastSave = performance.now(); }
    };
    const ctx = { inputs: m.inputs, gpu, compute, cache, log, progress, checkpoint, fetchBytes, importModule, describe, types: TYPES, get device() { return device; } };
    const t0 = performance.now();
    const result = await fn(ctx);
    postMessage({ t: "done", id, result, runMs: performance.now() - t0 });
  } catch (err) {
    // Safari's err.stack has only the frames, not the message (moedern-1 came back as a bare stack), so send both.
    const head = err && err.message ? `${err.name || "Error"}: ${err.message}` : String(err), stack = (err && err.stack) || "";
    postMessage({ t: "error", id, s: stack.includes(head) ? stack : stack ? head + "\n" + stack : head });
  }
};
