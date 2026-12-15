# Glow Garden on Three.js

Glow Garden is a small 3D scene (a gold ring around a glowing core, a ring of spheres in different metals and
plastics, pillars with glowing bands, two moving coloured lights, and orbs you launch by tapping the floor). It was first
built with the Bevy game engine in [`bevy-webgpu/`](../bevy-webgpu/RESULTS.md); this directory is the same scene in Three.js r187,
so the engines can be compared on download size and frame rate (the Babylon.js version is in
[`glow-garden-babylon/`](../glow-garden-babylon/README.md)).
Live page: https://austegard.com/experiments/glow-garden-three/web/. It needs WebGPU. Frame rates on real devices have not been measured yet; open the page with `?log=1` on
a device connected to the GPU bridge and it reports them through `relay.js`.

Setup: `npm install`, then `./build.sh`.

It uses Three's WebGPU renderer (`three/webgpu`) and TSL, Three's shading language written as JavaScript nodes. `./build.sh` bundles
`src/main.js` with esbuild (ESM, minified) into `web/app.js` and writes `results/build.json`.
Smoke test: `HEADFUL=1 xvfb-run -a -s "-screen 0 1280x800x24" node test/smoke.mjs OUTDIR`.

## One-to-one from Bevy
- Meshes, sizes, positions, counts: floor 80x80, torus (Bevy inner 2.1/outer 2.7 = major 2.4, minor 0.3), core
  ico sphere 0.9, 12 swatch spheres on a 7.5 ring (HSL colour, alternating metal, roughness sweep, bob), 10 pillars
  at radius 18 with 3 neon bands, two wandering bulbs, orb sphere 0.32.
- Colours, roughness, metalness, emissive values (14/6/1.6, 0.4/4/6, bulb colour x18, orb HSL x9), spin, bob and wander maths.
- Orbit camera: start yaw 0.31, pitch 0.34, dist 15, focus (0,2,0), clamps pitch 0.05..1.45, dist 6..40, drag 0.006/0.005,
  wheel 0.9^lines, pinch ratio, idle drift after 4 s eased over 2 s at 0.12 rad/s. FOV 45.
- Orbs: click/tap (travel <= 8 px) ray to the floor plane, launch speed 9 up, gravity 14, bounce 0.62, 0.85 horizontal damping,
  9 s life, emissive fade over the last 2 s, cap 48 (oldest retired), dt clamp 1/20.
- Cascaded shadows: `CSMShadowNode`, 4 cascades, first bound 12, max distance 60.
- The page is the same as Bevy's: `relay.js` logging, a `build.json` check that reloads a stale cached page, `gpu-diag.js`
  (logs WGSL compile errors with their source lines), and a WebGPU check. If Three would fall back to WebGL2, the page
  shows the failure message instead of running.

## Approximated
- Light units: Bevy is physical with EV100 9.7 exposure (1/997). Point lm -> candela = lm/4pi x 1/997 (400000 -> 31.9 cd,
  250000 -> 19.9 cd); sun 6000 lux -> 6.02; ambient 60 cd/m2 -> 0.06, times pi because Three's
  ambient light is divided by pi in its shading. Light radius (soft spheres) is dropped; range maps to `distance`.
- Tonemapper: Bevy uses its TonyMcMapface filmic curve, which Three lacks; ACES Filmic is used.
- Bloom: Bevy `Bloom::NATURAL` -> Three `BloomNode` strength 0.15, radius 0.6, threshold 0 (tuned by eye).
- Fog: Bevy exponential `1 - exp(-d*0.035)` done with a TSL fog node (Three's FogExp2 is squared). Bevy's directional
  in-scatter tint on the fog is not reproduced.
- Floor reflectance 0.6 (F0 0.0576) -> `MeshPhysicalMaterial.ior` 1.63.
- Shadows use PCF filtering; MSAA via `antialias: true`.
- The initial torus angle differs (Bevy's spin phase depends on frame timing).

## Numbers
- Download (html + app.js; relay.js and gpu-diag.js excluded): see `results/build.json`. On 2026-12-15: 1,022,110 raw / 266,416 gzip -9 bytes
  (app.js 1,016,633 / 263,811).
- SwiftShader (CPU) under Xvfb: about 2-3 fps at 1100x700. A sanity number only, not a performance measure.
