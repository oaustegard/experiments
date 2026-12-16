// Model decode of an archive's segments: mac/decode.py decode_spec (DESIGN-2.md 2.2) on the schedule of DESIGN-2.md 5.4.
// The range decoders, the drafter, the n-gram mixture tracker and the slot schedule run here, on the CPU; the engine runs
// the rows and the head (web/engine.js step / query, or a stand-in with the same interface).
//
//   const toks = await decodeSegments(engine, segs, { vocab, nm, D, G, slots });
//   segs[i] = { n: events, data: Uint8Array payload, padding, mk: event indices before which the marker is fed }
//   vocab   = engine.setVocab(present)'s { inv, ok } (the tracker's packed columns)
//   nm      = { table, segment } with the version-7 wrapper (nmix.js TABLES[id], the coder's segment), else null
// Returns Int32Array of the n events per segment. onDone(i, toks) fires as each segment finishes, onStep(stats) after
// each step (stats.events is the running count of decoded events).
//
// Per step and stream (decode.py:112-131): rows [last event (or the start token), marker if one is due, drafts ...];
// the last ne rows predict. One engine.step runs the rows, keeps the predicting rows' head input, and asks mode 1 for
// every draft (and mode 0 at b* for a stream with no draft, whose b* is known before the step). Then the drafts are
// accepted in order while the code value lies in their interval, and every stream that had drafts asks mode 0 at its
// new b* on the first row not covered (engine.query). The searched interval must be accepted, else the archive, the
// model or the device is wrong. The bytes do not depend on D, the drafter, the slot count or the grouping (decode.py:46).
//
// G slot groups run this loop as concurrent tasks over one cache: while one group awaits a readback, another encodes
// and submits. Each group owns its slots and its head state; the segment queue (longest first) is shared.
import { RangeDecoder, bstar } from "./range.js";
import { Drafter } from "./draft.js";
import { Tracker } from "./nmix.js";

export const START = 151643, MARKER = 151669;
const NO_MARKER = 2 ** 40;
const NONE = new Int32Array(0);

export class DecodeError extends Error {}

export async function decodeSegments(e, segs, { start = START, marker = MARKER, vocab = null, nm = null, D = 3, G = 2, slots = 64,
  adapt = true, onDone = null, onStep = null, stats = null } = {}) {
  segs.forEach((s, i) => {                                   // one marker per event at most: decode.py feeds one per step
    const mk = s.mk ?? [];
    for (let j = 0; j < mk.length; j++) if (!(mk[j] >= 0 && mk[j] < s.n && (j === 0 || mk[j] > mk[j - 1])))
      throw new DecodeError(`segment ${i}: markers must be increasing event indices below ${s.n}`);
  });
  if (segs.some((s) => s.mk?.length)) D = Math.max(D, 1);   // a marker step has two rows (decode.py:57)
  const E = D + 1;
  if (nm && !vocab) throw new Error("decode: the mixture needs the vocabulary's inv / ok");
  const out = segs.map(() => null);
  const order = [];
  segs.forEach((s, i) => {
    if (s.n > 0) order.push(i);
    else { out[i] = NONE; onDone?.(i, NONE); }
  });
  order.sort((a, b) => segs[b].n - segs[a].n);
  const nslots = Math.min(order.length, G * slots);
  if (!nslots) return out;
  const groups = Math.min(G, nslots);
  const per = Array.from({ length: groups }, (_, g) => Math.floor(nslots / groups) + (g < nslots % groups ? 1 : 0));
  if (per[0] * E > e.maxRows) throw new Error(`decode: ${per[0]} slots x ${E} rows > the engine's ${e.maxRows} rows`);
  const T = Math.max(...segs.map((s) => s.n + (s.mk?.length ?? 0)));
  const c = e.newRCache(nslots, T + E + 1, E);
  const st = stats ?? {};
  Object.assign(st, { steps: 0, rows: 0, events: 0, drafted: 0, accepted: 0, readbacks: 0, groups, slots: nslots, D });
  const maxN = Math.max(...segs.map((s) => s.n));
  let q = 0;

  let abort = false;                    // a failed group stops the others at their next step
  const heads = [];
  const runGroup = async (slot0, ns) => {
    const h = e.newHeadState(ns * E);
    heads.push(h);
    const free = [];
    for (let s = slot0 + ns - 1; s >= slot0; s--) free.push(s);
    const perSlot = new Map();          // slot -> { dr, trk }, reused across the segments the slot takes
    const act = [];
    for (;;) {
      const fresh = [];
      while (free.length && q < order.length) {
        const i = order[q++], sl = free.pop(), sg = segs[i];
        let ps = perSlot.get(sl);
        if (!ps) {
          ps = { dr: D ? new Drafter({ D }) : null,
            trk: nm ? new Tracker({ segment: nm.segment, table: nm.table, inv: vocab.inv, ok: vocab.ok, maxEvents: Math.max(maxN, 1) }) : null };
          perSlot.set(sl, ps);
        }
        ps.dr?.reset(); ps.trk?.reset();
        act.push({ i, slot: sl, n: sg.n, dec: new RangeDecoder(sg.data, sg.padding), toks: new Int32Array(sg.n + E), p: 0,
          ema: D, cnt: 0, nm: 0, mk: [...(sg.mk ?? []), NO_MARKER], dr: ps.dr, trk: ps.trk, dpush: 0, tpush: 0 });
        fresh.push(sl);
        e.assign?.(c, sl, i);
      }
      if (fresh.length) e.resetSlots(c, fresh);
      if (!act.length || abort) return;

      // rows (decode.py:112-131), the mixture's (d, L) per predicting row (:133-141)
      const tok = [], slot = [], pos = [], keep = [];
      const m1 = { mode: 1, key: [], sel: [], dl: nm ? [] : null }, m0 = { mode: 0, key: [], sel: [], dl: nm ? [] : null };
      for (const s of act) {
        let drafts = NONE;
        if (s.dr) {
          s.dr.push(s.toks.subarray(s.dpush, s.p)); s.dpush = s.p;
          drafts = s.dr.propose(D);
        }
        let dk = drafts.length;
        if (adapt && dk) dk = s.ema >= 0.25 ? Math.min(dk, Math.floor(s.ema) + 1) : (s.cnt % 8 === 0 ? 1 : 0);
        dk = Math.min(dk, D);
        s.cnt++;
        const mk = s.mk[s.nm] === s.p ? 1 : 0;
        dk = Math.min(dk, s.mk[s.nm + mk] - 1 - s.p);       // no draft at or past the next marker
        const ne = Math.min(E - mk, s.n - s.p, 1 + dk);
        const p0 = s.p + s.nm;
        tok.push(s.p === 0 ? start : s.toks[s.p - 1]); slot.push(s.slot); pos.push(p0);
        if (mk) { tok.push(marker); slot.push(s.slot); pos.push(p0 + 1); }
        const base = tok.length - 1;
        for (let j = 1; j < ne; j++) { tok.push(drafts[j - 1]); slot.push(s.slot); pos.push(p0 + mk + j); }
        s.mkr = mk; s.ne = ne; s.drafts = drafts; s.hb = keep.length;
        for (let j = 0; j < ne; j++) keep.push(base + j);
        if (s.trk) {
          const r = s.trk.step(s.toks.subarray(s.tpush, s.p), drafts.subarray(0, ne - 1), ne);
          s.tpush = s.p;
          s.d = r.d; s.L = r.L;
        }
        if (ne > 1) {
          s.q1 = m1.key.length;
          for (let j = 0; j < ne - 1; j++) {
            m1.key.push(drafts[j]); m1.sel.push(s.hb + j);
            if (nm) m1.dl.push(s.d[j], s.L[j]);
          }
        } else {
          const [w, wp] = s.dec.window();
          s.q0 = m0.key.length;
          m0.key.push(bstar(w, wp)); m0.sel.push(s.hb);
          if (nm) m0.dl.push(s.d[0], s.L[0]);
        }
      }
      st.steps++; st.rows += tok.length; st.readbacks++;
      const [r1, r0] = await e.step(c, { tok, slot, pos }, { h, keep, q: [m1, m0] });

      // accept drafts (range.c decoders_accept), then b* where drafts were verified (decode.py:162-174)
      const m2 = { mode: 0, key: [], sel: [], dl: nm ? [] : null };
      for (const s of act) {
        s.take = 0;
        if (s.ne === 1) continue;
        st.drafted += s.ne - 1;
        for (let j = 0; j < s.ne - 1; j++) {
          const k = (s.q1 + j) * 3;
          if (!s.dec.accept(r1[k + 1], r1[k + 2])) break;
          s.take++;
        }
        const [w, wp] = s.dec.window();
        s.q2 = m2.key.length;
        m2.key.push(bstar(w, wp)); m2.sel.push(s.hb + s.take);
        if (nm) m2.dl.push(s.d[s.take], s.L[s.take]);
      }
      let r2 = null;
      if (m2.key.length) { st.readbacks++; [r2] = await e.query(h, [m2]); }

      // the searched symbol must be accepted; commit (decode.py:176-196)
      for (let k = act.length - 1; k >= 0; k--) {
        const s = act[k];
        const [r, at] = s.ne === 1 ? [r0, s.q0 * 3] : [r2, s.q2 * 3];
        let ok;
        try { ok = s.dec.accept(r[at + 1], r[at + 2]); } catch (err) { throw new DecodeError(`segment ${s.i}: the range decoder ran out of code (${err.message})`); }
        if (!ok) throw new DecodeError(`segment ${s.i}, event ${s.p + s.take}: the range decoder rejected the searched interval [${r[at + 1]}, ${r[at + 2]})`);
        s.toks.set(s.drafts.subarray(0, s.take), s.p);
        s.toks[s.p + s.take] = r[at];
        s.p += s.take + 1;
        st.events += s.take + 1; st.accepted += s.take;
        if (s.ne > 1) s.ema = 0.8 * s.ema + 0.2 * s.take;
        s.nm += s.mkr;
        if (s.p >= s.n) {
          out[s.i] = s.toks.slice(0, s.n);
          free.push(s.slot);
          act.splice(k, 1);
          onDone?.(s.i, out[s.i]);
        }
      }
      onStep?.(st);
    }
  };

  let s0 = 0;
  const res = await Promise.allSettled(per.map((ns) => {
    const p = runGroup(s0, ns).catch((err) => { abort = true; throw err; });
    s0 += ns;
    return p;
  }));
  for (const h of heads) e.freeHeadState?.(h);
  e.freeRCache?.(c);
  const bad = res.find((r) => r.status === "rejected");
  if (bad) throw bad.reason;
  return out;
}
