# RESULTS: how many sine tones does an English sentence need, and which ones?

Silbo Gomero, the whistled Spanish of La Gomera, keeps sentences understandable with one whistled melody line that
follows the mouth's resonances (formants), mostly the second one, F2. A research note on Silbo by Muninn, Oskar's AI
assistant ([discussion #427](https://github.com/oaustegard/muninn.austegard.com/discussions/427)), proposed a test:
drive a sine oscillator along the F2 track of a sentence spoken by tiny-voca, a small text-to-speech model, and hear
whether it stays intelligible. This experiment runs that test, then rebuilds the same sentences from other
combinations of tones (formants, the voice's pitch, the voice's low harmonics) to see which parts carry the words.
All versions are on a [listening page](https://austegard.com/experiments/formant-whistle/web/) with a self-test.

## Answer

One tone on F2 carries almost nothing. Whisper small.en, a speech-recognition model nobody told the tones are speech,
got 2 of 318 words from it across 40 utterances (20 sentences, each in a female and a male voice). <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
In 32 of 40 it wrote "beep beep", "Whistling" or nothing. <!-- @evidence[[results/headline.json#small_T2_heard_as_nonspeech]] -->

The low frequencies carry the most. F1 + F2 + F3, the classic sine-wave speech, gave 77.4% of words. <!-- @evidence[[results/headline.json#small_T123_words_right_pct]] -->
Replacing the F1 tone with the voice's own harmonics below 1 kHz gave 89.0%. <!-- @evidence[[results/headline.json#small_LH23_words_right_pct]] -->
Those harmonics alone gave 48.7%, <!-- @evidence[[results/headline.json#small_LH_words_right_pct]] -->
while F2 + F3 without anything low gave 20.1%. <!-- @evidence[[results/headline.json#small_T23_words_right_pct]] -->
Of the single tones, F1 did best (5.0%), as Oskar heard. <!-- @evidence[[results/headline.json#small_T1_words_right_pct]] -->
The male voice did better on every tone version.

This matches Remez et al. (1981): single tones unintelligible to naive listeners (under 5%, per
[Saldaña et al. 1996](https://www.isca-archive.org/icslp_1996/saldana96_icslp.html)), three tones intelligible.
Silbo's one line works because its listeners train for years, and trained listeners of whistled Turkish still get
only about 70% of isolated words ([Meyer et al. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8490682)). One
person has taken the test (Oskar: part of a sentence from F1 + F2, 7 of 8 words with F3 added).

## Findings

1. **One tone on F2 does not carry a sentence.** 2 of 318 words; <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
   F3 alone 0 <!-- @evidence[[results/headline.json#small_T3_words_right]] -->
   and F1 alone 16. <!-- @evidence[[results/headline.json#small_T1_words_right]] -->
   Most transcripts of single tones name a non-speech sound or are stock hallucinations ("We'll be right back.").
   (Rounds 1–2, `results/scores-small.en.json`)
2. **The low band matters most, and it is more than F1.** The voice's harmonics below 1 kHz plus the F2 and F3
   tones gave 283 of 318 words, <!-- @evidence[[results/headline.json#small_LH23_words_right]] -->
   20 of 40 sentences exact, <!-- @evidence[[results/headline.json#small_LH23_exact]] -->
   against 246 words and 13 exact for three tones. <!-- @evidence[[results/headline.json#small_T123_words_right]] -->
   The low harmonics alone (155 words) <!-- @evidence[[results/headline.json#small_LH_words_right]] -->
   come close to F1 + F2 (188). <!-- @evidence[[results/headline.json#small_T12_words_right]] -->
   Every pair that includes F1 beats F2 + F3. (Round 2)
3. **Pitch adds rhythm to F1.** The pitch tone alone gave 0 words, <!-- @evidence[[results/headline.json#small_T0_words_right]] -->
   F1 alone 16, and the two together 70. <!-- @evidence[[results/headline.json#small_T01_words_right]] -->
   (Round 2)
4. **The male voice survives the tones better.** F2 + F3 gave 36.3% of words in the male voice <!-- @evidence[[results/headline.json#small_T23_M2_pct]] -->
   and 2.5% in the female. <!-- @evidence[[results/headline.json#small_T23_F2_pct]] -->
   Three tones: 83.4% <!-- @evidence[[results/headline.json#small_T123_M2_pct]] -->
   against 70.4%. <!-- @evidence[[results/headline.json#small_T123_F2_pct]] -->
   The female voice's pitch (about 270 Hz against 175 Hz) leaves fewer harmonics under 1 kHz and makes
   its formant tracks noisier; this experiment did not separate the two. (Round 2)
5. **A larger recognizer gives the same picture** on the first 20 clips. Whisper medium.en: F2 alone 0 of 160 words, <!-- @evidence[[results/headline.json#medium_T2_words_right]] -->
   F1 + F2 + F3 125, <!-- @evidence[[results/headline.json#medium_T123_words_right]] -->
   F1 alone 14. <!-- @evidence[[results/headline.json#medium_T1_words_right]] -->
   (Round 1, `results/scores-medium.en.json`)
6. **The speech itself is clean**, so the losses come from the renderings: 316 of 318 words. <!-- @evidence[[results/headline.json#small_orig_words_right]] -->
   (Rounds 1–2)

## Method

- **Speech.** tiny-voca (4.5M-parameter TTS) speaks Harvard sentences lists 1 and 2 (IEEE 1969, standard test
  sentences, 20 sentences, 159 words) in its two stock voices, female (named F2 in the model, unrelated to the
  formant) and male (M2), using the ONNX model and `speak.py` from
  [`tiny-voca-voices`](../tiny-voca-voices/RESULTS.md): 40 utterances, 1.9 to 2.8 s each, 24 kHz. `run/synth.py`,
  run sandboxed with no network because the phonemizer is third-party code.
- **Tracks.** `run/sine.py`: Praat via parselmouth. Formants by the Burg method, 5 formants below 5500 Hz (female
  voice) or 5000 Hz (male), 25 ms window, 5 ms step; gaps filled by interpolation and a 5-frame median filter. Pitch
  (F0) by Praat's autocorrelation tracker, 60–500 Hz. Frames more than 35 dB below the loudest are silent.
- **Versions.** Each formant tone follows one formant's frequency with continuous phase; its amplitude is the largest
  spectral magnitude within ±150 Hz of that formant in the original (as Remez et al. matched tone amplitude to
  formant energy). T1, T2, T3 are single tones; T12, T13, T23 pairs; T123 all three. T0 is a tone on F0 with the
  amplitude of the first harmonic; T01 adds the F1 tone. LH sums the voice's harmonics (k × F0, phase-locked) below
  1 kHz on voiced frames, each with the spectral magnitude within ±F0/3 of it; LH23 adds the F2 and F3 tones. Every
  version is scaled to the speech's RMS.
- **Listener.** `run/score.py`: faster-whisper small.en (all 40 clips, every version) and medium.en (list 1 only,
  first six versions), int8 on CPU, English, beam 5, temperature 0, no prompt. Whisper stands in for a naive
  listener. Metrics are words right (sentence words matched in order in the alignment, which ignores inserted
  words) and WER, after lowercasing, spelling out numbers under 100 and removing punctuation.
- **Page.** `web/`: a self-test plays each sentence as one tone (F1, F2 or F3, balanced at random), a pair (balanced),
  three tones, LH23, then speech, asking for a transcript after each, then offers every version for replay. An
  explorer draws the tracks under a playhead. The page scores typing by the longest common subsequence of words and
  compares it with Whisper on the same clips. Results stay in the browser (a Copy button exports them); on Oskar's
  devices `?log=1` also sends each guess to the GPU-bridge log repo (`relay.js`).
- **Reproduce.** `run/synth.py` (sandboxed), `run/sine.py`, `run/score.py small.en` and `medium.en`,
  `run/headline.py`, `run/build_web.py`. The WAVs under `audio/` are regenerated, not committed; the page ships MP3s.
- **Cost.** No paid calls. Synthesis and rendering took seconds; Whisper small.en 12.7 min in all and medium.en
  7.0 min on 4 CPUs.

## Log

### Round 1 (2026-12-14): the F2 tone and sine-wave speech, scored by Whisper

Asked: Oskar pointed at discussion #427's suggested test. Ran the method above. Predicted before scoring: F2 alone
near zero for Whisper (the human literature puts single tones under 5%), three tones well above half.

| version | small.en words right | exact | medium.en words right | exact |
|---|---|---|---|---|
| speech | 160/160 | 20/20 | 158/160 | 18/20 |
| F1 + F2 + F3 | 126/160 | 7/20 | 125/160 | 3/20 |
| F1 + F2 | 84/160 | 1/20 | 82/160 | 0/20 |
| F2 | 0/160 | 0/20 | 0/160 | 0/20 |
| F1 | 4/160 | 0/20 | 14/160 | 0/20 |
| F3 | 0/160 | 0/20 | 0/160 | 0/20 |

Both predictions held. The F2 tone reads as whistling to Whisper; sine-wave speech keeps most of the words.
Prior art found in two searches: Remez, Rubin, Pisoni & Carrell, "Speech perception without traditional speech
cues", Science 212:947 (1981); Saldaña, Pisoni, Fellowes & Remez, ICSLP 1996 (single tones under 5%); the Roberts
and Summers line of work on tonal F2 with competitors
([PMC4445382](https://pmc.ncbi.nlm.nih.gov/articles/PMC4445382)). Did not find a study scoring an ASR system on
sine-wave speech in those searches.

### Round 2 (2026-12-14): pairs, pitch and the low band

Asked: Oskar took the test and got part of the first sentence from F1 + F2 and 7 of 8 words with F3 added. He heard F1
alone as more intelligible than F2 or F3 and asked for "more low-frequency waves", F2 + F3 and F1 + F3, and a way to
replay every version after each sentence. Added Harvard list 2 (so a retest uses unheard sentences), the versions T13,
T23, T0, T01, LH and LH23, and number spelling in the scorer (Whisper wrote "50" for "fifty"); every stored
transcript was rescored, which moved medium.en's speech score from 158 to 159 of 160. Predicted before scoring: LH
above T1 by a wide margin, LH23 at least level with T123, T23 below T12.

| version | small.en words right (40 clips, 318 words) | exact | female | male |
|---|---|---|---|---|
| speech | 316 | 38 | 99.2% | 99.2% |
| low harmonics + F2 + F3 | 283 | 20 | 84.6% | 93.4% |
| F1 + F2 + F3 | 246 | 13 | 70.4% | 83.4% |
| F1 + F2 | 188 | 6 | 45.4% | 72.0% |
| low harmonics | 155 | 1 | 34.0% | 63.7% |
| F1 + F3 | 92 | 1 | | |
| F0 + F1 | 70 | 0 | | |
| F2 + F3 | 64 | 0 | 2.5% | 36.3% |
| F1 | 16 | 0 | | |
| F2 | 2 | 0 | | |
| F3, F0 | 0 | 0 | | |

All three predictions held. Oskar's ear matched Whisper on the single tones: F1 is the only one that gives any words.
The female voice's F2 + F3 is the outlier: Whisper wrote "beep beep" for most of those clips.
