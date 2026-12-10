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
import{H as e,W as t,st as n,un as r}from"./frame-yield-Ci6ZZjFz.js";import{t as i}from"./shared-ring-context-SybA1S2w.js";import{gn as a,yn as o}from"./src-B7L4aCzj.js";var s={spire:!0,cascade:!0,waterfall:!0,terminator:!0};function c(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function l(e){return typeof e!=`string`||e.length===0||e.length>256?null:e}function u(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.min(Math.max(e,t),n);return i===0?0:i}function d(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=c(e,`pos`);if(!t||typeof t!=`object`||Array.isArray(t))return null;let n=c(t,`ts0`),r=c(t,`s`),i=c(t,`u`),a=c(t,`h`);if(typeof n!=`number`||typeof r!=`number`||typeof i!=`number`||typeof a!=`number`||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a))return null;let o=c(e,`kind`),l=typeof o==`string`&&Object.hasOwn(s,o)?o:`spire`,d=c(e,`phaseOffset`);return{pos:{ts0:n===0?0:n,s:r===0?0:r,u:i===0?0:i,h:a===0?0:a},radiusM:u(c(e,`radiusM`),4,600,28),heightM:u(c(e,`heightM`),12,2400,160),peakLiftMps:u(c(e,`peakLiftMps`),0,20,0),kind:l,...d===void 0?{}:{phaseOffset:u(d,0,1,0)}}}function f(e){if(!Array.isArray(e)||e.length===0)return[];let t=[];for(let n=0;n<e.length&&t.length<12;n++){let r=d(e[n]);r&&t.push(r)}return t}function p(e){let t=!1,n=n=>{if(!t&&e&&typeof e.postMessage==`function`)try{e.postMessage(n)}catch{t=!0}};return{send(e,t,r){let i=l(e);if(!i)return;let a=r&&typeof r==`object`&&!Array.isArray(r)?r:void 0;n({type:`setPlumes`,ringKey:i,plumes:f(t),active:a?.active??!0,...typeof a?.reducedMotion==`boolean`?{reducedMotion:a.reducedMotion}:{}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){let t=l(e);n({type:`clear`,...t?{ringKey:t}:{}})},close(){if(!t){t=!0;try{e?.close?.()}catch{}}}}}var m=3500,h={plumes:[],nearestDistM:null,nearestKind:null,nearestLiftMps:0,insideLiftMps:0,insideId:null};function g(e){return!!e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`ts0`)&&Object.hasOwn(e,`s`)&&Object.hasOwn(e,`u`)&&Object.hasOwn(e,`h`)&&typeof e.ts0==`number`&&typeof e.s==`number`&&typeof e.u==`number`&&typeof e.h==`number`&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function _(e,t,n){let r=Math.abs(n);if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(r)||r<=0)return 0;let i=e<0==t<0?1:-1,a=Math.abs(e)%r,o=Math.abs(t)%r;if(a===0||o===0)return 0;if(a*o<9e15){let e=a*o%r;return e===0?0:i*e}let s=Math.floor(a),c=(a-s)*o%r,l=o;for(;s>0;)s%2==1&&(c=(c+l)%r),l=(l+l)%r,s=Math.floor(s/2);return c===0?0:i*c}function v(e,t,n){if(!Number.isFinite(n)||n<=0||!g(e)||!g(t))return 0;let r=t.ts0-e.ts0,i=t.s-e.s,a;if(Number.isFinite(r)&&Number.isFinite(i)&&Math.abs(r)<=1e10&&Math.abs(i)<=0xe8d4a51000)a=(r*64+i)%n;else{let r=(64%n+n)%n,i=_(e.ts0%n,r,n),o=_(t.ts0%n,r,n),s=e.s%n,c=t.s%n;a=(o-i+(c-s))%n}let o=n*.5;return a>o&&(a-=n),a<=-o&&(a+=n),a===0?0:a}function y(e,t,n,r=m,i,s=[]){if(!e||typeof e!=`object`||Array.isArray(e)||!g(n)||(Number.isFinite(e.atmosphere?.density)?e.atmosphere.density:0)<=.005)return h;let c=e.circumferenceM;if(!Number.isFinite(c)||c<=0)return h;let l=Number.isFinite(r)&&r>0?r:m,u=Array.isArray(s)?s:[];try{a(e,i===void 0?t:null,n,l,u,o,i)}catch{return h}if(u.length===0)return h;let d=[];for(let e=0;e<u.length;e++){let t=u[e];if(!t||!g(t.pos))continue;let r=v(n,t.pos,c),i=t.pos.u-n.u;if(!Number.isFinite(r)||!Number.isFinite(i))continue;let a=Math.hypot(r,i);if(!Number.isFinite(a)||a>l)continue;let o=(Number.isFinite(t.peakLiftMps)?Math.max(0,t.peakLiftMps):0)*(Number.isFinite(t.conditionScale)?Math.max(0,t.conditionScale):1);o<=.05||d.push({col:t,distM:a,liftMps:o})}if(d.length===0)return h;d.sort((e,t)=>e.distM-t.distM);let f=Math.min(d.length,12),p=[],_=null,y=0;for(let e=0;e<f;e++){let t=d[e];if(!t)continue;let r=t.col;p.push({pos:r.pos,radiusM:r.radiusM,heightM:r.heightM,peakLiftMps:t.liftMps,kind:r.kind});let i=n.h-r.pos.h;t.distM<=r.radiusM&&i>=-4&&i<=r.heightM&&t.liftMps>y&&(y=t.liftMps,_=r.id)}let b=d[0];return{plumes:p,nearestDistM:b?Math.round(b.distM):null,nearestKind:b?b.col.kind:null,nearestLiftMps:b?Math.round(b.liftMps*10)/10:0,insideLiftMps:Math.round(y*10)/10,insideId:_}}var b=`aw-thermal-plumes-styles`,x=new WeakMap,S=`
.aw-tp-hud {
  box-sizing: border-box;
  position: fixed;
  top: 168px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 24px);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 198, 92, 0.38);
  background: rgba(14, 16, 22, 0.84);
  color: #fff6e2;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-tp-hud[data-inside="true"] {
  border-color: rgba(114, 246, 210, 0.78);
}
.aw-tp-btn {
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
.aw-tp-btn:focus-visible {
  outline: 2px solid #ffc65c;
  outline-offset: 2px;
}
html.aw-clean .aw-tp-hud,
body:has(.aw-ui.aw-clean) .aw-tp-hud,
html[data-aw-clean] .aw-tp-hud,
body:has(.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden) .aw-tp-hud,
.aw-clean .aw-tp-hud {
  display: none;
}
@media (max-width: 600px) {
  .aw-tp-hud {
    max-width: calc(100dvw - 16px);
    padding: 4px 10px;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .aw-tp-btn {
    min-height: 36px;
    padding: 6px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-tp-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-tp-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-tp-btn {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-tp-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function C(e){let t=x.get(e)??0;if(x.set(e,t+1),e.getElementById(b))return;let n=e.createElement(`style`);n.id=b,n.textContent=S,(e.head??e.documentElement)?.appendChild(n)}function w(e){let t=x.get(e)??0,n=Math.max(0,t-1);if(n===0){x.delete(e);try{e.getElementById(b)?.remove()}catch{}}else x.set(e,n)}function T(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;try{return n(e)}catch{return``}}function E(e){try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden`)!=null}catch{return!1}}function D(n,r){if(!n||!r||n.isComposing||n.keyCode===229||n.defaultPrevented||n.repeat||n.code!==`KeyS`||!n.shiftKey||n.ctrlKey||n.metaKey||n.altKey||E(r))return!0;if(typeof r.querySelector==`function`)try{if(e(r)||r.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}let i=typeof n.composedPath==`function`?n.composedPath():void 0;if(Array.isArray(i)){for(let e=0;e<i.length;e++)if(t(i[e]))return!0}return!!(t(n.target)||t(r.activeElement))}function O(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},a=n.doc??globalThis.document,o=n.win??globalThis.window,s=n.renderSender??(n.renderPort?p(n.renderPort):null),c=!1,l=!0,u=!1,d=null,f=``,m=null,h=null,g=-1e3,_=null,v,b=null;C(a);let x=a.createElement(`div`);x.className=`aw-tp-hud`;let S=a.createElement(`span`);S.setAttribute(`role`,`status`),S.setAttribute(`aria-live`,`polite`);let E=a.createElement(`button`);E.type=`button`,E.className=`aw-tp-btn`,E.setAttribute(`aria-pressed`,`true`),E.textContent=`Plumes ON (Shift+S)`,x.appendChild(S),x.appendChild(E),a.body?.appendChild(x);let O=(e,t)=>{S.textContent=e,x.dataset.inside=t?`true`:`false`,E.setAttribute(`aria-pressed`,l?`true`:`false`),E.textContent=l?`Plumes ON (Shift+S)`:`Plumes OFF (Shift+S)`},k=()=>{if(c||!d||!f)return;let t;try{t=e?.readCurrentView?.()}catch{t=void 0}let i=t?.pos??{ts0:0,s:0,u:0,h:45},a=y(d,m,i,void 0,n.featuresOverride);try{s?.send(f,l?a.plumes:[],{active:l,reducedMotion:u})}catch{}if(a.insideId!==h&&(h=a.insideId,a.insideId))try{r.event(`render.thermal_plumes.inside`,{id:a.insideId,liftMps:a.insideLiftMps})}catch{}l?a.insideId&&a.insideLiftMps>0?O(`Updraft +${a.insideLiftMps} m/s`,!0):a.plumes.length>0&&a.nearestDistM!==null?O(`${a.plumes.length} plumes · nearest ${a.nearestDistM}m (+${a.nearestLiftMps} m/s)`,!1):O(`Calm air · no nearby plumes`,!1):O(`Thermal plumes hidden`,!1)},A=e=>{let t=T(e);if(t){if(d=e,f=t,n.featuresOverride!==void 0)m=null;else try{m=i(e)}catch{m=null}h=null,g=-1e3,k()}},j=e=>{if(c)return;let t=!!e;if(l!==t){l=t;try{r.event(`render.thermal_plumes.toggle`,{visible:l})}catch{}k()}},M=()=>{c||j(!l)},N=e=>{c||(e.code!==`Escape`&&(e.code!==`KeyH`||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)&&(e.code!==`KeyS`||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)&&(typeof x.contains!=`function`||x.contains(e.target))&&e.stopPropagation(),D(e,a)||(e.preventDefault(),M()))};x.addEventListener(`keydown`,N),E.addEventListener(`click`,M);let P=e=>{c||D(e,a)||(e.preventDefault(),M())};try{o?.addEventListener?.(`keydown`,P)}catch{}if(typeof o?.matchMedia==`function`)try{b=o.matchMedia(`(prefers-reduced-motion: reduce)`),u=!!b.matches}catch{b=null}let F=e=>{if(!c){u=!!e?.matches;try{s?.setReducedMotion(u)}catch{}}};try{b?.addEventListener?.(`change`,F)}catch{}let I=()=>{try{return a.visibilityState===`hidden`}catch{return!1}},L=()=>{if(_!==null&&typeof o?.cancelAnimationFrame==`function`){try{o.cancelAnimationFrame(_)}catch{}_=null}},R=()=>{if(!(c||_!==null||I())&&typeof o?.requestAnimationFrame==`function`)try{_=o.requestAnimationFrame(z)}catch{_=null}},z=e=>{if(_=null,c||I())return;let t=Number.isFinite(e)?e:0;d&&t-g>=500&&(g=t,k()),R()},B=()=>{c||(I()?L():(g=-1e3,k(),R()))};try{a.addEventListener?.(`visibilitychange`,B)}catch{}e?.spec?A(e.spec):O(`Scanning thermal plumes...`,!1);try{v=e?.onRingChange?.(e=>{!c&&e?.spec&&A(e.spec)})}catch{v=void 0}return R(),{get visible(){return l},setVisible:j,toggleVisible:M,refreshNow(){c||k()},stop(){if(!c){c=!0,L();try{v?.()}catch{}try{o?.removeEventListener?.(`keydown`,P)}catch{}try{a.removeEventListener?.(`visibilitychange`,B)}catch{}try{x.removeEventListener(`keydown`,N)}catch{}try{b?.removeEventListener?.(`change`,F)}catch{}try{E.removeEventListener(`click`,M)}catch{}try{s?.clear(f||void 0)}catch{}try{s?.close()}catch{}try{x.remove()}catch{}w(a),m=null}}}}export{O as attachThermalPlumes};