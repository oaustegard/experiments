# First Flight: simulated ravens that work out how to fly

[Live page](https://experiments.austegard.com/raven-first-flight/web/). A simulated bird gets a real raven's weight,
wingspan and wing area, and no instructions for flying. A search method (CMA-ES) breeds 32 birds a generation while they
jump off a sea cliff, first to stay up and then to spend as little energy per metre as possible. One such run, from 32
random birds to the 160th generation, is called a brood below. The page runs a brood live in the browser; the numbers in this file come from the same
simulator run from the scripts in `run/`.

The question: does the cheapest flight for a given body look like the flight of the real bird? The test is 27 species whose
airspeeds were measured by radar. The predictions were written down before the measurements were opened
([`PREREG.md`](PREREG.md)); the Log shows which came true. The raven was not a blind test: runs on its body, and a rough
memory of its real speed, came before the predictions. The other 26 species were.

## Answer

For a raven the speed agrees; across species it does not.
The simulated raven that flies most cheaply cruises at 14.3 m/s, <!-- @evidence[[results/comparison.json#raven.learned]] -->
and radar measured 14.3 m/s. <!-- @evidence[[results/comparison.json#raven.measured]] -->
Over all 27 species the median error is 24%, <!-- @evidence[[results/comparison.json#median_abs_error_pct]] -->
and one speed for every bird (14 m/s, fitted to the measurements) does better, with a median error of 14%. <!-- @evidence[[results/comparison.json#rival_constant.median_abs_error_pct]] -->

The simulator makes speed rise with size much more steeply than real birds do. It is too slow for songbirds and too fast
for swans, and the two trends cross near 0.5 kg. <!-- @evidence[[results/comparison.json#crossing_kg]] -->
The raven's exact match is partly luck: the four other species between 0.9 and 1.5 kg all come out 13 to 19% too fast.
Alerstam et al. 2007, the source of the radar speeds, report the same gap between birds and aerodynamic theory across 138 species.

Energy does not pick a wingbeat for the raven. Any from about 3 to 8 beats a second costs at most 9% more than the cheapest
flight found.

The simulator puts no limit on muscle power. Adding one might slow the swans; that was not tested, and it would not help the songbirds.

## Findings

1. **The raven's match depends on the drag of its body.** Doubling the body-drag constant lowers the speed of its cheapest flight to 12.7 m/s <!-- @evidence[[results/summary.json#/sensitivity/body drag 0.4/best_speed]] -->
   and halving it raises it to 15.4 m/s <!-- @evidence[[results/summary.json#/sensitivity/body drag 0.1/best_speed]] -->
   (`results/summary.json`). The published formulas also give songbirds, ravens included, a frontal area about 1.6 times
   that of other birds of the same weight, which slows the raven. The inertia of the wing, the one constant that could not be checked
   against its source, matters less: halving or doubling it keeps every brood between 13.8 <!-- @evidence[[results/summary.json#/sensitivity/wing inertia x0.5/speed/0]] --> and 15.2 m/s <!-- @evidence[[results/summary.json#/sensitivity/wing inertia x2/speed/1]] -->.
2. **Speed rises too steeply with size.** Learned speed goes as mass to the power 0.19 <!-- @evidence[[results/comparison.json#slope_learned]] -->,
   measured speed as mass to the power 0.04 <!-- @evidence[[results/comparison.json#slope_measured]] -->. The worst miss is the mute swan, 59% too fast <!-- @evidence[[results/comparison.json#worst_pct]] -->.
3. **Simple rules beat the simulator.** One constant speed for all birds has a median error of 13.6% <!-- @evidence[[results/comparison.json#rival_constant.median_abs_error_pct]] -->, and a fitted multiple of
   the square root of wing loading (weight per wing area) 15.1% <!-- @evidence[[results/comparison.json#rival_loading.median_abs_error_pct]] -->. Both are fitted to the measured speeds. Given one fitted multiplier too, the simulator still misses by 19.5% <!-- @evidence[[results/comparison.json#learned_fitted.median_abs_error_pct]] -->.
4. **Wrong wingbeats explain only a small part of the errors in speed.** With each species' wingbeat set by Pennycuick's 1996 formula for real birds, the median error
   is 20.5%, <!-- @evidence[[results/summary.json#given_wingbeat.median_abs_error_pct]] -->
   against 24% when the search picks the wingbeat. <!-- @evidence[[results/summary.json#given_wingbeat.free_error_same_species_pct]] -->
   Teal, mallard, brent goose, black-headed gull and eider flew at that wingbeat only at 2 to 10 times the cost, so they had not
   learned it well in three broods. This check was not in the predictions.
5. **Energy does not pick the raven's wingbeat.** The formula gives a raven 4.1 beats a second. Six broods settled between 3.9 and 5.3, which looks like
   agreement, but the search range is centred on 4.5 and any wingbeat from about 3 to 8 is nearly as cheap (`results/comparison.json`, `wingbeat`).
6. **Titan is easy and Mars nearly impossible.** The page can also fly the raven's body on other worlds. In Titan's air and gravity a raven's body cruises at 2.5 m/s on 0.4 W, with about one wingbeat a second; on Earth it needs
   19 W. On Mars the cheapest flight found in three broods takes 23 beats a second and 8,800 W, and part of each last generation still fell ([`results/worlds.txt`](results/worlds.txt)).

## Method

`web/sim.js` moves a body in a vertical plane under gravity and the forces of the air on 10 strips of each wing and a tail. The
forces are quasi-steady: each strip feels only the flow of the moment. Drag constants come from the literature or from
the defaults of AFPT, a published package for computing bird flight power; none was adjusted to a bird's measured flight. The body-drag
coefficient is 0.2.
Fourteen numbers describe how a bird flies: wingbeat, stroke, twist, folding, posture and the tail's responses. CMA-ES searches them, 32 birds a
generation for 160 generations. A bird's score is its muscle work per unit of weight and distance, plus a charge for
height and speed lost; falling into the sea scores worst. The answer for a species is the cheapest of six broods.

`run/check.mjs` tests the physics: the energy the bird puts in matches the energy lost to drag within 0.4%, and more
closely with smaller time steps; a fall from the cliff without air takes the textbook 2.258 s; and the best glide ratio is 11.8 against 11.3 from the drag formula
([`results/check.txt`](results/check.txt)).

Bodies and speeds are from Alerstam et al. 2007, Protocol S1 ([`data/SOURCES.md`](data/SOURCES.md)). They are not from
the same individual birds, and the raven's wing area is a single measurement.

Not verified: the wing-inertia formula (van den Berg & Rayner 1995) was written from memory because the paper was
behind a paywall. No table of measured wingbeats was obtained, so wingbeats are compared only with Pennycuick's 1996
formula, which was fitted to 47 species.

## Log

### 2026-12-22: freeze, sealed comparison, follow-ups

The checksums of the simulator and of the unopened file of radar speeds were written into `PREREG.md` and committed (090ff19) before the speeds were opened,
as was the comparison script (f9a551f). The script changed afterwards only to skip crashed runs in the wingbeat grid and to
export the page's data; the measures did not change.

| Prediction | Result |
|---|---|
| Raven within 15% | yes, 0.2% |
| Median error 10 to 20% | no, 24% |
| Learned slope steeper than measured | yes, 0.19 against 0.04 |
| Fitted wing-loading rule beats the learner | yes, 15% against 24% |
| For siskin, raven and mute swan, the formula's wingbeat costs within 5% of the cheapest, and that range is wide | no: raven only. On this grid siskin broods rarely flew below 15 beats a second and swan broods never below 3.75 |

Before the freeze, the score was changed once. A cap on it had left some broods with a flat score and no way to
improve. The number of birds and the first search width were also chosen then, on the raven alone.

Added after the comparison: `run/given_wingbeat.mjs` (finding 4) and `run/sensitivity.mjs` (finding 1).

Some heavy, narrow-winged birds ended in odd optima, the eider at 33 beats a second and 53% too fast. At the formula's
wingbeat the eider's speed error falls to 7%, but at 10 times the cost, so its case is not settled.

A reader checking this file against the data found two errors in the first draft, both corrected here: it said the trends
cross at a raven's size, and it counted five costly species in finding 4 as unable to fly.

Compute: about 25 minutes on four CPU cores. Reproduce with `node run/species.mjs 0 1`, `node run/profile.mjs 0 1`,
`node run/sensitivity.mjs 0 1`, `node run/given_wingbeat.mjs 0 1`, then `python3 run/analyse.py` and
`python3 run/summarise.py`.
