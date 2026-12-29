// The page's own comparison (web/race.js) at several table sizes, in a browser. bench({ samples, threads }) returns
// one row a size (only: [] times the GPU alone): load times, GPU memory and each engine's median step.
import { Table, download } from "../web/data.js";
import { CrossFilter } from "../web/webgpu-kit/columnar.js";
import { race } from "../web/race.js";
import { BINS } from "../web/spec.js";

const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/datasets/webgpu-crossfilter/";
export async function bench({ samples = ["taxi-10k", "taxi-100k", "taxi-300k", "taxi-1m", "taxi-3m", "taxi-13m"], threads = [1, navigator.hardwareConcurrency], onRow = () => {}, only, steps } = {}) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }), i = adapter.info, rows = [];
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits, device = await adapter.requestDevice({ requiredLimits: { maxBufferSize, maxStorageBufferBindingSize } });
  const errors = []; device.addEventListener("uncapturederror", (e) => errors.push(e.error.message));
  const table = await Table.start();
  for (const s of ["one row", ...samples]) {
    const file = s === "one row" ? { name: "one.csv", bytes: new TextEncoder().encode("a,b,c\n1,2.5,x\n") } : await download(`${R2}${s}.parquet`);
    const t0 = performance.now(); await table.open(file); const t1 = performance.now();
    const cols = table.cols.filter((c) => c.kind !== "none").slice(0, 16), engine = Object.assign(await CrossFilter.create(device, { rows: table.rows, slots: 16, bins: BINS }), { label: "GPU", detail: "" }), slots = new Map();
    let bytes = 0; for (const [k, c] of cols.entries()) { bytes += await table.load(engine, k, c); slots.set(c.i, k); }
    await engine.count(); const t2 = performance.now();
    onRow({ start: s, at: Date.now() });
    const out = await race({ table, engine, cols, slots, filters: new Map(), threads: s === "one row" ? [1] : threads, ...(only ? { only } : {}), ...(steps ? { steps } : {}) });
    const row = { sample: s, rows: table.rows, columns: cols.length, convertMs: Math.round(t1 - t0), sendMs: Math.round(t2 - t1), sentMB: +(bytes / 1e6).toFixed(1), gpuMB: +(CrossFilter.bytes({ rows: table.rows, slots: 16, coded: cols.filter((c) => c.kind !== "text").length }) / 1e6).toFixed(1), ...out };
    rows.push(row); onRow(row); engine.destroy();
  }
  return { adapter: [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(" "), cores: navigator.hardwareConcurrency, ua: navigator.userAgent, errors, rows };
}
