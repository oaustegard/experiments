// node web/tags/picker_dom_test.mjs : headless Chromium on web/index.html with the GPU stubbed out (diffusion.js and
// navigator.gpu are replaced), so the prompt picker's dropdown, chips and ?tags round-trip can be checked without
// generating. Needs the playwright package (global install) and a chromium it can launch.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(join(execSync("npm root -g").toString().trim(), "playwright"));
const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".bin": "application/octet-stream" };
const server = createServer((req, res) => {
  const p = join(web, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(web) || !existsSync(p) || p.endsWith("/")) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }).end(readFileSync(p));
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const STUB_DIFFUSION = `
export function gaussian() {}
export class Viewer { draw() {} }
export class ImageDiffusion {
  static async create() { return new ImageDiffusion(); }
  constructor() {
    const real = new URLSearchParams(location.search).get("stubtags") === "1";
    this.man = real ? { names: Array.from({ length: 78 }, (_, i) => "t" + i), nclass: 78, tags: true } : { names: ["cat", "dog", "wild"], nclass: 3 };
    this.dBuf = {};
  }
  async sample(o) { (window.__calls ||= []).push({ cls: o.cls }); if (o.onStep) await o.onStep(0, 0, 1); return true; }
  async read() { return new Float32Array(3 * 64 * 64); }
}`;
const INIT = () => {
  window.__logs = [];
  window.Relay = { start() {}, log: (m, a) => window.__logs.push([m, a]), warn() {}, error: (m) => window.__logs.push(["ERROR " + m]) };
  const dev = { lost: new Promise(() => {}), queue: { onSubmittedWorkDone: async () => {} } };
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => ({ limits: {}, info: {}, requestDevice: async () => dev }),
    getPreferredCanvasFormat: () => "bgra8unorm" } });
};

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

const browser = await chromium.launch();
async function open(qs) {
  const page = await browser.newPage();
  await page.addInitScript(INIT);
  await page.route("**/diffusion.js", (r) => r.fulfill({ contentType: "text/javascript", body: STUB_DIFFUSION }));
  await page.route("**/sr/upsampler.js", (r) => r.fulfill({ contentType: "text/javascript", body: "export function createUpsampler() { throw new Error('stub'); }" }));
  await page.route(/r2\.dev/, (r) => r.abort());
  page.on("pageerror", (e) => { console.log("pageerror", e.message); fails++; });
  await page.goto(`${base}/index.html${qs}`);
  await page.waitForFunction(() => !document.getElementById("tagRow").hidden || document.getElementById("status").textContent === "Ready" || (window.__calls || []).length, null, { timeout: 8000 }).catch(() => {});
  return page;
}
const opts = (page) => page.$$eval("#tagList li[role=option]", (l) => l.map((x) => x.textContent));
const chips = (page) => page.$$eval("#tagChips .chip", (l) => l.map((x) => x.dataset.name));
const urlTags = (page) => new URL(page.url()).searchParams.get("tags");
const calls = (page) => page.evaluate(() => window.__calls || []);

try {
  // 1. without ?tagsdemo and a 3-class model the picker stays hidden
  let page = await open("");
  ok(await page.$eval("#tagRow", (e) => e.hidden), "picker hidden for the 3-class model");
  ok(!(await page.$eval("#cls", (e) => e.closest(".row").hidden)), "class buttons still shown");
  await page.close();

  // 2. ?tagsdemo=1
  page = await open("?tagsdemo=1");
  ok(!(await page.$eval("#tagRow", (e) => e.hidden)), "picker shown with ?tagsdemo=1");
  const role = await page.$eval("#tagIn", (e) => [e.getAttribute("role"), e.getAttribute("aria-expanded"), e.getAttribute("aria-controls")]);
  ok(role.join() === "combobox,false,tagList", "combobox roles " + role);
  await page.click("#tagIn");
  let o = await opts(page);
  ok(o[0] === "cat (5546)species" && o.length === 29 && (await page.$eval("#tagList", (e) => !e.hidden)), "dropdown opens with species first, the 29 offered tags: " + o.slice(0, 3));
  await page.keyboard.type("gin");
  o = await opts(page);
  ok(o.length === 1 && o[0] === "ginger (1741)colors", "typing 'gin' narrows to " + o);
  ok((await page.$eval("#tagIn", (e) => e.getAttribute("aria-activedescendant"))) === "tagOpt0", "aria-activedescendant on first option");
  await page.keyboard.press("Enter");
  ok((await chips(page)).join() === "ginger", "Enter adds a chip");
  ok(urlTags(page) === "ginger", "?tags follows: " + urlTags(page));
  const cnt = await page.textContent("#tagCount");
  ok(/1,741 of 15,803/.test(cnt), "running count: " + cnt);
  // a second colour is offered, and with cat only offered tags that co-occur
  await page.keyboard.type("cat");
  o = await opts(page);
  ok(o[0].startsWith("cat ("), "cat offered after ginger: " + o[0]);
  await page.keyboard.press("Tab");
  ok((await chips(page)).join() === "ginger,cat", "Tab adds the highlighted tag");
  ok(!(await opts(page)).some((t) => /^(dog|tiger) /.test(t)), "species slot closed after cat");
  await page.keyboard.type("grass");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  ok((await chips(page)).join() === "ginger,cat,grass", "arrow + Enter; chips " + (await chips(page)));
  const cs = await calls(page);
  ok(cs.length >= 1 && cs[cs.length - 1].cls === 0, "demo maps cat to class 0: " + JSON.stringify(cs.map((c) => c.cls)));
  const lg = await page.evaluate(() => window.__logs.filter((l) => l[0] === "prompt"));
  ok(lg.length >= 1 && lg[lg.length - 1][1].tags.join() === "ginger,cat,grass" && lg[lg.length - 1][1].count > 0, "relay logged prompts: " + JSON.stringify(lg[lg.length - 1]));
  // every offered option is >= 10 photos
  await page.fill("#tagIn", "");
  const all = await opts(page);
  ok(all.every((t) => +/\((\d+)\)/.exec(t)[1] >= 10), "all offered counts >= 10 (" + all.length + " options)");
  // Backspace removes the last chip, then a chip's own button removes another
  await page.keyboard.press("Backspace");
  ok((await chips(page)).join() === "ginger,cat", "Backspace on empty removes last chip");
  ok(urlTags(page) === "ginger,cat", "?tags after removal: " + urlTags(page));
  await page.click('#tagChips .chip[data-name="ginger"]');
  ok((await chips(page)).join() === "cat", "clicking a chip removes it");
  // click an option
  await page.fill("#tagIn", "whi");
  await page.click("#tagList li[role=option]");
  ok((await chips(page)).includes("white") || (await chips(page)).length === 2, "click adds option: " + (await chips(page)));
  // Escape closes
  await page.click("#tagIn");
  await page.keyboard.press("Escape");
  ok(await page.$eval("#tagList", (e) => e.hidden), "Escape closes the dropdown");
  await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
  ok(urlTags(page) === null || urlTags(page) === "", "?tags dropped when empty: " + urlTags(page));
  await page.close();

  // 3. ?tags round trip: load with tags, one species chip shows and is dog -> class 1
  page = await open("?tagsdemo=1&tags=golden%20retriever,dog,bogus,cat");
  ok((await chips(page)).join() === "golden retriever,dog", "?tags loads valid chips only: " + (await chips(page)));
  ok(urlTags(page) === "golden retriever,dog", "?tags normalised: " + urlTags(page));
  ok((await calls(page))[0]?.cls === 1, "dog maps to class 1");
  await page.close();

  // 4. a tag model (manifest tags:true, 78 classes): chips become class weights
  page = await open("?stubtags=1&tags=wolf");
  ok(!(await page.$eval("#tagRow", (e) => e.hidden)), "picker shown for a tag model without ?tagsdemo");
  const c4 = (await calls(page))[0]?.cls;
  ok(Array.isArray(c4) && c4.length === 79 && c4.reduce((a, b) => a + b) === 1 && c4[8] === 1, "class weights length 79, one 1 at wolf's row");
  await page.fill("#tagIn", "");
  await page.click("#tagIn");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(200);
  const c5 = (await calls(page)).pop().cls;
  ok(c5[78] === 1 && c5.reduce((a, b) => a + b) === 1, "empty prompt is the null row");
  await page.close();
} finally {
  await browser.close(); server.close();
}
console.log(`${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
