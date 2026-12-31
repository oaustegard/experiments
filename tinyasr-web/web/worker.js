// Module worker for TinyASR, speaking the messages of whisper-pack's and cohere-transcribe-pack's workers.
//
//   in:  { type: "load", model: <pack directory URL>, language }
//        { type: "transcribe", audio: Float32Array (16 kHz mono), language, first }
//        { type: "identify", audio }: only the language, answered by `complete` with no text; needs no pack
//   out: { type: "download", payload: { status: "progress", file, loaded, total } }
//        { type: "ready", model, cached }   { type: "partial", text }   { type: "progress", frac }
//        { type: "complete", text, chunks: [{ timestamp: [s, e], text }], words, elapsed, language }
//        { type: "log", message }           { type: "error", message }
//
// language: "auto" or a code from packs.js. With "auto" the language is identified on the message marked `first`
// (the start of a recording) and kept for the ones after it. The pack for a known language downloads during "load",
// otherwise once the language is identified. `elapsed` leaves downloads out. Runs on one CPU thread; no WebGPU.
import { TinyAsr, wordsToText, wordsToChunks } from "./engine.js";
import { packFor } from "./packs.js";

const CACHE = "tinyasr-packs-v1";
let engine = null, base = null, detected = null, queue = Promise.resolve();
const post = (m) => self.postMessage(m);
const log = (message) => post({ type: "log", message });

const unpack = async (blob) => new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());

/** A .gz file, unpacked. A download that unpacks is kept in the browser's cache, so the next visit needs none. */
async function getGz(name, { report = false } = {}) {
  const url = base + name + ".gz";
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return await unpack(await hit.blob());
  } catch { /* storage is off or the copy is damaged: download */ }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const total = +r.headers.get("content-length") || 0, parts = [];
  let loaded = 0;
  for (const rd = r.body.getReader(); ;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); loaded += value.length;
    if (report) post({ type: "download", payload: { status: "progress", file: name, loaded, total: Math.max(total, loaded) } });
  }
  if (total && loaded !== total) throw new Error(`${name}: the download stopped at ${loaded} of ${total} bytes`);
  const blob = new Blob(parts), bytes = await unpack(blob);
  try { if (cache) await cache.put(url, new Response(blob)); } catch { /* no room: the next visit downloads it again */ }
  return bytes;
}

/** The relaxed-SIMD build where the browser accepts it (faster), else the plain one. */
async function getWasm() {
  for (const f of ["tinyasr-relaxed.wasm", "tinyasr.wasm"]) {
    const r = await fetch(new URL("vendor/" + f, import.meta.url));
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    const b = await r.arrayBuffer();
    if (WebAssembly.validate(b)) { log("engine " + f); return b; }
  }
  throw new Error("this browser cannot run the speech engine (it lacks WebAssembly SIMD)");
}

async function ensurePack(p) {
  if (engine.pack === p.pack) return;
  const t0 = performance.now();
  engine.loadPack(p.pack, await getGz(p.pack + ".tzf", { report: true }));
  log(`pack ${p.pack} ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

function pick(language) {
  const p = packFor(language);
  if (!p) throw new Error(`TinyASR has no pack for the language "${language}"`);
  return p;
}

async function handle(m) {
  if (m.type === "load") {
    const dir = m.model.endsWith("/") ? m.model : m.model + "/", cached = !!engine && base === dir;
    if (!cached) {
      base = dir; engine = null; detected = null;
      const [wasm, vad, para, lid] = await Promise.all([getWasm(), getGz("silero_vad.onnx"), getGz("tinypar.tpar"), getGz("tinylid.bin")]);
      engine = await TinyAsr.create({ wasm, vad, para, lid });
    }
    if (m.language && m.language !== "auto") await ensurePack(pick(m.language));
    post({ type: "ready", model: m.model, cached });
  } else if (m.type === "identify") {
    if (!engine) throw new Error("Model not loaded");
    const t = performance.now(), d = engine.detect(m.audio, (c) => !!packFor(c));
    if (d) log(`language ${d.lang} (p ${d.p.toFixed(2)}, ${d.speech.toFixed(1)} s of speech)`);
    post({ type: "complete", text: "", chunks: [], words: [], elapsed: (performance.now() - t) / 1000, language: d ? packFor(d.lang).lang : null });
  } else if (m.type === "transcribe") {
    if (!engine) throw new Error("Model not loaded");
    let ms = 0, p;
    if (m.language && m.language !== "auto") p = pick(m.language);
    else {
      if (m.first) detected = null;
      if (!detected) {
        const t = performance.now(), d = engine.detect(m.audio, (c) => !!packFor(c));
        ms += performance.now() - t;
        if (!d) { post({ type: "complete", text: "", chunks: [], words: [], elapsed: ms / 1000, language: null }); return; }
        log(`language ${d.lang} (p ${d.p.toFixed(2)}, ${d.speech.toFixed(1)} s of speech)`);
        detected = packFor(d.lang);
      }
      p = detected;
    }
    await ensurePack(p);
    const t = performance.now(), seconds = m.audio.length / 16000;
    const words = engine.transcribe(m.audio, p.code, {
      beam: p.lang === "en" ? 4 : 1,   // English gains 0.5 WER points for 31% more time; Norwegian gained nothing (RESULTS.md, finding 4)
      onWords: (w, at) => { post({ type: "partial", text: wordsToText(w) }); post({ type: "progress", frac: Math.min(1, at / seconds) }); },
    });
    ms += performance.now() - t;
    post({ type: "complete", text: wordsToText(words), chunks: wordsToChunks(words), words, elapsed: ms / 1000, language: p.lang });
  }
}

// one message at a time: a download inside one must not let the next overtake it
self.onmessage = (e) => {
  queue = queue.then(() => handle(e.data)).catch((err) => post({ type: "error", message: String((err && err.message) || err) }));
};
