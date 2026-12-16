// Zip-side model schedule (DESIGN-3.md 3.2, unit Z2): teacher-forced plain bounds for every row of every segment.
//
//   encodePlain(engine, rows, { slots = 8, Z = 128, K = 2, onStep, vocab }) -> Promise<{ lo: Uint32Array[], hi: Uint32Array[], steps, rows }>
//
//   rows  zipRows' result (zipside.js): { segs, ev, feed, off }. Segment k covers rows off[k] .. off[k + 1] - 1; feed holds
//         the model's input tokens (start token, then the coded sequence), ev the targets, markers (MARKER) included.
//   slots parallel segments (cache slots); Z rows of one segment per step (the cache's E); K steps in flight.
//   vocab optional present Uint8Array: handed to engine.setVocab (zip codes over the archive's vocabulary); omit to leave
//         whatever the engine has.
//   onStep({ step, rows, done, total })  after each step's bounds land.
//   result lo[k], hi[k]: Uint32Array of segment k's row count, the plain interval of every non-marker row; marker rows
//         (they get no head query) hold 0, 0. Segments are scheduled longest first; the result is indexed as in rows.segs.
//
// Engine interface used (the oracle in test/codec/oracle.js implements it; Z1 must give the real engine the same):
//   newRCache(slots, S, E) / freeRCache(c)          S = longest segment + Z + 1, E = Z
//   newHeadState(rows) / freeHeadState(h)           rows >= slots * Z; K states, one per step in flight
//   assign?(c, slot, k)                             optional: tells a test engine which segment a slot takes
//   resetSlots(c, [slot, ...])                      a slot starts a new segment at position 0
//   step(c, {tok, slot, pos}, {h, keep, q}) -> Promise<Int32Array[]>   q = [{ mode: 1, key: target ids, sel: rows of h }]
//                                                   result [part] = Int32Array [n, 3] (id, lo, hi), no dl
// Every cache and head state allocated is freed, also on error: after the first failure no step is submitted, the steps
// in flight settle (Promise.allSettled), then everything is freed and the first error is thrown.
export const MARKER = 151669;

export async function encodePlain(e, rows, { slots = 8, Z = 128, K = 2, onStep, vocab, marker = MARKER } = {}) {
  const { segs, ev, feed, off } = rows;
  const nseg = segs.length;
  const lo = [], hi = [];
  for (let k = 0; k < nseg; k++) { const n = off[k + 1] - off[k]; lo.push(new Uint32Array(n)); hi.push(new Uint32Array(n)); }
  const order = [];
  for (let k = 0; k < nseg; k++) if (off[k + 1] > off[k]) order.push(k);
  order.sort((a, b) => (off[b + 1] - off[b]) - (off[a + 1] - off[a]) || a - b);
  const nslots = Math.min(order.length, slots);
  const st = { step: 0, rows: 0, done: 0, total: off[nseg] };
  if (!nslots) return { lo, hi, steps: 0, rows: 0 };
  if (!(Z >= 1) || !(K >= 1)) throw new RangeError("encodePlain: Z and K must be at least 1");
  if (e.maxRows && nslots * Z > e.maxRows) throw new Error(`encodePlain: ${nslots} slots x ${Z} rows > the engine's ${e.maxRows} rows`);
  if (vocab !== undefined) e.setVocab(vocab);
  const T = off[nseg] ? Math.max(...order.map((k) => off[k + 1] - off[k])) : 0;

  const heads = [];
  let c = null, abort = false;
  const flight = [];
  try {
    c = e.newRCache(nslots, T + Z + 1, Z);
    for (let i = 0; i < K; i++) heads.push(e.newHeadState(nslots * Z));
    const cur = new Array(nslots).fill(-1), at = new Int32Array(nslots);   // segment in a slot, rows fed so far
    let next = 0, nstep = 0;

    // plan and submit one step; false when every segment is fed
    const submit = () => {
      const tok = [], slot = [], pos = [], keep = [], key = [], dst = [];
      const fresh = [];
      for (let s = 0; s < nslots; s++) {
        if (cur[s] >= 0 && at[s] >= off[cur[s] + 1] - off[cur[s]]) cur[s] = -1;
        if (cur[s] < 0 && next < order.length) {
          cur[s] = order[next++]; at[s] = 0; fresh.push(s);
          e.assign?.(c, s, cur[s]);
        }
        if (cur[s] < 0) continue;
        const k = cur[s], a = off[k], n = Math.min(Z, off[k + 1] - a - at[s]);
        for (let j = 0; j < n; j++) {
          const p = at[s] + j, r = tok.length;
          tok.push(feed[a + p]); slot.push(s); pos.push(p);
          if (ev[a + p] !== marker) { keep.push(r); key.push(ev[a + p]); dst.push([k, p]); }
        }
        at[s] += n;
      }
      if (!tok.length) return null;
      if (fresh.length) e.resetSlots(c, fresh);
      const h = heads[nstep++ % K];
      const sel = Int32Array.from(keep.keys());      // query row i is the i-th kept row of h
      const q = key.length ? [{ mode: 1, key: Int32Array.from(key), sel }] : null;
      const res = e.step(c, { tok: Int32Array.from(tok), slot: Int32Array.from(slot), pos: Int32Array.from(pos) }, { h, keep, q });
      return { res: Promise.resolve(res), dst, key, rows: tok.length };
    };

    const land = async (f) => {
      const out = await f.res;
      if (f.key.length) {
        const r = out?.[0];
        if (!r || r.length !== f.key.length * 3) throw new Error("encodePlain: the engine returned no bounds for a step");
        for (let i = 0; i < f.key.length; i++) {
          const [k, p] = f.dst[i], l = r[i * 3 + 1] >>> 0, u = r[i * 3 + 2] >>> 0;
          if (r[i * 3] !== f.key[i] || !(u > l)) throw new Error(`encodePlain: segment ${k} row ${p}: no interval [${l}, ${u}) for token ${f.key[i]}`);
          lo[k][p] = l; hi[k][p] = u;
        }
      }
      st.step++; st.rows += f.rows; st.done += f.rows;
      onStep?.({ step: st.step, rows: f.rows, done: st.done, total: st.total });
    };

    for (;;) {
      while (!abort && flight.length < K) {
        let f;
        try { f = submit(); } catch (err) { abort = true; throw err; }
        if (!f) break;
        flight.push(f);
        f.res.catch(() => {});                       // reported when awaited below
      }
      if (!flight.length) break;
      try { await land(flight.shift()); } catch (err) { abort = true; throw err; }
    }
  } catch (err) {
    abort = true;
    await Promise.allSettled(flight.map((f) => f.res));
    throw err;
  } finally {
    for (const h of heads) e.freeHeadState?.(h);
    if (c) e.freeRCache?.(c);
  }
  return { lo, hi, steps: st.step, rows: st.rows };
}
