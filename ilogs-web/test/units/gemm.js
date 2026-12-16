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

  // golden cases: pick up when golden/index.json appears
  try {
    const r = await fetch(new URL("../../golden/index.json", import.meta.url));
    cases.push({ name: "golden present", ok: true, note: r.ok ? "golden/index.json found; golden GEMM cases not yet wired" : "golden/index.json absent: golden cases skipped" });
  } catch { /* none */ }
  return cases;
}
