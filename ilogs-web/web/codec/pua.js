// Mode 4 frames (DESIGN-2 section 1.1): the model coded the PUA text of data that is not valid UTF-8. Mirrors ilogs
// api.py:645-660. Each byte b outside valid UTF-8 (always 0x80..0xFF) is the private-use character U+E000+b, and a
// character already in U+E080..U+E0FF is the PUA characters of its three UTF-8 bytes, so `unpua` inverts `pua` exactly.
//
// Python decodes with errors="surrogateescape"; this file finds the same bytes: a byte is outside valid UTF-8 when no
// well-formed sequence (Unicode table 3-7: no overlongs, no surrogates, nothing above U+10FFFF) starts at it or contains
// it. test/codec/pua.test.mjs checks that against Python on every pair and most triples of bytes.

const BOM_KEPT = { ignoreBOM: true }; // Python's decode keeps a leading U+FEFF; TextDecoder drops it by default

const cont = (b) => b >= 0x80 && b <= 0xbf;

/** length of the well-formed UTF-8 sequence starting at i (b0 >= 0x80), or 0 when there is none */
function seqLen(bytes, i, n, b0) {
  if (b0 < 0xc2 || b0 > 0xf4) return 0;
  if (i + 1 >= n) return 0;
  const b1 = bytes[i + 1];
  if (b0 <= 0xdf) return cont(b1) ? 2 : 0;
  if (b0 <= 0xef) {
    const lo = b0 === 0xe0 ? 0xa0 : 0x80, hi = b0 === 0xed ? 0x9f : 0xbf;
    return b1 >= lo && b1 <= hi && i + 2 < n && cont(bytes[i + 2]) ? 3 : 0;
  }
  const lo = b0 === 0xf0 ? 0x90 : 0x80, hi = b0 === 0xf4 ? 0x8f : 0xbf;
  return b1 >= lo && b1 <= hi && i + 3 < n && cont(bytes[i + 2]) && cont(bytes[i + 3]) ? 4 : 0;
}

/** [text, number of bytes outside valid UTF-8]: api.py `_pua`, which also returns that count (the writer's cutoff) */
export function puaWithCount(bytes) {
  const n = bytes.length;
  const dec = new TextDecoder("utf-8", BOM_KEPT);
  const parts = [];
  let nbad = 0, run = 0, i = 0;
  const flush = (end) => { if (end > run) parts.push(dec.decode(bytes.subarray(run, end))); };
  while (i < n) {
    const b0 = bytes[i];
    if (b0 < 0x80) { i++; continue; }
    const len = seqLen(bytes, i, n, b0);
    if (len === 0) {
      flush(i);
      parts.push(String.fromCharCode(0xe000 + b0));
      nbad++;
      run = ++i;
    } else if (b0 === 0xee && (bytes[i + 1] === 0x82 || bytes[i + 1] === 0x83)) { // U+E080..U+E0FF: EE 82 80 .. EE 83 BF
      flush(i);
      parts.push(String.fromCharCode(0xe000 + b0, 0xe000 + bytes[i + 1], 0xe000 + bytes[i + 2]));
      i += 3;
      run = i;
    } else {
      i += len;
    }
  }
  flush(n);
  return [parts.join(""), nbad];
}

/** the PUA text of data (api.py `_pua`) */
export function pua(bytes) {
  return puaWithCount(bytes)[0];
}

// U+E080..U+E0FF, or a lone surrogate (the u flag makes the class skip surrogate pairs)
const SPECIAL = /[\ue080-\ue0ff\ud800-\udfff]/u;

const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;

/**
 * The bytes of a PUA text (api.py `_unpua`): U+E080..U+E0FF become the single bytes 0x80..0xFF, everything else UTF-8.
 * Python's surrogateescape also turns a lone U+DC80..U+DCFF into a byte and refuses every other lone surrogate (a
 * UnicodeEncodeError; here a RangeError). Text that came from strict UTF-8 detokenisation holds none.
 */
export function unpua(text) {
  if (!SPECIAL.test(text)) return new TextEncoder().encode(text);
  const n = text.length;
  let size = 0;
  for (let i = 0; i < n; i++) { // pass 1: the exact length, and the refusals
    const c = text.charCodeAt(i);
    if (c < 0x80 || (c >= 0xe080 && c <= 0xe0ff)) size += 1;
    else if (c < 0x800) size += 2;
    else if (c < 0xd800 || c > 0xdfff) size += 3;
    else if (c <= 0xdbff && i + 1 < n && isLow(text.charCodeAt(i + 1))) { size += 4; i++; }
    else if (c >= 0xdc80 && c <= 0xdcff) size += 1;
    else throw new RangeError("unpua: lone surrogate U+" + c.toString(16).toUpperCase() + " at index " + i);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (let i = 0; i < n; i++) { // pass 2: the same walk, writing
    const c = text.charCodeAt(i);
    if (c < 0x80) out[o++] = c;
    else if (c >= 0xe080 && c <= 0xe0ff) out[o++] = c - 0xe000;
    else if (c < 0x800) { out[o++] = 0xc0 | (c >> 6); out[o++] = 0x80 | (c & 63); }
    else if (c < 0xd800 || c > 0xdfff) {
      out[o++] = 0xe0 | (c >> 12); out[o++] = 0x80 | ((c >> 6) & 63); out[o++] = 0x80 | (c & 63);
    } else if (c <= 0xdbff && i + 1 < n && isLow(text.charCodeAt(i + 1))) {
      const cp = 0x10000 + ((c - 0xd800) << 10) + (text.charCodeAt(++i) - 0xdc00);
      out[o++] = 0xf0 | (cp >> 18); out[o++] = 0x80 | ((cp >> 12) & 63);
      out[o++] = 0x80 | ((cp >> 6) & 63); out[o++] = 0x80 | (cp & 63);
    } else out[o++] = c - 0xdc00; // a lone U+DC80..U+DCFF, the only one pass 1 let through
  }
  return out;
}
