# floral-fill: fill any shape with a plant that grows

[Overgrown](https://experiments.austegard.com/floral-fill/web/) is a web page that fills a raven, a word, a clock, a
drawing or a picture with vines, leaves and flowers, none of which overlap. The plant starts from one point and grows until it
reaches every edge of the shape. The page also has a flying raven whose body and wings are made of the same pattern. Muninn, the
AI agent that built the page, is named after one of Odin's ravens.

## Using it

- **Shape.** Raven, In flight, Word (up to 24 characters), Clock, Draw, or Picture.
- **Picture.** Choose, drop or paste one; it stays on the device. Whole finds the shapes in the picture, draws their borders
  as vines and fills them with leaves, in the picture's own colours or in one of the four palettes. The Shapes slider sets how
  many shapes to find, from 14 to 140. Outline fills whatever differs from the background, which suits logos and silhouettes.
- **Clock.** Hours, minutes and seconds. An hour or minute digit that is about to change draws back in the last second or so of its
  minute, and the next one grows as the minute turns. In the seconds, the leaves of each number fly to their places in the next one.
- **Fill the screen.** The button in the corner of the picture hides the controls, for any shape, and where the browser allows keeps
  the screen on. A tap or Escape brings them back. Words are broken into other lines if that suits the screen better, and the space beside
  a picture takes the colour of its edge.
- **Starting point.** Tap the standing raven, a word or a picture and the plant shrinks away, then grows again from the point you
  tapped. In Draw, a tap adds to the drawing. Where a shape has separate pieces, each piece is its own plant, and the pieces
  farther from the starting point start later.
- **Leaves and Flowers.** The first slider sets the size of the leaves, the second the number of flowers. Grow again makes a new
  plant in the same shape.
- **Bloom and fade.** A switch that sets the flowers in motion: each one withers, loses its petals to the wind, buds and opens
  again. It is off at first. A link copied while it is on opens with the flowers in motion.
- **Wingbeat**, for the flying raven, goes from a glide to 3.9 beats a second and starts at about half a beat a second. Drag to
  look at the bird from another side.
- **Saving and sharing.** Save a PNG, or an SVG for print and plotting. For a raven, a word, a clock or a flight, the page's
  address contains the settings and the word you typed, so a copied link opens the same shape. Drawings and your own pictures
  are not in it.

With the system's reduced-motion setting on, plants appear fully grown, the raven stays still until the wingbeat slider is
moved, and the flowers stay in bloom until Bloom and fade is switched on, even in a link that has it on.

To run the page from a copy of this repository, start `python3 -m http.server` in its root folder and open
`/floral-fill/web/`.

## The method

The method is Lingdong Huang's, described on the MIT Media Lab page
[Non-Overlapping Floral Patterns](https://www.media.mit.edu/projects/non-overlapping-floral-patterns/overview/). The code here
was written from that description, without reading Huang's source.

1. Scatter points evenly through the shape, with more room around those that will be flowers. Divide the shape into cells, so
   that each cell is the area nearest to one point (a Voronoi diagram).
2. Even out the corners of the cells. Run vines along the borders between cells, taking the straightest way on at each corner.
3. Give each cell one leaf, bud or flower, cut to the room it has. A part that stays in its cell cannot overlap another.

These parts are additions to Huang's description:

- The vines in a connected shape are joined into one tree, so growth can start anywhere. A vine is thicker the more it carries.
- The first row of points follows the outline, so the leaves trace the edge of the shape.
- The two halves of a leaf are fitted separately, and small leaves go into the room that is left.
- Parts too thin for a leaf, such as a raven's legs or the hairlines of a letter, are drawn solid.

Earlier work on the same problem includes Wong, Zongker and Salesin's
[Computer-Generated Floral Ornament](https://history.siggraph.org/?p=116574) (SIGGRAPH 1998).

## The flying raven

Two flat sheets of pattern, one for the back and wings and one for the belly, are bent around a body in three dimensions and
drawn on a 2D canvas, farthest parts first. The long feathers of the wing tips and tail are single leaves. The wingbeat was
recorded from a bird in [`raven-first-flight`](../raven-first-flight/RESULTS.md), an experiment in which simulated ravens work
out how to fly. Leaves fall off now and then and grow back.

## A picture in leaves

`web/outlines.js` finds the shapes, in the way of [`svg-in-browser`](../svg-in-browser/README.md) and the image-to-svg skill
behind it:

1. A Kuwahara filter flattens texture and leaves edges sharp.
2. Neighbouring pixels of like colour join into patches, about 1,000 to 2,500 in a photo.
3. Patches join across the weakest border until the wanted number of shapes is left. A border is strong when the colours on its
   two sides differ, when the step between them is sharp, and when both sides are large.
4. Each border is followed once, from one point where three shapes meet to the next, and smoothed. Both shapes share that line.

`web/pattern.js` then turns every border into a vine, thicker where the contrast is higher. A cell keeps to one shape, the
corners of cells beside a border move onto it, and the vines inside a shape branch off its border. The borders grow first, so the
picture appears as a line drawing before the leaves fill it.

`web/picture.js` sets the leaves. They are up to 3.4 times larger where the picture is plain than where it has the most detail,
smaller again in narrow shapes, and prefer to lie along the nearest border or line. Each half of a leaf takes the mean colour it
covers, moved 28% toward the mean of its shape and slightly strengthened; dull dark parts turn a little green. The ground is the picture and the shapes' mean colours
mixed, at 50 to 84% of the brightness and darker beside the main vines. Every vine is green, lighter over dark parts, so that the plant
can be followed across the whole picture. Flowers and buds share out the strongest hues found in the picture, and cream: on dark
parts one that stands out, on light parts a related one, and everywhere one that is still rare nearby. Each flower then varies a little in hue,
strength and lightness. When leaves are larger, as on a phone, the vines are slimmed so that they keep their width in the picture.
Flowers grow only where there is little detail.

An earlier version had no shapes. It followed detail and colour alone, and the picture came out soft, with no line drawn
anywhere.

The first version drew a few leaves many times too long, right across their neighbours. Where the size of the leaves changes
fast, some cells are long slivers, and a leaf was checked against the vines at only six points along it. Now the whole midline
is checked and no leaf is longer than about one and a half of the smaller cell at its ends.

## How the flowers bloom and fade

Every flower has its own clock (`web/season.js`). It blooms for 9 to 17 seconds. Then, in 15 seconds, it dries and curls, loses its petals one by one,
stands bare, grows a bud at the end of its stem and opens. The starting times are spread evenly over a whole round, so that with
27 flowers between 22 and 67% are in bloom at any moment. While a flower opens, its petals fan out from the bud and are kept short enough to stay
in the flower's own cell. The petals in the air are the only parts that cross others.

All petals ride the same wind, which comes in gusts. The place of a petal depends only on how long ago it came off and how far
the wind has blown since, so the page stores no paths, and a saved picture shows the moment it was saved. When there are many
flowers, some petals shrivel where they are, which leaves about 60 in the air at most. On the flying raven they stream behind the bird instead.
The rest of the plant is drawn once and kept, so a frame costs little more than the flowers and petals.

## How the seconds change

`web/morph.js` pairs every leaf, bud and flower of one digit with one of the next, so that the squared distances add up to as
little as possible (the Hungarian method). On such paths two leaves never head for the same spot at the same time, though they can come
closer than at rest, so each also shrinks while a neighbour is too near. Parts left over shrink away or grow. Vines and thin
strokes are carried along by the leaves around them; they thin out in the first half and return as those of the new digit. The last digit
moves through the whole second, slowly around each full number so that it can be read. The digit before it changes only in the
last second of every ten.

## Measurements

| check | result |
|---|---|
| Leaf, bud and flower area that two parts both cover | 0.001% at most |
| Leaf, bud and flower area that lies on a vine | 0.029% at most |
| Share of the shape under leaves, buds and flowers; the rest is vines and the gaps between parts | 49 to 52% |
| Largest jump in the flight at 0.47 and at 1.5 beats a second (1 is perfectly steady) | 1.06 and 1.14 |
| Leaves that cross a vine or cover another leaf, in three layouts of a test picture with stripes beside plain colour | none |
| Area that two leaves, buds or flowers both cover while one digit turns into the next: worst of 11 moments in each of the 11 changes | 1.2% |
| Time to draw a frame of the clock at 1280 x 800, in Chromium in the same container | 1.6 ms |
| Largest step of any point of a petal in a sixtieth of a second, on the flower | 2.6% of the flower's radius |
| Time to draw a frame with the flowers in motion, raven and whole picture, in the same container | 1.1 and 1.7 ms |
| Pixels given to the right shape, in a test picture of five shapes under noise and a gradient | over 98.5% |
| Border length covered by a vine in the same picture, two layouts | over 99.5% |
| Leaves that reach into another shape there | under 0.4% |
| Time to work out a raven of 474 cells, in Chromium in a cloud container | 0.8 s |
| Time to find the shapes and to work out a picture of 2,600 cells, in Chromium in the same container, four pictures at once | 0.5 to 0.6 s and 3.3 to 4.2 s |

The first three rows are for the flat pattern in seven test shapes, among them a disc, a ring, a comb and a spike. On the flying
raven, the wings pass in front of the body. A jump is the change between two frames divided by the median of the seven changes
around it. The page was tried in Chromium at desktop and phone sizes, and has not been run on a real phone.

## Files

| | |
|---|---|
| `web/pattern.js`, `web/field.js` | the pattern, and the distance to the outline, which it uses to stay inside |
| `web/draw.js` | growth times, colours, and drawing to canvas or SVG |
| `web/flight.js` | the raven's body, the two sheets and the flight |
| `web/outlines.js` | finds the shapes in a picture and the borders between them |
| `web/picture.js` | reads and draws a whole picture |
| `web/clock.js` | the clock: which digit when, and where |
| `web/morph.js` | the seconds: turning one digit into the next |
| `web/season.js` | flowers that wither, lose their petals, bud and open again |
| `web/app.js`, `web/worker.js` | the page |
| `tests/` | `node --test tests/*.test.mjs` |
| `run/play.cjs` | uses every control of the page and checks what happens |
| `run/smooth.cjs` | measures jumps between frames |
| `run/views.cjs` | draws the flying raven from nine sides |
| `run/wingbeat.mjs` | records the wingbeat |

The standing raven's outline is Caleb M. Gordon's *Corvus corax* from
[PhyloPic](https://www.phylopic.org/images/73ae2599-c13c-45a9-811d-5c75ef7c8037), public domain. The sample
pictures are Johannes Vermeer's *Girl with a Pearl Earring* (about 1665), public domain, and Stéfan van der Walt's photo of the cat
Chelsea, CC0, from scikit-image. Fonts: Abril Fatface and
Alegreya Sans, under the SIL Open Font License. The cells are computed with Mapbox's `delaunator`, under the ISC licence.
