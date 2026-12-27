/* The raised kerbs that the page builds, checked outside the browser: how long a block takes, how much of its kerb has the full height, and what a wheel or a foot meets on either side.

  node kerb_check.mjs [site folder] [block ...]      results/kerb-strips.json
  AREA=annarbor node kerb_check.mjs "" 1_0 ...       the same for another place, in the folder of that experiment

It reads the blocks and their outlines from work/pack and work/edges, which cells.py and edges.py leave there. Points of the kerb are taken evenly; "road" is 0.3 m in front of the face, "behind" 0.4 m past it. */
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.resolve(process.argv[2] || path.join(process.env.EXPERIMENTS_SPOKES_ROOT || path.join(HERE, "../../.."), "oaustegard.github.io"), "fun-and-games/moco"), HOME = path.join(HERE, "../..", process.env.AREA || "moco"), WORK = path.join(HOME, "work");
const js = (f) => import(path.join(SITE, "js", f)), [{ unpack }, { surface, paths, probe }, { raise, lift, RISE }] = await Promise.all(["data.js", "cellwork.js", "../../shared/raised.js"].map(js)), read = (f) => unpack("data:application/octet-stream;base64," + fs.readFileSync(path.join(WORK, f)).toString("base64"));
const blocks = process.argv.length > 3 ? process.argv.slice(3) : ["14_-4", "13_-8", "16_-14", "17_-18", "8_3", "-20_9"], out = {}, r = (v, n = 3) => +v.toFixed(n), sum = { road: 0, roadLifted: 0, behind: 0, tooHigh: 0, low: 0, height: 0 };
for (const k of blocks) {
  const D = await read(`pack/${k}.bin.gz`), E = await read(`edges/${k}.bin.gz`), t = performance.now(), K = raise(E, paths(D), probe(surface(D))), ms = performance.now() - t; if (!K) { out[k] = { km: 0, ms: r(ms, 0) }; continue; }
  const n = K.p.length / 4, S = { road: 0, roadLifted: 0, behind: 0, tooHigh: 0, low: 0, height: 0 }; let full = 0, all = 0;
  for (let i = 0; i < n; i += 6) { all++; const top = (K.up[(i + 1) * 4] - 50) / 1000; if (top < RISE - .001) continue; full++; if (full % 7) continue;
    const x = K.p[i * 4] / 64, y = K.p[i * 4 + 1] / 64, a = K.nr[i * 4 + 2] / 32767, b = K.nr[i * 4 + 3] / 32767; S.road++; if (lift(K, x - a * .3, y - b * .3) > .02) S.roadLifted++; const h = lift(K, x + a * .4, y + b * .4); S.behind++; S.height += h; if (h > RISE + .01) S.tooHigh++; if (h < .1) S.low++; }
  for (const q in S) sum[q] += S[q]; out[k] = { km: r(K.km, 1), ms: r(ms, 0), megabytes: r((K.p.byteLength + K.nr.byteLength + K.up.byteLength + K.ix.byteLength) / 1e6, 2), full_height_share: r(full / all, 2), road_lifted: r(S.roadLifted / S.road, 4), behind_mean_m: r(S.height / S.behind), behind_low: r(S.low / S.behind, 4), behind_too_high: S.tooHigh };
}
const R = { rise_m: RISE, blocks: out, all: { points: sum.road, road_lifted: r(sum.roadLifted / sum.road, 4), behind_mean_m: r(sum.height / sum.behind), behind_low: r(sum.low / sum.behind, 4), behind_too_high: sum.tooHigh } };
fs.writeFileSync(path.join(HOME, "results/kerb-strips.json"), JSON.stringify(R, null, 1) + "\n"); console.log(JSON.stringify(R, null, 1));
