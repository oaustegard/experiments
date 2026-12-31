// Transcribe a set with the page's own engine.js: node eval.mjs DIR SET LANG [beam] [from] [to] > hyps.jsonl
// DIR holds engine.js, packs.js, the .wasm, models/*.gz and data/<set>.{f32,json}; it runs inside the hub's jail.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
const [dir, set, lang, beam = "1", from = "0", to = "1e9"] = process.argv.slice(2);
const { TinyAsr, wordsToText } = await import(pathToFileURL(dir + "/engine.js"));
const { packFor } = await import(pathToFileURL(dir + "/packs.js"));
const gz = (f) => new Uint8Array(gunzipSync(readFileSync(`${dir}/models/${f}.gz`)));
const t = await TinyAsr.create({ wasm: readFileSync(dir + "/tinyasr-relaxed.wasm"), vad: gz("silero_vad.onnx"), para: gz("tinypar.tpar"), lid: gz("tinylid.bin") });
const p = packFor(lang);
t.loadPack(p.pack, gz(p.pack + ".tzf"));
const { clips } = JSON.parse(readFileSync(`${dir}/data/${set}.json`, "utf8"));
const raw = readFileSync(`${dir}/data/${set}.f32`), all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
let off = 0;
clips.forEach((c, i) => {
  const a = all.subarray(off, off += c.samples);
  if (i < +from || i >= +to) return;
  const t0 = performance.now(), words = t.transcribe(a, p.code, { beam: +beam }), ms = performance.now() - t0;
  const t1 = performance.now(), d = i < 100 && beam === "1" ? t.detect(a, (l) => !!packFor(l)) : null;
  console.log(JSON.stringify({ i, id: c.id, hyp: wordsToText(words).replace(/\s+/g, " "), ms: Math.round(ms), s: +(c.samples / 16000).toFixed(2), lidMs: Math.round(performance.now() - t1), lid: d && d.lang, lidP: d && +d.p.toFixed(3) }));
});
console.error(JSON.stringify({ set, memoryMB: Math.round(t.x.memory.buffer.byteLength / 1e6) }));
