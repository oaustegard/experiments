// Unit unzip (U12): web/codec/unzip.js on the real engine (web/engine.js, WebGPU). A golden .ilog file made by the
// reference (test/golden-arch/<arch>/file.ilog) must decode to its input byte for byte: the model decode, drafts,
// slot groups and the head's search all on the GPU path the page uses. Needs the pack and model/'s tokenizer files and
// pair dictionary. ?arch=G1 (default), ?D=3, ?G=1, ?slots=16.
import { parseNpy } from "../../web/codec/npy.js";

const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };

export async function run({ gpu, log = () => {} }) {
  const q = new URLSearchParams(globalThis.location?.search ?? "");
  const arch = q.get("arch") ?? "G1", D = Number(q.get("D") ?? 3), G = Number(q.get("G") ?? 1), slots = Number(q.get("slots") ?? 16);
  const need = { pack: "../../pack/manifest.json", tok: "../../model/tokenizer.json", tokc: "../../model/tokenizer_config.json",
    pairs: "../../model/pairs/p4096_a1bg/pairs.npy", file: `../golden-arch/${arch}/file.ilog` };
  const got = {};
  for (const [k, p] of Object.entries(need)) {
    got[k] = await fetchOk(p);
    if (!got[k]) return [{ name: "unzip", ok: false, note: `${p.replace("../../", "")} not found` }];
  }
  const want = (await fetchOk(`../golden-arch/${arch}/input.bin`)) ?? (await fetchOk(`../golden-arch/${arch}/text.txt`));
  const dec = new TextDecoder();
  const { buildDetokTable } = await import("../../web/codec/detok.js");
  const { unzip } = await import("../../web/codec/unzip.js");
  const { Engine } = await import("../../web/engine.js");
  const detok = buildDetokTable(JSON.parse(dec.decode(got.tok)), JSON.parse(dec.decode(got.tokc)));
  const pairs = Int32Array.from(parseNpy(got.pairs).data, Number);

  const t0 = performance.now();
  const engine = await Engine.create(gpu, { wgsl: new URL("../../web/wgsl/", import.meta.url), pack: new URL("../../pack/", import.meta.url), maxRows: Math.max(64, slots * (D + 1)), log });
  const cases = [{ name: `engine created (${((performance.now() - t0) / 1000).toFixed(1)} s)`, ok: true }];
  const lines = [];
  const t1 = performance.now();
  let out, err = null;
  try {
    out = await unzip(got.file, { engine, detok, pairs, decode: { D, G, slots }, log: (m) => { lines.push(m); log(m); } });
  } catch (e) { err = e; }
  const s = ((performance.now() - t1) / 1000).toFixed(1);
  if (err) { cases.push({ name: `${arch}: unzip (${s} s)`, ok: false, note: `${err.name}: ${err.message}` }); return cases; }
  let first = -1;
  for (let i = 0; i < Math.max(out.length, want.length); i++) if (out[i] !== want[i]) { first = i; break; }
  const stat = lines.find((l) => /steps/.test(l)) ?? "";
  cases.push({ name: `${arch}: ${got.file.length} B file -> ${out.length} B, byte-identical (${s} s; D = ${D}, G = ${G})`, ok: first < 0 && out.length === want.length,
    note: first < 0 ? stat : `first difference at byte ${first} of ${want.length}` });
  return cases;
}
