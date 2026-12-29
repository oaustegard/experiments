// 3D room acoustics on WebGPU: the wave equation stepped on a grid of air cells, a batch of rooms at a time.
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

const wgslStep = (wx, wy, wz) => /* wgsl */`
struct P { nx: u32, ny: u32, nz: u32, rooms: u32, nrec: u32, pad: vec3u };
@group(0) @binding(0) var<storage, read> a: array<f32>;
@group(0) @binding(1) var<storage, read_write> c: array<f32>;
@group(0) @binding(2) var<storage, read> code: array<u32>;       // one byte per cell, one room's worth
@group(0) @binding(3) var<storage, read> tab: array<vec4f>;      // per room: CODES x (K, 1-b, 1/(1+b), 0)
@group(0) @binding(4) var<storage, read> lam: array<vec4f>;      // per room: lam2 x, y, z
@group(0) @binding(5) var<uniform> p: P;
@compute @workgroup_size(${wx}, ${wy}, ${wz})
fn step(@builtin(global_invocation_id) g: vec3u) {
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

const wgslRec = /* wgsl */`
struct P { nx: u32, ny: u32, nz: u32, rooms: u32, nrec: u32, pad: vec3u };
@group(0) @binding(0) var<storage, read> c: array<f32>;
@group(0) @binding(1) var<storage, read> ri: array<u32>;         // 8 cells per receiver, per room
@group(0) @binding(2) var<storage, read> rw: array<f32>;
@group(0) @binding(3) var<storage, read_write> outp: array<f32>; // step x (room x receiver)
@group(0) @binding(4) var<uniform> p: P;
@group(0) @binding(5) var<uniform> n: vec4u;
@compute @workgroup_size(64)
fn rec(@builtin(global_invocation_id) g: vec3u) {
  let r = g.x; if (r >= p.nrec * p.rooms) { return; }
  var v = 0.0; for (var j = 0u; j < 8u; j++) { v += rw[8u * r + j] * c[ri[8u * r + j]]; }
  outp[n.x * p.nrec * p.rooms + r] = v;
}`;

// rooms: [{ lam2: [x, y, z], tab: Float32Array(4 * CODES), src: { i: [8], w: [8] }, rec: { i, w } }] with cell
// indices inside one room's grid; dims includes the one-cell halo. chunk = steps per submit.
export class RoomEngine {
  static async create(device, { dims, code, rooms, chunk = 128, wg = [32, 4, 2] }) {
    const e = new RoomEngine(), [nx, ny, nz] = dims, N = nx * ny * nz, B = rooms.length, R = rooms[0].rec.i.length / 8;
    Object.assign(e, { device, dims, N, B, R, chunk, wg });
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, C = GPUBufferUsage.COPY_SRC, U = GPUBufferUsage.UNIFORM;
    const buf = (size, usage) => device.createBuffer({ size: Math.ceil(size / 4) * 4, usage });
    const up = (arr, usage) => { const b = buf(arr.byteLength, usage | D); device.queue.writeBuffer(b, 0, arr); return b; };
    const codes = new Uint8Array(Math.ceil(N / 4) * 4); codes.set(code);
    const tab = new Float32Array(4 * CODES * B), lam = new Float32Array(4 * B), ri = new Uint32Array(8 * R * B), rw = new Float32Array(8 * R * B);
    rooms.forEach((r, b) => { tab.set(r.tab, 4 * CODES * b); lam.set(r.lam2, 4 * b); rw.set(r.rec.w, 8 * R * b); for (let j = 0; j < 8 * R; j++) ri[8 * R * b + j] = r.rec.i[j] + b * N; });
    e.rooms = rooms; e.u = [buf(4 * N * B, S | D | C), buf(4 * N * B, S | D | C)];
    e.par = up(new Uint32Array([nx, ny, nz, B, R, 0, 0, 0, 0, 0, 0, 0]), U);
    e.outp = buf(4 * R * B * chunk, S | C);
    e.stage = buf(4 * R * B * chunk, GPUBufferUsage.MAP_READ | D);
    const idx = new Uint32Array(64 * chunk); for (let n = 0; n < chunk; n++) idx[64 * n] = n;
    const steps = up(idx, U), code_ = up(codes, S), tab_ = up(tab, S), lam_ = up(lam, S), ri_ = up(ri, S), rw_ = up(rw, S);
    const pipe = (code, entryPoint) => device.createComputePipelineAsync({ layout: "auto", compute: { module: device.createShaderModule({ code }), entryPoint } });
    [e.pStep, e.pRec] = await Promise.all([pipe(wgslStep(...wg), "step"), pipe(wgslRec, "rec")]);
    const bg = (pl, list) => device.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: list.map((r, binding) => ({ binding, resource: r.buffer ? r : { buffer: r } })) });
    e.bStep = [0, 1].map((k) => bg(e.pStep, [e.u[k], e.u[1 - k], code_, tab_, lam_, e.par]));
    e.bRec = [0, 1].map((k) => Array.from({ length: chunk }, (_, n) => n % 2 === k ? bg(e.pRec, [e.u[1 - k], ri_, rw_, e.outp, e.par, { buffer: steps, offset: 256 * n, size: 16 }]) : null));
    e.own = [steps, code_, tab_, lam_, ri_, rw_, e.par, e.outp, e.stage, ...e.u];
    if (chunk % 2) throw new Error("chunk must be even");
    e.reset();
    return e;
  }
  reset() {   // impulse at step 0: u[0] = source, u[-1] = 0
    const q = this.device.queue, enc = this.device.createCommandEncoder(); this.u.forEach((b) => enc.clearBuffer(b)); q.submit([enc.finish()]);
    this.rooms.forEach((r, b) => { const m = new Map(); r.src.i.forEach((i, j) => m.set(i, (m.get(i) || 0) + r.src.w[j])); for (const [i, w] of m) if (w) q.writeBuffer(this.u[0], 4 * (b * this.N + i), new Float32Array([w])); });
  }
  // Returns Float32Array [step][room * R + receiver]; element 0 is one step after the impulse.
  async run(steps, onChunk) {
    const { device: d, dims: [nx, ny, nz], B, R, chunk, wg } = this, all = new Float32Array(steps * R * B);
    const gx = Math.ceil((nz - 2) / wg[0]), gy = Math.ceil((ny - 2) / wg[1]), gz = Math.ceil((nx - 2) * B / wg[2]), gr = Math.ceil(R * B / 64);
    for (let s = 0; s < steps; s += chunk) {
      const m = Math.min(chunk, steps - s), enc = d.createCommandEncoder(), p = enc.beginComputePass();
      for (let n = 0; n < m; n++) {
        p.setPipeline(this.pStep); p.setBindGroup(0, this.bStep[n & 1]); p.dispatchWorkgroups(gx, gy, gz);
        p.setPipeline(this.pRec); p.setBindGroup(0, this.bRec[n & 1][n]); p.dispatchWorkgroups(gr);
      }
      p.end(); enc.copyBufferToBuffer(this.outp, 0, this.stage, 0, 4 * R * B * m); d.queue.submit([enc.finish()]);
      await this.stage.mapAsync(GPUMapMode.READ, 0, 4 * R * B * m);
      all.set(new Float32Array(this.stage.getMappedRange(0, 4 * R * B * m)), s * R * B); this.stage.unmap();
      if (onChunk) await onChunk(s + m, steps);
    }
    return all;
  }
  destroy() { this.own.forEach((b) => b.destroy()); }
}

// lam2 is rounded to a multiple of 2^-20 so that K, a sum of up to six of them, is exact in f32. If K and the lam2 are
// rounded separately, a uniform pressure is no longer a steady state: it grows or oscillates, by about -70 dB in 700
// steps and without limit over a second of audio-rate steps.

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

// The same scheme in float64 for one room: the check the GPU output is held to.
export function reference(lay, r, steps) {
  const [nx, ny, nz] = lay.dims, sx = ny * nz, N = nx * sx, R = r.rec.i.length / 8, out = new Float64Array(steps * R); let u = new Float64Array(N), p = new Float64Array(N);
  r.src.i.forEach((i, j) => { u[i] += r.src.w[j]; });
  for (let n = 0; n < steps; n++) {
    for (let i = 0; i < N; i++) { const k = lay.code[i]; if (!k) continue;
      p[i] = ((2 - r.tab[4 * k]) * u[i] + r.lam2[0] * (u[i - sx] + u[i + sx]) + r.lam2[1] * (u[i - nz] + u[i + nz]) + r.lam2[2] * (u[i - 1] + u[i + 1]) - r.tab[4 * k + 1] * p[i]) * r.tab[4 * k + 2]; }
    [u, p] = [p, u];
    for (let q = 0; q < R; q++) { let v = 0; for (let j = 0; j < 8; j++) v += r.rec.w[8 * q + j] * u[r.rec.i[8 * q + j]]; out[n * R + q] = v; }
  }
  return out;
}
