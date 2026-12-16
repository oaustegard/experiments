// LZMA2 / xz encoder in the browser: liblzma 5.4.5 compiled to WebAssembly (web/codec/lzmawasm/build.sh), so the bytes are
// those of CPython's lzma module on that liblzma.
//
//   const lz = await loadLzma(wasmBytes);
//   lz.raw(data, { preset: 9 | EXTREME, dict, lc, lp, pb })   raw LZMA2 stream (lzma.compress(FORMAT_RAW, filters=[{LZMA2 ...}]))
//   lz.xz(data, preset)                                       xz stream with CRC64 (lzma.compress(data, preset=preset))
//
// props (all optional): preset (default 9 | EXTREME), dict (dictionary bytes; omitted: the preset's, 64 MiB for 9), lc, lp, pb
// (omitted: the preset's 3, 0, 2). `smallDict: true` picks max(4096, 2^ceil(log2 n)) as the dictionary when `dict` is omitted:
// dedup._lz and compact._lzp do the same, and the match finder never reaches further back than the input, so the bytes of a
// raw stream stay those of the 64 MiB run (DESIGN-3 section 1.3; test/codec/lzmaenc.test.mjs measures it). xz(data, preset,
// { smallDict: true }) encodes with the small dictionary and then writes the preset's dictionary byte and the block header's
// CRC32 into the stream, so that a 64 MiB match finder (about 700 MB of address space at preset 9) is not needed.
// Both return a fresh Uint8Array. The wasm memory grows as needed and is not given back; instance.peakBytes() reports it.
import { crc32 } from "./crc32.js";

export const EXTREME = 0x80000000;
const ERR = { 1: "NO_CHECK", 2: "UNSUPPORTED_CHECK", 3: "GET_CHECK", 4: "MEM_ERROR", 5: "MEMLIMIT_ERROR", 6: "FORMAT_ERROR",
  7: "OPTIONS_ERROR", 8: "DATA_ERROR", 9: "BUF_ERROR", 10: "PROG_ERROR" };

function smallDictOf(n) {
  let d = 4096;
  while (d < n) d *= 2;
  return d;
}

// dictionary size of a preset (liblzma lzma_lzma_preset: 2^18, 2^20, 2^21, 2^22, 2^22, 2^23, 2^23, 2^24, 2^25, 2^26)
const PRESET_DICT_BITS = [18, 20, 21, 22, 22, 23, 23, 24, 25, 26];

export async function loadLzma(wasmBytes) {
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const x = instance.exports;
  const mem = x.memory;

  // one operation: reset the bump heap, place the input, run, copy the output out
  function run(data, call) {
    const n = data.length;
    const cap = n + (n >>> 3) + 4096;
    x.lz_reset();
    const inP = x.lz_alloc(n), outP = x.lz_alloc(cap);
    if (!inP || !outP) throw new Error("lzma: out of memory");
    new Uint8Array(mem.buffer, inP, n).set(data);
    const r = call(inP, n, outP, cap);
    if (r < 0) throw new Error("lzma: " + (ERR[-r] || "error " + -r));
    return new Uint8Array(mem.buffer, outP, r).slice();
  }

  function raw(data, props = {}) {
    const preset = (props.preset ?? (9 | EXTREME)) >>> 0;
    let dict = props.dict ?? 0;
    if (!dict && props.smallDict) dict = Math.min(smallDictOf(data.length), 1 << PRESET_DICT_BITS[preset & 15]);
    const f = (v) => (v === undefined ? -1 : v);
    return run(data, (i, n, o, cap) => x.lz_raw(i, n, o, cap, preset, dict >>> 0, f(props.lc), f(props.lp), f(props.pb)));
  }

  function xz(data, preset = 9 | EXTREME, opts = {}) {
    preset = preset >>> 0;
    if (!opts.smallDict) return run(data, (i, n, o, cap) => x.lz_xz(i, n, o, cap, preset, 0));
    // small-dictionary run, then the preset's dictionary byte and the header CRC32 (one block header, as lzma.compress writes it)
    const out = run(data, (i, n, o, cap) => x.lz_xz(i, n, o, cap, preset, smallDictOf(data.length)));
    return patchDict(out, 2 * PRESET_DICT_BITS[preset & 15] - 24);
  }

  return { raw, xz, peakBytes: () => mem.buffer.byteLength };
}

// the first block header of an xz stream: [12] size/4-1, [13] flags, [14] filter id 0x21, [15] props size 1, [16] dict byte,
// padding, then CRC32 of the header in its last four bytes
function patchDict(out, byte) {
  if (out[12] === 0) return out; // empty stream: index only
  const size = (out[12] + 1) * 4;
  if (out[13] & 0xc0) throw new Error("lzma: unexpected block header flags");
  if (out[14] !== 0x21 || out[15] !== 1) throw new Error("lzma: unexpected block header filter");
  out[16] = byte;
  const c = crc32(out.subarray(12, 12 + size - 4));
  out[12 + size - 4] = c & 255; out[12 + size - 3] = (c >>> 8) & 255; out[12 + size - 2] = (c >>> 16) & 255; out[12 + size - 1] = (c >>> 24) & 255;
  return out;
}
