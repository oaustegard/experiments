// A1: web/codec/zip.js, the whole zip side, on the teacher-forced oracle engine. Run: node --test test/codec/zip.test.mjs
// (1) every compact golden: with an lzma stub that answers each raw block with the golden's own compressed bytes, and hooks
//     that replay the goldens' b64 payload (F4 is not here yet), our file equals file.ilog with the env text masked; with the
//     default stored chunks the file decodes to the input on the oracle engine (unzip.js);
// (2) G5 (version 2, made with fmt=0 and no size tiers): out of reach by design, see its test;
// (3) edge inputs and the frame the reference rules give, derived from api.py:736-784 and stated at each test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseNpy } from "../../web/codec/npy.js";
import { buildTokenizer } from "../../web/codec/tokenize.js";
import { parseFile, parseModelPayload, parseGB, encodeVarint, readVarint, crc32, MODE } from "../../web/codec/container.js";
import { parseSide } from "../../web/codec/fields.js";
import { lzma2Decode } from "../../web/codec/lzma2.js";
import { detokenize } from "../../web/codec/detok.js";
import { unzip } from "../../web/codec/unzip.js";
import { storedLzma2 } from "../../web/codec/writegb.js";
import { packVocab } from "../../web/codec/vocab.js";
import { zip, tierSegment, SMALL, SCOPE_MAX, TIERS } from "../../web/codec/zip.js";
import { OracleEngine, goldenSegments, codedSegments } from "./oracle.js";

const ROOT = new URL("../../", import.meta.url), GOLD = new URL("test/golden-arch/", ROOT);
const tokJ = new URL("model/tokenizer.json", ROOT), tokC = new URL("model/tokenizer_config.json", ROOT);
const pairsF = new URL("model/pairs/p4096_a1bg/pairs.npy", ROOT);
const have = fs.existsSync(tokJ) && fs.existsSync(tokC) && fs.existsSync(pairsF);
const why = have ? false : "model/ tokenizer files or pairs.npy missing";
const NPY = ["zip_ev", "zip_off", "zip_plo", "zip_phi", "zip_mlo", "zip_mhi", "zip_d", "zip_L"];
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const npy = (f) => parseNpy(u8(fs.readFileSync(f))).data;
const tok = have ? buildTokenizer(JSON.parse(fs.readFileSync(tokJ, "utf8")), JSON.parse(fs.readFileSync(tokC, "utf8"))) : null;
const pairs = have ? Int32Array.from(npy(pairsF), Number) : null;
const cat = (...p) => new Uint8Array(Buffer.concat(p.map((x) => Buffer.from(x))));
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const ENV = "ilogs-web zip.test";

// ---- the golden's compressed block, as writegb.test.mjs finds it
function blockOf(gb) {
  let p = 4;
  if (gb[p] === 7) { p++; p = readVarint(gb, p)[1]; }
  const ver = gb[p++];
  assert.ok(ver === 5 || ver === 6);
  p += 8;
  const fl = gb[p++];
  if (ver === 6) p = readVarint(gb, p)[1];
  if (fl & 2) p = readVarint(gb, p)[1];
  if (fl & 64) {
    const mode = gb[p]; p += 3;
    if (mode === 1) { p += 8; p = readVarint(gb, p)[1]; } else p = readVarint(gb, p)[1];
  }
  for (let i = 0; i < 3; i++) p = readVarint(gb, p)[1];
  const [L, q] = readVarint(gb, p);
  return gb.subarray(q, q + L);
}
// raw block -> the golden's compressed block; anything else (the frame-level _xz of the whole input): stored chunks and one
// byte more, longer than the data, as LZMA2 of data this size is not shorter than the model's archive here
function stubFor(gb) {
  const z = blockOf(gb), raw = lzma2Decode(z);
  const known = new Map([[Buffer.from(raw).toString("hex"), z]]);
  return (r) => known.get(Buffer.from(r).toString("hex")) ?? cat(storedLzma2(r), new Uint8Array(1));
}

// the file with its env text replaced by "X", so two files that differ in the env text only compare equal
function maskEnv(file) {
  const F = parseFile(file), out = [file.subarray(0, 6)];
  for (const f of F.frames) {
    let payload = f.payload;
    if (f.mode === MODE.MODEL || f.mode === MODE.MODEL_PUA) {
      const mp = parseModelPayload(f.payload);
      payload = cat(f.payload.subarray(0, 16), encodeVarint(1), Buffer.from("X"), [0], mp.gb);
    }
    out.push(cat([f.mode], encodeVarint(f.rawLen), [f.crc & 255, (f.crc >>> 8) & 255, (f.crc >>> 16) & 255, f.crc >>> 24], encodeVarint(payload.length), payload));
  }
  return cat(...out);
}

// the oracle of a golden: teacher-forced for zip, decode-mode for unzip
function segsOf(dir, gb) {
  const g = {};
  for (const k of NPY) g[k] = Array.from(npy(new URL(`${k}.npy`, dir)), Number);
  return goldenSegments(g, codedSegments(parseGB(gb))).osegs;
}
// a golden's b64 payload replayed as the b64 hook: the texts after every field are the detokenized dec_tokens
function replayB64(dir, gb) {
  const C = parseGB(gb).compact, piece = parseSide(C.fside).find((p) => p.kind === "b64");
  if (!piece) return {};
  const ids = Int32Array.from(npy(new URL("dec_tokens.npy", dir)), Number);
  return { b64: () => ({ texts: [detokenize(tok.table, ids)], pay: piece.raw }) };
}

const goldens = fs.readdirSync(GOLD).filter((d) => /^G\d+$/.test(d) && fs.existsSync(new URL(`${d}/file.ilog`, GOLD))).sort();
const inputOf = (dir) => new Uint8Array(fs.readFileSync(new URL(fs.existsSync(new URL("input.bin", dir)) ? "input.bin" : "text.txt", dir)));

for (const name of goldens) {
  const dir = new URL(`${name}/`, GOLD);
  const gb = new Uint8Array(fs.readFileSync(new URL("archive.gb", dir)));
  const want = new Uint8Array(fs.readFileSync(new URL("file.ilog", dir)));
  if (parseGB(gb).layout !== "compact") continue;           // G5, below
  const input = inputOf(dir);
  const opts = (extra = {}) => ({ engine: new OracleEngine({ segs: segsOf(dir, gb), teacher: true }), tok, pairs, env: ENV,
    hooks: replayB64(dir, gb), forceMix: name === "G7", ...extra }); // G7: made with the mixture forced on

  test(`${name}: our file equals file.ilog with the env text masked (golden LZMA2 blocks)`, { skip: why }, async () => {
    const o = opts({ lzma: stubFor(gb) });
    const got = await zip(input, o);
    o.engine.assertAllFed();
    assert.equal(o.engine.live, 0);
    assert.ok(same(maskEnv(got), maskEnv(want)), "files differ outside the env text");
    assert.equal(parseModelPayload(parseFile(got).frames[0].payload).env, ENV);
    // and the archive itself is the golden's
    assert.ok(same(parseModelPayload(parseFile(got).frames[0].payload).gb, gb), "archive.gb differs");
  });

  test(`${name}: with stored chunks unzip(zip(input)) returns the input on the oracle engine`, { skip: why }, async () => {
    const got = await zip(input, opts());
    const detok = tok.table;
    const back = await unzip(got, { engine: new OracleEngine({ segs: segsOf(dir, gb) }), detok, pairs, decode: { D: 3, G: 2 } });
    assert.ok(same(back, input), "bytes differ");
  });
}

// G5: the same text as G2 (22,782 bytes) coded with fmt=0 and no size tiers: the version-2 layout. Our zip has the size tiers on
// for every input up to 4 MiB, and a tier forces the compact layout whatever compact_max_bytes says (gb.py:347 sets it to 0),
// so in scope there is no case where the 32 MiB rule picks version 2; those inputs (32 MiB and up) are above the 4 MiB limit
// and throw. The G5 text through our zip gives G2's archive (the same text, the same tier), not G5's.
test("G5: version 2 is not written; the text gets G2's compact tier archive; 32 MiB rule is out of scope (throws)", { skip: why }, async () => {
  const d5 = new URL("G5/", GOLD), d2 = new URL("G2/", GOLD);
  if (!fs.existsSync(d5)) return;
  const gb5 = new Uint8Array(fs.readFileSync(new URL("archive.gb", d5))), gb2 = new Uint8Array(fs.readFileSync(new URL("archive.gb", d2)));
  assert.equal(parseGB(gb5).layout, "v2");
  const input = new Uint8Array(fs.readFileSync(new URL("text.txt", d5)));
  assert.ok(same(input, fs.readFileSync(new URL("text.txt", d2))), "G5 and G2 share the text");
  const got = await zip(input, { engine: new OracleEngine({ segs: segsOf(d2, gb2), teacher: true }), tok, pairs, env: ENV,
    lzma: stubFor(gb2), hooks: replayB64(d2, gb2) });
  const mine = parseModelPayload(parseFile(got).frames[0].payload).gb;
  assert.equal(parseGB(mine).layout, "compact");
  assert.ok(same(mine, gb2));
  await assert.rejects(zip(new Uint8Array(32 << 20), {}), /4 MiB/);
});

// ---- tiers (versions.py size_tiers, gb.py:282-288: by the text's UTF-8 bytes, inclusive)
test("tiers: 1 MiB is tier 1 (segment 2048), one byte more tier 2 (8192), 4 MiB tier 2, one byte more throws", () => {
  assert.equal(tierSegment(0), 2048);
  assert.equal(tierSegment(TIERS[0][0]), 2048);
  assert.equal(tierSegment(TIERS[0][0] + 1), 8192);
  assert.equal(tierSegment(SCOPE_MAX), 8192);
  assert.throws(() => tierSegment(SCOPE_MAX + 1), /4 MiB/);
});
test("an input above 4 MiB throws before anything runs", async () => {
  await assert.rejects(zip(new Uint8Array(SCOPE_MAX + 1)), /4 MiB/);
  await assert.rejects(zip("not bytes"), TypeError);
});

// ---- edge inputs. A flat engine stands in for the model: every column c has the weight floor 2 of the real head and the
// target takes all the rest, [2c, 2c + 2 + E) with E = 2^30 - 2P, so any text gets a valid archive of almost no bits.
class FlatEngine {
  constructor() { this.maxRows = 4096; this.calls = 0; }
  setVocab(present) { this.vocab = packVocab(present); return this.vocab; }
  newRCache() { return {}; }
  freeRCache() {}
  newHeadState() { return {}; }
  freeHeadState() {}
  resetSlots() {}
  step(c, rows, { q }) {
    this.calls++;
    if (!q) return Promise.resolve(null);
    const { key } = q[0], r = new Int32Array(key.length * 3), E = 2 ** 30 - 2 * this.vocab.P;
    key.forEach((k, i) => { const col = this.vocab.inv[k]; r[3 * i] = k; r[3 * i + 1] = 2 * col; r[3 * i + 2] = 2 * col + 2 + E; });
    return Promise.resolve([r]);
  }
}
class NoEngine { constructor() { this.calls = 0; } setVocab() { this.calls++; throw new Error("the model must not run"); } }
const frameOf = (file) => { const F = parseFile(file); return { coderId: F.coderId, frame: F.frames[0], n: F.frames.length }; };
const ascii = (s) => Uint8Array.from(Buffer.from(s));

test("empty input: _xz of nothing is STORED with an empty payload, coder id 0, the model never runs (api.py:738-739)", async () => {
  const e = new NoEngine();
  const f = await zip(new Uint8Array(0), { engine: e });
  assert.deepEqual(Array.from(f), [0x49, 0x4c, 0x47, 0x5a, 4, 0, MODE.STORED, 0, 0, 0, 0, 0, 0]);
  assert.equal(e.calls, 0);
  const { frame } = frameOf(f);
  assert.equal(frame.rawLen, 0);
});

test("1 invalid byte: more than 5% invalid -> _xz, no model; LZMA2 of 1 byte is longer, so STORED (api.py:742-747, 663-666)", async () => {
  const e = new NoEngine();
  const f = await zip(Uint8Array.of(0xff), { engine: e });
  const { coderId, frame } = frameOf(f);
  assert.equal(coderId, 0);
  assert.equal(frame.mode, MODE.STORED);
  assert.deepEqual(Array.from(frame.payload), [0xff]);
  assert.equal(frame.crc, crc32(Uint8Array.of(0xff)));
  assert.equal(e.calls, 0);
});

test("1 valid byte: the model runs and verifies, then _xz wins below 64 KiB: STORED (1 byte < any model payload), coder id 0", { skip: why }, async () => {
  const e = new FlatEngine();
  const f = await zip(ascii("a"), { engine: e, tok, pairs });
  const { coderId, frame } = frameOf(f);
  assert.ok(e.calls > 0, "the reference codes before it compares (api.py:769-779)");
  assert.equal(coderId, 0);
  assert.equal(frame.mode, MODE.STORED);
  assert.deepEqual(Array.from(frame.payload), [97]);
});

test("6% invalid bytes (120 of 2000, more than 5%) -> _xz, no model: STORED with stored chunks", async () => {
  const d = new Uint8Array(2000).fill(0x61);
  for (let i = 0; i < 120; i++) d[i * 16] = 0xff;
  const e = new NoEngine();
  const f = await zip(d, { engine: e });
  const { coderId, frame } = frameOf(f);
  assert.equal(coderId, 0);
  assert.equal(frame.mode, MODE.STORED);
  assert.ok(same(frame.payload, d));
  assert.equal(e.calls, 0);
});

test("exactly 5% invalid (100 of 2000) is not more than 5%: the model runs on the PUA text, mode 4, coder id 1", { skip: why }, async () => {
  const d = new Uint8Array(2000).fill(0x61);
  for (let i = 0; i < 100; i++) d[i * 20] = 0xff;
  const e = new FlatEngine();
  let verified = false;
  const f = await zip(d, { engine: e, tok, pairs, verify: async (file) => { verified = true; assert.equal(frameOf(file).frame.mode, MODE.MODEL_PUA); return d; } });
  assert.ok(e.calls > 0, "the model ran");
  assert.ok(verified, "a function verify gets the file");
  assert.equal(frameOf(f).coderId, 1);
  assert.equal(frameOf(f).frame.mode, MODE.MODEL_PUA, "the model payload is shorter than the 2000 bytes _xz would keep");
});

test("a text failing the survive check -> _xz(data) (api.py:765-768); another tokenizer error is not swallowed", { skip: why }, async () => {
  const e = new NoEngine();
  // the byte-level BPE is lossless, so no natural text fails (20,000 fuzz strings did not); the reference fails when the HF
  // tokenizer's ids do not detokenize to the text, and zip.js keys on the message the tokenizer raises
  const bad = { ...tok, encodeChecked() { throw new Error("tokenize: text does not survive tokenization"); } };
  const d = ascii("some perfectly ordinary text\n".repeat(20));
  const f = await zip(d, { engine: e, tok: bad, pairs });
  const { coderId, frame } = frameOf(f);
  assert.equal(coderId, 0);
  assert.equal(frame.mode, MODE.STORED);
  assert.ok(same(frame.payload, d));
  const other = { ...tok, encodeChecked() { throw new Error("tokenize: something else"); } };
  await assert.rejects(zip(d, { engine: e, tok: other, pairs }), /something else/);
});

// ---- the xz rules with a stand-in LZMA2 encoder that gives the frame-level input (the same object) an output of a length we
// choose and stores every other raw block (the compact block must stay a valid stream); only the frame is checked, not its bytes
const lzFor = (data, n) => (d) => (d === data ? new Uint8Array(n) : storedLzma2(d));
const lines = (n, f) => ascii(Array.from({ length: n }, (_, i) => f(i)).join(""));

test("below 64 KiB: _xz is kept when its payload is shorter than the model's, else the model frame (api.py:776-779)", { skip: why }, async () => {
  const e = new FlatEngine();
  const text = lines(55, (i) => `the quick brown fox jumps over the lazy dog ${i * 7919 % 1000}\n`);
  assert.ok(text.length < SMALL);
  const plain = await zip(text, { engine: e, tok, pairs, lzma: lzFor(text, 1e6) });          // _xz = the data, STORED
  const model = frameOf(plain);
  assert.equal(model.frame.mode, MODE.MODEL);
  const P = model.frame.payload.length;
  assert.ok(P < text.length, `model payload ${P} B against ${text.length} B of text`);
  let f = await zip(text, { engine: e, tok, pairs, lzma: lzFor(text, P - 1) });             // shorter than the payload: LZMA2 frame
  assert.equal(frameOf(f).frame.mode, MODE.LZMA2);
  assert.equal(frameOf(f).coderId, 0);
  assert.equal(frameOf(f).frame.payload.length, P - 1);
  f = await zip(text, { engine: e, tok, pairs, lzma: lzFor(text, P) });                     // a tie keeps the model (len < len)
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
});

test("at 64 KiB and above, up to 1 MiB: the whole-input run only (no sample); shorter than the model payload wins", { skip: why }, async () => {
  const e = new FlatEngine();
  let x = 1;
  const big = lines(4000, () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return `req ${x % 100000} ok ${x % 977} from the gateway\n`; });
  assert.ok(big.length >= SMALL && big.length <= (1 << 20), String(big.length));
  const seen = [];
  const lz = (d) => { seen.push(d.length); return d === big ? new Uint8Array(50) : storedLzma2(d); };
  const f = await zip(big, { engine: e, tok, pairs, lzma: lz, verify: false });
  assert.equal(frameOf(f).frame.mode, MODE.LZMA2);
  assert.equal(frameOf(f).frame.payload.length, 50);
  assert.ok(seen.includes(big.length) && !seen.includes(16 * 65536), "no sample for a frame of at most 1 MiB");
  const m = await zip(big, { engine: e, tok, pairs, lzma: lzFor(big, 1e6), verify: false }); // no shorter: the model frame
  assert.equal(frameOf(m).frame.mode, MODE.MODEL);
});

test("above 1 MiB: tier 2 (segment 8192); the sample veto (sample xz ratio < 0.85 x the model's) skips the whole run", { skip: why }, async () => {
  const e = new FlatEngine();
  let x = 7;
  const big = lines(52000, () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return `id ${x} v ${x % 91} gateway\n`; });
  assert.ok(big.length > (1 << 20), String(big.length));
  const sizes = [];
  // a sample that does not compress (as long as itself) against a model payload far below the data: s * P < 0.85 * z * n
  const lz = (d) => { sizes.push(d.length); return d.length === 16 * 65536 && d !== big ? new Uint8Array(d.length) : d === big ? new Uint8Array(1) : storedLzma2(d); };
  const f = await zip(big, { engine: e, tok, pairs, lzma: lz, verify: false });
  assert.equal(frameOf(f).coderId, 1);
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
  assert.ok(sizes.includes(16 * 65536), "the sample was compressed");
  assert.ok(!sizes.includes(big.length), "the whole-input run was never asked for");
  assert.equal(parseGB(parseModelPayload(frameOf(f).frame.payload).gb).segment, 8192);
  // the sample passes (xz ratio as good as the model's or better): then the whole run is asked for, and its 1 byte wins
  sizes.length = 0;
  const lz2 = (d) => { sizes.push(d.length); return d === big ? new Uint8Array(1) : d.length === 16 * 65536 ? new Uint8Array(1) : storedLzma2(d); };
  const g = await zip(big, { engine: e, tok, pairs, lzma: lz2, verify: false });
  assert.equal(frameOf(g).frame.mode, MODE.LZMA2);
  assert.ok(sizes.includes(big.length));
});

// ---- hooks and the self-decode
const listing = (n) => lines(n, (i) => `${String(i + 1).padStart(6)}\tline number ${i * 31 % 97} of the listing, with some more words\n`);

test("a numbered listing is lnum2-extracted by the default hook and round trips through the self-decode", { skip: why }, async () => {
  const e = new FlatEngine();
  const text = listing(400);
  const f = await zip(text, { engine: e, tok, pairs, lzma: lzFor(text, 1e6) });
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
  const kinds = parseSide(parseGB(parseModelPayload(frameOf(f).frame.payload).gb).compact.fside).map((p) => p.kind);
  assert.ok(kinds.includes("lnum2"), kinds.join());
});

test("a hook whose payload does not restore its text fails the self-decode; verify: false writes it", { skip: why }, async () => {
  const e = new FlatEngine();
  const text = listing(400);
  const { lnum2Hook } = await import("../../web/codec/xformsenc.js");
  const broken = (texts) => { const r = lnum2Hook(texts); r.pay = r.pay.slice(); r.pay[r.pay.length - 1] ^= 1; return r; };
  const lzma = lzFor(text, 1e6);
  await assert.rejects(zip(text, { engine: e, tok, pairs, lzma, hooks: { lnum2: broken } }), /did not decode back/);
  const f = await zip(text, { engine: e, tok, pairs, lzma, hooks: { lnum2: broken }, verify: false });
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
});

test("ncol and b64 without a hook: skipped when they provably extract nothing, otherwise an error naming the unit", { skip: why }, async () => {
  const e = new FlatEngine();
  const fl = (i) => (i * 0.123456789012345 + 100.123456789012).toFixed(13);
  const floats = lines(300, (i) => `v=${fl(i)}\n`);
  await assert.rejects(zip(floats, { engine: e, tok, pairs, lzma: lzFor(floats, 1e6) }), /ncol would look at/);
  const b64 = ascii(("A1b2".repeat(1500) + "\n").repeat(2));            // 12,000 base64 characters in two runs
  await assert.rejects(zip(b64, { engine: e, tok, pairs, lzma: lzFor(b64, 1e6) }), /b64 would look at/);
  // fewer than 256 candidates and fewer than 4096 base64 bytes: nothing to extract, no hook needed
  const few = lines(100, (i) => `v=${fl(i)}${i < 30 ? " " + "Zz9+".repeat(20) : ""} the rest of the line\n`);
  const f = await zip(few, { engine: e, tok, pairs, lzma: lzFor(few, 1e6) });
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
  // a supplied hook is used: this one declares nothing extracted
  const f2 = await zip(floats, { engine: e, tok, pairs, lzma: lzFor(floats, 1e6), hooks: { ncol: () => null } });
  assert.equal(frameOf(f2).frame.mode, MODE.MODEL);
});

test("the default lzma is stored chunks: a compact block that parses; _xz can not win with it", { skip: why }, async () => {
  const e = new FlatEngine();
  const d = ascii("hello world, a line that repeats\n".repeat(2000));  // 66 KB: the xz pick path with stored chunks
  const f = await zip(d, { engine: e, tok, pairs });
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
  const gb = parseModelPayload(frameOf(f).frame.payload).gb;
  assert.equal(parseGB(gb).layout, "compact");
  assert.ok(lzma2Decode(blockOf(gb)).length > 0);
});

test("a real-shaped lzma ({ raw, xz }) defaults the ncol and b64 hooks and always asks for smallDict", { skip: why }, async () => {
  const e = new FlatEngine();
  const calls = [];
  const lzma = { raw: (d, p) => { calls.push(["raw", p]); return storedLzma2(d); },
    xz: (d, preset, o) => { calls.push(["xz", o]); return storedLzma2(d); } };
  const b64 = ascii(("A1b2".repeat(1500) + "\n").repeat(2));
  const f = await zip(b64, { engine: e, tok, pairs, lzma, verify: false });   // no "would look at" error: b64Hook ran
  assert.equal(frameOf(f).frame.mode, MODE.MODEL);
  assert.ok(calls.length > 0);
  for (const [, p] of calls) assert.equal(p.smallDict, true);
});
