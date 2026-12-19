// GPU Bridge job: web/gradcheck.js's full-network gradcheck on a real GPU, code at a pushed experiments commit.
// Inputs: cfg = { sha, which: "network" | "network16" | "layers" }, and each fixture file the check reads,
// keyed by its file name with dots replaced by "_" (meta_json, net64to256_params_f32_bin, ...).
const { cfg } = ctx.inputs;
const base = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/wgsl-conv-train/`;
ctx.progress(0.01, "loading code");
const mod = await ctx.importModule(base + "web/gradcheck.js");
const key = (p) => p.split("/").pop().replace(/\./g, "_");
const bytes = (p) => {
  const v = ctx.inputs[key(p)];
  if (!v) throw new Error(`missing input ${key(p)}`);
  return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
};
const io = {
  fetchBytes: async (p) => bytes(p),
  fetchJson: async (p) => JSON.parse(new TextDecoder().decode(bytes(p))),
  log: (m) => ctx.log(String(m)),
};
const device = await ctx.gpu();
const t0 = performance.now();
const r = await mod[cfg.which || "network"](device, io);
return { ...r, wall_ms: performance.now() - t0 };
