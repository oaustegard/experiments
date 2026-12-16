// Raw LZMA2 decoder and xz container unwrap. Plain JS, no dependencies, no BigInt.
// The output buffer, allocated once, doubles as the dictionary.

function readChunks(b, start, cb) {
  let p = start;
  for (;;) {
    if (p >= b.length) throw new Error("lzma2: missing end marker");
    const c = b[p];
    if (c === 0) return p + 1;
    if (c === 1 || c === 2) {
      if (p + 3 > b.length) throw new Error("lzma2: truncated header");
      const n = ((b[p + 1] << 8) | b[p + 2]) + 1;
      cb(c, p + 3, n, 0, 0);
      p += 3 + n;
    } else if (c >= 0x80) {
      const hl = c >= 0xc0 ? 6 : 5;
      if (p + hl > b.length) throw new Error("lzma2: truncated header");
      const u = (((c & 0x1f) << 16) | (b[p + 1] << 8) | b[p + 2]) + 1;
      const pk = ((b[p + 3] << 8) | b[p + 4]) + 1;
      cb(c, p + hl, u, pk, c >= 0xc0 ? b[p + 5] : -1);
      p += hl + pk;
    } else throw new Error("lzma2: bad control byte " + c);
    if (p > b.length) throw new Error("lzma2: truncated chunk");
  }
}

// Returns { out, end } where end is the input offset after the end marker.
function decodeAt(b, start, outSize) {
  if (outSize == null) {
    outSize = 0;
    readChunks(b, start, (c, o, u) => { outSize += u; });
  }
  const out = new Uint8Array(outSize);
  let op = 0, dictStart = 0;
  let lc = 0, lp = 0, pb = 0, haveProps = false;
  // probability model
  let lit = null;
  const isMatch = new Uint16Array(192), isRep = new Uint16Array(12), isRepG0 = new Uint16Array(12),
    isRepG1 = new Uint16Array(12), isRepG2 = new Uint16Array(12), isRep0Long = new Uint16Array(192),
    posSlot = new Uint16Array(256), specPos = new Uint16Array(115), align = new Uint16Array(16);
  const lenP = new Uint16Array(2 + 128 + 128 + 256), repLenP = new Uint16Array(2 + 128 + 128 + 256);
  let state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  let range = 0, code = 0, ip = 0, iend = 0;

  function resetState() {
    for (const a of [isMatch, isRep, isRepG0, isRepG1, isRepG2, isRep0Long, posSlot, specPos, align, lenP, repLenP]) a.fill(1024);
    if (lit) lit.fill(1024);
    state = 0; rep0 = rep1 = rep2 = rep3 = 0;
  }
  function bit(P, i) {
    const p = P[i];
    const bound = (range >>> 11) * p;
    let r;
    if (code < bound) { range = bound; P[i] = p + ((2048 - p) >>> 5); r = 0; }
    else { range -= bound; code -= bound; P[i] = p - (p >>> 5); r = 1; }
    if (range < 0x1000000) {
      range = (range << 8) >>> 0;
      code = ((code << 8) | (ip < iend ? b[ip] : 0)) >>> 0; ip++;
    }
    return r;
  }
  function tree(P, off, bits) {
    let m = 1;
    for (let i = 0; i < bits; i++) m = (m << 1) | bit(P, off + m);
    return m - (1 << bits);
  }
  function rtree(P, off, bits) {
    let m = 1, r = 0;
    for (let i = 0; i < bits; i++) { const x = bit(P, off + m); m = (m << 1) | x; r |= x << i; }
    return r;
  }
  function len(P, ps) {
    if (!bit(P, 0)) return tree(P, 2 + (ps << 3) - 0, 3) ; // low: base 2, 16 pos states * 8
    if (!bit(P, 1)) return 8 + tree(P, 2 + 128 + (ps << 3), 3);
    return 16 + tree(P, 2 + 256, 8);
  }

  readChunks(b, start, (c, o, u, pk, props) => {
    if (c < 0x80) {
      if (c === 1) { dictStart = op; }
      if (op + u > outSize) throw new Error("lzma2: output overflow");
      out.set(b.subarray(o, o + u), op); op += u;
      return;
    }
    const rs = (c >> 5) & 3;
    if (rs === 3) dictStart = op;
    if (props >= 0) {
      if (props >= 225) throw new Error("lzma2: bad props");
      pb = (props / 45) | 0; const r = props - pb * 45; lp = (r / 9) | 0; lc = r - lp * 9;
      if (lc + lp > 4) throw new Error("lzma2: bad lc+lp");
      lit = new Uint16Array(0x300 << (lc + lp)); haveProps = true;
    }
    if (!haveProps) throw new Error("lzma2: missing properties");
    if (rs >= 1) resetState();
    if (b[o] !== 0) throw new Error("lzma2: bad range coder init");
    code = ((b[o + 1] << 24) | (b[o + 2] << 16) | (b[o + 3] << 8) | b[o + 4]) >>> 0;
    range = 0xffffffff; ip = o + 5; iend = o + pk;
    const end = op + u, pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
    if (end > outSize) throw new Error("lzma2: output overflow");
    while (op < end) {
      const ps = op & pbMask;
      if (!bit(isMatch, (state << 4) + ps)) {
        const prev = op > dictStart ? out[op - 1] : 0;
        const base = 0x300 * (((op & lpMask) << lc) + (prev >> (8 - lc)));
        let sym = 1;
        if (state >= 7) {
          let mb = out[op - rep0 - 1];
          while (sym < 0x100) {
            const mbit = (mb >> 7) & 1; mb <<= 1;
            const x = bit(lit, base + ((1 + mbit) << 8) + sym);
            sym = (sym << 1) | x;
            if (mbit !== x) break;
          }
        }
        while (sym < 0x100) sym = (sym << 1) | bit(lit, base + sym);
        out[op++] = sym & 255;
        state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
        continue;
      }
      let n;
      if (bit(isRep, state)) {
        if (op === dictStart) throw new Error("lzma2: rep at start");
        if (!bit(isRepG0, state)) {
          if (!bit(isRep0Long, (state << 4) + ps)) {
            state = state < 7 ? 9 : 11;
            out[op] = out[op - rep0 - 1]; op++;
            continue;
          }
        } else {
          let d;
          if (!bit(isRepG1, state)) d = rep1;
          else { if (!bit(isRepG2, state)) d = rep2; else { d = rep3; rep3 = rep2; } rep2 = rep1; }
          rep1 = rep0; rep0 = d;
        }
        n = len(repLenP, ps);
        state = state < 7 ? 8 : 11;
      } else {
        rep3 = rep2; rep2 = rep1; rep1 = rep0;
        n = len(lenP, ps);
        state = state < 7 ? 7 : 10;
        const ls = n < 4 ? n : 3;
        const slot = tree(posSlot, ls << 6, 6);
        if (slot < 4) rep0 = slot;
        else {
          const nb = (slot >> 1) - 1;
          let d = (2 | (slot & 1)) * 2 ** nb;
          if (slot < 14) d += rtree(specPos, d - slot - 1, nb);
          else {
            let x = 0;
            for (let i = 0; i < nb - 4; i++) {
              range >>>= 1;
              let t = 0;
              if (code >= range) { code -= range; t = 1; }
              x = x * 2 + t;
              if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | (ip < iend ? b[ip] : 0)) >>> 0; ip++; }
            }
            d += x * 16 + rtree(align, 0, 4);
          }
          rep0 = d;
          if (rep0 === 0xffffffff) throw new Error("lzma2: unexpected end marker");
        }
      }
      n += 2;
      if (rep0 >= op - dictStart) throw new Error("lzma2: distance beyond dictionary");
      if (op + n > end) throw new Error("lzma2: match overruns chunk");
      for (let i = 0, s = op - rep0 - 1; i < n; i++) out[op + i] = out[s + i];
      op += n;
    }
    if (ip > iend + 0 && ip - iend > 0) throw new Error("lzma2: chunk overread");
  });
  return out;
}

export function lzma2Decode(bytes, { dictSize, outSize } = {}) {
  void dictSize;
  const out = decodeAt(bytes, 0, outSize);
  return out;
}

function vli(b, p) {
  let v = 0, m = 1;
  for (let i = 0; i < 9; i++) {
    const c = b[p.i++];
    if (c === undefined) throw new Error("xz: truncated varint");
    v += (c & 127) * m; m *= 128;
    if (!(c & 128)) return v;
  }
  throw new Error("xz: bad varint");
}

export function xzDecode(b) {
  const MAGIC = [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00];
  for (let i = 0; i < 6; i++) if (b[i] !== MAGIC[i]) throw new Error("xz: bad magic");
  const checkSize = ((id) => (id === 0 ? 0 : 4 * 2 ** (((id - 1) / 3) | 0)))(b[7] & 15);
  const parts = [];
  let pos = 12, total = 0;
  for (;;) {
    if (pos >= b.length) throw new Error("xz: truncated");
    if (b[pos] === 0) break; // index
    const hsize = (b[pos] + 1) * 4;
    const p = { i: pos + 1 };
    const flags = b[p.i++];
    if (flags & 1) vli(b, p);
    if (flags & 2) vli(b, p);
    const nf = (flags & 3) + 1;
    for (let f = 0; f < nf; f++) {
      const id = vli(b, p), sz = vli(b, p);
      if (id !== 0x21) throw new Error("xz: unsupported filter " + id);
      p.i += sz;
    }
    const start = pos + hsize;
    const dec = decodeAt(b, start, null);
    // find the end marker offset: re-walk chunks
    const e = readChunks(b, start, () => {});
    parts.push(dec); total += dec.length;
    pos = e + ((4 - ((e - pos) & 3)) & 3) + checkSize; // block padding is relative to block start
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const d of parts) { out.set(d, o); o += d.length; }
  return out;
}
