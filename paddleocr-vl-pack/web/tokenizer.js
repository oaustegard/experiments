// Streaming detokenizer for PaddleOCR-VL-1.8 (SentencePiece-style BPE with byte fallback), from a pack's vocab.json
// (run/pack.py: { pieces[id], special[] }). tokenizer.json's decoder: "▁" -> " ", <0xNN> pieces are raw bytes, then
// the bytes are joined and read as UTF-8. Special tokens are dropped.
//   const dt = new Detok(vocab); text += dt.push(ids); text += dt.flush();

export class Detok {
  constructor(vocab) {
    this.pieces = vocab.pieces;
    this.special = new Set(vocab.special);
    this.enc = new TextEncoder();
    this.dec = new TextDecoder("utf-8");
    this.cache = new Map();
  }
  bytes(id) {
    let b = this.cache.get(id);
    if (b) return b;
    const p = this.pieces[id] ?? "";
    const m = /^<0x([0-9A-Fa-f]{2})>$/.exec(p);
    b = this.special.has(id) ? new Uint8Array(0) : m ? Uint8Array.of(parseInt(m[1], 16)) : this.enc.encode(p.replaceAll("▁", " "));
    this.cache.set(id, b);
    return b;
  }
  push(ids) {
    const parts = ids.map((i) => this.bytes(i)), n = parts.reduce((s, p) => s + p.length, 0);
    const all = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    return this.dec.decode(all, { stream: true });
  }
  flush() { return this.dec.decode(); }
  // One token as text, for the token view (a partial UTF-8 byte shows as U+FFFD).
  piece(id) { return new TextDecoder().decode(this.bytes(id)); }
}
