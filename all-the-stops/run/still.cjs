// node run/still.cjs out.png "shot=nave&spp=8&w=480&h=300"   renders one still on the software GPU
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
  const br = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader'] });
  const p = new URLSearchParams(process.argv[3]), pg = await br.newPage({ viewport: { width: +(p.get('w') || 480), height: +(p.get('h') || 300) } });
  pg.on('console', (m) => console.log(m.text().slice(0, 900))); pg.on('pageerror', (e) => { console.log('ERR', e.message); process.exit(1); });
  await pg.goto(`http://localhost:${srv.address().port}/run/still.html?${process.argv[3]}`); await pg.waitForFunction('window.done===true', null, { timeout: 560000 }); await pg.evaluate('new Promise(r=>requestAnimationFrame(()=>{draw();requestAnimationFrame(r)}))');
  await pg.screenshot({ path: process.argv[2] }); await br.close(); srv.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
