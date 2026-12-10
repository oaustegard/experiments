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
import{H as e,W as t,un as n}from"./frame-yield-Ci6ZZjFz.js";import{C as r,F as i,I as a,P as o,b as s,vt as c,xt as l,y as u,yt as d}from"./src-BAAQ4ZW8.js";function f(e=`walk`){return{mode:e,gliding:!1,craftTier:null,caveActive:!1,caveEnclosure:0,weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0,peekAll:!1}}function p(e){return e!==null&&e!==`none`}function m(e){return!e||typeof e!=`object`||Array.isArray(e)?!1:e.mode===`fly`||e.gliding===!0||e.craftTier===`flycycle`||e.craftTier===`ship`}function h(e){return!e||typeof e!=`object`||Array.isArray(e)?!1:e.caveActive===!0&&Number.isFinite(e.caveEnclosure)&&e.caveEnclosure>.25}function g(e){return!e||typeof e!=`object`||Array.isArray(e)||!e.weatherActive||e.weatherFrontPhase===`vacuum`?!1:!!(e.weatherPrecipKind!==`none`&&Number.isFinite(e.weatherPrecipRate)&&e.weatherPrecipRate>.02||e.weatherFrontPhase===`squall`||e.weatherFrontPhase===`approaching`||Number.isFinite(e.weatherStormCellDistM)&&e.weatherStormCellDistM<=25e3||Number.isFinite(e.weatherWindSpeedMps)&&e.weatherWindSpeedMps>=14)}function _(e){if(!e||typeof e!=`object`||Array.isArray(e))return{thermals:!1,"caves-hud":!1,"weather-hud":!1,craft:!1,"flight-deck":!1};if(e.peekAll)return{thermals:!0,"caves-hud":!0,"weather-hud":!0,craft:!0,"flight-deck":!0};let t=p(e.craftTier);return{thermals:m(e),"caves-hud":h(e),"weather-hud":g(e),craft:t,"flight-deck":t}}function v(e){if(!e||typeof e!=`object`)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function y(t){if(!t)return!1;if(e(t))return!0;if(typeof t.querySelector==`function`)try{return t.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}return!1}function b(e,n=typeof document<`u`?document:void 0){if(!e||typeof e!=`object`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyK`||v(n)||y(n))return!1;let r;if(typeof e.composedPath==`function`)try{let t=e.composedPath();Array.isArray(t)&&t.length>0&&(r=t[0])}catch{r=void 0}return!(t(r??e.target)||r&&r!==e.target&&t(e.target)||n&&t(n.activeElement))}var x=`aw-contextual-hud-style`,S=`aw-chud-peek-pill`,C={active:`data-chud-active`,peek:`data-chud-peek`,thermals:`data-chud-thermals`,"caves-hud":`data-chud-caves`,"weather-hud":`data-chud-weather`,craft:`data-chud-craft`,"flight-deck":`data-chud-flight-deck`},w=`
html[data-chud-active="true"] [data-panel="thermals"],
html[data-chud-active="true"] [data-panel="caves-hud"],
html[data-chud-active="true"] [data-panel="weather-hud"],
html[data-chud-active="true"] [data-panel="craft"],
html[data-chud-active="true"] .aw-flight-deck {
  transition: opacity 220ms ease, transform 220ms ease, visibility 0s linear 0s;
}
html[data-chud-active="true"][data-chud-thermals="hide"] [data-panel="thermals"]:not([hidden]),
html[data-chud-active="true"][data-chud-caves="hide"] [data-panel="caves-hud"]:not([hidden]),
html[data-chud-active="true"][data-chud-weather="hide"] [data-panel="weather-hud"]:not([hidden]),
html[data-chud-active="true"][data-chud-craft="hide"] [data-panel="craft"]:not([hidden]) {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateY(4px);
  max-height: 0;
  margin-top: 0;
  margin-bottom: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-top-width: 0;
  border-bottom-width: 0;
  overflow: hidden;
  transition: opacity 220ms ease, transform 220ms ease, visibility 0s linear 220ms;
}
html[data-chud-active="true"][data-chud-flight-deck="hide"] .aw-flight-deck:not([hidden]) {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 220ms ease, visibility 0s linear 220ms;
}
.aw-chud-peek-pill {
  box-sizing: border-box;
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  max-width: calc(100vw - 24px);
  min-height: 28px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 200, 114, 0.58);
  background: rgba(10, 15, 24, 0.92);
  color: #f3f6fb;
  font: 600 12px/1.25 system-ui, -apple-system, "Segoe UI", sans-serif;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(10px);
  cursor: pointer;
  pointer-events: auto;
}
.aw-chud-peek-pill[hidden] {
  display: none;
}
.aw-chud-peek-pill:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-chud-peek-pill {
    min-height: 36px;
    padding: 6px 14px;
  }
}
html.aw-clean .aw-chud-peek-pill,
body.aw-clean .aw-chud-peek-pill,
.aw-ui.aw-clean .aw-chud-peek-pill,
.aw-clean .aw-chud-peek-pill,
body:has(.aw-ui.aw-clean) .aw-chud-peek-pill {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  html[data-chud-active="true"] [data-panel="thermals"],
  html[data-chud-active="true"] [data-panel="caves-hud"],
  html[data-chud-active="true"] [data-panel="weather-hud"],
  html[data-chud-active="true"] [data-panel="craft"],
  html[data-chud-active="true"] .aw-flight-deck {
    transition: none;
  }
  html[data-chud-active="true"][data-chud-thermals="hide"] [data-panel="thermals"]:not([hidden]),
  html[data-chud-active="true"][data-chud-caves="hide"] [data-panel="caves-hud"]:not([hidden]),
  html[data-chud-active="true"][data-chud-weather="hide"] [data-panel="weather-hud"]:not([hidden]),
  html[data-chud-active="true"][data-chud-craft="hide"] [data-panel="craft"]:not([hidden]) {
    transform: none;
    transition: none;
  }
  html[data-chud-active="true"][data-chud-flight-deck="hide"] .aw-flight-deck:not([hidden]) {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-chud-peek-pill {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-chud-peek-pill:focus-visible {
    outline: 2px solid Highlight;
    border-color: Highlight;
  }
}
`,T=new WeakMap;function E(e){if(!e||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=T.get(e)??0;if(T.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(`aw-contextual-hud-style`))&&e.head&&typeof e.head.appendChild==`function`){let t=e.createElement(`style`);t.id=x,t.textContent=w,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(T.get(e)??1)-1);t===0?(T.delete(e),e.getElementById?.(x)?.remove?.()):T.set(e,t)}catch{}}}}function D(e){if(typeof e==`function`)try{e()}catch{}}function O(e,t,n){e&&typeof e.setAttribute==`function`&&(typeof e.getAttribute!=`function`||e.getAttribute(t)!==n)&&e.setAttribute(t,n)}function k(e,t){e&&typeof e.removeAttribute==`function`&&e.removeAttribute(t)}function A(e,t={}){let p=t&&typeof t==`object`&&!Array.isArray(t)?t:{},m=p.doc??(typeof document<`u`?document:void 0),h=p.win??(typeof window<`u`?window:void 0),g=m?.documentElement,v=!1,y=`walk`;try{let t=e?.readCurrentView?.();(t?.mode===`fly`||t?.mode===`walk`)&&(y=t.mode)}catch{y=`walk`}let x=f(y),w=_(x),T=E(m),A=null;if(m&&typeof m.createElement==`function`&&m.body&&typeof m.body.appendChild==`function`)try{let e=m.createElement(`button`);e.type=`button`,e.className=S,e.hidden=!0,e.setAttribute(`aria-pressed`,`false`),e.setAttribute(`aria-label`,`Exit HUD peek all mode (Alt+Shift+K)`),e.textContent=`HUD Peek · Alt+Shift+K`,m.body.appendChild(e),A=e}catch{A=null}let j=()=>{if(!v&&(w=_(x),O(g,C.active,`true`),O(g,C.peek,x.peekAll?`true`:`false`),O(g,C.thermals,w.thermals?`show`:`hide`),O(g,C[`caves-hud`],w[`caves-hud`]?`show`:`hide`),O(g,C[`weather-hud`],w[`weather-hud`]?`show`:`hide`),O(g,C.craft,w.craft?`show`:`hide`),O(g,C[`flight-deck`],w[`flight-deck`]?`show`:`hide`),A)){let e=!x.peekAll;A.hidden!==e&&(A.hidden=e);let t=x.peekAll?`true`:`false`;(typeof A.getAttribute!=`function`||A.getAttribute(`aria-pressed`)!==t)&&A.setAttribute(`aria-pressed`,t)}},M=e=>{if(v)return;let t={...x,...e};(t.mode!==x.mode||t.gliding!==x.gliding||t.craftTier!==x.craftTier||t.caveActive!==x.caveActive||t.caveEnclosure!==x.caveEnclosure||t.weatherActive!==x.weatherActive||t.weatherPrecipKind!==x.weatherPrecipKind||t.weatherPrecipRate!==x.weatherPrecipRate||t.weatherFrontPhase!==x.weatherFrontPhase||t.weatherStormCellDistM!==x.weatherStormCellDistM||t.weatherWindSpeedMps!==x.weatherWindSpeedMps||t.peekAll!==x.peekAll)&&(x=t,j())},N=e=>{if(v)return!1;let t=e??!x.peekAll;return t!==x.peekAll&&(M({peekAll:t}),D(()=>n.event(`contextual_hud.peek`,{peekAll:t}))),x.peekAll},P=()=>{v||N(!1)};A?.addEventListener(`click`,P);let F=e=>{if(v)return;let t=a(e.detail);t&&M({gliding:t.active&&!!t.gliding})},I=e=>{if(v)return;let t=l(e.detail);t&&M({caveActive:t.active,caveEnclosure:t.active?t.enclosure:0})},L=e=>{if(v)return;let t=r(e.detail);t&&(t.active?M({weatherActive:!0,weatherPrecipKind:t.precipKind,weatherPrecipRate:t.precipRate,weatherFrontPhase:t.frontPhase,weatherStormCellDistM:t.stormCellDistM,weatherWindSpeedMps:t.windSpeedMps}):M({weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0}))},R=e=>{if(v)return;let t=e;b(t,m)&&(t.preventDefault?.(),N())};if(m?.addEventListener(o,F),m?.addEventListener(c,I),m?.addEventListener(u,L),h?.addEventListener(`keydown`,R),m&&typeof m.dispatchEvent==`function`&&typeof CustomEvent==`function`)for(let e of[i,d,s])try{m.dispatchEvent(new CustomEvent(e))}catch{}let z;try{z=e?.sim?.on(`view`,e=>{!v&&e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`mode`)&&(e.mode===`walk`||e.mode===`fly`)&&M({mode:e.mode})})}catch{z=void 0}let B;try{B=e?.sim?.on(`craft`,e=>{!v&&e&&typeof e==`object`&&!Array.isArray(e)&&Object.hasOwn(e,`tier`)&&(e.tier===`none`||e.tier===`suit`||e.tier===`flycycle`||e.tier===`ship`)&&M({craftTier:e.tier})})}catch{B=void 0}let V;try{V=e?.onRingChange?.(e=>{if(v)return;let t=e?.mode===`fly`||e?.mode===`walk`?e.mode:x.mode;M({mode:t,gliding:!1,caveActive:!1,caveEnclosure:0,weatherActive:!1,weatherPrecipKind:`none`,weatherPrecipRate:0,weatherFrontPhase:`clear`,weatherStormCellDistM:1e5,weatherWindSpeedMps:0})})}catch{V=void 0}return j(),D(()=>n.event(`contextual_hud.attached`,{mode:x.mode})),{getState(){return x},getVisibility(){return w},setPeekAll:N,stop(){if(!v){v=!0,D(z),D(B),D(V),D(()=>m?.removeEventListener(o,F)),D(()=>m?.removeEventListener(c,I)),D(()=>m?.removeEventListener(u,L)),D(()=>h?.removeEventListener(`keydown`,R)),D(()=>A?.removeEventListener(`click`,P)),D(()=>A?.remove()),A=null,T();for(let e of Object.values(C))D(()=>k(g,e))}}}}export{A as attachContextualHud};