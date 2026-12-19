// Measures the crossfilter page in headless Chromium and writes results/bench.json, results/desktop.png and
// results/phone.png.
//   NODE_PATH=$(npm root -g) node bench/measure.cjs
// It serves the repo root itself (python3 -m http.server 8782 --bind 127.0.0.1, so the page's
// ../../../gpu-bridge/web/relay.js resolves) and stops that server by PID when it is done. If something already
// answers on the port it uses that and leaves it alone. Needs Playwright: require('playwright').
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const os = require("os");

const PORT = 8782;
const ROOT = path.resolve(__dirname, "..", "..", "..");   // the experiments repo root
const WEB = path.resolve(__dirname, "..", "web");
const RESULTS = path.resolve(__dirname, "..", "results");
const BASE = `http://127.0.0.1:${PORT}/wasm-viewmodel-preact/crossfilter/web/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (x, d = 3) => (typeof x === "number" ? Math.round(x * 10 ** d) / 10 ** d : x);
const walk = (v) => (typeof v === "number" ? round(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const median = (xs) => { const s = sorted(xs); return s.length ? s[s.length >> 1] : null; };
const pct = (xs, p) => { const s = sorted(xs); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const stats = (xs) => ({ n: xs.length, median: median(xs), p95: pct(xs, 0.95), max: Math.max(...xs), mean: xs.reduce((a, b) => a + b, 0) / (xs.length || 1) });

function ping() {
  return new Promise((resolve) => {
    const r = http.get(BASE + "build.json", (resp) => { resp.resume(); resolve(resp.statusCode === 200); });
    r.on("error", () => resolve(false));
    r.setTimeout(1500, () => { r.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await ping()) return null;
  const child = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    if (await ping()) return child;
    await sleep(100);
  }
  child.kill();
  throw new Error("the http server did not come up on " + PORT);
}

function fileSizes() {
  const out = {};
  for (const f of ["vm.wasm", "vm-simd.wasm"]) {
    const b = fs.readFileSync(path.join(WEB, f));
    out[f] = { bytes: b.length, gzipBytes: zlib.gzipSync(b, { level: 9 }).length };
  }
  const js = ["app.js", "charts.js", "vm.js", "server-worker.js", "world.js", "style.css", "index.html"];
  out.pageFiles = Object.fromEntries(js.map((f) => [f, fs.statSync(path.join(WEB, f)).size]));
  out.vendorBytes = fs.readdirSync(path.join(WEB, "vendor")).filter((f) => f.endsWith(".mjs")).reduce((a, f) => a + fs.statSync(path.join(WEB, "vendor", f)).size, 0);
  return out;
}

// ------------------------------------------------------------ in-page: the same aggregation in plain JavaScript

// Runs in the page. Builds the same rows a second time from the same server module, then times a brush step three
// ways: the Rust ViewModel's pass, the same pass over typed-array columns in JS, and over an array of row objects.
async function inPageComparison({ STEPS, WARM }) {
  const { loadModule } = await import("./vm.js");
  const meta = window.__meta, vm = window.__vm;
  const m2 = await loadModule();
  m2.x.srv_init(20261219, 0, 91054);
  const book = m2.outBytes(m2.x.srv_book()).slice();
  const dv = new DataView(book.buffer);
  const n = dv.getUint32(4, true), textLen = dv.getUint32(8, true);
  const value = new Uint32Array(book.buffer, 16, n);
  const city = book.subarray(16 + 8 * n, 16 + 9 * n), owner = book.subarray(16 + 9 * n, 16 + 10 * n), stage = book.subarray(16 + 10 * n, 16 + 11 * n);
  const bin = new Uint8Array(n);
  for (let i = 0; i < n; i++) bin[i] = Math.min(49, Math.floor(value[i] / 10000));
  const rows = Array.from({ length: n }, (_, i) => ({ id: i, value: value[i], bin: bin[i], stage: stage[i], owner: owner[i], city: city[i] }));
  const K = 8;

  // The aggregation, as a person would write it in JS: a failed-filter mask per row, the same crossfilter rule.
  const typed = (lo, hi, sm, om, cm) => {
    const span = (hi - lo) >>> 0;
    const hist = new Uint32Array(300), st = new Uint32Array(6), ow = new Uint32Array(9), ci = new Uint32Array(32);
    let matched = 0, openSum = 0, wonSum = 0, wonN = 0, lostN = 0, kth = 0;
    const top = [];
    for (let i = 0; i < n; i++) {
      const v = value[i], s = stage[i], o = owner[i], c = city[i];
      let f = 0;
      if (((v - lo) >>> 0) >= span) f |= 1;
      if (!((sm >>> s) & 1)) f |= 2;
      if (!((om >>> o) & 1)) f |= 4;
      if (!((cm >>> c) & 1)) f |= 8;
      if ((f & 14) === 0) hist[bin[i] * 6 + s]++;
      if ((f & 13) === 0) st[s]++;
      if ((f & 11) === 0) ow[o]++;
      if ((f & 7) === 0) ci[c]++;
      if (f === 0) {
        matched++;
        if (s < 4) openSum += v;
        if (s === 4) { wonSum += v; wonN++; }
        if (s === 5) lostN++;
        if (v > kth || top.length < K) {
          let p = top.length;
          if (p < K) top.push(null); else p = K - 1;
          while (p > 0 && top[p - 1][0] < v) { top[p] = top[p - 1]; p--; }
          top[p] = [v, i];
          if (top.length === K) kth = top[K - 1][0];
        }
      }
    }
    return { hist, st, ow, ci, matched, openSum, wonSum, wonN, lostN, top };
  };
  const objects = (lo, hi, sm, om, cm) => {
    const span = (hi - lo) >>> 0;
    const hist = new Uint32Array(300), st = new Uint32Array(6), ow = new Uint32Array(9), ci = new Uint32Array(32);
    let matched = 0, openSum = 0, wonSum = 0, wonN = 0, lostN = 0, kth = 0;
    const top = [];
    for (const r of rows) {
      let f = 0;
      if (((r.value - lo) >>> 0) >= span) f |= 1;
      if (!((sm >>> r.stage) & 1)) f |= 2;
      if (!((om >>> r.owner) & 1)) f |= 4;
      if (!((cm >>> r.city) & 1)) f |= 8;
      if ((f & 14) === 0) hist[r.bin * 6 + r.stage]++;
      if ((f & 13) === 0) st[r.stage]++;
      if ((f & 11) === 0) ow[r.owner]++;
      if ((f & 7) === 0) ci[r.city]++;
      if (f === 0) {
        matched++;
        if (r.stage < 4) openSum += r.value;
        if (r.stage === 4) { wonSum += r.value; wonN++; }
        if (r.stage === 5) lostN++;
        if (r.value > kth || top.length < K) {
          let p = top.length;
          if (p < K) top.push(null); else p = K - 1;
          while (p > 0 && top[p - 1][0] < r.value) { top[p] = top[p - 1]; p--; }
          top[p] = [r.value, r.id];
          if (top.length === K) kth = top[K - 1][0];
        }
      }
    }
    return { hist, st, ow, ci, matched, openSum, wonSum, wonN, lostN, top };
  };

  // 1. Agreement: both JS versions give the Rust snapshot's numbers, with and without chart filters.
  const maskOf = (list) => (list.length ? list.reduce((a, i) => (a | (1 << i)) >>> 0, 0) : 0xFFFFFFFF);
  const cases = [
    [0, 0xFFFFFFFF, [], [], []],
    [120000, 260000, [], [], []],
    [0, 0xFFFFFFFF, [4], [], []],
    [200000, 330000, [0, 1], [3, 5], []],
    [310000, 500000, [], [], [0, 1, 28, 9]],
    [50000, 90000, [2, 3], [0], [5, 6, 7, 16, 17]],
    [499000, 500000, [], [], []],
  ];
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  let agree = true, checked = 0;
  const disagreements = [];
  for (const [lo, hi, sts, ows, cts] of cases) {
    vm.clear(5);
    vm.setBrush(lo, hi === 0xFFFFFFFF ? 500000 : hi);
    for (const i of sts) vm.toggle(0, i);
    for (const i of ows) vm.toggle(1, i);
    for (const i of cts) vm.toggle(2, i);
    const snap = vm.frame().snap;
    const jlo = hi === 0xFFFFFFFF ? 0 : lo, jhi = hi === 0xFFFFFFFF ? 0xFFFFFFFF : hi;
    for (const [label, fn] of [["typed", typed], ["objects", objects]]) {
      const r = fn(jlo, jhi, maskOf(sts), maskOf(ows), maskOf(cts));
      const ok = same(snap.hist, r.hist) && same(snap.stage, r.st) && same(snap.owner, r.ow) && same(snap.city, r.ci)
        && snap.matched === r.matched && snap.open_sum === r.openSum && snap.won_sum === r.wonSum && snap.won_n === r.wonN && snap.lost_n === r.lostN
        && same(snap.top.map((t) => t[6]), r.top.map((t) => t[0])) && same(snap.top.map((t) => t[0]), r.top.map((t) => t[1]));
      checked++;
      if (!ok) { agree = false; disagreements.push({ label, lo, hi, sts, ows, cts }); }
    }
  }
  vm.clear(5);

  // 2. Timing: STEPS brush positions, each timed on its own, after a warm-up. Each arm sees the same positions.
  const pos = (k) => { const lo = Math.round(((k * 7919) % 390000) / 1000) * 1000; return [lo, lo + 110000]; };
  const timeArm = (step) => {
    for (let k = 0; k < WARM; k++) step(...pos(k));
    const each = [];
    for (let k = 0; k < STEPS; k++) { const [lo, hi] = pos(k + 17); const t = performance.now(); step(lo, hi); each.push(performance.now() - t); }
    const t = performance.now();
    for (let k = 0; k < STEPS; k++) { const [lo, hi] = pos(k + 99); step(lo, hi); }
    return { each, batchMeanMs: (performance.now() - t) / STEPS };
  };
  const arms = {};
  arms.rust = timeArm((lo, hi) => { vm.setBrush(lo, hi); vm.x.vm_refresh(); });
  arms.typed = timeArm((lo, hi) => typed(lo, hi, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF));
  arms.objects = timeArm((lo, hi) => objects(lo, hi, 0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF));
  // The Rust arm again with a stage, an owner and three cities selected, which changes nothing about its work.
  vm.toggle(0, 4); vm.toggle(1, 2); vm.toggle(2, 0); vm.toggle(2, 1); vm.toggle(2, 28);
  arms.rustFiltered = timeArm((lo, hi) => { vm.setBrush(lo, hi); vm.x.vm_refresh(); });
  arms.typedFiltered = timeArm((lo, hi) => typed(lo, hi, maskOf([4]), maskOf([2]), maskOf([0, 1, 28])));
  vm.clear(5);

  // 3. The text search, which runs when the query changes and not on a brush step: Rust's one-buffer scan against
  //    the same algorithm in JS (indexOf over one joined string, a hit marks its row, resume at the next row).
  const text = new TextDecoder().decode(book.subarray(16 + 11 * n, 16 + 11 * n + textLen));
  const hay = new Array(n);
  { let at = 0; for (let i = 0; i < n; i++) { const end = text.indexOf("\u0002", at); hay[i] = (text.slice(at, end) + "\u0001" + meta.cities[city[i]].n).toLowerCase(); at = end + 1; } }
  // the book's text is "name\u0001company\u0002" per row; the haystack wants name\u0001company\u0001city, lowercased
  const big = hay.join("\u0002") + "\u0002";
  const starts = new Int32Array(n + 1);
  for (let i = 0, a = 0; i < n; i++) { starts[i] = a; a += hay[i].length + 1; }
  starts[n] = big.length;
  big.indexOf("\u0003");
  const jsScan = (q) => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const words = (n + 31) >>> 5;
    let all = null;
    for (const t of terms) {
      const bits = new Uint32Array(words);
      let from = 0, row = 0, p;
      while ((p = big.indexOf(t, from)) !== -1) { while (starts[row + 1] <= p) row++; bits[row >>> 5] |= 1 << (row & 31); from = starts[row + 1]; }
      if (all) for (let w = 0; w < words; w++) all[w] &= bits[w]; else all = bits;
    }
    let hits = 0;
    for (let i = 0; i < n; i++) if (!all || (all[i >>> 5] >>> (i & 31)) & 1) hits++;
    return hits;
  };
  const queries = ["oslo", "berg", "ada berg", "graniteworks", "zzz", "a"];
  const search = [];
  for (const q of queries) {
    const REPS = 20;
    // setQuery only marks the model dirty; the scan runs in vm_refresh. Setting a junk query first makes the next
    // setQuery(q) a real change, so each rep is one scan plus one counting pass.
    const rustRep = () => { vm.setQuery("\u0001"); vm.setQuery(q); vm.x.vm_refresh(); };
    for (let r = 0; r < 5; r++) { rustRep(); jsScan(q); }
    let t = performance.now();
    for (let r = 0; r < REPS; r++) rustRep();
    const rustScanPlusPassMs = (performance.now() - t) / REPS;
    const hits = vm.frame().snap.query_hits;
    t = performance.now();
    let jsHits = 0;
    for (let r = 0; r < REPS; r++) jsHits = jsScan(q);
    search.push({ q, hits, jsHits, rustScanPlusPassMs, jsScanMs: (performance.now() - t) / REPS });
  }
  vm.setQuery(""); vm.clear(5); vm.frame();
  return { agree, checked, disagreements, search, arms, rows: n, timerResolutionNote: "performance.now() steps of 0.1 ms in a page that is not cross-origin isolated" };
}

// ------------------------------------------------------------ main

(async () => {
  const server = await ensureServer();
  let browser;
  const out = { label: "crossfilter", date: new Date().toISOString(), url: BASE, serverStartedByBench: !!server, wasm: fileSizes() };
  try {
    browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
    out.chromium = browser.version();

    // ---------------------------------------------------- desktop
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    const consoleMessages = [], pageErrors = [], failed = [];
    const watch = (p) => {
      p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") consoleMessages.push(m.type() + ": " + m.text()); });
      p.on("pageerror", (e) => pageErrors.push(e.message));
      p.on("requestfailed", (r) => failed.push(r.url()));
      p.on("response", (r) => { if (r.status() >= 400) failed.push(r.status() + " " + r.url()); });
    };
    const page = await ctx.newPage();
    watch(page);

    await page.goto(BASE);
    await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    const ready = await page.evaluate(() => ({ ...window.__ready, firstFrameCost: undefined }));
    // Alive within 2 s of navigation: wait for 2 s of page time, then count what has happened.
    await page.waitForFunction(() => performance.now() > 2000);
    out.alive = await page.evaluate(() => {
      const fr = window.__frames, auto = fr.filter((f) => f.why === "autoplay");
      const first = auto[0] || null;
      const s = window.__snap();
      return {
        pageTimeMs: performance.now(),
        firstAutoplayFrameAtMs: first && first.at,
        autoplayUpdatesBy2s: auto.filter((f) => f.at < 2000).length,
        brushNow: s.brush,
        feedEditsBy2s: s.deltas,
        feedPulsesSeen: fr.filter((f) => f.why === "delta").length,
        autoplayButtonPressed: document.querySelector(".btn[data-keep]").getAttribute("aria-pressed"),
      };
    });
    out.timeToFirstFrameMs = ready.firstFrameMs;
    out.timeToFirstPaintMs = await page.evaluate(() => window.__ready.firstPaintMs || null);
    out.boot = { wasm: ready.wasm, wasmInstantiateMs: ready.wasmMs, serverGenerateAndSerializeMs: ready.serverMs, bookBytes: ready.bookBytes, bookGzipBytes: ready.bookGzip, vmLoadMs: ready.loadMs, rustHeapBytes: ready.heap, wasmMemoryBytes: ready.wasmMemory };

    // The feed ticks with nobody touching anything: autoplay off, two seconds, count edits.
    await page.evaluate(() => window.__autoplay(false));
    await page.evaluate(() => window.__brush(0, 500000));
    const e0 = await page.evaluate(() => window.__snap().deltas);
    const histo0 = await page.evaluate(() => window.__snap().hist.join(","));
    await page.waitForTimeout(2000);
    const e1 = await page.evaluate(() => window.__snap().deltas);
    out.feed = { editsIn2sWithNoInteraction: e1 - e0, histogramChangedByFeed: histo0 !== (await page.evaluate(() => window.__snap().hist.join(","))) };

    // Idle rAF cadence, for context: what the headless browser offers before the page does any work.
    out.rafIdleFps = await page.evaluate(() => new Promise((resolve) => {
      let n = 0, t0 = null;
      const f = (t) => { if (t0 === null) t0 = t; else n++; if (t - t0 >= 1000) resolve((n * 1000) / (t - t0)); else requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }));

    // The 3 s programmatic brush sweep: a 110k-wide window crossing the histogram twice, one update per frame. It
    // runs three times, because this machine is shared and a run can land on someone else's CPU burst; the middle
    // run by frame rate is the headline and all three are listed.
    const summarize = (sweep) => {
      const fr = sweep.frames;
      const span = fr[fr.length - 1].raf - fr[0].raf;
      return {
        durationMs: sweep.ms, updates: fr.length, fps: fr.length / (sweep.ms / 1000), fpsFromFrameSpacing: ((fr.length - 1) * 1000) / span,
        worstFrameGapMs: Math.max(...fr.slice(1).map((f, i) => f.raf - fr[i].raf)),
        viewModelMs: stats(fr.map((f) => f.vm)),
        snapshotBytes: stats(fr.map((f) => f.bytes)),
        crossingMs: stats(fr.map((f) => f.serialize + f.cross)),
        renderMs: stats(fr.map((f) => f.render)),
        updateTotalMs: stats(fr.map((f) => f.total)),
      };
    };
    const sweeps = [];
    out.loadAverageBefore = os.loadavg();
    for (let k = 0; k < 3; k++) {
      sweeps.push(summarize(await page.evaluate(() => window.__sweep(3000))));
      await page.waitForTimeout(400);
    }
    out.loadAverageAfter = os.loadavg();
    out.cpuCount = os.cpus().length;
    const byFps = [...sweeps].sort((a, b) => a.fps - b.fps);
    out.brushSweep = {
      ...byFps[1],
      note: "frames are rAF-driven; each runs setBrush, the counting pass, the JSON snapshot, JSON.parse and a synchronous Preact render with the histogram and both maps redrawn. The feed keeps delivering edits during the sweep.",
      allThreeSweeps: sweeps.map((w) => ({ fps: w.fps, worstFrameGapMs: w.worstFrameGapMs, viewModelMedianMs: w.viewModelMs.median, viewModelP95Ms: w.viewModelMs.p95, renderMedianMs: w.renderMs.median, renderP95Ms: w.renderMs.p95 })),
    };

    // The same step without rendering, and the same aggregation in plain JavaScript, on the same 91,054 rows. This
    // runs in its own page with the feed and autoplay off (?live=0&autoplay=0), so the ViewModel holds exactly the
    // rows a second copy of the server's book gives the JavaScript arms.
    await page.evaluate(() => window.__live(false));   // keep the first page quiet while the second is timed
    const cmpPage = await ctx.newPage();
    watch(cmpPage);
    await cmpPage.goto(BASE + "?live=0&autoplay=0");
    await cmpPage.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    const cmp = await cmpPage.evaluate(inPageComparison, { STEPS: 300, WARM: 80 });
    await cmpPage.close();
    const arm = (a) => ({ ...stats(a.each), batchMeanMs: a.batchMeanMs });
    out.javascriptComparison = {
      rows: cmp.rows,
      resultsAgree: cmp.agree, casesChecked: cmp.checked, disagreements: cmp.disagreements,
      stepsTimed: 300,
      rustWasm: arm(cmp.arms.rust),
      jsTypedArrays: arm(cmp.arms.typed),
      jsRowObjects: arm(cmp.arms.objects),
      rustWasmWithChartFilters: arm(cmp.arms.rustFiltered),
      jsTypedArraysWithChartFilters: arm(cmp.arms.typedFiltered),
      speedupMedianVsTypedArrays: cmp.arms.typed.each.length ? median(cmp.arms.typed.each) / median(cmp.arms.rust.each) : null,
      speedupBatchMeanVsTypedArrays: cmp.arms.typed.batchMeanMs / cmp.arms.rust.batchMeanMs,
      speedupBatchMeanVsRowObjects: cmp.arms.objects.batchMeanMs / cmp.arms.rust.batchMeanMs,
      textSearch: cmp.search,
      note: cmp.timerResolutionNote + "; batchMeanMs divides 300 steps by 300, so it is not limited by that resolution",
    };

    // ---------------------------------------------------- functional checks through the real UI
    await page.evaluate(() => window.__live(false));   // hold the feed still while the numbers are compared
    await page.evaluate(() => window.__brush(120000, 260000));
    const agreeBrush = await page.evaluate(() => {
      const s = window.__snap(), sum = (a) => a.reduce((x, y) => x + y, 0);
      const bins = []; for (let b = 0; b < 50; b++) bins.push(s.hist.slice(b * 6, b * 6 + 6).reduce((x, y) => x + y, 0));
      return { matched: s.matched, stage: sum(s.stage), owner: sum(s.owner), city: sum(s.city), histogram: sum(bins), histogramInsideBrush: sum(bins.slice(12, 26)) };
    });
    // click the "Won" bar: the stage bars keep their numbers, every other chart shrinks to the Won rows
    const before = await page.evaluate(() => window.__snap());
    await page.locator(".bars").nth(0).locator(".bar").nth(4).click();
    const afterStage = await page.evaluate(() => window.__snap());
    // click Oslo on the Europe map
    const box = await page.locator(".map.europe").boundingBox();
    const view = { lon0: -12, lon1: 30, lat0: 35.5, lat1: 71.5 };
    await page.mouse.click(box.x + ((10.75 - view.lon0) / (view.lon1 - view.lon0)) * box.width, box.y + ((view.lat1 - 59.91) / (view.lat1 - view.lat0)) * box.height);
    const afterCity = await page.evaluate(() => window.__snap());
    // type in the search box
    await page.fill("input[type=search]", "berg");
    const afterSearch = await page.evaluate(() => window.__snap());
    // clear it all through the chips
    await page.click(".chip.clear");
    const afterClear = await page.evaluate(() => window.__snap());
    out.checks = {
      brushedChartsAgree: agreeBrush,
      stageClick: {
        stageBarsUnchanged: JSON.stringify(before.stage) === JSON.stringify(afterStage.stage),
        selected: afterStage.sel.stage, matched: afterStage.matched, wonRowsInBrush: before.stage[4],
        histogramOnlyWon: afterStage.hist.filter((_, i) => i % 6 !== 4).every((x) => x === 0),
        ownerSum: afterStage.owner.reduce((a, b) => a + b, 0),
      },
      cityClick: { selected: afterCity.sel.city, matched: afterCity.matched, cityBarsStillShowEveryCity: afterCity.city.filter((x) => x > 0).length },
      search: { query: afterSearch.query, queryHits: afterSearch.query_hits, matched: afterSearch.matched, topRows: afterSearch.top.length },
      clearAll: { brush: afterClear.brush, sel: afterClear.sel, query: afterClear.query, matched: afterClear.matched },
    };
    // top rows of a text search really contain the text (name, company or city)
    out.checks.search.everyTopRowMatches = await page.evaluate(async () => {
      window.__vm.setQuery("graniteworks oslo"); const s = window.__vm.frame().snap; const meta = window.__meta;
      const ok = s.top.length > 0 && s.top.every((t) => { const h = (t[1] + " " + t[2] + " " + meta.cities[t[3]].n).toLowerCase(); return h.includes("graniteworks") && h.includes("oslo"); });
      window.__vm.setQuery(""); window.__vm.frame(); return ok;
    });

    // Desktop screenshot, mid-brush: a brush in the middle of the histogram, autoplay off, the feed still running.
    await page.evaluate(() => { document.querySelector("input[type=search]").value = ""; window.__clear(5); window.__live(true); window.__sweep(1200); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__brush(150000, 295000));
    await page.waitForTimeout(900);
    fs.mkdirSync(RESULTS, { recursive: true });
    await page.screenshot({ path: path.join(RESULTS, "desktop.png") });
    out.desktopScreenshot = { size: "1280x860", deviceScaleFactor: 1, brush: await page.evaluate(() => window.__snap().brush) };

    // Autoplay as a visitor sees it: reload, do nothing, sample the brush over a few seconds.
    const page2 = await ctx.newPage();
    watch(page2);
    await page2.goto(BASE);
    await page2.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    const brushes = [];
    for (let i = 0; i < 6; i++) { brushes.push(await page2.evaluate(() => window.__snap().brush)); await page2.waitForTimeout(500); }
    out.autoplaySamples = brushes;
    out.autoplayStopsOnTouch = await page2.evaluate(async () => {
      const c = document.querySelector(".histo canvas"), r = c.getBoundingClientRect();
      const ev = (type, x) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: "mouse", clientX: r.left + x, clientY: r.top + 100, buttons: 1, isPrimary: true }));
      ev("pointerdown", 0.3 * r.width);
      ev("pointermove", 0.55 * r.width);
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      ev("pointerup", 0.55 * r.width);
      return { autoplayPressed: document.querySelector(".btn[data-keep]").getAttribute("aria-pressed"), brush: window.__snap().brush };
    });
    await page2.close();

    out.consoleErrors = consoleMessages;
    out.pageErrors = pageErrors;
    out.failedRequests = failed;
    await ctx.close();

    // ---------------------------------------------------- phone
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const phone = await pctx.newPage();
    const phoneErrors = [];
    phone.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") phoneErrors.push(m.type() + ": " + m.text()); });
    phone.on("pageerror", (e) => phoneErrors.push(e.message));
    await phone.goto(BASE);
    await phone.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    await phone.waitForTimeout(1500);
    // brush with a real touch: CDP touch events become touch pointer events on the canvas
    const cdp = await pctx.newCDPSession(phone);
    const hb = await phone.locator(".histo canvas").boundingBox();
    const ty = hb.y + hb.height * 0.5;
    const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: ty, id: 1 }] });
    const playing = await phone.evaluate(() => document.querySelector(".btn[data-keep]").getAttribute("aria-pressed"));
    // a tap on the histogram takes over from autoplay
    await touch("touchStart", hb.x + hb.width * 0.5);
    await touch("touchEnd", 0);
    await phone.waitForTimeout(150);
    const stoppedByTap = await phone.evaluate(() => document.querySelector(".btn[data-keep]").getAttribute("aria-pressed"));
    await phone.evaluate(() => window.__brush(0, 500000));
    await phone.waitForTimeout(100);
    // then a drag from 25% to 65% of the chart width makes a brush
    await touch("touchStart", hb.x + hb.width * 0.25);
    for (let i = 1; i <= 12; i++) { await touch("touchMove", hb.x + hb.width * (0.25 + (0.4 * i) / 12)); await sleep(16); }
    await phone.waitForTimeout(60);
    const mid = await phone.evaluate(() => window.__snap().brush);
    await touch("touchEnd", 0);
    await phone.waitForTimeout(200);
    const touchResult = await phone.evaluate(() => ({ brush: window.__snap().brush }));
    // drag the right handle 48 px further right with a second gesture
    const xr = hb.x + 14 + (touchResult.brush[1] / 500000) * (hb.width - 28);
    await touch("touchStart", xr);
    for (let i = 1; i <= 8; i++) { await touch("touchMove", xr + 6 * i); await sleep(16); }
    await phone.waitForTimeout(60);
    await touch("touchEnd", 0);
    await phone.waitForTimeout(150);
    const afterHandle = await phone.evaluate(() => window.__snap().brush);
    // tap a stage bar
    await phone.locator(".bars").nth(0).locator(".bar").nth(3).scrollIntoViewIfNeeded();
    await phone.locator(".bars").nth(0).locator(".bar").nth(3).tap();
    const tapped = await phone.evaluate(() => window.__snap().sel.stage);
    await phone.evaluate(() => { window.scrollTo(0, 0); window.__clear(0); });
    await phone.waitForTimeout(300);
    await phone.screenshot({ path: path.join(RESULTS, "phone.png") });
    out.phone = {
      viewport: "390x844", deviceScaleFactor: 1,
      autoplayWasPlaying: playing === "true", autoplayStoppedByATap: stoppedByTap === "false",
      touchBrush: { whileDragging: mid, afterRelease: touchResult.brush, afterDraggingRightHandle: afterHandle, rightEdgeMovedByValue: afterHandle[1] - touchResult.brush[1] },
      tapStageBarSelected: tapped,
      horizontalOverflow: await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      pageHeightPx: await phone.evaluate(() => document.documentElement.scrollHeight),
      consoleErrors: phoneErrors,
    };
    await pctx.close();
  } finally {
    if (browser) await browser.close();
    if (server) { try { process.kill(server.pid); } catch (e) {} }
  }
  const final = walk(out);
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, "bench.json"), JSON.stringify(final, null, 1) + "\n");
  console.log("wrote results/bench.json, results/desktop.png, results/phone.png");
})().catch((e) => { console.error(e); process.exit(1); });
