// Measures the kanban page in headless Chromium and writes results/bench.json and the two screenshots.
//   NODE_PATH=$(npm root -g) node bench/measure.cjs
// It serves the repo root itself (python3 -m http.server 8783 --bind 127.0.0.1) when nothing answers on that port,
// so the page's ../../../gpu-bridge/web/relay.js resolves, and stops that server by PID when it is done.
// Needs Playwright (require('playwright')) and a Chromium it can launch.
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const zlib = require("zlib");

const PORT = 8783;
const ROOT = path.resolve(__dirname, "..", "..", "..");          // the experiments checkout
const KANBAN = path.resolve(__dirname, "..");
const URL_ = `http://127.0.0.1:${PORT}/wasm-viewmodel-preact/kanban/web/`;
const RESULTS = path.join(KANBAN, "results");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const mean = (xs) => { const s = xs.filter((x) => x != null); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; };
const round = (x, d = 3) => (typeof x === "number" && isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);

function reachable() {
  return new Promise((resolve) => {
    const req = http.get(URL_ + "index.html", (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => { req.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await reachable()) return null;
  const child = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { if (await reachable()) return child; await sleep(100); }
  child.kill();
  throw new Error("the local web server did not come up on port " + PORT);
}

// Console errors, page errors and failed requests of one page, for the "no console errors" check.
const requested = new Set();
function watch(page, label, sink) {
  page.on("request", (r) => requested.add(new URL(r.url()).host));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") sink.push(`${label} console.${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => sink.push(`${label} pageerror: ${e.message}`));
  page.on("requestfailed", (r) => sink.push(`${label} requestfailed: ${r.url()}`));
  page.on("response", (r) => { if (r.status() >= 400) sink.push(`${label} http ${r.status()}: ${r.url()}`); });
}

const setSpeed = (page, label) => page.click(`.seg button:has-text("${label}")`);
async function pause(page) { await page.click(".seg button:first-child"); await sleep(1300); }
async function resume(page) { await page.click('.seg button:has-text("1×")'); }

async function centerOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error("no box for " + selector);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
}

// The ids of the cards currently shown in a column, from the page's last snapshot.
const idsIn = (page, col) => page.evaluate((c) => window.__snap().cols[c].cards.map((x) => ({ id: x.id, progress: x.progress, claimer: x.claimer })), col);

(async () => {
  fs.mkdirSync(RESULTS, { recursive: true });
  const server = await ensureServer();
  const browser = await chromium.launch();
  const errors = [];
  const out = { page: "wasm-viewmodel-preact/kanban", chromium: browser.version(), date: new Date().toISOString(), cpus: os.cpus().length };
  try {
    // ------------------------------------------------ desktop: load, steady state
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    watch(page, "desktop", errors);
    await page.goto(URL_);
    await page.waitForFunction(() => window.__ready && window.__ready.firstFrameMs, null, { timeout: 30000 });
    const ready = await page.evaluate(() => window.__ready);
    out.cards = ready.cards;
    out.agents = ready.agents;
    out.columns = ready.columns;
    const wasm = fs.readFileSync(path.join(KANBAN, "web", "vm.wasm"));
    out.wasmBytes = wasm.length;
    out.wasmGzipBytes = zlib.gzipSync(wasm, { level: 9 }).length;
    out.bookBytes = ready.bookBytes;
    out.bookGzipBytes = ready.bookGzip;
    out.timeToFirstFrameMs = ready.firstFrameMs;
    out.timeToRenderedMs = ready.renderedMs;
    out.serverBootMs = ready.serverMs;

    // How soon is it alive? The first bot move that reached the page, from navigation start.
    await page.waitForFunction(() => window.__firstBot, null, { timeout: 10000 });
    out.firstBotMoveMs = await page.evaluate(() => window.__firstBot);

    await sleep(1500);
    const k0 = await page.evaluate(() => ({ c: { ...window.__counters }, t: performance.now(), n: window.__frames.length }));
    await sleep(12000);
    const k1 = await page.evaluate(() => ({ c: { ...window.__counters }, t: performance.now(), n: window.__frames.length }));
    const dt = (k1.t - k0.t) / 1000;
    out.steady = {
      seconds: round(dt, 1),
      botCommandsPerSecond: round((k1.c.bot - k0.c.bot) / dt, 2),
      botColumnMovesPerSecond: round((k1.c.moves - k0.c.moves) / dt, 2),
      updatesPerSecond: round((k1.n - k0.n) / dt, 2),
    };
    out.botMovesPerSecond = out.steady.botColumnMovesPerSecond;
    const frames = await page.evaluate((t0) => window.__frames.filter((f) => f.at >= t0 && f.why === "bot"), k0.t);
    out.updates = {
      n: frames.length,
      viewModelMsMedian: median(frames.map((f) => f.vm)),
      viewModelMsMean: mean(frames.map((f) => f.vm)),
      crossingMsMedian: median(frames.map((f) => f.cross)),
      crossingMsMean: mean(frames.map((f) => f.cross)),
      renderMsMedian: median(frames.map((f) => f.render)),
      renderMsMean: mean(frames.map((f) => f.render)),
      totalMsMedian: median(frames.map((f) => f.total)),
      totalMsP95: frames.map((f) => f.total).sort((a, b) => a - b)[Math.floor(frames.length * 0.95)] ?? null,
      snapshotBytesMedian: median(frames.map((f) => f.bytes)),
      note: "performance.now() in Chromium is coarsened to 0.1 ms with jitter, so a median of per-update values below 0.1 ms is a quantisation artefact; the means and the amortised numbers below are the reliable ones",
    };

    // The ViewModel's own cost, amortised over many calls so the timer's resolution does not matter.
    out.amortised = await page.evaluate(() => {
      const vm = window.__vm;
      const per = (f, n) => { const t = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - t) / n; };
      const snap = [], offers = [];
      for (let b = 0; b < 25; b++) snap.push(per(() => vm.frame(), 200));
      const id = window.__snap().cols[2].cards[0].id;
      vm.pick(id);
      for (let b = 0; b < 25; b++) offers.push(per(() => vm.offers(), 200));
      vm.cancel();
      const med = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
      return { snapshotCallMsMedian: med(snap), offersCallMsMedian: med(offers) };
    });
    out.offersForDragMsMedian = out.amortised.offersCallMsMedian;

    // ------------------------------------------------ a real drag, with the agents paused for a clean picture
    await page.selectOption(".net select", "600");
    await pause(page);
    let review = await idsIn(page, 3);
    let from = 3;
    if (!review.length) { review = await idsIn(page, 1); from = 1; }
    const grab = review[0];
    const card = await centerOf(page, `.board .card[data-id="${grab.id}"]`);
    await page.mouse.move(card.x, card.y);
    await page.mouse.down();
    await page.mouse.move(card.x + 14, card.y + 14, { steps: 3 });
    // Over Done: the column that says yes to an approval.
    const done = await centerOf(page, ".col.c4");
    await page.mouse.move(done.x - 30, done.y + 170, { steps: 14 });
    await sleep(500);
    const verdicts = await page.evaluate(() => [...document.querySelectorAll(".col")].map((c) => ({
      column: c.getAttribute("aria-label"), state: ["ok", "no", "here"].find((k) => c.classList.contains(k)) || "", text: (c.querySelector(".verdict p") || {}).textContent || "" })));
    out.dragVerdicts = verdicts;
    await page.screenshot({ path: path.join(RESULTS, "desktop.png") });
    const dragFrames = await page.evaluate(() => window.__frames.filter((f) => f.held && f.offers !== null).map((f) => ({ offers: f.offers, render: f.render, vm: f.vm, why: f.why })));
    out.drag = {
      firstPickRenderMs: dragFrames.length ? dragFrames[0].render : null,
      green: verdicts.filter((v) => v.state === "ok").length,
      red: verdicts.filter((v) => v.state === "no").length,
    };

    // Drop it on Done (green for a Review card). The card must stay put until the server confirms (600 ms away).
    const roundtrips0 = await page.evaluate(() => window.__roundtrips.length);
    await page.mouse.up();
    await sleep(60);
    const during = await page.evaluate((id) => {
      const el = document.querySelector(`.board .card[data-id="${id}"]`);
      return el ? { col: +el.dataset.col, sending: el.classList.contains("sending") } : null;
    }, grab.id);
    await page.waitForFunction((n) => window.__roundtrips.length > n, roundtrips0, { timeout: 8000 });
    await sleep(400);
    const after = await page.evaluate((id) => {
      const el = document.querySelector(`.board .card[data-id="${id}"]`);
      return { col: el ? +el.dataset.col : null, rt: window.__roundtrips.slice(-1)[0], refusals: window.__refusals.slice(-1) };
    }, grab.id);
    out.confirmedDrop = {
      card: grab.id, from, targetColumn: 4,
      stayedUntilServerAnswered: !!during && during.col === from && during.sending,
      afterConfirm: after.col, answer: after.rt && after.rt.kind, roundTripMs: after.rt && after.rt.ms,
      refusedInstead: after.refusals.length ? after.refusals[0] : null,
    };

    // A drop raced by a bot: hold a card in progress over Backlog (a release, which the Lead may do), let its claimer
    // post progress while it is in hand, then let go. The server's version check refuses the stale drop.
    await resume(page);
    out.race = { attempts: [] };
    for (let attempt = 0; attempt < 6 && !out.race.refusalText; attempt++) {
      const prog = (await idsIn(page, 2)).filter((c) => c.progress < 85);
      if (!prog.length) { await sleep(700); continue; }
      const target = prog[prog.length - 1];
      const c = await centerOf(page, `.board .card[data-id="${target.id}"]`);
      const nRef = await page.evaluate(() => window.__refusals.length);
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x - 10, c.y - 14, { steps: 3 });
      const backlog = await centerOf(page, ".col.c0");
      await page.mouse.move(backlog.x, backlog.y + 60, { steps: 10 });
      const held = await page.evaluate(() => window.__snap().held);
      if (held !== target.id) { await page.mouse.up(); out.race.attempts.push({ card: target.id, note: "not held" }); continue; }
      await page.evaluate((id) => window.__poke(id), target.id);
      // The page hears of the bot's move while the card is still in hand.
      const stale = await page.waitForSelector(".stale", { timeout: 4000 }).then((el) => el.textContent()).catch(() => null);
      await page.mouse.up();
      const got = await page.waitForFunction((n) => window.__refusals.length > n, nRef, { timeout: 6000 }).then(() => true).catch(() => false);
      const refusal = got ? await page.evaluate(() => window.__refusals.slice(-1)[0]) : null;
      const toast = got ? await page.evaluate(() => (document.querySelector(".toast.no") || {}).textContent || null) : null;
      out.race.attempts.push({ card: target.id, stale, refusal: refusal && refusal.reason, local: refusal && refusal.local });
      if (refusal && !refusal.local && /got there first/.test(refusal.reason)) {
        out.race.refusalText = refusal.reason;
        out.race.heldBannerText = stale;
        out.race.toastText = toast;
        await sleep(300);
        await page.screenshot({ path: path.join(RESULTS, "desktop-refused.png") });
      }
      await sleep(500);
    }
    out.refusalExample = out.race.refusalText || null;

    // The agents at the top speed.
    await page.selectOption(".net select", "120");
    await setSpeed(page, "8×");
    await sleep(1000);
    const f0 = await page.evaluate(() => ({ n: window.__frames.length, t: performance.now(), m: window.__counters.moves }));
    await sleep(6000);
    const fast = await page.evaluate((f0) => {
      const fr = window.__frames.slice(f0.n);
      const med = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
      return { updates: fr.length, seconds: (performance.now() - f0.t) / 1000, moves: window.__counters.moves - f0.m, renderMsMedian: med(fr.map((f) => f.render)), totalMsMedian: med(fr.map((f) => f.total)) };
    }, f0);
    out.speed8x = { updatesPerSecond: round(fast.updates / fast.seconds, 1), columnMovesPerSecond: round(fast.moves / fast.seconds, 1), renderMsMedian: fast.renderMsMedian, totalMsMedian: fast.totalMsMedian };
    out.finalCards = await page.evaluate(() => window.__snap().total);
    // Every update that happened with a card in hand, across the drags above: the offers call rides on these.
    const held = await page.evaluate(() => window.__frames.filter((f) => f.held && f.offers !== null).map((f) => ({ offers: f.offers, render: f.render, vm: f.vm, total: f.total })));
    out.drag.updatesWhileHolding = held.length;
    out.drag.renderMsMedian = median(held.map((f) => f.render));
    out.drag.totalMsMedian = median(held.map((f) => f.total));
    out.drag.offersMsMedianInPage = median(held.map((f) => f.offers));
    out.drag.offersMsMeanInPage = mean(held.map((f) => f.offers));
    await ctx.close();

    // ------------------------------------------------ phone: lanes, tap-to-pick, tap-to-place, touch drag
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const phone = await pctx.newPage();
    watch(phone, "phone", errors);
    await phone.goto(URL_);
    await phone.waitForFunction(() => window.__ready && window.__ready.firstFrameMs, null, { timeout: 30000 });
    await sleep(2500);
    const pm0 = await phone.evaluate(() => window.__counters.moves);
    await phone.screenshot({ path: path.join(RESULTS, "phone-idle.png") });
    out.phone = { movesInFirst2_5s: pm0 };
    await phone.selectOption(".net select", "600");
    await pause(phone);

    // Tap-to-pick: tap a card in Review (or In progress), read the lanes' verdicts, then tap a green lane.
    let pcol = 3;
    let cards = await idsIn(phone, pcol);
    if (!cards.length) { pcol = 2; cards = await idsIn(phone, pcol); }
    const pick = cards[0];
    await phone.locator(`.board .card[data-id="${pick.id}"]`).tap();
    await sleep(500);
    out.phone.tapPick = await phone.evaluate(() => ({ held: window.__snap().held, lanes: [...document.querySelectorAll(".col")].map((c) => ({ column: c.getAttribute("aria-label"), state: ["ok", "no", "here"].find((k) => c.classList.contains(k)) || "", text: (c.querySelector(".verdict p") || {}).textContent || "" })) }));
    await phone.screenshot({ path: path.join(RESULTS, "phone.png") });
    const green = await phone.$(".col.ok");
    if (green) {
      const rt0 = await phone.evaluate(() => window.__roundtrips.length);
      const box = await green.boundingBox();
      await phone.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await phone.waitForFunction((n) => window.__roundtrips.length > n, rt0, { timeout: 8000 });
      out.phone.tapPlace = await phone.evaluate((id) => {
        const el = document.querySelector(`.board .card[data-id="${id}"]`);
        return { answer: window.__roundtrips.slice(-1)[0].kind, roundTripMs: window.__roundtrips.slice(-1)[0].ms, nowIn: el ? +el.dataset.col : null };
      }, pick.id);
    } else {
      out.phone.tapPlace = "no green lane for the picked card";
    }
    // A tap on a red lane is refused on the page with the rule's reason.
    const nRef = await phone.evaluate(() => window.__refusals.length);
    const next = (await idsIn(phone, 1))[0] || (await idsIn(phone, 2))[0];
    await phone.locator(`.board .card[data-id="${next.id}"]`).tap();
    await sleep(400);
    const red = await phone.$(".col.no");
    if (red) {
      const box = await red.boundingBox();
      await phone.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(400);
      out.phone.tapRed = await phone.evaluate((n) => window.__refusals.slice(n), nRef);
    }

    // A touch drag, vertical, from one lane to another, with real touch events.
    const cdp = await pctx.newCDPSession(phone);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    const rev = (await idsIn(phone, 3))[0];
    if (rev) {
      const src = await centerOf(phone, `.board .card[data-id="${rev.id}"]`);
      const dst = await centerOf(phone, ".col.c4");
      const rt0 = await phone.evaluate(() => window.__roundtrips.length);
      await touch("touchStart", src.x, src.y);
      for (let i = 1; i <= 12; i++) { await touch("touchMove", src.x, src.y + ((dst.y - src.y) * i) / 12); await sleep(16); }
      const mid = await phone.evaluate(() => ({ held: window.__snap().held, dragging: document.body.classList.contains("dragging"), ok: [...document.querySelectorAll(".col.ok")].length, no: [...document.querySelectorAll(".col.no")].length }));
      await touch("touchEnd");
      const answered = await phone.waitForFunction((n) => window.__roundtrips.length > n, rt0, { timeout: 8000 }).then(() => true).catch(() => false);
      out.phone.touchDrag = { card: rev.id, midDrag: mid, answered, answer: answered ? await phone.evaluate(() => window.__roundtrips.slice(-1)[0].kind) : null };
    } else {
      out.phone.touchDrag = "no card in Review to drag";
    }
    // The card's element is replaced while a finger holds it (the autopilot approves it): the drag must still end cleanly.
    await phone.selectOption(".net select", "0");
    await setSpeed(phone, "8×");
    out.phone.touchDragSurvivesRemount = "no Review card appeared";
    for (let i = 0; i < 8; i++) {
      const r = (await idsIn(phone, 3))[0];
      if (!r) { await sleep(500); continue; }
      const src = await centerOf(phone, `.board .card[data-id="${r.id}"]`);
      await touch("touchStart", src.x, src.y);
      for (let k = 1; k <= 6; k++) { await touch("touchMove", src.x, src.y + 10 * k); await sleep(16); }
      const gone = await phone.waitForFunction((id) => { const c = window.__snap().cols; return !c[3].cards.some((x) => x.id === id); }, r.id, { timeout: 5000 }).then(() => true).catch(() => false);
      await touch("touchMove", src.x, src.y + 80);
      await sleep(60);
      const nRef2 = await phone.evaluate(() => window.__refusals.length);
      await touch("touchEnd");
      await sleep(400);
      const end = await phone.evaluate(() => ({ held: window.__snap().held, dragging: document.body.classList.contains("dragging"), ghosts: document.querySelectorAll("#fly .ghost").length, refusals: window.__refusals.length }));
      out.phone.touchDragSurvivesRemount = { card: r.id, cardMovedWhileHeld: gone, endedCleanly: end.held === null && !end.dragging && end.ghosts === 0, refusalsAdded: end.refusals - nRef2 };
      if (gone) break;
    }
    await pctx.close();
    out.consoleErrors = errors;
    // Everything the pages asked for came from the page's own server: no external fetches.
    out.requestHosts = [...requested];
  } finally {
    await browser.close();
    if (server) server.kill();
  }

  const walk = (v) => (typeof v === "number" ? round(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  fs.writeFileSync(path.join(RESULTS, "bench.json"), JSON.stringify(walk(out), null, 1) + "\n");
  console.log("wrote results/bench.json, desktop.png, phone.png");
})().catch((e) => { console.error(e); process.exit(1); });
