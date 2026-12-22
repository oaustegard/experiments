# Which break-off leaves less: the end red or Shaun Murphy's third red?

Shaun Murphy reached the 2026 World Snooker Championship final breaking off the third red, up the side of the pack, instead of the traditional end red at its back corner. This study plays both breaks on a simulated table, with friction, cushion and contact constants that others measured and a professional's cueing errors, and counts what each one leaves the opponent. The page that came out of it is the [Snooker Break Simulator](https://austegard.com/fun-and-games/snooker-break.html), and the scripts here run the page's own engine.

## Answer

In this model the end red is safer. With a professional breaking, a professional opponent would pot the next ball 4.5% <!-- @evidence[[study/results/summary.json#end.x1.pot]] --> of the time after the end red and 28% <!-- @evidence[[study/results/summary.json#third.x1.pot]] --> after the third red (100,000 breaks of each, with the best shot a search found). The third red also leaves more at every cueing error tried, and in every test that changed the table, the balls or the opponent.

Real matches are harder on the breaker. In [734 professional frames](https://eprints.lancs.ac.uk/id/eprint/172438/1/2022CollingwoodPhD.pdf) the next player potted a ball 20% of the time. The end red here gives away as much only when the breaker's errors are about 2.5 <!-- @evidence[[study/results/summary.json#end_matches_real_at]] --> times a professional's. Murphy's 2026 semi-final does not fit either: John Higgins had [five pot attempts from Murphy's 16 breaks](https://www.snookerwins.co.uk/news/murphys-third-red-break-off-the-tactical-masterstroke-behind-his-world-final-run), and Murphy had ten from Higgins's, whose number is not given.

The break decides little on its own: the study of those frames estimates that raising the opponent's chance from 20% to 30% costs the breaker about one frame in a hundred.

Murphy's exact contact, speed and spin are not published. Measuring them from television footage could change this answer.

## Findings

1. **The end red leaves less at a professional's error.** The opponent's chance of potting a red averages 4.5% <!-- @evidence[[study/results/summary.json#end.x1.pot]] --> after the end-red break and 28% <!-- @evidence[[study/results/summary.json#third.x1.pot]] --> after the third-red break. A red that the opponent would pot more than one time in four is on offer after 7.7% <!-- @evidence[[study/results/summary.json#end.x1.over25]] --> of end-red breaks and 55% <!-- @evidence[[study/results/summary.json#third.x1.over25]] --> of third-red breaks. (`study.jsonl`, 100,000 breaks each)
2. **The end-red break moves fewer reds.** A loose red has a full ball's width of space all round. The end-red break leaves 1.9 <!-- @evidence[[study/results/summary.json#end.x1.loose]] --> loose on average and the third-red break 5.3 <!-- @evidence[[study/results/summary.json#third.x1.loose]] -->. The white does about equally well after both: it stops short of baulk in 1.6% <!-- @evidence[[study/results/summary.json#end.x1.short]] --> and 1.4% <!-- @evidence[[study/results/summary.json#third.x1.short]] --> of breaks, and neither shot fouled once in 100,000.
3. **The order is the same at every level of cueing error.** The opponent's chance, and how often the break goes wrong in any way, from 20,000 breaks each (100,000 at 1):

   | cueing error | end red, pot | third red, pot | end red, goes wrong | third red, goes wrong |
   |---|---|---|---|---|
   | none | 3.5% | 6.9% | 3.5% | 6.9% |
   | 0.5 | 3.4% | 16% | 3.4% | 16% |
   | 1 (professional) | 4.5% | 28% | 5.8% | 29% |
   | 2 | 15% | 42% | 30% | 50% |
   | 3 | 26% | 52% | 53% | 65% |
   | 4 | 33% | 59% | 67% | 76% |

4. **The order was the same under every constant varied.** 12 cases <!-- @evidence[[study/results/summary.json#sensitivity.cases]] --> varied the cloth, the cushions, the balls, the rack gaps and the opponent one at a time. The end red left 1.3% to 17% <!-- @evidence[[study/results/summary.json#sensitivity.end_max]] --> and the third red 15% to 47% <!-- @evidence[[study/results/summary.json#sensitivity.third_max]] -->. The third red always left at least 1.9 <!-- @evidence[[study/results/summary.json#sensitivity.smallest_ratio]] --> times as much, and the gap was smallest with livelier balls (restitution 0.94). The shots were not searched again for each case. (`sensitivity.json`, 1,500 breaks per case)
5. **The best break found leaves more the nearer its red is to the front of the pack.** Down the side, from the back corner to the front, the opponent pots 4.5% <!-- @evidence[[study/results/by_red.json#red11.x1.pot]] -->, 21% <!-- @evidence[[study/results/by_red.json#red7.x1.pot]] -->, 28% <!-- @evidence[[study/results/by_red.json#red4.x1.pot]] -->, 40% <!-- @evidence[[study/results/by_red.json#red2.x1.pot]] --> and 60% <!-- @evidence[[study/results/by_red.json#red1.x1.pot]] --> of the time. Only the end and third reds had a second, finer search, so the other three may have somewhat better breaks. (`by_red.json`, 10,000 breaks each)
6. **The engine agrees with the papers that its constants come from.** This checks the code and not the constants. The cushion returns a ball within about 4% of the measured speed from 0.5 to 3.5 m/s, and five oblique hits of one ball on another come within about 1.5% of the authors' own model. With friction and losses switched off, a break keeps its energy to 0.03% and its momentum to 2 parts in a billion. (`physics.mjs`, `conservation.mjs`)
7. **The GPU version gives the same answers.** On an Apple GPU, 1,000 breaks each of two trial shots left the white within 2 cm of the reference in 99.4% and 100% of breaks, with pot chances of 1.45% against 1.44% and 18.30% against 18.35%. Then 50,000 plays of each final shot gave 4.5% <!-- @evidence[[study/results/mac/check.json#outputs.breaks.end.pot]] --> and 28% <!-- @evidence[[study/results/mac/check.json#outputs.breaks.third.pot]] -->. Breaks that smash the front of the pack drift apart more: off the front red, 25 of 120 whites ended more than 2 cm apart in the two versions, while the average pot chances were 58% and 59%. The Apple GPU played about 8,000 breaks a second. (`gpu_compare.py`, `results/mac/check.json`)


## Method

- **Engine.** `engine.js` on the page, in double precision. Between contacts each ball follows its exact sliding or rolling path, and the clock jumps from event to event. Two balls that meet alone bounce by a closed formula; balls that meet while others are close are followed through a Hertz contact force with friction and damping, in 12.5 µs steps. Constants are from Mathavan, Jackson and Parkin ([2009](https://drdavepoolinfo.com/physics_articles/ajp_09_hsv_article.pdf), [2010](https://drdavepoolinfo.com/physics_articles/Mathavan_IMechE_2010.pdf), [2014](https://drdavepoolinfo.com/physics_articles/Mathavan_Sports_2014.pdf)). One was fitted here: an extra cushion loss of 0.08 per m/s above 2 m/s, from the 2009 rebound curve.
- **Breaker.** Normally distributed errors of 0.5 mrad in aim, 5% in speed and 4% of the ball's radius (1 mm) in tip position, and a rack with 0.06 mm gaps, re-drawn for every break. The aim figure makes the model pot 57% of the long reds that it has at least a 40% chance of potting (`longpot.mjs`), against long-pot rates of 62% and 57% for the players in the 2018 World Championship final ([Collingwood 2022](https://eprints.lancs.ac.uk/id/eprint/172438/1/2022CollingwoodPhD.pdf), table 3.1). The speed figure is one professional's cue speed, 2.99 ± 0.15 m/s ([Kong et al. 2021](https://doi.org/10.5334/paah.111), as cited by [Strafford et al.](https://shura.shu.ac.uk/36336/)). The tip and rack figures and the pocket shape are assumptions, and the tip error and the pocket shape were not varied.
- **What counts as going wrong.** A foul, a white that stops short of the baulk line, or otherwise the chance that the opponent pots the best red on offer. That chance comes from the distance, the cut, the pocket's opening, the balls in the way and a cushion behind the white (`judge.js`). Doubles and plants are not counted.
- **Shots.** For each first red, a cross-entropy search (each round draws new shots near the best of the last) from three random starts, over the white's place on the baulk line, contact, speed, side and top or back spin. It looks for the break that least often goes wrong at twice a professional's error. For the end and third reds a finer search then averaged over a professional's error and twice that. The white must clear the yellow, brown and green (`overlap.mjs`).
- **Reproduce.** `cd study`, then `node physics.mjs`, `conservation.mjs`, `longpot.mjs`, `overlap.mjs`, `search.mjs`, `refine.mjs`, `by_red.mjs`, `study.mjs main`, `study.mjs levels` and `sensitivity.mjs`. One hundred thousand breaks take about 100 s on four cores. The scripts need Node 22 and a checkout of oaustegard/oaustegard.github.io beside this repository, or its path in `SITE`. `python3 gpu_compare.py` compares the GPU's breaks with the reference, and `make_gpu_job.py` builds the scripts that ran on the GPU.

## Log

### 2026-05-10: first page

A 2D simulator for one break at a time, with friction and restitution set by hand. It showed both breaks and did not say which was better.

### 2026-12-21: rebuilt with measured physics

The page was rewritten around the engine described here, with a 3D table and a GPU version that plays thousands of breaks.

- **An impossible winner.** The first search for the end red put the white 16 mm from the brown spot, 36 mm inside the brown ball. The search was allowed any place between the yellow and the green, and its limits left out the brown. No figure looked wrong; the overlap showed in a picture of the table. The end-red shot was searched for and studied again with the white kept clear, which raised its pot chance from 3.1% to 4.5%, and `overlap.mjs` now checks every start. The invalid runs are not in this directory.
- **A white that never came back.** An earlier search counted only fouls and pots, and found breaks that leave the white on the side cushion beside the pack. The rule that the white has to reach baulk was added for that reason.
- **A GPU search that ran out of time.** The same wide search was also sent to a Mac's GPU, planned at 6 minutes. Each small call waits for its slowest break, so it hit its 20-minute limit and returned nothing. The figures by first red come from the CPU.
- **Single precision.** The GPU version first ran forever, because balls resting against each other kept colliding. Contacts slower than 0.02 mm/s are now treated as rest in both engines.
