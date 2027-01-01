const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "../../web"), stub = path.join(__dirname, "main-stub.js");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
exports.serve = () => new Promise((r) => { const s = http.createServer((q, a) => { let u = q.url.split("?")[0]; if (u === "/") u = "/index.html"; const f = u === "/main.js" ? stub : path.join(root, u); fs.readFile(f, (e, d) => { a.writeHead(e ? 404 : 200, { "content-type": T[path.extname(f)] ?? "text/plain" }); a.end(d); }); }).listen(0, () => r([s, `http://localhost:${s.address().port}/`])); });
const sizes = { phone: [390, 844, 1], land: [844, 390, 1], desk: [1440, 900, 0], big: [2560, 1440, 0] };
const states = {
  loading: () => ui.setLoading(.4, "Casting the pipes"),
  title: () => ui.ready(),
  fail: () => ui.fail("This browser has no WebGPU, which the picture of the church needs. Chrome, Edge and Safari 26 have it."),
  waiting: () => { ui.ready(); ui.setMode("waiting"); ui.setCountdown(761000); },
  recital: () => { ui.setShots([{ id: "nave", label: "From the nave" }, { id: "keys", label: "The console" }], "auto"); ui.setMode("recital"); ui.setNow({ title: "Das alte Jahr vergangen ist", english: "The old year now has passed away", opus: "BWV 614", section: "Chorale prelude" }); ui.setProgress(.3, 212); },
  play: () => { ui.ready(); ui.setMode("play"); for (const s of ["hw-princ8", "hw-oct4", "hw-tromp8", "ow-ged8", "pd-sub16"]) ui.setStop(s, true); for (const k of [60, 64, 67, 70]) ui.setKey(1, k, true); },
  all: () => { ui.ready(); ui.setMode("play"); document.querySelector(".all").click(); ui.toast("No stop is out on the Hauptwerk. Pull one to hear it."); },
};
if (require.main === module) (async () => {
  const [srv, url] = await exports.serve(), b = await chromium.launch(), want = process.argv.slice(2);
  await Promise.all(Object.entries(sizes).map(async ([n, [width, height, t]]) => {
    for (const [s, f] of Object.entries(states)) {
      if (want.length && !want.includes(s) && !want.includes(n)) continue;
      const c = await b.newContext({ viewport: { width, height }, hasTouch: !!t, isMobile: !!t, deviceScaleFactor: n === "phone" ? 2 : 1 }), p = await c.newPage();
      await p.route(/austegard/, (r) => r.abort()); p.on("pageerror", (e) => console.log(n, s, "ERR", e.message));
      await p.goto(url); await p.evaluate(() => document.fonts.ready); await p.evaluate(f); await p.waitForTimeout(1500);
      const over = await p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth) o.push("hscroll");
        for (const e of document.querySelectorAll(".ui button,.ui select,.ui p,h1,h2,.note,footer")) { if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; const r = e.getBoundingClientRect(); if (!r.width) continue; if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) o.push("off:" + (e.textContent || e.tagName).slice(0, 30)); if (/BUTTON|SELECT/.test(e.tagName) && (r.width < 40 || r.height < 40)) o.push(`small:${e.textContent.slice(0, 20)} ${r.width | 0}x${r.height | 0}`); }
        for (const e of document.querySelectorAll(".face .name")) { const f = e.parentElement; if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > f.clientHeight) o.push("name:" + e.textContent); } return o; });
      if (over.length) console.log(n, s, over.join(" | "));
      await p.screenshot({ path: path.join(__dirname, `${n}-${s}.png`) }); await c.close();
    }
  }));
  await b.close(); srv.close();
})();
