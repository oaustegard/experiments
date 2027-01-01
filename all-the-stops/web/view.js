// The picture. Each camera position is path-traced progressively, one light group at a time, in the background of
// the frame budget; the frame itself only mixes the finished groups by the current lamp, firework and moon levels.
// So light follows the music with no noise and no lag, and the next camera is already clean when the cut comes.
import { TRACER, GROUPS } from "./tracer.js";
import { buildScene } from "./scene.js";
import { PIPES } from "./stops.js";

export const N_KEYS = 138, N_KNOBS = 24, LIVE = PIPES.length + N_KEYS + N_KNOBS;
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// w, h: what must stay visible around the point looked at, in metres, whatever the window's shape
export const SHOTS = {
  nave: { label: "Nave", pos: [0.55, 1.72, 24.5], at: [0, 7.3, 1.6], w: 9.8, h: 14.6 },
  front: { label: "Organ front", pos: [-1.3, 5.9, 12.5], at: [0, 9.05, 1.6], w: 8.3, h: 9.9 },
  tower: { label: "Pedal tower", pos: [0.9, 6.1, 6.9], at: [-1.75, 9.7, 1.7], w: 4.1, h: 7.2 },
  upper: { label: "Upper case", pos: [-1.5, 8.7, 6.4], at: [0.05, 11.55, 1.9], w: 3.9, h: 3.3 },
  lips: { label: "Pipe mouths", pos: [1.35, 7.25, 4.9], at: [-0.15, 7.75, 2.2], w: 1.9, h: 2.1, lens: 0.022, focus: [0.2, 7.4, 2.45] },
  inside: { label: "Inside the case", pos: [1.72, 8.55, 1.86], at: [-0.7, 7.35, 0.85], w: 2.3, h: 2.0, lens: 0.004, focus: [0.2, 7.4, 1.0] },
  console: { label: "Console", pos: [0.0, 6.22, 3.62], at: [0, 5.3, 2.15], w: 2.3, h: 1.2, two: true, tall: { pos: [0, 6.55, 5.15] } },
  rose: { label: "East window", pos: [-2.5, 6.35, 3.6], at: [0, 9.3, 44], w: 16, h: 25 },
};

const COMMON = /* wgsl */ `
struct M { size: vec2f, time: f32, denoise: f32, w: array<vec4f, 8>, pos: vec4f, right: vec4f, up: vec4f, fwd: vec4f, two: u32, star: f32, starOn: f32, flick: f32 }
fn ink(z: u32) -> f32 { return select(1.0, max(f32((z >> 13u) & 255u) / 255.0, 0.05), ((z >> 21u) & 31u) == 29u); }   // how dark the writing in a pixel is
fn full(i: u32) -> vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
`;
const MIX = COMMON + /* wgsl */ `
@group(0) @binding(0) var<uniform> u: M;
@group(0) @binding(1) var<storage, read> accA: array<vec2u>;
@group(0) @binding(2) var<storage, read> gA: array<vec4u>;
@group(0) @binding(3) var<storage, read> accB: array<vec2u>;
@group(0) @binding(4) var<storage, read> gB: array<vec4u>;
@group(0) @binding(5) var<storage, read> live: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return full(i); }
fn stateOf(t: u32) -> f32 { let tag = (t >> 11u) & 3u; if (tag == 2u) { return live[${PIPES.length}u + (t & 2047u)].x; } if (tag == 3u) { return live[${PIPES.length + N_KEYS}u + (t & 2047u)].x; } return 0.0; }
fn glow(t: u32, d: f32) -> vec3f { if (((t >> 11u) & 3u) != 1u) { return vec3f(0.0); } let m = f32((t >> 13u) & 255u) / 255.0; return live[t & 2047u].rgb * m; }
@fragment fn fs(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let n = u32(u.size.x) * u32(u.size.y); let i = u32(q.y) * u32(u.size.x) + u32(q.x); var c = vec3f(0.0); let a = gA[i]; var s = 0.0;
  if (u.two == 1u) { s = clamp(max(stateOf(a.z), stateOf(gB[i].z)), 0.0, 1.0); }
  for (var g = 0u; g < ${GROUPS}u; g++) {
    let w = u.w[g].rgb; if (w.x + w.y + w.z <= 0.0) { continue; }
    let k = g * n + i; var v = vec3f(0.0);
    if (s < 1.0) { v = vec3f(unpack2x16float(accA[k].x), unpack2x16float(accA[k].y).x); }
    if (s > 0.0) { v = mix(v, vec3f(unpack2x16float(accB[k].x), unpack2x16float(accB[k].y).x), s); }
    c += v * w;
  }
  // The sign of alpha says which state the pixel shows, so that the filter reads the matching geometry
  var k = ink(a.z); if (s > 0.5) { k = -ink(gB[i].z); } return vec4f(c + glow(a.z, 0.0) + glow(a.w, 0.0), k);
}`;
const ATROUS = COMMON + /* wgsl */ `
@group(0) @binding(0) var<uniform> u: M;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> gA: array<vec4u>;
@group(0) @binding(3) var<storage, read> gB: array<vec4u>;
override STEP: i32 = 1;
fn geo(i: i32, a: f32) -> vec4u { if (a < 0.0) { return gB[i]; } return gA[i]; }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return full(i); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.6, 0.1)); }
@fragment fn fs(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let p = vec2i(q.xy); let sz = vec2i(u.size); let t0 = textureLoad(src, p, 0); let g0 = geo(p.y * sz.x + p.x, t0.a); let k0 = abs(t0.a); let c0 = t0.rgb / k0; let d0 = bitcast<f32>(g0.x); let n0 = unpack2x16snorm(g0.y); let m0 = (g0.z >> 21u) & 31u; if (m0 == 30u) { return t0; }   // stained glass keeps its detail
  var m = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let r = clamp(p + vec2i(x, y) * STEP, vec2i(0), sz - 1); let t = textureLoad(src, r, 0); m += lum(t.rgb) / abs(t.a); } } m /= 9.0;
  let sl = u.denoise * (m + 0.004); var sum = c0; var W = 1.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    if (x == 0 && y == 0) { continue; }
    let r = p + vec2i(x, y) * STEP; if (any(r < vec2i(0)) || any(r >= sz)) { continue; }
    let t = textureLoad(src, r, 0); let g = geo(r.y * sz.x + r.x, t.a); let c = t.rgb / abs(t.a); if (((g.z >> 21u) & 31u) != m0) { continue; }
    let dn = unpack2x16snorm(g.y) - n0; let dd = abs(bitcast<f32>(g.x) - d0) / (d0 * 0.012 * f32(STEP) + 0.004); let dl = (lum(c) - m) / sl;
    let k = exp(-f32(x * x + y * y) * 0.28 - dot(dn, dn) * 60.0 - dd * dd - dl * dl); sum += c * k; W += k;
  } }
  return vec4f(sum / W * k0, t0.a);
}`;
const SPRITE = COMMON + /* wgsl */ `
@group(0) @binding(0) var<uniform> u: M;
@group(0) @binding(1) var<storage, read> gA: array<vec4u>;
@group(0) @binding(2) var<storage, read> lamps: array<vec4f>;
@group(0) @binding(3) var art: texture_2d_array<f32>;
@group(0) @binding(4) var smp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) d: f32, @location(2) @interpolate(flat) i: u32 }
fn put(c: vec3f, off: vec2f, sz: vec2f) -> vec4f {
  let d = c - u.pos.xyz; let z = dot(d, u.fwd.xyz); return vec4f((dot(d, u.right.xyz) + off.x * sz.x) / u.right.w + u.pos.w * z, (dot(d, u.up.xyz) + off.y * sz.y) / u.up.w + u.fwd.w * z, 0.0, z);
}
fn corner(v: u32) -> vec2f { return vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; }
@vertex fn flameV(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> V {
  let L = lamps[i].xyz; let q = corner(v); var o: V; o.p = put(L + vec3f(0.0, 0.004, 0.0), q, vec2f(0.05, 0.06)); if (o.p.w < 0.05) { o.p = vec4f(2.0, 2.0, 0.0, 1.0); } o.uv = q; o.d = distance(L, u.pos.xyz); o.i = i; return o;
}
fn hidden(p: vec4f, d: f32) -> bool { let i = u32(p.y) * u32(u.size.x) + u32(p.x); return bitcast<f32>(gA[i].x) < d - 0.07; }
@fragment fn flameF(v: V) -> @location(0) vec4f {
  if (hidden(v.p, v.d)) { discard; }
  let f = f32(v.i) * 2.37; let sway = 0.10 * sin(u.time * 3.1 + f) * sin(u.time * 1.3 + f * 1.7); let y = v.uv.y * 0.5 + 0.5; let x = v.uv.x - sway * y * y;
  let w = 0.21 * sqrt(max(y * 1.25, 0.0)) * pow(max(1.0 - y, 0.0), 0.62) * 1.7; let b = smoothstep(w, w * 0.35, abs(x)); let core = smoothstep(0.02, 0.35, y) * smoothstep(1.0, 0.45, y);
  let halo = exp(-dot(v.uv, v.uv) * 5.0) * 0.10 * (1.0 - smoothstep(0.7, 1.0, length(v.uv)));
  let c = vec3f(1.0, 0.62, 0.24) * b * core * 9.0 + vec3f(0.25, 0.32, 0.9) * b * smoothstep(0.25, 0.0, y) * 0.8 + vec3f(1.0, 0.5, 0.18) * halo;
  return vec4f(c * u.flick, 0.0);
}
@vertex fn starV(@builtin(vertex_index) v: u32) -> V { let q = corner(v); let c = vec3f(0.0, 13.43, 2.17); var o: V; let d = c + vec3f(q.x, q.y, 0.0) * 0.36 - u.pos.xyz; let z = dot(d, u.fwd.xyz); o.p = vec4f(dot(d, u.right.xyz) / u.right.w + u.pos.w * z, dot(d, u.up.xyz) / u.up.w + u.fwd.w * z, 0.0, z); if (o.p.w < 0.05) { o.p = vec4f(2.0, 2.0, 0.0, 1.0); } o.uv = q; o.d = distance(c, u.pos.xyz); o.i = 0u; return o; }
@fragment fn starF(v: V) -> @location(0) vec4f {
  if (hidden(v.p, v.d - 0.25)) { discard; }
  let c = cos(u.star); let s = sin(u.star); let q = vec2f(c * v.uv.x + s * v.uv.y, -s * v.uv.x + c * v.uv.y); let t = textureSampleLevel(art, smp, vec2f(q.x, -q.y) * 0.5 + 0.5, 8, 0.0); if (t.a < 0.5) { discard; }
  let m = t.xy * 2.0 - 1.0; let n = vec3f(c * m.x - s * m.y, s * m.x + c * m.y, sqrt(max(1.0 - dot(m, m), 0.05)));
  let gold = vec3f(1.0, 0.69, 0.28); let warm = u.w[0].rgb * vec3f(1.0, 0.57, 0.24); let fw = u.w[2].rgb + u.w[3].rgb + u.w[4].rgb;
  let k = pow(max(dot(n, normalize(vec3f(0.3, -0.75, 0.9))), 0.0), 5.0) * 0.55 + 0.05; let e = pow(max(dot(n, normalize(vec3f(-0.35, 0.3, 1.0))), 0.0), 10.0);
  return vec4f(gold * (warm * k + fw * e * 0.9 + u.starOn * vec3f(0.5, 0.33, 0.14) * (0.3 + e)), 1.0);
}`;
const POST = /* wgsl */ `
struct P { fade: f32, time: f32, exposure: f32, bloom: f32, za: vec4f, zb: vec4f, px: vec2f, black: f32, pad: f32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var b: texture_2d<f32>;
@group(0) @binding(3) var s: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
fn view(z: vec4f, uv: vec2f) -> vec2f { return (uv - 0.5) / z.x + 0.5 + z.yz; }
@fragment fn comp(v: V) -> @location(0) vec4f { return vec4f(mix(textureSampleLevel(a, s, view(p.za, v.uv), 0.0).rgb, textureSampleLevel(b, s, view(p.zb, v.uv), 0.0).rgb, p.fade), 1.0); }
@fragment fn down(v: V) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(a)); var c = vec3f(0.0);
  for (var y = 0; y < 2; y++) { for (var x = 0; x < 2; x++) { let t = textureSampleLevel(a, s, v.uv + (vec2f(f32(x), f32(y)) - 0.5) * 2.0 * e, 0.0).rgb; c += t / (1.0 + 0.06 * max(t.x, max(t.y, t.z))); } }
  return vec4f(min(c * 0.25, vec3f(40.0)), 1.0);
}
@fragment fn up(v: V) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(a)); var c = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { c += textureSampleLevel(a, s, v.uv + vec2f(f32(x), f32(y)) * e, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))); } }
  return vec4f(c / 16.0, 1.0);
}
fn tone(x: vec3f) -> vec3f { let m = mat3x3f(0.5972, 0.0760, 0.0284, 0.3546, 0.9083, 0.1338, 0.0482, 0.0157, 0.8378); let v = m * x; let k = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); return clamp(mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * k, vec3f(0.0), vec3f(1.0)); }
fn h(q: vec2f) -> f32 { return fract(sin(dot(q, vec2f(12.9898, 78.233))) * 43758.5453); }
@fragment fn last(v: V) -> @location(0) vec4f {
  var c = textureSampleLevel(a, s, v.uv, 0.0).rgb + textureSampleLevel(b, s, v.uv, 0.0).rgb * p.bloom; let d = (v.uv - 0.5) * vec2f(1.0, 1.0); c *= 1.0 - 0.55 * smoothstep(0.2, 0.85, length(d) * 1.15);
  c = tone(c * p.exposure * p.black); c = pow(c, vec3f(1.0 / 2.2)); return vec4f(c + (h(v.p.xy + fract(p.time) * 61.0) - 0.5) * 0.014, 1.0);
}`;

export class View {
  static async create(canvas, log = () => {}) {
    if (!navigator.gpu) throw new Error("This browser has no WebGPU");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }); if (!adapter) throw new Error("No WebGPU adapter");
    const big = Math.min(adapter.limits.maxStorageBufferBindingSize, 512 << 20);
    const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: big, maxBufferSize: Math.min(adapter.limits.maxBufferSize, 512 << 20) } });
    const v = new View(); Object.assign(v, { canvas, device, log, maxBytes: big, lost: false });
    device.lost.then((i) => { v.lost = true; log("device lost", { why: i.message }); v.onLost?.(i.message); });
    device.addEventListener("uncapturederror", (e) => log("gpu error", { message: e.error.message.slice(0, 600) }));
    v.ctx = canvas.getContext("webgpu"); v.format = navigator.gpu.getPreferredCanvasFormat(); v.ctx.configure({ device, format: v.format, alphaMode: "opaque" });
    await v.setup(); return v;
  }

  async module(code, name) {
    const m = this.device.createShaderModule({ code, label: name }); const info = await m.getCompilationInfo();
    for (const e of info.messages) if (e.type === "error") this.log("wgsl error in " + name, { line: e.lineNum, message: e.message, src: code.split("\n")[e.lineNum - 1]?.slice(0, 200) });
    return m;
  }

  async setup() {
    const d = this.device, t0 = performance.now(), B = GPUBufferUsage;
    const store = (data, usage = 0) => { const b = d.createBuffer({ size: data.byteLength, usage: B.STORAGE | B.COPY_DST | usage }); d.queue.writeBuffer(b, 0, data); return b; };
    this.scenes = [buildScene(false), buildScene(true)].map((s) => ({ nodes: store(s.nodeData), prims: store(s.primData), s }));
    const s = this.scenes[0].s, lamps = [...s.candles.map(([x, y, z, p]) => [x, y, z, p])]; this.nCandles = lamps.length; this.lampRanges = [[0, lamps.length]];
    for (const g of s.inner) { this.lampRanges.push([lamps.length, g.length]); lamps.push(...g); }
    this.lamps = store(new Float32Array(lamps.flat()));
    this.live = new Float32Array(LIVE * 4); this.liveBuf = d.createBuffer({ size: this.live.byteLength, usage: B.STORAGE | B.COPY_DST });
    this.art = d.createTexture({ size: [1024, 1024, 11], format: "rgba8unorm", mipLevelCount: 2, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    this.smp = d.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
    this.uniSize = 256; this.uniSlots = 64; this.uni = d.createBuffer({ size: this.uniSize * this.uniSlots, usage: B.UNIFORM | B.COPY_DST });
    const C = GPUShaderStage.COMPUTE, ro = { type: "read-only-storage" };
    this.traceLayout = d.createBindGroupLayout({ entries: [
      { binding: 0, visibility: C, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 224 } }, { binding: 1, visibility: C, buffer: ro }, { binding: 2, visibility: C, buffer: ro }, { binding: 3, visibility: C, buffer: ro },
      { binding: 4, visibility: C, buffer: { type: "storage" } }, { binding: 5, visibility: C, buffer: { type: "storage" } }, { binding: 6, visibility: C, texture: { viewDimension: "2d-array" } }, { binding: 7, visibility: C, sampler: {} }] });
    const [mt, mm, ma, ms, mp] = await Promise.all([this.module(TRACER, "tracer"), this.module(MIX, "mix"), this.module(ATROUS, "atrous"), this.module(SPRITE, "sprite"), this.module(POST, "post")]);
    const layout = d.createPipelineLayout({ bindGroupLayouts: [this.traceLayout] }), H = "rgba16float";
    const rp = (module, vs, fs, format, extra = {}, constants) => d.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: vs }, fragment: { module, entryPoint: fs, constants, targets: [{ format, blend: extra.blend }] }, primitive: { topology: extra.strip ? "triangle-strip" : "triangle-list" } });
    const addB = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } }, over = { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one" } };
    [this.pTrace, this.pPre, this.pMix, this.pA1, this.pA2, this.pA4, this.pFlame, this.pStar, this.pComp, this.pDown, this.pUp, this.pLast] = await Promise.all([
      d.createComputePipelineAsync({ layout, compute: { module: mt, entryPoint: "trace" } }), d.createComputePipelineAsync({ layout, compute: { module: mt, entryPoint: "prepass" } }),
      rp(mm, "vs", "fs", H), rp(ma, "vs", "fs", H, {}, { STEP: 1 }), rp(ma, "vs", "fs", H, {}, { STEP: 2 }), rp(ma, "vs", "fs", H, {}, { STEP: 4 }),
      rp(ms, "flameV", "flameF", H, { blend: addB, strip: true }), rp(ms, "starV", "starF", H, { blend: over, strip: true }),
      rp(mp, "vs", "comp", H), rp(mp, "vs", "down", H), rp(mp, "vs", "up", H, { blend: addB }), rp(mp, "vs", "last", this.format)]);
    this.post = d.createBuffer({ size: 80, usage: B.UNIFORM | B.COPY_DST });
    this.inset = { top: 0, right: 0, bottom: 0, left: 0 }; this.slots = []; this.rows = 24; this.rate = 0; this.busy = false; this.seed = 1; this.importance = [1, 0.8, 0.25, 0.25, 0.25, 0.7, 0.6, 0.5]; this.fadeT = 1; this.log("renderer ready", { ms: Math.round(performance.now() - t0), prims: this.scenes[0].s.prims.length });
  }

  setArt(layer, source) {                                    // any canvas, stretched to one layer of the texture array
    for (const [level, n] of [[0, 1024], [1, 512]]) {
      const c = new OffscreenCanvas(n, n), x = c.getContext("2d", { willReadFrequently: false }); x.imageSmoothingQuality = "high"; x.drawImage(source, 0, 0, n, n);
      this.device.queue.copyExternalImageToTexture({ source: c }, { texture: this.art, mipLevel: level, origin: [0, 0, layer], premultipliedAlpha: false }, [n, n]);
    }
  }

  // inset: fractions of the window that controls cover; the point looked at is centred in what is left
  camera(shot, aspect) {
    const f = norm(sub(shot.at, shot.pos)), right = norm(cross(f, [0, 1, 0])), up = cross(right, f), d = Math.hypot(...sub(shot.at, shot.pos));
    const { top, right: rt, bottom, left } = this.inset, fh = Math.max(1 - top - bottom, 0.2), fw = Math.max(1 - left - rt, 0.2);
    const tanY = Math.min(Math.max(shot.h / 2 / d / fh, shot.w / 2 / d / aspect / fw) * 1.03, 1.05), focus = dot(sub(shot.focus || shot.at, shot.pos), f);
    return { pos: shot.pos, right, up, fwd: f, tanX: tanY * aspect, tanY, lens: shot.lens || 0, focus, sx: left - rt, sy: bottom - top };
  }

  // Starts tracing a camera position in the background. Returns the slot.
  prepare(id, pixels) {
    const d = this.device, aspect = this.canvas.width / this.canvas.height, shot = aspect < 0.8 ? { ...SHOTS[id], ...SHOTS[id].tall } : SHOTS[id], two = !!shot.two, B = GPUBufferUsage.STORAGE;
    let px = Math.min(pixels, this.canvas.width * this.canvas.height, Math.floor(this.maxBytes / (8 * GROUPS)) - 4096); const w = Math.max(64, Math.round(Math.sqrt(px * aspect) / 8) * 8), h = Math.max(64, Math.round(w / aspect));
    const layers = (two ? [0, 1] : [0]).map((k) => {
      const accum = d.createBuffer({ size: w * h * 8 * GROUPS, usage: B }), gbuf = d.createBuffer({ size: w * h * 16, usage: B }), sc = this.scenes[k];
      return { k, accum, gbuf, n: new Array(GROUPS).fill(0), pre: 0, bind: d.createBindGroup({ layout: this.traceLayout, entries: [{ binding: 0, resource: { buffer: this.uni, size: 224 } }, { binding: 1, resource: { buffer: sc.nodes } }, { binding: 2, resource: { buffer: sc.prims } }, { binding: 3, resource: { buffer: this.lamps } }, { binding: 4, resource: { buffer: accum } }, { binding: 5, resource: { buffer: gbuf } }, { binding: 6, resource: this.art.createView({ dimension: "2d-array" }) }, { binding: 7, resource: this.smp }] }) };
    });
    const tex = () => d.createTexture({ size: [w, h], format: "rgba16float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }), t = [tex(), tex()], U = d.createBuffer({ size: 224, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const [A, Z] = [layers[0], layers[two ? 1 : 0]], bg = (p, list) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((r, i) => r && { binding: i, resource: r }).filter(Boolean) }), buf = (b) => ({ buffer: b });
    const s = { id, shot, w, h, two, cam: this.camera(shot, w / h), layers, tex: t, view: t.map((x) => x.createView()), U, born: performance.now(), job: null, drift: Math.random() * 6.28 };
    s.bMix = bg(this.pMix, [buf(U), buf(A.accum), buf(A.gbuf), buf(Z.accum), buf(Z.gbuf), buf(this.liveBuf)]);
    s.bA = [[this.pA1, 0], [this.pA2, 1], [this.pA4, 0]].map(([p, i]) => bg(p, [buf(U), s.view[i], buf(A.gbuf), buf(Z.gbuf)]));
    s.bFlame = bg(this.pFlame, [buf(U), buf(A.gbuf), buf(this.lamps)]); s.bStar = bg(this.pStar, [buf(U), buf(A.gbuf), null, this.art.createView({ dimension: "2d-array" }), this.smp]);
    this.slots.push(s); return s;
  }
  drop(s) { this.slots = this.slots.filter((x) => x !== s); this.device.queue.onSubmittedWorkDone().then(() => { for (const l of s.layers) { l.accum.destroy(); l.gbuf.destroy(); } s.tex.forEach((t) => t.destroy()); s.U.destroy(); }); }
  quality(s) { let q = 1e9; if (!s) return 0; for (const l of s.layers) for (let g = 0; g < GROUPS; g++) if (this.importance[g] > 0) q = Math.min(q, l.n[g] / this.importance[g]); return q; }

  show(s, seconds = 1.2) { if (this.cur === s) return; if (this.old) this.drop(this.old); this.old = this.cur; this.cur = s; this.fadeT = this.old ? 0 : 1; this.fadeLen = seconds; }

  // ---- background tracing ----------------------------------------------------------------------------------------
  nextJob(s) {
    for (const l of s.layers) if (l.pre < s.h) return { s, l, pre: true, row: l.pre };
    let best = null, q = 1e9; for (const l of s.layers) for (let g = 0; g < GROUPS; g++) { const im = this.importance[g]; if (im > 0 && l.n[g] / im < q) { q = l.n[g] / im; best = { s, l, g, row: 0 }; } }
    return best;
  }
  work(target, budgetMs) {                                   // target: slots in order of urgency with the quality wanted
    if (this.busy || this.lost) return; const d = this.device, enc = d.createCommandEncoder(); let left = this.rows, n = 0, traced = 0; const pass = enc.beginComputePass();
    while (left > 0 && n < this.uniSlots) {
      let s = null; for (const [x, want] of target) if (x && (x.job || this.quality(x) < want)) { s = x; break; } if (!s) break;
      const j = s.job || (s.job = this.nextJob(s)); const rows = Math.min(s.h - j.row, Math.ceil(left / 8) * 8, 8 * 64), c = s.cam, f = new Float32Array(56), u = new Uint32Array(f.buffer);
      f.set([...c.pos, c.tanX, ...c.right, c.tanY, ...c.up, c.lens, ...c.fwd.map((v, i) => v - c.right[i] * c.sx * c.tanX - c.up[i] * c.sy * c.tanY), c.focus]); u.set([s.w, s.h, j.row, this.seed = (this.seed * 48271) % 2147483647, j.g || 0, j.pre ? 0 : j.l.n[j.g], j.g >= 5 ? 6 : 5, 0], 16);
      f.set([...norm([0.05, 0.34, 1]), 0.75], 24); [[15, 30.6, 444], [-22.6, 20.2, 444], [1, 56, 444]].forEach((p, i) => f.set([...p, 2.4], 28 + 4 * i)); this.lampRanges.forEach((r, i) => u.set([...r, 0, 0], 40 + 4 * i));
      d.queue.writeBuffer(this.uni, n * this.uniSize, f); pass.setPipeline(j.pre ? this.pPre : this.pTrace); pass.setBindGroup(0, j.l.bind, [n * this.uniSize]); pass.dispatchWorkgroups(Math.ceil(s.w / 8), Math.ceil(rows / 8)); n++;
      j.row += rows; left -= rows; traced += rows * s.w; if (j.pre) j.l.pre = j.row; if (j.row >= s.h) { if (!j.pre) j.l.n[j.g]++; s.job = null; }
    }
    pass.end(); if (!n) return; this.busy = true; const t0 = performance.now(), asked = this.rows; d.queue.submit([enc.finish()]);
    d.queue.onSubmittedWorkDone().then(() => { this.busy = false; const ms = Math.max(performance.now() - t0, 0.5); this.rate = this.rate ? this.rate * 0.95 + 0.05 * traced / ms : traced / ms; if (left <= 0) this.rows = Math.max(8, Math.min(20000, asked * Math.min(1.5, Math.max(0.5, budgetMs / ms)))); this.lastMs = ms; });
  }

  // ---- one frame --------------------------------------------------------------------------------------------------
  slotPass(enc, s, st) {
    const f = new Float32Array(56), u = new Uint32Array(f.buffer), q = Math.max(this.quality(s), 1), dn = q > 260 ? 0 : 2.6 / Math.sqrt(q); f.set([s.w, s.h, st.time, dn]); for (let g = 0; g < GROUPS; g++) f.set(st.weights[g], 4 + g * 4);
    const c = s.cam; f.set([...c.pos, c.sx, ...c.right, c.tanX, ...c.up, c.tanY, ...c.fwd, c.sy], 36); u[52] = s.two ? 1 : 0; f.set([st.star, st.starOn, st.flicker], 53); this.device.queue.writeBuffer(s.U, 0, f);
    const run = (view, pipe, bind, load = "clear") => { const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: "store" }] }); p.setPipeline(pipe); p.setBindGroup(0, bind); p.draw(3); p.end(); };
    run(s.view[0], this.pMix, s.bMix); let out = 0; if (dn) { run(s.view[1], this.pA1, s.bA[0]); run(s.view[0], this.pA2, s.bA[1]); if (q < 90) { run(s.view[1], this.pA4, s.bA[2]); out = 1; } }
    const p = enc.beginRenderPass({ colorAttachments: [{ view: s.view[out], loadOp: "load", storeOp: "store" }] }); p.setPipeline(this.pStar); p.setBindGroup(0, s.bStar); p.draw(4); p.setPipeline(this.pFlame); p.setBindGroup(0, s.bFlame); p.draw(4, this.nCandles); p.end(); return s.view[out];
  }
  targets() {
    const W = this.canvas.width, H = this.canvas.height; if (this.tw === W && this.th === H) return; this.tw = W; this.th = H; this.chain?.forEach((t) => t.destroy()); this.chain = []; let w = W, h = H;
    for (let i = 0; i < 8; i++) { this.chain.push(this.device.createTexture({ size: [w, h], format: "rgba16float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING })); w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); } this.cv = this.chain.map((t) => t.createView());
    const bg = (p, a, b) => this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 1, resource: a }, ...(b ? [{ binding: 0, resource: { buffer: this.post } }, { binding: 2, resource: b }] : []), { binding: 3, resource: this.smp }] });
    this.bDown = this.cv.slice(0, -1).map((v) => bg(this.pDown, v)); this.bUp = this.cv.slice(2).map((v) => bg(this.pUp, v)); this.bLast = bg(this.pLast, this.cv[0], this.cv[1]);
  }
  frame(st, dt) {
    if (this.lost || !this.cur || this.cur.layers.some((l) => l.pre < this.cur.h)) return false; this.targets(); this.device.queue.writeBuffer(this.liveBuf, 0, this.live);
    this.fadeT = Math.min(1, this.fadeT + dt / (this.fadeLen || 1)); if (this.fadeT >= 1 && this.old) { this.drop(this.old); this.old = null; }
    const enc = this.device.createCommandEncoder(), cur = this.slotPass(enc, this.cur, st), old = this.old ? this.slotPass(enc, this.old, st) : cur, e = this.fadeT * this.fadeT * (3 - 2 * this.fadeT);
    const z = (s) => { const t = (performance.now() - s.born) / 1000, k = st.still ? 0 : 1, a = Math.min(t / 50, 1); return [1.012 + 0.045 * k * a, 0.011 * k * a * Math.cos(s.drift), 0.011 * k * a * Math.sin(s.drift), 0]; };
    this.device.queue.writeBuffer(this.post, 0, new Float32Array([this.old ? e : 0, st.time, st.exposure, 0.05, ...z(this.old || this.cur), ...z(this.cur), this.tw, this.th, st.black ?? 1, 0]));
    const comp = this.device.createBindGroup({ layout: this.pComp.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.post } }, { binding: 1, resource: old }, { binding: 2, resource: cur }, { binding: 3, resource: this.smp }] });
    const run = (view, pipe, bind, load = "clear") => { const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: "store" }] }); p.setPipeline(pipe); p.setBindGroup(0, bind); p.draw(3); p.end(); };
    run(this.cv[0], this.pComp, comp); for (let i = 0; i < 7; i++) run(this.cv[i + 1], this.pDown, this.bDown[i]); for (let i = 5; i >= 0; i--) run(this.cv[i + 1], this.pUp, this.bUp[i], "load"); run(this.ctx.getCurrentTexture().createView(), this.pLast, this.bLast);
    this.device.queue.submit([enc.finish()]); return true;
  }
}
