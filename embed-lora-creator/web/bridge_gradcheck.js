// GPU Bridge job body (async function (ctx)): web/gradcheck.js on a real GPU. Inputs: cfg { sha } and
// the files of fixtures/gradcheck as raw bytes named meta, ids, lens, params0, grads, params1, vecs.
const { cfg } = ctx.inputs;
const code = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/embed-lora-creator/web/`;
const { gradcheck } = await ctx.importModule(code + "gradcheck.js");
const base = "https://austegard.com/bsky/embedders/models/ettin/";
const device = await ctx.gpu();
const get = async (p) => {
  if (p.startsWith("model/")) return ctx.fetchBytes(base + p.slice(6));
  const u = ctx.inputs[p.split("/").pop().replace(/\.(bin|json)$/, "")];
  if (!u) throw new Error(`no input for ${p}`);
  return new Uint8Array(u);   // a copy that owns its buffer at offset 0
};
const out = await gradcheck(device, get);
out.describe = ctx.describe ? await ctx.describe() : null;
out.sha = cfg.sha;
return out;
