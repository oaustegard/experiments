// Unit i64: every function of web/wgsl/i64.wgsl against JS BigInt, on random vectors and edge vectors.
// Interface (DESIGN.md 5.2): export run({ device }, opts) -> [{ name, n, mismatches, first }].
// opts.mutate = { find, replace } edits the library source once (to prove a broken variant is caught);
// opts.nRandom (default 100000) sets the random vectors per function.
export const name = "i64";

const M64 = (1n << 64n) - 1n, M32 = 0xffffffffn;
const u64 = (x) => BigInt.asUintN(64, x), s64 = (x) => BigInt.asIntN(64, x);
const B = (x) => BigInt(x);

let seed = 0x9e3779b9 >>> 0;
const r32 = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
const rbits = (w) => { let v = 0n; for (let i = 0; i < 3; i++) v = (v << 32n) | B(r32()); return v & ((1n << B(w)) - 1n); };
const rwidth = (max) => r32() % (max + 1);

// argument types: edge list and random generator, both returning BigInt
const T = {
  u32: { edges: [0n, 1n, 2n, 0xffffn, 0x10000n, 0x7fffffffn, 0x80000000n, 0xfffffffen, M32, 0x12345678n],
         rand: () => rbits(rwidth(32)) },
  i32: { edges: [0n, 1n, -1n, 2n, -2n, 0x7fffffffn, -0x80000000n, 0x7ffffffen, -0x7fffffffn, 32767n, -32768n],
         rand: () => { const v = rbits(rwidth(31)); return r32() & 1 ? -v : v; } },
  i64: { edges: [0n, 1n, -1n, 0x7fffffffn, -0x80000000n, 0x80000000n, M32, 1n << 32n, -(1n << 32n), (1n << 62n),
                 (1n << 63n) - 1n, -(1n << 63n), 0x0000ffff0000ffffn, -0x0000ffff0000ffffn, 0x00000001ffffffffn],
         rand: () => { const v = rbits(rwidth(63)); return r32() & 1 ? -v : v; } },
  u64: { edges: [0n, 1n, M32, 1n << 32n, (1n << 63n), M64, M64 - 1n, 0x00ffffffffffffffn, 255n, 256n, 1n << 46n],
         rand: () => rbits(rwidth(64)) },
  sh64: { edges: [0n, 1n, 15n, 16n, 30n, 31n, 32n, 33n, 47n, 62n, 63n], rand: () => B(r32() % 64) },
  rqsh: { edges: [-31n, -1n, 0n, 1n, 2n, 16n, 31n, 32n, 33n, 62n, 63n], rand: () => B((r32() % 95) - 31) },
  lim: { edges: [0n, 1n, 127n, 32767n, 127n << 20n, 0x7fffffffn], rand: () => rbits(rwidth(31)) },
  div24: { edges: [1n, 2n, 3n, 255n, 256n, 257n, (1n << 24n) - 1n, (1n << 24n) - 2n, 1n << 23n, (1n << 23n) + 1n],
           rand: () => { const w = 1 + rwidth(23); return 1n + rbits(w) % ((1n << 24n) - 1n); } },
  n48: { edges: [0n, 1n, 2n, 3n, 4n, 8n, 15n, 16n, (1n << 46n), (1n << 48n) - 1n, ((1n << 24n) - 1n) ** 2n,
                 ((1n << 24n) - 1n) ** 2n - 1n, ((1n << 23n)) ** 2n, (1n << 46n) - 1n, M32, 1n << 32n],
         rand: () => rbits(rwidth(48)) },
};
const isqrt = (n) => { if (n < 2n) return n; let x = 1n << B((n.toString(2).length + 1) >> 1); for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; } };
const clampn = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// op: id (the switch index in the harness), types, wgsl, ref -> BigInt (compared as the u64 of {lo, hi}; scalar results have hi 0)
const OPS = [
  ["umul32", ["u32", "u32"], "put(i, umul32(a.lo, b.lo));", (a, b) => a * b],
  ["smul", ["i32", "u32"], "put(i, smul(bitcast<i32>(a.lo), b.lo));", (a, b) => s64(a * b)],
  ["add64", ["i64", "i64"], "put(i, add64(a, b));", (a, b) => s64(a + b)],
  ["sub64", ["i64", "i64"], "put(i, sub64(a, b));", (a, b) => s64(a - b)],
  ["neg64", ["i64"], "put(i, neg64(a));", (a) => s64(-a)],
  ["abs64", ["i64"], "put(i, abs64(a));", (a) => s64(a < 0n ? -a : a)],
  ["cmp64", ["i64", "i64"], "put32(i, bitcast<u32>(cmp64(a, b)));", (a, b) => BigInt.asUintN(32, a < b ? -1n : a > b ? 1n : 0n)],
  ["shl64", ["i64", "sh64"], "put(i, shl64(a, b.lo));", (a, k) => s64(a << k)],
  ["lsr64", ["i64", "sh64"], "put(i, lsr64(a, b.lo));", (a, k) => s64(u64(a) >> k)],
  ["asr64", ["i64", "sh64"], "put(i, asr64(a, b.lo));", (a, k) => a >> k],
  ["rq64", ["i64", "rqsh"], "put(i, rq64(a, bitcast<i32>(b.lo)));", (p, sh) => (sh > 0n ? s64(p + (1n << (sh - 1n))) >> sh : s64(p << -sh))],
  ["sat_add", ["i32", "i64"], "put32(i, bitcast<u32>(sat_add(bitcast<i32>(a.lo), b)));", (x, y) => BigInt.asUintN(32, clampn(x + y, -0x7fffffffn, 0x7fffffffn))],
  ["clamp64", ["i64", "lim"], "put32(i, bitcast<u32>(clamp64(a, bitcast<i32>(b.lo))));", (a, lim) => BigInt.asUintN(32, clampn(a, -lim, lim))],
  ["smul64", ["i64", "u32"], "put(i, smul64(a, b.lo));", (a, m) => s64(a * m)],
  ["smul_i64", ["i32", "i64"], "put(i, smul_i64(bitcast<i32>(a.lo), b));", (a, p) => s64(a * p)],
  ["udiv64_24", ["u64", "div24"], "put(i, udiv64_24(a, b.lo));", (n, d) => n / d],
  ["isqrt64", ["n48"], "put32(i, isqrt64(a));", (n) => isqrt(n)],
  ["bitlen", ["u32"], "put32(i, bitlen(a.lo));", (x) => B(x.toString(2).length - (x === 0n ? 1 : 0))],
  ["fits_i32", ["i64"], "put32(i, select(0u, 1u, fits_i32(a)));", (a) => (a >= -0x80000000n && a < 0x80000000n ? 1n : 0n)],
  ["to_i32", ["i64"], "put32(i, bitcast<u32>(to_i32(a)));", (a) => a & M32],
  ["i64_of_i32", ["i32"], "put(i, i64_of_i32(bitcast<i32>(a.lo)));", (a) => a],
  ["i64_of_u32", ["u32"], "put(i, i64_of_u32(a.lo));", (a) => a],
];

const wide = (t) => t === "i64" || t === "u64" || t === "n48";
// encode args into 4 words: arg0 in words 0-1, arg1 in words 2-3 (narrow types use the low word)
function encode(types, args, w, at) {
  let p = at;
  types.forEach((t, j) => { const v = u64(args[j]); w[p + 2 * j] = Number(v & M32); w[p + 2 * j + 1] = wide(t) ? Number(v >> 32n) : 0; });
}
const fix = (t, v) => (t === "i64" ? s64(v) : v);   // random i64 generators already signed

function cases(types, nRandom) {
  const out = [];
  const E = types.map((t) => T[t].edges);
  if (types.length === 1) E[0].forEach((a) => out.push([a]));
  else E[0].forEach((a) => E[1].forEach((b) => out.push([a, b])));
  const nEdge = out.length;
  for (let k = 0; k < nRandom; k++) out.push(types.map((t) => fix(t, T[t].rand())));
  return { list: out, nEdge };
}

const HARNESS = (body) => `
override OP: u32 = 0u;
@group(0) @binding(0) var<storage, read> IN: array<u32>;
@group(0) @binding(1) var<storage, read_write> OUT: array<u32>;
fn put(i: u32, r: I64) { OUT[2u * i] = r.lo; OUT[2u * i + 1u] = r.hi; }
fn put32(i: u32, v: u32) { OUT[2u * i] = v; OUT[2u * i + 1u] = 0u; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let i = g.x;
  if (i >= arrayLength(&IN) / 4u) { return; }
  let a = I64(IN[4u * i], IN[4u * i + 1u]);
  let b = I64(IN[4u * i + 2u], IN[4u * i + 3u]);
  switch (OP) {
${body}
    default: { }
  }
}`;

export async function run({ device, source }, opts = {}) {
  const nRandom = opts.nRandom ?? 100000;
  let lib = source ?? (await (await fetch(new URL("../../web/wgsl/i64.wgsl", import.meta.url))).text());
  if (opts.mutate) {
    if (lib.split(opts.mutate.find).length !== 2) throw new Error("mutation target must occur exactly once: " + opts.mutate.find);
    lib = lib.replace(opts.mutate.find, opts.mutate.replace);
  }
  const body = OPS.map((o, id) => `    case ${id}u: { ${o[2]} }`).join("\n");
  const code = lib + HARNESS(body);
  const mod = device.createShaderModule({ code });
  const info = await mod.getCompilationInfo();
  const errs = info.messages.filter((m) => m.type === "error").map((m) => `line ${m.lineNum}: ${m.message}`);
  if (errs.length) return [{ name: "compile", n: 1, mismatches: errs.length, first: errs.slice(0, 3).join(" | ") }];
  const results = [];
  for (let id = 0; id < OPS.length; id++) {
    if (opts.only && opts.only !== OPS[id][0]) continue;
    const [fname, types, , ref] = OPS[id];
    const { list, nEdge } = cases(types, nRandom);
    const n = list.length;
    const inp = new Uint32Array(4 * n);
    list.forEach((args, k) => encode(types, args, inp, 4 * k));
    const ib = device.createBuffer({ size: inp.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ib, 0, inp);
    const ob = device.createBuffer({ size: 8 * n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const st = device.createBuffer({ size: 8 * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const pipe = await device.createComputePipelineAsync({ layout: "auto", compute: { module: mod, entryPoint: "main", constants: { OP: id } } });
    const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ib } }, { binding: 1, resource: { buffer: ob } }] });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass(); pass.setPipeline(pipe); pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end();
    enc.copyBufferToBuffer(ob, 0, st, 0, 8 * n);
    device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const got = new Uint32Array(st.getMappedRange().slice(0));
    st.unmap(); ib.destroy(); ob.destroy(); st.destroy();
    let mism = 0, first = null;
    for (let k = 0; k < n; k++) {
      const want = u64(ref(...list[k]));
      const have = (B(got[2 * k + 1]) << 32n) | B(got[2 * k]);
      if (want !== have) {
        mism++;
        if (!first) first = `${k < nEdge ? "edge" : "rand"} #${k} args=[${list[k].join(",")}] got=0x${have.toString(16)} want=0x${want.toString(16)}`;
      }
    }
    results.push({ name: fname, n, mismatches: mism, first });
  }
  return results;
}
