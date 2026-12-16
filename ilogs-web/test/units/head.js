// Unit head: web/wgsl/head_norm.wgsl, head_gemm.wgsl, head_cdf.wgsl against ref/dump_head.py's golden (cpu.py _logits and
// head_cdf). From each scenario's x_final rows: the final norm (X8, rs, rs0), the logits of the first 8 rows over all
// 155,765 packed columns, then head_cdf in mode 1 (the next token), mode 0 (four b* per row) and with the v20 n-gram
// mixture in both modes. Scenarios: ?scen=A,B (default) or A,B,C. Rows go through in chunks of 128 (logits buffer limit).
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
const UNI = { usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST };
const CH = 128;

export async function run({ gpu, log = () => {} }) {
  if (!(await fetchOk("../../pack/manifest.json"))) return [{ name: "head", ok: false, note: "pack/manifest.json not found" }];
  const lib = await rd("../../web/wgsl/i64.wgsl");
  const pl = {
    norm: await gpu.pipeline(lib + (await rd("../../web/wgsl/head_norm.wgsl")), { entry: "head_norm", label: "head_norm" }),
    gemm: await gpu.pipeline(lib + (await rd("../../web/wgsl/head_gemm.wgsl")), { entry: "head_gemm", label: "head_gemm" }),
    cdf: await gpu.pipeline(lib + (await rd("../../web/wgsl/head_cdf.wgsl")), { entry: "head_cdf", label: "head_cdf" }),
  };
  const { packSource } = await import("../../web/source.js");
  const { parseSafetensors } = await import("../../web/sft.js");
  const src = await packSource(new URL("../../pack/", import.meta.url));
  const idx = JSON.parse(new TextDecoder().decode(await fetchOk("../../golden/index.json")));
  if (!idx.head) return [{ name: "head", ok: false, note: "golden has no head dump (ref/dump_head.py)" }];
  const { Vc, V, pbase } = idx.head;
  const gold = {};
  for (const f of Object.keys(idx.files)) if (/_(rows|head)\.safetensors$/.test(f)) Object.assign(gold, parseSafetensors(await fetchOk(`../../golden/${f}`)).tensors);

  const [mh, shh] = await src.tensor("head.q");
  const Gf = gpu.buffer(await src.tensor("Gf")), tab = gpu.buffer(await src.tensor("tab.exp_cdf"));
  const mv = new Int32Array(Vc);
  mv.set((await src.tensor("head.m")).subarray(0, V)); mv.set(await src.tensor("pair.out.m"), V);
  const mvB = gpu.buffer(mv);
  const shards = [];
  for (const h of src.headShards) {
    const ncols = Math.min(h.rows, V - h.row0);
    if (ncols > 0) shards.push({ w: gpu.buffer(await src.tensor(h.name, Uint32Array)), col0: h.row0, ncols });
    src.drop();
  }
  shards.push({ w: gpu.buffer(await src.tensor("pair.out.w", Uint32Array)), col0: V, ncols: 4096 });
  src.drop();
  const hp = gpu.buffer(new Int32Array([mh, shh, 0, 0]), UNI);
  const lg = gpu.buffer(CH * Vc * 4), X8 = gpu.buffer(CH * 1024), hrow = gpu.buffer(CH * 16);
  const col = (id) => (id >= pbase ? V + id - pbase : id), idOf = (c) => (c >= V ? c - V + pbase : c);
  const colsB = gpu.buffer(Int32Array.from({ length: Vc }, (_, c) => idOf(c)));   // the full pack: id of each packed column
  const ident = gpu.buffer(Uint32Array.from({ length: CH }, (_, i) => i));          // row selects of head_norm and head_gemm
  const cases = [];
  const scen = (new URLSearchParams(globalThis.location?.search ?? "").get("scen") ?? "A,B").split(",");

  for (const sc of scen) {
    const g = (k) => gold[`${sc}/head/${k}`]?.data;
    const xf = gold[`${sc}/rows/x_final`];
    if (!xf || !g("X8")) continue;
    const R = xf.shape[0];
    const got = { X8: new Int8Array(R * 1024), rs: new Int32Array(R), rs0: new Int32Array(R), M: new Int32Array(R), lg: null,
      m1: new Int32Array(R * 2), m0: new Int32Array(R * 12), mx1: new Int32Array(R * 2), mx0: new Int32Array(R * 3) };
    const t0 = performance.now();
    const cdf = async (rows, keys, mode, dl) => {
      const n = keys.length, out = gpu.buffer(n * 16);
      await gpu.dispatch(pl.cdf, [lg, tab, gpu.buffer(Int32Array.from(keys)), gpu.buffer(new Uint32Array(n)), gpu.buffer(dl ?? new Int32Array(2 * n)), out,
        gpu.buffer(new Uint32Array([Vc, mode, 0, dl ? 1 : 0]), UNI)], [n], "head_cdf");
      return new Int32Array(await gpu.readback(out, n * 16));
    };
    for (let a = 0; a < R; a += CH) {
      const n = Math.min(CH, R - a);
      await gpu.dispatch(pl.norm, [gpu.buffer(xf.data.subarray(a * 1024, (a + n) * 1024)), Gf, X8, hrow, hp, ident], [n], "head_norm");
      got.X8.set(new Int8Array(await gpu.readback(X8, n * 1024)), a * 1024);
      const hr = new Int32Array(await gpu.readback(hrow, n * 16));
      for (let i = 0; i < n; i++) { got.rs[a + i] = hr[i * 4 + 2]; got.rs0[a + i] = hr[i * 4 + 3]; }
      for (const s of shards) {
        await gpu.dispatch(pl.gemm, [X8, s.w, mvB, hrow, lg, gpu.buffer(new Uint32Array([s.col0, s.ncols, Vc, idOf(s.col0)]), UNI), colsB, ident], [Math.ceil(s.ncols / 64), n], "head_gemm");
      }
      if (a === 0) got.lg = new Int32Array(await gpu.readback(lg, 8 * Vc * 4));
      const sl = (arr, w) => arr.subarray(a * w, (a + n) * w);
      const m1 = await cdf(n, Array.from(sl(g("m1_key"), 1), (k) => col(Number(k))), 1);
      for (let i = 0; i < n; i++) { got.M[a + i] = m1[i * 4 + 3]; got.m1[(a + i) * 2] = m1[i * 4 + 1]; got.m1[(a + i) * 2 + 1] = m1[i * 4 + 2]; }
      for (let q = 0; q < 4; q++) {
        const b = Array.from({ length: n }, (_, i) => Number(g("m0_b")[(a + i) * 4 + q]));
        const o = await cdf(n, b, 0);
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) got.m0[((a + i) * 4 + q) * 3 + k] = k === 0 ? idOf(o[i * 4]) : o[i * 4 + k];
      }
      const dl = Int32Array.from(sl(g("mx_dl"), 2), Number);
      const x1 = await cdf(n, Array.from(sl(g("m1_key"), 1), (k) => col(Number(k))), 1, dl);
      const x0 = await cdf(n, Array.from(sl(g("mx_b"), 1), Number), 0, dl);
      for (let i = 0; i < n; i++) {
        got.mx1[(a + i) * 2] = x1[i * 4 + 1]; got.mx1[(a + i) * 2 + 1] = x1[i * 4 + 2];
        got.mx0[(a + i) * 3] = idOf(x0[i * 4]); got.mx0[(a + i) * 3 + 1] = x0[i * 4 + 1]; got.mx0[(a + i) * 3 + 2] = x0[i * 4 + 2];
      }
      log(`${sc}: rows ${a + n}/${R}`);
    }
    const pick = (arr64, w, cols) => Int32Array.from({ length: R * cols.length }, (_, i) => Number(arr64[Math.floor(i / cols.length) * w + cols[i % cols.length]]));
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    cases.push({ name: `${sc}: final norm X8 (${R} rows, ${secs} s for the whole head)`, got: got.X8, want: g("X8"), shape: [R, 1024] });
    cases.push({ name: `${sc}: rs`, got: got.rs, want: g("rs") });
    cases.push({ name: `${sc}: rs0`, got: got.rs0, want: g("rs0") });
    cases.push({ name: `${sc}: logits of the first 8 rows (${Vc} columns)`, got: got.lg, want: g("lg"), shape: [8, Vc] });
    cases.push({ name: `${sc}: row max M`, got: got.M, want: g("M") });
    cases.push({ name: `${sc}: mode 1 (next token) cdf(s), cdf(s + 1)`, got: got.m1, want: pick(g("m1"), 3, [1, 2]), shape: [R, 2] });
    cases.push({ name: `${sc}: mode 0 (4 b* per row) symbol, cdf(s), cdf(s + 1)`, got: got.m0, want: Int32Array.from(g("m0"), Number), shape: [R, 4, 3] });
    cases.push({ name: `${sc}: n-gram mixture, mode 1`, got: got.mx1, want: pick(g("mx1"), 3, [1, 2]), shape: [R, 2] });
    cases.push({ name: `${sc}: n-gram mixture, mode 0`, got: got.mx0, want: Int32Array.from(g("mx0"), Number), shape: [R, 3] });
  }
  return cases;
}
