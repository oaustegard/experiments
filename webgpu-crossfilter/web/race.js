// The same filter steps on every engine, timed from setting the filter to having all the counts in JavaScript. Every
// count is compared with the first engine's.
import { CpuPool } from "./cpu-pool.js";
import { BINS, applyFilter, barCount, valueAt } from "./spec.js";

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
// A window a quarter of the chart wide, moved across it; or, with no numeric column, one value after another.
export function sweep(col, steps) {
  if (col.kind === "text") return Array.from({ length: steps }, (_, k) => ({ bins: [k % col.top.length] }));
  const n = barCount(col.bins);
  return Array.from({ length: steps }, (_, k) => { const x = (k / Math.max(1, steps - 1)) * n * 0.75; return { lo: valueAt(col, x), hi: valueAt(col, x + n * 0.25) }; }).filter((f) => f.lo === null || f.hi === null || f.lo < f.hi);
}
export async function race({ table, engine, cols, slots, filters, say = () => {}, show = () => {}, steps = 24, budget = 10000, only = ["js", "duckdb"], threads = [undefined], warmup = 1500 }) {
  const nums = cols.filter((c) => c.kind !== "text"), on = nums.sort((a, b) => barCount(b.bins) - barCount(a.bins))[0] ?? cols[0];
  const moves = sweep(on, steps), others = new Map([...filters].filter(([i]) => i !== on.i)), ref = [], engines = [];
  let compared = 0, differ = 0;
  const check = (k, r) => {
    if (ref[k] === undefined) { ref[k] = r; return; }
    const note = (a, b) => { compared++; if (a !== b) differ++; };
    note(r.selected, ref[k].selected);
    for (const c of cols) { const a = r.of(c), b = ref[k].of(c); for (let i = 0; i < BINS; i++) note(a[i], b[i]); }
  };
  const run = async (key, detail, step, onStep = () => {}) => {
    // A GPU that has been idle runs at a fraction of its clock for the first half second or so, and JavaScript starts
    // uncompiled. So the sweep first runs for `warmup` ms, at least one step; its first 200 times are returned as `cold`.
    const ms = [], cold = []; let spent = 0;
    for (const t0 = performance.now(); !cold.length || performance.now() - t0 < warmup;) { const t = performance.now(); await step(moves[cold.length % moves.length]); cold.push(performance.now() - t); }
    // The first engine sweeps in order, for the eye. The others visit the same steps scattered, so one that runs out of
    // budget has still been timed all along the sweep.
    const stride = engines.length ? [7, 5, 11, 13].find((x) => moves.length % x) : 1;
    for (let j = 0; j < moves.length; j++) {
      const k = (j * stride) % moves.length, t = performance.now(), r = await step(moves[k]), took = performance.now() - t;
      ms.push(took); spent += took; onStep(r); check(k, r);
      if (spent > budget && j >= 2) break;
    }
    engines.push({ key, detail, ms: +median(ms).toFixed(3), p95: +[...ms].sort((a, b) => a - b)[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))].toFixed(3), steps: ms.length, all: ms.map((t) => +t.toFixed(2)), cold: cold.slice(0, 200).map((t) => +t.toFixed(2)) });
  };
  const counter = (e, slotOf) => async (f) => { applyFilter(e, slotOf(on), on, f); const r = await e.count(); return { ...r, of: (c) => r.counts.subarray(slotOf(c) * BINS, (slotOf(c) + 1) * BINS) }; };

  say(engine.label === "GPU" ? "Timing the GPU" : "Timing JavaScript");
  await run(engine.label === "GPU" ? "gpu" : "js", engine.detail, counter(engine, (c) => slots.get(c.i)), show);
  if (engine.label === "GPU" && only.includes("js")) for (const cores of threads) {
    let pool;
    try {
      say("Copying the columns to JavaScript");
      pool = await CpuPool.create({ rows: table.rows, slots: cols.length, bins: BINS, ...(cores ? { threads: cores } : {}) });
      for (const [s, c] of cols.entries()) await table.load(pool, s, c);
      for (const [i, f] of others) applyFilter(pool, cols.findIndex((c) => c.i === i), table.cols[i], f);
      say("Timing JavaScript");
      await run("js", `${pool.threads} thread${pool.threads > 1 ? "s" : ""}`, counter(pool, (c) => cols.indexOf(c)));
    } catch (e) { engines.push({ key: "js", detail: "", error: "Ran out of memory", why: String(e) }); } finally { pool?.destroy(); }
  }
  if (only.includes("duckdb")) {
    try {
      say("Preparing the table for DuckDB");
      await table.prepareRace(cols, cols.filter((c) => c === on || others.has(c.i)));
      say("Timing DuckDB");
      await run("duckdb", "WebAssembly, 1 thread", async (f) => { const r = await table.raceCount(cols, new Map([...others, [on.i, f]])); return { ...r, of: (c) => r.counts.get(c.i) }; });
    } catch (e) { engines.push({ key: "duckdb", detail: "", error: "Ran out of memory", why: String(e) }); } finally { await table.endRace().catch(() => {}); }
  }
  return { on: on.name, engines, agree: differ === 0, compared, differ };
}
