# lantern-maze

Lantern Maze: a maze game lit by 2D radiance cascades. Started 2026-12-20; status: playable, [live](https://experiments.austegard.com/lantern-maze/web/).

You are in a maze in the dark with a torch and three lamps. The torch lights only what it points at, and light
does not bounce, so a corridor you have not looked down stays black. You can put a lamp down to keep a junction lit,
and pick it up again later. A blue glint in the maze is a pole: with it you can hoist a lamp above the walls, where
it lights every wall top for a few cells around and the stretches of floor the walls do not hide. The exit is a
green square, visible only once your light falls on it. Each time you get out, the next maze is bigger, from 7 × 7
cells to 17 × 17.

The light comes from [Light & Shadow](../reciprocal-hrc-wgsl/), a WGSL port of Orion Reed's Reciprocal
Holographic Radiance Cascades (HRC), and the idea came from that page's maze scene. The game imports its engine
(`hrc.js`) and rasterizer (`raster.js`) unchanged.

## Playing

`W` `A` `S` `D` or the arrow keys walk, and the torch points at the mouse; with no mouse over the maze it points
the way you walk. On a phone, hold a finger where you want to go. `Space` puts a lamp down, or picks up the one you
stand by. `R` hoists a lamp onto a pole: the one you stand by or, with none beside you, a new lamp planted where
you stand; it uses up the pole until you take the lamp down again. Amber glints are spare lamps. `F` switches the
torch off. The faint grey trail is memory: floor your light has touched stays dimly visible.

## How the light is made

Each frame the walls (a paint layer, drawn once per maze), the torch and the dropped lamps go into a scene on a
512 × 512 grid (256 on phones), and the HRC engine works out how much light reaches each grid cell. Three things in
the scene were tuned for play:

- **The torch** is a lamp inside an opaque ring with one opening of 0.55 radians. The ring sits 2.6 lamp radii out,
  so the beam spreads to about the opening plus 2 atan(1 / 2.6), roughly 75 degrees. The first version used a ring
  of smoked glass passing 2% of the light, to give a little glow all round. It drew a bright X around the player:
  along the diagonals a ray crosses fewer grid cells of the ring, so the glass let more through there (0.02 to the
  power 1/√2, about 6%, against 2% straight across). The ring is now opaque.
- **Fog.** Light in 2D spreads around a circle, not a sphere, so it fades as 1/r rather than 1/r²: a lamp
  lights a corridor almost to its far end. Drawn as faint lamps, the exit and the pickups each lit their
  whole corridor and showed where they were from across the maze. The air now absorbs 0.3 of the light per maze
  cell (the engine's background absorption), so a lamp on the floor lights a few cells around it.
- **The exit and pickups emit nothing.** The display pass (the final step, which draws the picture you see) draws
  them where light already falls, so you find them by lighting them.

The 2D engine cannot handle a lamp on a pole, because the lamp shines from above the plane the engine works in.
A separate compute pass (`lift` in `web/game.js`) lights it. Walls are half a maze cell high and the pole is four
times that. A floor point at distance d from the pole is in shadow when a wall stands within d / 4 of the point
along the line to the pole: the ray from the point up to the lamp has not yet risen above the wall there. A
wall top is always lit, since the ray from it climbs over every other wall. The light fades out at 3.4 cells from
the pole. The same pass keeps the brightest light each grid cell has had, which the display draws as the memory
trail.

## Checks

`run/ui_test.mjs` plays the page in headless Chromium with SwiftShader (a software WebGPU renderer), sending real
key presses where it can. It passes all twelve checks: walking moves you and walls stop you, `Space` drops and takes
lamps, walking onto the pole collects it, `R` needs a pole and plants a raised lamp, `Space` beside a raised lamp takes back both the lamp and its
pole, reaching the exit wins and `Enter` starts the next maze (9 × 9), every cell of 15 generated mazes is reachable
from the start, and no page errors occur.
`run/still.mjs` renders stills into `results/`: the torch alone, two dropped lamps, a raised lamp, and a walk
along the solution path with lamps left behind (`results/journey.png`).

Not yet measured: the frame time on a real GPU, and whether the page runs on a phone. The headless Chromium used
for these checks cannot present a WebGPU canvas, so `ui_test.mjs` and `still.mjs` both draw offscreen. The page
reports its timing and any error through the gpu-bridge relay (`gpu-bridge/web/relay.js`).

## Files

- `web/index.html`, `web/game.js`: the page; `game.js` holds the maze generator, the rules and the `lift` and
  display shaders.
- `run/ui_test.mjs`, `run/still.mjs`: the checks and the stills above.
- `results/*.png`: the stills.
