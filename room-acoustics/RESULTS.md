# room-acoustics: placing a speaker from a photo and a few microphone clips

A room makes some bass notes boom and others vanish, and which ones depends on where the speaker and the listener are.
Sound waves in a room can be simulated on a graphics card in the browser. The question was whether a photo of the room
gives such a simulation good enough dimensions to say where the speaker should go, and what a microphone adds.
[Bass Map](https://experiments.austegard.com/room-acoustics/web/) is a page built on the result. You enter your room's size, or mark
the corners of one wall in a photo. The page suggests places for speakers or a subwoofer, checks them through the phone's microphone, and
works out equaliser settings from a recording at your seat.

## Answer

Yes, in plain and nearly empty rooms, with a tape measure for walls the photo did not show.

"Unevenness" is how far bass notes typically stray from equal loudness at the listener, in dB; lower is better. The simulation's first
suggestion is the spot where it predicts the least. Measured values, averaged over four rooms:

| speaker spots allowed | room sized by | middle-ranked spot | first suggestion | best spot |
|---|---|---|---|---|
| 12 to 90 cm from a wall | photo | 3.55 | 2.49 | 1.77 |
| 12 to 90 cm from a wall | tape measure | 3.55 | 2.35 | 1.77 |
| 10 to 45 cm from a wall | tape measure | 3.43 | 2.49 | 1.81 |
| two on one wall, a stereo pair (five maps of eight) | tape measure | 3.00 | 2.60 | 2.11 |
| anywhere on the floor, a subwoofer | tape measure | 3.57 | 2.53 | 1.70 |

MoGe-2, a model that turns a picture into 3D measurements, read the photo. The page's corner marking was tested only for size.

Recording at five suggested spots and keeping the smoothest gave 2.12 dB <!-- @evidence[[results/crawl.json#mean.helped5]] -->
where the first suggestion, with simulated photo errors, gave 2.62. <!-- @evidence[[results/crawl.json#mean.pick]] -->
Equaliser settings from one recording at the listener's seat took the unevenness there from 2.54 to 1.82. <!-- @evidence[[results/filters.json#one at the seat]] -->

Ear height, furniture and real phones were not tested; doorways only in simulation.

## Findings

Except in finding 13, every placement score comes from the same eight measured maps (unevenness at each spot): four rooms, two listener positions each. The score of the first suggestion
differs between findings because the tests size the room differently:

- **1 to 3** and **10** add random errors, as large as a photo gives, to the published size. Findings 1 to 3 use one set of 48 cases and finding 10 another.
- **5** uses the errors MoGe-2 made on real photos.
- **9** uses the published size, with narrower choices of spot.
- **12** starts from a rough guess, with each side of the floor off by about 6%.
- **13** uses no measured room; its scores come from simulated ones.

1. **A photo did about as well as recording at six random spots near the walls** (`results/study.json`, `results/study_roomB.json`).
   The photo's pick averaged 2.53 dB <!-- @evidence[[results/summary.json#all.photo.pick]] -->
   and the best of six random spots 2.59 dB. <!-- @evidence[[results/summary.json#all.try6]] -->
   The photo won on 5 of 8 maps. <!-- @evidence[[results/baselines.json#photo_beats_six_random]] -->
   Recording in all four corners and keeping the best gives 2.62 dB, <!-- @evidence[[results/baselines.json#best_corner]] --> so trying the corners is the
   simplest rival to the photo. Recording at the first five suggestions and keeping the best gives 2.22 dB. <!-- @evidence[[results/summary.json#all.photo.shortlist5]] -->
2. **The room's own geometry probably matters.** A control that treats every room as the same 4.5 × 6.0 × 2.6 m box averaged
   3.26 dB, <!-- @evidence[[results/summary.json#all.generic.pick]] -->
   the same as a corner. The photo beat it by 0.73 dB on average, <!-- @evidence[[results/summary.json#all.photo_vs_generic.mean]] -->
   but lost to it on 2 of the 8 maps, <!-- @evidence[[results/summary.json#all.photo_vs_generic.generic_better]] --> so eight maps do not settle it.
3. **The result repeated in Room B, which was not used to choose any setting** (`results/study_roomB.json`). The photo's pick scored 2.60 dB there, <!-- @evidence[[results/summary.json#roomB.photo.pick]] -->
   the tape's 2.38 dB <!-- @evidence[[results/summary.json#roomB.tape.pick]] -->
   and the middle-ranked spot 3.56 dB. <!-- @evidence[[results/summary.json#roomB.median]] -->
4. **One photo gets the proportions better than the size** (`results/photo_planes.json`). Over seven photos the ceiling height was wrong by 9.5% (root mean square), <!-- @evidence[[results/summary.json#photos.height_err_rms_pct]] -->
   ranging from -6.8% (too low) <!-- @evidence[[results/summary.json#photos.height_err_min_pct]] -->
   to +19.1% (too high). <!-- @evidence[[results/summary.json#photos.height_err_max_pct]] -->
   Five photos also showed one wall from corner to corner. In four of them the ratio of width to height was off by no more than 1% (the worst was -1.0%), <!-- @evidence[[results/summary.json#photos.shape_err_pct.1]] -->
   so knowing one real length would have corrected both. In the fifth it was off by -9.8%. <!-- @evidence[[results/summary.json#photos.shape_err_pct.4]] -->
5. **Microphone recordings correct the size but barely change the first suggestion** (`results/real_photos.json`, `results/real_photos_roomB.json`). Averaged over length, width and height,
   the error fell from 8.9% <!-- @evidence[[results/summary.json#real_all.photo.dim_err_pct]] -->
   to 6.9% with one recording <!-- @evidence[[results/summary.json#real_all.photo+1.dim_err_pct]] -->
   and 3.1% with three. <!-- @evidence[[results/summary.json#real_all.photo+3.dim_err_pct]] -->
   The first suggestion went from 2.49 to 2.34 dB, <!-- @evidence[[results/summary.json#real_all.photo+3.pick]] -->
   and with the 48 simulated errors from 2.53 to 2.52 dB. <!-- @evidence[[results/summary.json#all.photo+3.pick]] -->
   Getting the size wrong by one factor shifts every resonance by that factor and leaves the pattern of good and bad
   spots across the floor mostly in place, which would explain why the suggestion survives.
   The size matters for predicting which notes boom: the correlation between predicted and measured response rose from 0.29 <!-- @evidence[[results/summary.json#real_all.photo.spectrum_corr]] -->
   to 0.70. <!-- @evidence[[results/summary.json#real_all.photo+3.spectrum_corr]] -->
6. **A plain box explains only part of a real room** (`results/oracle.json`). Fitted to 40 microphone positions with the speaker in one place, it predicted
   the responses for the speaker's other place with an average correlation of 0.72. <!-- @evidence[[results/summary.json#oracle.mean_spectrum]] -->
   Three recordings already reach 0.70 (finding 5), so better predictions need a better room shape or wall model.
   It ranked the spots with a correlation of 0.60 (1 is the right order, 0 is chance). <!-- @evidence[[results/summary.json#oracle.mean_rank]] -->
7. **The GPU solver is accurate** (`test/verify.mjs`). Its error against a double-precision run is at most -87.5 dB, <!-- @evidence[[results/summary.json#verify.worst_db]] -->
   about one part in 24,000 of the signal's peak, and the ten lowest resonances of a box are within 0.42% of theory. <!-- @evidence[[results/summary.json#verify.worst_mode_pct_vs_theory]] -->
8. **Simulating every audible note is affordable only for a tiny room; bass is cheap** (`results/gpu_timing.json`). Placement needs 30 to 150 Hz, where 17 cm cells are
   enough and a 32 m² room needs 17,664 of them. <!-- @evidence[[results/gpu_timing.json#rows.5.cells]] -->
   A Mac's GPU simulates one such room in 0.79 ms when it runs many at once. <!-- @evidence[[results/summary.json#gpu.ms_per_candidate_room]] -->
   One second at 44.1 kHz with 256³ cells covers a cube of 3.45 m and took 18.4 s on the Mac, <!-- @evidence[[results/summary.json#gpu.second_256_s]] -->
   and even there waves travel within 2% of the right speed only up to about 3.3 kHz. Halving the cell size costs sixteen times the work.
9. **The first suggestion beats a typical spot against a wall, for a pair and for a subwoofer** (`results/walls.json`). These are means over the eight maps, or over the five with room for a pair:

   | placing | middle-ranked | first suggestion | best of five suggestions | best there is |
   |---|---|---|---|---|
   | one speaker, 10 to 45 cm from a wall | 3.43 dB <!-- @evidence[[results/walls.json#mean.wall_true.typical]] --> | 2.49 <!-- @evidence[[results/walls.json#mean.wall_true.pick]] --> | 2.08 <!-- @evidence[[results/walls.json#mean.wall_true.five]] --> | 1.81 <!-- @evidence[[results/walls.json#mean.wall_true.best]] --> |
   | a pair on one wall, facing the listener | 3.00 <!-- @evidence[[results/walls.json#mean.pair_true.typical]] --> | 2.60 <!-- @evidence[[results/walls.json#mean.pair_true.pick]] --> | 2.50 <!-- @evidence[[results/walls.json#mean.pair_true.five]] --> | 2.11 <!-- @evidence[[results/walls.json#mean.pair_true.best]] --> |
   | a subwoofer anywhere on the floor | 3.57 <!-- @evidence[[results/walls.json#mean.sub_true.typical]] --> | 2.53 <!-- @evidence[[results/walls.json#mean.sub_true.pick]] --> | 2.14 <!-- @evidence[[results/walls.json#mean.sub_true.five]] --> | 1.70 <!-- @evidence[[results/walls.json#mean.sub_true.best]] --> |

   Two speakers playing the same bass already even each other out, so a pair has the least to gain. With five maps its row is also the least certain.
10. **Recording at more suggested spots does as well as correcting the room's size** (`results/crawl.json`). The first suggestion averaged 2.62 dB. <!-- @evidence[[results/crawl.json#mean.pick]] -->
   Keeping the smoothest of three recorded spots gave 2.25 dB, <!-- @evidence[[results/crawl.json#mean.helped3]] -->
   of five 2.12, <!-- @evidence[[results/crawl.json#mean.helped5]] -->
   and of eight 2.03. <!-- @evidence[[results/crawl.json#mean.helped8]] -->
   Correcting the room's size from the five recordings and then recording at three newly suggested spots gave 2.02, <!-- @evidence[[results/crawl.json#mean.helped53]] -->
   the same as eight spots without the correction.
11. **One recording is enough to even out the seat and its surroundings with an equaliser** (`results/filters.json`). A cut turns down a narrow band of notes that boom. At 150
   listener positions in the measured rooms, up to four cuts worked out from one recording took the unevenness from 2.54 to 1.82 dB <!-- @evidence[[results/filters.json#one at the seat]] -->
   at the seat and from 2.61 to 2.03 dB <!-- @evidence[[results/filters.json#one nearby]] -->
   at other measured points up to 45 cm away. Cuts from three recordings gave the same 2.03 dB. <!-- @evidence[[results/filters.json#three nearby]] -->
12. **Recordings fix the floor's size, and the ceiling is better measured by hand** (`results/correct.json`). Each room was given a guessed size and then corrected from
   recordings at five suggested places. The floor's sides went from 6.0% off <!-- @evidence[[results/correct.json#mean.start.floor_err_pct]] -->
   to 2.1%, <!-- @evidence[[results/correct.json#mean.tight.floor_err_pct]] -->
   while the ceiling went from 1.5% <!-- @evidence[[results/correct.json#mean.start.height_err_pct]] -->
   to 2.1%, <!-- @evidence[[results/correct.json#mean.tight.height_err_pct]] -->
   so the page keeps the height close to what the visitor enters. The correction makes the page's predictions match the room: their correlation with the recordings rose from 0.30 <!-- @evidence[[results/correct.json#mean.start.agree]] -->
   to 0.68. <!-- @evidence[[results/correct.json#mean.tight.agree]] -->
   Whether it also finds better places is unsettled. The first suggestion after the correction was slightly worse in this test, 2.82 dB <!-- @evidence[[results/correct.json#mean.tight.pick]] -->
   against 2.70, <!-- @evidence[[results/correct.json#mean.start.pick]] -->
   and better in the test of finding 10, 2.41 dB <!-- @evidence[[results/crawl.json#mean.refit_pick]] -->
   against 2.62. <!-- @evidence[[results/crawl.json#mean.pick]] -->

13. **A wide opening must be drawn on the plan; drawing a doorway improves the prediction a little** (`results/openings.json`). No measured room with an opening was found, so a simulated one stands in: 4 × 5.2 × 2.5 m, with
   a hole in one wall and one of five spaces behind it. The same solver made both sides of the comparison, so a real room would match less well. The page always treats that space as large and open, by simulating 1.5 m of it with far sides that absorb all sound. "Match" is the average correlation between
   the response it predicts at a place and the simulated real one:

   | opening | space behind | match, opening on the plan | match, opening left out |
   |---|---|---|---|
   | doorway, 0.8 × 2 m | hallway, 4.5 × 1.2 m | 0.99 <!-- @evidence[[results/openings.json#doorway, hallway.page.match]] --> | 0.91 <!-- @evidence[[results/openings.json#doorway, hallway.sealed.match]] --> |
   | 2.4 × 2.4 m | outdoors | 1.00 <!-- @evidence[[results/openings.json#wide, outdoors.page.match]] --> | 0.73 <!-- @evidence[[results/openings.json#wide, outdoors.sealed.match]] --> |
   | 2.4 × 2.4 m | furnished room, 3 × 5 m | 0.97 <!-- @evidence[[results/openings.json#wide, furnished room 3 x 5 m.page.match]] --> | 0.69 <!-- @evidence[[results/openings.json#wide, furnished room 3 x 5 m.sealed.match]] --> |
   | 2.4 × 2.4 m | bare room, 3 × 5 m | 0.88 <!-- @evidence[[results/openings.json#wide, room 3 x 5 m.page.match]] --> | 0.64 <!-- @evidence[[results/openings.json#wide, room 3 x 5 m.sealed.match]] --> |
   | 2.4 × 2.4 m | hallway, 4.5 × 1.2 m | 0.91 <!-- @evidence[[results/openings.json#wide, hallway.page.match]] --> | 0.56 <!-- @evidence[[results/openings.json#wide, hallway.sealed.match]] --> |

   With the opening to the bare room left out, the first suggestion scored 3.60 dB, <!-- @evidence[[results/openings.json#wide, room 3 x 5 m.sealed.pick]] --> against 3.20 with it <!-- @evidence[[results/openings.json#wide, room 3 x 5 m.page.pick]] -->
   and 2.55 for the best place. <!-- @evidence[[results/openings.json#wide, room 3 x 5 m.page.best]] -->
   The size correction of finding 12 also works in a room with an opening. The floor, 6% off at the start, ended 0.3% off with the wide opening on the plan <!-- @evidence[[results/openings.json#floor error in %, wide opening to a furnished room.opening on the plan]] -->
   and 2% off without it. <!-- @evidence[[results/openings.json#floor error in %, wide opening to a furnished room.opening left out]] -->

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
The dataset comes with a report on each room. Room B's gives no speaker positions, so `study/srcpos.py` finds them from the sound's arrival times in the
same recordings. For the six positions in the other three rooms it lands within 0.02 to 0.19 m of the published ones.

**Score.** "Unevenness" is the standard deviation, in dB, of the response between 30 and 150 Hz in narrow bands (a sixth of an octave, two semitones, each),
after removing one smooth curve shared by all spots (the speaker's and microphone's own response). Lower is better. The
candidate spots are the grid points 0.12 to 0.9 m from a wall and more than 1 m from the listener, thinned to 162 to 306 per map.
How a difference of 1 dB in this score sounds was not tested.

**Prediction.** The room is a plain box. A wave simulation computes the response from the listener to every candidate
spot, with one absorption value for all surfaces. The listener's position is given exactly. The room's size comes from one of these:

- *tape*: the published dimensions;
- *photo*: the published dimensions with a random error like the one MoGe-2, the photo model described below, makes (8% on the overall
  size, 3% on each axis). The same six random errors are used on every map, which makes 48 cases. They average 5.3% per dimension;
- *photo, twice the size error*: the same errors applied twice over, about 11% per dimension;
- *photo + 1* and *photo + 3*: *photo*, then the dimensions and one absorption value per pair of walls are adjusted to fit recordings at one
  or three microphone positions. Someone doing this would have to know where the microphone was to about 7 cm. The recordings come from the other speaker position, so the map being scored is never used;
- *generic*: a control that uses one fixed 4.5 × 6.0 × 2.6 m box for every room and places the listener and spots at the same
  fractions of its length and width.

The *corner* figure is the average of the measured scores at the spots nearest the four corners (`study/baselines.py`).

How closely that adjustment should follow a recording was tuned on the Listening Room, and no other room was used to tune anything.
The simulation's cells are larger in larger rooms, to save time.

**Real photos.** The dataset's reports contain seven wide photos of the rooms. MoGe-2, an open model that turns one photo into
a 3D surface in metres, was run on each, and `study/geo.py` reads off floor, ceiling and wall planes. `study/real.py`
then repeats the placement test with those errors. No photo shows a whole room. A side the photo does not show is the tape
value scaled by the photo's average error on the sides it does show: the length or the width in three rooms, and both in the Product Room.
The report does not say which walls the VR Lab photos show, so the wall that reads longer is taken to be the longer one.

**Walls and pairs.** `study/walls.py` repeats the placement test for three kinds of placement. One speaker stands 10 to 45 cm from a wall, and a subwoofer anywhere at least 10 cm from the walls and 80 cm from the listener. A pair is two places on one wall, 1 to 3.2 m apart, whose distances to the
listener differ by less than 35 cm and which the listener sees 25 to 80 degrees apart. Its response is the sum of the two complex responses, measured
and simulated alike, since both speakers play the same bass.

**Page.** [Bass Map](https://experiments.austegard.com/room-acoustics/web/) (`web/`) draws a floor plan coloured by predicted unevenness and marks up to five suggested places, each with its score in dB.

*The room.* A visitor enters its size, or stands with their back to one wall, photographs the opposite one, marks its four corners and enters one real length, such as the ceiling
height. The perspective gives the wall's other side and how far away it is, which is the room's length (`web/js/photo.js`). The wall's width came out within 0.3% on two photos of the VR Lab and
9.6% low on one of Room B (`test/photo.mjs`). Doorways, wide openings and furniture can be added to the plan. An opening is simulated as a hole with 1.5 m of air
behind it, whose far sides absorb the sound like a large open space (`web/js/openings.js`). Furniture only marks where speakers can go; its effect on the sound is not simulated.

*The suggestions.* Speakers, alone or as a pair, are tried along the walls, or on and beside the furniture if there is any. A subwoofer is tried anywhere on the floor except
inside furniture. Nothing is suggested in front of an opening. Because swapping speaker and listener leaves the response unchanged, one simulation with the source at the seat covers every position.

*Checking them with a phone.* The same swap saves carrying the speaker around: one speaker or a subwoofer is put on the seat, and the phone is laid at each suggested place in turn and
records there. A pair plays from two places at once, so there the phone stays on the seat and the speakers move. A second phone or a computer connected to the speaker plays the test sound, a hum that rises from
24 to 400 Hz in 4.5 seconds and repeats every 6. The page compares the recording with the known hum to work out the room's response (`web/js/sound.js`) and shows the recorded unevenness next to the predicted one.
Three or more recordings can correct the room's size. One made at the seat, with the speakers in their final places, gives settings for an equaliser: which frequencies to turn down, and by how much.
Placement uses 30 to 150 Hz of the hum and the equaliser settings use up to 300.

*Keeping rooms.* A visitor can keep several rooms, each with a name, furniture, openings and recordings (`web/js/rooms.js`). They stay in that browser on that device. Safari deletes a site's
saved data after seven days of browsing without a visit to it, so the rooms can also be saved to a file and loaded from it.

**Solver.** `web/webgpu-kit/wave.js` steps the 3D wave equation on a grid in WebGPU: each cell is updated from its six neighbours, and walls absorb a
fixed share. It runs hundreds of small rooms at once, which is what adjusting a room to recordings needs. The study itself ran on a
CPU version of the same scheme (`study/fdtd.c`, checked against theory in `study/check.py`). `node test/verify.mjs` checks the GPU version in
headless Chromium and needs Playwright. `wave.js` is a copy from [webgpu-kit](https://github.com/oaustegard/webgpu-kit), a collection of WebGPU building blocks, and the page
runs the same scheme on the CPU where a browser has no WebGPU.

**To rerun**, in `study/` (the fetched data stays out of git; after the downloads, the study's own runs take about 25 minutes on four cores).
It needs a C compiler, Node, Playwright for the page tests, `pdfimages` from Poppler, and Python 3 with numpy, scipy, Pillow, onnxruntime and matplotlib. `h_100` is the microphone
height in cm, `$s` the speaker position, `6` the number of random photo errors, and the `3` after an output file the number of processes. `DIR` is the full path of an empty folder for the
measured rooms that the page's tests read. Everything after `export.py` tests the page and is not needed for the study's numbers, except findings 11 to 13:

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
python3 walls.py ../results/walls.json 3; python3 crawl.py 6 ../results/crawl.json 3; python3 calibrate.py ../results/calibrate.json    # findings 9 and 10, and predicted against measured unevenness
python3 export.py DIR                                     # the measured rooms, in the form the page's tests read
cd ../test; n() { node --experimental-default-type=module "$@"; }
for p in behind wrong grid correct; do n openings.mjs $p DIR/$p.json; done; n openings.mjs merge ../results/openings.json DIR/{behind,wrong,grid,correct}.json    # finding 13
n filters.mjs DIR ../results/filters.json; n sound.mjs DIR ../results/sound.json; n parity.mjs DIR; n photo.mjs    # finding 11, recordings, page against study, photo sizes
for k in 0 1 2; do n correct.mjs DIR DIR/part$k.json $k; done; n correct.mjs merge ../results/correct.json DIR/part{0,1,2}.json    # finding 12
for p in record pair again touch cpu rooms; do NODE_PATH=$(npm root -g) n page.mjs DIR $p; done                          # the whole page in headless Chromium, needs Playwright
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
| typical (median) spot | 3.55 dB | 3.55 dB <!-- @evidence[[results/summary.json#real_all.median]] --> |
| corner, average of four | 3.26 | 3.26 |
| same box for every room | 3.26 | |
| photo, twice the size error | 2.76 | |
| photo | 2.53 | 2.49 <!-- @evidence[[results/summary.json#real_all.photo.pick]] --> |
| photo + 1 recording | 2.54 | 2.37 |
| photo + 3 recordings | 2.52 | 2.34 |
| tape measure | 2.35 | 2.35 <!-- @evidence[[results/summary.json#real_all.tape.pick]] --> |
| best measured spot | 1.77 | 1.77 <!-- @evidence[[results/summary.json#real_all.best]] --> |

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

### Round 3 (2026-12-29): openings, and furniture out in the room

Oskar asked why furniture could only stand along a wall, and for doorways and larger openings. Furniture had been tied to the walls because the page used it only to say where
speakers against a wall could go. It can now stand anywhere, and speakers are tried on and beside it there too.

For openings, treating the hole itself as a surface that absorbs everything was tried first. It was nearly right for a doorway and worse for wide openings, so some of the air behind is simulated.
Neither a measured room with its door open and closed nor a coupled pair of rooms with every dimension published turned up in a search. The closest is a set by McKenzie and
others (Aalto University) with a meeting room open to a hallway, recorded along one line, but the ceiling heights are missing.
