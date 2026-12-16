// Id -> bytes table for ilogs-lm (DESIGN-2 section 4) and strict UTF-8 detokenization.
export const N_VOCAB = 151643, N_ADDED_END = 151669, MARKER = 151669, PAIR_BASE = 151936;

function gpt2ByteDecoder() { // char code point -> byte (GPT-2 bytes_to_unicode inverse)
  const keep = [];
  for (let b = 33; b <= 126; b++) keep.push(b);
  for (let b = 161; b <= 172; b++) keep.push(b);
  for (let b = 174; b <= 255; b++) keep.push(b);
  const m = new Map();
  for (const b of keep) m.set(b, b);
  let n = 0;
  for (let b = 0; b < 256; b++) if (!m.has(b)) m.set(256 + n++, b);
  return m;
}

export function buildDetokTable(tokenizerJson, tokenizerConfigJson) {
  const dec = gpt2ByteDecoder();
  const enc = new TextEncoder();
  const vocab = tokenizerJson.model.vocab;
  const pieces = new Array(N_ADDED_END).fill(null);
  for (const [piece, id] of Object.entries(vocab)) {
    if (id >= N_VOCAB) throw new Error("detok: vocab id out of range " + id);
    const out = [];
    for (const ch of piece) {
      const b = dec.get(ch.codePointAt(0));
      if (b === undefined) throw new Error("detok: unmappable char in piece " + id);
      out.push(b);
    }
    pieces[id] = Uint8Array.from(out);
  }
  const added = new Map();
  for (const t of tokenizerJson.added_tokens || []) added.set(t.id, t.content);
  for (const [k, t] of Object.entries(tokenizerConfigJson.added_tokens_decoder || {})) {
    const id = Number(k);
    if (added.has(id) && added.get(id) !== t.content) throw new Error("detok: added token mismatch " + id);
    added.set(id, t.content);
  }
  for (const [id, content] of added) {
    if (id < N_VOCAB) { if (pieces[id] === null) pieces[id] = enc.encode(content); continue; }
    if (id >= N_ADDED_END) continue;
    pieces[id] = enc.encode(content);
  }
  for (let i = 0; i < N_ADDED_END; i++) if (pieces[i] === null) throw new Error("detok: missing id " + i);
  let total = 0;
  for (const p of pieces) total += p.length;
  const pool = new Uint8Array(total), offsets = new Uint32Array(N_ADDED_END + 1);
  let o = 0;
  for (let i = 0; i < N_ADDED_END; i++) { offsets[i] = o; pool.set(pieces[i], o); o += pieces[i].length; }
  offsets[N_ADDED_END] = o;
  return {
    size: N_ADDED_END, pool, offsets,
    bytesOf(id) {
      if (!Number.isInteger(id) || id < 0 || id >= N_ADDED_END) throw new RangeError("detok: id has no bytes: " + id);
      return pool.subarray(offsets[id], offsets[id + 1]);
    },
  };
}

export function detokenizeBytes(table, ids) {
  let n = 0;
  for (let i = 0; i < ids.length; i++) n += table.bytesOf(ids[i]).length;
  const out = new Uint8Array(n);
  let o = 0;
  for (let i = 0; i < ids.length; i++) { const b = table.bytesOf(ids[i]); out.set(b, o); o += b.length; }
  return out;
}

export function detokenize(table, ids) {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(detokenizeBytes(table, ids));
}
