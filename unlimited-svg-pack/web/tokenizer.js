// Streaming detokenizer for the Unlimited-SVG tokenizer (DeepSeek byte-level BPE, 129,280 ids).
//
// Vocabulary: out/vocab.json (written by run/vocab.py), an array indexed by token id. Each entry is the
// token's byte-level string (GPT-2 bytes_to_unicode characters), or null for ids the decoder skips
// (special tokens and ids with no entry).
//
//   const tok = await Tokenizer.load(new URL("vocab.json", location.href));
//   const d = tok.decoder();
//   let text = "";
//   for (const id of ids) text += d.push(id);
//   text += d.flush();
//
// push(id) returns the text completed by that id. A multi-byte UTF-8 character split across ids is held
// back until its last byte arrives. flush() returns what is still held (U+FFFD for an incomplete sequence)
// and resets the decoder.

// Inverse of GPT-2's bytes_to_unicode: character -> byte value.
function unicodeToBytes() {
  const bs = [];
  for (let b = 0x21; b <= 0x7e; b++) bs.push(b);
  for (let b = 0xa1; b <= 0xac; b++) bs.push(b);
  for (let b = 0xae; b <= 0xff; b++) bs.push(b);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n++;
    }
  }
  const map = new Map();
  for (let i = 0; i < bs.length; i++) map.set(String.fromCodePoint(cs[i]), bs[i]);
  return map;
}

const CHAR_TO_BYTE = unicodeToBytes();

async function readJson(url) {
  const u = String(url);
  // Node (checks and tooling): fetch() has no file: scheme, so read the file directly.
  if (typeof process !== "undefined" && process.versions && process.versions.node && !/^https?:/.test(u)) {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const path = u.startsWith("file:") ? fileURLToPath(u) : u;
    return JSON.parse(await readFile(path, "utf8"));
  }
  const res = await fetch(u);
  if (!res.ok) throw new Error(`Tokenizer.load: ${u} returned ${res.status}`);
  return res.json();
}

// id -> Uint8Array of its bytes, or null when the decoder skips the id.
function compileVocab(entries) {
  const bytesOf = new Array(entries.length);
  for (let id = 0; id < entries.length; id++) {
    const s = entries[id];
    if (s === null) {
      bytesOf[id] = null;
      continue;
    }
    if (typeof s !== "string") throw new Error(`Tokenizer: vocab entry ${id} is not a string or null`);
    const out = new Uint8Array(s.length);
    let k = 0;
    for (const ch of s) {
      const b = CHAR_TO_BYTE.get(ch);
      if (b === undefined) throw new Error(`Tokenizer: vocab entry ${id} has char U+${ch.codePointAt(0).toString(16)} outside the byte table`);
      out[k++] = b;
    }
    bytesOf[id] = out.subarray(0, k);
  }
  return bytesOf;
}

class Decoder {
  constructor(bytesOf) {
    this.bytesOf = bytesOf;
    this.reset();
  }

  reset() {
    this.utf8 = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
  }

  push(id) {
    if (!Number.isInteger(id) || id < 0 || id >= this.bytesOf.length) {
      throw new RangeError(`Tokenizer.push: id ${id} outside 0..${this.bytesOf.length - 1}`);
    }
    const bytes = this.bytesOf[id];
    if (bytes === null) return "";
    return this.utf8.decode(bytes, { stream: true });
  }

  flush() {
    const rest = this.utf8.decode();
    this.reset();
    return rest;
  }
}

export const Tokenizer = {
  async load(url) {
    const entries = await readJson(url);
    if (!Array.isArray(entries)) throw new Error("Tokenizer.load: vocab must be a JSON array indexed by token id");
    const bytesOf = compileVocab(entries);
    return {
      size: bytesOf.length,
      decoder() {
        return new Decoder(bytesOf);
      },
    };
  },
};
