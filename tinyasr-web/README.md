# tinyasr-web

Speech to text in the browser on the CPU: Telegram's [TinyASR](https://github.com/dkaraush/tinyasr) models in a module
worker. Audio goes in; text with timestamps comes out, in 75 languages, with no WebGPU needed.

Started 2026-12-31; status: done, live in [Anything to Text](https://austegard.com/web-utilities/anything-to-text.html?mode=transcribe&asr=tinyasr),
austegard.com's transcription page, which is where to try it. [`RESULTS.md`](RESULTS.md) compares it with Whisper on accuracy and speed.

## Using the worker

```js
const src = "https://experiments.austegard.com/tinyasr-web/web/worker.js";
const w = new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(src)};`], { type: "text/javascript" })), { type: "module" });
w.onmessage = ({ data: m }) => {
  if (m.type === "ready") w.postMessage({ type: "transcribe", audio, language: "no", first: true });
  if (m.type === "complete") console.log(m.text, m.chunks);   // chunks: [{ timestamp: [start, end], text }], in seconds
  if (m.type === "error") console.error(m.message);
};
w.postMessage({ type: "load", model: "https://model-packs.austegard.workers.dev/models/tinyasr-web/c2e03f2/", language: "no" });
```

`audio` is a `Float32Array` of 16 kHz mono samples. `language` is a two-letter code or `"auto"`. Anything to
Text drops the silence and sends a recording as several `transcribe` messages of up to 30 s, cut at pauses, with `first: true` on
the first one, where `"auto"` identifies the language for the rest. Longer pieces have not been tested. The comment at the top of `web/worker.js` lists every message.

Limits: one language per recording, no translation, one CPU thread. The first run downloads 37 to 47 MB, a model pack for the
language's group plus shared helpers; the browser keeps them. Another language group is another 30 to 40 MB.

## Files

- `web/worker.js`: the worker
- `web/engine.js`: the WebAssembly API as a class, with no page or network code, so `run/eval.mjs` scores the code that ships
- `web/packs.js`: the model pack and the language code for each of the 75 languages
- `web/vendor/`: TinyASR's compiled `.wasm` files and the commit they are from
- `run/host.py`: copies that commit's model packs to our Cloudflare storage (R2)
- `run/data.py`, `run/eval.mjs`, `run/score.py`: fetch the test clips, transcribe them and compute `results/wer.json`; each file's
  first lines give its arguments
- `test/check_page.mjs`: Anything to Text with the real worker and packs in headless Chromium. It opens the
  page from a checkout of `oaustegard.github.io` beside this repo. From the repo's root, run `python3 tinyasr-web/run/data.py`
  and `python3 tinyasr-web/test/make_wavs.py` once for its recordings, then `NODE_PATH=$(npm root -g) node tinyasr-web/test/check_page.mjs`

The `web/` files are published with the "Whisper, packed" page in `pages.json`, because the publishing script needs a page to attach files to.

To move to a newer TinyASR commit: replace the two `.wasm` files, put the commit in `web/vendor/README.md`, run
`run/host.py`, add the new folder to the allow list of the Cloudflare Worker that serves the packs
(`sparseup-v2/pack/worker/worker.js`) and deploy it, then change `TINY_BASE` in `anything-to-text/src/transcribe.js`.

More in the repo [index](../README.md#tinyasr-web--tinyasr-on-the-cpu-in-anything-to-text).
