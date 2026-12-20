# Reciprocal HRC in WGSL: 2D light and shadow on the GPU

Orion Reed posted a 20-line PyTorch program
([thread](https://bsky.app/profile/orionreed.com/post/3n52urh6ptk2x),
[page](https://orionreed.github.io/radiance/reciprocal-hrc/)) that lights a 2D scene of lamps, walls and coloured
glass. The method is his Reciprocal Holographic Radiance Cascades, a variant of Holographic Radiance Cascades
([Freeman, Sannikov and Margel, 2025](https://arxiv.org/abs/2505.02041)). It defines an energy E: the sum, over every
pair of points a and b, of emission(a) × emission(b) × the fraction of light that gets from a to b. The derivative
of E with respect to one pixel's emission is twice the light arriving at that pixel (its fluence), so the program
gets every pixel's brightness at once from `torch.func.grad`. To make E cheap, it builds every ray of length L from
two rays of length L/2, the way radiance cascades do. The question was whether this can be written in WGSL, the
shader language of WebGPU, and Oskar then asked for it to be built and played with.

Terms used below:
- A ray of length L cells climbs D cells across it, its rise, with |D| ≤ L.
- The *posted rule* is Orion's code as written. It builds a ray of odd D from two bent paths of ½ weight each.
- The *tent rule* is the refinement on his page: rays of even D, 2 ≤ |D| ≤ L − 2, are a ⅛, ¾, ⅛ blend of three
  bent paths.
- A *fixture* is a random test scene with PyTorch's answer stored beside it.
- A grid of 512 means 512 × 512 light cells.

Page: https://experiments.austegard.com/reciprocal-hrc-wgsl/web/

## Answer

Yes, and Orion's own page already runs the method in WGSL. This experiment is a separate port of his posted code,
with its gradient checked against PyTorch and a page of paintable scenes. The gradient becomes one extra pass on the
GPU. E is quadratic in the emission, so its gradient is the ray-building pass run backwards (its transpose): each ray
collects its share from the at most five longer rays it was built into, and no thread writes where another does.
The port matches PyTorch's autograd to a worst relative error of 2.0e-7 on 6 fixtures in software WebGPU (SwiftShader), <!-- @evidence[[results/summary.json#swiftshader_worst_rel]] -->
and to 1.4e-7 on 4 fixtures on a Mac's Apple GPU, which is float32 rounding. <!-- @evidence[[results/summary.json#mac_worst_rel]] -->
On that Mac one frame of light takes 3.6 ms at a 512 grid, <!-- @evidence[[results/summary.json#mac_ms_512_tent]] -->
and 1.1 ms at 256. <!-- @evidence[[results/summary.json#mac_ms_256_tent]] -->
It stores every level's rays, which comes to 228 MB at 512. <!-- @evidence[[results/summary.json#mb_512]] -->

The page has eleven paintable scenes, among them a camera obscura, a rose window and a maze. Light does not bounce,
as in the original, so a shadow that no lamp sees is black.

Untested: phones. Neither memory nor speed has been measured on one, so the page starts at the 256 grid on iPhone,
iPad and Android.

## Findings

1. **The WGSL port reproduces the PyTorch gradient.** The fixtures are grids of 8, 32 and 64 with coloured walls,
   glass and lamps, under both path rules.
   In SwiftShader, run in headless Chromium, the worst relative error is 2.0e-7 over 6 fixtures. <!-- @evidence[[results/summary.json#swiftshader_worst_rel]] -->
   On the Mac's Apple GPU it is 1.4e-7 over 4 fixtures. <!-- @evidence[[results/summary.json#mac_worst_rel]] -->
   Breaking one term of the reverse pass raised the error on every fixture, to at least 0.28 <!-- @evidence[[results/summary.json#bug_injection_best_rel]] -->
   and at most 0.62, <!-- @evidence[[results/summary.json#bug_injection_worst_rel]] -->
   so the check can fail. (`run/parity.mjs`, `bridge/make_job.py`, job `hrc-mac-2`)
2. **Brightness is right.** Far from a small lamp of radiance 1, the exact fluence is W(θ)/r, where W is the
   lamp's width seen from angle θ and r the distance. For a 2×2 lamp, over 720 angles at r = 48 cells:
   the posted path rule averages 0.9995 of that, <!-- @evidence[[results/summary.json#far_field.ref.mean]] -->
   and the tent rule 1.0002. <!-- @evidence[[results/summary.json#far_field.tent.mean]] -->
   The spread over angle is 1.5% under the posted rule <!-- @evidence[[results/summary.json#far_field.ref.std]] -->
   and 1.3% under the tent. <!-- @evidence[[results/summary.json#far_field.tent.std]] -->
   (`run/isotropy.py`)
3. **The tent must skip slope 0.** The tent averages three bent paths at even slopes. Orion's page applies it only
   for 2 ≤ |D| ≤ L − 2. My first version also applied it to the straight rays (D = 0),
   which made the lamp 7.4% too bright <!-- @evidence[[results/summary.json#tent0_bias_pct]] -->
   with an 8.5% spread over angle. <!-- @evidence[[results/summary.json#far_field.tent0.std]] -->
   (`run/isotropy.py`, mode `tent0`)
4. **Thin walls do not leak.** The test put a lamp behind a straight wall 1 or 2 cells thick, at 0°, 10°, 22.5°,
   30° and 45°, and ran each of those 10 walls under both rules. The 45° wall 1 cell thick has cells that touch
   only at their corners.
   The fraction of light past the wall was exactly 0.0 in all 10 cases. <!-- @evidence[[results/summary.json#leak_max]] -->
   (`run/leak.py`)
5. **Speed and memory on the Mac.** A frame here is both orientations and every level, timed to completion.
   One frame at the 512 grid takes 3.4 ms with the posted rule <!-- @evidence[[results/summary.json#mac_ms_512_ref]] -->
   and 3.6 ms with the tent. <!-- @evidence[[results/summary.json#mac_ms_512_tent]] -->
   Frames submitted back to back take 3.3 ms each at 512 <!-- @evidence[[results/summary.json#mac_pipelined_512_tent]] -->
   and 0.7 ms at 256. <!-- @evidence[[results/summary.json#mac_pipelined_256_tent]] -->
   The stored rays of every level take 228 MB at 512 <!-- @evidence[[results/summary.json#mb_512]] -->
   and 53 MB at 256, <!-- @evidence[[results/summary.json#mb_256]] -->
   the O(N² log N) memory that the HRC paper names as its main limit. (`results/mac.json`)
6. **Headless Chromium 158 here cannot present a WebGPU canvas.** The first present loses the device, even with
   `--use-vulkan=swiftshader`, the flag that fixed this before. The page therefore draws stills to an offscreen
   texture and reads them back. That path drives `run/gallery.mjs`, the page's Save PNG button, and `?offscreen=1`,
   under which `run/ui_test.mjs` paints, drags lamps and switches scenes in the page's real loop. Presenting to a
   canvas, the path every visitor uses, is the one part no test here covers; the page's agent log (`?log=1`)
   records the adapter, grid and frame time from a real browser.

## Method

- **Reference.** `run/reference.py` contains Orion's code as posted, with the copy errors repaired: `over(p, q)` returns
  `[q0 + q2·p0, p1 + p2·q1, p2·q2]`. It also contains a general form that the shaders follow line for line: each parent
  ray of rise D is built from a first half of rise a and a second half of rise D − a, written as a bend
  β = D − 2a with a weight. Under the posted rule an odd D gets two paths
  at ½ each and an even D one path. The tent rule (`mode="tent"`) gives an even D with 2 ≤ |D| ≤ L − 2 the weights
  ⅛, ¾, ⅛ at β = −2, 0, 2. In mode `ref` the general form equals the posted code to 1.2e-16. `grad_field` returns
  dE/de / 2 for every pixel and RGB channel, without the reference's `where(opacity > 0, 2π·emission, …)`.
- **Engine.** `web/hrc.js` makes one pass per level and orientation:
  - `up` builds the rays of length L = 1, 2, …, N/2. Each ray stores F (light leaving its far end), B (light
    leaving its near end) and T (transmittance), RGB each.
  - `down` runs from the longest level to the shortest and computes, for every ray, g = ∂E/∂F and h = ∂E/∂B
    (the adjoints, in autodiff terms). A ray of rise a is a first half only of parents with D in 2a − 2 … 2a + 2,
    which is where "at most five" comes from. A first
    child collects `g += w(cone·q.B + q.T·g_parent)` and `h += w·h_parent`; a second child collects
    `g += w·g_parent` and `h += w(cone·p.F + p.T·h_parent)`.
  - `pixels` sums each pixel's leaf adjoints.

  Every pass gathers, each thread writing only its own output, so no float atomic adds are needed. Each level's rays live in their own f32 buffer, nine floats
  per ray. The shaders live in the page, not in webgpu-kit: the kit contains neural-network kernels, and this engine
  uses none of them.
- **Page.** A compute pass draws the scene, a list of signed-distance shapes plus a 512² paint layer, into the
  engine's emission and transmittance buffers. Glass is given as absorption per unit length, so it looks the same
  at every grid size. A render pass then redraws the shapes at screen resolution and lights them with the fluence,
  sampled bilinearly, then ACES tone mapping. Walls get a dim slate tone, and glass is tinted by its own
  transmittance.
- **Checks.** `run/parity.mjs` and the bridge job compare the engine with the PyTorch fixtures.
  `run/isotropy.py` measures a small lamp against the exact far field. `run/leak.py` tests walls.
  `run/ui_test.mjs` drives the page itself.

## Log

### 2026-12-20: the port and its scenes

Oskar's question was whether the posted Python can be written in WGSL. I answered yes and noted that Orion's page
already runs it in WGSL; he then asked for it to be built and played with.

The pasted code had copy errors (`a[o]` for `q[0]` in `over`, a missing bracket, a line broken
in two). I repaired it, wrote the general form and checked it against the posted code (1.2e-16). Then I wrote the
three passes. The first parity run passed. A copy of the down pass with `m.h` in place of `m.g` failed every fixture
(`results/parity_bug_injection.json`; that run used my first tent rule, the D = 0 version). The isotropy test at
first compared rings around a square lamp without normalising for the lamp's shape, so it read the square's own ±17%
as error. Dividing by the projected width W(θ) fixed it, and it then showed the D = 0 tent bias. Changing the tent
to Orion's range gave a new set of fixtures, and parity passed again (2.0e-7).

Two bugs in the page cost a render each. First, `layout: "auto"` dropped the scene bindings from `down`, so the
bind group failed; explicit layouts fixed it (already in METHODS.md). Second, the maze writer indexed a typed array
at fractional coordinates, which writes nothing and raises no error. On scenes: the first rose window enclosed its lamp in a
closed wall ring, and every scene started about four times overexposed. A wide lamp blurred the filter overlaps
into mush, and a single small lamp fixed it. The camera obscura's 6-pixel-thick wall cut off the oblique beams,
which is collimation and correct, so the wall is now thin.

| Mac, Apple GPU, Chrome 159 (`hrc-mac-2`) | median ms | pipelined ms | MB |
|---|---|---|---|
| 128, posted rule | 1.4 | 0.35 | 12 |
| 256, posted / tent | 1.0 / 1.1 | 0.59 / 0.69 | 53 |
| 512, posted / tent | 3.4 / 3.6 | 3.13 / 3.34 | 228 |

The 128 posted-rule row ran first and carries warm-up time; the 128 tent row, run next, took 0.5 ms. At 128 and
256 a frame is mostly the cost of its 34 dispatches. For scale only, the HRC paper reports 1.85 ms at 512 for plain
HRC on an RTX 3080 laptop GPU, a different algorithm on different hardware. Cost: one session, no paid APIs. SwiftShader takes about 9 s to render a 512 still.
