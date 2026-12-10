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
import{At as e,H as t,It as n,Vt as r,W as i,Wn as a,bt as o,qn as s,st as c,un as l,wt as u,zt as d}from"./frame-yield-Ci6ZZjFz.js";function f(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function p(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function m(e){return typeof e!=`string`||e.length===0||e.length>256?null:e}function h(e,t){try{l.error(e,t)}catch{}}var g={skylight:!0,biovent:!0,uplink:!0};function _(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.min(Math.max(e,t),n);return i===0?0:i}function v(e){if(!f(e))return null;let t=p(e,`pos`);if(!f(t))return null;let n=p(t,`ts0`),r=p(t,`s`),i=p(t,`u`),a=p(t,`h`);if(typeof n!=`number`||!Number.isFinite(n)||typeof r!=`number`||!Number.isFinite(r)||typeof i!=`number`||!Number.isFinite(i)||typeof a!=`number`||!Number.isFinite(a))return null;let o=p(e,`kind`),s=typeof o==`string`&&Object.hasOwn(g,o)?o:`skylight`,c=Math.trunc(n);return{pos:{ts0:c===0?0:c,s:r===0?0:r,u:_(i,-5e5,5e5,0),h:_(a,-5e3,12e3,0)},radiusM:_(p(e,`radiusM`),4,240,24),heightM:_(p(e,`heightM`),20,4500,640),intensity:_(p(e,`intensity`),0,1.5,.8),kind:s,phaseOffset:_(p(e,`phaseOffset`),0,1,0)}}function y(e){let t=!1;return{send(n,r,i,a){if(t)return;let o=m(n);if(!o)return;let s=[];if(Array.isArray(r))for(let e=0;e<r.length&&s.length<12;e++){let t=v(r[e]);t&&s.push(t)}let c=f(a)?a:null,l=c?p(c,`active`):void 0,u=c?p(c,`reducedMotion`):void 0,d={type:`setStarwellBeams`,ringKey:o,beams:s,skyLight:_(i,0,1.5,.85),active:typeof l==`boolean`?l:void 0,reducedMotion:typeof u==`boolean`?u:void 0};try{e.postMessage(d)}catch(e){h(e,{kind:`starwell-beams.bridge.send`})}},setReducedMotion(n){if(!t)try{e.postMessage({type:`setReducedMotion`,reducedMotion:!!n})}catch(e){h(e,{kind:`starwell-beams.bridge.reduced-motion`})}},clear(n){if(t)return;let r=m(n);try{e.postMessage({type:`clear`,...r?{ringKey:r}:{}})}catch(e){h(e,{kind:`starwell-beams.bridge.clear`})}},close(){if(!t){t=!0;try{e.close()}catch{}}}}}var b=[`skylight`,`biovent`,`uplink`],x=8,S=860,C=2*Math.PI;function w(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function T(e,t){if(!Object.hasOwn(e,t))return null;let n=e[t];return typeof n==`number`&&Number.isFinite(n)?n:null}function E(e,t){if(!w(e)||!Number.isFinite(t)||t<=0)return 0;let n=T(e,`ts0`),i=T(e,`s`);if(n===null||i===null)return 0;let o=a(e);if(Number.isFinite(o)){let e=r(o,t);return e===0?0:e}let s=r(64,t),c=r(n,t)*s,l=r(i,t),u=Number.isFinite(c)?r(r(c,t)+l,t):l;return Number.isFinite(u)?u===0?0:u:0}function D(e,t){let n=(e^BigInt((Number.isFinite(t)?Math.trunc(t):0)*2654435761+31))&4294967295n;return n=(n>>16n^n)*73244475n,n=(n>>16n^n)*73244475n,n=(n^n>>16n)&4294967295n,Number(n)/4294967296}function O(t,i,a,c=!1){if(!w(t)||!w(i))return{beams:[],skyLight:0,airDensity:0,modeLabel:`VACUUM`};let l=Number.isFinite(t?.atmosphere?.density)?d(t.atmosphere.density,0,2):0;if(l<=.005||!Number.isFinite(t?.circumferenceM)||t.circumferenceM<=0)return{beams:[],skyLight:0,airDensity:0,modeLabel:`VACUUM`};let f=Number.isFinite(a)?a:0,p=o(),m=E(i,t.circumferenceM),h=T(i,`u`)??0,g=Number.isFinite(t.widthM)&&t.widthM>0?t.widthM*.5:5e5,_=d(h,-g,g);u(t,m,_,f,p);let v=d(p.skyLight,0,1.5),y=p.sunVisible<=.15?`BIOVENT`:`SKYLIGHT`,O=typeof t.seed==`bigint`?t.seed:736n,k=c?0:r(f,3600),A=[],j=Math.floor(m/S);for(let r=0;r<x;r++){let i=j+r-3,a=D(O,i*4+1),o=D(O,i*4+2),l=D(O,i*4+3),u=D(O,i*4+4),f=y===`BIOVENT`?r%2==0?`biovent`:`uplink`:b[Math.floor(l*b.length)%b.length]??`skylight`,p=(i+.18+.64*a)*S,m=s(p,t.circumferenceM),h=(o-.5)*420+18*n(k*.12+u*C),g=f===`biovent`?-140+(l-.5)*40:-70+(l-.5)*35,_=c?1:.92+.08*e(k*.18+a*C),x=f===`biovent`?d(.85+.3*(1-d(v,0,1)),.7,1.25):d(.45+.65*d(v,0,1),.4,1.25);A.push({pos:{ts0:m.ts0,s:m.s,u:h,h:g},radiusM:22+24*l,heightM:640+520*u,intensity:d(x*_,.25,1.35),kind:f,phaseOffset:u})}return{beams:A,skyLight:v,airDensity:l,modeLabel:y}}var k=`aw-starwell-beams-styles`,A=new WeakMap,j=new Set([`Space`,`Enter`,`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`]),M=`
.aw-sw-hud {
  box-sizing: border-box;
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 12;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 24px);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(92, 212, 255, 0.48);
  background: rgba(9, 20, 30, 0.86);
  color: #e6f9ff;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])),
  body:has(.aw-first-light:not([hidden])),
  body:has(.aw-sd-host:not([hidden])),
  body:has(.aw-se-root:not([hidden]))
) .aw-sw-hud {
  top: 108px;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])),
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-se-root:not([hidden])),
  body:has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-first-light:not([hidden])):has(.aw-se-root:not([hidden])),
  body:has(.aw-sd-host:not([hidden])):has(.aw-se-root:not([hidden]))
) .aw-sw-hud {
  top: 152px;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-se-root:not([hidden])),
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-sd-host:not([hidden])):has(.aw-se-root:not([hidden])),
  body:has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])):has(.aw-se-root:not([hidden]))
) .aw-sw-hud {
  top: 196px;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])):has(.aw-se-root:not([hidden]))
) .aw-sw-hud {
  top: 240px;
}
.aw-sw-hud[data-mode="BIOVENT"] {
  border-color: rgba(68, 240, 212, 0.72);
}
.aw-sw-btn {
  box-sizing: border-box;
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-sw-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(126, 228, 255, 0.65);
}
.aw-sw-btn:focus-visible {
  outline: 2px solid #7ee4ff;
  outline-offset: 2px;
}
.aw-sw-hud[hidden],
html.aw-clean .aw-sw-hud,
body.aw-clean .aw-sw-hud,
.aw-clean .aw-sw-hud,
[data-aw-clean] .aw-sw-hud,
.aw-photo-mode .aw-sw-hud,
[data-aw-photo-mode] .aw-sw-hud,
.aw-hud-hidden .aw-sw-hud,
body:has(.aw-ui.aw-clean) .aw-sw-hud {
  display: none;
}
@media (max-width: 600px) {
  .aw-sw-hud {
    gap: 8px;
    padding: 4px 10px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .aw-sw-btn {
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sw-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-sw-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-sw-btn,
  .aw-sw-btn:hover,
  .aw-sw-btn:focus-visible {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-sw-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function N(e){let t=A.get(e)??0;if(A.set(e,t+1),e.getElementById?.(k))return;let n=e.createElement(`style`);n.id=k,n.textContent=M,(e.head??e.documentElement)?.appendChild(n)}function P(e){let t=A.get(e)??0,n=Math.max(0,t-1);if(n>0)A.set(e,n);else{A.delete(e);try{e.getElementById?.(k)?.remove()}catch{}}}function F(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function I(e){if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.documentElement?.classList?.contains?.(`aw-photo-mode`)||e.documentElement?.classList?.contains?.(`aw-hud-hidden`)||e.documentElement?.hasAttribute?.(`data-aw-clean`)||e.documentElement?.hasAttribute?.(`data-aw-photo-mode`)||e.body?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-photo-mode`)||e.body?.classList?.contains?.(`aw-hud-hidden`)||e.body?.hasAttribute?.(`data-aw-clean`)||e.body?.hasAttribute?.(`data-aw-photo-mode`))return!0;if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden`)!=null}catch{return!1}}function L(e,n){if(!e||!n||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||e.code!==`KeyW`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||I(n))return!0;try{if(t(n))return!0}catch{}if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(i(t[e]))return!0}}catch{}return!!(i(e.target)||i(n.activeElement))}function R(e,t={}){let n=F(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,a=n.renderSender??(n.renderPort?y(n.renderPort):null);if(!r||typeof r.createElement!=`function`)return a?.close(),{get visible(){return!1},setVisible(){},toggleVisible(){},refreshNow(){},stop(){}};let o=!1,s=!0,u=!1,d=null,f=``,p=-1e3,m=null,h,g=null;N(r);let _=r.createElement(`div`);_.className=`aw-sw-hud`,_.dataset.panel=`starwell-beams`;let v=r.createElement(`span`);v.setAttribute(`role`,`status`),v.setAttribute(`aria-live`,`polite`);let b=r.createElement(`button`);b.type=`button`,b.className=`aw-sw-btn`,b.setAttribute(`aria-pressed`,`true`),b.textContent=`Starwell Beams ON (Alt+Shift+W)`,_.appendChild(v),_.appendChild(b),r.body?.appendChild(_);let x=(e,t)=>{v.textContent!==e&&(v.textContent=e),_.dataset.mode!==t&&(_.dataset.mode=t);let n=s?`true`:`false`;b.getAttribute(`aria-pressed`)!==n&&b.setAttribute(`aria-pressed`,n);let r=s?`Starwell Beams ON (Alt+Shift+W)`:`Starwell Beams OFF (Alt+Shift+W)`;b.textContent!==r&&(b.textContent=r)},S=()=>{if(o||!d||!f)return;let t=null;try{t=e?.readCurrentView?.()??null}catch{t=null}let n=t?.pos??{ts0:0,s:0,u:0,h:45},r=typeof t?.timeS==`number`&&Number.isFinite(t.timeS)?t.timeS:0,i=O(d,n,r,u);try{a?.send(f,s?i.beams:[],i.skyLight,{active:s,reducedMotion:u})}catch{}let c=i.modeLabel===`VACUUM`?`Starwell Beams: Vacuum`:s?`Starwell: ${i.beams.length} shafts (${i.modeLabel})`:`Starwell Beams: Muted`;x(c,i.modeLabel)},C=()=>{if(!o){u=!!g?.matches;try{a?.setReducedMotion(u)}catch{}S()}};if(i&&typeof i.matchMedia==`function`)try{g=i.matchMedia(`(prefers-reduced-motion: reduce)`),u=!!g.matches,typeof g.addEventListener==`function`&&g.addEventListener(`change`,C)}catch{g=null}let w=()=>{s=!s,S()};b.addEventListener(`click`,w);let T=e=>{e.code===`KeyW`&&e.altKey&&e.shiftKey||j.has(e.code)&&e.stopPropagation()};_.addEventListener(`keydown`,T);let E=e=>{o||L(e,r)||(e.preventDefault(),s=!s,S())};i?.addEventListener(`keydown`,E);let D=()=>{if(m!==null&&i&&typeof i.cancelAnimationFrame==`function`)try{i.cancelAnimationFrame(m)}catch{}m=null},k=e=>{if(m=null,o||r.visibilityState===`hidden`)return;let t=Number.isFinite(e)?e:0;t-p>=320&&(p=t,S()),A()},A=()=>{if(!o&&m===null&&r.visibilityState!==`hidden`&&i&&typeof i.requestAnimationFrame==`function`)try{m=i.requestAnimationFrame(k)}catch{m=null}},M=()=>{o||(r.visibilityState===`hidden`?D():(p=-1e3,S(),A()))};try{r.addEventListener?.(`visibilitychange`,M)}catch{}let I=e=>{if(!o){d=e;try{f=c(e)}catch(e){try{l.error(e,{kind:`starwell-beams.ring-key`})}catch{}f=``;return}p=-1e3,S(),A()}};if(e?.spec&&I(e.spec),typeof e?.onRingChange==`function`)try{h=e.onRingChange(e=>{!o&&e?.spec&&I(e.spec)})}catch{h=void 0}return{get visible(){return s},setVisible(e){o||(s=!!e,S())},toggleVisible(){o||(s=!s,S())},refreshNow(){o||S()},stop(){if(!o){o=!0,D();try{h?.()}catch{}h=void 0;try{i?.removeEventListener(`keydown`,E)}catch{}try{_.removeEventListener(`keydown`,T)}catch{}try{b.removeEventListener(`click`,w)}catch{}try{r.removeEventListener?.(`visibilitychange`,M)}catch{}if(g&&typeof g.removeEventListener==`function`)try{g.removeEventListener(`change`,C)}catch{}try{a?.clear(f||void 0)}catch{}try{a?.close()}catch{}try{_.remove()}catch{}P(r)}}}}export{R as attachStarwellBeams,R as default};