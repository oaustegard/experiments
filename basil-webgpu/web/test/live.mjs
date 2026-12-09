// Load check against the deployed page and the R2-hosted weights: open
// https://austegard.com/experiments/basil-webgpu/web/?model=default&ep=webgpu in headless Chromium (SwiftShader
// WebGPU), wait for the 8 shards to download and the session to be created, then generate one token.
//   NODE_PATH=$(npm root -g) node live.mjs [--url <page url>] [--max 1]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'https://austegard.com/experiments/basil-webgpu/web/?model=default&ep=webgpu&seed=1');
const MAX = +arg('max', '1');
const flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
const browser = await playwright.chromium.launch({ args: flags });
const page = await browser.newPage();
const shards = new Map();
page.on('response', (r) => { const u = r.url(); if (u.includes('r2.dev')) shards.set(u.split('/').pop(), r.status()); });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[page ' + m.type() + ']', m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
const t0 = Date.now();
await page.goto(URL_);
await page.waitForFunction(() => window.basilReady || window.basilError, null, { timeout: 1800000 });
const err = await page.evaluate(() => window.basilError);
console.log('R2 responses:', JSON.stringify(Object.fromEntries(shards)));
if (err) { console.log('LOAD FAILED:', err); await browser.close(); process.exit(2); }
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(0)} s; adapter/ep:`, await page.evaluate(() => window.basil.ep));
const r = await page.evaluate((max) => window.basil.run({ maxNew: max, think: false }), MAX);
console.log('run:', JSON.stringify(r).slice(0, 400));
await browser.close();
console.log('LIVE OK');
