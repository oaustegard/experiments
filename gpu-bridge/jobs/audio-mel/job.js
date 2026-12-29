// Whisper's log-mel front end on a real GPU: webgpu-kit's audio.js against whisper-pack's float64 CPU
// implementation of the same thing, in the same tab, on the same samples. 30 s of 16 kHz audio, a
// 400-point transform, hop 160, 3,000 frames, 80 or 128 mels.
//
// whisper-pack/web/mel.js takes 105-130 ms per chunk, which is the loop the GPU kernels were written
// for; whether they actually beat it has never been measured, because SwiftShader (the only adapter a
// container has) is a CPU rasterizer and its timings mean nothing. This job answers that, and says
// where the time goes: the three passes are timestamped separately, so a front end that turns out to be
// bound by the filterbank rather than by the FFT shows it.
//
// The samples come from a counter hash plus two deterministic tones, so nothing is uploaded and
// check.py can rebuild them in numpy. mel.js is the correctness reference and runs here too, so the
// check covers every one of the 240,000 outputs rather than a sampled subset.
//
// Both refs default to a COMMIT, not a branch, and that is load-bearing (METHODS.md, "A GPU Bridge job
// can run stale code from a module that another module imports"): the bridge runs every job in one
// long-lived worker, which keeps each ES module under its URL, and audio.js does `import "./retrieval.js"`,
// which no cache-busting query on the job's own import reaches. A branch ref would let a tab that has run
// this job before silently time an older retrieval.js. Pass a full sha to move the job forward.
//
// About 10 s on a laptop GPU, more on a phone, where mel.js dominates: well inside a bridge timeout.
//
// inputs.cfg = { ref: "<sha>",      // webgpu-kit commit; a branch name is reported as a warning
//                sha: "<sha>",      // oaustegard/experiments commit, for mel.js
//                kit: null,         // base URL overriding jsDelivr for webgpu-kit (local e2e runs)
//                exp: null,         // the same for the experiments repo
//                nMels: 80, nFft: 400, hop: 160, samples: 480000,
//                rounds: 7, cpu: true }
const KIT_SHA = "681965eeb9abc4f3868057b2fb351643766d2c72";   // webgpu-kit, the commit that added audio.js
const EXP_SHA = "69fef20741f711c5d6e70f8c837e32f01fba9b16";   // oaustegard/experiments, for whisper-pack/web/mel.js
const cfg = ctx.inputs.cfg ?? {};
const sr = 16000;
const nMels = cfg.nMels ?? 80, nFft = cfg.nFft ?? 400, hop = cfg.hop ?? 160;
const samples = cfg.samples ?? 480000, rounds = cfg.rounds ?? 7;
const ref = cfg.ref ?? KIT_SHA, sha = cfg.sha ?? EXP_SHA;
const kit = cfg.kit ?? `https://cdn.jsdelivr.net/gh/oaustegard/webgpu-kit@${ref}`;
const exp = cfg.exp ?? `https://cdn.jsdelivr.net/gh/oaustegard/experiments@${sha}`;
const branchy = [["ref", ref], ["sha", sha]].filter(([, v]) => !/^[0-9a-f]{7,40}$/.test(v)).map(([k, v]) => `${k}=${v}`);

const dev = await ctx.gpu();
const info = await ctx.describe();                     // awaited: a bridge job's result must be cloneable
if (branchy.length) ctx.log(`warning: ${branchy.join(", ")} is a branch, not a commit — a worker that has run this job before may hold an older nested import`);
ctx.progress(0.05, "device");

// 30 s of audio: a decaying 220 Hz tone, a slow sweep, and hashed noise. Every term is exactly
// reproducible in numpy, so check.py can rebuild the input without it being uploaded.
const hash = (i) => { let h = Math.imul(i, 0x9E3779B1) >>> 0; h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B) >>> 0; h ^= h >>> 13; return h >>> 0; };
const pcm = new Float32Array(samples);
for (let i = 0; i < samples; i++) {
  const t = i / sr;
  pcm[i] = 0.3 * Math.sin(2 * Math.PI * 220 * t) * Math.exp(-((t % 1.7) ** 2))
         + 0.2 * Math.sin(2 * Math.PI * (300 + 450 * (t % 2)) * t)
         + 0.05 * (hash(i) / 4294967296 - 0.5);
}

// Building the front end compiles three shaders: a page pays this once, so it is reported apart from
// the per-chunk cost rather than folded into it.
const { LogMel, fftShared } = await ctx.importModule(`${kit}/audio.js`);
const tBuild = performance.now();
const front = await LogMel.create(dev, { sr, nFft, hop, nMels, samples });
const buildMs = performance.now() - tBuild;
const frames = front.frames;
ctx.progress(0.15, `built ${nMels} x ${frames}`);

// ---- correctness, against whisper-pack's float64 CPU front end in this same tab -----------------
const gpuOut = await front.run(pcm);
let cpuOut = null, cpuMs = null, maxAbs = null, rel = null;
if (cfg.cpu !== false && nFft === 400 && hop === 160 && samples === 480000 && (nMels === 80 || nMels === 128)) {
  const { logMel } = await ctx.importModule(`${exp}/whisper-pack/web/mel.js`);
  const cpuTimes = [];
  for (let r = 0; r < Math.min(3, rounds); r++) {
    const t0 = performance.now();
    cpuOut = logMel(pcm, nMels);
    cpuTimes.push(performance.now() - t0);
  }
  cpuMs = cpuTimes;
  if (cpuOut.length !== gpuOut.length) throw new Error(`${gpuOut.length} values against mel.js's ${cpuOut.length}`);
  let e = 0, mx = 0;
  for (let i = 0; i < cpuOut.length; i++) { e = Math.max(e, Math.abs(gpuOut[i] - cpuOut[i])); mx = Math.max(mx, Math.abs(cpuOut[i])); }
  maxAbs = e; rel = e / Math.max(mx, 1e-30);
  ctx.log(`vs whisper-pack mel.js: max|diff| ${e.toExponential(2)} rel ${rel.toExponential(2)}`);
}
ctx.progress(0.4, "checked");

// ---- timing ------------------------------------------------------------------------------------
// Each round records the three passes with a timestamp pair around each, so the STFT, the filterbank
// and the scaling are separable. The input does not change between rounds, so the peak that melWGSL
// reduces with an atomicMax lands on the same value every time and needs no reset.
const d3 = front.dispatches();
const hasTs = dev.features.has("timestamp-query");
const qset = hasTs ? dev.createQuerySet({ type: "timestamp", count: 2 * d3.length * rounds }) : null;
const wall = [];
for (let r = 0; r < rounds; r++) {
  const enc = dev.createCommandEncoder();
  d3.forEach(([pipe, bg, wgs], i) => {
    const slot = 2 * (r * d3.length + i);
    const pass = enc.beginComputePass(hasTs ? { timestampWrites: { querySet: qset, beginningOfPassWriteIndex: slot, endOfPassWriteIndex: slot + 1 } } : {});
    pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(...wgs); pass.end();
  });
  const t0 = performance.now();
  dev.queue.submit([enc.finish()]);
  await dev.queue.onSubmittedWorkDone();
  wall.push(performance.now() - t0);
  ctx.progress(0.4 + (0.4 * (r + 1)) / rounds, `round ${r + 1}/${rounds}`);
}
let stage = null;
if (hasTs) {
  const n = 2 * d3.length * rounds;
  const res = dev.createBuffer({ size: 8 * n, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const rb = dev.createBuffer({ size: 8 * n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = dev.createCommandEncoder();
  enc.resolveQuerySet(qset, 0, n, res, 0);
  enc.copyBufferToBuffer(res, 0, rb, 0, 8 * n);
  dev.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const ts = new BigInt64Array(rb.getMappedRange().slice(0));
  rb.unmap();
  stage = d3.map((_, i) => {
    const ms = [];
    for (let r = 0; r < rounds; r++) { const s = 2 * (r * d3.length + i); ms.push(Number(ts[s + 1] - ts[s]) / 1e6); }
    return ms;
  });
}

// End to end as a page sees it: the upload of the padded samples, the three passes, and the readback.
const e2e = [];
for (let r = 0; r < rounds; r++) {
  const t0 = performance.now();
  await front.run(pcm);
  e2e.push(performance.now() - t0);
}
front.destroy();
ctx.progress(0.95, "done");

// ---- the result ---------------------------------------------------------------------------------
const med = (a) => (a && a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const SAMPLES = 64;
const sampleIdx = Array.from({ length: SAMPLES }, (_, k) => Math.floor((k * (gpuOut.length - 1)) / (SAMPLES - 1)));
let checksum = 0;
for (let i = 0; i < gpuOut.length; i++) checksum += gpuOut[i];
const names = ["stft", "mel", "scale"].slice(0, d3.length);
const stageMs = stage ? Object.fromEntries(names.map((k, i) => [k, med(stage[i])])) : null;
const gpuMed = med(wall), cpuMed = med(cpuMs ?? []);
ctx.log(`${nMels} mels x ${frames} frames: gpu ${gpuMed.toFixed(2)} ms (${stageMs ? names.map((k) => `${k} ${stageMs[k].toFixed(2)}`).join(", ") : "no timestamps"})`
  + (cpuMed ? `, mel.js ${cpuMed.toFixed(0)} ms, ${(cpuMed / gpuMed).toFixed(1)}x` : "")
  + `, ${(samples / sr / (gpuMed / 1000)).toFixed(0)}x realtime`);

return {
  cfg: { ref, sha, nMels, nFft, hop, samples, frames, rounds, pinned: branchy.length === 0 },
  device: info,
  shared: fftShared({ nFft }),
  buildMs,                                   // compiling the three shaders, paid once per page
  gpuMs: wall, gpuMedianMs: gpuMed,          // the three passes, wall clock around the submit
  stageMs: stage, stageMedianMs: stageMs,    // per pass, from the GPU's own timestamps
  e2eMs: e2e, e2eMedianMs: med(e2e),         // upload, passes and readback, as a page sees it
  cpuMs, cpuMedianMs: cpuMed,                // whisper-pack's mel.js in this tab
  speedup: cpuMed ? cpuMed / gpuMed : null,
  realtime: samples / sr / (gpuMed / 1000),  // seconds of audio per second of compute
  maxAbsVsCpu: maxAbs, relVsCpu: rel,        // over every output value, not a subset
  values: gpuOut.length, checksum, sampleIdx, samples: sampleIdx.map((i) => gpuOut[i]),
};
