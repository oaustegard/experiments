// The page's acoustics (web/js/acoustics.js) against the study's Python code, on the CPU.
//   python3 study/export.py DIR && node --experimental-default-type=module test/parity.mjs DIR
import fs from "node:fs";
import { Simulator, FREQS, cells, common, fitRoom, levels, together, unevenness } from "../web/js/acoustics.js";
import { minRate } from "../web/webgpu-kit/wave.js";
const dir = process.argv[2], S = JSON.parse(fs.readFileSync(`${dir}/study.json`)), I = JSON.parse(fs.readFileSync(`${dir}/index.json`))[S.room], F = FREQS.length, sim = new Simulator(null);
const raw = fs.readFileSync(`${dir}/${S.room}.f32`), all = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), at = (p) => [I.speaker[0] * p[0], I.speaker[1] * p[1], I.speaker[2]];
// the study keeps the cell count of the true room while the size changes; so does this call
const n = cells(I.L), H = await sim.response(n, minRate(n, S.L), [{ L: S.L, gam: S.gam, src: at(S.L), rec: S.pick.map((i) => [I.places[i][0] * S.L[0], I.places[i][1] * S.L[1], I.z]) }]), P = together(H, S.pick.map((_, i) => [i]));
const diff = S.db.flatMap((row, p) => row.map((v, k) => 10 * Math.log10(P[p * F + k]) - v)), offset = diff.reduce((a, b) => a + b, 0) / diff.length;   // the two scale their spectra differently
const off = diff.map((d) => Math.abs(d - offset)), worst = Math.max(...off), rms = Math.sqrt(off.reduce((a, d) => a + d * d, 0) / off.length);
const D = levels(P, S.pick.length, 6), curve = common(D, S.pick.map((_, i) => i)), score = S.score.map((v, i) => Math.abs(unevenness(D, i, curve) - v));
const t = performance.now(), fit = await fitRoom(sim, { L0: S.fit.L0, trust: { scale: 0.08, axis: [0.03, 0.03, 0.03] }, takes: S.fit.mics.map((i) => ({ sources: [I.speaker], phone: [...I.places[i], I.z], power: all.subarray(i * F, (i + 1) * F) })) });
const size = fit.L.map((v, i) => 100 * Math.abs(v / S.fit.L[i] - 1)), pass = worst < 0.5 && Math.max(...score) < 0.01 && Math.max(...size) < 1;
console.log(JSON.stringify({ pass, worstDb: worst, rmsDb: rms, worstScoreDb: Math.max(...score), fit: fit.L, study: S.fit.L, truth: I.L, start: S.fit.L0, gam: fit.gam, studyGam: S.fit.gam, fitSeconds: (performance.now() - t) / 1000 }, null, 1)); process.exit(pass ? 0 : 1);
