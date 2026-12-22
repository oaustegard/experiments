# Central Bergen in the browser, built from open survey data

This is a web page showing the centre of Bergen, Norway, in 3D, to walk or fly through: <https://experiments.austegard.com/bergen/web/>.
W, A, S and D move, dragging looks around, and F switches between walking and flying. The menus at the bottom
hold twelve viewpoints, seven rides, and the hour, season and weather. It needs a browser with WebGL 2. To run it
locally, serve the root of this repository (`python3 -m http.server`) and open `/bergen/web/`.

Oskar asked on 2026-12-22 whether enough public photography and geodata exists to build it, with these things in it:

- the funicular up the hill Fløyen (Fløibanen) and the cable car up the mountain Ulriken (Ulriksbanen), both moving
- the tall ship *Statsraad Lehmkuhl*
- buses passing Bryggen, the row of old wooden wharf houses
- a cruise ship at Skolten, the cruise quay
- smaller vessels on Vågen, the harbour in the middle of the city

![Vågen with Statsraad Lehmkuhl and Bryggen](results/gallery/vagen.jpg) ![Bryggen from the quay](results/gallery/bryggen.jpg) ![Fløibanen, half way](results/gallery/floibanen.jpg) ![Ulriksbanen](results/gallery/ulriksbanen.jpg) ![Vågen on a December afternoon](results/gallery/winter-dusk.jpg)

## Answer

Yes for the shape of the city, partly for its surfaces. Open Norwegian survey data gives the ground, roofs and trees at
25 cm resolution, and OpenStreetMap gives footprints, roads and tracks. Openly licensed, straight-on street photographs
are scarce, so only the seventeen gables along Bryggen are textured from a photograph. Every other wall has generated
windows. Everything on the list is in the page. It has been run only in a software renderer, so its speed on a graphics
card or a phone is not known.

## Findings

The *centre* below is the 3.2 by 3.2 km around the harbour that is modelled in full detail.

1. The model holds 18,861 buildings, of which 7,324 stand in the centre (`results/build.json`). <!-- @evidence[[results/build.json#buildings]] --> <!-- @evidence[[results/build.json#core_buildings]] -->
   For 2,118 of all the buildings the survey shows no roof. They are flat blocks with a height from the map or a default. <!-- @evidence[[results/build.json#flat_roofed_blocks]] -->
2. One photograph taken from Fløyen, matched to the survey by solving for the camera's position and angle, gave a wall colour for 12.3% <!-- @evidence[[results/build.json#core_wall_share]] -->
   of the buildings in the centre and a roof colour for 15.0%. <!-- @evidence[[results/build.json#core_roof_share]] -->
   A few more have a colour in OpenStreetMap. The others borrow one from a nearby building, so a given house may well have the wrong colour.
3. The photograph that textures Bryggen was taken in 2005. With each gable scaled so that its width matches the survey, the
   height of its ridge in the photograph differs from the surveyed height by a median of 0.53 m, and by 1.7 m at most. <!-- @evidence[[results/build.json#gable_median_abs_m]] --> <!-- @evidence[[results/build.json#gable_max_abs_m]] -->
   Each picture is stretched to the surveyed height.
4. The survey shows two of the cable car's three towers 10 m and 14 m from where the map has them, and
   29.8 m and 45.2 m tall. The page uses the surveyed positions. <!-- @evidence[[results/build.json#cable_pylon_m.1]] --> <!-- @evidence[[results/build.json#cable_pylon_m.2]] -->
   The third tower could not be told from the trees around it, so its height is a guess.
5. Over a full round trip the cable car stays at least 3 m above the ground until it docks at the top (`results/motion.json`).
   None of 5,200 boat positions, sampled over about 20 minutes of simulated time, falls on land. <!-- @evidence[[results/motion.json#boat_positions_checked]] -->
6. The city data is a 22.4 MB download. <!-- @evidence[[results/build.json#data_mb]] -->
   At 960 × 540 pixels a frame takes 5 to 8 million triangles in 700 to 1,000 draw calls, including the extra passes that draw the
   shadows and the reflections in the harbour. The page has four levels of detail. This was measured at the second highest,
   and the page steps down when frames take longer than 27 ms.

These parts are not based on any measurement:

- The windows and doors away from Bryggen, the timing and number of buses, the people, the moving cars and the sailing boats.
- The ships. *Statsraad Lehmkuhl* lies at its mapped berth, but which way its bow points is a guess. The two cruise ships
  resemble no particular vessel.
- The bus colours, orange and light grey, which were not checked against a source.

## Method

The scripts in `pipeline/` build `web/data/` in this order. They need Python with numpy, scipy, shapely, rasterio, OpenCV, numba,
pyproj and pydelatin. A single run from an empty folder has not been tested.

| Script | Does |
|---|---|
| `fetch.py`, then `photos.py photos.txt` | download the survey, map, bus routes and satellite tiles, then the two photographs |
| `land.py`, `terrain.py`, `roofs.py` | coastline, ground mesh, roofs and walls |
| `sentinel.py`, `ground.py` | satellite colours for the ground outside the centre, and a map of paving, roads and lawns inside it |
| `objects.py` | trees, parked cars and moored boats that stand out in the survey |
| `colours.py pose_floyen_c.npy ../raw/photos/floyen_c_hd.jpg`, `facades.py` | building colours from the Fløyen photograph, whose fitted camera is stored in the `.npy` file; gables from the Bryggen photograph |
| `routes.py`, `export.py`, `lanes.py` | tracks for everything that moves, the packed files, and the boat lanes |
| `report.py` | the counts quoted above |

- **Ground and roofs.** Kartverket, the national mapping authority, publishes a terrain model (bare ground) and a surface model
  (with buildings and trees). In the centre the page uses the 2023 models at 25 cm resolution, around it the 1 m models, and for
  the distant hills 20 m data. Each roof is a simplified mesh of the surface points inside an OpenStreetMap footprint.
- **Trees.** 44,000 crowns were found where the surface model stands above the terrain outside buildings.
- **Movement.** Buses follow 22 route patterns of Skyss, the local bus operator, from Entur, the national journey planner. <!-- @evidence[[results/build.json#bus_routes]] -->
  The funicular and cable car follow their mapped tracks at surveyed heights. The boats follow least-cost paths across the
  harbour, with a higher cost near land, piers and berthed ships. Every position is a function of one clock, so the page can be
  set to any moment and checked.
- **Rendering.** three.js with custom WebGL 2 shaders: a computed sky for any date and hour, three nested shadow maps, and a
  mirrored view of the city for the harbour's reflections.
- **Checks.** `pipeline/check_motion.js` steps the clock and measures clearances, and `pipeline/check_walk.js` walks into a house
  front, a quay edge and a lake shore. Screenshots of every viewpoint and ride were looked at, along with winter, rain and night.

Sources and licences are in [`web/data/LICENSE.md`](web/data/LICENSE.md).

## Log

- 2026-12-22: built and published.
