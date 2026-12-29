// Any table in, Arrow columns out. DuckDB-WASM reads the file into a table; from there each column leaves as Arrow
// record batches whose buffers are copied, value for value, into the counting engine's chunks.
import * as duck from "./vendor/duckdb.js";
import { BINS, MAX_BARS, MISSING, binSQL, classify, edgeCodes, filterSQL, id, numberBins, plainSQL, storage, str, timeBins, keepsCodes } from "./spec.js";

const CDN = "https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.33.1-dev57.0/dist/";
const READERS = [
  [/\.(parquet|parq|pq)$/i, (f) => `read_parquet(${str(f)})`],
  [/\.(csv|tsv|txt|tab)(\.gz|\.zst)?$/i, (f) => `read_csv(${str(f)}, sample_size = 50000)`],
  [/\.(json|ndjson|jsonl|geojson)(\.gz|\.zst)?$/i, (f) => `read_json(${str(f)}, maximum_object_size = 268435456)`],
  [/\.xlsx$/i, (f) => `read_xlsx(${str(f)})`],
  [/\.(arrow|arrows|feather|ipc)$/i, "arrow"],
];
export const ACCEPT = ".parquet,.parq,.pq,.csv,.tsv,.txt,.tab,.gz,.zst,.json,.ndjson,.jsonl,.geojson,.arrow,.arrows,.feather,.ipc,.xlsx";
// The reader for a file: by its name, and by its first bytes when the name says nothing.
export function readerFor(name, head = new Uint8Array()) {
  const byName = READERS.find(([re]) => re.test(name))?.[1];
  if (byName) return byName;
  const s = new TextDecoder("latin1").decode(head.subarray(0, 64));
  if (s.startsWith("PAR1")) return READERS[0][1];
  if (s.startsWith("ARROW1")) return "arrow";
  if (/^\s*[[{]/.test(s)) return READERS[2][1];
  if (s.startsWith("PK")) return READERS[3][1];
  if (/^\s*<(!doctype|html)/i.test(s)) throw new Error("That address returned a web page, not a data file.");
  return READERS[1][1];
}

// Parquet that would take more than this as a table in DuckDB is read where it lies: slower to query, but only the
// compressed file is in memory. DuckDB has about 3.1 GB in a browser, and the comparison needs some of it.
const ROOM = 2.4e9;
const WIDTH = { BOOLEAN: 1, TINYINT: 1, UTINYINT: 1, SMALLINT: 2, USMALLINT: 2, INTEGER: 4, UINTEGER: 4, FLOAT: 4, DATE: 4, BIGINT: 8, UBIGINT: 8, DOUBLE: 8, TIMESTAMP: 8 };

export class Table {
  static async start(onStep = () => {}) {
    onStep("Starting DuckDB");
    const src = URL.createObjectURL(new Blob([`importScripts("${CDN}duckdb-browser-eh.worker.js");`], { type: "text/javascript" }));
    const t = new Table(), worker = new Worker(src);
    t.db = new duck.AsyncDuckDB(new duck.VoidLogger(), worker);
    await Promise.race([t.db.instantiate(`${CDN}duckdb-eh.wasm`), new Promise((_, no) => { worker.onerror = (e) => no(new Error("DuckDB could not start: " + (e.message || "its worker did not load"))); })]);
    URL.revokeObjectURL(src);
    t.conn = await t.db.connect();
    return t;
  }
  async sql(q) { return (await this.conn.query(q)).toArray().map((r) => r.toJSON()); }

  // file: a File, or { name, bytes }
  async open(file, onStep = () => {}, room = ROOM) {
    const isFile = file instanceof Blob, head = isFile ? new Uint8Array(await file.slice(0, 64).arrayBuffer()) : file.bytes;
    const read = readerFor(file.name, head), name = "in_" + file.name.replace(/[^\w.-]+/g, "_").slice(-60);
    await this.conn.query("DROP TABLE IF EXISTS r"); await this._forget();
    onStep("Converting to columns");
    if (read === "arrow") {
      const table = duck.tableFromIPC(isFile ? new Uint8Array(await file.arrayBuffer()) : file.bytes);
      await this.conn.insertArrowTable(table, { name: "t", create: true });
    } else {
      if (isFile) await this.db.registerFileHandle(name, file, duck.DuckDBDataProtocol.BROWSER_FILEREADER, true);
      else await this.db.registerFileBuffer(name, file.bytes);
      try {
        if (read === READERS[0][1] && await this._tableBytes(read(name)) > room) {
          await this.conn.query(`CREATE VIEW t AS SELECT * FROM ${read(name)}`); this.inPlace = name;
        } else await this.conn.query(`CREATE TABLE t AS SELECT * FROM ${read(name)}`);
      } finally { if (!this.inPlace) await this.db.dropFile(name).catch(() => {}); }
    }
    this.rows = Number((await this.sql("SELECT count(*) AS n FROM t"))[0].n);
    if (!this.rows) throw new Error("That file has no rows.");
    onStep("Looking at the columns");
    this.cols = (await this.sql("DESCRIBE t")).map((c, i) => ({ i, name: c.column_name, sqlType: c.column_type, ...classify(c.column_name, c.column_type) }));
    await this._inspect();
    return this;
  }

  async _tableBytes(from) {
    const [{ n }] = await this.sql(`SELECT count(*) AS n FROM ${from}`), cols = await this.sql(`DESCRIBE SELECT * FROM ${from}`);
    return Number(n) * cols.reduce((sum, c) => sum + (WIDTH[c.column_type] ?? 16), 0);
  }
  async _forget() {                                        // t is a table, or a view of a file that is still registered
    if (this.inPlace) { await this.conn.query("DROP VIEW IF EXISTS t"); await this.db.dropFile(this.inPlace).catch(() => {}); this.inPlace = null; }
    else await this.conn.query("DROP TABLE IF EXISTS t");
  }

  // Range, missing cells and the middle 99.6% of every column, in two scans.
  async _inspect() {
    const live = this.cols.filter((c) => c.kind !== "none"), sel = [];
    const val = (c) => c.expr ?? c.us ?? c.text;
    for (const c of live) {
      sel.push(`count(${val(c)}) AS n${c.i}`);
      if (c.kind === "text") { if (!c.bool) sel.push(`approx_count_distinct(${c.text}) AS d${c.i}`); continue; }
      const fin = c.int ? "" : ` FILTER (WHERE isfinite(${c.expr}))`;
      sel.push(`min(${val(c)})${fin} AS lo${c.i}`, `max(${val(c)})${fin} AS hi${c.i}`);
      if (c.us) sel.push(...[86400e6, 60e6, 1e6, 1e3].map((u, k) => `bool_and(${c.us} % ${u} = 0) AS u${k}_${c.i}`));
    }
    if (!sel.length) return;
    const [a] = await this.sql(`SELECT ${sel.join(", ")} FROM t`);
    const every = Math.max(1, Math.floor(this.rows / 60000)), num = live.filter((c) => c.kind !== "text" && a[`lo${c.i}`] != null);
    const [q] = num.length ? await this.sql(`SELECT ${num.map((c) => `quantile_cont((${val(c)})::DOUBLE, [0.002, 0.998])${c.int ? "" : ` FILTER (WHERE isfinite(${c.expr}))`} AS q${c.i}`).join(", ")} FROM ${this.inPlace ? `read_parquet(${str(this.inPlace)}, file_row_number = true) WHERE file_row_number` : "t WHERE rowid"} % ${every} = 0`) : [];
    for (const c of live) {
      c.present = Number(a[`n${c.i}`]); c.missing = this.rows - c.present;
      if (!c.present) { c.kind = "none"; c.why = "empty in every row"; continue; }
      if (c.kind === "text") {
        c.distinct = c.bool ? 2 : Math.min(c.present, Number(a[`d${c.i}`]));
        if (c.distinct > 5000 && c.distinct > c.present * 0.5) { c.kind = "none"; c.why = `text that is different in nearly every row (about ${c.distinct.toLocaleString("en-US")} values)`; }
        continue;
      }
      if (a[`lo${c.i}`] == null) { c.kind = "none"; c.why = "no finite number in any row"; continue; }
      let lo = a[`lo${c.i}`], hi = a[`hi${c.i}`], qs = [...(q[`q${c.i}`] ?? [])].map(Number);
      if (c.us) {
        const k = [0, 1, 2, 3].find((j) => a[`u${j}_${c.i}`]);
        c.tick = k === undefined ? 1 : [86400e6, 60e6, 1e6, 1e3][k];
        c.expr = c.tick === 1 ? c.us : `(${c.us}) // ${c.tick}`;
        lo = BigInt(lo) / BigInt(c.tick); hi = BigInt(hi) / BigInt(c.tick); qs = qs.map((v) => v / c.tick);
      }
      c.min = c.int ? BigInt(lo) : Number(lo); c.max = c.int ? BigInt(hi) : Number(hi);
      const r = { min: Number(c.min), max: Number(c.max), q0: qs[0] ?? Number(c.min), q1: qs[1] ?? Number(c.max) };
      storage(c);
      c.min = r.min; c.max = r.max;
      c.bins = c.kind === "time" ? timeBins({ ...r, tick: c.tick }) : numberBins({ ...r, int: c.int });
    }
  }
  // A text column's values become codes ranked by how often each occurs, so the commonest get the bars.
  async _dictionary(c) {
    if (c.top) return;
    if (c.bool) {
      const got = await this.sql(`SELECT ${c.expr} AS v, count(*) AS n FROM t WHERE ${c.expr} IS NOT NULL GROUP BY 1 ORDER BY 1`);
      c.top = ["false", "true"]; c.distinct = got.length; return;
    }
    await this.conn.query(`DROP TYPE IF EXISTS dict${c.i}; CREATE TYPE dict${c.i} AS ENUM (SELECT ${c.text} AS v FROM t WHERE v IS NOT NULL GROUP BY v ORDER BY count(*) DESC, v)`);
    c.expr = `enum_code((${c.text})::dict${c.i})::UINTEGER`;
    c.top = (await this.sql(`SELECT unnest(enum_range(NULL::dict${c.i})[1:${MAX_BARS - 1}]) AS v`)).map((r) => r.v);
    c.distinct = Number((await this.sql(`SELECT len(enum_range(NULL::dict${c.i})) AS n`))[0].n);
  }

  // Copy one column into an engine slot. The staging array is reused for every chunk.
  async load(engine, slot, c, onRows = () => {}) {
    if (c.kind === "text") { await this._dictionary(c); c.base = 0n; c.shift = 0; }
    await engine.define(slot, { type: c.type, base: c.base, shift: c.shift, edges: edgeCodes(c), codes: keepsCodes(c) });
    const size = { i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4, f32: 4, i64: 8, u64: 8, f64: 8 }[c.type], max = Math.max(...engine.chunks.map((k) => k.n));
    const buf = new Uint8Array(max * size), valid = new Uint8Array(Math.ceil(max / 8));
    let k = 0, at = 0, holes = false, bytes = 0, done = 0;
    const flush = () => { const n = engine.chunks[k].n; engine.load(slot, k, buf.subarray(0, n * size), holes ? valid.subarray(0, Math.ceil(n / 8)) : null); k++; at = 0; holes = false; };
    for await (const batch of await this.conn.send(`SELECT ${c.expr} AS v FROM t`, true)) {
      for (const d of batch.getChildAt(0).data) {
        const src = new Uint8Array(d.values.buffer, d.values.byteOffset, d.length * size), nulls = d.nullCount > 0 ? d.nullBitmap : null;
        for (let i = 0; i < d.length;) {
          const n = Math.min(d.length - i, engine.chunks[k].n - at);
          buf.set(src.subarray(i * size, (i + n) * size), at * size);
          copyBits(valid, at, nulls, d.offset + i, n);
          holes ||= !!nulls; i += n; at += n; done += n; bytes += n * size;
          if (at === engine.chunks[k].n) flush();
        }
      }
      onRows(done);
    }
    if (done !== this.rows) throw new Error(`Column ${c.name} arrived with ${done} rows of ${this.rows}`);
    return bytes;
  }

  // The values of a text column that contain `q`: an exact match first, then those that start with it, then the commonest.
  async find(c, q, n = 8) {
    const s = `'${q.toLowerCase().replaceAll("'", "''")}'`;
    const got = await this.sql(`SELECT v, k - 1 AS code FROM (SELECT unnest(enum_range(NULL::dict${c.i}))::VARCHAR AS v, generate_subscripts(enum_range(NULL::dict${c.i}), 1) AS k) WHERE contains(lower(v), ${s}) ORDER BY lower(v) = ${s} DESC, starts_with(lower(v), ${s}) DESC, k LIMIT ${n}`);
    return got.map((r) => ({ label: r.v, code: Number(r.code) }));
  }
  where(filters, but = -1, race = false) {                   // filters: Map of column index -> filter
    const parts = [...filters].filter(([i]) => i !== but).map(([i, f]) => { const c = this.cols[i]; return `(${(!race && plainSQL(c, f)) || filterSQL(c, f, race ? `v${i}` : `(${c.expr})`, race ? `b${i}` : binSQL(c, `(${c.expr})`))})`; });
    return parts.length ? ` WHERE ${parts.join(" AND ")}` : "";
  }
  async preview(filters, n = 25) {
    const res = await this.conn.query(`SELECT ${this.cols.map((c) => `${id(c.name)}::VARCHAR AS c${c.i}`).join(", ") || "1"} FROM t${this.where(filters)} LIMIT ${n}`);
    return res.toArray().map((r) => Object.values(r.toJSON()));
  }
  // The table DuckDB counts in the comparison: the charted columns with their bins worked out in advance, as they are
  // for the other two engines.
  // Bins for every column, and values only for the ones a filter will look at, or 13 million rows do not fit beside t.
  async prepareRace(cols, valued = cols) {
    await this.conn.query("DROP TABLE IF EXISTS r");
    await this.conn.query(`CREATE TABLE r AS SELECT ${[...valued.map((c) => `v${c.i}`), ""].join(", ")}${cols.map((c) => `${binSQL(c, `v${c.i}`)} AS b${c.i}`).join(", ")} FROM (SELECT ${cols.map((c) => `${c.expr} AS v${c.i}`).join(", ")} FROM t)`);
  }
  // Every histogram and the number of rows that pass, in one statement: { selected, counts: Map(index -> Uint32Array) }
  async raceCount(cols, filters) {
    const q = [`SELECT -1 AS c, 0::UTINYINT AS b, count(*) AS n FROM r${this.where(filters, -1, true)}`, ...cols.map((c) => `SELECT ${c.i}, b${c.i}, count(*) FROM r${this.where(filters, c.i, true)} GROUP BY b${c.i}`)];
    const res = await this.conn.query(q.join(" UNION ALL ")), C = res.getChildAt(0), B = res.getChildAt(1), N = res.getChildAt(2);
    const counts = new Map(cols.map((c) => [c.i, new Uint32Array(BINS)])); let selected = 0;
    for (let i = 0; i < res.numRows; i++) if (C.get(i) < 0) selected = Number(N.get(i)); else counts.get(C.get(i))[B.get(i)] = Number(N.get(i));
    return { selected, counts };
  }
  async endRace() { await this.conn.query("DROP TABLE IF EXISTS r"); }
}

export function copyBits(dst, at, src, from, n) {          // n validity bits; src null means all present
  if (!(at & 7) && !(from & 7)) {
    const a = at >> 3, m = n >> 3;
    if (src) dst.set(src.subarray(from >> 3, (from >> 3) + m), a); else dst.fill(255, a, a + m);
    at += m * 8; from += m * 8; n -= m * 8;
  }
  for (let i = 0; i < n; i++) {
    const on = src ? (src[(from + i) >> 3] >> ((from + i) & 7)) & 1 : 1, b = at + i;
    if (on) dst[b >> 3] |= 1 << (b & 7); else dst[b >> 3] &= ~(1 << (b & 7));
  }
}

// Fetch with progress. A site has to allow other pages to read its files, and many do not.
export async function download(url, onBytes = () => {}) {
  let u; try { u = new URL(url, location.href); } catch { throw new Error("That is not a web address."); }
  if (u.hostname === "github.com") u = new URL(u.href.replace("//github.com/", "//raw.githubusercontent.com/").replace(/\/(blob|raw)\//, "/"));
  if (u.hostname === "huggingface.co") u.pathname = u.pathname.replace("/blob/", "/resolve/");
  let res;
  try { res = await fetch(u); } catch { throw new Error(`${u.hostname} does not let other web pages read this file, or it cannot be reached. Download it and drop it here instead.`); }
  if (!res.ok) throw new Error(`${u.hostname} answered with error ${res.status}.`);
  const size = Number(res.headers.get("content-encoding") ? 0 : res.headers.get("content-length")), parts = []; let got = 0;
  for (const r = res.body.getReader(); ;) { const { done, value } = await r.read(); if (done) break; parts.push(value); got += value.length; onBytes(got, size); }
  const bytes = new Uint8Array(got); let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  return { name: decodeURIComponent(u.pathname.split("/").pop() || u.hostname), bytes };
}
