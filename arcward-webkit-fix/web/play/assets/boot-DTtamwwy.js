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
import{G as e,Hn as t,Kn as n,Qt as r,U as i,W as a,en as o,nt as s,qn as c,tn as l,un as u,w as d,x as f,y as p}from"./frame-yield-Ci6ZZjFz.js";import{J as m,Y as h}from"./src-BAAQ4ZW8.js";var g=`starship-hangar`,_=`Alt+Shift+;`,v=`arcward:starship-hangar`,y=340.3,b=Math.PI/180;function x(e,t=96){if(typeof e!=`string`)return``;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length>t?r.slice(0,t).trimEnd():r}function S(e){if(e?.ends!==`caps`)return 0;let t=typeof e.bands==`number`&&Number.isFinite(e.bands),n=typeof e.generator==`string`?e.generator.trim().toLowerCase():``,r=t?Math.floor(e.bands):n===`oneill-banded-v1`?6:1;if(r<2)return 0;let i=r%2==0?r/2:r;return Math.min(12,Math.max(1,i))}var ee=Object.freeze([{tier:`none`,label:`Foot`,shortLabel:`Foot`,role:`Surface survey & ground traversal`,speedBand:`0–12 m/s`,ceilingLabel:`Ground`,launchMode:`walk`},{tier:`suit`,label:`Wing-Suit`,shortLabel:`Suit`,role:`Thermal ridge soaring & cliff glide`,speedBand:`12–95 m/s`,ceilingLabel:`8 km`,launchMode:`fly`},{tier:`flycycle`,label:`Flycycle`,shortLabel:`Flycycle`,role:`Low-altitude canyon & coastal skimming`,speedBand:`30–320 m/s`,ceilingLabel:`24 km`,launchMode:`fly`},{tier:`ship`,label:`Starship`,shortLabel:`Starship`,role:`Supersonic atmospheric & orbital flight`,speedBand:`120–12 km/s`,ceilingLabel:`Orbital`,launchMode:`fly`}]);function C(e,t,n){return Number.isFinite(e)?e<t?t:Math.min(e,n):t}function w(e,t){return typeof e!=`number`||!Number.isFinite(e)?t:e===0?0:e}function T(e){return typeof e!=`number`||!Number.isFinite(e)?0:e>=3?3:e>=2?2:+(e>=1)}function E(e){for(let t of ee)if(t.tier===e)return t;return ee[0]}function D(e,t){return!Number.isFinite(t)||t<=.02?`vacuum`:!Number.isFinite(e)||e<.8?`subsonic`:e<1?`transonic`:e<5?`mach-cone`:`hypersonic`}function O(e){let n=e.craft??null,r=e.overdrive??null,i=w(e.spec?.atmosphere?.density,1),a=w(e.spec?.gravityG,1),o=r?.active&&t(r.tier)?r.tier:n&&t(n.tier)?n.tier:e.selectedTier,s=!!(r?.active||n?.mounted||o===`flycycle`||o===`ship`),c=Math.max(0,r?.active?w(r.speedMps,0):w(n?.speedMps,0)),l=w(n?n.altAglM:e.viewAltM,0),u=C(n?w(n.airDensity,i):i,0,4),d=u>.02?y*C(.86+.14*Math.min(u,1.5),.72,1.15):0,f=0;u>.02&&(r?.active&&Number.isFinite(r.machRatio)&&r.machRatio>=0?f=r.machRatio:d>0&&(f=c/d));let p=D(f,u),m=u>.02&&(f>=.92||(r?.shockPulse??0)>.05),h=!!(r?.boostEffective||n?.boostActive),g=0;r?.active?g=T(r.overdriveTier):h&&(g=f>=1.5?3:f>=.9?2:1);let _=C(r?.active?w(r.energy,1):w(n?.energy,1),0,1),v=C(r?.active?w(r.heat,0):h?.35:0,0,1),b=!!(r?.active&&r.overheated),x=C(r?.active?w(r.gLoad,a):n?w(n.effectiveG,a):a,0,25),S=r?.active?`live-overdrive`:n?`live-craft`:`sim-view`;return{tier:o,mounted:s,speedMps:c,soundSpeedMps:d,machNumber:f,machRegime:p,machConeActive:m,overdriveTier:g,boostActive:h,energy:_,heat:v,overheated:b,effectiveG:x,altAglM:l,airDensity:u,source:S}}function te(e){let t=Math.max(0,w(e,0));return t>=1e3?`${(t/1e3).toFixed(2)} km/s`:`${Math.round(t)} m/s`}function k(e,t){if(t===`vacuum`)return`Vacuum`;let n=Math.max(0,w(e,0)),r=t===`hypersonic`?`Hyper`:t===`mach-cone`?`Cone`:t===`transonic`?`Trans`:`Sub`;return`M ${n.toFixed(2)} · ${r}`}function A(e){return e.overheated?`Thermal Vent`:e.overdriveTier>0?`Overdrive T${e.overdriveTier}`:e.boostActive?`Boost Active`:`Ready ${Math.round(e.energy*100)}%`}function j(e){let t=w(e,0);return Math.abs(t)>=1e4?`${(t/1e3).toFixed(1)} km`:Math.abs(t)>=1e3?`${(t/1e3).toFixed(2)} km`:`${Math.round(t)} m`}var M=[{id:`orbital-gate-zenith`,title:`Zenith Orbital Jump Gate`,category:`orbital-gate`,subtitle:`High-altitude orbital transfer corridor aligned along the spinward arc`,sFrac:.08,uFrac:0,openAltM:6400,cylAltFrac:.68,headingDeg:0,pitchDeg:-14,recommendedTier:`ship`},{id:`orbital-gate-antipode`,title:`Antipode Starport Approach`,category:`orbital-gate`,subtitle:`Long-range starship descent beacon on the opposite ring meridian`,sFrac:.52,uFrac:-.18,openAltM:3800,cylAltFrac:.56,headingDeg:18,pitchDeg:-12,recommendedTier:`ship`},{id:`shade-square-terminator`,title:`Shade-Square Eclipse Horizon`,category:`shade-square`,subtitle:`Twilight terminator corridor swept by the inner shade-square ring`,sFrac:.25,uFrac:.06,openAltM:1900,cylAltFrac:.44,headingDeg:352,pitchDeg:-8,recommendedTier:`ship`},{id:`shade-square-dawn`,title:`Dawn-Edge Penumbra Corridor`,category:`shade-square`,subtitle:`Low-sun scatter lane ideal for Mach-cone ridge runs`,sFrac:.74,uFrac:.14,openAltM:1100,cylAltFrac:.34,headingDeg:12,pitchDeg:-6,recommendedTier:`flycycle`},{id:`rim-spire-spinward`,title:`Spinward Rim Spire Overlook`,category:`rim-spire`,subtitle:`Soaring spire along the northern containment rim wall`,sFrac:.36,uFrac:.82,openAltM:1450,cylAltFrac:.26,headingDeg:195,pitchDeg:-10,recommendedTier:`suit`},{id:`rim-spire-antispin`,title:`Southern Rim Wall Cascade`,category:`rim-spire`,subtitle:`Shear thermal corridor hugging the southern rim escarpment`,sFrac:.86,uFrac:-.82,openAltM:920,cylAltFrac:.22,headingDeg:15,pitchDeg:-8,recommendedTier:`flycycle`}];function N(e,t){let r=w(e?.circumferenceM,1048576),i=n(t*r,r),a=S(e);if(a<=0)return i;let o=a*2,s=r/o,c=n(Math.floor(i/s),o);if(c%2==0)return i;let l=n(c-1,o);return n((l+.5)*s,r)}function P(e){let t=new Set,n=[];for(let r of e??[])typeof r==`string`&&r.length>0&&!t.has(r)&&(t.add(r),n.push(r));return t.has(`starship-hangar`)||n.push(g),n}function F(e,t,n){let i=w(e?.circumferenceM,1048576),a=w(e?.widthM,32e3)*.5,u=w(e?.radiusM,i/(Math.PI*2)),d=e?.ends===`caps`,f=x(t?.ring)||x(e?.name)||`arcward-prime`,p=P(n??t?.flags);return M.map(n=>{let m=N(e,n.sFrac),h=C(n.uFrac*a*.92,-a*.9,a*.9),g=d?Math.round(C(u*n.cylAltFrac,120,Math.max(180,u*.72))):n.openAltM,_=c(m,i,h,g),v=null;if(e)try{v=s(e,_)}catch{v=null}let y={ring:f,shared:!1,...v?{sector:v.sector,x:v.x,y:v.y}:{},alt:g,look:[n.headingDeg,n.pitchDeg],...t?.gen===void 0?{}:{gen:t.gen},overrides:t?.overrides??{},flags:p},b=r(l(y)),x=r(o(y));return{id:n.id,title:n.title,category:n.category,subtitle:n.subtitle,altitudeM:g,headingDeg:n.headingDeg,pitchDeg:n.pitchDeg,recommendedTier:n.recommendedTier,pos:_,untouchedUrl:b,sharedUrl:x}})}function I(e){return[e.headingDeg*b,e.pitchDeg*b]}function L(e,t,n){let r=n.trim().toLowerCase();return e.filter(e=>t!==`all`&&e.category!==t?!1:!r||e.title.toLowerCase().includes(r)||e.subtitle.toLowerCase().includes(r)||e.category.toLowerCase().includes(r))}function ne(e){switch(e){case`orbital-gate`:return`Orbital Gate`;case`shade-square`:return`Shade Square`;case`rim-spire`:return`Rim Spire`}}function R(e){if(!e||typeof e!=`object`)return!1;try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}return i(e)}function z(e,t){if(!e||typeof e!=`object`)return!1;let n=e;if(typeof n.querySelectorAll==`function`)try{let e=Array.from(n.querySelectorAll(`dialog[open]`));for(let n of e)if(n!==t)return!0;let r=Array.from(n.querySelectorAll(`[aria-modal="true"]:not([hidden])`));for(let e of r)if(e!==t)return!0;return!1}catch{}if(typeof e.querySelector==`function`){try{let n=e.querySelector(`dialog[open]`);if(n&&n!==t)return!0}catch{}try{let n=e.querySelector(`[aria-modal="true"]:not([hidden])`);if(n&&n!==t)return!0}catch{}}return!1}function B(e,t,n){return!(!e||typeof e!=`object`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Semicolon`||a(e,t)||R(t)||z(t,n))}var V=`aw-starship-hangar-style`,H=500,U=new WeakMap,W=`
.aw-hangar-host {
  position: fixed;
  left: 14px;
  top: 204px;
  z-index: 26;
  width: min(264px, calc(100vw - 28px));
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px solid rgba(180, 224, 255, 0.36);
  background: rgba(10, 16, 24, 0.92);
  color: #edf6ff;
  padding: 8px 10px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.44);
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 12px;
  line-height: 1.35;
}
body:has(.aw-sky-patrol-hud:not([hidden])) .aw-hangar-host {
  top: 224px;
  --aw-hangar-sky-off: 20px;
}
body:has(.aw-p-controls-hint:not([hidden])) .aw-hangar-host {
  --aw-hangar-controls-off: 108px;
}
body:has(.aw-p-ring-picker:not([hidden]) [data-tour="bar"]:not([hidden])) .aw-hangar-host {
  --aw-hangar-tour-off: 120px;
}
body:has(.aw-p-ring-picker:not([hidden]) [data-orrery="panel"]:not([hidden])) .aw-hangar-host {
  --aw-hangar-orrery-off: 118px;
}
body:has(.aw-p-ring-picker:not([hidden]) > .aw-body:not([hidden])) .aw-hangar-host {
  top: min(
    calc(
      236px + var(--aw-hangar-controls-off, 0px) + var(--aw-hangar-tour-off, 0px) +
        var(--aw-hangar-orrery-off, 0px) + var(--aw-hangar-sky-off, 0px)
    ),
    calc(100dvh - 72px)
  );
}
.aw-hangar-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.aw-hangar-card-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #edf6ff;
}
.aw-hangar-card-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.aw-hangar-card-body {
  margin-top: 7px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-hangar-card-body[hidden] {
  display: none;
}
.aw-hangar-card-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.aw-hangar-metric {
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.22);
  background: #121c2a;
  padding: 4px 7px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.aw-hangar-metric-k {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #9fd0ff;
}
.aw-hangar-metric-v {
  font-size: 12px;
  font-weight: 700;
  color: #edf6ff;
  font-variant-numeric: tabular-nums;
}
.aw-hangar-badge-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.aw-hangar-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.aw-hangar-badge--active {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
}
.aw-hangar-badge--warn {
  border-color: #f5c96b;
  background: #f5c96b;
  color: #071620;
}
.aw-hangar-btn {
  appearance: none;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  padding: 4px 8px;
  min-height: 28px;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.aw-hangar-btn:hover {
  background: #253852;
  border-color: rgba(186, 230, 253, 0.65);
}
.aw-hangar-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-hangar-btn-primary {
  appearance: none;
  border-radius: 8px;
  border: 1px solid #38bdf8;
  background: #075985;
  color: #f8fafc;
  padding: 4px 10px;
  min-height: 28px;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.aw-hangar-btn-primary:hover {
  background: #0369a1;
  border-color: #7dd3fc;
}
.aw-hangar-btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
dialog.aw-hangar-dialog {
  box-sizing: border-box;
  width: min(560px, calc(100vw - 24px));
  max-height: calc(100dvh - 36px);
  padding: 0;
  border-radius: 14px;
  border: 1px solid rgba(180, 224, 255, 0.38);
  background: #0a1018;
  color: #edf6ff;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.68);
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 12px;
  line-height: 1.4;
  overflow: hidden;
}
dialog.aw-hangar-dialog::backdrop {
  background: rgba(4, 8, 14, 0.68);
}
.aw-hangar-dialog-inner {
  box-sizing: border-box;
  padding: 14px 16px;
  max-height: calc(100dvh - 38px);
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.aw-hangar-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.aw-hangar-dialog-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #edf6ff;
  overflow-wrap: anywhere;
}
.aw-hangar-dialog-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: #c4dcf2;
  overflow-wrap: anywhere;
}
.aw-hangar-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.aw-hangar-section-title {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #9fd0ff;
}
.aw-hangar-craft-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
dialog.aw-hangar-dialog button.aw-hangar-craft-btn {
  appearance: none;
  text-align: left;
  border-radius: 10px;
  border: 1px solid rgba(180, 224, 255, 0.3);
  background: #121c2a;
  color: #edf6ff;
  padding: 8px 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: inherit;
}
dialog.aw-hangar-dialog button.aw-hangar-craft-btn:hover {
  background: #1b2b40;
  border-color: rgba(186, 230, 253, 0.65);
}
dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"] {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"]:hover {
  background: #0369a1;
}
.aw-hangar-craft-name {
  font-size: 12px;
  font-weight: 700;
}
.aw-hangar-craft-meta {
  font-size: 11px;
  color: #c4dcf2;
}
dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"] .aw-hangar-craft-meta {
  color: #f0f9ff;
}
.aw-hangar-telemetry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.aw-hangar-cap-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.aw-hangar-cap-track {
  flex: 1 1 auto;
  height: 8px;
  border-radius: 999px;
  background: #182436;
  border: 1px solid rgba(180, 224, 255, 0.28);
  overflow: hidden;
}
.aw-hangar-cap-fill {
  height: 100%;
  background: #7be0c3;
  transition: width 120ms linear;
}
.aw-hangar-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
dialog.aw-hangar-dialog button.aw-hangar-filter-btn {
  appearance: none;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  padding: 4px 10px;
  min-height: 28px;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
dialog.aw-hangar-dialog button.aw-hangar-filter-btn:hover {
  background: #253852;
}
dialog.aw-hangar-dialog button.aw-hangar-filter-btn[aria-pressed="true"] {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
dialog.aw-hangar-dialog button.aw-hangar-filter-btn[aria-pressed="true"]:hover {
  background: #0369a1;
}
dialog.aw-hangar-dialog input.aw-hangar-search {
  flex: 1 1 140px;
  min-width: 120px;
  min-height: 28px;
  padding: 4px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.38);
  background: #121c2a;
  color: #edf6ff;
  font: inherit;
  font-size: 12px;
}
dialog.aw-hangar-dialog input.aw-hangar-search::placeholder {
  color: #9fb8d4;
}
.aw-hangar-bm-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.aw-hangar-bm-item {
  border-radius: 10px;
  border: 1px solid rgba(180, 224, 255, 0.22);
  background: #121c2a;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-hangar-bm-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.aw-hangar-bm-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: #edf6ff;
  overflow-wrap: anywhere;
}
.aw-hangar-bm-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: #c4dcf2;
  overflow-wrap: anywhere;
}
.aw-hangar-bm-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.aw-hangar-empty {
  margin: 0;
  padding: 10px;
  border-radius: 8px;
  border: 1px dashed rgba(180, 224, 255, 0.28);
  background: #121c2a;
  color: #c4dcf2;
  text-align: center;
  font-size: 11px;
}
.aw-hangar-status {
  margin: 0;
  min-height: 16px;
  font-size: 11px;
  color: #c4dcf2;
  overflow-wrap: anywhere;
}
.aw-hangar-btn:focus-visible,
.aw-hangar-btn-primary:focus-visible,
dialog.aw-hangar-dialog button.aw-hangar-craft-btn:focus-visible,
dialog.aw-hangar-dialog button.aw-hangar-filter-btn:focus-visible,
dialog.aw-hangar-dialog input.aw-hangar-search:focus-visible {
  outline: 2px solid #7dd3fc;
  outline-offset: 2px;
}
@media (max-width: 600px), (max-height: 560px) {
  dialog.aw-hangar-dialog {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    max-height: calc(100dvh - 140px);
  }
  .aw-hangar-dialog-inner {
    padding: 12px;
    max-height: calc(100dvh - 142px);
  }
  .aw-hangar-dialog-head {
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .aw-hangar-craft-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .aw-hangar-telemetry-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .aw-hangar-btn,
  .aw-hangar-btn-primary,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn,
  dialog.aw-hangar-dialog input.aw-hangar-search {
    min-height: 36px;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden])), body:has(.aw-toast.aw-show)) dialog.aw-hangar-dialog {
  max-height: min(76dvh, calc(100dvh - 168px));
}
:where(body:has(.aw-p-audio-captions:not([hidden])), body:has(.aw-toast.aw-show)) .aw-hangar-dialog-inner {
  max-height: min(76dvh, calc(100dvh - 170px));
}
@media (forced-colors: active) {
  .aw-hangar-host,
  dialog.aw-hangar-dialog,
  .aw-hangar-metric,
  .aw-hangar-bm-item,
  .aw-hangar-empty,
  .aw-hangar-cap-track,
  .aw-hangar-badge {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-hangar-card-title,
  .aw-hangar-dialog-title,
  .aw-hangar-dialog-sub,
  .aw-hangar-section-title,
  .aw-hangar-metric-k,
  .aw-hangar-metric-v,
  .aw-hangar-craft-meta,
  .aw-hangar-bm-title,
  .aw-hangar-bm-sub,
  .aw-hangar-status {
    color: CanvasText;
  }
  .aw-hangar-cap-fill {
    background: Highlight;
  }
  dialog.aw-hangar-dialog input.aw-hangar-search,
  dialog.aw-hangar-dialog input.aw-hangar-search:hover,
  dialog.aw-hangar-dialog input.aw-hangar-search:focus-visible {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid ButtonText;
  }
  dialog.aw-hangar-dialog input.aw-hangar-search::placeholder {
    color: GrayText;
  }
  .aw-hangar-btn,
  .aw-hangar-btn:hover,
  .aw-hangar-btn:focus-visible,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn:hover,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn:focus-visible,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn:hover,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn:focus-visible {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-hangar-btn-primary,
  .aw-hangar-btn-primary:hover,
  .aw-hangar-btn-primary:focus-visible,
  .aw-hangar-badge--active,
  .aw-hangar-badge--warn,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"],
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"]:hover,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"]:focus-visible,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn[aria-pressed="true"],
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn[aria-pressed="true"]:hover,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn[aria-pressed="true"]:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border: 1px solid Highlight;
  }
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn[aria-pressed="true"] .aw-hangar-craft-meta {
    color: HighlightText;
  }
  .aw-hangar-btn:disabled,
  .aw-hangar-btn[disabled],
  .aw-hangar-btn-primary:disabled,
  .aw-hangar-btn-primary[disabled] {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-hangar-btn:focus-visible,
  .aw-hangar-btn-primary:focus-visible,
  dialog.aw-hangar-dialog button.aw-hangar-craft-btn:focus-visible,
  dialog.aw-hangar-dialog button.aw-hangar-filter-btn:focus-visible,
  dialog.aw-hangar-dialog input.aw-hangar-search:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-hangar-cap-fill {
    transition: none;
  }
}
html.aw-clean .aw-hangar-host,
body.aw-clean .aw-hangar-host,
.aw-clean .aw-hangar-host,
body:has(.aw-ui.aw-clean) .aw-hangar-host,
html.aw-clean dialog.aw-hangar-dialog,
body.aw-clean dialog.aw-hangar-dialog,
.aw-clean dialog.aw-hangar-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-hangar-dialog {
  display: none;
}
`;function re(e){let t=U.get(e)??0;if(U.set(e,t+1),t===0&&!e.getElementById(V)){let t=e.createElement(`style`);t.id=V,t.textContent=W,(e.head??e.documentElement)?.appendChild(t)}let n=!1;return()=>{if(n)return;n=!0;let t=U.get(e)??0;t<=1?(U.delete(e),e.getElementById(V)?.remove()):U.set(e,t-1)}}function G(e,t){return{get activeElement(){return e.activeElement},get documentElement(){return e.documentElement},querySelector(n){if(n===`dialog[open]`){if(typeof e.querySelectorAll==`function`)try{let n=Array.from(e.querySelectorAll(`dialog[open]`));if(n.length===0)return null;let r=n[n.length-1];return r&&r!==t?r:null}catch{}let r=typeof e.querySelector==`function`?e.querySelector(n):null;return r&&r!==t?r:null}if(n.includes(`aria-modal`)&&typeof e.querySelectorAll==`function`)try{let r=Array.from(e.querySelectorAll(n));for(let e of r)if(e!==t)return e;return null}catch{}if(typeof e.querySelector!=`function`)return null;let r=e.querySelector(n);return n.includes(`aria-modal`)&&r===t?null:r}}}function K(e,t,n){if(e&&n&&!R(e)&&!(typeof n.focus!=`function`||n.disabled)&&!(`isConnected`in n&&n.isConnected===!1)&&!(typeof n.closest==`function`&&n.closest(`[hidden], [inert], .aw-clean`))){if(t&&typeof t.getComputedStyle==`function`)try{let e=t.getComputedStyle(n);if(e.display===`none`||e.visibility===`hidden`)return}catch{}try{n.focus()}catch{}}}async function q(e){typeof navigator<`u`&&typeof navigator.clipboard?.writeText==`function`&&await navigator.clipboard.writeText(e)}var ie=[{id:`all`,label:`All`},{id:`orbital-gate`,label:`Orbital Gates`},{id:`shade-square`,label:`Shade Squares`},{id:`rim-spire`,label:`Rim Spires`}];function J(n,r={}){let i=r.doc??(typeof document<`u`?document:void 0),a=r.win??(typeof window<`u`?window:void 0),o=r.copyText??q,s=!1,c=!!r.initialOpen,l=r.initialCollapsed!==!1,g=n.spec,y=f(n)??null,b=null,x=y&&t(y.tier)?y.tier:`ship`,S=`all`,C=``,w=null,T=F(g,n.address,n.flags),D=()=>{try{let e=n.readCurrentView?.()?.pos?.h??n.readLiveView?.()?.pos?.h;return typeof e==`number`&&Number.isFinite(e)?e:0}catch{return 0}},M=O({selectedTier:x,craft:y,overdrive:b,viewAltM:D(),spec:g}),N=null,P=null,z=()=>{if(!a||typeof a.dispatchEvent!=`function`||typeof CustomEvent!=`function`)return;let e={open:c,collapsed:l,selectedTier:x,lastBookmarkId:w};try{a.dispatchEvent(new CustomEvent(v,{detail:e}))}catch{}},V=e=>{P&&(P.statusLine.textContent=e)},U=()=>{if(!P||!i)return;let e=L(T,S,C);P.bookmarkList.replaceChildren(),P.emptyMessage.hidden=e.length>0;for(let t of e){let e=i.createElement(`li`);e.className=`aw-hangar-bm-item`,e.dataset.bookmarkId=t.id;let n=i.createElement(`div`);n.className=`aw-hangar-bm-top`;let r=i.createElement(`div`),a=i.createElement(`p`);a.className=`aw-hangar-bm-title`,a.textContent=t.title;let o=i.createElement(`p`);o.className=`aw-hangar-bm-sub`,o.textContent=`${t.subtitle} · Alt ${j(t.altitudeM)}`,r.appendChild(a),r.appendChild(o);let s=i.createElement(`span`);s.className=`aw-hangar-badge`,s.textContent=ne(t.category),n.appendChild(r),n.appendChild(s),e.appendChild(n);let c=i.createElement(`div`);c.className=`aw-hangar-bm-actions`;let l=i.createElement(`button`);l.type=`button`,l.className=`aw-hangar-btn-primary`,l.dataset.action=`jump`,l.dataset.bookmarkId=t.id,l.textContent=`Jump (${E(t.recommendedTier).shortLabel})`;let u=i.createElement(`button`);u.type=`button`,u.className=`aw-hangar-btn`,u.dataset.action=`copy-r`,u.dataset.bookmarkId=t.id,u.textContent=`Copy /r/`;let d=i.createElement(`button`);d.type=`button`,d.className=`aw-hangar-btn`,d.dataset.action=`copy-w`,d.dataset.bookmarkId=t.id,d.textContent=`Copy /w/`,c.appendChild(l),c.appendChild(u),c.appendChild(d),e.appendChild(c),P.bookmarkList.appendChild(e)}},W=()=>{if(!P)return;P.cardBody.hidden=l,P.collapseBtn.setAttribute(`aria-expanded`,String(!l)),P.collapseBtn.textContent=l?`Expand`:`Collapse`,P.openBtn.setAttribute(`aria-expanded`,String(c));let e=E(x);P.cardCraftValue.textContent=e.label,P.cardMachValue.textContent=k(M.machNumber,M.machRegime),P.cardMachBadge.textContent=M.machConeActive?`Mach Cone Active`:M.machRegime===`vacuum`?`Vacuum Flight`:`Subsonic Hull`,P.cardMachBadge.className=M.machConeActive?`aw-hangar-badge aw-hangar-badge--active`:`aw-hangar-badge`,P.cardOverdriveBadge.textContent=A(M),P.cardOverdriveBadge.className=M.overheated?`aw-hangar-badge aw-hangar-badge--warn`:M.overdriveTier>0||M.boostActive?`aw-hangar-badge aw-hangar-badge--active`:`aw-hangar-badge`;for(let[e,t]of P.craftButtons)t.setAttribute(`aria-pressed`,String(e===x));for(let[e,t]of P.filterButtons)t.setAttribute(`aria-pressed`,String(e===S));P.dlgSpeedValue.textContent=te(M.speedMps),P.dlgMachValue.textContent=k(M.machNumber,M.machRegime),P.dlgOverdriveValue.textContent=A(M),P.dlgAltValue.textContent=j(M.altAglM),P.dlgGLoadValue.textContent=`${M.effectiveG.toFixed(2)} g`,P.dlgHeatValue.textContent=`${Math.round(M.heat*100)}%`;let t=Math.round(M.energy*100);P.capBar.setAttribute(`aria-valuenow`,String(t)),P.capFill.style.width=`${t}%`,P.capText.textContent=`${t}%`},J=()=>{let e=D();return M=O({selectedTier:x,craft:y,overdrive:b,viewAltM:e,spec:g}),W(),M},ae=e=>{if(s)return;let t=!!e;l!==t&&(l=t,W(),z())},Y=e=>{if(s)return;let t=!!e;if(c===t)W();else{if(c=t,P){if(c){if(typeof n.exitPointerLock==`function`)try{n.exitPointerLock()}catch{}if(!P.dialog.open){if(typeof P.dialog.showModal==`function`)try{P.dialog.showModal()}catch{P.dialog.setAttribute(`open`,``)}else P.dialog.setAttribute(`open`,``)}}else P.dialog.open&&(typeof P.dialog.close==`function`?P.dialog.close():P.dialog.removeAttribute(`open`)),K(i,a,P.openBtn)}W(),z()}},oe=e=>{if(s||!t(e))return;x=e;let r=E(e),i=p(n);if(typeof i.setCraftTier==`function`)try{i.setCraftTier(e)}catch{}if(typeof n.sim?.send==`function`)try{n.sim.send({v:1,type:`setMode`,mode:r.launchMode}),n.sim.send({v:1,type:`setCraftTier`,tier:e})}catch{}J(),V(`Active craft set to ${r.label} (${r.speedBand}).`),z();try{u.event(`starship-hangar.select-craft`,{tier:e})}catch{}},se=e=>{s||(S=e,W(),U())},X=e=>{s||(C=e,P&&P.searchInput.value!==e&&(P.searchInput.value=e),U())},Z=e=>{if(s)return!1;let t=T.find(t=>t.id===e);if(!t)return!1;w=t.id,x=t.recommendedTier;let r=p(n);if(typeof r.setCraftTier==`function`)try{r.setCraftTier(t.recommendedTier)}catch{}if(typeof n.sim?.send==`function`)try{n.sim.send({v:1,type:`setMode`,mode:`fly`}),n.sim.send({v:1,type:`setCraftTier`,tier:t.recommendedTier}),n.sim.send({v:1,type:`teleport`,pos:t.pos,look:I(t)})}catch{}J(),V(`Jumped to ${t.title} (${j(t.altitudeM)}).`),z();try{u.event(`starship-hangar.jump`,{bookmarkId:t.id,category:t.category})}catch{}return!0},Q=async(e,t)=>{if(s)return null;let n=T.find(t=>t.id===e);if(!n)return null;let r=t===`shared`?n.sharedUrl:n.untouchedUrl;try{if(await o(r),s)return null;V(`Copied ${t===`shared`?`/w/`:`/r/`} link for ${n.title}.`)}catch{if(s)return null;V(`Ready ${t===`shared`?`/w/`:`/r/`} link: ${r}`)}return r},ce=()=>{s||!c||P?.dialog.open||(c=!1,W(),K(i,a,P?.openBtn??null),z())},le=e=>{if(!P||e.target!==P.dialog||e.clientX===0&&e.clientY===0)return;let t=P.dialog.getBoundingClientRect();(e.clientX<t.left||e.clientX>t.right||e.clientY<t.top||e.clientY>t.bottom)&&Y(!1)},ue=e=>{let t=e.target?.closest?.(`button[data-action]`);if(!t)return;let n=t.dataset.action,r=t.dataset.bookmarkId;r&&(n===`jump`?Z(r):n===`copy-r`?Q(r,`untouched`):n===`copy-w`&&Q(r,`shared`))},de=t=>{if(!s&&i){if(c&&!R(i)){let n=G(i,P?.dialog??null);if(e(t,n)){t.preventDefault(),t.stopPropagation(),Y(!1);return}}B(t,i,P?.dialog??null)&&(t.preventDefault(),t.stopPropagation(),Y(!c))}},fe=e=>{if(s)return;let n=e.detail;if(!n||typeof n!=`object`||Array.isArray(n))return;let r=n;if(!Object.hasOwn(r,`active`))return;b=n;let i=Object.hasOwn(r,`tier`)?r.tier:void 0;r.active===!0&&t(i)&&(x=i),J()};if(P=(()=>{if(!i?.body)return null;N=re(i);let e=i.createElement(`section`);e.className=`aw-hangar-host`,e.setAttribute(`aria-label`,`Starship Hangar & Orbital Flight Deck`);let t=i.createElement(`div`);t.className=`aw-hangar-card-head`;let n=i.createElement(`h2`);n.className=`aw-hangar-card-title`,n.textContent=`Starship Hangar`;let r=i.createElement(`div`);r.className=`aw-hangar-card-actions`;let a=i.createElement(`button`);a.type=`button`,a.className=`aw-hangar-btn`,a.addEventListener(`click`,()=>ae(!l));let o=i.createElement(`button`);o.type=`button`,o.className=`aw-hangar-btn-primary`,o.textContent=`Deck (${_})`,o.setAttribute(`aria-haspopup`,`dialog`),o.addEventListener(`click`,()=>Y(!c)),r.appendChild(a),r.appendChild(o),t.appendChild(n),t.appendChild(r),e.appendChild(t);let s=i.createElement(`div`);s.className=`aw-hangar-card-body`;let u=i.createElement(`div`);u.className=`aw-hangar-card-metrics`;let d=e=>{let t=i.createElement(`div`);t.className=`aw-hangar-metric`;let n=i.createElement(`span`);n.className=`aw-hangar-metric-k`,n.textContent=e;let r=i.createElement(`span`);return r.className=`aw-hangar-metric-v`,t.appendChild(n),t.appendChild(r),{box:t,value:r}},f=d(`Craft`),p=d(`Mach`);u.appendChild(f.box),u.appendChild(p.box),s.appendChild(u);let m=i.createElement(`div`);m.className=`aw-hangar-badge-row`;let h=i.createElement(`span`);h.className=`aw-hangar-badge`;let g=i.createElement(`span`);g.className=`aw-hangar-badge`,m.appendChild(h),m.appendChild(g),s.appendChild(m),e.appendChild(s),i.body.appendChild(e);let v=i.createElement(`dialog`);v.className=`aw-hangar-dialog`,v.setAttribute(`aria-labelledby`,`aw-hangar-dialog-title`);let y=i.createElement(`div`);y.className=`aw-hangar-dialog-inner`;let b=i.createElement(`div`);b.className=`aw-hangar-dialog-head`;let x=i.createElement(`div`),S=i.createElement(`h2`);S.id=`aw-hangar-dialog-title`,S.className=`aw-hangar-dialog-title`,S.textContent=`Arcward Starship Hangar & Orbital Flight Deck`;let w=i.createElement(`p`);w.className=`aw-hangar-dialog-sub`,w.textContent=`Switch craft tiers, monitor Mach-cone & overdrive status, or jump to orbital coordinates (${_}).`,x.appendChild(S),x.appendChild(w);let T=i.createElement(`button`);T.type=`button`,T.className=`aw-hangar-btn`,T.textContent=`Close`,T.addEventListener(`click`,()=>Y(!1)),b.appendChild(x),b.appendChild(T),y.appendChild(b);let E=i.createElement(`section`);E.className=`aw-hangar-section`;let D=i.createElement(`h3`);D.className=`aw-hangar-section-title`,D.textContent=`Craft Selector`;let O=i.createElement(`div`);O.className=`aw-hangar-craft-grid`,O.setAttribute(`role`,`group`),O.setAttribute(`aria-label`,`Craft tier selector`);let te=new Map;for(let e of ee){let t=i.createElement(`button`);t.type=`button`,t.className=`aw-hangar-craft-btn`,t.dataset.craftTier=e.tier,t.setAttribute(`aria-pressed`,`false`);let n=i.createElement(`span`);n.className=`aw-hangar-craft-name`,n.textContent=`${e.label} · ${e.speedBand}`;let r=i.createElement(`span`);r.className=`aw-hangar-craft-meta`,r.textContent=`${e.role} (${e.ceilingLabel})`,t.appendChild(n),t.appendChild(r),t.addEventListener(`click`,()=>oe(e.tier)),O.appendChild(t),te.set(e.tier,t)}E.appendChild(D),E.appendChild(O),y.appendChild(E);let k=i.createElement(`section`);k.className=`aw-hangar-section`;let A=i.createElement(`h3`);A.className=`aw-hangar-section-title`,A.textContent=`Mach-Cone & Boost Overdrive Telemetry`;let j=i.createElement(`div`);j.className=`aw-hangar-telemetry-grid`;let M=d(`Speed`),P=d(`Mach Cone`),F=d(`Overdrive`),I=d(`Altitude`),L=d(`Load`),ne=d(`Thermal`);j.appendChild(M.box),j.appendChild(P.box),j.appendChild(F.box),j.appendChild(I.box),j.appendChild(L.box),j.appendChild(ne.box);let R=i.createElement(`div`);R.className=`aw-hangar-cap-row`;let z=i.createElement(`span`);z.className=`aw-hangar-metric-k`,z.textContent=`Boost Capacitor`;let B=i.createElement(`div`);B.className=`aw-hangar-cap-track`,B.setAttribute(`role`,`progressbar`),B.setAttribute(`aria-label`,`Boost capacitor charge`),B.setAttribute(`aria-valuemin`,`0`),B.setAttribute(`aria-valuemax`,`100`);let V=i.createElement(`div`);V.className=`aw-hangar-cap-fill`,B.appendChild(V);let H=i.createElement(`span`);H.className=`aw-hangar-metric-v`,R.appendChild(z),R.appendChild(B),R.appendChild(H),k.appendChild(A),k.appendChild(j),k.appendChild(R),y.appendChild(k);let W=i.createElement(`section`);W.className=`aw-hangar-section`;let G=i.createElement(`h3`);G.className=`aw-hangar-section-title`,G.textContent=`Orbital & Scenic Jump Bookmarks`;let K=i.createElement(`div`);K.className=`aw-hangar-filter-bar`;let q=new Map;for(let e of ie){let t=i.createElement(`button`);t.type=`button`,t.className=`aw-hangar-filter-btn`,t.dataset.filter=e.id,t.textContent=e.label,t.setAttribute(`aria-pressed`,`false`),t.addEventListener(`click`,()=>se(e.id)),K.appendChild(t),q.set(e.id,t)}let J=i.createElement(`input`);J.type=`search`,J.className=`aw-hangar-search`,J.placeholder=`Filter orbital gates, shade squares, rim spires…`,J.setAttribute(`aria-label`,`Filter scenic orbital bookmarks`),J.addEventListener(`input`,()=>{C=J.value,U()}),K.appendChild(J);let X=i.createElement(`ul`);X.className=`aw-hangar-bm-list`,X.addEventListener(`click`,ue);let Z=i.createElement(`p`);Z.className=`aw-hangar-empty`,Z.textContent=`No matching orbital bookmarks.`,Z.hidden=!0,W.appendChild(G),W.appendChild(K),W.appendChild(X),W.appendChild(Z),y.appendChild(W);let Q=i.createElement(`p`);return Q.className=`aw-hangar-status`,Q.setAttribute(`role`,`status`),Q.setAttribute(`aria-live`,`polite`),y.appendChild(Q),v.appendChild(y),v.addEventListener(`close`,ce),v.addEventListener(`click`,le),i.body.appendChild(v),{host:e,collapseBtn:a,openBtn:o,cardBody:s,cardCraftValue:f.value,cardMachValue:p.value,cardMachBadge:h,cardOverdriveBadge:g,dialog:v,closeBtn:T,craftButtons:te,dlgSpeedValue:M.value,dlgMachValue:P.value,dlgOverdriveValue:F.value,dlgAltValue:I.value,dlgGLoadValue:L.value,dlgHeatValue:ne.value,capBar:B,capFill:V,capText:H,filterButtons:q,searchInput:J,bookmarkList:X,emptyMessage:Z,statusLine:Q}})(),W(),U(),c&&P){if(typeof P.dialog.showModal==`function`)try{P.dialog.showModal()}catch{P.dialog.setAttribute(`open`,``)}else P.dialog.setAttribute(`open`,``)}let pe=d(n,e=>{s||(y=e,t(e.tier)&&(x=e.tier),J())}),me=typeof n.onRingChange==`function`?n.onRingChange(e=>{s||(g=e.spec,T=F(g,e.address,n.flags),U(),J())}):null;if(a&&typeof a.addEventListener==`function`&&(a.addEventListener(`keydown`,de,!0),a.addEventListener(m,fe),typeof a.dispatchEvent==`function`&&typeof CustomEvent==`function`))try{a.dispatchEvent(new CustomEvent(h))}catch{}let he=a&&typeof a.setInterval==`function`?a.setInterval(()=>{s||J()},H):null,$=e=>{try{e()}catch{}};return{get open(){return c},get collapsed(){return l},get selectedTier(){return x},get telemetry(){return M},get bookmarks(){return T},setOpen:Y,setCollapsed:ae,selectCraftTier:oe,setFilter:se,setSearchQuery:X,jumpToBookmark:Z,copyBookmarkUrl:Q,refreshTelemetry:J,snapshot(){return{open:c,collapsed:l,selectedTier:x,filter:S,searchQuery:C,telemetry:M,bookmarks:T,lastBookmarkId:w}},stop:()=>{if(s)return;if(s=!0,he!==null&&a&&typeof a.clearInterval==`function`&&$(()=>a.clearInterval(he)),$(()=>pe()),me&&$(()=>me()),a&&typeof a.removeEventListener==`function`&&($(()=>a.removeEventListener(`keydown`,de,!0)),$(()=>a.removeEventListener(m,fe))),P){let e=P;P=null,$(()=>e.dialog.removeEventListener(`close`,ce)),$(()=>e.dialog.removeEventListener(`click`,le)),$(()=>e.bookmarkList.removeEventListener(`click`,ue)),e.dialog.open&&typeof e.dialog.close==`function`&&$(()=>e.dialog.close()),$(()=>e.dialog.remove()),$(()=>e.host.remove())}c=!1;let e=N;N=null,e&&$(e)}}}export{J as attachStarshipHangar};