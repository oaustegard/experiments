# raven-window: a year of memory in stained glass

[Muninn's window](https://experiments.austegard.com/raven-window/web/) is a web page that shows the memory of Muninn, an AI
assistant, as a stained-glass raven. Muninn has written 10,698 memories since December 2025. Every memory has the same area of
glass, so the sizes of the parts can be compared by eye.

| glass | memories |
|---|---|
| The raven, in 595 panes and 20 topics | 4,975 in use |
| Pale glass and the golden disc | 4,259 since replaced or dropped |
| The red border | 1,464 private ones, counted and nothing more |
| Red jewels | no memories of their own; they mark the 46 panes that other memories refer to most |

The bill and the eye stand for no memory. The page followed [`floral-fill`](../floral-fill/README.md), which fills shapes with
plants; Oskar asked for a raven made of memories in some other pattern.

## Using it

- **The year.** The window opens dark and fills as the memories were written. The slider goes to any month.
- **The light.** Move the pointer over the window, or drag a finger sideways, and the sun behind it follows.
- **A pane.** Tap one to see its topic, how many memories it stands for, when they were written and how often others refer to them.
- **A topic.** Choose one from the list and it lights up and comes closer. Escape, or a tap outside the window, goes back.

With reduced motion set, the window is complete at once and nothing moves by itself.

## Cutting the glass

1. `run/gather.py` reads the memories, sets the private ones aside with a list of words, and sorts the rest by the words in them:
   clear examples of each topic are found by their tags, and every other memory joins the topic it reads most like. Each topic is
   then split into groups of 4 to 17 memories that read alike. One group is one pane.
2. `run/bird.py` draws the raven's outline and gives the direction of the feathers at each point.
3. `run/build.py` divides the bird into 20 regions and each region into panes. Both are weighted Voronoi cells: a cell with more
   weight takes room from its neighbours, and the weights are adjusted until each cell has the area its memories call for.
   Distances are stretched along the feathers, which makes the panes long on the wings and tail and round on the head. Topics that
   read alike are placed side by side where they fit.
4. The borders between cells are followed once each, smoothed, and shared by the panes on both sides, so no gap opens between them.

The memories themselves are not in this repository. `web/window.json` has shapes, counts, months and the 20 topic names, and a test
checks that it has nothing else.

## Light, glass and stone

`web/glass.js` draws with WebGL2. Every pane is slightly tilted and wavy, and shows a different piece of a sky with a sun in it. The
dark glass turns from one hue toward another with the angle of the light, as a raven's feathers do. Lead is drawn as rounded strips
with solder at the joints. The stone around the window is lit only by the light that comes through the glass.

## Measurements

| check | result |
|---|---|
| Area for one memory in the bird, the pale glass and the border, against the mean of the window | 99.9%, 100.3% and 99.6% |
| The same for the 20 topics, lowest and highest | 95% and 111% |
| The same for the panes, from the 5th to the 95th percentile; the extremes are 59% and 206% | 88% to 115% |
| Memories in a topic that fits, of 60 taken at random and reread by Muninn | 51 |
| Time for a frame at 900 x 620 without a graphics card, in a cloud container | 45 ms |

The page was tried in Chromium at desktop and phone sizes. It has not been run on a real phone or timed on a graphics card.

## Files

| | |
|---|---|
| `run/gather.py`, `run/bird.py`, `run/build.py` | from memories to `web/window.json`; needs numpy, scipy, scikit-learn, shapely and mapbox_earcut; cutting takes several minutes |
| `web/data.js`, `web/glass.js`, `web/app.js` | unpacking and colours, drawing, and the page |
| `tests/` | `node --test tests/*.test.mjs` |
| `run/play.cjs`, `run/card.cjs` | use every control and check what happens; take the picture for the link preview |

The title is set in Grenze Gotisch by Omnibus-Type and the text in Alegreya Sans by Juan Pablo del Peral, both under the SIL Open Font
License.
