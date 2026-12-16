// Field restorers: the inverse of ilogs/archive/fields.py `extract`, kinds ts (0), hex with dec10 literals (1), id (2),
// and the dispatcher `restoreFields` that mirrors `fields.restore` (fields.py:478-499) line for line. Kind bytes from
// CODE0 (16) on belong to ./xforms.js (lnum2, ncol, b64, ...); that module is loaded once, at the top, and a missing one
// only matters when a side blob actually holds such a kind.
//
// Exactness (DESIGN-2.md section 3): timestamp values (seconds since 0001-01-01 times 10^f, in nanoseconds for the running
// value), dec10 literals and base-62 literals are Python ints of up to 6.4e19 and beyond, so they are BigInt. The calendar
// is days-to-civil on BigInt seconds (section 3.2), never Date. Everything else is Number.

import { xzDecode } from "./lzma2.js";

// ---- the kind table --------------------------------------------------------------------------------------------------
export const CODE0 = 16; // xforms.py:45: kind byte = CODE0 + index in XFORM_KINDS
export const KINDS = ["ts", "hex", "id"]; // fields.py:24: kind byte = index
export const XFORM_KINDS = ["lnum", "dline", "lnum2", "jkeys", "wdict", "wline", "ncol", "wcol", "b64"]; // xforms.py:44

/** the kind name for a kind byte, or null when the byte names no kind */
export function kindName(kb) {
  const k = kb < CODE0 ? KINDS[kb] : XFORM_KINDS[kb - CODE0];
  return k === undefined ? null : k;
}

// ./xforms.js is written by another unit. Top-level await keeps restoreFields synchronous; any failure to load is kept
// and reported where a restorer of that module is needed.
let xformsMod = null;
let xformsErr = null;
try {
  xformsMod = await import("./xforms.js");
} catch (e) {
  xformsErr = e;
}

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

// ---- byte reader (fields.py `_ruv`) -----------------------------------------------------------------------------------
class Reader {
  constructor(b, p = 0) {
    this.b = b;
    this.p = p;
  }
  u8() {
    if (this.p >= this.b.length) throw new Error("fields: truncated data");
    return this.b[this.p++];
  }
  /** little-endian base-128 varint as a Number; exact below 2^53, longer is an error */
  uv() {
    let x = 0, m = 1;
    for (let i = 0; i < 10; i++) {
      const c = this.u8();
      x += (c & 0x7f) * m;
      if (c < 0x80) {
        if (x > Number.MAX_SAFE_INTEGER) break;
        return x;
      }
      m *= 128;
    }
    throw new Error("fields: varint beyond 2^53");
  }
  /** the same varint as a BigInt (timestamp deltas reach 6.4e20) */
  uvBig() {
    const b = this.b;
    let p = this.p, x = 0, m = 1;
    for (let i = 0; i < 7; i++, p++) { // up to 49 bits in a Number
      if (p >= b.length) throw new Error("fields: truncated data");
      const c = b[p];
      x += (c & 0x7f) * m;
      if (c < 0x80) { this.p = p + 1; return BigInt(x); }
      m *= 128;
    }
    let v = BigInt(x), s = 49n;
    for (let i = 7; i < 40; i++, p++, s += 7n) {
      if (p >= b.length) throw new Error("fields: truncated data");
      const c = b[p];
      v |= BigInt(c & 0x7f) << s;
      if (c < 0x80) { this.p = p + 1; return v; }
    }
    throw new Error("fields: varint too long");
  }
  take(n) {
    if (this.p + n > this.b.length) throw new Error("fields: truncated data");
    const s = this.b.subarray(this.p, this.p + n);
    this.p += n;
    return s;
  }
}

const HEX2 = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
function toHex(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += HEX2[u8[i]];
  return s;
}
const bigFromBytes = (u8) => (u8.length ? BigInt("0x" + toHex(u8)) : 0n); // int.from_bytes(b, "big")
const bitLength = (v) => (v === 0n ? 0 : v.toString(2).length);

const POW10 = [1n];
function pow10(k) {
  if (!Number.isInteger(k) || k < 0) throw new Error("fields: bad power of ten");
  while (POW10.length <= k) POW10.push(POW10[POW10.length - 1] * 10n);
  return POW10[k];
}

// ---- timestamps (fields.py:59-174) ------------------------------------------------------------------------------------
// 9999-12-31T23:59:59 in seconds since 0001-01-01: the longest value the extractor can write (four-digit years)
const MAX_SECS = 315537897599n;

/** days since 0001-01-01 (proleptic Gregorian) to [year, month, day]: Hinnant's civil_from_days, shifted to that epoch */
export function civilFromDays(days) {
  const z = days + 306; // days since 0000-03-01
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097; // [0, 146096]
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)); // [0, 365], from March 1st
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const pad = (n, w) => String(n).padStart(w, "0");

/** shape string "{sep}{fs}{f}{tz}" to its parts (`_ts_format`, `_ts_f`) */
function parseShape(shape) {
  if (shape.length < 2) throw new Error("fields: ts: bad shape");
  const sep = shape[0];
  let rest = shape.slice(1);
  let fs = "";
  if (rest[0] === "." || rest[0] === ",") { fs = rest[0]; rest = rest.slice(1); }
  let k = 0;
  while (k < rest.length && rest.charCodeAt(k) >= 48 && rest.charCodeAt(k) <= 57) k++;
  if (k === 0) throw new Error("fields: ts: bad shape");
  return { sep, fs, f: Number(rest.slice(0, k)), tz: rest.slice(k) };
}

function formatParsed(sh, v) {
  const { sep, fs, f, tz } = sh;
  let secs, fr;
  if (f) { const u = pow10(f); secs = v / u; fr = v % u; } else { secs = v; fr = 0n; }
  if (secs < 0n || secs > MAX_SECS) throw new Error("fields: ts value outside years 1..9999");
  const days = Number(secs / 86400n), sod = Number(secs % 86400n);
  const [Y, Mo, D] = civilFromDays(days);
  const h = Math.floor(sod / 3600), mi = Math.floor((sod % 3600) / 60), s = sod % 60;
  let out = `${pad(Y, 4)}-${pad(Mo, 2)}-${pad(D, 2)}${sep}${pad(h, 2)}:${pad(mi, 2)}:${pad(s, 2)}`;
  if (f) out += fs + fr.toString().padStart(f, "0");
  return out + tz;
}

/** `_ts_format`: a timestamp from its shape and value (BigInt: seconds since 0001-01-01 * 10^f + fraction) */
export function formatTs(shape, v) {
  return formatParsed(parseShape(shape), v);
}

const unzz = (z) => (z % 2n === 0n ? z / 2n : -((z + 1n) / 2n)); // fields.py:55

class TsDec {
  constructor(raw) {
    const rd = new Reader(raw);
    const n = rd.uv();
    this.shapes = [];
    for (let i = 0; i < n; i++) this.shapes.push(utf8.decode(rd.take(rd.uv())));
    const L = rd.uv(), Lz = rd.uv();
    this.ids = new Reader(rd.take(L));
    this.zs = new Reader(rd.take(Lz));
    this.rd = rd; // now at the value stream
    this.parsed = new Array(n).fill(null);
    this.prev = 0n; // nanoseconds
  }
  reset() {
    this.prev = 0n;
  }
  next() {
    let k = this.ids.u8();
    if (k === 255) k = 255 + this.ids.uv();
    const z = this.zs.u8();
    let sh = this.parsed[k];
    if (sh === null) {
      if (k >= this.shapes.length) throw new Error("fields: ts: shape index beyond the table");
      sh = this.parsed[k] = parseShape(this.shapes[k]);
    }
    const f = sh.f;
    const d = this.rd.uvBig();
    const v = (this.prev / pow10(9 - f + z) + unzz(d)) * pow10(z);
    this.prev = v * pow10(9 - f);
    return formatParsed(sh, v);
  }
}

// ---- hex / UUID, with dec10 literals (fields.py:177-286) --------------------------------------------------------------
const d10nCache = [];
function d10n(n) { // bytes of an n-digit decimal literal: ceil(log2(10^n) / 8)
  let r = d10nCache[n];
  if (r === undefined) r = d10nCache[n] = (bitLength(pow10(n) - 1n) + 7) >> 3;
  return r;
}

class LRU { // a Fenwick tree over use times
  constructor(cap) {
    this.n = cap + 2;
    this.t = new Int32Array(this.n + 1);
  }
  add(i, d) {
    for (i += 1; i <= this.n; i += i & -i) this.t[i] += d;
  }
  pre(i) { // sum over [0, i)
    let s = 0;
    for (; i > 0; i -= i & -i) s += this.t[i];
    return s;
  }
}

class HexDec {
  constructor(raw, cap) {
    const rd = new Reader(raw);
    const L = rd.uv();
    this.ctl = new Reader(rd.take(L));
    this.rd = rd; // the literal stream follows the control stream
    this.clock = 0;
    this.f = new LRU(cap);
    this.byT = new Map();
  }
  litDec() {
    const rd = this.rd;
    const sh = rd.u8();
    const n = rd.uv();
    if (sh & 4) { // decimal literal (dec10)
      const v = bigFromBytes(rd.take(d10n(n)));
      return v.toString().padStart(n, "0");
    }
    let nib = toHex(rd.take((n + 1) >> 1)).slice(0, n);
    if (sh & 2) nib = `${nib.slice(0, 8)}-${nib.slice(8, 12)}-${nib.slice(12, 16)}-${nib.slice(16, 20)}-${nib.slice(20)}`;
    return sh & 1 ? nib.toUpperCase() : nib;
  }
  reset() {}
  kthRecent(r) { // the live use time with exactly r - 1 live times after it
    const f = this.f;
    let rem = f.pre(this.clock + 1) - r + 1;
    let pos = 0, step = 1 << (32 - Math.clz32(f.n));
    while (step) {
      const nx = pos + step;
      if (nx <= f.n && f.t[nx] < rem) { pos = nx; rem -= f.t[nx]; }
      step >>= 1;
    }
    return pos;
  }
  next() {
    const r = this.ctl.uv();
    let s;
    if (r) {
      const t = this.kthRecent(r);
      s = this.byT.get(t);
      if (s === undefined) throw new Error("fields: recency rank beyond the values seen");
      this.byT.delete(t);
      this.f.add(t, -1);
    } else {
      s = this.litDec();
    }
    this.clock++;
    this.byT.set(this.clock, s);
    this.f.add(this.clock, 1);
    return s;
  }
}

// ---- id (fields.py:289-333) -------------------------------------------------------------------------------------------
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const b62nCache = [];
function b62n(n) {
  let r = b62nCache[n];
  if (r === undefined) r = b62nCache[n] = (bitLength(62n ** BigInt(n) - 1n) >> 3) + 1;
  return r;
}

class IdDec extends HexDec {
  constructor(raw, cap) {
    super(raw, cap);
    this.pre = [];
  }
  litDec() {
    const rd = this.rd;
    const k = rd.uv();
    let pf;
    if (k) {
      pf = this.pre[k - 1];
      if (pf === undefined) throw new Error("fields: id: prefix index beyond the table");
    } else {
      pf = utf8.decode(rd.take(rd.uv()));
      this.pre.push(pf);
    }
    const n = rd.u8();
    let v = bigFromBytes(rd.take(b62n(n)));
    const out = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      out[i] = B62[Number(v % 62n)];
      v /= 62n;
    }
    return pf + out.join("");
  }
}

const DEC = { ts: (raw) => new TsDec(raw), hex: (raw, cap) => new HexDec(raw, cap), id: (raw, cap) => new IdDec(raw, cap) };

// ---- the dispatcher (fields.py:31-33, 478-499) ------------------------------------------------------------------------
/** a field payload: b"\x00" + raw bytes (compact archives) or an xz stream (version 2, first byte 0xFD) */
export function unxz(pay) {
  return pay.length > 0 && pay[0] === 0 ? pay.subarray(1) : xzDecode(pay);
}

/** the side blob as [{ kind, ph, raw, x }] in blob order; raw is the payload after `unxz` for the three field kinds and
 *  the payload as stored for xform kinds (x true) */
export function parseSide(side) {
  const rd = new Reader(side);
  const n = rd.uv();
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const kb = rd.u8();
    const kind = kindName(kb);
    if (kind === null) throw new Error(`fields: unknown kind byte ${kb}`);
    const ph = utf8.decode(rd.take(rd.uv()));
    const pay = rd.take(rd.uv());
    const x = kb >= CODE0;
    pieces.push({ kind, ph, raw: x ? pay : unxz(pay), x });
  }
  return pieces;
}

/**
 * Put the extracted fields back: `texts` (strings with placeholders) and the side blob to the original strings.
 * `opts.restoreXform(kind, texts, raw)` replaces the one imported from ./xforms.js (tests).
 * @param {string[]} texts
 * @param {Uint8Array} side
 * @returns {string[]}
 */
export function restoreFields(texts, side, opts = {}) {
  const pieces = parseSide(side);
  texts = Array.from(texts);
  for (let i = pieces.length - 1; i >= 0; i--) { // undo in reverse order of extraction
    const { kind, ph, raw, x } = pieces[i];
    if (x) {
      let fn = opts.restoreXform;
      if (fn === undefined) {
        if (xformsMod === null) {
          throw new Error(`fields: kind "${kind}" is restored by ./xforms.js, which did not load: ${xformsErr && xformsErr.message}`, { cause: xformsErr });
        }
        fn = xformsMod.restoreXform;
      }
      if (typeof fn !== "function") throw new Error(`fields: kind "${kind}": ./xforms.js exports no restoreXform`);
      texts = fn(kind, texts, raw);
      continue;
    }
    if (ph === "") throw new Error(`fields: kind "${kind}" has an empty placeholder`);
    const parts = texts.map((t) => t.split(ph));
    let cnt = 0;
    for (const sp of parts) cnt += sp.length - 1;
    const dec = DEC[kind](raw, cnt + 16);
    const out = [];
    for (const sp of parts) {
      dec.reset();
      let s = sp[0];
      for (let j = 1; j < sp.length; j++) s += dec.next() + sp[j];
      out.push(s);
    }
    texts = out;
  }
  return texts;
}
