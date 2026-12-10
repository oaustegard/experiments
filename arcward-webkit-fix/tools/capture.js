// Usage: node capture.js <outdir> <url> <fakeF16:0|1> <seconds>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [outdir, url, fakeF16, secs] = process.argv.slice(2);
fs.mkdirSync(outdir, { recursive: true });
const HOOK = `;(()=>{const G=globalThis;if(!G.GPUDevice||G.__awcap)return;G.__awcap=1;
const FAKE=${fakeF16 === '1'};
const post=(o)=>{try{fetch('/__cap',{method:'POST',body:JSON.stringify(o)}).catch(()=>{})}catch{}};
const orig=GPUDevice.prototype.createShaderModule;
GPUDevice.prototype.createShaderModule=function(d){post({kind:'shader',label:d&&d.label,code:d&&d.code});
 if(FAKE&&d&&/enable f16;/.test(d.code))return orig.call(this,{...d,code:'@compute @workgroup_size(1) fn main(){}'});
 const m=orig.call(this,d);try{m.getCompilationInfo().then(ci=>{const e=ci.messages.filter(x=>x.type==='error');if(e.length)post({kind:'cerr',label:d.label,msgs:e.map(x=>x.lineNum+':'+x.message)})})}catch{};return m};
if(FAKE){const ra=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){if(d&&d.requiredFeatures)d={...d,requiredFeatures:[...d.requiredFeatures].filter(f=>f!=='shader-f16')};return ra.call(this,d).then(dev=>{const fs0=dev.features;const w={has:f=>f==='shader-f16'||fs0.has(f),forEach:(cb)=>{fs0.forEach(cb);cb('shader-f16')},get size(){return fs0.size+1},[Symbol.iterator]:function*(){yield*fs0;yield 'shader-f16'}};try{Object.defineProperty(dev,'features',{value:w})}catch{};return dev})};
 const af=Object.getOwnPropertyDescriptor(GPUAdapter.prototype,'features');Object.defineProperty(GPUAdapter.prototype,'features',{get(){const s=af.get.call(this);return{has:f=>f==='shader-f16'||s.has(f),forEach:s.forEach.bind(s),get size(){return s.size},[Symbol.iterator]:()=>s[Symbol.iterator]()}}})}
})();\n`;
(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
  const { devices } = require('playwright'); const ctx = await browser.newContext(process.env.MOBILE ? { ...devices['iPhone 15 Pro landscape'] } : { viewport: { width: 960, height: 540 } });
  const seen = new Set(); let n = 0; const log = fs.createWriteStream(path.join(outdir, 'events.log'));
  await ctx.route('**/__cap', async (route) => {
    try { const o = JSON.parse(route.request().postData() || '{}');
      if (o.kind === 'shader' && typeof o.code === 'string') { const h = crypto.createHash('sha1').update(o.code).digest('hex').slice(0, 10);
        if (!seen.has(h)) { seen.add(h); n++; const name = `${(o.label || 'nolabel').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 60)}__${h}.wgsl`; fs.writeFileSync(path.join(outdir, name), o.code); } }
      else log.write(JSON.stringify(o) + '\n'); } catch (e) { log.write('ERR ' + e + '\n'); }
    await route.fulfill({ status: 204, body: '' });
  });
  await ctx.route(/\/assets\/.*\.js(\?.*)?$/, async (route) => {
    const resp = await route.fetch(); const body = await resp.text();
    await route.fulfill({ response: resp, body: HOOK + body });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.write(`console.${m.type()}: ${m.text().slice(0, 500)}\n`); });
  page.on('pageerror', (e) => log.write('pageerror: ' + e + '\n'));
  page.on('worker', (w) => log.write('worker: ' + w.url() + '\n'));
  await page.goto(url, { waitUntil: 'load' });
  const t0 = Date.now(); let last = -1;
  while (Date.now() - t0 < (+secs) * 1000) { await page.waitForTimeout(5000); if (n !== last) { console.log(`t=${((Date.now() - t0) / 1000) | 0}s shaders=${n}`); last = n; } }
  await page.screenshot({ path: path.join(outdir, 'shot.png'), timeout: 60000 }).catch(e=>console.log('shot failed'));
  console.log('total unique shaders', n); await browser.close();
})();
