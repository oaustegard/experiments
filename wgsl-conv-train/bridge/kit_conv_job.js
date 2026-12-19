// GPU Bridge job body: webgpu-kit conv-net training kernels, parity then timing, on the job's device.
// Inputs: cfg (@json, arrives parsed) = { kit_sha, reps = 5, batch = 16, inner = 4, chunks = [256, 1024, 4096],
//   kit_base (default https://cdn.jsdelivr.net/gh/oaustegard/webgpu-kit@<kit_sha>/), skip_tests, max_part_floats }.
// 1. runConvOps and runConvNormOps from the kit's tests/ (pass/total, per-case lines).
// 2. Per-kernel timing at the 64->256 upsampler's shapes (wgsl-image-diffusion/train/upsample.py layout, GROUPS 16):
//    median over `reps` batches of `inner` dispatches, each batch awaited with onSubmittedWorkDone; conv GFLOP/s;
//    weight-gradient pixel chunk picked from `chunks` per shape.
// 3. projected_step_ms = one forward + backward of every layer + the L1 loss (no optimizer, EMA or residual-gradient adds).
const cfg = ctx.inputs.cfg;
if (!cfg || !cfg.kit_sha) throw new Error("cfg.kit_sha is required");
const base = (cfg.kit_base || `https://cdn.jsdelivr.net/gh/oaustegard/webgpu-kit@${cfg.kit_sha}/`).replace(/\/?$/, "/");
const reps = cfg.reps ?? 5, B = cfg.batch ?? 16, inner = cfg.inner ?? 4, chunks = cfg.chunks ?? [256, 1024, 4096];
const maxPart = cfg.max_part_floats ?? (1 << 24);
const GROUPS = 16;

ctx.progress(0.01, "loading kit");
const { SpecRunner } = await ctx.importModule(base + "train/spec.js");
const { kernels } = await ctx.importModule(base + "train/kernels.js");
const conv = await ctx.importModule(base + "train/conv.js");
const norm = await ctx.importModule(base + "train/convnorm.js");
const device = await ctx.gpu();

let info = {};
try { const d = ctx.describe ? await ctx.describe() : null; info = d?.adapter ?? d?.info ?? {}; } catch (e) { ctx.log("describe failed: " + e); }
const dev = { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, subgroupMinSize: info.subgroupMinSize, subgroupMaxSize: info.subgroupMaxSize };

// ---- 1. parity ----
let cases = [], pass = null, total = null;
if (!cfg.skip_tests) {
  ctx.progress(0.03, "parity");
  const { runConvOps } = await ctx.importModule(base + "tests/conv_ops.js");
  const { runConvNormOps } = await ctx.importModule(base + "tests/convnorm_ops.js");
  const log = (m) => ctx.log(m);
  const res = [...await runConvOps(device, { log }), ...await runConvNormOps(device, { log })];
  cases = res.map((r) => ({ name: r.name, op: r.op, pass: !!r.pass, rel: r.rel, abs: r.abs, line: `${r.pass ? "ok  " : "FAIL"} ${r.name} rel ${Number(r.rel).toExponential(2)} abs ${Number(r.abs).toExponential(2)}` }));
  total = cases.length; pass = cases.filter((c) => c.pass).length;
  ctx.log(`parity ${pass}/${total}`);
}

// ---- 2. timing ----
const rn = new SpecRunner(device);
await rn.compile({ ...conv.convKernels(), ...norm.convNormKernels(), sumz: kernels({ H: 64, NH: 2, D: 32, I: 48 }).sumz });

let seed = 12345;
const rnd = (n, s = 1) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; a[i] = ((seed >>> 8) / 16777216 - 0.5) * s; } return a; };
const made = [];
const mk = (label, n, init = true) => { const b = rn.buf(label, n, init ? rnd(n, 0.5) : null); made.push(b); return b; };
const free = () => { for (const b of made) b.destroy(); made.length = 0; rn.bgCache.clear(); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// time `record()` (records ops onto rn) as `inner` repeats per awaited batch; ms per single repeat
async function time(record) {
  const batch = async () => { for (let i = 0; i < inner; i++) record(); const t0 = performance.now(); await rn.flush(false); await device.queue.onSubmittedWorkDone(); return (performance.now() - t0) / inner; };
  await batch();   // warm-up
  const ms = [];
  for (let r = 0; r < reps; r++) ms.push(await batch());
  return median(ms);
}

// the layer list: forward convs / norms, each with a count and its backward ops
const convs = new Map(), norms = new Map();
const addConv = (s, needDx = true) => { const k = JSON.stringify([s.K, s.Cin, s.Hin, s.Cout, s.up, s.xf, s.res, s.rShift, needDx]); const e = convs.get(k) ?? { s, needDx, count: 0 }; e.count++; convs.set(k, e); };
const addNorm = (C, HW, act) => { const k = `${C}|${HW}|${act}`; const e = norms.get(k) ?? { C, HW, act, cpg: C / GROUPS, count: 0 }; e.count++; norms.set(k, e); };
const c3 = (Cin, Cout, Hin, up, xf, res = 0, rShift = 0) => ({ K: 3, N: B, Cin, Hin, Win: Hin, Cout, wOff: 0, up, hasB: 1, xf, res, rShift, acc: 0 });
const c1 = (Cin, Cout, Hin, up) => ({ K: 1, N: B, Cin, Hin, Win: Hin, Cout, wOff: 0, up, hasB: 1, xf: 0, res: 0, rShift: 0, acc: 0 });
addConv(c3(3, 64, 64, 0, 0), false);   // conv_in: no input gradient
const blocks = [];
for (let i = 0; i < 6; i++) blocks.push([64, 64, 64, 0]);
blocks.push([64, 64, 64, 1], [64, 64, 128, 0], [64, 32, 128, 1], [32, 32, 256, 0]);   // r6, r7, r8, r9: [cin, cout, Hin, up]
blocks.forEach(([cin, cout, H, up], i) => {
  const Ho = H << up;
  addNorm(cin, H * H, 1);
  addConv(c3(cin, cout, H, up, 1), i > 0);   // r0's input is conv_in's output: still needs dx
  addNorm(cout, Ho * Ho, 1);
  if (cin !== cout) { addConv(c1(cin, cout, H, up)); addConv(c3(cout, cout, Ho, 0, 1, 1, 0)); }
  else addConv(c3(cout, cout, Ho, 0, 1, 1, up));   // identity skip of the (upsampled) input
});
addNorm(32, 256 * 256, 1);
addConv(c3(32, 3, 256, 0, 1, 1, 2));   // srout: + up4(input)

const flops = (s) => 2 * s.N * (s.Hin << s.up) * (s.Win << s.up) * s.Cout * s.Cin * s.K * s.K;
const timing = [];
let stepMs = 0, done = 0;
const nTotal = convs.size + norms.size + 1;
const step = (label) => ctx.progress(0.1 + 0.88 * (done++ / nTotal), label);

for (const { s, needDx, count } of convs.values()) {
  const tag = `conv${s.K} ${s.Cin}->${s.Cout} ${s.Hin}${s.up ? "x2" : ""}`;
  step(tag);
  const Ho = s.Hin << s.up, nIn = s.N * s.Cin * s.Hin * s.Win, nOut = s.N * s.Cout * Ho * Ho, nP = s.Cin * s.K * s.K * s.Cout + s.Cout;
  const X = mk("X", nIn), PRM = mk("PRM", nP), GNS = mk("GNS", 2 * s.N * s.Cin + 2 * s.N * GROUPS), R = mk("R", s.res ? s.N * s.Cout * (Ho >> s.rShift) * (Ho >> s.rShift) : 16), Y = mk("Y", nOut), DY = mk("DY", nOut), DX = mk("DX", nIn, false), GRD = mk("GRD", nP, false);
  const fl = flops(s), row = { kernel: "conv fwd", shape: tag, xf: s.xf, up: s.up, res: s.res, count, flops: fl };
  row.ms = await time(() => conv.recordConv(rn, s, { X, PRM, GNS, R, Y }));
  row.gflops = fl / row.ms / 1e6;
  timing.push(row);
  let bwd = 0;
  if (needDx) {
    const r = { kernel: "conv dx", shape: tag, count, flops: fl };
    r.ms = await time(() => conv.recordConvDx(rn, s, { DY, PRM, DX }));
    r.gflops = fl / r.ms / 1e6; timing.push(r); bwd += r.ms;
  }
  let best = null;
  for (const pc of chunks) {
    const { n } = conv.convDwParts(s, pc);
    if (n > maxPart) continue;
    const PART = mk("PART", n, false);
    const ms = await time(() => conv.recordConvDw(rn, s, { X, GNS, DY, PART, GRD }, pc));
    const r = { kernel: "conv dw+sumz", shape: tag, pxChunk: pc, count, flops: fl, ms, gflops: fl / ms / 1e6 };
    timing.push(r);
    if (!best || ms < best.ms) best = r;
    PART.destroy(); made.splice(made.indexOf(PART), 1); rn.bgCache.clear();
  }
  if (!best) throw new Error(`no dw pxChunk fits max_part_floats for ${tag}`);
  best.chosen = true; bwd += best.ms;
  stepMs += count * (row.ms + bwd);
  free();
}

for (const { C, HW, act, cpg, count } of norms.values()) {
  const tag = `gn ${C}ch ${Math.sqrt(HW)}^2`;
  step(tag);
  const N = B, G = C / cpg, n = N * C * HW;
  const X = mk("X", n), PRM = mk("PRM", 2 * C + 4), GNS = mk("GNS", 2 * N * C + 2 * N * G), DA = mk("DA", n), PART = mk("PART", 2 * N * C, false), DX = mk("DX", n, false), GRD = mk("GRD", 2 * C + 4, false);
  const s = { N, C, HW, cpg, gOff: 0, act, eps: 1e-5 };
  const a = { kernel: "gn_stats", shape: tag, count, ms: await time(() => rn.op("gn_stats", [X, PRM, GNS], s, N * G)) };
  const b = { kernel: "gn_bwd_red", shape: tag, count, ms: await time(() => rn.op("gn_bwd_red", [X, GNS, DA, PART], s, N * G)) };
  const c = { kernel: "gn_bwd_dx", shape: tag, count, ms: await time(() => rn.op("gn_bwd_dx", [X, GNS, DA, PART, PRM, DX], { ...s, acc: 0 }, norm.g256(n))) };
  const d = { kernel: "gn_pgrad", shape: tag, count, ms: await time(() => rn.op("gn_pgrad", [PART, GRD], { N, C, gOff: 0, acc: 1 }, 1)) };
  for (const r of [a, b, c, d]) { timing.push(r); stepMs += count * r.ms; }
  free();
}

{
  step("l1_loss");
  const n = B * 3 * 256 * 256, nw = norm.g256(n);
  const Y = mk("Y", n), T = mk("T", n), DY = mk("DY", n, false), PART = mk("PART", nw, false), LOSS = mk("LOSS", 4, false);
  const r = { kernel: "l1_loss+psum", shape: `${B}x3x256x256`, count: 1, ms: await time(() => { rn.op("l1_loss", [Y, T, DY, PART], { n, inv: 1 / n }, nw); rn.op("psum", [PART, LOSS], { n: nw, slot: 0, scale: 1 / n }, 1); }) };
  timing.push(r); stepMs += r.ms;
  free();
}

for (const r of timing) { for (const k of ["ms", "gflops"]) if (r[k] !== undefined) r[k] = Number(r[k].toPrecision(5)); }
ctx.log(timing.map((r) => `${r.kernel} ${r.shape}${r.pxChunk ? " pc" + r.pxChunk : ""}${r.chosen ? "*" : ""} x${r.count}: ${r.ms} ms${r.gflops ? " " + r.gflops + " GFLOP/s" : ""}`).join("\n"));
ctx.progress(1, "done");
return { device: dev, kit_sha: cfg.kit_sha, batch: B, reps, inner, pass, total, cases, timing, projected_step_ms: Number(stepMs.toPrecision(6)) };
