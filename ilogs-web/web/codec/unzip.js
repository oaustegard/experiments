// An ilogs file to its bytes (DESIGN-2.md 2.1; unit U11): api.decompress (api.py:787-808, 912-925) and
// gb._decompress_archive (gb.py:652-741) with the model decode of web/codec/decode.js. Plain ES module: the engine is
// passed in (web/engine.js on a GPU, or test/codec/oracle.js), so the whole path also runs under Node.
//
//   const bytes = await unzip(fileBytes, { engine, detok, pairs, decode: { D, G, slots }, log, onProgress });
//   onProgress({ frame, events, total }) after each decode step of a model frame
//   engine: setVocab(present) -> { P, cols, inv, ok }, plus what decode.js asks (newRCache, step, query, ...)
//   detok:  buildDetokTable(tokenizer.json, tokenizer_config.json) (web/codec/detok.js)
//   pairs:  the model's pair dictionary, flat Int32Array [4096 * 2] (pairs/p4096_a1bg/pairs.npy); needed by archives
//           with a pair record
// Stages per model frame: identity checks; the packed vocabulary; splice markers; segments (cuts derived from the
// event counts and markers, or an explicit version-2 body); model decode; pair ids to tokens; copies spliced in;
// detokenize (strict UTF-8); typed fields restored; unhoist; UTF-8 or PUA bytes; length and CRC32.
import { parseFile, parseModelPayload, parseGB, checkFrame, readVarint, FormatError, MODE, WEIGHTS_SHA8, TOKENIZER_SHA8,
  SEGMENT_MAX, hex } from "./container.js";
import { lzma2Decode } from "./lzma2.js";
import { vocabFromRaw, eventMarkers, deriveSegments, expandPairs, expandCopies, offsets, PAIR_BASE } from "./tokens.js";
import { decodeSegments } from "./decode.js";
import { TABLES } from "./nmix.js";
import { detokenize } from "./detok.js";
import { restoreFields } from "./fields.js";
import { unhoist } from "./hoist.js";
import { unpua } from "./pua.js";

export const V_REAL = 151669;            // token ids of the model (the head's rows below the pairs)
export const N_PAIRS_MODEL = 4096;       // the int file's pair dictionary (MacEng.set_pairs: only this one is supported)

export class CoderMismatch extends Error {}
export class Unsupported extends Error {}

const enc = new TextEncoder();

async function sha8(i32) {
  const b = new Uint8Array(i32.buffer, i32.byteOffset, i32.byteLength);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", b)).subarray(0, 8));
}

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new (parts[0]?.constructor ?? Uint8Array)(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// a version-2 body stored whole (compact mode 1): vllm_coder.decompress_tokens_many for the default coder (hoist byte,
// frame2, no per-input copies) -> { nev, hoist, segs: [{ n, data, padding }] }
function parseBody(body, segment) {
  let p = 0;
  const v = () => { const [x, q] = readVarint(body, p, "coder body"); p = q; return x; };
  const nev = v();
  if (p >= body.length) throw new FormatError("truncated coder body");
  const hoist = body[p++];
  const r = v();
  const ns = r ? [] : null;
  if (r) for (let s = 0; s < r - 1; s += segment) ns.push(Math.min(segment, r - 1 - s));
  const segs = [];
  while (p < body.length) {
    if (ns && segs.length >= ns.length) throw new FormatError("trailing data");
    const n = ns ? ns[segs.length] : v();
    const bits = v(), nb = Math.floor(bits / 8);
    if (nb > body.length - p) throw new FormatError("truncated coder body");
    segs.push({ n, data: body.subarray(p, p + nb), padding: bits % 8 });
    p += nb;
  }
  return { nev, hoist, segs };
}

// one model frame's payload -> the frame's text (api._decode for MODEL and MODEL_PUA)
export async function decodeModelPayload(payload, ctx) {
  const { engine, log = () => {} } = ctx;
  const mp = parseModelPayload(payload);
  if (mp.weightsSha8 !== WEIGHTS_SHA8 || mp.tokenizerSha8 !== TOKENIZER_SHA8)
    throw new CoderMismatch(`this archive was written with weights ${mp.weightsSha8} / tokenizer ${mp.tokenizerSha8} (${mp.env}); ` +
      `this page has ilogs-gpu-v21.1's ${WEIGHTS_SHA8} / ${TOKENIZER_SHA8}`);
  const arch = parseGB(mp.gb);                      // one model-coded input: its segment count is what the block leaves
  const segment = arch.segment ?? SEGMENT_MAX;
  const C = arch.compact;
  if (C.inputs.length !== 1) throw new FormatError(`a model frame holds one input, this one ${C.inputs.length}`);

  // pairs (MacEng.set_pairs: the int file's own dictionary, rule "file") and the vocabulary (gb._set_mask, MacEng.engine)
  let pairs = null;
  if (C.pr) {
    if (C.pr.rule !== "file" || C.pr.n !== N_PAIRS_MODEL) throw new Unsupported(`pair dictionary of ${C.pr.n} pairs, rule ${C.pr.rule}: only the model's own is supported`);
    if (!ctx.pairs) throw new Error("this archive codes token pairs: the model's pair dictionary is needed");
    const model = ctx.pairs.subarray(0, 2 * C.pr.n);
    const want = C.pr.mode === 1 ? C.pr.sha8 : await sha8(C.pr.pairs);
    if (await sha8(model) !== want) throw new Unsupported("the archive's pair dictionary is not the model's");
    pairs = model;
  }
  const V = pairs ? PAIR_BASE + pairs.length / 2 : V_REAL;
  if (C.fl & 1 && !(C.fl & 8)) throw new Unsupported("a vocabulary mask without packing (no released coder writes it)");
  let present = null;                                 // null: every id below V and every pair (set_full_pack)
  if (C.fl & 8) present = vocabFromRaw(C.vraw, C.fl, V);
  else if (!pairs) { present = new Uint8Array(PAIR_BASE + N_PAIRS_MODEL); present.fill(1, 0, V_REAL); }
  const vocab = engine.setVocab(present);

  // markers, segments, model decode
  const mk = eventMarkers(C.copies, C.counts, C.marker, C.pr ? C.mkp : null);
  const x = C.inputs[0], mk0 = mk ? mk[0] : null;
  const jobs = [];
  let hoist = x.hoist, nev = x.nev;
  if (x.mode === 0) {
    const ds = deriveSegments([x.nev], mk ? [mk0] : null, segment);
    if (ds.length !== x.segments.length) throw new FormatError(`${x.segments.length} segment payloads for ${ds.length} segments`);
    ds.forEach((d, k) => jobs.push({ n: d.b - d.a, data: x.segments[k].payload, padding: x.segments[k].padding, mk: Array.from(d.markers) }));
  } else {
    const b = parseBody(x.body, segment);
    ({ hoist, nev } = b);
    let a = 0;
    for (const s of b.segs) {
      jobs.push({ ...s, mk: mk0 ? Array.from(mk0).filter((m) => m >= a && m < a + s.n).map((m) => m - a) : [] });
      a += s.n;
    }
    if (a !== nev) throw new FormatError("segment lengths do not add up to the event count");
  }
  const nm = arch.nmixTable != null ? { table: TABLES[arch.nmixTable], segment } : null;
  const st = {};
  const t0 = performance.now();
  log(`decode: ${jobs.length} segment(s), ${nev} events, ${mk0?.length ?? 0} markers, P = ${vocab.P}${nm ? ", n-gram mixture" : ""}, segment ${segment}`);
  const parts = await decodeSegments(engine, jobs, { vocab, nm, marker: C.marker ?? undefined, ...ctx.decode, stats: st, onDone: ctx.onSegment,
    onStep: ctx.onProgress && ((x) => ctx.onProgress({ frame: ctx.frame ?? 0, events: x.events, total: nev })) });
  log(`decode: ${st.steps} steps, ${st.rows} rows, ${st.accepted} drafts accepted, ${st.readbacks} readbacks, ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  // events -> tokens -> text (gb.py:723-741)
  let R = concat(parts.length ? parts : [new Int32Array(0)]);
  if (pairs) R = expandPairs(R, pairs);
  const total = C.counts.reduce((a, b) => a + b, 0);
  const G = expandCopies(R, C.copies, total);
  const offs = offsets(C.counts);
  let texts = [detokenize(ctx.detok, G.subarray(offs[0], offs[1]))];
  if (C.fside) texts = restoreFields(texts, C.fside);
  if (hoist === 1) texts = texts.map(unhoist);
  else if (hoist !== 0) throw new FormatError(`bad hoist flag ${hoist}`);
  return texts[0];
}

export async function unzip(fileBytes, ctx) {
  const { log = () => {} } = ctx;
  const f = parseFile(fileBytes);
  const out = [];
  for (let i = 0; i < f.frames.length; i++) {
    const fr = f.frames[i];
    let data;
    if (fr.mode === MODE.STORED) data = fr.payload;
    else if (fr.mode === MODE.LZMA2) {
      try { data = lzma2Decode(fr.payload, { outSize: fr.rawLen + 1 }); } catch (e) { throw new FormatError(`corrupted ilogs archive (xz frame: ${e.message})`); }
    } else {
      const text = await decodeModelPayload(fr.payload, { ...ctx, frame: i });
      data = fr.mode === MODE.MODEL_PUA ? unpua(text) : enc.encode(text);
    }
    checkFrame(fr, data);
    log(`frame ${i}: mode ${fr.mode}, ${fr.payload.length} B -> ${data.length} B`);
    out.push(data);
  }
  return out.length ? concat(out) : new Uint8Array(0);
}
