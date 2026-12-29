// Room acoustics: the 3D wave equation stepped on a grid of air cells, a batch of box-shaped rooms at a time.
//
//   const lay = layout([20, 26, 14]);                                       // cells per axis, shared by the batch
//   const r = room(lay, { L: [4.1, 5.3, 2.5], gam: Array(6).fill(.03), fs: 3200, src: [1, 1, .2], rec: [[3, 4, 1.1]] });
//   const e = await RoomEngine.create(device, { dims: lay.dims, code: lay.code, rooms: [r] });
//   const y = await e.run(2560);                                            // impulse responses, [step][room * R + receiver]
//   const H = await e.spectrum(dftBasis({ fs: 3200, steps: 2560, freqs })); // or only their spectra, [room * R + receiver][re, im per frequency]
//
// Leapfrog 7-point scheme with its own spacing on each axis, so a room's exact dimensions fit a fixed cell count:
//   u+ = u + ( (1 - b)(u - u-) + sum_axis lam2_axis (u_low + u_high) - K u ) / (1 + b),  K = lam2 summed over open faces
// lam_axis = c k / h_axis (stable while the three lam2 sum to at most 1). A closed face contributes no neighbour
// (rigid wall) and a loss b = lam_axis * gamma / 2, where gamma = rho c / Z is the wall's admittance. A neighbour
// that is not air always holds 0, so the sum needs no mask; K and b come from a table indexed by a per-cell code.
//
// A batch shares the cell layout (codes) and differs in lam2 and in the table, i.e. in dimensions and absorption:
// that is what fitting a room to a measurement needs. The source is an impulse placed in the first state, so any
// other excitation is a convolution afterwards. Each step is one dispatch for the field and one for the receivers.

const CODES = 128;   // table entries per room

const HEAD = /* wgsl */`struct P { nx: u32, ny: u32, nz: u32, rooms: u32, nrec: u32, pad: vec3u };`;
export const waveStepWGSL = ([wx, wy, wz] = [32, 4, 2]) => /* wgsl */`${HEAD}
@group(0) @binding(0) var<storage, read> a: array<f32>;
@group(0) @binding(1) var<storage, read_write> c: array<f32>;
@group(0) @binding(2) var<storage, read> code: array<u32>;       // one byte per cell, one room's worth
@group(0) @binding(3) var<storage, read> tab: array<vec4f>;      // per room: CODES x (K, 1-b, 1/(1+b), 0)
@group(0) @binding(4) var<storage, read> lam: array<vec4f>;      // per room: lam2 x, y, z
@group(0) @binding(5) var<uniform> p: P;
@compute @workgroup_size(${wx}, ${wy}, ${wz})
fn main(@builtin(global_invocation_id) g: vec3u) {
  let z = g.x + 1u; let y = g.y + 1u; let room = g.z / (p.nx - 2u); let x = g.z % (p.nx - 2u) + 1u;
  if (z >= p.nz - 1u || y >= p.ny - 1u || room >= p.rooms) { return; }
  let sx = p.ny * p.nz; let cell = x * sx + y * p.nz + z;
  let k = (code[cell >> 2u] >> ((cell & 3u) * 8u)) & 255u;
  if (k == 0u) { return; }
  let i = room * p.nx * sx + cell; let t = tab[room * ${CODES}u + k]; let l = lam[room];
  let s = l.x * (a[i - sx] + a[i + sx]) + l.y * (a[i - p.nz] + a[i + p.nz]) + l.z * (a[i - 1u] + a[i + 1u]);
  let u = a[i];
  c[i] = u + (t.y * (u - c[i]) + (s - t.x * u)) * t.z;   // increments, which lose less in f32 than C u - (1 - b) u-
}`;
export const waveReceiveWGSL = /* wgsl */`${HEAD}
@group(0) @binding(0) var<storage, read> c: array<f32>;
@group(0) @binding(1) var<storage, read> ri: array<u32>;         // 8 cells per receiver, per room
@group(0) @binding(2) var<storage, read> rw: array<f32>;
@group(0) @binding(3) var<storage, read_write> outp: array<f32>; // step in the chunk x (room x receiver)
@group(0) @binding(4) var<uniform> p: P;
@group(0) @binding(5) var<uniform> n: vec4u;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let r = g.x; if (r >= p.nrec * p.rooms) { return; }
  var v = 0.0; for (var j = 0u; j < 8u; j++) { v += rw[8u * r + j] * c[ri[8u * r + j]]; }
  outp[n.x * p.nrec * p.rooms + r] = v;
}`;
// adds one chunk of steps to the running spectra: acc[receiver][2 frequencies] += sum over steps of y * basis
export const waveDftWGSL = /* wgsl */`
@group(0) @binding(0) var<storage, read> y: array<f32>;
@group(0) @binding(1) var<storage, read> basis: array<vec4f>;    // step x (cos, -sin, cos, -sin) for two frequencies
@group(0) @binding(2) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(3) var<uniform> q: vec4u;                     // receivers, frequency pairs, first step, steps
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let r = g.y; let k = g.x; if (r >= q.x || k >= q.y) { return; }
  var v = vec4f(0.0);
  for (var n = 0u; n < q.w; n++) { v += y[n * q.x + r] * basis[(q.z + n) * q.y + k]; }
  acc[r * q.y + k] += v;
}`;

const cache = new WeakMap();   // device -> name -> pipeline: a page makes many engines, one per room layout
function pipeline(device, name, code) {
  if (!cache.has(device)) cache.set(device, new Map());
  const m = cache.get(device);
  if (!m.has(name)) {
    const p = device.createComputePipelineAsync({ layout: "auto", compute: { module: device.createShaderModule({ code }), entryPoint: "main" } });
    m.set(name, p); p.catch(() => m.delete(name));
  }
  return m.get(name);
}

// rooms: what room() returns, one per member of the batch; dims includes the one-cell halo. chunk = steps per
// readback of run(); wg = workgroup size (z, y, x): [16, 4, 4] suits small rooms, [32, 4, 2] large ones.
export class RoomEngine {
  static async create(device, { dims, code, rooms, chunk = 128, wg = [32, 4, 2] }) {
    if (chunk % 2) throw new Error("chunk must be even");
    const e = new RoomEngine(), [nx, ny, nz] = dims, N = nx * ny * nz, B = rooms.length, R = rooms[0].rec.i.length / 8;
    const { maxStorageBufferBindingSize: most, maxComputeWorkgroupsPerDimension: wide } = device.limits;
    if (4 * N * B > most) throw new Error(`${B} rooms of ${N} cells need ${4 * N * B} bytes in one buffer; the device allows ${most}`);
    if (Math.ceil(((nx - 2) * B) / wg[2]) > wide) throw new Error(`${B} rooms of ${nx - 2} cells in x are too many for one dispatch`);
    Object.assign(e, { device, dims, N, B, R, chunk, wg, own: [], rooms });
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, C = GPUBufferUsage.COPY_SRC, U = GPUBufferUsage.UNIFORM;
    const codes = new Uint8Array(Math.ceil(N / 4) * 4); codes.set(code);
    const tab = new Float32Array(4 * CODES * B), lam = new Float32Array(4 * B), ri = new Uint32Array(8 * R * B), rw = new Float32Array(8 * R * B);
    rooms.forEach((r, b) => {
      if (r.rec.i.length !== 8 * R) throw new Error("the rooms of a batch need the same number of receivers");
      tab.set(r.tab, 4 * CODES * b); lam.set(r.lam2, 4 * b); rw.set(r.rec.w, 8 * R * b);
      for (let j = 0; j < 8 * R; j++) ri[8 * R * b + j] = r.rec.i[j] + b * N;
    });
    const idx = new Uint32Array(64 * chunk); for (let n = 0; n < chunk; n++) idx[64 * n] = n;
    e.u = [e._buf(4 * N * B, S | D | C), e._buf(4 * N * B, S | D | C)];
    const par = e._up(new Uint32Array([nx, ny, nz, B, R, 0, 0, 0, 0, 0, 0, 0]), U), steps = e._up(idx, U);
    e.outp = e._buf(4 * R * B * chunk, S | C);
    e.stage = e._buf(4 * R * B * chunk, GPUBufferUsage.MAP_READ | D);
    const code_ = e._up(codes, S), tab_ = e._up(tab, S), lam_ = e._up(lam, S), ri_ = e._up(ri, S), rw_ = e._up(rw, S);
    [e.pStep, e.pRec] = await Promise.all([pipeline(device, `step ${wg}`, waveStepWGSL(wg)), pipeline(device, "receive", waveReceiveWGSL)]);
    e.bStep = [0, 1].map((k) => e._bind(e.pStep, [e.u[k], e.u[1 - k], code_, tab_, lam_, par]));
    e.bRec = Array.from({ length: chunk }, (_, n) => e._bind(e.pRec, [e.u[1 - (n & 1)], ri_, rw_, e.outp, par, { buffer: steps, offset: 256 * n, size: 16 }]));
    e.reset();
    return e;
  }
  _buf(size, usage) { const b = this.device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage }); this.own.push(b); return b; }
  _up(arr, usage) { const b = this._buf(arr.byteLength, usage | GPUBufferUsage.COPY_DST); this.device.queue.writeBuffer(b, 0, arr); return b; }
  _bind(pl, list) { return this.device.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: list.map((r, binding) => ({ binding, resource: r.buffer ? r : { buffer: r } })) }); }
  reset() {   // impulse at step 0: u[0] = source, u[-1] = 0
    const q = this.device.queue, enc = this.device.createCommandEncoder(); this.u.forEach((b) => enc.clearBuffer(b)); q.submit([enc.finish()]);
    this.rooms.forEach((r, b) => {
      const m = new Map(); r.src.i.forEach((i, j) => m.set(i, (m.get(i) || 0) + r.src.w[j]));
      for (const [i, w] of m) if (w) q.writeBuffer(this.u[0], 4 * (b * this.N + i), new Float32Array([w]));
    });
  }
  _steps(pass, m) {
    const { dims: [nx, ny, nz], B, R, wg } = this;
    const gx = Math.ceil((nz - 2) / wg[0]), gy = Math.ceil((ny - 2) / wg[1]), gz = Math.ceil(((nx - 2) * B) / wg[2]), gr = Math.ceil((R * B) / 64);
    for (let n = 0; n < m; n++) {
      pass.setPipeline(this.pStep); pass.setBindGroup(0, this.bStep[n & 1]); pass.dispatchWorkgroups(gx, gy, gz);
      pass.setPipeline(this.pRec); pass.setBindGroup(0, this.bRec[n]); pass.dispatchWorkgroups(gr);
    }
  }
  // The impulse responses from where the field stands: Float32Array [step][room * R + receiver]. After reset() (and
  // create()), element n is the pressure at time (n + 1) / fs. A second run() goes on where the first one stopped,
  // provided the first one's step count was a multiple of the chunk.
  async run(steps, onChunk) {
    const { device: d, B, R, chunk } = this, all = new Float32Array(steps * R * B);
    for (let s = 0; s < steps; s += chunk) {
      const m = Math.min(chunk, steps - s), enc = d.createCommandEncoder(), p = enc.beginComputePass();
      this._steps(p, m); p.end();
      enc.copyBufferToBuffer(this.outp, 0, this.stage, 0, 4 * R * B * m); d.queue.submit([enc.finish()]);
      await this.stage.mapAsync(GPUMapMode.READ, 0, 4 * R * B * m);
      all.set(new Float32Array(this.stage.getMappedRange(0, 4 * R * B * m)), s * R * B); this.stage.unmap();
      if (onChunk) await onChunk(s + m, steps);
    }
    return all;
  }
  // The spectra of the first basis.steps steps, from a fresh impulse: Float32Array [room * R + receiver][2 * F], re and
  // im interleaved. The Fourier sum runs on the GPU chunk by chunk, so there is one readback, at the end.
  async spectrum(basis) {
    const { device: d, B, R, chunk } = this, { steps, F, data } = basis, pairs = Math.ceil(F / 2), rows = R * B, size = 16 * pairs * rows;
    const S = GPUBufferUsage.STORAGE, pl = await pipeline(d, "dft", waveDftWGSL), n0 = this.own.length;
    if (this._basis?.data !== data) { this._basis?.buf.destroy(); this._basis = { data, buf: d.createBuffer({ size: data.byteLength, usage: S | GPUBufferUsage.COPY_DST }) }; d.queue.writeBuffer(this._basis.buf, 0, data); }
    const acc = this._buf(size, S | GPUBufferUsage.COPY_SRC), out = this._buf(size, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const count = Math.ceil(steps / chunk), par = new Uint32Array(64 * count);
    for (let k = 0; k < count; k++) par.set([rows, pairs, k * chunk, Math.min(chunk, steps - k * chunk)], 64 * k);
    const pars = this._up(par, GPUBufferUsage.UNIFORM);
    this.reset();
    for (let k = 0; k < count; k++) {
      const enc = d.createCommandEncoder(), p = enc.beginComputePass();
      this._steps(p, par[64 * k + 3]);
      p.setPipeline(pl); p.setBindGroup(0, this._bind(pl, [this.outp, this._basis.buf, acc, { buffer: pars, offset: 256 * k, size: 16 }]));
      p.dispatchWorkgroups(Math.ceil(pairs / 8), Math.ceil(rows / 8)); p.end();
      if (k === count - 1) enc.copyBufferToBuffer(acc, 0, out, 0, size);
      d.queue.submit([enc.finish()]);
    }
    await out.mapAsync(GPUMapMode.READ);
    const x = new Float32Array(out.getMappedRange()), y = new Float32Array(rows * 2 * F);
    for (let r = 0; r < rows; r++) y.set(x.subarray(r * 4 * pairs, r * 4 * pairs + 2 * F), r * 2 * F);
    out.unmap(); this.own.splice(n0).forEach((b) => b.destroy());
    return y;
  }
  destroy() { this.own.forEach((b) => b.destroy()); this._basis?.buf.destroy(); this._basis = null; }
}

// The Fourier basis for spectrum(): e^(-i 2 pi f t) at t = (step + 1) / fs, with a cosine fade over the last `taper`
// of the steps. It depends only on its arguments, so keep it: one basis serves every engine with the same fs.
export function dftBasis({ fs, steps, freqs, taper = 0.2 }) {
  const F = freqs.length, w = 4 * Math.ceil(F / 2), data = new Float32Array(steps * w), k = Math.floor(steps * taper);
  for (let f = 0; f < F; f++) {
    const a = (-2 * Math.PI * freqs[f]) / fs;
    for (let n = 0; n < steps; n++) {
      const g = n < steps - k ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (n - steps + k)) / k);
      data[n * w + 2 * f] = g * Math.cos(a * (n + 1)); data[n * w + 2 * f + 1] = g * Math.sin(a * (n + 1));
    }
  }
  return { fs, steps, F, width: w, data };
}

// Build the shared cell layout and one room's coefficients. n = cells per axis, L = metres, gam = admittance of
// the six walls (x0, x1, y0, y1, z0, z1), solids = [{ lo, hi, gam }] boxes given as fractions of the room.
export function layout(n, solids = []) {
  const [nx, ny, nz] = n.map((v) => v + 2), N = nx * ny * nz, solid = new Int16Array(N).fill(-1);   // -1 = halo (room wall)
  const at = (x, y, z) => (x * ny + y) * nz + z;
  for (let x = 1; x < nx - 1; x++) for (let y = 1; y < ny - 1; y++) for (let z = 1; z < nz - 1; z++) {
    const f = [(x - 0.5) / n[0], (y - 0.5) / n[1], (z - 0.5) / n[2]]; let s = -2;   // -2 = air
    solids.forEach((b, j) => { if (f.every((v, a) => v > b.lo[a] && v < b.hi[a])) s = j; }); solid[at(x, y, z)] = s;
  }
  const keys = new Map(), code = new Uint8Array(N), faces = [null], d = [ny * nz, nz, 1], q = [0, 0, 0];
  for (q[0] = 1; q[0] < nx - 1; q[0]++) for (q[1] = 1; q[1] < ny - 1; q[1]++) for (q[2] = 1; q[2] < nz - 1; q[2]++) {
    const i = at(...q); if (solid[i] !== -2) continue;
    const f = []; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const v = solid[i + s * d[a]]; f.push(v === -2 ? 0 : v === -1 ? 1 : 2 + v); }
    const key = f.join(); if (!keys.has(key)) { keys.set(key, faces.length); faces.push(f); } code[i] = keys.get(key);
  }
  if (faces.length > CODES) throw new Error(`${faces.length} cell kinds; the table holds ${CODES}`);
  return { dims: [nx, ny, nz], n, solids, code, faces };
}
// The lowest step rate at which a room of n cells and L metres is stable (with a margin of 0.2%).
export const minRate = (n, L, c = 343) => 1.002 * c * Math.hypot(n[0] / L[0], n[1] / L[1], n[2] / L[2]);

// lam2 is rounded to a multiple of 2^-20 so that K, a sum of up to six of them, is exact in f32. If K and the lam2 are
// rounded separately, a uniform pressure is no longer a steady state: it grows or oscillates, by about -70 dB in 700
// steps and without limit over a second of audio-rate steps.
export function room(lay, { L, gam, fs, src, rec, c = 343, solidGam }) {
  const h = L.map((v, a) => v / lay.n[a]), lam = h.map((v) => c / fs / v), lam2 = lam.map((v) => Math.round(v * v * 2 ** 20) / 2 ** 20), tab = new Float32Array(4 * CODES), [, ny, nz] = lay.dims;
  if (!(lam2[0] + lam2[1] + lam2[2] <= 1)) throw new Error(`unstable or not a number: lam2 = ${lam2}; raise fs or use larger cells`);
  lay.faces.forEach((f, k) => {
    if (!f) return; let K = 0, b = 0;
    f.forEach((v, j) => { const a = j >> 1; if (v === 0) K += lam2[a]; else b += 0.5 * lam[a] * (v === 1 ? gam[j] : (solidGam ? solidGam[v - 2] : lay.solids[v - 2].gam)); });
    tab.set([K, 1 - b, 1 / (1 + b), 0], 4 * k);
  });
  const tri = (p) => {
    const i0 = [], fr = [], I = [], W = []; p.forEach((v, a) => { const q = v / h[a] + 0.5; i0[a] = Math.min(lay.n[a] - 1, Math.max(1, Math.floor(q))); fr[a] = Math.min(1, Math.max(0, q - i0[a])); });
    for (let j = 0; j < 8; j++) { const o = [j >> 2, (j >> 1) & 1, j & 1], i = ((i0[0] + o[0]) * ny + i0[1] + o[1]) * nz + i0[2] + o[2]; I.push(i); W.push(lay.code[i] ? o.reduce((w, v, a) => w * (v ? fr[a] : 1 - fr[a]), 1) : 0); }
    const t = W.reduce((x, y) => x + y, 0) || 1; return { i: I, w: W.map((x) => x / t) };
  };
  const s = tri(src), amp = c * c / fs / fs / (h[0] * h[1] * h[2]), rs = rec.map(tri);
  return { lam2, tab, src: { i: s.i, w: s.w.map((x) => x * amp) }, rec: { i: rs.flatMap((r) => r.i), w: rs.flatMap((r) => r.w) } };
}

// The same scheme in float64 for one room, on the CPU: the check the GPU output is held to, and a fallback for a
// browser without WebGPU. Returns Float64Array [step][receiver].
export function reference(lay, r, steps) {
  const [nx, ny, nz] = lay.dims, sx = ny * nz, N = nx * sx, R = r.rec.i.length / 8, out = new Float64Array(steps * R), [lx, ly, lz] = r.lam2, { tab } = r;
  let u = new Float64Array(N), p = new Float64Array(N);
  const air = []; for (let i = 0; i < N; i++) if (lay.code[i]) air.push(i);
  const cell = Int32Array.from(air), kind = Int32Array.from(air, (i) => 4 * lay.code[i]);
  r.src.i.forEach((i, j) => { u[i] += r.src.w[j]; });
  for (let n = 0; n < steps; n++) {
    for (let q = 0; q < cell.length; q++) {
      const i = cell[q], k = kind[q];
      p[i] = ((2 - tab[k]) * u[i] + lx * (u[i - sx] + u[i + sx]) + ly * (u[i - nz] + u[i + nz]) + lz * (u[i - 1] + u[i + 1]) - tab[k + 1] * p[i]) * tab[k + 2];
    }
    [u, p] = [p, u];
    for (let q = 0; q < R; q++) { let v = 0; for (let j = 0; j < 8; j++) v += r.rec.w[8 * q + j] * u[r.rec.i[8 * q + j]]; out[n * R + q] = v; }
  }
  return out;
}
