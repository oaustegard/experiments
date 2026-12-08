// Dependency-free reader of the two Hugging Face tokenizer.json files in a Cohere Transcribe pack
// (SentencePiece BPE with byte fallback): the decoder's vocabulary and the CTC alignment head's.
// Browsers, workers and Node.
//
//   const tok = await Tokenizer.load(base + "tokenizer.json");
//   tok.decode(ids)            // text of generated ids: special tokens skipped, ▁ -> space, one leading space stripped
//   tok.normalize(text)        // the file's normalizer (precompiled charsmap, ▁ for spaces, regex rules)
//   tok.tokenize(text)         // BPE pieces of the normalized text;  tok.encode(text) their ids
//   tok.pieceText(piece)       // one piece as text (the decoder applied to it alone)
//
// Decoding is what transcription needs. Normalizing and encoding exist for word timestamps, which
// re-tokenize the transcript the way transformers' processor does (align.js).

// ---------- precompiled charsmap (sentencepiece's normalization rules: a double-array trie over UTF-8
// bytes whose values index a blob of NUL-terminated replacements), as the spm_precompiled crate reads it
class Charsmap {
  constructor(b64) {
    const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dv = new DataView(bytes.buffer);
    const trieBytes = dv.getUint32(0, true);
    this.trie = new Uint32Array(trieBytes / 4);
    for (let i = 0; i < this.trie.length; i++) this.trie[i] = dv.getUint32(4 + 4 * i, true);
    this.blob = bytes.subarray(4 + trieBytes);
    this.enc = new TextEncoder();
    this.dec = new TextDecoder();
    this.seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
    this.cache = new Map();
  }

  // The replacement for `chunk` when the trie holds a key that is a prefix of its bytes (the first such), else null.
  transform(chunk) {
    const hit = this.cache.get(chunk);
    if (hit !== undefined) return hit;
    const key = this.enc.encode(chunk), a = this.trie;
    let node = 0, unit = a[0], out = null;
    node ^= ((unit >>> 10) << ((unit & 512) >>> 6)) >>> 0;
    for (let i = 0; i < key.length; i++) {
      const c = key[i];
      if (c === 0) break;
      node ^= c;
      unit = a[node];
      if (((unit & 0x800000ff) >>> 0) !== c) break;
      node ^= ((unit >>> 10) << ((unit & 512) >>> 6)) >>> 0;
      if ((unit >>> 8) & 1) {
        const at = a[node] & 0x7fffffff;
        let end = at;
        while (end < this.blob.length && this.blob[end] !== 0) end++;
        out = this.dec.decode(this.blob.subarray(at, end));
        break;
      }
    }
    if (this.cache.size < 4096) this.cache.set(chunk, out);
    return out;
  }

  normalize(text) {
    let out = "";
    const graphemes = this.seg ? Array.from(this.seg.segment(text), (s) => s.segment) : Array.from(text);
    for (const g of graphemes) {
      if (this.enc.encode(g).length < 6) {
        const n = this.transform(g);
        if (n !== null) { out += n; continue; }
      }
      for (const ch of g) { const n = this.transform(ch); out += n !== null ? n : ch; }
    }
    return out;
  }
}

// An Oniguruma pattern from tokenizer.json as a JavaScript RegExp (the `v` flag reads its nested classes;
// without it, [[A]&&[^c]] becomes (?:(?!c)[A])).
function regex(src) {
  const js = src.replace(/\\x\{([0-9A-Fa-f]+)\}/g, "\\u{$1}");
  try { return new RegExp(js, "gv"); } catch (e) {
    return new RegExp(js.replace(/\[\[((?:\\.|[^\]])*)\]&&\[\^((?:\\.|[^\]])*)\]\]/g, "(?:(?![$2])[$1])"), "gu");
  }
}

function buildNormalizer(n, shared) {
  if (!n) return (s) => s;
  switch (n.type) {
    case "Sequence": { const fs = n.normalizers.map((x) => buildNormalizer(x, shared)); return (s) => fs.reduce((a, f) => f(a), s); }
    case "Precompiled": {
      const map = (shared && shared.get(n.precompiled_charsmap)) || new Charsmap(n.precompiled_charsmap);
      if (shared) shared.set(n.precompiled_charsmap, map);
      return (s) => map.normalize(s);
    }
    case "Prepend": return (s) => (s.length ? n.prepend + s : s);
    case "Replace": {
      if (n.pattern.String !== undefined) return (s) => s.split(n.pattern.String).join(n.content);
      const re = regex(n.pattern.Regex);
      return (s) => s.replace(re, () => n.content);
    }
    case "Strip": return (s) => { if (n.strip_left) s = s.replace(/^\s+/u, ""); if (n.strip_right) s = s.replace(/\s+$/u, ""); return s; };
    case "NFKC": return (s) => s.normalize("NFKC");
    case "NFC": return (s) => s.normalize("NFC");
    case "Lowercase": return (s) => s.toLowerCase();
    default: throw new Error("tokenizer: normalizer " + n.type + " is not supported");
  }
}

const BYTE_TOKEN = /^<0x([0-9A-Fa-f]{2})>$/;
const SPACE = "▁";   // ▁

export class Tokenizer {
  // opts.shared: a Map two tokenizers pass to share one parsed charsmap (the pack's two files carry the same one).
  static async load(url, opts) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`tokenizer fetch failed: ${res.status} ${url}`);
    return new Tokenizer(await res.json(), opts);
  }

  static fromJSON(obj, opts) { return new Tokenizer(obj, opts); }

  constructor(obj, opts = {}) {
    const m = obj.model;
    if (m.type !== "BPE") throw new Error("tokenizer: only BPE models are supported");
    this.vocab = new Map(Object.entries(m.vocab));
    this.pieces = [];
    for (const [s, id] of this.vocab) this.pieces[id] = s;
    this.special = new Set();
    for (const t of obj.added_tokens || []) { this.pieces[t.id] = t.content; if (t.special) this.special.add(t.id); }
    this.byteOf = new Map();      // id -> byte value, for <0xXX> pieces
    this.byteId = new Int32Array(256).fill(-1);
    if (m.byte_fallback) {
      for (const [s, id] of this.vocab) { const b = BYTE_TOKEN.exec(s); if (b) { const v = parseInt(b[1], 16); this.byteOf.set(id, v); this.byteId[v] = id; } }
    }
    this.unk = m.unk_token != null && this.vocab.has(m.unk_token) ? this.vocab.get(m.unk_token) : null;
    this.merges = new Map();      // "a b" -> rank
    (m.merges || []).forEach((p, i) => { const [a, b] = typeof p === "string" ? p.split(" ") : p; this.merges.set(a + " " + b, i); });
    this._norm = buildNormalizer(obj.normalizer, opts.shared);
    this._utf8 = new TextDecoder("utf-8", { fatal: false });
    this._enc = new TextEncoder();
  }

  id(piece) { return this.vocab.get(piece); }
  isSpecial(id) { return this.special.has(id); }

  // The decoder (Replace ▁ -> space, ByteFallback, Fuse, Strip one leading space) over token strings.
  _decodePieces(pieces) {
    let out = "", run = [];
    const flush = () => { if (run.length) { out += this._utf8.decode(new Uint8Array(run)); run = []; } };
    for (const p of pieces) {
      const b = BYTE_TOKEN.exec(p);
      if (b) { run.push(parseInt(b[1], 16)); continue; }
      flush();
      out += p.split(SPACE).join(" ");
    }
    flush();
    return out.startsWith(" ") ? out.slice(1) : out;
  }

  /** Text of token ids, as tokenizer.decode(ids, skip_special_tokens=True) gives it. */
  decode(ids, { skipSpecial = true } = {}) {
    const pieces = [];
    for (const id of ids) {
      if (skipSpecial && this.special.has(id)) continue;
      const p = this.pieces[id];
      if (p !== undefined) pieces.push(p);
    }
    return this._decodePieces(pieces);
  }

  pieceText(piece) { return this._decodePieces([piece]); }

  normalize(text) { return this._norm(text); }

  // BPE over one already-normalized string (the files have no pre-tokenizer, so the whole text is one word).
  _bpe(text) {
    let parts = [];
    for (const ch of text) {
      if (this.vocab.has(ch)) { parts.push(ch); continue; }
      const bytes = this._enc.encode(ch);
      if (bytes.every((b) => this.byteId[b] >= 0)) for (const b of bytes) parts.push(this.pieces[this.byteId[b]]);
      else if (this.unk !== null && parts[parts.length - 1] !== this.pieces[this.unk]) parts.push(this.pieces[this.unk]);
    }
    // tokenizers' merge order: the lowest-ranked pair, leftmost first, one occurrence at a time
    for (;;) {
      let best = Infinity, at = -1;
      for (let i = 0; i + 1 < parts.length; i++) {
        const r = this.merges.get(parts[i] + " " + parts[i + 1]);
        if (r !== undefined && r < best) { best = r; at = i; }
      }
      if (at < 0) break;
      parts.splice(at, 2, parts[at] + parts[at + 1]);
    }
    return parts;
  }

  /** BPE pieces of `text` after the normalizer. */
  tokenize(text) { return this._bpe(this.normalize(text)); }

  /** Token ids of `text` (no special tokens added). */
  encode(text) { return this.tokenize(text).map((p) => this.vocab.get(p)); }
}
