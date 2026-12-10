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
import{Bt as e,Gn as t,H as n,Jn as r,Mt as i,Nt as a,Vt as o,W as s,un as c,zt as l}from"./frame-yield-Ci6ZZjFz.js";import{Bn as u,Hn as d,Un as f,zn as p}from"./src-B7L4aCzj.js";var m=2*Math.PI,h=180/Math.PI,g=9.80665,_=8500,v=340.3,y=11e3,b=1e3,x=1e6,S={walk:{label:`Foot / Suit`,stallMps:0,overspeedMps:85,maxBoostDrainPerS:.35,rechargePerS:.22},flycycle:{label:`Flycycle`,stallMps:18,overspeedMps:380,maxBoostDrainPerS:.28,rechargePerS:.18},ship:{label:`Ship`,stallMps:32,overspeedMps:1400,maxBoostDrainPerS:.22,rechargePerS:.2}};function C(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function w(e){return!Number.isFinite(e)||e===0?0:e}function T(e){let t=e?.circumferenceM;if(typeof t==`number`&&Number.isFinite(t)&&t>0)return t;let n=e?.radiusM;return typeof n==`number`&&Number.isFinite(n)&&n>0?n*m:x}function E(e,t){let n=e?.radiusM;return typeof n==`number`&&Number.isFinite(n)&&n>=b?n:Math.max(b,t/m)}function D(e){let t=e?.gravityG;return typeof t==`number`&&Number.isFinite(t)&&t>.01?l(t,.01,20):1}function O(t,n,r){let i=t?.spinMps;return typeof i==`number`&&Number.isFinite(i)&&i>0?i:e(n*g*r)}function ee(e){return typeof e==`string`&&Object.hasOwn(S,e)?e:`flycycle`}function k(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=t/64,r=Number.isFinite(e.ts0)&&Number.isFinite(n)&&n>0?o(e.ts0,n)*64:0,i=Number.isFinite(r)?o(r,t):0,a=i+(Number.isFinite(e.s)?o(e.s,t):0);return w(o(Number.isFinite(a)?a:i,t))}function A(e,n,r){if(!e||typeof e!=`object`||Array.isArray(e)||!n||typeof n!=`object`||Array.isArray(n)||!Number.isFinite(r)||r<=0)return 0;let i=1e11;if(Number.isFinite(e.ts0)&&Number.isFinite(n.ts0)&&Number.isFinite(e.s)&&Number.isFinite(n.s)&&Math.abs(e.ts0)<=i&&Math.abs(n.ts0)<=i&&Math.abs(e.s)<=r*4&&Math.abs(n.s)<=r*4){let i=t(e,n,r);if(Number.isFinite(i))return w(i)}let a=k(e,r),s=k(n,r),c=o(s-a,r);return c>r*.5&&(c-=r),w(c)}function te(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return{ts0:0,s:0,u:0,h:0};let n=Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,i=Number.isFinite(e.s)?e.s:0,a=Number.isFinite(e.u)?e.u:0,o=Number.isFinite(e.h)?e.h:0;return Math.abs(n)>1e11||Math.abs(i)>t*4?{ts0:0,s:k(e,t),u:w(a),h:w(o)}:r({ts0:n,s:i,u:a,h:o},t)}function j(e,t){return o(t-e+Math.PI,m)-Math.PI}function M(e){return e===`ship`?`ship`:e===`flycycle`?`flycycle`:`walk`}function N(e,t,n,r){let i=l(C(e,1),0,1),a=l(C(n,0),0,1);if(a===0)return w(i);let o=S[ee(r)],s=t?i-o.maxBoostDrainPerS*a:i+o.rechargePerS*a;return w(l(s,0,1))}function P(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0,n=t?.spec&&typeof t.spec==`object`&&!Array.isArray(t.spec)?t.spec:void 0,r=t?.craft&&typeof t.craft==`object`&&!Array.isArray(t.craft)?t.craft:null,s=Array.isArray(t?.prevLook)?t.prevLook:null,c=T(n),m=E(n,c),b=D(n),x=O(n,b,m),k=x/m,N=ee(t?.profile??(r?M(r.tier):`flycycle`)),P=S[N],F=te(t?.pos,c),I=C(t?.dtS,0),L=0,R=0,z=0;if(r)L=C(r.velS,0),R=C(r.velU,0),z=C(r.velH,0);else if(t?.prevPos&&I>1e-4){let e=te(t.prevPos,c);L=A(t.prevPos,t.pos,c)/I,R=(F.u-e.u)/I,z=(F.h-e.h)/I}let B=a(a(L,R),z),V=w(r?Math.max(0,C(r.speedMps,B)):B),H=w(V*3.6),U=w(F.h),W=w(r?C(r.altAglM,Math.max(0,F.h)):Math.max(0,F.h)),G=w(1/b*_),K=l(C(n?.atmosphere?.density,1),0,4),ne=K<=0?0:l(K*i(-Math.max(0,U)/Math.max(1,G)),0,4),q=w(r!=null&&(r.mounted===!0||r.tier!==`none`||typeof r.airDensity==`number`&&r.airDensity>0)?l(C(r?.airDensity,ne),0,4):ne),J=w(v-45.30000000000001*l(Math.max(0,U)/y,0,1)),re=q>=.005&&J>1?w(V/J):null,ie=Array.isArray(t?.look)?t.look:[0,0],ae=C(ie[0],0),oe=C(ie[1],0),se=w(o(ae*h,360)),ce=w(l(oe*h,-89.9,89.9)),Y=0;if(r)Y=l(C(r.rollRad,0)*h,-85,85);else if(s&&I>1e-4){let e=j(C(s[0],ae),ae)/I;Y=l(-e*14,-60,60)}Y=w(Y);let le=n&&f(n)&&n?p(n,U):null,X=!!le?.active,ue=X?w(Math.max(0,m-Math.max(0,U))):null,de=X&&le?le.zone:null,fe,pe,me,Z;if(X&&n){let e=Math.max(0,d(n,U,L)/g),t=u(n,{vs:L,vu:R,vh:z},{comfortScale:1});Z=w(e),fe=w(Z-b),pe=w(-t.ah),me=w(a(t.as,t.ah))}else fe=w((2*x*L+L*L)/m/g),pe=w(2*k*L),me=w(2*k*a(L,z)),Z=Math.max(0,b+fe);let he=w(r?Math.max(0,C(r.effectiveG,Z)):Z),ge=w(l(C(r?r.energy:t?.boostCharge01,1),0,1)),_e=w(Math.round(ge*100)),ve=!!(r?r.boostActive:t?.boosting),ye=X&&he<.15,Q=`nominal`,$=`NOMINAL`;return q<.005?(Q=`vacuum`,$=`VACUUM / RCS`):V>P.overspeedMps||he>4.5?(Q=`overspeed`,$=`OVERSPEED`):ye?(Q=`microgravity`,$=`MICROGRAVITY / AXIS`):P.stallMps>0&&W>8&&V>.25&&V<P.stallMps&&!r?.grounded?(Q=`stall`,$=`LOW SPD / STALL`):ve&&(Q=`boost`,$=`BOOST ACTIVE`),{profile:N,profileLabel:P.label,status:Q,statusLabel:$,speedMps:w(V),speedKph:H,spinwardVelMps:w(L),lateralVelMps:w(R),verticalVelMps:w(z),mach:re,soundSpeedMps:J,airDensity:q,scaleHeightM:G,altMslM:U,altAglM:W,headingDeg:se,pitchDeg:ce,bankDeg:Y,baseG:w(b),deltaCentrifugalG:fe,coriolisSpinwardMps2:pe,coriolisTotalMps2:me,effectiveG:he,isCylinder:X,cylinderAxisRadiusM:ue,microgravityZone:de,boostCharge01:ge,boostChargePct:_e,boostActive:ve}}function F(e){let t=o(C(e,0),360),n=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`],r=Math.floor((t+22.5)/45)%8;return n[r<0?r+8:r]??`N`}function I(e,t){let n=w(C(e,0)),r=t===0?1:t===1?10:t===2?100:1e3,i=Math.round(Math.abs(n)*r)/r;return i===0?0 .toFixed(t):`${n>=0?`+`:`-`}${i.toFixed(t)}`}var L=`http://www.w3.org/2000/svg`,R=`aw-flight-deck-style`,z=`
.aw-flight-deck {
  position: fixed;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  z-index: 18;
  width: min(368px, calc(100dvw - 32px));
  max-height: calc(100dvh - 108px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  border-radius: 12px;
  padding: 10px 12px;
  background: rgba(10, 15, 24, 0.88);
  color: #e8f1fb;
  border: 1px solid rgba(148, 197, 255, 0.28);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(10px);
  font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
  pointer-events: auto;
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-flight-deck {
  bottom: 64px;
  max-height: calc(100dvh - 160px);
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-flight-deck,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-flight-deck {
  bottom: 116px;
  max-height: calc(100dvh - 212px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-flight-deck,
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-flight-deck {
  bottom: 152px;
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-flight-deck {
  bottom: 188px;
  max-height: calc(100dvh - 284px);
}
@media (min-width: 720px) and (max-width: 1120px) {
  .aw-flight-deck {
    width: min(368px, max(240px, calc(100vw - 676px)));
  }
}
.aw-flight-deck[data-open='false'],
.aw-flight-deck[hidden] {
  display: none;
}
html.aw-clean .aw-flight-deck,
body.aw-clean .aw-flight-deck,
.aw-ui.aw-clean .aw-flight-deck,
.aw-clean .aw-flight-deck,
body:has(.aw-ui.aw-clean) .aw-flight-deck {
  display: none;
}
.aw-fd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.aw-fd-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #bfe0ff;
}
.aw-fd-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid rgba(125, 211, 252, 0.4);
  background: rgba(14, 116, 144, 0.28);
  color: #bae6fd;
}
.aw-fd-badge[data-status='boost'] {
  border-color: rgba(56, 189, 248, 0.75);
  background: rgba(2, 132, 199, 0.35);
  color: #e0f2fe;
}
.aw-fd-badge[data-status='stall'],
.aw-fd-badge[data-status='overspeed'] {
  border-color: rgba(251, 191, 36, 0.8);
  background: rgba(180, 83, 9, 0.42);
  color: #fef3c7;
}
.aw-fd-badge[data-status='vacuum'] {
  border-color: rgba(192, 132, 252, 0.7);
  background: rgba(88, 28, 135, 0.35);
  color: #f3e8ff;
}
.aw-fd-badge[data-status='microgravity'] {
  border-color: rgba(129, 140, 248, 0.8);
  background: rgba(49, 46, 129, 0.48);
  color: #e0e7ff;
}
.aw-fd-close {
  appearance: none;
  border: 1px solid rgba(148, 197, 255, 0.3);
  background: rgba(24, 34, 52, 0.85);
  color: #e8f1fb;
  border-radius: 6px;
  min-width: 28px;
  min-height: 28px;
  padding: 2px 8px;
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}
.aw-fd-close:hover {
  background: rgba(38, 54, 82, 0.95);
}
.aw-fd-adi {
  display: block;
  width: 100%;
  max-width: 220px;
  height: auto;
  border-radius: 8px;
  border: 1px solid rgba(148, 197, 255, 0.24);
  background: #08101c;
  margin: 0 auto 6px;
}
.aw-fd-profiles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-bottom: 6px;
}
.aw-fd-profile-btn {
  appearance: none;
  border: 1px solid rgba(148, 197, 255, 0.26);
  background: rgba(18, 27, 43, 0.85);
  color: #cbd5e1;
  border-radius: 6px;
  min-height: 28px;
  padding: 4px 6px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-fd-profile-btn[aria-pressed='true'] {
  background: rgba(14, 116, 144, 0.5);
  border-color: #7dd3fc;
  color: #f8fafc;
  font-weight: 700;
}
.aw-fd-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 6px;
}
.aw-fd-card {
  border: 1px solid rgba(148, 197, 255, 0.16);
  background: rgba(15, 23, 38, 0.72);
  border-radius: 8px;
  padding: 6px 8px;
}
.aw-fd-label {
  display: block;
  font-size: 10px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #93c5fd;
  margin-bottom: 2px;
}
.aw-fd-value {
  display: block;
  font-size: 14px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-fd-sub {
  display: block;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-fd-boost-wrap {
  border: 1px solid rgba(148, 197, 255, 0.18);
  background: rgba(15, 23, 38, 0.72);
  border-radius: 8px;
  padding: 6px 8px;
  margin-bottom: 8px;
}
.aw-fd-boost-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  font-size: 11px;
}
.aw-fd-boost-bar {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: rgba(30, 41, 59, 0.9);
  overflow: hidden;
}
.aw-fd-boost-fill {
  height: 100%;
  width: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #0284c7, #38bdf8);
  transition: width 90ms linear;
}
.aw-fd-status {
  margin: 0;
  min-height: 16px;
  font-size: 11px;
  color: #bae6fd;
  overflow-wrap: anywhere;
}
.aw-flight-deck button:focus-visible {
  outline: 2px solid #7dd3fc;
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-fd-close,
  .aw-fd-profile-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-fd-profile-btn,
  .aw-fd-boost-fill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-flight-deck,
  .aw-fd-card,
  .aw-fd-boost-wrap,
  .aw-fd-adi,
  .aw-fd-badge,
  .aw-fd-close,
  .aw-fd-profile-btn {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    forced-color-adjust: auto;
  }
  .aw-fd-profile-btn[aria-pressed='true'] {
    outline: 2px solid Highlight;
  }
  .aw-fd-boost-fill {
    background: Highlight;
  }
  .aw-flight-deck button:focus-visible {
    outline: 2px solid Highlight;
  }
}
`;function B(e,t,n,r){let i=e.createElement(t);return n&&(i.className=n),r!==void 0&&(i.textContent=r),i}function V(e,t,n){let r=e.createElementNS(L,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,String(t));return r}var H=new WeakMap;function U(e){let t=H.get(e)??0;if(H.set(e,t+1),t===0&&!e.getElementById(R)&&e.head){let t=e.createElement(`style`);t.id=R,t.textContent=z,e.head.appendChild(t)}let n=!1;return()=>{if(n)return;n=!0;let t=(H.get(e)??1)-1;if(t<=0){H.delete(e);try{e.getElementById(R)?.remove()}catch{}}else H.set(e,t)}}function W(e={}){let t=e.doc??globalThis.document,n=U(t),r=B(t,`aside`,`aw-flight-deck`);r.setAttribute(`data-panel`,`flight-deck`),r.setAttribute(`aria-label`,`Ringworld Flight Telemetry Deck`),r.dataset.open=`false`,r.hidden=!0;let i=B(t,`div`,`aw-fd-header`),a=B(t,`h2`,`aw-fd-title`,`Flight Telemetry Deck`),s=B(t,`span`,`aw-fd-badge`,`NOMINAL`);s.dataset.status=`nominal`;let c=B(t,`button`,`aw-fd-close`,`×`);c.type=`button`,c.setAttribute(`aria-label`,`Close Flight Telemetry Deck (Alt+Shift+F)`),c.addEventListener(`click`,()=>{e.onRequestClose?.()}),i.append(a,s,c),r.appendChild(i);let u=V(t,`svg`,{viewBox:`0 0 220 120`,width:`220`,height:`120`,class:`aw-fd-adi`,"aria-hidden":`true`}),d=V(t,`defs`,{}),f=V(t,`clipPath`,{id:`aw-fd-adi-clip`});f.appendChild(V(t,`rect`,{x:8,y:24,width:204,height:90,rx:6})),d.appendChild(f),u.appendChild(d),u.appendChild(V(t,`rect`,{x:0,y:0,width:220,height:22,fill:`#0b1424`}));let p=V(t,`g`,{}),m=[];for(let e=0;e<8;e++){let e=V(t,`line`,{x1:0,y1:15,x2:0,y2:21,stroke:`#93c5fd`,"stroke-width":`1`}),n=V(t,`text`,{x:0,y:12,"text-anchor":`middle`,fill:`#dbeafe`,"font-size":`8`,"font-family":`ui-monospace, monospace`});p.append(e,n),m.push({line:e,label:n})}u.appendChild(p),u.appendChild(V(t,`polygon`,{points:`106,22 114,22 110,17`,fill:`#38bdf8`}));let h=V(t,`g`,{"clip-path":`url(#aw-fd-adi-clip)`}),g=V(t,`g`,{transform:`translate(0 0)`});g.appendChild(V(t,`rect`,{x:-120,y:-160,width:460,height:229,fill:`#123a63`})),g.appendChild(V(t,`rect`,{x:-120,y:69,width:460,height:220,fill:`#3d2817`})),g.appendChild(V(t,`line`,{x1:-120,y1:69,x2:340,y2:69,stroke:`#e2e8f0`,"stroke-width":`1.5`}));for(let e of[-20,-10,10,20]){let n=69-e*1.4,r=e%20==0?28:18;g.appendChild(V(t,`line`,{x1:110-r,y1:n,x2:110+r,y2:n,stroke:`#bae6fd`,"stroke-width":`1`,"stroke-dasharray":e<0?`3 2`:`none`}));let i=V(t,`text`,{x:110+r+4,y:n+3,fill:`#bae6fd`,"font-size":`7`,"font-family":`ui-monospace, monospace`});i.textContent=String(e>0?`+${e}`:e),g.appendChild(i)}h.appendChild(g),u.appendChild(h),u.appendChild(V(t,`polyline`,{points:`88,69 102,69 110,75 118,69 132,69`,fill:`none`,stroke:`#fbbf24`,"stroke-width":`2`,"stroke-linecap":`round`,"stroke-linejoin":`round`})),u.appendChild(V(t,`circle`,{cx:110,cy:69,r:2,fill:`#fbbf24`})),r.appendChild(u);let _=B(t,`div`,`aw-fd-profiles`);_.setAttribute(`role`,`group`),_.setAttribute(`aria-label`,`Flight Envelope Profile`);let v=[[`walk`,`Walk / Suit`],[`flycycle`,`Flycycle`],[`ship`,`Ship`]],y=new Map;for(let[n,r]of v){let i=B(t,`button`,`aw-fd-profile-btn`,r);i.type=`button`,i.setAttribute(`aria-pressed`,n===`flycycle`?`true`:`false`),i.addEventListener(`click`,()=>{e.onSelectProfile?.(n)}),_.appendChild(i),y.set(n,i)}r.appendChild(_);let b=B(t,`div`,`aw-fd-grid`);function x(e){let n=B(t,`div`,`aw-fd-card`),r=B(t,`span`,`aw-fd-label`,e),i=B(t,`span`,`aw-fd-value`,`--`),a=B(t,`span`,`aw-fd-sub`,`--`);return n.append(r,i,a),b.appendChild(n),{val:i,sub:a}}let S=x(`IAS / Mach`),C=x(`ALT AGL / VSI`),T=x(`HDG / ATT`),E=x(`Ring Δg / 2ω·dv`);r.appendChild(b);let D=B(t,`div`,`aw-fd-boost-wrap`),O=B(t,`div`,`aw-fd-boost-head`),ee=B(t,`span`,void 0,`BOOST CAPACITOR`),k=B(t,`span`,void 0,`100%`);O.append(ee,k);let A=B(t,`div`,`aw-fd-boost-bar`);A.setAttribute(`role`,`progressbar`),A.setAttribute(`aria-label`,`Boost pulse charge`),A.setAttribute(`aria-valuemin`,`0`),A.setAttribute(`aria-valuemax`,`100`),A.setAttribute(`aria-valuenow`,`100`);let te=B(t,`div`,`aw-fd-boost-fill`);A.appendChild(te),D.append(O,A),r.appendChild(D);let j=B(t,`p`,`aw-fd-status`);j.setAttribute(`role`,`status`),j.setAttribute(`aria-live`,`polite`),j.setAttribute(`aria-atomic`,`true`),r.appendChild(j);let M=e=>{e.code!==`Escape`&&(!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyF`)&&(e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyH`)&&e.stopPropagation()};r.addEventListener(`keydown`,M),(e.container??t.body??t.documentElement)?.appendChild(r);let N=!1,P=``,L=``;function R(e){N||e===P||(P=e,j.textContent=e)}function z(e){let t=o(e,360),n=Math.floor(t/45)*45;for(let e=0;e<m.length;e++){let r=m[e];if(!r)continue;let i=n+(e-3)*45,a=110+(o(i-t+180,360)-180)*2.1,s=a>=8&&a<=212;r.line.setAttribute(`x1`,a.toFixed(1)),r.line.setAttribute(`x2`,a.toFixed(1)),r.line.setAttribute(`opacity`,s?`1`:`0`),r.label.setAttribute(`x`,a.toFixed(1)),r.label.setAttribute(`opacity`,s?`1`:`0`),r.label.textContent=F(i)}}function H(e){if(N)return;let t=`${e.status}:${e.statusLabel}`;t!==L&&(L=t,s.dataset.status=e.status,s.textContent=e.statusLabel);for(let[t,n]of y)n.setAttribute(`aria-pressed`,t===e.profile?`true`:`false`);let n=l(e.pitchDeg,-38,38)*1.4,i=l(e.bankDeg,-45,45);g.setAttribute(`transform`,`rotate(${(-w(i)).toFixed(1)} 110 69) translate(0 ${w(n).toFixed(1)})`),z(e.headingDeg);let a=e.mach===null?`VAC`:`M ${e.mach.toFixed(2)}`;S.val.textContent=`${e.speedMps.toFixed(1)} m/s`,S.sub.textContent=`${e.speedKph.toFixed(0)} km/h · ${a}`,C.val.textContent=`${e.altAglM.toFixed(0)} m AGL`,C.sub.textContent=`${e.altMslM.toFixed(0)} m MSL · VSI ${I(e.verticalVelMps,1)} m/s`;let c=`${Math.round(o(e.headingDeg,360)).toString().padStart(3,`0`)}° ${F(e.headingDeg)}`;T.val.textContent=c,T.sub.textContent=`P ${I(e.pitchDeg,1)}° · R ${I(e.bankDeg,1)}°`,E.val.textContent=`${e.effectiveG.toFixed(3)} g`,E.sub.textContent=e.isCylinder&&e.cylinderAxisRadiusM!==null?`AXIS r ${e.cylinderAxisRadiusM.toFixed(0)} m · 2ωv ${e.coriolisTotalMps2.toFixed(3)} m/s²`:`Δg ${I(e.deltaCentrifugalG,4)} · 2ωv ${e.coriolisTotalMps2.toFixed(3)} m/s²`,k.textContent=e.boostActive?`${e.boostChargePct}% BOOST`:`${e.boostChargePct}%`,A.setAttribute(`aria-valuenow`,String(e.boostChargePct)),te.style.width=`${e.boostChargePct}%`,e.status===`stall`?R(`Low airspeed (${e.speedMps.toFixed(1)} m/s) in ${e.profileLabel} profile.`):e.status===`overspeed`?R(`Overspeed (${e.speedMps.toFixed(0)} m/s, ${e.effectiveG.toFixed(2)} g).`):e.status===`vacuum`?R(`Vacuum regime (${e.altMslM.toFixed(0)} m MSL, density ${e.airDensity.toFixed(3)}).`):e.status===`microgravity`?R(`Microgravity axis corridor (r = ${e.cylinderAxisRadiusM===null?`0 m`:`${e.cylinderAxisRadiusM.toFixed(0)} m`}, ${e.effectiveG.toFixed(2)} g).`):e.status===`boost`?R(`Boost active (${e.speedMps.toFixed(0)} m/s, capacitor ${e.boostChargePct}%).`):r.dataset.open===`true`&&R(`Flight telemetry deck open (Alt+Shift+F to hide).`)}function W(e){N||(r.hidden=!e,r.dataset.open=e?`true`:`false`,R(e?`Flight telemetry deck open (Alt+Shift+F to hide).`:`Flight telemetry deck hidden.`))}function G(){return!N&&r.dataset.open===`true`}function K(){if(!N){N=!0;try{r.removeEventListener(`keydown`,M),r.remove()}catch{}n()}}return{root:r,update:H,setVisible:W,isVisible:G,setStatus:R,destroy:K}}function G(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function K(e){if(!e)return!1;if(n(e))return!0;if(typeof e.querySelector==`function`)try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function ne(e,t=typeof document<`u`?document:void 0){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyF`||G(t)||K(t))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(s(t[e]))return!0}}catch{}return!!(s(e.target)||t&&s(t.activeElement))}var q={gen:`default`,name:`ring`,seed:1n,ringClass:`great`,radiusM:153e9,widthM:16e8,circumferenceM:961327352043,gravityG:1,spinMps:1225e3,rotationS:784757,star:{starClass:`yellow`,luminositySun:1,colorRGB:[1,.98,.94],angularRadiusRad:.0046},light:{kind:`orbital`,orbit:{tiltRad:.05,dayLengthS:86400,phase:0}},oceanFraction:.5,atmosphere:{density:1,tintRGB:[.55,.78,1],haze:.25},condition:`pristine`,rimWallHeightM:102e3};function J(e){try{return new URLSearchParams(e?.location?.search??``).get(`benchShot`)===`1`}catch{return!1}}function re(e,t={}){let n=t.doc??globalThis.document,r=t.win??globalThis.window,i=t.raf??(typeof r?.requestAnimationFrame==`function`?r.requestAnimationFrame.bind(r):void 0),a=t.cancelRaf??(typeof r?.cancelAnimationFrame==`function`?r.cancelAnimationFrame.bind(r):void 0),o=!1,s=e.spec??q,l=null,u;try{u=e.readCurrentView?.()??{pos:{ts0:0,s:0,u:0,h:12},look:[0,0],timeS:0,mode:`fly`}}catch{u={pos:{ts0:0,s:0,u:0,h:12},look:[0,0],timeS:0,mode:`fly`}}let d=null,f=null,p=null,m=1,h,g,_=()=>{try{return!!n?.hidden}catch{return!1}},v=W({doc:n,onSelectProfile(e){if(!o){p=e;try{c.event(`flight_deck.profile`,{profile:e})}catch{}b(0)}},onRequestClose(){o||C(!1)}});function y(){return p||(l?M(l.tier):u.mode===`fly`?`flycycle`:`walk`)}function b(t=0){if(o)return;let n=null;try{n=e.readLiveView?.()??null}catch{n=null}if(n)u={pos:n.pos,look:n.look,timeS:u.timeS,mode:u.mode};else try{let t=e.readCurrentView?.();t&&(u=t)}catch{}let r=y(),i=l?.boostActive??!1;!l&&t>0&&(m=N(m,i,t,r));let a=P({spec:s,pos:u.pos,prevPos:d,look:u.look,prevLook:f,dtS:t,profile:r,craft:l,boostCharge01:m,boosting:i});v.update(a),d=u.pos,f=u.look}function x(){if(o||!v.isVisible()||_()||!i||h!==void 0)return;let e=e=>{if(h=void 0,o||!v.isVisible()||_())return;let t=g!==void 0&&Number.isFinite(e)&&e>g?Math.min(.25,(e-g)/1e3):0;g=e,b(t),x()};try{h=i(e)}catch{h=void 0}}function S(){if(h!==void 0&&a)try{a(h)}catch{}h=void 0,g=void 0}function C(e){if(o)return;let t=e??!v.isVisible();v.setVisible(t);try{c.event(`flight_deck.toggle`,{visible:t})}catch{}t?(b(0),x()):S()}function w(e){o||(p=e,b(0))}let T=[];if(e.sim&&typeof e.sim.on==`function`)try{T.push(e.sim.on(`view`,e=>{!o&&e&&(u={pos:e.pos,look:e.look,timeS:e.timeS,mode:e.mode},v.isVisible()&&h===void 0&&b(0))})),T.push(e.sim.on(`craft`,e=>{o||(l=e,v.isVisible()&&h===void 0&&b(0))}))}catch{}if(typeof e.onRingChange==`function`)try{T.push(e.onRingChange(e=>{!o&&e?.spec&&(s=e.spec,d=null,f=null,v.isVisible()&&b(0))}))}catch{}let E=()=>{o||(_()?S():v.isVisible()&&(b(0),x()))};if(n&&typeof n.addEventListener==`function`)try{n.addEventListener(`visibilitychange`,E),T.push(()=>{n.removeEventListener(`visibilitychange`,E)})}catch{}let D=e=>{if(!o){if(e.code===`Escape`&&v.isVisible()){if(G(n)||K(n))return;C(!1)}else ne(e,n)||(e.preventDefault(),C())}};if(r&&typeof r.addEventListener==`function`)try{r.addEventListener(`keydown`,D),T.push(()=>{r.removeEventListener(`keydown`,D)})}catch{}(t.initialVisible??!J(r))&&(v.setVisible(!0),b(0),x());function O(){if(!o){for(o=!0,S();T.length>0;){let e=T.pop();try{e?.()}catch{}}try{v.destroy()}catch{}}}return{ui:v,toggle:C,setProfile:w,refresh:b,stop:O}}export{re as attachFlightDeck};