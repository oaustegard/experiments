# Central Bergen in the browser, built from open survey data

Oskar asked on 2026-12-22 whether enough public photography and geodata exists to build a rendering of the centre of
Bergen, Norway, that one can walk and fly through. It had to include a moving funicular and cable car, the tall ship,
buses passing Bryggen, a cruise ship at the cruise quay and small vessels on Vågen.

Page: <https://experiments.austegard.com/bergen/web/>

## Answer

Yes for the shape of the city, partly for its surfaces. Open Norwegian survey data gives ground, roofs and trees at
25 cm resolution, and OpenStreetMap gives footprints, roads and tracks. Openly licensed, straight-on street photographs
are scarce, so only the seventeen gables along Bryggen are textured from a photograph. Every other wall has generated windows. Everything
Oskar listed is in the page. It has been run only in a software renderer, so its speed on a real graphics card is not
known.

## Findings

1. The model holds 18,861 buildings, of which 7,324 stand in the detailed centre (`results/build.json`). <!-- @evidence[[results/build.json#buildings]] --> <!-- @evidence[[results/build.json#core_buildings]] -->
   The survey shows no roof for 2,118 of them, which became flat blocks with a height from the map or a default. <!-- @evidence[[results/build.json#flat_roofed_blocks]] -->
2. One photograph taken at Fløyen, matched to the survey by solving for the camera position, gave a wall colour for 12.3% <!-- @evidence[[results/build.json#core_wall_share]] -->
   of the central buildings and a roof colour for 15.0%. <!-- @evidence[[results/build.json#core_roof_share]] -->
   A few more have a colour in OpenStreetMap. The others borrow one from a nearby building, so a given house may well have the wrong colour.
3. The heights of the Bryggen gables measured in a 2005 photograph, scaled only by their surveyed width, differ from the
   laser survey by a median of 0.53 m and at most 1.7 m. <!-- @evidence[[results/build.json#gable_median_abs_m]] --> <!-- @evidence[[results/build.json#gable_max_abs_m]] -->
   The page stretches the pictures to the surveyed ridge.
4. In the survey, two of the cable car's three towers stand 10 m and 14 m from their mapped positions. They
   measure 29.8 m and 45.2 m tall. <!-- @evidence[[results/build.json#cable_pylon_m.1]] --> <!-- @evidence[[results/build.json#cable_pylon_m.2]] -->
   The third could not be told from the trees around it, so its height is a guess.
5. With the clock stepped through a full cycle, the cable car stays at least 3 m above the ground until it docks at the top (`results/motion.json`).
   None of 5,200 boat positions falls on land. <!-- @evidence[[results/motion.json#boat_positions_checked]] -->
6. The city data is a 22.4 MB download. <!-- @evidence[[results/build.json#data_mb]] -->
   A frame draws 5 to 8 million triangles in 700 to 1,000 draw calls, counting the shadow and mirror passes. These counts were taken at 960 × 540 pixels, one step below the highest detail. The page
   lowers its own detail when frames take longer than 27 ms.

![Bryggen from the quay](results/gallery/bryggen.jpg) ![Fløibanen, half way](results/gallery/floibanen.jpg) ![Ulriksbanen](results/gallery/ulriksbanen.jpg) ![Vågen on a December afternoon](results/gallery/winter-dusk.jpg)

Some parts are not based on any measurement:

- The windows and doors away from Bryggen, the timing and number of buses, the people, the moving cars and the sailing boats.
- The ships. The tall ship Statsraad Lehmkuhl lies at its mapped berth, but which way its bow points is a guess. The two cruise ships
  resemble no particular vessel.
- The bus colours, orange and light grey, which come from memory and were not checked against a source.

## Method

`pipeline/` runs in this order: `fetch.py`, `land.py`, `terrain.py`, `roofs.py`, `sentinel.py`, `ground.py`, `objects.py`,
`photos.py`, `camera.py`, `colours.py`, `facades.py`, `routes.py`, `export.py`, `lanes.py`, `report.py`. Raw downloads and
intermediate files stay out of git. The steps were run one at a time while the page was built, and have not been rerun in one go from an empty folder.

- **Ground and roofs.** In the centre, an area of 3.2 by 3.2 km, both come from Kartverket's 2023 surface and terrain models at 25 cm resolution. Around it
  they come from the 1 m models, and the distant terrain from 20 m data. Each roof is a simplified mesh of the survey points inside an
  OpenStreetMap footprint.
- **Trees.** The 44,000 crowns were found in the surface model, where it stands above the terrain and outside buildings.
  Their position, height and width come from the survey.
- **Bryggen.** The seventeen gables were cut from a photograph taken from across the harbour, straightened one by one and
  hung on the surveyed front walls.
- **Movement.** Buses follow 22 route patterns of Skyss, the local bus operator, from Entur, the national journey planner. <!-- @evidence[[results/build.json#bus_routes]] -->
  The funicular and cable car follow their mapped tracks, with the heights from the survey. Boat lanes are least-cost paths
  across the harbour, with a higher cost near land, piers and berthed ships. All motion is a function of one clock.
- **Rendering.** three.js with custom WebGL 2 shaders: a computed sky for any date and hour, three nested shadow maps, and a mirrored
  view of the city for the harbour's reflections.
- **Checks.** `pipeline/check_motion.js` steps the clock in the page and measures clearances. `pipeline/check_walk.js` walks into a
  house front, to the quay edge and to a lake, and the walker stops at each. Screenshots (`pipeline/shot.mjs`) covered every listed
  viewpoint, all seven rides, midsummer and midwinter, rain and night. The menus were opened with taps in a phone-sized window.
  No phone and no computer with a graphics card has run the page yet.

Sources and licences are in [`web/data/LICENSE.md`](web/data/LICENSE.md).

## Log

- 2026-12-22: built and published.
- 2026-12-22, faults found and fixed before publishing: the lake Lille Lungegårdsvann was drawn as a lawn, because the ground had been raised to 0.7 m
  and the lake surface had not; two sailing boats crossed a building, because their lanes were drawn by eye; and the
  Bryggen viewpoint stood in the bus lane.
