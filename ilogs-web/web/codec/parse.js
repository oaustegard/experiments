// The zip-side dedup parse (ilogs/native/dedup.c, dedup.py dedup_py): greedy left to right, copies of >= mFar tokens
// from a far source or >= mNear from a near one. Polynomial hash base 1000003 mod 2^64 on two u32 limbs.
// Returns the copies as [[i, j, L], ...] (target, source, length), the form container.js parses and tokens.js reads.

const B = 1000003;

function mulhi32(a, b) { // high 32 bits of a * b, a and b u32
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
  const t = al * bl, m1 = ah * bl, m2 = al * bh;
  const mid = (t >>> 16) + (m1 & 0xffff) + (m2 & 0xffff);
  return (ah * bh + (m1 >>> 16) + (m2 >>> 16) + (mid >>> 16)) >>> 0;
}

/**
 * G: Int32Array (or array) of token ids. segment: the coder's segment length S. Window is not used by the archive
 * (gb.py:52 passes 0). Same arguments as gb.parse(G, S, m_far, m_near), the options as one object.
 */
export function dedupParse(G, { segment, mFar = 48, mNear = 128 } = {}) {
  const S = segment, M = mFar, n = G.length;
  if (!Number.isSafeInteger(S) || S < 1 || !Number.isSafeInteger(M) || M < 1 || !(mNear >= M)) throw new RangeError("bad dedup arguments");
  const Phi = new Uint32Array(n + 1), Plo = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const t = Plo[i] * B + ((G[i] >>> 0) + 1); // < 2^52 + 2^32: exact
    const lo = t % 4294967296;
    Plo[i + 1] = lo;
    Phi[i + 1] = (Phi[i] * B + (t - lo) / 4294967296) % 4294967296; // hi * B < 2^52
  }
  // BM = B^M mod 2^64
  let bmh = 0, bml = 1;
  for (let q = 0; q < M; q++) {
    const t = bml * B, lo = t % 4294967296;
    bmh = (bmh * B + (t - lo) / 4294967296) % 4294967296; bml = lo;
  }
  let kh = 0, kl = 0; // set by hash()
  const hash = (p) => { // P[p + M] - P[p] * BM
    const ah = Phi[p], al = Plo[p];
    const lo = Math.imul(al, bml) >>> 0;
    const hi = (mulhi32(al, bml) + Math.imul(al, bmh) + Math.imul(ah, bml)) >>> 0;
    const dl = (Plo[p + M] - lo) >>> 0;
    kh = (Phi[p + M] - hi - (Plo[p + M] < lo ? 1 : 0)) >>> 0;
    kl = dl;
  };
  let tcap = 1024;
  while (tcap < 2 * n) tcap *= 2;
  const mask = tcap - 1;
  const tH = new Uint32Array(tcap), tL = new Uint32Array(tcap), tP = new Int32Array(tcap).fill(-1);
  const slot = () => {
    // any deterministic mix of the key will do: equal keys must meet, positions are what matter
    let s = (Math.imul(kl ^ Math.imul(kh, 0x9e3779b1), 0x85ebca6b) >>> 7) & mask;
    while (tP[s] >= 0 && (tL[s] !== kl || tH[s] !== kh)) s = (s + 1) & mask;
    return s;
  };
  const ridx = new Float64Array(n + 1).fill(-1);
  const copies = [];
  let r = 0, i = 0;
  while (i < n) {
    let took = false, s = -1, ch = 0, cl = 0;
    if (i + M <= n) {
      hash(i); ch = kh; cl = kl;
      s = slot();
      const j = tP[s];
      let ok = j >= 0;
      if (ok) for (let q = 0; q < M; q++) if (G[j + q] !== G[i + q]) { ok = false; break; }
      if (ok) {
        let L = M;
        while (i + L < n && G[j + L] === G[i + L]) L++;
        const seg0 = Math.floor(r / S) * S;
        let near = true;
        for (let q = 0; q < M; q++) if (ridx[j + q] < seg0) { near = false; break; }
        if (L >= (near ? mNear : M)) {
          copies.push([i, j, L]);
          const e = Math.min(i + L, n - M + 1);
          for (let p = i; p < e; p++) {
            hash(p);
            const sp = slot();
            tH[sp] = kh; tL[sp] = kl; tP[sp] = p;
          }
          for (let p = i; p < i + L; p++) ridx[p] = -1;
          i += L; took = true;
        }
      }
      if (!took) { tH[s] = ch; tL[s] = cl; tP[s] = i; }
    }
    if (!took) { ridx[i] = r++; i++; }
  }
  return copies;
}
