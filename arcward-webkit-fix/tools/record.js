// Usage: MOBILE=1 node record.js <outdir> <url> <fakeF16:0|1> <seconds>
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const [outdir, url, fakeF16, secs] = process.argv.slice(2);
fs.mkdirSync(outdir, { recursive: true });
const HOOK = `;(()=>{const G=globalThis;if(!G.GPUDevice||G.__awrec)return;G.__awrec=1;
const FAKE=${fakeF16 === '1'};const ids=new WeakMap();let nid=1;const wid=Math.random().toString(36).slice(2,6);
const idOf=o=>{if(!o||typeof o!=='object')return o;if(!ids.has(o))ids.set(o,wid+':'+(nid++));return ids.get(o)};
let q=[];const flush=()=>{if(!q.length)return;const b=q;q=[];try{fetch('/__rec',{method:'POST',body:JSON.stringify(b)}).catch(()=>{})}catch{}};setInterval(flush,300);
const rec=o=>{q.push(o);if(q.length>50)flush()};
const plain=(v,d=0)=>{if(v==null||typeof v!=='object')return v;if(d>8)return null;if(ids.has(v))return{$ref:ids.get(v)};if(Array.isArray(v)||ArrayBuffer.isView(v))return Array.from(v,x=>plain(x,d+1));const o={};for(const k in v){const x=v[k];if(typeof x==='function')continue;o[k]=plain(x,d+1)}return o};
const P=GPUDevice.prototype;
const wrap=(name,kind,pre)=>{const f=P[name];if(!f)return;P[name]=function(d){let dd=d;if(pre)dd=pre(d);const r=f.call(this,dd);
 const after=o=>{rec({kind,id:idOf(o),desc:plain(d)});return o};
 if(r&&typeof r.then==='function')return r.then(after,e=>{rec({kind,id:null,desc:plain(d),err:String(e)});throw e});return after(r)}};
const sm=P.createShaderModule;P.createShaderModule=function(d){const sub=FAKE&&/enable f16;/.test(d.code)?{...d,code:'@compute @workgroup_size(1) fn main(){}'}:d;const m=sm.call(this,sub);
 rec({kind:'shader',id:idOf(m),label:d.label,code:d.code});return m};
wrap('createBindGroupLayout','bgl');wrap('createPipelineLayout','pl');wrap('createRenderPipeline','rp');wrap('createRenderPipelineAsync','rp');
wrap('createComputePipeline','cp');wrap('createComputePipelineAsync','cp');wrap('createTexture','tex');wrap('createSampler','smp');
const cb=P.createBuffer;P.createBuffer=function(d){const b=cb.call(this,d);if(d.size>=(16<<20))rec({kind:'bigbuf',desc:plain(d)});return b};
const cfg=GPUCanvasContext.prototype.configure;GPUCanvasContext.prototype.configure=function(d){rec({kind:'configure',desc:plain(d)});return cfg.call(this,d)};
const ra=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){rec({kind:'requestDevice',desc:plain(d)});
 if(FAKE&&d&&d.requiredFeatures)d={...d,requiredFeatures:[...d.requiredFeatures].filter(f=>f!=='shader-f16')};
 return ra.call(this,d).then(dev=>{if(FAKE){const fs0=dev.features;const w={has:f=>f==='shader-f16'||fs0.has(f),forEach:cb=>{fs0.forEach(cb);cb('shader-f16')},get size(){return fs0.size+1},[Symbol.iterator]:function*(){yield*fs0;yield 'shader-f16'}};try{Object.defineProperty(dev,'features',{value:w})}catch{}}return dev})};
if(FAKE){const af=Object.getOwnPropertyDescriptor(GPUAdapter.prototype,'features');Object.defineProperty(GPUAdapter.prototype,'features',{get(){const s=af.get.call(this);return{has:f=>f==='shader-f16'||s.has(f),forEach:s.forEach.bind(s),get size(){return s.size},[Symbol.iterator]:()=>s[Symbol.iterator]()}}})}
})();\n`;
(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext(process.env.MOBILE ? { ...devices['iPhone 15 Pro landscape'] } : { viewport: { width: 960, height: 540 } });
  const out = fs.createWriteStream(path.join(outdir, 'trace.jsonl')); let n = 0;
  await ctx.route('**/__rec', async (route) => { try { for (const e of JSON.parse(route.request().postData() || '[]')) { out.write(JSON.stringify(e) + '\n'); n++; } } catch (e) {} await route.fulfill({ status: 204, body: '' }); });
  await ctx.route(/\/assets\/.*\.js(\?.*)?$/, async (route) => { const resp = await route.fetch(); const body = await resp.text(); await route.fulfill({ response: resp, body: HOOK + body }); });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load' });
  const t0 = Date.now(); while (Date.now() - t0 < (+secs) * 1000) { await page.waitForTimeout(10000); console.log(`t=${((Date.now() - t0) / 1000) | 0}s events=${n}`); }
  await page.waitForTimeout(1000); out.end(); await browser.close();
})();
