# Bodies for the riders in two 3D map pages

Two web pages let you ride through a real place in 3D: [Bergen](https://austegard.com/fun-and-games/bergen/), Norway, on a road bike, mountain bike, Telemark skis or snowboard, and
[Montgomery County, Maryland](https://austegard.com/fun-and-games/moco/), on a road bike with six other riders for company. Every rider is built from about twenty rigid parts, tapered cylinders with round ends.
On 2026-12-24 Oskar Austegard, whose pages they are, asked whether [GNM](https://github.com/google/GNM), Google's open statistical model of the human body, would make the people look better. He wanted the riders tried first.

The [comparison page](https://experiments.austegard.com/rider-bodies/web/) shows each kind of rider twice, built from rigid parts and with a body made from GNM. The two do the same movements. Buttons choose the rider and the view, and dragging turns the camera.

![The road cyclist from the side, rigid parts on the left and body model on the right](results/gallery/road.jpg) ![The mountain biker up close](results/gallery/mountain.jpg) ![The Telemark skier](results/gallery/telemark.jpg) ![The snowboarder](results/gallery/snowboard.jpg)

## Answer

Up close, yes, for all four riders: they get faces, hands, calves and clothes without gaps between the parts. From the camera that follows a ride, about six metres back, the gain is smaller.
The road cyclists look somewhat better there, with slimmer hips and visible sleeves, socks and calves. The mountain biker, skier and snowboarder look about the same as with rigid parts.

![Following the road cyclist in Montgomery County: rigid parts on the left, body model on the right](results/gallery/ride.jpg)

These are the judgements of the AI model that built the bodies (Claude), from still screenshots. Nobody else has compared them.

A body has 6,000 to 6,500 triangles and is about 100 KB to download. With seven riders in view in the Montgomery County page, the graphics card gets 90 fewer drawing commands per frame, <!-- @evidence[[results/moco_page.json#fewer_calls]] -->
850 against 940, <!-- @evidence[[results/moco_page.json#new.draw_calls]] --> <!-- @evidence[[results/moco_page.json#old.draw_calls]] -->
and 1.3% more triangles, most of the scene being buildings and trees. <!-- @evidence[[results/moco_page.json#more_triangles_share]] -->
The frame rate on a real graphics card has not been measured; a clear drop there would change the answer.

Both map pages use these bodies. What they cost to draw was measured only in the Montgomery County page. The Bergen page also has hikers and skaters made from GNM.

## Findings

1. The riders' animation code can move the new body as it is. In every frame, `web/js/body.js` computes 15 bones from the positions of the rigid parts, which stay in place but hidden. Pedalling, tucking, Telemark turns and
   riding a snowboard with either foot forward all work. The group of riders needed one changed line, so that each rider's pose can be read.
2. The road cyclist with bike is drawn in 11 pieces with 8,937 triangles, <!-- @evidence[[results/cost.json#road.new.meshes]] --> <!-- @evidence[[results/cost.json#road.new.tris]] -->
   against 22 pieces with 5,190 triangles when built from rigid parts (`results/cost.json`). <!-- @evidence[[results/cost.json#road.old.meshes]] --> <!-- @evidence[[results/cost.json#road.old.tris]] -->
   Posing it takes 5.3 microseconds of processor time, <!-- @evidence[[results/cost.json#road.new.us]] --> which is negligible.
3. The four bodies together are 405 KB compressed. <!-- @evidence[[results/cost.json#gzip_kb_all]] --> The Montgomery County page needs only the road cyclist's, 105 KB. <!-- @evidence[[results/cost.json#road.gzip_kb]] -->
4. Each file holds a man's and a woman's body and can blend between them, so the riders in the group can differ in build.
5. The road cyclist's hands close around the handlebar, which shows when you look down in first person. The skier's do not hold the poles: the grip lies beside the closed fist.
   ![Looking down in first person: rigid parts on the left, body model on the right](results/gallery/first.jpg)
6. Faces are coarse up close, because few of the triangles are left for the mouth and nose.
7. Some clothing differs from the rigid riders'. Ski and snowboard boots are lower and rounder, the mountain biker has no white band on the chest, the snowboarder has no belt or strap, and the road shoes are dark.
   The Hulk, one of the riders in the Montgomery County group, keeps his printed jersey, striped sleeves, fingerless gloves, helmet and hair.

Not tried: the other racers and the crowd on the Bergen page's two race courses, and the pedestrians in Bergen, whom you can walk right up to.

## Method

**Making a body.** `pipeline/bake.py` runs once, offline. It loads the weights of GNM Body v4, the version of GNM that covers the whole body (Apache 2.0, 37,105 points and 74,000 triangles). It sets the bone lengths to the rigid rider's and bends the body into the middle of
the rider's movement, for example crouched with hands on the bars. It then pushes the surface outwards and smooths it to make clothes, reduces it to about 6,000 triangles, and ties it to 15 bones. A mesh pinches at joints that bend far from the pose it was
made in, and starting from the middle of the movement keeps those bends small.

**Drawing it.** The shader colours each point by its distance along the arm, along the leg and above the hip, so the edge of a sleeve or sock is sharp at any triangle count. Light and shadows use the Bergen page's shader code, so the comparison shows what a visitor would see.

**Comparing.** Besides the comparison page, the two map pages were compared, as local copies with and without the bodies. The same frames were taken in both: behind the road cyclist, beside the Hulk, in first person looking ahead and down, and behind the skier and the snowboarder on
Ulriken, a mountain in Bergen. The mountain biker was compared from behind only on the comparison page. The browser ran without a graphics card, so no frame rate was measured.

**To see it locally.** Run `python3 -m http.server 8765` in `web/` and open `http://localhost:8765/`.

**To rebuild the bodies.** Download [`gnm_body.npz`](https://huggingface.co/google/gnm-v4/tree/main/v4_0) to `~/.cache/gnm/`, run `pip install numpy scipy pillow trimesh rtree fast_simplification`, then `python3 pipeline/bake.py` in this folder. The rigid riders' poses that it
fits are in `pipeline/poses.json`; `pipeline/dump_poses.js` writes them again if the riders change.

**To repeat the measurements.** With the server running and Playwright installed for Node, `pipeline/cost.js` measures one rider of each kind and `pipeline/moco_page.js` the Montgomery County page with and without the bodies; commit `d210724` of `oaustegard.github.io` has the page without them. The usage is in the first lines of each.

**Where the bodies are in the Bergen page.** Its source is in [`oaustegard.github.io`](https://github.com/oaustegard/oaustegard.github.io/tree/main/fun-and-games/bergen), in `fun-and-games/bergen`. There `js/body.js` is a copy of `web/js/body.js`, and `data/bodies/` has the files of `web/data/`, so rebuilt bodies must be copied over by hand.
`pipeline/bergen.patch` shows the lines in `js/downhill.js` that call them, and the page already has it. `body.js` reads the named parts of the two map pages' figures, so it does not fit other figures without changes to its `bones()` function. The hikers and skaters of that page come from [`bergen/pipeline/people.py`](https://github.com/oaustegard/experiments/blob/main/bergen/pipeline/people.py), which uses the posing code of `pipeline/bake.py`.

## Log

### 2026-12-24: four riders

Built the four bodies, the comparison page and the two patches. Faults found on the way:

- The map pages switch the rigid torso on again in every frame, so it first showed through the new body in the Montgomery County page. `body.js` now keeps the hidden parts hidden.
- The rigid riders have long necks, which looked wrong on a real body. The head, helmet and glasses sit 3.5 to 5 cm lower with the new body.
- Choosing another rider in the comparison page caused an error while the new one loaded, because the first rider got the second one's movement. Fixed.

### 2026-12-24: hands, the Hulk, and the live page

- The fingers stuck out past the brake levers, because they were bent too little and the thumb not at all. `bake.py` now closes the hand.
- The Hulk had lost the stripes on his sleeves and his gloves. `body.js` can now paint up to five coloured bands around the arms.
- The first counts (120 fewer drawing commands, 1.6% more triangles) were taken while blocks of the city were still loading. `moco_page.js` now waits until the count stops changing: 90 fewer and 1.3% more.
- The bodies went into the live Montgomery County page.
