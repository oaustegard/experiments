// Unit gemm (U5): web/wgsl/gemm.wgsl against a JS BigInt GEMM, byte for byte.
const rd = async (p) => (await (await fetch(new URL(p, import.meta.url))).text());

let seed = 0x1234567;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
const rint = () => (rnd() >>> 8) % 255 - 127;           // -127..127
const sign = () => (rnd() >>> 16) & 1 ? 127 : -127;

// Reference: exact integer dot products. Chunks of 256 terms are summed in Number (< 2^53, exact),
// the chunks are accumulated as BigInt.
function dot(x, xo, w, wo, a, b) {
  let t = 0n;
  for (let s = a; s < b; s += 256) {
    let c = 0; const e = Math.min(b, s + 256);
    for (let k = s; k < e; k++) c += x[xo + k] * w[wo + k];
    t += BigInt(c);
  }
  return t;
}
const refGemm = (x, w, R, N, K) => {
  const o = new Int32Array(R * N);
  for (let r = 0; r < R; r++) for (let n = 0; n < N; n++) o[r * N + n] = Number(BigInt.asIntN(32, dot(x, r * K, w, n * K, 0, K)));
  return o;
};
const refBlk = (x, w, R, N, K, NB) => {
  const B = K / NB, o = new Int32Array(R * N * NB);
  for (let r = 0; r < R; r++) for (let n = 0; n < N; n++) for (let c = 0; c < NB; c++)
    o[(r * N + n) * NB + c] = Number(dot(x, r * K, w, n * K, c * B, (c + 1) * B));
  return o;
};
const refSum = (part, e, R, N, NB) => {
  const o = new BigUint64Array(R * N);
  for (let i = 0; i < R * N; i++) {
    const r = Math.floor(i / N); let p = 0n;
    for (let c = 0; c < NB; c++) p += BigInt(part[i * NB + c]) << BigInt(e[r * NB + c]);
    o[i] = BigInt.asUintN(64, p);
  }
  return new Uint32Array(o.buffer);
};

export async function run({ gpu }) {
  const gemm = await rd("../../web/wgsl/gemm.wgsl");
  const sumsrc = (await rd("../../web/wgsl/i64.wgsl")) + gemm + (await rd("../../web/wgsl/gemm_sum.wgsl"));
  const pls = {};
  const get = async (key, src, entry) => (pls[key] ??= await gpu.pipeline(src, { entry, label: key }));
  const cases = [];

  // one GPU run; weights may be tampered on the GPU side only (wTamper)
  async function exec(entry, x, w, R, N, K, NB, outWords, e, wTamper) {
    const src = entry === "gemm_blk_sum" ? sumsrc : gemm;
    const pl = await get(entry, src, entry);
    const wg = wTamper ? Int8Array.from(w) : w;
    if (wTamper) wg[wTamper] = wg[wTamper] === 127 ? 126 : wg[wTamper] + 1;
    const bufs = [gpu.buffer(x), gpu.buffer(wg), gpu.buffer(outWords * 4), gpu.buffer(new Uint32Array([R, N, K / 4, NB]))];
    if (e) bufs.push(gpu.buffer(e));
    await gpu.dispatch(pl, bufs, [Math.ceil(N / 64), R], entry);
    return new Uint32Array(await gpu.readback(bufs[2], outWords * 4));
  }

  const mk = (len, f) => Int8Array.from({ length: len }, f);
  const plain = [
    ["1x1024x4096 random", 1, 4096, 1024, () => rint(), () => rint()],
    ["16x1024x6144 random", 16, 6144, 1024, () => rint(), () => rint()],
    ["4x3072x1024 random", 4, 1024, 3072, () => rint(), () => rint()],
    ["1x1024x4096 x=+127 w=+-127", 1, 4096, 1024, () => 127, sign],
    ["1x1024x4096 x=-127 w=+-127", 1, 4096, 1024, () => -127, sign],
    ["4x3072x1024 x=+127 w=+-127", 4, 1024, 3072, () => 127, sign],
    ["4x3072x1024 x=-127 w=+-127", 4, 1024, 3072, () => -127, sign],
    ["4x3072x1024 x=-127 w=-127 (max acc)", 4, 1024, 3072, () => -127, () => -127],
  ];
  for (const [name, R, N, K, fx, fw] of plain) {
    const x = mk(R * K, fx), w = mk(N * K, fw);
    const got = new Int32Array((await exec("gemm", x, w, R, N, K, 1, R * N)).buffer);
    cases.push({ name: `gemm ${name}`, got, want: refGemm(x, w, R, N, K), shape: [R, N] });
  }

  // block form: K = 3072 = 24 blocks of 128
  const R = 4, N = 256, K = 3072, NB = 24;
  const bl = [["random", () => rint(), () => rint()], ["x=+127 w=+-127", () => 127, sign], ["x=-127 w=+-127", () => -127, sign], ["x=-127 w=-127", () => -127, () => -127]];
  for (const [name, fx, fw] of bl) {
    const x = mk(R * K, fx), w = mk(N * K, fw);
    const part = refBlk(x, w, R, N, K, NB);
    cases.push({ name: `gemm_blk ${name}`, got: new Int32Array((await exec("gemm_blk", x, w, R, N, K, NB, R * N * NB)).buffer), want: part, shape: [R, N, NB] });
    const e = Int32Array.from({ length: R * NB }, (_, i) => (i * 7 + 3) % 21);
    cases.push({ name: `gemm_blk_sum ${name}`, got: await exec("gemm_blk_sum", x, w, R, N, K, NB, R * N * 2, e), want: refSum(part, e, R, N, NB), shape: [R, N, 2] });
  }

  // planted wrong weight byte must be caught
  {
    const R2 = 4, N2 = 1024, K2 = 3072;
    const x = mk(R2 * K2, () => rint()), w = mk(N2 * K2, () => rint());
    const got = new Int32Array((await exec("gemm", x, w, R2, N2, K2, 1, R2 * N2, null, 5 * K2 + 100)).buffer);
    const want = refGemm(x, w, R2, N2, K2);
    let bad = 0; for (let i = 0; i < want.length; i++) bad += got[i] !== want[i];
    cases.push({ name: "planted wrong weight byte is detected", ok: bad > 0, note: `${bad} mismatching outputs (expected > 0)` });
  }

  // golden cases: the CPU reference's own activations and accumulators, with the real layer weights from the pack.
  // Uses golden/ (full dump, gitignored) when present, else test/golden-smoke/ (committed); the pack must be at ../../pack.
  const { parseSafetensors } = await import("../../web/sft.js");
  const fetchOk = async (p) => { const r = await fetch(new URL(p, import.meta.url)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
  const manBytes = await fetchOk("../../pack/manifest.json");
  if (!manBytes) {
    cases.push({ name: "golden GEMM cases", ok: false, note: "pack/manifest.json not found: link ilogs-web/pack to a pack from tools/make_pack.py" });
    return cases;
  }
  const man = JSON.parse(new TextDecoder().decode(manBytes));
  const shard = await fetchOk(`../../pack/${man.tensors["L0.qkv.w"].src}`);
  const wOf = (name) => { const t = man.tensors[name]; return new Int8Array(shard.buffer, shard.byteOffset + t.offset, t.bytes); };
  const sets = [];
  for (const [dir, file, sc] of [["../../golden/", "A_L0.safetensors", "A"], ["../../golden/", "B_L0.safetensors", "B"], ["../golden-smoke/", "A_smoke.safetensors", "A"]]) {
    const b = await fetchOk(dir + file);
    if (b) sets.push([`${dir.includes("smoke") ? "smoke " : ""}${sc}`, sc, parseSafetensors(b).tensors]);
    if (b && dir.includes("smoke") === false && sc === "B") break;  // full dump found: skip the smoke copy
  }
  for (const [label, sc, T] of sets) {
    const g = (k) => T[`${sc}/L0/${k}`];
    const R = g("X8_1").shape[0];
    for (const [xin, wname, acc, N, K] of [["X8_1", "L0.qkv.w", "acc_qkv", 4096, 1024], ["A8", "L0.o.w", "acc_o", 1024, 2048], ["X8_2", "L0.gu.w", "acc_gu", 6144, 1024]]) {
      const got = new Int32Array((await exec("gemm", g(xin).data, wOf(wname), R, N, K, 1, R * N)).buffer);
      cases.push({ name: `golden ${label} L0 ${xin} x ${wname} -> ${acc}`, got, want: g(acc).data, shape: [R, N] });
    }
    // block-scaled down GEMM: D8 [R, 3072] in 24 blocks of 128 with exponents De [R, 24] -> p (I64) [R, 1024]
    const got = await exec("gemm_blk_sum", g("D8").data, wOf("L0.down.w"), R, 1024, 3072, 24, R * 1024 * 2, g("De").data);
    const pw = g("p").data;
    cases.push({ name: `golden ${label} L0 D8 x L0.down.w (blocks << De) -> p`, got, want: new Uint32Array(pw.buffer, pw.byteOffset, pw.length * 2), shape: [R, 1024, 2] });
  }
  if (!sets.length) cases.push({ name: "golden GEMM cases", ok: false, note: "no golden data found (golden/ or test/golden-smoke/)" });
  return cases;
}
