// Measures the seat drop in headless Chromium and writes results/bench.json, results/desktop.png and results/phone.png.
//   NODE_PATH=$(npm root -g) node bench/measure.cjs [baseUrl]
// It serves oaustegard/experiments itself (python3 -m http.server 8781 on 127.0.0.1, so the page's
// ../../../gpu-bridge/web/relay.js resolves) unless something already answers there, and stops the server it started
// by PID when it is done. Needs Playwright (require('playwright')).
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const http = require("http");
const zlib = require("zlib");
const fs = require("fs");
const path = require("path");

const PORT = 8781;
const ROOT = path.resolve(__dirname, "..", "..", "..");
const SEATS = path.resolve(__dirname, "..");
const BASE = process.argv[2] || `http://127.0.0.1:${PORT}/wasm-viewmodel-preact/seats/web/`;
const RES = path.join(SEATS, "results");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const median = (xs) => { const s = sorted(xs); return s.length ? s[s.length >> 1] : null; };
const pct = (xs, p) => { const s = sorted(xs); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))] : null; };
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

function up(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => { req.destroy(); resolve(false); });
  });
}

async function startServer() {
  if (await up(BASE + "index.html")) return null;
  const child = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { if (await up(BASE + "index.html")) return child; await sleep(100); }
  child.kill();
  throw new Error("could not start the static server on " + PORT);
}

const soldPct = (page) => page.evaluate(() => { if (!window.__serverStats) return 0; const s = JSON.parse(window.__serverStats); return s.sold * 100 / s.n; });

(async () => {
  const server = await startServer();
  const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
  const out = { label: "seats", url: BASE, chromium: browser.version(), date: new Date().toISOString() };
  const errors = [];
  const watch = (page, tag) => {
    page.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${tag}: ${m.text()}`); });
    page.on("requestfailed", (r) => errors.push(`${tag}: request failed ${r.url()}`));
    page.on("response", (r) => { if (r.status() >= 400) errors.push(`${tag}: ${r.status()} ${r.url()}`); });
  };

  try {
    // ------------------------------------------------ desktop page
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    watch(page, "desktop");
    await page.goto(BASE);
    await page.waitForFunction(() => window.__ready && window.__ready.firstFrameMs, null, { timeout: 60000 });
    const ready = await page.evaluate(() => window.__ready);
    out.seats = ready.n;
    const wasm = fs.readFileSync(path.join(SEATS, "web", "vm.wasm"));
    out.wasm_bytes = wasm.length;
    out.wasm_gzip_bytes = zlib.gzipSync(wasm, { level: 9 }).length;
    out.time_to_first_frame_ms = ready.firstFrameMs;
    out.wasm_instantiate_ms = ready.wasmMs;

    // Alive with no interaction: what the crowd has done 2 s after the first frame.
    const t0 = Date.now();
    await page.waitForFunction(() => window.__serverStats, null, { timeout: 10000 });
    await sleep(Math.max(0, 2000 - (Date.now() - t0)));
    out.alive_2s_after_first_frame = await page.evaluate(() => { const s = JSON.parse(window.__serverStats); return { sale_clock_ms: s.now, sold: s.sold, held: s.held, buyers_active: s.active }; });

    // Presale refusal, straight from the Rust rule: a 300s seat before 20:00.
    out.presale_offer = await page.evaluate(() => {
      const a = window.__app, v = a.vm.views();
      for (let i = v.tier.length - 1; i >= 0; i--) if (v.tier[i] === 3 && (v.state[i] & 3) === 0) { const s = a.vm.inspect(i); return { seat: s.label, offer: s.offers[0].label, state: s.offers[0].state, reason: s.offers[0].reason }; }
      return null;
    });

    // Filter keystrokes: typed into the section box, one update each. Bots keep buying the whole time.
    await page.evaluate(() => { window.__frames.length = 0; });
    await page.focus("#section");
    const litAfter = {};
    for (let pass = 0; pass < 3; pass++) {
      for (const text of ["floor", "200s", "214", "100s floor", "3xx", "zzz"]) {
        for (const ch of text) await page.keyboard.type(ch, { delay: 35 });
        litAfter[text] = await page.evaluate(() => window.__app.snap().filter.lit);
        await page.keyboard.press("Control+A");
        await page.keyboard.press("Delete");
        await sleep(60);
      }
    }
    const lit_all = await page.evaluate(() => window.__app.snap().filter.lit);
    const ks = await page.evaluate(() => window.__frames.filter((f) => f.why === "filter"));
    out.filter_keystrokes = {
      n: ks.length,
      viewmodel_ms_median: median(ks.map((f) => f.vm)), viewmodel_ms_p95: pct(ks.map((f) => f.vm), 0.95), viewmodel_ms_max: Math.max(...ks.map((f) => f.vm)),
      rust_refresh_ms_median: median(ks.map((f) => f.refresh)), rust_refresh_ms_p95: pct(ks.map((f) => f.refresh), 0.95),
      snapshot_bytes_median: median(ks.map((f) => f.bytes)),
      preact_render_ms_median: median(ks.map((f) => f.render)), preact_render_ms_p95: pct(ks.map((f) => f.render), 0.95),
      lit_after_typing: litAfter, lit_with_no_filter: lit_all,
      what: "ViewModel ms = vm_refresh (recompute the state byte of every seat) + vm_snapshot (serde_json in Rust) + decode + JSON.parse, per input event",
    };

    // Canvas render: one frame of the map, with the crowd still buying.
    await sleep(2500);
    const frames = await page.evaluate(() => window.__app.map.frames.slice(-150));
    out.canvas_render_ms_median = median(frames);
    out.canvas_render_ms_p95 = pct(frames, 0.95);
    out.canvas_fps_median = await page.evaluate(() => window.__fps);
    out.canvas_what = "bg + seats (pixel blocks into one Uint32Array) + glow + overlay, per requestAnimationFrame, measured inside map.frame()";
    const bot = await page.evaluate(() => { const r = window.__refresh; return r.slice(-100); });
    out.vm_refresh_for_bot_deltas_ms_median = median(bot);

    // Every refusal the rule can give, seen live: the offer for a spread of seats mid-sale.
    out.offer_reasons_seen = await page.evaluate(() => {
      const a = window.__app, n = a.vm.n, seen = new Map();
      for (let i = 0; i < n; i += 5) { const s = a.vm.inspect(i); const o = s.offers[0]; if (o.reason) seen.set(o.reason.replace(/\d+ together/, "N together").replace(/only \d+/, "only k"), (seen.get(o.reason) || 0) + 1); }
      return [...seen.keys()].sort();
    });

    // A take and a buy the worker confirms, at the default 140 ms latency.
    await page.evaluate(() => { window.__roundtrips.length = 0; });
    const pickSeat = (from) => page.evaluate((from) => {
      const a = window.__app, v = a.vm.views();
      for (let i = from; i < v.state.length; i++) if ((v.state[i] & 4) && !(v.state[i] & 3) && !(v.state[i] & 8)) { const s = a.vm.inspect(i); if (s.offers[0].state === "enabled") { a.selectSeat(i); return i; } }
      return -1;
    }, from);
    let seat = await pickSeat(2000);
    await page.waitForSelector(".offer button.act.take:not([disabled])");
    await page.click(".offer button.act.take");
    await page.waitForSelector(".offer button.act.buy:not([disabled])", { timeout: 5000 });
    await page.click(".offer button.act.buy");
    await page.waitForFunction(() => window.__roundtrips.length >= 2, null, { timeout: 5000 });
    out.confirmed = await page.evaluate(() => window.__roundtrips.map((r) => ({ action: r.action, kind: r.kind, round_trip_ms: r.ms })));
    out.cart_after = await page.evaluate(() => { const c = window.__app.snap().cart; return { bought: c.bought.map((b) => b.label), owned: c.owned }; });

    // Two seats are bought, so asking for 4 together hits the limit: the reason comes from the same rule.
    const limitReason = await page.evaluate(() => {
      const a = window.__app;
      a.setFilter(() => a.vm.setN(4));
      let r = null;
      for (let i = 3000; i < a.vm.n && !r; i += 3) { const o = a.vm.inspect(i).offers[0]; if (o.reason && o.reason.startsWith("Limit")) r = o.reason; }
      a.setFilter(() => a.vm.setN(2));
      return r;
    });
    out.offer_reasons_seen = [...new Set([...out.offer_reasons_seen, limitReason].filter(Boolean))].sort();

    // The race: at 600 ms latency a bot grabs the seat the page still shows as free, then the user clicks.
    await page.evaluate(() => window.__app.setLatency(600));
    let refused = null;
    for (let attempt = 0; attempt < 6 && !refused; attempt++) {
      const before = await page.evaluate(() => window.__refusals.length);
      seat = await pickSeat(25000 + attempt * 500);
      if (seat < 0) continue;
      await page.waitForSelector(".offer button.act.take:not([disabled])");
      await page.click(".seatcard .ghost");
      await page.click(".offer button.act.take");
      try { await page.waitForFunction((b) => window.__refusals.length > b, before, { timeout: 4000 }); } catch (e) { continue; }
      refused = await page.evaluate(() => window.__refusals[window.__refusals.length - 1]);
    }
    out.refusal = refused ? { text: refused.text, version_stale: refused.stale, how: "a bot took the seat while the click was in flight (600 ms latency); the page's rule had offered it" } : null;
    out.refusals_all = await page.evaluate(() => window.__refusals.map((r) => r.text));

    // The picture: wait for mid-sale, keep the refusal on screen.
    const waitSold = async (p, target, limit) => { const t = Date.now(); while (Date.now() - t < limit && (await soldPct(p)) < target) await sleep(500); };
    await waitSold(page, 28, 40000);
    await page.evaluate(() => window.__app.setLatency(140));
    await page.evaluate(() => window.__app.setLatency(600));
    seat = await pickSeat(30000);
    await page.waitForSelector(".offer button.act.take:not([disabled])");
    await page.click(".seatcard .ghost");
    await page.click(".offer button.act.take");
    await page.waitForFunction(() => window.__refusals.length >= 2, null, { timeout: 5000 }).catch(() => {});
    await sleep(350);
    out.sold_pct_in_desktop_screenshot = await soldPct(page);
    await page.screenshot({ path: path.join(RES, "desktop.png") });
    out.desktop_fps_at_screenshot = await page.evaluate(() => window.__fps);

    // Bot commits per second the worker sustained live, from the server's own per-tick counters (a commit is a
    // hold, a purchase or a release the rule allowed); then the ceiling from a second worker that runs bot
    // attempts back to back with no clock between them.
    const hist = await page.evaluate(() => window.__statsHist);
    let peak = 0;
    for (let i = 0, j = 0; i < hist.length; i++) { while (hist[i][0] - hist[j][0] > 1000) j++; if (hist[i][0] - hist[j][0] > 800) peak = Math.max(peak, (hist[i][1] - hist[j][1]) * 1000 / (hist[i][0] - hist[j][0])); }
    const last = hist[hist.length - 1];
    const stats = await page.evaluate(() => JSON.parse(window.__serverStats));
    out.bot_commits = {
      live_mean_per_s: (last[1] - hist[0][1]) * 1000 / (last[0] - hist[0][0]),
      live_peak_per_s_1s_window: peak,
      live_window_sale_clock_s: [round(hist[0][0] / 1000, 1), round(last[0] / 1000, 1)],
      commits_total: last[1],
      refused_by_the_rule_total: stats.refused,
    };
    const stress = await page.evaluate(() => window.__app.stress(150000));
    out.bot_commits.ceiling_per_s = stress.landed / (stress.ms / 1000);
    out.bot_commits.ceiling_run = { attempts: stress.attempts, landed: stress.landed, ms: stress.ms };
    await page.close();

    // ------------------------------------------------ phone
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const ph = await ctx.newPage();
    watch(ph, "phone");
    await ph.goto(BASE + "?pace=2");
    await ph.waitForFunction(() => window.__ready && window.__ready.firstFrameMs, null, { timeout: 60000 });
    const pr = await ph.evaluate(() => window.__ready);
    await waitSold(ph, 30, 60000);
    const id = await ph.evaluate(() => {
      const a = window.__app, v = a.vm.views();
      for (let i = 30000; i < v.state.length; i++) if ((v.state[i] & 4) && !(v.state[i] & 3) && !(v.state[i] & 8)) { const s = a.vm.inspect(i); if (s.offers[0].state === "enabled") return i; }
      return -1;
    });
    const pos = await ph.evaluate((id) => window.__app.map.project(id), id);
    await ph.touchscreen.tap(pos.x, pos.y);
    await ph.waitForSelector(".side.has-sel .offer button.act.take");
    await sleep(900);
    out.phone = {
      viewport: "390x844 @1x, touch",
      first_frame_ms: pr.firstFrameMs,
      sold_pct_in_screenshot: await soldPct(ph),
      tapped_seat_card: (await ph.evaluate(() => document.querySelector(".seatcard").innerText)).split("\n").filter(Boolean),
      map_zoom_after_tap: await ph.evaluate(() => window.__app.map.scale),
      fps: await ph.evaluate(() => window.__fps),
      note: "this page ran with ?pace=2 so the sale reached 30% in about half the time",
    };
    await ph.screenshot({ path: path.join(RES, "phone.png") });
    await ctx.close();
  } finally {
    out.console_errors = errors;
    await browser.close();
    if (server) server.kill();
  }
  fs.mkdirSync(RES, { recursive: true });
  const walk = (v) => (typeof v === "number" ? round(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  fs.writeFileSync(path.join(RES, "bench.json"), JSON.stringify(walk(out), null, 1) + "\n");
  console.log("wrote", path.join(RES, "bench.json"));
  if (errors.length) { console.error("console errors:", errors); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exit(1); });
