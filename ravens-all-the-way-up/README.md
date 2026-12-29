# Ravens All the Way Up

A 75-second looping film, 1920x1080 at 25 fps, drawn by shaders. The camera pulls back from a raven into its
flock, and the flock turns out to be a raven, which is one bird in the next flock. This happens three times, moving
from dawn to daylight to dusk and back to dawn, and the last frame leads into the first. Every shape comes from
formulas in `film.js`: there is no artwork, no imported 3D model and no AI-generated imagery.

- [Watch it](https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/muninn/video/2026/12/ravens-all-the-way-up.mp4) (H.264, 126 MB)
- [Higher-quality master](https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/muninn/video/2026/12/ravens-all-the-way-up-master.mp4) (HEVC, 192 MB)

## How it works

- **The raven** is 634 surface patches: feathers, body and beak. One function, `raven()`, turns a patch and a position
  on it into a point in space. It shapes the raven that is drawn, and it also places the 4,194,304 small ravens that
  form a large one. A small raven is 1/1000 the size of the raven it belongs to.
- **The loop:** wingbeats, swirling and detail depend only on how large a raven appears. After a zoom of 1000x the
  picture is therefore the same again, apart from the light. The light returns to dawn after three zooms.
- **The sound** (`score.py`) is a chord that seems to fall forever (a Shepard-Risset glissando) through F major,
  C major and A minor, with wing noise in time with the wings on screen.

## Rebuild

`node local.cjs '{"w":640,"h":360,"ss":1,"N":20000,"caps":[1000,2000,20000,60000],"K":4}' 0,0.5,0.9 still` draws three
test stills without a GPU. The numbers `0,0.5,0.9` are positions in the film, which runs from 0 to 3, one per zoom.

The film was rendered on an M5 Max laptop in 22 minutes, through the GPU Bridge: a web page that runs WebGPU jobs sent
to a private repository. `movie.sh` and `fetch.py` call `scripts/gpu_bridge.py` from the private `claude-workspace`
repository. Without access to it, call `createFilm` in `film.js` from any page with WebGPU.

    # job name, size (ss = supersampling), first frame, frames, total frames, motion-blur samples, bits/s, codec, timeout ms
    ./movie.sh part-a '{"w":1920,"h":1080,"ss":2}' 0 960 1875 10 24000000 hvc1.1.6.L150.B0 1800000
    ./movie.sh part-b '{"w":1920,"h":1080,"ss":2}' 960 915 1875 10 24000000 hvc1.1.6.L150.B0 1800000
    python3 fetch.py part-a; python3 fetch.py part-b      # each writes part-?/video.npy
    python3 -c "import numpy as np; [np.load(f'part-{p}/video.npy').tofile(f'{p}.hevc') for p in 'ab']"
    cat a.hevc b.hevc > all.hevc
    python3 score.py 25 score.wav                         # 25 = seconds per zoom
    ffmpeg -r 25 -i all.hevc -c copy -bsf:v setts=ts=N*512:duration=512:time_base=1/12800 video.mp4
    ffmpeg -i video.mp4 -i score.wav -c:v copy -tag:v hvc1 -c:a aac -b:a 256k film.mp4

## Known flaws

- For about a second as each flock closes into a raven, sky shows through the belly.
- The sound was made without listening to it. It was measured for clashing notes and loudness.
