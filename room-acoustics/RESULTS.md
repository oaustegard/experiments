# room-acoustics: placing a speaker from a photo and a few microphone clips

A room makes some bass notes boom and others vanish, and which ones depends on where the speaker and the listener are.
Sound waves in a room can be simulated on a graphics card in the browser. The question was whether a photo of the room
gives such a simulation good enough dimensions to say where the speaker should go, and what a microphone adds.

## Answer

Yes, in plain and nearly empty rooms, with help from a tape measure for the walls a single photo did not show.

"Unevenness" here is how far the bass at the listener swings between loud and quiet notes, in dB. In four measured rooms, with
two listener positions each, a typical speaker spot scored 3.55 dB, <!-- @evidence[[results/summary.json#real_all.median]] -->
an average corner 3.26 dB <!-- @evidence[[results/baselines.json#corner]] -->
and the best spot 1.77 dB. <!-- @evidence[[results/summary.json#real_all.best]] -->
The spot chosen from a real photo gave 2.49 dB, <!-- @evidence[[results/summary.json#real_all.photo.pick]] -->
and one chosen from tape-measured dimensions 2.35 dB. <!-- @evidence[[results/summary.json#real_all.tape.pick]] -->

A microphone corrects the photo's size. A photo gets proportions better than size, and size decides which notes boom.
The correlation between predicted and measured response was 0.29 from the photo, <!-- @evidence[[results/summary.json#real_all.photo.spectrum_corr]] -->
0.70 after recordings at three places <!-- @evidence[[results/summary.json#real_all.photo+3.spectrum_corr]] -->
and 0.66 from the tape. <!-- @evidence[[results/summary.json#real_all.tape.spectrum_corr]] -->

Speed is no obstacle. In Chrome on a Mac, the GPU tries a candidate room in 0.79 ms. <!-- @evidence[[results/summary.json#gpu.ms_per_candidate_room]] -->

Not tested: furniture, open-plan rooms, a phone's own microphone, equalising, or a listener at ear height (the data puts them 0.2 m
above the floor).

## Findings

1. **A photo did about as well as recording at six random spots near the walls.** With simulated photo errors (`results/study.json`, `results/study_roomB.json`),
   the photo's pick averaged 2.53 dB, <!-- @evidence[[results/summary.json#all.photo.pick]] -->
   and the best of six random spots 2.59 dB, <!-- @evidence[[results/summary.json#all.try6]] -->
   a difference too small to matter. The photo won on 5 of 8 maps. <!-- @evidence[[results/baselines.json#photo_beats_six_random]] -->
   Recording in all four corners and keeping the best gives 2.62 dB, <!-- @evidence[[results/baselines.json#best_corner]] --> so trying the corners is the
   simplest rival to the photo. Recording at the photo's five favourite spots and keeping the best gives 2.22 dB. <!-- @evidence[[results/summary.json#all.photo.shortlist5]] -->
2. **The room's own geometry probably matters.** A control that treats every room as the same 4.5 × 6.0 × 2.6 m box averaged
   3.26 dB, <!-- @evidence[[results/summary.json#all.generic.pick]] -->
   no better than a corner. The photo beat it by 0.73 dB on average, <!-- @evidence[[results/summary.json#all.photo_vs_generic.mean]] -->
   but lost to it on 2 of the 8 maps. <!-- @evidence[[results/summary.json#all.photo_vs_generic.generic_better]] -->
3. **Room B, added after the settings were frozen, repeated the result** (`results/study_roomB.json`). The photo picked 2.60 dB there, <!-- @evidence[[results/summary.json#roomB.photo.pick]] -->
   the tape 2.38 dB, <!-- @evidence[[results/summary.json#roomB.tape.pick]] -->
   against a typical spot of 3.56 dB. <!-- @evidence[[results/summary.json#roomB.median]] -->
4. **One photo gets the overall size wrong by up to a fifth.** Over seven photos the ceiling height was off by 9.5% (root mean square), <!-- @evidence[[results/summary.json#photos.height_err_rms_pct]] -->
   from -6.8% <!-- @evidence[[results/summary.json#photos.height_err_min_pct]] -->
   to +19.1%. <!-- @evidence[[results/summary.json#photos.height_err_max_pct]] -->
   Five photos also showed a complete cross-wall. In four of them the ratio of width to height was right within 1% (the worst was -1.0%), <!-- @evidence[[results/summary.json#photos.shape_err_pct.1]] -->
   so knowing one real length would have corrected width and height together. In the fifth it was off by -9.8%. <!-- @evidence[[results/summary.json#photos.shape_err_pct.4]] -->
   (`study/real.py`)
5. **Microphone recordings correct the size but barely change the pick.** With real photo errors, the average error in the dimensions
   fell from 8.9% <!-- @evidence[[results/summary.json#real_all.photo.dim_err_pct]] -->
   to 3.1% with three recordings, <!-- @evidence[[results/summary.json#real_all.photo+3.dim_err_pct]] -->
   and the pick went from 2.49 to 2.34 dB. <!-- @evidence[[results/summary.json#real_all.photo+3.pick]] -->
   With the 48 simulated errors the pick did not improve, at 2.52 dB. <!-- @evidence[[results/summary.json#all.photo+3.pick]] -->
   One recording left 6.9% of dimension error. <!-- @evidence[[results/summary.json#real_all.photo+1.dim_err_pct]] -->
   (`results/real_photos.json`)
6. **A plain box explains only part of a real room.** Fitted to 40 microphone positions, it predicted the other speaker's
   responses with an average correlation of 0.72 <!-- @evidence[[results/summary.json#oracle.mean_spectrum]] -->
   and put the spots in order with a rank correlation of 0.60 (1 is the right order, 0 is chance). <!-- @evidence[[results/summary.json#oracle.mean_rank]] -->
   (`results/oracle.json`). Three recordings already get close to the first figure, so better predictions need a better room shape or wall model.
7. **The solver is accurate on the GPU.** Its error against a double-precision run is at most -87.5 dB relative to the signal's peak, <!-- @evidence[[results/summary.json#verify.worst_db]] -->
   and the ten lowest resonances of a box are within 0.42% of theory. <!-- @evidence[[results/summary.json#verify.worst_mode_pct_vs_theory]] -->
   (`test/verify.mjs`)
8. **Fine grids are affordable only for bass.** A one-second run at 44.1 kHz covers a cube of only 3.45 m with
   256³ cells, and halving the cell size costs sixteen times the work. On that grid waves travel within 2% of the right speed up to about 3.3 kHz. In Chrome on a Mac, one second took 18.4 s. <!-- @evidence[[results/summary.json#gpu.second_256_s]] -->
   Placement needs 30 to 150 Hz, where a room the size of the Listening Room takes 17,664 cells. <!-- @evidence[[results/gpu_timing.json#rows.5.cells]] -->
   (`results/gpu_timing.json`)

![Four floor plans of one room, coloured by how uneven the bass is at the listener for a speaker at each spot: measured, then predicted from a tape measure, from one photo, and from a photo with three microphone positions. The predicted plans show the same bad bands and corners as the measured one.](results/placement_maps.png)

*One room (VR Lab, 6.98 × 8.12 m), with the triangle at the listener and a circle at each plan's best spot near a wall. The case was chosen before
drawing it. Here all three predictions pick the same spot, 2.93 dB, where the best measured spot is 2.13 dB. The scores differ slightly from the study's
because the drawing uses every grid point.*

## Method

**Rooms.** The [ISOBEL Sound Field dataset](https://zenodo.org/records/4501339) (CC BY 4.0) has four nearly empty rooms
in Denmark, 27 to 110 m². In each, a subwoofer-sized speaker stood at two places in turn and a microphone recorded it at
every point of a 32×32 grid. Swapping a speaker and a microphone leaves the response between them unchanged, so one grid
read backwards is a measured map: a listener where the speaker stood, and a speaker tried at every grid point.
Four rooms with two speaker positions make eight maps. The speaker stood 0.2 m above the floor and the grid was at 1.0 m (1.3 m in the
Product Room), so read backwards the listener's ear is near the floor. Read forwards, the same numbers compare listening spots for a speaker on
the floor.
Room B's report gives no speaker positions, so `study/srcpos.py` finds them from the arrival times; on the other six
positions it lands within 0.02 to 0.19 m of the published ones.

**Score.** "Unevenness" is the standard deviation, in dB, of the response between 30 and 150 Hz in narrow bands (a sixth of an octave, two semitones, each),
after removing one smooth curve shared by all spots (the speaker's and microphone's own response). Lower is better. The
candidate spots are the grid points 0.12 to 0.9 m from a wall and more than 1 m from the listener, thinned to 162 to 306 per map.
How a difference of 1 dB in this score sounds was not tested.

**Prediction.** The room is a plain box. A wave simulation computes the response from the listener to every candidate
spot, with one absorption value for all surfaces. The listener's position is given exactly. Four sources of room size are compared:

- *tape*: the published dimensions;
- *photo*: the published dimensions with a random error like the one a depth model makes from one photo (8% on the overall
  size, 3% on each axis). The same six random errors are used on every map, which makes 48 cases. They average 5.3% per dimension; the
  seven real photos turned out worse, at 8.9%;
- *photo + 1* and *photo + 3*: the same, then the dimensions and one absorption value per pair of walls are adjusted to fit recordings at one
  or three microphone positions, themselves known to about 7 cm. The recordings come from the other speaker position, so the map being scored is never used;
- *generic*: a control that uses one fixed 4.5 × 6.0 × 2.6 m box for every room and places the listener and spots at the same
  fractions of its length and width.

The *corner* figure is the average of the measured scores at the spots nearest the four corners (`study/baselines.py`). A fifth source, *photo, twice
the size error*, applies the photo's error twice over, about 11% per dimension.

Settings were tuned on the Listening Room only, apart from the grid spacing, which was set by room size to save time. Room B was added
afterwards with no setting changed. Its listener positions come from the arrival times of the same recordings that score it.

**Real photos.** The dataset's reports contain seven wide photos of the rooms. MoGe-2, an open model that turns one photo into
a 3D surface in metres, was run on each, and `study/geo.py` reads off floor, ceiling and wall planes. `study/real.py`
then repeats the placement test with those errors. No photo shows a whole room, so an axis the photo
does not show is the tape value times the photo's average error on the others. That is either the length or the width in three rooms, and both in the
Product Room. The VR Lab's two photos show walls at right angles and its
report does not say which is which, so the wall that reads longer is taken to be the longer one.

**Solver.** `web/engine.js` steps the 3D wave equation on a grid (each cell updated from its six neighbours, walls that absorb a fixed share) in WebGPU.
It can run hundreds of small rooms at once, which is what fitting needs. The study ran on a CPU twin of the same scheme
(`study/fdtd.c`), checked against theory in `study/check.py`. No page ships this solver yet; when one does, the kernel
belongs in [webgpu-kit](https://github.com/oaustegard/webgpu-kit), the repo's shared set of GPU kernels.

**To rerun**, in `study/` (the fetched data stays out of git; after the downloads, the runs take about 25 minutes on four cores):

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
report perfect agreement; it now measures the peak independently. The four earlier photos had suggested
that proportions are always right within 1%, and Room B's photo showed otherwise.

**Licences.** The MoGe-2 weights are for non-commercial use (CC BY-NC-SA 4.0 and Waymo's terms, restated by Microsoft on 2026-12-11), so a page
that ships them has to respect that. The recordings are CC BY 4.0, Aalborg University and Bang & Olufsen.
