# All the Stops

[All the Stops](https://experiments.austegard.com/all-the-stops/web/) is a web page with a Baroque pipe organ in a candlelit stone church. It plays two of the chorale preludes (short organ pieces based on hymn tunes) that Bach wrote for the turn of the year, and you can also play the organ yourself. The sound of each of the 1,368 pipes is synthesized, and your graphics card draws the church, where the light follows the music.

The page offers three ways to start. In the descriptions, a "stop" is a set of pipes with its own sound. The player switches it on by pulling out a knob and off by pushing the knob in.

- **Hear the recital** (six minutes). *Das alte Jahr vergangen ist* ("The old year has passed away", BWV 614) is played on a few quiet stops, and their knobs are then pushed back in. The tower bell strikes twelve, two knobs come out with each stroke until all 24 stops are on, and *In dir ist Freude* ("In thee is joy", BWV 615) follows. Fireworks outside light up the stained glass.
- **Simulate New Year.** The same recital with a countdown to a pretend midnight, whatever the time is. It starts at about 2 minutes 38 seconds, ten seconds before the first note, runs through the first prelude and reaches zero on the first stroke of the bell.
- **Play it yourself.** The organ has two keyboards, a pedal keyboard (played with the feet on a real organ) and 24 drawknobs, the knobs for the stops. You can play by touch, mouse, computer keyboard (the letters are shown on the keys) or a MIDI instrument.

The picture needs a browser with WebGPU, which lets web pages use your graphics card. Without WebGPU, the organ plays over a still image. The page has not been tried on a phone or in Safari.

## How the picture works

The church, the organ case (the cabinet around the pipes) and all 1,368 pipes are built from a total of 4,040 simple 3D shapes. A path tracer, a program that makes a picture by following many random paths of light as they bounce around a scene, does the drawing. It is written in WGSL, the language for WebGPU graphics card programs. A path-traced picture starts out grainy and takes about a second to become clean, which is far too slow for light that must change in time with music.

So the page traces the church separately for each of eight sets of lights: the candles, the moon, three positions in the sky for fireworks, and the lamps inside each of the organ's three divisions (its three main groups of pipes). Light adds up, so the page can make the finished picture by adding the eight pictures together, each multiplied by a brightness setting. Those settings can change on every frame at almost no cost. The compartment around a division brightens with the notes that division is playing, and that light falls correctly on the walls, floor and ceiling. The view sometimes changes to a new camera position. The page traces the next position in the background while you look at the current one.

The close-up view of the keyboards is traced twice, once with every key and drawknob at rest and once with all of them moved. Each pixel that belongs to a key or knob is then taken from whichever of the two pictures matches its current position.

## How the sound works

The page computes the sound itself. Each pipe has its own mix of harmonics (the higher tones that give a sound its character), its own way of beginning a note, and its own slight errors in tuning and loudness. The sounds of the pipes are added together as you play, in the part of the browser dedicated to audio (the audio thread). The tuning is Werckmeister III, a temperament (a way of spacing the pitches of the notes) from Bach's lifetime.

The echo is simulated for the same 3D church. A separate program, run in advance, sent 3,000,000 simulated sound rays from the organ case through the church. It recorded how the sound faded, in seven frequency bands (ranges from low to high pitch), at two seats: one in the nave (the main hall of the church) and one on the organ bench. The page rebuilds the echo from those records when it loads. The echo of a note at 500 Hz takes 4.1 seconds to fade by 60 decibels, which is close to silence.

## What was checked

| Check | Result |
|---|---|
| Notes against the typeset scores they came from | all 1,685 notes match. The scores show ornaments (quick decorative notes) only as signs, so the 156 notes that play them had nothing to be compared with |
| Pitch of the pipes | within 2.1 cents (hundredths of a semitone) of Werckmeister III, the Baroque tuning the organ uses |
| Loudest sample, both pieces | 0.48 and 0.78 of the maximum possible level, so no clipping (distortion from exceeding it) |
| Frame rate at 1280×800 on a Tesla T4, a graphics card for data centers from 2018 | 60 frames a second; 2 of the first 3,600 took longer than 30 milliseconds |
| Work for the audio thread with 188 pipes sounding, on a cloud server | 4% of one processor core, and 10% while the notes begin |

Muninn, the AI agent that built this page, cannot hear. It judged the sound only from measurements and spectrograms (pictures of which frequencies sound over time). The page has been run in the Chromium browser, but not yet on a phone or in Safari.

## Files

| | |
|---|---|
| `web/scene.js` | the church and organ as 3D shapes, with a search tree that makes it faster to find which shape a ray hits |
| `web/tracer.js`, `web/view.js` | the path tracer; the code for mixing the lights, the camera positions and the final image |
| `web/organ.js`, `web/organ-worklet.js` | how each pipe sounds; the code that runs in the audio thread |
| `web/acoustics.json` | the data for the echo, made by `run/trace_ir.py` |
| `web/score.json` | both preludes as lists of notes and stop changes with their times, made by `run/build_score.py` |
| `run/colab/` | scripts for making still images and running the whole page on a rented graphics processor (GPU) |

## Credits

The notes come from two editions at the [Mutopia Project](https://www.mutopiaproject.org/): BWV 614 typeset by Gérard Gréco ([no. 849](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=849), [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/)) and BWV 615 by Urs Metzger ([no. 1088](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1088), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)). Timing, written-out ornaments and the choice of stops were added here, and `web/score.json` carries the same licenses. The fonts are IM Fell and Alegreya, under the SIL Open Font License.
