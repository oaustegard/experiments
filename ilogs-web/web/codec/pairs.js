// Pair dictionary, zip side (pairs.py:100-108 packable, :283-305 greedy packing, :466-477 record, :502-556 zip_side), seg "events".
// Inverse of tokens.js expandPairs / unzipMk.
import { PAIR_BASE } from "./tokens.js";
import { encodeVarint } from "./container.js";

export const SPECIAL = 151643;      // ids below this are regular tokens and may pack
export const PAIR_SEGS = ["tokens", "events"];
export const PAIR_RULES = ["file", "a", "mean", "c1"];
const K = 262144;                   // 2^18 > SPECIAL

/** Map (a * 2^18 + b) -> lowest rank of that pair. pairs: flat Int32Array [N, 2]. */
export function pairLookup(pairs) {
  const m = new Map();
  for (let r = 0; r + 1 < pairs.length; r += 2) {
    const key = pairs[r] * K + pairs[r + 1];
    if (!m.has(key)) m.set(key, r >> 1);
  }
  return m;
}

/**
 * Pack the residual of every input. res: array of Int32Array (residual tokens per input); mk: per input the residual indices
 * where a region starts after a hole (splice markers), or null. Returns { events: Int32Array[], mk: Int32Array[] | null,
 * mkp: Int32Array | null (one count per marker, in order), packed }.
 */
export function zipPairs(res, pairs, mk = null, lookup = pairLookup(pairs)) {
  const events = [], emk = mk ? [] : null, mkpAll = [];
  let packed = 0;
  for (let k = 0; k < res.length; k++) {
    const t = res[k], n = t.length;
    const start = new Uint8Array(n + 1);
    if (mk) for (const m of mk[k]) start[m] = 1;
    const cp = new Int32Array(n + 1);   // pairs packed before each residual index
    const ev = [];
    let c = 0;
    for (let i = 0; i < n;) {
      cp[i] = c;
      if (i + 1 < n && t[i] < SPECIAL && t[i + 1] < SPECIAL && !start[i + 1]) {
        const r = lookup.get(t[i] * K + t[i + 1]);
        if (r !== undefined) {
          ev.push(PAIR_BASE + r); c++; packed++;
          cp[i + 1] = c;                // the second token sits after its pair
          i += 2;
          continue;
        }
      }
      ev.push(t[i]); i++;
    }
    cp[n] = c;
    events.push(Int32Array.from(ev));
    if (mk) {
      const m = mk[k], e = new Int32Array(m.length);
      let prev = 0;
      for (let x = 0; x < m.length; x++) {
        const cc = cp[m[x]];            // marker index starts a region, so it is never mid-pair
        e[x] = m[x] - cc;
        mkpAll.push(cc - prev); prev = cc;
      }
      emk.push(e);
    }
  }
  return { events, mk: emk, mkp: mk ? Int32Array.from(mkpAll) : null, packed };
}

/** sha8 of the dictionary rows (pairs.sha8): first 8 bytes of sha256 of the int32 little-endian rows. */
export async function pairsSha8(pairs, n = pairs.length >> 1) {
  const b = new Uint8Array(n * 8), dv = new DataView(b.buffer);
  for (let i = 0; i < 2 * n; i++) dv.setInt32(4 * i, pairs[i], true);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", b)).subarray(0, 8);
}

/** The record head as it sits in the archive after the marker varint: mode 1, seg, rule, sha8, varint n. */
export async function pairRecordHead(pairs, seg = "events", rule = "file") {
  const n = pairs.length >> 1;
  const head = [Uint8Array.of(1, PAIR_SEGS.indexOf(seg), PAIR_RULES.indexOf(rule)), await pairsSha8(pairs), encodeVarint(n)];
  const out = new Uint8Array(head.reduce((s, h) => s + h.length, 0));
  let o = 0;
  for (const h of head) { out.set(h, o); o += h.length; }
  return out;
}
