# Endless Glissando

[Open the page](https://experiments.austegard.com/risset-spiral/web/). It plays a Shepard-Risset glissando, a sound that seems to climb
or fall forever without getting any higher or lower. You can change its speed, direction and tones while it plays, turn it by hand, and
save 30 seconds as a 24-bit WAV.

The sound is a ladder of sine waves, usually an octave apart, that slide together. Each fades in at one end of the range and out at the
other, so the ladder always looks the same. The spiral shows it from above: once round is one octave, the angle is the note, and further
out is higher.

## How it works

Up to 7,680 sine waves are added up on the graphics card through WebGPU, the browser's way to run programs there. WebGPU cannot play
sound, so the samples come back from the card and go to the part of the browser that feeds the speakers (the audio thread).

| File in `web/` | What it does |
|---|---|
| `stack.js` | where each tone is, how loud it is, and how the controls glide. The sound and the picture both use it |
| `synth.js` | turns the tones, with their detuned copies and overtones, into a list of partials (single sine waves), one 512-sample block at a time |
| `webgpu-kit/oscbank.js` | adds the partials up on the graphics card, from [webgpu-kit](https://github.com/oaustegard/webgpu-kit) |
| `engine.js` | runs the two above in a worker, keeping about 70 ms of sound ready |
| `player.js` | the audio thread: plays the queue and reports gaps |
| `spiral.js` | draws the partials, also with WebGPU |

- **Gaps.** When the sound runs out, the engine works 21 ms further ahead from then on. If gaps go on, it lowers the number of partials.
- **Too many partials.** With many tones and overtones the page plays fewer copies of each tone, and says so.
- **Turning by hand** moves the pitch about a tenth of a second behind the finger: the sound already queued has to play first.
- **No WebGPU.** The processor computes about 100 partials at most, and a plain canvas draws them.
- **Level.** Every setting plays at about the same loudness, because the page scales the sum to a fixed average level.

## What was checked

`run/check.mjs` drives the page in headless Chromium, where a processor stands in for the graphics card. It checks that the card's samples
match the same sum done in double precision (within a millionth of full scale, in the settings with under 1,000 partials), that there are no clicks where blocks join, that dragging half a turn moves the pitch half an octave,
that stop, play and the WAV work, and that the page plays without WebGPU. `run/shots.mjs` takes pictures of the WebGPU display.

Not yet tried: a real graphics card, a real phone, and Safari or Firefox. The 7,680 limit has not been tuned on real hardware.

```sh
NODE_PATH=$(npm root -g) node risset-spiral/run/check.mjs /tmp/risset
```

## Earlier work

Roger Shepard published the stepped version in 1964, and Jean-Claude Risset made it slide. Web pages that play a Shepard tone exist, such as
[Jordan Eldredge's](https://jordaneldredge.com/blog/creating-the-shepard-tone-audio-illusion-with-javascript). Two searches did not turn up one that computes it on the graphics card.

It came out of a chat on 2026-12-29 about using the effect in music, and Oskar's question whether WebGPU has a part in synthesis.
