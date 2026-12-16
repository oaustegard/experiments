// N-gram mixture tests (U7). Oracle: the reference's own output in test/golden-arch/G*/ (zip_d, zip_L, zip_mlo, zip_mhi:
// ngram_mix.zip_rows and mixed_bounds_np as mac/coder.py _mixed calls them), plus a BigInt transliteration of the
// reference's _zip_rows (wrapping int64 by BigInt.asIntN) that the u32-limb implementation must equal on every row.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseNpy } from "../../web/codec/npy.js";
import { Tracker, zipRows, mixedBounds, qm, limbs, tbits, ORDERS, TABLES } from "../../web/codec/nmix.js";
import { headerOf } from "./golden.js";

const GOLD = fileURLToPath(new URL("../golden-arch/", import.meta.url));

// ---- the BigInt oracle ----------------------------------------------------------------------------------------------

const W64 = (v) => BigInt.asIntN(64, v);
const HBB = 1000003n;
const PWB = Array.from(ORDERS, (m) => W64(HBB ** BigInt(m)));

function slotBig(key, mask) {                                  // ngram_mix._slot
  let x = key ^ ((key >> 33n) & 2147483647n);
  x = W64(x * -49064778989728563n);
  x = x ^ ((x >> 33n) & 2147483647n);
  return Number(x & BigInt(mask));
}

// ngram_mix._zip_rows for one segment, wrapping int64 in BigInt64Array
function zipRowsBig(events, marker, segment, table) {
  const n = events.length, tb = tbits(segment), mask = (1 << tb) - 1;
  const d = new Int32Array(n).fill(-1), L = new Int32Array(n);
  const tab = new Int16Array(6 * (mask + 1)), H = new BigInt64Array(n + 2), yc = new Int32Array(n + 1);
  const win = (i, o) => W64(H[i] - W64(H[i - ORDERS[o]] * PWB[o]));
  let i = 0;
  for (let r = 0; r < n; r++) {
    const y = events[r];
    if (y === marker) continue;
    for (let o = 0; o < 6; o++) {
      const m = ORDERS[o];
      if (m > i) continue;
      const w = win(i, o);
      const v = tab[o * (mask + 1) + slotBig(W64(w * 31n + BigInt(m)), mask)] - 1;
      if (v >= 0 && v >= m && win(v, o) === w) {
        const dist = i - v;
        d[r] = yc[v]; L[r] = table[o * 3 + (dist > 256 ? 1 : 0) + (dist > 2048 ? 1 : 0)];
        break;
      }
    }
    for (let o = 0; o < 6; o++) {
      const m = ORDERS[o];
      if (m > i) continue;
      tab[o * (mask + 1) + slotBig(W64(win(i, o) * 31n + BigInt(m)), mask)] = i + 1;
    }
    yc[i] = y;
    H[i + 1] = W64(H[i] * HBB + BigInt(y) + 1n);
    i++;
  }
  return { d, L };
}

// ---- helpers --------------------------------------------------------------------------------------------------------

function rng(seed) {                                           // mulberry32
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const npy = (dir, name) => parseNpy(new Uint8Array(fs.readFileSync(path.join(dir, name + ".npy")))).data;
const nums = (a) => Int32Array.from(a, Number);
const nums64 = (a) => Float64Array.from(a, Number);              // plain bounds < 2^30

// the segment length of an archive: the first size tier that holds the input (gb.py _tier_pick), else the coder's 16384
function archiveSegment(meta) {
  const tiers = (meta.options.size_tiers || []).slice().sort((a, b) => a[0] - b[0]);
  for (const [mx, ov] of tiers) if (meta.bytes <= mx) return ov.segment ?? 16384;
  return 16384;
}

// cpu.py set_vpack: packed index of each present id in id order (absent ids: 0), presence, P
function vocabPack(present) {
  const inv = new Int32Array(present.length + 1), ok = new Uint8Array(present.length + 1);
  let P = 0;
  for (let id = 0; id < present.length; id++) if (present[id]) { inv[id] = P++; ok[id] = 1; }
  return { inv, ok, P };
}

// mac/coder.py _mixed's column / draft packing for one row
function packDraft(d, L, { inv, ok }) {
  const dc = Math.min(Math.max(d, 0), inv.length - 1);
  const good = d >= 0 && ok[dc] !== 0 && L > 0;
  return good ? [inv[dc], L] : [-1, 0];
}

function loadGolden() {
  const out = [];
  if (!fs.existsSync(GOLD)) return out;
  for (const name of fs.readdirSync(GOLD).sort()) {
    const dir = path.join(GOLD, name);
    if (!/^G\d+$/.test(name) || !fs.existsSync(path.join(dir, "zip_ev.npy"))) continue;
    const meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
    if (meta.options?.nmix == null) continue;
    const gb = new Uint8Array(fs.readFileSync(path.join(dir, "archive.gb")));
    const g = { name, meta, segment: archiveSegment(meta), table: TABLES[meta.options.nmix], marker: headerOf(meta, gb).marker ?? null };
    g.ev = nums(npy(dir, "zip_ev")); g.off = Array.from(npy(dir, "zip_off"), Number);
    g.d = nums(npy(dir, "zip_d")); g.L = nums(npy(dir, "zip_L"));
    g.plo = nums64(npy(dir, "zip_plo")); g.phi = nums64(npy(dir, "zip_phi"));
    g.mlo = nums64(npy(dir, "zip_mlo")); g.mhi = nums64(npy(dir, "zip_mhi"));
    g.present = npy(dir, "dec_present");
    out.push(g);
  }
  return out;
}
const GOLDEN = loadGolden();
const segs = (g) => g.off.slice(1).map((e, k) => [g.off[k], e]);
const ns = (ms, rows) => (ms * 1e6 / rows).toFixed(0);

// ---- tests ----------------------------------------------------------------------------------------------------------

test("goldens are present and consistent", (t) => {
  if (!GOLDEN.length) { t.skip(`no golden archive under ${GOLD}`); return; }
  for (const g of GOLDEN) {
    assert.ok(g.table, `${g.name}: nmix table id ${g.meta.options.nmix}`);
    assert.equal(g.off[0], 0); assert.equal(g.off.at(-1), g.ev.length);
    for (const [a, b] of segs(g)) assert.ok(b - a <= g.segment, `${g.name}: segment rows ${b - a} <= ${g.segment}`);
    t.diagnostic(`${g.name}: ${g.ev.length} rows, ${segs(g).length} segments, segment ${g.segment}, ${g.d.filter((v) => v >= 0).length} drafted rows`);
  }
});

test("zipRows reproduces zip_d and zip_L for every row of every segment", (t) => {
  if (!GOLDEN.length) { t.skip("no golden archive"); return; }
  for (const g of GOLDEN) {
    let rows = 0, drafted = 0;
    for (const [a, b] of segs(g)) {
      const { d, L } = zipRows(g.ev.subarray(a, b), g.marker, g.segment, g.table);
      for (let r = 0; r < b - a; r++) {
        assert.equal(d[r], g.d[a + r], `${g.name} row ${a + r}: draft`);
        assert.equal(L[r], g.L[a + r], `${g.name} row ${a + r}: weight`);
      }
      rows += b - a; drafted += d.filter((v) => v >= 0).length;
    }
    assert.equal(drafted, g.d.filter((v) => v >= 0).length);
    t.diagnostic(`${g.name}: ${rows} rows, ${drafted} drafted`);
  }
});

test("the BigInt oracle reproduces the goldens, and the limbs equal it on random streams", () => {
  for (const g of GOLDEN) {
    for (const [a, b] of segs(g)) {
      const { d, L } = zipRowsBig(g.ev.subarray(a, b), g.marker, g.segment, g.table);
      assert.deepEqual(d, g.d.subarray(a, b), `${g.name} oracle drafts`);
      assert.deepEqual(L, g.L.subarray(a, b), `${g.name} oracle weights`);
    }
  }
  const T = TABLES[1];
  const r = rng(7);
  let rows = 0, drafted = 0;
  for (const [alpha, n, segment] of [[2, 3000, 16], [3, 5000, 2048], [5, 6000, 2048], [40, 6000, 2048], [4, 20000, 16384], [3000, 8000, 8192], [50, 4000, 300]]) {
    const ev = Int32Array.from({ length: n }, () => Math.floor(r() * alpha) + (alpha > 1000 ? 100000 : 0));
    const marker = alpha > 2 ? ev[Math.floor(r() * n)] : -1;          // a token that occurs doubles as the marker
    const a = zipRows(ev, marker, segment, T), b = zipRowsBig(ev, marker, segment, T);
    assert.deepEqual(a.d, b.d, `alphabet ${alpha}, segment ${segment}: drafts`);
    assert.deepEqual(a.L, b.L, `alphabet ${alpha}, segment ${segment}: weights`);
    rows += n; drafted += a.d.filter((v) => v >= 0).length;
  }
  assert.ok(drafted > 0.5 * rows, "the random streams draft");
});

test("limb primitives equal BigInt.asIntN arithmetic", () => {
  const r = rng(11);
  const edge = [0n, 1n, -1n, 2n ** 31n, -(2n ** 31n), 2n ** 32n - 1n, 2n ** 32n, 2n ** 63n - 1n, -(2n ** 63n), 0x7fffffffn, 0x80000000n, 0xffff0000ffffn, 1000003n, -49064778989728563n];
  const rnd = () => {
    const bits = [8, 16, 31, 32, 33, 48, 63, 64][Math.floor(r() * 8)];
    let v = 0n;
    for (let k = 0; k < 4; k++) v = (v << 16n) | BigInt(Math.floor(r() * 65536));
    return W64(v >> BigInt(64 - bits)) * (r() < 0.5 ? 1n : -1n);
  };
  const vals = [...edge, ...Array.from({ length: 3000 }, rnd)];
  for (const a of vals) for (const b of edge) assert.equal(limbs.mul(a, b), W64(a * b), `mul ${a} * ${b}`);
  for (let k = 0; k < 20000; k++) {
    const a = vals[Math.floor(r() * vals.length)], b = vals[Math.floor(r() * vals.length)];
    assert.equal(limbs.mul(a, b), W64(a * b), `mul ${a} * ${b}`);
  }
  for (const w of vals) {
    for (const [m, tb] of [[1, 8], [32, 11], [8, 14], [4, 13]]) {
      assert.equal(limbs.cell(w, m, tb), slotBig(W64(w * 31n + BigInt(m)), (1 << tb) - 1), `cell ${w} ${m} ${tb}`);
    }
  }
  const ev = Int32Array.from({ length: 600 }, () => (r() < 0.2 ? Math.floor(r() * 2147483646) : Math.floor(r() * 156032)));
  const H = limbs.prefixHashes(ev);
  let hb = 0n;
  for (let i = 0; i < ev.length; i++) {
    assert.equal(H[i], hb, `prefix hash ${i}`);
    hb = W64(hb * HBB + BigInt(ev[i]) + 1n);
    for (let o = 0; o < 6; o++) if (ORDERS[o] <= i) assert.equal(limbs.window(ev.subarray(0, i + 1), i, o), W64(H[i] - W64(H[i - ORDERS[o]] * PWB[o])), `window ${i} order ${ORDERS[o]}`);
  }
});

test("mixedBounds reproduces zip_mlo and zip_mhi (plain bounds + zipRows' drafts, packed as mac/coder.py _mixed)", (t) => {
  if (!GOLDEN.length) { t.skip("no golden archive"); return; }
  for (const g of GOLDEN) {
    const pk = vocabPack(g.present);
    const Bq = 2 ** 30 - 2 * pk.P;
    let rows = 0, mixed = 0;
    for (const [a, b] of segs(g)) {
      const { d, L } = zipRows(g.ev.subarray(a, b), g.marker, g.segment, g.table);
      for (let r = 0; r < b - a; r++) {
        const row = a + r;
        const x = pk.inv[Math.min(Math.max(g.ev[row], 0), pk.inv.length - 1)];
        const [dp, Lp] = packDraft(d[r], L[r], pk);
        const [lo, hi] = mixedBounds(g.plo[row], g.phi[row], x, dp, Lp, Bq);
        assert.equal(lo, g.mlo[row], `${g.name} row ${row}: lo`);
        assert.equal(hi, g.mhi[row], `${g.name} row ${row}: hi`);
        rows++; if (Lp > 0 && (lo !== g.plo[row] || hi !== g.phi[row])) mixed++;
      }
    }
    assert.ok(mixed > 0 || rows < 100, `${g.name}: some rows changed by the mixture`);
    t.diagnostic(`${g.name}: ${rows} rows, ${mixed} changed by the mixture, P = ${pk.P}`);
  }
});

test("qm: L = 0 and no draft are the plain CDF; the draft column gains R", () => {
  const Bq = 2 ** 30 - 2 * 155739;
  for (const [A, j] of [[0, 1], [12345, 7], [2 ** 30 - 3, 155738], [Bq, 155739]]) {
    assert.equal(qm(A, j, -1, 0, Bq), A + 2 * j);
    assert.equal(qm(A, j, -1, 30000, Bq), A + 2 * j);           // d < 0 forces L = 0
    assert.equal(qm(A, j, 5, 0, Bq), A + 2 * j);
  }
  assert.equal(qm(100, 0, 5, 30000, Bq), 0);
  const A = 1e9, L = 65535;
  assert.equal(qm(A, 3, 5, L, Bq), A - Math.floor(A * L / 65536) + 6);
  assert.equal(qm(A, 9, 5, L, Bq), A - Math.floor(A * L / 65536) + 18 + Math.floor(Bq * L / 65536));
  assert.equal(qm(Bq, 155739, 5, L, Bq), Bq - Math.floor(Bq * L / 65536) + 2 * 155739 + Math.floor(Bq * L / 65536));  // Q'(P) = TOTAL
  assert.equal(qm(Bq, 155739, 5, L, Bq), 2 ** 30);
  assert.equal(qm(-5, 2, 1, 40000, Bq), -5 - Math.floor(-5 * 40000 / 65536) + 4 + Math.floor(Bq * 40000 / 65536));   // >> 16 floors
});

// the stepped Tracker against zipRows: events of a segment (markers out), steps of nr rows with drafts from the true next events
function steppedRows(tr, events, nrOf) {
  const n = events.length, d = new Int32Array(n), L = new Int32Array(n);
  tr.reset();
  let p = 0, prev = [];
  for (let s = 0; p < n; s++) {
    const nr = Math.min(nrOf(s), n - p);
    const res = tr.step(prev, events.subarray(p, p + nr - 1), nr);
    for (let j = 0; j < nr; j++) { d[p + j] = res.d[j]; L[p + j] = res.L[j]; }
    prev = events.subarray(p, p + nr);
    p += nr;
  }
  return { d, L };
}

const eventsOf = (ev, marker, a, b) => ev.subarray(a, b).filter((v) => v !== marker);
const rowsOfEvents = (ev, marker, a, b) => { const out = []; for (let r = a; r < b; r++) if (ev[r] !== marker) out.push(r); return out; };

test("the stepped Tracker (1, 2, 3, 4 rows per step, drafts from the true next events) gives zipRows' (d, L)", (t) => {
  if (!GOLDEN.length) { t.skip("no golden archive"); return; }
  for (const g of GOLDEN) {
    for (const nr of [1, 2, 3, 4]) {
      const tr = new Tracker({ segment: g.segment, table: g.table });          // one tracker, reset per segment (a slot reused)
      let rows = 0;
      for (const [a, b] of segs(g)) {
        const events = eventsOf(g.ev, g.marker, a, b), rr = rowsOfEvents(g.ev, g.marker, a, b);
        const got = steppedRows(tr, events, () => nr);
        for (let k = 0; k < events.length; k++) {
          assert.equal(got.d[k], g.d[rr[k]], `${g.name} steps of ${nr}, event ${k} (row ${rr[k]}): draft`);
          assert.equal(got.L[k], g.L[rr[k]], `${g.name} steps of ${nr}, event ${k} (row ${rr[k]}): weight`);
        }
        rows += events.length;
      }
      t.diagnostic(`${g.name}: steps of ${nr}: ${rows} rows equal`);
    }
  }
});

test("the stepped Tracker with packed columns gives the packed (d, L) of zipRows", (t) => {
  if (!GOLDEN.length) { t.skip("no golden archive"); return; }
  for (const g of GOLDEN) {
    const pk = vocabPack(g.present);
    const tr = new Tracker({ segment: g.segment, table: g.table, inv: pk.inv, ok: pk.ok });
    for (const [a, b] of segs(g)) {
      const events = eventsOf(g.ev, g.marker, a, b), rr = rowsOfEvents(g.ev, g.marker, a, b);
      const got = steppedRows(tr, events, (s) => 1 + (s % 4));
      for (let k = 0; k < events.length; k++) {
        const [dp, Lp] = packDraft(g.d[rr[k]], g.L[rr[k]], pk);
        assert.deepEqual([got.d[k], got.L[k]], [dp, Lp], `${g.name} event ${k} (row ${rr[k]})`);
      }
    }
  }
});

test("random streams: stepped Tracker with partly wrong drafts equals zipRows on every used row", () => {
  const T = TABLES[1];
  const r = rng(23);
  let used = 0, wrongSteps = 0;
  for (const [alpha, n, segment] of [[2, 3000, 16], [3, 4000, 2048], [4, 4000, 300], [12, 6000, 2048], [60, 4000, 2048], [3, 20000, 16384]]) {
    const ev = Int32Array.from({ length: n }, () => Math.floor(r() * alpha));
    const want = zipRows(ev, -1, segment, T);
    const tr = new Tracker({ segment, table: T, maxEvents: n });
    tr.reset();
    let p = 0, prev = [];
    while (p < n) {
      const nr = Math.min(1 + Math.floor(r() * 4), n - p);
      const drafts = Array.from(ev.subarray(p, p + nr - 1));
      let c = nr - 1;                                          // leading correct drafts
      if (nr > 1 && r() < 0.4) { c = Math.floor(r() * (nr - 1)); drafts[c] = (drafts[c] + 1 + Math.floor(r() * 3)) % (alpha + 2); wrongSteps++; }
      const res = tr.step(prev, drafts, nr);
      for (let j = 0; j <= c; j++) {                           // rows 0 .. c are used
        assert.equal(res.d[j], want.d[p + j], `alphabet ${alpha}, event ${p + j}: draft`);
        assert.equal(res.L[j], want.L[p + j], `alphabet ${alpha}, event ${p + j}: weight`);
        used++;
      }
      if (c + 1 < nr && nr > 1 && drafts[c] === ev[p + c]) throw new Error("test bug: draft not wrong");
      prev = ev.subarray(p, p + c + 1);                        // c accepted drafts and the searched event
      p += c + 1;
    }
  }
  assert.ok(used > 15000 && wrongSteps > 100, `used ${used}, wrong steps ${wrongSteps}`);
});

test("many short segments (constant runs, two symbols): every pending-insert boundary near a segment's start", () => {
  const T = TABLES[1], r = rng(31);
  const tr = new Tracker({ segment: 2048, table: T, maxEvents: 80 });
  let used = 0, drafted = 0;
  for (let k = 0; k < 600; k++) {
    const alpha = 1 + (k % 3), n = 3 + Math.floor(r() * 70);
    const ev = Int32Array.from({ length: n }, () => Math.floor(r() * alpha));
    const want = zipRows(ev, -1, 2048, T);
    tr.reset();
    let p = 0, prev = [];
    while (p < n) {
      const nr = Math.min(1 + Math.floor(r() * 4), n - p);
      const drafts = Array.from(ev.subarray(p, p + nr - 1));
      let c = nr - 1;
      if (nr > 1 && r() < 0.3) { c = Math.floor(r() * (nr - 1)); drafts[c] = alpha; }        // a token no event holds
      const res = tr.step(prev, drafts, nr);
      for (let j = 0; j <= c; j++) {
        assert.equal(res.d[j], want.d[p + j], `segment ${k} (alphabet ${alpha}), event ${p + j}: draft`);
        assert.equal(res.L[j], want.L[p + j], `segment ${k}, event ${p + j}: weight`);
        used++; if (want.d[p + j] >= 0) drafted++;
      }
      prev = ev.subarray(p, p + c + 1);
      p += c + 1;
    }
  }
  assert.ok(used > 10000 && drafted > 0.8 * used, `used ${used}, drafted ${drafted}`);
});

test("packed columns: a draft absent from the vocabulary, or beyond it, is no draft", () => {
  const T = TABLES[1], r = rng(41);
  const inv = Int32Array.from({ length: 40 }, (_, i) => 3 * i + 1), ok = Uint8Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? 0 : 1));
  const pk = { inv, ok };
  for (const [alpha, n] of [[12, 3000], [60, 4000]]) {                  // alphabet 60 reaches ids past inv's 40 entries
    const ev = Int32Array.from({ length: n }, () => Math.floor(r() * alpha));
    const want = zipRows(ev, -1, 2048, T);
    const tr = new Tracker({ segment: 2048, table: T, inv, ok, maxEvents: n });
    const got = steppedRows(tr, ev, (s) => 1 + (s % 4));
    let dropped = 0;
    for (let i = 0; i < n; i++) {
      const dc = Math.min(Math.max(want.d[i], 0), inv.length - 1);
      const good = want.d[i] >= 0 && want.d[i] < inv.length && ok[dc] !== 0 && want.L[i] > 0;
      assert.deepEqual([got.d[i], got.L[i]], good ? [inv[want.d[i]], want.L[i]] : [-1, 0], `alphabet ${alpha}, event ${i}`);
      if (want.d[i] >= 0 && !good) dropped++;
    }
    assert.ok(dropped > 50, `alphabet ${alpha}: ${dropped} drafts dropped`);
  }
});

test("a new segment resets the slot: the tracker matches a fresh one", () => {
  const T = TABLES[1], r = rng(5);
  const tr = new Tracker({ segment: 2048, table: T });
  for (let k = 0; k < 4; k++) {
    const ev = Int32Array.from({ length: 700 + k * 300 }, () => Math.floor(r() * 6));
    const want = zipRows(ev, -1, 2048, T);
    const got = steppedRows(tr, ev, (s) => 1 + (s % 3));
    assert.deepEqual(got.d, want.d); assert.deepEqual(got.L, want.L);
  }
});

test("bad input is refused", () => {
  const T = TABLES[1];
  assert.throws(() => new Tracker({ segment: 1, table: T }), RangeError);
  assert.throws(() => new Tracker({ segment: 20000, table: T }), RangeError);
  assert.throws(() => new Tracker({ segment: 2048, table: T.slice(1) }), RangeError);
  assert.throws(() => new Tracker({ segment: 2048, table: T.map((v) => v + 65536) }), RangeError);
  assert.throws(() => new Tracker({ segment: 2048, table: T, inv: new Int32Array(4) }), RangeError);
  const tr = new Tracker({ segment: 16, table: T });
  tr.reset();
  assert.throws(() => tr.commit(new Array(17).fill(1)), RangeError);
  assert.throws(() => tr.commit([-1]), RangeError);
  assert.throws(() => tr.commit([1.5]), RangeError);
  assert.throws(() => tr.rows([], 0), RangeError);
  assert.throws(() => tr.rows([], 2), RangeError);
  assert.throws(() => tr.rows([1, 2], 17), RangeError);
  assert.throws(() => zipRows([1, -4], 9, 2048, T.slice(2)), RangeError);
  assert.throws(() => zipRows([1, -4], 9, 2048, T), RangeError);
});

test("ns per row", (t) => {
  const T = TABLES[1], r = rng(99);
  const n = 16384;
  // a low-entropy stream, the kind of text the mixture exists for: phrases drawn from a small pool, with noise
  const pool = Array.from({ length: 40 }, () => Array.from({ length: 4 + Math.floor(r() * 20) }, () => Math.floor(r() * 3000)));
  const ev = new Int32Array(n);
  for (let i = 0; i < n;) { const ph = pool[Math.floor(r() * pool.length)]; for (const v of ph) if (i < n) ev[i++] = r() < 0.9 ? v : Math.floor(r() * 150000); }
  const reps = 20;
  let t0 = performance.now(), keep;
  for (let k = 0; k < reps; k++) keep = zipRows(ev, -1, 16384, T);
  const zipMs = performance.now() - t0;
  const want = zipRows(ev, -1, 16384, T);
  assert.deepEqual(keep.d, want.d);
  const drafted = want.d.filter((v) => v >= 0).length;
  t.diagnostic(`zipRows (limbs): ${ns(zipMs, reps * n)} ns/row, ${n} rows, ${drafted} drafted`);
  for (const nr of [1, 2, 3, 4]) {
    const tr = new Tracker({ segment: 16384, table: T });
    t0 = performance.now();
    for (let k = 0; k < 10; k++) steppedRows(tr, ev, () => nr);
    t.diagnostic(`Tracker steps of ${nr} rows (limbs): ${ns(performance.now() - t0, 10 * n)} ns/row`);
  }
  const small = ev.subarray(0, 4096);
  t0 = performance.now();
  for (let k = 0; k < 3; k++) zipRowsBig(small, -1, 16384, T);
  t.diagnostic(`zipRows (BigInt oracle): ${ns(performance.now() - t0, 3 * small.length)} ns/row`);
  t.diagnostic(`zipRows (limbs, same 4096 rows): ${ns((() => { const s = performance.now(); for (let k = 0; k < 3; k++) zipRows(small, -1, 16384, T); return performance.now() - s; })(), 3 * small.length)} ns/row`);
});
