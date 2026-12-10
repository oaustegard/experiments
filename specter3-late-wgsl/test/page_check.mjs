// node specter3-late-wgsl/test/page_check.mjs [--local] — opens the demo page (web/index.html) in headless Chromium
// on SwiftShader WebGPU, runs test/page_cases.json's queries through the search box and compares each top-10 with
// what run/demo_export.py page_cases computed in Python (rewriter, shipped encoder on the decoded weights, index
// formula). By default the page loads everything it loads in a browser: weight parts and index from R2, the
// tokenizer from Hugging Face, through the session's proxy. The R2 bucket answers cross-origin requests only from
// https://austegard.com, so the page is opened at its published URL with those requests answered from this
// checkout. --local opens it on a local server and reads the weights and index from ../out/.
// PASS when every top-10 lists the same papers in the same order and every score is within 1e-3.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "child_process";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const cases = JSON.parse(readFileSync(path.join(here, "page_cases.json"), "utf8")).cases;
const local = process.argv.includes("--local");
const port = 8797;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const b = await chromium.launch({ proxy: proxy ? { server: proxy, bypass: "127.0.0.1" } : undefined,
  args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let ok = true;
try {
  const ctx = await b.newContext({ ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  p.on("console", (m) => process.stdout.write("  | " + m.text() + "\n"));
  p.on("pageerror", (e) => process.stdout.write("  ! " + e.message + "\n"));
  const SITE = "https://austegard.com/experiments/";
  if (!local) await ctx.route(SITE + "**", (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice("/experiments/".length));
    route.fulfill({ path: path.join(root, rel) });
  });
  await p.goto(local ? `http://127.0.0.1:${port}/specter3-late-wgsl/web/index.html?weights=../out/late-gq4-embed_rtn4.bin&index=../out/msd-index.bin`
    : SITE + "specter3-late-wgsl/web/index.html");
  for (const c of cases) {
    await p.fill("#q", c.text);
    await p.evaluate(() => { document.getElementById("results").replaceChildren(); });
    const t0 = Date.now();
    await p.click("#go");
    await p.waitForFunction(() => document.querySelectorAll("#results li").length || document.getElementById("status").className === "err",
      null, { timeout: 1800000 });
    const got = await p.evaluate(() => ({
      status: document.getElementById("status").textContent, stats: document.getElementById("stats").textContent,
      rows: [...document.querySelectorAll("#results li")].slice(0, 10).map((li) => ({
        pmid: li.querySelector("a").href.match(/(\d+)\/?$/)[1], score: +li.dataset.score })) }));
    const same = got.rows.map((r) => r.pmid).join() === c.top10.join();
    const dmax = Math.max(...got.rows.map((r, i) => Math.abs(r.score - c.scores[i])));
    const pass = same && dmax < 1e-3;
    ok &&= pass;
    console.log(`${pass ? "ok  " : "FAIL"} ${c.text.slice(0, 50).padEnd(50)} top-10 ${same ? "same" : "DIFFERS"}  max |score diff| ${dmax.toFixed(3)}  (${((Date.now() - t0) / 1000).toFixed(1)} s; ${got.stats || got.status})`);
    if (!same) console.log("   page  ", got.rows.map((r) => r.pmid).join(" "), "\n   python", c.top10.join(" "));
  }
} catch (e) { ok = false; console.log("ERROR", e.message); } finally { await b.close(); srv.kill(); }
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
