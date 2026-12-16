// Field extraction, the zip side: ilogs/archive/fields.py `extract` (the serial path, which fields_par.py and
// fields_scan.py reproduce) for the kinds ts (0), hex with dec10 literals (1), id (2) and the `auto` rule. The inverse
// is ./fields.js `restoreFields`; the side blob is the one `parseSide` reads, with the compact layout's payloads
// (0x00 + raw bytes, compact.py:350), so it is byte-identical to the `fside` of a compact archive.
//
// Matching. Python's `finditer` over the three regexes is hand-written over code points (regex features that matter:
// `\d` is Unicode Nd, so `(?<!\d)`, `(?!\d)` and the digit groups of TS_RE use `isNd`; HEX_RE and ID_RE are ASCII
// classes). Every match is consumed whether the codec takes it or not (the reference's spans come from finditer alone,
// so a refused timestamp still hides what lies inside it). Lengths are code points.
//
// Hooks (DESIGN-3.md 3b-3d, units F2-F4, not here). `opts.hooks` maps a kind to a function over the current texts:
//   hooks.lnum2(texts) / hooks.ncol(texts) -> null (nothing changed, the kind is omitted) or { texts, pay }, the payload
//       exactly as the blob stores it (fields.py:454-457: placeholder "", kind byte CODE0 + index);
//   hooks.b64(texts) -> the same; applied after every other kind, written last (fields.py:403-425), whatever the order
//       of `kinds` (the reference recurses on the other kinds first).
// A requested xform kind without its hook throws: the blob would not be what the reference writes.

import { CODE0, KINDS, XFORM_KINDS, formatTs } from "./fields.js";
import { isNd } from "./nd15.js";

export const PH_CAND = {
  ts: ["\x1d", "\x17", "\x16", "\x15"],
  hex: ["\x1c", "\x14", "\x13", "\x12"],
  id: ["\x1f", "\x11", "\x10", "\x0f"],
}; // fields.py:25
export const AUTO_MIN_FRAC = { ts: 0.01, hex: 0.0, id: 0.0 }; // fields.py:352
/** the default coder's kinds (versions.py:29) */
export const REFERENCE_KINDS = ["auto", "lnum2", "ncol", "dec10", "b64"];

// ---- byte buffer and varints (fields.py `_uv`) -----------------------------------------------------------------------
class Buf {
  constructor() { this.a = []; }
  uv(x) { // Number or BigInt, non-negative
    if (typeof x === "bigint") {
      while (x >= 0x80n) { this.a.push(Number(x & 0x7fn) | 0x80); x >>= 7n; }
      this.a.push(Number(x));
    } else {
      while (x >= 0x80) { this.a.push((x % 128) | 0x80); x = Math.floor(x / 128); }
      this.a.push(x);
    }
  }
  byte(b) { this.a.push(b); }
  bytes(u8) { for (let i = 0; i < u8.length; i++) this.a.push(u8[i]); }
  get length() { return this.a.length; }
  done() { return Uint8Array.from(this.a); }
}

const utf8e = new TextEncoder();
const zz = (x) => (x >= 0n ? 2n * x : -2n * x - 1n);
const pow10 = (k) => 10n ** BigInt(k);

// ---- code points ----------------------------------------------------------------------------------------------------
function codePoints(s) {
  const a = new Uint32Array(s.length);
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.codePointAt(i);
    if (c > 0xffff) i++;
    a[n++] = c;
  }
  return n === a.length ? a : a.subarray(0, n);
}

function str(a, i, j) {
  let out = "";
  for (let k = i; k < j; k += 8192) out += String.fromCodePoint.apply(null, a.subarray(k, Math.min(j, k + 8192)));
  return out;
}

const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95; // [0-9A-Za-z_]
const isAlnum = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isLowHex = (c) => (c >= 48 && c <= 57) || (c >= 97 && c <= 102);
const isUpHex = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70);

// ---- TS_RE (fields.py:28) -------------------------------------------------------------------------------------------
// (?<!\d)(\d{4})-(\d\d)-(\d\d)([T ])(\d\d):(\d\d):(\d\d)(?:([.,])(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?(?!\d)
function matchTs(a, n, p) {
  const D = (i) => i < n && isNd(a[i]);
  if (p > 0 && isNd(a[p - 1])) return null;
  if (p + 19 > n) return null;
  if (!(D(p) && D(p + 1) && D(p + 2) && D(p + 3) && a[p + 4] === 45 && D(p + 5) && D(p + 6) && a[p + 7] === 45 &&
        D(p + 8) && D(p + 9) && (a[p + 10] === 84 || a[p + 10] === 32) && D(p + 11) && D(p + 12) && a[p + 13] === 58 &&
        D(p + 14) && D(p + 15) && a[p + 16] === 58 && D(p + 17) && D(p + 18))) return null;
  // the tail after the seconds, tried in the regex's order: fraction of 9 digits down to 1, then none; each with a zone
  // (Z, then sign with and without colon) and then without, the first whose end is not followed by a digit
  const zone = (q) => {
    if (q < n && a[q] === 90) { if (!D(q + 1)) return { tz: [q, q + 1], end: q + 1 }; }
    else if (q < n && (a[q] === 43 || a[q] === 45) && D(q + 1) && D(q + 2)) {
      if (q + 3 < n && a[q + 3] === 58) { if (D(q + 4) && D(q + 5) && !D(q + 6)) return { tz: [q, q + 6], end: q + 6 }; }
      else if (D(q + 3) && D(q + 4) && !D(q + 5)) return { tz: [q, q + 5], end: q + 5 };
    }
    if (!D(q)) return { tz: null, end: q };
    return null;
  };
  let tail = null, fr = null, fsc = 0;
  const q0 = p + 19;
  if (q0 < n && (a[q0] === 46 || a[q0] === 44)) {
    let d = 0;
    while (d < 9 && D(q0 + 1 + d)) d++;
    for (let k = d; k >= 1 && !tail; k--) {
      const z = zone(q0 + 1 + k);
      if (z) { tail = z; fr = [q0 + 1, q0 + 1 + k]; fsc = a[q0]; }
    }
  }
  if (!tail) tail = zone(q0);
  if (!tail) return null;
  return { start: p, end: tail.end, fr, fsc, tz: tail.tz };
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const leap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
/** days since 0001-01-01 of a proleptic Gregorian date (the inverse of fields.js civilFromDays) */
function daysFromCivil(y, m, d) {
  if (m <= 2) y -= 1;
  const era = Math.floor(y / 400), yoe = y - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 306;
}

const isAsciiDigit = (c) => c >= 48 && c <= 57;

/** `_ts_parse` plus the round-trip check of `_TsEnc.take`: { shape, v } or null when the codec refuses this match */
function parseTs(a, m) {
  const p = m.start, g = (i, k) => {
    let x = 0;
    for (let j = 0; j < k; j++) { if (!isAsciiDigit(a[i + j])) return -1; x = x * 10 + (a[i + j] - 48); }
    return x;
  };
  // a non-ASCII digit parses in Python (`int`) but the formatted text is ASCII, so the check refuses it
  const Y = g(p, 4), Mo = g(p + 5, 2), D = g(p + 8, 2), h = g(p + 11, 2), mi = g(p + 14, 2), s = g(p + 17, 2);
  if (Y < 0 || Mo < 0 || D < 0 || h < 0 || mi < 0 || s < 0) return null;
  if (!(Mo >= 1 && Mo <= 12 && D >= 1 && D <= (Mo === 2 && leap(Math.max(Y, 1)) ? 29 : MONTH_DAYS[Mo - 1]) &&
        h < 24 && mi < 60 && s < 60 && Y >= 1)) return null;
  let f = 0, frv = 0n;
  if (m.fr) {
    f = m.fr[1] - m.fr[0];
    for (let j = m.fr[0]; j < m.fr[1]; j++) if (!isAsciiDigit(a[j])) return null;
    frv = BigInt(str(a, m.fr[0], m.fr[1]));
  }
  let tz = "";
  if (m.tz) {
    // the zone is kept verbatim in the shape, so its digits may be any Nd
    tz = str(a, m.tz[0], m.tz[1]);
  }
  const secs = BigInt(daysFromCivil(Y, Mo, D) * 86400 + h * 3600 + mi * 60 + s);
  const shape = String.fromCodePoint(a[p + 10]) + (m.fr ? String.fromCodePoint(m.fsc) : "") + f + tz;
  const v = secs * pow10(f) + frv;
  if (formatTs(shape, v) !== str(a, m.start, m.end)) return null;
  return { shape, v };
}

// ---- HEX_RE (fields.py:29) ------------------------------------------------------------------------------------------
// (?<![0-9A-Za-z_])(?:lower uuid|upper uuid|[0-9a-f]{16,64}|[0-9A-F]{16,64})(?![0-9A-Za-z_])
const UUID_GROUPS = [8, 4, 4, 4, 12];
function uuidEnd(a, n, p, ok) {
  let q = p;
  for (let g = 0; g < 5; g++) {
    if (g) { if (q >= n || a[q] !== 45) return -1; q++; }
    for (let j = 0; j < UUID_GROUPS[g]; j++, q++) if (q >= n || !ok(a[q])) return -1;
  }
  return q;
}
function matchHex(a, n, p) {
  if (p > 0 && isWord(a[p - 1])) return -1;
  const tailOk = (q) => q >= n || !isWord(a[q]);
  for (const ok of [isLowHex, isUpHex]) {
    const e = uuidEnd(a, n, p, ok);
    if (e >= 0 && tailOk(e)) return e;
  }
  for (const ok of [isLowHex, isUpHex]) {
    let q = p;
    while (q < n && ok(a[q])) q++;
    const L = q - p;
    if (L >= 16 && L <= 64 && tailOk(q)) return q; // a longer run fails at 64 (the next character is a hex digit)
  }
  return -1;
}

// ---- ID_RE (fields.py:331) ------------------------------------------------------------------------------------------
// (?<![A-Za-z0-9_])[a-z]{2,8}_(?=[A-Za-z0-9]*[0-9])(?=[A-Za-z0-9]*[A-Z])(?=[A-Za-z0-9]*[a-z])[A-Za-z0-9]{16,40}(?![A-Za-z0-9_])
function matchId(a, n, p) {
  if (p > 0 && isWord(a[p - 1])) return -1;
  let q = p;
  while (q < n && a[q] >= 97 && a[q] <= 122) q++;
  const r = q - p;
  if (r < 2 || r > 8 || q >= n || a[q] !== 95) return -1;
  q++;
  let dig = false, up = false, low = false, e = q;
  for (; e < n && isAlnum(a[e]); e++) {
    const c = a[e];
    if (c <= 57) dig = true; else if (c <= 90) up = true; else low = true;
  }
  const M = e - q;
  if (M < 16 || M > 40 || !(dig && up && low)) return -1;
  if (e < n && a[e] === 95) return -1;
  return e;
}

// ---- encoders -------------------------------------------------------------------------------------------------------
const tsF = (shape) => { // `_ts_f`
  let i = 1;
  while (shape[i] === "." || shape[i] === ",") i++;
  let j = i;
  while (j < shape.length && shape.charCodeAt(j) >= 48 && shape.charCodeAt(j) <= 57) j++;
  return j > i ? Number(shape.slice(i, j)) : 0;
};

class TsEnc {
  constructor() {
    this.shapes = []; this.sid = new Map();
    this.ids = new Buf(); this.zs = new Buf(); this.val = new Buf();
    this.prev = 0n;
  }
  reset() { this.prev = 0n; }
  put(shape, v) {
    let k = this.sid.get(shape);
    if (k === undefined) { k = this.shapes.length; this.sid.set(shape, k); this.shapes.push(shape); }
    if (k < 255) this.ids.byte(k); else { this.ids.byte(255); this.ids.uv(k - 255); }
    const f = tsF(shape);
    let z = 0;
    while (z < f && v % pow10(z + 1) === 0n) z++;
    this.zs.byte(z);
    const u = pow10(9 - f + z); // nanoseconds per coded unit
    this.val.uv(zz(v / pow10(z) - this.prev / u));
    this.prev = v * pow10(9 - f);
  }
  payload() {
    const hb = new Buf();
    hb.uv(this.shapes.length);
    for (const s of this.shapes) { const e = utf8e.encode(s); hb.uv(e.length); hb.bytes(e); }
    hb.uv(this.ids.length); hb.uv(this.zs.length);
    hb.bytes(this.ids.done()); hb.bytes(this.zs.done()); hb.bytes(this.val.done());
    return hb.done();
  }
}

class LRU { // a Fenwick tree over use times (fields.py:185)
  constructor(cap) { this.n = cap + 2; this.t = new Int32Array(this.n + 1); }
  add(i, d) { for (i += 1; i <= this.n; i += i & -i) this.t[i] += d; }
  pre(i) { let s = 0; for (; i > 0; i -= i & -i) s += this.t[i]; return s; }
}

const bitLength = (v) => (v === 0n ? 0 : v.toString(2).length);
const d10n = (n) => (bitLength(pow10(n) - 1n) + 7) >> 3;
const b62n = (n) => (bitLength(62n ** BigInt(n) - 1n) >> 3) + 1;
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function bigToBytes(v, nb) { // int.to_bytes(nb, "big"); throws like Python when it does not fit
  const out = new Uint8Array(nb);
  for (let i = nb - 1; i >= 0; i--) { out[i] = Number(v & 0xffn); v >>= 8n; }
  if (v !== 0n) throw new Error("fieldsenc: integer too large for its byte count");
  return out;
}
const HEXV = Uint8Array.from("0123456789abcdef", (c) => c.charCodeAt(0));

class HexEnc {
  constructor(cap) { this.lru = new Map(); this.ctl = new Buf(); this.lit = new Buf(); this.clock = 0; this.f = new LRU(cap); this.dec10 = false; }
  litEnc(s) {
    const lit = this.lit;
    if (this.dec10 && /^[0-9]+$/.test(s)) { // str.isdigit() and isascii()
      lit.byte(4); lit.uv(s.length); lit.bytes(bigToBytes(BigInt(s), d10n(s.length)));
      return;
    }
    const up = /[A-F]/.test(s); // fields.py `_hex_shape`
    const nib = s.replace(/-/g, "").toLowerCase();
    lit.byte((up ? 1 : 0) | (s.includes("-") ? 2 : 0)); lit.uv(nib.length);
    const padded = nib.length % 2 ? nib + "0" : nib;
    for (let i = 0; i < padded.length; i += 2) lit.byte(parseInt(padded.slice(i, i + 2), 16));
  }
  reset() {}
  put(s) {
    const last = this.lru.get(s);
    if (last !== undefined) {
      this.ctl.uv(this.f.pre(this.clock + 1) - this.f.pre(last + 1) + 1);
      this.f.add(last, -1);
    } else {
      this.ctl.uv(0);
      this.litEnc(s);
    }
    this.clock++; this.lru.set(s, this.clock); this.f.add(this.clock, 1);
    return true;
  }
  payload() {
    const hb = new Buf();
    hb.uv(this.ctl.length); hb.bytes(this.ctl.done()); hb.bytes(this.lit.done());
    return hb.done();
  }
}

class IdEnc extends HexEnc {
  constructor(cap) { super(cap); this.pre = new Map(); }
  litEnc(s) {
    const lit = this.lit;
    const k = s.indexOf("_") + 1;
    const pf = s.slice(0, k), body = s.slice(k);
    if (this.pre.has(pf)) lit.uv(this.pre.get(pf) + 1);
    else { lit.uv(0); const e = utf8e.encode(pf); lit.uv(e.length); lit.bytes(e); this.pre.set(pf, this.pre.size); }
    let v = 0n;
    for (const c of body) v = v * 62n + BigInt(B62.indexOf(c));
    lit.byte(body.length); lit.bytes(bigToBytes(v, b62n(body.length)));
  }
}

const ENC = { ts: () => new TsEnc(), hex: (cap) => new HexEnc(cap), id: (cap) => new IdEnc(cap) };

// ---- extract (fields.py:401-475) ------------------------------------------------------------------------------------
/** one text's accepted spans for a kind: [{ start, end, shape?, v?, s? }] (every finditer match, accepted or not, advances) */
function scan(kind, a) {
  const n = a.length, out = [];
  for (let p = 0; p < n;) {
    let end = -1, rec = null;
    if (kind === "ts") {
      if (p + 19 <= n && a[p + 4] === 45) {
        const m = matchTs(a, n, p);
        if (m) { end = m.end; const r = parseTs(a, m); if (r) rec = { start: p, end, shape: r.shape, v: r.v }; }
      }
    } else if (kind === "hex") {
      if (isLowHex(a[p]) || isUpHex(a[p])) {
        end = matchHex(a, n, p);
        if (end >= 0) rec = { start: p, end, s: str(a, p, end) };
      }
    } else {
      if (a[p] >= 97 && a[p] <= 122) {
        end = matchId(a, n, p);
        if (end >= 0) rec = { start: p, end, s: str(a, p, end) };
      }
    }
    if (end >= 0) { if (rec) out.push(rec); p = end; } else p++;
  }
  return out;
}

function pickPh(texts, kind, used) {
  for (const c of PH_CAND[kind]) if (!used.has(c) && !texts.some((t) => t.includes(c))) return c;
  return null;
}

/**
 * Typed fields out of the text(s). Returns { text, side, kinds }: `text` the input with placeholders (a string for a string,
 * an array for an array: the reference takes a list of texts and resets the timestamp delta per text), `side` the blob
 * `parseSide` reads, `kinds` the pieces written, [{ kind, ph, raw, x }] as `parseSide` lists them.
 * @param {string | string[]} text
 * @param {{ kinds?: string[], hooks?: { lnum2?: Function, ncol?: Function, b64?: Function } }} [opts]
 *   kinds: a subset of ts, hex, id, lnum2, ncol, b64, dec10, or ["auto", ...]; default ["auto", "dec10"] (REFERENCE_KINDS
 *   is the default coder's, which needs the hooks)
 */
export function extractFields(text, opts = {}) {
  const single = typeof text === "string";
  let texts = single ? [text] : Array.from(text);
  const reqKinds = opts.kinds ?? ["auto", "dec10"], hooks = opts.hooks ?? {};
  for (const k of reqKinds) {
    if (!["auto", "dec10", ...KINDS, ...XFORM_KINDS].includes(k)) throw new Error(`fieldsenc: unknown kind ${k}`);
    if (k === "wcol" || k === "wcolc") throw new Error(`fieldsenc: kind ${k} is not on the default path`);
  }
  const dec10 = reqKinds.includes("dec10");
  const wantB64 = reqKinds.includes("b64");
  const xk = reqKinds.filter((k) => XFORM_KINDS.includes(k) && k !== "b64");
  let kinds = reqKinds.filter((k) => k !== "dec10" && !XFORM_KINDS.includes(k));
  const auto = kinds.length === 1 && kinds[0] === "auto";
  kinds = auto ? KINDS : kinds;
  for (const k of [...xk, ...(wantB64 ? ["b64"] : [])]) {
    if (typeof hooks[k] !== "function") throw new Error(`fieldsenc: kind ${k} needs opts.hooks.${k} (units F2-F4)`);
  }
  const cps = texts.map(codePoints);
  const nchar = cps.reduce((s, a) => s + a.length, 0);
  const nfield = Math.floor(nchar / 16) + 16; // a hex field has at least 16 characters
  const used = new Set();
  const pieces = [];
  for (const kind of kinds) {
    const ph = pickPh(texts, kind, used);
    if (ph === null) continue;
    used.add(ph);
    const enc = ENC[kind](nfield);
    if (dec10 && kind === "hex") enc.dec10 = true;
    const out = [];
    let removed = 0;
    texts.forEach((t, i) => {
      const a = i < cps.length ? cps[i] : codePoints(t);
      enc.reset();
      const parts = [];
      let at = 0;
      for (const r of scan(kind, a)) {
        if (kind === "ts") enc.put(r.shape, r.v); else enc.put(r.s);
        parts.push(str(a, at, r.start), ph);
        removed += r.end - r.start - 1;
        at = r.end;
      }
      parts.push(str(a, at, a.length));
      out.push(parts.join(""));
    });
    if (auto && nchar && removed < AUTO_MIN_FRAC[kind] * nchar) { used.delete(ph); continue; }
    texts = out;
    cps.length = 0; texts.forEach((t) => cps.push(codePoints(t)));
    pieces.push({ kind, ph, pay: enc.payload(), stored: false });
  }
  for (const kind of xk) { // [xform hooks: F2 lnum2, F3 ncol] no placeholder; kind byte CODE0 + index
    const r = hooks[kind](texts);
    if (r && r.pay) { texts = r.texts; pieces.push({ kind, ph: "", pay: r.pay, stored: true }); }
  }
  if (wantB64) { // [xform hook: F4 b64] after every other kind, so restored first
    const r = hooks.b64(texts);
    if (r && r.pay) { texts = r.texts; pieces.push({ kind: "b64", ph: "", pay: r.pay, stored: true }); }
  }
  const head = new Buf();
  head.uv(pieces.length);
  const written = [];
  for (const { kind, ph, pay, stored } of pieces) {
    const x = XFORM_KINDS.includes(kind);
    head.byte(x ? CODE0 + XFORM_KINDS.indexOf(kind) : KINDS.indexOf(kind));
    const e = utf8e.encode(ph);
    head.uv(e.length); head.bytes(e);
    let blob = pay; // compact layout: 0x00 + raw
    if (!stored) { blob = new Uint8Array(pay.length + 1); blob.set(pay, 1); }
    head.uv(blob.length); head.bytes(blob);
    written.push({ kind, ph, raw: stored ? blob : pay, x });
  }
  return { text: single ? texts[0] : texts, side: head.done(), kinds: written };
}
