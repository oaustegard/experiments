// gpu-diag.js: report WGSL compile errors with the browser's own message and the failing lines.
// Bevy (through wgpu) only says "Fragment module is invalid"; the browser knows the line and the reason.
// Load after relay.js and before the engine. Logs through window.relay when present, else the console.
(function () {
  "use strict";
  if (typeof GPUDevice === "undefined" || !GPUDevice.prototype.createShaderModule) return;
  const say = (msg, attrs) => (window.relay && window.relay.log ? window.relay.log(msg, attrs) : console.warn(msg, attrs));
  const orig = GPUDevice.prototype.createShaderModule;
  let count = 0, reported = 0;
  GPUDevice.prototype.createShaderModule = function (desc) {
    const mod = orig.call(this, desc);
    const n = ++count;
    if (mod && typeof mod.getCompilationInfo === "function") {
      mod.getCompilationInfo().then((info) => {
        const bad = info.messages.filter((m) => m.type === "error");
        if (!bad.length || reported >= 6) return;
        reported++;
        if (typeof window.onGpuShaderError === "function") window.onGpuShaderError(bad[0]);
        const lines = String(desc.code || "").split("\n");
        for (const m of bad.slice(0, 4)) {
          const at = Math.max(0, (m.lineNum || 1) - 1);
          const snippet = lines.slice(Math.max(0, at - 6), at + 4)
            .map((l, i) => `${Math.max(0, at - 6) + i + 1}${Math.max(0, at - 6) + i === at ? ">" : ":"} ${l}`).join("\n");
          say("wgsl compile error", { module: n, label: desc.label || "", line: m.lineNum, pos: m.linePos,
            message: m.message, lines: lines.length, snippet });
        }
      }).catch((e) => say("getCompilationInfo failed", { error: String(e) }));
    }
    return mod;
  };
  const origReq = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (desc) {
    const dev = await origReq.call(this, desc);
    dev.addEventListener("uncapturederror", (ev) => say("gpu uncaptured error", { message: String(ev.error && ev.error.message) }));
    dev.lost.then((i) => say("gpu device lost", { reason: i.reason, message: i.message }));
    say("gpu device", { features: [...dev.features].sort().join(","),
      maxStorageTexturesPerShaderStage: dev.limits.maxStorageTexturesPerShaderStage,
      maxColorAttachmentBytesPerSample: dev.limits.maxColorAttachmentBytesPerSample });
    return dev;
  };
})();
