// Unit encode (Z1): web/codec/encode.js (the zip schedule) teacher-forcing a golden through the real engine. For every Z
// the plain bounds of every non-marker row must equal zip_plo / zip_phi of test/golden-arch/<arch> exactly; rows per second
// are logged. ?arch=G1 (default), ?Z=4,64,128 (default; 1 costs one step per row, as long as decode), ?slots=1, ?K=2.
import { parseNpy } from "../../web/codec/npy.js";

const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };

export async function run({ gpu, log = () => {} }) {
  const q = new URLSearchParams(globalThis.location?.search ?? "");
  const arch = q.get("arch") ?? "G1", slots = Number(q.get("slots") ?? 1), K = Number(q.get("K") ?? 2);
  const Zs = (q.get("Z") ?? "4,64,128").split(",").map(Number);
  const g = (f) => `../golden-arch/${arch}/${f}`;
  const need = { gb: g("archive.gb"), tok: g("dec_tokens.npy"), plo: g("zip_plo.npy"), phi: g("zip_phi.npy"), present: g("dec_present.npy"),
    pairs: "../../model/pairs/p4096_a1bg/pairs.npy" };
  const got = {};
  for (const [k, p] of Object.entries(need)) {
    got[k] = await fetchOk(p);
    if (!got[k]) return [{ name: "encode", ok: false, note: `${p.replace("../../", "")} not found` }];
  }
  const { parseGB } = await import("../../web/codec/container.js");
  const { keepFrom, offsets, markers } = await import("../../web/codec/tokens.js");
  const { dedupParse } = await import("../../web/codec/parse.js");
  const { zipPairs } = await import("../../web/codec/pairs.js");
  const { zipRows } = await import("../../web/codec/zipside.js");
  const { encodePlain, MARKER } = await import("../../web/codec/encode.js");
  const { Engine } = await import("../../web/engine.js");
  const arr = (k) => Array.from(parseNpy(got[k]).data, Number);

  const P = parseGB(got.gb), C = P.compact ?? P.v2, segment = P.segment ?? 16384;
  const tok = Int32Array.from(arr("tok")), pairs = Int32Array.from(arr("pairs"));
  const copies = dedupParse(tok, { segment, mFar: C.m_far, mNear: C.m_near });
  const offs = offsets(C.counts), keep = keepFrom(copies, offs[offs.length - 1]);
  const resid = [];
  for (let k = 0; k + 1 < offs.length; k++) {
    const r = [];
    for (let t = offs[k]; t < offs[k + 1]; t++) if (keep[t]) r.push(tok[t]);
    resid.push(Int32Array.from(r));
  }
  const Zp = zipPairs(resid, pairs, markers(keep, offs));
  const R = zipRows(Zp.events, Zp.mk, segment);
  const plo = arr("plo"), phi = arr("phi"), present = Uint8Array.from(arr("present"));

  const nseg = R.segs.length, nslots = Math.min(nseg, slots);
  const engine = await Engine.create(gpu, { wgsl: new URL("../../web/wgsl/", import.meta.url), pack: new URL("../../pack/", import.meta.url),
    maxRows: Math.max(64, nslots * Math.max(...Zs)), log });
  const cases = [];
  for (const Z of Zs) {
    const t0 = performance.now();
    let out, err = null;
    try { out = await encodePlain(engine, R, { slots, Z, K, vocab: present }); } catch (e) { err = e; }
    const s = (performance.now() - t0) / 1000;
    if (err) { cases.push({ name: `${arch} Z ${Z}: encodePlain`, ok: false, note: `${err.name}: ${err.message}` }); continue; }
    let n = 0, bad = 0, firstAt = null;
    R.segs.forEach((_, k) => {
      const a = R.off[k];
      for (let p = 0; p < R.off[k + 1] - a; p++) {
        if (R.ev[a + p] === MARKER) continue;
        n++;
        if (out.lo[k][p] !== plo[a + p] || out.hi[k][p] !== phi[a + p]) {
          bad++;
          firstAt ??= `segment ${k} position ${p}: got ${out.lo[k][p]}..${out.hi[k][p]} want ${plo[a + p]}..${phi[a + p]}`;
        }
      }
    });
    const rps = (R.off[nseg] / s).toFixed(1);
    log(`${arch} Z ${Z}: ${out.steps} steps, ${R.off[nseg]} rows in ${s.toFixed(1)} s = ${rps} rows/s`);
    cases.push({ name: `${arch} Z ${Z} slots ${nslots}: ${n} bounds equal zip_plo/zip_phi (${out.steps} steps, ${s.toFixed(1)} s, ${rps} rows/s)`,
      n, mismatches: bad, note: firstAt ?? "" });
  }
  return cases;
}
