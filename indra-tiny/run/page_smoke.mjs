// The page itself in headless Chromium: load web/index.html, give it an image, wait for the markdown.
//   node run/page_smoke.mjs IMAGE [--cpu]
import { open } from "./serve.mjs";
const [img, ...rest] = process.argv.slice(2);
const cpu = rest.includes("--cpu");
const { page, url, close } = await open();
await page.goto(`${url}/web/index.html?models=models/${cpu ? "&backend=cpu" : ""}`);
await page.waitForFunction(() => /Ready|Could not/.test(document.getElementById("status-text").textContent), null, { timeout: 120000 });
console.log("status:", await page.textContent("#status-text"));
const t0 = Date.now();
await page.setInputFiles("#file", img);
await page.waitForFunction(() => /lines in|failed|Could not/.test(document.getElementById("status-text").textContent), null, { timeout: 1800000, polling: 1000 });
console.log("status:", await page.textContent("#status-text"), `(${((Date.now() - t0) / 1000).toFixed(1)} s wall)`);
console.log((await page.textContent("#md")).slice(0, 400));
await close();
