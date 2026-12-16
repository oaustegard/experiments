// Unit qk (U7, plus the GEMM epilogues): web/wgsl/qk.wgsl, v8.wgsl, kv.wgsl, epi.wgsl against the golden dump.
//   epilogues: acc_qkv -> yq; acc_o + x_in -> x_mid; acc_gu -> g|u; p + x_mid -> x_out
//   heads:     yq -> Q15, Q8, qe, qshift, K8; yq -> V8
//   cache:     every row of every step of A (layer 0 and 12), B and C (layer 3) written with the golden K8/V8,
//              then cslot for every row, kpos of the slot at every full-tap row, and the whole K and V cache against a
//              JS replay of the same writes.
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
const UNI = { usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST };
const u32of = (ta) => new Uint32Array(ta.buffer, ta.byteOffset, ta.byteLength / 4);

export async function run({ gpu }) {
  const lib = await rd("../../web/wgsl/i64.wgsl");
  const pl = {
    qk: await gpu.pipeline(lib + (await rd("../../web/wgsl/qk.wgsl")), { entry: "qk_head", label: "qk_head" }),
    v8: await gpu.pipeline(await rd("../../web/wgsl/v8.wgsl"), { entry: "v8_pack", label: "v8_pack" }),
    kv: await gpu.pipeline(await rd("../../web/wgsl/kv.wgsl"), { entry: "kv_write", label: "kv_write" }),
  };
  const epiSrc = lib + (await rd("../../web/wgsl/epi.wgsl"));
  for (const e of ["col_rq", "res_rq", "res_rq64"]) pl[e] = await gpu.pipeline(epiSrc, { entry: e, label: e });
  const { parseSafetensors } = await import("../../web/sft.js");
  const cases = [];

  const manB = await fetchOk("../../pack/manifest.json");
  if (!manB) return [{ name: "qk golden cases", ok: false, note: "pack/manifest.json not found" }];
  const man = JSON.parse(new TextDecoder().decode(manB));
  const shards = {};
  const tensor = async (name, Ctor) => {
    const t = man.tensors[name];
    shards[t.src] ??= await fetchOk(`../../pack/${t.src}`);
    return new Ctor(shards[t.src].slice(t.offset, t.offset + t.bytes).buffer);
  };
  const rope = gpu.buffer(await tensor("rope", Uint32Array));
  const idx = JSON.parse(new TextDecoder().decode(await fetchOk("../../golden/index.json") ?? await fetchOk("../golden-smoke/index.json")));
  const gold = {};
  for (const f of Object.keys(idx.files)) {
    const b = (await fetchOk(`../../golden/${f}`)) ?? (await fetchOk(`../golden-smoke/${f}`));
    if (b) Object.assign(gold, parseSafetensors(b).tensors);
  }

  for (const [sc, l] of [["A", 0], ["B", 0], ["A", 12], ["C", 3]]) {
    const g = (k) => gold[`${sc}/L${l}/${k}`];
    if (!g("yq")) continue;
    const R = g("yq").shape[0], lp = man.layers[l];
    const P = async (k, C = Int32Array) => tensor(`L${l}.${k}`, C);
    // epilogues
    const epi = async (entry, acc, m, sh, out, N, clampFrom = N) => {
      const ob = gpu.buffer(out ?? R * N * 4);
      await gpu.dispatch(pl[entry], [gpu.buffer(acc), gpu.buffer(m), gpu.buffer(sh), ob, gpu.buffer(new Uint32Array([R, N, clampFrom, 0]))], [Math.ceil(N / 64), R], entry);
      return new Int32Array(await gpu.readback(ob, R * N * 4));
    };
    if (g("acc_qkv")) {
      cases.push({ name: `${sc} L${l} acc_qkv -> yq`, got: await epi("col_rq", g("acc_qkv").data, await P("qkv.m", Uint32Array), await P("qkv.sh"), null, 4096, 3072), want: g("yq").data, shape: [R, 4096] });
      const xin = (gold[`${sc}/L${l}/full/x_in`] ?? g("x_in")).data;
      cases.push({ name: `${sc} L${l} acc_o + x_in -> x_mid`, got: await epi("res_rq", g("acc_o").data, await P("o.m", Uint32Array), await P("o.sh"), xin, 1024), want: g("x_mid").data, shape: [R, 1024] });
      const gu = new Int32Array(R * 6144);
      for (let r = 0; r < R; r++) { gu.set(g("g").data.subarray(r * 3072, r * 3072 + 3072), r * 6144); gu.set(g("u").data.subarray(r * 3072, r * 3072 + 3072), r * 6144 + 3072); }
      cases.push({ name: `${sc} L${l} acc_gu -> g|u`, got: await epi("col_rq", g("acc_gu").data, await P("gu.m", Uint32Array), await P("gu.sh"), null, 6144), want: gu, shape: [R, 6144] });
      const xout = (gold[`${sc}/L${l}/full/x_out`] ?? g("x_out")).data;
      cases.push({ name: `${sc} L${l} p + x_mid -> x_out`, got: await epi("res_rq64", g("p").data, await P("down.m", Uint32Array), await P("down.sh"), g("x_mid").data, 1024), want: xout, shape: [R, 1024] });
    }
    // q and k heads
    const Gqk = new Int32Array(256); Gqk.set(await P("Gq")); Gqk.set(await P("Gk"), 128);
    const pos = Int32Array.from({ length: R }, (_, i) => gold[`${sc}/rows/rpos`].data[g("full_idx").data[i]]);
    const b = [gpu.buffer(g("yq").data), gpu.buffer(Gqk), rope, gpu.buffer(pos), gpu.buffer(R * 16 * 128 * 4), gpu.buffer(R * 16 * 128), gpu.buffer(R * 8 * 128), gpu.buffer(R * 16 * 8),
      gpu.buffer(new Int32Array([R, 16, 8, lp.mq, lp.shq, lp.mk, lp.shk, lp.SH]), UNI)];
    await gpu.dispatch(pl.qk, b, [R, 24], "qk_head");
    cases.push({ name: `${sc} L${l} yq -> Q15`, got: new Int32Array(await gpu.readback(b[4])), want: g("Q15").data, shape: [R, 16, 128] });
    cases.push({ name: `${sc} L${l} yq -> Q8`, got: new Int8Array(await gpu.readback(b[5])), want: g("Q8").data, shape: [R, 16, 128] });
    cases.push({ name: `${sc} L${l} yq -> K8`, got: new Int8Array(await gpu.readback(b[6])), want: (gold[`${sc}/L${l}/full/K8`] ?? g("K8")).data, shape: [R, 8, 128] });
    const ex = new Int32Array(await gpu.readback(b[7]));
    cases.push({ name: `${sc} L${l} qe`, got: ex.filter((_, i) => i % 2 === 0), want: g("qe").data, shape: [R, 16] });
    cases.push({ name: `${sc} L${l} qshift`, got: ex.filter((_, i) => i % 2 === 1), want: g("qshift").data, shape: [R, 16] });
    const vb = gpu.buffer(R * 8 * 128);
    await gpu.dispatch(pl.v8, [gpu.buffer(g("yq").data), vb, gpu.buffer(new Uint32Array([R, 0, 0, 0, 0, 8, 3072, 0]))], [R], "v8_pack");
    cases.push({ name: `${sc} L${l} yq -> V8`, got: new Int8Array(await gpu.readback(vb)), want: (gold[`${sc}/L${l}/full/V8`] ?? g("V8")).data, shape: [R, 8, 128] });

    // cache replay over every row of every step
    const meta = idx.scenarios[sc], cfg = meta.layer_cfg[String(l)];
    const rows = gold[`${sc}/rows/rslot`].data, rp = gold[`${sc}/rows/rpos`].data;
    const K8all = g("K8") === undefined ? null : gold[`${sc}/L${l}/K8`];   // light taps: every row
    const V8all = gold[`${sc}/L${l}/V8`], csWant = gold[`${sc}/L${l}/cslot`].data;
    if (!K8all || K8all.shape[0] !== rows.length) continue;
    const n = cfg.n, HK = cfg.kv_heads, slots = meta.slots;
    const cK = gpu.buffer(slots * HK * n * 32 * 4), cV = gpu.buffer(slots * HK * n * 32 * 4);
    const kpos = gpu.buffer(new Int32Array(slots * n).fill(-1)), cs = gpu.buffer(rows.length * 4);
    const jsK = new Uint32Array(slots * HK * n * 32), jsV = new Uint32Array(slots * HK * n * 32);
    const resets = new Map(meta.resets.map(([t, s]) => [t, s]));
    const fullIdx = Array.from(g("full_idx").data), kposWant = g("kpos").data;
    let kposBad = 0, kposN = 0, firstBad = null;
    const prm = gpu.buffer(new Uint32Array([0, n, cfg.ring ? 1 : 0, cfg.sinks ?? 0, cfg.Wr, HK, 0, 0]), UNI);
    const K8u = u32of(K8all.data), V8u = u32of(V8all.data);
    for (let t = 0; t < meta.steps; t++) {
      if (resets.has(t)) gpu.device.queue.writeBuffer(kpos, resets.get(t) * n * 4, new Int32Array(n).fill(-1));
      const a = meta.step_offsets[t], e = meta.step_offsets[t + 1], Rs = e - a;
      const kb = gpu.buffer(K8u.slice(a * HK * 32, e * HK * 32)), vbb = gpu.buffer(V8u.slice(a * HK * 32, e * HK * 32));
      const csb = gpu.buffer(Rs * 4);
      await gpu.dispatch(pl.kv, [kb, vbb, gpu.buffer(rows.slice(a, e)), gpu.buffer(rp.slice(a, e)), cK, cV, kpos, csb, prm], [Rs], "kv_write");
      const got = new Int32Array(await gpu.readback(csb, Rs * 4));
      gpu.device.queue.writeBuffer(cs, a * 4, got);
      for (let r = a; r < e; r++) {      // JS replay
        const c = csWant[r];
        for (let j = 0; j < HK; j++) for (let w = 0; w < 32; w++) {
          const d = ((rows[r] * HK + j) * n + c) * 32 + w;
          jsK[d] = K8u[(r * HK + j) * 32 + w]; jsV[d] = V8u[(r * HK + j) * 32 + w];
        }
      }
      for (let f = 0; f < fullIdx.length; f++) {
        const r = fullIdx[f];
        if (r < a || r >= e) continue;
        const kp = new Int32Array(await gpu.readback(kpos, n * 4, rows[r] * n * 4));
        for (let i = 0; i < n; i++) { kposN++; if (kp[i] !== kposWant[f * n + i]) { kposBad++; firstBad ??= { row: r, i, got: kp[i], want: kposWant[f * n + i] }; } }
      }
    }
    cases.push({ name: `${sc} L${l} cache: cslot of all ${rows.length} rows (ring=${cfg.ring}, n=${n})`, got: new Int32Array(await gpu.readback(cs, rows.length * 4)), want: csWant });
    cases.push({ name: `${sc} L${l} cache: kpos after the write at ${fullIdx.length} full rows`, n: kposN, mismatches: kposBad, first: firstBad });
    cases.push({ name: `${sc} L${l} cache: K contents vs JS replay`, got: new Uint32Array(await gpu.readback(cK)), want: jsK });
    cases.push({ name: `${sc} L${l} cache: V contents vs JS replay`, got: new Uint32Array(await gpu.readback(cV)), want: jsV });
  }
  return cases;
}
