# Raven over a fjord

![A raven on a lichen-covered rock, looking down a fjord at low sun, with mist on the water and snow on the peaks](raven-fjord.png)

The same scene exists three times, all of it drawn by code that Claude, an AI, wrote:

- **The picture above**, rendered by one C++ file.
- **A 5-second film** (still rendering, link to follow) in which the raven takes off and flies toward the sun, rendered by an
  extended version of that file.
- **[A live page](https://experiments.austegard.com/raven-fjord/web/)** with the same takeoff, computed in the browser by
  the visitor's graphics card.

## The picture

Oskar asked what the most impressive thing was that Claude could draw with code alone, and this picture was the answer.
Making it took no 3D software, ready-made 3D models, image textures or image generator. `raven.cpp` describes the
scene and renders it, using only the C++ standard library and OpenMP (which spreads the work over the CPU cores).
`post.py` then adds a soft glow to bright areas, adjusts contrast and colour, and saves a normal image.

### Run it

```sh
g++ -O3 -march=native -ffast-math -fopenmp -w raven.cpp -o raven
./raven 1920 1200 72 out.raw          # width, height, samples per pixel, raw brightness data
python3 post.py 1920 1200 out.raw out.png 1.15   # same width and height; 1.15 is the exposure, higher is brighter
```

This was run on Linux with g++; `post.py` needs numpy, scipy and Pillow. The full picture took 5 min 10 s on 4 CPU cores. For a rough preview, use
`960 600 6` (and `960 600` for `post.py`), which takes about 15 s.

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

Claude viewed small previews and revised the code before the full render.

### Weak spots

- The eye is small and dull.
- The bill meets the face too abruptly. The bristles that should cover the join barely show.
- The nearest trees look like plastic cones.
- The rock is too smooth up close.
- The far wingtip shows as a reddish edge.

## The film

`takeoff.cpp` is `raven.cpp` with a jointed wing, legs that push off, and code that works out from the time alone where
the bird is and how it is posed.
`takeoff.sh` renders all 240 frames, 48 per second:

```sh
./takeoff.sh                # 1280×800, 48 samples per pixel; about an hour or more on 4 CPU cores
./takeoff.sh 640 400 16     # rough version
```

It needs g++ and ffmpeg, and Python with numpy, scipy and Pillow. Everything it makes goes into a folder named after the
size, such as `render-1280x800-48/`. Finished frames stay there, so an interrupted run continues where it stopped.

- **Camera:** it stands still, so the landscape is rendered as one clean picture plus seven grainier ones 0.9 s apart.
  Fading from one grainy picture to the next makes the mist and water drift.
- **Takeoff:** the raven crouches, leans over the edge, pushes forward with its legs, drops to gain speed, then climbs.
  In a first version it reared up and jumped backward, because the body tilted up 41° as it left the rock. In the current
  version the body leaves the rock almost level and is 18° nose-down 0.3 s later.
- **Wings:** the folded and the open wing are the same feathers, blended from one position to the other. Only the small
  feathers on the underside are added as the wing opens. Any part of a
  wing that would cut into the body is pushed out to the body's surface.
- **Blur:** each frame averages the bird at 16 closely spaced instants, which gives motion blur.

## The live page

`web/` draws the scene with WebGPU, which lets a web page run programs on the graphics card. The scene is about 530
lines of WGSL, the language those programs are written in: `shaders-land.js` holds the landscape, the rock and the final
colour processing, `shaders-bird.js` the raven and its flight. `app.js` runs the programs in order and handles the
buttons. The page downloads code only, no images or models.

- **Loading:** the graphics card builds the mountains, runs 2.2 million simulated water droplets over them, and shapes the
  feathers.
- **Landscape:** redrawing all of it every frame would be too slow, so each frame redraws as many 8×8-pixel tiles as the
  graphics card has time for and averages them with earlier results. Because tiles keep being redrawn, the mist and water
  keep moving.
- **Raven:** its 257,000 triangles are posed and drawn up to four times per frame, at slightly different instants, and
  averaging the results gives motion blur.
- **Light:** the raven's shadows come from a shadow map, a picture of the bird as seen from the sun. The C++ version
  instead follows individual rays of light. Compared side by side at eight moments of the flight, the web and C++ versions
  look nearly the same.
- **Sun slider:** moving the sun recomputes the sky, all shadows and the light on the rock.

So far the page has run only on a software emulator of a graphics card. That shows it draws correctly but says nothing
about its speed. It needs a browser with WebGPU, such as current Chrome, Edge or Safari.
