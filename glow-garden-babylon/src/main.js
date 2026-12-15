import "@babylonjs/core/Meshes/instancedMesh.js";
import "@babylonjs/core/Engines/abstractEngine.js";
import "@babylonjs/core/Engines/thinWebGPUEngine.js";
// Glow Garden, ported from the Bevy scene (bevy-webgpu/src/main.rs) to Babylon.js 9.40 on WebGPUEngine.
// Right-handed system, Y up, same coordinates as Bevy. Unit conversions are listed in NOTES.md.
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector.js";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color.js";
import { TargetCamera } from "@babylonjs/core/Cameras/targetCamera.js";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight.js";
import { PointLight } from "@babylonjs/core/Lights/pointLight.js";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight.js";
import { CascadedShadowGenerator } from "@babylonjs/core/Lights/Shadows/cascadedShadowGenerator.js";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial.js";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder.js";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration.js";

const FOG = [0.02, 0.025, 0.06];          // sRGB, as in Bevy
const MAX_ORBS = 48, ORB_LIFE = 9.0, RING = 12, TAU = Math.PI * 2;

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function hsl(h, s, l) { // h in degrees; returns sRGB [r,g,b] like Bevy's Color::hsl
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = (h / 60) % 6, x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}
const lin = (rgb) => rgb.map(srgbToLinear);

export async function start(canvas, log) {
  const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true, powerPreference: "high-performance" });
  await engine.initAsync();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(...lin(FOG), 1);
  scene.fogMode = Scene.FOGMODE_EXP;
  scene.fogDensity = 0.035;
  scene.fogColor = new Color3(...lin(FOG));
  scene.skipPointerMovePicking = true;

  // Camera
  const camera = new TargetCamera("cam", new Vector3(0, 5, 15), scene);
  camera.fov = Math.PI / 4; camera.minZ = 0.1; camera.maxZ = 150;
  const focus = new Vector3(0, 2, 0);
  const orbit = { yaw: 0.31, pitch: 0.34, dist: 15, idle: 0 };

  // Materials (Bevy StandardMaterial -> PBRMaterial)
  const pbr = (name, o) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = new Color3(...(o.base || [0, 0, 0]));          // sRGB in, Babylon converts
    m.metallic = o.metallic ?? 0; m.roughness = o.roughness ?? 0.5;
    m.metallicF0Factor = o.f0 ?? 0.5;
    if (o.emissive) m.emissiveColor = new Color3(...o.emissive);   // linear HDR
    m.maxSimultaneousLights = 6;
    m.environmentIntensity = 0;
    return m;
  };

  // Bevy: illuminance 6000 lx, exposure ev100 9.7 => 6.0 in scene units; /pi for Babylon => ~1.9.
  const sun = new DirectionalLight("sun", new Vector3(8, -10, -6).normalize(), scene);
  sun.position = new Vector3(-8, 10, 6);
  sun.diffuse = new Color3(...lin([1.0, 0.86, 0.7])); sun.specular = sun.diffuse; sun.intensity = 8;
  const amb = new HemisphericLight("amb", new Vector3(0, 1, 0), scene);
  amb.diffuse = amb.groundColor = new Color3(...lin([0.5, 0.55, 1.0])); amb.specular = Color3.Black(); amb.intensity = 0.4;

  const shadowCasters = [];
  const floor = MeshBuilder.CreateGround("floor", { width: 80, height: 80 }, scene);
  floor.material = pbr("floor", { base: [0.05, 0.055, 0.08], roughness: 0.28, f0: 0.72 }); // reflectance 0.6
  floor.receiveShadows = true;

  // Centrepiece: torus (inner 2.1, outer 2.7 => major 2.4, minor 0.3)
  const torus = MeshBuilder.CreateTorus("torus", { diameter: 4.8, thickness: 0.6, tessellation: 64 }, scene);
  torus.material = pbr("gold", { base: [1.0, 0.78, 0.34], metallic: 1, roughness: 0.18 });
  torus.position.set(0, 3.2, 0); torus.rotationQuaternion = Quaternion.Identity();
  shadowCasters.push(torus);
  const core = MeshBuilder.CreateIcoSphere("core", { radius: 0.9, subdivisions: 6, flat: false }, scene);
  core.material = pbr("core", { emissive: [14, 6, 1.6] });
  core.position.set(0, 3.2, 0);
  // Bevy 400000 lm => 31831 cd; x exposure 1/997 => 31.9; /pi => ~10
  const coreLight = new PointLight("coreLight", new Vector3(0, 3.2, 0), scene);
  coreLight.diffuse = coreLight.specular = new Color3(...lin([1.0, 0.6, 0.25])); coreLight.intensity = 50; coreLight.radius = 0.9; coreLight.range = 30;

  // Material swatch ring
  const balls = [];
  for (let i = 0; i < RING; i++) {
    const t = i / RING, angle = t * TAU;
    const b = MeshBuilder.CreateIcoSphere("ball" + i, { radius: 0.75, subdivisions: 5, flat: false }, scene);
    b.material = pbr("ball" + i, { base: hsl(t * 360, 0.65, 0.55), metallic: i % 2 === 0 ? 1 : 0,
      roughness: 0.08 + 0.8 * (Math.floor(i / 2) / (RING / 2)) });
    b.position.set(Math.cos(angle) * 7.5, 1.2, Math.sin(angle) * 7.5);
    b.receiveShadows = true; shadowCasters.push(b);
    balls.push({ mesh: b, phase: angle });
  }

  // Colonnade: instances of one pillar and one band mesh
  const stone = pbr("stone", { base: [0.12, 0.13, 0.17], roughness: 0.7 });
  const neon = pbr("neon", { emissive: [0.4, 4.0, 6.0] });
  const pillar = MeshBuilder.CreateBox("pillar", { width: 0.9, height: 7, depth: 0.9 }, scene);
  const band = MeshBuilder.CreateBox("band", { width: 0.95, height: 0.18, depth: 0.95 }, scene);
  pillar.material = stone; band.material = neon;
  pillar.position.set(Math.cos(Math.PI / 10) * 18, 3.5, Math.sin(Math.PI / 10) * 18);   // i = 0 is the mesh itself
  for (const h of [3.6, 6.0]) { const q = band.clone("b0_" + h); q.position.set(pillar.position.x, h, pillar.position.z); }
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 10, bx = Math.cos(a) * 18, bz = Math.sin(a) * 18;
    const p = pillar.createInstance("p" + i); p.position.set(bx, 3.5, bz);
    for (const h of [1.2, 3.6, 6.0]) { const q = band.createInstance("b" + i + "_" + h); q.position.set(bx, h, bz); }
  }
  band.position.set(pillar.position.x, 1.2, pillar.position.z);
  pillar.receiveShadows = true; shadowCasters.push(pillar);

  // Two wandering coloured lights with bulbs. Bevy 250000 lm => ~6.3
  const wanderers = [];
  [[1.0, 0.2, 0.75], [0.2, 0.7, 1.0]].forEach((rgb, i) => {
    const l = lin(rgb);
    const bulb = MeshBuilder.CreateIcoSphere("bulb" + i, { radius: 0.22, subdivisions: 4, flat: false }, scene);
    bulb.material = pbr("bulb" + i, { emissive: l.map((v) => v * 18) });
    const light = new PointLight("pl" + i, Vector3.Zero(), scene);
    light.diffuse = light.specular = new Color3(...l); light.intensity = 32; light.radius = 0.22; light.range = 22;
    wanderers.push({ bulb, light, radius: 10.5 + i * 1.5, speed: i === 0 ? 0.32 : -0.24, phase: i * Math.PI, height: 1.6 + i * 1.2 });
  });

  // Cascaded shadows (Bevy: max distance 60, first cascade far bound 12)
  const sg = new CascadedShadowGenerator(2048, sun);
  sg.numCascades = 4; sg.shadowMaxZ = 60; sg.lambda = 0.6; sg.cascadeBlendPercentage = 0.1;
  sg.bias = 0.002; sg.normalBias = 0.02; sg.filteringQuality = CascadedShadowGenerator.QUALITY_MEDIUM;
  sg.usePercentageCloserFiltering = true; sg.stabilizeCascades = true;
  for (const m of shadowCasters) sg.addShadowCaster(m);

  // HDR + bloom + filmic tonemapping (Bevy: HDR, Bloom::NATURAL, TonyMcMapface)
  const pipe = new DefaultRenderingPipeline("pipe", true, scene, [camera]);
  pipe.samples = 4;
  pipe.bloomEnabled = true; pipe.bloomThreshold = 0.9; pipe.bloomWeight = 0.35; pipe.bloomKernel = 64; pipe.bloomScale = 0.5;
  pipe.imageProcessingEnabled = true;
  const ip = pipe.imageProcessing;
  ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; ip.exposure = 1; ip.contrast = 1;

  // Orbs
  const orbMesh = MeshBuilder.CreateIcoSphere("orb", { radius: 0.32, subdivisions: 4, flat: false }, scene);
  orbMesh.isVisible = false;
  const orbs = [];
  let seed = 0x9E3779B9 >>> 0;
  const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return (seed >>> 8) / 16777216; };

  function dropOrb(px, py) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((px - rect.left) / rect.width) * 2 - 1, ny = 1 - ((py - rect.top) / rect.height) * 2;
    const fwd = focus.subtract(camera.position).normalize();
    const right = Vector3.Cross(fwd, Vector3.Up()).normalize(), upv = Vector3.Cross(right, fwd);
    const th = Math.tan(camera.fov / 2), asp = rect.width / rect.height;
    const dir = fwd.add(right.scale(nx * th * asp)).add(upv.scale(ny * th)).normalize();
    if (Math.abs(dir.y) < 1e-6) return;
    const d = -camera.position.y / dir.y;
    if (d <= 0) return;
    const hit = camera.position.add(dir.scale(d));
    if (hit.length() > 38) return;
    if (orbs.length >= MAX_ORBS) {
      let oi = 0; for (let i = 1; i < orbs.length; i++) if (orbs[i].age > orbs[oi].age) oi = i;
      removeOrb(oi);
    }
    const glow = lin(hsl(rnd() * 360, 0.9, 0.6)).map((v) => v * 9);
    const spread = new Vector3(rnd() - 0.5, 0, rnd() - 0.5).scale(3);
    const mesh = orbMesh.clone("orb"); mesh.isVisible = true;
    mesh.material = pbr("orbm", { emissive: glow });
    mesh.position.copyFrom(hit); mesh.position.y += 0.4;
    orbs.push({ mesh, vel: new Vector3(0, 9, 0).add(spread), age: 0, glow });
  }
  function removeOrb(i) { const o = orbs[i]; o.mesh.material.dispose(); o.mesh.dispose(); orbs.splice(i, 1); }

  // Input: one gesture model for mouse and touch, via pointer events
  const ptrs = new Map();
  const gesture = { travelled: 0, pinch: null };
  let dragAcc = { x: 0, y: 0 }, zoomAcc = 1;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) gesture.travelled = 0;
    if (ptrs.size >= 2) gesture.travelled = Infinity;
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { dragAcc.x += dx; dragAcc.y += dy; gesture.pinch = null; }
    else if (ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()]; const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.pinch != null && span > 1) zoomAcc *= gesture.pinch / span;
      gesture.pinch = span;
    }
  });
  const release = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const wasOne = ptrs.size === 1; ptrs.delete(e.pointerId);
    if (ptrs.size < 2) gesture.pinch = null;
    if (e.type === "pointerup" && wasOne && gesture.travelled <= 8) dropOrb(e.clientX, e.clientY);
  };
  canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const lines = -(e.deltaMode === 1 ? e.deltaY : e.deltaY / 100);
    zoomAcc *= Math.pow(0.9, lines);
  }, { passive: false });

  let elapsed = 0, fpsNext = 3, last = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    const now = performance.now(); const rawDt = Math.min((now - last) / 1000, 0.25); last = now;
    elapsed += rawDt; const s = elapsed;

    const drag = dragAcc, zoom = zoomAcc; dragAcc = { x: 0, y: 0 }; zoomAcc = 1;
    gesture.travelled += Math.hypot(drag.x, drag.y);
    if (drag.x || drag.y || zoom !== 1) orbit.idle = 0; else orbit.idle += rawDt;
    orbit.yaw -= drag.x * 0.006;
    orbit.pitch = Math.min(1.45, Math.max(0.05, orbit.pitch + drag.y * 0.005));
    orbit.dist = Math.min(40, Math.max(6, orbit.dist * zoom));
    if (orbit.idle > 4) orbit.yaw += 0.12 * Math.min((orbit.idle - 4) / 2, 1) * rawDt;
    camera.position.set(
      focus.x + Math.cos(orbit.pitch) * Math.sin(orbit.yaw) * orbit.dist,
      focus.y + Math.sin(orbit.pitch) * orbit.dist,
      focus.z + Math.cos(orbit.pitch) * Math.cos(orbit.yaw) * orbit.dist);
    camera.setTarget(focus);

    // torus spin: world-space rotation, Bevy's (0.35, 0.6, 0) rad/s
    const q = Quaternion.RotationAxis(Vector3.Right(), 0.35 * rawDt).multiply(Quaternion.RotationAxis(Vector3.Up(), 0.6 * rawDt));
    torus.rotationQuaternion = q.multiply(torus.rotationQuaternion).normalize();
    for (const b of balls) b.mesh.position.y = 1.2 + 0.45 * Math.sin(s * 1.3 + b.phase);
    for (const w of wanderers) {
      const a = w.phase + s * w.speed, r = w.radius + 1.5 * Math.sin(s * 0.7 + w.phase);
      w.light.position.set(Math.cos(a) * r, w.height + 0.6 * Math.sin(s * 1.1), Math.sin(a) * r);
      w.bulb.position.copyFrom(w.light.position);
    }
    const dt = Math.min(rawDt, 1 / 20);
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i]; o.age += dt;
      if (o.age > ORB_LIFE) { removeOrb(i); continue; }
      o.vel.y -= 14 * dt;
      o.mesh.position.addInPlace(o.vel.scale(dt));
      if (o.mesh.position.y < 0.32) {
        o.mesh.position.y = 0.32; o.vel.y = -o.vel.y * 0.62; o.vel.x *= 0.85; o.vel.z *= 0.85;
      }
      const fade = Math.min(1, Math.max(0, (ORB_LIFE - o.age) / 2));
      if (fade < 1) o.mesh.material.emissiveColor.set(o.glow[0] * fade, o.glow[1] * fade, o.glow[2] * fade);
    }
    if (elapsed >= fpsNext) { fpsNext = elapsed + 3; console.info(`glow-garden: fps ${engine.getFps().toFixed(1)}`); }
  });

  engine.runRenderLoop(() => scene.render());
  addEventListener("resize", () => engine.resize());
  log("glow-garden: scene built");
  return { engine, scene };
}
