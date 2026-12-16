// Device setup and checked helpers for ilogs-web. Nothing here fails silently: every validation / out-of-memory /
// internal error, every shader compile message, device loss and uncaptured error lands in ctx.errors, and the
// page turns a non-empty list into a failed run.
const MiB = 1024 * 1024;

// opts.maxBindingBytes: largest storage binding / buffer the caller will make (default: the WebGPU defaults, 128 / 256 MiB).
// Only those two limits are requested, and only when the default is not enough.
export async function initGpu({ maxBindingBytes = 0, maxBufferBytes = 0, log = () => {} } = {}) {
  const errors = [];
  const fail = (kind, msg) => { errors.push({ kind, msg: String(msg) }); log(`GPU ${kind}: ${msg}`); };
  if (!("gpu" in navigator)) throw new Error("no navigator.gpu (WebGPU unavailable)");
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("requestAdapter() returned null");
  if (!navigator.gpu.wgslLanguageFeatures?.has("packed_4x8_integer_dot_product"))
    throw new Error("WGSL language feature packed_4x8_integer_dot_product is not available");
  const requiredLimits = {};
  const want = (name, bytes, dflt) => {
    if (bytes <= dflt) return;
    if (bytes > adapter.limits[name]) throw new Error(`need ${name} >= ${bytes}, adapter offers ${adapter.limits[name]}`);
    requiredLimits[name] = bytes;
  };
  want("maxStorageBufferBindingSize", maxBindingBytes, 128 * MiB);
  want("maxBufferSize", Math.max(maxBufferBytes, maxBindingBytes), 256 * MiB);
  const device = await adapter.requestDevice({ requiredLimits });
  device.lost.then((info) => { if (info.reason !== "destroyed") fail("device-lost", `${info.reason}: ${info.message}`); });
  device.addEventListener("uncapturederror", (e) => fail("uncaptured", e.error.message));

  const scoped = async (label, fn) => {
    for (const f of ["validation", "out-of-memory", "internal"]) device.pushErrorScope(f);
    let r, thrown = null;
    try { r = await fn(); } catch (e) { thrown = e; }
    for (let i = 0; i < 3; i++) { const e = await device.popErrorScope(); if (e) fail(label, e.message); }
    if (thrown) throw thrown;
    return r;
  };

  // Compile WGSL, surface every compiler message (errors fail), build the pipeline inside error scopes.
  async function pipeline(code, { entry = "main", label = "shader", constants } = {}) {
    return scoped(`pipeline:${label}`, async () => {
      const module = device.createShaderModule({ code, label });
      const info = await module.getCompilationInfo();
      let bad = false;
      for (const m of info.messages) {
        const line = `${label}:${m.lineNum}:${m.linePos} ${m.type}: ${m.message}`;
        log(line);
        if (m.type === "error") { bad = true; fail("compile", line); }
      }
      if (bad) throw new Error(`shader ${label} failed to compile: ` +
        info.messages.filter((m) => m.type === "error").map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join(" | "));
      return device.createComputePipelineAsync({ layout: "auto", label, compute: { module, entryPoint: entry, constants } });
    });
  }

  // Storage buffer from a typed array (or byte size), usable as input and output.
  function buffer(src, { usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, label } = {}) {
    const size = typeof src === "number" ? src : src.byteLength;
    const b = device.createBuffer({ size: Math.max(4, (size + 3) & ~3), usage, label });
    if (typeof src !== "number") device.queue.writeBuffer(b, 0, src.buffer ? new Uint8Array(src.buffer, src.byteOffset, src.byteLength) : src);
    return b;
  }

  // Dispatch one compute pipeline with the buffers bound to group 0 in order; submit inside an error scope.
  async function dispatch(pl, buffers, [x, y = 1, z = 1], label = "dispatch") {
    return scoped(`submit:${label}`, async () => {
      const bg = device.createBindGroup({ layout: pl.getBindGroupLayout(0),
        entries: buffers.map((b, i) => ({ binding: i, resource: { buffer: b } })) });
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pl); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(x, y, z); pass.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
    });
  }

  // One staging buffer per readback; returns an ArrayBuffer copy of `bytes` bytes starting at `offset`.
  async function readback(buf, bytes = buf.size, offset = 0) {
    const size = (bytes + 3) & ~3;
    return scoped("readback", async () => {
      const st = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(buf, offset, st, 0, size);
      device.queue.submit([enc.finish()]);
      await st.mapAsync(GPUMapMode.READ);
      const out = st.getMappedRange().slice(0, bytes);
      st.unmap(); st.destroy();
      return out;
    });
  }

  return { adapter, device, errors, fail, scoped, pipeline, buffer, dispatch, readback,
    info: { limits: { maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize, maxBufferSize: device.limits.maxBufferSize },
      features: [...adapter.features].length, requestedLimits: requiredLimits } };
}
