// Headless check: serve web/ and the model folder on localhost, open the page with ?seed=1&ep=..., run the
// marbles question (no-think, stepwise) and compare against a Python-produced trace (trace.py).
//
//   node run.mjs [--ep wasm|webgpu] [--trace <trace.json>] [--models /home/user/basil-artifacts]
//                [--onnx basil1b_step_int4.onnx] [--max 256] [--loops N] [--headed]
// --loops N (1..11, default 4): load basil1b_step_int4_L{N}.onnx via ?loops=N; --trace then defaults to trace-marbles-seed1-L{N}.json
// (python trace.py --loops N --max-new-tokens ... --out that file). The answer-is-19 check only applies at the trained N=4.
// Prints the answer, passes, and whether per-pass tokens match. Exit 0 only if the answer is 19 and all passes match.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const LOOPS = +arg('loops', '4');
if (!(LOOPS >= 1 && LOOPS <= 11 && Number.isInteger(LOOPS))) { console.log('--loops must be an integer 1..11'); process.exit(2); }
const EP = arg('ep', 'wasm'), MODELS = arg('models', '/home/user/basil-artifacts');
// The WASM EP has no GatherBlockQuantized, so it needs the fp32-embedding variant (quantize.py --emb fp32) and its own trace.
const ONNX = arg('onnx', EP === 'wasm' ? 'basil1b_step_int4_embfp32.onnx' : 'basil1b_step_int4.onnx');   // the page appends _L{N} itself for N != 4
const TRACE = path.resolve(here, arg('trace', LOOPS !== 4 ? `trace-marbles-seed1-L${LOOPS}.json` : EP === 'wasm' ? 'trace-marbles-seed1-embfp32.json' : 'trace-marbles-seed1.json')), MAX = +arg('max', '256'), SEED = +arg('seed', '1');
const WEB = path.resolve(here, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const root = u.startsWith('/model/') ? MODELS : WEB, rel = u.startsWith('/model/') ? u.slice(7) : (u === '/' ? 'index.html' : u.slice(1));
  const f = path.join(root, rel);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': fs.statSync(f).size, 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const trace = JSON.parse(fs.readFileSync(TRACE, 'utf8'));
const flags = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--ignore-gpu-blocklist'];
const browser = await playwright.chromium.launch({ headless: !process.argv.includes('--headed'), args: flags });
const page = await browser.newPage();
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[page ' + m.type() + ']', m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
const url = `${base}/?seed=${SEED}&ep=${EP}&model=${encodeURIComponent(base + '/model')}&onnx=${ONNX}&loops=${LOOPS}&tok=${encodeURIComponent(base + '/model/hf/tokenizer/tokenizer.json')}`;
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.basilReady || window.basilError, null, { timeout: 600000 });
const err = await page.evaluate(() => window.basilError);
if (err) { console.log('LOAD FAILED:', err); await browser.close(); server.close(); process.exit(2); }
const gotLoops = await page.evaluate(() => [window.basil.loops(), window.basil.steps()]);
console.log(`page loops ${gotLoops[0]}, KV steps ${gotLoops[1]} (expected ${LOOPS}, ${2 + 5 * LOOPS + 7})`);
if (gotLoops[0] !== LOOPS || gotLoops[1] !== 2 + 5 * LOOPS + 7) { console.log('FAIL: loop count mismatch'); await browser.close(); server.close(); process.exit(1); }
console.log('adapter:', await page.textContent('#adapter'), '| loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's');
await page.fill('#prompt', trace.question);
await page.fill('#maxnew', String(MAX));
const tick = setInterval(async () => { try { console.log(`  ... ${((Date.now() - t0) / 1000).toFixed(0)} s, passes ${await page.textContent('#s-pass')}, ms/pass ${await page.textContent('#s-mpp')}`); } catch {} }, 60000);
const r = await page.evaluate((m) => window.basil.run({ trace: true, think: false, maxNew: m, mode: 'step' }), MAX);

clearInterval(tick);
// compare only the passes that ran (a short --max runs fewer blocks)
const want = trace.passes.slice(0, r.trace.length), got = r.trace.map((x) => x.token);
let exact = 0, firstBad = -1, posAgree = 0, posTotal = 0;
for (let i = 0; i < Math.min(want.length, got.length); i++) {
  const same = want[i].every((t, j) => t === got[i][j]);
  if (same) exact++; else if (firstBad < 0) firstBad = i;
  want[i].forEach((t, j) => { posTotal++; if (t === got[i][j]) posAgree++; });
}
const nums = r.text.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/g) || [];
const boxed = [...r.text.matchAll(/\\boxed\{\s*\$?(-?\d+(?:\.\d+)?)/g)].map((m) => m[1]);
const answer = (boxed.length ? boxed : nums).slice(-1)[0];
console.log('text:', JSON.stringify(r.text));
console.log('answer:', answer, LOOPS === 4 ? '(expected 19)' : `(loops=${LOOPS}: no expected answer)`);
console.log(`passes: ${r.passes} denoise + ${r.extendPasses} extend (python trace: ${trace.passes.length} denoise)`);
console.log(`per-pass tokens: ${exact}/${want.length} passes identical, ${posAgree}/${posTotal} positions agree` + (firstBad >= 0 ? `, first differing pass ${firstBad}` : ''));
console.log('text matches python:', r.text === trace.text, '| tokens match:', JSON.stringify(r.tokens) === JSON.stringify(trace.tokens));
const full = MAX >= 96 && LOOPS === 4;   // the marbles answer needs 3 blocks; a shorter run only checks the first blocks' passes
const ok = exact === want.length && got.length === want.length && (!full || Number(answer) === 19);
console.log(ok ? 'PASS' : 'FAIL');
await browser.close(); server.close();
process.exit(ok ? 0 : 1);
