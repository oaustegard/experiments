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
import{It as e}from"./src-DlZtHt8e.js";import{Kn as t,Wn as n,un as r}from"./frame-yield-Ci6ZZjFz.js";import{C as i,_ as a,b as o,v as s,y as c}from"./src-BAAQ4ZW8.js";import{a as l,i as u,n as d,o as f,r as p}from"./src-CBSex7a3.js";import{t as m}from"./shared-ring-context-SybA1S2w.js";var h=Object.freeze({});function g(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let n=l(e);if(n>0)return Math.min(12,n);let r=Math.floor(t);return Math.min(12,r%2==0?Math.floor(r/2):r)}let n=l(e);return n>0?Math.min(12,n):(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function _(e,r,i){if(!e||typeof e!=`object`||Array.isArray(e)||!r||typeof r!=`object`||i<=0||!Number.isFinite(r.ts0)||!Number.isFinite(r.s))return!1;if(l(e)>0)return u(e,r);let a=typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(a<=0)return!1;let o=n(r),s=Number.isFinite(o)?t(o,a):(()=>{let e=a/64;if(!(e>0)||!Number.isFinite(e))return 0;let n=t(t(r.ts0,e)*64+t(r.s,a),a);return Number.isFinite(n)?n:0})(),c=i*2;return Math.floor(s/a*c)%c%2==1}function v(e,t){let n=f(e),r=g(e),i=_(e,t,r);return{onOneillWindow:i,oneillPairCount:r,habitatLabel:e?.ends===`caps`?r<=0?`O'Neill Solid`:i?`O'Neill ${r}+${r} · Glass Skylight`:`O'Neill ${r}+${r} · Land Strip`:`Open Ring`,generatorId:n.generatorId,flavor:n.flavor,windScale:n.windScale,cloudBias:n.cloudBias,precipScale:n.precipScale,mistScale:n.mistScale}}function y(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||typeof e.querySelector==`function`&&(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null))return!0}catch{return!1}return!1}function b(e,t,n,r=t??h){if(!e||!t||!n||n.hidden||r===h||r!==t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||y(t))return!1;if(typeof t.querySelector==`function`)try{if(t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null)return!1}catch{return!1}let i=t.activeElement;if(!i)return!1;try{return i===n||typeof n.contains==`function`&&n.contains(i)}catch{return!1}}var x=`
.aw-weather-pill {
  position: fixed;
  right: 16px;
  top: 88px;
  left: auto;
  bottom: auto;
  z-index: 24;
  box-sizing: border-box;
  min-width: 236px;
  max-width: min(296px, calc(100dvw - 24px));
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(11, 15, 22, 0.88);
  color: #e2e8f0;
  backdrop-filter: blur(8px);
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  user-select: none;
  transition: border-color 180ms ease-out;
}
:where(body:has(.aw-p-help:not([hidden]), .aw-p-options:not([hidden]))) .aw-weather-pill:not(.aw-weather-hosted) {
  top: 148px;
}
:where(body:has(.aw-p-tool-dock:not([hidden]))) .aw-weather-pill:not(.aw-weather-hosted) {
  top: 196px;
}
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-options:not([hidden])):has(.aw-p-tool-dock:not([hidden]))) .aw-weather-pill:not(.aw-weather-hosted) {
  top: 204px;
}
.aw-weather-pill.aw-weather-hosted {
  position: static;
  flex: 0 0 auto;
  z-index: auto;
}
.aw-weather-pill.aw-weather-strike-pulse {
  border-color: rgba(186, 230, 253, 0.92);
}
.aw-weather-pill[hidden],
html.aw-clean .aw-weather-pill,
body.aw-clean .aw-weather-pill,
.aw-clean .aw-weather-pill,
body:has(.aw-ui.aw-clean) .aw-weather-pill,
.aw-clean .aw-weather-pill.aw-weather-hosted {
  display: none;
}
.aw-weather-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.aw-weather-head-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.aw-weather-title {
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #38bdf8;
}
.aw-weather-badge {
  font-weight: 600;
  font-size: 11px;
  color: #7ef2a6;
  white-space: nowrap;
}
.aw-weather-badge[data-severity="watch"] {
  color: #ffd07b;
}
.aw-weather-badge[data-severity="warning"] {
  color: #ff9f9f;
}
.aw-weather-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-weather-line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  margin: 2px 0;
}
.aw-weather-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #f8fafc;
  text-align: end;
}
.aw-weather-caption {
  margin-top: 6px;
  font-size: 11px;
  color: #fbbf24;
  min-height: 15px;
}
.aw-weather-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.aw-ui button.aw-weather-btn,
.aw-weather-btn {
  flex: 1;
  background: rgba(30, 41, 59, 0.9);
  color: #f8fafc;
  border: 1px solid rgba(148, 163, 184, 0.36);
  border-radius: 5px;
  padding: 4px 8px;
  font: 11px system-ui, sans-serif;
  cursor: pointer;
  white-space: nowrap;
}
.aw-ui button.aw-weather-btn[data-action="scan-front"],
.aw-weather-btn[data-action="scan-front"] {
  flex: 0 0 auto;
}
.aw-ui button.aw-weather-btn:hover:not(:disabled),
.aw-weather-btn:hover:not(:disabled) {
  border-color: #38bdf8;
}
.aw-ui button.aw-weather-btn:disabled,
.aw-weather-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-ui button.aw-weather-btn:focus-visible,
.aw-weather-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-weather-flash {
  position: fixed;
  inset: 0;
  z-index: 18;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(ellipse 68% 48% at var(--aw-flash-x, 58%) 16%, rgba(224, 242, 254, 0.44) 0%, rgba(186, 230, 253, 0.18) 46%, rgba(186, 230, 253, 0) 78%);
  transition: opacity 380ms cubic-bezier(0.16, 1, 0.3, 1);
}
.aw-weather-flash.aw-weather-flash-on {
  opacity: var(--aw-flash-peak, 0.85);
  transition: opacity 24ms linear;
}
html.aw-clean .aw-weather-flash,
body.aw-clean .aw-weather-flash,
.aw-clean .aw-weather-flash,
body:has(.aw-ui.aw-clean) .aw-weather-flash {
  display: none;
}
@media (max-width: 600px) {
  .aw-weather-pill:not(.aw-weather-hosted) {
    left: 12px;
    right: 12px;
    top: 64px;
    min-width: 0;
    width: calc(100dvw - 24px);
    max-width: calc(100dvw - 24px);
    max-height: calc(100dvh - 140px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .aw-ui button.aw-weather-btn,
  .aw-weather-btn {
    min-height: 32px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-weather-flash,
  .aw-weather-flash.aw-weather-flash-on {
    display: none;
    opacity: 0;
    transition: none;
  }
  .aw-weather-pill {
    transition: none;
  }
}
@media (forced-colors: active) {
  aside[data-panel="weather"] {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-weather-title,
  .aw-weather-badge,
  .aw-weather-badge[data-severity="watch"],
  .aw-weather-badge[data-severity="warning"],
  .aw-weather-meta,
  .aw-weather-val,
  .aw-weather-caption {
    color: CanvasText;
  }
  .aw-weather-btn,
  .aw-ui button.aw-weather-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-weather-btn:hover:not(:disabled),
  .aw-ui button.aw-weather-btn:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-weather-btn:disabled,
  .aw-ui button.aw-weather-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-weather-btn:focus-visible,
  .aw-ui button.aw-weather-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,S=1e3,C=16,w=6e4,T=300,E={ts0:0,s:0,u:0,h:0};function D(e){return Array.isArray(e?.flags)&&e.flags.includes(`weather`)}function O(e,t,n){return Math.max(t,Math.min(n,e))}function k(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function A(e){return!!e&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function j(e){return e===0?0:typeof e!=`number`||!Number.isFinite(e)||e<0?S:Math.min(w,Math.max(C,e))}function M(e){if(typeof e==`function`)try{e()}catch{}}function N(e){if(!e||typeof e!=`object`)return null;try{return m(e)}catch{return null}}function P(e){return y(e)}function F(t){let n=t.gravityG;return!Number.isFinite(n)||n<=0?e:8500/Math.max(.05,n)}function I(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||Math.abs(e)<1e-6&&Math.abs(t)<1e-6)return 0;let n=Math.atan2(t,e)*180/Math.PI%360;return n<0?n+360:n}function L(e,t,n){if(k(n.airDensity,1.2)<=.005)return 950;let r=k(e.atmosphere?.density,1),i=O(k(n.precipRate,0),0,1),o=O(k(n.cloudCover,0),0,1),s=O(k(n.stormCellDistM,5e4),0,1e5),c=s<=25e3?1-s/Math.max(1,a):0,l=Math.max(0,k(t,0))/Math.max(1,F(e)),u=1013.2+O((r-1)*14,-40,35),d=O(l*90,0,120),f=i*16+o*6+c*14;return O(u-d-f,880,1060)}function R(e,t,n,r,a={}){let o=a.active??!0,s=a.visible??!0,c=a.alertsMuted??!1,l=O(k(n.airDensity,0),0,10);if(l<=.005)return i({active:o,visible:s,pressureHpa:950,pressureTrend:`steady`,frontPhase:`vacuum`,precipKind:`none`,precipRate:0,windSpeedMps:0,windDirDeg:0,cloudCover:0,visibilityM:5e4,stormCellDistM:1e5,tempC:O(k(n.tempC,-40),-120,90),airDensity:0,alertsMuted:c})??{active:o,visible:s,pressureHpa:950,pressureTrend:`steady`,frontPhase:`vacuum`,precipKind:`none`,precipRate:0,windSpeedMps:0,windDirDeg:0,cloudCover:0,visibilityM:5e4,stormCellDistM:1e5,tempC:-40,airDensity:0,alertsMuted:c,forecastSummary:`Vacuum Ring`};let u=n.precipKind===`rain`||n.precipKind===`snow`||n.precipKind===`dust`?n.precipKind:`none`,d=O(k(n.precipRate,0),0,1),f=k(n.windS_mps,0),p=k(n.windU_mps,0),m=O(Math.hypot(f,p),0,120),h=I(f,p),g=O(k(n.cloudCover,0),0,1),_=O(k(n.visibilityM,2e4),10,5e4),y=O(k(n.stormCellDistM,5e4),0,1e5),b=O(k(n.tempC,18),-120,90),x=L(e,t.h,n),S=`steady`;if(r){let n=L(e,t.h,r)-x;n<=-.6?S=`falling`:n>=.6&&(S=`rising`)}S===`steady`&&y<=25e3&&d>.1&&(S=`falling`);let C=`clear`;y<=8e3||d>=.45?C=`squall`:S===`falling`||y<=25e3?C=`approaching`:S===`rising`&&g>.25&&(C=`clearing`);let w=v(e,t),T=i({active:o,visible:s,pressureHpa:x,pressureTrend:S,frontPhase:C,precipKind:u,precipRate:d,windSpeedMps:m,windDirDeg:h,cloudCover:g,visibilityM:_,stormCellDistM:y,tempC:b,airDensity:l,alertsMuted:c})??{active:o,visible:s,pressureHpa:x,pressureTrend:S,frontPhase:C,precipKind:u,precipRate:d,windSpeedMps:m,windDirDeg:h,cloudCover:g,visibilityM:_,stormCellDistM:y,tempC:b,airDensity:l,alertsMuted:c,forecastSummary:`Fair Sky`};return w.onOneillWindow&&C===`clear`&&u===`none`?{...T,forecastSummary:`Glass Skylight · Clear`}:T}function z(e,t){try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(c,{detail:t})):e.dispatchEvent({type:c,detail:t})}catch{}}function B(e,t={}){let n=t&&typeof t==`object`?t:{},i=n.doc??(typeof document<`u`?document:void 0),a=n.win??(typeof window<`u`?window:void 0),c=j(n.intervalMs),l=null;if(n.reducedMotion===void 0&&typeof a?.matchMedia==`function`)try{l=a.matchMedia(`(prefers-reduced-motion: reduce)`)}catch{l=null}let u=!1,f=n.dedupeWithWeatherFlag!==!1&&n.initialVisible===void 0&&D(e),m=n.initialVisible??!f,h=n.initialMuted??!1,g=e.spec,_=N(g),y=null,b=E,x=p(),S=p(),C=()=>n.reducedMotion??l?.matches??!1,w=e=>{y=e,i&&z(i,e)};function O(){if(u||(g!==e.spec&&(g=e.spec,_=N(g),y=null),!_||!g))return null;let t=null,n=null;try{t=e.readCurrentView?.()??null,n=t?null:e.readLiveView?.()??null}catch{t=null,n=null}let r=t?.pos??n?.pos??null,a=A(r)?r:E;b=a;let o=t&&Number.isFinite(t.timeS)?t.timeS:0;try{d(_,a,o,x),d(_,a,o+T,S)}catch{return null}let s=R(g,a,x,S,{active:m,visible:m&&!P(i),alertsMuted:h});return w(s),s}function k(){if(!u&&i){if(y){let e={...y,active:m,visible:m&&!P(i),alertsMuted:h};w(e)}else O()}}let F=()=>{u||k()},I=e=>{if(u||!e)return;let t=e.detail;if(t&&typeof t==`object`){if(t.action===`scan-front`){let e=O();e&&M(()=>r.event(`web.weather-hud.scan`,{phase:e.frontPhase,pressureHpa:Math.round(e.pressureHpa)}))}else t.action===`toggle-mute`&&(h=typeof t.muted==`boolean`?t.muted:!h,M(()=>r.event(`web.weather-hud.mute`,{muted:h})),k())}},L=()=>{u||k()},B=null;if((i?.documentElement||i?.body)&&typeof MutationObserver==`function`){B=new MutationObserver(()=>{u||k()});try{i.documentElement&&B.observe(i.documentElement,{attributes:!0,attributeFilter:[`class`]}),i.body&&i.body!==i.documentElement&&B.observe(i.body,{attributes:!0,attributeFilter:[`class`]})}catch{B=null}}i?.addEventListener(o,F),i?.addEventListener(s,I),l?.addEventListener?.(`change`,L);let V=e.onRingChange?.(e=>{!u&&e&&typeof e==`object`&&(g=e.spec,_=N(e.spec),y=null,O())}),H=c>0?setInterval(()=>{O()},c):null;return O(),{get visible(){return m&&!P(i)},get muted(){return h},get reducedMotion(){return C()},setVisible(e){u||(m=!!e,k())},toggleVisible(){return!u&&(m=!m,k(),m)},setMuted(e){u||(h=!!e,k())},sampleNow:O,getLatest:()=>y,getProfileContext:()=>v(g,b),stop(){u||(u=!0,m=!1,H!==null&&M(()=>clearInterval(H)),M(V),M(()=>B?.disconnect()),B=null,M(()=>l?.removeEventListener?.(`change`,L)),M(()=>i?.removeEventListener(o,F)),M(()=>i?.removeEventListener(s,I)),y=null,_=null,g=void 0,i&&z(i,{active:!1,visible:!1,precipKind:`none`,airDensity:1.2,alertsMuted:h}))}}}export{b as a,B as attachSynopticWeatherHud,R as buildSynopticWeatherDetail,v as i,x as n,y as r,h as t};