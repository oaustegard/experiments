// The race: GPU parser against JavaScript on the same bytes. Used by the page, the GPU Bridge job and run/bench.mjs.
import { buildTape, toJS, stringAt } from "./tape.js";

const WORDS = "raven copper lantern harbour willow granite ember thistle meadow falcon orchard cinder marble juniper tundra saffron".split(" ");
// A shop listing: an array of records with strings, prices, flags, a nested object and a list.
export function records(bytes) {
  let s = 1;
  const r = (n) => (s = Math.imul(s ^ (s >>> 13), 1597334677) + 12345 | 0, (s >>> 8) % n);
  const w = () => WORDS[r(16)];
  const out = ["["];
  let len = 1;
  for (let id = 1; len < bytes - 260; id++) {
    const rec = `${id > 1 ? "," : ""}{"id":${id},"name":"${w()} ${w()}","price":${r(1000)}.${10 + r(90)},"stock":${r(500)},"active":${r(4) > 0},` +
      `"note":"${r(8) ? w() + " " + w() + " " + w() : `the \\"${w()}\\" one\\n${w()}`}","size":{"w":${r(300)},"h":${r(300)},"unit":"mm"},"tags":["${w()}","${w()}","${w()}"]}`;
    out.push(rec); len += rec.length;
  }
  out.push("]");
  return new TextEncoder().encode(out.join(""));
}
// Copies of a real file in one array, up to about `bytes`.
export function repeated(file, bytes) {
  const k = Math.max(1, Math.round(bytes / file.length)), out = new Uint8Array(k * (file.length + 1) + 1);
  out[0] = 91;
  for (let i = 0; i < k; i++) { out.set(file, 1 + i * (file.length + 1)); out[(i + 1) * (file.length + 1)] = i === k - 1 ? 93 : 44; }
  return out;
}

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const td = new TextDecoder();
const tick = () => new Promise((r) => setTimeout(r));

// Median ms of each arm, the arms taking turns. Short arms are looped inside a timing, so that the
// browser's coarse clock does not matter.
async function race(arms, budgetMs, minReps, onArm) {
  const t = {}, loops = {};
  for (const [k, f] of Object.entries(arms)) {
    onArm?.(k);
    await f(); await f();
    const a = performance.now(); await f();
    loops[k] = Math.max(1, Math.min(200, Math.ceil(4 / Math.max(0.02, performance.now() - a))));
    t[k] = [];
  }
  const end = performance.now() + budgetMs;
  for (let i = 0; i < 25 && (i < minReps || performance.now() < end); i++) {
    for (const [k, f] of Object.entries(arms)) {
      const a = performance.now();
      for (let j = 0; j < loops[k]; j++) await f();
      t[k].push((performance.now() - a) / loops[k]);
      await tick();
    }
  }
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, median(v)]));
}

// The numbers after every "key": found by a regular expression, the shortcut that skips parsing. It checks nothing,
// and it also matches inside strings and misses keys written with escapes.
export function regexColumn(text, key) {
  const re = new RegExp(`${JSON.stringify(key).replace(/[.*+?^$\\{}()|[\]\\]/g, "\\$&")}\\s*:\\s*(-?\\d[\\d.eE+-]*)`, "g"), out = [];
  for (let m; (m = re.exec(text)); ) out.push(+m[1]);
  return Float64Array.from(out);
}
// Every value stored under `key`, at any depth.
export function collect(v, key, out = []) {
  if (Array.isArray(v)) for (const x of v) { if (x !== null && typeof x === "object") collect(x, key, out); }
  else if (v !== null && typeof v === "object") for (const k in v) {
    const x = v[k];
    if (k === key) out.push(typeof x === "number" ? x : NaN);
    if (x !== null && typeof x === "object") collect(x, key, out);
  }
  return out;
}
// The key that most often holds a number, or null.
export function commonNumericKey(b, { n, t0, t1 }) {
  const count = new Map();
  for (let i = 0; i + 1 < Math.min(n, 200000); i++) if (t0[i] >>> 29 === 4 && t1[i] >>> 29 === 1 && t1[i + 1] >>> 29 >= 4 && t0[i + 1] >>> 29 === 5) {
    const k = stringAt(b, (t0[i] & 0x1fffffff) + 1, (t1[i] & 0x1fffffff) - 1);
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  return [...count].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}

// key + column: also race for one field. column(value) is the JavaScript side; without it, collect() walks the whole
// value. only: the arms to run (default all).
export async function benchDoc(gj, name, b, { key = null, column = null, budgetMs = 2500, minReps = 5, only = null, onArm = null } = {}) {
  const want = buildTape(b), got = await gj.parse(b);
  let same = want.n === got.n;
  for (let i = 0; same && i < want.n; i++) same = want.t0[i] === got.t0[i] && want.t1[i] === got.t1[i];
  gj.release();
  const text = td.decode(b);
  let sink;
  const arms = {
    jsonParse: () => { sink = JSON.parse(td.decode(b)); },            // bytes -> objects
    jsonParseText: () => { sink = JSON.parse(text); },                // already a string -> objects
    jsTape: () => { sink = buildTape(b); },                           // bytes -> tape, plain JavaScript
    gpuTape: async () => { sink = await gj.parse(b); },               // bytes -> tape, back in JavaScript
    gpuOnly: async () => { sink = await gj.parse(b, { read: false }); }, // bytes -> validated tape left on the GPU
    gpuObjects: async () => { sink = toJS(b, await gj.parse(b)); },   // bytes -> objects through the GPU
  };
  let colSame = null, values = 0;
  if (key) {
    const js = () => (column ? column(JSON.parse(td.decode(b))) : Float64Array.from(collect(JSON.parse(td.decode(b)), key)));
    let x = js(), y = await gj.column(b, key);
    values = y.length;
    // objects list keys like "1" first and keep one of two equal keys, so compare sorted values there
    if (!column) { x = x.slice().sort(); y = y.slice().sort(); }
    colSame = x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
    if (column) { const z = regexColumn(text, key); colSame &&= x.length === z.length && x.every((v, i) => v === z[i]); }
    arms.jsonColumn = () => { sink = js(); };                         // bytes -> Float64Array of one field
    if (column) arms.regexColumn = () => { sink = regexColumn(td.decode(b), key); }; // the same without parsing or checking
    arms.gpuColumn = async () => { sink = await gj.column(b, key); };
  }
  for (const k of Object.keys(arms)) if (only && !only.includes(k)) delete arms[k];
  const ms = await race(arms, budgetMs, minReps, onArm);
  const stages = (await gj.parse(b, { read: false, profile: true })).stages ?? null;
  void sink;
  return { name, bytes: b.length, tokens: want.n, same, colSame, values, key, ms, stages };
}

export const SIZES = [16e3, 64e3, 256e3, 1e6, 4e6, 16e6, 64e6];
export async function bench(gj, { sizes = SIZES, files = {}, fileBytes = 16e6, onRow = () => {}, budgetMs, minReps } = {}) {
  const rows = [];
  const add = async (row) => { rows.push(row); await onRow(row, rows); };
  for (const n of sizes) {
    const b = records(n);
    await add(await benchDoc(gj, "records", b, { key: "price", column: (d) => Float64Array.from(d, (r) => r.price), budgetMs, minReps }));
  }
  for (const [name, f] of Object.entries(files)) await add(await benchDoc(gj, name, repeated(f, fileBytes), { budgetMs, minReps }));
  return rows;
}
