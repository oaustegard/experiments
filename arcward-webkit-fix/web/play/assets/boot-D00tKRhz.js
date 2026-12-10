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
import{At as e,H as t,It as n,Vt as r,W as i,kt as a,un as o,zt as s}from"./frame-yield-Ci6ZZjFz.js";var c=`arcward.rim-scanner.v1`,l=25e3,u=2e3,d=5e4,f=180/Math.PI,p={great:{label:`Great Ring`,radiusM:153e9,widthM:16e8,circumferenceM:2*Math.PI*153e9,oceanFraction:.5,rimWallHeightM:102e3,seedFactor:1.13},small:{label:`Small Ring`,radiusM:5e6,widthM:32e4,circumferenceM:2*Math.PI*5e6,oceanFraction:.45,rimWallHeightM:102e3,seedFactor:1.71},bishop:{label:`Bishop Ring`,radiusM:1e6,widthM:5e5,circumferenceM:2*Math.PI*1e6,oceanFraction:.35,rimWallHeightM:102e3,seedFactor:2.37}};function m(e){return!Number.isFinite(e)||e===0?0:e}function h(e){return e<0?-e:e}function g(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function _(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=t/64,o=Number.isInteger(a)?r(n,a)*64:r(n,t)*64,s=Number.isFinite(o)?r(o,t):0,c=s+(Number.isFinite(i)?r(i,t):0);return m(r(Number.isFinite(c)?c:s,t))}function v(e,t){if(e!==`live`)return typeof e==`string`&&Object.hasOwn(p,e)?p[e]:p.great;if(!t||typeof t!=`object`||Array.isArray(t))return p.great;let n=Number.isFinite(t.radiusM)&&t.radiusM>1e3?t.radiusM:p.great.radiusM,r=Number.isFinite(t.widthM)&&t.widthM>1e3?t.widthM:p.great.widthM,i=Number.isFinite(t.circumferenceM)&&t.circumferenceM>1e3?t.circumferenceM:2*Math.PI*n,a=typeof t.seed==`bigint`?Number(t.seed&65535n):0;return{label:`Live (${t.name||t.ringClass||`Ring`})`,radiusM:n,widthM:r,circumferenceM:i,oceanFraction:s(g(t.oceanFraction,.5),0,.95),rimWallHeightM:Number.isFinite(t.rimWallHeightM)&&t.rimWallHeightM>1e3?t.rimWallHeightM:102e3,seedFactor:1+a%97*.013}}function y(e,t){return t?`RIMWALL`:e<=0?`OCEAN`:e<45?`COAST`:e<420?`STEPPE`:e<1100?`TIMBERLINE`:e<2200?`ALPINE`:`SPILL_PEAK`}function b(t,r,i){let a=i.widthM*.5-h(r);if(a<=2500)return{elevM:s(1-Math.max(0,a)/2500,0,1)*Math.min(8e3,i.rimWallHeightM*.08),nearRimwall:!0};let o=t*.001*i.seedFactor,c=r*.001*i.seedFactor,l=n(o*.075+c*.05)*950+e(c*.11-o*.04)*650,u=1-h(n(o*.24-c*.19)),d=u*u*1750,f=n(o*.72+c*.63)*160,p=(i.oceanFraction-.35)*900;return{elevM:m(l+d+f-p-120),nearRimwall:!1}}function x(t){let i=t&&typeof t==`object`&&!Array.isArray(t)?t:{},o=C(i.presetId)?i.presetId:`live`,c=v(o,i.spec&&typeof i.spec==`object`&&!Array.isArray(i.spec)?i.spec:void 0),p=m(s(g(i.rangeM,l),u,d)),x=g(i.headingRad,0),S=m(r(x*f,360)),w=i.pos&&typeof i.pos==`object`&&!Array.isArray(i.pos)?i.pos:void 0,T=w?_(w,c.circumferenceM):0,E=w?g(w.u,0):0,D=m(w?g(w.h,12):12),O=typeof i.heightAt==`function`?i.heightAt:void 0,k=e(x),A=n(x),j=p/47,M=[],N=1/0,P=-1/0,F=0,I=-90,L=0,R=`STEPPE`,z=0;for(let e=0;e<48;e+=1){let t=m(e*j),n=r(T+k*t,c.circumferenceM),i=E+A*t,o=b(n,i,c),s;if(O)try{s=O(n,i)}catch{s=void 0}let l=m(g(s,o.elevM)),u=m(t*t/(2*c.radiusM)),d=m(l+u),p=e===0?0:m((l-z)/Math.max(1,j)*100);z=l;let _=e===0?0:m(a(d-D,t)*f),v=y(l,o.nearRimwall);l<N&&(N=l),d>P&&(P=d),h(p)>h(F)&&(F=p),e>0&&_>I&&(I=_,L=t,R=v),M.push({index:e,distM:t,terrainM:l,curvatureRiseM:u,apparentHeightM:d,gradePct:p,losAngleDeg:_,biome:v})}let B=M[M.length-1];return{presetId:o,presetLabel:c.label,radiusM:c.radiusM,widthM:c.widthM,rangeM:p,headingDeg:S,observerElevM:D,endCurvatureRiseM:B?B.curvatureRiseM:0,steepestGradePct:m(F),horizonCrestAngleDeg:m(I<-89?0:I),horizonCrestDistM:m(L),horizonCrestBiome:R,minTerrainM:m(Number.isFinite(N)?N:0),maxApparentM:m(Number.isFinite(P)?P:0),samples:M}}function S(e){return e===`live`||e===`great`||e===`small`||e===`bishop`}function C(e){return S(e)}function w(e){let t={presetId:`live`,rangeM:l};try{let n=(e===void 0?globalThis.localStorage:e)?.getItem(c);if(typeof n!=`string`||n.length===0||n.length>4096)return t;let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return t;let i=r;return{presetId:Object.hasOwn(i,`presetId`)&&C(i.presetId)?i.presetId:t.presetId,rangeM:Object.hasOwn(i,`rangeM`)&&typeof i.rangeM==`number`&&Number.isFinite(i.rangeM)?m(s(i.rangeM,u,d)):t.rangeM}}catch{return t}}function T(e,t){try{let n=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0;(t===void 0?globalThis.localStorage:t)?.setItem(c,JSON.stringify({presetId:C(n?.presetId)?n.presetId:`live`,rangeM:m(s(g(n?.rangeM,l),u,d))}))}catch{}}var E=`http://www.w3.org/2000/svg`,D=`aw-rim-scanner-style`,O=new WeakMap,k=`
.aw-rim-scanner {
  position: fixed;
  top: auto;
  right: auto;
  left: 50%;
  transform: translateX(-50%);
  bottom: 16px;
  z-index: 19;
  width: min(392px, calc(100dvw - 32px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  border-radius: 12px;
  padding: 12px 14px;
  background: rgba(9, 15, 25, 0.92);
  color: #e2ecf8;
  border: 1px solid rgba(56, 189, 248, 0.32);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(10px);
  font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  pointer-events: auto;
}
.aw-rim-scanner[hidden],
.aw-rim-scanner[data-open='false'] {
  display: none;
}
html.aw-clean .aw-rim-scanner,
body.aw-clean .aw-rim-scanner,
.aw-clean .aw-rim-scanner,
.aw-ui.aw-clean .aw-rim-scanner,
body:has(.aw-ui.aw-clean) .aw-rim-scanner {
  display: none;
}
.aw-rs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.aw-rs-title {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #7dd3fc;
}
.aw-rs-crest {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(14, 116, 144, 0.3);
  color: #bae6fd;
}
.aw-rs-controls {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 6px;
}
.aw-rs-ranges {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 8px;
}
.aw-rs-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.86);
  color: #e2e8f0;
  border-radius: 6px;
  padding: 4px 6px;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.aw-rs-btn[aria-pressed='true'] {
  border-color: #38bdf8;
  background: rgba(14, 116, 144, 0.48);
  color: #f0f9ff;
  font-weight: 700;
}
.aw-rs-btn:focus-visible {
  outline: 2px solid #7dd3fc;
  outline-offset: 2px;
}
.aw-rs-svg {
  display: block;
  width: 100%;
  height: 96px;
  background: rgba(6, 10, 19, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 8px;
  margin-bottom: 8px;
}
.aw-rs-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 10px;
}
.aw-rs-row {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}
.aw-rs-k {
  color: #94a3b8;
}
.aw-rs-v {
  color: #f8fafc;
  font-weight: 600;
}
.aw-rs-status {
  margin-top: 7px;
  font-size: 10px;
  color: #cbd5e1;
}
@media (max-width: 680px) {
  .aw-rim-scanner {
    left: 10px;
    right: 10px;
    bottom: 10px;
    transform: none;
    width: auto;
    max-width: calc(100dvw - 20px);
    max-height: calc(100dvh - 24px);
    padding: 10px 12px;
  }
  .aw-rs-btn {
    min-height: 36px;
    min-width: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-rim-scanner,
  .aw-rim-scanner * {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-rim-scanner {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-rs-btn,
  .aw-rs-crest,
  .aw-rs-svg {
    border-color: ButtonText;
    color: CanvasText;
    background: Canvas;
  }
  .aw-rs-btn[aria-pressed='true'],
  .aw-rs-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function A(e,t,n,r){let i=e.createElement(t);return n&&(i.className=n),r!==void 0&&(i.textContent=r),i}function j(e,t,n){let r=e.createElementNS(E,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}function M(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.doc??globalThis.document,r=n.getElementById(D);!r&&n.head&&(r=n.createElement(`style`),r.id=D,r.textContent=k,n.head.appendChild(r)),O.set(n,(O.get(n)??0)+1);let i=!1,a=A(n,`aside`,`aw-rim-scanner`);a.setAttribute(`aria-label`,`Forward Topographic & Curvature Horizon Profiler`),a.dataset.panel=`rim-scanner`,a.dataset.open=`false`,a.hidden=!0;let o=A(n,`div`,`aw-rs-head`),s=A(n,`h2`,`aw-rs-title`,`Rim Scanner`),c=A(n,`span`,`aw-rs-crest`,`STEPPE`),l=A(n,`button`,`aw-rs-btn`,`×`);l.type=`button`,l.setAttribute(`aria-label`,`Close Rim Scanner (Alt+Shift+I)`),l.addEventListener(`click`,()=>t.onRequestClose?.()),o.append(s,c,l),a.appendChild(o);let u=A(n,`div`,`aw-rs-controls`),d=new Map;for(let[e,r]of[[`live`,`Live`],[`great`,`Great`],[`small`,`Small`],[`bishop`,`Bishop`]]){let i=A(n,`button`,`aw-rs-btn`,r);i.type=`button`,i.setAttribute(`aria-pressed`,e===`live`?`true`:`false`),i.addEventListener(`click`,()=>t.onSelectPreset?.(e)),u.appendChild(i),d.set(e,i)}a.appendChild(u);let f=A(n,`div`,`aw-rs-ranges`),p=new Map;for(let e of[5e3,15e3,25e3]){let r=A(n,`button`,`aw-rs-btn`,`${Math.round(e/1e3)} km`);r.type=`button`,r.setAttribute(`aria-pressed`,e===25e3?`true`:`false`),r.addEventListener(`click`,()=>t.onSelectRangeM?.(e)),f.appendChild(r),p.set(e,r)}a.appendChild(f);let h=j(n,`svg`,{viewBox:`0 0 280 96`,width:`280`,height:`96`,class:`aw-rs-svg`,"aria-hidden":`true`}),g=j(n,`line`,{x1:0,y1:72,x2:280,y2:72,stroke:`rgba(56,189,248,0.28)`,"stroke-dasharray":`3 3`,"stroke-width":1}),_=j(n,`path`,{d:`M 0 72 L 280 72`,fill:`none`,stroke:`#fbbf24`,"stroke-width":1.25,"stroke-dasharray":`4 2`}),v=j(n,`path`,{d:`M 0 72 L 280 72 L 280 96 L 0 96 Z`,fill:`rgba(56,189,248,0.2)`,stroke:`#38bdf8`,"stroke-width":2}),y=j(n,`circle`,{cx:140,cy:40,r:3.5,fill:`#facc15`});h.append(g,v,_,y),a.appendChild(h);let b=A(n,`div`,`aw-rs-stats`);function x(e){let t=A(n,`div`,`aw-rs-row`),r=A(n,`span`,`aw-rs-k`,e),i=A(n,`span`,`aw-rs-v`,`—`);return t.append(r,i),b.appendChild(t),i}let S=x(`Floor Rise`),C=x(`Max Grade`),w=x(`Horizon Crest`),T=x(`Heading`);a.appendChild(b);let E=A(n,`div`,`aw-rs-status`,`Alt+Shift+I toggles Rim Scanner.`);E.setAttribute(`role`,`status`),E.setAttribute(`aria-live`,`polite`),a.appendChild(E);let M=e=>{let t=e.code===`KeyI`&&e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey;e.code!==`Escape`&&!t&&(e.code!==`KeyH`||e.altKey||e.ctrlKey||e.metaKey)&&e.stopPropagation()};a.addEventListener(`keydown`,M),(t.container??n.body??n.documentElement)?.appendChild(a);let N=!1,P=null,F=null;function I(e){N=!!e,a.hidden=!N,a.dataset.open=N?`true`:`false`}function L(e){for(let[t,n]of d)n.setAttribute(`aria-pressed`,t===e.presetId?`true`:`false`);for(let[t,n]of p)n.setAttribute(`aria-pressed`,Math.abs(t-e.rangeM)<500?`true`:`false`);c.textContent=e.horizonCrestBiome,S.textContent=e.endCurvatureRiseM>=10?`${e.endCurvatureRiseM.toFixed(0)} m`:`${e.endCurvatureRiseM.toFixed(2)} m`,C.textContent=`${e.steepestGradePct.toFixed(1)}%`,w.textContent=`${e.horizonCrestAngleDeg.toFixed(2)}° @ ${(e.horizonCrestDistM/1e3).toFixed(1)}k`,T.textContent=`${m(e.headingDeg).toFixed(0)}°`;let t=Math.min(0,e.minTerrainM),n=Math.max(400,e.maxApparentM,e.endCurvatureRiseM),r=Math.max(100,n-t),i=e=>{let n=(e-t)/r;return Math.max(6,Math.min(90,90-n*82))},a=i(0);g.setAttribute(`y1`,a.toFixed(1)),g.setAttribute(`y2`,a.toFixed(1));let o=e.samples;if(o.length>0){let t=[],n=[],r=Math.max(1,o.length-1);for(let e=0;e<o.length;e+=1){let a=o[e];if(!a)continue;let s=e/r*280,c=i(a.curvatureRiseM),l=i(a.apparentHeightM);t.push(`${e===0?`M`:`L`} ${s.toFixed(1)} ${c.toFixed(1)}`),n.push(`${e===0?`M`:`L`} ${s.toFixed(1)} ${l.toFixed(1)}`)}_.setAttribute(`d`,t.join(` `)),n.push(`L 280 96 L 0 96 Z`),v.setAttribute(`d`,n.join(` `));let a=e.rangeM>0?e.horizonCrestDistM/e.rangeM:.5,s=o.find(t=>t.distM>=e.horizonCrestDistM)??o[o.length-1];y.setAttribute(`cx`,(Math.max(0,Math.min(1,a))*280).toFixed(1)),y.setAttribute(`cy`,i(s?s.apparentHeightM:0).toFixed(1))}(e.horizonCrestBiome!==P||e.presetId!==F)&&(P=e.horizonCrestBiome,F=e.presetId,E.textContent=`${e.presetLabel}: ${(e.rangeM/1e3).toFixed(0)} km horizon crest ${e.horizonCrestBiome} (${e.horizonCrestAngleDeg.toFixed(1)}°), floor rise ${e.endCurvatureRiseM.toFixed(1)} m.`)}function R(e){E.textContent=e}function z(){if(i)return;i=!0,a.removeEventListener(`keydown`,M),a.remove();let e=Math.max(0,(O.get(n)??1)-1);e===0?(O.delete(n),r?.remove()):O.set(n,e)}return{root:a,update:L,setVisible:I,isVisible:()=>N,setStatus:R,destroy:z}}function N(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean, .aw-clean`)!=null)return!0}catch{}return!1}function P(e){if(!e)return!1;if(t(e))return!0;if(typeof e.querySelector==`function`)try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function F(e,t=typeof document<`u`?document:void 0){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyI`||N(t)||P(t))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(i(e))return!0}}catch{}return!!(i(e.target)||t&&i(t.activeElement))}function I(e){try{return new URLSearchParams(e?.location?.search??``).get(`benchShot`)===`1`}catch{return!1}}function L(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,a=n.win??globalThis.window,s=n.raf??(typeof a?.requestAnimationFrame==`function`?a.requestAnimationFrame.bind(a):void 0),c=n.cancelRaf??(typeof a?.cancelAnimationFrame==`function`?a.cancelAnimationFrame.bind(a):void 0),u=!1,d=e?.spec,f;try{f=e?.readCurrentView?.()}catch{f=void 0}let p=f??{pos:{ts0:0,s:0,u:0,h:12},look:[0,0],timeS:0,mode:`fly`},m=w(n.storage),h=m.presetId,g=m.rangeM,_,v=()=>{try{return!!r?.hidden}catch{return!1}},y=M({doc:r,onSelectPreset(e){D(e)},onSelectRangeM(e){O(e)},onRequestClose(){k(!1)}});function b(){if(u)return;let t;try{t=e?.readLiveView?.()}catch{t=void 0}if(t)p={pos:t.pos,look:t.look,timeS:p.timeS,mode:p.mode};else{let t;try{t=e?.readCurrentView?.()}catch{t=void 0}t&&(p=t)}let n=x({spec:d,pos:p.pos,headingRad:Array.isArray(p.look)?p.look[0]:0,presetId:h,rangeM:g});y.update(n)}function C(){if(u||!y.isVisible()||v()||!s||_!==void 0)return;let e=()=>{_=void 0,u||!y.isVisible()||v()||(b(),C())};try{_=s(e)}catch{_=void 0}}function E(){let e=_;if(_=void 0,e!==void 0&&c)try{c(e)}catch{}}function D(e){if(!u&&S(e)){h=e,T({presetId:h,rangeM:g},n.storage);try{o.event(`rim_scanner.preset`,{presetId:h})}catch{}b()}}function O(e){u||(g=Number.isFinite(e)?e:l,T({presetId:h,rangeM:g},n.storage),b())}function k(e){if(u)return;let t=e??!y.isVisible();y.setVisible(t);try{o.event(`rim_scanner.toggle`,{visible:t})}catch{}t?(b(),C()):E()}let A=[];if(e?.sim&&typeof e.sim.on==`function`)try{A.push(e.sim.on(`view`,e=>{!u&&e&&typeof e==`object`&&(p={pos:e.pos,look:e.look,timeS:e.timeS,mode:e.mode},y.isVisible()&&!v()&&_===void 0&&b())}))}catch{}if(typeof e?.onRingChange==`function`)try{A.push(e.onRingChange(e=>{!u&&e&&typeof e==`object`&&(d=e.spec,y.isVisible()&&b())}))}catch{}let j=()=>{u||(v()?E():y.isVisible()&&(b(),C()))};if(r&&typeof r.addEventListener==`function`)try{r.addEventListener(`visibilitychange`,j),A.push(()=>{try{r.removeEventListener(`visibilitychange`,j)}catch{}})}catch{}let L=e=>{if(!u){if(e.code===`Escape`&&y.isVisible()){if(e.defaultPrevented||e.isComposing||e.keyCode===229||N(r)||P(r)||i(e.target)||r&&i(r.activeElement))return;k(!1)}else F(e,r)||(e.preventDefault(),k())}};if(a&&typeof a.addEventListener==`function`)try{a.addEventListener(`keydown`,L),A.push(()=>{try{a.removeEventListener(`keydown`,L)}catch{}})}catch{}(n.initialVisible??!I(a))&&(y.setVisible(!0),b(),C());function R(){if(!u){for(u=!0,E();A.length>0;)try{A.pop()?.()}catch{}try{y.destroy()}catch{}}}return{ui:y,toggle:k,setPreset:D,setRangeM:O,refresh:b,stop:R}}export{L as attachRimScanner};