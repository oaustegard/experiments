# Raven over a fjord

![A raven on a lichen-covered rock, looking down a fjord at low sun, with mist on the water and snow on the peaks](raven-fjord.png)

This picture was drawn by code that Claude wrote. No 3D software, 3D models, image textures or image generator was
involved: the scene and the renderer are both in `raven.cpp`, which uses only the C++ standard library and OpenMP.
`post.py` then adds a soft glow to bright areas, adjusts contrast and colour, and saves a normal image.

Oskar Austegard, who runs this repo, had asked whether Ethan Mollick could be right that Claude [made a short film about a gorilla "entirely in
code"](https://bsky.app/profile/emollick.bsky.social/post/3n5szj2ztyk2y), and then what the most impressive thing was
that Claude could draw with code alone.

## Run it

```sh
g++ -O3 -march=native -ffast-math -fopenmp -w raven.cpp -o raven
./raven 1920 1200 72 out.raw          # width, height, samples per pixel, output
python3 post.py 1920 1200 out.raw out.png 1.15   # the last number is the exposure
```

`post.py` needs numpy, scipy and Pillow. The full picture took 5 min 10 s on 4 CPU cores. For a rough preview, use
`960 600 6`, which takes about 15 s.

## How it is made

- **Mountains:** a height map built from noise, then worn down by 2.2 million simulated water droplets. The code picks
  rock, grass, forest or snow by height and slope.
- **Trees:** each conifer is a cone with a random position and size, added to the ground height as the picture is drawn, up to 6 km from the camera.
- **Sky, haze and mist:** the sky's colour is computed from how air and haze scatter sunlight. The mist is lit
  by the same sun, and the mountains cast shadows through it.
- **Water:** a flat surface with rippled reflections of the mountains and sky.
- **Raven:** a body made of rounded cones, covered in about 1,600 small curved feather meshes that follow its surface.
  Wing, tail and leg feathers are placed separately. The bird is about 217,000 triangles and its rock 766,000, lit by path
  tracing, which follows light as it bounces between surfaces.

Claude looked at four previews and corrected the code after the first three. The first bird was bright blue, had no visible eye and lost its
tail at the edge of the frame, and the forest looked like melted plastic until the trees became separate cones.

## What is still wrong

- The eye is small and dull.
- The bill meets the face too abruptly. The bristles that should cover the join barely show.
- The nearest trees look like plastic cones.
- The rock is too smooth up close.
- The far wingtip shows as a reddish edge.
