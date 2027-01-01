// node run/page.cjs OUTDIR "w=390&h=844&phone=1" "query" step,step...   drives the real page on the software GPU and takes pictures
// steps: title | recital@SECONDS (jump into the recital) | midnight (strikes in 6 s) | play | wait:SECONDS | shot:NAME
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', 'web'), types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
  const br = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const o = new URLSearchParams(process.argv[3]), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  const cx = await br.newContext({ viewport: { width: +(o.get('w') || 800), height: +(o.get('h') || 500) }, deviceScaleFactor: 1, hasTouch: !!o.get('phone'), isMobile: !!o.get('phone') }), pg = await cx.newPage();
  pg.on('console', (m) => { if (!/relay|ERR_|Failed to load/.test(m.text())) console.log(m.text().slice(0, 500)); }); pg.on('pageerror', (e) => console.log('ERR', e.message, (e.stack || '').slice(0, 300)));
  await pg.route('**/relay.js', (r) => r.abort()); const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1); await pg.goto(`http://localhost:${srv.address().port}/?debug=1&${process.argv[4] || ''}`);
  await pg.waitForFunction('window.__stops', null, { timeout: 90000 }); console.log('ready', at());
  let n = 0; for (const s of (process.argv[5] || 'title').split(',')) {
    if (s.startsWith('wait:')) await pg.waitForTimeout(1000 * +s.slice(5));
    else if (s.startsWith('recital@')) await pg.evaluate((x) => { const b = [...document.querySelectorAll('button')].find((b) => /recital/i.test(b.textContent)); history.replaceState(0, '', location.search + '&at=' + x); window.__at = x; b.click(); }, s.slice(8));
    else if (s === 'midnight') await pg.evaluate(() => [...document.querySelectorAll('button')].find((b) => /midnight/i.test(b.textContent)).click());
    else if (s === 'play') await pg.evaluate(() => [...document.querySelectorAll('button')].find((b) => /yourself/i.test(b.textContent)).click());
    else if (s === 'eval') console.log(JSON.stringify(await pg.evaluate(() => { const s = window.__stops, v = s.view; return { t: s.timeline && +(s.ctx.currentTime - s.timeline.zero).toFixed(1), energy: s.energy.map((x) => +x.toFixed(2)), cur: v.cur && [v.cur.id, v.cur.w, v.cur.h, Math.round(v.quality(v.cur))], level: +s.organ.level.toFixed(4), rate: v.rate, rows: v.rows, slots: v.slots.length, inset: v.inset }; })));
    else { await pg.screenshot({ path: path.join(out, `${n++}-${s}.png`) }); console.log('picture', s, at()); }
  }
  await br.close(); srv.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
