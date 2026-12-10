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
const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/boot-CsDrdVjc.js","assets/frame-yield-Ci6ZZjFz.js","assets/rolldown-runtime-DK3Fl9T5.js","assets/src-B7L4aCzj.js","assets/explore-L_dOJDhM.js","assets/src-CBSex7a3.js","assets/worldgen-D-P8Obk8.js","assets/controller-DsHeqBnz.js","assets/audio-DS5xzZOz.js","assets/src-DlZtHt8e.js","assets/boot-C2I_MHkv.js","assets/shared-ring-context-SybA1S2w.js","assets/boot-Dp8Rdl15.js","assets/src-BAAQ4ZW8.js","assets/budgets-DxOs4ij4.js","assets/boot-dgnZVttT.js","assets/boot-CueSqhRI.js"])))=>i.map(i=>d[i]);
import{t as e}from"./rolldown-runtime-DK3Fl9T5.js";import{Gn as t,H as n,K as r,Kn as i,Q as a,W as o,un as s,zn as c}from"./frame-yield-Ci6ZZjFz.js";import{Bn as l,Vn as u}from"./compose-CLTiRb73.js";import{n as d,r as f,t as p}from"./flags-CDBLZt8s.js";var m={},h=[`craft`,`digging`,`world-markings`,`building`],g=`aw-bare-launchers-style`,_={"flight-autopilot":`Autopilot ready · pick Cruise, Tour, Terrain-Follow, or Orbital Climb · press WASD anytime to take over`,craft:`Personal Craft active · WASD steer · Space/C altitude · Shift boost · choose Suit, Flycycle, Ship, or Foot`,digging:`Dig active · press Q to carve terrain at gaze · Shift+Q toggles brush size, fill/smooth & undo`,"world-markings":`Draw active · choose a motif & mineral pigment, press X to stamp onto ring rock or sand`,building:`Build active · press Shift+B for shelter parts · click or press B to place, R to rotate`},v=`
.aw-panel.aw-p-tool-dock:has(.aw-bare-dock-strip) {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 5px;
  max-width: min(360px, calc(100vw - 24px));
}
.aw-bare-dock-strip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}
.aw-bare-dock-hint {
  flex: 1 0 100%;
  box-sizing: border-box;
  margin: 2px 0 0;
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid #486285;
  background: rgba(13, 19, 32, 0.92);
  color: #e6f0ff;
  font: 500 12px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  text-align: end;
  overflow-wrap: anywhere;
}
.aw-bare-craft-bar {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(147, 229, 255, 0.34);
  background: rgba(11, 18, 32, 0.9);
  color: #f0f6fc;
}
.aw-bare-craft-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.aw-bare-craft-meta {
  font: 500 11.5px/1.3 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #c2d4ea;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.aw-bare-craft-hint,
.aw-bare-pilot-hint {
  margin: 0;
  font: 500 11.5px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #c9daf0;
  overflow-wrap: anywhere;
}
.aw-ui button.aw-bare-btn,
button.aw-bare-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 30px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(147, 229, 255, 0.45);
  background: #101828;
  color: #f4f7fc;
  font: 600 12.5px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-ui button.aw-bare-btn:hover:not(:disabled),
button.aw-bare-btn:hover:not(:disabled) {
  background: #1a2740;
  border-color: #93e5ff;
}
.aw-ui button.aw-bare-btn[aria-pressed="true"],
button.aw-bare-btn[aria-pressed="true"] {
  background: #164e63;
  border-color: #67e8f9;
  color: #f8fafc;
}
.aw-ui button.aw-bare-btn:disabled,
button.aw-bare-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
.aw-ui button.aw-bare-btn:focus-visible,
button.aw-bare-btn:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
.aw-bare-dock-strip[hidden],
.aw-bare-dock-hint[hidden],
.aw-bare-craft-bar[hidden],
.aw-bare-pilot-hint[hidden],
html.aw-clean .aw-bare-dock-strip,
body.aw-clean .aw-bare-dock-strip,
body:has(.aw-ui.aw-clean) .aw-bare-dock-strip,
.aw-ui.aw-clean .aw-bare-dock-strip,
.aw-clean .aw-bare-dock-strip,
html.aw-clean .aw-bare-dock-hint,
body.aw-clean .aw-bare-dock-hint,
body:has(.aw-ui.aw-clean) .aw-bare-dock-hint,
.aw-ui.aw-clean .aw-bare-dock-hint,
.aw-clean .aw-bare-dock-hint,
html.aw-clean .aw-bare-craft-bar,
body.aw-clean .aw-bare-craft-bar,
body:has(.aw-ui.aw-clean) .aw-bare-craft-bar,
.aw-ui.aw-clean .aw-bare-craft-bar,
.aw-clean .aw-bare-craft-bar,
html.aw-clean .aw-bare-autopilot-group,
body.aw-clean .aw-bare-autopilot-group,
body:has(.aw-ui.aw-clean) .aw-bare-autopilot-group,
.aw-ui.aw-clean .aw-bare-autopilot-group,
.aw-clean .aw-bare-autopilot-group {
  display: none;
}
@media (max-width: 600px) {
  .aw-ui button.aw-bare-btn,
  button.aw-bare-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-bare-btn,
  .aw-bare-craft-bar,
  .aw-bare-dock-hint {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-bare-craft-bar,
  .aw-bare-dock-hint {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-bare-craft-meta,
  .aw-bare-craft-hint,
  .aw-bare-pilot-hint {
    color: CanvasText;
  }
  .aw-ui button.aw-bare-btn,
  .aw-ui button.aw-bare-btn:hover:not(:disabled),
  button.aw-bare-btn,
  button.aw-bare-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-bare-btn[aria-pressed="true"],
  .aw-ui button.aw-bare-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-bare-btn[aria-pressed="true"],
  button.aw-bare-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border: 2px solid Highlight;
  }
  .aw-ui button.aw-bare-btn:disabled,
  button.aw-bare-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-bare-btn:focus-visible,
  button.aw-bare-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,y=new WeakMap;function b(e){let t=y.get(e)??0;y.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-bare-launchers-style`))return;let r=e.createElement(`style`);r.id=g,r.textContent=v,n.append(r)}function x(e){let t=y.get(e)??0,n=Math.max(0,t-1);n===0?(y.delete(e),e.getElementById(g)?.remove()):y.set(e,n)}var ee=[{tier:`none`,label:`Foot`},{tier:`suit`,label:`Suit`},{tier:`flycycle`,label:`Flycycle`},{tier:`ship`,label:`Ship`}],S=[{mode:`cruise`,label:`Cruise`,title:`Scenic horizon cruise autopilot (lazy-loaded)`},{mode:`tour`,label:`Tour`,title:`Guided ring scenic circuit tour (lazy-loaded)`},{mode:`terrain-follow`,label:`Terrain-Follow`,title:`Low-altitude contour-following flight (lazy-loaded)`},{mode:`orbital-climb`,label:`Orbital Climb`,title:`Ascend smoothly toward orbital handoff altitude (lazy-loaded)`}],C=[{id:`digging`,label:`Dig`,title:`Dig terrain — press Q to carve at gaze, Shift+Q for brush HUD (lazy-loaded)`},{id:`world-markings`,label:`Draw`,title:`Draw world markings — press X for Stamp & Stencil Kit (lazy-loaded)`},{id:`building`,label:`Build`,title:`Build modular shelters — press Shift+B for build kit (lazy-loaded)`}];function w(e){if(e)try{e.close()}catch{}}async function T(e){let{attachFlightAutopilot:t}=await r(async()=>{let{attachFlightAutopilot:e}=await import(`./boot-CsDrdVjc.js`);return{attachFlightAutopilot:e}},__vite__mapDeps([0,1,2,3,4,5,6]));return t(e)}async function te(e,t){let[{createCraftController:n},{registerCraftBridge:i,subscribeCraftTelemetry:a},o]=await Promise.all([r(()=>import(`./controller-DsHeqBnz.js`),__vite__mapDeps([7,1,2])),r(()=>import(`./frame-yield-Ci6ZZjFz.js`).then(e=>e._),__vite__mapDeps([1,2])),r(()=>import(`./audio-DS5xzZOz.js`),__vite__mapDeps([8,9,2,1]))]),c=n(e),l=i(e,{setCraftTier(e){c.setCraftTier(e)},setCraftReducedMotion(e){c.setCraftReducedMotion(e)}}),u=a(e,e=>{t({tier:e.tier,speedMps:e.speedMps,altAglM:e.altAglM,energy:e.energy})}),d;try{d=o.attachCraftAudio(e)}catch(e){s.error(e,{kind:`bare-launcher.craft-audio`})}return{ctrl:c,stop(){try{u()}catch{}try{l()}catch{}try{d?.stop()}catch{}try{c.stop()}catch{}}}}async function E(e,t){let{attachDiggingBridge:n}=await r(async()=>{let{attachDiggingBridge:e}=await import(`./boot-C2I_MHkv.js`);return{attachDiggingBridge:e}},__vite__mapDeps([10,1,2,3,4,5,6,11]));return n(e,{renderPort:t})}async function ne(e,t){let{attachWorldMarkings:n}=await r(async()=>{let{attachWorldMarkings:e}=await import(`./boot-Dp8Rdl15.js`);return{attachWorldMarkings:e}},__vite__mapDeps([12,1,2,3,4,5,6,13,14,11]));return n(e,{renderPort:t})}async function re(e,t){let{attachBuildingBridge:n}=await r(async()=>{let{attachBuildingBridge:e}=await import(`./boot-dgnZVttT.js`);return{attachBuildingBridge:e}},__vite__mapDeps([15,1,2,9,3,4,5,6,13,14]));return n(e,{renderPort:t})}function ie(e){try{e.sim?.send({v:1,type:`setMode`,mode:`fly`})}catch{}}function ae(e,t){try{s.event(e,t)}catch{}}function D(e,t){try{s.error(e,t)}catch{}}function O(e,t={}){let r=t&&typeof t==`object`?t:{},i=r.doc??(typeof document<`u`?document:void 0),a=r.win??(typeof window<`u`?window:void 0),s=r.activeFlagNames??new Set,c=r.loaders??{},l=!1,u=!1,d=new Set,f=new Map,p=null,h=null,g=null,v=null,y=null,O=`none`,k=!1,A=null,j=``,M=null,N=null,P=null,F=null,I=new Map,L=null,R=null,z=null,B=new Map,V=null,H=null,U=new Map,W=null;i&&(b(i),u=!0);let G=()=>{N&&(N.setAttribute(`aria-pressed`,String(O!==`none`||k)),N.setAttribute(`aria-expanded`,String(k))),P&&(P.hidden=!k);for(let[e,t]of I)t.setAttribute(`aria-pressed`,String(O===e))},K=()=>{let e=!!p?.active||A!==null;R&&R.setAttribute(`aria-pressed`,String(!!(p?.open||e)));for(let[e,t]of B)t.setAttribute(`aria-pressed`,String(A===e));z&&(z.hidden=!e)},q=()=>{for(let[e,t]of U){let n=e===`digging`?!!g?.panelOpen||M===`digging`:e===`building`?!!y?.panelOpen||M===`building`:M===`world-markings`;t.setAttribute(`aria-pressed`,String(n))}H&&(H.textContent=j,H.hidden=j.length===0)},J=(e,t)=>{if(e===`craft`&&N&&(N.disabled=t),e===`flight-autopilot`&&R&&(R.disabled=t),e===`digging`||e===`world-markings`||e===`building`){let n=U.get(e);n&&(n.disabled=t)}},Y=e=>{if(!i||typeof i.querySelector!=`function`)return!1;let t=i.querySelector(e);return t&&typeof t.click==`function`?(t.click(),!0):!1},X=e=>{if(d.add(e),typeof r.onStateChange==`function`)try{r.onStateChange(e,!0)}catch(t){D(t,{kind:`bare-launcher.state`,id:e})}},oe=async(t,n={})=>{if(l||typeof t!=`string`||!Object.hasOwn(_,t))return!1;let i=n&&typeof n==`object`?n:{};if(ae(`bare_launcher.click`,{id:t}),t===`flight-autopilot`){let n=i.autopilotMode??`panel`;if(s.has(`flight-autopilot`)&&!p)return Y(`.aw-fa-pill`),A=n===`panel`?null:n,K(),!0;if(!p){J(t,!0);try{let n=await(c.loadFlightAutopilot??T)(e);if(l)return n.stop(),!1;p=n,X(t)}catch(e){return D(e,{kind:`bare-launcher.load`,id:t}),!1}finally{J(t,!1)}}try{n===`panel`?(p.setOpen(!p.open),p.active||(A=null)):(ie(e),n===`cruise`?p.setPreset(`scenic`):n===`tour`?p.startScenicCircuit():n===`terrain-follow`?(p.setContourFollow(!0),p.setPreset(`low-skim`)):n===`orbital-climb`&&p.startOrbitalClimb(),A=n)}catch(e){return D(e,{kind:`bare-launcher.action`,id:t}),!1}return K(),!0}if(t===`craft`){let n=i.craftTier;if(s.has(`craft`)&&!h)return Y(`[data-panel="craft"] button`),k=!k,G(),!0;let r=!!h;if(!h){J(t,!0);try{let n=await(c.loadCraft??te)(e,e=>{if(!l){if(O=e.tier,F){let t=Number.isFinite(e.speedMps)?`${e.speedMps.toFixed(0)} m/s`:`0 m/s`,n=Number.isFinite(e.altAglM)?`${e.altAglM.toFixed(0)} m AGL`:`0 m AGL`,r=Number.isFinite(e.energy)?`${Math.round(e.energy*100)}%`:`100%`;F.textContent=`${e.tier.toUpperCase()} · ${t} · ${n} · Energy ${r}`}G()}});if(l)return n.stop(),!1;h=n,X(t)}catch(e){return D(e,{kind:`bare-launcher.load`,id:t}),!1}finally{J(t,!1)}}try{n===void 0?!r||O===`none`?(O=`flycycle`,h.ctrl.setCraftTier(`flycycle`),k=!0):k=!k:(O=n,h.ctrl.setCraftTier(n),k=!0)}catch(e){return D(e,{kind:`bare-launcher.action`,id:t}),!1}return G(),!0}if(t===`digging`){if(s.has(`digging`)&&!g)return M=`digging`,j=_.digging,Y(`.aw-digging-hud button`)||a?.dispatchEvent(new KeyboardEvent(`keydown`,{code:`KeyQ`,key:`Q`,shiftKey:!0,bubbles:!0})),q(),!0;let n=!!g;if(!g){J(t,!0);let n=null;try{n=r.openRenderPort?.(`__arcwardDiggingRenderPort`)??null;let i=await(c.loadDigging??E)(e,n);if(n=null,l)return i.stop(),!1;g=i,X(t)}catch(e){return w(n),D(e,{kind:`bare-launcher.load`,id:t}),!1}finally{J(t,!1)}}try{let e=!n||!g.panelOpen;g.setPanelOpen(e),M=e?`digging`:null,j=e?_.digging:``}catch(e){return D(e,{kind:`bare-launcher.action`,id:t}),!1}return q(),!0}if(t===`world-markings`){if(s.has(`world-markings`)&&!v)return M=`world-markings`,j=_[`world-markings`],Y(`[data-panel="world-markings"] button`)||a?.dispatchEvent(new KeyboardEvent(`keydown`,{code:`KeyX`,key:`x`,bubbles:!0})),q(),!0;if(!v){J(t,!0);let n=null;try{n=r.openRenderPort?.(`__arcwardWorldMarkingsPort`)??null;let i=await(c.loadWorldMarkings??ne)(e,n);if(n=null,l)return i.stop(),!1;v=i,X(t)}catch(e){return w(n),D(e,{kind:`bare-launcher.load`,id:t}),!1}finally{J(t,!1)}}try{v.toggleKit()}catch(e){return D(e,{kind:`bare-launcher.action`,id:t}),!1}return M=`world-markings`,j=_[`world-markings`],q(),!0}if(s.has(`building`)&&!y)return M=`building`,j=_.building,Y(`[data-panel="building"] button`)||a?.dispatchEvent(new KeyboardEvent(`keydown`,{code:`KeyB`,key:`B`,shiftKey:!0,bubbles:!0})),q(),!0;let o=!!y;if(!y){J(t,!0);let n=null;try{n=r.openRenderPort?.(`__arcwardBuildingRenderPort`)??null;let i=await(c.loadBuilding??re)(e,n);if(n=null,l)return i.stop(),!1;y=i,X(t)}catch(e){return w(n),D(e,{kind:`bare-launcher.load`,id:t}),!1}finally{J(t,!1)}}try{let e=!o||!y.panelOpen;y.setPanelOpen(e),M=e?`building`:null,j=e?_.building:``}catch(e){return D(e,{kind:`bare-launcher.action`,id:t}),!1}return q(),!0},Z=(e,t)=>{let n=f.get(e);if(n)return n;let r=oe(e,t).finally(()=>{f.get(e)===r&&f.delete(e)});return f.set(e,r),r},Q=(e,t,n,r)=>{let i=e.createElement(`button`);i.type=`button`,i.className=`aw-bare-btn`,i.textContent=t;for(let[e,t]of Object.entries(n))i.setAttribute(e,t);return i.addEventListener(`click`,e=>{l||(e.detail>0&&i.blur(),r(e))}),i},se=()=>{if(l||!i||typeof i.querySelector!=`function`)return!1;let e=i.querySelector(`.aw-panel.aw-p-mode`);if(e){if(!N){let t=e.querySelector(`.aw-row[aria-label="Movement"]`);if(t){N=Q(i,`Craft`,{"data-aw-launcher":`craft`,"aria-pressed":`false`,"aria-expanded":`false`,title:`Personal Craft — Suit, Flycycle & Ship (lazy-loaded)`},()=>{Z(`craft`)});let e=t.querySelector(`.aw-mode-readout`);e?t.insertBefore(N,e):t.append(N)}}if(!P){P=i.createElement(`div`),P.className=`aw-bare-craft-bar`,P.dataset.role=`bare-craft-bar`,P.hidden=!0;let t=i.createElement(`div`);t.className=`aw-bare-craft-row`,t.setAttribute(`role`,`group`),t.setAttribute(`aria-label`,`Personal craft tier`);for(let e of ee){let n=Q(i,e.label,{"data-aw-craft-tier":e.tier,"aria-pressed":String(e.tier===O),title:`Switch personal craft to ${e.label}`},()=>{Z(`craft`,{craftTier:e.tier})});I.set(e.tier,n),t.append(n)}F=i.createElement(`span`),F.className=`aw-bare-craft-meta`,F.textContent=`Select Suit, Flycycle, or Ship to launch`;let n=i.createElement(`p`);n.className=`aw-bare-craft-hint`,n.textContent=_.craft,P.append(t,F,n);let r=e.querySelector(`[data-role="fly-tools"]`);r?e.insertBefore(P,r):e.append(P),G()}if(!L){let t=e.querySelector(`[data-role="fly-tools"]`);if(t){L=i.createElement(`div`),L.className=`aw-fly-group aw-bare-autopilot-group`,L.dataset.awLauncherGroup=`autopilot`;let e=i.createElement(`span`);e.className=`aw-fly-label`,e.textContent=`Pilot`;let n=i.createElement(`div`);n.className=`aw-fly-chips`,n.setAttribute(`role`,`group`),n.setAttribute(`aria-label`,`Flight autopilot`),R=Q(i,`Autopilot`,{"data-aw-launcher":`flight-autopilot`,"aria-pressed":`false`,title:`Open Flight Autopilot controls (lazy-loaded)`},()=>{Z(`flight-autopilot`,{autopilotMode:`panel`})}),n.append(R);for(let e of S){let t=Q(i,e.label,{"data-aw-autopilot-mode":e.mode,"aria-pressed":`false`,title:e.title},()=>{Z(`flight-autopilot`,{autopilotMode:e.mode})});B.set(e.mode,t),n.append(t)}z=i.createElement(`p`),z.className=`aw-bare-pilot-hint`,z.textContent=_[`flight-autopilot`],z.hidden=!0,L.append(e,n,z),t.append(L),K()}}}let t=i.querySelector(`.aw-panel.aw-p-tool-dock`),n=t?.querySelector(`.aw-tooldock-open`)??null;if(t&&n&&!V){V=i.createElement(`div`),V.className=`aw-bare-dock-strip`,V.setAttribute(`role`,`group`),V.setAttribute(`aria-label`,`World tools`);for(let e of C){let t=Q(i,e.label,{"data-aw-launcher":e.id,"aria-pressed":`false`,title:e.title},()=>{Z(e.id)});U.set(e.id,t),V.append(t)}H=i.createElement(`p`),H.className=`aw-bare-dock-hint`,H.setAttribute(`role`,`status`),H.setAttribute(`aria-live`,`polite`),H.hidden=!0,t.append(V,H),q()}return!!(N&&L&&V)},ce=e=>{if(l||e.key!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;let t=e.target;if(typeof e.composedPath==`function`)try{t=e.composedPath()[0]??e.target}catch{t=e.target}o(t,i??m)||i&&n(i)||k&&(e.preventDefault(),e.stopPropagation(),k=!1,G())};a?.addEventListener(`keydown`,ce,!0);let $;if(typeof e?.onRingChange==`function`)try{$=e.onRingChange(()=>{l||(O=`none`,A=null,M=null,j=``,G(),K(),q())})}catch{$=void 0}if(!se()&&i&&typeof MutationObserver<`u`){let e=i.getElementById(`arcward-ui`)??i.body??i.documentElement;e&&(W=new MutationObserver(()=>{se()&&W&&(W.disconnect(),W=null)}),W.observe(e,{childList:!0,subtree:!0}))}return{loaded:d,launch:Z,isLoaded(e){return d.has(e)},getActiveHint(){return j},stop(){if(!l){l=!0;try{a?.removeEventListener(`keydown`,ce,!0)}catch{}try{$?.()}catch{}if(W){try{W.disconnect()}catch{}W=null}for(let e of[()=>p?.stop(),()=>h?.stop(),()=>g?.stop(),()=>v?.stop(),()=>y?.stop()])try{e()}catch{}p=null,h=null,g=null,v=null,y=null,N?.remove(),N=null,P?.remove(),P=null,F=null,I.clear(),L?.remove(),L=null,R=null,z=null,B.clear(),V?.remove(),V=null,H?.remove(),H=null,U.clear(),u&&i&&(u=!1,x(i))}}}}var k=e({BARE_ROOT_LAZY_WORKER_FLAGS:()=>h,M15_HIFI_VISUAL_FLAGS:()=>A,NO_FRAME_MESSAGE:()=>R,NO_FRAME_MS:()=>L,SKELETON_DEFAULT_FLAGS:()=>M,SKELETON_HINT:()=>I,isFlagDisabled:()=>N,resolveBareRootWorkerFlags:()=>F,resolveSkeletonDefaultFlags:()=>P,startSkeleton:()=>z,statusText:()=>V,viewSpeedMps:()=>U}),A=[`render-hifi`,`atmo-hifi`,`surfaces`,`render-shadows`,`render-water`,`render-reflections`,`render-trees`,`render-ground-cover`,`render-clouds`,`render-ambient`,`micro-life`,`render-waterfalls`,`overview-skirt`,`sky-delighters`,`taa`,`render-post`],j=new Set(A),M=[`render-sky`,`render-atmosphere`,`render-terrain`,...A,`ui-onboarding-and-privacy`,`mobile-shell`,`mobile-quality-tier`,`input-touch-and-drag-look`,`ui-mobile-layout`];function N(e,t){return!e||typeof e.has!=`function`||typeof t!=`string`?!1:e.has(`no-${t}`)||e.has(`-${t}`)}function P(e){let t=e&&typeof e.has==`function`?e:new Set,n=t.has(`render-hifi`),r=!n&&N(t,`render-hifi`),i=[],a=new Set,o=e=>{a.has(e)||(a.add(e),i.push(e))};for(let e of M)r&&j.has(e)||N(t,e)||o(e);if(n)for(let e of A)N(t,e)||o(e);return i}function F(e,t=!0){let n=e&&typeof e.has==`function`?e:new Set;return t===!1||N(n,`ui-onboarding-and-privacy`)?[]:h.filter(e=>!N(n,e))}var I=`Click to look around, W A S D walk, F flies (then Space goes up, C goes down and scrolling changes speed). The line at the bottom shows your mode and speed.`,L=8e3,R=`Nothing has been drawn yet: the renderer started but has not produced a frame. Reload the page; if it stays like this, the telemetry for this session says why.`;function z(e,t=p()){let n=e.location??globalThis.location,i=c(typeof n?.search==`string`?n.search:``),a=P(i),o=F(i,e.hud),m=f([...i,...a],t),h=[],g=new Set,_=Array.isArray(e.workerFlags)?e.workerFlags:[];for(let e of[..._,...a,...o])g.has(e)||(g.add(e),h.push(e));let v={...e,workerFlags:h},y=[],b=!1;for(let e of m)try{let t=e.configure?.(v);typeof t==`function`&&y.push(t)}catch(t){s.error(t,{kind:`flag.configure`,flag:e.name})}let x=null;if(o.length>0){let e=v.workers??l;v.workers=(t,n)=>{let r=e(t,n);return t===`render`&&!x&&(x=r),r}}let ee=e=>{if(b||!x||typeof MessageChannel!=`function`)return null;let t=new MessageChannel;try{return x.postMessage({[e]:!0,port:t.port2},[t.port2]),t.port1}catch{try{t.port1.close()}catch{}try{t.port2.close()}catch{}return null}},S;try{S=u(v)}catch(e){b=!0;for(let e of y.splice(0).reverse())try{e()}catch(e){s.error(e,{kind:`skeleton.stop`})}throw e}m.length>0&&s.event(`skeleton.flags`,{on:m.map(e=>e.name).join(`,`)});let C=e.hud===!1||m.some(e=>e.replacesSkeletonHud),w=e.hud!==!1&&m.some(e=>e.name===`ui-onboarding-and-privacy`),T=new Set(m.map(e=>e.name)),te=S.started.then(t=>{if(!t||b)return!1;if(y.push(B(S,e.message,!C)),C||y.push(W(S,e.statusParent??e.canvas.parentElement??document.body)),w){let e=O(S,{openRenderPort:ee,activeFlagNames:T});if(y.push(()=>e.stop()),!N(i,`ui-tool-dock`)&&!T.has(`ui-tool-dock`)){let t=Object.fromEntries([`flight-autopilot`,`craft`,`digging`,`world-markings`,`building`].map(t=>[t,()=>e.launch(t)]));r(async()=>{let{attachToolDock:e}=await import(`./boot-CueSqhRI.js`);return{attachToolDock:e}},__vite__mapDeps([16,1,2,13,14,4])).then(({attachToolDock:n})=>{if(b)return;let r=n(S,{lazyLaunchers:t,isLazyLoaded:t=>e.isLoaded(t)});y.push(r)}).catch(e=>{s.error(e,{kind:`bare-launcher.tool-dock`})})}}return d(m,S,{immediateNames:new Set(a),isStopped:()=>b,onStop:e=>y.push(e),onError:(e,t)=>s.error(e,{kind:`flag.apply`,flag:t.name})})},()=>!1),E={app:S,flags:m,applied:te,stop(){if(!b){b=!0;for(let e of y.splice(0).reverse())try{e()}catch(e){s.error(e,{kind:`skeleton.stop`})}try{S.stop()}catch(e){s.error(e,{kind:`skeleton.stop`})}}}};return(e.dev??!1)&&(globalThis.__arcwardSkeleton=E),E}function B(e,t,n=!0){if(!t)return()=>{};let r=()=>!t.hidden&&t.dataset.kind!==void 0&&t.dataset.kind!==`info`,i=(e,n)=>{r()||(t.textContent=e,t.dataset.kind=n,t.hidden=!1)},a=()=>{t.dataset.kind===`info`&&(t.hidden=!0)},o=!1,c=!1,l=setTimeout(()=>{o||c||(i(R,`warning`),s.event(`skeleton.no-frame`,{ms:L}))},L);return l.unref?.(),e.firstFrame.then(()=>{c||(o=!0,clearTimeout(l),t.dataset.kind===`warning`&&t.textContent===`Nothing has been drawn yet: the renderer started but has not produced a frame. Reload the page; if it stays like this, the telemetry for this session says why.`&&(t.hidden=!0),n&&i(I,`info`))}).catch(()=>{}),n&&typeof addEventListener==`function`&&addEventListener(`keydown`,a,{once:!0}),()=>{c=!0,clearTimeout(l),n&&typeof removeEventListener==`function`&&removeEventListener(`keydown`,a)}}function V(e,t,n,r){let i=typeof r==`string`?r:``;if(e===`walk`)return`Walking · ${i} · F flies`;let a=Number.isFinite(t)?Math.max(0,t):0,o=Number.isFinite(n)?n:0;return`Flying ${a>=1e3?`${(a/1e3).toFixed(a>=1e4?0:1)} km/s`:`${a.toFixed(0)} m/s`} · height ${o.toFixed(1)} m · ${i} · scroll changes speed, F walks`}function H(e,n,r){try{let i=t(e,n,r);if(Number.isFinite(i))return i}catch{}let a=r/64;if(!Number.isFinite(a)||a<=0)return 0;let o=i(i(e.ts0,a)*64+i(e.s,r),r),s=i(i(n.ts0,a)*64+i(n.s,r),r),c=r*.5,l=s-o;return l>c?l-=r:l<-c&&(l+=r),Number.isFinite(l)?l:0}function U(e,t,n){if(!e?.pos||!t?.pos||!Number.isFinite(e.t)||!Number.isFinite(t.t))return 0;let r=t.t-e.t;if(!(r>0)||!Number.isFinite(r)||!Number.isFinite(e.pos.ts0)||!Number.isFinite(e.pos.s)||!Number.isFinite(e.pos.u)||!Number.isFinite(e.pos.h)||!Number.isFinite(t.pos.ts0)||!Number.isFinite(t.pos.s)||!Number.isFinite(t.pos.u)||!Number.isFinite(t.pos.h))return 0;let i=n!==void 0&&n>0&&Number.isFinite(n)?H(e.pos,t.pos,n):(t.pos.ts0-e.pos.ts0)*64+(t.pos.s-e.pos.s),a=Math.hypot(i,t.pos.u-e.pos.u,t.pos.h-e.pos.h);if(!Number.isFinite(a))return 0;let o=a/r*1e3;return Number.isFinite(o)?o:0}function W(e,t){let n=document.createElement(`div`);n.id=`skeleton-status`,n.setAttribute(`role`,`status`),n.style.cssText=`position:fixed;left:0.75rem;bottom:0.75rem;padding:0.35rem 0.6rem;border-radius:5px;font:13px/1.3 system-ui,sans-serif;color:#fff;background:#000a;pointer-events:none;z-index:2`,t.append(n);let r,i=0,o=e.sim?.on(`view`,t=>{if(!t?.pos)return;let o=performance.now(),s=Number.isFinite(t.pos.ts0)&&Number.isFinite(t.pos.s)&&Number.isFinite(t.pos.u)&&Number.isFinite(t.pos.h);if(s){let n={pos:t.pos,t:o};r&&o>r.t&&(i=U(r,n,e.spec?.circumferenceM)),r=n}let c=e.address;if(e.spec&&s)try{c=a(e.spec,e.address,t)}catch{c=e.address}let l=c.sector?`${c.sector} ${(c.x??0).toFixed(3)}, ${(c.y??0).toFixed(3)} km`:``;n.textContent=V(t.mode,i,t.pos.h,l),n.dataset.mode=t.mode});return()=>{try{o?.()}catch{}try{n.remove()}catch{}}}export{z as n,k as r,P as t};