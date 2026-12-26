# model-ear: predicting what a person will hear in eight audio illusions

This is a simulated human ear. It takes a sound file and estimates what a listener would report: a pitch, a
direction, a tone that is not in the recording. Muninn, Oskar Austegard's AI assistant, cannot hear, and built it to
find out how much of hearing can be replaced by measurement.

The ear has listened to eight audio illusions, and its answers were written down on 2026-12-26, before anyone voted.
A listener plays the same eight sounds on a private web page, answers a multiple-choice question about each, and only
then sees the ear's answer. **Status: waiting for the first votes.**

**Spoilers:** the table under Predictions gives the ear's answers. Read it after voting.

## Test against known human results

| Sound | What people hear | What the ear hears |
|---|---|---|
| 200, 300 and 400 Hz together | 100 Hz, the missing fundamental | 100.0 Hz |
| 220, 320 and 420 Hz together | about 106 Hz, from the rule fitted to listeners in [Cartwright et al.](https://arxiv.org/abs/chao-dyn/9505001) | 105.7 Hz |
| noise plus a copy of itself 5 ms later | 200 Hz, one over the delay | 199.6 Hz |
| a 49 to 82 Hz bass note, then its harmonics at the same power | the harmonics are louder (one listener, Oskar) | the harmonics are louder |
| the faint third tone the inner ear adds to two tones 10% apart | 14 to 17 dB below the two tones ([Goldstein 1967](https://doi.org/10.1121/1.1910396)) | 31 to 38 dB below |

The ear misses on the last row: it hears that added tone about 20 dB too faintly.

## Predictions

The first column is the name to give `listen.py`.

| Name | Sound | What the ear hears |
|---|---|---|
| `stairs` | Six notes of three tones each. The tones climb while the fundamental they share, which is absent, falls | Both: pitch by timing falls from 267 to 176 Hz, pitch by place climbs. Listeners differ here, so the vote is not scored |
| `dying` | One 110 Hz plucked string through a speaker that passes nothing below 300 Hz | 110 Hz until 2.8 s, then 330 Hz, once only the third harmonic is left |
| `ghost` | One steady tone and one falling towards it | A third tone, rising. The inner ear creates it |
| `holes` | A gliding tone with gaps, played once with the gaps silent and once with noise in them | An unbroken tone in the version with noise |
| `zwicker` | Noise with a missing band, then silence. Many people hear a faint tone in the silence | Nothing. This is probably wrong, because the simulated nerves do not tire with use |
| `echo` | One click repeated faster and faster, from 3 to 150 times a second. The listener marks when it turns into a note | No answer. The ear reports a pitch down to the slowest rate it is told to search, so the page uses the 30 clicks a second [measured on people](https://www.pdn.cam.ac.uk/node/469) |
| `huggins` | Noise in both ears, with a narrow band shifted in phase in one of them ([Huggins pitch](https://en.wikipedia.org/wiki/Dichotic_pitch)) | Five notes in the right order, each within 5% of its true frequency |
| `pluck` | The plucked string described in the next section | Five notes in the right order, each within 3% |

## The string between the ears

`pluck` is a new variant of Huggins pitch. Through one earphone a listener should hear steady noise. Through both,
the model predicts a tune played on a plucked string, which exists only in the difference between the two sides.

The left side is white noise. The right side is the same noise, passed through one all-pass filter per harmonic.
Each filter turns the phase through a full circle in a narrow band around its harmonic and leaves the loudness alone.
The bands shrink to nothing as the note fades, sooner for the higher harmonics, the way a real string loses its brightness.

The filters are built from rotations (a normalised lattice), so the right side remains white noise while they move.
`check_white.js` tests this by looking for repetition at the note's period, over 400 different noises. The right side
alone gave a correlation of -0.0006 ± 0.0006, which is no detectable repetition. The two sides added together gave
-0.0090 ± 0.0006, so the check can detect the string where it is present.

Listeners are known to hear a pitch from several phase-shifted harmonics at once
([complex Huggins pitch](https://pmc.ncbi.nlm.nih.gov/articles/PMC2869036)).

## Model structure

A filter for the middle ear feeds 48 points along a simulated cochlea, which compresses loud sounds and distorts
(the DRNL model, Lopez-Poveda and Meddis 2001). Three measurements follow:

- **Pitch by timing:** how often the pattern of nerve activity repeats.
- **Pitch by place:** which part of the cochlea vibrates most.
- **Difference between the ears:** what is left in each frequency band after lining up the two sides and subtracting one from the other.

It has no memory, attention or expectation.

## Files and commands

| File | What it does |
|---|---|
| `synth.js` | makes the eight sounds as arrays of samples, for both the web page and the ear |
| `dump.js` | writes those samples to disk for Python |
| `ear.py` | the simulated ear |
| `calibrate.py` | runs the test against known human results, in about 6 seconds |
| `listen.py` | prints, as JSON, the ear's answer and a spectrogram-like picture for each sound named |
| `check_white.js` | tests that the right side of `pluck` is white noise |

```sh
python3 calibrate.py
python3 listen.py dying ghost > answers.json
node check_white.js
```

They need Python with numpy and scipy, and Node.
