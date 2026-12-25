// Moon base at night: three.js r187 (WebGPURenderer) draws the 3D scene; the Reciprocal HRC engine (../../web/hrc.js)
// lights the ground plane from the base's own lamps, on the same GPUDevice, and writes its fluence straight into a
// storage buffer that the three.js materials read. No air, so nothing glows in space: only surfaces are lit.
//
// Light in HRC travels within the ground plane, so every footprint acts as a full-height wall for it, and walls
// are lit from what reaches their base. The sun at sunrise is an ordinary three.js shadowed directional light.
import * as THREE from "three/webgpu";
import {
  Fn, storage, positionWorld, normalWorld, uniform, vec2, vec3, float, int, floor, mix, max, min, clamp, smoothstep,
  length, mx_noise_float, color,
} from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HRC } from "../../web/hrc.js";
import { SCENE, sceneLayout } from "../../web/raster.js";
import { encodeShapes, circle, box, seg, wall, lamp } from "../../web/scenes.js";
import { newRover, step, resolve } from "./drive.js";

const BUILD = "2026-12-25-a";   // keep equal to build.json
const relay = window.Relay?.start?.({ page: "reciprocal-hrc-moon", build: BUILD }) ?? null;
const log = (m, a) => { try { relay?.log?.(m, a); } catch {} };
fetch("build.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (b?.build && b.build !== BUILD) location.reload();
}).catch(() => {});

const qs = new URLSearchParams(location.search);
const STILL = qs.get("still") === "1";
const $ = (id) => document.getElementById(id);

// every error shows on the page (and goes to the agent log with ?log=1): three.js reports GPU validation errors
// through console.error, and an uncaught one would otherwise leave a black canvas with no word why
const seen = [];
function report(kind, msg) {
  const line = `${kind}: ${String(msg).slice(0, 400)}`;
  if (seen.includes(line)) return;
  seen.push(line);
  const el = $("error"); if (el) { el.textContent = seen.slice(-6).join("\n"); el.hidden = false; }
  if ($("panel")) $("panel").open = true;   // an error unfolds the panel so it is seen
  log(kind, { msg: line });
}
const consoleError = console.error.bind(console);
console.error = (...a) => { consoleError(...a); report("console.error", a.map((x) => (x && x.message) || String(x)).join(" ")); };
addEventListener("error", (e) => report("error", e.message));
addEventListener("unhandledrejection", (e) => report("unhandled rejection", e.reason?.stack || e.reason));
const S = 128;                                   // metres across the lit square
const N = +(qs.get("N") || (/iPhone|iPad|Android/.test(navigator.userAgent) ? 256 : 512));
const TAU = Math.PI * 2;

// world (x, z) in metres <-> HRC scene units (0..1, y down = +z)
const U = (x) => x / S + 0.5;
const M = (m) => m / S;

// ------------------------------------------------------------------------------------------------ the base
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const R = rng(11);
const boulders = [];
for (let i = 0; i < 70; i++) {
  const a = R() * TAU, r = 14 + 32 * Math.sqrt(R());
  boulders.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 0.35 + 1.3 * R() ** 2 });
}
const lamps = [
  { x: -9, z: 9, col: [1.0, 0.62, 0.25], k: 900, h: 6 },    // sodium orange
  { x: 13, z: -6, col: [0.75, 0.85, 1.0], k: 900, h: 6 },   // cold LED
  { x: 2, z: 17, col: [1.0, 0.95, 0.88], k: 700, h: 6 },
  { x: -16, z: -13, col: [1.0, 0.15, 0.1], k: 500, h: 3 },  // red beacon by the landing pad
];
const habs = [   // lying cylinders: centre, length, radius, angle
  { x: -2, z: -4, len: 12, r: 2.4, ang: 0 },
  { x: 7, z: 3, len: 10, r: 2.4, ang: Math.PI / 2 },
];
const dome = { x: 7, z: -4, r: 4.5 };
const panels = [];
for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) panels.push({ x: -26 + i * 4.2, z: 10 + row * 5, w: 3.6, d: 0.25 });

function loopPose(t) {   // where the rover stands at time t on its old loop: the ?still=1 renders and the start
  const a = t * 0.07;
  const x = 21 * Math.cos(a), z = 15 * Math.sin(a);
  const dx = -21 * Math.sin(a), dz = 15 * Math.cos(a);
  return { x, z, heading: Math.atan2(dz, dx) };
}
const LIM = S * 0.45;    // the rover and the lamps stay inside the lit square
let pose = null;         // the rover, set in main(): { x, z, heading, v, steer }

// footprints the rover collides with, in world metres: the same ones that cast shadows (panels by their tilted
// face, so the rover does not drive through it); lamps are read live because they can be dragged
function obstacles() {
  const out = [];
  for (const b of boulders) out.push({ x: b.x, z: b.z, r: b.r * 0.8 });
  for (const h of habs) out.push({ x: h.x, z: h.z, hx: h.len / 2, hz: h.r, ang: h.ang });
  out.push({ x: dome.x, z: dome.z, r: dome.r });
  for (const p of panels) out.push({ x: p.x, z: p.z, hx: p.w / 2, hz: 0.9, ang: 0 });
  out.push({ x: -12, z: -2, r: 0.35 });
  for (const L of lamps) out.push({ x: L.x, z: L.z, r: 0.45 });
  return out;
}

let baseScale = 1;   // the brightness slider: floodlights and windows only; the rover's headlights stay full
const glows = [];    // [mesh, rgb, strength] of the lamp heads and windows, dimmed with them

function shapes(t) {
  const out = [];
  for (const b of boulders) out.push(circle(U(b.x), U(b.z), M(b.r * 0.8), wall()));
  for (const h of habs) out.push(box(U(h.x), U(h.z), M(h.len), M(2 * h.r), wall(), { rot: -h.ang }));
  out.push(circle(U(dome.x), U(dome.z), M(dome.r), wall()));
  for (const p of panels) out.push(box(U(p.x), U(p.z), M(p.w), M(p.d), wall()));
  out.push(circle(U(-12), U(-2), M(0.35), wall()));                        // antenna mast
  // windows: warm glow strips on the habitat walls, facing out
  for (const h of habs) for (const side of [-1, 1]) {
    const nx = -Math.sin(h.ang) * side, nz = Math.cos(h.ang) * side;
    for (const s of [-0.25, 0.25]) {
      const cx = h.x + Math.cos(h.ang) * s * h.len + nx * (h.r + 0.12), cz = h.z + Math.sin(h.ang) * s * h.len + nz * (h.r + 0.12);
      out.push(box(U(cx), U(cz), M(1.2), M(0.25), lamp([1, 0.78, 0.5], 260 * baseScale), { rot: -h.ang }));
    }
  }
  for (const L of lamps) out.push(circle(U(L.x), U(L.z), M(0.45), lamp(L.col, L.k * baseScale)));
  // rover: body plus two headlights, each between two flaring baffles (a ~50 degree cone)
  const r = pose, c = Math.cos(r.heading), s = Math.sin(r.heading);
  const at = (f, l) => [r.x + c * f - s * l, r.z + s * f + c * l];
  out.push(box(U(r.x), U(r.z), M(3.6), M(2.2), wall(), { rot: -r.heading }));
  for (const l of [-0.75, 0.75]) {
    const [lx, lz] = at(1.95, l);
    out.push(circle(U(lx), U(lz), M(0.18), lamp([0.95, 0.97, 1], 1400)));
    for (const side of [-1, 1]) {
      const [ax, az] = at(1.8, l + side * 0.28), [bx, bz] = at(2.6, l + side * 0.62);
      out.push(seg(U(ax), U(az), U(bx), U(bz), M(0.08), wall()));
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ three.js
async function main() {
  if (!navigator.gpu) throw new Error("This page needs WebGPU: a recent Chrome or Edge on a desktop, or Safari 26 and later.");
  const canvas = $("view");
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  await renderer.init();
  if (!renderer.backend?.isWebGPUBackend) throw new Error("three.js fell back to WebGL 2; this page needs WebGPU.");
  const device = renderer.backend.device;
  device.lost.then((i) => report("GPU device lost", i.message));
  device.addEventListener?.("uncapturederror", (e) => report("WebGPU error", e.error?.message));
  const info = renderer.backend.adapter?.info || {};
  log("renderer ready", { vendor: info.vendor, architecture: info.architecture, N, dpr: devicePixelRatio, w: innerWidth, h: innerHeight });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(STILL ? 1 : Math.min(devicePixelRatio, 2));

  // the fluence buffer three.js owns and HRC writes into
  const fluAttr = new THREE.StorageBufferAttribute(new Float32Array(N * N * 4), 4);
  renderer.backend.createStorageAttribute(fluAttr);
  const fluBuf = renderer.backend.get(fluAttr).buffer;
  const hrc = new HRC(device, N, { mode: 1, gradBuffer: fluBuf });
  log("engine", { N, mb: Math.round(hrc.bytes / 2 ** 20), adapter: renderer.backend.adapter?.info?.vendor });

  // the shape rasteriser from the 2D page, writing HRC's scene buffers
  const uni = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const shapeBuf = device.createBuffer({ size: 512 * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const nopaint = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
  const layout = sceneLayout(device);
  const scenePipe = device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module: device.createShaderModule({ code: SCENE }), entryPoint: "main" } });
  const sceneBG = device.createBindGroup({ layout, entries: [uni, shapeBuf, nopaint, nopaint, hrc.emis, hrc.trans].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
  function light(t) {
    const { data, count } = encodeShapes(shapes(t));
    device.queue.writeBuffer(shapeBuf, 0, data);
    device.queue.writeBuffer(uni, 0, new Float32Array([N, N, count, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, t, 0]));
    const enc = device.createCommandEncoder();
    const cp = enc.beginComputePass();
    cp.setPipeline(scenePipe); cp.setBindGroup(0, sceneBG);
    cp.dispatchWorkgroups(Math.ceil(N / 8), Math.ceil(N / 8));
    cp.end();
    hrc.encode(enc);
    device.queue.submit([enc.finish()]);
  }

  // ---- TSL: sample the fluence at a world position
  const flu = storage(fluAttr, "vec4", N * N).toReadOnly();
  const gain = uniform(0.0022);
  const cellAt = Fn(([ix, iy]) => flu.element(min(max(iy, int(0)), int(N - 1)).mul(N).add(min(max(ix, int(0)), int(N - 1)))).xyz);
  const fluence = Fn(([p]) => {
    const g = p.div(S).add(0.5).mul(N).sub(0.5).toVar();
    const g0 = floor(g), f = g.sub(g0);
    const ix = int(g0.x), iy = int(g0.y);
    const a = cellAt(ix, iy), b = cellAt(ix.add(1), iy), c = cellAt(ix, iy.add(1)), d = cellAt(ix.add(1), iy.add(1));
    return max(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), vec3(0));
  });
  // ground and walls: emissive = albedo x light arriving; walls read the cell just outside their face and fade with height
  const lit = (albedo, { wallFade = 0 } = {}) => {
    const n = normalWorld;
    const side = length(n.xz);
    const p = positionWorld.xz.add(n.xz.mul(1.6 * S / N));
    const fade = wallFade ? float(1).sub(smoothstep(0, wallFade, positionWorld.y)).mul(side) : float(1);
    return albedo.mul(fluence(p)).mul(gain).mul(fade);
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
  camera.position.set(-30, 26, 38);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 2);
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.enableDamping = true;
  controls.update();

  // regolith: grey with low-frequency mottling and fine grain
  const groundAlbedo = Fn(() => {
    const p = positionWorld.xz;
    const m = mx_noise_float(p.mul(0.06)).mul(0.08).add(mx_noise_float(p.mul(0.9)).mul(0.04)).add(mx_noise_float(p.mul(7)).mul(0.03));
    return vec3(0.42).add(m);
  })();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S * 3, S * 3, 1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardNodeMaterial({ colorNode: groundAlbedo, roughness: 1, metalness: 0 }));
  ground.material.emissiveNode = Fn(() => {
    const inside = float(1).sub(smoothstep(S * 0.3, S * 0.5, length(positionWorld.xz)));
    return lit(groundAlbedo).mul(inside);
  })();
  ground.receiveShadow = true;
  scene.add(ground);

  const wallMat = (hex, fade = 6) => {
    const c = color(hex);
    const m = new THREE.MeshStandardNodeMaterial({ colorNode: c, roughness: 0.85, metalness: 0.05 });
    m.emissiveNode = lit(c, { wallFade: fade });
    return m;
  };
  const add = (mesh) => { mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); return mesh; };

  const rockMat = wallMat(0x6b6964, 3);
  for (const b of boulders) {
    const m = add(new THREE.Mesh(new THREE.DodecahedronGeometry(b.r, 1), rockMat));
    m.position.set(b.x, b.r * 0.45, b.z); m.rotation.set(R() * 3, R() * 3, R() * 3); m.scale.set(1, 0.7 + R() * 0.4, 1);
  }
  const habMat = wallMat(0xd8d4cc, 7);
  for (const h of habs) {
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(h.r, h.r, h.len, 32), habMat));
    m.rotation.set(0, -h.ang, Math.PI / 2); m.position.set(h.x, h.r, h.z);
    for (const side of [-1, 1]) for (const s of [-0.25, 0.25]) {     // window panes
      const w = add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.05), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1, 0.75, 0.45).multiplyScalar(2.2) })));
      glows.push([w, [1, 0.75, 0.45], 2.2]);
      const nx = -Math.sin(h.ang) * side, nz = Math.cos(h.ang) * side;
      w.position.set(h.x + Math.cos(h.ang) * s * h.len + nx * h.r * 0.98, h.r, h.z + Math.sin(h.ang) * s * h.len + nz * h.r * 0.98);
      w.rotation.y = -h.ang; w.castShadow = false;
    }
  }
  const dm = add(new THREE.Mesh(new THREE.SphereGeometry(dome.r, 48, 24, 0, TAU, 0, Math.PI / 2), habMat));
  dm.position.set(dome.x, 0, dome.z);
  const panelMat = new THREE.MeshStandardNodeMaterial({ color: 0x1b2a55, roughness: 0.25, metalness: 0.6 });
  const postMat = wallMat(0x777777, 3);
  for (const p of panels) {
    const pm = add(new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.06, 2.2), panelMat));
    pm.position.set(p.x, 1.9, p.z); pm.rotation.x = -0.6;
    for (const lx of [-0.4, 0.4]) {
      const leg = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.8, 0.12), postMat));
      leg.position.set(p.x + lx * p.w, 0.9, p.z);
    }
  }
  const mast = add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 9, 12), postMat)); mast.position.set(-12, 4.5, -2);
  const dish = add(new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 12, 0, TAU, 0, 0.9), new THREE.MeshStandardNodeMaterial({ color: 0xcfcfcf, side: THREE.DoubleSide })));
  dish.position.set(-12, 9, -2); dish.rotation.x = -1.1;
  const lampMeshes = [];
  for (const L of lamps) {
    const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, L.h, 8), postMat)); pole.position.set(L.x, L.h / 2, L.z);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 8), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(...L.col).multiplyScalar(1.6) }));
    glows.push([head, L.col, 1.6]);
    head.position.set(L.x, L.h, L.z); scene.add(head); lampMeshes.push({ pole, head, L });
  }
  // rover
  const roverG = new THREE.Group(); scene.add(roverG);
  const body = add(new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.0, 2.2), wallMat(0xe2e0da, 3))); body.position.y = 1.05; roverG.add(body);
  const wheelMat = wallMat(0x333333, 2);
  const frontWheels = [];
  for (const [fx, fz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
    const pivot = new THREE.Group(); pivot.position.set(fx, 0.55, fz); roverG.add(pivot);
    const w = add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 16), wheelMat)); w.rotation.x = Math.PI / 2; pivot.add(w);
    if (fx > 0) frontWheels.push(pivot);
  }
  for (const l of [-0.75, 0.75]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.4), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(5, 5, 5.5) }));
    hl.position.set(1.82, 1.1, l); roverG.add(hl);
  }

  // sky: stars and the Earth, plus earthshine as a faint blue fill
  const starPos = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) {
    const u = R() * 2 - 1, a = R() * TAU, r = Math.sqrt(1 - u * u);
    starPos.set([Math.cos(a) * r * 900, Math.abs(u) * 900, Math.sin(a) * r * 900], i * 3);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(starPos, 3)),
    new THREE.PointsNodeMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false }));
  scene.add(stars);
  const earthMat = new THREE.MeshBasicNodeMaterial();
  earthMat.colorNode = Fn(() => {
    const n = normalWorld;
    const cloud = smoothstep(0.1, 0.5, mx_noise_float(n.mul(4)).add(mx_noise_float(n.mul(11)).mul(0.4)));
    const land = smoothstep(0.05, 0.25, mx_noise_float(n.mul(2.3).add(7)));
    const base = mix(vec3(0.05, 0.16, 0.45), vec3(0.25, 0.3, 0.18), land);
    const day = clamp(n.dot(vec3(0.8, 0.2, -0.55).normalize()).mul(1.5).add(0.3), 0, 1);
    return mix(base, vec3(0.95), cloud.mul(0.8)).mul(day).mul(1.6);
  })();
  const earth = new THREE.Mesh(new THREE.SphereGeometry(30, 48, 24), earthMat);
  earth.position.set(380, 150, -520); scene.add(earth);
  const earthshine = new THREE.HemisphereLight(0x8fa8d8, 0x000000, 0.12); scene.add(earthshine);

  const sun = new THREE.DirectionalLight(0xfff4e6, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // ---- interaction: drag a lamp along the ground
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  let dragging = null;
  const toGround = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, hit) ? hit : null;
  };
  canvas.addEventListener("pointerdown", (ev) => {
    const g = toGround(ev); if (!g) return;
    let best = null, bd = 3.5;
    for (const m of lampMeshes) { const d = Math.hypot(m.L.x - g.x, m.L.z - g.z); if (d < bd) { bd = d; best = m; } }
    if (best) { dragging = best; controls.enabled = false; canvas.setPointerCapture(ev.pointerId); }
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const g = toGround(ev); if (!g) return;
    const lim = LIM;
    dragging.L.x = Math.max(-lim, Math.min(lim, g.x)); dragging.L.z = Math.max(-lim, Math.min(lim, g.z));
    dragging.pole.position.set(dragging.L.x, dragging.L.h / 2, dragging.L.z); dragging.head.position.set(dragging.L.x, dragging.L.h, dragging.L.z);
  });
  const up = () => { dragging = null; controls.enabled = true; };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);

  const state = { t: +(qs.get("t") || 20), follow: true, sunrise: qs.get("sun") === "1", sunT: qs.get("sun") === "1" ? 1 : 0 };
  { const p = loopPose(state.t); pose = newRover(p.x, p.z, p.heading); resolve(pose, obstacles(), LIM); }
  $("follow").onclick = () => { state.follow = !state.follow; $("follow").textContent = state.follow ? "Free camera" : "Follow the rover"; };

  // ---- driving: W A S D or the arrow keys, Space to brake; on a touch screen, the pad
  const keys = new Set();
  const DRIVE_KEYS = { KeyW: 1, ArrowUp: 1, KeyS: 1, ArrowDown: 1, KeyA: 1, ArrowLeft: 1, KeyD: 1, ArrowRight: 1, Space: 1 };
  let drove = false;
  addEventListener("keydown", (e) => {
    if (!DRIVE_KEYS[e.code] || (e.target?.tagName === "INPUT" && !e.code.startsWith("Key")) || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  const pad = { x: 0, y: 0, id: null };
  const padEl = $("pad"), knob = $("knob");
  const padMove = (e) => {
    const r = padEl.getBoundingClientRect(), R0 = r.width / 2;
    let x = (e.clientX - r.left - R0) / R0, y = (e.clientY - r.top - R0) / R0;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    pad.x = x; pad.y = y; knob.style.transform = `translate(${x * R0 * 0.62}px, ${y * R0 * 0.62}px)`;
  };
  padEl.addEventListener("pointerdown", (e) => { pad.id = e.pointerId; padEl.setPointerCapture(e.pointerId); padMove(e); e.preventDefault(); });
  padEl.addEventListener("pointermove", (e) => { if (e.pointerId === pad.id) padMove(e); });
  const padUp = (e) => { if (e.pointerId !== pad.id) return; pad.id = null; pad.x = pad.y = 0; knob.style.transform = ""; };
  padEl.addEventListener("pointerup", padUp); padEl.addEventListener("pointercancel", padUp);
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);   // dead zone on the pad
  function driveInput() {
    const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
    let throttle = k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"), steer = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
    if (pad.id !== null) { throttle = -dz(pad.y); steer = dz(pad.x); }
    const input = { throttle, steer, brake: keys.has("Space") };
    if (!drove && (throttle || steer)) { drove = true; log("driving", { via: pad.id !== null ? "pad" : "keys" }); }
    return input;
  }
  window.__rover = () => ({ ...pose });   // for tests
  $("sun").onclick = () => { state.sunrise = !state.sunrise; $("sun").textContent = state.sunrise ? "Back to night" : "Sunrise"; };
  const setBase = (v) => { baseScale = 2 ** v; for (const [m, c, k] of glows) m.material.color.setRGB(...c.map((x) => x * k * Math.min(1, baseScale ** 0.5))); };
  $("gain").oninput = (e) => setBase(+e.target.value);
  if (qs.get("gain")) setBase(+qs.get("gain"));
  $("mem").textContent = `${N} × ${N} light grid, ${(hrc.bytes / 2 ** 20).toFixed(0)} MB`;

  function place() {
    const r = pose;
    roverG.position.set(r.x, 0, r.z); roverG.rotation.y = -r.heading;
    for (const w of frontWheels) w.rotation.y = -r.steer;
    const e = state.sunT;   // sunrise: elevation climbs from 0 to ~9 degrees
    const el = 0.002 + 0.16 * e, az = -0.6;
    sun.position.set(Math.cos(az) * Math.cos(el) * 200, Math.sin(el) * 200, Math.sin(az) * Math.cos(el) * 200);
    sun.intensity = 3.2 * smoothstep01(e * 3);
  }
  const smoothstep01 = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

  function resize() {
    const w = canvas.clientWidth || 1280, h = canvas.clientHeight || 720;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  if (STILL) {
    // headless Chromium here loses the device when a WebGPU canvas presents: render into a target and read it back
    const w = +(qs.get("w") || 1280), h = +(qs.get("h") || 720);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (qs.get("cam")) { const [x, y, z, tx, ty, tz] = qs.get("cam").split(",").map(Number); camera.position.set(x, y, z); controls.target.set(tx, ty, tz); controls.update(); }
    const rt = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });   // float32 cannot multisample
    pose = { ...loopPose(state.t), v: 0, steer: 0 };
    place(); light(state.t);
    for (let i = 0; i < 2; i++) { renderer.setRenderTarget(rt); renderer.render(scene, camera); }
    const raw = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h);
    const px = raw instanceof Uint16Array ? Float32Array.from(raw, THREE.DataUtils.fromHalfFloat) : raw;
    const img = new ImageData(w, h), ex = renderer.toneMappingExposure;
    const aces = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
    const srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = i;
      for (let c = 0; c < 3; c++) img.data[o + c] = 255 * srgb(aces(px[i + c] * ex * 0.6));
      img.data[o + 3] = 255;
    }
    const c2 = document.createElement("canvas"); c2.width = w; c2.height = h; c2.getContext("2d").putImageData(img, 0, 0);
    window.__png = c2.toDataURL("image/png"); window.__ready = true;
    return;
  }

  // Some phone browsers did not show the canvas until something else on the page repainted (the panel unfolding).
  // Size it again on the next frames and after half a second, and keep a small live readout outside the panel.
  resize(); addEventListener("resize", resize);
  visualViewport?.addEventListener("resize", resize);
  requestAnimationFrame(() => requestAnimationFrame(resize));
  setTimeout(resize, 500);
  let last = performance.now(), frames = 0, ms = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    state.t += dt;
    state.sunT += (state.sunrise ? 1 : -1) * dt * 0.25; state.sunT = Math.max(0, Math.min(1, state.sunT));
    const px = pose.x, pz = pose.z;
    step(pose, driveInput(), dt, obstacles(), LIM);
    place();
    if (state.follow) {   // carry the camera with the rover, gliding its target onto it; orbiting still works around it
      const k = 1 - Math.exp(-2.5 * dt);
      const mx = pose.x - px + (pose.x - controls.target.x) * k, mz = pose.z - pz + (pose.z - controls.target.z) * k;
      camera.position.x += mx; camera.position.z += mz; controls.target.x += mx; controls.target.z += mz;
    }
    const t0 = performance.now();
    light(state.t);
    controls.update();
    renderer.render(scene, camera);
    ms = 0.95 * ms + 0.05 * (performance.now() - t0);
    frames++;
    if (frames % 15 === 0) $("live").textContent = `${frames}`;
    if (frames === 1) log("first frame submitted", { w: canvas.width, h: canvas.height });
    if (frames % 60 === 0) { $("ms").textContent = `${frames} frames, ${ms.toFixed(1)} ms each (CPU side)`; if (frames === 120) log("timing", { N, ms: +ms.toFixed(2) }); }
  });
}

main().catch((err) => {
  $("error").textContent = String(err.message || err); $("error").hidden = false; $("panel").open = true;
  log("init failed", { error: String(err.stack || err) });
  window.__ready = "error";
});
