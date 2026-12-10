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
import{un as e}from"./frame-yield-Ci6ZZjFz.js";function t(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=t.getAttribute?.(`contenteditable`)?.toLowerCase();if(n===``||n===`true`||n===`plaintext-only`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();if(r===`textbox`||r===`searchbox`||r===`combobox`)return!0;let i=t.tagName?.toUpperCase();if(i===`TEXTAREA`||i===`SELECT`)return!0;if(i===`INPUT`){let e=t.type?.toLowerCase();return e!==`button`&&e!==`submit`&&e!==`reset`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`file`&&e!==`color`&&e!==`image`}return!1}function n(e){if(!e||typeof e!=`object`)return!1;let t=e,n=t.tagName?.toUpperCase();if(n===`BUTTON`||n===`A`||n===`SUMMARY`||n===`INPUT`||n===`SELECT`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();return r===`button`||r===`link`||r===`menuitem`||r===`tab`||r===`switch`||typeof t.closest==`function`&&t.closest(`button, a[href], summary, [role="button"], [role="link"]`)!==null}function r(e){return e??(typeof document<`u`?document:void 0)}function i(e){let t=r(e);if(!t||typeof t.querySelector!=`function`)return!1;try{if(t.querySelector(`dialog[open]`)!==null)return!0}catch{}try{return t.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function a(e){let t=r(e);if(!t)return!1;try{if(t.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(t.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof t.querySelector==`function`){try{if(t.querySelector(`.aw-ui.aw-clean`)!==null)return!0}catch{}try{if(t.querySelector(`.aw-clean`)!==null)return!0}catch{}}return!1}function o(e,o,s){if(!e||typeof e!=`object`||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return`ignore`;let c=r(s),l=[];if(typeof e.composedPath==`function`)try{let t=e.composedPath();Array.isArray(t)&&(l=t)}catch{l=[]}return t(e.target)||l.some(e=>t(e))||t(c?.activeElement??null)||i(c)||a(c)||e.shiftKey?`ignore`:o&&(e.code===`KeyS`||e.code===`ArrowDown`||e.key===`s`||e.key===`S`)?`cancel-cruise`:e.code===`Space`||e.key===` `?n(e.target)||l.some(e=>n(e))?`ignore`:`space-tap`:e.defaultPrevented?`ignore`:e.code===`KeyV`||e.key===`v`||e.key===`V`?`toggle-cruise`:e.code===`KeyL`||e.key===`l`||e.key===`L`?`toggle-lock`:`ignore`}function s(e,t,n=280){if(!Number.isFinite(t))return{toggled:!1,nextLastMs:-1};let r=Number.isFinite(n)&&n>0?n:280;return e>=0&&t>=e&&t-e<=r?{toggled:!0,nextLastMs:-1}:{toggled:!1,nextLastMs:t}}var c=`aw-interaction-v2-style`,l=new WeakMap,u=`
.aw-iv2-reticle {
  position: fixed;
  left: 50%;
  top: 50%;
  width: 6px;
  height: 6px;
  margin: -3px 0 0 -3px;
  border-radius: 50%;
  background: rgba(248, 250, 252, 0.52);
  box-shadow: 0 0 0 1px rgba(10, 13, 20, 0.65);
  pointer-events: none;
  z-index: 8;
}
.aw-iv2-reticle[hidden] { display: none; }
.aw-iv2-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  max-width: calc(100dvw - 20px);
  box-sizing: border-box;
  border-radius: 999px;
  border: 1px solid rgba(248, 250, 252, 0.28);
  background: rgba(10, 13, 20, 0.84);
  color: #f3f6fb;
  font: 500 12px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  backdrop-filter: blur(6px);
}
.aw-iv2-pill[hidden] { display: none; }
html.aw-clean .aw-iv2-reticle,
body.aw-clean .aw-iv2-reticle,
.aw-clean .aw-iv2-reticle,
.aw-ui.aw-clean .aw-iv2-reticle,
body:has(.aw-ui.aw-clean) .aw-iv2-reticle,
html.aw-clean .aw-iv2-pill,
body.aw-clean .aw-iv2-pill,
.aw-clean .aw-iv2-pill,
.aw-ui.aw-clean .aw-iv2-pill,
body:has(.aw-ui.aw-clean) .aw-iv2-pill {
  display: none;
}
.aw-iv2-btn {
  appearance: none;
  border: 1px solid rgba(248, 250, 252, 0.26);
  background: rgba(255, 255, 255, 0.08);
  color: #f3f6fb;
  border-radius: 999px;
  padding: 5px 10px;
  min-height: 28px;
  font: 600 12px/1.1 system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer;
}
.aw-iv2-btn[aria-pressed="true"] {
  background: rgba(255, 200, 114, 0.92);
  border-color: #ffc872;
  color: #0a0d14;
}
.aw-iv2-btn:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (max-width: 680px) {
  .aw-iv2-btn {
    min-height: 36px;
    padding: 6px 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-iv2-pill,
  .aw-iv2-pill * {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-iv2-reticle {
    forced-color-adjust: auto;
    background: CanvasText;
    box-shadow: none;
  }
  .aw-iv2-pill,
  .aw-iv2-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-iv2-btn[aria-pressed="true"] {
    background: Highlight;
    color: HighlightText;
    border-color: HighlightText;
  }
  .aw-iv2-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function d(t,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},d=typeof r.doubleSpaceMs==`number`&&Number.isFinite(r.doubleSpaceMs)&&r.doubleSpaceMs>0?r.doubleSpaceMs:280,f=typeof r.now==`function`?r.now:()=>performance.now(),p=!1,m=!1,h=Array.isArray(t?.flags)&&t.flags.includes(`fly`)?`fly`:`walk`,g=-1,_=null,v=null,y=null,b=null,x=null,S=null,C=null,w,T=new WeakSet,E=()=>typeof document<`u`&&document.pointerLockElement!=null,D=e=>{if(typeof window>`u`||typeof KeyboardEvent>`u`)return;let t=new KeyboardEvent(e,{code:`KeyW`,key:`w`,bubbles:!1,cancelable:!0});T.add(t),window.dispatchEvent(t)},O=()=>{let e=E(),t=i()||a();if(y){let n=e||t;y.hidden!==n&&(y.hidden=n)}if(x){let e=m?`true`:`false`;x.getAttribute(`aria-pressed`)!==e&&x.setAttribute(`aria-pressed`,e);let t=m?`Cruising (V)`:`Cruise (V)`;x.textContent!==t&&(x.textContent=t)}if(S){let t=e?`true`:`false`;S.getAttribute(`aria-pressed`)!==t&&S.setAttribute(`aria-pressed`,t);let n=e?`Unlock (L)`:`Lock (L)`;S.textContent!==n&&(S.textContent=n)}},k=t=>{if(!(p&&t)&&m!==t){m=t;try{D(m?`keydown`:`keyup`)}catch{}try{e.event(`interaction_v2.cruise`,{active:m})}catch{}O()}},A=()=>{if(p||!t?.sim)return;let n;try{n=t.readCurrentView?.()?.mode}catch{n=void 0}(n===`walk`||n===`fly`)&&(h=n);let r=h===`fly`?`walk`:`fly`;h=r;try{t.sim.send({v:1,type:`setMode`,mode:r})}catch{}try{e.event(`interaction_v2.double_space_mode`,{mode:r})}catch{}},j=()=>{if(!(p||i()||a())){try{E()?t.exitPointerLock():t.input?.requestPointerLock()}catch{}O()}},M=e=>{if(p||T.has(e))return;let t=o(e,m);if(t===`ignore`)e.code!==`Space`&&!e.repeat&&(g=-1);else if(t===`toggle-cruise`)g=-1,e.preventDefault(),k(!m);else if(t===`cancel-cruise`)g=-1,k(!1);else if(t===`toggle-lock`)g=-1,e.preventDefault(),j();else if(t===`space-tap`){let e=s(g,f(),d);g=e.nextLastMs,e.toggled&&A()}},N=e=>{p||T.has(e)||m&&e.code===`KeyW`&&e.stopImmediatePropagation()},P=e=>{if(p||i()||a())return;let t=e.target;t?.tagName===`CANVAS`&&(t.closest?.(`.aw-ui`)||j())},F=()=>{g=-1,k(!1)},I=()=>{typeof document<`u`&&document.visibilityState===`hidden`&&(g=-1,k(!1))},L=()=>{p||O()};return t.started.then(e=>{if(!e||p||typeof document>`u`||typeof window>`u`)return;let n=document.getElementById(c);n||(n=document.createElement(`style`),n.id=c,n.textContent=u,(document.head??document.documentElement)?.append(n)),_=n,v=document,l.set(document,(l.get(document)??0)+1);let r=document.createElement(`div`);r.className=`aw-iv2-reticle`,r.dataset.flag=`interaction-v2-reticle`,r.setAttribute(`aria-hidden`,`true`),document.body.append(r),y=r;let o=document.createElement(`div`);o.className=`aw-iv2-pill`,o.dataset.flag=`interaction-v2`,o.setAttribute(`role`,`group`),o.setAttribute(`aria-label`,`Interaction v2 controls: drag to look, double-Space fly, V cruise, L lock cursor`),o.title=`Drag to look · Double-Space fly · V cruise · L lock cursor`;let s=document.createElement(`button`);s.type=`button`,s.className=`aw-iv2-btn`,s.dataset.action=`cruise`,s.setAttribute(`aria-pressed`,`false`),s.setAttribute(`aria-keyshortcuts`,`v`),s.textContent=`Cruise (V)`,s.addEventListener(`click`,()=>{p||k(!m)});let d=document.createElement(`button`);d.type=`button`,d.className=`aw-iv2-btn`,d.dataset.action=`lock`,d.setAttribute(`aria-pressed`,`false`),d.setAttribute(`aria-keyshortcuts`,`l`),d.textContent=`Lock (L)`,d.addEventListener(`click`,()=>{p||j()}),o.append(s,d),b=o,x=s,S=d;let f=e=>{o.style.cssText=e?`pointer-events:auto;flex:0 0 auto;align-self:flex-end`:`position:fixed;right:16px;bottom:16px;z-index:20;pointer-events:auto`},T=()=>{let e=typeof document.querySelector==`function`?document.querySelector(`.aw-area.aw-bottom-right`):null;if(!e)return!1;f(!0);let t=e.querySelector(`[data-panel="telemetry-notice"]`);return t?e.insertBefore(o,t):o.parentElement!==e&&e.append(o),!0};T()||(f(!1),document.body.append(o)),typeof MutationObserver<`u`&&(C=new MutationObserver(e=>{p||b!==o?(C?.disconnect(),C=null):e.some(e=>e.target!==r&&e.target!==o&&!o.contains(e.target))&&(o.parentElement===document.body&&T(),m&&(i()||a())?k(!1):O())}),C.observe(document.documentElement??document.body,{childList:!0,subtree:!0,attributes:!0,attributeFilter:[`class`,`open`,`hidden`]})),w=t.onRingChange?.(e=>{p||(h=e.mode,g=-1,k(!1))}),window.addEventListener(`keydown`,M,!0),window.addEventListener(`keyup`,N,!0),window.addEventListener(`blur`,F),document.addEventListener(`dblclick`,P),document.addEventListener(`visibilitychange`,I),document.addEventListener(`pointerlockchange`,L),O()},()=>{}),()=>{if(p)return;p=!0,k(!1),g=-1;let e=w,t=C,n=y,r=b,i=_,a=v;w=void 0,C=null,y=null,b=null,x=null,S=null,_=null,v=null;for(let o of[()=>e?.(),()=>t?.disconnect(),()=>{typeof window<`u`&&(window.removeEventListener(`keydown`,M,!0),window.removeEventListener(`keyup`,N,!0),window.removeEventListener(`blur`,F))},()=>{typeof document<`u`&&(document.removeEventListener(`dblclick`,P),document.removeEventListener(`visibilitychange`,I),document.removeEventListener(`pointerlockchange`,L))},()=>n?.remove(),()=>r?.remove(),()=>{if(a){let e=Math.max(0,(l.get(a)??1)-1);e===0?(l.delete(a),i?.remove()):l.set(a,e)}}])try{o()}catch{}}}export{d as attachInteractionV2};