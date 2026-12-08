// Page tests for the standalone page and anything-to-text, headless Chromium, with test/mock-worker.js in
// place of the WebGPU engine (a real run is test/check.mjs). Needs ../../oaustegard.github.io checked out
// beside the experiments clone, or SITE=<dir containing web-utilities/>.
//   node test/check_pages.mjs
import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const expRoot = path.resolve(here, "../..");
const siteRoot = process.env.SITE || path.resolve(expRoot, "../oaustegard.github.io");
const tmp = fs.mkdtempSync("/tmp/cohere-pages-");
// 3 s 16 kHz mono WAV: a tone with gaps, so decodeAudioData has something real
const N = 16000 * 3, wav = Buffer.alloc(44 + N * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + N * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write("data", 36); wav.writeUInt32LE(N * 2, 40);
for (let i = 0; i < N; i++) wav.writeInt16LE(Math.round(9000 * Math.sin(i * 0.1) * (0.6 + 0.4 * Math.sin(i * 0.0007))), 44 + i * 2);
const wavPath = path.join(tmp, "tone.wav"); fs.writeFileSync(wavPath, wav);

const servers = [[8795, expRoot], [8796, siteRoot]].map(([port, cwd]) => spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd, stdio: "ignore" }));
await new Promise((r) => setTimeout(r, 800));
const EXP = "http://127.0.0.1:8795", SITE = "http://127.0.0.1:8796";
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) fails++; };

const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
async function open(url, hasGpu = true, setup) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  if (!hasGpu) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }); });
  const page = await ctx.newPage();
  const errors = [];
  // only first-party errors count: the site page also pulls CDN scripts that the sandbox may not reach
  page.on("pageerror", (e) => errors.push("pageerror " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  if (setup) await setup(page);
  await page.goto(url);
  return { page, errors };
}

try {
  // ---------- standalone page ----------
  {
    const base = `${EXP}/cohere-transcribe-pack/web/index.html?worker=../test/mock-worker.js&packbase=${EXP}/packs/`;
    const { page, errors } = await open(base);
    await page.waitForTimeout(500);
    check("standalone: loads, WebGPU available", await page.evaluate(() => !!navigator.gpu) && await page.locator("#nogpu").isHidden());
    check("standalone: one pack, row hidden", (await page.locator("#pack option").count()) === 1 && await page.locator("#pack").isHidden());
    check("standalone: 15 language options", (await page.locator("#lang option").count()) === 15);
    check("standalone: language selector enabled, Auto default", await page.locator("#lang").isEnabled() && await page.inputValue("#lang") === "auto");
    await page.selectOption("#lang", "de");
    await page.selectOption("#mode", "clean");
    await page.setInputFiles("#file", wavPath);
    await page.waitForFunction(() => window.result, null, { timeout: 30000 });
    const r = await page.evaluate(() => window.result);
    check("standalone: no error result", !r.error, JSON.stringify(r));
    check("standalone: language and mode reached the worker", /lang=de mode=clean/.test(r.text || ""), r.text);
    check("standalone: 3 segments rendered", await page.locator("#segs li").count() === 3);
    check("standalone: timestamp format", /^\[00:00\.5 – 00:02\.2/.test(await page.locator("#segs time").first().textContent()) || /00:00\.5/.test(await page.locator("#segs time").first().textContent()), await page.locator("#segs time").first().textContent());
    check("standalone: transcript shown", /Hello there/.test(await page.locator("#text").textContent()));
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dlsrt")]);
    const srt = fs.readFileSync(await dl.path(), "utf8");
    const want = "1\n00:00:00,500 --> 00:00:02,250\nHello there, lang=de mode=clean task=-.\n\n2\n00:00:02,500 --> 00:00:03,750\nThis is a mock.\n\n3\n01:01:01,500 --> 01:01:02,000\nPast the hour.\n";
    check("standalone: SRT content", srt === want, JSON.stringify(srt));
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#dltxt")]);
    check("standalone: TXT content", fs.readFileSync(await dl2.path(), "utf8").trim() === "Hello there, lang=de mode=clean task=-. This is a mock. Past the hour.");
    check("standalone: no console errors", errors.length === 0, errors.join(" | "));
    await page.context().close();
  }
  {
    const { page, errors } = await open(`${EXP}/cohere-transcribe-pack/web/index.html?worker=../test/mock-worker.js`, false);
    await page.waitForTimeout(300);
    check("standalone: no-WebGPU message shown", await page.locator("#nogpu").isVisible() && await page.locator("#file").isDisabled());
    check("standalone: no-WebGPU no console errors", errors.length === 0, errors.join(" | "));
    await page.context().close();
  }

  // ---------- anything-to-text ----------
  {
    // a Worker must be same-origin with its page, so the mock is served from the site's origin
    const q = `?cohereworker=${SITE}/__mock/worker.js&coherebase=${SITE}/packs/`;
    const { page, errors } = await open(`${SITE}/web-utilities/anything-to-text.html${q}`, true, async (pg) => {
      await pg.route(SITE + "/__mock/worker.js", (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(here, "mock-worker.js")) }));
    });
    await page.waitForTimeout(1000);
    await page.evaluate(() => { document.getElementById("tr-section").hidden = false; });
    const opts = await page.locator("#model option").allTextContents();
    check("a2t: Cohere in model menu with size and note", opts.some((o) => /Cohere Transcribe 2 Nano — 14 languages, word timestamps \(~216 MB\)/.test(o)), JSON.stringify(opts));
    check("a2t: Whisper packs still listed", opts.some((o) => /large-v3-turbo/.test(o)));
    await page.selectOption("#model", "pack:cohere");
    check("a2t: translate disabled for Cohere", await page.locator('input[name=task][value=translate]').isDisabled());
    await page.selectOption("#lang", "ru");
    check("a2t: unsupported language shows fallback note", /does not support Russian.*auto-detect/.test(await page.locator("#tech-note").textContent()), await page.locator("#tech-note").textContent());
    await page.selectOption("#lang", "de");
    check("a2t: supported language clears note", !/does not support/.test(await page.locator("#tech-note").textContent()));
    await page.selectOption("#model", "pack:turbo");
    check("a2t: translate re-enabled for Whisper", await page.locator('input[name=task][value=translate]').isEnabled());
    await page.selectOption("#model", "pack:cohere");
    await page.selectOption("#lang", "de");
    await page.setInputFiles("#file", wavPath);
    await page.waitForTimeout(500);
    await page.click("#tr-run");
    try {
      await page.waitForFunction(() => document.querySelectorAll("#segments .seg, #segments li, #segments > *").length >= 3, null, { timeout: 60000 });
    } catch (e) { console.log("status:", await page.locator("#tr-status").textContent()); }
    const segs = await page.locator("#segments").innerText();
    check("a2t: segments rendered from mock", /Hello there/.test(segs) && /This is a mock/.test(segs), segs.slice(0, 300));
    check("a2t: language and mode reached the worker", /lang=de mode=verbatim/.test(await page.locator("#segments").innerText()), await page.locator("#segments").innerText());
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dl-srt")]);
    const srt = fs.readFileSync(await dl.path(), "utf8");
    check("a2t: SRT has the mock segments", /^1\n00:00:00,500 --> 00:00:0\d,\d{3}\nHello there, lang=de mode=verbatim task=-\.\n\n2\n00:00:02,500 --> /.test(srt) && /This is a mock\./.test(srt), JSON.stringify(srt));
    // unsupported language falls back to auto on the wire
    await page.selectOption("#lang", "ru");
    await page.click("#tr-run");
    await page.waitForFunction(() => /lang=auto/.test(document.getElementById("segments").innerText), null, { timeout: 60000 }).catch(() => {});
    check("a2t: unsupported language sent as auto", /lang=auto/.test(await page.locator("#segments").innerText()), await page.locator("#segments").innerText());
    check("a2t: no console errors", errors.length === 0, errors.join(" | "));
    await page.context().close();
  }
} finally {
  await browser.close();
  servers.forEach((s) => s.kill());
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
