// Renders the moon page to PNGs in headless Chromium (offscreen: ?still=1), e.g.
//   NODE_PATH=$(npm root -g) node run/moon_still.mjs night "t=20" sunrise "t=20&sun=1"
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.OUT || join(here, "..", "results", "moon");
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/404/.test(m.text())) console.log("[page]", m.text().slice(0, 400)); });
for (let i = 0; i < args.length; i += 2) {
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${process.env.PORT || 8765}/moon/web/index.html?still=1&${args[i + 1]}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 900000 });
  if ((await page.evaluate(() => window.__ready)) === "error") { console.log(args[i], "error:", await page.textContent("#error")); continue; }
  writeFileSync(join(out, `${args[i]}.png`), Buffer.from((await page.evaluate(() => window.__png)).split(",")[1], "base64"));
  console.log(args[i], `${Date.now() - t0} ms`);
}
await browser.close();
