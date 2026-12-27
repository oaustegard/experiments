# Montgomery County and Washington in the browser, built from open survey data

This is a web page that shows southern Montgomery County, Maryland, and Northwest Washington, D.C., in 3D, to walk, fly or cycle through: <https://austegard.com/fun-and-games/moco/>.
It covers 1,059 km² from the Lincoln Memorial and Silver Spring west to Poolesville and White's Ferry and north to Sugarloaf Mountain. W, A, S and D move, E and Q go up and down, dragging looks around, F
switches between walking and flying, and G starts a bike ride from the current spot. The Map button, or M, opens a map that finds an address or a place and takes you there. The Ride menu takes a GPX, TCX or JSON file, such as a route exported from Strava, and rides along it. The file stays in the browser. The page needs a browser with WebGL 2.

Oskar Austegard asked for it on 2026-12-22 as the scenery for an indoor cycling simulator on a laptop, where a smart trainer and handlebar buttons drive the bike. Neither is supported yet; the keyboard and a touch stick are. He asked for the area to be cut into blocks, squares that load separately, of at most a square kilometre or a
square mile, and for a way to add rides at any time, with his own saved Strava routes loaded the same way as anyone's.

## Answer

Open data is enough to build the whole area. The page has 1,059 blocks of 1 km² with 358,107 buildings and 5,611,292 trees, and 335,958 of the roofs follow a laser survey. The
blocks take 207 MB in all. A visitor downloads 10 MB first and then a median of 151 kB for each block that comes near.

The page can follow a real route. A simulated bike rode three of Oskar's Strava routes, 180 km in all, without stopping, and was on a mapped road or path for more than 99% of the distance. A ride opens with a map of the whole route. Signs at the roadside show the turns, and six other riders keep the visitor's pace.

The weakest part is houses under trees. A laser pulse can bounce off a crown first and the roof last, and the pipeline kept only the highest return, so a crown hides the roof below it. A rule in `pipeline/roofs.py`
estimates those roofs from the lower heights measured inside each outline. Reading the survey again for the last returns would show the real ones.

## Findings

The round after each heading is the entry in the log below that describes the work.

1. **Size** (Round 1, `results/build.json`). The page has 358,107 buildings, 5,611,292 trees, 1,846 bridge decks and 91,993 street lamps. <!-- @evidence[[results/build.json#buildings]] --> The largest block is 1,234 kB, on the east side of Dupont Circle. The roofs without a survey height are plain shapes at the height that Overture Maps gives.

2. **Rides** (Round 2, `results/rides.json`). A simulated rider at 220 W (the page starts at 200 W) followed three of Oskar's Strava routes from start to finish, named here as he names them. No point of any route lay outside the blocks. <!-- @evidence[[results/rides.json#rides]] -->

   | Route | km | On a mapped road or path | Climbed on the page, m | Climb in the route file, m | Height steps over 25 cm |
   |---|---|---|---|---|---|
   | FT2 | 52.4 | 99.8% | 475 | 412 | 1 |
   | Goon | 43.8 | 99.7% | 416 | 380 | 1 |
   | N2 | 83.3 | 99.7% | 984 | 938 | 1 |

   "Mapped road or path" counts streets, cycle paths and roads closed to cars. The other 0.2 to 0.3% of the distance crosses car parks and service roads. Before a ride starts, the page moves the line of the route to the nearest road that runs the same way within 32 m, because route planners often draw along the sidewalk. No part of these three lines then lies on a sidewalk or a footpath. The climb on the page is 5 to 15% higher than in the route file, and which of the two is closer to the real road was not checked. A height step is a fault in the ground model that the rider sees as a bump: the wheels rise or drop by more than 25 cm within 1/25 of a second. The largest is about 30 cm.

   The table is from Round 2. Finding 10 has later results: Goon again, a shorter FT2, a longer N2 and three more routes, with no height steps left.

3. **Turns** (Round 2, `results/rides.json`). `js/streets.js` finds the turns of a route from its bends and the street names before and after each one: 27 on FT2, 25 on Goon and 35 on N2. <!-- @evidence[[results/rides.json#rides]] --> Every one has a sign on the far side of the junction, facing the rider, and 80 of the 87 have another up to 90 m before it. The other 7 follow the start or the previous turn too closely for one. Whether the lists match the turns a rider would name was not checked.

4. **Bridges** (Rounds 1 and 2, `pipeline/grade.py`). The federal ground survey counts some railway bridges as ground. Taken as it is, it makes Beach Drive climb 15 m where the road passes under the railway. `pipeline/grade.py` finds such rises, keeps the road level and
puts a railway deck above it. A road below a motorway bridge keeps its own level too.

   The map data can also draw a bridge shorter than it is, and the road then dips down the embankment at both ends. `SHORT` in `pipeline/mapdata.py` lists such bridges with the missing metres. It lists one, Grosvenor Lane over the I-270 spur, and the other bridges were not checked for this.

5. **House heights** (Rounds 1 and 8, `pipeline/roofs.py`, `results/homes.json`). Trees over a house hide its roof from the laser, so `pipeline/roofs.py` estimates such roofs from the lower heights inside the outline. A house under 400 m² that comes out more than 12 m tall is probably wrong. In 25 blocks around Potomac, 3.1% of the houses (161 of 5,147) come out that tall. It was 1.2% on the same blocks before Round 8 raised the houses outside Washington by about 1.3 m. Some may be large houses that really are that tall; they were not checked. The estimate is there because the highest laser return alone gave 10.8% in Round 1, with the lower heights; that was not measured again.

6. **Walls and traffic** (Round 1, pictures of the page). Some tall buildings have streaked, uneven walls, because their roofs follow a noisy surface at the edges. Cars do not stop at red lights.

7. **Houses from public records** (Rounds 3 and 8, `pipeline/homes.py`, `results/homes.json`). As a trial of making a neighbourhood recognisable, 2,092 houses in four blocks around Parkwood, between Bethesda and Kensington, were matched to Maryland's property assessments. <!-- @evidence[[results/homes.json#total]] --> The records give the wall material, the number of storeys, and porches and garages. An aerial photo of 2023 gives the colours of roofs and driveways, and county maps give the outlines of driveways, front walks and pools.
   The laser saw enough of the roof to measure the eaves, the lower edge of the roof, on 973 of the houses. On 849 of those (87%) the height lies in the range expected for the recorded storeys, for example 2.0 to 4.7 m for one storey and 4.2 to 7.5 m for two. The other houses were not checked. The four blocks take 1,519 kB together.

   The records do not give the colour of bricks and boards, so wall, door and shutter colours are invented. Which side of a house the front door is on is worked out from the nearest street and front walk, not recorded. Of the chimneys, 982 were seen in the laser survey and 907 were placed by guess. No resident has yet said whether the streets are recognisable.

8. **Landmarks** (Round 3, `js/landmarks.js` in the page). Nine buildings are modelled by hand: the Capitol, the White House, the Washington Monument, the Lincoln Memorial, the Kennedy Center, the National Cathedral, the Basilica of the National Shrine, the Washington D.C. Temple and the tower of the naval hospital in Bethesda.
   Seven follow the outlines and heights in the laser survey, except that the Washington Monument's 169 m was entered by hand, because the pipeline cuts heights off at 120 m. The survey leaves out the Capitol and the White House. Those two have the right outline and position from the map data, but their heights and details are approximate: they were written from memory of commonly quoted dimensions and not checked against drawings.

9. **Finding a place** (Round 4, `pipeline/find.py`, `pipeline/find_check.mjs`). The page's map searches 304,177 addresses from the National Address Database <!-- @evidence[[results/find.json#addresses]] --> and 24,534 shops, schools, parks and other named places from Overture Maps <!-- @evidence[[results/find.json#places]] -->, as well as streets and intersections. The addresses and places take 1.1 MB. The search runs in the browser, in about 10 ms on a desktop processor.
   To see how many real addresses the search knows, two random samples were drawn from official lists and searched for by their full address. It found 1,599 of 1,599 houses from Maryland's property records <!-- @evidence[[results/find_check.json#maryland]] --> and 1,980 of 1,981 addresses from the District of Columbia's own list <!-- @evidence[[results/find_check.json#washington]] -->. An earlier sample of 1,869 Maryland houses turned up three that are missing, such as 241 Goodall Street in Gaithersburg. For a missing number the page offers the closest ones on that street. Misspelled street names are not corrected.
   Fly here stops about 30 m from a house, on the street side, at the angle with the fewest trees and roofs in the way.

10. **Bridge heights** (Rounds 5, 7 and 8, `pipeline/cells.py`, `pipeline/grade.py`, `results/bridges.json`). Of the 1,846 bridges, 322 are steeper than 15% somewhere, more than a real bridge would be: a rider meets a hump or a ramp there. They were not checked one by one.

   The laser survey of 2018, which gives the bridges and roofs, puts bare ground about 1.3 m lower than the federal elevation model of 2025, which gives the ground (1.2 to 1.4 m, measured on 49 of the survey's 486 tiles). The pipeline had mixed the two wherever the survey has no ground of its own, under bridges and houses, so those stood about 1.3 m too low everywhere outside Washington. `rasters.py dom` now takes the difference out block by block. Where the laser sees a deck and the road beyond it clearly, the deck lay 1.26 m below the road before (median of 142 bridge ends) and now lies 2 cm above it (median of 181, since more ends pass the test for a clear view). Of the 181, 90% lie between 14 cm below and 18 cm above. <!-- @evidence[[results/bridges.json#survey_offset]] -->

   The survey often sees the trees above a small bridge in the woods and not its deck. Two rules correct this. A deck that stands far above the ground beyond both ends (by 3 m if it is also short and uneven, otherwise by 8 m) is drawn as a straight line between the banks. A deck with an end 0.25 to 2 m above the bank is tilted until that end lies on the bank. The rules set the height of 85 bridges on roads and cycleways, and of others on footpaths. <!-- @evidence[[results/bridges.json#road_decks_lowered]] --> They leave out bridges over 120 m, main roads and railways, which often do stand high above the ground.

   A simulated bike rode six routes on the corrected bridges and met no height step over 25 cm. <!-- @evidence[[results/bridges.json#rides]] --> Goon is the route of finding 2; the FT2 and N2 are other versions of the routes there.

   | route | km | % on a mapped road |
   |---|---|---|
   | W2 | 57.6 | 100.0 |
   | Cappuccino | 60.6 | 99.8 |
   | N2 (97 km) | 97.1 | 99.7 |
   | Short Nooner | 46.5 | 99.6 |
   | FT2 (50 km) | 49.9 | 99.9 |
   | Goon | 43.8 | 99.7 |

## Method

**Ground.** 1 m elevation from the USGS 3D Elevation Program, three collections of 2021 to 2025, with Washington's own terrain model of 2024 in the gaps. Roads get one smooth height profile each, which the ground, the
cars and the bikes share. Road bridges come from the same laser data as the roofs.

**Roofs and trees.** In Maryland, 486 tiles of the 2018 Montgomery County lidar from NOAA, reduced to the highest return per half metre. In Washington, the District's surface model of 2024. Where neither survey reaches, trees
come from the 1 m canopy heights by Meta and the World Resources Institute.

**Map.** Building outlines, roads, water and land cover from Overture Maps (release 2026-12-16.0), and lane counts, crossings and signals from OpenStreetMap. Ground colour, leaf type and evergreen woods come from
Sentinel-2 pictures of June and March.

**Blocks.** `pipeline/cells.py` builds each block of 1 km² on its own: a ground mesh that is finer near roads and houses, walls and roofs, trees, water, paint on the roads and a ground picture of 1,024 × 1,024 pixels. Wall colours, windows and moving cars are invented, except in the four blocks of finding 7. Files are named by
their content hash and lie in a public bucket, so an extension of the area uploads only new blocks.

**Page.** three.js, with web workers that unpack each block and triangulate its ground. The code derives from [`bergen/`](../bergen/RESULTS.md), a similar page of Bergen, Norway. It has seasons, live weather and moving cars. Code, controls and how to run it: the page's
[README](https://github.com/oaustegard/oaustegard.github.io/tree/main/fun-and-games/moco).

**Bike.** Speed is computed from power, slope, air and tyres: 86 kg with the rider, drag area (frontal area times drag coefficient) 0.33 m², rolling resistance 0.0045 on a road, 3% lost in the drivetrain, 200 W unless changed. The bike keeps to the right side of the mapped road and slows for bends. On a saved ride six other riders each keep a set distance from the visitor, from 9 m behind to 21 m ahead, and now and then two of them swap. Riding close behind one takes up to 28% off the air drag.

**Checks.** Roofs against the survey, block by block. House heights against the heights on the map. A simulated ride along each saved route. Pictures of the page by day, at night, in rain and in snow, on a desktop and on a phone screen,
all in headless Chromium with software rendering, so the frame rate on real hardware is not measured here.

**Prior work.** [GlobeRide](https://github.com/masonwyatt23/globeride) rides a GPX track over satellite imagery in Cesium with a smart trainer, and [Cycloscape](https://www.saashub.com/cycloscape) makes invented scenery along one. Washington publishes its own 3D buildings.
A web search on 2026-12-23 found no 3D buildings for Montgomery County.

## Log

### Round 1, 2026-12-22 and 2026-12-23: the area, the page and the rides

The area was built, the page was derived from Bergen's, and the three routes were ridden in simulation. The published data is the second full build, which keeps roads level under bridges.

### Round 2, 2026-12-23: riding a route

Oskar asked for rides that begin on the bike, a map of the whole route before the start, a small map on the way, signs at the turns and a small group of riders. `extras.py streets` writes the street names and lines that the maps and the signs need. The three routes were ridden again in simulation, with the six riders.

### Round 3, 2026-12-23: houses from records, and landmarks

Oskar asked how to make a neighbourhood recognisable, and then for a trial in Parkwood, on the border of Bethesda and Kensington, with property records and an aerial photo. He also asked for landmarks that are easier to recognise. A first attempt took the driveways from the aerial photo alone. It failed because the photo was taken in March, when dry grass has the colour of concrete, so the county's maps of paved surfaces took its place. To check that the new houses and driveways did not disturb the rides, the three routes of finding 2 were ridden again in simulation. Each was on a mapped road or path for at least 99.7% of the distance.

### Round 4, 2026-12-26: a map to find a place, and a stick for the right thumb

Oskar found it too hard to fly to a specific spot, and asked for a map lookup and for steering with the right thumb as on the Bergen page. The map draws the streets of `streets.bin.gz` over the satellite picture, with house numbers when it is close. Addresses come from the National Address Database and named places from Overture Maps, both by `pipeline/find.py`. The search joins split names, because the address list writes "Mc Auliffe" where people type "McAuliffe". Offices, practices and home businesses are left out of the places. The touch stick is on the right, with a switch for the left thumb. On a phone held sideways the small map of a ride is on the other side from the stick.
Checked in headless Chromium at desktop size and with an emulated iPhone 15, held upright and sideways: search, tap, pinch, keyboard, a failed download, and going to a place from the air, on foot and by bike. Not tried on a real phone.

### Round 5, 2026-12-26: more routes, and trees over bridges

Oskar added five route files. Four of them rode without trouble on the published blocks. The fifth showed the false bridge decks of finding 10. `python3 grade.py settle` puts only the roads at such decks right, so that the rest of the network keeps its heights.

### Round 6, 2026-12-26: straight road edges, and cars that stay

Oskar rode here on a phone. The roads looked "organic", and cars appeared out of the ground and sank into it. The drawn edge of the road strayed from a smooth line by 0.18 m (root mean square) near Dupont Circle and 0.10 m in Bethesda, because the ground picture has one pixel per metre. The page now draws the edges near the camera from the lines and widths of OpenStreetMap (`pipeline/ways.py`: 182,912 lines in 85 tiles, 3.9 MB), with a kerb and gutter where there is a pavement.
Cars are simulated one by one and come or go only out of view (`bergen/pipeline/check_fleet.mjs` and `check_page.cjs`). In 40 to 60 seconds at Dupont Circle, in Rockville and on a ride from Dupont Circle, none appeared or vanished in the picture. One went into a tunnel. Cars still do not stop at red lights. The frame rate on a phone is not known.

### Round 7, 2026-12-26: bridge ends

Oskar asked for the last bumps on W2 to go: 32 height steps over 25 cm, now one. Most came from decks that ended 0.7 to 1.5 m above the bank. The first pass of Round 5 had also lowered roads beside bridges that really are high, which left 55 steps of more than 1 m between a road and a bridge, up to 11 m on K Street in Washington. `grade.py settle` now starts from the network before that pass, lowers only road whose nearest bridge was lowered, and closes every joint.
Near kilometre 9 the W2 file follows a path, and the page had moved the ride onto a road across the creek and through the water. A ride that leaves the roads for less than 150 m now goes round by road, if that is short enough (`mend` in the page's `js/streets.js`).

### Round 8, 2026-12-27: the survey was 1.3 m too low

Oskar asked for the last five bumps on N2 to go. All were at bridges whose decks lay 1.2 to 1.4 m below the road. Of 142 bridge ends measured, 121 were 0.8 to 1.6 m too low, and the other 21 were in Washington, which has its own survey. The cause is in finding 10. All 1,059 blocks were built again. The houses rose with the bridges: the pipeline now finds the eaves of 973 houses in the Parkwood trial in the survey, up from 729, and the share that fits the recorded storeys went from 86% to 87%.
The three steps left after that were at bridges that end exactly where the bank starts to fall. The drawn bridge now runs on for 3 m past each end, on top of the road, which covers the gap.
