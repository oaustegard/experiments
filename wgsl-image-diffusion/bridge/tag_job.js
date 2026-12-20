// GPU Bridge job: one ~25-minute leg of the tag-model fine-tune (web/train/tag_train.js, the browser twin of train/tagtrain.py).
// Body of an async function (ctx); code is loaded from jsDelivr at a pushed experiments commit (cfg.sha).
//
// Inputs: cfg = @json {
//   sha            experiments commit that holds web/train/tag_train.js and a vendored kit with train/unet.js (required)
//   steps (100000) upper bound for this job; minutes (25) wall-clock box; res (64); bs (64); micro (16)
//   step           the global step this job must start at (the previous job's result.step); default 0. Checked against the cache.
//   seed (0), lr (1e-4), lr_emb (3e-3: cls.weight only; warmup applies to both), warmup (200), ema (0.999), readEvery (8)
//   sched_base (0) the global step of the first schedule row the inputs hold
//   job            this job's number in the chain (1, 2, ...); default: counted in the tab's cache
//   return_every (4) return the EMA weights every this many jobs; final (false) return them now regardless
//   data_base      R2 directory (default https://pub-.../data/wgsl-image-diffusion/afhq64-v1)
//   teacher_url    teacher weights.bin (default R2 models/wgsl-image-diffusion/model/weights.bin); only fetched for a fresh start }
// Raw inputs (:u8): idx (u32 little-endian [rows, bs]), flip (u8 [rows, bs]), kept (u8 [rows, bs, 8]), drop (u8 [rows, bs]), from
// run/tag_ref.py schedule; optionally ema16 (the f16 weights.bin a previous job returned: u16 or u8 bytes) to resume if the tab's cache is empty.
//
// State {params, m, v, ema, step} lives on the GPU in ctx.cache between jobs (the tab keeps it), so a job returns only: how ("cache" |
// "ema16" | "teacher": where the state came from), step, losses (f32 per step), steps_done, ms_per_step, wall_ms, device info, and, on a
// return job, ema16_0..ema16_{n-1} (Uint16Array parts of web/model's weights.bin layout, ema16_parts = n) and manifest (names = the tag names). Resume from ema16 loads params =
// EMA = the f16 weights with fresh Adam (the warmup and Adam's bias correction restart there).
const { cfg } = ctx.inputs;
const R2 = "https://model-packs.austegard.workers.dev";   // the R2 bucket through a Worker: r2.dev rate-limits the Mac
if (!cfg || !cfg.sha) throw new Error("cfg.sha (a pushed experiments commit) is required");
const base = `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${cfg.sha}/wgsl-image-diffusion/`;
const dataBase = (cfg.data_base ?? `${R2}/data/wgsl-image-diffusion/afhq64-v1`).replace(/\/$/, "");
const teacherUrl = cfg.teacher_url ?? `${R2}/models/wgsl-image-diffusion/model/weights.bin`;
const res = cfg.res ?? 64, bs = cfg.bs ?? 64, micro = cfg.micro ?? 16, minutes = cfg.minutes ?? 25;
// cfg.step "cache": continue from whatever step the tab's state is at (after a job whose result could not be read)
const wantStep = cfg.step === "cache" ? null : (cfg.step ?? 0);
ctx.progress(0.01, "loading code");
const M = await ctx.importModule(base + "web/train/tag_train.js");
const ab = (b) => (b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b);
const view = (k, T) => { const v = ctx.inputs[k]; if (!v) throw new Error(`input ${k} is missing`); return new T(ab(v)); };
const io = {
  fetchBytes: async (p) => ab(await ctx.fetchBytes(/^https?:/.test(p) ? p : base + p)),
  log: (m) => ctx.log(String(m)),
};
io.fetchJson = async (p) => JSON.parse(new TextDecoder().decode(new Uint8Array(await io.fetchBytes(p))));
const device = await ctx.gpu();
const persistent = !!ctx.cache;
const cache = ctx.cache ?? new Map();
const key = "tagSession";
const teacherManifest = (cache.get("tagTeacherManifest") ?? (cache.set("tagTeacherManifest", await io.fetchJson("web/model/manifest.json")), cache.get("tagTeacherManifest")));

// ---- the state: the cache's, else the returned f16 weights, else the teacher -----------------------------
let S = cache.get(key), how = "cache";
if (S && (S.device !== device || S.res !== res || S.bs !== bs || S.micro !== micro)) { ctx.log("cached session does not match this device or cfg; dropping it"); S = null; }
// cfg.reset drops the cached session: its trainer object was built by the code of the job that created it, so a
// change to the trainer (e.g. lr_emb, 2026-12-20) only takes effect in a session rebuilt from ema16
if (S && cfg.reset) {
  if (!ctx.inputs.ema16) throw new Error("cfg.reset needs an ema16 input to rebuild the session from");
  ctx.log(`cfg.reset: dropping the cached session at step ${S.step}`);
  S = null;
}
if (S && wantStep !== null && S.step !== wantStep) {
  if (!ctx.inputs.ema16) throw new Error(`cached state is at step ${S.step}, cfg.step is ${wantStep}, and no ema16 input to resume from`);
  ctx.log(`cached state is at step ${S.step}, cfg.step is ${wantStep}: resuming from ema16 instead`);
  S = null;
}
if (!S && wantStep === null && !ctx.inputs.ema16) throw new Error('cfg.step "cache" but the tab holds no training state and there is no ema16 input');
const dataMan = await io.fetchJson(`${dataBase}/manifest.json`);
const T = dataMan.names.length;
if (!S) {
  if (ctx.inputs.ema16) {
    S = await M.createSession(device, { res, bs, micro, T, init: { ema16: view("ema16", Uint16Array), teacherManifest, step: wantStep ?? 0 } });
  } else {
    if (wantStep) throw new Error(`cfg.step ${wantStep} with an empty cache and no ema16 input: nothing to resume from`);
    ctx.progress(0.03, "teacher weights");
    const weights = view_teacher(await ctx.fetchBytes(teacherUrl));
    S = await M.createSession(device, { res, bs, micro, T, init: { teacher: { weights, manifest: teacherManifest, vocab: { names: dataMan.names, slots: dataMan.slots } } } });
  }
  how = S.how;
  cache.set(key, S);
}
function view_teacher(b) { return new Uint16Array(ab(b)); }
S.res = res; S.bs = bs; S.micro = micro;
ctx.log(`state: ${how} at step ${S.step} (adamBase ${S.adamBase}); tab cache persistent: ${persistent}`);

// ---- train ---------------------------------------------------------------------------------------------
const schedule = { idx: view("idx", Uint32Array), flip: view("flip", Uint8Array), kept: view("kept", Uint8Array), drop: view("drop", Uint8Array), base: cfg.sched_base ?? 0 };
const t0 = performance.now();
const r = await M.train(device, io, { session: S, schedule, dataBase, cache: (S.dataCache ??= new Map()), seed: cfg.seed ?? 0, steps: cfg.steps ?? 100000, minutes,
  lr: cfg.lr ?? 1e-4, lr_emb: cfg.lr_emb ?? 3e-3, warmup: cfg.warmup ?? 200, ema: cfg.ema ?? 0.999, readEvery: cfg.readEvery ?? 8, progress: (f, l) => ctx.progress(0.05 + 0.9 * f, l) });
const jobNo = cfg.job ?? ((cache.get("tagJobs") ?? 0) + 1);
cache.set("tagJobs", jobNo);
const out = { how, step: r.step, steps_done: r.steps_done, ms_per_step: r.ms_per_step, wall_ms: performance.now() - t0, losses: r.losses,
  loss_first: r.losses[0], loss_last: r.losses[r.losses.length - 1], job: jobNo, persistent, T };
if (cfg.final || jobNo % (cfg.return_every ?? 4) === 0) {
  ctx.progress(0.97, "exporting EMA weights");
  const ex = await M.exportEma(S, teacherManifest, dataMan.names);
  // in parts: GitHub's blob API refuses one 46 MB file (HTTP 422, tag-mac-2); ema16_0, ema16_1, ... concatenate to weights.bin
  const PART = 6 << 20;                                   // 6M halves = 12 MB per part
  const w = ex.weights;
  out.ema16_parts = Math.ceil(w.length / PART);
  for (let k = 0; k < out.ema16_parts; k++) out[`ema16_${k}`] = w.slice(k * PART, Math.min(w.length, (k + 1) * PART));
  out.manifest = ex.manifest; out.returned_weights = true;
} else out.returned_weights = false;
ctx.progress(1, "done");
return out;
