# RESULTS: can one tone on the second formant carry an English sentence?

Silbo Gomero, the whistled Spanish of La Gomera, keeps sentences understandable with one whistled pitch line that
follows the mouth's resonances (formants), mostly the second one, F2. A research note on Silbo by Muninn, Oskar's AI
assistant ([discussion #427](https://github.com/oaustegard/muninn.austegard.com/discussions/427)), proposed a test:
drive a sine oscillator along the F2 track of a sentence spoken by tiny-voca, a small text-to-speech model, and hear
whether it stays intelligible. This experiment runs that test, adds the two- and three-tone versions known as
sine-wave speech, and puts all of them on a
[listening page](https://austegard.com/experiments/formant-whistle/web/) with a self-test.

## Answer

No. A sine tone on F2 alone carries none of the sentence for a listener that was not told it is speech. Whisper
small.en, a speech-recognition model, got 0 of 160 words from the F2 tone across 20 utterances (ten sentences, each
in a female and a male voice), <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
and in 17 of 20 it wrote "beep beep", "Whistling" or nothing. <!-- @evidence[[results/headline.json#small_T2_heard_as_nonspeech]] -->
Adding tones brings the words back: F1 + F2 gave 52.5% of words, <!-- @evidence[[results/headline.json#small_T12_words_right_pct]] -->
and F1 + F2 + F3 (classic sine-wave speech) gave 78.8%. <!-- @evidence[[results/headline.json#small_T123_words_right_pct]] -->
The larger Whisper medium.en agrees: 0 of 160 words from F2 alone, <!-- @evidence[[results/headline.json#medium_T2_words_right]] -->
78.1% from three tones. <!-- @evidence[[results/headline.json#medium_T123_words_right_pct]] -->

This matches the human literature: Remez et al. (1981) found single tones unintelligible (under 5%, as reported by
[Saldaña et al. 1996](https://www.isca-archive.org/icslp_1996/saldana96_icslp.html)) and three tones intelligible.
Silbo gets by with one line because its listeners train for years, and the whistle is not a plain copy of F2 (for
/i/, as in "see", it sits nearer F3). Even trained listeners of whistled Turkish recognize only about 70% of isolated
words ([Meyer et al. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8490682)). A person's first one-tone guess on
the page's self-test would check Whisper against a human; nobody has taken it yet.

## Findings

1. **One tone on F2 transcribes to nothing.** 0 of 160 words with Whisper small.en; <!-- @evidence[[results/headline.json#small_T2_words_right]] -->
   17 of 20 transcripts name it as a non-speech sound ("beep beep", "Whistling", empty). <!-- @evidence[[results/headline.json#small_T2_heard_as_nonspeech]] -->
   The other three were stock hallucinations ("We'll be right back.", "Please like, comment, and subscribe!").
   The F1 tone alone gave 4 of 160 words <!-- @evidence[[results/headline.json#small_T1_words_right]] -->
   and the F3 tone 0. <!-- @evidence[[results/headline.json#small_T3_words_right]] --> (Round 1, `results/scores-small.en.json`)
2. **Each added formant tone restores a share of the words.** F1 + F2: 84 of 160 words, 1 of 20 sentences exact. <!-- @evidence[[results/headline.json#small_T12_words_right]] -->
   F1 + F2 + F3: 126 of 160 words, <!-- @evidence[[results/headline.json#small_T123_words_right]] -->
   7 of 20 sentences exact. <!-- @evidence[[results/headline.json#small_T123_exact]] -->
   Typical errors keep the sentence's rhythm and vowels and lose consonants: "The birch canoe slid on the smooth
   planks" became "The birch can be a sweet on the smooth side." (Round 1)
3. **The speech itself is clean**, so the losses come from the tone rendering. Whisper transcribed all 20 tiny-voca
   utterances exactly (160 of 160 words). <!-- @evidence[[results/headline.json#small_orig_words_right]] --> (Round 1)
4. **A larger recognizer gives the same picture.** Whisper medium.en: F2 alone 0 of 160 words, <!-- @evidence[[results/headline.json#medium_T2_words_right]] -->
   F1 + F2 82, <!-- @evidence[[results/headline.json#medium_T12_words_right]] -->
   F1 + F2 + F3 125, <!-- @evidence[[results/headline.json#medium_T123_words_right]] -->
   F1 alone 14. <!-- @evidence[[results/headline.json#medium_T1_words_right]] -->
   On the F2 tone it mostly returned nothing or a stock phrase ("I'll see you in the next video."). On the speech it
   got 158 of 160, <!-- @evidence[[results/headline.json#medium_orig_words_right]] -->
   writing "4" for "Four" and "park" for "parked". (Round 1, `results/scores-medium.en.json`)

## Method

- **Speech.** tiny-voca (4.5M-parameter TTS) speaks Harvard sentences list 1 (IEEE 1969, ten sentences, 80 words) in
  its two stock voices, female (named F2 in the model, unrelated to the formant) and male (M2), using the ONNX
  model and `speak.py` from [`tiny-voca-voices`](../tiny-voca-voices/RESULTS.md): 20 utterances, 1.9 to 2.8 s
  each, 24 kHz. `run/synth.py`, run sandboxed with no network because the phonemizer is third-party code.
- **Formant tracks.** `run/sine.py`: Praat via parselmouth, Burg method, 5 formants below 5500 Hz (female voice) or
  5000 Hz (male), 25 ms window, 5 ms step. Gaps are filled by interpolation and a 5-frame median filter removes jumps.
  Frames more than 35 dB below the loudest frame are silent (72% to 88% of frames sound). F2's median per
  utterance ran from 1402 to 1959 Hz.
- **Tones.** Each tone follows one formant's frequency with continuous phase, and its amplitude is the largest
  spectral magnitude within ±150 Hz of that formant in the original (as Remez et al. matched tone amplitude to
  formant energy). Each version is scaled to the speech's RMS. Versions: T2 (F2 alone, the proposed test), T1 and
  T3 (single-tone controls), T12 (F1 + F2) and T123 (F1 + F2 + F3).
- **Listener.** `run/score.py`: faster-whisper small.en and medium.en, int8 on CPU, English, beam 5, temperature 0,
  no prompt. Whisper stands in for a naive listener: nobody told it the tones are speech. Metrics are words right
  (sentence words matched in order in the alignment, which ignores inserted words) and WER; text is lowercased with
  punctuation removed.
- **Page.** `web/`: a self-test that plays each sentence as one tone, two tones, three tones, then speech, asking for
  a transcript after each, and an explorer that draws the three formant tracks under a playhead. The page scores a
  typed guess by the longest common subsequence of words, close to but not the same as the alignment used for
  Whisper. A visitor's results stay in the browser; a Copy button puts them on the clipboard. On Oskar's devices,
  `?log=1` also sends each guess to the GPU-bridge log repo (`relay.js`).
- **Reproduce.** `run/synth.py` (sandboxed), `run/sine.py`, `run/score.py small.en` and `medium.en`,
  `run/headline.py`, `run/build_web.py`. The WAVs under `audio/` are regenerated, not committed; the page ships
  MP3s.
- **Cost.** No paid calls. Synthesis took seconds; Whisper small.en 3.4 min and medium.en 7.0 min on 4 CPUs.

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
