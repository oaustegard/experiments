// Zip side of the ncol transform (kind byte 22): high-precision decimals leave the texts for a side stream. Port of
// ilogs/archive/numcol.py:71-188 (find, items, replace, encode); the decode side is ./xforms.js.
//
//   ncolHook(texts, lz) -> null | { texts, pay }       pay = 0x00 + raw, as the compact layout stores a field payload
//
// `lz` is the L1 encoder (lzmaenc.js loadLzma): the five streams are raw LZMA2 at preset 9|EXTREME with its default props.
// Python indexes code points where JS indexes UTF-16 units; spans here are UTF-16 and only ever used to slice the same text,
// and the column key (the last 12 code points left of a number on its line, folded with Python's \d) works on code points.
// Python's \w (the BAD class) is str.isalnum() or "_": approximated by \p{L}, \p{N}, "_" (Unicode version of the engine).
import { isNd } from "./nd15.js";

export const NCOL_KIND = "ncol";
export const MIN_SIG = 14;
export const MIN_FRAC = 6;
export const MIN_COUNT = 256;
const CTX = 6;
const PH_CAND = ["\x18", "\x19", "\x1a", "\x1b", "\x0e", "\x0b"];
const PRESET = (9 | 0x80000000) >>> 0; // 9 | PRESET_EXTREME
const FRAC_RE = new RegExp(`\\.[0-9]{${MIN_FRAC},}`, "g");
const WORD_RE = /[\p{L}\p{N}]/u;

// code point at UTF-16 index i, or the one that ends at i when i is a low surrogate preceded by a high one (BAD.match(t, i - 1))
function isBad(cp) {
  if (cp < 128) return cp === 46 || cp === 45 || cp === 43 || cp === 95 || (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122);
  return WORD_RE.test(String.fromCodePoint(cp));
}
function cpAt(t, i) { return t.codePointAt(i); }
function cpEndingAt(t, i) { // the code point whose last unit is t[i]
  const lo = t.charCodeAt(i);
  if (lo >= 0xdc00 && lo <= 0xdfff && i > 0) {
    const hi = t.charCodeAt(i - 1);
    if (hi >= 0xd800 && hi <= 0xdbff) return ((hi - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
  }
  return lo;
}

function sig(t, a, e) { // _sig(t[a:e]): digits after the sign and the point, without leading zeros
  let n = 0, lead = true;
  for (let i = a; i < e; i++) {
    const c = t.charCodeAt(i);
    if (c === 45 || c === 46) continue; // "-" only leads; "." once
    if (lead && c === 48) continue;
    lead = false; n++;
  }
  return n;
}

// numcol.find: [[start, end]] of -?[0-9]+.[0-9]{6,} with enough significant digits, free of word characters around
export function find(t, minSig = MIN_SIG) {
  const out = [];
  FRAC_RE.lastIndex = 0;
  for (let m = FRAC_RE.exec(t); m !== null; m = FRAC_RE.exec(t)) {
    const j = m.index, e = j + m[0].length;
    let i = j;
    while (i > 0 && t.charCodeAt(i - 1) >= 48 && t.charCodeAt(i - 1) <= 57) i--;
    if (i === j || (e < t.length && isBad(cpAt(t, e)))) continue;
    if (i > 0 && t[i - 1] === "-") i--;
    if (i > 0 && isBad(cpEndingAt(t, i - 1))) continue;
    if (out.length && out[out.length - 1][1] > i) continue;
    if (sig(t, i, e) >= minSig) out.push([i, e]);
  }
  return out;
}

// the last n code points of s
function tailCps(s, n) {
  const out = [];
  let i = s.length;
  while (i > 0 && out.length < n) {
    const cp = cpEndingAt(s, i - 1);
    out.push(cp);
    i -= cp > 0xffff ? 2 : 1;
  }
  return out.reverse();
}

// numcol._key(left, k) for left = the last <= 12 code points of the line before the number
function colKey(left, k) {
  const folded = [];
  let inRun = false;
  for (const c of left) {
    if (c < 128 ? c >= 48 && c <= 57 : isNd(c)) {
      if (!inRun) folded.push(35);
      inRun = true;
    } else { folded.push(c); inRun = false; }
  }
  const keep = folded.length > CTX ? folded.slice(folded.length - CTX) : folded;
  return String.fromCodePoint(...keep, 48 + Math.min(k, 63));
}

function items(t, ms) {
  const res = [];
  let lineStart = 0, k = 0;
  for (const [a, b] of ms) {
    const ls = a > 0 ? t.lastIndexOf("\n", a - 1) + 1 : 0;
    if (ls !== lineStart) { lineStart = ls; k = 0; }
    res.push([t.slice(a, b), colKey(tailCps(t.slice(ls, a), 2 * CTX), k)]);
    k++;
  }
  return res;
}

function replace(t, ms, ph) {
  const parts = [];
  let a = 0;
  for (const [s, e] of ms) { parts.push(t.slice(a, s), ph); a = e; }
  parts.push(t.slice(a));
  return parts.join("");
}

function uv(x, out) { // x: Number (< 2^53) or BigInt
  if (typeof x === "bigint") {
    while (x >= 0x80n) { out.push(Number(x & 0x7fn) | 0x80); x >>= 7n; }
    out.push(Number(x));
    return;
  }
  while (x >= 0x80) { out.push((x % 0x80) | 0x80); x = Math.floor(x / 0x80); }
  out.push(x);
}

function shapeOf(s) { // numcol._shape: [neg, il, fl] and the digit string
  const neg = s[0] === "-";
  const b = neg ? s.slice(1) : s;
  const d = b.indexOf(".");
  const ip = d < 0 ? b : b.slice(0, d), fp = d < 0 ? "" : b.slice(d + 1);
  return [[neg ? 1 : 0, ip.length, fp.length], ip + fp];
}
const sameShape = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const valueOf = (neg, dg) => (neg ? -BigInt(dg) : BigInt(dg));
function fromValue([neg, il, fl], v) { // numcol._from_value
  if (v < 0n !== Boolean(neg) || (v === 0n && neg)) return null;
  const d = (v < 0n ? -v : v).toString().padStart(il + fl, "0");
  return d.length === il + fl ? d : null;
}
const bitLength = (z) => (z === 0n ? 0 : z.toString(2).length);

class Fenwick { // fields._LRU
  constructor(cap) { this.n = cap + 2; this.t = new Int32Array(this.n + 1); }
  add(i, d) { for (i++; i <= this.n; i += i & -i) this.t[i] += d; }
  pre(i) { let s = 0; for (; i > 0; i -= i & -i) s += this.t[i]; return s; }
}

function encode(its, ph, nTake, minSig, lz) {
  const last = new Map(); // key -> [shape, digits]
  const lru = new Map();
  let clock = 0;
  const f = new Fenwick(nTake);
  const sOp = [], sSh = [], sDig = [], sDel = [], sRk = [];
  for (const it of its) {
    for (const [s, key] of it) {
      const [sh, dg] = shapeOf(s);
      const prev = last.get(key);
      const seen = lru.get(s);
      if (prev !== undefined && sameShape(prev[0], sh) && prev[1] === dg) {
        sOp.push(0);
      } else if (seen !== undefined) {
        sOp.push(4); uv(f.pre(clock + 1) - f.pre(seen + 1), sRk);
      } else {
        let done = false;
        if (prev !== undefined && sameShape(prev[0], sh)) {
          const pv = valueOf(sh[0], prev[1]);
          const d = valueOf(sh[0], dg) - pv;
          const z = d >= 0n ? 2n * d : -2n * d - 1n;
          if (bitLength(z) <= 3.3 * dg.length - 8 && fromValue(sh, pv + d) === dg) {
            sOp.push(3); uv(z, sDel); done = true;
          }
        }
        if (!done) {
          if (prev !== undefined && sameShape(prev[0], sh)) sOp.push(1);
          else {
            sOp.push(2); sSh.push(sh[0] * 128 + Math.min(sh[1], 127)); uv(sh[2], sSh);
            if (sh[1] >= 127) uv(sh[1] - 127, sSh);
          }
          for (let i = 0; i < dg.length; i++) sDig.push(dg.charCodeAt(i));
        }
      }
      if (seen !== undefined) f.add(seen, -1);
      clock++; lru.set(s, clock); f.add(clock, 1);
      last.set(key, [sh, dg]);
    }
  }
  const hb = [];
  const e = new TextEncoder().encode(ph);
  uv(e.length, hb); for (const b of e) hb.push(b); uv(minSig, hb);
  const streams = [sOp, sSh, sDig, sDel, sRk].map((b) => Uint8Array.from(b));
  const zs = streams.map((b) => lz.raw(b, { preset: PRESET, smallDict: true }));
  let tot = hb.length;
  for (const z of zs) tot += z.length + 10;
  const out = new Uint8Array(tot + 1); // + the leading 0x00 of a compact payload
  let p = 1;
  for (const b of hb) out[p++] = b;
  for (const z of zs) {
    const lh = []; uv(z.length, lh);
    for (const b of lh) out[p++] = b;
    out.set(z, p); p += z.length;
  }
  return { raws: streams, pay: out.slice(0, p) };
}

/**
 * numcol.extract. @param {string[]} texts @param {{ raw(data: Uint8Array, o: object): Uint8Array }} lz
 * @returns {null | { texts: string[], pay: Uint8Array }}
 */
export function ncolHook(texts, lz) {
  const ph = PH_CAND.find((c) => !texts.some((t) => t.includes(c)));
  if (ph === undefined) return null;
  const found = texts.map((t) => find(t, MIN_SIG));
  const nTake = found.reduce((a, m) => a + m.length, 0);
  if (nTake < MIN_COUNT) return null;
  const out = texts.map((t, i) => replace(t, found[i], ph));
  const { pay } = encode(texts.map((t, i) => items(t, found[i])), ph, nTake, MIN_SIG, lz);
  return { texts: out, pay };
}
