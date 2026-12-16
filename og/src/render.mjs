// Renders a hand-made link-preview card: NODE_PATH=$(npm root -g) node og/src/render.mjs $PWD/og/src/<slug>/card.html og/<slug>.jpg
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto("file://" + process.argv[2]); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
await p.screenshot({ path: process.argv[3], type: "jpeg", quality: 86, clip: { x: 0, y: 0, width: 1200, height: 630 } }); await b.close();
