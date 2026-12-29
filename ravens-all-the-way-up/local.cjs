// node local.cjs '{"w":480,"h":270,"ss":1,"N":30000,"T":30}' z1,z2,.. out-prefix
const { chromium } = require('playwright'); const fs = require('fs'); const http = require('http');
(async () => {
  const opt = JSON.parse(process.argv[2]), zs = process.argv[3].split(',').map(Number), pre = process.argv[4];
  const srv = http.createServer((q, r) => { r.setHeader('content-type', q.url.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(q.url.endsWith('.js') ? fs.readFileSync(__dirname + '/film.js') : '<!doctype html>'); }).listen(0);
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] });
  const p = await b.newPage(); p.on('console', (m) => console.log('>', m.text())); await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  const res = await p.evaluate(async ([opt, zs]) => {
    const { createFilm } = await import('/film.js'); const ad = await navigator.gpu.requestAdapter(); const L = ad.limits;
    const d = await ad.requestDevice({ requiredLimits: { maxBufferSize: L.maxBufferSize, maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage } });
    d.onuncapturederror = (e) => console.log('ERR ' + e.error.message.slice(0, 1500)); d.lost.then((e) => console.log('LOST ' + e.message));
    const f = await createFilm(d, opt); const out = [];
    for (const z of zs) { const t = performance.now(); const a = await f.frame(z, { subs: opt.subs || 1 }); console.log('z', z, (performance.now() - t).toFixed(0) + 'ms', [...await f.counts()].join(' '));
      const c = new OffscreenCanvas(f.w, f.h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a.buffer), f.w, f.h), 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); out.push(btoa(s)); }
    return out; }, [opt, zs]);
  res.forEach((r, i) => fs.writeFileSync(`${pre}-${i}.png`, Buffer.from(r, 'base64'))); await b.close(); srv.close();
})().catch((e) => { console.error(String(e).slice(0, 4000)); process.exit(1); });
