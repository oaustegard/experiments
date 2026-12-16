// Oracle engine (DESIGN-2.md 6.1): a CPU stand-in for web/engine.js step / query built from a golden dump of
// ref/dump_archive.py, so that web/codec/decode.js runs under node --test with no GPU, and a scheduler bug cannot hide
// behind a model bug. It knows each segment's rows (zip_ev: events with the marker rows, fed after the start token from
// position 0) and the coded bounds of every row, plain and mixed, and it checks what the decoder asks:
//   - every row's token is the true input at its position, or a draft; rows after a wrong draft (same slot, same step)
//     have a wrong context, and no position is fed before the ones below it;
//   - a predicting row predicts an event, never the marker;
//   - mode 1 returns the golden interval when the key is the true event of a row with the right context, an empty
//     interval for any other key on such a row (the range decoder refuses it, as it refuses the real model's interval of
//     a wrong draft), and the whole range [0, 2^30) on a row with a wrong context: a decoder that consults one takes it;
//   - mode 0 requires lo <= b* < hi for the true event and returns it: a decoder in the wrong state throws here;
//   - the (d, L) handed with a query equals the archive's for that row (dl present: mixed bounds, else plain).
// decode.js tells it which segment a slot takes through the optional assign(cache, slot, segment).
//
// Teacher-forced zip side (DESIGN-3.md 3.2, 5.1): new OracleEngine({ segs, teacher: true }) is the engine encode.js drives. The
// same step / query interface (a superset of decode's: assign, resetSlots, newRCache, newHeadState, free*), with mode-1
// queries whose key is the row's target (no dl); the golden plain bounds come back. In this mode it throws OracleError when
//   - a row is fed out of order (position above the slot's next one) or twice (below it),
//   - a row's token is not the true input at its position (the start token at 0, else the event before),
//   - a row goes to a slot that does not exist or holds no segment, or a slot takes a new segment before its old one is fed,
//   - a segment is assigned twice, or a query asks for a row that was not kept, or a kept row predicts the marker.
// assertAllFed() then checks that every row of every segment was fed exactly once. Mode-1 queries return [key, lo, hi] with
// hi = lo for a key that is not the target (decode's rule), so a wrong key shows as an empty interval too.
import { packVocab } from "../../web/codec/vocab.js";
import { parseBody, SEGMENT_MAX } from "../../web/codec/container.js";

export class OracleError extends Error {}

export class OracleEngine {
  // segs[k] = { ev, plo, phi, mlo, mhi, d, L }: Number arrays over segment k's zip rows; vocab: packVocab's { inv, ok }
  // (or set later by setVocab, as unzip.js does)
  constructor({ segs, vocab = null, start = 151643, marker = 151669, maxRows = 4096, teacher = false }) {
    Object.assign(this, { segs, vocab, start, marker, maxRows, teacher });
    this.assigned = new Set();
    this.failAt = null;                  // test hook: step number (1-based) that throws
    this.calls = { step: 0, query: 0 };
    this.live = 0;                       // caches and head states not yet freed
  }

  setVocab(present) { this.vocab = packVocab(present); return this.vocab; }
  newRCache(slots, S, E) { this.live++; return { slots, S, E, seg: new Int32Array(slots).fill(-1), next: new Int32Array(slots) }; }
  freeRCache(c) { if (c.freed) throw new OracleError("cache freed twice"); c.freed = true; this.live--; }
  assign(c, slot, k) {
    if (this.teacher) {
      if (!(slot >= 0 && slot < c.slots)) throw new OracleError(`assign: slot ${slot} does not exist`);
      if (this.assigned.has(k)) throw new OracleError(`segment ${k} assigned twice`);
      const old = c.seg[slot];
      if (old >= 0 && c.next[slot] < this.segs[old].ev.length) throw new OracleError(`slot ${slot} reassigned before segment ${old} was fed (${c.next[slot]} of ${this.segs[old].ev.length})`);
      this.assigned.add(k);
      c.next[slot] = 0;
    }
    c.seg[slot] = k;
  }
  resetSlots(c, slots) { for (const s of slots) c.next[s] = 0; }
  assertAllFed() {
    for (let k = 0; k < this.segs.length; k++) {
      if (!this.segs[k].ev.length) continue;
      if (!this.assigned.has(k)) throw new OracleError(`segment ${k} was never assigned`);
      if ((this.fed?.[k] ?? 0) !== this.segs[k].ev.length) throw new OracleError(`segment ${k}: ${this.fed?.[k] ?? 0} of ${this.segs[k].ev.length} rows fed`);
    }
  }
  newHeadState(rows) { this.live++; return { rows, info: [] }; }
  freeHeadState(h) { if (h.freed) throw new OracleError("head state freed twice"); h.freed = true; this.live--; }

  step(c, { tok, slot, pos }, { h, keep = [], q = null } = {}) {
    this.calls.step++;
    const R = tok.length;
    if (R > this.maxRows) throw new OracleError(`${R} rows > maxRows ${this.maxRows}`);
    if (keep.length > h.rows) throw new OracleError(`keep ${keep.length} > head rows ${h.rows}`);
    if (this.failAt === this.calls.step) throw new OracleError(`injected failure at step ${this.calls.step}`);
    const good = new Uint8Array(R), bad = new Set();
    this.fed ??= new Int32Array(this.segs.length);
    for (let r = 0; r < R; r++) {
      const s = slot[r], k = this.teacher && !(s >= 0 && s < c.slots) ? -2 : c.seg[s], p = pos[r];
      if (k === -2) throw new OracleError(`row ${r}: slot ${s} does not exist`);
      if (this.teacher) {
        if (k < 0) throw new OracleError(`slot ${s} holds no segment`);
        const ev = this.segs[k].ev;
        if (p < c.next[s]) throw new OracleError(`slot ${s} (segment ${k}): position ${p} fed twice`);
        if (p > c.next[s]) throw new OracleError(`slot ${s} (segment ${k}): position ${p} fed before ${c.next[s]}`);
        if (p >= ev.length) throw new OracleError(`segment ${k}: position ${p} is past its ${ev.length} rows`);
        const want = p === 0 ? this.start : ev[p - 1];
        if (tok[r] !== want) throw new OracleError(`segment ${k} row ${p}: token ${tok[r]}, the true input is ${want}`);
        c.next[s] = p + 1; this.fed[k]++; good[r] = 1;
        continue;
      }
      if (k < 0) throw new OracleError(`slot ${s} holds no segment`);
      if (bad.has(s)) continue;                              // after a wrong draft: never consulted
      if (p > c.next[s]) throw new OracleError(`slot ${s}: a row at position ${p} before positions ${c.next[s]} .. ${p - 1} were fed`);
      const ev = this.segs[k].ev, want = p === 0 ? this.start : ev[p - 1];
      if (p <= ev.length && tok[r] === want) { good[r] = 1; c.next[s] = Math.max(c.next[s], p + 1); }
      else bad.add(s);
    }
    h.info = keep.map((r) => {
      const k = c.seg[slot[r]], p = pos[r];
      if (good[r] && this.segs[k].ev[p] === this.marker) throw new OracleError(`segment ${k}: row ${p} predicts the marker but is a predicting row`);
      return { good: good[r], k, p };
    });
    return q?.length ? this.query(h, q) : null;
  }

  query(h, q) {
    this.calls.query++;
    const { inv, ok } = this.vocab ?? {};
    const res = q.map((part) => {
      const n = part.key.length, r = new Int32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const inf = h.info[part.sel ? part.sel[i] : i];
        if (!inf) throw new OracleError(`query row ${part.sel?.[i]} was not kept`);
        const sg = this.segs[inf.k], x = inf.p, ev = sg.ev[x];
        let lo = sg.plo[x], hi = sg.phi[x];
        if (part.dl && inf.good) {
          const d = sg.d[x], L = sg.L[x], okd = d >= 0 && d < ok.length && ok[d] === 1 && L > 0;
          const wd = okd ? inv[d] : -1, wL = okd ? L : 0;
          if (inf.good && (part.dl[2 * i] !== wd || part.dl[2 * i + 1] !== wL))
            throw new OracleError(`segment ${inf.k} row ${x}: (d, L) = (${part.dl[2 * i]}, ${part.dl[2 * i + 1]}), the archive's is (${wd}, ${wL})`);
          lo = sg.mlo[x]; hi = sg.mhi[x];
        }
        if (part.mode === 1) {
          const key = part.key[i];
          r[i * 3] = key;
          if (!inf.good) { r[i * 3 + 1] = 0; r[i * 3 + 2] = 1 << 30; }
          else { r[i * 3 + 1] = lo; r[i * 3 + 2] = key === ev ? hi : lo; }
        } else {
          if (!inf.good) throw new OracleError(`segment ${inf.k} row ${x}: mode 0 on a row with a wrong context`);
          const b = part.key[i];
          if (!(lo <= b && b < hi)) throw new OracleError(`segment ${inf.k} row ${x}: b* ${b} outside the true event's [${lo}, ${hi})`);
          r[i * 3] = ev; r[i * 3 + 1] = lo; r[i * 3 + 2] = hi;
        }
      }
      return r;
    });
    return Promise.resolve(res);
  }
}

// The range-coded segments [{ payload, padding }] of a parsed archive's one model-coded input, whichever layout wrote it: the
// compact layout keeps them as parsed (mode 0); a version-2 archive stores the coder body whole (mode 1), as a compact input
// may, and parseBody reads it.
export function codedSegments(arch) {
  const C = arch.v2 ?? arch.compact;
  if (C.inputs.length !== 1) throw new OracleError(`one model-coded input expected, ${C.inputs.length} found`);
  const x = C.inputs[0];
  return x.segments ?? parseBody(x.body, arch.segment ?? SEGMENT_MAX).segs.map((s) => ({ payload: s.data, padding: s.padding }));
}

// segments of a golden dump for decode.js and the oracle: from zip_ev / zip_off (rows with markers) and the parsed archive
export function goldenSegments(g, payloads, marker = 151669) {
  const segs = [], osegs = [];
  for (let k = 0; k + 1 < g.zip_off.length; k++) {
    const a = g.zip_off[k], b = g.zip_off[k + 1], sl = (x) => (x ? x.slice(a, b) : null);
    const ev = sl(g.zip_ev), mk = [];
    let n = 0;
    for (const t of ev) { if (t === marker) mk.push(n); else n++; }
    segs.push({ n, data: payloads[k].payload, padding: payloads[k].padding, mk });
    osegs.push({ ev, plo: sl(g.zip_plo), phi: sl(g.zip_phi), mlo: sl(g.zip_mlo), mhi: sl(g.zip_mhi), d: sl(g.zip_d), L: sl(g.zip_L),
      events: ev.filter((t) => t !== marker) });
  }
  return { segs, osegs };
}
