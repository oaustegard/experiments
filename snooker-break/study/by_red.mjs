// The best break found for each first red, replayed on fresh errors: node by_red.mjs (after search.mjs and refine.mjs)
import {run,stop,PRO,aimAt,summary} from "./pool.mjs";
import fs from "node:fs";
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`);
const mk = (red, p) => { const y0 = E.W / 2 + E.placeWhite(p[0]); return { y0, aim: aimAt(E.BAULK, y0, red, p[1]), v: p[2], side: p[3], vert: p[4] }; };
const play = async (red, p, m, n, seed) => summary(await run(Array.from({ length: n }, (_, i) => ({ shot: mk(red, p), skill: { aim: PRO.aim * m, speed: PRO.speed * m, tip: PRO.tip * m }, seed: seed + i }))));
const read = (f) => fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").map(l => JSON.parse(l)) : [];
const all = [...read("results/search.jsonl"), ...read("results/refined.jsonl")], out = {};
for (const red of [11, 7, 4, 2, 1]) {
  // rank every candidate on the same 1,500 plays at one and at two times a professional's error, then replay the best
  const c = all.filter(o => o.red === red); let best;
  for (const o of c) { const s = [await play(red, o.p, 1, 750, 6e7), await play(red, o.p, 2, 750, 6e7)], cost = (s[0].fail + s[1].fail) / 2; if (!best || cost < best.cost) best = { p: o.p, cost }; }
  const r = {}; for (const m of [1, 2]) { const q = await play(red, best.p, m, 10000, 7e7); r[`x${m}`] = { pot: +(q.pot / (1 - q.foul)).toFixed(4), wrong: +q.fail.toFixed(4), foul: +q.foul.toFixed(4), loose: +q.loose.toFixed(2) }; }
  out[`red${red}`] = { candidates: c.length, p: best.p.map(v => +v.toFixed(4)), ...r }; console.log(red, JSON.stringify(out[`red${red}`]));
}
fs.writeFileSync("results/by_red.json", JSON.stringify(out, null, 1) + "\n"); stop();
