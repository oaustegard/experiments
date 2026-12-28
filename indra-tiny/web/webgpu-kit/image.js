// Image geometry on 8-bit grayscale images: area downscale, affine warp, and the row sums of one image
// under many affine warps in one dispatch, which is the inner loop of a deskew search. The arithmetic
// follows OpenCV 5: INTER_AREA decimation by exact float32 area weights (integer ratios by plain block
// sums) and the 8-bit bilinear warp, which maps each destination pixel through the inverse matrix in
// float32. Both round half to even. Pixels are packed four to a u32.
//
//   const ops = new ImageOps(device);
//   const page = ops.load({ w, h, data });              // Uint8Array, row-major; a GPU image { w, h, buf }
//   const small = ops.areaDown(page, dw, dh);           // recorded, not yet submitted
//   const rows = await ops.warpRowSums(small, mats);    // Uint32Array [mats.length * dh]
//   const back = await ops.read(small);                 // { w, h, data }
//   ops.free(page, small);
//
// A matrix is [a, b, c, d, e, f] and maps destination (x, y) to source (a x + b y + c, d x + e y + f), as
// cv2.warpAffine's does with WARP_INVERSE_MAP; inverseAffine() turns a forward matrix into one.
// load, areaDown and warp only record; warpRowSums and read submit and wait. Source: indra-browser's
// web/deskew.js in oaustegard/experiments.

const WG = 64;
const fround = Math.fround;

const BYTE_AT = `fn at(i: u32) -> u32 { return (src[i >> 2u] >> ((i & 3u) * 8u)) & 255u; }`;

// p.rep 1 repeats the edge pixels outside the image, 0 reads p.border there; p.inv 1 reads 255 - pixel.
const SAMPLE = `${BYTE_AT}
fn px(x: i32, y: i32) -> f32 {
  var xx = x; var yy = y;
  if (x < 0 || x >= i32(p.W) || y < 0 || y >= i32(p.H)) {
    if (p.rep == 0u) { return f32(p.border); }
    xx = clamp(x, 0, i32(p.W) - 1); yy = clamp(y, 0, i32(p.H) - 1);
  }
  let v = at(u32(yy) * p.W + u32(xx));
  return f32(select(v, 255u - v, p.inv == 1u));
}
fn sample(a: vec3f, b: vec3f, x: f32, y: f32) -> u32 {
  let sx = (a.x * x + a.y * y) + a.z;
  let sy = (b.x * x + b.y * y) + b.z;
  let x0f = floor(sx); let y0f = floor(sy);
  let x0 = i32(x0f); let y0 = i32(y0f);
  let fx = sx - x0f; let fy = sy - y0f;
  let p00 = px(x0, y0); let p01 = px(x0 + 1, y0); let p10 = px(x0, y0 + 1); let p11 = px(x0 + 1, y0 + 1);
  let top = p00 + fx * (p01 - p00);
  let bot = p10 + fx * (p11 - p10);
  return u32(clamp(round(top + fy * (bot - top)), 0.0, 255.0));
}`;
const WARP_HEAD = `
struct P { W: u32, H: u32, n: u32, nx: u32, rep: u32, border: u32, inv: u32, pad: u32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@group(0) @binding(2) var<storage, read> src: array<u32>;
@group(0) @binding(3) var<storage, read> mats: array<f32>;
${SAMPLE}`;

// One workgroup per (row, matrix): sums the row's warped pixels. Dispatch (H, matrices).
export const WARP_ROW_SUMS = /* wgsl */ `${WARP_HEAD}
var<workgroup> red: array<u32, ${WG}>;
@compute @workgroup_size(${WG})
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) l: u32) {
  let m = wg.y * 6u;
  let a = vec3f(mats[m], mats[m + 1u], mats[m + 2u]);
  let b = vec3f(mats[m + 3u], mats[m + 4u], mats[m + 5u]);
  var s = 0u;
  for (var x = l; x < p.W; x += ${WG}u) { s += sample(a, b, f32(x), f32(wg.x)); }
  red[l] = s;
  workgroupBarrier();
  for (var k = ${WG / 2}u; k > 0u; k >>= 1u) {
    if (l < k) { red[l] += red[l + k]; }
    workgroupBarrier();
  }
  if (l == 0u) { out[wg.y * p.H + wg.x] = red[0]; }
}`;

// Kernels that write an image: one thread per packed output word, pixels 4t .. 4t + 3 in row-major order.
const words = (w, h, one) => `
@compute @workgroup_size(${WG})
fn main(@builtin(global_invocation_id) g: vec3u) {
  let t = g.x + g.y * p.nx * ${WG}u;
  if (t >= p.n) { return; }
  var word = 0u;
  for (var j = 0u; j < 4u; j++) {
    let i = t * 4u + j;
    if (i < ${w} * ${h}) { word |= ${one}(i % ${w}, i / ${w}) << (8u * j); }
  }
  out[t] = word;
}`;

export const WARP = /* wgsl */ `${WARP_HEAD}
fn one(x: u32, y: u32) -> u32 {
  return sample(vec3f(mats[0], mats[1], mats[2]), vec3f(mats[3], mats[4], mats[5]), f32(x), f32(y));
}
${words("p.W", "p.H", "one")}`;

const AREA_HEAD = `
struct P { W: u32, mean: f32, n: u32, nx: u32, dw: u32, dh: u32, kx: u32, ky: u32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@group(0) @binding(2) var<storage, read> src: array<u32>;
${BYTE_AT}`;

// Area weights from areaTable: per output column / row, [first, count] into (source index, weight).
// Sums in OpenCV's order: each source row across its columns, then the rows.
export const AREA = /* wgsl */ `${AREA_HEAD}
struct T { i: u32, w: f32 }
@group(0) @binding(3) var<storage, read> xr: array<vec2u>;
@group(0) @binding(4) var<storage, read> xt: array<T>;
@group(0) @binding(5) var<storage, read> yr: array<vec2u>;
@group(0) @binding(6) var<storage, read> yt: array<T>;
fn one(x: u32, y: u32) -> u32 {
  var sum = 0.0;
  let r = yr[y]; let c = xr[x];
  for (var j = r.x; j < r.x + r.y; j++) {
    let row = yt[j].i * p.W;
    var buf = 0.0;
    for (var i = c.x; i < c.x + c.y; i++) { buf = buf + f32(at(row + xt[i].i)) * xt[i].w; }
    sum = sum + yt[j].w * buf;
  }
  return u32(clamp(round(sum), 0.0, 255.0));
}
${words("p.dw", "p.dh", "one")}`;

// Integer ratios kx, ky: the mean of each kx x ky block (2 x 2 rounds half up, as OpenCV's does). p.mean is
// 1 / (kx ky), computed in JS because a WGSL division may be off by 2.5 ulp.
export const AREA_BLOCK = /* wgsl */ `${AREA_HEAD}
fn one(x: u32, y: u32) -> u32 {
  var sum = 0u;
  for (var j = 0u; j < p.ky; j++) { for (var i = 0u; i < p.kx; i++) { sum += at((y * p.ky + j) * p.W + x * p.kx + i); } }
  if (p.kx == 2u && p.ky == 2u) { return (sum + 2u) >> 2u; }
  return u32(clamp(round(f32(sum) * p.mean), 0.0, 255.0));
}
${words("p.dw", "p.dh", "one")}`;

// The inverse of a forward 2 x 3 matrix, as cv2.warpAffine inverts it (float64).
export function inverseAffine(M) {
  const D = M[0] * M[4] - M[1] * M[3], id = D !== 0 ? 1 / D : 0;
  const a = M[4] * id, b = -M[1] * id, d = -M[3] * id, e = M[0] * id;
  return [a, b, -a * M[2] - b * M[5], d, e, -d * M[2] - e * M[5]];
}

// OpenCV's computeResizeAreaTab for one axis: rows [destination, source, weight], by destination.
export function areaTable(ssize, dsize) {
  const scale = ssize / dsize, tab = [];
  for (let d = 0; d < dsize; d++) {
    const a = d * scale, b = a + scale, cell = Math.min(scale, ssize - a);
    const s2 = Math.min(Math.floor(b), ssize - 1), s1 = Math.min(Math.ceil(a), s2);
    if (s1 - a > 1e-3) tab.push([d, s1 - 1, fround((s1 - a) / cell)]);
    for (let s = s1; s < s2; s++) tab.push([d, s, fround(1 / cell)]);
    if (b - s2 > 1e-3) tab.push([d, s2, fround(Math.min(Math.min(b - s2, 1), cell) / cell)]);
  }
  return tab;
}

// [ranges u32 pairs, (index, weight) pairs as u32 and f32 bits] for AREA
function packTable(ssize, dsize) {
  const tab = areaTable(ssize, dsize), r = new Uint32Array(2 * dsize), t = new Uint32Array(2 * tab.length), tf = new Float32Array(t.buffer);
  tab.forEach(([d, s, w], k) => { if (!r[2 * d + 1]++) r[2 * d] = k; t[2 * k] = s; tf[2 * k + 1] = w; });
  return [r, t];
}

export class ImageOps {
  constructor(device) {
    this.device = device;
    this.pipes = new Map();
    this.enc = null;
    this.temp = [];   // buffers only the commands being recorded read
  }

  _buffer(size, data = null, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST) {
    const b = this.device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage, mappedAtCreation: !!data });
    if (data) { new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); }
    return b;
  }
  _temp(data, usage) { const b = this._buffer(data.byteLength, data, usage); this.temp.push(b); return b; }

  // words8: the uniform's eight u32s; bufs: bindings 1 up, the output first
  _dispatch(code, words8, bufs, groups) {
    let pipe = this.pipes.get(code);
    if (!pipe) {
      pipe = this.device.createComputePipeline({ layout: "auto", compute: { module: this.device.createShaderModule({ code }), entryPoint: "main" } });
      this.pipes.set(code, pipe);
    }
    const all = [this._temp(Uint32Array.from(words8), GPUBufferUsage.UNIFORM), ...bufs];
    this.enc ??= this.device.createCommandEncoder();
    const pass = this.enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: all.map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(...groups);
    pass.end();
  }
  _grid(n) { const g = Math.ceil(n / WG); return g <= 65535 ? [g, 1] : [65535, Math.ceil(g / 65535)]; }

  // Submits what is recorded and copies `bytes` of `buf` back.
  async _download(buf, bytes) {
    const size = Math.ceil(bytes / 4) * 4;
    const st = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.enc ?? this.device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, st, 0, size);
    this.enc = null;
    this.device.queue.submit([enc.finish()]);
    for (const b of this.temp.splice(0)) b.destroy();
    try {
      await st.mapAsync(GPUMapMode.READ);
      return st.getMappedRange().slice(0, bytes);
    } finally { st.destroy(); }
  }

  load({ w, h, data }) { return { w, h, buf: this._buffer(w * h, data) }; }
  async read(im) { return { w: im.w, h: im.h, data: new Uint8Array(await this._download(im.buf, im.w * im.h)) }; }
  // Frees GPU images. One that recorded commands still read is kept until they are submitted.
  free(...ims) { for (const im of ims) if (this.enc) this.temp.push(im.buf); else im.buf.destroy(); }

  // cv2.resize(im, (dw, dh), INTER_AREA) for dw <= w and dh <= h
  areaDown(im, dw, dh) {
    if (dw > im.w || dh > im.h || dw < 1 || dh < 1) throw new Error(`areaDown: ${im.w}x${im.h} to ${dw}x${dh} is not a downscale`);
    const n = Math.ceil((dw * dh) / 4), grid = this._grid(n), out = { w: dw, h: dh, buf: this._buffer(4 * n) };
    const kx = im.w / dw, ky = im.h / dh;
    if (Number.isInteger(kx) && Number.isInteger(ky)) this._dispatch(AREA_BLOCK, [im.w, new Uint32Array(Float32Array.of(1 / (kx * ky)).buffer)[0], n, grid[0], dw, dh, kx, ky], [out.buf, im.buf], grid);
    else this._dispatch(AREA, [im.w, 0, n, grid[0], dw, dh, 0, 0], [out.buf, im.buf, ...[...packTable(im.w, dw), ...packTable(im.h, dh)].map((a) => this._temp(a))], grid);
    return out;
  }

  _warpWords(im, n, nx, { border = 0, invert = false } = {}) {
    const rep = border === "replicate";
    return [im.w, im.h, n, nx, rep ? 1 : 0, rep ? 0 : border, invert ? 1 : 0, 0];
  }
  // `im` warped by one inverse matrix, same size. border: a pixel value or "replicate"; invert reads
  // 255 - pixel (border is then the value after inversion).
  warp(im, mat, opts) {
    const n = Math.ceil((im.w * im.h) / 4), grid = this._grid(n), out = { w: im.w, h: im.h, buf: this._buffer(4 * n) };
    this._dispatch(WARP, this._warpWords(im, n, grid[0], opts), [out.buf, im.buf, this._temp(Float32Array.from(mat))], grid);
    return out;
  }
  // The row sums of `im` warped by each inverse matrix: [mats.length, h], row-major.
  async warpRowSums(im, mats, opts) {
    const bytes = 4 * mats.length * im.h, out = this._buffer(bytes);
    this._dispatch(WARP_ROW_SUMS, this._warpWords(im, 0, 0, opts), [out, im.buf, this._temp(Float32Array.from(mats.flat()))], [im.h, mats.length]);
    try { return new Uint32Array(await this._download(out, bytes)); } finally { out.destroy(); }
  }
}
