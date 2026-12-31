// TinyASR's WebAssembly build behind a small class: no DOM, no fetch, so the page's worker and the Node evaluation
// run the same code. The .wasm files are upstream's own (vendor/README.md says which commit).
const enc = new TextEncoder(), dec = new TextDecoder();

export class TinyAsr {
  /** Uncompressed bytes: wasm, vad (silero_vad.onnx), para (tinypar, optional), lid (tinylid, optional). */
  static async create({ wasm, vad, para = null, lid = null }) {
    const { instance } = await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } });
    return new TinyAsr(instance.exports, vad, para, lid);
  }

  constructor(x, vad, para, lid) {
    this.x = x; this.vad = vad; this.para = para;
    this.models = 0; this.pack = null; this.lid = 0; this.lidCodes = [];
    if (lid) {
      this.lid = this.#with([lid], (p) => x.tinylid_load(p, lid.length));
      if (!this.lid) throw new Error("the language identifier did not load");
      if (this.#with([vad], (p) => x.tinylid_set_vad(this.lid, p, vad.length)) !== 0) throw new Error("the voice detector did not load");
      for (let i = 0, n = x.tinylid_num_languages(this.lid); i < n; i++) this.lidCodes.push(this.#str(x.tinylid_language(this.lid, i)));
    }
  }

  // Memory views are made at each use: any call may grow the memory, which detaches older views.
  #u8() { return new Uint8Array(this.x.memory.buffer); }
  #str(p) { if (!p) return null; const m = this.#u8(); let e = p; while (m[e]) e++; return dec.decode(m.slice(p, e)); }
  /** Copies typed arrays in, calls f(...pointers), frees them. */
  #with(arrays, f) {
    const held = [];
    try {
      for (const a of arrays) {
        const p = this.x.tinyasr_alloc(a.byteLength);
        held.push([p, a.byteLength]);
        this.#u8().set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), p);
      }
      return f(...held.map((h) => h[0]));
    } finally { for (const [p, n] of held) this.x.tinyasr_dealloc(p, n); }
  }
  /** f(err, size) returns a pointer; a null one throws the library's reason. */
  #orThrow(what, f) {
    return this.#with([new Uint8Array(512)], (err) => {
      const p = f(err, 512);
      if (!p) throw new Error(this.#str(err) || what + " failed");
      return p;
    });
  }

  /** Makes `bytes` (an uncompressed .tzf) the current pack; the one before it is freed first. */
  loadPack(name, bytes) {
    if (this.models) { this.x.tinyasr_free(this.models); this.models = 0; this.pack = null; }
    this.models = this.#with([bytes, this.vad], (a, v) =>
      this.#orThrow("loading " + name, (e, n) => this.x.tinyasr_load(a, bytes.length, v, this.vad.length, e, n)));
    if (this.para) this.#with([this.para], (p) => this.#orThrow("paragraph model", (e, n) => this.x.tinyasr_set_para(this.models, p, this.para.length, e, n)));
    this.pack = name;
  }

  /** The likeliest language of 16 kHz audio among those `allowed(code)` accepts: { lang, p, speech }, or null without speech. */
  detect(audio, allowed = () => true) {
    const x = this.x, n = this.lidCodes.length;
    return this.#with([audio, new Float32Array(audio.length), new Float32Array(n)], (a, s, o) => {
      const got = Number(x.tinylid_speech(this.lid, a, audio.length, s));
      if (got <= 0) return null;
      if (x.tinylid_predict(this.lid, s, got, 16000, 0, o) !== 0) return null;
      const probs = new Float32Array(x.memory.buffer, o, n);
      let best = -1;
      for (let i = 0; i < n; i++) if (allowed(this.lidCodes[i]) && (best < 0 || probs[i] > probs[best])) best = i;
      return best < 0 ? null : { lang: this.lidCodes[best], p: probs[best], speech: got / 16000 };
    });
  }

  /** Words [{ text, start, end, join? }] of 16 kHz mono audio, `code` being one the current pack knows. */
  transcribe(audio, code, { beam = 1, onWords = null } = {}) {
    const x = this.x;
    const f = this.#with([enc.encode(code + "\0")], (l) =>
      this.#orThrow("starting recognition", (e, n) => x.tinyasr_file_new(this.models, l, beam, e, n)));
    const words = [];
    const drain = () => {
      for (let r; (r = x.tinyasr_file_next(f));) {
        words.push(...JSON.parse(this.#str(r)));
        if (onWords) onWords(words, x.tinyasr_file_position(f));
      }
    };
    try {
      for (let i = 0; i < audio.length; i += 80000) {
        const part = audio.subarray(i, i + 80000);
        this.#with([part], (p) => x.tinyasr_file_push(f, p, part.length));
        drain();
      }
      x.tinyasr_file_finish(f);
      drain();
    } finally { x.tinyasr_file_free(f); }
    return words;
  }
}

/** Words as running text: a space before each word unless it is joined to the one before it. */
export function wordsToText(words) {
  let t = "";
  for (const w of words) t += (w.join || !t || /\s$/.test(t) ? "" : " ") + w.text;
  return t;
}

const ENDS = /[.?!…。？！؟।۔]["'”’»)]*$/;
/** Segments [{ timestamp: [s, e], text }]: cut after closing punctuation, at a pause, at a line break, or when long. */
export function wordsToChunks(words, { gap = 1, maxS = 14 } = {}) {
  const chunks = [];
  let cur = [];
  const flush = () => {
    if (cur.length) chunks.push({ timestamp: [cur[0].start, cur[cur.length - 1].end], text: " " + wordsToText(cur) });
    cur = [];
  };
  for (const w of words) {
    if (!w.text.trim()) { flush(); continue; }   // the paragraph model's line breaks
    const last = cur[cur.length - 1];
    if (last) {
      const ended = ENDS.test(last.text) && last.end - cur[0].start >= 1;
      if (w.start - last.end > gap || ended || (!w.join && w.end - cur[0].start > maxS)) flush();
    }
    cur.push(w);
  }
  flush();
  return chunks;
}
