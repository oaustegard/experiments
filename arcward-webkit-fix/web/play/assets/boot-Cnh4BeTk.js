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
import{Gn as e,H as t,Kn as n,W as r,qn as i,st as a,un as o,x as s}from"./frame-yield-Ci6ZZjFz.js";import{lt as c}from"./src-CBSex7a3.js";import{t as l}from"./shared-ring-context-SybA1S2w.js";function u(e){let t=!1,n=n=>{if(!t&&e)try{e.postMessage(n)}catch{t=!0}};return{send(e,t,r){n({type:`setBeacons`,ringKey:e,beacons:t,...r?.active===void 0?{}:{active:r.active},...r?.reducedMotion===void 0?{}:{reducedMotion:r.reducedMotion}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){n(e?{type:`clear`,ringKey:e}:{type:`clear`})},close(){if(!t){t=!0;try{e?.close?.()}catch{}}}}}var d=.04,f=18,p=8,m=57.29577951308232;function h(e,t,n,r){return typeof e!=`number`||!Number.isFinite(e)?r:Math.max(t,Math.min(n,e))}function g(e){let t=e.value+2654435769|0;return e.value=t,t=Math.imul(t^t>>>16,2246822507),t=Math.imul(t^t>>>13,3266489909),((t^t>>>16)>>>0)/4294967296}function _(e){if(!Number.isFinite(e)||e<=0)return 0;if(e>1e6)return 90;let t=e,n=!1;t>1&&(t=1/t,n=!0);let r=t*t,i=t*(.999866+r*(-.3302995+r*(.180141+r*(-.085133+r*.0208351))))*m;return n?Math.max(0,90-i):Math.max(0,i)}function v(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){let e=Math.floor(t);if(e<2)return 0;let n=e%2==0?e/2:e;return Math.min(12,Math.max(1,n))}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function y(e,t,r=d){let i=v(e);if(i<=0||!Number.isFinite(t))return!1;let a=e&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(a<=0)return!1;let o=Number.isFinite(r)?Math.max(0,Math.min(.24,r)):.04,s=n(n(t,a)/a*i,1);return s<o||s>.5-o}function b(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return 0;let r=Number.isFinite(t)&&t>0?t:1e6,i=typeof e.ts0==`number`&&Number.isFinite(e.ts0)?e.ts0:0,a=typeof e.s==`number`&&Number.isFinite(e.s)?e.s:0,o=r/64,s=Number.isFinite(o)&&o>0?n(i,o)*64:0,c=n(s+n(a,r),r);return c===0?0:c}function x(t,r,i){let a=Number.isFinite(i)&&i>0?i:1e6;if(Number.isFinite(t.ts0)&&Number.isFinite(t.s)&&Number.isFinite(r.ts0)&&Number.isFinite(r.s)&&Math.abs(t.ts0)<0xe8d4a51000&&Math.abs(r.ts0)<0xe8d4a51000)try{let n=e(t,r,a);if(Number.isFinite(n))return n===0?0:n}catch{}let o=b(t,a),s=b(r,a),c=n(s-o,a);return c>a*.5&&(c-=a),c===0?0:c}function S(e,t,r){if(!e||typeof e!=`object`||Array.isArray(e)||typeof r!=`function`)return[];let a=Number.isFinite(e.circumferenceM)&&e.circumferenceM>=100?e.circumferenceM:1e6,o=Number.isFinite(e.widthM)&&e.widthM>0?e.widthM:4e3,s=Math.max(0,o*.42),c=b(t,a),l=h(t?.u,-s,s,0),u=typeof e.seed==`bigint`?Number(BigInt.asUintN(32,e.seed)):404,d=Math.floor(c/400)|0,m={value:(u^Math.imul(d|1,668265261))>>>0},v=[];for(let t=0;t<f;t++){let u=180+t*115+g(m)*90,d=(g(m)-.5)*Math.min(o*.6,1200),f=n(c+u,a),p=Math.max(-s,Math.min(s,l+d));if(y(e,f))continue;let h=0,b=0,x=0;try{let e=r(i(f,a,p,0)),t=r(i(n(f+8,a),a,p,0)),o=r(i(n(f-8,a),a,p,0)),s=r(i(f,a,p+8,0)),c=r(i(f,a,p-8,0));if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(o)||!Number.isFinite(s)||!Number.isFinite(c))continue;h=e,b=(t-o)/16,x=(s-c)/16}catch{continue}let S=_(Math.sqrt(b*b+x*x)),C=h>.5&&S<=10,w=C?14:11,T=(C?0:1e3)+S*12+u*.02;v.push({pad:{id:t,pos:i(f,a,p,h),radiusM:w,slopeDeg:Math.round(S*10)/10,clearanceClear:C},score:T})}return v.sort((e,t)=>e.score-t.score),v.slice(0,p).map((e,t)=>({...e.pad,id:t}))}function C(e,t,n,r){if(!e||!n?.pos)return{padId:0,status:`CRUISE`,distanceM:0,aglM:0,glideSlopeDeg:0,forwardS:0,lateralU:0};let i=Number.isFinite(r)&&r>0?r:1e6,a=x(e,n.pos,i),o=(Number.isFinite(n.pos.u)?n.pos.u:0)-(Number.isFinite(e.u)?e.u:0),s=(Number.isFinite(e.h)?e.h:0)-(Number.isFinite(n.pos.h)?n.pos.h:0),c=Number.isFinite(a)?a:0,l=Number.isFinite(o)?o:0,u=Number.isFinite(s)?s:0,d=Math.sqrt(c*c+l*l),f=Math.sqrt(d*d+u*u),p=d>.5?_(Math.max(0,u)/d):u>2?90:0,m=Number.isFinite(t)&&t>=0?t:0,h=`CRUISE`;return!n.clearanceClear||n.slopeDeg>12?h=`STEEP`:d<=n.radiusM*1.15&&Math.abs(u)<=3.5&&m<=12?h=`TOUCHDOWN`:f<=450?h=p>28?`STEEP`:`CLEAR`:f<=1600&&(h=p>32?`STEEP`:`APPROACH`),{padId:n.id,status:h,distanceM:Math.round(f),aglM:Math.round(u*10)/10,glideSlopeDeg:Math.round(p*10)/10,forwardS:Math.round(c),lateralU:Math.round(l)}}function w(e,t){return Array.isArray(e)?e.map((e,n)=>({id:e.id,pos:e.pos,radiusM:e.radiusM,slopeDeg:e.slopeDeg,state:n===t?`locked`:e.clearanceClear?`clear`:`steep`})):[]}var T=`aw-landing-beacons-styles`,E=new WeakMap,D=`
.aw-lb-hud {
  box-sizing: border-box;
  position: fixed;
  top: 132px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 40;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 10px;
  max-width: calc(100vw - 24px);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(52, 245, 168, 0.35);
  background: rgba(9, 18, 22, 0.84);
  color: #e9fff7;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  overflow-wrap: anywhere;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-lb-hud[data-status="STEEP"] {
  border-color: rgba(255, 170, 51, 0.65);
}
.aw-lb-hud[data-status="TOUCHDOWN"] {
  border-color: rgba(79, 240, 255, 0.75);
}
.aw-lb-btn {
  appearance: none;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-lb-btn:focus-visible {
  outline: 2px solid #34f5a8;
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-lb-hud {
    border-radius: 14px;
    padding: 6px 10px;
  }
  .aw-lb-btn {
    min-height: 36px;
    padding: 6px 12px;
  }
}
html.aw-clean .aw-lb-hud,
body.aw-clean .aw-lb-hud,
.aw-ui.aw-clean .aw-lb-hud,
.aw-clean .aw-lb-hud,
body:has(.aw-ui.aw-clean) .aw-lb-hud {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .aw-lb-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-lb-hud,
  .aw-lb-btn {
    forced-color-adjust: auto;
  }
  .aw-lb-hud {
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-lb-btn {
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-lb-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function O(e){if(!e||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=E.get(e)??0;if(E.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(`aw-landing-beacons-styles`))){let t=e.createElement(`style`);t.id=T,t.textContent=D,(e.head??e.documentElement)?.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(E.get(e)??1)-1);t===0?(E.delete(e),typeof e.querySelector==`function`&&e.querySelector(`.aw-lb-hud`)||e.getElementById?.(T)?.remove?.()):E.set(e,t)}catch{}}}}function k(e){if(typeof e==`function`)try{e()}catch{}}function A(e){if(!e)return!1;if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))return!0;if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}function j(e,n){if(!e||!n||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||e.code!==`KeyD`||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||A(n)||t(n))return!0;if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}let i;if(typeof e.composedPath==`function`)try{let t=e.composedPath();Array.isArray(t)&&(i=t)}catch{i=void 0}let a=i&&i.length>0?i[0]:e.target;return!!(r(a)||a!==e.target&&r(e.target)||r(n.activeElement))}function M(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,d=n.renderSender??(n.renderPort?u(n.renderPort):null),f=!1,p=null,m=``,h=null,g=[],_=0,v=`CRUISE`,y=null,b,x=null,T=!1,E=-1e3,D=O(r),A=r.createElement(`div`);A.className=`aw-lb-hud`;let M=r.createElement(`span`);M.setAttribute(`role`,`status`),M.setAttribute(`aria-live`,`polite`);let N=r.createElement(`button`);N.type=`button`,N.className=`aw-lb-btn`,N.textContent=`Lock Pad (Shift+D)`,A.appendChild(M),A.appendChild(N),r.body?.appendChild(A);let P=()=>{d&&m&&k(()=>d.send(m,w(g,_),{active:!0,reducedMotion:T}))},F=(e,t)=>{M.textContent=e,A.dataset.status=t},I=t=>{p=t;try{m=a(t)}catch{m=``}try{h=l(t)}catch{h=null}let n={ts0:0,s:0,u:0,h:40};try{let t=e?.readCurrentView?.();t?.pos&&(n=t.pos)}catch{}let r=h;g=S(t,n,r?e=>c(r,e.ts0,e.s,e.u):()=>0),_=0,v=`CRUISE`,P(),F(g.length>0?`Pad #1 ready (${g[0]?.slopeDeg??0}°)`:`No pads nearby`,`CRUISE`)},L=()=>{if(f||g.length===0)return;_=(_+1)%g.length,P();let e=g[_];e&&k(()=>o.event(`craft.landing_beacon.lock`,{padId:e.id,slopeDeg:e.slopeDeg,clear:e.clearanceClear})),E=-1e3},R=e=>{e.stopPropagation(),!f&&!j(e,r)&&(e.preventDefault(),L())};A.addEventListener(`keydown`,R),N.addEventListener(`click`,L);let z=e=>{f||j(e,r)||(e.preventDefault(),L())};if(i?.addEventListener(`keydown`,z),typeof i?.matchMedia==`function`)try{x=i.matchMedia(`(prefers-reduced-motion: reduce)`),T=!!x.matches}catch{x=null}let B=e=>{T=!!e.matches,d?.setReducedMotion(T)};x?.addEventListener?.(`change`,B);let V=t=>{if(f)return;let n=Number.isFinite(t)?t:0;if(p&&g.length>0&&n-E>=200){E=n;let t;try{t=e?.readCurrentView?.()?.pos}catch{t=void 0}let r=g[_];if(t&&r){let n=0;try{n=s(e)?.speedMps??0}catch{n=0}let i=C(t,n,r,p.circumferenceM);i.status!==v&&(v=i.status,k(()=>o.event(`craft.landing_beacon.status`,{padId:i.padId,status:i.status,distanceM:i.distanceM,glideSlopeDeg:i.glideSlopeDeg}))),F(`Pad #${r.id+1} · ${i.status} · ${i.distanceM}m · ${i.aglM}m AGL (${i.glideSlopeDeg}°)`,i.status)}}if(!f&&typeof i?.requestAnimationFrame==`function`)try{y=i.requestAnimationFrame(V)}catch{y=null}};e?.spec?I(e.spec):F(`Scanning landing zones...`,`CRUISE`);try{b=e?.onRingChange?.(e=>{!f&&e?.spec&&I(e.spec)})}catch{b=void 0}if(typeof i?.requestAnimationFrame==`function`)try{y=i.requestAnimationFrame(V)}catch{y=null}return{get pads(){return g},get lockedIndex(){return _},cycleLock:L,rescan(){!f&&p&&I(p)},stop(){f||(f=!0,y!==null&&typeof i?.cancelAnimationFrame==`function`&&(k(()=>{y!==null&&i.cancelAnimationFrame(y)}),y=null),k(b),b=void 0,k(()=>i?.removeEventListener(`keydown`,z)),k(()=>A.removeEventListener(`keydown`,R)),k(()=>x?.removeEventListener?.(`change`,B)),k(()=>N.removeEventListener(`click`,L)),k(()=>d?.clear(m||void 0)),k(()=>d?.close()),k(()=>A.remove()),D(),g=[],h=null)}}}export{M as attachLandingBeacons};