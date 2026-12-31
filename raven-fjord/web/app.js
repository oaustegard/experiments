// A raven takes off over a fjord. Every pixel is computed on the graphics card by the WGSL in shaders-land.js and
// shaders-bird.js; this file starts the passes in order, keeps the clock and listens to the buttons.
import * as A from "./shaders-land.js";
import * as B from "./shaders-bird.js";
import * as R from "./shaders-rain.js";
import * as I from "./shaders-ice.js";

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), log = (m, d) => window.relay.log(m, d);
const canvas = $("view"), TEST = Q.has("offscreen");      // ?offscreen draws to a texture and copies it out, for headless checks
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const FOV = Math.tan(24 * Math.PI / 180), EYE = [-.30, .46, -1.62], SUN_AZ = -13, END = 14;
let dev, queue, res = {}, pipes = {}, parts, size = null, light = 0;
const state = { flight: 0, flying: false, gone: false, rate: 1, idle: 0, time: 0, fade: 1, sun: 7.5, tiles: 200, cursor: 0, frame: 0, sub: 4, yaw: 0, tip: 0, toYaw: 0, toTip: 0 };
const PIVOT = [0, .2, 0], REACH = { yaw: .38, up: .16, down: -.2 };      // looking around circles the raven, up to these angles

function fail(text, detail) { $("wait").hidden = true; $("fail").hidden = false; $("fail-text").textContent = text; document.body.classList.add("failed"); log("fail", { text, detail: String(detail || "") }); }

// ---- resources by name: how WGSL declares each, and what the pipeline layout says about it
const U = GPUShaderStage, F = { sampleType: "float" }, UF = { sampleType: "unfilterable-float" };
const ro = t => [`var<storage, read> $: ${t}`, { buffer: { type: "read-only-storage" } }], rw = t => [`var<storage, read_write> $: ${t}`, { buffer: { type: "storage" } }];
const tex = [`var $: texture_2d<f32>`, { texture: F }], raw = [`var $: texture_2d<f32>`, { texture: UF }], out = [`var $: texture_storage_2d<rgba16float, write>`, { storageTexture: { access: "write-only", format: "rgba16float" } }], outR = [`var $: texture_storage_2d<r32float, write>`, { storageTexture: { access: "write-only", format: "r32float" } }];
const KINDS = {
  G: [`var<uniform> $: Globals`, { buffer: { type: "uniform" } }], K: [`var<uniform> $: Step`, { buffer: { type: "uniform", hasDynamicOffset: true } }],
  L: ro("Light"), LW: rw("Light"), HR: ro("array<f32>"), HW: rw("array<f32>"), dh: rw("array<atomic<i32>>"), BR: ro("array<f32>"), BW: rw("array<f32>"), RR: ro("array<f32>"), RW: rw("array<f32>"),
  acc: rw("array<vec4f>"), accR: ro("array<vec4f>"), VR: ro("array<vec4f>"), rockW: rw("array<vec4f>"), VW: rw("array<Vx>"), RESTR: ro("array<Vx>"), RESTW: rw("array<Vx>"), roots: ro("array<vec4f>"), foldR: ro("array<vec4f>"), FOLDW: rw("array<vec4f>"),
  poses: ro("array<Pose>"), PW: rw("array<Pose>"), skyOut: out, irrOut: out, terrOut: out, skyT: tex, irrT: tex, terrT: tex, src: tex, b2: tex, b4: tex, b6: tex, birdT: raw, rockA: raw, rockS: raw, rockD: raw, heightT: raw,
  openW: rw("array<f32>"), openR: ro("array<f32>"), shadeW: rw("array<f32>"), shadeR: ro("array<f32>"), seeW: rw("array<vec2u>"), seeR: ro("array<vec2u>"), draftOut: out, draftT: tex, oldAxes: ro("array<vec4f>"), accW: rw("array<vec4f>"), now: raw, was: raw, iceR: ro("array<vec4f>"), iceW: rw("array<vec4f>"), flowR: ro("array<vec4f>"), flowW: rw("array<vec4f>"), fallR: ro("array<f32>"), fallW: rw("array<f32>"), wideR: ro("array<vec4f>"), wideW: rw("array<vec4f>"), nowOut: outR, wasOut: outR, drops: ro("array<vec2f>"), dropsW: rw("array<vec2f>"),
  sunMap: [`var $: texture_depth_2d`, { texture: { sampleType: "depth" } }], lin: [`var $: sampler`, { sampler: { type: "filtering" } }], pt: [`var $: sampler`, { sampler: { type: "non-filtering" } }], cmp: [`var $: sampler_comparison`, { sampler: { type: "comparison" } }],
};
const ALIAS = { accR: "acc", rockW: "VW" };     // same name in the shader, different access
async function pipe(name, code, uses, make) {
  const vis = make.compute ? U.COMPUTE : U.VERTEX | U.FRAGMENT;
  const head = uses.map((u, i) => `@group(0) @binding(${i}) ${KINDS[u][0].replace("$", ALIAS[u] || u)};`).join("\n");
  const module = dev.createShaderModule({ code: head + "\n" + code.join("\n"), label: name });
  const info = await module.getCompilationInfo(), bad = info.messages.filter(m => m.type === "error");
  if (bad.length) { const lines = (head + "\n" + code.join("\n")).split("\n"); throw new Error(name + ": " + bad.slice(0, 4).map(m => `${m.message} | ${(lines[m.lineNum - 1] || "").slice(Math.max(0, m.linePos - 40), m.linePos + 60)}`).join(" || ")); }
  const bgl = dev.createBindGroupLayout({ label: name, entries: uses.map((u, i) => ({ binding: i, visibility: vis, ...KINDS[u][1] })) });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [bgl] }), p = { bgl, uses, name, dyn: uses.includes("K") };
  if (make.compute) for (const e of make.compute) p[e] = await dev.createComputePipelineAsync({ label: name + "." + e, layout, compute: { module, entryPoint: e } });
  else p.draw = await dev.createRenderPipelineAsync({ label: name, layout, vertex: { module, entryPoint: "vs", buffers: make.buffers || [] }, fragment: make.targets ? { module, entryPoint: "fs", targets: make.targets } : undefined, primitive: { topology: "triangle-list" }, depthStencil: make.depth, multisample: { count: make.samples || 1 } });
  pipes[name] = p;
}
// where each name's data lives; entries can be overridden per use
function bind(name, over = {}) {
  const p = pipes[name], from = u => over[u] || ({ G: res.globals, K: res.steps, L: res.light, LW: res.light, HR: res.height, HW: res.height, BR: res.blur, BW: res.blur, RR: res.rockH, RW: res.rockH, accR: res.acc, VR: res.rockV, rockW: res.rockV, VW: res.verts, RESTR: res.rest, RESTW: res.rest, foldR: res.fold, FOLDW: res.fold, PW: res.poses, skyOut: res.skyT, irrOut: res.irrT, terrOut: res.terrT, openW: res.open, openR: res.open, seeW: res.see, seeR: res.see, draftOut: res.draftT, dropsW: res.drops, accW: res.acc })[u] || res[u];
  return dev.createBindGroup({ layout: p.bgl, entries: p.uses.map((u, i) => { const r = from(u); if (!r) throw new Error(`${name}: nothing bound for ${u}`); return { binding: i, resource: r instanceof GPUBuffer ? (u === "K" ? { buffer: r, size: 16 } : { buffer: r }) : r instanceof GPUTexture ? r.createView() : r }; }) });
}

// ---- small numbers handed to a pass: one 16-byte record per dispatch
let slot = 0; const SLOTS = 2048, stepData = new ArrayBuffer(SLOTS * 256);
function step(i, a = 0) { const o = slot++ % SLOTS; new Uint32Array(stepData, o * 256, 2).set([i, 0]); new Float32Array(stepData, o * 256 + 8, 2).set([a, 0]); queue.writeBuffer(res.steps, o * 256, stepData, o * 256, 16); return o * 256; }
function run(enc, name, entry, group, n, i = 0, a = 0) { const p = enc.beginComputePass(), q = pipes[name]; p.setPipeline(q[entry]); p.setBindGroup(0, group, q.dyn ? [step(i, a)] : []); p.dispatchWorkgroups(...n); p.end(); }
const go = async f => { const e = dev.createCommandEncoder(); f(e); queue.submit([e.finish()]); await queue.onSubmittedWorkDone(); };

const buffer = (bytes, usage = 0) => dev.createBuffer({ size: Math.ceil(bytes / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | usage });
const TU = GPUTextureUsage;
const texture = (w, h, format, usage, more) => dev.createTexture({ size: [w, h], format, usage, ...more });

async function build() {
  const adapter = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw Object.assign(new Error("no adapter"), { plain: "This page needs WebGPU, which this browser does not offer here. Current Chrome, Edge and Safari have it." });
  dev = await adapter.requestDevice(); queue = dev.queue;
  log("adapter", { vendor: adapter.info?.vendor, arch: adapter.info?.architecture, dpr: devicePixelRatio, w: innerWidth, h: innerHeight });
  dev.lost.then(i => { if (i.reason !== "destroyed") fail("The graphics card stopped this page. Reloading usually brings it back.", i.message); });
  dev.addEventListener("uncapturederror", e => { console.error(e.error.message); log("gpu error", { m: e.error.message.slice(0, 600) }); });

  const roots = B.roots(); parts = B.layout(roots.length / 4); $("feathers").textContent = (parts.body.count + parts.wing.count + parts.tail.count + parts.thigh.count).toLocaleString("en"); log("raven", { feathers: roots.length / 4, points: parts.total, triangles: parts.index.length / 3 });
  res.globals = dev.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); res.steps = dev.createBuffer({ size: SLOTS * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  res.light = buffer(32); res.oldAxes = buffer(48); res.height = buffer(A.GX * A.GZ * 4); res.dh = buffer(A.GX * A.GZ * 4); res.blur = buffer(A.GX * A.GZ / 4); res.rockH = buffer(A.RN * A.RN * 4); res.rockV = buffer(A.RN * A.RN * 32); res.see = buffer(A.RN * A.RN * 8); res.open = buffer(A.TX * A.TZ * 4); res.shade = [0, 1].map(() => buffer(A.TX * A.TZ * 4));
  res.roots = buffer(roots.byteLength); queue.writeBuffer(res.roots, 0, roots); res.rest = buffer(parts.rest * 32); res.fold = buffer(170 * 14 * 16); res.poses = buffer(16 * 64); res.verts = buffer(parts.total * 32, GPUBufferUsage.VERTEX);
  res.index = dev.createBuffer({ size: parts.index.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); queue.writeBuffer(res.index, 0, parts.index);
  const ST = TU.STORAGE_BINDING | TU.TEXTURE_BINDING; res.skyT = texture(512, 256, "rgba16float", ST); res.irrT = texture(64, 32, "rgba16float", ST); res.terrT = texture(A.TX, A.TZ, "rgba16float", ST); res.heightT = texture(A.GX, A.GZ, "r32float", TU.TEXTURE_BINDING | TU.COPY_DST);
  res.sunMap = texture(2048, 2048, "depth32float", TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  const linear = { magFilter: "linear", minFilter: "linear" }; res.lin = dev.createSampler({ ...linear, addressModeU: "repeat" }); res.edge = dev.createSampler(linear); res.pt = dev.createSampler(); res.cmp = dev.createSampler({ ...linear, compare: "less" });

  const H = "rgba16float", over = { color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "zero", dstFactor: "one" } }, add = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } }, vb = [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x4" }] }];
  const depth = { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" }, M = A.math, N = A.noise; res.format = TEST ? "rgba8unorm" : navigator.gpu.getPreferredCanvasFormat();
  const c = (...e) => ({ compute: e }), sky = [M, A.skyUse], P = parts;
  await Promise.all([
    pipe("sky", [M, A.scatter, A.skyPass], ["G", "skyOut"], c("main")), pipe("light", [M, A.scatter, A.lightPass], ["G", "LW", "skyT", "lin"], c("main")), pipe("irr", [...sky, A.irrPass], ["G", "L", "skyT", "lin", "irrOut"], c("main")),
    pipe("base", [M, N, A.basePass], ["HW"], c("main")), pipe("coarse", [I.coarsePass], ["HR", "iceW"], c("main")), pipe("flow", [I.flowPass], ["iceR", "flowW", "fallW"], c("main")), pipe("grind", [M, I.grindPass], ["K", "iceW", "flowR", "fallR"], c("main")), pipe("widen", [I.widenPass], ["iceR", "wideW"], c("main")), pipe("show", [I.showPass], ["HR", "wideR", "nowOut", "wasOut"], c("main")), pipe("bare", [I.barePass], ["HR", "wideR", "HW"], c("main")),
    pipe("erode", [M, A.erodePass], ["K", "HR", "dh"], c("main")), pipe("settle", [M, A.settlePass], ["HW", "dh"], c("main")), pipe("smooth", [M, A.smoothPass], ["HR", "BW"], c("main")), pipe("open", [M, A.openPass], ["HR", "BR", "openW"], c("main")), pipe("near", [M, A.nearPass], ["G", "HR", "shadeW"], c("main")), pipe("far", [M, A.farPass], ["G", "K", "shadeR", "shadeW"], c("main")), pipe("pack", [A.packPass], ["openR", "shadeR", "terrOut"], c("main")),
    pipe("land", [M, N, A.scatter, A.skyUse, A.landPass, A.tilePass], ["G", "L", "heightT", "terrT", "skyT", "lin", "pt", "acc"], c("main")), pipe("draft", [M, N, A.scatter, A.skyUse, A.landPass, A.draftPass], ["G", "L", "heightT", "terrT", "skyT", "lin", "pt", "draftOut"], c("main")),
    pipe("turn", [M, A.turnPass], ["G", "accR", "accW", "oldAxes"], c("main")), pipe("trace", [M, R.heights, R.tracePass], ["K", "now", "pt", "dropsW"], c("main")), pipe("relief", [M, N, A.skyUse, A.full, R.heights, R.reliefDraw], ["G", "L", "skyT", "lin", "pt", "now", "was"], { targets: [{ format: H, blend: over }], depth: { ...depth, depthCompare: "always" } }),
    pipe("drops", [M, R.heights, R.dropDraw], ["G", "K", "L", "drops", "now", "pt"], { targets: [{ format: H, blend: over }], depth: { ...depth, depthWriteEnabled: false } }),
    pipe("rock", [M, N, A.rockShape, A.rockPass], ["RW"], c("main")), pipe("rockSee", [M, N, A.rockShape, A.rockRead, A.rockSeePass], ["G", "K", "RR", "seeW"], c("main")), pipe("rockLight", [...sky, N, A.rockShape, A.rockRead, A.rockLightPass], ["G", "L", "RR", "seeR", "rockW", "skyT", "lin"], c("main")),
    pipe("rockDraw", [M, N, A.project, A.rockRead, A.rockDraw], ["G", "L", "RR", "VR"], { targets: [{ format: H }, { format: H }, { format: "r32float" }], depth }),
    pipe("rest", [M, B.shape, B.restPass(P)], ["roots", "RESTW", "FOLDW"], c("body", "hull", "head", "fold")), pipe("fly", [M, B.shape, B.flyPass], ["G", "PW"], c("main")), pipe("pose", [M, B.shape, B.posePass(P)], ["K", "poses", "RESTR", "foldR", "VW"], c("body", "wing", "armTail", "legs")),
    pipe("shadow", [M, B.shape, B.sunUse, B.shadowDraw], ["G", "K", "poses"], { buffers: vb, depth: { ...depth, depthBiasSlopeScale: 1 } }),
    pipe("bird", [M, B.shape, B.sunUse, B.shadowUse, A.skyUse, A.project, A.rockRead, B.birdDraw], ["G", "K", "L", "poses", "RR", "rockA", "rockD", "skyT", "irrT", "lin", "sunMap", "cmp"], { buffers: vb, targets: [{ format: H }], depth, samples: 4 }),
    pipe("add", [M, A.full, A.addDraw], ["K", "src"], { targets: [{ format: H, blend: add }] }),
    pipe("compose", [M, B.shape, B.sunUse, B.shadowUse, A.full, A.composeDraw], ["G", "accR", "rockA", "rockS", "rockD", "birdT", "poses", "sunMap", "cmp", "draftT", "lin"], { targets: [{ format: H }] }),
    pipe("down", [A.full, A.downDraw], ["src", "lin"], { targets: [{ format: H }] }), pipe("tone", [M, A.full, A.toneDraw], ["src", "lin", "b2", "b4", "b6"], { targets: [{ format: res.format }] }),
  ]);
}

// ---- things that depend on the size of the window
function resize() {
  const r = canvas.getBoundingClientRect(), touch = matchMedia("(pointer: coarse)").matches, cap = (touch ? .62 : 1.25) * 1e6; let w = r.width * devicePixelRatio, h = r.height * devicePixelRatio; const k = Math.min(1, Math.sqrt(cap / (w * h)));
  if (Q.has("size")) [w, h] = Q.get("size").split("x").map(Number); else { w = Math.max(64, Math.round(w * k)); h = Math.max(64, Math.round(h * k)); }
  if (size && size.w === w && size.h === h) return false;
  for (const o of size?.own || []) o.destroy(); const own = [], T = (...a) => { const t = texture(...a); own.push(t); return t; }, RT = TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, H = "rgba16float";
  const tw = Math.ceil(w / 8), n = tw * Math.ceil(h / 8); let st = Math.round(n * .618) | 1; const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(st, n) !== 1) st += 2;
  size = { w, h, own, tw, n, st: st * n > 4e9 ? 1 : st, bloom: [], th: Math.max(FOV, .40 * h / w), turn: .13 * Math.min(1, Math.max(0, 1.5 - w / h)) }; canvas.width = w; canvas.height = h;
  res.acc = buffer(w * h * 16); res.acc2 = buffer(w * h * 16); own.push(res.acc, res.acc2);
  res.rockA = T(w * 2, h * 2, H, RT); res.rockS = T(w * 2, h * 2, H, RT); res.rockD = T(w * 2, h * 2, "r32float", RT); size.rockZ = T(w * 2, h * 2, "depth32float", TU.RENDER_ATTACHMENT);
  size.ms = T(w, h, H, TU.RENDER_ATTACHMENT, { sampleCount: 4 }); size.z = T(w, h, "depth32float", TU.RENDER_ATTACHMENT, { sampleCount: 4 }); size.one = T(w, h, H, RT); res.birdT = T(w, h, H, RT); size.scene = T(w, h, H, RT);
  let bw = w, bh = h; for (let i = 0; i < 6; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); size.bloom.push(T(bw, bh, H, RT)); }
  res.draftT = T(w + 3 >> 2, h + 3 >> 2, H, TU.STORAGE_BINDING | TU.TEXTURE_BINDING); size.reliefZ = T(w, h, "depth32float", TU.RENDER_ATTACHMENT);
  if (TEST) size.final = T(w, h, "rgba8unorm", TU.RENDER_ATTACHMENT | TU.COPY_SRC); else { const c = canvas.getContext("webgpu"); c.configure({ device: dev, format: res.format, alphaMode: "opaque" }); size.ctx = c; }
  const b = size.bloom, e = { lin: res.edge };
  size.g = { land: bind("land"), draft: bind("draft"), turn: bind("turn", { accR: res.acc2 }), rock: bind("rockDraw"), fly: bind("fly"), pose: bind("pose"), shadow: bind("shadow"), bird: bind("bird"), add: bind("add", { src: size.one }), compose: bind("compose", e), down: b.map((_, i) => bind("down", { src: i ? b[i - 1] : size.scene, ...e })), tone: bind("tone", { src: size.scene, b2: b[1], b4: b[3], b6: b[5], ...e }) };
  state.cursor = 0; state.fresh = size.n; light = (light + 1) % 4000; state.stale = state.redraft = true; return true;
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const axes = (a, p) => { const f = [Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)], r = unit(cross([0, 1, 0], f)); return [f, r, cross(f, r)]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function camera(turn) {      // the pivot keeps its place on the screen while the camera goes around it
  const away = EYE.map((x, i) => x - PIVOT[i]), was = axes(-.09 + turn, -.055).map(v => dot(v, away)), now = axes(-.09 + turn + state.yaw, -.055 + state.tip);
  return [...now, PIVOT.map((x, i) => x + was[0] * now[0][i] + was[1] * now[1][i] + was[2] * now[2][i])];
}
function globals(tiles = 0, shutter = 0, sub = 1) {
  const e = state.sun * Math.PI / 180, z = SUN_AZ * Math.PI / 180, S = [Math.sin(z) * Math.cos(e), Math.sin(e), Math.cos(z) * Math.cos(e)], s = size || { w: 8, h: 8, tw: 1, n: 1, st: 1, th: FOV, turn: 0 }, [f, r, up, eye] = camera(s.turn);
  queue.writeBuffer(res.globals, 0, new Float32Array([...S, state.time, ...eye, state.frame, ...f, s.th, ...r, s.w / s.h, ...up, 48, s.w, s.h, s.tw, tiles, state.cursor, s.n, s.st, light, state.flight, state.idle, sub, shutter, state.fade, calm.matches ? 0 : 1, s.w / s.h > 1.3 ? 1 : .5 + .5 * Math.max(0, s.w / s.h - .5) / .8, 0]));
}

const view = (t, clear = true) => ({ view: t.createView(), loadOp: clear ? "clear" : "load", storeOp: "store", clearValue: [0, 0, 0, 0] });
const deep = (t, keep) => ({ view: t.createView(), depthLoadOp: "clear", depthStoreOp: keep ? "store" : "discard", depthClearValue: 1 });
function draw(enc, name, group, color, n, i = 0, a = 0, z) { const p = enc.beginRenderPass({ colorAttachments: color, depthStencilAttachment: z }), q = pipes[name]; p.setPipeline(q.draw); p.setBindGroup(0, group, q.dyn ? [step(i, a)] : []); if (n < 0) { p.setVertexBuffer(0, res.verts); p.setIndexBuffer(res.index, "uint32"); p.drawIndexed(-n); } else p.draw(n); p.end(); }

// Sky, sunlight, shadows of the mountains, light on the rock: again whenever the sun moves. All of it goes to the card in one
// batch, so no frame sees half of the old light and half of the new.
async function relight() {
  const t0 = performance.now(), [s0, s1] = res.shade, all = [A.TX / 8, A.TZ / 8], [a, b] = relight.g ||= [[s0, s1], [s1, s0]].map(([shadeR, shadeW]) => bind("far", { shadeR, shadeW })); globals();
  const g = relight.one ||= { sky: bind("sky"), light: bind("light"), irr: bind("irr"), near: bind("near", { shadeW: s0 }), pack: bind("pack", { shadeR: s1 }), rock: bind("rockLight") };
  const done = go(e => {
    run(e, "sky", "main", g.sky, [64, 32]); run(e, "light", "main", g.light, [1]); run(e, "irr", "main", g.irr, [8, 4]);
    run(e, "near", "main", g.near, all); for (let k = 0; k < 7; k++) run(e, "far", "main", k % 2 ? b : a, all, 0, 192 * 2 ** k);
    run(e, "pack", "main", g.pack, all); run(e, "rockLight", "main", g.rock, [A.RN / 8, A.RN / 8]);
  });
  light = (light + 1) % 4000; state.stale = state.redraft = true; if (size) state.fresh = size.n; await done; if (!sunning) log("lit", { sun: state.sun, ms: Math.round(performance.now() - t0) });
}
// The mountains are so far off that turning the camera only shifts their picture: what is already drawn moves along, and the
// strip that comes into view shows the draft until its tiles are drawn. All steps of a turn shift one kept copy, since shifting the
// last result again and again would blur it.
let kept = null;
function look(dt) {
  if (rain) return false; const k = 1 - Math.exp(-dt * 14), a = state.toYaw - state.yaw, b = state.toTip - state.tip; if (!a && !b) { kept = null; return false; }
  const near = Math.hypot(a, b) < 4e-4;
  if (!kept || kept.light !== light || kept.of !== res.acc || Math.hypot(state.yaw - kept.yaw, state.tip - kept.tip) > .1) kept = { light, of: res.acc, yaw: state.yaw, tip: state.tip, copy: true, axes: axes(-.09 + size.turn + state.yaw, -.055 + state.tip) };
  state.yaw += near ? a : a * k; state.tip += near ? b : b * k;
  queue.writeBuffer(res.oldAxes, 0, new Float32Array(kept.axes.flatMap(v => [...v, 0]))); state.fresh = Math.max(state.fresh, size.n); state.stale = state.redraft = true; return true;
}
function turnPicture(enc) { if (kept.copy) { enc.copyBufferToBuffer(res.acc, 0, res.acc2, 0, size.w * size.h * 16); kept.copy = false; } run(enc, "turn", "main", size.g.turn, [Math.ceil(size.w / 8), Math.ceil(size.h / 8)]); }
function drawRock(enc) { draw(enc, "rockDraw", size.g.rock, [view(res.rockA), view(res.rockS), view(res.rockD)], (A.RN - 1) ** 2 * 6, 0, 0, deep(size.rockZ)); state.stale = false; }

const DOWNPOUR = 136, SHOWER = 16384;      // showers in the whole rain, drops in each
function shower(e, eg, sg, i) { run(e, "erode", "main", eg, [SHOWER / 64], i); run(e, "settle", "main", sg, [128, Math.ceil(A.GX * A.GZ / 256 / 128)]); }
// The ice age on its own small grids. first holds the mountains before the ice; it borrows the buffer that the rain needs later.
function freeze(e, height, first, tops) {
  const ice = buffer(I.IX * I.IZ * 16), flow = buffer(I.IX * I.IZ * 16), fall = buffer(I.IX * I.IZ * 4), wide = buffer(A.GX * I.IZ * 16), o = { iceR: ice, iceW: ice, flowR: flow, flowW: flow, fallR: fall, fallW: fall, wideR: wide, wideW: wide, HR: first, ...tops };
  const age = { done: 0, own: [ice, flow, fall, wide], g: Object.fromEntries(["coarse", "flow", "grind", "widen", ...(tops ? ["show"] : [])].map(n => [n, bind(n, o)])) }; age.g.bare = bind("bare", { ...o, HW: height });
  run(e, "base", "main", bind("base", { HW: first }), [A.GX / 8, A.GZ / 8]); run(e, "coarse", "main", age.g.coarse, [I.IX / 8, Math.ceil(I.IZ / 8)]); return age;
}
function freezeOn(e, age, n) {
  const p = e.beginComputePass(); for (; n > 0 && age.done < I.ICE; n--) { p.setPipeline(pipes.flow.main); p.setBindGroup(0, age.g.flow); p.dispatchWorkgroups(I.IX / 8, Math.ceil(I.IZ / 8)); p.setPipeline(pipes.grind.main); p.setBindGroup(0, age.g.grind, [step(0, ++age.done / I.ICE)]); p.dispatchWorkgroups(I.IX / 8, Math.ceil(I.IZ / 8)); } p.end();
}
function iceMap(e, age, name) { run(e, "widen", "main", age.g.widen, [A.GX / 64, I.IZ]); run(e, name, "main", age.g[name], [A.GX / 8, A.GZ / 8]); }
async function world(say) {
  const t0 = performance.now(), ms = () => Math.round(performance.now() - t0); say("Raising the mountains", 0); globals();
  let age; await go(e => { age = freeze(e, res.height, res.dh); run(e, "rock", "main", bind("rock"), [A.RN / 8, A.RN / 8]); });
  while (age.done < I.ICE) { say("Covering them with ice", age.done / I.ICE); await go(e => freezeOn(e, age, 160)); }
  await go(e => { iceMap(e, age, "bare"); e.clearBuffer(res.dh); }); for (const x of age.own) x.destroy(); log("ice", { ms: ms() });
  const eg = bind("erode"), sg = bind("settle");
  for (let i = 0; i < DOWNPOUR; i += 4) { await go(e => { for (let k = 0; k < 4; k++) shower(e, eg, sg, i + k); }); say("Raining on them", i / DOWNPOUR); }
  await go(e => { e.copyBufferToTexture({ buffer: res.height, bytesPerRow: A.GX * 4 }, { texture: res.heightT }, [A.GX, A.GZ]); run(e, "smooth", "main", bind("smooth"), [A.GX / 32, Math.ceil(A.GZ / 32)]); });
  await go(e => run(e, "open", "main", bind("open"), [A.TX / 8, A.TZ / 8])); const see = bind("rockSee"); for (let y = 0; y < A.RN; y += 64) await go(e => run(e, "rockSee", "main", see, [A.RN / 8, 8], y));
  res.dh.destroy(); log("mountains", { ms: ms() }); say("Growing feathers", 0);
  await go(e => { const g = bind("rest"), w = n => [Math.ceil(n / 64)]; run(e, "rest", "body", g, w(parts.body.verts)); run(e, "rest", "hull", g, w(parts.hull.verts)); run(e, "rest", "head", g, w(Math.max(parts.bill.verts, parts.bristle.verts))); run(e, "rest", "fold", g, w(170 * 14)); });
  log("feathers", { ms: ms() }); say("Raising the sun", .5); await relight();
}

function landscape(enc, tiles) { run(enc, "land", "main", size.g.land, [tiles]); }
function bird(enc, sub) {
  const g = size.g, w = n => [Math.ceil(n / 64)], P = parts; run(enc, "fly", "main", g.fly, [1]);
  const mid = sub >> 1, order = [...Array(sub).keys()].filter(i => i !== mid); order.push(mid);      // the middle pose last: its shadow map falls on the rock
  order.forEach((i, k) => {
    run(enc, "pose", "body", g.pose, w(P.rest), i); run(enc, "pose", "wing", g.pose, w(P.wing.verts), i); run(enc, "pose", "armTail", g.pose, w(Math.max(P.arm.verts, P.tail.verts)), i); run(enc, "pose", "legs", g.pose, w(Math.max(P.thigh.verts, P.tube.verts)), i);
    draw(enc, "shadow", g.shadow, [], -P.index.length, i, 0, deep(res.sunMap, true));
    draw(enc, "bird", g.bird, [{ view: size.ms.createView(), resolveTarget: size.one.createView(), loadOp: "clear", storeOp: "discard", clearValue: [0, 0, 0, 0] }], -P.index.length, i, 0, deep(size.z));
    draw(enc, "add", g.add, [view(res.birdT, k === 0)], 3, 0, 1 / sub);
  });
}
function draft(enc) { run(enc, "draft", "main", size.g.draft, [Math.ceil(size.w / 32), Math.ceil(size.h / 32)]); state.redraft = false; }
function finish(enc) { const g = size.g; if (!rain || rain.fade < 1) draw(enc, "compose", g.compose, [view(size.scene)], 3); if (rain) drawRain(enc); size.bloom.forEach((t, i) => draw(enc, "down", g.down[i], [view(t)], 3)); draw(enc, "tone", g.tone, [view(TEST ? size.final : size.ctx.getCurrentTexture())], 3); }

// ---- one frame. The landscape is refreshed a share of its tiles at a time, as many as the card has time for.
// How many tiles: a share of the frame, at the cost per tile measured while the page opened. Timing single frames does not work:
// some browsers report a frame done only at the next screen refresh, so every frame seems to take 16.7 ms. Late frames lower the share.
let tileMs = .05, share = 1;
function pace(gap, moving) {
  share = Math.min(1, Math.max(.05, share * (gap > 25 ? .85 : 1.01))); const ms = rain ? 4 : moving ? 5 : state.fresh > 0 ? 10 : 6;      // a draft gets more time
  return state.tiles = Math.min(size.n, Math.max(24, ms / tileMs * share));
}
let last = 0, flight = 0, doneAt = 0, busy = 0, cost = 0, seen = 0, frames = 0, watch = 0;
function frame(now) {
  requestAnimationFrame(frame); if (!size || state.hold || busy > 1 || now - last < 11) return;
  const gap = now - last, dt = Math.min(.05, gap / 1000); last = now; if (rain) advanceRain(dt); else advance(dt); const turned = look(dt);
  const moving = state.flying && state.flight > .38, sub = moving ? state.sub : 1, hidden = rain && rain.fade >= 1 && state.fresh <= 0, tiles = hidden ? 0 : Math.round(pace(gap, moving));
  state.fresh -= tiles; state.frame = (state.frame + 1) % 1e6; globals(tiles, dt * state.rate * .5, sub);
  const enc = dev.createCommandEncoder(); if (turned) turnPicture(enc); if (state.stale) drawRock(enc); if (state.redraft) draft(enc); if (tiles) landscape(enc, tiles); if (rain) carve(enc);
  if (state.fade > 0 && !(rain && rain.fade >= 1)) bird(enc, sub); finish(enc); const t0 = performance.now(); queue.submit([enc.finish()]); state.cursor = (state.cursor + tiles) % size.n; busy++;
  queue.onSubmittedWorkDone().then(() => {
    const t = performance.now(), ms = t - Math.max(t0, doneAt); doneAt = t; busy--; cost += (ms - cost) * .1;
    if (moving && cost > 26 && state.sub > 2) { state.sub--; log("fewer blur steps", { sub: state.sub, cost }); }
  });
  frames++; if (now - watch > 5000) { if (watch) log("speed", { fps: +(frames / (now - watch) * 1000).toFixed(1), gpuMs: +cost.toFixed(1), tiles: Math.round(state.tiles), of: size.n, draft: state.fresh > 0, flight: +state.flight.toFixed(1) }); watch = now; frames = 0; }
}
function advance(dt) {
  if (state.flying || !calm.matches) state.time += dt * (state.flying ? state.rate : 1); state.idle += dt;
  if (state.flying) { state.flight += dt * state.rate; if (state.flight > END - 2) state.fade = Math.max(0, (END - state.flight) / 2); if (state.flight >= END) { state.flying = false; state.gone = true; state.fade = 0; label(); log("gone", { tiles: Math.round(state.tiles) }); } }
  else if (!state.gone && state.fade < 1) state.fade = Math.min(1, state.fade + dt / .7);
}
function label() { $("go").textContent = state.flying ? "Start again" : state.gone ? "Bring it back" : "Take off"; }
function press() {
  if (state.flying || state.gone) { state.flying = state.gone = false; state.flight = 0; state.fade = 0; } else { state.flying = true; state.flight = .3; }
  log("button", { flying: state.flying }); label();
}

// ---- The ice and the rain again, slowly, on a second copy of the first mountains. Every step runs in the original order, so it
// ends on the mountains of the scene. Meanwhile the scene itself stays as it is, and the last seconds fade over to it.
const NOISE = 1.5, COLD = 14, POUR = 13, WET = NOISE + COLD, DESCENT = 6, FADE = 2.5, LIFE = 9;      // seconds
let rain = null;
async function startRain() {
  if (rain || !size) return; const T = () => texture(A.GX, A.GZ, "r32float", TU.TEXTURE_BINDING | TU.COPY_DST | TU.STORAGE_BINDING), r = { t: 0, wet: 0, done: 0, fade: 1, down: 0, hard: 0, born: Array(R.GROUPS).fill(-1), launches: 0 };
  r.height = buffer(A.GX * A.GZ * 4); r.dh = buffer(A.GX * A.GZ * 4); r.now = T(); r.was = T(); r.drops = buffer(R.GROUPS * R.PER * R.STEPS * 8); r.globals = dev.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const o = { HR: r.height, HW: r.height, dh: r.dh, now: r.now, was: r.was, G: r.globals, drops: r.drops, dropsW: r.drops }; r.g = Object.fromEntries(["erode", "settle", "trace", "relief", "drops"].map(n => [n, bind(n, o)]));
  const e = dev.createCommandEncoder(); r.age = freeze(e, r.height, r.dh, { nowOut: r.now, wasOut: r.was }); iceMap(e, r.age, "show"); queue.submit([e.finish()]);
  if (state.yaw || state.tip) { light = (light + 1) % 4000; state.stale = state.redraft = true; state.fresh = size.n; }
  Object.assign(state, { flying: false, gone: false, flight: 0, fade: 1, yaw: 0, tip: 0, toYaw: 0, toTip: 0 }); label(); rain = r; caption(); document.body.classList.add("raining"); log("rain", { speed: 2 ** +$("pour").value }); if (document.activeElement !== document.body) $("skip").focus();
}
function endRain(why) {
  if (!rain) return; const r = rain, focus = document.querySelector(".rain").contains(document.activeElement); rain = null; document.body.classList.remove("raining"); if (focus) $("again").focus(); log("rain over", { why, ice: r.age ? r.age.done : I.ICE, showers: r.done, t: +r.t.toFixed(1) });
  queue.onSubmittedWorkDone().then(() => { for (const x of [r.height, r.dh, r.now, r.was, r.drops, r.globals, ...(r.age ? r.age.own : [])]) x.destroy(); });
}
const copyHeights = (e, from, to) => e.copyBufferToTexture({ buffer: from, bytesPerRow: A.GX * 4 }, { texture: to }, [A.GX, A.GZ]);
const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
function advanceRain(dt) {
  const r = rain, end = WET + POUR, speed = 2 ** +$("pour").value; r.t += dt * (r.t < end ? speed : 1); if (r.age) r.t = Math.min(r.t, WET); else r.wet += dt * Math.min(1.5, speed); if (r.done < DOWNPOUR) r.t = Math.min(r.t, end);      // a slow card gets a longer rain
  r.hard = ease(r.wet / 1.5) * (1 - ease((r.t - end) / 2)); r.down = ease((r.t - end + 1) / DESCENT); r.fade = 1 - ease((r.t - end - DESCENT + 1.5) / FADE);
  caption(); if (r.t > end + DESCENT - 1.5 + FADE) endRain("done");
}
const CAPTIONS = [[0, "The mountains start as noise, a smooth random pattern, with a river valley through them."], [NOISE, "Snow piles up into glaciers, which flow down into the valley."], [NOISE + COLD * .32, "The ice grinds the rock, deepest where it is thick and fast."],
  [NOISE + COLD * .76, "The ice melts and the sea flows in: a fjord."], [WET, "Rain cuts the gullies: rust where water digs, sand where it drops the soil."], [WET + POUR, "Then snow, forest, mist and a raven."]];
function caption() {
  const r = rain, text = CAPTIONS.findLast(c => r.t >= c[0])[1], n = x => x.toLocaleString("en");
  if ($("rain-text").textContent !== text) $("rain-text").textContent = text; $("rain-count").textContent = r.age ? `Ice age: step ${n(r.age.done)} of ${n(I.ICE)}` : `${n(r.done * SHOWER)} of ${n(DOWNPOUR * SHOWER)} raindrops`;
}
function thaw(enc) {      // the ice is gone: bare rock, ready for the rain
  const r = rain, own = r.age.own; iceMap(enc, r.age, "bare"); enc.clearBuffer(r.dh); for (const t of [r.now, r.was]) copyHeights(enc, r.height, t); r.age = null; r.wet = 0; queue.onSubmittedWorkDone().then(() => setTimeout(() => { for (const x of own) x.destroy(); }, 1000));
}
function carve(enc, all) {      // as many steps of ice, then as many showers, as are due; showers slowly at first
  const r = rain; if (r.age) {
    const n = Math.min(Math.round(I.ICE * Math.min(1, Math.max(0, (r.t - NOISE) / COLD))) - r.age.done, all ? I.ICE : 40); if (n > 0) freezeOn(enc, r.age, n);
    if (r.age.done < I.ICE) { if (all || n > 0 && (r.odd = !r.odd)) iceMap(enc, r.age, "show"); return; } thaw(enc);
  }
  const due = Math.round(DOWNPOUR * Math.min(1, Math.max(0, (r.t - WET) / POUR)) ** 1.4), n = Math.min(due - r.done, all ? 999 : 5);
  for (let k = 0; k < n; k++) shower(enc, r.g.erode, r.g.settle, r.done++); if (n > 0) copyHeights(enc, r.height, r.now);
  for (let g = 0; g < R.GROUPS; g++) { const first = g * LIFE / R.GROUPS, t = r.wet; if (t >= first && (r.born[g] < 0 || t - r.born[g] > LIFE)) { r.born[g] = r.born[g] < 0 && !all ? t : first + Math.floor((t - first) / LIFE) * LIFE; run(enc, "trace", "main", r.g.trace, [R.PER / 64], r.launches++ * R.GROUPS + g); } }
}
function drawRain(enc) {
  const r = rain, s = size, d = r.down, mix = (a, b, x = d) => a + (b - a) * x, drift = Math.min(1, r.t / (WET + POUR)), az = mix(-62, SUN_AZ) * Math.PI / 180, e = mix(34, state.sun) * Math.PI / 180;
  const eye = [mix(320 - 200 * drift, 0), mix(1650 - 380 * drift, 560), mix(-1250 + 500 * drift, 0)], a = mix(.10 + .07 * drift, -.09 + s.turn), p = mix(-.36 + .09 * drift, -.055), f = [Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)], rt = unit(cross([0, 1, 0], f)), up = cross(f, rt);
  queue.writeBuffer(r.globals, 0, new Float32Array([Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e), r.t, ...eye, state.frame, ...f, s.th, ...rt, s.w / s.h, ...up, 48, s.w, s.h, s.tw, 0, 0, s.n, s.st, light, 0, 0, 1, 0, r.fade, r.hard, d, r.age ? 1 : 0]));
  const q = enc.beginRenderPass({ colorAttachments: [view(s.scene, r.fade >= 1)], depthStencilAttachment: deep(s.reliefZ) }); q.setPipeline(pipes.relief.draw); q.setBindGroup(0, r.g.relief); q.draw(3);
  if (r.hard > 0) { q.setPipeline(pipes.drops.draw); r.born.forEach((b, i) => { if (b >= 0) { q.setBindGroup(0, r.g.drops, [step(i, r.wet - b)]); q.draw(R.TRAIL * 6, R.PER); } }); } q.end();
}

// ---- headless: draw the asked-for moment, copy it into an ordinary canvas
async function still(t, samples, sub = 8) {
  state.flight = t; state.flying = t > 0; state.hold = true; const B0 = 60; for (let s = 0; s < samples; s++) for (let i = 0; i < size.n; i += B0) { state.cursor = i; state.frame++; globals(0, 0, 1); await go(e => landscape(e, Math.min(B0, size.n - i))); }
  globals(0, .5 / 48, sub); const row = Math.ceil(size.w * 4 / 256) * 256, read = dev.createBuffer({ size: row * size.h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  await go(e => { if (state.stale) drawRock(e); if (state.redraft) draft(e); if (rain) carve(e, true); bird(e, sub); finish(e); e.copyTextureToBuffer({ texture: size.final }, { buffer: read, bytesPerRow: row }, [size.w, size.h]); });
  await read.mapAsync(GPUMapMode.READ); const d = new Uint8Array(read.getMappedRange()), im = new ImageData(size.w, size.h); for (let y = 0; y < size.h; y++) im.data.set(d.subarray(y * row, y * row + size.w * 4), y * size.w * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; canvas.getContext("2d").putImageData(im, 0, 0);
}

async function lookStill(yaw, tip, t = 0) { Object.assign(state, { yaw, tip }); light++; state.stale = state.redraft = true; await still(t, 1, 1); }
async function rainStill(t) { if (!rain) await startRain(); for (const s of [WET, WET + POUR]) if (t > s) { rain.t = s; const e = dev.createCommandEncoder(); carve(e, true); queue.submit([e.finish()]); } rain.t = t - 1e-3; rain.wet = Math.max(0, t - WET); advanceRain(1e-3); await still(0, 0, 1); }

async function start() {
  const say = (t, x) => { $("wait-text").textContent = t; $("wait-bar").value = x; };
  try {
    const t0 = performance.now(); say("Starting the graphics card", 0); await build(); log("pipelines", { ms: Math.round(performance.now() - t0) }); await world(say); resize(); window.ravenPage = { state, still, lookStill, rainStill, startRain, endRain, relight, res, get rain() { return rain; }, get size() { return size; }, get dev() { return dev; } };
    if (!TEST) {      // up to four looks at every pixel before the curtain opens, or one if that takes long
      let k = 60, best = 1e9; const t1 = performance.now();
      for (let i = 0; i < size.n * 4 && !(i >= size.n && performance.now() - t1 > 1500);) {
        const at = i % size.n, n = Math.min(Math.round(k), size.n - at), a = performance.now(); state.cursor = at; state.frame++; globals(); await go(e => landscape(e, n)); i += n; best = Math.min(best, (performance.now() - a) / n);
        k = Math.min(size.n, Math.max(20, k * Math.min(2, 45 / (performance.now() - a)))); say("Opening the view", Math.max(i / size.n / 4, (performance.now() - t1) / 1500 * Math.min(1, i / size.n)));
      }
      if (!calm.matches) await startRain();
      tileMs = Math.max(best, 5e-4); state.cursor = 0; state.fresh = 0; requestAnimationFrame(t => { last = t; frame(t); });
      new ResizeObserver(() => { clearTimeout(resize.t); resize.t = setTimeout(() => resize() && log("resized", { w: size.w, h: size.h }), 150); }).observe(canvas);
    }
    log("ready", { ms: Math.round(performance.now() - t0), w: size.w, h: size.h, tileMs: +tileMs.toFixed(4) }); document.body.classList.add("ready"); $("wait").hidden = true; $("go").disabled = false; label();
  } catch (e) { console.error(e); fail(e.plain || "The picture could not be drawn on this device.", e.message); }
}
$("go").addEventListener("click", press); canvas.addEventListener("click", () => { if (!dragged && !rain && !$("go").disabled && !state.flying) press(); });
// drag, or the arrow keys, to look around
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)); let drag = null, dragged = false;
function aim(x, y) { if (rain || !size) return; state.toYaw = clamp(state.toYaw + x, -REACH.yaw, REACH.yaw); state.toTip = clamp(state.toTip + y, REACH.down, REACH.up); $("hint").hidden = true; }
canvas.addEventListener("pointerdown", e => { if (e.isPrimary && !e.button && !rain) { drag = [e.clientX, e.clientY, 0]; dragged = false; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener("pointermove", e => {
  if (!drag || !e.isPrimary) return; const x = e.clientX - drag[0], y = e.clientY - drag[1]; drag = [e.clientX, e.clientY, drag[2] + Math.hypot(x, y)];
  if (drag[2] > 6) { dragged = true; canvas.classList.add("dragging"); const k = 2 * size.th / canvas.clientHeight; aim(-x * k, y * k); }
});
for (const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, () => { if (drag && dragged) log("looked", { yaw: +state.toYaw.toFixed(2), tip: +state.toTip.toFixed(2) }); drag = null; canvas.classList.remove("dragging"); });
addEventListener("keydown", e => { const d = { ArrowLeft: [-.06, 0], ArrowRight: [.06, 0], ArrowUp: [0, .04], ArrowDown: [0, -.04] }[e.key]; if (d && !e.target.closest("input, #about")) { e.preventDefault(); aim(...d); } });
$("again").addEventListener("click", startRain); $("skip").addEventListener("click", () => endRain("skipped")); addEventListener("keydown", e => { if (e.key === "Escape") endRain("skipped"); });
$("pour").addEventListener("input", () => $("pour").setAttribute("aria-valuetext", `${+(2 ** +$("pour").value).toFixed(1)} times`)); $("pour").addEventListener("change", () => log("rain speed", { speed: 2 ** +$("pour").value }));
$("slow").addEventListener("change", e => { state.rate = e.target.checked ? .25 : 1; log("slow", { on: e.target.checked }); });
let sunning = false; $("sun").addEventListener("input", async e => { state.want = +e.target.value; if (sunning || !size) return; sunning = true; try { while (state.want !== state.sun) { state.sun = state.want; await relight(); } } finally { sunning = false; log("sun", { sun: state.sun }); } });
start();
