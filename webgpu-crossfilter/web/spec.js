// What the page works out about each column before any row is counted: how to store it, where its histogram bars
// start and end, and how a filter bound becomes both a GPU code and a SQL literal. No DOM, no DuckDB, no WebGPU.
import { codeOf, codeShift, snap, NULL_CODE } from "./webgpu-kit/columnar.js";

export const BINS = 64, MISSING = BINS - 1, MAX_BARS = BINS - 2;   // bins 0 to 61 are bars, 63 counts empty cells
export const id = (s) => `"${s.replaceAll('"', '""')}"`;
export const str = (s) => `'${String(s).replaceAll("'", "''")}'`;

const INTS = { TINYINT: "i8", SMALLINT: "i16", INTEGER: "i32", BIGINT: "i64", UTINYINT: "u8", USMALLINT: "u16", UINTEGER: "u32", UBIGINT: "u64" };
// DuckDB's type name -> { kind, type, expr }: what the column is, how it is stored, and the SQL that produces that.
export function classify(name, sql) {
  const c = id(name), t = sql.toUpperCase();
  if (INTS[t]) return { kind: "number", type: INTS[t], int: true, expr: c };
  if (t === "DOUBLE") return { kind: "number", type: "f64", expr: c };
  if (t === "FLOAT") return { kind: "number", type: "f32", expr: c };
  if (t.startsWith("DECIMAL") || t === "HUGEINT" || t === "UHUGEINT" || t === "BIGNUM") return { kind: "number", type: "f64", expr: `${c}::DOUBLE` };
  if (t === "DATE" || t.startsWith("TIMESTAMP")) return { kind: "time", type: "i64", int: true, us: `CASE WHEN isfinite(${c}) THEN epoch_us(${c}) END` };
  if (t === "TIME") return { kind: "time", type: "i64", int: true, clock: true, us: `(extract(epoch FROM ${c}) * 1000000)::BIGINT` };
  if (t === "BOOLEAN") return { kind: "text", type: "u8", bool: true, expr: `${c}::UTINYINT` };
  if (t === "VARCHAR" || t === "UUID" || t === "JSON" || t.startsWith("ENUM")) return { kind: "text", type: "u32", text: `${c}::VARCHAR` };
  return { kind: "none", why: `${/^(STRUCT|MAP|UNION)/.test(t) ? "a nested record" : t.endsWith("]") ? "a list" : t.toLowerCase()}, which has no chart here` };
}

// ---- bar boundaries ---------------------------------------------------------------------------
export function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return +((m <= 1.0000001 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p).toPrecision(3);
}
const tidy = (v) => +v.toPrecision(13);
const S = 1, MIN = 60, H = 3600, D = 86400;
const TIME_STEPS = [S, 2, 5, 10, 15, 30, MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 7 * D];
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120, 240, 600, 1200, 6000];
const MONDAY = 4 * D;   // 1970-01-05

// Interior boundaries between bars, ascending, plus the ends of the axis. When a few extreme values would squash the
// rest into one bar, the axis covers the middle of the data (q0 to q1) and an open bar at that end takes them.
//   { edges, from, to, openLo, openHi, step, months }     the values are numbers, in the column's own unit
export function numberBins({ min, max, q0 = min, q1 = max, int = false, target = 48 }) {
  let lo = min, hi = max;
  const mid = q1 - q0;
  const clipLo = mid > 0 && q0 - min > mid * 0.6, clipHi = mid > 0 && max - q1 > mid * 0.6;
  if (clipLo) lo = q0; if (clipHi) hi = q1;
  let step = niceStep((hi - lo) / target);
  if (int) step = step <= 1 ? 1 : step === 2.5 ? 5 : Math.ceil(step);
  if (!(hi > lo)) step = int ? 1 : niceStep(Math.abs(lo) / 100 || 1);
  const a = Math.floor(lo / step + 1e-9); let b = Math.floor(hi / step + 1e-9) + 1;     // bars cover [a, b) steps
  if (b <= a) b = a + 1;
  return finish(Array.from({ length: b - a + 1 }, (_, i) => tidy((a + i) * step)), step, clipLo, clipHi);
}
function finish(marks, step, openLo, openHi, more = {}) {
  const from = marks[0], to = marks.at(-1);
  return { edges: marks.slice(openLo ? 0 : 1, openHi ? undefined : -1), from, to, openLo, openHi, step, ...more };
}
// Times are counted in ticks of `tick` microseconds since 1970.
export function timeBins({ min, max, q0 = min, q1 = max, tick, target = 48 }) {
  const per = 1e6 / tick;                                  // ticks a second
  let lo = min, hi = max;
  const mid = q1 - q0, clipLo = mid > 0 && q0 - min > mid * 0.6, clipHi = mid > 0 && max - q1 > mid * 0.6;
  if (clipLo) lo = q0; if (clipHi) hi = q1;
  const sec = (hi - lo) / per / target, tickSec = tick / 1e6;
  if (sec < 1 && tickSec < 1) return { ...numberBins({ min, max, q0, q1, int: true, target }) };
  const s = TIME_STEPS.find((x) => x >= sec && x >= tickSec);
  const marks = [];
  if (s) {
    const off = s === 7 * D ? MONDAY : 0, k = (v) => (v / per - off) / s;
    const a = Math.floor(k(lo)); let b = Math.floor(k(hi)) + 1;
    if (b <= a) b = a + 1;
    for (let i = a; i <= b; i++) marks.push(Math.round((i * s + off) * per));
    return finish(marks, s * per, clipLo, clipHi);
  }
  const month = (v) => { const d = new Date((v * tick) / 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const at = (m) => { const d = new Date(0); d.setUTCFullYear(Math.floor(m / 12), ((m % 12) + 12) % 12, 1); return Math.round((d.getTime() * 1000) / tick); };
  const span = month(hi) - month(lo) + 1, m = MONTH_STEPS.find((x) => span / x <= target + 6) ?? Math.ceil(span / target / 12) * 12;
  const a = Math.floor(month(lo) / m), b = Math.floor(month(hi) / m) + 1;
  for (let i = a; i <= b; i++) marks.push(at(i * m));
  return finish(marks, null, clipLo, clipHi, { months: m });
}
export const barCount = (b) => b.edges.length + 1;
// Bar i covers [lo, hi); null is an open end.
export const barRange = (b, i) => [i > 0 ? b.edges[i - 1] : b.openLo ? null : b.from, i < b.edges.length ? b.edges[i] : b.openHi ? null : b.to];

// The value under position x, in bars from the left, rounded to a value worth reading.
export function valueAt(col, x) {
  const b = col.bins, n = barCount(b), i = Math.min(n - 1, Math.max(0, Math.floor(x))), [lo, hi] = barRange(b, i);
  if (lo === null) return x <= 0.5 ? null : hi;
  if (hi === null) return x - i < 0.5 ? lo : null;
  if (x <= 0) return b.openLo ? null : b.from;
  if (x >= n) return b.openHi ? null : b.to;
  const w = hi - lo;
  if (col.int && w <= 1) return Math.round(x - i) ? hi : lo;
  if (col.kind === "time") {
    const per = 1e6 / col.tick, q = Math.max(1, (TIME_STEPS.findLast((s) => s * per <= w / 6) ?? 1 / per) * per);
    return Math.min(hi, lo + Math.round(((x - i) * w) / q) * q);
  }
  const q = Math.max(niceStep(w / 10), col.int ? 1 : 0);
  return tidy(Math.min(hi, Math.round((lo + (x - i) * w) / (col.int ? Math.round(q) : q)) * (col.int ? Math.round(q) : q)));
}
export function positionOf(col, v, end) {                  // the inverse; null is the open end `end`
  const b = col.bins, n = barCount(b);
  if (v === null) return end ? n : 0;
  let i = 0; while (i < b.edges.length && v >= b.edges[i]) i++;
  const [lo, hi] = barRange(b, i);
  if (lo === null) return i + 0.5; if (hi === null) return v > lo ? i + 0.5 : i;
  return Math.min(n, Math.max(0, i + (v - lo) / (hi - lo)));
}

// ---- values as codes and as SQL -----------------------------------------------------------------
export function storage(col) {                             // sets how the column is packed into 32 bits
  if (col.int) { col.base = BigInt(col.min); col.shift = codeShift(col.min, col.max); } else { col.base = 0n; col.shift = 0; }
  return col;
}
// A bound as { code, sql }: the column's rows with code >= bound.code are the rows where the SQL says value >= bound.sql.
export function bound(col, v) {
  if (col.int) {
    const s = snap(col.type, BigInt(Math.ceil(v)), col);
    return { code: codeOf(col.type, s, col), sql: `${s}` };
  }
  const s = snap(col.type, v, col);
  return { code: codeOf(col.type, s, col), sql: `${str(Object.is(s, -0) ? 0 : s)}::${col.type === "f32" ? "FLOAT" : "DOUBLE"}` };
}
export const edgeCodes = (col) => (col.kind === "text" ? Array.from({ length: col.top.length }, (_, k) => k + 1) : col.bins.edges.map((e) => bound(col, e).code));
// The bin of a value as SQL, by bisection, so DuckDB's bins come from comparing the original values.
export function binSQL(col, x) {
  if (col.kind === "text") return `CASE WHEN ${x} IS NULL THEN ${MISSING} ELSE least(${x}, ${col.top.length}) END::UTINYINT`;
  const e = col.bins.edges.map((v) => bound(col, v).sql);
  const cut = (lo, hi) => { if (lo === hi) return `${lo}`; const m = (lo + hi) >> 1; return `CASE WHEN ${x} >= ${e[m]} THEN ${cut(m + 1, hi)} ELSE ${cut(lo, m)} END`; };
  return `CASE WHEN ${x} IS NULL${col.int ? "" : ` OR isnan(${x})`} THEN ${MISSING} ELSE ${cut(0, e.length)} END::UTINYINT`;
}
// Room for every column that can be charted, up to 16. The engines store bars for four columns in a word.
export const slotsFor = (cols) => Math.min(16, Math.max(4, Math.ceil(cols.filter((c) => c.kind !== "none").length / 4) * 4));
// Text needs its codes on the engine only when some values share the last bar, to filter on one of those.
export const keepsCodes = (col) => col.kind !== "text" || col.distinct > col.top.length;
// filter: { bins: [..] }, { code, label } for one value of a text column, or { lo, hi } with null for an open end. x and b: the SQL for the value and for its bin.
export function filterSQL(col, f, x, b) {
  if (f.bins) return `${b} IN (${[...f.bins].join(", ")})`;
  if (f.code !== undefined) return `${x} = ${f.code}`;
  const parts = [f.lo === null ? null : `${x} >= ${bound(col, f.lo).sql}`, f.hi === null ? null : `${x} < ${bound(col, f.hi).sql}`, `${x} IS NOT NULL`, col.int ? null : `NOT isnan(${x})`];
  return parts.filter(Boolean).join(" AND ");
}
// The same filter on the column as the file has it, for text picked by value. DuckDB can then skip the parts of a
// Parquet file that do not have the value; null when the filter cannot be written this way.
export function plainSQL(col, f) {
  if (col.kind !== "text" || col.bool) return null;
  const v = f.code !== undefined ? [f.label] : f.bins?.every((b) => b < col.top.length) ? [...f.bins].map((b) => col.top[b]) : [];
  return v.length ? `${col.text} IN (${v.map(str).join(", ")})` : null;
}
export function applyFilter(engine, slot, col, f) {
  if (!f) engine.clear(slot);
  else if (f.bins) engine.setBins(slot, [...f.bins]);
  else if (f.code !== undefined) engine.setRange(slot, f.code, f.code + 1);
  else engine.setRange(slot, f.lo === null ? 0 : bound(col, f.lo).code, f.hi === null ? NULL_CODE : bound(col, f.hi).code);
}

// ---- how values read ------------------------------------------------------------------------------
const big = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
export const count = (n) => big.format(n);
export const short = (n) => (Math.abs(n) >= 10000 ? compact.format(n) : count(n));
const sci = (v) => v.toExponential().replace(/(\.\d{3})\d+/, "$1").replace("e+", "e");
const far = (v) => v !== 0 && (Math.abs(v) >= 1e15 || Math.abs(v) < 1e-4);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// 1.7T is no use as a label when every tick on the axis reads 1.7T.
const compactFits = (col, v) => { const s = col.bins.step ?? 0; return !s || Math.abs(v) < s * 1000; };
export function show(col, v, tickLabel = false) {
  if (col.kind === "time") {
    const d = new Date((v * col.tick) / 1000), y = d.getUTCFullYear(), p = (x, n = 2) => String(x).padStart(n, "0");
    const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, whole = v % ((86400 * 1e6) / col.tick) === 0;
    const sec = d.getUTCSeconds(), ms = d.getUTCMilliseconds(), clock = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}${sec || ms ? ":" + p(sec) + (ms ? "." + p(ms, 3) : "") : ""}`;
    if (col.clock) return v * col.tick >= 86400e6 ? "24:00" : clock;
    if (tickLabel) return col.bins.months ? (col.bins.months >= 12 ? `${y}` : `${MONTHS[d.getUTCMonth()]} ${y}`) : whole ? day : clock;
    return whole ? `${day} ${y}` : `${day} ${y} ${clock}`;
  }
  if (far(v) && !(col.int && !tickLabel)) return tickLabel ? sci(v) : v.toExponential(6).replace(/\.?0+e/, "e").replace("e+", "e");
  if (tickLabel && Math.abs(v) >= 1e5 && compactFits(col, v)) return compact.format(v);
  const bare = col.int && Math.abs(v) >= 1000 && col.min >= 1000 && col.max <= 2999;   // years keep no comma
  return new Intl.NumberFormat("en-US", { maximumSignificantDigits: col.int ? 20 : 10, useGrouping: !bare }).format(v);
}
export function showRange(col, lo, hi) {
  if (lo === null && hi === null) return "any value";
  if (lo === null) return `under ${show(col, hi)}`;
  if (hi === null) return `${show(col, lo)} and up`;
  if (col.int && col.kind === "number") return hi - lo <= 1 ? show(col, lo) : `${show(col, lo)} to ${show(col, hi - 1)}`;
  return `${show(col, lo)} to ${show(col, hi)}`;
}
export function ticks(col, want) {                         // [bar position, label] pairs, at most `want`
  const b = col.bins, n = barCount(b), all = [], edge = Math.max(Math.abs(b.from ?? 0), Math.abs(b.to ?? 0));
  if (col.kind === "number" && edge >= 1e5 && !compactFits(col, edge)) want = Math.max(2, Math.floor(want / 2));   // long labels
  for (let i = b.openLo ? 1 : 0; i <= (b.openHi ? n - 1 : n); i++) all.push([i, i < 1 ? b.from : b.edges[i - 1] ?? b.to]);
  if (col.int && col.kind === "number" && b.step === 1) { all.pop(); for (const t of all) t[0] += 0.5; }   // one bar a value
  for (const every of [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 15, 20, 25, 30, 40, 50, 60]) {
    if (col.kind === "number" && Math.abs(niceStep(every * b.step) / (every * b.step) - 1) > 1e-6) continue;   // 5, 10, 20, not 7 or 14
    const base = b.step && !b.months ? (([, v]) => Math.round(v / b.step) % every === 0) : ((_, i) => i % every === 0);
    let t = all.filter(base); if (!t.length) t = all.filter((_, i) => i % every === 0);
    if (t.length <= want) return t.map(([x, v]) => [x, show(col, v, true)]);
  }
  return [];
}
