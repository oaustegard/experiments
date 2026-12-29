import { render } from "preact";
import { html } from "htm/preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { signal } from "@preact/signals";
import { ACCEPT, Table, download } from "./data.js";
import { CpuPool } from "./cpu-pool.js";
import { CrossFilter } from "./webgpu-kit/columnar.js";
import { BINS, applyFilter, barCount, count, keepsCodes, short, slotsFor } from "./spec.js";
import { Exact, Histogram, Values, filterText } from "./chart.js";
import { race } from "./race.js";

const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/datasets/webgpu-crossfilter/";
const SAMPLES = [
  { title: "Or try variants in human genes", items: [["clinvar", "4.6 million reported", "47 MB"], ["alphamissense", "13 million possible", "51 MB"], ["alphamissense-all", "72 million possible", "236 MB"]], note: "The largest needs about 2.3 GB of graphics memory, so open it on a computer." },
  { title: "Or New York taxi trips from 2024", items: [["taxi-1m", "1 million", "12 MB"], ["taxi-3m", "3 million", "32 MB"], ["taxi-13m", "13 million", "143 MB"]] },
];
const ABOUT = {
  clinvar: "Each row is a variant, a difference in human DNA, that laboratories have reported to ClinVar, a public database, with their verdict on whether it causes disease. The alphamissense chart has a computer model's score, from 0 for probably harmless to 1 for probably harmful, for variants that swap one amino acid, a building block of proteins. To see which genes have the most undecided variants that the model finds suspicious, click Uncertain in the verdict chart and drag across the alphamissense chart from 0.9 to 1. Long and often tested genes will have more of them. This is for exploring, not for medical decisions.",
  alphamissense: "Each row is one change of a single letter of DNA that would swap one amino acid, a building block of proteins, in the genes of chromosomes 1, 13 and 17, whether or not it has been found in anyone. The alphamissense chart has a computer model's score, from 0 for probably harmless to 1 for probably harmful. The verdict is from ClinVar, a public database of reported variants, which has only 3.5% of these. As an example, find BRCA1 in the gene chart and drag across the alphamissense chart from 0.9 to 1. In the percent_along_protein chart the bars are then tallest near the start and the end, the parts of this protein where the model expects changes to do harm. This is for exploring, not for medical decisions.",
  "alphamissense-all": "Each row is one change of a single letter of DNA that would swap one amino acid, a building block of proteins, in the genes of all chromosomes, whether or not it has been found in anyone. The alphamissense chart has a computer model's score, from 0 for probably harmless to 1 for probably harmful. The verdict is from ClinVar, a public database of reported variants, which has only 3.6% of these. As an example, drag across the alphamissense chart from 0.9 to 1. The amino_acid chart shows which one is replaced, and the short line on each bar shows where it would end if the filter kept the same share of all of them. Tryptophan, cysteine and phenylalanine reach well past it: replacing one of these is more often scored harmful. This is for exploring, not for medical decisions.",
};
const SLOTS = 16;
const small = matchMedia("(max-width: 640px)").matches;

const phase = signal("start"), status = signal(null), problem = signal(null);
const shown = signal([]), filters = signal(new Map()), result = signal(null), totals = signal(new Map()), lastMs = signal(null), rowsView = signal(null), raced = signal(null), about = signal(null);
let table = null, engine = null, device = null, slots = new Map(), source = "", starting = null, times = [];

const param = (k) => new URLSearchParams(location.search).get(k);
const log = (m, a) => { relay.log(m, a); console.info("[crossfilter]", m, a ? JSON.stringify(a) : ""); };
const fail = (what, e) => { relay.error(what, { error: String(e?.stack || e) }); console.error("[crossfilter]", what, e); };
const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(b / 1e6)) + " MB");

// ---- opening a table ----------------------------------------------------------------------------
async function getDevice() {
  if (device) return device;
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) return null;
  // A software adapter runs the shaders on the CPU, slower than the JavaScript does. ?engine=gpu uses it all the same.
  if ((adapter.info?.isFallbackAdapter || adapter.info?.architecture === "swiftshader") && param("engine") !== "gpu") return null;
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  const d = await adapter.requestDevice({ requiredLimits: { maxBufferSize, maxStorageBufferBindingSize } }), i = adapter.info ?? {};
  d.label = [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "unnamed GPU";
  d.addEventListener("uncapturederror", (e) => { fail("GPU error", e.error.message); problem.value = "The graphics card reported an error, so the counts may be wrong. Reload the page to start again."; });
  d.lost.then((l) => { if (l.reason === "destroyed") return; device = null; fail("GPU lost", l.message); problem.value = "The browser took the graphics card away, usually because memory ran out. Reload the page and try a smaller file or fewer columns."; });
  return (device = d);
}
const makeEngine = async (rows, slots) => {
  const dev = param("engine") === "js" ? null : await getDevice();
  if (dev) return Object.assign(await CrossFilter.create(dev, { rows, slots, bins: BINS }), { label: "GPU", detail: dev.label });
  const p = await CpuPool.create({ rows, slots, bins: BINS });
  return Object.assign(p, { label: "JavaScript", detail: `${p.threads} threads` });
};

async function openTable(get, from, link) {
  if (status.value) return;
  problem.value = null; const t0 = performance.now();
  const say = (text, part) => { status.value = { text, part }; };
  try {
    say("Reading the file");
    starting ??= Table.start().catch((e) => { starting = null; throw e; });
    const [file, t] = await Promise.all([get(say), starting]);
    raced.value = null; rowsView.value = null; result.value = null; filters.value = new Map(); shown.value = []; totals.value = new Map(); slots = new Map(); times = []; lastMs.value = null;
    engine?.destroy(); engine = null; phase.value = "start";
    const t1 = performance.now();
    table = await t.open(file, say);
    const t2 = performance.now(), able = table.cols.filter((c) => c.kind !== "none");
    if (!able.length) throw new Error("None of this file's columns can be charted: " + table.cols.slice(0, 4).map((c) => `${c.name} is ${c.why}`).join("; ") + ".");
    engine = await makeEngine(table.rows, slotsFor(table.cols));
    let bytes = 0; const pick = able.slice(0, small ? 8 : SLOTS);
    for (const [k, c] of pick.entries()) bytes += await addColumn(c, k, (f) => say(`Sending ${c.name} to the ${engine.label === "GPU" ? "GPU" : "counting threads"}`, (k + f) / pick.length));
    await baseline(); shown.value = pick.map((c) => c.i);
    source = from; about.value = (link?.startsWith("sample=") && ABOUT[link.slice(7)]) || null; phase.value = "ready"; status.value = null;
    const keep = ["log", "engine"].filter(param).map((k) => `${k}=${param(k)}`), query = [...(link ? [link] : []), ...keep].join("&");
    history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
    log("table ready", { from, rows: table.rows, columns: table.cols.map((c) => `${c.name}:${c.sqlType}:${c.kind}`), engine: engine.label, detail: engine.detail, ms: { read: Math.round(t1 - t0), convert: Math.round(t2 - t1), send: Math.round(performance.now() - t2) }, sentMB: Math.round(bytes / 1e6), gpuMB: Math.round(memory() / 1e6) });
    settle();
  } catch (e) { fail("could not open " + from, e); status.value = null; problem.value = friendly(e); if (!shown.value.length) phase.value = "start"; }
}
const friendly = (e) => {
  const m = String(e?.message || e);
  if (/out of memory|allocat|memory access/i.test(m)) return "The browser ran out of memory while reading this file. Try a smaller one.";
  return m.replace(/^(Invalid Input|Binder|IO|Conversion|Catalog|Parser|Not implemented) Error:\s*/i, "").split("\n")[0].slice(0, 300);
};
async function addColumn(c, slot, tell = () => {}) {
  const bytes = await table.load(engine, slot, c, (n) => tell(n / table.rows));
  slots.set(c.i, slot); return bytes;
}
// Every column's counts with no filter set, which the "expected" marks are scaled from.
async function baseline() {
  for (const i of filters.value.keys()) engine.clear(slots.get(i));
  const r = await engine.count(), t = new Map();
  for (const [i, s] of slots) t.set(i, r.counts.slice(s * BINS, (s + 1) * BINS));
  totals.value = t;
  for (const [i, f] of filters.value) applyFilter(engine, slots.get(i), table.cols[i], f);
  result.value = filters.value.size ? await engine.count() : r;
}
const memory = () => CrossFilter.bytes({ rows: table.rows, slots: slotsFor(table.cols), coded: [...slots.keys()].filter((i) => keepsCodes(table.cols[i])).length });

async function toggleColumn(c) {
  if (status.value) return;
  try {
    if (slots.has(c.i)) {
      const s = slots.get(c.i), f = new Map(filters.value); f.delete(c.i);
      engine.remove(s); slots.delete(c.i); filters.value = f; shown.value = shown.value.filter((i) => i !== c.i); recount(); return;
    }
    const free = Array.from({ length: slotsFor(table.cols) }, (_, i) => i).find((s) => ![...slots.values()].includes(s));
    if (free === undefined) return;
    status.value = { text: `Sending ${c.name}` };
    await addColumn(c, free, (part) => { status.value = { text: `Sending ${c.name}`, part }; });
    await baseline(); shown.value = [...shown.value, c.i].sort((a, b) => a - b);
  } catch (e) { fail("column " + c.name, e); problem.value = friendly(e); } finally { status.value = null; }
}

// ---- filtering ------------------------------------------------------------------------------------
let busy = false, again = false, timer = 0;
function setFilter(i, f) {
  if (racing) return;
  const old = filters.value.get(i);
  if (!f && !old) return;
  if (f && old && f.lo === old.lo && f.hi === old.hi && f.code === old.code && String(f.bins) === String(old.bins)) return;
  const m = new Map(filters.value); if (f) m.set(i, f); else m.delete(i);
  filters.value = m; applyFilter(engine, slots.get(i), table.cols[i], f); recount();
}
function clearAll() { for (const i of filters.value.keys()) engine.clear(slots.get(i)); filters.value = new Map(); recount(); }
// One count in flight at a time; filters set meanwhile are folded into the next.
async function recount() {
  again = true; if (busy) return; busy = true;
  try {
    while (again) {
      again = false; const t = performance.now(), r = await engine.count(), ms = performance.now() - t;
      times.push(ms); if (times.length > 60) times.shift();
      lastMs.value = ms; result.value = r;
    }
  } catch (e) { fail("count", e); problem.value = friendly(e); } finally { busy = false; }
  settle();
}
function settle() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (racing || busy) return;
    const f = filters.value, s = [...times].sort((a, b) => a - b);
    if (s.length) log("step", { rows: table.rows, selected: result.value.selected, medianMs: +s[s.length >> 1].toFixed(2), steps: s.length, engine: engine.label });
    try { const rows = await table.preview(f); if (f === filters.value) rowsView.value = rows; } catch (e) { fail("preview", e); }
  }, 350);
}

// ---- the comparison ---------------------------------------------------------------------------------
let racing = false;
async function runRace() {
  if (racing || status.value) return;
  racing = true; clearTimeout(timer); raced.value = { running: "Getting ready" };
  try {
    const cols = shown.value.map((i) => table.cols[i]);
    const out = await race({ table, engine, cols, slots, filters: filters.value, say: (running) => { raced.value = { ...raced.value, running }; }, show: (r) => { result.value = r; } });
    raced.value = out; log("race", { rows: table.rows, columns: cols.length, on: out.on, agree: out.agree, engines: out.engines.map(({ all, cold, ...e }) => ({ ...e, first: cold?.[0] })) });
  } catch (e) { fail("race", e); raced.value = { error: friendly(e) }; }
  finally { racing = false; for (const i of slots.keys()) applyFilter(engine, slots.get(i), table.cols[i], filters.value.get(i) ?? null); await recount(); }
}

// ---- the page -----------------------------------------------------------------------------------------
const loadSample = (name) => openTable((say) => download(`${R2}${name}.parquet`, (n, size) => say("Downloading", size ? n / size : undefined)), `${name}.parquet`, "sample=" + name);
const loadURL = (url) => openTable((say) => download(url, (n, size) => say(`Downloading, ${mb(n)} so far`, size ? n / size : undefined)), url.split("/").pop().split("?")[0] || url, "url=" + encodeURIComponent(url));
const loadFile = (f) => f && openTable(async () => f, f.name);

function Opener() {
  const s = status.value, off = !!s;
  return html`<section class="open" aria-label="Open a table">
    <div class="ways">
      <label class=${off ? "drop off" : "drop"}><input type="file" accept=${ACCEPT} disabled=${off} onChange=${(e) => { loadFile(e.target.files[0]); e.target.value = ""; }} />
        <strong>Choose a file</strong><span class="fine"> or drop one anywhere on the page</span><small>CSV, Parquet, JSON, Arrow or Excel. It stays on your device.</small></label>
      <form onSubmit=${(e) => { e.preventDefault(); const u = new FormData(e.target).get("url").trim(); if (u) loadURL(u); }}>
        <label for="url">Or give the address of one</label>
        <div class="line"><input id="url" name="url" type="url" required placeholder="https://" disabled=${off} autocomplete="off" /><button disabled=${off}>Open</button></div></form>
    </div>
    <div class="samples">${SAMPLES.map((g) => html`<p>${g.title}</p>
      <div class="line">${g.items.map(([k, n, size]) => html`<button type="button" disabled=${off} onClick=${() => loadSample(k)}><b>${n}</b> <span>${size}</span></button>`)}</div>${g.note && html`<p class="fine">${g.note}</p>`}`)}</div>
    <p class="status" role="status">${s && html`<progress max="1" value=${s.part}></progress> ${s.text}`}</p>
  </section>`;
}

function Bar() {
  const r = result.value, f = filters.value;
  return html`<div class="bar-top"><p class="tally"><b>${count(r.selected)}</b> <span>of ${count(table.rows)} rows</span></p>
    <ul class="chips">${[...f].map(([i, x]) => html`<li key=${i}><button type="button" onClick=${() => setFilter(i, null)} aria-label=${`Clear ${table.cols[i].name}`}><span>${table.cols[i].name}: ${filterText(table.cols[i], x)}</span> ×</button></li>`)}
      ${f.size > 1 && html`<li><button type="button" class="all" onClick=${clearAll}>Clear all</button></li>`}</ul>
    <p class="took">${lastMs.value === null ? engine.label : html`${engine.label} <b>${lastMs.value.toFixed(1)} ms</b>`}</p></div>`;
}

function Grid() {
  const el = useRef(), [w, setW] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(() => { const c = el.current?.querySelector(".card:not(:empty)"); if (c) setW(Math.floor(c.clientWidth - 28)); });
    ro.observe(el.current); return () => ro.disconnect();
  }, []);
  const r = result.value, f = filters.value;
  const cards = (kind) => shown.value.filter((i) => (table.cols[i].kind === "text") === (kind === "text")).map((i) => {
    const col = table.cols[i], s = slots.get(i), filter = f.get(i), all = totals.value.get(i);
    if (s === undefined || !all) return null;
    const p = { col, now: r.counts.subarray(s * BINS, (s + 1) * BINS), all, filter, active: f.size > (filter ? 1 : 0), onFilter: (x) => setFilter(i, x), find: (q) => table.find(col, q) };
    return html`<article class=${filter ? "card on" : "card"} key=${i}>${col.kind === "text" ? html`<${Values} ...${p} />` : html`${w > 0 && html`<${Histogram} ...${p} width=${w} />`}<${Exact} ...${p} />`}</article>`;
  });
  return html`<div ref=${el}>${["number", "text"].map((k) => { const c = cards(k); return c.length ? html`<div class=${"grid " + k} key=${k}>${c}</div>` : null; })}</div>`;
}

const ENGINES = { gpu: "GPU", js: "JavaScript", duckdb: "DuckDB" };
function Compare() {
  const r = raced.value, most = r?.engines ? Math.max(...r.engines.filter((e) => e.ms).map((e) => e.ms)) : 1;
  return html`<section class="compare"><h2>Compared with the CPU</h2>
    <p>Moves a filter across one chart in steps and times how long each engine takes to recount all ${shown.value.length} charts, after a short warm-up. The JavaScript version uses the same method as the GPU. DuckDB answers in SQL.</p>
    <button type="button" class="main" onClick=${runRace} disabled=${!!r?.running || !!status.value}>${r?.running ? "Running" : r ? "Run again" : "Run the comparison"}</button>
    <p class="status" role="status">${r?.running && html`<progress></progress> ${r.running}`}</p>
    ${r?.error && html`<p class="bad">${r.error}</p>`}
    ${r?.engines && html`<table class="times"><caption>Median time for one step of the filter on <b>${r.on}</b></caption><tbody>${r.engines.map((e) => html`<tr class=${e.key}><th scope="row">${ENGINES[e.key]}<small>${e.detail}</small></th><td>${e.ms ? html`<span class="meter"><i style=${{ width: `${Math.max(0.4, (e.ms / most) * 100)}%` }}></i></span>` : html`<span class="meter none">${e.error}</span>`}</td><td class="num">${e.ms ? `${e.ms >= 100 ? count(Math.round(e.ms)) : e.ms.toFixed(1)} ms` : "–"}</td></tr>`)}</tbody></table>
      <p class=${r.agree ? "verdict" : "bad"}>${r.agree ? `All of them gave the same counts at every step (${count(r.compared)} numbers compared).` : `The engines disagree on ${count(r.differ)} of ${count(r.compared)} numbers. Please report this file.`}</p>`}
  </section>`;
}

function Rows() {
  const v = rowsView.value;
  if (!v) return null;
  return html`<section><h2>${v.length < 25 ? `Matching rows` : `First ${v.length} matching rows`}</h2>
    ${v.length ? html`<div class="scroll" tabindex="0" role="region" aria-label="Matching rows"><table class="rows"><thead><tr>${table.cols.map((c) => html`<th scope="col">${c.name}</th>`)}</tr></thead><tbody>${v.map((r) => html`<tr>${r.map((x, i) => html`<td class=${table.cols[i].kind === "number" ? "num" : ""}>${x === null ? html`<span class="none">–</span>` : x.length > 80 ? x.slice(0, 79) + "…" : x}</td>`)}</tr>`)}</tbody></table></div>` : html`<p>No row passes all the filters.</p>`}</section>`;
}

function Columns() {
  const full = shown.value.length >= SLOTS;
  return html`<section><h2>Columns</h2><p>${shown.value.length} of ${table.cols.length} charted, ${SLOTS} at most.${engine.label === "GPU" ? ` They take ${mb(memory())} of graphics memory.` : ""}</p>
    <ul class="columns">${table.cols.map((c) => html`<li key=${c.i}>${c.kind === "none" ? html`<span class="cant"><b>${c.name}</b> is ${c.why}</span>` : html`<label><input type="checkbox" checked=${shown.value.includes(c.i)} disabled=${!!status.value || (full && !shown.value.includes(c.i))} onChange=${() => toggleColumn(c)} /> <b>${c.name}</b> <span>${c.sqlType.length > 24 ? c.sqlType.slice(0, 22) + "…" : c.sqlType.toLowerCase()}</span></label>`}</li>`)}</ul></section>`;
}

function How() {
  return html`<section class="how"><h2>How it works</h2>
    <p><a href="https://duckdb.org/docs/stable/clients/wasm/overview">DuckDB</a>, a database that runs inside the page, reads the file into a table. It hands over each column in the <a href="https://arrow.apache.org/">Apache Arrow</a> layout, one array per column, and the page copies those arrays to the graphics card without reading the values. A shader turns every value into a 32-bit number that sorts the same way, and looks up which bar it belongs to.</p>
    <p>Each row also gets one bit per chart that says whether it fails that chart's filter. Moving a filter updates one bit per row. A second shader then goes over all the rows and adds each one to the charts that should count it: every chart when no bit is set, and one chart when only its own filter excludes the row. Only the totals come back to the page.</p>
    <p>The short lines across the bars mark where each bar would reach if the other filters made no difference, so bars above their line are over-represented in your selection.</p>
    <p>Variants: <a href="https://www.ncbi.nlm.nih.gov/clinvar/">ClinVar</a>, from the US National Library of Medicine, as published on 29 December 2026. Scores: <a href="https://zenodo.org/records/10813168">AlphaMissense</a> by Google DeepMind, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, joined to ClinVar here. The scores were <a href="https://www.ebi.ac.uk/training/online/courses/alphafold/classifying-the-effects-of-missense-variants-using-alphamissense/understanding-pathogenicity-scores-from-alphamissense">adjusted using ClinVar's verdicts</a>, so when the two agree, that is not independent confirmation. Gene names: <a href="https://www.genenames.org/">HGNC</a>.</p>
    <p>Trip data: <a href="https://www.nyc.gov/site/tlc/about/tlc-trip-record-data.page">NYC Taxi and Limousine Commission</a>, January to April 2024, odd values included. <a href="https://github.com/oaustegard/experiments/tree/main/webgpu-crossfilter">Code and measurements</a>. The shaders are in <a href="https://github.com/oaustegard/webgpu-kit">webgpu-kit</a>. <a href="https://square.github.io/crossfilter/">Crossfilter</a> (2012) introduced linked charts like these to the browser, and <a href="https://luma.gl/docs/packages/graph/gpu-crossfilter">luma.gl</a> has a WebGPU version for developers.</p></section>`;
}

function App() {
  const ready = phase.value === "ready" && result.value, gpu = !!navigator.gpu;
  return html`<main class=${ready ? "ready" : "first"}>
    <header class="top"><h1>Crossfilter any table on the GPU</h1>${!ready && html`<p>Open a data file and every column becomes a chart. Drag across one to filter the rows, and all the other charts recount as you move, on your own graphics card.</p>`}</header>
    ${problem.value && html`<p class="bad problem" role="alert">${problem.value}</p>`}
    ${!gpu && html`<p class="hint">This browser has no WebGPU, so the page will count with JavaScript instead. It gives the same answers, more slowly.</p>`}
    ${ready ? html`<details class="another" open=${!!status.value}><summary><b>${source}</b> <span>Open another</span></summary><${Opener} /></details>${about.value && html`<p class="about">${about.value}</p>`}<${Bar} /><${Grid} /><${Rows} /><${Compare} /><${Columns} />` : html`<${Opener} />`}
    <${How} /></main>`;
}
render(html`<${App} />`, document.getElementById("app"));

// A file can be dropped anywhere.
let depth = 0;
const over = (on) => document.documentElement.classList.toggle("over", on);
addEventListener("dragenter", (e) => { if (e.dataTransfer?.types.includes("Files")) { depth++; over(true); } });
addEventListener("dragleave", () => { if (depth && !--depth) over(false); });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); depth = 0; over(false); loadFile(e.dataTransfer?.files[0]); });

const q = new URLSearchParams(location.search);
if (SAMPLES.some((g) => g.items.some(([k]) => k === q.get("sample")))) loadSample(q.get("sample")); else if (/^https?:\/\//.test(q.get("url") ?? "")) loadURL(q.get("url"));
globalThis.crossfilter = { get table() { return table; }, get engine() { return engine; }, get slots() { return slots; }, setFilter, clearAll, runRace, loadFile, filters, result, raced, status, phase, problem, short };
