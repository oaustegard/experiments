# arcward-webkit-fix — Arcward's multiple-scattering shader on WebKit

[Arcward](https://arcward.app) is Paul Kinlan's walkable ringworld, built on WebGPU (source:
[PaulKinlan/ring-world](https://github.com/PaulKinlan/ring-world)). Oskar Austegard, who runs this repository, asked why it works in
Chrome on a computer but not in Chrome on an iPhone, which runs on Apple's WebKit engine, and
whether its Chrome-specific parts could be made to work in WGSL, WebGPU's shading language. This
directory holds the investigation and an unofficial copy of the game with the one fix it found:
**[austegard.com/experiments/arcward-webkit-fix/web/](https://austegard.com/experiments/arcward-webkit-fix/web/)**.
The copy is up only to show the fix. It comes down on request; open an issue on
[oaustegard/experiments](https://github.com/oaustegard/experiments/issues).

## Answer

Arcward uses no Chrome-only WebGPU features. It requests `shader-f16`, `timestamp-query` and
`texture-compression-bc` only when the adapter offers them, and every f16 shader has an f32
fallback. The Chrome-only JavaScript APIs it touches (`performance.memory`,
`measureUserAgentSpecificMemory`, `ReportingObserver`, pointer lock's `unadjustedMovement`) are
all feature-checked.

On WebKit one shader fails to compile, the one that builds the multiple-scattering lookup table
in the `atmosphere-hifi` pass. WebKit rejects its `workgroupBarrier()` with "requires uniform
control flow", the rule that every thread in a workgroup must reach a barrier. The shader returns
early when its workgroup id is past `textureDimensions()` of a storage texture, and WebKit treats
that size as varying between threads. The WGSL spec, Tint (Chrome) and naga (Firefox) treat it as
uniform. Only Chrome for iOS was measured; Safari and every other iOS browser use the same
engine. Removing the early return fixes it. The pass dispatches exactly one workgroup per
texel, so no workgroup lies outside the texture and the return was never taken.

The shader fix restores one rendering pass; Arcward skips a pass that fails to initialise and
carries on, so that shader alone did not stop the game on an iPhone. What did was a second WebKit
difference: each of the game's workers runs its own script twice there, so the render worker
started two renderers on one canvas and most frames failed. With each worker started once, the
copy draws on an iPhone without GPU errors. Some controls and sound still do not work there (see
the open problems below).

## Findings

Measured on Oskar's iPhone (iOS 27.2.1, Chrome iOS 158, WebKit) through the GPU bridge
(`../gpu-bridge/`), which sends jobs to a page open on the phone and returns what they report:

- **Replay of the mobile path.** `tools/record.js` loads arcward.app in Chromium emulating an
  iPhone (the site's mobile path), with `shader-f16` reported as present because the iPhone's adapter offers it, and records every `createShaderModule`,
  bind-group and pipeline layout, pipeline, texture and canvas configuration. Deduplicated, that is
  71 shader modules, 169 pipelines and 173 textures. `tools/replay-job.js` recreated each on the
  iPhone under error scopes: 70/71 modules and 168/169 pipelines compiled, no texture or canvas
  call failed, no device was lost. The failures were the module labelled `atmo-hifi ms` and its
  pipeline (`results/iphone-replay.json`).
- **Isolating the trigger** (`tools/bisect-job.js`, `results/iphone-bisect.json`). Each case is an
  early `return` followed by `workgroupBarrier()`:

  | Early-return condition | WebKit |
  |---|---|
  | `workgroup_id.x >= 4u` | compiles |
  | uniform-buffer value | compiles |
  | `textureDimensions` of a `texture_2d` | compiles |
  | `textureDimensions` of a `texture_storage_2d` | rejected |
  | `workgroup_id` against a storage texture's size (Arcward's shader) | rejected |
  | Arcward's shader without that return | compiles |

- **Other compilers.** Capturing desktop sessions both with and without `shader-f16` gives 82
  distinct modules, more than the replay's 71 because each f16 shader also has an f32 variant.
  All 82 validate with naga 31.0.1 and compile in headless Chromium.
- **Compile time.** On the iPhone the largest render pipelines (terrain, trees, water) took 1.0
  to 1.6 s each to create; the whole replay took 62 s.
- **A separate bug.** arcward.app serves 23 audio worklets (`/assets/worklet-*.ts`) as raw
  TypeScript with `content-type: video/mp2t` and `nosniff`, so those worklets cannot load in any
  browser. The copy here leaves them out.

## The hosted copy

To try it, open
[austegard.com/experiments/arcward-webkit-fix/web/play/](https://austegard.com/experiments/arcward-webkit-fix/web/play/).
A badge in the corner says whether the multiple-scattering shader compiled and counts shaders,
pipelines and GPU errors. Add `?log=1` to send every report to the GPU bridge's relay log, which
`scripts/gpu_bridge.py logs` in the claude-workspace repo reads.

`build_mirror.py` builds the copy from a crawl of arcward.app, a Vite build of ring-world commit
`5c7c4d2`. Its changes to that build:

- **The shader fix:** the early return before `workgroupBarrier()` in the multiple-scattering
  shader, which WebKit rejects, is deleted.
- **Paths.** The game assumes it is served at the site root. Its `/assets/` URLs, including
  those from Vite's preload helper, are rewritten under the copy's directory, and its two checks
  for the start page `/` also accept that directory, so the game does not report "not a ring
  address". In-game links to other rings, such as "New world" in the menu, stay inside the copy:
  `play-head.html` catches those page loads with the Navigation API and hands the ring address
  to the game before it starts. The site's 404 page sends any other `/r/...` or `/w/...`
  address (a reload, a shared link, a home-screen icon) to the copy the same way.
- **Home screen.** The web app manifest starts at the copy instead of the site root.
- **Cross-origin isolation.** arcward.app sends the headers that let the game share memory
  between its workers through `SharedArrayBuffer`. GitHub Pages cannot send them, so `coi-sw.js`,
  a service worker, adds them.
- **No audio worklets.** arcward.app serves 23 audio worklets as raw TypeScript with
  `content-type: video/mp2t` and `nosniff`, so no browser loads them on arcward.app either. The
  copy leaves them out.
- **Diagnostics.** `prelude.js`, prepended to every JS file, reports shader compilations, async
  pipelines, uncaptured GPU errors and lost devices to the badge. For a command encoder that
  fails validation, it reports each pass with its attachment textures and timestamp query set,
  for the first 25 failures so a stream of errors does not swamp the log, and probes each render
  attachment on its own. It also logs the audio context's state, `resume()` calls and each audio
  worklet that loads or fails, and asks iOS for the "playback" audio session, which lets Web
  Audio play while the ring/silent switch is set to silent.
- **One start per worker.** The game's four workers (render, sim, worldgen and start view) each
  start only the first time their script runs, because WebKit runs it twice (see below).
- **Frame timing.** If a 256-slot timestamp query set, the kind Arcward's frame timer uses, fails
  validation at start-up, `prelude.js` hides `timestamp-query` and the game does not time its
  frames. On the iPhone the set passed, so this changes nothing there.

In headless Chromium the copy runs cross-origin isolated with no GPU errors. The only failed
requests are its telemetry POSTs to `/_/obs`, which a static host rejects. The address bar shows
`/r/<ring>/...` while you play, as it does on arcward.app.

The shader fix is on a branch of
[oaustegard/fork-ring-world](https://github.com/oaustegard/fork-ring-world/tree/claude/fix-webkit-multiscatter-uniformity),
with a test that fails if the early return comes back. The pull request to PaulKinlan/ring-world
is not open yet.

## Two starts per worker on WebKit

On Oskar's iPhone (Chrome iOS 158, 10 December 2026) the copy first compiled every shader but
threw most frames away: WebKit raised tens of "device mismatch" validation errors a second, and
each one discards a command buffer, the batch of GPU work for (usually) one frame. WebKit
reports "device mismatch" both for an object from another GPU device and for an invalid object.

The cause is that each of the game's workers runs its own script twice. A worker's script, such
as the render worker's `render-CJbeYGDz.js`, starts the worker when it runs, and a chunk that
the worker loads imports the script back by the same URL. A browser should treat the worker's
own script and that import as one module. WebKit treats them as two, so the render worker
started two renderers with two GPU devices on one canvas. The canvas belongs to whichever
device configured it last, and every frame from the other renderer failed.

What the copy's log showed on the iPhone:

- **Opened directly:** all 114 shaders and 212 pipelines compiled and the device was not lost,
  but 2,073 "device mismatch" errors arrived in 80 seconds. The same build ran 45 seconds with
  no errors in Chrome on Oskar's Mac.
- **With each attachment probed** (drawn into in a separate encoder that is never submitted):
  the render worker created two GPU devices a millisecond apart, though the game asks for one,
  and the probes came in pairs at the same moment, one from each renderer. In one of each pair
  the canvas texture was rejected and the frame failed; in the other it passed. The scene's
  colour and depth textures always passed.
- **With the render worker guarded** (build `fix8`): the log reported "render worker entry
  evaluated 2 times; extra start skipped", one device, and no GPU errors in 25 seconds. Oskar
  saw the scene drawn correctly.

Chromium behaves the same way when a worker's URL differs from the import URL (adding a `#hash`
is enough): two devices and 844 errors in 40 seconds. With the guard on all four workers and
every worker URL given a `#hash`, Chromium logs four skipped starts and no errors.

arcward.app ships the same scripts, so it should fail the same way on an iPhone; that has not
been tried.

## Open problems on the iPhone

With the render worker guarded, Oskar reported on 10 December:

- The Up and Down buttons do nothing while flying, and switching from Fly to Walk leaves the
  player stuck in the air. Both belong to the sim worker, which `fix8` did not guard yet; the
  `fix9` build guards it, and its log says whether WebKit started it twice.
- There is no Craft button, which the desktop game shows beside Walk and Fly.
- No sound in a browser tab. The `fix9` log reports the audio context and each worklet. 23 of
  the game's 35 audio worklets do not load anywhere (see the list of changes above); the other
  12, including ambience, footsteps and weather, should.

Separately, Arcward's water-network worker sometimes receives another job's result (a terrain
tile, once a plant result) and logs "unexpected genWaterNetwork result kind"; that is in the
game's code, not the copy's.

## Files

- `web/index.html`: the landing page, with an in-browser test of the deployed and fixed shaders
  (`web/shaders.json`).
- `web/play/`: the patched copy (about 150 MB, mostly terrain textures and models).
- `build_mirror.py`, `prelude.js`, `play-head.html`, `coi-sw.js`: how `web/play/` is built.
- `tools/`: the crawler, the recorder, the iPhone replay and bisect jobs, and the shader capture
  script.
- `results/`: what the iPhone returned.

To rebuild against a newer arcward.app, crawl it with `tools/crawl.py <dir>`, which follows every
file the HTML and scripts reference. It does not read `assets/surfaces/manifest.json` or
`assets/models/manifest.json`, so fetch the files those list as well, then run
`python3 build_mirror.py <crawl> web/play <build-id>`.
