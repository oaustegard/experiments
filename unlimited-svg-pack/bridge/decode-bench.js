// GPU Bridge job: time the Unlimited-SVG decoder (web/decoder.js) on a real GPU from a hosted pack.
// inputs:
//   pack    URL of the pack directory (manifest.json + shards), e.g. the q4 pack
//   code    URL of the web/ directory holding pack.js and decoder.js (a jsDelivr URL pinned to a commit), or
//   sha     an oaustegard/experiments commit, from which the jsDelivr URL is built
//   tokens  tokens to decode per run (default 256)
//   sizes   image sizes whose prompt lengths to time (default [512, 2048]: 76 and 1,060 prompt tokens)
//   rows    optional f32 [n, 1280] image rows (a reference case's img_rows) for the first size; without it the
//           rows are seeded noise, which times the same kernels on meaningless text
//   ids     optional reference greedy ids for `rows`: the run then also reports how many leading ids match
//   reps    timed runs per size after one warm-up run (default 2)
//   batch   decode steps per submit and readback (default 16)
// Reports, per size: prefill ms, decode ms per token and tokens per second over `tokens` steps (the end token is
// ignored so every run decodes the full count), dispatches per step, and the adapter.
const { pack: packUrl, sha, tokens = 256, sizes = [512, 2048], reps = 2, batch = 16 } = ctx.inputs;
if (!packUrl) throw new Error("inputs.pack (the pack's URL) is required");
const code = (ctx.inputs.code || (sha ? `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${sha}/unlimited-svg-pack/web/` : "")).replace(/\/?$/, "/");
if (code === "/") throw new Error("inputs.code (URL of web/) or inputs.sha is required");
const { Pack } = await ctx.importModule(code + "pack.js");
const { Decoder } = await ctx.importModule(code + "decoder.js");
const device = await ctx.gpu();
const errors = [];
device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
const desc = ctx.describe ? await ctx.describe() : null;
const info = (desc && (desc.info || desc.adapter)) || {};
const deviceName = [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(" ") || "unknown adapter";
ctx.log("device: " + deviceName);

let t = performance.now();
const pack = await Pack.open(packUrl.replace(/\/?$/, "/"), { onProgress: (f, label) => ctx.progress(0.5 * (typeof f === "number" && f <= 1 ? f : 0), "download " + (label ?? "")) });
const maxCtx = Math.max(...sizes.map((S) => (S / 64) * (S / 64 + 1) + 4)) + tokens + 16;
const dec = await Decoder.create(device, pack, { maxCtx, onProgress: (f, label) => ctx.progress(0.5 + 0.3 * f, "upload " + label) });
pack.release();
await device.queue.onSubmittedWorkDone();
const loadMs = performance.now() - t;
const c = dec.cfg, H = c.H;
ctx.log(`loaded ${(dec.weightBytes / 1e6).toFixed(0)} MB of decoder weights, ${dec.shaderCount} shaders, in ${Math.round(loadMs)} ms`);

let sd = 12345;
const u = () => { sd = (sd + 0x6d2b79f5) | 0; let x = Math.imul(sd ^ (sd >>> 15), 1 | sd); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const noise = (n) => Float32Array.from({ length: n * H }, () => 0.05 * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()));
const image = pack.manifest.config.image_token_id ?? 128815;
const out = { device: deviceName, adapter: desc, pack: packUrl, scheme: pack.manifest.scheme, weightMB: +(dec.weightBytes / 1e6).toFixed(1), loadMs: Math.round(loadMs), tokens, batch, runs: [], errors };
const total = sizes.length * (reps + 1);
let done = 0;
for (const [si, S] of sizes.entries()) {
  const q = S / 64, n = q * (q + 1) + 1;
  const real = si === 0 && ctx.inputs.rows && ctx.inputs.rows.length === n * H;
  const rows = real ? ctx.inputs.rows : noise(n);
  const prompt = [c.bos ?? 0, ...Array(n).fill(image), 125430, 28];
  const row = { S, promptTokens: prompt.length, rows: real ? "reference img_rows" : "seeded noise", prefillMs: [], msPerToken: [], tokPerS: [] };
  for (let r = 0; r <= reps; r++) {
    const g = await dec.generate(prompt, 1, rows, { maxTokens: tokens, batch, ignoreEos: true, temperature: 0, seed: 0 });
    const steps = g.ids.length - 1;
    ctx.progress(0.8 + 0.2 * ++done / total, `S ${S} run ${r}`);
    if (r === 0) {   // warm-up: pipelines and buffers first used here
      row.warmup = { prefillMs: Math.round(g.prefillMs), msPerToken: +(g.decodeMs / steps).toFixed(3) };
      row.generated = g.ids.length; row.stopped = g.stopped; row.dispatchesPerStep = dec.dispatchesPerStep;
      row.firstIds = Array.from(g.ids.slice(0, 32));
      if (real && ctx.inputs.ids) { const w = Array.from(ctx.inputs.ids); let same = 0; while (same < w.length && same < g.ids.length && g.ids[same] === w[same]) same++; row.sameAsReference = same; row.referenceIds = w.length; }
      continue;
    }
    row.prefillMs.push(Math.round(g.prefillMs));
    row.msPerToken.push(+(g.decodeMs / steps).toFixed(3));
    row.tokPerS.push(+(steps / (g.decodeMs / 1000)).toFixed(1));
  }
  ctx.log(JSON.stringify(row));
  out.runs.push(row);
}
dec.destroy();
return out;
