// Transcription on top of the engine: the feature extractor's energy-based split for audio over 30 s,
// greedy decoding of each piece, word timestamps from the CTC head and their grouping into segments.
//
//   const tr = new Transcriber(model, tokenizer, alignmentTokenizer);
//   const { text, chunks, words } = await tr.transcribe(pcm16k, { language: "auto", mode: "verbatim", onPartial });
//
// chunks are [{ timestamp: [start, end], text }] in seconds, the shape transformers.js returns; words are
// the same per word (per token for Chinese and Japanese), on the CTC head's 80 ms grid.

import { logMel } from "./mel.js";
import { alignmentTargets, classesOf, timeWords, segments, noSpace } from "./align.js";

export const LANGUAGES = ["ar", "de", "el", "en", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "vi", "zh"];
export const MODES = ["verbatim", "clean"];

const SR = 16000;
const MIN_SAMPLES = 1600;   // pieces under 0.1 s are skipped
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * CohereAsrFeatureExtractor's split of long audio: [[start, end], ...] in samples. Audio up to 30 s is one
 * piece. Longer audio is cut into pieces of at most 35 s, each cut at the quietest 0.1 s window (lowest RMS,
 * the first of equals) of the piece's last 5 s.
 */
export function splitChunks(pcm, { sr = SR, maxClip = 35, overlap = 5, window = 1600 } = {}) {
  const n = pcm.length, size = Math.round(maxClip * sr), ctx = Math.round(overlap * sr);
  if (n / sr <= maxClip - overlap || n <= size) return [[0, n]];
  const out = [];
  for (let idx = 0; idx < n;) {
    if (idx + size >= n) { out.push([idx, n]); break; }
    const a = Math.max(idx, idx + size - ctx), b = Math.min(idx + size, n);
    let cut = a;
    if (b - a <= window) cut = (a + b) >> 1;
    else {
      let best = Infinity;
      for (let i = a; i < b - window; i += window) {
        let s = 0;
        for (let j = i; j < i + window; j++) s += Math.fround(pcm[j] * pcm[j]);
        const e = Math.fround(Math.sqrt(Math.fround(s / window)));
        if (e < best) { best = e; cut = i; }
      }
    }
    cut = Math.max(idx + 1, Math.min(cut, n));
    out.push([idx, cut]);
    idx = cut;
  }
  return out.filter(([s, e]) => e > s);
}

export class Transcriber {
  /** model: the engine (cohere.js); tok / atok: the pack's tokenizer.json and alignment_tokenizer.json (tokenizer.js). */
  constructor(model, tok, atok = null) {
    this.m = model;
    this.tok = tok;
    this.atok = atok;
    this.blank = atok ? (model.m.ctc?.blank ?? atok.id("▁")) : null;
    this.languages = Object.keys(model.gen.languages);
  }

  /**
   * pcm: Float32Array, 16 kHz mono, any length. Options:
   *   language    "auto" (default) or one of this.languages
   *   mode        "verbatim" (default, the words as spoken) or "clean" (fillers and repetitions removed)
   *   timestamps  false skips the CTC alignment: one segment per piece of audio, no words
   *   segment     { min, max, pause } seconds for grouping words into segments (align.js)
   *   onPartial(text)                  the transcript so far, as it is decoded
   *   onProgress(frac, done, total)    after each piece of audio
   *   timings     an object that receives milliseconds per phase (mel, encode, decode, align, total) and counts
   * Returns { text, chunks: [{ timestamp: [start, end], text }], words: [{ text, timestamp }], language, windows,
   * ids } (ids: the generated token ids of each piece of audio).
   * language is the one given, or null for "auto": the model does not report what it detected.
   */
  async transcribe(pcm, opts = {}) {
    const m = this.m, tm = opts.timings || null, now = () => performance.now(), t0 = now();
    const add = (k, t) => { if (tm) tm[k] = (tm[k] || 0) + (now() - t); };
    const language = opts.language && opts.language !== "auto" ? opts.language : null;
    const prompt = m.prompt(language || "auto", opts.mode || "verbatim");
    const timestamps = opts.timestamps !== false && !!this.atok && !!m.ph.gather;
    const spans = splitChunks(pcm).filter(([s, e]) => e - s >= MIN_SAMPLES);
    const pieces = [];   // per piece of audio: { start, end, text, words }
    const joined = (extra) => {
      const texts = pieces.map((p) => p.text).concat(extra ? [extra] : []).filter((t) => t.trim());
      return texts.join(noSpace(language, texts.join("")) ? "" : " ");
    };
    let tokens = 0;
    for (let i = 0; i < spans.length; i++) {
      const [s, e] = spans[i];
      let t = now();
      const mel = logMel(pcm.subarray(s, e));
      add("mel", t); t = now();
      const T = await m.encode(mel, { wait: !!tm });
      add("encode", t); t = now();
      const { ids } = await m.decode(prompt, {
        burst: opts.burst,
        onTokens: opts.onPartial ? (sofar) => opts.onPartial(joined(this.tok.decode(sofar).trim())) : undefined,
      });
      tokens += ids.length;
      add("decode", t); t = now();
      const text = this.tok.decode(ids).trim();
      const piece = { start: s / SR, end: e / SR, text, ids, words: null };
      if (timestamps && text) {
        const words = alignmentTargets(text, language, this.tok, this.atok, this.blank);
        const { classes, labels } = classesOf(words, this.blank);
        if (labels.length && classes.length <= 1024) {
          const lp = await m.ctcLogProbs(classes);
          timeWords(words, labels, lp, T, classes.length, mel.frames);
        }
        piece.words = words;
      }
      add("align", t);
      pieces.push(piece);
      if (opts.onProgress) opts.onProgress((i + 1) / spans.length, i + 1, spans.length);
    }
    const chunks = [], words = [];
    for (const p of pieces) {
      if (!p.text) continue;
      if (!p.words) { chunks.push({ timestamp: [r2(p.start), r2(p.end)], text: p.text }); continue; }
      chunks.push(...segments(p.words, p.start, p.end, opts.segment));
      for (const w of p.words) if (w.start !== undefined) words.push({ text: w.text, timestamp: [r2(p.start + w.start), r2(p.start + w.end)] });
    }
    if (tm) { tm.total = now() - t0; tm.tokens = tokens; tm.pieces = spans.length; tm.seconds = pcm.length / SR; }
    return { text: joined(), chunks, words, language, windows: spans.length, ids: pieces.map((p) => p.ids) };
  }
}
