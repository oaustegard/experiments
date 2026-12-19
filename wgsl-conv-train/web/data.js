// Data path of the GPU trainer: AFHQ shards in GPU buffers and batch assembly, as run/reference.py's plan_batch.
//
// A shard (data/wgsl-conv-train/afhq256-v1/shard-NN.bin, see manifest.json) is [s64 u8 NHWC | s256 u8 NHWC] for its
// `count` images. Each shard lives in one GPU buffer (u32 words), reused across calls through a cache Map.
// BatchAssembler copies the picked images into staging buffers (copyBufferToBuffer), then runs
//   img_load (u8 NHWC -> f32 NCHW in [-1, 1], flip) -> noise (seed, step, sigma per item) -> blur3 (flag per item)
// on the 64x64 input and img_load (same flip) on the 256x256 target. The whole batch is assembled at once because
// noise's per-image counter is the batch index; toTrainer() then copies a micro-batch slice into a trainer.
import { g256 } from "./webgpu-kit/train/convnorm.js";

export const LO_BYTES = 64 * 64 * 3, HI_BYTES = 256 * 256 * 3;

// Shard ids -> { buf, count } in `cache` (a Map, reused across calls; keyed by shard id, one device per cache).
// io.fetchBytes(`${base}/${file}`) returns an ArrayBuffer. Returns { cache, manifest, shardOf(globalIdx) }.
export async function loadShards(device, io, { ids, base = "fixtures/shards", manifest = null, cache = new Map() }) {
  if (cache.device && cache.device !== device) throw new Error("shard cache belongs to another device");
  cache.device = device;
  manifest ??= cache.manifest ?? await io.fetchJson(`${base}/manifest.json`);
  cache.manifest = manifest;
  for (const id of ids) {
    if (cache.has(id)) continue;
    const m = manifest.shards[id];
    if (!m) throw new Error(`no shard ${id}`);
    const bytes = await io.fetchBytes(`${base}/${m.file}`);
    if (bytes.byteLength !== m.bytes || bytes.byteLength % 4) throw new Error(`${m.file}: ${bytes.byteLength} bytes, manifest ${m.bytes}`);
    const buf = device.createBuffer({ size: bytes.byteLength, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, mappedAtCreation: true, label: m.file });
    new Uint8Array(buf.getMappedRange()).set(new Uint8Array(bytes));
    buf.unmap();
    cache.set(id, { buf, count: m.count, start: m.start });
  }
  return { cache, manifest };
}

// Shard ids that hold the given global image indices.
export function shardsFor(manifest, idxs) {
  const per = manifest.per_shard, s = new Set();
  for (const g of idxs) s.add(Math.floor(g / per));
  return [...s].sort((a, b) => a - b);
}

export class BatchAssembler {
  // runner: a SpecRunner with convNormKernels compiled (the ConvTrainer); bs: images per assembled batch.
  constructor(runner, cache, { bs, lo = 64 }) {
    this.r = runner; this.cache = cache; this.bs = bs; this.lo = lo; this.hi = lo * 4;
    if (lo !== 64) throw new Error("shards hold 64 -> 256 pairs");
    const f = (n) => runner.buf("", n);
    this.LO8 = f(bs * LO_BYTES / 4); this.HI8 = f(bs * HI_BYTES / 4);
    this.FLIP = f(bs); this.SIG = f(bs); this.BLUR = f(bs);
    this.LOA = f(bs * 3 * 64 * 64); this.LOB = f(bs * 3 * 64 * 64);
    this.LO = f(bs * 3 * 64 * 64);        // the degraded input batch (f32 NCHW)
    this.TGT = f(bs * 3 * 256 * 256);     // the target batch (f32 NCHW)
  }

  // ids: global image indices [bs]; flip/blur u32 [bs], sigma f32 [bs]. degrade = noise + blur on the input.
  async assemble({ ids, flip, sigma, blur, seed = 0, step = 0, degrade = true }) {
    const r = this.r, dev = r.device, bs = this.bs, mf = this.cache.manifest;
    await r.flush(false);                         // earlier ops still read the staging buffers
    dev.queue.writeBuffer(this.FLIP, 0, Uint32Array.from(flip));
    dev.queue.writeBuffer(this.SIG, 0, Float32Array.from(sigma));
    dev.queue.writeBuffer(this.BLUR, 0, Uint32Array.from(blur));
    const enc = dev.createCommandEncoder();
    for (let b = 0; b < bs; b++) {
      const k = Math.floor(ids[b] / mf.per_shard), sh = this.cache.get(k);
      if (!sh) throw new Error(`image ${ids[b]}: shard ${k} not loaded`);
      const j = ids[b] - sh.start;
      enc.copyBufferToBuffer(sh.buf, j * LO_BYTES, this.LO8, b * LO_BYTES, LO_BYTES);
      enc.copyBufferToBuffer(sh.buf, sh.count * LO_BYTES + j * HI_BYTES, this.HI8, b * HI_BYTES, HI_BYTES);
    }
    dev.queue.submit([enc.finish()]);
    const n3 = 3 * 64 * 64;
    r.op("img_load", [this.HI8, this.FLIP, this.TGT], { N: bs, H: 256, W: 256 }, g256(bs * 3 * 256 * 256));
    if (!degrade) {
      r.op("img_load", [this.LO8, this.FLIP, this.LO], { N: bs, H: 64, W: 64 }, g256(bs * n3));
      return;
    }
    r.op("img_load", [this.LO8, this.FLIP, this.LOA], { N: bs, H: 64, W: 64 }, g256(bs * n3));
    r.op("noise", [this.LOA, this.SIG, this.LOB], { N: bs, CHW: n3, seed, step }, g256(bs * n3));
    r.op("blur3", [this.LOB, this.BLUR, this.LO], { N: bs, C: 3, H: 64, W: 64 }, g256(bs * n3));
  }

  // Copy images [start, start + count) of the assembled batch into the trainer's input and target buffers.
  async toTrainer(tr, start, count) {
    await this.r.flush(false);
    const enc = this.r.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.LO, start * 3 * 64 * 64 * 4, tr.X, 0, count * 3 * 64 * 64 * 4);
    enc.copyBufferToBuffer(this.TGT, start * 3 * 256 * 256 * 4, tr.T, 0, count * 3 * 256 * 256 * 4);
    this.r.device.queue.submit([enc.finish()]);
  }
}
