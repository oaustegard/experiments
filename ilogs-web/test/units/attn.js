// Unit attn (U8): web/wgsl/attn_p.wgsl and attn_pv.wgsl.
//   synthetic: n = 1028 (the largest cache in ilogs-lm), rows at the bounds (every key visible with equal scores, so
//              l = 4095 * 1028 and |acc| = 4095 * 127 * 1028), head windows, a row that sees 3 keys, shifts 0..9 and -1,
//              against the JS reference below.
//   golden:    the K/V cache replayed from the light taps of every row of every step, then S, M, P, l, accPV, o and A8
//              at every full-tap row of A L0, B L0, A L12 and C L3 (C L3 has 245-key head windows).
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());
const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
const UNI = { usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST };
const pack8 = (i8) => new Uint32Array(Int8Array.from(i8).buffer);
const NEG = -(2 ** 31), H = 16, HK = 8, G = H / HK;
const [C1, C2, C3] = [22671, 7610, 1327];

// JS reference for one row: q8 Int8Array [H*128]; K, V Int8Array [HK, n, 128] of the row's slot; kpos Int32Array [n]
function refRow(q8, K, V, kpos, n, p, wj, sinks, win, qsh, ev, sa) {
  const S = new Int32Array(H * n), P = new Int32Array(H * n), M = new Int32Array(H), L = new Int32Array(H);
  const acc = new Int32Array(H * 128), o = new Int32Array(H * 128), A8 = new Int8Array(H * 128);
  for (let h = 0; h < H; h++) {
    const j = Math.floor(h / G);
    let mx = NEG;
    for (let k = 0; k < n; k++) {
      const kp = kpos[k];
      const vis = kp >= 0 && kp <= p && (!win || kp >= p - wj[j] + 1 || kp < sinks);
      let s = NEG;
      if (vis) { s = 0; for (let d = 0; d < 128; d++) s += q8[h * 128 + d] * K[(j * n + k) * 128 + d]; mx = Math.max(mx, s); }
      S[h * n + k] = s;
    }
    M[h] = mx;
    let l = 0;
    for (let k = 0; k < n; k++) {
      const s = S[h * n + k];
      if (s === NEG) continue;
      const sh = qsh[h];
      const dd = sh >= 0 ? (mx - s) >> sh : (mx - s) << -sh;
      const e = dd >> 6, f = dd & 63;
      const y = 32768 - ((f * (C1 - ((f * (C2 - ((f * C3) >> 6))) >> 6))) >> 6);
      P[h * n + k] = Math.min(y >> 3, 4095) >> Math.min(e, 31);
      l += P[h * n + k];
    }
    L[h] = Math.max(l, 1);
    const lb = BigInt(L[h]);
    for (let d = 0; d < 128; d++) {
      let a = 0;
      for (let k = 0; k < n; k++) a += P[h * n + k] * V[(j * n + k) * 128 + d];
      acc[h * 128 + d] = a;
      const mag = Number(((BigInt(Math.abs(a)) << 16n) + (lb >> 1n)) / lb);
      o[h * 128 + d] = a < 0 ? -mag : mag;
      const x = o[h * 128 + d] * 2 ** ev[j * 128 + d];
      A8[h * 128 + d] = Math.max(-127, Math.min(127, Math.floor((x + 2 ** (sa - 1)) / 2 ** sa)));
    }
  }
  return { S, P, M, L, acc, o, A8 };
}

export async function run({ gpu }) {
  const plP = await gpu.pipeline(await rd("../../web/wgsl/attn_p.wgsl"), { entry: "attn_p", label: "attn_p" });
  const plV = await gpu.pipeline(await rd("../../web/wgsl/attn_pv.wgsl"), { entry: "attn_pv", label: "attn_pv" });
  const cases = [];

  // inputs: Q8 Int8 [R,H,128], Kc/Vc Int8 [slots,HK,n,128], kpos Int32 [slots,n], rows Int32 [R,2], qe Int32 [R,H,2]
  const attend = async ({ R, n, Q8, Kc, Vc, kpos, rows, qe, wj, sinks, win, ev, sa }) => {
    const S = gpu.buffer(R * H * n * 4), P = gpu.buffer(R * H * n * 4), ML = gpu.buffer(R * H * 8);
    const rowB = gpu.buffer(rows);
    await gpu.dispatch(plP, [gpu.buffer(pack8(Q8)), gpu.buffer(pack8(Kc)), gpu.buffer(kpos), rowB, gpu.buffer(qe), S, P, ML,
      gpu.buffer(new Int32Array([n, sinks, win, 0, ...wj]), UNI)], [R, H], "attn_p");
    const acc = gpu.buffer(R * H * 512), o = gpu.buffer(R * H * 512), A8 = gpu.buffer(R * H * 128);
    await gpu.dispatch(plV, [P, gpu.buffer(pack8(Vc)), rowB, ML, gpu.buffer(ev), acc, o, A8,
      gpu.buffer(new Int32Array([n, sa, 0, 0]), UNI)], [R, H], "attn_pv");
    const ml = new Int32Array(await gpu.readback(ML));
    return {
      S: new Int32Array(await gpu.readback(S)), P: new Int32Array(await gpu.readback(P)),
      M: ml.filter((_, i) => i % 2 === 0), L: ml.filter((_, i) => i % 2 === 1),
      acc: new Int32Array(await gpu.readback(acc)), o: new Int32Array(await gpu.readback(o)), A8: new Int8Array(await gpu.readback(A8)),
    };
  };

  // ---- synthetic, n = 1028
  {
    let seed = 12345;
    const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const n = 1028, slots = 2, sinks = 4, win = 1, sa = 16;
    const wj = [245, 245, 245, 1024, 245, 1024, 1024, 1024];
    const Kc = new Int8Array(slots * HK * n * 128), Vc = new Int8Array(slots * HK * n * 128), kpos = new Int32Array(slots * n);
    for (let i = 0; i < Kc.length; i++) Kc[i] = ri(-127, 127);
    for (let s = 0; s < slots; s++) {
      const perm = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const k = ri(0, i); [perm[i], perm[k]] = [perm[k], perm[i]]; }
      kpos.set(perm, s * n);
      for (let j = 0; j < HK; j++) for (let k = 0; k < n; k++) for (let d = 0; d < 128; d++) {
        const v = s === 0 ? (j % 2 ? -127 : 127) : ri(-127, 127);     // slot 0: |acc| at its bound
        Vc[((s * HK + j) * n + k) * 128 + d] = v;
      }
    }
    // rows: (slot 1, p 1027, random q), (slot 0, p 1027, q = 0: equal scores), (slot 1, p 600: windows), (slot 0, p 2)
    const rowsL = [[1, 1027], [0, 1027], [1, 600], [0, 2]], R = rowsL.length;
    const Q8 = new Int8Array(R * H * 128), qe = new Int32Array(R * H * 2);
    for (let r = 0; r < R; r++) for (let i = 0; i < H * 128; i++) Q8[r * H * 128 + i] = r === 1 ? 0 : ri(-127, 127);
    for (let r = 0; r < R; r++) for (let h = 0; h < H; h++) qe[(r * H + h) * 2 + 1] = h === 15 ? -1 : h % 10;
    const ev = Int32Array.from({ length: HK * 128 }, (_, i) => (i < 128 ? 3 : ri(0, 3)));
    const rows = new Int32Array(rowsL.flat());
    const got = await attend({ R, n, Q8, Kc, Vc, kpos, rows, qe, wj, sinks, win, ev, sa });
    const want = { S: [], P: [], M: [], L: [], acc: [], o: [], A8: [] };
    for (let r = 0; r < R; r++) {
      const [s, p] = rowsL[r], sl = (a) => a.subarray(s * HK * n * 128, (s + 1) * HK * n * 128);
      const w = refRow(Q8.subarray(r * H * 128, (r + 1) * H * 128), sl(Kc), sl(Vc), kpos.subarray(s * n, (s + 1) * n), n, p, wj, sinks, win,
        Array.from({ length: H }, (_, h) => qe[(r * H + h) * 2 + 1]), ev, sa);
      for (const k in want) want[k].push(...w[k]);
    }
    const T = { S: Int32Array, P: Int32Array, M: Int32Array, L: Int32Array, acc: Int32Array, o: Int32Array, A8: Int8Array };
    for (const k in want) cases.push({ name: `synthetic n=1028 ${k}`, got: got[k], want: T[k].from(want[k]) });
    const lmax = Math.max(...got.L), amax = Math.max(...got.acc.map(Math.abs));
    cases.push({ name: `synthetic bounds reached: l max ${lmax} (4095*1028 = ${4095 * 1028}), |acc| max ${amax} (${4095 * 127 * 1028})`,
      ok: lmax === 4095 * 1028 && amax === 4095 * 127 * 1028 });
  }

  // ---- golden
  const manB = await fetchOk("../../pack/manifest.json");
  if (!manB) return [...cases, { name: "attn golden cases", ok: false, note: "pack/manifest.json not found" }];
  const man = JSON.parse(new TextDecoder().decode(manB));
  const shards = {};
  const tensor = async (name, Ctor) => {
    const t = man.tensors[name];
    shards[t.src] ??= await fetchOk(`../../pack/${t.src}`);
    return new Ctor(shards[t.src].slice(t.offset, t.offset + t.bytes).buffer);
  };
  const { parseSafetensors } = await import("../../web/sft.js");
  const idx = JSON.parse(new TextDecoder().decode(await fetchOk("../../golden/index.json") ?? await fetchOk("../golden-smoke/index.json")));
  const gold = {};
  for (const f of Object.keys(idx.files)) {
    const b = (await fetchOk(`../../golden/${f}`)) ?? (await fetchOk(`../golden-smoke/${f}`));
    if (b) Object.assign(gold, parseSafetensors(b).tensors);
  }

  for (const [sc, l] of [["A", 0], ["B", 0], ["A", 12], ["C", 3]]) {
    const g = (k) => gold[`${sc}/L${l}/${k}`];
    if (!g("S")) continue;
    const meta = idx.scenarios[sc], cfg = meta.layer_cfg[String(l)];
    const rslot = gold[`${sc}/rows/rslot`].data, rpos = gold[`${sc}/rows/rpos`].data;
    const K8 = g("K8"), V8 = g("V8"), cs = g("cslot").data;
    if (!K8 || K8.shape[0] !== rslot.length) { cases.push({ name: `${sc} L${l}: light K8/V8 taps missing`, ok: false }); continue; }
    const n = cfg.n, slots = meta.slots, Rf = g("full_idx").data.length, fullIdx = Array.from(g("full_idx").data);
    const wj = Array.from({ length: HK }, (_, j) => (cfg.head_windows[String(j)] ?? [cfg.window])[0]);
    const ev = await tensor(`L${l}.ev`, Int32Array), sa = man.layers[l].sa;
    if (man.layers[l].static[2] !== 1) { cases.push({ name: `${sc} L${l}: site a is not static`, ok: false }); continue; }
    const Kc = new Int8Array(slots * HK * n * 128), Vc = new Int8Array(slots * HK * n * 128), kpos = new Int32Array(slots * n).fill(-1);
    const out = { S: new Int32Array(Rf * H * n), P: new Int32Array(Rf * H * n), M: new Int32Array(Rf * H), L: new Int32Array(Rf * H),
      acc: new Int32Array(Rf * H * 128), o: new Int32Array(Rf * H * 128), A8: new Int8Array(Rf * H * 128) };
    const resets = new Map(meta.resets.map(([t, s]) => [t, s]));
    for (let t = 0; t < meta.steps; t++) {
      if (resets.has(t)) kpos.fill(-1, resets.get(t) * n, (resets.get(t) + 1) * n);
      const a = meta.step_offsets[t], e = meta.step_offsets[t + 1];
      for (let r = a; r < e; r++) {
        for (let j = 0; j < HK; j++) {
          const d = ((rslot[r] * HK + j) * n + cs[r]) * 128;
          Kc.set(K8.data.subarray((r * HK + j) * 128, (r * HK + j + 1) * 128), d);
          Vc.set(V8.data.subarray((r * HK + j) * 128, (r * HK + j + 1) * 128), d);
        }
        kpos[rslot[r] * n + cs[r]] = rpos[r];
      }
      const fs = fullIdx.map((r, f) => [r, f]).filter(([r]) => r >= a && r < e);
      if (!fs.length) continue;
      const R = fs.length, Q8 = new Int8Array(R * H * 128), qe = new Int32Array(R * H * 2), rows = new Int32Array(R * 2);
      fs.forEach(([r, f], i) => {
        Q8.set(g("Q8").data.subarray(f * H * 128, (f + 1) * H * 128), i * H * 128);
        for (let h = 0; h < H; h++) { qe[(i * H + h) * 2] = g("qe").data[f * H + h]; qe[(i * H + h) * 2 + 1] = g("qshift").data[f * H + h]; }
        rows[i * 2] = rslot[r]; rows[i * 2 + 1] = rpos[r];
      });
      const got = await attend({ R, n, Q8, Kc, Vc, kpos, rows, qe, wj, sinks: cfg.sinks, win: cfg.window ? 1 : 0, ev, sa });
      fs.forEach(([, f], i) => {
        for (const k of ["S", "P"]) out[k].set(got[k].subarray(i * H * n, (i + 1) * H * n), f * H * n);
        for (const k of ["M", "L"]) out[k].set(got[k].subarray(i * H, (i + 1) * H), f * H);
        for (const k of ["acc", "o", "A8"]) out[k].set(got[k].subarray(i * H * 128, (i + 1) * H * 128), f * H * 128);
      });
    }
    const tag = `${sc} L${l} (${Rf} rows, n=${n}${Object.keys(cfg.head_windows).length ? ", head windows" : ""})`;
    cases.push({ name: `${tag} S`, got: out.S, want: g("S").data, shape: [Rf, H, n] });
    cases.push({ name: `${tag} M`, got: out.M, want: g("M").data, shape: [Rf, H] });
    cases.push({ name: `${tag} P`, got: out.P, want: g("P").data, shape: [Rf, H, n] });
    cases.push({ name: `${tag} l`, got: out.L, want: g("l").data, shape: [Rf, H] });
    cases.push({ name: `${tag} accPV`, got: out.acc, want: g("accPV").data, shape: [Rf, H, 128] });
    cases.push({ name: `${tag} o`, got: out.o, want: g("o").data, shape: [Rf, H, 128] });
    cases.push({ name: `${tag} A8`, got: out.A8, want: g("A8").data, shape: [Rf, H * 128] });
  }
  return cases;
}
