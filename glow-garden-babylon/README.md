# Glow Garden on Babylon.js

Glow Garden is a small 3D scene (a gold ring around a glowing core, a ring of spheres in different metals and
plastics, pillars with glowing bands, two moving coloured lights, and orbs you launch by tapping the floor). It was first
built with the Bevy game engine in [`bevy-webgpu/`](../bevy-webgpu/RESULTS.md); this directory is the same scene in Babylon.js 9.40,
so the engines can be compared on download size and frame rate (the Three.js version is in
[`glow-garden-three/`](../glow-garden-three/README.md)).
Live page: https://austegard.com/experiments/glow-garden-babylon/web/. It needs WebGPU. Frame rates on real devices have not been measured yet; open the page with `?log=1` on
a device connected to the GPU bridge and it reports them through `relay.js`.

Setup: `npm install`, then `./build.sh`.

It uses `@babylonjs/core` 9.40.0 with `WebGPUEngine` only, no WebGL fallback. The page is the same as Bevy's: `relay.js`
logging, a `build.json` check that reloads a stale cached page, `gpu-diag.js` and a WebGPU check.
Build: `./build.sh` (esbuild, ESM, minified; the source imports individual module files so unused parts of Babylon stay out) -> `web/app.js`, sizes in `results/build.json`.
Test: `HEADFUL=1 xvfb-run -a -s "-screen 0 1280x800x24" node test/smoke.mjs OUTDIR`.

## Maps one to one
- Coordinates (right-handed, Y up via `scene.useRightHandedSystem`), all mesh sizes and positions, the ring of 12 spheres
  (hue, metallic on even index, roughness 0.08..0.8), 10 pillars with 3 neon bands (as instances), the two wandering lights
  and bulbs, bob, torus spin (world-space (0.35, 0.6, 0) rad/s), floor 80x80.
- Colours: sRGB inputs converted by Babylon; HDR emissive values (14,6,1.6), (0.4,4,6), bulb colour x18, orb colour x9 are linear, as in Bevy.
- Camera: the same orbit maths as Bevy (yaw 0.31, pitch 0.34, dist 15, focus (0,2,0), fov 45 deg vertical, pitch clamp 0.05..1.45,
  dist clamp 6..40, 0.006/0.005 rad per px, wheel 0.9^lines, pinch ratio, idle drift 0.12 rad/s after 4 s eased over 2 s).
  It drives a `TargetCamera`.
- Orbs: tap = release with <= 8 px travel, ray against y=0, reject beyond radius 38, launch velocity 9 up plus spread,
  gravity 14, bounce 0.62, horizontal damping 0.85, 9 s life, emissive fades over the last 2 s, cap 48 (oldest removed first),
  same xorshift RNG. Pointer events cover mouse, one finger and two-finger pinch (a pinch is never a tap).
- Fog: exponential, density 0.035, same colour as the clear colour. HDR pipeline, 4x MSAA.

## Approximated
- Light units. Bevy values pass through exposure ev100 9.7 (1/997). Sun 6000 lx -> 6.0, point 400000 lm -> 31.9, 250000 lm -> 20.
  Babylon takes unitless intensities, set by eye to sun 8, core 50, wanderers 32 and
  hemispheric ambient 0.4 (Bevy's ambient 60), above the converted values because Babylon point lights give no broad "sphere light" highlight. Light `radius` is set to the Bevy radius.
- Tonemapper: Bevy TonyMcMapface -> Babylon ACES. Bloom: Bevy `Bloom::NATURAL` -> `DefaultRenderingPipeline` bloom
  (threshold 0.9, weight 0.35, kernel 64). Not pixel equal; the ring glow is a bit tighter.
- Shadows: `CascadedShadowGenerator`, 4 cascades, max z 60, lambda 0.6, PCF; Bevy's "first cascade far bound 12" has no direct equivalent (lambda splits instead).
- Not available in Babylon: Bevy's directional-light fog scatter (warm haze toward the sun).
- Reflectance: Bevy 0.5/0.6 -> `metallicF0Factor` 0.5/0.72. No environment texture (Bevy has none either), so the gold ring only reflects the lights and looks darker on its far side than in Bevy.
- The floor glow under the core is dimmer than in Bevy's preview image (`og/bevy-webgpu.jpg`).
- Build: `build.mjs` marks every `@babylonjs/core` module as having side effects. Babylon 9's package.json says most are pure, and esbuild then drops the
  `Engines/*` initialisers ("Class extends value undefined"). Cost about 7 KB. `Meshes/instancedMesh.js` is imported explicitly for instances.

## Numbers
- Page downloads: `index.html` + `app.js` only. Babylon fetches nothing else at runtime. See `results/build.json`
  (app.js about 2.71 MB raw, 645 KB gzip -9).
- SwiftShader (CPU) in Xvfb at 1100x700: about 1.7 to 2.1 fps. Sanity number only; the Bevy build got about 1 fps there.
