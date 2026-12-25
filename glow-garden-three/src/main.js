// Glow Garden, Three.js r187 + WebGPURenderer port of bevy-webgpu/src/main.rs.
// Bevy -> Three unit conversions are marked "conv:" and listed in NOTES.md.
import * as THREE from "three/webgpu";
import { pass, color, fog, exp, positionView } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { CSMShadowNode } from "three/addons/csm/CSMShadowNode.js";

const FOG = new THREE.Color().setRGB(0.02, 0.025, 0.06, THREE.SRGBColorSpace);
const MAX_ORBS = 48, ORB_LIFE = 9.0, RING = 12, TAU = Math.PI * 2;
// conv: Bevy's default camera exposure (EV100 9.7) scales scene lights by 1/(1.2 * 2^9.7) ~ 1/997.
// Bevy lumens -> candela = lm / (4 pi); Three PointLight.intensity is candela. Directional lux -> Three intensity.
const EXPOSURE = 1 / 997;
const lm = (v) => (v / (4 * Math.PI)) * EXPOSURE;
const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

export async function start(canvas, log = () => {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  await renderer.init();
  const backend = renderer.backend && renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2";
  if (backend !== "webgpu") { renderer.dispose(); throw Object.assign(new Error("Three.js fell back to WebGL2"), { code: "no-webgpu" }); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;   // Bevy: TonyMcMapface (not in Three); ACES Filmic is the nearest filmic curve
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = FOG;
  // Bevy FogFalloff::Exponential { density: 0.035 }: 1 - exp(-d * density). Three's FogExp2 is exp(-(d*density)^2), so use a node.
  scene.fogNode = fog(color(FOG), exp(positionView.length().mul(-0.035)).oneMinus());

  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1000);

  // Ambient: Bevy brightness 60 cd/m2 (x exposure) times albedo; Three ambient diffuse = I * albedo / pi.
  scene.add(new THREE.AmbientLight(srgb(0.5, 0.55, 1.0), 60 * EXPOSURE * Math.PI));

  // Key light with cascaded shadows: 4 cascades, first far bound 12, max distance 60.
  const sun = new THREE.DirectionalLight(srgb(1.0, 0.86, 0.7), 6000 * EXPOSURE);   // conv: 6000 lux
  sun.position.set(-8, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.shadowNode = new CSMShadowNode(sun, {
    cascades: 4, maxFar: 60, mode: "custom", lightMargin: 40,
    customSplitsCallback: (n, near, far, out) => {
      const first = 12, r = Math.pow(60 / first, 1 / (n - 1));
      for (let i = 0; i < n; i++) out.push(Math.min(1, (first * Math.pow(r, i)) / 60));
    },
  });
  scene.add(sun);

  const std = (o) => new THREE.MeshStandardMaterial(o);
  const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // Floor. reflectance 0.6 -> F0 = 0.16 * 0.6^2 = 0.0576 -> ior 1.63.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80),
    new THREE.MeshPhysicalMaterial({ color: srgb(0.05, 0.055, 0.08), roughness: 0.28, metalness: 0, ior: 1.63 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // Centrepiece: Torus::new(2.1, 2.7) = major 2.4, minor 0.3.
  const torus = shadowed(new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.3, 32, 96),
    std({ color: srgb(1.0, 0.78, 0.34), metalness: 1, roughness: 0.18 })));
  torus.position.set(0, 3.2, 0); scene.add(torus);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 5),
    std({ color: 0x000000, emissive: lin(14, 6, 1.6), roughness: 0.5 }));
  core.position.set(0, 3.2, 0); scene.add(core);
  const coreLight = new THREE.PointLight(srgb(1.0, 0.6, 0.25), lm(400000), 30, 2);
  coreLight.position.copy(core.position); scene.add(coreLight);

  // Material swatch ring.
  const ballGeo = new THREE.IcosahedronGeometry(0.75, 4);
  const balls = [];
  for (let i = 0; i < RING; i++) {
    const t = i / RING, a = t * TAU;
    const c = new THREE.Color().setHSL(t, 0.65, 0.55, THREE.SRGBColorSpace);
    const m = new THREE.Mesh(ballGeo, std({ color: c, metalness: i % 2 === 0 ? 1 : 0,
      roughness: 0.08 + 0.8 * (Math.floor(i / 2) / (RING / 2)) }));
    m.position.set(Math.cos(a) * 7.5, 1.2, Math.sin(a) * 7.5);
    shadowed(m); m.userData = { base: 1.2, phase: a }; scene.add(m); balls.push(m);
  }

  // Colonnade.
  const pillarGeo = new THREE.BoxGeometry(0.9, 7, 0.9), bandGeo = new THREE.BoxGeometry(0.95, 0.18, 0.95);
  const stone = std({ color: srgb(0.12, 0.13, 0.17), roughness: 0.7 });
  const neon = std({ color: 0x000000, emissive: lin(0.4, 4.0, 6.0), roughness: 0.5 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 10, x = Math.cos(a) * 18, z = Math.sin(a) * 18;
    const p = shadowed(new THREE.Mesh(pillarGeo, stone)); p.position.set(x, 3.5, z); scene.add(p);
    for (const h of [1.2, 3.6, 6.0]) { const b = new THREE.Mesh(bandGeo, neon); b.position.set(x, h, z); scene.add(b); }
  }

  // Wandering lights with bulbs.
  const bulbGeo = new THREE.IcosahedronGeometry(0.22, 3);
  const wanderers = [];
  [[1.0, 0.2, 0.75], [0.2, 0.7, 1.0]].forEach((rgb, i) => {
    const c = srgb(...rgb);
    const bulb = new THREE.Mesh(bulbGeo, std({ color: 0x000000, emissive: c.clone(), emissiveIntensity: 18, roughness: 0.5 }));
    const light = new THREE.PointLight(c, lm(250000), 22, 2);
    bulb.add(light); scene.add(bulb);
    wanderers.push({ obj: bulb, radius: 10.5 + i * 1.5, speed: i === 0 ? 0.32 : -0.24, phase: i * Math.PI, height: 1.6 + i * 1.2 });
  });

  // HDR + bloom. Bevy Bloom::NATURAL ~ intensity 0.15 with a wide low-frequency boost.
  const post = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode("output");
  post.outputNode = scenePassColor.add(bloom(scenePassColor, 0.15, 0.6, 0.0));

  // Orbit camera.
  const orbit = { yaw: 0.31, pitch: 0.34, dist: 15.0, idle: 0 };
  const g = { travelled: 0, pinch: null };
  let drag = { x: 0, y: 0 }, zoom = 1;
  const pointers = new Map();
  let downPos = null;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) g.travelled = 0;
    if (pointers.size >= 2) g.travelled = Infinity;
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 1) { drag.x += dx; drag.y += dy; g.travelled += Math.hypot(dx, dy); }
    else if (pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (g.pinch != null && span > 1) zoom *= g.pinch / span;
      g.pinch = span;
    }
  });
  const up = (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const was = pointers.size;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) g.pinch = null;
    if (was === 1 && e.type === "pointerup" && g.travelled <= 8) launch(e.clientX, e.clientY);
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? -e.deltaY : -e.deltaY / 100;
    zoom *= Math.pow(0.9, lines);
  }, { passive: false });

  function stepOrbit(dt) {
    if (drag.x !== 0 || drag.y !== 0 || zoom !== 1) orbit.idle = 0; else orbit.idle += dt;
    orbit.yaw -= drag.x * 0.006;
    orbit.pitch = Math.min(1.45, Math.max(0.05, orbit.pitch + drag.y * 0.005));
    orbit.dist = Math.min(40, Math.max(6, orbit.dist * zoom));
    drag.x = drag.y = 0; zoom = 1;
    if (orbit.idle > 4) orbit.yaw += 0.12 * Math.min(1, (orbit.idle - 4) / 2) * dt;
    const f = new THREE.Vector3(0, 2, 0);
    camera.position.set(Math.cos(orbit.pitch) * Math.sin(orbit.yaw), Math.sin(orbit.pitch), Math.cos(orbit.pitch) * Math.cos(orbit.yaw))
      .multiplyScalar(orbit.dist).add(f);
    camera.lookAt(f);
  }

  // Orbs.
  const orbGeo = new THREE.IcosahedronGeometry(0.32, 3);
  const orbs = [];
  let seed = 0x9E3779B9;
  const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return (seed >>> 8) / 16777216; };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function launch(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1));
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit) || hit.length() > 38) return;
    if (orbs.length >= MAX_ORBS) {
      let k = 0; orbs.forEach((o, i) => { if (o.age > orbs[k].age) k = i; });
      const [old] = orbs.splice(k, 1); scene.remove(old.mesh); old.mesh.material.dispose();
    }
    const glow = new THREE.Color().setHSL(rnd(), 0.9, 0.6, THREE.SRGBColorSpace).multiplyScalar(9);
    const mesh = new THREE.Mesh(orbGeo, std({ color: 0x000000, emissive: glow.clone(), roughness: 0.5 }));
    mesh.position.copy(hit).y += 0.4;
    scene.add(mesh);
    orbs.push({ mesh, glow, age: 0, vel: new THREE.Vector3((rnd() - 0.5) * 3, 9, (rnd() - 0.5) * 3) });
  }
  function stepOrbs(dtRaw) {
    const dt = Math.min(dtRaw, 1 / 20);
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i]; o.age += dt;
      if (o.age > ORB_LIFE) { scene.remove(o.mesh); o.mesh.material.dispose(); orbs.splice(i, 1); continue; }
      o.vel.y -= 14 * dt;
      o.mesh.position.addScaledVector(o.vel, dt);
      if (o.mesh.position.y < 0.32) { o.mesh.position.y = 0.32; o.vel.y = -o.vel.y * 0.62; o.vel.x *= 0.85; o.vel.z *= 0.85; }
      const fade = Math.min(1, Math.max(0, (ORB_LIFE - o.age) / 2));
      if (fade < 1) o.mesh.material.emissive.copy(o.glow).multiplyScalar(fade);
    }
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);

  const spinQ = new THREE.Quaternion(), spinE = new THREE.Euler();
  let last = performance.now(), elapsed = 0, frames = 0, fpsT = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.25); last = now; elapsed += dt;
    stepOrbit(dt);
    spinE.set(0.35 * dt, 0.6 * dt, 0, "XYZ"); spinQ.setFromEuler(spinE); torus.quaternion.premultiply(spinQ);
    for (const b of balls) b.position.y = b.userData.base + 0.45 * Math.sin(elapsed * 1.3 + b.userData.phase);
    for (const w of wanderers) {
      const a = w.phase + elapsed * w.speed, r = w.radius + 1.5 * Math.sin(elapsed * 0.7 + w.phase);
      w.obj.position.set(Math.cos(a) * r, w.height + 0.6 * Math.sin(elapsed * 1.1), Math.sin(a) * r);
    }
    stepOrbs(dt);
    post.render();
    frames++;
    if (now - fpsT >= 3000) { console.info(`glow-garden: fps ${(frames * 1000 / (now - fpsT)).toFixed(1)}`); frames = 0; fpsT = now; }
  }
  resize();
  await renderer.setAnimationLoop(frame);
  console.info("glow-garden: scene built");
  return { backend };
}
