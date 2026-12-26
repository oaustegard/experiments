# model-ear: predicting what a listener will hear

Claude cannot hear, so this experiment builds a simulated ear, uses it to predict what a person will hear in
eight audio illusions, and scores the predictions against blind votes. **Status: in progress.** The ear is
built and its predictions are fixed; no person has voted yet.

## What is here

| File | What |
|---|---|
| `synth.js` | the eight sounds as plain sample arrays, so a browser page and the ear get identical audio |
| `ear.py` | middle ear, compressive cochlea (DRNL, Lopez-Poveda and Meddis 2001), hair cells, pitch by timing (summary autocorrelation), excitation by place, and a binaural stage (equalisation-cancellation) |
| `calibrate.py` | the ear's own hearing test, against known human results |
| `listen.py` | writes the ear's prediction and picture for each sound |
| `check_white.js` | tests that the plucks hidden between the ears leave each ear with plain white noise |

Run `python3 calibrate.py` (6 s), `node check_white.js`, and `python3 listen.py stairs dying ghost holes zwicker echo huggins pluck`.
Needs numpy, scipy and Node.

## The ear's hearing test

| Sound | People | Ear |
|---|---|---|
| 200, 300, 400 Hz | 100 Hz | 100.0 Hz |
| 220, 320, 420 Hz | about 106 Hz (pitch-shift rule) | 105.7 Hz |
| noise plus itself 5 ms later | 200 Hz | 199.6 Hz |
| bass note against its harmonics 3 to 6 at equal RMS | harmonics louder | harmonics louder, at 49, 65 and 82 Hz |
| cubic difference tone at f2/f1 = 1.10 | 14 to 17 dB below the tones (Goldstein 1967) | 31 to 38 dB below |

The last row is a failure. The ear hears difference tones 15 to 20 dB too faintly, so its "yes" on that sound is
conservative.

## Predictions, fixed 2026-12-26

| Sound | The ear hears |
|---|---|
| three partials climbing over a falling common fundamental | pitch by timing falls from 267 to 176 Hz; the place of excitation climbs |
| a 110 Hz Karplus-Strong string through a steep 300 Hz high-pass | 110 Hz until 2.8 s, then 330 Hz, when only the third harmonic is left |
| two tones, the upper one falling | a third tone, rising |
| a gliding tone whose holes are filled with noise | no evidence of a break |
| notched noise, then silence (Zwicker tone) | nothing; expected to be wrong, because the model has no adaptation |
| one click repeated 3 to 150 times a second | no prediction of its own; 30 a second is borrowed from Pressnitzer et al. 2001 |
| Huggins pitch, five notes | all five in order, within 5% |
| a plucked string made of phase differences between two noises | all five notes in order, within 3% |

Two things changed on the way. The dying string first used a 270 Hz high-pass, and the ear reported 110 Hz
throughout because the second harmonic leaked through. The echo sweep was meant to be a prediction, but the ear
follows the repetition as a pitch down to whatever rate it is allowed to search, so it cannot place the boundary.

## The string between the ears

Both ears get the same white noise. The right ear's copy passes through one second-order all-pass filter per
harmonic, whose 360-degree phase turn narrows to nothing as the note decays, sooner for higher harmonics. The filter is a
normalised lattice, a chain of rotations, so white Gaussian noise stays white while the coefficients move. Over 400 noise
seeds the autocorrelation at the note's period was -0.0006 ± 0.0006 in the plucked ear, and -0.0090 ± 0.0006 when
the two ears were summed. It extends complex Huggins pitch ([PMC2869036](https://pmc.ncbi.nlm.nih.gov/articles/PMC2869036));
one search for a plucked version found none.
