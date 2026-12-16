// The zip side, whole (DESIGN-3.md 2.1, 2.2, 3.5, 6; unit A1): bytes in, an ILGZ file out.
//
//   const file = await zip(input, { engine, tok, pairs, lzma, hooks, env, verify, onProgress });
//
//   input     Uint8Array, at most 4 MiB (the page's scope: both size tiers; larger inputs throw, DESIGN-3 2.7)
//   engine    what encode.js drives (web/engine.js, or test/codec/oracle.js with teacher: true); unused on the paths that
//             never reach the model (empty input, too many invalid bytes, a text that fails the survive check)
//   tok       buildTokenizer(tokenizer.json, tokenizer_config.json): { encodeChecked, table }
//   pairs     the model's pair dictionary, flat Int32Array [4096 * 2] (pairs/p4096_a1bg/pairs.npy)
//   lzma      the LZMA2 encoder: { raw(data, [lc, lp, pb]) -> raw LZMA2 stream with its end marker, xz(data, preset) } (unit L1),
//             or just the raw function. Default: stored chunks (storedLzma2); `xz` then throws (zip.js itself never calls it:
//             the frame's mode 3 is raw LZMA2; xz() is the b64 probe's, F4's). raw must be synchronous (writeGB is).
//             With stored chunks the compact block is valid but larger than the reference's, and the frame-level `_xz`
//             never wins (stored chunks are longer than the data), so such a frame is STORED where the reference may give
//             LZMA2: valid, not identical.
//   hooks     { lnum2, ncol, b64 }: texts -> null | { texts, pay } (fieldsenc.js). lnum2 defaults to xformsenc's lnum2Hook.
//             A kind with no hook is skipped only when it provably extracts nothing (ncol: fewer than 256 candidate
//             decimals; b64: fewer than 4096 bytes in base64 runs, both bounds from numcol.py / b64.py); otherwise it
//             throws, so no silently different archive is written.With a real `lzma` the ncol and b64 hooks default to ncolHook and b64Hook.
//   env       the writer's environment text, ASCII (api.py:339-349); default "ilogs-web"
//   verify    true (default): the self-decode of 3.5 (milliseconds); false: none; async (file) => bytes: after the
//             self-decode, the caller's full decode (unzip.js on the engine), compared with the input
//   onProgress({ stage, ... })  stages "prep", "model" (step, rows, done, total), "code", "write", "verify"
//   forceMix  keep the n-gram mixture without the probe (how G7 was made; a test hook), schedule { slots, Z, K }
//
// Frame level, api.py:736-784 (one frame; coder id 1 only when the frame is a model frame, api.py:815-830):
//   empty -> _xz (STORED); valid UTF-8 -> MODEL (0); else PUA text -> MODEL_PUA (4), or _xz when more than 5% of the bytes
//   are invalid; tokenizer survive check fails -> _xz; payload = weights sha8, tokenizer sha8, varint(len env), env, 0, GB;
//   self-decode; below 64 KiB keep _xz when its payload is shorter; from 64 KiB the xz pick (sample veto, whole run).
import { ncolHook } from "./ncol.js";
import { b64Hook } from "./b64.js";
import { MODE, WEIGHTS_SHA8, TOKENIZER_SHA8, SEGMENT_MAX, FORMAT, encodeVarint, parseFile, parseModelPayload, parseGB,
  checkFrame, crc32 } from "./container.js";
import { puaWithCount, unpua } from "./pua.js";
import { hoistFlag, unhoist } from "./hoist.js";
import { extractFields, REFERENCE_KINDS } from "./fieldsenc.js";
import { lnum2Hook } from "./xformsenc.js";
import { dedupParse } from "./parse.js";
import { keepFrom, markers, vocabFromRaw, eventMarkers, deriveSegments, expandPairs, expandCopies, PAIR_BASE } from "./tokens.js";
import { zipPairs, pairLookup, pairRecordHead } from "./pairs.js";
import { zipRows, presentFor, vocabRaws } from "./zipside.js";
import { packVocab } from "./vocab.js";
import { encodePlain } from "./encode.js";
import { codeSegments } from "./code.js";
import { writeGB, storedLzma2 } from "./writegb.js";
import { RangeDecoder, bstar } from "./range.js";
import { detokenize } from "./detok.js";
import { restoreFields } from "./fields.js";

export const FRAME = 2 ** 30;                 // api.py:91: raw bytes per frame
export const SMALL = 64 << 10;                // api.py:92: below this keep the smaller of the model archive and LZMA2
export const MAX_PUA = 0.05;                  // api.py:93: more invalid bytes than this share -> LZMA2
export const XZ_SAMPLE = [16, 64 << 10];      // api.py:94: windows x bytes of the strided sample
export const XZ_COMMIT = 0.85;                // api.py:95
export const SCOPE_MAX = 4 << 20;             // the page's scope: the last size tier (versions.py size_tiers)
export const TIERS = [[1 << 20, 2048], [4 << 20, 8192]]; // [max text bytes, segment], inclusive (gb.py:282-288)
export const M_FAR = 48, M_NEAR = 128, HOIST_T = 64;
export const XZ_PROPS = [3, 0, 2];            // preset 9e (api.py:125): lc 3, lp 0, pb 2
export const DEFAULT_ENV = "ilogs-web";
const MARKER = 151669;
const N_PAIRS = 4096;

const utf8 = new TextEncoder();
const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** the tier's segment length for a text of `nbytes` UTF-8 bytes; throws above the last tier (out of scope) */
export function tierSegment(nbytes) {
  for (const [max, seg] of TIERS) if (nbytes <= max) return seg;
  throw new RangeError(`zip: a text of ${nbytes} bytes is above the page's 4 MiB limit (DESIGN-3.md 2.7: inputs above ` +
    "4 MiB have no size tier, the 16384 segment and the vocabulary rules of gb.py:236-254; not implemented)");
}

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const unhex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
const vb = (b) => concat([encodeVarint(b.length), b]);
const asciiReplace = (s) => Uint8Array.from([...s], (c) => (c.codePointAt(0) < 128 ? c.codePointAt(0) : 63)); // errors="replace"

// ---------------------------------------------------------------------------------------------------- hooks, lzma
function screenNcol(texts) { // numcol.py:100-110: n_take <= the number of FRAC_RE matches, and fewer than 256 is a no-op
  let n = 0;
  for (const t of texts) n += (t.match(/\.[0-9]{6,}/g) ?? []).length;
  if (n < 256) return null;
  throw new Error(`zip: ncol would look at ${n} decimal numbers here and no hooks.ncol was supplied (pass a real lzma encoder or hooks.ncol); ` +
    "refusing to write an archive that differs from the reference's");
}
function screenB64(texts) { // b64.py:75-100: runs of >= 64 base64 characters, at least 4096 decoded bytes in all
  let chars = 0;
  for (const t of texts) for (const m of t.matchAll(/[A-Za-z0-9+/]{64,}/g)) chars += m[0].length;
  if (Math.floor((chars * 3) / 4) < 4096) return null;
  throw new Error(`zip: b64 would look at ${chars} base64 characters here and no hooks.b64 was supplied (pass a real lzma encoder or hooks.b64); ` +
    "refusing to write an archive that differs from the reference's");
}

function normLzma(l) {
  if (l && typeof l !== "function" && typeof l.raw === "function" && typeof l.xz === "function" && !l.stub) {
    // the real encoder (L1, lzmaenc.js): props arrive as [lc, lp, pb] from the writer and the frame level, or as an object
    // from the hooks; smallDict everywhere gives the same bytes as the 64 MiB dictionary at 15 MB (DESIGN-3 1.3)
    return { real: true,
      raw: (d, p = {}) => l.raw(d, Array.isArray(p) ? { lc: p[0], lp: p[1], pb: p[2], smallDict: true } : { smallDict: true, ...p }),
      xz: (d, preset, o = {}) => l.xz(d, preset, { smallDict: true, ...o }) };
  }
  if (!l) return { raw: (d) => storedLzma2(d), xz() { throw new Error("zip: xz() needs the LZMA encoder (pass the real encoder from lzmaenc.js)"); }, stub: true };
  if (typeof l === "function") return { raw: l, xz() { throw new Error("zip: xz() was not supplied"); } };
  if (typeof l.raw !== "function") throw new TypeError("zip: lzma must be a function or { raw, xz }");
  return l;
}

// ---------------------------------------------------------------------------------------------------- frame level
// api._xz: raw LZMA2 when that is shorter than the data, else the data as they are
async function xzFrame(data, lz) {
  const p = data.length ? await lz.raw(data, XZ_PROPS) : new Uint8Array(0);
  return p.length < data.length ? { mode: MODE.LZMA2, payload: p } : { mode: MODE.STORED, payload: data };
}

// api._xz_sample: 16 windows of 64 KiB at evenly spaced offsets; null when the frame is no larger than the sample
function xzSample(data) {
  const [k, w] = XZ_SAMPLE, n = data.length;
  if (n <= k * w) return null;
  const out = new Uint8Array(k * w);
  for (let i = 0; i < k; i++) {
    const a = Math.floor((i * (n - w)) / (k - 1));
    out.set(data.subarray(a, a + w), i * w);
  }
  return out;
}

// api._xz_pick. The reference starts both runs before the model (api.py:669-695) and they overlap the GPU;
// here they run after it, which gives the same answer. (A later unit could start lz.raw in the LZMA worker earlier.)
async function xzPick(data, payload, lz) {
  const s = xzSample(data);
  if (s !== null) {
    const z = await lz.raw(s, XZ_PROPS);
    if (!z || z.length === 0 || s.length * payload.length < XZ_COMMIT * z.length * data.length) return null;
  }
  const x = await lz.raw(data, XZ_PROPS);
  if (!x || x.length >= payload.length) return null;
  return x.length < data.length ? { mode: MODE.LZMA2, payload: x } : { mode: MODE.STORED, payload: data };
}

// ---------------------------------------------------------------------------------------------------- archive level
// gb.compress_archive for one text: hoist, fields, tokenizer, dedup, markers, pairs, rows, model bounds, range coding, writer
async function buildArchive(text, ctx) {
  const { engine, tok, pairs, lz, hooks, forceMix, schedule, onProgress } = ctx;
  const segment = tierSegment(utf8.encode(text).length);       // gb.py:282-288, 337-359 (the tier also zeroes compact_max_bytes)
  onProgress?.({ stage: "prep" });
  const [hoisted, hflag] = hoistFlag(text, HOIST_T);
  const fx = extractFields([hoisted], { kinds: REFERENCE_KINDS, hooks: { lnum2: lnum2Hook, ncol: lz.real ? (t) => ncolHook(t, lz) : screenNcol,
    b64: lz.real ? (t) => b64Hook(t, lz) : screenB64, ...hooks } });
  const G0 = tok.encodeChecked(fx.text[0]);                    // throws "does not survive tokenization"
  const G = G0 instanceof Int32Array ? G0 : Int32Array.from(G0);
  const copies = dedupParse(G, { segment, mFar: M_FAR, mNear: M_NEAR });
  const offs = [0, G.length];
  const keep = keepFrom(copies, G.length);
  const kept = [];
  for (let t = 0; t < G.length; t++) if (keep[t]) kept.push(G[t]);
  const dict = pairs.subarray(0, 2 * N_PAIRS);
  const Z = zipPairs([Int32Array.from(kept)], dict, markers(keep, offs), ctx.lookup ??= pairLookup(dict));
  const R = zipRows(Z.events, Z.mk, segment);
  const present = presentFor(Z.events, { tier: true });
  const vocab = packVocab(present);
  const enc = await encodePlain(engine, R, { ...schedule, vocab: present,
    onStep: (s) => onProgress?.({ stage: "model", step: s.step, rows: s.rows, done: s.done, total: s.total }) });
  onProgress?.({ stage: "code" });
  const segs = R.segs.map((_, k) => ({ rows: R.ev.subarray(R.off[k], R.off[k + 1]), lo: enc.lo[k], hi: enc.hi[k] }));
  const cs = codeSegments(segs, { vocab, segment, forceMix });
  onProgress?.({ stage: "write" });
  const fl = 1 | 2 | 8 | 64 | (fx.side.length ? 128 : 0);      // gb.py:542
  const sync = (raw, props) => {
    const z = lz.raw(raw, props);
    if (typeof z?.then === "function") throw new Error("zip: lzma.raw must be synchronous for the compact block (writeGB is)");
    return z;
  };
  const gb = writeGB({
    fl, marker: MARKER, vocab: vocabRaws(present), pr: { head: await pairRecordHead(dict, "events", "file") },
    mkp: Array.from(Z.mkp ?? []), fside: fx.side, m_far: M_FAR, m_near: M_NEAR, copies,
    inputs: [{ count: G.length, nev: Z.events[0].length, hoist: hflag ? 1 : 0, segments: cs.segments }],
    segment, nmix: cs.nmixKept,
  }, { lzma: sync });
  const bounds = cs.nmixKept ? cs.mixedBounds : segs;          // what the model gave us, plain or mixed, per segment and row
  return { gb, rows: R, bounds, nmixKept: cs.nmixKept, present };
}

// ---------------------------------------------------------------------------------------------------- self-decode (3.5)
// Parses the finished file and re-derives everything the decoder derives (vocabulary, markers, cuts) from the parsed
// archive, not from the encoder's variables; range-decodes every segment against the bounds the model returned, then
// runs the decoder's CPU tail (pairs, copies, detokenize, fields, unhoist, unpua) and compares bytes and CRC.
function selfDecode(file, input, { pairs, tok, rows, bounds, nmixKept, present }) {
  const F = parseFile(file);
  if (F.frames.length !== 1 || F.coderId !== 1) throw new Error("self-decode: one model frame expected");
  const fr = F.frames[0];
  const mp = parseModelPayload(fr.payload);
  if (mp.weightsSha8 !== WEIGHTS_SHA8 || mp.tokenizerSha8 !== TOKENIZER_SHA8) throw new Error("self-decode: identity hashes");
  const arch = parseGB(mp.gb), C = arch.compact;
  if (!C || C.inputs.length !== 1 || C.inputs[0].mode !== 0) throw new Error("self-decode: not a one-input compact archive");
  const x = C.inputs[0], segment = arch.segment ?? SEGMENT_MAX;
  if ((arch.nmixTable != null) !== nmixKept) throw new Error("self-decode: the mixture wrapper disagrees with the choice");
  if (!C.pr || C.pr.n !== N_PAIRS || !(C.fl & 8)) throw new Error("self-decode: pair record or packed vocabulary missing");
  const dict = pairs.subarray(0, 2 * N_PAIRS);
  const pv = vocabFromRaw(C.vraw, C.fl, PAIR_BASE + N_PAIRS);
  if (pv.length !== present.length || pv.some((v, i) => v !== present[i])) throw new Error("self-decode: parsed vocabulary differs");
  const mk = eventMarkers(C.copies, C.counts, C.marker, C.mkp);
  const ds = deriveSegments([x.nev], mk ? [mk[0]] : null, segment);
  if (ds.length !== x.segments.length || ds.length !== rows.segs.length) throw new Error("self-decode: segment count differs");
  const events = new Int32Array(x.nev);
  let at = 0;
  ds.forEach((d, k) => {
    const a = rows.off[k], n = rows.off[k + 1] - a;
    if (n !== d.rows) throw new Error(`self-decode: segment ${k} has ${n} rows, the parsed archive derives ${d.rows}`);
    const dec = new RangeDecoder(x.segments[k].payload, x.segments[k].padding);
    const { lo, hi } = bounds[k];
    let mi = 0, e = 0;
    for (let r = 0; r < n; r++) {
      const v = rows.ev[a + r];
      const isMarker = mi < d.markers.length && d.markers[mi] === e;
      if ((v === MARKER) !== isMarker) throw new Error(`self-decode: segment ${k} row ${r}: marker placement differs`);
      if (isMarker) { mi++; continue; }
      const [w, pos] = dec.window(), b = bstar(w, pos);
      if (!(lo[r] <= b && b < hi[r])) throw new Error(`self-decode: segment ${k} row ${r}: code value outside the model's interval`);
      if (!dec.accept(lo[r], hi[r])) throw new Error(`self-decode: segment ${k} row ${r}: interval refused`);
      events[at++] = v; e++;
    }
  });
  if (at !== x.nev) throw new Error("self-decode: event count differs");
  const total = C.counts.reduce((p, q) => p + q, 0);
  const G = expandCopies(expandPairs(events, dict), C.copies, total);
  let texts = [detokenize(tok.table, G)];
  if (C.fside) texts = restoreFields(texts, C.fside);
  if (x.hoist === 1) texts = texts.map(unhoist);
  const out = fr.mode === MODE.MODEL_PUA ? unpua(texts[0]) : utf8.encode(texts[0]);
  checkFrame(fr, out);
  if (out.length !== input.length || out.some((v, i) => v !== input[i])) throw new Error("self-decode: bytes differ");
}

// ---------------------------------------------------------------------------------------------------- the frame
async function encodeFrame(data, ctx) {
  const { lz } = ctx;
  if (!data.length) return xzFrame(data, lz);
  let text, mode = MODE.MODEL;
  try {
    text = strict.decode(data);
  } catch {
    let nbad;
    [text, nbad] = puaWithCount(data);
    if (nbad > MAX_PUA * data.length) return xzFrame(data, lz);
    mode = MODE.MODEL_PUA;
  }
  for (const k of ["engine", "tok", "pairs"]) if (!ctx[k]) throw new TypeError(`zip: the model path needs opts.${k}`);
  let built;
  try {
    built = await buildArchive(text, ctx);
  } catch (e) {
    if (/does not survive tokenization/.test(e?.message ?? "")) return xzFrame(data, lz); // api.py:765-768
    throw e;
  }
  const env = asciiReplace(ctx.env);
  const payload = concat([unhex(WEIGHTS_SHA8), unhex(TOKENIZER_SHA8), vb(env), Uint8Array.of(0), built.gb]);
  if (ctx.verify) {
    ctx.onProgress?.({ stage: "verify" });
    const file = fileOf(data, { mode, payload });
    try {
      selfDecode(file, data, { pairs: ctx.pairs, tok: ctx.tok, ...built });
    } catch (e) {
      throw new Error("ilogs: the archive did not decode back to the input on this machine (engine fault); nothing was written: " + e.message, { cause: e });
    }
    if (typeof ctx.verify === "function") {
      const back = await ctx.verify(file);
      if (!back || back.length !== data.length || back.some((v, i) => v !== data[i]))
        throw new Error("ilogs: the full decode did not return the input (engine fault); nothing was written");
    }
  }
  if (data.length < SMALL) {
    const x = await xzFrame(data, lz);                      
    if (x.payload.length < payload.length) return x;
  } else {
    const x = await xzPick(data, payload, lz);
    if (x) return x;
  }
  return { mode, payload };
}

function fileOf(data, { mode, payload }) {
  const model = mode === MODE.MODEL || mode === MODE.MODEL_PUA;
  const c = crc32(data);
  return concat([Uint8Array.of(0x49, 0x4c, 0x47, 0x5a, FORMAT, model ? 1 : 0, mode), encodeVarint(data.length),
    Uint8Array.of(c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24), encodeVarint(payload.length), payload]);
}

export async function zip(input, opts = {}) {
  if (!(input instanceof Uint8Array)) throw new TypeError("zip: input must be a Uint8Array");
  if (input.length > FRAME) throw new RangeError("zip: more than one 1 GiB frame is not supported");
  if (input.length > SCOPE_MAX) tierSegment(input.length);     // throws the 4 MiB error
  const ctx = { engine: opts.engine, tok: opts.tok, pairs: opts.pairs, lz: normLzma(opts.lzma), hooks: opts.hooks ?? {},
    env: opts.env ?? DEFAULT_ENV, verify: opts.verify ?? true, onProgress: opts.onProgress, forceMix: !!opts.forceMix,
    schedule: opts.schedule ?? {} };
  return fileOf(input, await encodeFrame(input, ctx));
}
