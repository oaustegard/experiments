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
import{Gn as e,Kn as t,qn as n,un as r}from"./frame-yield-Ci6ZZjFz.js";import{Wn as i}from"./src-B7L4aCzj.js";import{D as a,ct as o,ht as s}from"./src-CBSex7a3.js";import{collectOverlooksSteps as c,yieldToPage as l}from"./start-view-search-BWRvzy6V.js";var u=4,d=50,f=.85,p=.04,m=`aw-overlook-styles`,h=`
button.aw-overlook-btn {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 20;
  box-sizing: border-box;
  max-width: calc(100dvw - 24px);
  min-height: 36px;
  padding: 8px 12px;
  border-radius: 999px;
  border: 1px solid rgba(248, 250, 252, 0.32);
  background: rgba(15, 23, 42, 0.88);
  color: #f8fafc;
  font: 500 13px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  backdrop-filter: blur(6px);
  pointer-events: auto;
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) > button.aw-overlook-btn {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) > button.aw-overlook-btn {
  bottom: 148px;
}
:where(body:has(.aw-toast.aw-show)) > button.aw-overlook-btn {
  bottom: 168px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty)):has(.aw-toast.aw-show)) > button.aw-overlook-btn {
  bottom: 196px;
}
.aw-area button.aw-overlook-btn {
  position: static;
  right: auto;
  bottom: auto;
  z-index: auto;
  flex: 0 0 auto;
  align-self: flex-end;
}
button.aw-overlook-btn:hover:not(:disabled) {
  background: rgba(30, 41, 59, 0.94);
  border-color: rgba(186, 230, 253, 0.72);
}
button.aw-overlook-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
button.aw-overlook-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
html.aw-clean button.aw-overlook-btn,
body.aw-clean button.aw-overlook-btn,
.aw-clean button.aw-overlook-btn,
body:has(.aw-ui.aw-clean) button.aw-overlook-btn {
  display: none;
}
@media (max-width: 600px) {
  button.aw-overlook-btn {
    right: 12px;
    max-width: calc(100dvw - 24px);
    min-height: 36px;
    padding: 8px 10px;
  }
  .aw-area button.aw-overlook-btn {
    position: static;
    right: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  button.aw-overlook-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  button.aw-overlook-btn,
  button.aw-overlook-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    backdrop-filter: none;
  }
  button.aw-overlook-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  button.aw-overlook-btn:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
}
`,g=new WeakMap;function _(e){if(!e||typeof e.getElementById!=`function`||!e.head||typeof e.head.append!=`function`||typeof e.createElement!=`function`)return!1;let t=g.get(e)??0;if(g.set(e,t+1),!e.getElementById(`aw-overlook-styles`)){let t=e.createElement(`style`);t.id=m,t.textContent=h,e.head.append(t)}return!0}function v(e){if(!e)return;let t=g.get(e)??0;if(t<=1){g.delete(e);try{e.getElementById?.(m)?.remove()}catch{}}else g.set(e,t-1)}function y(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,Math.floor(e/2)):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function b(e,t,n){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||n<=0)return 0;let r=e%n,i=t%n,a=r*i;if(Number.isFinite(a)){let e=a%n;return e===0?0:e}let o=r<0?-1:1;r=Math.abs(r);let s=Math.floor(r),c=(r-s)*i%n,l=i;for(;s>0;)s%2==1&&(c=(c+l)%n),l=(l+l)%n,s=Math.floor(s/2);return c===0?0:o*c}function x(e,n){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(n)||n<=0)return 0;let r=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=r*64+i;if(Number.isFinite(a)){let e=t(a,n);return e===0?0:e}let o=t(64,n),s=b(r%n,o,n),c=i%n,l=t(s+c,n);return!Number.isFinite(l)||l===0?0:l}function S(n,r,i){try{let t=e(n,r,i);if(Number.isFinite(t))return t}catch{}if(!Number.isFinite(i)||i<=0)return NaN;let a=x(n,i),o=x(r,i),s=t(o-a,i);return s>i*.5&&(s-=i),s===0?0:s}function C(e,n,r=p){let i=y(e);if(i<=0||!e||!n||typeof n!=`object`||Array.isArray(n)||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0)return!1;let a=Number.isFinite(r)?Math.max(0,Math.min(.2,r)):0,o=x(n,e.circumferenceM),s=t(o/e.circumferenceM*i,1);return s>=.5-a||s<a}function w(e,r){if(!e||typeof e!=`object`||Array.isArray(e))return{ts0:0,s:0,u:0,h:0};let a=r&&typeof r==`object`&&!Array.isArray(r)?r:{ts0:0,s:0,u:0,h:0},o=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0,s=Number.isFinite(e.widthM)&&e.widthM>0?e.widthM*.5:0,c=Number.isFinite(a.u)?a.u:0,l=s>1?Math.max(-(s-1),Math.min(s-1,c)):c,u=l===0?0:l,d=Number.isFinite(a.h)?a.h:0;if(e.ends===`caps`&&Number.isFinite(e.radiusM)&&e.radiusM>0){let t=Math.max(0,e.radiusM*f-i);d>t&&(d=t)}let p=d===0?0:d,m=y(e);if(m<=0||o<=0||!C(e,a))return{ts0:Number.isFinite(a.ts0)&&a.ts0!==0?a.ts0:0,s:Number.isFinite(a.s)&&a.s!==0?a.s:0,u,h:p};let h=x(a,o)/o*m,g=Math.floor(h)%m,_=h-Math.floor(h)>.75?(g+1)%m:g,v=t((_+.25)/m*o,o);return n(v,o,u,p)}function T(e){return typeof e==`object`&&!!e&&!Array.isArray(e)&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function E(e,t,n,r,i=d){if(!Array.isArray(e))return-1;let a=e.length;if(a===0)return-1;if(a===1)return 0;let o=Number.isFinite(n)&&n>=0?(Math.floor(n)+1)%a:0;if(!T(t)||!Number.isFinite(i)||!(i>0)||!Number.isFinite(r)||r<=0)return o;for(let n=0;n<a;n++){let s=(o+n)%a,c=e[s];if(!c||!T(c.pos))continue;let l=S(t,c.pos,r),u=t.u-c.pos.u;if(Number.isFinite(l)&&Number.isFinite(u)&&Math.hypot(l,u)>=i)return s}return o}function D(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=t.getAttribute?.(`contenteditable`)?.toLowerCase();if(n===``||n===`true`||n===`plaintext-only`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();if(r===`textbox`||r===`searchbox`||r===`combobox`)return!0;let i=t.tagName?.toUpperCase();if(i===`TEXTAREA`||i===`SELECT`)return!0;if(i===`INPUT`){let e=t.type?.toLowerCase();return e!==`button`&&e!==`submit`&&e!==`reset`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`file`&&e!==`color`&&e!==`image`}return!1}function O(e,t){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.key!==`g`&&e.key!==`G`&&e.key!==`n`&&e.key!==`N`)return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(D(e))return!0}}catch{}if(D(e.target)||D(t?.activeElement??null))return!0;if(t&&typeof t.querySelector==`function`)try{if(t.querySelector(`dialog[open]`)||t.querySelector(`[aria-modal="true"]:not([hidden])`)||t.querySelector(`.aw-ui.aw-clean`)||t.querySelector(`.aw-clean`))return!0}catch{}return!!(t?.documentElement?.classList?.contains(`aw-clean`)||t?.body?.classList?.contains(`aw-clean`))}async function k(e,t,n,r){let i=performance.now(),d=s(e);if(r.aborted)return[];if(performance.now()-i>=u){if(await l(),r.aborted)return[];i=performance.now()}let f=c(e,a(d),t,d.waterLevelM,(e,t,n)=>o(d,e,t,n),n);for(;;){let e=f.next();if(e.done)return e.value;if(r.aborted)return[];if(performance.now()-i>=u){if(await l(),r.aborted)return[];i=performance.now()}}}function A(e,t={}){let a=t&&typeof t==`object`&&!Array.isArray(t)?t:{},o={count:a.count??5,minSeparationM:a.minSeparationM??2e3,...a.maxSquares===void 0?{}:{maxSquares:a.maxSquares}},s=a.minHopM!==void 0&&Number.isFinite(a.minHopM)?Math.max(0,a.minHopM):d,c=typeof a.collect==`function`?a.collect:k,l=!1,u=!1,f,p=null,m=-1,h=null,g=null,y,b=null,x,S=(e,t)=>{g&&(g.textContent=e,g.disabled=t,g.setAttribute(`aria-busy`,t?`true`:`false`))},C=async()=>{if(l||u)return;let t=e.spec,a=e.sim;if(!t||!a||!Number.isFinite(t.radiusM)||t.radiusM<=0||!Number.isFinite(t.widthM)||t.widthM<=0||!Number.isFinite(t.circumferenceM)||t.circumferenceM<=0)return;f!==t&&(f=t,p=null,m=-1);let d=null;try{d=e.readLiveView?.()?.pos??null}catch{d=null}let g=T(d)?d:null;if(!p){u=!0;let r=new AbortController;h=r;let i=r.signal;S(`Searching vistas…`,!0);try{let a=g??n(0,t.circumferenceM,0,0),s=await c(t,a,o,i);if(l)return;if(i.aborted||e.spec!==t){h===r&&S(`Next overlook (G)`,!1);return}p=Array.isArray(s)?s.filter(e=>e&&T(e.pos)):[]}catch{!l&&!i.aborted&&h===r&&S(`Next overlook (G)`,!1);return}finally{h===r&&(u=!1,h=null)}}if(l||e.spec!==t||!e.sim)return;if(!p||p.length===0){S(`No overlooks found`,!1);return}let _=null;try{_=e.readLiveView?.()?.pos??null}catch{_=null}let v=E(p,T(_)?_:g,m,t.circumferenceM,s),y=p[v];if(!y||!T(y.pos))return;let b=Array.isArray(y.look)&&Number.isFinite(y.look[0])?y.look[0]:0,x=Array.isArray(y.look)&&Number.isFinite(y.look[1])?y.look[1]:0,C=Number.isFinite(y.horizonRad)?y.horizonRad*180/Math.PI:0,D=w(t,y.pos);m=v;try{e.sim.send({v:1,type:`setMode`,mode:`walk`}),e.sim.send({v:1,type:`teleport`,pos:{...D,h:D.h+i},look:[b,x]})}catch{}try{r.event(`overlook.hop`,{index:v,count:p.length,horizonDeg:C})}catch{}S(`Next overlook ${v+1}/${p.length} (G)`,!1)},D=e=>{l||O(e,typeof document<`u`?document:void 0)||(e.preventDefault(),C())};return Promise.resolve(e?.started).then(t=>{if(!t||l||typeof document>`u`)return;_(document)&&(y=document);let n=document.createElement(`button`);n.type=`button`,n.className=`aw-overlook-btn`,n.dataset.flag=`next-overlook`,n.textContent=`Next overlook (G)`,n.setAttribute(`aria-keyshortcuts`,`n g`),n.setAttribute(`aria-label`,`Jump to next scenic overlook (shortcuts N or G)`),n.addEventListener(`click`,()=>{l||C()});let r=()=>{let e=typeof document.querySelector==`function`?document.querySelector(`.aw-area.aw-bottom-right`):null;if(!e)return!1;let t=e.querySelector(`[data-panel="telemetry-notice"]`);return t?e.insertBefore(n,t):n.parentElement!==e&&e.append(n),b?.disconnect(),b=null,!0};r()||(document.body.append(n),typeof MutationObserver<`u`&&(b=new MutationObserver(()=>{l||g!==n?(b?.disconnect(),b=null):r()}),b.observe(document.body,{childList:!0,subtree:!0}))),g=n,x=e.onRingChange?.(t=>{if(l)return;let n=h;h=null,u=!1;try{n?.abort()}catch{}f=t?.spec??e.spec,p=null,m=-1,S(`Next overlook (G)`,!1)}),window.addEventListener(`keydown`,D)},()=>{}),()=>{if(l)return;l=!0;let e=x;x=void 0;try{e?.()}catch{}let t=h;h=null,u=!1;try{t?.abort()}catch{}if(typeof window<`u`)try{window.removeEventListener(`keydown`,D)}catch{}let n=b;b=null;try{n?.disconnect()}catch{}let r=g;g=null;try{r?.remove()}catch{}let i=y;y=void 0,v(i)}}export{A as attachNextOverlook};