// Import the starter label files into the Sky Labeler extension in headless Chromium and check that each
// one loads with its answers and spike, and that its spike scores posts in the extension's own engine.
//   node run/import_check.mjs <extension-dir> [label ...]      (default: every out/*.label.json)
// Needs the network (bsky.app, public.api.bsky.app, austegard.com for the model). WebGPU runs on
// SwiftShader, so scoring takes a minute or two.
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const here = dirname(fileURLToPath(import.meta.url)), OUT = join(here, '../out');
const [extArg, ...want] = process.argv.slice(2);
const EXT = resolve(extArg);
const files = readdirSync(OUT).filter((f) => f.endsWith('.label.json') && (!want.length || want.includes(f.split('.')[0])));
const until = async (fn, ms, step = 1000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, step)); } };
let fail = 0;
const check = (name, ok, detail = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };

const profile = mkdtempSync(join(tmpdir(), 'skl-import-'));
const ctx = await chromium.launchPersistentContext(profile, {
  headless: true, channel: 'chromium', viewport: { width: 1440, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-vulkan-surface'],
});
try {
  const page = await ctx.newPage();
  await page.goto('https://bsky.app/', { waitUntil: 'domcontentloaded' });
  await page.getByText('Explore the app').click({ timeout: 20000 }).catch(() => {});
  const sidebar = () => page.frames().find((f) => f.url().startsWith('chrome-extension://'));
  await until(async () => sidebar() && sidebar().evaluate(() => globalThis.__sky?.posts.size > 5), 60000);
  const S = (fn, arg) => sidebar().evaluate(fn, arg);
  page.on('dialog', (d) => d.accept());
  for (const f of files) {
    const id = f.split('.')[0], j = JSON.parse(readFileSync(join(OUT, f), 'utf8'));
    const input = sidebar().locator('#importFile');
    await input.setInputFiles(join(OUT, f));
    // the sidebar asks before replacing a label of the same id, in its own dialog
    await sidebar().locator('#askDlg button[value="yes"]').first().click({ timeout: 3000 }).catch(() => {});
    const L = await until(() => S((id) => { const L = globalThis.__sky.labels().find((x) => x.id === id); return L?.spike && L.cases.length > 0 && { n: L.cases.length, multi: !!L.multi, test: L.stats?.test }; }, id), 20000);
    check(`${id}: imports with its answers and spike`, L && L.n === j.label.cases.length && L.multi === !!j.label.multi, JSON.stringify(L));
    await S((id) => { globalThis.__sky.settings.active = id; }, id);
    await page.keyboard.press(']'); await page.keyboard.press('[');
    const scored = await until(() => S((id) => { const L = globalThis.__sky.labels().find((x) => x.id === id), ps = [...globalThis.__sky.posts.values()].filter((p) => p.res?.[id]?.v === L.ver);
      return ps.length >= 3 && ps.slice(0, 3).map((p) => `${p.res[id].top} ${Math.round(100 * p.res[id].conf)}%: ${(p.state || '').slice(0, 50).replace(/\n/g, ' ')}`); }, id), 300000, 3000);
    check(`${id}: its spike scores posts in the extension`, !!scored, scored ? '\n    ' + scored.join('\n    ') : '');
  }
} finally {
  await ctx.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
