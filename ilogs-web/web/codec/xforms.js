// Restorers for the text transforms the default coder writes after the field kinds: lnum2 (kind byte 18), ncol (22), b64 (24).
// Port of ilogs/archive/xforms.py (restore, Lnum2Restorer), numcol.py (Restorer) and b64.py (Restorer); DESIGN-2.md 2.1 stage 7,
// 3 (BigInt for ncol's digit strings) and 3.2 (strings).
//
//   restoreXform(kind, texts, raw) -> string[]      mirrors xforms.restore(kind, texts, pay)
//
// `raw` is the field payload exactly as the side blob stores it (what fields.restore hands to xforms.restore): compact archives
// write 0x00 + the raw bytes, version-2 archives an xz stream (first byte 0xFD); fields._unxz tells them apart the same way.
// Plain ES module, no DOM. Strings are UTF-16; Python indexes code points, so the places where the reference counts characters
// (ncol's column key: the last 12 code points of the line, digit runs folded with \d) work on code points.
import { lzma2Decode, xzDecode } from "./lzma2.js";
// ncol's key folds digit runs with Python's \d (Unicode Nd of Python 3.12/3.13: Unicode 15.x) over a code point window; the
// browser's \p{Nd} follows whatever Unicode version it ships, so the fixed table of nd15.js decides.
import { isNd } from "./nd15.js";

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }); // Python's bytes.decode(): strict, keeps a BOM

function bad(msg) {
  return new Error("xforms: " + msg);
}

// Byte cursor over one stream; every read is bounds-checked (a short read in Python is an IndexError, in JS an undefined).
class Cur {
  constructor(b, p = 0, end = b.length) {
    this.b = b;
    this.p = p;
    this.end = end;
  }

  byte() {
    if (this.p >= this.end) throw bad("payload truncated");
    return this.b[this.p++];
  }

  take(n) {
    if (!Number.isSafeInteger(n) || n < 0 || this.p + n > this.end) throw bad("payload truncated");
    const s = this.b.subarray(this.p, this.p + n);
    this.p += n;
    return s;
  }

  // little-endian base-128 varint as a Number (every count, width and length in these payloads); `ruv` of the reference
  uv() {
    let x = 0;
    let m = 1;
    for (;;) {
      const c = this.byte();
      x += (c & 127) * m;
      if (c < 128) break;
      m *= 128;
    }
    if (!Number.isSafeInteger(x)) throw bad("varint beyond 2^53");
    return x;
  }

  // the same as a BigInt (ncol's delta stream: zigzag of a difference of digit strings)
  uvBig() {
    let x = 0n;
    let s = 0n;
    for (;;) {
      const c = this.byte();
      x |= BigInt(c & 127) << s;
      if (c < 128) return x;
      s += 7n;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------- lnum2

const SEPS2 = ["→", "\t", ":", "-"];

// xforms.py Lnum2Restorer: the line-number prefixes of runs of numbered lines, from five side streams.
class Lnum2Restorer {
  constructor(raw) {
    const c = new Cur(raw);
    const nf = c.uv();
    this.fmts = [];
    for (let i = 0; i < nf; i++) {
      const W = c.uv();
      const cls = c.byte();
      if (cls > 2) throw bad("lnum2: unknown separator class " + cls);
      this.fmts.push([W, cls]);
    }
    const L = [c.uv(), c.uv(), c.uv(), c.uv()];
    let p = c.p;
    const stream = (n) => {
      const s = new Cur(raw, p, p + n);
      if (p + n > raw.length) throw bad("payload truncated");
      p += n;
      return s;
    };
    this.n = stream(L[0]); // runs per text
    this.g = stream(L[1]); // per run: gap in lines from the previous run, first number
    this.k = stream(L[2]); // per run: length
    this.f = stream(L[3]); // per run: format index
    this.sep = new Cur(raw, p); // class 2 (grep): one byte per line, 0 ':' or 1 '-'
  }

  one(t) {
    const r = this.n.uv();
    if (!r) return t;
    const lines = t.split("\n");
    let prev = 0;
    for (let j = 0; j < r; j++) {
      const g = this.g.uv();
      const n0 = this.g.uv();
      const k = this.k.uv();
      const f = this.f.uv();
      const fm = this.fmts[f];
      if (!fm) throw bad("lnum2: format index " + f + " out of range");
      const [W, cls] = fm;
      const i = prev + g;
      if (i + k > lines.length) throw bad("lnum2: run beyond the text");
      for (let q = 0; q < k; q++) {
        let sep = SEPS2[cls];
        if (cls === 2) {
          const sb = this.sep.byte();
          if (sb > 1) throw bad("lnum2: bad separator byte " + sb);
          sep = SEPS2[2 + sb];
        }
        lines[i + q] = String(n0 + q).padStart(W, " ") + sep + lines[i + q];
      }
      prev = i + k;
    }
    return lines.join("\n");
  }
}

// ------------------------------------------------------------------------------------------------------------ b64

const B64 = new Uint8Array(64);
for (let i = 0; i < 64; i++) B64[i] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charCodeAt(i);

// base64.b64encode: standard alphabet, '=' padding
function b64encode(u) {
  const n = u.length;
  const out = new Uint8Array(Math.ceil(n / 3) * 4);
  let o = 0;
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = (u[i] << 16) | (u[i + 1] << 8) | u[i + 2];
    out[o++] = B64[v >> 18];
    out[o++] = B64[(v >> 12) & 63];
    out[o++] = B64[(v >> 6) & 63];
    out[o++] = B64[v & 63];
  }
  if (n - i === 1) {
    const v = u[i] << 16;
    out[o++] = B64[v >> 18];
    out[o++] = B64[(v >> 12) & 63];
    out[o++] = 61;
    out[o++] = 61;
  } else if (n - i === 2) {
    const v = (u[i] << 16) | (u[i + 1] << 8);
    out[o++] = B64[v >> 18];
    out[o++] = B64[(v >> 12) & 63];
    out[o++] = B64[(v >> 6) & 63];
    out[o++] = 61;
  }
  return utf8.decode(out);
}

// b64.py Restorer: runs of base64 whose decoded bytes sit in the payload, one placeholder character each.
class B64Restorer {
  constructor(raw) {
    if (raw[0] !== 0) throw bad("b64: unknown version " + raw[0]);
    const c = new Cur(raw, 1);
    this.ph = utf8.decode(c.take(c.uv()));
    if (this.ph === "") throw bad("b64: empty placeholder");
    const n = c.uv();
    this.lens = [];
    for (let i = 0; i < n; i++) {
      const x = c.uv();
      this.lens.push(3 * Math.floor(x / 4) - (x % 4)); // quads << 2 | padding
    }
    this.data = raw.subarray(c.p);
    this.p = 0;
    this.i = 0;
  }

  one(t) {
    if (!t.includes(this.ph)) return t;
    const sp = t.split(this.ph);
    const res = [sp[0]];
    for (let j = 1; j < sp.length; j++) {
      const n = this.lens[this.i++];
      if (n === undefined || this.p + n > this.data.length) throw bad("b64: more placeholders than runs");
      res.push(b64encode(this.data.subarray(this.p, this.p + n)), sp[j]);
      this.p += n;
    }
    return res.join("");
  }
}

// ----------------------------------------------------------------------------------------------------------- ncol

const CTX = 6; // numcol.py CTX: the key looks at 2 * CTX code points, keeps CTX of them folded

// the last n code points of s, as an array of code points (a lone surrogate counts as one, as in Python)
function tailCps(s, n) {
  const out = [];
  let i = s.length;
  while (i > 0 && out.length < n) {
    const lo = s.charCodeAt(i - 1);
    if (lo >= 0xdc00 && lo <= 0xdfff && i >= 2) {
      const hi = s.charCodeAt(i - 2);
      if (hi >= 0xd800 && hi <= 0xdbff) {
        out.push(((hi - 0xd800) << 10) + (lo - 0xdc00) + 0x10000);
        i -= 2;
        continue;
      }
    }
    out.push(lo);
    i -= 1;
  }
  return out.reverse();
}

function digitCp(c) {
  return c < 128 ? c >= 48 && c <= 57 : isNd(c);
}

// numcol._key(left, k): FOLD_RE.sub("#", left[-2*CTX:])[-CTX:] + chr(48 + min(k, 63)); `left` is the last <= 2*CTX code points
function colKey(left, k) {
  const folded = [];
  let inRun = false;
  for (const c of left) {
    if (digitCp(c)) {
      if (!inRun) folded.push(35); // "#"
      inRun = true;
    } else {
      folded.push(c);
      inRun = false;
    }
  }
  const keep = folded.length > CTX ? folded.slice(folded.length - CTX) : folded;
  return String.fromCodePoint(...keep, 48 + Math.min(k, 63));
}

// numcol._shape: (negative, integer digits, fraction digits) and the digit string of a literal
function shapeOf(s) {
  const neg = s[0] === "-";
  const b = neg ? s.slice(1) : s;
  const d = b.indexOf(".");
  const ip = d < 0 ? b : b.slice(0, d);
  const fp = d < 0 ? "" : b.slice(d + 1);
  return [[neg ? 1 : 0, ip.length, fp.length], ip + fp];
}

function fmtNum([neg, il, fl], digits) {
  return (neg ? "-" : "") + digits.slice(0, il) + (fl ? "." + digits.slice(il) : "");
}

function valueOf([neg], digits) {
  if (!/^[0-9]+$/.test(digits)) throw bad("ncol: not a digit string");
  const v = BigInt(digits);
  return neg ? -v : v;
}

// numcol._from_value: the digit string of v under the shape, or null when v does not fit it exactly
function fromValue([neg, il, fl], v) {
  if (v < 0n !== Boolean(neg) || (v === 0n && neg)) return null;
  const d = (v < 0n ? -v : v).toString().padStart(il + fl, "0");
  return d.length === il + fl ? d : null;
}

// gb_fields._LRU: Fenwick tree over use times, to rank by recency
class Fenwick {
  constructor(cap) {
    this.n = cap + 2;
    this.t = new Int32Array(this.n + 1);
  }

  add(i, d) {
    for (i += 1; i <= this.n; i += i & -i) this.t[i] += d;
  }

  pre(i) {
    let s = 0;
    for (; i > 0; i -= i & -i) s += this.t[i];
    return s;
  }
}

// numcol.py Restorer: high-precision decimal numbers from five LZMA2-coded side streams (op, shape, digits, delta, rank).
class NcolRestorer {
  constructor(raw) {
    const c = new Cur(raw);
    this.ph = utf8.decode(c.take(c.uv()));
    if (this.ph === "") throw bad("ncol: empty placeholder");
    c.uv(); // min_sig: the encoder's threshold, not needed to restore
    const st = [];
    for (let i = 0; i < 5; i++) st.push(lzma2Decode(c.take(c.uv())));
    this.op = st[0];
    this.po = 0;
    this.sh = new Cur(st[1]);
    this.dig = st[2];
    this.pd = 0;
    this.dl = new Cur(st[3]);
    this.rk = new Cur(st[4]);
    this.last = new Map(); // key -> [shape, digits]
    this.clock = 0;
    this.f = new Fenwick(this.op.length);
    this.byT = []; // use time -> the number's text (undefined once superseded)
    this.tOf = new Map(); // number's text -> its last use time
  }

  // the live use time with exactly r - 1 live times after it (gb_fields._HexDec's Fenwick descent)
  kthRecent(r) {
    const f = this.f;
    let rem = f.pre(this.clock + 1) - r + 1;
    let pos = 0;
    let step = 2 ** (32 - Math.clz32(f.n)); // 1 << n.bit_length()
    while (step) {
      const nx = pos + step;
      if (nx <= f.n && f.t[nx] < rem) {
        pos = nx;
        rem -= f.t[nx];
      }
      step = Math.floor(step / 2);
    }
    return pos;
  }

  number(key) {
    if (this.po >= this.op.length) throw bad("ncol: op stream exhausted");
    const o = this.op[this.po++];
    const prev = this.last.get(key);
    let sh;
    let dg;
    if (o === 0) {
      if (!prev) throw bad("ncol: repeat of a key never seen");
      [sh, dg] = prev;
    } else if (o === 4) {
      const s = this.byT[this.kthRecent(this.rk.uv() + 1)];
      if (s === undefined) throw bad("ncol: recent value out of range");
      [sh, dg] = shapeOf(s);
    } else if (o === 3) {
      if (!prev) throw bad("ncol: delta from a key never seen");
      const z = this.dl.uvBig();
      const d = (z & 1n) === 0n ? z >> 1n : -((z + 1n) >> 1n);
      sh = prev[0];
      dg = fromValue(sh, valueOf(sh, prev[1]) + d);
      if (dg === null) throw bad("ncol: delta does not fit the shape");
    } else if (o === 1 || o === 2) {
      if (o === 1) {
        if (!prev) throw bad("ncol: literal in a key's shape, but the key was never seen");
        sh = prev[0];
      } else {
        const b = this.sh.byte();
        const fl = this.sh.uv();
        let il = b & 127;
        if (il >= 127) il += this.sh.uv();
        sh = [b >> 7, il, fl];
      }
      const n = sh[1] + sh[2];
      if (this.pd + n > this.dig.length) throw bad("ncol: digit stream exhausted");
      dg = utf8.decode(this.dig.subarray(this.pd, this.pd + n));
      this.pd += n;
    } else {
      throw bad("ncol: unknown op " + o);
    }
    this.last.set(key, [sh, dg]);
    const s = fmtNum(sh, dg);
    const t0 = this.tOf.get(s);
    if (t0 !== undefined) {
      this.f.add(t0, -1);
      this.byT[t0] = undefined;
    }
    this.clock += 1;
    this.byT[this.clock] = s;
    this.tOf.set(s, this.clock);
    this.f.add(this.clock, 1);
    return s;
  }

  one(t) {
    const ph = this.ph;
    if (!t.includes(ph)) return t;
    const sp = t.split(ph);
    const res = [sp[0]];
    let k = 0; // numbers this line has taken so far
    let line = tailCps(sp[0].slice(sp[0].lastIndexOf("\n") + 1), 2 * CTX); // only the last 2 * CTX code points are ever read
    for (let j = 1; j < sp.length; j++) {
      const seg = sp[j];
      const s = this.number(colKey(line, k));
      res.push(s, seg);
      const nl = seg.lastIndexOf("\n");
      if (nl >= 0) {
        line = tailCps(seg.slice(nl + 1), 2 * CTX);
        k = 0;
      } else {
        line = line.concat(tailCps(s, 2 * CTX), tailCps(seg, 2 * CTX));
        if (line.length > 2 * CTX) line = line.slice(line.length - 2 * CTX);
        k += 1;
      }
    }
    return res.join("");
  }
}

// ------------------------------------------------------------------------------------------------------------ API

const RESTORERS = { lnum2: Lnum2Restorer, ncol: NcolRestorer, b64: B64Restorer };

// fields._unxz: b"\x00" + raw bytes (compact archives) or an xz stream (version 2)
function unpay(pay) {
  return pay.length > 0 && pay[0] === 0 ? pay.subarray(1) : xzDecode(pay);
}

export function restoreXform(kind, texts, raw) {
  if (!Object.hasOwn(RESTORERS, kind)) throw bad(`kind ${JSON.stringify(kind)} is not one of lnum2, ncol, b64`);
  const r = new RESTORERS[kind](unpay(raw));
  return texts.map((t) => r.one(t));
}
