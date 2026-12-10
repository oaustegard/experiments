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
import{H as e,Kn as t,W as n,Wt as r,bt as i,qn as a,st as o,un as s,wt as c,zt as l}from"./frame-yield-Ci6ZZjFz.js";var u=i();function d(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function f(e,t){if(!Object.hasOwn(e,t))return null;let n=e[t];return typeof n==`number`&&Number.isFinite(n)?n:null}function p(e){return e===0?0:e}function m(e,n){if(!d(e)||!Number.isFinite(n)||n<=0)return 0;let r=f(e,`ts0`),i=f(e,`s`);if(r===null||i===null)return 0;let a=r*64;if(Number.isFinite(a)&&Number.isFinite(a+i))return p(t(a+i,n));let o=t(64,n),s=t(r,n)*o,c=t(i,n),l=Number.isFinite(s)?t(t(s,n)+c,n):c;return Number.isFinite(l)?p(l):0}function h(e,n,i){if(!d(e)||!d(n)||typeof e.circumferenceM!=`number`||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0||typeof e.widthM!=`number`||!Number.isFinite(e.widthM)||e.widthM<=0)return{activity:{skyLight:.5,eclipseBoost:0,activityLevel:0},curtains:[],stormPercent:0,phaseLabel:`QUIET`};let o=f(n,`ts0`),s=f(n,`s`),h=f(n,`u`),g=f(n,`h`);if(o===null||s===null||h===null||g===null)return{activity:{skyLight:.5,eclipseBoost:0,activityLevel:0},curtains:[],stormPercent:0,phaseLabel:`QUIET`};if((Number.isFinite(e.atmosphere?.density)?e.atmosphere.density:0)<=.005)return{activity:{skyLight:0,eclipseBoost:0,activityLevel:0},curtains:[],stormPercent:0,phaseLabel:`QUIET`};let _=e.circumferenceM,v=e.widthM*.5,y=h<0?-h:h,b=l(h,-v,v),x=m(n,_);c(e,x,b,Number.isFinite(i)?i:0,u);let S=l(Number.isFinite(u.skyLight)?u.skyLight:.5,0,1),C=r(.75,.06,S),w=!u.sunVisible&&S<.72?r(.72,.04,S):0,T=l(y/v,0,1),E=r(.35,.92,T),D=p(l(.18+C*.62+w*.55+E*.35,0,1.45)),O=p(l(w,0,1)),k=Math.round(l(D/1.45,0,1)*100),A=`QUIET`;if(O>=.3?A=`ECLIPSE`:E>=.45&&D>=.45?A=`RIM-STORM`:C>=.3&&(A=`TWILIGHT`),S>.94&&O<=.15)return{activity:{skyLight:p(S),eclipseBoost:O,activityLevel:D},curtains:[],stormPercent:k,phaseLabel:`QUIET`};let j=l(v*.78,800,v*.92),M=l(e.radiusM*.035,2400,32e3),N=l(e.rimWallHeightM?e.rimWallHeightM*.08:1600,900,14e3),P=l(N*.9,900,12e3),F=O>=.35?`solar-storm`:E>=.45?`violet-magenta`:`emerald-teal`,I=O>=.25?`violet-magenta`:`emerald-teal`,L=[],R=[-1.1,-.45,.35,1.05];for(let e=0;e<R.length;e++){let n=(R[e]??0)*M*.85,r=t(x+n,_);L.push({pos:a(r,_,j,0),spanS:M,ribbonHeightM:P,baseAltitudeM:N,intensity:p(l(.55+D*.55,.2,1.35)),palette:e%2==0?F:I,phaseOffset:p(e*.25%1)}),L.push({pos:a(r,_,-j,0),spanS:M,ribbonHeightM:P,baseAltitudeM:N,intensity:p(l(.55+D*.55,.2,1.35)),palette:e%2==0?I:F,phaseOffset:p((e*.25+.125)%1)})}return D>=.55&&L.push({pos:a(t(x+M*.3,_),_,b*.4,0),spanS:M*1.15,ribbonHeightM:P*1.15,baseAltitudeM:N*1.1,intensity:p(l(.45+D*.5,.2,1.3)),palette:F,phaseOffset:.37}),{activity:{skyLight:p(S),eclipseBoost:O,activityLevel:D},curtains:L,stormPercent:k,phaseLabel:A}}function g(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function _(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function v(e){return typeof e!=`string`||e.length===0||e.length>256?null:e}var y={"emerald-teal":!0,"violet-magenta":!0,"solar-storm":!0};function b(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.min(Math.max(e,t),n);return i===0?0:i}function x(e){if(!g(e))return null;let t=_(e,`pos`);if(!g(t))return null;let n=_(t,`ts0`),r=_(t,`s`),i=_(t,`u`),a=_(t,`h`);if(typeof n!=`number`||typeof r!=`number`||typeof i!=`number`||typeof a!=`number`||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a))return null;let o=_(e,`palette`),s=typeof o==`string`&&Object.hasOwn(y,o)?o:`emerald-teal`,c=_(e,`phaseOffset`);return{pos:{ts0:n===0?0:n,s:r===0?0:r,u:i===0?0:i,h:a===0?0:a},spanS:b(_(e,`spanS`),120,9e4,3200),ribbonHeightM:b(_(e,`ribbonHeightM`),80,8e4,1600),baseAltitudeM:b(_(e,`baseAltitudeM`),200,12e4,1400),intensity:b(_(e,`intensity`),0,1.5,.7),palette:s,...c===void 0?{}:{phaseOffset:b(c,0,1,0)}}}function S(e){if(!Array.isArray(e)||e.length===0)return[];let t=[];for(let n=0;n<e.length&&t.length<16;n++){let r=x(e[n]);r&&t.push(r)}return t}function C(e){return g(e)?{skyLight:b(_(e,`skyLight`),0,1,.4),eclipseBoost:b(_(e,`eclipseBoost`),0,1,0),activityLevel:b(_(e,`activityLevel`),0,1.5,0)}:{skyLight:.4,eclipseBoost:0,activityLevel:0}}function w(e){let t=!1,n=n=>{if(!t&&e)try{e.postMessage(n)}catch{t=!0}};return{send(e,t,r,i){let a=v(e);if(!a)return;let o=g(i)?i:null,s=o?_(o,`active`):void 0,c=o?_(o,`reducedMotion`):void 0;n({type:`setAurora`,ringKey:a,curtains:S(t),activity:C(r),active:typeof s!=`boolean`||s,...typeof c==`boolean`?{reducedMotion:c}:{}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){let t=v(e);n({type:`clear`,...t?{ringKey:t}:{}})},close(){if(!t){t=!0;try{e?.close()}catch{}}}}}var T=`aw-rim-aurora-styles`,E=new WeakMap,D=`
.aw-ra-hud {
  box-sizing: border-box;
  position: fixed;
  top: 204px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 24px);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(94, 248, 200, 0.36);
  background: rgba(11, 14, 24, 0.84);
  color: #e6fff8;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-ra-hud[data-phase="ECLIPSE"] {
  border-color: rgba(232, 114, 255, 0.74);
}
.aw-ra-btn {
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
.aw-ra-btn:focus-visible {
  outline: 2px solid #5ef8c8;
  outline-offset: 2px;
}
html.aw-clean .aw-ra-hud,
body.aw-clean .aw-ra-hud,
.aw-clean .aw-ra-hud,
[data-aw-clean] .aw-ra-hud,
.aw-photo-mode .aw-ra-hud,
[data-aw-photo-mode] .aw-ra-hud,
.aw-hud-hidden .aw-ra-hud,
body:has(.aw-ui.aw-clean) .aw-ra-hud {
  display: none;
}
@media (max-width: 600px) {
  .aw-ra-hud {
    top: auto;
    bottom: 120px;
    gap: 8px;
    padding: 4px 10px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .aw-ra-btn {
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ra-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-ra-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ra-btn {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ra-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function O(e){let t=E.get(e)??0;if(E.set(e,t+1),e.getElementById?.(T))return;let n=e.createElement(`style`);n.id=T,n.textContent=D,(e.head??e.documentElement)?.appendChild(n)}function k(e){let t=E.get(e)??0,n=Math.max(0,t-1);if(n>0)E.set(e,n);else{E.delete(e);try{typeof e.querySelector==`function`&&e.querySelector(`.aw-ra-hud`)||e.getElementById?.(T)?.remove()}catch{}}}function A(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function j(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;try{return o(e)}catch{return``}}function M(e){if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.documentElement?.classList?.contains?.(`aw-photo-mode`)||e.documentElement?.classList?.contains?.(`aw-hud-hidden`)||e.documentElement?.hasAttribute?.(`data-aw-clean`)||e.documentElement?.hasAttribute?.(`data-aw-photo-mode`)||e.body?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-photo-mode`)||e.body?.classList?.contains?.(`aw-hud-hidden`)||e.body?.hasAttribute?.(`data-aw-clean`)||e.body?.hasAttribute?.(`data-aw-photo-mode`))return!0;if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden`)!=null}catch{return!1}}function N(t,r){if(!t||!r||t.isComposing||t.keyCode===229||t.defaultPrevented||t.repeat||t.code!==`KeyA`||!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey||M(r))return!0;try{if(e(r))return!0}catch{}if(typeof r.querySelector==`function`)try{if(r.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}if(typeof t.composedPath==`function`)try{let e=t.composedPath();if(Array.isArray(e)){for(let t=0;t<e.length;t++)if(n(e[t]))return!0}}catch{}return!!(n(t.target)||n(r.activeElement))}function P(e,t={}){let n=A(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,a=n.renderSender??(n.renderPort?w(n.renderPort):null),o=!1,c=!0,l=!1,u=null,d=``,f=`QUIET`,p=-1e3,m=null,g,_=null;O(r);let v=r.createElement(`div`);v.className=`aw-ra-hud`;let y=r.createElement(`span`);y.setAttribute(`role`,`status`),y.setAttribute(`aria-live`,`polite`);let b=r.createElement(`button`);b.type=`button`,b.className=`aw-ra-btn`,b.setAttribute(`aria-pressed`,`true`),b.textContent=`Aurora ON (Alt+Shift+A)`,v.appendChild(y),v.appendChild(b),r.body?.appendChild(v);let x=(e,t)=>{y.textContent=e,v.dataset.phase=t,b.setAttribute(`aria-pressed`,c?`true`:`false`),b.textContent=c?`Aurora ON (Alt+Shift+A)`:`Aurora OFF (Alt+Shift+A)`},S=()=>{if(o||!u||!d)return;let t=null;try{t=e?.readCurrentView?.()??null}catch{t=null}let n=t?.pos??{ts0:0,s:0,u:0,h:45},r=typeof t?.timeS==`number`&&Number.isFinite(t.timeS)?t.timeS:0,i=h(u,n,r);try{a?.send(d,c?i.curtains:[],i.activity,{active:c,reducedMotion:l})}catch{}if(i.phaseLabel!==f){f=i.phaseLabel;try{s.event(`render.rim_aurora.phase`,{phase:i.phaseLabel,stormPercent:i.stormPercent})}catch{}}c?i.curtains.length>0?x(`Aurora · ${i.phaseLabel} · ${i.stormPercent}%`,i.phaseLabel):x(`Aurora · QUIET (midday)`,`QUIET`):x(`Rim aurora hidden`,`QUIET`)},C=e=>{if(o)return;let t=j(e);t&&(u=e,d=t,f=`QUIET`,p=-1e3,S())},T=e=>{if(o)return;let t=!!e;if(c!==t){c=t;try{s.event(`render.rim_aurora.toggle`,{visible:c})}catch{}S()}},E=()=>{o||T(!c)},D=e=>{o||e.code!==`Escape`&&(e.code!==`KeyH`||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey)&&(N(e,r)?(e.code===`Space`||e.code===`Enter`||e.code===`KeyW`||e.code===`KeyA`||e.code===`KeyS`||e.code===`KeyD`||e.code.startsWith(`Arrow`))&&e.stopPropagation():(e.stopPropagation(),e.preventDefault(),E()))};v.addEventListener(`keydown`,D),b.addEventListener(`click`,E);let M=e=>{o||N(e,r)||(e.preventDefault(),E())};if(i?.addEventListener(`keydown`,M),typeof i?.matchMedia==`function`)try{_=i.matchMedia(`(prefers-reduced-motion: reduce)`),l=!!_.matches}catch{_=null}let P=e=>{o||(l=!!e.matches,a?.setReducedMotion(l))};_?.addEventListener?.(`change`,P);let F=()=>{if(!(o||m!==null||r.hidden===!0)&&typeof i?.requestAnimationFrame==`function`)try{m=i.requestAnimationFrame(L)}catch{m=null}},I=()=>{if(m===null)return;let e=m;if(m=null,typeof i?.cancelAnimationFrame==`function`)try{i.cancelAnimationFrame(e)}catch{}},L=e=>{if(m=null,o||r.hidden===!0)return;let t=Number.isFinite(e)?e:0;u&&t-p>=500&&(p=t,S()),F()},R=()=>{o||(r.hidden===!0?I():F())};if(typeof r.addEventListener==`function`)try{r.addEventListener(`visibilitychange`,R)}catch{}e?.spec?C(e.spec):x(`Monitoring rim aurora...`,`QUIET`);try{g=e?.onRingChange?.(e=>{!o&&e?.spec&&C(e.spec)})}catch{g=void 0}return F(),{get visible(){return c},setVisible:T,toggleVisible:E,refreshNow(){o||S()},stop(){if(!o){o=!0,I();try{r.removeEventListener?.(`visibilitychange`,R)}catch{}try{g?.()}catch{}try{i?.removeEventListener(`keydown`,M)}catch{}try{v.removeEventListener(`keydown`,D)}catch{}try{_?.removeEventListener?.(`change`,P)}catch{}try{b.removeEventListener(`click`,E)}catch{}try{a?.clear(d||void 0)}catch{}try{a?.close()}catch{}try{v.remove()}catch{}k(r)}}}}export{P as attachRimAurora};