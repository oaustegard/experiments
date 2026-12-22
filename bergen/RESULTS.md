# Central Bergen in the browser, built from open survey data

This is a web page showing the centre of Bergen, Norway, in 3D, to walk or fly through: <https://experiments.austegard.com/bergen/web/>.
It also has Flatøy, an island 15 km to the north, and Nordhordlandsbrua, the floating bridge that leads there.
W, A, S and D move, dragging looks around, and F switches between walking and flying. The menus at the bottom
offer five guided tours, seventeen viewpoints, eight rides, five speeds, and the hour, season and weather. The address bar always
describes the current view, so a copied link opens on the same scene. The page needs a browser with WebGL 2. To run it
locally, serve the root of this repository (`python3 -m http.server`) and open `/bergen/web/`.

Oskar asked on 2026-12-22 whether enough public photography and geodata exists to build it, with these things in it:

- the funicular up the hill Fløyen (Fløibanen) and the cable car up the mountain Ulriken (Ulriksbanen), both moving
- the tall ship *Statsraad Lehmkuhl*
- buses passing Bryggen, the row of old wooden wharf houses
- a cruise ship at Skolten, the cruise quay
- smaller vessels on Vågen, the harbour in the middle of the city

Later the same day he asked for links to a particular view, faster movement, guided tours, leaves that turn and fall, a Christmas
tree, more detail on the landmarks, and Flatøy with its bridge.

![Vågen with Statsraad Lehmkuhl and Bryggen](results/gallery/vagen.jpg) ![Bryggen from the quay](results/gallery/bryggen.jpg) ![Fløibanen, half way](results/gallery/floibanen.jpg) ![Ulriksbanen](results/gallery/ulriksbanen.jpg) ![Vågen on a December afternoon](results/gallery/winter-dusk.jpg) ![Nordhordlandsbrua](results/gallery/nordhordlandsbrua.jpg) ![The Sailors' Monument on Torgallmenningen](results/gallery/sailors-monument.jpg) ![Autumn by Lille Lungegårdsvann](results/gallery/autumn.jpg) ![The Christmas tree on Torgallmenningen](results/gallery/christmas-tree.jpg)

## Answer

Yes for the shape of the city and of Flatøy, partly for their surfaces. Open Norwegian survey data gives the roofs and trees at 25 cm
resolution and the ground at 50 cm, and OpenStreetMap gives footprints, roads and tracks. Openly licensed, straight-on street photographs
are scarce, so only the seventeen gables along Bryggen are textured from a photograph. Every other wall has generated
windows. Everything on the list is in the page. It has been run only in a software renderer, so its speed on a graphics
card or a phone is not known.

## Findings

The *centre* below is the 3.2 by 3.2 km around the harbour that is modelled in full detail.

1. The model of Bergen has 18,861 buildings, of which 7,324 stand in the centre (`results/build.json`). <!-- @evidence[[results/build.json#buildings]] --> <!-- @evidence[[results/build.json#core_buildings]] -->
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
6. Flatøy has 7,561 buildings, 1,336 of them on or near the island in full detail. <!-- @evidence[[results/build_flatoy.json#buildings]] --> <!-- @evidence[[results/build_flatoy.json#core_buildings]] -->
   The survey also shows its three large bridges well enough to model them: the line of each deck, the towers, and the ten <!-- @evidence[[results/build_flatoy.json#spans.0.pontoons]] -->
   pontoons under Nordhordlandsbrua. The top of that bridge's pylon is 99 m above the sea in the survey. <!-- @evidence[[results/build_flatoy.json#spans.0.tower_top_m]] -->
   The land between Bergen and Flatøy has only coarse terrain, without buildings.
7. OpenStreetMap has 314 street lamps in the centre, and the page adds others along the streets and paths. The page has 1,777 lamps in Bergen <!-- @evidence[[results/motion.json#street_lamps.bergen.standing]] -->
   and 527 at Flatøy, and none of them stands in the roadway. <!-- @evidence[[results/motion.json#street_lamps.flatoy.standing]] -->
8. The city data is a 22.4 MB download. <!-- @evidence[[results/build.json#data_mb]] -->
   Flatøy is another 9.5 MB, fetched only when the visitor goes there. <!-- @evidence[[results/build_flatoy.json#data_mb]] -->
   At 960 × 540 pixels a frame in Bergen takes 4 to 8 million triangles in about 800 to 1,000 draw calls, including the extra passes that draw the
   shadows and the reflections in the harbour. The page has four levels of detail. This was measured at the second highest,
   and the page steps down when frames take longer than 27 ms.

These parts are not based on any measurement:

- The windows and doors away from Bryggen, the timing and number of buses, the people, the moving cars and the sailing boats.
- The ships. *Statsraad Lehmkuhl* lies at its mapped berth, but which way its bow points is a guess. The two cruise ships
  resemble no particular vessel.
- The bus colours, orange and light grey, which were not checked against a source.
- Every wall colour at Flatøy.
- Which single trees are evergreen. In Bergen the page picks trees taller than 6 m that stand more than 45 m above the sea and are dark in the
  near infrared in a satellite image, as conifers are. To those it adds a random one in eight of the other tall trees up there. At Flatøy it does
  the same inside mapped woods. All other trees lose their leaves.
- Where on Torgallmenningen, the main square, the Christmas tree stands. The city puts its own tree on that square.

## Method

The scripts in `pipeline/` build `web/data/` in this order. They need Python with numpy, scipy, shapely, rasterio, OpenCV, numba,
pyproj and pydelatin. A single run from an empty folder has not been tested. With `AREA=flatoy` in the environment the same scripts build
`web/data/flatoy/`, in this order: `fetch`, `osm_api`, `sentinel`, `land`, `spans`, `terrain`, `roofs`, `ground`, `objects`, `routes`, `export`, `report`. It has no boat lanes, so `lanes.py` is not needed.

| Script | Does |
|---|---|
| `fetch.py`, then `photos.py photos.txt` | download the survey, map, bus routes and satellite tiles, then the two photographs |
| `land.py`, `terrain.py`, `roofs.py` | coastline, ground mesh, roofs and walls |
| `sentinel.py`, `ground.py` | satellite colours for the ground outside the centre, and a map of paving, roads and lawns inside it |
| `objects.py` | trees, parked cars and moored boats that stand out in the survey |
| `colours.py pose_floyen_c.npy ../raw/photos/floyen_c_hd.jpg`, `facades.py` | building colours from the Fløyen photograph, whose fitted camera is stored in the `.npy` file; gables from the Bryggen photograph |
| `routes.py`, `export.py`, `lanes.py` | tracks for everything that moves, the packed files, and the boat lanes |
| `osm_api.py`, `spans.py` (Flatøy only) | map data from the OpenStreetMap API; deck, towers, cables and pontoons of the three bridges, measured in the survey |
| `report.py` | the counts quoted above |

- **Ground and roofs.** Kartverket, the national mapping authority, publishes a terrain model (bare ground) and a surface model
  (with buildings and trees). In the centre the page uses the 2023 models, with roofs at 25 cm resolution and the ground at 50 cm, around it the 1 m models, and for
  the distant hills 20 m data. Each roof is a simplified mesh of the surface points inside an OpenStreetMap footprint.
- **Trees.** 44,000 crowns were found where the surface model stands above the terrain outside buildings.
- **Landmarks.** Eight old buildings, the statues, the fish market and the three bridges are modelled one by one in `web/js/landmarks.js` and
  `web/js/bridges.js`. Plans, wall lines and heights come from the survey where it shows them. Windows, spires, carvings and
  colours follow published photographs and descriptions, simplified.
- **Tours.** The text at each of the 44 stops was written from published sources, mostly encyclopedias, museums, the city archive and
  the owners of the buildings. Where they disagree or only repeat a tradition, the text says so.
- **Movement.** Buses follow 22 route patterns of Skyss, the local bus operator, from Entur, the national journey planner. <!-- @evidence[[results/build.json#bus_routes]] -->
  The funicular and cable car follow their mapped tracks at surveyed heights. The boats follow least-cost paths across the
  harbour, with a higher cost near land, piers and berthed ships. Every position is a function of one clock, so the page can be
  set to any moment and checked.
- **Rendering.** three.js with custom WebGL 2 shaders: a computed sky for any date and hour, three nested shadow maps, and a
  mirrored view of the city for the harbour's reflections.
- **Checks.** `pipeline/check_motion.js` steps the clock and measures clearances, and `pipeline/check_walk.js` walks into a house
  front, a quay edge and a lake shore. `pipeline/check_lamps.js` counts lamps in the roadway. Screenshots of every viewpoint, ride
  and tour stop were looked at, along with the four seasons, rain and night.

Sources and licences are in [`web/data/LICENSE.md`](web/data/LICENSE.md).

## Log

- 2026-12-22: built and published.
- 2026-12-22: added share links, speeds, tours, seasons for the trees, the Christmas tree, modelled landmarks, and Flatøy with its bridges.
  Moved the street lamps that stood in the roadway. Fixed a fault that left the page nearly blank when it was opened at night or in rain.
