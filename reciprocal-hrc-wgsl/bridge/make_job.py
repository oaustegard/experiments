"""Writes bridge/job.js: hrc.js inlined (imported from a Blob, so the job does not depend on a push), the parity
fixtures as inputs, and timing at N = 128, 256, 512 in both modes. Submit with the hub's scripts/gpu_bridge.py:
  python3 bridge/make_job.py && python3 <hub>/scripts/gpu_bridge.py submit bridge/job.js --id hrc-mac-1 \
     --input n64ref_e=results/fixtures/n64-ref.e.npy ... (see the printed command)"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
EXP = HERE.parent
src = (EXP / "web" / "hrc.js").read_text()
body = r"""
const SRC = __SRC__;
const { HRC } = await import(URL.createObjectURL(new Blob([SRC], { type: "text/javascript" })));
const device = await ctx.gpu();
const arr = (x) => (x && x.data ? x.data : x);
const pad4 = (a, n) => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 4 + c] = a[i * 3 + c]; return o; };
const parity = [];
for (const name of __FIX__) {
  const [N, mode] = name.split("-"); const n = (+N.slice(1)) ** 2;
  const e = arr(ctx.inputs[name.replace("-", "") + "_e"]), T = arr(ctx.inputs[name.replace("-", "") + "_T"]), G = arr(ctx.inputs[name.replace("-", "") + "_G"]);
  const h = new HRC(device, +N.slice(1), { mode: mode === "tent" ? 1 : 0 });
  h.setScene(pad4(e, n), pad4(T, n)); h.run();
  const g = await h.readGrad();
  let d = 0, m = 0;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { d = Math.max(d, Math.abs(g[i * 4 + c] - G[i * 3 + c])); m = Math.max(m, Math.abs(G[i * 3 + c])); }
  parity.push({ name, rel: d / m }); ctx.log(name, d / m);
  h.destroy();
}
const timing = [];
const combos = [[128, 0], [128, 1], [256, 0], [256, 1], [512, 0], [512, 1]];
for (const [k, [N, mode]] of combos.entries()) {
  ctx.progress(k / combos.length, `N=${N}`);
  const n = N * N, e = new Float32Array(n * 4), T = new Float32Array(n * 4);
  let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) { const u = r(); const lit = u < 0.01, w = u > 0.9; for (let c = 0; c < 3; c++) { e[i * 4 + c] = lit ? 5 * r() : 0; T[i * 4 + c] = lit || w ? 0 : u > 0.8 ? 0.97 : 1; } }
  const h = new HRC(device, N, { mode });
  h.setScene(e, T);
  for (let i = 0; i < 5; i++) { h.run(); await device.queue.onSubmittedWorkDone(); }
  const one = [];
  for (let i = 0; i < 30; i++) { const t0 = performance.now(); h.run(); await device.queue.onSubmittedWorkDone(); one.push(performance.now() - t0); }
  one.sort((a, b) => a - b);
  const t0 = performance.now();
  for (let i = 0; i < 60; i++) h.run();
  await device.queue.onSubmittedWorkDone();
  const piped = (performance.now() - t0) / 60;
  timing.push({ N, mode: mode ? "tent" : "ref", median_ms: +one[15].toFixed(3), min_ms: +one[0].toFixed(3), pipelined_ms: +piped.toFixed(3), mb: Math.round(h.bytes / 2 ** 20) });
  ctx.log(JSON.stringify(timing[timing.length - 1]));
  h.destroy();
}
return { parity, timing, describe: ctx.describe ? (await ctx.describe()).adapter ?? null : null };
"""
fix = ["n32-ref", "n32-tent", "n64-ref", "n64-tent"]
(HERE / "job.js").write_text(body.replace("__SRC__", json.dumps(src)).replace("__FIX__", json.dumps(fix)))
fx = EXP / "results" / "fixtures"
args = []
for name in fix:
    N = int(name.split("-")[0][1:])
    for t in ("e", "T", "G"):
        a = np.fromfile(fx / f"{name}.{t}.bin", dtype=np.float32)
        p = fx / f"{name}.{t}.npy"
        np.save(p, a)
        args.append(f"--input {name.replace('-', '')}_{t}={p}")
print(" ".join(args))
