// Python's string behaviour, line by line: str.strip / split / isalpha / isdigit / isupper / isalnum /
// lower, the _fold_ascii of math1d.py, zlib.crc32 of a UTF-8 string, html.escape, the edit distance of
// math1d._ned's table, and difflib.SequenceMatcher(None, a, b, autojunk=False).
// Strings are sequences of code points: chars() is Array.from, so every index counts code points.
// Call setExceptions() of uprops.js with uexc.json before the first call.

import {
  combiningClass,
  isAlnum as alnumC,
  isAlpha as alphaC,
  isDigit as digitC,
  isLower,
  isSpace,
  isTitle,
  isUpper as upperC,
} from "./uprops.js";

export const chars = (s) => Array.from(s);

// str.strip(): whitespace is Python's (isspace), not the JS \s set
export function strip(s) {
  const c = chars(s);
  let a = 0, b = c.length;
  while (a < b && isSpace(c[a])) a++;
  while (b > a && isSpace(c[b - 1])) b--;
  return c.slice(a, b).join("");
}

// str.split() with no argument
export function split(s) {
  const out = [];
  let cur = "";
  for (const ch of chars(s)) {
    if (isSpace(ch)) {
      if (cur) { out.push(cur); cur = ""; }
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

// str.isalpha(), str.isdigit(), str.isalnum(): every character, and not empty
const every = (s, pred) => { const c = chars(s); return c.length > 0 && c.every(pred); };
export const isAlpha = (s) => every(s, alphaC);
export const isDigit = (s) => every(s, digitC);
export const isAlnum = (s) => every(s, alnumC);
export const isSpaceChar = (c) => isSpace(c);

// str.isupper(): no lower-case or title-case character, and at least one cased one
export function isUpper(s) {
  let cased = false;
  for (const ch of chars(s)) {
    if (isLower(ch) || isTitle(ch)) return false;
    if (!cased && upperC(ch)) cased = true;
  }
  return cased;
}

// math1d._fold_ascii: "".join(c for c in NFKD(s.lower()) if not unicodedata.combining(c))
export function foldAscii(s) {
  return chars(s.toLowerCase().normalize("NFKD")).filter((c) => combiningClass(c) === 0).join("");
}

// zlib.crc32(s.encode()): UTF-8 bytes
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes) {
  const b = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// html.escape(s) with quote=True
export function htmlEscape(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

// The unnormalized Levenshtein distance of math1d._ned's table, over sequences
export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
    prev = cur;
  }
  return prev[b.length];
}

// difflib.SequenceMatcher(None, a, b, autojunk=False), no isjunk
export class SequenceMatcher {
  constructor(a, b) {
    this.a = a;
    this.b = b;
    this.b2j = new Map();
    b.forEach((x, j) => {
      if (!this.b2j.has(x)) this.b2j.set(x, []);
      this.b2j.get(x).push(j);
    });
    this._blocks = null;
  }

  // find_longest_match(alo, ahi, blo, bhi) -> [i, j, k]
  findLongestMatch(alo, ahi, blo, bhi) {
    const { a, b, b2j } = this;
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        newj2len.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = newj2len;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  }

  // get_matching_blocks(): [i, j, k] triples, adjacent blocks merged, last one (la, lb, 0)
  matchingBlocks() {
    if (this._blocks) return this._blocks;
    const la = this.a.length, lb = this.b.length;
    const queue = [[0, la, 0, lb]];
    const mb = [];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const x = this.findLongestMatch(alo, ahi, blo, bhi);
      const [i, j, k] = x;
      if (k) {
        mb.push(x);
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    mb.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
    let i1 = 0, j1 = 0, k1 = 0;
    const non = [];
    for (const [i2, j2, k2] of mb) {
      if (i1 + k1 === i2 && j1 + k1 === j2) {
        k1 += k2;
      } else {
        if (k1) non.push([i1, j1, k1]);
        i1 = i2; j1 = j2; k1 = k2;
      }
    }
    if (k1) non.push([i1, j1, k1]);
    non.push([la, lb, 0]);
    this._blocks = non;
    return non;
  }

  ratio() {
    const T = this.a.length + this.b.length;
    if (!T) return 1.0;
    const M = this.matchingBlocks().reduce((s, [, , k]) => s + k, 0);
    return (2.0 * M) / T;
  }

  opcodes() {
    let i = 0, j = 0;
    const out = [];
    for (const [ai, bj, size] of this.matchingBlocks()) {
      let tag = "";
      if (i < ai && j < bj) tag = "replace";
      else if (i < ai) tag = "delete";
      else if (j < bj) tag = "insert";
      if (tag) out.push([tag, i, ai, j, bj]);
      i = ai + size; j = bj + size;
      if (size) out.push(["equal", ai, i, bj, j]);
    }
    return out;
  }
}
