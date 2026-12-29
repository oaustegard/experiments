// The three engines against each other: every file is opened as the page opens it, then random filters are set, moved
// and cleared, and every count from the shaders, from cpu.js and from DuckDB's SQL has to be the same number.
//   SAMPLES=DIR DUCKDB_DIST=DIR node run/check.mjs DIR [--steps 25] [--seed 1] [--room 0] [name...]      --room 0 reads Parquet in place, as the page does with large files.      DIR: what make_odd.py wrote
import fs from "node:fs";
import { open } from "./browser.mjs";
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : Number(args.splice(i, 2)[1]); };
const steps = opt("--steps", 25), seed = opt("--seed", 1), room = opt("--room", 2.4e9), [dir, ...names] = args;
const files = fs.readdirSync(dir).filter((f) => !names.length || names.includes(f));
const b = await open({ dirs: { "/files/": dir } });
await b.page.goto(b.url + "/blank");
let bad = 0, compared = 0;
for (const f of files) {
  const out = await b.page.evaluate(async ({ f, steps, seed, room }) => {
    const { Table, download } = await import("/web/data.js"), { CpuPool } = await import("/web/cpu-pool.js"), { CrossFilter } = await import("/web/webgpu-kit/columnar.js"), S = await import("/web/spec.js");
    let x = seed * 7919 + f.length; const r = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
    globalThis.T ??= await Table.start(); globalThis.D ??= await (await navigator.gpu.requestAdapter()).requestDevice();
    let gpuError = null; D.onuncapturederror = (e) => { gpuError ??= e.error.message; };
    try { await T.open(await download("/files/" + encodeURIComponent(f)), () => {}, room); } catch (e) { return { error: "open: " + e.message }; }
    const live = T.cols.filter((c) => c.kind !== "none"), res = { rows: T.rows, charted: live.length, left: T.cols.filter((c) => c.kind === "none").map((c) => `${c.name} is ${c.why}`), compared: 0, bad: 0, first: null, passed: 0 };
    for (let at = 0; at < live.length; at += 12) {          // a dozen columns at a time
      const cols = live.slice(at, at + 12), filters = new Map();
      const gpu = await CrossFilter.create(D, { rows: T.rows, slots: 12, bins: 64, chunkRows: 7000 }), cpu = await CpuPool.create({ rows: T.rows, slots: 12, threads: 3 });
      for (const [s, c] of cols.entries()) { await T.load(gpu, s, c); await T.load(cpu, s, c); }
      await T.prepareRace(cols);
      const real = new Map();                              // some bounds fall exactly on a value in the data
      for (const c of cols) if (c.kind !== "text") real.set(c.i, (await T.sql(`SELECT v${c.i}::DOUBLE AS v FROM r WHERE v${c.i} IS NOT NULL ${c.int ? "" : `AND isfinite(v${c.i})`} LIMIT 40`)).map((q) => Number(q.v)));
      for (let k = 0; k <= steps; k++) {
        const s = Math.floor(r() * cols.length), c = cols[s]; let g = null;
        if (k && r() > 0.25) {
          if (c.kind === "text" && S.keepsCodes(c) && r() < 0.5) { const code = Math.floor(r() ** 3 * c.distinct); g = { code, label: (await T.sql(`SELECT enum_range(NULL::dict${c.i})[${code + 1}]::VARCHAR AS v`))[0].v }; res.single = (res.single ?? 0) + 1; }
          else if (c.kind === "text" || r() < 0.1) g = { bins: [...new Set(Array.from({ length: 1 + Math.floor(r() * 6) }, () => (r() < 0.1 ? S.MISSING : Math.floor(r() * (c.kind === "text" ? c.top.length + 1 : S.barCount(c.bins))))))] };
          else { const n = S.barCount(c.bins); let p = r() * n, q = r() * n; if (p > q) [p, q] = [q, p]; g = { lo: S.valueAt(c, p), hi: S.valueAt(c, q) };
            const pick = () => { const v = real.get(c.i); return v[Math.floor(r() * v.length)]; };
            if (r() < 0.5) { const [y, z] = [pick(), pick()]; g = { lo: Math.min(y, z), hi: Math.max(y, z) }; } }
        }
        if (g) filters.set(c.i, g); else filters.delete(c.i);
        if (filters.size > 4) { const i = filters.keys().next().value; filters.delete(i); const z = cols.findIndex((y) => y.i === i); for (const e of [gpu, cpu]) S.applyFilter(e, z, cols[z], null); }
        for (const e of [gpu, cpu]) S.applyFilter(e, s, c, g);
        const [a, j, d] = [await gpu.count(), await cpu.count(), await T.raceCount(cols, filters)];
        const note = (what, ...v) => { res.compared++; if (v.some((y) => y !== v[0])) { res.bad++; res.first ??= `${what}: gpu ${v[0]}, js ${v[1]}, duckdb ${v[2]} under ${JSON.stringify([...filters].map(([i, y]) => [T.cols[i].name, y]))}`; } };
        note("selected", a.selected, j.selected, d.selected); res.passed += a.selected;
        const preview = await T.preview(filters, 5); if (preview.length !== Math.min(5, a.selected)) { res.bad++; res.first ??= `preview gave ${preview.length} rows of ${a.selected}`; }
        cols.forEach((y, z) => { let sum = 0; for (let i = 0; i < 64; i++) { sum += a.counts[z * 64 + i]; note(`${y.name} bin ${i}`, a.counts[z * 64 + i], j.counts[z * 64 + i], d.counts.get(y.i)[i]); } if (!filters.size && (sum !== T.rows || ((y.int || y.kind === "text") && a.counts[z * 64 + 63] !== y.missing))) { res.bad++; res.first ??= `${y.name}: ${sum} rows counted, ${a.counts[z * 64 + 63]} empty of ${y.missing}`; } });
      }
      gpu.destroy(); cpu.destroy(); await T.endRace();
    }
    if (gpuError) { res.bad++; res.first = "GPU error: " + gpuError; }
    res.inPlace = !!T.inPlace; return res;
  }, { f, steps, seed, room });
  if (out.error || out.bad || !out.passed) bad++;
  compared += out.compared ?? 0;
  console.log(`${out.error || out.bad ? "FAIL" : "ok  "} ${f}: ${out.error ?? `${out.rows} rows, ${out.charted} columns charted, ${out.compared} counts compared${out.inPlace ? ", read in place" : ""}${out.single ? `, ${out.single} filters on one text value` : ""}, ${out.bad} differ`}${out.first ? "\n     " + out.first : ""}${out.left?.length ? "\n     not charted: " + out.left.join("; ") : ""}`);
}
await b.close();
console.log(`${files.length} files, ${compared} counts compared, ${bad} files with a fault`);
process.exit(bad ? 1 : 0);
