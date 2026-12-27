# Bergen and Alver in the browser, built from open survey data

This is a web page showing Bergen, Norway, and the coast north of it in 3D, to walk, fly, cycle or ski through: <https://austegard.com/fun-and-games/bergen/>.
It covers the city with the seven mountains around it, Åsane, and the whole municipality of Alver as far as the refinery at Mongstad, 50 km north of the centre. Åsane is the northern part of the city. The page
opens in the weather that MET Norway, the national weather service, gives for the hour at Flatøy, an island 15 km north of the city.
W, A, S and D move, E and Q go up and down, dragging looks around, and F switches between walking and flying. A touch screen gets an
on-screen stick. G starts a bike ride, or skiing when the page shows winter, and the Bike menu sets which bike it is. The mountain bike goes anywhere and starts on the spot. The road bike stays on the roads and starts on the nearest one; if there is none within 1.5 km, the page asks the visitor to move closer to one. The menus at the bottom offer six guided tours, four bus trips, nine other rides on vehicles and boats, two race courses from the 2017 cycling world championships, three laid-out runs down a mountain, 65 hilltops to start from on skis or a mountain bike, thirty viewpoints, five speeds of movement, and a choice of hour,
season and weather. Near Flatøy the visitor can also choose a year: 1931, 1947, 1984, 1996 or today. The first three have seven more rides, on boats of the time. A tour flies from sight to sight and shows a short text at each; the visitor can go back or ahead, stay, or leave at any point.
Leafy trees turn in autumn and are bare in winter. The address bar always describes the current view, so a copied link opens on
the same scene; its parameters are listed in the [README](../README.md#bergen--bergen-and-alver-from-open-survey-data-to-walk-and-fly-through).
The page needs a browser with WebGL 2. The page's code and data are in the [`oaustegard.github.io`](https://github.com/oaustegard/oaustegard.github.io/tree/main/fun-and-games/bergen) repository.
To run it locally, serve the root of that repository (`python3 -m http.server`) and open `/fun-and-games/bergen/`.

The question, from Oskar Austegard on 2026-12-22, was whether enough public photography and geodata exists to build such a page,
with these things in it:

- the funicular up the hill Fløyen (Fløibanen) and the cable car up the mountain Ulriken (Ulriksbanen), both moving
- the tall ship *Statsraad Lehmkuhl*
- buses passing Bryggen, the row of old wooden wharf houses
- a cruise ship at Skolten, the cruise quay
- smaller vessels on Vågen, the harbour in the middle of the city
- the best-known buildings and statues, guided tours of them, and trees that follow the seasons
- Flatøy and Nordhordlandsbrua, the floating bridge that leads there
- the land between Bergen and Flatøy, the island of Holsnøy, and the rest of Alver
- the weather of the moment
- the railway yard by the station
- bus trips from Bergen to Flatøy and from Flatøy to places in Alver, at four times the real speed
- runs down Ulriken, Fløyen and Håøy, on Telemark skis or a snowboard
- skiing anywhere in winter and, in the other seasons, cycling anywhere on a mountain bike or along the roads on a road bike
- a flight to the start of a ski or mountain bike run on any named top, including the seven mountains of Bergen
- the courses of the 2017 UCI Road World Championships in Bergen, road race and time trial, with a small bunch of riders and spectators waving Norwegian flags
- Flatøy as it was in earlier years, with the boats, ferries and quays of the time
- the undergrowth, rock and rough ground of Flatøy, grass that follows the seasons, and Skøytedammen, a pond there, with skaters in the winters of the earlier years

![Vågen with Statsraad Lehmkuhl and Bryggen](results/gallery/vagen.jpg) ![Bryggen from the quay](results/gallery/bryggen.jpg) ![Alversundbrua](results/gallery/alversundbrua.jpg) ![The railway yard](results/gallery/railway-yard.jpg) ![The bus to Flatøy](results/gallery/bus-to-flatoy.jpg) ![A Telemark turn on Ulriken](results/gallery/telemark-ulriken.jpg) ![On a snowboard down Fløyen](results/gallery/snowboard-floyen.jpg) ![Set down on Ulriken by helicopter](results/gallery/ulriken-by-helicopter.jpg) ![On a mountain bike down Håøy](results/gallery/mountain-bike-haoy.jpg) ![On a road bike towards Nordhordlandsbrua](results/gallery/road-bike-nordhordlandsbrua.jpg) ![Up Landåslien in the 2017 road race](results/gallery/worlds-2017-salmon-hill.jpg) ![The first bends towards Fløyen in the 2017 time trial](results/gallery/worlds-2017-time-trial.jpg) ![Snow at Manger](results/gallery/snow-at-manger.jpg) ![Mongstad](results/gallery/mongstad.jpg) ![Fløibanen, half way](results/gallery/floibanen.jpg) ![On board a funicular car](results/gallery/on-board.jpg) ![Ulriksbanen](results/gallery/ulriksbanen.jpg) ![Vågen on a December afternoon](results/gallery/winter-dusk.jpg) ![Nordhordlandsbrua](results/gallery/nordhordlandsbrua.jpg) ![The top of Håøy](results/gallery/haoytoppen.jpg) ![The Sailors' Monument on Torgallmenningen](results/gallery/sailors-monument.jpg) ![Autumn by Lille Lungegårdsvann](results/gallery/autumn.jpg) ![The Christmas tree on Torgallmenningen](results/gallery/christmas-tree.jpg)

## Answer

Yes for the shape of the land and the buildings, partly for their surfaces. In the centre of Bergen and around Flatøy, open Norwegian
survey data gives the roofs and trees at 25 cm resolution and the ground at 50 cm. Elsewhere in the page it gives both at 1 m, apart from the distant hills. OpenStreetMap gives footprints, roads
and tracks. Openly licensed, straight-on street photographs are scarce, so only the seventeen gables along Bryggen are textured
from a photograph. Eight landmark buildings have windows modelled after photographs, and all other walls have generated ones.
Everything on the list is in the page. Its speed has been
measured only on a CPU, without a graphics card, so how fast it runs on ordinary computers and phones is not known.

## Findings

The *centre* below is the square of 3.2 by 3.2 km around the harbour. It is modelled in full detail, and so is an equally large
square around Flatøy.

1. The page has 99,608 buildings on 989 square kilometres of land (`results/build_region.json`). <!-- @evidence[[results/build_region.json#buildings_in_all]] --> <!-- @evidence[[results/build_region.json#land_km2]] -->
   7,198 of the buildings stand in the centre and 1,321 at Flatøy. <!-- @evidence[[results/build_region.json#buildings_in_the_centre]] --> <!-- @evidence[[results/build_region.json#buildings_at_flatoy]] -->
   The rest of the land is cut into 353 squares of 2 km, <!-- @evidence[[results/build_region.json#cells]] -->
   which the page fetches as the visitor comes near. They hold 6,434,408 trees and 562 bridges. <!-- @evidence[[results/build_region.json#trees]] --> <!-- @evidence[[results/build_region.json#bridges]] -->
   Where the survey shows no roof, a building is a flat block with a height from the map or a default.
2. One photograph taken from Fløyen, matched to the survey by solving for the camera's position and angle, gave a wall colour for 12.3% <!-- @evidence[[results/build.json#core_wall_share]] -->
   of the buildings in the centre and a roof colour for 15.0%. <!-- @evidence[[results/build.json#core_roof_share]] -->
   A few more have a colour in OpenStreetMap. The others borrow one from a nearby building, so a given house may well have the wrong colour.
   At Flatøy, 145 of the 1,321 buildings, or 11.0%, have wall and roof colours read from aerial photographs taken on 21 June 1996, <!-- @evidence[[results/flatoy_colours.json#houses]] --> <!-- @evidence[[results/flatoy_colours.json#buildings]] --> <!-- @evidence[[results/flatoy_colours.json#share]] -->
   64 of them in all. <!-- @evidence[[results/flatoy_colours.json#photos]] --> The photographs cover only part of the area, and most of the other buildings have a colour drawn at random. A house that has been painted or got a new roof since then has the wrong colour in the page. A house painted in two colours gets one of them.

   ![An aerial photograph of Flatøy from 1996 beside the same view in the page](results/gallery/flatoy-1996.jpg)

   Left: Flatøy on 21 June 1996, photograph by Fjellanger Widerøe, National Library of Norway, public domain. Right: the page from the same point in the air.

3. The photograph that textures Bryggen was taken in 2005. With each gable scaled so that its width matches the survey, the
   height of its ridge in the photograph differs from the surveyed height by a median of 0.53 m, and by 1.7 m at most. <!-- @evidence[[results/build.json#gable_median_abs_m]] --> <!-- @evidence[[results/build.json#gable_max_abs_m]] -->
   Each picture is stretched to the surveyed height.
4. The cable car has three towers. The survey shows two of them, 29.8 m and 45.2 m tall, and they stand 10 m and 14 m from where the map has them. The page uses the surveyed positions. <!-- @evidence[[results/build.json#cable_pylon_m.1]] --> <!-- @evidence[[results/build.json#cable_pylon_m.2]] -->
   The third tower could not be told from the trees around it, so its height is a guess.
5. Over a full round trip the floor of the cable car stays at least 3.3 m above the ground, <!-- @evidence[[results/motion.json#cable_car_lowest_clearance_m.on_the_way]] -->
   except in the last 50 m below the top station, where the hillside comes within 2.2 m of it. <!-- @evidence[[results/motion.json#cable_car_lowest_clearance_m.within_50_m_of_the_top_station]] -->
   None of 5,200 boat positions, sampled over about 20 minutes of simulated time, falls on land. <!-- @evidence[[results/motion.json#boat_positions_checked]] -->
6. At Flatøy the survey shows three large bridges well enough to model them: Nordhordlandsbrua, Hagelsundbrua and Krossnessundbrua. It
   has the line of each deck, the towers, and the ten pontoons that Nordhordlandsbrua floats on. <!-- @evidence[[results/build_flatoy.json#spans.0.pontoons]] -->
   The tower of Nordhordlandsbrua reaches 99 m above the sea in the survey; published descriptions say almost 100 m. <!-- @evidence[[results/build_flatoy.json#spans.0.tower_top_m]] -->
   Håøy, a wooded hill at the north-west end of Flatøy, is 171 m high and a popular walk. Its top is bare rock, and the survey places the
   flagpole, the concrete pillar and the stone with the hill's name that stand there.
7. The laser survey has gaps under some bridges and in their decks. One of them is Alversundbrua, the
   suspension bridge to the island of Radøy. The pipeline fits each deck as a stiff line through the points that the survey does have.
8. The survey also shows what stood on the tracks in the railway yard by Bergen station on the day it was flown: 87 wagons, 48 coaches and 198 containers. <!-- @evidence[[results/rail.json#wagons]] --> <!-- @evidence[[results/rail.json#coaches]] --> <!-- @evidence[[results/rail.json#containers]] -->
   The page puts them where they stood. The 42.1 km of railway and light rail track come from the map. <!-- @evidence[[results/rail.json#track_km]] -->
9. Four bus lines call at Flatøy terminal: 300, 300E, 310 and 313. [`results/buses.md`](results/buses.md) lists where every trip from the
   terminal goes on a weekday, a Saturday and a Sunday. The page has one bus trip on each line: from Bergen to Flatøy on the 300E, and from Flatøy to Austmarka on the 300, to Skjelanger on the 310 and to Ådland on the 313. Each follows the roads of a real trip, and they are 15.0 to 26.8 km long. <!-- @evidence[[results/trips.json#bus-austmarka.km]] --> <!-- @evidence[[results/trips.json#bus-skjelanger.km]] -->
   The trip from Bergen runs through six tunnels. <!-- @evidence[[results/trips.json#bus-flatoy.tunnels]] -->
10. Three runs down a mountain are laid out in advance. Ulriken and Fløyen have groomed ski runs. The way down Håøy follows the footpath on the map from the top to the sea, over ungroomed ground, with orange boards at 11 sharp turns. <!-- @evidence[[results/runs_ridden.json#down-haoy.boards]] -->
   A program that steers towards a point further down the run, as a skier would, was used to test them.

   | Run | From | To | Length | Drop | Time of the program on skis |
   |---|---|---|---|---|---|
   | Ulriken | top station of the cable car | its lower station | 1,906 m <!-- @evidence[[results/runs.json#ulriken.length_m]] --> | 510 m <!-- @evidence[[results/runs.json#ulriken.drop_m]] --> | 158 s, no falls |
   | Fløyen | viewpoint by the top station of the funicular | Skansen, above the city centre | 811 m <!-- @evidence[[results/runs.json#floyen.length_m]] --> | 239 m <!-- @evidence[[results/runs.json#floyen.drop_m]] --> | 61 s, no falls |
   | Håøy | summit | the shore | 1,108 m <!-- @evidence[[results/runs.json#haoy.length_m]] --> | 165 m <!-- @evidence[[results/runs.json#haoy.drop_m]] --> | 208 s, five falls |

   The times are from `results/runs_ridden.json`, and they are the same on a snowboard. On Håøy the program keeps within 3.9 m of the path, <!-- @evidence[[results/runs_ridden.json#down-haoy.ski.off_the_path_m]] -->
   and on a mountain bike it takes 199 s there with two falls. On Fløyen the run narrows to 6.0 m between the houses, <!-- @evidence[[results/runs.json#floyen.narrowest_m]] -->
   and its edge touches a house wall in a few places. The cable car passes at least 6.0 m above the run on Ulriken. <!-- @evidence[[results/runs_ridden.json#down-ulriken.cabin_above_run_m]] -->
11. A skier or mountain biker can also start from any of 65 named tops, <!-- @evidence[[results/runs_ridden.json#tops.tops]] --> where a helicopter sets them down, and choose a way down over the ground as it is, with its trees, walls and water.
   Seven of the tops are the mountains that Bergen counts as its seven: Ulriken, Rundemanen, Løvstakken, Sandviksfjellet, Fløyfjellet, Lyderhorn and Damsgårdsfjellet.
12. The road bike keeps to the roads. A program rode it from 12 places, three minutes from each, 16.0 km in all. <!-- @evidence[[results/road_bike.json#all.km]] --> For one minute it did not steer, for one it steered at random, and for one it turned the view at random, which also turns the bike.
   The bike was never more than 2.4 m past the edge of a road, <!-- @evidence[[results/road_bike.json#all.outside_m]] --> and fell 3 times, <!-- @evidence[[results/road_bike.json#all.falls]] --> each time off a bank or a wall beside the road while the program steered at random. Yards that touch a road count as road. From the summit of Ulriken, the farthest of the 12 places from a road, the ride began on a road 996 m away. <!-- @evidence[[results/road_bike.json#all.farthest_start_m]] -->
13. Two courses of the 2017 UCI Road World Championships can be ridden on the road bike: one lap of the road race, which the men rode eleven times and the women eight, 19.07 km with 279 m of climbing, <!-- @evidence[[results/uci.json#uci-road.km]] --> <!-- @evidence[[results/uci.json#uci-road.climb_m]] --> and the men's time trial, 31.14 km from the city to the top of Fløyen with 666 m of climbing. <!-- @evidence[[results/uci.json#uci-tt.km]] --> <!-- @evidence[[results/uci.json#uci-tt.climb_m]] -->
   Published figures are 19.1 km and 281 m for the lap, and 31 km for the time trial. The course in the page lies a median of 2.0 m from the trace of the lap that the cycling site cyclingstage.com published, <!-- @evidence[[results/uci.json#uci-road.trace_off_median_m]] --> and 2.2 m from its trace of the time trial. <!-- @evidence[[results/uci.json#uci-tt.trace_off_median_m]] -->
   The page steers through the bends when the visitor does not. A program that held W and left the steering to the page rode both courses from start to finish, 50.2 km, <!-- @evidence[[results/race_ridden.json#both.km]] --> with 0 falls <!-- @evidence[[results/race_ridden.json#both.falls]] --> and without crossing a kerb. The women's time trial is left out, because its southern end lies beyond the 2 km squares, where the page has only the coarse land of the distant hills.
14. Besides the three road underpasses around Flatøy, there are 140 places where one road or path goes under another. <!-- @evidence[[results/low.json#opened]] --> A program walked through every one of them in both directions, <!-- @evidence[[results/low_checks.json#walk.passages]] --> and was never stopped.
   It then rode the road bike through all 31 of them that are for cars and the mountain bike through 12 of the others, and got through 42 of the 43. <!-- @evidence[[results/low_checks.json#ride.through]] --> At the one that failed it steered into the water beside the exit.
15. The public roads have 16 places where the road rises or dips more than 1 m from the straight line between points 5 m before and 5 m after. <!-- @evidence[[results/bumps.json#now.public.over_1_m]] --> Six of them are not real: there the E39 crosses other roads on bridges at Flatøy, and the measurement mixes up the bridge and the road below.
   Private drives and other service roads have 215 such places. <!-- @evidence[[results/bumps.json#now.service.over_1_m]] -->
16. The visitor can see Flatøy and the land around it, a square of 3.2 km, as it was in 1931, 1947, 1984 and 1996. Old maps, the Norwegian building register and aerial photographs show for nearly every house which of those years it stood in.
   Of the 1,321 buildings in the square today, 791 stood in 1984, 187 were built between then and June 1996, and 343 later. <!-- @evidence[[results/past.json#classes.0]] --> <!-- @evidence[[results/past.json#classes.1]] --> <!-- @evidence[[results/past.json#classes.2]] -->
   On the island of Flatøy alone, 272 of today's buildings stood in 1984, 36 were built by June 1996, and 110 later. <!-- @evidence[[results/past.json#island.0]] --> <!-- @evidence[[results/past.json#island.1]] --> <!-- @evidence[[results/past.json#island.2]] -->

   The open version of the register gives no building years. It does mark buildings that were entered when it was set up, around 1983, and the serial numbers it has given since then rise with time. Aerial photographs of 21 June 1996 show how far the numbers had come by that day.
   Many older houses were entered late, however, so a high number does not prove that a house is new. 72 of the houses with such numbers are counted as standing in 1984. A map that was checked on the ground that year shows 47 of them, as single houses or inside a built-up area, <!-- @evidence[[results/past.json#late_1984.map]] --> and the other 25 are on plots with low numbers, which were parcelled out early. <!-- @evidence[[results/past.json#late_1984.plot]] -->
   The plot numbers alone are a weaker sign than the map. On 110 houses with late numbers that had been checked by eye against the map they gave the right answer for 82, where the serial numbers were right for 57. <!-- @evidence[[results/past.json#plot_rule.checked_by_eye]] --> <!-- @evidence[[results/past.json#plot_rule.right]] --> <!-- @evidence[[results/past.json#plot_rule.register_number_alone]] -->

   For 1931 and 1947 the sources are a 1:25,000 map surveyed from 1926 to 1931, its revision of 1947, and SEFRAK, the national register of old buildings. The page keeps the buildings of today that stood then and adds plain ones for those that are gone. Among these are the hangars and sheds of a seaplane station that the navy built on the west shore of Flatøy around the end of the First World War:

   | | 1931 | 1947 |
   |---|---|---|
   | Buildings of today that stood | 48 <!-- @evidence[[results/past.json#years.1931.standing]] --> | 63 <!-- @evidence[[results/past.json#years.1947.standing]] --> |
   | Houses on the map that are gone | 19 | 36 |
   | Buildings in SEFRAK that are gone | 9 | 9 |
   | Buildings of the seaplane station | 4 | 5 |
   | Barns added by guess, at farms where no source shows one | 8 | 7 |
   | A red shed beside the farmhouse, by local account | 1 | 1 |
   | All added buildings | 41 <!-- @evidence[[results/past.json#years.1931.put_back]] --> | 58 <!-- @evidence[[results/past.json#years.1947.put_back]] --> |

   In 1984 the page adds 44 buildings that are gone, 39 of them from the map of that year and 5 from SEFRAK. <!-- @evidence[[results/past.json#years.1984.put_back]] -->
   In 1996 it adds only 1, a barn, <!-- @evidence[[results/past.json#years.1996.put_back]] --> so other buildings torn down since then may be missing.

   ![The same view of Flatøy in 1931, 1947, 1984, 1996 and today](results/gallery/flatoy-years.jpg)

   In every year each home on the island stands within 6 m of a road or path that joins up with the other roads. The one exception is a house that stood on an islet of its own in 1931 and 1947. Until 2026-12-25, 137 of the 196 homes of 1984 stood more than 8 m from a road that joined the rest, <!-- @evidence[[results/drives.json#before.1984.over_8_m]] --> <!-- @evidence[[results/drives.json#now.1984.homes]] --> and so did 115 of today's 230, <!-- @evidence[[results/drives.json#before.today.over_8_m]] --> <!-- @evidence[[results/drives.json#now.today.homes]] --> most of the latter because OpenStreetMap lacks their drives and paths. Homes here are houses, cabins, and larger buildings such as schools and workshops, not garages, sheds or boathouses.

   The shore below the pump works, a factory in the west, changed most. In 1931 and 1947 bare rock slopes to the sea there. The map of 1984 lacks the outermost large hall and has the local road where a rock face and a car park are on a photograph of June 1996, so the hill was cut away between those dates.

   ![The pump works and the shore in 1931, 1984, 1996 and today](results/gallery/flatoy-shore.jpg)

   Each year is a download of 527 to 842 kB, on top of the 7.8 MB for Flatøy today. <!-- @evidence[[results/past.json#years.1931.kb]] --> <!-- @evidence[[results/past.json#years.1984.kb]] -->
17. In 1931, 1947 and 1984 ships that served the district in those years sail around Flatøy, at their real sizes. Fjord steamers call at the west and east quays of the island in 1931. In 1947 a motor ship and the car ferry *Torefjell* are there too. In 1984 car ferries cross from Knarvik and Frekhaug to the Bergen side, and a fast catamaran runs between Knarvik and Frekhaug.
   In 1996 there are none, because Nordhordlandsbrua had replaced the ferries. In the view of today the Hurtigruten ship *Nordnorge* passes Flatøy, as she did when she was photographed there. The calls come from timetables and ship lists where those were found. [`results/boats.md`](results/boats.md) lists each vessel with its size, its route and the source, and says which parts are guesses.
   The Ride menu has 8 rides on these boats, <!-- @evidence[[results/boats.json#rides]] --> seven in the earlier years and one on *Nordnorge*. A test boarded all 8 from the centre of Bergen, 15 km away, and each began on the right boat in the right year. <!-- @evidence[[results/boats.json#rides_kept]] -->
   A program followed every boat through its whole round. Of 194,355 positions along the hulls 0 were over land, <!-- @evidence[[results/boats.json#points]] --> <!-- @evidence[[results/boats.json#over_land]] --> and no two hulls came closer than 4.9 m. <!-- @evidence[[results/boats.json#closest_hulls_m]] -->

   ![Boats at Flatøy in 1931, 1947, 1984 and today](results/gallery/flatoy-boats.jpg)
18. On the four bus trips at eight times the real speed the page's memory use peaks at 717 to 776 MB, depending on the trip. <!-- @evidence[[results/memory.json#at_8x.bus-skjelanger]] --> <!-- @evidence[[results/memory.json#at_8x.bus-austmarka]] --> This was measured in Chromium on a computer, set up to load what a phone loads but drawing no pictures, and it includes the browser's graphics process. The trips have not been tested on a phone.
   By the same measure an empty page takes 101 MB. <!-- @evidence[[results/memory.json#empty_page]] --> The one known limit is about 1,450 MB <!-- @evidence[[results/memory.json#phone_closed_page_at_earlier]] --> in the test browser: a phone, of a model that was not recorded, closed a page that took that much. How a phone keeps its use down is under "Detail near the visitor" in Method.
   The figures leave out memory used for drawing. In Safari's source code before WebKit branch 7626, that could be about 350 MB more for each frame at the start of the trip from Bergen to Flatøy: 334 draws, <!-- @evidence[[results/memory.json#flat_index_draws.a_frame]] --> each with a copy of its index data in a buffer of 1.04 MB. <!-- @evidence[[results/memory.json#flat_index_draws.largest_mb]] --> This is calculated and has not been measured on a phone. The page avoids the copies by asking for the WebGL extension `WEBGL_provoking_vertex`. [METHODS.md](../METHODS.md) explains why they are made, in the lesson on `flat` varyings.
19. The opening view is a 23.1 MB download. <!-- @evidence[[results/motion.json#first_view.mb]] -->
   Flatøy is another 7.8 MB, <!-- @evidence[[results/build_region.json#flatoy_data_mb]] -->
   and a 2 km square elsewhere is 137 kB at the median and 772 kB at most. <!-- @evidence[[results/build_region.json#cell_kb.median]] --> <!-- @evidence[[results/build_region.json#cell_kb.largest]] -->
   At 960 × 540 pixels a frame in central Bergen takes 8 to 10 million triangles in about 800 to 1,000 draw calls, and one in Alver 1 to 5 million in 100 to 500, including the extra passes that draw the
   shadows and the reflections in the harbour. The page has four levels of detail and drops a level when frames take longer than
   27 ms. These figures are from the second highest level.
20. The 50 cm laser survey is detailed enough to show where the ground on Flatøy is bare rock, uneven or overgrown. The page draws rock and slopes from it, and on foot the visitor walks among grass, heather, bilberry, bracken and mossy stones. The grass is tall in summer, about half as high in spring, and withered in autumn and winter.
   Skøytedammen, a pond in the hills of Flatøy, is dammed today, and the survey shows it as one stretch of water of 2,300 m². In the winters of 1931, 1947 and 1984 the page shows it frozen, with skaters by day. In 1996 and today it is open water all winter.
   On Håøy a pennant in the colours of the flag flies from the pole. In summer three people rest beside it: a man on the stone and two young people in front of him, posed and dressed after a photograph from late summer 2019. They, the hikers, the skaters and the riders have bodies made from GNM, Google's statistical model of the human body.
21. The oil refinery at [Mongstad](https://austegard.com/fun-and-games/bergen/?at=mongstad) is drawn from Kartverket's 50 cm surface model of the place: red and white storage tanks with stairs and railings, distillation columns, chimneys, bridges that carry pipes, and a jetty with tankers. OpenStreetMap has the outlines of the tanks and the tallest chimneys, but almost none of the machinery, so nearly everything else is read off the surface model.
   There are 63 tanks, <!-- @evidence[[results/mongstad.json#counts.tanks]] --> 13 to 49 m across <!-- @evidence[[results/mongstad.json#tank_across_m]] --> with walls 11.7 to 22.0 m high, <!-- @evidence[[results/mongstad.json#tank_shell_m]] --> and 324 columns, chimneys, flare stacks and masts. <!-- @evidence[[results/mongstad.json#counts.tall]] --> The tallest is a flare stack of 130 m, where surplus gas is burnt. <!-- @evidence[[results/mongstad.json#tallest_m]] --> Between them stand 29 pipe bridges <!-- @evidence[[results/mongstad.json#counts.racks]] --> and 2,024 blocks of machinery. <!-- @evidence[[results/mongstad.json#counts.plant]] --> The 3 tankers lie where they lay when the survey was flown. <!-- @evidence[[results/mongstad.json#counts.ships]] -->
   In a view of the tanks from 45 m up, a frame takes 2.35 million triangles in 144 draw calls, and 0.84 million triangles and 17 calls of that are the refinery. It has not been tried on a phone.

   ![The refinery at Mongstad](results/gallery/mongstad.jpg)
22. The page draws the edges of the roads sharply within 256 m of the visitor, or 128 m on a phone. Beyond that they come from the pictures of the ground, which have one pixel per metre. Kerbs stand 15 cm above the road within about 90 m, or 60 m on a phone. Someone on foot or on a mountain bike goes up with the kerb, and the road bike stays on the road.

   Each road starts as its line in OpenStreetMap, with a width worked out from its type and its number of lanes. Where the national road database NVDB has a surveyed kerb along the road, that side of the road is moved to the kerb. NVDB has 389 km of surveyed kerb on the land the page shows. <!-- @evidence[[results/kerbs.json#surveyed_on_page_km]] -->
   The page draws 597 km of kerb, <!-- @evidence[[results/kerbs.json#kerb_km]] --> and 282 km of it lies on a surveyed one. <!-- @evidence[[results/kerbs.json#kerb_on_survey_km]] --> The rest is inferred: a street gets a kerb where OpenStreetMap gives it a sidewalk or a footpath runs right beside it. All roads together have 6,540 km of edge. <!-- @evidence[[results/kerbs.json#edge_km]] -->

   Of 82,373 points on NVDB's kerbs beside a street, <!-- @evidence[[results/kerbs.json#kerb_points_checked]] --> 86% lie within 10 cm of the edge the page draws. <!-- @evidence[[results/kerbs.json#new_edge.within_10_cm]] --> With the lines and widths of OpenStreetMap alone it would be 9%. <!-- @evidence[[results/kerbs.json#old_edge.within_10_cm]] -->
   10% are more than 1 m from the drawn edge; <!-- @evidence[[results/kerbs.json#new_edge.within_100_cm]] --> which kerbs those are was not looked into. Nor was the accuracy of NVDB's kerbs checked.

   ![A street in the centre, with the road edge from OpenStreetMap alone on the left and moved to the surveyed kerb on the right](results/gallery/kerbs.jpg)

These parts are not based on any measurement:

- The windows and doors away from Bryggen and the eight landmark buildings, the timing and number of buses, the people, the moving cars and the sailing boats.
- The ships. *Statsraad Lehmkuhl* lies at its mapped berth, but which way its bow points is a guess. The two cruise ships
  resemble no particular vessel.
- On Sotra Bridge and Askøy Bridge, the two suspension bridges west of the centre, whose decks, towers and cables are measured on the survey: how far apart the columns and the lamp posts stand, and how the towers of Askøy Bridge look below the road. The western end of Sotra Bridge and the northern end of Askøy Bridge stand on the land drawn for distant hills, which has one height for every 100 m. The road there therefore stands too high above the ground in places and runs into the hillside in others.
- At the refinery at Mongstad: the stairs, ladders and railings, the machinery inside the steel frames, most colours, the lamps on the columns, and everything about the tankers except their size and place. Which tanks are red, rusty or white was judged by eye from an aerial photograph on [Equinor's page about the refinery](https://www.equinor.com/energy/mongstad).
- That every kerb is 15 cm high. It is the most common of the heights recorded in NVDB, but kerbs of 10, 13 and 20 cm are recorded there too. Also the kerbs that are inferred from a sidewalk or footpath (finding 22), and the width of every road without a surveyed kerb, which follows from its type and its number of lanes.
- The bus colours, orange and light grey, which were not checked against a source.
- Nearly every wall and roof colour away from central Bergen. The exceptions are the 145 buildings at Flatøy in finding 2 and the few that have a colour on the map.
- The colours of the containers, wagons and coaches, and the train that comes and goes, with its timetable.
- The bus trips' timing. At the speed setting 1× the bus drives at the speed limit, slows for bends and stops only at terminals. A trip starts at 4×.
- In the earlier years of Flatøy (finding 16): the look of the buildings that are gone, which can also be 10 to 20 m from their real place, the barns added by guess, the shapes of the hangars at the seaplane station, the rowing boats along the shore, and the ground where the main road, the quays and the pump works are now.
- On the shore of Flatøy: the crags, cracks and lichen on the rock, and which small bays have loose stones.
- Among the boats of finding 17: which steamer sailed which round in 1931, how often all of them come, the marks on their funnels, the look of *Fjordbussen*, the shape of the oldest quays, and how often *Nordnorge* passes and her course beyond the place where she was photographed. The full list is in [`results/boats.md`](results/boats.md).
- The insides of the funicular cars, the cable car and the buses, and the hall of the lower funicular station. The real funicular
  cars have a stepped floor, large windows and a glass roof, and so do these. The seats, colours and fittings are made up.
- The groomed runs on Ulriken and Fløyen, which are not copied from real ones. A program chose where they go, using the survey and the map. The snow, the ramps for jumping, the grip and the glide are made up too, and so are the skier, the snowboarder, the cyclists and the helicopter.
- In the two race courses, the other riders with their jerseys, the spectators, the barriers, and the arches over the road at the start, the finish and the climbs. Where the crowd is thick or thin is a guess.
- The state of the roads in winter. All of them are drawn as cleared of snow.
- Most of the street lamps. OpenStreetMap has 314 in the centre of Bergen. The page adds others along streets and paths, for a
  total of 1,715 there and 511 at Flatøy. <!-- @evidence[[results/motion.json#street_lamps.bergen.standing]] --> <!-- @evidence[[results/motion.json#street_lamps.flatoy.standing]] -->
- The type of a single tree. Satellite images and a forest map tell what grows in squares of 10 to 16 m, and in the centre of Bergen one in eight of the tall trees on the hillsides that do not look evergreen is made so at random. Method has the rules.
- The hikers on Håøy, and the faces of everyone there. The three resting at the top follow a photograph (finding 20), but their faces are the body model's own. Whether a pennant always flies from the pole was not checked.
- Every single plant and loose stone on Flatøy. The survey says where the ground is overgrown, not with what.
- At Skøytedammen: the depth, the look of the dam, the number of skaters, and the lower water in 1931 and 1947, when the maps show a bog and the page has no dam. By local account the pond froze with some regularity until the 1990s. The page simplifies that to ice in every winter up to 1984 and none from 1996 on, as a comment on global warming.
- The exact spot of the Christmas tree, which appears in winter on Torgallmenningen, the main square. The city of Bergen does put a
  Christmas tree on that square.

## Method

The scripts in `pipeline/` build the page's `data/` folder. They write into a checkout of `oaustegard.github.io`,
which they look for in the folder named by the environment variable `EXPERIMENTS_SPOKES_ROOT`. They need Python with numpy, scipy, shapely, rasterio, OpenCV, numba,
pyproj, pydelatin, networkx and osmium. A single run from an empty folder has not been tested. For the centre, the scripts run in the order of
the table.

| Script | Does |
|---|---|
| `fetch.py`, then `photos.py photos.txt` | download the survey, map, bus routes and satellite tiles, then the two photographs |
| `land.py`, `terrain.py`, `roofs.py` | coastline, ground mesh, roofs and walls |
| `sentinel.py`, `ground.py` | satellite colours for the ground outside the centre, and a map of paving, roads and lawns inside it |
| `objects.py` | trees, parked cars and moored boats that stand out in the survey; at Flatøy it calls `woods.py`, which tells evergreen trees from leafy ones |
| `colours.py pose_floyen_c.npy ../raw/photos/floyen_c_hd.jpg`, `facades.py` | building colours from the Fløyen photograph, whose fitted camera is stored in the `.npy` file; gables from the Bryggen photograph |
| `routes.py`, `export.py`, `lanes.py` | tracks for everything that moves, the packed files, and the boat lanes |
| `report.py` | the counts for the centre and Flatøy that are quoted above |

The data for Flatøy, in `data/flatoy/`, comes from the same scripts run with `AREA=flatoy` in the environment. Two more scripts
join them: `osm_api.py` fetches the map from the OpenStreetMap API, and `spans.py` measures the decks, towers, cables and pontoons of
the three bridges in the survey. The order is `fetch`, `osm_api`, `sentinel`, `land`, `spans`, `terrain`, `roofs`, `ground`, `objects`,
`routes`, `export`, `report`.
After them, `rough.py` makes the pictures of slopes, rock and undergrowth, and `pond.py` the ground around Skøytedammen. `people.py` makes the bodies in `data/bodies/` and needs the GNM weights, which [`rider-bodies`](https://github.com/oaustegard/experiments/tree/main/rider-bodies) says how to get.

The data for the rest of the land, in `data/region/`, needs `AREA=region` and the finished files of the other two areas. `osm_pbf.py` reads a
downloaded extract of OpenStreetMap. The scripts run in this order, once for each argument:

1. `region.py`
2. `osm_pbf.py`
3. `cells.py features`
4. `buses.py` with `fetch` and `lanes`
5. `low.py patch`, `grade.py`, then `low.py`
6. `trim.py`
7. `cells.py` with `build`, `paint` and `pack`
8. `extras.py` with `wide`, `homes`, `roads`, `index` and `report`
9. `rail.py` with `build` and `ground`
10. `buses.py` with `trips` and `table`
11. `pistes.py`
12. `tops.py`
13. `underpass.py`, with `AREA=flatoy`
14. `uci.py`, without `AREA`
15. `mend.py`
16. `wideroe.py`, with `AREA=flatoy`
17. `quays.py`, `drives.py`, `past.py`, then `past_sources.py`, with `AREA=flatoy`
18. `species.py flatoy DATA`, `species.py centre DATA` and `species.py region DATA`, where `DATA` is the page's data folder, `fun-and-games/bergen/data` in the `oaustegard.github.io` repository. They set which evergreens are spruces and which are pines, in today's trees and in the files for earlier years that `past.py` writes
19. `landing.py PAGE`, where `PAGE` is the page's folder. It paints the last metres of road between the deck of Nordhordlandsbrua and the E39 on Flatøy, today and in 1996
20. `lanes.mjs PAGE write`, run with Node. It joins the lines of `extras.py roads` into lanes for the region's cars, and gives Flatøy's roads the two roundabouts in Knarvik and the road between them. Run it again after every `extras.py roads`. The short carriageways it adds are in `links.json`; `links.py` fetches them from OpenStreetMap, and only needs another run when the roads change
21. `nvdb.py PAGE NVDB.pkl` and `heights.py PAGE NVDB.pkl write`. The first fetches road heights from NVDB, the national road database, and writes them to `NVDB.pkl`. The second corrects twelve places, listed in `heights.json`, where the survey is older than the road or has a hole in it. It gives the roads there the heights from NVDB, and fits the ground, the bridge decks and the bus trips to them. Run it again only after `cells.py`, `extras.py roads`, `buses.py trips` and `lanes.mjs PAGE write` have made their files again: a second run on the same files changes the ground beside three of the roads by up to 2 m
22. `crossings.py PAGE NVDB.pkl write`. It measures Sotra Bridge and Askøy Bridge on the survey, writes `data/region/crossings.json`, from which the page draws them, and puts the cars' lines on their decks. Run it after every run of step 21
23. `mongstad.py write`, with `AREA=region`. It measures the refinery, writes `data/region/mongstad.json`, from which `js/refinery.js` draws it, and removes from the squares there the false trees and the houses that stood for tanks and tall steelwork. It also turns the yards of the refinery from asphalt to gravel and adds the lamp posts that the survey shows. The script cannot find the lines of the pipe bridges, the walls around the tanks, the outline of the jetty or the ships by itself; these were traced by hand on a picture of the survey, in `pipeline/mongstad.json`. Run it after every run of step 7 or 8. A second run on the same squares changes nothing

`ways.py` can run at any time, and once covers the centre, Flatøy and the region. It fetches the middle lines and widths of all roads and footpaths from OpenStreetMap, from which the page draws sharp road edges near the camera (see Roads).

`kerbs.py` runs after `ways.py` and after every run of step 7, because it reads the page's own lines, ground pictures and trees: `fetch` gets the kerbs, lowered kerbs, traffic islands and crosswalks from NVDB, `build` works out the outlines of the roads, `publish` puts them on the page with the list of lamp posts and trees that have to stand clear of a road, and `report` writes `results/kerbs.json`.

`low.py` finds the underpasses. `mend.py` finds the places in the two detailed squares where the drawn ground leaves the level of a road, and makes the ground there again. Steps 13, 15 and 16 change the files of the centre and Flatøy, so run them again when either is rebuilt. Step 17 draws the drives and paths of Flatøy and makes its earlier years from the finished files, so it comes after them. Step 18 sets the species by the rule under Trees below. It needs no `AREA`, and it needs `trees.bin.gz` as `export` writes it. After a change to the Flatøy files, run `export`, steps 13 and 15 to 17, and `species.py flatoy`, in that order. After a change to the centre, run `export`, steps 13 and 15, and `species.py centre`. After `cells.py build` and `cells.py pack`, run `species.py region`; `cells.py anew` leaves the trees as they are.

When only the roads or the underpasses have changed, `cells.py anew` makes the ground of the squares again
and leaves everything else in them as it is, and `extras.py roads`, `lanes.mjs PAGE write` and `buses.py level` set the cars and buses on the new heights. `mend.py` does all of this for the two detailed squares.

The text at the top of each of these scripts says what it does and what its arguments mean.

- **Ground and roofs.** Kartverket, the national mapping authority, publishes a terrain model (bare ground) and a surface model
  (with buildings and trees). In the centre of Bergen, and in an equally large square around Flatøy, the page uses
  roofs at 25 cm resolution and the ground at 50 cm. Elsewhere it uses the 1 m models, and for the distant hills 20 m data. A 1 m model flattens church spires, so outside
  the two squares 58 of the 72 churches have 25 cm roofs. <!-- @evidence[[results/build_region.json#churches_from_25_cm]] --> <!-- @evidence[[results/build_region.json#churches]] --> Each roof is a simplified mesh of the surface points inside an OpenStreetMap footprint.
- **Roads.** `grade.py` gives the whole road network one smooth height profile that is level across each carriageway. The drawn ground, the cars and the buses all use it, and the ground's mesh has vertices along both edges of every road, so
  that wheels and road meet. Service roads are levelled only where the survey is bumpy. On the four bus trips the bus is more than 25 cm below the drawn road at 42 of 19,782 places checked, <!-- @evidence[[results/roads.json#in_all.bus_sunk25_of_n]] -->
  mostly at bridge ends and beside rock. The page's pictures of the ground have one pixel per metre, so near the camera it draws the edges of roads and footpaths from their mapped middle lines and widths instead. `buses.py lanes` works out the lane each bus drives in, and no tree or lamp post is placed there. In winter the snow stops at the edge of the carriageway.
- **Underpasses.** The terrain model shows only the upper road where one road passes under another, so by itself it makes the two roads cross at one level. `underpass.py` opens the ground at the three places around Flatøy where a road for cars goes
  under another. The 25 cm surface model shows the upper road and the lower road at both mouths, and the floor between the mouths is drawn straight. The opening under the E39 at Flatøyvegen has
  4.3 m of headroom. <!-- @evidence[[results/underpasses.json#466694883.clearance_m]] --> The map has four overlapping bridges, one for each lane, where the main road E39 crosses road 564 at Flatøy. The same script draws them as the single 20.3 m wide deck <!-- @evidence[[results/underpasses.json#E39 over the 564.deck_width_m]] -->
  that the survey shows.
  `low.py` looks for the others. It takes every road and path that the map marks as going under something, and opens the ones where the survey shows a step down at both ends. The ground on top stays whole. A slot is cut in it at each mouth, and the page
  hangs a floor, walls and a ceiling below it (`js/low.js`). It opens 140 passages, 31 of them for cars, <!-- @evidence[[results/low.json#opened]] --> <!-- @evidence[[results/low.json#opened_car]] --> with a median headroom of 2.7 m. <!-- @evidence[[results/low.json#headroom_m]] -->
  The headroom is an estimate, since the survey does not see the ceiling. At 18 places the terrain model leaves out the bridge on top, and the surface model fills it in. Passages longer than 130 m stay closed, and so do those where the survey shows no step, which are mostly under buildings.
- **Trees.** 44,000 crowns in Bergen and 38,000 at Flatøy were found where the surface model stands above the terrain outside
  buildings. In Bergen, a tree is drawn as an evergreen if it is taller than 6 m, stands more than 45 m above the sea, and is dark in the
  near infrared in a satellite image, as conifers are. One in eight of the other tall trees that high up is made evergreen at random,
  to mix the woods. At Flatøy whether a tree is evergreen comes from six Sentinel-2 satellite images taken in March and April, 2019 to 2025, when leafy trees
  are bare: a tree found in the survey is evergreen if its place is green in those images. Everywhere, an evergreen is drawn
  as a spruce if it is over 8 m tall in one of the places that are greenest in those early-spring images, if SR16, the [forest map](https://www.nibio.no/tema/skog/kart-over-skogressurser/skogressurskart-sr16) of the Norwegian Institute of Bioeconomy Research (NIBIO), has spruce as the main species there, or if it stands on Austegarden, a farm on Flatøy. The others are drawn as pines, low and crooked as on this coast. The height rule is an assumption. The centre of Bergen has 4,543 spruces and 12,349 pines. <!-- @evidence[[results/species.json#centre.spruce]] --> <!-- @evidence[[results/species.json#centre.pine]] --> Today's Flatøy has 17,998 leafy trees, 3,980 spruces and 16,355 pines. <!-- @evidence[[results/build_flatoy.json#trees.leafy]] --> <!-- @evidence[[results/build_flatoy.json#trees.spruce]] --> <!-- @evidence[[results/build_flatoy.json#trees.pine]] -->
  The spruces at Austegarden were planted as Christmas trees in the 1990s, by local account. They are left out of 1931, 1947 and 1984, and are 1.2 to 2.2 m tall in 1996, which is a guess. In 1931 and 1947 the other spruces are drawn as pines, on the assumption that spruce, which does not grow wild on this coast, was planted there later.
  In the 2 km squares that cover the rest of the land there is at most one tree in each square of 6.25 by 6.25 m, and the same early-spring images decide whether it is evergreen. They hold 1,222,909 spruces and 2,318,690 pines. <!-- @evidence[[results/species.json#squares.spruce]] --> <!-- @evidence[[results/species.json#squares.pine]] --> One satellite pixel is 10 m wide, so single trees in mixed woods can be wrong. For about 5,100 trees that are clearly green or clearly bare in a Google Maps aerial picture
  from the leafless season, evergreen or leafy agrees in 80% of cases. <!-- @evidence[[results/flatoy_trees.json#agree_now_percent]] --> The rule was tuned on that picture, so this is not an independent test. All leafy trees lose their leaves in winter.
- **Colours away from the centre.** The ground takes its colours from a Sentinel-2 image of May 2025 and from the map's roads, fields and woods. Walls and roofs
  get a colour from the map where it has one. The others get a common house colour drawn at random. Close to the centre, some have a colour from the photograph taken from Fløyen.
  For the 145 buildings of finding 2, `wideroe.py` takes the colours from [aerial photographs of 1996](https://www.nb.no/items/URN:NBN:no-nb_digifoto_AE0100049716_1376) by Fjellanger Widerøe, which it downloads from the National Library of Norway. Each photograph's camera was fitted to the survey, as for the one from Fløyen. A point on a sunlit wall and one on the roof of each building were then picked by eye. The points and the photographs' file numbers are in `pipeline/wideroe.json`.
  The colours are corrected so that the 40 white walls in the photographs come out white. <!-- @evidence[[results/flatoy_colours.json#white_walls]] --> Roofs are also darkened and made less pale by an amount chosen by eye, until the page looked like the photographs. Buildings that are outside the photographs, hidden in them, or newer than they are keep the colour they had.
- **Earlier years.** `pipeline/past.json` is a table, partly made by program and then checked and corrected by eye, of what stood in each year of finding 16. The counts in that finding are in `results/past.json`. `past.py` turns the table into the changes that the page makes to today's Flatøy: which buildings to leave out and which to add, and that year's ground, roads, woods, bridges and boats.
  - *1984 and 1996.* `past_sources.py` finds each building in the register and dates it by its serial number. The highest number seen in the photographs of June 1996 is about 12,501,000, and buildings with numbers from 19 million on are missing from them. That gives the same answer as the table for 1,229 of the 1,309 buildings that were found in the register. <!-- @evidence[[results/past.json#rule_agrees]] --> The other 12 of the 1,321 are not in it. Where the two differ, for 80 buildings, the table goes by the photographs, the map of 1984 or the plot number. <!-- @evidence[[results/past.json#rule_differs]] --> A search of that map for house symbols gave 57 places without a house in the page. 14 of them turned out to be lettering, 3 belong to a house close by, 1 is a barn described below, and the other 39 were put back as plain houses.
  - *1931 and 1947.* The map is a 1:25,000 sheet surveyed from 1926 to 1931, with a revision from 1947, in Kartverket's [collection of historical maps](https://www.kartverket.no/om-kartverket/historie/historiske-kart). Laid over today's map, its shoreline is off by 2.8 m at the median. A house on it was taken to be the nearest dwelling from before 1983 within 26 m, or one that is gone if there is none.
  - *Roads, woods and ground.* For 1931 and 1947 the woods and the larger roads come from the 1:25,000 map. By local account every farm on Flatøy also had a gravel road, which the map mostly leaves out or shows as a footpath. `past.py` widens a footpath that ends at a farm, and leads the other farms to the nearest road over the gentlest ground, so where those roads run is a guess. The survey shows today's hillside where an old road is gone, so the program makes each such road level from side to side: it cuts into the upper side and builds up the lower one. Where a building, the shore or the wall at the barn is in the way, a few metres stay tilted. For 1984 the main road and the woods come from a 1:50,000 map that was checked in the field that year. The local road behind the pump works and the road up to Østergården in 1984 are drawn after that map too. The other roads of 1984, and all roads of 1996, are those of today that lead to a house that stood, and the woods of 1996 are today's. Ways to homes that no road reaches are described under *Drives and paths*. By local account all roads in 1984 were gravel, except the main road and parts of the west side. The outline of that paved part is a guess. In 1996 only the tracks around the barn at Østergården are gravel, as on a photograph of that June. Under the later main road, quays and pump works the old ground is a smooth surface stretched between the ground on both sides, and it slopes down where it meets the sea. The building dates of the road underpasses are not known, so those that fit the roads of 1984 are in that year too.
  - *Drives and paths.* `drives.py` finds the homes on Flatøy that stand more than 6 m from a road in OpenStreetMap that joins the rest, and leads each to the nearest road over the easiest ground. It favours the footpaths and tracks on Kartverket's topographic map and in OpenStreetMap, so most cabins get the path that leads to them today. Where neither map shows a way, as for many short drives, the line is a guess. `past.py` does the same for each earlier year and favours today's roads, then today's paths and the footpaths on the old maps. The new ways are 2.4 m wide and drawn as gravel. In 1931 and 1947 many of them follow today's routes, for want of an older source. `check_drives.py` measures the distances again from the files that the page downloads.
  - *Around the square.* In 22 of the neighbouring squares of 2 km the houses follow the year too. <!-- @evidence[[results/past.json#squares_around]] --> There a program used the plot numbers without a check by eye, and counted 371 houses with late serial numbers as standing in 1984, <!-- @evidence[[results/past.json#plot_rule.put_back_around]] --> while the roads, ground and trees there are always today's, except that spruces are drawn as pines in 1931 and 1947.
  - *Boats and quays.* `js/ferries.js` has the ships, their routes and their timetables, and `quays.py` the outlines of today's quays, traced from Kartverket's topographic map. All the boats of a year share one clock, and their departures were chosen by a search that kept their hulls apart. The buses of 1984 and 1996 have the colours of the local company, Bergen-Nordhordland Rutelag.
  - *Houses and sheds drawn by hand.* `js/farmhouse.js` has a white farmhouse on Flatøy, drawn after a recent photograph and one from 1996. The old map has the name of the farm printed over its place, which hides whether a house stood there. It is in 1931 and 1947 because it was built in the 1920s by local account. The low extension at its back was added in about 1969, also by local account. In 1931 and 1947 a red shed for wood, tools and the outhouse stands east of the house instead. Its size, doors and exact place are guesses. Two of its neighbours are placed by the same account: the white house beside the road is from the early 1970s and so is in neither year, and the red house to the east is older than the farmhouse and is in both. The map of 1947 does draw a house beside that road, which the page takes to be the older one on the other side of it. `js/shore.js` has the steps and the three boathouses at the east quay.
  - *The barn at Østergården.* `js/barn.js` has a barn on a farm in the east of Flatøy. It is in all four earlier years. By local account it was torn down a couple of years ago, and it is not in today's view. Its size is from SEFRAK, the national register of old buildings, and the look of its front and its place are from a [photograph of June 1996](https://www.nb.no/items/URN:NBN:no-nb_digifoto_AE0100049716_1361). The loft doors, the back and the wing with a roof of sheet iron follow recent photographs from the ground. By local account the wing was always there, so it is in all four years. The loft and its roof reach across the farm road and rest on a stone wall on the other side, level with a yard on the hillside. By local account the road passed under the loft in 1984, between the barn and a cliff face with that wall built up around it. The road is gravel in 1931, 1947 and 1984. The wall was probably there by 1931. Where the rock ends and the wall begins is a guess.
  - *The shore.* `js/rocks.js` lays a strip of rough rock along the shore of Flatøy, on the heights of the laser survey, and leaves out quays and paved edges. The colours, the dark band at the tide line and the height of the bare rock follow photographs of the shore from June 1996, such as [this one](https://www.nb.no/items/URN:NBN:no-nb_digifoto_AE0100049716_1325). By local account the quays were built of stone and mortar, and they are drawn that way.
  - *Rides.* A ride that starts where the visitor stands stays in the chosen year, and a ride on a boat of an earlier year goes to that year. The tour of Flatøy through the years shows the year of each stop. Every other ride and tour, and places that were built later, such as Nordhordlandsbrua, take the visitor back to today.
- **Landmarks.** These are modelled one by one in `js/landmarks.js` and `js/bridges.js`: Rosenkrantz Tower, Håkonshallen,
  Mariakirken, the cathedral, Korskirken, Nykirken, Johanneskirken, Kjøttbasaren, six statues and monuments, the fish market stalls,
  the three bridges at Flatøy, and Alversundbrua. Plans, wall lines and heights come from the survey where it shows them. Windows, spires, carvings and
  colours follow published photographs and descriptions, simplified.
- **Flags.** Håøy flies a pennant (*vimpel*), which stays up day and night, as is the custom on mountain tops and at cabins. The flags on the ships follow the Norwegian flag times: up at 08:00, or 09:00 from November to
  February, and down at sunset, by 21:00 at the latest. In midwinter, when the sun rises after 09:00, they go up at sunrise.
- **Rough ground.** `pipeline/rough.py` reads the 50 cm survey of Flatøy and writes two pictures: the slope of the ground and the bare rock at 1 m, and how uneven and overgrown it is at 2 m. The page shades the ground with them. Within about 45 m of the visitor, `js/scrub.js` plants grass, heather, bilberry, bracken and mossy stones where they say the ground is wild, and
  shorter grass on open land. Lawns within 11 m of a house stay mown. Grass is at full height in summer, about half of it in spring, and withered in autumn and winter. The kinds of plants and the look of the ground follow photographs from Flatøy that are not on the page. The survey is from today, and the earlier years use the same pictures.
- **Skøytedammen.** `pipeline/pond.py` takes the outline of the pond from the survey, where it is one stretch of water of 2,300 m². By local account it has been dammed since the 1960s at the latest and froze over with some regularity until the 1990s. The maps of 1931 and 1947 show a bog there. The page (`js/pond.js`) has no dam in those two years. In winter it is frozen, with skaters
  on it by day, up to and including 1984. In 1996 and today it is open water all winter.
- **People on Flatøy.** The hikers on Håøy, the skaters and the riders of bikes, skis and snowboards have bodies from [GNM](https://github.com/google/GNM), Google's statistical model of the human body. `pipeline/people.py` poses, dresses and shrinks the hikers and skaters, and ties each to 15 bones; `js/folk.js` moves them. The riders come from [`rider-bodies`](https://github.com/oaustegard/experiments/tree/main/rider-bodies).
  In summer, by day, three people rest at the top of Håøy, after a photograph from late summer 2019. Their poses and clothes follow the picture, and their faces are the model's own.
- **Tours.** The text at each of the 65 stops was written from published sources, mostly encyclopedias, museums, the city archive and
  the owners of the buildings ([list](results/tour-sources.md)). Where they disagree or only repeat a tradition, the text says so.
- **Movement.** The city's buses follow 22 route patterns of Skyss, the local bus operator, from Entur, the national journey planner. <!-- @evidence[[results/build.json#bus_routes]] -->
  The funicular and cable car follow their mapped tracks at surveyed heights. The boats follow least-cost paths across the
  harbour, with a higher cost near land, piers and berthed ships. All of these follow one clock, so the page can be
  set to any moment and checked. Cars do not: each one is simulated from frame to frame, keeps its distance, gives way to cyclists, and is added or removed only out of the visitor's sight. A bus or tram at the end of its line also waits until it is out of sight before it goes.
  On board a funicular car, the cable car or a bus, the page hides that vehicle's outside and draws
  its inside (`js/inside.js`).
- **Skiing and cycling.** The Bike menu, which is called Ski in winter, starts a run from where the visitor is, from a named top, down one of the three laid-out runs, or on one of the two race courses. Winter has Telemark skis and a snowboard, and the other seasons have a mountain bike and a road bike.
  Skis, the snowboard and the mountain bike can start on the tops. The runs on Ulriken and Fløyen are for skis and the snowboard, and the path down Håøy also takes the mountain bike. The road bike starts on the road nearest to the visitor, if there is one within 1.5 km, and a double tap or double click on a spot in the view moves it to the road nearest there.
  The speed setting for walking and flying also works on the road bike. It makes time pass faster for the bike and leaves its physics as they are. The race courses are always ridden at real speed, and so are the mountain bike, the skis and the snowboard.
  The road bike reads where the roads are from the outlines near the camera, and beyond them from the pictures of the ground. It learns from the map which bridges carry a road. At the edge of the road it slides along the kerb instead of crossing it, and in a bend it follows the road by itself unless the visitor steers.
  A and D steer, W is for speed and S brakes. Holding Space and letting go jumps, and R goes back to a laid-out run or, elsewhere, to the place where the visitor set off. On a touch screen the stick steers and a button jumps. The rider moves as a single point with weight, friction, air drag and limited grip,
  computed 120 times a second. On the flat and uphill, W pushes or pedals. Hitting a tree or a wall, landing badly or going into the water means a fall, after which the visitor gets up and goes on, from the shore if the fall was into water.
- **Laid-out runs.** For Ulriken and Fløyen, `pipeline/pistes.py` searches a 3 m grid of the survey for the cheapest way down. Steep ground, side slopes, rough ground and
  trees cost extra, and the search may not cross buildings, water or the open track of the funicular. The page (`js/downhill.js`) lays a groomed band of
  snow with a few ramps along that line. The band is smoothed along its length, tilts sideways by at most 14%, and is cut into the hillside on one side and built up on the other.
  Trees and street lamps that stand on it are not drawn. Starting one of these two sets the light to a sunny afternoon in March with
  snow down to the sea, and the page goes back to the previous hour, season and weather afterwards. The finish shows the time, the top speed and the falls. On Håøy the ground is as surveyed, without the trees that stand on the footpath.
- **Race courses.** The two courses of finding 13 are ridden on the road bike, from the start or from a few named places along the way, and R goes back to where the ride began. If the page shows winter, it changes to summer. `pipeline/uci.py` takes the traces of the [road race](https://www.cyclingstage.com/world-championships-2017-bergen/route-road-race-wc-2017/) and the [time trial](https://www.cyclingstage.com/world-championships-2017-bergen/route-itt-wc-2017/) from cyclingstage.com, finds the streets of OpenStreetMap that they follow, and moves the line to the middle of the road as the page draws it. Its output is these street lines; the traces themselves are not copied, since their terms of use are not known. Heights come from the survey. Both courses go through the road tunnels Sydnestunnelen and Haukelandtunnelen, where the height is a straight line between the mouths.
  `js/race.js` steers the bike round the bends and brakes for them unless the visitor steers. In the road race the visitor rides with a bunch of 15 others, or 9 on a phone. The bunch slows down for a visitor who falls behind, and close behind another rider the air drag is up to a third lower. In the time trial there are four others, spread along the road. Where the drawn ground is more than 25 cm off the level of the road, the page lays a strip of road over it.
  A visitor who rides from the start gets a comparison with 2017 at the finish: Tom Dumoulin's winning time in the time trial, 44:41, and for the road race the 27:40 that one lap takes at the average speed of its winner, Peter Sagan.
- **Tops.** `pipeline/tops.py` takes the named peaks on the map that are the highest within 1.3 km and have at least 90 m of slope below them, and the seven mountains of Bergen [as the city lists them](https://www.bergen.kommune.no/omkommunen/fakta-om-bergen/kuriosa/bergens-fjell-hvor-hoye-er-de).
  The visitor starts facing the steepest way down that has no cliff or house close by.
- **Detail near the visitor.** The land is divided into squares 2 km on a side, which are fetched as the visitor comes near and dropped behind them. On a phone, a square's picture of the ground has a quarter of the pixels until the visitor is within 350 m.
  The centre of Bergen and Flatøy are each fetched as one large block. A phone keeps a block in memory within about 4 km of the centre or 5.5 km of Flatøy. Further away, and while a block is being fetched again, the coarse land that is also used for distant hills stands in its place.
  On a bus trip a phone fetches only the squares beside the road ahead: within 1,500 m of it at up to twice the real speed, 1,000 m at four times and 700 m at eight times. At eight times the speed the pictures of the ground have a quarter of the pixels, so the edges of the road look coarser. No squares are fetched for the parts of a tunnel more than 300 m from both ends,
  and the centre is dropped from memory as soon as the bus is that far into Fløyfjelltunnelen.
- **Crashes.** A browser that runs out of memory closes a page without telling it. So the page writes down every two seconds where it is and how much it has loaded, and marks the note when the visitor closes the page or puts it in the background. If the next visit finds a note without that mark, the page
  starts on a phone at the lowest level of detail, until it is reloaded, and says that it closed by itself last time. With `log=1` in the address it also sends the note with the page's log, which `scripts/gpu_bridge.py logs` in `oaustegard/claude-workspace` reads (`js/trace.js`).
- **Weather.** The page asks MET Norway's forecast service for the weather at Flatøy and picks fair, overcast, rain or snow from it. The answer is kept
  for as long as the service says it is good for, usually half an hour. Snow also changes the season to winter. When the service cannot be reached, the page opens in fair weather.
- **Rendering.** three.js with custom WebGL 2 shaders: a computed sky for any date and hour, three nested shadow maps, and a
  mirrored view of the city for the harbour's reflections.
- **Road edges and kerbs.** `kerbs.py` joins all roads of a square kilometre into one outline and marks where it has a kerb and where the kerb is level with the road, at a crosswalk or the end of a footpath. The page draws the outlines near the camera into a texture that holds the distance to the nearest edge, so the edge is sharp at any zoom. For the kerbs within about 90 m, or 60 m on a phone, it adds strips of ground that rise 15 cm and slope back down behind the kerb (`js/strips.js`, and `raised.js` in the folder shared with `moco`).
  Whoever walks or rides there goes up with the ground, and so do the parked cars. In the earlier years of Flatøy the page leaves the outlines out. `node pipeline/kerb_check.mjs` builds the strips outside the browser and measures what a wheel or a foot meets. On the road, 30 cm from a kerb, the ground should not be lifted, and it is at 0.15% of the places tried. <!-- @evidence[[results/kerb-strips.json#road_lifted]] --> On the pavement, 40 cm behind the kerb, it is lifted 14 cm on average. <!-- @evidence[[results/kerb-strips.json#behind_mean_m]] -->
- **Road heights.** The survey of the ground is older than some roads, and has holes where a road crosses a stream or another road. `heights.py` takes the height from NVDB only at the places listed in `heights.json`. NVDB is the worse source in most other places where the two differ by a metre or more: the surveyed ground is level from kerb to kerb there, and NVDB is rougher along the road and has some false peaks. It also has a step of 10 m in the middle of Askøy Bridge.
- **Checks.** `pipeline/check_page.cjs` runs the page and counts the vehicles that appear or vanish in view, and `pipeline/check_fleet.mjs` does the same for the cars alone. `lanes.mjs PAGE check` looks for lanes in the region that stop beside one that goes on. It also counts places where a lane is too steep to be real. `pipeline/check_motion.js` steps the clock and measures clearances, and `pipeline/check_walk.js` walks into a house
  front, a quay edge and a lake shore, where the walker should stop. `pipeline/check_lamps.js` counts the lamps and confirms that none stands in a roadway. `pipeline/check_roads.js` drives the four bus trips, looks for trees and lamps in the lane,
  and measures how far the wheels are from the drawn road. `pipeline/check_runs.js` sends the program of finding 10 down every laid-out run on skis and a snowboard, and down Håøy also on the mountain bike, measures what stands on or over each run, and tries the start on every top. `pipeline/check_road_bike.js` does the rides of finding 12, `pipeline/check_race.js` those of finding 13, `pipeline/check_years.js` checks that every year of finding 16 loads, that trees and riders stand on the ground, and that rides and places from later years show Flatøy of today again, `pipeline/check_boats.js` does the measurements and the rides of finding 17, and `pipeline/check_underpasses.js` rides through and over the three underpasses at Flatøy that `underpass.py` opens. `pipeline/check_routes.mjs`, which runs in Node, looks at the lanes that `js/routes.js` joins from the road lines at Flatøy: no U-turns or jumps, oncoming traffic on the left, and a way through past the ends of Nordhordlandsbrua and Hagelsundbrua in both directions. `pipeline/check_low.js` and `pipeline/check_low_ride.js` do the walks and rides of finding 14, and `pipeline/bumps.py` measures the humps of finding 15. To use one of these scripts,
  paste it into the page's browser console between `await (async () => {` and `})()`. Screenshots of every viewpoint, ride
  and tour stop were looked at, along with the four seasons, rain and night.

Sources and licences are in [`data/LICENSE.md`](https://github.com/oaustegard/oaustegard.github.io/blob/main/fun-and-games/bergen/data/LICENSE.md).

## Log

- 2026-12-22: built and published.
- 2026-12-22: added share links, speeds, tours, seasons for the trees, the Christmas tree, modelled landmarks, and Flatøy with its bridges.
  Moved street lamps out of the roadway. Fixed a nearly blank page when opened at night or in rain.
- 2026-12-22: built the insides of the funicular cars, the cable car and the buses, and the lower funicular station.
- 2026-12-22: corrected the tree types at Flatøy, and built the top of Håøy with its flagpole, a flag that follows the flag times, and people.
- 2026-12-22: moved the page to austegard.com. Added the land from Bergen to Mongstad with all of Alver, snow, the weather of the moment, the railway yard, a tour of Alver,
  and four bus trips.
- 2026-12-22: added the runs down Ulriken, Fløyen and Håøy.
- 2026-12-23: levelled the roads and cleared trees and lamps from the bus lanes, and kept the roads free of snow in winter. Added skiing and cycling from anywhere, flights to 65 tops, and the mountains south and
  west of the centre. Made the way down Håøy an unprepared path to the sea. Cut the memory the page takes on phones.
- 2026-12-23: made the road bike keep to the roads and start on the nearest one, where before it rode anywhere and could start on a mountain top. Fixed jumps to a named place that was not loaded yet, which left the visitor where they were.
- 2026-12-23: opened three road underpasses at Flatøy that were drawn as level crossings, and drew the E39 bridge over road 564 as one deck, where before railings ran down the middle of the road. On touch screens the stick is now on the right and the jump button on the left, with
  a setting that swaps them.
- 2026-12-23: added two courses of the 2017 cycling world championships, the road race lap and the men's time trial, with other riders and a crowd waving Norwegian flags.
- 2026-12-23: smoothed the roads. Humps came from ground points too far from the road's edge where map squares meet, from drives that were never levelled, and from roads that were left as surveyed because some part of them ran off the map. Opened 140 more underpasses, set the
  cars and buses on the new heights, and freed the road bike when it gets wedged beside a road. The first version published that day counted a spot of about 2 by 2 m at 171 of the 286 mouths as sea. `pipeline/check_low_ground.js` finds such spots, and none are left.
- 2026-12-24: gave 145 buildings at Flatøy the colours they have in aerial photographs from 1996.
- 2026-12-24: added Flatøy in 1931, 1947, 1984 and 1996.
- 2026-12-24: put 72 more of today's houses and 40 houses that are gone into the 1984 view. The first version, published the same day, dated houses by the serial number in the building register alone and so left out those that were registered late.
- 2026-12-24: added boats and ferries of 1931, 1947 and 1984 with seven rides on them, the quays on both sides of Flatøy, buses of the time, a Hurtigruten ship today, and a farmhouse, steps and boathouses drawn after photographs. `pipeline/check_boats.js` found that a boat ride opened from a link started in the centre of Bergen, in the wrong year; it now starts on board.
- 2026-12-24: gave Flatøy a shore of bare rock and quays of stone. Until then grass ran down to the water in many places. Took the outer hall of the pump works, and the rock face behind the works, out of the 1984 view, moved two roads of that year to where the map has them, and drew the barn at Østergården, which had been missing in 1996.
- 2026-12-24: replaced the grass slope beside the lane at the barn with a cliff face and a stone wall.
- 2026-12-24: gave the farms of 1931 and 1947 gravel roads.
- 2026-12-24: made the old roads level from side to side, turned the side roads of 1984 to gravel, and redrew the barn at Østergården as one building across its road. Took the back extension off the white farmhouse in 1931 and 1947 and put a red shed beside it.
- 2026-12-24: put the wing of the barn at Østergården into 1931 and 1947 too.
- 2026-12-24: made the page lighter for phones on fast bus trips (finding 18) after an iPhone Duo crashed in Fløyfjelltunnelen, on the trip to Flatøy at eight times the real speed. Copies of index data in Safari are the suspected cause, which has not been confirmed on a phone. Also added the note that the page keeps to detect crashes. The largest amount of memory at eight times the speed went from 1,050 to 775 MB on the trip to Flatøy, <!-- @evidence[[results/memory.json#at_8x_before.bus-flatoy]] --> <!-- @evidence[[results/memory.json#at_8x.bus-flatoy]] --> and from between 890 and 951 MB to between 717 and 776 MB on the other three. <!-- @evidence[[results/memory.json#at_8x_before.bus-adland]] --> <!-- @evidence[[results/memory.json#at_8x_before.bus-austmarka]] -->
- 2026-12-24: added the tour "Flatøy through the years", with eleven stops that change the year as they go. `pipeline/check_tour_years.js` visits each stop and checks the year, the camera and the boat.
- 2026-12-24: took a house from the early 1970s at Østergården out of the 1947 view and put in the older one across the road.
- 2026-12-24: made the ferry quays of 1931, 1947 and 1984 solid. Those on the far shores were drawn but could not be stood on, so someone who biked off a ferry there ended up in the sea beside the quay. A bike ride that starts on a ferry now starts on the quay.
- 2026-12-24: made the speed setting work on the road bike, up to eight times the real speed.
- 2026-12-24: made the ground of Flatøy rougher, with rock and undergrowth from the survey and grass that follows the seasons, and let the trees there lean. Built Skøytedammen anew, with skaters up to 1984. Put a pennant instead of a flag on Håøy, and three people after a photograph. The hikers and riders now have bodies made from GNM. Widened the picture that reflections are read from: at the left and right edge of
  the screen the waves asked for points outside it, and the reflections were missing there.
- 2026-12-24: gave the leafy trees far fewer twigs in winter, as elm, birch, rowan and ash have, which also takes a third of the triangles off a tree near the camera. Joined their side branches to the limbs, where before many hung in the air beside them.
- 2026-12-24: corrected the evergreens at Flatøy after a local account. Those at Austegarden are spruces planted in the 1990s, where the page had pines, also in 1947. Redrew the pines as the low, crooked ones of the coast.
- 2026-12-24: used the rule for spruce and pine everywhere, where the forest map had been used at Flatøy alone and every evergreen in the centre of Bergen was a spruce.
- 2026-12-25: gave every home on Flatøy a road or path, in all five years. The program for the earlier years had taken away today's road wherever the nearest building was a later one, which cut off the road up the hill in the east in 1984 and 1996.
- 2026-12-26: cars at Flatøy drive on from the bridges onto the E39 and back. Before, those on the bridge vanished at its end and those on the island turned round there. Painted the missing asphalt at the landing of Nordhordlandsbrua.
- 2026-12-26: the same for the cars outside Flatøy and the centre, and for the E39 through Knarvik. Cars had vanished where a road divides into two carriageways, because the lines were joined separately for one-way and two-way roads, and carriageways too short for a line of their own were missing. Of the 87 places where a two-way road meets the end of a carriageway, cars vanished at 86. They still do at five: four junctions where a lane does end, and the south end of Nordhordlandsbrua while Flatøy is not shown.
- 2026-12-26: Oskar rode through both maps on a phone and found the wavering road edges the most disturbing thing, and next the cars that came out of the ground and sank into it. The ground pictures hold the edges at 1 m a pixel, so the page now takes them from the lines and widths of OpenStreetMap (`pipeline/ways.py`, `_lib/waytiles.py`).
  Every car is now simulated and comes or goes only out of view; buses and trams wait at the end of their line until nobody looks. `pipeline/check_fleet.mjs` runs the cars alone, and `pipeline/check_page.cjs` runs the whole page and counts what appears or vanishes in the picture: nothing did on Bryggen, at Flatøy, at Knarvik, on two bus trips and on a bike ride. Not yet tried on a phone.
- 2026-12-27: corrected the height of the roads at twelve places, and the ground beside them, with the national road database. At the worst one, the new Fv565 on Radøy, the road had followed the hillside from before it was built, as steep as 130% over 10 m; it is 8% there now. `lanes.mjs check` counted 184 steep places before and none after. All 890 km of car lines were compared with the database first: half of them were within 14 cm of it and 90% within 0.9 m.
- 2026-12-27: drew Sotra Bridge and Askøy Bridge. Cars had crossed the water there at sea level. A program walks both decks from end to end, and the cars keep within 5 cm of the surface. Took out 21 trees, some of them 40 m tall, that were the tower and cables of Askøy Bridge in the survey.
- 2026-12-27: rebuilt the refinery at Mongstad (finding 21) after Oskar saw that its tanks looked like round high-rises.
- 2026-12-27: straight road edges and raised kerbs (finding 22), as on the `moco` page the same day. 1,390 lamp posts <!-- @evidence[[results/kerbs.json#lamps_moved]] --> and 6,629 trees <!-- @evidence[[results/kerbs.json#trees_moved]] --> that stood in or against a corrected road moved to its side. Not yet tried on a phone or with a graphics card.
