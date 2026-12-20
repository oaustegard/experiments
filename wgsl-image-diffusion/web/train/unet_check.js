// Forward and per-tensor gradient check of UNetTrainer against the float64 torch fixture (run/unet_ref.py), run by
// run/unet_check.mjs in headless Chromium on SwiftShader. Exports check(device, io, { res, micro }).
import { UNetTrainer, paramLayout, pack } from "./unet.js";

const relL2 = (a, b) => { let n = 0, d = 0; for (let i = 0; i < b.length; i++) { const e = a[i] - b[i]; n += e * e; d += b[i] * b[i]; } return Math.sqrt(n) / Math.max(Math.sqrt(d), 1e-30); };
const maxRel = (a, b) => { let e = 0, m = 0; for (let i = 0; i < b.length; i++) { e = Math.max(e, Math.abs(a[i] - b[i])); m = Math.max(m, Math.abs(b[i])); } return e / Math.max(m, 1e-30); };

export async function check(device, io, { res = 32, micro = 0, tol = 1e-4 } = {}) {
  const dir = `fixtures/unet${res}`;
  const meta = await io.fetchJson(`${dir}/meta.json`);
  const data = new Float32Array(await io.fetchBytes(`${dir}/data.bin`));
  const sec = (k) => { const [o, n] = meta.sections[k]; return data.subarray(o, o + n); };
  const B = meta.batch, M = micro || B, nmb = B / M;
  const lines = [];
  const say = (s) => { lines.push(s); io.log(s); };
  const pl = paramLayout(meta.nclass);
  const names = pl.layout.map((e) => e.name);
  if (names.length !== meta.names.length || names.some((n) => !meta.names.includes(n))) throw new Error("parameter names differ from the fixture's");
  const params = {}; for (const n of names) params[n] = sec("p:" + n);
  const t0 = performance.now();
  const tr = await UNetTrainer.create(device, { N: M, res, nclass: meta.nclass });
  say(`unet${res}: ${(tr.nParams / 1e6).toFixed(2)}M params, batch ${B} as ${nmb} micro-batch(es) of ${M}; compiled in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  tr.setParams(pack(params, meta.nclass));
  const x = sec("x"), temb = sec("temb"), w = sec("w"), target = sec("target"), per = 3 * res * res;
  const inv = 1 / (B * per), v = new Float32Array(B * per);
  tr.zeroGrad();
  const t1 = performance.now();
  for (let k = 0; k < nmb; k++) {
    tr.loadBatch({ x: x.subarray(k * M * per, (k + 1) * M * per), temb: temb.subarray(k * M * 128, (k + 1) * M * 128), w: w.subarray(k * M * (meta.nclass + 1), (k + 1) * M * (meta.nclass + 1)), target: target.subarray(k * M * per, (k + 1) * M * per) });
    tr.recordAccumulate({ inv, slot: k });
    await tr.flush();
    v.set(await tr.readOutput(), k * M * per);
  }
  const lossGpu = new Float32Array(await tr.read(tr.LOSS)).slice(0, nmb).reduce((a, b) => a + b, 0);
  const grads = await tr.readGrads();
  say(`forward+backward ${((performance.now() - t1) / 1000).toFixed(1)} s`);
  const vRef = sec("v"), lossRef = sec("loss")[0];
  const fwdErr = relL2(v, vRef), fwdMax = maxRel(v, vRef), lossErr = Math.abs(lossGpu - lossRef) / Math.abs(lossRef);
  say(`forward: v rel L2 ${fwdErr.toExponential(2)} (max|err|/max|ref| ${fwdMax.toExponential(2)}), torch f32 ${meta.torch_f32.v.toExponential(2)}`);
  say(`loss: wgsl ${lossGpu.toPrecision(9)}, float64 ${lossRef.toPrecision(9)}, rel ${lossErr.toExponential(2)}, torch f32 ${meta.torch_f32.loss.toExponential(2)}`);
  say(`gradient rel L2 vs float64 (wgsl | torch f32), per tensor:`);
  let worst = null, worstT = null, bad = 0;
  for (const n of names) {
    const e = relL2(grads[n], sec("g:" + n)), t = meta.torch_f32.grads[n];
    if (!Number.isFinite(e) || e > tol) bad++;
    if (!worst || !(e <= worst.e)) worst = { n, e, t };
    if (worstT === null || t > worstT.t) worstT = { n, t };
    say(`  ${n.padEnd(22)} ${e.toExponential(2)} | ${t.toExponential(2)}`);
  }
  say(`worst gradient tensor: ${worst.n} ${worst.e.toExponential(2)} (torch f32 on it ${worst.t.toExponential(2)}); torch f32's own worst: ${worstT.n} ${worstT.t.toExponential(2)}`);
  const ok = Number.isFinite(fwdErr) && fwdErr <= tol && Number.isFinite(lossErr) && lossErr <= tol && bad === 0;
  say(`${ok ? "PASS" : "FAIL"}: forward ${fwdErr.toExponential(2)}, loss ${lossErr.toExponential(2)}, ${names.length - bad}/${names.length} tensors <= ${tol}`);
  return { ok, lines, fwdErr, lossErr, worst, bad };
}
