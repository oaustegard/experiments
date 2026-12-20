// Browser trainer for the tag model: train/tagtrain.py's fine-tune (UNet with one class row per tag, conditioning = float weights
// over the T + 1 class rows) on UNetTrainer (unet.js). run/tag_ref.py is its torch replay; run/tag_check.mjs compares the two.
//
//   const S = await createSession(device, { res, bs, micro, init: { teacher: { weights, manifest } } | { state } | { ema16, teacherManifest }, ... });
//   const r = await train(device, io, { session: S, schedule, dataBase, steps, minutes, ... });
//   const { weights, manifest } = await exportEma(S, teacherManifest);     // f16 Uint16Array in web/model's weights.bin layout
//
// Per step (all randomness is a function of the schedule files and (seed, step, image-in-batch); see run/tag_ref.py's header):
//   shards -> SRC8 (u8) -> img_load (flip) -> X0;  noise kernel (X = 0, sigma = 1) -> EPS;  t = sigmoid(g at element CHW) on the CPU;
//   flow_mix -> XT = (1-t) X0 + t EPS, TGT = EPS - X0;  per micro-batch: copy the slice into the trainer, forward + loss + backward
//   (accumulated, loss scaled by the full batch), then AdamW with global-norm clip 1 and the EMA, as train/tagtrain.py.
//
// A step is global: session.step is the schedule row the next step uses, the 0-based index in the learning-rate warmup and the EMA
// decay; adamBase is the step at which Adam's moments were zeroed (0 for a fresh run; the warmup and Adam's bias correction restart there
// when a session resumes from weights alone).
import { UNetTrainer, paramLayout, pack, unpack } from "./unet.js";
import { g256, noiseG } from "./webgpu-kit/train/convnorm.js";

const TDIM = 128;

// ---- float16 <-> float32 (round to nearest even) ----------------------------------------------------
const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
export function toF16(x) {
  _f[0] = x;
  const b = _u[0], sign = (b >>> 16) & 0x8000, e = (b >>> 23) & 0xff;
  let m = b & 0x7fffff;
  if (e === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
  const ne = e - 127 + 15;
  if (ne >= 31) return sign | 0x7c00;
  if (ne <= 0) {
    if (ne < -10) return sign;
    m |= 0x800000;
    const sh = 14 - ne;
    let hm = m >>> sh;
    const rem = m & ((1 << sh) - 1), half = 1 << (sh - 1);
    if (rem > half || (rem === half && (hm & 1))) hm++;
    return sign | hm;
  }
  let hm = m >>> 13;
  const rem = m & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && (hm & 1))) hm++;
  return sign | ((ne << 10) + hm);
}
export function fromF16(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}
export const f16Array = (a) => { const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = toF16(a[i]); return o; };
export const f32Array = (h) => { const o = new Float32Array(h.length); for (let i = 0; i < h.length; i++) o[i] = fromF16(h[i]); return o; };

// ---- weights: teacher-derived init, f16 export ----------------------------------------------------------
// tensors of an f16 weights.bin + manifest ({ tensors: name -> [offset, shape] }) as { name: Float32Array } in torch layout
export function tensorsOf(weights, manifest) {
  const out = {};
  for (const [k, [o, shape]] of Object.entries(manifest.tensors)) out[k] = f32Array(weights.subarray(o, o + shape.reduce((a, b) => a * b, 1)));
  return out;
}

// The teacher's (cat, dog, wild, null) model as the T-tag model: every layer copied, species rows from the old cat / dog / wild rows
// (any wild species -> 2), other tag rows zero, the null row from the old null row (index 3). Returns the flat parameter array.
export function teacherInit(weights, manifest, { names, slots }) {
  const t = tensorsOf(weights, manifest), old = t["cls.weight"], E = 256, T = names.length;
  const cls = new Float32Array((T + 1) * E);
  names.forEach((n, j) => { if (slots[j] === "species") cls.set(old.subarray((n === "cat" ? 0 : n === "dog" ? 1 : 2) * E, (n === "cat" ? 0 : n === "dog" ? 1 : 2) * E + E), j * E); });
  cls.set(old.subarray(3 * E, 4 * E), T * E);
  t["cls.weight"] = cls;
  return pack(t, T);
}

// The EMA parameters as web/model's weights.bin (f16, manifest tensors in the teacher's order) with the tag names as manifest.names.
export function exportWeights(flat, T, teacherManifest, names) {
  const pl = paramLayout(T), byName = Object.fromEntries(pl.layout.map((e) => [e.name, e])), t = unpack(flat, T);
  const keys = Object.keys(teacherManifest.tensors);
  if (keys.length !== pl.layout.length || keys.some((k) => !byName[k])) throw new Error("exportWeights: the teacher manifest's tensors differ from the trainer's parameters");
  const tensors = {}; let off = 0;
  for (const k of keys) { tensors[k] = [off, byName[k].shape]; off += byName[k].size; }
  const weights = new Uint16Array(off);
  for (const k of keys) weights.set(f16Array(t[k]), tensors[k][0]);
  return { weights, manifest: { ...teacherManifest, n: off, tensors, nclass: T, names } };
}

// ---- data ---------------------------------------------------------------------------------------------
// Tag matrix (u8 [n, T]) and the shards holding `need` (global image indices) as GPU buffers; both kept in `cache` (a Map) across calls.
export async function loadData(device, io, { dataBase, cache, need }) {
  if (cache.device && cache.device !== device) throw new Error("data cache belongs to another device");
  cache.device = device;
  const man = cache.get("manifest") ?? (cache.set("manifest", await io.fetchJson(`${dataBase}/manifest.json`)), cache.get("manifest"));
  if (!cache.has("tags")) {
    const b = new Uint8Array(await io.fetchBytes(`${dataBase}/${man.tags.file}`));
    if (b.length !== man.tags.bytes) throw new Error(`${man.tags.file}: ${b.length} bytes, manifest ${man.tags.bytes}`);
    cache.set("tags", b);
  }
  const ids = new Set();
  for (const g of need) ids.add(Math.floor(g / man.per_shard));
  for (const k of [...ids].sort((a, b) => a - b)) {
    if (cache.has(`shard:${k}`)) continue;
    const m = man.shards[k], bytes = await io.fetchBytes(`${dataBase}/${m.file}`);
    if (bytes.byteLength !== m.bytes || bytes.byteLength % 4) throw new Error(`${m.file}: ${bytes.byteLength} bytes, manifest ${m.bytes}`);
    const buf = device.createBuffer({ size: bytes.byteLength, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, mappedAtCreation: true, label: m.file });
    new Uint8Array(buf.getMappedRange()).set(new Uint8Array(bytes));
    buf.unmap();
    cache.set(`shard:${k}`, { buf, count: m.count, start: m.start });
  }
  return { man, tags: cache.get("tags") };
}

// ---- session ------------------------------------------------------------------------------------------
// opts: { res, bs, micro, T, init } with init one of
//   { teacher: { weights: Uint16Array, manifest, vocab: { names, slots } } }   fresh from the teacher-derived weights, fresh Adam
//   { state: { params, m, v, ema, step, adamBase? } }                          a full state (as readState returns)
//   { ema16: Uint16Array (weights.bin layout), teacherManifest, step, adamBase? }  params = EMA = the returned f16 weights, fresh Adam
// session.how says which one was used.
export async function createSession(device, opts) {
  const { res, bs, micro = bs, T, init } = opts;
  if (bs % micro) throw new Error(`micro ${micro} does not divide bs ${bs}`);
  const tr = await UNetTrainer.create(device, { N: micro, res, nclass: T, optim: true });
  const S = { tr, device, res, bs, micro, T, step: 0, adamBase: 0, how: null };
  const wb = (b, a) => device.queue.writeBuffer(b, 0, a);
  if (init.state) {
    const st = init.state;
    tr.setParams(st.params); wb(tr.EMA, st.ema ?? st.params);
    if (st.m) { wb(tr.AM, st.m); wb(tr.AV, st.v); }
    S.step = st.step ?? 0; S.adamBase = st.m ? (st.adamBase ?? 0) : S.step; S.how = "state";
  } else if (init.ema16) {
    const flat = pack(tensorsOf(init.ema16, remap(init.teacherManifest, T)), T);
    tr.setParams(flat); wb(tr.EMA, flat);
    S.step = init.step ?? 0; S.adamBase = S.step; S.how = "ema16";
  } else if (init.teacher) {
    const flat = teacherInit(init.teacher.weights, init.teacher.manifest, init.teacher.vocab);
    tr.setParams(flat); wb(tr.EMA, flat);
    S.how = "teacher";
  } else throw new Error("createSession: init.teacher | init.state | init.ema16");
  return S;
}
// manifest of a weights.bin exported by exportWeights for T tags (teacher manifest tensors with the cls.weight shape and offsets redone)
export function remap(teacherManifest, T) {
  const byName = Object.fromEntries(paramLayout(T).layout.map((e) => [e.name, e]));
  const tensors = {}; let off = 0;
  for (const k of Object.keys(teacherManifest.tensors)) { tensors[k] = [off, byName[k].shape]; off += byName[k].size; }
  return { tensors, n: off };
}

export async function readState(S) {
  const tr = S.tr;
  return { params: await tr.read(tr.PRM), m: await tr.read(tr.AM), v: await tr.read(tr.AV), ema: await tr.read(tr.EMA), step: S.step, adamBase: S.adamBase };
}
export async function exportEma(S, teacherManifest, names) {
  return exportWeights(await S.tr.read(S.tr.EMA), S.T, teacherManifest, names);
}

// ---- the loop -----------------------------------------------------------------------------------------
function stagingFor(S) {
  if (S.stage) return S.stage;
  const { tr, bs, res } = S, chw = 3 * res * res, f = (n, init) => tr.buf("", n, init);
  S.stage = { chw, SRC8: f(bs * res * res * 3 / 4), FLIP: f(bs), TT: f(bs), ZERO: f(bs * chw), ONES: f(bs, new Float32Array(bs).fill(1)),
    X0: f(bs * chw), EPS: f(bs * chw), XT: f(bs * chw), TGT: f(bs * chw) };
  return S.stage;
}

// cfg: { session, schedule: { idx u32, flip u8, kept u8, drop u8 [, base] } typed arrays over global steps (row r of the schedule is step
//   base + r), dataBase (io path of the shard directory), cache (Map), seed, steps (to run), minutes (time box), lr (1e-4), lr_emb (3e-3, cls.weight only; both warmed up), warmup (200),
//   ema (0.999), readEvery (8), progress(f, label) }
// -> { step, losses: Float32Array (one per step run), steps_done, ms_per_step, wall_ms }
export async function train(device, io, cfg) {
  const S = cfg.session, { tr, bs, micro, T, res } = S, nm = bs / micro, chw = 3 * res * res;
  const { schedule: sch, seed = 0, lr = 1e-4, lr_emb = 3e-3, warmup = 200, ema = 0.999, minutes = Infinity } = cfg;
  const base = sch.base ?? 0, nsteps = sch.idx.length / bs, end = Math.min(S.step + cfg.steps, base + nsteps);
  const cache = cfg.cache ?? (S.cache ??= new Map());
  const need = new Set();
  for (let i = (S.step - base) * bs; i < (end - base) * bs; i++) need.add(sch.idx[i]);
  const { man, tags } = await loadData(device, io, { dataBase: cfg.dataBase, cache, need });
  if (man.names.length !== T) throw new Error(`data has ${man.names.length} tags, the model ${T}`);
  const slotIds = []; for (const s of man.slots) if (!slotIds.includes(s)) slotIds.push(s);
  const slotOf = man.slots.map((s) => slotIds.indexOf(s)), NS = slotIds.length;
  const st = stagingFor(S), q = device.queue, inv = 1 / (bs * chw), bytesPer = res * res * 3;
  const readEvery = Math.max(1, Math.min(cfg.readEvery ?? 8, Math.floor(4096 / nm)));
  const freqs = Float64Array.from({ length: TDIM / 2 }, (_, i) => Math.exp(-Math.log(10000) * i / (TDIM / 2)));
  const losses = [], t0 = performance.now();
  const stepOnce = async (s, slot0) => {
    const r = s - base, rows = (a, w = 1) => a.subarray(r * bs * w, (r + 1) * bs * w);
    const idx = rows(sch.idx), flip = rows(sch.flip), kept = rows(sch.kept, NS), drop = rows(sch.drop);
    const t32 = new Float32Array(bs), temb = new Float32Array(bs * TDIM), W = new Float32Array(bs * (T + 1));
    for (let n = 0; n < bs; n++) {
      t32[n] = 1 / (1 + Math.exp(-noiseG(seed >>> 0, s, n, chw)));
      for (let i = 0; i < TDIM / 2; i++) { const a = t32[n] * 1000 * freqs[i]; temb[n * TDIM + i] = Math.cos(a); temb[n * TDIM + TDIM / 2 + i] = Math.sin(a); }
      let any = 0;
      for (let j = 0; j < T; j++) { const w = tags[idx[n] * T + j] && kept[n * NS + slotOf[j]] ? 1 : 0; W[n * (T + 1) + j] = w; any += w; }
      if (drop[n] || any === 0) { for (let j = 0; j < T; j++) W[n * (T + 1) + j] = 0; W[n * (T + 1) + T] = 1; }
    }
    await tr.flush(false);
    q.writeBuffer(st.FLIP, 0, Uint32Array.from(flip)); q.writeBuffer(st.TT, 0, t32);
    const enc = device.createCommandEncoder();
    for (let n = 0; n < bs; n++) {
      const sh = cache.get(`shard:${Math.floor(idx[n] / man.per_shard)}`);
      enc.copyBufferToBuffer(sh.buf, (idx[n] - sh.start) * bytesPer, st.SRC8, n * bytesPer, bytesPer);
    }
    q.submit([enc.finish()]);
    tr.op("img_load", [st.SRC8, st.FLIP, st.X0], { N: bs, H: res, W: res }, g256(bs * chw));
    tr.op("noise", [st.ZERO, st.ONES, st.EPS], { N: bs, CHW: chw, seed: seed >>> 0, step: s }, g256(bs * chw));
    tr.op("flow_mix", [st.X0, st.EPS, st.TT, st.XT, st.TGT], { N: bs, CHW: chw }, g256(bs * chw));
    tr.zeroGrad();
    for (let m = 0; m < nm; m++) {
      await tr.flush(false);
      q.writeBuffer(tr.TEMB, 0, temb.subarray(m * micro * TDIM, (m + 1) * micro * TDIM));
      q.writeBuffer(tr.WY, 0, W.subarray(m * micro * (T + 1), (m + 1) * micro * (T + 1)));
      const e2 = device.createCommandEncoder();
      e2.copyBufferToBuffer(st.XT, m * micro * chw * 4, tr.X, 0, micro * chw * 4);
      e2.copyBufferToBuffer(st.TGT, m * micro * chw * 4, tr.T, 0, micro * chw * 4);
      q.submit([e2.finish()]);
      tr.recordAccumulate({ inv, slot: slot0 + m });
    }
    const rel = s - S.adamBase;
    const wu = Math.min(1, (rel + 1) / warmup);
    tr.adamStep({ lr: lr * wu, lrEmb: lr_emb * wu, step: rel + 1 });
    tr.recordEma(UNetTrainer.emaDecay(s, ema));
  };
  let s = S.step; const start = s;
  while (s < end && performance.now() - t0 < minutes * 60000) {
    const nb = Math.min(readEvery, end - s);
    for (let k = 0; k < nb; k++) { await stepOnce(s, k * nm); s++; S.step = s; }
    const l = await tr.read(tr.LOSS, nb * nm);
    for (let k = 0; k < nb; k++) { let v = 0; for (let m = 0; m < nm; m++) v += l[k * nm + m]; losses.push(v); }
    cfg.progress?.((s - start) / Math.max(1, end - start), `step ${s}`);
  }
  const wall = performance.now() - t0;
  return { step: S.step, losses: Float32Array.from(losses), steps_done: losses.length, ms_per_step: wall / Math.max(1, losses.length), wall_ms: wall };
}
