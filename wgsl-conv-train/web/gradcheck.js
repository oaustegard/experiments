// Gradcheck of web/convnet.js against PyTorch, on the fixtures in fixtures/gradcheck (run/reference.py fixtures).
// Exports for run/headless.mjs (node run/headless.mjs gradcheck:<export> out.json) and for GPU Bridge jobs:
//   forward   network output vs torch float64 (16->64 and 64->256), ok when rel L2 <= 1e-5
//   layers    per-block fixtures: output, input gradient and parameter gradients for dy
//   network   loss, flat gradient, output and post-Adam parameters of both networks; run/compare.py judges
//   network16 the same for the 16 -> 64 network only (fast iteration)
// Float arrays travel as base64 (little-endian f32) so the JSON stays small; run/compare.py decodes them.
import { ConvTrainer } from "./convnet.js";
import { upsampleLayout } from "./upsampler.js";

const b64 = (a) => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};

async function loadMeta(io) { return io.fetchJson("fixtures/gradcheck/meta.json"); }
const bin = async (io, file, T = Float32Array) => new T(await io.fetchBytes(`fixtures/gradcheck/${file}`));

function relL2(x, y) {
  let num = 0, den = 0;
  for (let i = 0; i < y.length; i++) { num += (x[i] - y[i]) ** 2; den += y[i] ** 2; }
  return Math.sqrt(num / Math.max(den, 1e-300));
}

async function runNet(device, io, meta, key, { backward }) {
  const m = meta.networks[key], N = m.batch, lo = m.lo, hi = m.hi;
  const t0 = performance.now();
  const tr = await ConvTrainer.create(device, { ops: upsampleLayout(), N, res: lo });
  const initMs = performance.now() - t0;
  const bad = m.tensors.find((x) => tr.off[x.name] !== x.offset);
  if (tr.nParams !== m.numel || bad) throw new Error(`layout mismatch: ${tr.nParams} vs ${m.numel} ${bad?.name}`);
  const p0 = await bin(io, m.files.params.f32), x = await bin(io, m.files.x.f32), t = await bin(io, m.files.target.f32);
  tr.setParams(p0);
  tr.loadInput(x);
  tr.loadTarget(t);
  const t1 = performance.now();
  const res = { key, batch: N, lo, hi, initMs, nParams: tr.nParams };
  if (!backward) {
    tr.recordForward();
    res.y = await tr.read(tr.out.buf, tr.outN);
    res.fwdMs = performance.now() - t1;
    return res;
  }
  tr.zeroGrad();
  tr.recordAccumulate({ inv: 1 / (N * 3 * hi * hi), slot: 0 });
  res.y = await tr.read(tr.out.buf, tr.outN);
  res.stepMs = performance.now() - t1;
  res.loss = (await tr.read(tr.LOSS, 1))[0];
  res.grad = await tr.read(tr.GRD);
  const a = m.adam;
  tr.adamStep({ lr: a.lr, step: a.step, b1: a.betas[0], b2: a.betas[1], eps: a.eps, clip: a.clip });
  res.params1 = await tr.read(tr.PRM);
  res.gradNorm = (await tr.read(tr.NRM, 1))[0];
  return res;
}

async function nets(device, io, keys, backward) {
  const meta = await loadMeta(io);
  const out = {};
  for (const key of keys) {
    const r = await runNet(device, io, meta, key, { backward });
    io.log(`${key}: ${backward ? `loss ${r.loss} gradNorm ${r.gradNorm} step ${r.stepMs.toFixed(0)} ms` : `fwd ${r.fwdMs.toFixed(0)} ms`}`);
    out[key] = r;
  }
  return { meta, out };
}

const pack = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, ArrayBuffer.isView(v) ? b64(v) : v]));

export async function forward(device, io) {
  const { meta, out } = await nets(device, io, Object.keys((await loadMeta(io)).networks), false);
  const res = {};
  let ok = true;
  for (const [key, r] of Object.entries(out)) {
    const ref = await bin(io, meta.networks[key].files.y.f64, Float64Array);
    let maxErr = 0, maxRef = 0;
    for (let i = 0; i < ref.length; i++) { maxErr = Math.max(maxErr, Math.abs(r.y[i] - ref[i])); maxRef = Math.max(maxRef, Math.abs(ref[i])); }
    const rel = relL2(r.y, ref);
    res[key] = { relL2: rel, maxAbsOverMaxRef: maxErr / maxRef, fwdMs: r.fwdMs, n: ref.length };
    if (!(rel <= 1e-5)) ok = false;
  }
  return { kind: "forward", ok, tol: 1e-5, nets: res };
}

export async function network(device, io, keys = null) {
  const meta = await loadMeta(io);
  const { out } = await nets(device, io, keys ?? Object.keys(meta.networks), true);
  return { kind: "network", ok: true, nets: Object.fromEntries(Object.entries(out).map(([k, r]) => [k, pack(r)])) };
}

export async function network16(device, io) { return network(device, io, ["net16to64"]); }

export async function layers(device, io) {
  const meta = await loadMeta(io);
  const res = {};
  for (const [name, m] of Object.entries(meta.layers)) {
    const [N, cin, H] = m.input_shapes[0], [, cout, Ho] = m.output_shape;
    const isOut = m.tensors[0].name.startsWith("n_out");
    const up = !isOut && Ho > H;
    const ops = isOut ? [["srout", "out", cin, cout]] : [...(up ? [["up", "up", cin, cin]] : []), ["srres", "blk", cin, cout]];
    const tr = await ConvTrainer.create(device, { ops, N, res: H, image: isOut ? { res: m.input_shapes[1][2] } : null });
    const bad = m.tensors.find((x) => tr.off[x.name] !== x.offset);
    if (tr.nParams !== m.tensors.reduce((u, x) => u + x.size, 0) || bad) throw new Error(`${name}: layout mismatch ${bad?.name}`);
    tr.setParams(await bin(io, m.files.params.f32));
    tr.loadInput(await bin(io, m.files.x0.f32), isOut ? await bin(io, m.files.x1.f32) : null);
    tr.loadDY(await bin(io, m.files.dy.f32));
    tr.zeroGrad();
    tr.recordForward();
    const dx = tr.recordBackward();
    const y = await tr.read(tr.out.buf, tr.outN);
    const dparams = await tr.read(tr.GRD);
    const dx0 = await tr.read(dx, N * cin * H * H);
    io.log(`layer ${name}: done`);
    res[name] = pack({ y, dparams, dx0 });
  }
  return { kind: "layers", ok: true, layers: res };
}
