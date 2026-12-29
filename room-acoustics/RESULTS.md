# room-acoustics: placing a speaker from a photo and a few microphone clips

A room makes some bass notes boom and others vanish, and which ones depends on where the speaker and the listener are.
Sound waves in a room can be simulated on a graphics card in the browser. The question was whether a photo of the room
gives such a simulation good enough dimensions to say where the speaker should go, and what a microphone adds.
[Bass Map](https://experiments.austegard.com/room-acoustics/web/) is the page that does it for your own room.

## Answer

Yes, in plain and nearly empty rooms, with a tape measure for walls the photo did not show.

"Unevenness" is how much louder or quieter than even a typical bass note is at the listener, in dB; lower is better. In four measured
rooms, the middle-ranked speaker spot scored 3.55 dB <!-- @evidence[[results/summary.json#real_all.median]] -->
and the best 1.77. <!-- @evidence[[results/summary.json#real_all.best]] -->
With sizes a depth model read from real photos, the chosen spot scored 2.49 dB, <!-- @evidence[[results/summary.json#real_all.photo.pick]] -->
and with tape-measured sizes 2.35. <!-- @evidence[[results/summary.json#real_all.tape.pick]] -->

With known dimensions and only spots against a wall, the choice scored 2.49 dB <!-- @evidence[[results/walls.json#mean.wall_true.pick]] -->
and the middle-ranked spot 3.43. <!-- @evidence[[results/walls.json#mean.wall_true.typical]] -->
A stereo pair gains less: 2.60 <!-- @evidence[[results/walls.json#mean.pair_true.pick]] -->
against 3.00. <!-- @evidence[[results/walls.json#mean.pair_true.typical]] -->

With errors in the room's size, the first suggestion scored 2.62 dB <!-- @evidence[[results/crawl.json#mean.pick]] -->
and the smoothest of five recorded ones 2.12. <!-- @evidence[[results/crawl.json#mean.helped5]] -->
Predicted and measured response correlated at
0.29 from the photo <!-- @evidence[[results/summary.json#real_all.photo.spectrum_corr]] -->
and 0.70 after three recordings. <!-- @evidence[[results/summary.json#real_all.photo+3.spectrum_corr]] -->

Ear height, furniture, open-plan rooms and a real phone's microphone were not tested.

## Findings

Findings 1 to 3 and 10 use simulated photo errors, which give 48 cases. Findings 4 and 5 use the errors a depth model made on seven real photos.
All are scored on the same eight measured maps: four rooms, two listener positions each.

1. **A photo did about as well as recording at six random spots near the walls** (`results/study.json`, `results/study_roomB.json`).
   The photo's pick averaged 2.53 dB <!-- @evidence[[results/summary.json#all.photo.pick]] -->
   and the best of six random spots 2.59 dB. <!-- @evidence[[results/summary.json#all.try6]] -->
   The photo won on 5 of 8 maps. <!-- @evidence[[results/baselines.json#photo_beats_six_random]] -->
   Recording in all four corners and keeping the best gives 2.62 dB, <!-- @evidence[[results/baselines.json#best_corner]] --> so trying the corners is the
   simplest rival to the photo. Recording at the photo's five favourite spots and keeping the best gives 2.22 dB. <!-- @evidence[[results/summary.json#all.photo.shortlist5]] -->
2. **The room's own geometry probably matters.** A control that treats every room as the same 4.5 × 6.0 × 2.6 m box averaged
   3.26 dB, <!-- @evidence[[results/summary.json#all.generic.pick]] -->
   the same as a corner. The photo beat it by 0.73 dB on average, <!-- @evidence[[results/summary.json#all.photo_vs_generic.mean]] -->
   but lost to it on 2 of the 8 maps, <!-- @evidence[[results/summary.json#all.photo_vs_generic.generic_better]] --> so eight maps do not settle it.
3. **The result repeated in Room B, which played no part in choosing any setting** (`results/study_roomB.json`). The photo's pick scored 2.60 dB there, <!-- @evidence[[results/summary.json#roomB.photo.pick]] -->
   the tape's 2.38 dB <!-- @evidence[[results/summary.json#roomB.tape.pick]] -->
   and the middle-ranked spot 3.56 dB. <!-- @evidence[[results/summary.json#roomB.median]] -->
4. **One photo gets the proportions better than the size** (`results/photo_planes.json`). Over seven photos the ceiling height was wrong by 9.5% (root mean square), <!-- @evidence[[results/summary.json#photos.height_err_rms_pct]] -->
   ranging from -6.8% (too low) <!-- @evidence[[results/summary.json#photos.height_err_min_pct]] -->
   to +19.1% (too high). <!-- @evidence[[results/summary.json#photos.height_err_max_pct]] -->
   Five photos also showed one wall from corner to corner. In four of them the ratio of width to height was right within 1% (the worst was -1.0%), <!-- @evidence[[results/summary.json#photos.shape_err_pct.1]] -->
   so knowing one real length would have corrected both. In the fifth it was off by -9.8%. <!-- @evidence[[results/summary.json#photos.shape_err_pct.4]] -->
5. **Microphone recordings correct the size but barely change the pick** (`results/real_photos.json`, `results/real_photos_roomB.json`). Averaged over length, width and height,
   the error fell from 8.9% <!-- @evidence[[results/summary.json#real_all.photo.dim_err_pct]] -->
   to 6.9% with one recording <!-- @evidence[[results/summary.json#real_all.photo+1.dim_err_pct]] -->
   and 3.1% with three. <!-- @evidence[[results/summary.json#real_all.photo+3.dim_err_pct]] -->
   The pick went from 2.49 to 2.34 dB, <!-- @evidence[[results/summary.json#real_all.photo+3.pick]] -->
   and with the 48 simulated errors it stayed at 2.52 dB. <!-- @evidence[[results/summary.json#all.photo+3.pick]] -->
   Getting the size wrong by one factor shifts every resonance by that factor and leaves the pattern of good and bad
   spots across the floor mostly in place, which would explain why the pick survives.
6. **A plain box explains only part of a real room** (`results/oracle.json`). Fitted to 40 microphone positions with the speaker in one place, it predicted
   the responses for the speaker's other place with an average correlation of 0.72. <!-- @evidence[[results/summary.json#oracle.mean_spectrum]] -->
   Three recordings already reach 0.70, so better predictions need a better room shape or wall model.
   It ranked the spots with a correlation of 0.60 (1 is the right order, 0 is chance). <!-- @evidence[[results/summary.json#oracle.mean_rank]] -->
7. **The GPU solver is accurate** (`test/verify.mjs`). Its error against a double-precision run is at most -87.5 dB, <!-- @evidence[[results/summary.json#verify.worst_db]] -->
   about one part in 24,000 of the signal's peak, and the ten lowest resonances of a box are within 0.42% of theory. <!-- @evidence[[results/summary.json#verify.worst_mode_pct_vs_theory]] -->
8. **Simulating every audible note is affordable only for a tiny room; bass is cheap** (`results/gpu_timing.json`). Placement needs 30 to 150 Hz, where 17 cm cells are
   enough and a 32 m² room takes 17,664 of them, <!-- @evidence[[results/gpu_timing.json#rows.5.cells]] -->
   or 0.79 ms on a Mac's GPU. <!-- @evidence[[results/summary.json#gpu.ms_per_candidate_room]] -->
   One second at 44.1 kHz with 256³ cells covers a cube of 3.45 m and took 18.4 s on the Mac, <!-- @evidence[[results/summary.json#gpu.second_256_s]] -->
   and even there waves travel within 2% of the right speed only up to about 3.3 kHz. Halving the cell size costs sixteen times the work.
9. **The prediction still helps when speakers have to stand against a wall** (`results/walls.json`). These are means over the eight maps, with the room's true size:

   | placing | middle-ranked | first suggestion | best of five suggestions | best there is |
   |---|---|---|---|---|
   | one speaker, 10 to 45 cm from a wall | 3.43 dB | 2.49 | 2.08 | 1.81 |
   | a pair on one wall, facing the listener | 3.00 | 2.60 | 2.50 | 2.11 |
   | a subwoofer anywhere on the floor | 3.57 | 2.53 | 2.14 | 1.70 |

   Two speakers playing the same bass already even each other out, so a pair has the least to gain. Only five of the eight maps have room for such a pair,
   so its row is the least certain.
10. **Recording at the suggested spots beats correcting the map** (`results/crawl.json`). The first suggestion averaged 2.62 dB. <!-- @evidence[[results/crawl.json#mean.pick]] -->
   Keeping the smoothest of three recorded spots gave 2.25 dB, <!-- @evidence[[results/crawl.json#mean.helped3]] -->
   of five 2.12, <!-- @evidence[[results/crawl.json#mean.helped5]] -->
   and of eight 2.03. <!-- @evidence[[results/crawl.json#mean.helped8]] -->
   Correcting the room's size from the five recordings and then recording at three newly suggested spots gave 2.02, <!-- @evidence[[results/crawl.json#mean.helped53]] -->
   no better than eight spots from the first map.
11. **A few cuts from one recording even out the seat and its surroundings** (`results/filters.json`). At 150 seats in the measured rooms, up to four equaliser cuts worked
   out from one recording took the unevenness from 2.54 to 1.82 dB <!-- @evidence[[results/filters.json#one at the seat]] -->
   at the seat and from 2.61 to 2.03 dB <!-- @evidence[[results/filters.json#one nearby]] -->
   at other measured points up to 45 cm away. Averaging three recordings did no better, at 2.03 dB. <!-- @evidence[[results/filters.json#three nearby]] -->
12. **Recordings fix the floor's size and leave the ceiling to the tape measure** (`results/correct.json`). On each of the eight maps the room was sized by a rough guess and corrected from
   recordings at five suggested places. The floor's sides went from 6.0% off <!-- @evidence[[results/correct.json#mean.start.floor_err_pct]] -->
   to 2.1%, <!-- @evidence[[results/correct.json#mean.tight.floor_err_pct]] -->
   while the ceiling went from 1.5% <!-- @evidence[[results/correct.json#mean.start.height_err_pct]] -->
   to 2.1%. <!-- @evidence[[results/correct.json#mean.tight.height_err_pct]] -->
   Letting the ceiling scale with the floor made it worse, at 4.3%, <!-- @evidence[[results/correct.json#mean.tied.height_err_pct]] -->
   so the page barely moves the height it is given. The correlation with the recordings rose from 0.30 <!-- @evidence[[results/correct.json#mean.start.agree]] -->
   to 0.68, <!-- @evidence[[results/correct.json#mean.tight.agree]] -->
   but the corrected map's first suggestion was no better, at 2.82 dB <!-- @evidence[[results/correct.json#mean.tight.pick]] -->
   against 2.70. <!-- @evidence[[results/correct.json#mean.start.pick]] -->

![Four floor plans of one room, coloured by how uneven the bass is at the listener for a speaker at each spot: measured, then predicted from a tape measure, from one photo, and from a photo with three microphone positions. The predicted plans show the same bad bands and corners as the measured one.](results/placement_maps.png)

*The VR Lab, 6.98 × 8.12 m. The triangle is the listener and the circle is each plan's best spot near a wall. In this room the tape, the photo and
the photo with recordings all pick the same spot, which measures 2.9 dB; the best measured spot is 2.1 dB.*

## Method

**Rooms.** The [ISOBEL Sound Field dataset](https://zenodo.org/records/4501339) (CC BY 4.0) has four nearly empty rooms
in Denmark: the Listening Room (4.14 × 7.80 × 2.78 m), the VR Lab (6.98 × 8.12 × 3.03 m), the Product Room (9.13 × 12.03 × 2.60 m) and
Room B (4.16 × 6.46 × 2.30 m). In each, a subwoofer-sized speaker stood at two places in turn and a microphone recorded it at
every point of a 32×32 grid. Swapping a speaker and a microphone leaves the response between them unchanged, so one grid
read backwards is a measured map: a listener where the speaker stood, and a speaker tried at every grid point.
Four rooms with two speaker positions make eight maps. The speaker stood 0.2 m above the floor and the grid was at 1.0 m (1.3 m in the
Product Room), so read backwards the listener's ear is 0.2 m from the floor. Read forwards, the same numbers compare listening spots for a speaker on
the floor.
Room B's report gives no speaker positions, so `study/srcpos.py` finds them from the sound's arrival times in the
same recordings. For the six positions in the other three rooms it lands within 0.02 to 0.19 m of the published ones.

**Score.** "Unevenness" is the standard deviation, in dB, of the response between 30 and 150 Hz in narrow bands (a sixth of an octave, two semitones, each),
after removing one smooth curve shared by all spots (the speaker's and microphone's own response). Lower is better. The
candidate spots are the grid points 0.12 to 0.9 m from a wall and more than 1 m from the listener, thinned to 162 to 306 per map.
How a difference of 1 dB in this score sounds was not tested.

**Prediction.** The room is a plain box. A wave simulation computes the response from the listener to every candidate
spot, with one absorption value for all surfaces. The listener's position is given exactly. The room's size comes from one of these:

- *tape*: the published dimensions;
- *photo*: the published dimensions with a random error like the one a depth model makes from one photo (8% on the overall
  size, 3% on each axis). The same six random errors are used on every map, which makes 48 cases. They average 5.3% per dimension;
- *photo, twice the size error*: the same errors applied twice over, about 11% per dimension;
- *photo + 1* and *photo + 3*: the same, then the dimensions and one absorption value per pair of walls are adjusted to fit recordings at one
  or three microphone positions. Someone doing this would have to know where the microphone was to about 7 cm. The recordings come from the other speaker position, so the map being scored is never used;
- *generic*: a control that uses one fixed 4.5 × 6.0 × 2.6 m box for every room and places the listener and spots at the same
  fractions of its length and width.

The *corner* figure is the average of the measured scores at the spots nearest the four corners (`study/baselines.py`).

The assumed noise in a recording was tuned on the Listening Room, and no other room was used to tune anything.
The grid spacing follows the room's size, to save time.

**Real photos.** The dataset's reports contain seven wide photos of the rooms. MoGe-2, an open model that turns one photo into
a 3D surface in metres, was run on each, and `study/geo.py` reads off floor, ceiling and wall planes. `study/real.py`
then repeats the placement test with those errors. No photo shows a whole room. A side the photo does not show is the tape
value scaled by the photo's average error on the sides it does show: the length or the width in three rooms, and both in the Product Room.
The report does not say which walls the VR Lab photos show, so the wall that reads longer is taken to be the longer one.

**Walls and pairs.** `study/walls.py` repeats the placement test with narrower choices. A pair is two places on one wall, 1 to 3.2 m apart, whose distances to the
listener differ by less than 35 cm and which the listener sees 25 to 80 degrees apart. Its response is the sum of the two complex responses, measured
and simulated alike, since both speakers play the same bass.

**Page.** `web/` takes the room's size, or reads it off one photo: the reader marks the far wall's four corners and enters one real length, and
the perspective gives the rest (`web/js/photo.js`), so no depth model is downloaded. That method was checked for size only: with one real length given, the wall's width came out within 0.3% on two photos of the VR Lab and
9.6% low on one of Room B (`test/photo.mjs`). Speakers are tried along the walls, or on and beside the furniture the
reader marks there, and a subwoofer anywhere on the floor. A simulated source at the listener's seat covers every position in one run. The test sound is a hum that rises from 24 to 400 Hz in 4.5 seconds and repeats every 6; the page finds it in the
recording, removes it and is left with the room's response (`web/js/sound.js`). The tests run on measured rooms: `test/sound.mjs` for the
recordings, `test/parity.mjs` for the page's acoustics against the study's Python, `test/photo.mjs`, `test/filters.mjs`, `test/correct.mjs` for the room's correction, and `test/page.mjs` for the whole page in headless Chromium.

**Solver.** `web/webgpu-kit/wave.js` steps the 3D wave equation on a grid in WebGPU: each cell is updated from its six neighbours, and walls absorb a
fixed share. It runs hundreds of small rooms at once, which is what adjusting a room to recordings needs. The study itself ran on a
CPU version of the same scheme (`study/fdtd.c`, checked against theory in `study/check.py`). `node test/verify.mjs` checks the GPU version in
headless Chromium and needs Playwright. The solver now lives in [webgpu-kit](https://github.com/oaustegard/webgpu-kit), and the page
runs the same scheme on the CPU where a browser has no WebGPU.

**To rerun**, in `study/` (the fetched data stays out of git; after the downloads, the runs take about 25 minutes on four cores).
It needs a C compiler, `pdfimages` from Poppler, and Python 3 with numpy, scipy, Pillow, onnxruntime and matplotlib. `h_100` is the microphone
height in cm, `$s` the speaker position, and `6` the number of random photo errors:

```bash
gcc -O3 -march=native -ffast-math -fPIC -shared -o libfdtd.so fdtd.c && python3 check.py
python3 fetch.py inputs                                   # reports, photos, MoGe-2 weights (1.3 GB)
for s in 1 2; do                                          # the measured grids, about 2 minutes each
  python3 fetch.py "Listening Room" ListeningRoom h_100 $s; python3 fetch.py "VR Lab" VRLab h_100 $s
  python3 fetch.py "Product Room" ProductRoom h_130 $s;     python3 fetch.py "Room B" RoomB h_100 $s; done
A=tape,generic,photo,photo2x,photo+1,photo+3; export OMP_NUM_THREADS=1
python3 study.py ListeningRoom,VRLab,ProductRoom 6 $A ../results/study.json; python3 study.py RoomB 6 $A ../results/study_roomB.json
python3 geo.py {ListeningRoom,VRLab,ProductRoom}-00{0,1} RoomB-000
python3 real.py ../results/real_photos.json ListeningRoom,VRLab,ProductRoom; python3 real.py ../results/real_photos_roomB.json RoomB
python3 oracle.py ListeningRoom,VRLab,RoomB,ProductRoom ../results/oracle.json; python3 figure.py; python3 baselines.py; python3 summarize.py ../results
python3 walls.py ../results/walls.json 3; python3 crawl.py 6 ../results/crawl.json 3; python3 calibrate.py ../results/calibrate.json    # the page's recording step, and its dB numbers
python3 export.py DIR                                     # measured rooms for the tests in ../test
```

## Log

### Round 1 (2026-12-29)

Oskar asked whether the room-acoustics simulation suggested for WebGPU could be combined with working out a room's
geometry from photos, and used with microphones for audio tuning and speaker placement.

**Prior art, from a handful of searches.** Apps that combine a phone's depth sensor with a microphone exist (BetterAudio, SonarRoom, Studio
Acoustic Planner), browser wave solvers exist (Wave Tracer), and one measured impulse response is known to correct a
visual room model: a [2026 paper](https://arxiv.org/pdf/2609.36295) cut the reverberation-time error from 31.9% to 11.4% that way.
The combination of a photo, a wave solver, microphone correction and placement did not turn up in those searches.

**The estimate for one second of sound.** The suggestion had been "minutes on the GPU, most of a day on one CPU thread" for 256³ cells at 44.1 kHz. The Mac took
18.4 s. The compiled CPU solver runs at about 370 million cells a second on one thread, which makes it about 33 minutes.

| speaker spot chosen by | simulated photo errors, 48 cases | real photo errors, 14 cases |
|---|---|---|
| typical (median) spot | 3.55 dB | 3.55 dB |
| corner, average of four | 3.26 | 3.26 |
| same box for every room | 3.26 | |
| photo, twice the size error | 2.76 | |
| photo | 2.53 | 2.49 |
| photo + 1 recording | 2.54 | 2.37 |
| photo + 3 recordings | 2.52 | 2.34 |
| tape measure | 2.35 | 2.35 |
| best measured spot | 1.77 | 1.77 |

All averages are over the same eight measured maps, so differences of 0.1 to 0.2 dB between rows mean little. The spread of the photo's gain between
maps is 0.35 dB (standard deviation).

**What went wrong on the way.** Rounding errors in the solver made the average pressure in the room drift, and
the first Mac timing ran on rooms with undefined dimensions and returned silence; the solver now refuses both. The test of the box's
resonances looked for each peak at a list of frequencies that included the predicted one, so it could
report perfect agreement; it now measures the peak independently. After the Listening Room and VR Lab photos it looked as if
proportions always come out within 1%, and Room B's photo showed otherwise.

**Licences.** The MoGe-2 weights are for non-commercial use (CC BY-NC-SA 4.0 and Waymo's terms, restated by Microsoft on 2026-12-11), so a page
that ships them has to respect that. The recordings are CC BY 4.0, Aalborg University and Bang & Olufsen.

### Round 2 (2026-12-29): the page

Oskar asked for the page. While it was being built, Oskar pointed out that people do not put speakers in the middle of a room: they stand in, on or beside
furniture against a wall, and only a subwoofer ends up almost anywhere. The first version coloured the whole floor for every speaker. The published one asks what is being
placed. Speakers, alone or as a pair, are tried along the walls or at the furniture marked on the plan, and only a subwoofer gets the whole floor.
`study/walls.py` was run to see whether the prediction still helps with so few places to choose from (finding 9).

**What the simulation predicts can be printed next to what the phone records.** Over 1,483 places near the walls, a map's middle prediction was 0.85 to 1.09 times
the middle measurement, 0.95 in the median map, and a single place was off by 0.70 dB on average (`results/calibrate.json`, with each room's published size), so the page shows the prediction unscaled.

**The recording step.** `test/sound.mjs` plays the test sound through twelve measured responses from three of the rooms, with a small speaker's roll-off and distortion, room noise and a
loop that starts at a random moment. The recovered response is off by 0.16 to 0.26 dB (root mean square) in the seven cases with a usable recording, and silence, plain noise and a
recording cut short are refused (`results/sound.json`). In `test/page.mjs` the whole page runs on one measured room with sizes that start 3% off. Its recorded numbers came within 0.26 dB of
the measured ones for one speaker at five places, and within 0.64 dB for three pairs.

