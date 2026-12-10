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

The fix restores one rendering pass. It does not show that the game runs on an iPhone. Arcward
skips a pass that fails to initialise and carries on, so this shader alone does not stop the
game there. The patched copy has not yet been played on an iPhone. If it stops there, the cause lies
elsewhere, perhaps memory or GPU time, and this investigation did not reach it.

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

The copy is served at `/experiments/arcward-webkit-fix/web/play/`. `build_mirror.py` builds it
from a crawl of arcward.app, which is a Vite build of ring-world commit `5c7c4d2`. It changes the
build as follows:

- **The shader fix**, as above.
- **Paths.** The game assumes it is served at `/`. Root-absolute `/assets/` URLs, including those
  added by Vite's preload helper, are rewritten under the copy's path. The game's two checks for
  the start page (the path `/`) also accept the copy's path; without that, the game shows "not a
  ring address" and opens a random ring. The game opens other rings, as "New world" in its menu
  does, by loading `/r/<ring>` from the site root, which does not exist here. `play-head.html`
  catches those page loads with the Navigation API, loads the copy with the address in
  `?aw-at=`, and sets the address with `history.replaceState` just before the game starts. A
  `<base>` tag keeps the copy's relative URLs pointing at its own directory after that. Browsers
  without the Navigation API still land on a 404 page.
- **Cross-origin isolation.** arcward.app sends the headers that make a page cross-origin
  isolated, which lets the game share memory between its workers through `SharedArrayBuffer`.
  GitHub Pages cannot send them, so `coi-sw.js`, a service worker, adds them.
- **No audio worklets.** arcward.app serves 23 audio worklets (`/assets/worklet-*.ts`) as raw
  TypeScript, which no browser will load there either, so the copy leaves them out.
- **Diagnostics.** `prelude.js`, prepended to every JS file, reports each shader compilation,
  async pipeline, uncaptured GPU error and lost device on a `BroadcastChannel`. It also reports
  the passes, attachment textures and timestamp query set of the first 25 command encoders that
  fail validation. `play-head.html`, injected into the copy's `<head>`, shows a summary in a
  corner badge and, when the game is opened as `play/?log=1`, sends every report to the GPU
  bridge's relay log, where this repo's tools read it.
- **Frame timing.** Arcward times one frame in four with a 256-slot timestamp query set. At
  start-up `prelude.js` creates one such set and uses it on a pass. If that fails validation,
  it hides `timestamp-query` from the device's features and the game skips its timing. This is
  a test of one suspected cause of the errors below, not a known fix.

In headless Chromium the copy runs cross-origin isolated with no GPU errors (57 shaders and 98
pipelines in a 45-second session, fewer than the replay because a short desktop session creates
only what it renders). The only failed requests are its telemetry POSTs to `/_/obs`, which a
static host rejects. The address bar shows `/r/<ring>/...` while you play, as it does on
arcward.app, so the browser's reload button lands on a 404 page; to reload the game, open
`austegard.com/experiments/arcward-webkit-fix/web/play/` again.

On the iPhone (10 December, first run) the multi-scatter shader compiled, with 114 shaders and
212 pipelines and none failing, and the device was not lost. The game drew part of the scene but
was not playable. WebKit raised 2,073 "device mismatch" validation errors in 80 seconds, each of
which discards a command buffer. WebKit uses that message both for an object from another device
and for an invalid object. Its source shows one way to get an invalid object: a timestamp query
set is created invalid, with no error, when Metal cannot allocate a counter sample buffer. The
frame-timing probe and the encoder reports above are there to find the source; a timer used on
one frame in four cannot by itself account for up to 66 errors a second. The water-network
worker also returned a terrain tile instead of a water network three times, a separate bug.

The shader fix is on a branch of
[oaustegard/fork-ring-world](https://github.com/oaustegard/fork-ring-world/tree/claude/fix-webkit-multiscatter-uniformity),
with a test that fails if the early return comes back and a work-log entry in ring-world's
`docs/log/` format. The pull request to PaulKinlan/ring-world is not open yet.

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
