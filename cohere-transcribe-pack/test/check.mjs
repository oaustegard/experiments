// Runs test/check.html in headless Chromium on SwiftShader and exits 1 unless every case matches ref.py on
// the pack's weights (test/fixtures.py): identical tokens and text (language given and auto, and the long
// case through the split), mel max |diff| vs transformers <= 1e-3, encoder and first-step logit cosine
// >= 0.9999, word times within 80 ms of transformers' return_word_timestamp_logits path.
//   node test/check.mjs [clip filter | long]
import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");            // the engine imports ../../_lib/wgsl
const dir = path.basename(path.resolve(here, ".."));
const port = 8793;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
let code = 1;
try {
  const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await browser.newPage();
  page.on("console", (m) => console.log(m.text()));
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(`http://127.0.0.1:${port}/${dir}/test/check.html${process.argv[2] ? "?only=" + process.argv[2] : ""}`);
  await page.waitForFunction(() => window.result, null, { timeout: 7200_000 });
  const r = await page.evaluate(() => window.result);
  await browser.close();
  const ok = (x) => x.name === "long" ? x.same && x.wordMs <= 81 && x.pieces > 1
    : x.same && x.sameAuto && x.hfSame && x.hfSameAuto && x.melDiff <= 1e-3 && x.encCos >= 0.9999 && x.logitCos >= 0.9999 && x.wordMs <= 81 && x.wordMsAuto <= 81;
  if (!r.error && r.rows.length && r.rows.every(ok)) code = 0;
  console.log(code === 0 ? `PASS ${r.rows.length} cases` : "FAIL");
} finally { srv.kill(); }
process.exit(code);
