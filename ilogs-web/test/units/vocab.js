// Unit vocab (U9): the head under an archive's own packed vocabulary (Engine.setVocab). Feeds the coded events of a golden
// archive from ref/dump_archive.py through all 13 layers the way the zip side does (rows [151643] + events[:-1] per
// segment, positions from 0, cpu.py teacher_bounds) and compares, row by row:
//   mode 1   (lo, hi) of each event with the reference's plain bounds (zip_plo, zip_phi)
//   mode 0   at b* = lo: the search returns the event and the same (lo, hi)
//   mixture  with the archive's draft (d, L) per row (zip_d, zip_L): (lo, hi) with the mixed bounds (zip_mlo, zip_mhi)
// ?arch=G1 (default) picks test/golden-arch/<arch>/; ?rows=N checks the first N rows of each segment (default 128, 0 = all).
import { parseNpy } from "../../web/codec/npy.js";

const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
const START = 151643, E = 16;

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

  const cmp = { m1: [0, 0, null], m0: [0, 0, null], mx: [0, 0, null] };
  const check = (k, i, got, exp) => {
    const c = cmp[k];
    c[0]++;
    if (got.some((g, z) => g !== exp[z])) { c[1]++; c[2] ??= { row: i, got, want: exp }; }
  };
  const t1 = performance.now();
  let rowsDone = 0;
  for (let k = 0; k + 1 < off.length; k++) {
    const seg = ev.slice(off[k], off[k + 1]);
    const n = lim > 0 ? Math.min(lim, seg.length) : seg.length;
    const rowsTok = [START, ...seg.slice(0, n - 1)];
    const cache = eng.newRCache(1, n + E + 1, E);
    for (let a = 0; a < n; a += E) {
      const R = Math.min(E, n - a);
      await eng.stepRows(rowsTok.slice(a, a + R), new Array(R).fill(0), Array.from({ length: R }, (_, i) => a + i), cache);
      const g = off[k] + a;
      const keys = seg.slice(a, a + R);
      const m1 = await eng.headCdf(keys, 1, { fresh: true, R });
      for (let i = 0; i < R; i++) check("m1", g + i, [m1[i * 3 + 1], m1[i * 3 + 2]], [plo[g + i], phi[g + i]]);
      const m0 = await eng.headCdf(Array.from({ length: R }, (_, i) => plo[g + i]), 0);
      for (let i = 0; i < R; i++) check("m0", g + i, [m0[i * 3], m0[i * 3 + 1], m0[i * 3 + 2]], [keys[i], plo[g + i], phi[g + i]]);
      if (mlo) {
        const dl = new Int32Array(2 * R);
        for (let i = 0; i < R; i++) {
          const d = dd[g + i], L = LL[g + i], okd = d >= 0 && d < vs.ok.length && vs.ok[d] === 1 && L > 0;
          dl[2 * i] = okd ? vs.inv[d] : -1; dl[2 * i + 1] = okd ? L : 0;
        }
        const mx = await eng.headCdf(keys, 1, { dl });
        for (let i = 0; i < R; i++) check("mx", g + i, [mx[i * 3 + 1], mx[i * 3 + 2]], [mlo[g + i], mhi[g + i]]);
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
  cases.push({ name: `${arch}: mode 0 at b* = lo finds each event`, ok: cmp.m0[1] === 0,
    note: `${cmp.m0[1]} of ${cmp.m0[0]} differ${cmp.m0[2] ? `; first ${JSON.stringify(cmp.m0[2])}` : ""}` });
  if (mlo) cases.push({ name: `${arch}: mixed bounds with the archive's drafts (${drafted} rows drafted)`, ok: cmp.mx[1] === 0,
    note: `${cmp.mx[1]} of ${cmp.mx[0]} differ${cmp.mx[2] ? `; first ${JSON.stringify(cmp.mx[2])}` : ""}` });
  return cases;
}
