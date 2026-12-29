// The page end to end in Chromium: node test/e2e.cjs file <clip>  |  camera <clip>   (serve the repo on 8765 first)
// "file" uploads the clip; "camera" plays it as a fake camera, so that the page must find the rider and start recording by itself.
const { chromium } = require("playwright"), path = require("path"), fs = require("fs"), { execFileSync } = require("child_process");
(async () => {
  const [mode, clip, view = "side", shot] = process.argv.slice(2), file = path.resolve(clip.includes("/") ? clip : path.join(__dirname, "clips", clip + ".mp4")), args = ["--autoplay-policy=no-user-gesture-required"];
  if (mode === "camera") { const y = path.join(require("os").tmpdir(), `fake-${path.basename(file)}.mjpeg`); execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-c:v", "mjpeg", "-q:v", "4", y]); args.push("--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-video-capture=" + y); }
  const b = await chromium.launch({ args }), p = await (await b.newContext({ viewport: { width: 390, height: 844 }, permissions: mode === "camera" ? ["camera"] : [] })).newPage();
  p.on("console", (m) => /bike-fit|rror/.test(m.text()) && console.log("  ", m.text().slice(0, 300))); p.on("pageerror", (e) => console.log("PAGE ERROR", e.stack.slice(0, 500)));
  const base = "http://localhost:8765/bike-fit/web/?engine=wasm&model=" + encodeURIComponent("http://localhost:8765/bike-fit/models/");
  await p.goto(base + "#/new"); await p.selectOption("select", "170"); const t = Date.now();
  if (view === "front") { await p.evaluate(async () => { const id = "t0"; await bikeFit.store.put({ id, label: "Test", date: Date.now(), kind: "road", crank: 170 }); location.hash = "/new/t0/front"; }); await p.waitForSelector("text=Film from the front"); }
  if (mode === "camera") { await p.click("text=Open the camera"); for (let i = 0; i < 6; i++) { await p.waitForTimeout(1500); if (shot && i === 3) await p.screenshot({ path: shot }); } } else await p.setInputFiles("input[type=file]", file);
  await Promise.race([p.waitForSelector(".fit h1", { timeout: 170000 }), p.waitForSelector(".error", { timeout: 170000 })]); console.log("seconds", (Date.now() - t) / 1000 | 0);
  const err = await p.$(".error"); if (err) console.log("ERROR SHOWN:", await err.textContent());
  else { const f = await p.evaluate(async () => { const a = await bikeFit.store.all(), f = a.at(-1), g = {}; for (const v of ["side", "front"]) if (f[v]) g[v] = { m: f[v].r.m, revs: f[v].r.revs, n: f[v].flip.pictures.length, kb: Math.round(f[v].flip.pictures.reduce((s, q) => s + q.size, 0) / 1024), shots: f[v].shots, crank: Object.values(f[v].shots).map((i) => f[v].flip.crank[i]) }; return g; }); console.log(JSON.stringify(f, (_, v) => (typeof v === "number" ? +v.toFixed(1) : v))); }
  if (shot) { await p.waitForTimeout(600); await p.screenshot({ path: shot.replace(".png", "-end.png"), fullPage: true }); } await b.close();
})();
