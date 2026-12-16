// Zip-side transform of the b64 kind: archive/b64.py:45-104 (the decode side is ./xforms.js, kind byte 24). Long runs of standard
// base64 whose decoded bytes LZMA cannot shrink leave the texts, one placeholder character each; the payload holds the decoded
// bytes. Per archive, all or nothing.
//
//   b64Extract(texts, lz) -> { texts, raw, reason, probe }   raw: the reference's payload (b"" there, null here, when nothing is taken)
//   b64Hook(texts, lz)    -> null | { texts, pay }           pay: 0x00 + raw, as the compact layout stores it (fieldsenc.js
//                                                             writes it as is); b64Hook(texts, lz, { xz: true }): pay is
//                                                             lzma.compress(raw, preset=9|EXTREME), an xz stream, as
//                                                             fields.py:403-425 stores it (version-2 layout)
//
// lz is loadLzma()'s instance (lzmaenc.js); only lz.xz(data, preset, { smallDict }) is used: the preset-6 probe (only its length
// matters) and the 9e wrapper. smallDict gives the same bytes as the 64 MiB dictionary (lzmaenc.js, DESIGN-3 1.3) at 15 MB.
//
// Python str are code points, JS strings UTF-16. Every length the reference takes (the sampling total and windows) counts code
// points; the runs themselves are ASCII, so their offsets agree. `\w` of the lookarounds is Unicode alnum + "_" (str.isalnum:
// L* and N*).
import { EXTREME } from "./lzmaenc.js";

export const MIN_LEN = 64;
export const MIN_BYTES = 4096;
export const MAX_SAVE = 0.05;
const SAMPLE_MIN = 1 << 20, SAMPLE_WIN = 64, SAMPLE_LEN = 16384, SAMPLE_SHARE = 0.01;
const PROBE_MAX = 1 << 20;
export const PH = ["\x07", "\x06", "\x05", "\x04"];
const W = "\\p{L}\\p{N}_";
const RUN_SRC = `(?<![${W}+/=])[A-Za-z0-9+/]{${MIN_LEN},}={0,2}(?![${W}+/=])`;
const SURR = /[\ud800-\udfff]/;

const cpLen = (t) => { let n = t.length; if (SURR.test(t)) for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c >= 0xd800 && c < 0xdc00 && i + 1 < t.length) { const d = t.charCodeAt(i + 1); if (d >= 0xdc00 && d < 0xe000) { n--; i++; } } } return n; };

// base64 decode of a run, or null: length a multiple of 4, an upper-case letter, a lower-case letter and a digit, and
// decode-then-encode gives the same characters (canonical padding bits: the bits past the last byte are zero)
function ok(r) {
  if (r.length % 4 || !/[A-Z]/.test(r) || !/[a-z]/.test(r) || !/[0-9]/.test(r)) return null;
  let n = r.length;
  while (r.charCodeAt(n - 1) === 61) n--;
  if (r.length - n > 2) return null;
  const out = new Uint8Array(Math.floor(n * 6 / 8));
  let acc = 0, bits = 0, o = 0;
  for (let i = 0; i < n; i++) {
    const c = r.charCodeAt(i);
    const v = c >= 65 && c <= 90 ? c - 65 : c >= 97 && c <= 122 ? c - 71 : c >= 48 && c <= 57 ? c + 4 : c === 43 ? 62 : 63;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; acc &= (1 << bits) - 1; }
  }
  return acc === 0 ? out : null; // leftover bits are the padding bits: canonical when zero
}

// _sampled: a full scan for a small archive, else SAMPLE_WIN windows of SAMPLE_LEN characters evenly spaced over it
function sampled(texts) {
  const lens = texts.map(cpLen);
  const tot = lens.reduce((s, n) => s + n, 0);
  if (tot <= SAMPLE_MIN) return true;
  const re = new RegExp(RUN_SRC, "gu");
  let hit = 0, seen = 0, pos = 0;
  const step = tot / SAMPLE_WIN;
  texts.forEach((t, k) => {
    const n = lens[k];
    const cps = n === t.length ? null : Array.from(t);
    for (let i = 0; i < SAMPLE_WIN; i++) {
      const off = Math.trunc(i * step) - pos;
      if (off < 0 || off >= n) continue;
      const w = cps ? cps.slice(off, off + SAMPLE_LEN).join("") : t.slice(off, off + SAMPLE_LEN);
      seen += cpLen(w);
      re.lastIndex = 0;
      for (const m of w.matchAll(re)) if (ok(m[0]) !== null) hit += m[0].length;
    }
    pos += n;
  });
  return seen > 0 && hit >= SAMPLE_SHARE * seen;
}

function uv(x, out) {
  while (x >= 0x80) { out.push((x % 0x80) | 0x80); x = Math.floor(x / 0x80); }
  out.push(x);
}

export function b64Extract(texts, lz) {
  texts = Array.from(texts);
  const none = (reason, probe = null) => ({ texts, raw: null, reason, probe });
  const ph = PH.find((c) => !texts.some((t) => t.includes(c)));
  if (ph === undefined) return none("no_ph");
  if (!sampled(texts)) return none("not_sampled");
  const re = new RegExp(RUN_SRC, "gu");
  const spans = [];
  let total = 0;
  for (const t of texts) {
    const sp = [];
    for (const m of t.matchAll(re)) {
      const b = ok(m[0]);
      if (b !== null) { sp.push({ s: m.index, e: m.index + m[0].length, b }); total += b.length; }
    }
    spans.push(sp);
  }
  if (total < MIN_BYTES) return none("small");
  const data = new Uint8Array(total);
  let p = 0;
  for (const sp of spans) for (const { b } of sp) { data.set(b, p); p += b.length; }
  const probe = data.subarray(0, PROBE_MAX);
  const out = lz.xz(probe, 6, { smallDict: true }).length;
  const pr = { n: probe.length, out };
  if (out < (1 - MAX_SAVE) * probe.length) return none("compressible", pr);
  const head = [0];
  const e = Array.from(new TextEncoder().encode(ph));
  uv(e.length, head); head.push(...e);
  uv(spans.reduce((s, sp) => s + sp.length, 0), head);
  const outTexts = texts.map((t, i) => {
    const parts = [];
    let a = 0;
    for (const { s, e: end } of spans[i]) {
      const pad = t[end - 1] === "=" ? (t[end - 2] === "=" ? 2 : 1) : 0;
      uv(((end - s) / 4 | 0) << 2 | pad, head);
      parts.push(t.slice(a, s), ph);
      a = end;
    }
    parts.push(t.slice(a));
    return parts.join("");
  });
  const raw = new Uint8Array(head.length + data.length);
  raw.set(head); raw.set(data, head.length);
  return { texts: outTexts, raw, reason: "taken", probe: pr };
}

/** the fieldsenc hook. Default pay: 0x00 + raw, how the compact layout stores an xform payload (G2, G7; the compact writer
 *  compresses the whole side blob). { xz: true }: lzma.compress(raw, preset=9|EXTREME), the xz stream fields.extract stores
 *  (version-2 layout, G5; fields.py:418). */
export function b64Hook(texts, lz, { xz = false } = {}) {
  const r = b64Extract(texts, lz);
  if (!r.raw) return null;
  if (xz) return { texts: r.texts, pay: lz.xz(r.raw, (9 | EXTREME) >>> 0, { smallDict: true }) };
  const pay = new Uint8Array(r.raw.length + 1);
  pay.set(r.raw, 1);
  return { texts: r.texts, pay };
}
