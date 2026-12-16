// Unit norm (U6): web/wgsl/norm.wgsl and web/wgsl/embed.wgsl.
// Golden: x_in -> X8_1 and x_mid -> X8_2 (layer 0 of A and B; layer 12 of A, where s0 > 0 occurs; layer 3 of C),
// with the layer's G1/G2 and n1/n2 from the pack; tokens -> x_in of layer 0 for every row of A, B and C.
// Synthetic: rows at +-(2^31 - 1), all-zero rows, and mixed magnitudes, against a BigInt transcription of L1.
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };

// BigInt reference of DESIGN.md 1.2 L1 (floor shifts throughout)
function isqrt(n) { if (n < 2n) return n; let x = BigInt(Math.floor(Math.sqrt(Number(n)))); while (x * x > n) x--; while ((x + 1n) * (x + 1n) <= n) x++; return x; }
function bitlen(v) { return v === 0n ? 0 : v.toString(2).length; }
function refNorm(x, G, mN, shN, R) {
  const out = new Int8Array(R * 1024);
  for (let r = 0; r < R; r++) {
    const row = Array.from(x.subarray(r * 1024, r * 1024 + 1024), BigInt);
    const mx = row.reduce((a, v) => (v < 0n ? -v : v) > a ? (v < 0n ? -v : v) : a, 0n);
    const s0 = BigInt(Math.max(bitlen(mx) - 18, 0));
    const xs = row.map((v) => v >> s0);
    const n = isqrt(xs.reduce((a, v) => a + v * v, 0n)) + 1n;
    const Rq = (BigInt(mN) << 30n) / n;
    for (let c = 0; c < 1024; c++) {
      const y = (xs[c] * Rq + 32768n) >> 16n;
      let X = (y * BigInt(G[c]) + (1n << BigInt(shN - 1))) >> BigInt(shN);
      X = X > 127n ? 127n : X < -127n ? -127n : X;
      out[r * 1024 + c] = Number(X);
    }
  }
  return out;
}

export async function run({ gpu }) {
  const lib = await rd("../../web/wgsl/i64.wgsl");
  const plN = await gpu.pipeline(lib + (await rd("../../web/wgsl/norm.wgsl")), { entry: "norm8", label: "norm8" });
  const plE = await gpu.pipeline(await rd("../../web/wgsl/embed.wgsl"), { entry: "embed", label: "embed" });
  const { parseSafetensors } = await import("../../web/sft.js");
  const cases = [];

  async function norm(x, G, mN, shN, R) {
    const bufs = [gpu.buffer(x), gpu.buffer(G), gpu.buffer(R * 1024), gpu.buffer(R * 16), gpu.buffer(new Uint32Array([R, mN, shN, 0]))];
    await gpu.dispatch(plN, bufs, [R], "norm8");
    return { X8: new Int8Array(await gpu.readback(bufs[2], R * 1024)), dbg: new Uint32Array(await gpu.readback(bufs[3], R * 16)) };
  }

  // synthetic, against the BigInt reference, with real-looking parameters (mN, shN, G inside the certified ranges)
  let seed = 99;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  const G = Int32Array.from({ length: 1024 }, () => ((rnd() >>> 8) % 32769) - 16384);
  const SAT = 2147483647;
  const syn = [
    ["all +SAT", () => SAT], ["all -SAT", () => -SAT], ["alternating +-SAT", (i) => (i & 1 ? SAT : -SAT)],
    ["zeros", () => 0], ["one nonzero", (i) => (i === 517 ? -123456789 : 0)],
    ["random 2^31", () => (rnd() | 0) === -2147483648 ? 0 : rnd() | 0], ["random 2^20", () => ((rnd() >>> 11) - (1 << 20))],
    ["random 2^14", () => ((rnd() >>> 17) - (1 << 14))],
  ];
  for (const [mN, shN] of [[16768, 31], [29056, 34], [22000, 33]]) {
    const R = syn.length, x = new Int32Array(R * 1024);
    syn.forEach(([, f], r) => { for (let c = 0; c < 1024; c++) x[r * 1024 + c] = f(c); });
    const { X8 } = await norm(x, G, mN, shN, R);
    cases.push({ name: `synthetic rows mN=${mN} shN=${shN} (${syn.map((s) => s[0]).join(", ")})`, got: X8, want: refNorm(x, G, mN, shN, R), shape: [R, 1024] });
  }

  // golden
  const manB = await fetchOk("../../pack/manifest.json");
  if (!manB) { cases.push({ name: "golden norm cases", ok: false, note: "pack/manifest.json not found" }); return cases; }
  const man = JSON.parse(new TextDecoder().decode(manB));
  const shards = {};
  const tensor = async (name, Ctor) => {
    const t = man.tensors[name];
    shards[t.src] ??= await fetchOk(`../../pack/${t.src}`);
    const b = shards[t.src].slice(t.offset, t.offset + t.bytes);
    return new Ctor(b.buffer);
  };
  const gold = {};
  for (const f of ["A_L0", "A_L12", "B_L0", "C_L0", "C_L3", "A_rows", "B_rows", "C_rows"]) {
    const b = await fetchOk(`../../golden/${f}.safetensors`);
    if (b) Object.assign(gold, parseSafetensors(b).tensors);
  }
  if (!Object.keys(gold).length) {
    const b = await fetchOk("../golden-smoke/A_smoke.safetensors");
    if (b) Object.assign(gold, parseSafetensors(b).tensors);
  }
  for (const [sc, l] of [["A", 0], ["B", 0], ["A", 12], ["C", 3]]) {
    const xin = gold[`${sc}/L${l}/full/x_in`] ?? gold[`${sc}/L${l}/x_in`];
    if (!gold[`${sc}/L${l}/X8_1`] || !xin) continue;
    const R = gold[`${sc}/L${l}/X8_1`].shape[0];
    for (const [src, want, Gn, nn, s0name] of [[xin, "X8_1", "G1", "n1", "n1_s0"], [gold[`${sc}/L${l}/x_mid`], "X8_2", "G2", "n2", null]]) {
      const Gl = await tensor(`L${l}.${Gn}`, Int32Array), np = await tensor(`L${l}.${nn}`, Int32Array);
      const { X8, dbg } = await norm(src.data, Gl, np[0], np[1], R);
      cases.push({ name: `golden ${sc} L${l} ${want}`, got: X8, want: gold[`${sc}/L${l}/${want}`].data, shape: [R, 1024] });
      if (s0name) {
        const s0 = Int32Array.from({ length: R }, (_, r) => dbg[r * 4]), nv = Int32Array.from({ length: R }, (_, r) => dbg[r * 4 + 1]);
        cases.push({ name: `golden ${sc} L${l} n1_s0 (max ${Math.max(...s0)})`, got: s0, want: gold[`${sc}/L${l}/n1_s0`].data });
        cases.push({ name: `golden ${sc} L${l} n1_n`, got: nv, want: gold[`${sc}/L${l}/n1_n`].data });
      }
    }
  }

  // embedding: every row's token -> layer-0 x_in (light taps cover all rows)
  const headM = await tensor("head.m", Int32Array), pairM = await tensor("pair.in.m", Int32Array);
  const wsh = [];
  for (const k of Object.keys(man.tensors)) if (/^head\.w\.\d+$/.test(k)) wsh.push([k, man.tensors[k].row0, man.tensors[k].shape[0]]);
  for (const sc of ["A", "B", "C"]) {
    const tok = gold[`${sc}/rows/tok`], want = gold[`${sc}/L0/x_in`];
    if (!tok || !want) continue;
    const R = tok.shape[0], x = gpu.buffer(R * 4096);
    const groups = new Map();
    for (let r = 0; r < R; r++) {
      const t = tok.data[r];
      let key, wrow, mtab, midx;
      if (t >= man.model.pairs.base) { key = "pair.in.w"; wrow = t - man.model.pairs.base; mtab = "pair"; midx = wrow; }
      else { const s = wsh.find(([, r0, n]) => t >= r0 && t < r0 + n); key = s[0]; wrow = t - s[1]; mtab = "head"; midx = t; }
      if (!groups.has(key)) groups.set(key, { mtab, sel: [] });
      groups.get(key).sel.push(wrow, midx, r, 0);
    }
    for (const [key, { mtab, sel }] of groups) {
      const w = gpu.buffer(await tensor(key, Uint32Array));
      await gpu.dispatch(plE, [w, gpu.buffer(mtab === "pair" ? pairM : headM), gpu.buffer(new Uint32Array(sel)), x], [sel.length / 4], "embed");
    }
    cases.push({ name: `golden ${sc} embed tok -> L0 x_in (${R} rows, ${groups.size} shards)`, got: new Int32Array(await gpu.readback(x, R * 4096)), want: want.data, shape: [R, 1024] });
  }
  return cases;
}
