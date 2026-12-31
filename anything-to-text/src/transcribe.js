
/* =========================================================================
   Local Transcriber
   - Decode/extract audio to 16 kHz mono Float32 on the main thread
       * native Web Audio for audio files (fast, free)
       * lazy ffmpeg.wasm only for video / when native decode fails
   - Run Whisper inference inside a Web Worker (keeps the UI responsive)
       * WebGPU when available, WASM fallback otherwise
   ========================================================================= */

/* the OCR module above started the relay; this module has its own scope */
const relay = window.a2tRelay || { log() {}, warn() {}, error() {} };

/* ---- version pins (bump here if a CDN pairing breaks) ---- */
const TRANSFORMERS_VER = "4.2.0";
const FFMPEG_VER = "0.12.15";
const FFMPEG_UTIL_VER = "0.12.2";
const FFMPEG_CORE_VER = "0.12.10"; /* single-thread core: no SharedArrayBuffer needed */

/* ---- capability detection ---- */
const HAS_WEBGPU = (typeof navigator !== "undefined") && ("gpu" in navigator);
const DEVICE = HAS_WEBGPU ? "webgpu" : "wasm";
/* Per-model dtype, grounded in which ONNX variants actually build a session and in
   their download size:
   - large-v3-turbo: q4. Its fp32 encoder overflows the max single ArrayBuffer, so it
     must be quantized; its q4 weights are intact (~800 MB).
   - tiny/base/small: fp32 encoder + fp16 decoder. The encoder is the module Whisper is
     sensitive to, so it stays full precision; the decoder (the bulk of the download)
     runs at fp16 — which has no quantization scales, so it avoids the broken NBits
     embed_tokens that fails on q4/q8, is ~half the fp32 size, and is typically faster
     on WebGPU. Fixes the case where fp32 "small" (~950 MB) downloaded LARGER than q4
     turbo. The fp16 merged decoders are present and maintainer-validated. */
function resolveDtype(modelId) {
  if (/large/i.test(modelId)) return { encoder_model: "q4", decoder_model_merged: "q4" };
  return { encoder_model: "fp32", decoder_model_merged: "fp16" };
}

/* ---- packed Whisper (oaustegard/experiments whisper-pack): quantized weight packs on a
   hand-written WebGPU engine, served from R2 as gzip shards. Each size has an English-optimized
   build (the default) and an all-languages build; `fallback` is the transformers.js model used
   for Translate if a pack fails to load. Needs WebGPU. ---- */
/* ?packbase= and ?packworker= point both at local copies, for tests */
const PACK_QS = new URLSearchParams(location.search);
const PACK_BASE = PACK_QS.get("packbase") || "https://model-packs.austegard.workers.dev/models/whisper-pack/";
const PACK_WORKER = PACK_QS.get("packworker") || "https://austegard.com/experiments/whisper-pack/web/worker.js";
const PACKED = [
  { id: "pack:turbo", name: "large-v3-turbo", note: "most accurate Whisper", size: "~410 MB", fallback: "onnx-community/whisper-large-v3-turbo",
    en: { dir: "turbo-en-r15/", size: "~410 MB", multilingual: true }, all: { dir: "turbo-t4r31/", size: "~490 MB" } },
  { id: "pack:small", name: "small", note: "accurate", size: "~171 MB", fallback: "onnx-community/whisper-small",
    en: { dir: "small.en-r63/", size: "~171 MB" }, all: { dir: "small-r63/", size: "~183 MB" } },
  { id: "pack:base", name: "base", note: "less accurate", size: "~47 MB", fallback: "onnx-community/whisper-base",
    en: { dir: "base.en-r63/", size: "~47 MB" }, all: { dir: "base-r63/", size: "~55 MB" } },
  { id: "pack:tiny", name: "tiny", note: "least accurate", size: "~25 MB", fallback: "onnx-community/whisper-tiny",
    en: { dir: "tiny.en-r63/", size: "~25 MB" }, all: { dir: "tiny-r63/", size: "~28 MB" } }
];
/* Which build a run uses. English-optimized applies when the audio is English: the turbo build
   is still multilingual, so it also serves Auto-detect; the smaller sizes use English-only
   checkpoints, so they need English chosen explicitly. Anything else gets the all-languages build. */
function packFor(entry, build, language, task) {
  const wantsAll = build === "all" || task === "translate" || (language !== "en" && language !== "auto")
    || (language === "auto" && !entry.en.multilingual);
  const b = wantsAll ? entry.all : entry.en;
  return { url: packBase(entry) + b.dir, size: b.size, english: !wantsAll };
}

/* ---- Cohere Transcribe 2 Nano (oaustegard/experiments cohere-transcribe-pack): a second packed
   WebGPU engine behind its own module worker, same messages. 14 languages, word timestamps,
   no translation. ?cohereworker= and ?coherebase= point both at local copies, for tests. ---- */
const COHERE_BASE = PACK_QS.get("coherebase") || "https://model-packs.austegard.workers.dev/models/cohere-transcribe-pack/";
const COHERE_WORKER = PACK_QS.get("cohereworker") || "https://austegard.com/experiments/cohere-transcribe-pack/web/worker.js";
const COHERE_LANGS = ["ar", "de", "el", "en", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "vi", "zh"];
const COHERE = { id: "pack:cohere", name: "Cohere Transcribe 2 Nano", note: "most accurate for English, 14 languages", size: "~216 MB", cohere: true,
  fallback: "onnx-community/whisper-base",
  en: { dir: "nano-g128/", size: "~216 MB" }, all: { dir: "nano-g128/", size: "~216 MB" } };   /* one 4-bit pack: as accurate as fp32 on all 14 languages */
/* the language the model is given: unsupported ones fall back to auto-detect */
const cohereLang = (l) => COHERE_LANGS.includes(l) ? l : "auto";
const packBase = (m) => m.cohere ? COHERE_BASE : m.tiny ? TINY_BASE : PACK_BASE;
/* Whisper has builds to choose from and can translate; Cohere and TinyASR have neither */
const isWhisper = (m) => !m.cohere && !m.tiny;
const asrName = (m) => isWhisper(m) ? "Whisper " + m.name : m.name;

/* ---- TinyASR (oaustegard/experiments tinyasr-web): Telegram's int4 speech models run by their own
   WebAssembly build on one CPU thread, so it works without WebGPU, where it is the default. One pack of
   30-40 MB covers one to seven related languages; with Auto-detect a language identifier picks the pack.
   No translation. ?tinyworker= and ?tinybase= point the worker and packs at local copies, for tests. ---- */
const TINY_BASE = PACK_QS.get("tinybase") || "https://model-packs.austegard.workers.dev/models/tinyasr-web/c2e03f2/";
const TINY_WORKER = PACK_QS.get("tinyworker") || "https://experiments.austegard.com/tinyasr-web/web/worker.js?v=2";
const TINY = { id: "pack:tinyasr", name: "TinyASR", note: HAS_WEBGPU ? "75 languages, runs on the CPU" : "75 languages, fast", size: "~42 MB", tiny: true, packed: true,
  en: { dir: "", size: "~42 MB" }, all: { dir: "", size: "~42 MB" } };

/* ---- transformers.js models (all multilingual so language/translate work) ---- */
const TJS_MODELS = [
  { id: "onnx-community/whisper-tiny",           name: "tiny",           note: "least accurate", size: "~80 MB" },
  { id: "onnx-community/whisper-base",           name: "base",           note: "less accurate",           size: "~190 MB" },
  { id: "onnx-community/whisper-small",          name: "small",          note: "accurate",                size: "~650 MB" },
  { id: "onnx-community/whisper-large-v3-turbo", name: "large-v3-turbo", note: "most accurate Whisper", size: "~800 MB" }
];
const MODELS = HAS_WEBGPU
  ? PACKED.concat([COHERE, TINY]).map((m) => Object.assign({ packed: true }, m)).concat(TJS_MODELS)
  : [TINY].concat(TJS_MODELS);
/* turbo is great on GPU but heavy on CPU. There TinyASR is 7 to 9 times as fast as Whisper base from a fifth of the download, as accurate in
   English and more so in the four other languages compared (experiments/tinyasr-web/RESULTS.md) */
const DEFAULT_MODEL = HAS_WEBGPU ? COHERE.id : TINY.id;
/* The page picks the model until one is chosen in the menu or named in the address. A recording gets TinyASR, for
   the short download. A file gets Cohere, which made fewer errors than Whisper turbo from half the download, and turbo
   for Translate and for languages Cohere does not have. On Auto-detect, run() identifies the language first. */
let modelChosen = false, forRecording = false;
function autoModel() {
  if (!HAS_WEBGPU) return TINY.id;
  if (state.task === "translate") return "pack:turbo";
  if (forRecording) return TINY.id;
  return dom.lang.value === "auto" || COHERE_LANGS.includes(dom.lang.value) ? COHERE.id : "pack:turbo";
}

/* ---- DOM ---- */
const el = (id) => document.getElementById(id);
const dom = {
  drop: el("drop"), file: el("file"), filemeta: el("filemeta"),
  model: el("model"), lang: el("lang"), task: el("task"), build: el("build"), buildWrap: el("build-wrap"),
  run: el("tr-run"), stop: el("tr-stop"), device: el("device"), status: el("tr-status"),
  bar: el("bar"), barFill: el("bar").firstElementChild,
  results: el("results"), partial: el("partial"),
  plaintext: el("plaintext"), segments: el("segments"),
  segwrap: el("segwrap"), metaline: el("metaline"),
  copy: el("tr-copy"), dlTxt: el("dl-txt"), dlSrt: el("dl-srt"),
  pipeline: el("pipeline"), techNote: el("tech-note"),
  editAudio: el("edit-audio"), editTranscript: el("edit-transcript"), editLoad: el("edit-load"),
  editAudioZone: el("edit-audio-zone"), editTranscriptZone: el("edit-transcript-zone"),
  editAudioMeta: el("edit-audio-meta"), editTranscriptMeta: el("edit-transcript-meta"),
  editStatus: el("edit-status"), editBar: el("edit-bar"),
  tabTranscribe: el("tab-transcribe"), tabEdit: el("tab-edit"),
  panelTranscribe: el("panel-transcribe"), panelEdit: el("panel-edit"),
  vs: el("asr-vs"), cmpWrap: el("cmp-wrap"), cmpRows: el("cmp-rows"), cmpStat: el("cmp-stat"),
  cmpPartial: el("cmp-partial"), cmpOnly: el("cmp-only")
};

/* ---- app state ---- */
const state = {
  file: null,
  task: "transcribe",
  loadedModel: null, /* which model the worker currently holds */
  busy: false,       /* set through setBusy() */
  current: null,     /* the run in progress: { stopped, stop(err) } */
  result: null,      /* { text, chunks, elapsed } */
  audio: null,       /* decoded 16kHz mono Float32Array, kept for per-segment playback */
  editAudio: null,       /* edit tab: chosen original media File (drop or click) */
  editTranscript: null,  /* edit tab: chosen .srt/.txt File (drop or click) */
  /* the last fresh run's speech bundles, kept so a compare model can read the same audio:
     bundles[r].regs as packBundles made them, spans[r] = [first, end) of its chunks in result */
  bundles: null, spans: null, runOpts: null,
  phase: null,           /* "compare" while the compare model runs: its partial text goes to the comparison */
  compareQueued: false   /* the compare model changed while busy: compare again when free */
};


(function initUI() {
  /* The ONNX files are the packed Whisper sizes again, at up to four times the download: with WebGPU the menus
     list them only when the address asks for one (?asr=onnx-turbo). */
  const onnxToo = !HAS_WEBGPU || /^onnx-/.test(PACK_QS.get("asr") || "") || /^onnx-/.test(PACK_QS.get("asr2") || "");
  const label = (m) => asrName(m) + (HAS_WEBGPU && !m.packed ? ", original ONNX" : "");
  for (const m of MODELS) {
    if (!m.packed && !onnxToo) continue;
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = label(m) + " \u2014 " + m.note + " (" + m.size + ")";
    if (m.id === DEFAULT_MODEL) opt.selected = true;
    dom.model.appendChild(opt);
    const vs = document.createElement("option");
    vs.value = m.id;
    vs.textContent = label(m) + " (" + m.size + ")";
    dom.vs.appendChild(vs);
  }
  syncVsOptions();
  updateTechNote();
  console.log("[init] device=%s defaultModel=%s dtype=%o", DEVICE, DEFAULT_MODEL, resolveDtype(DEFAULT_MODEL));
})();

/* Footer note: name the selected model + its download size, and make the local-only
   nature explicit. Deliberately avoids naming libraries / the model host, which read
   as if the audio were sent somewhere. */
function updateTechNote() {
  if (!dom.techNote) return;
  const m = MODELS.find((x) => x.id === dom.model.value) || MODELS[0];
  const onGpu = HAS_WEBGPU && !m.tiny;
  const backend = onGpu ? "your GPU (WebGPU)" : "your CPU";
  dom.device.textContent = onGpu ? "WebGPU \u00b7 GPU" : "WASM \u00b7 CPU";
  dom.device.classList.toggle("gpu", onGpu);
  dom.device.classList.toggle("cpu", !onGpu);
  if (dom.buildWrap) dom.buildWrap.style.display = m.packed && isWhisper(m) ? "" : "none";
  /* only Whisper translates: for the others the option is disabled and a chosen translate drops back to transcribe */
  const tr = dom.task.querySelector('input[value="translate"]');
  if (tr) {
    tr.disabled = !isWhisper(m) && (modelChosen || !HAS_WEBGPU);   /* while the page picks, Translate brings in Whisper */
    tr.parentElement.title = !tr.disabled ? "" : m.name + " cannot translate; choose a Whisper model for that.";
  }
  if (!isWhisper(m) && state.task === "translate") { state.task = "transcribe"; dom.task.querySelector('input[value="transcribe"]').checked = true; }
  const langNote = m.cohere && dom.lang.value !== "auto" && !COHERE_LANGS.includes(dom.lang.value)
    ? " " + m.name + " does not support " + dom.lang.options[dom.lang.selectedIndex].textContent + "; it will auto-detect the language instead." : "";
  let size = m.size, kind = "";
  if (m.packed) {
    const pk = packFor(m, dom.build.value, dom.lang.value, state.task);
    size = pk.size;
    kind = !isWhisper(m) ? "" : pk.english ? ", English-optimized build" : ", all-languages build";
  }
  const vs = compareEntry();
  dom.techNote.textContent =
    asrName(m) + kind + " (" + size + " download) runs entirely in this page on " + backend +
    (vs ? ", followed by " + asrName(vs) + " for the comparison" : "") +
    ". Your audio is transcribed on your device and is never uploaded." + langNote;
}

/* ---- second model: Compare with ---- */
function compareEntry() {
  const v = dom.vs.value;
  return v && v !== dom.model.value ? (MODELS.find((x) => x.id === v) || null) : null;
}
function syncVsOptions() {
  for (const o of dom.vs.options) o.disabled = !!o.value && o.value === dom.model.value;
  if (dom.vs.value && dom.vs.value === dom.model.value) dom.vs.value = "";
}
/* model ids <-> the short names the address bar uses: pack:turbo -> turbo,
   onnx-community/whisper-large-v3-turbo -> onnx-turbo. A packed name opened without WebGPU
   maps to the ONNX model of the same size. */
function modelAlias(id) {
  return id.startsWith("pack:") ? id.slice(5) : "onnx-" + id.replace(/^onnx-community\/whisper-/, "").replace("large-v3-turbo", "turbo");
}
function modelFromAlias(a) {
  if (!a) return null;
  const m = MODELS.find((x) => modelAlias(x.id) === a) || MODELS.find((x) => modelAlias(x.id) === "onnx-" + a);
  return m ? m.id : null;
}

/* =========================================================================
   Worker: Transformers.js ASR pipeline (embedded as a module blob)
   ========================================================================= */
const WORKER_SOURCE = [
  'import { pipeline, WhisperTextStreamer } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@' + TRANSFORMERS_VER + '";',
  'let transcriber = null;',
  'let loadedKey = null;',
  '',
  '/* ---- sequential path: live per-token streaming via WhisperTextStreamer ---- */',
  'async function transcribeStreaming(audio, language, task, chunkLengthS) {',
  '  const CHUNK_S = 30, STRIDE_S = 5, SR = 16000;',
  '  /* bundle mode (chunkLengthS<=0): the caller pre-segmented to <=30s, so this is one',
  '     full-context window with no internal chunking. chunked mode is the legacy path. */',
  '  const chunked = chunkLengthS && chunkLengthS > 0;',
  '  let totalWindows = 1;',
  '  if (chunked) {',
  '    const w = SR * CHUNK_S, s = SR * STRIDE_S, jump = w - 2 * s;',
  '    if (audio.length <= w) { totalWindows = 1; }',
  '    else { totalWindows = 0; let off = 0; while (true) { totalWindows++; if (off + w >= audio.length) break; off += jump; } }',
  '  }',
  /* no_repeat_ngram_size: TJS 4.2.0 ships no temperature-fallback recovery, so a chunk whose
     greedy decode enters a repetition loop is emitted verbatim. Banning any repeated 3-gram caps
     runaway repetition ("you you you", "thanks for watching x2") at the logits stage. n=3 is the
     lowest value that still leaves normal speech intact; the next lever (if loops persist) is a
     different axis -- repetition_penalty (~1.15) or a larger model -- not re-tuning this number. */
  '  const options = { return_timestamps: true, no_repeat_ngram_size: 3 };',
  '  if (chunked) { options.chunk_length_s = chunkLengthS; options.stride_length_s = STRIDE_S; }',
  '  if (language && language !== "auto") options.language = language;',
  '  options.task = task === "translate" ? "translate" : "transcribe";',
  '  let windowsDone = 0, live = "";',
  '  const sendProgress = (frac) => self.postMessage({ type: "progress", frac: frac, windowsDone: windowsDone, totalWindows: totalWindows });',
  '  try {',
  '    options.streamer = new WhisperTextStreamer(transcriber.tokenizer, {',
  '      skip_prompt: true,',
  '      callback_function: (t) => { live += t; self.postMessage({ type: "partial", text: live }); },',
  '      on_chunk_start: (t) => {',
  '        if (!chunked) return;',
  '        const onLastOfMany = totalWindows > 1 && windowsDone >= totalWindows - 1;',
  '        const nudge = onLastOfMany ? 0 : Math.min(t / CHUNK_S, 0.9);',
  '        sendProgress((windowsDone + nudge) / totalWindows);',
  '      },',
  '      on_finalize: () => { windowsDone++; live = ""; if (chunked) sendProgress(windowsDone / totalWindows); }',
  '    });',
  '  } catch (e) { self.postMessage({ type: "log", message: "streamer off: " + e.message }); }',
  '  const out = await transcriber(audio, options);',
  '  return { text: (out && out.text) || "", chunks: (out && out.chunks) || [] };',
  '}',
  '',
  'self.onmessage = async (event) => {',
  '  const msg = event.data;',
  '  try {',
  '    if (msg.type === "load") {',
  '      const key = msg.model + "|" + msg.device + "|" + JSON.stringify(msg.dtype);',
  '      if (transcriber && loadedKey === key) {',
  '        self.postMessage({ type: "ready", model: msg.model, cached: true });',
  '        return;',
  '      }',
  '      if (transcriber) {',
  '        try { await transcriber.dispose(); } catch (e) {}',
  '        transcriber = null; loadedKey = null;',
  '      }',
  '      transcriber = await pipeline("automatic-speech-recognition", msg.model, {',
  '        device: msg.device,',
  '        dtype: msg.dtype,',
  '        progress_callback: (p) => self.postMessage({ type: "download", payload: p })',
  '      });',
  '      loadedKey = key;',
  '      self.postMessage({ type: "ready", model: msg.model, cached: false });',
  '      return;',
  '    }',
  '',
  '    if (msg.type === "transcribe") {',
  '      if (!transcriber) { self.postMessage({ type: "error", message: "Model not loaded" }); return; }',
  '      const t0 = performance.now();',
  '      const result = await transcribeStreaming(msg.audio, msg.language, msg.task, msg.chunkLengthS || 0);',
  '      const elapsed = (performance.now() - t0) / 1000;',
  '      self.postMessage({ type: "complete", text: (result.text || "").trim(), chunks: result.chunks || [], elapsed: elapsed });',
  '      return;',
  '    }',
  '  } catch (err) {',
  '    self.postMessage({ type: "error", message: (err && err.message) ? err.message : String(err) });',
  '  }',
  '};'
].join("\n");

let worker = null;          /* the worker the loaded model lives in */
const workers = {};         /* "tjs" (transformers.js blob) and "pack" (packed engine module) */
const pending = { load: null, transcribe: null };
const download = { files: {}, };

function ensureWorker(kind) {
  if (!kind) return worker || ensureWorker("tjs");
  if (workers[kind]) return (worker = workers[kind]);
  if (kind === "pack" || kind === "cohere") {
    worker = new Worker(kind === "cohere" ? COHERE_WORKER : PACK_WORKER, { type: "module" });
  } else if (kind === "tiny") {
    /* a worker's own script must come from this origin; what it imports need not */
    const blob = new Blob(["import " + JSON.stringify(TINY_WORKER) + ";"], { type: "text/javascript" });
    worker = new Worker(URL.createObjectURL(blob), { type: "module" });
  } else {
    const blob = new Blob([WORKER_SOURCE], { type: "text/javascript" });
    worker = new Worker(URL.createObjectURL(blob), { type: "module" });
  }
  workers[kind] = worker;
  worker.onmessage = onWorkerMessage;
  const w = worker;
  worker.onerror = (e) => {
    console.error("[worker:error]", e);
    const msg = e.message || (location.protocol === "file:" ? "Worker failed (module workers require http(s), not file://)" : "The speech engine did not load. Check the connection and try again.");
    /* a worker whose script failed never answers again: drop it, so that the next run starts a new one */
    dropWorker(w, new Error(msg));
  };
  console.log("[worker] created", kind);
  return worker;
}
function dropWorker(w, err) {
  w.onmessage = null;   /* a message already on its way must not write over the status */
  w.terminate();
  for (const k in workers) if (workers[k] === w) delete workers[k];
  if (worker === w) worker = null;
  state.loadedModel = null;
  if (pending.load) { pending.load.reject(err); pending.load = null; }
  if (pending.transcribe) { pending.transcribe.reject(err); pending.transcribe = null; }
}

/* ---- Stop: ends a download, the audio extraction, a transcription or a comparison. Ending the worker
   is what ends its downloads; the browser keeps the parts of a model that had already arrived whole. ---- */
class Stopped extends Error {}
function setBusy(busy) {
  state.busy = busy;
  dom.run.disabled = busy || !state.file;
  dom.stop.hidden = !busy;
}
function stopRun() {
  if (!state.busy) return;
  const err = new Stopped("Stopped");
  relay.log("stopped", { loading: !!pending.load, transcribing: !!pending.transcribe, phase: state.phase });
  state.compareQueued = false;
  if (worker && (pending.load || pending.transcribe)) dropWorker(worker, err);
  if (state.current) {
    state.current.stopped = true;
    if (state.current.decoding && ffmpeg) { ffmpeg.terminate(); ffmpeg = null; }
    state.current.stop(err);
  }
}

function onWorkerMessage(event) {
  const m = event.data;
  switch (m.type) {
    case "download": {
      const p = m.payload || {};
      if (p.status === "progress" && p.file) {
        download.files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        /* TinyASR on Auto-detect fetches its pack once it has heard the language, during the transcription */
        if (pending.transcribe) transcribeProgress.download = p.loaded < p.total ? fmtBytes(p.loaded) + " / " + fmtBytes(p.total) : null;
        else renderDownloadProgress();
      } else if (p.status === "initiate" && p.file) {
        download.files[p.file] = download.files[p.file] || { loaded: 0, total: 0 };
      }
      break;
    }
    case "ready":
      console.log("[worker] model ready (cached=%s)", m.cached);
      hideBar();
      if (pending.load) { pending.load.resolve(m); pending.load = null; }
      break;
    case "partial":
      /* running text for the current window; the clean merged text arrives in "complete" */
      (state.phase === "compare" ? dom.cmpPartial : dom.partial).textContent = (m.text || "");
      break;
    case "progress":
      /* chunks-done / total-chunks fraction; kept monotonic as a flicker guard */
      transcribeProgress.frac = Math.max(transcribeProgress.frac, m.frac || 0);
      transcribeProgress.windowsDone = m.windowsDone != null ? m.windowsDone : transcribeProgress.windowsDone;
      transcribeProgress.totalWindows = m.totalWindows || transcribeProgress.totalWindows;
      break;
    case "complete":
      console.log("[worker] complete in %ss", m.elapsed.toFixed(1));
      transcribeProgress.done = true;
      if (pending.transcribe) { pending.transcribe.resolve(m); pending.transcribe = null; }
      break;
    case "log":
      console.log("[worker:log]", m.message);
      relay.log("asr: " + m.message);
      break;
    case "error":
      console.error("[worker:error]", m.message);
      if (pending.load) { pending.load.reject(new Error(m.message)); pending.load = null; }
      if (pending.transcribe) { pending.transcribe.reject(new Error(m.message)); pending.transcribe = null; }
      break;
    default:
      break;
  }
}

/* `model` is a transformers.js model id or a pack directory URL; `language` lets TinyASR fetch its pack here. */
function loadModel(model, language) {
  return new Promise((resolve, reject) => {
    pending.load = { resolve, reject };
    download.files = {};
    if (model === TINY_BASE) {
      console.log("[load] tinyasr=%s language=%s", model, language);
      ensureWorker("tiny").postMessage({ type: "load", model, language: language || "auto" });
      return;
    }
    if (model.startsWith(COHERE_BASE)) {
      console.log("[load] cohere pack=%s", model);
      ensureWorker("cohere").postMessage({ type: "load", model });
      return;
    }
    if (model.startsWith(PACK_BASE)) {
      console.log("[load] pack=%s", model);
      ensureWorker("pack").postMessage({ type: "load", model });
      return;
    }
    const dtype = resolveDtype(model);
    console.log("[load] model=%s device=%s dtype=%o", model, DEVICE, dtype);
    ensureWorker("tjs").postMessage({ type: "load", model, device: DEVICE, dtype });
  });
}

/* Loads the model a run needs. A pack that will not load must not take transcription down with it: TinyASR
   (about 42 MB, no GPU needed) takes over. For Translate, which TinyASR cannot do, the entry's ONNX fallback does;
   that is up to twice the pack's download, so nothing else uses it. Resolves to the entry that got loaded. */
async function loadFor(entry, model, language, task, role) {
  if (state.loadedModel === model) return entry;
  /* cleared first: a failed load leaves `worker` on the engine that failed, so the earlier model must load again */
  const load = async (id, e) => { state.loadedModel = null; await loadModel(id, language); state.loadedModel = id; return e; };
  try { return await load(model, entry); }
  catch (err) {
    if (!entry.packed || entry.tiny || err instanceof Stopped) throw err;
    const why = String(err && err.message || err);
    if (task === "translate") {
      relay.error(role + " load failed, using " + entry.fallback, { message: why });
      setStatus(asrName(entry) + " failed to load; using the original Whisper model instead\u2026");
      return load(entry.fallback, MODELS.find((x) => x.id === entry.fallback) || entry);
    }
    relay.error(role + " load failed, using " + TINY.id, { message: why });
    setStatus(asrName(entry) + (/webgpu|gpu adapter/i.test(why) ? " needs a GPU, which this browser does not offer" : " failed to load") + "; using TinyASR instead\u2026");
    return load(TINY_BASE, TINY);
  }
}

/* The language of a stretch of speech, from TinyASR's identifier (about 7 MB with its helpers), or null */
async function identify(audio) {
  await loadFor(TINY, TINY_BASE, "auto", "transcribe", "language identifier");
  const out = await new Promise((resolve, reject) => {
    pending.transcribe = { resolve, reject };
    workers.tiny.postMessage({ type: "identify", audio });
  });
  return out.language;
}

/* `first` marks the start of a recording, where TinyASR identifies the language for Auto-detect */
function transcribe(audio, language, task, chunkLengthS, first) {
  return new Promise((resolve, reject) => {
    pending.transcribe = { resolve, reject };
    /* NOTE: intentionally NOT transferring audio.buffer \u2014 we keep the decoded
       samples on the main thread for per-segment playback. The worker receives a
       structured-clone copy. The clone (~4 bytes/sample) is negligible vs inference. */
    const w = ensureWorker();
    if (w === workers.tiny) w.postMessage({ type: "transcribe", audio, language, first: !!first });
    else if (w === workers.cohere) w.postMessage({ type: "transcribe", audio, language: cohereLang(language), mode: "verbatim" });
    else w.postMessage({ type: "transcribe", audio, language, task, chunkLengthS: chunkLengthS || 0 });
  });
}

/* =========================================================================
   Audio extraction -> 16 kHz mono Float32Array
   ========================================================================= */
const TARGET_RATE = 16000;

async function fileToMono16k(file, onStage, run) {
  const isVideo = (file.type || "").startsWith("video/");
  if (!isVideo) {
    try {
      return await decodeNative(file);
    } catch (err) {
      console.warn("[decode] native decode failed, falling back to ffmpeg:", err.message);
    }
  }
  onStage && onStage("Extracting audio with ffmpeg\u2026");
  return await decodeWithFFmpeg(file, run);
}

async function decodeNative(file) {
  const buf = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let decoded;
  try {
    /* slice(0): decodeAudioData detaches the input buffer */
    decoded = await ctx.decodeAudioData(buf.slice(0));
  } finally {
    try { ctx.close(); } catch (e) {}
  }
  return resampleToMono16k(decoded);
}

async function resampleToMono16k(audioBuffer) {
  const frames = Math.max(1, Math.ceil(audioBuffer.duration * TARGET_RATE));
  /* 1-channel destination -> Web Audio downmixes to mono automatically */
  const offline = new OfflineAudioContext(1, frames, TARGET_RATE);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

let ffmpeg = null;
let ffmpegUtil = null;
let ffmpegLoading = null;

async function ensureFFmpeg() {
  if (ffmpeg) return;
  /* Coalesce concurrent callers onto one load. Crucially, only PUBLISH the
     instance to `ffmpeg` after load() succeeds \u2014 otherwise a failed load left a
     non-null-but-unloaded instance, and the guard above made the next attempt
     skip loading and call exec() on it, yielding the misleading
     "ffmpeg is not loaded" error instead of the real (network/CSP) failure. */
  if (!ffmpegLoading) {
    ffmpegLoading = (async () => {
      console.log("[ffmpeg] loading core %s", FFMPEG_CORE_VER);
      const ffMod = await import("https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@" + FFMPEG_VER + "/dist/esm/index.js");
      const util = await import("https://cdn.jsdelivr.net/npm/@ffmpeg/util@" + FFMPEG_UTIL_VER + "/dist/esm/index.js");
      const inst = new ffMod.FFmpeg();
      inst.on("log", (e) => console.log("[ffmpeg]", e.message));
      const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@" + FFMPEG_CORE_VER + "/dist/esm";
      const ffEsm = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@" + FFMPEG_VER + "/dist/esm";
      try {
        /* @ffmpeg/ffmpeg spawns its own worker via new Worker(new URL("./worker.js",
           import.meta.url)). Loaded from a CDN that URL is cross-origin to the page,
           and new Worker() forbids cross-origin scripts ("Script at ... cannot be
           accessed from origin ..."). The fix is a SAME-ORIGIN blob worker that just
           imports the absolute worker.js: cross-origin module imports ARE allowed
           (unlike new Worker), and worker.js resolves its own ./const.js / ./errors.js
           against its absolute URL, not the blob. */
        const classWorkerURL = URL.createObjectURL(new Blob(
          ['import "' + ffEsm + '/worker.js";'],
          { type: "text/javascript" }
        ));
        const coreURL = await util.toBlobURL(base + "/ffmpeg-core.js", "text/javascript");
        const wasmURL = await util.toBlobURL(base + "/ffmpeg-core.wasm", "application/wasm");
        await inst.load({ classWorkerURL: classWorkerURL, coreURL: coreURL, wasmURL: wasmURL });
      } catch (e) {
        console.error("[ffmpeg] load failed:", e);
        throw new Error("could not load the ffmpeg audio extractor (" +
          ((e && e.message) ? e.message : String(e)) +
          ") \u2014 likely the page CSP or network is blocking the CDN core/worker/wasm");
      }
      ffmpegUtil = util;   /* publish both only on success */
      ffmpeg = inst;
      console.log("[ffmpeg] ready");
    })();
  }
  try {
    await ffmpegLoading;
  } finally {
    ffmpegLoading = null;   /* clear so a later attempt can retry whether this one passed or failed */
  }
}

async function decodeWithFFmpeg(file, run) {
  await ensureFFmpeg();
  if (run && run.stopped) throw new Stopped("Stopped");
  const inName = "input_" + Date.now();
  await ffmpeg.writeFile(inName, await ffmpegUtil.fetchFile(file));
  /* extract: no video, mono, 16 kHz, raw 32-bit float little-endian */
  await ffmpeg.exec(["-i", inName, "-vn", "-ac", "1", "-ar", String(TARGET_RATE), "-f", "f32le", "out.raw"]);
  const data = await ffmpeg.readFile("out.raw"); /* Uint8Array */
  try { await ffmpeg.deleteFile(inName); await ffmpeg.deleteFile("out.raw"); } catch (e) {}
  /* copy into a tightly-aligned buffer before viewing as Float32 */
  const aligned = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  const f32 = new Float32Array(aligned);
  if (!f32.length) throw new Error("ffmpeg produced no audio (no decodable audio track?)");
  return f32;
}

/* =========================================================================
   Orchestration
   ========================================================================= */
function setStage(name, mode) {
  const node = dom.pipeline.querySelector('[data-stage="' + name + '"]');
  if (!node) return;
  node.classList.remove("active", "done");
  if (mode) node.classList.add(mode);
}
function resetStages() { ["decode", "model", "transcribe", "present"].forEach((s) => setStage(s, null)); }

function setStatusOn(node, text, isErr) {
  node.innerHTML = isErr ? '<span class="err">' + text + "</span>" : text;
}
function setStatus(text, isErr) { setStatusOn(dom.status, text, isErr); }
function setEditStatus(text, isErr) { setStatusOn(dom.editStatus, text, isErr); }
function showBar() { dom.bar.classList.add("show"); }
function hideBar() { dom.bar.classList.remove("show"); dom.barFill.style.width = "0%"; }

function renderDownloadProgress() {
  if (!state.busy) return;   /* the run already ended on an error: leave its message up */
  let loaded = 0, total = 0;
  for (const k in download.files) { loaded += download.files[k].loaded; total += download.files[k].total; }
  if (total > 0) {
    const pct = Math.min(100, (loaded / total) * 100);
    showBar();
    dom.barFill.style.width = pct.toFixed(1) + "%";
    setStatus("Downloading model \u00b7 " + fmtBytes(loaded) + " / " + fmtBytes(total) + " (" + pct.toFixed(0) + "%)");
  }
}

/* Transcription progress: honest chunks-done / total-chunks, plus a ticking
   elapsed clock so a slow chunk still reads as active work. The interval is the
   single writer of #status while running. A slow final chunk now shows e.g.
   "97% (36/37 chunks)" truthfully instead of a frozen "12:13 / 12:13 (99%)". */
const transcribeProgress = { frac: 0, windowsDone: 0, totalWindows: 0, done: false };
let transcribeTimer = null;
function startTranscribeUI() {
  transcribeProgress.frac = 0;
  transcribeProgress.windowsDone = 0;
  transcribeProgress.totalWindows = 0;
  transcribeProgress.done = false;
  transcribeProgress.download = null;
  const t0 = performance.now();
  showBar();
  const tick = () => {
    const wd = transcribeProgress.windowsDone || 0;
    const tw = transcribeProgress.totalWindows || 0;
    /* hold below 100% until the "complete" message: the final chunk's on_finalize
       can read 100% a beat before merge finishes, and 100%-while-running is the lie. */
    const pct = transcribeProgress.done ? 100 : Math.min(99, (transcribeProgress.frac || 0) * 100);
    const elapsed = (performance.now() - t0) / 1000;
    dom.barFill.style.width = pct.toFixed(1) + "%";
    let label;
    if (transcribeProgress.download) {
      label = "Downloading the model for this language \u00b7 " + transcribeProgress.download;
    } else if (tw && wd >= tw) {
      /* every chunk streamed; the pipeline is merging/decoding the final result */
      label = "Finalizing transcript\u2026 \u00b7 " + elapsed.toFixed(0) + "s elapsed";
    } else {
      label = "Transcribing \u00b7 " + pct.toFixed(0) + "%"
            + (tw ? " (" + wd + "/" + tw + " chunks)" : "")
            + " \u00b7 " + elapsed.toFixed(0) + "s elapsed";
    }
    setStatus(label);
  };
  tick();
  transcribeTimer = setInterval(tick, 250);
}
function stopTranscribeUI() {
  if (transcribeTimer) { clearInterval(transcribeTimer); transcribeTimer = null; }
}

/* =========================================================================
   VAD chunking: detect speech regions, then pack them into <=30s bundles so
   each transcribe call is one full-context window (silence dropped, no stride
   overlap). Replaces fixed-window chunking on the fresh path. Validated against
   real meeting audio: ~35% less compute and cleaner boundaries (no overlap
   re-stitching) vs the old fixed-window path. Pure functions (packBundles,
   materializeBundle, mapBundleTime) are node-validated.
   ========================================================================= */
const VAD_PARAMS = { threshold: 0.015, minSilenceMs: 1200, minSpeechMs: 800, padMs: 250, maxRegionS: 28, bundleTargetS: 30, seamS: 0.16 };

/* energy VAD -> [ [startSec, endSec], ... ], each region <= maxRegionS */
function detectSpeech(audio, sr, p) {
  const frame = Math.max(1, Math.round(sr * 0.030)); /* 30 ms frames */
  const n = audio.length;
  const flags = [];
  for (let i = 0; i < n; i += frame) {
    const end = Math.min(n, i + frame);
    let sum = 0;
    for (let j = i; j < end; j++) sum += audio[j] * audio[j];
    flags.push(Math.sqrt(sum / (end - i)) >= p.threshold);
  }
  const frameMs = 30;
  const minSil = Math.max(1, Math.round(p.minSilenceMs / frameMs));
  const minSp = Math.max(1, Math.round(p.minSpeechMs / frameMs));
  const pad = Math.round(p.padMs / frameMs);
  const runs = [];
  let i = 0;
  while (i < flags.length) {
    if (!flags[i]) { i++; continue; }
    let j = i + 1;
    while (j < flags.length) {
      if (flags[j]) { j++; continue; }
      let k = j; while (k < flags.length && !flags[k]) k++;
      if ((k - j) < minSil) { j = k; } else break; /* bridge short pauses */
    }
    runs.push([i, j]); i = j;
  }
  const out = [];
  for (const run of runs) {
    const a = run[0], b = run[1];
    if ((b - a) < minSp) continue; /* drop blips */
    let startS = Math.max(0, (a - pad)) * frame / sr;
    let endS = Math.min(n, (b + pad) * frame) / sr;
    while (endS - startS > p.maxRegionS + 0.01) {
      out.push([startS, startS + p.maxRegionS]);
      startS += p.maxRegionS;
    }
    out.push([startS, endS]);
  }
  return out;
}

/* greedy first-fit pack of regions into bundles <= targetS (with seams between) */
function packBundles(regions, sr, targetS, seamS) {
  const targetSamples = Math.round(targetS * sr);
  const seamSamples = Math.max(0, Math.round(seamS * sr));
  const bundles = [];
  let cur = null;
  for (const reg of regions) {
    const a = Math.round(reg[0] * sr), b = Math.round(reg[1] * sr);
    const rs = b - a;
    const add = (cur && cur.regs.length ? seamSamples : 0) + rs;
    if (cur && cur.regs.length && (cur.samples + add) > targetSamples) { bundles.push(cur); cur = null; }
    if (!cur) cur = { regs: [], samples: 0 };
    cur.samples += (cur.regs.length ? seamSamples : 0) + rs;
    cur.regs.push([a, b, reg[0]]);
  }
  if (cur && cur.regs.length) bundles.push(cur);
  return bundles;
}

/* concat a bundle's regions into one buffer + a sample-exact time map (segs).
   each seg = { b0, b1 (bundle-relative secs), o0 (original start sec) }. */
function materializeBundle(bundle, audio, sr, seamSamples) {
  let samples = 0;
  for (let i = 0; i < bundle.regs.length; i++) {
    samples += (bundle.regs[i][1] - bundle.regs[i][0]);
    if (i) samples += seamSamples;
  }
  const buffer = new Float32Array(samples);
  const segs = [];
  let cursor = 0;
  for (let i = 0; i < bundle.regs.length; i++) {
    const a = bundle.regs[i][0], b = bundle.regs[i][1], o0 = bundle.regs[i][2];
    if (i) cursor += seamSamples; /* leave the seam silent */
    buffer.set(audio.subarray(a, b), cursor);
    const rs = b - a;
    segs.push({ b0: cursor / sr, b1: (cursor + rs) / sr, o0 });
    cursor += rs;
  }
  return { buffer, segs };
}

/* map a bundle-relative timestamp back to original-audio seconds. single-region
   bundle reduces to o0 + bt; a timestamp in a seam snaps to the next region. */
function mapBundleTime(bt, segs) {
  if (bt == null) return null;
  if (bt <= segs[0].b0) return segs[0].o0;
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    if (bt <= s.b1) return s.o0 + (bt - s.b0);
    const next = segs[k + 1];
    if (next && bt < next.b0) return next.o0;
  }
  const last = segs[segs.length - 1];
  return last.o0 + (last.b1 - last.b0);
}

async function run() {
  if (state.busy || !state.file) return;
  setBusy(true);
  state.edited = false;
  const run = state.current = { stopped: false, decoding: true, stop: null };
  const stopped = new Promise((_, reject) => { run.stop = reject; });
  stopped.catch(() => {});   /* most runs are never waiting on it when it fires */
  maybeRequestNotify(); acquireWakeLock();
  dom.results.classList.remove("show");
  dom.partial.textContent = "";
  dom.plaintext.textContent = "";
  dom.segments.innerHTML = "";
  dom.metaline.textContent = "";
  stopSpan();
  teardownElementPlayback();      /* a fresh run uses the buffer backend; release any edit-mode element/URL */
  audioPlayback.mode = "buffer";
  audioPlayback.buffer = null;    /* new run -> rebuild from the new audio on first play */
  state.audio = null;
  state.bundles = state.spans = null;
  state.compareQueued = false;
  dom.cmpWrap.hidden = true;
  resetStages();

  const file = state.file;   /* another file may be chosen while this one is read */
  const language = dom.lang.value;
  const task = state.task;
  let entry = MODELS.find((x) => x.id === dom.model.value) || MODELS[0];
  const listen = HAS_WEBGPU && !modelChosen && language === "auto" && task !== "translate" && !entry.tiny;
  const loadChosen = (build) => {
    const pack = entry.packed ? packFor(entry, build, language, task) : null;
    relay.log("transcribe", { model: entry.name, pack: pack ? pack.url.replace(packBase(entry), "") : null, language, task });
    return loadFor(entry, pack ? pack.url : entry.id, language, task, "pack");
  };
  /* Cohere writes out a language it does not have as one it has, so the language comes first */
  const loadByLanguage = async (decoded) => {
    const audio = await decoded;
    if (run.stopped) throw new Stopped("Stopped");
    let heard = null, known = true;
    try {
      const first = packBundles(detectSpeech(audio, TARGET_RATE, VAD_PARAMS), TARGET_RATE, VAD_PARAMS.bundleTargetS, VAD_PARAMS.seamS)[0];
      if (first) {
        setStatus("Identifying the language\u2026");
        heard = await identify(materializeBundle(first, audio, TARGET_RATE, Math.round(VAD_PARAMS.seamS * TARGET_RATE)).buffer);
      }
    } catch (err) {
      if (err instanceof Stopped) throw err;
      relay.error("language not identified", { message: String(err && err.message || err) });
      known = false;
    }
    const covered = known && (!heard || COHERE_LANGS.includes(heard));
    relay.log("language", { heard, covered });
    entry = MODELS.find((x) => x.id === (covered ? COHERE.id : "pack:turbo"));
    if (!modelChosen && dom.model.value !== entry.id) { dom.model.value = entry.id; syncVsOptions(); updateTechNote(); }
    return loadChosen(covered ? dom.build.value : "all");
  };

  try {
    /* stages 1 + 2 overlap: decode audio while the model downloads */
    setStage("decode", "active");
    setStage("model", "active");
    setStatus("Preparing model and extracting audio\u2026");

    const decodePromise = fileToMono16k(file, (s) => { if (!run.stopped) setStatus(s); }, run)
      .then((audio) => { run.decoding = false; if (!run.stopped) setStage("decode", "done"); return audio; });

    const [audio, used] = await Promise.race([stopped, Promise.all([decodePromise, listen ? loadByLanguage(decodePromise) : loadChosen(dom.build.value)])]);
    setStage("model", "done");
    hideBar();

    const seconds = audio.length / TARGET_RATE;
    state.audio = audio;   /* retained for per-segment playback */
    console.log("[run] audio ready: %d samples (%ss)", audio.length, seconds.toFixed(1));

    /* stage 3: detect speech -> pack into <=30s bundles -> transcribe each bundle
       as one full-context window, rendering segments as each bundle lands. The
       growing, editable transcript doubles as the progress indicator. */
    setStage("transcribe", "active");
    dom.results.classList.add("show");
    setStatus("Detecting speech\u2026");
    const regions = detectSpeech(audio, TARGET_RATE, VAD_PARAMS);
    const bundles = packBundles(regions, TARGET_RATE, VAD_PARAMS.bundleTargetS, VAD_PARAMS.seamS);
    const speechS = regions.reduce((acc, r) => acc + (r[1] - r[0]), 0);
    const seamSamples = Math.round(VAD_PARAMS.seamS * TARGET_RATE);
    console.log("[vad] %d regions -> %d bundles, %ss speech / %ss total",
      regions.length, bundles.length, speechS.toFixed(0), seconds.toFixed(0));

    /* editable, growing surface (mirrors renderResult's fresh setup, but additive) */
    dom.plaintext.style.display = "none";
    dom.segments.innerHTML = "";
    dom.segwrap.style.display = "";
    dom.segwrap.open = true;
    const head = document.querySelector(".result-head h2");
    if (head) head.textContent = "Transcript";

    startTranscribeUI();
    transcribeProgress.totalWindows = bundles.length || 1;

    state.result = { text: "", chunks: [], elapsed: 0, file, model: used.id };
    const spans = [];
    if (state.file === file) { state.bundles = bundles; state.spans = spans; }
    state.runOpts = { language, task };
    let elapsed = 0;
    for (let r = 0; r < bundles.length; r++) {
      dom.partial.textContent = "";
      const built = materializeBundle(bundles[r], audio, TARGET_RATE, seamSamples);
      const spanS = built.buffer.length / TARGET_RATE;
      const out = await transcribe(built.buffer, language, task, spanS > 30 ? 30 : 0, r === 0);
      elapsed += out.elapsed;
      if (language === "auto" && out.language) state.result.language = out.language;

      const from = state.result.chunks.length;
      let lastStart = built.segs[0].o0;
      for (const c of (out.chunks || [])) {
        const ts = c.timestamp || [null, null];
        const st = ts[0] != null ? mapBundleTime(ts[0], built.segs) : lastStart;
        const en = ts[1] != null ? mapBundleTime(ts[1], built.segs) : null;
        lastStart = st;
        state.result.chunks.push({ timestamp: [st, en], text: c.text });
      }
      spans.push([from, state.result.chunks.length]);
      appendSegments(state.result.chunks, from, seconds, true);
      syncEditedText();

      transcribeProgress.windowsDone = r + 1;
      transcribeProgress.frac = (r + 1) / (bundles.length || 1);
    }
    transcribeProgress.done = true;
    state.result.elapsed = elapsed;
    dom.partial.textContent = "";
    stopTranscribeUI();
    hideBar();
    setStage("transcribe", "done");

    /* stage 4 */
    setStage("present", "done");
    if (!state.result.chunks.length) {
      dom.plaintext.style.display = "";
      dom.plaintext.textContent = "(no speech detected)";
      dom.segwrap.style.display = "none";
    }
    setResultMeta(state.result, seconds, true);
    setStatus("Done in " + elapsed.toFixed(1) + "s \u00b7 " + bundles.length + " bundles, " + state.result.chunks.length + " segments.");
    if (compareEntry() && bundles.length) {
      state.compareQueued = false;
      state.bundles = bundles; state.spans = spans;   /* a file chosen during the run cleared them */
      await compareBundles();
      if (state.file !== file) state.bundles = state.spans = null;
    }
    notify("Transcription complete", fmtClock(seconds) + " transcribed in " + elapsed.toFixed(1) + "s", false);
  } catch (err) {
    stopTranscribeUI();
    hideBar();
    dom.partial.textContent = "";
    /* a comparison reads the part that was transcribed */
    if (state.spans) state.bundles = state.spans.length ? state.bundles.slice(0, state.spans.length) : null;
    if (err instanceof Stopped) {
      const some = state.result && state.result.file === file && state.result.chunks.length && dom.segments.children.length;
      resetStages();
      if (!some) dom.results.classList.remove("show");
      setStatus(some ? "Stopped. The transcript up to that point is below." : "Stopped.");
    } else {
      console.error("[run] failed:", err);
      setStage("transcribe", null);
      setStatus(friendlyError(err), true);
      notify("Transcription failed", friendlyError(err), true);
    }
  } finally {
    stopTranscribeUI();
    releaseWakeLock();
    state.current = null;
    setBusy(false);
    if (state.compareQueued) setTimeout(startCompare, 0);
  }
}

/* =========================================================================
   Compare with a second model: the same speech bundles the primary model read go
   through the compare model, and each bundle's two readings are word-diffed (A2T.diff
   in the router). A row per bundle shows both, the words they disagree on marked, with
   a play button for that stretch of audio. Runs right after the primary transcript, or
   at once when the compare model is chosen after one.
   ========================================================================= */
async function compareBundles() {
  let entry = compareEntry();
  if (!entry || !state.bundles || !state.audio || !state.result) return;
  const { language, task } = state.runOpts;
  const pack = entry.packed ? packFor(entry, dom.build.value, language, task) : null;
  const model = pack ? pack.url : entry.id;
  const primary = MODELS.find((x) => x.id === (state.result.model || dom.model.value)) || MODELS[0];
  const bundles = state.bundles, spans = state.spans;
  const n = bundles.length;
  relay.log("compare", { a: primary.name, b: entry.name, pack: pack ? pack.url.replace(packBase(entry), "") : null, bundles: n });

  state.phase = "compare";
  dom.cmpWrap.hidden = false;
  dom.cmpRows.innerHTML = '<div class="cmp-row head"><span></span><span class="cmp-lbl"><span class="sw a"></span>' + asrName(primary) + '</span><span class="cmp-lbl"><span class="sw b"></span>' + asrName(entry) + '</span></div>';
  dom.cmpStat.textContent = "";
  dom.cmpPartial.textContent = "";
  let differ = 0, hunks = 0, words = 0, agreeing = 0, elapsed = 0;
  try {
    setStatus("Loading " + asrName(entry) + " for the comparison…");
    const used = await loadFor(entry, model, language, task, "compare pack");
    if (used !== entry) {   /* a replacement loaded: name it, and do not compare a model with itself */
      if (used.id === primary.id) throw new Error(asrName(entry) + " did not load, and its replacement is the model that made this transcript.");
      entry = used;
      dom.cmpRows.querySelector(".head .sw.b").nextSibling.textContent = asrName(entry);
    }
    const seamSamples = Math.round(VAD_PARAMS.seamS * TARGET_RATE);
    showBar();
    for (let r = 0; r < n; r++) {
      setStatus("Comparing with " + asrName(entry) + " · bundle " + (r + 1) + "/" + n);
      dom.barFill.style.width = ((r / n) * 100).toFixed(1) + "%";
      dom.cmpPartial.textContent = "";
      const built = materializeBundle(bundles[r], state.audio, TARGET_RATE, seamSamples);
      const spanS = built.buffer.length / TARGET_RATE;
      const out = await transcribe(built.buffer, language, task, spanS > 30 ? 30 : 0, r === 0);
      elapsed += out.elapsed || 0;
      const [c0, c1] = spans[r];
      const aText = state.result.chunks.slice(c0, c1).map((c) => (c.text || "").trim()).filter(Boolean).join(" ");
      const bText = (out.chunks && out.chunks.length
        ? out.chunks.map((c) => (c.text || "").trim()).filter(Boolean).join(" ") : (out.text || "")).trim();
      const d = A2T.diff(aText, bText);
      if (d.hunks) { differ++; hunks += d.hunks; }
      words += d.words; agreeing += (d.agree || 0) * d.words;
      dom.cmpRows.appendChild(makeCompareRow(bundles[r], d));
    }
    dom.cmpStat.className = "cmp-stat" + (differ ? "" : " same");
    dom.cmpStat.textContent = differ
      ? differ + " of " + n + " bundles differ · " + hunks + (hunks > 1 ? " differences" : " difference") + " · " + (words ? (agreeing / words * 100).toFixed(1) : "100") + "% of words agree"
      : "The two models agree everywhere";
    setStatus("Compared with " + asrName(entry) + " in " + elapsed.toFixed(1) + "s.");
  } catch (err) {
    const halted = err instanceof Stopped, say = halted ? "Comparison stopped." : "Comparison failed: " + friendlyError(err);
    if (!halted) console.error("[compare] failed:", err);
    dom.cmpStat.className = "cmp-stat";
    dom.cmpStat.textContent = say;
    setStatus(say, !halted);
  } finally {
    state.phase = null;
    dom.cmpPartial.textContent = "";
    hideBar();
  }
}
function makeCompareRow(bundle, d) {
  const row = document.createElement("div");
  row.className = "cmp-row seg-row" + (d.hunks === 0 ? " same" : "");
  const first = bundle.regs[0], last = bundle.regs[bundle.regs.length - 1];
  const start = first[2], end = last[2] + (last[1] - last[0]) / TARGET_RATE;
  const btn = document.createElement("button");
  btn.className = "ts";
  btn.type = "button";
  btn.title = "Play this stretch";
  btn.innerHTML = '<span class="glyph">▶</span><span>' + fmtClock(start) + " → " + fmtClock(end) + "</span>";
  btn.disabled = !playbackReady();
  btn.addEventListener("click", () => playSpan(start, end, btn));
  const a = document.createElement("div"), b = document.createElement("div");
  a.className = b.className = "tx";
  a.innerHTML = d.a; b.innerHTML = d.b;   /* A2T.diff escapes the text */
  row.append(btn, a, b);
  return row;
}
/* the compare model was chosen after a transcript: compare now, on the same audio */
async function startCompare() {
  state.compareQueued = false;
  if (state.busy || !compareEntry() || !state.bundles || !state.bundles.length || !state.audio) return;
  setBusy(true);
  acquireWakeLock();
  try { await compareBundles(); }
  finally {
    releaseWakeLock();
    setBusy(false);
    if (state.compareQueued) setTimeout(startCompare, 0);
  }
}

function friendlyError(err) {
  const m = (err && err.message) || String(err);
  if (/file:\/\/|module worker|importScripts/i.test(m)) return "This page must be served over http(s) \u2014 open it from a local/static server, not the filesystem.";
  if (/webgpu|gpu adapter/i.test(m)) return "WebGPU initialization failed: " + m + ". Try a smaller model or a Chromium browser.";
  if (/out of memory|allocation|oom|array buffer/i.test(m)) return "Not enough memory to load this model \u2014 switch to a smaller model (small / base / tiny) and try again.";
  if (/ffmpeg/i.test(m)) return "Audio extraction failed: " + m;
  return "Error: " + m;
}

/* ---- result rendering ---- */
/* =========================================================================
   Per-segment audio playback. Plays the decoded 16 kHz mono input (exactly what
   the model heard) for a given [start,end] span, so a questionable segment can be
   checked against the audio. Robust for both audio and video inputs and guaranteed
   to share the transcript's timeline. Low-fi by design (it's the model's input).
   ========================================================================= */
/* Two playback backends behind playSpan/stopSpan:
   - "buffer": fresh transcription slices the already-decoded 16kHz mono state.audio
     (sample-accurate, and free since the buffer is a transcription byproduct).
   - "element": the edit tab seeks the ORIGINAL file in an <audio> element, so loading
     skips the full decode/resample entirely and playback is full-fidelity.
   Mode is set by run() (buffer) and loadForEditing (element); the displayed result always
   matches the active mode because each path rewrites the results panel as it sets the mode. */
const audioPlayback = { ctx: null, buffer: null, source: null, button: null, mode: "buffer", el: null, url: null, onTime: null };

function playbackReady() {
  return audioPlayback.mode === "element" ? !!audioPlayback.el : !!(state.audio && state.audio.length);
}

function setupElementPlayback(file) {
  teardownElementPlayback();
  audioPlayback.buffer = null;   /* release any prior buffer backend */
  state.audio = null;
  const url = URL.createObjectURL(file);
  const el = new Audio();
  el.preload = "metadata";
  el.src = url;
  audioPlayback.mode = "element";
  audioPlayback.el = el;
  audioPlayback.url = url;
  return el;
}

function teardownElementPlayback() {
  if (audioPlayback.el) { try { audioPlayback.el.pause(); } catch (e) {} }
  if (audioPlayback.url) { try { URL.revokeObjectURL(audioPlayback.url); } catch (e) {} }
  audioPlayback.el = null;
  audioPlayback.url = null;
  audioPlayback.onTime = null;
}

function ensurePlayBuffer() {
  if (audioPlayback.buffer) return audioPlayback.buffer;
  if (!state.audio || !state.audio.length) return null;
  if (!audioPlayback.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioPlayback.ctx = new AC();
  }
  const buf = audioPlayback.ctx.createBuffer(1, state.audio.length, TARGET_RATE);
  buf.copyToChannel(state.audio, 0);
  audioPlayback.buffer = buf;
  return buf;
}

function setPlayButtonState(btn, playing) {
  if (!btn) return;
  btn.classList.toggle("playing", playing);
  const glyph = btn.querySelector(".glyph");
  if (glyph) glyph.textContent = playing ? "\u25A0" : "\u25B6"; /* stop square / play triangle */
}

function stopSpan() {
  if (audioPlayback.source) {   /* buffer backend */
    try { audioPlayback.source.onended = null; audioPlayback.source.stop(); } catch (e) {}
    audioPlayback.source = null;
  }
  if (audioPlayback.el) {       /* element backend */
    try { audioPlayback.el.pause(); } catch (e) {}
    if (audioPlayback.onTime) { audioPlayback.el.removeEventListener("timeupdate", audioPlayback.onTime); audioPlayback.onTime = null; }
    audioPlayback.el.onended = null;
  }
  if (audioPlayback.button) { setPlayButtonState(audioPlayback.button, false); audioPlayback.button = null; }
}

function playSpan(start, end, btn) {
  /* clicking the row that is already playing stops it (button is the active indicator for both backends) */
  if (audioPlayback.button === btn) { stopSpan(); return; }
  stopSpan();
  if (audioPlayback.mode === "element") playSpanElement(start, end, btn);
  else playSpanBuffer(start, end, btn);
}

function playSpanBuffer(start, end, btn) {
  const buf = ensurePlayBuffer();
  if (!buf) { console.warn("[play] no decoded audio available"); return; }
  const ctx = audioPlayback.ctx;
  if (ctx.state === "suspended") { ctx.resume().catch((e) => console.warn("[play] resume failed", e)); }
  const s = Math.max(0, start || 0);
  const e = (end != null && end > s) ? end : buf.duration;
  const dur = Math.min(buf.duration - s, e - s);
  if (dur <= 0) { console.warn("[play] empty span"); return; }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.onended = () => { if (audioPlayback.source === src) stopSpan(); };
  try { src.start(0, s, dur); } catch (e) { console.error("[play] start failed", e); return; }
  audioPlayback.source = src;
  audioPlayback.button = btn;
  setPlayButtonState(btn, true);
  console.log("[play:buffer] %ss .. %ss (%ss)", s.toFixed(2), (s + dur).toFixed(2), dur.toFixed(2));
}

function playSpanElement(start, end, btn) {
  const el = audioPlayback.el;
  if (!el) { console.warn("[play] no audio element"); return; }
  const s = Math.max(0, start || 0);
  const e = (end != null && end > s) ? end : (isFinite(el.duration) ? el.duration : Infinity);
  /* timeupdate fires ~4x/s, so the span end is honored within ~250ms -- fine for spot-checking */
  const onTime = () => { if (el.currentTime >= e) stopSpan(); };
  audioPlayback.onTime = onTime;
  el.addEventListener("timeupdate", onTime);
  el.onended = () => { if (audioPlayback.button === btn) stopSpan(); };
  audioPlayback.button = btn;
  setPlayButtonState(btn, true);
  try { el.currentTime = s; } catch (err) { console.warn("[play] seek failed", err); }
  el.play().catch((err) => { console.error("[play:element] play failed", err); stopSpan(); });
  console.log("[play:element] %ss .. %ss", s.toFixed(2), (e === Infinity ? "end" : e.toFixed(2)));
}

/* Whisper segment END times are unreliable (often truncated, with the spoken audio
   spilling into the gap before the next segment). The effective end of a segment is the
   NEXT segment's start; the last runs to the end of the decoded audio. Start times are the
   trustworthy anchors. Returns null when neither a later start nor an audio length is known
   (caller decides the fallback). Single source for display, playback, and SRT export. */
function effectiveEnd(chunks, i, audioSeconds) {
  const ts = chunks[i] && chunks[i].timestamp;
  if (!ts || ts[0] == null) return null;
  const nxt = chunks[i + 1];
  const nextStart = (nxt && nxt.timestamp && nxt.timestamp.length) ? nxt.timestamp[0] : null;
  if (nextStart != null && nextStart > ts[0]) return nextStart;
  if (audioSeconds && audioSeconds > ts[0]) return audioSeconds;
  return null;
}

/* build one segment row. play-end is recomputed live from the chunks array so it
   stays correct as later bundles refine the boundary. */
function makeSegRow(chunks, ci, audioSeconds, editable) {
  const c = chunks[ci];
  const ts = (c.timestamp && c.timestamp.length) ? c.timestamp : [null, null];
  const row = document.createElement("div");
  row.className = "seg-row";

  const btn = document.createElement("button");
  btn.className = "ts";
  btn.type = "button";
  const glyph = document.createElement("span");
  glyph.className = "glyph";
  glyph.textContent = "\u25B6";
  const label = document.createElement("span");
  const refresh = function () {
    const pe = effectiveEnd(chunks, ci, audioSeconds);
    label.textContent = fmtClock(ts[0]) + (pe != null ? " \u2192 " + fmtClock(pe) : "");
  };
  refresh();
  btn.appendChild(glyph);
  btn.appendChild(label);
  if (ts[0] == null || !playbackReady()) {
    btn.disabled = true;
    btn.title = "No audio available for playback";
  } else {
    btn.title = "Play this span";
    btn.addEventListener("click", () => playSpan(ts[0], effectiveEnd(chunks, ci, audioSeconds), btn));
  }

  const x = document.createElement("div");
  x.className = "tx";
  x.textContent = (c.text || "").trim();
  if (editable) {
    x.contentEditable = "true";
    x.spellcheck = true;
    x.classList.add("editing");
    x.addEventListener("input", function () { c.text = x.textContent; state.edited = true; syncEditedText(); });
  }

  row.appendChild(btn);
  row.appendChild(x);
  row._refreshLabel = refresh;   /* used to refine the boundary end when a successor arrives */
  return row;
}

/* append rows for chunks[fromIndex..end). purely additive: existing rows (and any
   in-progress edits) are never rebuilt; only the prior boundary row's end label is
   refreshed now that it has a successor. */
function appendSegments(chunks, fromIndex, audioSeconds, editable) {
  if (fromIndex > 0) {
    const prev = dom.segments.children[fromIndex - 1];
    if (prev && prev._refreshLabel) prev._refreshLabel();
  }
  for (let ci = fromIndex; ci < chunks.length; ci++) {
    dom.segments.appendChild(makeSegRow(chunks, ci, audioSeconds, editable));
  }
  if (chunks.length) dom.segwrap.style.display = "";
}

/* heading + meta line, shared by the fresh (stats) and loaded-for-editing paths */
function setResultMeta(out, audioSeconds, editable) {
  const h2 = document.querySelector(".result-head h2");
  const hasStats = (out.elapsed != null);   /* fresh runs carry compute stats; loaded-for-editing do not */
  if (h2) h2.textContent = hasStats ? "Transcript" : "Edit transcript";

  if (!hasStats) {
    dom.metaline.textContent = (out.chunks ? out.chunks.length : 0) + " segments - " + fmtClock(audioSeconds) + " audio - editing (downloads reflect your edits)";
    return;
  }

  const rt = audioSeconds > 0 ? (audioSeconds / out.elapsed).toFixed(1) + "\u00d7 real-time" : "";
  dom.metaline.textContent = [
    asrName(MODELS.find((x) => x.id === (out.model || dom.model.value)) || MODELS[0]),
    out.language ? "language " + out.language : "",
    (out.model === TINY.id ? "wasm" : DEVICE).toUpperCase(),
    fmtClock(audioSeconds) + " audio",
    out.elapsed.toFixed(1) + "s compute",
    rt,
    editable ? "editable (downloads reflect your edits)" : ""
  ].filter(Boolean).join("  \u00b7  ");
}

function renderResult(out, audioSeconds, editable) {
  dom.partial.textContent = "";
  if (editable) {
    dom.plaintext.style.display = "none";
  } else {
    dom.plaintext.style.display = "";
    dom.plaintext.textContent = out.text || "(no speech detected)";
  }

  dom.segments.innerHTML = "";
  if (out.chunks && out.chunks.length) {
    appendSegments(out.chunks, 0, audioSeconds, editable);
  } else {
    dom.segwrap.style.display = "none";
  }

  if (editable) dom.segwrap.open = true;
  setResultMeta(out, audioSeconds, editable);
}

/* ---- helpers ---- */
function fmtBytes(n) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"]; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return v.toFixed(i ? 1 : 0) + " " + u[i];
}
function fmtClock(sec) {
  if (sec == null || isNaN(sec)) return "--:--";
  sec = Math.max(0, sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const pad = (x) => String(x).padStart(2, "0");
  return (h ? pad(h) + ":" : "") + pad(m) + ":" + pad(s);
}
function fmtSrtTime(sec) {
  const all = Math.round(Math.max(0, sec || 0) * 1000);   /* whole milliseconds: 1.2 s must not come out as 1,199 */
  const h = Math.floor(all / 3600000);
  const m = Math.floor((all % 3600000) / 60000);
  const s = Math.floor((all % 60000) / 1000);
  const ms = all % 1000;
  const pad = (x, n) => String(x).padStart(n || 2, "0");
  return pad(h) + ":" + pad(m) + ":" + pad(s) + "," + pad(ms, 3);
}
function toSrt(chunks, audioSeconds, normalize) {
  if (!chunks || !chunks.length) return "";
  return chunks.map((c, i) => {
    const ts = c.timestamp || [0, 0];
    /* fresh transcripts: rewrite the end to the displayed effective span (next-start / audio end).
       loaded .srt (normalize=false): keep the authored end untouched. */
    const eff = normalize ? effectiveEnd(chunks, i, audioSeconds) : null;
    const end = eff != null ? eff : (ts[1] != null ? ts[1] : ts[0]);
    return (i + 1) + "\n" + fmtSrtTime(ts[0]) + " --> " + fmtSrtTime(end) + "\n" + (c.text || "").trim() + "\n";
  }).join("\n");
}
function downloadBlob(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function baseName() {
  const f = (state.result && state.result.file) || state.file;
  const n = (f && f.name) || "transcript";
  return n.replace(/\.[^.]+$/, "") || "transcript";
}

/* =========================================================================
   Wake Lock + system notifications (best-effort)
   Long jobs let the user look away; keep the screen awake while the tab is
   visible, and ping them on finish if the tab is in the background.
   ========================================================================= */
let wakeLock = null;
async function acquireWakeLock() {
  try {
    if (navigator.wakeLock && navigator.wakeLock.request && !document.hidden) {
      wakeLock = await navigator.wakeLock.request("screen");
      const held = wakeLock;   /* hiding the page releases it; coming back takes it again */
      held.addEventListener("release", () => { if (wakeLock === held) wakeLock = null; });
      console.log("[wakelock] acquired");
    }
  } catch (e) { console.log("[wakelock] unavailable:", e && e.message); }
}
async function releaseWakeLock() {
  try { if (wakeLock) { await wakeLock.release(); console.log("[wakelock] released"); } }
  catch (e) {} finally { wakeLock = null; }
}
function maybeRequestNotify() {
  try {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(function () {});
    }
  } catch (e) {}
}
function notify(title, body, isError) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (!document.hidden) return;   /* tab is in view -> the in-page status already says it */
    const n = new Notification(title, { body: body, icon: "/favicon.ico", tag: "a2t-transcriber" });
    n.onclick = function () { try { window.focus(); } catch (e) {} n.close(); };
  } catch (e) { console.log("[notify] failed:", e && e.message); }
}

/* =========================================================================
   Edit an existing transcript: load a prior audio/video file plus its
   transcript (.srt keeps timestamps + per-segment playback; .txt loads as
   plain lines), edit the segment text in place, then re-download. Reuses the
   results view, per-segment playback, and the .txt/.srt/.wav exporters.
   ========================================================================= */
function parseSrt(text) {
  const blocks = text.replace(/\r/g, "").split(/\n\n+/);
  const chunks = [];
  const toSec = function (h, m, sec, ms) { return (+h) * 3600 + (+m) * 60 + (+sec) + (+ms) / 1000; };
  for (const b of blocks) {
    const lines = b.split("\n").filter(function (l) { return l.trim() !== ""; });
    if (!lines.length) continue;
    let i = 0;
    if (/^\d+$/.test(lines[0].trim())) i = 1;   /* skip the optional index line */
    const tline = lines[i] || "";
    const m = tline.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
    if (!m) { chunks.push({ timestamp: [null, null], text: lines.slice(i).join(" ") }); continue; }
    chunks.push({ timestamp: [toSec(m[1], m[2], m[3], m[4]), toSec(m[5], m[6], m[7], m[8])], text: lines.slice(i + 1).join(" ").trim() });
  }
  return chunks;
}
function parseTxtToChunks(text) {
  const lines = text.replace(/\r/g, "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
  if (!lines.length) return [{ timestamp: [null, null], text: text.trim() }];
  return lines.map(function (l) { return { timestamp: [null, null], text: l }; });
}
/* =========================================================================
   Edit-mode text sync: recompose the flowing transcript from the per-segment
   chunks after any segment edit (or after loading an external .srt/.txt).
   ========================================================================= */
function syncEditedText() {
  if (!state.result || !state.result.chunks) return;
  /* a loaded .txt keeps its lines */
  state.result.text = state.result.chunks.map(function (c) { return (c.text || "").trim(); }).filter(Boolean).join(state.result.sep || " ");
}
async function loadForEditing() {
  const af = state.editAudio;
  const tf = state.editTranscript;
  if (!af || !tf) return;
  dom.editLoad.disabled = true;
  dom.editBar.classList.add("show", "indeterminate");
  try {
    stopSpan();
    setEditStatus("Reading media\u2026");
    /* Edit mode plays the original file directly (no Whisper here), so seek an <audio>
       element instead of decoding/resampling. Only metadata is read -> near-instant. */
    const el = setupElementPlayback(af);
    const playable = await new Promise((res) => {
      if (el.readyState >= 1 && isFinite(el.duration)) return res(true);
      el.addEventListener("loadedmetadata", () => res(true), { once: true });
      el.addEventListener("error", () => res(false), { once: true });
    });
    let audioSeconds;
    if (playable) {
      audioSeconds = isFinite(el.duration) ? el.duration : 0;
    } else {
      /* the element can't play this container/codec (e.g. mkv): fall back to the decode
         path so playback still works, at the cost of the resample wait. */
      console.warn("[edit] element playback unsupported for this file, decoding for playback");
      teardownElementPlayback();
      audioPlayback.mode = "buffer";
      audioPlayback.buffer = null;
      setEditStatus("Decoding audio\u2026 long recordings can take a moment.");
      const audio = await fileToMono16k(af, function (st) { setEditStatus(st); });
      state.audio = audio;
      audioSeconds = audio.length / TARGET_RATE;
    }
    acceptFile(af);   /* register as the working file (re-download naming, optional re-transcribe) */
    dom.cmpWrap.hidden = true;   /* a loaded transcript has no run to compare against */
    setEditStatus("Reading transcript\u2026");
    const text = await tf.text();
    const isSrt = /\.srt$/i.test(tf.name) || /-->/.test(text);
    const chunks = isSrt ? parseSrt(text) : parseTxtToChunks(text);
    state.result = { text: "", chunks: chunks, elapsed: null, file: af, sep: isSrt ? " " : "\n" };
    syncEditedText();
    dom.results.classList.add("show");
    renderResult(state.result, audioSeconds, true);
    setEditStatus("Loaded " + chunks.length + " segment(s). Edit text, play any segment to check it, then download.");
    dom.results.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    console.error("[edit] load failed:", err);
    setEditStatus(friendlyError(err), true);
  } finally {
    dom.editBar.classList.remove("show", "indeterminate");
    dom.editLoad.disabled = !(state.editAudio && state.editTranscript);
  }
}

/* =========================================================================
   Wiring
   ========================================================================= */
/* file names are shown as text: one can hold markup */
function showFileMeta(node, file, type) {
  const b = document.createElement("b");
  b.textContent = file.name;
  node.replaceChildren(b, " \u00b7 " + fmtBytes(file.size) + (type ? " \u00b7 " + type : ""));
}
function acceptFile(file) {
  if (!file) return;
  state.file = file;
  state.bundles = state.spans = null;   /* a compare chosen from now on waits for this file's run */
  dom.drop.classList.add("has-file");
  dom.filemeta.hidden = false;
  showFileMeta(dom.filemeta, file, file.type);
  dom.run.disabled = state.busy;
  setStatus("Ready.");
  console.log("[file] %s (%s, %d bytes)", file.name, file.type, file.size);
}

/* Reusable drag-drop / click-to-pick zone: wires a zone element to its hidden file input
   and invokes onFile(file) on a drop or a pick. One definition shared by the transcribe
   picker and both edit pickers, so all three behave identically. */
function makeDropZone(zone, input, onFile) {
  zone.addEventListener("click", () => input.click());
  input.addEventListener("change", (e) => onFile(e.target.files && e.target.files[0]));
  ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("hover"); }));
  zone.addEventListener("dragleave", (e) => { e.preventDefault(); zone.classList.remove("hover"); });
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("hover");
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) onFile(f);
  });
}

/* edit tab: the File is the source of truth (drop and click feed the same slot), so the
   zone shows the chosen name and loadForEditing reads state, not the input element. */
function acceptEditFile(slot, file) {
  if (!file) return;
  const zone = slot === "editAudio" ? dom.editAudioZone : dom.editTranscriptZone;
  const meta = slot === "editAudio" ? dom.editAudioMeta : dom.editTranscriptMeta;
  state[slot] = file;
  zone.classList.add("has-file");
  meta.hidden = false;
  showFileMeta(meta, file);
  console.log("[edit-file] %s = %s (%d bytes)", slot, file.name, file.size);
  updateEditLoadState();
}

/* main media file arrives from the shared router; edit-mode zones stay local */
const trSection = document.getElementById("tr-section");
window.addEventListener("intake:transcribe", e => { 
  const file = e.detail[0];
  trSection.hidden = false;
  modelFor(!!file.a2tRun);
  acceptFile(file);
  if (!file.a2tRun) return;
  selectTab("transcribe");
  /* a recording made on this page starts at once, unless that would cut off a run or wipe corrections */
  file.a2tHeld = state.busy ? "Recorded. Press Transcribe when the current transcription is done."
    : state.edited ? "Recorded. You have corrected the transcript below: press Transcribe to replace it with this recording." : "";
  if (file.a2tHeld) return;
  run();
});
makeDropZone(dom.editAudioZone, dom.editAudio, (f) => acceptEditFile("editAudio", f));
makeDropZone(dom.editTranscriptZone, dom.editTranscript, (f) => acceptEditFile("editTranscript", f));
function modelFor(recording) {
  forRecording = recording;
  const id = autoModel();
  if (modelChosen || dom.model.value === id || dom.vs.value === id) return;   /* a comparison keeps its second model */
  dom.model.value = id;
  syncVsOptions(); updateTechNote(); A2T.sync();
}
window.addEventListener("recording:start", () => modelFor(true));
dom.model.addEventListener("change", () => { modelChosen = true; syncVsOptions(); updateTechNote(); A2T.sync(); });
dom.build.addEventListener("change", () => { updateTechNote(); A2T.sync(); });
dom.lang.addEventListener("change", () => { modelFor(forRecording); updateTechNote(); A2T.sync(); });

dom.task.addEventListener("change", () => {
  const r = dom.task.querySelector('input[name="task"]:checked');
  if (r) state.task = r.value;
  modelFor(forRecording);
  updateTechNote();
  A2T.sync();
});

/* Compare with: off hides the comparison; a model chosen after a transcript compares at once */
dom.vs.addEventListener("change", () => {
  syncVsOptions();
  updateTechNote();
  A2T.sync();
  if (!compareEntry()) { if (!state.busy) dom.cmpWrap.hidden = true; return; }
  if (state.busy) { if (state.phase === "compare") state.compareQueued = true; return; }
  startCompare();
});
dom.cmpOnly.addEventListener("change", () => dom.cmpRows.classList.toggle("only-diff", dom.cmpOnly.checked));

dom.run.addEventListener("click", run);
dom.stop.addEventListener("click", stopRun);

dom.copy.addEventListener("click", async () => {
  const text = (state.result && state.result.text) || "";
  try { await navigator.clipboard.writeText(text); dom.copy.textContent = "Copied"; }
  catch (e) {
    /* clipboard API can throw if document is not focused; fall back to execCommand */
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); dom.copy.textContent = "Copied"; }
    catch (e2) { dom.copy.textContent = "Copy failed"; }
    ta.remove();
  }
  setTimeout(() => (dom.copy.textContent = "Copy"), 1400);
});
dom.dlTxt.addEventListener("click", () => {
  if (state.result) downloadBlob(baseName() + ".txt", state.result.text || "", "text/plain");
});
dom.dlSrt.addEventListener("click", () => {
  if (!state.result) return;
  const audioSeconds = state.audio ? state.audio.length / TARGET_RATE : 0;
  /* normalize only for fresh transcripts (elapsed != null); a loaded .srt keeps its authored ends */
  const normalize = state.result.elapsed != null;
  downloadBlob(baseName() + ".srt", toSrt(state.result.chunks, audioSeconds, normalize), "text/plain");
});

function updateEditLoadState() {
  dom.editLoad.disabled = !(state.editAudio && state.editTranscript);
}
dom.editLoad.addEventListener("click", loadForEditing);

/* mode tabs: swap the visible input panel. The 01-04 pipeline is transcribe-only,
   so hide it on the edit tab; the edit panel carries its own progress feedback. */
function selectTab(mode) {
  const isEdit = mode === "edit";
  dom.tabTranscribe.setAttribute("aria-selected", String(!isEdit));
  dom.tabEdit.setAttribute("aria-selected", String(isEdit));
  dom.panelTranscribe.hidden = isEdit;
  dom.panelEdit.hidden = !isEdit;
  dom.pipeline.hidden = isEdit;
  console.log("[tab] mode =", mode);
}
dom.tabTranscribe.addEventListener("click", () => { selectTab("transcribe"); A2T.sync(); });
dom.tabEdit.addEventListener("click", () => { selectTab("edit"); A2T.sync(); });

/* ---- settings in the address bar (see A2T in the router) ----
   The model is written once it is chosen, the other settings when they differ from the default. */
(function urlSettings() {
  const q = A2T.qs;
  const pick = (node, v) => { if (v != null && [...node.options].some((o) => o.value === v)) node.value = v; };
  const m = modelFromAlias(q.get("asr"));
  if (m) dom.model.value = m;
  modelChosen = !!m;
  const vs = modelFromAlias(q.get("asr2"));
  if (vs) dom.vs.value = vs;
  pick(dom.build, q.get("build"));
  pick(dom.lang, q.get("lang"));
  const t = dom.task.querySelector('input[name="task"][value="' + (q.get("task") === "translate" ? "translate" : "transcribe") + '"]');
  if (t) { t.checked = true; state.task = t.value; }
  modelFor(false);
  if (q.get("tab") === "edit") selectTab("edit");
  syncVsOptions();
  updateTechNote();
  A2T.register("transcribe", {
    el: trSection, keys: ["asr", "asr2", "build", "lang", "task", "tab"],
    params: () => ({
      asr: modelChosen ? modelAlias(dom.model.value) : null,
      asr2: compareEntry() ? modelAlias(dom.vs.value) : null,
      build: dom.build.value === "en" ? null : dom.build.value,
      lang: dom.lang.value === "auto" ? null : dom.lang.value,
      task: state.task === "transcribe" ? null : state.task,
      tab: dom.panelEdit.hidden ? null : "edit",
    }),
    hasContent: () => !!(state.file || state.editAudio || state.editTranscript),
  });
})();

document.addEventListener("visibilitychange", function () {
  if (!document.hidden && state.busy && !wakeLock) acquireWakeLock();
});

console.log("[ready] Local Transcriber initialized");
