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
import{Bt as e,H as t,It as n,Nt as r,Vt as i,W as a,kt as o,un as s,zt as c}from"./frame-yield-Ci6ZZjFz.js";var l=`arcward.spin-horizon.v1`,u=9.80665,d=180/Math.PI,f=22,p={great:{label:`Great Ring`,radiusM:153e9,gravityG:1},small:{label:`Small Ring`,radiusM:5e6,gravityG:1},bishop:{label:`Bishop Ring`,radiusM:1e6,gravityG:1}};function m(e){return!Number.isFinite(e)||e===0?0:e}function h(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function g(e,t){if(e!==`live`)return typeof e==`string`&&Object.hasOwn(p,e)?p[e]:p.great;if(!t||typeof t!=`object`||Array.isArray(t))return p.great;let n=Number.isFinite(t.radiusM)&&t.radiusM>1e3?t.radiusM:p.great.radiusM,r=c(h(t.gravityG,1),.05,15);return{label:`Live (${t.name||t.ringClass||`Ring`})`,radiusM:n,gravityG:r}}function _(t){let a=t&&typeof t==`object`&&!Array.isArray(t)?t:{},s=y(a.presetId)?a.presetId:`live`,l=a.spec&&typeof a.spec==`object`&&!Array.isArray(a.spec)?a.spec:void 0,p=a.craft&&typeof a.craft==`object`&&!Array.isArray(a.craft)?a.craft:null,_=Array.isArray(a.look)?a.look:null,v=g(s,l),b=v.radiusM,x=v.gravityG,S=x*u,C=m(e(S*b)),w=m(C/b),T=_?h(_[0],0):0,E=_?h(_[1],0):0,D=m(i(T*d,360)),O=p?h(p.velS,0):0,k=p?h(p.velU,0):0,A=p?h(p.velH,0):0,j=p?Math.max(0,h(p.speedMps,0)):0,M=m(r(O,k)),N=m(Math.max(j,r(M,A))),P=m(O),F=m(A),I=b*u,L=C+P,R=m(L/I*L),z=Math.abs(P)>.1?Math.abs(P):N,B=C+z,V=C-z,H=m(B/I*B),ee=m(V/I*V),U=N>1?o(A,Math.max(.5,M))*d:E*d,W=m(c(U,-85,85)),G=2*w*F+w*k*.5,te=Math.max(.1,R*u),K=m(c(o(G,te)*d,-45,45)),ne=c(n(T)*(N*.04),-35,35),re=m(c(K+ne,-75,75)),q=h(a.dtS,0),ie=h(a.prevPitchDeg,W),ae=q>1e-4?(W-ie)/q*(Math.PI/180):0,oe=c(N*Math.abs(ae)/u,0,6),se=Math.abs(G)/u,J=m(r(R+oe,se)),Y=c(h(p?p.airDensity:l?.atmosphere?.density,1),0,4),X=m(Y*1.225),ce=m(.5*X*N*N),Z=m(Y>.01?f*e(Math.max(.05,R)/Y):0),le=m(Z>.1?c((N-Z)/Z*100,-100,300):100),Q=`CROSSRING`;P>2?Q=`SPINWARD`:P<-2&&(Q=`ANTISPINWARD`);let $=`NOMINAL`;return N>1&&Y>.05&&N<Z?$=`STALL_WARN`:(J>2.8||Math.abs(K)>10||N>1&&le<20)&&($=`CAUTION`),{presetId:s,presetLabel:v.label,radiusM:b,baseG:x,spinVelocityMps:C,omegaRadS:w,airspeedMps:N,spinwardVelMps:P,verticalVelMps:F,headingDeg:D,pitchDeg:W,coriolisBankDeg:K,rollDeg:re,effectiveG:R,spinwardG:H,antiSpinwardG:ee,boostGLoad:J,airDensity:X,dynPressurePa:ce,stallSpeedMps:Z,stallMarginPct:le,direction:Q,regime:$}}function v(e){return e===`live`||e===`great`||e===`small`||e===`bishop`}function y(e){return v(e)}function b(e){let t={presetId:`live`};try{let n=(e===void 0?globalThis.localStorage:e)?.getItem(l);if(typeof n!=`string`||n.length===0||n.length>4096)return t;let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return t;let i=r;return{presetId:Object.hasOwn(i,`presetId`)&&y(i.presetId)?i.presetId:t.presetId}}catch{return t}}function x(e,t){try{let n=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0;(t===void 0?globalThis.localStorage:t)?.setItem(l,JSON.stringify({presetId:y(n?.presetId)?n.presetId:`live`}))}catch{}}var S=`http://www.w3.org/2000/svg`,C=`aw-spin-horizon-style`,w=new WeakMap,T=`
.aw-spin-horizon {
  position: fixed;
  top: auto;
  left: auto;
  right: 16px;
  bottom: 186px;
  z-index: 19;
  width: min(352px, calc(100dvw - 32px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  border-radius: 12px;
  padding: 12px 14px;
  background: rgba(8, 13, 23, 0.92);
  color: #e2ecf8;
  border: 1px solid rgba(56, 189, 248, 0.34);
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(10px);
  font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  pointer-events: auto;
}
.aw-spin-horizon[hidden],
.aw-spin-horizon[data-open='false'] {
  display: none;
}
html.aw-clean .aw-spin-horizon,
body.aw-clean .aw-spin-horizon,
.aw-clean .aw-spin-horizon,
.aw-ui.aw-clean .aw-spin-horizon,
body:has(.aw-ui.aw-clean) .aw-spin-horizon {
  display: none;
}
.aw-sh-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.aw-sh-title {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #7dd3fc;
}
.aw-sh-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  border: 1px solid rgba(52, 211, 153, 0.55);
  background: rgba(6, 95, 70, 0.36);
  color: #a7f3d0;
}
.aw-sh-badge[data-regime='CAUTION'] {
  border-color: rgba(251, 191, 36, 0.78);
  background: rgba(180, 83, 9, 0.38);
  color: #fde68a;
}
.aw-sh-badge[data-regime='STALL_WARN'] {
  border-color: rgba(248, 113, 113, 0.85);
  background: rgba(153, 27, 27, 0.48);
  color: #fecaca;
}
.aw-sh-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 8px;
}
.aw-sh-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.86);
  color: #e2e8f0;
  border-radius: 6px;
  padding: 4px 6px;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.aw-sh-btn[aria-pressed='true'] {
  border-color: #38bdf8;
  background: rgba(14, 116, 144, 0.48);
  color: #f0f9ff;
  font-weight: 700;
}
.aw-sh-btn:focus-visible {
  outline: 2px solid #7dd3fc;
  outline-offset: 2px;
}
.aw-sh-body {
  display: grid;
  grid-template-columns: 112px 1fr;
  gap: 10px;
  align-items: center;
}
.aw-sh-svg {
  display: block;
  width: 112px;
  height: 112px;
  background: rgba(5, 10, 19, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 50%;
}
.aw-sh-stats {
  display: grid;
  gap: 3px;
}
.aw-sh-row {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}
.aw-sh-k {
  color: #94a3b8;
}
.aw-sh-v {
  color: #f8fafc;
  font-weight: 600;
}
.aw-sh-status {
  margin-top: 7px;
  font-size: 10px;
  color: #cbd5e1;
}
@media (max-width: 680px) {
  .aw-spin-horizon {
    left: 10px;
    right: 10px;
    bottom: 10px;
    width: auto;
    max-width: calc(100dvw - 20px);
    max-height: calc(100dvh - 24px);
    padding: 10px 12px;
  }
  .aw-sh-btn {
    min-height: 36px;
    min-width: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-spin-horizon,
  .aw-spin-horizon * {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-spin-horizon {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-sh-btn,
  .aw-sh-badge,
  .aw-sh-svg {
    border-color: ButtonText;
    color: CanvasText;
    background: Canvas;
  }
  .aw-sh-btn[aria-pressed='true'],
  .aw-sh-btn:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function E(e,t,n,r){let i=e.createElement(t);return n&&(i.className=n),r!==void 0&&(i.textContent=r),i}function D(e,t,n){let r=e.createElementNS(S,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}function O(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=t.doc??globalThis.document,r=n.getElementById(C);!r&&n.head&&(r=n.createElement(`style`),r.id=C,r.textContent=T,n.head.appendChild(r)),w.set(n,(w.get(n)??0)+1);let i=!1,a=E(n,`aside`,`aw-spin-horizon`);a.setAttribute(`aria-label`,`Flycycle & Ship Artificial Horizon + Coriolis HUD`),a.dataset.panel=`spin-horizon`,a.dataset.open=`false`,a.hidden=!0;let o=E(n,`div`,`aw-sh-head`),s=E(n,`h2`,`aw-sh-title`,`Spin Horizon`),c=E(n,`span`,`aw-sh-badge`,`NOMINAL`);c.dataset.regime=`NOMINAL`;let l=E(n,`button`,`aw-sh-btn`,`×`);l.type=`button`,l.setAttribute(`aria-label`,`Close Spin Horizon (Alt+Shift+H)`),l.addEventListener(`click`,()=>t.onRequestClose?.()),o.append(s,c,l),a.appendChild(o);let u=E(n,`div`,`aw-sh-presets`),d=new Map;for(let[e,r]of[[`live`,`Live`],[`great`,`Great`],[`small`,`Small`],[`bishop`,`Bishop`]]){let i=E(n,`button`,`aw-sh-btn`,r);i.type=`button`,i.setAttribute(`aria-pressed`,e===`live`?`true`:`false`),i.addEventListener(`click`,()=>t.onSelectPreset?.(e)),u.appendChild(i),d.set(e,i)}a.appendChild(u);let f=E(n,`div`,`aw-sh-body`),p=D(n,`svg`,{viewBox:`0 0 112 112`,width:`112`,height:`112`,class:`aw-sh-svg`,"aria-hidden":`true`}),h=`aw-sh-dial-clip`,g=D(n,`defs`,{}),_=D(n,`clipPath`,{id:h});_.appendChild(D(n,`circle`,{cx:56,cy:56,r:46})),g.appendChild(_),p.appendChild(g);let v=D(n,`g`,{"clip-path":`url(#${h})`}),y=D(n,`g`,{transform:`translate(56, 56)`});y.appendChild(D(n,`rect`,{x:-70,y:-70,width:140,height:70,fill:`#0c4a6e`})),y.appendChild(D(n,`rect`,{x:-70,y:0,width:140,height:70,fill:`#451a03`})),y.appendChild(D(n,`line`,{x1:-70,y1:0,x2:70,y2:0,stroke:`#f8fafc`,"stroke-width":2})),y.appendChild(D(n,`line`,{x1:-20,y1:-14,x2:20,y2:-14,stroke:`#bae6fd`,"stroke-width":1})),y.appendChild(D(n,`line`,{x1:-20,y1:14,x2:20,y2:14,stroke:`#fed7aa`,"stroke-width":1})),v.appendChild(y);let b=D(n,`path`,{d:`M 36 56 L 48 56 L 56 62 L 64 56 L 76 56`,fill:`none`,stroke:`#facc15`,"stroke-width":2.5}),x=D(n,`rect`,{x:98,y:22,width:6,height:68,fill:`rgba(148,163,184,0.22)`}),S=D(n,`rect`,{x:98,y:66,width:6,height:24,fill:`#34d399`}),O=D(n,`circle`,{cx:56,cy:12,r:3.5,fill:`#38bdf8`});p.append(v,b,x,S,O);let k=E(n,`div`,`aw-sh-stats`);function A(e){let t=E(n,`div`,`aw-sh-row`),r=E(n,`span`,`aw-sh-k`,e),i=E(n,`span`,`aw-sh-v`,`—`);return t.append(r,i),k.appendChild(t),i}let j=A(`Pitch / Bank`),M=A(`Eff / Boost`),N=A(`Coriolis Bank`),P=A(`Spin / Anti`),F=A(`Dyn Press q`),I=A(`Stall Margin`);f.append(p,k),a.appendChild(f);let L=E(n,`div`,`aw-sh-status`,`Alt+Shift+H toggles Spin Horizon.`);L.setAttribute(`role`,`status`),L.setAttribute(`aria-live`,`polite`),a.appendChild(L);let R=e=>{let t=e.code===`KeyH`&&e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey;e.code!==`Escape`&&!t&&(e.code!==`KeyH`||e.altKey||e.ctrlKey||e.metaKey)&&e.stopPropagation()};a.addEventListener(`keydown`,R),(t.container??n.body??n.documentElement)?.appendChild(a);let z=!1,B=null,V=null;function H(e){z=!!e,a.hidden=!z,a.dataset.open=z?`true`:`false`}function ee(e){for(let[t,n]of d)n.setAttribute(`aria-pressed`,t===e.presetId?`true`:`false`);c.textContent=e.regime,c.dataset.regime=e.regime,j.textContent=`${m(e.pitchDeg).toFixed(1)}° / ${m(e.rollDeg).toFixed(1)}°`,M.textContent=`${e.effectiveG.toFixed(2)}g / ${e.boostGLoad.toFixed(2)}g`,N.textContent=`${m(e.coriolisBankDeg).toFixed(2)}°`,P.textContent=`${e.spinwardG.toFixed(3)} / ${e.antiSpinwardG.toFixed(3)}`,F.textContent=Math.round(e.dynPressurePa)>=1e3?`${(e.dynPressurePa/1e3).toFixed(1)} kPa`:`${m(Math.round(e.dynPressurePa))} Pa`;let t=m(Math.round(e.stallMarginPct));I.textContent=`${t>=0?`+`:``}${t}% (${e.direction})`;let n=Math.max(-28,Math.min(28,e.pitchDeg*.7)),r=Math.max(-60,Math.min(60,e.rollDeg));y.setAttribute(`transform`,`translate(56, ${(56+n).toFixed(1)}) rotate(${r.toFixed(1)})`);let i=Math.max(0,Math.min(1,e.boostGLoad/4)),a=Math.max(2,i*68);S.setAttribute(`y`,(90-a).toFixed(1)),S.setAttribute(`height`,a.toFixed(1)),S.setAttribute(`fill`,e.boostGLoad>2.8?`#f87171`:`#34d399`),O.setAttribute(`fill`,e.direction===`SPINWARD`?`#22c55e`:e.direction===`ANTISPINWARD`?`#f97316`:`#38bdf8`),(e.regime!==B||e.presetId!==V)&&(B=e.regime,V=e.presetId,L.textContent=e.regime===`STALL_WARN`?`${e.presetLabel}: STALL WARNING — speed below ${e.stallSpeedMps.toFixed(0)} m/s.`:`${e.presetLabel}: ${e.regime}, ${e.effectiveG.toFixed(2)} g ${e.direction}.`)}function U(e){L.textContent=e}function W(){if(i)return;i=!0,a.removeEventListener(`keydown`,R),a.remove();let e=Math.max(0,(w.get(n)??1)-1);e===0?(w.delete(n),r?.remove()):w.set(n,e)}return{root:a,update:ee,setVisible:H,isVisible:()=>z,setStatus:U,destroy:W}}function k(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean, .aw-clean`)!=null)return!0}catch{}return!1}function A(e){if(!e)return!1;if(t(e))return!0;if(typeof e.querySelector==`function`)try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function j(e,t=typeof document<`u`?document:void 0){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyH`||k(t)||A(t))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e of t)if(a(e))return!0}}catch{}return!!(a(e.target)||t&&a(t.activeElement))}function M(e){try{return new URLSearchParams(e?.location?.search??``).get(`benchShot`)===`1`}catch{return!1}}function N(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??globalThis.document,i=n.win??globalThis.window,o=n.raf??(typeof i?.requestAnimationFrame==`function`?i.requestAnimationFrame.bind(i):void 0),c=n.cancelRaf??(typeof i?.cancelAnimationFrame==`function`?i.cancelAnimationFrame.bind(i):void 0),l=!1,u=e?.spec,d=null,f;try{f=e?.readCurrentView?.()}catch{f=void 0}let p=f??{pos:{ts0:0,s:0,u:0,h:12},look:[0,0],timeS:0,mode:`fly`},m=b(n.storage).presetId,h,g,y,S=()=>{try{return!!r?.hidden}catch{return!1}},C=O({doc:r,onSelectPreset(e){D(e)},onRequestClose(){N(!1)}});function w(t=0){if(l)return;let n;try{n=e?.readLiveView?.()}catch{n=void 0}if(n)p={pos:n.pos,look:n.look,timeS:p.timeS,mode:p.mode};else{let t;try{t=e?.readCurrentView?.()}catch{t=void 0}t&&(p=t)}let r=_({spec:u,craft:d,look:p.look,presetId:m,dtS:t,prevPitchDeg:h});h=r.pitchDeg,C.update(r)}function T(){if(l||!C.isVisible()||S()||!o||g!==void 0)return;let e=e=>{if(g=void 0,l||!C.isVisible()||S())return;let t=y!==void 0&&Number.isFinite(e)&&e>y?Math.min(.25,(e-y)/1e3):0;y=e,w(t),T()};try{g=o(e)}catch{g=void 0}}function E(){let e=g;if(g=void 0,y=void 0,e!==void 0&&c)try{c(e)}catch{}}function D(e){if(!l&&v(e)){m=e,x({presetId:m},n.storage);try{s.event(`spin_horizon.preset`,{presetId:m})}catch{}w(0)}}function N(e){if(l)return;let t=e??!C.isVisible();C.setVisible(t);try{s.event(`spin_horizon.toggle`,{visible:t})}catch{}t?(w(0),T()):E()}let P=[];if(e?.sim&&typeof e.sim.on==`function`)try{P.push(e.sim.on(`view`,e=>{!l&&e&&typeof e==`object`&&(p={pos:e.pos,look:e.look,timeS:e.timeS,mode:e.mode},C.isVisible()&&!S()&&g===void 0&&w(0))})),P.push(e.sim.on(`craft`,e=>{l||!e||typeof e!=`object`||Array.isArray(e)||(d=e,C.isVisible()&&!S()&&g===void 0&&w(0))}))}catch{}if(typeof e?.onRingChange==`function`)try{P.push(e.onRingChange(e=>{!l&&e&&typeof e==`object`&&(u=e.spec,C.isVisible()&&w(0))}))}catch{}let F=()=>{l||(S()?E():C.isVisible()&&(w(0),T()))};if(r&&typeof r.addEventListener==`function`)try{r.addEventListener(`visibilitychange`,F),P.push(()=>{try{r.removeEventListener(`visibilitychange`,F)}catch{}})}catch{}let I=e=>{if(!l){if(e.code===`Escape`&&C.isVisible()){if(e.defaultPrevented||e.isComposing||e.keyCode===229||k(r)||A(r)||a(e.target)||r&&a(r.activeElement))return;N(!1)}else j(e,r)||(e.preventDefault(),N())}};if(i&&typeof i.addEventListener==`function`)try{i.addEventListener(`keydown`,I),P.push(()=>{try{i.removeEventListener(`keydown`,I)}catch{}})}catch{}(n.initialVisible??!M(i))&&(C.setVisible(!0),w(0),T());function L(){if(!l){for(l=!0,E();P.length>0;)try{P.pop()?.()}catch{}try{C.destroy()}catch{}}}return{ui:C,toggle:N,setPreset:D,refresh:w,stop:L}}export{N as attachSpinHorizon};