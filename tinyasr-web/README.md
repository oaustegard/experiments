# tinyasr-web

Telegram's TinyASR speech models as a module worker for the browser, on the CPU

Started 2026-12-31; status: done, live in [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html?mode=transcribe&asr=tinyasr).

`web/` has no page of its own: upstream has a [demo](https://dkaraush.github.io/tinyasr/web/), and this worker's page is
Anything to Text. Its files are published through the "Whisper, packed" entry in `pages.json`.

- `web/worker.js`: the worker; its message protocol is the comment at the top, the same as `whisper-pack`'s and `cohere-transcribe-pack`'s
- `web/engine.js`: the WebAssembly API as a class, with no DOM or network, so `run/eval.mjs` scores the code that ships
- `web/packs.js`: which pack and which code each of the 75 languages uses
- `web/vendor/`: upstream's `.wasm` builds, and the commit they are from
- `run/host.py`: copies the packs of that commit to R2 (`models/tinyasr-web/<commit>/`)
- `run/data.py`, `run/eval.mjs`, `run/score.py`: the word error rates in `results/wer.json`
- `test/check_page.mjs`: Anything to Text with the real worker and packs in headless Chromium

To move to a newer upstream commit: replace the two `.wasm` files, put the commit in `web/vendor/README.md`, run
`run/host.py`, add the new folder to the model-packs Worker's allow list (`sparseup-v2/pack/worker/worker.js`), then
change `TINY_BASE` in Anything to Text.

## Documents

- [`RESULTS.md`](RESULTS.md)

More in the repo [index](../README.md#tinyasr-web--tinyasr-on-the-cpu-in-anything-to-text).
