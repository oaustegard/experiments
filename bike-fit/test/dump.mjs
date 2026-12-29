// Runs web/js/fit.js on joint files made by the models: node dump.mjs <dir> [truth dir]
import fs from "node:fs"; import path from "node:path"; import { side, front, angle } from "../web/js/fit.js";
const [dir, tdir] = process.argv.slice(2), f1 = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : "-").padStart(7);
console.log("clip".padEnd(22), ["kneeMax", "kneeMin", "hipMin", "hipMax", "torso", "should", "elbow", "ankBot", "ankRng", "ahead", "cad", "thigh", "shin", "revs", "swap%", "sdMax"].map((s) => s.padStart(7)).join(""));
for (const n of fs.readdirSync(dir).filter((n) => /^(rtm|full|heavy|argmax)__/.test(n)).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, n))), k = (l) => { if (!l || l.length === 26) return l; const M = { 0: 0, 3: 7, 4: 8, 5: 11, 6: 12, 7: 13, 8: 14, 9: 15, 10: 16, 11: 23, 12: 24, 13: 25, 14: 26, 15: 27, 16: 28, 20: 31, 21: 32, 22: 31, 23: 32, 24: 29, 25: 30 }; return Array.from({ length: 26 }, (_, i) => l[M[i] ?? 0]); };
  const track = { w: d.w || 960, h: d.h || 540, frames: d.lm.map((l, i) => ({ t: i / d.fps, k: k(l) })) }, name = n.replace(".json", "");
  try {
    if (/front/.test(n)) { const r = front(track, { crank: 170 }); console.log(name.padEnd(22), JSON.stringify(r.m, (_, v) => (typeof v === "number" ? +v.toFixed(1) : v)), r.revs.toFixed(1)); continue; }
    const r = side(track, { crank: 170 }), m = r.m; console.log(name.padEnd(22), [m.kneeMax, m.kneeMin, m.hipMin, m.hipMax, m.torso, m.shoulder, m.elbow, m.ankleBottom, m.ankleRange, m.kneeAhead, m.cadence, m.thigh, m.shin, r.revs, r.swapped * 100].map((v) => f1(v)).join("") + f1(r.spread.kneeMax));
    const t = tdir && path.join(tdir, name.split("__")[1] + ".json"); if (t && fs.existsSync(t)) { const F = JSON.parse(fs.readFileSync(t)).frames, g = (q, op) => op(...F.map((x) => x.deg[q + "R"])); console.log("  truth".padEnd(22), [g("knee", Math.max), g("knee", Math.min), g("hip", Math.min), g("hip", Math.max), F[0].deg.torsoR, F[0].deg.shoulderR, F[0].deg.elbowR, NaN, NaN, F.reduce((b, x) => (Math.min(x.crank, 360 - x.crank) < Math.min(b.crank, 360 - b.crank) ? x : b)).kneeAhead].map((v) => f1(v)).join("")); }
  } catch (e) { console.log(name.padEnd(22), e.constructor.name, e.message.slice(0, 120), e.name === "TypeError" ? e.stack.split("\n")[1] : ""); }
}
