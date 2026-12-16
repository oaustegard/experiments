// Unit mlp (U9): web/wgsl/mlp.wgsl against the golden dump (g|u -> h, D8, De for layer 0 of A and B, layer 12 of A,
// layer 3 of C) and against a BigInt transcription on synthetic rows (gate/up at the certified extremes, blocks that
// hit the 127 << 20 cap, all-zero blocks, negative values at the rounding boundaries).
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };

function bitlen(v) { return v === 0n ? 0 : v.toString(2).length; }
function refMlp(gu, sig, R) {
  const h = new BigInt64Array(R * 3072), D8 = new Int8Array(R * 3072), De = new Int32Array(R * 24), CAP = 127n << 20n;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < 3072; c++) {
      const g = BigInt(gu[r * 6144 + c]), u = BigInt(gu[r * 6144 + 3072 + c]);
      const a = g < 0n ? -g : g;
      const idx = (a >> 6n) > 1024n ? 1024n : a >> 6n;
      const fr = idx >= 1024n ? 0n : a & 63n;
      const s0 = BigInt(sig[Number(idx)]);
      let sg = s0 + (((BigInt(sig[Number(idx) + 1]) - s0) * fr + 32n) >> 6n);
      if (g < 0n) sg = 65536n - sg;
      h[r * 3072 + c] = ((((g * sg + (1n << 15n)) >> 16n) * u) + (1n << 11n)) >> 12n;
    }
    for (let j = 0; j < 24; j++) {
      const hb = [];
      for (let i = 0; i < 128; i++) { const v = h[r * 3072 + j * 128 + i]; hb.push(v > CAP ? CAP : v < -CAP ? -CAP : v); }
      const mx = hb.reduce((m, v) => ((v < 0n ? -v : v) > m ? (v < 0n ? -v : v) : m), 0n);
      const e = BigInt(Math.max(bitlen(mx) - 7, 0));
      De[r * 24 + j] = Number(e);
      for (let i = 0; i < 128; i++) {
        let d = e > 0n ? (hb[i] + (1n << (e - 1n))) >> e : hb[i];
        d = d > 127n ? 127n : d < -127n ? -127n : d;
        D8[r * 3072 + j * 128 + i] = Number(d);
      }
    }
  }
  return { h, D8, De };
}

export async function run({ gpu }) {
  const pl = await gpu.pipeline((await rd("../../web/wgsl/i64.wgsl")) + (await rd("../../web/wgsl/mlp.wgsl")), { entry: "silu_block", label: "silu_block" });
  const { parseSafetensors } = await import("../../web/sft.js");
  const cases = [];
  const man = JSON.parse(new TextDecoder().decode(await fetchOk("../../pack/manifest.json")));
  const st = man.tensors["tab.sig"];
  const sig = new Int32Array((await fetchOk(`../../pack/${st.src}`)).slice(st.offset, st.offset + st.bytes).buffer);
  const sigB = gpu.buffer(sig);

  async function mlp(gu, R) {
    const b = [gpu.buffer(gu), sigB, gpu.buffer(R * 3072), gpu.buffer(R * 24 * 4), gpu.buffer(R * 3072 * 8)];
    await gpu.dispatch(pl, b, [R, 24], "silu_block");
    return { D8: new Int8Array(await gpu.readback(b[2])), De: new Int32Array(await gpu.readback(b[3])), h: new BigInt64Array(await gpu.readback(b[4])) };
  }

  // synthetic
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  const G = 197678546;   // certified max |g|, |u| (DESIGN.md 2.3)
  const rowsF = [
    (c) => [c % 2 ? G : -G, c % 3 ? G : -G],                                  // extremes: blocks hit the cap
    () => [0, 0],                                                               // all zero: e = 0
    (c) => [(c * 64) - 98304, (c % 7) - 3],                                     // g across the table, tiny u
    (c) => [-(c << 6) - 63, 4096 + c],                                          // negative g at bin edges
    () => [((rnd() >>> 4) % (2 * G)) - G, ((rnd() >>> 4) % (2 * G)) - G],       // random in the certified range
    () => [((rnd() >>> 16) - 32768) * 64, ((rnd() >>> 20) - 2048)],             // random small
  ];
  const R = rowsF.length, gu = new Int32Array(R * 6144);
  rowsF.forEach((f, r) => { for (let c = 0; c < 3072; c++) { const [g, u] = f(c); gu[r * 6144 + c] = g; gu[r * 6144 + 3072 + c] = u; } });
  const got = await mlp(gu, R), want = refMlp(gu, sig, R);
  cases.push({ name: "synthetic h (cap, zero, table bins, negative edges, random)", got: got.h, want: want.h, shape: [R, 3072] });
  cases.push({ name: "synthetic D8", got: got.D8, want: want.D8, shape: [R, 3072] });
  cases.push({ name: "synthetic De", got: got.De, want: want.De, shape: [R, 24] });

  // golden
  for (const [file, sc, l] of [["A_L0", "A", 0], ["B_L0", "B", 0], ["A_L12", "A", 12], ["C_L3", "C", 3]]) {
    const b = await fetchOk(`../../golden/${file}.safetensors`);
    if (!b) continue;
    const T = parseSafetensors(b).tensors, g = (k) => T[`${sc}/L${l}/${k}`];
    const Rg = g("g").shape[0], guG = new Int32Array(Rg * 6144);
    for (let r = 0; r < Rg; r++) { guG.set(g("g").data.subarray(r * 3072, r * 3072 + 3072), r * 6144); guG.set(g("u").data.subarray(r * 3072, r * 3072 + 3072), r * 6144 + 3072); }
    const o = await mlp(guG, Rg);
    cases.push({ name: `golden ${sc} L${l} g,u -> h`, got: o.h, want: g("h").data, shape: [Rg, 3072] });
    cases.push({ name: `golden ${sc} L${l} -> D8`, got: o.D8, want: g("D8").data, shape: [Rg, 3072] });
    cases.push({ name: `golden ${sc} L${l} -> De`, got: o.De, want: g("De").data, shape: [Rg, 24] });
  }
  return cases;
}
