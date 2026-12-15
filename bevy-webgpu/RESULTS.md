# Glow Garden: a Bevy scene on WebGPU

Glow Garden is a small 3D scene written in Rust with the Bevy game engine, compiled to WebAssembly and drawn in the
browser with WebGPU. Live page: https://austegard.com/experiments/bevy-webgpu/web/. It needs a browser with WebGPU
(current Chrome and Edge, Safari 26, Firefox on Windows and macOS); without it the page says so and loads nothing,
because the build leaves Bevy's WebGL2 fallback out.

## Answer

The question was whether a Claude Code cloud container (4 vCPUs, 15 GB RAM, no GPU) can build a game engine's scenes
for WebGPU in the browser. For Unreal Engine the research says no, and it was not attempted: Epic ships no web target
for UE5, and its documentation recommends 32 GB of RAM and a discrete GPU. Bevy, an open-source Rust engine, does
build here. The release build compiled every crate on the 4 vCPUs in
406 s (6 min 46 s) <!-- @evidence[[results/build.json#release_build_s]] -->; a type-check had downloaded them first. The page downloads
5.89 MB <!-- @evidence[[results/build.json#wasm_gz_mb]] --> of WebAssembly gzipped once binaryen's `wasm-opt` has
shrunk it, or 8.07 MB without that step.

In the container the scene renders under SwiftShader, Chromium's CPU implementation of WebGPU, at about
1.1 frames per second <!-- @evidence[[results/build.json#swiftshader_fps]] -->. That number measures the CPU
rasteriser. No real GPU has run the scene yet; a frame rate from a phone or laptop would complete the answer.

## Findings

1. **Unreal was ruled out on research, not on a trial.** Epic's Linux editor exists, but its documentation recommends
   32 GB of RAM and a discrete GPU, and the source is a private GitHub repository that opens only to an account
   linked to an Epic login. Epic has had no web export since HTML5 was removed in UE 4.24. The two UE5-to-WebGPU
   routes found come from third parties: Wonder Interactive's Strata, a cloud build service with no published pricing, and a
   community 5.8.3 fork with no stated license ([`unreal-notes.md`](unreal-notes.md), sources dated, 2026-12-14).
2. **Bevy 0.20 builds for WebGPU with two feature flags and no browser-specific scene code.** The flags are `web` and
   `webgpu`, with `default-features = false` so `webgl2` stays off. In the Rust code, only the window's
   `canvas` and `fit_canvas_to_parent` settings tie it to a page (`Cargo.toml`, `src/main.rs`); iOS also needs the
   shader rewrite in Finding 6, which lives in the page's JavaScript.
3. **The module is 21.7 MB, 5.89 MB gzipped, after `wasm-opt -Os`.** Without wasm-opt it is 47.3 MB, 8.07 MB
   gzipped (`results/build.json`).
4. **Ubuntu's binaryen package (v108) breaks the build.** Binaryen is the toolkit that ships `wasm-opt`. Version 108
   corrupted the function table that wasm-bindgen fills at start-up, and the page threw
   `WebAssembly.Table.set(): Argument 1 is invalid for table`. Version 132 from npm works. Only those two versions
   were tried; `build.sh` skips wasm-opt below v116, a cut-off chosen between them, not measured.
5. **Headless Chromium loses the WebGPU device on this scene; a normal Chromium window on a virtual display
   renders it.** With the SwiftShader flags that work for hand-written WebGPU pages, headless mode reported "A valid
   external Instance reference no longer exists" and Bevy quit on `DeviceLost`. The same browser and flags, run with
   a window on an Xvfb virtual display, drew every frame (`test/smoke.mjs`).

6. **WebKit rejects Bevy 0.20's PBR shader; a source rewrite in the page fixes it.** On an iPhone (Chrome on
   iOS 27.2.1, which runs WebKit's WebGPU) the scene stopped with "Fragment module is invalid". The browser's own
   compile message was "'texture_2d<f32>' cannot be used as the type of a 'let'", at
   `let texture = …base_color_texture;` in the 1,330-line StandardMaterial fragment shader. `web/wgsl-compat.js`
   rewrites each shader's source as the page hands it to the browser, removing the 8 such `let`s in that shader, the
   only one of the scene's 27 that has them; Chromium renders identically with and without it. The browser's message
   and line came from `web/gpu-diag.js`, which logs each shader's compile errors. With the rewrite the iPhone renders
   the scene at 50 to 67 fps across three loads (2026-12-15). The same scene ported to Three.js
   ([`glow-garden-three/`](../glow-garden-three/README.md)) and Babylon.js
   ([`glow-garden-babylon/`](../glow-garden-babylon/README.md)) holds 60 fps on the same phone, which looks like the
   screen's 60 Hz cap, so these numbers do not rank the engines.

## Method

The scene (`src/main.rs`) uses Bevy's physically based renderer: a metallic torus around a glowing sphere that
carries a point light, twelve spheres stepping through metalness and roughness, ten pillars with glowing bands, two
moving coloured point lights, one directional light with cascaded shadow maps, HDR with bloom, the TonyMcMapface
tone mapper and exponential fog. Bevy's entity-component-system scheduler runs the rest: an orbit camera (mouse
drag, wheel, one-finger drag, pinch) that drifts after 4 idle seconds, and orbs that a click or tap on the floor
launches, with gravity, bounce and a fade, capped at 48. Touch input is written but untested, because no phone has
opened the page yet. The orbit camera is about 60 lines of the scene's own code; Bevy's built-in pan-orbit
controller requires its picking (pointer hit-test) plugins, which this build leaves out.

`build.sh` runs `cargo build --release --target wasm32-unknown-unknown` with whole-program link-time optimisation and
`opt-level = "s"`, then `wasm-bindgen --target web`, then wasm-opt when a recent one is on `WASM_OPT`. It stops if
the installed `wasm-bindgen` differs from the version in `Cargo.lock`, because a mismatched pair produces a module
that will not load. The page (`web/index.html`) checks for a WebGPU adapter before loading anything and streams the
module behind a progress bar. Opened with `?log=1`, it sends its console, errors and Bevy's frame-rate line (every
3 seconds) to the repository Oskar's devices report into, through the shared `gpu-bridge/web/relay.js`.

`test/smoke.mjs` serves the repository, opens the page in Chromium on SwiftShader, waits for the engine, clicks the
floor three times, drags the camera, and saves three screenshots and the console log to the directory it is given.
Run it as `HEADFUL=1 xvfb-run -a node test/smoke.mjs OUTDIR`. The preview image `og/bevy-webgpu.jpg` at the
repository root is its first screenshot at 1200×630.

Container: 4 vCPUs, 15 GB RAM, no GPU, Rust 1.100.1, Bevy 0.20.1, wasm-bindgen 0.2.130.

## Log

### 2026-12-14: can the Unreal Engine make WebGPU scenes here?

Oskar asked: "Is the unreal engine available for linux? if so could you run it in your environment and produce
games/scenes with it -- which we could run in the webgpu?" A research subagent found no official web target and only
the two third-party routes in Finding 1 (`unreal-notes.md`). The container has 15 GB of RAM against Epic's
recommended 32 GB and no GPU, so Claude Code recommended a web-native engine. Oskar chose Bevy: "build a sample scene
with Bevy".

### 2026-12-14: Glow Garden

The scene was written against Bevy 0.20.1 by reading the crate sources for names that changed since earlier
releases (`Hdr` is a camera component, `GlobalAmbientLight` is the ambient-light resource, lights take
`shadow_maps_enabled`). The wasm32 type-check passed first time, 2 min 07 s cold. The first release build took
6 min 46 s.

The first page load failed at start-up because the system wasm-opt (binaryen v108) had broken the function table.
Without wasm-opt the module was 47.3 MB (8.07 MB gzipped) and started. Headless Chromium then lost the device; a
windowed Chromium under Xvfb rendered the scene at about 1 fps on SwiftShader, with shadows, bloom, fog and orbs
visible. Bevy also logged that it skipped screen-space ambient occlusion, because SwiftShader offers fewer than 5
storage textures per shader stage; the scene does not turn that effect on, so nothing visible changed.

The first camera position sat outside the ring of pillars with one pillar in front, so the pillars moved out to
radius 18 and the camera starts at distance 15 between two of them. The rebuild after that edit took 3 min 15 s,
with binaryen v132: 21.7 MB, 5.89 MB gzipped.

### 2026-12-15: the iPhone failure

Oskar: "Bevy worked great on a laptop but fails on Chrome in iOS". The relay log from the iPhone showed the scene
starting and Bevy quitting 10 s later on "Fragment module is invalid", with no shader named. `web/gpu-diag.js` now
wraps `createShaderModule` and logs each module's compile errors with the browser's message and the source lines
around it; the page shows the message instead of a frozen frame. The next iPhone load named the cause (Finding 6).
Dumping the 27 shader modules from Chromium (`DUMP_WGSL=1`, `?nocompat`) found the pattern in one of them, and
`web/wgsl-compat.js` rewrites it before compilation.
