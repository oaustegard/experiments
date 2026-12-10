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
import{Bt as e,H as t,W as n,un as r,zt as i}from"./frame-yield-Ci6ZZjFz.js";var a=`arcward.boost-router.v1`,o=340.29,s={balanced:{thrust:4,boost:4,cooling:4},pursuit:{thrust:5,boost:6,cooling:1},"eco-cruise":{thrust:7,boost:2,cooling:3},"thermal-dump":{thrust:2,boost:2,cooling:8}},c={flycycle:{label:`Kzinti Flycycle`,baseCruiseMps:90,maxBoostMult:2.8,baseBurnS:8.5,baseRechargePctS:14,baseIspS:520,heatLoadFactor:1},shuttle:{label:`Personal Shuttle`,baseCruiseMps:420,maxBoostMult:3.1,baseBurnS:12,baseRechargePctS:11,baseIspS:2150,heatLoadFactor:1.15},skiff:{label:`Orbital Skiff`,baseCruiseMps:980,maxBoostMult:3.6,baseBurnS:16,baseRechargePctS:9.5,baseIspS:7400,heatLoadFactor:1.3}};function l(e){return!Number.isFinite(e)||e===0?0:e}function u(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function d(e){if(!e||typeof e!=`object`||Array.isArray(e))return{...s.balanced};let t=e,n=Object.hasOwn(t,`thrust`)?t.thrust:void 0,r=Object.hasOwn(t,`boost`)?t.boost:void 0,a=Object.hasOwn(t,`cooling`)?t.cooling:void 0,o=Math.trunc(i(u(n,4),0,8)),c=Math.trunc(i(u(r,4),0,8)),d=Math.trunc(i(u(a,4),0,8)),f=o+c+d,p=o,m=c,h=d,g=[`cooling`,`boost`,`thrust`],_=0;for(;f!==12&&_<36;){_+=1;let e=g[_%3]??`cooling`,t=e===`thrust`?p:e===`boost`?m:h;f<12&&t<8?(e===`thrust`?p+=1:e===`boost`?m+=1:h+=1,f+=1):f>12&&t>0&&(e===`thrust`?--p:e===`boost`?--m:--h,--f)}return{thrust:l(p),boost:l(m),cooling:l(h)}}function f(e,t,n){let r=d(e);if(t!==`thrust`&&t!==`boost`&&t!==`cooling`)return r;let a=n===1||n===-1?n:0;if(a===0)return r;let o=r[t],s=i(o+a,0,8);if(s===o)return r;let c=t===`thrust`?[`cooling`,`boost`]:t===`boost`?[`cooling`,`thrust`]:[`boost`,`thrust`],l={...r,[t]:s},u=o-s;for(let e of c){if(u===0)break;u<0&&l[e]>0?(--l[e],u+=1):u>0&&l[e]<8&&(l[e]+=1,--u)}return d(l)}function p(e){let t=d(e);for(let[e,n]of Object.entries(s))if(n.thrust===t.thrust&&n.boost===t.boost&&n.cooling===t.cooling)return e;return`custom`}function m(t){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:void 0,r=_(n?.craftClass)?n.craftClass:`flycycle`,a=c[r],s=d(n?.pips),f=p(s),m=s.thrust/8,h=s.boost/8,g=s.cooling/8,v=l(a.baseCruiseMps*(.55+.9*m)*(1+(a.maxBoostMult-1)*(.25+.75*h))),y=n?.craft&&typeof n.craft==`object`&&!Array.isArray(n.craft)?n.craft:null,b=y?i(u(y.airDensity,1),.05,2):1,x=l(v/(o*e(i(.75+.25*b,.7,1.2)))),S=l(a.baseBurnS*(.35+1.15*h)*(.75+.4*g)),C=l(a.baseRechargePctS*(.4+1.1*g+.35*h)),w=(.35+.75*h+.3*m)*a.heatLoadFactor,T=.25+1.15*g,E=l(i((T-w*.45)/T*100,0,100)),D=l(a.baseIspS*(.82+.22*m+.14*g)),O=`NOMINAL`;return E<30||s.cooling===0?O=`OVERHEAT_RISK`:E<52&&(O=`HOT`),{craftClass:r,craftLabel:a.label,profileId:f,pips:s,totalPips:s.thrust+s.boost+s.cooling,peakSpeedMps:v,peakMach:x,boostBurnS:S,rechargeRatePctPerS:C,thermalCeilingPct:E,effectiveIspS:D,regime:O}}function h(e){return e===`flycycle`||e===`shuttle`||e===`skiff`}function g(e){return typeof e==`string`&&Object.hasOwn(s,e)}function _(e){return h(e)}function v(e){let t={craftClass:`flycycle`,pips:{...s.balanced}};try{let n=(e===void 0?globalThis.localStorage:e)?.getItem(a);if(typeof n!=`string`||n.length===0||n.length>4096)return t;let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return t;let i=r;return{craftClass:Object.hasOwn(i,`craftClass`)&&_(i.craftClass)?i.craftClass:t.craftClass,pips:d(Object.hasOwn(i,`pips`)&&i.pips&&typeof i.pips==`object`&&!Array.isArray(i.pips)?i.pips:null)}}catch{return t}}function y(e,t){try{let n=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0;(t===void 0?globalThis.localStorage:t)?.setItem(a,JSON.stringify({craftClass:_(n?.craftClass)?n.craftClass:`flycycle`,pips:d(n?.pips)}))}catch{}}var b=`http://www.w3.org/2000/svg`,x=`aw-boost-router-style`,S=new WeakMap,C=`
.aw-boost-router {
  position: fixed;
  right: 16px;
  top: 210px;
  left: auto;
  bottom: auto;
  z-index: 19;
  width: min(368px, calc(100dvw - 32px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  border-radius: 12px;
  padding: 12px 14px;
  background: rgba(9, 14, 24, 0.92);
  color: #e2ecf8;
  border: 1px solid rgba(251, 146, 60, 0.34);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(10px);
  font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  pointer-events: auto;
}
.aw-boost-router[hidden],
.aw-boost-router[data-open='false'] {
  display: none;
}
html.aw-clean .aw-boost-router,
body.aw-clean .aw-boost-router,
.aw-clean .aw-boost-router,
.aw-ui.aw-clean .aw-boost-router,
body:has(.aw-ui.aw-clean) .aw-boost-router {
  display: none;
}
.aw-br-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.aw-br-title {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fdba74;
}
.aw-br-regime {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  border: 1px solid rgba(52, 211, 153, 0.52);
  background: rgba(6, 95, 70, 0.36);
  color: #a7f3d0;
}
.aw-br-regime[data-regime='HOT'] {
  border-color: rgba(251, 191, 36, 0.78);
  background: rgba(180, 83, 9, 0.38);
  color: #fde68a;
}
.aw-br-regime[data-regime='OVERHEAT_RISK'] {
  border-color: rgba(248, 113, 113, 0.85);
  background: rgba(153, 27, 27, 0.48);
  color: #fecaca;
}
.aw-br-crafts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 6px;
}
.aw-br-profiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  margin-bottom: 8px;
}
.aw-br-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.86);
  color: #e2e8f0;
  border-radius: 6px;
  padding: 3px 6px;
  font: inherit;
  font-size: 10px;
  cursor: pointer;
}
.aw-br-btn[aria-pressed='true'] {
  border-color: #fb923c;
  background: rgba(154, 52, 18, 0.45);
  color: #fff7ed;
  font-weight: 700;
}
.aw-br-btn:focus-visible {
  outline: 2px solid #fdba74;
  outline-offset: 2px;
}
.aw-br-pips {
  display: grid;
  gap: 5px;
  margin-bottom: 8px;
}
.aw-br-pip-row {
  display: grid;
  grid-template-columns: 62px 24px 1fr 24px 28px;
  align-items: center;
  gap: 5px;
  font-size: 11px;
}
.aw-br-pip-track {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 2px;
}
.aw-br-pip-seg {
  height: 8px;
  border-radius: 2px;
  background: rgba(148, 163, 184, 0.2);
}
.aw-br-pip-seg[data-on='true'] {
  background: #fb923c;
}
.aw-br-body {
  display: grid;
  grid-template-columns: 112px 1fr;
  gap: 10px;
  align-items: center;
}
.aw-br-svg {
  display: block;
  width: 112px;
  height: 76px;
  background: rgba(6, 10, 19, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 8px;
}
.aw-br-stats {
  display: grid;
  gap: 3px;
}
.aw-br-row {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}
.aw-br-k {
  color: #94a3b8;
}
.aw-br-v {
  color: #f8fafc;
  font-weight: 600;
}
.aw-br-status {
  margin-top: 7px;
  font-size: 10px;
  color: #cbd5e1;
}
@media (max-width: 680px) {
  .aw-boost-router {
    left: 10px;
    right: 10px;
    top: auto;
    bottom: 10px;
    width: auto;
    max-width: calc(100dvw - 20px);
    max-height: calc(100dvh - 24px);
    padding: 10px 12px;
  }
  .aw-br-btn {
    min-height: 36px;
    min-width: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-boost-router,
  .aw-boost-router * {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-boost-router {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-br-btn,
  .aw-br-regime,
  .aw-br-svg {
    border-color: ButtonText;
    color: CanvasText;
    background: Canvas;
  }
  .aw-br-pip-seg[data-on='true'] {
    forced-color-adjust: none;
    background: Highlight;
  }
  .aw-br-btn[aria-pressed='true'],
  .aw-br-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function w(e,t,n,r){let i=e.createElement(t);return n&&(i.className=n),r!==void 0&&(i.textContent=r),i}function T(e,t,n){let r=e.createElementNS(b,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}function E(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.doc??globalThis.document,r=n.getElementById(x);!r&&n.head&&(r=n.createElement(`style`),r.id=x,r.textContent=C,n.head.appendChild(r)),S.set(n,(S.get(n)??0)+1);let i=!1,a=w(n,`aside`,`aw-boost-router`);a.dataset.panel=`boost-router`,a.setAttribute(`aria-label`,`Ship & Kzinti Flycycle Power/Boost Pip Router`),a.dataset.open=`false`,a.hidden=!0;let o=w(n,`div`,`aw-br-head`),s=w(n,`h2`,`aw-br-title`,`Boost Router`),c=w(n,`span`,`aw-br-regime`,`NOMINAL`);c.dataset.regime=`NOMINAL`;let l=w(n,`button`,`aw-br-btn`,`×`);l.type=`button`,l.setAttribute(`aria-label`,`Close Boost Router (Alt+Shift+J)`),l.addEventListener(`click`,()=>t.onRequestClose?.()),o.append(s,c,l),a.appendChild(o);let u=w(n,`div`,`aw-br-crafts`),d=new Map;for(let[e,r]of[[`flycycle`,`Flycycle`],[`shuttle`,`Shuttle`],[`skiff`,`Skiff`]]){let i=w(n,`button`,`aw-br-btn`,r);i.type=`button`,i.setAttribute(`aria-pressed`,e===`flycycle`?`true`:`false`),i.addEventListener(`click`,()=>t.onSelectCraftClass?.(e)),u.appendChild(i),d.set(e,i)}a.appendChild(u);let f=w(n,`div`,`aw-br-profiles`),p=new Map;for(let[e,r]of[[`balanced`,`Balanced`],[`pursuit`,`Pursuit`],[`eco-cruise`,`Eco`],[`thermal-dump`,`Dump`]]){let i=w(n,`button`,`aw-br-btn`,r);i.type=`button`,i.setAttribute(`aria-pressed`,e===`balanced`?`true`:`false`),i.addEventListener(`click`,()=>t.onSelectProfile?.(e)),f.appendChild(i),p.set(e,i)}a.appendChild(f);let m=w(n,`div`,`aw-br-pips`),h=new Map;for(let[e,r]of[[`thrust`,`THRUST`],[`boost`,`BOOST`],[`cooling`,`COOL`]]){let i=w(n,`div`,`aw-br-pip-row`),a=w(n,`span`,`aw-br-k`,r),o=w(n,`button`,`aw-br-btn`,`-`);o.type=`button`,o.setAttribute(`aria-label`,`Decrease ${r} pips`),o.addEventListener(`click`,()=>t.onAdjustPip?.(e,-1));let s=w(n,`div`,`aw-br-pip-track`),c=[];for(let e=0;e<8;e+=1){let t=w(n,`span`,`aw-br-pip-seg`);t.dataset.on=e<4?`true`:`false`,s.appendChild(t),c.push(t)}let l=w(n,`button`,`aw-br-btn`,`+`);l.type=`button`,l.setAttribute(`aria-label`,`Increase ${r} pips`),l.addEventListener(`click`,()=>t.onAdjustPip?.(e,1));let u=w(n,`span`,`aw-br-v`,`4/8`);i.append(a,o,s,l,u),m.appendChild(i),h.set(e,{segs:c,countEl:u})}a.appendChild(m);let g=w(n,`div`,`aw-br-body`),_=T(n,`svg`,{viewBox:`0 0 112 76`,width:`112`,height:`76`,class:`aw-br-svg`,"aria-hidden":`true`});_.appendChild(T(n,`line`,{x1:8,y1:20,x2:104,y2:20,stroke:`rgba(248,113,113,0.45)`,"stroke-dasharray":`3 2`,"stroke-width":1}));let v=T(n,`path`,{d:`M 8 68 Q 56 36 104 28`,fill:`none`,stroke:`#fb923c`,"stroke-width":2.25}),y=T(n,`circle`,{cx:60,cy:40,r:3.5,fill:`#34d399`});_.append(v,y);let b=w(n,`div`,`aw-br-stats`);function E(e){let t=w(n,`div`,`aw-br-row`),r=w(n,`span`,`aw-br-k`,e),i=w(n,`span`,`aw-br-v`,`—`);return t.append(r,i),b.appendChild(t),i}let D=E(`Peak Mach`),O=E(`Burn / Chg`),k=E(`Thermal Mgn`),A=E(`Eff Isp`);g.append(_,b),a.appendChild(g);let j=w(n,`div`,`aw-br-status`,`Alt+Shift+J toggles Boost Router.`);j.setAttribute(`role`,`status`),j.setAttribute(`aria-live`,`polite`),a.appendChild(j);let M=e=>{let t=e.code===`KeyJ`&&e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey;e.code!==`Escape`&&!t&&(e.code!==`KeyH`||e.altKey||e.ctrlKey||e.metaKey)&&e.stopPropagation()};a.addEventListener(`keydown`,M),(t.container??n.body??n.documentElement)?.appendChild(a);let N=!1,P=null,F=null;function I(e){N=!!e,a.hidden=!N,a.dataset.open=N?`true`:`false`}function L(e){for(let[t,n]of d)n.setAttribute(`aria-pressed`,t===e.craftClass?`true`:`false`);for(let[t,n]of p)n.setAttribute(`aria-pressed`,t===e.profileId?`true`:`false`);for(let t of[`thrust`,`boost`,`cooling`]){let n=h.get(t),r=e.pips[t];n&&(n.countEl.textContent=`${r}/8`,n.segs.forEach((e,t)=>{e.dataset.on=t<r?`true`:`false`}))}c.textContent=e.regime,c.dataset.regime=e.regime,D.textContent=`M ${e.peakMach.toFixed(2)} (${e.peakSpeedMps.toFixed(0)} m/s)`,O.textContent=`${e.boostBurnS.toFixed(1)}s / ${e.rechargeRatePctPerS.toFixed(0)}%/s`,k.textContent=`${e.thermalCeilingPct.toFixed(0)}%`,A.textContent=`${e.effectiveIspS.toFixed(0)} s`;let t=68-Math.max(8,Math.min(54,(100-e.thermalCeilingPct)/100*56)),n=68-(68-t)*.65;v.setAttribute(`d`,`M 8 68 Q 56 ${n.toFixed(1)} 104 ${t.toFixed(1)}`),v.setAttribute(`stroke`,e.regime===`OVERHEAT_RISK`?`#f87171`:`#fb923c`);let r=8+e.pips.boost/8*96,i=68-(100-e.thermalCeilingPct)/100*50;y.setAttribute(`cx`,r.toFixed(1)),y.setAttribute(`cy`,i.toFixed(1)),y.setAttribute(`fill`,e.regime===`NOMINAL`?`#34d399`:e.regime===`HOT`?`#fbbf24`:`#ef4444`),(e.regime!==P||e.profileId!==F)&&(P=e.regime,F=e.profileId,j.textContent=`${e.craftLabel} (${e.profileId}): Mach ${e.peakMach.toFixed(2)}, thermal margin ${e.thermalCeilingPct.toFixed(0)}% (${e.regime}).`)}function R(e){j.textContent=e}function z(){if(i)return;i=!0,a.removeEventListener(`keydown`,M),a.remove();let e=Math.max(0,(S.get(n)??1)-1);e===0?(S.delete(n),r?.remove()):S.set(n,e)}return{root:a,update:L,setVisible:I,isVisible:()=>N,setStatus:R,destroy:z}}function D(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean, .aw-clean`)!=null)return!0}catch{}return!1}function O(e){if(!e)return!1;if(t(e))return!0;if(typeof e.querySelector==`function`)try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function k(e,t=typeof document<`u`?document:void 0){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyJ`||D(t)||O(t))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(n(e))return!0}}catch{}return!!(n(e.target)||t&&n(t.activeElement))}function A(e){try{return new URLSearchParams(e?.location?.search??``).get(`benchShot`)===`1`}catch{return!1}}function j(e,t={}){let i=t&&typeof t==`object`&&!Array.isArray(t)?t:{},a=i.doc??globalThis.document,o=i.win??globalThis.window,c=i.raf??(typeof o?.requestAnimationFrame==`function`?o.requestAnimationFrame.bind(o):void 0),l=i.cancelRaf??(typeof o?.cancelAnimationFrame==`function`?o.cancelAnimationFrame.bind(o):void 0),u=!1,d=null,p=v(i.storage),_=p.craftClass,b=p.pips,x,S=()=>{try{return!!a?.hidden}catch{return!1}},C=E({doc:a,onSelectCraftClass(e){N(e)},onSelectProfile(e){P(e)},onAdjustPip(e,t){F(e,t)},onRequestClose(){I(!1)}});function w(){if(u)return;let e=m({craftClass:_,pips:b,craft:d});C.update(e)}function T(){if(u||!C.isVisible()||S()||!c||x!==void 0)return;let e=()=>{x=void 0,u||!C.isVisible()||S()||(w(),T())};try{x=c(e)}catch{x=void 0}}function j(){let e=x;if(x=void 0,e!==void 0&&l)try{l(e)}catch{}}function M(){y({craftClass:_,pips:b},i.storage),w()}function N(e){if(!u&&h(e)){_=e;try{r.event(`boost_router.craft`,{craftClass:_})}catch{}M()}}function P(e){if(!u&&g(e)){b={...s[e]};try{r.event(`boost_router.profile`,{profileId:e})}catch{}M()}}function F(e,t){u||(b=f(b,e,t),M())}function I(e){if(u)return;let t=e??!C.isVisible();C.setVisible(t);try{r.event(`boost_router.toggle`,{visible:t})}catch{}t?(w(),T()):j()}let L=[];if(e?.sim&&typeof e.sim.on==`function`)try{L.push(e.sim.on(`craft`,e=>{u||!e||typeof e!=`object`||Array.isArray(e)||(d=e,e.tier===`ship`&&_===`flycycle`&&(_=`shuttle`),C.isVisible()&&!S()&&x===void 0&&w())}))}catch{}let R=()=>{u||(S()?j():C.isVisible()&&(w(),T()))};if(a&&typeof a.addEventListener==`function`)try{a.addEventListener(`visibilitychange`,R),L.push(()=>{try{a.removeEventListener(`visibilitychange`,R)}catch{}})}catch{}let z=e=>{if(!u){if(e.code===`Escape`&&C.isVisible()){if(e.defaultPrevented||e.isComposing||e.keyCode===229||D(a)||O(a)||n(e.target)||a&&n(a.activeElement))return;I(!1)}else k(e,a)||(e.preventDefault(),I())}};if(o&&typeof o.addEventListener==`function`)try{o.addEventListener(`keydown`,z),L.push(()=>{try{o.removeEventListener(`keydown`,z)}catch{}})}catch{}(i.initialVisible??!A(o))&&(C.setVisible(!0),w(),T());function B(){if(!u){for(u=!0,j();L.length>0;)try{L.pop()?.()}catch{}try{C.destroy()}catch{}}}return{ui:C,toggle:I,setCraftClass:N,setProfile:P,adjustChannel:F,refresh:w,stop:B}}export{j as attachBoostRouter};