// Draws every partial as a light on a spiral: once round is one octave, the angle is the note, further out is higher.
import { MAX_OVERTONES, SPAN, VOICES, bell, overtoneGain, voiceGain } from "./stack.js";

const MOST = 8192, INNER = 0.1, OUTER = 0.93;
export const radius = (x) => INNER + (OUTER - INNER) * x / SPAN;

/** Partials as [x, brightness, stack, size], brightest detail first. Returns how many. */
export function lights(stacks, out) {
  const P = stacks.P; let n = 0; const vs = VOICES.map((v, i) => [v.detune * P.detune / 1200, voiceGain(i, P)]).filter((v) => v[1] > 0), dim = Math.max(0.05, vs.length ** -0.6);
  stacks.each((s, slot, x, level) => {
    for (let h = 1; h <= MAX_OVERTONES; h++) {
      const g = overtoneGain(h, P); if (!g) break; const xh = x + Math.log2(h), b = level * g * bell(xh, P); if (b < 2e-3) continue;
      for (const [d, vg] of vs) { if (n === MOST) return; const o = 4 * n++; out[o] = xh + d; out[o + 1] = b * vg * dim; out[o + 2] = s; out[o + 3] = h === 1 ? 1 : 0.62; }
    }
  });
  return n;
}

const COMMON = /* wgsl */`
struct U { aspect: vec2f, fade: f32, centre: f32, width: f32, px: f32, glow: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: U;
const TAU = 6.28318530718;
fn hue(x: f32) -> vec3f { return 0.56 + 0.44 * cos(TAU * (fract(x) + vec3f(0.02, 0.36, 0.66))); }
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec3f };`;
const DOTS = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read> dot: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) k: u32, @builtin(instance_index) i: u32) -> V {
  let d = dot[i]; let q = vec2f(f32(k & 1u), f32(k >> 1u)) * 2.0 - 1.0;
  let a = TAU * fract(d.x); let r = ${INNER} + ${OUTER - INNER} * d.x / ${SPAN}.0;
  let size = (0.05 - 0.0028 * d.x) * d.w * (0.45 + 0.55 * sqrt(d.y));
  var o: V; o.pos = vec4f((vec2f(sin(a), cos(a)) * r + q * size) * u.aspect, 0.0, 1.0); o.q = q;
  o.c = mix(hue(d.x), vec3f(0.95, 0.93, 0.9), 0.35 * d.z) * d.y; return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let r2 = dot2(v.q); if (r2 > 1.0) { discard; }
  let k = 1.0 - r2; return vec4f(v.c * (0.16 * k * k + 1.5 * exp(-26.0 * r2)) * u.glow, 1.0);
}
fn dot2(p: vec2f) -> f32 { return p.x * p.x + p.y * p.y; }`;
const FULL = /* wgsl */`
@vertex fn vs(@builtin(vertex_index) k: u32) -> V { let q = vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0; var o: V; o.pos = vec4f(q, 0.0, 1.0); o.q = q; o.c = vec3f(0.0); return o; }`;
const FADE = COMMON + FULL + /* wgsl */`
@group(0) @binding(1) var old: texture_2d<f32>;
@fragment fn fs(v: V) -> @location(0) vec4f { return vec4f(max(textureLoad(old, vec2u(v.pos.xy), 0).rgb * u.fade - 2e-4, vec3f(0.0)), 1.0); }`;
const SHOW = COMMON + FULL + /* wgsl */`
@group(0) @binding(1) var lit: texture_2d<f32>;
@fragment fn fs(v: V) -> @location(0) vec4f {
  let p = v.q / u.aspect; let r = length(p); let turn = fract(atan2(p.x, p.y) / TAU);
  let x = (r - ${INNER}) / ${OUTER - INNER} * ${SPAN}.0; let near = clamp(round(x - turn) + turn, 0.0, ${SPAN}.0);
  let away = length(p - vec2f(sin(TAU * near), cos(TAU * near)) * (${INNER} + ${OUTER - INNER} * near / ${SPAN}.0));
  let loud = exp(-0.5 * pow((near - u.centre) / u.width, 2.0)) * smoothstep(0.0, 0.8, near) * smoothstep(0.0, 0.8, ${SPAN}.0 - near);
  let line = smoothstep(1.6 * u.px, 0.4 * u.px, away - loud * 1.2 * u.px);
  var c = vec3f(0.055, 0.048, 0.085) + line * mix(vec3f(0.11, 0.10, 0.16), hue(near) * 0.42, loud);
  c += 1.0 - exp(-1.25 * textureLoad(lit, vec2u(v.pos.xy), 0).rgb);
  return vec4f(c, 1.0);
}`;

export async function createSpiral(canvas, log = () => {}, { flat = false } = {}) {
  const adapter = flat ? null : await navigator.gpu?.requestAdapter().catch(() => null);
  const dots = new Float32Array(4 * MOST);
  if (!adapter) return flat2d(canvas, dots);
  const device = await adapter.requestDevice(), format = navigator.gpu.getPreferredCanvasFormat(), context = canvas.getContext("webgpu");
  let lost = false; device.lost.then((i) => { lost = true; log("display lost its GPU", { reason: i.reason, message: i.message }); });
  device.addEventListener("uncapturederror", (e) => log("display GPU error", { error: e.error.message }));
  context.configure({ device, format, alphaMode: "opaque" });
  const pipe = (code, target, topology, blend) => { const module = device.createShaderModule({ code }); return device.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: "vs" }, fragment: { module, entryPoint: "fs", targets: [{ format: target, blend }] }, primitive: { topology } }); };
  const add = { srcFactor: "one", dstFactor: "one", operation: "add" };
  const [pDots, pFade, pShow] = await Promise.all([pipe(DOTS, "rgba16float", "triangle-strip", { color: add, alpha: add }), pipe(FADE, "rgba16float", "triangle-list"), pipe(SHOW, format, "triangle-list")]);
  const uni = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), buf = device.createBuffer({ size: dots.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const bind = (p, r) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uni } }, { binding: 1, resource: r }] });
  const bDots = bind(pDots, { buffer: buf }); let size = "", tex = [], bFade, bShow, turn = 0;
  const pass = (enc, view, load, draw) => { const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: "store", clearValue: [0, 0, 0, 1] }] }); draw(p); p.end(); };
  return {
    kind: "webgpu", get lost() { return lost; },
    draw(stacks, dt) {
      if (lost) return; const w = canvas.width, h = canvas.height, s = Math.min(w, h);
      if (size !== `${w}x${h}`) {
        size = `${w}x${h}`; tex.forEach((t) => t.destroy()); tex = [0, 1].map(() => device.createTexture({ size: [w, h], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }));
        const views = tex.map((t) => t.createView()); bFade = views.map((v) => bind(pFade, v)); bShow = views.map((v) => bind(pShow, v)); tex.views = views;
      }
      const n = lights(stacks, dots), fade = Math.exp(-dt / 0.45);        // trails last about half a second at any frame rate
      device.queue.writeBuffer(uni, 0, new Float32Array([s / w, s / h, fade, stacks.P.centre, stacks.P.width, 2 / s, 1 - fade < 0.02 ? 0.02 * 9 : (1 - fade) * 9, 0]));
      if (n) device.queue.writeBuffer(buf, 0, dots, 0, 4 * n);
      const enc = device.createCommandEncoder(), from = turn, to = turn ^= 1;
      pass(enc, tex.views[to], "clear", (p) => { p.setPipeline(pFade); p.setBindGroup(0, bFade[from]); p.draw(3); p.setPipeline(pDots); p.setBindGroup(0, bDots); p.draw(4, n); });
      pass(enc, context.getCurrentTexture().createView(), "clear", (p) => { p.setPipeline(pShow); p.setBindGroup(0, bShow[to]); p.draw(3); });
      device.queue.submit([enc.finish()]);
    },
  };
}

// Without WebGPU: the same lights on a plain canvas, no trails.
function flat2d(canvas, dots) {
  const g = canvas.getContext("2d"), hue = (x, a) => { const f = (k) => Math.round(255 * (0.56 + 0.44 * Math.cos(2 * Math.PI * (x + k)))); return `rgba(${f(0.02)},${f(0.36)},${f(0.66)},${a})`; };
  return {
    kind: "2d", lost: false,
    draw(stacks) {
      const w = canvas.width, h = canvas.height, s = Math.min(w, h) / 2, at = (x) => { const a = 2 * Math.PI * x, r = radius(x) * s; return [w / 2 + Math.sin(a) * r, h / 2 - Math.cos(a) * r]; };
      g.globalCompositeOperation = "source-over"; g.fillStyle = "#0e0c16"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < SPAN * 48; i++) { const x = i / 48; g.strokeStyle = hue(x, 0.14 + 0.4 * bell(x, stacks.P)); g.lineWidth = s / 260 * (1 + bell(x, stacks.P)); g.beginPath(); g.moveTo(...at(x)); g.lineTo(...at(x + 1 / 48)); g.stroke(); }
      g.globalCompositeOperation = "lighter"; const n = lights(stacks, dots);
      for (let i = 0; i < n; i++) { const [x, b, , z] = dots.subarray(4 * i, 4 * i + 4), r = s * (0.022 - 0.0012 * x) * z * (0.5 + 0.5 * Math.sqrt(b)); g.fillStyle = hue(x, Math.min(1, 1.3 * b)); g.beginPath(); g.arc(...at(x), r, 0, 7); g.fill(); }
    },
  };
}
