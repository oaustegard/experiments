// Measures the page in headless Chromium and writes results/<label>.json.
//   node bench/measure.cjs <label> [baseUrl]
// Serve the repo root first (python3 -m http.server 8765 --bind 127.0.0.1 from oaustegard/experiments), so the
// page's ../../gpu-bridge/web/relay.js resolves. Needs Playwright (require('playwright')).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const label = process.argv[2] || "run";
const base = process.argv[3] || "http://127.0.0.1:8765/wasm-viewmodel-preact/web/";
const wasm = process.argv[4] || "";   // vm.wasm or vm-simd.wasm; empty lets the page choose
const url = wasm ? `${base}?wasm=${wasm}` : base;
const QUERIES = ["a", "an", "ann", "anna", "oslo", "berg", "graniteworks", "ada berg", "zzz", ""];
const REPS = 25;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

(async () => {
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] });
  const out = { label, url, chromium: browser.version(), date: new Date().toISOString() };

  // ------------------------------------------------ desktop page
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  out.boot = await page.evaluate(() => window.__ready);

  // Query cost in WASM vs the same filter in JS, in the same page, over the same rows.
  out.queries = await page.evaluate(async ({ QUERIES, REPS }) => {
    const vm = window.__vm;
    // Build a JS copy of the book for the baseline, and weigh it on the JS heap.
    const { loadModule } = await import("./vm.js");
    const m2 = await loadModule();
    m2.x.srv_init(20261219, 0, 91054);   // same seed and size as the page's defaults
    // Weigh the JS copy with the JSON text already dropped, the way the VM's figure excludes the freed book.
    gc(); const h0 = performance.memory.usedJSHeapSize;
    let text = m2.out(m2.x.srv_book());
    const wire = JSON.parse(text);
    text = null;
    const rows = wire.map(([id, name, company, city, owner, stage, value, version]) => ({ id, name, company, city, owner, stage, value, version }));
    wire.length = 0;
    const hay = rows.map((r) => `${r.name}\u0001${r.company}\u0001${r.city}`.toLowerCase());
    const byValue = rows.map((r) => r.id).sort((x, y) => rows[y].value - rows[x].value || x - y);
    gc(); const h1 = performance.memory.usedJSHeapSize;   // rows, per-row haystacks and one sort order
    // The one-buffer layout in JS too: every haystack in one string, \u0002 between rows, with start offsets.
    const big = hay.join("\u0002") + "\u0002";
    big.indexOf("\u0003");   // flatten the rope now, so it is weighed and not flattened inside a timed loop
    const starts = new Int32Array(hay.length + 1);
    for (let i = 0, at = 0; i < hay.length; i++) { starts[i] = at; at += hay[i].length + 1; }
    starts[hay.length] = big.length;
    gc(); const h2 = performance.memory.usedJSHeapSize;
    window.__keep = { rows, hay, byValue, big, starts };
    const jsQuery = (q, stage) => {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      const counts = [0, 0, 0, 0, 0, 0]; const matched = []; let qm = 0;
      for (const i of byValue) {
        const h = hay[i];
        let ok = true;
        for (const t of terms) if (!h.includes(t)) { ok = false; break; }
        if (ok) { qm++; const s = rows[i].stage; counts[s]++; if (stage < 0 || s === stage) matched.push(i); }
      }
      return { qm, counts, matched };
    };
    // The same algorithm as the VM's strategy 2, in JS: indexOf over the one string, mark the row, jump to the next.
    const jsScan = (q, stage) => {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      const n = rows.length, words = (n + 31) >>> 5;
      let all = null;
      for (const t of terms) {
        const bits = new Uint32Array(words);
        let from = 0, row = 0, p;
        while ((p = big.indexOf(t, from)) !== -1) {
          while (starts[row + 1] <= p) row++;
          bits[row >>> 5] |= 1 << (row & 31);
          from = starts[row + 1];
        }
        if (all) for (let w = 0; w < words; w++) all[w] &= bits[w]; else all = bits;
      }
      const counts = [0, 0, 0, 0, 0, 0]; const matched = []; let qm = 0;
      for (const i of byValue) {
        if (all && !((all[i >>> 5] >>> (i & 31)) & 1)) continue;
        qm++; const s = rows[i].stage; counts[s]++; if (stage < 0 || s === stage) matched.push(i);
      }
      return { qm, counts, matched };
    };
    // Three passes over every query; each pass times REPS runs of each arm. JIT and caches are warmed by a first,
    // untimed pass. The result per arm is the median of the three pass means.
    const STRATS = [[0, "contains"], [1, "finder"], [2, "scan"]];
    const timeWasm = (q, k) => { vm.setStrategy(k); const t = performance.now(); for (let r = 0; r < REPS; r++) { vm.setQuery(q); vm.x.vm_refresh(); } return (performance.now() - t) / REPS; };
    const timeJs = (q) => { const t = performance.now(); for (let r = 0; r < REPS; r++) jsQuery(q, -1); return (performance.now() - t) / REPS; };
    const timeJsScan = (q) => { const t = performance.now(); for (let r = 0; r < REPS; r++) jsScan(q, -1); return (performance.now() - t) / REPS; };
    vm.setStage(-1); vm.setSort(0);
    for (const q of QUERIES) { for (const [k] of STRATS) timeWasm(q, k); timeJs(q); timeJsScan(q); }
    const passes = [];
    for (let pass = 0; pass < 3; pass++) {
      const one = {};
      for (const q of QUERIES) {
        one[q] = { js: timeJs(q), jsScan: timeJsScan(q) };
        for (const [k, name] of STRATS) one[q][name] = timeWasm(q, k);
      }
      passes.push(one);
    }
    const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
    const res = [];
    for (const q of QUERIES) {
      const wasmMs = Object.fromEntries(STRATS.map(([, name]) => [name, med(passes.map((p) => p[q][name]))]));
      const jsMs = med(passes.map((p) => p[q].js));
      const jsScanMs = med(passes.map((p) => p[q].jsScan));
      vm.setStrategy(2); vm.setQuery(q); vm.x.vm_refresh();
      let t = performance.now(), snapBytes = 0, wasmCount = 0;
      for (let r = 0; r < REPS; r++) { const f = vm.frame(); snapBytes = f.cost.bytes; wasmCount = f.snap.query_matched; }
      const snapshotMs = (performance.now() - t) / REPS;   // snapshot + decode + parse, query already current
      res.push({ q, matched: wasmCount, jsMatched: jsQuery(q, -1).qm, jsScanMatched: jsScan(q, -1).qm, wasmMs, jsMs, jsScanMs, snapshotMs, snapBytes });
    }
    vm.setQuery(""); window.__update("reset");
    return { rows: res, jsHeapBytes: h1 - h0, jsHeapWithBufferBytes: h2 - h0, wasmMemoryBytes: vm.memoryBytes(), rustHeap: vm.heapBytes(), rustParts: vm.weigh() };
  }, { QUERIES, REPS });

  // End to end: type a query one key at a time, as a person would.
  await page.evaluate(() => { window.__frames.length = 0; });
  await page.click("input[type=search]");
  await page.keyboard.type("graniteworks oslo", { delay: 40 });
  await page.waitForTimeout(100);
  const typed = await page.evaluate(() => window.__frames.filter((f) => f.why === "query"));
  out.typing = { keys: typed.length, medianTotalMs: median(typed.map((f) => f.total)), maxTotalMs: Math.max(...typed.map((f) => f.total)),
    medianRenderMs: median(typed.map((f) => f.render)), medianQueryMs: median(typed.map((f) => f.query)) };
  await page.fill("input[type=search]", "");
  await page.waitForTimeout(50);

  // Scrolling the full list.
  await page.evaluate(() => { window.__frames.length = 0; });
  for (let i = 0; i < 60; i++) { await page.evaluate((y) => { document.querySelector(".list").scrollTop = y; }, i * 997); await page.waitForTimeout(16); }
  const scrolls = await page.evaluate(() => window.__frames.filter((f) => f.why === "scroll"));
  out.scroll = { updates: scrolls.length, medianTotalMs: median(scrolls.map((f) => f.total)), maxTotalMs: Math.max(...scrolls.map((f) => f.total)),
    medianSnapshotBytes: median(scrolls.map((f) => f.bytes)) };
  await page.evaluate(() => { document.querySelector(".list").scrollTop = 0; });

  // A command at 0 ms latency: select accounts until one offers an enabled action, then click it.
  await page.selectOption("select >> nth=2", "0");
  const commands = [];
  for (let k = 0; k < 12; k++) {
    const id = await page.evaluate((k) => {
      const vm = window.__vm;
      for (let id = 50 * k; id < 50 * k + 50; id++) {
        vm.select(id); const f = vm.frame();
        if (f.snap.selected.offers.some((o) => o.state === "enabled")) { window.__update("select"); return id; }
      }
      return null;
    }, k);
    if (id == null) continue;
    await page.evaluate(() => { window.__roundtrips.length = 0; });
    await page.click(".offer button.enabled >> nth=0");
    await page.waitForFunction(() => window.__roundtrips.length > 0, null, { timeout: 5000 });
    commands.push(await page.evaluate(() => window.__roundtrips[0]));
  }
  out.commands = { n: commands.length, kinds: commands.map((c) => c.kind), medianRoundTripMs: median(commands.map((c) => c.ms)) };

  // The stale race: at 600 ms latency, someone else edits the account, then we click before hearing about it.
  await page.selectOption("select >> nth=1", "m");
  await page.selectOption("select >> nth=2", "600");
  const raceId = await page.evaluate(() => {
    const vm = window.__vm;
    for (let id = 2000; id < 3000; id++) { vm.select(id); const f = vm.frame(); if (f.snap.selected.offers.some((o) => o.state === "enabled" && o.action !== "claim")) { window.__update("select"); return id; } }
    return null;
  });
  await page.click(".ghost");
  await page.waitForTimeout(20);
  const beforeLabel = await page.textContent(".offer button.enabled >> nth=0");
  await page.click(".offer button.enabled >> nth=0");
  const pendingShown = await page.evaluate(() => [...document.querySelectorAll(".offer button")].every((b) => b.disabled));
  await page.waitForSelector(".intents li.refused, .intents li.confirmed", { timeout: 5000 });
  out.race = { id: raceId, clicked: beforeLabel, buttonsDisabledWhileSending: pendingShown,
    outcome: await page.textContent(".intents li"),
    modelMatchesServer: await page.evaluate(() => document.querySelector(".detail dd:last-of-type").textContent) };

  // Other users editing: deltas arriving every 700 ms for 5 s.
  await page.selectOption("select >> nth=2", "150");
  await page.evaluate(() => { window.__frames.length = 0; });
  await page.check(".check input");
  await page.waitForTimeout(5000);
  await page.uncheck(".check input");
  const deltas = await page.evaluate(() => window.__frames.filter((f) => f.why === "delta"));
  out.deltas = { n: deltas.length, medianTotalMs: median(deltas.map((f) => f.total)), medianQueryMs: median(deltas.map((f) => f.query)) };

  await page.screenshot({ path: path.join(__dirname, "..", "results", `${label}-desktop.png`) });
  out.errors = errors;
  await page.close();

  // ------------------------------------------------ phone-sized page
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.goto(url);
  await phone.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await phone.fill("input[type=search]", "berg");
  await phone.tap(".row >> nth=1");
  await phone.waitForTimeout(200);
  await phone.screenshot({ path: path.join(__dirname, "..", "results", `${label}-phone.png`) });
  await phone.close();

  await browser.close();
  const dir = path.join(__dirname, "..", "results");
  fs.mkdirSync(dir, { recursive: true });
  // Round the noise off before writing.
  const walk = (v) => (typeof v === "number" ? round(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  fs.writeFileSync(path.join(dir, `${label}.json`), JSON.stringify(walk(out), null, 1) + "\n");
  console.log(JSON.stringify(walk(out), null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
