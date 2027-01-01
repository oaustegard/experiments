// Time the worklet's process() in Node, outside the browser: fraction of one core, for n sounding pipes
import fs from "node:fs"; import { STOPS, STOP, PIPES } from "../../web/stops.js"; import { voicePipes } from "../../web/organ.js";
const sr = 48000; globalThis.sampleRate = sr; globalThis.currentTime = 0; const reg = {};
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() {} }; } }; globalThis.registerProcessor = (n, c) => (reg[n] = c);
(0, eval)(fs.readFileSync(new URL("../../web/organ-worklet.js", import.meta.url), "utf8"));
let t = performance.now(); const v = await voicePipes(sr); console.log("voicing", Math.round(performance.now() - t), "ms, tables", (v.tab.length * 4 / 1e6).toFixed(1), "MB");
const p = new reg["stops-organ"](), at = Array.from({ length: 384 }, () => null); for (const q of PIPES) (at[q.div * 128 + q.key] ??= []).push(q.i);
p.message({ type: "build", ...v, stopOf: Int16Array.from(PIPES, (q) => STOP[q.stop].index), divOf: Uint8Array.from(PIPES, (q) => q.div), keyOf: Uint8Array.from(PIPES, (q) => q.key), pipesAt: at, nStops: STOPS.length, couple: STOP.couple.index, zimbel: STOP.zimbel.index, tower: [[100, 1, 1]], bells: Array.from({ length: 6 }, () => ({ pan: 0.5, modes: [[3000, 0.01, 1.5], [3005, 0.01, 1.3], [7000, 0.01, 0.6], [12000, 0.01, 0.2]] })), knock: [[[1, 1, .1]], [[1, 1, .1]]] });
const out = [[new Float32Array(128), new Float32Array(128)], [new Float32Array(128)]];
const run = (n) => { let worst = 0; const a = performance.now(); for (let i = 0; i < n; i++) { const z = performance.now(); for (const o of out) for (const c of o) c.fill(0); p.process([], out); currentTime += 128 / sr; worst = Math.max(worst, performance.now() - z); } return [(performance.now() - a) / (n * 128 / sr * 1000), worst]; };
STOPS.forEach((s, i) => p.event([0, 1, i, 1], 0)); const keys = [[0, 38], [0, 43], ...[43, 50, 55, 59, 62, 67, 71, 74].map((k) => [1, k])];
run(2000); for (const [d, k] of keys) p.event([0, 2, d, k], currentTime);
run(400); for (let z = 0; z < 40; z++) { for (const [d, k] of keys) p.event([0, 0, d, k], currentTime); run(60); for (const [d, k] of keys) p.event([0, 2, d, k], currentTime); run(60); }
for (const [d, k] of keys) p.event([0, 0, d, k], currentTime); run(800); for (const [d, k] of keys) p.event([0, 2, d, k], currentTime); const a = run(40), n = p.na; run(2000); const b = run(6000); console.log(n, "pipes: speaking", a[0].toFixed(3), "steady", b[0].toFixed(3), "of one core; worst quantum", b[1].toFixed(2), "ms of 2.67");
