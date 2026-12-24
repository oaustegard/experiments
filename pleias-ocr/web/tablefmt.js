// Port of pleias_ocr/_vendor/tablefmt.py (table output format v2): build() turns the table lines, their
// row, column and cell groups into a full R x C grid. Line by line: the names, the loop order and the
// odd rules of upstream are kept. Dead switches of upstream are left out (BAND_ROWS, FUSE, STUB_DOWN,
// strict_groups, the _fuse helper).
//
// Conventions: lines is a Map(int -> {bbox: [x0,y0,x1,y1], text}); group keys are strings ("g", or "g,j"
// after _split, as Python's tuple keys); occ is keyed by "r,k"; hr is {w, h, data} (row-major, h rows of w)
// or null; cspan / rspan are Maps (int -> int) or null.

import { strip as pyStrip, split as pySplit } from "./pytext.js";

const EXT = 0.6;

// CPython ties on tuple keys: the number of sort-key ties met in build (printed by run/check_text.mjs)
export const TIES = { tuple: 0, int: 0 };

const rint = (v) => (v + 6755399441055744) - 6755399441055744;   // round half to even, as round()
const trunc = (v) => Math.trunc(v);

// statistics.median
export function median(v) {
  const s = v.slice().sort((a, b) => a - b);
  const n = s.length;
  if (!n) throw new Error("median of no data");
  const m = n >> 1;
  return n % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const K = (r, k) => `${r},${k}`;

// group keys as strings: Python keeps ints and tuples apart; strings keep them apart too
const asKeyMap = (m) => new Map([...m].map(([k, v]) => [k, String(v)]));

function _split(idx, key, other, lines, cellg, axis) {
  const [loI, hiI] = axis === 1 ? [1, 3] : [0, 2];
  const nw = new Map(key);
  for (const g of new Set(idx.map((i) => key.get(i)))) {
    const mem = idx.filter((i) => key.get(i) === g);
    const cb = new Map();
    for (const i of mem) {
      const b = lines.get(i).bbox;
      if (!cb.has(cellg.get(i))) cb.set(cellg.get(i), [b[loI], b[hiI], new Set(), []]);
      const c = cb.get(cellg.get(i));
      c[0] = Math.min(c[0], b[loI]); c[1] = Math.max(c[1], b[hiI]);
      c[2].add(other.get(i)); c[3].push(i);
    }
    const ks = [...cb.keys()];
    const st = new Set();
    for (let a = 0; a < ks.length; a++) {
      for (let b = a + 1; b < ks.length; b++) {
        const A = cb.get(ks[a]), Bc = cb.get(ks[b]);
        if ([...A[2]].some((x) => Bc[2].has(x)) && Math.min(A[1], Bc[1]) - Math.max(A[0], Bc[0]) < 0.3 * Math.min(A[1] - A[0], Bc[1] - Bc[0])) {
          st.add(ks[a]); st.add(ks[b]);
        }
      }
    }
    if (!st.size) continue;
    const sub = [];
    const pairs = [...st].map((k) => [cb.get(k)[0], cb.get(k)[1]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    for (const [lo, hi] of pairs) {
      if (sub.length && sub[sub.length - 1][1] - lo >= 0.3 * Math.min(hi - lo, sub[sub.length - 1][1] - sub[sub.length - 1][0])) {
        sub[sub.length - 1][1] = Math.max(sub[sub.length - 1][1], hi);
      } else {
        sub.push([lo, hi]);
      }
    }
    if (sub.length < 2) continue;
    for (const [k, c] of cb) {
      const lo = c[0], hi = c[1], ii = c[3];
      const p = lo + Math.min(hi - lo, sub[0][1] - sub[0][0]) * 0.25;
      // min(range(len(sub)), key=...): the first minimum
      let j = 0, bestKey = Infinity;
      for (let q = 0; q < sub.length; q++) {
        const kq = sub[q][0] <= p && p <= sub[q][1] ? 0 : Math.min(Math.abs(p - sub[q][0]), Math.abs(p - sub[q][1]));
        if (kq < bestKey) { bestKey = kq; j = q; }
      }
      for (const i of ii) nw.set(i, `${g},${j}`);
    }
  }
  return nw;
}

const pct = (v, q) => {
  const s = v.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, trunc(rint(q * (s.length - 1)))))];
};

function _text(lines, mem) {
  const ls = mem.slice().sort((i, j) => ((lines.get(i).bbox[1] + lines.get(i).bbox[3]) / 2 - (lines.get(j).bbox[1] + lines.get(j).bbox[3]) / 2) || (lines.get(i).bbox[0] - lines.get(j).bbox[0]));
  const vis = [];
  for (const i of ls) {
    const b = lines.get(i).bbox;
    if (vis.length) {
      const v = vis[vis.length - 1];
      const y0 = Math.max(b[1], v[1]), y1 = Math.min(b[3], v[2]);
      if (y1 - y0 > 0.5 * Math.max(1, Math.min(b[3] - b[1], v[2] - v[1]))) {
        v[0].push(i); v[1] = Math.min(v[1], b[1]); v[2] = Math.max(v[2], b[3]);
        continue;
      }
    }
    vis.push([[i], b[1], b[3]]);
  }
  const out = [];
  for (const [v] of vis) {
    let t = v.slice().sort((i, j) => lines.get(i).bbox[0] - lines.get(j).bbox[0])
      .map((i) => pyStrip(String(lines.get(i).text || ""))).join(" ");
    t = pySplit(t).join(" ");
    if (t) out.push(t);
  }
  return out.join("\n");
}

function _dissolve(idx, key, lines, cellg, axis) {
  const [loI, hiI] = axis === 1 ? [1, 3] : [0, 2];
  const cells = new Map();
  for (const i of idx) {
    const b = lines.get(i).bbox;
    const ck = JSON.stringify([key.get(i), cellg.get(i)]);
    if (!cells.has(ck)) cells.set(ck, [b[loI], b[hiI], [], key.get(i)]);
    const c = cells.get(ck);
    c[0] = Math.min(c[0], b[loI]); c[1] = Math.max(c[1], b[hiI]); c[2].push(i);
  }
  const byg = new Map();
  for (const c of cells.values()) {
    if (!byg.has(c[3])) byg.set(c[3], []);
    byg.get(c[3]).push(c);
  }
  const core = new Map();
  for (const [g, cs] of byg) {
    if (cs.length >= 3) core.set(g, [median(cs.map((c) => c[0])), median(cs.map((c) => c[1]))]);
  }
  const nw = new Map(key);
  for (const [g, cs] of byg) {
    if (cs.length > 2) continue;
    const tgt = [];
    let ok = true;
    for (const c of cs) {
      const m = (c[0] + c[1]) / 2;
      const t = [...core.entries()].filter(([h, [a, b]]) => h !== g && a <= m && m <= b).map(([h]) => h);
      if (!t.length) { ok = false; break; }
      tgt.push([c, t[0]]);
    }
    if (ok) {
      for (const [c, t] of tgt) for (const i of c[2]) nw.set(i, t);
    }
  }
  return nw;
}

function _deskew(lines, idx, rowg) {
  const B = (i) => lines.get(i).bbox;
  const lh = median(idx.map((i) => B(i)[3] - B(i)[1])) || 1.0;
  const sl = [];
  const by = new Map();
  for (const i of idx) {
    if (!by.has(rowg.get(i))) by.set(rowg.get(i), []);
    by.get(rowg.get(i)).push(i);
  }
  for (const mem of by.values()) {
    if (mem.length < 3) continue;
    const xs = mem.map((i) => (B(i)[0] + B(i)[2]) / 2), ys = mem.map((i) => (B(i)[1] + B(i)[3]) / 2);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const vx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    if (vx > (2 * lh) ** 2 * xs.length) {
      sl.push(xs.reduce((a, x, q) => a + (x - mx) * (ys[q] - my), 0) / vx);
    }
  }
  if (sl.length < 3) return lines;
  const s = median(sl);
  if (Math.abs(s) < 0.01 || sl.filter((v) => Math.abs(v - s) < Math.max(0.01, 0.3 * Math.abs(s))).length < 0.6 * sl.length) return lines;
  const out = new Map();
  for (const i of idx) {
    const [x0, y0, x1, y1] = B(i);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const dx = s * cy, dy = -s * cx;
    out.set(i, { ...lines.get(i), bbox: [x0 + dx, y0 + dy, x1 + dx, y1 + dy] });
  }
  return out;
}

function maxZeroRun(arr, thr = 0.35) {
  let mx = 0, cur = 0;
  for (const v of arr) {
    if (v <= thr) { cur++; if (cur > mx) mx = cur; } else cur = 0;
  }
  return mx;
}

// hr: {w, h, data}; the column maxima over rows [iy0, iy1) x [ix0, ix1)
function colMax(hr, x0, x1, y0, y1) {
  const W = hr.w, H = hr.h;
  const ix0 = Math.max(0, trunc(x0)), ix1 = Math.min(W, trunc(x1));
  const iy0 = Math.max(0, trunc(y0)), iy1 = Math.min(H, trunc(y1));
  const prof = [];
  for (let x = ix0; x < ix1; x++) {
    let m = -Infinity;
    for (let y = iy0; y < iy1; y++) m = Math.max(m, hr.data[y * W + x]);
    prof.push(m);
  }
  return { prof, ix0, ix1, iy0, iy1 };
}

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

function _hasCmidrule(hr, x0, x1, y0, y1) {
  if (hr === null || y1 <= y0 || x1 <= x0) return false;
  const { prof, ix0, ix1, iy0, iy1 } = colMax(hr, x0, x1, y0, y1);
  if (ix1 - ix0 < 4 || iy1 <= iy0) return false;
  return mean(prof) >= 0.85 && maxZeroRun(prof, 0.35) <= 3;
}

function _isFullRule(hr, XE, NC, y0, y1) {
  if (hr === null || y1 <= y0 || NC < 2) return false;
  const ix0 = Math.max(0, trunc(XE.get(1)[0]));
  const ix1 = Math.min(hr.w, trunc(XE.get(NC - 1)[1]));
  const iy0 = Math.max(0, trunc(y0)), iy1 = Math.min(hr.h, trunc(y1));
  if (ix1 - ix0 < 20 || iy1 <= iy0) return false;
  const { prof } = colMax(hr, ix0, ix1, y0, y1);
  return mean(prof) >= 0.92 && maxZeroRun(prof, 0.35) <= 4;
}

// build(lines, idx, rowg, colg, cellg, isHead, hr, cspan, rspan)
export function build(lines0, idx0, rowg0, colg0, cellg0, isHead, hr = null, cspanPred = null, rspanPred = null) {
  const idx = idx0.slice();
  if (!idx.length) return null;
  const orig = lines0;
  const hrMap = hr;
  let lines = _deskew(lines0, idx, asKeyMap(rowg0));
  const rowgS = asKeyMap(rowg0), colgS = asKeyMap(colg0), cellgS = asKeyMap(cellg0);
  const B = (i) => lines.get(i).bbox;
  let rowg = _split(idx, rowgS, colgS, lines, cellgS, 1);
  let colg = _split(idx, colgS, rowg, lines, cellgS, 0);
  rowg = _split(idx, rowg, colg, lines, cellgS, 1);
  colg = _dissolve(idx, colg, lines, cellgS, 0);
  rowg = _dissolve(idx, rowg, lines, cellgS, 1);
  const cellg = cellgS;

  const topOf = (key, g, lo) => Math.min(...idx.filter((i) => key.get(i) === g).map((i) => B(i)[lo]));
  const rkSet = [...new Set(idx.map((i) => rowg.get(i)))];
  const rkKey = new Map(rkSet.map((g) => [g, topOf(rowg, g, 1)]));
  const rk = rkSet.slice().sort((p, q) => rkKey.get(p) - rkKey.get(q));
  const ckSet = [...new Set(idx.map((i) => colg.get(i)))];
  const ckKey = new Map(ckSet.map((g) => [g, topOf(colg, g, 0)]));
  const ck = ckSet.slice().sort((p, q) => ckKey.get(p) - ckKey.get(q));
  for (const [keys, kmap] of [[rk, rkKey], [ck, ckKey]]) {
    for (let q = 1; q < keys.length; q++) {
      if (kmap.get(keys[q]) === kmap.get(keys[q - 1])) {
        TIES[keys[q].includes(",") || keys[q - 1].includes(",") ? "tuple" : "int"]++;
      }
    }
  }
  const ri = new Map(rk.map((g, k) => [g, k])), ki = new Map(ck.map((g, k) => [g, k]));
  const NR = rk.length, NC = ck.length;
  const lh = median(idx.map((i) => B(i)[3] - B(i)[1])) || 1.0;
  const tol = 0.15 * lh;
  const grp = new Map();
  for (const i of idx) {
    if (!grp.has(cellg.get(i))) grp.set(cellg.get(i), []);
    grp.get(cellg.get(i)).push(i);
  }
  const isH = (i) => Boolean(isHead(i));
  let cells = [];
  for (const mem of grp.values()) {
    const rs = mem.map((i) => ri.get(rowg.get(i))), cs = mem.map((i) => ki.get(colg.get(i)));
    const box = [Math.min(...mem.map((i) => B(i)[0])), Math.min(...mem.map((i) => B(i)[1])),
      Math.max(...mem.map((i) => B(i)[2])), Math.max(...mem.map((i) => B(i)[3]))];
    const pos = new Map();
    for (const i of mem) pos.set(K(ri.get(rowg.get(i)), ki.get(colg.get(i))), [ri.get(rowg.get(i)), ki.get(colg.get(i))]);
    cells.push({ mem: mem.slice(), pos, r0: Math.min(...rs), r1: Math.max(...rs), c0: Math.min(...cs), c1: Math.max(...cs), box });
  }
  // 2. primary placement, smallest first
  const occ = new Map();
  let nOv = 0;
  const placed = [];
  const sortedPos = (pos) => [...pos.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  cells = cells.slice().sort((c, d) => ((c.r1 - c.r0 + 1) * (c.c1 - c.c0 + 1) - (d.r1 - d.r0 + 1) * (d.c1 - d.c0 + 1))
    || (c.box[1] - d.box[1]) || (c.box[0] - d.box[0]));
  for (const c of cells) {
    let rect = [];
    for (let r = c.r0; r <= c.r1; r++) for (let k = c.c0; k <= c.c1; k++) rect.push([r, k]);
    if (rect.some(([r, k]) => occ.has(K(r, k)))) {
      nOv++;
      const free = sortedPos(c.pos).filter(([r, k]) => !occ.has(K(r, k)));
      if (!free.length) {                                   // all its line positions taken: its lines join the occupant
        const o = occ.get(K(...sortedPos(c.pos)[0]));
        o.mem = o.mem.concat(c.mem);
        o.box = [Math.min(o.box[0], c.box[0]), Math.min(o.box[1], c.box[1]), Math.max(o.box[2], c.box[2]), Math.max(o.box[3], c.box[3])];
        continue;
      }
      const r0 = Math.min(...free.map((p) => p[0])), r1 = Math.max(...free.map((p) => p[0]));
      const c0 = Math.min(...free.map((p) => p[1])), c1 = Math.max(...free.map((p) => p[1]));
      rect = [];
      for (let r = r0; r <= r1; r++) for (let k = c0; k <= c1; k++) rect.push([r, k]);
      if (rect.some(([r, k]) => occ.has(K(r, k)))) {
        [c.r0, c.c0] = free[0]; c.r1 = c.r0; c.c1 = c.c0; rect = [free[0]];
      } else {
        Object.assign(c, { r0, r1, c0, c1 });
      }
    }
    for (const [r, k] of rect) occ.set(K(r, k), c);
    placed.push(c);
  }
  cells = placed;

  // band extents from single-band cells, robust percentiles
  const extents = (axis) => {
    const n = axis === 0 ? NC : NR;
    const a0 = axis === 0 ? "c0" : "r0", a1 = axis === 0 ? "c1" : "r1";
    const [loI, hiI] = axis === 0 ? [0, 2] : [1, 3];
    const cen = new Map();
    for (let k = 0; k < n; k++) {
      let m = cells.filter((c) => c[a0] === k && c[a1] === k);
      if (!m.length) m = cells.filter((c) => c[a0] === k);
      cen.set(k, m.length ? median(m.map((c) => (c.box[loI] + c.box[hiI]) / 2)) : null);
    }
    const ext = new Map();
    for (let k = 0; k < n; k++) {
      let m = cells.filter((c) => c[a0] === k && c[a1] === k);
      const m2 = m.filter((c) => !(cen.get(k + 1) != null && c.box[hiI] > cen.get(k + 1)) && !(cen.get(k - 1) != null && c.box[loI] < cen.get(k - 1)));
      m = m2.length ? m2 : m.length ? m : cells.filter((c) => c[a0] === k);
      if (!m.length) { ext.set(k, null); continue; }
      ext.set(k, [pct(m.map((c) => c.box[loI]), m.length >= 5 ? 0.2 : 0), pct(m.map((c) => c.box[hiI]), m.length >= 5 ? 0.8 : 1)]);
    }
    for (let k = 0; k < n; k++) {                          // band with no own cell: between its neighbours
      if (ext.get(k) == null) {
        let l = null, r = null;
        for (let j = k - 1; j >= 0; j--) if (ext.get(j)) { l = ext.get(j)[1]; break; }
        for (let j = k + 1; j < n; j++) if (ext.get(j)) { r = ext.get(j)[0]; break; }
        l = l != null ? l : (r != null ? r - lh : 0);
        r = r != null ? r : l + lh;
        ext.set(k, [l, Math.max(r, l + 1)]);
      }
    }
    return ext;
  };
  const XE = extents(0), YE = extents(1);

  const slots = (E) => {                                   // cell slots: band text extents widened to the gutter midpoints
    const n = E.size;
    const S = new Map();
    for (let k = 0; k < n; k++) {
      S.set(k, [k > 0 ? (E.get(k - 1)[1] + E.get(k)[0]) / 2 : E.get(k)[0], k + 1 < n ? (E.get(k)[1] + E.get(k + 1)[0]) / 2 : E.get(k)[1]]);
    }
    return S;
  };
  const XS = slots(XE), YS = slots(YE);

  const free = (strip, me) => strip.every(([r, k]) => !occ.has(K(r, k)) || occ.get(K(r, k)) === me);
  const occG = (r, k) => occ.get(K(r, k));

  // header rows: leading rows where most anchored cells are header
  const hd = (c) => c.mem.filter((i) => isH(i)).length * 2 >= c.mem.length;
  let h = 0;
  for (let r = 0; r < NR; r++) {
    const a = cells.filter((c) => c.r0 === r);
    if (a.length && a.filter(hd).length * 2 > a.length) h = r + 1;
    else break;
  }
  h = Math.max(h, ...cells.filter((c) => c.r0 < h).map((c) => c.r1 + 1), h);
  let nExt = 0;
  if (cspanPred !== null && NC >= 2) {                     // learned full-width band rows (cspan == 2)
    for (let r = 0; r < NR; r++) {
      const a = cells.filter((c) => c.r0 === r);
      if (a.length === 1 && a[0].r1 === r && range(NC).every((k) => [undefined, a[0]].includes(occG(r, k)))) {
        const c = a[0];
        if (c.mem.some((i) => (cspanPred.get(i) ?? 0) === 2)) {
          c.c0 = 0; c.c1 = NC - 1; nExt++;
          for (let k = 0; k < NC; k++) occ.set(K(r, k), c);
        }
      }
    }
  }

  for (const c of cells.slice().sort((p, q) => -(p.box[2] - p.box[0]) * (p.box[3] - p.box[1]) + (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]))) {
    for (const axis of [0, 1]) {
      const E = axis === 0 ? XE : YE, S = axis === 0 ? XS : YS;
      const a0 = axis === 0 ? "c0" : "r0", a1 = axis === 0 ? "c1" : "r1";
      const [loI, hiI] = axis === 0 ? [0, 2] : [1, 3];
      const n = axis === 0 ? NC : NR;
      const cc = (c.box[loI] + c.box[hiI]) / 2;
      const spanner = c.box[hiI] > E.get(c[a1])[1] + tol || c.box[loI] < E.get(c[a0])[0] - tol;
      for (const d of [1, -1]) {
        for (;;) {
          const j = d === 1 ? c[a1] + 1 : c[a0] - 1;
          if (!(0 <= j && j < n)) break;
          const strip = axis === 0 ? range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, j]) : range(c.c1 - c.c0 + 1).map((x) => [j, c.c0 + x]);
          if (axis === 1 && (c.r0 < h) !== (j < h)) break;     // header cells stay in the header block, body cells in the body
          if (!free(strip, c)) break;
          const [lo, hi] = E.get(j);
          const cover = Math.max(0, Math.min(hi, c.box[hiI]) - Math.max(lo, c.box[loI])) / Math.max(1e-6, hi - lo);
          const cur = Math.abs(cc - (S.get(c[a0])[0] + S.get(c[a1])[1]) / 2);
          const nw = Math.abs(cc - (d === 1 ? (S.get(c[a0])[0] + S.get(j)[1]) / 2 : (S.get(j)[0] + S.get(c[a1])[1]) / 2));
          const learnedCs = axis === 0 && cspanPred !== null && c.mem.some((i) => (cspanPred.get(i) ?? 0) >= 1);
          if (!(cover >= EXT || (spanner && nw < cur - 1e-6) || (learnedCs && nw < cur - 1e-6))) break;
          c[d === 1 ? a1 : a0] = j; nExt++;
          for (const [r, k] of strip) occ.set(K(r, k), c);
        }
      }
      while (spanner) {                                    // both sides at once: the cell sticks out of its span on both sides
        const jl = c[a0] - 1, jr = c[a1] + 1;
        if (jl < 0 || jr >= n || !(c.box[loI] < E.get(c[a0])[0] - tol && c.box[hiI] > E.get(c[a1])[1] + tol)) break;
        if (axis === 1 && ((c.r0 < h) !== (jl < h) || (c.r0 < h) !== (jr < h))) break;
        const st = axis === 0
          ? [jl, jr].flatMap((j) => range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, j]))
          : [jl, jr].flatMap((j) => range(c.c1 - c.c0 + 1).map((x) => [j, c.c0 + x]));
        if (!free(st, c)) break;
        c[a0] = jl; c[a1] = jr; nExt += 2;
        for (const [r, k] of st) occ.set(K(r, k), c);
      }
    }
  }
  // Phase 2A: in multi-row header blocks (h >= 2), super-headers (r < h - 1) extend horizontally first
  if (h >= 2) {
    for (let r = 0; r < h - 1; r++) {
      const yLoRule = YE.get(r)[1] - 0.15 * lh;
      const yHiRule = YE.get(r + 1)[0] + 0.15 * lh;
      const rowCells = cells.filter((c) => c.r0 <= r && r <= c.r1 && c.r1 < h - 1).sort((p, q) => p.c0 - q.c0);
      // Pass A: cmidrule-guided horizontal extension (only when rule is NOT a full-width midrule!)
      const fullR = hrMap !== null && yHiRule > yLoRule ? _isFullRule(hrMap, XE, NC, yLoRule, yHiRule) : false;
      if (hrMap !== null && yHiRule > yLoRule && !fullR) {
        for (const c of rowCells) {
          const isFl = Math.abs(c.box[0] - XE.get(c.c0)[0]) <= 0.6 * lh;
          for (const d of isFl ? [1] : [1, -1]) {
            for (;;) {
              const j = d === 1 ? c.c1 + 1 : c.c0 - 1;
              if (!(0 <= j && j < NC)) break;
              if (j === 0 && c.c0 > 0) break;
              const strip = range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, j]);
              if (!free(strip, c)) break;
              let rx0, rx1;
              if (d === 1) {
                rx0 = (XE.get(c.c1)[0] + XE.get(c.c1)[1]) / 2; rx1 = (XE.get(j)[0] + XE.get(j)[1]) / 2;
              } else {
                rx0 = (XE.get(j)[0] + XE.get(j)[1]) / 2; rx1 = (XE.get(c.c0)[0] + XE.get(c.c0)[1]) / 2;
              }
              if (_hasCmidrule(hrMap, rx0, rx1, yLoRule, yHiRule)) {
                if (d === 1) c.c1 = j; else c.c0 = j;
                nExt++;
                for (const [rr, k] of strip) occ.set(K(rr, k), c);
              } else break;
            }
          }
        }
      }
      // Pass B1: flush-left super-headers (>= 2 non-stub super-headers all flush-left with starting columns)
      const nonStub = rowCells.filter((c) => c.c0 > 0);
      if (nonStub.length >= 2 && nonStub.every((c) => Math.abs(c.box[0] - XE.get(c.c0)[0]) <= 0.8 * lh)) {
        for (const c of nonStub) {
          for (;;) {
            const j = c.c1 + 1;
            if (j >= NC) break;
            const strip = range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, j]);
            if (!free(strip, c) || occG(r + 1, j) === undefined) break;
            c.c1 = j; nExt++;
            for (const [rr, k] of strip) occ.set(K(rr, k), c);
          }
        }
      }
      // Pass B2: centred super-header extension (never steal leftward past a flush-left edge or a closer left neighbour)
      rowCells.forEach((c, ci) => {
        const cc = (c.box[0] + c.box[2]) / 2;
        const isFl = Math.abs(c.box[0] - XE.get(c.c0)[0]) <= 0.6 * lh;
        for (const d of isFl ? [1] : [1, -1]) {
          for (;;) {
            const j = d === 1 ? c.c1 + 1 : c.c0 - 1;
            if (!(0 <= j && j < NC)) break;
            if (j === 0 && c.c0 > 0) break;
            const strip = range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, j]);
            if (!free(strip, c) || occG(r + 1, j) === undefined) break;
            if (d === -1 && ci > 0) {
              const prev = rowCells[ci - 1];
              const jMid = (XS.get(j)[0] + XS.get(j)[1]) / 2;
              const prevCc = (prev.box[0] + prev.box[2]) / 2;
              if (Math.abs(jMid - prevCc) < Math.abs(jMid - cc)) break;
            }
            const curErr = Math.abs(cc - (XS.get(c.c0)[0] + XS.get(c.c1)[1]) / 2);
            const newMid = d === 1 ? (XS.get(c.c0)[0] + XS.get(j)[1]) / 2 : (XS.get(j)[0] + XS.get(c.c1)[1]) / 2;
            const newErr = Math.abs(cc - newMid);
            if (newErr < curErr - 0.05 * lh) {
              if (d === 1) c.c1 = j; else c.c0 = j;
              nExt++;
              for (const [rr, k] of strip) occ.set(K(rr, k), c);
            } else break;
          }
        }
        // also try symmetric +1 left and +1 right when centred over an odd number of columns (e.g. 3 cols)
        for (;;) {
          const jl = c.c0 - 1, jr = c.c1 + 1;
          if (jl < 1 || jr >= NC) break;
          const stl = range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, jl]);
          const str = range(c.r1 - c.r0 + 1).map((x) => [c.r0 + x, jr]);
          if (!(free(stl, c) && free(str, c) && occG(r + 1, jl) !== undefined && occG(r + 1, jr) !== undefined)) break;
          if (hrMap !== null && yHiRule > yLoRule && _hasCmidrule(hrMap, XE.get(jl)[0], XE.get(jr)[1], yLoRule, yHiRule)) {
            c.c0 = jl; c.c1 = jr; nExt += 2;
            for (const [rr, k] of stl.concat(str)) occ.set(K(rr, k), c);
            continue;
          }
          break;
        }
      });
    }
  }
  // header block: a free slot under a header cell extends it down
  for (let r = 1; r < h; r++) {
    for (let k = 0; k < NC; k++) {
      if (occG(r, k) === undefined && occG(r - 1, k) !== undefined) {
        const c = occG(r - 1, k);
        const strip = range(c.c1 - c.c0 + 1).map((x) => [r, c.c0 + x]);
        if (c.r1 === r - 1 && strip.every(([rr, kk]) => occG(rr, kk) === undefined)) {
          c.r1 = r; nExt++;
          for (const [rr, kk] of strip) occ.set(K(rr, kk), c);
        }
      }
    }
  }
  // Geometry-gated HEAD_UP: pull a row r+1 header cell up into row r only if it sits above row r+1's midline
  for (let r = h - 2; r >= 0; r--) {
    const yMidR = (YE.get(r)[1] + YE.get(r + 1)[0]) / 2;
    for (let k = 0; k < NC; k++) {
      const c = occG(r + 1, k);
      if (occG(r, k) === undefined && c !== undefined && c.r0 === r + 1) {
        if (c.box[1] >= yMidR - 0.15 * lh) continue;
        const strip = range(c.c1 - c.c0 + 1).map((x) => [r, c.c0 + x]);
        if (strip.every(([rr, kk]) => occG(rr, kk) === undefined)) {
          c.r0 = r; nExt++;
          for (const [rr, kk] of strip) occ.set(K(rr, kk), c);
        }
      }
    }
  }
  if (rspanPred !== null) {                                // learned multi-row spans (rspan == 1, any column)
    for (const c of cells.slice().sort((p, q) => p.r0 - q.r0)) {
      if (!c.mem.some((i) => (rspanPred.get(i) ?? 0) === 1)) continue;
      while (c.r1 + 1 < NR) {
        const r = c.r1 + 1;
        if ((c.r0 < h) !== (r < h)) break;
        const strip = range(c.c1 - c.c0 + 1).map((x) => [r, c.c0 + x]);
        const otherOcc = range(NC).some((k) => !(c.c0 <= k && k <= c.c1) && occG(r, k) !== undefined);
        if (!strip.every(([rr, kk]) => occG(rr, kk) === undefined) || !otherOcc) break;
        c.r1 = r; nExt++;
        for (const [rr, kk] of strip) occ.set(K(rr, kk), c);
      }
    }
  }
  // collapse rows / columns where no cell is anchored
  const keepR = range(NR).filter((r) => cells.some((c) => c.r0 === r) || !range(NC).some((k) => occG(r, k) !== undefined));
  const keepC = range(NC).filter((k) => cells.some((c) => c.c0 === k) || !range(NR).some((r) => occG(r, k) !== undefined));
  const rmap = new Map(keepR.map((r, i) => [r, i])), kmap = new Map(keepC.map((k, i) => [k, i]));
  const h2 = keepR.filter((r) => r < h).length;
  const out = [];
  const cover = new Map();
  for (const c of cells) {
    const r0 = rmap.get(c.r0), c0 = kmap.get(c.c0);
    const r1 = Math.max(...keepR.filter((r) => c.r0 <= r && r <= c.r1).map((r) => rmap.get(r)));
    const c1 = Math.max(...keepC.filter((k) => c.c0 <= k && k <= c.c1).map((k) => kmap.get(k)));
    out.push({
      row: r0, col: c0, row_span: r1 - r0 + 1, col_span: c1 - c0 + 1, text: _text(lines, c.mem),
      lines: c.mem.slice().sort((p, q) => p - q),
      bbox_px: [Math.min(...c.mem.map((i) => orig.get(i).bbox[0])), Math.min(...c.mem.map((i) => orig.get(i).bbox[1])),
        Math.max(...c.mem.map((i) => orig.get(i).bbox[2])), Math.max(...c.mem.map((i) => orig.get(i).bbox[3]))],
      is_header: r0 < h2 || hd(c), empty: false,
    });
  }
  const R2 = keepR.length, C2 = keepC.length;
  for (const c of out) {
    for (let r = c.row; r < c.row + c.row_span; r++) {
      for (let k = c.col; k < c.col + c.col_span; k++) cover.set(K(r, k), (cover.get(K(r, k)) || 0) + 1);
    }
  }
  for (let r = 0; r < R2; r++) {
    for (let k = 0; k < C2; k++) {
      if (!cover.has(K(r, k))) {
        out.push({ row: r, col: k, row_span: 1, col_span: 1, text: "", lines: [], bbox_px: null, is_header: r < h2, empty: true });
        cover.set(K(r, k), 1);
      }
    }
  }
  out.sort((p, q) => p.row - q.row || p.col - q.col);
  const ok = [...cover.values()].every((v) => v === 1) && cover.size === R2 * C2;
  return { n_rows: R2, n_cols: C2, header_rows: h2, cells: out, grid_ok: ok, n_overlap: nOv, n_ext: nExt };
}

const range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
