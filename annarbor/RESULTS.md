# Ann Arbor in 3D

This is the 3D view of the [Ann Arbor Real Estate](https://austegard.com/deepzoom/ann-arbor-real-estate.html) map. The 3D button on that map opens the city, to fly over or walk through. The page's code is in `oaustegard.github.io` under [`deepzoom/`](https://github.com/oaustegard/oaustegard.github.io/tree/main/deepzoom). The city is cut into blocks, squares of 1 km² that load separately. This folder has the scripts written for Ann Arbor; the general ones that build blocks are in [`moco/`](../moco/RESULTS.md), a 3D page of Montgomery County, Maryland.

Oskar Austegard asked for it on 2026-12-26: a 3D layer on his property map, with photographs good enough to color the houses, and with care for the University of Michigan's landmarks, above all Michigan Stadium. He also asked for Wolverine Village, five residence halls that opened in August 2026, and for the inside of the Law Library.

## Answer

The page shows all of Ann Arbor: 99 blocks of 1 km² with 42,639 buildings and 503,610 trees. The blocks take 32.0 MB in all.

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

## Method

**Shared code.** The blocks come from the pipeline in [`moco/`](../moco/RESULTS.md), run with `AREA=annarbor`, and the page draws them with that page's engine. `pipeline/area.py` has what differs: the map projection, the survey and the names.

**Ground, roofs and trees.** Building outlines come from OpenStreetMap, Overture Maps and the city. 1 m elevation and the laser survey of Washtenaw County from the USGS 3D Elevation Program, flown in April 2017. `pipeline/shapes.py` slides each building's outline from the map onto the survey, up to 2 m, and cuts its roof into rectangles with a gable, a hip or a flat top. `pipeline/levels.py` cuts large buildings into pieces of equal height.

**Aerial photos.** The city's map services have orthophotos of 2015, 2018, 2020, 2023, 2024, 2025 and 2026. In each, buildings lean away from the point below the aircraft. `pipeline/lean.py` measures how many meters the roofs move per meter of height, building by building and year by year. With that, `pipeline/walls.py` knows which strip of the picture shows a wall, and which wall it is.

**Buildings newer than the survey.** `pipeline/young.py` tries heights until the outline of the roof, moved by the lean, lies on edges in the photos of several years. It also finds buildings that have been pulled down: their outlines lie on edges in 2015 and 2018 and on none in 2025 and 2026.

**Angled photos.** The Ann Arbor District Library's [Aerial Updates](https://aadl.org/aerialupdates) of 2023 are photographs from a small aircraft. `pipeline/oblique.py` finds the camera of each from a few building corners picked by hand, then reads walls as in the other aerial photos.

**Street photos.** Steve Jensen photographed houses in Ann Arbor from 2013 to 2026, and the library publishes the pictures with addresses and dates. `pipeline/street.py` sends each picture to Gemini (`gemini-3.5-flash-lite`), which names the material and gives the paint as it would look on a paint card in neutral daylight.

**Colors on the page.** `pipeline/houses.py` gives a photographed house its own finish: wall material, wall color and the color of gables or upper floor. Every other house gets the finish of one of the ten photographed houses most like it in year built, size, height and place, and never the same finish twice within 70 m. Homes that share a wall get one finish, and strong colors such as turquoise are rarely passed on. Where an angled photo shows the house, its color counts too. Large buildings have the colors read from the aerial photos, and well-known ones have colors set by hand from street photos (`pipeline/known.py`).

**Landmarks.** Modeled by hand from the survey's heights and from photographs; the code is in the page's `ann-arbor-3d/landmarks.js`. The reading room of the Law Library is in `reading-room.js`: length, width, window bays and height from the survey and the university's published description, furniture and paneling from photographs, crests invented.

**Order of the scripts.** Each name is a script and its command, run as `AREA=annarbor python3 shapes.py trace`; the docstring of each says what it writes. `street read` needs Gemini access and `publish` a Cloudflare token. Shapes are traced and applied twice because the new buildings and Wolverine Village change them. `overture`, `osmus`, `rasters dtm wide sat`, `lidar`, `rasters dom`, `mapdata`, `grade`; `shapes trace`; `photos fetch`; `lean YEAR` for each year; `young read`, `young gone`, `young lay`; `shapes trace` again; `shapes use`, `levels cut`, `young village`, `shapes use`, `levels use`, `landmarks`; `city fetch`, `city ground`; `cells build`; `landmarks` again; `walls read`, `oblique read`, `walls solve`; `street read`, `street colours`; `houses`, `compare`; `cells paint`, `cells pack`; `extras wide homes roads streets index`; `ways`; `extras report`, `publish`. `shapes`, `levels`, `young`, `landmarks`, `photos`, `lean`, `city`, `walls`, `oblique`, `street`, `houses` and `compare` are in this folder, the others in `moco/pipeline`. The raw data takes 38 GB.

**Left out.** Google Street View's terms do not allow reading colors from it. KartaView's open dashcam pictures show 278 of 28,152 houses, and Panoramax had 6 pictures in the city. Owners, prices and addresses of lots are not in the blocks.

## Log

### Round 1, 2026-12-26 and 2026-12-27

Built the blocks, measured the lean, read colors from straight-down photos and found that they did not match the houses. Added angled photos, then street photos, and measured both against each other. Modeled the landmarks and the reading room.
