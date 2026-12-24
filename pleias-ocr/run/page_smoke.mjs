// The page itself in headless Chromium, at 1280 and 390 px: load it, give it an image through the file input, wait for
// the markdown. Fails on a console error, an empty markdown or horizontal overflow, and checks that a browser
// without WebGPU is told so. Needs web/models/ (run/fetch_models.sh).
//   node run/page_smoke.mjs [IMAGE] [--engine FILE] [--main] [--shots DIR]
//     --engine  serve FILE as web/engine.js (a stub)    --main  the pipeline on the main thread
//     --shots   screenshots at both widths, light and dark
import fs from "node:fs";
import path from "node:path";
import { open, ROOT } from "./serve.mjs";

const args = process.argv.slice(2), opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const engine = opt("--engine"), shots = opt("--shots"), main = args.includes("--main");
const image = args.find((a) => !a.startsWith("--"))
  ?? "/tmp/claude-0/s/126107745690/scratchpad/pleias/repo/samples/05_french_heritage_gazetteer.jpg";
const problems = [], check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) problems.push(what); };

const builds = [JSON.parse(fs.readFileSync(path.join(ROOT, "web/build.json"))).build, /BUILD = "([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, "web/app.js"), "utf8"))[1]];
check(builds[0] === builds[1], `build.json and BUILD agree: ${builds.join(", ")}`);
if (!engine && !fs.existsSync(path.join(ROOT, "web/engine.js"))) {
  check(false, "web/engine.js is missing; --engine FILE serves a stub");
  process.exit(1);
}

const { page, url, close } = await open({ extraRoots: { "/gpu-bridge/": path.join(ROOT, "../gpu-bridge") } });
let errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(`${m.text()} ${m.location().url ?? ""}`); });
page.on("pageerror", (e) => errors.push(e.message));
if (engine) await page.route("**/web/engine.js", (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(engine, "utf8") }));
const statusText = () => page.textContent("#status-text");
const settled = (re, timeout) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById("status-text").textContent), re.source, { timeout, polling: 250 });
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

try {
  for (const width of [1280, 390]) {
    errors = [];
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${url}/web/index.html?models=models/${main ? "&thread=main" : ""}`);
    await settled(/^Ready|did not load|no WebGPU/, 120000);
    check(/^Ready/.test(await statusText()), `${width} px: ${await statusText()}`);
    if (width === 1280) {
      const sets = await page.evaluate(() => window.PLEIAS_SETS), wrong = [];
      for (const s of Object.values(sets)) for (const [f, n] of Object.entries(s.files)) if (fs.statSync(path.join(ROOT, f === "uexc.json" ? "web" : "web/models", f)).size !== n) wrong.push(f);
      check(!wrong.length, `the file sizes in app.js are right ${wrong}`);
    }
    await page.setInputFiles("#file", image);
    await settled(/lines? read in|No text found|Could not/, 2700000);
    const md = (await page.textContent("#md")).trim(), thread = await page.evaluate(() => window.Relay.records.find((r) => r.msg === "ready")?.attrs.thread);
    check(/read in/.test(await statusText()), `${width} px: ${await statusText()} (${thread} thread)`);
    check(thread === (main ? "main" : "worker"), `${width} px: ran on the ${main ? "main thread" : "worker"}`);
    check(md.length > 0, `${width} px: ${md.length} characters of markdown: ${JSON.stringify(md.slice(0, 100))}`);
    console.log(`     timings: ${(await page.locator("#times tr").allInnerTexts()).join("; ").replaceAll("\t", " ")}`);
    check((await overflow()) <= 0, `${width} px: no horizontal overflow (${await overflow()} px)`);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: path.join(shots, `pleias-ocr-${width}-${colorScheme}.png`), fullPage: true });
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
    await page.check("#furniture");
    await page.waitForFunction(() => window.Relay.records.some((r) => r.msg === "markdown"), null, { timeout: 10000 }).catch(() => {});
    check((await page.textContent("#md")).trim().length >= md.length, `${width} px: headers and footers can be added without reading again`);
    check(!errors.length, `${width} px: no console errors ${errors.join(" | ")}`);
  }
  errors = [];
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }));
  await page.goto(`${url}/web/index.html?models=models/`);
  await settled(/no WebGPU|^Ready|did not load/, 30000);
  check(/no WebGPU/.test(await statusText()) && (await page.isDisabled("#file")), "without WebGPU the page says so and takes no file");
  check((await overflow()) <= 0 && !errors.length, `without WebGPU: no overflow, no console errors ${errors.join(" | ")}`);
} catch (e) {
  check(false, `${e.message.split("\n")[0]}; status: ${await statusText().catch(() => "?")}; errors: ${errors.join(" | ")}`);
} finally {
  await close();
}
console.log(problems.length ? `FAILED: ${problems.length}` : "PASSED");
process.exit(problems.length ? 1 : 0);
