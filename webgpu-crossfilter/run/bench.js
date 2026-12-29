// The page's own comparison (web/race.js) at several table sizes, in a browser. bench({ samples, threads }) returns
// one row a size (only: [] leaves out the other engines, batch: true adds the GPU's own time): load times, GPU memory and each engine's median step.
import { Table, download } from "../web/data.js";
import { CrossFilter } from "../web/webgpu-kit/columnar.js";
import { race, sweep } from "../web/race.js";
import { BINS, applyFilter, keepsCodes, slotsFor } from "../web/spec.js";

const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/datasets/webgpu-crossfilter/";
// The GPU's own time for a step. A single step also waits for the browser to notice that the GPU is done, which Chrome
// checks about once a millisecond. So `size` steps are started together and the time to the last answer is divided.
export async function gpuAlone(engine, col, slot, { size = 32, times = 9, warmup = 1500 } = {}) {
  const moves = sweep(col, size), one = (f) => { applyFilter(engine, slot, col, f); return engine.count(); };
  const alone = []; for (const f of moves) alone.push(await one(f));
  const batch = async () => { const t = performance.now(), out = await Promise.all(moves.map(one)); return [(performance.now() - t) / moves.length, out]; };
  for (const t0 = performance.now(); performance.now() - t0 < warmup;) await batch();
  const ms = []; let differ = 0;
  for (let k = 0; k < times; k++) { const [t, out] = await batch(); ms.push(+t.toFixed(4)); out.forEach((r, i) => { if (r.selected !== alone[i].selected || r.counts.some((v, j) => v !== alone[i].counts[j])) differ++; }); }
  return { size: moves.length, ms, differ };
}
export async function bench({ samples = ["taxi-10k", "taxi-100k", "taxi-300k", "taxi-1m", "taxi-3m", "taxi-13m"], threads = [1, navigator.hardwareConcurrency], onRow = () => {}, only, steps, batch = false } = {}) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }), i = adapter.info, rows = [];
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits, device = await adapter.requestDevice({ requiredLimits: { maxBufferSize, maxStorageBufferBindingSize } });
  const errors = []; device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
  const table = await Table.start();
  for (const s of ["one row", ...samples]) {
    const file = s === "one row" ? { name: "one.csv", bytes: new TextEncoder().encode("a,b,c\n1,2.5,x\n") } : await download(`${R2}${s}.parquet`);
    const t0 = performance.now(); await table.open(file); const t1 = performance.now();
    const cols = table.cols.filter((c) => c.kind !== "none").slice(0, 16), engine = Object.assign(await CrossFilter.create(device, { rows: table.rows, slots: slotsFor(table.cols), bins: BINS }), { label: "GPU", detail: "" }), slots = new Map();
    let bytes = 0; for (const [k, c] of cols.entries()) { bytes += await table.load(engine, k, c); slots.set(c.i, k); }
    await engine.count(); const t2 = performance.now();
    onRow({ start: s, at: Date.now() });
    const out = await race({ table, engine, cols, slots, filters: new Map(), say: (now) => onRow({ now, at: Date.now() }), threads: s === "one row" ? [1] : threads, ...(only ? { only } : {}), ...(steps ? { steps } : {}) });
    const row = { sample: s, rows: table.rows, columns: cols.length, convertMs: Math.round(t1 - t0), sendMs: Math.round(t2 - t1), sentMB: +(bytes / 1e6).toFixed(1), gpuMB: +(CrossFilter.bytes({ rows: table.rows, slots: slotsFor(table.cols), coded: cols.filter(keepsCodes).length }) / 1e6).toFixed(1), ...out };
    if (batch) { const on = cols.find((c) => c.name === out.on); row.batch = await gpuAlone(engine, on, slots.get(on.i)); }
    rows.push(row); onRow(row); engine.destroy();
  }
  return { adapter: [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(" "), cores: navigator.hardwareConcurrency, ua: navigator.userAgent, errors, rows };
}
