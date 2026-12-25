# Geezer Goon — animated music video

An animated video for Oskar's song about the Wednesday G2 ("Geezer Goon") group ride out of Kensington, MD. 4:09, 30 fps, three versions.

| | Files | How it's drawn |
|---|---|---|
| **v2** (current) | [`geezer-goon-v2-720p.mp4`](geezer-goon-v2-720p.mp4) (28 MB) · 1080p master (142 MB) in Cloudflare R2 storage, `austegard-media/geezer-goon/geezer-goon-v2.2-1080p.mp4` | HTML canvas in headless Chromium, one frame at a time, encoded with ffmpeg. Source in [`v2/`](v2/). |
| **v4** | not published | The group rides in a three.js model of the real roads, drawn in headless Chromium. Source in [`v4-moco/`](v4-moco/). |
| v1 | [`v1/geezer-goon-v1-720p.mp4`](v1/geezer-goon-v1-720p.mp4) | pycairo side-scroller. Source in [`v1/`](v1/). |

## v2

The road is the real terrain of a Wednesday ride, from Strava's recording of the 2026-09-09 G2 (GPS, altitude, speed). The loop starts and ends at a parking lot on Beach Dr and is 40 km (24.9 miles). The recording stops at Cedar Ln, a few kilometres short of the lot. That last stretch is filled in from earlier in the same recording, which covers the same road in the same direction on the way to the lot. The data are smoothed and drive:

- the road profile: the pack tilts up the real grades (horizontal 6 px/m, vertical 13 px/m, elevation exaggerated 2.2x);
- the speedometer, which reads the ride's actual speed at that distance (about 25 mph through the bridge);
- the odometer, climb counter and ride clock (6:15 to 7:32 PM, scaled to the 77 minutes in the lyric);
- the route map (rotated so north is right, to fit a landscape frame; no basemap).

The song is laid onto the ride with an anchor table (`ANCH0` in `v2/web/core.js`, song second to metres along the recording). "Ridge on to Ross" lands on the real climb at 14.6 km, "Mormon Hill" on the largest climb in the trace (+35 m at 26.1 km), the bridge on the long fast stretch from Cedar to Knowles. Between anchors the rate is smoothed, so scroll speed has no kinks. Where the song skips a long stretch (the pre-chorus between Ross and the hill) the odometer fast-forwards and the HUD says so.

Time of day runs from golden hour to night across the song; the lyric timing comes from the subtitle track embedded in the song's `.m4a`.

Shot list: about 60 cuts over 13 scene types (side-view tracking with depth of field, top-down gate funnel, drone view of the pack, route map, bike computer, calendar, pothole chart, three-pane split, and the rest). `v2/web/timeline.js` holds the shot table, annotations and overlays in one place.

### Rebuild

```bash
pip install playwright librosa imageio-ffmpeg     # Chromium comes from PLAYWRIGHT_BROWSERS_PATH; capture.py points at it
cd v2
# inputs not in the repo: route_raw.json (Strava streams at full resolution: location, distance, altitude, velocity_smooth)
# and loop.json, {"lot": <metres>, "corner": <metres>}: where the lot and the Cedar corner fall in the recording.
# The result, web/data.js, is committed, so prep.py can be skipped. Only to redo lyric timing or beats: subs.srt (ffmpeg -i song.m4a -map 0:1 subs.srt) and analysis.json (v1/analyze.py)
python3 prep.py                                   # writes web/data.js (committed, so the renderer runs without the inputs)
python3 capture.py still 28 73 168                # spot-check frames -> stills/
./render_all.sh                                   # 12 chunks, 4 workers, then adds ../v3-blender/song.m4a and writes out_1080p.mp4
```

About 0.37 s per frame per worker, so roughly 12 minutes on 4 cores. Chunks are resumable: finished ones are skipped.

### Data

`web/data.js` holds route shape in metres relative to the route's own centroid, plus altitude and speed. It carries no absolute coordinates. The raw streams hold GPS positions and are not committed.

### Snags

- The Strava tool returns streams inline, not as a file. Copy them to disk and check the point count and maximum step before trusting a hand copy.
- Fonts: Anton, Bebas Neue and Permanent Marker (OFL) are in `web/fonts/`.
- Karim and Angelo, two of the riders drawn, have no beards.

## v4-moco: the whole song in a 3D model of the real roads

The scenery is the [MoCo page](https://austegard.com/fun-and-games/moco/), a three.js model of Montgomery County, Maryland, with real terrain, streets, buildings and tree cover. 49 shots, 195 of the song's 249 seconds, are filmed in it. The other 54 seconds keep v2's own drawings, where the song shows a calendar, a chart, the bike computer or the map.

Each shot is a stretch of road from the 2026-09-09 ride. The group follows the recorded GPS track at the recorded speed, slowed at the barricades and in a few other shots, and quickened by up to a fifth in the sprint and four others. The seven named riders wear the jersey, helmet, skin and hair colours they have in v2. The colours of the other 31, and everyone's place in the group, are invented.

Three things on screen do not match the place being filmed:

- The speedometer, distance, clock and map dot follow v2's timeline through the whole song. When a lyric names a street, such as Jones Bridge, Kensington Parkway or East-West Highway, the picture shows that street even if the distance shown belongs to another part of the ride.
- The light is set for the picture. It runs from late-afternoon sun to dark between the first shot and the last, while the clock on screen runs from 6:15 to 7:31 PM.
- Barricades, park gates, walkers, the dog, the stroller, the Garrett Park sign and one traffic light were added for the lyrics.

What it does not have: the riders' faces, builds and moustaches, Angelo's single-speed bike, and cars, because the MoCo page's cars would drive through the riders. Trees look more yellow in low sun than they do in early September.

### Rebuild

This needs the ride's Strava streams, which are private and not in the repo.

```bash
export NODE_PATH=$(npm root -g)                    # needs Node Playwright with Chromium
export MOCO_DIR=<checkout of oaustegard.github.io, worked at c8f33ce>/fun-and-games/moco
export MOCO_CACHE=<folder for downloaded map blocks, may start empty>
P=<folder outside the repo>                        # streams.json, loop.json (see v2) and ride.json; two of them hold GPS positions
cd v4-moco
python3 prep.py $P/streams.json $P/loop.json $P/ride.json   # cuts out the road around each shot; needs numpy
node render.cjs $P/ride.json out still 21 68 113            # single frames at these song seconds, as out/still_000021.jpg
node render.cjs $P/ride.json out survey                     # looks for trunks and lamp posts in front of the camera, without drawing
for i in 1 2 3; do node render.cjs $P/ride.json out scene & done; wait    # the 3D frames; run again to continue
node render.cjs $P/ride.json out overlay                    # lyrics, speedometer and map, and v2's scenes, into out/final/
ffmpeg -framerate 30 -i out/final/%05d.jpg -i ../v3-blender/song.m4a -map 0:v -map 1:a \
  -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart film.mp4
```

With 4 CPUs and no GPU, three processes drew the 5,852 3D frames at 1080p in about 1 hour 45 minutes, and the overlay took about 6 minutes more. The song file is in the folder of a Blender version, `v3-blender/`.

- `shots.json`: for each shot, its time in the song, its place in metres from the parking lot, the riders' order and the camera's path.
- `film.js`: riders, props and cameras. It runs inside the MoCo page and advances it by 1/30 s per frame, so a frame always comes out the same.
- `field.txt`: colours of the 31 other riders.
- `render.cjs`: opens the page in headless Chromium and saves the frames. It also changes the page's date and riders in the files as the browser asks for them, so the checkout stays as it is.
- `overlay.html`: the lyrics, labels, speedometer, elevation strip and map.

## v1

Flat vector side-scroller: pycairo frames piped to ffmpeg, four parallel chunks. Fake terrain and speed. `v1/render.py` + `v1/analyze.py`. Lessons kept from it: Python's `hash()` is salted per process, so never use it for animation phase in a chunked render; and a fade that reaches scale 0 makes cairo raise `invalid matrix`.
