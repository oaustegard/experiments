# Ann Arbor in 3D

This is the 3D view of the [Ann Arbor Real Estate](https://austegard.com/deepzoom/ann-arbor-real-estate.html) map. The 3D button on that map opens the city, to fly over or walk through. The page's code is in `oaustegard.github.io` under [`deepzoom/`](https://github.com/oaustegard/oaustegard.github.io/tree/main/deepzoom). The city is cut into blocks, squares of 1 km² that load separately. This folder has the scripts written for Ann Arbor; the general ones that build blocks are in [`moco/`](../moco/RESULTS.md), a 3D page of Montgomery County, Maryland.

Oskar Austegard asked for it on 2026-12-26: a 3D layer on his property map, with photographs good enough to color the houses, and with care for the University of Michigan's landmarks, above all Michigan Stadium. He also asked for Wolverine Village, five residence halls that opened in August 2026, and for the inside of the Law Library.

## Answer

The page shows all of Ann Arbor: 99 blocks of 1 km² with 42,639 buildings and 500,137 trees. The blocks take 32.7 MB in all.

Near the visitor, the edges of streets follow lines that the city has drawn along its pavement, and curbs stand 15 cm (6 in) high, an assumed height (finding 9). The outlines of the streets take another 5.1 MB. Nearby lawns have invented blades of grass.

Photographs taken straight down, the only kind that covers the whole city, are not enough to color houses. Compared with street photographs of the same 623 houses, the wall colors read from them were little better than those of a house picked at random, and brick could not be told from painted boards. Photographs taken at an angle are better, and street photographs settle it.

So 853 houses have the color, material and gable color seen in a street photograph of that house. The other 28,458 houses and sheds borrow the finish of a photographed house of similar age, size and place, which makes the streets look right as a whole but says nothing about a single house. Large buildings and all roofs have the colors in the city's aerial photographs, where they can be read well.

About twenty landmarks are modeled by hand, among them Michigan Stadium, Burton Tower, Hill Auditorium, Angell Hall, the Law Quad and Wolverine Village. The reading room of the Law Library can be entered.

## Findings

The round after each heading is the entry in the log below.

1. **Straight-down photos and house walls** (Round 1, `pipeline/compare.py`, `results/colours.json`). An orthophoto shows a wall as a strip about a metre wide, because buildings lean away from the camera. On 623 houses <!-- @evidence[[results/colours.json#straight_down.houses]] --> the colors read from those strips over seven years correlate with the street photo at 0.27 for lightness, 0.19 for red against green and 0.26 for yellow against blue. The median difference is 24.8 (CIE76, in Lab), <!-- @evidence[[results/colours.json#straight_down.difference]] --> against 29.1 <!-- @evidence[[results/colours.json#straight_down.shuffled]] --> when houses are paired at random. Eaves, their shadows and shrubs take up most of the strip.

2. **Brick** (Round 1, `results/colours.json`). In the street photos the median brick house is clearly redder than the median house with boards, 15 against -2 on Lab's red-green axis. From straight above it is 0 against -1, too close to tell one from the other.

3. **Angled photos** (Round 1, `pipeline/oblique.py`, `results/colours.json`). Eight photos from a small aircraft show 62 of the houses with a street photo. <!-- @evidence[[results/colours.json#angled.houses]] --> There the correlation for lightness is 0.63 and the median difference 21.5 <!-- @evidence[[results/colours.json#angled.difference]] --> against 33.6 at random. <!-- @evidence[[results/colours.json#angled.shuffled]] --> Thirteen more such photos cover the campus and downtown. Their cameras were not found, so they are not used.

4. **Street photos** (Round 1, `pipeline/street.py`). A vision model read 971 photographs for $0.80. In 36 examples checked by eye, its paint colors matched the pictures. It often called a porch wall or a footing "brick below", so `street.py` counts brick there only when the color is that of brick or the model's name for the color says so. They cover 853 houses on the map, some of them seen in more than one photograph. <!-- @evidence[[results/houses.json#street]] -->

5. **Neighbors as a guide to color** (Round 1). Among photographed houses, the nearest one differs by 33 on average (median) and one picked at random by 36, so a house's surroundings say almost nothing about its paint. The borrowed finishes are there to give each street a believable mix.

6. **Heights without a survey** (Round 1, `pipeline/young.py`, `results/heights.json`). The laser survey is from April 2017, and 845 buildings on the map are not in it. Their heights come from how far their roofs move between the photos of different years. On 216 buildings with a surveyed height <!-- @evidence[[results/heights.json#houses_and_sheds_over_150_m2.all.buildings]] --> the median error is 0.95 m, <!-- @evidence[[results/heights.json#houses_and_sheds_over_150_m2.all.median_error_m]] --> and on 547 pieces of large buildings 1.36 m. <!-- @evidence[[results/heights.json#pieces_of_large_buildings.all.median_error_m]] --> A few come out impossible, such as a school of 51 m, so a height that does not fit the kind of building gives way to the usual one.

7. **Demolished buildings** (Round 1, `pipeline/young.py`). The same comparison marked 32 of 26,791 surveyed buildings as pulled down since, and the blocks leave them out. They were not checked one by one.

8. **Wolverine Village** (Round 1, `pipeline/young.py`). The five halls opened in August 2026. Their 69 roofs were drawn from the city's photo of 2026 and their heights scaled so that the shadows agree with those of a surveyed neighbor. They are good to about 1.5 m.

9. **Street edges and curbs** (Round 2, `pipeline/streets.py`, `results/edges.json`). The city's base map of 2026 has [lines along the edge of the pavement](https://a2maps.a2gov.org/a2arcgis/rest/services/CachedAerials/2026Roads/MapServer/9), and a code on each line tells what kind of edge it is. The service does not explain the codes. Comparing them with the aerial photo in 25 places gave their meaning:

   - 204: an edge with a curb
   - 200: lines added since about 2000, nearly all with a curb and treated as such
   - 202: a paved edge without a curb
   - 203: alleys, driveways and gravel
   - 201: the edge of a bridge

   864 of the 1,028 km of streets in the 99 blocks have such lines. The others, mostly in the townships around the city, have a usual width for their class in OpenStreetMap, and a curb where OpenStreetMap gives them a sidewalk or a curb. The page draws the edges within 256 m of the visitor, or 128 m on a phone, and beyond that shows a picture of the ground with one pixel per meter. It has 1,893 km of street edge, and 888 km of it have a curb, not counting the openings at driveways. <!-- @evidence[[results/edges.json#kerb_km]] -->

   Claude judged 48 random places on these edges from the photo, before seeing what the page has there (`results/kerbs-check.json`). In 12 of them the photo did not settle whether there is a curb. The page agreed in 30 of the other 36. <!-- @evidence[[results/kerbs-check.json#agree]] --> It missed five curbs, two of them at driveway openings, and drew one in a parking lot that has none. In 13 of the 48 the edge itself was off by about a meter or more, mostly on service roads in parking lots, which the city has not drawn.

   Trees and street lamps come from other sources and are moved off the streets to fit. No tree stands on a street. Of 12,264 lamps, 22 do. <!-- @evidence[[results/edges.json#lamps_in_a_road]] -->

10. **Streets closed for works** (Round 2, `pipeline/streets.py`). OpenStreetMap takes a street out of its road network while it is closed for construction. In the data used here that was true of North University Avenue and parts of Packard Street and South University Avenue, among others. The city's lines still run along both sides of these streets, so `streets.py` looks for the empty space between two curbs where OpenStreetMap has no street. It found 90 pieces, 5.6 hectares in all, and the page draws them as streets. The 16 largest and nine others were compared with the photo: 24 are streets, and one is an old road under a parking lot, where the mistake does not show.

## Method

**Shared code.** The blocks come from the pipeline in [`moco/`](../moco/RESULTS.md), run with `AREA=annarbor`, and the page draws them with that page's engine. `pipeline/area.py` has what differs: the map projection, the survey and the names.

**Ground, roofs and trees.** Building outlines come from OpenStreetMap, Overture Maps and the city. The ground model, with 1 m between points, and the laser survey of Washtenaw County, flown in April 2017, come from the USGS 3D Elevation Program. `pipeline/shapes.py` slides each building's outline from the map onto the survey, up to 2 m, and cuts its roof into rectangles with a gable, a hip or a flat top. `pipeline/levels.py` cuts large buildings into pieces of equal height.

**Aerial photos.** The city's map services have orthophotos of 2015, 2018, 2020, 2023, 2024, 2025 and 2026. In each, buildings lean away from the point below the aircraft. `pipeline/lean.py` measures how many meters the roofs move per meter of height, building by building and year by year. With that, `pipeline/walls.py` knows which strip of the picture shows a wall, and which wall it is.

**Buildings newer than the survey.** `pipeline/young.py` tries heights until the outline of the roof, moved by the lean, lies on edges in the photos of several years. It also finds buildings that have been pulled down: their outlines lie on edges in 2015 and 2018 and on none in 2025 and 2026.

**Angled photos.** The Ann Arbor District Library's [Aerial Updates](https://aadl.org/aerialupdates) of 2023 are photographs from a small aircraft. `pipeline/oblique.py` finds the camera of each from a few building corners picked by hand, then reads walls as in the other aerial photos.

**Street photos.** Steve Jensen photographed houses in Ann Arbor from 2013 to 2026, and the library publishes the pictures with addresses and dates. `pipeline/street.py` sends each picture to Gemini (`gemini-3.5-flash-lite`), which names the material and gives the paint as it would look on a paint card in neutral daylight.

**Colors on the page.** `pipeline/houses.py` gives a photographed house its own finish: wall material, wall color and the color of gables or upper floor. Every other house gets the finish of one of the ten photographed houses most like it in year built, size, height and place, and never the same finish twice within 70 m. Homes that share a wall get one finish, and strong colors such as turquoise are rarely passed on. Where an angled photo shows the house, its color counts too. Large buildings have the colors read from the aerial photos, and well-known ones have colors set by hand from street photos (`pipeline/known.py`).

**Street edges.** The city's lines run around blocks and traffic islands and do not say which side is the street. `pipeline/streets.py` starts from the middle line of each street in OpenStreetMap. Every 2.5 m it looks to both sides for the nearest line, and the strips between these points make up the street. At a junction it looks in all directions from the point where the middle lines meet, which adds the rounded corners.

**Driveways and sidewalks.** These come from the city's map of paved surfaces of 2023. That map covers lots only, so `streets.py` extends each driveway across the verge to the street. The photo of 2026 tells which driveways to draw in asphalt and which in concrete: concrete is brighter and more yellow. In a sample of driveways, 26 of the 30 that could be judged by eye had the right material, and most of the others were concrete in shade.

**Curbs.** The city's lines cross driveways without a break, so `streets.py` leaves an opening where a car can drive in: where paving meets the street over less than 16 m, since wider contacts are mostly plazas and sidewalks along the curb, and where OpenStreetMap has a service road coming in. `moco/pipeline/edges.py` then moves lane lines, trees and lamps to fit the streets, and the page builds the raised curbs in the browser.

**Landmarks.** Modeled by hand from the survey's heights and from photographs; the code is in the page's `ann-arbor-3d/landmarks.js`. The reading room of the Law Library is in `reading-room.js`: length, width, window bays and height from the survey and the university's published description, furniture and paneling from photographs, crests invented.

**Order of the scripts.** Each name is a script and its command, run as `AREA=annarbor python3 shapes.py trace`; the docstring of each says what it writes. `street read` needs Gemini access and `publish` a Cloudflare token. Shapes are traced and applied twice because the new buildings and Wolverine Village change them. `overture`, `osmus`, `rasters dtm wide sat`, `lidar`, `rasters dom`, `mapdata`, `grade`; `shapes trace`; `photos fetch`; `lean YEAR` for each year; `young read`, `young gone`, `young lay`; `shapes trace` again; `shapes use`, `levels cut`, `young village`, `shapes use`, `levels use`, `landmarks`; `city fetch`, `city ground`; `cells build`; `landmarks` again; `walls read`, `oblique read`, `walls solve`; `street read`, `street colours`; `houses`, `compare`; `cells paint`, `cells pack`; `extras wide homes roads streets index`; `ways`; `extras report`, `publish`. The street edges are a second pass over the blocks that `publish` has sent: `streets fetch`, `streets roads`, `edges fetch`, `streets survey`, `edges build`, `streets kerbs`, `edges tiles`, `edges lines`, `edges publish`, `edges report`. `edges publish` needs the Cloudflare token as well. `results/edges-source.json` lists the blocks that the pass starts from. After a new `cells build` and `publish`, delete that file and run the pass again. Two checks follow it: `kerb_sample draw` and `kerb_sample score` for the comparison of curbs with the photo in finding 9, and `node moco/pipeline/kerb_check.mjs` for the shape of the raised curbs. `shapes`, `levels`, `young`, `landmarks`, `photos`, `lean`, `city`, `walls`, `oblique`, `street`, `houses`, `compare`, `streets` and `kerb_sample` are in this folder, the others in `moco/pipeline`. The raw data takes 38 GB.

**Left out.** Google Street View's terms do not allow reading colors from it. KartaView's open dashcam pictures show 278 of 28,152 houses, and Panoramax had 6 pictures in the city. Owners, prices and addresses of lots are not in the blocks.

## Log

### Round 1, 2026-12-26 and 2026-12-27

Built the blocks, measured the lean, read colors from straight-down photos and found that they did not match the houses. Added angled photos, then street photos, and measured both against each other. Modeled the landmarks and the reading room.

### Round 2, 2026-12-27: surveyed street edges and raised curbs

Oskar asked for what the page of Montgomery County had been given the same day: street edges from a survey, where OpenStreetMap's middle lines with a usual width had served until then, and curbs that stand up from the street. All 99 blocks were changed, starting from the published ones.

The first rule for openings looked at the width of the paving alone, up to 12.8 m. Of 4,239 places where a service road crosses the edge of a street, 1,116 kept a curb, and in 22 of 24 such places the photo showed a real entrance. That is why service roads now open the curb too. The same pictures showed driveways drawn over the grass beside long parking lots, and cart paths on a golf course drawn twice, once from the city's map and once from OpenStreetMap, 2 m apart. Both were corrected before publishing.

### Round 3, 2026-12-27: blades of grass

Oskar asked for the grass of the Montgomery County page here too. The page now uses the same code (`turf.js`), which reads where grass can grow from a picture of the ground around the visitor, so no block had to change. Blades stand within 40 m of the visitor, or 24 m on a phone. The frame rate on real hardware has not been measured.
