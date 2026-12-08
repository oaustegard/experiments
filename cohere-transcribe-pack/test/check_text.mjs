// Model-free checks in Node against test/fixtures (python3 test/fixtures_text.py): mel features vs
// transformers, tokenizer decode / normalize / tokenize vs tokenizers, alignment targets vs the
// processor, forced alignment vs torchaudio, the chunk split vs the feature extractor.
//   node test/check_text.mjs [pack dir]      exits 1 on any mismatch
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { logMel } from "../web/mel.js";
import { Tokenizer } from "../web/tokenizer.js";
import { alignmentTargets, classesOf, forcedAlign, isCjkScript } from "../web/align.js";
import { splitChunks } from "../web/transcribe.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const pack = path.resolve(process.argv[2] || path.join(here, "../packs/nano-r63"));
const fx = JSON.parse(fs.readFileSync(path.join(here, "fixtures/text.json"), "utf8"));
const f32 = (f) => { const b = fs.readFileSync(path.join(here, "fixtures", f)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
let fail = 0;
const bad = (what, ...rest) => { fail++; if (fail <= 12) console.log("MISMATCH", what, ...rest); };

// mel
let worst = 0;
for (const c of fx.clips) {
  const pcm = f32(`pcm-${c.name}.bin`), want = f32(`mel-${c.name}.bin`);
  const t0 = performance.now();
  let out;
  for (let i = 0; i < 5; i++) out = logMel(pcm);
  const ms = (performance.now() - t0) / 5;
  if (out.frames !== c.frames || out.data.length !== want.length) { bad("mel shape", c.name, out.frames, c.frames); continue; }
  let mx = 0;
  for (let i = 0; i < want.length; i++) mx = Math.max(mx, Math.abs(out.data[i] - want[i]));
  worst = Math.max(worst, mx);
  console.log(`mel ${c.name}: ${c.frames} frames, max |diff| vs HF ${mx.toExponential(2)}, ${ms.toFixed(1)} ms`);
  if (!(mx <= 1e-3)) bad("mel", c.name, mx);
}

// tokenizers
const shared = new Map();
const tok = Tokenizer.fromJSON(JSON.parse(fs.readFileSync(path.join(pack, "tokenizer.json"), "utf8")), { shared });
const atok = Tokenizer.fromJSON(JSON.parse(fs.readFileSync(path.join(pack, "alignment_tokenizer.json"), "utf8")), { shared });
const blank = atok.id("▁");
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let n = 0;
for (const c of fx.cases) {
  n++;
  const dec = tok.decode([13764, 7, 4, 5, 221, 21, ...c.ids, 3]);
  if (dec !== c.decoded) bad("decode", JSON.stringify(dec), JSON.stringify(c.decoded));
  if (tok.normalize(c.text) !== c.normalized) bad("normalize", JSON.stringify(tok.normalize(c.text)), JSON.stringify(c.normalized));
  if (atok.normalize(c.text) !== c.anormalized) bad("align normalize", JSON.stringify(atok.normalize(c.text)), JSON.stringify(c.anormalized));
  if (!eq(tok.tokenize(c.text), c.pieces)) bad("tokenize", c.text, tok.tokenize(c.text).join("|"), c.pieces.join("|"));
  if ((c.language === "ja" || c.language === "zh" || (!c.language && isCjkScript(c.text))) !== c.cjk) bad("cjk", c.text);
  const words = alignmentTargets(c.text, c.language, tok, atok, blank).map((w) => [w.text, w.labels]);
  if (!eq(words, c.words)) bad("targets", c.language, c.text, JSON.stringify(words).slice(0, 300), JSON.stringify(c.words).slice(0, 300));
}
console.log(`tokenizer: ${n} texts (decode, normalize x2, tokenize, alignment targets)`);

// forced alignment
for (const c of fx.forced_align) {
  const p = Array.from(forcedAlign(new Float32Array(c.lp), c.T, c.C, c.labels, c.C - 1));
  if (!eq(p, c.path)) bad("forced_align", c.T, c.C, c.labels.join(","));
}
console.log(`forced alignment: ${fx.forced_align.length} cases vs torchaudio`);

// chunk split
const long = (() => { const parts = fx.split.clips.map((nm) => f32(`pcm-${nm}.bin`)); const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; })();
const chunks = splitChunks(long);
if (!eq(chunks, fx.split.chunks)) bad("split", JSON.stringify(chunks), JSON.stringify(fx.split.chunks));
console.log(`split: ${(long.length / 16000).toFixed(1)} s -> ${chunks.map((c) => ((c[1] - c[0]) / 16000).toFixed(1)).join(", ")} s`);

console.log(fail ? `FAIL ${fail} mismatches` : `PASS  mel max |diff| vs HF ${worst.toExponential(2)}`);
process.exit(fail ? 1 : 0);
