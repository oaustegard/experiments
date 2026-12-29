// A model download that stops half way: node test/stall.cjs once|always   (serve the repo on 8765 and run models/fetch.sh first)
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path");
(async () => {
  const always = process.argv[2] === "always", file = fs.readFileSync(path.join(__dirname, "../models/rtmpose-m-halpe26-256x192-fp16.onnx")); let asked = 0;
  const s = http.createServer((q, r) => { asked++; r.writeHead(200, { "access-control-allow-origin": "*", "content-length": file.length }); if (always || asked === 1) r.write(file.subarray(0, 9e6)); else r.end(file); }).listen(0), port = await new Promise((ok) => s.on("listening", () => ok(s.address().port)));
  const b = await chromium.launch(), p = await b.newPage(), t = Date.now(); p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await p.goto("http://localhost:8765/bike-fit/web/?engine=wasm&model=" + encodeURIComponent(`http://localhost:${port}/`) + "#/new"); await p.setInputFiles("input[type=file]", path.join(__dirname, "clips/tuck.mp4"));
  await p.waitForSelector(always ? ".error" : "text=Finding the joints", { timeout: 60000 }); console.log(process.argv[2], "asked", asked, "times,", Math.round((Date.now() - t) / 1000), "s:", await p.textContent(always ? ".error" : ".say p"));
  const ok = asked === (always ? 3 : 2); await b.close(); s.closeAllConnections(); s.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log(String(e).slice(0, 300)); process.exit(1); });
