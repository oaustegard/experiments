// Headless shim for bridge/kit_conv_job.js: builds a fake ctx around the device and runs the job body with the kit
// served from /exp/web/webgpu-kit/ instead of jsDelivr. Small reps and batch 1 by default.
//   NODE_PATH=$(npm root -g) node run/headless.mjs kit_conv_local:run results/kit_conv_swiftshader.json
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

export async function run(device, io, over = {}) {
  const src = new TextDecoder().decode(await io.fetchBytes("bridge/kit_conv_job.js"));
  const adapter = await navigator.gpu.requestAdapter();
  const ai = adapter.info ?? {};
  const cfg = { kit_sha: "62cd7a3f310b84d9e0d02d0a9a086d883c7e5043", kit_base: new URL("/exp/web/webgpu-kit/", location.href).href, reps: 2, batch: 1, inner: 1, chunks: [256, 1024], ...over };
  const ctx = {
    inputs: { cfg },
    gpu: async () => device,
    describe: async () => ({ adapter: { vendor: ai.vendor, architecture: ai.architecture, device: ai.device, description: ai.description } }),
    importModule: (u) => import(u),
    log: (m) => io.log(m),
    progress: (f, l) => io.log(`progress ${f == null ? "-" : f.toFixed(2)} ${l ?? ""}`),
  };
  const r = await new AsyncFunction("ctx", src)(ctx);
  return { ok: r.pass === r.total, ...r };
}
