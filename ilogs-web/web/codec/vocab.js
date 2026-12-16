// The packed vocabulary of an archive (cpu.py:109-125 set_vpack / set_full_pack): the head codes over the present ids in
// id order. present: Uint8Array-like [Vid] (ids below pbase + pairs), or null for every real token (< V) and every pair
// (>= pbase). Returns { P, cols: Int32Array [P] (id of each packed column), inv, ok: [Vid + 1] (packed column and
// presence of each id; index Vid is a sentinel with ok = 0) }. Shared by web/engine.js setVocab and the codec.
export function packVocab(present, { V = 151669, pbase = 151936, Vid = 151936 + 4096 } = {}) {
  const cols = [];
  for (let i = 0; i < Vid; i++) if (present ? present[i] : i < V || i >= pbase) cols.push(i);
  const c32 = Int32Array.from(cols);
  const inv = new Int32Array(Vid + 1), ok = new Uint8Array(Vid + 1);
  c32.forEach((id, j) => { inv[id] = j; ok[id] = 1; });
  return { P: c32.length, cols: c32, inv, ok };
}
