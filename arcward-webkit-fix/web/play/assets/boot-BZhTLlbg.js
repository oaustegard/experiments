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
import{Q as e,un as t,xt as n}from"./frame-yield-Ci6ZZjFz.js";import{c as r,i,n as a,o,r as s,s as c,t as l}from"./worker-capture-CqUWbpEu.js";import{t as u}from"./capture-DuK-XBDx.js";var d=`aw-postcard-style`,f=4500,p=`
.aw-postcard-host {
  position: fixed;
  top: 60px;
  right: 12px;
  z-index: 15;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  box-sizing: border-box;
  font: 13px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: rgb(242 245 250 / 0.95);
}
.aw-postcard-host[hidden],
html.aw-clean .aw-postcard-host,
body.aw-clean .aw-postcard-host,
.aw-clean .aw-postcard-host,
.aw-ui.aw-clean .aw-postcard-host,
body:has(.aw-ui.aw-clean) .aw-postcard-host {
  display: none;
}
.aw-postcard-pill,
.aw-postcard-popover,
.aw-postcard-toast {
  pointer-events: auto;
  box-sizing: border-box;
  background: rgb(10 13 20 / 0.78);
  border: 1px solid rgb(255 255 255 / 0.14);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.36);
  color: inherit;
}
.aw-postcard-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.54em 0.95em;
  border-radius: 999px;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.aw-postcard-pill:hover:not(:disabled) { background: rgb(22 28 40 / 0.88); }
.aw-postcard-pill:focus-visible,
.aw-postcard-action:focus-visible,
.aw-postcard-link:focus-visible,
.aw-postcard-check input:focus-visible {
  outline: 2px solid #e8b86d;
  outline-offset: 2px;
}
.aw-postcard-popover {
  width: min(272px, calc(100dvw - 24px));
  max-width: calc(100vw - 24px);
  max-height: max(180px, calc(100vh - 280px));
  overflow-y: auto;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgb(10 13 20 / 0.92);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.aw-postcard-popover[hidden] { display: none; }
.aw-postcard-preview-line {
  font-size: 11px;
  color: rgb(208 216 230 / 0.78);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgb(255 255 255 / 0.05);
  border: 1px solid rgb(255 255 255 / 0.08);
}
.aw-postcard-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  cursor: pointer;
  user-select: none;
}
.aw-postcard-check input {
  margin: 0;
  accent-color: #e8b86d;
}
.aw-postcard-hint {
  margin-left: auto;
  font-size: 11px;
  color: rgb(198 208 224 / 0.62);
}
.aw-postcard-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid rgb(232 184 109 / 0.55);
  border-radius: 8px;
  background: rgb(232 184 109 / 0.18);
  color: rgb(252 242 224);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.aw-postcard-action:hover:not(:disabled) { background: rgb(232 184 109 / 0.28); }
.aw-postcard-action:disabled { opacity: 0.6; cursor: progress; }
.aw-postcard-kbd {
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.12);
  font-weight: 500;
}
.aw-postcard-link {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgb(255 255 255 / 0.18);
  background: rgb(0 0 0 / 0.35);
  color: inherit;
  font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
.aw-postcard-link[hidden] { display: none; }
.aw-postcard-toast {
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: min(290px, calc(100dvw - 24px));
  padding: 7px 10px;
  border-radius: 10px;
  background: rgb(10 13 20 / 0.94);
  font-size: 12px;
}
.aw-postcard-toast[hidden] { display: none; }
.aw-postcard-thumb {
  width: 52px;
  height: 30px;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid rgb(255 255 255 / 0.16);
  flex-shrink: 0;
}
.aw-postcard-thumb[hidden] { display: none; }
:where(body:has(.aw-p-help:not([hidden]))) .aw-postcard-host,
:where(body:has(.aw-ac-host:not([hidden]))) .aw-postcard-host {
  top: 108px;
}
:where(body:has(.aw-p-options:not([hidden]))) .aw-postcard-host,
:where(body:has(.aw-ac-host:not([hidden])):has(.aw-p-help:not([hidden]))) .aw-postcard-host {
  top: 156px;
}
:where(body:has(.aw-p-tool-dock:not([hidden]))) .aw-postcard-host,
:where(body:has(.aw-ac-host:not([hidden])):has(.aw-p-options:not([hidden]))) .aw-postcard-host {
  top: 204px;
}
:where(body:has(.aw-ac-host:not([hidden])):has(.aw-p-tool-dock:not([hidden]))) .aw-postcard-host {
  top: 248px;
}
@media (max-width: 600px) {
  .aw-postcard-host {
    right: 12px;
    left: 12px;
    max-width: calc(100vw - 24px);
  }
  .aw-postcard-popover {
    width: 100%;
    max-width: calc(100vw - 24px);
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-postcard-popover {
  max-height: max(180px, calc(100vh - 380px));
}
:where(body:has(.aw-toast.aw-show)) .aw-postcard-popover,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-postcard-popover {
  max-height: max(180px, calc(100vh - 448px));
}
@media (prefers-reduced-motion: reduce) {
  .aw-postcard-pill,
  .aw-postcard-action {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-postcard-host,
  .aw-postcard-pill,
  .aw-postcard-popover,
  .aw-postcard-preview-line,
  .aw-postcard-action,
  .aw-postcard-link,
  .aw-postcard-toast {
    forced-color-adjust: auto;
  }
  .aw-postcard-popover,
  .aw-postcard-preview-line,
  .aw-postcard-link,
  .aw-postcard-toast {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-postcard-hint,
  .aw-postcard-kbd {
    color: CanvasText;
  }
  .aw-postcard-pill,
  .aw-postcard-pill:hover:not(:disabled),
  .aw-postcard-action,
  .aw-postcard-action:hover:not(:disabled) {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-postcard-pill:hover:not(:disabled),
  .aw-postcard-action:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-postcard-pill:disabled,
  .aw-postcard-action:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-postcard-pill:focus-visible,
  .aw-postcard-action:focus-visible,
  .aw-postcard-link:focus-visible,
  .aw-postcard-check input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function m(){let e=`http://www.w3.org/2000/svg`,t=document.createElementNS(e,`svg`);t.setAttribute(`viewBox`,`0 0 16 16`),t.setAttribute(`width`,`14`),t.setAttribute(`height`,`14`),t.setAttribute(`fill`,`none`),t.setAttribute(`stroke`,`currentColor`),t.setAttribute(`stroke-width`,`1.5`),t.setAttribute(`stroke-linecap`,`round`),t.setAttribute(`stroke-linejoin`,`round`),t.setAttribute(`aria-hidden`,`true`);let n=document.createElementNS(e,`path`);n.setAttribute(`d`,`M2.2 5.2A1.4 1.4 0 0 1 3.6 3.8h1.5l.9-1.3h4l.9 1.3h1.5a1.4 1.4 0 0 1 1.4 1.4v6.4A1.4 1.4 0 0 1 12.4 13H3.6a1.4 1.4 0 0 1-1.4-1.4V5.2Z`);let r=document.createElementNS(e,`circle`);return r.setAttribute(`cx`,`8`),r.setAttribute(`cy`,`8.3`),r.setAttribute(`r`,`2.4`),t.append(n,r),t}function h(e){let t=e instanceof HTMLElement?e:e instanceof Node?e.parentElement:null;if(!t)return!1;let n=t.tagName;return n===`INPUT`||n===`TEXTAREA`||n===`SELECT`||t.isContentEditable}function ee(e,t){let n=URL.createObjectURL(e),r=document.createElement(`a`);r.href=n,r.download=t,r.rel=`noopener`,document.body.append(r),r.click(),r.remove(),setTimeout(()=>URL.revokeObjectURL(n),1e3)}function g(e){let n=e.canvas.ownerDocument,r=e.container??n.body,c=n.getElementById(d);if(!c)c=n.createElement(`style`),c.id=d,c.textContent=p,c.dataset.refCount=`1`,n.head.append(c);else{let e=Number(c.dataset.refCount??`1`);c.dataset.refCount=String((Number.isFinite(e)&&e>=0?e:1)+1)}let l=n.createElement(`div`);l.className=`aw-postcard-host`,l.dataset.awPostcard=`true`;let g=n.createElement(`button`);g.type=`button`,g.className=`aw-postcard-pill`,g.setAttribute(`aria-expanded`,`false`),g.setAttribute(`aria-haspopup`,`dialog`),g.title=`Save a clean postcard screenshot (P)`;let _=n.createElement(`span`);_.textContent=`Postcard`,g.append(m(),_);let v=n.createElement(`div`);v.className=`aw-postcard-popover`,v.setAttribute(`role`,`dialog`),v.setAttribute(`aria-label`,`Postcard capture options`),v.hidden=!0;let y=n.createElement(`div`);y.className=`aw-postcard-preview-line`;let b=n.createElement(`label`);b.className=`aw-postcard-check`;let x=n.createElement(`input`);x.type=`checkbox`,x.checked=!0;let S=n.createElement(`span`);S.textContent=`Include address caption`,b.append(x,S);let C=n.createElement(`label`);C.className=`aw-postcard-check`,C.title=e.nativeScaleCapture?`Renders one unobstructed frame at 2× resolution (capped at 4096 px)`:`Upscales the captured canvas frame 2× (capped at 4096 px)`;let w=n.createElement(`input`);w.type=`checkbox`,w.checked=!1;let T=n.createElement(`span`);T.textContent=e.nativeScaleCapture?`Render at 2× quality`:`Export at 2× size`;let E=n.createElement(`span`);E.className=`aw-postcard-hint`,E.textContent=e.nativeScaleCapture?`2× GPU`:`upscale`,C.append(w,T,E);let D=n.createElement(`button`);D.type=`button`,D.className=`aw-postcard-action`;let O=n.createElement(`span`);O.textContent=`Save postcard`;let k=n.createElement(`span`);k.className=`aw-postcard-kbd`,k.textContent=`P`,D.append(O,k);let A=n.createElement(`input`);A.type=`text`,A.readOnly=!0,A.className=`aw-postcard-link`,A.setAttribute(`aria-label`,`Postcard share link`),A.hidden=!0,v.append(y,b,C,D,A);let j=n.createElement(`div`);j.className=`aw-postcard-toast`,j.setAttribute(`role`,`status`),j.setAttribute(`aria-live`,`polite`),j.hidden=!0;let M=n.createElement(`img`);M.className=`aw-postcard-thumb`,M.alt=``,M.hidden=!0;let N=n.createElement(`span`);j.append(M,N),l.append(g,v,j),r.append(l);let P=!1,F=!1,I=!1,L,R,z=()=>{if(!R)return;let e=R;R=void 0;try{URL.revokeObjectURL(e)}catch{}M.removeAttribute(`src`),M.hidden=!0},B=(e,t)=>{I||(clearTimeout(L),z(),N.textContent=e,t&&(R=URL.createObjectURL(t),M.src=R,M.hidden=!1),j.hidden=!1,L=setTimeout(()=>{j.hidden=!0,z(),L=void 0},f))},V=()=>{try{let t=i(e.readCaptionInput());y.textContent=x.checked?t.subtitle?`${t.title} · ${t.subtitle}`:t.title:`Clean frame · no caption stamp`}catch{y.textContent=x.checked?`Postcard preview unavailable`:`Clean frame · no caption stamp`}},H=(t,n=!1)=>{t!==P&&(P=t,v.hidden=!P,g.setAttribute(`aria-expanded`,String(P)),P?(e.onExitPointerLock?.(),V()):n&&g.focus(),l.hidden||q())},U=n.defaultView,W,G,K=()=>n.documentElement?.classList?.contains?.(`aw-clean`)||n.body?.classList?.contains?.(`aw-clean`)||n.querySelector(`#arcward-ui .aw-ui`)?.classList.contains(`aw-clean`)?!0:n.querySelector(`.aw-ui.aw-clean`)!==null,q=()=>{if(!U||U.innerWidth<=600){l.style.top=``,l.style.right=``;return}let e=n.querySelector(`#arcward-ui .aw-p-share`)??n.querySelector(`[data-panel="share"]`);e&&e!==G&&(W?.disconnect(),G=e,typeof ResizeObserver<`u`&&(W=new ResizeObserver(q),W.observe(e)));let t=n.querySelectorAll(`#arcward-ui .aw-p-share, #arcward-ui .aw-p-help, #arcward-ui .aw-p-options, #arcward-ui .aw-p-tool-dock, .aw-p-share, .aw-p-help, .aw-p-options, .aw-p-tool-dock, [data-panel="share"], [data-panel="help"], [data-panel="options"], [data-panel="tool-dock"]`),r=1/0;for(let e of t){if(e.hidden)continue;let t=e.getBoundingClientRect();t.width>0&&t.height>0&&t.top<204&&(r=Math.min(r,t.left))}if(Number.isFinite(r)){let e=Math.max(12,Math.ceil(U.innerWidth-r+8)),t=Math.max(112,Math.ceil(g.getBoundingClientRect().width)),i=P?Math.max(t,272):t,a=U.innerWidth-e-i,o=n.querySelector(`#arcward-ui .aw-p-compass`)??n.querySelector(`.aw-p-compass`)??n.querySelector(`[data-panel="compass"]`),s=o&&!o.hidden?o.getBoundingClientRect():null,c=!s||s.width<=0||a>=s.right+8;if(a>=12&&c&&r>=U.innerWidth-320){l.style.top=`12px`,l.style.right=`${e}px`;return}}l.style.top=``,l.style.right=``},J=()=>{let e=n.querySelector(`#arcward-ui .aw-ui`),t=K(),r=(e?.classList.contains(`aw-locked`)??!1)||n.pointerLockElement!=null;l.hidden=t||r,l.hidden&&P?H(!1):l.hidden||q()},Y,X=()=>{if(Y||typeof MutationObserver>`u`)return;let e=n.querySelector(`#arcward-ui .aw-ui`);e&&(Y=new MutationObserver(J),Y.observe(e,{attributes:!0,attributeFilter:[`class`]}),J())},Z;X(),!Y&&typeof MutationObserver<`u`&&(Z=new MutationObserver(()=>{X(),Y&&(Z?.disconnect(),Z=void 0)}),Z.observe(n.body,{childList:!0,subtree:!0}));let Q=async()=>{if(F||I)return null;F=!0,D.disabled=!0,O.textContent=`Saving…`,g.disabled=!0;let n=x.checked,r=w.checked?2:1,c;try{let l=i(e.readCaptionInput());c=await u(e.canvas,{...e.provider?{provider:e.provider}:{},request:{scale:r,maxDim:a},...e.fallbackOnProviderError===void 0?{}:{fallbackOnProviderError:e.fallbackOnProviderError}});let d=c.nativeScale===r?1:r,{blob:f,width:p,height:m}=await s(c.source,c.width,c.height,{scale:d,caption:n?l:null,embedUrl:l.fullUrl,metadata:{url:l.fullUrl,source:l.fullUrl,software:`Arcward`,...n?{title:l.title}:{},...l.subtitle?{description:l.subtitle}:{}}});if(I)return null;let h=o(l.title,l.clock);(e.downloadBlob??ee)(f,h);let g=!1;try{if(e.copyText?await e.copyText(l.fullUrl):await navigator.clipboard.writeText(l.fullUrl),I)return null;g=!0,A.hidden=!0}catch{if(I)return null;A.value=l.fullUrl,A.hidden=!1,H(!0)}return I?null:(t.event(`ui.postcard.captured`,{captioned:n,scale:r,nativeScale:c.nativeScale??1,width:p,height:m,via:c.via,clipboardCopied:g,bytes:f.size}),B(g?`Postcard saved · Link copied`:`Postcard saved · Copy link above`,f),{blob:f,filename:h,url:l.fullUrl,width:p,height:m,via:c.via,clipboardCopied:g})}catch(e){let n=e instanceof Error?e.message:String(e);return t.event(`ui.postcard.failed`,{reason:n}),I||B(`Could not capture postcard`),null}finally{c?.release(),F=!1,D.disabled=!1,O.textContent=`Save postcard`,g.disabled=!1}},$=()=>H(!P),te=()=>{Q()},ne=()=>V(),re=e=>{P&&(e.target instanceof Node&&l.contains(e.target)||H(!1))},ie=e=>{if(!(e.defaultPrevented||e.isComposing||e.keyCode===229)&&!K()&&!n.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)){if((e.code===`Escape`||e.key===`Escape`)&&P){if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;e.preventDefault(),H(!1,!0)}else e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.code===`KeyP`&&(h(e.target)||h(n.activeElement)||(e.preventDefault(),Q()))}};return g.addEventListener(`click`,$),D.addEventListener(`click`,te),x.addEventListener(`change`,ne),n.addEventListener(`pointerdown`,re),n.addEventListener(`keydown`,ie),n.addEventListener(`pointerlockchange`,J),U?.addEventListener(`resize`,q),J(),{element:l,capture:Q,dispose(){if(!I&&(I=!0,clearTimeout(L),L=void 0,z(),W?.disconnect(),W=void 0,G=void 0,Y?.disconnect(),Y=void 0,Z?.disconnect(),Z=void 0,g.removeEventListener(`click`,$),D.removeEventListener(`click`,te),x.removeEventListener(`change`,ne),n.removeEventListener(`pointerdown`,re),n.removeEventListener(`keydown`,ie),n.removeEventListener(`pointerlockchange`,J),U?.removeEventListener(`resize`,q),l.remove(),c)){let e=Number(c.dataset.refCount??`1`),t=(Number.isFinite(e)?e:1)-1;t<=0?c.remove():c.dataset.refCount=String(t)}}}}function _(e){return!!e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`ts0`)&&Object.hasOwn(e,`s`)&&Object.hasOwn(e,`u`)&&Object.hasOwn(e,`h`)&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function v(e){return Array.isArray(e)&&e.length>=2&&Number.isFinite(e[0])&&Number.isFinite(e[1])}function y(e){if(e)try{e()}catch{}}function b(t){let i=document.getElementById(`game`)??document.querySelector(`canvas`);if(!i)return()=>{};let a=t.render?l(t.render):void 0,o,s=!1,u=t.sim?.on(`view`,e=>{!s&&e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`pos`)&&Object.hasOwn(e,`look`)&&Object.hasOwn(e,`timeS`)&&_(e.pos)&&v(e.look)&&Number.isFinite(e.timeS)&&(o={pos:e.pos,look:[e.look[0],e.look[1]],timeS:e.timeS})}),d=t.onRingChange?.(()=>{o=void 0}),f=g({canvas:i,...a?{provider:a.provider,nativeScaleCapture:!0,fallbackOnProviderError:!0}:{},onExitPointerLock:()=>y(()=>t.exitPointerLock?.()),readCaptionInput:()=>{let i=location.origin,a=t.spec;if(!a)return{address:t.address,origin:i};let s=typeof a.generator==`string`?a.generator:void 0,l;try{l=t.readLiveView?.()}catch{l=void 0}if(l&&_(l.pos)&&v(l.look)&&o){let u={pos:l.pos,look:[l.look[0],l.look[1]],timeS:o.timeS},d=c(a,u.pos);return{address:e(a,t.address,u),ringClass:a.ringClass,...s?{generator:s}:{},...d?{optionBStrip:d}:{},dayFraction:n(a,r(u.pos,a.circumferenceM),u.timeS),origin:i}}if(o){let l=c(a,o.pos);return{address:e(a,t.address,o),ringClass:a.ringClass,...s?{generator:s}:{},...l?{optionBStrip:l}:{},dayFraction:n(a,r(o.pos,a.circumferenceM),o.timeS),origin:i}}return{address:t.address,ringClass:a.ringClass,...s?{generator:s}:{},dayFraction:t.address.t,origin:i}}});return()=>{s||(s=!0,y(u),y(d),y(()=>a?.dispose()),y(()=>f.dispose()))}}export{b as attachPostcardCapture};