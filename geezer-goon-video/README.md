# Geezer Goon — animated music video

An animated video for Oskar's song about the Wednesday G2 ("Geezer Goon") group ride out of Kensington, MD. 4:09, 30 fps, two versions, plus a 20-second test of drawing it in 3D (v4).

| | Files | How it's drawn |
|---|---|---|
| **v2** (current) | [`geezer-goon-v2-720p.mp4`](geezer-goon-v2-720p.mp4) (27 MB) · 1080p master (115 MB) in R2, `austegard-media/geezer-goon/geezer-goon-v2.1-1080p.mp4` | HTML canvas in headless Chromium, one frame at a time, encoded with ffmpeg. Source in [`v2/`](v2/). |
| v4 test (20 s, not published) | clip not in the repo | The [MoCo page](https://austegard.com/fun-and-games/moco/)'s three.js model of Montgomery County, filmed frame by frame along the ride's GPS track. Source in [`v4-moco/`](v4-moco/). |
| v1 | [`v1/geezer-goon-v1-720p.mp4`](v1/geezer-goon-v1-720p.mp4) | pycairo side-scroller. Source in [`v1/`](v1/). |

## v2

The road is the real terrain of a Wednesday ride. Strava's streams for the 2026-09-09 G2 (600 samples: GPS, altitude, speed) are trimmed to the ride proper, smoothed, and drive:

- the road profile: the pack tilts up the real grades (horizontal 6 px/m, vertical 13 px/m, elevation exaggerated 2.2x);
- the speedometer, which reads the ride's actual speed at that distance (about 25 mph through the bridge);
- the odometer, climb counter and ride clock (6:15 to 7:32 PM, scaled to the 77 minutes in the lyric);
- the route map (rotated so north is right, to fit a landscape frame; no basemap).

The song is laid onto the ride with an anchor table (`ANCH0` in `v2/web/core.js`, song second to metres along the activity). "Ridge on to Ross" lands on the real climb at 14.6 km, "Mormon Hill" on the largest climb in the trace (+35 m at 26.1 km), the bridge on the long fast stretch from Cedar to Knowles. Between anchors the rate is smoothed, so scroll speed has no kinks. Where the song skips a long stretch (the pre-chorus between Ross and the hill) the odometer fast-forwards and the HUD says so.

Time of day runs from golden hour to night across the song; the lyric timing comes from the subtitle track embedded in the song's `.m4a`.

Shot list: about 60 cuts over 13 scene types (side-view tracking with depth of field, top-down gate funnel, drone view of the pack, route map, bike computer, calendar, pothole chart, three-pane split, and the rest). `v2/web/timeline.js` holds the shot table, annotations and overlays in one place.

### Rebuild

```bash
pip install playwright librosa imageio-ffmpeg     # Chromium comes from PLAYWRIGHT_BROWSERS_PATH; capture.py points at it
cd v2
# inputs not in the repo: route_raw.json (Strava streams: location, altitude, velocity_smooth),
# subs.srt (ffmpeg -i song.m4a -map 0:1 subs.srt), analysis.json (v1/analyze.py on a 16 kHz wav of the song)
python3 prep.py                                   # writes web/data.js (committed, so the renderer runs without the inputs)
python3 capture.py still 28 73 168                # spot-check frames -> stills/
./render_all.sh                                   # 12 chunks, 4 workers, then mux; needs the song as the audio input
```

About 0.37 s per frame per worker, so roughly 12 minutes on 4 cores. Chunks are resumable: finished ones are skipped.

### Data

`web/data.js` holds route shape in metres relative to the route's own centroid, plus altitude and speed. It carries no absolute coordinates. The first 600 m of the Strava activity, the roll from home to the start on Beach Dr, is dropped in `prep.py` (`RIDE_START`), and the raw streams are not committed.

### Snags

- The Strava tool returns streams inline, not as a file. Copy them to disk and check the point count and maximum step (here 600 points, no step over 78 m) before trusting a hand copy.
- Fonts: Anton, Bebas Neue and Permanent Marker (OFL) are in `web/fonts/`.
- Early review caught the night frames too dark, headlight glows blown out, name tags colliding with lyrics, and a single-file gate stream that overlapped bikes. A first cut of the close-up face was replaced by the real rider rig at high zoom.
- The song file is not in the repo. To re-render without it, take the audio from the 1080p master in the table above: mux the new video with that file using `-map 0:v -map 1:a -c copy`.
- Corrections from Oskar: Karim and Angelo have no beards; the ride starts and finishes on Beach Dr near the base of the temple hill, not at his house.

## v4-moco: the climb in a 3D model of the real place

A 20-second test clip, 1:51 to 2:11 of the song, the verse about "Mormon Hill", where one of the group, Angelo, climbs past everyone on a single-speed bike with a backpack on. It exists to judge the look and to price a full film; the full film has not been made. v2 remains the current video.

The scenery is the MoCo page's: real terrain, streets, buildings and tree cover from public data, with the Washington D.C. Temple at the top of the hill. The riders move along the 2026-09-09 ride's GPS track at the speed recorded there, with the sun where it stood that evening at 7:10 PM and the exposure raised 1.9 times so the riders can be made out. Lyrics, speedometer and elevation strip are v2's code, fed with the values for the filmed spot; the small route map is new.

| Song | Shot |
|---|---|
| 1:51.2 to 1:54.4 | drone behind the group, temple above the hill |
| 1:54.4 to 2:00.9 | in front of Angelo, looking back at him as he climbs standing on the pedals |
| 2:00.9 to 2:04.1 | over the handlebars of the rider behind Angelo |
| 2:04.1 to 2:11.2 | from the roadside near the top, the group riding past |

Each shot starts at the point on the road that v2's anchor table (`ANCH0`, described above under v2) gives for that second of the song, then moves at the ridden speed. The anchor table covers this hill in 13 seconds of song and the ride took about 2 minutes 20, so the position jumps ahead at every cut.

### Rebuild

```bash
export NODE_PATH=$(npm root -g)                    # needs Node Playwright with Chromium
export MOCO_DIR=<checkout of oaustegard.github.io>/fun-and-games/moco MOCO_CACHE=<cache folder>
cd v4-moco
P=<folder outside the repo>                        # streams.json and climb.json hold GPS positions
python3 prep.py $P/streams.json $P/climb.json      # needs numpy; streams.json is the ride's Strava streams, fields listed in prep.py
node render.cjs $P/climb.json out still 113 118 122   # spot-check frames
node render.cjs $P/climb.json out scene            # 3D frames; resumes. Add shot names (drone chase bars roadside) to split the work
node render.cjs $P/climb.json out overlay             # lyrics, speedometer and map on top
ffmpeg -framerate 30 -start_number 3335 -i out/final/%05d.jpg -ss 111.166667 -t 20 -i ../v3-blender/song.m4a \
  -c:v libx264 -crf 17 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart clip.mp4
```

`render.cjs` never edits the MoCo checkout. The changes the film needs (the date; the colours of jerseys, bikes, helmets, skin and hair) are made to the files as they are served to the headless browser.

Two processes side by side on 4 CPUs, no GPU: 2.8 s per 1080p frame each, about 15 minutes for the clip. The full film's 7,480 frames would take about 3 hours the same way.

### Snags

- The page is opened with `?still`, which stops its animation loop; the film calls its frame function with a fixed 1/30 s step, so a frame depends only on its number and the shot it is in.
- The page's traffic is removed, because its cars would drive through the riders.
- In rider view the page hides the rider's shoulders. The handlebar camera sits half a metre behind the head, where the cut showed, so that rider is drawn from simple shapes in that shot.
- `prep.py` cuts the streams to the 2.4 km around the climb and refuses to write its output inside the repo.
- Riders wear the colours they have in v2, and Angelo has his backpack. Their faces, builds and moustaches, and Angelo's single-speed bike, are not modelled.

## v1

Flat vector side-scroller: pycairo frames piped to ffmpeg, four parallel chunks. Fake terrain and speed. `v1/render.py` + `v1/analyze.py`. Lessons kept from it: Python's `hash()` is salted per process, so never use it for animation phase in a chunked render; and a fade that reaches scale 0 makes cairo raise `invalid matrix`.
