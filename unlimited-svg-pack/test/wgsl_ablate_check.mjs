// Compiles decoder-kernels.js's ablateWGSL in headless Chromium (SwiftShader) and runs it on a known vector:
//   node test/wgsl_ablate_check.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve, launch } from "./decoder_ops.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, ".."), EXP = path.basename(ROOT);
const { server, url } = await serve(REPO), browser = await launch();
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  [page error]", e.message));
  await page.goto(`${url}/${EXP}/test/usvg.html?noop=1`).catch(() => {});
  const r = await page.evaluate(async (mod) => {
    const K = await import(mod);
    const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice();
    const m = d.createShaderModule({ code: K.ablateWGSL() });
    const msgs = (await m.getCompilationInfo()).messages.map((x) => `${x.type} ${x.lineNum}:${x.linePos} ${x.message}`);
    d.pushErrorScope("validation");
    const pipe = d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: "main" } });
    const perr = await d.popErrorScope();
    if (perr) return { msgs, pipeline: perr.message };
    // H = 1280; X = random, D = two unit vectors; mode 0 then 1 (attn) after X += A, then mode 2 on a copy
    const H = 1280, rnd = (s) => () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5;
    const r1 = rnd(7), x = Float32Array.from({ length: H }, r1), add = Float32Array.from({ length: H }, r1);
    const dv = new Float32Array(2 * H); for (let i = 0; i < 2 * H; i++) dv[i] = r1();
    for (let k = 0; k < 2; k++) { let n = 0; for (let h = 0; h < H; h++) n += dv[k * H + h] ** 2; n = Math.sqrt(n); for (let h = 0; h < H; h++) dv[k * H + h] /= n; }
    const B = (arr, usage) => { const b = d.createBuffer({ size: arr.byteLength, usage: usage | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, arr); return b; };
    const Db = B(dv, GPUBufferUsage.STORAGE), Xb = B(x, GPUBufferUsage.STORAGE), Sb = B(new Float32Array(H), GPUBufferUsage.STORAGE);
    const run = async (mode, alpha) => {
      const u = new ArrayBuffer(64); new Uint32Array(u).set([H, 1, mode, 0]); new Float32Array(u).set([alpha], 12);
      const ub = B(new Uint8Array(u), GPUBufferUsage.UNIFORM);
      const g = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [ub, Db, Xb, Sb].map((b, i) => ({ binding: i, resource: { buffer: b } })) });
      const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, g); p.dispatchWorkgroups(1); p.end(); d.queue.submit([e.finish()]);
      await d.queue.onSubmittedWorkDone();
    };
    const read = async () => { const rb = d.createBuffer({ size: H * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); const e = d.createCommandEncoder(); e.copyBufferToBuffer(Xb, 0, rb, 0, H * 4); d.queue.submit([e.finish()]); await rb.mapAsync(GPUMapMode.READ); return new Float32Array(rb.getMappedRange().slice(0)); };
    await run(0, 1);                                              // S = x
    const xa = x.map((v, h) => v + add[h]); d.queue.writeBuffer(Xb, 0, xa);   // the "attention output" add
    await run(1, 1);
    const got = await read();
    // expected: xa - ((add . d1) d1), d1 = direction 1
    let c = 0; for (let h = 0; h < H; h++) c += add[h] * dv[H + h];
    let err1 = 0; for (let h = 0; h < H; h++) err1 = Math.max(err1, Math.abs(got[h] - (xa[h] - c * dv[H + h])));
    await run(2, 0.5);
    const got2 = await read();
    let c2 = 0; for (let h = 0; h < H; h++) c2 += got[h] * dv[H + h];
    let err2 = 0; for (let h = 0; h < H; h++) err2 = Math.max(err2, Math.abs(got2[h] - (got[h] - 0.5 * c2 * dv[H + h])));
    let resid = 0; for (let h = 0; h < H; h++) resid += (got[h] - x[h]) * dv[H + h];   // attention part left along d1: ~0
    return { msgs, pipeline: "ok", maxErrAttn: err1, maxErrResid: err2, attnLeftAlongDir: resid };
  }, `${url}/${EXP}/web/decoder-kernels.js`);
  console.log(JSON.stringify(r));
  const ok = r.pipeline === "ok" && r.maxErrAttn < 1e-5 && r.maxErrResid < 1e-5 && Math.abs(r.attnLeftAlongDir) < 1e-4;
  console.log(ok ? "PASS" : "FAIL"); process.exitCode = ok ? 0 : 1;
} finally { await browser.close(); server.close(); }
