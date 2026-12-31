# Raven over a fjord

![A raven on a lichen-covered rock, looking down a fjord at low sun, with mist on the water and snow on the peaks](raven-fjord.png)

The same scene exists four times, all of it drawn by code that Claude, an AI, wrote:

- **The picture above**, rendered by one C++ file.
- **[A 5-second film](https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/muninn/video/2026/12/raven-takeoff.mp4)** in which the raven takes off and flies toward the sun, rendered by an
  extended version of that file.
- **[A live page](https://experiments.austegard.com/raven-fjord/web/)** with the same raven and takeoff above a fjord cut by
  simulated glaciers, computed in the browser by the visitor's graphics card. It needs a browser with WebGPU.
- **[A COBOL version](https://experiments.austegard.com/raven-fjord/cobol/web/)** of the picture, compiled to WebAssembly and computed in the browser from a
  page that loads no images. It needs WebAssembly, which every current browser has. [`cobol/`](cobol/README.md) has the source and explains how it was built.

## The picture

This picture answers a question: what is the most impressive thing Claude can draw with code alone? Making it took no 3D
software, ready-made 3D models, image textures or image generator. `raven.cpp` describes the
scene and renders it, using only the C++ standard library and OpenMP (which spreads the work over the CPU cores).
`post.py` then adds a soft glow to bright areas, adjusts contrast and colour, and saves a normal image.

### Run it

```sh
g++ -O3 -march=native -ffast-math -fopenmp -w raven.cpp -o raven
./raven 1920 1200 72 out.raw          # width, height, samples per pixel, raw brightness data
python3 post.py 1920 1200 out.raw out.png 1.15   # same width and height; 1.15 is the exposure, higher is brighter
```

More samples per pixel give a cleaner picture and take longer. This was run on Linux; `post.py` needs numpy, scipy and Pillow. The full picture took 5 min 10 s on 4 CPU cores. For a rough preview, use
`960 600 6` (with `python3 post.py 960 600 out.raw out.png 1.15`), which takes about 15 s.

### How it is made

- **Mountains:** a height map built from noise, then worn down by 2.2 million simulated water droplets. The code picks
  rock, grass, forest or snow by height and slope.
- **Trees:** each conifer is a cone with a random position and size, standing on the height map.
- **Sky, haze and mist:** the sky's colour is computed from how air and haze scatter sunlight. The mist is lit
  by the same sun, and the mountains cast shadows through it.
- **Water:** a flat surface with rippled reflections of the mountains and sky.
- **Raven:** a smooth body covered in about 1,600 small curved feather meshes that follow its surface. Wing, tail and leg
  feathers are placed separately. The bird is about 217,000 triangles.
- **Rock:** a fine grid of 766,000 triangles shaped by noise, with patches of lichen and moss coloured by more noise.
- **Light:** the bird and rock are lit by path tracing, which follows light as it bounces between surfaces. The landscape
  gets direct sun and an estimate of the light from the sky.

### Weak spots of the picture

- The eye is small and dull.
- The bill meets the face too abruptly. The short feathers that should cover the join barely show.
- The nearest trees look like plastic cones.
- The rock is too smooth up close.
- The far wingtip shows as a reddish edge.

## The film

`takeoff.cpp` is `raven.cpp` with a jointed wing, legs that push off, and a function that gives the bird's position and pose
for any moment of the flight. Frames do not depend on each other, so they can be rendered in any order.
`takeoff.sh` renders all 240 frames, 48 per second, and joins them into `takeoff.mp4`:

```sh
./takeoff.sh                # 1280×800, 48 samples per pixel; more than an hour on 4 CPU cores
./takeoff.sh 640 400 16     # small and grainy, for a quick look
```

It needs g++ and ffmpeg, and Python with numpy, scipy and Pillow. Everything it makes goes into a folder named after the
width, height and samples, such as `render-1280x800-48/`. An interrupted run continues where it stopped.

- **Camera:** it stands still, so the landscape does not have to be rendered for every frame. One clean picture shows it
  at the start, and seven quicker, grainier ones, 0.9 s apart, record how the mist and water move. Each frame is the clean
  picture plus the change between the grainy ones. The grain is nearly the same in all of them, so it mostly cancels out.
- **Takeoff:** the raven crouches, leans over the edge, pushes forward with its legs, drops to gain speed, then climbs. Its
  body leaves the rock almost level and is 18° nose-down 0.3 s later.
- **Wings:** one set of feathers moves from the folded to the open position, and small feathers appear on the underside as
  the wing opens. Any part of a wing that would cut into the body is pushed out to the body's surface.
- **Blur:** each frame averages the bird at 16 closely spaced instants, which gives motion blur.

## The live page

`web/` draws the scene with WebGPU, which lets a web page run programs on the graphics card. It opens with how the fjord was made, seen from the air: glaciers
grind out a valley and melt, and rain cuts gullies into the slopes. Then it comes down to the raven. One button makes the raven
take off, and another replays the ice and rain. A checkbox slows the flight to a quarter of its speed, and a
slider sets the height of the sun. Dragging the picture, or pressing the arrow keys, circles
the raven by up to 22° to either side, and a little up and down.

The scene is about 750 lines of WGSL, the language those programs are written in: `shaders-land.js` holds the landscape,
the rock and the final colour processing, `shaders-bird.js` the raven and its flight,
`shaders-ice.js` the glaciers, and `shaders-rain.js` the view of the ice and rain. `app.js` runs the programs in order.
To try a local copy, run `python3 -m http.server` in the repository's root folder (the page also
loads a logging script from `gpu-bridge/`) and open `http://localhost:8000/raven-fjord/web/`.

- **Loading:** the graphics card builds mountains with a river valley from noise, runs an ice age over them, then 2.2 million
  simulated water droplets that carry soil downhill, and shapes the feathers. All of that takes only a moment.
- **Ice:** the ice age is 1,600 steps on a grid of 128 m cells. Snow collects above the snow line, and ice flows downhill, the
  thicker the faster. Rock under fast ice is ground away, with little digging far below sea level, and walls that become too
  steep crumble. That turns the V-shaped river valley into a steep-sided trough, and the sea fills it when the ice melts. The rules
  are simplified and tuned by eye, so the steps do not correspond to years.
- **Rain:** 136 showers of 16,384 droplets each cut the gullies.
  Rust-coloured ground is where water has dug, sand-coloured where it has dropped the soil. The streaks are about 12,000 extra
  droplets that run downhill without digging. 
- **Replay:** the ice and rain you watch are the same calculation run a second time, slowed down to 14 and 13 seconds. A
  “Slower–Faster” slider makes them up to 4 times slower or 8 times faster. The replay can be skipped, and does not play by
  itself on a device that asks for reduced motion.
- **Landscape:** redrawing all of it every frame would be too slow, so each frame redraws as many 8×8-pixel tiles as the
  graphics card has time for. Every pixel shows an average of roughly its last 48 results. A single result is grainy, and averaging removes the grain and
  smooths the ripples on the water, while the mist, which moves slowly, still drifts.
- **Raven:** it has 2,983 feathers and 257,000 triangles. They are posed and drawn up to
  four times per frame at slightly different instants, and averaging the results gives motion blur.
- **Light:** the raven's shadows come from a shadow map, a picture of the bird as seen from the sun. Light bouncing between
  surfaces, which the C++ versions follow ray by ray, is replaced by an estimate of how much sky each spot sees. In Claude's
  comparison of eight moments of the flight, the raven on the live page and in the film looked nearly the same. The mountains differ, because
  the C++ versions place the fjord by hand and have no ice.
- **Looking around:** the mountains are kilometres away, so circling the raven only shifts their picture. The page moves what
  it has already drawn and fills in the strip that comes into view. The rock and the raven are redrawn from the new angle.
- **Sun:** moving it recomputes the sky, all shadows and the light on the rock. The new light first appears in a draft with a
  quarter of the width and height, and the tiles then replace it with the full picture.

On an iPhone (Chrome, 605×1026 pixels) the page finished loading after 4 s, and 3.5 s of that went into compiling the WGSL. The light for a new
sun height took about 10 ms, and the rain replay ran at 47 to 60 frames per second. This was before the glaciers were added; they and
the takeoff have not been timed.
