// GPU Bridge job body: webgpu-kit parity suites on the job's device (the Mac), for a release's README.
// Inputs: cfg (@json) = { kit_sha, suites = ["lpips", "mpgan"] }. Imports the kit's tests/<suite>_ops.js from
// jsDelivr at kit_sha and returns pass/total and the per-case lines.
const cfg = ctx.inputs.cfg;
if (!cfg || !cfg.kit_sha) throw new Error("cfg.kit_sha is required");
const base = `https://cdn.jsdelivr.net/gh/oaustegard/webgpu-kit@${cfg.kit_sha}/`;
const runners = { lpips: ["tests/lpips_ops.js", "runLpipsOps"], mpgan: ["tests/mpgan_ops.js", "runMpganOps"],
                  unet: ["tests/unet_ops.js", "runUnetOps"], conv: ["tests/conv_ops.js", "runConvOps"], convnorm: ["tests/convnorm_ops.js", "runConvNormOps"] };
const device = await ctx.gpu();
const out = { kit_sha: cfg.kit_sha, suites: {} };
const suites = cfg.suites || ["lpips", "mpgan"];
for (const [i, name] of suites.entries()) {
  ctx.progress(i / suites.length, name);
  const [path, fn] = runners[name];
  const mod = await ctx.importModule(base + path);
  const lines = [];
  const res = await mod[fn](device, { log: (m) => lines.push(m) });
  out.suites[name] = { pass: res.filter((r) => r.pass).length, total: res.length, lines };
}
ctx.progress(1, "done");
return out;
