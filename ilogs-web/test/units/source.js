// Unit source: web/source.js. safetensorsSource over the Hugging Face file (served from ilogs-web/model/) must give
// the engine exactly what packSource gives from the pack: the same model and layer metadata, head shards, and the same
// bytes for every tensor in the manifest (the pack keeps the first 32,768 RoPE rows; the file has 131,072).
const url = (p) => new URL(p, import.meta.url);

export async function run({ log = () => {} }) {
  const { packSource, safetensorsSource } = await import("../../web/source.js");
  const r = await fetch(url("../../model/model.safetensors"));
  if (!r.ok) return [{ name: "source", ok: false, note: "model/model.safetensors not served" }];
  const bytes = new Uint8Array(await r.arrayBuffer());
  const cfg = await (await fetch(url("../../model/config.json"))).json();
  const hf = safetensorsSource(bytes, cfg), pk = await packSource(url("../../pack/"));
  const man = await (await fetch(url("../../pack/manifest.json"))).json();
  const cases = [];
  const { rope_rows: rrHf, ...mHf } = hf.model, { rope_rows: rrPk, ...mPk } = pk.model;
  cases.push({ name: `model metadata equal (rope rows ${rrHf} >= ${rrPk})`, ok: JSON.stringify(mHf) === JSON.stringify(mPk) && rrHf >= rrPk,
    note: JSON.stringify(mHf) === JSON.stringify(mPk) ? "" : `hf ${JSON.stringify(mHf)} pack ${JSON.stringify(mPk)}` });
  cases.push({ name: "layer metadata equal", ok: JSON.stringify(hf.layers) === JSON.stringify(pk.layers) });
  cases.push({ name: "head shards equal", ok: JSON.stringify(hf.headShards) === JSON.stringify(pk.headShards) });
  let bad = 0, n = 0, first = null;
  for (const [name, t] of Object.entries(man.tensors)) {
    const C = t.dtype === "u32" || t.dtype === "i8" ? Uint32Array : Int32Array;
    if (t.dtype === "i8" && t.bytes % 4) continue;
    const a = new Uint8Array((await hf.tensor(name, C)).buffer), b = new Uint8Array((await pk.tensor(name, C)).buffer);
    n++;
    const len = name === "rope" ? b.length : Math.max(a.length, b.length);
    let ok = a.length >= len && b.length === len;
    for (let i = 0; ok && i < len; i++) if (a[i] !== b[i]) ok = false;
    if (!ok) { bad++; first ??= name; }
    pk.drop();
  }
  cases.push({ name: `every manifest tensor byte-equal (${n} tensors)`, ok: bad === 0, note: bad ? `${bad} differ, first ${first}` : "" });
  return cases;
}
