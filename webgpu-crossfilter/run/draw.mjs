// What a step costs besides the counting, in this machine's Chromium on the 1-million-row sample: the browser's main-thread
// time to redraw all the charts, and the time DuckDB takes to hand every column over when no engine receives them.
//   SAMPLES=DIR DUCKDB_DIST=DIR node run/draw.mjs > results/draw.json
import os from "node:os";
import { open } from "./browser.mjs";
const b = await open({ viewport: { width: 1360, height: 900 } }), N = 60, r1 = (v) => +v.toFixed(1);
await b.page.goto(b.url + "/web/?engine=js&sample=taxi-1m");
await b.page.waitForFunction(() => globalThis.crossfilter?.phase.value === "ready" && !crossfilter.status.value, null, { timeout: 60000 });
const cdp = await b.page.context().newCDPSession(b.page); await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
await b.page.evaluate(async () => {                        // the counts of 12 filter positions, worked out beforehand
  const { applyFilter } = await import("/web/spec.js"), { table, engine, slots } = crossfilter, c = table.cols.find((c) => c.name === "hour");
  globalThis.R = [];
  for (let k = 0; k < 12; k++) { applyFilter(engine, slots.get(c.i), c, { lo: k, hi: k + 6 }); const r = await engine.count(); R.push({ selected: r.selected, counts: r.counts.slice() }); }
});
const draws = [];
for (let rep = 0; rep < 5; rep++) {
  const a = await metrics();
  const wall = await b.page.evaluate(async (N) => {
    const t = performance.now();
    for (let k = 0; k < N; k++) { crossfilter.result.value = R[k % R.length]; await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })); }
    return performance.now() - t;
  }, N), z = await metrics();
  draws.push({ all: (z.TaskDuration - a.TaskDuration) * 1000 / N, script: (z.ScriptDuration - a.ScriptDuration) * 1000 / N, layout: (z.LayoutDuration - a.LayoutDuration) * 1000 / N, frame: wall / N });
}
const mid = (k) => r1(draws.map((d) => d[k]).sort((a, b) => a - b)[2]);
const columns = await b.page.evaluate(async () => {
  const t = crossfilter.table, none = { chunks: [{ n: t.rows }], async define() {}, load() {} }, out = {};
  for (const c of t.cols) { const t0 = performance.now(); await t.load(none, 0, c); out[c.name] = Math.round(performance.now() - t0); }
  return out;
});
console.log(JSON.stringify({ rows: 987805, charts: Object.keys(columns).length, cores: os.availableParallelism(), drawMs: mid("all"), scriptMs: mid("script"), layoutMs: mid("layout"), frameMs: mid("frame"), handOverMs: Object.values(columns).reduce((a, b) => a + b), handOverByColumnMs: columns }, null, 1));
await b.close();
