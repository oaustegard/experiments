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
import{At as e,H as t,It as n,Vt as r,W as i,bt as a,qn as o,st as s,un as c,wt as l}from"./frame-yield-Ci6ZZjFz.js";var u=2e4,d=6.283185307179586,f=a();function p(e,t,n){let r=(e^Math.imul(t|0,2654435761)^Math.imul(n+1,2246822507))>>>0;return r^=r>>>16,r=Math.imul(r,2146121005)>>>0,r^=r>>>15,r=Math.imul(r,2221713035)>>>0,r^=r>>>16,r>>>0}function m(e,t,n,r){return p(e,t+r*271,n)/4294967296}function h(e,t,n){let r=Math.abs(n);if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(r)||r<=0)return 0;let i=e<0==t<0?1:-1,a=Math.abs(e)%r,o=Math.abs(t)%r;if(a===0||o===0)return 0;if(a*o<9e15){let e=a*o%r;return e===0?0:i*e}let s=Math.floor(a),c=(a-s)*o%r,l=o;for(;s>0;)s%2==1&&(c=(c+l)%r),l=(l+l)%r,s=Math.floor(s/2);return c===0?0:i*c}function g(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=typeof e.ts0==`number`&&Number.isFinite(e.ts0)?e.ts0:0,i=typeof e.s==`number`&&Number.isFinite(e.s)?e.s:0,a;if(Math.abs(n)<=1e10&&Math.abs(i)<=0xe8d4a51000)a=r(n*64+i,t);else{let e=r(64,t),o=h(n%t,e,t),s=i%t;a=r(o+s,t)}return!Number.isFinite(a)||a===0?0:a}function _(t,i,a,s=!1){if(!t||typeof t!=`object`||Array.isArray(t))return{daylight:1,streaks:[],activeCount:0};let c=Number.isFinite(t.circumferenceM)?t.circumferenceM:0,p=Number.isFinite(t.widthM)?t.widthM*.5:0,h=Number.isFinite(t.atmosphere?.density)?t.atmosphere.density:0;if(c<=0||p<=0||h<=.005)return{daylight:1,streaks:[],activeCount:0};let _=g(i,c),v=i&&typeof i==`object`&&!Array.isArray(i)&&typeof i.u==`number`&&Number.isFinite(i.u)?i.u:0,y=Number.isFinite(a)?a:0,b=0;try{l(t,_,v,y,f),b=Number.isFinite(f.sunVisible)?Math.min(Math.max(f.sunVisible,0),1):0}catch{b=0}if(b>.65)return{daylight:b,streaks:[],activeCount:0};let x=Math.floor(_/u),S=typeof t.seed==`bigint`?Number(t.seed&4294967295n):Number.isFinite(t.seed)?t.seed>>>0:0,C=Math.min(p*.72,24e3),w=s?0:y,T=m(S,0,0,17)*d,E=e(T),D=n(T),O=[],k=[`bolide`,`emerald`,`amber`];for(let t=0;t<10;t++){let i=s?0:Math.floor(w*.08+t*.13),a=x+(t%3-1),l=m(S,a+i*19,t,1),f=m(S,a+i*19,t,2)*2-1,p=T+(m(S,a,t,3)-.5)*.24,h=e(p)*.88+E*.12,g=n(p)*.88+D*.12,_=-(.28+m(S,a,t,4)*.34),v=s?0:(w*620+t*400)%9e3,y=a*u+l*u+h*v,b=r(y,c),A=4200+m(S,a,t,5)*6400,j=Math.max(-C,Math.min(C,f*C)),M=6500+m(S,a,t,6)*11e3,N=38+m(S,a,t,7)*52,P=280+m(S,a,t,8)*420,F=1.05+m(S,a,t,9)*.55,I=k[t%k.length]??`bolide`,L=m(S,a,t,10)*d;O.push({pos:o(b,c,j,A),dirS:h,dirU:g,dirH:_,lengthM:M,widthM:N,dropM:P,intensity:F,palette:I,phaseSeed:L})}return{daylight:b,streaks:O,activeCount:O.length}}function v(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function y(e){return typeof e!=`string`||e.length===0||e.length>256?null:e}function b(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return r;let i=Math.min(Math.max(e,t),n);return i===0?0:i}function x(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=v(e,`pos`);if(!t||typeof t!=`object`||Array.isArray(t))return null;let n=v(t,`ts0`),r=v(t,`s`),i=v(t,`u`),a=v(t,`h`);if(typeof n!=`number`||typeof r!=`number`||typeof i!=`number`||typeof a!=`number`||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a))return null;let o=b(v(e,`dirS`),-100,100,0),s=b(v(e,`dirU`),-100,100,0),c=b(v(e,`dirH`),-100,100,0);if(o*o+s*s+c*c<=1e-8)return null;let l=v(e,`palette`),u=l===`emerald`||l===`amber`?l:`bolide`;return{pos:{ts0:n===0?0:n,s:r===0?0:r,u:i===0?0:i,h:a===0?0:a},dirS:o,dirU:s,dirH:c,lengthM:b(v(e,`lengthM`),10,45e3,8e3),widthM:b(v(e,`widthM`),1.5,160,26),dropM:b(v(e,`dropM`),0,4e3,320),intensity:b(v(e,`intensity`),0,2,1),palette:u,phaseSeed:b(v(e,`phaseSeed`),-100,100,0)}}function S(e){if(!Array.isArray(e))return[];let t=[];for(let n=0;n<e.length&&t.length<16;n++){let r=x(e[n]);r&&t.push(r)}return t}function C(e){let t=!1,n=n=>{if(!t&&e&&typeof e.postMessage==`function`)try{e.postMessage(n)}catch{}};return{send(e,t,r){let i=y(e);if(!i)return;let a=r&&typeof r==`object`&&!Array.isArray(r)?r:void 0;n({type:`setMeteorShower`,ringKey:i,nodes:S(t),...a?.daylight===void 0?{}:{daylight:a.daylight},...a?.active===void 0?{}:{active:a.active},...typeof a?.reducedMotion==`boolean`?{reducedMotion:a.reducedMotion}:{}})},setReducedMotion(e){n({type:`setReducedMotion`,reducedMotion:!!e})},clear(e){let t=y(e);n({type:`clear`,...t?{ringKey:t}:{}})},close(){if(!t){t=!0;try{e?.close?.()}catch{}}}}}var w=`aw-meteor-shower-styles`,T=new WeakMap,E=`
.aw-ms-hud {
  box-sizing: border-box;
  position: fixed;
  top: auto;
  left: 50%;
  right: auto;
  bottom: 52px;
  transform: translateX(-50%);
  z-index: 9;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100dvw - 24px);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(132, 240, 198, 0.42);
  background: rgba(10, 16, 26, 0.84);
  color: #e8fff5;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  pointer-events: auto;
  transition: opacity 160ms ease;
}
.aw-ms-hud[hidden] {
  display: none;
}
.aw-ms-btn {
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
.aw-ms-btn:focus-visible {
  outline: 2px solid #84f0c6;
  outline-offset: 2px;
}
html.aw-clean .aw-ms-hud,
.aw-clean .aw-ms-hud,
body:has(.aw-ui.aw-clean) .aw-ms-hud,
html[data-aw-clean] .aw-ms-hud,
body:has(.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden) .aw-ms-hud {
  display: none;
}
@media (max-width: 600px) {
  .aw-ms-hud {
    max-width: calc(100dvw - 16px);
    padding: 4px 10px;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .aw-ms-btn {
    min-height: 36px;
    padding: 6px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ms-hud {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-ms-hud {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ms-btn {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ms-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function D(e){let t=T.get(e)??0;if(T.set(e,t+1),e.getElementById(w))return;let n=e.createElement(`style`);n.id=w,n.textContent=E,(e.head??e.documentElement)?.appendChild(n)}function O(e){let t=T.get(e)??0,n=Math.max(0,t-1);if(n===0){T.delete(e);try{e.getElementById(w)?.remove()}catch{}}else T.set(e,n)}function k(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;try{return s(e)}catch{return``}}function A(e){try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean, [data-aw-clean], .aw-photo-mode, [data-aw-photo-mode], .aw-hud-hidden`)!=null}catch{return!1}}function j(e,n){if(!e||!n||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||e.code!==`KeyM`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||A(n))return!0;try{if(t(n)||typeof n.querySelector==`function`&&n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}let r;if(typeof e.composedPath==`function`)try{r=e.composedPath()}catch{r=void 0}if(Array.isArray(r)){for(let e=0;e<r.length;e++)if(i(r[e]))return!0}return!!(i(e.target)||i(n.activeElement))}var M=new Set([`Space`,`Enter`,`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`]);function N(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,a=n.renderSender??(n.renderPort?C(n.renderPort):null),o=!1,s=!0,l=!1,u=null,d=``,f=-1e3,p=0,m=null,h=null,g;D(r);let v=r.createElement(`div`);v.className=`aw-ms-hud`,v.dataset.panel=`meteor-shower`;let y=r.createElement(`span`);y.setAttribute(`role`,`status`),y.setAttribute(`aria-live`,`polite`);let b=r.createElement(`button`);b.type=`button`,b.className=`aw-ms-btn`,b.textContent=`Meteors · Alt+Shift+M`,v.append(y,b),r.body?.appendChild(v);let x=e=>{y.textContent=e,b.setAttribute(`aria-pressed`,s?`true`:`false`),b.setAttribute(`aria-label`,s?`Hide dusk and umbra meteor shower streaks (Alt+Shift+M)`:`Show dusk and umbra meteor shower streaks (Alt+Shift+M)`)},S=(t=0)=>{if(o||!u||!d)return;let n;try{n=e?.readCurrentView?.()}catch{n=void 0}let r=n?.pos??{ts0:0,s:0,u:0,h:45},i=n&&typeof n.timeS==`number`?n.timeS:p,c=_(u,r,Number.isFinite(i)?i:p,l);try{a?.send(d,s?c.streaks:[],{daylight:c.daylight,active:s,reducedMotion:l})}catch{}f=Number.isFinite(t)?t:f,s?c.activeCount<=0?x(`Meteors · bright noon standby`):x(`Meteors · ${c.activeCount} streaks`):x(`Meteors hidden`)},w=e=>{if(o)return;let t=k(e);t&&(u=e,d=t,f=-1e3,S(0))},T=e=>{if(o)return;let t=!!e;if(s!==t){s=t;try{c.event(`render.meteor_shower.toggle`,{visible:s})}catch{}S(f)}},E=()=>{o||T(!s)},A=e=>{o||(!e.target||typeof v.contains!=`function`||v.contains(e.target))&&(j(e,r)?M.has(e.code)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.stopPropagation():(e.stopPropagation(),e.preventDefault(),E()))};v.addEventListener(`keydown`,A),b.addEventListener(`click`,E);let N=e=>{o||j(e,r)||(e.preventDefault(),E())};try{i?.addEventListener?.(`keydown`,N)}catch{}if(typeof i?.matchMedia==`function`)try{h=i.matchMedia(`(prefers-reduced-motion: reduce)`),l=!!h.matches}catch{h=null}let P=e=>{if(!o){l=!!e?.matches;try{a?.setReducedMotion(l)}catch{}S(f)}};try{h?.addEventListener?.(`change`,P)}catch{}let F=()=>{try{return r.visibilityState===`hidden`}catch{return!1}},I=()=>{if(m!==null&&typeof i?.cancelAnimationFrame==`function`){try{i.cancelAnimationFrame(m)}catch{}m=null}},L=()=>{if(!(o||m!==null||F())&&typeof i?.requestAnimationFrame==`function`)try{m=i.requestAnimationFrame(R)}catch{m=null}},R=e=>{if(m=null,o||F())return;let t=Number.isFinite(e)?e:0;l||(p=t*.001),u&&t-f>=200&&S(t),L()},z=()=>{o||(F()?I():(f=-1e3,S(0),L()))};try{r.addEventListener?.(`visibilitychange`,z)}catch{}e?.spec?w(e.spec):x(`Meteors ready...`);try{g=e?.onRingChange?.(e=>{!o&&e?.spec&&w(e.spec)})}catch{g=void 0}return L(),{get visible(){return s},setVisible:T,toggleVisible:E,refreshNow(){o||S(f)},stop(){if(!o){o=!0,I();try{g?.()}catch{}try{i?.removeEventListener?.(`keydown`,N)}catch{}try{r.removeEventListener?.(`visibilitychange`,z)}catch{}try{v.removeEventListener(`keydown`,A)}catch{}try{h?.removeEventListener?.(`change`,P)}catch{}try{b.removeEventListener(`click`,E)}catch{}try{a?.clear(d||void 0)}catch{}try{a?.close()}catch{}try{v.remove()}catch{}O(r)}}}}export{N as attachMeteorShower};