// app.js: the page. Each frame: shapes + paint -> scene buffers (compute), HRC (hrc.js), then a display pass that
// redraws the shapes at screen resolution and lights them with the fluence, bilinearly sampled.
import { HRC } from "./hrc.js";
import { SCENES, PAINT_N, encodeShapes, initialPaint } from "./scenes.js";

const BUILD = "2026-12-20-b";   // keep equal to build.json
const relay = window.Relay?.start?.({ page: "reciprocal-hrc-wgsl", build: BUILD }) ?? null;
const log = (m, a) => { try { relay?.log?.(m, a); } catch {} };
fetch("build.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (b?.build && b.build !== BUILD) location.reload();
}).catch(() => {});

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const STILL = qs.get("still") === "1";
const OFFSCREEN = STILL || qs.get("offscreen") === "1";   // tests: the loop draws to a texture, not the canvas

const MATERIAL = /* wgsl */ `
const PI = 3.14159265;
struct U { N: f32, res: f32, nShapes: f32, exposure: f32, bgE: vec4f, bgS: vec4f, albedo: f32, PN: f32, t: f32, pad: f32 }
struct Shape { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> shapes: array<Shape>;
@group(0) @binding(2) var<storage, read> paintE: array<vec4f>;
@group(0) @binding(3) var<storage, read> paintS: array<vec4f>;

fn rot2(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x + s * p.y, -s * p.x + c * p.y); }
fn sdBox(p: vec2f, b: vec2f, r: f32) -> f32 { let q = abs(p) - b + vec2f(r); return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r; }
fn sdSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0); return length(pa - ba * h); }
fn rayDist(p: vec2f, a: f32) -> f32 { let d = vec2f(cos(a), sin(a)); return length(p - d * max(dot(p, d), 0.0)); }
fn inArc(p: vec2f, a0: f32, span: f32) -> bool { let x = atan2(p.y, p.x) - a0; return x - 2.0 * PI * floor(x / (2.0 * PI)) <= span; }
fn sdStar(p0: vec2f, r: f32, n: f32, m: f32) -> f32 {
  let an = PI / n; let en = PI / m;
  let acs = vec2f(cos(an), sin(an)); let ecs = vec2f(cos(en), sin(en));
  let a = atan2(p0.x, p0.y); let bn = a - 2.0 * an * floor(a / (2.0 * an)) - an;
  var p = length(p0) * vec2f(cos(bn), abs(sin(bn)));
  p -= r * acs;
  p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);
  return length(p) * sign(p.x);
}
fn sdShape(s: Shape, pw: vec2f) -> f32 {
  let p = rot2(pw - s.b.xy, s.a.z);
  switch (i32(s.a.x)) {
    case 0: { return length(p) - s.b.z; }
    case 1: { return sdBox(p, s.b.zw, s.c.w); }
    case 2: {
      if (s.d.w <= 0.0 || inArc(p, s.c.w, s.d.w)) { return abs(length(p) - s.b.z) - s.b.w; }
      let e0 = s.b.z * vec2f(cos(s.c.w), sin(s.c.w)); let e1 = s.b.z * vec2f(cos(s.c.w + s.d.w), sin(s.c.w + s.d.w));
      return min(length(p - e0), length(p - e1)) - s.b.w;
    }
    case 3: { return sdSeg(pw, s.b.xy, s.b.zw) - s.c.w; }
    case 4: {
      let ringd = abs(length(p) - 0.5 * (s.b.z + s.b.w)) - 0.5 * (s.b.w - s.b.z);
      let ed = min(rayDist(p, s.c.w), rayDist(p, s.c.w + s.d.w));
      return max(ringd, select(ed, -ed, inArc(p, s.c.w, s.d.w)));
    }
    case 5: { return sdStar(p, s.b.z, s.c.w, s.d.w); }
    default: { return 1e9; }
  }
}
struct Mat { e: vec3f, T: vec3f, edge: f32 }
fn toT(sig: vec3f) -> vec3f { return exp(-sig * (0.5 / u.N)); }   // one half-pixel of the HRC grid
fn material(p: vec2f, aa: f32) -> Mat {
  var e = u.bgE.xyz; var T = toT(u.bgS.xyz); var edge = 1e9;
  for (var i = 0; i < i32(u.nShapes); i++) {
    let s = shapes[i];
    let d = sdShape(s, p);
    let bl = i32(s.a.y);
    let glass = s.d.x + s.d.y + s.d.z > 0.0 && min(s.d.x, min(s.d.y, s.d.z)) < 1e8;
    if (glass) { edge = min(edge, abs(d)); }
    let cov = clamp(0.5 - d / aa, 0.0, 1.0);
    if (cov <= 0.0) { continue; }
    if (bl == 0) { e = mix(e, s.c.xyz, cov); T = mix(T, toT(s.d.xyz), cov); }
    else if (bl == 1) { e += cov * s.c.xyz * (256.0 / u.N); }
    else if (bl == 2) { e += cov * s.c.xyz; T *= mix(vec3f(1.0), toT(s.d.xyz), cov); }
    else if (bl == 4) { e += cov * s.c.xyz * (0.5 / u.N); }   // glow: emission per half-cell, transparent
    else { e = mix(e, u.bgE.xyz, cov); T = mix(T, toT(u.bgS.xyz), cov); }
  }
  let q = clamp(vec2i(floor(p * u.PN)), vec2i(0), vec2i(i32(u.PN) - 1));
  let k = q.y * i32(u.PN) + q.x;
  let pe = paintE[k];
  if (pe.w > 0.0) { e = mix(e, pe.xyz, pe.w); T = mix(T, toT(paintS[k].xyz), pe.w); }
  return Mat(e, T, edge / aa);
}
`;

const SCENE = MATERIAL + /* wgsl */ `
@group(0) @binding(4) var<storage, read_write> emis: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> trans: array<vec4f>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let N = u32(u.N);
  if (id.x >= N || id.y >= N) { return; }
  let m = material((vec2f(id.xy) + 0.5) / u.N, 1.0 / u.N);
  let k = id.y * N + id.x;
  emis[k] = vec4f(m.e, 0.0);
  trans[k] = vec4f(m.T, 0.0);
}
`;

const DISPLAY = MATERIAL + /* wgsl */ `
@group(0) @binding(4) var<storage, read> grad: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn G(x: i32, y: i32) -> vec3f { let n = i32(u.N); return grad[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)].xyz; }
fn aces1(x: f32) -> f32 { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
// tone-map the brightest channel and scale the others with it, so a red lamp stays red; only very bright
// cores drift toward white
fn tonemap(x: vec3f) -> vec3f {
  let L = max(x.x, max(x.y, x.z));
  if (L <= 1e-6) { return vec3f(0.0); }
  let t = aces1(L);
  return mix(x * (t / L), vec3f(t), 0.55 * smoothstep(2.0, 16.0, L));
}
fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy / u.res;
  let m = material(p, 1.0 / u.res);
  let g = p * u.N - 0.5; let g0 = floor(g); let f = g - g0; let i = vec2i(g0);
  let fl = mix(mix(G(i.x, i.y), G(i.x + 1, i.y), f.x), mix(G(i.x, i.y + 1), G(i.x + 1, i.y + 1), f.x), f.y);
  let rad = max(fl, vec3f(0.0)) / (2.0 * PI);       // mean incoming radiance
  let op = 1.0 - m.T;
  var col = op * (m.e + u.albedo * rad) + (1.0 - op) * rad;
  // glass: tint by what 0.03 scene units of it pass, so its outline and colour read
  let glassy = op.x + op.y + op.z > 0.0 && max(op.x, max(op.y, op.z)) < 0.99;
  if (glassy) { col *= mix(vec3f(1.0), pow(max(m.T, vec3f(1e-6)), vec3f(0.06 * u.N)), 0.6); }
  col = srgb(tonemap(col * u.exposure));
  let rim = 1.0 - smoothstep(0.0, 1.6, m.edge);        // glass outline, about a pixel wide
  col = mix(col, min(col * 1.35 + vec3f(0.05), vec3f(1.0)), 0.7 * rim);
  col += (op - m.e * 0.0) * 0.07 * (1.0 - col) * select(1.0, 0.0, max(m.e.x, max(m.e.y, m.e.z)) > 0.0);   // walls: a dim slate, so they read on black
  col += (hash(pos.xy) - 0.5) / 255.0;
  return vec4f(col, 1.0);
}
`;

const state = {
  N: +(qs.get("N") || (/iPhone|iPad|Android/.test(navigator.userAgent) ? 256 : 512)),   // 228 MB at 512, 53 MB at 256 mode: qs.get("mode") === "ref" ? 0 : 1,
  scene: Math.max(0, SCENES.findIndex((s) => s.id === qs.get("scene"))),
  t: +(qs.get("t") || 0), playing: !STILL, exposure: null,
  tool: "move", color: [1, 0.85, 0.6], brush: 0.012, hero: null, dragging: false, last: null,
};
const pe = new Float32Array(PAINT_N * PAINT_N * 4), ps = new Float32Array(PAINT_N * PAINT_N * 4);
let offTex = null, device, ctx = null, format, hrc, bufs = {}, pipes = {}, groups = {}, paintDirty = [0, PAINT_N], frameMs = 0, busy = false;

async function init() {
  if (!navigator.gpu) throw new Error("This browser has no WebGPU. Try a recent Chrome, Edge or Safari.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("No WebGPU adapter.");
  device = await adapter.requestDevice();
  device.lost.then((i) => { showError("GPU device lost: " + i.message); log("device lost", { message: i.message }); });
  const info = adapter.info || {};
  log("adapter", { vendor: info.vendor, architecture: info.architecture, N: state.N });
  const canvas = $("view");
  format = navigator.gpu.getPreferredCanvasFormat();
  if (!OFFSCREEN) {   // headless Chromium here loses the device on the first canvas present: tests render offscreen
    ctx = canvas.getContext("webgpu");
    ctx.configure({ device, format, alphaMode: "opaque" });
  }
  const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
  bufs.uni = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  bufs.shapes = device.createBuffer({ size: 512 * 64, usage: S });
  bufs.pe = device.createBuffer({ size: pe.byteLength, usage: S });
  bufs.ps = device.createBuffer({ size: ps.byteLength, usage: S });
  const mod = (code) => device.createShaderModule({ code });
  const entries = (n, last) => {
    const e = [{ binding: 0, visibility: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } }];
    for (let b = 1; b <= 3; b++) e.push({ binding: b, visibility: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } });
    for (let b = 4; b < 4 + n; b++) e.push({ binding: b, visibility: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT, buffer: { type: last } });
    return device.createBindGroupLayout({ entries: e });
  };
  pipes.sceneL = entries(2, "storage");
  pipes.dispL = entries(1, "read-only-storage");
  pipes.scene = device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [pipes.sceneL] }), compute: { module: mod(SCENE), entryPoint: "main" } });
  const dmod = mod(DISPLAY);
  pipes.disp = {};
  pipes.dispFor = (fmt) => pipes.disp[fmt] ||= device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [pipes.dispL] }),
    vertex: { module: dmod, entryPoint: "vs" },
    fragment: { module: dmod, entryPoint: "fs", targets: [{ format: fmt }] },
    primitive: { topology: "triangle-list" },
  });
  makeEngine();
  loadScene(state.scene, false);
}

function makeEngine() {
  hrc?.destroy();
  hrc = new HRC(device, state.N, { mode: state.mode });
  const base = [bufs.uni, bufs.shapes, bufs.pe, bufs.ps];
  const bg = (layout, extra) => device.createBindGroup({ layout, entries: [...base, ...extra].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
  groups.scene = bg(pipes.sceneL, [hrc.emis, hrc.trans]);
  groups.disp = bg(pipes.dispL, [hrc.grad]);
  $("mem").textContent = `${(hrc.bytes / 2 ** 20).toFixed(0)} MB of GPU memory`;
  log("engine", { N: state.N, mode: state.mode, mb: Math.round(hrc.bytes / 2 ** 20) });
}

function loadScene(i, keepT = true) {
  state.scene = i; state.hero = null;
  const sc = SCENES[i];
  if (!keepT) state.t = state.t || 0;
  state.exposure = state.exposure ?? sc.exposure;
  $("exposure").value = state.exposure = +(qs.get("exp") || 0) * sc.exposure || sc.exposure;   // ?exp= scales it (tuning)
  initialPaint(sc.paint, pe, ps); paintDirty = [0, PAINT_N];
  $("blurb").textContent = sc.blurb;
  document.querySelectorAll("#scenes button").forEach((b, k) => b.classList.toggle("on", k === i));
  const url = new URL(location.href); url.searchParams.set("scene", sc.id); history.replaceState(null, "", url);
  log("scene", { id: sc.id });
}

function resize() {
  const c = $("view"), r = c.getBoundingClientRect();
  const px = Math.round(Math.min(2048, (+qs.get("res")) || r.width * Math.min(devicePixelRatio, 2)));
  if (c.width !== px) { c.width = c.height = px; }
}

// target: { view, fmt, px } of an offscreen texture, or the canvas when omitted
function frame(target) {
  if (!target) {
    resize();
    const px = $("view").width;
    if (ctx) target = { view: ctx.getCurrentTexture().createView(), fmt: format, px };
    else {
      if (!offTex || offTex.width !== px) { offTex?.destroy(); offTex = device.createTexture({ size: [px, px], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT }); }
      target = { view: offTex.createView(), fmt: "rgba8unorm", px };
    }
  }
  const sc = SCENES[state.scene];
  const { data, count } = encodeShapes(sc.shapes(state.t, state.hero));
  device.queue.writeBuffer(bufs.shapes, 0, data);
  const u = new Float32Array(16);
  u.set([state.N, target.px, count, state.exposure, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, PAINT_N, state.t, 0]);
  device.queue.writeBuffer(bufs.uni, 0, u);
  if (paintDirty) {
    const [y0, y1] = paintDirty, o = y0 * PAINT_N * 4, n = (y1 - y0) * PAINT_N * 4;
    device.queue.writeBuffer(bufs.pe, o * 4, pe, o, n);
    device.queue.writeBuffer(bufs.ps, o * 4, ps, o, n);
    paintDirty = null;
  }
  const enc = device.createCommandEncoder();
  const cp = enc.beginComputePass();
  cp.setPipeline(pipes.scene); cp.setBindGroup(0, groups.scene);
  cp.dispatchWorkgroups(Math.ceil(state.N / 8), Math.ceil(state.N / 8));
  cp.end();
  hrc.encode(enc);
  const rp = enc.beginRenderPass({ colorAttachments: [{ view: target.view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }] });
  rp.setPipeline(pipes.dispFor(target.fmt)); rp.setBindGroup(0, groups.disp); rp.draw(3); rp.end();
  device.queue.submit([enc.finish()]);
  return device.queue.onSubmittedWorkDone();
}

let lastT = performance.now(), frames = 0;
async function loop() {
  const now = performance.now();
  if (state.playing && SCENES[state.scene].animated) state.t += Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (!busy) {
    busy = true;
    const t0 = performance.now();
    frame().then(() => {
      frameMs = 0.9 * frameMs + 0.1 * (performance.now() - t0); busy = false;
      if (++frames % 30 === 0) $("ms").textContent = `${frameMs.toFixed(1)} ms a frame`;
      if (frames === 60) log("timing", { N: state.N, mode: state.mode, ms: +frameMs.toFixed(2), scene: SCENES[state.scene].id });
    });
  }
  requestAnimationFrame(loop);
}

// the current frame drawn offscreen at px x px and read back into a 2D canvas (Save PNG, and headless stills)
async function snapshot(px) {
  const tex = device.createTexture({ size: [px, px], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  await frame({ view: tex.createView(), fmt: "rgba8unorm", px });
  const row = Math.ceil((px * 4) / 256) * 256;
  const buf = device.createBuffer({ size: row * px, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [px, px]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(buf.getMappedRange()), img = new ImageData(px, px);
  for (let y = 0; y < px; y++) img.data.set(src.subarray(y * row, y * row + px * 4), y * px * 4);
  buf.unmap(); buf.destroy(); tex.destroy();
  const c = document.createElement("canvas"); c.width = c.height = px;
  c.getContext("2d").putImageData(img, 0, 0);
  return c;
}

// ------------------------------------------------------------------------------------------------ painting

function stamp(x, y) {
  const r = state.brush * PAINT_N, cx = x * PAINT_N, cy = y * PAINT_N;
  const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(PAINT_N, Math.ceil(cy + r + 1));
  const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(PAINT_N, Math.ceil(cx + r + 1));
  const tool = state.tool, c = state.color;
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
    const cov = Math.max(0, Math.min(1, r + 0.5 - d));
    if (cov <= 0) continue;
    const k = (py * PAINT_N + px) * 4;
    let e = [0, 0, 0], s = [1e9, 1e9, 1e9];
    if (tool === "light") e = c.map((v) => v * 50);
    else if (tool === "glass") s = c.map((v) => -Math.log(Math.max(0.05, v)) / 0.04);
    else if (tool === "erase") s = [0, 0, 0];
    const a = Math.max(pe[k + 3], cov);
    const w = cov >= pe[k + 3] ? 1 : cov;
    for (let j = 0; j < 3; j++) { pe[k + j] = pe[k + j] * (1 - w) + e[j] * w; ps[k + j] = ps[k + j] * (1 - w) + s[j] * w; }
    pe[k + 3] = a;
  }
  paintDirty = paintDirty ? [Math.min(paintDirty[0], y0), Math.max(paintDirty[1], y1)] : [y0, y1];
}

function pointer(ev) {
  const r = $("view").getBoundingClientRect();
  return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
}
function onDown(ev) {
  ev.preventDefault(); $("view").setPointerCapture(ev.pointerId);
  state.dragging = true; state.last = pointer(ev); onMove(ev);
}
function onMove(ev) {
  if (!state.dragging) return;
  const p = pointer(ev);
  if (state.tool === "move") { state.hero = p; }
  else {
    const a = state.last || p, steps = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / (state.brush * 0.5)));
    for (let i = 1; i <= steps; i++) stamp(a.x + ((p.x - a.x) * i) / steps, a.y + ((p.y - a.y) * i) / steps);
  }
  state.last = p;
}
function onUp() { state.dragging = false; state.last = null; }

// ------------------------------------------------------------------------------------------------ UI

function showError(msg) { $("error").textContent = msg; $("error").hidden = false; }

function buildUI() {
  const sc = $("scenes");
  SCENES.forEach((s, i) => {
    const b = document.createElement("button"); b.textContent = s.name;
    b.onclick = () => loadScene(i); sc.appendChild(b);
  });
  document.querySelectorAll("#tools button").forEach((b) => b.onclick = () => {
    state.tool = b.dataset.tool;
    document.querySelectorAll("#tools button").forEach((x) => x.classList.toggle("on", x === b));
  });
  const sw = $("swatches");
  [[1, 0.85, 0.6], [1, 0.2, 0.15], [1, 0.7, 0.1], [0.2, 1, 0.3], [0.2, 0.5, 1], [0.8, 0.3, 1], [1, 1, 1]].forEach((c, i) => {
    const b = document.createElement("button");
    b.style.background = `rgb(${c.map((v) => Math.round(255 * Math.pow(v, 1 / 2.2))).join(",")})`;
    b.title = "colour for lamps and glass";
    b.onclick = () => { state.color = c; sw.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); };
    if (i === 0) b.classList.add("on");
    sw.appendChild(b);
  });
  $("brush").oninput = (e) => { state.brush = +e.target.value; };
  $("exposure").oninput = (e) => { state.exposure = +e.target.value; };
  $("play").onclick = () => { state.playing = !state.playing; $("play").textContent = state.playing ? "Pause" : "Play"; };
  $("save").onclick = async () => {
    const c = await snapshot(Math.min(2048, Math.max(1024, $("view").width)));
    const a = document.createElement("a"); a.download = `light-${SCENES[state.scene].id}.png`; a.href = c.toDataURL("image/png"); a.click();
    log("saved png", { scene: SCENES[state.scene].id });
  };
  $("clear").onclick = () => { initialPaint(SCENES[state.scene].paint, pe, ps); paintDirty = [0, PAINT_N]; state.hero = null; };
  $("res").value = String(state.N);
  $("res").onchange = (e) => { state.N = +e.target.value; makeEngine(); };
  $("method").value = String(state.mode);
  $("method").onchange = (e) => { state.mode = +e.target.value; makeEngine(); };
  const v = $("view");
  v.addEventListener("pointerdown", onDown); v.addEventListener("pointermove", onMove);
  v.addEventListener("pointerup", onUp); v.addEventListener("pointercancel", onUp);
}

buildUI();
window.__snap = async (px = 512) => (await snapshot(px)).toDataURL("image/png");
window.__stats = () => ({ frames, frameMs, t: state.t, tool: state.tool, hero: state.hero, N: state.N });
try {
  await init();
  if (STILL) {
    // one frame for screenshots: ?still=1&scene=rose&t=3&N=512&res=1024, drawn into the page as a 2D canvas
    const c = await snapshot(+(qs.get("res") || 768));
    c.id = "still"; c.style.width = "100%"; $("view").replaceWith(c);
    window.__png = c.toDataURL("image/png");
    window.__ready = true;
  } else {
    requestAnimationFrame(loop);
  }
} catch (err) {
  showError(String(err.message || err));
  log("init failed", { error: String(err.stack || err) });
  window.__ready = "error";
}
