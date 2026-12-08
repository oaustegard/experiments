// GPU Bridge job: load a hosted pack on the real GPU, transcribe each clip_* input (16 kHz mono f32) reps+1 times,
// and report the median time per phase, the text and the segments. `base` must be a commit-pinned URL of web/
// (the bridge worker caches modules by URL for its whole life).
const { base, pack, reps = 2, language = "auto" } = ctx.inputs;
const clips = Object.fromEntries(Object.entries(ctx.inputs).filter(([k]) => k.startsWith("clip_")));
const med = (a) => { const s = (a.length > 1 ? a.slice(1) : a).sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const { Cohere } = await ctx.importModule(base + "cohere.js");
const { Tokenizer } = await ctx.importModule(base + "tokenizer.js");
const { Transcriber } = await ctx.importModule(base + "transcribe.js");
const device = await ctx.gpu();
const errors = [];
device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
let t = performance.now();
const shared = new Map();
const [model, tok, atok] = await Promise.all([
  Cohere.load(device, pack, { onProgress: (a, b) => ctx.progress(0.5 * a / b, "pack") }),
  Tokenizer.load(pack + "tokenizer.json", { shared }),
  Tokenizer.load(pack + "alignment_tokenizer.json", { shared }),
]);
const loadMs = performance.now() - t;
ctx.log("loaded in " + loadMs.toFixed(0) + " ms");
const tr = new Transcriber(model, tok, atok);
const out = { loadMs, clips: [], errors };
let i = 0;
for (const [name, pcm] of Object.entries(clips)) {
  const runs = [];
  let res = null;
  for (let r = 0; r < reps + 1; r++) {
    const timings = {};
    res = await tr.transcribe(pcm, { language, timings });
    runs.push(timings);
  }
  const keys = Object.keys(runs[0]).filter((k) => typeof runs[0][k] === "number");
  const m = Object.fromEntries(keys.map((k) => [k, med(runs.map((x) => x[k]))]));
  out.clips.push({ clip: name, seconds: pcm.length / 16000, median: m, text: res.text, chunks: res.chunks });
  ctx.log(JSON.stringify({ clip: name, seconds: pcm.length / 16000, median: m }));
  ctx.progress(0.5 + 0.5 * (++i) / Object.keys(clips).length, name);
}
return out;
