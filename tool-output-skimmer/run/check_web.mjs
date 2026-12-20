// Run web/check.html in headless Chromium (SwiftShader WebGPU) against a packed model directory.
//   node run/check_web.mjs PACK_DIR TOKENIZERS_MJS     (PACK_DIR holds weights.bin, manifest.json, tokenizer.json, fixtures.json)
// Serves the experiments repo locally; the jsDelivr tokenizer import is answered from a local copy of
// @huggingface/tokenizers@0.2.0 (npm i it anywhere and pass dist/tokenizers.mjs). Passes when engine token logits match
// run/pack_web.py's NumPy reference (max |diff| < 2e-3), the JS windows equal Python's ids, and line scores agree (< 5e-3).
// SwiftShader timings say nothing about a real GPU.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(ROOT, "..");
const [pack, tokLib] = process.argv.slice(2);
const port = 8700 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: REPO, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const errors = [];
let res;
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--disable-vulkan-surface"] });
  const page = await b.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: readFileSync(tokLib) }));
  const rel = relative(REPO, resolve(pack)).replace(/\\/g, "/") + "/";
  await page.goto(`http://127.0.0.1:${port}/${ROOT.split("/").pop()}/web/check.html?base=/${rel}`);
  await page.waitForFunction("window.check && window.check.done", null, { timeout: 3_600_000 });
  res = await page.evaluate("window.check");
  await b.close();
} finally { server.kill(); }
res.console_errors = errors;
mkdirSync(resolve(ROOT, "results"), { recursive: true });
writeFileSync(resolve(ROOT, "results", "check_web.json"), JSON.stringify(res, null, 1));
const ok = !res.error && res.maxTokenLogitDiff < 2e-3 && res.windowIdsMatch === res.nCases && res.maxLineScoreDiff < 5e-3 && !res.gpuErrors?.length;
console.log(JSON.stringify(res, null, 1)); console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
