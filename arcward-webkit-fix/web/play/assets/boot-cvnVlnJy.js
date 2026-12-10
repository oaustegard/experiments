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
import{Gn as e,H as t,Kn as n,W as r,qn as i,st as a,un as o,x as s}from"./frame-yield-Ci6ZZjFz.js";import{lt as c}from"./src-CBSex7a3.js";import{t as l}from"./shared-ring-context-SybA1S2w.js";function u(e){let t=!1,n=n=>{if(!t&&e)try{e.postMessage(n)}catch{t=!0}};return{send(e,t,r){n({type:`setGates`,ringKey:e,gates:t,...r?.active===void 0?{}:{active:r.active},...r?.reducedMotion===void 0?{}:{reducedMotion:r.reducedMotion}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){n(e?{type:`clear`,ringKey:e}:{type:`clear`})},close(){if(!t){t=!0;try{e?.close?.()}catch{}}}}}var d=2.5,f=`arcward:craft-boost-gates:v1:`;function p(e,t,n,r){return typeof e!=`number`||!Number.isFinite(e)?r:Math.max(t,Math.min(n,e))}function m(e,t){if(!Number.isFinite(e)||!Number.isFinite(t))return[1,0];let n=e*e+t*t;if(!(n>1e-10)||!Number.isFinite(n))return[1,0];let r=1/Math.sqrt(n);return[e*r,t*r]}function h(e){let t=e.value+2654435769|0;return e.value=t,t=Math.imul(t^t>>>16,2246822507),t=Math.imul(t^t>>>13,3266489909),((t^t>>>16)>>>0)/4294967296}function g(e,t,r){let i=typeof e==`bigint`?Number(BigInt.asUintN(32,e)):1367130551,a=typeof e==`bigint`?Number(BigInt.asUintN(32,e>>32n)):2654435769,o=Math.floor(n(t,1e9)/250)|0;return(i^Math.imul(a|1,668265261)^o^(r|0))>>>0}function _(e){return!Number.isFinite(e)||e===0?0:e}function v(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let r=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=t/64,o=Number.isInteger(a)?n(r,a)*64:n(r,t)*64,s=Number.isFinite(o)?n(o,t):0,c=s+(Number.isFinite(i)?n(i,t):0);return _(n(Number.isFinite(c)?c:s,t))}function y(t,r,i){if(!t||typeof t!=`object`||Array.isArray(t)||!r||typeof r!=`object`||Array.isArray(r)||!Number.isFinite(i)||i<=0)return 0;if(Number.isFinite(t.ts0)&&Number.isFinite(r.ts0)&&Number.isFinite(t.s)&&Number.isFinite(r.s)&&Math.abs(t.ts0)<=1e11&&Math.abs(r.ts0)<=1e11&&Math.abs(t.s)<=i*4&&Math.abs(r.s)<=i*4){let n=e(t,r,i);if(Number.isFinite(n))return _(n)}let a=v(t,i),o=v(r,i),s=n(o-a,i);return s>i*.5&&(s-=i),_(s)}function b(t,r,a,o=0){if(!t||typeof t!=`object`||Array.isArray(t))return[];let s=Number.isFinite(t.circumferenceM)&&t.circumferenceM>=100?t.circumferenceM:1e6,c=Number.isFinite(t.widthM)&&t.widthM>0?t.widthM:4e3,l=Math.max(0,c*.42),u=r&&typeof r==`object`&&!Array.isArray(r)?r:void 0,d=u?v(u,s):0,f=p(u?.u,-l,l,0),_={value:g(t.seed,d,Number.isFinite(o)?o:0)},y=8+Math.min(4,Math.floor(h(_)*5)),b=Math.min(l*.65,480+h(_)*420),x=h(_)<.5?-1:1,S=[],C=d+140;for(let e=0;e<y;e++){e>0&&(C+=165+h(_)*115);let t=n(C,s),r=(e+.5)/y*Math.PI*2.5,o=f*.35+x*Math.sin(r)*b+(h(_)-.5)*90,c=Math.max(-l,Math.min(l,o)),u=i(t,s,c,0),d=0;if(typeof a==`function`)try{let e=a(u);Number.isFinite(e)&&(d=e)}catch{d=0}let p=Math.max(d,0)+34+h(_)*42+(e%2==1?14:0),m=16+h(_)*6;S.push({pos:i(t,s,c,p),radiusM:m,u:c,s:t})}return S.map((t,n)=>{let r=1,i=0,a=n+1<S.length?S[n+1]:void 0,o=n>0?S[n-1]:void 0;a?(r=e(t.pos,a.pos,s),i=a.u-t.u):o&&(r=e(o.pos,t.pos,s),i=t.u-o.u);let[c,l]=m(r,i);return{id:n,pos:t.pos,radiusM:t.radiusM,fwdS:c,fwdU:l}})}function x(e,t,n=0){return{courseId:n,gates:e,nextIndex:0,startedSimS:null,boostUntilSimS:-1/0,lastSplitS:null,lastCompletionS:null,bestTimeS:t!==null&&Number.isFinite(t)&&t>0?t:null,completedCount:0}}function S(e,t,n,r){if(!e||typeof e!=`object`||Array.isArray(e)||!t||typeof t!=`object`||Array.isArray(t)||!n||typeof n!=`object`||Array.isArray(n)||!n.pos||typeof n.pos!=`object`||Array.isArray(n.pos))return!1;let i=Number.isFinite(r)&&r>0?r:1e6,a=y(n.pos,e,i),o=(Number.isFinite(e.u)?e.u:0)-(Number.isFinite(n.pos.u)?n.pos.u:0),s=(Number.isFinite(e.h)?e.h:0)-(Number.isFinite(n.pos.h)?n.pos.h:0),c=y(e,t,i),l=(Number.isFinite(t.u)?t.u:0)-(Number.isFinite(e.u)?e.u:0),u=(Number.isFinite(t.h)?t.h:0)-(Number.isFinite(e.h)?e.h:0);if(!Number.isFinite(a)||!Number.isFinite(o)||!Number.isFinite(s)||!Number.isFinite(c)||!Number.isFinite(l)||!Number.isFinite(u))return!1;let d=c*c+l*l+u*u,f=0;d>1e-8&&(f=Math.max(0,Math.min(1,-(a*c+o*l+s*u)/d)));let p=a+c*f,m=o+l*f,h=s+u*f,g=p*p+m*m+h*h,_=Math.max(4,n.radiusM*1.15);return g<=_*_}function C(e,t,n,r,i){let a=Number.isFinite(i)?i:0,o=e.nextIndex,s=o>=0&&o<e.gates.length?e.gates[o]:void 0,c=null,l=!1,u=!1;if(s&&S(t,n,s,r)&&(c=o,e.startedSimS===null?(e.startedSimS=a,e.lastSplitS=0):e.lastSplitS=Math.max(0,a-e.startedSimS),e.boostUntilSimS=a+d,e.nextIndex=o+1,e.nextIndex>=e.gates.length)){l=!0;let t=Math.max(0,a-(e.startedSimS??a));e.lastCompletionS=t,e.completedCount++,(e.bestTimeS===null||t<e.bestTimeS)&&(e.bestTimeS=t,u=!0)}let f=Math.max(0,e.boostUntilSimS-a);return{clearedGateIndex:c,completedCourse:l,isNewBest:u,boostActive:f>0,boostRemainingS:f}}function w(e){return e.gates.map((t,n)=>{let r=n<e.nextIndex?`cleared`:n===e.nextIndex?`next`:`upcoming`;return{id:t.id,pos:t.pos,radiusM:t.radiusM,fwdS:t.fwdS,fwdU:t.fwdU,state:r}})}function T(e,t=globalThis.localStorage){if(!t||typeof t.getItem!=`function`||typeof e!=`string`||!e)return null;try{let n=t.getItem(`${f}${e}`);if(typeof n!=`string`||n.length===0||n.length>256)return null;let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return null;let i=r,a=Object.hasOwn(i,`bestTimeS`)?i.bestTimeS:void 0;return typeof a==`number`&&Number.isFinite(a)&&a>0?a:null}catch{return null}}function E(e,t,n=globalThis.localStorage){if(!n||typeof n.setItem!=`function`||!e||!Number.isFinite(t)||t<=0)return!1;try{return n.setItem(`${f}${e}`,JSON.stringify({bestTimeS:t})),!0}catch{return!1}}var D=`aw-craft-boost-gates-styles`,O=new WeakMap,k=`
.aw-cbg-toast {
  position: fixed;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 40;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 20px);
  box-sizing: border-box;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(110, 224, 255, 0.35);
  background: rgba(9, 16, 26, 0.84);
  color: #eef7ff;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-cbg-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-cbg-btn:focus-visible {
  outline: 2px solid #6ee0ff;
  outline-offset: 2px;
}
html.aw-clean .aw-cbg-toast,
body.aw-clean .aw-cbg-toast,
.aw-clean .aw-cbg-toast,
.aw-ui.aw-clean .aw-cbg-toast,
body:has(.aw-ui.aw-clean) .aw-cbg-toast {
  display: none;
}
@media (max-width: 680px) {
  .aw-cbg-toast {
    max-width: calc(100dvw - 16px);
    padding: 4px 10px;
  }
  .aw-cbg-btn {
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-cbg-toast {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-cbg-toast {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-cbg-btn {
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-cbg-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function A(e){let t=e.getElementById(D);t||(t=e.createElement(`style`),t.id=D,t.textContent=k,(e.head??e.documentElement)?.appendChild(t)),O.set(e,(O.get(e)??0)+1);let n=!1;return()=>{if(n)return;n=!0;let t=Math.max(0,(O.get(e)??1)-1);if(t===0){O.delete(e);try{e.getElementById(D)?.remove()}catch{}}else O.set(e,t)}}function j(e){try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}function M(e){return`${e.toFixed(1)}s`}function N(e,n,i){if(!e||!n||e.isComposing||e.keyCode===229)return!0;if(i&&typeof i.contains==`function`&&i.contains(e.target))return!1;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(r(e))return!0}}catch{}if(r(e.target)||r(n.activeElement)||t(n))return!0;try{return n.querySelector?.(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function P(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,d=n.renderSender??(n.renderPort?u(n.renderPort):null);if(!r||typeof r.createElement!=`function`)return{get session(){return null},respawnCourse(){},stop(){try{d?.close()}catch{}}};let f=!1,p=null,m=``,h=null,g=null,_=0,v=null,y=null,S,D=null,O=!1,k=()=>{try{return!!r?.hidden}catch{return!1}},P=A(r),F=r.createElement(`div`);F.className=`aw-cbg-toast`,F.setAttribute(`role`,`status`),F.setAttribute(`aria-live`,`polite`);let I=r.createElement(`span`),L=r.createElement(`button`);L.type=`button`,L.className=`aw-cbg-btn`,L.textContent=`New Course (Shift+H)`,F.appendChild(I),F.appendChild(L),r.body?.appendChild(F);let R=(e=``)=>{if(!g){I.textContent=`Boost Gates ready`;return}let t=g.gates.length,n=Math.min(g.nextIndex,t),r=g.bestTimeS===null?``:` · Best ${M(g.bestTimeS)}`,i=e?` · ${e}`:``;I.textContent=`Gates ${n}/${t}${r}${i}`},z=()=>{d&&m&&g&&d.send(m,w(g),{active:!0,reducedMotion:O})},B=(t,n=!1)=>{p=t,m=a(t),n&&(_=0,h=l(t));let r=e.readCurrentView?.()?.pos??{ts0:0,s:0,u:0,h:50},i=h;g=x(b(t,r,i?e=>c(i,e.ts0,e.s,e.u):void 0,_++),T(m),_),v=r,R(),z()},V=()=>{!f&&p&&B(p,!1)};L.addEventListener(`click`,V);let H=e=>{f||e.defaultPrevented||e.repeat||e.code!==`KeyH`||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||j(r)||N(e,r,F)||(e.preventDefault(),V())};if(i?.addEventListener(`keydown`,H),typeof i?.matchMedia==`function`)try{D=i.matchMedia(`(prefers-reduced-motion: reduce)`),O=!!D.matches}catch{D=null}let U=e=>{O=!!e.matches,d?.setReducedMotion(O)};D?.addEventListener?.(`change`,U);let W=()=>{let e=y;if(y=null,e!==null&&typeof i?.cancelAnimationFrame==`function`)try{i.cancelAnimationFrame(e)}catch{}},G=()=>{if(!(f||k()||y!==null)&&typeof i?.requestAnimationFrame==`function`)try{y=i.requestAnimationFrame(K)}catch{y=null}},K=()=>{if(y=null,!(f||k())){if(p&&g){let t;try{t=e?.readCurrentView?.()}catch{t=void 0}if(t?.pos){v||=t.pos;let n=C(g,v,t.pos,p.circumferenceM,t.timeS);if(v=t.pos,n.clearedGateIndex!==null){let t;try{t=s(e)}catch{t=void 0}try{o.event(`craft.boost_gate.clear`,{gateIndex:n.clearedGateIndex,totalGates:g.gates.length,splitS:Math.round((g.lastSplitS??0)*100)/100,tier:t?.tier??`none`})}catch{}if(n.completedCourse&&g.lastCompletionS!==null){n.isNewBest&&g.bestTimeS!==null&&E(m,g.bestTimeS);try{o.event(`craft.boost_course.complete`,{totalGates:g.gates.length,timeS:Math.round(g.lastCompletionS*100)/100,bestTimeS:g.bestTimeS===null?null:Math.round(g.bestTimeS*100)/100,isNewBest:n.isNewBest})}catch{}R(n.isNewBest?`Course Complete ${M(g.lastCompletionS)} (NEW BEST!)`:`Course Complete ${M(g.lastCompletionS)}`)}else R(`BOOST +${n.boostRemainingS.toFixed(1)}s`);z()}}}G()}},q=()=>{f||(k()?W():G())};try{r.addEventListener?.(`visibilitychange`,q)}catch{}e?.spec&&B(e.spec,!0);try{S=e?.onRingChange?.(e=>{!f&&e?.spec&&B(e.spec,!0)})}catch{S=void 0}return G(),{get session(){return g},respawnCourse:V,stop(){if(!f){f=!0,W();for(let e of[()=>S?.(),()=>i?.removeEventListener(`keydown`,H),()=>r.removeEventListener?.(`visibilitychange`,q),()=>D?.removeEventListener?.(`change`,U),()=>L.removeEventListener(`click`,V),()=>d?.clear(m||void 0),()=>d?.close(),()=>F.remove(),()=>P()])try{e()}catch{}g=null,h=null}}}}export{P as attachCraftBoostGates};