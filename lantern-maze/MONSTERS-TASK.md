# Task: monsters mode for Lantern Maze

Add a "monsters" mode to Lantern Maze, in lantern-maze/ of this repo. Touch only files under lantern-maze/.

Context. lantern-maze/web/game.js is a WebGPU maze game. Each frame, the walls, the player's torch and the
dropped lamps are lit by a 2D light engine imported from ../../reciprocal-hrc-wgsl/web/hrc.js. Do not edit that
engine. A `lift` compute pass adds light from lamps raised on poles, and the display pass draws pickups and the
exit only where light falls on them (see the `items` loop in the DISPLAY shader and the `raised` buffer, which
holds items from index ITEMS = 2 * MAX_RAISED). Read lantern-maze/README.md first.

The variant. Slow, frightening monsters that move only in the dark.
1. Monsters live in holes in the floor (dens). Place 1 + level dens in dead-end cells at least 40% of the
   corridor distance from the start (maze.dist, maze.far in makeMaze). Each den releases one monster.
2. A monster walks cell to cell along open corridors at 0.5 cells/s, plus 0.1 per level. Within 5 cells of
   corridor distance from the player it chases by BFS; otherwise it wanders without turning back.
3. A monster moves only while its own position is unlit. When the light there (HRC fluence / 2*pi, plus lift)
   is above a threshold (a constant in T, about 0.02), it freezes in place. So a lamp you put down makes a safe
   zone, and anything behind your torch keeps coming.
4. Monsters, dens and pits are drawn only where light falls, like the items: add kinds to the items buffer
   (pass the kind in .w; the exit currently uses w > 0.5, so move to explicit codes: 0 pickup, 1 exit,
   2 monster, 3 hole). A monster is a dark rounded shape with two small eyes that catch the light. A hole is a
   black disc with a faint rim.
5. Pits: in about 8% of the corridor cells (never the start, the exit or a pickup cell), place a hole of
   radius 0.22 cells, offset 0.18 cells to one side of the corridor centre, so a careful player can step around
   it. A den is a hole of the same kind.
6. Caught: if a monster comes within 0.35 cells of the player, or the player's centre is inside a hole, the
   player loses one of 3 lives and goes back to the start. Placed lamps stay where they are. At 0 lives, show
   "Caught" with a "Try again" button that restarts the same maze (same seed). Show lives in the HUD.
7. Reading the light back: add a small compute pass `probe` after `lift`. It writes the light at up to 32
   monster positions into a 32 x vec4f storage buffer, which is copied into a MAP_READ buffer. Keep at most one
   readback in flight and don't wait on it (mapAsync, then use the last values). A monster with no reading yet
   counts as lit, so it starts frozen.
8. Mode switch: URL param mode=monsters, plus a "Monsters" toggle button that restarts the level. The default
   mode stays exactly as it is now.

Structure and tests. Put the monster rules (placement, step, freeze, catch, pits) in a new module
lantern-maze/web/monsters.js as pure functions over plain data: no DOM, no GPU. Import it from game.js.
Add lantern-maze/run/monsters_test.mjs that runs with plain `node` (no browser) and checks:
- dens and pits are never in the start, exit or pickup cells
- every maze stays solvable when pits are treated as passable but must be avoided: a path from start to exit
  exists through every corridor cell, because a pit leaves room beside it
- a lit monster does not move, and an unlit one does
- chase reduces corridor distance to the player
- contact and pits cost a life and reset the player to the start
- for 20 seeds per level 1..6, no monster spawns within 3 cells of the start
Run it with `node lantern-maze/run/monsters_test.mjs` and make it pass. Then run `node --check` on every
changed .js/.mjs file. This box has no WebGPU, so don't try to run the page.

Also: bump the build id in both lantern-maze/web/build.json and BUILD in game.js (to "2026-12-21-a"). Add a
"Monsters" section to lantern-maze/README.md (rules, controls, and how the light readback works), and a short
line about the mode to web/index.html's Play list. Do not edit pages.json, the repo README, METHODS.md or og/.
Do not edit or delete this MONSTERS-TASK.md file.
