// Additive synthesis: thousands of sine partials summed to stereo audio, a few short blocks per dispatch.
//
//   const bank = await OscBank.create(device, { block: 512, blocks: 2, maxPartials: 8192 });
//   const { u32, f32, counts } = bank.input();                       // CPU arrays, 8 words per partial per block
//   phase = packPartial(u32, f32, i, phase, f0, f1, l0, l1, r0, r1);  // f in cycles per sample; returns the next block's phase
//   counts[b] = n;                                                   // partials in block b; block b starts at index b * maxPartials
//   const audio = await bank.render(u32, counts);                    // Float32Array [frame][left, right], block * blocks frames
//
// Within a block a partial's frequency and its two gains move in straight lines, so a caller that passes the end of one
// block as the start of the next gets sound without steps.
//
// WGSL promises sin() only to 2^-11 and has no f64, so neither is used. Phase is a 32-bit integer that counts turns, wraps by
// itself and stays exact over any number of samples; the caller carries it between blocks in f64. The sine is a polynomial on a
// quarter turn, good to 6e-8. The rest is f32 rounding of the gains, of the sum and of the bend: a partial that sweeps so fast that
// it strays k turns from a steady tone within one block loses about k * 4e-7 of its amplitude to it. 8 octaves a second is fine.

export const WORDS = 8;     // phase, phase step, f32 bend, unused, f32 gains: left start, left end, right start, right end
const TURN = 4294967296;

/** Writes partial i. phase in turns, f0 and f1 in cycles per sample at the block's start and end. Returns the phase at its end. */
export function packPartial(u32, f32, i, phase, f0, f1, l0, l1, r0, r1, block = 512) {
  const o = i * WORDS;
  u32[o] = (phase - Math.floor(phase)) * TURN; u32[o + 1] = f0 * TURN; f32[o + 2] = (f1 - f0) / (2 * block);
  f32[o + 4] = l0; f32[o + 5] = l1; f32[o + 6] = r0; f32[o + 7] = r1;
  const end = phase + (f0 + f1) * 0.5 * block; return end - Math.floor(end);
}

export const oscBankWGSL = ({ block, blocks, maxPartials }) => /* wgsl */`
struct Partial { phase: u32, inc: u32, bend: f32, pad: u32, gain: vec4f };
@group(0) @binding(0) var<storage, read> part: array<Partial>;
@group(0) @binding(1) var<storage, read> count: array<u32>;
@group(0) @binding(2) var<storage, read_write> outp: array<vec2f>;
fn sinTurns(t: f32) -> f32 {                                   // sin(2 pi t), any t; exact folding near 0
  let r = t - round(t);
  let q = select(r, sign(r) * 0.5 - r, abs(r) > 0.25);         // fold onto a quarter turn either side of 0
  let x = q * 6.28318530718; let y = x * x;
  return x * (1.0 + y * (-1.6666666667e-1 + y * (8.3333333333e-3 + y * (-1.9841269841e-4 + y * (2.7557319224e-6 - y * 2.5052108385e-8)))));
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let b = g.x / ${block}u; let j = g.x % ${block}u;
  if (b >= ${blocks}u) { return; }
  let t = f32(j); let a = t / ${block}.0; let first = b * ${maxPartials}u; let end = first + count[b];
  var s = vec2f(0.0);
  for (var i = first; i < end; i++) {
    let p = part[i];
    let w = sinTurns(f32(bitcast<i32>(p.phase + p.inc * j)) * 2.3283064365386963e-10 + p.bend * t * t);
    s += w * mix(p.gain.xz, p.gain.yw, a);
  }
  outp[g.x] = s;
}`;

export class OscBank {
  /** block must be a multiple of 64. inFlight is how many render() calls may be waiting at once. */
  static async create(device, { block = 512, blocks = 2, maxPartials = 8192, inFlight = 3 } = {}) {
    if (block % 64 || block * blocks / 64 > device.limits.maxComputeWorkgroupsPerDimension) throw new Error(`block ${block} x ${blocks} does not fit a dispatch of 64-sample groups`);
    const bytes = maxPartials * blocks * WORDS * 4, most = device.limits.maxStorageBufferBindingSize;
    if (bytes > most) throw new Error(`${maxPartials} partials x ${blocks} blocks need ${bytes} bytes in one buffer; the device allows ${most}`);
    const e = Object.assign(new OscBank(), { device, block, blocks, maxPartials, frames: block * blocks });
    device.pushErrorScope("validation");
    const module = device.createShaderModule({ code: oscBankWGSL(e) });
    e.pipe = await device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" } }).catch((err) => err);
    const bad = await device.popErrorScope(); if (bad || e.pipe instanceof Error) throw new Error("oscbank: " + (bad?.message ?? e.pipe.message));
    const U = GPUBufferUsage, mk = (size, usage) => device.createBuffer({ size, usage });
    e.free = Array.from({ length: inFlight }, () => {
      const part = mk(bytes, U.STORAGE | U.COPY_DST), count = mk(Math.max(16, 4 * blocks), U.STORAGE | U.COPY_DST), out = mk(8 * e.frames, U.STORAGE | U.COPY_SRC), stage = mk(8 * e.frames, U.MAP_READ | U.COPY_DST);
      return { part, count, out, stage, bind: device.createBindGroup({ layout: e.pipe.getBindGroupLayout(0), entries: [part, count, out].map((buffer, binding) => ({ binding, resource: { buffer } })) }) };
    });
    e.slots = [...e.free];
    return e;
  }
  input() { const u32 = new Uint32Array(this.maxPartials * this.blocks * WORDS); return { u32, f32: new Float32Array(u32.buffer), counts: new Uint32Array(this.blocks) }; }
  /** The inputs are copied before this returns, so the caller can refill them at once. */
  async render(u32, counts) {
    for (const n of counts) if (n > this.maxPartials) throw new Error(`${n} partials in a block; this bank holds ${this.maxPartials}`);
    const s = this.free.pop(); if (!s) throw new Error("every slot is in flight: raise inFlight or wait for a render");
    const q = this.device.queue, row = this.maxPartials * WORDS;
    try {
      for (let b = 0; b < this.blocks; b++) if (counts[b]) q.writeBuffer(s.part, 4 * row * b, u32, row * b, counts[b] * WORDS);
      q.writeBuffer(s.count, 0, counts);
      const enc = this.device.createCommandEncoder(), p = enc.beginComputePass();
      p.setPipeline(this.pipe); p.setBindGroup(0, s.bind); p.dispatchWorkgroups(this.frames / 64); p.end();
      enc.copyBufferToBuffer(s.out, 0, s.stage, 0, 8 * this.frames); q.submit([enc.finish()]);
      await s.stage.mapAsync(GPUMapMode.READ);
      const out = new Float32Array(s.stage.getMappedRange().slice(0)); s.stage.unmap(); return out;
    } finally { this.free.push(s); }
  }
  destroy() { for (const s of this.slots) for (const b of [s.part, s.count, s.out, s.stage]) b.destroy(); this.slots = this.free = []; }
}

/** The same sum on the CPU in f64, from the same packed input. */
export function reference(u32, counts, { block = 512, maxPartials }) {
  const f32 = new Float32Array(u32.buffer, u32.byteOffset, u32.length), out = new Float64Array(2 * block * counts.length);
  counts.forEach((n, b) => {
    for (let i = 0; i < n; i++) {
      const o = (b * maxPartials + i) * WORDS, ph = u32[o] / TURN, inc = u32[o + 1] / TURN, bend = f32[o + 2];
      for (let j = 0; j < block; j++) {
        const w = Math.sin(2 * Math.PI * ((ph + inc * j) % 1 + bend * j * j)), a = j / block, k = 2 * (b * block + j);
        out[k] += w * (f32[o + 4] + (f32[o + 5] - f32[o + 4]) * a); out[k + 1] += w * (f32[o + 6] + (f32[o + 7] - f32[o + 6]) * a);
      }
    }
  });
  return out;
}
