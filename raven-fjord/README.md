# Raven over a fjord

![A raven on a lichen-covered rock, looking down a fjord at low sun, with mist on the water and snow on the peaks](raven-fjord.png)

Claude wrote the code that drew this picture, as an answer to what the most impressive thing was that it could draw with
code alone. It used no 3D software, ready-made 3D models, image textures or image generator. `raven.cpp` describes the
scene and renders it, using only the C++ standard library and OpenMP (which spreads the work over the CPU cores).
`post.py` then adds a soft glow to bright areas, adjusts contrast and colour, and saves a normal image.

## Run it

```sh
g++ -O3 -march=native -ffast-math -fopenmp -w raven.cpp -o raven
./raven 1920 1200 72 out.raw          # width, height, samples per pixel, raw brightness data
python3 post.py 1920 1200 out.raw out.png 1.15   # same width and height; 1.15 is the exposure, higher is brighter
```

This was run on Linux with g++; `post.py` needs numpy, scipy and Pillow. The full picture took 5 min 10 s on 4 CPU cores. For a rough preview, use
`960 600 6` (and `960 600` for `post.py`), which takes about 15 s.

## How it is made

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

## Weak spots

- The eye is small and dull.
- The bill meets the face too abruptly. The bristles that should cover the join barely show.
- The nearest trees look like plastic cones.
- The rock is too smooth up close.
- The far wingtip shows as a reddish edge.
