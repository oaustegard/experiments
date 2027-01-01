const { chromium } = require("playwright"), { serve } = require("./shots.cjs");
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", m, c ? "" : JSON.stringify(x)); };
(async () => {
  const [srv, url] = await serve(), b = await chromium.launch();
  const open = async (o) => { const c = await b.newContext(o), p = await c.newPage(); await p.route(/austegard/, (r) => r.abort()); p.on("pageerror", (e) => ok(0, "page error", e.message));
    await p.addInitScript(() => { window.__in = { id: "x", name: "Test", state: "connected", type: "input" }; navigator.requestMIDIAccess = async () => ({ inputs: new Map([["x", __in]]) }); });
    await p.goto(url); await p.evaluate(() => ui.ready()); return p; };
  const keys = (p) => p.evaluate(() => { const r = log.filter((l) => l[0] === "onKey"); log.length = 0; return r; });
  const open_ = (ev) => { const m = new Map(); for (const [, d, k, on] of ev) m.set(d + ":" + k, (m.get(d + ":" + k) ?? 0) + (on ? 1 : -1)); return [...m].filter(([, n]) => n); };
  // phone: touch
  let p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await p.locator(".choice").nth(2).tap(); let l = await p.evaluate(() => log.splice(0)); ok(l.some((x) => x[0] === "onPlay") && l.some((x) => x[0] === "onDivision" && x[1] === 1), "play starts", l);
  await p.waitForTimeout(300);
  const box = await p.locator(".keys").boundingBox(), cdp = await p.context().newCDPSession(p), w = box.width / 15, y = box.y + box.height - 20;
  const T = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([id, x, yy]) => ({ id, x, y: yy ?? y })) });
  await T("touchStart", [[0, w * .5]]); await T("touchStart", [[0, w * .5], [1, w * 2.5]]); let e = await keys(p); ok(e.length === 2 && e[0][2] === 48 && e[1][2] === 52, "two fingers, C and E", e);
  for (let i = 0; i <= 10; i++) await T("touchMove", [[0, w * .5], [1, w * (2.5 + i * .5)]]); e = await keys(p); ok(e.filter((x) => x[3]).map((x) => x[2]).join() === "53,55,57,59,60", "glissando over naturals", e);
  await T("touchEnd", []); e = e.concat(await keys(p)); ok(await p.locator(".key.down").count() === 0, "no key stays down", e);
  await T("touchStart", [[0, w, box.y + 30]]); e = await keys(p); ok(e.length === 1 && e[0][2] === 49, "sharp", e); await p.evaluate(() => dispatchEvent(new Event("blur"))); e = e.concat(await keys(p)); ok(!open_(e).length, "blur releases touch", e);
  await T("touchMove", [[0, w * 3.5]]); e = await keys(p); ok(!e.length, "finger is ignored after blur", e); await T("touchEnd", []);
  await T("touchStart", [[0, w * .5]]); await T("touchCancel", []); e = await keys(p); ok(e.length === 2 && !open_(e).length, "touch cancel releases", e);
  await T("touchStart", [[0, w * .5]]); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(200); e = await keys(p); ok(!open_(e).length, "turning the phone releases", e); await T("touchEnd", []);
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150); for (let i = 0; i < 4; i++) { const u = p.locator(".shift").nth(1); if (await u.isEnabled()) await u.tap(); } await T("touchStart", [[0, w * 14.5]]); e = await keys(p); ok(e[0][2] === 89, "top key f''' reachable", e); await T("touchEnd", []);
  await p.locator(".tabs button").nth(2).tap(); await keys(p); await T("touchStart", [[0, w * .5]]); e = await keys(p); ok(e[0][1] === 0 && e[0][2] === 36, "pedal C", e); await p.locator(".end").evaluate((b) => b.click()); e = e.concat(await keys(p)); ok(!open_(e).length, "leaving releases", e); await T("touchEnd", []);
  // desktop: computer keys, stops, MIDI
  p = await open({ viewport: { width: 1440, height: 900 } }); await p.locator(".choice").nth(2).click(); await p.waitForTimeout(200); await p.evaluate(() => (log.length = 0));
  await p.keyboard.down("z"); await p.keyboard.down("z"); await p.keyboard.down("q"); e = await keys(p); ok(e.length === 2 && e[0][2] === 48 && e[1][2] === 60, "z and q, repeat ignored", e);
  await p.keyboard.down(","); e = await keys(p); ok(!e.length, "a key already down does not sound twice", e); await p.keyboard.up("q"); e = await keys(p); ok(!e.length, "and holds until both are up", e); await p.keyboard.up(","); e = await keys(p); ok(e.length === 1 && !e[0][3], "then is released", e);
  await p.keyboard.press("ArrowRight"); e = await keys(p); ok(e.length === 1 && !e[0][3] && e[0][2] === 48, "octave shift releases held key", e); await p.keyboard.up("z"); e = await keys(p); ok(!e.length, "late keyup is harmless", e);
  await p.keyboard.down("x"); await p.evaluate(() => dispatchEvent(new Event("blur"))); e = await keys(p); ok(e.length === 2 && !open_(e).length, "blur releases keys", e); await p.keyboard.up("x");
  await p.keyboard.down("Control"); await p.keyboard.press("s"); await p.keyboard.up("Control"); e = await keys(p); ok(!e.length, "Ctrl+S plays nothing", e);
  await p.locator('[data-id="hw-princ8"]').click(); l = await p.evaluate(() => log.splice(0)); ok(JSON.stringify(l) === '[["onStop","hw-princ8",true]]', "stop pulled", l);
  await p.evaluate(() => ui.setStop("hw-oct4", true)); l = await p.evaluate(() => [log.length, document.querySelector('[data-id="hw-oct4"]').ariaPressed]); ok(l[0] === 0 && l[1] === "true", "setStop has no callback", l);
  await p.locator(".all").click(); await p.waitForTimeout(1000); l = await p.evaluate(() => [log.splice(0), document.querySelectorAll(".knob[aria-pressed=true]").length, document.querySelector(".all").textContent]); ok(l[0].length === 1 && l[0][0][1] === true && l[1] === 24 && l[2] === "Push them all in", "all stops out", l);
  await p.locator('[data-id="hw-oct4"]').click(); ok((await p.locator(".all").textContent()) === "Push them all in", "still offers to push in"); await p.locator(".all").click(); await p.locator(".all").click(); await p.waitForTimeout(1000); ok(await p.locator(".knob[aria-pressed=true]").count() === 24, "two quick presses end all out"); await p.locator(".all").click(); await p.waitForTimeout(1000); ok(await p.locator(".knob[aria-pressed=true]").count() === 0, "all in");
  await p.evaluate(() => (log.length = 0)); await p.locator(".midi").click(); await p.evaluate(() => { __in.onmidimessage({ data: [0x91, 60, 90] }); __in.onmidimessage({ data: [0x92, 40, 90] }); __in.onmidimessage({ data: [0x95, 62, 90] }); __in.onmidimessage({ data: [0x92, 90, 90] }); __in.onmidimessage({ data: [0x91, 60, 0] }); __in.onmidimessage({ data: [0x82, 40, 0] }); __in.onmidimessage({ data: [0xb5, 123, 0] }); }); e = await keys(p); ok(e.length === 6 && e[0][1] === 2 && e[1][1] === 0 && e[2][1] === 1 && !open_(e).length, "MIDI channels and range", e);
  await p.mouse.move(700, 850); await p.mouse.down(); await p.mouse.move(700, 300, { steps: 3 }); e = await keys(p); ok(e.length === 2 && !open_(e).length, "mouse dragged off the keys releases", e); await p.mouse.up();
  // recital idling
  await p.evaluate(() => { ui.setMode("recital"); ui.setNow({ title: "In dir ist Freude", english: "In thee is gladness", opus: "BWV 615" }); }); await p.mouse.move(600, 300); await p.waitForTimeout(3300); ok(await p.evaluate(() => document.querySelector(".ui").classList.contains("idle") && getComputedStyle(document.querySelector(".now")).opacity === "1"), "controls fade after 3 s, caption stays");
  await p.mouse.move(610, 310); await p.waitForTimeout(650); ok(await p.evaluate(() => getComputedStyle(document.querySelector(".bar")).opacity === "1"), "pointer brings them back"); await p.waitForTimeout(6500); ok(await p.evaluate(() => getComputedStyle(document.querySelector(".now")).visibility === "hidden"), "caption gone after 9 s"); await p.screenshot({ path: __dirname + "/desk-idle.png" });
  await p.keyboard.press("z"); e = await keys(p); ok(!e.length, "keys are silent in the recital", e);
  console.log("insets", await p.evaluate(() => [ui.insets(), (ui.setMode("play"), ui.insets()), (ui.setMode("title"), ui.insets())]));
  console.log(bad ? bad + " FAILED" : "all passed"); await b.close(); srv.close();
})();
