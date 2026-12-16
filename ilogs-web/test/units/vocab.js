// Unit vocab (U9): the head under an archive's own packed vocabulary (Engine.setVocab) through the codec's interface
// (Engine.step, Engine.query). Feeds the coded events of a golden archive from ref/dump_archive.py through all 13 layers
// the way the zip side does (rows [151643] + events[:-1] per segment, positions from 0, cpu.py teacher_bounds), E rows
// per step, and compares row by row:
//   mode 1   (lo, hi) of each event with the reference's plain bounds (zip_plo, zip_phi)
//   mode 0   at b* = lo, as the second query part of the same step: the search returns the event and the same (lo, hi)
//            (rows whose event is outside the vocabulary, the splice marker, have an empty interval and are not searched)
//   mixture  query() with the archive's draft (d, L) per row (zip_d, zip_L): (lo, hi) with the mixed bounds (zip_mlo, zip_mhi)
//   rounds   on each segment's first step, one part of more queries than a gemm + cdf round holds repeats mode 1
// The step keeps its rows in reverse order (head row i is step row E - 1 - i), so the row selects are not the identity.
// ?arch=G1 (default) picks test/golden-arch/<arch>/; ?rows=N checks the first N rows of each segment (default 128, 0 = all).
import { parseNpy } from "../../web/codec/npy.js";

const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
const START = 151643, E = 32;

export async function run({ gpu, log = () => {} }) {
  if (!(await fetchOk("../../pack/manifest.json"))) return [{ name: "vocab", ok: false, note: "pack/manifest.json not found" }];
  const q = new URLSearchParams(globalThis.location?.search ?? "");
  const arch = q.get("arch") ?? "G1", lim = Number(q.get("rows") ?? 128);
  const base = `../golden-arch/${arch}/`;
  const metaB = await fetchOk(base + "meta.json");
  if (!metaB) return [{ name: "vocab", ok: false, note: `test/golden-arch/${arch}/meta.json not found (ref/dump_archive.py)` }];
  const npy = async (n) => { const b = await fetchOk(base + n + ".npy"); return b ? parseNpy(b).data : null; };
  const num = (a) => (a ? Array.from(a, Number) : null);
  const ev = num(await npy("zip_ev")), off = num(await npy("zip_off")), plo = num(await npy("zip_plo")), phi = num(await npy("zip_phi"));
  const mlo = num(await npy("zip_mlo")), mhi = num(await npy("zip_mhi")), dd = num(await npy("zip_d")), LL = num(await npy("zip_L"));
  const present = await npy("dec_present");

  const { Engine } = await import("../../web/engine.js");
  const t0 = performance.now();
  const eng = await Engine.create(gpu, { wgsl: new URL("../../web/wgsl/", import.meta.url), pack: new URL("../../pack/", import.meta.url), maxRows: 64, log });
  const cases = [{ name: `engine created (${((performance.now() - t0) / 1000).toFixed(1)} s)`, ok: true }];
  const vs = eng.setVocab(present);
  const want = present.reduce((s, x) => s + x, 0);
  cases.push({ name: `setVocab: P = ${vs.P} packed columns`, ok: vs.P === want && vs.cols.every((c, j) => j === 0 || c > vs.cols[j - 1]),
    note: `present has ${want}` });

  const cmp = { m1: [0, 0, null], m0: [0, 0, null], mx: [0, 0, null], rd: [0, 0, null] };
  const check = (k, i, got, exp) => {
    const c = cmp[k];
    c[0]++;
    if (got.some((g, z) => g !== exp[z])) { c[1]++; c[2] ??= { row: i, got, want: exp }; }
  };
  const t1 = performance.now();
  const h = eng.newHeadState(E);
  let rowsDone = 0;
  for (let k = 0; k + 1 < off.length; k++) {
    const seg = ev.slice(off[k], off[k + 1]);
    const n = lim > 0 ? Math.min(lim, seg.length) : seg.length;
    const rowsTok = [START, ...seg.slice(0, n - 1)];
    const cache = eng.newRCache(1, n + E + 1, E);
    for (let a = 0; a < n; a += E) {
      const R = Math.min(E, n - a), g = off[k] + a;
      const rev = Array.from({ length: R }, (_, i) => R - 1 - i);   // keep: head row i = step row R - 1 - i; sel: the inverse
      const keys = seg.slice(a, a + R), lo = plo.slice(g, g + R);
      const [m1, m0] = await eng.step(cache, { tok: rowsTok.slice(a, a + R), slot: new Array(R).fill(0), pos: Array.from({ length: R }, (_, i) => a + i) },
        { h, keep: rev, q: [{ mode: 1, key: keys, sel: rev }, { mode: 0, key: lo, sel: rev }] });
      for (let i = 0; i < R; i++) {
        check("m1", g + i, [m1[i * 3], m1[i * 3 + 1], m1[i * 3 + 2]], [keys[i], plo[g + i], phi[g + i]]);
        if (plo[g + i] < phi[g + i]) check("m0", g + i, [m0[i * 3], m0[i * 3 + 1], m0[i * 3 + 2]], [keys[i], plo[g + i], phi[g + i]]);
      }
      if (mlo) {
        const dl = new Int32Array(2 * R);
        for (let i = 0; i < R; i++) {
          const d = dd[g + i], L = LL[g + i], okd = d >= 0 && d < vs.ok.length && vs.ok[d] === 1 && L > 0;
          dl[2 * i] = okd ? vs.inv[d] : -1; dl[2 * i + 1] = okd ? L : 0;
        }
        const [mx] = await eng.query(h, [{ mode: 1, key: keys, sel: rev, dl }]);
        for (let i = 0; i < R; i++) check("mx", g + i, [mx[i * 3 + 1], mx[i * 3 + 2]], [mlo[g + i], mhi[g + i]]);
      }
      if (a === 0) {                                         // one part longer than a gemm + cdf round
        const reps = Math.floor(eng.head.HR / R) + 1, rk = [], rs = [];
        for (let t = 0; t < reps; t++) { rk.push(...keys); rs.push(...rev); }
        const [r3] = await eng.query(h, [{ mode: 1, key: rk, sel: rs }]);
        for (let i = 0; i < reps * R; i++) check("rd", i, [r3[i * 3 + 1], r3[i * 3 + 2]], [plo[g + (i % R)], phi[g + (i % R)]]);
      }
      rowsDone += R;
    }
    for (const L of cache.layers) { L.K.destroy(); L.V.destroy(); L.kpos.destroy(); }
    cache.S8.destroy(); cache.P.destroy();
  }
  const s = ((performance.now() - t1) / 1000).toFixed(1);
  const drafted = mlo ? dd.slice(0, rowsDone).filter((d) => d >= 0).length : 0;
  cases.push({ name: `${arch}: mode-1 bounds of ${rowsDone} events (${off.length - 1} segment(s), ${s} s)`, ok: cmp.m1[1] === 0,
    note: `${cmp.m1[1]} of ${cmp.m1[0]} differ${cmp.m1[2] ? `; first ${JSON.stringify(cmp.m1[2])}` : ""}` });
  cases.push({ name: `${arch}: mode 0 at b* = lo finds each event (${cmp.m0[0]} rows)`, ok: cmp.m0[1] === 0,
    note: `${cmp.m0[1]} of ${cmp.m0[0]} differ${cmp.m0[2] ? `; first ${JSON.stringify(cmp.m0[2])}` : ""}` });
  cases.push({ name: `${arch}: ${cmp.rd[0]} mode-1 queries in one part, ${eng.head.HR} logits rows per round`, ok: cmp.rd[1] === 0 && cmp.rd[0] > eng.head.HR * (off.length - 1),
    note: `${cmp.rd[1]} differ${cmp.rd[2] ? `; first ${JSON.stringify(cmp.rd[2])}` : ""}` });
  if (mlo) cases.push({ name: `${arch}: mixed bounds with the archive's drafts (${drafted} rows drafted)`, ok: cmp.mx[1] === 0,
    note: `${cmp.mx[1]} of ${cmp.mx[0]} differ${cmp.mx[2] ? `; first ${JSON.stringify(cmp.mx[2])}` : ""}` });
  return cases;
}
