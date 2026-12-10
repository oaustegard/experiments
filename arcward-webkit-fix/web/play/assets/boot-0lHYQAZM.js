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
import{Gn as e,H as t,Jn as n,Kn as r,W as i,Wn as a,bt as o,st as s,un as c,wt as l,xt as u}from"./frame-yield-Ci6ZZjFz.js";import{M as d,O as f,lt as p}from"./src-CBSex7a3.js";import{t as m}from"./shared-ring-context-SybA1S2w.js";import{_n as h,gn as g,vn as _,yn as v}from"./src-B7L4aCzj.js";var y=`arcward:sky-patrol`,b=9200,x=60*Math.PI/180,S=[`+S`,`+S/+U`,`+U`,`-S/+U`,`-S`,`-S/-U`,`-U`,`+S/-U`];function C(){return{visible:!1,x:0,y:0,trailVisible:!1,trailX:0,trailY:0,wingSpanPx:6,rollRad:0,opacity:0,glintRadiusPx:0}}var w={visible:!1,x:0,y:0,wClip:0},T={visible:!1,x:0,y:0,wClip:0},E={visible:!1,x:0,y:0,wClip:0};function D(e,t,n,r,i,a,o,s,c){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a)||!(a>0&&a<Math.PI)||!Number.isFinite(o)||!Number.isFinite(s)||!(o>0)||!(s>0))return c.visible=!1,c.x=0,c.y=0,c.wClip=0,c;let l=Math.cos(r),u=Math.sin(r),d=Math.cos(i),f=Math.sin(i),p=d*l*e+d*u*t+n*f;if(!Number.isFinite(p)||p<=1)return c.visible=!1,c.x=0,c.y=0,c.wClip=0,c;let m=Math.tan(.5*a);if(!Number.isFinite(m)||m<=0)return c.visible=!1,c.x=0,c.y=0,c.wClip=0,c;let h=1/m,g=o/s,_=-u,v=l,y=-f*l,b=-f*u,x=d,S=h/g*(e*_+t*v)/p,C=h*(e*y+t*b+n*x)/p,w=(S*.5+.5)*o,T=(.5-C*.5)*s;return!Number.isFinite(w)||!Number.isFinite(T)?(c.visible=!1,c.x=0,c.y=0,c.wClip=0,c):(c.visible=w>=-64&&w<=o+64&&T>=-64&&T<=s+64,c.x=w,c.y=T,c.wClip=p,c)}function O(t,n,r,i,a,o){if(!t||!n||!r||!Number.isFinite(r.circumferenceM)||!(r.circumferenceM>0))return o.visible=!1,o.trailVisible=!1,o;let s=n.fovYRad!==void 0&&Number.isFinite(n.fovYRad)&&n.fovYRad>0&&n.fovYRad<Math.PI?n.fovYRad:x,c=e(n.pos,t.pos,r.circumferenceM),l=t.pos.u-n.pos.u,u=t.pos.h-n.pos.h,d=D(c,l,u,n.yawRad,n.pitchRad,s,i,a,w);if(!d.visible)return o.visible=!1,o.trailVisible=!1,o;let f=Number.isFinite(t.wingSpanM)&&t.wingSpanM>0?t.wingSpanM:6,p=Number.isFinite(t.bankRad)?t.bankRad:0,m=Number.isFinite(t.yawRad)?t.yawRad:0,h=Number.isFinite(t.distanceM)&&t.distanceM>=0?t.distanceM:b,g=Number.isFinite(t.glintStrength)?Math.max(0,Math.min(1,t.glintStrength)):0,_=Math.max(1,f*.5),v=Math.cos(p),y=Math.sin(p),S=-Math.sin(m),C=Math.cos(m),O=D(c+S*_*v,l+C*_*v,u-_*y,n.yawRad,n.pitchRad,s,i,a,T),k=p*.65,A=Math.max(4.5,Math.min(26,f/Math.max(80,d.wClip)*a*.9));if(O.visible){let e=O.x-d.x,t=O.y-d.y,n=Math.hypot(e,t);Number.isFinite(n)&&n>=1.2&&(k=Math.atan2(t,e),A=Math.max(4.5,Math.min(28,n*2)))}let j=t.kind===`patrol`?2.4:1.5,M=D(c-t.velS*j,l-t.velU*j,u-t.velH*j,n.yawRad,n.pitchRad,s,i,a,E),N=.34+.62*Math.max(0,Math.min(1,1-h/b))+g*.28;return o.visible=!0,o.x=d.x,o.y=d.y,o.trailVisible=M.visible&&(g>=.22||t.kind===`patrol`),o.trailX=M.x,o.trailY=M.y,o.wingSpanPx=Number.isFinite(A)?A:6,o.rollRad=Number.isFinite(k)?k:0,o.opacity=Number.isFinite(N)?Math.max(.2,Math.min(.98,N)):.34,o.glintRadiusPx=g>=.28?2.2+g*(t.isFocused?5.2:3.8):0,o}function k(e){if(!Number.isFinite(e))return`000° +S`;let t=(e%360+360)%360,n=Math.round(t/45)%8;return`${String(Math.round(t)%360).padStart(3,`0`)}° ${S[n]??`+S`}`}function A(e){return!Number.isFinite(e)||e<0?`0 m`:e<1e3?`${Math.round(e)} m`:`${(e/1e3).toFixed(1)} km`}function j(e){return Number.isFinite(e)?`${(Math.round(e)||0).toLocaleString(`en-US`)} m`:`0 m`}var M=`http://www.w3.org/2000/svg`,N=`aw-sky-patrol-css`,P=`
.aw-sky-patrol-svg {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 5;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
.aw-sky-patrol-svg[hidden] { display: none; }
.aw-sky-patrol-hud {
  position: fixed;
  top: 90px;
  left: 16px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-width: min(352px, calc(100dvw - 32px));
  padding: 8px 11px;
  border-radius: 12px;
  border: 1px solid rgb(255 255 255 / 0.20);
  background: rgb(10 14 22 / 0.84);
  backdrop-filter: blur(12px);
  color: #f3f6fb;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.42);
}
.aw-sky-patrol-hud[hidden],
html.aw-clean .aw-sky-patrol-hud,
html.aw-clean .aw-sky-patrol-svg,
body.aw-clean .aw-sky-patrol-hud,
body.aw-clean .aw-sky-patrol-svg,
.aw-clean .aw-sky-patrol-hud,
.aw-clean .aw-sky-patrol-svg,
.aw-ui.aw-clean .aw-sky-patrol-hud,
.aw-ui.aw-clean .aw-sky-patrol-svg,
body:has(.aw-ui.aw-clean) .aw-sky-patrol-hud,
body:has(.aw-ui.aw-clean) .aw-sky-patrol-svg {
  display: none;
}
.aw-sky-patrol-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-sky-patrol-title {
  font-weight: 600;
  color: #ffe2ad;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-sky-patrol-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.aw-sky-patrol-btn {
  pointer-events: auto;
  cursor: pointer;
  min-width: 24px;
  min-height: 24px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.30);
  background: rgb(255 255 255 / 0.10);
  color: #f3f6fb;
  font: 500 11px/1.2 inherit;
  white-space: nowrap;
}
.aw-sky-patrol-btn[aria-pressed="true"] {
  border-color: rgb(255 200 114 / 0.72);
  background: rgb(255 200 114 / 0.22);
  color: #fff6e5;
}
.aw-sky-patrol-btn:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
.aw-sky-patrol-metrics,
.aw-sky-patrol-sighting {
  color: #d6dfec;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-sky-patrol-sighting[hidden],
.aw-sky-patrol-metrics[hidden] {
  display: none;
}
.aw-sky-patrol-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (max-width: 680px) {
  .aw-sky-patrol-hud {
    top: 86px;
    left: 10px;
    max-width: calc(100dvw - 20px);
    padding: 6px 9px;
  }
  .aw-sky-patrol-btn {
    min-width: 36px;
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sky-patrol-hud,
  .aw-sky-patrol-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-sky-patrol-hud {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: ButtonBorder;
    box-shadow: none;
  }
  .aw-sky-patrol-title,
  .aw-sky-patrol-metrics,
  .aw-sky-patrol-sighting {
    color: CanvasText;
  }
  .aw-sky-patrol-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonBorder;
  }
  .aw-sky-patrol-btn[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-sky-patrol-btn:focus-visible {
    outline-color: Highlight;
  }
}
`;function F(e,t,n={}){let r=e.createElementNS(M,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,t);return r}function I(e,t,n,r,i){let a=Math.cos(r),o=Math.sin(r),s=a*n,c=o*n,l=i?n*.45:n*.28,u=-o*l,d=a*l,f=e-u*.55,p=t-d*.55,m=e-s+u,h=t-c+d,g=e+s+u,_=t+c+d,v=e+u*.35,y=t+d*.35;return`M${m.toFixed(1)},${h.toFixed(1)}L${f.toFixed(1)},${p.toFixed(1)}L${g.toFixed(1)},${_.toFixed(1)}L${v.toFixed(1)},${y.toFixed(1)}Z`}function L(e,t={}){let n=e.getElementById(N);n||(n=e.createElement(`style`),n.id=N,n.textContent=P,n.dataset.refCount=`0`,e.head.append(n));let r=Number.parseInt(n.dataset.refCount??`0`,10);n.dataset.refCount=String((Number.isFinite(r)&&r>0?r:0)+1);let i=!1,a=!0,o=``,s=``,c=``,l=F(e,`svg`,{class:`aw-sky-patrol-svg`,"aria-hidden":`true`,"data-sky-patrol":`overlay`}),u=[];for(let t=0;t<36;t++){let n=F(e,`g`,{"data-flyer-slot":String(t),visibility:`hidden`}),r=F(e,`line`,{"stroke-linecap":`round`,"stroke-width":`1.4`}),i=F(e,`path`,{stroke:`rgba(10, 14, 22, 0.72)`,"stroke-width":`0.9`}),a=F(e,`circle`,{fill:`#fff3c4`,visibility:`hidden`}),o=F(e,`circle`,{r:`13`,fill:`none`,stroke:`#ffc872`,"stroke-width":`1.25`,"stroke-dasharray":`4 3`,visibility:`hidden`}),s=F(e,`rect`,{rx:`5`,ry:`5`,height:`19`,fill:`rgba(10, 14, 22, 0.84)`,stroke:`rgba(255, 200, 114, 0.58)`,"stroke-width":`1`,visibility:`hidden`}),c=F(e,`text`,{fill:`#fff5df`,"font-size":`10.5`,"font-weight":`600`,"dominant-baseline":`central`,visibility:`hidden`});n.append(r,i,a,o,s,c),l.append(n),u.push({group:n,trail:r,wing:i,glint:a,focusRing:o,tagRect:s,tagText:c,lastTrailKey:``,lastWingKey:``,lastTagText:``})}let d=e.createElement(`section`);d.className=`aw-sky-patrol-hud`,d.setAttribute(`role`,`region`),d.setAttribute(`aria-label`,`Sky patrol and soaring fauna telemetry`),d.dataset.skyPatrol=`hud`;let f=e.createElement(`div`);f.className=`aw-sky-patrol-row`;let p=e.createElement(`span`);p.className=`aw-sky-patrol-title`,p.textContent=`Sky Patrol & Soaring`;let m=e.createElement(`div`);m.className=`aw-sky-patrol-actions`;let h=e.createElement(`button`);h.type=`button`,h.className=`aw-sky-patrol-btn`,h.dataset.action=`cycle-sky-patrol`,h.setAttribute(`aria-label`,`Cycle tracked sky sighting`),h.textContent=`Next`;let g=e.createElement(`button`);g.type=`button`,g.className=`aw-sky-patrol-btn`,g.dataset.action=`toggle-sky-patrol`,g.setAttribute(`aria-pressed`,`true`),g.setAttribute(`aria-label`,`Toggle sky patrol overlay (Shift+Y)`),g.textContent=`Sky (⇧Y)`,m.append(h,g),f.append(p,m);let _=e.createElement(`div`);_.className=`aw-sky-patrol-metrics`,_.dataset.skyPatrol=`metrics`,_.textContent=`Scanning upper sky…`;let v=e.createElement(`div`);v.className=`aw-sky-patrol-sighting`,v.dataset.skyPatrol=`sighting`,v.textContent=`No target locked`;let y=e.createElement(`div`);y.className=`aw-sky-patrol-sr`,y.setAttribute(`aria-live`,`polite`),d.append(f,_,v,y);let b=()=>{let t=e.documentElement?.classList?.contains(`aw-clean`)===!0||e.body?.classList?.contains(`aw-clean`)===!0;if(!t&&typeof e.querySelector==`function`)try{t=e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null}catch{t=!1}let n=a&&!t;l.style.display=n?``:`none`,d.hidden=t,h.hidden=!a,_.hidden=!a,v.hidden=!a,g.setAttribute(`aria-pressed`,String(a))},x=e=>{let n=!!e;if(a===n)b();else{a=n,b(),y.textContent=a?`Sky patrol overlay shown.`:`Sky patrol overlay hidden.`;try{t.onToggle?.(a)}catch{}}},S=()=>{x(!a)},w=()=>{try{t.onCycle?.()}catch{}},T=e=>{if(!e)return;let t=e.code===`Escape`||e.key===`Escape`,n=e.code===`KeyY`&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey;t||n||e.stopPropagation()};g.addEventListener(`click`,S),h.addEventListener(`click`,w),d.addEventListener(`keydown`,T),e.body.append(l,d),b();let E=C();return{svg:l,hud:d,toggleButton:g,cycleButton:h,liveRegion:y,isVisible:()=>a,setVisible:x,toggle:()=>(x(!a),a),update:(e,t,n,r,a)=>{if(i)return;b();let d=e.telemetry,f=`Flocks ${d.flockCount} · Patrol ${d.patrolCount} · Lift +${d.maxThermalLiftMps.toFixed(1)} m/s · Glint ${d.glintCount}`;f!==o&&(o=f,_.textContent=f);let p=d.leadSighting,m=p?`${p.label} · ${k(p.bearingDeg)} · Alt ${j(p.pos.h)} · ${A(p.distanceM)}`:`Scanning thermal corridors…`;if(m!==s&&(s=m,v.textContent=m),p&&p.id!==c&&(c=p.id,y.textContent=m),l.style.display===`none`||!Number.isFinite(r)||!Number.isFinite(a)||!(r>0)||!(a>0))return;let h=Math.min(u.length,e.flyers.length);for(let i=0;i<u.length;i++){let o=u[i];if(!o)continue;if(i>=h){o.group.setAttribute(`visibility`,`hidden`);continue}let s=e.flyers[i];if(!s||(O(s,t,n,r,a,E),!E.visible)){o.group.setAttribute(`visibility`,`hidden`);continue}o.group.setAttribute(`visibility`,`visible`);let c=s.kind===`patrol`?s.glintStrength>=.35?`#ffe6a6`:`#c6d8f2`:s.archetype===`sky-leviathan`?`#a9e7d6`:`#f3d8a3`,l=`${E.x.toFixed(1)}:${E.y.toFixed(1)}:${E.wingSpanPx.toFixed(1)}:${E.rollRad.toFixed(2)}:${s.kind}`;if(l!==o.lastWingKey&&(o.lastWingKey=l,o.wing.setAttribute(`d`,I(E.x,E.y,E.wingSpanPx*.5,E.rollRad,s.kind===`patrol`))),o.wing.setAttribute(`fill`,c),o.wing.setAttribute(`fill-opacity`,E.opacity.toFixed(2)),E.trailVisible){let e=`${E.x.toFixed(1)}:${E.y.toFixed(1)}:${E.trailX.toFixed(1)}:${E.trailY.toFixed(1)}`;e!==o.lastTrailKey&&(o.lastTrailKey=e,o.trail.setAttribute(`x1`,E.trailX.toFixed(1)),o.trail.setAttribute(`y1`,E.trailY.toFixed(1)),o.trail.setAttribute(`x2`,E.x.toFixed(1)),o.trail.setAttribute(`y2`,E.y.toFixed(1)));let t=s.glintStrength>=.3?`#ffe08a`:`#8ec5ff`,n=Math.max(.18,Math.min(.75,.25+s.glintStrength*.55));o.trail.setAttribute(`stroke`,t),o.trail.setAttribute(`stroke-opacity`,n.toFixed(2)),o.trail.setAttribute(`visibility`,`visible`)}else o.trail.setAttribute(`visibility`,`hidden`);if(E.glintRadiusPx>.5?(o.glint.setAttribute(`cx`,E.x.toFixed(1)),o.glint.setAttribute(`cy`,E.y.toFixed(1)),o.glint.setAttribute(`r`,E.glintRadiusPx.toFixed(1)),o.glint.setAttribute(`fill-opacity`,Math.min(.95,.4+s.glintStrength*.55).toFixed(2)),o.glint.setAttribute(`visibility`,`visible`)):o.glint.setAttribute(`visibility`,`hidden`),s.isFocused){o.focusRing.setAttribute(`cx`,E.x.toFixed(1)),o.focusRing.setAttribute(`cy`,E.y.toFixed(1)),o.focusRing.setAttribute(`visibility`,`visible`);let e=`${s.label} · ${A(s.distanceM)}`;e!==o.lastTagText&&(o.lastTagText=e,o.tagText.textContent=e);let t=Math.max(84,e.length*6.2+12),n=Math.max(10,Math.min(r-t-10,E.x+16)),i=Math.max(10,Math.min(a-28,E.y-10));o.tagRect.setAttribute(`x`,n.toFixed(1)),o.tagRect.setAttribute(`y`,i.toFixed(1)),o.tagRect.setAttribute(`width`,t.toFixed(1)),o.tagRect.setAttribute(`visibility`,`visible`),o.tagText.setAttribute(`x`,(n+6).toFixed(1)),o.tagText.setAttribute(`y`,(i+9.5).toFixed(1)),o.tagText.setAttribute(`visibility`,`visible`)}else o.focusRing.setAttribute(`visibility`,`hidden`),o.tagRect.setAttribute(`visibility`,`hidden`),o.tagText.setAttribute(`visibility`,`hidden`)}},announce(e){i||(y.textContent=e)},destroy(){if(!i&&(i=!0,d.removeEventListener(`keydown`,T),g.removeEventListener(`click`,S),h.removeEventListener(`click`,w),l.remove(),d.remove(),n)){let e=Number.parseInt(n.dataset.refCount??`1`,10),t=Math.max(0,(Number.isFinite(e)?e:1)-1);t===0?n.remove():n.dataset.refCount=String(t)}}}}var R=32,z=R*64,B=9.72,V=Math.PI*2,H=180/Math.PI,U=[`Kzin-Wing`,`Rim-Scout`,`Spinward Cutter`,`Arch-Lancer`,`Dawn-Talon`,`Shadow-Dart`],W=[`Ring-Kite`,`Arch-Mantle`,`Sky-Leviathan`];function G(e){let t=e|0;return t^=t>>>16,t=Math.imul(t,2146121005),t^=t>>>15,t=Math.imul(t,2221713035),t^=t>>>16,t>>>0}function ee(e){return typeof e==`bigint`?G(Number(e&4294967295n)^G(Number(e>>32n&4294967295n))):typeof e==`number`&&Number.isFinite(e)?G(Math.floor(e)):1821285621}function K(e,t,n,r){return G(e^Math.imul(t|0,2654435761)^Math.imul(n|0,2246822519)^(r|0))/4294967296}function q(e){return!!e&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0&&Number.isFinite(e.widthM)&&e.widthM>0&&Number.isFinite(e.radiusM)&&e.radiusM>0}function J(e){return!!e&&typeof e==`object`&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Y(e,t){let i=t/64;if(!Number.isFinite(i)||i<=0)return{ts0:0,s:0,u:e.u,h:e.h};let a=r(Math.floor(e.ts0),i),o=(e.ts0-Math.floor(e.ts0))*64;return n({ts0:a,s:e.s+o,u:e.u,h:e.h},t)}function te(e){try{return s(e)}catch{return`${e.name??`ring`}:fallback`}}function ne(e,t,n){if(e.cachedRingKey===n&&e.catalogAttempted)return e.cachedCatalog;e.cachedRingKey=n,e.catalogAttempted=!0,e.cachedGliders.length=0;try{e.cachedCatalog=d(t);for(let t of e.cachedCatalog.airIds){let n=e.cachedCatalog.species[t];n&&n.bodyPlan===`glider`&&e.cachedGliders.push(n)}}catch{e.cachedCatalog=null}return e.cachedCatalog}function re(e,t,n,r){let i=K(t,n,11,3);if(i>.86){let i=e.find(e=>e.bodyLengthM>=4)??e[0];return r.archetype=`sky-leviathan`,r.label=W[2],r.speciesKey=i?.speciesKey??`sky-leviathan`,r.wingSpanM=24+K(t,n,12,1)*8,r.cruiseSpeedMps=18+K(t,n,12,2)*5,r}if(i>.45){let a=e[Math.floor(i*e.length)%Math.max(1,e.length)];return r.archetype=`arch-mantle`,r.label=W[1],r.speciesKey=a?.speciesKey??`arch-mantle`,r.wingSpanM=9.5+K(t,n,13,1)*4.5,r.cruiseSpeedMps=a?Math.max(14,Math.min(28,a.cruiseSpeedMps*1.15)):16+K(t,n,13,2)*6,r}let a=e[0];return r.archetype=`ring-kite`,r.label=W[0],r.speciesKey=a?.speciesKey??`ring-kite`,r.wingSpanM=4.2+K(t,n,14,1)*2.8,r.cruiseSpeedMps=a?Math.max(12,Math.min(24,a.cruiseSpeedMps)):14+K(t,n,14,2)*5,r}function ie(e,t,n,r,i,a,o,s,c){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(s)||!(o>.02))return 0;let l=Math.hypot(n,r,i);if(!Number.isFinite(l)||l<=.001)return 0;let u=n/l,d=r/l,f=i/l,p=Math.hypot(a[0],a[1],a[2]);if(!Number.isFinite(p)||p<=.001)return 0;let m=a[0]/p,h=a[1]/p,g=a[2]/p,_=u+m,v=d+h,y=f+g,b=Math.hypot(_,v,y);if(!Number.isFinite(b)||b<=.001)return 0;let x=Math.sin(t),S=Math.cos(t),C=-Math.sin(e),w=Math.cos(e),T=C*x,E=w*x,D=S,O=Math.abs((T*_+E*v+D*y)/b),k=Math.max(0,Math.min(1,O))**(c?10:22),A=1/(1+s/6500*(s/6500)),j=k*Math.max(0,Math.min(1,o))*A;return Number.isFinite(j)?c?Math.min(.45,j*.65):Math.min(1,j):0}function ae(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||e===0&&t===0)return 0;let n=Math.atan2(t,e)*H%360;return n<0?n+360:n===0?0:n}function oe(){return{lightSample:o(),thermalSample:h(),thermals:[],simThermalColumns:[],scratchColumns:[],flyers:[],seenSectors:new Set,scratchTraits:{archetype:`ring-kite`,label:W[0],speciesKey:`ring-kite`,wingSpanM:5,cruiseSpeedMps:16},cachedGliders:[],cachedRingKey:null,cachedCatalog:null,catalogAttempted:!1,focusedId:null,focusedIndex:0}}function se(t,n){let{spec:i,observer:o}=n;if(!q(i)||!o||!J(o.pos))return null;let s=Number.isFinite(n.timeS)?n.timeS:0,c=!!n.reducedMotion,d=te(i),f=Y(o.pos,i.circumferenceM),p=ee(i.seed),m=n.thermalTuning??v,h=n.groundElevationM!==void 0&&Number.isFinite(n.groundElevationM)?n.groundElevationM:Math.max(0,f.h-2),y=Math.min(i.widthM*.48,Math.max(120,i.widthM*.48)),x=Number.isFinite(i.gravityG)&&i.gravityG>0?i.gravityG*9.80665:B,S=a(f),C=Number.isFinite(S)?S:f.ts0*64+f.s;l(i,C,f.u,s,t.lightSample);let w=u(i,C,s),T=Math.max(1,i.circumferenceM/64),E=Math.max(1,Math.round(T/R)),D=Math.floor(f.ts0/R);if(t.thermals.length=0,t.simThermalColumns.length=0,t.scratchColumns.length=0,n.features&&n.features.length>0)try{g(i,null,f,b,t.scratchColumns,m,n.features);for(let e=0;e<t.scratchColumns.length&&e<8;e++){let n=t.scratchColumns[e];n&&(t.simThermalColumns.push(n),t.thermals.push({id:`sim-thermal-${e}`,pos:n.pos,radiusM:n.radiusM,peakLiftMps:n.peakLiftMps,source:n.kind===`spire`?`spire`:`ridge`}))}}catch{}ne(t,i,d);let O=Math.min(2,Math.floor((E-1)/2)),k=t.seenSectors;k.clear();for(let e=-O;e<=O;e++){let n=r(D+e,E);if(k.has(n))continue;if(k.add(n),t.thermals.length>=10)break;let a=X((K(p,n,1,0)-.5)*Math.min(i.widthM*.72,9e3),y),o=K(p,n,2,0)*z,s=Y({ts0:n*R,s:o,u:a,h:h+260+K(p,n,3,0)*620},i.circumferenceM),c=t.lightSample.sunVisible>.05&&t.lightSample.sunVisible<.55,l=2.2+K(p,n,4,0)*4.4+(c?1.8:0),u=340+K(p,n,5,0)*380,d={id:`sky-col-${n}`,kind:`spire`,pos:s,radiusM:u,heightM:2900,peakLiftMps:l,conditionScale:1};t.simThermalColumns.push(d),t.thermals.push({id:`sky-thermal-${n}`,pos:s,radiusM:u,peakLiftMps:l,source:c?`terminator`:`ridge`})}t.flyers.length=0;for(let n=0;n<t.thermals.length&&!(t.flyers.length>=27);n++){let r=t.thermals[n];if(!r)continue;let a=G(p^Math.imul(n+1,668265261)),o=re(t.cachedGliders,a,n,t.scratchTraits),l=o.archetype===`sky-leviathan`?1:3+a%3,u=Math.max(140,r.radiusM*.65),d=a%2==0?1:-1;for(let n=0;n<l&&!(t.flyers.length>=27);n++){let l=u*(.72+n*.14),p=o.cruiseSpeedMps*(.92+n*37%17*.01),g=d*p/l,v=c?.35:1,b=K(a,n,7,1)*V+s*g*v,S=Math.cos(b),C=Math.sin(b),w=Math.sin(b*.5+n)*(c?8:26),T=120+n*42+w,E=Y({ts0:r.pos.ts0,s:r.pos.s+l*S,u:X(r.pos.u+l*C,y),h:Math.max(h+150,Math.min(h+2750,r.pos.h+T))},i.circumferenceM),D=-d*p*C,O=d*p*S,k=Math.atan2(O,D),A=r.peakLiftMps*.5;try{let e=Math.max(0,E.h-h);_(i,E,e,s,t.simThermalColumns,0,t.thermalSample,m),Number.isFinite(t.thermalSample.liftMps)&&(A=t.thermalSample.liftMps)}catch{}let j=A*.55,M=Math.atan2(p*p/l,x)*d,N=c?0:Math.sin(s*1.4+n*1.9)*.04,P=Math.max(-.58,Math.min(.58,M+N)),F=e(f,E,i.circumferenceM),I=E.u-f.u,L=E.h-f.h,R=Math.hypot(F,I);if(R>9200)continue;let z=Math.hypot(R,L),B=Math.atan2(L,Math.max(1,R))*H,U=ae(F,I),W=ie(k,P,-F,-I,-L,t.lightSample.sunDirLocal,t.lightSample.sunVisible,z,c);t.flyers.push({id:`${r.id}-m${n}`,kind:`flock`,archetype:o.archetype,label:o.label,flockId:r.id,speciesKey:o.speciesKey,pos:E,velS:D,velU:O,velH:j,yawRad:k,bankRad:P,wingSpanM:o.wingSpanM,glintStrength:W,thermalLiftMps:A,distanceM:z,bearingDeg:U,elevationDeg:B,isFocused:!1})}}let A=r(D,E),j=A*R,M=X((K(p,A,29,0)-.5)*Math.min(i.widthM*.35,3e3),y*.7);for(let n=0;n<3&&!(t.flyers.length>=36);n++){let r=G(p^Math.imul(A+1,2246822507)^Math.imul(n+17,2654435769)),a=U[n%U.length]??`Kzin-Wing`,o=n%2==0?1:-1,l=46+r%18,u=5800+r%1600,d=c?.35:1,m=(K(r,n,31,0)+s*l*d/u)*V*o,g=2400+n*950,_=Math.min(y*.78,1100+n*650),v=z*.5+Math.cos(m)*g,b=M+Math.sin(m)*_,x=h+680+n*390+Math.sin(m*2)*(c?12:48),S=-Math.sin(m)*g*o,C=Math.cos(m)*_*o,w=Math.max(1,Math.hypot(S,C)),T=S/w,E=C/w,D=-E,O=T,k=Math.atan2(E,T),N=Math.max(-.52,Math.min(.52,o*.28*Math.cos(m)));for(let r=0;r<3&&!(t.flyers.length>=36);r++){let o=r===0?0:-55,s=r===0?0:r===1?-46:46,u=Y({ts0:j,s:v+T*o+D*s,u:X(b+E*o+O*s,y),h:Math.min(h+2800,x+(r===0?0:12))},i.circumferenceM),d=e(f,u,i.circumferenceM),p=u.u-f.u,m=u.h-f.h,g=Math.hypot(d,p);if(g>9200)continue;let _=Math.hypot(g,m),S=Math.atan2(m,Math.max(1,g))*H,C=ae(d,p),w=n%2==0?`kzin-wing`:`rim-cutter`,A=ie(k,N,-d,-p,-m,t.lightSample.sunDirLocal,t.lightSample.sunVisible,_,c);t.flyers.push({id:`patrol-${n}-w${r}`,kind:`patrol`,archetype:w,label:r===0?a:`${a} ${r+1}`,flockId:`patrol-${n}`,speciesKey:w,pos:u,velS:T*l,velU:E*l,velH:0,yawRad:k,bankRad:N,wingSpanM:w===`kzin-wing`?16.5:12,glintStrength:A,thermalLiftMps:0,distanceM:_,bearingDeg:C,elevationDeg:S,isFocused:!1})}}t.flyers.sort((e,t)=>e.distanceM-t.distanceM||(e.id<t.id?-1:1));let N=0;if(t.flyers.length>0){if(t.focusedId){let e=t.flyers.findIndex(e=>e.id===t.focusedId);e>=0&&(N=e)}t.focusedIndex=N;let e=t.flyers[N];e&&(t.focusedId=e.id,e.isFocused=!0)}else t.focusedIndex=0,t.focusedId=null;let P=0,F=0,I=0,L=0;for(let e of t.flyers)e.kind===`flock`?P++:F++,e.glintStrength>=.35&&I++,e.thermalLiftMps>L&&(L=e.thermalLiftMps);for(let e of t.thermals)e.peakLiftMps>L&&(L=e.peakLiftMps);let W={activeCount:t.flyers.length,flockCount:P,patrolCount:F,glintCount:I,maxThermalLiftMps:L,leadSighting:t.flyers[t.focusedIndex]??null};return{active:!0,ringKey:d,timeS:s,daylight:w,sunVisible:t.lightSample.sunVisible,reducedMotion:c,focusedIndex:t.focusedIndex,thermals:t.thermals.slice(),flyers:t.flyers.slice(),telemetry:W}}function ce(e){if(e.flyers.length===0)return e.focusedId=null,e.focusedIndex=0,null;let t=(e.focusedIndex+1)%e.flyers.length;e.focusedIndex=t;let n=e.flyers[t]??null;return e.focusedId=n?.id??null,n}function X(e,t){return Number.isFinite(e)?Math.max(-t,Math.min(t,e)):0}var le=Math.PI/180,ue=1200,de=450,fe=1e4,pe=6e4;function Z(e){return!!e&&typeof e==`object`&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Q(e){if(e)try{e()}catch{}}function $(e){try{let t=e();if(typeof t==`number`&&Number.isFinite(t))return t}catch{}return Date.now()}function me(e){if(typeof e!=`string`||!e)return!1;try{return new URLSearchParams(e).get(`benchShot`)===`1`}catch{return!1}}function he(e,n){if(!e||!n||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.code!==`KeyY`)return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(i(t[e]))return!0}}catch{}if(i(e.target)||i(n.activeElement)||t(n))return!0;try{if(n.querySelector?.(`[aria-modal="true"]:not([hidden])`)!=null||n.querySelector?.(`.aw-ui.aw-clean`)!=null||n.querySelector?.(`.aw-clean`)!=null)return!0}catch{return!0}return!!(n.documentElement?.classList?.contains(`aw-clean`)||n.body?.classList?.contains(`aw-clean`))}function ge(e,t){if(t!==void 0)return{value:!!t,subscribe:()=>()=>{}};let n=typeof e?.matchMedia==`function`?e.matchMedia(`(prefers-reduced-motion: reduce)`):null;return n?{value:!!n.matches,subscribe(e){let t=t=>{e(!!t.matches)};return typeof n.addEventListener==`function`?(n.addEventListener(`change`,t),()=>n.removeEventListener(`change`,t)):()=>{}}}:{value:!1,subscribe:()=>()=>{}}}function _e(e,t={}){let n=t.doc??(typeof document<`u`?document:void 0),r=t.win??n?.defaultView??(typeof window<`u`?window:void 0),i;try{i=r?.location?.search}catch{i=void 0}if(!e?.spec||me(i))return{get visible(){return!1},setVisible(){},toggleVisible(){return!1},cycleSighting(){return null},getSnapshot(){return null},stepNow(){return null},stop(){}};let a=e.spec,o=t.intervalMs!==void 0&&Number.isFinite(t.intervalMs)&&t.intervalMs>=0?Math.min(pe,Math.max(16,t.intervalMs)):50,s=t.nowMs??(()=>Date.now()),l=ge(r,t.reducedMotion),u=l.value,d=!1,h=!0,g=null,_=oe(),v=null,b=null,x=!1,S=t.featuresOverride??null,C=null,w=t.groundElevationM,T=e.address?.look?.[0],E=e.address?.look?.[1],D=Number.isFinite(T)?T*le:0,O=Number.isFinite(E)?E*le:0,k={ts0:0,s:0,u:0,h:12},A=0,j=!1,M=$(s),N=M-o,P=M-fe,F=null,I=0,R=e=>{if(b||x)return b;try{b=m(e)}catch{x=!0,b=null}return b},z=e=>{if(t.featuresOverride!==void 0){S=t.featuresOverride;return}let n=R(a);if(n&&(!C||Math.hypot(e.u-C.u,(e.ts0-C.ts0)*64+(e.s-C.s))>de)){C={...e};try{S=f(n,e,ue)}catch{S=null}if(t.groundElevationM===void 0)try{let t=p(n,e.ts0,e.s,e.u);Number.isFinite(t)&&(w=t)}catch{}}},B=()=>{let t=null,n=null;try{t=e.readCurrentView?.()??null}catch{t=null}try{n=e.readLiveView?.()??null}catch{n=null}let r=n?.pos??t?.pos??k,i=Z(r)?r:k,a=n&&Array.isArray(n.look)&&Number.isFinite(n.look[0])?n.look[0]:t&&Array.isArray(t.look)&&Number.isFinite(t.look[0])?t.look[0]:D,o=n&&Array.isArray(n.look)&&Number.isFinite(n.look[1])?n.look[1]:t&&Array.isArray(t.look)&&Number.isFinite(t.look[1])?t.look[1]:O,c=$(s),l;return l=t&&Number.isFinite(t.timeS)?t.timeS:j?A:Math.max(0,(c-M)/1e3),{observer:{pos:i,yawRad:a,pitchRad:o},timeS:l}},V=e=>{if(r&&typeof r.dispatchEvent==`function`&&typeof CustomEvent==`function`)try{r.dispatchEvent(new CustomEvent(y,{detail:e}))}catch{}},H=()=>{if(d)return null;let{observer:e,timeS:t}=B();z(e.pos);let i=se(_,{spec:a,observer:e,timeS:t,reducedMotion:u,features:S,groundElevationM:w});if(!i)return null;if(v=i,g){let t=r?.innerWidth||n?.documentElement?.clientWidth||0,o=r?.innerHeight||n?.documentElement?.clientHeight||0;g.update(i,e,a,t,o)}let o=i.telemetry.leadSighting,l=$(s);if(o&&(o.id!==F||l-P>=fe)){F=o.id,P=l;try{c.event(`sky_patrol.sighting`,{id:o.id,kind:o.kind,archetype:o.archetype,distanceM:Math.round(o.distanceM),glintCount:i.telemetry.glintCount})}catch{}}return V(i),i},U=()=>{try{return!!n?.hidden}catch{return!1}},W=()=>{let e=I;I=0,e&&typeof r?.cancelAnimationFrame==`function`&&Q(()=>r.cancelAnimationFrame(e))},G=()=>{if(d)return null;let e=ce(_);return H(),e};n&&t.mountOverlay!==!1&&(g=L(n,{onToggle(e){h=e;try{c.event(`sky_patrol.toggle`,{visible:e})}catch{}e?K():W()},onCycle(){G()}}));let ee=e=>{!d&&n&&e?.code===`KeyY`&&(he(e,n)||(e.preventDefault(),g?h=g.toggle():(h=!h,h?K():W())))},K=()=>{if(!(d||!h||U()||I!==0||typeof r?.requestAnimationFrame!=`function`))try{I=r.requestAnimationFrame(()=>{if(I=0,d||!h||U())return;let e=$(s);e-N>=o&&(N=e,H()),K()})}catch{I=0}},q=()=>{d||(U()?W():h&&(N=$(s)-o,H(),K()))},J;try{J=e.sim?.on(`view`,e=>{!d&&e&&typeof e==`object`&&(Z(e.pos)&&(k=e.pos),Array.isArray(e.look)&&(Number.isFinite(e.look[0])&&(D=e.look[0]),Number.isFinite(e.look[1])&&(O=e.look[1])),Number.isFinite(e.timeS)&&(A=e.timeS,j=!0))})}catch{J=void 0}let Y;try{Y=e.onRingChange?.(e=>{!d&&e?.spec&&(a=e.spec,b=null,x=!1,S=t.featuresOverride??null,C=null,w=t.groundElevationM,Z(e.spawn)&&(k=e.spawn),Number.isFinite(e.timeS)&&(A=e.timeS,j=!0),H())})}catch{Y=void 0}let te=l.subscribe(e=>{u=e,H()});return r?.addEventListener(`keydown`,ee),n?.addEventListener(`visibilitychange`,q),H(),K(),{get visible(){return h},setVisible(e){d||(h=!!e,g?.setVisible(h),h?(N=$(s)-o,H(),K()):W())},toggleVisible(){return!d&&(h=g?g.toggle():!h,h?(N=$(s)-o,H(),K()):W(),h)},cycleSighting:G,getSnapshot:()=>v,stepNow:H,stop(){d||(d=!0,W(),Q(()=>r?.removeEventListener(`keydown`,ee)),Q(()=>n?.removeEventListener(`visibilitychange`,q)),Q(te),Q(J),Q(Y),Q(()=>g?.destroy()),g=null)}}}export{_e as attachSkyPatrol};