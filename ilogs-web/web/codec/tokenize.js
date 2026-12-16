// JS port of the reference's native tokenizer (ilogs/native/tok.c, driven by tok/native.py): added tokens, the Qwen split
// regex hand-matched over Oniguruma's character classes (tok_tables.js, never \p{L}), ByteLevel and BPE by merge rank.
// Same ids as HF `tokenizers` with the normalizer removed (gb.py:744-769). The text is tokenized whole, no 256 KiB units.
import {
  LETTER, NUMBER, WHITESPACE, FOLD_S, FOLD_R, FOLD_E, FOLD_L, FOLD_L2, inFold,
} from "./tok_tables.js";
import { buildDetokTable, detokenize } from "./detok.js";

const C_O = 0, C_L = 1, C_N = 2, C_S = 3;
const SH = 262144; // ids are below 2^18

function classTable() {
  const cls = new Uint8Array(0x110000);
  for (const [a, k] of [[LETTER, C_L], [NUMBER, C_N], [WHITESPACE, C_S]])
    for (let i = 0; i < a.length; i += 2) cls.fill(k, a[i], a[i + 1] + 1);
  return cls;
}

function byteDecoder() { // GPT-2 byte-level symbol -> byte
  const keep = [];
  for (let b = 33; b <= 126; b++) keep.push(b);
  for (let b = 161; b <= 172; b++) keep.push(b);
  for (let b = 174; b <= 255; b++) keep.push(b);
  const m = new Map(keep.map((b) => [b, b]));
  let n = 0;
  for (let b = 0; b < 256; b++) if (!m.has(b)) m.set(256 + n++, b);
  return m;
}

/** tokenizerJson: parsed tokenizer.json; tokenizerConfigJson (optional): parsed tokenizer_config.json, whose
 *  added_tokens_decoder adds the tokens the HF encoder also matches (the reference merges both, native.py:85-87). */
export function buildTokenizer(tokenizerJson, tokenizerConfigJson) {
  const CLS = classTable();
  const vocab = tokenizerJson.model.vocab;
  const dec = byteDecoder();
  const BYTE_ID = new Int32Array(256).fill(-1);
  for (const [piece, id] of Object.entries(vocab)) {
    const cp = [...piece];
    if (cp.length === 1 && id < 256 + 0x10000) {
      const b = dec.get(cp[0].codePointAt(0));
      if (b !== undefined) BYTE_ID[b] = id;
    }
  }
  for (let b = 0; b < 256; b++) if (BYTE_ID[b] < 0) throw new Error("tokenize: no single-byte token for " + b);

  const MERGE = new Map(); // a*SH+b -> rank*SH+id; a duplicate pair keeps its first rank (tok.c:323)
  tokenizerJson.model.merges.forEach((m, r) => {
    const [a, b] = typeof m === "string" ? m.split(" ") : m;
    const ia = vocab[a], ib = vocab[b], ic = vocab[a + b];
    if (ia === undefined || ib === undefined || ic === undefined) throw new Error("tokenize: merge outside vocab " + r);
    const k = ia * SH + ib;
    if (!MERGE.has(k)) MERGE.set(k, r * SH + ic);
  });

  const addedMap = new Map();
  for (const t of tokenizerJson.added_tokens || []) addedMap.set(t.id, t.content);
  for (const [k, t] of Object.entries(tokenizerConfigJson?.added_tokens_decoder || {})) addedMap.set(Number(k), t.content);
  const enc = new TextEncoder();
  const added = [...addedMap].map(([id, c]) => ({ id, b: enc.encode(c) })).sort((x, y) => y.b.length - x.b.length);

  const table = buildDetokTable(tokenizerJson, tokenizerConfigJson || { added_tokens_decoder: {} });
  const pool = table.pool, off = table.offsets;
  const NV = Object.keys(vocab).length;

  // pre-token bytes -> next end, over the classes (tok.c:64-110)
  const cpAt = (s, i, end, o) => { // o[0] = byte length
    const c = s[i];
    if (c < 0x80) { o[0] = 1; return c; }
    if (c < 0xE0 && i + 1 < end) { o[0] = 2; return ((c & 0x1F) << 6) | (s[i + 1] & 0x3F); }
    if (c < 0xF0 && i + 2 < end) { o[0] = 3; return ((c & 0x0F) << 12) | ((s[i + 1] & 0x3F) << 6) | (s[i + 2] & 0x3F); }
    if (i + 3 < end) { o[0] = 4; return ((c & 0x07) << 18) | ((s[i + 1] & 0x3F) << 12) | ((s[i + 2] & 0x3F) << 6) | (s[i + 3] & 0x3F); }
    o[0] = 1; return 0xFFFD;
  };
  const cls = (cp) => (cp < 0x110000 ? CLS[cp] : C_O);
  const n = new Int32Array(1);

  function pretok(s, i, end) {
    const c0 = cpAt(s, i, end, n), n0 = n[0];
    const k0 = cls(c0);
    if (c0 === 39 && i + 1 < end) { // (?i:'s|'t|'re|'ve|'m|'ll|'d)
      const c1 = cpAt(s, i + 1, end, n), n1 = n[0];
      if (inFold(FOLD_S, c1)) return i + 1 + n1;
      if (i + 1 + n1 < end) {
        const c2 = cpAt(s, i + 1 + n1, end, n), n2 = n[0];
        if (inFold(FOLD_R, c1) && inFold(FOLD_E, c2)) return i + 1 + n1 + n2;
        if (inFold(FOLD_L, c1) && inFold(FOLD_L2, c2)) return i + 1 + n1 + n2;
      }
    }
    let j = -1; // [^\r\n\p{L}\p{N}]?\p{L}+
    if (k0 === C_L) j = i + n0;
    else if (k0 !== C_N && c0 !== 13 && c0 !== 10 && i + n0 < end) {
      const c1 = cpAt(s, i + n0, end, n);
      if (cls(c1) === C_L) j = i + n0 + n[0];
    }
    if (j >= 0) {
      while (j < end && cls(cpAt(s, j, end, n)) === C_L) j += n[0];
      return j;
    }
    if (k0 === C_N) return i + n0; // \p{N}
    j = -1; // ' ?[^\s\p{L}\p{N}]+[\r\n]*'
    if (k0 === C_O) j = i;
    else if (c0 === 32 && i + 1 < end && cls(cpAt(s, i + 1, end, n)) === C_O) j = i + 1;
    if (j >= 0) {
      while (j < end && cls(cpAt(s, j, end, n)) === C_O) j += n[0];
      while (j < end && (s[j] === 13 || s[j] === 10)) j++;
      return j;
    }
    let p = -1, q = i; // whitespace run
    j = i;
    while (j < end) {
      const c = cpAt(s, j, end, n);
      if (cls(c) !== C_S) break;
      if (c === 13 || c === 10) p = j;
      q = j; j += n[0];
    }
    if (p >= 0) return p + 1; // \s*[\r\n]+
    if (j === end) return j;  // \s+(?!\S)
    if (q > i) return q;      // \s+(?!\S) backtracked one character
    return j;                 // \s+
  }

  // BPE: heap of (rank, position), stale entries skipped (word.rs merge_all)
  let sc = new Int32Array(1024), sp = new Int32Array(1024), sn = new Int32Array(1024), sl = new Int32Array(1024);
  let hr = new Int32Array(2048), hp = new Int32Array(2048), hi = new Int32Array(2048);
  function bpe(w, a, b) {
    const m = b - a;
    if (m > sc.length) {
      const c = m * 2;
      sc = new Int32Array(c); sp = new Int32Array(c); sn = new Int32Array(c); sl = new Int32Array(c);
      hr = new Int32Array(2 * c); hp = new Int32Array(2 * c); hi = new Int32Array(2 * c);
    }
    let hn = 0;
    const push = (r, pos, id) => {
      let i = hn++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (hr[p] < r || (hr[p] === r && hp[p] <= pos)) break;
        hr[i] = hr[p]; hp[i] = hp[p]; hi[i] = hi[p]; i = p;
      }
      hr[i] = r; hp[i] = pos; hi[i] = id;
    };
    for (let i = 0; i < m; i++) { sc[i] = BYTE_ID[w[a + i]]; sp[i] = i - 1; sn[i] = i + 1 < m ? i + 1 : -1; sl[i] = 1; }
    for (let i = 0; i + 1 < m; i++) {
      const v = MERGE.get(sc[i] * SH + sc[i + 1]);
      if (v !== undefined) push(Math.floor(v / SH), i, v % SH);
    }
    while (hn > 0) {
      const tp = hp[0], tid = hi[0];
      hn--;
      if (hn > 0) { // sift down the last entry from the root
        const r = hr[hn], pos = hp[hn], id = hi[hn];
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= hn) break;
          if (c + 1 < hn && (hr[c + 1] < hr[c] || (hr[c + 1] === hr[c] && hp[c + 1] < hp[c]))) c++;
          if (r < hr[c] || (r === hr[c] && pos <= hp[c])) break;
          hr[i] = hr[c]; hp[i] = hp[c]; hi[i] = hi[c]; i = c;
        }
        hr[i] = r; hp[i] = pos; hi[i] = id;
      }
      if (sl[tp] === 0 || sn[tp] === -1) continue;
      const nx = sn[tp];
      const v = MERGE.get(sc[tp] * SH + sc[nx]);
      if (v === undefined || v % SH !== tid) continue;
      sc[tp] = tid; sl[tp] += sl[nx]; sn[tp] = sn[nx]; sl[nx] = 0;
      if (sn[tp] !== -1) sp[sn[tp]] = tp;
      if (sp[tp] !== -1) {
        const u = MERGE.get(sc[sp[tp]] * SH + sc[tp]);
        if (u !== undefined) push(Math.floor(u / SH), sp[tp], u % SH);
      }
      if (sn[tp] !== -1) {
        const u = MERGE.get(sc[tp] * SH + sc[sn[tp]]);
        if (u !== undefined) push(Math.floor(u / SH), tp, u % SH);
      }
    }
    const out = [];
    for (let i = 0; i !== -1; i = sn[i]) out.push(sc[i]);
    return out;
  }

  function checkWord(ids, w, a, b) { // the ids' bytes equal the pre-token (tok.c:214-222)
    let at = a;
    for (const id of ids) {
      if (id < 0 || id >= NV) return false;
      const lo = off[id], hiO = off[id + 1];
      if (at + (hiO - lo) > b) return false;
      for (let k = lo; k < hiO; k++) if (pool[k] !== w[at++]) return false;
    }
    return at === b;
  }

  const cache = new Map(); // pre-token bytes (latin1 string) -> ids
  const MAXCACHE = 255;
  let out = new Int32Array(1 << 16), on = 0;
  const put = (v) => { if (on === out.length) { const o = new Int32Array(on * 2); o.set(out); out = o; } out[on++] = v; };

  function word(w, a, b) {
    const len = b - a;
    let key;
    if (len <= MAXCACHE) {
      key = len === 1 ? String.fromCharCode(w[a]) : String.fromCharCode.apply(null, w.subarray(a, b));
      const hit = cache.get(key);
      if (hit !== undefined) { for (let i = 0; i < hit.length; i++) put(hit[i]); return; }
    }
    const ids = bpe(w, a, b);
    if (!checkWord(ids, w, a, b)) throw new Error("tokenize: pre-token ids do not decode to the pre-token");
    if (key !== undefined) cache.set(key, ids);
    for (let i = 0; i < ids.length; i++) put(ids[i]);
  }

  function nextAdded(s, i, end) { // leftmost-longest added token at or after i: [start, len, id] or null
    while (i < end) {
      i = s.indexOf(60, i);
      if (i < 0 || i >= end) return null;
      for (const t of added) { // sorted longest first
        const L = t.b.length;
        if (L > end - i) continue;
        let k = 0;
        while (k < L && s[i + k] === t.b[k]) k++;
        if (k === L) return [i, L, t.id];
      }
      i++;
    }
    return null;
  }

  function encode(text) {
    const s = enc.encode(text);
    on = 0;
    let i = 0;
    const end = s.length;
    while (i < end) {
      const a = nextAdded(s, i, end);
      const e = a ? a[0] : end;
      while (i < e) {
        const j = pretok(s, i, e);
        word(s, i, j);
        i = j;
      }
      if (a) { put(a[2]); i = e + a[1]; }
    }
    return out.slice(0, on);
  }

  return {
    encode,
    /** encode and check that the ids decode to the text (the frame's survive check) */
    encodeChecked(text) {
      const ids = encode(text);
      if (detokenize(table, ids) !== text) throw new Error("tokenize: text does not survive tokenization");
      return ids;
    },
    table,
  };
}
