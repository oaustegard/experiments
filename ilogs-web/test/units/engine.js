// Unit engine (U10): web/engine.js runs all 13 layers step by step over the golden scenarios, from tokens, with the
// reference's resets, and is compared on every row of every step: x_final (the residual after layer 12), and for each
// dumped layer x_out, K8, V8 and cslot. Scenario list: ?scen=A,B,C (default A,B; C is 600 steps).
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };

export async function run({ gpu, log = () => {} }) {
  if (!(await fetchOk("../../pack/manifest.json"))) return [{ name: "engine", ok: false, note: "pack/manifest.json not found" }];
  const { Engine } = await import("../../web/engine.js");
  const { parseSafetensors } = await import("../../web/sft.js");
  const idx = JSON.parse(new TextDecoder().decode(await fetchOk("../../golden/index.json")));
  const gold = {};
  for (const f of Object.keys(idx.files)) Object.assign(gold, parseSafetensors(await fetchOk(`../../golden/${f}`)).tensors);
  const scen = (new URLSearchParams(globalThis.location?.search ?? "").get("scen") ?? "A,B").split(",");

  const t0 = performance.now();
  const eng = await Engine.create(gpu, { wgsl: new URL("../../web/wgsl/", import.meta.url), pack: new URL("../../pack/", import.meta.url), maxRows: 8, log });
  const cases = [{ name: `engine created (${((performance.now() - t0) / 1000).toFixed(1)} s)`, ok: true }];

  for (const sc of scen) {
    const meta = idx.scenarios[sc];
    if (!meta) continue;
    const rows = (k) => gold[`${sc}/rows/${k}`].data;
    const tok = rows("tok"), rslot = rows("rslot"), rpos = rows("rpos"), NR = tok.length;
    const cache = eng.newRCache(meta.slots, meta.S, meta.E);
    const taps = [[-1, "x"]];
    for (const l of meta.layers) for (const k of ["x_out", "K8", "V8", "cslot"]) taps.push([l, k]);
    const got = { x: new Int32Array(NR * 1024) };
    for (const l of meta.layers) {
      got[`${l}/x_out`] = new Int32Array(NR * 1024); got[`${l}/K8`] = new Int8Array(NR * 1024);
      got[`${l}/V8`] = new Int8Array(NR * 1024); got[`${l}/cslot`] = new Int32Array(NR);
    }
    const resets = new Map(meta.resets.map(([t, s]) => [t, s]));
    const t1 = performance.now();
    for (let t = 0; t < meta.steps; t++) {
      if (resets.has(t)) eng.resetSlots(cache, [resets.get(t)]);
      const a = meta.step_offsets[t], e = meta.step_offsets[t + 1];
      const res = await eng.stepRows(tok.slice(a, e), rslot.slice(a, e), rpos.slice(a, e), cache, { taps });
      got.x.set(res["-1/x"], a * 1024);
      for (const l of meta.layers) {
        got[`${l}/x_out`].set(res[`${l}/x_out`], a * 1024); got[`${l}/K8`].set(res[`${l}/K8`], a * 1024);
        got[`${l}/V8`].set(res[`${l}/V8`], a * 1024); got[`${l}/cslot`].set(res[`${l}/cslot`], a);
      }
      if (t % 50 === 49) log(`${sc}: step ${t + 1}/${meta.steps}`);
    }
    const secs = (performance.now() - t1) / 1000;
    cases.push({ name: `${sc}: x_final of all ${NR} rows, 13 layers, ${meta.steps} steps (${secs.toFixed(1)} s)`, got: got.x, want: rows("x_final"), shape: [NR, 1024] });
    for (const l of meta.layers) {
      const g = (k) => gold[`${sc}/L${l}/${k}`].data;
      cases.push({ name: `${sc} L${l}: x_out, every row`, got: got[`${l}/x_out`], want: g("x_out"), shape: [NR, 1024] });
      cases.push({ name: `${sc} L${l}: K8, every row`, got: got[`${l}/K8`], want: g("K8"), shape: [NR, 8, 128] });
      cases.push({ name: `${sc} L${l}: V8, every row`, got: got[`${l}/V8`], want: g("V8"), shape: [NR, 8, 128] });
      cases.push({ name: `${sc} L${l}: cslot, every row`, got: got[`${l}/cslot`], want: g("cslot") });
    }
  }
  return cases;
}
