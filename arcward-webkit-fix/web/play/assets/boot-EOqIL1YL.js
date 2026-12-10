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
import{un as e}from"./frame-yield-Ci6ZZjFz.js";import{Jn as t}from"./src-B7L4aCzj.js";import{ht as n}from"./src-CBSex7a3.js";import{a as r,i,o as a,r as o,s,t as c}from"./target-DCfUVvRB.js";var l=80,u=220,d=12,f=`aw-quick-jump-style`,p=`
.aw-qj-btn {
  position: fixed;
  right: 16px;
  bottom: 58px;
  z-index: 20;
  box-sizing: border-box;
  padding: 8px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 200, 114, 0.45);
  background: rgba(10, 13, 20, 0.88);
  color: #f3f6fb;
  font: 500 13px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: background-color 140ms ease, border-color 140ms ease;
}
.aw-qj-btn:hover {
  background: rgba(24, 32, 48, 0.94);
  border-color: #ffc872;
}
.aw-qj-btn[aria-pressed="true"] {
  background: rgba(48, 36, 14, 0.94);
  border-color: #ffc872;
  color: #fff6e0;
}
.aw-qj-btn[aria-pressed="true"]:hover {
  background: rgba(62, 46, 18, 0.96);
  border-color: #ffe0a3;
}
.aw-qj-btn:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
.aw-qj-btn--hosted {
  position: static;
  right: auto;
  bottom: auto;
  z-index: auto;
  pointer-events: auto;
  flex: 0 0 auto;
  align-self: flex-end;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) > .aw-qj-btn:not(.aw-qj-btn--hosted) {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) > .aw-qj-btn:not(.aw-qj-btn--hosted) {
  bottom: 148px;
}
:where(body:has(.aw-toast.aw-show)) > .aw-qj-btn:not(.aw-qj-btn--hosted) {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) > .aw-qj-btn:not(.aw-qj-btn--hosted) {
  bottom: 168px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) > .aw-qj-btn:not(.aw-qj-btn--hosted) {
  bottom: 196px;
}
.aw-qj-overlay {
  position: fixed;
  inset: 0;
  cursor: crosshair;
  pointer-events: auto;
  user-select: none;
}
.aw-qj-overlay[hidden] {
  display: none;
}
.aw-qj-reticle {
  position: fixed;
  width: 28px;
  height: 28px;
  margin-left: -14px;
  margin-top: -14px;
  border-radius: 50%;
  border: 2px solid #ffc872;
  box-shadow: 0 0 0 1px rgba(10, 13, 20, 0.9), inset 0 0 0 1px rgba(10, 13, 20, 0.9);
  pointer-events: none;
}
.aw-qj-badge {
  position: fixed;
  box-sizing: border-box;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 200, 114, 0.45);
  background: rgba(10, 13, 20, 0.92);
  color: #f3f6fb;
  font: 500 12px/1.3 system-ui, -apple-system, sans-serif;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
}
.aw-qj-veil {
  position: fixed;
  inset: 0;
  z-index: 16;
  background: #0a0d14;
  opacity: 0;
  pointer-events: none;
}
html.aw-clean .aw-qj-btn,
body.aw-clean .aw-qj-btn,
.aw-clean .aw-qj-btn,
body:has(.aw-ui.aw-clean) .aw-qj-btn,
html.aw-clean .aw-qj-overlay,
body.aw-clean .aw-qj-overlay,
.aw-clean .aw-qj-overlay,
body:has(.aw-ui.aw-clean) .aw-qj-overlay,
html.aw-clean .aw-qj-veil,
body.aw-clean .aw-qj-veil,
.aw-clean .aw-qj-veil,
body:has(.aw-ui.aw-clean) .aw-qj-veil {
  display: none;
}
@media (max-width: 600px) {
  .aw-qj-btn {
    min-height: 44px;
    max-width: calc(100dvw - 24px);
    padding: 10px 14px;
  }
  .aw-qj-badge {
    max-width: calc(100dvw - 24px);
    white-space: normal;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-qj-btn,
  .aw-qj-veil {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-qj-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-qj-btn:hover {
    background: ButtonFace;
    color: ButtonText;
    border-color: Highlight;
  }
  .aw-qj-btn[aria-pressed="true"],
  .aw-qj-btn[aria-pressed="true"]:hover {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-qj-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-qj-badge {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-qj-reticle {
    forced-color-adjust: auto;
    border-color: Highlight;
    box-shadow: none;
  }
}
`,m=new WeakMap;function h(e){if(!e)return;let t=m.get(e)??0;if(m.set(e,t+1),!(t>0)&&typeof e.getElementById==`function`&&typeof e.createElement==`function`)try{if(e.getElementById(`aw-quick-jump-style`))return;let t=e.createElement(`style`);t.id=f,t.textContent=p,(e.head??e.documentElement)?.appendChild?.(t)}catch{}}function g(e){if(!e)return;let t=m.get(e)??0;if(!(t<=0)){if(t>1)m.set(e,t-1);else if(m.delete(e),typeof e.getElementById==`function`)try{e.getElementById(f)?.remove?.()}catch{}}}function _(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=t.getAttribute?.(`contenteditable`)?.toLowerCase();if(n===``||n===`true`||n===`plaintext-only`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();if(r===`textbox`||r===`searchbox`||r===`combobox`)return!0;let i=t.tagName?.toUpperCase();if(i===`TEXTAREA`||i===`SELECT`)return!0;if(i===`INPUT`){let e=t.type?.toLowerCase();return e!==`button`&&e!==`submit`&&e!==`reset`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`file`&&e!==`color`&&e!==`image`}return!1}function v(e){if(!e||typeof e!=`object`)return!1;let t=e,n=t.tagName?.toUpperCase();if(n===`BUTTON`||n===`A`||n===`SUMMARY`||n===`INPUT`||n===`SELECT`||n===`TEXTAREA`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();return r===`button`||r===`link`||r===`menuitem`||r===`tab`||r===`switch`||typeof t.closest==`function`&&t.closest(`button, a[href], summary, [role="button"], [role="link"]`)!==null}function y(e){return e??(typeof document<`u`?document:void 0)}function b(e){let t=y(e);if(!t||typeof t.querySelector!=`function`)return!1;try{return t.querySelector(`dialog[open]`)!==null||t.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function x(e){let t=y(e);if(!t)return!1;try{if(t.documentElement?.classList?.contains?.(`aw-clean`)||t.body?.classList?.contains?.(`aw-clean`)||typeof t.querySelector==`function`&&(t.querySelector(`.aw-ui.aw-clean`)!==null||t.querySelector(`.aw-clean`)!==null))return!0}catch{return!1}return!1}function S(){let e=(typeof document<`u`?document.defaultView:null)??(typeof window<`u`?window:void 0);if(typeof e?.matchMedia!=`function`)return!1;try{return!!e.matchMedia(`(prefers-reduced-motion: reduce)`)?.matches}catch{return!1}}function C(e,t,n){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return`ignore`;let r=y(n),i;if(typeof e.composedPath==`function`)try{i=e.composedPath()[0]}catch{i=void 0}return _(e.target)||_(i)||_(r?.activeElement??null)?`ignore`:!e.shiftKey&&(e.code===`KeyT`||e.key===`t`||e.key===`T`||e.code===`KeyY`||e.key===`y`||e.key===`Y`)?!t&&(b(r)||x(r))?`ignore`:`toggle`:t?e.code===`Escape`||e.key===`Escape`?b(r)?`ignore`:`cancel`:e.code===`Enter`||e.code===`Space`?b(r)||x(r)||v(e.target)||v(i)?`ignore`:`confirm`:`ignore`:`ignore`}function w(e,t,n,r,i,a,o=d){let s=Number.isFinite(o)&&o>=0?o:d,c=Number.isFinite(i)&&i>0?i:1280,l=Number.isFinite(a)&&a>0?a:720,u=Number.isFinite(n)&&n>=0?n:0,f=Number.isFinite(r)&&r>=0?r:0,p=Number.isFinite(e)?e:c*.5,m=Number.isFinite(t)?t:l*.5,h=Math.max(s,c-s-u),g=Math.max(s,l-s-f),_=p+20,v=m-f-16;return{left:Math.min(h,Math.max(s,_>h?p-u-20:_)),top:Math.min(g,Math.max(s,v<s?m+20:v))}}function T(d,f={}){let p=f&&typeof f==`object`&&!Array.isArray(f)?f:{},m=typeof p.fovRad==`number`&&Number.isFinite(p.fovRad)&&p.fovRad>0?p.fovRad:t,_=typeof p.hoverThrottleMs==`number`&&Number.isFinite(p.hoverThrottleMs)&&p.hoverThrottleMs>=0?p.hoverThrottleMs:l,v=typeof p.resolveTarget==`function`?p.resolveTarget:s,y=typeof p.planLanding==`function`?p.planLanding:r,T=typeof p.fadeMs==`number`&&Number.isFinite(p.fadeMs)&&p.fadeMs>=0?Math.min(1e4,p.fadeMs):u,E=!1,D=!1,O,k=null,A=-1/0,j={kind:`sky`},M=0,N=0,P,F=null,I,L,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G,K=e=>{if(O!==e||!k){O=e;try{k=n(e)}catch{k=null}}return k},q=e=>{try{return d.readLiveView?.()??(P===e?F:null)}catch{return P===e?F:null}},J=()=>{let e=typeof window<`u`?window.innerWidth:1280,t=typeof window<`u`?window.innerHeight:720;return{width:Math.max(1,e),height:Math.max(1,t)}},Y=(e,t)=>{if(H&&(H.style.left=`${Math.round(e)}px`,H.style.top=`${Math.round(t)}px`),U){let{width:n,height:r}=J(),i=U.getBoundingClientRect(),a=w(e,t,i.width>0?i.width:240,i.height>0?i.height:30,n,r);U.style.left=`${Math.round(a.left)}px`,U.style.top=`${Math.round(a.top)}px`}},X=(e,t,n=!1)=>{let r=performance.now();if(!n&&r-A<_)return j;A=r;let{width:s,height:l}=J(),u=Number.isFinite(e)?Math.min(s,Math.max(0,e)):s*.5,f=Number.isFinite(t)?Math.min(l,Math.max(0,t)):l*.5,p=d.spec,h=p?q(p):null,g=p&&h&&i(p)?K(p):null;if(!p||!h||!g||!o(h.pos)||!Array.isArray(h.look)||!Number.isFinite(h.look[0])||!Number.isFinite(h.look[1]))j={kind:`sky`};else{let e=u/s*2-1,t=1-f/l*2,n=a(h.look[0],h.look[1],m,e,t,s/l);j=v(p,g,h.pos,n)}return U&&(U.textContent=c(j),U.dataset.kind=j.kind),H&&(H.dataset.kind=j.kind),Y(u,f),j},ee=()=>{!W||T<=0||S()||(R!==null&&clearTimeout(R),W.style.transition=`none`,W.style.opacity=`0.42`,W.offsetWidth,W.style.transition=`opacity ${T}ms ease-out`,W.style.opacity=`0`,R=setTimeout(()=>{R=null,W&&(W.style.opacity=`0`)},T+20),R.unref?.())},Z=e=>{if(!E&&!(e&&(b()||x()))&&D!==e&&(D=e,z&&(z.setAttribute(`aria-pressed`,D?`true`:`false`),z.textContent=D?`Cancel jump (Esc)`:`Quick-jump (T)`),V&&(V.hidden=!D,V.style.display=D?`block`:`none`),D)){try{d.exitPointerLock?.()}catch{}let{width:e,height:t}=J();!Number.isFinite(M)||!Number.isFinite(N)||M<=0&&N<=0?(M=e*.5,N=t*.5):(M=Math.min(e,Math.max(0,M)),N=Math.min(t,Math.max(0,N))),A=-1/0,X(M,N,!0)}},Q=(t,n)=>{if(E||b()||x())return Z(!1),!1;let r=d.spec,a=d.sim,s=r?q(r):null;if(!r||!a||!s||!i(r)||!o(s.pos)||!Array.isArray(s.look)||!Number.isFinite(s.look[0]))return!1;let c=X(t,n,!0);if(c.kind===`sky`)return!1;let l=K(r);if(!l)return!1;let u=y(r,l,c,s.look[0]);if(!o(u.pos)||!Array.isArray(u.look)||!Number.isFinite(u.look[0])||!Number.isFinite(u.look[1]))return!1;c.kind===`arch`&&ee();try{a.send({v:1,type:`setMode`,mode:u.mode}),a.send({v:1,type:`teleport`,pos:u.pos,look:[u.look[0],u.look[1]]})}catch{}try{e.event(`quick_jump.teleport`,{kind:c.kind,sector:c.sector,distanceM:Math.round(c.distanceM),mode:u.mode,exact:u.exact})}catch{}return Z(!1),!0},$=e=>{if(E)return;let t=C(e,D);t!==`ignore`&&(e.preventDefault(),e.stopImmediatePropagation(),t===`toggle`?Z(!D):t===`cancel`?Z(!1):Q(M,N))},te=e=>{!E&&D&&(b()||x()?Z(!1):(M=e.clientX,N=e.clientY,Y(M,N),X(M,N,!1)))},ne=e=>{!E&&D&&(b()||x()?Z(!1):(e.preventDefault(),e.stopPropagation(),e.button===2?Z(!1):e.button===0&&(M=e.clientX,N=e.clientY,Q(M,N))))},re=e=>{!E&&D&&(e.preventDefault(),Z(!1))};return Promise.resolve(d?.started).then(e=>{if(!e||E||typeof document>`u`)return;let t=e=>{n.className=e?`aw-qj-btn aw-qj-btn--hosted`:`aw-qj-btn`},n=document.createElement(`button`);n.type=`button`,n.dataset.flag=`quick-jump`,n.textContent=`Quick-jump (T)`,n.setAttribute(`aria-pressed`,`false`),n.setAttribute(`aria-keyshortcuts`,`y t`),n.setAttribute(`aria-label`,`Toggle point-and-click quick-jump targeting (shortcuts Y or T)`),t(!1),n.addEventListener(`click`,()=>{E||Z(!D)});let r=document.createElement(`div`);r.className=`aw-qj-overlay`,r.dataset.flag=`quick-jump-overlay`,r.hidden=!0,r.style.zIndex=`15`,r.style.display=`none`,r.addEventListener(`pointermove`,te),r.addEventListener(`pointerdown`,ne),r.addEventListener(`contextmenu`,re);let i=document.createElement(`div`);i.className=`aw-qj-reticle`,i.dataset.role=`quick-jump-reticle`,i.setAttribute(`aria-hidden`,`true`);let a=document.createElement(`div`);a.className=`aw-qj-badge`,a.dataset.role=`quick-jump-badge`,a.setAttribute(`role`,`status`),a.setAttribute(`aria-live`,`polite`);let s=document.createElement(`div`);s.className=`aw-qj-veil`,s.dataset.role=`quick-jump-veil`,s.setAttribute(`aria-hidden`,`true`),G=document,h(G);let c=()=>{let e=typeof document.querySelector==`function`?document.querySelector(`.aw-area.aw-bottom-right`):null;if(!e)return!1;t(!0),r.style.zIndex=`9`;let i=e.querySelector(`[data-panel="telemetry-notice"]`);return i?e.insertBefore(n,i):n.parentElement!==e&&e.append(n),B?.disconnect(),B=null,!0};r.append(i,a),document.body.append(r,s),c()||(document.body.append(n),typeof MutationObserver<`u`&&(B=new MutationObserver(()=>{E||z!==n?(B?.disconnect(),B=null):c()}),B.observe(document.body,{childList:!0,subtree:!0}))),z=n,V=r,H=i,U=a,W=s,I=d.sim?.on(`view`,e=>{!E&&e&&o(e.pos)&&Array.isArray(e.look)&&Number.isFinite(e.look[0])&&Number.isFinite(e.look[1])&&(P=d.spec,F={tick:1,pos:e.pos,look:e.look})}),L=d.onRingChange?.(()=>{E||(Z(!1),O=void 0,k=null,P=void 0,F=null,j={kind:`sky`},A=-1/0)}),window.addEventListener(`keydown`,$,!0)},()=>{}),()=>{if(E)return;E=!0,D=!1,R!==null&&(clearTimeout(R),R=null);let e=L,t=I,n=B,r=V,i=W,a=z,o=G;L=void 0,I=void 0,B=null,V=null,H=null,U=null,W=null,z=null,G=void 0;for(let s of[()=>e?.(),()=>t?.(),()=>{typeof window<`u`&&window.removeEventListener(`keydown`,$,!0)},()=>n?.disconnect(),()=>r?.remove(),()=>i?.remove(),()=>a?.remove(),()=>g(o)])try{s()}catch{}}}export{T as attachQuickJump};