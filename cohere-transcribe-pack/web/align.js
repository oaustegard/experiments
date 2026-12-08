// Word timestamps for Cohere Transcribe 2 from its CTC head, as transformers' processor computes them
// (CohereAsrV2Processor.align_word_timestamps without word-boundary logits), and their grouping into
// subtitle-sized segments. Dependency-free ES module.
//
//   const words = alignmentTargets(text, language, tok, atok, blank);       // [{ text, raw, labels }]
//   const { classes, labels } = classesOf(words, blank);                    // the CTC classes to read from the GPU
//   timeWords(words, labels, logProbs, T, classes.length, melFrames);       // sets .start / .end (seconds) on labelled words
//   const chunks = segments(words, offset, end, opts);                      // [{ timestamp: [s, e], text }]
//
// The head has one frame per 8 spectrogram frames (80 ms). A transcript with more labels than frames is
// aligned on frames split in two (40 ms), as the processor does.

const NO_SPACE = new Set(["ja", "zh"]);
const SPACE = "▁";

// str.casefold() of Python where it differs from toLowerCase() on NFKC text (Unicode 15.1; Cherokee left out).
const FOLD = new Map(Object.entries({
  "ß": "ss", "ǰ": "ǰ", "ͅ": "ι", "ΐ": "ΐ", "ΰ": "ΰ", "ς": "σ",
  "ᲀ": "в", "ᲁ": "д", "ᲂ": "о", "ᲃ": "с", "ᲄ": "т", "ᲅ": "т", "ᲆ": "ъ",
  "ᲇ": "ѣ", "ᲈ": "ꙋ", "ẖ": "ẖ", "ẗ": "ẗ", "ẘ": "ẘ", "ẙ": "ẙ", "ẞ": "ss",
  "ὐ": "ὐ", "ὒ": "ὒ", "ὔ": "ὔ", "ὖ": "ὖ",
  "ᾲ": "ὰι", "ᾳ": "αι", "ᾴ": "άι", "ᾶ": "ᾶ", "ᾷ": "ᾶι", "ᾼ": "αι",
  "ῂ": "ὴι", "ῃ": "ηι", "ῄ": "ήι", "ῆ": "ῆ", "ῇ": "ῆι", "ῌ": "ηι",
  "ῒ": "ῒ", "ῖ": "ῖ", "ῗ": "ῗ", "ῢ": "ῢ", "ῤ": "ῤ",
  "ῦ": "ῦ", "ῧ": "ῧ", "ῲ": "ὼι", "ῳ": "ωι", "ῴ": "ώι", "ῶ": "ῶ",
  "ῷ": "ῶι", "ῼ": "ωι",
}));
// U+1F80..1FAF: Greek letters with ypogegrammeni fold to the plain letter plus iota
for (let i = 0; i < 48; i++) {
  const base = [0x1f00, 0x1f20, 0x1f60][i >> 4] + (i & 7);
  FOLD.set(String.fromCodePoint(0x1f80 + i), String.fromCodePoint(base) + "ι");
}

export function casefold(s) {
  let out = "";
  for (const ch of s) { const f = FOLD.get(ch); out += f !== undefined ? f : ch.toLowerCase(); }
  return out;
}

function isCjkChar(c) {
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) || (c >= 0x2a700 && c <= 0x2b73f)
    || (c >= 0x2b740 && c <= 0x2b81f) || (c >= 0x2b820 && c <= 0x2ceaf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f)
    || (c >= 0x3040 && c <= 0x30ff) || (c >= 0x31f0 && c <= 0x31ff) || (c >= 0xff66 && c <= 0xff9f);
}

/** Whether most letters of `text` are Chinese characters or kana (the processor's guess for language = auto). */
export function isCjkScript(text) {
  let letters = 0, cjk = 0;
  for (const ch of text) if (/\p{L}/u.test(ch)) { letters++; if (isCjkChar(ch.codePointAt(0))) cjk++; }
  return 2 * cjk > letters;
}

/** Whether transcripts in `language` (null = detected) are written without spaces: chunks join without one. */
export function noSpace(language, text) {
  return NO_SPACE.has(language) || (!language && isCjkScript(text));
}

/**
 * The words of `text` with their CTC labels: [{ text, raw, labels }]. Words are split at spaces on the
 * decoder tokenizer's normalized text; Chinese and Japanese are timed token by token. `raw` is the word as
 * it joins into running text (with its leading space, if any); labels is empty for punctuation.
 * tok / atok: the decoder's and the alignment head's Tokenizer.
 */
export function alignmentTargets(text, language, tok, atok, blank) {
  const cjk = noSpace(language, text);
  const pieces = cjk ? tok.tokenize(text) : tok.normalize(text).split(new RegExp(`(?=${SPACE})`, "u"));
  const words = [];
  for (const p of pieces) {
    if (!p) continue;
    const word = tok.pieceText(p);
    const labels = atok.encode(casefold(word.normalize("NFKC"))).filter((x) => x !== blank);
    words.push({ text: word, raw: p.split(SPACE).join(" "), labels });
  }
  return words;
}

/** The distinct labels of `words` plus the blank (last), and each label's index among them. */
export function classesOf(words, blank) {
  const index = new Map(), classes = [], labels = [];
  for (const w of words) for (const l of w.labels) {
    if (!index.has(l)) { index.set(l, classes.length); classes.push(l); }
    labels.push(index.get(l));
  }
  classes.push(blank);
  return { classes, labels };
}

/**
 * torchaudio.functional.forced_align for one sequence: the class of every frame.
 * lp: Float32Array [T * C] log-probabilities, labels: class indices (never `blank`), blank: the blank's index.
 * Same recurrence and tie-breaks as torchaudio's C++ (stay, then advance one, then skip a blank), in float32.
 */
export function forcedAlign(lp, T, C, labels, blank) {
  const L = labels.length, S = 2 * L + 1;
  let R = 0;
  for (let i = 1; i < L; i++) if (labels[i] === labels[i - 1]) R++;
  if (T < L + R) throw new Error("too few frames for the labels");
  const ext = new Int32Array(S);
  for (let i = 0; i < S; i++) ext[i] = i % 2 === 0 ? blank : labels[i >> 1];
  let prev = new Float32Array(S).fill(-Infinity), cur = new Float32Array(S);
  const back = new Int8Array(T * S);
  let start = T - (L + R) > 0 ? 0 : 1, end = S === 1 ? 1 : 2;
  for (let i = start; i < end; i++) prev[i] = lp[ext[i]];
  for (let t = 1; t < T; t++) {
    if (T - t <= L + R) {
      if (start % 2 === 1 && labels[start >> 1] !== labels[(start >> 1) + 1]) start++;
      start++;
    }
    if (t <= L + R) {
      if (end % 2 === 0 && end < 2 * L && labels[(end >> 1) - 1] !== labels[end >> 1]) end++;
      end++;
    }
    cur.fill(-Infinity);
    const row = t * C, bo = t * S;
    let lo = start;
    if (start === 0) { cur[0] = prev[0] + lp[row + blank]; lo = 1; }
    for (let i = lo; i < end; i++) {
      const x0 = prev[i], x1 = prev[i - 1];
      let x2 = -Infinity;
      if (i % 2 !== 0 && i !== 1 && labels[i >> 1] !== labels[(i >> 1) - 1]) x2 = prev[i - 2];
      let r = x0, b = 0;
      if (x2 > x1 && x2 > x0) { r = x2; b = 2; } else if (x1 > x0 && x1 > x2) { r = x1; b = 1; }
      back[bo + i] = b;
      cur[i] = r + lp[row + ext[i]];
    }
    const sw = prev; prev = cur; cur = sw;
  }
  let i = S > 1 && !(prev[S - 1] > prev[S - 2]) ? S - 2 : S - 1;
  const path = new Int32Array(T);
  for (let t = T - 1; t >= 0; t--) { path[t] = ext[i]; i -= back[t * S + i]; }
  return path;
}

/** torchaudio.functional.merge_tokens: [start, end) of every run of one non-blank class. */
export function mergeSpans(path, blank) {
  const out = [];
  let s = 0;
  for (let t = 1; t <= path.length; t++) {
    if (t === path.length || path[t] !== path[s]) { if (path[s] !== blank) out.push([s, t]); s = t; }
  }
  return out;
}

/**
 * Time the labelled words of one chunk: sets .start and .end (seconds from the chunk's start) on each word with
 * labels and returns true, or returns false when the frames are too few for the labels (nothing is set).
 * logProbs: Float32Array [T * C] over the classes of classesOf(words) (blank last); melFrames: the chunk's
 * spectrogram frames (10 ms each); sub: spectrogram frames per CTC frame (8).
 */
export function timeWords(words, labels, logProbs, T, C, melFrames, sub = 8, hop = 0.01) {
  if (!labels.length) return true;
  let repeats = 0;
  for (let i = 1; i < labels.length; i++) if (labels[i] === labels[i - 1]) repeats++;
  const split = T >= labels.length + repeats ? 1 : 2 * T >= labels.length + repeats ? 2 : 0;
  if (!split) return false;
  let lp = logProbs, frames = T;
  if (split === 2) {   // each frame twice
    lp = new Float32Array(2 * T * C);
    for (let t = 0; t < T; t++) { const r = logProbs.subarray(t * C, (t + 1) * C); lp.set(r, 2 * t * C); lp.set(r, (2 * t + 1) * C); }
    frames = 2 * T;
  }
  const spans = mergeSpans(forcedAlign(lp, frames, C, labels, C - 1), C - 1);
  const step = sub / split;
  let k = 0;
  for (const w of words) {
    if (!w.labels.length) continue;
    const first = spans[k], last = spans[k + w.labels.length - 1];
    k += w.labels.length;
    w.start = first[0] * step * hop;
    w.end = Math.min(last[1] * step, melFrames) * hop;
  }
  return true;
}

const SENTENCE_END = /[.!?…。！？؟۔]["'»”’)\]」』]*$/u;
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Group one chunk's words into segments [{ timestamp: [start, end], text }], times in seconds of the whole
 * audio. A segment closes at a sentence end or at a pause of `pause` s once it is `min` s long, and before it
 * would pass `max` s (at its widest gap). offset / end: the chunk's start and end in the audio.
 */
export function segments(words, offset, end, { min = 5, max = 20, pause = 0.5 } = {}) {
  const timed = words.filter((w) => w.start !== undefined);
  const text = (ws) => ws.map((w) => w.raw).join("").trim();
  if (!timed.length) {
    const t = text(words);
    return t ? [{ timestamp: [r2(offset), r2(end)], text: t }] : [];
  }
  // every word gets a time: unlabelled ones (punctuation) take the end of the word before, or the first start
  let at = timed[0].start;
  const ws = words.map((w) => {
    const o = w.start !== undefined ? { raw: w.raw, start: w.start, end: w.end } : { raw: w.raw, start: at, end: at };
    at = o.end;
    return o;
  });
  const out = [];
  let from = 0;
  const close = (to) => {   // words [from, to)
    const t = text(ws.slice(from, to));
    if (t) out.push({ timestamp: [r2(offset + ws[from].start), r2(offset + ws[to - 1].end)], text: t });
    from = to;
  };
  for (let i = 0; i < ws.length; i++) {
    const s0 = ws[from].start, next = ws[i + 1];
    if (!next) break;
    if (next.end - s0 > max && i + 1 - from > 1) {   // the next word would make it too long: cut at the widest gap so far
      let best = i, gap = -1;
      for (let j = from; j <= i; j++) {
        const g = ws[j + 1].start - ws[j].end;
        if (ws[j].end - s0 >= min && g > gap) { gap = g; best = j; }
      }
      close(best + 1);
      i = from - 1;
      continue;
    }
    if (ws[i].end - s0 < min) continue;
    if (next.start - ws[i].end >= pause || (SENTENCE_END.test(ws[i].raw) && next.start >= ws[i].end)) close(i + 1);
  }
  // the tail joins the segment before it when short
  const tail = ws.slice(from);
  if (tail.length) {
    const last = out[out.length - 1];
    const dur = tail[tail.length - 1].end - tail[0].start;
    if (last && dur < min && offset + tail[tail.length - 1].end - last.timestamp[0] <= max) {
      const t = text(tail);
      if (t) { last.text = (last.text + (/^\s/.test(tail[0].raw) ? " " : "") + t).trim(); last.timestamp[1] = r2(offset + tail[tail.length - 1].end); }
    } else close(ws.length);
  }
  return out;
}
