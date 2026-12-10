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

`build_mirror.py` turns a crawl of arcward.app into `web/play/`. It makes three changes: the
shader fix, root-absolute `/assets/` URLs rewritten under this path (including Vite's preload
helper, and the two checks for the root path, which otherwise make the game show "not a ring
address"), and diagnostics. Each JS file gets `prelude.js`, which reports every shader
compilation, async pipeline, uncaptured GPU error and lost device on a `BroadcastChannel`. For
the first 25 command encoders that fail validation, it also reports each pass with the textures
behind its attachments and its timestamp query set. At start-up it tries one timestamp query set
of the size Arcward's frame timer uses; if that fails, it hides `timestamp-query` from the
device's features so the game does not time its frames. `play-head.html`
shows these reports in a corner badge and sends them to the GPU bridge's relay log when the page
is opened with `?log=1`. It also registers `coi-sw.js`, a service worker that adds the
cross-origin isolation headers arcward.app sends and GitHub Pages cannot. The copy is the build of
upstream commit `5c7c4d2`.

In headless Chromium the copy runs cross-origin isolated and reports 57 shaders and 98 pipelines
with no errors. These counts are lower than the replay's because one short desktop session
creates only what it renders. The only failed requests are its telemetry POSTs to `/_/obs`, which a static host
rejects. The game rewrites the address bar to `/r/<ring>/...` as you move, and that path does not
exist on this site, so to reload the game, open it again from the link at the top.

The fix is on a branch of
[oaustegard/fork-ring-world](https://github.com/oaustegard/fork-ring-world/tree/claude/fix-webkit-multiscatter-uniformity),
with a guard test and a work-log entry in ring-world's format. The pull request to
PaulKinlan/ring-world is not open yet.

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
