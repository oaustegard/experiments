;(()=>{const G=globalThis;if(G.__awfix)return;G.__awfix=1;
const IID=Math.random().toString(36).slice(2,6);
let bc=null;try{bc=new BroadcastChannel("awfix")}catch(e){}
const CTX=(typeof document==="undefined"?"worker:"+(G.name||"?"):"page")+"#"+IID;
const send=o=>{try{o.ctx=CTX;bc&&bc.postMessage(o)}catch(e){}};G.__awNote=msg=>send({k:"note",msg});
// Sound: the AudioContext's state, resume() and each worklet module, for the badge and the log.
// iOS plays Web Audio only when the ring/silent switch is on ring, unless the page asks for the
// "playback" audio session. The game resumes its audio on pointerdown, which WebKit on iOS does
// not count as a gesture that may start sound, so a touchend or click resumes any context still
// suspended.
if(typeof document!=="undefined"&&typeof AudioContext!=="undefined"){
let na=0;const au=(msg,x)=>{if(++na<=80)send(Object.assign({k:"audio",msg},x||{}))};
try{const s=navigator.audioSession;if(!s)au("navigator.audioSession absent");else{const t0=s.type;try{s.type="playback"}catch(e){}au("audio session type "+t0+" -> "+s.type)}}catch(e){au("audio session error "+e)}
const A=G.AudioContext;let nc=0;const ctxs=[];
const site=()=>{try{const f=[];for(const l of (new Error().stack||"").split("\n")){const m=l.match(/assets\/([^:?#)]+)/);if(m&&!/^rolldown-runtime/.test(m[1])&&f[f.length-1]!==m[1])f.push(m[1])}return f.length?" by "+f.slice(0,3).join(" < "):""}catch(e){return""}};
G.AudioContext=function(...args){const c=new A(...args),id="ac"+(++nc);c.__awId=id;ctxs.push(c);au(id+" created, "+c.state+", "+c.sampleRate+" Hz"+site(),{state:c.state});
c.addEventListener("statechange",()=>au(id+" "+c.state,{state:c.state}));
const r=c.resume.bind(c);c.__awResume=r;let nr=0;c.resume=()=>{c.__awWant=true;if(++nr<=3)au(id+" resume() called"+(G.event?" in "+G.event.type:"")+", "+c.state);return r().then(v=>{au(id+" resume() ok, "+c.state,{state:c.state});return v},e=>{au(id+" resume() failed: "+e,{state:c.state});throw e})};
try{const w=c.audioWorklet,am=w.addModule.bind(w);w.addModule=(u,o)=>am(u,o).then(v=>{au("worklet loaded "+String(u).split("/").pop(),{wok:1});return v},e=>{au("worklet failed "+String(u).split("/").pop()+": "+(e&&e.message||e),{wfail:1});throw e})}catch(e){}
return c};G.AudioContext.prototype=A.prototype;try{Object.setPrototypeOf(G.AudioContext,A)}catch(e){}
if(G.webkitAudioContext===A)G.webkitAudioContext=G.AudioContext;
const sp=A.prototype.suspend;A.prototype.suspend=function(...a){this.__awWant=false;return sp.apply(this,a)};
const unlock=e=>{for(const c of ctxs)if(c.state==="suspended"&&c.__awWant!==false){if((c.__awUn=(c.__awUn||0)+1)<=3)au(c.__awId+" resumed on "+e.type);c.__awResume().catch(()=>{})}};
addEventListener("touchend",unlock,{capture:true,passive:true});addEventListener("click",unlock,{capture:true,passive:true});
// Which on-screen controls a touch reaches, for checking the movement buttons from the log.
let ni=0;addEventListener("pointerdown",e=>{const t=e.target&&e.target.closest&&e.target.closest("button,[role=button],a");if(!t||++ni>60)return;send({k:"input",msg:"press "+((t.getAttribute("aria-label")||t.textContent||t.className||t.tagName)+"").trim().slice(0,40)})},{capture:true,passive:true});
}
if(typeof GPUDevice!=="undefined"){
// Shader and pipeline results for the badge.
const P=GPUDevice.prototype;const sm=P.createShaderModule;
P.createShaderModule=function(d){const m=sm.call(this,d);try{m.getCompilationInfo().then(ci=>{const e=ci.messages.filter(x=>x.type==="error");send({k:"shader",label:d&&d.label,ok:!e.length,err:e.map(x=>"L"+x.lineNum+": "+x.message).join("; ")})},()=>{})}catch(e){}return m};
for(const n of["createComputePipelineAsync","createRenderPipelineAsync"]){const f=P[n];if(f)P[n]=function(d){return f.call(this,d).then(p=>{send({k:"pipe",label:d&&d.label,ok:true});return p},e=>{send({k:"pipe",label:d&&d.label,ok:false,err:String(e&&e.message||e)});throw e})}}
// What each texture, view, query set and encoder is, so a failed encoder can be named.
const info=new WeakMap(),encDev=new WeakMap(),encPasses=new WeakMap();
const ct=P.createTexture;P.createTexture=function(d){const t=ct.call(this,d);try{const s=d.size,w=Array.isArray(s)?s.join("x"):s&&[s.width,s.height,s.depthOrArrayLayers].filter(x=>x!=null).join("x");info.set(t,(d.label||"?")+" "+d.format+" "+w+(d.sampleCount>1?" x"+d.sampleCount+"ms":"")+" u"+d.usage)}catch(e){}return t};
const ctxN=new WeakMap();let cN=0;const ctxDev=new WeakMap();
if(typeof GPUCanvasContext!=="undefined"){const C=GPUCanvasContext.prototype;const gc=C.getCurrentTexture;C.getCurrentTexture=function(){const t=gc.call(this);try{info.set(t,"canvas "+t.format+" "+t.width+"x"+t.height+" ctx"+(ctxN.get(this)||"?")+" configured on "+(ctxDev.get(this)||"?"))}catch(e){}return t};
const cf=C.configure;C.configure=function(c){try{let n=ctxN.get(this);if(!n)ctxN.set(this,n=++cN);const dv=did(c&&c.device);const prev=ctxDev.get(this);ctxDev.set(this,dv);const cv=this.canvas;send({k:"configure",canvasCtx:"ctx"+n,device:dv,previousDevice:prev||null,format:c&&c.format,size:cv?cv.width+"x"+cv.height:"?"})}catch(e){}return cf.call(this,c)}}
const cv=GPUTexture.prototype.createView;GPUTexture.prototype.createView=function(d){const v=cv.call(this,d);try{vfmt.set(v,(d&&d.format)||this.format);info.set(v,(d&&d.label?d.label+" of ":"view of ")+(info.get(this)||(this.label||"?")+" "+this.format))}catch(e){}return v};
const cq=P.createQuerySet;P.createQuerySet=function(d){const q=cq.call(this,d);try{info.set(q,(d.label||"?")+" "+d.type+" n"+d.count)}catch(e){}return q};
let devN=0;const devId=new WeakMap();const did=d=>{if(!d)return"?";let i=devId.get(d);if(!i)devId.set(d,i="dev"+(++devN));return i};
const ce=P.createCommandEncoder;P.createCommandEncoder=function(d){const e=ce.call(this,d);try{encDev.set(e,this);encPasses.set(e,[])}catch(x){}return e};
const E=GPUCommandEncoder.prototype;const nm=o=>o?info.get(o)||(o.label||"unlabelled"):null;
const vfmt=new WeakMap();const rbp=E.beginRenderPass;
const pass=(kind,d)=>{const o={kind,label:d&&d.label};try{if(d&&d.colorAttachments)o.color=[...d.colorAttachments].map(a=>a&&(nm(a.view)+(a.resolveTarget?" -> "+nm(a.resolveTarget):"")));if(d&&d.depthStencilAttachment)o.depth=nm(d.depthStencilAttachment.view);if(d&&d.timestampWrites)o.ts=nm(d.timestampWrites.querySet)+" "+d.timestampWrites.beginningOfPassWriteIndex+"/"+d.timestampWrites.endOfPassWriteIndex}catch(e){}return o};
const encViews=new WeakMap();
for(const n of["beginRenderPass","beginComputePass"]){const f=E[n];E[n]=function(d){try{const l=encPasses.get(this);if(l&&l.length<40)l.push(pass(n==="beginRenderPass"?"render":"compute",d));
if(n==="beginRenderPass"&&d&&viewProbes>0){let vs=encViews.get(this);if(!vs)encViews.set(this,vs=new Set());for(const a of(d.colorAttachments?[...d.colorAttachments]:[]))if(a&&a.view)vs.add(a.view);if(d.depthStencilAttachment&&d.depthStencilAttachment.view)vs.add(d.depthStencilAttachment.view)}}catch(e){}return f.call(this,d)}}
// For the first 20 encoders with render passes, draw into each attachment view on its own
// (never submitted) and report which views WebKit rejects.
let viewProbes=20;
function probeViews(dev,enc){const vs=encViews.get(enc);if(!vs||!vs.size||viewProbes<=0)return null;viewProbes--;const out=[];
for(const v of vs){const fmt=String(vfmt.get(v)||"");const depth=/depth|stencil/.test(fmt);dev.pushErrorScope("validation");
try{const e=ce.call(dev);const da={view:v};if(/depth/.test(fmt)){da.depthLoadOp="load";da.depthStoreOp="store"}if(/stencil/.test(fmt)){da.stencilLoadOp="load";da.stencilStoreOp="store"}
const p=rbp.call(e,depth?{colorAttachments:[],depthStencilAttachment:da}:{colorAttachments:[{view:v,loadOp:"load",storeOp:"store"}]});p.end();fin.call(e)}catch(x){}
out.push(dev.popErrorScope().then(err=>({view:nm(v),ok:!err,msg:err?String(err.message).slice(0,160):undefined}),x=>({view:nm(v),ok:false,msg:"pop: "+x})))}
return Promise.all(out)}
// The first 25 encoders that fail are reported with their passes; after that, errors go to the app as before.
let reports=0;const fin=E.finish;E.finish=function(d){const dev=encDev.get(this);if(!dev||(reports>=25&&viewProbes<=0))return fin.call(this,d);const passes=encPasses.get(this)||[],label=this.label;let views=null;try{views=probeViews(dev,this)}catch(x){}encViews.delete(this);dev.pushErrorScope("validation");let r;try{r=fin.call(this,d)}finally{dev.popErrorScope().then(async err=>{const vr=views?await views:null;if(vr)send({k:"viewprobe",encoderFailed:!!err,encoderDevice:did(dev),views:vr});if(err&&reports<25){reports++;send({k:"encerr",msg:String(err.message).slice(0,300),encoder:label,passes})}},()=>{})}return r};
// Probe timestamp queries the way Arcward's GPU timer uses them (one 256-slot set on a pass).
// If WebKit cannot back the set, hide the feature so the game does not time its frames.
async function probeTimestamps(dev){dev.pushErrorScope("validation");try{const q=cq.call(dev,{type:"timestamp",count:256,label:"awfix probe"});const e=ce.call(dev);const p=E.beginComputePass.call(e,{timestampWrites:{querySet:q,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}});p.end();fin.call(e);q.destroy()}catch(x){}const err=await dev.popErrorScope();return err?String(err.message):null}
const rd=GPUAdapter.prototype.requestDevice;GPUAdapter.prototype.requestDevice=function(d){return rd.call(this,d).then(async dev=>{try{const feats=[...dev.features];dev.addEventListener("uncapturederror",e=>send({k:"uncaptured",msg:String(e.error&&e.error.message).slice(0,600)}));dev.lost.then(i=>send({k:"lost",reason:i.reason,msg:i.message}));
let ts=null;if(dev.features.has("timestamp-query")){ts=await probeTimestamps(dev);if(ts){const s=new Set(dev.features);s.delete("timestamp-query");Object.defineProperty(dev,"features",{value:s,configurable:true})}}
send({k:"device",device:did(dev),label:d&&d.label,features:feats,timestampProbe:ts===null?(feats.includes("timestamp-query")?"ok":"no feature"):"FAILED: "+ts+" (feature hidden)"})}catch(e){send({k:"console",lv:"error",msg:"awfix device hook: "+e})}return dev})}}
if(typeof document==="undefined"&&typeof console!=="undefined"){for(const lv of["error","warn"]){const o=console[lv];if(typeof o!=="function")continue;console[lv]=function(...a){send({k:"console",lv,msg:a.map(x=>x instanceof Error?x.name+": "+x.message:typeof x==="string"?x:(()=>{try{return JSON.stringify(x)}catch(e){return String(x)}})()).join(" ").slice(0,1500)});return o.apply(this,a)}}}
})();
import{Gn as e,Nt as t,Vt as n,kt as r,qn as i,un as a}from"./frame-yield-Ci6ZZjFz.js";var o=180/Math.PI,s=[{id:`spill-mountain-rim-run`,title:`Spill-Mountain Rim Run`,ringClassHint:`great`,summary:`High-altitude dive along a great-ring escarpment into coastal air gates.`,goldS:42,silverS:56,bronzeS:75,gates:[{sFrac:0,uFrac:.35,hM:920,radiusM:90,label:`Summit Launch`},{sFrac:18e-5,uFrac:.42,hM:760,radiusM:85,label:`Ridge Saddle`},{sFrac:36e-5,uFrac:.52,hM:540,radiusM:85,label:`Basalt Chute`},{sFrac:54e-5,uFrac:.48,hM:310,radiusM:85,label:`Estuary Drop`},{sFrac:72e-5,uFrac:.38,hM:120,radiusM:95,label:`Sea Bar Finish`}]},{id:`arch-shadow-canyon-slalom`,title:`Arch-Shadow Canyon Slalom`,ringClassHint:`small`,summary:`Alternating S-curve valley slalom weaving under low bridge clouds.`,goldS:34,silverS:45,bronzeS:62,gates:[{sFrac:.12,uFrac:0,hM:140,radiusM:75,label:`Canyon Mouth`},{sFrac:.1204,uFrac:-.18,hM:185,radiusM:70,label:`Port Oxbow`},{sFrac:.1208,uFrac:.2,hM:210,radiusM:70,label:`Starboard Bend`},{sFrac:.1212,uFrac:-.14,hM:160,radiusM:70,label:`Mist Spire`},{sFrac:.1216,uFrac:0,hM:95,radiusM:80,label:`Delta Gate`}]},{id:`kzinti-sky-glider-climb`,title:`Kzinti Sky-Glider Thermal Climb`,ringClassHint:`small`,summary:`Ascending spiral from valley thermals up toward high arch overlook strata.`,goldS:46,silverS:60,bronzeS:80,gates:[{sFrac:.31,uFrac:-.05,hM:65,radiusM:80,label:`Thermal Entry`},{sFrac:.3103,uFrac:.12,hM:320,radiusM:85,label:`Updraft Core`},{sFrac:.3106,uFrac:-.08,hM:690,radiusM:90,label:`Cloud Shelf`},{sFrac:.3109,uFrac:.14,hM:1120,radiusM:95,label:`Anvil Crest`},{sFrac:.3112,uFrac:0,hM:1480,radiusM:105,label:`Zenith Overlook`}]},{id:`supersonic-chord-sprint`,title:`Supersonic Chord Sprint`,ringClassHint:`bishop`,summary:`Ring-seam crossing low-deck dash aligned straight along spinward azimuth.`,goldS:28,silverS:38,bronzeS:52,gates:[{sFrac:.9988,uFrac:0,hM:110,radiusM:90,label:`West Seam Gate`},{sFrac:.9994,uFrac:.04,hM:135,radiusM:85,label:`Boundary Shear`},{sFrac:0,uFrac:0,hM:150,radiusM:85,label:`Prime Datum s=0`},{sFrac:6e-4,uFrac:-.04,hM:130,radiusM:85,label:`Spinward Plume`},{sFrac:.0012,uFrac:0,hM:105,radiusM:95,label:`East Strip Finish`}]}];function c(e){return e===0?0:e}function l(e,t){return typeof e==`number`&&Number.isFinite(e)?c(e):t}function u(e){return s.find(t=>t.id===e)}function d(e){let t=e?.ringClass,n=s.find(e=>e.ringClassHint===t);if(n)return n;let r=s[0];if(!r)throw Error(`Expected at least one curated flight course`);return r}function f(e){if(e?.ends!==`caps`)return 0;let t=typeof e.bands==`number`&&Number.isFinite(e.bands),n=typeof e.generator==`string`?e.generator.trim().toLowerCase():``,r=t?Math.floor(e.bands):n===`oneill-banded-v1`?6:1;if(r<2)return 0;let i=r%2==0?r/2:r;return Math.min(12,Math.max(1,i))}function p(e,t){let r=n(l(e,0),1),i=f(t);if(i<=0)return c(r);let a=i*2,o=1/a,s=n(Math.floor(r*a),a);if(s%2==0)return c(r);let u=r-s*o,d=o*.15,p=u<o*.5?(s-1)*o+(o-d):(s+1)*o+d;return c(n(p,1))}function m(e,t){if(!Number.isFinite(t)||t<=0)return 0;let r=t/64,i=Number.isFinite(e.ts0)&&Number.isFinite(r)&&r>0?n(e.ts0,r)*64:0,a=Number.isFinite(i)?n(i,t):0,o=a+(Number.isFinite(e.s)?n(e.s,t):0);return c(n(Number.isFinite(o)?o:a,t))}function h(t,r,i){if(!Number.isFinite(i)||i<=0)return 0;let a=1e11;if(Math.abs(t.ts0)<=a&&Math.abs(r.ts0)<=a&&Math.abs(t.s)<=i*4&&Math.abs(r.s)<=i*4){let n=e(t,r,i);if(Number.isFinite(n))return c(n)}let o=m(t,i),s=m(r,i),l=n(s-o,i);return l>i*.5&&(l-=i),c(l)}function g(e,n){let r=n&&Number.isFinite(n.circumferenceM)&&n.circumferenceM>0?n.circumferenceM:31415926,a=n&&Number.isFinite(n.widthM)&&n.widthM>0?n.widthM*.5:16e4,o=n?.ends===`caps`&&Number.isFinite(n.radiusM)&&n.radiusM>20?n.radiusM*.88:1/0,s=[],u=null,d=0;for(let f=0;f<e.gates.length;f++){let m=e.gates[f];if(!m)continue;let g=p(l(m.sFrac,0),n)*r,_=Math.max(-a,Math.min(a,l(m.uFrac,0)*a)),v=Math.min(o,Math.max(5,l(m.hM,100))),y=i(g,r,_,v);if(u){let e=h(u,y,r),n=y.u-u.u,i=y.h-u.h,a=t(e,n);d+=t(a,i)}u=y,s.push({index:s.length,pos:{ts0:c(y.ts0),s:c(y.s),u:c(y.u),h:c(y.h)},radiusM:Math.max(10,l(m.radiusM,80)),label:m.label,cumulativeDistM:c(d)})}return s}function _(e,i,a){if(!e||!i?.pos||!Number.isFinite(e.ts0)||!Number.isFinite(e.s)||!Number.isFinite(e.u)||!Number.isFinite(e.h)||!Number.isFinite(i.pos.ts0)||!Number.isFinite(i.pos.s)||!Number.isFinite(i.pos.u)||!Number.isFinite(i.pos.h))return{distanceM:1/0,horizontalM:1/0,altitudeDeltaM:0,bearingDeg:0,passed:!1};let s=a&&Number.isFinite(a.circumferenceM)&&a.circumferenceM>0?a.circumferenceM:31415926,l=h(e,i.pos,s),u=c(i.pos.u-e.u),d=c(i.pos.h-e.h),f=c(t(l,u)),p=c(t(f,d));return{distanceM:p,horizontalM:f,altitudeDeltaM:d,bearingDeg:c(n(r(u,l)*o,360)),passed:Number.isFinite(p)&&p<=i.radiusM}}var v=`arcward.flight-trials.pb.v1`;function y(e,t){return!Number.isFinite(e)||e<=0?`none`:e<=t.goldS?`gold`:e<=t.silverS?`silver`:e<=t.bronzeS?`bronze`:`none`}function b(e,t=null){let n=typeof t==`number`&&Number.isFinite(t)?c(t):null;return{courseId:e,active:n!==null,finished:!1,startedAtS:n,elapsedS:0,nextGateIndex:0,splitsS:[],medal:`none`,isNewPb:!1}}function x(e,t,n,r,i,a){if(!e.active||e.finished||e.startedAtS===null||!Number.isFinite(t))return{next:e,passedGateIndex:-1,completedNow:!1};let o=c(Math.max(0,t-e.startedAtS));if(!n||e.nextGateIndex>=r)return{next:{...e,elapsedS:o},passedGateIndex:-1,completedNow:!1};let s=e.nextGateIndex,l=[...e.splitsS,o],u=s+1;if(!(u>=r))return{next:{...e,elapsedS:o,nextGateIndex:u,splitsS:l},passedGateIndex:s,completedNow:!1};let d=y(o,i),f=a===void 0||!Number.isFinite(a.bestTimeS)||o<a.bestTimeS;return{next:{...e,active:!1,finished:!0,elapsedS:o,nextGateIndex:u,splitsS:l,medal:d,isNewPb:f},passedGateIndex:s,completedNow:!0}}function S(e){return e===`gold`||e===`silver`||e===`bronze`||e===`none`}function C(e){let t=Object.create(null);try{let n=e===void 0?globalThis.localStorage:e;if(!n||typeof n.getItem!=`function`)return t;let r=n.getItem(v);if(!r||r.length>16384)return t;let i=JSON.parse(r);if(!i||typeof i!=`object`||Array.isArray(i))return t;let a=0;for(let[e,n]of Object.entries(i)){if(a>=32)break;if(!e||e===`__proto__`||e===`constructor`||e===`prototype`||!Object.hasOwn(i,e)||!n||typeof n!=`object`||Array.isArray(n))continue;let r=n,o=Object.hasOwn(r,`bestTimeS`)?r.bestTimeS:void 0;if(typeof o!=`number`||!Number.isFinite(o)||o<=0)continue;let s=Object.hasOwn(r,`medal`)?r.medal:void 0,l=S(s)?s:`none`,u=Object.hasOwn(r,`splitsS`)?r.splitsS:void 0,d=Array.isArray(u)?u:[],f=[];for(let e of d)typeof e==`number`&&Number.isFinite(e)&&e>=0&&f.length<32&&f.push(c(e));t[e]={courseId:e,bestTimeS:c(o),medal:l,splitsS:f},a++}return t}catch{return t}}function w(e,t){try{let n=t===void 0?globalThis.localStorage:t;if(!n||typeof n.setItem!=`function`)return!1;let r=Object.create(null),i=0;for(let[t,n]of Object.entries(e)){if(i>=32)break;if(!t||t===`__proto__`||t===`constructor`||t===`prototype`||!Object.hasOwn(e,t)||!n||!Number.isFinite(n.bestTimeS))continue;let a=Array.isArray(n.splitsS)?n.splitsS.filter(e=>typeof e==`number`&&Number.isFinite(e)&&e>=0).slice(0,32).map(e=>c(e)):[];r[t]={courseId:t,bestTimeS:c(n.bestTimeS),medal:S(n.medal)?n.medal:`none`,splitsS:a},i++}return n.setItem(v,JSON.stringify(r)),!0}catch{return!1}}var T=`http://www.w3.org/2000/svg`,E=`aw-flight-trials-style`,D=new WeakMap;function O(e){let t=D.get(e);if(t)t.count+=1;else{let t=e.createElement(`style`);t.setAttribute(`id`,E),t.textContent=k,e.head?.appendChild(t),D.set(e,{count:1,styleEl:t})}let n=!1;return()=>{if(n)return;n=!0;let t=D.get(e);if(t){if(t.count<=1){D.delete(e);try{t.styleEl.remove()}catch{}}else--t.count}}}var k=`
.aw-trials-root {
  box-sizing: border-box;
  position: fixed;
  left: 50%;
  top: 60px;
  transform: translateX(-50%);
  z-index: 22;
  max-width: calc(100vw - 16px);
  font: 13px/1.35 system-ui, -apple-system, sans-serif;
  color: #f4f6f8;
  pointer-events: none;
  display: grid;
  justify-items: center;
  gap: 0.45rem;
}
body:has(.aw-oneill-pill:not([hidden])) .aw-trials-root,
body:has(.aw-first-light:not([hidden])) .aw-trials-root {
  top: 108px;
}
.aw-trials-chip,
.aw-trials-drawer {
  box-sizing: border-box;
  pointer-events: auto;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(14, 18, 24, 0.92);
  border-radius: 10px;
}
.aw-trials-chip {
  padding: 0.4rem 0.65rem;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}
.aw-trials-drawer {
  width: min(27rem, calc(100vw - 24px));
  max-height: min(72dvh, 32rem);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0.8rem 0.95rem;
  display: grid;
  gap: 0.55rem;
}
.aw-trials-chip[hidden],
.aw-trials-drawer[hidden] {
  display: none;
}
.aw-trials-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.aw-trials-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.aw-trials-status {
  font-size: 0.8rem;
  color: #c9d4e0;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.aw-trials-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.aw-trials-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 0.25rem 0.55rem;
  cursor: pointer;
}
.aw-trials-btn[aria-pressed='true'] {
  background: #f2b33d;
  color: #101418;
  border-color: #f2b33d;
  font-weight: 600;
}
.aw-trials-btn:focus-visible {
  outline: 2px solid #f2b33d;
  outline-offset: 2px;
}
.aw-trials-svg {
  display: block;
  width: 100%;
  height: auto;
  background: rgba(255, 255, 255, 0.04);
  border-radius: 7px;
}
.aw-trials-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.25rem 0.65rem;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .aw-trials-chip {
    flex-wrap: wrap;
    justify-content: center;
  }
  .aw-trials-drawer {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    max-height: calc(100dvh - 156px);
    padding: 0.7rem 0.75rem;
  }
  .aw-trials-btn {
    min-height: 36px;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden])), body:has(.aw-toast.aw-show)) .aw-trials-drawer {
  max-height: min(62dvh, calc(100dvh - 220px));
}
@media (prefers-reduced-motion: reduce) {
  .aw-trials-root,
  .aw-trials-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-trials-chip,
  .aw-trials-drawer {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-trials-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-trials-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-trials-btn[aria-pressed='true'] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-trials-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
html.aw-clean .aw-trials-root,
body.aw-clean .aw-trials-root,
.aw-clean .aw-trials-root,
body:has(.aw-ui.aw-clean) .aw-trials-root {
  display: none;
}
`;function A(e,t,n){let r=e.createElementNS(T,`svg`);if(r.setAttribute(`viewBox`,`0 0 320 84`),r.setAttribute(`class`,`aw-trials-svg`),r.setAttribute(`role`,`img`),r.setAttribute(`aria-label`,`Course elevation profile across ${t.length} gates`),t.length===0)return r;let i=Math.max(1,t[t.length-1]?.cumulativeDistM??1),a=1/0,o=-1/0;for(let e of t)e.pos.h<a&&(a=e.pos.h),e.pos.h>o&&(o=e.pos.h);let s=Math.max(20,o-a),c=[],l=[];for(let e of t){let t=16+e.cumulativeDistM/i*288,n=70-(e.pos.h-a)/s*56;c.push(`${t.toFixed(1)},${n.toFixed(1)}`),l.push({x:t,y:n,index:e.index})}let u=e.createElementNS(T,`polyline`);u.setAttribute(`fill`,`none`),u.setAttribute(`stroke`,`#63c7b2`),u.setAttribute(`stroke-width`,`2`),u.setAttribute(`points`,c.join(` `)),r.appendChild(u);for(let t of l){let i=e.createElementNS(T,`circle`);i.setAttribute(`cx`,t.x.toFixed(1)),i.setAttribute(`cy`,t.y.toFixed(1)),i.setAttribute(`r`,t.index===n?`4.5`:`3`),i.setAttribute(`fill`,t.index<n?`#4db8a8`:t.index===n?`#f2b33d`:`#9fb0c2`),r.appendChild(i)}return r}function j(e,t,n,r){let i=e.createElement(t);for(let[e,t]of Object.entries(n))i.setAttribute(e,t);return r!==void 0&&(i.textContent=r),i}function M(e,t){let n=O(e),r=j(e,`div`,{class:`aw-trials-root`,"data-panel":`flight-trials`,"data-flight-trials":`root`}),i=e=>{(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.code!==`Escape`&&e.code!==`KeyH`)&&(!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyT`)&&e.stopPropagation()};r.addEventListener(`keydown`,i);let a=j(e,`div`,{class:`aw-trials-chip`}),o=j(e,`span`,{class:`aw-trials-status`,role:`status`,"aria-live":`polite`},`Trials Idle`),c=j(e,`button`,{type:`button`,class:`aw-trials-btn`,"aria-expanded":`false`},`Trials (Alt+Shift+T)`);c.addEventListener(`click`,()=>t.onToggleOpen()),a.append(c,o);let l=j(e,`section`,{class:`aw-trials-drawer`,role:`region`,"aria-label":`Ringworld Flight Time Trials`});l.hidden=!0;let u=j(e,`div`,{class:`aw-trials-header`}),d=j(e,`h2`,{class:`aw-trials-title`},`Flight Trials`),f=j(e,`button`,{type:`button`,class:`aw-trials-btn`,"aria-expanded":`true`},`Hide`);f.addEventListener(`click`,()=>t.onToggleOpen()),u.append(d,f);let p=j(e,`div`,{class:`aw-trials-row`}),m=j(e,`button`,{type:`button`,class:`aw-trials-btn`},`Start Run`);m.addEventListener(`click`,()=>t.onStartCourse());let h=j(e,`button`,{type:`button`,class:`aw-trials-btn`},`Reset`);h.addEventListener(`click`,()=>t.onResetRun()),p.append(m,h);let g=j(e,`div`,{class:`aw-trials-row`}),_=new Map;for(let n of s){let r=j(e,`button`,{type:`button`,class:`aw-trials-btn`,"aria-pressed":`false`},n.title);r.addEventListener(`click`,()=>t.onSelectCourse(n.id)),_.set(n.id,r),g.append(r)}let v=j(e,`div`,{class:`aw-trials-metrics`}),y=j(e,`span`,{},`Time: 0.0 s`),b=j(e,`span`,{},`Gate: 1 / 5`),x=j(e,`span`,{},`Range: --`),S=j(e,`span`,{},`PB: --`);v.append(y,b,x,S);let C=j(e,`div`,{});l.append(u,g,p,v,C),r.append(a,l),e.body?.appendChild(r);let w=!1,T=``,E=null,D=-1;return{sync(t){if(w)return;a.hidden=t.open,l.hidden=!t.open,c.setAttribute(`aria-expanded`,t.open?`true`:`false`),d.textContent=t.course.title;let n=Math.min(t.gates.length,t.run.nextGateIndex+1),r=t.gates[t.run.nextGateIndex];t.run.finished?o.textContent=`${t.run.elapsedS.toFixed(1)} s · ${t.run.medal.toUpperCase()}`:t.run.active?o.textContent=`Gate ${n}/${t.gates.length} · ${t.run.elapsedS.toFixed(1)} s`:o.textContent=`${t.course.title} (${t.gates.length} gates)`;for(let[e,n]of _)n.setAttribute(`aria-pressed`,t.course.id===e?`true`:`false`);t.open&&(y.textContent=`Time: ${t.run.elapsedS.toFixed(1)} s`,b.textContent=r?`Gate ${n}/${t.gates.length}: ${r.label}`:`Finished (${t.run.medal.toUpperCase()})`,x.textContent=Number.isFinite(t.gateTelemetry.distanceM)?`Range: ${Math.round(t.gateTelemetry.distanceM)} m · ${Math.round(t.gateTelemetry.bearingDeg)}°`:`Range: --`,S.textContent=t.pb?`PB: ${t.pb.bestTimeS.toFixed(1)} s (${t.pb.medal})`:`Gold <= ${t.course.goldS} s`,(T!==t.course.id||E!==t.gates||D!==t.run.nextGateIndex)&&(T=t.course.id,E=t.gates,D=t.run.nextGateIndex,C.replaceChildren(A(e,t.gates,t.run.nextGateIndex))))},dispose(){if(!w){w=!0,E=null;try{r.removeEventListener(`keydown`,i)}catch{}try{r.remove()}catch{}n()}}}}var N=`flight-trials`;function P(){return typeof performance<`u`&&typeof performance.now==`function`?performance.now()/1e3:0}function F(e){if(!e)return!1;try{return new URLSearchParams(e).get(`benchShot`)===`1`}catch{return!1}}function I(e){try{a.event(N,e)}catch{}}function L(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`role`)?.trim().toLowerCase();if(e===`textbox`||e===`searchbox`||e===`combobox`)return!0}catch{}let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=typeof t.type==`string`?t.type.toLowerCase():`text`;return e!==`button`&&e!==`checkbox`&&e!==`radio`&&e!==`range`}return!1}function R(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`dialog[open]`)!=null||e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}return!1}function z(e,t){if(L(e.target)||L(t?.activeElement))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)&&t.length>0&&L(t[0]))return!0}catch{}return!1}function B(e,t){if(!e||!t)return!0;let n=e.keyCode;return e.defaultPrevented||e.repeat||e.isComposing||n===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyT`||z(e,t)?!0:R(t)}function V(e,t){if(!e)return!1;let n=e.keyCode;return!(e.defaultPrevented||e.repeat||e.isComposing||n===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.code!==`Escape`||z(e,t)||R(t))}function H(e,t={}){let n=t.document??(typeof document<`u`?document:void 0),r=t.window??(typeof window<`u`?window:void 0),i=t.storage,a=t.nowS??P,o=d(e.spec),s=g(o,e.spec),c=b(o.id),l=t.initialOpen===!0,f=!1,p=C(i),m=()=>{let t;try{t=e.readCurrentView?.()??e.readLiveView?.()}catch{t=void 0}let n=s[c.nextGateIndex]??s[0];return n?_(t?.pos,n,e.spec):{distanceM:1/0,horizontalM:1/0,altitudeDeltaM:0,bearingDeg:0,passed:!1}};if(F(r?.location?.search)){let e=m();return{setOpen(){},toggleOpen(){},selectCourse(){return!1},startCourse(){},resetRun(){},stepAt(){},snapshot:()=>({open:!1,course:o,gates:s,run:c,gateTelemetry:e,pb:p[o.id]}),stop(){f=!0}}}let h,v=0,y=()=>{v!==0&&r&&typeof r.cancelAnimationFrame==`function`&&r.cancelAnimationFrame(v),v=0},S=()=>{f||v!==0||!l&&!c.active||n?.hidden||!r||typeof r.requestAnimationFrame!=`function`||(v=r.requestAnimationFrame(()=>{v=0,f||!l&&!c.active||n?.hidden||(E(a()),S())}))},T=(e=m())=>{h&&!f&&h.sync({open:l,course:o,gates:s,run:c,gateTelemetry:e,pb:p[o.id]})},E=e=>{if(f)return;let t=m();if(c.active&&!c.finished){let n=x(c,e,t.passed,s.length,o,p[o.id]);c=n.next,n.passedGateIndex>=0&&I({action:`gate`,courseId:o.id,gateIndex:n.passedGateIndex,elapsedS:Number(c.elapsedS.toFixed(3))}),n.completedNow&&(c.isNewPb&&(p[o.id]={courseId:o.id,bestTimeS:c.elapsedS,medal:c.medal,splitsS:c.splitsS},w(p,i)),I({action:`finish`,courseId:o.id,elapsedS:Number(c.elapsedS.toFixed(3)),medal:c.medal,isNewPb:c.isNewPb}))}T(t)},D=e=>{f||l===e||(l=e,I({action:l?`open`:`close`,courseId:o.id}),T(),l||c.active?S():y())},O=t=>{if(f)return!1;let n=u(t);return n?(o=n,s=g(o,e.spec),c=b(o.id),I({action:`select`,courseId:o.id}),T(),l||y(),!0):!1},k=(t=!0)=>{if(f)return;s=g(o,e.spec);let n=s[0];if(t&&n&&e.sim)try{e.sim.send({v:1,type:`teleport`,pos:n.pos,look:[0,-.05]})}catch{}c=b(o.id,a()),I({action:`start`,courseId:o.id}),T(),S()},A=()=>{f||(c=b(o.id),I({action:`reset`,courseId:o.id}),T(),l||y())};n&&(h=M(n,{onToggleOpen(){D(!l)},onSelectCourse(e){O(e)},onStartCourse(){k(!0)},onResetRun(){A()}}));let j=e=>{f||(l&&V(e,n)?(typeof e.preventDefault==`function`&&e.preventDefault(),D(!1)):e.code===`KeyT`&&(B(e,n)||(typeof e.preventDefault==`function`&&e.preventDefault(),D(!l))))},N=()=>{f||(n?.hidden?y():(l||c.active)&&S())};r?.addEventListener(`keydown`,j),n?.addEventListener?.(`visibilitychange`,N);let L=e.onRingChange?.(()=>{f||(s=g(o,e.spec),c.active&&(c=b(o.id),l||y()),T())});return T(),S(),{setOpen:D,toggleOpen(){D(!l)},selectCourse:O,startCourse:k,resetRun:A,stepAt:E,snapshot(){return{open:l,course:o,gates:s,run:c,gateTelemetry:m(),pb:p[o.id]}},stop(){if(!f){f=!0;try{y()}catch{}try{r?.removeEventListener(`keydown`,j)}catch{}try{n?.removeEventListener?.(`visibilitychange`,N)}catch{}try{L?.()}catch{}try{h?.dispose()}catch{}h=void 0}}}}export{H as attachFlightTrials};