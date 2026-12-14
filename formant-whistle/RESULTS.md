# RESULTS: how many sine tones does a sentence need, which ones, and at how many bits?

Silbo Gomero, the whistled Spanish of La Gomera, keeps sentences understandable with one whistled melody line that
follows the mouth's resonances (formants), mostly the second one, F2. A research note on Silbo by Muninn, Oskar's AI
assistant ([discussion #427](https://github.com/oaustegard/muninn.austegard.com/discussions/427)), proposed a test:
drive a sine oscillator along the F2 track of a sentence spoken by tiny-voca, a small text-to-speech model, and hear
whether it stays intelligible. This experiment runs that test, rebuilds the same sentences from other combinations of
tones (formants, the voice's pitch, the voice's low harmonics), repeats it on recorded Spanish sentences, and prices
each version in bits per second. Every version is on a [listening page](https://austegard.com/experiments/formant-whistle/web/),
a short course in which C-3PO teaches the visitor to understand droids that speak this way.

## Answer

One tone on F2 carries almost nothing, in English or Spanish. Whisper small.en, a speech-recognition model nobody told
the tones are speech, heard 40 English utterances (20 sentences, a female and a male voice) and
got 1 of 318 words from the F2 tone. <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
Multilingual Whisper got 0 of 164 words from 20 Spanish recordings. <!-- @evidence[[results/headline.json#ml_es_T2_words_right]] -->

The low frequencies carry the most. F1 + F2 + F3, the classic sine-wave speech, gave 77.4% of English words; <!-- @evidence[[results/headline.json#small_T123_words_right_pct]] -->
the voice's own harmonics below 1 kHz plus the F2 and F3 tones gave 89.0%. <!-- @evidence[[results/headline.json#small_LH23_words_right_pct]] -->
Spanish was not easier: on the same multilingual model, three tones gave 62.2% of Spanish words <!-- @evidence[[results/headline.json#ml_es_T123_words_right_pct]] -->
against 73.3% of English ones. <!-- @evidence[[results/headline.json#ml_en_T123_words_right_pct]] -->

Three tones take 3,636 bit/s, <!-- @evidence[[results/headline.json#bps_en_T123_q10]] -->
106 times less than the speech as plain 16-bit audio, <!-- @evidence[[results/headline.json#ratio_en_T123_q10]] -->
and Codec2, a speech codec, kept 310 words at 1.2 kbit/s. <!-- @evidence[[results/headline.json#small_C2_words_right]] -->
The tones show what carries the words; they are not an efficient way to send them.

This matches Remez et al. (1981) for untrained listeners. Silbo's single line works for listeners who train for years.

## Findings

1. **One tone on F2 does not carry a sentence.** 1 of 318 English words; <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
   F3 alone 0 <!-- @evidence[[results/headline.json#small_T3_words_right]] -->
   and F1 alone 16. <!-- @evidence[[results/headline.json#small_T1_words_right]] -->
   In 35 of 40 F2 clips Whisper wrote a non-speech sound ("beep beep", "Whistling"), a stock phrase or nothing. <!-- @evidence[[results/headline.json#small_T2_heard_as_nonspeech]] -->
   (Rounds 1–3, `results/scores-small.en.json`)
2. **The low band matters most, and it is more than F1.** The voice's harmonics below 1 kHz plus the F2 and F3
   tones gave 283 of 318 words, <!-- @evidence[[results/headline.json#small_LH23_words_right]] -->
   20 of 40 sentences exact, <!-- @evidence[[results/headline.json#small_LH23_exact]] -->
   against 246 words and 13 exact for three tones. <!-- @evidence[[results/headline.json#small_T123_words_right]] -->
   The low harmonics alone (155 words) <!-- @evidence[[results/headline.json#small_LH_words_right]] -->
   come close to F1 + F2 (188). <!-- @evidence[[results/headline.json#small_T12_words_right]] -->
   Every pair that includes F1 beats F2 + F3 (63). <!-- @evidence[[results/headline.json#small_T23_words_right]] -->
   (Round 2)
3. **Pitch adds rhythm to F1.** The pitch tone alone gave 0 words, <!-- @evidence[[results/headline.json#small_T0_words_right]] -->
   F1 alone 16, and the two together 70. <!-- @evidence[[results/headline.json#small_T01_words_right]] -->
   (Round 2)
4. **The male English voice survives the tones better.** F2 + F3 gave 36.3% of words in the male voice <!-- @evidence[[results/headline.json#small_T23_M2_pct]] -->
   and 1.9% in the female. <!-- @evidence[[results/headline.json#small_T23_F2_pct]] -->
   Three tones: 83.4% <!-- @evidence[[results/headline.json#small_T123_M2_pct]] -->
   against 70.4%. <!-- @evidence[[results/headline.json#small_T123_F2_pct]] -->
   The female voice's pitch (about 270 Hz against 175 Hz) leaves fewer harmonics under 1 kHz and makes its formant
   tracks noisier; this experiment did not separate the two. The two Spanish talkers differ much less: three tones
   gave 61.5% for the female talker <!-- @evidence[[results/headline.json#ml_es_T123_ESF_pct]] -->
   and 59.6% for the male. <!-- @evidence[[results/headline.json#ml_es_T123_ESM_pct]] -->
   (Rounds 2–3)
5. **A larger recognizer gives the same picture** on the first 20 English clips. Whisper medium.en:
   F2 alone 0 of 160 words, <!-- @evidence[[results/headline.json#medium_T2_words_right]] -->
   F1 + F2 + F3 125, <!-- @evidence[[results/headline.json#medium_T123_words_right]] -->
   F1 alone 14. <!-- @evidence[[results/headline.json#medium_T1_words_right]] -->
   (Round 1, `results/scores-medium.en.json`)
6. **The speech itself is clean**, so the losses come from the renderings: 316 of 318 English words <!-- @evidence[[results/headline.json#small_orig_words_right]] -->
   and 160 of 164 Spanish ones. <!-- @evidence[[results/headline.json#ml_es_orig_words_right]] -->
   (Rounds 1–3)
7. **The tones are cheap to send, and a real codec is cheaper.** Coded at 10 cents and 1 dB, three tones take
   3,636 bit/s <!-- @evidence[[results/headline.json#bps_en_T123_q10]] -->
   and LH23 4,490, <!-- @evidence[[results/headline.json#bps_en_LH23_q10]] -->
   85 times less than 384 kbit/s audio. <!-- @evidence[[results/headline.json#ratio_en_LH23_q10]] -->
   At 50 cents and 3 dB three tones take 2,150 bit/s, <!-- @evidence[[results/headline.json#bps_en_T123_q50]] -->
   and the rendered quantized tracks keep their words: 251 of 318 <!-- @evidence[[results/headline.json#small_T123q50_words_right]] -->
   against 246 unquantized. Codec2 at 1,233 bit/s kept 310 words <!-- @evidence[[results/headline.json#bps_en_C2_measured]] -->
   and Opus at 6,876 bit/s kept 315. <!-- @evidence[[results/headline.json#small_OP6_words_right]] -->
   (Round 3, `results/bitrate.json`, `results/codec_bits.json`)
8. **Spanish is not easier for the recognizer.** On multilingual Whisper small, the Spanish recordings kept
   102 of 164 words with three tones <!-- @evidence[[results/headline.json#ml_es_T123_words_right]] -->
   and 140 with LH23; <!-- @evidence[[results/headline.json#ml_es_LH23_words_right]] -->
   the English clips kept 73.3% and 88.4%. <!-- @evidence[[results/headline.json#ml_en_LH23_words_right_pct]] -->
   Every Spanish version without F1 or the low harmonics scored 0, <!-- @evidence[[results/headline.json#ml_es_T23_words_right]] -->
   and all 20 F2-only clips came back as stock phrases such as "Subtítulos realizados por la comunidad de Amara.org". <!-- @evidence[[results/headline.json#ml_es_T2_heard_as_nonspeech]] -->
   Two things differ between the sets, so this does not isolate language: the Spanish clips are real recordings, the
   English ones synthetic, and their tracks cost more bits (4,167 bit/s for three tones). <!-- @evidence[[results/headline.json#bps_es_T123_q10]] -->
   (Round 3, `results/scores-small.json`)

## Method

- **English speech.** tiny-voca (4.5M-parameter TTS) speaks Harvard sentences lists 1 and 2 (IEEE 1969, standard
  test sentences, 20 sentences, 159 words) in its two stock voices, female (named F2 in the model, unrelated to the
  formant) and male (M2), using the ONNX model and `speak.py` from
  [`tiny-voca-voices`](../tiny-voca-voices/RESULTS.md): 40 utterances, 1.9 to 2.8 s each, 24 kHz. `run/synth.py`,
  run sandboxed with no network because the phonemizer is third-party code.
- **Spanish speech.** Sharvard list 1 ([Aubanel, García Lecumberri & Cooke 2014](https://datashare.ed.ac.uk/handle/10283/574),
  CC BY 3.0), the Spanish counterpart of the Harvard sentences: 10 sentences (82 words) recorded by a female and a male
  native talker at 48 kHz, resampled to 24 kHz and trimmed of silence by `run/sharvard.py`: 20 clips, 1.8 to 3.2 s.
- **Tracks.** `run/sine.py`: Praat via parselmouth. Formants by the Burg method, 5 formants below 5500 Hz (female
  voices) or 5000 Hz (male), 25 ms window, 5 ms step; gaps filled by interpolation and a 5-frame median filter. Pitch
  (F0) by Praat's autocorrelation tracker, 60–500 Hz. Frames more than 35 dB below the loudest are silent.
- **Versions.** Each formant tone follows one formant's frequency with continuous phase; its amplitude is the largest
  spectral magnitude within ±150 Hz of that formant in the original (as Remez et al. matched tone amplitude to
  formant energy). T1, T2, T3 are single tones; T12, T13, T23 pairs; T123 all three. T0 is a tone on F0 with the
  amplitude of the first harmonic; T01 adds the F1 tone. LH sums the voice's harmonics (k × F0, phase-locked) below
  1 kHz on voiced frames, each with the spectral magnitude within ±F0/3 of it; LH23 adds the F2 and F3 tones. Every
  version is scaled to the speech's RMS. References: `run/codecs.py` passes the speech through Codec2 1200 (ffmpeg
  libcodec2, 8 kHz) and Opus at a 6 kbit/s target (libopus, voip) and decodes it back.
- **Bits.** `run/bitrate.py`: a version's size is the size of its tracks. Frequencies are quantized in cents
  (hundredths of a semitone) and amplitudes in dB, each coded as the change from the previous 5 ms frame at the
  entropy of those changes over all clips of a language, plus on/off and voicing flags at their conditional entropy.
  The code table is not counted. Two step sizes: 10 cents and 1 dB, near the smallest differences a listener hears,
  and 50 cents and 3 dB. T123 and LH23 were rendered from the quantized tracks and rescored. Codec bit rates are file
  sizes, container included. The baseline is 16-bit PCM at 24 kHz, 384 kbit/s.
- **Listener.** `run/score.py`: faster-whisper small.en (all 40 English clips, every version) and medium.en (list 1,
  first six versions) on English; multilingual small on all 20 Spanish clips and, as a control, on the 40 English
  clips for five versions. int8 on CPU, language given, beam 5, temperature 0, no prompt. Whisper stands in for a
  naive listener. Metrics are words right (sentence words matched in order in the alignment, which ignores inserted
  words) and WER, after lowercasing, folding accents, spelling out numbers under 100 and removing punctuation. A
  transcript that is exactly one of Whisper's stock phrases for non-speech (subtitle credits, "Thanks for watching")
  is scored as empty.
- **Page.** `web/`: a course in six lessons over ten sentences, from LH23 to the single tones, in which C-3PO plays a
  droid, asks for a transcript, then plays the original and offers every version for replay; an examination that plays
  each sentence as one tone (balanced at random), a pair, three tones, LH23, then speech; a table of every version's
  bits and Whisper score; and an explorer that draws the tracks under a playhead. Typing is scored by the longest
  common subsequence of words and compared with Whisper on the same clips. Results stay in the browser (a Copy button
  exports them); on Oskar's devices `?log=1` also sends each guess to the GPU-bridge log repo (`relay.js`).
- **Reproduce.** `run/synth.py` (sandboxed), `run/sharvard.py`, `run/sine.py`, `run/codecs.py`, `run/bitrate.py`,
  `run/score.py small.en`, `medium.en` and `small`, `run/headline.py`, `run/build_web.py`. The WAVs under `audio/` are
  regenerated, not committed; the page ships MP3s.
- **Cost.** No paid calls. Synthesis, rendering and bit counting took seconds to minutes; Whisper medium.en took
  7.0 min on 4 CPUs, and the small models about 2 to 9 s per clip.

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

### Round 3 (2026-12-14): a C-3PO course, Spanish sentences and bit rates

Asked: Oskar: "we should definitely restyle this as a C3PO-led course to understand R2D2 and its fellow droids. It
might also be interesting to have a set of spanish sentences to see if those are easier (for Spanish speakers - I
don't speak spanish)", then "how much does this compress the audio, btw? Would be good to display the compression
ratio of each combo". Rebuilt the page as the course (the F2-only version is R2-D2), added Sharvard list 1, added
Codec2 and Opus references, and measured bits per second for every version. No prediction was written down before
scoring.

| version | bit/s (10 cents) | × smaller | small.en, English | small, English | small, Spanish |
|---|---|---|---|---|---|
| speech | 384,000 | 1 | 316/318 | 314/318 | 160/164 |
| Opus 6k | 6,876 | 56 | 315 | | 153 |
| Codec2 1200 | 1,233 | 312 | 310 | | 144 |
| low harmonics + F2 + F3 | 4,490 | 86 | 283 | 281 | 140 |
| F1 + F2 + F3 | 3,636 | 106 | 246 | 233 | 102 |
| F1 + F2 | 2,510 | 153 | 188 | 162 | 68 |
| low harmonics | 2,116 | 181 | 155 | 141 | 66 |
| F2 | 1,247 | 308 | 1 | | 0 |

Bits and ratios in the table are English; Spanish tracks cost 9 to 36% more. Quantizing three tones to 50 cents and
3 dB gave 251 words and at 10 cents 255, against 246 unquantized; LH23 gave 278 and 279 against 283. Multilingual
Whisper hallucinated "Subtítulos realizados por la comunidad de Amara.org" on most Spanish single-tone clips, and its
"de" and "la" scored 6% of words, so stock phrases are now scored as empty; rescoring moved English F2 from 2 words
to 1 and F2 + F3 from 64 to 63. The first scoring pass was stopped and resumed, so small.en's run time is not
recorded.
