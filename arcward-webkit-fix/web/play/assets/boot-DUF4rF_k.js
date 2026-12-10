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
import{At as e,H as t,It as n,Vt as r,W as i,qn as a,st as o,un as s}from"./frame-yield-Ci6ZZjFz.js";function c(e){let t=!1;return{send(n,r,i){if(!(t||!e||typeof n!=`string`||n.length===0||n.length>256))try{e.postMessage({type:`setSkyTrails`,ringKey:n,nodes:r,active:i?.active,reducedMotion:i?.reducedMotion})}catch{t=!0}},setReducedMotion(n){if(!t&&e)try{e.postMessage({type:`setReducedMotion`,reducedMotion:!!n})}catch{t=!0}},clear(n){if(!t&&e)try{e.postMessage({type:`clear`,...n?{ringKey:n}:{}})}catch{t=!0}},close(){if(!t){t=!0;try{e?.close()}catch{}}}}}var l=16e3,u=6.283185307179586;function d(e,t,n){let r=(e^Math.imul(t|0,2654435761)^Math.imul(n+1,2246822507))>>>0;return r^=r>>>16,r=Math.imul(r,2146121005)>>>0,r^=r>>>15,r=Math.imul(r,2221713035)>>>0,r^=r>>>16,r>>>0}function f(e,t,n,r){return d(e,t+r*313,n)/4294967296}function p(e){return!Number.isFinite(e)||e===0?0:e}function m(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=t/64,o=Number.isInteger(a)?r(n,a)*64:r(n,t)*64,s=Number.isFinite(o)?r(o,t):0,c=s+(Number.isFinite(i)?r(i,t):0);return p(r(Number.isFinite(c)?c:s,t))}function h(t,i,o,s=!1){if(!t||typeof t!=`object`||Array.isArray(t))return{trails:[],cargoCount:0,gliderCount:0};let c=Number.isFinite(t.circumferenceM)?t.circumferenceM:0,d=Number.isFinite(t.widthM)?t.widthM*.5:0;if(c<=0||d<=0)return{trails:[],cargoCount:0,gliderCount:0};let p=Number.isFinite(o)&&!s?r(o,31536e3):0,h=m(i,c),g=Math.floor(h/l),_=typeof t.seed==`bigint`?Number(t.seed&4294967295n):Number.isFinite(t.seed)?t.seed>>>0:0,v=Math.min(d*.72,24e3),y=[],b=0,x=0;for(let t=0;t<12;t++){let i=t<6,o=i?`cargo`:`glider`,s=g+(t%3-1),d=f(_,s,t,1)*2-1,m=f(_,s,t,2),h=f(_,s,t,3)*u,S=i?280+f(_,s,t,4)*220:68+f(_,s,t,4)*44,C=e(h),w=n(h)*(i?.42:.72),T=(f(_,s,t,5)-.45)*(i?.03:.09),E=S*p,D=s*l+m*l+C*E,O=r(D,c),k=d*v+E*.35*w,A=Math.max(-v,Math.min(v,k)),j=i?4600+f(_,s,t,6)*5200:1300+f(_,s,t,6)*1450,M=i?18e3+f(_,s,t,7)*22e3:6500+f(_,s,t,7)*6500,N=i?52+f(_,s,t,8)*36:20+f(_,s,t,8)*14,P=(f(_,s,t,9)*2-1)*(i?750:1350),F=i?.85+f(_,s,t,10)*.45:.9+f(_,s,t,10)*.4,I=f(_,s,t,11)*u;y.push({pos:a(O,c,A,j),tanS:C,tanU:w,tanH:T,lengthM:M,widthM:N,curveU:P,intensity:F,kind:o,phaseSeed:I}),i?b++:x++}return{trails:y,cargoCount:b,gliderCount:x}}var g=`aw-sky-trails-styles`,_=new WeakMap,v=`
.aw-st-hud {
  position: fixed;
  top: auto;
  left: 50%;
  right: auto;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 20px);
  box-sizing: border-box;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(130, 198, 255, 0.42);
  background: rgba(10, 16, 26, 0.84);
  color: #e8f4ff;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-st-hud[hidden] {
  display: none;
}
.aw-st-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  padding: 2px 8px;
  cursor: pointer;
}
.aw-st-btn:focus-visible {
  outline: 2px solid #82c6ff;
  outline-offset: 2px;
}
html.aw-clean .aw-st-hud,
body.aw-clean .aw-st-hud,
.aw-clean .aw-st-hud,
.aw-ui.aw-clean .aw-st-hud,
body:has(.aw-ui.aw-clean) .aw-st-hud {
  display: none;
}
@media (max-width: 680px) {
  .aw-st-hud {
    max-width: calc(100dvw - 16px);
    padding: 4px 10px;
  }
  .aw-st-btn {
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-st-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-st-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-st-btn {
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-st-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function y(e){let t=e.getElementById(g);t||(t=e.createElement(`style`),t.id=g,t.textContent=v,(e.head??e.documentElement)?.appendChild(t)),_.set(e,(_.get(e)??0)+1);let n=!1;return()=>{if(n)return;n=!0;let t=Math.max(0,(_.get(e)??1)-1);if(t===0){_.delete(e);try{e.getElementById(g)?.remove()}catch{}}else _.set(e,t)}}function b(e){try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}function x(e,n){if(!e||!n||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||e.code!==`KeyL`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||b(n))return!0;try{if(t(n)||typeof n.querySelector==`function`&&n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}if(i(e.target)||i(n.activeElement))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(i(t[e]))return!0}}catch{}return!1}var S=new Set([`Space`,`Enter`,`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`]);function C(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,a=n.renderSender??(n.renderPort?c(n.renderPort):null);if(!r||typeof r.createElement!=`function`)return{get visible(){return!1},setVisible(){},toggleVisible(){},refreshNow(){},stop(){try{a?.close()}catch{}}};let l=!1,u=!0,d=!1,f=null,p=``,m=-1e3,g=0,_=null,v=null,b,C=()=>{try{return!!r?.hidden}catch{return!1}},w=y(r),T=r.createElement(`div`);T.className=`aw-st-hud`,T.dataset.panel=`sky-trails`;let E=r.createElement(`span`);E.setAttribute(`role`,`status`),E.setAttribute(`aria-live`,`polite`);let D=r.createElement(`button`);D.type=`button`,D.className=`aw-st-btn`,D.textContent=`Sky Trails · Alt+Shift+L`,T.append(E,D),r.body?.appendChild(T);let O=e=>{E.textContent=e,D.setAttribute(`aria-pressed`,u?`true`:`false`),D.setAttribute(`aria-label`,u?`Hide orbital cargo contrails and glider arcs (Alt+Shift+L)`:`Show orbital cargo contrails and glider arcs (Alt+Shift+L)`)},k=(t=0)=>{if(l||!f||!p)return;let n;try{n=e?.readCurrentView?.()}catch{n=void 0}let r=n?.pos??{ts0:0,s:0,u:0,h:45},i=h(f,r,g,d);try{a?.send(p,u?i.trails:[],{active:u,reducedMotion:d})}catch{}m=Number.isFinite(t)?t:m,O(u?`Sky Trails · ${i.cargoCount} Cargo · ${i.gliderCount} Gliders`:`Sky Trails hidden`)},A=()=>{if(_!==null&&typeof i?.cancelAnimationFrame==`function`){try{i.cancelAnimationFrame(_)}catch{}_=null}},j=e=>{if(_=null,l||!u||C())return;let t=Number.isFinite(e)?e:0;d||(g=t*.001),f&&t-m>=180&&k(t),!l&&u&&!C()&&typeof i?.requestAnimationFrame==`function`&&(_=i.requestAnimationFrame(j))},M=()=>{l||!u||C()||_!==null||typeof i?.requestAnimationFrame==`function`&&(_=i.requestAnimationFrame(j))},N=()=>{l||(C()||!u?A():M())};try{r.addEventListener?.(`visibilitychange`,N)}catch{}let P=e=>{if(!l){f=e;try{p=o(e)}catch{p=``}m=-1e3,k(0)}},F=e=>{if(l)return;let t=!!e;if(u!==t){u=t;try{s.event(`render.sky_trails.toggle`,{visible:u})}catch{}k(m),u?M():A()}},I=()=>{l||F(!u)},L=e=>{l||(!e.target||typeof T.contains!=`function`||T.contains(e.target))&&(x(e,r)?S.has(e.code)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.stopPropagation():(e.stopPropagation(),e.preventDefault(),I()))};T.addEventListener(`keydown`,L),D.addEventListener(`click`,I);let R=e=>{l||x(e,r)||(e.preventDefault(),I())};try{i?.addEventListener?.(`keydown`,R)}catch{}if(typeof i?.matchMedia==`function`)try{v=i.matchMedia(`(prefers-reduced-motion: reduce)`),d=!!v.matches}catch{v=null}let z=e=>{if(!l){d=!!e?.matches;try{a?.setReducedMotion(d)}catch{}k(m)}};try{v?.addEventListener?.(`change`,z)}catch{}e?.spec?P(e.spec):O(`Sky Trails ready...`);try{b=e?.onRingChange?.(e=>{!l&&e?.spec&&P(e.spec)})}catch{b=void 0}return M(),{get visible(){return u},setVisible:F,toggleVisible:I,refreshNow(){l||k(m)},stop(){if(!l){l=!0,A();for(let e of[()=>b?.(),()=>r.removeEventListener?.(`visibilitychange`,N),()=>i?.removeEventListener?.(`keydown`,R),()=>T.removeEventListener(`keydown`,L),()=>v?.removeEventListener?.(`change`,z),()=>D.removeEventListener(`click`,I),()=>a?.clear(p||void 0),()=>a?.close(),()=>T.remove(),()=>w()])try{e()}catch{}b=void 0}}}}export{C as attachSkyTrails};