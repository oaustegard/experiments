# RESULTS: TinyASR on the CPU as an engine in Anything to Text

## Answer

**Question:** is Telegram's TinyASR good enough to be what Anything to Text uses when the browser has no WebGPU, in place of Whisper base? (TinyASR is a set of 4-bit speech models for 75 languages with a WebAssembly build. Anything to Text is austegard.com's transcription page.)

**Yes, and it has been the default there since 2026-12-31.** On 600 LibriSpeech clips its word error rate (WER) matches that of full-precision Whisper base: 7.66% against 7.96%, a difference whose 95% interval includes zero. <!-- @evidence[[results/wer.json#librispeech.tinyasr_beam4]] --> <!-- @evidence[[results/wer.json#librispeech.whisper_base]] --> On 100 FLEURS clips each of Norwegian, French, German and Spanish it makes between about a quarter and a half as many errors as base. In the page, on one CPU thread, it transcribes 35 s of English in 3.1 s, where base takes 29 s. <!-- @evidence[[results/page-speed.json#runs.0.median_s]] --> The first run downloads 37 to 47 MB, depending on the language; base's ONNX files are 187 MB. <!-- @evidence[[results/footprint.json#whisper_base_onnx_mb]] -->

With WebGPU the default stays Whisper large-v3-turbo, which is more accurate in English, French, German and Spanish and ties in Norwegian.

**Not known:** how it runs on a phone, and how well it does in the 68 languages not scored.

**What would change it:** a similar-sized CPU model with clearly fewer English errors, or a phone where this one fails or crawls.

## Findings

1. **TinyASR ties Whisper base on English and beats it by 6 to 41 points on four other languages.** (`results/wer.json`) LibriSpeech is read English audiobooks; FLEURS is short sentences read aloud in many languages. Whisper's numbers are for the full-precision models on the same clips, from [`whisper-pack`](../whisper-pack/RESULTS.md), our experiment that packs Whisper for the browser. The ONNX copy of base that Anything to Text offers has a half-precision decoder, and its error rate was not measured. TinyASR's English rows use a wider search than the others (finding 4). The last two columns are TinyASR minus that model, in WER points computed before rounding, with paired-bootstrap 95% intervals over clips.

   | set | clips | TinyASR | Whisper tiny | base | small | turbo | minus base | minus turbo |
   |---|---|---|---|---|---|---|---|---|
   | English, LibriSpeech | 600 | 7.66 | 11.46 | 7.96 | 5.35 | 3.16 | −0.29 (−0.91 to +0.32) | +4.50 (+3.82 to +5.17) <!-- @evidence[[results/wer.json#librispeech.tinyasr_beam4]] --> <!-- @evidence[[results/wer.json#librispeech.whisper_base]] --> <!-- @evidence[[results/wer.json#librispeech.whisper_turbo]] --> |
   | Norwegian | 100 | 11.98 | 79.82 | 53.18 | 27.47 | 11.20 | −41.20 (−44.35 to −38.22) | +0.78 (−0.65 to +2.25) <!-- @evidence[[results/wer.json#fleurs-nb_no.tinyasr_beam1]] --> <!-- @evidence[[results/wer.json#fleurs-nb_no.whisper_base]] --> <!-- @evidence[[results/wer.json#fleurs-nb_no.whisper_turbo]] --> |
   | French | 100 | 10.30 | 46.41 | 31.52 | 14.97 | 6.44 | −21.22 (−23.76 to −18.63) | +3.86 (+2.49 to +5.22) <!-- @evidence[[results/wer.json#fleurs-fr_fr.tinyasr_beam1]] --> <!-- @evidence[[results/wer.json#fleurs-fr_fr.whisper_base]] --> <!-- @evidence[[results/wer.json#fleurs-fr_fr.whisper_turbo]] --> |
   | German | 100 | 11.41 | 34.72 | 24.45 | 12.32 | 7.40 | −13.04 (−15.33 to −10.75) | +4.01 (+2.84 to +5.26) <!-- @evidence[[results/wer.json#fleurs-de_de.tinyasr_beam1]] --> <!-- @evidence[[results/wer.json#fleurs-de_de.whisper_base]] --> <!-- @evidence[[results/wer.json#fleurs-de_de.whisper_turbo]] --> |
   | Spanish | 100 | 5.87 | 19.73 | 11.55 | 6.93 | 4.28 | −5.68 (−7.11 to −4.33) | +1.59 (+0.77 to +2.41) <!-- @evidence[[results/wer.json#fleurs-es_419.tinyasr_beam1]] --> <!-- @evidence[[results/wer.json#fleurs-es_419.whisper_base]] --> <!-- @evidence[[results/wer.json#fleurs-es_419.whisper_turbo]] --> |
   | Danish | 100 | 20.28 | – | – | – | – | – | – <!-- @evidence[[results/wer.json#fleurs-da_dk.tinyasr_beam1]] --> |
   | Swedish | 100 | 15.65 | – | – | – | – | – | – <!-- @evidence[[results/wer.json#fleurs-sv_se.tinyasr_beam1]] --> |
   | English, FLEURS | 100 | 9.31 | – | – | – | – | – | – <!-- @evidence[[results/wer.json#fleurs-en_us.tinyasr_beam4]] --> |

   Whisper was not run on the Danish, Swedish and FLEURS English clips. Whisper's English-only base.en scores 7.27% on LibriSpeech, a tie with TinyASR (TinyASR minus base.en: +0.39, −0.82 to +1.26). That interval is lopsided because base.en wrote 56 wrong words on one six-word clip.
2. **Against base, TinyASR does better on harder English than on clean English.** On test-other, LibriSpeech's harder recordings, it is 1.20 points ahead (0.15 to 2.25). On test-clean it is 0.55 behind, with an interval that includes zero (0.07 ahead to 1.19 behind). (`results/wer.json`, `ls-other` and `ls-clean`)
3. **Language identification was right on 886 of 900 single clips**, the first 100 of test-clean, of test-other and of each FLEURS set. (`results/wer.json`, `lid_correct`) Of the 14 misses, 6 are Swedish and 5 are from test-other. The page identifies the language from the first stretch of speech, up to 30 s, which is longer than most of these clips, and a wrong guess loads the wrong pack for the whole recording. Choosing the language in the menu avoids that.
4. **A wider beam search helps English, so English uses it.** Keeping 4 candidate transcripts instead of 1 lowers LibriSpeech's error rate by 0.48 points (0.21 to 0.76) and takes 31% longer, timed on 40 FLEURS clips. <!-- @evidence[[results/footprint.json#beam_timing.slower_pct]] --> On Norwegian it gained nothing (+0.88, −0.61 to +2.95). The page uses 4 for English and 1 for every other language; no other language was tried at 4. The choice was made on the LibriSpeech clips of the table, which flatters that row a little. With 1 candidate TinyASR scores 8.14% there, also a tie with base (+0.19, −0.39 to +0.77). <!-- @evidence[[results/wer.json#librispeech.tinyasr_beam1]] --> (`results/wer.json`, `beam4_minus_beam1`)
5. **It is 9 times as fast as Whisper base on English and 7 times on Norwegian, on one CPU thread.** (`results/page-speed.json`) Medians of three runs in the page in headless Chromium, downloads excluded:

   | recording | TinyASR | Whisper base, ONNX |
   |---|---|---|
   | English, 35 s | 3.1 s | 29.2 s <!-- @evidence[[results/page-speed.json#runs.0.median_s]] --> <!-- @evidence[[results/page-speed.json#runs.2.median_s]] --> |
   | Norwegian, 56 s | 4.7 s | 33.9 s <!-- @evidence[[results/page-speed.json#runs.1.median_s]] --> <!-- @evidence[[results/page-speed.json#runs.3.median_s]] --> |
6. **The engine's WebAssembly memory reached 101 to 150 MB** over a whole set of clips, model included. (`results/footprint.json`) <!-- @evidence[[results/footprint.json#memory_mb.lowest]] --> <!-- @evidence[[results/footprint.json#memory_mb.highest]] -->

## Method

- **Models:** the files of `github.com/dkaraush/tinyasr` at commit `c2e03f26`, unchanged. Each language has a pack of 30–40 MB, shared by up to seven related languages; a voice detector, a punctuation model and a language identifier add about 7 MB. They are copied to our Cloudflare storage (R2), which a small Cloudflare Worker, model-packs, serves to the page.
- **Clips:** 300 each from LibriSpeech test-clean and test-other, and 100 each from FLEURS test, drawn by whisper-pack's sampler. For the sets Whisper was scored on, `run/data.py` checks that the ids are the same ones.
- **Scoring:** pooled WER after Whisper's text normalizers, as implemented in transformers. `run/score.py` stops if any clip's reference length differs from the one whisper-pack stored.
- **Transcripts** come from `web/engine.js`, the file the page runs, in Node inside a sandbox with no network (`results/hyps/`).
- **Page test:** `test/check_page.mjs` drops recordings on Anything to Text in headless Chromium with the real packs, and passes: English with no WebGPU, Norwegian and German on Auto-detect, TinyASR chosen with WebGPU present, and a browser that offers WebGPU but has no adapter, where Whisper turbo gives way to TinyASR. Four more cases cover downloads that fail and comparisons between two models.

## Log

### 2026-12-31: built, scored and wired in

Oskar asked whether TinyASR was worth adding to Anything to Text, then to build it and wire it in. Upstream publishes its own WER figures; the comparison above was run because they are not on the clips our Whisper packs were scored on.
