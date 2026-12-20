# lantern-maze

Lantern Maze: a maze game lit by 2D radiance cascades. Started 2026-12-20; status: playable, [live](https://austegard.com/games/lantern-maze/).

You are in a maze in the dark with a torch and three lamps. The torch lights only what it points at, and light
does not bounce, so a corridor you have not looked down stays black. You can put a lamp down to keep a junction lit,
and pick it up again later. A blue glint in the maze is a pole: with it you can hoist a lamp above the walls, where
it lights every wall top for a few cells around and the stretches of floor the walls do not hide. The exit is a
green square, visible only once your light falls on it. Each time you get out, the next maze is bigger, from 7 × 7
cells to 17 × 17.

The light comes from [Light & Shadow](../reciprocal-hrc-wgsl/), a WGSL port of Orion Reed's Reciprocal
Holographic Radiance Cascades (HRC), and the idea came from that page's maze scene. The game imports that page's
engine (`hrc.js`) and rasterizer (`raster.js`).

## Playing

`W` `A` `S` `D` or the arrow keys walk, and the torch points at the mouse; with no mouse over the maze it points
the way you walk. On a phone, hold a finger where you want to go. `Space` puts a lamp down, or picks up the one you
stand by. `R` hoists a lamp onto a pole: the one you stand by or, with none beside you, a new lamp planted where
you stand; that uses up the pole until you pick the lamp up again with `Space`. Amber glints are spare lamps. `F`
switches the torch off. On a phone, the Lamp, Raise and Torch buttons under the maze do the same, and the torch
points where your finger is. When you reach the exit, `Enter` or the Next maze button starts a bigger maze; New
maze gives a fresh one of the same size. The faint grey trail is memory: floor your light has touched stays dimly
visible.

## How the light is made

Each frame the walls (rasterized once per maze into a wall layer), the torch and the dropped lamps go into a scene
on a 512 × 512 grid (256 on phones), and the HRC engine works out how much light reaches each grid cell. A display
pass then draws the picture you see from that light. Three choices make it play as a game:

- **The torch** is a lamp inside an opaque ring with one opening of 0.55 radians. The lamp is a disc, not a point,
  so light from its edges leaves the opening at an angle: with the ring 2.6 lamp radii out, the beam spreads to
  about the opening plus 2 atan(1 / 2.6), roughly 75 degrees. The ring has to be fully opaque. The engine's rays
  cross fewer grid cells of a ring along the diagonals than straight across, so a part-transparent ring leaks more
  there and draws a bright X around the player.
- **Fog.** Light in 2D spreads around a circle, not a sphere, so it fades as 1/r rather than 1/r²; in clear air a
  lamp would light a corridor almost to its far end, and the maze would hold few secrets. The air absorbs light
  with an optical depth of 0.3 per maze cell (74% survives each cell), set as the engine's background absorption,
  so a lamp on the floor lights a few cells around it.
- **You find the exit and pickups by lighting them.** They are not light sources in the scene: the display pass
  draws them only where light already falls, so they cannot give themselves away from across the maze.

The 2D engine cannot handle a lamp on a pole, because the lamp shines from above the plane the engine works in.
A separate compute pass (`lift` in `web/game.js`) lights it. Walls are half a maze cell high and the pole is four
times that. A floor point at distance d from the pole is in shadow when a wall stands within d / 4 of the point
along the line to the pole: the ray from the point up to the lamp has not yet risen above the wall there. A
wall top is always lit, since the ray from it climbs over every other wall. The light fades out at 3.4 maze cells from
the pole. The same pass keeps the brightest light each grid cell has had, which the display draws as the memory
trail.

## Monsters

`M`, the Monsters button or `?mode=monsters` switches on a harder variant; switching restarts the maze. Holes open
in the floor, and slow things live in some of them. A monster moves only while the spot it stands on is dark: light
there freezes it. A lamp you put down therefore makes a safe zone, and anything behind your torch keeps coming.

- **Dens.** Each maze has 1 + level dens, each a hole with one monster in it. They sit in dead ends at least 40% of
  the corridor distance from the start, or in the farthest free cells when the lamp pickups have taken the dead ends.
- **Movement.** A monster walks cell to cell at 0.5 cells a second, plus 0.1 per level. Within 5 cells of you, by
  corridor distance, it follows the shortest path toward you. Otherwise it wanders and does not turn back.
- **Pits.** About 8% of the cells hold a pit of radius 0.22 cells, never at the start, the exit or a pickup. Each
  is pushed 0.18 cells toward a wall of its cell, so you can always step past it. A pit pushed into an open side
  would leave only 0.197 cells beside it on the 17 × 17 maze, less than your 0.2-cell radius, so a pit always leans
  against a wall, and a crossroads, which has no wall to lean on, gets none.
- **Getting caught.** A monster within 0.35 cells of you, or your centre over a hole, costs one of three lives and
  sends you back to the start. Lamps you placed stay where they are, and for 1.5 seconds after a respawn nothing can
  catch you. With no lives left the maze ends on "Caught"; Try again (or `Enter`) restarts the same maze.
- **Seeing them.** Monsters, dens and pits are drawn like the pickups, only where light falls. A monster is a dark
  body with two slits that catch the light, and a hole is a black disc with a faint rim.

The light that freezes a monster is the same light you see: HRC fluence divided by 2π plus the raised-lamp light
from `lift`, taking the brightest channel. Above 0.02 the monster stops. The value comes from the GPU through a
small compute pass, `probe`, which runs after `lift` and samples that light at up to 32 monster positions into a
32-entry buffer. The buffer is copied into a mappable one and read with `mapAsync`. At most one readback is in flight,
and the frame never waits for it: the monsters use the last values that arrived, about a frame old. A monster with no
reading yet counts as lit, so every monster starts frozen until the first readback lands.

The rules are plain functions in `web/monsters_place.js` and `web/monsters_move.js`, re-exported by
`web/monsters.js`, with no DOM and no GPU; the maze generator moved from `game.js` to `web/maze.js` so that both the
game and the tests can import it.

## Checks

`run/ui_test.mjs` plays the page in headless Chromium with SwiftShader (a software WebGPU renderer). Walking, `Space`,
`R` and `Enter` are real key presses; the wall, pickup and exit checks place the player directly and step the game,
since the game loop runs slowly on a software renderer. It passes all twelve checks: walking moves you and walls stop you, `Space` drops and takes
lamps, walking onto the pole collects it, `R` needs a pole and plants a raised lamp, `Space` beside a raised lamp takes back both the lamp and its
pole, reaching the exit wins and `Enter` starts the next maze (9 × 9), every cell of 15 generated mazes is reachable
from the start, and no page errors occur.
`run/monsters_test.mjs` checks the monster rules with plain `node` (4,337 checks): dens and pits stay out of the
start, exit and pickup cells; for every pit, a flood fill over its cell shows the player can get from each open side
to every other without touching a wall or putting its centre over the hole; a lit monster stays put and an unlit one
moves; chasing shortens the corridor distance; a pit or a touch costs a life and resets you; and over 20 seeds at
each level 1 to 6, no monster starts within 3 cells of the start. The flood fill catches the placement that pushes a
pit into an open side. The monsters mode was also played in a desktop browser with WebGPU, through a script that sets
the player's position: a monster next to a lamp read 3.6 and did not move while the others read 0 and walked, and
the pit, contact, Caught and Try again paths all ran.
`run/still.mjs` renders stills into `results/`: the torch alone, two dropped lamps, a raised lamp, and a walk
along the solution path with lamps left behind (`results/journey.png`).

Not yet measured: the frame time on a real GPU, and whether the page runs on a phone. The headless Chromium used
for these checks cannot present a WebGPU canvas, so `ui_test.mjs` and `still.mjs` both draw offscreen. The page
reports its timing and any error through the gpu-bridge relay (`gpu-bridge/web/relay.js`), a log the page sends
to a server that `claude-workspace`'s `scripts/gpu_bridge.py logs --page lantern-maze` reads back.

## Running it

The page imports `../../reciprocal-hrc-wgsl/web/`, so serve the repository root, not `lantern-maze/web/` alone:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/lantern-maze/web/`. The URL takes `level` (1 is 7 × 7; 6 and above are 17 × 17), `seed` (the same seed
gives the same maze, so a URL can be shared), `N` (the light grid: 128, 256 or 512), `exp` (exposure) and `mode=monsters`. The
checks and stills run against the same server:

```bash
NODE_PATH=$(npm root -g) node lantern-maze/run/ui_test.mjs
```

```bash
NODE_PATH=$(npm root -g) node lantern-maze/run/still.mjs 512 768
```

The game is served from austegard.com (`games/lantern-maze/` in oaustegard/oaustegard.github.io), which carries a
copy of `web/game.js` and the engine in `engine/`. This directory keeps the source the tests run against; change
both together.

## Files

- `web/index.html`, `web/game.js`: the page; `game.js` holds the maze generator, the rules and the `lift` and
  display shaders.
- `web/build.json`: the build id; a cached page whose `BUILD` in `game.js` differs reloads itself. Change both
  together.
- `run/ui_test.mjs`, `run/still.mjs`: the checks and the stills above.
- `results/*.png`: the stills.
