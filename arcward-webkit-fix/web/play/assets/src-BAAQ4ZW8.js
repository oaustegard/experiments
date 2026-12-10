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
import{t as e}from"./rolldown-runtime-DK3Fl9T5.js";import{Gn as t,Jn as n,Kn as r,Qt as i,Sn as a,Vn as o,Zt as s,in as c,kn as l,mn as u,on as d,pn as f,un as p,xn as m}from"./frame-yield-Ci6ZZjFz.js";import{n as h}from"./budgets-DxOs4ij4.js";import{n as g}from"./explore-L_dOJDhM.js";var _=`aw-release-game-input`;function v(e,t={},...n){let r=document.createElement(e);if(t&&typeof t==`object`&&!Array.isArray(t))for(let[e,n]of Object.entries(t))n!==void 0&&n!==!1&&r.setAttribute(e,n===!0?``:String(n));return r.append(...n),r}function y(e,t){e&&e.textContent!==t&&(e.textContent=t)}function b(e,t,n){e&&e.getAttribute(t)!==n&&e.setAttribute(t,n)}var x=0;function S(e){return x++,`aw-${typeof e==`string`&&e.replace(/[^a-zA-Z0-9_-]+/g,`-`).replace(/^-+|-+$/g,``)||`id`}-${x}`}function C(e,t,n=!0){let r=!!n;t.id||=S(`body`);let i=S(`head`),a=v(`span`,{id:i,class:`aw-head-label`},typeof e==`string`?e:``),o=v(`span`,{class:`aw-head-summary`,"aria-hidden":`true`}),s=v(`span`,{class:`aw-chev`,"aria-hidden":`true`}),c=v(`button`,{type:`button`,class:`aw-collapse`,"aria-expanded":String(r),"aria-controls":t.id,"aria-labelledby":i},a,o,s),l=v(`h2`,{class:`aw-head`},c),u=r,d=e=>{let n=!!e;u=n,c.setAttribute(`aria-expanded`,String(n)),t.hidden=!n};return d(r),c.addEventListener(`click`,()=>d(!u)),{heading:l,button:c,summary:o,setExpanded:d,isExpanded:()=>u}}var w=`a11y-settings`,T=`arcward.a11y.v1`,E=`arcward:a11y-settings`,D=`arcward:a11y-settings-ready`,O=`arcward:a11y-settings-change`,k=.75,A=.05,j=.85,M=1.75,N=[.75,1,1.25,1.5,2],P=[{id:`off`,label:`Off`,snapRadiusDeg:0},{id:`gentle`,label:`Gentle`,snapRadiusDeg:4},{id:`wide`,label:`Wide`,snapRadiusDeg:9}],F=[{id:`standard`,label:`Standard`,hint:`WASD move · Mouse look · Shift sprint · Click survey`},{id:`left-hand`,label:`Left-Hand`,hint:`WASD move · Q/E turn · R/F pitch · Shift sprint · G survey`},{id:`right-hand`,label:`Right-Hand`,hint:`IJKL / Arrows move · U/O turn · H/N pitch · RShift sprint · P survey`}],I=new Set(P.map(e=>e.id)),L=new Set(F.map(e=>e.id));function R(e){return e===`wide`?9:e===`gentle`?4:0}var z={uiScale:1,highContrast:!1,reducedMotion:!1,softenFlashes:!0,captionScale:1,monoAudio:!1,ambienceGain:1,effectsGain:1,uiGain:1,holdToToggleInput:!1,surveyAimAssist:`off`,oneHandedPreset:`standard`};function B(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function V(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function H(e){if(typeof e!=`number`||!Number.isFinite(e))return 1;let t=Math.round(V(e,k,2)*100)/100;return t===0?0:t}function U(e){if(typeof e!=`number`||!Number.isFinite(e))return 1;let t=Math.round(V(e,j,M)*100)/100;return t===0?0:t}function W(e){if(typeof e!=`number`||!Number.isFinite(e))return 1;let t=Math.round(V(e,0,1)*100)/100;return t===0?0:t}function G(e){if(!e||typeof e!=`object`||Array.isArray(e))return z;let t=e,n=B(t,`uiScale`),r=B(t,`highContrast`),i=B(t,`reducedMotion`),a=B(t,`softenFlashes`),o=B(t,`captionScale`),s=B(t,`monoAudio`),c=B(t,`ambienceGain`),l=B(t,`effectsGain`),u=B(t,`uiGain`),d=B(t,`holdToToggleInput`),f=B(t,`surveyAimAssist`),p=B(t,`oneHandedPreset`);return{uiScale:typeof n==`number`?H(n):z.uiScale,highContrast:typeof r==`boolean`?r:z.highContrast,reducedMotion:typeof i==`boolean`?i:z.reducedMotion,softenFlashes:typeof a==`boolean`?a:z.softenFlashes,captionScale:typeof o==`number`?U(o):z.captionScale,monoAudio:typeof s==`boolean`?s:z.monoAudio,ambienceGain:typeof c==`number`?W(c):z.ambienceGain,effectsGain:typeof l==`number`?W(l):z.effectsGain,uiGain:typeof u==`number`?W(u):z.uiGain,holdToToggleInput:typeof d==`boolean`?d:z.holdToToggleInput,surveyAimAssist:typeof f==`string`&&I.has(f)?f:z.surveyAimAssist,oneHandedPreset:typeof p==`string`&&L.has(p)?p:z.oneHandedPreset}}function ee(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=B(t,`preferences`),r=n&&typeof n==`object`&&!Array.isArray(n)?n:void 0,i=B(t,`openDialog`);return{active:!!B(t,`active`),openDialog:typeof i==`boolean`?i:void 0,preferences:r}}function K(e){if(!e)return z;try{let t=e.getItem(T);return!t||t.length>4096?z:G(JSON.parse(t))}catch{return z}}function q(e,t){if(e)try{e.setItem(T,JSON.stringify(t))}catch{}}function te(e,t){e&&(e.style.setProperty(`--aw-scale`,t.uiScale.toFixed(2)),e.style.setProperty(`--aw-caption-scale`,t.captionScale.toFixed(2)),t.highContrast?(e.setAttribute(`data-aw-hc`,`true`),e.style.setProperty(`--aw-bg-alpha`,`0.96`),e.style.setProperty(`--aw-line`,`rgb(186 230 253 / 0.72)`),e.style.setProperty(`--aw-control-line`,`rgb(224 242 254 / 0.86)`),e.style.setProperty(`--aw-dim`,`#e2e8f0`)):(e.removeAttribute(`data-aw-hc`),e.style.removeProperty(`--aw-bg-alpha`),e.style.removeProperty(`--aw-line`),e.style.removeProperty(`--aw-control-line`),e.style.removeProperty(`--aw-dim`)),t.reducedMotion?e.setAttribute(`data-aw-reduced-motion`,`true`):e.removeAttribute(`data-aw-reduced-motion`),t.holdToToggleInput?e.setAttribute(`data-aw-hold-toggle`,`true`):e.removeAttribute(`data-aw-hold-toggle`),t.surveyAimAssist&&t.surveyAimAssist!==`off`?e.setAttribute(`data-aw-survey-assist`,t.surveyAimAssist):e.removeAttribute(`data-aw-survey-assist`),t.oneHandedPreset&&t.oneHandedPreset!==`standard`?e.setAttribute(`data-aw-one-handed`,t.oneHandedPreset):e.removeAttribute(`data-aw-one-handed`))}var J=e({A11Y_SETTINGS_CSS:()=>X,default:()=>oe,mountA11ySettingsPanel:()=>ae}),Y=`aw-a11y-settings-style`,X=`
.aw-panel.aw-p-a11y-settings {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-a11y-settings[hidden],
.aw-clean .aw-panel.aw-p-a11y-settings,
html.aw-clean .aw-panel.aw-p-a11y-settings,
body.aw-clean .aw-panel.aw-p-a11y-settings,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-a11y-settings,
.aw-ui.aw-clean .aw-panel.aw-p-a11y-settings {
  display: none;
}
.aw-ui button.aw-a11y-open,
button.aw-a11y-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-a11y-open:hover:not(:disabled),
button.aw-a11y-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-a11y-dialog {
  width: min(35rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #75b4de;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-a11y-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-a11y-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-a11y-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}
.aw-a11y-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-a11y-sub {
  margin: 0.25rem 0 0.75rem;
  font-size: 0.84em;
  color: #cbd7ea;
}
.aw-a11y-head-actions {
  display: flex;
  gap: 0.45rem;
}
.aw-ui button.aw-a11y-close,
button.aw-a11y-close,
.aw-ui button.aw-a11y-reset,
button.aw-a11y-reset,
.aw-ui button.aw-a11y-preset,
button.aw-a11y-preset,
.aw-ui button.aw-a11y-toggle,
button.aw-a11y-toggle {
  padding: 0.34em 0.68em;
  border-radius: 0.45em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-a11y-close:hover:not(:disabled),
button.aw-a11y-close:hover:not(:disabled),
.aw-ui button.aw-a11y-reset:hover:not(:disabled),
button.aw-a11y-reset:hover:not(:disabled),
.aw-ui button.aw-a11y-preset:hover:not(:disabled),
button.aw-a11y-preset:hover:not(:disabled),
.aw-ui button.aw-a11y-toggle:hover:not(:disabled),
button.aw-a11y-toggle:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-a11y-preset[aria-pressed="true"],
button.aw-a11y-preset[aria-pressed="true"],
.aw-ui button.aw-a11y-toggle[aria-pressed="true"],
button.aw-a11y-toggle[aria-pressed="true"] {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
.aw-a11y-section {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem 0;
  border-top: 1px solid #2b3850;
}
.aw-a11y-section-title {
  margin: 0;
  font-size: 0.8em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #cbd7ea;
}
.aw-a11y-hint {
  margin: 0;
  font-size: 0.78em;
  color: #cbd7ea;
}
.aw-a11y-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-a11y-label {
  font-size: 0.86em;
  font-weight: 600;
  color: #f4f7fc;
}
.aw-a11y-val {
  font-size: 0.82em;
  font-variant-numeric: tabular-nums;
  color: #93e5ff;
  min-width: 3.4em;
  text-align: right;
}
.aw-a11y-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.aw-a11y-toggles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}
@media (max-width: 520px) {
  .aw-a11y-toggles {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-a11y-range {
  width: 100%;
  accent-color: #ffc872;
}
.aw-ui button.aw-a11y-open:focus-visible,
.aw-ui button.aw-a11y-close:focus-visible,
.aw-ui button.aw-a11y-reset:focus-visible,
.aw-ui button.aw-a11y-preset:focus-visible,
.aw-ui button.aw-a11y-toggle:focus-visible,
button.aw-a11y-open:focus-visible,
button.aw-a11y-close:focus-visible,
button.aw-a11y-reset:focus-visible,
button.aw-a11y-preset:focus-visible,
button.aw-a11y-toggle:focus-visible,
.aw-a11y-range:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-a11y-dialog,
  .aw-ui button.aw-a11y-open,
  .aw-ui button.aw-a11y-close,
  .aw-ui button.aw-a11y-reset,
  .aw-ui button.aw-a11y-preset,
  .aw-ui button.aw-a11y-toggle {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-a11y-dialog {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid ButtonText;
  }
  .aw-a11y-title,
  .aw-a11y-sub,
  .aw-a11y-section-title,
  .aw-a11y-hint,
  .aw-a11y-label,
  .aw-a11y-val {
    color: CanvasText;
  }
  .aw-ui button.aw-a11y-open,
  button.aw-a11y-open,
  .aw-ui button.aw-a11y-open:hover:not(:disabled),
  button.aw-a11y-open:hover:not(:disabled),
  .aw-ui button.aw-a11y-close,
  button.aw-a11y-close,
  .aw-ui button.aw-a11y-close:hover:not(:disabled),
  button.aw-a11y-close:hover:not(:disabled),
  .aw-ui button.aw-a11y-reset,
  button.aw-a11y-reset,
  .aw-ui button.aw-a11y-reset:hover:not(:disabled),
  button.aw-a11y-reset:hover:not(:disabled),
  .aw-ui button.aw-a11y-preset,
  button.aw-a11y-preset,
  .aw-ui button.aw-a11y-preset:hover:not(:disabled),
  button.aw-a11y-preset:hover:not(:disabled),
  .aw-ui button.aw-a11y-toggle,
  button.aw-a11y-toggle,
  .aw-ui button.aw-a11y-toggle:hover:not(:disabled),
  button.aw-a11y-toggle:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
    box-shadow: none;
  }
  .aw-ui button.aw-a11y-preset[aria-pressed="true"],
  button.aw-a11y-preset[aria-pressed="true"],
  .aw-ui button.aw-a11y-preset[aria-pressed="true"]:hover:not(:disabled),
  button.aw-a11y-preset[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-a11y-toggle[aria-pressed="true"],
  button.aw-a11y-toggle[aria-pressed="true"],
  .aw-ui button.aw-a11y-toggle[aria-pressed="true"]:hover:not(:disabled),
  button.aw-a11y-toggle[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-a11y-open:focus-visible,
  .aw-ui button.aw-a11y-close:focus-visible,
  .aw-ui button.aw-a11y-reset:focus-visible,
  .aw-ui button.aw-a11y-preset:focus-visible,
  .aw-ui button.aw-a11y-toggle:focus-visible,
  button.aw-a11y-open:focus-visible,
  button.aw-a11y-close:focus-visible,
  button.aw-a11y-reset:focus-visible,
  button.aw-a11y-preset:focus-visible,
  button.aw-a11y-toggle:focus-visible,
  .aw-a11y-range:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Z=X,Q=new WeakMap;function ne(e){if(!e||typeof e.getElementById!=`function`)return!1;let t=Q.get(e);if(t)return t.refs++,t.style.isConnected||(e.head??e.documentElement)?.appendChild(t.style),!0;let n=e.getElementById(Y);if(n)return Q.set(e,{style:n,refs:1}),!0;let r=e.head??e.documentElement;if(!r)return!1;let i=e.createElement(`style`);return i.id=Y,i.textContent=Z,r.appendChild(i),Q.set(e,{style:i,refs:1}),!0}function re(e){let t=Q.get(e);t&&(t.refs--,t.refs<=0&&(Q.delete(e),t.style.remove?.()))}function $(e){try{return e?.localStorage??null}catch{return null}}function ie(e){return e.closest(`.aw-ui`)??e.parentElement}function ae(e,t){let n=e.ownerDocument,r=n.defaultView;e.hidden=!0,e.replaceChildren();let i=!1,a=!1,o=!1,s=!1,c=K($(r)),l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,I=null,L=null,B=null,V=new Map,J=new Map,Y=new Map,X=new Map;function Z(t){if(te(ie(e),c),d){let e=c.highContrast?` · HC`:``;y(d,`A11y · ${Math.round(c.uiScale*100)}%${e}`)}p&&(p.value=c.uiScale.toFixed(2)),m&&y(m,`${Math.round(c.uiScale*100)}%`),h&&(h.value=c.captionScale.toFixed(2)),g&&y(g,`${Math.round(c.captionScale*100)}%`),_&&(_.value=c.ambienceGain.toFixed(2)),x&&y(x,`${Math.round(c.ambienceGain*100)}%`),S&&(S.value=c.effectsGain.toFixed(2)),C&&y(C,`${Math.round(c.effectsGain*100)}%`),w&&(w.value=c.uiGain.toFixed(2)),T&&y(T,`${Math.round(c.uiGain*100)}%`);for(let[e,t]of V)b(t,`aria-pressed`,Math.abs(c.uiScale-e)<.01?`true`:`false`);for(let[e,t]of J)b(t,`aria-pressed`,c[e]?`true`:`false`);let n=c.surveyAimAssist??`off`;if(I){let e=R(n);y(I,e>0?`${e}° snap`:`Off`)}for(let[e,t]of Y)b(t,`aria-pressed`,e===n?`true`:`false`);let r=c.oneHandedPreset??`standard`;for(let[e,t]of X)b(t,`aria-pressed`,e===r?`true`:`false`);if(L){let e=F.find(e=>e.id===r);y(L,e?.hint??``)}t&&B&&y(B,t)}function Q(e,t){if(!o){c=G({...c,...e}),q($(r),c),Z(t);try{n.dispatchEvent(new CustomEvent(O,{detail:c}))}catch{}}}function ae(){if(!f)return;if(f.open||f.hasAttribute(`open`)){if(typeof f.close==`function`&&f.open)try{f.close()}catch{f.removeAttribute(`open`)}else f.removeAttribute(`open`)}let e=l;l=null,!o&&e?.isConnected&&typeof e.focus==`function`&&e.focus()}function oe(){if(!o&&f&&!f.open){l=n.activeElement??u;try{t?.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{t?.releaseGameInput?.()}catch{}if(f.isConnected&&typeof f.showModal==`function`)try{f.showModal()}catch{f.setAttribute(`open`,``)}else f.setAttribute(`open`,``)}}function se(e,t,n,r,i,a){let o=v(`span`,{class:`aw-a11y-val`},`100%`),s=v(`label`,{class:`aw-a11y-label`,for:t},e),c=v(`input`,{id:t,type:`range`,class:`aw-a11y-range`,min:String(n),max:String(r),step:String(i)});return c.addEventListener(`input`,()=>a(Number(c.value))),{row:v(`div`,void 0,v(`div`,{class:`aw-a11y-row`},s,o),c),input:c,valEl:o}}function ce(){if(i)return;i=!0,a=ne(n),d=v(`span`,void 0,`A11y · 100%`),u=v(`button`,{type:`button`,class:`aw-a11y-open`,"aria-label":`Open Accessibility and Comfort settings`},d),u.addEventListener(`click`,()=>oe());let t=v(`button`,{type:`button`,class:`aw-a11y-close`,"aria-label":`Close accessibility settings`},`Close`);t.addEventListener(`click`,()=>ae());let r=v(`button`,{type:`button`,class:`aw-a11y-reset`,"aria-label":`Reset accessibility defaults`},`Reset`);r.addEventListener(`click`,()=>{Q(z,`Accessibility defaults restored.`)});let o=se(`UI Scale (75% – 200%)`,`aw-a11y-ui-scale`,k,2,A,e=>{let t=H(e);Q({uiScale:t},`UI scale ${Math.round(t*100)} percent`)});p=o.input,m=o.valEl;let s=v(`div`,{class:`aw-a11y-presets`,role:`group`,"aria-label":`UI Scale Presets`});for(let e of N){let t=v(`button`,{type:`button`,class:`aw-a11y-preset`,"data-scale":String(e),"aria-pressed":`false`},`${Math.round(e*100)}%`);t.addEventListener(`click`,()=>{Q({uiScale:e},`UI scale ${Math.round(e*100)} percent`)}),V.set(e,t),s.appendChild(t)}let l=se(`Caption Text Size`,`aw-a11y-caption-scale`,j,M,.05,e=>{Q({captionScale:U(e)})});h=l.input,g=l.valEl;let y=v(`div`,{class:`aw-a11y-toggles`});for(let[e,t]of[[`highContrast`,`High-Contrast Scrim`],[`reducedMotion`,`Reduce Motion`],[`softenFlashes`,`Soften Flashes (< 3 Hz)`],[`monoAudio`,`Mono Audio Output`]]){let n=v(`button`,{type:`button`,class:`aw-a11y-toggle`,"data-pref":e,"aria-pressed":`false`},t);n.addEventListener(`click`,()=>{let n=!c[e];Q({[e]:n},`${t} ${n?`enabled`:`disabled`}`)}),J.set(e,n),y.appendChild(n)}let b=se(`Ambience Audio Level`,`aw-a11y-amb-gain`,0,1,.05,e=>Q({ambienceGain:W(e)}));_=b.input,x=b.valEl;let E=se(`Effects Audio Level`,`aw-a11y-eff-gain`,0,1,.05,e=>Q({effectsGain:W(e)}));S=E.input,C=E.valEl;let D=se(`UI Cues Audio Level`,`aw-a11y-ui-gain`,0,1,.05,e=>Q({uiGain:W(e)}));w=D.input,T=D.valEl;let O=v(`button`,{type:`button`,class:`aw-a11y-toggle`,"data-pref":`holdToToggleInput`,"aria-pressed":`false`},`Toggle Sprint & Survey (instead of Hold)`);O.addEventListener(`click`,()=>{let e=!c.holdToToggleInput;Q({holdToToggleInput:e},`Toggle sprint and survey ${e?`enabled`:`disabled`}`)}),J.set(`holdToToggleInput`,O),I=v(`span`,{class:`aw-a11y-val`},`Off`);let R=v(`div`,{class:`aw-a11y-presets`,role:`group`,"aria-label":`Survey Aim-Assist Snap Radius`});for(let e of P){let t=v(`button`,{type:`button`,class:`aw-a11y-preset`,"data-survey-assist":e.id,"aria-pressed":`false`},e.label);t.addEventListener(`click`,()=>{Q({surveyAimAssist:e.id},`Survey aim-assist set to ${e.label}`)}),Y.set(e.id,t),R.appendChild(t)}let G=v(`div`,{class:`aw-a11y-presets`,role:`group`,"aria-label":`One-Handed Keyboard Preset`});for(let e of F){let t=v(`button`,{type:`button`,class:`aw-a11y-preset`,"data-one-handed":e.id,"aria-pressed":`false`},e.label);t.addEventListener(`click`,()=>{Q({oneHandedPreset:e.id},`Keyboard preset set to ${e.label}`)}),X.set(e.id,t),G.appendChild(t)}L=v(`p`,{class:`aw-a11y-hint`},F[0]?.hint??``);let ee=v(`div`,{class:`aw-a11y-section`},v(`h3`,{class:`aw-a11y-section-title`},`Motor & Input`),O,v(`div`,{class:`aw-a11y-row`},v(`span`,{class:`aw-a11y-label`},`Survey Aim-Assist Snap Radius`),I),R,v(`span`,{class:`aw-a11y-label`},`One-Handed Keyboard Preset`),G,L);B=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),f=n.createElement(`dialog`),f.className=`aw-a11y-dialog`,f.setAttribute(`aria-label`,`Accessibility and Comfort Settings`),f.appendChild(v(`div`,{class:`aw-a11y-head`},v(`h2`,{class:`aw-a11y-title`},`Accessibility & Comfort`),v(`div`,{class:`aw-a11y-head-actions`},r,t))),f.appendChild(v(`p`,{class:`aw-a11y-sub`},`UI scaling, high-contrast scrim boost, motion & flash safety, audio clarity, and motor controls.`)),f.appendChild(v(`div`,{class:`aw-a11y-section`},o.row,s)),f.appendChild(v(`div`,{class:`aw-a11y-section`},y)),f.appendChild(ee),f.appendChild(v(`div`,{class:`aw-a11y-section`},l.row,b.row,E.row,D.row)),f.addEventListener(`cancel`,e=>{e.preventDefault(),ae()}),e.appendChild(u),e.appendChild(f),e.appendChild(B)}function le(t){o||(s=t.active,t.preferences&&(c=G({...c,...t.preferences})),s?(ce(),e.hidden=!1,Z(),t.openDialog===!0?oe():t.openDialog===!1&&ae()):(ae(),e.hidden=!0))}function ue(e){if(o||!e||typeof e!=`object`)return;let t=ee(e.detail);t&&le(t)}try{n.addEventListener(E,ue)}catch{}try{n.dispatchEvent(new CustomEvent(D))}catch{}return{applySnapshot:le,getPreferences:()=>c,render(){},destroy(){if(!o){o=!0,i=!1;try{n.removeEventListener(E,ue)}catch{}ae(),e.replaceChildren(),e.hidden=!0,a&&(a=!1,re(n)),u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,I=null,L=null,B=null,V.clear(),J.clear(),Y.clear(),X.clear(),l=null}}}}var oe={id:`a11y-settings`,area:`bottom-left`,order:74,mount({el:e,api:t}){return ae(e,t)}},se;function ce(e){let t=e.indexOf(`.`),n=t===-1?e.length:t,r=+(e[0]===`-`);if(n-r<=3)return e;let i=e.slice(0,r),a=r+((n-r)%3||3);for(i+=e.slice(r,a);a<n;a+=3)i+=`,${e.slice(a,a+3)}`;return t===-1?i:i+e.slice(t)}function le(e){if(Number.isFinite(e)&&Math.abs(e)<0x38d7ea4c68000){let t=Math.round(e);return ce(String(t===0?0:t))}return e.toExponential(2)}function ue(e){if(e===0)return`0`;let t=Math.abs(e);if(t>=0x38d7ea4c68000)return e.toExponential(2);if(!Number.isFinite(e)||t<1e-4)return se??=new Intl.NumberFormat(`en`,{maximumSignificantDigits:3}),se.format(e);let n=e<0?`-`:``,r=String(t),i=r.indexOf(`.`),a=i===-1?r:r.slice(0,i),o=i===-1?``:r.slice(i+1),s=(a===`0`?``:a)+o,c=0;for(;c<s.length&&s[c]===`0`;)c++;let l=a===`0`?s.slice(c):s;if(l.length<=3)return ce(n+r);let u=a===`0`?-c:a.length,d=Number(l[0]),f=Number(l[1]),p=Number(l[2]),m=0;Number(l[3])>=5&&++p===10&&(p=0,++f===10&&(f=0,++d===10&&(d=1,m=1)));let h=u+m,g=3;h<3&&p===0&&(g=2,h<2&&f===0&&(g=1));let _=[d,f,p],v;return v=h>=g?`${_.slice(0,g).join(``)}${`0`.repeat(h-g)}`:h>0?`${_.slice(0,h).join(``)}.${_.slice(h,g).join(``)}`:`0.${`0`.repeat(-h)}${_.slice(0,g).join(``)}`,ce(n+v)}function de(e){if(!Number.isFinite(e))return`—`;let t=Math.abs(e);return t<1e3?`${ue(e)} m`:t<1e9?`${ue(e/1e3)} km`:`${ue(e/1e9)} million km`}function fe(e){if(!Number.isFinite(e))return`—`;let t=Math.abs(e);return t<120?`${ue(e)} s`:t<7200?`${ue(e/60)} min`:t<259200?`${ue(e/3600)} h`:`${ue(e/86400)} days`}function pe(e){if(!Number.isFinite(e))return`—`;if(Math.abs(e)>=0x38d7ea4c68000)return`${e.toExponential(2)} g`;let t=Number(e.toFixed(2));return`${t===0?0:t} g`}function me(e){return!Number.isFinite(e)||e<=0?`paused`:`×${e<10?Number(e.toFixed(1)):le(e)}`}function he(e){if(!Number.isFinite(e))return`00:00`;let t=e>=0&&e<1?e===0?0:e:(e%1+1)%1,n=Math.round(t*24*60)%1440,r=Math.floor(n/60),i=n%60;return`${String(r).padStart(2,`0`)}:${String(i).padStart(2,`0`)}`}function ge(e){if(!Number.isFinite(e))return`—`;let t=e===0?0:e;if(Math.abs(t)>=0x38d7ea4c68000)return`${t.toExponential(2)} ms`;let n=Math.abs(t)<10?t.toFixed(2):t.toFixed(1);return n===`-0.00`?`0.00 ms`:n===`-0.0`?`0.0 ms`:`${n} ms`}function _e(e){if(!Number.isFinite(e))return`—`;let t=Math.max(0,e);return t<1e9?`${(t/1e6).toFixed(+(t<1e7))} MB`:t>=0x38d7ea4c68000?`${(t/1e9).toExponential(2)} GB`:`${(t/1e9).toFixed(2)} GB`}function ve(e){if(!Number.isFinite(e))return 1;let t=10**Math.min(5,Math.max(0,e)),n=10**Math.floor(Math.log10(t)+1e-9),r=t/n;return Math.min(1e5,Math.max(1,(r<1.75?1:r<3.75?2.5:r<7.5?5:10)*n))}function ye(e){if(!Number.isFinite(e)||e<=1)return 0;let t=Math.min(5,Math.max(0,Math.log10(e)));return t===0?0:t}var be=Math.PI*2,xe=1e-4,Se=0xe8d4a51000;function Ce(e,t){return t!==void 0&&Number.isFinite(t)&&t>0?t:Number.isFinite(e)&&e>0?be*e:0}function we(e){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e;return Object.hasOwn(t,`ts0`)&&Object.hasOwn(t,`s`)&&Object.hasOwn(t,`u`)&&Object.hasOwn(t,`h`)&&typeof t.ts0==`number`&&typeof t.s==`number`&&typeof t.u==`number`&&typeof t.h==`number`&&Number.isFinite(t.ts0)&&Number.isFinite(t.s)&&Number.isFinite(t.u)&&Number.isFinite(t.h)}function Te(e,n,i){if(Math.abs(e.ts0)<Se&&Math.abs(n.ts0)<Se)try{let r=t(e,n,i);if(Number.isFinite(r))return r}catch{}let a=i/64;if(!(a>0)||!Number.isFinite(a))return NaN;let o=r(e.ts0,a),s=r(n.ts0,a),c=(r(s-o+a*.5,a)-a*.5)*64+(n.s-e.s);return Number.isFinite(c)?r(c+i*.5,i)-i*.5:NaN}function Ee(e,t,i,a,o){if(Math.abs(e)<Se)try{let r=n({ts0:e,s:t,u:i,h:a},o);if(we(r))return r}catch{}let s=o/64;if(!(s>0)||!Number.isFinite(s))return null;let c=r(e,s),l=r(c+t/64,s);if(!Number.isFinite(l))return null;let u=Math.floor(l),d=(l-u)*64;u>=0&&u<s||(u=0,d=0);let f={ts0:u,s:d,u:i,h:a};return we(f)?f:null}function De(e,t,n,r,i,a,o,s=34){let c=Number.isFinite(i)&&i>1?i:1,l=Number.isFinite(a)&&a>1?a:1,u=c*.5,d=l*.5,f=Ce(n,r);if(!(f>0)||!e||!we(e.pos)||!we(t)||!Number.isFinite(e.yaw)||!Number.isFinite(e.pitch))return o.x=u,o.y=d,o.distanceM=NaN,o.offScreen=!0,o.behind=!0,o.arrowDeg=0,o;let p=f/be,m=Te(e.pos,t,f);if(!Number.isFinite(m))return o.x=u,o.y=d,o.distanceM=NaN,o.offScreen=!0,o.behind=!0,o.arrowDeg=0,o;let h=p>0?m/p:0,g=Math.sin(h),_=Math.sin(h*.5),v=p-t.h,y=v*g,b=t.u-e.pos.u,x=t.h-e.pos.h+2*v*_*_;if(o.distanceM=Math.hypot(y,b,x),!Number.isFinite(o.distanceM))return o.x=u,o.y=d,o.distanceM=NaN,o.offScreen=!0,o.behind=!0,o.arrowDeg=0,o;let S=Math.cos(e.yaw),C=Math.sin(e.yaw),w=Math.cos(e.pitch),T=Math.sin(e.pitch),E=w*S*y+w*C*b+x*T,D=y*-C+b*S,O=y*(-T*S)+b*(-T*C)+x*w,k=c/l,A=Number.isFinite(e.fovRad)?e.fovRad:1.2,j=1/Math.tan(Math.min(Math.PI-.05,Math.max(.05,A))*.5),M=j/k,N=Math.max(0,Math.min(Number.isFinite(s)?s:34,u,d)),P=Math.max(0,u-N),F=Math.max(0,d-N),I=E<=xe;if(o.behind=I,!I){let e=M*D/E*u+u,t=d-j*O/E*d;if(Number.isFinite(e)&&Number.isFinite(t)&&e>=N&&e<=c-N&&t>=N&&t<=l-N)return o.x=e,o.y=t,o.offScreen=!1,o.arrowDeg=0,o}let L=M*D*u,R=-j*O*d;if(!Number.isFinite(L)||!Number.isFinite(R)){let e=Math.atan2(-O,D);L=Number.isFinite(e)?Math.cos(e):0,R=Number.isFinite(e)?Math.sin(e):1}Math.abs(L)<1e-12&&Math.abs(R)<1e-12&&(L=0,R=1);let z=P>0?Math.abs(L)/P:0,B=F>0?Math.abs(R)/F:0,V=Math.max(z,B);return V>0&&Number.isFinite(V)?(o.x=u+L/V,o.y=d+R/V):(o.x=u,o.y=d),o.offScreen=!0,o.arrowDeg=Math.atan2(R,L)*180/Math.PI,o}function Oe(e,t,n,i){if(!e||!Number.isFinite(t)||t<0||!we(e.pos)||!Number.isFinite(e.yaw)||!Number.isFinite(e.pitch))return null;let a=Ce(n,i);if(!(a>0))return null;let o=a/be,s=Math.cos(e.pitch),c=s*Math.cos(e.yaw),l=s*Math.sin(e.yaw),u=Math.sin(e.pitch);if(t<Math.max(2e3,Math.min(5e4,o*.01))){let n=e.pos.s+c*t,r=e.pos.u+l*t,i=e.pos.h+u*t;return!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)?null:Ee(e.pos.ts0,n,r,i,a)}let d=o-e.pos.h,f=t*c,p=d-t*u,m=Math.atan2(f,p),h=Math.hypot(f,p);if(!Number.isFinite(m)||!Number.isFinite(h))return null;let g=a/64;if(!(g>0)||!Number.isFinite(g))return null;let _=r(e.pos.ts0,g),v=r(_+e.pos.s/64+m/be*g,g);if(!Number.isFinite(v))return null;let y=Math.floor(v),b=(v-y)*64;y>=0&&y<g||(y=0,b=0);let x=e.pos.u+l*t,S=o-h;return!Number.isFinite(x)||!Number.isFinite(S)?null:{ts0:y,s:b,u:x,h:S}}var ke=`arcward:signal-cairns`,Ae=`arcward:signal-cairns-action`,je=`arcward:signal-cairns-ready`,Me=12,Ne=[`here`,`spinward`,`antispinward`,`port`,`starboard`,`up`,`down`],Pe=[`water`,`shelter`,`passage`,`overlook`,`hatch`,`ruin`,`hazard`,`camp`,`cascade`],Fe=[`near`,`40m`,`200m`,`1km`,`far`],Ie=[`relay`,`compass`,`arch`,`wave`,`ridge`,`star`,`gate`,`eye`],Le=Object.freeze({direction:`here`,subject:`overlook`,distance:`near`,glyph:`compass`}),Re=new Map([[`here`,`Here`],[`spinward`,`Spinward`],[`antispinward`,`Anti-spinward`],[`port`,`Port rimward`],[`starboard`,`Starboard rimward`],[`up`,`Higher up`],[`down`,`Lower down`]]),ze=new Map([[`water`,`Fresh water`],[`shelter`,`Shelter`],[`passage`,`Clear passage`],[`overlook`,`Overlook`],[`hatch`,`Buried hatch`],[`ruin`,`Builder ruin`],[`hazard`,`Steep hazard`],[`camp`,`Rest spot`],[`cascade`,`Cascade`]]),Be=new Map([[`near`,`Nearby`],[`40m`,`40 m`],[`200m`,`200 m`],[`1km`,`1 km`],[`far`,`Far ahead`]]),Ve=new Map([[`relay`,`Relay`],[`compass`,`Compass`],[`arch`,`Arch`],[`wave`,`Wave`],[`ridge`,`Ridge`],[`star`,`Star`],[`gate`,`Gate`],[`eye`,`Eye`]]);function He(e){return Re.get(e)??`Here`}function Ue(e){return ze.get(e)??`Overlook`}function We(e){return Be.get(e)??`Near`}function Ge(e){return Ve.get(e)??`Compass`}function Ke(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function qe(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Je(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return t;let i=Math.max(n,Math.min(r,e));return i===0?0:i}function Ye(e,t=160){if(typeof e!=`string`)return``;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}return n}function Xe(e){if(!Ke(e))return!1;for(let t of[`direction`,`subject`,`distance`,`glyph`])if(!Object.hasOwn(e,t))return!1;let t=e;return typeof t.direction==`string`&&Re.has(t.direction)&&typeof t.subject==`string`&&ze.has(t.subject)&&typeof t.distance==`string`&&Be.has(t.distance)&&typeof t.glyph==`string`&&Ve.has(t.glyph)}function Ze(e){let t=Xe(e)?e:Le;return`${He(t.direction)} · ${Ue(t.subject)} · ${We(t.distance)} · [${Ge(t.glyph)}]`}function Qe(e){let t=Je(e,0,0,1);return t<.34?`Fresh`:t<.75?`Settled`:`Weathered`}function $e(e,t){let n=Je(e,0,0,1);return Math.round((1-(1-(t===`beacon`?.72:.68))*n)*100)/100}var et=Object.freeze({trail:0,maxTrail:64,beacon:0,maxBeacon:16});function tt(e){let t=Math.round(Je(e,0,0,1)*100);return t===0?0:t}function nt(e){if(!Ke(e))return null;let t=qe(e,`ts0`),n=qe(e,`s`),r=qe(e,`u`),i=qe(e,`h`);return typeof t!=`number`||!Number.isFinite(t)||typeof n!=`number`||!Number.isFinite(n)||typeof r!=`number`||!Number.isFinite(r)||typeof i!=`number`||!Number.isFinite(i)?null:{ts0:t===0?0:t,s:n===0?0:n,u:r===0?0:r,h:i===0?0:i}}function rt(e){if(!Ke(e))return null;let t=Ye(qe(e,`id`),64).trim();if(!t)return null;let n=nt(qe(e,`pos`));if(!n)return null;let r=qe(e,`phrase`),i=Xe(r)?r:Le,a={direction:i.direction,subject:i.subject,distance:i.distance,glyph:i.glyph},o=Ye(qe(e,`label`)),s=qe(e,`distanceM`),c=Ye(qe(e,`permalink`),512),l=Ye(qe(e,`author`),64);return{id:t,kind:qe(e,`kind`)===`beacon`?`beacon`:`trail`,pos:n,phrase:a,label:o.length>0?o:Ze(a),patina:Je(qe(e,`patina`),0,0,1),distanceM:Je(s,NaN,0,Number.MAX_VALUE),permalink:c,author:l}}function it(e){if(!Ke(e))return;let t=et,n=2**53-1;return{trail:Je(qe(e,`trail`),t.trail,0,n),maxTrail:Je(qe(e,`maxTrail`),t.maxTrail,0,n),beacon:Je(qe(e,`beacon`),t.beacon,0,n),maxBeacon:Je(qe(e,`maxBeacon`),t.maxBeacon,0,n)}}function at(e){if(e===null)return null;if(!Ke(e))return;let t=Ye(qe(e,`text`)),n=qe(e,`nonce`),r={kind:qe(e,`kind`)===`error`?`error`:`info`,text:t};return typeof n==`number`&&Number.isFinite(n)&&(r.nonce=n===0?0:n),r}function ot(e){if(e===void 0)return;if(!Ke(e))return null;let t=Ye(qe(e,`label`));return{kind:qe(e,`kind`)===`beacon`?`beacon`:`trail`,label:t}}function st(e){if(!Ke(e))return null;let t={active:qe(e,`active`)===!0},n=qe(e,`openComposerNonce`);typeof n==`number`&&Number.isFinite(n)&&(t.openComposerNonce=n===0?0:n);let r=qe(e,`cairns`);if(Array.isArray(r)){let e=[];for(let t=0;t<r.length&&e.length<256;t++){let n=rt(r[t]);n&&e.push(n)}t.cairns=e}let i=it(qe(e,`counts`));i&&(t.counts=i);let a=at(qe(e,`statusMessage`));a!==void 0&&(t.statusMessage=a);let o=ot(qe(e,`arrivalPreview`));o!==void 0&&(t.arrivalPreview=o);let s=qe(e,`readView`);return s===null?t.readView=null:typeof s==`function`&&(t.readView=s),t}var ct=`arcward:physical-artifacts`,lt=`arcward:physical-artifacts-action`,ut=`arcward:physical-artifacts-ready`,dt=12,ft=[{id:`pentatonic`,label:`Pentatonic`},{id:`dorian`,label:`Dorian`},{id:`lydian`,label:`Lydian`},{id:`harmonic`,label:`Harmonic`}],pt=[{id:`brass`,label:`Brass`},{id:`glass`,label:`Glass`},{id:`stone`,label:`Stone`},{id:`reed`,label:`Reed`}],mt={pentatonic:`Pentatonic`,dorian:`Dorian`,lydian:`Lydian`,harmonic:`Harmonic`},ht={brass:`Brass`,glass:`Glass`,stone:`Stone`,reed:`Reed`},gt=new Set(ft.map(e=>e.id)),_t=new Set(pt.map(e=>e.id));function vt(e){return typeof e==`string`&&gt.has(e)}function yt(e){return typeof e==`string`&&_t.has(e)}function bt(e,t){let n=vt(e)?e:`pentatonic`,r=yt(t)?t:`brass`;return`${mt[n]} · ${ht[r]} Chime`}function xt(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0 m drifted`;let t=Math.min(e,1e9);return Math.round(t)>=1e3?`${(t/1e3).toFixed(2)} km drifted`:`${Math.round(t)} m drifted`}function St(e,t){return Number((1-(typeof e==`number`&&Number.isFinite(e)?Math.min(1,Math.max(0,e)):0)*(1-(t===`chime`?.72:.68))).toFixed(3))}function Ct(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function wt(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Tt(e){return e===0?0:e}function Et(e,t=160){if(typeof e!=`string`)return``;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}return n}function Dt(e){if(typeof e==`number`&&Number.isFinite(e))return Tt(Math.max(0,e))}function Ot(e){return e===`bottle`||e===`chime`}function kt(e){if(!Ct(e))return null;let t={ts0:0,s:0,u:0,h:0};for(let n of[`ts0`,`s`,`u`,`h`]){let r=wt(e,n);if(typeof r!=`number`||!Number.isFinite(r))return null;t[n]=Tt(r)}return t}function At(e){if(!Ct(e))return null;let t=Et(wt(e,`id`),64).trim();if(!t)return null;let n=wt(e,`kind`);if(!Ot(n))return null;let r=kt(wt(e,`pos`));if(!r)return null;let i=wt(e,`label`),a=typeof i==`string`?Et(i):n===`bottle`?`River Bottle`:`Wind Chime`,o=Et(wt(e,`author`),64),s=Dt(wt(e,`patina`)),c={id:t,kind:n,pos:r,label:a,distanceM:Dt(wt(e,`distanceM`))??NaN,patina:s===void 0?0:Math.min(1,s),author:o},l=wt(e,`stateLabel`);typeof l==`string`&&(c.stateLabel=Et(l));let u=wt(e,`originLabel`);typeof u==`string`&&(c.originLabel=Et(u));let d=Dt(wt(e,`traveledM`));d!==void 0&&(c.traveledM=d);let f=wt(e,`bottleState`);(f===`drifting`||f===`beached`)&&(c.bottleState=f);let p=wt(e,`audible`);typeof p==`boolean`&&(c.audible=p);let m=wt(e,`waypointActive`);return typeof m==`boolean`&&(c.waypointActive=m),c}var jt={bottle:0,maxBottle:32,chime:0,maxChime:32};function Mt(e){if(Ct(e))return{bottle:Dt(wt(e,`bottle`))??jt.bottle,maxBottle:Dt(wt(e,`maxBottle`))??jt.maxBottle,chime:Dt(wt(e,`chime`))??jt.chime,maxChime:Dt(wt(e,`maxChime`))??jt.maxChime}}function Nt(e){if(!Ct(e))return null;let t=wt(e,`kind`),n=wt(e,`label`);return!Ot(t)||typeof n!=`string`?null:{kind:t,label:Et(n)}}function Pt(e){if(e===null)return null;if(!Ct(e))return;let t=wt(e,`nonce`),n=wt(e,`kind`),r=wt(e,`text`);if(typeof t==`number`&&Number.isFinite(t)&&!(n!==`info`&&n!==`error`||typeof r!=`string`))return{nonce:Tt(t),kind:n,text:Et(r)}}function Ft(e){if(!Ct(e))return null;let t={active:wt(e,`active`)===!0},n=wt(e,`artifacts`);if(Array.isArray(n)){let e=[];for(let t=0;t<n.length&&e.length<256;t++){let r=At(n[t]);r&&e.push(r)}t.artifacts=e}let r=Mt(wt(e,`counts`));r&&(t.counts=r);let i=wt(e,`arrivalPreview`);i!==void 0&&(t.arrivalPreview=Nt(i));let a=wt(e,`openComposerNonce`);typeof a==`number`&&Number.isFinite(a)&&(t.openComposerNonce=Tt(a));let o=Pt(wt(e,`status`));o!==void 0&&(t.status=o);let s=wt(e,`audibleChimeId`);s===null?t.audibleChimeId=null:typeof s==`string`&&(t.audibleChimeId=Et(s,64));let c=wt(e,`muted`);typeof c==`boolean`&&(t.muted=c);let l=wt(e,`readView`);return l===null?t.readView=null:typeof l==`function`&&(t.readView=l),t}var It=e({ARTIFACTS_CSS:()=>Rt,default:()=>Wt}),Lt=`http://www.w3.org/2000/svg`,Rt=`
.aw-panel.aw-p-artifacts {
  width: auto;
  max-width: min(24em, calc(100dvw - 24px));
  padding: 0.48em 0.64em;
  display: flex;
  flex-direction: column;
  gap: 0.45em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
}
.aw-artifact-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  flex-wrap: wrap;
}
.aw-artifact-open-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-artifact-badge {
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-artifact-kbd {
  font-size: 0.78em;
  padding: 0.08em 0.36em;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.12);
  color: var(--aw-dim);
  font-family: inherit;
}
.aw-artifact-arrival {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  font-size: 0.84em;
  color: var(--aw-text);
  padding: 0.34em 0.56em;
  border-radius: var(--aw-control-radius);
  background: rgb(10 13 20 / 0.92);
  border: 1px solid var(--aw-accent);
}
.aw-artifact-arrival[hidden] { display: none; }
.aw-artifact-markers-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 2;
}
.aw-artifact-markers-layer[hidden],
.aw-panel.aw-p-artifacts[hidden],
.aw-ui.aw-clean .aw-artifact-markers-layer,
html.aw-clean .aw-artifact-markers-layer,
body.aw-clean .aw-artifact-markers-layer,
body:has(.aw-ui.aw-clean) .aw-artifact-markers-layer,
.aw-clean .aw-artifact-markers-layer,
html.aw-clean .aw-panel.aw-p-artifacts,
body.aw-clean .aw-panel.aw-p-artifacts,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-artifacts,
.aw-ui.aw-clean .aw-panel.aw-p-artifacts,
.aw-clean .aw-panel.aw-p-artifacts {
  display: none;
}
.aw-ui button.aw-artifact-marker,
.aw-artifact-marker {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.36em;
  max-width: 21em;
  min-height: 28px;
  padding: 0.24em 0.58em;
  border-radius: 999px;
  background: rgb(10 13 20 / 0.92);
  border: 1px solid rgb(134 226 206 / 0.72);
  color: var(--aw-text);
  font-size: 0.84em;
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.52);
  will-change: transform;
}
.aw-ui button.aw-artifact-marker:hover:not(:disabled),
.aw-artifact-marker:hover:not(:disabled) {
  background: rgb(16 22 34 / 0.96);
  border-color: var(--aw-accent);
}
.aw-ui button.aw-artifact-marker[hidden],
.aw-artifact-marker[hidden] { display: none; }
.aw-ui button.aw-artifact-marker[data-kind="chime"],
.aw-artifact-marker[data-kind="chime"] {
  border-color: var(--aw-accent);
}
.aw-ui button.aw-artifact-marker[data-audible="true"],
.aw-artifact-marker[data-audible="true"] {
  box-shadow: 0 0 0 2px rgb(255 200 114 / 0.52), 0 0 14px rgb(255 200 114 / 0.44), 0 2px 10px rgb(0 0 0 / 0.52);
  animation: aw-chime-pulse 1.8s ease-in-out infinite;
}
@keyframes aw-chime-pulse {
  0%, 100% { box-shadow: 0 0 0 2px rgb(255 200 114 / 0.42), 0 0 10px rgb(255 200 114 / 0.3), 0 2px 10px rgb(0 0 0 / 0.52); }
  50% { box-shadow: 0 0 0 4px rgb(255 200 114 / 0.65), 0 0 18px rgb(255 200 114 / 0.55), 0 2px 10px rgb(0 0 0 / 0.52); }
}
.aw-artifact-marker:focus-visible,
.aw-artifact-open-btn:focus-visible,
.aw-artifact-arrival button:focus-visible,
.aw-artifact-inspector button:focus-visible,
.aw-artifact-kind-btn:focus-visible,
.aw-artifact-submit:focus-visible,
.aw-artifact-cancel:focus-visible,
.aw-artifact-field select:focus-visible {
  outline: 2px solid var(--aw-accent);
  outline-offset: 2px;
}
.aw-artifact-icon,
.aw-artifact-arrow {
  flex: 0 0 auto;
  width: 0.92em;
  height: 0.92em;
  color: var(--aw-accent);
}
.aw-artifact-marker[data-kind="bottle"] .aw-artifact-icon {
  color: #8ce4d2;
}
.aw-artifact-icon[hidden],
.aw-artifact-arrow[hidden] { display: none; }
.aw-artifact-marker-label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--aw-text);
}
.aw-artifact-marker-dist {
  flex: 0 0 auto;
  font-size: 0.92em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
}
.aw-artifact-inspector {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  padding: 0.62em 0.74em;
  border-radius: var(--aw-radius);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  border: 1px solid var(--aw-control-line);
  color: var(--aw-text);
  max-width: min(24em, calc(100dvw - 24px));
}
.aw-artifact-inspector[hidden] { display: none; }
.aw-artifact-inspector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-artifact-inspector-kind {
  font-size: 0.76em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-accent);
}
.aw-artifact-inspector-title {
  margin: 0;
  font-size: 0.96em;
  font-weight: 650;
  color: var(--aw-text);
}
.aw-artifact-inspector-meta {
  margin: 0;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-artifact-inspector-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.36em;
}
.aw-artifact-inspector-actions button {
  min-height: 30px;
  font-size: 0.84em;
}
.aw-artifact-dialog {
  width: min(28em, calc(100dvw - 24px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 1em 1.12em;
  border-radius: var(--aw-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  color: var(--aw-text);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.68);
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-artifact-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-artifact-dialog::backdrop {
  background: rgb(5 8 14 / 0.62);
}
.aw-artifact-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  margin-bottom: 0.7em;
}
.aw-artifact-dialog-title {
  margin: 0;
  font-size: 1.04em;
  font-weight: 700;
  color: var(--aw-text);
}
.aw-artifact-form {
  display: flex;
  flex-direction: column;
  gap: 0.72em;
}
.aw-artifact-kind-group {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45em;
  border: 0;
  margin: 0;
  padding: 0;
}
.aw-ui button.aw-artifact-kind-btn,
.aw-artifact-kind-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.14em;
  padding: 0.5em 0.66em;
  min-height: 44px;
  text-align: left;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-control-bg);
  color: var(--aw-text);
  cursor: pointer;
}
.aw-ui button.aw-artifact-kind-btn[aria-pressed="true"],
.aw-artifact-kind-btn[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: var(--aw-accent-bg);
}
.aw-artifact-kind-sub {
  font-size: 0.8em;
  color: var(--aw-dim);
}
.aw-artifact-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55em;
}
.aw-artifact-grid[hidden] { display: none; }
.aw-artifact-field {
  display: flex;
  flex-direction: column;
  gap: 0.24em;
}
.aw-artifact-field label {
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-artifact-field select {
  min-height: 36px;
  padding: 0.34em 0.52em;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: #141a28;
  color: var(--aw-text);
  font: inherit;
}
.aw-artifact-preview {
  padding: 0.56em 0.72em;
  border-radius: var(--aw-control-radius);
  background: #121826;
  border: 1px solid var(--aw-line);
  color: var(--aw-text);
  font-weight: 600;
}
.aw-artifact-status {
  min-height: 1.3em;
  font-size: 0.86em;
  color: var(--aw-dim);
}
.aw-artifact-status[data-kind="error"] { color: var(--aw-bad); }
.aw-artifact-status[data-kind="info"] { color: var(--aw-good); }
.aw-artifact-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5em;
  margin-top: 0.2em;
}
.aw-ui button.aw-artifact-submit,
.aw-artifact-submit {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  color: var(--aw-text);
  font-weight: 650;
  min-height: 36px;
  padding: 0.36em 0.9em;
}
.aw-ui button.aw-artifact-cancel,
.aw-artifact-cancel {
  min-height: 36px;
  padding: 0.36em 0.8em;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-artifact-marker,
  .aw-ui button.aw-artifact-marker[data-audible="true"],
  .aw-artifact-marker,
  .aw-artifact-marker[data-audible="true"],
  .aw-artifact-dialog,
  .aw-artifact-dialog::backdrop {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-artifact-inspector,
  .aw-artifact-dialog,
  .aw-artifact-arrival,
  .aw-artifact-preview {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ui button.aw-artifact-marker,
  .aw-artifact-marker,
  .aw-ui button.aw-artifact-marker:hover:not(:disabled),
  .aw-artifact-marker:hover:not(:disabled),
  .aw-ui button.aw-artifact-marker[data-kind="chime"],
  .aw-artifact-marker[data-kind="chime"],
  .aw-ui button.aw-artifact-open-btn,
  .aw-artifact-open-btn,
  .aw-artifact-arrival button,
  .aw-artifact-inspector button,
  .aw-ui button.aw-artifact-kind-btn,
  .aw-ui button.aw-artifact-submit,
  .aw-ui button.aw-artifact-cancel,
  .aw-artifact-kind-btn,
  .aw-artifact-submit,
  .aw-artifact-cancel {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    box-shadow: none;
  }
  .aw-artifact-marker-label,
  .aw-artifact-marker-dist,
  .aw-artifact-kind-sub {
    color: inherit;
  }
  .aw-ui button.aw-artifact-kind-btn[aria-pressed="true"],
  .aw-artifact-kind-btn[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-artifact-field select {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border-color: FieldText;
  }
  .aw-artifact-icon,
  .aw-artifact-arrow,
  .aw-artifact-badge,
  .aw-artifact-inspector-kind {
    color: Highlight;
  }
  .aw-ui button.aw-artifact-marker[data-audible="true"],
  .aw-artifact-marker[data-audible="true"] {
    border: 2px solid Highlight;
  }
  .aw-artifact-marker:focus-visible,
  .aw-artifact-open-btn:focus-visible,
  .aw-artifact-arrival button:focus-visible,
  .aw-artifact-inspector button:focus-visible,
  .aw-artifact-kind-btn:focus-visible,
  .aw-artifact-submit:focus-visible,
  .aw-artifact-cancel:focus-visible,
  .aw-artifact-field select:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,zt=Rt;function Bt(e){let t=e.createElementNS(Lt,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-artifact-icon`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(Lt,`polygon`);return n.setAttribute(`points`,`6,1 10.5,6 6,11 1.5,6`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}function Vt(e){let t=e.createElementNS(Lt,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-artifact-arrow`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(Lt,`polygon`);return n.setAttribute(`points`,`10.5,6 2.5,1.8 4.4,6 2.5,10.2`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}function Ht(e){let t=e.activeElement;for(let e=0;e<16&&t?.shadowRoot?.activeElement;e++)t=t.shadowRoot.activeElement;return t instanceof HTMLElement?t:null}var Ut={bottle:0,maxBottle:32,chime:0,maxChime:32},Wt={id:`artifacts`,area:`bottom-left`,order:55,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=l(),s={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:1.2},c={x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0};n.hidden=!0;let u=!1,d=!1,f=!1,p=0,m=0,h=-1,g=null,_=[],x=Ut,C=null,w=!1,T=null,E=`bottle`,D={...Le},O=`pentatonic`,k=`brass`,A=null,j=[],M=null,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,ee=null,K=null,q=null,te=null,J=null,Y=null,X=null,Z=null,Q=null,ne=null,re=null,$=e=>{if(!f)try{typeof CustomEvent==`function`&&i.dispatchEvent(new CustomEvent(lt,{detail:e}))}catch{}},ie=()=>e.readViewSnapshot??g,ae=()=>{let e=ie(),t=!1;try{t=!!e?.(o)}catch{t=!1}return t?(s.pos.ts0=o.ts0,s.pos.s=o.s,s.pos.u=o.u,s.pos.h=o.h,s.yaw=o.yaw,s.pitch=o.pitch,s.fovRad=o.fovRad>0?o.fovRad:1.2,s):null},oe=()=>{p!==0&&a&&(a.cancelAnimationFrame(p),p=0)},se=()=>{H&&W&&Q&&re&&(b(H,`aria-pressed`,String(E===`bottle`)),b(W,`aria-pressed`,String(E===`chime`)),ee&&(ee.hidden=E!==`bottle`),K&&(K.hidden=E!==`chime`),U&&y(U,`${x.bottle}/${x.maxBottle} · river / stream`),G&&y(G,`${x.chime}/${x.maxChime} · dry overlook`),E===`bottle`?(y(Q,`Bottle note: ${Ze(D)}`),y(re,`Drop River Bottle`)):(y(Q,`Chime tuning: ${bt(O,k)}`),y(re,`Hang Wind Chime`)))},ce=()=>{if(!L||!R||!z||!B)return;if(!T){L.hidden=!0;return}let e=_.find(e=>e.id===T);if(!e){T=null,L.hidden=!0;return}L.hidden=!1;let t=Number.isFinite(e.distanceM)?de(e.distanceM):`—`,n=Qe(e.patina);if(e.kind===`bottle`){let r=e.bottleState===`beached`?`Beached bottle`:`Drifting bottle`;y(R,r),y(z,e.label);let i=xt(e.traveledM??0),a=e.originLabel?` · from ${e.originLabel}`:``;y(B,`${t} · ${i}${a} · ${n}`)}else{let r=e.audible||e.id===C?w?` · Audible range (audio muted)`:` · Singing on wind`:``;y(R,`Wind Chime`),y(z,e.label),y(B,`${t} · ${n}${r}`)}},le=t=>{if(u&&V&&!f&&!i.querySelector(`dialog[open]`)){if(t&&(E=t),A=Ht(i)??N,e.releaseGameInput?.(),e.exitPointerLock?.(),ne&&(delete ne.dataset.kind,y(ne,``)),se(),typeof V.showModal==`function`){if(!V.open)try{V.showModal(),V.setAttribute(`aria-modal`,`true`)}catch{V.removeAttribute(`aria-modal`),V.setAttribute(`open`,``)}}else V.removeAttribute(`aria-modal`),V.setAttribute(`open`,``);(E===`bottle`?H:W)?.focus()}},ue=()=>{if(!V)return;if(!V.open&&!V.hasAttribute(`open`)){V.removeAttribute(`aria-modal`),A=null;return}if(V.removeAttribute(`aria-modal`),V.open&&typeof V.close==`function`)try{V.close()}catch{V.removeAttribute(`open`)}else V.removeAttribute(`open`);let e=A;A=null,!f&&e?.isConnected&&typeof e.focus==`function`&&e.focus()},fe=()=>{if(!d||!u||!a)return;let e=a.innerWidth||i.documentElement.clientWidth||1,n=a.innerHeight||i.documentElement.clientHeight||1,r=t.ring.radiusM,o=Ce(r,t.ring.circumferenceM),s=ae(),l=Math.min(j.length,_.length),f=!1;for(let t=0;t<j.length;t++){let i=j[t];if(!i)continue;if(t>=l||!s){i.button.hidden||(i.button.hidden=!0),i.visibleThisFrame=!1,i.sizeDirty=!1;continue}let a=_[t];if(!a){i.visibleThisFrame=!1,i.sizeDirty=!1;continue}i.artifactId=a.id,De(s,a.pos,r,o,e,n,c,34);let u=i.button.hidden;u&&(i.button.hidden=!1,i.halfW=0,i.halfH=0),i.visibleThisFrame=!0,i.projX=c.x,i.projY=c.y,i.projDeg=c.arrowDeg,i.projOff=c.offScreen;let d=!!u||i.halfW===0;i.lastKind!==a.kind&&(i.lastKind=a.kind,i.button.dataset.kind=a.kind);let p=String(!!a.audible||a.id===C);i.lastAudible!==p&&(i.lastAudible=p,i.button.dataset.audible=p),i.lastLabel!==a.label&&(i.lastLabel=a.label,y(i.label,a.label),d=!0);let m=Number.isFinite(c.distanceM)?de(c.distanceM):``;i.lastDist!==m&&(i.lastDist=m,y(i.dist,m),d=!0);let h=String(St(a.patina,a.kind));i.lastOpacity!==h&&(i.lastOpacity=h,i.button.style.opacity=h),i.lastOff!==c.offScreen&&(i.lastOff=c.offScreen,i.button.dataset.offscreen=String(c.offScreen),c.offScreen?(i.arrow.removeAttribute(`hidden`),i.icon.setAttribute(`hidden`,``)):(i.arrow.setAttribute(`hidden`,``),i.icon.removeAttribute(`hidden`)),d=!0),i.sizeDirty=d,d&&(f=!0)}if(f)for(let e=0;e<l;e++){let t=j[e];t?.visibleThisFrame&&t.sizeDirty&&(t.halfW=t.button.offsetWidth*.5,t.halfH=t.button.offsetHeight*.5,t.sizeDirty=!1)}for(let e=0;e<l;e++){let t=j[e];if(!t?.visibleThisFrame)continue;if(!Number.isFinite(t.projX)||!Number.isFinite(t.projY)){t.button.hidden=!0;continue}let n=Math.round(t.projX-t.halfW),r=Math.round(t.projY-t.halfH);if((n!==t.lastX||r!==t.lastY)&&(t.lastX=n,t.lastY=r,t.button.style.transform=`translate3d(${n}px, ${r}px, 0)`),t.projOff){let e=Number.isFinite(t.projDeg)?Math.round(t.projDeg):0;e!==t.lastDeg&&(t.lastDeg=e,t.arrow.style.transform=`rotate(${e}deg)`)}}},pe=()=>{if(p=0,!f&&u&&_.length!==0&&(fe(),!f&&u&&a&&_.length>0&&ie()))try{p=a.requestAnimationFrame(pe)}catch{p=0}},me=()=>{if(f||!u||_.length===0||!ie())oe();else if(p===0&&a)try{p=a.requestAnimationFrame(pe)}catch{p=0}},he=()=>{if(d)return;d=!0;let e=i.createDocumentFragment();e.append(v(`style`,{},zt)),M=v(`div`,{class:`aw-artifact-markers-layer`,role:`region`,"aria-label":`Nearby river bottles and wind chimes`});for(let e=0;e<12;e++){let t=Bt(i),n=Vt(i);n.setAttribute(`hidden`,``);let r=v(`span`,{class:`aw-artifact-marker-label`}),a=v(`span`,{class:`aw-artifact-marker-dist`}),o=v(`button`,{type:`button`,class:`aw-artifact-marker`,hidden:!0,"data-offscreen":`false`},t,n,r,a),s=e;o.addEventListener(`click`,()=>{if(f)return;let e=j[s];e?.artifactId&&(T=T===e.artifactId?null:e.artifactId,ce())}),M.append(o),j.push({button:o,icon:t,arrow:n,label:r,dist:a,artifactId:``,lastX:NaN,lastY:NaN,lastDeg:NaN,lastOff:!1,lastLabel:``,lastDist:``,lastKind:``,lastAudible:``,lastOpacity:``,halfW:0,halfH:0,projX:0,projY:0,projDeg:0,projOff:!1,sizeDirty:!1,visibleThisFrame:!1})}P=v(`span`,{class:`aw-artifact-badge`},`0`),N=v(`button`,{type:`button`,class:`aw-artifact-open-btn`,"aria-keyshortcuts":`y`,title:`Drop a river bottle or hang a wind chime (Y)`},v(`span`,{},`Artifacts`),P,v(`kbd`,{class:`aw-artifact-kbd`,"aria-hidden":`true`},`Y`)),N.addEventListener(`click`,()=>{f||le()});let t=v(`div`,{class:`aw-artifact-bar`},N);I=v(`span`,{class:`aw-artifact-arrival-text`});let r=v(`button`,{type:`button`,"aria-label":`Dismiss shared artifact preview`},`Dismiss`);r.addEventListener(`click`,()=>{$({type:`dismiss-arrival`})}),F=v(`div`,{class:`aw-artifact-arrival`,role:`status`,hidden:!0},I,r),R=v(`span`,{class:`aw-artifact-inspector-kind`});let a=v(`button`,{type:`button`,"aria-label":`Close artifact card`},`Close`);a.addEventListener(`click`,()=>{f||(T=null,ce(),N?.focus())}),z=v(`p`,{class:`aw-artifact-inspector-title`}),B=v(`p`,{class:`aw-artifact-inspector-meta`});let o=v(`button`,{type:`button`},`Track as Waypoint`);o.addEventListener(`click`,()=>{!f&&T&&$({type:`track-waypoint`,id:T})});let s=v(`button`,{type:`button`},`Copy Permalink`);s.addEventListener(`click`,()=>{!f&&T&&$({type:`copy-permalink`,id:T})});let c=v(`button`,{type:`button`},`Remove`);c.addEventListener(`click`,()=>{if(f||!T)return;let e=T;T=null,ce(),$({type:`remove`,id:e})}),L=v(`section`,{class:`aw-artifact-inspector`,hidden:!0,"aria-label":`Artifact details`},v(`div`,{class:`aw-artifact-inspector-head`},R,a),z,B,v(`div`,{class:`aw-artifact-inspector-actions`},o,s,c));let l=S(`artifact-dialog-title`),u=v(`button`,{type:`button`,class:`aw-artifact-cancel`,"aria-label":`Close dialog`},`Close`);u.addEventListener(`click`,()=>{f||ue()}),U=v(`span`,{class:`aw-artifact-kind-sub`}),H=v(`button`,{type:`button`,class:`aw-artifact-kind-btn`,"aria-pressed":`true`},v(`strong`,{},`Drop River Bottle`),U),H.addEventListener(`click`,()=>{f||(E=`bottle`,se())}),G=v(`span`,{class:`aw-artifact-kind-sub`}),W=v(`button`,{type:`button`,class:`aw-artifact-kind-btn`,"aria-pressed":`false`},v(`strong`,{},`Hang Wind Chime`),G),W.addEventListener(`click`,()=>{f||(E=`chime`,se())});let p={here:`Here`,spinward:`Spinward`,antispinward:`Anti-spinward`,port:`Port rimward`,starboard:`Starboard rimward`,up:`Higher up`,down:`Lower down`,water:`Fresh water`,shelter:`Shelter`,passage:`Clear passage`,overlook:`Overlook`,hatch:`Buried hatch`,ruin:`Builder ruin`,hazard:`Steep hazard`,camp:`Rest spot`,cascade:`Cascade`,near:`Nearby`,"40m":`40 m`,"200m":`200 m`,"1km":`1 km`,far:`Far ahead`,relay:`Relay`,compass:`Compass`,arch:`Arch`,wave:`Wave`,ridge:`Ridge`,star:`Star`,gate:`Gate`,eye:`Eye`},m=(e,t,n)=>{let r=S(`artifact-${e}`),i=v(`select`,{id:r});for(let e of n)i.append(v(`option`,{value:e},p[e]??e));return i.value=D[e],i.addEventListener(`change`,()=>{if(f)return;let t={...D,[e]:i.value};Xe(t)&&(D=t,se())}),{wrap:v(`div`,{class:`aw-artifact-field`},v(`label`,{for:r},t),i),select:i}},h=m(`direction`,`Direction`,Ne),g=m(`subject`,`Subject`,Pe),_=m(`distance`,`Distance`,Fe),y=m(`glyph`,`Glyph`,Ie);q=h.select,te=g.select,J=_.select,Y=y.select,ee=v(`div`,{class:`aw-artifact-grid`},h.wrap,g.wrap,_.wrap,y.wrap);let b=S(`artifact-chime-scale`);X=v(`select`,{id:b});for(let e of ft)X.append(v(`option`,{value:e.id},e.label));X.value=O,X.addEventListener(`change`,()=>{if(f)return;let e=X?.value;vt(e)&&(O=e,se())});let x=S(`artifact-chime-material`);Z=v(`select`,{id:x});for(let e of pt)Z.append(v(`option`,{value:e.id},e.label));Z.value=k,Z.addEventListener(`change`,()=>{if(f)return;let e=Z?.value;yt(e)&&(k=e,se())}),K=v(`div`,{class:`aw-artifact-grid`,hidden:!0},v(`div`,{class:`aw-artifact-field`},v(`label`,{for:b},`Scale`),X),v(`div`,{class:`aw-artifact-field`},v(`label`,{for:x},`Material`),Z)),Q=v(`div`,{class:`aw-artifact-preview`,role:`status`,"aria-live":`polite`}),ne=v(`div`,{class:`aw-artifact-status`,role:`status`,"aria-live":`polite`});let C=v(`button`,{type:`button`,class:`aw-artifact-cancel`},`Cancel`);C.addEventListener(`click`,()=>{f||ue()}),re=v(`button`,{type:`submit`,class:`aw-artifact-submit`},`Drop River Bottle`);let w=v(`form`,{class:`aw-artifact-form`},v(`fieldset`,{class:`aw-artifact-kind-group`},H,W),ee,K,Q,ne,v(`div`,{class:`aw-artifact-dialog-actions`},C,re));w.addEventListener(`submit`,e=>{e.preventDefault(),f||$(E===`bottle`?{type:`place-bottle`,phrase:{...D}}:{type:`place-chime`,scale:O,material:k})}),V=v(`dialog`,{class:`aw-artifact-dialog`,"aria-labelledby":l},v(`div`,{class:`aw-artifact-dialog-head`},v(`h2`,{id:l,class:`aw-artifact-dialog-title`},`Physical Artifacts`),u),w),V.addEventListener(`close`,()=>{V?.removeAttribute(`aria-modal`),A=null}),V.addEventListener(`cancel`,e=>{e.preventDefault(),f||ue()}),V.addEventListener(`keydown`,e=>{e.stopPropagation(),f||e.isComposing||e.keyCode===229||e.code===`Escape`&&(e.preventDefault(),ue())}),e.append(t,F,L,V),n.append(e),(n.closest(`.aw-ui`)??i.body).append(M),se()},ge=e=>{if(!f){if(!e.active)u=!1,g=null,n.hidden=!0,M&&(M.hidden=!0),_=[],T=null,oe(),ue();else{if(u=!0,e.readView!==void 0&&(g=e.readView),n.hidden=!1,he(),M&&(M.hidden=!1),e.counts&&(x=e.counts),e.artifacts&&(_=e.artifacts),e.audibleChimeId!==void 0&&(C=e.audibleChimeId),e.muted!==void 0&&(w=e.muted),P&&y(P,String(x.bottle+x.chime)),F&&I){let t=e.arrivalPreview;if(t){let e=t.kind===`bottle`?`Shared River Bottle:`:`Shared Wind Chime:`;y(I,`${e} ${t.label}`),F.hidden=!1}else F.hidden=!0}e.status&&e.status.nonce!==h&&ne&&(h=e.status.nonce,ne.dataset.kind=e.status.kind,y(ne,e.status.text),e.status.kind===`info`&&(r(e.status.text),V?.open&&ue())),e.openComposerNonce!==void 0&&e.openComposerNonce>m&&(m=e.openComposerNonce,le()),q&&(q.value=D.direction),te&&(te.value=D.subject),J&&(J.value=D.distance),Y&&(Y.value=D.glyph),X&&(X.value=O),Z&&(Z.value=k),se(),ce(),fe(),me()}}},_e=e=>{if(f||!e||typeof e!=`object`)return;let t=Ft(e.detail);t&&ge(t)};try{i.addEventListener(ct,_e)}catch{}try{typeof CustomEvent==`function`&&i.dispatchEvent(new CustomEvent(ut))}catch{}return{render(){!f&&u&&fe()},destroy(){if(!f){f=!0,u=!1,g=null,oe();try{i.removeEventListener(ct,_e)}catch{}ue(),M?.remove(),M=null,_=[],T=null,A=null,j.length=0,n.replaceChildren(),n.hidden=!0}}}}},Gt=[`peak`,`ridge`,`canyon`,`basin`,`vista`,`shore`,`waterfall`],Kt={peak:`Peak`,ridge:`Ridge`,canyon:`Canyon`,basin:`Basin`,vista:`Vista`,shore:`Shore`,waterfall:`Waterfall`};function qt(e){let t=``,n=!0;for(let r=0;r<e.length&&t.length<48;r++){let i=e.charCodeAt(r);i===9||i===10||i===13||i===32?n||=(t+=` `,!0):i<32||i>=127&&i<=159||(t+=e.charAt(r),n=!1)}return t.trim()}function Jt(e){if(typeof e!=`string`)return`Feature`;if(Object.hasOwn(Kt,e))return Kt[e];let t=qt(e),n=t[0];return n?n.toUpperCase()+t.slice(1):`Feature`}function Yt(e){return!e||typeof e!=`object`||Array.isArray(e)?`0/0/0`:Number.isSafeInteger(e.i)&&Number.isSafeInteger(e.j)&&Number.isSafeInteger(e.id)?g(e):`${e.i}/${e.j}/${e.id}`}function Xt(e,t){return e===void 0?Array.isArray(t)&&t.includes(`ui-atlas-and-waypoints`):!!e}var Zt=new Set([`textbox`,`searchbox`,`combobox`,`spinbutton`]),Qt=new Set([`range`,`button`,`checkbox`,`radio`,`submit`,`reset`]);function $t(e){if(e&&typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)&&t.length>0)return t[0]??e.target??null}catch{}return e?.target??null}function en(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable===!0)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=typeof t.type==`string`?t.type.toLowerCase():``;return!Qt.has(e)}try{if(typeof t.closest==`function`&&t.closest(`[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]`)!=null)return!0;if(typeof t.getAttribute==`function`){let e=t.getAttribute(`contenteditable`);if(typeof e==`string`){let t=e.trim().toLowerCase();if(t===``||t===`true`||t===`plaintext-only`)return!0}let n=t.getAttribute(`role`);if(typeof n==`string`&&Zt.has(n.trim().toLowerCase()))return!0}}catch{}return!1}function tn(e,t,n,r,i){if(!e||typeof e.addEventListener!=`function`||typeof e.requestAnimationFrame!=`function`||!Number.isInteger(t)||t<0)return{sync(){},destroy(){}};let a=i??(()=>e.navigator?.getGamepads?e.navigator.getGamepads():[]),o=0,s=!1,c=!1,l=()=>{try{return!!n()}catch{return!1}},u=()=>{let e;try{e=a()??[]}catch{return{connected:!1,down:!1}}let n=0;try{n=typeof e.length==`number`&&Number.isFinite(e.length)?Math.floor(e.length):0}catch{return{connected:!1,down:!1}}let r=Math.max(0,Math.min(32,n)),i=!1,o=!1;for(let n=0;n<r;n++)try{let r=e[n];if(!r?.connected||r.mapping!==`standard`)continue;i=!0,r.buttons?.[t]?.pressed&&(o=!0)}catch{}return{connected:i,down:o}},d=()=>{try{o=e.requestAnimationFrame(p)}catch{o=0}},f=()=>{if(o!==0){let t=o;o=0;try{e.cancelAnimationFrame(t)}catch{}}s=!1},p=()=>{if(o=0,c||!l()){s=!1;return}let{connected:e,down:t}=u();if(!e)s=!1;else{if(t&&!s)try{r()}catch{}s=t,!c&&l()&&d()}},m=()=>{if(c||!l()){f();return}let{connected:e,down:t}=u();e?o===0&&(s=t,d()):f()};return e.addEventListener(`gamepadconnected`,m),e.addEventListener(`gamepaddisconnected`,m),{sync:m,destroy(){c||(c=!0,f(),e.removeEventListener(`gamepadconnected`,m),e.removeEventListener(`gamepaddisconnected`,m))}}}function nn(e,t,n,r,i=4){if(!Number.isFinite(e)||e<=0||!Number.isFinite(r)||r<=0)return{start:0,end:0,totalHeightPx:0};let a=Math.floor(e);if(a<=0)return{start:0,end:0,totalHeightPx:0};let o=Math.max(0,Number.isFinite(t)?t:0),s=Math.max(r,Number.isFinite(n)?n:0),c=Number.isFinite(i)&&i>=0?Math.floor(i):4,l=Math.floor(o/r),u=Math.ceil(s/r)+1,d=Math.max(0,Math.min(a,l-c));return{start:d,end:Math.max(d,Math.min(a,l+u+c)),totalHeightPx:a*r}}function rn(e){let t=e?.atMs;return t!==void 0&&Number.isFinite(t)?t:-1/0}function an(e){if(!Array.isArray(e))return[];let t=e.length;if(t<=1)return e;let n=!0,r=!0,i=rn(e[0]);for(let a=1;a<t;a++){let t=rn(e[a]);if(t>=i&&(n=!1),t<i&&(r=!1),i=t,!n&&!r)break}if(n)return e;if(r)return[...e].reverse();let a=Array(t);for(let e=0;e<t;e++)a[e]=e;a.sort((t,n)=>{let r=rn(e[t]),i=rn(e[n]);return i===r?n-t:i>r?1:-1});let o=[];for(let n=0;n<t;n++){let t=e[a[n]];t&&o.push(t)}return o}function on(e,t){if(!Array.isArray(e))return[];if(t===`all`)return e;let n=[];for(let r=0;r<e.length;r++){let i=e[r];i&&i.kind===t&&n.push(i)}return n}function sn(e){if(!Number.isFinite(e)||e<=0)return`0`;let t=String(Math.floor(e));if(t.length<=3||t.includes(`e`)||t.includes(`E`))return t;let n=t.length%3||3,r=t.slice(0,n);for(let e=n;e<t.length;e+=3)r+=`,${t.slice(e,e+3)}`;return r}function cn(e,t){let n=sn(e);return t!==void 0&&Number.isFinite(t)&&t>0?`${n} / ${sn(t)}`:n}var ln=e({ATLAS_CSS:()=>mn,ATLAS_STYLE_ID:()=>pn,default:()=>xn}),un=8,dn=512,fn=96,pn=`aw-atlas-style`,mn=`
.aw-panel.aw-p-atlas {
  width: auto;
  max-width: min(26.5em, calc(100dvw - 24px));
}
.aw-panel.aw-p-atlas.aw-atlas-open {
  position: fixed;
  right: 12px;
  bottom: 12px;
  width: min(26.5em, calc(100dvw - 24px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  z-index: 20;
  background: rgb(10 13 20 / 0.94);
}
.aw-panel.aw-p-atlas[hidden],
html.aw-clean .aw-panel.aw-p-atlas,
body.aw-clean .aw-panel.aw-p-atlas,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-atlas,
.aw-ui.aw-clean .aw-panel.aw-p-atlas,
.aw-clean .aw-panel.aw-p-atlas {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-atlas.aw-atlas-open,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-atlas.aw-atlas-open,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-atlas.aw-atlas-open,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-atlas.aw-atlas-open {
  max-height: calc(100dvh - 328px);
}
.aw-atlas-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-atlas-toggle-count {
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-atlas-sheet {
  display: flex;
  flex-direction: column;
  gap: 0.6em;
  margin-top: 0.55em;
  padding-top: 0.55em;
  border-top: 1px solid var(--aw-line);
}
.aw-atlas-sheet[hidden] { display: none; }
.aw-atlas-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45em;
  margin: 0;
}
.aw-atlas-stat {
  display: flex;
  flex-direction: column;
  gap: 0.1em;
  padding: 0.4em 0.58em;
  border-radius: var(--aw-control-radius);
  background: rgb(255 255 255 / 0.05);
  border: 1px solid var(--aw-line);
}
.aw-atlas-stat dt {
  font-size: 0.74em;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-atlas-stat dd {
  margin: 0;
  font-size: 1.04em;
  font-weight: 650;
  color: var(--aw-text);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.aw-atlas-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3em;
}
.aw-ui button.aw-atlas-filter {
  min-height: max(26px, 1.9em);
  min-width: 26px;
  padding: 0.18em 0.54em;
  font-size: 0.82em;
}
.aw-ui button.aw-atlas-filter[aria-pressed="true"] {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  color: var(--aw-text);
  font-weight: 600;
}
.aw-atlas-viewport {
  position: relative;
  height: min(14.5em, 32dvh);
  min-height: 7em;
  overflow-y: auto;
  border: 1px solid var(--aw-line);
  border-radius: var(--aw-control-radius);
  background: rgb(10 13 20 / 0.72);
}
.aw-atlas-viewport[hidden] { display: none; }
.aw-atlas-spacer {
  position: relative;
  width: 100%;
}
.aw-atlas-item {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  padding: 0.18em 0.25em;
}
.aw-ui button.aw-atlas-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  width: 100%;
  height: 100%;
  min-height: 26px;
  padding: 0.28em 0.56em;
  text-align: start;
  background: rgb(255 255 255 / 0.04);
  border: 1px solid transparent;
  border-radius: var(--aw-control-radius);
  color: var(--aw-text);
}
.aw-ui button.aw-atlas-row:hover:not(:disabled) {
  background: var(--aw-control-hover);
  border-color: var(--aw-control-line);
}
.aw-atlas-row-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}
.aw-atlas-row-name {
  font-weight: 600;
  color: var(--aw-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-atlas-row-meta {
  font-size: 0.79em;
  color: var(--aw-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-atlas-row-action {
  flex: 0 0 auto;
  font-size: 0.78em;
  color: var(--aw-accent);
  font-weight: 600;
}
.aw-atlas-empty {
  margin: 0;
  padding: 1.1em 0.8em;
  text-align: center;
  color: var(--aw-dim);
  border: 1px dashed var(--aw-line);
  border-radius: var(--aw-control-radius);
}
.aw-atlas-empty[hidden] { display: none; }
.aw-atlas-wps {
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  padding-top: 0.45em;
  border-top: 1px solid var(--aw-line);
}
.aw-atlas-wps[hidden] { display: none; }
.aw-atlas-wps h3 {
  margin: 0;
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-atlas-wp-list {
  display: flex;
  flex-direction: column;
  gap: 0.25em;
  max-height: 7.5em;
  overflow-y: auto;
  list-style: none;
  margin: 0;
  padding: 0;
}
.aw-atlas-wp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
  font-size: 0.88em;
}
.aw-atlas-wp-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--aw-text);
}
.aw-ui button.aw-atlas-wp-rm {
  flex: 0 0 auto;
  min-height: max(24px, 1.75em);
  font-size: 0.84em;
}
.aw-panel.aw-p-atlas button:focus-visible,
.aw-ui button.aw-atlas-toggle:focus-visible,
.aw-ui button.aw-atlas-row:focus-visible,
.aw-ui button.aw-atlas-filter:focus-visible,
.aw-ui button.aw-atlas-wp-rm:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-atlas,
  .aw-p-atlas * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-atlas,
  .aw-panel.aw-p-atlas.aw-atlas-open,
  .aw-atlas-stat,
  .aw-atlas-viewport,
  .aw-atlas-empty {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-panel.aw-p-atlas button,
  .aw-ui button.aw-atlas-toggle,
  .aw-ui button.aw-atlas-row,
  .aw-ui button.aw-atlas-row:hover:not(:disabled),
  .aw-ui button.aw-atlas-filter,
  .aw-ui button.aw-atlas-filter:hover:not(:disabled),
  .aw-ui button.aw-atlas-wp-rm,
  .aw-ui button.aw-atlas-wp-rm:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-atlas-filter[aria-pressed="true"],
  .aw-ui button.aw-atlas-filter[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-panel.aw-p-atlas button:disabled,
  .aw-ui button.aw-atlas-toggle:disabled,
  .aw-ui button.aw-atlas-row:disabled,
  .aw-ui button.aw-atlas-filter:disabled,
  .aw-ui button.aw-atlas-wp-rm:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-atlas-toggle-count,
  .aw-atlas-row-name,
  .aw-atlas-row-meta,
  .aw-atlas-row-action {
    color: inherit;
  }
  .aw-panel.aw-p-atlas button:focus-visible,
  .aw-ui button.aw-atlas-toggle:focus-visible,
  .aw-ui button.aw-atlas-row:focus-visible,
  .aw-ui button.aw-atlas-filter:focus-visible,
  .aw-ui button.aw-atlas-wp-rm:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,hn=new WeakMap;function gn(e){let t=hn.get(e)??0;hn.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-atlas-style`))return;let r=e.createElement(`style`);r.id=pn,r.textContent=mn,n.append(r)}function _n(e){let t=hn.get(e)??0,n=Math.max(0,t-1);n===0?(hn.delete(e),e.getElementById(pn)?.remove()):hn.set(e,n)}function vn(e){if(typeof e!=`string`||e.length===0)return``;let t=``,n=!0;for(let r=0;r<e.length&&t.length<fn;r++){let i=e.charCodeAt(r);i===9||i===10||i===13||i===32?n||=(t+=` `,!0):i<32||i>=127&&i<=159||(t+=e.charAt(r),n=!1)}return t.trim()}function yn(e){return!!(e.isComposing||e.keyCode===229)}var bn=[{id:`all`,label:`All`},...Gt.map(e=>({id:e,label:Jt(e)}))],xn={id:`atlas`,area:`bottom-right`,order:5,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=S(`atlas-sheet`),c=v(`span`,{class:`aw-atlas-toggle-count`},`0`),l=v(`button`,{type:`button`,class:`aw-atlas-toggle`,"aria-expanded":`false`,"aria-controls":o,"aria-keyshortcuts":`j Tab`,title:`Toggle atlas panel (J, Tab when cursor is free, pad View)`},`Atlas`,c,v(`kbd`,{"aria-hidden":`true`},`J`)),u=v(`button`,{type:`button`,"aria-label":`Close atlas`,hidden:!0},`Close`),d=v(`div`,{class:`aw-row`},l,v(`span`,{class:`aw-grow`}),u),f=v(`dd`,{},`0`),p=v(`dd`,{},`0`),m=v(`dl`,{class:`aw-atlas-stats`},v(`div`,{class:`aw-atlas-stat`},v(`dt`,{},`Sectors visited`),f),v(`div`,{class:`aw-atlas-stat`},v(`dt`,{},`Features found`),p)),h=`all`,g=bn.map(e=>{let t=v(`button`,{type:`button`,class:`aw-atlas-filter`,"aria-pressed":String(e.id===`all`),"data-kind-filter":e.id},e.label);return t.addEventListener(`click`,()=>{if(!(I||h===e.id)){h=e.id;for(let e of g)b(e,`aria-pressed`,String(e===t));U=!0,C.scrollTop=0,Z(!0)}}),t}),_=v(`div`,{class:`aw-atlas-filters`,role:`group`,"aria-label":`Filter discoveries by kind`},...g),x=v(`div`,{class:`aw-atlas-spacer`,role:`list`,"aria-label":`Discoveries`}),C=v(`div`,{class:`aw-atlas-viewport`,hidden:!0},x),w=v(`p`,{class:`aw-atlas-empty`},`No discoveries recorded on this ring yet.`),T=v(`h3`,{},`Waypoints`),E=v(`ul`,{class:`aw-atlas-wp-list`}),D=v(`div`,{class:`aw-atlas-wps`,hidden:!0},T,E),O=v(`div`,{id:o,class:`aw-atlas-sheet`,hidden:!0},m,_,C,w,D),k=new Map,A=e=>{let t=typeof e.kind==`string`&&e.kind?e.kind:`peak`,n=Number.isFinite(e.nameSeed)?e.nameSeed:0,r=`${t}:${n}`,i=k.get(r);if(i!==void 0)return i;let a;try{a=s(t,n)}catch{a=Jt(t)}return k.size>=dn&&k.clear(),k.set(r,a),a},j=[],M=t=>{let n=j[t];if(n)return n;let i=v(`span`,{class:`aw-atlas-row-name`}),a=v(`span`,{class:`aw-atlas-row-meta`}),o=v(`span`,{class:`aw-atlas-row-action`,"aria-hidden":`true`},`Mark`),s=v(`button`,{type:`button`,class:`aw-atlas-row`},v(`span`,{class:`aw-atlas-row-main`},i,a),o),c=v(`div`,{class:`aw-atlas-item`,role:`listitem`},s),l={item:c,btn:s,name:i,meta:a,entry:null,entryIndex:-1};return s.addEventListener(`click`,()=>{if(I||!l.entry||!e.setWaypoint)return;let t=A(l.entry);try{e.setWaypoint({pos:l.entry.pos,label:t,feature:l.entry.ref})}catch{return}r(`Marked ${t}`)}),s.addEventListener(`keydown`,e=>{if(I||e.key!==`ArrowDown`&&e.key!==`ArrowUp`&&e.key!==`Home`&&e.key!==`End`)return;let t=H.length;if(t===0)return;e.preventDefault();let n=l.entryIndex;n=e.key===`ArrowDown`?Math.min(t-1,l.entryIndex+1):e.key===`ArrowUp`?Math.max(0,l.entryIndex-1):e.key===`Home`?0:t-1,Q(n)}),j.push(l),x.append(c),l},N=!1,P=!1,F=!1,I=!1,L,R,z,B,V=[],H=[],U=!0,W=-1,G=-1,ee=0,K=50,q=0,te=()=>{if(a){let e=Number.parseFloat(a.getComputedStyle(n).fontSize);K=Number.isFinite(e)&&e>0?Math.max(50,Math.round(e*3.85)):50}q=C.clientHeight>0?C.clientHeight:K*6},J=()=>{let e=t.atlas?.entries,n=Array.isArray(e)?e:[];n!==z&&(z=n,V=an(n),U=!0),U&&(U=!1,H=on(V,h),W=-1,G=-1)},Y=()=>{u.hidden?l.focus():u.focus()},X=()=>{let n=t.atlas?.waypoints,r=Array.isArray(n)?n:[];if(r===B)return;B=r;let a=i.activeElement,o=a&&E.contains(a)?[...E.querySelectorAll(`.aw-atlas-wp-rm`)].indexOf(a):-1,s=r.filter(e=>!(!e||typeof e!=`object`||Array.isArray(e))).slice(0,16);if(D.hidden=s.length===0,s.length===0){E.replaceChildren(),o>=0&&F&&Y();return}y(T,`Waypoints (${s.length} / 16)`);let c=i.createDocumentFragment();for(let t of s){let n=vn(t.label)||`Waypoint`,r=[v(`span`,{class:`aw-atlas-wp-name`},n)];if(e.clearWaypoint){let i=v(`button`,{type:`button`,class:`aw-atlas-wp-rm`,"aria-label":`Remove waypoint ${n}`},`Remove`),a=t.id;i.addEventListener(`click`,()=>{if(!I)try{e.clearWaypoint?.(a)}catch{}}),r.push(i)}c.append(v(`li`,{class:`aw-atlas-wp-row`},...r))}if(E.replaceChildren(c),o>=0&&F){let e=[...E.querySelectorAll(`.aw-atlas-wp-rm`)],t=e[Math.min(o,e.length-1)];t?t.focus():Y()}},Z=t=>{if(!F)return;J();let n=j.find(e=>!e.item.hidden&&e.btn===i.activeElement),r=n?n.btn.dataset.featureKey??null:null,a=n?.entryIndex??-1,o=H.length;if(o===0){C.hidden=!0,w.hidden=!1,y(w,h===`all`?`No discoveries recorded on this ring yet.`:`No ${Jt(h).toLowerCase()} discoveries recorded yet.`);for(let e of j)e.item.hidden=!0;W=0,G=0,r!==null&&Y();return}C.hidden=!1,w.hidden=!0,q<=0&&te();let s=q>0?q:K*6,c=nn(o,C.scrollTop,s,K,4);if(!t&&c.start===W&&c.end===G&&K===ee)return;W=c.start,G=c.end,ee=K,x.style.height=`${c.totalHeightPx}px`;let l=c.end-c.start;for(let t=0;t<l;t++){let n=c.start+t,r=H[n];if(!r)continue;let i=M(t),a=A(r),o=Jt(r.kind),s=r.how===`arrived`?`Arrived`:`Surveyed`;i.entry=r,i.entryIndex=n,i.item.hidden=!1,i.item.style.height=`${K}px`,i.item.style.transform=`translateY(${n*K}px)`,i.btn.dataset.featureKey=Yt(r.ref),i.btn.disabled=!e.setWaypoint,b(i.btn,`aria-label`,e.setWaypoint?`Set waypoint on ${a}, ${o}, ${s}`:`${a}, ${o}, ${s}`),y(i.name,a),y(i.meta,`${o} · ${s}`)}for(let e=l;e<j.length;e++){let t=j[e];t&&(t.item.hidden=!0,t.entry=null,t.entryIndex=-1)}if(r!==null){let e=j.find(e=>!e.item.hidden&&e.btn.dataset.featureKey===r);if(e)i.activeElement!==e.btn&&e.btn.focus();else{let e=Math.min(Math.max(0,a),o-1),t=j.find(t=>!t.item.hidden&&t.entryIndex===e);t?t.btn.focus():Y()}}},Q=e=>{let t=e*K,n=C.clientHeight>0?C.clientHeight:K*6;t<C.scrollTop?C.scrollTop=t:t+K>C.scrollTop+n&&(C.scrollTop=t+K-n),Z(!0),j.find(t=>!t.item.hidden&&t.entryIndex===e)?.btn.focus()};C.addEventListener(`scroll`,()=>{I||Z(!1)},{passive:!0});let ne=(t,r=!1)=>{if(!(I||F===t)){if(F=t,O.hidden=!F,u.hidden=!F,n.classList.toggle(`aw-atlas-open`,F),b(l,`aria-expanded`,String(F)),F){try{e.releaseGameInput?.()}catch{}try{e.exitPointerLock?.()}catch{}q=0,Z(!0),X(),r&&u.focus()}else r&&l.focus()}};l.addEventListener(`click`,()=>{I||ne(!F)}),u.addEventListener(`click`,()=>{I||ne(!1,!0)});let re=()=>{try{return!!(n.closest?.(`.aw-clean`)||n.closest?.(`.aw-ui.aw-clean`)||i.documentElement?.classList?.contains?.(`aw-clean`)||i.body?.classList?.contains?.(`aw-clean`))}catch{return!1}},$=()=>{if(typeof i.querySelector!=`function`)return!1;try{return i.querySelector(`dialog[open]`)!==null||i.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}},ie=()=>Array.isArray(t.address?.flags)?t.address.flags:[],ae=()=>{try{return e.isPointerLocked?!!e.isPointerLocked():i.pointerLockElement!=null}catch{return i.pointerLockElement!=null}},oe=t=>{if(!(I||yn(t)||t.defaultPrevented)){if(t.code===`Escape`&&F&&!$())t.preventDefault(),ne(!1,!0);else if(t.code===`KeyJ`&&!t.repeat&&!t.ctrlKey&&!t.metaKey&&!t.altKey&&!t.shiftKey&&Xt(e.explore,ie())&&!$()&&!re()){if(en($t(t))||en(i.activeElement))return;t.preventDefault(),ne(!F,!0)}}};n.addEventListener(`keydown`,oe);let se=()=>{I||(q=0,F&&Z(!0))};a?.addEventListener(`resize`,se,{passive:!0});let ce=t=>{if(!(I||!N||yn(t)||t.defaultPrevented||t.repeat||t.ctrlKey||t.metaKey||t.altKey||t.shiftKey)&&Xt(e.explore,ie())){if(t.code===`KeyJ`||t.code===`Tab`){let e=$t(t);if(en(e)||en(i.activeElement)||$()||re())return;if(t.code===`Tab`){if(ae())return;let r=n.closest?.(`.aw-ui`),i=e=>!!(r&&e&&(typeof Node>`u`?typeof e==`object`&&r.contains(e):e instanceof Node&&r.contains(e)));if(i(e)||i(t.target))return}t.preventDefault(),ne(!F,!0)}else t.code===`Escape`&&F&&!$()&&(t.preventDefault(),ne(!1,!0))}};i.addEventListener(`keydown`,ce);let le=a?tn(a,un,()=>!I&&Xt(e.explore,ie())&&!$()&&!re(),()=>ne(!F,!0)):null,ue=()=>{N||(N=!0,P||(P=!0,gn(i)),n.append(d,O))};return{render(r){if(I||r.size>0&&!r.has(`atlas`)&&!r.has(`ring`)&&!r.has(`address`))return;if(!Xt(e.explore,ie())){N&&(ne(!1),n.replaceChildren(),N=!1,P&&(P=!1,_n(i)),L=void 0,z=void 0,B=void 0),le?.sync();return}ue(),le?.sync();let a=t.atlas??null,o=t.ring?.totalSectors;if(a===L&&o===R)return;L=a,R=o;let s=sn(Array.isArray(a?.entries)?a.entries.length:0);y(c,s),y(p,s),y(f,cn(a?.sectorsVisited??0,o)),F&&(Z(!0),X())},destroy(){I||(I=!0,F=!1,N=!1,i.removeEventListener(`keydown`,ce),n.removeEventListener(`keydown`,oe),a?.removeEventListener(`resize`,se),le?.destroy(),P&&(P=!1,_n(i)),k.clear(),j.length=0,n.replaceChildren?.())}}}},Sn=`arcward:audio-soundscape-cue`,Cn=`arcward.ui.audioCaptions`,wn=`arcward.audio.muted.v1`,Tn=`arcward:audio-mute-change`,En=`arcward:audio-soundscape-state`,Dn=`data-arcward-audio-soundscape`;function On(e){let t=e;if(t===void 0)try{t=globalThis.localStorage===void 0?null:globalThis.localStorage}catch{t=null}if(!t||typeof t.getItem!=`function`)return!1;try{let e=t.getItem(wn);return e===`muted`||e===`true`||e===`1`}catch{return!1}}function kn(e,t){let n=t;if(n===void 0)try{n=globalThis.localStorage===void 0?null:globalThis.localStorage}catch{n=null}if(!n||typeof n.setItem!=`function`)return!1;try{return n.setItem(wn,e?`muted`:`on`),!0}catch{return!1}}var An=3500,jn={left:{chevron:`‹`,tag:`LEFT`,aria:`from the left`},center:{chevron:`•`,tag:`AHEAD`,aria:`ahead or ambient`},right:{chevron:`›`,tag:`RIGHT`,aria:`from the right`}};function Mn(e){return e===`left`||e===`right`||e===`center`?e:`center`}function Nn(e){return jn[Mn(e)]}function Pn(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Fn(e,t){if(typeof e!=`string`)return``;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t===9||t===10||t===13?n+=` `:t<32||t>=127&&t<=159||(n+=e[r])}return n.trim()}function In(e,t,n){let r=Array.isArray(e)?e:[];if(!t||typeof t!=`object`||Array.isArray(t))return Ln(r,n);let i=t,a=Fn(Pn(i,`kind`),48),o=Fn(Pn(i,`label`),160);if(!a||!o)return Ln(r,n);let s=Number.isFinite(n)?n:0,c=Pn(i,`direction`),l=Mn(typeof c==`string`?c:void 0),u=Nn(l);return[{kind:a,label:o,direction:l,chevron:u.chevron,tag:u.tag,ariaText:`${o} (${u.aria})`,expiresAtMs:s+An},...Ln(r,s).filter(e=>e.kind!==a)].slice(0,2)}function Ln(e,t){if(!Array.isArray(e))return[];let n=Number.isFinite(t)?t:0;return e.filter(e=>!!e&&Number.isFinite(e.expiresAtMs)&&e.expiresAtMs>n)}var Rn=`arcward:building-enclosure`,zn=`arcward:gear-beacon-deployed`,Bn=`arcward:transit-relay-repaired`,Vn=`arcward:craft-flight-envelope`;function Hn(){return{inShelter:!1,beaconActive:!1,inOrbitalVacuum:!1,lastRelayStations:new Set,lastEmittedMs:new Map}}function Un(e){e.inShelter=!1,e.beaconActive=!1,e.inOrbitalVacuum=!1,e.lastRelayStations.clear(),e.lastEmittedMs.clear()}function Wn(e,t,n){let r=Number.isFinite(n)?n:0,i=e.lastEmittedMs.get(t);return i!==void 0&&r>=i&&r-i<6e3?!1:(e.lastEmittedMs.set(t,r),!0)}function Gn(e,t,n,r){if(!e)return null;let i=n&&typeof n==`object`&&!Array.isArray(n)?n:null;if(t===`arcward:building-enclosure`){if(!i)return null;let t=Pn(i,`enclosure`),n=typeof t==`number`&&Number.isFinite(t)?t:0,a=Pn(i,`hearthWarmth`),o=typeof a==`number`&&Number.isFinite(a)?a:0,s=Pn(i,`hearthLit`),c=typeof s==`boolean`?s:n>.25&&o>.05,l=Pn(i,`pressurized`)===!0;return n>.25&&(c||l)?e.inShelter||(e.inShelter=!0,!Wn(e,`shelter-hearth`,r))?null:{kind:`shelter-hearth`,label:c?`Shelter hearth crackling — exterior wind muffled`:`Pressurized shelter dome sealed`,direction:`center`,tsMs:r}:(n<=.12&&(e.inShelter=!1),null)}if(t===`arcward:gear-beacon-deployed`){let t=i?Pn(i,`active`):void 0;return typeof t!=`boolean`||t?e.beaconActive||(e.beaconActive=!0,!Wn(e,`shelter-beacon`,r))?null:{kind:`shelter-beacon`,label:`Shelter beacon pulsing`,direction:`center`,tsMs:r}:(e.beaconActive=!1,null)}if(t===`arcward:transit-relay-repaired`){if(!i)return null;let t=Pn(i,`stage`);if((typeof t==`string`?t:`online`)!==`online`)return null;let n=Fn(Pn(i,`stationId`),64),a=n.length>0?n:`__default__`;if(e.lastRelayStations.has(a))return null;if(e.lastRelayStations.size>=128){let t=e.lastRelayStations.values().next().value;t!==void 0&&e.lastRelayStations.delete(t)}return e.lastRelayStations.add(a),Wn(e,`transit-relay`,r)?{kind:`transit-relay`,label:`Transit relay chime online`,direction:`center`,tsMs:r}:null}if(t===`arcward:craft-flight-envelope`){if(!i)return null;let t=Pn(i,`aeroAuthority`),n=typeof t==`number`&&Number.isFinite(t)?t:1,a=Pn(i,`rcsAuthority`),o=typeof a==`number`&&Number.isFinite(a)?a:0,s=Pn(i,`orbitalHandoffReady`)===!0;return s||n<=.05&&o>=.85?e.inOrbitalVacuum||(e.inOrbitalVacuum=!0,!Wn(e,`orbital-vacuum`,r))?null:{kind:`orbital-vacuum`,label:`Vacuum boundary reached — exterior silent`,direction:`center`,tsMs:r}:(n>=.25&&!s&&(e.inOrbitalVacuum=!1),null)}return null}var Kn=e({AUDIO_CAPTIONS_CSS:()=>Jn,default:()=>Zn}),qn=`
.aw-panel.aw-p-audio-captions {
  position: fixed;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  z-index: 15;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35em;
  width: min(28em, calc(100dvw - 32px));
  box-sizing: border-box;
}
@media (min-width: 720px) and (max-width: 1120px) {
  .aw-ui:not(.aw-phone) .aw-panel.aw-p-audio-captions {
    width: min(28em, max(188px, calc(100dvw - 676px)));
  }
}
.aw-panel.aw-p-audio-captions:empty,
.aw-panel.aw-p-audio-captions[hidden],
html.aw-clean .aw-panel.aw-p-audio-captions,
.aw-ui.aw-clean .aw-panel.aw-p-audio-captions,
body.aw-clean .aw-panel.aw-p-audio-captions,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-audio-captions,
.aw-clean .aw-panel.aw-p-audio-captions { display: none; }
.aw-cap-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3em;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  text-align: center;
  max-width: 100%;
  box-sizing: border-box;
  gap: 0.48em;
  padding: 0.34em 0.78em;
  border-radius: var(--aw-radius, 0.8em);
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
  background-color: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.28));
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.36);
  color: var(--aw-text, #f3f6fb);
  font-size: 0.92em;
  font-weight: 600;
  line-height: 1.3;
  transition: opacity 0.16s ease;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-pill[hidden] { display: none; }
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-dir {
  display: inline-flex;
  align-items: center;
  gap: 0.25em;
  color: var(--aw-accent, #ffc872);
  font-weight: 700;
  letter-spacing: 0.04em;
  font-size: 0.86em;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-label {
  color: var(--aw-text, #f3f6fb);
  overflow-wrap: anywhere;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-controls {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.4em;
  pointer-events: auto;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle,
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"],
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute,
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"] {
  pointer-events: auto;
  min-width: 24px;
  min-height: 24px;
  padding: 0.22em 0.72em;
  border-radius: 999px;
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.28));
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
  background-color: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
  color: var(--aw-text, #f3f6fb);
  font: inherit;
  font-size: 0.78em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"],
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"] {
  border-color: var(--aw-accent, #ffc872);
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle:hover,
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute:hover {
  border-color: var(--aw-accent, #ffc872);
  background-color: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
}
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle:focus-visible,
.aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute:focus-visible {
  outline: 2px solid var(--aw-accent, #ffc872);
  outline-offset: 2px;
}
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions {
  bottom: max(8px, env(safe-area-inset-bottom, 0px));
  width: fit-content;
  max-width: calc(100dvw / 3 - 16px);
  box-sizing: border-box;
}
.aw-ui.aw-phone .aw-phone-top > .aw-panel.aw-p-audio-captions,
.aw-ui.aw-phone .aw-phone-bottom > .aw-panel.aw-p-audio-captions {
  position: static;
  left: auto;
  bottom: auto;
  transform: none;
  width: 100%;
  max-width: 100%;
}
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions .aw-cap-list {
  max-width: 100%;
}
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions .aw-cap-pill,
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions .aw-cap-toggle,
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions .aw-cap-mute {
  max-width: 100%;
  box-sizing: border-box;
  flex-wrap: wrap;
  justify-content: center;
  text-align: center;
}
.aw-ui.aw-phone .aw-panel.aw-p-audio-captions .aw-cap-label {
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-pill,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute {
    transition: none;
    transform: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-pill {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: Highlight;
  }
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle:hover,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"],
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"]:hover,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute:hover,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"],
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"]:hover {
    forced-color-adjust: auto;
    background: ButtonFace;
    background-color: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle:disabled,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"],
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle[aria-pressed="true"]:hover,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"],
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute[aria-pressed="true"]:hover {
    border-color: Highlight;
  }
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-toggle:focus-visible,
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-mute:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
    border-color: Highlight;
  }
  .aw-ui .aw-panel.aw-p-audio-captions .aw-cap-dir { color: Highlight; }
}
`,Jn=qn,Yn=[Rn,zn,Bn,Vn];function Xn(e){return{getItem(t){try{return(e??globalThis.localStorage)?.getItem(t)??null}catch{return null}},setItem(t,n){try{(e??globalThis.localStorage)?.setItem(t,n)}catch{}}}}var Zn={id:`audio-captions`,area:`bottom-left`,order:56,mount({api:e,state:t,el:n}){let r=n.ownerDocument,i=Xn(e.storage),a=v(`style`,{},qn),o=v(`ul`,{class:`aw-cap-list`,role:`status`,"aria-live":`polite`,"aria-atomic":`false`}),s=[];for(let e=0;e<2;e++){let e=v(`span`,{class:`aw-cap-dir`,"aria-hidden":`true`}),t=v(`span`,{class:`aw-cap-label`}),n=v(`li`,{class:`aw-cap-pill`,hidden:!0},e,t);s.push({li:n,dir:e,label:t}),o.append(n)}let c=v(`button`,{type:`button`,class:`aw-cap-mute`,"aria-pressed":`false`,"aria-label":`Sound: mute or unmute audio`}),l=v(`button`,{type:`button`,class:`aw-cap-toggle`,"aria-pressed":`true`,"aria-label":`Toggle directional audio captions`}),u=v(`div`,{class:`aw-cap-controls`},c,l),d=!1,f=!1,p=!1,m=!1,h=On(i),g=i.getItem(Cn)!==`off`,_=[],x,S=t.address?.ring??``,C=Hn(),w=new WeakSet,T=r.defaultView,E=()=>{x!==void 0&&(clearTimeout(x),x=void 0)},D=()=>{b(c,`aria-pressed`,String(h)),y(c,h?`Sound: Muted`:`Sound: On`)},O=()=>{b(l,`aria-pressed`,String(g)),y(l,g?`Captions: On`:`Captions: Off`)},k=()=>{for(let e=0;e<2;e++){let t=s[e];if(!t)continue;let n=g?_[e]:void 0;n?(t.li.hidden=!1,y(t.dir,`${n.chevron} ${n.tag} `),y(t.label,n.ariaText)):(t.li.hidden=!0,y(t.dir,``),y(t.label,``))}},A=e=>{if(E(),!g||_.length===0)return;let t=An;for(let n of _){let r=Math.max(0,n.expiresAtMs-e);r<t&&(t=r)}x=setTimeout(()=>{x=void 0,m||(_=Ln(_,performance.now()),k(),A(performance.now()))},t+5)},j=()=>{d||(d=!0,D(),O(),k(),n.append(a,o,u))},M=()=>f||p||Array.isArray(t.address?.flags)&&t.address.flags.includes(`audio-soundscape`)||r.documentElement?.getAttribute(`data-arcward-audio-soundscape`)===`on`;c.addEventListener(`click`,()=>{m||(h=!h,kn(h,i),D(),r.dispatchEvent(new CustomEvent(Tn,{detail:{muted:h}})),c.blur())}),l.addEventListener(`click`,()=>{m||(g=!g,i.setItem(Cn,g?`on`:`off`),g||(_=[],E()),O(),k(),l.blur())});let N=e=>{f=!0,j();let t=performance.now();g&&(_=In(_,e,t),k(),A(t))},P=e=>{if(m)return;let t=e.detail;t&&typeof t==`object`&&!Array.isArray(t)&&N(t)},F=e=>{if(m||w.has(e))return;w.add(e);let t=Gn(C,e.type,e.detail,performance.now());t&&N(t)},I=e=>{if(m)return;let t=e?.detail;if(!t||typeof t!=`object`||Array.isArray(t))return;let n=t;Object.hasOwn(n,`active`)&&(n.active===!0?(p=!0,j()):n.active===!1&&(p=!1))},L=e=>{if(m)return;let t=e?.detail;if(!t||typeof t!=`object`||Array.isArray(t))return;let n=t;Object.hasOwn(n,`muted`)&&typeof n.muted==`boolean`&&n.muted!==h&&(h=n.muted,D())};r.addEventListener(Sn,P),r.addEventListener(En,I),r.addEventListener(Tn,L);for(let e of Yn)r.addEventListener(e,F),T&&T!==r&&T.addEventListener(e,F);return{render(){if(m)return;let e=t.address?.ring??``;e!==S&&(S=e,Un(C)),M()&&j()},destroy(){if(!m){m=!0,E(),Un(C),r.removeEventListener(Sn,P),r.removeEventListener(En,I),r.removeEventListener(Tn,L);for(let e of Yn)r.removeEventListener(e,F),T&&T!==r&&T.removeEventListener(e,F)}}}}},Qn=`building`,$n=`arcward:building`,er=`arcward:building-ready`,tr=`arcward:building-action`,nr=1.5,rr=[`timber-beam`,`stone-wall`,`roof-slate`,`alloy-strut`,`shelter-beacon`],ir={"timber-beam":{kind:`timber-beam`,label:`Timber Beam`,glyph:`Beam`,role:`Span & frame`},"stone-wall":{kind:`stone-wall`,label:`Stone Wall`,glyph:`Wall`,role:`Shelter wall`},"roof-slate":{kind:`roof-slate`,label:`Roof Slate`,glyph:`Roof`,role:`Overhead seal`},"alloy-strut":{kind:`alloy-strut`,label:`Alloy Strut`,glyph:`Strut`,role:`Builders’ truss`},"shelter-beacon":{kind:`shelter-beacon`,label:`Shelter Beacon`,glyph:`Beacon`,role:`Respawn anchor`}},ar=new Set(rr);function or(e){if(typeof e!=`number`||!Number.isFinite(e))return 0;let t=(Math.round(e)%360+360)%360;return t===0?0:t}function sr(e,t=0){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,e);return n===0?0:n}function cr(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function lr(e,t=128){if(typeof e!=`string`)return;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}let r=n.trim();return r.length>0?r:void 0}function ur(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=cr(e,`selectedPart`),n=typeof t==`string`&&ar.has(t)?t:`stone-wall`,r=cr(e,`enclosedShelter`),i=r&&typeof r==`object`&&!Array.isArray(r)?r:{},a=cr(e,`unlockedKinds`),o=(Array.isArray(a)?a:void 0)?.filter(e=>typeof e==`string`&&ar.has(e)),s=cr(e,`visible`),c=cr(e,`yawDeg`);return{active:!!cr(e,`active`),visible:typeof s!=`boolean`||s,selectedPart:n,yawDeg:or(typeof c==`number`?c:0),snapEnabled:cr(e,`snapEnabled`)!==!1,count:Math.round(sr(cr(e,`count`),0)),maxParts:Math.max(1,Math.round(sr(cr(e,`maxParts`),512))),validPlacement:!!cr(e,`validPlacement`),placementReason:lr(cr(e,`placementReason`))??`Ready on snap grid`,enclosedShelter:{sheltered:!!cr(i,`sheltered`),wallCount:Math.round(sr(cr(i,`wallCount`),0)),roofCount:Math.round(sr(cr(i,`roofCount`),0)),radiusM:sr(cr(i,`radiusM`),0)},unlockedKinds:o,statusMessage:lr(cr(e,`statusMessage`))}}var dr=e({BUILDING_CSS:()=>pr,default:()=>yr,mountBuildingPanel:()=>vr}),fr=`aw-building-style`,pr=`
.aw-panel.aw-p-building {
  min-width: 18.5em;
  max-width: min(24em, calc(100vw - 24px));
  max-width: min(24em, calc(100dvw - 24px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.62em 0.8em;
  border-radius: var(--aw-radius, 0.8em);
  background: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.88)));
  background-color: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.88)));
  color: var(--aw-text, #f4f7fc);
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.26));
}
.aw-panel.aw-p-building[hidden],
html.aw-clean .aw-panel.aw-p-building,
body.aw-clean .aw-panel.aw-p-building,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-building,
.aw-ui.aw-clean .aw-panel.aw-p-building,
.aw-clean .aw-panel.aw-p-building {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-building,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-building,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-building,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-building {
  max-height: calc(100dvh - 328px);
}
.aw-bld-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
}
.aw-bld-title {
  font-size: 0.88em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-bld-shelter {
  padding: 0.12em 0.48em;
  border-radius: 999px;
  font-size: 0.72em;
  font-weight: 700;
  border: 1px solid #485b7a;
  background: #141a28;
  color: #dbe7f5;
  white-space: nowrap;
}
.aw-bld-shelter[data-sheltered="true"] {
  background: #142b22;
  color: #b8f7d9;
  border-color: #6ee7b7;
}
.aw-bld-meta {
  margin-top: 0.22em;
  font-size: 0.75em;
  font-variant-numeric: tabular-nums;
  color: #cbd7ea;
}
.aw-bld-palette {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.28em;
  margin-top: 0.42em;
}
.aw-ui button.aw-bld-part,
button.aw-bld-part {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.12em;
  padding: 0.34em 0.24em;
  border-radius: 0.44em;
  border: 1px solid #425370;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.72em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-bld-part:hover:not(:disabled),
button.aw-bld-part:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #93e5ff;
}
.aw-ui button.aw-bld-part[aria-pressed="true"],
button.aw-bld-part[aria-pressed="true"] {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
.aw-ui button.aw-bld-part:disabled,
button.aw-bld-part:disabled {
  background: #1a2130;
  background-color: #1a2130;
  color: #8f9bb3;
  border-color: #343e52;
  cursor: not-allowed;
}
.aw-bld-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.34em;
  margin-top: 0.42em;
}
.aw-ui button.aw-bld-rotate,
button.aw-bld-rotate,
.aw-ui button.aw-bld-snap,
button.aw-bld-snap,
.aw-ui button.aw-bld-remove,
button.aw-bld-remove {
  padding: 0.26em 0.56em;
  border-radius: 0.42em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-bld-rotate:hover:not(:disabled),
button.aw-bld-rotate:hover:not(:disabled),
.aw-ui button.aw-bld-snap:hover:not(:disabled),
button.aw-bld-snap:hover:not(:disabled),
.aw-ui button.aw-bld-remove:hover:not(:disabled),
button.aw-bld-remove:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-bld-snap[aria-pressed="true"],
button.aw-bld-snap[aria-pressed="true"] {
  background: #182b3a;
  background-color: #182b3a;
  color: #b8f3ff;
  border-color: #67e8f9;
}
.aw-ui button.aw-bld-place,
button.aw-bld-place {
  padding: 0.28em 0.72em;
  border-radius: 0.42em;
  border: 1px solid #ffd28a;
  background: #f0b65a;
  background-color: #f0b65a;
  color: #0b111c;
  font-size: 0.76em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-bld-place:hover:not(:disabled),
button.aw-bld-place:hover:not(:disabled) {
  background: #ffc872;
  background-color: #ffc872;
}
.aw-ui button.aw-bld-place:disabled,
button.aw-bld-place:disabled {
  background: #232c3d;
  background-color: #232c3d;
  color: #9ba8bf;
  border-color: #414e66;
  cursor: not-allowed;
}
.aw-ui button.aw-bld-part:focus-visible,
button.aw-bld-part:focus-visible,
.aw-ui button.aw-bld-rotate:focus-visible,
button.aw-bld-rotate:focus-visible,
.aw-ui button.aw-bld-snap:focus-visible,
button.aw-bld-snap:focus-visible,
.aw-ui button.aw-bld-place:focus-visible,
button.aw-bld-place:focus-visible,
.aw-ui button.aw-bld-remove:focus-visible,
button.aw-bld-remove:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-panel.aw-p-building,
  .aw-ui button.aw-bld-part,
  .aw-ui button.aw-bld-rotate,
  .aw-ui button.aw-bld-snap,
  .aw-ui button.aw-bld-place,
  .aw-ui button.aw-bld-remove {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-building,
  .aw-bld-shelter {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid CanvasText;
  }
  .aw-bld-shelter[data-sheltered="true"] {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-bld-part,
  .aw-ui button.aw-bld-part:hover:not(:disabled),
  button.aw-bld-part,
  button.aw-bld-part:hover:not(:disabled),
  .aw-ui button.aw-bld-rotate,
  .aw-ui button.aw-bld-rotate:hover:not(:disabled),
  button.aw-bld-rotate,
  button.aw-bld-rotate:hover:not(:disabled),
  .aw-ui button.aw-bld-snap,
  .aw-ui button.aw-bld-snap:hover:not(:disabled),
  button.aw-bld-snap,
  button.aw-bld-snap:hover:not(:disabled),
  .aw-ui button.aw-bld-place,
  .aw-ui button.aw-bld-place:hover:not(:disabled),
  button.aw-bld-place,
  button.aw-bld-place:hover:not(:disabled),
  .aw-ui button.aw-bld-remove,
  .aw-ui button.aw-bld-remove:hover:not(:disabled),
  button.aw-bld-remove,
  button.aw-bld-remove:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-bld-part[aria-pressed="true"],
  .aw-ui button.aw-bld-part[aria-pressed="true"]:hover:not(:disabled),
  button.aw-bld-part[aria-pressed="true"],
  button.aw-bld-part[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-bld-snap[aria-pressed="true"],
  .aw-ui button.aw-bld-snap[aria-pressed="true"]:hover:not(:disabled),
  button.aw-bld-snap[aria-pressed="true"],
  button.aw-bld-snap[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-bld-part:disabled,
  button.aw-bld-part:disabled,
  .aw-ui button.aw-bld-rotate:disabled,
  button.aw-bld-rotate:disabled,
  .aw-ui button.aw-bld-snap:disabled,
  button.aw-bld-snap:disabled,
  .aw-ui button.aw-bld-place:disabled,
  button.aw-bld-place:disabled,
  .aw-ui button.aw-bld-remove:disabled,
  button.aw-bld-remove:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-bld-part:focus-visible,
  button.aw-bld-part:focus-visible,
  .aw-ui button.aw-bld-rotate:focus-visible,
  button.aw-bld-rotate:focus-visible,
  .aw-ui button.aw-bld-snap:focus-visible,
  button.aw-bld-snap:focus-visible,
  .aw-ui button.aw-bld-place:focus-visible,
  button.aw-bld-place:focus-visible,
  .aw-ui button.aw-bld-remove:focus-visible,
  button.aw-bld-remove:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,mr=pr,hr=new WeakMap;function gr(e){if(!e||typeof e.createElement!=`function`)return!1;let t=e.head??e.documentElement;if(!t)return!1;let n=hr.get(e);if(n)return n.refs+=1,n.style.isConnected||t.appendChild(n.style),!0;let r=typeof e.getElementById==`function`?e.getElementById(fr):null;if(r)return hr.set(e,{style:r,refs:1}),!0;let i=e.createElement(`style`);return i.id=fr,i.textContent=mr,t.appendChild(i),hr.set(e,{style:i,refs:1}),!0}function _r(e){let t=hr.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),hr.delete(e)))}function vr(e){let t=e.ownerDocument??document;e.hidden=!0,e.replaceChildren();let n=!1,r=!1,i=!1,a=null,o=``,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=new Map;function h(e){if(!i)try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(tr,{detail:e}))}catch{}}function g(){if(n)return;n=!0,r=gr(t),s=v(`span`,{class:`aw-bld-shelter`,"data-sheltered":`false`},`Open · 0W/0R`),c=v(`div`,{class:`aw-bld-meta`},`Ready`);let o=v(`div`,{class:`aw-bld-palette`,role:`group`,"aria-label":`Modular building parts`});for(let e of rr){let t=ir[e],n=v(`button`,{type:`button`,class:`aw-bld-part`,"data-part":e,"aria-pressed":`false`,"aria-label":`${t.label} (${t.role})`},v(`span`,void 0,t.glyph));n.addEventListener(`click`,()=>{i||h({action:`select-part`,partKind:e})}),m.set(e,n),o.appendChild(n)}l=v(`button`,{type:`button`,class:`aw-bld-rotate`},`Rot 0°`),l.addEventListener(`click`,()=>{i||h({action:`rotate-step`,deltaDeg:90})}),u=v(`button`,{type:`button`,class:`aw-bld-snap`,"aria-pressed":`true`},`Snap ${2 .toFixed(1)}m`),u.addEventListener(`click`,()=>{i||h({action:`toggle-snap`,snapEnabled:!(a?.snapEnabled??!0)})}),d=v(`button`,{type:`button`,class:`aw-bld-place`},`Place`),d.addEventListener(`click`,()=>{!i&&a?.validPlacement&&h({action:`place-part`,partKind:a.selectedPart,yawDeg:a.yawDeg,snapEnabled:a.snapEnabled})}),f=v(`button`,{type:`button`,class:`aw-bld-remove`,"aria-label":`Remove nearest building part`},`Remove`),f.addEventListener(`click`,()=>{i||h({action:`remove-nearest`})}),p=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),e.append(v(`div`,{class:`aw-bld-head`},v(`span`,{class:`aw-bld-title`},`Builder Kit`),s),c,o,v(`div`,{class:`aw-bld-controls`},l,u,d,f),p)}function _(t){if(i)return;let n=ur(t);if(!n)return;if(a=n,!n.active||n.visible===!1){e.hidden=!0;return}g(),e.hidden=!1;let r=n.enclosedShelter;s&&(b(s,`data-sheltered`,r.sheltered?`true`:`false`),y(s,r.sheltered?`Sheltered · ${r.wallCount}W/${r.roofCount}R`:`Open · ${r.wallCount}W/${r.roofCount}R`));let h=ir[n.selectedPart];c&&y(c,`${h.label} · ${n.count}/${n.maxParts} · ${n.placementReason}`);let _=n.unlockedKinds?new Set(n.unlockedKinds):null;for(let[e,t]of m)b(t,`aria-pressed`,e===n.selectedPart?`true`:`false`),t.disabled=_?!_.has(e):!1;l&&y(l,`Rot ${n.yawDeg}°`),u&&(b(u,`aria-pressed`,n.snapEnabled?`true`:`false`),y(u,n.snapEnabled?`Snap ${2 .toFixed(0)}×${nr.toFixed(1)}m`:`Free Place`)),d&&(d.disabled=!n.validPlacement||n.count>=n.maxParts),f&&(f.disabled=n.count<=0);let v=n.statusMessage??(r.sheltered?`sheltered`:``);p&&v&&v!==o&&(o=v,y(p,n.statusMessage??`Enclosed shelter active (${r.wallCount} walls, ${r.roofCount} roof parts).`))}function x(e){if(i||!e||typeof e!=`object`)return;let t=ur(e.detail);t&&_(t)}try{t.addEventListener($n,x)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(er))}catch{}return{applySnapshot:_,render(){},destroy(){if(!i){i=!0,n=!1,a=null,o=``;try{t.removeEventListener($n,x)}catch{}r&&(r=!1,_r(t)),e.replaceChildren(),e.hidden=!0,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m.clear()}}}}var yr={id:`building`,area:`bottom-left`,order:69,mount({el:e}){return vr(e)}},br=e({CAIRNS_CSS:()=>Sr,default:()=>Dr}),xr=`http://www.w3.org/2000/svg`,Sr=`
.aw-panel.aw-p-cairns {
  width: auto;
  max-width: min(24em, calc(100dvw - 24px));
  padding: 0.48em 0.64em;
  display: flex;
  flex-direction: column;
  gap: 0.45em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
}
.aw-cairn-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  flex-wrap: wrap;
}
.aw-cairn-open-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-cairn-badge {
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-cairn-arrival {
  font-size: 0.84em;
  color: var(--aw-text);
  padding: 0.34em 0.56em;
  border-radius: var(--aw-control-radius);
  background: rgb(10 13 20 / 0.92);
  border: 1px solid var(--aw-accent);
}
.aw-cairn-arrival[hidden] { display: none; }
.aw-cairn-markers-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 2;
}
.aw-cairn-markers-layer[hidden],
.aw-panel.aw-p-cairns[hidden],
.aw-ui.aw-clean .aw-cairn-markers-layer,
html.aw-clean .aw-cairn-markers-layer,
body.aw-clean .aw-cairn-markers-layer,
body:has(.aw-ui.aw-clean) .aw-cairn-markers-layer,
.aw-clean .aw-cairn-markers-layer,
html.aw-clean .aw-panel.aw-p-cairns,
body.aw-clean .aw-panel.aw-p-cairns,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-cairns,
.aw-ui.aw-clean .aw-panel.aw-p-cairns,
.aw-clean .aw-panel.aw-p-cairns { display: none; }
.aw-ui button.aw-cairn-marker,
.aw-cairn-marker {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.36em;
  max-width: 19em;
  min-height: 28px;
  padding: 0.24em 0.58em;
  border-radius: 999px;
  background: rgb(10 13 20 / 0.92);
  border: 1px solid rgb(162 214 255 / 0.68);
  color: var(--aw-text);
  font-size: 0.84em;
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.52);
  will-change: transform;
}
.aw-ui button.aw-cairn-marker:hover:not(:disabled),
.aw-cairn-marker:hover:not(:disabled) {
  background: rgb(16 22 34 / 0.96);
  border-color: var(--aw-accent);
}
.aw-ui button.aw-cairn-marker[hidden],
.aw-cairn-marker[hidden] { display: none; }
.aw-ui button.aw-cairn-marker[data-kind="beacon"],
.aw-cairn-marker[data-kind="beacon"] {
  border-color: var(--aw-accent);
  box-shadow: 0 0 12px rgb(255 200 114 / 0.32), 0 2px 10px rgb(0 0 0 / 0.52);
}
.aw-ui button.aw-cairn-marker:focus-visible,
.aw-cairn-marker:focus-visible {
  outline: 2px solid var(--aw-accent);
  outline-offset: 2px;
}
.aw-cairn-icon,
.aw-cairn-arrow {
  flex: 0 0 auto;
  width: 0.92em;
  height: 0.92em;
  color: var(--aw-accent);
}
.aw-cairn-marker[data-kind="trail"] .aw-cairn-icon {
  color: #9dd4ff;
}
.aw-cairn-icon[hidden],
.aw-cairn-arrow[hidden] { display: none; }
.aw-cairn-marker-label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--aw-text);
}
.aw-cairn-marker-dist {
  flex: 0 0 auto;
  font-size: 0.92em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
}
.aw-cairn-inspector {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  padding: 0.62em 0.74em;
  border-radius: var(--aw-radius);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  border: 1px solid var(--aw-control-line);
  color: var(--aw-text);
  max-width: min(23em, calc(100dvw - 24px));
}
.aw-cairn-inspector[hidden] { display: none; }
.aw-cairn-inspector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-cairn-inspector-kind {
  font-size: 0.76em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-accent);
}
.aw-cairn-inspector-phrase {
  margin: 0;
  font-size: 0.96em;
  font-weight: 650;
  color: var(--aw-text);
}
.aw-cairn-inspector-meta {
  margin: 0;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-cairn-inspector-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.36em;
}
.aw-cairn-inspector-actions button {
  min-height: 30px;
  font-size: 0.84em;
}
.aw-cairn-dialog {
  width: min(28em, calc(100dvw - 24px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 1em 1.12em;
  border-radius: var(--aw-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  color: var(--aw-text);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.68);
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-cairn-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-cairn-dialog::backdrop {
  background: rgb(5 8 14 / 0.62);
}
.aw-cairn-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  margin-bottom: 0.7em;
}
.aw-cairn-dialog-title {
  margin: 0;
  font-size: 1.04em;
  font-weight: 700;
  color: var(--aw-text);
}
.aw-cairn-form {
  display: flex;
  flex-direction: column;
  gap: 0.72em;
}
.aw-cairn-kind-group {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45em;
  border: 0;
  margin: 0;
  padding: 0;
}
.aw-ui button.aw-cairn-kind-btn,
.aw-cairn-kind-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.14em;
  padding: 0.5em 0.66em;
  min-height: 44px;
  text-align: left;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-control-bg);
  color: var(--aw-text);
  cursor: pointer;
}
.aw-ui button.aw-cairn-kind-btn[aria-pressed="true"],
.aw-cairn-kind-btn[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: var(--aw-accent-bg);
}
.aw-cairn-kind-sub {
  font-size: 0.8em;
  color: var(--aw-dim);
}
.aw-cairn-wheel {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55em;
}
.aw-cairn-field {
  display: flex;
  flex-direction: column;
  gap: 0.24em;
}
.aw-cairn-field label {
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-cairn-field select {
  min-height: 36px;
  padding: 0.34em 0.52em;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: #141a28;
  color: var(--aw-text);
  font: inherit;
}
.aw-cairn-preview {
  padding: 0.56em 0.72em;
  border-radius: var(--aw-control-radius);
  background: #121826;
  border: 1px solid var(--aw-line);
  color: var(--aw-text);
  font-weight: 600;
}
.aw-cairn-status {
  min-height: 1.3em;
  font-size: 0.86em;
  color: var(--aw-dim);
}
.aw-cairn-status[data-kind="error"] {
  color: var(--aw-bad);
}
.aw-cairn-status[data-kind="info"] {
  color: var(--aw-good);
}
.aw-cairn-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5em;
  margin-top: 0.2em;
}
.aw-ui button.aw-cairn-submit,
.aw-cairn-submit {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  color: var(--aw-text);
  font-weight: 650;
  min-height: 36px;
  padding: 0.36em 0.9em;
}
.aw-ui button.aw-cairn-cancel,
.aw-cairn-cancel {
  min-height: 36px;
  padding: 0.36em 0.8em;
}
.aw-ui button.aw-cairn-open-btn:focus-visible,
.aw-ui button.aw-cairn-kind-btn:focus-visible,
.aw-ui button.aw-cairn-submit:focus-visible,
.aw-ui button.aw-cairn-cancel:focus-visible,
.aw-cairn-inspector button:focus-visible,
.aw-cairn-field select:focus-visible,
.aw-cairn-open-btn:focus-visible,
.aw-cairn-kind-btn:focus-visible,
.aw-cairn-submit:focus-visible,
.aw-cairn-cancel:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-cairn-marker,
  .aw-cairn-marker,
  .aw-cairn-arrow,
  .aw-cairn-dialog,
  .aw-cairn-dialog::backdrop {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-cairn-inspector,
  .aw-cairn-dialog,
  .aw-cairn-arrival,
  .aw-cairn-preview {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ui button.aw-cairn-marker,
  .aw-cairn-marker,
  .aw-ui button.aw-cairn-marker:hover:not(:disabled),
  .aw-cairn-marker:hover:not(:disabled),
  .aw-ui button.aw-cairn-marker[data-kind="beacon"],
  .aw-cairn-marker[data-kind="beacon"],
  .aw-ui button.aw-cairn-open-btn,
  .aw-cairn-open-btn,
  .aw-ui button.aw-cairn-kind-btn,
  .aw-ui button.aw-cairn-submit,
  .aw-ui button.aw-cairn-cancel,
  .aw-cairn-inspector button,
  .aw-cairn-kind-btn,
  .aw-cairn-submit,
  .aw-cairn-cancel {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    box-shadow: none;
  }
  .aw-cairn-marker-label,
  .aw-cairn-marker-dist,
  .aw-cairn-kind-sub {
    color: inherit;
  }
  .aw-ui button.aw-cairn-kind-btn[aria-pressed="true"],
  .aw-cairn-kind-btn[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-cairn-field select {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border-color: FieldText;
  }
  .aw-cairn-icon,
  .aw-cairn-arrow,
  .aw-cairn-badge,
  .aw-cairn-inspector-kind {
    color: Highlight;
  }
  .aw-cairn-status[data-kind="error"],
  .aw-cairn-status[data-kind="info"] {
    color: CanvasText;
  }
  .aw-ui button.aw-cairn-marker:focus-visible,
  .aw-ui button.aw-cairn-open-btn:focus-visible,
  .aw-ui button.aw-cairn-kind-btn:focus-visible,
  .aw-ui button.aw-cairn-submit:focus-visible,
  .aw-ui button.aw-cairn-cancel:focus-visible,
  .aw-cairn-inspector button:focus-visible,
  .aw-cairn-field select:focus-visible,
  .aw-cairn-open-btn:focus-visible,
  .aw-cairn-marker:focus-visible,
  .aw-cairn-kind-btn:focus-visible,
  .aw-cairn-submit:focus-visible,
  .aw-cairn-cancel:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Cr=Sr;function wr(e){let t=e.createElementNS(xr,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-cairn-icon`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(xr,`polygon`);return n.setAttribute(`points`,`6,1 10.5,9.5 1.5,9.5`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}function Tr(e){let t=e.createElementNS(xr,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-cairn-arrow`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(xr,`polygon`);return n.setAttribute(`points`,`10.5,6 2.5,1.8 4.4,6 2.5,10.2`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}var Er=et,Dr={id:`cairns`,area:`bottom-left`,order:54,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=l(),s={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:1.2},c={x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0};n.hidden=!0;let u=!1,d=!1,f=!1,p=0,m=0,h=-1,g=[],_=Er,x=null,C=null,w=`trail`,T={...Le},E=null,D=[],O=null,k=null,A=null,j=null,M=null,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,ee=null,K=e=>{if(!f)try{typeof CustomEvent==`function`&&i.dispatchEvent(new CustomEvent(Ae,{detail:e}))}catch{}},q=()=>!!(e.readViewSnapshot||x),te=t=>{try{if(e.readViewSnapshot?.(t))return!0}catch{}try{if(x?.(t))return!0}catch{}return!1},J=()=>{if(!C)return null;for(let e=0;e<g.length;e++){let t=g[e];if(t&&t.id===C)return t}return null},Y=()=>{G&&y(G,`${w===`beacon`?`Signal Beacon`:`Trail Cairn`}: ${Ze(T)}`)},X=()=>{L&&b(L,`aria-pressed`,String(w===`trail`)),z&&b(z,`aria-pressed`,String(w===`beacon`)),R&&y(R,`20 km · ${_.trail}/${_.maxTrail}`),B&&y(B,`500 km · ${_.beacon}/${_.maxBeacon}`),A&&y(A,String(_.trail+_.beacon))},Z=()=>{if(!M||!N||!P||!F)return;let e=J();if(!e){C=null,M.hidden=!0;return}M.hidden=!1,y(N,e.kind===`beacon`?`Signal Beacon`:`Trail Cairn`),y(P,e.label);let t=tt(e.patina),n=Number.isFinite(e.distanceM)?de(e.distanceM):`—`;y(F,`${n} · ${Qe(e.patina)} (${t}% patina)`)},Q=()=>{if(f||!I||I.open)return;let t=i.activeElement;if(E=t&&typeof t.focus==`function`?t:k,e.exitPointerLock?.(),e.releaseGameInput?.(),X(),Y(),I.isConnected&&typeof I.showModal==`function`)try{I.showModal(),I.setAttribute(`aria-modal`,`true`)}catch{I.removeAttribute(`aria-modal`),I.setAttribute(`open`,``)}else I.removeAttribute(`aria-modal`),I.setAttribute(`open`,``);L?.focus()},ne=()=>{if(!I)return;if(!I.open&&!I.hasAttribute(`open`)){I.removeAttribute(`aria-modal`),E=null;return}if(I.open&&typeof I.close==`function`)try{I.close()}catch{I.removeAttribute(`open`)}else I.removeAttribute(`open`);I.removeAttribute(`aria-modal`);let e=E;E=null,!f&&e?.isConnected&&typeof e.focus==`function`&&e.focus()},re=()=>{p!==0&&a&&(a.cancelAnimationFrame(p),p=0)},$=()=>{for(let e of D)e.button.hidden=!0,e.cairnId=``},ie=()=>{let e=Math.min(g.length,12);if(!u||e===0||!te(o)){$();return}let n=O?.clientWidth||a?.innerWidth||1280,r=O?.clientHeight||a?.innerHeight||720;s.pos.ts0=o.ts0,s.pos.s=o.s,s.pos.u=o.u,s.pos.h=o.h,s.yaw=o.yaw,s.pitch=o.pitch,s.fovRad=o.fovRad;let i=t.ring.radiusM,l=t.ring.circumferenceM,d=!1;for(let t=0;t<e;t++){let e=g[t],a=D[t];if(!e||!a)continue;if(De(s,e.pos,i,l,n,r,c),!Number.isFinite(c.distanceM)||!Number.isFinite(c.x)||!Number.isFinite(c.y)){a.button.hidden=!0,a.cairnId=``,a.visibleThisFrame=!1,a.sizeDirty=!1;continue}let o=a.button.hidden;a.button.hidden=!1,a.visibleThisFrame=!0,a.projX=c.x,a.projY=c.y,a.projDeg=Number.isFinite(c.arrowDeg)?c.arrowDeg:0,a.projOff=c.offScreen,a.cairnId=e.id,b(a.button,`data-cairn-id`,e.id),e.kind!==a.lastKind&&(a.lastKind=e.kind,b(a.button,`data-kind`,e.kind));let u=String($e(e.patina,e.kind));u!==a.lastOpacity&&(a.lastOpacity=u,a.button.style.opacity=u);let f=de(c.distanceM),p=!!o||a.halfW===0;e.label!==a.lastLabel&&(a.lastLabel=e.label,y(a.label,e.label),b(a.button,`aria-label`,`${e.kind===`beacon`?`Signal Beacon`:`Trail Cairn`}: ${e.label}, ${f}`),p=!0),f!==a.lastDist&&(a.lastDist=f,y(a.dist,f),p=!0),c.offScreen!==a.lastOff&&(a.lastOff=c.offScreen,b(a.button,`data-offscreen`,String(c.offScreen)),a.icon.toggleAttribute(`hidden`,c.offScreen),a.arrow.toggleAttribute(`hidden`,!c.offScreen),p=!0),a.sizeDirty=p,p&&(d=!0)}for(let t=e;t<D.length;t++){let e=D[t];e&&(e.button.hidden=!0,e.cairnId=``,e.visibleThisFrame=!1,e.sizeDirty=!1)}if(d)for(let t=0;t<e;t++){let e=D[t];e?.visibleThisFrame&&e.sizeDirty&&(e.halfW=e.button.offsetWidth*.5,e.halfH=e.button.offsetHeight*.5,e.sizeDirty=!1)}for(let t=0;t<e;t++){let e=D[t];if(!e?.visibleThisFrame)continue;let i=Math.max(12,e.halfW+12),a=Math.max(12,e.halfH+12),o=n>i*2?Math.max(i,Math.min(n-i,e.projX)):n*.5,s=r>a*2?Math.max(a,Math.min(r-a,e.projY)):r*.5;e.projOff&&!(Math.abs(e.projDeg-e.lastDeg)<.5)&&(e.lastDeg=e.projDeg,e.arrow.style.transform=`rotate(${e.projDeg.toFixed(1)}deg)`),Math.abs(o-e.lastX)<.25&&Math.abs(s-e.lastY)<.25||(e.lastX=o,e.lastY=s,e.button.dataset.x=o.toFixed(1),e.button.dataset.y=s.toFixed(1),e.button.style.transform=`translate3d(${o.toFixed(1)}px, ${s.toFixed(1)}px, 0) translate(-50%, -50%)`)}},ae=()=>{if(p=0,!f&&u&&g.length!==0&&(ie(),!f&&u&&a&&g.length>0&&q()))try{p=a.requestAnimationFrame(ae)}catch{p=0}},oe=()=>{if(f||!u||g.length===0||!q())re();else if(p===0&&a)try{p=a.requestAnimationFrame(ae)}catch{p=0}},se=()=>{if(d)return;d=!0;let t=i.createDocumentFragment();t.append(v(`style`,{},Cr)),O=v(`div`,{class:`aw-cairn-markers-layer`,role:`region`,"aria-label":`Nearby signal cairns and beacons`});for(let e=0;e<12;e++){let e=wr(i),t=Tr(i);t.setAttribute(`hidden`,``);let n=v(`span`,{class:`aw-cairn-marker-label`}),r=v(`span`,{class:`aw-cairn-marker-dist`}),a=v(`button`,{type:`button`,class:`aw-cairn-marker`,hidden:!0,"data-offscreen":`false`,"data-kind":`trail`},e,t,n,r),o={button:a,icon:e,arrow:t,label:n,dist:r,cairnId:``,lastX:NaN,lastY:NaN,lastDeg:NaN,lastOff:!1,lastLabel:``,lastDist:``,lastKind:`trail`,lastOpacity:``,halfW:0,halfH:0,projX:0,projY:0,projDeg:0,projOff:!1,sizeDirty:!1,visibleThisFrame:!1};a.addEventListener(`click`,()=>{!f&&o.cairnId&&(C=o.cairnId,Z())}),D.push(o),O.append(a)}(n.closest(`.aw-ui`)??i.body)?.append(O),A=v(`span`,{class:`aw-cairn-badge`},`0`),k=v(`button`,{type:`button`,class:`aw-cairn-open-btn`,"aria-keyshortcuts":`B`},`Place Cairn`,A),k.addEventListener(`click`,()=>{f||Q()}),j=v(`div`,{class:`aw-cairn-arrival`,hidden:!0,role:`status`}),t.append(v(`div`,{class:`aw-cairn-bar`},k),j),N=v(`span`,{class:`aw-cairn-inspector-kind`});let o=v(`button`,{type:`button`,"aria-label":`Close cairn details`},`Close`);o.addEventListener(`click`,()=>{f||(C=null,Z())}),P=v(`p`,{class:`aw-cairn-inspector-phrase`}),F=v(`p`,{class:`aw-cairn-inspector-meta`});let s=v(`button`,{type:`button`,"data-action":`track`},`Track as Waypoint`);s.addEventListener(`click`,()=>{if(f)return;let e=J();e&&(K({type:`track`,id:e.id,pos:e.pos,label:e.label}),r(`Tracking cairn as waypoint`))});let c=v(`button`,{type:`button`,"data-action":`copy`},`Copy Permalink`);c.addEventListener(`click`,()=>{if(f)return;let t=J();if(!t)return;let n=e.copyText??(e=>a?.navigator.clipboard?.writeText?a.navigator.clipboard.writeText(e):Promise.resolve());Promise.resolve(n(t.permalink)).then(()=>{r(`Cairn permalink copied`)}).catch(()=>{r(`Could not copy permalink`)}),K({type:`copyPermalink`,id:t.id,permalink:t.permalink})});let l=v(`button`,{type:`button`,"data-action":`remove`},`Remove`);l.addEventListener(`click`,()=>{if(f)return;let e=J();e&&(K({type:`remove`,id:e.id}),C=null,Z())}),M=v(`section`,{class:`aw-cairn-inspector`,hidden:!0,"aria-label":`Selected signal cairn`},v(`div`,{class:`aw-cairn-inspector-head`},N,o),P,F,v(`div`,{class:`aw-cairn-inspector-actions`},s,c,l)),t.append(M);let u=S(`cairn-title`);R=v(`span`,{class:`aw-cairn-kind-sub`},`20 km · 0/64`),L=v(`button`,{type:`button`,class:`aw-cairn-kind-btn`,"aria-pressed":`true`},v(`strong`,{},`Trail Cairn`),R),L.addEventListener(`click`,()=>{f||(w=`trail`,X(),Y())}),B=v(`span`,{class:`aw-cairn-kind-sub`},`500 km · 0/16`),z=v(`button`,{type:`button`,class:`aw-cairn-kind-btn`,"aria-pressed":`false`},v(`strong`,{},`Signal Beacon`),B),z.addEventListener(`click`,()=>{f||(w=`beacon`,X(),Y())});let p=(e,t,n,r,i)=>{let a=S(`cairn-field`),o=v(`select`,{id:a,name:e.toLowerCase()},...t.map(e=>v(`option`,{value:e,selected:e===r||void 0},n(e))));return o.value=r,o.addEventListener(`change`,()=>{f||t.includes(o.value)&&(i(o.value),Y())}),{wrapper:v(`div`,{class:`aw-cairn-field`},v(`label`,{for:a},e),o),select:o}},m=p(`Direction`,Ne,He,T.direction,e=>{T={...T,direction:e}});V=m.select;let h=p(`Subject`,Pe,Ue,T.subject,e=>{T={...T,subject:e}});H=h.select;let g=p(`Distance`,Fe,We,T.distance,e=>{T={...T,distance:e}});U=g.select;let _=p(`Builder Glyph`,Ie,Ge,T.glyph,e=>{T={...T,glyph:e}});W=_.select,G=v(`output`,{class:`aw-cairn-preview`,"aria-live":`polite`}),ee=v(`div`,{class:`aw-cairn-status`,role:`status`,"aria-live":`polite`});let y=v(`button`,{type:`button`,class:`aw-cairn-cancel`},`Cancel`);y.addEventListener(`click`,()=>{f||ne()});let b=v(`button`,{type:`button`,class:`aw-cairn-cancel`,"aria-label":`Close composer`},`✕`);b.addEventListener(`click`,()=>{f||ne()});let x=v(`button`,{type:`submit`,class:`aw-cairn-submit`},`Place`),E=v(`form`,{class:`aw-cairn-form`},v(`fieldset`,{class:`aw-cairn-kind-group`},v(`legend`,{class:`aw-sr-only`},`Marker kind`),L,z),v(`div`,{class:`aw-cairn-wheel`},m.wrapper,h.wrapper,g.wrapper,_.wrapper),G,ee,v(`div`,{class:`aw-cairn-dialog-actions`},y,x));E.addEventListener(`submit`,e=>{if(e.preventDefault(),f)return;let t={direction:V?.value??T.direction,subject:H?.value??T.subject,distance:U?.value??T.distance,glyph:W?.value??T.glyph};Xe(t)&&(T=t,K({type:`place`,kind:w,phrase:t}))}),I=v(`dialog`,{class:`aw-cairn-dialog`,"aria-labelledby":u},v(`div`,{class:`aw-cairn-dialog-head`},v(`h2`,{id:u,class:`aw-cairn-dialog-title`},`Place Signal Cairn`),b),E),I.addEventListener(`cancel`,e=>{e.preventDefault(),f||ne()}),t.append(I),n.append(t),X(),Y()},ce=e=>{if(f)return;let t=st(e);if(!t?.active)u=!1,g=[],x=null,C=null,re(),d&&(ne(),$(),O&&(O.hidden=!0),M&&(M.hidden=!0),j&&(j.hidden=!0)),n.hidden=!0;else{if(u=!0,n.hidden=!1,se(),O&&(O.hidden=!1),t.readView!==void 0&&(x=t.readView),t.cairns!==void 0&&(g=t.cairns),t.counts!==void 0&&(_=t.counts),j){if(t.arrivalPreview){j.hidden=!1;let e=t.arrivalPreview.kind===`beacon`?`Signal Beacon`:`Trail Cairn`;y(j,`Shared ${e}: ${t.arrivalPreview.label}`)}else j.hidden=!0}if(t.statusMessage!==void 0&&ee){let e=t.statusMessage;if(e===null)y(ee,``),ee.removeAttribute(`data-kind`);else{y(ee,e.text),b(ee,`data-kind`,e.kind);let t=e.nonce??0;t!==h&&(h=t,e.kind===`info`&&I?.open&&(ne(),r(e.text)))}}X(),Z(),ie(),oe(),t.openComposerNonce!==void 0&&t.openComposerNonce>0&&t.openComposerNonce!==m&&(m=t.openComposerNonce,Q())}},le=e=>{if(f||!e||typeof e!=`object`)return;let t=e.detail;ce(t)};try{i.addEventListener(ke,le)}catch{}try{typeof CustomEvent==`function`&&i.dispatchEvent(new CustomEvent(je))}catch{}return{render(e){!f&&u&&(e.size>0&&!e.has(`ring`)&&!e.has(`address`)||ie())},destroy(){if(!f){f=!0,u=!1,x=null,re();try{i.removeEventListener(ke,le)}catch{}ne(),O?.remove(),O=null,n.replaceChildren(),n.hidden=!0,g=[],C=null,E=null,D.length=0,k=null,A=null,j=null,M=null,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,ee=null}}}}},Or=`arcward:caves-hud`,kr=`arcward:caves-hud-ready`,Ar=`arcward:caves-hud-action`,jr=.35,Mr=new Set([`none`,`sinkhole`,`cavern-mouth`,`starwell`,`chamber`]),Nr=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`],Pr={none:`Sealed Rock`,sinkhole:`Sinkhole Shaft`,"cavern-mouth":`Cavern Mouth`,starwell:`Starwell Opening`,chamber:`Deep Chamber`};function Fr(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function Ir(e,t){return typeof e==`number`&&Number.isFinite(e)?e===0?0:e:t}function Lr(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function Rr(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=!!Lr(e,`active`),n=Lr(e,`visible`),r=n===void 0||!!n,i=Fr(Ir(Lr(e,`depthBelowM`),0),0,1e4),a=Fr(Ir(Lr(e,`enclosure`),0),0,1),o=Fr(Ir(Lr(e,`waterDepthM`),0),0,500),s=!!Lr(e,`flooded`)||o>=.35,c=Lr(e,`shaftKind`),l=typeof c==`string`&&Mr.has(c)?c:`none`,u=Fr(Ir(Lr(e,`nearestShaftDistM`),5e4),0,5e4),d=Ir(Lr(e,`shaftBearingDeg`),0)%360,f=d<0?d+360:d;return{active:t,visible:r,depthBelowM:i,enclosure:a,flooded:s,waterDepthM:o,shaftKind:l,nearestShaftDistM:u,shaftBearingDeg:f===0?0:f,skylightLux:Fr(Ir(Lr(e,`skylightLux`),.5),0,1),headlampOn:!!Lr(e,`headlampOn`),headlampCharge:Fr(Ir(Lr(e,`headlampCharge`),1),0,1)}}function zr(e){if(!e||typeof e!=`object`||Array.isArray(e))return`safe`;if(Lr(e,`flooded`))return`flooded`;let t=Fr(Ir(Lr(e,`enclosure`),0),0,1),n=Fr(Ir(Lr(e,`skylightLux`),.5),0,1),r=Fr(Ir(Lr(e,`headlampCharge`),1),0,1),i=Fr(Ir(Lr(e,`depthBelowM`),0),0,1e4);return t>=.65&&n<.08&&(!Lr(e,`headlampOn`)||r<.15)?`low-lamp`:i>=45||t>=.75?`deep`:`safe`}function Br(e){let t=Fr(Ir(Lr(e,`depthBelowM`),0),0,1e4),n=Fr(Ir(Lr(e,`enclosure`),0),0,1);return t<.5&&n<.05?`Surface · 0 m`:`-${Math.round(t)||0} m ↓`}function Vr(e){let t=Fr(Ir(Lr(e,`enclosure`),0),0,1),n=Fr(Ir(Lr(e,`nearestShaftDistM`),5e4),0,5e4),r=Lr(e,`shaftKind`),i=typeof r==`string`&&Mr.has(r)?r:`none`;if(i===`none`||n>=49e3)return`${Pr.none} · ${Math.round(t*100)}% enclosed`;let a=Ir(Lr(e,`shaftBearingDeg`),0)%360,o=a<0?a+360:a,s=Nr[Math.round(o/45)%8]??`N`,c=Math.round(n)<1e3?`${Math.round(n)} m`:`${(n/1e3).toFixed(1)} km`;return`${Pr[i]} ${c} ${s}`}function Hr(e){let t=Fr(Ir(Lr(e,`headlampCharge`),1),0,1),n=Fr(Ir(Lr(e,`waterDepthM`),0),0,500),r=Fr(Ir(Lr(e,`skylightLux`),.5),0,1),i=Lr(e,`headlampOn`)?`Lamp ${Math.round(t*100)}%`:`Lamp Off`;return Lr(e,`flooded`)||n>=.35?`Flooded${n>0?` ${n.toFixed(1)} m`:``} · ${i}`:`Sky ${Math.round(r*100)}% · ${i}`}var Ur=e({CAVES_HUD_CSS:()=>Wr,default:()=>qr}),Wr=`
.aw-panel.aw-p-caves-hud {
  min-width: 14.5em;
  max-width: min(19.5em, calc(100vw - 24px));
  max-width: min(19.5em, calc(100dvw - 24px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.52em 0.74em;
  border-radius: var(--aw-radius, 0.8em);
  background: #0e1420;
  background-color: #0e1420;
  color: #f4f7fc;
  border: 1px solid #6b88b0;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
.aw-panel.aw-p-caves-hud[hidden],
html.aw-clean .aw-panel.aw-p-caves-hud,
body.aw-clean .aw-panel.aw-p-caves-hud,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-caves-hud,
.aw-ui.aw-clean .aw-panel.aw-p-caves-hud,
.aw-clean .aw-panel.aw-p-caves-hud {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-caves-hud,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-caves-hud,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-caves-hud,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-caves-hud {
  max-height: calc(100dvh - 328px);
}
.aw-p-caves-hud .aw-ch-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.55em;
}
.aw-p-caves-hud .aw-ch-depth {
  font-size: 0.96em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #f4f7fc;
  white-space: nowrap;
}
.aw-p-caves-hud .aw-ch-status {
  font-size: 0.80em;
  font-weight: 700;
  color: #7ef2a6;
  white-space: nowrap;
}
.aw-p-caves-hud .aw-ch-status[data-hazard="deep"] {
  color: #93e5ff;
}
.aw-p-caves-hud .aw-ch-status[data-hazard="low-lamp"] {
  color: #ffd07b;
}
.aw-p-caves-hud .aw-ch-status[data-hazard="flooded"] {
  color: #ff9f9f;
}
.aw-p-caves-hud .aw-ch-meter {
  position: relative;
  height: 0.44em;
  margin-top: 0.38em;
  border-radius: 999px;
  background: #1b2538;
  border: 1px solid #485b7a;
  overflow: hidden;
}
.aw-p-caves-hud .aw-ch-fill {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 100%;
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 0.12s linear;
  background: #7ef2a6;
}
.aw-p-caves-hud .aw-ch-fill[data-hazard="deep"] {
  background: #93e5ff;
}
.aw-p-caves-hud .aw-ch-fill[data-hazard="low-lamp"] {
  background: #ffd07b;
}
.aw-p-caves-hud .aw-ch-fill[data-hazard="flooded"] {
  background: #ff9f9f;
}
.aw-p-caves-hud .aw-ch-shaft,
.aw-p-caves-hud .aw-ch-sub {
  margin-top: 0.30em;
  font-size: 0.78em;
  font-variant-numeric: tabular-nums;
  color: #cfe0f5;
}
.aw-p-caves-hud .aw-ch-actions {
  display: flex;
  gap: 0.4em;
  margin-top: 0.44em;
}
.aw-ui button.aw-ch-btn,
button.aw-ch-btn {
  min-height: 26px;
  padding: 0.22em 0.55em;
  border-radius: 0.45em;
  border: 1px solid #597299;
  background: #182336;
  background-color: #182336;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-ch-btn:hover:not(:disabled),
button.aw-ch-btn:hover:not(:disabled) {
  background: #23334e;
  background-color: #23334e;
  border-color: #93e5ff;
}
.aw-ui button.aw-ch-btn:focus-visible,
button.aw-ch-btn:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
.aw-ui button.aw-ch-btn[aria-pressed="true"],
button.aw-ch-btn[aria-pressed="true"] {
  background: #273752;
  background-color: #273752;
  border-color: #93e5ff;
  color: #cfefff;
}
.aw-p-caves-hud .aw-ch-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-caves-hud .aw-ch-fill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-caves-hud,
  .aw-p-caves-hud .aw-ch-meter {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-panel.aw-p-caves-hud {
    border-color: Highlight;
  }
  .aw-p-caves-hud .aw-ch-depth,
  .aw-p-caves-hud .aw-ch-status,
  .aw-p-caves-hud .aw-ch-shaft,
  .aw-p-caves-hud .aw-ch-sub {
    color: CanvasText;
  }
  .aw-p-caves-hud .aw-ch-fill {
    forced-color-adjust: none;
    background: Highlight;
  }
  .aw-ui button.aw-ch-btn,
  .aw-ui button.aw-ch-btn:hover:not(:disabled),
  button.aw-ch-btn,
  button.aw-ch-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    background-color: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-ch-btn[aria-pressed="true"],
  .aw-ui button.aw-ch-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-ch-btn[aria-pressed="true"],
  button.aw-ch-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    background-color: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-ch-btn:disabled,
  button.aw-ch-btn:disabled {
    background: ButtonFace;
    background-color: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-ch-btn:focus-visible,
  button.aw-ch-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Gr=Wr,Kr={safe:`Sheltered`,deep:`Deep Cavern`,"low-lamp":`Darkness Alert`,flooded:`Flooded Chamber`},qr={id:`caves-hud`,area:`bottom-left`,order:35,mount({el:e}){let t=e.ownerDocument??document;e.hidden=!0;let n=!1,r=!1,i=!1,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=``,g=``,_=e=>{if(!n)try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(Ar,{detail:{action:e,headlampOn:i}}))}catch{}},x=()=>{if(r)return;r=!0,a=v(`style`,{},Gr),o=v(`span`,{class:`aw-ch-depth`},`Surface · 0 m`),s=v(`span`,{class:`aw-ch-status`,"data-hazard":`safe`},`Sheltered`);let t=v(`div`,{class:`aw-ch-head`},o,s);l=v(`div`,{class:`aw-ch-fill`,"data-hazard":`safe`}),c=v(`div`,{class:`aw-ch-meter`,role:`meter`,"aria-label":`Cave enclosure depth ratio`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`0`,"aria-valuetext":`0% enclosed`},l),u=v(`div`,{class:`aw-ch-shaft`},`Sealed Rock · 0% enclosed`),d=v(`div`,{class:`aw-ch-sub`},`Sky 50% · Lamp Off`),f=v(`button`,{type:`button`,class:`aw-ch-btn`,"data-action":`toggle-headlamp`,"aria-pressed":`false`},`Headlamp Off`),p=v(`button`,{type:`button`,class:`aw-ch-btn`,"data-action":`ping-shaft`},`Ping Shaft`),f.addEventListener(`click`,()=>{n||(i=!i,f&&(b(f,`aria-pressed`,i?`true`:`false`),y(f,i?`Headlamp On`:`Headlamp Off`)),_(`toggle-headlamp`))}),p.addEventListener(`click`,()=>{n||_(`ping-shaft`)});let h=v(`div`,{class:`aw-ch-actions`},f,p);m=v(`div`,{class:`aw-ch-live`,"aria-live":`polite`,"aria-atomic":`true`}),e.setAttribute(`aria-label`,`Subterranean cavern depth and headlamp status`),e.append(a,t,c,u,d,h,m)},S=t=>{if(n)return;if(!t.active||!t.visible){e.hidden=!0;return}x(),e.hidden=!1,i=t.headlampOn;let r=zr(t),a=Kr[r],p=Br(t),_=Vr(t),v=Hr(t),S=Math.round(t.enclosure*100);if(o&&y(o,p),s&&(y(s,a),b(s,`data-hazard`,r)),c&&(b(c,`aria-valuenow`,String(S)),b(c,`aria-valuetext`,`${S}% enclosed ${a}`)),l){b(l,`data-hazard`,r);let e=`scaleX(${Number(t.enclosure.toFixed(3))})`;e!==h&&(l.style.transform=e,h=e)}u&&y(u,_),d&&y(d,v),f&&(b(f,`aria-pressed`,i?`true`:`false`),y(f,i?`Headlamp On`:`Headlamp Off`));let C=`${r}:${t.shaftKind}:${t.flooded}`;m&&C!==g&&(g=C,y(m,`${a}, ${p}, ${_}`))},C=e=>{if(n||!e||typeof e!=`object`)return;let t=Rr(e.detail);t&&S(t)};try{t.addEventListener(Or,C)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(kr))}catch{}return{render(){},destroy(){if(!n){n=!0,r=!1,h=``,g=``;try{t.removeEventListener(Or,C)}catch{}a?.remove(),e.replaceChildren(),e.removeAttribute(`aria-label`),e.hidden=!0,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null}}}}},Jr=`arcward:chord-drive`,Yr=`arcward:chord-drive-ready`,Xr=`arcward:chord-drive-action`,Zr=.05,Qr=new Set([`locked`,`standby`,`armed`,`climb`,`coast`,`reentry`,`abort`]),$r={locked:`In Atmosphere`,standby:`Chord Ready`,armed:`Chord Armed`,climb:`Pulse Climb`,coast:`Ballistic Coast`,reentry:`Entry Flare`,abort:`Manual Handoff`},ei=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`];function ti(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function ni(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function ri(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function ii(e){if(typeof e==`number`&&Number.isFinite(e))return e>0?e:0}function ai(e){if(typeof e!=`string`)return;let t=e.trim();if(!(t.length===0||t.length>32))return/^[a-z0-9-]+$/i.test(t)?t:void 0}function oi(e){if(!Array.isArray(e)||e.length<2)return;let t=[],n=Math.min(e.length,32);for(let r=0;r<n;r++){let n=e[r];if(!n||typeof n!=`object`||Array.isArray(n))continue;let i=ri(n,`x`),a=ri(n,`y`);typeof i==`number`&&Number.isFinite(i)&&typeof a==`number`&&Number.isFinite(a)&&t.push({x:ni(i,0,1),y:ni(a,0,1)})}return t.length>=2?t:void 0}function si(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=!!ri(t,`active`),r=ri(t,`visible`),i=r===void 0||!!r,a=ri(t,`phase`),o=typeof a==`string`&&Qr.has(a)?a:`locked`,s=ni(ti(ri(t,`airSlabTopM`),3e4),1e3,1e6),c=ni(ti(ri(t,`altitudeM`),0),-1e5,0xe8d4a51000),l=ri(t,`aboveAirSlab`),u=l===void 0?c>=s:!!l,d=ri(t,`bearingDeg`),f;if(typeof d==`number`&&Number.isFinite(d)){let e=(d%360+360)%360;f=e>=360||e===0?0:e}let p=ii(ri(t,`distanceM`)),m=ii(ri(t,`apexAltM`)),h=ii(ri(t,`etaS`)),g=ri(t,`effectiveG`),_=typeof g==`number`&&Number.isFinite(g)?ni(g,0,20):void 0,v=ii(ri(t,`peakMach`)),y=ri(t,`progress`),b=typeof y==`number`&&Number.isFinite(y)?ni(y,0,1):void 0;return{active:n,visible:i,phase:o,aboveAirSlab:u,altitudeM:c,airSlabTopM:s,targetSector:ai(ri(t,`targetSector`)),bearingDeg:f,distanceM:p,apexAltM:m,etaS:h,effectiveG:_,peakMach:v,progress:b,previewPoints:oi(ri(t,`previewPoints`))}}function ci(e){return typeof e==`number`&&Number.isFinite(e)&&e<=.05}function li(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0 m`;if(e>=1e5)return`${Math.round(e/1e3).toLocaleString(`en-US`)} km`;let t=Math.round(e);if(t>=1e3){let t=Math.round(e/100)/10;return t>=100?`${Math.round(t).toLocaleString(`en-US`)} km`:`${t.toFixed(1)} km`}return`${t} m`}function ui(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0.0 km`;if(e>=1e5)return`${Math.round(e/1e3).toLocaleString(`en-US`)} km`;let t=Math.round(e/100)/10;return t>=100?`${Math.round(t).toLocaleString(`en-US`)} km`:`${t.toFixed(1)} km`}function di(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0 s`;let t=Math.round(e);if(t<60)return`${t} s`;let n=Math.floor(t/60),r=t%60;return`${n}m ${String(r).padStart(2,`0`)}s`}function fi(e){if(typeof e!=`number`||!Number.isFinite(e))return`—`;let t=(e%360+360)%360,n=Math.round(t)%360,r=Math.round(t/45)%8;return`${String(n).padStart(3,`0`)}° ${ei[r]??`N`}`}function pi(e){if(!e||typeof e!=`object`||Array.isArray(e))return`Chord drive offline`;let t=e,n=ri(t,`phase`),r=typeof n==`string`&&Qr.has(n)?n:`locked`,i=ni(ti(ri(t,`airSlabTopM`),3e4),1e3,1e6),a=ni(ti(ri(t,`altitudeM`),0),-1e5,0xe8d4a51000),o=ri(t,`aboveAirSlab`),s=o===void 0?a>=i:!!o,c=ii(ri(t,`etaS`)),l=ai(ri(t,`targetSector`));return!s&&(r===`locked`||r===`standby`)?`Climb above air slab: ${ui(Math.max(0,i-a))}`:r===`standby`?`Above air slab · Aim & press G to lock chord`:r===`armed`?`Chord locked${l?` · ${l}`:``} · Press H to launch`:r===`climb`?c===void 0?`Pulse climb active`:`Pulse climb · ETA ${di(c)}`:r===`coast`?c===void 0?`Ballistic coast`:`Ballistic coast · ETA ${di(c)}`:r===`reentry`?c===void 0?`Auto entry-brake flare`:`Auto entry-brake · ${di(c)}`:`Manual ship control restored`}function mi(e){if(!Array.isArray(e)||e.length<2)return``;let t=``,n=0,r=Math.min(e.length,32);for(let i=0;i<r;i++){let r=e[i];if(!r||typeof r!=`object`||Array.isArray(r))continue;let a=ri(r,`x`),o=ri(r,`y`);if(typeof a!=`number`||!Number.isFinite(a)||typeof o!=`number`||!Number.isFinite(o))continue;let s=(4+ni(a,0,1)*112).toFixed(1),c=(28-ni(o,0,1)*24).toFixed(1);t+=n===0?`M${s},${c}`:` L${s},${c}`,n++}return n>=2?t:``}var hi=e({CHORD_ARC_CSS:()=>_i,default:()=>Ci,mountChordArcPanel:()=>Si}),gi=`http://www.w3.org/2000/svg`,_i=`
.aw-panel.aw-p-chord-arc {
  min-width: 15.5em;
  max-width: min(20em, calc(100vw - 24px));
  max-width: min(20em, calc(100dvw - 24px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.56em 0.78em;
  border-radius: var(--aw-radius, 0.8em);
  background: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.86)));
  background-color: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.86)));
  color: var(--aw-text, #f4f7fc);
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.26));
}
.aw-panel.aw-p-chord-arc[hidden],
html.aw-clean .aw-panel.aw-p-chord-arc,
body.aw-clean .aw-panel.aw-p-chord-arc,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-chord-arc,
.aw-ui.aw-clean .aw-panel.aw-p-chord-arc,
.aw-clean .aw-panel.aw-p-chord-arc {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-chord-arc,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-chord-arc,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-chord-arc,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-chord-arc {
  max-height: calc(100dvh - 328px);
}
.aw-p-chord-arc .aw-ca-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-p-chord-arc .aw-ca-phase {
  font-size: 0.9em;
  font-weight: 700;
  letter-spacing: 0.015em;
  color: var(--aw-text, #f4f7fc);
  white-space: nowrap;
}
.aw-p-chord-arc .aw-ca-phase[data-phase="armed"],
.aw-p-chord-arc .aw-ca-phase[data-phase="climb"],
.aw-p-chord-arc .aw-ca-phase[data-phase="coast"] {
  color: #93e5ff;
}
.aw-p-chord-arc .aw-ca-phase[data-phase="reentry"] {
  color: #ffd07b;
}
.aw-p-chord-arc .aw-ca-gbadge {
  padding: 0.14em 0.48em;
  border-radius: 999px;
  font-size: 0.74em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: rgb(255 255 255 / 0.12);
  color: #dbe7f5;
  border: 1px solid rgb(255 255 255 / 0.22);
  white-space: nowrap;
}
.aw-p-chord-arc .aw-ca-gbadge[data-weightless="true"] {
  background: #0d3b4c;
  color: #b8f3ff;
  border-color: #67e8f9;
}
.aw-p-chord-arc .aw-ca-readiness {
  margin-top: 0.28em;
  font-size: 0.8em;
  font-variant-numeric: tabular-nums;
  color: #d6e1f0;
}
.aw-p-chord-arc .aw-ca-arc {
  display: block;
  width: 100%;
  height: 2.1em;
  margin-top: 0.34em;
  border-radius: 0.35em;
  background: rgb(255 255 255 / 0.06);
  border: 1px solid rgb(255 255 255 / 0.14);
}
.aw-p-chord-arc .aw-ca-arc[hidden] {
  display: none;
}
.aw-p-chord-arc .aw-ca-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.38em;
  margin-top: 0.4em;
}
.aw-p-chord-arc .aw-ca-grid[hidden] {
  display: none;
}
.aw-p-chord-arc .aw-ca-cell {
  display: flex;
  flex-direction: column;
  gap: 0.08em;
}
.aw-p-chord-arc .aw-ca-lbl {
  font-size: 0.68em;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #b7c6db;
}
.aw-p-chord-arc .aw-ca-val {
  font-size: 0.82em;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #f4f7fc;
  white-space: nowrap;
}
.aw-p-chord-arc .aw-ca-bar {
  position: relative;
  height: 0.32em;
  margin-top: 0.38em;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.16);
  overflow: hidden;
}
.aw-p-chord-arc .aw-ca-bar[hidden] {
  display: none;
}
.aw-p-chord-arc .aw-ca-fill {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  transform: scaleX(0);
  background: #7dd3fc;
  transition: transform 0.1s linear;
  will-change: transform;
}
.aw-p-chord-arc .aw-ca-actions {
  display: flex;
  gap: 0.38em;
  margin-top: 0.44em;
}
.aw-p-chord-arc .aw-ca-actions[hidden] {
  display: none;
}
.aw-ui .aw-p-chord-arc button.aw-ca-btn,
.aw-p-chord-arc button.aw-ca-btn {
  flex: 1 1 0;
  padding: 0.32em 0.56em;
  border-radius: 0.45em;
  border: 1px solid rgb(203 213 225 / 0.42);
  background: #17263d;
  color: #f4f7fc;
  font: 600 0.78em/1.2 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui .aw-p-chord-arc button.aw-ca-btn:hover,
.aw-ui .aw-p-chord-arc button.aw-ca-btn:focus-visible,
.aw-p-chord-arc button.aw-ca-btn:hover,
.aw-p-chord-arc button.aw-ca-btn:focus-visible {
  background: #1e3454;
  border-color: #93c5fd;
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}
.aw-p-chord-arc .aw-ca-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-chord-arc .aw-ca-fill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-chord-arc {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: Highlight;
  }
  .aw-p-chord-arc .aw-ca-phase,
  .aw-p-chord-arc .aw-ca-readiness,
  .aw-p-chord-arc .aw-ca-lbl,
  .aw-p-chord-arc .aw-ca-val,
  .aw-p-chord-arc .aw-ca-gbadge {
    color: CanvasText;
  }
  .aw-p-chord-arc .aw-ca-gbadge[data-weightless="true"] {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-p-chord-arc .aw-ca-fill {
    forced-color-adjust: none;
    background: Highlight;
    border-color: Highlight;
  }
  .aw-p-chord-arc .aw-ca-bar,
  .aw-p-chord-arc .aw-ca-arc {
    border: 1px solid CanvasText;
  }
  .aw-ui .aw-p-chord-arc button.aw-ca-btn,
  .aw-p-chord-arc button.aw-ca-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-ui .aw-p-chord-arc button.aw-ca-btn:hover,
  .aw-ui .aw-p-chord-arc button.aw-ca-btn:focus-visible,
  .aw-p-chord-arc button.aw-ca-btn:hover,
  .aw-p-chord-arc button.aw-ca-btn:focus-visible {
    background: ButtonFace;
    color: ButtonText;
    border-color: Highlight;
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-ui .aw-p-chord-arc button.aw-ca-btn:disabled,
  .aw-p-chord-arc button.aw-ca-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
}
`,vi=_i,yi=new WeakMap;function bi(e){if(!e.head||typeof e.createElement!=`function`)return null;let t=yi.get(e);if(t)return t.refs+=1,t.style.isConnected||e.head.append(t.style),t.style;let n=e.createElement(`style`);return n.setAttribute(`data-aw-style`,`chord-arc`),n.textContent=vi,e.head.append(n),yi.set(e,{style:n,refs:1}),n}function xi(e){let t=yi.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),yi.delete(e)))}function Si(e){let t=e.ownerDocument??document;e.classList.add(`aw-panel`,`aw-p-chord-arc`),e.hidden=!0;let n=!1,r=!1,i=!1,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=`target`,C=null,w=``,T=``,E=``,D=e=>{if(!n)try{t.dispatchEvent(new CustomEvent(Xr,{detail:{action:e}}))}catch{}},O=()=>{if(r||n)return;r=!0,bi(t)?i=!0:a=v(`style`,{},vi),o=v(`span`,{class:`aw-ca-phase`,"data-phase":`locked`},`In Atmosphere`),s=v(`span`,{class:`aw-ca-gbadge`,"data-weightless":`false`},`1.00 g`);let y=v(`div`,{class:`aw-ca-head`},o,s);c=v(`div`,{class:`aw-ca-readiness`},`Climb above air slab: 30.0 km`),l=t.createElementNS(gi,`svg`),l.setAttribute(`class`,`aw-ca-arc`),l.setAttribute(`viewBox`,`0 0 120 32`),l.setAttribute(`aria-hidden`,`true`),l.setAttribute(`hidden`,``);let b=t.createElementNS(gi,`line`);b.setAttribute(`x1`,`4`),b.setAttribute(`y1`,`28`),b.setAttribute(`x2`,`116`),b.setAttribute(`y2`,`28`),b.setAttribute(`stroke`,`rgba(203, 213, 225, 0.35)`),b.setAttribute(`stroke-width`,`1`),u=t.createElementNS(gi,`path`),u.setAttribute(`fill`,`none`),u.setAttribute(`stroke`,`#7dd3fc`),u.setAttribute(`stroke-width`,`2`),u.setAttribute(`stroke-linecap`,`round`),l.append(b,u),f=v(`span`,{class:`aw-ca-val`},`—`),p=v(`span`,{class:`aw-ca-val`},`—`),m=v(`span`,{class:`aw-ca-val`},`—`),d=v(`div`,{class:`aw-ca-grid`,hidden:``},v(`div`,{class:`aw-ca-cell`},v(`span`,{class:`aw-ca-lbl`},`Target`),f),v(`div`,{class:`aw-ca-cell`},v(`span`,{class:`aw-ca-lbl`},`Apex`),p),v(`div`,{class:`aw-ca-cell`},v(`span`,{class:`aw-ca-lbl`},`ETA`),m)),g=v(`div`,{class:`aw-ca-fill`}),h=v(`div`,{class:`aw-ca-bar`,role:`progressbar`,"aria-label":`Chord flight progress`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`0`,hidden:``},g),x=v(`button`,{type:`button`,class:`aw-ca-btn`},`Lock Target (G)`),x.addEventListener(`click`,()=>D(S)),_=v(`div`,{class:`aw-ca-actions`,hidden:``},x),C=v(`div`,{class:`aw-ca-live`,"aria-live":`polite`,"aria-atomic":`true`}),e.setAttribute(`aria-label`,`Sub-orbital chord drive`),a?e.append(a,y,c,l,d,h,_,C):e.append(y,c,l,d,h,_,C)},k=t=>{if(n)return;let r=si(t);if(!r)return;if(!r.active||r.visible===!1){e.hidden=!0;return}O(),e.hidden=!1;let i=$r[r.phase],a=ci(r.effectiveG);if(o&&(y(o,i),b(o,`data-phase`,r.phase)),s){let e=r.effectiveG===void 0?`1.00 g`:a?`0.00 g · Weightless`:`${r.effectiveG.toFixed(2)} g`;y(s,e),b(s,`data-weightless`,String(a))}c&&y(c,pi(r));let v=r.phase===`armed`||r.phase===`climb`||r.phase===`coast`||r.phase===`reentry`;if(l&&u){let e=v?mi(r.previewPoints):``;e.length>0?(l.removeAttribute(`hidden`),e!==w&&(u.setAttribute(`d`,e),w=e)):l.setAttribute(`hidden`,``)}if(d&&f&&p&&m&&(d.hidden=!v,v)){let e=r.bearingDeg===void 0?``:fi(r.bearingDeg),t=r.distanceM===void 0?``:li(r.distanceM),n=e&&t?`${e} · ${t}`:t||r.targetSector||`—`;y(f,n),y(p,r.apexAltM===void 0?`—`:ui(r.apexAltM)),y(m,r.etaS===void 0?`—`:di(r.etaS))}let D=r.phase===`climb`||r.phase===`coast`||r.phase===`reentry`;if(h&&g&&(h.hidden=!D,D)){let e=r.progress??0,t=Math.round(e*100);b(h,`aria-valuenow`,String(t));let n=`scaleX(${Number(e.toFixed(3))})`;n!==T&&(g.style.transform=n,T=n)}_&&x&&(D?(_.hidden=!1,S=`abort`,y(x,`Abort Chord (H)`)):r.phase===`armed`?(_.hidden=!1,S=`engage`,y(x,`Engage Pulse (H)`)):r.aboveAirSlab&&r.phase===`standby`?(_.hidden=!1,S=`target`,y(x,`Lock Target (G)`)):_.hidden=!0);let k=`${r.phase}:${a?`0g`:`g`}`;C&&k!==E&&(E=k,y(C,a?`${i}, weightless 0.00 g chord`:`${i}: ${pi(r)}`))},A=e=>{!n&&e&&typeof e==`object`&&k(e.detail)};try{t.addEventListener(Jr,A)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(Yr))}catch{}return{applySnapshot:k,render(){},destroy(){if(!n){n=!0,r=!1,w=``,T=``,E=``,S=`target`;try{t.removeEventListener(Jr,A)}catch{}i&&(i=!1,xi(t)),a?.remove(),e.replaceChildren(),e.removeAttribute(`aria-label`),e.hidden=!0,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,C=null}}}}var Ci={id:`chord-arc`,area:`bottom-right`,order:6,mount({el:e}){return Si(e)}},wi=2.5,Ti={0:`SPIN`,90:`+RIM`,180:`ANTI`,270:`-RIM`},Ei=[`Spinward`,`Spin · +Rim`,`Rim +u`,`Anti · +Rim`,`Anti-spin`,`Anti · -Rim`,`Rim -u`,`Spin · -Rim`];function Di(e){if(!Number.isFinite(e))return 0;let t=(e%360+360)%360;return t>=360||t===0?0:t}function Oi(e){let t=Di(e);return Ei[Math.floor((t+22.5)%360/45)]??`Spinward`}function ki(e){let t=Math.round(Di(e))%360;return`${String(t).padStart(3,`0`)}° ${Oi(t)}`}function Ai(e=15){if(!Number.isFinite(e)||e<1)return[];let t=Math.min(Math.floor(720/e+1e-9),720),n=[];for(let r=0;r<=t;r++){let t=-180+r*e;if(t>540+1e-9)break;let i=t===0?0:t,a=Di(i),o=Object.hasOwn(Ti,a)?Ti[a]:void 0,s=o!==void 0,c=a%45==0;n.push({deg:i,label:o??(c?`${a}°`:``),major:s})}return n}function ji(e,t=wi,n=240){let r=Di(e),i=Number.isFinite(t)&&t>0?t:wi,a=(Number.isFinite(n)&&n>0?n:240)*.5-(r+180)*i;if(!Number.isFinite(a)){let e=120-(r+180)*wi;return e===0?0:e}return a===0?0:a}var Mi=e({COMPASS_CSS:()=>Pi,COMPASS_STYLE_ID:()=>Ni,default:()=>zi}),Ni=`aw-compass-style`,Pi=`
.aw-panel.aw-p-compass {
  position: fixed;
  top: max(12px, env(safe-area-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  width: 240px;
  max-width: calc(100dvw - 26em);
  padding: 0.28em 0 0.22em;
  border-radius: 999px;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
}
.aw-panel.aw-p-compass[hidden],
.aw-ui.aw-phone .aw-panel.aw-p-compass,
html.aw-clean .aw-panel.aw-p-compass,
body.aw-clean .aw-panel.aw-p-compass,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-compass,
.aw-ui.aw-clean .aw-panel.aw-p-compass,
.aw-clean .aw-panel.aw-p-compass { display: none; }
@media (max-width: 720px) {
  .aw-panel.aw-p-compass { display: none; }
}
.aw-p-compass .aw-compass-window {
  position: relative;
  width: 240px;
  height: 1.35em;
  overflow: hidden;
  mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
}
.aw-p-compass .aw-compass-track {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  will-change: transform;
}
.aw-p-compass .aw-compass-tick {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1;
}
.aw-p-compass .aw-compass-mark {
  width: 1px;
  height: 4px;
  background: var(--aw-line);
}
.aw-p-compass .aw-compass-tick.aw-major .aw-compass-mark {
  height: 6px;
  background: var(--aw-accent);
}
.aw-p-compass .aw-compass-lbl {
  margin-top: 2px;
  font-size: 0.68em;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: var(--aw-dim);
  white-space: nowrap;
}
.aw-p-compass .aw-compass-tick.aw-major .aw-compass-lbl {
  color: var(--aw-text);
}
.aw-p-compass .aw-compass-caret {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 2px;
  height: 8px;
  border-radius: 1px;
  background: var(--aw-accent);
}
.aw-p-compass .aw-compass-readout {
  text-align: center;
  font-size: 0.76em;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--aw-text);
  margin-top: 0.1em;
}
@media (prefers-reduced-motion: reduce) {
  .aw-panel.aw-p-compass,
  .aw-panel.aw-p-compass * {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-compass {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-compass .aw-compass-readout,
  .aw-p-compass .aw-compass-lbl {
    color: CanvasText;
  }
  .aw-p-compass .aw-compass-caret,
  .aw-p-compass .aw-compass-tick.aw-major .aw-compass-mark {
    background: Highlight;
  }
}
`;function Fi(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}var Ii=new WeakMap;function Li(e){let t=Ii.get(e)??0;Ii.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-compass-style`))return;let r=e.createElement(`style`);r.id=Ni,r.textContent=Pi,n.append(r)}function Ri(e){let t=Ii.get(e)??0,n=Math.max(0,t-1);n===0?(Ii.delete(e),e.getElementById(Ni)?.remove()):Ii.set(e,n)}var zi={id:`compass`,area:`top-left`,order:45,mount({state:e,el:t}){let n=t.ownerDocument,r=!0,i=!1;Li(n),t.setAttribute(`aria-hidden`,`true`);let a=v(`div`,{class:`aw-compass-track`}),o=Ai(15);for(let e of o){let t=(e.deg+180)*wi,n=v(`span`,{class:e.major?`aw-compass-tick aw-major`:`aw-compass-tick`},v(`span`,{class:`aw-compass-mark`}),...e.label?[v(`span`,{class:`aw-compass-lbl`},e.label)]:[]);n.style.left=`${t}px`,a.append(n)}let s=v(`div`,{class:`aw-compass-window`},a,v(`span`,{class:`aw-compass-caret`})),c=v(`div`,{class:`aw-compass-readout`});t.append(s,c);let l=NaN,u=()=>{if(i)return;let t=Fi(e?.address,`look`),n=Array.isArray(t)&&Object.hasOwn(t,0)?t[0]:0,r=Di(typeof n==`number`?n:0),o=Math.round(r*2);if(o===l)return;l=o;let s=ji(r),u=s===0?0:s;a.style.transform=`translate3d(${u.toFixed(2)}px, 0, 0)`,y(c,ki(r))};return u(),{render(e){i||e&&e.size>0&&!e.has(`address`)||u()},destroy(){i||(i=!0,r&&(r=!1,Ri(n)))}}}};function Bi(e){if(!e||typeof e!=`object`)return!1;let t,n;try{t=e.innerWidth,n=e.innerHeight}catch{return!1}return!Number.isFinite(t)||!Number.isFinite(n)?!1:n>t}function Vi(e){if(!e||typeof e!=`object`)return!1;let t=!1;try{t=e.matchMedia?.(`(pointer: coarse)`)?.matches===!0}catch{t=!1}if(!t)return!1;let n,r;try{n=e.innerWidth,r=e.innerHeight}catch{return!1}return!Number.isFinite(n)||!Number.isFinite(r)||n<=0||r<=0?!1:Math.min(n,r)<500}var Hi=[`ring-picker`,`time`,`mode`,`share`,`telemetry-notice`,`perf-hud`,`errors`],Ui=[`survey-readout`],Wi=[`controls-hint`,`audio-captions`],Gi=new Set([`mobile-menu`,`touch-controls`,`reticle`,`compass`,`waypoints`,`survey-callouts`,`discovery-toast`]),Ki=new Set(Ui),qi=new Set(Wi);function Ji(e){return typeof e!=`string`||e.length===0?`stay`:Ki.has(e)?`top-centre`:qi.has(e)?`bottom-centre`:Gi.has(e)?`stay`:`sheet`}var Yi=`
/* The corner areas are layout only on a phone: thumbs dragging over their empty parts
   must reach the canvas (below 640x520 the laptop CSS makes them full grid cells). */
.aw-ui.aw-phone .aw-area { pointer-events: none; }
.aw-ui.aw-phone .aw-top-right {
  top: max(8px, env(safe-area-inset-top, 0px));
  right: max(8px, env(safe-area-inset-right, 0px));
}
.aw-ui.aw-phone .aw-bottom-right {
  bottom: max(8px, env(safe-area-inset-bottom, 0px));
  right: max(8px, env(safe-area-inset-right, 0px));
}
.aw-ui.aw-phone .aw-panel.aw-p-mobile-menu {
  padding: 0;
  border: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
}
.aw-ui.aw-phone .aw-menu-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45em;
  min-width: 48px;
  min-height: 48px;
  padding: 0 0.95em;
  border-radius: 999px;
  border: 1px solid var(--aw-line);
  background: linear-gradient(180deg, var(--aw-surface-hi), transparent 45%), var(--aw-bg);
  backdrop-filter: blur(14px) saturate(1.25);
  box-shadow: 0 1px 0 inset rgb(255 255 255 / 0.14), 0 8px 22px rgb(0 0 0 / 0.42);
  font-weight: 600;
  touch-action: manipulation;
}
.aw-ui.aw-phone .aw-menu-icon,
.aw-ui.aw-phone .aw-menu-icon::before,
.aw-ui.aw-phone .aw-menu-icon::after {
  display: block;
  width: 16px;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
}
.aw-ui.aw-phone .aw-menu-icon { position: relative; }
.aw-ui.aw-phone .aw-menu-icon::before,
.aw-ui.aw-phone .aw-menu-icon::after {
  content: "";
  position: absolute;
  left: 0;
}
.aw-ui.aw-phone .aw-menu-icon::before { top: -5px; }
.aw-ui.aw-phone .aw-menu-icon::after { top: 5px; }
.aw-ui.aw-phone .aw-menu-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--aw-accent);
  box-shadow: 0 0 0 2px #0a0d14;
}
.aw-ui.aw-phone .aw-menu-dot[hidden] { display: none; }
.aw-ui.aw-phone .aw-phone-top {
  position: absolute;
  top: max(8px, env(safe-area-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: min(27.5em, calc(100vw - 2 * (48px + 24px)));
  /* Keep out of the thumb zones: they start 40% of the way down. */
  max-height: calc(40dvh - max(8px, env(safe-area-inset-top, 0px)) - 4px);
  overflow: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.aw-ui.aw-phone .aw-phone-top > .aw-panel { max-width: 100%; }
.aw-ui.aw-phone .aw-phone-bottom {
  position: absolute;
  bottom: max(8px, env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  /* The middle third only: the thirds either side are the thumbs'. */
  width: calc(100vw / 3 - 16px);
  max-height: calc(100dvh - 40dvh - 16px);
  overflow: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.aw-ui.aw-phone .aw-phone-bottom > .aw-panel { max-width: 100%; }
/* Portrait: the survey readout and hints share one column under the Menu button. */
@media (orientation: portrait) {
  .aw-ui.aw-phone .aw-phone-top {
    top: calc(max(8px, env(safe-area-inset-top, 0px)) + 60px);
    width: calc(100vw - 32px);
    max-width: calc(100vw - 32px);
    max-height: calc(40dvh - max(8px, env(safe-area-inset-top, 0px)) - 64px);
    align-items: stretch;
  }
}
.aw-ui.aw-phone .aw-phone-bottom .aw-row { flex-wrap: wrap; }
html.aw-clean .aw-ui.aw-phone .aw-phone-top,
html.aw-clean .aw-ui.aw-phone .aw-phone-bottom,
body.aw-clean .aw-ui.aw-phone .aw-phone-top,
body.aw-clean .aw-ui.aw-phone .aw-phone-bottom,
.aw-clean .aw-ui.aw-phone .aw-phone-top,
.aw-clean .aw-ui.aw-phone .aw-phone-bottom,
.aw-ui.aw-phone.aw-clean .aw-phone-top,
.aw-ui.aw-phone.aw-clean .aw-phone-bottom { display: none; }
/* Toasts are brief: on a phone they show at the top centre, clear of both thumbs. */
.aw-ui.aw-phone .aw-toast {
  top: max(8px, env(safe-area-inset-top, 0px));
  bottom: auto;
  z-index: 1;
  max-width: calc(100vw - 2 * (48px + 24px));
  white-space: normal;
  text-align: center;
  border-radius: 1em;
}
.aw-ui.aw-phone .aw-sheet {
  pointer-events: auto;
  position: fixed;
  inset: 0 0 0 auto;
  margin: 0;
  width: min(46em, 100vw);
  max-width: 100vw;
  height: 100dvh;
  max-height: 100dvh;
  padding: 0;
  border: 0;
  border-left: 1px solid var(--aw-line);
  background: #0b0e16;
  color: var(--aw-text);
  box-shadow: -16px 0 40px rgb(0 0 0 / 0.5);
  overscroll-behavior: contain;
}
.aw-ui.aw-phone .aw-sheet[open] {
  display: flex;
  flex-direction: column;
  animation: aw-sheet-in 0.18s ease-out;
}
.aw-ui.aw-phone .aw-sheet::backdrop { background: rgb(0 0 0 / 0.45); }
@keyframes aw-sheet-in {
  from { transform: translateX(24px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.aw-ui.aw-phone .aw-sheet-head {
  display: flex;
  align-items: center;
  gap: 0.75em;
  padding:
    max(8px, env(safe-area-inset-top, 0px))
    max(12px, env(safe-area-inset-right, 0px))
    8px
    16px;
  border-bottom: 1px solid var(--aw-line);
}
.aw-ui.aw-phone .aw-sheet-head h2 {
  flex: 1;
  margin: 0;
  font-size: 1.05em;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.aw-ui.aw-phone .aw-sheet-close {
  min-width: 48px;
  min-height: 48px;
}
.aw-ui.aw-phone .aw-sheet-body {
  flex: 1;
  overflow: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(19em, 100%), 1fr));
  align-content: start;
  align-items: start;
  gap: 10px;
  padding:
    12px
    max(12px, env(safe-area-inset-right, 0px))
    max(12px, env(safe-area-inset-bottom, 0px))
    12px;
}
.aw-ui.aw-phone .aw-sheet-body > .aw-panel {
  max-width: none;
  max-height: none;
  overflow: visible;
  backdrop-filter: none;
  box-shadow: none;
}
.aw-ui.aw-phone .aw-sheet-body > .aw-hud,
.aw-ui.aw-phone .aw-sheet-body > .aw-p-perf-hud { width: auto; }
.aw-ui.aw-phone .aw-sheet button,
.aw-ui.aw-phone .aw-sheet select { min-height: 44px; }
.aw-ui.aw-phone .aw-quality-row { flex-wrap: wrap; }
@media (prefers-reduced-motion: reduce) {
  .aw-ui.aw-phone .aw-sheet[open] { animation: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .aw-ui.aw-phone .aw-menu-btn { backdrop-filter: none; background: var(--aw-bg-strong); }
}
@media (forced-colors: active) {
  .aw-ui.aw-phone .aw-sheet {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-ui.aw-phone .aw-menu-btn,
  .aw-ui.aw-phone .aw-menu-btn:hover:not(:disabled),
  .aw-ui.aw-phone .aw-sheet button,
  .aw-ui.aw-phone .aw-sheet button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui.aw-phone .aw-menu-btn:disabled,
  .aw-ui.aw-phone .aw-sheet button:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui.aw-phone .aw-menu-btn:focus-visible,
  .aw-ui.aw-phone .aw-sheet button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-ui.aw-phone .aw-menu-dot { background: Highlight; }
}
`,Xi=e({CONTROLS_HINT_CSS:()=>aa,CONTROLS_HINT_STYLE_ID:()=>ia,HINTS_DISMISSED_KEY:()=>Zi,KNOWN_HINT_IDS:()=>ra,MAX_DISMISSED_STORAGE_CHARS:()=>Qi,default:()=>pa,parseDismissedHints:()=>ua}),Zi=`arcward.ui.dismissedHints`,Qi=4096,$i=[{id:`look-up`,text:`Look up — drag or click to look around (Tab frees cursor) and spot the ring arch overhead.`},{id:`move`,text:`Move with W A S D (Shift sprints) · press F to fly (Space up, C down · Scroll / [ ] speed · Shift 10x) · H hides UI.`},{id:`survey`,text:`Aim at the ground or arch to survey what you see and how far it is.`}],ea=[{id:`shared-controls`,text:`Click to look · W A S D move (Shift sprints) · F fly (Scroll / [ ] speed · Shift 10x) · aim to survey · H hides UI.`}],ta=[{id:`touch-look-up`,text:`Drag your right thumb to look around. Look up to see the ring arch overhead.`},{id:`touch-move`,text:`Left thumb moves (push edge to sprint). Fly takes off, Up/Down climb, slider scrubs speed. Menu has time, ring and share.`},{id:`touch-survey`,text:`Aim at the ground or the arch and tap Survey to see what it is and how far.`}],na=[{id:`touch-shared-controls`,text:`Left thumb moves (push edge to sprint), right thumb looks. Fly takes off (slider scrubs speed), Survey reads aim, Menu has the rest.`}],ra=new Set([...$i.map(e=>e.id),...ea.map(e=>e.id),...ta.map(e=>e.id),...na.map(e=>e.id)]),ia=`aw-controls-hint-style`,aa=`
.aw-panel.aw-p-controls-hint {
  max-width: min(26em, calc(100dvw - 24px));
}
.aw-panel.aw-p-controls-hint[hidden],
html.aw-clean .aw-panel.aw-p-controls-hint,
body.aw-clean .aw-panel.aw-p-controls-hint,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-controls-hint,
.aw-ui.aw-clean .aw-panel.aw-p-controls-hint,
.aw-clean .aw-panel.aw-p-controls-hint {
  display: none;
}
.aw-hint-text {
  margin: 0 0 0.5em;
  color: var(--aw-text);
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.aw-p-controls-hint .aw-row {
  justify-content: flex-end;
}
.aw-p-controls-hint button:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-controls-hint,
  .aw-p-controls-hint * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-controls-hint {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-p-controls-hint .aw-hint-text {
    color: CanvasText;
  }
  .aw-p-controls-hint button,
  .aw-p-controls-hint button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-p-controls-hint button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-controls-hint button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,oa=new WeakMap;function sa(e){let t=oa.get(e)??0;oa.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-controls-hint-style`))return;let r=e.createElement(`style`);r.id=ia,r.textContent=aa,n.append(r)}function ca(e){let t=oa.get(e)??0,n=Math.max(0,t-1);n===0?(oa.delete(e),e.getElementById(ia)?.remove()):oa.set(e,n)}function la(e){return{getItem(t){try{return(e??globalThis.localStorage)?.getItem(t)??null}catch{return null}},setItem(t,n){try{(e??globalThis.localStorage)?.setItem(t,n)}catch{}}}}function ua(e){if(typeof e!=`string`||!e||e.length>4096)return new Set;let t=new Set;for(let n of e.split(`,`)){let e=n.trim();e&&ra.has(e)&&t.add(e)}return t}function da(e){return ua(e.getItem(Zi))}function fa(e,t){let n=[...t].filter(e=>ra.has(e)).sort();e.setItem(Zi,n.join(`,`))}var pa={id:`controls-hint`,area:`top-left`,order:10,mount({api:e,el:t}){let n=la(e.storage),r=e.arrival??`fresh`,i=t.ownerDocument,a=i.defaultView,o=()=>{if(e.mobileLayout!==!0||a===null)return!1;try{return Vi(a)}catch{return!1}},s=c();function c(){return o()?r===`shared`?na:ta:r===`shared`?ea:$i}let l=da(n),u=!1,d=e=>{e!==u&&(u=e,e?sa(i):ca(i))},f=v(`p`,{class:`aw-hint-text`}),p=v(`button`,{type:`button`,"data-action":`dismiss`},`Dismiss`),m=v(`button`,{type:`button`,"data-action":`dismiss-all`},`Hide hints`),h=v(`div`,{class:`aw-row`},m,p),g=()=>s.filter(e=>!l.has(e.id)),_=()=>{let e=g(),n=e[0];n?(d(!0),t.hidden=!1,f.textContent=n.text,e.length>1?m.isConnected||h.prepend(m):m.remove(),f.isConnected||t.replaceChildren(f,h)):(d(!1),t.replaceChildren(),t.hidden=!0)},y=!1;if(p.addEventListener(`click`,()=>{if(y)return;let e=g()[0];e&&(l.add(e.id),fa(n,l),_())}),m.addEventListener(`click`,()=>{if(!y){for(let e of s)l.add(e.id);fa(n,l),_()}}),_(),!e.mobileLayout||a===null)return{destroy(){y||(y=!0,d(!1))}};let b;try{b=a.matchMedia?.(`(pointer: coarse)`)}catch{b=void 0}let x=()=>{if(y)return;let e=c();e!==s&&(s=e,_())};try{a.addEventListener?.(`resize`,x)}catch{}try{b?.addEventListener?.(`change`,x)}catch{}return{destroy(){if(!y){y=!0;try{a.removeEventListener?.(`resize`,x)}catch{}try{b?.removeEventListener?.(`change`,x)}catch{}d(!1)}}}}},ma=0xe8d4a51000,ha=0xe8d4a51000,ga=48;function _a(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function va(e,t){if(e.length<=t)return e;let n=t>0&&e.charCodeAt(t-1)>=55296&&e.charCodeAt(t-1)<=56319?t-1:t;return e.slice(0,n)}function ya(e){if(typeof e!=`string`)return``;let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n]??``)}return va(t.trim(),ga)}function ba(e){if(!Number.isFinite(e))return 1;let t=Math.min(6,Math.max(0,e));return t===0?0:t}function xa(e,t){let n=typeof e==`number`?ba(e):1;return Number.isFinite(t)?ba(Math.round((n+t)*1e3)/1e3):n}function Sa(e){if(!Number.isFinite(e)||e<=0)return`0 m/s`;let t=Math.min(e,ma),n=Math.round(t);if(n<1e3)return`${n} m/s`;let r=t/1e3;return r<9.95?`${r.toFixed(1)} km/s`:`${Math.round(r).toLocaleString(`en-US`)} km/s`}function Ca(e){if(!Number.isFinite(e))return`0 m`;let t=e<0?`-`:``,n=Math.min(Math.abs(e),ha),r=Math.round(n);if(r===0)return`0 m`;if(r<1e3)return`${t}${r} m`;let i=n/1e3;return i<99.95?`${t}${i.toFixed(1)} km`:`${t}${Math.round(i).toLocaleString(`en-US`)} km`}function wa(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;let t=_a(e,`mode`);if(t!==`walk`&&t!==`fly`)return``;let n=ya(_a(e,`sector`)),r=_a(e,`altitudeM`),i=typeof r==`number`&&Number.isFinite(r),a=i?Ca(r):``;if(t===`walk`)return n&&i?`${n} · ${a}`:n||(i?`h ${a}`:``);let o=[],s=_a(e,`speedMps`),c=_a(e,`flySpeedLog10`),l=typeof s==`number`&&Number.isFinite(s),u=typeof c==`number`&&Number.isFinite(c);return l&&(s>=.5||!u)?o.push(Sa(s)):u&&o.push(Sa(10**ba(c))),i&&o.push(`h ${a}`),n&&o.push(n),o.join(` · `)}var Ta=[{id:`none`,label:`Foot`,hint:`On foot · select Suit, Flycycle, or Ship · G cycles`},{id:`suit`,label:`Suit`,hint:`Suit dash · jump twice (Space) in mid-air · G cycles`},{id:`flycycle`,label:`Flycycle`,hint:`WASD carve · Space/C trim & hop · Shift boost · G cycles`},{id:`ship`,label:`Ship`,hint:`WASD thrust · Space/C climb · Shift burn to vacuum · G cycles`}],Ea=Ta[0],Da=new Map(Ta.map(e=>[e.id,e]));function Oa(e,t=!1){let n=typeof e==`string`&&Da.has(e)?e:`none`;return{tier:n,mounted:n===`flycycle`||n===`ship`,speedMps:0,velS:0,velU:0,velH:0,altAglM:0,energy:1,boostActive:!1,overWater:!1,grounded:!0,airDensity:1,effectiveG:1,rollRad:0,reducedMotion:t}}function ka(e){return(typeof e==`string`?Da.get(e):void 0)?.label??Ea.label}function Aa(e){return(typeof e==`string`?Da.get(e):void 0)?.hint??Ea.hint}function ja(e){let t=o.indexOf(e);return t<0?`suit`:o[(t+1)%o.length]??`none`}function Ma(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return NaN;let n=e;if(!Object.hasOwn(n,t))return NaN;let r=n[t];return typeof r==`number`?r:NaN}function Na(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let n=e;return Object.hasOwn(n,t)&&n[t]===!0}function Pa(e){if(!e||typeof e!=`object`||Array.isArray(e))return Sa(0);let t=Ma(e,`speedMps`),n=Ma(e,`velS`),r=Number.isFinite(t)?Math.max(0,t):0,i=Sa(r);return r<.5||!Number.isFinite(n)||Math.abs(n)<.5?i:n>0?`${i} · +s Spin`:`${i} · -s Anti`}function Fa(e){if(!e||typeof e!=`object`||Array.isArray(e))return`${Ca(0)} AGL`;let t=Ma(e,`altAglM`),n=Ca(Number.isFinite(t)?Math.max(0,t):0);return Na(e,`overWater`)?`${n} · Water`:`${n} AGL`}function Ia(e){if(!e||typeof e!=`object`||Array.isArray(e))return`1.00 g`;let t=Ma(e,`effectiveG`),n=Number.isFinite(t)?Math.min(1e3,Math.max(0,t)):1;return Na(e,`mounted`)&&n<.05?`0.00 g · Orbital float`:`${(Math.round(n*100)/100).toFixed(2)} g`}function La(e){if(typeof e!=`number`||!Number.isFinite(e))return`1.00 atm`;let t=Math.min(1e3,Math.max(0,e));return t<=.001?`Vacuum · Ballistic`:t<.25?`${t.toFixed(2)} atm · Thin air`:`${t.toFixed(2)} atm`}function Ra(e,t){let n=Math.round((Number.isFinite(e)?Math.min(1,Math.max(0,e)):1)*100),r=t?`Boosting`:n>=99?`Ready`:n<35?`Low`:`Recharging`;return{pct:n,status:r,text:`${n}% · ${r}`}}function za(e,t){if(!Number.isFinite(e))return`0° level`;let n=Math.round(e*180/Math.PI);if(!Number.isFinite(n)||Object.is(n,-0)||n===0)return`0° level`;let r=`${n>0?`+`:``}${n}°`;return t?`${r} calm`:r}var Ba=e({CRAFT_CSS:()=>Va,default:()=>Ga}),Va=`
.aw-panel.aw-p-craft[hidden],
html.aw-clean .aw-panel.aw-p-craft,
body.aw-clean .aw-panel.aw-p-craft,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-craft,
.aw-ui.aw-clean .aw-panel.aw-p-craft,
.aw-clean .aw-panel.aw-p-craft {
  display: none;
}
.aw-p-craft .aw-craft-tiers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35em;
}
.aw-p-craft .aw-craft-grid {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.25em 0.75em;
  margin-top: 0.52em;
  font-size: 0.94em;
}
.aw-p-craft .aw-craft-k { color: var(--aw-dim); white-space: nowrap; }
.aw-p-craft .aw-craft-v {
  color: var(--aw-text);
  font-weight: 550;
  text-align: end;
  font-variant-numeric: tabular-nums;
}
.aw-p-craft .aw-craft-meter-wrap {
  display: flex;
  align-items: center;
  gap: 0.55em;
  margin-top: 0.52em;
}
.aw-p-craft .aw-craft-track {
  flex: 1 1 auto;
  height: 0.52em;
  border-radius: 999px;
  overflow: hidden;
  background: rgb(255 255 255 / 0.16);
  border: 1px solid var(--aw-control-line);
}
.aw-p-craft .aw-craft-fill {
  height: 100%;
  width: 100%;
  background: var(--aw-accent);
  transform-origin: left center;
  transition: transform 0.12s linear;
}
.aw-p-craft .aw-craft-fill[data-boost="true"] { background: var(--aw-good); }
.aw-p-craft .aw-craft-fill[data-low="true"] { background: var(--aw-bad); }
.aw-p-craft .aw-craft-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  margin-top: 0.48em;
  flex-wrap: wrap;
}
.aw-p-craft .aw-craft-hint {
  margin-top: 0.44em;
  font-size: 0.88em;
  color: var(--aw-dim);
}
.aw-p-craft .aw-craft-warn {
  margin-top: 0.35em;
  font-size: 0.88em;
  color: var(--aw-warn);
}
.aw-p-craft .aw-craft-warn[hidden],
.aw-p-craft .aw-craft-instruments[hidden],
.aw-p-craft .aw-craft-body[hidden] { display: none; }
.aw-p-craft button:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-craft .aw-craft-fill { transition: none; }
}
@media (forced-colors: active) {
  .aw-p-craft .aw-craft-track {
    border-color: CanvasText;
    background: Canvas;
    forced-color-adjust: none;
  }
  .aw-p-craft .aw-craft-fill,
  .aw-p-craft .aw-craft-fill[data-boost="true"],
  .aw-p-craft .aw-craft-fill[data-low="true"] {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-p-craft button,
  .aw-p-craft button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-p-craft button[aria-pressed="true"],
  .aw-p-craft button[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-p-craft button:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-craft button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Ha=Va,Ua=[`craft`,`mode`];function Wa(e){if(e.size===0)return!0;for(let t of Ua)if(e.has(t))return!0;return!1}var Ga={id:`craft`,area:`bottom-right`,order:0,mount({api:e,state:t,el:n,set:r,toast:i}){if(!e.setCraftTier)return n.hidden=!0,{};let a=!1,o=v(`style`,{},Ha),s=new Map,c=v(`div`,{class:`aw-craft-tiers`,role:`group`,"aria-label":`Craft tier`},...Ta.map(n=>{let o=v(`button`,{type:`button`,"data-craft-tier":n.id,"aria-pressed":`false`,title:`${n.label} (G cycles tiers)`},n.label);return o.addEventListener(`click`,()=>{if(a)return;o.blur();let s=t.craft&&typeof t.craft==`object`&&!Array.isArray(t.craft)?t.craft:Oa(`none`,!1);if(s.tier!==n.id){try{e.setCraftTier?.(n.id)}catch{return}r({craft:Oa(n.id,!!s.reducedMotion)}),i(`Craft: ${n.label}`)}}),s.set(n.id,o),o})),l=v(`div`,{class:`aw-craft-warn`,hidden:!0},`Debug Fly active — switch to Walk (F) to pilot craft`),u=v(`span`,{class:`aw-craft-v`},`0 m/s`),d=v(`span`,{class:`aw-craft-v`},`0 m AGL`),f=v(`span`,{class:`aw-craft-v`},`1.00 g`),p=v(`span`,{class:`aw-craft-v`},`1.00 atm`),m=v(`span`,{class:`aw-craft-v`},`0° level`),h=v(`div`,{class:`aw-craft-grid`},v(`span`,{class:`aw-craft-k`},`Speed`),u,v(`span`,{class:`aw-craft-k`},`Clearance`),d,v(`span`,{class:`aw-craft-k`},`Apparent g`),f,v(`span`,{class:`aw-craft-k`},`Air`),p,v(`span`,{class:`aw-craft-k`},`Bank`),m),g=v(`div`,{class:`aw-craft-fill`,"data-boost":`false`,"data-low":`false`}),_=v(`div`,{class:`aw-craft-track`,role:`progressbar`,"aria-label":`Boost capacitor`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`100`},g),x=v(`span`,{class:`aw-craft-v`},`100% · Ready`),S=v(`div`,{class:`aw-craft-meter-wrap`},v(`span`,{class:`aw-craft-k`},`Boost`),_,x),w=v(`button`,{type:`button`,"data-action":`calm-roll`,"aria-pressed":`false`,title:`Reduce first-person banking roll amplitude`},`Calm roll`);w.addEventListener(`click`,()=>{if(a)return;w.blur();let n=t.craft&&typeof t.craft==`object`&&!Array.isArray(t.craft)?t.craft:Oa(`none`,!1),i=!n.reducedMotion;try{e.setCraftReducedMotion?.(i)}catch{return}r({craft:{...n,reducedMotion:i}})});let T=v(`div`,{class:`aw-craft-hint`},Aa(`none`)),E=v(`div`,{class:`aw-craft-instruments`,hidden:!0},h,S,v(`div`,{class:`aw-craft-foot`},w)),D=v(`div`,{class:`aw-body aw-craft-body`},c,l,E,T),O=C(`Craft`,D,!0);n.append(o,O.heading,D);let k=``;return{render(e){if(a||!Wa(e))return;let n=t.craft&&typeof t.craft==`object`&&!Array.isArray(t.craft)?t.craft:null,r=n,i=r&&Object.hasOwn(r,`tier`)&&typeof r.tier==`string`?r.tier:`none`,o=!!(r&&Object.hasOwn(r,`reducedMotion`)&&r.reducedMotion===!0),c=Oa(i,o),h=n?{...c,...n,tier:c.tier,reducedMotion:o}:c;for(let[e,t]of s)b(t,`aria-pressed`,String(h.tier===e));let v=Pa(h),S=Fa(h),C=Ia(h),D=La(h.airDensity),A=za(h.rollRad,h.reducedMotion),j=Ra(h.energy,h.boostActive);y(u,v),y(d,S),y(f,C),y(p,D),y(m,A),y(x,j.text),b(_,`aria-valuenow`,String(j.pct)),b(_,`aria-valuetext`,j.text),b(g,`data-boost`,String(h.boostActive)),b(g,`data-low`,String(!h.boostActive&&j.status===`Low`));let M=(j.pct/100).toFixed(2);M!==k&&(k=M,g.style.transform=`scaleX(${M})`),b(w,`aria-pressed`,String(h.reducedMotion)),E.hidden=h.tier===`none`,y(T,Aa(h.tier)),l.hidden=t.mode!==`fly`||h.tier===`none`,y(O.summary,`${ka(h.tier)} · ${v} · ${j.pct}%`)},destroy(){a||(a=!0,s.clear(),n.replaceChildren?.())}}}},Ka=e({DISCOVERY_TOAST_CSS:()=>Ya,DISCOVERY_TOAST_MS:()=>qa,DISCOVERY_TOAST_STYLE_ID:()=>Ja,default:()=>eo}),qa=4e3,Ja=`aw-discovery-toast-style`,Ya=`
.aw-panel.aw-p-discovery-toast {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  z-index: 16;
  max-width: min(26em, calc(100dvw - 32px));
}
.aw-panel.aw-p-discovery-toast:empty,
.aw-panel.aw-p-discovery-toast[hidden],
html.aw-clean .aw-panel.aw-p-discovery-toast,
body.aw-clean .aw-panel.aw-p-discovery-toast,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-discovery-toast,
.aw-ui.aw-clean .aw-panel.aw-p-discovery-toast,
.aw-clean .aw-panel.aw-p-discovery-toast { display: none; }
.aw-disc-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.16em;
  padding: 0.62em 1.25em;
  border-radius: var(--aw-radius);
  background: rgb(10 13 20 / 0.96);
  border: 1px solid rgb(255 200 114 / 0.55);
  border-top: 2px solid var(--aw-accent);
  box-shadow: 0 10px 28px rgb(0 0 0 / 0.48);
  text-align: center;
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.aw-disc-card.aw-disc-visible {
  opacity: 1;
  transform: translateY(0);
}
.aw-disc-card[hidden] { display: none; }
.aw-disc-kicker {
  font-size: 0.76em;
  font-weight: 650;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--aw-accent);
}
.aw-disc-name {
  font-size: 1.18em;
  font-weight: 650;
  color: var(--aw-text);
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: reduce) {
  .aw-disc-card {
    transform: none;
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-disc-card {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: Highlight;
  }
  .aw-disc-kicker { color: Highlight; }
  .aw-disc-name { color: CanvasText; }
}
`,Xa=new WeakMap;function Za(e){let t=Xa.get(e)??0;Xa.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-discovery-toast-style`))return;let r=e.createElement(`style`);r.id=Ja,r.textContent=Ya,n.append(r)}function Qa(e){let t=Xa.get(e)??0,n=Math.max(0,t-1);n===0?(Xa.delete(e),e.getElementById(Ja)?.remove()):Xa.set(e,n)}function $a(e){let t=typeof e.how==`string`?e.how:``,n=typeof e.atMs==`number`&&Number.isFinite(e.atMs)?e.atMs:0;return`${Yt(e.ref)}:${t}:${n}`}var eo={id:`discovery-toast`,area:`top-left`,order:54,mount({api:e,state:t,el:n}){let r=n.ownerDocument,i=v(`span`,{class:`aw-disc-kicker`}),a=v(`span`,{class:`aw-disc-name`}),o=v(`div`,{class:`aw-disc-card`,hidden:!0,"aria-hidden":`true`},i,a),c=v(`span`,{class:`aw-sr-only`,role:`status`,"aria-live":`polite`,"aria-atomic":`true`}),l=!1,u=!1,d=!1,f,p=null,m,h=()=>{l||(l=!0,u||(u=!0,Za(r)),n.append(o,c))},g=()=>{m!==void 0&&(clearTimeout(m),m=void 0)},_=()=>{g(),o.classList.remove(`aw-disc-visible`),o.hidden=!0};return{render(n){if(d||n.size>0&&!n.has(`latestDiscovery`)&&!n.has(`address`))return;if(!Xt(e.explore,t.address?.flags)){l&&(_(),y(c,``));return}h();let r=t.latestDiscovery,u=r&&typeof r==`object`&&!Array.isArray(r)?r:null;if(u===f)return;if(f=u,!u){_();return}let v=$a(u);if(v===p)return;p=v;let b=typeof u.nameSeed==`number`&&Number.isFinite(u.nameSeed)?u.nameSeed:0,x=s(u.kind,b),S=Jt(u.kind);y(i,`Discovered · ${S}`),y(a,x),o.hidden=!1,o.classList.add(`aw-disc-visible`),y(c,`Discovered ${S}: ${x}`),g(),m=setTimeout(()=>{m=void 0,d||(o.classList.remove(`aw-disc-visible`),o.hidden=!0)},qa)},destroy(){d||(d=!0,g(),u&&(u=!1,Qa(r)))}}}},to=`arcward:echo-stones`,no=`arcward:echo-stones-action`,ro=`arcward:echo-stones-ready`,io=`awEchoStonesEnabled`,ao=8,oo=[`crystal`,`brass`,`basalt`,`reed`],so=[`beacon`,`welcome`,`warning`,`wonder`,`farewell`,`mystery`],co=`crystal`,lo=`beacon`,uo=new Map([[`crystal`,`Crystal`],[`brass`,`Brass`],[`basalt`,`Basalt`],[`reed`,`Reed`]]),fo=new Map([[`beacon`,`Beacon`],[`welcome`,`Welcome`],[`warning`,`Warning`],[`wonder`,`Wonder`],[`farewell`,`Farewell`],[`mystery`,`Mystery`]]);function po(e){return typeof e==`string`&&uo.has(e)}function mo(e){return typeof e==`string`&&fo.has(e)}function ho(e){return uo.get(e)??`Crystal`}function go(e){return fo.get(e)??`Beacon`}function _o(e,t){return`${ho(e)} · ${go(t)}`}function vo(e){return Qe(typeof e==`number`?e:0)}var yo=new Set([`left`,`center`,`right`]);function bo(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function xo(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function So(e){return e===0?0:e}function Co(e,t=160){if(typeof e!=`string`)return``;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}return n}function wo(e){return typeof e!=`number`||!Number.isFinite(e)?0:So(Math.min(1,Math.max(0,e)))}function To(e){return typeof e!=`number`||!Number.isFinite(e)?NaN:So(Math.max(0,e))}function Eo(e){return typeof e==`number`&&Number.isFinite(e)?So(e):void 0}function Do(e){return typeof e==`string`&&yo.has(e)?e:`center`}function Oo(e){if(!bo(e))return null;let t={ts0:0,s:0,u:0,h:0};for(let n of[`ts0`,`s`,`u`,`h`]){let r=xo(e,n);if(typeof r!=`number`||!Number.isFinite(r))return null;t[n]=So(r)}return t}function ko(e){if(!bo(e))return{...Le};let t={direction:xo(e,`direction`),subject:xo(e,`subject`),distance:xo(e,`distance`),glyph:xo(e,`glyph`)};return Xe(t)?t:{...Le}}function Ao(e){if(!bo(e))return null;let t=Co(xo(e,`id`),64).trim();if(!t)return null;let n=Oo(xo(e,`pos`));if(!n)return null;let r=xo(e,`timbre`),i=xo(e,`cadence`),a=ko(xo(e,`phrase`)),o=xo(e,`label`),s=typeof o==`string`?Co(o):Ze(a),c=Co(xo(e,`author`),64);return{id:t,pos:n,timbre:po(r)?r:co,cadence:mo(i)?i:lo,phrase:a,label:s,patina:wo(xo(e,`patina`)),distanceM:To(xo(e,`distanceM`)),direction:Do(xo(e,`direction`)),author:c}}function jo(e){if(!bo(e))return null;let t=Co(xo(e,`stoneId`),64).trim(),n=xo(e,`timbre`),r=xo(e,`cadence`),i=Co(xo(e,`label`));return{stoneId:t||null,active:xo(e,`active`)===!0,progress:wo(xo(e,`progress`)),timbre:po(n)?n:null,cadence:mo(r)?r:null,label:i,direction:Do(xo(e,`direction`)),patina:wo(xo(e,`patina`))}}function Mo(e){if(e===null)return null;if(!bo(e))return;let t=xo(e,`kind`),n=xo(e,`text`);if(t!==`info`&&t!==`error`||typeof n!=`string`)return;let r=Co(n),i=Eo(xo(e,`nonce`));return i===void 0?{kind:t,text:r}:{kind:t,text:r,nonce:i}}function No(e){if(!bo(e))return null;let t={active:xo(e,`active`)===!0},n=Eo(xo(e,`openComposerNonce`));n!==void 0&&(t.openComposerNonce=n);let r=xo(e,`stones`);if(Array.isArray(r)){let e=[];for(let t=0;t<r.length&&e.length<256;t++){let n=Ao(r[t]);n&&e.push(n)}t.stones=e}let i=xo(e,`nearest`);i===null?t.nearest=null:i!==void 0&&(t.nearest=Ao(i));let a=Eo(xo(e,`totalCount`));a!==void 0&&(t.totalCount=a);let o=Eo(xo(e,`maxCount`));o!==void 0&&(t.maxCount=o);let s=xo(e,`playbackPolicy`);(s===`manual`||s===`auto`)&&(t.playbackPolicy=s);let c=xo(e,`playback`);c!==void 0&&(t.playback=jo(c));let l=Mo(xo(e,`statusMessage`));l!==void 0&&(t.statusMessage=l);let u=xo(e,`readView`);return typeof u==`function`&&(t.readView=u),t}var Po=e({ECHO_STONES_CSS:()=>Fo,default:()=>Ro}),Fo=`
.aw-panel.aw-p-echo-stones {
  width: auto;
  max-width: min(26em, calc(100dvw - 24px));
  padding: 0.48em 0.64em;
  display: flex;
  flex-direction: column;
  gap: 0.48em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
}
.aw-panel.aw-p-echo-stones[hidden],
.aw-ui.aw-clean .aw-p-echo-stones,
html.aw-clean .aw-p-echo-stones,
body.aw-clean .aw-p-echo-stones,
body:has(.aw-ui.aw-clean) .aw-p-echo-stones,
.aw-clean .aw-p-echo-stones,
.aw-ui.aw-clean .aw-echo-markers-layer,
html.aw-clean .aw-echo-markers-layer,
body.aw-clean .aw-echo-markers-layer,
body:has(.aw-ui.aw-clean) .aw-echo-markers-layer,
.aw-clean .aw-echo-markers-layer {
  display: none;
}
.aw-echo-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  flex-wrap: wrap;
}
.aw-echo-open-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-echo-badge {
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-echo-proximity {
  display: flex;
  flex-direction: column;
  gap: 0.42em;
  padding: 0.56em 0.68em;
  border-radius: var(--aw-radius);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  border: 1px solid var(--aw-control-line);
  color: var(--aw-text);
}
.aw-echo-proximity[hidden] { display: none; }
.aw-echo-proximity[data-playing="true"] {
  border-color: var(--aw-accent);
}
.aw-echo-prox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  flex-wrap: wrap;
}
.aw-echo-dir {
  display: inline-flex;
  align-items: center;
  gap: 0.28em;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-accent);
}
.aw-echo-meta {
  font-size: 0.82em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
}
.aw-echo-transcript {
  margin: 0;
  font-size: 0.92em;
  font-weight: 600;
  line-height: 1.35;
  color: var(--aw-text);
}
.aw-echo-progress-track {
  height: 3px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.14);
  overflow: hidden;
}
.aw-echo-progress-track[hidden] { display: none; }
.aw-echo-progress-fill {
  height: 100%;
  width: 0%;
  background: var(--aw-accent);
  transition: width 120ms linear;
}
.aw-echo-prox-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.38em;
}
.aw-ui button.aw-echo-play-btn {
  min-height: 30px;
  padding: 0.24em 0.68em;
  font-size: 0.84em;
  font-weight: 650;
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  color: var(--aw-text);
}
.aw-ui button.aw-echo-policy-btn {
  min-height: 30px;
  padding: 0.24em 0.58em;
  font-size: 0.8em;
}
.aw-ui button.aw-echo-policy-btn[aria-pressed="true"] {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  font-weight: 650;
}
.aw-echo-markers-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 2;
}
.aw-echo-markers-layer[hidden] { display: none; }
.aw-ui button.aw-echo-marker {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.34em;
  max-width: 17em;
  min-height: 28px;
  padding: 0.22em 0.56em;
  border-radius: 999px;
  background: rgb(10 13 20 / 0.92);
  border: 1px solid rgb(162 214 255 / 0.7);
  color: var(--aw-text);
  font-size: 0.82em;
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.52);
  will-change: transform;
}
.aw-ui button.aw-echo-marker[hidden] { display: none; }
.aw-ui button.aw-echo-marker[data-playing="true"] {
  border-color: var(--aw-accent);
  box-shadow: 0 0 12px rgb(255 200 114 / 0.4), 0 2px 10px rgb(0 0 0 / 0.52);
}
.aw-ui button.aw-echo-marker:focus-visible,
.aw-ui button.aw-echo-open-btn:focus-visible,
.aw-ui button.aw-echo-play-btn:focus-visible,
.aw-ui button.aw-echo-policy-btn:focus-visible,
.aw-ui button.aw-echo-chip:focus-visible,
.aw-ui button.aw-echo-submit:focus-visible,
.aw-ui button.aw-echo-secondary:focus-visible,
.aw-echo-field select:focus-visible {
  outline: 2px solid var(--aw-accent);
  outline-offset: 2px;
}
.aw-echo-marker-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #9dd4ff;
}
.aw-ui button.aw-echo-marker[data-playing="true"] .aw-echo-marker-dot {
  background: var(--aw-accent);
}
.aw-echo-marker-label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--aw-text);
}
.aw-echo-marker-dist {
  flex: 0 0 auto;
  font-size: 0.9em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
}
.aw-echo-dialog {
  width: min(29em, calc(100dvw - 24px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 1em 1.12em;
  border-radius: var(--aw-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  color: var(--aw-text);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.68);
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-echo-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-echo-dialog::backdrop {
  background: rgb(5 8 14 / 0.62);
}
.aw-echo-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  margin-bottom: 0.7em;
}
.aw-echo-dialog-title {
  margin: 0;
  font-size: 1.04em;
  font-weight: 700;
  color: var(--aw-text);
}
.aw-echo-form {
  display: flex;
  flex-direction: column;
  gap: 0.72em;
}
.aw-echo-section {
  display: flex;
  flex-direction: column;
  gap: 0.35em;
  border: 0;
  margin: 0;
  padding: 0;
}
.aw-echo-section legend {
  font-size: 0.76em;
  font-weight: 650;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-dim);
  margin-bottom: 0.14em;
}
.aw-echo-chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.36em;
}
.aw-ui button.aw-echo-chip {
  min-height: 32px;
  padding: 0.28em 0.64em;
  font-size: 0.84em;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-control-bg);
  color: var(--aw-text);
  cursor: pointer;
}
.aw-ui button.aw-echo-chip[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: var(--aw-accent-bg);
  font-weight: 650;
}
.aw-echo-preview-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  flex-wrap: wrap;
}
.aw-echo-wheel {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55em;
}
.aw-echo-field {
  display: flex;
  flex-direction: column;
  gap: 0.24em;
}
.aw-echo-field label {
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-echo-field select {
  min-height: 36px;
  padding: 0.34em 0.52em;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: #141a28;
  color: var(--aw-text);
  font: inherit;
}
.aw-echo-preview-out {
  padding: 0.56em 0.72em;
  border-radius: var(--aw-control-radius);
  background: #121826;
  border: 1px solid var(--aw-line);
  color: var(--aw-text);
  font-weight: 600;
}
.aw-echo-status {
  min-height: 1.3em;
  font-size: 0.86em;
  color: var(--aw-dim);
}
.aw-echo-status[data-kind="error"] {
  color: var(--aw-bad);
}
.aw-echo-status[data-kind="info"] {
  color: var(--aw-good);
}
.aw-echo-dialog-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5em;
  margin-top: 0.2em;
}
.aw-echo-dialog-actions-right {
  display: flex;
  gap: 0.5em;
}
.aw-ui button.aw-echo-submit {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  color: var(--aw-text);
  font-weight: 650;
  min-height: 36px;
  padding: 0.36em 0.9em;
}
.aw-ui button.aw-echo-secondary {
  min-height: 36px;
  padding: 0.36em 0.8em;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-echo-marker,
  .aw-echo-dialog,
  .aw-echo-dialog::backdrop,
  .aw-echo-progress-fill {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-echo-proximity,
  .aw-echo-dialog,
  .aw-echo-preview-out {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ui button.aw-echo-marker,
  button.aw-echo-marker,
  .aw-ui button.aw-echo-open-btn,
  button.aw-echo-open-btn,
  .aw-ui button.aw-echo-play-btn,
  button.aw-echo-play-btn,
  .aw-ui button.aw-echo-policy-btn,
  button.aw-echo-policy-btn,
  .aw-ui button.aw-echo-chip,
  button.aw-echo-chip,
  .aw-ui button.aw-echo-submit,
  button.aw-echo-submit,
  .aw-ui button.aw-echo-secondary,
  button.aw-echo-secondary {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    box-shadow: none;
  }
  .aw-echo-marker-label,
  .aw-echo-marker-dist {
    color: inherit;
  }
  .aw-ui button.aw-echo-policy-btn[aria-pressed="true"],
  button.aw-echo-policy-btn[aria-pressed="true"],
  .aw-ui button.aw-echo-chip[aria-pressed="true"],
  button.aw-echo-chip[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-echo-field select {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border-color: FieldText;
  }
  .aw-echo-dir,
  .aw-echo-badge {
    color: Highlight;
  }
  .aw-echo-marker-dot,
  .aw-echo-progress-fill {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-echo-progress-track {
    forced-color-adjust: none;
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-ui button.aw-echo-marker[data-playing="true"],
  .aw-echo-proximity[data-playing="true"] {
    border: 2px solid Highlight;
  }
  .aw-ui button.aw-echo-marker:focus-visible,
  .aw-ui button.aw-echo-open-btn:focus-visible,
  .aw-ui button.aw-echo-play-btn:focus-visible,
  .aw-ui button.aw-echo-policy-btn:focus-visible,
  .aw-ui button.aw-echo-chip:focus-visible,
  .aw-ui button.aw-echo-submit:focus-visible,
  .aw-ui button.aw-echo-secondary:focus-visible,
  button.aw-echo-marker:focus-visible,
  button.aw-echo-open-btn:focus-visible,
  button.aw-echo-play-btn:focus-visible,
  button.aw-echo-policy-btn:focus-visible,
  button.aw-echo-chip:focus-visible,
  button.aw-echo-submit:focus-visible,
  button.aw-echo-secondary:focus-visible,
  .aw-echo-field select:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Io=Fo;function Lo(e){let t=e.activeElement;for(let e=0;e<16&&t?.shadowRoot?.activeElement;e++)t=t.shadowRoot.activeElement;return t instanceof HTMLElement?t:null}var Ro={id:`echo-stones`,area:`bottom-left`,order:55,mount({api:e,state:t,el:n}){let r=n.ownerDocument,i=r.defaultView,a=l(),o={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:1.2},s={x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0};n.hidden=!0;let c=!1,u=!1,d=!1,f=0,p=0,m=-1,h=[],g=null,_=0,x=24,C=`manual`,w=null,T=co,E=lo,D={...Le},O=null,k,A=()=>{try{if(e.readViewSnapshot?.(a))return!0}catch{}try{if(k?.(a))return!0}catch{}return!1},j=()=>!!(e.readViewSnapshot||k),M=[],N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=null,V=null,H=null,U=null,W=null,G=new Map,ee=new Map,K=null,q=null,te=null,J=null,Y=null,X=null,Z=null,Q=e=>{if(!d)try{typeof CustomEvent==`function`&&r.dispatchEvent(new CustomEvent(no,{detail:e}))}catch{}},ne=()=>{for(let[e,t]of G)b(t,`aria-pressed`,String(e===T));for(let[e,t]of ee)b(t,`aria-pressed`,String(e===E));Y&&y(Y,`${_o(T,E)} — ${Ze(D)}`),Z&&(Z.disabled=g===null,y(Z,g&&Number.isFinite(g.distanceM)?`Remove Nearest (${de(g.distanceM)})`:`Remove Nearest`)),F&&y(F,`${_}/${x}`)},re=()=>{if(!I||!L||!R||!z||!B||!V||!H||!U)return;let e=!!w?.active,t=g;if(!t&&!e){I.hidden=!0,b(I,`data-playing`,`false`);return}I.hidden=!1,b(I,`data-playing`,String(e));let n=Nn(e&&w?w.direction:t?.direction??`center`);y(L,`${n.chevron} ${n.tag}`),b(L,`aria-label`,`Echo-Stone ${n.aria}`);let r=(e&&w?.timbre?w.timbre:t?.timbre)??`crystal`,i=(e&&w?.cadence?w.cadence:t?.cadence)??`beacon`,a=t&&Number.isFinite(t.distanceM)?de(t.distanceM):`Nearby`,o=vo(e&&w?w.patina:t?.patina??0);if(y(R,`${a} · ${_o(r,i)} · ${o}`),e&&w){y(z,w.label),B.hidden=!1;let e=Number.isFinite(w.progress)?w.progress:0,t=Math.round(Math.min(1,Math.max(0,e))*100);V.style.width=`${t}%`,y(H,`Stop`),b(H,`aria-label`,`Stop Echo-Stone playback`)}else y(z,`Echo-Stone nearby — press Play to resonate`),B.hidden=!0,V.style.width=`0%`,y(H,`Play Echo`),b(H,`aria-label`,`Play nearby Echo-Stone`);let s=C===`auto`;b(U,`aria-pressed`,String(s)),y(U,s?`Auto-play: On`:`Auto-play: Off`)},$=()=>{if(!(d||!W||W.open)){if(O=Lo(r)??P,e.exitPointerLock?.(),e.releaseGameInput?.(),ne(),typeof W.showModal==`function`)try{W.showModal(),W.setAttribute(`aria-modal`,`true`)}catch{W.removeAttribute(`aria-modal`),W.setAttribute(`open`,``)}else W.removeAttribute(`aria-modal`),W.setAttribute(`open`,``);G.get(T)?.focus()}},ie=()=>{let e=O;O=null,!d&&e?.isConnected&&typeof e.focus==`function`&&e.focus()},ae=()=>{if(W){if(!W.open&&!W.hasAttribute(`open`))W.removeAttribute(`aria-modal`),O=null;else if(W.removeAttribute(`aria-modal`),W.open&&typeof W.close==`function`)try{W.close()}catch{W.removeAttribute(`open`),ie()}else W.removeAttribute(`open`),ie()}},oe=()=>{f!==0&&i&&(i.cancelAnimationFrame(f),f=0)},se=()=>{for(let e of M)e.button.hidden=!0,e.stoneId=``;N&&(N.hidden=!0)},ce=()=>{let e=Math.min(h.length,8);if(!c||e===0||!A()){se();return}N&&(N.hidden=!1);let n=N?.clientWidth||i?.innerWidth||1280,r=N?.clientHeight||i?.innerHeight||720;o.pos.ts0=a.ts0,o.pos.s=a.s,o.pos.u=a.u,o.pos.h=a.h,o.yaw=a.yaw,o.pitch=a.pitch,o.fovRad=a.fovRad;let l=t.ring.radiusM,u=t.ring.circumferenceM,d=!1;for(let t=0;t<e;t++){let e=h[t],i=M[t];if(!e||!i)continue;if(De(o,e.pos,l,u,n,r,s),s.offScreen||!Number.isFinite(s.distanceM)||!Number.isFinite(s.x)||!Number.isFinite(s.y)){i.button.hidden=!0,i.stoneId=``,i.visibleThisFrame=!1,i.sizeDirty=!1;continue}let a=i.button.hidden;i.button.hidden=!1,i.visibleThisFrame=!0,i.projX=s.x,i.projY=s.y,i.stoneId=e.id,b(i.button,`data-echo-id`,e.id);let c=String(!!(w?.active&&w.stoneId===e.id));c!==i.lastPlaying&&(i.lastPlaying=c,b(i.button,`data-playing`,c));let f=_o(e.timbre,e.cadence),p=de(s.distanceM),m=!!a||i.halfW===0;f!==i.lastLabel&&(i.lastLabel=f,y(i.label,f),b(i.button,`aria-label`,`Play Echo-Stone (${f}), ${p}`),m=!0),p!==i.lastDist&&(i.lastDist=p,y(i.dist,p),m=!0),i.sizeDirty=m,m&&(d=!0)}for(let t=e;t<M.length;t++){let e=M[t];e&&(e.button.hidden=!0,e.stoneId=``,e.visibleThisFrame=!1,e.sizeDirty=!1)}if(d)for(let t=0;t<e;t++){let e=M[t];e?.visibleThisFrame&&e.sizeDirty&&(e.halfW=e.button.offsetWidth*.5,e.halfH=e.button.offsetHeight*.5,e.sizeDirty=!1)}for(let t=0;t<e;t++){let e=M[t];if(!e?.visibleThisFrame)continue;let i=Math.max(12,e.halfW+12),a=Math.max(12,e.halfH+12),o=n>i*2?Math.max(i,Math.min(n-i,e.projX)):n*.5,s=r>a*2?Math.max(a,Math.min(r-a,e.projY)):r*.5;Math.abs(o-e.lastX)<.25&&Math.abs(s-e.lastY)<.25||(e.lastX=o,e.lastY=s,e.button.dataset.x=o.toFixed(1),e.button.dataset.y=s.toFixed(1),e.button.style.transform=`translate3d(${o.toFixed(1)}px, ${s.toFixed(1)}px, 0) translate(-50%, -50%)`)}},le=()=>{if(f=0,!d&&c&&h.length!==0&&(ce(),!d&&c&&i&&h.length>0&&j()))try{f=i.requestAnimationFrame(le)}catch{f=0}},ue=()=>{if(d||!c||h.length===0||!j())oe();else if(f===0&&i)try{f=i.requestAnimationFrame(le)}catch{f=0}},fe=()=>{if(u)return;u=!0;let e=r.createDocumentFragment();e.append(v(`style`,{},Io)),N=v(`div`,{class:`aw-echo-markers-layer`,role:`region`,"aria-label":`Nearby resonance Echo-Stones`,hidden:!0});for(let e=0;e<8;e++){let e=v(`span`,{class:`aw-echo-marker-dot`,"aria-hidden":`true`}),t=v(`span`,{class:`aw-echo-marker-label`}),n=v(`span`,{class:`aw-echo-marker-dist`}),r=v(`button`,{type:`button`,class:`aw-echo-marker`,hidden:!0,"data-playing":`false`},e,t,n),i={button:r,label:t,dist:n,stoneId:``,lastX:NaN,lastY:NaN,lastLabel:``,lastDist:``,lastPlaying:`false`,halfW:0,halfH:0,projX:0,projY:0,sizeDirty:!1,visibleThisFrame:!1};r.addEventListener(`click`,()=>{!d&&i.stoneId&&(w?.active&&w.stoneId===i.stoneId?Q({type:`stop`}):Q({type:`play`,id:i.stoneId}))}),M.push(i),N.append(r)}(n.closest(`.aw-ui`)??r.body).append(N),F=v(`span`,{class:`aw-echo-badge`},`${_}/${x}`),P=v(`button`,{type:`button`,class:`aw-echo-open-btn`,"aria-keyshortcuts":`N`},`Echo-Stone`,F),P.addEventListener(`click`,()=>{d||$()}),e.append(v(`div`,{class:`aw-echo-bar`},P)),L=v(`span`,{class:`aw-echo-dir`}),R=v(`span`,{class:`aw-echo-meta`}),z=v(`p`,{class:`aw-echo-transcript`,role:`status`,"aria-live":`polite`,"aria-atomic":`true`}),V=v(`div`,{class:`aw-echo-progress-fill`}),B=v(`div`,{class:`aw-echo-progress-track`,hidden:!0,"aria-hidden":`true`},V),H=v(`button`,{type:`button`,class:`aw-echo-play-btn`,"data-action":`toggle-play`},`Play Echo`),H.addEventListener(`click`,()=>{d||(w?.active?Q({type:`stop`}):g&&Q({type:`play`,id:g.id}))}),U=v(`button`,{type:`button`,class:`aw-echo-policy-btn`,"data-action":`toggle-policy`,"aria-pressed":`false`},`Auto-play: Off`),U.addEventListener(`click`,()=>{if(d)return;let e=C===`auto`?`manual`:`auto`;C=e,re(),Q({type:`setPolicy`,policy:e})}),I=v(`section`,{class:`aw-echo-proximity`,hidden:!0,"data-playing":`false`,"aria-label":`Nearby Echo-Stone resonance`},v(`div`,{class:`aw-echo-prox-head`},L,R),z,B,v(`div`,{class:`aw-echo-prox-actions`},H,U)),e.append(I);let t=S(`echo-dialog-title`),i=v(`button`,{type:`button`,class:`aw-echo-secondary`,"aria-label":`Close Echo-Stone composer`},`Close`);i.addEventListener(`click`,()=>{d||ae()});let a=v(`div`,{class:`aw-echo-chip-grid`});for(let e of oo){let t=v(`button`,{type:`button`,class:`aw-echo-chip`,"data-timbre":e,"aria-pressed":String(e===T)},ho(e));t.addEventListener(`click`,()=>{d||(T=e,ne())}),G.set(e,t),a.append(t)}let o=v(`div`,{class:`aw-echo-chip-grid`});for(let e of so){let t=v(`button`,{type:`button`,class:`aw-echo-chip`,"data-cadence":e,"aria-pressed":String(e===E)},go(e));t.addEventListener(`click`,()=>{d||(E=e,ne())}),ee.set(e,t),o.append(t)}let s=v(`button`,{type:`button`,class:`aw-echo-secondary`,"data-action":`preview-tone`},`Preview Tone`);s.addEventListener(`click`,()=>{d||Q({type:`preview`,timbre:T,cadence:E})});let c=S(`echo-dir`),l=S(`echo-subj`),f=S(`echo-dist`),p=S(`echo-glyph`);K=v(`select`,{id:c,name:`direction`},...Ne.map(e=>v(`option`,{value:e,selected:e===D.direction},He(e)))),q=v(`select`,{id:l,name:`subject`},...Pe.map(e=>v(`option`,{value:e,selected:e===D.subject},Ue(e)))),te=v(`select`,{id:f,name:`distance`},...Fe.map(e=>v(`option`,{value:e,selected:e===D.distance},We(e)))),J=v(`select`,{id:p,name:`glyph`},...Ie.map(e=>v(`option`,{value:e,selected:e===D.glyph},Ge(e))));let m=()=>{if(d)return;let e={direction:K?.value??Le.direction,subject:q?.value??Le.subject,distance:te?.value??Le.distance,glyph:J?.value??Le.glyph};Xe(e)&&(D=e,ne())};K.addEventListener(`change`,m),q.addEventListener(`change`,m),te.addEventListener(`change`,m),J.addEventListener(`change`,m),Y=v(`output`,{class:`aw-echo-preview-out`,"aria-live":`polite`}),X=v(`div`,{class:`aw-echo-status`,role:`status`,"aria-live":`polite`}),Z=v(`button`,{type:`button`,class:`aw-echo-secondary`,"data-action":`remove-nearest`,disabled:!0},`Remove Nearest`),Z.addEventListener(`click`,()=>{!d&&g&&Q({type:`remove`,id:g.id})});let h=v(`button`,{type:`button`,class:`aw-echo-secondary`,"data-action":`cancel`},`Cancel`);h.addEventListener(`click`,()=>{d||ae()});let y=v(`button`,{type:`submit`,class:`aw-echo-submit`,"data-action":`place`},`Place Echo-Stone`),b=v(`form`,{class:`aw-echo-form`},v(`fieldset`,{class:`aw-echo-section`},v(`legend`,{},`Resonator Timbre`),a),v(`fieldset`,{class:`aw-echo-section`},v(`legend`,{},`Harmonic Cadence`),o,v(`div`,{class:`aw-echo-preview-row`},s)),v(`fieldset`,{class:`aw-echo-section`},v(`legend`,{},`Tier 1 Phrase Caption`),v(`div`,{class:`aw-echo-wheel`},v(`div`,{class:`aw-echo-field`},v(`label`,{for:c},`Direction`),K),v(`div`,{class:`aw-echo-field`},v(`label`,{for:l},`Subject`),q),v(`div`,{class:`aw-echo-field`},v(`label`,{for:f},`Distance`),te),v(`div`,{class:`aw-echo-field`},v(`label`,{for:p},`Glyph`),J))),Y,X,v(`div`,{class:`aw-echo-dialog-actions`},Z,v(`div`,{class:`aw-echo-dialog-actions-right`},h,y)));b.addEventListener(`submit`,e=>{e.preventDefault(),d||(m(),po(T)&&mo(E)&&Xe(D)&&Q({type:`place`,timbre:T,cadence:E,phrase:{...D}}))}),W=v(`dialog`,{class:`aw-echo-dialog`,"aria-labelledby":t},v(`div`,{class:`aw-echo-dialog-head`},v(`h2`,{id:t,class:`aw-echo-dialog-title`},`Resonance Echo-Stone`),i),b),W.addEventListener(`close`,()=>{W?.removeAttribute(`aria-modal`),ie()}),e.append(W),n.append(e),ne(),re()},pe=e=>{!d&&e&&typeof e==`object`&&me(No(e.detail))},me=e=>{if(!d){if(!e?.active)c=!1,h=[],g=null,w=null,oe(),u&&(se(),re(),ae()),n.hidden=!0;else{if(c=!0,n.hidden=!1,fe(),e.stones!==void 0&&(h=e.stones),e.nearest!==void 0&&(g=e.nearest),e.totalCount!==void 0&&Number.isFinite(e.totalCount)&&(_=Math.max(0,Math.floor(e.totalCount))),e.maxCount!==void 0&&Number.isFinite(e.maxCount)&&(x=Math.max(1,Math.floor(e.maxCount))),(e.playbackPolicy===`manual`||e.playbackPolicy===`auto`)&&(C=e.playbackPolicy),e.playback!==void 0&&(w=e.playback),e.readView!==void 0&&(k=e.readView),e.statusMessage&&X){let t=e.statusMessage.nonce??-1;(t===-1||t!==m)&&(m=t,b(X,`data-kind`,e.statusMessage.kind),y(X,e.statusMessage.text))}else e.statusMessage===null&&X&&(b(X,`data-kind`,``),y(X,``));ne(),re(),ce(),ue(),e.openComposerNonce!==void 0&&e.openComposerNonce>p&&(p=e.openComposerNonce,$())}}};try{r.addEventListener(to,pe)}catch{}r.documentElement?.dataset?.awEchoStonesEnabled===`1`&&(c=!0,n.hidden=!1,fe());try{typeof CustomEvent==`function`&&r.dispatchEvent(new CustomEvent(ro))}catch{}return{render(e){!d&&c&&(e.size>0&&!e.has(`ring`)&&!e.has(`address`)||ce())},destroy(){if(!d){d=!0,c=!1,oe();try{r.removeEventListener(to,pe)}catch{}ae(),O=null,N?.remove(),N=null,n.replaceChildren(),n.hidden=!0,h=[],g=null,w=null,k=void 0}}}}},zo=e({ERRORS_CSS:()=>Uo,ERRORS_KEPT:()=>20,ERRORS_STYLE_ID:()=>Ho,MAX_ERROR_MSG_LEN:()=>320,MAX_ERROR_THREAD_LEN:()=>32,default:()=>qo,normalizeErrorRecord:()=>Vo});function Bo(e,t,n){if(typeof e!=`string`)return n;let r=``;for(let n=0;n<e.length&&r.length<t;n++){let i=e.charCodeAt(n);if(i===9||i===10||i===13)r+=` `;else if(!(i<32||i>=127&&i<=159)){if(i>=55296&&i<=56319&&r.length+1>=t)break;r+=e[n]}}let i=r.trim();return i.length>0?i:n}function Vo(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e;if(!Object.hasOwn(t,`k`)||t.k!==`error`)return null;let n=Object.hasOwn(t,`th`)?t.th:void 0,r=Object.hasOwn(t,`msg`)?t.msg:void 0;return{th:Bo(n,32,`unknown`),msg:Bo(r,320,`Unknown error`)}}var Ho=`aw-errors-style`,Uo=`
.aw-panel.aw-p-errors[hidden],
html.aw-clean .aw-panel.aw-p-errors,
body.aw-clean .aw-panel.aw-p-errors,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-errors,
.aw-ui.aw-clean .aw-panel.aw-p-errors,
.aw-clean .aw-panel.aw-p-errors {
  display: none;
}
.aw-p-errors li {
  overflow-wrap: anywhere;
}
.aw-p-errors button:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-errors,
  .aw-p-errors * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-errors,
  .aw-p-errors .aw-errors {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-errors button,
  .aw-p-errors button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-p-errors button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-errors button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Wo=new WeakMap;function Go(e){let t=Wo.get(e)??0;Wo.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-errors-style`))return;let r=e.createElement(`style`);r.id=Ho,r.textContent=Uo,n.append(r)}function Ko(e){let t=Wo.get(e)??0,n=Math.max(0,t-1);n===0?(Wo.delete(e),e.getElementById(Ho)?.remove()):Wo.set(e,n)}var qo={id:`errors`,area:`bottom-right`,order:10,devOnly:!0,mount({el:e,invalidate:t}){let n=e.ownerDocument,r=!1,i=!1,a=e=>{e!==i&&(i=e,e?Go(n):Ko(n))},o=[],s=0,c=-1,l=v(`h2`,{}),u=v(`ol`,{}),d=()=>{try{t()}catch{}},f=v(`button`,{type:`button`},`Clear`);f.addEventListener(`click`,()=>{r||(o.length=0,s=0,c=-1,d())});let p=v(`div`,{class:`aw-errors`},l,u,v(`div`,{class:`aw-row`},f));return{records(e){if(r||!Array.isArray(e))return;let t=!1;for(let n of e){let e=Vo(n);e&&(o.length>=20&&o.shift(),o.push(e),s++,t=!0)}t&&d()},render(t){r||t&&t.size>0||s!==c&&(c=s,s===0?(a(!1),p.remove()):(a(!0),p.isConnected||e.append(p),y(l,s===1?`1 error`:`${s} errors`),u.replaceChildren(...o.slice().reverse().map(e=>v(`li`,{},v(`small`,{},e.th),e.msg)))))},destroy(){r||(r=!0,a(!1))}}}},Jo=`fauna`,Yo=`arcward:fauna-guide`,Xo=`arcward:fauna-guide-action`,Zo=`arcward:fauna-guide-ready`,Qo=[`grazer`,`glider`,`shoaler`,`burrower`,`construct`],$o=[`herbivore`,`omnivore`,`predator`,`scavenger`,`decomposer`,`autotroph`],es=[`diurnal`,`crepuscular`,`nocturnal`,`continuous`],ts=[`graze`,`roam`,`flee`,`curious`,`roost`,`swim`,`glide`,`burrow`,`patrol`],ns=new Set(Qo),rs=new Set($o),is=new Set(es),as=new Set(ts);function os(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function ss(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function cs(e,t,n=128){if(typeof e!=`string`)return t;let r=ss(e).trim();return r.length===0?t:r.length>n?r.slice(0,n):r}function ls(e){if(typeof e!=`number`||!Number.isFinite(e))return 0;let t=Math.max(0,Math.floor(e));return t===0?0:t}function us(e){if(typeof e!=`number`||!Number.isFinite(e))return 0;let t=Math.max(0,Math.min(1,e));return t===0?0:t}function ds(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=os(t,`id`),r=typeof n==`number`&&Number.isFinite(n)?Math.floor(n):-1,i=r===0?0:r;if(i<0)return null;let a=cs(os(t,`name`),`Species #${i}`),o=cs(os(t,`lineageLabel`),`Unclassified Clade`),s=os(t,`bodyPlan`),c=typeof s==`string`&&ns.has(s)?s:`grazer`,l=os(t,`diet`),u=typeof l==`string`&&rs.has(l)?l:`herbivore`,d=os(t,`activityCycle`),f=typeof d==`string`&&is.has(d)?d:`diurnal`,p=os(t,`behavior`),m=typeof p==`string`&&as.has(p)?p:`roam`,h=ls(os(t,`herdCount`)),g=ls(os(t,`creatureCount`)),_=os(t,`scattered`)===!0||m===`flee`,v=os(t,`discovered`)!==!1,y=os(t,`cruiseSpeedMps`);return{id:i,name:a,lineageLabel:o,bodyPlan:c,diet:u,activityCycle:f,behavior:m,herdCount:h,creatureCount:g,scattered:_,discovered:v,cruiseSpeedMps:typeof y==`number`&&Number.isFinite(y)&&y>=0?y===0?0:y:0,habitatHint:cs(os(t,`habitatHint`),`Inner Ring Floor`)}}function fs(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=os(t,`active`),r=os(t,`visible`),i=os(t,`openDialog`),a=typeof n==`boolean`?n:typeof r==`boolean`&&r,o=typeof i==`boolean`?i:typeof n==`boolean`&&typeof r==`boolean`?r:void 0,s=[],c=new Set,l=os(t,`species`);if(Array.isArray(l))for(let e of l){if(s.length>=128)break;let t=ds(e);t&&!c.has(t.id)&&(c.add(t.id),s.push(t))}let u=s.reduce((e,t)=>e+t.herdCount,0),d=s.reduce((e,t)=>e+t.creatureCount,0),f=s.reduce((e,t)=>e+ +!!t.scattered,0),p=os(t,`activeHerdCount`),m=os(t,`creatureCount`),h=os(t,`scatterCount`),g=p===void 0?u:ls(p),_=m===void 0?d:ls(m),v=h===void 0?f:ls(h),y=s.reduce((e,t)=>e+ +!!t.discovered,0),b=os(t,`selectedSpeciesId`),x=typeof b==`number`&&Number.isFinite(b)?Math.floor(b):null,S=x===0?0:x,C=S!==null&&c.has(S)?S:s[0]?.id??null;return{active:a,openDialog:o,ringLabel:cs(os(t,`ringLabel`),`Current Ring`),strangeness:us(os(t,`strangeness`)),activeHerdCount:g,creatureCount:_,scatterCount:v,sunPhaseLabel:cs(os(t,`sunPhaseLabel`),`Daylight`),quietObserve:os(t,`quietObserve`)===!0,selectedSpeciesId:C,statusMessage:cs(os(t,`statusMessage`),``),discoveredCount:y,totalSpeciesCount:s.length,species:s}}function ps(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=ls(os(t,`totalSpeciesCount`)),r=Math.min(n,ls(os(t,`discoveredCount`))),i=ls(os(t,`scatterCount`)),a=n>0?`Fauna ${r}/${n}`:`Fauna Guide`;return i>0?`${a} · ! ${i} scatter`:a}function ms(e){let t=ls(os(e&&typeof e==`object`&&!Array.isArray(e)?e:{},`scatterCount`));return t<=0?`Herds calm`:t===1?`1 herd scatter alert`:`${t} herd scatter alerts`}var hs=e({FAUNA_GUIDE_CSS:()=>_s,default:()=>Cs,mountFaunaGuidePanel:()=>Ss}),gs=`aw-fauna-guide-style`,_s=`
.aw-panel.aw-p-fauna-guide {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-fauna-guide[hidden],
.aw-clean .aw-panel.aw-p-fauna-guide,
html.aw-clean .aw-panel.aw-p-fauna-guide,
body.aw-clean .aw-panel.aw-p-fauna-guide,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-fauna-guide,
.aw-ui.aw-clean .aw-panel.aw-p-fauna-guide {
  display: none;
}
.aw-ui button.aw-fguide-open,
button.aw-fguide-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-fguide-open[data-fguide-alert="true"],
button.aw-fguide-open[data-fguide-alert="true"] {
  border-color: #ffd166;
  background: #2d1c10;
  background-color: #2d1c10;
  color: #fff6dc;
}
.aw-ui button.aw-fguide-open:hover:not(:disabled),
button.aw-fguide-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-fguide-dialog {
  box-sizing: border-box;
  width: min(46rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #75b4de;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-fguide-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-fguide-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-fguide-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-fguide-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-fguide-sub {
  margin: 0.2rem 0 0.65rem;
  font-size: 0.84em;
  color: #cbd7ea;
}
.aw-ui button.aw-fguide-close,
.aw-ui button.aw-fguide-action,
button.aw-fguide-close,
button.aw-fguide-action {
  padding: 0.38em 0.72em;
  border-radius: 0.45em;
  border: 1px solid #7292c0;
  background: #1a2438;
  background-color: #1a2438;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-fguide-action[aria-pressed="true"],
button.aw-fguide-action[aria-pressed="true"] {
  border-color: #9be6ff;
  background: #16425b;
  background-color: #16425b;
  color: #f8fcff;
}
.aw-ui button.aw-fguide-action:disabled,
button.aw-fguide-action:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-fguide-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.45rem;
  margin-bottom: 0.75rem;
}
.aw-fguide-stat {
  padding: 0.48rem 0.6rem;
  border-radius: 0.55em;
  border: 1px solid #354768;
  background: #131b2b;
}
.aw-fguide-stat-label {
  font-size: 0.74em;
  color: #cbd7ea;
}
.aw-fguide-stat-val {
  margin-top: 0.14rem;
  font-size: 0.9em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-fguide-stat[data-fguide-scatter="true"] {
  border-color: #ffd166;
  background: #2d1c10;
}
.aw-fguide-stat[data-fguide-scatter="true"] .aw-fguide-stat-val {
  color: #ffd166;
}
.aw-fguide-layout {
  display: grid;
  grid-template-columns: minmax(14rem, 1.1fr) minmax(14rem, 0.9fr);
  gap: 0.65rem;
}
@media (max-width: 42rem) {
  .aw-fguide-layout {
    grid-template-columns: 1fr;
  }
}
.aw-fguide-list {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  max-height: 17.5rem;
  overflow-y: auto;
  padding-right: 0.15rem;
}
.aw-ui button.aw-fguide-card,
button.aw-fguide-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.22rem;
  width: 100%;
  flex-shrink: 0;
  padding: 0.52rem 0.62rem;
  border-radius: 0.55em;
  border: 1px solid #485e82;
  background: #141f32;
  background-color: #141f32;
  color: #f4f7fc;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-fguide-card[aria-pressed="true"],
button.aw-fguide-card[aria-pressed="true"] {
  border-color: #9be6ff;
  background: #163a52;
  background-color: #163a52;
}
.aw-fguide-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}
.aw-fguide-card-name {
  font-size: 0.9em;
  font-weight: 700;
  color: inherit;
}
.aw-fguide-badge {
  font-size: 0.72em;
  font-weight: 700;
  padding: 0.1em 0.44em;
  border-radius: 999px;
  border: 1px solid #5d7ea8;
  background: #0e1420;
  color: #bae6fd;
}
.aw-fguide-badge[data-alert="true"] {
  border-color: #ffd166;
  background: #2d161b;
  color: #ffd166;
}
.aw-fguide-card-meta {
  font-size: 0.77em;
  line-height: 1.32;
  color: #d1def0;
}
.aw-fguide-dossier {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
  padding: 0.68rem 0.78rem;
  border-radius: 0.6em;
  border: 1px solid #354768;
  background: #131b2b;
}
.aw-fguide-dossier-title {
  margin: 0;
  font-size: 0.98em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-fguide-kv {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.25rem 0.7rem;
  font-size: 0.8em;
}
.aw-fguide-kv-key {
  color: #bae6fd;
  font-weight: 600;
}
.aw-fguide-kv-val {
  color: #f4f7fc;
}
.aw-fguide-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.3rem;
}
.aw-fguide-status {
  margin-top: 0.55rem;
  font-size: 0.78em;
  color: #cbd7ea;
}
.aw-ui button.aw-fguide-open:focus-visible,
.aw-ui button.aw-fguide-close:focus-visible,
.aw-ui button.aw-fguide-action:focus-visible,
.aw-ui button.aw-fguide-card:focus-visible,
button.aw-fguide-open:focus-visible,
button.aw-fguide-close:focus-visible,
button.aw-fguide-action:focus-visible,
button.aw-fguide-card:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-fguide-open,
  .aw-ui button.aw-fguide-close,
  .aw-ui button.aw-fguide-action,
  .aw-ui button.aw-fguide-card,
  dialog.aw-fguide-dialog,
  .aw-fguide-list {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  dialog.aw-fguide-dialog,
  .aw-fguide-stat,
  .aw-fguide-stat[data-fguide-scatter="true"],
  .aw-fguide-dossier,
  .aw-fguide-badge,
  .aw-fguide-badge[data-alert="true"] {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-fguide-title,
  .aw-fguide-sub,
  .aw-fguide-stat-label,
  .aw-fguide-stat-val,
  .aw-fguide-stat[data-fguide-scatter="true"] .aw-fguide-stat-val,
  .aw-fguide-dossier-title,
  .aw-fguide-kv-key,
  .aw-fguide-kv-val,
  .aw-fguide-status {
    color: CanvasText;
  }
  .aw-ui button.aw-fguide-open,
  button.aw-fguide-open,
  .aw-ui button.aw-fguide-open[data-fguide-alert="true"],
  button.aw-fguide-open[data-fguide-alert="true"],
  .aw-ui button.aw-fguide-open:hover:not(:disabled),
  button.aw-fguide-open:hover:not(:disabled),
  .aw-ui button.aw-fguide-close,
  button.aw-fguide-close,
  .aw-ui button.aw-fguide-action,
  button.aw-fguide-action,
  .aw-ui button.aw-fguide-card,
  button.aw-fguide-card {
    forced-color-adjust: auto;
    border: 2px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
    box-shadow: none;
  }
  .aw-fguide-card-meta {
    color: inherit;
  }
  .aw-ui button.aw-fguide-card[aria-pressed="true"],
  button.aw-fguide-card[aria-pressed="true"],
  .aw-ui button.aw-fguide-action[aria-pressed="true"],
  button.aw-fguide-action[aria-pressed="true"] {
    forced-color-adjust: auto;
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-ui button.aw-fguide-action:disabled,
  button.aw-fguide-action:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-fguide-open:focus-visible,
  .aw-ui button.aw-fguide-close:focus-visible,
  .aw-ui button.aw-fguide-action:focus-visible,
  .aw-ui button.aw-fguide-card:focus-visible,
  button.aw-fguide-open:focus-visible,
  button.aw-fguide-close:focus-visible,
  button.aw-fguide-action:focus-visible,
  button.aw-fguide-card:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,vs=_s,ys=new WeakMap;function bs(e){if(!e||typeof e.getElementById!=`function`)return!1;let t=ys.get(e);if(t)return t.refs++,t.style.isConnected||(e.head??e.documentElement)?.appendChild(t.style),!0;let n=e.getElementById(gs);if(n)return ys.set(e,{style:n,refs:1}),!0;let r=e.head??e.documentElement;if(!r)return!1;let i=e.createElement(`style`);return i.id=gs,i.textContent=vs,r.appendChild(i),ys.set(e,{style:i,refs:1}),!0}function xs(e){let t=ys.get(e);t&&(t.refs--,t.refs<=0&&(ys.delete(e),t.style.remove?.()))}function Ss(e,t={}){let n=fs(t),r=n.openDialog??!1,i=!1,a=!1,o=!1,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=e.ownerDocument??document;function T(e){if(!o){try{t.onAction?.(e)}catch{}try{w.dispatchEvent(new CustomEvent(Xo,{detail:e}))}catch{}}}function E(){if(c){r=!0;try{w.pointerLockElement&&w.exitPointerLock?.()}catch{}if(!c.open){if(typeof c.showModal==`function`)try{c.showModal()}catch{c.setAttribute(`open`,``)}else c.setAttribute(`open`,``)}s&&b(s,`aria-expanded`,`true`)}}function D(){if(r=!1,c){if(typeof c.close==`function`&&c.open)try{c.close()}catch{c.removeAttribute?.(`open`)}else c.removeAttribute?.(`open`)}s&&b(s,`aria-expanded`,`false`)}function O(e){let t=v(`div`,{class:`aw-fguide-stat`}),n=v(`div`,{class:`aw-fguide-stat-label`},e),r=v(`div`,{class:`aw-fguide-stat-val`},`-`);return t.append(n,r),{wrap:t,val:r}}function k(){if(i)return;i=!0,a=bs(w);let t=`aw-fguide-title`;s=v(`button`,{type:`button`,class:`aw-fguide-open`,"data-fguide-trigger":`true`,"aria-haspopup":`dialog`,"aria-expanded":`false`}),y(s,`Fauna Guide`),s.addEventListener(`click`,()=>{r?D():E()}),c=v(`dialog`,{class:`aw-fguide-dialog`,"data-fguide-dialog":`true`,"aria-labelledby":t});let o=v(`div`,{class:`aw-fguide-head`}),k=v(`div`,{});k.appendChild(v(`h2`,{id:t,class:`aw-fguide-title`},`Creature Field Guide`)),l=v(`p`,{class:`aw-fguide-sub`},`Ring-seeded lineages, ecological diets, circadian rhythms, and nearby herd status.`),k.appendChild(l);let A=v(`button`,{type:`button`,class:`aw-fguide-close`,"data-fguide-close":`true`,"aria-label":`Close Creature Field Guide`});y(A,`Close`),A.addEventListener(`click`,()=>D()),o.append(k,A);let j=v(`div`,{class:`aw-fguide-stats`}),M=O(`Lineages Discovered`),N=O(`Active Herds (< 400 m)`),P=O(`Circadian / Light`),F=O(`Scatter Status`);u=M.val,d=N.val,f=P.val,p=F.wrap,m=F.val,j.append(M.wrap,N.wrap,P.wrap,F.wrap);let I=v(`div`,{class:`aw-fguide-layout`});h=v(`div`,{class:`aw-fguide-list`,role:`group`,"aria-label":`Ring creature lineages`});let L=v(`section`,{class:`aw-fguide-dossier`,"data-fguide-dossier":`true`});g=v(`h3`,{class:`aw-fguide-dossier-title`},`No species selected`),_=v(`div`,{class:`aw-fguide-kv`});let R=v(`div`,{class:`aw-fguide-actions`});x=v(`button`,{type:`button`,class:`aw-fguide-action`,"data-fguide-track":`true`}),y(x,`Track Closest Herd`),x.addEventListener(`click`,()=>{n.selectedSpeciesId!==null&&T({action:`track-herd`,speciesId:n.selectedSpeciesId})}),S=v(`button`,{type:`button`,class:`aw-fguide-action`,"data-fguide-quiet":`true`,"aria-pressed":`false`}),y(S,`Quiet Observe: Off`),S.addEventListener(`click`,()=>{T({action:`quiet-observe`,enabled:!n.quietObserve})}),R.append(x,S),L.append(g,_,R),I.append(h,L),C=v(`div`,{class:`aw-fguide-status`,"data-fguide-status":`true`}),c.append(o,j,I,C),c.addEventListener(`close`,()=>{r=!1,s&&b(s,`aria-expanded`,`false`)}),c.addEventListener(`click`,e=>{e.target===c&&D()}),e.append(s,c)}function A(e,t,n){e.append(v(`span`,{class:`aw-fguide-kv-key`},t),v(`span`,{class:`aw-fguide-kv-val`},n))}function j(){if(o)return;if(!n.active){e.hidden=!0,r&&D();return}if(k(),e.hidden=!1,s&&(y(s,ps(n)),b(s,`data-fguide-alert`,n.scatterCount>0?`true`:`false`),b(s,`aria-expanded`,r?`true`:`false`)),l){let e=Math.round(n.strangeness*100);y(l,`${n.ringLabel} · Biospheric strangeness ${e}% · Select a lineage to inspect herd & circadian behaviour.`)}if(u&&y(u,`${n.discoveredCount} / ${n.totalSpeciesCount}`),d&&y(d,`${n.activeHerdCount} herds (${n.creatureCount} creatures)`),f&&y(f,n.sunPhaseLabel),p&&m&&(b(p,`data-fguide-scatter`,n.scatterCount>0?`true`:`false`),y(m,ms(n))),h){h.textContent=``;for(let e of n.species){let t=n.selectedSpeciesId===e.id,r=v(`button`,{type:`button`,class:`aw-fguide-card`,"data-fguide-species":String(e.id),"aria-pressed":t?`true`:`false`}),i=v(`div`,{class:`aw-fguide-card-top`}),a=v(`span`,{class:`aw-fguide-card-name`},e.discovered?e.name:`Uncharted Clade #${e.id+1}`),o=v(`span`,{class:`aw-fguide-badge`,"data-alert":e.scattered?`true`:`false`},e.scattered?`Scattered!`:e.behavior);i.append(a,o);let s=v(`div`,{class:`aw-fguide-card-meta`},`${e.lineageLabel} · ${e.diet} · ${e.activityCycle} · ${e.herdCount} herds (${e.creatureCount})`);r.append(i,s),r.addEventListener(`click`,()=>{T({action:`select-species`,speciesId:e.id})}),h.appendChild(r)}}let t=n.species.find(e=>e.id===n.selectedSpeciesId)??null;g&&_&&(_.textContent=``,t?(y(g,t.discovered?t.name:`Uncharted Clade #${t.id+1}`),A(_,`Lineage`,t.lineageLabel),A(_,`Body Plan`,t.bodyPlan),A(_,`Diet Role`,t.diet),A(_,`Circadian`,t.activityCycle),A(_,`Herd State`,t.scattered?`${t.behavior} (Scatter alert)`:t.behavior),A(_,`Population`,`${t.herdCount} herds · ${t.creatureCount} local individuals`),A(_,`Habitat`,t.habitatHint),t.cruiseSpeedMps>0&&A(_,`Cruise Speed`,`${t.cruiseSpeedMps.toFixed(1)} m/s`)):(y(g,`No creature lineages logged yet`),A(_,`Status`,`Explore biomes to catalogue local herds.`))),x&&(x.disabled=!t||t.herdCount<=0),S&&(b(S,`aria-pressed`,n.quietObserve?`true`:`false`),y(S,n.quietObserve?`Quiet Observe: On`:`Quiet Observe: Off`)),C&&y(C,n.statusMessage||`Use Quiet Observe while approaching shy herds to reduce startle & scatter radius.`),r?E():D()}function M(e){o||(n=fs(e),n.openDialog!==void 0&&(r=n.openDialog),j())}function N(e){if(o||!e||typeof e!=`object`)return;let t=e;t.detail&&typeof t.detail==`object`&&!Array.isArray(t.detail)&&M(t.detail)}try{w.addEventListener(Yo,N)}catch{}n.active?j():e.hidden=!0;try{w.dispatchEvent(new CustomEvent(Zo))}catch{}return{apply:M,setOpen(e){o||(r=e,n.active&&j())},getState(){return n},destroy(){if(!o){o=!0,i=!1;try{w.removeEventListener(Yo,N)}catch{}D(),e.hidden=!0,e.textContent=``,a&&(a=!1,xs(w)),s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null}}}}var Cs={id:`fauna-guide`,area:`bottom-left`,order:60,mount(e){e.el.hidden=!0;let t=Ss(e.el);return{render(){},destroy(){t.destroy()}}}},ws=`arcward:field-journal`,Ts=`arcward:field-journal-ready`,Es=`arcward:field-journal-action`,Ds={province:`Province`,survey:`Survey`,postcard:`Photo-Survey`,landmark:`Landmark`,cairn:`Signal Cairn`,artifact:`Artifact`,marking:`Marking`},Os={vista:`Vista`,"water-source":`Water Source`,shelter:`Shelter`,"builder-ruin":`Builder Ruin`,"glyph-sighting":`Glyph Sighting`,"rim-view":`Rim View`,"arch-crossing":`Arch Crossing`,"high-ridge":`High Ridge`,cavern:`Cavern`,"flora-cluster":`Flora Cluster`,hazard:`Hazard`,"camp-site":`Camp Site`},ks={water:`Water`,station:`Station`,passage:`Passage`,plates:`Plates`,foundation:`Foundation`,shelter:`Shelter`,danger:`Danger`,star:`Star`},As=[`survey`,`postcard`,`landmark`,`cairn`,`artifact`,`marking`],js=[`vista`,`water-source`,`shelter`,`builder-ruin`,`glyph-sighting`,`rim-view`,`arch-crossing`,`high-ridge`,`cavern`,`flora-cluster`,`hazard`,`camp-site`],Ms=[`water`,`station`,`passage`,`plates`,`foundation`,`shelter`,`danger`,`star`],Ns=1e9;function Ps(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Fs(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function Is(e,t,n=160){if(typeof e!=`string`)return t;let r=Fs(e).trim();return r.length===0?t:r.length>n?r.slice(0,n):r}function Ls(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0 m`;let t=Math.min(e,Ns);return t>=9950?`${Math.round(t/1e3)} km`:t>=999.5?`${(Math.round(t/100)/10).toFixed(1)} km`:`${Math.round(t)} m`}function Rs(e,t=0){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,e);return n===0?0:n}function zs(e,t=0){let n=Math.round(Rs(e,t));return n===0?0:n}function Bs(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n={};for(let e of Ms)n[e]=Object.hasOwn(t,e)?zs(t[e],0):0;return n}function Vs(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=Is(Ps(t,`id`),``);if(n.length===0)return null;let r=Ps(t,`kind`);if(typeof r!=`string`||!Object.hasOwn(Ds,r))return null;let i=Ps(t,`tags`),a=Array.isArray(i)?i:[],o=[];for(let e of a)typeof e==`string`&&Object.hasOwn(Os,e)&&!o.includes(e)&&o.push(e);let s=Ps(t,`glyph`),c=typeof s==`string`&&Object.hasOwn(ks,s)?s:null,l=Ps(t,`elevationM`),u=typeof l==`number`&&Number.isFinite(l)?l:0;return{id:n,seq:zs(Ps(t,`seq`),0),kind:r,addressLabel:Is(Ps(t,`addressLabel`),`Survey Site`),provinceId:zs(Ps(t,`provinceId`),0),sectorCode:Is(Ps(t,`sectorCode`),``),elevationM:u===0?0:u,distanceM:Rs(Ps(t,`distanceM`),0),tags:o,glyph:c,simTimeS:Rs(Ps(t,`simTimeS`),0),pinned:!!Ps(t,`pinned`)}}function Hs(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n,r=Ps(t,`entries`);if(r!==void 0){if(Array.isArray(r)){n=[];for(let e of r){if(n.length>=256)break;let t=Vs(e);t&&n.push(t)}}else n=[]}let i,a=Ps(t,`summary`);if(a!==void 0){if(a===null)i=null;else if(typeof a==`object`&&!Array.isArray(a)){let e=a;i={ringLabel:Is(Ps(e,`ringLabel`),`Current Ring`),totalEntries:zs(Ps(e,`totalEntries`),n?.length??0),pinnedCount:zs(Ps(e,`pinnedCount`),0),visitedProvinceCount:zs(Ps(e,`visitedProvinceCount`),0),decodedGlyphCount:zs(Ps(e,`decodedGlyphCount`),0),distanceTraveledM:Rs(Ps(e,`distanceTraveledM`),0),glyphSightings:Bs(Ps(e,`glyphSightings`))}}else i=null}let o,s=Ps(t,`status`);if(s!==void 0){if(s===null)o=null;else if(typeof s==`object`&&!Array.isArray(s)){let e=s,t=Ps(e,`text`);if(typeof t==`string`){let n=Ps(e,`kind`);o={kind:n===`ok`||n===`error`||n===`info`?n:`info`,text:Is(t,``)}}else o=null}else o=null}let c=Ps(t,`openDialog`);return{active:!!Ps(t,`active`),openDialog:typeof c==`boolean`?c:void 0,entries:n,summary:i,status:o}}var Us=e({FIELD_JOURNAL_CSS:()=>qs,default:()=>$s,panel:()=>$s}),Ws=`aw-field-journal-style`,Gs=3,Ks=4,qs=`
.aw-p-field-journal {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-p-field-journal[hidden],
.aw-clean .aw-p-field-journal,
html.aw-clean .aw-p-field-journal,
body.aw-clean .aw-p-field-journal,
body:has(.aw-ui.aw-clean) .aw-p-field-journal,
.aw-ui.aw-clean .aw-p-field-journal {
  display: none;
}
.aw-ui button.aw-journal-open-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid rgba(226, 232, 240, 0.28);
  background: rgba(15, 23, 36, var(--aw-bg-alpha, 0.88));
  color: #f8fafc;
  font: 600 12px/1.2 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui button.aw-journal-open-btn:hover,
.aw-ui button.aw-journal-open-btn:focus-visible {
  background: rgba(24, 38, 58, 0.96);
  border-color: rgba(186, 230, 253, 0.72);
  outline: 2px solid #93c5fd;
  outline-offset: 2px;
}
.aw-journal-count {
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.24);
  color: #e0f2fe;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.aw-journal-kbd {
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(226, 232, 240, 0.35);
  background: rgba(2, 6, 23, 0.6);
  color: #e2e8f0;
  font: 600 10px/1.2 var(--aw-mono, ui-monospace, monospace);
}
dialog.aw-journal-dialog {
  width: min(680px, calc(100dvw - 24px));
  max-height: min(84dvh, 720px);
  padding: 16px 18px;
  border-radius: 12px;
  border: 1px solid rgba(203, 213, 225, 0.32);
  background: #0f1724;
  color: #f8fafc;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.58);
  font: 400 13px/1.4 var(--aw-font, system-ui, sans-serif);
  pointer-events: auto;
  overflow: auto;
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-journal-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-journal-dialog::backdrop {
  background: rgba(2, 6, 23, 0.62);
}
.aw-journal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.aw-journal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-journal-sub {
  margin: 2px 0 0;
  font-size: 12px;
  color: #cbd5e1;
}
.aw-journal-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.aw-journal-stat {
  padding: 8px 10px;
  border-radius: 8px;
  background: #172336;
  border: 1px solid rgba(148, 163, 184, 0.24);
}
.aw-journal-stat-lbl {
  display: block;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-journal-stat-val {
  display: block;
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}
.aw-journal-section {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #142033;
  border: 1px solid rgba(148, 163, 184, 0.22);
}
.aw-journal-section-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #e2e8f0;
}
.aw-journal-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.aw-ui button.aw-journal-btn,
.aw-ui button.aw-journal-chip {
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.36);
  background: #1e2d45;
  color: #f8fafc;
  font: 600 11.5px/1.2 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui button.aw-journal-btn:hover,
.aw-ui button.aw-journal-chip:hover,
.aw-ui button.aw-journal-btn:focus-visible,
.aw-ui button.aw-journal-chip:focus-visible {
  background: #273c5c;
  border-color: #93c5fd;
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}
.aw-ui button.aw-journal-chip[aria-pressed="true"] {
  background: #0369a1;
  border-color: #7dd3fc;
  color: #ffffff;
}
.aw-ui button.aw-journal-primary {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #ffffff;
  font: 700 12px/1.2 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui button.aw-journal-primary:hover,
.aw-ui button.aw-journal-primary:focus-visible {
  background: #0369a1;
  outline: 2px solid #bae6fd;
  outline-offset: 2px;
}
.aw-journal-glyphs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.aw-journal-glyph-cell {
  padding: 6px 8px;
  border-radius: 6px;
  background: #0f1724;
  border: 1px solid rgba(148, 163, 184, 0.24);
}
.aw-journal-glyph-row {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #e2e8f0;
  margin-bottom: 4px;
}
.aw-journal-glyph-bar {
  height: 5px;
  border-radius: 999px;
  background: #1e293b;
  overflow: hidden;
}
.aw-journal-glyph-fill {
  height: 100%;
  background: #38bdf8;
}
.aw-journal-status {
  margin: 0 0 10px;
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 12px;
  background: #172554;
  border: 1px solid #60a5fa;
  color: #eff6ff;
}
.aw-journal-status[data-kind="error"] {
  background: #450a0a;
  border-color: #f87171;
  color: #fef2f2;
}
.aw-journal-status[hidden] {
  display: none;
}
.aw-journal-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.aw-journal-card {
  padding: 10px 12px;
  border-radius: 8px;
  background: #172336;
  border: 1px solid rgba(148, 163, 184, 0.24);
}
.aw-journal-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.aw-journal-badge {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  background: #1e3a5f;
  color: #e0f2fe;
  font-size: 11px;
  font-weight: 700;
}
.aw-journal-meta {
  font-size: 11.5px;
  color: #cbd5e1;
  font-family: var(--aw-mono, ui-monospace, monospace);
}
.aw-journal-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 6px 0;
}
.aw-journal-tag-pill {
  padding: 1px 6px;
  border-radius: 999px;
  background: #0f1724;
  border: 1px solid rgba(148, 163, 184, 0.35);
  color: #e2e8f0;
  font-size: 11px;
}
.aw-journal-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.aw-journal-empty {
  margin: 8px 0;
  font-size: 12px;
  color: #cbd5e1;
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-journal-dialog,
  .aw-ui button.aw-journal-open-btn,
  .aw-ui button.aw-journal-btn,
  .aw-ui button.aw-journal-chip {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-journal-dialog,
  .aw-journal-stat,
  .aw-journal-section,
  .aw-journal-glyph-cell,
  .aw-journal-card,
  .aw-journal-glyph-bar,
  .aw-journal-status,
  .aw-journal-status[data-kind="error"] {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-journal-glyph-fill {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-ui button.aw-journal-open-btn,
  .aw-ui button.aw-journal-open-btn:hover,
  .aw-ui button.aw-journal-open-btn:focus-visible,
  .aw-ui button.aw-journal-btn,
  .aw-ui button.aw-journal-btn:hover,
  .aw-ui button.aw-journal-btn:focus-visible,
  .aw-ui button.aw-journal-chip,
  .aw-ui button.aw-journal-chip:hover,
  .aw-ui button.aw-journal-chip:focus-visible,
  .aw-ui button.aw-journal-primary,
  .aw-ui button.aw-journal-primary:hover,
  .aw-ui button.aw-journal-primary:focus-visible {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-journal-chip[aria-pressed="true"],
  .aw-ui button.aw-journal-chip[aria-pressed="true"]:hover,
  .aw-ui button.aw-journal-chip[aria-pressed="true"]:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-journal-open-btn:focus-visible,
  .aw-ui button.aw-journal-btn:focus-visible,
  .aw-ui button.aw-journal-chip:focus-visible,
  .aw-ui button.aw-journal-primary:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Js=qs,Ys=new WeakMap;function Xs(e){if(!e||typeof e.getElementById!=`function`)return!1;let t=Ys.get(e);if(t)return t.refs++,t.style.isConnected||(e.head??e.documentElement)?.append(t.style),!0;let n=e.getElementById(Ws);if(n)return Ys.set(e,{style:n,refs:1}),!0;let r=e.head??e.documentElement;if(!r)return!1;let i=e.createElement(`style`);return i.id=Ws,i.textContent=Js,r.append(i),Ys.set(e,{style:i,refs:1}),!0}function Zs(e){let t=Ys.get(e);t&&(t.refs--,t.refs<=0&&(Ys.delete(e),t.style.remove?.()))}function Qs(e){return typeof e==`object`&&!!e&&typeof e.focus==`function`}var $s={id:`field-journal`,area:`bottom-left`,order:68,mount(e){let t=e.el,n=t.ownerDocument??document;t.hidden=!0,t.setAttribute(`aria-label`,`Expedition Field Journal`);let r=!1,i=!1,a=!1,o=!1,s=[],c=null,l=null,u=`all`,d=`survey`,f=[],p=null,m=!1,h=null,g=null,_=null,v=null,y=null,b=null,x=null,S=null,C=null,w=null,T=null,E=null,D=new Map,O=new Map,k=new Map,A=new Map,j=null,M=null;function N(e){if(!o)try{n.dispatchEvent(new CustomEvent(Es,{detail:e}))}catch{}}function P(){if(o||!_||_.open)return;let t=n.activeElement;M=Qs(t)?t:h;try{e.api.exitPointerLock?e.api.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{e.api.releaseGameInput?.()}catch{}if(typeof _.showModal==`function`)try{_.showModal()}catch{_.setAttribute(`open`,``)}else _.setAttribute(`open`,``);L()}function F(){if(!_||!_.open&&!_.hasAttribute?.(`open`))M=null;else{if(_.open&&typeof _.close==`function`)try{_.close()}catch{_.removeAttribute(`open`)}else _.removeAttribute(`open`);o||(Qs(M)&&n.contains(M)?M.focus():typeof h?.focus==`function`&&h.focus()),M=null}}function I(){for(let[e,t]of D)t.setAttribute(`aria-pressed`,String(e===d));for(let[e,t]of O)t.setAttribute(`aria-pressed`,String(f.includes(e)));for(let[e,t]of k){let n=e===`none`?p===null:p===e;t.setAttribute(`aria-pressed`,String(n))}j&&j.setAttribute(`aria-pressed`,String(m));for(let[e,t]of A)t.setAttribute(`aria-pressed`,String(e===u))}function L(){if(!i||!_)return;if(v&&(v.textContent=c?`${c.ringLabel} · Private local logbook (zero free text)`:`Private local expedition logbook`),y&&(y.textContent=String(c?.totalEntries??s.length)),b&&(b.textContent=String(c?.visitedProvinceCount??0)),x&&(x.textContent=Ls(c?.distanceTraveledM??0)),S&&(S.textContent=`${c?.decodedGlyphCount??0} / ${Ms.length}`),C&&(l&&l.text.length>0?(C.hidden=!1,C.dataset.kind=l.kind,C.textContent=l.text):(C.hidden=!0,C.textContent=``)),w){w.replaceChildren();for(let e of Ms){let t=c?.glyphSightings[e]??0,r=Math.min(100,Math.round(Math.min(t,Gs)/Gs*100)),i=n.createElement(`div`);i.className=`aw-journal-glyph-cell`,i.setAttribute(`aria-label`,`${ks[e]} glyph: ${t} of ${Gs} sightings`);let a=n.createElement(`div`);a.className=`aw-journal-glyph-row`;let o=n.createElement(`span`);o.textContent=ks[e];let s=n.createElement(`span`);s.textContent=t>=Gs?`Decoded`:`${t}/${Gs}`,a.append(o,s);let l=n.createElement(`div`);l.className=`aw-journal-glyph-bar`;let u=n.createElement(`div`);u.className=`aw-journal-glyph-fill`,u.style.width=`${r}%`,l.append(u),i.append(a,l),w.append(i)}}if(I(),!T||!E)return;let e=s.filter(e=>u===`all`?!0:u===`pinned`?e.pinned:e.kind===u);T.replaceChildren(),E.hidden=e.length>0;for(let t of e){let e=n.createElement(`li`);e.className=`aw-journal-card`,e.dataset.entryId=t.id;let r=n.createElement(`div`);r.className=`aw-journal-card-head`;let i=n.createElement(`span`);i.className=`aw-journal-badge`,i.textContent=`${Ds[t.kind]}${t.pinned?` · Pinned`:``}`;let a=n.createElement(`span`);a.className=`aw-journal-meta`;let o=t.distanceM>0?` · ${Ls(t.distanceM)}`:``,s=Number.isFinite(t.elevationM)?Math.round(t.elevationM):0,c=s===0?0:s;if(a.textContent=`${t.addressLabel} · ${c} m${o}`,r.append(i,a),e.append(r),t.tags.length>0||t.glyph!==null){let r=n.createElement(`div`);if(r.className=`aw-journal-tags`,t.glyph!==null){let e=n.createElement(`span`);e.className=`aw-journal-tag-pill`,e.textContent=`Glyph: ${ks[t.glyph]}`,r.append(e)}for(let e of t.tags){let t=n.createElement(`span`);t.className=`aw-journal-tag-pill`,t.textContent=Os[e],r.append(t)}e.append(r)}let l=n.createElement(`div`);l.className=`aw-journal-actions`;let u=(e,t,r)=>{let i=n.createElement(`button`);return i.type=`button`,i.className=`aw-journal-btn`,i.dataset.action=e,i.textContent=t,i.addEventListener(`click`,r),i};l.append(u(`toggle-pin`,t.pinned?`Unpin`:`Pin`,()=>N({action:`toggle-pin`,id:t.id})),u(`jump`,`Jump`,()=>{N({action:`jump`,id:t.id}),F()}),u(`copy-link`,`Copy Link`,()=>N({action:`copy-link`,id:t.id})),u(`remove`,`Remove`,()=>N({action:`remove`,id:t.id}))),e.append(l),T.append(e)}}function R(){if(i)return;i=!0,a=Xs(n),h=n.createElement(`button`),h.type=`button`,h.className=`aw-journal-open-btn`,h.setAttribute(`aria-label`,`Open Expedition Field Journal (J)`);let e=n.createElement(`span`);e.textContent=`Journal`,g=n.createElement(`span`),g.className=`aw-journal-count`,g.textContent=`0`;let r=n.createElement(`kbd`);r.className=`aw-journal-kbd`,r.textContent=`J`,h.append(e,g,r),h.addEventListener(`click`,()=>{o||(_?.open?F():P())}),_=n.createElement(`dialog`),_.className=`aw-journal-dialog`,_.setAttribute(`aria-labelledby`,`aw-journal-heading`),_.addEventListener(`cancel`,e=>{e.preventDefault(),o||F()});let s=n.createElement(`div`);s.className=`aw-journal-head`;let c=n.createElement(`div`),l=n.createElement(`h2`);l.id=`aw-journal-heading`,l.className=`aw-journal-title`,l.textContent=`Expedition Field Journal`,v=n.createElement(`p`),v.className=`aw-journal-sub`,c.append(l,v);let M=n.createElement(`button`);M.type=`button`,M.className=`aw-journal-btn`,M.textContent=`Close`,M.setAttribute(`aria-label`,`Close Expedition Field Journal`),M.addEventListener(`click`,F),s.append(c,M),_.append(s);let R=n.createElement(`div`);R.className=`aw-journal-summary`;let z=e=>{let t=n.createElement(`div`);t.className=`aw-journal-stat`;let r=n.createElement(`span`);r.className=`aw-journal-stat-lbl`,r.textContent=e;let i=n.createElement(`span`);return i.className=`aw-journal-stat-val`,i.textContent=`0`,t.append(r,i),R.append(t),i};y=z(`Entries`),b=z(`Provinces`),x=z(`Odometer`),S=z(`Glyphs`),_.append(R),C=n.createElement(`p`),C.className=`aw-journal-status`,C.setAttribute(`role`,`status`),C.hidden=!0,_.append(C);let B=n.createElement(`section`);B.className=`aw-journal-section`;let V=n.createElement(`h3`);V.className=`aw-journal-section-title`,V.textContent=`Log Field Observation Here`,B.append(V);let H=n.createElement(`div`);H.className=`aw-journal-chip-row`,H.setAttribute(`role`,`group`),H.setAttribute(`aria-label`,`Observation kind`),D=new Map;for(let e of As){let t=n.createElement(`button`);t.type=`button`,t.className=`aw-journal-chip`,t.textContent=Ds[e],t.setAttribute(`aria-pressed`,String(e===d)),t.addEventListener(`click`,()=>{o||(d=e,I())}),D.set(e,t),H.append(t)}B.append(H);let U=n.createElement(`div`);U.className=`aw-journal-chip-row`,U.setAttribute(`role`,`group`),U.setAttribute(`aria-label`,`Expedition field tags (up to 4)`),O=new Map;for(let e of js){let t=n.createElement(`button`);t.type=`button`,t.className=`aw-journal-chip`,t.textContent=Os[e],t.setAttribute(`aria-pressed`,`false`),t.addEventListener(`click`,()=>{if(o)return;let t=f.indexOf(e);t>=0?f.splice(t,1):f.length<Ks&&f.push(e),I()}),O.set(e,t),U.append(t)}B.append(U);let W=n.createElement(`div`);W.className=`aw-journal-chip-row`,W.setAttribute(`role`,`group`),W.setAttribute(`aria-label`,`Observed builders script glyph`),k=new Map;let G=(e,t)=>{let r=n.createElement(`button`);r.type=`button`,r.className=`aw-journal-chip`,r.textContent=t,r.setAttribute(`aria-pressed`,String(e===`none`)),r.addEventListener(`click`,()=>{o||(p=e===`none`?null:e,I())}),k.set(e,r),W.append(r)};G(`none`,`No Glyph`);for(let e of Ms)G(e,ks[e]);B.append(W);let ee=n.createElement(`div`);ee.className=`aw-journal-chip-row`,j=n.createElement(`button`),j.type=`button`,j.className=`aw-journal-chip`,j.textContent=`Pin Entry`,j.setAttribute(`aria-pressed`,`false`),j.addEventListener(`click`,()=>{o||(m=!m,I())});let K=n.createElement(`button`);K.type=`button`,K.className=`aw-journal-primary`,K.textContent=`Log Observation`,K.addEventListener(`click`,()=>{o||N({action:`log-entry`,kind:d,tags:[...f],glyph:p,pinned:m})}),ee.append(j,K),B.append(ee),_.append(B);let q=n.createElement(`section`);q.className=`aw-journal-section`;let te=n.createElement(`h3`);te.className=`aw-journal-section-title`,te.textContent=`Builders' Script Decoding`,w=n.createElement(`div`),w.className=`aw-journal-glyphs`,q.append(te,w),_.append(q);let J=n.createElement(`section`);J.className=`aw-journal-section`;let Y=n.createElement(`h3`);Y.className=`aw-journal-section-title`,Y.textContent=`Survey & Discovery Log`,J.append(Y);let X=n.createElement(`div`);X.className=`aw-journal-chip-row`,X.setAttribute(`role`,`group`),X.setAttribute(`aria-label`,`Filter journal entries`),A=new Map;for(let[e,t]of[[`all`,`All`],[`pinned`,`Pinned`],[`province`,`Provinces`],[`survey`,`Surveys`],[`postcard`,`Photos`],[`landmark`,`Landmarks`],[`cairn`,`Cairns`],[`artifact`,`Artifacts`],[`marking`,`Markings`]]){let r=n.createElement(`button`);r.type=`button`,r.className=`aw-journal-chip`,r.textContent=t,r.setAttribute(`aria-pressed`,String(e===u)),r.addEventListener(`click`,()=>{o||(u=e,L())}),A.set(e,r),X.append(r)}J.append(X),E=n.createElement(`p`),E.className=`aw-journal-empty`,E.textContent=`No entries match this filter yet. Explore the ring or log an observation above.`,T=n.createElement(`ul`),T.className=`aw-journal-list`,J.append(E,T),_.append(J),t.append(h,_)}function z(e){o||(r=!!e.active,t.hidden=!r,r?(R(),e.entries!==void 0&&(s=e.entries),e.summary!==void 0&&(c=e.summary),e.status!==void 0&&(l=e.status),g&&(g.textContent=String(c?.totalEntries??s.length)),e.openDialog===!0?P():e.openDialog===!1?F():_?.open&&L()):F())}let B=e=>{if(o||!e||typeof e!=`object`)return;let t=Hs(e.detail);t&&z(t)};try{n.addEventListener(ws,B)}catch{}try{n.dispatchEvent(new CustomEvent(Ts))}catch{}return{render(){},destroy(){if(!o){o=!0,i=!1,s=[],c=null,l=null;try{n.removeEventListener(ws,B)}catch{}F(),t.replaceChildren(),t.hidden=!0,a&&(a=!1,Zs(n)),h=null,g=null,_=null,v=null,y=null,b=null,x=null,S=null,C=null,w=null,T=null,E=null,D.clear(),O.clear(),k.clear(),A.clear(),j=null,M=null}}}}},ec=`flag-hub`,tc=`arcward:flag-hub`,nc=`arcward:flag-hub-apply`,rc=`arcward:flag-hub-ready`,ic=[{id:`m2-craft-audio`,label:`M2 Craft & Audio`,summary:`Flight drive, ground acoustics, earned audio stings, wind & scale guides.`},{id:`m3-living-ring`,label:`M3 Living Ring`,summary:`Wildlife herds, ecology flora, storms, thermals, stellar light & sky beacons.`},{id:`m4-transit-lore-building`,label:`M4 Transit / Lore / Building`,summary:`Rim transit tubes, cave lighting, ring lore decoder, artifacts, cairns, markings & shelters.`},{id:`m5-survival-inventory`,label:`M5 Survival, Gear & Comfort`,summary:`Survival vitals, opt-in gear kit, quick jumps, a11y settings, HUD callouts & mobile layout.`},{id:`m6-beyond-ring`,label:`M6 Beyond the Ring & Dev`,summary:`Whole-ring space flight, high-detail rendering, shader/crash debug tools & atlas storage.`},{id:`other`,label:`Other Registered Flags`,summary:`Additional auto-discovered flags available in the current web build.`}],ac=[{id:`craft`,label:`Craft`,milestone:`m2-craft-audio`,description:`Flight & surface craft controls with airframe telemetry (KeyG).`},{id:`models`,label:`3D Models`,milestone:`m2-craft-audio`,description:`Instanced 3D ruins, stations, props & craft airframe models.`},{id:`chord-drive`,label:`Chord Drive`,milestone:`m2-craft-audio`,description:`Harmonic chord-drive arc and thrust resonance HUD (KeyG/KeyH).`,implies:[`craft`]},{id:`audio-soundscape`,label:`Audio Soundscape`,milestone:`m2-craft-audio`,description:`Slipstream wind, altitude hush, footsteps, hall reverb & directional captions.`},{id:`audio-stings`,label:`Audio Stings`,milestone:`m2-craft-audio`,description:`Ring-seeded earned-moment stings for discovery, dawn & arch views.`},{id:`audio-ambience`,label:`Audio Ambience`,milestone:`m2-craft-audio`,description:`Procedural AudioWorklet wind, thin-air fade & shoreline water ambience.`},{id:`digging`,label:`Digging`,milestone:`m2-craft-audio`,description:`Smooth Surface Nets terrain excavation & surface core sampling.`},{id:`scale-guide`,label:`Scale Guide`,milestone:`m2-craft-audio`,description:`Interactive distance & ring-curvature scale overlays (Earth & Moon).`},{id:`arch-sightlines`,label:`Arch Sightlines`,milestone:`m2-craft-audio`,description:`Overhead ring-arch landmark callouts, gaze readout & shadow sightlines (KeyO).`},{id:`fauna`,label:`Fauna`,milestone:`m3-living-ring`,description:`Boid herds, Creature Field Guide HUD (Shift+K), and directional animal calls.`},{id:`ecology`,label:`Ecology`,milestone:`m3-living-ring`,description:`Whole-ring seasonal vitality render bridge, pollen haze & Field Readout (Shift+E).`},{id:`overview-plants`,label:`Overview Plants`,milestone:`m3-living-ring`,description:`Living-world forest and biosphere colour cover along the sky arch.`},{id:`micro-life`,label:`Micro Life`,milestone:`m3-living-ring`,description:`GPU-driven sunlit pollen, twilight fireflies, and wind-carried debris.`},{id:`weather`,label:`Weather`,milestone:`m3-living-ring`,description:`Synoptic Barometer & Forecast HUD (Shift+W), storm fronts & delayed thunder.`},{id:`weather-precip`,label:`Weather Precip`,milestone:`m3-living-ring`,description:`GPU rain streaks, snow crystals, dust sheets & WCAG lightning flashes.`,implies:[`weather`]},{id:`terminator-weather`,label:`Terminator Weather`,milestone:`m3-living-ring`,description:`Shadow-square dawn mist, dew glint & dusk cooling gusts.`},{id:`ring-thermals`,label:`Ring Thermals`,milestone:`m3-living-ring`,description:`Spin-driven thermal updrafts, spire uplifts & variometer HUD (KeyL).`},{id:`sky-delighters`,label:`Sky Delighters`,milestone:`m3-living-ring`,description:`Sister rings, seeded meteors, eclipse corona & upper-band spectacle.`},{id:`sky-arch-beacons`,label:`Arch Beacons`,milestone:`m3-living-ring`,description:`Long-range ring-arch constellations & privacy presence sightlines (KeyU).`},{id:`sky-living-artefact-signals`,label:`Living-Artefact Signals`,milestone:`m3-living-ring`,description:`Thrusters, rim vents & fault arcs on weathered, failing & wrecked rings.`},{id:`class-atmosphere`,label:`Class Atmosphere`,milestone:`m3-living-ring`,description:`Per-class stellar colour temperature & atmospheric scatter profiles.`},{id:`transit`,label:`Transit`,milestone:`m4-transit-lore-building`,description:`Rim express tubes, maglev AudioWorklet hum, station chimes & HUD (KeyZ).`},{id:`underground-caves`,label:`Underground Caves`,milestone:`m4-transit-lore-building`,description:`Bioluminescent mineral/fungal caverns & dynamic CaveReverb acoustics.`},{id:`caves-lighting`,label:`Caves Lighting`,milestone:`m4-transit-lore-building`,description:`Starwell skylight shafts, Caves Depth/Flood HUD & suit headlamp (Shift+C).`,implies:[`underground-caves`]},{id:`lore-decoder`,label:`Lore Decoder`,milestone:`m4-transit-lore-building`,description:`Builders cipher decoder, carved SDF inscriptions & cross-ring log (Shift+L).`},{id:`field-journal`,label:`Field Journal`,milestone:`m4-transit-lore-building`,description:`Private expedition journal, photo-survey notes & OPFS/IDB storage (KeyJ).`},{id:`physical-artifacts`,label:`Artifacts`,milestone:`m4-transit-lore-building`,description:`Deterministic river bottles & wind chimes with spatial audio (KeyY).`},{id:`echo-stones`,label:`Echo Stones`,milestone:`m4-transit-lore-building`,description:`Procedural resonance Echo-Stones with harmonic motifs & captions (KeyN).`},{id:`signal-cairns`,label:`Signal Cairns`,milestone:`m4-transit-lore-building`,description:`GPU-rendered Trail Cairns with beacon plumes, phrase wheel & tracking (KeyB).`},{id:`world-markings`,label:`World Markings`,milestone:`m4-transit-lore-building`,description:`Discoverable markings, Stamp & Stencil Kit (KeyX) & projected WebGPU decals.`},{id:`building`,label:`Building`,milestone:`m4-transit-lore-building`,description:`5-part modular snap-grid shelter construction & weather enclosure (Shift+B).`},{id:`survival`,label:`Survival & Inventory`,milestone:`m5-survival-inventory`,description:`Visor breath & vitals audio, thermal/hypoxia hazards, shelter & pack HUD (KeyB).`},{id:`gear`,label:`Field Gear`,milestone:`m5-survival-inventory`,description:`Opt-in Field Gear kit, Survey Lens Visor (Shift+V), beacon (G) & relay (H) (Shift+G).`},{id:`a11y-settings`,label:`A11y Settings`,milestone:`m5-survival-inventory`,description:`75-200% UI scale, high-contrast scrim, reduced motion, captions & channel gains.`},{id:`quick-jump`,label:`Quick Jump`,milestone:`m5-survival-inventory`,description:`Point-and-click instant teleport to ground terrain or overhead arch (KeyT).`},{id:`next-overlook`,label:`Next Overlook`,milestone:`m5-survival-inventory`,description:`Cycle between curated scenic overlooks along the ring via KeyG.`},{id:`instant-class-switch`,label:`Instant Class Switch`,milestone:`m5-survival-inventory`,description:`Hot-swap ring classes (1-9) or Keep view preserving elevation & look.`},{id:`postcard`,label:`Postcard Capture`,milestone:`m5-survival-inventory`,description:`Clean PNG postcard export with optional ring address caption & share URL (KeyP).`},{id:`ui-survey-callouts`,label:`Survey Callouts`,milestone:`m5-survival-inventory`,description:`Projected world-space survey callout pins on terrain & sky arch (KeyI).`},{id:`ui-atlas-and-waypoints`,label:`Atlas & Waypoints`,milestone:`m5-survival-inventory`,description:`Named survey readout + Mark, waypoint markers, discovery toast & atlas.`},{id:`ui-adaptive-scrim`,label:`Adaptive Scrim`,milestone:`m5-survival-inventory`,description:`HUD panel scrim opacity dynamically tuned to local sky & sun contrast.`},{id:`ui-onboarding-and-privacy`,label:`Onboarding & Privacy`,milestone:`m5-survival-inventory`,description:`Calm Arcward overlay with arrival hints, reticle & telemetry notice.`},{id:`ui-mobile-layout`,label:`Mobile UI Layout`,milestone:`m5-survival-inventory`,description:`Phone overlay with single Menu button, top readout & clear thumb zones.`},{id:`input-touch-and-drag-look`,label:`Touch & Drag Look`,milestone:`m5-survival-inventory`,description:`Dual-thumb touch sticks/buttons, mouse drag-to-look & keyboard look.`},{id:`mobile-shell`,label:`Mobile Shell`,milestone:`m5-survival-inventory`,description:`Fullscreen phone shell, landscape orientation, wake lock & pinch guard.`},{id:`mobile-quality-tier`,label:`Mobile Quality Tier`,milestone:`m5-survival-inventory`,description:`Adaptive mobile resolution scaling & missing-WebGPU guidance screen.`},{id:`system-space`,label:`System Space`,milestone:`m6-beyond-ring`,description:`Rim-wall launch ports, star-centered whole-ring reveal & jump chart (Shift+U).`},{id:`render-hifi`,label:`Render HiFi`,milestone:`m6-beyond-ring`,description:`Full M1.5/M6 visual stack (Hillaire sky, PBR, 3D craft/fauna models, water, TAA & post).`},{id:`atmo-hifi`,label:`Atmo HiFi`,milestone:`m6-beyond-ring`,description:`Hillaire multi-scattering atmosphere, froxel haze & volumetric shafts.`},{id:`shader-debug`,label:`Shader Debug`,milestone:`m6-beyond-ring`,description:`Interactive render debug pass pill (1-4), pixel probe & GPU budget strip.`},{id:`crash-replay`,label:`Crash Replay`,milestone:`m6-beyond-ring`,description:`Deterministic 30s quantized input-ring crash capture (Shift+Alt+R).`},{id:`worldgen-notable-features`,label:`Notable Features Debug`,milestone:`m6-beyond-ring`,description:`Debug posts and score markers on nearby notable terrain features.`},{id:`app-atlas-store`,label:`Atlas IDB Store`,milestone:`m6-beyond-ring`,description:`Persist each visited ring atlas locally in IndexedDB between sessions.`},{id:`app-sector-link-landing`,label:`Sector Link Landing`,milestone:`m6-beyond-ring`,description:`Land bare ring & sector links 50-300 m facing the best notable feature.`},{id:`copy-snapshots`,label:`Copy Snapshots`,milestone:`m6-beyond-ring`,description:`Debug transport mode copying sim snapshots over MessagePort instead of SAB.`}],oc=[{id:`m2-models-landmarks`,label:`M2 Models & Landmarks`,summary:`M2 3D models, craft flight, chord harmonics, digging, arch sightlines & stings.`,flags:[`render-hifi`,`models`,`craft`,`chord-drive`,`digging`,`arch-sightlines`,`audio-soundscape`,`audio-stings`]},{id:`living-ring`,label:`M3 Living Ring`,summary:`M3 fauna herds & guide, synoptic & terminator weather, underground caves & ecology.`,flags:[`fauna`,`weather`,`weather-precip`,`terminator-weather`,`caves-lighting`,`underground-caves`,`ecology`,`micro-life`,`ring-thermals`,`sky-delighters`]},{id:`shared-transit`,label:`M4 Shared Worlds & Transit`,summary:`M4 rim express transit, signal cairns, echo stones, markings, lore & building.`,flags:[`transit`,`signal-cairns`,`echo-stones`,`world-markings`,`lore-decoder`,`building`]},{id:`survival-visor`,label:`M5 Survival & Survey Visor`,summary:`M5 survival vitals & audio paired with Survey Lens Visor (Shift+V), gear & storms.`,flags:[`survival`,`gear`,`building`,`digging`,`weather`]},{id:`system-space`,label:`M6 Beyond the Ring`,summary:`M6 orbital departure, whole-ring view, star chart, and HiFi sky.`,flags:[`system-space`,`render-hifi`,`atmo-hifi`,`audio-soundscape`]},{id:`tonight-showcase`,label:`All M2–M6 Showcase`,summary:`Complete shipped M2-M6 field showcase: models, digging, caves, terminator weather, echo stones, cairns, transit, gear & survival.`,flags:[`render-hifi`,`models`,`craft`,`digging`,`audio-stings`,`audio-soundscape`,`fauna`,`ecology`,`weather`,`weather-precip`,`terminator-weather`,`underground-caves`,`caves-lighting`,`transit`,`signal-cairns`,`echo-stones`,`lore-decoder`,`building`,`gear`,`survival`]}],sc=[{id:`core-move`,keys:`WASD / Arrows`,action:`Move & Steer`,summary:`Walk across ring terrain or fly in three axes once flight is toggled.`},{id:`core-look`,keys:`Click / Drag / Esc`,action:`Mouse Look`,summary:`Click canvas for pointer-lock look, drag with mouse/touch, or Esc to release.`},{id:`core-vertical`,keys:`Space / C / Ctrl`,action:`Jump & Crouch`,summary:`Jump or ascend while flying (Space); crouch or descend (C / Left Ctrl).`},{id:`core-fly`,keys:`F`,action:`Fly Mode`,summary:`Toggle between terrain walking and free camera flight.`},{id:`core-survey`,keys:`E`,action:`Survey Reticle`,summary:`Inspect elevation, distance, and sightline bearings under the reticle.`},{id:`core-hud-clean`,keys:"` / H",action:`HUD & Clean View`,summary:"Toggle HUD overlay (`) or clean screenshot mode hiding panels (H)."},{id:`core-panels`,keys:`M · R · T · K · 1–9`,action:`Panels & Ring Class`,summary:`Focus Ring Picker (M/R), Time (T), Share (K), or hot-swap presets (1–9).`},{id:`flag-hub-toggle`,keys:`Shift+F`,action:`Flag Explorer`,summary:`Open or close this Feature & Milestone Flags dialog.`,flag:ec},{id:`flag-craft-tier`,keys:`G`,action:`Cycle Craft Tier`,summary:`Switch Suit Boost, Flycycle, and Personal Ship flight tiers.`,flag:`craft`},{id:`flag-chord-drive`,keys:`G / H`,action:`Chord Drive`,summary:`Lock ballistic arc target (G) & launch/abort pulse climb (H) above air slab.`,flag:`chord-drive`},{id:`flag-scale-guide`,keys:`V`,action:`Scale Guide`,summary:`Toggle Earth, Moon, and along-arch distance scale comparator.`,flag:`scale-guide`},{id:`flag-arch-sightlines`,keys:`O`,action:`Arch Sightlines`,summary:`Toggle overhead sky-arch landmarks and shadow-square sightlines.`,flag:`arch-sightlines`},{id:`flag-fauna`,keys:`Shift+K`,action:`Creature Guide`,summary:`Toggle Fauna Bestiary & wildlife sightings field guide.`,flag:`fauna`},{id:`flag-ecology`,keys:`Shift+E`,action:`Ecology Readout`,summary:`Toggle biosphere seasonal vitality & flora Field Readout HUD.`,flag:`ecology`},{id:`flag-weather`,keys:`Shift+W`,action:`Weather Forecast`,summary:`Toggle synoptic barometer & approaching storm front HUD.`,flag:`weather`},{id:`flag-ring-thermals`,keys:`L`,action:`Thermal Variometer`,summary:`Toggle thermal updraft, spire uplift & sink variometer HUD.`,flag:`ring-thermals`},{id:`flag-arch-beacons`,keys:`U`,action:`Arch Beacons`,summary:`Toggle sky-arch presence beacons & privacy controls.`,flag:`sky-arch-beacons`},{id:`flag-transit`,keys:`Z`,action:`Rim Transit`,summary:`Open under-floor express tube & rim-wall transit selector.`,flag:`transit`},{id:`flag-caves-lighting`,keys:`Shift+C`,action:`Suit Headlamp`,summary:`Toggle suit headlamp and cavern lighting readout inside caves.`,flag:`caves-lighting`},{id:`flag-lore-decoder`,keys:`Shift+L`,action:`Lore Decoder`,summary:`Open Builders script cipher decoder & cross-ring inscription log.`,flag:`lore-decoder`},{id:`flag-field-journal`,keys:`J`,action:`Field Journal`,summary:`Open private photo-survey expedition logbook.`,flag:`field-journal`},{id:`flag-artifacts`,keys:`Y`,action:`Artifacts & Chimes`,summary:`Inspect or collect nearby river bottles and wind chimes.`,flag:`physical-artifacts`},{id:`flag-echo-stones`,keys:`N`,action:`Echo Stones`,summary:`Open harmonic Echo-Stone resonance composer.`,flag:`echo-stones`},{id:`flag-signal-cairns`,keys:`B`,action:`Signal Cairns`,summary:`Open Trail Cairn phrase-wheel composer & beacon tracking.`,flag:`signal-cairns`},{id:`flag-world-markings`,keys:`X`,action:`Markings Kit`,summary:`Toggle surface Stamp & Stencil Kit for projected rock decals.`,flag:`world-markings`},{id:`flag-building`,keys:`Shift+B`,action:`Build Shelters`,summary:`Toggle modular 5-piece shelter construction mode.`,flag:`building`},{id:`flag-survival`,keys:`B`,action:`Survival & Pack`,summary:`Toggle thermal/hypoxia vitals, breather warmth & pack HUD.`,flag:`survival`},{id:`flag-gear`,keys:`Shift+G / Shift+V`,action:`Field Gear & Visor`,summary:`Open Gear Kit (Shift+G) or toggle Survey Lens Visor (Shift+V).`,flag:`gear`},{id:`flag-quick-jump`,keys:`T`,action:`Quick Jump`,summary:`Point-and-click instant teleport to ground terrain or sky arch.`,flag:`quick-jump`},{id:`flag-next-overlook`,keys:`G`,action:`Next Overlook`,summary:`Cycle curated scenic viewpoints along the ring.`,flag:`next-overlook`},{id:`flag-postcard`,keys:`P`,action:`Postcard PNG`,summary:`Capture clean shareable PNG postcard with ring address link.`,flag:`postcard`},{id:`flag-survey-callouts`,keys:`I`,action:`Survey Callouts`,summary:`Toggle projected world-space terrain & sky-arch survey pins.`,flag:`ui-survey-callouts`},{id:`flag-system-space`,keys:`Shift+U`,action:`Universe Chart`,summary:`Open Universe Star Chart & orbital rim-wall departure view.`,flag:`system-space`},{id:`flag-shader-debug`,keys:`1–4`,action:`Shader Debug Views`,summary:`Cycle live render debug pass inspection modes.`,flag:`shader-debug`},{id:`flag-crash-replay`,keys:`Shift+Alt+R`,action:`Crash Replay`,summary:`Export quantized 30s input-ring crash replay bundle.`,flag:`crash-replay`}],cc=[{id:`all-workbenches`,label:`All Workbenches Index`,pkg:`all`,summary:`Auto-discovered directory of every packages/*/workbench harness.`,href:`/wb/`},{id:`render-all`,label:`Render Pass Index`,pkg:`render`,summary:`All WebGPU pass harnesses (sky, clouds, shadows, water & reflections).`,href:`/wb/render/`},{id:`render-hifi`,label:`Render HiFi Pass`,pkg:`render`,summary:`Full WebGPU M1.5/M6 visual stack (sky, PBR, water, reflections, TAA & post).`,href:`/wb/render/hifi.html`},{id:`render-models`,label:`Render Models & Fauna`,pkg:`render`,summary:`3D craft, cairn, wind-chime, wildlife & shelter piece inspection turntable.`,href:`/wb/render/models.html`},{id:`render-fauna`,label:`Render Fauna Pass`,pkg:`render`,summary:`M3 procedural wildlife boids, gait cycles & directional herd showcase.`,href:`/wb/render/fauna.html`},{id:`render-weather`,label:`Render Weather & Precip`,pkg:`render`,summary:`M3 rain streaks, snow crystals, dust sheets & cloud shadows harness.`,href:`/wb/render/weather.html`},{id:`render-building`,label:`Render Building Shelters`,pkg:`render`,summary:`M4 modular shelter snap-grid pieces, interior bounce & weather enclosure.`,href:`/wb/render/building.html`},{id:`render-caves-lighting`,label:`Render Caves Lighting`,pkg:`render`,summary:`M3-D starwell skylight shafts, SDF cavern enclosure & headlamp harness.`,href:`/wb/render/caves-lighting.html`},{id:`render-system-space`,label:`Render System Space`,pkg:`render`,summary:`M6 orbital ring panorama, rim wall departure & star chart optics.`,href:`/wb/render/system-space.html`},{id:`worldgen-suite`,label:`Worldgen Workbench`,pkg:`worldgen`,summary:`Terrain, caves, transit, ecology, fauna, weather, lore & Tree of Life labs.`,href:`/wb/worldgen/`},{id:`ui-m3-m6`,label:`UI M3-M6 Showcase`,pkg:`ui`,summary:`Interactive HUD & modals for survival, gear, transit, lore, journal & chart.`,href:`/wb/ui/m3-m6.html`},{id:`ui-overlay`,label:`UI M1 Overlay`,pkg:`ui`,summary:`Core HUD overlay, ring switcher, compass, reticle, survey & a11y controls.`,href:`/wb/ui/`},{id:`audio-soundscape`,label:`Audio Soundscape Lab`,pkg:`audio`,summary:`Procedural AudioWorklet M1-M6 wind, transit, survival, stings & captions.`,href:`/wb/audio/`},{id:`light-optics`,label:`Light & Optics Lab`,pkg:`light`,summary:`Star spectral temperature, limb darkening, terminator & shadow-square optics.`,href:`/wb/light/`},{id:`noise-fields`,label:`Noise Field Lab`,pkg:`noise`,summary:`Interactive procedural fBm, ridged, Voronoi & domain-warp field visualizer.`,href:`/wb/noise/`}],lc=/^\/wb(?:\/(?:[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*\/?)?)?$/;function uc(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function dc(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function fc(e,t=200){if(typeof e!=`string`)return``;let n=dc(e).trim();return n.length>t?n.slice(0,t):n}function pc(e){if(typeof e!=`string`)return``;let t=e.trim();return!t||t.includes(`..`)||t.includes(`//`)||t.includes(`\\`)?``:lc.test(t)?t:``}var mc=/^[a-z0-9][a-z0-9._-]{0,63}$/;function hc(e){if(typeof e!=`string`)return``;let t=e.trim().toLowerCase();return mc.test(t)?t:``}function gc(e){if(!e)return[];let t=new Set,n=[];for(let r of e){if(n.length>=256)break;if(typeof r==`string`)for(let e of r.split(`,`)){if(n.length>=256)break;let r=hc(e);r&&!t.has(r)&&(t.add(r),n.push(r))}}return n}function _c(e){return typeof e!=`string`||!e?[]:gc(new URLSearchParams(e.startsWith(`?`)?e.slice(1):e).getAll(`flags`))}function vc(e){let t=gc(e);return t.length===0?``:`flags=${t.join(`,`)}`}function yc(e,t){let n=new Map;for(let e of t)n.set(e.id,e);let r=gc(e),i=new Set(r);for(let e of r){let t=n.get(e);if(t?.implies)for(let e of t.implies){let t=hc(e);t&&!i.has(t)&&(i.add(t),r.push(t))}}return r}function bc(e,t,n){let r=hc(t),i=gc(e),a=n?.keepHubFlag??!0;if(!r)return a&&!i.includes(`flag-hub`)?[ec,...i]:i;let o=i.indexOf(r),s;return o>=0?s=i.filter(e=>e!==r):(s=[...i,r],n?.catalog&&(s=yc(s,n.catalog))),a&&!s.includes(`flag-hub`)&&(s=[ec,...s]),s}function xc(e,t,n){let r=n?.keepHubFlag??!0,i=n?.preserveUnknown??!0,a=n?.catalog??ac,o=new Set(a.map(e=>e.id));for(let e of a)for(let t of e.implies??[])o.add(t);let s=new Set(oc.flatMap(e=>e.flags)),c=[];if(r&&c.push(ec),i)for(let t of gc(e))t!==`flag-hub`&&!o.has(t)&&!s.has(t)&&c.push(t);return c.push(...gc(t.flags)),yc(c,a)}function Sc(e,t=oc){let n=new Set(gc(e)),r=null,i=0;for(let e of t)e.flags.length!==0&&e.flags.every(e=>n.has(e))&&e.flags.length>i&&(r=e.id,i=e.flags.length);return r}function Cc(e){if(!e||e.length===0)return ac;let t=new Set(ic.map(e=>e.id)),n=[],r=new Set;for(let i of e){if(n.length>=256)break;if(!i||typeof i!=`object`||Array.isArray(i))continue;let e=i,a=uc(e,`id`),o=uc(e,`milestone`),s=typeof a==`string`?hc(a):``;if(!s||r.has(s)||typeof o!=`string`||!t.has(o))continue;r.add(s);let c=uc(e,`implies`);n.push({id:s,label:fc(uc(e,`label`))||s,milestone:o,description:fc(uc(e,`description`)),implies:Array.isArray(c)?gc(c):void 0})}return n.length>0?n:ac}function wc(e){if(!e||e.length===0)return[];let t=[],n=new Set;for(let r of e){if(t.length>=256)break;if(!r||typeof r!=`object`||Array.isArray(r))continue;let e=r,i=uc(e,`name`),a=hc(typeof i==`string`?i:``);a&&!n.has(a)&&(n.add(a),t.push({name:a,task:fc(uc(e,`task`)),turnsOn:fc(uc(e,`turnsOn`)),active:uc(e,`active`)===!0}))}return t}function Tc(e,t){if(t.length===0)return e;let n=new Set(e.map(e=>e.id)),r=[];for(let e of t)e.name===`flag-hub`||n.has(e.name)||(n.add(e.name),r.push({id:e.name,label:e.name,milestone:`other`,description:e.turnsOn||e.task||`Auto-discovered runtime feature flag.`}));return r.length>0?[...e,...r]:e}function Ec(e){if(!e||e.length===0)return oc;let t=[],n=new Set;for(let r of e){if(t.length>=256)break;if(!r||typeof r!=`object`||Array.isArray(r))continue;let e=r,i=uc(e,`id`),a=uc(e,`flags`),o=typeof i==`string`?hc(i):``,s=Array.isArray(a)?gc(a):[];o&&!n.has(o)&&s.length!==0&&(n.add(o),t.push({id:o,label:fc(uc(e,`label`))||o,summary:fc(uc(e,`summary`)),flags:s}))}return t.length>0?t:oc}function Dc(e){if(!e||e.length===0)return cc;let t=[],n=new Set;for(let r of e){if(t.length>=256)break;if(!r||typeof r!=`object`||Array.isArray(r))continue;let e=r,i=uc(e,`id`),a=uc(e,`href`),o=typeof i==`string`?hc(i):``,s=pc(typeof a==`string`?a:``);o&&s&&!n.has(o)&&(n.add(o),t.push({id:o,label:fc(uc(e,`label`))||o,pkg:fc(uc(e,`pkg`),48)||`pkg`,summary:fc(uc(e,`summary`)),href:s}))}return t.length>0?t:cc}function Oc(e){if(!e||e.length===0)return sc;let t=[],n=new Set;for(let r of e){if(t.length>=256)break;if(!r||typeof r!=`object`||Array.isArray(r))continue;let e=r,i=uc(e,`id`),a=uc(e,`flag`),o=hc(typeof i==`string`?i:``),s=fc(uc(e,`keys`),48),c=fc(uc(e,`action`),64),l=fc(uc(e,`summary`)),u=typeof a==`string`?hc(a):``;o&&s&&c&&!n.has(o)&&(n.add(o),t.push({id:o,keys:s,action:c,summary:l,...u?{flag:u}:{}}))}return t.length>0?t:sc}function kc(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=uc(t,`active`),r=uc(t,`visible`),i=uc(t,`open`),a=typeof n==`boolean`,o=a?n:r===!0,s=typeof i==`boolean`?i:a&&typeof r==`boolean`?r:void 0,c=uc(t,`keepHubFlag`),l=typeof c!=`boolean`||c,u=uc(t,`availableFlags`),d=wc(Array.isArray(u)?u:void 0),f=d.filter(e=>e.active).map(e=>e.name),p=uc(t,`activeFlags`),m=gc([...Array.isArray(p)?p:[],...f]),h=uc(t,`entries`),g=Tc(Cc(Array.isArray(h)?h:void 0),d),_=uc(t,`presets`),v=Ec(Array.isArray(_)?_:void 0),y=uc(t,`workbenches`),b=Dc(Array.isArray(y)?y:void 0),x=uc(t,`controls`),S=Oc(Array.isArray(x)?x:void 0),C=fc(uc(t,`note`));return{visible:o,open:s,activeFlags:m,availableFlags:d,urlPreview:fc(uc(t,`urlPreview`),512),entries:g,presets:v,workbenches:b,controls:S,note:C,keepHubFlag:l}}var Ac=e({FLAG_HUB_CSS:()=>Mc,default:()=>Rc,mountFlagHubPanel:()=>Lc}),jc=`aw-flag-hub-style`,Mc=`
.aw-panel.aw-p-flag-hub {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-flag-hub[hidden],
.aw-clean .aw-panel.aw-p-flag-hub,
html.aw-clean .aw-panel.aw-p-flag-hub,
body.aw-clean .aw-panel.aw-p-flag-hub,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-flag-hub,
.aw-ui.aw-clean .aw-panel.aw-p-flag-hub,
.aw-clean dialog.aw-flaghub-dialog,
html.aw-clean dialog.aw-flaghub-dialog,
body.aw-clean dialog.aw-flaghub-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-flaghub-dialog,
.aw-ui.aw-clean dialog.aw-flaghub-dialog {
  display: none;
}
.aw-ui button.aw-flaghub-open,
button.aw-flaghub-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-flaghub-open:hover:not(:disabled),
button.aw-flaghub-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-flaghub-dialog {
  box-sizing: border-box;
  width: min(46rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 140px);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #75b4de;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-flaghub-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-flaghub-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-flaghub-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-flaghub-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-flaghub-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-flaghub-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-flaghub-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-flaghub-sub {
  margin: 0.25rem 0 0.7rem;
  font-size: 0.85em;
  color: #cbd7ea;
}
.aw-flaghub-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  margin-bottom: 0.75rem;
}
.aw-flaghub-query {
  flex: 1 1 16rem;
  padding: 0.38rem 0.6rem;
  border-radius: 0.45em;
  border: 1px solid #3d5678;
  background: #0b101b;
  color: #bae6fd;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8em;
  word-break: break-all;
}
.aw-flaghub-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.aw-ui button.aw-flaghub-close,
.aw-ui button.aw-flaghub-clear,
.aw-ui button.aw-flaghub-keep,
button.aw-flaghub-close,
button.aw-flaghub-clear,
button.aw-flaghub-keep {
  padding: 0.36em 0.68em;
  border-radius: 0.45em;
  border: 1px solid #7292c0;
  background: #1a2438;
  background-color: #1a2438;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-flaghub-keep[aria-pressed="true"],
button.aw-flaghub-keep[aria-pressed="true"] {
  border-color: #9be6ff;
  background: #16425b;
  background-color: #16425b;
  color: #f8fcff;
}
.aw-flaghub-section-title {
  margin: 0.75rem 0 0.4rem;
  font-size: 0.86em;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #bae6fd;
}
.aw-flaghub-presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.45rem;
}
.aw-ui button.aw-flaghub-preset,
button.aw-flaghub-preset {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.22rem;
  padding: 0.55rem 0.65rem;
  border-radius: 0.55em;
  border: 1px solid #5d7ea8;
  background: #141f32;
  background-color: #141f32;
  color: #f4f7fc;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-flaghub-preset[aria-pressed="true"],
button.aw-flaghub-preset[aria-pressed="true"] {
  border-color: #9be6ff;
  background: #163a52;
  background-color: #163a52;
  color: #f7fbff;
}
.aw-flaghub-preset-name {
  font-size: 0.9em;
  font-weight: 700;
  color: inherit;
}
.aw-flaghub-preset-desc,
.aw-flaghub-chip-desc {
  font-size: 0.76em;
  line-height: 1.3;
  color: #d1def0;
}
.aw-flaghub-milestones {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.aw-flaghub-group {
  padding: 0.65rem 0.72rem;
  border-radius: 0.65em;
  border: 1px solid #354768;
  background: #131b2b;
}
.aw-flaghub-group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.35rem;
  margin-bottom: 0.45rem;
}
.aw-flaghub-group-title {
  margin: 0;
  font-size: 0.92em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-flaghub-group-summary {
  font-size: 0.78em;
  color: #cbd7ea;
}
.aw-flaghub-chips {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
  gap: 0.42rem;
}
.aw-ui button.aw-flaghub-chip,
button.aw-flaghub-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  padding: 0.48rem 0.6rem;
  border-radius: 0.5em;
  border: 1px solid #5b7196;
  background: #1a2438;
  background-color: #1a2438;
  color: #e8eef8;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-flaghub-chip[aria-pressed="true"],
button.aw-flaghub-chip[aria-pressed="true"] {
  border-color: #8ce3ff;
  background: #16425b;
  background-color: #16425b;
  color: #f8fcff;
}
.aw-flaghub-chip-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}
.aw-flaghub-chip-name {
  font-size: 0.86em;
  font-weight: 700;
  color: inherit;
}
.aw-flaghub-chip-state {
  font-size: 0.72em;
  font-weight: 700;
  padding: 0.1em 0.42em;
  border-radius: 999px;
  border: 1px solid #5b7196;
  background: #0e1420;
  color: #e8eef8;
}
.aw-ui button.aw-flaghub-chip[aria-pressed="true"] .aw-flaghub-chip-state {
  border-color: #8ce3ff;
  background: #0b2435;
  color: #bbf7d0;
}
.aw-flaghub-extra {
  margin-top: 0.55rem;
  font-size: 0.78em;
  color: #cbd7ea;
}
.aw-flaghub-workbenches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
  gap: 0.42rem;
}
.aw-ui a.aw-flaghub-wb,
a.aw-flaghub-wb {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  padding: 0.48rem 0.6rem;
  border-radius: 0.5em;
  border: 1px solid #5d7ea8;
  background: #141f32;
  background-color: #141f32;
  color: #f4f7fc;
  text-decoration: none;
}
.aw-ui a.aw-flaghub-wb:hover,
a.aw-flaghub-wb:hover {
  border-color: #baefff;
  background: #1c2b45;
  background-color: #1c2b45;
}
.aw-ui a.aw-flaghub-wb:focus-visible,
a.aw-flaghub-wb:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
.aw-flaghub-wb-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}
.aw-flaghub-wb-name {
  font-size: 0.86em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-flaghub-wb-pkg {
  font-size: 0.72em;
  font-weight: 700;
  padding: 0.1em 0.42em;
  border-radius: 999px;
  border: 1px solid #5d7ea8;
  background: #0e1420;
  color: #bae6fd;
}
.aw-flaghub-wb-desc {
  font-size: 0.76em;
  line-height: 1.3;
  color: #d1def0;
}
.aw-flaghub-controls-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  margin-bottom: 0.45rem;
}
.aw-flaghub-controls-summary {
  font-size: 0.78em;
  color: #d1def0;
}
.aw-ui button.aw-flaghub-ctrl-filter,
button.aw-flaghub-ctrl-filter {
  padding: 0.28em 0.6em;
  border-radius: 0.45em;
  border: 1px solid #7292c0;
  background: #1a2438;
  background-color: #1a2438;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-flaghub-ctrl-filter[aria-pressed="true"],
button.aw-flaghub-ctrl-filter[aria-pressed="true"] {
  border-color: #9be6ff;
  background: #16425b;
  background-color: #16425b;
  color: #f8fcff;
}
.aw-flaghub-controls-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
  gap: 0.42rem;
}
.aw-flaghub-ctrl {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.22rem;
  padding: 0.48rem 0.6rem;
  border-radius: 0.5em;
  border: 1px solid #485f85;
  background: #131b2b;
  background-color: #131b2b;
  color: #f4f7fc;
}
.aw-flaghub-ctrl[data-active="true"] {
  border-color: #8ce3ff;
  background: #163a52;
  background-color: #163a52;
  color: #f8fcff;
}
.aw-flaghub-ctrl[hidden] {
  display: none;
}
.aw-flaghub-ctrl-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}
.aw-flaghub-kbd {
  display: inline-block;
  padding: 0.1em 0.42em;
  border-radius: 0.35em;
  border: 1px solid #6b89b5;
  background: #0b101b;
  color: #f4f7fc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78em;
  font-weight: 700;
}
.aw-flaghub-ctrl-badge {
  font-size: 0.72em;
  font-weight: 700;
  padding: 0.1em 0.42em;
  border-radius: 999px;
  border: 1px solid #5b7196;
  background: #0e1420;
  color: #d1def0;
}
.aw-flaghub-ctrl[data-control-kind="core"] .aw-flaghub-ctrl-badge {
  border-color: #75b4de;
  background: #141f32;
  color: #bae6fd;
}
.aw-flaghub-ctrl[data-active="true"][data-control-kind="flag"] .aw-flaghub-ctrl-badge {
  border-color: #8ce3ff;
  background: #0b2435;
  color: #bbf7d0;
}
.aw-flaghub-ctrl-action {
  font-size: 0.85em;
  font-weight: 700;
  color: inherit;
}
.aw-flaghub-ctrl-desc {
  font-size: 0.76em;
  line-height: 1.3;
  color: #d1def0;
}
.aw-ui button.aw-flaghub-open:focus-visible,
.aw-ui button.aw-flaghub-close:focus-visible,
.aw-ui button.aw-flaghub-clear:focus-visible,
.aw-ui button.aw-flaghub-keep:focus-visible,
.aw-ui button.aw-flaghub-ctrl-filter:focus-visible,
.aw-ui button.aw-flaghub-preset:focus-visible,
.aw-ui button.aw-flaghub-chip:focus-visible,
button.aw-flaghub-open:focus-visible,
button.aw-flaghub-close:focus-visible,
button.aw-flaghub-clear:focus-visible,
button.aw-flaghub-keep:focus-visible,
button.aw-flaghub-ctrl-filter:focus-visible,
button.aw-flaghub-preset:focus-visible,
button.aw-flaghub-chip:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (forced-colors: active) {
  dialog.aw-flaghub-dialog,
  .aw-flaghub-group,
  .aw-flaghub-query {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ui button.aw-flaghub-open,
  .aw-ui button.aw-flaghub-open:hover:not(:disabled),
  .aw-ui button.aw-flaghub-close,
  .aw-ui button.aw-flaghub-close:hover:not(:disabled),
  .aw-ui button.aw-flaghub-clear,
  .aw-ui button.aw-flaghub-clear:hover:not(:disabled),
  .aw-ui button.aw-flaghub-keep,
  .aw-ui button.aw-flaghub-keep:hover:not(:disabled),
  .aw-ui button.aw-flaghub-ctrl-filter,
  .aw-ui button.aw-flaghub-ctrl-filter:hover:not(:disabled),
  .aw-ui button.aw-flaghub-preset,
  .aw-ui button.aw-flaghub-preset:hover:not(:disabled),
  .aw-ui button.aw-flaghub-chip,
  .aw-ui button.aw-flaghub-chip:hover:not(:disabled),
  button.aw-flaghub-open,
  button.aw-flaghub-open:hover:not(:disabled),
  button.aw-flaghub-close,
  button.aw-flaghub-close:hover:not(:disabled),
  button.aw-flaghub-clear,
  button.aw-flaghub-clear:hover:not(:disabled),
  button.aw-flaghub-keep,
  button.aw-flaghub-keep:hover:not(:disabled),
  button.aw-flaghub-ctrl-filter,
  button.aw-flaghub-ctrl-filter:hover:not(:disabled),
  button.aw-flaghub-preset,
  button.aw-flaghub-preset:hover:not(:disabled),
  button.aw-flaghub-chip,
  button.aw-flaghub-chip:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 2px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ui a.aw-flaghub-wb,
  .aw-ui a.aw-flaghub-wb:hover,
  a.aw-flaghub-wb,
  a.aw-flaghub-wb:hover {
    forced-color-adjust: auto;
    border: 2px solid LinkText;
    background: Canvas;
    color: LinkText;
  }
  .aw-flaghub-wb-name,
  .aw-flaghub-wb-pkg,
  .aw-flaghub-wb-desc,
  .aw-flaghub-preset-desc,
  .aw-flaghub-chip-desc {
    color: inherit;
  }
  .aw-flaghub-wb-pkg {
    background: Canvas;
    border-color: LinkText;
  }
  .aw-flaghub-ctrl,
  .aw-flaghub-kbd,
  .aw-flaghub-ctrl-badge,
  .aw-flaghub-ctrl[data-control-kind="core"] .aw-flaghub-ctrl-badge,
  .aw-flaghub-ctrl[data-active="true"][data-control-kind="flag"] .aw-flaghub-ctrl-badge {
    forced-color-adjust: auto;
    border: 1px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-flaghub-ctrl[data-active="true"] {
    border: 2px solid Highlight;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ui button.aw-flaghub-preset[aria-pressed="true"],
  .aw-ui button.aw-flaghub-preset[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-flaghub-chip[aria-pressed="true"],
  .aw-ui button.aw-flaghub-chip[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-flaghub-keep[aria-pressed="true"],
  .aw-ui button.aw-flaghub-keep[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-flaghub-ctrl-filter[aria-pressed="true"],
  .aw-ui button.aw-flaghub-ctrl-filter[aria-pressed="true"]:hover:not(:disabled),
  button.aw-flaghub-preset[aria-pressed="true"],
  button.aw-flaghub-preset[aria-pressed="true"]:hover:not(:disabled),
  button.aw-flaghub-chip[aria-pressed="true"],
  button.aw-flaghub-chip[aria-pressed="true"]:hover:not(:disabled),
  button.aw-flaghub-keep[aria-pressed="true"],
  button.aw-flaghub-keep[aria-pressed="true"]:hover:not(:disabled),
  button.aw-flaghub-ctrl-filter[aria-pressed="true"],
  button.aw-flaghub-ctrl-filter[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-flaghub-chip-state {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-ui button.aw-flaghub-chip[aria-pressed="true"] .aw-flaghub-chip-state,
  button.aw-flaghub-chip[aria-pressed="true"] .aw-flaghub-chip-state {
    background: Highlight;
    color: HighlightText;
    border-color: HighlightText;
  }
  .aw-ui button.aw-flaghub-open:disabled,
  .aw-ui button.aw-flaghub-close:disabled,
  .aw-ui button.aw-flaghub-clear:disabled,
  .aw-ui button.aw-flaghub-keep:disabled,
  .aw-ui button.aw-flaghub-ctrl-filter:disabled,
  .aw-ui button.aw-flaghub-preset:disabled,
  .aw-ui button.aw-flaghub-chip:disabled,
  button.aw-flaghub-open:disabled,
  button.aw-flaghub-close:disabled,
  button.aw-flaghub-clear:disabled,
  button.aw-flaghub-keep:disabled,
  button.aw-flaghub-ctrl-filter:disabled,
  button.aw-flaghub-preset:disabled,
  button.aw-flaghub-chip:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-flaghub-open:focus-visible,
  .aw-ui button.aw-flaghub-close:focus-visible,
  .aw-ui button.aw-flaghub-clear:focus-visible,
  .aw-ui button.aw-flaghub-keep:focus-visible,
  .aw-ui button.aw-flaghub-ctrl-filter:focus-visible,
  .aw-ui button.aw-flaghub-preset:focus-visible,
  .aw-ui button.aw-flaghub-chip:focus-visible,
  .aw-ui a.aw-flaghub-wb:focus-visible,
  button.aw-flaghub-open:focus-visible,
  button.aw-flaghub-close:focus-visible,
  button.aw-flaghub-clear:focus-visible,
  button.aw-flaghub-keep:focus-visible,
  button.aw-flaghub-ctrl-filter:focus-visible,
  button.aw-flaghub-preset:focus-visible,
  button.aw-flaghub-chip:focus-visible,
  a.aw-flaghub-wb:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-panel.aw-p-flag-hub,
  .aw-panel.aw-p-flag-hub *,
  dialog.aw-flaghub-dialog,
  dialog.aw-flaghub-dialog * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
`,Nc=Mc,Pc=new WeakMap;function Fc(e){let t=Pc.get(e)??0;Pc.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(jc))return;let r=e.createElement(`style`);r.id=jc,r.textContent=Nc,n.appendChild(r)}function Ic(e){let t=Pc.get(e)??0;t<=1?(Pc.delete(e),e.getElementById(jc)?.remove()):Pc.set(e,t-1)}function Lc(e,t={}){let n=kc(t),r=n.visible,i=n.open??!1,a=n.keepHubFlag,o=gc(n.activeFlags),s=n.entries,c=n.presets,l=n.workbenches,u=n.controls,d=n.note,f=n.urlPreview,p=!1,m=!1,h=!1,g=!1,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=null,A=null,j=null,M=null,N=new Map,P=new Map,F=new Map,I=e.ownerDocument??document;function L(e,n,r){o=gc(e),f=``,G();let i={flags:o,keepHub:a,presetId:r,source:n,urlQuery:vc(o)};try{t.onApply?.(i)}catch{}try{I.dispatchEvent(new CustomEvent(nc,{detail:i}))}catch{}}function R(t){return!(!t?.isConnected||typeof t.focus!=`function`||e.hidden&&e.contains(t))}function z(){let e=_;if(_=null,!g){if(R(e))try{e.focus();return}catch{}if(R(x))try{x.focus()}catch{}}}function B(){try{t.exitPointerLock?t.exitPointerLock():I.pointerLockElement&&I.exitPointerLock?.()}catch{}try{t.releaseGameInput?.()}catch{}}function V(){if(S){if(i=!0,!(S.open||S.hasAttribute(`open`))){let e=I.activeElement;if(_=e&&typeof e.focus==`function`&&e!==I.body&&e!==I.documentElement?e:x,B(),typeof S.showModal==`function`)try{S.showModal()}catch{S.setAttribute(`open`,``)}else S.setAttribute(`open`,``)}x&&b(x,`aria-expanded`,`true`)}}function H(e=!0){i=!1;let t=!!(S&&(S.open||S.hasAttribute(`open`)));if(S&&t){if(typeof S.close==`function`&&S.open)try{S.close()}catch{S.removeAttribute(`open`)}else S.removeAttribute(`open`)}x&&b(x,`aria-expanded`,`false`),t&&e?z():e||(_=null)}function U(){if(D&&O&&M){D.textContent=``,O.textContent=``,M.textContent=``,k&&(k.textContent=``),N.clear(),P.clear(),F.clear();for(let e of c){let t=v(`button`,{type:`button`,class:`aw-flaghub-preset`,"data-flaghub-preset":e.id,"aria-pressed":`false`}),n=v(`span`,{class:`aw-flaghub-preset-name`},e.label),r=v(`span`,{class:`aw-flaghub-preset-desc`},e.summary);t.append(n,r),t.addEventListener(`click`,()=>{L(xc(o,e,{keepHubFlag:a,preserveUnknown:!0,catalog:s}),`preset`,e.id)}),N.set(e.id,t),D.appendChild(t)}for(let e of ic){let t=s.filter(t=>t.milestone===e.id);if(t.length===0)continue;let n=v(`section`,{class:`aw-flaghub-group`,"data-flaghub-milestone":e.id}),r=v(`div`,{class:`aw-flaghub-group-head`});r.append(v(`h3`,{class:`aw-flaghub-group-title`},e.label),v(`span`,{class:`aw-flaghub-group-summary`},e.summary));let i=v(`div`,{class:`aw-flaghub-chips`,role:`group`,"aria-label":e.label});for(let e of t){let t=v(`button`,{type:`button`,class:`aw-flaghub-chip`,"data-flaghub-flag":e.id,"aria-pressed":`false`}),n=v(`div`,{class:`aw-flaghub-chip-top`}),r=v(`span`,{class:`aw-flaghub-chip-name`},e.label),l=v(`span`,{class:`aw-flaghub-chip-state`},`Off`);n.append(r,l);let u=v(`span`,{class:`aw-flaghub-chip-desc`},e.description);t.append(n,u),t.addEventListener(`click`,()=>{let t=bc(o,e.id,{keepHubFlag:a,catalog:s});L(t,`toggle`,Sc(t,c))}),P.set(e.id,{btn:t,badge:l,entry:e}),i.appendChild(t)}n.append(r,i),O.appendChild(n)}for(let e of l){let t=pc(e.href);if(!t)continue;let n=v(`a`,{class:`aw-flaghub-wb`,"data-flaghub-wb":e.id,href:t,target:`_blank`,rel:`noopener noreferrer`}),r=v(`div`,{class:`aw-flaghub-wb-top`});r.append(v(`span`,{class:`aw-flaghub-wb-name`},e.label),v(`span`,{class:`aw-flaghub-wb-pkg`},`${e.pkg} \u2197`)),n.append(r,v(`span`,{class:`aw-flaghub-wb-desc`},e.summary)),M.appendChild(n)}if(k)for(let e of u){let t=v(`div`,{class:`aw-flaghub-ctrl`,role:`listitem`,"data-flaghub-control":e.id,"data-control-kind":e.flag?`flag`:`core`,"data-active":e.flag?`false`:`true`}),n=v(`div`,{class:`aw-flaghub-ctrl-top`}),r=v(`kbd`,{class:`aw-flaghub-kbd`},e.keys),i=v(`span`,{class:`aw-flaghub-ctrl-badge`},e.flag?`Flag: ${e.flag}`:`Core`);n.append(r,i);let a=v(`span`,{class:`aw-flaghub-ctrl-action`},e.action),o=v(`span`,{class:`aw-flaghub-ctrl-desc`},e.summary);t.append(n,a,o),F.set(e.id,{row:t,badge:i,entry:e}),k.appendChild(t)}}}function W(){if(m)return;m=!0,h||(h=!0,Fc(I));let t=`aw-flaghub-title`;x=v(`button`,{type:`button`,class:`aw-flaghub-open`,"data-flaghub-trigger":`true`,"aria-haspopup":`dialog`,"aria-expanded":`false`}),y(x,`Flags`),x.addEventListener(`click`,()=>{i?H():V()}),S=v(`dialog`,{class:`aw-flaghub-dialog`,"data-flaghub-dialog":`true`,"aria-labelledby":t});let n=v(`div`,{class:`aw-flaghub-head`}),r=v(`div`,{});r.appendChild(v(`h2`,{id:t,class:`aw-flaghub-title`},`Feature & Milestone Flags`)),C=v(`p`,{class:`aw-flaghub-sub`},`Pick a milestone showcase bundle or toggle flags individually. Selecting an option updates the active URL flags.`),r.appendChild(C);let o=v(`button`,{type:`button`,class:`aw-flaghub-close`,"data-flaghub-close":`true`,"aria-label":`Close Feature Flags explorer`});y(o,`Close`),o.addEventListener(`click`,()=>H()),n.append(r,o);let s=v(`div`,{class:`aw-flaghub-toolbar`});w=v(`div`,{class:`aw-flaghub-query`,"data-flaghub-query":`true`},`?flags=flag-hub`);let c=v(`div`,{class:`aw-flaghub-actions`});T=v(`button`,{type:`button`,class:`aw-flaghub-keep`,"data-flaghub-keep":`true`,"aria-pressed":a?`true`:`false`}),T.addEventListener(`click`,()=>{a=!a,G()});let l=v(`button`,{type:`button`,class:`aw-flaghub-clear`,"data-flaghub-clear":`true`});y(l,`Reset flags`),l.addEventListener(`click`,()=>{L(a?[ec]:[],`clear`,null)}),c.append(T,l),s.append(w,c),D=v(`div`,{class:`aw-flaghub-presets`,role:`group`,"aria-label":`Milestone preset bundles`}),O=v(`div`,{class:`aw-flaghub-milestones`});let u=v(`div`,{class:`aw-flaghub-controls-bar`});A=v(`span`,{class:`aw-flaghub-controls-summary`,"data-flaghub-controls-summary":`true`}),j=v(`button`,{type:`button`,class:`aw-flaghub-ctrl-filter`,"data-flaghub-ctrl-filter":`true`,"aria-pressed":`false`}),y(j,`Active hotkeys only`),j.addEventListener(`click`,()=>{p=!p,G()}),u.append(A,j),k=v(`div`,{class:`aw-flaghub-controls-grid`,"data-flaghub-controls":`true`,role:`list`,"aria-label":`Controls and active-flag hotkeys reference`}),M=v(`div`,{class:`aw-flaghub-workbenches`,role:`group`,"aria-label":`Interactive package workbenches`}),E=v(`div`,{class:`aw-flaghub-extra`,"data-flaghub-extra":`true`}),S.append(n,s,v(`div`,{class:`aw-flaghub-section-title`},`Showcase Bundles`),D,v(`div`,{class:`aw-flaghub-section-title`},`Flags by Milestone`),O,v(`div`,{class:`aw-flaghub-section-title`},`Controls & Active-Flag Hotkeys`),u,k,v(`div`,{class:`aw-flaghub-section-title`},`Interactive Workbenches (pnpm dev / pnpm wb)`),M,E),S.addEventListener(`close`,()=>{i=!1,x&&b(x,`aria-expanded`,`false`),!g&&_!==null&&z()}),S.addEventListener(`click`,e=>{e.target===S&&H()}),U(),e.append(x,S)}function G(){if(g)return;if(!r){e.hidden=!0,(i||S?.open||S?.hasAttribute(`open`))&&H();return}W(),e.hidden=!1;let t=new Set(o),n=o.filter(e=>e!==ec).length;if(x&&(y(x,n>0?`Flags (${n})`:`Flags`),b(x,`aria-expanded`,i?`true`:`false`)),C&&y(C,d||`Pick a milestone showcase bundle or toggle flags individually. Selecting an option updates the active URL flags.`),w){if(f)y(w,f);else{let e=vc(o);y(w,e?`?${e}`:`(no active ?flags)`)}}T&&(b(T,`aria-pressed`,a?`true`:`false`),y(T,a?`Keep Explorer: On`:`Keep Explorer: Off`));let s=Sc(o,c);for(let[e,t]of N)b(t,`aria-pressed`,s===e?`true`:`false`);let l=new Set;for(let[e,n]of P){l.add(e);let r=t.has(e);b(n.btn,`aria-pressed`,r?`true`:`false`),y(n.badge,r?`On`:`Off`)}let u=0,m=0,h=0;for(let e of F.values()){let n=e.entry.flag,r=n===void 0,i=r||t.has(n);r?u++:(m++,i&&h++),b(e.row,`data-active`,i?`true`:`false`),e.row.hidden=p&&!i,y(e.badge,r?`Core`:i?`Active · ${n}`:`Flag: ${n}`)}if(j&&(b(j,`aria-pressed`,p?`true`:`false`),y(j,p?`Active hotkeys only: On`:`Active hotkeys only`)),A&&y(A,`${u} bare-\`/\` core · ${h}/${m} active flag shortcuts`),E){let e=o.filter(e=>e!==`flag-hub`&&!l.has(e));e.length>0?(E.hidden=!1,y(E,`Custom URL flags preserved: ${e.join(`, `)}`)):(E.hidden=!0,y(E,``))}i?V():H()}function ee(e){if(g||!e||typeof e!=`object`||Array.isArray(e))return;let t=e,n=s,p=c,h=l,_=u,v=kc(e);r=v.visible,v.open!==void 0&&(i=v.open),(Object.hasOwn(t,`activeFlags`)&&t.activeFlags!==void 0||Object.hasOwn(t,`availableFlags`)&&t.availableFlags!==void 0)&&(o=v.activeFlags),(Object.hasOwn(t,`entries`)&&t.entries!==void 0||Object.hasOwn(t,`availableFlags`)&&t.availableFlags!==void 0)&&(s=v.entries),Object.hasOwn(t,`presets`)&&t.presets!==void 0&&(c=v.presets),Object.hasOwn(t,`workbenches`)&&t.workbenches!==void 0&&(l=v.workbenches),Object.hasOwn(t,`controls`)&&t.controls!==void 0&&(u=v.controls),Object.hasOwn(t,`note`)&&t.note!==void 0&&(d=v.note),Object.hasOwn(t,`urlPreview`)&&t.urlPreview!==void 0&&(f=v.urlPreview),Object.hasOwn(t,`keepHubFlag`)&&t.keepHubFlag!==void 0&&(a=v.keepHubFlag),m&&(s!==n||c!==p||l!==h||u!==_)&&U(),G()}function K(e){if(g||!e||typeof e!=`object`)return;let t=e;t.detail&&typeof t.detail==`object`&&!Array.isArray(t.detail)&&ee(t.detail)}try{I.addEventListener(tc,K)}catch{}r?G():e.hidden=!0;try{I.dispatchEvent(new CustomEvent(rc))}catch{}return{apply:ee,setOpen(e){g||(i=e,r&&G())},getFlags(){return[...o]},destroy(){if(!g){g=!0;try{I.removeEventListener(tc,K)}catch{}H(!1),e.hidden=!0,e.textContent=``,h&&(h=!1,Ic(I))}}}}var Rc={id:`flag-hub`,area:`bottom-left`,order:78,mount(e){e.el.hidden=!0;let t=Lc(e.el,{exitPointerLock:e.api.exitPointerLock,releaseGameInput:e.api.releaseGameInput});return{render(){},destroy(){t.destroy()}}}},zc=`arcward:flight-overdrive`,Bc=`arcward:flight-overdrive-ready`;function Vc(e){return e===0?0:e}function Hc(e,t,n,r){return Vc(typeof e!=`number`||!Number.isFinite(e)?r:Math.min(Math.max(e,t),n))}function Uc(e){return e===`flycycle`?`flycycle`:`ship`}function Wc(e){return e===1||e===2||e===3?e:0}function Gc(e){return e===`barrel-roll`||e===`split-s`||e===`thermal-slingshot`?e:`none`}function Kc(e){return e===`boost-gate`||e===`canyon-skim`||e===`thermal-slingshot`||e===`barrel-evade`||e===`split-s-turn`?e:null}function qc(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Jc(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=qc(t,`active`);if(typeof n!=`boolean`)return null;let r=Math.round(Hc(qc(t,`comboScore`),0,999999999,0)),i=Math.max(r,Math.round(Hc(qc(t,`bestScore`),0,999999999,0)));return{active:n,visible:qc(t,`visible`)!==!1,tier:Uc(qc(t,`tier`)),speedMps:Hc(qc(t,`speedMps`),0,1e5,0),machRatio:Hc(qc(t,`machRatio`),0,99.9,0),overdriveTier:Wc(qc(t,`overdriveTier`)),heat:Hc(qc(t,`heat`),0,1,0),energy:Hc(qc(t,`energy`),0,1,1),overheated:!!qc(t,`overheated`),ventProgress:Hc(qc(t,`ventProgress`),0,1,0),boostEffective:!!qc(t,`boostEffective`),shockPulse:Hc(qc(t,`shockPulse`),0,1,0),activeManeuver:Gc(qc(t,`activeManeuver`)),gLoad:Hc(qc(t,`gLoad`),0,25,1),evadeActive:!!qc(t,`evadeActive`),canyonSkimming:!!qc(t,`canyonSkimming`),comboMultiplier:Math.round(Hc(qc(t,`comboMultiplier`),1,8,1)),comboScore:r,bestScore:i,comboTimerFrac:Hc(qc(t,`comboTimerFrac`),0,1,0),lastComboEvent:Kc(qc(t,`lastComboEvent`)),reducedMotion:!!qc(t,`reducedMotion`)}}function Yc(e,t){let n=Hc(e,0,99.9,0),r=n.toFixed(2);return t===3?{text:`M ${r} · OVERDRIVE`,regime:`overdrive`}:n>=1?{text:`M ${r} · SUPERSONIC`,regime:`supersonic`}:n>=.85?{text:`M ${r} · TRANSONIC`,regime:`transonic`}:{text:`M ${r}`,regime:`subsonic`}}function Xc(e,t,n){let r=Hc(e,0,1e5,0),i=Hc(t,0,25,1);return`${n===`flycycle`?`FLYCYCLE`:`SHIP`} · ${Math.round(r)>=1e3?`${(r/1e3).toFixed(2)} km/s`:`${Math.round(r)} m/s`} · ${i.toFixed(1)} G`}function Zc(e,t,n){let r=Hc(e,0,1,0),i=Math.round(r*100);return t?{pct:i,label:`VENTING ${Math.round(Hc(n,0,1,0)*100)}%`,severity:`overheat`}:r>=.82?{pct:i,label:`${i}% CRITICAL`,severity:`hot`}:r>=.55?{pct:i,label:`${i}% WARM`,severity:`warm`}:{pct:i,label:`${i}% COOL`,severity:`cool`}}function Qc(e,t){let n=Hc(e,0,1,1),r=Math.round(n*100);return t?{pct:r,label:`${r}% BURN`,state:`burning`}:n<.2?{pct:r,label:`${r}% LOW`,state:`low`}:{pct:r,label:`${r}% READY`,state:`ready`}}function $c(e,t,n){switch(e){case`barrel-roll`:return t?`BARREL ROLL · EVADE`:`BARREL ROLL`;case`split-s`:return`SPLIT-S · HIGH-G`;case`thermal-slingshot`:return`THERMAL SLINGSHOT`;default:return n?`CANYON SKIM`:`STABLE`}}function el(e){switch(e){case`boost-gate`:return`Boost Gate`;case`canyon-skim`:return`Canyon Skim`;case`thermal-slingshot`:return`Thermal Slingshot`;case`barrel-evade`:return`Barrel Evade`;case`split-s-turn`:return`Split-S Turn`;default:return``}}function tl(e){let t=Math.round(Hc(e,0,999999999,0));return String(t).replace(/\B(?=(\d{3})+(?!\d))/g,`,`)}var nl=e({FLIGHT_OVERDRIVE_CSS:()=>rl,default:()=>sl}),rl=`
.aw-panel.aw-p-flight-overdrive {
  min-width: 16em;
  max-width: min(20.5em, calc(100vw - 24px));
  max-width: min(20.5em, calc(100dvw - 24px));
  padding: 0.56em 0.78em;
  border-radius: var(--aw-radius, 0.8em);
  background: rgb(10 14 22 / 0.90);
  background-color: rgb(10 14 22 / 0.90);
  color: #f3f7ff;
  border: 1px solid rgb(138 206 255 / 0.34);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.36);
  font-variant-numeric: tabular-nums;
}
@media (min-width: 641px) {
  .aw-panel.aw-p-flight-overdrive {
    position: fixed;
    left: 50%;
    bottom: 108px;
    transform: translateX(-50%);
    z-index: 12;
  }
}
.aw-panel.aw-p-flight-overdrive[data-overdrive="3"] {
  border-color: rgb(124 230 255 / 0.72);
}
.aw-panel.aw-p-flight-overdrive[data-overheated="true"] {
  border-color: rgb(255 158 158 / 0.78);
}
.aw-panel.aw-p-flight-overdrive[hidden],
html.aw-clean .aw-panel.aw-p-flight-overdrive,
body.aw-clean .aw-panel.aw-p-flight-overdrive,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-flight-overdrive,
.aw-ui.aw-clean .aw-panel.aw-p-flight-overdrive,
.aw-clean .aw-panel.aw-p-flight-overdrive {
  display: none;
}
.aw-p-flight-overdrive .aw-fo-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6em;
}
.aw-p-flight-overdrive .aw-fo-mach {
  font-size: 0.96em;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #f3f7ff;
  white-space: nowrap;
}
.aw-p-flight-overdrive .aw-fo-mach[data-regime="transonic"] {
  color: #7ce6ff;
}
.aw-p-flight-overdrive .aw-fo-mach[data-regime="supersonic"] {
  color: #7ef2b4;
}
.aw-p-flight-overdrive .aw-fo-mach[data-regime="overdrive"] {
  color: #ffd479;
}
.aw-p-flight-overdrive .aw-fo-speed {
  font-size: 0.76em;
  font-weight: 600;
  color: #c6d4e8;
  white-space: nowrap;
}
.aw-p-flight-overdrive .aw-fo-meters {
  display: flex;
  flex-direction: column;
  gap: 0.42em;
  margin-top: 0.48em;
}
.aw-p-flight-overdrive .aw-fo-meter-row {
  display: flex;
  flex-direction: column;
  gap: 0.18em;
}
.aw-p-flight-overdrive .aw-fo-meter-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5em;
  font-size: 0.74em;
}
.aw-p-flight-overdrive .aw-fo-label {
  color: #c6d4e8;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.aw-p-flight-overdrive .aw-fo-val {
  color: #f3f7ff;
  font-weight: 700;
}
.aw-p-flight-overdrive .aw-fo-val[data-tone="burning"],
.aw-p-flight-overdrive .aw-fo-val[data-tone="cool"] {
  color: #7ef2b4;
}
.aw-p-flight-overdrive .aw-fo-val[data-tone="warm"] {
  color: #ffd479;
}
.aw-p-flight-overdrive .aw-fo-val[data-tone="low"],
.aw-p-flight-overdrive .aw-fo-val[data-tone="hot"],
.aw-p-flight-overdrive .aw-fo-val[data-tone="overheat"] {
  color: #ff9e9e;
}
.aw-p-flight-overdrive .aw-fo-track {
  position: relative;
  height: 0.44em;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.16);
  border: 1px solid rgb(255 255 255 / 0.22);
  overflow: hidden;
}
.aw-p-flight-overdrive .aw-fo-fill {
  position: absolute;
  inset: 0;
  width: 100%;
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 0.08s linear;
  will-change: transform;
}
.aw-p-flight-overdrive .aw-fo-fill--energy {
  background: #7ce6ff;
}
.aw-p-flight-overdrive .aw-fo-fill--energy[data-state="burning"] {
  background: #7ef2b4;
}
.aw-p-flight-overdrive .aw-fo-fill--energy[data-state="low"] {
  background: #ff9e9e;
}
.aw-p-flight-overdrive .aw-fo-fill--heat {
  background: #7ce6ff;
}
.aw-p-flight-overdrive .aw-fo-fill--heat[data-severity="warm"] {
  background: #ffd479;
}
.aw-p-flight-overdrive .aw-fo-fill--heat[data-severity="hot"],
.aw-p-flight-overdrive .aw-fo-fill--heat[data-severity="overheat"] {
  background: #ff9e9e;
}
.aw-p-flight-overdrive .aw-fo-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55em;
  margin-top: 0.5em;
}
.aw-p-flight-overdrive .aw-fo-maneuver {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 0.18em 0.52em;
  border-radius: 999px;
  border: 1px solid rgb(138 206 255 / 0.34);
  background: #142033;
  color: #f3f7ff;
  white-space: nowrap;
}
.aw-p-flight-overdrive .aw-fo-maneuver[data-active="true"] {
  background: #7ce6ff;
  color: #081420;
  border-color: #7ce6ff;
}
.aw-p-flight-overdrive .aw-fo-combo-wrap {
  display: flex;
  align-items: center;
  gap: 0.42em;
}
.aw-p-flight-overdrive .aw-fo-combo-wrap[hidden] {
  display: none;
}
.aw-p-flight-overdrive .aw-fo-combo-mult {
  font-size: 0.8em;
  font-weight: 800;
  padding: 0.14em 0.48em;
  border-radius: 999px;
  background: #ffd479;
  color: #081420;
  white-space: nowrap;
}
.aw-p-flight-overdrive .aw-fo-combo-score {
  font-size: 0.78em;
  font-weight: 700;
  color: #f3f7ff;
  white-space: nowrap;
}
.aw-p-flight-overdrive .aw-fo-combo-bar {
  position: relative;
  height: 0.24em;
  margin-top: 0.34em;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.14);
  overflow: hidden;
}
.aw-p-flight-overdrive .aw-fo-combo-bar[hidden] {
  display: none;
}
.aw-p-flight-overdrive .aw-fo-combo-fill {
  position: absolute;
  inset: 0;
  width: 100%;
  background: #ffd479;
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 0.08s linear;
  will-change: transform;
}
.aw-p-flight-overdrive .aw-fo-sub {
  margin-top: 0.26em;
  font-size: 0.72em;
  color: #c6d4e8;
  display: flex;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-p-flight-overdrive .aw-fo-sub[hidden] {
  display: none;
}
.aw-p-flight-overdrive .aw-fo-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.aw-panel.aw-p-flight-overdrive[data-reduced-motion="true"] .aw-fo-fill,
.aw-panel.aw-p-flight-overdrive[data-reduced-motion="true"] .aw-fo-combo-fill {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-flight-overdrive .aw-fo-fill,
  .aw-p-flight-overdrive .aw-fo-combo-fill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-flight-overdrive {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    box-shadow: none;
  }
  .aw-p-flight-overdrive .aw-fo-mach,
  .aw-p-flight-overdrive .aw-fo-speed,
  .aw-p-flight-overdrive .aw-fo-label,
  .aw-p-flight-overdrive .aw-fo-val,
  .aw-p-flight-overdrive .aw-fo-combo-score,
  .aw-p-flight-overdrive .aw-fo-sub {
    color: CanvasText;
  }
  .aw-p-flight-overdrive .aw-fo-track,
  .aw-p-flight-overdrive .aw-fo-combo-bar {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-p-flight-overdrive .aw-fo-fill,
  .aw-p-flight-overdrive .aw-fo-combo-fill {
    forced-color-adjust: none;
    background: Highlight;
  }
  .aw-p-flight-overdrive .aw-fo-maneuver {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-p-flight-overdrive .aw-fo-maneuver[data-active="true"],
  .aw-p-flight-overdrive .aw-fo-combo-mult {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
`,il=new WeakMap;function al(e){if(!e.head||typeof e.createElement!=`function`)return null;let t=il.get(e);if(t)return t.refs+=1,t.style.isConnected||e.head.append(t.style),t.style;let n=e.createElement(`style`);return n.setAttribute(`data-aw-style`,`flight-overdrive`),n.textContent=rl,e.head.append(n),il.set(e,{style:n,refs:1}),n}function ol(e){let t=il.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),il.delete(e)))}var sl={id:`flight-overdrive`,area:`bottom-right`,order:2,mount({el:e}){let t=e.ownerDocument??document;e.hidden=!0;let n=!1,r=!1,i=!1,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=``,O=``,k=``,A=``,j=()=>{if(r||n)return;r=!0,al(t)?i=!0:a=v(`style`,{},rl),o=v(`span`,{class:`aw-fo-mach`,"data-regime":`subsonic`},`M 0.00`),s=v(`span`,{class:`aw-fo-speed`},`SHIP · 0 m/s · 1.0 G`);let y=v(`div`,{class:`aw-fo-head`},o,s);c=v(`span`,{class:`aw-fo-val`,"data-tone":`ready`},`100% READY`),u=v(`div`,{class:`aw-fo-fill aw-fo-fill--energy`,"data-state":`ready`}),l=v(`div`,{class:`aw-fo-track`,role:`meter`,"aria-label":`Boost capacitor`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`100`,"aria-valuetext":`100% READY`},u);let b=v(`div`,{class:`aw-fo-meter-row`},v(`div`,{class:`aw-fo-meter-meta`},v(`span`,{class:`aw-fo-label`},`Capacitor`),c),l);d=v(`span`,{class:`aw-fo-val`,"data-tone":`cool`},`0% COOL`),p=v(`div`,{class:`aw-fo-fill aw-fo-fill--heat`,"data-severity":`cool`}),f=v(`div`,{class:`aw-fo-track`,role:`meter`,"aria-label":`Thermal load`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`0`,"aria-valuetext":`0% COOL`},p);let D=v(`div`,{class:`aw-fo-meters`},b,v(`div`,{class:`aw-fo-meter-row`},v(`div`,{class:`aw-fo-meter-meta`},v(`span`,{class:`aw-fo-label`},`Thermal`),d),f));m=v(`span`,{class:`aw-fo-maneuver`,"data-active":`false`},`STABLE`),g=v(`span`,{class:`aw-fo-combo-mult`},`1x`),_=v(`span`,{class:`aw-fo-combo-score`},`0`),h=v(`div`,{class:`aw-fo-combo-wrap`,hidden:``},g,_);let O=v(`div`,{class:`aw-fo-foot`},m,h);S=v(`div`,{class:`aw-fo-combo-fill`}),x=v(`div`,{class:`aw-fo-combo-bar`,hidden:``},S),w=v(`span`,{},``),T=v(`span`,{},``),C=v(`div`,{class:`aw-fo-sub`,hidden:``},w,T),E=v(`div`,{class:`aw-fo-live`,"aria-live":`polite`,"aria-atomic":`true`}),e.setAttribute(`aria-label`,`Flight overdrive and maneuver telemetry`),a?e.append(a,y,D,O,x,C,E):e.append(y,D,O,x,C,E)},M=t=>{if(n)return;if(!t.active||!t.visible){e.hidden=!0;return}j(),e.hidden=!1,b(e,`data-overdrive`,String(t.overdriveTier)),b(e,`data-overheated`,String(t.overheated)),b(e,`data-reduced-motion`,String(t.reducedMotion));let r=Yc(t.machRatio,t.overdriveTier),i=Xc(t.speedMps,t.gLoad,t.tier),a=Qc(t.energy,t.boostEffective),v=Zc(t.heat,t.overheated,t.ventProgress),M=$c(t.activeManeuver,t.evadeActive,t.canyonSkimming),N=t.activeManeuver!==`none`||t.canyonSkimming;if(o&&(y(o,r.text),b(o,`data-regime`,r.regime)),s&&y(s,i),c&&(y(c,a.label),b(c,`data-tone`,a.state)),l&&(b(l,`aria-valuenow`,String(a.pct)),b(l,`aria-valuetext`,a.label)),u){b(u,`data-state`,a.state);let e=`scaleX(${Number(t.energy.toFixed(3))})`;e!==D&&(u.style.transform=e,D=e)}if(d&&(y(d,v.label),b(d,`data-tone`,v.severity)),f&&(b(f,`aria-valuenow`,String(v.pct)),b(f,`aria-valuetext`,v.label)),p){b(p,`data-severity`,v.severity);let e=`scaleX(${Number(t.heat.toFixed(3))})`;e!==O&&(p.style.transform=e,O=e)}m&&(y(m,M),b(m,`data-active`,String(N)));let P=t.comboMultiplier>1||t.comboScore>0||t.comboTimerFrac>0;if(h&&(h.hidden=!P),g&&y(g,`${t.comboMultiplier}x`),_&&y(_,tl(t.comboScore)),x&&(x.hidden=!(P&&t.comboTimerFrac>0)),S){let e=`scaleX(${Number(t.comboTimerFrac.toFixed(3))})`;e!==k&&(S.style.transform=e,k=e)}let F=el(t.lastComboEvent),I=t.bestScore>0;C&&(C.hidden=!(F.length>0||I)),w&&y(w,F),T&&y(T,I?`BEST ${tl(t.bestScore)}`:``);let L=`${t.overheated?`oh`:`ok`}:${r.regime}:${t.activeManeuver}:${t.comboMultiplier}`;if(E&&L!==A){A=L;let e=[];t.overheated?e.push(`Thermal overheat venting`):e.push(r.text),t.activeManeuver!==`none`&&e.push(M),t.comboMultiplier>1&&e.push(`Combo ${t.comboMultiplier}x`),y(E,e.join(`, `))}},N=e=>{if(n||!e||typeof e!=`object`)return;let t=Jc(e.detail);t&&M(t)};try{t.addEventListener(zc,N)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(Bc))}catch{}return{render(){},destroy(){if(!n){n=!0,r=!1,D=``,O=``,k=``,A=``;try{t.removeEventListener(zc,N)}catch{}i&&(i=!1,ol(t)),a?.remove(),e.replaceChildren(),e.removeAttribute(`data-overdrive`),e.removeAttribute(`data-overheated`),e.removeAttribute(`data-reduced-motion`),e.removeAttribute(`aria-label`),e.hidden=!0,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null}}}}},cl=`survival`,ll=`arcward:gear`,ul=`arcward:gear-ready`,dl=`arcward:gear-action`,fl=[`unlock-lens`,`select-lens`,`unlock-suit`,`equip-suit`,`deploy-beacon`,`activate-beacon`,`repair-station`,`repair-light-relay`],pl=[`standard`,`long-range`,`script-decoder`,`thermal-scanner`],ml=[`none`,`climbing-rig`,`pressurized-rim-suit`],hl=[{id:`standard`,label:`Standard Surveyor Eyepiece`,bonusSummary:`1.00x base range`,costSummary:`Included`},{id:`long-range`,label:`Telemetric Dish Lens`,bonusSummary:`2.25x range · 25 m decode`,costSummary:`1x Builder Alloy, 1x Resonator Shard`},{id:`script-decoder`,label:`Builder Epigraph Lens`,bonusSummary:`1.50x range · 180 m decode`,costSummary:`2x Resonator Shard, 1x Conduit Cell`},{id:`thermal-scanner`,label:`Convection Bolometer Lens`,bonusSummary:`1.75x range · 1200 m thermal`,costSummary:`1x Resonator Shard, 2x Conduit Cell`}],gl=[{tier:`none`,label:`Explore Field Jacket`,shortName:`Jacket`,bonusSummary:`Ambient pressure · 1.00x grip`,costSummary:`Included`},{tier:`climbing-rig`,label:`Rim Ascent Climbing Rig`,shortName:`Climb Rig`,bonusSummary:`+35% warmth · 1.35x grip`,costSummary:`1x Rope Coil, 1x Insulated Wrap`},{tier:`pressurized-rim-suit`,label:`Hermetic Rim Suit`,shortName:`Rim Suit`,bonusSummary:`Pressurized · +65% warmth · 1.50x grip`,costSummary:`2x Builder Alloy, 2x Conduit Cell, 1x Insulated Wrap`}],_l=new Set(pl),vl=new Set(ml);function yl(e,t,n,r){if(typeof e!=`number`||!Number.isFinite(e))return t;let i=Math.max(n,Math.min(r,e));return i===0?0:i}function bl(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function xl(e,t=96){if(typeof e!=`string`)return``;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}return n.trim()}function Sl(e){let t=[`standard`],n=new Set(t);if(Array.isArray(e))for(let r of e)typeof r==`string`&&_l.has(r)&&!n.has(r)&&(n.add(r),t.push(r));return t}function Cl(e){let t=[`none`],n=new Set(t);if(Array.isArray(e))for(let r of e)typeof r==`string`&&vl.has(r)&&!n.has(r)&&(n.add(r),t.push(r));return t}function wl(e){if(!Array.isArray(e))return[];let t=[],n=new Set;for(let r of e){if(t.length>=16)break;if(!r||typeof r!=`object`||Array.isArray(r))continue;let e=xl(bl(r,`id`),64);if(!e||n.has(e))continue;n.add(e);let i=xl(bl(r,`label`))||e,a=xl(bl(r,`ringKey`),64),o=yl(bl(r,`radiusM`),28,1,5e3),s=yl(bl(r,`deployedAtTimeS`),0,0,0xe8d4a51000),c=bl(r,`pos`);t.push({id:e,label:i,ringKey:a,pos:c&&typeof c==`object`&&!Array.isArray(c)?c:void 0,radiusM:o,deployedAtTimeS:s})}return t}function Tl(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{},n=bl(t,`active`)===!0,r=bl(t,`visible`),i=typeof r==`boolean`?r:void 0,a=Sl(bl(t,`unlockedLensIds`)),o=bl(t,`activeLens`),s=typeof o==`string`&&_l.has(o)?o:`standard`,c=a.includes(s)?s:`standard`,l=Cl(bl(t,`unlockedSuitTiers`)),u=bl(t,`equippedSuit`),d=typeof u==`string`&&vl.has(u)?u:`none`,f=l.includes(d)?d:`none`,p=bl(t,`pressurized`)===!0||f===`pressurized-rim-suit`,m=wl(bl(t,`beacons`)),h=xl(bl(t,`activeBeaconId`),64),g=h&&m.some(e=>e.id===h)?h:null,_=bl(t,`repairedLightMask`);return{active:n,visible:i,activeLens:c,unlockedLensIds:a,equippedSuit:f,unlockedSuitTiers:l,pressurized:p,climbGripFactor:yl(bl(t,`climbGripFactor`),1,.5,4),warmthProtection:yl(bl(t,`warmthProtection`),0,0,1),surveyRangeFactor:yl(bl(t,`surveyRangeFactor`),1,.5,8),scriptDecodeRangeM:yl(bl(t,`scriptDecodeRangeM`),0,0,5e3),thermalRevealRangeM:yl(bl(t,`thermalRevealRangeM`),0,0,1e4),activeBeaconId:g,beacons:m,repairedTransitCount:Math.trunc(yl(bl(t,`repairedTransitCount`),0,0,1e4)),repairedLightMask:typeof _==`number`&&Number.isFinite(_)?_>>>0:0,repairedLightCount:Math.trunc(yl(bl(t,`repairedLightCount`),0,0,32))}}function El(e,t){return typeof e!=`number`||!Number.isFinite(e)||typeof t!=`number`||!Number.isInteger(t)||t<0||t>=32?!1:(e>>>0>>>t&1)==1}function Dl(e,t=4){let n=Math.max(1,Math.min(32,Math.trunc(typeof t==`number`&&Number.isFinite(t)?t:4)));for(let t=0;t<n;t++)if(!El(e,t))return t;return-1}function Ol(e){if(!e||typeof e!=`object`||Array.isArray(e))return`Gear · Jacket`;let t=bl(e,`equippedSuit`),n=gl.find(e=>e.tier===t)?.shortName??`Gear`,r=bl(e,`beacons`),i=Array.isArray(r)?Math.min(r.length,16):0;return i>0?`Gear · ${n} · ${i}/16`:`Gear · ${n}`}var kl=e({GEAR_HUD_CSS:()=>jl,default:()=>Il,mountGearPanel:()=>Fl}),Al=`aw-gear-style`,jl=`
.aw-panel.aw-p-gear {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-gear[hidden],
html.aw-clean .aw-panel.aw-p-gear,
body.aw-clean .aw-panel.aw-p-gear,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-gear,
.aw-ui.aw-clean .aw-panel.aw-p-gear,
.aw-clean .aw-panel.aw-p-gear {
  display: none;
}
.aw-ui button.aw-gear-open,
button.aw-gear-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-gear-open:hover:not(:disabled),
button.aw-gear-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-gear-dialog {
  width: min(44rem, calc(100vw - 2rem));
  width: min(44rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #75b4de;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
dialog.aw-gear-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-gear-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-gear-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-gear-sub {
  margin: 0.25rem 0 0.7rem;
  font-size: 0.84em;
  color: #cbd7ea;
}
.aw-gear-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.42rem;
  margin-bottom: 0.75rem;
}
.aw-gear-stat {
  padding: 0.45rem 0.6rem;
  border-radius: 0.5em;
  border: 1px solid #354768;
  background: #131b2b;
}
.aw-gear-stat-k {
  display: block;
  font-size: 0.72em;
  color: #cbd7ea;
}
.aw-gear-stat-v {
  display: block;
  margin-top: 0.14rem;
  font-size: 0.88em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-gear-sec-title {
  margin: 0.75rem 0 0.4rem;
  font-size: 0.84em;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #bae6fd;
}
.aw-gear-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0.45rem;
}
.aw-gear-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.42rem;
  padding: 0.55rem 0.65rem;
  border-radius: 0.55em;
  border: 1px solid #3d5174;
  background: #131b2b;
}
.aw-gear-card-name {
  font-size: 0.88em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-gear-card-meta {
  font-size: 0.76em;
  color: #cbd7ea;
  line-height: 1.3;
}
.aw-ui button.aw-gear-close,
.aw-ui button.aw-gear-btn,
.aw-ui button.aw-gear-relay,
button.aw-gear-close,
button.aw-gear-btn,
button.aw-gear-relay {
  padding: 0.38em 0.68em;
  border-radius: 0.45em;
  border: 1px solid #7292c0;
  background: #1a2438;
  background-color: #1a2438;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-gear-btn[aria-pressed="true"],
.aw-ui button.aw-gear-relay[aria-pressed="true"],
button.aw-gear-btn[aria-pressed="true"],
button.aw-gear-relay[aria-pressed="true"] {
  border-color: #8ce3ff;
  background: #16425b;
  background-color: #16425b;
  color: #f8fcff;
}
.aw-ui button.aw-gear-btn:disabled,
.aw-ui button.aw-gear-relay:disabled,
button.aw-gear-btn:disabled,
button.aw-gear-relay:disabled {
  opacity: 0.62;
  cursor: default;
}
.aw-gear-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  margin-bottom: 0.45rem;
}
.aw-gear-beacons {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.aw-gear-beacon-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.42rem 0.6rem;
  border-radius: 0.48em;
  border: 1px solid #354768;
  background: #131b2b;
  font-size: 0.82em;
  color: #f4f7fc;
}
.aw-gear-relays {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.aw-ui button.aw-gear-open:focus-visible,
.aw-ui button.aw-gear-close:focus-visible,
.aw-ui button.aw-gear-btn:focus-visible,
.aw-ui button.aw-gear-relay:focus-visible,
button.aw-gear-open:focus-visible,
button.aw-gear-close:focus-visible,
button.aw-gear-btn:focus-visible,
button.aw-gear-relay:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
@media (forced-colors: active) {
  dialog.aw-gear-dialog {
    forced-color-adjust: auto;
    border: 2px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ui button.aw-gear-open,
  .aw-ui button.aw-gear-open:hover:not(:disabled),
  .aw-ui button.aw-gear-close,
  .aw-ui button.aw-gear-close:hover:not(:disabled),
  .aw-ui button.aw-gear-btn,
  .aw-ui button.aw-gear-btn:hover:not(:disabled),
  .aw-ui button.aw-gear-relay,
  .aw-ui button.aw-gear-relay:hover:not(:disabled),
  button.aw-gear-open,
  button.aw-gear-open:hover:not(:disabled),
  button.aw-gear-close,
  button.aw-gear-close:hover:not(:disabled),
  button.aw-gear-btn,
  button.aw-gear-btn:hover:not(:disabled),
  button.aw-gear-relay,
  button.aw-gear-relay:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 2px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ui button.aw-gear-btn:disabled,
  .aw-ui button.aw-gear-relay:disabled,
  button.aw-gear-btn:disabled,
  button.aw-gear-relay:disabled {
    forced-color-adjust: auto;
    border: 2px solid GrayText;
    background: ButtonFace;
    color: GrayText;
  }
  .aw-ui button.aw-gear-btn[aria-pressed="true"],
  .aw-ui button.aw-gear-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-gear-relay[aria-pressed="true"],
  .aw-ui button.aw-gear-relay[aria-pressed="true"]:hover:not(:disabled),
  button.aw-gear-btn[aria-pressed="true"],
  button.aw-gear-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-gear-relay[aria-pressed="true"],
  button.aw-gear-relay[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-ui button.aw-gear-open:focus-visible,
  .aw-ui button.aw-gear-close:focus-visible,
  .aw-ui button.aw-gear-btn:focus-visible,
  .aw-ui button.aw-gear-relay:focus-visible,
  button.aw-gear-open:focus-visible,
  button.aw-gear-close:focus-visible,
  button.aw-gear-btn:focus-visible,
  button.aw-gear-relay:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-gear-dialog {
  max-height: calc(100dvh - 8.5rem);
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty)), body:has(.aw-toast.aw-show)) dialog.aw-gear-dialog {
  max-height: calc(100dvh - 11.5rem);
}
@media (prefers-reduced-motion: reduce) {
  .aw-panel.aw-p-gear,
  .aw-panel.aw-p-gear *,
  dialog.aw-gear-dialog,
  dialog.aw-gear-dialog * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
`,Ml=new WeakMap;function Nl(e){let t=Ml.get(e)??0;Ml.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(Al))return;let r=e.createElement(`style`);r.id=Al,r.textContent=jl,n.appendChild(r)}function Pl(e){let t=Ml.get(e)??0;t<=1?(Ml.delete(e),e.getElementById(Al)?.remove()):Ml.set(e,t-1)}function Fl(e,t={}){let n=e.ownerDocument??document,r=Tl(t.initial),i=r.visible??!1,a=!1,o=!1,s=!1,c=``,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=new Map,w=new Map,T=[];function E(e){if(!s){try{t.onAction?.(e)}catch{}try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(dl,{detail:e}))}catch{}}}function D(t){return!(!t?.isConnected||typeof t.focus!=`function`||e.hidden&&e.contains(t))}function O(){let e=l;if(l=null,!s){if(D(e))try{e.focus();return}catch{}if(D(u))try{u.focus()}catch{}}}function k(){try{t.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&n.exitPointerLock?.()}catch{}try{t.releaseGameInput?.()}catch{}}function A(){if(!s&&d){if(i=!0,!(d.open||d.hasAttribute(`open`))){let e=n.activeElement;if(l=e&&typeof e.focus==`function`&&e!==n.body&&e!==n.documentElement?e:u,k(),typeof d.showModal==`function`)try{d.showModal()}catch{d.setAttribute(`open`,``)}else d.setAttribute(`open`,``)}u&&b(u,`aria-expanded`,`true`)}}function j(e=!0){i=!1;let t=!!(d&&(d.open||d.hasAttribute(`open`)));if(d&&t){if(typeof d.close==`function`&&d.open)try{d.close()}catch{d.removeAttribute(`open`)}else d.removeAttribute(`open`)}u&&b(u,`aria-expanded`,`false`),t&&e?O():e||(l=null)}function M(){if(a)return;a=!0,o||(o=!0,Nl(n));let t=`aw-gear-title`;u=v(`button`,{type:`button`,class:`aw-gear-open`,"data-gear-trigger":`true`,"aria-haspopup":`dialog`,"aria-expanded":`false`}),y(u,`Gear`),u.addEventListener(`click`,()=>{s||(i?j():A())}),d=v(`dialog`,{class:`aw-gear-dialog`,"data-gear-dialog":`true`,"aria-labelledby":t});let r=v(`div`,{class:`aw-gear-head`}),c=v(`div`,{});c.appendChild(v(`h2`,{id:t,class:`aw-gear-title`},`Expedition Gear & Relays`)),c.appendChild(v(`p`,{class:`aw-gear-sub`},`Unlock and equip survey lenses, hermetic rim suits, shelter beacons, and relay repairs.`));let D=v(`button`,{type:`button`,class:`aw-gear-close`,"data-gear-close":`true`,"aria-label":`Close Expedition Gear panel`});y(D,`Close`),D.addEventListener(`click`,()=>{s||j()}),r.append(c,D);let k=v(`div`,{class:`aw-gear-stats`}),M=v(`div`,{class:`aw-gear-stat`});f=v(`span`,{class:`aw-gear-stat-v`},`Standard`),M.append(v(`span`,{class:`aw-gear-stat-k`},`Active Lens`),f);let N=v(`div`,{class:`aw-gear-stat`});p=v(`span`,{class:`aw-gear-stat-v`},`Jacket`),N.append(v(`span`,{class:`aw-gear-stat-k`},`Suit & Warmth`),p);let P=v(`div`,{class:`aw-gear-stat`});m=v(`span`,{class:`aw-gear-stat-v`},`1.00x`),P.append(v(`span`,{class:`aw-gear-stat-k`},`Optics & Scan`),m);let F=v(`div`,{class:`aw-gear-stat`});h=v(`span`,{class:`aw-gear-stat-v`},`0 relays`),F.append(v(`span`,{class:`aw-gear-stat-k`},`Repairs Online`),h),k.append(M,N,P,F);let I=v(`div`,{class:`aw-gear-grid`,role:`group`,"aria-label":`Survey Lenses`});for(let e of hl){let t=v(`div`,{class:`aw-gear-card`,"data-gear-lens-card":e.id}),n=v(`div`,{});n.append(v(`div`,{class:`aw-gear-card-name`},e.label),v(`div`,{class:`aw-gear-card-meta`},`${e.bonusSummary} · ${e.costSummary}`));let r=v(`button`,{type:`button`,class:`aw-gear-btn`,"data-gear-lens":e.id,"aria-pressed":`false`});r.addEventListener(`click`,()=>{s||E({action:C.get(e.id)?.unlocked?`select-lens`:`unlock-lens`,lensId:e.id})}),C.set(e.id,{btn:r,unlocked:e.id===`standard`}),t.append(n,r),I.appendChild(t)}let L=v(`div`,{class:`aw-gear-grid`,role:`group`,"aria-label":`Suit Progression`});for(let e of gl){let t=v(`div`,{class:`aw-gear-card`,"data-gear-suit-card":e.tier}),n=v(`div`,{});n.append(v(`div`,{class:`aw-gear-card-name`},e.label),v(`div`,{class:`aw-gear-card-meta`},`${e.bonusSummary} · ${e.costSummary}`));let r=v(`button`,{type:`button`,class:`aw-gear-btn`,"data-gear-suit":e.tier,"aria-pressed":`false`});r.addEventListener(`click`,()=>{s||E({action:w.get(e.tier)?.unlocked?`equip-suit`:`unlock-suit`,suitTier:e.tier})}),w.set(e.tier,{btn:r,unlocked:e.tier===`none`}),t.append(n,r),L.appendChild(t)}let R=v(`div`,{class:`aw-gear-row`});_=v(`span`,{class:`aw-gear-card-meta`,"data-gear-beacon-count":`true`},`0 / 16 deployed`),g=v(`button`,{type:`button`,class:`aw-gear-btn`,"data-gear-deploy-beacon":`true`}),y(g,`Deploy Shelter Beacon`),g.addEventListener(`click`,()=>{s||E({action:`deploy-beacon`})}),R.append(_,g),x=v(`div`,{class:`aw-gear-beacons`,"data-gear-beacons":`true`}),S=v(`div`,{class:`aw-gear-relays`,role:`group`,"aria-label":`Artificial Light Relays`});for(let e=0;e<4;e++){let t=v(`button`,{type:`button`,class:`aw-gear-relay`,"data-gear-relay":String(e),"aria-pressed":`false`});y(t,`Repair Relay #${e+1}`),t.addEventListener(`click`,()=>{s||E({action:`repair-light-relay`,lightRelayIndex:e})}),T.push(t),S.appendChild(t)}d.append(r,k,v(`div`,{class:`aw-gear-sec-title`},`Survey Lenses`),I,v(`div`,{class:`aw-gear-sec-title`},`Rim Suits`),L,v(`div`,{class:`aw-gear-sec-title`},`Shelter Respawn Beacons`),R,x,v(`div`,{class:`aw-gear-sec-title`},`Artificial Light Relays`),S),d.addEventListener(`close`,()=>{i=!1,u&&b(u,`aria-expanded`,`false`),!s&&l!==null&&O()}),d.addEventListener(`click`,e=>{e.target===d&&j()}),e.append(u,d)}function N(){if(s)return;if(!r.active){e.hidden=!0,(i||d?.open||d?.hasAttribute(`open`))&&j();return}M(),e.hidden=!1,u&&(y(u,Ol(r)),b(u,`aria-expanded`,i?`true`:`false`));let t=hl.find(e=>e.id===r.activeLens),n=gl.find(e=>e.tier===r.equippedSuit);if(f&&y(f,t?.label??r.activeLens),p){let e=Math.round(r.warmthProtection*100);y(p,`${n?.shortName??r.equippedSuit} (${r.pressurized?`Sealed`:`${e}% warmth`})`)}m&&y(m,`${r.surveyRangeFactor.toFixed(2)}x · D ${r.scriptDecodeRangeM}m · T ${r.thermalRevealRangeM}m`),h&&y(h,`${r.repairedTransitCount} transit · ${r.repairedLightCount} lights`);for(let e of hl){let t=C.get(e.id);if(!t)continue;let n=r.unlockedLensIds.includes(e.id),i=r.activeLens===e.id;t.unlocked=n,b(t.btn,`aria-pressed`,i?`true`:`false`),y(t.btn,n?i?`Equipped`:`Equip Lens`:`Craft Lens`)}for(let e of gl){let t=w.get(e.tier);if(!t)continue;let n=r.unlockedSuitTiers.includes(e.tier),i=r.equippedSuit===e.tier;t.unlocked=n,b(t.btn,`aria-pressed`,i?`true`:`false`),y(t.btn,n?i?`Equipped`:`Equip Suit`:`Craft Suit`)}_&&y(_,`${r.beacons.length} / 16 deployed`),g&&(g.disabled=r.beacons.length>=16);let a=r.beacons.length===0?`empty`:`${r.activeBeaconId??``}|${r.beacons.map(e=>`${e.id}\0${e.label}\0${Math.round(e.radiusM)}`).join(``)}`;if(x&&a!==c){if(c=a,x.textContent=``,r.beacons.length===0)x.appendChild(v(`div`,{class:`aw-gear-card-meta`},`No shelter respawn beacons deployed yet.`));else for(let e of r.beacons){let t=r.activeBeaconId===e.id,n=v(`div`,{class:`aw-gear-beacon-item`,"data-gear-beacon-id":e.id});n.appendChild(v(`span`,{},`${e.label} (${Math.round(e.radiusM)} m shelter)`));let i=v(`button`,{type:`button`,class:`aw-gear-btn`,"data-gear-activate-beacon":e.id,"aria-pressed":t?`true`:`false`});y(i,t?`Respawn Active`:`Set Respawn`),i.addEventListener(`click`,()=>{s||E({action:`activate-beacon`,beaconId:e.id})}),n.appendChild(i),x.appendChild(n)}}for(let e=0;e<T.length;e++){let t=T[e];if(!t)continue;let n=El(r.repairedLightMask,e);b(t,`aria-pressed`,n?`true`:`false`),t.disabled=n,y(t,n?`Relay #${e+1}: Lit`:`Repair Relay #${e+1}`)}i?A():j()}function P(e){s||(r=Tl(e),r.visible!==void 0&&(i=r.visible),N())}function F(e){if(s||!e||typeof e!=`object`)return;let t=e;t.detail&&typeof t.detail==`object`&&!Array.isArray(t.detail)&&P(t.detail)}try{n.addEventListener(ll,F)}catch{}r.active?N():e.hidden=!0;try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(ul))}catch{}return{apply:P,setOpen(e){s||(i=e,r.active&&N())},getState(){return r},destroy(){if(!s){s=!0,a=!1,i=!1,c=``;try{n.removeEventListener(ll,F)}catch{}j(!1),e.hidden=!0,e.textContent=``,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C.clear(),w.clear(),T.length=0,o&&(o=!1,Pl(n))}}}}var Il={id:`gear`,area:`bottom-left`,order:75,mount(e){e.el.hidden=!0;let t=Fl(e.el,{exitPointerLock:e.api.exitPointerLock,releaseGameInput:e.api.releaseGameInput});return{render(){},destroy(){t.destroy()}}}},Ll=`help`,Rl=`aw-help-style`,zl=`arcward:open-help`,Bl=Object.freeze({}),Vl=`https://github.com/PaulKinlan/ring-world/commit/`,Hl=/^\/PaulKinlan\/ring-world\/commit\/[0-9a-f]{7,40}$/i,Ul=/^[0-9a-f]{7,40}$/i,Wl=12,Gl=64;function Kl(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n]??``)}return t}function ql(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Jl(e,t){return typeof e==`string`?Kl(e).trim().slice(0,t):``}var Yl=Object.freeze([{id:`movement`,title:`Walk, Run & Jump`,items:[{keys:[`W`,`A`,`S`,`D`],label:`Move`,detail:`Arrow keys also move; drag or click canvas to look`},{keys:[`Shift`],label:`Sprint / Run`,detail:`Hold while walking for a faster stride (touch Sprint on phone)`},{keys:[`Space`],label:`Jump`,detail:`Crisp variable-height jump with coyote time & input buffer`}]},{id:`flight`,title:`Fly & Autopilot`,items:[{keys:[`F`],label:`Walk / Fly`,detail:`Switch between ground walking and free flight`},{keys:[`Wheel`,`Q`,`E`],label:`Fly Speed`,detail:`Scale flight speed from gentle glide to orbital cruise`},{keys:[`Space`,`C`],label:`Ascend / Descend`,detail:`Climb or dive vertically while flying`},{keys:[`Autopilot`],label:`Autopilot Modes`,detail:`Open Cruise, Tour, Terrain-Follow & Orbital Climb in the Fly bar`}]},{id:`craft`,title:`Flying Craft`,items:[{keys:[`Craft`],label:`Spawn & Mount`,detail:`Click Craft beside Walk | Fly for Personal Ship & Flycycle`},{keys:[`1`,`2`,`3`],label:`Craft Tiers`,detail:`Switch hover, aero-glider & orbital ship tiers when active`}]},{id:`tools`,title:`Dig, Draw & Build`,items:[{keys:[`Dig`],label:`Excavate Terrain`,detail:`Open Dig in the top-right dock to carve caves & strata`},{keys:[`Draw`,`X`],label:`World Markings`,detail:`Open the Stamp & Stencil Kit to paint mineral rock motifs`},{keys:[`Build`],label:`Modular Shelters`,detail:`Snap walls, roofs, hearths & beacons on solid land strips`}]},{id:`sharing`,title:`Share & Live Location`,items:[{keys:[`Share`],label:`Screenshot & Share`,detail:`Capture a PNG screenshot and share natively or copy link`},{keys:[`Live /w/`],label:`Share Live Location`,detail:`Create a /w/ join link so friends spawn right beside you`},{keys:[`B`],label:`Saved Vistas`,detail:`Bookmark favorite viewpoints and jump back across rings`}]},{id:`shortcuts`,title:`Shortcuts & View`,items:[{keys:[`?`],label:`Help & Controls`,detail:`Toggle this guide anytime`},{keys:[`M`,`R`],label:`World Picker`,detail:`Switch rings, O’Neill habitats & world presets`},{keys:[`T`],label:`Time of Day`,detail:`Scrub sunlight, dawn, dusk & shadow-square eclipses`},{keys:[`H`],label:`Clean View`,detail:`Hide all HUD overlays for clean screenshots`},{keys:["`"],label:`Perf HUD`,detail:`Toggle live frame-time & draw telemetry`},{keys:[`Esc`],label:`Close Dialog`,detail:`Dismiss the topmost open dialog`}]}]);function Xl(e){if(typeof e!=`string`)return``;let t=e.trim().replace(/-dirty$/i,``);return Ul.test(t)?t.toLowerCase():``}function Zl(e,t){if(typeof e==`string`){let t=e.trim();if(t.length>0&&Kl(t)===t)try{let e=new URL(t);if(e.protocol===`https:`&&e.hostname===`github.com`&&e.username===``&&e.password===``&&e.port===``&&e.search===``&&e.hash===``&&Hl.test(e.pathname))return e.href}catch{}}return t?`${Vl}${t}`:``}function Ql(e){if(typeof e==`string`){let t=e.trim();if(t.startsWith(`/`)&&!t.startsWith(`//`)&&!t.includes(`\\`)&&!/\s/.test(t)&&Kl(t)===t)return t}return`/health`}function $l(e,t){let n=e&&typeof e==`object`&&!Array.isArray(e)?e:null,r=t?.documentElement?.dataset,i=Xl(n?ql(n,`commit`):void 0)||Xl(r?.awBuildCommit),a=Jl(n?ql(n,`shortCommit`):void 0,Wl)||Jl(r?.awBuildShort,Wl);return{commit:i,shortCommit:i?i.slice(0,7):a||`dev`,commitUrl:Zl((n?ql(n,`commitUrl`):void 0)??r?.awBuildCommitUrl,i),healthUrl:Ql((n?ql(n,`healthUrl`):void 0)??r?.awBuildHealthUrl),builtAt:Jl(n?ql(n,`builtAt`):void 0,Gl)||Jl(r?.awBuildTime,Gl)}}function eu(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=Xl(ql(t,`commit`)??ql(t,`sha`));return n?{commit:n,shortCommit:Jl(ql(t,`shortCommit`),Wl)||n.slice(0,7),commitUrl:Zl(ql(t,`commitUrl`),n),builtAt:Jl(ql(t,`builtAt`),Gl)}:null}function tu(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||typeof e.querySelector==`function`&&(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null))return!0}catch{return!1}return!1}function nu(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=typeof t.type==`string`?t.type.toLowerCase():`text`;return e!==`button`&&e!==`checkbox`&&e!==`radio`&&e!==`range`}if(typeof t.getAttribute==`function`){let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`)return!0}return!1}function ru(e,t,n=null){if(!e||!t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||!(e.key===`?`||e.code===`Slash`&&e.shiftKey)||nu(e.target)||nu(t.activeElement)||tu(t))return!1;if(typeof t.querySelectorAll==`function`)try{let e=t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`);for(let t=0;t<e.length;t++)if(e[t]!==n)return!1}catch{}return!0}function iu(e,t,n,r=t??Bl){if(!e||!t||!n?.open||r===Bl||r!==t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||tu(t))return!1;if(typeof t.querySelectorAll==`function`)try{let e=Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`));if(e.length>0&&e[e.length-1]!==n)return!1}catch{return!1}return!0}var au=e({HELP_CSS:()=>ou,default:()=>uu}),ou=`
.aw-panel.aw-p-help {
  padding: 0;
  border-radius: 999px;
}
.aw-panel.aw-p-help[hidden],
html.aw-clean .aw-panel.aw-p-help,
body.aw-clean .aw-panel.aw-p-help,
.aw-clean .aw-panel.aw-p-help,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-help,
html.aw-clean dialog.aw-help-dialog,
body.aw-clean dialog.aw-help-dialog,
.aw-clean dialog.aw-help-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-help-dialog {
  display: none;
}
.aw-ui button.aw-help-trigger,
button.aw-help-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4em;
  min-width: 32px;
  min-height: 32px;
  padding: 0.34em 0.78em;
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  border-radius: 999px;
  background: #141b2a;
  color: #f4f7fc;
  font: 600 0.88em/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer;
}
.aw-ui button.aw-help-trigger:hover:not(:disabled),
button.aw-help-trigger:hover:not(:disabled) {
  background: #1e2940;
  border-color: var(--aw-accent, #ffc872);
}
.aw-ui button.aw-help-trigger:focus-visible,
button.aw-help-trigger:focus-visible,
.aw-ui button.aw-help-close:focus-visible,
button.aw-help-close:focus-visible,
.aw-help-footer a:focus-visible {
  outline: 2px solid var(--aw-accent, #ffc872);
  outline-offset: 2px;
}
.aw-help-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.35em;
  height: 1.35em;
  border-radius: 50%;
  background: #25334d;
  color: #f8fafc;
  font-weight: 700;
  font-size: 0.92em;
}
dialog.aw-help-dialog {
  box-sizing: border-box;
  pointer-events: auto;
  width: min(44em, calc(100dvw - 24px));
  max-height: calc(100dvh - 36px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1.05em 1.2em;
  border-radius: var(--aw-radius, 12px);
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  background: #0c121e;
  color: #f3f6fb;
  box-shadow: 0 20px 52px rgb(0 0 0 / 0.72);
}
dialog.aw-help-dialog::backdrop {
  background: rgb(4 7 14 / 0.66);
}
/* dialog.aw-help-dialog opens via showModal() in the top layer with max-height: calc(100dvh - 36px),
   so it must not shrink by 196-328px for underlying canvas-layer toasts, captions, or banner pills
   (which would crush the Help modal to ~62px tall on 844x390 landscape phones). */
.aw-help-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75em;
  margin-bottom: 0.75em;
}
.aw-help-head > div {
  min-width: 0;
}
.aw-help-title {
  margin: 0;
  font-size: 1.12em;
  font-weight: 700;
  color: #f8fafc;
}
.aw-help-sub {
  margin: 0.18em 0 0;
  font-size: 0.84em;
  color: #cbd5e1;
}
.aw-ui button.aw-help-close,
button.aw-help-close {
  flex-shrink: 0;
  white-space: nowrap;
  min-width: 32px;
  min-height: 32px;
  padding: 0.28em 0.72em;
  border-radius: var(--aw-control-radius, 7px);
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  background: #182235;
  color: #f8fafc;
  font: 600 0.84em/1.2 inherit;
  cursor: pointer;
}
.aw-ui button.aw-help-close:hover:not(:disabled),
button.aw-help-close:hover:not(:disabled) {
  background: #22304a;
  border-color: var(--aw-accent, #ffc872);
}
.aw-help-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(17.5em, 100%), 1fr));
  gap: 0.7em;
}
.aw-help-section {
  padding: 0.68em 0.78em;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: #121a2a;
}
.aw-help-section-title {
  margin: 0 0 0.45em;
  font-size: 0.8em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #93c5fd;
}
.aw-help-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.42em;
}
.aw-help-row {
  display: flex;
  flex-direction: column;
  gap: 0.14em;
}
.aw-help-row-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35em;
}
.aw-help-kbd {
  display: inline-block;
  padding: 0.08em 0.42em;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: #1e293b;
  color: #f8fafc;
  font: 600 0.78em/1.25 ui-monospace, SFMono-Regular, Menlo, monospace;
}
.aw-help-label {
  font-size: 0.86em;
  font-weight: 600;
  color: #f8fafc;
}
.aw-help-detail {
  font-size: 0.78em;
  color: #cbd5e1;
  line-height: 1.35;
}
.aw-help-footer {
  margin-top: 0.85em;
  padding-top: 0.65em;
  border-top: 1px solid rgba(148, 163, 184, 0.24);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em 1em;
  font-size: 0.82em;
  color: #cbd5e1;
}
.aw-help-build-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4em;
}
.aw-help-commit-link,
.aw-help-health-link {
  color: #7dd3fc;
  text-decoration: underline;
  text-underline-offset: 2px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.aw-help-commit-link:hover,
.aw-help-health-link:hover {
  color: #bae6fd;
}
@media (prefers-reduced-motion: reduce) {
  .aw-help-trigger,
  .aw-help-close {
    transition: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-help-dialog,
  .aw-help-section,
  .aw-help-kbd {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-help-title,
  .aw-help-sub,
  .aw-help-section-title,
  .aw-help-label,
  .aw-help-detail,
  .aw-help-footer,
  .aw-help-glyph {
    color: CanvasText;
  }
  .aw-ui button.aw-help-trigger,
  button.aw-help-trigger,
  .aw-ui button.aw-help-close,
  button.aw-help-close {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-help-trigger:hover:not(:disabled),
  button.aw-help-trigger:hover:not(:disabled),
  .aw-ui button.aw-help-close:hover:not(:disabled),
  button.aw-help-close:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ui button.aw-help-trigger:disabled,
  button.aw-help-trigger:disabled,
  .aw-ui button.aw-help-close:disabled,
  button.aw-help-close:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-help-trigger:focus-visible,
  button.aw-help-trigger:focus-visible,
  .aw-ui button.aw-help-close:focus-visible,
  button.aw-help-close:focus-visible,
  .aw-help-footer a:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-help-commit-link,
  .aw-help-commit-link:hover,
  .aw-help-health-link,
  .aw-help-health-link:hover {
    color: LinkText;
  }
}
`,su=new WeakMap;function cu(e){let t=su.get(e);if(t)return t.refs+=1,()=>lu(e);let n=e.createElement(`style`);return n.id=Rl,n.textContent=ou,(e.head??e.documentElement)?.appendChild(n),su.set(e,{node:n,refs:1}),()=>lu(e)}function lu(e){let t=su.get(e);if(t&&(--t.refs,t.refs<=0)){su.delete(e);try{t.node.remove()}catch{}}}var uu={id:Ll,area:`top-right`,order:1,mount({api:e,el:t}){let n=t.ownerDocument,r=n.defaultView,i=n,a=!1,o=cu(n),s=null,c=!1,l=$l(e.buildInfo,n),u=S(`aw-help-title`),d=v(`button`,{type:`button`,class:`aw-help-trigger`,"aria-label":`Help & Controls`,"aria-keyshortcuts":`?`,"aria-haspopup":`dialog`,"aria-expanded":`false`,title:`Help & Controls (?)`},v(`span`,{class:`aw-help-glyph`,"aria-hidden":`true`},`?`),v(`span`,{},`Help`)),f=v(`button`,{type:`button`,class:`aw-help-close`,"aria-label":`Close Help & Controls`},`Close`),p=v(`div`,{class:`aw-help-grid`},...Yl.map(e=>v(`section`,{class:`aw-help-section`,"data-help-section":e.id},v(`h3`,{class:`aw-help-section-title`},e.title),v(`ul`,{class:`aw-help-list`},...e.items.map(e=>v(`li`,{class:`aw-help-row`},v(`div`,{class:`aw-help-row-top`},...e.keys.map(e=>v(`kbd`,{class:`aw-help-kbd`},e)),v(`span`,{class:`aw-help-label`},e.label)),v(`div`,{class:`aw-help-detail`},e.detail))))))),m=v(`span`,{},`Running build:`),h=v(`span`,{"data-help-build-slot":`1`}),g=v(`a`,{class:`aw-help-health-link`,href:l.healthUrl,target:`_blank`,rel:`noopener noreferrer`},`/health`),_=e=>{for(;h.firstChild;)h.firstChild.remove();if(e.commit&&e.commitUrl){let t=v(`a`,{class:`aw-help-commit-link`,href:e.commitUrl,target:`_blank`,rel:`noopener noreferrer`,title:`Commit ${e.commit}`,"data-help-commit":e.commit},e.shortCommit);h.append(t)}else y(h,e.shortCommit);b(g,`href`,e.healthUrl)};_(l);let x=v(`footer`,{class:`aw-help-footer`},v(`div`,{class:`aw-help-build-group`},m,h),g),C=v(`dialog`,{class:`aw-help-dialog`,"aria-labelledby":u,hidden:!0},v(`div`,{class:`aw-help-head`},v(`div`,{},v(`h2`,{id:u,class:`aw-help-title`},`Help & Controls`),v(`p`,{class:`aw-help-sub`},`Explore, fly, build, and share anywhere along the Ringworld.`)),f),p,x),w=()=>{a||l.commit||c||typeof fetch==`function`&&r?.location?.protocol?.startsWith(`http`)&&(c=!0,s?.abort(),s=typeof AbortController==`function`?new AbortController:null,fetch(l.healthUrl,{cache:`no-store`,...s?{signal:s.signal}:{}}).then(e=>e.ok?e.json():null).then(e=>{if(a)return;let t=eu(e);t?.commit&&(l={...l,commit:t.commit,shortCommit:t.shortCommit??t.commit.slice(0,7),commitUrl:t.commitUrl??l.commitUrl,builtAt:t.builtAt??l.builtAt},_(l))}).catch(()=>{}))},T=e=>{b(d,`aria-expanded`,e?`true`:`false`)},E=()=>{if(!(a||C.open)){if(!l.commit){let t=$l(e.buildInfo,n);t.commit&&(l=t,_(l))}e.exitPointerLock?.(),e.releaseGameInput?.(),C.hidden=!1;try{typeof C.showModal==`function`?C.showModal():C.setAttribute(`open`,``)}catch{C.setAttribute(`open`,``)}T(!0),w()}},D=(e=!1)=>{if(!C.open)C.hidden=!0;else{try{typeof C.close==`function`?C.close():C.removeAttribute(`open`)}catch{C.removeAttribute(`open`)}if(C.hidden=!0,T(!1),e&&!a)try{d.focus()}catch{}}},O=()=>{C.open?D(!1):E()},k=()=>{D(!0)},A=e=>{if(e.target!==C)return;let t=C.getBoundingClientRect();(e.clientX<t.left||e.clientX>t.right||e.clientY<t.top||e.clientY>t.bottom)&&D(!0)},j=e=>{e.preventDefault(),D(!0)},M=()=>{C.hidden=!0,T(!1)},N=e=>{a||(iu(e,n,C,i)?(e.preventDefault(),e.stopPropagation?.(),D(!0)):ru(e,n,C)&&(e.preventDefault(),C.open?D(!0):E()))},P=e=>{if(a)return;let t=e.detail;t&&typeof t==`object`&&!Array.isArray(t)&&Object.hasOwn(t,`open`)&&typeof t.open==`boolean`?t.open?E():D(!1):E()};return d.addEventListener(`click`,O),f.addEventListener(`click`,k),C.addEventListener(`click`,A),C.addEventListener(`cancel`,j),C.addEventListener(`close`,M),n.addEventListener(zl,P),r?.addEventListener(`keydown`,N,!0),t.append(d,C),{render(){},destroy(){a||(a=!0,i=Bl,s?.abort(),s=null,C.open&&D(!1),d.removeEventListener(`click`,O),f.removeEventListener(`click`,k),C.removeEventListener(`click`,A),C.removeEventListener(`cancel`,j),C.removeEventListener(`close`,M),n.removeEventListener(zl,P),r?.removeEventListener(`keydown`,N,!0),o?.(),o=null)}}}},du=`survival`,fu=`arcward:inventory`,pu=`arcward:inventory-ready`,mu=`arcward:inventory-action`,hu=[`terrain`,`flora`,`salvage`,`gear`,`ration`],gu={terrain:`Material`,flora:`Flora`,salvage:`Salvage`,gear:`Gear`,ration:`Ration`},_u=new Set(hu);function vu(e,t=0){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,e);return n===0?0:n}function yu(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function bu(e,t=128){if(typeof e!=`string`)return;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}let r=n.trim();return r.length>0?r:void 0}function xu(e){return typeof e!=`number`||!Number.isFinite(e)||e<=0?`0.0 kg`:`${Math.min(e,1e9).toFixed(1)} kg`}function Su(e,t,n=!1){if(n||typeof t!=`number`||!Number.isFinite(t)||t<=0)return`FULL`;if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`OK`;let r=e/t;return r>=1?`FULL`:r>=.78?`HEAVY`:`OK`}function Cu(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=bu(yu(e,`itemId`),64);if(!t)return null;let n=yu(e,`kind`);if(typeof n!=`string`||!_u.has(n))return null;let r=Math.max(1,Math.round(vu(yu(e,`count`),1))),i=vu(yu(e,`unitWeightKg`),0),a=yu(e,`totalWeightKg`),o=typeof a==`number`&&Number.isFinite(a)?Math.max(0,a)===0?0:Math.max(0,a):i*r;return{itemId:t,label:bu(yu(e,`label`))??t,kind:n,count:r,maxStack:Math.max(1,Math.round(vu(yu(e,`maxStack`),1))),unitWeightKg:i,totalWeightKg:o}}function wu(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=bu(yu(e,`itemId`),64);return t?{itemId:t,count:Math.max(1,Math.round(vu(yu(e,`count`),1)))}:null}function Tu(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=bu(yu(e,`id`),64);if(!t)return null;let n=yu(e,`inputs`),r=Array.isArray(n)?n:[],i=[];for(let e=0;e<r.length&&i.length<16;e++){let t=wu(r[e]);t&&i.push(t)}return{id:t,label:bu(yu(e,`label`))??t,station:yu(e,`station`)===`shelter`?`shelter`:`hand`,inputs:i,outputItemId:bu(yu(e,`outputItemId`),64)??t,outputLabel:bu(yu(e,`outputLabel`))??t,outputCount:Math.max(1,Math.round(vu(yu(e,`outputCount`),1))),craftable:!!yu(e,`craftable`)}}function Eu(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=yu(e,`slots`),n=yu(e,`recipes`),r=Array.isArray(t)?t:[],i=Array.isArray(n)?n:[],a=[],o=[];for(let e=0;e<r.length&&a.length<128;e++){let t=Cu(r[e]);t&&a.push(t)}for(let e=0;e<i.length&&o.length<128;e++){let t=Tu(i[e]);t&&o.push(t)}let s=Math.max(1,Math.round(vu(yu(e,`maxSlots`),16))),c=Math.min(s,Math.round(vu(yu(e,`usedSlots`),a.length))),l=yu(e,`visible`),u=yu(e,`openDialog`);return{active:!!yu(e,`active`),visible:typeof l!=`boolean`||l,openDialog:typeof u==`boolean`?u:void 0,maxSlots:s,usedSlots:c,weightKg:vu(yu(e,`weightKg`),0),maxWeightKg:Math.max(1,vu(yu(e,`maxWeightKg`),36)),overloaded:!!yu(e,`overloaded`),sheltered:!!yu(e,`sheltered`),slots:a,recipes:o,harvestedCount:Math.round(vu(yu(e,`harvestedCount`),0)),craftedCount:Math.round(vu(yu(e,`craftedCount`),0)),salvagedCount:Math.round(vu(yu(e,`salvagedCount`),0)),dropOnDeathPolicy:`drop-shelter`,statusMessage:bu(yu(e,`statusMessage`))}}var Du=e({INVENTORY_HUD_CSS:()=>ku,default:()=>Iu,mountInventoryPanel:()=>Fu}),Ou=`aw-inventory-style`,ku=`
.aw-panel.aw-p-inventory {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-inventory[hidden],
html.aw-clean .aw-panel.aw-p-inventory,
body.aw-clean .aw-panel.aw-p-inventory,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-inventory,
.aw-ui.aw-clean .aw-panel.aw-p-inventory,
.aw-clean .aw-panel.aw-p-inventory {
  display: none;
}
.aw-ui button.aw-inv-open,
button.aw-inv-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-inv-open:hover:not(:disabled),
button.aw-inv-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-inv-dialog {
  width: min(44rem, calc(100vw - 2rem));
  width: min(44rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #67a5cc;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
dialog.aw-inv-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-inv-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}
.aw-inv-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-inv-weight-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0.35rem 0 0.65rem;
  font-size: 0.82em;
  color: #cbd7ea;
}
.aw-inv-weight-bar {
  flex: 1;
  height: 0.44em;
  border-radius: 999px;
  background: #1c2538;
  border: 1px solid #3c4d6b;
  overflow: hidden;
}
.aw-inv-weight-fill {
  height: 100%;
  width: 0%;
  background: #7fe3a8;
  border-radius: 999px;
}
.aw-inv-weight-fill[data-load="HEAVY"] {
  background: #ffc872;
}
.aw-inv-weight-fill[data-load="FULL"] {
  background: #ff8f8f;
}
.aw-inv-load-badge {
  padding: 0.12em 0.48em;
  border-radius: 999px;
  font-weight: 700;
  font-size: 0.88em;
  background: #142b22;
  border: 1px solid #6ee7b7;
  color: #b8f7d9;
}
.aw-inv-load-badge[data-load="HEAVY"] {
  background: #332312;
  border-color: #f59e0b;
  color: #ffd089;
}
.aw-inv-load-badge[data-load="FULL"] {
  background: #3d1820;
  border-color: #f87171;
  color: #ffe2e2;
}
.aw-inv-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.6rem;
}
.aw-ui button.aw-inv-close,
button.aw-inv-close,
.aw-ui button.aw-inv-tab,
button.aw-inv-tab,
.aw-ui button.aw-inv-drop,
button.aw-inv-drop,
.aw-ui button.aw-inv-overflow,
button.aw-inv-overflow {
  padding: 0.3em 0.66em;
  border-radius: 0.44em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-inv-overflow[hidden],
button.aw-inv-overflow[hidden] {
  display: none;
}
.aw-ui button.aw-inv-close:hover:not(:disabled),
button.aw-inv-close:hover:not(:disabled),
.aw-ui button.aw-inv-tab:hover:not(:disabled),
button.aw-inv-tab:hover:not(:disabled),
.aw-ui button.aw-inv-drop:hover:not(:disabled),
button.aw-inv-drop:hover:not(:disabled),
.aw-ui button.aw-inv-overflow:hover:not(:disabled),
button.aw-inv-overflow:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-inv-tab[aria-pressed="true"],
button.aw-inv-tab[aria-pressed="true"] {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
.aw-inv-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 0.75rem;
}
@media (max-width: 660px) {
  .aw-inv-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-inv-pane {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.6rem 0.7rem;
  border-radius: 0.55em;
  background: #121826;
  border: 1px solid #33425c;
}
.aw-inv-pane-title {
  margin: 0;
  font-size: 0.86em;
  font-weight: 700;
  color: #93e5ff;
}
.aw-inv-slots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
}
.aw-ui button.aw-inv-slot,
button.aw-inv-slot {
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
  padding: 0.42rem 0.52rem;
  border-radius: 0.45em;
  border: 1px solid #3c4d6b;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-inv-slot:hover:not(:disabled),
button.aw-inv-slot:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #93e5ff;
}
.aw-ui button.aw-inv-slot[aria-pressed="true"],
button.aw-inv-slot[aria-pressed="true"] {
  background: #182b3a;
  background-color: #182b3a;
  border-color: #67e8f9;
}
.aw-inv-slot-top {
  display: flex;
  justify-content: space-between;
  gap: 0.3rem;
  font-weight: 700;
  font-size: 0.84em;
}
.aw-inv-slot-meta {
  display: flex;
  justify-content: space-between;
  font-size: 0.74em;
  color: #cbd7ea;
}
.aw-inv-slot-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.25rem;
}
.aw-ui button.aw-inv-use,
button.aw-inv-use,
.aw-ui button.aw-inv-craft,
button.aw-inv-craft {
  padding: 0.32em 0.72em;
  border-radius: 0.44em;
  border: 1px solid #ffd28a;
  background: #f0b65a;
  background-color: #f0b65a;
  color: #0b111c;
  font-size: 0.8em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-inv-use:hover:not(:disabled),
button.aw-inv-use:hover:not(:disabled),
.aw-ui button.aw-inv-craft:hover:not(:disabled),
button.aw-inv-craft:hover:not(:disabled) {
  background: #ffc872;
  background-color: #ffc872;
}
.aw-ui button.aw-inv-use:disabled,
button.aw-inv-use:disabled,
.aw-ui button.aw-inv-craft:disabled,
button.aw-inv-craft:disabled,
.aw-ui button.aw-inv-drop:disabled,
button.aw-inv-drop:disabled {
  background: #232c3d;
  background-color: #232c3d;
  color: #9ba8bf;
  border-color: #414e66;
  cursor: not-allowed;
}
.aw-inv-recipes {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  max-height: 16rem;
  overflow-y: auto;
}
.aw-inv-recipe-card {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  padding: 0.45rem 0.55rem;
  border-radius: 0.45em;
  background: #141a28;
  border: 1px solid #33425c;
}
.aw-inv-recipe-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85em;
  font-weight: 700;
}
.aw-inv-recipe-ing {
  font-size: 0.75em;
  color: #cbd7ea;
}
.aw-ui button.aw-inv-open:focus-visible,
.aw-ui button.aw-inv-close:focus-visible,
.aw-ui button.aw-inv-tab:focus-visible,
.aw-ui button.aw-inv-slot:focus-visible,
.aw-ui button.aw-inv-use:focus-visible,
.aw-ui button.aw-inv-craft:focus-visible,
.aw-ui button.aw-inv-drop:focus-visible,
.aw-ui button.aw-inv-overflow:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-inv-dialog,
  .aw-inv-weight-fill,
  .aw-ui button.aw-inv-open,
  .aw-ui button.aw-inv-close,
  .aw-ui button.aw-inv-tab,
  .aw-ui button.aw-inv-slot,
  .aw-ui button.aw-inv-use,
  .aw-ui button.aw-inv-craft,
  .aw-ui button.aw-inv-drop,
  .aw-ui button.aw-inv-overflow {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-inv-dialog,
  .aw-inv-weight-bar,
  .aw-inv-recipe-card {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid CanvasText;
  }
  .aw-inv-weight-fill {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-ui button.aw-inv-open,
  .aw-ui button.aw-inv-open:hover:not(:disabled),
  button.aw-inv-open,
  button.aw-inv-open:hover:not(:disabled),
  .aw-ui button.aw-inv-close,
  .aw-ui button.aw-inv-close:hover:not(:disabled),
  button.aw-inv-close,
  button.aw-inv-close:hover:not(:disabled),
  .aw-ui button.aw-inv-tab,
  .aw-ui button.aw-inv-tab:hover:not(:disabled),
  button.aw-inv-tab,
  button.aw-inv-tab:hover:not(:disabled),
  .aw-ui button.aw-inv-slot,
  .aw-ui button.aw-inv-slot:hover:not(:disabled),
  button.aw-inv-slot,
  button.aw-inv-slot:hover:not(:disabled),
  .aw-ui button.aw-inv-use,
  .aw-ui button.aw-inv-use:hover:not(:disabled),
  button.aw-inv-use,
  button.aw-inv-use:hover:not(:disabled),
  .aw-ui button.aw-inv-craft,
  .aw-ui button.aw-inv-craft:hover:not(:disabled),
  button.aw-inv-craft,
  button.aw-inv-craft:hover:not(:disabled),
  .aw-ui button.aw-inv-drop,
  .aw-ui button.aw-inv-drop:hover:not(:disabled),
  button.aw-inv-drop,
  button.aw-inv-drop:hover:not(:disabled),
  .aw-ui button.aw-inv-overflow,
  .aw-ui button.aw-inv-overflow:hover:not(:disabled),
  button.aw-inv-overflow,
  button.aw-inv-overflow:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-inv-use:disabled,
  button.aw-inv-use:disabled,
  .aw-ui button.aw-inv-craft:disabled,
  button.aw-inv-craft:disabled,
  .aw-ui button.aw-inv-drop:disabled,
  button.aw-inv-drop:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border: 2px solid GrayText;
  }
  .aw-ui button.aw-inv-tab[aria-pressed="true"],
  .aw-ui button.aw-inv-tab[aria-pressed="true"]:hover:not(:disabled),
  button.aw-inv-tab[aria-pressed="true"],
  .aw-ui button.aw-inv-slot[aria-pressed="true"],
  .aw-ui button.aw-inv-slot[aria-pressed="true"]:hover:not(:disabled),
  button.aw-inv-slot[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-inv-open:focus-visible,
  .aw-ui button.aw-inv-close:focus-visible,
  .aw-ui button.aw-inv-tab:focus-visible,
  .aw-ui button.aw-inv-slot:focus-visible,
  .aw-ui button.aw-inv-use:focus-visible,
  .aw-ui button.aw-inv-craft:focus-visible,
  .aw-ui button.aw-inv-drop:focus-visible,
  .aw-ui button.aw-inv-overflow:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-inv-dialog {
  max-height: calc(100dvh - 8.5rem);
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty)), body:has(.aw-toast.aw-show)) dialog.aw-inv-dialog {
  max-height: calc(100dvh - 11.5rem);
}
`,Au=ku,ju=new WeakMap;function Mu(e){if(!e||typeof e.createElement!=`function`)return!1;let t=e.head??e.documentElement;if(!t)return!1;let n=ju.get(e);if(n)return n.refs+=1,n.style.isConnected||t.appendChild(n.style),!0;let r=typeof e.getElementById==`function`?e.getElementById(Ou):null;if(r)return ju.set(e,{style:r,refs:1}),!0;let i=e.createElement(`style`);return i.id=Ou,i.textContent=Au,t.appendChild(i),ju.set(e,{style:i,refs:1}),!0}function Nu(e){let t=ju.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),ju.delete(e)))}function Pu(e){return e.kind===`flora`||e.kind===`ration`}function Fu(e,t){let n=e.ownerDocument??document;e.hidden=!0,e.replaceChildren();let r=!1,i=!1,a=!1,o=`all`,s=0,c=null,l=``,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=new Map;function A(e){if(!a)try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(mu,{detail:e}))}catch{}}function j(){if(!p)return;if(!p.open&&!p.hasAttribute(`open`)){p.removeAttribute(`aria-modal`),u=null;return}if(p.open&&typeof p.close==`function`)try{p.close()}catch{p.removeAttribute(`open`)}else p.removeAttribute(`open`);p.removeAttribute(`aria-modal`);let e=u;u=null,!a&&e?.isConnected&&typeof e.focus==`function`&&e.focus()}function M(){if(!a&&p&&!p.open){let e=n.activeElement;u=e&&typeof e.focus==`function`?e:d;try{t?.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{t?.releaseGameInput?.()}catch{}if(p.isConnected&&typeof p.showModal==`function`)try{p.showModal(),p.setAttribute(`aria-modal`,`true`)}catch{p.removeAttribute(`aria-modal`),p.setAttribute(`open`,``)}else p.removeAttribute(`aria-modal`),p.setAttribute(`open`,``)}}function N(){if(r)return;r=!0,i=Mu(n),f=v(`span`,void 0,`Pack · 0/16`),d=v(`button`,{type:`button`,class:`aw-inv-open`,"aria-label":`Open Field Pack and Crafting menu`},f),d.addEventListener(`click`,()=>{a||M()});let t=v(`button`,{type:`button`,class:`aw-inv-close`,"aria-label":`Close field pack`},`Close`);t.addEventListener(`click`,()=>{a||j()}),m=v(`span`,void 0,`Field Hand-Craft`),_=v(`span`,void 0,`0.0 / 36.0 kg`),x=v(`span`,{class:`aw-inv-load-badge`,"data-load":`OK`},`OK`),g=v(`div`,{class:`aw-inv-weight-fill`,"data-load":`OK`}),h=v(`div`,{class:`aw-inv-weight-bar`,role:`progressbar`,"aria-label":`Pack weight ratio`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`0`},g);let l=v(`div`,{class:`aw-inv-tabs`,role:`group`,"aria-label":`Pack filter`});for(let[e,t]of[[`all`,`All`],[`terrain-gear`,`Materials & Gear`],[`flora-salvage`,`Flora, Salvage & Rations`]]){let n=v(`button`,{type:`button`,class:`aw-inv-tab`,"data-filter":e,"aria-pressed":e===o?`true`:`false`},t);n.addEventListener(`click`,()=>{if(!a){o=e;for(let[e,t]of k)b(t,`aria-pressed`,e===o?`true`:`false`);c&&P(c)}}),k.set(e,n),l.appendChild(n)}S=v(`div`,{class:`aw-inv-slots`}),C=v(`div`,{class:`aw-inv-recipe-ing`},`Select an item slot`),w=v(`button`,{type:`button`,class:`aw-inv-use`,disabled:!0},`Consume`),w.addEventListener(`click`,()=>{if(a||!c)return;let e=c.slots[s];e&&Pu(e)&&A({action:`consume`,slotIndex:s,quantity:1})}),T=v(`button`,{type:`button`,class:`aw-inv-drop`,disabled:!0},`Drop 1`),T.addEventListener(`click`,()=>{!a&&c&&c.slots[s]&&A({action:`drop-slot`,slotIndex:s,quantity:1})}),E=v(`button`,{type:`button`,class:`aw-inv-overflow`,hidden:!0},`Clear Overload`),E.addEventListener(`click`,()=>{a||A({action:`clear-overflow`})});let u=v(`div`,{class:`aw-inv-pane`},v(`h3`,{class:`aw-inv-pane-title`},`Pack Slots`),S,C,v(`div`,{class:`aw-inv-slot-actions`},w,T,E));D=v(`div`,{class:`aw-inv-recipes`});let y=v(`div`,{class:`aw-inv-pane`},v(`h3`,{class:`aw-inv-pane-title`},`Crafting`),D);O=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),p=n.createElement(`dialog`),p.className=`aw-inv-dialog`,p.setAttribute(`aria-label`,`Field Pack and Crafting`),p.append(v(`div`,{class:`aw-inv-head`},v(`h2`,{class:`aw-inv-title`},`Field Pack & Hand-Craft`),m,t),v(`div`,{class:`aw-inv-weight-row`},_,h,x),l,v(`div`,{class:`aw-inv-layout`},u,y)),p.addEventListener(`cancel`,e=>{e.preventDefault(),j()}),e.append(d,p,O)}function P(e){if(!S||!C||!w||!T||!E||!D)return;let t=e.slots.map((e,t)=>({slot:e,index:t})).filter(({slot:e})=>o===`terrain-gear`?e.kind===`terrain`||e.kind===`gear`:o!==`flora-salvage`||e.kind===`flora`||e.kind===`salvage`||e.kind===`ration`);(s<0||s>=e.slots.length)&&(s=0);let n=e.slots[s]??null;S.replaceChildren();for(let{slot:e,index:n}of t){let t=v(`button`,{type:`button`,class:`aw-inv-slot`,"data-slot":String(n),"aria-pressed":s===n?`true`:`false`},v(`div`,{class:`aw-inv-slot-top`},v(`span`,void 0,e.label),v(`span`,void 0,`×${e.count}`)),v(`div`,{class:`aw-inv-slot-meta`},v(`span`,void 0,gu[e.kind]),v(`span`,void 0,xu(e.totalWeightKg))));t.addEventListener(`click`,()=>{a||(s=n,c&&P(c))}),S.appendChild(t)}n?(y(C,`${n.label} · ${n.count}/${n.maxStack} (${xu(n.unitWeightKg)} ea)`),w.disabled=!Pu(n),T.disabled=!1):(y(C,`Pack empty — gather flora, rock, or builders’ salvage.`),w.disabled=!0,T.disabled=!0),E.hidden=!e.overloaded,D.replaceChildren();for(let t of e.recipes){let e=t.inputs.map(e=>`${e.itemId} ×${e.count}`).join(` · `),n=v(`button`,{type:`button`,class:`aw-inv-craft`,"data-recipe-id":t.id},`Craft`);n.disabled=!t.craftable,n.addEventListener(`click`,()=>{a||A({action:`craft`,recipeId:t.id})}),D.appendChild(v(`div`,{class:`aw-inv-recipe-card`},v(`div`,{class:`aw-inv-recipe-head`},v(`span`,void 0,`${t.label} (${t.station===`shelter`?`Shelter`:`Hand`})`),n),v(`div`,{class:`aw-inv-recipe-ing`},`${e} → +${t.outputCount} ${t.outputLabel}`)))}}function F(t){if(a)return;let n=Eu(t);if(!n)return;if(c=n,!n.active||n.visible===!1){j(),e.hidden=!0;return}N(),e.hidden=!1;let r=Su(n.weightKg,n.maxWeightKg,n.overloaded),i=Math.round(n.weightKg/n.maxWeightKg*100),o=Number.isFinite(i)?Math.min(100,Math.max(0,i)):0;f&&y(f,`Pack · ${n.usedSlots}/${n.maxSlots} · ${xu(n.weightKg)} · ${r}`),m&&y(m,n.sheltered?`Shelter Bench Ready`:`Field Hand-Craft`),_&&y(_,`${xu(n.weightKg)} / ${xu(n.maxWeightKg)}`),g&&(g.style.width=`${o}%`,b(g,`data-load`,r)),h&&b(h,`aria-valuenow`,String(o)),x&&(b(x,`data-load`,r),y(x,r)),P(n),n.openDialog===!0?M():n.openDialog===!1&&j(),O&&n.statusMessage&&n.statusMessage!==l&&(l=n.statusMessage,y(O,n.statusMessage))}function I(e){if(a||!e||typeof e!=`object`)return;let t=Eu(e.detail);t&&F(t)}try{n.addEventListener(fu,I)}catch{}try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(pu))}catch{}return{applySnapshot:F,render(){},destroy(){if(!a){a=!0,r=!1,c=null,l=``;try{n.removeEventListener(fu,I)}catch{}j(),i&&(i=!1,Nu(n)),e.replaceChildren(),e.hidden=!0,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k.clear(),u=null}}}}var Iu={id:`inventory`,area:`bottom-left`,order:67,mount({el:e,api:t}){return Fu(e,t)}},Lu=e({MOBILE_MENU_CSS:()=>Bu,MOBILE_MENU_PANEL_ID:()=>Ru,MOBILE_MENU_STYLE_ID:()=>zu,buildQualityNavigationPath:()=>Zu,currentQuality:()=>Xu,default:()=>Qu}),Ru=`mobile-menu`,zu=`aw-mobile-menu-style`,Bu=`${Yi}
.aw-panel.aw-p-mobile-menu[hidden],
html.aw-clean .aw-panel.aw-p-mobile-menu,
body.aw-clean .aw-panel.aw-p-mobile-menu,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-mobile-menu,
.aw-ui.aw-clean .aw-panel.aw-p-mobile-menu,
.aw-clean .aw-panel.aw-p-mobile-menu,
html.aw-clean .aw-ui.aw-phone dialog.aw-sheet,
body.aw-clean .aw-ui.aw-phone dialog.aw-sheet,
body:has(.aw-ui.aw-clean) .aw-ui.aw-phone dialog.aw-sheet,
.aw-ui.aw-clean.aw-phone dialog.aw-sheet,
.aw-clean .aw-ui.aw-phone dialog.aw-sheet {
  display: none;
}
/* dialog.aw-sheet opens via showModal() in the top layer covering the full viewport
   (height: 100dvh; max-height: 100dvh; from PHONE_CSS), so it must not shrink for
   underlying canvas-layer toasts, audio-caption pills, or banner pills — doing so slices
   196-328px off the bottom of the phone menu (leaving ~1px of body in 844x390 landscape). */
.aw-ui.aw-phone .aw-menu-btn:focus-visible,
.aw-ui.aw-phone .aw-sheet-close:focus-visible,
.aw-ui.aw-phone .aw-sheet button:focus-visible,
.aw-ui.aw-phone .aw-sheet select:focus-visible,
.aw-ui.aw-phone .aw-sheet input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui.aw-phone .aw-sheet,
  .aw-ui.aw-phone .aw-sheet *,
  .aw-ui.aw-phone .aw-menu-btn {
    animation: none;
    transition: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-ui.aw-phone .aw-sheet {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid CanvasText;
  }
  .aw-ui.aw-phone .aw-menu-btn,
  .aw-ui.aw-phone .aw-menu-btn:hover:not(:disabled),
  .aw-ui.aw-phone .aw-sheet-close,
  .aw-ui.aw-phone .aw-sheet-close:hover:not(:disabled),
  .aw-ui.aw-phone .aw-p-quality button,
  .aw-ui.aw-phone .aw-p-quality button:hover:not(:disabled),
  .aw-ui.aw-phone .aw-sheet button,
  .aw-ui.aw-phone .aw-sheet button:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 2px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ui.aw-phone .aw-p-quality button[aria-pressed="true"],
  .aw-ui.aw-phone .aw-p-quality button[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-ui.aw-phone .aw-menu-btn:disabled,
  .aw-ui.aw-phone .aw-sheet-close:disabled,
  .aw-ui.aw-phone .aw-p-quality button:disabled,
  .aw-ui.aw-phone .aw-sheet button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui.aw-phone .aw-sheet input,
  .aw-ui.aw-phone .aw-sheet select {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-ui.aw-phone .aw-menu-btn:focus-visible,
  .aw-ui.aw-phone .aw-sheet-close:focus-visible,
  .aw-ui.aw-phone .aw-sheet button:focus-visible,
  .aw-ui.aw-phone .aw-sheet select:focus-visible,
  .aw-ui.aw-phone .aw-sheet input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Vu=new WeakMap;function Hu(e){let t=Vu.get(e)??0;Vu.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-mobile-menu-style`))return;let r=e.createElement(`style`);r.id=zu,r.textContent=Bu,n.append(r)}function Uu(e){let t=Vu.get(e)??0,n=Math.max(0,t-1);n===0?(Vu.delete(e),e.getElementById(zu)?.remove()):Vu.set(e,n)}function Wu(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}var Gu=new Set([`KeyM`,`KeyR`,`KeyT`,`KeyK`]),Ku=new Set([`textbox`,`searchbox`,`combobox`]);function qu(e){let t=e;if(!t||typeof t!=`object`)return!1;if(t.isContentEditable)return!0;let n=typeof t.getAttribute==`function`?t.getAttribute(`contenteditable`):null;if(n===``||n===`true`||n===`plaintext-only`)return!0;let r=typeof t.getAttribute==`function`?t.getAttribute(`role`):null;if(r&&Ku.has(r.trim().toLowerCase()))return!0;let i=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(!i)return!1;if(i===`TEXTAREA`||i===`SELECT`)return!0;if(i!==`INPUT`)return!1;let a=String(t.type??``).toLowerCase();return a!==`range`&&a!==`button`&&a!==`checkbox`&&a!==`radio`}function Ju(e){try{return typeof e.querySelector==`function`&&e.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function Yu(e,t){return!!(t.classList?.contains(`aw-clean`)||e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))}function Xu(e){if(typeof e!=`string`||!e)return null;try{let t=new URLSearchParams(e).get(`q`)?.trim().toLowerCase();return t===`low`||t===`high`?t:null}catch{return null}}function Zu(e,t){if(t!==`low`&&t!==`high`||typeof e!=`string`||!e)return null;let n;try{n=new URL(e)}catch{return null}if(n.protocol!==`http:`&&n.protocol!==`https:`)return null;n.searchParams.set(`q`,t);let r=n.pathname.replace(/^\/{2,}/,`/`);return`${r.startsWith(`/`)?r:`/${r}`}${n.search}${n.hash}`}var Qu={id:Ru,area:`top-right`,order:-100,mount({api:e,el:t}){if(!e.mobileLayout)return{};let n=t.ownerDocument,r=n.defaultView??window,i=t.closest(`.aw-ui`);if(!i)return{};let a=!1,o=!0;Hu(n);let s=S(`menu`),c=v(`span`,{class:`aw-menu-dot`,"aria-hidden":`true`});c.hidden=!0;let l=v(`button`,{type:`button`,class:`aw-menu-btn`,"aria-haspopup":`dialog`,"aria-controls":s,"aria-expanded":`false`,"data-action":`menu`},v(`span`,{class:`aw-menu-icon`,"aria-hidden":`true`}),v(`span`,{},`Menu`),c),u=S(`menu-title`),d=v(`button`,{type:`button`,class:`aw-sheet-close`,"aria-label":`Close menu`,"data-action":`close`},`Close`),f=v(`div`,{class:`aw-sheet-body`}),p=v(`dialog`,{id:s,class:`aw-sheet`,"aria-labelledby":u,tabindex:`-1`},v(`div`,{class:`aw-sheet-head`},v(`h2`,{id:u},`Menu`),d),f),m=S(`quality`),h=[`low`,`high`].map(t=>{let n=v(`button`,{type:`button`,"aria-pressed":`false`,"data-quality":t},t===`low`?`Low`:`High`);return n.addEventListener(`click`,()=>{if(a)return;let n=Zu(r.location?.href,t);n&&(e.navigate?e.navigate(n):r.location?.assign?.(n))}),n}),g=v(`section`,{class:`aw-panel aw-p-quality`,"data-panel":`quality`,"aria-labelledby":m},v(`h2`,{id:m},`Quality`),v(`div`,{class:`aw-row aw-quality-row`,role:`group`,"aria-labelledby":m},...h)),_=()=>{let e=Xu(r.location?.search);for(let t of h)b(t,`aria-pressed`,String(t.dataset.quality===e))},y=v(`div`,{class:`aw-phone-top`}),x=v(`div`,{class:`aw-phone-bottom`}),C=!1,w=[],T=e=>i.querySelector(`.aw-area > [data-panel="${e}"]`),E=(e,t,r)=>{if(!e||e.parentElement===r)return;let i=n.createComment(`aw-phone:${t}`);e.replaceWith(i),r.append(e),w.push({el:e,mark:i})},D=(e,t)=>{E(T(e),e,t)},O=()=>{let e=f.querySelector(`.aw-privacy-card:not([hidden])`)!==null;c.hidden=!e||p.open,l.setAttribute(`aria-label`,e?`Menu, a notice is waiting`:`Menu`)},k=!1,A=!1,j=null,M=e=>!(!e?.isConnected||typeof e.focus!=`function`||i.hidden),N=()=>{if(a||!p.isConnected||p.open)return;let t=n.activeElement;j=t&&typeof t.focus==`function`&&t!==n.body?t:l,Wu(e,n),_(),typeof p.showModal==`function`?p.showModal():b(p,`open`,``),k=!0,b(l,`aria-expanded`,`true`),c.hidden=!0,d.focus()},P=()=>{if(!k)return;k=!1,b(l,`aria-expanded`,`false`),O();let e=M(j)?j:l;j=null,!a&&!A&&C&&M(e)&&e.focus()},F=()=>{p.open&&(typeof p.close==`function`?p.close():p.removeAttribute(`open`)),P()};l.addEventListener(`click`,N),d.addEventListener(`click`,F),p.addEventListener(`close`,P),p.addEventListener(`keydown`,e=>{a||e.isComposing||e.keyCode===229||e.key===`Escape`&&!e.defaultPrevented&&(e.preventDefault(),F())}),p.addEventListener(`focusout`,()=>{queueMicrotask(()=>{if(a||!p.open||!p.isConnected)return;let e=n.activeElement;e!==null&&e!==n.body&&p.contains(e)||p.focus()})});let I=e=>{!a&&C&&!p.open&&Gu.has(e.code)&&(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||qu(e.target)||Ju(n)||Yu(n,i)||N())};n.addEventListener(`keydown`,I,{capture:!0}),p.addEventListener(`cancel`,e=>{a||(e.preventDefault(),F())}),p.addEventListener(`click`,e=>{if(a||e.target!==p||typeof p.getBoundingClientRect!=`function`)return;let t=p.getBoundingClientRect();Number.isFinite(t.left)&&Number.isFinite(t.right)&&Number.isFinite(t.top)&&Number.isFinite(t.bottom)&&(e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom||F())});let L=()=>{C=!0,i.classList.add(`aw-phone`),t.replaceChildren(l),i.append(y,x,p);for(let e of Ui)D(e,y);for(let e of Wi)D(e,Bi(r)?y:x);for(let e of Hi)e===`telemetry-notice`&&f.append(g),D(e,f);if(typeof i.querySelectorAll==`function`)for(let e of i.querySelectorAll(`.aw-area > [data-panel]`)){let t=e.dataset?.panel??e.getAttribute?.(`data-panel`)??``;Ji(t)===`sheet`&&E(e,t,f)}g.isConnected||f.append(g),_(),O()},R=()=>{A=!0,C=!1,F();for(let{el:e,mark:t}of w.splice(0).reverse())t.replaceWith(e);g.remove(),y.remove(),x.remove(),p.remove(),t.replaceChildren(),i.classList.remove(`aw-phone`),A=!1},z=()=>{let e=Bi(r)?y:x;for(let t of Wi){let n=w.find(e=>e.el.dataset.panel===t)?.el;n&&n.parentElement!==e&&e.append(n)}},B=()=>{let e=Vi(r);e&&!C?L():!e&&C?R():C&&z()},V=r.matchMedia?.(`(pointer: coarse)`);r.addEventListener(`resize`,B),V?.addEventListener?.(`change`,B);let H=!1;return{render(){H||(H=!0,B())},destroy(){a||(a=!0,j=null,r.removeEventListener(`resize`,B),V?.removeEventListener?.(`change`,B),n.removeEventListener(`keydown`,I,{capture:!0}),C&&R(),o&&(o=!1,Uu(n)))}}}},$u=e({FLY_MODE_TOAST:()=>sd,MODE_CSS:()=>rd,MODE_STYLE_ID:()=>nd,default:()=>md}),ed=[`walk`,`fly`],td={walk:`Walk`,fly:`Fly`},nd=`aw-mode-style`,rd=`
.aw-panel.aw-p-mode {
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.aw-panel.aw-p-mode[hidden],
html.aw-clean .aw-panel.aw-p-mode,
body.aw-clean .aw-panel.aw-p-mode,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-mode,
.aw-ui.aw-clean .aw-panel.aw-p-mode,
.aw-clean .aw-panel.aw-p-mode {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-mode,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-mode,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-mode,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-mode {
  max-height: calc(100dvh - 328px);
}
.aw-p-mode button:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-mode,
  .aw-p-mode * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-mode {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-mode .aw-mode-readout,
  .aw-p-mode .aw-fly-label {
    color: CanvasText;
  }
  .aw-p-mode button,
  .aw-p-mode button:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-mode button[aria-pressed="true"],
  .aw-p-mode button[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-mode button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-mode button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,id=new WeakMap;function ad(e){let t=id.get(e)??0;id.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-mode-style`))return;let r=e.createElement(`style`);r.id=nd,r.textContent=rd,n.append(r)}function od(e){let t=id.get(e)??0,n=Math.max(0,t-1);n===0?(id.delete(e),e.getElementById(nd)?.remove()):id.set(e,n)}var sd=`Fly mode · WASD move · Space/C up-down · Scroll or [ / ] speed · Shift 10x`,cd=[{log10:1,label:`10 m/s`},{log10:2,label:`100 m/s`},{log10:3,label:`1 km/s`},{log10:4,label:`10 km/s`},{log10:5,label:`100 km/s`},{log10:6,label:`1,000 km/s`}],ld=[{id:`ground`,label:`Ground`,toast:`Returning to ground`},{id:`up-200m`,label:`+200 m`,ariaLabel:`Hop 200 metres up`,toast:`Hopped +200 m up`},{id:`ridge-2km`,label:`Ridge 2 km`,ariaLabel:`Jump to 2 kilometres altitude`,toast:`Hopped to 2 km altitude`},{id:`up-5km`,label:`+5 km`,ariaLabel:`Hop 5 kilometres up`,toast:`Hopped +5 km up`},{id:`orbit-50km`,label:`Orbit 50 km`,toast:`Hopped to 50 km altitude`},{id:`fwd-10km`,label:`+10 km`,ariaLabel:`Hop 10 kilometres spinward`,toast:`Hopped +10 km spinward`},{id:`fwd-500km`,label:`+500 km`,ariaLabel:`Hop 500 kilometres spinward`,toast:`Hopped +500 km spinward`}],ud=new Set([`BracketLeft`,`BracketRight`,`Minus`,`Equal`]),dd=[`mode`,`address`,`altitudeM`,`speedMps`,`flySpeedLog10`];function fd(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function pd(e){if(!e||e.size===0)return!0;for(let t of dd)if(e.has(t))return!0;return!1}var md={id:`mode`,area:`bottom-left`,order:10,mount({api:e,state:t,el:n,set:r,toast:i}){let a=n.ownerDocument,o=!1,s=!0;ad(a);let c=e=>{try{i(e)}catch{}},l=e=>{try{r(e)}catch{}},u=t.mode,d=ed.map(n=>{let r=v(`button`,{type:`button`,"aria-pressed":`false`},td[n]);return r.addEventListener(`click`,i=>{if(!o&&(i.detail>0&&r.blur(),t.mode!==n)){try{e.setMode(n)}catch{}u=n,l({mode:n}),n===`fly`&&c(sd)}}),r}),f=v(`span`,{class:`aw-mode-readout`,"data-role":`mode-readout`,"data-mode":t.mode,"aria-live":`off`,title:`Live flight speed, elevation, and sector`});n.append(v(`div`,{class:`aw-row`,role:`group`,"aria-label":`Movement`},...d,f));let p=null,m=t.flySpeedLog10!==void 0&&Number.isFinite(t.flySpeedLog10)?ba(t.flySpeedLog10):null,h=[],g=()=>{let e=fd(t?.address,`sector`),n=typeof e==`string`&&e.length>0?e:void 0,r=wa({mode:t.mode,...n?{sector:n}:{},...t.altitudeM===void 0?{}:{altitudeM:t.altitudeM},...t.speedMps===void 0?{}:{speedMps:t.speedMps},...m===null?{}:{flySpeedLog10:m}});b(f,`data-mode`,t.mode),y(f,r),f.hidden=r.length===0},_=()=>{for(let e of h)b(e.btn,`aria-pressed`,String(m===e.preset.log10))},x=e.setFlySpeedLog10,S=e.adjustFlySpeedDecade,C=e.debugHop;if(x||S||C){let e=[];if(x||S){let n=e=>{let n=v(`button`,{type:`button`,"data-speed-step":String(e),"aria-label":e>0?`Increase fly speed tenfold`:`Decrease fly speed tenfold`,title:e>0?`Multiply fly speed by 10`:`Divide fly speed by 10`},e>0?`10×`:`/10`);return n.addEventListener(`click`,r=>{if(o)return;r.detail>0&&n.blur();let i=m??(t.flySpeedLog10!==void 0&&Number.isFinite(t.flySpeedLog10)?ba(t.flySpeedLog10):null);if(x&&(i!==null||!S)){let t=xa(i,e);m=t,_(),g();try{x(t)}catch{}l({flySpeedLog10:t}),c(`Fly speed · ${Sa(10**t)}`)}else if(S){try{S(e)}catch{}c(e>0?`Fly speed ×10`:`Fly speed ÷10`)}}),n},r=x?cd.map(e=>{let t=v(`button`,{type:`button`,"aria-pressed":`false`,"data-speed-log10":String(e.log10),title:`Set fly speed (or scroll / press [ and ]; hold Shift for 10x)`},e.label);return t.addEventListener(`click`,n=>{if(!o){n.detail>0&&t.blur(),m=e.log10,_(),g();try{x(e.log10)}catch{}l({flySpeedLog10:e.log10}),c(`Fly speed · ${e.label}`)}}),h.push({preset:e,btn:t}),t}):[];e.push(v(`div`,{class:`aw-fly-group`},v(`span`,{class:`aw-fly-label`},`Speed`),v(`div`,{class:`aw-fly-chips`,role:`group`,"aria-label":`Fly speed`},n(-1),...r,n(1))))}if(C){let t=ld.map(e=>{let t={type:`button`,"data-hop":e.id};e.ariaLabel&&(t[`aria-label`]=e.ariaLabel,t.title=e.ariaLabel);let n=v(`button`,t,e.label);return n.addEventListener(`click`,t=>{if(!o){t.detail>0&&n.blur();try{C(e.id)}catch{}c(e.toast)}}),n});e.push(v(`div`,{class:`aw-fly-group`},v(`span`,{class:`aw-fly-label`},`Hop`),v(`div`,{class:`aw-fly-chips`,role:`group`,"aria-label":`Transport hops`},...t)))}p=v(`div`,{class:`aw-fly-tools`,"data-role":`fly-tools`},...e),p.hidden=t.mode!==`fly`,n.append(p)}let w=n.ownerDocument.defaultView,T=!!(x||S),E=e=>{let t=e;if(!t||typeof t!=`object`)return!1;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=typeof t.type==`string`?t.type.toLowerCase():`text`;return e!==`range`&&e!==`button`&&e!==`checkbox`&&e!==`radio`}if(typeof t.getAttribute==`function`){let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`)return!0}return!1},D=()=>{try{if(a.documentElement?.classList?.contains?.(`aw-clean`)||a.body?.classList?.contains?.(`aw-clean`)||typeof n.closest==`function`&&n.closest(`.aw-clean`)!==null||typeof a.querySelector==`function`&&a.querySelector(`.aw-ui.aw-clean, .aw-clean`)!==null)return!0}catch{}return!1},O=()=>{if(typeof a.querySelector!=`function`)return!1;try{return a.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null}catch{return!1}},k=()=>{o||t.mode!==`fly`||(m!==null||t.flySpeedLog10!==void 0)&&(m=null,t.flySpeedLog10!==void 0&&l({flySpeedLog10:void 0}),_(),g())},A=()=>{o||D()||O()||k()},j=e=>{o||e.defaultPrevented||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||E(e.target)||D()||O()||ud.has(e.code)&&k()};if(T&&w)try{w.addEventListener(`wheel`,A,{passive:!0}),w.addEventListener(`keydown`,j,{passive:!0})}catch{}return{render(e){if(o||!pd(e))return;let n=!e||e.size===0,r=t.mode;(n||e.has(`mode`))&&(r===`fly`&&u===`walk`&&c(sd),u=r,ed.forEach((e,t)=>{let n=d[t];n&&b(n,`aria-pressed`,String(r===e))}),p&&(p.hidden=r!==`fly`)),(n||e.has(`flySpeedLog10`))&&(m=t.flySpeedLog10!==void 0&&Number.isFinite(t.flySpeedLog10)?ba(t.flySpeedLog10):m,!n&&e.has(`flySpeedLog10`)&&t.flySpeedLog10===void 0&&(m=null),_()),g()},destroy(){if(!o){if(o=!0,T&&w)try{w.removeEventListener(`wheel`,A),w.removeEventListener(`keydown`,j)}catch{}s&&(s=!1,od(a))}}}}},hd=`options`,gd=`aw-options-panel-style`,_d=`arcward.options.v1`,vd=`arcward:options-open`,yd=`arcward:options-change`,bd=`__arcwardAudioDirector`,xd=Symbol(`aw-options-no-active-doc`),Sd=.5,Cd=[.85,1,1.25,1.5],wd=Object.freeze({quality:`high`,uiScale:1,reducedMotion:!1,highContrast:!1,audioMuted:!1,masterVolume:.85,effectsVolume:.85,monoAudio:!1,lookSensitivity:1,invertY:!1,holdToToggleInput:!1,oneHandedPreset:`standard`}),Td=Object.freeze([{id:`help`,label:`Help & Controls (?)`,hint:`Open full keyboard & touch reference`},{id:`craft`,label:`Flying Craft`,hint:`Spawn & ride Suit, Flycycle, or Ship`,flag:`craft`},{id:`autopilot`,label:`Autopilot`,hint:`Cruise, tour, or terrain-follow hands-free`,flag:`flight-autopilot`},{id:`dig`,label:`Dig`,hint:`Carve terrain & rock strata`,flag:`digging`},{id:`draw`,label:`Draw`,hint:`Stamp motifs & wayfinding marks`,flag:`world-markings`},{id:`build`,label:`Build`,hint:`Place structures on the ring`,flag:`building`},{id:`world-lab`,label:`World Lab`,hint:`Switch ring geometry & 26 world generators`,flag:`world-lab`}]),Ed=new Set([`standard`,`left-hand`,`right-hand`]),Dd=[`stings`,`fauna`,`craft`,`footsteps`,`echoStones`],Od=[`ambience`,`soundscape`,`weather`],kd=16384,Ad=/^[a-z0-9-]+$/;function jd(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Md(e){return Number.isFinite(e)?Math.round(Math.max(Sd,Math.min(2,e))*20)/20:wd.lookSensitivity}function Nd(e,t=wd){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:wd;if(!e||typeof e!=`object`||Array.isArray(e))return n;let r=e,i=jd(r,`quality`),a=jd(r,`uiScale`),o=jd(r,`reducedMotion`),s=jd(r,`highContrast`),c=jd(r,`audioMuted`),l=jd(r,`masterVolume`),u=jd(r,`effectsVolume`),d=jd(r,`monoAudio`),f=jd(r,`lookSensitivity`),p=jd(r,`invertY`),m=jd(r,`holdToToggleInput`),h=jd(r,`oneHandedPreset`);return{quality:i===`low`||i===`high`?i:n.quality,uiScale:typeof a==`number`?H(a):n.uiScale,reducedMotion:typeof o==`boolean`?o:n.reducedMotion,highContrast:typeof s==`boolean`?s:n.highContrast,audioMuted:typeof c==`boolean`?c:n.audioMuted,masterVolume:typeof l==`number`?W(l):n.masterVolume,effectsVolume:typeof u==`number`?W(u):n.effectsVolume,monoAudio:typeof d==`boolean`?d:n.monoAudio,lookSensitivity:typeof f==`number`?Md(f):n.lookSensitivity,invertY:typeof p==`boolean`?p:n.invertY,holdToToggleInput:typeof m==`boolean`?m:n.holdToToggleInput,oneHandedPreset:typeof h==`string`&&Ed.has(h)?h:n.oneHandedPreset}}function Pd(e,t=`high`){let n=K(e),r={...wd,quality:t===`low`||t===`high`?t:`high`,uiScale:n.uiScale,reducedMotion:n.reducedMotion,highContrast:n.highContrast,monoAudio:n.monoAudio,effectsVolume:n.effectsGain,holdToToggleInput:!!n.holdToToggleInput,oneHandedPreset:n.oneHandedPreset??`standard`};if(!e)return r;try{let t=e.getItem(_d);return!t||t.length>kd?r:Nd(JSON.parse(t),r)}catch{return r}}function Fd(e,t){if(e)try{e.setItem(_d,JSON.stringify(t))}catch{}}function Id(e,t){return{...t,uiScale:e.uiScale,highContrast:e.highContrast,reducedMotion:e.reducedMotion,monoAudio:e.monoAudio,ambienceGain:e.masterVolume,effectsGain:e.effectsVolume,uiGain:e.masterVolume,holdToToggleInput:e.holdToToggleInput,oneHandedPreset:e.oneHandedPreset}}function Ld(e,t){if(!t||typeof t!=`object`)return!1;let n=W(e.masterVolume),r=W(e.effectsVolume),i=!1;try{let a=t.director;if(a&&typeof a==`object`){if(typeof a.setMasterVolume==`function`&&(a.setMasterVolume(n),i=!0),typeof a.setCategoryGain==`function`){for(let e of Od)a.setCategoryGain(e,n);for(let e of Dd)a.setCategoryGain(e,r);a.setCategoryGain(`ui`,n),i=!0}typeof a.setMono==`function`&&(a.setMono(!!e.monoAudio),i=!0)}typeof t.setMuted==`function`?(t.setMuted(!!e.audioMuted),i=!0):typeof a?.setMuted==`function`&&(a.setMuted(!!e.audioMuted),i=!0)}catch{}return i}function Rd(e){let{settings:t,api:n,doc:r,uiRoot:i,storage:a,applyQuality:o=!0}=e,s=Id(t,K(a));q(a,s),te(i,s),i&&(i.setAttribute(`data-aw-look-sensitivity`,Md(t.lookSensitivity).toFixed(2)),t.invertY?i.setAttribute(`data-aw-invert-y`,`true`):i.removeAttribute(`data-aw-invert-y`)),o&&n.setQuality?.(t.quality),n.setCraftReducedMotion?.(t.reducedMotion);let c=r.defaultView;if(Ld(t,c?.[bd]),typeof CustomEvent==`function`)try{r.dispatchEvent(new CustomEvent(O,{detail:s})),r.dispatchEvent(new CustomEvent(yd,{detail:t}))}catch{}}function zd(e,t,n){let r=typeof e==`string`&&e.startsWith(`/`)&&!e.startsWith(`//`)?e:`/`,i=typeof t==`string`?t:``,a=new URLSearchParams(i.startsWith(`?`)?i.slice(1):i),o=typeof n==`string`?n.trim().toLowerCase():``;if(!o||!Ad.test(o)){let e=a.toString();return e.length>0?`${r}?${e}`:r}let s=[];for(let e of a.getAll(`flags`))for(let t of e.split(`,`)){let e=t.trim();e.length!==0&&e.toLowerCase()!==`no-${o}`&&e.toLowerCase()!==`-${o}`&&(s.includes(e)||s.push(e))}s.some(e=>e.toLowerCase()===o)||s.push(o),a.set(`flags`,s.join(`,`));let c=a.toString();return c.length>0?`${r}?${c}`:r}function Bd(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;return n===`INPUT`||n===`TEXTAREA`||n===`SELECT`||typeof t.closest==`function`&&!!t.closest(`input, textarea, select, [contenteditable="true"]`)}function Vd(e){return e?!!(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`)||typeof e.querySelector==`function`&&e.querySelector(`.aw-ui.aw-clean, .aw-clean`)):!1}function Hd(e,t){if(!e)return!1;let n=`dialog[open], [aria-modal="true"]:not([hidden])`;if(typeof e.querySelectorAll==`function`){let r=e.querySelectorAll(n);if(r.length===0)return!1;if(t&&r.length>0&&r[r.length-1]!==t)return!0;for(let e=0;e<r.length;e+=1)if(r[e]!==t)return!0;return!1}if(typeof e.querySelector==`function`){let r=e.querySelector(n);return!!(r&&r!==t)}return!1}function Ud(e,t,n){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.code!==`Comma`&&e.key!==`,`||Bd(e.target??null)||Bd(t?.activeElement??null)||Vd(t)||Hd(t,n))}function Wd(e,t,n,r){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.key!==`Escape`&&e.code!==`Escape`||!t||r===xd||r!==t||Vd(t)||!n?.open||Hd(t,n))}var Gd=e({OPTIONS_CSS:()=>Kd,default:()=>Qd}),Kd=`
.aw-panel.aw-p-options {
  padding: 0;
  border-radius: 999px;
}
.aw-panel.aw-p-options[hidden],
html.aw-clean .aw-panel.aw-p-options,
body.aw-clean .aw-panel.aw-p-options,
.aw-clean .aw-panel.aw-p-options,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-options,
html.aw-clean dialog.aw-opt-dialog,
body.aw-clean dialog.aw-opt-dialog,
.aw-clean dialog.aw-opt-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-opt-dialog {
  display: none;
}
.aw-ui button.aw-opt-trigger,
button.aw-opt-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4em;
  min-width: 32px;
  min-height: 32px;
  padding: 0.34em 0.78em;
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  border-radius: 999px;
  background: #141b2a;
  color: #f4f7fc;
  font: 600 0.88em/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer;
}
.aw-ui button.aw-opt-trigger:hover:not(:disabled),
button.aw-opt-trigger:hover:not(:disabled) {
  background: #1e2940;
  border-color: var(--aw-accent, #ffc872);
}
.aw-ui button.aw-opt-trigger:focus-visible,
button.aw-opt-trigger:focus-visible,
.aw-ui button.aw-opt-btn:focus-visible,
button.aw-opt-btn:focus-visible,
.aw-ui button.aw-opt-chip:focus-visible,
button.aw-opt-chip:focus-visible,
.aw-ui button.aw-opt-launcher:focus-visible,
button.aw-opt-launcher:focus-visible,
.aw-opt-range:focus-visible {
  outline: 2px solid var(--aw-accent, #ffc872);
  outline-offset: 2px;
}
.aw-opt-glyph {
  font-size: 1em;
  line-height: 1;
}
dialog.aw-opt-dialog {
  pointer-events: auto;
  box-sizing: border-box;
  width: min(44em, calc(100dvw - 24px));
  max-height: calc(100dvh - 36px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1.05em 1.2em;
  border-radius: var(--aw-radius, 12px);
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  background: #0c121e;
  color: #f3f6fb;
  box-shadow: 0 20px 52px rgb(0 0 0 / 0.72);
}
dialog.aw-opt-dialog::backdrop {
  background: rgb(4 7 14 / 0.66);
}
/* dialog.aw-opt-dialog opens via showModal() in the top layer with max-height: calc(100dvh - 36px),
   so it must not shrink by 196-328px for underlying canvas-layer toasts, captions, or banner pills
   (which would crush the Options modal to ~62px tall on 844x390 landscape phones). */
.aw-opt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75em;
  margin-bottom: 0.8em;
}
.aw-opt-head > div {
  min-width: 0;
}
.aw-opt-title {
  margin: 0;
  font-size: 1.12em;
  font-weight: 700;
  color: #f8fafc;
}
.aw-opt-sub {
  margin: 0.18em 0 0;
  font-size: 0.84em;
  color: #cbd5e1;
}
.aw-opt-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18em, 100%), 1fr));
  gap: 0.72em;
}
.aw-opt-section {
  padding: 0.72em 0.82em;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: #121a2a;
  display: flex;
  flex-direction: column;
  gap: 0.56em;
}
.aw-opt-section-wide {
  grid-column: 1 / -1;
}
.aw-opt-section-title {
  margin: 0;
  font-size: 0.82em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #f8d288;
}
.aw-opt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65em;
  flex-wrap: wrap;
}
.aw-opt-label {
  font-size: 0.88em;
  font-weight: 600;
  color: #f1f5f9;
}
.aw-opt-value {
  font-size: 0.82em;
  color: #cbd5e1;
  font-variant-numeric: tabular-nums;
}
.aw-opt-group {
  display: inline-flex;
  align-items: center;
  gap: 0.32em;
  flex-wrap: wrap;
}
.aw-opt-slider-row {
  display: flex;
  flex-direction: column;
  gap: 0.28em;
}
.aw-opt-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-opt-range {
  width: 100%;
  accent-color: #f8d288;
  cursor: pointer;
}
.aw-ui button.aw-opt-btn,
button.aw-opt-btn,
.aw-ui button.aw-opt-chip,
button.aw-opt-chip {
  flex-shrink: 0;
  white-space: nowrap;
  min-width: 32px;
  min-height: 30px;
  padding: 0.26em 0.66em;
  border-radius: var(--aw-control-radius, 7px);
  border: 1px solid var(--aw-control-line, rgba(255, 255, 255, 0.28));
  background: #182235;
  color: #f8fafc;
  font: 600 0.82em/1.2 inherit;
  cursor: pointer;
}
.aw-ui button.aw-opt-btn:hover:not(:disabled),
button.aw-opt-btn:hover:not(:disabled),
.aw-ui button.aw-opt-chip:hover:not(:disabled),
button.aw-opt-chip:hover:not(:disabled) {
  background: #22304a;
  border-color: var(--aw-accent, #ffc872);
}
.aw-ui button.aw-opt-chip[aria-pressed="true"],
button.aw-opt-chip[aria-pressed="true"] {
  background: #f8d288;
  color: #0b1220;
  border-color: #f8d288;
}
.aw-ui button.aw-opt-chip[aria-pressed="true"]:hover:not(:disabled),
button.aw-opt-chip[aria-pressed="true"]:hover:not(:disabled) {
  background: #fde0a2;
  color: #0b1220;
  border-color: #fde0a2;
}
.aw-opt-launchers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11em, 1fr));
  gap: 0.45em;
}
.aw-ui button.aw-opt-launcher,
button.aw-opt-launcher {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  gap: 0.14em;
  min-height: 40px;
  padding: 0.45em 0.65em;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: #182235;
  color: #f8fafc;
  font: 600 0.83em/1.25 inherit;
  cursor: pointer;
}
.aw-ui button.aw-opt-launcher:hover:not(:disabled),
button.aw-opt-launcher:hover:not(:disabled) {
  background: #22304a;
  border-color: var(--aw-accent, #ffc872);
}
.aw-opt-launcher-hint {
  font-size: 0.85em;
  font-weight: 400;
  color: #cbd5e1;
}
.aw-opt-footer {
  margin-top: 0.85em;
  padding-top: 0.65em;
  border-top: 1px solid rgba(148, 163, 184, 0.24);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  flex-wrap: wrap;
}
.aw-opt-status {
  font-size: 0.8em;
  color: #cbd5e1;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-opt-trigger,
  button.aw-opt-trigger,
  .aw-ui button.aw-opt-btn,
  button.aw-opt-btn,
  .aw-ui button.aw-opt-chip,
  button.aw-opt-chip,
  .aw-ui button.aw-opt-launcher,
  button.aw-opt-launcher,
  dialog.aw-opt-dialog {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-opt-dialog,
  .aw-opt-section {
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-opt-title,
  .aw-opt-sub,
  .aw-opt-section-title,
  .aw-opt-label,
  .aw-opt-value,
  .aw-opt-launcher-hint,
  .aw-opt-status,
  .aw-opt-glyph {
    color: CanvasText;
  }
  .aw-ui button.aw-opt-trigger,
  button.aw-opt-trigger,
  .aw-ui button.aw-opt-btn,
  button.aw-opt-btn,
  .aw-ui button.aw-opt-chip,
  button.aw-opt-chip,
  .aw-ui button.aw-opt-launcher,
  button.aw-opt-launcher {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-opt-trigger:hover:not(:disabled),
  button.aw-opt-trigger:hover:not(:disabled),
  .aw-ui button.aw-opt-btn:hover:not(:disabled),
  button.aw-opt-btn:hover:not(:disabled),
  .aw-ui button.aw-opt-chip:hover:not(:disabled),
  button.aw-opt-chip:hover:not(:disabled),
  .aw-ui button.aw-opt-launcher:hover:not(:disabled),
  button.aw-opt-launcher:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ui button.aw-opt-chip[aria-pressed="true"],
  button.aw-opt-chip[aria-pressed="true"],
  .aw-ui button.aw-opt-chip[aria-pressed="true"]:hover:not(:disabled),
  button.aw-opt-chip[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-opt-trigger:disabled,
  button.aw-opt-trigger:disabled,
  .aw-ui button.aw-opt-btn:disabled,
  button.aw-opt-btn:disabled,
  .aw-ui button.aw-opt-chip:disabled,
  button.aw-opt-chip:disabled,
  .aw-ui button.aw-opt-launcher:disabled,
  button.aw-opt-launcher:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-opt-trigger:focus-visible,
  button.aw-opt-trigger:focus-visible,
  .aw-ui button.aw-opt-btn:focus-visible,
  button.aw-opt-btn:focus-visible,
  .aw-ui button.aw-opt-chip:focus-visible,
  button.aw-opt-chip:focus-visible,
  .aw-ui button.aw-opt-launcher:focus-visible,
  button.aw-opt-launcher:focus-visible,
  .aw-opt-range:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,qd=new WeakMap;function Jd(e){let t=qd.get(e);if(t)return t.refs+=1,()=>Yd(e);let n=e.createElement(`style`);return n.id=gd,n.textContent=Kd,(e.head??e.documentElement)?.appendChild(n),qd.set(e,{node:n,refs:1}),()=>Yd(e)}function Yd(e){let t=qd.get(e);if(t&&(--t.refs,t.refs<=0)){qd.delete(e);try{t.node.remove()}catch{}}}function Xd(e,t){if(e)return e;try{return t?.localStorage??null}catch{return null}}function Zd(e){return e.closest?.(`.aw-ui`)??e.parentElement??null}var Qd={id:hd,area:`top-right`,order:2,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=Xd(e.storage,a),s=i,c=!1,l=Jd(i),u=Pd(o,e.getQualityInfo?.().quality??`high`),d=t.mode,f=e.telemetry??!1,p=S(`aw-opt-title`),m=S(`aw-opt-master`),h=S(`aw-opt-effects`),g=S(`aw-opt-sens`),_=v(`button`,{type:`button`,class:`aw-opt-trigger`,"aria-label":`Options & Settings`,"aria-keyshortcuts":`,`,"aria-haspopup":`dialog`,"aria-expanded":`false`,title:`Options & Settings (,)`},v(`span`,{class:`aw-opt-glyph`,"aria-hidden":`true`},`⚙`),v(`span`,{},`Options`)),x=v(`button`,{type:`button`,class:`aw-opt-btn`,"aria-label":`Close Options & Settings`},`Close`),C=v(`button`,{type:`button`,class:`aw-opt-btn`,"data-opt-reset":`1`},`Reset Defaults`),w=v(`span`,{class:`aw-opt-status`,"aria-live":`polite`},``),T=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-quality":`high`},`High`),E=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-quality":`low`},`Low`),D=Cd.map(e=>v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-scale":String(e)},`${Math.round(e*100)}%`)),O=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`reducedMotion`},`Off`),k=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`highContrast`},`Off`),A=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`telemetry`},f?`On`:`Off`),j=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`audioMuted`},`Off`),M=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`monoAudio`},`Off`),N=v(`span`,{class:`aw-opt-value`},`85%`),P=v(`input`,{id:m,type:`range`,class:`aw-opt-range`,min:`0`,max:`100`,step:`5`,value:String(Math.round(u.masterVolume*100)),"aria-label":`Master Volume`}),F=v(`span`,{class:`aw-opt-value`},`85%`),I=v(`input`,{id:h,type:`range`,class:`aw-opt-range`,min:`0`,max:`100`,step:`5`,value:String(Math.round(u.effectsVolume*100)),"aria-label":`Effects Volume`}),L=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-mode":`walk`},`Walk`),R=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-mode":`fly`},`Fly`),z=v(`span`,{class:`aw-opt-value`},`1.00x`),B=v(`input`,{id:g,type:`range`,class:`aw-opt-range`,min:`50`,max:`200`,step:`5`,value:String(Math.round(u.lookSensitivity*100)),"aria-label":`Look Sensitivity`}),V=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`invertY`},`Off`),H=v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-toggle":`holdToToggleInput`},`Off`),U=[{id:`standard`,label:`Standard`},{id:`left-hand`,label:`Left`},{id:`right-hand`,label:`Right`}],W=U.map(e=>v(`button`,{type:`button`,class:`aw-opt-chip`,"data-opt-preset":e.id},e.label)),G=Td.map(e=>v(`button`,{type:`button`,class:`aw-opt-launcher`,"data-opt-launch":e.id},v(`span`,{},e.label),v(`span`,{class:`aw-opt-launcher-hint`},e.hint))),ee=v(`section`,{class:`aw-opt-section`,"data-opt-section":`graphics`},v(`h3`,{class:`aw-opt-section-title`},`Graphics & Display`),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Render Quality`),v(`div`,{class:`aw-opt-group`},T,E)),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`UI Scale`),v(`div`,{class:`aw-opt-group`},...D)),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Reduced Motion`),O),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`High Contrast`),k),...e.setTelemetryConsent?[v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Diagnostics Telemetry`),A)]:[]),K=v(`section`,{class:`aw-opt-section`,"data-opt-section":`audio`},v(`h3`,{class:`aw-opt-section-title`},`Audio`),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Mute All Audio`),j),v(`div`,{class:`aw-opt-slider-row`},v(`div`,{class:`aw-opt-slider-head`},v(`label`,{class:`aw-opt-label`,for:m},`Master Volume`),N),P),v(`div`,{class:`aw-opt-slider-row`},v(`div`,{class:`aw-opt-slider-head`},v(`label`,{class:`aw-opt-label`,for:h},`Effects Volume`),F),I),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Mono Audio`),M)),q=v(`section`,{class:`aw-opt-section aw-opt-section-wide`,"data-opt-section":`controls`},v(`h3`,{class:`aw-opt-section-title`},`Controls & Flight`),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Movement Mode`),v(`div`,{class:`aw-opt-group`},L,R)),v(`div`,{class:`aw-opt-slider-row`},v(`div`,{class:`aw-opt-slider-head`},v(`label`,{class:`aw-opt-label`,for:g},`Look Sensitivity`),z),B),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Invert Look Y`),V),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Toggle Sprint & Survey`),H),v(`div`,{class:`aw-opt-row`},v(`span`,{class:`aw-opt-label`},`Keyboard Layout`),v(`div`,{class:`aw-opt-group`},...W))),te=v(`section`,{class:`aw-opt-section aw-opt-section-wide`,"data-opt-section":`launchers`},v(`h3`,{class:`aw-opt-section-title`},`Quick Launch`),v(`div`,{class:`aw-opt-launchers`},...G)),J=v(`dialog`,{class:`aw-opt-dialog`,"aria-labelledby":p,hidden:!0},v(`div`,{class:`aw-opt-head`},v(`div`,{},v(`h2`,{id:p,class:`aw-opt-title`},`Options & Settings`),v(`p`,{class:`aw-opt-sub`},`Graphics, audio, controls, and quick launchers — saved automatically.`)),x),v(`div`,{class:`aw-opt-grid`},ee,K,q,te),v(`footer`,{class:`aw-opt-footer`},w,C)),Y=()=>{b(T,`aria-pressed`,u.quality===`high`?`true`:`false`),b(E,`aria-pressed`,u.quality===`low`?`true`:`false`);for(let e=0;e<D.length;e+=1){let t=D[e],n=Cd[e]??1;t&&b(t,`aria-pressed`,Math.abs(u.uiScale-n)<.01?`true`:`false`)}b(O,`aria-pressed`,u.reducedMotion?`true`:`false`),y(O,u.reducedMotion?`On`:`Off`),b(k,`aria-pressed`,u.highContrast?`true`:`false`),y(k,u.highContrast?`On`:`Off`),b(A,`aria-pressed`,f?`true`:`false`),y(A,f?`On`:`Off`),b(j,`aria-pressed`,u.audioMuted?`true`:`false`),y(j,u.audioMuted?`Muted`:`Off`),b(M,`aria-pressed`,u.monoAudio?`true`:`false`),y(M,u.monoAudio?`On`:`Off`),P.value=String(Math.round(u.masterVolume*100)),y(N,`${Math.round(u.masterVolume*100)}%`),I.value=String(Math.round(u.effectsVolume*100)),y(F,`${Math.round(u.effectsVolume*100)}%`),b(L,`aria-pressed`,d===`walk`?`true`:`false`),b(R,`aria-pressed`,d===`fly`?`true`:`false`),B.value=String(Math.round(u.lookSensitivity*100)),y(z,`${u.lookSensitivity.toFixed(2)}x`),b(V,`aria-pressed`,u.invertY?`true`:`false`),y(V,u.invertY?`On`:`Off`),b(H,`aria-pressed`,u.holdToToggleInput?`true`:`false`),y(H,u.holdToToggleInput?`On`:`Off`);for(let e=0;e<W.length;e+=1){let t=W[e],n=U[e];t&&b(t,`aria-pressed`,u.oneHandedPreset===n?.id?`true`:`false`)}},X=(t,r,a=!0)=>{c||(u={...u,...t},Fd(o,u),Rd({settings:u,api:e,doc:i,uiRoot:Zd(n),storage:o,applyQuality:a}),Y(),r&&y(w,r))},Z=e=>{b(_,`aria-expanded`,e?`true`:`false`)},Q,ne=()=>{Q?.(),Q=void 0},re=()=>{if(c||J.open)return;e.exitPointerLock?.(),e.releaseGameInput?.();let t=e.getQualityInfo?.().quality;t&&t!==u.quality&&(u={...u,quality:t}),!Q&&typeof e.subscribeQuality==`function`&&(Q=e.subscribeQuality(e=>{c||e.quality!==u.quality&&(u={...u,quality:e.quality},Y())})),Y(),J.hidden=!1;try{typeof J.showModal==`function`?J.showModal():J.setAttribute(`open`,``)}catch{J.setAttribute(`open`,``)}Z(!0)},$=(e=!1)=>{if(ne(),!J.open)J.hidden=!0;else{try{typeof J.close==`function`?J.close():J.removeAttribute(`open`)}catch{J.removeAttribute(`open`)}if(J.hidden=!0,Z(!1),e&&!c)try{_.focus()}catch{}}},ie=t=>{if(!c){if($(!1),t.id===`help`)typeof CustomEvent==`function`&&i.dispatchEvent(new CustomEvent(`arcward:open-help`,{detail:{open:!0}}));else{if(t.flag){let e=i.querySelector(`[data-aw-launcher="${t.flag}"]`);if(e&&!e.closest(`[hidden]`)){e.click();return}}if(t.id===`world-lab`){let e=i.querySelector(`.aw-p-world-lab button`);if(e&&!e.closest(`[hidden]`)){e.click();return}}if(t.id===`craft`){let e=i.querySelector(`.aw-p-craft button`);if(e&&!e.closest(`[hidden]`)){e.click();return}}if(t.id===`autopilot`){let e=i.querySelector(`[data-autopilot-toggle]`);if(e&&!e.closest(`[hidden]`)){e.click();return}}if(t.flag){let n=zd(a?.location?.pathname??`/`,a?.location?.search??``,t.flag);typeof e.navigate==`function`?e.navigate(n):a?.location&&typeof a.location.assign==`function`&&a.location.assign(n),r(`Opening ${t.label}`)}}}},ae=()=>{J.open?$(!1):re()},oe=()=>$(!0),se=()=>{X({...wd},`Defaults restored`),r(`Options reset to defaults`)},ce=()=>X({quality:`high`},`Quality: High`),le=()=>X({quality:`low`},`Quality: Low`),ue=()=>X({reducedMotion:!u.reducedMotion},u.reducedMotion?`Reduced motion off`:`Reduced motion on`,!1),de=()=>X({highContrast:!u.highContrast},u.highContrast?`High contrast off`:`High contrast on`,!1),fe=()=>{f=!f,Y(),e.setTelemetryConsent?.(f),y(w,f?`Telemetry enabled`:`Telemetry paused`)},pe=()=>X({audioMuted:!u.audioMuted},u.audioMuted?`Audio unmuted`:`Audio muted`,!1),me=()=>X({monoAudio:!u.monoAudio},u.monoAudio?`Stereo audio`:`Mono audio on`,!1),he=()=>{let e=Number(P.value);X({masterVolume:Number.isFinite(e)?e/100:.85},void 0,!1)},ge=()=>{let e=Number(I.value);X({effectsVolume:Number.isFinite(e)?e/100:.85},void 0,!1)},_e=()=>{d=`walk`,e.setMode(`walk`),Y(),y(w,`Mode: Walk`)},ve=()=>{d=`fly`,e.setMode(`fly`),Y(),y(w,`Mode: Fly`)},ye=()=>{let e=Number(B.value);X({lookSensitivity:Md(Number.isFinite(e)?e/100:1)},void 0,!1)},be=()=>X({invertY:!u.invertY},u.invertY?`Standard look Y`:`Inverted look Y`,!1),xe=()=>X({holdToToggleInput:!u.holdToToggleInput},u.holdToToggleInput?`Hold to sprint/survey`:`Toggle sprint/survey on`,!1),Se=e=>{if(e.target!==J)return;let t=J.getBoundingClientRect();(e.clientX<t.left||e.clientX>t.right||e.clientY<t.top||e.clientY>t.bottom)&&$(!0)},Ce=e=>{e.preventDefault(),$(!0)},we=()=>{ne(),J.hidden=!0,Z(!1)},Te=e=>{c||(Wd(e,i,J,s)?(e.preventDefault(),e.stopPropagation?.(),$(!0)):Ud(e,i,J)&&(e.preventDefault(),J.open?$(!0):re()))},Ee=e=>{if(c)return;let t=e.detail;t&&typeof t.open==`boolean`?t.open?re():$(!1):re()},De=D.map((e,t)=>{let n=Cd[t]??1,r=()=>X({uiScale:n},`UI scale ${Math.round(n*100)}%`,!1);return e.addEventListener(`click`,r),{btn:e,fn:r}}),Oe=W.flatMap((e,t)=>{let n=U[t];if(!n)return[];let r=()=>X({oneHandedPreset:n.id},`Keyboard layout: ${n.label}`,!1);return e.addEventListener(`click`,r),[{btn:e,fn:r}]}),ke=G.flatMap((e,t)=>{let n=Td[t];if(!n)return[];let r=()=>ie(n);return e.addEventListener(`click`,r),[{btn:e,fn:r}]});_.addEventListener(`click`,ae),x.addEventListener(`click`,oe),C.addEventListener(`click`,se),T.addEventListener(`click`,ce),E.addEventListener(`click`,le),O.addEventListener(`click`,ue),k.addEventListener(`click`,de),A.addEventListener(`click`,fe),j.addEventListener(`click`,pe),M.addEventListener(`click`,me),P.addEventListener(`input`,he),I.addEventListener(`input`,ge),L.addEventListener(`click`,_e),R.addEventListener(`click`,ve),B.addEventListener(`input`,ye),V.addEventListener(`click`,be),H.addEventListener(`click`,xe),J.addEventListener(`click`,Se),J.addEventListener(`cancel`,Ce),J.addEventListener(`close`,we),i.addEventListener(vd,Ee),a?.addEventListener(`keydown`,Te,!0),n.append(_,J),Y();let Ae=!1;if(o)try{Ae=!!o.getItem(_d)}catch{Ae=!1}return Ae&&Rd({settings:u,api:e,doc:i,uiRoot:Zd(n),storage:o,applyQuality:!1}),{render(e){c||(e.size===0||e.has(`mode`))&&(d=t.mode,b(L,`aria-pressed`,d===`walk`?`true`:`false`),b(R,`aria-pressed`,d===`fly`?`true`:`false`))},destroy(){if(!c){c=!0,s=xd,ne(),J.open&&$(!1),_.removeEventListener(`click`,ae),x.removeEventListener(`click`,oe),C.removeEventListener(`click`,se),T.removeEventListener(`click`,ce),E.removeEventListener(`click`,le),O.removeEventListener(`click`,ue),k.removeEventListener(`click`,de),A.removeEventListener(`click`,fe),j.removeEventListener(`click`,pe),M.removeEventListener(`click`,me),P.removeEventListener(`input`,he),I.removeEventListener(`input`,ge),L.removeEventListener(`click`,_e),R.removeEventListener(`click`,ve),B.removeEventListener(`input`,ye),V.removeEventListener(`click`,be),H.removeEventListener(`click`,xe);for(let e of De)e.btn.removeEventListener(`click`,e.fn);for(let e of Oe)e.btn.removeEventListener(`click`,e.fn);for(let e of ke)e.btn.removeEventListener(`click`,e.fn);J.removeEventListener(`click`,Se),J.removeEventListener(`cancel`,Ce),J.removeEventListener(`close`,we),i.removeEventListener(vd,Ee),a?.removeEventListener(`keydown`,Te,!0),l?.(),l=null}}}}},$d=65536,ef=34e37,tf=class{capacity;buf;start=0;length=0;constructor(e){this.capacity=Number.isFinite(e)&&e>=1?Math.min(Math.floor(e),$d):1,this.buf=new Float32Array(this.capacity)}push(e){!Number.isFinite(e)||e<0||e>ef||(this.length<this.capacity?(this.buf[(this.start+this.length)%this.capacity]=e,this.length++):(this.buf[this.start]=e,this.start=(this.start+1)%this.capacity))}clear(){this.start=0,this.length=0}at(e){if(!Number.isFinite(e))return 0;let t=Math.floor(e);return t<0||t>=this.length?0:this.buf[(this.start+t)%this.capacity]??0}stats(){let e=0,t=0;for(let n=0;n<this.length;n++){let r=this.at(n);e+=r,r>t&&(t=r)}return{count:this.length,mean:this.length>0?e/this.length:0,max:t}}};function nf(e,t){return`${e}\u0000${t}`}var rf=15e3,af=15e4,of=4096;function sf(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function cf(e,t){if(e.length<=t)return e;let n=t>0&&e.charCodeAt(t-1)>=55296&&e.charCodeAt(t-1)<=56319?t-1:t;return e.slice(0,n)}function lf(e){if(typeof e!=`string`)return null;let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n]??``)}let n=cf(t.trim(),32);return n.length>0?n:null}function uf(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||t<=0)return`ok`;let n=e/t;return n>1?`over`:n>.8?`warn`:`ok`}function df(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||t<=0)return`ok`;let n=e/t;return n>1.5?`over`:n>1.1?`warn`:`ok`}function ff(e,t,n){return e===`render.interval`?df(t,n):uf(t,n)}var pf=class{hists=new Map;counts=new Map;adapter=null;quality=null;add(e){if(!Array.isArray(e))return!1;let t=!1;for(let n of e){if(!n||typeof n!=`object`||Array.isArray(n))continue;let e=n,r=sf(e,`k`);if(r===`event`){let t=sf(e,`d`),n=t&&typeof t==`object`&&!Array.isArray(t)?t:null,r=sf(e,`n`);if(r===`gpu`&&n)this.adapter={...n};else if((r===`quality.start`||r===`quality.scale`||r===`quality.refresh`)&&n){let e=lf(Object.hasOwn(n,`quality`)?n.quality:Object.hasOwn(n,`tier`)?n.tier:void 0);e!==null&&(this.quality=e)}continue}if(r!==`hist`&&r!==`count`)continue;let i=sf(e,`n`),o=sf(e,`th`),s=sf(e,`t`);if(typeof i!=`string`||typeof o!=`string`||typeof s!=`number`||!Number.isFinite(s))continue;let c=a(r,i,o);if(c===null)continue;let l=nf(o,i);if(r===`hist`){let n=sf(e,`count`),r=sf(e,`p50`),a=sf(e,`p95`),u=sf(e,`p99`),d=sf(e,`max`);if(typeof n!=`number`||!Number.isFinite(n)||n<0||typeof r!=`number`||!Number.isFinite(r)||typeof a!=`number`||!Number.isFinite(a)||typeof u!=`number`||!Number.isFinite(u)||typeof d!=`number`||!Number.isFinite(d)||!this.hists.has(l)&&this.hists.size>=512)continue;this.hists.set(l,{th:o,n:i,t:s,count:n,p50:r,p95:a,p99:u,max:d,cls:c}),t=!0}else if(c.group===`counter`){let n=sf(e,`v`);if(typeof n!=`number`||!Number.isFinite(n)||!this.counts.has(l)&&this.counts.size>=512)continue;this.counts.set(l,{th:o,n:i,t:s,v:n,bytes:c.bytes}),t=!0}}return t}nextPruneTime(){let e=1/0;for(let t of this.hists.values()){let n=t.t+rf;n<e&&(e=n)}for(let t of this.counts.values()){let n=t.t+(t.bytes?af:rf);n<e&&(e=n)}return e}prune(e){if(Number.isFinite(e)){for(let[t,n]of this.hists)e-n.t>15e3&&this.hists.delete(t);for(let[t,n]of this.counts){let r=n.bytes?af:rf;e-n.t>r&&this.counts.delete(t)}}}},mf=(e,t)=>e.label.localeCompare(t.label)||(e.key??``).localeCompare(t.key??``);function hf(e){return e.n===`ui.update`?`ui`:e.n===`render.interval`?`frame interval`:e.th}function gf(e,t){e.prune(t);let n={threads:[],passes:[],phases:[],counters:[]};for(let[t,r]of e.hists){let e=r.cls;if(e.group===`counter`)continue;let i=n=>{let i=h[e.budget];return{key:t,label:n,p50:r.p50,p95:r.p95,budget:i,status:ff(r.n,r.p95,i)}};e.group===`thread`?n.threads.push(i(hf(r))):e.group===`gpuPass`?n.passes.push(i(e.pass)):e.group===`renderPhase`&&n.phases.push(i(e.phase))}for(let t of e.counts.values())n.counters.push({label:t.th===`main`?t.n:`${t.n} (${t.th})`,value:t.v,bytes:t.bytes});return n.threads.sort(mf),n.passes.sort(mf),n.phases.sort(mf),n.counters.sort(mf),n}function _f(e,t){let n=t?.address,r=n&&typeof n==`object`&&!Array.isArray(n)?i(n):`/`,a=e?.origin??globalThis.location?.origin;if(typeof a!=`string`||a.length===0)return r;try{let e=new URL(a);return e.protocol!==`http:`&&e.protocol!==`https:`?r:new URL(r,e.origin).href}catch{return r}}function vf(e){if(typeof e!=`string`||e.length===0||e.length>of)return null;try{let t=new URLSearchParams(e);return lf(t.get(`quality`)??t.get(`q`))}catch{return null}}function yf(e,t,n,r,i,a){e.prune(i);let o=Object.create(null),s=[...e.hists.values()].sort((e,t)=>e.n.localeCompare(t.n)||e.th.localeCompare(t.th));for(let e of s){let t=e.cls;if(t.group===`counter`)continue;let n=h[t.budget],r=Object.hasOwn(o,e.n)?`${e.n} (${e.th})`:e.n;o[r]={th:e.th,n:e.n,count:e.count,p50:e.p50,p95:e.p95,p99:e.p99,max:e.max,budgetMs:n,status:ff(e.n,e.p95,n)}}let c=Object.create(null),l=[...e.counts.values()].sort((e,t)=>e.n.localeCompare(t.n)||e.th.localeCompare(t.th));for(let e of l){let t=e.th===`main`&&!Object.hasOwn(c,e.n)?e.n:`${e.n} (${e.th})`;c[t]={th:e.th,n:e.n,value:e.v,bytes:e.bytes}}typeof a==`number`&&Number.isFinite(a)&&a>=0&&(c[`mem.jsHeap.main`]={th:`main`,n:`mem.jsHeap.main`,value:a,bytes:!0});let u=r.stats();return{capturedAt:new Date(Number.isFinite(i)&&Math.abs(i)<=864e13?i:Date.now()).toISOString(),url:_f(n,t),adapter:e.adapter?{...e.adapter}:null,quality:e.quality??vf(globalThis.location?.search),mainThread:{count:u.count,meanMs:u.mean,maxMs:u.max},histograms:o,counters:c}}function bf(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function xf(e,t){if(e.length<=t)return e;let n=t>0&&e.charCodeAt(t-1)>=55296&&e.charCodeAt(t-1)<=56319?t-1:t;return e.slice(0,n)}function Sf(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;let t=e,n=bf(t,`width`),r=bf(t,`height`),i=bf(t,`quality`),a=typeof n==`number`&&Number.isFinite(n)?Math.round(n):0,o=typeof r==`number`&&Number.isFinite(r)?Math.round(r):0,s=typeof i==`string`?i:``,c=``;for(let e=0;e<s.length;e++){let t=s.charCodeAt(e);t<32||t>=127&&t<=159||(c+=s[e]??``)}return c=xf(c.trim(),32),a>0&&o>0?c?`${a}×${o} · ${c}`:`${a}×${o}`:c}var Cf=e({GRAPH_FRAMES:()=>120,PERF_HUD_CSS:()=>Of,PERF_HUD_STYLE_ID:()=>Df,default:()=>zf}),wf=50,Tf=[{id:`high`,label:`High`},{id:`low`,label:`Low`}],Ef={ok:{sym:`✓`,text:`OK`,phrase:`within budget`},warn:{sym:`▲`,text:`WARN`,phrase:`near budget`},over:{sym:`✕`,text:`OVER`,phrase:`over budget`}},Df=`aw-perf-hud-style`,Of=`
.aw-panel.aw-p-perf-hud[hidden],
html.aw-clean .aw-panel.aw-p-perf-hud,
body.aw-clean .aw-panel.aw-p-perf-hud,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-perf-hud,
.aw-ui.aw-clean .aw-panel.aw-p-perf-hud,
.aw-clean .aw-panel.aw-p-perf-hud {
  display: none;
}
.aw-p-perf-hud button:focus-visible,
.aw-p-perf-hud input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-perf-hud,
  .aw-p-perf-hud * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-perf-hud,
  .aw-p-perf-hud .aw-hud,
  .aw-p-perf-hud .aw-hud-inspect,
  .aw-p-perf-hud .aw-bar,
  .aw-p-perf-hud .aw-badge {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-perf-hud .aw-bar > i {
    background: Highlight;
  }
  .aw-p-perf-hud .aw-bar > b {
    background: CanvasText;
    opacity: 1;
  }
  .aw-p-perf-hud .aw-bar-row.aw-selected .aw-name {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-perf-hud button,
  .aw-p-perf-hud button:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-perf-hud button[aria-pressed="true"],
  .aw-p-perf-hud button[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-perf-hud button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-perf-hud input.aw-link {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-p-perf-hud input.aw-link::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-p-perf-hud button:focus-visible,
  .aw-p-perf-hud input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,kf=new WeakMap;function Af(e){let t=kf.get(e)??0;kf.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-perf-hud-style`))return;let r=e.createElement(`style`);r.id=Df,r.textContent=Of,n.append(r)}function jf(e){let t=kf.get(e)??0,n=Math.max(0,t-1);n===0?(kf.delete(e),e.getElementById(Df)?.remove()):kf.set(e,n)}function Mf(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}function Nf(e,t,n,r,i,a,o){let s=globalThis.devicePixelRatio,c=Number.isFinite(s)&&s>0?s:1;if(!Number.isFinite(n)||!Number.isFinite(r))return i;let l=Math.round(n*c),u=Math.round(r*c);if(l<=0||u<=0)return i;e.width!==l&&(e.width=l),e.height!==u&&(e.height=u);let d=i??e.getContext(`2d`);if(!d)return null;d.clearRect(0,0,l,u);let f=Number.isFinite(o)&&o>0?o:0,p=a!==null&&a.length>0,m=e=>u-Math.min(e,wf)/wf*u;d.fillStyle=`rgba(255,255,255,0.22)`,d.fillRect(0,Math.round(m(h.total)),l,Math.max(1,c)),d.fillRect(0,Math.round(m(h.total*2)),l,Math.max(1,c));let g=t.capacity,_=l/g,v=Math.max(1,_-c*.5),y=``;d.globalAlpha=p?.38:1;for(let e=0;e<t.length;e++){let n=t.at(e);if(!Number.isFinite(n))continue;let r=n>h.total*2?`#ff8f8f`:n>h.total*1.1?`#ffb866`:`#86e0a2`;r!==y&&(d.fillStyle=r,y=r);let i=m(n);d.fillRect((g-t.length+e)*_,i,v,u-i)}if(d.globalAlpha=1,p&&a){let{max:e}=a.stats(),t=Math.max(f>0?f*1.4:1,e*1.15,.5),n=e=>Math.max(c,Math.min(u-c,u-Math.min(e,t)/t*u));f>0&&(d.fillStyle=`rgba(124, 196, 255, 0.45)`,d.fillRect(0,Math.round(n(f)),l,Math.max(1,c))),d.strokeStyle=`#7cc4ff`,d.lineWidth=Math.max(1.5,c*1.5),d.beginPath();let r=a.length,i=a.capacity-r,o=0,s=0;for(let e=0;e<r;e++){let t=(i+e+.5)*_,r=n(a.at(e));e===0?d.moveTo(t,r):d.lineTo(t,r),o=t,s=r}r>1&&d.stroke(),d.fillStyle=`#7cc4ff`,d.beginPath(),d.arc(o,s,Math.max(2,c*2),0,Math.PI*2),d.fill()}return d}function Pf(e){let t=v(`div`,{class:`aw-bars`});return{root:v(`div`,{},v(`div`,{class:`aw-sub`},e),t),grid:t,rows:new Map}}function Ff(e,t,n){let r=v(`button`,{type:`button`,class:`aw-name`,"aria-pressed":`false`,title:`Inspect ${t} sparkline`},t),i=v(`i`),a=v(`b`),o=v(`div`,{class:`aw-bar`,role:`meter`,"aria-label":t,"aria-valuemin":`0`},i,a),s=v(`span`,{class:`aw-bar-val`}),c=v(`span`,{class:`aw-badge-sym`,"aria-hidden":`true`}),l=v(`span`,{class:`aw-badge-txt`}),u=v(`span`,{class:`aw-sr-only`}),d=v(`span`,{class:`aw-badge`},c,l,u),f=v(`div`,{class:`aw-bar-row`,"data-metric":t,"data-key":e},r,o,s,d);return f.addEventListener(`click`,()=>{n(f.dataset.key??e)}),{row:f,name:r,bar:o,fill:i,p50:a,value:s,badge:d,badgeSym:c,badgeTxt:l,badgeSr:u,label:t,p50Ms:0,p95Ms:0,budgetMs:0,fillPct:``,p50Pct:``,title:``,valText:``,budgetStr:``,clampedStr:``,valuetext:``,status:null,selected:!1,stamp:0}}var If=0;function Lf(e,t,n,r){let{grid:i,rows:a}=e,o=++If;for(let e=0;e<t.length;e++){let s=t[e];if(!s)continue;let c=a.get(s.key);c||(c=Ff(s.key,s.label,r),a.set(s.key,c)),c.stamp=o,c.p50Ms=s.p50,c.p95Ms=s.p95,c.budgetMs=s.budget;let l=s.key===n;c.selected!==l&&(c.selected=l,c.row.classList.toggle(`aw-selected`,l),c.name.setAttribute(`aria-pressed`,l?`true`:`false`));let u=s.status,d=Ef[u];c.status!==u&&(c.status=u,c.bar.classList.toggle(`aw-over`,u===`over`),c.bar.classList.toggle(`aw-near`,u===`warn`),c.badge.dataset.status=u,y(c.badgeSym,d.sym),y(c.badgeTxt,d.text),y(c.badgeSr,` (${d.phrase})`));let f=s.budget>0?s.p95/s.budget:0,p=`${Math.min(100,Math.max(0,f*100)).toFixed(1)}%`;c.fillPct!==p&&(c.fillPct=p,c.fill.style.width=p);let m=s.budget>0?s.p50/s.budget:0,h=`${Math.min(100,Math.max(0,m*100)).toFixed(1)}%`;c.p50Pct!==h&&(c.p50Pct=h,c.p50.style.left=h);let g=ge(s.p95),_=ge(s.budget),v=`p50 ${ge(s.p50)}, p95 ${g}, budget ${_} (${d.phrase})`;c.title!==v&&(c.title=v,c.bar.title=v);let b=String(s.budget);c.budgetStr!==b&&(c.budgetStr=b,c.bar.setAttribute(`aria-valuemax`,b));let x=(s.budget>0?Math.min(s.budget,Math.max(0,s.p95)):0).toFixed(2);c.clampedStr!==x&&(c.clampedStr=x,c.bar.setAttribute(`aria-valuenow`,x));let S=`${g} of ${_} (${d.phrase})`;c.valuetext!==S&&(c.valuetext=S,c.bar.setAttribute(`aria-valuetext`,S)),c.valText!==g&&(c.valText=g,c.value.textContent=g),i.children[e]!==c.row&&i.insertBefore(c.row,i.children[e]??null)}if(a.size>t.length)for(let[e,t]of a)t.stamp!==o&&(t.row.remove(),a.delete(e))}function Rf(e,t,n){let r=++If;for(let i=0;i<n.length;i++){let a=n[i];if(!a)continue;let o=t.get(a.label);o||(o={dt:v(`dt`,{},a.label),dd:v(`dd`),text:``,stamp:r},t.set(a.label,o)),o.stamp=r,o.text!==a.text&&(o.text=a.text,o.dd.textContent=a.text);let s=i*2;e.children[s]!==o.dt&&e.insertBefore(o.dt,e.children[s]??null);let c=s+1;e.children[c]!==o.dd&&e.insertBefore(o.dd,e.children[c]??null)}if(t.size>n.length)for(let[e,n]of t)n.stamp!==r&&(n.dt.remove(),n.dd.remove(),t.delete(e))}var zf={id:`perf-hud`,area:`top-right`,order:20,toggled:!0,mount({api:e,state:t,el:n,toast:r,invalidate:i}){let a=n.ownerDocument,o=new tf(120),s=new pf,c=v(`button`,{type:`button`,class:`aw-hud-copy`,title:`Copy performance snapshot JSON`},`Copy JSON`),l=v(`div`,{class:`aw-hud-head`},v(`h2`,{},`Performance`),c),u=e=>{try{r(e)}catch{}},d=()=>{try{i()}catch{}},f=()=>{try{return e.getQualityInfo?.()??null}catch{return null}},p=f(),m=``,h=null,g=null,_=[],x=null,S=()=>{if(!g)return;let e=Sf(p);m!==e&&(m=e,y(g,e));let t=p?.quality??null;if(h!==t){h=t;for(let e of _)b(e.btn,`aria-pressed`,String(t===e.id))}};if(e.getQualityInfo||e.subscribeQuality||e.setQuality){g=v(`span`,{class:`aw-hud-res`,"data-role":`quality-res`,"aria-live":`off`,title:`Active WebGPU backing framebuffer resolution and quality tier`});let t=[g];if(e.setQuality){let n=e.setQuality,r=v(`div`,{class:`aw-hud-tier`,role:`group`,"aria-label":`Render quality`},...Tf.map(e=>{let t=v(`button`,{type:`button`,"data-quality":e.id,"aria-pressed":`false`,title:`Switch render quality to ${e.label} (?q=${e.id})`},e.label);return t.addEventListener(`click`,r=>{if(L)return;r.detail>0&&t.blur();let i=p?.quality;if(i!==e.id){try{n(e.id)}catch{}p?.quality===i&&(p=p?{...p,quality:e.id}:{quality:e.id,width:0,height:0,dpr:1},S()),u(`Render quality · ${e.label}`)}}),_.push({id:e.id,btn:t}),t}));t.push(r)}x=v(`div`,{class:`aw-hud-quality`,"data-role":`quality-bar`},...t),S()}let C=v(`canvas`,{"aria-hidden":`true`}),w=v(`div`,{class:`aw-hud-summary`,role:`status`,"aria-live":`off`}),T=v(`div`,{class:`aw-hud-inspect`,hidden:!0}),E=v(`input`,{type:`text`,readonly:!0,class:`aw-link`,"aria-label":`Performance snapshot JSON`,hidden:!0}),D=Pf(`Threads`),O=Pf(`GPU passes`),k=Pf(`Render phases`),A=v(`dl`,{class:`aw-facts`}),j=new Map,M=v(`div`,{class:`aw-hud`},l,...x?[x]:[],C,w,T,E,D.root,O.root,k.root,A);n.append(M);let N=0,P=0,F=!1,I=!1,L=!1,R=()=>{L||I||(I=!0,Af(a))},z;try{z=e.subscribeQuality?.(e=>{L||(p=e,S())})}catch{z=void 0}let B,V,H=0,U=0,W=null,G=!0,ee=1/0,K=``,q=``,te=[],J=null,Y=null,X=``,Z=0,Q=0,ne=()=>{W??=C.getContext(`2d`)},re=()=>{if(J===null||!Y||Y.length===0){T.hidden||=!0,q!==``&&(q=``,T.textContent=``);return}let e=Y.length,t=Y.at(e-1),n=Q>0?` · budget ${ge(Q)}`:``,r=`Inspecting ${X}: p95 ${ge(t)} · p50 ${ge(Z)}${n} (${e} ${e===1?`sample`:`samples`})`;T.hidden&&=!1,q!==r&&(q=r,T.textContent=r)},$=()=>{for(let e of[D,O,k])for(let[t,n]of e.rows){let e=t===J;n.selected!==e&&(n.selected=e,n.row.classList.toggle(`aw-selected`,e),n.name.setAttribute(`aria-pressed`,e?`true`:`false`)),e&&(X=n.label,Z=n.p50Ms,Q=n.budgetMs)}re()},ie=e=>{if(!L){if(J===e)J=null,Y?.clear(),X=``,Z=0,Q=0,$(),d();else{J=e,Y??=new tf(120),Y.clear();for(let t of[D,O,k]){let n=t.rows.get(e);if(n){X=n.label,Z=n.p50Ms,Q=n.budgetMs,Y.push(n.p95Ms);break}}if(Y.length===0){let t=s.hists.get(e);t&&(X=t.n,Z=t.p50,Y.push(t.p95))}$(),d()}}};E.addEventListener(`blur`,()=>{L||(E.hidden=!0)}),E.addEventListener(`keydown`,e=>{if(!(L||e.isComposing||e.keyCode===229||e.key!==`Escape`)){e.preventDefault(),e.stopPropagation(),E.hidden=!0;try{c.focus()}catch{}}}),c.addEventListener(`click`,async()=>{if(L)return;let n=performance.memory,r=JSON.stringify(yf(s,t,e,o,Date.now(),n?.usedJSHeapSize),null,2);try{if(await(e.copyText?e.copyText(r):navigator.clipboard.writeText(r)),L)return;E.hidden=!0,c.textContent=`Copied`,V!==void 0&&clearTimeout(V),V=setTimeout(()=>{L||(c.textContent=`Copy JSON`),V=void 0},1500),u(`Perf JSON copied`)}catch{if(L)return;Mf(e,a),E.value=r,E.hidden=!1;try{E.focus(),E.select()}catch{}u(`Copy perf JSON from the box`)}});let ae=typeof ResizeObserver==`function`?new ResizeObserver(e=>{if(L)return;let t=e[e.length-1];if(!t)return;let n=Math.round(t.contentRect.width),r=Math.round(t.contentRect.height);Number.isFinite(n)&&Number.isFinite(r)&&(n!==H||r!==U)&&(H=n,U=r,n>0&&r>0&&F&&(ne(),d()))}):null;try{ae?.observe(C)}catch{}let oe=e=>{if(!L){if(P>0){let t=e-P;Number.isFinite(t)&&t>0&&o.push(t)}P=e,typeof requestAnimationFrame==`function`&&(N=requestAnimationFrame(oe))}},se=()=>{L||(F=!0,R(),e.getQualityInfo&&(p=f(),S()),ne(),N===0&&typeof requestAnimationFrame==`function`&&(P=0,N=requestAnimationFrame(oe)),B===void 0&&(B=setInterval(()=>{F&&!L&&d()},250)))},ce=()=>{F=!1,N!==0&&typeof cancelAnimationFrame==`function`&&cancelAnimationFrame(N),N=0,clearInterval(B),B=void 0};return{setVisible(e){L||(e?se():ce())},records(e){if(!L&&Array.isArray(e)){if(J!==null&&Y)for(let t=0;t<e.length;t++){let n=e[t];if(!n||typeof n!=`object`||Array.isArray(n))continue;let r=n;Object.hasOwn(r,`k`)&&r.k===`hist`&&Object.hasOwn(r,`th`)&&typeof r.th==`string`&&Object.hasOwn(r,`n`)&&typeof r.n==`string`&&nf(r.th,r.n)===J&&Object.hasOwn(r,`p95`)&&typeof r.p95==`number`&&Number.isFinite(r.p95)&&Object.hasOwn(r,`p50`)&&typeof r.p50==`number`&&Number.isFinite(r.p50)&&(Y.push(r.p95),Z=r.p50)}s.add(e)&&(G=!0,F&&d())}},render(e){if(L||e&&e.size>0)return;R();let t=ae?H:C.clientWidth,n=ae?U:C.clientHeight,r=Date.now(),i=performance.memory,a=G||r>ee;if(a){G=!1;let e=gf(s,r);ee=s.nextPruneTime();for(let[t,n]of[[D,e.threads],[O,e.passes],[k,e.phases]]){let e=n.length===0;if(t.root.hidden!==e&&(t.root.hidden=e),Lf(t,n,J,ie),J!==null){let e=t.rows.get(J);e&&(X=e.label,Z=e.p50Ms,Q=e.budgetMs)}}J!==null&&!s.hists.has(J)&&(J=null,Y?.clear()),te=e.counters.map(e=>({label:e.label,text:e.bytes?_e(e.value):String(Math.round(e.value))}))}re(),W=Nf(C,o,t,n,W,Y,Q);let c=o.stats(),l=c.mean>0?`${Math.round(1e3/c.mean)} fps`:`— fps`,u=c.count===0?`Main thread: measuring`:`Main thread ${ge(c.mean)} avg, ${l}, worst ${ge(c.max)}`;if(K!==u&&(K=u,w.textContent=u),i){let e=[...te,{label:`JS heap (main)`,text:_e(i.usedJSHeapSize)}];A.hidden&&=!1,Rf(A,j,e)}else if(a){let e=te.length===0;A.hidden!==e&&(A.hidden=e),Rf(A,j,te)}},destroy(){if(!L){L=!0;try{z?.()}catch{}ce(),V!==void 0&&(clearTimeout(V),V=void 0);try{ae?.disconnect()}catch{}I&&(I=!1,jf(a))}}}}},Bf=`arcward:sky-arch-beacons`,Vf=`arcward:sky-arch-beacons-action`;function Hf(e){let t=Number.isFinite(e)?Math.max(1,Math.floor(e)):1;return t===1?`1 explorer`:`${t} explorers`}function Uf(e){if(!Number.isFinite(e))return`0°`;let t=e*180/Math.PI;if(!Number.isFinite(t))return`0°`;let n=Math.round(t);return!Number.isFinite(n)||n===0?`0°`:n>0?`+${n}°`:`${n}°`}function Wf(e){if(!Number.isFinite(e)||e<0)return`—`;if(e<1e3){let t=Math.round(e);return t<1e3?`${t} m`:`1.0 km`}let t=e/1e3;if(t<1e4)return`${t<100?t.toFixed(1):Math.round(t)} km`;if(t<1e6)return`${(t/1e3).toFixed(1)}k km`;let n=Math.floor(Math.log10(t)),r=10**n,i=Number.isFinite(r)&&r>0?t/r:NaN;if(!Number.isFinite(i))return`—`;let a=[`⁰`,`¹`,`²`,`³`,`⁴`,`⁵`,`⁶`,`⁷`,`⁸`,`⁹`],o=String(n).split(``).map(e=>a[Number(e)]??e).join(``);return`${i.toFixed(2)} × 10${o} km`}function Gf(e){switch(e){case`walking`:return`Walking`;case`gliding`:return`Gliding`;case`camped`:return`Camped`;case`rally`:return`Rally Beacon`;default:return`Exploring`}}function Kf(e){switch(e){case`public`:return`Visible on ring`;case`friends`:return`Friends only`;case`stealth`:return`Stealth (hidden)`;default:return`Stealth (hidden)`}}var qf=e({PRESENCE_CSS:()=>Yf,PRESENCE_STYLE_ID:()=>Jf,default:()=>op}),Jf=`aw-presence-style`,Yf=`
.aw-panel.aw-p-presence {
  position: relative;
  align-self: flex-start;
  width: auto;
  max-width: min(23em, calc(100dvw - 24px));
  padding: 0.4em 0.6em;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
}
.aw-panel.aw-p-presence[hidden],
.aw-ui.aw-clean .aw-panel.aw-p-presence,
.aw-ui.aw-clean .aw-presence-layer,
html.aw-clean .aw-panel.aw-p-presence,
html.aw-clean .aw-presence-layer,
body.aw-clean .aw-panel.aw-p-presence,
body.aw-clean .aw-presence-layer,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-presence,
body:has(.aw-ui.aw-clean) .aw-presence-layer,
.aw-clean .aw-panel.aw-p-presence,
.aw-clean .aw-presence-layer {
  display: none;
}
.aw-presence-flyout {
  display: flex;
  flex-direction: column;
  gap: 0.45em;
}
.aw-presence-flyout[hidden] { display: none; }
@media (min-width: 760px) {
  .aw-presence-flyout {
    position: absolute;
    top: 0;
    left: calc(100% + 8px);
    z-index: 20;
  }
}
.aw-presence-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-presence-count {
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-presence-popover {
  display: flex;
  flex-direction: column;
  gap: 0.58em;
  width: min(21.5em, calc(100dvw - 32px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  padding: 0.68em 0.78em;
  border-radius: var(--aw-radius);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  border: 1px solid var(--aw-control-line);
  color: var(--aw-text);
}
.aw-presence-popover[hidden] { display: none; }
.aw-presence-group {
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  border: 0;
  margin: 0;
  padding: 0;
}
.aw-presence-group legend {
  font-size: 0.74em;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-dim);
  margin-bottom: 0.16em;
}
.aw-presence-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32em;
}
.aw-ui button.aw-presence-chip {
  min-height: 28px;
  padding: 0.22em 0.56em;
  font-size: 0.82em;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-control-bg);
  color: var(--aw-text);
  cursor: pointer;
}
.aw-ui button.aw-presence-chip[aria-pressed="true"] {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  font-weight: 650;
}
.aw-presence-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 0;
}
.aw-presence-layer[hidden] { display: none; }
@keyframes aw-arch-glint {
  0%, 100% { transform: scale(1); opacity: 0.86; }
  50% { transform: scale(1.22); opacity: 1; }
}
.aw-ui button.aw-presence-beacon {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  min-width: 24px;
  min-height: 24px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  box-shadow: none;
  cursor: pointer;
  will-change: transform;
}
.aw-ui button.aw-presence-beacon:hover {
  background: rgb(255 200 114 / 0.14);
}
.aw-ui button.aw-presence-beacon[hidden] { display: none; }
.aw-ui button.aw-presence-beacon:focus-visible {
  outline: 2px solid var(--aw-accent);
  outline-offset: 2px;
  border-radius: 999px;
}
.aw-presence-glint {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  transform: rotate(45deg);
  background: #ffc872;
  box-shadow: 0 0 10px rgb(255 200 114 / 0.82);
  animation: aw-arch-glint 3.4s ease-in-out infinite;
}
.aw-presence-beacon[data-arch="false"] .aw-presence-glint {
  width: 3px;
  height: 18px;
  border-radius: 999px;
  transform: none;
  background: linear-gradient(180deg, rgb(143 211 255 / 0.95), rgb(143 211 255 / 0.15));
  box-shadow: 0 0 8px rgb(143 211 255 / 0.65);
  animation: none;
}
.aw-presence-beacon[data-rally="true"] .aw-presence-glint {
  outline: 2px solid #f3f6fb;
  outline-offset: 2px;
}
.aw-presence-card {
  display: flex;
  flex-direction: column;
  gap: 0.36em;
  width: min(21.5em, calc(100dvw - 32px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  padding: 0.6em 0.72em;
  border-radius: var(--aw-radius);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  border: 1px solid var(--aw-control-line);
  color: var(--aw-text);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-presence-popover,
:where(body:has(.aw-toast.aw-show)) .aw-presence-popover,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-presence-card,
:where(body:has(.aw-toast.aw-show)) .aw-presence-card {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-presence-popover,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-popover,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-presence-card,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-card {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-popover,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-card {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-presence-popover,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-presence-card {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-presence-popover,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-popover,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-presence-card,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-card {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-popover,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-presence-card {
  max-height: calc(100dvh - 328px);
}
.aw-presence-card[hidden] { display: none; }
.aw-presence-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-presence-card-title {
  margin: 0;
  font-size: 0.94em;
  font-weight: 650;
  color: var(--aw-text);
}
.aw-presence-card-meta {
  margin: 0;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-presence-card-actions {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.aw-ui button.aw-presence-jump {
  min-height: 28px;
  padding: 0.22em 0.62em;
  font-size: 0.82em;
  font-weight: 650;
  border-color: var(--aw-accent);
  background: var(--aw-accent-bg);
  color: var(--aw-text);
}
.aw-ui button.aw-presence-jump[hidden] { display: none; }
.aw-ui button.aw-presence-toggle:focus-visible,
.aw-ui button.aw-presence-chip:focus-visible,
.aw-ui button.aw-presence-jump:focus-visible,
.aw-presence-card button:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-presence,
  .aw-p-presence *,
  .aw-presence-layer,
  .aw-presence-layer *,
  .aw-presence-glint,
  .aw-presence-beacon {
    animation: none;
    transition: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-presence,
  .aw-presence-popover,
  .aw-presence-card {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid Highlight;
  }
  .aw-ui button.aw-presence-toggle,
  .aw-ui button.aw-presence-toggle:hover:not(:disabled),
  .aw-ui button.aw-presence-chip,
  .aw-ui button.aw-presence-chip:hover:not(:disabled),
  .aw-ui button.aw-presence-jump,
  .aw-ui button.aw-presence-jump:hover:not(:disabled),
  .aw-presence-card button,
  .aw-presence-card button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-presence-chip[aria-pressed="true"],
  .aw-ui button.aw-presence-chip[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border: 2px solid Highlight;
  }
  .aw-ui button.aw-presence-toggle:disabled,
  .aw-ui button.aw-presence-chip:disabled,
  .aw-ui button.aw-presence-jump:disabled,
  .aw-presence-card button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-presence-count {
    color: inherit;
  }
  .aw-ui button.aw-presence-beacon:hover {
    background: Highlight;
    border: 1px solid Highlight;
  }
  .aw-presence-glint,
  .aw-presence-beacon[data-arch="false"] .aw-presence-glint {
    background: Highlight;
    box-shadow: none;
  }
  .aw-ui button.aw-presence-toggle:focus-visible,
  .aw-ui button.aw-presence-chip:focus-visible,
  .aw-ui button.aw-presence-jump:focus-visible,
  .aw-presence-card button:focus-visible,
  .aw-ui button.aw-presence-beacon:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Xf=new WeakMap;function Zf(e){let t=Xf.get(e)??0;Xf.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-presence-style`))return;let r=e.createElement(`style`);r.id=Jf,r.textContent=Yf,n.append(r)}function Qf(e){let t=Xf.get(e)??0,n=Math.max(0,t-1);n===0?(Xf.delete(e),e.getElementById(Jf)?.remove()):Xf.set(e,n)}function $f(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}function ep(e,t=96){if(typeof e!=`string`||e.length===0)return``;let n=``,r=!0;for(let i=0;i<e.length&&n.length<t;i++){let t=e.charCodeAt(i);t===9||t===10||t===13||t===32?r||=(n+=` `,!0):t<32||t>=127&&t<=159||(n+=e.charAt(i),r=!1)}return n.trim()}function tp(e){return!!(e.isComposing||e.keyCode===229)}function np(e){if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`dialog[open]`)!==null||e.querySelector(`[role="dialog"][aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function rp(e){return e===`public`||e===`friends`||e===`stealth`}function ip(e){return e===`all`||e===`arch`||e===`regional`}var ap=2*Math.atan(9/16*Math.tan(80*Math.PI/360)),op={id:`presence`,area:`top-left`,order:20,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=l(),s={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:ap},c={x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0};n.hidden=!0;let u=!1,d=!0,f=!1,p=`stealth`,m=`all`,h=[],g=0,_=null,x=!1,S=!1,C=!1,w=!1,T=0,E=null,D,O=e=>!(!e?.isConnected||typeof e.focus!=`function`||e.hidden),k=e=>{if(O(e)){w=!0;try{e.focus()}finally{w=!1}}},A=()=>{if(e.readViewSnapshot)try{if(e.readViewSnapshot(o))return!0}catch{}if(D)try{if(D(o))return!0}catch{}return!1},j=()=>!!(e.readViewSnapshot||D),M=[],N=null,P=null,F=null,I=null,L=null,R=null,z=new Map,B=new Map,V=null,H=null,U=null,W=null,G=e=>{if(!C)try{i.dispatchEvent(new CustomEvent(Vf,{detail:e}))}catch{}},ee=()=>{if(!P)return;let e=u&&f,t=u&&d&&_!==null&&V?.hidden===!1;P.hidden=!e&&!t},K=()=>{if(!_)return null;for(let e=0;e<h.length;e++){let t=h[e];if(t&&typeof t==`object`&&!Array.isArray(t)&&t.id===_)return t}return null},q=()=>{I&&y(I,String(g)),F&&b(F,`aria-expanded`,String(f)),L&&(L.hidden=!f),R&&(b(R,`aria-pressed`,String(d)),y(R,d?`Beacons: On (U)`:`Beacons: Hidden (U)`));for(let[e,t]of z)b(t,`aria-pressed`,String(e===p));for(let[e,t]of B)b(t,`aria-pressed`,String(e===m));N&&(N.hidden=!u||!d),ee()},te=()=>{if(!V||!H||!U||!W)return;if(!u||!d){V.hidden=!0,ee();return}let e=K();if(!e){_=null,V.hidden=!0,ee();return}V.hidden=!1;let t=ep(e.sector)||`Unknown sector`;y(H,`${Hf(e.count)} · ${t}`),y(U,`${Uf(e.phiRad)} · ${Wf(e.chordDistanceM)} · ${Gf(e.primaryActivity)}`),W.hidden=!e.canJump,ee()},J=()=>{if(T!==0&&a){let e=T;T=0;try{a.cancelAnimationFrame(e)}catch{}}},Y=()=>{for(let e of M)e.button.hidden=!0,e.beaconId=``},X=()=>{let e=Math.min(h.length,24);if(!u||!d||e===0||!A()){Y();return}let n=N?.clientWidth||a?.innerWidth||1280,r=N?.clientHeight||a?.innerHeight||720;s.pos.ts0=o.ts0,s.pos.s=o.s,s.pos.u=o.u,s.pos.h=o.h,s.yaw=o.yaw,s.pitch=o.pitch,s.fovRad=o.fovRad;let i=t.ring.radiusM,l=t.ring.circumferenceM;for(let t=0;t<e;t++){let e=h[t],a=M[t];if(!a)continue;if(!e||typeof e!=`object`||Array.isArray(e)||(De(s,e.repPos,i,l,n,r,c,18),c.behind||c.offScreen||!Number.isFinite(c.x)||!Number.isFinite(c.y))){a.button.hidden=!0,a.beaconId=``;continue}a.button.hidden=!1;let o=ep(e.id);o!==a.beaconId&&(a.beaconId=o,b(a.button,`data-beacon-id`,o));let u=String(!!e.isOverheadArch);u!==a.lastArch&&(a.lastArch=u,b(a.button,`data-arch`,u));let d=String(!!e.hasRally);d!==a.lastRally&&(a.lastRally=d,b(a.button,`data-rally`,d));let f=ep(e.sector)||`Unknown sector`,p=`${Hf(e.count)} at ${f}, ${Wf(e.chordDistanceM)}`;p!==a.lastAria&&(a.lastAria=p,b(a.button,`aria-label`,p)),Math.abs(c.x-a.lastX)<.25&&Math.abs(c.y-a.lastY)<.25||(a.lastX=c.x,a.lastY=c.y,a.button.dataset.x=c.x.toFixed(1),a.button.dataset.y=c.y.toFixed(1),a.button.style.transform=`translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0) translate(-50%, -50%)`)}for(let t=e;t<M.length;t++){let e=M[t];e&&(e.button.hidden=!0,e.beaconId=``)}},Z=()=>{if(a&&typeof a.requestAnimationFrame==`function`)try{T=a.requestAnimationFrame(Q)}catch{T=0}},Q=()=>{T=0,!C&&u&&d&&h.length!==0&&(X(),!C&&u&&d&&a&&h.length>0&&j()&&Z())},ne=()=>{C||!u||!d||h.length===0||!j()?J():T===0&&a&&Z()},re=()=>{if(x)return;x=!0,S||(S=!0,Zf(i));let t=i.createDocumentFragment();N=v(`div`,{class:`aw-presence-layer`,role:`region`,"aria-label":`Sky-arch presence constellations`});for(let t=0;t<24;t++){let t=v(`span`,{class:`aw-presence-glint`,"aria-hidden":`true`}),n=v(`button`,{type:`button`,class:`aw-presence-beacon`,hidden:!0,"data-arch":`false`,"data-rally":`false`},t),r={button:n,glint:t,beaconId:``,lastX:NaN,lastY:NaN,lastArch:`false`,lastRally:`false`,lastAria:``},a=(t=!1)=>{!C&&r.beaconId&&(t&&(E=n,$f(e,i)),_=r.beaconId,te())};n.addEventListener(`click`,()=>a(!0)),n.addEventListener(`focus`,()=>{w||a(!1)}),n.addEventListener(`mouseenter`,()=>a(!1)),M.push(r),N.append(n)}(n.closest(`.aw-ui`)??i.body).prepend(N),I=v(`span`,{class:`aw-presence-count`},`0`),F=v(`button`,{type:`button`,class:`aw-presence-toggle`,"aria-expanded":`false`,"aria-keyshortcuts":`U`},`Presence`,I),F.addEventListener(`click`,()=>{C||(f=!f,f&&$f(e,i),q())}),R=v(`button`,{type:`button`,class:`aw-presence-chip`,"aria-pressed":`true`},`Beacons: On (U)`),R.addEventListener(`click`,()=>{G({type:`toggleOverlay`,visible:!d})});let a=v(`div`,{class:`aw-presence-btn-row`});for(let e of[`public`,`friends`,`stealth`]){let t=v(`button`,{type:`button`,class:`aw-presence-chip`,"data-visibility":e,"aria-pressed":String(e===p)},Kf(e));t.addEventListener(`click`,()=>{G({type:`setVisibility`,visibility:e})}),z.set(e,t),a.append(t)}let o=v(`div`,{class:`aw-presence-btn-row`});for(let[e,t]of[[`all`,`All ring`],[`arch`,`Overhead arch`],[`regional`,`Regional`]]){let n=v(`button`,{type:`button`,class:`aw-presence-chip`,"data-filter":e,"aria-pressed":String(e===m)},t);n.addEventListener(`click`,()=>{G({type:`setFilter`,filter:e})}),B.set(e,n),o.append(n)}L=v(`div`,{class:`aw-presence-popover`,hidden:!0,role:`region`,"aria-label":`Presence and privacy controls`},v(`fieldset`,{class:`aw-presence-group`},v(`legend`,{},`Overlay`),v(`div`,{class:`aw-presence-btn-row`},R)),v(`fieldset`,{class:`aw-presence-group`},v(`legend`,{},`Your Privacy`),a),v(`fieldset`,{class:`aw-presence-group`},v(`legend`,{},`Distance Filter`),o)),H=v(`p`,{class:`aw-presence-card-title`}),U=v(`p`,{class:`aw-presence-card-meta`});let s=()=>{if(C)return;let e=V?.contains(i.activeElement)??!1;if(_=null,te(),e){let e=O(E)?E:F;E=null,k(e)}else E=null},c=v(`button`,{type:`button`,"aria-label":`Close beacon card`},`Close`);c.addEventListener(`click`,s),W=v(`button`,{type:`button`,class:`aw-presence-jump`,"data-action":`jump`,hidden:!0},`Jump to Sector`),W.addEventListener(`click`,()=>{if(C)return;let e=K();if(!e?.canJump)return;let t=ep(e.sector)||`sector`;G({type:`jump`,sector:t,repPos:e.repPos,isOverheadArch:e.isOverheadArch}),r(`Jumping to ${t}`)}),V=v(`section`,{class:`aw-presence-card`,hidden:!0,"aria-label":`Selected presence beacon`},v(`div`,{class:`aw-presence-card-head`},H,c),U,v(`div`,{class:`aw-presence-card-actions`},W)),P=v(`div`,{class:`aw-presence-flyout`,hidden:!0},L,V),t.append(F,P),n.append(t),q()},$=e=>{if(!(C||!u||tp(e)||e.code!==`Escape`||e.defaultPrevented)&&!np(i)){if(f){let t=L?.contains(i.activeElement)??!1;f=!1,q(),t&&O(F)&&F.focus(),e.preventDefault()}else if(_!==null){let t=V?.contains(i.activeElement)??!1;if(_=null,te(),t){let e=O(E)?E:F;E=null,k(e)}e.preventDefault()}}},ie=e=>{if(C)return;let t=e.detail,r=t&&typeof t==`object`&&!Array.isArray(t)?t:null;!r||!Object.hasOwn(r,`active`)||r.active!==!0?(u=!1,h=[],_=null,f=!1,D=void 0,J(),x&&(Y(),q(),te()),n.hidden=!0):(u=!0,n.hidden=!1,re(),Object.hasOwn(r,`overlayVisible`)&&typeof r.overlayVisible==`boolean`&&(d=r.overlayVisible),Object.hasOwn(r,`visibility`)&&rp(r.visibility)&&(p=r.visibility),Object.hasOwn(r,`filter`)&&ip(r.filter)&&(m=r.filter),Object.hasOwn(r,`beacons`)&&(h=Array.isArray(r.beacons)?r.beacons:[]),Object.hasOwn(r,`totalExplorers`)&&typeof r.totalExplorers==`number`&&Number.isFinite(r.totalExplorers)&&(g=Math.max(0,Math.floor(r.totalExplorers))),Object.hasOwn(r,`readView`)&&(D=typeof r.readView==`function`?r.readView:void 0),q(),te(),X(),ne())};return i.addEventListener(Bf,ie),n.addEventListener(`keydown`,$),i.addEventListener(`keydown`,$),G({type:`ready`}),{render(e){!C&&u&&d&&(e.size>0&&!e.has(`ring`)&&!e.has(`address`)||X())},destroy(){C||(C=!0,u=!1,E=null,D=void 0,J(),i.removeEventListener(Bf,ie),n.removeEventListener(`keydown`,$),i.removeEventListener(`keydown`,$),N?.remove(),N=null,S&&(S=!1,Qf(i)))}}}},sp=e({RETICLE_CSS:()=>up,RETICLE_STYLE_ID:()=>cp,default:()=>hp}),cp=`aw-reticle-style`;function lp(e){return e!==null&&e.kind!==`sky`}var up=`
.aw-panel.aw-p-reticle {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  user-select: none;
}
.aw-panel.aw-p-reticle[hidden],
html.aw-clean .aw-panel.aw-p-reticle,
body.aw-clean .aw-panel.aw-p-reticle,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-reticle,
.aw-ui.aw-clean .aw-panel.aw-p-reticle,
.aw-clean .aw-panel.aw-p-reticle {
  display: none;
}
.aw-p-reticle svg {
  display: block;
  width: calc(24px * var(--aw-sc, 1));
  height: calc(24px * var(--aw-sc, 1));
}
.aw-p-reticle .aw-reticle-halo {
  stroke: rgb(8 10 16 / 0.85);
  stroke-width: 3.2;
  stroke-linecap: round;
  fill: none;
}
.aw-p-reticle .aw-reticle-halo-dot {
  fill: rgb(8 10 16 / 0.85);
}
.aw-p-reticle .aw-reticle-core {
  stroke: #f7f9fc;
  stroke-width: 1.4;
  stroke-linecap: round;
  fill: none;
}
.aw-p-reticle .aw-reticle-core-dot {
  fill: #f7f9fc;
}
.aw-panel.aw-p-reticle.aw-reticle-hit .aw-reticle-core {
  stroke: var(--aw-accent);
}
.aw-panel.aw-p-reticle.aw-reticle-hit .aw-reticle-core-dot {
  fill: var(--aw-accent);
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-reticle,
  .aw-p-reticle * {
    transition: none;
    animation: none;
  }
}
@media (prefers-contrast: more) {
  .aw-p-reticle .aw-reticle-halo { stroke: #000000; stroke-width: 4; }
  .aw-p-reticle .aw-reticle-halo-dot { fill: #000000; }
  .aw-p-reticle .aw-reticle-core { stroke: #ffffff; stroke-width: 1.8; }
  .aw-p-reticle .aw-reticle-core-dot { fill: #ffffff; }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-reticle {
    forced-color-adjust: auto;
    background: transparent;
    border: 0;
  }
  .aw-p-reticle .aw-reticle-halo { stroke: Canvas; stroke-width: 3.6; }
  .aw-p-reticle .aw-reticle-halo-dot { fill: Canvas; }
  .aw-p-reticle .aw-reticle-core { stroke: CanvasText; stroke-width: 1.6; }
  .aw-p-reticle .aw-reticle-core-dot { fill: CanvasText; }
  .aw-panel.aw-p-reticle.aw-reticle-hit .aw-reticle-core { stroke: Highlight; }
  .aw-panel.aw-p-reticle.aw-reticle-hit .aw-reticle-core-dot { fill: Highlight; }
}
`,dp=new WeakMap;function fp(e){let t=dp.get(e)??0;dp.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-reticle-style`))return;let r=e.createElement(`style`);r.id=cp,r.textContent=up,n.append(r)}function pp(e){let t=dp.get(e)??0,n=Math.max(0,t-1);n===0?(dp.delete(e),e.getElementById(cp)?.remove()):dp.set(e,n)}function mp(e){let t=`http://www.w3.org/2000/svg`,n=e.createElementNS(t,`svg`);n.setAttribute(`viewBox`,`0 0 24 24`),n.setAttribute(`width`,`24`),n.setAttribute(`height`,`24`),n.setAttribute(`aria-hidden`,`true`);let r=[`M12 3.5V7.5`,`M12 16.5V20.5`,`M3.5 12H7.5`,`M16.5 12H20.5`],i=e.createElementNS(t,`g`);i.setAttribute(`class`,`aw-reticle-halo`);let a=e.createElementNS(t,`g`);a.setAttribute(`class`,`aw-reticle-core`);for(let n of r){let r=e.createElementNS(t,`path`);r.setAttribute(`d`,n),i.append(r);let o=e.createElementNS(t,`path`);o.setAttribute(`d`,n),a.append(o)}let o=e.createElementNS(t,`circle`);o.setAttribute(`cx`,`12`),o.setAttribute(`cy`,`12`),o.setAttribute(`r`,`2.4`),o.setAttribute(`class`,`aw-reticle-halo-dot`);let s=e.createElementNS(t,`circle`);return s.setAttribute(`cx`,`12`),s.setAttribute(`cy`,`12`),s.setAttribute(`r`,`1.2`),s.setAttribute(`class`,`aw-reticle-core-dot`),n.append(i,o,a,s),n}var hp={id:`reticle`,area:`top-left`,order:50,mount({api:e,state:t,el:n,invalidate:r}){let i=n.ownerDocument,a=!1,o=!0;fp(i),n.setAttribute(`aria-hidden`,`true`),n.append(mp(i));let s=()=>{a||n.classList.toggle(`aw-reticle-hit`,lp(t.survey))},c=()=>{try{return e.isAiming?!!e.isAiming():i.pointerLockElement!==null}catch{return!1}},l=()=>{if(a)return;let e=n.hidden,t=c();n.hidden=!t,e&&t&&(s(),r())};i.addEventListener(`pointerlockchange`,l);let u;try{u=e.subscribeAiming?.(()=>l())}catch{u=void 0}return l(),{render(e){a||e.size>0&&!e.has(`survey`)||s()},destroy(){if(!a){a=!0,i.removeEventListener(`pointerlockchange`,l);try{u?.()}catch{}o&&(o=!1,pp(i))}}}}},gp=Math.PI*2,_p=Math.PI/180,vp=180/Math.PI;function yp(e){if(!Number.isFinite(e)||e<=0)return`0°`;if(e>=1)return`${e.toFixed(1)}°`;let t=e*60;if(t>=59.95)return`1.0°`;if(t>=1)return`${t.toFixed(1)}'`;let n=t*60;return n>=59.95?`1.0'`:`${n.toFixed(1)}"`}function bp(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function xp(e){if(!Number.isFinite(e))return 0;if(e>=0&&e<1)return e===0?0:e;let t=(e%1+1)%1;return t>=1||t===0?0:t}function Sp(e,t,n,r){let i=Array.isArray(n)?n:void 0,a=i&&Object.hasOwn(i,0)?i[0]:void 0,o=i&&Object.hasOwn(i,1)?i[1]:void 0,s=(typeof a==`number`&&Number.isFinite(a)?a:0)*_p,c=(typeof o==`number`&&Number.isFinite(o)?o:0)*_p,l=Math.cos(c),u=l*Math.cos(s),d=l*Math.sin(s),f=Math.sin(c),p=bp(e,`radiusM`),m=bp(e,`widthM`),h=typeof p==`number`&&Number.isFinite(p)&&p>0?p:1,g=typeof m==`number`&&Number.isFinite(m)&&m>0?m:0,_=g*.5/h,v=u*u+f*f,y=!1,b=52,x=92,S=null,C=null;if(f>1e-4&&v>1e-8){let e=2*f/v,t=e*u,n=-1+e*f,r=Math.abs(e*d),i=e*h;if(g>0&&r<=_&&Number.isFinite(i)){y=!0,S=i;let e=Math.atan2(t,-n)*vp;C=e===0?0:e,b=52+t*40,x=52-n*40}else{let t=Math.min(e,1.35);b=52+t*u*40,x=92-t*f*40}}else b=52+(u>=0?Math.max(u,.25):Math.min(u,-.25))*14,x=92-f*14;let w=g>0?S!==null&&Number.isFinite(S)&&S>0?g*.5/S:g/h*.25:0,T=Number.isFinite(w)&&w>0?2*Math.atan(w)*vp:0,E=xp(t),D=(E-.5)*gp,O=52+Math.sin(D)*21,k=52+Math.cos(D)*21,A=.5-.5*Math.cos(E*gp),j=A===0?0:A,M=yp(T),N;if(y&&S!==null&&C!==null){let e=Math.round(C),t=e===0?`0°`:`${e>0?`+`:``}${e}°`,n=`${Math.round(S)} m`;if(typeof r==`function`)try{let e=r(S);typeof e==`string`&&e.trim().length>0&&(n=e)}catch{}N=`Arch ${t} · ${n} · ${M} wide`}else N=`Band ${M} wide at antipode`;return{hitsArch:y,observerX:52,observerY:92,rayEndX:b,rayEndY:x,chordDistanceM:S,archPhiDeg:C,archApparentWidthDeg:T,phaseX:O,phaseY:k,daylight:j,summary:N}}var Cp=`arcward.ui.tour`;function wp(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}var Tp=[`great`,`orbital`,`tuned`,`small`,`bishop`],Ep=[{id:`ground`,label:`Ground`,look:[20,-5]},{id:`arch`,label:`Arch`,look:[0,40]}],Dp=[{id:`morning`,label:`Morning`,fraction:.4},{id:`noon`,label:`Noon`,fraction:.5},{id:`dusk`,label:`Dusk`,fraction:.72},{id:`night`,label:`Night`,fraction:0}];function Op(e){if(!Array.isArray(e))return[];let t=new Map(Tp.map((e,t)=>[e,t])),n=[];for(let t=0;t<e.length&&n.length<64;t++){if(!Object.hasOwn(e,t))continue;let r=e[t],i=wp(r,`id`);typeof i==`string`&&i.length!==0&&n.push(r)}return n.sort((e,n)=>(t.get(e.id)??2**53-1)-(t.get(n.id)??2**53-1))}function kp(e,t,n){let r=Op(e);if(r.length===0)return null;let i=Number.isFinite(n)?Math.trunc(n):1,a=r.findIndex(e=>e.id===t);return r[a>=0?((a+i)%r.length+r.length)%r.length:i>=0?0:r.length-1]??null}function Ap(e){let t=Array.isArray(e)&&Object.hasOwn(e,1)?e[1]:void 0;return typeof t==`number`&&Number.isFinite(t)&&t>=15?`arch`:`ground`}function jp(e,t,n){let r=typeof t==`string`?t:``,i=Op(e),a=i.findIndex(e=>e.id===r),o=a>=0?wp(i[a],`name`):void 0,s=typeof o==`string`?o:r,c=Ap(n)===`arch`?`Arch`:`Ground`;return a<0||i.length===0?`${s} · ${c}`:`${a+1}/${i.length} · ${s} · ${c}`}function Mp(e){if(!Number.isFinite(e))return null;let t=e>=0&&e<1?e===0?0:e:(e%1+1)%1;for(let e of Dp){let n=Math.abs(t-e.fraction);if(Math.min(n,1-n)<=.04)return e.id}return null}function Np(e){if(typeof e!=`string`||e.length===0||e.length>4096||!e.includes(`tour=`))return!1;try{return new URLSearchParams(e).get(`tour`)===`1`}catch{return!1}}function Pp(){try{return globalThis.sessionStorage?.getItem(Cp)===`1`}catch{return!1}}function Fp(e){try{e?globalThis.sessionStorage?.setItem(Cp,`1`):globalThis.sessionStorage?.removeItem(Cp)}catch{}}function Ip(e){if(!e||typeof e!=`object`||Array.isArray(e))return`/r/?tour=1`;let t=i(e),n=t.indexOf(`#`),r=n>=0?t.slice(0,n):t,a=n>=0?t.slice(n):``,o=r.indexOf(`?`),s=o>=0?r.slice(0,o):r,c=o>=0?r.slice(o+1):``;if(!c)return`${s}?tour=1${a}`;let l=c.split(`&`).filter(e=>e.length>0&&!e.startsWith(`tour=`));return l.push(`tour=1`),`${s}?${l.join(`&`)}${a}`}var Lp=e({MAX_RING_PICKER_PRESETS:()=>64,RING_PICKER_CSS:()=>Wp,RING_PICKER_STYLE_ID:()=>Up,default:()=>Yp});function Rp(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function zp(e){return!!(e.isComposing||e.keyCode===229)}function Bp(e){return Array.isArray(e)?e.filter(e=>typeof e==`string`):[]}function Vp(e,t,n=null){let r=i(t);try{e.navigate?e.navigate(r):(n??globalThis).location?.assign(r)}catch{}}function Hp(e,t,n=null){Fp(!0);let r=Ip(t);try{e.navigate?e.navigate(r):(n??globalThis).location?.assign(r)}catch{}}var Up=`aw-ring-picker-style`,Wp=`
.aw-panel.aw-p-ring-picker[hidden],
html.aw-clean .aw-panel.aw-p-ring-picker,
body.aw-clean .aw-panel.aw-p-ring-picker,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-ring-picker,
.aw-ui.aw-clean .aw-panel.aw-p-ring-picker,
.aw-clean .aw-panel.aw-p-ring-picker {
  display: none;
}
.aw-p-ring-picker .aw-keep-view-row {
  gap: 0.35em;
  align-items: center;
}
.aw-p-ring-picker .aw-keep-view-row[hidden] {
  display: none;
}
.aw-p-ring-picker input.aw-keep-view {
  -webkit-appearance: none;
  appearance: none;
  position: relative;
  flex: 0 0 auto;
  display: inline-grid;
  place-content: center;
  width: max(24px, 1.85em);
  height: max(24px, 1.85em);
  margin: 0;
  padding: 0;
  background: transparent;
  border: 0;
  cursor: pointer;
}
.aw-p-ring-picker input.aw-keep-view::before {
  content: "";
  width: 14px;
  height: 14px;
  border-radius: 4px;
  background: var(--aw-control-bg);
  border: 1px solid var(--aw-control-line);
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.aw-p-ring-picker input.aw-keep-view:hover:not(:disabled)::before {
  background: var(--aw-control-hover);
  border-color: rgb(255 255 255 / 0.42);
}
.aw-p-ring-picker input.aw-keep-view:checked::before {
  background: var(--aw-accent);
  border-color: var(--aw-accent);
}
.aw-p-ring-picker input.aw-keep-view:checked::after {
  content: "";
  position: absolute;
  width: 4.5px;
  height: 8.5px;
  border-right: 2px solid #0d111a;
  border-bottom: 2px solid #0d111a;
  transform: translateY(-1px) rotate(45deg);
}
.aw-p-ring-picker button:focus-visible,
.aw-p-ring-picker select:focus-visible,
.aw-p-ring-picker input.aw-keep-view:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-ring-picker,
  .aw-p-ring-picker *,
  .aw-p-ring-picker input.aw-keep-view::before {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-ring-picker {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-ring-picker button,
  .aw-p-ring-picker button:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-ring-picker select {
    forced-color-adjust: auto;
    border: 1px solid FieldText;
    background: Field;
    color: FieldText;
  }
  .aw-p-ring-picker button[aria-pressed="true"],
  .aw-p-ring-picker button[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-ring-picker button:disabled,
  .aw-p-ring-picker select:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-ring-picker input.aw-keep-view::before,
  .aw-p-ring-picker input.aw-keep-view:hover:not(:disabled)::before {
    background: Canvas;
    border-color: ButtonText;
  }
  .aw-p-ring-picker input.aw-keep-view:checked::before {
    background: Highlight;
    border-color: Highlight;
  }
  .aw-p-ring-picker input.aw-keep-view:checked::after {
    border-color: HighlightText;
  }
  .aw-p-ring-picker button:focus-visible,
  .aw-p-ring-picker select:focus-visible,
  .aw-p-ring-picker input.aw-keep-view:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Gp=new WeakMap;function Kp(e){let t=Gp.get(e)??0;Gp.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-ring-picker-style`))return;let r=e.createElement(`style`);r.id=Up,r.textContent=Wp,n.append(r)}function qp(e){let t=Gp.get(e)??0,n=Math.max(0,t-1);n===0?(Gp.delete(e),e.getElementById(Up)?.remove()):Gp.set(e,n)}function Jp(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}var Yp={id:`ring-picker`,area:`top-left`,order:0,mount({api:e,state:t,el:n,set:r}){let i=n.ownerDocument,a=i.defaultView,o=!0;Kp(i);let s=v(`div`,{class:`aw-title`}),c=S(`class`),l=v(`select`,{id:c,class:`aw-grow`}),u=v(`button`,{type:`button`},`New world`),f=S(`keep-view`),p=v(`input`,{id:f,type:`checkbox`,class:`aw-keep-view`,"data-role":`keep-view`,title:`Hot-swap ring class in place keeping elevation, look, and time of day`});p.checked=!0;let m=v(`div`,{class:`aw-row aw-keep-view-row`,"data-role":`keep-view-row`},p,v(`label`,{for:f,title:`Hot-swap ring class in place keeping elevation, look, and time of day`},`Keep view`)),h=()=>{m.hidden=typeof e.switchPreset!=`function`};h();let g=a?.location?.search??``;Np(g)&&Fp(!0);let _=Np(g)||Pp(),b=S(`tour`),x=v(`button`,{type:`button`,"aria-expanded":_?`true`:`false`,"aria-controls":b,title:`Guided 5-preset tour (?tour=1)`},`Tour`),w=v(`span`,{class:`aw-grow`,"data-tour-step":`1`,style:`font-weight:600;text-align:center`}),T=v(`button`,{type:`button`,"aria-label":`Previous preset`},`< Prev`),E=v(`button`,{type:`button`,"aria-label":`Next preset`},`Next >`),D=v(`button`,{type:`button`,"aria-label":`Exit guided tour`},`Exit`),O=!1,k=new Map,A=v(`div`,{class:`aw-row`,style:`flex-wrap:wrap;gap:0.4em`});for(let n of Ep){let r=v(`button`,{type:`button`,"data-tour-view":n.id,"aria-pressed":`false`},n.label);r.addEventListener(`click`,()=>{if(O)return;let r=t.address;Hp(e,{ring:t.ring.name,...r?.shared?{shared:!0}:{},...r?.gen===void 0?{}:{gen:r.gen},overrides:{...r?.overrides??{},ringClass:t.ring.ringClass},look:[...n.look],t:t.dayFraction,flags:Bp(r?.flags)},a)}),k.set(n.id,r),A.append(r)}let j=new Map,M=v(`div`,{class:`aw-row`,style:`flex-wrap:wrap;gap:0.4em`});for(let t of Dp){let n=v(`button`,{type:`button`,"data-tour-time":t.id,"aria-pressed":`false`},t.label);n.addEventListener(`click`,()=>{if(!O){try{e.setTimeOfDay(t.fraction)}catch{}try{r({dayFraction:t.fraction})}catch{}}}),j.set(t.id,n),M.append(n)}let N=v(`div`,{id:b,role:`region`,"aria-label":`Guided ring tour`,"data-tour":`bar`,style:`margin-top:0.65em;padding-top:0.55em;border-top:1px solid var(--aw-line)`},v(`div`,{class:`aw-row`,style:`flex-wrap:wrap;gap:0.4em`},T,w,E,D),A,M);N.hidden=!_;let P=!1,F=S(`orrery`),I=v(`button`,{type:`button`,"aria-expanded":`false`,"aria-controls":F,style:`padding:0.12em 0.5em;min-height:24px;flex:0 0 auto;text-transform:none;letter-spacing:normal;font-weight:500`,title:`Pocket Orrery ring cross-section & sightline diagram`},`Orrery`),L=(e,t)=>{let n=i.createElementNS(`http://www.w3.org/2000/svg`,e);for(let[e,r]of Object.entries(t))n.setAttribute(e,r);return n},R=L(`svg`,{viewBox:`0 0 104 104`,width:`104`,height:`104`,role:`img`,"aria-label":`Ring cross-section orrery`,style:`flex:none;display:block`}),z=L(`circle`,{cx:`52`,cy:`52`,r:`40`,fill:`none`,stroke:`var(--aw-line)`,"stroke-width":`2`}),B=L(`circle`,{cx:`52`,cy:`52`,r:`21`,fill:`none`,stroke:`var(--aw-line)`,"stroke-dasharray":`2 3`,"stroke-width":`1`}),V=L(`circle`,{cx:`52`,cy:`52`,r:`3`,fill:`currentColor`,opacity:`0.7`}),H=L(`line`,{"data-orrery":`ray`,x1:`52`,y1:`92`,x2:`52`,y2:`92`,stroke:`var(--aw-accent)`,"stroke-width":`1.6`,"stroke-linecap":`round`}),U=L(`circle`,{"data-orrery":`target`,cx:`52`,cy:`52`,r:`2.8`,fill:`var(--aw-accent)`}),W=L(`circle`,{"data-orrery":`phase`,cx:`52`,cy:`73`,r:`2.8`,fill:`currentColor`}),G=L(`circle`,{"data-orrery":`observer`,cx:`52`,cy:`92`,r:`3.2`,fill:`var(--aw-accent)`,stroke:`var(--aw-text)`,"stroke-width":`1`});R.append(z,B,V,H,U,W,G);let ee=v(`div`,{class:`aw-grow`,"data-orrery":`summary`,style:`font-size:0.85em;font-variant-numeric:tabular-nums;line-height:1.35`}),K=v(`div`,{id:F,role:`region`,"aria-label":`Pocket Orrery`,"data-orrery":`panel`,style:`margin-top:0.55em;padding-top:0.5em;border-top:1px solid var(--aw-line)`},v(`div`,{class:`aw-row`,style:`align-items:center;gap:0.6em`},R,ee));K.hidden=!0;let q={radius:v(`dd`),width:v(`dd`),day:v(`dd`),gravity:v(`dd`)},te=v(`dl`,{class:`aw-facts`},v(`dt`,{},`Radius`),q.radius,v(`dt`,{},`Width`),q.width,v(`dt`,{},`Day`),q.day,v(`dt`,{},`Gravity`),q.gravity),J=v(`div`,{class:`aw-body`},s,v(`div`,{class:`aw-row`,style:`flex-wrap:wrap`},v(`label`,{for:c},`Class`),l,u,x),m,te,K,N),Y=C(`Ring`,J);Y.heading.style.alignItems=`center`,Y.heading.style.gap=`0.35em`,Y.button.style.width=`auto`,Y.button.style.flex=`1 1 auto`,Y.button.style.minWidth=`0`,Y.button.addEventListener(`click`,()=>{if(!O&&Y.isExpanded())try{e.releaseGameInput?.()}catch{}}),Y.heading.append(I),n.append(Y.heading,J);let X=()=>{if(x.setAttribute(`aria-expanded`,_?`true`:`false`),N.hidden=!_,!_)return;let n=t.address?.look;y(w,jp(e.presets,t.ring.ringClass,n));let r=Ap(n);for(let[e,t]of k)t.setAttribute(`aria-pressed`,e===r?`true`:`false`);let i=Mp(t.dayFraction);for(let[e,t]of j)t.setAttribute(`aria-pressed`,e===i?`true`:`false`)},Z=n=>{if(O)return;let r=kp(e.presets,t.ring.ringClass,n);if(!r)return;let i=t.address;Hp(e,{ring:t.ring.name,...i?.shared?{shared:!0}:{},...i?.gen===void 0?{}:{gen:i.gen},overrides:{ringClass:r.id},look:i?.look??[0,40],t:t.dayFraction,flags:Bp(i?.flags)},a)};T.addEventListener(`click`,()=>Z(-1)),E.addEventListener(`click`,()=>Z(1));let Q=null,ne=e=>!(!e?.isConnected||typeof e.focus!=`function`||n.hidden),re=t=>{if(O)return;let n=i.activeElement,r=!!(n&&N.contains(n));if(t&&!_&&(Q=n&&typeof n.focus==`function`&&n!==i.body?n:x,Jp(e,i)),_=t,Fp(t),X(),!t&&r){let e=ne(Q)?Q:x;Q=null,ne(e)&&e.focus()}else t||(Q=null)};x.addEventListener(`click`,()=>re(!_)),D.addEventListener(`click`,()=>re(!1)),N.addEventListener(`keydown`,e=>{O||!_||zp(e)||e.key!==`Escape`||(e.preventDefault(),e.stopPropagation(),re(!1))});let $=()=>{if(I.setAttribute(`aria-expanded`,P?`true`:`false`),K.hidden=!P,!P)return;let e=Sp(t.ring,t.dayFraction,t.address?.look,de);H.setAttribute(`x1`,e.observerX.toFixed(1)),H.setAttribute(`y1`,e.observerY.toFixed(1)),H.setAttribute(`x2`,e.rayEndX.toFixed(1)),H.setAttribute(`y2`,e.rayEndY.toFixed(1)),H.setAttribute(`stroke-dasharray`,e.hitsArch?`none`:`3 2`),U.setAttribute(`cx`,e.rayEndX.toFixed(1)),U.setAttribute(`cy`,e.rayEndY.toFixed(1)),U.style.display=e.hitsArch?``:`none`,W.setAttribute(`cx`,e.phaseX.toFixed(1)),W.setAttribute(`cy`,e.phaseY.toFixed(1)),W.setAttribute(`opacity`,(.35+.65*e.daylight).toFixed(2)),R.setAttribute(`aria-label`,`Pocket Orrery: ${e.summary}`),y(ee,e.summary)};I.addEventListener(`click`,()=>{O||(P=!P,P&&(Jp(e,i),Y.isExpanded()||Y.setExpanded(!0)),$())});let ie=()=>{let n=[];if(Array.isArray(e.presets))for(let t=0;t<e.presets.length&&n.length<64;t++){if(!Object.hasOwn(e.presets,t))continue;let r=e.presets[t],i=Rp(r,`id`),a=Rp(r,`name`);typeof i==`string`&&i.length>0&&typeof a==`string`&&n.push({id:i,name:a})}let r=n.map(e=>v(`option`,{value:e.id},e.name));n.some(e=>e.id===t.ring.ringClass)||r.unshift(v(`option`,{value:t.ring.ringClass},t.ring.ringClass)),l.replaceChildren(...r)};return ie(),l.addEventListener(`focus`,()=>{if(!O)try{e.releaseGameInput?.()}catch{}}),l.addEventListener(`change`,()=>{if(O||l.value===t.ring.ringClass)return;if(e.switchPreset&&p.checked){try{e.switchPreset(l.value,{preserveView:!0})}catch{}return}let n=t.address;Vp(e,{ring:t.ring.name,...n?.shared?{shared:!0}:{},...n?.gen===void 0?{}:{gen:n.gen},overrides:{ringClass:l.value},flags:Bp(n?.flags)},a)}),u.addEventListener(`click`,()=>{if(O)return;let n=``;try{n=d(e.random??Math.random)}catch{n=d(Math.random)}Vp(e,{ring:n,overrides:{},flags:Bp(t.address?.flags)},a)}),{render(e){if(O)return;let n=!e||e.size===0;if(h(),n||e.has(`ring`)){let e=t.ring;y(s,e.name),y(Y.summary,e.name),[...l.options].some(t=>t.value===e.ringClass)||ie(),l.value!==e.ringClass&&(l.value=e.ringClass),y(q.radius,de(e.radiusM)),y(q.width,de(e.widthM)),y(q.day,fe(e.dayLengthS)),y(q.gravity,pe(e.gravityG))}(n||e.has(`ring`)||e.has(`address`)||e.has(`dayFraction`))&&(X(),$())},destroy(){O||(O=!0,Q=null,o&&(o=!1,qp(i)))}}}},Xp=`http://www.w3.org/2000/svg`,Zp=64,Qp=8,$p=48;function em(e){return Qp+Math.max(0,Math.min(1,Number.isFinite(e)?e:.5))*$p}function tm(e,t,n,r,i){if(!Number.isFinite(e+t+n+r+i)||n<=0)return``;let a=em(e),o=em(t),s=Math.max(1,Math.min($p,n*$p)),c=i-r;if(Math.abs(c)<1e-4)return``;if(Math.abs(c)>=Math.PI*2-.001){let e=a+s,t=a-s;return`M${e.toFixed(2)},${o.toFixed(2)} A${s.toFixed(2)},${s.toFixed(2)} 0 1 1 ${t.toFixed(2)},${o.toFixed(2)} A${s.toFixed(2)},${s.toFixed(2)} 0 1 1 ${e.toFixed(2)},${o.toFixed(2)}`}c>Math.PI*2&&(c%=Math.PI*2),c<-Math.PI*2&&(c%=Math.PI*2);let l=r+c,u=a+s*Math.cos(r),d=o+s*Math.sin(r),f=a+s*Math.cos(l),p=o+s*Math.sin(l),m=+(Math.abs(c)>Math.PI),h=+(c>=0);return`M${u.toFixed(2)},${d.toFixed(2)} A${s.toFixed(2)},${s.toFixed(2)} 0 ${m} ${h} ${f.toFixed(2)},${p.toFixed(2)}`}function nm(e,t,n={}){let r=e.createElementNS(Xp,`svg`);r.setAttribute(`viewBox`,`0 0 ${Zp} ${Zp}`),r.setAttribute(`aria-hidden`,`true`),typeof n?.className==`string`&&n.className&&r.setAttribute(`class`,n.className),typeof n?.sizePx==`number`&&Number.isFinite(n.sizePx)&&n.sizePx>0&&(r.setAttribute(`width`,String(n.sizePx)),r.setAttribute(`height`,String(n.sizePx)));let i=0,a=Array.isArray(t)?t:[];for(let t of a)if(t&&typeof t==`object`){if(t.kind===`line`){if(!Number.isFinite(t.x1+t.y1+t.x2+t.y2))continue;let n=em(t.x1),a=em(t.y1),o=em(t.x2),s=em(t.y2);if(Math.hypot(o-n,s-a)<.25)continue;let c=e.createElementNS(Xp,`line`);c.setAttribute(`x1`,n.toFixed(2)),c.setAttribute(`y1`,a.toFixed(2)),c.setAttribute(`x2`,o.toFixed(2)),c.setAttribute(`y2`,s.toFixed(2)),c.setAttribute(`stroke`,`currentColor`),c.setAttribute(`stroke-width`,`3.2`),c.setAttribute(`stroke-linecap`,`round`),r.append(c),i++}else if(t.kind===`arc`){let n=tm(t.cx,t.cy,t.r,t.startRad,t.endRad);if(!n)continue;let a=e.createElementNS(Xp,`path`);a.setAttribute(`d`,n),a.setAttribute(`fill`,`none`),a.setAttribute(`stroke`,`currentColor`),a.setAttribute(`stroke-width`,`3.2`),a.setAttribute(`stroke-linecap`,`round`),r.append(a),i++}else if(t.kind===`dot`){if(!Number.isFinite(t.cx+t.cy+t.r)||t.r<=0)continue;let n=em(t.cx),a=em(t.cy),o=Math.max(1.8,Math.min(12,t.r*$p)),s=e.createElementNS(Xp,`circle`);s.setAttribute(`cx`,n.toFixed(2)),s.setAttribute(`cy`,a.toFixed(2)),s.setAttribute(`r`,o.toFixed(2)),s.setAttribute(`fill`,`currentColor`),r.append(s),i++}}if(i===0){let t=e.createElementNS(Xp,`polygon`),n=Zp/2;t.setAttribute(`points`,`${n},14.719999999999999 49.28,${n} ${n},49.28 14.719999999999999,${n}`),t.setAttribute(`fill`,`none`),t.setAttribute(`stroke`,`currentColor`),t.setAttribute(`stroke-width`,`2.8`),t.setAttribute(`stroke-linejoin`,`round`),r.append(t)}return r}var rm=`arcward:script-decoder`,im=`arcward:script-decoder-ready`,am=`arcward:script-decoder-action`,om=[`water`,`station`,`rim`,`plates`,`sun`,`breach`,`spinward`,`antispin`,`north`,`south`,`depth`,`foundation`,`danger`,`repair`,`machine`,`garden`,`sea`,`river`,`vault`,`gate`,`signal`,`origin`,`fall`,`quiet`],sm=[`monolith`,`lattice`,`terraced`,`radial`],cm={water:`Water`,station:`Station`,rim:`Rim Wall`,plates:`Shadow Plates`,sun:`Sun / Axis Star`,breach:`Hull Breach`,spinward:`Spinward`,antispin:`Anti-Spinward`,north:`North Rim`,south:`South Rim`,depth:`Depth / Undercroft`,foundation:`Foundation Metal`,danger:`Danger`,repair:`Repair`,machine:`Machine / Pump`,garden:`Living Garden`,sea:`Inland Sea`,river:`Great River`,vault:`Buried Vault`,gate:`Transit Gate`,signal:`Beacon Signal`,origin:`Origin / Datum`,fall:`Collapse / Fall`,quiet:`Dormant Quiet`},lm={monolith:`Monolith Steles`,lattice:`Lattice Grid`,terraced:`Terraced Cuts`,radial:`Radial Arcs`},um=1e6,dm=0xe8d4a51000,fm=new Set(om),pm=new Set(sm),mm=new Set([`spinward`,`antispin`,`north`,`south`,`depth`,`local`]);function hm(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function gm(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function _m(e,t){if(typeof e!=`string`)return``;let n=gm(e).trim();return n.length>t?n.slice(0,t):n}function vm(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function ym(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=hm(t,`kind`);if(n===`line`){let e=hm(t,`x1`),n=hm(t,`y1`),r=hm(t,`x2`),i=hm(t,`y2`);return typeof e!=`number`||typeof n!=`number`||typeof r!=`number`||typeof i!=`number`||!Number.isFinite(e+n+r+i)?null:{kind:`line`,x1:vm(e,0,1),y1:vm(n,0,1),x2:vm(r,0,1),y2:vm(i,0,1)}}if(n===`arc`){let e=hm(t,`cx`),n=hm(t,`cy`),r=hm(t,`r`),i=hm(t,`startRad`),a=hm(t,`endRad`);return typeof e!=`number`||typeof n!=`number`||typeof r!=`number`||typeof i!=`number`||typeof a!=`number`||!Number.isFinite(e+n+r+i+a)||r<=0?null:{kind:`arc`,cx:vm(e,0,1),cy:vm(n,0,1),r:vm(r,.02,1),startRad:i===0?0:i,endRad:a===0?0:a}}if(n===`dot`){let e=hm(t,`cx`),n=hm(t,`cy`),r=hm(t,`r`);return typeof e!=`number`||typeof n!=`number`||typeof r!=`number`||!Number.isFinite(e+n+r)||r<=0?null:{kind:`dot`,cx:vm(e,0,1),cy:vm(n,0,1),r:vm(r,.015,.35)}}return null}function bm(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=hm(t,`concept`);if(typeof n!=`string`||!fm.has(n))return null;let r=[],i=hm(t,`strokes`);if(Array.isArray(i)){let e=Math.min(i.length,8);for(let t=0;t<e;t++){let e=ym(i[t]);e&&r.push(e)}}let a=hm(t,`sightings`),o=typeof a==`number`&&Number.isFinite(a)?Math.max(0,Math.floor(a)):0,s=hm(t,`signature`),c=typeof s==`string`?_m(s,32):void 0;return{concept:n,strokes:r,decoded:!!hm(t,`decoded`),sightings:o===0?0:o,signature:c}}function xm(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=!!hm(t,`active`),r=hm(t,`openDialog`),i=typeof r==`boolean`?r:void 0,a=_m(hm(t,`ringLabel`),48),o=a.length>0?a:void 0,s=hm(t,`styleFamily`),c=typeof s==`string`&&pm.has(s)?s:void 0,l=hm(t,`ageBillionsY`),u=typeof l==`number`&&Number.isFinite(l)&&l>=0?l===0?0:Math.min(l,um):void 0,d,f=hm(t,`glyphs`);if(Array.isArray(f)){d=[];let e=new Set,t=Math.min(f.length,om.length*2);for(let n=0;n<t;n++){let t=bm(f[n]);t&&!e.has(t.concept)&&(e.add(t.concept),d.push(t))}}let p,m=hm(t,`inscriptions`);if(Array.isArray(m)){p=[];let e=Math.min(m.length,24);for(let t=0;t<e;t++){let e=m[t];if(!e||typeof e!=`object`||Array.isArray(e))continue;let n=_m(hm(e,`siteId`),64);if(n.length===0)continue;let r=[],i=hm(e,`tokens`);if(Array.isArray(i))for(let e of i.slice(0,8)){let t=e;if(!t||typeof t!=`object`||Array.isArray(t))continue;let n=hm(t,`concept`);if(typeof n!=`string`||!fm.has(n))continue;let i=n,a=!!hm(t,`decoded`),o=bm(hm(t,`glyph`))??void 0;r.push({concept:i,decoded:a,label:a?cm[i]:`?`,glyph:o})}let a=hm(e,`bearing`),o=typeof a==`string`&&mm.has(a)?a:`local`,s=hm(e,`distanceKm`),c=typeof s==`number`&&Number.isFinite(s)?Math.min(dm,Math.max(0,Math.round(s))):0,l=c===0?0:c,u=hm(e,`targetKind`),d=typeof u==`string`&&_m(u,24)||`site`,f=r.map(e=>e.label).join(` · `);p.push({siteId:n,bearing:o,distanceKm:l,targetKind:d,tokens:r,text:f})}}let h,g=hm(t,`events`);if(Array.isArray(g)){h=[];for(let e of g.slice(0,12)){let t=e;if(!t||typeof t!=`object`||Array.isArray(t))continue;let n=hm(t,`id`),r=hm(t,`headline`),i=hm(t,`concept`);if(typeof n!=`string`||typeof r!=`string`||typeof i!=`string`||!fm.has(i))continue;let a=_m(n,48);if(a.length===0)continue;let o=hm(t,`yearsAgoB`),s=typeof o==`number`&&Number.isFinite(o)&&o>=0?o===0?0:Math.min(o,um):0;h.push({id:a,yearsAgoB:s,headline:_m(r,120),concept:i})}}return{active:n,openDialog:i,ringLabel:o,styleFamily:c,ageBillionsY:u,glyphs:d,inscriptions:p,events:h}}function Sm(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`Present`;let t=Math.min(e,um);return t>=.9995?`${t.toFixed(2)} Ga ago`:`${Math.round(t*1e3)} Ma ago`}function Cm(e,t){if(typeof e!=`string`||!mm.has(e)||e===`local`||typeof t!=`number`||!Number.isFinite(t)||t<=0)return`Local site`;let n=Math.min(t,dm);return`${e===`antispin`?`Anti-spinward`:e.charAt(0).toUpperCase()+e.slice(1)} · ${n.toLocaleString(`en-US`)} km`}var wm=e({SCRIPT_DECODER_CSS:()=>Em,default:()=>Nm,mountScriptDecoderPanel:()=>Mm}),Tm=`aw-script-decoder-style`,Em=`
.aw-panel.aw-p-script-decoder {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-script-decoder[hidden],
.aw-clean .aw-panel.aw-p-script-decoder,
html.aw-clean .aw-panel.aw-p-script-decoder,
body.aw-clean .aw-panel.aw-p-script-decoder,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-script-decoder,
.aw-ui.aw-clean .aw-panel.aw-p-script-decoder {
  display: none;
}
.aw-ui button.aw-decoder-open,
button.aw-decoder-open {
  display: inline-flex;
  align-items: center;
  gap: 0.48em;
  padding: 0.4em 0.78em;
  min-height: 32px;
  border-radius: 999px;
  border: 1px solid rgba(203, 213, 225, 0.34);
  background: rgba(15, 23, 36, var(--aw-bg-alpha, 0.88));
  color: #f8fafc;
  font: 600 0.84em/1.2 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui button.aw-decoder-open:hover:not(:disabled),
.aw-ui button.aw-decoder-open:focus-visible,
button.aw-decoder-open:hover:not(:disabled),
button.aw-decoder-open:focus-visible {
  background: #18263a;
  border-color: #93c5fd;
  outline: 2px solid #93c5fd;
  outline-offset: 2px;
}
.aw-decoder-count {
  padding: 0.1em 0.45em;
  border-radius: 999px;
  background: #0c4a6e;
  color: #e0f2fe;
  font-size: 0.86em;
  font-variant-numeric: tabular-nums;
}
dialog.aw-decoder-dialog {
  width: min(720px, calc(100dvw - 24px));
  max-height: min(86dvh, 760px);
  padding: 1.05em 1.2em;
  border-radius: 12px;
  border: 1px solid rgba(203, 213, 225, 0.34);
  background: #0f1724;
  color: #f8fafc;
  box-shadow: 0 22px 58px rgba(0, 0, 0, 0.64);
  font: 400 0.92em/1.45 var(--aw-font, system-ui, sans-serif);
  pointer-events: auto;
  overflow: auto;
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-decoder-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-decoder-dialog::backdrop {
  background: rgba(2, 6, 23, 0.66);
}
.aw-decoder-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75em;
  margin-bottom: 0.75em;
}
.aw-decoder-title {
  margin: 0;
  font-size: 1.15em;
  font-weight: 700;
  color: #f8fafc;
}
.aw-decoder-sub {
  margin: 0.2em 0 0;
  font-size: 0.86em;
  color: #cbd5e1;
}
.aw-decoder-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45em;
  margin-bottom: 0.85em;
}
.aw-ui button.aw-decoder-tab,
button.aw-decoder-tab,
.aw-ui button.aw-decoder-close,
button.aw-decoder-close,
.aw-ui button.aw-decoder-study,
button.aw-decoder-study {
  padding: 0.36em 0.74em;
  min-height: 32px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.42);
  background: #172336;
  color: #f8fafc;
  font: 600 0.85em/1.25 var(--aw-font, system-ui, sans-serif);
  cursor: pointer;
}
.aw-ui button.aw-decoder-tab[aria-pressed="true"],
button.aw-decoder-tab[aria-pressed="true"] {
  background: #0369a1;
  border-color: #7dd3fc;
  color: #ffffff;
}
.aw-ui button.aw-decoder-study,
button.aw-decoder-study {
  background: #0369a1;
  border-color: #7dd3fc;
  color: #ffffff;
}
.aw-ui button.aw-decoder-tab:hover:not(:disabled),
.aw-ui button.aw-decoder-close:hover:not(:disabled),
.aw-ui button.aw-decoder-study:hover:not(:disabled) {
  background: #1e3454;
  border-color: #93c5fd;
}
.aw-decoder-section-title {
  margin: 0.9em 0 0.45em;
  font-size: 0.82em;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #cbd5e1;
}
.aw-decoder-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.6em, 1fr));
  gap: 0.5em;
}
.aw-ui button.aw-decoder-card,
button.aw-decoder-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.34em;
  padding: 0.55em 0.4em;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: #172336;
  color: #f8fafc;
  text-align: center;
  cursor: pointer;
}
.aw-ui button.aw-decoder-card[data-decoded="true"],
button.aw-decoder-card[data-decoded="true"] {
  border-color: rgba(103, 232, 249, 0.58);
  background: #132c3d;
  color: #e0f2fe;
}
.aw-ui button.aw-decoder-card[aria-pressed="true"],
button.aw-decoder-card[aria-pressed="true"] {
  border-color: #93c5fd;
  box-shadow: 0 0 0 2px #93c5fd;
}
.aw-decoder-glyph-svg {
  width: 2.6em;
  height: 2.6em;
  display: block;
}
.aw-decoder-card-lbl {
  font-size: 0.82em;
  font-weight: 600;
  line-height: 1.2;
}
.aw-decoder-card-sub {
  font-size: 0.74em;
  color: #cbd5e1;
  font-variant-numeric: tabular-nums;
}
.aw-decoder-inspector {
  margin-top: 0.65em;
  padding: 0.68em 0.85em;
  border-radius: 8px;
  border: 1px solid rgba(125, 211, 252, 0.36);
  background: #132238;
  color: #f8fafc;
  display: flex;
  align-items: center;
  gap: 0.85em;
}
.aw-decoder-list {
  display: flex;
  flex-direction: column;
  gap: 0.52em;
  margin: 0;
  padding: 0;
  list-style: none;
}
.aw-decoder-item {
  padding: 0.62em 0.78em;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: #172336;
  color: #f8fafc;
}
.aw-decoder-item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
.aw-decoder-tokens {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38em;
  margin: 0.45em 0 0;
}
.aw-decoder-token {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  padding: 0.2em 0.45em;
  border-radius: 6px;
  background: #0f1724;
  border: 1px solid rgba(148, 163, 184, 0.3);
  color: #f8fafc;
  font-size: 0.84em;
}
.aw-decoder-token-svg {
  width: 1.3em;
  height: 1.3em;
}
.aw-decoder-empty {
  margin: 0.4em 0;
  font-size: 0.88em;
  color: #cbd5e1;
}
.aw-decoder-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ui button.aw-decoder-open,
  .aw-ui button.aw-decoder-card {
    transition: none;
  }
}
@media (forced-colors: active) {
  dialog.aw-decoder-dialog,
  .aw-decoder-item,
  .aw-decoder-inspector,
  .aw-decoder-token {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-decoder-title,
  .aw-decoder-sub,
  .aw-decoder-section-title,
  .aw-decoder-empty {
    color: CanvasText;
  }
  .aw-ui button.aw-decoder-open,
  button.aw-decoder-open,
  .aw-ui button.aw-decoder-open:hover:not(:disabled),
  button.aw-decoder-open:hover:not(:disabled),
  .aw-ui button.aw-decoder-tab,
  button.aw-decoder-tab,
  .aw-ui button.aw-decoder-tab:hover:not(:disabled),
  button.aw-decoder-tab:hover:not(:disabled),
  .aw-ui button.aw-decoder-close,
  button.aw-decoder-close,
  .aw-ui button.aw-decoder-close:hover:not(:disabled),
  button.aw-decoder-close:hover:not(:disabled),
  .aw-ui button.aw-decoder-card,
  button.aw-decoder-card,
  .aw-ui button.aw-decoder-card[data-decoded="true"],
  button.aw-decoder-card[data-decoded="true"] {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    box-shadow: none;
  }
  .aw-decoder-card-sub,
  .aw-decoder-count {
    color: inherit;
    background: transparent;
  }
  .aw-ui button.aw-decoder-tab[aria-pressed="true"],
  button.aw-decoder-tab[aria-pressed="true"],
  .aw-ui button.aw-decoder-tab[aria-pressed="true"]:hover:not(:disabled),
  button.aw-decoder-tab[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-decoder-study,
  button.aw-decoder-study,
  .aw-ui button.aw-decoder-study:hover:not(:disabled),
  button.aw-decoder-study:hover:not(:disabled),
  .aw-ui button.aw-decoder-card[aria-pressed="true"],
  button.aw-decoder-card[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
    box-shadow: none;
  }
  .aw-ui button.aw-decoder-open:focus-visible,
  .aw-ui button.aw-decoder-tab:focus-visible,
  .aw-ui button.aw-decoder-close:focus-visible,
  .aw-ui button.aw-decoder-study:focus-visible,
  .aw-ui button.aw-decoder-card:focus-visible,
  button.aw-decoder-open:focus-visible,
  button.aw-decoder-tab:focus-visible,
  button.aw-decoder-close:focus-visible,
  button.aw-decoder-study:focus-visible,
  button.aw-decoder-card:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Dm=Em,Om=new WeakMap;function km(e){if(!e||typeof e.getElementById!=`function`)return!1;let t=Om.get(e);if(t)return t.refs++,t.style.isConnected||(e.head??e.documentElement)?.append(t.style),!0;let n=e.getElementById(Tm);if(n)return Om.set(e,{style:n,refs:1}),!0;let r=e.head??e.documentElement;if(!r)return!1;let i=e.createElement(`style`);return i.id=Tm,i.textContent=Dm,r.append(i),Om.set(e,{style:i,refs:1}),!0}function Am(e){let t=Om.get(e);t&&(t.refs--,t.refs<=0&&(Om.delete(e),t.style.remove?.()))}function jm(e){return typeof e==`object`&&!!e&&typeof e.focus==`function`}function Mm(e,t){let n=e.ownerDocument??document;e.classList.add(`aw-panel`,`aw-p-script-decoder`),e.hidden=!0,e.setAttribute(`aria-label`,`Builders' Script Decoder`);let r=!1,i=!1,a=!1,o=`all`,s=``,c=`monolith`,l,u=[],d=[],f=[],p=`water`,m=0,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=new Map,A=null,j=e=>{if(!r)try{n.dispatchEvent(new CustomEvent(am,{detail:e}))}catch{}},M=()=>{if(r||!_||_.open)return;let e=n.activeElement;A=jm(e)?e:h;try{t?.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{t?.releaseGameInput?.()}catch{}if(typeof _.showModal==`function`)try{_.showModal()}catch{_.setAttribute(`open`,``)}else _.setAttribute(`open`,``);I()},N=()=>{if(!_||!_.open&&!_.hasAttribute?.(`open`))A=null;else{if(_.open&&typeof _.close==`function`)try{_.close()}catch{_.removeAttribute(`open`)}else _.removeAttribute(`open`);r||(jm(A)&&n.contains(A)?A.focus():typeof h?.focus==`function`&&h.focus()),A=null}},P=()=>{let e=new Map;for(let t of u)e.set(t.concept,t);return e},F=e=>{if(!C)return;C.replaceChildren();let t=e.get(p),r=!!t?.decoded,i=nm(n,t?.strokes??[],{sizePx:44,className:`aw-decoder-glyph-svg`}),a=n.createElement(`div`),o=n.createElement(`strong`);o.textContent=r?`${cm[p]} (${p})`:`Undecoded Builder Concept`;let s=n.createElement(`div`);s.className=`aw-decoder-card-sub`,s.textContent=t?`${t.sightings} sightings · ${r?`Vocabulary decoded`:`Survey more ruins to decode`}`:`No sightings recorded on this ring yet`,a.append(o,s),C.append(i,a)},I=()=>{if(!i||!_)return;let e=P(),t=u.filter(e=>e.decoded).length;if(x){let e=lm[c],n=l===void 0?``:` · ${l.toFixed(2)} Ga`,r=s?`${s} · `:``;x.textContent=`${r}${e}${n} · ${t}/${om.length} concepts decoded`}for(let[e,t]of k)t.setAttribute(`aria-pressed`,String(e===o));if(S){S.replaceChildren();for(let t of om){let i=e.get(t),a=!!i?.decoded;if(o===`decoded`&&!a||o===`locked`&&a)continue;let s=n.createElement(`button`);s.type=`button`,s.className=`aw-decoder-card`,s.dataset.concept=t,s.dataset.decoded=String(a),s.setAttribute(`aria-pressed`,String(t===p)),s.setAttribute(`aria-label`,a?`${cm[t]}: decoded, ${i?.sightings??0} sightings`:`Undecoded glyph: ${i?.sightings??0} sightings`);let c=nm(n,i?.strokes??[],{sizePx:40,className:`aw-decoder-glyph-svg`}),l=n.createElement(`span`);l.className=`aw-decoder-card-lbl`,l.textContent=a?cm[t]:`???`;let u=n.createElement(`span`);u.className=`aw-decoder-card-sub`,u.textContent=`${i?.sightings??0}×`,s.append(c,l,u),s.addEventListener(`click`,()=>{r||(p=t,I(),j({action:`select-concept`,concept:t}))}),S.append(s)}}if(F(e),w&&T){w.replaceChildren(),T.hidden=d.length>0;for(let t of d){let i=n.createElement(`li`);i.className=`aw-decoder-item`;let a=n.createElement(`div`);a.className=`aw-decoder-item-head`;let o=n.createElement(`strong`);o.textContent=`${t.text||`Unmarked`} · ${Cm(t.bearing,t.distanceKm)}`;let s=n.createElement(`button`);s.type=`button`,s.className=`aw-decoder-study`,s.textContent=`Study Inscription`,s.addEventListener(`click`,()=>{r||j({action:`study-inscription`,siteId:t.siteId})}),a.append(o,s);let c=n.createElement(`div`);c.className=`aw-decoder-tokens`;for(let r of t.tokens){let t=n.createElement(`span`);t.className=`aw-decoder-token`;let i=r.glyph?.strokes??e.get(r.concept)?.strokes??[];t.append(nm(n,i,{sizePx:20,className:`aw-decoder-token-svg`}));let a=n.createElement(`span`);a.textContent=r.decoded?cm[r.concept]:`?`,t.append(a),c.append(t)}i.append(a,c),w.append(i)}}if(E&&D){E.replaceChildren(),D.hidden=f.length>0;for(let e of f){let t=n.createElement(`li`);t.className=`aw-decoder-item`;let r=n.createElement(`div`);r.className=`aw-decoder-item-head`;let i=n.createElement(`strong`);i.textContent=Sm(e.yearsAgoB);let a=n.createElement(`span`);a.textContent=e.headline,r.append(i,a),t.append(r),E.append(t)}}},L=()=>{if(i)return;i=!0,a=km(n),g=v(`span`,{class:`aw-decoder-count`},`0/24`),h=v(`button`,{type:`button`,class:`aw-decoder-open`,"aria-label":`Open Builders' Script Decoder`},n.createTextNode(`Script `),g),h.addEventListener(`click`,()=>{r||M()}),_=n.createElement(`dialog`),_.className=`aw-decoder-dialog`,_.setAttribute(`aria-labelledby`,`aw-decoder-title`),_.addEventListener(`cancel`,e=>{e.preventDefault(),r||N()});let t=n.createElement(`div`);t.className=`aw-decoder-head`;let s=n.createElement(`div`),c=n.createElement(`h2`);c.id=`aw-decoder-title`,c.className=`aw-decoder-title`,c.textContent=`Builders' Script Decoder`,x=n.createElement(`p`),x.className=`aw-decoder-sub`,s.append(c,x);let l=n.createElement(`button`);l.type=`button`,l.className=`aw-decoder-close`,l.textContent=`Close`,l.addEventListener(`click`,()=>{r||N()}),t.append(s,l);let u=n.createElement(`div`);u.className=`aw-decoder-tabs`,u.setAttribute(`role`,`group`),u.setAttribute(`aria-label`,`Filter script concepts`);for(let[e,t]of[[`all`,`All (24)`],[`decoded`,`Decoded`],[`locked`,`Undecoded`]]){let i=n.createElement(`button`);i.type=`button`,i.className=`aw-decoder-tab`,i.textContent=t,b(i,`aria-pressed`,String(e===o)),i.addEventListener(`click`,()=>{r||(o=e,I())}),k.set(e,i),u.append(i)}S=n.createElement(`div`),S.className=`aw-decoder-grid`,C=n.createElement(`div`),C.className=`aw-decoder-inspector`;let d=n.createElement(`h3`);d.className=`aw-decoder-section-title`,d.textContent=`Surveyed Site Inscriptions`,T=n.createElement(`p`),T.className=`aw-decoder-empty`,T.textContent=`No inscriptions surveyed yet on this ring.`,w=n.createElement(`ul`),w.className=`aw-decoder-list`;let f=n.createElement(`h3`);f.className=`aw-decoder-section-title`,f.textContent=`Reconstructed Ring Timeline`,D=n.createElement(`p`),D.className=`aw-decoder-empty`,D.textContent=`Survey builders’ monuments to reconstruct ring epochs.`,E=n.createElement(`ul`),E.className=`aw-decoder-list`,O=n.createElement(`div`),O.className=`aw-decoder-live`,O.setAttribute(`aria-live`,`polite`),O.setAttribute(`aria-atomic`,`true`),_.append(t,u,S,C,d,T,w,f,D,E,O),e.append(h,_)},R=t=>{if(r)return;let n=xm(t);if(!n)return;if(!n.active){N(),e.hidden=!0;return}L(),e.hidden=!1,n.ringLabel!==void 0&&(s=n.ringLabel),n.styleFamily!==void 0&&(c=n.styleFamily),n.ageBillionsY!==void 0&&(l=n.ageBillionsY),n.glyphs!==void 0&&(u=n.glyphs),n.inscriptions!==void 0&&(d=n.inscriptions),n.events!==void 0&&(f=n.events);let i=u.filter(e=>e.decoded).length;g&&y(g,`${i}/${om.length}`),O&&i>m&&y(O,`Decoded ${i} of ${om.length} builders' script concepts`),m=i,n.openDialog===!0?M():n.openDialog===!1?N():_?.open&&I()},z=e=>{if(r||!e||typeof e!=`object`)return;let t=xm(e.detail);t&&R(t)};try{n.addEventListener(rm,z)}catch{}try{n.dispatchEvent(new CustomEvent(im))}catch{}return{applySnapshot:R,render(){},destroy(){if(!r){r=!0,i=!1,m=0,u=[],d=[],f=[];try{n.removeEventListener(rm,z)}catch{}N(),e.replaceChildren(),e.hidden=!0,a&&(a=!1,Am(n)),h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k.clear(),A=null}}}}var Nm={id:`script-decoder`,area:`bottom-left`,order:70,mount({el:e,api:t}){return Mm(e,t)}},Pm=`arcward.vista-bookmarks.v1`,Fm=65536;function Im(e,t){if(e.length<=t)return e;let n=t>0&&e.charCodeAt(t-1)>=55296&&e.charCodeAt(t-1)<=56319?t-1:t;return e.slice(0,n)}function Lm(e){for(let t=0;t<e.length;t++){let n=e.charCodeAt(t);if(n<32||n>=127&&n<=159)return!0}return!1}function Rm(e,t){let n=``,r=!0;for(let t=0;t<e.length;t++){let i=e.charCodeAt(t);i<=32||i>=127&&i<=159?r||=(n+=` `,!0):(n+=e[t],r=!1)}return Im(n.trim(),t)}function zm(e){if(e.length===0||e.length>2048||!e.startsWith(`/r/`)&&!e.startsWith(`/w/`))return!1;for(let t=0;t<e.length;t++){let n=e.charCodeAt(t);if(n<=32||n>=127&&n<=159||n===40||n===41)return!1}return!0}function Bm(e){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e;return!Object.hasOwn(t,`id`)||!Object.hasOwn(t,`label`)||!Object.hasOwn(t,`path`)||!Object.hasOwn(t,`ring`)||!Object.hasOwn(t,`ringClass`)||!Object.hasOwn(t,`savedAt`)||Object.hasOwn(t,`sector`)&&t.sector!==void 0&&(typeof t.sector!=`string`||t.sector.length>128||Lm(t.sector))||Object.hasOwn(t,`t`)&&t.t!==void 0&&(typeof t.t!=`number`||!Number.isFinite(t.t))?!1:typeof t.id==`string`&&t.id.length>0&&t.id.length<=96&&!Lm(t.id)&&typeof t.label==`string`&&t.label.length>0&&t.label.length<=64&&!Lm(t.label)&&typeof t.path==`string`&&zm(t.path)&&typeof t.ring==`string`&&t.ring.length<=128&&!Lm(t.ring)&&typeof t.ringClass==`string`&&t.ringClass.length<=128&&!Lm(t.ringClass)&&typeof t.savedAt==`number`&&Number.isFinite(t.savedAt)}function Vm(e){if(!e)return[];try{let t=e.getItem(Pm);if(!t||t.length>Fm)return[];let n=JSON.parse(t);if(!Array.isArray(n))return[];let r=[];for(let e of n)if(Bm(e)&&r.push(e),r.length>=24)break;return r}catch{return[]}}function Hm(e,t){if(!e||!Array.isArray(t))return!1;try{let n=t.filter(Bm).slice(0,24),r=JSON.stringify(n);return r.length>Fm?!1:(e.setItem(Pm,r),!0)}catch{return!1}}function Um(e,t,n=Date.now()){let r=Number.isFinite(n)?n:Date.now(),a=typeof e?.ring?.name==`string`?Rm(e.ring.name,128):``,o=typeof e?.ring?.ringClass==`string`?Rm(e.ring.ringClass,128):``,s=typeof e?.address?.sector==`string`?Rm(e.address.sector,128):``,c=e?.address&&typeof e.address==`object`?i(e.address):`/r/`,l=typeof t==`string`?Rm(t,64):``,u=a||`arcward`,d=Im(s.length>0?`${u} · ${s}`:`${u} · ${he(e?.dayFraction??0)}`,64);return{id:`${Math.trunc(r).toString(36)}-${Math.abs(Wm(c)).toString(36)}`,label:l.length>0?l:d,path:c,ring:a,ringClass:o,savedAt:r,...s.length>0?{sector:s}:{},...typeof e?.address?.t==`number`&&Number.isFinite(e.address.t)?{t:e.address.t}:{}}}function Wm(e){let t=2166136261;for(let n=0;n<e.length;n++)t^=e.charCodeAt(n),t=Math.imul(t,16777619);return t>>>0}function Gm(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function Km(e,t){let n=Gm(t);try{let t=new URL(n,e);return t.protocol!==`https:`&&t.protocol!==`http:`?n:t.href}catch{return n}}function qm(e,t,n=24){if(!Number.isFinite(n)||n<=0)return[];let r=Math.floor(n),i=Array.isArray(e)?e.filter(e=>!!(e&&typeof e==`object`)):[];return!t||typeof t!=`object`||Array.isArray(t)||typeof t.path!=`string`?i.slice(0,r):[t,...i.filter(e=>e.path!==t.path)].slice(0,r)}function Jm(e,t){return Array.isArray(e)?typeof t==`string`?e.filter(e=>!!(e&&typeof e==`object`&&e.id!==t)):e.filter(e=>!!(e&&typeof e==`object`)):[]}function Ym(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=r===40?`%28`:r===41?`%29`:r===32?`%20`:e[n])}return t}function Xm(e,t){if(!Array.isArray(t))return``;let n=[];for(let r of t){if(!r||typeof r!=`object`||Array.isArray(r)||typeof r.path!=`string`)continue;let t=Ym(Km(e,r.path)),i=Rm(typeof r.label==`string`?r.label:``,128).replace(/[[\]]/g,``).trim(),a=typeof r.ring==`string`?Rm(r.ring,128):``,o=i||a||Ym(r.path);n.push(`- [${o}](${t})`)}return n.join(`
`)}function Zm(e,t){let n=Array.isArray(t)?t.filter(e=>!(!e||typeof e!=`object`||Array.isArray(e)||typeof e.path!=`string`)):[];return JSON.stringify(n.map(t=>({label:typeof t.label==`string`?t.label:``,ring:typeof t.ring==`string`?t.ring:``,ringClass:typeof t.ringClass==`string`?t.ringClass:``,...typeof t.sector==`string`?{sector:t.sector}:{},url:Km(e,t.path),savedAt:typeof t.savedAt==`number`&&Number.isFinite(t.savedAt)?t.savedAt:0})),null,2)}var Qm=e({SHARE_CSS:()=>ih,SHARE_STYLE_ID:()=>rh,default:()=>gh,liveShareUrl:()=>th,shareUrl:()=>eh});function $m(e,t){try{let n=new URL(t,e);return n.protocol!==`https:`&&n.protocol!==`http:`?t:n.href}catch{return t}}function eh(e,t){return!t||typeof t!=`object`||Array.isArray(t)?`/`:$m(e,i(t))}function th(e,t){if(!t||typeof t!=`object`||Array.isArray(t))return`/`;let n=Array.isArray(t.flags)?t.flags:[],r=[...new Set([...n,`live-presence`,`shared-edits`])];return $m(e,i({...t,shared:!0,flags:r}))}function nh(e){return!!(e.isComposing||e.keyCode===229)}var rh=`aw-share-style`,ih=`
.aw-panel.aw-p-share[hidden],
html.aw-clean .aw-panel.aw-p-share,
body.aw-clean .aw-panel.aw-p-share,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-share,
.aw-ui.aw-clean .aw-panel.aw-p-share,
.aw-clean .aw-panel.aw-p-share {
  display: none;
}
.aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) {
  padding: 0.65em 0.8em;
  border-radius: var(--aw-radius);
}
.aw-p-share .aw-share-bar {
  display: inline-flex;
  align-items: center;
}
.aw-p-share .aw-share-live[aria-pressed="true"] {
  color: #8bf7be;
}
@media (max-width: 560px) {
  .aw-p-share .aw-share-compact-label {
    display: none;
  }
}
.aw-p-share .aw-share-sep {
  width: 1px;
  height: 1.1em;
  background: var(--aw-line);
  flex: none;
}
.aw-panel.aw-p-share:has(.aw-link:not([hidden])) .aw-share-sep,
.aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-sep {
  display: none;
}
.aw-panel.aw-p-share:has(.aw-link:not([hidden])) .aw-share-bar,
.aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-bar {
  gap: 0.4em;
}
.aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-btn {
  padding: 0.25em 0.65em;
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  background: var(--aw-control-bg);
}
.aw-p-share .aw-bm-drawer {
  margin-top: 0.55em;
  padding-top: 0.5em;
  border-top: 1px solid var(--aw-line);
  width: min(21em, calc(100dvw - 44px));
  max-width: 100%;
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.4em;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-p-share .aw-bm-drawer,
:where(body:has(.aw-toast.aw-show)) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-p-share .aw-bm-drawer,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-p-share .aw-bm-drawer,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-p-share .aw-bm-drawer {
  max-height: calc(100dvh - 328px);
}
.aw-p-share .aw-bm-drawer[hidden] { display: none; }
.aw-p-share .aw-bm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4em;
}
.aw-p-share .aw-bm-title {
  font-size: 0.82em;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-p-share .aw-bm-export {
  display: inline-flex;
  gap: 0.3em;
}
.aw-p-share .aw-bm-form {
  display: flex;
  gap: 0.35em;
}
.aw-p-share .aw-bm-note {
  flex: 1;
  min-width: 0;
  font: inherit;
  color: var(--aw-text);
  background: rgb(0 0 0 / 0.45);
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  padding: 0.25em 0.5em;
}
.aw-p-share .aw-bm-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 190px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.24em;
}
.aw-p-share .aw-bm-item {
  display: flex;
  align-items: center;
  gap: 0.25em;
}
.aw-p-share .aw-bm-jump {
  flex: 1;
  min-width: 0;
  text-align: left;
  padding: 0.26em 0.48em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aw-p-share .aw-bm-del {
  flex: none;
  min-width: 26px;
  padding: 0.2em 0.45em;
}
.aw-p-share .aw-bm-empty {
  margin: 0;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-p-share button:focus-visible,
.aw-p-share input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-share,
  .aw-p-share * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])),
  .aw-p-share .aw-bm-drawer {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-share button,
  .aw-p-share button:hover:not(:disabled),
  .aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-btn,
  .aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-share .aw-bm-toggle[aria-expanded="true"],
  .aw-p-share .aw-bm-toggle[aria-expanded="true"]:hover:not(:disabled),
  .aw-p-share .aw-share-live[aria-pressed="true"],
  .aw-p-share .aw-share-live[aria-pressed="true"]:hover:not(:disabled),
  .aw-panel.aw-p-share:has(.aw-bm-drawer:not([hidden])) .aw-share-btn.aw-bm-toggle[aria-expanded="true"] {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-share button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-share input.aw-link,
  .aw-p-share input.aw-bm-note {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-p-share input.aw-link::placeholder,
  .aw-p-share input.aw-bm-note::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-p-share button:focus-visible,
  .aw-p-share input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,ah=new WeakMap;function oh(e){let t=ah.get(e)??0;ah.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-share-style`))return;let r=e.createElement(`style`);r.id=rh,r.textContent=ih,n.append(r)}function sh(e){let t=ah.get(e)??0,n=Math.max(0,t-1);n===0?(ah.delete(e),e.getElementById(rh)?.remove()):ah.set(e,n)}function ch(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}function lh(e){let t=`http://www.w3.org/2000/svg`,n=e.createElementNS(t,`svg`);n.setAttribute(`viewBox`,`0 0 16 16`),n.setAttribute(`width`,`14`),n.setAttribute(`height`,`14`),n.setAttribute(`fill`,`none`),n.setAttribute(`stroke`,`currentColor`),n.setAttribute(`stroke-width`,`1.6`),n.setAttribute(`stroke-linecap`,`round`),n.setAttribute(`stroke-linejoin`,`round`),n.setAttribute(`aria-hidden`,`true`);for(let r of[`M8 10V2.5`,`M5 5.2 8 2.2l3 3`,`M3.5 9.5v3a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-3`]){let i=e.createElementNS(t,`path`);i.setAttribute(`d`,r),n.append(i)}return n}function uh(e){let t=`http://www.w3.org/2000/svg`,n=e.createElementNS(t,`svg`);n.setAttribute(`viewBox`,`0 0 16 16`),n.setAttribute(`width`,`14`),n.setAttribute(`height`,`14`),n.setAttribute(`fill`,`none`),n.setAttribute(`stroke`,`currentColor`),n.setAttribute(`stroke-width`,`1.5`),n.setAttribute(`stroke-linecap`,`round`),n.setAttribute(`stroke-linejoin`,`round`),n.setAttribute(`aria-hidden`,`true`);for(let r of[`M2.5 5.2h2l1.1-1.7h4.8l1.1 1.7h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z`,`M8 11.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z`]){let i=e.createElementNS(t,`path`);i.setAttribute(`d`,r),n.append(i)}return n}function dh(e){let t=`http://www.w3.org/2000/svg`,n=e.createElementNS(t,`svg`);n.setAttribute(`viewBox`,`0 0 16 16`),n.setAttribute(`width`,`14`),n.setAttribute(`height`,`14`),n.setAttribute(`fill`,`none`),n.setAttribute(`stroke`,`currentColor`),n.setAttribute(`stroke-width`,`1.5`),n.setAttribute(`stroke-linecap`,`round`),n.setAttribute(`stroke-linejoin`,`round`),n.setAttribute(`aria-hidden`,`true`);for(let r of[`M8 9.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z`,`M5.1 10.9a4.1 4.1 0 0 1 0-5.8`,`M10.9 5.1a4.1 4.1 0 0 1 0 5.8`,`M3 13a7.1 7.1 0 0 1 0-10`,`M13 3a7.1 7.1 0 0 1 0 10`]){let i=e.createElementNS(t,`path`);i.setAttribute(`d`,r),n.append(i)}return n}function fh(e){return!!(e&&typeof e==`object`&&e.name===`AbortError`)}function ph(e){return`arcward-${(typeof e==`string`?e:``).replace(/[^a-z0-9-]+/gi,`-`).replace(/^-+|-+$/g,``)||`arcward`}.png`}function mh(e,t,n){if(typeof URL>`u`||typeof URL.createObjectURL!=`function`)return;let r=URL.createObjectURL(t),i=e.createElement(`a`);i.href=r,i.download=n,i.rel=`noopener`,i.style.display=`none`;try{e.body?.append(i),i.click()}finally{i.remove(),setTimeout(()=>{try{typeof URL.revokeObjectURL==`function`&&URL.revokeObjectURL(r)}catch{}},1e3)}}function hh(e){if(e)return e;try{return typeof localStorage<`u`?localStorage:null}catch{return null}}var gh={id:`share`,area:`top-right`,order:0,mount({api:e,state:t,el:n,toast:r}){let i=n.ownerDocument,a=i.defaultView,o=()=>{try{return a?.location??globalThis.location}catch{return}},s=()=>e.origin??o()?.origin??``,c=e=>{try{r(e)}catch{}},l=hh(e.storage),u=Vm(l),d=!1,f=!0;oh(i);let p=v(`button`,{type:`button`,class:`aw-share-btn`,title:`Copy a link to this place and time`},lh(i),v(`span`,{},`Share`)),m=v(`button`,{type:`button`,class:`aw-share-btn aw-share-photo`,"aria-label":`Capture screenshot and share`,title:`Capture a PNG screenshot and share`},uh(i),v(`span`,{class:`aw-share-compact-label`},`Photo`)),h=v(`button`,{type:`button`,class:`aw-share-btn aw-share-live`,"aria-label":`Share live multiplayer location`,"aria-pressed":t?.address?.shared?`true`:`false`,title:`Activate live /w/ world and share your exact location`},dh(i),v(`span`,{class:`aw-share-compact-label`},`Live`)),g=S(`saved-vistas`),_=v(`span`,{},`Saved`),b=v(`button`,{type:`button`,class:`aw-share-btn aw-bm-toggle`,"aria-expanded":`false`,"aria-controls":g,"aria-keyshortcuts":`b`,title:`Saved vista bookmarks (press B to save current view)`},_),x=v(`div`,{class:`aw-share-bar`},p,v(`span`,{class:`aw-share-sep`}),m,v(`span`,{class:`aw-share-sep`}),h,v(`span`,{class:`aw-share-sep`}),b),C=v(`input`,{type:`text`,readonly:!0,class:`aw-link`,"aria-label":`Link to this place and time`,hidden:!0});C.addEventListener(`blur`,()=>{d||(C.hidden=!0)}),C.addEventListener(`keydown`,e=>{d||nh(e)||e.key!==`Escape`||(e.preventDefault(),C.hidden=!0,p.focus())});let w=v(`button`,{type:`button`,class:`aw-bm-md`,title:`Copy saved vistas as Markdown links`},`MD`),T=v(`button`,{type:`button`,class:`aw-bm-json`,title:`Copy saved vistas as JSON`},`JSON`),E=v(`input`,{type:`text`,class:`aw-bm-note`,placeholder:`Optional label…`,"aria-label":`Bookmark label`}),D=v(`button`,{type:`button`,class:`aw-bm-save`,title:`Save current vista (B)`},`Save`),O=v(`ul`,{class:`aw-bm-list`,"aria-label":`Saved vistas`}),k=v(`p`,{class:`aw-bm-empty`},`Press B or Save to bookmark vistas across rings.`),A=v(`div`,{id:g,role:`region`,"aria-label":`Saved vistas`,class:`aw-bm-drawer`,hidden:!0},v(`div`,{class:`aw-bm-head`},v(`span`,{class:`aw-bm-title`},`Saved vistas`),v(`div`,{class:`aw-bm-export`},w,T)),v(`div`,{class:`aw-bm-form`},E,D),k,O),j=()=>{let t=u.length,n=i.activeElement,r=n&&O.contains(n)?[...O.querySelectorAll(`.aw-bm-del`)].indexOf(n):-1;y(_,t>0?`Saved (${t})`:`Saved`),w.disabled=t===0,T.disabled=t===0,k.hidden=t>0,O.replaceChildren();for(let t of u){let n=v(`button`,{type:`button`,class:`aw-bm-jump`,title:`Jump to ${t.label} (${t.path})`},t.label);n.addEventListener(`click`,()=>{if(!d)try{e.navigate?e.navigate(t.path):o()?.assign(t.path)}catch{}});let r=v(`button`,{type:`button`,class:`aw-bm-del`,"aria-label":`Remove bookmark ${t.label}`,title:`Remove bookmark`},`×`);r.addEventListener(`click`,()=>{d||(u=Jm(u,t.id),Hm(l,u),j(),c(`Bookmark removed`))}),O.append(v(`li`,{class:`aw-bm-item`},n,r))}if(r>=0&&!A.hidden){let e=[...O.querySelectorAll(`.aw-bm-del`)],t=e[Math.min(r,e.length-1)];t?t.focus():E.focus()}},M=null,N=e=>!(!e?.isConnected||typeof e.focus!=`function`||n.hidden),P=t=>{if(d)return;let n=i.activeElement,r=!!(n&&A.contains(n)),a=A.hidden;if(t&&a&&(M=n&&typeof n.focus==`function`&&n!==i.body?n:b,ch(e,i)),A.hidden=!t,b.setAttribute(`aria-expanded`,t?`true`:`false`),!t&&r){let e=N(M)?M:b;M=null,N(e)&&e.focus()}else t||(M=null)},F=e=>{let n=Um(t,e);u=qm(u,n),Hm(l,u),E.value=``,j(),c(`Saved ${n.label}`)};b.addEventListener(`click`,()=>{d||P(!!A.hidden)}),D.addEventListener(`click`,()=>{d||F(E.value)}),E.addEventListener(`keydown`,e=>{d||nh(e)||(e.key===`Enter`?(e.preventDefault(),F(E.value)):e.key===`Escape`&&(e.preventDefault(),e.stopPropagation(),P(!1)))}),A.addEventListener(`keydown`,e=>{d||nh(e)||e.key!==`Escape`||(e.preventDefault(),e.stopPropagation(),P(!1))});let I=async t=>{if(d||u.length===0)return;let n=s(),r=t===`md`?Xm(n,u):Zm(n,u);try{if(await(e.copyText?e.copyText(r):navigator.clipboard.writeText(r)),d)return;c(`Copied ${u.length} ${t===`md`?`Markdown`:`JSON`} vistas`)}catch{if(d)return;c(`Clipboard permission denied`)}};w.addEventListener(`click`,()=>{I(`md`)}),T.addEventListener(`click`,()=>{I(`json`)});let L=e=>{d||e.defaultPrevented||nh(e)||e.code!==`KeyB`||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||en(e.target)||en(i.activeElement)||i.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)||n.closest(`.aw-clean`)||i.documentElement.classList.contains(`aw-clean`)||i.body?.classList?.contains(`aw-clean`)||(Array.isArray(t?.address?.flags)?t.address.flags:[]).includes(`signal-cairns`)||i.querySelector(`[data-panel="cairns"]:not([hidden])`)||(e.preventDefault(),F())};i.addEventListener(`keydown`,L),n.append(x,C,A),j();let R=(t,n)=>{ch(e,i),C.value=t,C.hidden=!1;try{C.focus(),C.select()}catch{}c(n)};p.addEventListener(`click`,async()=>{if(d)return;let n=eh(s(),t.address);try{if(await(e.copyText?e.copyText(n):navigator.clipboard.writeText(n)),d)return;c(`Link copied`),C.hidden=!0}catch{if(d)return;R(n,`Copy the link from the box`)}});let z=!1;m.addEventListener(`click`,async()=>{if(!(d||z)){z=!0,m.disabled=!0,m.setAttribute(`aria-busy`,`true`);try{if(e.shareScreenshot){let n=await e.shareScreenshot(t.address);if(d||!n||typeof n!=`object`)return;n.outcome===`shared-file`?c(`Screenshot shared`):n.outcome===`shared-link`?c(`Screenshot saved & link shared`):n.outcome===`downloaded`&&c(n.copiedUrl?`Screenshot saved & link copied`:`Screenshot saved`);return}let n=eh(s(),t.address),r=typeof t?.address?.ring==`string`?t.address.ring:`arcward`,o=ph(r),l=i.querySelector(`canvas`);if(!l||typeof l.toBlob!=`function`){c(`Screenshot unavailable`);return}let u=await new Promise(e=>l.toBlob(t=>e(t),`image/png`));if(d)return;if(!u){c(`Screenshot unavailable`);return}let f=a?.navigator??globalThis.navigator,p=`Arcward — ${r}`,m=`Exploring ${r} on Arcward`;if(f&&typeof f.share==`function`){let e=typeof File==`function`?new File([u],o,{type:`image/png`}):null;if(e&&typeof f.canShare==`function`&&f.canShare({files:[e]}))try{await f.share({files:[e],title:p,text:m,url:n}),d||c(`Screenshot shared`);return}catch(e){if(fh(e))return}mh(i,u,o);try{await f.share({title:p,text:m,url:n}),d||c(`Screenshot saved & link shared`);return}catch(e){if(fh(e)){d||c(`Screenshot saved`);return}}}else mh(i,u,o);try{await(e.copyText?e.copyText(n):navigator.clipboard.writeText(n)),d||c(`Screenshot saved & link copied`)}catch{d||c(`Screenshot saved`)}}catch(e){!d&&!fh(e)&&c(`Screenshot failed`)}finally{z=!1,d||(m.disabled=!1,m.removeAttribute(`aria-busy`))}}});let B=!1;return h.addEventListener(`click`,async()=>{if(!(d||B)){B=!0,h.disabled=!0,h.setAttribute(`aria-busy`,`true`);try{if(e.shareLiveLocation){let n=await e.shareLiveLocation(t.address);if(d||!n||typeof n!=`object`)return;n.liveSyncActivated&&h.setAttribute(`aria-pressed`,`true`),n.outcome===`shared`?(C.hidden=!0,c(`Live location shared`)):n.outcome===`copied`?(C.hidden=!0,c(`Live /w/ link copied`)):n.outcome===`fallback`&&typeof n.url==`string`&&R(n.url,`Copy the live link from the box`);return}let n=th(s(),t.address),r=typeof t?.address?.ring==`string`?t.address.ring:`arcward`;h.setAttribute(`aria-pressed`,`true`);let i=a?.navigator??globalThis.navigator;if(i&&typeof i.share==`function`)try{await i.share({title:`Join me on Arcward — ${r}`,text:`Meet me live in /w/${r} on Arcward`,url:n}),d||(C.hidden=!0,c(`Live location shared`));return}catch(e){if(fh(e))return}try{await(e.copyText?e.copyText(n):navigator.clipboard.writeText(n)),d||(C.hidden=!0,c(`Live /w/ link copied`))}catch{d||R(n,`Copy the live link from the box`)}}catch(e){!d&&!fh(e)&&c(`Live share failed`)}finally{B=!1,d||(h.disabled=!1,h.removeAttribute(`aria-busy`))}}}),{render(e){d||(!e||e.size===0||e.has(`address`))&&t?.address?.shared&&h.setAttribute(`aria-pressed`,`true`)},destroy(){if(!d){d=!0,M=null;try{i.removeEventListener(`keydown`,L)}catch{}f&&(f=!1,sh(i))}}}}},_h={nominal:`Nominal`,brownout:`Brownout`,flicker:`Flicker`,dead:`Dead Segment`},vh={stream:`stream`,river:`river`,lake:`lake`,sea:`sea`},yh={0:`Water`,1:`Sand`,2:`Grass`,3:`Rock`,4:`Snow`,5:`Foundation`};function bh(e,t=128){if(typeof e!=`string`||e.length===0)return``;let n=``,r=!0;for(let i=0;i<e.length&&n.length<t;i++){let t=e.charCodeAt(i);t===9||t===10||t===13||t===32?r||=(n+=` `,!0):t<32||t>=127&&t<=159||(n+=e.charAt(i),r=!1)}return n.trim()}function xh(e){if(typeof e!=`number`||!Number.isFinite(e))return`Unknown`;if(Object.hasOwn(yh,e)){let t=yh[e];if(t!==void 0)return t}return`Material #${e}`}function Sh(e,t){if(e===`sky`)return`Sky`;if(t&&typeof t==`object`){let e=typeof t.kind==`string`?t.kind:``,n=Object.hasOwn(vh,e)?vh[e]:bh(e,32);return n?`Water (${n})`:`Water`}return e===`ground`?`Ground`:`Arch`}function Ch(e){return e===void 0||!Number.isFinite(e)||e<0?null:de(e===0?0:e)}function wh(e){if(!e||typeof e!=`object`||e.kind===`sky`){let t=e&&typeof e==`object`?e.artificial:void 0;if(t&&typeof t==`object`){let n=Ch(e.distanceM),r=typeof t.fault==`string`?t.fault:``,i=Object.hasOwn(_h,r)?_h[r]:bh(r)||`Unknown`,a=t.repaired?`${i} (Repaired)`:i,o=`Relay Segment ${typeof t.segmentNumber==`number`&&Number.isFinite(t.segmentNumber)&&t.segmentNumber>0?String(Math.round(t.segmentNumber)):`?`}/24`,s=typeof t.conditionPct==`number`&&Number.isFinite(t.conditionPct)?Math.max(0,Math.min(100,Math.round(t.conditionPct))):null,c=s===null?null:`${s}% ring`,l=c?`${a} · ${c}`:a,u=[`Survey (Light Spine): ${o}`,a];return c&&u.push(c),n&&u.push(n),{title:o,kindLabel:`Light Spine`,material:l,depth:null,distance:n,announcement:u.join(`, `)}}return{title:`Open sky`,kindLabel:`Sky`,material:null,depth:null,distance:null,announcement:`Survey: Open sky`}}let t=e.water&&typeof e.water==`object`?e.water:void 0,n=Sh(e.kind,t),r=t?`Water`:e.material===void 0?null:xh(e.material),i=t?Ch(t.depthM):null,a=Ch(e.distanceM),o=e.feature&&typeof e.feature==`object`?{name:s(e.feature.kind,typeof e.feature.nameSeed==`number`&&Number.isFinite(e.feature.nameSeed)?e.feature.nameSeed:0),kindLabel:Jt(e.feature.kind),isNew:!e.feature.discovered}:void 0,c=bh(e.sector),l=c.length>0?c:n,u=[];o?u.push(`Survey: ${o.name}, ${o.kindLabel}${o.isNew?`, new`:``} (${n}: ${l})`):u.push(`Survey (${n}): ${l}`),r&&u.push(r),i&&u.push(`depth ${i}`),a&&u.push(a);let d={title:l,kindLabel:n,material:r,depth:i,distance:a,announcement:u.join(`, `)};return o&&(d.feature=o),d}var Th=0xe8d4a51000;function Eh(e){if(typeof e!=`string`)return null;let t=e.trim();if(!t)return null;try{let e=new URL(t);return e.protocol!==`http:`&&e.protocol!==`https:`||e.origin===`null`?null:e.origin}catch{return null}}function Dh(e){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e;return Object.hasOwn(t,`ts0`)&&Object.hasOwn(t,`s`)&&Object.hasOwn(t,`u`)&&Object.hasOwn(t,`h`)&&typeof t.ts0==`number`&&typeof t.s==`number`&&typeof t.u==`number`&&typeof t.h==`number`&&Number.isFinite(t.ts0)&&Number.isFinite(t.s)&&Number.isFinite(t.u)&&Number.isFinite(t.h)}function Oh(e,n,i){if(!Dh(e)||!Dh(n)||!Number.isFinite(i)||!(i>0))return NaN;if(Math.abs(e.ts0)<Th&&Math.abs(n.ts0)<Th)try{let r=t(e,n,i);if(Number.isFinite(r))return r}catch{}let a=i/64;if(!(a>0)||!Number.isFinite(a))return NaN;let o=r(e.ts0,a),s=r(n.ts0,a),c=(r(s-o+a*.5,a)-a*.5)*64+(n.s-e.s);return Number.isFinite(c)?r(c+i*.5,i)-i*.5:NaN}var kh=5e3/3600,Ah=1e6/3600,jh=1e4,Mh=12742e3,Nh=299792458,Ph=180/Math.PI,Fh=Math.PI/180,Ih=.001,Lh=1,Rh=[`Spinward`,`Spinward · +Rim`,`Rimward (+u)`,`Anti-spin · +Rim`,`Anti-spinward`,`Anti-spin · -Rim`,`Rimward (-u)`,`Spinward · -Rim`];function zh(e,t){let n=Ce(e,t)/(Math.PI*2);return Math.max(2e3,Math.min(5e4,n*.01))}function Bh(e){if(!Array.isArray(e)||e.length<2)return null;let[t,n]=e;return typeof t!=`number`||typeof n!=`number`||!Number.isFinite(t)||!Number.isFinite(n)?null:{yaw:t*Fh,pitch:n*Fh}}function Vh(e,t,n,r,i,a){if(!e.sector||e.x===void 0||e.y===void 0||!Number.isFinite(e.x)||!Number.isFinite(e.y)||t===null||n===null||!Number.isFinite(t)||!Number.isFinite(n)||r===void 0||!Number.isFinite(r)||r<0||r>=zh(i,a))return null;let o=Math.cos(n),s=r*o*Math.cos(t),c=r*o*Math.sin(t),l=r*Math.sin(n),u=e.x*1e3,d=e.y*1e3;return{sector:e.sector.trim().toLowerCase(),xM:u+s,yM:d+c,relHM:l,viewerXM:u,viewerYM:d}}function Hh(e){if(!Number.isFinite(e))return null;let t=Math.round(r(e*Ph,360))%360,n=Rh[Math.floor((t+22.5)%360/45)]??`Spinward`;return`${String(t).padStart(3,`0`)}° ${n}`}function Uh(e,t=`ground`){if(!Number.isFinite(e))return null;let n=Math.round(Math.max(-90,Math.min(90,e*Ph))),r=n===0?0:n;return r===0?`0° level`:r>0?t===`arch`?`+${r}° up-arch`:`+${r}° up`:`${r}° down`}function Wh(e,t,n=`ground`){let r=Hh(e),i=Uh(t,n);return!r&&!i?null:r?i?`${r} · ${i}`:r:i}function Gh(e){return e<10?e.toFixed(1).replace(/\.0$/,``):Math.round(e).toLocaleString(`en-US`)}function Kh(e){return e===void 0||!Number.isFinite(e)||e<1e3?null:e<5e4?`~${fe(e/kh)} on foot`:e<2e6?`~${fe(e/Ah)} by air`:e<Mh*.5?`~${fe(e/jh)} by tube`:e<Nh?`~${Gh(e/Mh)}× Earth diameter · ~${fe(e/jh)} by tube`:`~${fe(e/Nh)} at 1c`}function qh(e,t,n,r,a,o,s,l){if(!t||typeof t!=`object`||!n||typeof n!=`object`||n.kind===`sky`||typeof n.sector!=`string`||!n.sector)return null;let u=Eh(e);if(!u)return null;let d=n.sector.trim().toLowerCase();if(c(d)===null)return null;let f={ring:t.ring,sector:d,overrides:t.overrides,flags:t.flags};if(t.shared===!0&&(f.shared=!0),t.t!==void 0&&(f.t=t.t),t.gen!==void 0&&(f.gen=t.gen),typeof t.sector==`string`&&t.sector.trim().toLowerCase()===d&&t.x!==void 0&&t.y!==void 0&&Number.isFinite(t.x)&&Number.isFinite(t.y)&&Dh(r)&&Dh(a)){let e=Ce(o,s);if(e>0){let n=Oh(r,a,e),i=a.u-r.u;Number.isFinite(n)&&Number.isFinite(i)&&(f.x=t.x+n/1e3,f.y=t.y+i/1e3)}}else l&&typeof l==`object`&&l.sector===d&&Number.isFinite(l.xM)&&Number.isFinite(l.yM)&&(f.x=l.xM/1e3,f.y=l.yM/1e3);try{return new URL(i(f),u).href}catch{return null}}function Jh(e,t,n=3){if(!Number.isFinite(n)||n<=0)return[];let r=Math.min(64,Math.floor(n));return r<=0?[]:[t,...(Array.isArray(e)?e:[]).slice(0,r-1)]}function Yh(e,t){let n=e<Ih?0:e;if(t===null)return{spanM:n,deltaHM:null,text:`Span: ${de(n)}`};let r=Math.abs(t)<Ih?0:t,i=r===0?`0 m`:r>0?`+${de(r)}`:`-${de(-r)}`;return{spanM:n,deltaHM:r,text:`Span: ${de(n)} · Δh: ${i}`}}function Xh(e,t,n,r){if(!Dh(e)||!Dh(t))return null;let i=Ce(n,r);if(!(i>0))return null;let a=Oh(e,t,i),o=t.u-e.u,s=t.h-e.h;return!Number.isFinite(a)||!Number.isFinite(o)||!Number.isFinite(s)?null:Yh(Math.hypot(a,o),s)}function Zh(e,t){if(!e||!t||typeof e!=`object`||typeof t!=`object`||e.sector!==t.sector)return null;let n=Math.hypot(t.xM-e.xM,t.yM-e.yM);if(!Number.isFinite(n))return null;let r=Math.hypot(t.viewerXM-e.viewerXM,t.viewerYM-e.viewerYM)<=Lh?t.relHM-e.relHM:null;return r!==null&&!Number.isFinite(r)?null:Yh(n,r)}var Qh=6,$h=8,eg=.25,tg=.5;function ng(e){return e!=null&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function rg(e){return{ts0:e.ts0,s:e.s,u:e.u,h:e.h}}function ig(e){return!e||!Number.isSafeInteger(e.i)||!Number.isSafeInteger(e.j)||!Number.isSafeInteger(e.id)?null:g(e)}function ag(e,t,n,r,i,a){if(!e||e.kind===`sky`||!Number.isFinite(r)||r<=0||i!==void 0&&(!Number.isFinite(i)||i<=0))return null;let o=Ce(r,i);if(!(o>0))return null;let s=ig(e.feature?.ref);if(s!==null&&t&&t.length>0)for(let e=0;e<t.length;e++){let n=t[e];if(n&&ig(n.ref)===s&&ng(n.pos))return rg(n.pos)}if(a){let t=a(e);if(ng(t))return rg(t)}if(!n||e.distanceM===void 0)return null;let c=Oe(n,e.distanceM,r,o);return ng(c)?c:null}function og(e,t,n,r){let i=wh(e);return{id:r,title:i.feature?i.feature.name:i.title,kindLabel:i.feature?i.feature.kindLabel:i.kindLabel,material:i.material,scaleHint:Kh(e.distanceM),pos:rg(t),isPrimary:!!n,isNew:i.feature?i.feature.isNew:!1,isArch:e.kind===`arch`}}function sg(e){return e.kindLabel.startsWith(`Water`)?`water`:e.isArch?`arch`:e.kindLabel!==`Ground`&&e.kindLabel!==`Arch`?`landmark`:`ground`}function cg(e,t,n){let r=Number.isFinite(e.halfH)&&e.halfH>0?e.halfH:0,i=t*.5,a=Math.min(i,n+r),o=Math.max(i,t-n-r),s=Number.isFinite(e.y)?e.y:i;e.y=Math.max(a,Math.min(o,s))}function lg(e,t,n,r){if(!Number.isFinite(t)||t<=0)return;let i=Math.min(e.length,Math.max(0,Math.floor(r)));if(i===0)return;let a=Number.isFinite(n)&&n>=0?n:0,o=t*.5;for(let n=0;n<i;n++){let r=e[n];r&&r.active!==!1&&cg(r,t,a)}if(!(i<=1))for(let n=0;n<$h;n++){let n=!1;for(let r=0;r<i;r++){let s=e[r];if(!s||s.active===!1)continue;let c=Number.isFinite(s.halfW)&&s.halfW>0?s.halfW:0,l=Number.isFinite(s.halfH)&&s.halfH>0?s.halfH:0;for(let u=r+1;u<i;u++){let r=e[u];if(!r||r.active===!1)continue;let i=Number.isFinite(r.halfW)&&r.halfW>0?r.halfW:0,d=Number.isFinite(r.halfH)&&r.halfH>0?r.halfH:0,f=c+i+Qh;if(Math.abs(s.x-r.x)>=f)continue;let p=l+d+Qh,m=r.y-s.y,h=Math.abs(m);if(h>=p-.001)continue;let g=p-h,_=m>=0?s:r,v=m>=0?r:s,y=m>=0?l:d,b=m>=0?d:l,x=Math.min(o,a+y),S=Math.max(o,t-a-y),C=Math.min(o,a+b),w=Math.max(o,t-a-b),T=g*.5,E=Math.max(x,Math.min(S,_.y-T)),D=_.y-E,O=g-D,k=Math.max(C,Math.min(w,v.y+O)),A=k-v.y,j=g-D-A,M=j>0?Math.max(x,Math.min(S,E-j)):E;(Math.abs(M-_.y)>1e-4||Math.abs(k-v.y)>1e-4)&&(_.y=M,v.y=k,n=!0)}}if(!n)break}}function ug(e,t,n,r,i,a){return!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a)?!1:!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||Math.abs(r-e)>=eg||Math.abs(i-t)>=eg||Math.abs(a-n)>=tg}function dg(e){if(!e||typeof e!=`object`)return!1;try{let t=e;return typeof t.requestPaint==`function`&&!!(`layoutSubtree`in t||`onpaint`in t||typeof t.hasAttribute==`function`&&t.hasAttribute(`layoutsubtree`))}catch{return!1}}function fg(e,t,n,r){let i=e.ownerDocument.createElement(`div`);i.className=`aw-sc-root`;let a=`overlay`,o=!1,s=!1,c=()=>{if(o&&t){o=!1;try{t.removeAttribute(`layoutsubtree`)}catch{}}},l=()=>{c(),a=`overlay`,i.dataset.renderMode=`overlay`,e.append(i)};if(!n&&!r&&t!==null&&dg(t)&&t)try{!(typeof t.hasAttribute==`function`&&t.hasAttribute(`layoutsubtree`))&&typeof t.setAttribute==`function`&&(t.setAttribute(`layoutsubtree`,``),o=!0),t.append(i),a=`html-in-canvas`,i.dataset.renderMode=`html-in-canvas`}catch{l()}else l();return{get mode(){return a},root:i,notifyDirty(){if(!s&&a===`html-in-canvas`&&t)try{t.requestPaint?.()}catch{l()}},destroy(){s||(s=!0,i.remove(),c())}}}var pg=`ui-survey-callouts`,mg=`arcward:ui-survey-callouts`,hg=`arcward:ui-survey-callouts-ready`,gg=`awSurveyCalloutsEnabled`,_g=3;function vg(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function yg(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function bg(e,t,n=128){if(typeof e!=`string`)return t;let r=yg(e).trim();return r.length===0?t:r.length>n?r.slice(0,n):r}function xg(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=vg(t,`ts0`),r=vg(t,`s`),i=vg(t,`u`),a=vg(t,`h`);return typeof n!=`number`||!Number.isFinite(n)||typeof r!=`number`||!Number.isFinite(r)||typeof i!=`number`||!Number.isFinite(i)||typeof a!=`number`||!Number.isFinite(a)?null:{ts0:n===0?0:n,s:r===0?0:r,u:i===0?0:i,h:a===0?0:a}}function Sg(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=bg(vg(t,`id`),``);if(n.length===0)return null;let r=xg(vg(t,`pos`));if(!r)return null;let i=vg(t,`material`),a=typeof i==`string`?bg(i,``):``,o=vg(t,`scaleHint`),s=typeof o==`string`?bg(o,``):``;return{id:n,title:bg(vg(t,`title`),`Survey Target`),kindLabel:bg(vg(t,`kindLabel`),`Ground`),material:a.length>0?a:null,scaleHint:s.length>0?s:null,pos:r,isPrimary:!!vg(t,`isPrimary`),isNew:!!vg(t,`isNew`),isArch:!!vg(t,`isArch`)}}function Cg(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n,r=vg(t,`pins`);if(r!==void 0&&(n=[],Array.isArray(r)))for(let e of r){if(n.length>=3)break;let t=Sg(e);t&&n.push(t)}let i=vg(t,`readView`),a=i===null?null:typeof i==`function`?i:void 0,o=vg(t,`canvas`),s=o===null?null:o&&typeof o==`object`&&!Array.isArray(o)?o:void 0;return{enabled:!!vg(t,`enabled`),visible:!!vg(t,`visible`),pins:n,readView:a,canvas:s}}var wg=e({SURVEY_CALLOUTS_CSS:()=>Eg,default:()=>Mg}),Tg=`http://www.w3.org/2000/svg`,Eg=`
.aw-panel.aw-p-survey-callouts {
  position: fixed;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 2;
}
.aw-panel.aw-p-survey-callouts[hidden] { display: none; }
.aw-panel.aw-p-survey-callouts:empty { display: none; }
.aw-clean .aw-panel.aw-p-survey-callouts,
html.aw-clean .aw-panel.aw-p-survey-callouts,
body.aw-clean .aw-panel.aw-p-survey-callouts,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-survey-callouts,
.aw-ui.aw-clean .aw-panel.aw-p-survey-callouts,
.aw-clean .aw-sc-root,
html.aw-clean .aw-sc-root,
body.aw-clean .aw-sc-root,
body:has(.aw-ui.aw-clean) .aw-sc-root,
.aw-ui.aw-clean .aw-sc-root {
  display: none;
}
.aw-sc-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
}
.aw-sc-root[data-render-mode="html-in-canvas"] {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: calc(0.8125rem * clamp(0.75, var(--aw-scale, 1), 2));
  line-height: 1.38;
  color: var(--aw-text, #f3f6fb);
}
.aw-sc-pin {
  position: absolute;
  left: 0;
  top: 0;
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.14em;
  max-width: 19em;
  padding: 0.3em 0.62em;
  border-radius: 0.56em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
  border: 1px solid var(--aw-line, rgb(255 255 255 / 0.24));
  color: var(--aw-text, #f3f6fb);
  font-size: 0.86em;
  line-height: 1.28;
  white-space: nowrap;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.48);
  will-change: transform;
}
.aw-sc-pin[hidden] { display: none; }
.aw-sc-pin[data-primary="true"] {
  border-color: var(--aw-accent, #ffc872);
}
.aw-sc-pin[data-arch="true"]:not([data-primary="true"]) {
  border-color: rgb(162 214 255 / 0.72);
}
.aw-sc-pin[data-offscreen="true"] {
  border-color: var(--aw-accent, #ffc872);
}
.aw-sc-tick {
  position: absolute;
  left: 50%;
  top: 100%;
  width: 2px;
  height: 0.56em;
  transform: translateX(-50%);
  border-radius: 1px;
  background: var(--aw-accent, #ffc872);
  opacity: 0.85;
}
.aw-sc-pin[data-offscreen="true"] .aw-sc-tick { display: none; }
.aw-sc-row {
  display: inline-flex;
  align-items: center;
  gap: 0.38em;
  max-width: 100%;
}
.aw-sc-icon,
.aw-sc-arrow {
  flex: 0 0 auto;
  width: 0.92em;
  height: 0.92em;
  color: var(--aw-accent, #ffc872);
}
.aw-sc-icon[hidden],
.aw-sc-arrow[hidden] { display: none; }
.aw-sc-kind {
  flex: 0 0 auto;
  font-size: 0.84em;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--aw-accent, #ffc872);
}
.aw-sc-title {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--aw-text, #f3f6fb);
}
.aw-sc-dist {
  flex: 0 0 auto;
  font-size: 0.92em;
  color: var(--aw-dim, #c3ccdc);
  font-variant-numeric: tabular-nums;
}
.aw-sc-new {
  flex: 0 0 auto;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-accent, #ffc872);
}
.aw-sc-new[hidden] { display: none; }
.aw-sc-hint {
  font-size: 0.86em;
  color: var(--aw-dim, #c3ccdc);
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.aw-sc-hint[hidden] { display: none; }
@media (prefers-reduced-motion: reduce) {
  .aw-sc-pin,
  .aw-sc-arrow,
  .aw-sc-tick {
    transition: none;
    animation: none;
  }
}
@media (prefers-reduced-transparency: reduce) {
  .aw-sc-pin {
    background: #0a0d14;
  }
}
@media (prefers-contrast: more) {
  .aw-sc-pin {
    background: #0a0d14;
    border-width: 2px;
    border-color: var(--aw-text, #f3f6fb);
  }
}
@media (forced-colors: active) {
  .aw-sc-pin {
    background: Canvas;
    color: CanvasText;
    border-color: Highlight;
    box-shadow: none;
  }
  .aw-sc-icon,
  .aw-sc-arrow,
  .aw-sc-kind,
  .aw-sc-new {
    color: Highlight;
  }
  .aw-sc-tick {
    background: Highlight;
  }
  .aw-sc-title,
  .aw-sc-dist,
  .aw-sc-hint {
    color: CanvasText;
  }
}
`,Dg=Eg,Og={ground:`M6 1.5 L10.5 6 L6 10.5 L1.5 6 Z`,arch:`M1.5 9.5 A4.5 4.5 0 0 1 10.5 9.5 L8.8 9.5 A2.8 2.8 0 0 0 3.2 9.5 Z`,water:`M6 1.2 C8.8 4.6 10 6.8 10 8.2 A4 4 0 0 1 2 8.2 C2 6.8 3.2 4.6 6 1.2 Z`,landmark:`M6 1.2 L10.8 10.2 L1.2 10.2 Z`};function kg(e){let t=e.createElementNS(Tg,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-sc-icon`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(Tg,`path`);return n.setAttribute(`d`,Og.ground),n.setAttribute(`fill`,`currentColor`),t.append(n),{svg:t,path:n}}function Ag(e){let t=e.createElementNS(Tg,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-sc-arrow`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(Tg,`polygon`);return n.setAttribute(`points`,`10.5,6 2.5,1.8 4.4,6 2.5,10.2`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}function jg(e){let t=e.documentElement?.dataset?.[gg];return t===`1`||t===`true`}var Mg={id:`survey-callouts`,area:`top-left`,order:99,mount({api:e,state:t,el:n}){let r=n.ownerDocument,i=r.defaultView,a=l(),o={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:1.2},s=Array.from({length:3},()=>({x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0})),c=Array.from({length:3},()=>({x:0,y:0,halfW:0,halfH:0,active:!1}));n.hidden=!0;let u=!1,d=!1,f=!1,m=!1,h=0,g=[],_=null,x=null,S=null,C=null,w=[],T=i?.matchMedia?.(`(prefers-reduced-motion: reduce)`)??null,E=i?.matchMedia?.(`(forced-colors: active)`)??null,D=null,O=()=>T?.matches??!1,k=()=>E?.matches??!1,A=()=>!!(n.closest(`.aw-ui`)?.classList.contains(`aw-clean`)||r.documentElement?.classList.contains(`aw-clean`)||r.body?.classList.contains(`aw-clean`)),j=()=>!!(e.readViewSnapshot||_),M=t=>{try{if(e.readViewSnapshot?.(t))return!0}catch{}try{if(_?.(t))return!0}catch{}return!1},N=(e,t=!1)=>{if(C!==e||t){C=e;try{p.event(`ui.survey_callouts.mode`,t?{mode:e,fallback:!0}:{mode:e})}catch{}}},P=()=>{if(!f||m)return;let e=S,t=fg(n,x,O(),k());for(let e=0;e<w.length;e++){let n=w[e];n&&t.root.append(n.root)}e?.destroy(),S=t,N(t.mode)},F=()=>{if(f)return;f=!0,n.append(v(`style`,{},Dg)),S=fg(n,x,O(),k()),N(S.mode);let e=r.createDocumentFragment();for(let t=0;t<3;t++){let{svg:t,path:n}=kg(r),i=Ag(r);i.setAttribute(`hidden`,``);let a=v(`span`,{class:`aw-sc-kind`}),o=v(`span`,{class:`aw-sc-title`}),s=v(`span`,{class:`aw-sc-dist`}),c=v(`span`,{class:`aw-sc-new`,hidden:!0},`New`),l=v(`span`,{class:`aw-sc-hint`,hidden:!0}),u=v(`span`,{class:`aw-sc-tick`,"aria-hidden":`true`}),d=v(`div`,{class:`aw-sc-pin`,role:`group`,hidden:!0,"data-offscreen":`false`,"data-primary":`false`,"data-arch":`false`},v(`div`,{class:`aw-sc-row`},t,i,a,o,s,c),l,u);w.push({root:d,iconSvg:t,iconPath:n,arrow:i,kindEl:a,titleEl:o,distEl:s,newEl:c,hintEl:l,lastId:``,lastTitle:``,lastKind:``,lastIcon:`ground`,lastDist:``,lastHint:``,lastPrimary:!1,lastNew:!1,lastArch:!1,lastOff:!1,lastAriaLabel:``,lastX:NaN,lastY:NaN,lastDeg:NaN,halfW:0,halfH:0,sizeDirty:!1,visibleThisFrame:!1}),e.append(d)}if(S.root.append(e),typeof MutationObserver<`u`){D=new MutationObserver(()=>{m||(A()?(I(),L()):u&&d&&g.length>0&&(z(),V()))});let e=n.closest(`.aw-ui`);e&&D.observe(e,{attributes:!0,attributeFilter:[`class`]}),r.documentElement&&D.observe(r.documentElement,{attributes:!0,attributeFilter:[`class`]}),r.body&&D.observe(r.body,{attributes:!0,attributeFilter:[`class`]})}},I=()=>{if(h!==0&&i){try{i.cancelAnimationFrame(h)}catch{}h=0}},L=()=>{let e=!1;for(let t=0;t<w.length;t++){let n=w[t];n&&!n.root.hidden&&(n.root.hidden=!0,e=!0)}if(e&&S){let e=S.mode;S.notifyDirty(),S.mode!==e&&N(S.mode,!0)}},R=()=>!m&&u&&d&&!A()&&g.length>0&&j(),z=()=>{let e=Math.min(g.length,3);if(!u||!d||A()||e===0||!M(a)){L();return}let r=n.clientWidth||i?.innerWidth||1280,l=n.clientHeight||i?.innerHeight||720;o.pos.ts0=a.ts0,o.pos.s=a.s,o.pos.u=a.u,o.pos.h=a.h,o.yaw=a.yaw,o.pitch=a.pitch,o.fovRad=a.fovRad;let f=t.ring.radiusM,p=t.ring.circumferenceM,m=O(),h=!1,_=!1;for(let t=0;t<e;t++){let e=g[t],n=w[t],i=s[t],a=c[t];if(!e||!n||!i||!a)continue;if(De(o,e.pos,f,p,r,l,i,34),!Number.isFinite(i.distanceM)||!Number.isFinite(i.x)||!Number.isFinite(i.y)||m&&i.offScreen){n.root.hidden||(n.root.hidden=!0,h=!0),n.visibleThisFrame=!1,n.sizeDirty=!1,a.active=!1;continue}let u=n.root.hidden;u&&(n.root.hidden=!1,h=!0),n.visibleThisFrame=!0;let d=!!u||n.halfW===0;e.id!==n.lastId&&(n.lastId=e.id,b(n.root,`data-pin-id`,e.id)),e.isPrimary!==n.lastPrimary&&(n.lastPrimary=e.isPrimary,b(n.root,`data-primary`,String(e.isPrimary)),h=!0),e.isArch!==n.lastArch&&(n.lastArch=e.isArch,b(n.root,`data-arch`,String(e.isArch)),h=!0),e.title!==n.lastTitle&&(n.lastTitle=e.title,y(n.titleEl,e.title),d=!0,h=!0),e.kindLabel!==n.lastKind&&(n.lastKind=e.kindLabel,y(n.kindEl,e.kindLabel),d=!0,h=!0);let v=sg(e);v!==n.lastIcon&&(n.lastIcon=v,b(n.iconPath,`d`,Og[v]),b(n.root,`data-icon`,v),h=!0);let x=de(i.distanceM);x!==n.lastDist&&(n.lastDist=x,y(n.distEl,x),d=!0,h=!0),e.isNew!==n.lastNew&&(n.lastNew=e.isNew,n.newEl.hidden=!e.isNew,d=!0,h=!0);let S=e.isPrimary&&e.scaleHint?e.scaleHint:``;S!==n.lastHint&&(n.lastHint=S,S.length>0?(y(n.hintEl,S),n.hintEl.hidden=!1):(y(n.hintEl,``),n.hintEl.hidden=!0),d=!0,h=!0),i.offScreen!==n.lastOff&&(n.lastOff=i.offScreen,b(n.root,`data-offscreen`,String(i.offScreen)),n.iconSvg.toggleAttribute(`hidden`,i.offScreen),n.arrow.toggleAttribute(`hidden`,!i.offScreen),d=!0,h=!0);let C=`${e.kindLabel}: ${e.title}, ${x}${e.isNew?`, new`:``}${i.offScreen?`, off-screen`:``}`;C!==n.lastAriaLabel&&(n.lastAriaLabel=C,b(n.root,`aria-label`,C)),n.sizeDirty=d,d&&(_=!0)}if(_)for(let t=0;t<e;t++){let e=w[t];e?.visibleThisFrame&&e.sizeDirty&&(e.halfW=e.root.offsetWidth*.5,e.halfH=e.root.offsetHeight*.5,e.sizeDirty=!1)}for(let t=0;t<e;t++){let e=w[t],n=s[t],i=c[t];if(!e||!n||!i||!e.visibleThisFrame)continue;let a=Math.max(12,e.halfW+12),o=Math.max(12,e.halfH+12),u=r>a*2?Math.max(a,Math.min(r-a,n.x)):r*.5,d=l>o*2?Math.max(o,Math.min(l-o,n.y)):l*.5;i.x=u,i.y=d,i.halfW=e.halfW,i.halfH=e.halfH,i.active=!n.offScreen}lg(c,l,34,e);for(let t=0;t<e;t++){let e=w[t],n=s[t],r=c[t];if(!e||!n||!r||e.root.hidden)continue;let i=n.offScreen?n.arrowDeg:0;ug(e.lastX,e.lastY,e.lastDeg,r.x,r.y,i)&&(e.lastX=r.x,e.lastY=r.y,e.lastDeg=i,e.root.dataset.x=r.x.toFixed(1),e.root.dataset.y=r.y.toFixed(1),e.root.style.transform=`translate3d(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px, 0) translate(-50%, -50%)`,n.offScreen&&(e.arrow.style.transform=`rotate(${i.toFixed(1)}deg)`),h=!0)}for(let t=e;t<w.length;t++){let e=w[t];e&&!e.root.hidden&&(e.root.hidden=!0,h=!0)}if(h&&S){let e=S.mode;S.notifyDirty(),S.mode!==e&&N(S.mode,!0)}},B=()=>{if(h=0,!R())L();else if(z(),R()&&i)try{h=i.requestAnimationFrame(B)}catch{h=0}},V=()=>{if(!R())I();else if(h===0&&i)try{h=i.requestAnimationFrame(B)}catch{h=0}},H=()=>{!m&&f&&(P(),u&&d&&(z(),V()))};T?.addEventListener?.(`change`,H),E?.addEventListener?.(`change`,H);let U=e=>{if(m)return;if(!e?.enabled){u=!1,d=!1,g=[],_=null,I(),f&&L(),n.hidden=!0;return}u=!0,d=!!e.visible,e.readView!==void 0&&(_=e.readView),e.pins!==void 0&&(g=e.pins);let t=e.canvas!==void 0&&e.canvas!==x;e.canvas!==void 0&&(x=e.canvas),d?(n.hidden=!1,F(),t&&P(),z(),V()):(I(),f&&L(),n.hidden=!0)},W=e=>{if(m||!e||typeof e!=`object`)return;let t=Cg(e.detail);t&&U(t)};try{r.addEventListener(mg,W)}catch{}jg(r)&&(u=!0,d=!0,n.hidden=!1,F());try{r.dispatchEvent(new CustomEvent(hg))}catch{}return{render(e){!m&&u&&d&&(e.size>0&&!e.has(`ring`)&&!e.has(`address`)||(z(),V()))},destroy(){if(!m){m=!0,u=!1,d=!1,f=!1,g=[],_=null,x=null,I();try{r.removeEventListener(mg,W)}catch{}try{T?.removeEventListener?.(`change`,H),E?.removeEventListener?.(`change`,H)}catch{}D?.disconnect(),D=null,S?.destroy(),S=null,w.length=0,n.replaceChildren(),n.hidden=!0}}}}},Ng=e({SURVEY_READOUT_CSS:()=>Lg,SURVEY_READOUT_STYLE_ID:()=>Ig,default:()=>Kg}),Pg=2;function Fg(e){return`${e.name}\0${e.ringClass}\0${e.radiusM}\0${e.circumferenceM??``}`}var Ig=`aw-survey-readout-style`,Lg=`
.aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.aw-panel.aw-p-survey-readout[hidden],
html.aw-clean .aw-panel.aw-p-survey-readout,
body.aw-clean .aw-panel.aw-p-survey-readout,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-survey-readout,
.aw-ui.aw-clean .aw-panel.aw-p-survey-readout,
.aw-clean .aw-panel.aw-p-survey-readout {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-survey-readout,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-survey-readout,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-survey-readout,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-survey-readout {
  max-height: calc(100dvh - 328px);
}
.aw-p-survey-readout .aw-survey-feature {
  display: flex;
  flex-direction: column;
  gap: 0.2em;
  margin-bottom: 0.4em;
  padding-bottom: 0.4em;
  border-bottom: 1px solid var(--aw-line);
}
.aw-p-survey-readout .aw-survey-feature[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-feature-meta {
  display: flex;
  align-items: center;
  gap: 0.45em;
  flex-wrap: wrap;
}
.aw-p-survey-readout .aw-survey-feature-kind {
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--aw-accent);
}
.aw-p-survey-readout .aw-survey-new {
  display: inline-block;
  padding: 0.08em 0.45em;
  border-radius: 999px;
  background: var(--aw-accent);
  color: #0a0d14;
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  line-height: 1.35;
}
.aw-p-survey-readout .aw-survey-new[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-feature-name {
  font-size: 1.15em;
  font-weight: 650;
  color: var(--aw-text);
  overflow-wrap: anywhere;
}
.aw-p-survey-readout .aw-mark-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  min-height: max(26px, 2em);
}
.aw-p-survey-readout .aw-mark-btn[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-scale {
  display: block;
  margin-top: 0.12em;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-p-survey-readout .aw-survey-scale[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-actions {
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  margin-top: 0.45em;
}
.aw-p-survey-readout .aw-survey-actions[hidden] { display: none; }
.aw-p-survey-readout .aw-copy-point-btn,
.aw-p-survey-readout .aw-repair-btn {
  align-self: flex-start;
  min-height: max(26px, 2em);
}
.aw-p-survey-readout .aw-copy-point-btn[hidden],
.aw-p-survey-readout .aw-repair-btn[hidden] {
  display: none;
}
.aw-p-survey-readout .aw-survey-link { width: 100%; }
.aw-p-survey-readout .aw-survey-link[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-history {
  margin-top: 0.5em;
  padding-top: 0.45em;
  border-top: 1px solid var(--aw-line);
  display: flex;
  flex-direction: column;
  gap: 0.28em;
}
.aw-p-survey-readout .aw-survey-history[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-delta {
  font-size: 0.86em;
  font-weight: 600;
  color: var(--aw-accent);
}
.aw-p-survey-readout .aw-survey-delta[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-pins {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2em;
}
.aw-p-survey-readout .aw-survey-pin[hidden] { display: none; }
.aw-p-survey-readout .aw-survey-pin-row,
.aw-p-survey-readout .aw-survey-pin-btn {
  width: 100%;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5em;
  font-size: 0.84em;
  padding: 0.2em 0.4em;
  border-radius: var(--aw-control-radius);
  text-align: left;
}
.aw-p-survey-readout .aw-survey-pin-row {
  color: var(--aw-text);
  background: var(--aw-surface-hi);
}
.aw-p-survey-readout .aw-survey-pin-btn {
  background: transparent;
  border: 1px solid transparent;
  color: var(--aw-dim);
  min-height: max(24px, 1.85em);
}
.aw-p-survey-readout .aw-survey-pin-btn[aria-pressed='true'] {
  color: var(--aw-text);
  border-color: var(--aw-control-line);
  background: var(--aw-control-bg);
}
.aw-p-survey-readout .aw-survey-pin-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aw-p-survey-readout .aw-survey-pin-dist {
  flex: none;
  color: var(--aw-dim);
}
@media (max-height: 460px) {
  .aw-ui.aw-phone .aw-p-survey-readout .aw-survey-bearing-dt,
  .aw-ui.aw-phone .aw-p-survey-readout .aw-survey-bearing,
  .aw-ui.aw-phone .aw-p-survey-readout .aw-survey-scale,
  .aw-ui.aw-phone .aw-p-survey-readout .aw-survey-actions,
  .aw-ui.aw-phone .aw-p-survey-readout .aw-survey-history {
    display: none;
  }
}
.aw-p-survey-readout button:focus-visible,
.aw-p-survey-readout input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-survey-readout,
  .aw-p-survey-readout * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-survey-readout,
  .aw-p-survey-readout .aw-survey-pin-row {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-survey-readout button,
  .aw-p-survey-readout button:hover:not(:disabled),
  .aw-p-survey-readout .aw-survey-pin-btn,
  .aw-p-survey-readout .aw-survey-pin-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-survey-readout input.aw-survey-link {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-p-survey-readout input.aw-survey-link::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-p-survey-readout .aw-survey-new {
    background: Highlight;
    color: HighlightText;
    border: 1px solid HighlightText;
  }
  .aw-p-survey-readout .aw-survey-pin-btn[aria-pressed='true'],
  .aw-p-survey-readout .aw-survey-pin-btn[aria-pressed='true']:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-survey-readout button:disabled,
  .aw-p-survey-readout .aw-survey-pin-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-survey-readout .aw-survey-pin-btn .aw-survey-pin-label,
  .aw-p-survey-readout .aw-survey-pin-btn .aw-survey-pin-dist {
    color: inherit;
  }
  .aw-p-survey-readout button:focus-visible,
  .aw-p-survey-readout input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Rg=new WeakMap;function zg(e){let t=Rg.get(e)??0;Rg.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-survey-readout-style`))return;let r=e.createElement(`style`);r.id=Ig,r.textContent=Lg,n.append(r)}function Bg(e){let t=Rg.get(e)??0,n=Math.max(0,t-1);n===0?(Rg.delete(e),e.getElementById(Ig)?.remove()):Rg.set(e,n)}function Vg(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}function Hg(e){return!!(e.isComposing||e.keyCode===229)}function Ug(e){try{return!!(e.querySelector(`dialog[open]`)||e.querySelector(`[role="dialog"][aria-modal="true"]:not([hidden])`))}catch{return!1}}function Wg(e,t){try{return e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||t.closest(`.aw-clean`)||t.closest(`.aw-ui.aw-clean`)?!0:!!e.querySelector(`.aw-ui.aw-clean`)}catch{return!1}}function Gg(e,t){if(typeof e.origin==`string`)return e.origin;try{if(typeof t?.location?.origin==`string`)return t.location.origin}catch{}try{if(typeof globalThis.location?.origin==`string`)return globalThis.location.origin}catch{}return`https://arcward.invalid`}var Kg={id:`survey-readout`,area:`top-right`,order:10,mount({api:e,state:t,el:n,set:r,toast:i}){let a=n.ownerDocument,o=a.defaultView,s=l(),c=v(`h2`,{},`Survey`);c.style.margin=`0`;let u=v(`button`,{type:`button`,class:`aw-mark-btn`,"aria-keyshortcuts":`m`,title:`Set waypoint on surveyed spot (M, pad X)`,hidden:!0},`Mark`,v(`kbd`,{"aria-hidden":`true`},`M`)),d=v(`button`,{type:`button`,"aria-label":`Clear survey readout`},`Clear`);d.addEventListener(`click`,()=>{se||r({survey:null})});let f=v(`span`,{class:`aw-survey-feature-kind`}),p=v(`span`,{class:`aw-survey-new`,hidden:!0},`New`),m=v(`div`,{class:`aw-survey-feature-name`}),h=v(`div`,{class:`aw-survey-feature`,hidden:!0},v(`div`,{class:`aw-survey-feature-meta`},f,p),m),_=v(`div`,{class:`aw-title`}),b=v(`dd`),x=v(`dt`,{class:`aw-survey-bearing-dt`,hidden:!0},`Bearing`),S=v(`dd`,{class:`aw-survey-bearing`,hidden:!0}),C=v(`dt`,{},`Surface`),w=v(`dd`),T=v(`dt`,{},`Depth`),E=v(`dd`),D=v(`dt`,{},`Distance`),O=v(`span`),k=v(`span`,{class:`aw-survey-scale`,hidden:!0}),A=v(`dd`,{},O,k),j=v(`dl`,{class:`aw-facts`},v(`dt`,{},`Target`),b,x,S,C,w,T,E,D,A),M=v(`button`,{type:`button`,class:`aw-repair-btn`,title:`Restore this artificial-light relay segment`,hidden:!0},`Repair segment`),N=v(`button`,{type:`button`,class:`aw-copy-point-btn`,title:`Copy a direct link to this surveyed spot`},`Copy link`),P=v(`input`,{type:`text`,readonly:!0,class:`aw-link aw-survey-link`,"aria-label":`Link to surveyed spot`,hidden:!0});P.addEventListener(`blur`,()=>{se||(P.hidden=!0)}),P.addEventListener(`keydown`,e=>{se||Hg(e)||e.key!==`Escape`||(e.preventDefault(),e.stopPropagation(),P.hidden=!0,N.focus())});let F=v(`div`,{class:`aw-survey-actions`,hidden:!0},M,N,P),I=v(`div`,{class:`aw-survey-delta`,hidden:!0}),L=v(`ol`,{class:`aw-survey-pins`,"aria-label":`Recent survey pins`}),R=[];for(let e=0;e<3;e++){let t=v(`span`,{class:`aw-survey-pin-label`}),n=v(`span`,{class:`aw-survey-pin-dist`});if(e===0){let e=v(`li`,{class:`aw-survey-pin`,hidden:!0},v(`div`,{class:`aw-survey-pin-row`,"aria-current":`true`},t,n));R.push({item:e,label:t,dist:n}),L.append(e)}else{let r=e,i=v(`button`,{type:`button`,class:`aw-survey-pin-btn`,"aria-pressed":`false`,title:`Compare current survey against this pin`},t,n);i.addEventListener(`click`,()=>{se||(ae=r,ce())});let a=v(`li`,{class:`aw-survey-pin`,hidden:!0},i);R.push({item:a,label:t,dist:n,btn:i}),L.append(a)}}let z=v(`div`,{class:`aw-survey-history`,hidden:!0},I,L),B=v(`div`,{class:`aw-row`},c,v(`span`,{class:`aw-grow`}),d),V=v(`span`,{class:`aw-sr-only`,role:`status`,"aria-live":`polite`}),H=v(`div`,{class:`aw-body`},B,h,_,j,F,z,V),U,W=!1,G=!1,ee=null,K=Fg(t.ring),q,te=null,J=null,Y=null,X=null,Z=null,Q=null,ne=null,re=``,$=null,ie=[],ae=1,oe=!1,se=!1,ce=()=>{let e=ie.length>=2&&t.survey!==null&&t.survey.kind!==`sky`;if(z.hidden=!e,!e)return;let n=Math.max(1,Math.min(ae,ie.length-1));ae=n;let r=ie[0],i=ie[n],a=r?.pos&&i?.pos?Xh(i.pos,r.pos,t.ring.radiusM,t.ring.circumferenceM):r?.localPos&&i?.localPos?Zh(i.localPos,r.localPos):null;I.hidden=a===null,a&&y(I,a.text);for(let e=0;e<3;e++){let t=R[e];if(!t)continue;let r=ie[e];t.item.hidden=!r,r&&(y(t.label,`${e+1}. ${r.label}`),y(t.dist,r.distance??``),t.btn&&t.btn.setAttribute(`aria-pressed`,e===n?`true`:`false`))}},le=e=>{let n=t.atlas?.entries;if(n&&n.length!==0){if(n!==q){q=n;let e=new Map;for(let t of n)e.set(g(t.ref),t);te=e}return te?.get(e)}},ue=t=>{if(t.kind===`sky`)return null;let n=t.feature?le(g(t.feature.ref))?.pos:void 0;if(n)return n;if(e.getSurveyHitPos)try{let n=e.getSurveyHitPos(t);if(n)return n}catch{}return Z},de=()=>{if(!Xt(e.explore,t.address.flags))return null;let n=t.survey;if(!e.setWaypoint||!n||n.kind===`sky`)return null;let r=ue(n);if(!r)return null;let i=re||n.sector||n.kind;return n.feature?{pos:r,label:i,feature:n.feature.ref}:{pos:r,label:i}};M.addEventListener(`click`,()=>{if(se)return;let n=t.survey,a=n?.artificial;if(n&&a&&e.repairArtificialSegment&&!a.repaired){try{e.repairArtificialSegment(a.segmentIndex)}catch{return}i(`Restored Relay Segment${typeof a.segmentNumber==`number`&&Number.isFinite(a.segmentNumber)?` #${Math.round(a.segmentNumber)}`:``}`),r({survey:{...n,artificial:{...a,fault:`nominal`,health:1,repaired:!0}}})}}),N.addEventListener(`click`,async()=>{let t=$;if(!se&&t)try{if(await(e.copyText?e.copyText(t):navigator.clipboard.writeText(t)),se||$!==t)return;i(`Point link copied`),P.hidden=!0}catch{if(se||$!==t)return;Vg(e,a),P.value=t,P.hidden=!1,P.focus(),P.select(),i(`Copy the link from the box`)}});let fe=()=>{if(se)return!1;let t=de();if(!t||!e.setWaypoint)return!1;try{e.setWaypoint(t)}catch{return!1}return i(`Marked ${t.label}`),!0};u.addEventListener(`click`,()=>{fe()});let pe=e=>{se||Hg(e)||e.code!==`KeyM`||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||en(e.target)||Ug(a)||Wg(a,n)||fe()&&(e.preventDefault(),e.stopImmediatePropagation())};a.addEventListener(`keydown`,pe,!0);let me=o?tn(o,Pg,()=>de()!==null,()=>{fe()}):null;return{render(r){if(se||r.size>0&&!r.has(`survey`)&&!r.has(`atlas`)&&!r.has(`address`)&&!r.has(`ring`))return;let i=t.survey,c=Xt(e.explore,t.address.flags),l=i!==U,v=Fg(t.ring),j=v!==K;if(j&&(K=v,ie=[],ae=1,P.hidden=!0),!i){U=i,W=c,G=!1,ee=null,J=null,Y=null,X=null,Z=null,Q=null,ne=null,re=``,$=null,P.hidden=!0,H.remove(),me?.sync();return}let I=c&&i.feature!==void 0?le(g(i.feature.ref))!==void 0:!1;if(l){P.hidden=!0,ne=t.address;let n=!1;if(e.readViewSnapshot)try{n=!!e.readViewSnapshot(s)}catch{n=!1}if(n)J={ts0:s.ts0,s:s.s,u:s.u,h:s.h},Y=s.yaw,X=s.pitch;else{let e=Bh(t.address.look);J=null,Y=e?.yaw??null,X=e?.pitch??null}Z=i.kind!==`sky`&&i.distanceM!==void 0&&J?Oe({pos:J,yaw:Y??0,pitch:X??0},i.distanceM,t.ring.radiusM,t.ring.circumferenceM):null,Q=i.kind!==`sky`&&Z===null?Vh(t.address,Y,X,i.distanceM,t.ring.radiusM,t.ring.circumferenceM):null}let L=ue(i),R=qh(Gg(e,o),ne??t.address,i,J,L,t.ring.radiusM,t.ring.circumferenceM,Q),z=!l&&ie[0]?.survey===i&&ie[0].pos!==L;if(!l&&!j&&!z&&c===W&&I===G&&R===ee)return;U=i,W=c,G=I,R!==ee&&(P.hidden=!0),ee=R,$=R,oe||(oe=!0,zg(a)),H.isConnected||n.append(H);let q=wh(c?i:{...i,feature:void 0}),te=c&&q.feature!==void 0;h.hidden=!te,te&&q.feature?(y(f,q.feature.kindLabel),y(m,q.feature.name),p.hidden=!q.feature.isNew,re=q.feature.name):(p.hidden=!0,re=q.title);let fe=de()!==null;u.hidden=!fe,fe&&!u.isConnected?B.insertBefore(u,d):!fe&&u.isConnected&&u.remove(),me?.sync(),y(_,q.title),y(b,q.kindLabel);let pe=Y!==null&&X!==null?Wh(Y,X,i.kind):null;x.hidden=pe===null,S.hidden=pe===null,pe!==null&&y(S,pe);let he=q.material!==null;y(C,i.artificial?`Status`:`Surface`),C.hidden=!he,w.hidden=!he,q.material!==null&&y(w,q.material);let ge=q.depth!==null;T.hidden=!ge,E.hidden=!ge,q.depth!==null&&y(E,q.depth);let _e=q.distance!==null;D.hidden=!_e,A.hidden=!_e,q.distance!==null&&y(O,q.distance);let ve=_e?Kh(i.distanceM):null;k.hidden=ve===null,ve!==null&&y(k,ve);let ye=!!(e.repairArtificialSegment&&i.artificial&&i.artificial.fault!==`nominal`&&!i.artificial.repaired);M.hidden=!ye,N.hidden=$===null,F.hidden=$===null&&!ye,i.kind!==`sky`&&(l||ie[0]?.survey!==i?(ie=Jh(ie,{survey:i,label:re,distance:q.distance,pos:L,localPos:Q},3),ae=1):ie[0]&&(ie[0].label=re,ie[0].pos=L)),ce(),y(V,q.announcement)},destroy(){se||(se=!0,a.removeEventListener(`keydown`,pe,!0),me?.destroy(),oe&&(oe=!1,Bg(a)))}}}},qg=`survival`,Jg=`arcward:survival`,Yg=`arcward:survival-ready`,Xg=`arcward:survival-action`,Zg={nominal:`Nominal`,advisory:`Advisory`,warning:`Warning`,critical:`Critical`},Qg=new Set([`nominal`,`advisory`,`warning`,`critical`]);function $g(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function e_(e,t,n,r){return typeof e!=`number`||!Number.isFinite(e)?r:$g(e,t,n)}function t_(e){return typeof e!=`number`||!Number.isFinite(e)?`OK`:e<=20?`CRIT`:e<=45?`LOW`:`OK`}function n_(e){return typeof e==`string`&&Object.hasOwn(Zg,e)?Zg[e]:Zg.nominal}function r_(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function i_(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=r_(e,`hazards`),n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=r_(e,`alert`),i=typeof r==`string`&&Qg.has(r)?r:`nominal`,a=r_(e,`ambientTempC`),o=typeof a==`number`&&Number.isFinite(a)?$g(a,-273,500):18,s=r_(e,`respawnCount`),c=typeof s==`number`&&Number.isFinite(s)?Math.max(0,Math.round(s)):0,l=r_(e,`visible`);return{active:!!r_(e,`active`),visible:typeof l!=`boolean`||l,hydration:e_(r_(e,`hydration`),0,100,100),nutrition:e_(r_(e,`nutrition`),0,100,100),warmth:e_(r_(e,`warmth`),0,100,100),air:e_(r_(e,`air`),0,100,100),health:e_(r_(e,`health`),0,100,100),ambientTempC:o===0?0:o,airDensity:e_(r_(e,`airDensity`),0,1,1),wetness:e_(r_(e,`wetness`),0,1,0),sheltered:!!r_(e,`sheltered`),pressurized:!!r_(e,`pressurized`),alert:i,hazards:{dehydrated:!!r_(n,`dehydrated`),hungry:!!r_(n,`hungry`),chilled:!!r_(n,`chilled`),hypoxia:!!r_(n,`hypoxia`),overheated:!!r_(n,`overheated`),fallImpact:!!r_(n,`fallImpact`),sheltered:!!r_(n,`sheltered`),incapacitated:!!r_(n,`incapacitated`)},needsRespawn:!!r_(e,`needsRespawn`),lastFallSpeedMps:e_(r_(e,`lastFallSpeedMps`),0,1e4,0),lastFallDamage:e_(r_(e,`lastFallDamage`),0,100,0),respawnCount:c===0?0:c}}var a_=e({SURVIVAL_HUD_CSS:()=>s_,default:()=>m_,mountSurvivalPanel:()=>p_}),o_=`aw-survival-style`,s_=`
.aw-panel.aw-p-survival {
  min-width: 17em;
  max-width: min(22.5em, calc(100vw - 24px));
  max-width: min(22.5em, calc(100dvw - 24px));
  padding: 0.62em 0.8em;
  border-radius: var(--aw-radius, 0.8em);
  background: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.86)));
  background-color: var(--aw-bg, rgb(10 15 26 / var(--aw-bg-alpha, 0.86)));
  color: var(--aw-text, #f4f7fc);
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.26));
}
.aw-panel.aw-p-survival[hidden],
html.aw-clean .aw-panel.aw-p-survival,
body.aw-clean .aw-panel.aw-p-survival,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-survival,
.aw-ui.aw-clean .aw-panel.aw-p-survival,
.aw-clean .aw-panel.aw-p-survival {
  display: none;
}
.aw-survival-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
}
.aw-survival-title {
  font-size: 0.88em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-survival-badges {
  display: flex;
  align-items: center;
  gap: 0.32em;
}
.aw-survival-alert {
  padding: 0.12em 0.48em;
  border-radius: 999px;
  font-size: 0.72em;
  font-weight: 700;
  border: 1px solid #485b7a;
  background: #141a28;
  color: #86e0a2;
}
.aw-survival-alert[data-alert="advisory"] {
  background: #232a18;
  color: #fde68a;
  border-color: #eab308;
}
.aw-survival-alert[data-alert="warning"] {
  background: #332312;
  color: #ffd089;
  border-color: #f59e0b;
}
.aw-survival-alert[data-alert="critical"] {
  background: #3d1820;
  color: #ffd4d4;
  border-color: #f87171;
}
.aw-survival-shelter {
  font-size: 0.72em;
  font-weight: 600;
  color: #bfe6ff;
}
.aw-survival-env {
  margin-top: 0.22em;
  font-size: 0.75em;
  font-variant-numeric: tabular-nums;
  color: #cbd7ea;
}
.aw-survival-meters {
  display: flex;
  flex-direction: column;
  gap: 0.26em;
  margin-top: 0.42em;
}
.aw-survival-meter-row {
  display: grid;
  grid-template-columns: 4.1em 1fr 2.4em 2.7em;
  align-items: center;
  gap: 0.4em;
  font-size: 0.78em;
  font-variant-numeric: tabular-nums;
}
.aw-survival-meter-row[hidden] {
  display: none;
}
.aw-survival-meter-label {
  color: #dbe7f5;
  font-weight: 600;
}
.aw-survival-bar {
  height: 0.42em;
  border-radius: 999px;
  background: #1c2538;
  border: 1px solid #3c4d6b;
  overflow: hidden;
}
.aw-survival-fill {
  height: 100%;
  width: 100%;
  background: #7fe3a8;
  border-radius: 999px;
}
.aw-survival-fill[data-tier="LOW"] {
  background: #ffc872;
}
.aw-survival-fill[data-tier="CRIT"] {
  background: #ff8f8f;
}
.aw-survival-pct {
  text-align: right;
  color: #f4f7fc;
}
.aw-survival-tier {
  text-align: center;
  font-size: 0.85em;
  font-weight: 700;
  color: #86e0a2;
}
.aw-survival-tier[data-tier="LOW"] {
  color: #ffd089;
}
.aw-survival-tier[data-tier="CRIT"] {
  color: #ffb8b8;
}
.aw-survival-hazards {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3em;
  margin-top: 0.38em;
}
.aw-survival-hazards[hidden] {
  display: none;
}
.aw-survival-hazard-chip {
  padding: 0.1em 0.44em;
  border-radius: 0.35em;
  background: #3d1820;
  border: 1px solid #f87171;
  color: #ffe2e2;
  font-size: 0.72em;
  font-weight: 700;
}
.aw-survival-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.34em;
  margin-top: 0.44em;
}
.aw-ui button.aw-survival-btn,
button.aw-survival-btn {
  padding: 0.24em 0.58em;
  border-radius: 0.42em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-survival-btn:hover:not(:disabled),
button.aw-survival-btn:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-survival-btn:disabled,
button.aw-survival-btn:disabled {
  background: #1d2433;
  background-color: #1d2433;
  color: #9ba8bf;
  border-color: #3a4559;
  cursor: not-allowed;
}
.aw-ui button.aw-survival-respawn,
button.aw-survival-respawn {
  padding: 0.26em 0.68em;
  border-radius: 0.42em;
  border: 1px solid #ffd28a;
  background: #f0b65a;
  background-color: #f0b65a;
  color: #0b111c;
  font-size: 0.76em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-survival-respawn[hidden],
button.aw-survival-respawn[hidden] {
  display: none;
}
.aw-ui button.aw-survival-respawn:hover:not(:disabled),
button.aw-survival-respawn:hover:not(:disabled) {
  background: #ffc872;
  background-color: #ffc872;
}
.aw-ui button.aw-survival-btn:focus-visible,
.aw-ui button.aw-survival-respawn:focus-visible,
button.aw-survival-btn:focus-visible,
button.aw-survival-respawn:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-panel.aw-p-survival,
  .aw-survival-fill,
  .aw-ui button.aw-survival-btn,
  .aw-ui button.aw-survival-respawn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-survival,
  .aw-survival-alert,
  .aw-survival-alert[data-alert="advisory"],
  .aw-survival-alert[data-alert="warning"],
  .aw-survival-alert[data-alert="critical"] {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-survival-hazard-chip {
    forced-color-adjust: auto;
    border: 1px solid Highlight;
  }
  .aw-survival-fill {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-ui button.aw-survival-btn,
  .aw-ui button.aw-survival-btn:hover:not(:disabled),
  button.aw-survival-btn,
  button.aw-survival-btn:hover:not(:disabled),
  .aw-ui button.aw-survival-respawn,
  .aw-ui button.aw-survival-respawn:hover:not(:disabled),
  button.aw-survival-respawn,
  button.aw-survival-respawn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-survival-btn:hover:not(:disabled),
  button.aw-survival-btn:hover:not(:disabled),
  .aw-ui button.aw-survival-respawn:hover:not(:disabled),
  button.aw-survival-respawn:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ui button.aw-survival-btn:disabled,
  button.aw-survival-btn:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border: 2px solid GrayText;
  }
  .aw-ui button.aw-survival-btn:focus-visible,
  .aw-ui button.aw-survival-respawn:focus-visible,
  button.aw-survival-btn:focus-visible,
  button.aw-survival-respawn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,c_=s_,l_=new WeakMap;function u_(e){if(!e||typeof e.createElement!=`function`)return!1;let t=e.head??e.documentElement;if(!t)return!1;let n=l_.get(e);if(n)return n.refs+=1,n.style.isConnected||t.appendChild(n.style),!0;let r=typeof e.getElementById==`function`?e.getElementById(o_):null;if(r)return l_.set(e,{style:r,refs:1}),!0;let i=e.createElement(`style`);return i.id=o_,i.textContent=c_,t.appendChild(i),l_.set(e,{style:i,refs:1}),!0}function d_(e){let t=l_.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),l_.delete(e)))}var f_=[[`dehydrated`,`Thirsty`],[`hungry`,`Hungry`],[`chilled`,`Chilled`],[`hypoxia`,`Thin Air`],[`overheated`,`Overheated`],[`fallImpact`,`Fall Shock`],[`incapacitated`,`Incapacitated`]];function p_(e){let t=e.ownerDocument??document;e.hidden=!0,e.replaceChildren();let n=!1,r=!1,i=!1,a=``,o=``,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null;function w(e){if(i)return;let n={action:e};try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(Xg,{detail:n}))}catch{}}function T(e){let t=v(`div`,{class:`aw-survival-fill`,"data-tier":`OK`}),n=v(`span`,{class:`aw-survival-pct`},`100%`),r=v(`span`,{class:`aw-survival-tier`,"data-tier":`OK`},`OK`);return{row:v(`div`,{class:`aw-survival-meter-row`},v(`span`,{class:`aw-survival-meter-label`},e),v(`div`,{class:`aw-survival-bar`},t),n,r),fill:t,pct:n,tier:r}}function E(e,t,n=!0){if(!e||(e.row.hidden=!n,!n))return;let r=Math.round(t),i=t_(t);e.fill.style.width=`${r}%`,b(e.fill,`data-tier`,i),y(e.pct,`${r}%`),b(e.tier,`data-tier`,i),y(e.tier,i)}function D(){if(n)return;n=!0,r=u_(t),s=v(`span`,{class:`aw-survival-alert`,"data-alert":`nominal`},`Nominal`),c=v(`span`,{class:`aw-survival-shelter`},`Open Air`);let i=v(`div`,{class:`aw-survival-head`},v(`span`,{class:`aw-survival-title`},`Exploration Vitals`),v(`div`,{class:`aw-survival-badges`},c,s));l=v(`div`,{class:`aw-survival-env`},`18°C · Air 100%`),g=T(`Water`),_=T(`Food`),x=T(`Warmth`),S=T(`Air`),C=T(`Health`);let a=v(`div`,{class:`aw-survival-meters`},g.row,_.row,x.row,S.row,C.row);u=v(`div`,{class:`aw-survival-hazards`,hidden:!0}),d=v(`button`,{type:`button`,class:`aw-survival-btn`,"data-action":`drink`},`Drink`),d.addEventListener(`click`,()=>w(`drink`)),f=v(`button`,{type:`button`,class:`aw-survival-btn`,"data-action":`eat`},`Eat`),f.addEventListener(`click`,()=>w(`eat`)),p=v(`button`,{type:`button`,class:`aw-survival-btn`,"data-action":`rest-warm`},`Rest`),p.addEventListener(`click`,()=>w(`rest-warm`)),m=v(`button`,{type:`button`,class:`aw-survival-respawn`,"data-action":`respawn`,hidden:!0},`Respawn at Shelter`),m.addEventListener(`click`,()=>w(`respawn`));let o=v(`div`,{class:`aw-survival-actions`},d,f,p,m);h=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),e.append(i,l,a,u,o,h)}function O(t){if(i)return;let n=i_(t);if(!n)return;if(!n.active||n.visible===!1){e.hidden=!0;return}if(D(),e.hidden=!1,s&&(b(s,`data-alert`,n.alert),y(s,n_(n.alert))),c&&y(c,n.pressurized?`Pressurized`:n.sheltered?`Sheltered`:`Open Air`),l){let e=Math.round(n.airDensity*100),t=n.wetness>=.4?` · Wet`:n.wetness>=.15?` · Damp`:``,r=Math.round(n.ambientTempC)||0;y(l,`${r}°C · Air ${e}%${t}`)}E(g,n.hydration),E(_,n.nutrition),E(x,n.warmth),E(S,n.air),E(C,n.health,n.health<99.5||n.needsRespawn||n.hazards.incapacitated);let r=[];for(let[e,t]of f_)n.hazards[e]&&r.push(t);let w=r.join(`,`);u&&w!==o&&(o=w,r.length===0?(u.hidden=!0,u.replaceChildren()):(u.hidden=!1,u.replaceChildren(...r.map(e=>v(`span`,{class:`aw-survival-hazard-chip`},e)))));let T=n.needsRespawn||n.hazards.incapacitated;d&&(d.disabled=T||n.hydration>=99.5),f&&(f.disabled=T||n.nutrition>=99.5),p&&(p.disabled=T),m&&(m.hidden=!T);let O=`${n.alert}:${T}:${w}`;h&&O!==a&&(a=O,T?y(h,`Critical condition: respawn at last shelter available.`):n.alert!==`nominal`&&y(h,`${n_(n.alert)} vitals${r.length>0?`: ${r.join(`, `)}`:``}`))}function k(e){if(i||!e||typeof e!=`object`)return;let t=i_(e.detail);t&&O(t)}try{t.addEventListener(Jg,k)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(Yg))}catch{}return{applySnapshot:O,render(){},destroy(){if(!i){i=!0,n=!1,a=``,o=``;try{t.removeEventListener(Jg,k)}catch{}r&&(r=!1,d_(t)),e.replaceChildren(),e.hidden=!0,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null}}}}var m_={id:`survival`,area:`bottom-left`,order:66,mount({el:e}){return p_(e)}},h_=e({TELEMETRY_DISMISSED_KEY:()=>g_,TELEMETRY_NOTICE_CSS:()=>v_,TELEMETRY_NOTICE_STYLE_ID:()=>__,default:()=>T_,syncTelemetryUrl:()=>w_}),g_=`arcward.ui.telemetryNoticeDismissed`,__=`aw-telemetry-notice-style`,v_=`
.aw-panel.aw-p-telemetry-notice {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.45em;
  padding: 0;
  border-radius: 999px;
  max-width: min(24em, calc(100dvw - 24px));
}
.aw-panel.aw-p-telemetry-notice[hidden],
html.aw-clean .aw-panel.aw-p-telemetry-notice,
body.aw-clean .aw-panel.aw-p-telemetry-notice,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-telemetry-notice,
.aw-ui.aw-clean .aw-panel.aw-p-telemetry-notice,
.aw-clean .aw-panel.aw-p-telemetry-notice {
  display: none;
}
.aw-panel.aw-p-telemetry-notice:has(.aw-privacy-card:not([hidden])) {
  padding: 0.78em 0.92em;
  border-radius: var(--aw-radius);
}
.aw-p-telemetry-notice .aw-privacy-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.4em 0.9em;
  border: 0;
  border-radius: 999px;
  background: transparent;
  font-weight: 500;
}
.aw-p-telemetry-notice .aw-privacy-trigger:hover:not(:disabled) {
  background: var(--aw-control-hover);
}
.aw-p-telemetry-notice:has(.aw-privacy-card:not([hidden])) .aw-privacy-trigger {
  padding: 0.25em 0.7em;
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  background: var(--aw-control-bg);
}
.aw-privacy-card { width: 100%; }
.aw-privacy-card[hidden] { display: none; }
.aw-privacy-status {
  margin: 0 0 0.35em;
  font-weight: 600;
  color: var(--aw-text);
  overflow-wrap: anywhere;
}
.aw-privacy-copy,
.aw-privacy-note {
  margin: 0 0 0.45em;
  color: var(--aw-text);
  line-height: 1.42;
  overflow-wrap: anywhere;
}
.aw-privacy-note {
  font-size: 0.92em;
  color: var(--aw-dim);
}
.aw-p-telemetry-notice button:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-telemetry-notice,
  .aw-p-telemetry-notice * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (prefers-contrast: more) {
  .aw-p-telemetry-notice .aw-privacy-trigger { border: 1.5px solid var(--aw-control-line); }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-telemetry-notice,
  .aw-p-telemetry-notice .aw-privacy-card {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-telemetry-notice .aw-privacy-status,
  .aw-p-telemetry-notice .aw-privacy-copy,
  .aw-p-telemetry-notice .aw-privacy-note {
    color: CanvasText;
  }
  .aw-p-telemetry-notice button,
  .aw-p-telemetry-notice button:hover:not(:disabled),
  .aw-p-telemetry-notice .aw-privacy-trigger,
  .aw-p-telemetry-notice .aw-privacy-trigger:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-p-telemetry-notice button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-telemetry-notice button:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,y_=new WeakMap;function b_(e){let t=y_.get(e)??0;y_.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-telemetry-notice-style`))return;let r=e.createElement(`style`);r.id=__,r.textContent=v_,n.append(r)}function x_(e){let t=y_.get(e)??0,n=Math.max(0,t-1);n===0?(y_.delete(e),e.getElementById(__)?.remove()):y_.set(e,n)}function S_(e){return{getItem(t){try{return(e??globalThis.localStorage)?.getItem(t)??null}catch{return null}},setItem(t,n){try{(e??globalThis.localStorage)?.setItem(t,n)}catch{}}}}function C_(){return globalThis.navigator?.globalPrivacyControl===!0}function w_(e,t,n){if(!n||typeof n.href!=`string`||!n.href)return null;let r;try{r=new URL(n.href)}catch{return null}if(r.protocol!==`http:`&&r.protocol!==`https:`)return null;let i=``;try{i=t.cookie??``}catch{}let a=u({search:``,cookie:i,gpc:!1})===e,o=r.searchParams.get(`telemetry`);if(!a)r.searchParams.set(`telemetry`,e?`on`:`off`);else if(o!==null)r.searchParams.delete(`telemetry`);else return null;let s=r.pathname.replace(/^\/{2,}/,`/`),c=`${s.startsWith(`/`)?s:`/${s}`}${r.search}${r.hash}`,l=String(n.pathname??`/`).replace(/^\/{2,}/,`/`);return c===`${l.startsWith(`/`)?l:`/${l}`}${n.search??``}${n.hash??``}`?null:c}var T_={id:`telemetry-notice`,area:`bottom-right`,order:20,mount({api:e,el:t,toast:n}){let r=S_(e.storage),i=e.gpc??C_(),a=i?!1:e.telemetry??u(),o=r.getItem(g_)===`1`,s=!i&&a&&!o,c=t.ownerDocument,l=!0;b_(c);let d=S(`privacy`),p=v(`h2`,{},`Privacy`),m=v(`p`,{class:`aw-privacy-status`}),h=v(`p`,{class:`aw-privacy-copy`}),g=v(`p`,{class:`aw-privacy-note`},`Changing this reloads the page so browser crash reporting updates too.`),_=i?null:v(`button`,{type:`button`,"data-action":`toggle`},`Turn off`),x=v(`button`,{type:`button`,"data-action":`dismiss`},`Got it`),C=v(`div`,{class:`aw-row`},..._?[_,x]:[x]),w=v(`div`,{id:d,class:`aw-privacy-card`},p,m,h,...i?[]:[g],C),T=v(`button`,{type:`button`,class:`aw-privacy-trigger`,"aria-expanded":String(s),"aria-controls":d},`Privacy`);t.append(w,T);let E=()=>{w.hidden=!s,b(T,`aria-expanded`,String(s)),i?(y(m,`Telemetry: Off (Global Privacy Control)`),y(h,`Telemetry is off because Global Privacy Control is active in your browser.`)):a?(y(m,`Telemetry: On`),y(h,`Performance and error telemetry is on by default so we can keep Arcward fast and stable. No accounts, personal data, or IP addresses are stored.`)):(y(m,`Telemetry: Off`),y(h,`Performance and error telemetry is off. Errors still print in your local developer console.`)),_&&y(_,a?`Turn off`:`Turn on`),y(x,o?`Close`:`Got it`)},D=!1;T.addEventListener(`click`,()=>{D||(s=!s,E())});let O=e=>{D||e.defaultPrevented||e.isComposing||e.keyCode===229||e.key===`Escape`&&s&&(e.preventDefault(),s=!1,E(),T.focus())};return t.addEventListener(`keydown`,O),x.addEventListener(`click`,()=>{D||(o=!0,r.setItem(g_,`1`),s=!1,E(),T.focus())}),_?.addEventListener(`click`,()=>{if(D)return;let t=!a;if(a=t,o=!0,r.setItem(g_,`1`),E(),n(t?`Telemetry turned on — reloading…`:`Telemetry turned off — reloading…`),e.setTelemetryConsent)e.setTelemetryConsent(t);else{f(t);let n=c.defaultView,r=n?.location??(typeof location<`u`?location:void 0),i=n?.history??(typeof history<`u`?history:void 0),a=w_(t,c,r);if(e.reload){if(a!==null&&i&&typeof i.replaceState==`function`)try{i.replaceState(i.state,``,a)}catch{}e.reload()}else if(a!==null)try{r?.assign?.(a)}catch{}else try{r?.reload?.()}catch{}}}),E(),{destroy(){D||(D=!0,t.removeEventListener(`keydown`,O),l&&(l=!1,x_(c)))}}}},E_=`arcward:ring-thermals`,D_=`arcward:ring-thermals-ready`,O_=new Set([`none`,`terminator`,`spire`,`cascade`,`waterfall`]),k_=new Set([`none`,`dawn`,`dusk`]);function A_(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function j_(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function M_(e,t){return Object.hasOwn(e,t)?e[t]:void 0}var N_=1e9;function P_(e,t,n){return typeof e==`number`&&Number.isFinite(e)?j_(e,t,n):void 0}function F_(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=!!M_(t,`active`),r=M_(t,`visible`),i=r===void 0||!!r,a=j_(A_(M_(t,`liftMps`),0),-50,50),o=P_(M_(t,`climbMps`),-100,100),s=M_(t,`source`),c=typeof s==`string`&&O_.has(s)?s:`none`,l=M_(t,`terminatorPhase`);return{active:n,visible:i,liftMps:a,climbMps:o,source:c,terminatorPhase:typeof l==`string`&&k_.has(l)?l:`none`,intensity:P_(M_(t,`intensity`),0,1),gliding:!!M_(t,`gliding`),airspeedMps:P_(M_(t,`airspeedMps`),0,N_),effectiveG:P_(M_(t,`effectiveG`),0,N_),airDensity:P_(M_(t,`airDensity`),0,N_)}}function I_(e){let t=typeof e==`number`&&Number.isFinite(e)?j_(e,-50,50):0;if(Math.abs(t)<.05)return{text:`0.0 m/s ·`,polarity:`calm`,arrow:`·`,ratio:0};let n=j_(t/16,-1,1);return t>0?{text:`+${t.toFixed(1)} m/s ↑`,polarity:`lift`,arrow:`↑`,ratio:n}:{text:`${t.toFixed(1)} m/s ↓`,polarity:`sink`,arrow:`↓`,ratio:n}}function L_(e,t=`none`){switch(e){case`terminator`:return t===`dusk`?`Terminator Dusk`:`Terminator Dawn`;case`spire`:return`Spire Uplift`;case`cascade`:return`Rim Cascade`;case`waterfall`:return`Waterfall Mist`;default:return`Calm Air`}}function R_(e){if(!e||typeof e!=`object`||Array.isArray(e))return``;let t=e,n=P_(M_(t,`airDensity`),0,N_),r=P_(M_(t,`effectiveG`),0,N_),i=M_(t,`gliding`)===!0,a=P_(M_(t,`airspeedMps`),0,N_),o=P_(M_(t,`climbMps`),-100,100);if(n!==void 0&&n<=0)return r===void 0?`Vacuum · no lift`:`Vacuum · ${r.toFixed(2)} g`;if(i){let e=[`Gliding`];return a!==void 0&&e.push(`${Math.round(a)} m/s`),r!==void 0&&e.push(`${r.toFixed(2)} g`),e.join(` · `)}if(o!==void 0&&Math.abs(o)>=.2){let e=o>0?`+`:``,t=r===void 0?``:` · ${r.toFixed(2)} g`;return`Climb ${e}${o.toFixed(1)} m/s${t}`}return``}var z_=e({THERMALS_CSS:()=>B_,default:()=>H_}),B_=`
.aw-panel.aw-p-thermals {
  min-width: 13.5em;
  max-width: 17.5em;
  padding: 0.48em 0.72em;
  border-radius: var(--aw-radius, 0.8em);
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.80)));
  background-color: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.80)));
  color: var(--aw-text, #f3f6fb);
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.24));
}
.aw-panel.aw-p-thermals[hidden],
html.aw-clean .aw-panel.aw-p-thermals,
body.aw-clean .aw-panel.aw-p-thermals,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-thermals,
.aw-ui.aw-clean .aw-panel.aw-p-thermals,
.aw-clean .aw-panel.aw-p-thermals {
  display: none;
}
.aw-p-thermals .aw-th-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.55em;
}
.aw-p-thermals .aw-th-rate {
  font-size: 0.96em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  color: var(--aw-text, #f3f6fb);
  white-space: nowrap;
}
.aw-p-thermals .aw-th-rate[data-polarity="lift"] {
  color: var(--aw-good, #7ef2a6);
}
.aw-p-thermals .aw-th-rate[data-polarity="sink"] {
  color: var(--aw-warn, #ffd07b);
}
.aw-p-thermals .aw-th-badge {
  font-size: 0.78em;
  font-weight: 600;
  color: var(--aw-dim, #c8d2e2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-p-thermals .aw-th-bar {
  position: relative;
  height: 0.44em;
  margin-top: 0.36em;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.16);
  border: 1px solid var(--aw-control-line, rgb(255 255 255 / 0.22));
  overflow: hidden;
}
.aw-p-thermals .aw-th-zero {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: rgb(255 255 255 / 0.55);
  pointer-events: none;
}
.aw-p-thermals .aw-th-fill-pos,
.aw-p-thermals .aw-th-fill-neg {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  transition: transform 0.09s linear;
  will-change: transform;
}
.aw-p-thermals .aw-th-fill-pos {
  left: 50%;
  transform-origin: left center;
  transform: scaleX(0);
  background: var(--aw-good, #7ef2a6);
}
.aw-p-thermals .aw-th-fill-neg {
  left: 0;
  transform-origin: right center;
  transform: scaleX(0);
  background: var(--aw-warn, #ffd07b);
}
.aw-p-thermals .aw-th-sub {
  margin-top: 0.32em;
  font-size: 0.78em;
  font-variant-numeric: tabular-nums;
  color: var(--aw-dim, #c8d2e2);
  min-height: 0;
}
.aw-p-thermals .aw-th-sub[hidden] {
  display: none;
}
.aw-p-thermals .aw-th-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-thermals .aw-th-fill-pos,
  .aw-p-thermals .aw-th-fill-neg {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-thermals {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: Highlight;
  }
  .aw-p-thermals .aw-th-rate,
  .aw-p-thermals .aw-th-badge,
  .aw-p-thermals .aw-th-sub {
    color: CanvasText;
  }
  .aw-p-thermals .aw-th-fill-pos,
  .aw-p-thermals .aw-th-fill-neg {
    forced-color-adjust: none;
    background: Highlight;
  }
  .aw-p-thermals .aw-th-bar {
    forced-color-adjust: none;
    background: Canvas;
    border-color: CanvasText;
  }
  .aw-p-thermals .aw-th-zero {
    forced-color-adjust: none;
    background: CanvasText;
  }
}
`,V_=B_,H_={id:`thermals`,area:`bottom-left`,order:25,mount({el:e}){let t=e.ownerDocument??document;e.hidden=!0;let n=!1,r=!1,i=null,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=``,p=``,m=``,h=()=>{if(r||n)return;r=!0,i=v(`style`,{},V_),a=v(`span`,{class:`aw-th-rate`,"data-polarity":`calm`},`0.0 m/s ·`),o=v(`span`,{class:`aw-th-badge`},`Calm Air`);let t=v(`div`,{class:`aw-th-head`},a,o);l=v(`div`,{class:`aw-th-fill-neg`}),c=v(`div`,{class:`aw-th-fill-pos`});let f=v(`div`,{class:`aw-th-zero`});s=v(`div`,{class:`aw-th-bar`,role:`meter`,"aria-label":`Vertical thermal lift rate`,"aria-valuemin":`-16`,"aria-valuemax":`16`,"aria-valuenow":`0.0`,"aria-valuetext":`0.0 m/s · Calm Air`},l,c,f),u=v(`div`,{class:`aw-th-sub`,hidden:``}),d=v(`div`,{class:`aw-th-live`,"aria-live":`polite`,"aria-atomic":`true`}),e.setAttribute(`aria-label`,`Thermal lift variometer`),e.append(i,t,s,u,d)},g=t=>{if(n||!t)return;if(!t.active||t.visible===!1){e.hidden=!0;return}h(),e.hidden=!1;let r=I_(t.liftMps),i=L_(t.source,t.terminatorPhase),g=R_(t);if(a&&(y(a,r.text),b(a,`data-polarity`,r.polarity)),o&&y(o,i),s){let e=typeof t.liftMps==`number`&&Number.isFinite(t.liftMps)?t.liftMps:0,n=r.polarity===`calm`?0:Math.max(-16,Math.min(16,e));b(s,`aria-valuenow`,n.toFixed(1)),b(s,`aria-valuetext`,`${r.text} ${i}`)}if(c&&l){let e=Math.max(r.ratio,0),t=Math.max(-r.ratio,0),n=`scaleX(${Number(e.toFixed(3))})`,i=`scaleX(${Number(t.toFixed(3))})`;n!==p&&(c.style.transform=n,p=n),i!==m&&(l.style.transform=i,m=i)}u&&(g.length>0?(y(u,g),u.hidden=!1):u.hidden=!0);let _=`${t.source}:${t.terminatorPhase??`none`}`;d&&_!==f&&(f=_,y(d,`${i}, ${r.text}`))},_=e=>{if(n||!e||typeof e!=`object`)return;let t=F_(e.detail);t&&g(t)};t.addEventListener(E_,_);try{t.dispatchEvent(new CustomEvent(D_))}catch{}return{render(){},destroy(){n||(n=!0,r=!1,f=``,p=``,m=``,t.removeEventListener(E_,_),i?.remove(),e.replaceChildren(),e.hidden=!0,i=null,a=null,o=null,s=null,c=null,l=null,u=null,d=null)}}}},U_=e({MAX_TIME_SPECTACLES:()=>12,MAX_TIME_SPECTACLE_KIND_LEN:()=>32,MAX_TIME_SPECTACLE_LABEL_LEN:()=>64,TIME_CSS:()=>Q_,TIME_STYLE_ID:()=>Z_,default:()=>rv}),W_=0,G_=5;function K_(e,t){if(e&&typeof e==`object`&&!Array.isArray(e))return Object.hasOwn(e,t)?e[t]:void 0}function q_(e,t){let n=``,r=!0;for(let t=0;t<e.length;t++){let i=e.charCodeAt(t);i<=32||i>=127&&i<=159?r||=(n+=` `,!0):(n+=e[t],r=!1)}let i=n.trim();if(i.length<=t)return i;let a=t>0&&i.charCodeAt(t-1)>=55296&&i.charCodeAt(t-1)<=56319?t-1:t;return i.slice(0,a)}function J_(e){return Number.isFinite(e)&&e>0?e:0}function Y_(e){if(!Number.isFinite(e))return 0;if(e>=0&&e<1)return e===0?0:e;let t=(e%1+1)%1;return t>=1||t===0?0:t}function X_(e){if(!Array.isArray(e)||e.length===0)return[];let t=[];for(let n=0;n<e.length&&t.length<12;n++){if(!Object.hasOwn(e,n))continue;let r=e[n];if(!r||typeof r!=`object`||Array.isArray(r))continue;let i=K_(r,`kind`),a=K_(r,`label`),o=K_(r,`dayFraction`);if(typeof i!=`string`||typeof a!=`string`||typeof o!=`number`||!Number.isFinite(o))continue;let s=q_(i,32),c=q_(a,64);if(s.length===0||c.length===0)continue;let l=K_(r,`leadS`),u=typeof l==`number`&&Number.isFinite(l)&&l>0?l:void 0;t.push({kind:s,label:c,dayFraction:Y_(o),...u===void 0?{}:{leadS:u}})}return t}var Z_=`aw-time-style`,Q_=`
.aw-panel.aw-p-time[hidden],
html.aw-clean .aw-panel.aw-p-time,
body.aw-clean .aw-panel.aw-p-time,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-time,
.aw-ui.aw-clean .aw-panel.aw-p-time,
.aw-clean .aw-panel.aw-p-time {
  display: none;
}
.aw-p-time button:focus-visible,
.aw-p-time input[type="range"]:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-time,
  .aw-p-time *,
  .aw-p-time input[type="range"]::-webkit-slider-thumb,
  .aw-p-time input[type="range"]::-moz-range-thumb {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-time {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-p-time button,
  .aw-p-time button:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-p-time button[aria-pressed="true"],
  .aw-p-time button[aria-pressed="true"]:hover:not(:disabled) {
    border: 2px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-p-time button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-time .aw-value,
  .aw-p-time .aw-label {
    color: CanvasText;
  }
  .aw-p-time input[type="range"]::-webkit-slider-runnable-track {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-p-time input[type="range"]::-moz-range-track {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-p-time input[type="range"]::-webkit-slider-thumb {
    background: Highlight;
    border: 1px solid CanvasText;
    box-shadow: none;
  }
  .aw-p-time input[type="range"]::-moz-range-thumb {
    background: Highlight;
    border: 1px solid CanvasText;
    box-shadow: none;
  }
  .aw-p-time button:focus-visible,
  .aw-p-time input[type="range"]:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,$_=new WeakMap;function ev(e){let t=$_.get(e)??0;$_.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-time-style`))return;let r=e.createElement(`style`);r.id=Z_,r.textContent=Q_,n.append(r)}function tv(e){let t=$_.get(e)??0,n=Math.max(0,t-1);n===0?($_.delete(e),e.getElementById(Z_)?.remove()):$_.set(e,n)}function nv(e){if(e.length===0)return``;let t=``;for(let n=0;n<e.length;n++){let r=e[n];if(!r)continue;n>0&&(t+=`|`);let i=r.leadS!==void 0&&Number.isFinite(r.leadS)?r.leadS:0;t+=`${r.kind}:${r.label}:${Y_(r.dayFraction).toFixed(6)}:${i}`}return t}var rv={id:`time`,area:`bottom-left`,order:0,mount({api:e,state:t,el:n,set:r,invalidate:i}){let a=J_(t.timeScale)||1,o=v(`button`,{type:`button`,"data-action":`pause`,"aria-pressed":`false`},`Pause`),s=v(`span`,{class:`aw-time-spectacles`,role:`group`,"aria-label":`Jump to next spectacle`,hidden:!0});s.style.display=`none`,s.style.marginLeft=`auto`,s.style.gap=`4px`,s.style.alignItems=`center`,s.style.flexWrap=`wrap`;let c=v(`div`,{class:`aw-row`},o,s);c.style.flexWrap=`wrap`;let l=S(`speed`),u=v(`input`,{id:l,type:`range`,min:0,max:5,step:.01,"aria-valuetext":``}),d=v(`output`,{for:l,class:`aw-value`}),f=S(`day`),p=v(`input`,{id:f,type:`range`,min:0,max:1,step:.001}),m=v(`output`,{for:f,class:`aw-value`}),h=v(`div`,{class:`aw-body`},c,v(`div`,{class:`aw-row`},v(`label`,{for:l,class:`aw-label`},`Speed`),u,d),v(`div`,{class:`aw-row`},v(`label`,{for:f,class:`aw-label`},`Time of day`),p,m)),g=C(`Time`,h);n.append(g.heading,h);let _=n.ownerDocument,y=_.defaultView,b=!0;ev(_);let x=!1,w=null,T=null,E=``,D=``,O=null,k=``,A=``,j=``,M,N=``,P=[],F=[],I=t=>{try{e.setTimeOfDay(t)}catch{}try{r({dayFraction:t})}catch{}},L=t=>{try{e.setTimeScale(t)}catch{}try{r({timeScale:t})}catch{}},R=()=>{try{i()}catch{}},z=e=>{if(e===M)return;M=e;let t=X_(e),n=nv(t);if(n!==N){if(N=n,t.length===0){s.hidden=!0,s.style.display=`none`;for(let e of P)e.hidden=!0;F.length=0}else{s.hidden=!1,s.style.display=`inline-flex`;for(let e=0;e<t.length;e++){let n=t[e];if(!n)continue;let r=P[e];if(!r){let t=e;r=v(`button`,{type:`button`}),r.style.padding=`0.22em 0.42em`,r.style.fontSize=`0.88em`,r.style.whiteSpace=`nowrap`,r.style.minWidth=`24px`,r.style.minHeight=`24px`,r.addEventListener(`click`,()=>{if(x)return;let e=F[t];e!==void 0&&(k=``,I(e))}),P.push(r),s.append(r)}let i=Y_(n.dayFraction),a=he(i),o=n.leadS!==void 0&&Number.isFinite(n.leadS)&&n.leadS>0?Math.round(n.leadS):0;F[e]=i,r.hidden=!1,r.dataset.spectacle=n.kind,r.textContent=n.label;let c=n.label.toLowerCase();r.setAttribute(`aria-label`,o>0?`Jump to next ${c}, ${o} seconds before (${a})`:`Jump to next ${c} (${a})`),r.title=o>0?`${n.label} · ${a} (${o} s lead)`:`${n.label} · ${a}`}for(let e=t.length;e<P.length;e++){let t=P[e];t&&(t.hidden=!0)}F.length=t.length}}},B=e=>{w&&H(w,e.pointerId)},V=()=>{try{y?.removeEventListener(`pointerup`,B),y?.removeEventListener(`pointercancel`,B)}catch{}},H=(e,t)=>{if(!(x||w!==e)&&(t===void 0||T===null||t===T)){if(T!==null&&typeof e.hasPointerCapture==`function`)try{e.hasPointerCapture(T)&&e.releasePointerCapture(T)}catch{}e===u?E=``:k=``,w=null,T=null,V(),R()}};for(let e of[u,p])e.addEventListener(`pointerdown`,t=>{if(!x){if(w&&w!==e&&H(w),w=e,T=t.pointerId,typeof e.setPointerCapture==`function`)try{e.setPointerCapture(t.pointerId)}catch{}try{y?.addEventListener(`pointerup`,B),y?.addEventListener(`pointercancel`,B)}catch{}}}),e.addEventListener(`pointerup`,t=>H(e,t.pointerId)),e.addEventListener(`pointercancel`,t=>H(e,t.pointerId)),e.addEventListener(`lostpointercapture`,t=>H(e,t.pointerId)),e.addEventListener(`blur`,()=>H(e));let U=e=>{let t=J_(e);t>0&&(a=t),L(t)};return o.addEventListener(`click`,()=>{if(x)return;let e=J_(t.timeScale);e>0&&(a=e),U(e===0?a:0)}),u.addEventListener(`input`,()=>{if(x)return;let e=Number(u.value);if(!Number.isFinite(e))return;let t=Math.min(G_,Math.max(W_,e));E=``,U(ve(t))}),p.addEventListener(`input`,()=>{if(x)return;let e=Number(p.value);if(!Number.isFinite(e))return;k=``;let t=Y_(e);I(t)}),{render(e){if(x)return;let n=!e||e.size===0;if(!n&&!e.has(`timeScale`)&&!e.has(`dayFraction`)&&!e.has(`ring`))return;(n||e.has(`ring`))&&z(t.ring?.spectacles);let r=n,i=J_(t.timeScale);if(n||e.has(`timeScale`)){r=!0;let e=i===0;O!==e&&(O=e,o.setAttribute(`aria-pressed`,String(e)),o.textContent=e?`Play`:`Pause`);let t=e?a:i;if(w!==u){let e=String(ye(t));E!==e&&(E=e,u.value=e)}let n=me(t);D!==n&&(D=n,d.textContent=n,u.setAttribute(`aria-valuetext`,n))}if(n||e.has(`dayFraction`)){let e=Y_(t.dayFraction);if(w!==p){let t=String(e);k!==t&&(k=t,p.value=t)}let n=he(e);A!==n&&(A=n,r=!0,m.textContent=n,p.setAttribute(`aria-valuetext`,n))}if(r){let e=`${A||he(Y_(t.dayFraction))} · ${i===0?`paused`:D||me(i)}`;j!==e&&(j=e,g.summary.textContent=e)}},destroy(){if(!x){if(x=!0,w&&T!==null&&typeof w.hasPointerCapture==`function`)try{w.hasPointerCapture(T)&&w.releasePointerCapture(T)}catch{}w=null,T=null,V(),b&&(b=!1,tv(_))}}}}},iv=`ui-tool-dock`,av=`arcward:tool-dock`,ov=`arcward:tool-dock-action`,sv=`arcward:tool-dock-ready`,cv=[{id:`explore`,label:`Explore`},{id:`build`,label:`Build & Mark`},{id:`craft`,label:`Craft & Photo`},{id:`settings`,label:`Modes & Settings`}],lv=new Set(cv.map(e=>e.id));function uv(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function dv(e,t){if(e.length<=t)return e;let n=t>0&&e.charCodeAt(t-1)>=55296&&e.charCodeAt(t-1)<=56319?t-1:t;return e.slice(0,n)}function fv(e,t){return typeof e==`string`?dv(uv(e).trim(),t):``}function pv(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function mv(e){if(!e||typeof e!=`object`||Array.isArray(e))return{active:!1,items:[]};let t=e,n=pv(t,`active`)===!0,r=pv(t,`open`),i=typeof r==`boolean`?r:void 0,a=pv(t,`items`),o=Array.isArray(a)?a:[],s=[],c=new Set;for(let e of o){if(s.length>=256)break;if(!e||typeof e!=`object`||Array.isArray(e))continue;let t=e,n=fv(pv(t,`id`),64),r=fv(pv(t,`label`),80);if(!n||!r||c.has(n))continue;c.add(n);let i=fv(pv(t,`category`),32).toLowerCase(),a=lv.has(i)?i:`explore`,o=fv(pv(t,`description`),160),l=fv(pv(t,`shortcut`),16)||void 0,u=fv(pv(t,`flag`),64)||void 0,d=fv(pv(t,`badge`),24)||void 0;s.push({id:n,label:r,description:o,category:a,...l?{shortcut:l}:{},...u?{flag:u}:{},active:pv(t,`active`)===!0,...d?{badge:d}:{}})}return{active:n,...i===void 0?{}:{open:i},items:s}}function hv(e,t){if(!Array.isArray(e))return[];let n=typeof t==`string`?uv(t).trim().toLowerCase():``;return n?e.filter(e=>{if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e,r=pv(t,`label`),i=pv(t,`description`),a=pv(t,`id`),o=pv(t,`flag`),s=pv(t,`shortcut`);return typeof r==`string`&&r.toLowerCase().includes(n)||typeof i==`string`&&i.toLowerCase().includes(n)||typeof a==`string`&&a.toLowerCase().includes(n)||typeof o==`string`&&o.toLowerCase().includes(n)||typeof s==`string`&&s.toLowerCase().includes(n)}):e}var gv=e({TOOL_DOCK_CSS:()=>yv,TOOL_DOCK_PANEL_ID:()=>_v,TOOL_DOCK_STYLE_ID:()=>vv,default:()=>Tv}),_v=`tool-dock`,vv=`aw-tool-dock-style`,yv=`
.aw-panel.aw-p-tool-dock {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-tool-dock[hidden],
html.aw-clean .aw-panel.aw-p-tool-dock,
body.aw-clean .aw-panel.aw-p-tool-dock,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-tool-dock,
.aw-ui.aw-clean .aw-panel.aw-p-tool-dock,
.aw-clean .aw-panel.aw-p-tool-dock,
html.aw-clean dialog.aw-tooldock-dialog,
body.aw-clean dialog.aw-tooldock-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-tooldock-dialog,
.aw-ui.aw-clean dialog.aw-tooldock-dialog,
.aw-clean dialog.aw-tooldock-dialog {
  display: none;
}
.aw-ui button.aw-tooldock-open,
button.aw-tooldock-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: 32px;
  padding: 0.36em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #101726;
  color: #f4f7fc;
  font-size: 0.85em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-tooldock-open:hover:not(:disabled),
button.aw-tooldock-open:hover:not(:disabled) {
  background: #1a253a;
  border-color: #c2f0ff;
}
dialog.aw-tooldock-dialog {
  box-sizing: border-box;
  width: min(36rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 140px);
  margin: auto;
  padding: 0.95rem 1.1rem;
  border-radius: 0.85em;
  border: 1px solid #75b4de;
  background: #0d1320;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: calc(0.86rem * clamp(0.75, var(--aw-scale, 1), 2));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-tooldock-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-tooldock-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-tooldock-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-tooldock-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-tooldock-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-tooldock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.65rem;
}
.aw-tooldock-title {
  margin: 0;
  font-size: 1.06em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-tooldock-search {
  box-sizing: border-box;
  width: 100%;
  min-height: 36px;
  margin-bottom: 0.75rem;
  padding: 0.45rem 0.7rem;
  border-radius: 0.5em;
  border: 1px solid #486285;
  background: #090e18;
  color: #f4f7fc;
  font-size: 0.94em;
}
.aw-tooldock-search::placeholder {
  color: #9db0cb;
}
.aw-tooldock-list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.aw-tooldock-group {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.aw-tooldock-group-title {
  margin: 0;
  font-size: 0.76em;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #a9bed9;
}
.aw-ui button.aw-tooldock-item,
button.aw-tooldock-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  width: 100%;
  min-height: 44px;
  padding: 0.45rem 0.65rem;
  text-align: start;
  border-radius: 0.5em;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: #141c2c;
  color: #f4f7fc;
  cursor: pointer;
}
.aw-ui button.aw-tooldock-item:hover:not(:disabled),
button.aw-tooldock-item:hover:not(:disabled),
.aw-ui button.aw-tooldock-item[data-selected="true"],
button.aw-tooldock-item[data-selected="true"] {
  background: #1d2a42;
  border-color: #93e5ff;
}
.aw-tooldock-item-main {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
  flex: 1 1 auto;
}
.aw-tooldock-item-label {
  font-weight: 600;
  color: #f4f7fc;
}
.aw-tooldock-item-desc {
  font-size: 0.82em;
  color: #c2d2e8;
}
.aw-tooldock-item-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex: 0 0 auto;
}
.aw-tooldock-badge {
  padding: 0.14em 0.52em;
  border-radius: 999px;
  font-size: 0.76em;
  font-weight: 600;
  background: #1d2a42;
  color: #c7e8ff;
  border: 1px solid #4d7ea8;
}
.aw-tooldock-badge[data-active="true"] {
  background: #ffc872;
  color: #0a0d14;
  border-color: #ffc872;
}
.aw-tooldock-empty {
  margin: 0.5rem 0;
  padding: 0.9rem;
  text-align: center;
  color: #c2d2e8;
  border: 1px dashed #486285;
  border-radius: 0.5em;
}
.aw-ui button.aw-tooldock-open:focus-visible,
.aw-ui button.aw-tooldock-item:focus-visible,
.aw-tooldock-dialog button:focus-visible,
.aw-tooldock-search:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-tool-dock,
  .aw-p-tool-dock *,
  dialog.aw-tooldock-dialog,
  dialog.aw-tooldock-dialog * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  dialog.aw-tooldock-dialog,
  .aw-tooldock-empty {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid CanvasText;
  }
  .aw-ui button.aw-tooldock-open,
  .aw-ui button.aw-tooldock-open:hover:not(:disabled),
  button.aw-tooldock-open,
  button.aw-tooldock-open:hover:not(:disabled),
  .aw-ui button.aw-tooldock-item,
  .aw-ui button.aw-tooldock-item:hover:not(:disabled),
  button.aw-tooldock-item,
  button.aw-tooldock-item:hover:not(:disabled),
  .aw-tooldock-dialog button,
  .aw-tooldock-dialog button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-tooldock-item[data-selected="true"],
  .aw-ui button.aw-tooldock-item[data-selected="true"]:hover:not(:disabled),
  button.aw-tooldock-item[data-selected="true"],
  button.aw-tooldock-item[data-selected="true"]:hover:not(:disabled),
  .aw-tooldock-badge[data-active="true"] {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-tooldock-badge {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-tooldock-item-label,
  .aw-tooldock-item-desc {
    color: inherit;
  }
  .aw-ui button.aw-tooldock-open:disabled,
  button.aw-tooldock-open:disabled,
  .aw-ui button.aw-tooldock-item:disabled,
  button.aw-tooldock-item:disabled,
  .aw-tooldock-dialog button:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-tooldock-search {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-tooldock-search::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-tooldock-open:focus-visible,
  .aw-ui button.aw-tooldock-item:focus-visible,
  .aw-tooldock-dialog button:focus-visible,
  .aw-tooldock-search:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,bv=new WeakMap;function xv(e){let t=bv.get(e)??0;bv.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-tool-dock-style`))return;let r=e.createElement(`style`);r.id=vv,r.textContent=yv,n.append(r)}function Sv(e){let t=bv.get(e)??0,n=Math.max(0,t-1);n===0?(bv.delete(e),e.getElementById(vv)?.remove()):bv.set(e,n)}function Cv(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=t.getAttribute?.(`contenteditable`)?.toLowerCase();if(n===``||n===`true`||n===`plaintext-only`)return!0;let r=t.getAttribute?.(`role`)?.toLowerCase();if(r===`textbox`||r===`searchbox`||r===`combobox`)return!0;let i=t.tagName?.toUpperCase();if(i===`TEXTAREA`||i===`SELECT`)return!0;if(i===`INPUT`){let e=t.type?.toLowerCase();return e!==`button`&&e!==`submit`&&e!==`reset`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`file`&&e!==`color`&&e!==`image`}return!1}function wv(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}var Tv={id:_v,area:`top-right`,order:4,mount({api:e,el:t}){t.hidden=!0;let n=t.ownerDocument,r=!1,i=!1,a=!1,o=[],s=[],c=0,l=null,u=null,d=null,f=null,p=null,m=()=>{try{return typeof n.querySelector==`function`&&n.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null}catch{return!1}},h=()=>{try{return!!(t.closest?.(`.aw-ui.aw-clean`)||t.closest?.(`.aw-clean`)||n.documentElement?.classList?.contains(`aw-clean`)||n.body?.classList?.contains(`aw-clean`))}catch{return!1}},g=e=>{e!==a&&(a=e,e?xv(n):Sv(n))},_=()=>{if(!u)return;if(u.open)try{typeof u.close==`function`?u.close():u.removeAttribute(`open`)}catch{u.removeAttribute(`open`)}l&&b(l,`aria-expanded`,`false`);let e=p?.isConnected?p:l;if(p=null,!r&&e?.isConnected&&typeof e.focus==`function`)try{e.focus()}catch{}},y=e=>{_();let t={id:e.id,...e.flag?{flag:e.flag}:{},active:e.active};try{n.dispatchEvent(new CustomEvent(ov,{detail:t}))}catch{}},x=()=>{if(!f)return;let e=d?.value??``,t=hv(o,e);if(t.length===0){s=[],c=0,f.replaceChildren(v(`p`,{class:`aw-tooldock-empty`},`No matching tools or actions.`));return}let i=[],a=[];for(let e of cv){let n=t.filter(t=>t.category===e.id);if(n.length!==0){a.push({label:e.label,items:n});for(let e of n)i.push(e)}}s=i,c=Math.max(0,Math.min(c,s.length-1));let l=n.createDocumentFragment(),u=0;for(let e of a){let t=v(`div`,{class:`aw-tooldock-group`,role:`group`,"aria-label":e.label},v(`h3`,{class:`aw-tooldock-group-title`},e.label));for(let n of e.items){let e=u++,i=[];n.shortcut&&i.push(v(`kbd`,{"aria-hidden":`true`},n.shortcut)),i.push(v(`span`,{class:`aw-tooldock-badge`,"data-active":n.active?`true`:`false`},n.badge??(n.active?`Open`:`Enable`)));let a=v(`button`,{type:`button`,class:`aw-tooldock-item`,"data-tool-id":n.id,"data-selected":e===c?`true`:`false`},v(`span`,{class:`aw-tooldock-item-main`},v(`span`,{class:`aw-tooldock-item-label`},n.label),v(`span`,{class:`aw-tooldock-item-desc`},n.description)),v(`span`,{class:`aw-tooldock-item-meta`},...i));a.addEventListener(`click`,()=>{r||y(n)}),t.append(a)}l.append(t)}f.replaceChildren(l)},C=()=>{if(r||!i||!u||u.open||h())return;let t=n.activeElement;p=t&&t!==n.body?t:l,wv(e,n),d&&(d.value=``),c=0,x();try{typeof u.showModal==`function`?u.showModal():b(u,`open`,``)}catch{b(u,`open`,``)}l&&b(l,`aria-expanded`,`true`);try{d?.focus()}catch{}},w=()=>{if(l&&u)return;let e=S(`tool-dock-dialog`),n=S(`tool-dock-title`);l=v(`button`,{type:`button`,class:`aw-tooldock-open`,"aria-haspopup":`dialog`,"aria-controls":e,"aria-expanded":`false`,"aria-keyshortcuts":`/`,title:`Open Command & Tool Dock (/)`},`Tools`,v(`kbd`,{"aria-hidden":`true`},`/`)),l.addEventListener(`click`,()=>{r||C()});let i=v(`button`,{type:`button`,"aria-label":`Close Command & Tool Dock`},`Close`);i.addEventListener(`click`,()=>{r||_()}),d=v(`input`,{type:`search`,class:`aw-tooldock-search`,placeholder:`Filter tools & actions…`,"aria-label":`Filter tools and actions`,autocomplete:`off`}),d.addEventListener(`input`,()=>{c=0,x()}),d.addEventListener(`keydown`,e=>{if(!(r||e.isComposing||e.keyCode===229)){if(e.key===`ArrowDown`&&s.length>0)e.preventDefault(),c=(c+1)%s.length,x();else if(e.key===`ArrowUp`&&s.length>0)e.preventDefault(),c=(c-1+s.length)%s.length,x();else if(e.key===`Enter`&&s.length>0){e.preventDefault();let t=s[c]??s[0];t&&y(t)}}}),f=v(`div`,{class:`aw-tooldock-list`}),u=v(`dialog`,{id:e,class:`aw-tooldock-dialog`,"aria-labelledby":n},v(`div`,{class:`aw-tooldock-head`},v(`h2`,{id:n,class:`aw-tooldock-title`},`Command & Tool Dock`),i),d,f),u.addEventListener(`cancel`,e=>{r||(e.preventDefault(),_())}),u.addEventListener(`keydown`,e=>{r||e.isComposing||e.keyCode===229||e.key===`Escape`&&!e.defaultPrevented&&(e.preventDefault(),_())}),u.addEventListener(`click`,e=>{if(r||!u||e.target!==u||typeof u.getBoundingClientRect!=`function`)return;let t=u.getBoundingClientRect();Number.isFinite(t.left)&&Number.isFinite(t.right)&&Number.isFinite(t.top)&&Number.isFinite(t.bottom)&&(e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom||_())}),t.replaceChildren(l,u)},T=()=>{_(),l=null,u=null,d=null,f=null,t.replaceChildren(),t.hidden=!0,g(!1)},E=e=>{if(r)return;let n=mv(e.detail);i=n.active,o=n.items,i?(g(!0),w(),t.hidden=!1,x(),n.open===!0?C():n.open===!1&&_()):T()},D=e=>{if(r||!i||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.code!==`Slash`&&e.key!==`/`)return;let t;try{t=typeof e.composedPath==`function`?e.composedPath()[0]:void 0}catch{t=void 0}Cv(e.target)||Cv(t)||Cv(n.activeElement)||m()||h()||(e.preventDefault(),C())};try{n.addEventListener(av,E),n.addEventListener(`keydown`,D),n.dispatchEvent(new CustomEvent(sv))}catch{}return{destroy(){if(!r){r=!0;try{n.removeEventListener(av,E),n.removeEventListener(`keydown`,D)}catch{}T()}}}}},Ev=e({MAX_STICK_RADIUS_PX:()=>256,TOUCH_CONTROLS_CSS:()=>kv,TOUCH_CONTROLS_STYLE_ID:()=>Ov,TOUCH_PANEL_ID:()=>Dv,default:()=>Pv}),Dv=`touch-controls`,Ov=`aw-touch-controls-style`,kv=`
.aw-panel.aw-p-touch-controls {
  padding: 0;
  border: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  margin-bottom: env(safe-area-inset-bottom, 0px);
  margin-right: env(safe-area-inset-right, 0px);
}
.aw-panel.aw-p-touch-controls[hidden],
html.aw-clean .aw-panel.aw-p-touch-controls,
body.aw-clean .aw-panel.aw-p-touch-controls,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-touch-controls,
.aw-ui.aw-clean .aw-panel.aw-p-touch-controls,
.aw-clean .aw-panel.aw-p-touch-controls {
  display: none;
}
.aw-p-touch-controls .aw-touch-pad {
  display: grid;
  grid-template-columns: repeat(2, auto);
  grid-template-areas: "fly jump" "down survey";
  gap: 12px;
  justify-content: end;
  align-items: end;
}
.aw-ui .aw-p-touch-controls .aw-touch-btn {
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  width: 64px;
  height: 64px;
  min-height: 64px;
  padding: 0;
  border-radius: 50%;
  border: 2px solid rgb(255 255 255 / 0.55);
  background: rgb(10 13 20 / 0.72);
  color: #ffffff;
  font: 600 13px/1.1 system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.4);
  transition: none;
}
.aw-ui .aw-p-touch-controls .aw-touch-btn.aw-touch-main {
  width: 76px;
  height: 76px;
  min-height: 76px;
}
.aw-ui .aw-p-touch-controls .aw-touch-btn[data-down="true"],
.aw-ui .aw-p-touch-controls .aw-touch-btn[aria-pressed="true"] {
  background: rgb(255 200 114 / 0.9);
  border-color: #ffc872;
  color: #0a0d14;
}
.aw-ui .aw-p-touch-controls .aw-touch-btn[hidden] { display: none; }
.aw-p-touch-controls [data-action="fly"] { grid-area: fly; justify-self: center; }
.aw-p-touch-controls [data-action="jump"] { grid-area: jump; justify-self: center; }
.aw-p-touch-controls [data-action="crouch"] { grid-area: down; justify-self: center; }
.aw-p-touch-controls [data-action="run"] { grid-area: down; justify-self: center; }
.aw-p-touch-controls [data-action="survey"] { grid-area: survey; }
.aw-p-touch-controls .aw-touch-stick {
  position: fixed;
  left: 0;
  top: 0;
  pointer-events: none;
  z-index: 1;
  border-radius: 50%;
  border: 2px solid rgb(255 255 255 / 0.5);
  background: rgb(10 13 20 / 0.28);
  will-change: transform;
}
.aw-p-touch-controls .aw-touch-stick.aw-sprinting {
  border-color: #ffc872;
  box-shadow: 0 0 0 3px rgb(255 200 114 / 0.35);
}
.aw-p-touch-controls .aw-touch-stick[hidden] { display: none; }
.aw-p-touch-controls .aw-touch-knob {
  position: absolute;
  width: 44px;
  height: 44px;
  margin: -22px 0 0 -22px;
  left: 50%;
  top: 50%;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.75);
  will-change: transform;
}
.aw-p-touch-controls .aw-touch-stick.aw-sprinting .aw-touch-knob {
  background: #ffc872;
}
.aw-p-touch-controls .aw-touch-speed {
  pointer-events: auto;
  touch-action: pan-x;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.45);
  background: rgb(10 13 20 / 0.78);
  color: #ffffff;
  font: 600 12px/1.1 system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.4);
}
.aw-p-touch-controls .aw-touch-speed[hidden] { display: none; }
.aw-p-touch-controls .aw-touch-speed input[type="range"] {
  width: 96px;
  min-height: 28px;
  margin: 0;
  accent-color: #ffc872;
  touch-action: pan-x;
}
.aw-p-touch-controls .aw-touch-speed-val {
  min-width: 5.5em;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.aw-ui .aw-p-touch-controls .aw-touch-btn:focus-visible,
.aw-p-touch-controls .aw-touch-speed input[type="range"]:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-touch-controls,
  .aw-p-touch-controls * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  .aw-ui .aw-p-touch-controls .aw-touch-btn,
  .aw-ui .aw-p-touch-controls .aw-touch-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    border-color: ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ui .aw-p-touch-controls .aw-touch-btn[data-down="true"],
  .aw-ui .aw-p-touch-controls .aw-touch-btn[aria-pressed="true"],
  .aw-ui .aw-p-touch-controls .aw-touch-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui .aw-p-touch-controls .aw-touch-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-p-touch-controls .aw-touch-stick {
    forced-color-adjust: auto;
    border-color: CanvasText;
  }
  .aw-p-touch-controls .aw-touch-stick.aw-sprinting {
    border-color: Highlight;
    box-shadow: none;
  }
  .aw-p-touch-controls .aw-touch-knob {
    background: CanvasText;
  }
  .aw-p-touch-controls .aw-touch-stick.aw-sprinting .aw-touch-knob {
    background: Highlight;
  }
  .aw-p-touch-controls .aw-touch-speed {
    forced-color-adjust: auto;
    border-color: CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ui .aw-p-touch-controls .aw-touch-btn:focus-visible,
  .aw-p-touch-controls .aw-touch-speed input[type="range"]:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Av=new WeakMap;function jv(e){let t=Av.get(e)??0;Av.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-touch-controls-style`))return;let r=e.createElement(`style`);r.id=Ov,r.textContent=kv,n.append(r)}function Mv(e){let t=Av.get(e)??0,n=Math.max(0,t-1);n===0?(Av.delete(e),e.getElementById(Ov)?.remove()):Av.set(e,n)}var Nv=60,Pv={id:Dv,area:`bottom-right`,order:100,mount({api:e,state:t,el:n,set:r,toast:i}){let a=e.setVirtualAction;if(typeof a!=`function`)return n.hidden=!0,{};let o=n.ownerDocument,s=o.defaultView??window,c=!1,l=!0;jv(o);let u=(e,t,n,r=!1)=>{let i=v(`button`,{type:`button`,class:r?`aw-touch-btn aw-touch-main`:`aw-touch-btn`,"aria-label":n,"data-action":t},e),o=-1,l,u=!1,p=e=>{l!==void 0&&(s.clearTimeout(l),l=void 0),u&&(u=!1,e&&a(t,!1))},m=e=>{if(o===-1||e!==void 0&&e.pointerId!==o)return;let n=o;o=-1,i.dataset.down=`false`;try{i.hasPointerCapture(n)&&i.releasePointerCapture(n)}catch{}a(t,!1)};i.addEventListener(`pointerdown`,e=>{if(!c&&(e.pointerType!==`mouse`||e.button===0)&&(e.preventDefault(),o===-1)){p(!1),o=e.pointerId;try{i.setPointerCapture(e.pointerId)}catch{}i.dataset.down=`true`,a(t,!0)}}),i.addEventListener(`pointerup`,m),i.addEventListener(`pointercancel`,m),i.addEventListener(`lostpointercapture`,m),i.addEventListener(`click`,e=>{c||o!==-1||e.detail>0||(l!==void 0&&s.clearTimeout(l),u||(u=!0,a(t,!0)),l=s.setTimeout(()=>{l=void 0,u&&(u=!1,a(t,!1))},Nv))});let h=()=>{m(),p(!0)};return d.push(h),t===`crouch`&&(f=h),i},d=[],f,p=u(`Survey`,`survey`,`Survey what you are aiming at`,!0),m=u(`Jump`,`jump`,`Jump`),h=u(`Down`,`crouch`,`Fly down`),g=!1,y=v(`button`,{type:`button`,class:`aw-touch-btn`,"aria-pressed":`false`,"aria-label":`Toggle sprint`,"data-action":`run`},`Run`),x=e=>{g!==e&&(g=e,b(y,`aria-pressed`,String(e)),y.setAttribute(`aria-label`,e?`Stop sprinting`:`Toggle sprint`),a(`run`,e))},S=()=>x(!1);d.push(S),y.addEventListener(`pointerdown`,e=>e.preventDefault()),y.addEventListener(`click`,()=>{c||t.mode===`fly`||x(!g)});let C=v(`button`,{type:`button`,class:`aw-touch-btn`,"aria-pressed":`false`,"data-action":`fly`},`Fly`);C.addEventListener(`pointerdown`,e=>e.preventDefault()),C.addEventListener(`click`,()=>{if(c)return;let n=t.mode===`fly`?`walk`:`fly`;e.setMode(n),r({mode:n}),n===`fly`&&i(`Flying: right thumb looks, left thumb moves, Up and Down climb.`)});let w=v(`input`,{type:`range`,min:`0`,max:`6`,step:`0.25`,value:`1`,"aria-label":`Fly speed`,"data-action":`fly-speed`}),T=v(`span`,{class:`aw-touch-speed-val`},`10 m/s`),E=v(`div`,{class:`aw-touch-speed`,role:`group`,"aria-label":`Touch fly speed`},w,T);E.hidden=!0,w.addEventListener(`input`,()=>{if(c)return;let t=ba(Number.parseFloat(w.value)),n=Sa(10**t);T.textContent=n,w.setAttribute(`aria-valuetext`,n),e.setFlySpeedLog10?.(t),r({flySpeedLog10:t})});let D=v(`div`,{class:`aw-touch-pad`,role:`group`,"aria-label":`Touch controls`},C,h,y,m,p),O=v(`div`,{class:`aw-touch-knob`}),k=v(`div`,{class:`aw-touch-stick`,"aria-hidden":`true`},O);k.hidden=!0,n.append(E,D,k);let A=()=>{let n=typeof e.setFlySpeedLog10==`function`,r=t.mode===`fly`&&n;if(E.hidden=!r,!r)return;let i=ba(t.flySpeedLog10??1),a=String(i);w.value!==a&&(w.value=a);let o=Sa(10**i);T.textContent!==o&&(T.textContent=o),b(w,`aria-valuetext`,o)},j=()=>{let e=t.mode===`fly`;b(C,`aria-pressed`,String(e)),C.textContent=e?`Walk`:`Fly`,C.setAttribute(`aria-label`,e?`Stop flying and walk`:`Fly`),m.textContent=e?`Up`:`Jump`,m.setAttribute(`aria-label`,e?`Fly up`:`Jump`),e?S():f?.(),h.hidden=!e,y.hidden=e,A()};j();let M;try{M=s.matchMedia?.(`(pointer: coarse)`)}catch{M=void 0}let N=!1,P=()=>{n.hidden=!(N||M?.matches===!0)},F=e=>{c||e.pointerType!==`touch`||N||(N=!0,P())};o.addEventListener(`pointerdown`,F,{capture:!0,passive:!0});try{M?.addEventListener?.(`change`,P)}catch{}P();let I=0,L=e.subscribeTouchStick?.(e=>{if(c)return;if(!e||typeof e!=`object`||!e.active||!Number.isFinite(e.radiusPx)||e.radiusPx<=0||e.radiusPx>256||!Number.isFinite(e.originX)||!Number.isFinite(e.originY)||!Number.isFinite(e.x)||!Number.isFinite(e.y)){k.hidden=!0,k.classList.remove(`aw-sprinting`);return}let t=e.originX-e.radiusPx,n=e.originY-e.radiusPx;if(!Number.isFinite(t)||!Number.isFinite(n)){k.hidden=!0,k.classList.remove(`aw-sprinting`);return}let r=e.radiusPx*2;(k.hidden||r!==I)&&(k.hidden=!1,I=r,k.style.width=`${r}px`,k.style.height=`${r}px`),k.classList.toggle(`aw-sprinting`,!!e.sprinting),k.style.transform=`translate(${t}px, ${n}px)`;let i=e.x-e.originX,a=e.y-e.originY,o=Math.hypot(i,a);!Number.isFinite(i)||!Number.isFinite(a)||!Number.isFinite(o)?(i=0,a=0):o>e.radiusPx&&(i*=e.radiusPx/o,a*=e.radiusPx/o),O.style.transform=`translate(${i}px, ${a}px)`}),R=typeof n.closest==`function`?n.closest(`.aw-ui`):null,z=()=>{for(let e of d)e()};return s.addEventListener?.(`blur`,z),R?.addEventListener(_,z),{render(e){c||(e.size===0||e.has(`mode`)?j():e.has(`flySpeedLog10`)&&A())},destroy(){if(!c){c=!0,z(),s.removeEventListener?.(`blur`,z),R?.removeEventListener(_,z),L?.(),o.removeEventListener(`pointerdown`,F,{capture:!0});try{M?.removeEventListener?.(`change`,P)}catch{}l&&(l=!1,Mv(o))}}}}},Fv=`transit`,Iv=`arcward:transit-ride`,Lv=`arcward:transit-ride-ready`,Rv=`arcward:transit-ride-action`,zv=2.5,Bv=[`surface-hub`,`buried-undercroft`,`rim-terminal`],Vv=[`intact`,`degraded`,`broken`],Hv={"surface-hub":`Surface Hub`,"buried-undercroft":`Under-Floor Tube`,"rim-terminal":`Rim Terminal`},Uv={intact:`Intact`,degraded:`Degraded`,broken:`Broken`},Wv={idle:`Standby`,boarding:`Boarding Tube`,"tube-cruise":`Tube Cruise`,"rim-ascend":`Rim Ascent`,"rim-cruise":`Rim Transit`,arriving:`Arriving`},Gv=new Set(Bv),Kv=new Set(Vv),qv=new Set([`idle`,`boarding`,`tube-cruise`,`rim-ascend`,`rim-cruise`,`arriving`]);function Jv(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function Yv(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Xv(e){let t=Object.create(null);for(let n of Object.keys(e))t[n]=e[n];return t}function Zv(e,t){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,e);return n===0?0:n}function Qv(e){if(typeof e!=`number`||!Number.isFinite(e))return 0;let t=Math.max(0,Math.round(e));return t===0?0:t}function $v(e,t){return t||typeof e!=`number`||!Number.isFinite(e)?0:Jv(e,0,zv)}function ey(e,t=128){if(typeof e!=`string`)return;let n=``;for(let r=0;r<e.length&&n.length<t;r++){let t=e.charCodeAt(r);t<32||t>=127&&t<=159||(n+=e[r])}let r=n.trim();return r.length>0?r:void 0}function ty(e){if(typeof e!=`number`||!Number.isFinite(e)||e<=0)return`0 km`;if(e<1&&e>0){let t=Math.round(e*1e3);return t<1e3?`${t.toLocaleString(`en-US`)} m`:`1 km`}return`${Math.round(e).toLocaleString(`en-US`)} km`}function ny(e){return typeof e!=`number`||!Number.isFinite(e)||e<=0?`0 s`:`${Math.max(1,Math.round(e))} s`}function ry(e){if(!Yv(e))return null;let t=Xv(e),n=ey(t.id,64);if(!n||typeof t.kind!=`string`||!Gv.has(t.kind))return null;let r=typeof t.segmentState==`string`&&Kv.has(t.segmentState)?t.segmentState:`intact`,i=t.direction===`antispin`?`antispin`:`spinward`,a=[];if(Array.isArray(t.lineIds))for(let e=0;e<t.lineIds.length&&a.length<16;e++){let n=t.lineIds[e];typeof n==`number`&&Number.isFinite(n)&&a.push(n===0?0:n)}return{id:n,name:ey(t.name)??n,kind:t.kind,lineIds:a,unlocked:!!t.unlocked,accessibleFromSurface:t.accessibleFromSurface!==!1,distanceKm:Zv(t.distanceKm,0),direction:i,segmentState:r,estimatedRideS:Zv(t.estimatedRideS,0),brokenHops:Qv(t.brokenHops)}}function iy(e){if(!Yv(e))return null;let t=Xv(e),n=ey(t.fromId,64),r=ey(t.toId,64);if(!n||!r)return null;let i=Array.isArray(t.segmentStates)?t.segmentStates:[],a=[];for(let e=0;e<i.length&&a.length<64;e++){let t=i[e];typeof t==`string`&&Kv.has(t)&&a.push(t)}return{fromId:n,toId:r,direction:t.direction===`antispin`?`antispin`:`spinward`,distanceKm:Zv(t.distanceKm,0),compressedRideS:Zv(t.compressedRideS,0),brokenHops:Qv(t.brokenHops),rimTerminal:!!t.rimTerminal,segmentStates:a.length>0?a:[`intact`]}}function ay(e,t){if(!Yv(e))return null;let n=Xv(e),r=typeof n.phase==`string`&&qv.has(n.phase)?n.phase:`idle`;if(r===`idle`)return null;let i=Zv(n.effectiveG,1);return{phase:r,fromName:ey(n.fromName)??`Origin`,toName:ey(n.toName)??`Destination`,direction:n.direction===`antispin`?`antispin`:`spinward`,progress:typeof n.progress==`number`&&Number.isFinite(n.progress)?Jv(n.progress,0,1):0,remainingS:Zv(n.remainingS,0),totalDurationS:typeof n.totalDurationS==`number`&&Number.isFinite(n.totalDurationS)?Math.max(1,n.totalDurationS):8,speedKms:Zv(n.speedKms,0),effectiveG:i,rimWeightless:!!n.rimWeightless||i<=.05,shadowBandCount:Qv(n.shadowBandCount),shadowFlickerPhase:typeof n.shadowFlickerPhase==`number`&&Number.isFinite(n.shadowFlickerPhase)?Jv(n.shadowFlickerPhase,0,1):0,shadowFlickerHz:$v(typeof n.shadowFlickerHz==`number`?n.shadowFlickerHz:0,t)}}function oy(e){if(!Yv(e))return null;let t=Xv(e),n=!!t.reducedMotion,r=Array.isArray(t.stations)?t.stations:[],i=[];for(let e=0;e<r.length&&i.length<256;e++){let t=ry(r[e]);t&&i.push(t)}return{active:!!t.active,openDialog:typeof t.openDialog==`boolean`?t.openDialog:void 0,reducedMotion:n,currentStationId:ey(t.currentStationId,64),currentStationName:ey(t.currentStationName),stations:i,routePreview:iy(t.routePreview),ride:ay(t.ride,n),statusMessage:ey(t.statusMessage)}}var sy=`http://www.w3.org/2000/svg`;function cy(e){switch(e){case`intact`:return`#7fe3a8`;case`degraded`:return`#ffc872`;case`broken`:return`#ff8f8f`}}function ly(e,t,n,r,i){if(!e||!t||typeof e.createElementNS!=`function`)return;t.replaceChildren();let a=[];if(Array.isArray(n))for(let e=0;e<n.length&&a.length<64;e++){let t=n[e];(t===`intact`||t===`degraded`||t===`broken`)&&a.push(t)}let o=a.length>0?a:[`intact`],s=o.length,c=i?22:24,l=i?-10:8;for(let n=0;n<s;n++){let r=o[n]??`intact`,i=n/s,a=(n+1)/s,u=14+212*i,d=14+212*a,f=(u+d)*.5,p=c+4*i*(1-i)*l,m=c+4*a*(1-a)*l,h=c+4*((i+a)*.5)*(1-(i+a)*.5)*l,g=e.createElementNS(sy,`path`);g.setAttribute(`d`,`M ${u.toFixed(1)} ${p.toFixed(1)} Q ${f.toFixed(1)} ${h.toFixed(1)} ${d.toFixed(1)} ${m.toFixed(1)}`),g.setAttribute(`fill`,`none`),g.setAttribute(`stroke`,cy(r)),g.setAttribute(`stroke-width`,r===`intact`?`2.5`:`2.2`),g.setAttribute(`stroke-linecap`,`round`),r===`degraded`?g.setAttribute(`stroke-dasharray`,`5 4`):r===`broken`&&g.setAttribute(`stroke-dasharray`,`2 5`),t.appendChild(g)}for(let n=0;n<=s;n++){let r=n/s,i=14+212*r,a=c+4*r*(1-r)*l,o=e.createElementNS(sy,`circle`);o.setAttribute(`cx`,i.toFixed(1)),o.setAttribute(`cy`,a.toFixed(1)),o.setAttribute(`r`,n===0||n===s?`4.2`:`2.8`),o.setAttribute(`fill`,n===0?`#93e5ff`:n===s?`#ffc872`:`#dbe7f5`),o.setAttribute(`stroke`,`#0a0f1a`),o.setAttribute(`stroke-width`,`1.2`),t.appendChild(o)}let u=r===`spinward`?132:108,d=r===`spinward`?112:128,f=i?33:11,p=e.createElementNS(sy,`path`),m=r===`spinward`?u-5:u+5;p.setAttribute(`d`,`M ${d} ${f} L ${u} ${f} M ${m} ${f-3.5} L ${u} ${f} L ${m} ${f+3.5}`),p.setAttribute(`fill`,`none`),p.setAttribute(`stroke`,`#dbe7f5`),p.setAttribute(`stroke-width`,`1.8`),p.setAttribute(`stroke-linecap`,`round`),p.setAttribute(`stroke-linejoin`,`round`),t.appendChild(p)}var uy=e({TRANSIT_RIDE_CSS:()=>fy,default:()=>vy,mountTransitRidePanel:()=>_y}),dy=`aw-transit-ride-style`,fy=`
.aw-panel.aw-p-transit-ride {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-transit-ride[hidden],
html.aw-clean .aw-panel.aw-p-transit-ride,
body.aw-clean .aw-panel.aw-p-transit-ride,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-transit-ride,
.aw-ui.aw-clean .aw-panel.aw-p-transit-ride,
.aw-clean .aw-panel.aw-p-transit-ride {
  display: none;
}
.aw-ui button.aw-transit-open,
button.aw-transit-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.44em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-transit-open[hidden],
button.aw-transit-open[hidden] {
  display: none;
}
.aw-ui button.aw-transit-open:hover:not(:disabled),
button.aw-transit-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
.aw-transit-ride-card {
  min-width: 17.5em;
  max-width: min(22.5em, calc(100vw - 24px));
  max-width: min(22.5em, calc(100dvw - 24px));
  padding: 0.65em 0.82em;
  border-radius: var(--aw-radius, 0.8em);
  background: #101624;
  border: 1px solid #73bfe8;
  color: #f4f7fc;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.55);
}
.aw-transit-ride-card[hidden] {
  display: none;
}
.aw-transit-ride-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
}
.aw-transit-ride-phase {
  font-size: 0.9em;
  font-weight: 700;
  color: #93e5ff;
}
.aw-transit-gbadge {
  padding: 0.14em 0.48em;
  border-radius: 999px;
  font-size: 0.74em;
  font-weight: 700;
  background: #1c2536;
  color: #dbe7f5;
  border: 1px solid #485b7a;
  white-space: nowrap;
}
.aw-transit-gbadge[data-weightless="true"] {
  background: #0d3b4c;
  color: #b8f3ff;
  border-color: #67e8f9;
}
.aw-transit-ride-route {
  margin-top: 0.25em;
  font-size: 0.8em;
  color: #dbe7f5;
}
.aw-transit-progress-track {
  margin-top: 0.35em;
  height: 0.46em;
  border-radius: 999px;
  background: #1c2538;
  border: 1px solid #3c4d6b;
  overflow: hidden;
}
.aw-transit-progress-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #67e8f9, #ffc872);
  border-radius: 999px;
}
.aw-transit-ride-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
  margin-top: 0.34em;
  font-size: 0.76em;
  font-variant-numeric: tabular-nums;
  color: #cbd7ea;
}
.aw-transit-flicker-pill {
  padding: 0.12em 0.44em;
  border-radius: 0.35em;
  background: #192234;
  border: 1px solid #485b7a;
  color: #f4f7fc;
  font-weight: 600;
}
.aw-transit-ride-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.4em;
  margin-top: 0.42em;
}
.aw-ui button.aw-transit-abort,
button.aw-transit-abort,
.aw-ui button.aw-transit-close,
button.aw-transit-close,
.aw-ui button.aw-transit-tab,
button.aw-transit-tab {
  padding: 0.28em 0.62em;
  border-radius: 0.42em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.78em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-transit-abort:hover:not(:disabled),
button.aw-transit-abort:hover:not(:disabled),
.aw-ui button.aw-transit-close:hover:not(:disabled),
button.aw-transit-close:hover:not(:disabled),
.aw-ui button.aw-transit-tab:hover:not(:disabled),
button.aw-transit-tab:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-transit-tab[aria-pressed="true"],
button.aw-transit-tab[aria-pressed="true"] {
  background: #2c2416;
  background-color: #2c2416;
  color: #ffe3ab;
  border-color: #ffc872;
}
dialog.aw-transit-dialog {
  width: min(42rem, calc(100vw - 2rem));
  width: min(42rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.1rem;
  border-radius: 0.85em;
  border: 1px solid #67a5cc;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.7);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-transit-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-transit-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-transit-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.aw-transit-dialog-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-transit-subtitle {
  margin: 0.25rem 0 0.65rem;
  font-size: 0.84em;
  color: #cbd7ea;
}
.aw-transit-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.65rem;
}
.aw-transit-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 0.75rem;
}
@media (max-width: 640px) {
  .aw-transit-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-transit-station-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-height: 17.5rem;
  overflow-y: auto;
}
.aw-transit-station-row {
  display: block;
}
.aw-ui button.aw-transit-station-btn,
button.aw-transit-station-btn {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.48rem 0.6rem;
  border-radius: 0.48em;
  border: 1px solid #3c4d6b;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-transit-station-btn:hover:not(:disabled),
button.aw-transit-station-btn:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #93e5ff;
}
.aw-ui button.aw-transit-station-btn[aria-pressed="true"],
button.aw-transit-station-btn[aria-pressed="true"] {
  background: #182b3a;
  background-color: #182b3a;
  border-color: #67e8f9;
}
.aw-transit-station-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  font-weight: 700;
  font-size: 0.88em;
}
.aw-transit-station-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  font-size: 0.76em;
  color: #cbd7ea;
}
.aw-transit-preview {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.55em;
  background: #121826;
  border: 1px solid #3c4d6b;
}
.aw-transit-svg {
  display: block;
  width: 100%;
  height: 3.1rem;
  border-radius: 0.35em;
  background: #0a0f1a;
  border: 1px solid #2b3952;
}
.aw-transit-preview-stats {
  font-size: 0.82em;
  color: #dbe7f5;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.aw-transit-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.2rem;
}
.aw-ui button.aw-transit-board,
button.aw-transit-board {
  padding: 0.42em 0.85em;
  border-radius: 0.45em;
  border: 1px solid #ffd28a;
  background: #f0b65a;
  background-color: #f0b65a;
  color: #0b111c;
  font-size: 0.84em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-transit-board:hover:not(:disabled),
button.aw-transit-board:hover:not(:disabled) {
  background: #ffc872;
  background-color: #ffc872;
}
.aw-ui button.aw-transit-board:disabled,
button.aw-transit-board:disabled {
  background: #232c3d;
  background-color: #232c3d;
  color: #9ba8bf;
  border-color: #414e66;
  cursor: not-allowed;
}
.aw-ui button.aw-transit-repair,
button.aw-transit-repair {
  padding: 0.42em 0.78em;
  border-radius: 0.45em;
  border: 1px solid #ff9d9d;
  background: #3d1820;
  background-color: #3d1820;
  color: #ffe2e2;
  font-size: 0.82em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-transit-repair:hover:not(:disabled),
button.aw-transit-repair:hover:not(:disabled) {
  background: #52202b;
  background-color: #52202b;
}
.aw-ui button.aw-transit-open:focus-visible,
.aw-ui button.aw-transit-abort:focus-visible,
.aw-ui button.aw-transit-close:focus-visible,
.aw-ui button.aw-transit-tab:focus-visible,
.aw-ui button.aw-transit-station-btn:focus-visible,
.aw-ui button.aw-transit-board:focus-visible,
.aw-ui button.aw-transit-repair:focus-visible,
button.aw-transit-open:focus-visible,
button.aw-transit-abort:focus-visible,
button.aw-transit-close:focus-visible,
button.aw-transit-tab:focus-visible,
button.aw-transit-station-btn:focus-visible,
button.aw-transit-board:focus-visible,
button.aw-transit-repair:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-transit-progress-fill,
  .aw-transit-flicker-pill,
  dialog.aw-transit-dialog,
  dialog.aw-transit-dialog::backdrop {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-transit-ride-card,
  .aw-transit-preview,
  .aw-transit-svg,
  dialog.aw-transit-dialog {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid ButtonText;
  }
  .aw-transit-dialog-title,
  .aw-transit-subtitle,
  .aw-transit-ride-phase,
  .aw-transit-ride-route,
  .aw-transit-ride-meta,
  .aw-transit-preview-stats {
    color: CanvasText;
  }
  .aw-ui button.aw-transit-open,
  button.aw-transit-open,
  .aw-ui button.aw-transit-open:hover:not(:disabled),
  button.aw-transit-open:hover:not(:disabled),
  .aw-ui button.aw-transit-abort,
  button.aw-transit-abort,
  .aw-ui button.aw-transit-abort:hover:not(:disabled),
  button.aw-transit-abort:hover:not(:disabled),
  .aw-ui button.aw-transit-close,
  button.aw-transit-close,
  .aw-ui button.aw-transit-close:hover:not(:disabled),
  button.aw-transit-close:hover:not(:disabled),
  .aw-ui button.aw-transit-tab,
  button.aw-transit-tab,
  .aw-ui button.aw-transit-tab:hover:not(:disabled),
  button.aw-transit-tab:hover:not(:disabled),
  .aw-ui button.aw-transit-station-btn,
  button.aw-transit-station-btn,
  .aw-ui button.aw-transit-station-btn:hover:not(:disabled),
  button.aw-transit-station-btn:hover:not(:disabled),
  .aw-ui button.aw-transit-board,
  button.aw-transit-board,
  .aw-ui button.aw-transit-board:hover:not(:disabled),
  button.aw-transit-board:hover:not(:disabled),
  .aw-ui button.aw-transit-repair,
  button.aw-transit-repair,
  .aw-ui button.aw-transit-repair:hover:not(:disabled),
  button.aw-transit-repair:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
    box-shadow: none;
  }
  .aw-transit-station-meta {
    color: inherit;
  }
  .aw-ui button.aw-transit-tab[aria-pressed="true"],
  button.aw-transit-tab[aria-pressed="true"],
  .aw-ui button.aw-transit-tab[aria-pressed="true"]:hover:not(:disabled),
  button.aw-transit-tab[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-transit-station-btn[aria-pressed="true"],
  button.aw-transit-station-btn[aria-pressed="true"],
  .aw-ui button.aw-transit-station-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-transit-station-btn[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-transit-progress-track {
    forced-color-adjust: auto;
    background: Canvas;
    border: 1px solid ButtonText;
  }
  .aw-transit-progress-fill {
    background: Highlight;
    forced-color-adjust: none;
  }
  .aw-transit-gbadge,
  .aw-transit-gbadge[data-weightless="true"],
  .aw-transit-flicker-pill {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-ui button.aw-transit-board:disabled,
  button.aw-transit-board:disabled,
  .aw-ui button.aw-transit-repair:disabled,
  button.aw-transit-repair:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-transit-open:focus-visible,
  .aw-ui button.aw-transit-abort:focus-visible,
  .aw-ui button.aw-transit-close:focus-visible,
  .aw-ui button.aw-transit-tab:focus-visible,
  .aw-ui button.aw-transit-station-btn:focus-visible,
  .aw-ui button.aw-transit-board:focus-visible,
  .aw-ui button.aw-transit-repair:focus-visible,
  button.aw-transit-open:focus-visible,
  button.aw-transit-abort:focus-visible,
  button.aw-transit-close:focus-visible,
  button.aw-transit-tab:focus-visible,
  button.aw-transit-station-btn:focus-visible,
  button.aw-transit-board:focus-visible,
  button.aw-transit-repair:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,py=fy,my=new WeakMap;function hy(e){if(!e||typeof e.createElement!=`function`)return!1;let t=e.head??e.documentElement;if(!t)return!1;let n=my.get(e);if(n)return n.refs+=1,n.style.isConnected||t.appendChild(n.style),!0;let r=typeof e.getElementById==`function`?e.getElementById(dy):null;if(r)return my.set(e,{style:r,refs:1}),!0;let i=e.createElement(`style`);return i.id=dy,i.textContent=py,t.appendChild(i),my.set(e,{style:i,refs:1}),!0}function gy(e){let t=my.get(e);t&&(--t.refs,t.refs<=0&&(t.style.remove(),my.delete(e)))}function _y(e,t){let n=e.ownerDocument??document;e.hidden=!0,e.replaceChildren();let r=!1,i=!1,a=!1,o=`all`,s=null,c=null,l=``,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=null,A=null,j=null,M=new Map;function N(e){if(!a)try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(Rv,{detail:e}))}catch{}}function P(){if(!w)return;if(!w.open&&!w.hasAttribute(`open`)){w.removeAttribute(`aria-modal`),u=null;return}if(w.open&&typeof w.close==`function`)try{w.close()}catch{w.removeAttribute(`open`)}else w.removeAttribute(`open`);N({action:`close-selector`}),w.removeAttribute(`aria-modal`);let e=u;u=null,!a&&e?.isConnected&&typeof e.focus==`function`&&e.focus()}function F(){if(!a&&w&&!w.open){let e=n.activeElement;u=e&&typeof e.focus==`function`?e:d;try{t?.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{t?.releaseGameInput?.()}catch{}if(w.isConnected&&typeof w.showModal==`function`)try{w.showModal(),w.setAttribute(`aria-modal`,`true`)}catch{w.removeAttribute(`aria-modal`),w.setAttribute(`open`,``)}else w.removeAttribute(`aria-modal`),w.setAttribute(`open`,``);N({action:`open-selector`})}}function I(e,t){j&&e!==l&&(l=e,y(j,t))}function L(e){let t=e.stations??[];if(t.length===0)return null;if(s){let e=t.find(e=>e.id===s);if(e)return e}if(e.routePreview){let n=t.find(t=>t.id===e.routePreview?.toId);if(n)return n}return t.find(t=>t.id!==e.currentStationId&&t.unlocked)??t.find(t=>t.id!==e.currentStationId)??t[0]??null}function R(){if(r)return;r=!0,i=hy(n),f=v(`span`,void 0,`Transit · 0/0`),d=v(`button`,{type:`button`,class:`aw-transit-open`,"aria-label":`Open Transit Network station selector`},f),d.addEventListener(`click`,()=>{a||F()}),m=v(`span`,{class:`aw-transit-ride-phase`},`Tube Cruise`),h=v(`span`,{class:`aw-transit-gbadge`,"data-weightless":`false`},`1.00 g`);let t=v(`div`,{class:`aw-transit-ride-head`},m,h);g=v(`div`,{class:`aw-transit-ride-route`},``),x=v(`div`,{class:`aw-transit-progress-fill`}),_=v(`div`,{class:`aw-transit-progress-track`,role:`progressbar`,"aria-label":`Compressed transit ride progress`,"aria-valuemin":`0`,"aria-valuemax":`100`,"aria-valuenow":`0`},x),S=v(`span`,void 0,`ETA 0 s`),C=v(`span`,{class:`aw-transit-flicker-pill`},`Safe`);let s=v(`div`,{class:`aw-transit-ride-meta`},S,C),l=v(`button`,{type:`button`,class:`aw-transit-abort`,"aria-label":`Abort transit ride`},`Abort Ride`);l.addEventListener(`click`,()=>{a||N({action:`abort-ride`})});let u=v(`button`,{type:`button`,class:`aw-transit-tab`,"aria-label":`Open Transit Network station list`},`Stations`);u.addEventListener(`click`,()=>{a||F()}),p=v(`div`,{class:`aw-transit-ride-card`,hidden:!0},t,g,_,s,v(`div`,{class:`aw-transit-ride-actions`},u,l));let y=v(`button`,{type:`button`,class:`aw-transit-close`,"aria-label":`Close transit selector`},`Close`);y.addEventListener(`click`,()=>{a||P()});let I=v(`h2`,{class:`aw-transit-dialog-title`},`Transit Network`);T=v(`p`,{class:`aw-transit-subtitle`},`Under-floor tubes & rim terminals`);let R=v(`div`,{class:`aw-transit-tabs`,role:`group`,"aria-label":`Station filter`});for(let[e,t]of[[`all`,`All Stations`],[`unlocked`,`Unlocked`],[`hubs`,`Rim & Hubs`]]){let n=v(`button`,{type:`button`,class:`aw-transit-tab`,"data-filter":e,"aria-pressed":e===o?`true`:`false`},t);n.addEventListener(`click`,()=>{if(!a){o=e;for(let[e,t]of M)b(t,`aria-pressed`,e===o?`true`:`false`);c&&B(c)}}),M.set(e,n),R.appendChild(n)}E=v(`div`,{class:`aw-transit-station-list`,role:`region`,"aria-label":`Transit stations`}),D=n.createElementNS(`http://www.w3.org/2000/svg`,`svg`),D.setAttribute(`class`,`aw-transit-svg`),D.setAttribute(`viewBox`,`0 0 240 44`),D.setAttribute(`aria-hidden`,`true`),O=v(`div`,{class:`aw-transit-preview-stats`},``),k=v(`button`,{type:`button`,class:`aw-transit-board`},`Board Transit`),k.addEventListener(`click`,()=>{if(a||!c)return;let e=L(c);!e?.unlocked||e.brokenHops>0||N({action:`board-route`,fromId:c.currentStationId??c.routePreview?.fromId??`local`,toId:e.id,direction:e.direction})}),A=v(`button`,{type:`button`,class:`aw-transit-repair`,hidden:!0},`Repair Broken Segment`),A.addEventListener(`click`,()=>{if(a||!c)return;let e=L(c);e&&N({action:`repair-segment`,fromId:c.currentStationId??c.routePreview?.fromId??`local`,toId:e.id})});let z=v(`div`,{class:`aw-transit-preview`},D,O,v(`div`,{class:`aw-transit-actions`},k,A));j=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),w=n.createElement(`dialog`),w.className=`aw-transit-dialog`,w.setAttribute(`aria-label`,`Transit Network`),w.appendChild(v(`div`,{class:`aw-transit-dialog-head`},I,y)),w.appendChild(T),w.appendChild(R),w.appendChild(v(`div`,{class:`aw-transit-layout`},E,z)),w.addEventListener(`cancel`,e=>{e.preventDefault(),a||P()}),e.appendChild(d),e.appendChild(p),e.appendChild(w),e.appendChild(j)}function z(e,t){if(!p||!d)return;if(!e){p.hidden=!0,d.hidden=!1;return}if(!m||!g||!_||!S||!C)return;d.hidden=!0,p.hidden=!1;let n=Math.round(e.progress*100),r=Number.isFinite(n)&&n>0?Math.min(100,n):0,i=e.direction===`spinward`?`Spinward →`:`← Anti-Spinward`;y(m,Wv[e.phase]),h&&(b(h,`data-weightless`,e.rimWeightless?`true`:`false`),y(h,e.rimWeightless?`0.00 g · Weightless`:`${e.effectiveG.toFixed(2)} g`)),y(g,`${e.fromName} → ${e.toName} · ${i} · ${Math.round(e.speedKms).toLocaleString(`en-US`)} km/s`),x&&(x.style.width=`${r}%`),b(_,`aria-valuenow`,String(r)),y(S,`${r}% · ETA ${ny(e.remainingS)}`);let a=t||e.shadowFlickerHz<=0?`Reduced Fade · ${e.shadowBandCount} bands`:`${e.shadowFlickerHz.toFixed(1)} Hz · Safe (${e.shadowBandCount} bands)`;y(C,a),I(`ride:${e.phase}:${e.rimWeightless}`,`${Wv[e.phase]} ${e.fromName} to ${e.toName}${e.rimWeightless?`, Weightless`:``}`)}function B(e){if(!E||!D||!O||!k||!A)return;let t=e.stations??[],r=L(e);s=r?.id??null;let i=t.filter(e=>o===`unlocked`?e.unlocked:o!==`hubs`||e.kind===`rim-terminal`||e.kind===`surface-hub`);E.replaceChildren();for(let e of i){let t=r?.id===e.id,n=e.unlocked?`Unlocked`:`Locked`,i=e.direction===`spinward`?`Spinward`:`Anti-Spinward`,o=v(`button`,{type:`button`,class:`aw-transit-station-btn`,"data-station-id":e.id,"aria-pressed":t?`true`:`false`},v(`div`,{class:`aw-transit-station-top`},v(`span`,void 0,e.name),v(`span`,void 0,n)),v(`div`,{class:`aw-transit-station-meta`},v(`span`,void 0,Hv[e.kind]),v(`span`,void 0,i),v(`span`,void 0,ty(e.distanceKm)),v(`span`,void 0,Uv[e.segmentState])));o.addEventListener(`click`,()=>{a||(s=e.id,N({action:`select-station`,stationId:e.id}),c&&B(c))}),E.appendChild(v(`div`,{class:`aw-transit-station-row`},o))}let l=e.routePreview&&(!r||e.routePreview.toId===r.id)?e.routePreview:r?{fromId:e.currentStationId??`local`,toId:r.id,direction:r.direction,distanceKm:r.distanceKm,compressedRideS:r.estimatedRideS||8,brokenHops:r.brokenHops,rimTerminal:r.kind===`rim-terminal`,segmentStates:[r.segmentState]}:null;if(!l||!r){D.replaceChildren(),y(O,`Select a transit station to inspect the route.`),k.disabled=!0,A.hidden=!0;return}ly(n,D,l.segmentStates,l.direction,l.rimTerminal);let u=Math.max(l.brokenHops,r.brokenHops),d=l.direction===`spinward`?`Spinward →`:`← Anti-Spinward`,f=l.rimTerminal?` · Rim Weightless Corridor`:``;O.replaceChildren(v(`div`,void 0,`${r.name} (${Hv[r.kind]})`),v(`div`,void 0,`${d} · ${ty(l.distanceKm)} · ${ny(l.compressedRideS)}${f}`),v(`div`,void 0,u>0?`${u} broken hop(s) — repair required before boarding`:r.unlocked?`Route ready (${Uv[r.segmentState]})`:`Undiscovered station — explore or dig to unlock`));let p=!!(e.currentStationId&&r.id===e.currentStationId);k.disabled=!r.unlocked||u>0||p,A.hidden=!(r.unlocked&&u>0)}function V(t){if(a)return;let n=oy(t);if(!n)return;if(c=n,!n.active){P(),e.hidden=!0;return}R(),e.hidden=!1;let r=n.stations??[],i=r.filter(e=>e.unlocked).length;f&&y(f,`Transit · ${i}/${r.length}`),T&&y(T,`${n.currentStationName??`Field Origin`} · ${i}/${r.length} stations unlocked`),z(n.ride??null,!!n.reducedMotion),B(n),n.openDialog===!0?F():n.openDialog===!1&&P(),n.statusMessage&&I(`msg:${n.statusMessage}`,n.statusMessage)}function H(e){if(a||!e||typeof e!=`object`)return;let t=oy(e.detail);t&&V(t)}try{n.addEventListener(Iv,H)}catch{}try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(Lv))}catch{}return{applySnapshot:V,render(){},destroy(){if(a)return;let t=!!(w?.open||w?.hasAttribute(`open`));a=!0,r=!1,c=null,l=``,s=null;try{n.removeEventListener(Iv,H)}catch{}if(P(),t)try{typeof CustomEvent==`function`&&n.dispatchEvent(new CustomEvent(Rv,{detail:{action:`close-selector`}}))}catch{}i&&(i=!1,gy(n)),e.replaceChildren(),e.hidden=!0,d=null,f=null,p=null,m=null,h=null,g=null,_=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=null,A=null,j=null,M.clear(),u=null}}}var vy={id:`transit-ride`,area:`bottom-left`,order:72,mount({el:e,api:t}){return _y(e,t)}},yy=`http://www.w3.org/2000/svg`;function by(e){return typeof e!=`number`||!Number.isFinite(e)?.5:Math.max(0,Math.min(1,e))}function xy(e,t,n,r,i){if(!t||typeof t.replaceChildren!=`function`||(t.replaceChildren(),!e||!Array.isArray(n)))return;let a=[];for(let e of n)e&&typeof e==`object`&&typeof e.id==`string`&&a.push({s:e,x:18+by(e.xNorm)*224,y:18+by(e.yNorm)*114});let o=a.find(e=>e.s.id===r)??a[0];if(o)for(let n of a){if(n.s.id===o.s.id||!n.s.gateLinked&&!n.s.discovered)continue;let r=e.createElementNS(yy,`line`);r.setAttribute(`x1`,o.x.toFixed(1)),r.setAttribute(`y1`,o.y.toFixed(1)),r.setAttribute(`x2`,n.x.toFixed(1)),r.setAttribute(`y2`,n.y.toFixed(1)),r.setAttribute(`stroke`,n.s.gateLinked?`#67e8f9`:`#475569`),r.setAttribute(`stroke-width`,n.s.gateLinked?`1.4`:`1`),n.s.gateLinked||r.setAttribute(`stroke-dasharray`,`3 3`),t.appendChild(r)}for(let{s:n,x:o,y:s}of a){let a=n.id===r,c=n.id===i;if(a||c){let n=e.createElementNS(yy,`circle`);n.setAttribute(`cx`,o.toFixed(1)),n.setAttribute(`cy`,s.toFixed(1)),n.setAttribute(`r`,a?`9`:`7`),n.setAttribute(`fill`,`none`),n.setAttribute(`stroke`,a?`#93e5ff`:`#ffc872`),n.setAttribute(`stroke-width`,`1.6`),t.appendChild(n)}if(n.gateLinked){let r=4.6,i=`${o.toFixed(1)},${(s-r).toFixed(1)} ${(o+r).toFixed(1)},${s.toFixed(1)} ${o.toFixed(1)},${(s+r).toFixed(1)} ${(o-r).toFixed(1)},${s.toFixed(1)}`,a=e.createElementNS(yy,`polygon`);a.setAttribute(`points`,i),a.setAttribute(`fill`,n.discovered?`#ffc872`:`#475569`),a.setAttribute(`stroke`,`#0a0f1a`),a.setAttribute(`stroke-width`,`1.1`),t.appendChild(a)}else{let r=e.createElementNS(yy,`circle`);r.setAttribute(`cx`,o.toFixed(1)),r.setAttribute(`cy`,s.toFixed(1)),r.setAttribute(`r`,n.discovered?`3.8`:`2.8`),r.setAttribute(`fill`,n.discovered?`#e2e8f0`:`#64748b`),r.setAttribute(`stroke`,`#0a0f1a`),r.setAttribute(`stroke-width`,`1`),t.appendChild(r)}}}var Sy=`system-space`,Cy=`arcward:universe-chart`,wy=`arcward:universe-chart-ready`,Ty=`arcward:universe-chart-action`,Ey={"on-ring":`On Ring Surface`,"rim-launch":`Rim Port Launch`,"system-space":`System Space`,"whole-ring-reveal":`Whole-Ring Reveal`},Dy=new Set([`on-ring`,`rim-launch`,`system-space`,`whole-ring-reveal`]),Oy=1e9,ky=500;function Ay(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function jy(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function My(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function Ny(e,t=0){return typeof e!=`number`||!Number.isFinite(e)?t:Ay(e,0,Oy)}function Py(e,t=128){if(typeof e!=`string`)return;let n=My(e).trim();if(n.length!==0)return n.length>t?n.slice(0,t):n}function Fy(e){return typeof e!=`number`||!Number.isFinite(e)||e<=0?`0.00 AU`:`${Math.min(e,Oy).toFixed(2)} AU`}function Iy(e){return typeof e!=`number`||!Number.isFinite(e)||e<=0?`Local System`:`${Math.min(e,Oy).toFixed(1)} ly`}function Ly(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=Py(jy(t,`id`));if(!n)return null;let r=jy(t,`xNorm`),i=jy(t,`yNorm`),a=typeof r==`number`&&Number.isFinite(r)?Ay(r,0,1):.5,o=typeof i==`number`&&Number.isFinite(i)?Ay(i,0,1):.5;return{id:n,name:Py(jy(t,`name`))??n,starClass:Py(jy(t,`starClass`),32)??`G2V`,ringClass:Py(jy(t,`ringClass`),32)??`ringlet`,xNorm:a,yNorm:o,distanceLy:Ny(jy(t,`distanceLy`),0),gateLinked:!!jy(t,`gateLinked`),discovered:!!jy(t,`discovered`),address:Py(jy(t,`address`))??`/r/${n}`}}function Ry(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=jy(t,`mode`),r=typeof n==`string`&&Dy.has(n)?n:`on-ring`,i=jy(t,`systems`),a=Array.isArray(i)?i:[],o=[],s=new Set;for(let e of a){if(o.length>=512)break;let t=Ly(e);t&&!s.has(t.id)&&(s.add(t.id),o.push(t))}let c=jy(t,`openDialog`),l=jy(t,`statusMessage`),u=typeof l==`string`?My(l).slice(0,ky):void 0;return{active:!!jy(t,`active`),openDialog:typeof c==`boolean`?c:void 0,mode:r,speedKms:Ny(jy(t,`speedKms`),0),starRangeAu:Ny(jy(t,`starRangeAu`),1),rimSpinKms:Ny(jy(t,`rimSpinKms`),7),currentSystemId:Py(jy(t,`currentSystemId`))??`sys-0`,currentSystemName:Py(jy(t,`currentSystemName`))??`Current Ring`,hasJumpDrive:!!jy(t,`hasJumpDrive`),gateNearby:!!jy(t,`gateNearby`),systems:o,statusMessage:u}}var zy=e({UNIVERSE_CHART_CSS:()=>Vy,default:()=>qy,mountUniverseChartPanel:()=>Ky}),By=`aw-universe-chart-style`,Vy=`
.aw-panel.aw-p-universe-chart {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-universe-chart[hidden],
.aw-clean .aw-panel.aw-p-universe-chart,
html.aw-clean .aw-panel.aw-p-universe-chart,
body.aw-clean .aw-panel.aw-p-universe-chart,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-universe-chart,
.aw-ui.aw-clean .aw-panel.aw-p-universe-chart {
  display: none;
}
.aw-ui button.aw-uchart-open,
button.aw-uchart-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.78em;
  border-radius: 999px;
  border: 1px solid #93e5ff;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-uchart-open:hover:not(:disabled),
button.aw-uchart-open:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #baefff;
}
dialog.aw-uchart-dialog {
  width: min(44rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #67a5cc;
  background: #0e1420;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-uchart-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-uchart-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-uchart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}
.aw-uchart-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-uchart-sub {
  margin: 0.25rem 0 0.65rem;
  font-size: 0.82em;
  color: #cbd7ea;
  font-variant-numeric: tabular-nums;
}
.aw-uchart-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 0.75rem;
}
@media (max-width: 660px) {
  .aw-uchart-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
.aw-uchart-map-pane,
.aw-uchart-list-pane {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.6rem 0.7rem;
  border-radius: 0.55em;
  background: #121826;
  border: 1px solid #33425c;
}
.aw-uchart-svg {
  display: block;
  width: 100%;
  height: 9.5rem;
  border-radius: 0.38em;
  background: #090d16;
  border: 1px solid #2b3952;
}
.aw-uchart-systems {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
  max-height: 12.5rem;
  overflow-y: auto;
}
.aw-ui button.aw-uchart-sys-btn,
button.aw-uchart-sys-btn {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  align-items: stretch;
  width: 100%;
  gap: 0.14rem;
  padding: 0.42rem 0.55rem;
  border-radius: 0.44em;
  border: 1px solid #3c4d6b;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  text-align: left;
  cursor: pointer;
}
.aw-ui button.aw-uchart-sys-btn:hover:not(:disabled),
button.aw-uchart-sys-btn:hover:not(:disabled) {
  background: #1c273c;
  background-color: #1c273c;
  border-color: #93e5ff;
}
.aw-ui button.aw-uchart-sys-btn[aria-pressed="true"],
button.aw-uchart-sys-btn[aria-pressed="true"] {
  background: #182b3a;
  background-color: #182b3a;
  border-color: #67e8f9;
}
.aw-uchart-sys-top {
  display: flex;
  justify-content: space-between;
  gap: 0.35rem;
  font-weight: 700;
  font-size: 0.85em;
}
.aw-uchart-sys-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  font-size: 0.74em;
  color: #cbd7ea;
}
.aw-uchart-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
  margin-top: 0.25rem;
}
.aw-ui button.aw-uchart-close,
button.aw-uchart-close,
.aw-ui button.aw-uchart-launch,
button.aw-uchart-launch {
  padding: 0.34em 0.72em;
  border-radius: 0.44em;
  border: 1px solid #596c8c;
  background: #141a28;
  background-color: #141a28;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-uchart-close:hover:not(:disabled),
button.aw-uchart-close:hover:not(:disabled),
.aw-ui button.aw-uchart-launch:hover:not(:disabled),
button.aw-uchart-launch:hover:not(:disabled) {
  background: #1f2a40;
  background-color: #1f2a40;
  border-color: #93e5ff;
}
.aw-ui button.aw-uchart-jump,
button.aw-uchart-jump {
  padding: 0.36em 0.82em;
  border-radius: 0.44em;
  border: 1px solid #ffd28a;
  background: #f0b65a;
  background-color: #f0b65a;
  color: #0b111c;
  font-size: 0.82em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-uchart-jump:hover:not(:disabled),
button.aw-uchart-jump:hover:not(:disabled) {
  background: #ffc872;
  background-color: #ffc872;
}
.aw-ui button.aw-uchart-jump:disabled,
button.aw-uchart-jump:disabled {
  background: #232c3d;
  background-color: #232c3d;
  color: #9ba8bf;
  border-color: #414e66;
  cursor: not-allowed;
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-uchart-dialog,
  .aw-ui button.aw-uchart-open,
  .aw-ui button.aw-uchart-close,
  .aw-ui button.aw-uchart-launch,
  .aw-ui button.aw-uchart-sys-btn,
  .aw-ui button.aw-uchart-jump {
    transition: none;
    animation: none;
  }
}
.aw-ui button.aw-uchart-open:focus-visible,
.aw-ui button.aw-uchart-close:focus-visible,
.aw-ui button.aw-uchart-launch:focus-visible,
.aw-ui button.aw-uchart-sys-btn:focus-visible,
.aw-ui button.aw-uchart-jump:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
@media (forced-colors: active) {
  dialog.aw-uchart-dialog,
  .aw-uchart-map-pane,
  .aw-uchart-list-pane,
  .aw-uchart-svg {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid ButtonText;
  }
  .aw-uchart-title,
  .aw-uchart-sub {
    color: CanvasText;
  }
  .aw-ui button.aw-uchart-open,
  button.aw-uchart-open,
  .aw-ui button.aw-uchart-open:hover:not(:disabled),
  button.aw-uchart-open:hover:not(:disabled),
  .aw-ui button.aw-uchart-close,
  button.aw-uchart-close,
  .aw-ui button.aw-uchart-close:hover:not(:disabled),
  button.aw-uchart-close:hover:not(:disabled),
  .aw-ui button.aw-uchart-launch,
  button.aw-uchart-launch,
  .aw-ui button.aw-uchart-launch:hover:not(:disabled),
  button.aw-uchart-launch:hover:not(:disabled),
  .aw-ui button.aw-uchart-sys-btn,
  button.aw-uchart-sys-btn,
  .aw-ui button.aw-uchart-sys-btn:hover:not(:disabled),
  button.aw-uchart-sys-btn:hover:not(:disabled),
  .aw-ui button.aw-uchart-jump,
  button.aw-uchart-jump,
  .aw-ui button.aw-uchart-jump:hover:not(:disabled),
  button.aw-uchart-jump:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
    box-shadow: none;
  }
  .aw-uchart-sys-meta {
    color: inherit;
  }
  .aw-ui button.aw-uchart-sys-btn[aria-pressed="true"],
  button.aw-uchart-sys-btn[aria-pressed="true"],
  .aw-ui button.aw-uchart-sys-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-uchart-sys-btn[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-uchart-jump:disabled,
  button.aw-uchart-jump:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-uchart-open:focus-visible,
  .aw-ui button.aw-uchart-close:focus-visible,
  .aw-ui button.aw-uchart-launch:focus-visible,
  .aw-ui button.aw-uchart-sys-btn:focus-visible,
  .aw-ui button.aw-uchart-jump:focus-visible,
  button.aw-uchart-open:focus-visible,
  button.aw-uchart-close:focus-visible,
  button.aw-uchart-launch:focus-visible,
  button.aw-uchart-sys-btn:focus-visible,
  button.aw-uchart-jump:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Hy=Vy,Uy=new WeakMap;function Wy(e){if(!e||typeof e.getElementById!=`function`)return!1;let t=Uy.get(e);if(t)return t.refs++,t.style.isConnected||(e.head??e.documentElement)?.appendChild(t.style),!0;let n=e.getElementById(By);if(n)return Uy.set(e,{style:n,refs:1}),!0;let r=e.head??e.documentElement;if(!r)return!1;let i=e.createElement(`style`);return i.id=By,i.textContent=Hy,r.appendChild(i),Uy.set(e,{style:i,refs:1}),!0}function Gy(e){let t=Uy.get(e);t&&(t.refs--,t.refs<=0&&(Uy.delete(e),t.style.remove?.()))}function Ky(e,t){let n=e.ownerDocument;e.hidden=!0,e.replaceChildren();let r=!1,i=!1,a=!1,o=null,s=null,c=``,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,b=null,x=null;function S(e){if(!a)try{n.dispatchEvent(new CustomEvent(Ty,{detail:e}))}catch{}}function C(){if(!f)return;if(!f.open&&!f.hasAttribute(`open`)){f.removeAttribute(`aria-modal`),l=null;return}if(typeof f.close==`function`&&f.open)try{f.close()}catch{f.removeAttribute(`open`)}else f.removeAttribute(`open`);f.removeAttribute(`aria-modal`);let e=l;l=null,!a&&e?.isConnected&&typeof e.focus==`function`&&e.focus()}function w(){if(!a&&f&&!f.open){l=n.activeElement??u;try{t?.exitPointerLock?t.exitPointerLock():n.pointerLockElement&&typeof n.exitPointerLock==`function`&&n.exitPointerLock()}catch{}try{t?.releaseGameInput?.()}catch{}let e=!1;if(f.isConnected&&typeof f.showModal==`function`)try{f.showModal(),e=!0}catch{f.setAttribute(`open`,``)}else f.setAttribute(`open`,``);e?f.setAttribute(`aria-modal`,`true`):f.removeAttribute(`aria-modal`)}}function T(e){if(!Array.isArray(e.systems)||e.systems.length===0)return null;if(o){let t=e.systems.find(e=>e.id===o);if(t)return t}return e.systems.find(t=>t.id!==e.currentSystemId&&t.discovered)??e.systems.find(t=>t.id!==e.currentSystemId)??e.systems[0]??null}function E(){if(r||a)return;r=!0,i=Wy(n),d=v(`span`,void 0,`Universe · 0/0`),u=v(`button`,{type:`button`,class:`aw-uchart-open`,"aria-label":`Open Discovered Universe Star Chart`},d),u.addEventListener(`click`,()=>{a||w()});let t=v(`button`,{type:`button`,class:`aw-uchart-close`,"aria-label":`Close universe chart`},`Close`);t.addEventListener(`click`,()=>{a||C()}),p=v(`p`,{class:`aw-uchart-sub`},`Whole-ring spin reveal & Builders’ Gates`),m=n.createElementNS(`http://www.w3.org/2000/svg`,`svg`),m.setAttribute(`class`,`aw-uchart-svg`),m.setAttribute(`viewBox`,`0 0 260 150`),m.setAttribute(`aria-hidden`,`true`),g=v(`div`,{class:`aw-uchart-sub`},`Select a charted system`),_=v(`button`,{type:`button`,class:`aw-uchart-launch`},`Launch Rim Port`),_.addEventListener(`click`,()=>{!a&&s&&S({action:s.mode===`on-ring`?`launch-rim-port`:`return-rim-port`})}),b=v(`button`,{type:`button`,class:`aw-uchart-jump`,disabled:!0},`Board Gate Jump`),b.addEventListener(`click`,()=>{if(a||!s)return;let e=T(s);if(!e||e.id===s.currentSystemId||!e.discovered)return;let t=e.gateLinked&&s.gateNearby?`gate`:s.hasJumpDrive?`jump-drive`:null;t&&S({action:`jump-system`,systemId:e.id,method:t})}),h=v(`div`,{class:`aw-uchart-systems`}),x=v(`div`,{class:`aw-sr-only`,"aria-live":`polite`},``),f=n.createElement(`dialog`),f.className=`aw-uchart-dialog`,f.setAttribute(`aria-label`,`Discovered Universe Star Chart`),f.append(v(`div`,{class:`aw-uchart-head`},v(`h2`,{class:`aw-uchart-title`},`Discovered Universe Chart`),t),p,v(`div`,{class:`aw-uchart-layout`},v(`div`,{class:`aw-uchart-map-pane`},m,g,v(`div`,{class:`aw-uchart-actions`},_,b)),v(`div`,{class:`aw-uchart-list-pane`},h))),f.addEventListener(`cancel`,e=>{e.preventDefault(),C()}),e.append(u,f,x)}function D(e){if(!m||!h||!g||!_||!b)return;let t=T(e);o=t?.id??null,xy(n,m,e.systems,e.currentSystemId,o),h.replaceChildren();for(let n of e.systems){let r=t?.id===n.id,i=n.id===e.currentSystemId?`Current`:n.gateLinked?`Gate Linked`:n.discovered?`Charted`:`Uncharted`,c=v(`button`,{type:`button`,class:`aw-uchart-sys-btn`,"data-system-id":n.id,"aria-pressed":r?`true`:`false`},v(`div`,{class:`aw-uchart-sys-top`},v(`span`,void 0,n.discovered?n.name:`Uncharted Signal`),v(`span`,void 0,i)),v(`div`,{class:`aw-uchart-sys-meta`},v(`span`,void 0,`${n.starClass} · ${n.ringClass}`),v(`span`,void 0,Iy(n.distanceLy))));c.addEventListener(`click`,()=>{a||(o=n.id,S({action:`select-system`,systemId:n.id}),s&&D(s))}),h.appendChild(c)}if(y(_,e.mode===`on-ring`?`Launch From Rim Port`:`Return to Rim Port`),!t){y(g,`No discovered ring systems yet.`),b.disabled=!0;return}let r=t.discovered&&t.gateLinked&&e.gateNearby,i=t.discovered&&e.hasJumpDrive,c=t.id===e.currentSystemId;b.disabled=c||!r&&!i,y(b,r?`Board Gate Jump`:e.hasJumpDrive?`Engage Jump Drive`:`Gate Unavailable`),y(g,`${t.discovered?t.name:`Uncharted`} · ${t.starClass} ${t.ringClass} · ${Iy(t.distanceLy)} · ${t.address}`)}function O(t){if(a)return;let n=Ry(t);if(!n)return;if(s=n,!n.active){C(),e.hidden=!0;return}E(),e.hidden=!1;let r=n.systems.filter(e=>e.discovered).length;d&&y(d,`Universe · ${r}/${n.systems.length} · ${Fy(n.starRangeAu)}`),p&&y(p,`${Ey[n.mode]} · ${n.currentSystemName} · ${Math.round(n.speedKms).toLocaleString(`en-US`)} km/s · ${Fy(n.starRangeAu)}`),D(n),n.openDialog===!0?w():n.openDialog===!1&&C();let i=n.statusMessage??n.mode;x&&i!==c&&(c=i,y(x,n.statusMessage??`${Ey[n.mode]} at ${Fy(n.starRangeAu)}.`))}function k(e){!a&&e&&typeof e==`object`&&O(e.detail)}try{n.addEventListener(Cy,k)}catch{}try{n.dispatchEvent(new CustomEvent(wy))}catch{}return{applySnapshot:O,render(){},destroy(){if(!a){a=!0;try{n.removeEventListener(Cy,k)}catch{}C(),e.replaceChildren(),e.hidden=!0,r=!1,i&&(i=!1,Gy(n)),o=null,s=null,c=``,u=null,d=null,f=null,p=null,m=null,h=null,g=null,_=null,b=null,x=null,l=null}}}}var qy={id:`universe-chart`,area:`bottom-left`,order:76,mount({el:e,api:t}){return Ky(e,t)}},Jy=e({MAX_WAYPOINT_LABEL_LEN:()=>96,WAYPOINTS_CSS:()=>Xy,WAYPOINTS_STYLE_ID:()=>Yy,default:()=>ib}),Yy=`aw-waypoints-style`,Xy=`
.aw-panel.aw-p-waypoints {
  position: fixed;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  backdrop-filter: none;
  box-shadow: none;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  z-index: 1;
}
.aw-panel.aw-p-waypoints:empty,
.aw-panel.aw-p-waypoints[hidden],
html.aw-clean .aw-panel.aw-p-waypoints,
body.aw-clean .aw-panel.aw-p-waypoints,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-waypoints,
.aw-ui.aw-clean .aw-panel.aw-p-waypoints,
.aw-clean .aw-panel.aw-p-waypoints { display: none; }
.aw-wp-marker {
  position: absolute;
  left: 0;
  top: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.36em;
  max-width: 16em;
  padding: 0.24em 0.56em;
  border-radius: 999px;
  background: rgb(10 13 20 / 0.88);
  border: 1px solid rgb(255 200 114 / 0.62);
  color: var(--aw-text);
  font-size: 0.86em;
  line-height: 1.25;
  white-space: nowrap;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.48);
  will-change: transform;
}
.aw-wp-marker[hidden] { display: none; }
.aw-wp-marker[data-offscreen="true"] {
  border-color: var(--aw-accent);
  background: rgb(10 13 20 / 0.92);
}
.aw-wp-pin,
.aw-wp-arrow {
  flex: 0 0 auto;
  width: 0.9em;
  height: 0.9em;
  color: var(--aw-accent);
}
.aw-wp-pin[hidden],
.aw-wp-arrow[hidden] { display: none; }
.aw-wp-label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--aw-text);
}
.aw-wp-dist {
  flex: 0 0 auto;
  font-size: 0.92em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
}
@media (prefers-reduced-motion: reduce) {
  .aw-wp-marker { transition: none; }
}
@media (forced-colors: active) {
  .aw-wp-marker {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: Highlight;
  }
  .aw-wp-pin,
  .aw-wp-arrow { color: Highlight; }
  .aw-wp-label,
  .aw-wp-dist { color: CanvasText; }
}
`,Zy=new WeakMap;function Qy(e){let t=Zy.get(e)??0;Zy.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-waypoints-style`))return;let r=e.createElement(`style`);r.id=Yy,r.textContent=Xy,n.append(r)}function $y(e){let t=Zy.get(e)??0,n=Math.max(0,t-1);n===0?(Zy.delete(e),e.getElementById(Yy)?.remove()):Zy.set(e,n)}function eb(e){if(typeof e!=`string`||e.length===0)return``;let t=``,n=!0;for(let r=0;r<e.length&&t.length<96;r++){let i=e.charCodeAt(r);i===9||i===10||i===13||i===32?n||=(t+=` `,!0):i<32||i>=127&&i<=159||(t+=e.charAt(r),n=!1)}return t.trim()}var tb=`http://www.w3.org/2000/svg`;function nb(e){let t=e.createElementNS(tb,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-wp-pin`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(tb,`polygon`);return n.setAttribute(`points`,`6,1 11,6 6,11 1,6`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}function rb(e){let t=e.createElementNS(tb,`svg`);t.setAttribute(`viewBox`,`0 0 12 12`),t.setAttribute(`class`,`aw-wp-arrow`),t.setAttribute(`aria-hidden`,`true`);let n=e.createElementNS(tb,`polygon`);return n.setAttribute(`points`,`10.5,6 2.5,1.8 4.4,6 2.5,10.2`),n.setAttribute(`fill`,`currentColor`),t.append(n),t}var ib={id:`waypoints`,area:`top-left`,order:52,mount({api:e,state:t,el:n}){let r=n.ownerDocument,i=r.defaultView,a=l(),o={pos:{ts0:0,s:0,u:0,h:0},yaw:0,pitch:0,fovRad:1.2},s={x:0,y:0,distanceM:0,offScreen:!1,behind:!1,arrowDeg:0},c=!1,u=!1,d=[],f=[],p=0,m=!1,h=()=>{if(c)return;c=!0,u||(u=!0,Qy(r)),n.setAttribute(`aria-hidden`,`true`);let e=r.createDocumentFragment();for(let t=0;t<16;t++){let t=nb(r),n=rb(r);n.setAttribute(`hidden`,``);let i=v(`span`,{class:`aw-wp-label`}),a=v(`span`,{class:`aw-wp-dist`}),o=v(`div`,{class:`aw-wp-marker`,hidden:!0,"data-offscreen":`false`},t,n,i,a);d.push({root:o,pin:t,arrow:n,label:i,dist:a,lastX:NaN,lastY:NaN,lastDeg:NaN,lastOff:!1,lastLabel:``,lastDist:``,halfW:0,halfH:0,projX:0,projY:0,projDeg:0,projOff:!1,sizeDirty:!1,visibleThisFrame:!1}),e.append(o)}n.append(e)},g=()=>{if(p!==0&&i){let e=p;p=0;try{i.cancelAnimationFrame(e)}catch{}}},_=()=>{for(let e of d)e.root.hidden=!0,e.visibleThisFrame=!1,e.sizeDirty=!1},b=()=>{if(!e.readViewSnapshot)return!1;try{return!!e.readViewSnapshot(a)}catch{return!1}},x=()=>{let e=Math.min(f.length,16);if(e===0||!b()){_();return}let r=n.clientWidth||i?.innerWidth||1280,c=n.clientHeight||i?.innerHeight||720;o.pos.ts0=a.ts0,o.pos.s=a.s,o.pos.u=a.u,o.pos.h=a.h,o.yaw=a.yaw,o.pitch=a.pitch,o.fovRad=a.fovRad;let l=t.ring.radiusM,u=t.ring.circumferenceM,p=!1;for(let t=0;t<e;t++){let e=f[t],n=d[t];if(!n)continue;if(!e||typeof e!=`object`||Array.isArray(e)||(De(o,e.pos,l,u,r,c,s),!Number.isFinite(s.distanceM)||!Number.isFinite(s.x)||!Number.isFinite(s.y))){n.root.hidden=!0,n.visibleThisFrame=!1,n.sizeDirty=!1;continue}let i=n.root.hidden;n.root.hidden=!1,n.visibleThisFrame=!0,n.projX=s.x,n.projY=s.y,n.projDeg=s.arrowDeg,n.projOff=s.offScreen,n.root.dataset.waypointId=String(e.id);let a=eb(e.label),m=de(s.distanceM),h=!!i||n.halfW===0;a!==n.lastLabel&&(n.lastLabel=a,y(n.label,a),h=!0),m!==n.lastDist&&(n.lastDist=m,y(n.dist,m),h=!0),s.offScreen!==n.lastOff&&(n.lastOff=s.offScreen,n.root.dataset.offscreen=String(s.offScreen),n.pin.toggleAttribute(`hidden`,s.offScreen),n.arrow.toggleAttribute(`hidden`,!s.offScreen),h=!0),n.sizeDirty=h,h&&(p=!0)}for(let t=e;t<d.length;t++){let e=d[t];e&&(e.root.hidden=!0,e.visibleThisFrame=!1,e.sizeDirty=!1)}if(p)for(let t=0;t<e;t++){let e=d[t];e?.visibleThisFrame&&e.sizeDirty&&(e.halfW=e.root.offsetWidth*.5,e.halfH=e.root.offsetHeight*.5,e.sizeDirty=!1)}for(let t=0;t<e;t++){let e=d[t];if(!e?.visibleThisFrame)continue;let n=Math.max(12,e.halfW+12),i=Math.max(12,e.halfH+12),a=r>n*2?Math.max(n,Math.min(r-n,e.projX)):r*.5,o=c>i*2?Math.max(i,Math.min(c-i,e.projY)):c*.5;e.projOff&&!(Math.abs(e.projDeg-e.lastDeg)<.5)&&(e.lastDeg=e.projDeg,e.arrow.style.transform=`rotate(${e.projDeg.toFixed(1)}deg)`),Math.abs(a-e.lastX)<.25&&Math.abs(o-e.lastY)<.25||(e.lastX=a,e.lastY=o,e.root.dataset.x=a.toFixed(1),e.root.dataset.y=o.toFixed(1),e.root.style.transform=`translate3d(${a.toFixed(1)}px, ${o.toFixed(1)}px, 0) translate(-50%, -50%)`)}},S=()=>{if(i&&typeof i.requestAnimationFrame==`function`)try{p=i.requestAnimationFrame(C)}catch{p=0}},C=()=>{p=0,m||f.length===0||(x(),!m&&i&&f.length>0&&e.readViewSnapshot&&S())},w=()=>{m||f.length===0||!e.readViewSnapshot?g():p===0&&i&&S()};return{render(n){if(m||n.size>0&&!n.has(`atlas`)&&!n.has(`ring`)&&!n.has(`address`))return;if(!Xt(e.explore,t.address?.flags)){f=[],g(),c&&_();return}let r=Array.isArray(t.atlas?.waypoints)?t.atlas.waypoints:[];(r.length!==0||c)&&(h(),f=r,x(),w())},destroy(){m||(m=!0,g(),u&&(u=!1,$y(r)))}}}},ab=`arcward:weather-precip`,ob=`arcward:weather-precip-ready`,sb=`arcward:weather-precip-action`,cb=950,lb=1040,ub=8e3,db=25e3,fb=new Set([`none`,`rain`,`snow`,`dust`]),pb=new Set([`falling`,`steady`,`rising`]),mb=new Set([`clear`,`approaching`,`squall`,`clearing`,`vacuum`]),hb=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`];function gb(e,t,n){let r=Math.max(t,Math.min(n,e));return r===0?0:r}function _b(e,t){return typeof e==`number`&&Number.isFinite(e)?e===0?0:e:t}function vb(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return;let n=e;return Object.hasOwn(n,t)?n[t]:void 0}function yb(e){if(typeof e!=`string`)return``;let t=``;for(let n=0;n<e.length&&t.length<72;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t.trim()}function bb(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=!!vb(e,`active`),n=vb(e,`visible`),r=n===void 0||!!n,i=gb(_b(vb(e,`airDensity`),1.2),0,10),a=i<=.005,o=vb(e,`precipKind`),s=a?`none`:typeof o==`string`&&fb.has(o)?o:`none`,c=a?0:gb(_b(vb(e,`precipRate`),0),0,1),l=a?0:gb(_b(vb(e,`windSpeedMps`),0),0,120),u=_b(vb(e,`windDirDeg`),0)%360,d=u<0?u+360:u,f=d===0?0:d,p=a?0:gb(_b(vb(e,`cloudCover`),0),0,1),m=a?5e4:gb(_b(vb(e,`visibilityM`),2e4),10,5e4),h=a?1e5:gb(_b(vb(e,`stormCellDistM`),5e4),0,1e5),g=gb(_b(vb(e,`tempC`),18),-120,90),_=a?950:gb(_b(vb(e,`pressureHpa`),1013.2),880,1060),v=vb(e,`pressureTrend`),y=a?`steady`:typeof v==`string`&&pb.has(v)?v:_<1004?`falling`:_>1020?`rising`:`steady`,b=vb(e,`frontPhase`),x;x=a?`vacuum`:typeof b==`string`&&mb.has(b)?b:h<=8e3||c>=.45?`squall`:y===`falling`||h<=25e3?`approaching`:y===`rising`&&p>.25?`clearing`:`clear`;let S=!!vb(e,`alertsMuted`),C=yb(vb(e,`forecastSummary`)),w={active:t,visible:r,pressureHpa:_,pressureTrend:y,frontPhase:x,precipKind:s,precipRate:c,windSpeedMps:l,windDirDeg:f,cloudCover:p,visibilityM:m,stormCellDistM:h,tempC:g,airDensity:i,alertsMuted:S,forecastSummary:``};return{...w,forecastSummary:C||Eb(w)}}function xb(e){if(!e||typeof e!=`object`||Array.isArray(e))return`calm`;let t=gb(_b(vb(e,`airDensity`),1.2),0,10),n=vb(e,`frontPhase`);if(n===`vacuum`||t<=.005)return`calm`;let r=gb(_b(vb(e,`stormCellDistM`),5e4),0,1e5),i=gb(_b(vb(e,`precipRate`),0),0,1),a=gb(_b(vb(e,`windSpeedMps`),0),0,120);return n===`squall`||r<=8e3||i>=.65||a>=22?`warning`:n===`approaching`||r<=25e3||i>=.2||a>=12?`watch`:`calm`}function Sb(e,t){return gb(_b(t,1.2),0,10)<=.005?0:gb((gb(_b(e,1013.2),880,1060)-950)/90,0,1)}function Cb(e){if(gb(_b(vb(e,`airDensity`),1.2),0,10)<=.005)return`Vacuum · 0 hPa`;let t=gb(_b(vb(e,`pressureHpa`),1013.2),880,1060),n=vb(e,`pressureTrend`);return`${Math.round(t)||0} hPa ${n===`falling`?`↓`:n===`rising`?`↑`:`→`}`}function wb(e){if(gb(_b(vb(e,`airDensity`),1.2),0,10)<=.005)return`0 m/s · Airless`;let t=_b(vb(e,`windDirDeg`),0)%360,n=t<0?t+360:t,r=hb[Math.round(n/45)%8]??`N`;return`${Math.round(gb(_b(vb(e,`windSpeedMps`),0),0,120))||0} m/s ${r}`}function Tb(e){if(gb(_b(vb(e,`airDensity`),1.2),0,10)<=.005)return`Airless ring envelope`;let t=gb(_b(vb(e,`stormCellDistM`),5e4),0,1e5),n=gb(_b(vb(e,`visibilityM`),2e4),10,5e4),r=gb(_b(vb(e,`cloudCover`),0),0,1),i=(t/1e3).toFixed(1),a=Math.round(n)<1e3?`${Math.round(n)} m`:`${(n/1e3).toFixed(1)} km`;return t<=25e3?`Storm ${i} km · Vis ${a}`:`Clear ${Math.round(r*100)}% cloud · Vis ${a}`}function Eb(e){if(!e||typeof e!=`object`||Array.isArray(e))return`Fair Sky`;let t=gb(_b(vb(e,`airDensity`),1.2),0,10),n=vb(e,`frontPhase`);if(n===`vacuum`||t<=.005)return`Vacuum Ring`;let r=vb(e,`precipKind`),i=r===`rain`?`Rain`:r===`snow`?`Snow`:r===`dust`?`Dust`:`Dry`;switch(n){case`squall`:return`${i} Squall`;case`approaching`:return`${i} Front Near`;case`clearing`:return`Front Clearing`;default:return r===`rain`||r===`snow`||r===`dust`?`${i} Shower`:`Fair Sky`}}var Db=e({WEATHER_HUD_CSS:()=>Ob,default:()=>Ab}),Ob=`
.aw-panel.aw-p-weather-hud {
  min-width: 14.5em;
  max-width: min(19.5em, calc(100vw - 24px));
  max-width: min(19.5em, calc(100dvw - 24px));
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.52em 0.74em;
  border-radius: var(--aw-radius, 0.8em);
  background: #0e1420;
  background-color: #0e1420;
  color: #f4f7fc;
  border: 1px solid #6b88b0;
  font-size: calc(0.84rem * clamp(0.75, var(--aw-scale, 1), 2));
}
.aw-panel.aw-p-weather-hud[hidden],
html.aw-clean .aw-panel.aw-p-weather-hud,
body.aw-clean .aw-panel.aw-p-weather-hud,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-weather-hud,
.aw-ui.aw-clean .aw-panel.aw-p-weather-hud,
.aw-clean .aw-panel.aw-p-weather-hud {
  display: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-weather-hud,
:where(body:has(.aw-toast.aw-show)) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-weather-hud,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-panel.aw-p-weather-hud,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-panel.aw-p-weather-hud {
  max-height: calc(100dvh - 328px);
}
.aw-p-weather-hud .aw-wh-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.55em;
}
.aw-p-weather-hud .aw-wh-forecast {
  font-size: 0.96em;
  font-weight: 700;
  color: #f4f7fc;
  white-space: nowrap;
}
.aw-p-weather-hud .aw-wh-forecast[data-severity="warning"] {
  color: #ff9f9f;
}
.aw-p-weather-hud .aw-wh-forecast[data-severity="watch"] {
  color: #ffd07b;
}
.aw-p-weather-hud .aw-wh-forecast[data-severity="calm"] {
  color: #7ef2a6;
}
.aw-p-weather-hud .aw-wh-press {
  font-size: 0.82em;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #cfe0f5;
  white-space: nowrap;
}
.aw-p-weather-hud .aw-wh-meter {
  position: relative;
  height: 0.44em;
  margin-top: 0.38em;
  border-radius: 999px;
  background: #1b2538;
  border: 1px solid #485b7a;
  overflow: hidden;
}
.aw-p-weather-hud .aw-wh-fill {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 100%;
  transform-origin: left center;
  transform: scaleX(0.7);
  transition: transform 0.12s linear;
  background: #7ef2a6;
}
.aw-p-weather-hud .aw-wh-fill[data-severity="watch"] {
  background: #ffd07b;
}
.aw-p-weather-hud .aw-wh-fill[data-severity="warning"] {
  background: #ff9f9f;
}
.aw-p-weather-hud .aw-wh-meta {
  display: flex;
  justify-content: space-between;
  gap: 0.5em;
  margin-top: 0.36em;
  font-size: 0.78em;
  font-variant-numeric: tabular-nums;
  color: #cfe0f5;
}
.aw-p-weather-hud .aw-wh-sub {
  margin-top: 0.24em;
  font-size: 0.76em;
  font-variant-numeric: tabular-nums;
  color: #c2d4ea;
}
.aw-p-weather-hud .aw-wh-actions {
  display: flex;
  gap: 0.4em;
  margin-top: 0.44em;
}
.aw-ui button.aw-wh-btn,
button.aw-wh-btn {
  min-height: 26px;
  padding: 0.22em 0.55em;
  border-radius: 0.45em;
  border: 1px solid #597299;
  background: #182336;
  background-color: #182336;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-wh-btn:hover:not(:disabled),
button.aw-wh-btn:hover:not(:disabled) {
  background: #23334e;
  background-color: #23334e;
  border-color: #93e5ff;
}
.aw-ui button.aw-wh-btn:focus-visible,
button.aw-wh-btn:focus-visible {
  outline: 2px solid #93e5ff;
  outline-offset: 2px;
}
.aw-ui button.aw-wh-btn[aria-pressed="true"],
button.aw-wh-btn[aria-pressed="true"] {
  background: #273752;
  background-color: #273752;
  border-color: #ffd07b;
  color: #ffe3a8;
}
.aw-p-weather-hud .aw-wh-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-weather-hud .aw-wh-fill {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-weather-hud,
  .aw-p-weather-hud .aw-wh-meter {
    forced-color-adjust: auto;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-panel.aw-p-weather-hud {
    border-color: Highlight;
  }
  .aw-p-weather-hud .aw-wh-forecast,
  .aw-p-weather-hud .aw-wh-press,
  .aw-p-weather-hud .aw-wh-meta,
  .aw-p-weather-hud .aw-wh-sub {
    color: CanvasText;
  }
  .aw-p-weather-hud .aw-wh-fill {
    forced-color-adjust: none;
    background: Highlight;
  }
  .aw-ui button.aw-wh-btn,
  .aw-ui button.aw-wh-btn:hover:not(:disabled),
  button.aw-wh-btn,
  button.aw-wh-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    background-color: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-wh-btn[aria-pressed="true"],
  .aw-ui button.aw-wh-btn[aria-pressed="true"]:hover:not(:disabled),
  button.aw-wh-btn[aria-pressed="true"],
  button.aw-wh-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    background-color: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-wh-btn:disabled,
  button.aw-wh-btn:disabled {
    background: ButtonFace;
    background-color: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-wh-btn:focus-visible,
  button.aw-wh-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,kb=Ob,Ab={id:`weather-hud`,area:`bottom-left`,order:32,mount({el:e}){let t=e.ownerDocument??document;e.hidden=!0;let n=!1,r=!1,i=!1,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null,g=``,_=``,x=e=>{if(!n)try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(sb,{detail:{action:e,muted:i}}))}catch{}},S=()=>{if(r)return;r=!0,a=v(`style`,{},kb),o=v(`span`,{class:`aw-wh-forecast`,"data-severity":`calm`},`Fair Sky`),s=v(`span`,{class:`aw-wh-press`},`1013 hPa →`);let t=v(`div`,{class:`aw-wh-head`},o,s);l=v(`div`,{class:`aw-wh-fill`,"data-severity":`calm`}),c=v(`div`,{class:`aw-wh-meter`,role:`meter`,"aria-label":`Barometric pressure`,"aria-valuemin":`950`,"aria-valuemax":`1040`,"aria-valuenow":`1013`,"aria-valuetext":`1013 hPa → Fair Sky`},l),u=v(`span`,{class:`aw-wh-wind`},`0 m/s N`),d=v(`span`,{class:`aw-wh-temp`},`18°C`);let g=v(`div`,{class:`aw-wh-meta`},u,d);f=v(`div`,{class:`aw-wh-sub`},`Clear 0% cloud · Vis 20.0 km`),p=v(`button`,{type:`button`,class:`aw-wh-btn`,"data-action":`scan-front`},`Scan Front`),m=v(`button`,{type:`button`,class:`aw-wh-btn`,"data-action":`toggle-mute`,"aria-pressed":`false`},`Alerts On`),p.addEventListener(`click`,()=>{n||x(`scan-front`)}),m.addEventListener(`click`,()=>{n||(i=!i,m&&(b(m,`aria-pressed`,i?`true`:`false`),y(m,i?`Alerts Muted`:`Alerts On`)),x(`toggle-mute`))});let _=v(`div`,{class:`aw-wh-actions`},p,m);h=v(`div`,{class:`aw-wh-live`,"aria-live":`polite`,"aria-atomic":`true`}),e.setAttribute(`aria-label`,`Synoptic weather forecast`),e.append(a,t,c,g,f,_,h)},C=t=>{if(n)return;if(!t.active||!t.visible){e.hidden=!0;return}S(),e.hidden=!1,i=t.alertsMuted;let r=xb(t),a=Cb(t),p=wb(t),v=`${Math.round(t.tempC)||0}°C`,x=Tb(t),C=Sb(t.pressureHpa,t.airDensity);if(o&&(y(o,t.forecastSummary),b(o,`data-severity`,r)),s&&y(s,a),c&&(b(c,`aria-valuenow`,String(Math.round(t.pressureHpa))),b(c,`aria-valuetext`,`${a} ${t.forecastSummary}`)),l){b(l,`data-severity`,r);let e=`scaleX(${Number(C.toFixed(3))})`;e!==g&&(l.style.transform=e,g=e)}u&&y(u,p),d&&y(d,v),f&&y(f,x),m&&(b(m,`aria-pressed`,i?`true`:`false`),y(m,i?`Alerts Muted`:`Alerts On`));let w=`${r}:${t.frontPhase}:${t.precipKind}:${i}`;h&&w!==_&&(_=w,i||y(h,`${t.forecastSummary}, ${a}`))},w=e=>{if(n||!e||typeof e!=`object`)return;let t=bb(e.detail);t&&C(t)};try{t.addEventListener(ab,w)}catch{}try{typeof CustomEvent==`function`&&t.dispatchEvent(new CustomEvent(ob))}catch{}return{render(){},destroy(){if(!n){n=!0,r=!1,g=``,_=``;try{t.removeEventListener(ab,w)}catch{}a?.remove(),e.replaceChildren(),e.removeAttribute(`aria-label`),e.hidden=!0,a=null,o=null,s=null,c=null,l=null,u=null,d=null,f=null,p=null,m=null,h=null}}}}},jb=`world-lab`,Mb=`oneill-cylinder`,Nb=`living-explore`,Pb=`arcward:world-lab`,Fb=`arcward:world-lab-apply`,Ib=`arcward:world-lab-ready`,Lb=[{id:`open-ring`,label:`Open Ring`,dimensions:`Open rim walls`,description:`Classic Ringworld ribbon with rim walls and open atmospheric sky.`,ends:`rim`,defaultBands:1,defaultGenerator:`ring-v1`},{id:`island-three`,label:`Island Three · Continuous`,dimensions:`32 km × 6.4 km`,description:`O’Neill Option A closed cylinder with continuous 360° landscape and hemispherical end caps.`,ends:`caps`,defaultBands:1,defaultGenerator:`oneill-habitat-v1`,radiusM:3200,widthM:32e3,circumferenceM:20480,gravityG:1},{id:`island-three-banded`,label:`Island Three · Banded`,dimensions:`32 km × 6.4 km · 3+3 Windows`,description:`O’Neill Option B cylinder with 3 alternating 60° land valleys and 3 sunlit window strips.`,ends:`caps`,defaultBands:6,defaultGenerator:`oneill-banded-v1`,radiusM:3200,widthM:32e3,circumferenceM:20480,gravityG:1},{id:`rama`,label:`Rama`,dimensions:`50 km × 16 km`,description:`Vast deep-space habitat cylinder with dramatic axial vistas and end caps.`,ends:`caps`,defaultBands:1,defaultGenerator:`oneill-habitat-v1`,radiusM:8e3,widthM:5e4,circumferenceM:49152,gravityG:.7}],Rb=[{bands:1,label:`Option A · Continuous Land (1)`,description:`Full 360° uninterrupted landscape floor.`},{bands:6,label:`Option B · 3 Land + 3 Windows (6)`,description:`Alternating land valleys and sunlit window strips.`}],zb=[{id:`ring-v1`,label:`Standard Ring (ring-v1)`,description:`Default deterministic Ringworld continents, rivers, biomes, and mountain chains.`,category:`Classic`,recommendedEnds:`rim`,recommendedBands:1},{id:`oneill-habitat-v1`,label:`O’Neill Habitat · Option A (oneill-habitat-v1)`,description:`Continuous interior valley, axial rivers, terraced ridges, and cap foothills.`,category:`O'Neill Habitat`,recommendedEnds:`caps`,recommendedBands:1},{id:`oneill-banded-v1`,label:`O’Neill Banded · Option B (oneill-banded-v1)`,description:`Three alternating habitable land strips framed by three sunlit window valleys.`,category:`O'Neill Habitat`,recommendedEnds:`caps`,recommendedBands:6},{id:`archipelago-v1`,label:`Volcanic Archipelago (archipelago-v1)`,description:`Deep-cobalt global sea (~78% ocean) with crescent coral atolls, turquoise lagoons, and caldera spires.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`canyon-rift-v1`,label:`Grand Canyon Rift (canyon-rift-v1)`,description:`Arid red-rock mesa plateaus carved by sinuous braided chasm rivers, stepped terraces, and escarpments.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`alpine-fjord-v1`,label:`Alpine Fjord (alpine-fjord-v1)`,description:`Glaciated U-shaped coastal fjords & snow-capped hanging lakes.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`terraced-garden-v1`,label:`Terraced Garden (terraced-garden-v1)`,description:`Pastoral stepped agricultural terraces & irrigation canals.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`volcanic-caldera-v1`,label:`Volcanic Caldera (volcanic-caldera-v1)`,description:`Collapsed obsidian caldera rings, turquoise crater lakes & geothermal valley shelves.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`coral-atoll-v1`,label:`Coral Atoll (coral-atoll-v1)`,description:`Sunlit shallow emerald lagoons, barrier reef necklaces & deep cobalt outer trenches.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`desert-dunes-v1`,label:`Desert Dunes & Oasis (desert-dunes-v1)`,description:`Sweeping wind-sculpted barchan & star sand-dune ergs, sandstone yardangs & emerald desert oases.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`glacial-icecap-v1`,label:`Glacial Icecap & Nunataks (glacial-icecap-v1)`,description:`Continental polar ice domes, jagged granite nunataks & fractured coastal ice-shelf bays.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`karst-towers-v1`,label:`Karst Limestone Spires (karst-towers-v1)`,description:`Towering Guilin-style limestone karst spires, mist-draped valleys & winding emerald rivers.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`braided-delta-v1`,label:`Braided River Delta (braided-delta-v1)`,description:`Weaving alluvial sandbars, braided river channels, fertile floodplains & oxbow lagoons.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`fist-of-god-v1`,label:`Fist-of-God Impact Spire (fist-of-god-v1)`,description:`Colossal Ringworld underside-meteor impact spire encircled by terraced caldera walls and six glacial canyons.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`mesa-buttes-v1`,label:`Stratified Mesa Buttes (mesa-buttes-v1)`,description:`Monument-Valley stratified red-rock mesas, broad flat-topped sandstone buttes, dry arroyos & oasis basins.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`basalt-columns-v1`,label:`Coastal Basalt Columns (basalt-columns-v1)`,description:`Stepped hexagonal basalt headlands, columnar coastal sea-stacks & sheltered emerald coves.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`salt-flats-v1`,label:`Salar Salt Flats (salt-flats-v1)`,description:`Mirror-smooth hexagonal salt pans, lithium brine pools & ringing evaporite ridge rims.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`cloud-forest-v1`,label:`Tepui Cloud Forest (cloud-forest-v1)`,description:`Sheer mist-wreathed sandstone tepui plateaus rising above lush tropical cloud-forest valleys.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`badlands-hoodoos-v1`,label:`Painted Badlands & Hoodoos (badlands-hoodoos-v1)`,description:`Stratified terracotta sandstone benches, fluted hoodoo spires, incised dry arroyos & red-rock flats.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`glacial-lagoons-v1`,label:`Iceberg Glacial Lagoons (glacial-lagoons-v1)`,description:`Serrated alpine moraines & calving glacier headwalls emptying into deep proglacial lagoons & barrier spits.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`sea-stacks-v1`,label:`Sea-Stack Headland Coast (sea-stacks-v1)`,description:`Sculpted Pacific-coast headlands, crescent sand coves, terraced coastal bluffs & towering offshore sea-stacks.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`limestone-cenotes-v1`,label:`Turquoise Cenote Karst (limestone-cenotes-v1)`,description:`Sunlit limestone plateau punctuated by deep circular turquoise sinkhole cenotes, scalloped rims & jungle basins.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`mangrove-deltas-v1`,label:`Tidal Mangrove Deltas (mangrove-deltas-v1)`,description:`Braided estuarine river-delta islands, shallow tidal channels, warm silty sandbars & emerald mangrove hummocks.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`obsidian-steppes-v1`,label:`Obsidian Basalt Steppes (obsidian-steppes-v1)`,description:`Stepped columnar basalt plateaus, fractured obsidian scarps, windswept mesas & deep tectonic rift lakes.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`bioluminescent-fjords-v1`,label:`Bioluminescent Fjords (bioluminescent-fjords-v1)`,description:`Steep-walled coastal fjords, luminous tidal channels, hanging-valley waterfall benches & snow-dusted cirques.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1},{id:`redwood-calderas-v1`,label:`Redwood Mist Calderas (redwood-calderas-v1)`,description:`Monumental ringed caldera basins, sheltering mist-basin floors, stepped crater amphitheaters & thermal-spring lakes.`,category:`Biomes`,recommendedEnds:`rim`,recommendedBands:1}],Bb=[{id:`all`,label:`All`},{id:`habitats`,label:`Habitats`},{id:`oceans-ice`,label:`Oceans & Ice`},{id:`peaks-canyons`,label:`Peaks & Canyons`},{id:`arid-volcanic`,label:`Arid & Volcanic`},{id:`lush-wetlands`,label:`Lush & Wetlands`}],Vb=[{id:`classic-ringworld`,label:`Classic Ringworld`,tag:`Classic`,category:`habitats`,preset:`open-ring`,ends:`rim`,bands:1,generator:`ring-v1`,pairingFlags:[`arch-optics`,`sun-shafts`]},{id:`island-three-banded`,label:`Island Three 3+3 Banded`,tag:`O'Neill`,category:`habitats`,preset:`island-three-banded`,ends:`caps`,bands:6,generator:`oneill-banded-v1`,pairingFlags:[`oneill-mirror-glint`,`axial-beams`,`endcap-veil`]},{id:`rama-interior`,label:`Rama Interior`,tag:`O'Neill`,category:`habitats`,preset:`rama`,ends:`caps`,bands:1,generator:`oneill-habitat-v1`,pairingFlags:[`cylinder-cityglow`,`endcap-veil`]},{id:`volcanic-archipelago`,label:`Volcanic Archipelago`,tag:`Ocean`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`archipelago-v1`,pairingFlags:[`ocean-dolphins`,`coastal-surf`,`sea-phosphor`]},{id:`emerald-coral-atolls`,label:`Emerald Coral Atolls`,tag:`Ocean`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`coral-atoll-v1`,pairingFlags:[`reef-shoals`,`lagoon-manta`,`water-caustics`]},{id:`polar-icecap`,label:`Polar Icecap`,tag:`Ice`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`glacial-icecap-v1`,pairingFlags:[`diamond-dust`,`iceberg-drift`,`halo-sundogs`]},{id:`basalt-columns`,label:`Basalt Columns`,tag:`Coast`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`basalt-columns-v1`,pairingFlags:[`cliff-spray`,`coastal-surf`,`sea-traffic`]},{id:`iceberg-glacial-lagoons`,label:`Iceberg Glacial Lagoons`,tag:`Glacial`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`glacial-lagoons-v1`,pairingFlags:[`iceberg-drift`,`glacier-calving`,`diamond-dust`]},{id:`sea-stack-headlands`,label:`Sea-Stack Headlands`,tag:`Coast`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`sea-stacks-v1`,pairingFlags:[`cliff-spray`,`coastal-surf`,`kelp-forest`]},{id:`bioluminescent-fjords`,label:`Bioluminescent Fjords`,tag:`Fjord`,category:`oceans-ice`,preset:`open-ring`,ends:`rim`,bands:1,generator:`bioluminescent-fjords-v1`,pairingFlags:[`sea-phosphor`,`shore-glow`,`valley-mist`]},{id:`glaciated-fjords`,label:`Glaciated Fjords`,tag:`Peaks`,category:`peaks-canyons`,preset:`open-ring`,ends:`rim`,bands:1,generator:`alpine-fjord-v1`,pairingFlags:[`alpine-spindrift`,`valley-mist`,`lenticular-caps`]},{id:`red-rock-canyons`,label:`Red-Rock Canyons`,tag:`Canyon`,category:`peaks-canyons`,preset:`open-ring`,ends:`rim`,bands:1,generator:`canyon-rift-v1`,pairingFlags:[`canyon-swifts`,`anticrepuscular-rays`]},{id:`karst-spires`,label:`Karst Spires`,tag:`Peaks`,category:`peaks-canyons`,preset:`open-ring`,ends:`rim`,bands:1,generator:`karst-towers-v1`,pairingFlags:[`valley-mist`,`canyon-swifts`,`sky-flocks`]},{id:`fist-of-god`,label:`Fist-of-God Spire`,tag:`Spire`,category:`peaks-canyons`,preset:`open-ring`,ends:`rim`,bands:1,generator:`fist-of-god-v1`,pairingFlags:[`lenticular-caps`,`alpine-spindrift`,`subsun-glint`]},{id:`mesa-buttes`,label:`Mesa Buttes`,tag:`Peaks`,category:`peaks-canyons`,preset:`open-ring`,ends:`rim`,bands:1,generator:`mesa-buttes-v1`,pairingFlags:[`canyon-swifts`,`dune-saltation`]},{id:`volcanic-calderas`,label:`Volcanic Calderas`,tag:`Volcanic`,category:`arid-volcanic`,preset:`open-ring`,ends:`rim`,bands:1,generator:`volcanic-caldera-v1`,pairingFlags:[`volcanic-embers`,`geothermal-plumes`]},{id:`golden-dune-ergs`,label:`Golden Dune Ergs`,tag:`Arid`,category:`arid-volcanic`,preset:`open-ring`,ends:`rim`,bands:1,generator:`desert-dunes-v1`,pairingFlags:[`sand-devils`,`dune-saltation`]},{id:`salar-salt-flats`,label:`Salar Salt Flats`,tag:`Salt`,category:`arid-volcanic`,preset:`open-ring`,ends:`rim`,bands:1,generator:`salt-flats-v1`,pairingFlags:[`salt-mirage`,`halo-sundogs`,`sun-pillars`]},{id:`painted-badlands-hoodoos`,label:`Painted Badlands & Hoodoos`,tag:`Badlands`,category:`arid-volcanic`,preset:`open-ring`,ends:`rim`,bands:1,generator:`badlands-hoodoos-v1`,pairingFlags:[`sand-devils`,`canyon-swifts`,`anticrepuscular-rays`]},{id:`obsidian-basalt-steppes`,label:`Obsidian Basalt Steppes`,tag:`Basalt`,category:`arid-volcanic`,preset:`open-ring`,ends:`rim`,bands:1,generator:`obsidian-steppes-v1`,pairingFlags:[`caldera-glow`,`volcanic-embers`,`wind-ribbons`]},{id:`terraced-canals`,label:`Terraced Canals`,tag:`Lush`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`terraced-garden-v1`,pairingFlags:[`blossom-drift`,`meadow-fireflies`,`sky-rainbow`]},{id:`braided-delta`,label:`Braided Delta`,tag:`Wetlands`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`braided-delta-v1`,pairingFlags:[`river-rapids`,`valley-mist`,`sky-flocks`]},{id:`tepui-cloud-forest`,label:`Tepui Cloud Forest`,tag:`Cloud`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`cloud-forest-v1`,pairingFlags:[`canopy-mist`,`valley-mist`,`cloud-glory`]},{id:`turquoise-cenotes`,label:`Turquoise Cenotes`,tag:`Karst`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`limestone-cenotes-v1`,pairingFlags:[`lagoon-shafts`,`water-caustics`,`canopy-mist`]},{id:`tidal-mangrove-deltas`,label:`Tidal Mangrove Deltas`,tag:`Estuary`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`mangrove-deltas-v1`,pairingFlags:[`river-dragonflies`,`canopy-mist`,`meadow-fireflies`]},{id:`redwood-mist-calderas`,label:`Redwood Mist Calderas`,tag:`Redwood`,category:`lush-wetlands`,preset:`open-ring`,ends:`rim`,bands:1,generator:`redwood-calderas-v1`,pairingFlags:[`canopy-mist`,`valley-mist`,`meadow-fireflies`]}];function Hb(e,t=``){let n=e===`all`?Vb:Vb.filter(t=>t.category===e),r=t.trim().toLowerCase();return r?n.filter(e=>`${e.id} ${e.label} ${e.tag} ${e.generator} ${e.category} ${(e.pairingFlags??[]).join(` `)}`.toLowerCase().includes(r)):n}function Ub(e,t,n={}){let r=ex(e,{preset:t.preset,ends:t.ends,bands:t.bands,generator:t.generator,...n.seed===void 0?{}:{seed:n.seed},livingExplore:n.livingExplore!==!1});if(!n.includePairings||!t.pairingFlags?.length)return r;try{let e=new URL(r,`https://arcward.app`),n=e.searchParams.getAll(`flags`).flatMap(e=>e.split(`,`)).map(e=>e.trim()).filter(Boolean);for(let e of t.pairingFlags)n.includes(e)||n.push(e);return e.searchParams.delete(`flags`),e.searchParams.set(`flags`,n.join(`,`)),`${e.pathname}${e.search}${e.hash}`}catch{return r}}var Wb=[`solaris`,`amber`,`boreal`,`zephyr`,`cinder`,`cobalt`,`halcyon`,`velvet`,`glacier`,`auric`,`sable`,`verdigris`],Gb=[`dune`,`spire`,`arch`,`reach`,`caldera`,`fjord`,`atoll`,`hollow`,`basin`,`ridge`,`haven`,`crown`];function Kb(e){if(typeof e!=`string`)return;let t=e.trim().toLowerCase().replace(/[\s_]+/g,`-`).replace(/[^a-z0-9-]/g,``).replace(/-+/g,`-`).replace(/^-+|-+$/g,``).slice(0,48);return t.length>0?t:void 0}function qb(e){try{let t=new URL(e||`/r/amber-hollow`,`https://arcward.app`);return Kb(/^\/[rw]\/([^/]+)/.exec(t.pathname)?.[1])??`amber-hollow`}catch{return`amber-hollow`}}function Jb(e,t){let n=Kb(e)??`amber-hollow`,r=2166136261;for(let e=0;e<n.length;e++)r^=n.charCodeAt(e),r=Math.imul(r,16777619)>>>0;let i=Number.isFinite(t)?Math.abs(Math.floor(t))+1:1;r^=Math.imul(i,2654435761)>>>0,r=Math.imul(r^r>>>16,2246822507)>>>0,r^=r>>>13;let a=Wb.length,o=Gb.length,s=r%a,c=Math.floor(r/a)%o,l=`${Wb[s]}-${Gb[c]}`;return l===n&&(c=(c+1)%o,l=`${Wb[s]}-${Gb[c]}`),l}var Yb=new Map(Lb.map(e=>[e.id,e])),Xb=/^[a-z0-9][a-z0-9-]{0,47}$/;function Zb(e){return e&&Yb.has(e)?Yb.get(e):Lb[0]}function Qb(e,t=`ring-v1`){if(typeof e!=`string`)return t;let n=e.trim().toLowerCase();return Xb.test(n)?n:t}function $b(e){try{let t=new URL(e,`https://arcward.app`),n=t.searchParams.get(`ends`)?.trim().toLowerCase()===`caps`?`caps`:`rim`,r=Number.parseInt(t.searchParams.get(`bands`)??``,10),i=n===`caps`&&r===6?6:1,a=Number.parseFloat(t.searchParams.get(`radius`)??``),o=Number.parseFloat(t.searchParams.get(`width`)??``),s=`open-ring`;n===`caps`&&(s=Number.isFinite(a)&&a>=6e3||Number.isFinite(o)&&o>=42e3?`rama`:i===6?`island-three-banded`:`island-three`);let c=n===`rim`?`ring-v1`:i===6?`oneill-banded-v1`:`oneill-habitat-v1`,l=Qb(t.searchParams.get(`gen`),c);return{preset:s,ends:n,bands:i,generator:l}}catch{return{preset:`open-ring`,ends:`rim`,bands:1,generator:`ring-v1`}}}function ex(e,t){try{let n=new URL(e||`/r/amber-hollow`,`https://arcward.app`),r=Zb(t.preset),i=t.ends===`caps`?`caps`:`rim`,a=i===`caps`&&t.bands===6?6:1,o=Qb(t.generator,r.defaultGenerator),s=n.searchParams.get(`ends`)?.trim().toLowerCase()===`caps`?`caps`:`rim`,c=Kb(t.seed),l=/^\/([rw])\/([^/]+)/.exec(n.pathname);if(c){let e=l?.[1]??`r`;(l?.[2]!==c||s!==i)&&(n.pathname=`/${e}/${c}`)}else s!==i&&l&&(n.pathname=`/${l[1]}/${l[2]}`);i===`caps`?(n.searchParams.set(`ends`,`caps`),n.searchParams.set(`bands`,String(a)),n.searchParams.set(`gen`,o),r.radiusM!==void 0&&n.searchParams.set(`radius`,String(r.radiusM)),r.widthM!==void 0&&n.searchParams.set(`width`,String(r.widthM))):(n.searchParams.delete(`ends`),n.searchParams.delete(`bands`),n.searchParams.delete(`radius`),n.searchParams.delete(`width`),o===`ring-v1`?n.searchParams.delete(`gen`):n.searchParams.set(`gen`,o));let u=n.searchParams.getAll(`flags`).flatMap(e=>e.split(`,`)).map(e=>e.trim()).filter(Boolean).filter(e=>e!==`oneill-cylinder`&&e!==`no-oneill-cylinder`&&e!==`-oneill-cylinder`);return t.livingExplore===!0?u=u.filter(e=>e!==`living-explore`&&e!==`no-living-explore`&&e!==`-living-explore`):t.livingExplore===!1&&(u=u.filter(e=>e!==Nb)),u.includes(`world-lab`)||u.push(jb),i===`caps`&&u.push(Mb),t.livingExplore===!0&&u.push(Nb),n.searchParams.delete(`flags`),n.searchParams.set(`flags`,u.join(`,`)),`${n.pathname}${n.search}${n.hash}`}catch{return`/r/amber-hollow?flags=world-lab`}}var tx=9.80665;function nx(e,t){if(e.ends!==`caps`)return null;let n=Zb(e.preset),r=n.radiusM??3200,i=n.gravityG??1,a=t!=null&&t.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0&&Number.isFinite(t.gravityG)&&t.gravityG>0&&Math.abs(t.radiusM-r)/r<=.15,o=a?t.radiusM:r,s=a?t.gravityG:i,c=a&&typeof t.spinMps==`number`&&Number.isFinite(t.spinMps)&&t.spinMps>0?t.spinMps:Math.sqrt(s*tx*o),l=a&&typeof t.rotationS==`number`&&Number.isFinite(t.rotationS)&&t.rotationS>0?t.rotationS:2*Math.PI*o/c;return{gravityG:s,radiusM:o,diameterM:o*2,rimSpinMps:c,rotationS:l,zeroGAltitudeM:o}}var rx=1e9;function ix(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function ax(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function ox(e,t){if(typeof e!=`string`)return``;let n=ax(e).trim();return n.length>t?n.slice(0,t):n}function sx(e){return typeof e!=`number`||!Number.isFinite(e)||e<=0?0:Math.min(e,rx)}function cx(e){let t=sx(e?.gravityG),n=sx(e?.diameterM),r=sx(e?.rimSpinMps),i=sx(e?.rotationS),a=sx(e?.zeroGAltitudeM),o=i/60;return{gravity:`${t.toFixed(2)} g`,diameter:`${(n/1e3).toFixed(1)} km`,rimSpin:`${r.toFixed(1)} m/s`,period:`${i.toFixed(1)} s (${o.toFixed(2)} min)`,zeroGAltitude:`${(a/1e3).toFixed(2)} km`}}function lx(e){if(!e||typeof e!=`object`||Array.isArray(e))return;let t=e,n=ix(t,`radiusM`),r=ix(t,`widthM`),i=ix(t,`gravityG`);if(typeof n!=`number`||!Number.isFinite(n)||n<=0||typeof r!=`number`||!Number.isFinite(r)||r<=0||typeof i!=`number`||!Number.isFinite(i)||i<=0)return;let a=ix(t,`ends`),o=a===`caps`?`caps`:a===`rim`?`rim`:void 0,s=ix(t,`spinMps`),c=typeof s==`number`&&Number.isFinite(s)&&s>0?s:void 0,l=ix(t,`rotationS`),u=typeof l==`number`&&Number.isFinite(l)&&l>0?l:void 0;return{...o?{ends:o}:{},radiusM:n,widthM:r,gravityG:i,...c===void 0?{}:{spinMps:c},...u===void 0?{}:{rotationS:u}}}function ux(e){let t={preset:`open-ring`,ends:`rim`,bands:1,generator:`ring-v1`};if(!e||typeof e!=`object`||Array.isArray(e))return{active:!1,currentHref:`/r/amber-hollow`,selection:t};let n=e,r=ix(n,`active`)===!0,i=ix(n,`open`),a=typeof i==`boolean`?i:void 0,o=ox(ix(n,`currentHref`),512),s=o.length>0?o:`/r/amber-hollow`,c=ix(n,`selection`),l=c&&typeof c==`object`&&!Array.isArray(c)?c:null,u=$b(s),d=l?ix(l,`preset`):void 0,f=l?ix(l,`ends`):void 0,p=l?ix(l,`bands`):void 0,m=l?ix(l,`generator`):void 0,h=l?ix(l,`livingExplore`):void 0,g=Zb(typeof d==`string`?d:u.preset).id,_=f===`caps`?`caps`:f===`rim`?`rim`:u.ends,v=_===`caps`&&(p===6||p===void 0&&u.bands===6)?6:1,y=Qb(m,u.generator),b=typeof h!=`boolean`||h,x,S=ix(n,`generators`);if(Array.isArray(S)){let e=[],t=new Set;for(let n of S){if(e.length>=128)break;if(!n||typeof n!=`object`||Array.isArray(n))continue;let r=n,i=Qb(ix(r,`id`),``),a=ox(ix(r,`label`),80);if(!i||!a||t.has(i))continue;t.add(i);let o=ix(r,`category`),s=o===`Classic`||o===`O'Neill Habitat`||o===`Biomes`?o:void 0,c=ix(r,`recommendedEnds`),l=ix(r,`recommendedBands`);e.push({id:i,label:a,description:ox(ix(r,`description`),160),...s?{category:s}:{},...c===`caps`||c===`rim`?{recommendedEnds:c}:{},...l===1||l===6?{recommendedBands:l}:{}})}e.length>0&&(x=e)}let C=lx(ix(n,`specPhysics`));return{active:r,...a===void 0?{}:{open:a},currentHref:s,selection:{preset:g,ends:_,bands:v,generator:y,livingExplore:b},...x?{generators:x}:{},...C?{specPhysics:C}:{}}}var dx=e({WORLD_LAB_CSS:()=>mx,WORLD_LAB_PANEL_ID:()=>fx,WORLD_LAB_STYLE_ID:()=>px,default:()=>bx}),fx=`world-lab`,px=`aw-world-lab-style`,mx=`
.aw-panel.aw-p-world-lab {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
}
.aw-panel.aw-p-world-lab[hidden],
.aw-clean .aw-panel.aw-p-world-lab,
html.aw-clean .aw-panel.aw-p-world-lab,
body.aw-clean .aw-panel.aw-p-world-lab,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-world-lab,
.aw-ui.aw-clean .aw-panel.aw-p-world-lab {
  display: none;
}
.aw-ui button.aw-worldlab-open,
button.aw-worldlab-open {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: 32px;
  padding: 0.36em 0.78em;
  border-radius: 999px;
  border: 1px solid #ffc872;
  background: #101726;
  color: #f4f7fc;
  font-size: 0.85em;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.45);
}
.aw-ui button.aw-worldlab-open:hover:not(:disabled),
button.aw-worldlab-open:hover:not(:disabled) {
  background: #1a253a;
  border-color: #ffe0a8;
}
dialog.aw-worldlab-dialog {
  box-sizing: border-box;
  width: min(38rem, calc(100dvw - 2rem));
  max-height: calc(100dvh - 2.5rem);
  margin: auto;
  padding: 1rem 1.15rem;
  border-radius: 0.85em;
  border: 1px solid #d4a656;
  background: #0d1320;
  color: #f4f7fc;
  box-shadow: 0 22px 48px rgb(0 0 0 / 0.72);
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: calc(0.86rem * clamp(0.75, var(--aw-scale, 1), 2));
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-worldlab-dialog {
  max-height: calc(100dvh - 328px);
}
dialog.aw-worldlab-dialog::backdrop {
  background: rgb(6 9 14 / 0.68);
}
.aw-worldlab-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.45rem;
}
.aw-worldlab-title {
  margin: 0;
  font-size: 1.08em;
  font-weight: 700;
  color: #f4f7fc;
}
.aw-worldlab-sub {
  margin: 0 0 0.8rem;
  font-size: 0.86em;
  color: #c2d2e8;
}
.aw-worldlab-section {
  margin-bottom: 0.85rem;
}
.aw-worldlab-label {
  display: block;
  margin: 0 0 0.38rem;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #a9bed9;
}
.aw-worldlab-presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0.45rem;
}
.aw-worldlab-showcase-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.36rem;
}
.aw-worldlab-showcase-head .aw-worldlab-label {
  margin: 0;
}
.aw-worldlab-showcase-count {
  font-size: 0.76em;
  font-weight: 600;
  color: #c2d2e8;
  font-variant-numeric: tabular-nums;
}
.aw-worldlab-search-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.42rem;
}
.aw-worldlab-search {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 32px;
  padding: 0.28rem 0.62rem;
  border-radius: 0.48em;
  border: 1px solid #486285;
  background: #090e18;
  color: #f4f7fc;
  font-size: 0.8em;
}
.aw-worldlab-search::placeholder {
  color: #9db4d2;
}
.aw-worldlab-search:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
.aw-ui button.aw-worldlab-search-clear,
button.aw-worldlab-search-clear {
  min-height: 30px;
  padding: 0.22rem 0.56rem;
  border-radius: 0.45em;
  border: 1px solid #486285;
  background: #141c2c;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-search-clear[hidden],
button.aw-worldlab-search-clear[hidden],
.aw-worldlab-showcase-item[hidden],
.aw-worldlab-showcase-empty[hidden] {
  display: none;
}
.aw-worldlab-cat-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
  margin-bottom: 0.45rem;
}
.aw-ui button.aw-worldlab-cat-filter,
button.aw-worldlab-cat-filter {
  min-height: 28px;
  padding: 0.22rem 0.58rem;
  border-radius: 999px;
  border: 1px solid #486285;
  background: #141c2c;
  color: #f4f7fc;
  font-size: 0.76em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-cat-filter[aria-pressed="true"],
button.aw-worldlab-cat-filter[aria-pressed="true"] {
  background: #1e3a5f;
  border-color: #93e5ff;
  color: #f8fafc;
}
.aw-worldlab-showcases {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}
.aw-worldlab-showcase-item {
  display: inline-flex;
  align-items: stretch;
  gap: 2px;
}
.aw-ui button.aw-worldlab-showcase[hidden],
button.aw-worldlab-showcase[hidden] {
  display: none;
}
.aw-ui button.aw-worldlab-showcase-copy,
button.aw-worldlab-showcase-copy {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0.24rem 0.52rem;
  border-radius: 999px;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #f8fafc;
  font-size: 0.72em;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-showcase-copy:hover,
button.aw-worldlab-showcase-copy:hover {
  background: #0369a1;
  border-color: #bae6fd;
}
.aw-worldlab-showcase-empty {
  margin: 0.25rem 0 0;
  font-size: 0.8em;
  color: #c2d2e8;
}
.aw-ui button.aw-worldlab-showcase,
button.aw-worldlab-showcase {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 32px;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  border: 1px solid #486285;
  background: #141c2c;
  color: #f4f7fc;
  font-size: 0.8em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-showcase[aria-pressed="true"],
button.aw-worldlab-showcase[aria-pressed="true"] {
  background: #1e2a42;
  border-color: #ffc872;
  box-shadow: inset 0 0 0 1px #ffc872;
}
.aw-worldlab-showcase-tag {
  font-size: 0.82em;
  font-weight: 700;
  color: #ffe0a8;
}
.aw-ui button.aw-worldlab-card,
button.aw-worldlab-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  padding: 0.55rem 0.68rem;
  min-height: 44px;
  text-align: start;
  border-radius: 0.55em;
  border: 1px solid rgb(255 255 255 / 0.16);
  background: #141c2c;
  color: #f4f7fc;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-card[aria-pressed="true"],
button.aw-worldlab-card[aria-pressed="true"] {
  background: #1e2a42;
  border-color: #ffc872;
  box-shadow: inset 0 0 0 1px #ffc872;
}
.aw-worldlab-card-name {
  font-weight: 700;
  color: #f4f7fc;
}
.aw-worldlab-card-dim {
  font-size: 0.78em;
  color: #ffc872;
  font-variant-numeric: tabular-nums;
}
.aw-worldlab-card-desc {
  font-size: 0.78em;
  color: #c2d2e8;
  line-height: 1.3;
}
.aw-worldlab-bands {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 0.45rem;
}
.aw-ui button.aw-worldlab-band,
button.aw-worldlab-band {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.14rem;
  padding: 0.48rem 0.65rem;
  min-height: 44px;
  text-align: start;
  border-radius: 0.5em;
  border: 1px solid rgb(255 255 255 / 0.16);
  background: #141c2c;
  color: #f4f7fc;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-band[aria-pressed="true"],
button.aw-worldlab-band[aria-pressed="true"] {
  background: #1e2a42;
  border-color: #93e5ff;
}
.aw-ui button.aw-worldlab-band:disabled,
button.aw-worldlab-band:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.aw-worldlab-note {
  margin: 0.3rem 0 0;
  font-size: 0.8em;
  color: #a9bed9;
}
.aw-worldlab-gen-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.38rem;
}
.aw-worldlab-gen-head .aw-worldlab-label {
  margin: 0;
}
.aw-worldlab-cat-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  border: 1px solid #486285;
  background: #1a2a42;
  color: #b8dcff;
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.aw-worldlab-select {
  box-sizing: border-box;
  width: 100%;
  min-height: 38px;
  padding: 0.42rem 0.65rem;
  border-radius: 0.5em;
  border: 1px solid #486285;
  background: #090e18;
  color: #f4f7fc;
  font-size: 0.92em;
}
.aw-worldlab-seed-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.aw-worldlab-seed-input {
  box-sizing: border-box;
  flex: 1 1 12rem;
  min-height: 38px;
  padding: 0.42rem 0.65rem;
  border-radius: 0.5em;
  border: 1px solid #486285;
  background: #090e18;
  color: #f4f7fc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.88em;
}
.aw-ui button.aw-worldlab-seed-roll,
button.aw-worldlab-seed-roll {
  flex: 0 0 auto;
  min-height: 38px;
  padding: 0.42rem 0.82rem;
}
.aw-worldlab-url {
  display: block;
  padding: 0.48rem 0.65rem;
  border-radius: 0.45em;
  border: 1px solid #3d5678;
  background: #090e18;
  color: #bae6fd;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8em;
  word-break: break-all;
}
.aw-worldlab-physics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7.2rem, 1fr));
  gap: 0.4rem;
  padding: 0.55rem 0.65rem;
  border-radius: 0.5em;
  border: 1px solid #334866;
  background: #10192b;
  color: #f4f7fc;
}
.aw-worldlab-physics[hidden] {
  display: none;
}
.aw-worldlab-metric {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.aw-worldlab-metric-k {
  font-size: 0.72em;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #a9bed9;
}
.aw-worldlab-metric-v {
  font-size: 0.88em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #ffe0a8;
}
.aw-worldlab-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-top: 0.85rem;
}
.aw-worldlab-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.aw-ui button.aw-worldlab-switch,
button.aw-worldlab-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 36px;
  padding: 0.36rem 0.68rem;
  border-radius: 999px;
  border: 1px solid #486285;
  background: #141c2c;
  color: #f4f7fc;
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
}
.aw-worldlab-switch-badge {
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  font-size: 0.76em;
  font-weight: 700;
  background: #1c2a3a;
  color: #d8e6f5;
}
.aw-worldlab-switch[aria-checked="true"] .aw-worldlab-switch-badge {
  background: #7be0c3;
  color: #071620;
}
.aw-ui button.aw-worldlab-secondary,
button.aw-worldlab-secondary {
  min-height: 38px;
  padding: 0.45rem 0.88rem;
  border-radius: 999px;
  border: 1px solid #6b87ad;
  background: #141c2c;
  color: #f4f7fc;
  font-weight: 600;
  cursor: pointer;
}
.aw-worldlab-copy-status {
  margin: 0.35rem 0 0;
  min-height: 1.2em;
  font-size: 0.8em;
  color: #bae6fd;
  text-align: end;
}
.aw-ui button.aw-worldlab-primary,
button.aw-worldlab-primary {
  min-height: 38px;
  padding: 0.45rem 1rem;
  border-radius: 999px;
  border: 1px solid #ffc872;
  background: #ffc872;
  color: #0a0d14;
  font-weight: 700;
  cursor: pointer;
}
.aw-ui button.aw-worldlab-open:focus-visible,
.aw-worldlab-dialog button:focus-visible,
.aw-worldlab-select:focus-visible,
.aw-worldlab-seed-input:focus-visible {
  outline: 2px solid #9be6ff;
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-p-world-lab,
  .aw-p-world-lab *,
  dialog.aw-worldlab-dialog,
  dialog.aw-worldlab-dialog * {
    transition: none;
    animation: none;
    scroll-behavior: auto;
  }
}
@media (forced-colors: active) {
  dialog.aw-worldlab-dialog {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 2px solid CanvasText;
  }
  .aw-worldlab-physics,
  .aw-worldlab-url,
  .aw-worldlab-cat-badge,
  .aw-worldlab-switch-badge {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-worldlab-title,
  .aw-worldlab-sub,
  .aw-worldlab-label,
  .aw-worldlab-showcase-count,
  .aw-worldlab-showcase-empty,
  .aw-worldlab-note,
  .aw-worldlab-metric-k,
  .aw-worldlab-metric-v,
  .aw-worldlab-copy-status {
    color: CanvasText;
  }
  .aw-ui button.aw-worldlab-open,
  button.aw-worldlab-open,
  .aw-ui button.aw-worldlab-open:hover:not(:disabled),
  button.aw-worldlab-open:hover:not(:disabled),
  .aw-ui button.aw-worldlab-search-clear,
  button.aw-worldlab-search-clear,
  .aw-ui button.aw-worldlab-cat-filter,
  button.aw-worldlab-cat-filter,
  .aw-ui button.aw-worldlab-showcase,
  button.aw-worldlab-showcase,
  .aw-ui button.aw-worldlab-showcase-copy,
  button.aw-worldlab-showcase-copy,
  .aw-ui button.aw-worldlab-showcase-copy:hover,
  button.aw-worldlab-showcase-copy:hover,
  .aw-ui button.aw-worldlab-card,
  button.aw-worldlab-card,
  .aw-ui button.aw-worldlab-band,
  button.aw-worldlab-band,
  .aw-ui button.aw-worldlab-seed-roll,
  button.aw-worldlab-seed-roll,
  .aw-ui button.aw-worldlab-switch,
  button.aw-worldlab-switch,
  .aw-ui button.aw-worldlab-secondary,
  button.aw-worldlab-secondary,
  .aw-worldlab-dialog button,
  .aw-worldlab-dialog button:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
    box-shadow: none;
  }
  .aw-worldlab-showcase-tag,
  .aw-worldlab-card-name,
  .aw-worldlab-card-dim,
  .aw-worldlab-card-desc {
    color: inherit;
  }
  .aw-ui button.aw-worldlab-card[aria-pressed="true"],
  button.aw-worldlab-card[aria-pressed="true"],
  .aw-ui button.aw-worldlab-band[aria-pressed="true"],
  button.aw-worldlab-band[aria-pressed="true"],
  .aw-ui button.aw-worldlab-showcase[aria-pressed="true"],
  button.aw-worldlab-showcase[aria-pressed="true"],
  .aw-ui button.aw-worldlab-cat-filter[aria-pressed="true"],
  button.aw-worldlab-cat-filter[aria-pressed="true"],
  .aw-ui button.aw-worldlab-primary,
  button.aw-worldlab-primary,
  .aw-worldlab-switch[aria-checked="true"] .aw-worldlab-switch-badge {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
    box-shadow: none;
  }
  .aw-ui button.aw-worldlab-band:disabled,
  button.aw-worldlab-band:disabled,
  .aw-worldlab-dialog button:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-worldlab-select,
  .aw-worldlab-search,
  .aw-worldlab-seed-input {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-worldlab-search::placeholder,
  .aw-worldlab-seed-input::placeholder {
    color: GrayText;
  }
  .aw-ui button.aw-worldlab-open:focus-visible,
  button.aw-worldlab-open:focus-visible,
  .aw-worldlab-dialog button:focus-visible,
  .aw-worldlab-select:focus-visible,
  .aw-worldlab-search:focus-visible,
  .aw-worldlab-seed-input:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,hx=new WeakMap;function gx(e){let t=hx.get(e)??0;hx.set(e,t+1);let n=e.head??e.documentElement;if(!n||e.getElementById(`aw-world-lab-style`))return;let r=e.createElement(`style`);r.id=px,r.textContent=mx,n.append(r)}function _x(e){let t=hx.get(e)??0,n=Math.max(0,t-1);n===0?(hx.delete(e),e.getElementById(px)?.remove()):hx.set(e,n)}function vx(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`contenteditable`)?.toLowerCase();if(e===``||e===`true`||e===`plaintext-only`)return!0;let n=t.getAttribute(`role`)?.toLowerCase();if(n===`textbox`||n===`searchbox`||n===`combobox`)return!0}catch{}let n=t.tagName?.toUpperCase();if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=t.type?.toLowerCase();return e!==`button`&&e!==`submit`&&e!==`reset`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`file`&&e!==`color`&&e!==`image`}return!1}function yx(e,t){try{e.exitPointerLock?e.exitPointerLock():t.pointerLockElement&&typeof t.exitPointerLock==`function`&&t.exitPointerLock()}catch{}try{e.releaseGameInput?.()}catch{}}var bx={id:fx,area:`top-right`,order:6,mount({api:e,el:t,toast:n}){t.hidden=!0;let r=t.ownerDocument,i=!1,a=!1,o=!1,s=`/r/amber-hollow`,c={preset:`open-ring`,ends:`rim`,bands:1,generator:`ring-v1`,livingExplore:!0},l=zb,u,d=null,f=null,p=null,m=null,h=new Map,g=new Map,_=new Map,y=new Map,x=null,C=null,w=null,T=null,E=`all`,D=``,O=new Map,k=null,A=null,j=null,M=null,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=0,V=null,H=null,U=null,W=null,G=null,ee=!1,K=()=>{if(typeof r.querySelector!=`function`)return!1;try{return r.querySelector(`dialog[open]`)!==null||r.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}},q=()=>{try{if(t.closest?.(`.aw-clean`))return!0}catch{}try{if(r.documentElement?.classList?.contains(`aw-clean`)||r.body?.classList?.contains(`aw-clean`))return!0}catch{}try{return typeof r.querySelector==`function`&&r.querySelector(`.aw-ui.aw-clean`)!==null}catch{return!1}},te=e=>{e!==o&&(o=e,e?gx(r):_x(r))},J=()=>{p&&(p.textContent=`Switch between Open Ringworlds, Island Three, Rama O’Neill cylinders, and ${l.length} pluggable worldgen profiles.`);for(let[e,t]of h)b(t,`aria-pressed`,String(c.preset===e));let e=Hb(E,D),t=new Set(e.map(e=>e.id)),n=E!==`all`||D.trim().length>0;x&&x.value!==D&&(x.value=D),C&&(C.hidden=!n),w&&(w.hidden=e.length>0);for(let e of Bb){let t=y.get(e.id);t&&b(t,`aria-pressed`,String(E===e.id))}if(T){let t=Bb.find(e=>e.id===E);T.textContent=n?E===`all`?`${e.length} of ${Vb.length} matching`:`${e.length} of ${Vb.length} · ${t?.label??E}`:`${e.length} showcases`}for(let e of Vb){let n=g.get(e.id),r=_.get(e.id),i=!t.has(e.id);if(r&&(r.hidden=i),!n)continue;n.hidden=i;let a=c.preset===e.preset&&c.ends===e.ends&&c.bands===e.bands&&c.generator===e.generator;b(n,`aria-pressed`,String(a))}let i=c.ends===`caps`;for(let[e,t]of O)t.disabled=!i,b(t,`aria-pressed`,String(i&&c.bands===e));if(k&&(k.textContent=i?`Switch between continuous landscape (Option A) and alternating land/window bands (Option B).`:`Select Island Three or Rama (closed end caps) to toggle cylinder window bands.`),I){I.value!==c.generator&&(I.value=c.generator);let e=l.find(e=>e.id===c.generator);if(L){let t=e?.category??`Classic`;L.textContent=t,b(L,`data-gen-category`,t)}R&&(R.textContent=e?.description??``)}if(H&&U){let e=c.livingExplore!==!1;b(H,`aria-checked`,String(e)),U.textContent=e?`ON`:`OFF`}if(z){let e=c.seed??qb(s);r.activeElement!==z&&z.value!==e&&(z.value=e)}if(V&&(V.textContent=ex(s,c)),A){let e=nx(c,u);if(!e)A.hidden=!0;else{let t=cx(e);A.hidden=!1,j&&(j.textContent=t.gravity),M&&(M.textContent=t.diameter),N&&(N.textContent=t.rimSpin),P&&(P.textContent=t.period),F&&(F.textContent=t.zeroGAltitude)}}},Y=()=>{if(!I)return;let e=r.createDocumentFragment(),t=!1;if(l.some(e=>!!e.category)){let n=new Map;for(let r of l){r.id===c.generator&&(t=!0);let i=r.category??`Classic`,a=n.get(i);a||(a=v(`optgroup`,{label:i}),n.set(i,a),e.append(a)),a.append(v(`option`,{value:r.id},r.label))}}else for(let n of l)n.id===c.generator&&(t=!0),e.append(v(`option`,{value:n.id},n.label));t||e.append(v(`option`,{value:c.generator},c.generator)),I.replaceChildren(e),I.value=c.generator},X=()=>{if(d&&b(d,`aria-expanded`,`false`),!ee)return;ee=!1;let e=G?.isConnected?G:d;G=null,!i&&e?.isConnected&&typeof e.focus==`function`&&e.focus()},Z=()=>{f&&(f.open&&(typeof f.close==`function`?f.close():f.removeAttribute(`open`)),X())},Q=()=>{if(i||!a||!f||f.open||q())return;let t=r.activeElement;G=t&&t!==r.body?t:d,yx(e,r),Y(),J(),ee=!0,typeof f.showModal==`function`?f.showModal():b(f,`open`,``),d&&b(d,`aria-expanded`,`true`),m?.focus()},ne=()=>{if(d&&f)return;let a=S(`world-lab-dialog`),o=S(`world-lab-title`),u=S(`world-lab-gen`),b=S(`world-lab-seed`);d=v(`button`,{type:`button`,class:`aw-worldlab-open`,"aria-haspopup":`dialog`,"aria-controls":a,"aria-expanded":`false`,"aria-keyshortcuts":`Alt+Shift+0`,title:`Open World Lab geometry & generator switcher (Alt+Shift+0)`},`World Lab`),d.addEventListener(`click`,()=>{i||Q()}),m=v(`button`,{type:`button`,"aria-label":`Close World Lab`},`Close`),m.addEventListener(`click`,()=>{i||Z()});let G=(t,a,o)=>{let s=e.copyText??(()=>{if(typeof navigator<`u`&&navigator.clipboard?.writeText)return navigator.clipboard.writeText(t);if(r.body&&typeof r.execCommand==`function`){let e=r.createElement(`textarea`);try{if(e.value=t,e.setAttribute(`readonly`,``),e.setAttribute(`aria-hidden`,`true`),e.style.position=`fixed`,e.style.opacity=`0`,e.style.pointerEvents=`none`,r.body.appendChild(e),e.select(),r.execCommand(`copy`))return Promise.resolve()}finally{e.remove()}}return Promise.reject(Error(`Clipboard unavailable`))});Promise.resolve().then(()=>s(t)).then(()=>{!i&&W&&(W.textContent=a),i||n(o)},()=>{!i&&W&&(W.textContent=`Could not copy shareable link.`),i||n(`Could not copy link`)})};x=v(`input`,{type:`search`,role:`searchbox`,class:`aw-worldlab-search`,"aria-label":`Filter showcase worlds and generators`,placeholder:`Search showcases, generators, or biomes…`,autocomplete:`off`}),x.addEventListener(`input`,()=>{!i&&x&&(D=x.value,J())}),C=v(`button`,{type:`button`,class:`aw-worldlab-search-clear`,"data-action":`clear-showcase-search`,hidden:!0},`Clear`),C.addEventListener(`click`,()=>{i||(D=``,E=`all`,J(),x?.focus())});let ee=v(`div`,{class:`aw-worldlab-search-row`},x,C);y=new Map;let K=v(`div`,{class:`aw-worldlab-cat-filters`,role:`group`,"aria-label":`Filter showcase worlds by category`});for(let e of Bb){let t=v(`button`,{type:`button`,class:`aw-worldlab-cat-filter`,"data-showcase-category":e.id,"aria-pressed":String(e.id===E)},e.label);t.addEventListener(`click`,()=>{i||(E=e.id,J())}),y.set(e.id,t),K.append(t)}T=v(`span`,{class:`aw-worldlab-showcase-count`,"data-showcase-count":``,role:`status`,"aria-live":`polite`},`${Vb.length} showcases`),g=new Map,_=new Map;let q=v(`div`,{class:`aw-worldlab-showcases`,role:`group`,"aria-label":`1-click showcase worlds`});for(let t of Vb){let n=t.pairingFlags?.join(`, `)??``,a=v(`button`,{type:`button`,class:`aw-worldlab-showcase`,"data-showcase":t.id,...n?{"data-showcase-pairings":n}:{},...n?{title:`${t.label} (${t.generator}) · Pairs with: ${n}`}:{title:`${t.label} (${t.generator})`},"aria-pressed":`false`},v(`span`,{},t.label),v(`span`,{class:`aw-worldlab-showcase-tag`},t.tag));a.addEventListener(`click`,()=>{i||(c={preset:t.preset,ends:t.ends,bands:t.bands,generator:t.generator,...c.seed===void 0?{}:{seed:c.seed},livingExplore:c.livingExplore!==!1},Y(),J())});let o=v(`button`,{type:`button`,class:`aw-worldlab-showcase-copy`,"data-action":`copy-showcase-link`,"data-showcase-copy":t.id,"aria-label":`Copy shareable link for ${t.label}`,title:`Copy launch link for ${t.label} (${t.generator})`},`Copy Link`);o.addEventListener(`click`,()=>{if(i)return;let n=Ub(s,t,{...c.seed===void 0?{}:{seed:c.seed},livingExplore:c.livingExplore!==!1}),a=`${e.origin??r.defaultView?.location?.origin??`https://arcward.app`}${n}`;G(a,`Copied ${t.label} link.`,`Copied ${t.label} link`)});let l=v(`div`,{class:`aw-worldlab-showcase-item`,"data-showcase-item":t.id},a,o);g.set(t.id,a),_.set(t.id,l),q.append(l)}w=v(`p`,{class:`aw-worldlab-showcase-empty`,"data-showcase-empty":`true`,hidden:!0},`No showcase worlds match your search or category filter.`),h=new Map;let te=v(`div`,{class:`aw-worldlab-presets`,role:`group`,"aria-label":`Geometry preset`});for(let e of Lb){let t=v(`button`,{type:`button`,class:`aw-worldlab-card`,"data-preset":e.id,"aria-pressed":`false`},v(`span`,{class:`aw-worldlab-card-name`},e.label),v(`span`,{class:`aw-worldlab-card-dim`},e.dimensions),v(`span`,{class:`aw-worldlab-card-desc`},e.description));t.addEventListener(`click`,()=>{i||(c={preset:e.id,ends:e.ends,bands:e.defaultBands,generator:e.defaultGenerator,...c.seed===void 0?{}:{seed:c.seed},livingExplore:c.livingExplore!==!1},Y(),J())}),h.set(e.id,t),te.append(t)}O=new Map;let ne=v(`div`,{class:`aw-worldlab-bands`,role:`group`,"aria-label":`Cylinder banding option`});for(let e of Rb){let t=v(`button`,{type:`button`,class:`aw-worldlab-band`,"data-bands":String(e.bands),"aria-pressed":`false`},v(`span`,{class:`aw-worldlab-card-name`},e.label),v(`span`,{class:`aw-worldlab-card-desc`},e.description));t.addEventListener(`click`,()=>{if(i||c.ends!==`caps`)return;let t=e.bands===6?`oneill-banded-v1`:`oneill-habitat-v1`,n=c.preset===`rama`?`rama`:e.bands===6?`island-three-banded`:`island-three`;c={...c,preset:n,bands:e.bands,generator:t},Y(),J()}),O.set(e.bands,t),ne.append(t)}k=v(`p`,{class:`aw-worldlab-note`}),I=v(`select`,{id:u,class:`aw-worldlab-select`,"aria-label":`World generator profile`}),I.addEventListener(`change`,()=>{if(i||!I)return;let e=I.value,t=l.find(t=>t.id===e),n=t?.recommendedEnds??c.ends,r=n===`caps`?t?.recommendedBands??c.bands:1;c={preset:n===`rim`?`open-ring`:c.preset===`rama`?`rama`:r===6?`island-three-banded`:`island-three`,ends:n,bands:r,generator:e,...c.seed===void 0?{}:{seed:c.seed},livingExplore:c.livingExplore!==!1},J()}),L=v(`span`,{class:`aw-worldlab-cat-badge`,"data-gen-category":`Classic`},`Classic`),R=v(`p`,{class:`aw-worldlab-note`}),z=v(`input`,{id:b,type:`text`,class:`aw-worldlab-seed-input`,maxlength:`48`,autocomplete:`off`,spellcheck:`false`,"aria-label":`World seed or ring name`,value:qb(s)}),z.addEventListener(`input`,()=>{if(i||!z)return;let e=Kb(z.value),t=qb(s);if(e&&e!==t)c={...c,seed:e};else{let{seed:e,...t}=c;c=t}J()});let re=v(`button`,{type:`button`,class:`aw-worldlab-secondary aw-worldlab-seed-roll`,"data-action":`randomize-seed`},`Randomize Seed`);re.addEventListener(`click`,()=>{if(i)return;B+=1;let e=Jb(c.seed??Kb(z?.value)??qb(s),B);c={...c,seed:e},z&&(z.value=e),J(),W&&(W.textContent=`Rolled seed: ${e}.`)}),j=v(`span`,{class:`aw-worldlab-metric-v`,"data-metric":`gravity`},``),M=v(`span`,{class:`aw-worldlab-metric-v`,"data-metric":`diameter`},``),N=v(`span`,{class:`aw-worldlab-metric-v`,"data-metric":`spin`},``),P=v(`span`,{class:`aw-worldlab-metric-v`,"data-metric":`period`},``),F=v(`span`,{class:`aw-worldlab-metric-v`,"data-metric":`zero-g`},``);let $=(e,t)=>v(`div`,{class:`aw-worldlab-metric`},v(`span`,{class:`aw-worldlab-metric-k`},e),t);A=v(`div`,{class:`aw-worldlab-section`,"data-section":`cylinder-physics`,hidden:!0},v(`span`,{class:`aw-worldlab-label`},`Cylinder Rotational Physics`),v(`div`,{class:`aw-worldlab-physics`},$(`Rim Gravity g₀`,j),$(`Diameter 2R`,M),$(`Rim Spin v_rim`,N),$(`Rotation Period T`,P),$(`0g Axis Altitude`,F))),V=v(`code`,{class:`aw-worldlab-url`}),U=v(`span`,{class:`aw-worldlab-switch-badge`},`ON`),H=v(`button`,{type:`button`,class:`aw-worldlab-switch`,role:`switch`,"aria-checked":`true`,"data-action":`toggle-living-explore`},`Launch with Living Explore`,U),H.addEventListener(`click`,()=>{i||(c={...c,livingExplore:c.livingExplore===!1},J())}),W=v(`p`,{class:`aw-worldlab-copy-status`,role:`status`,"aria-live":`polite`,"data-status":`copy`});let ie=v(`button`,{type:`button`,class:`aw-worldlab-secondary`,"data-action":`copy-link`},`Copy Shareable World Link`);ie.addEventListener(`click`,()=>{if(i)return;let t=ex(s,c),n=`${e.origin??r.defaultView?.location?.origin??`https://arcward.app`}${t}`;G(n,`Copied shareable World Lab link.`,`Copied World Lab link`)});let ae=v(`button`,{type:`button`,class:`aw-worldlab-primary`,"data-action":`launch`},`Apply World`);ae.addEventListener(`click`,()=>{if(i)return;let e=ex(s,c),t={...c},a=Zb(t.preset).label;Z(),n(`Launching ${a} (${t.generator})`),r.dispatchEvent(new CustomEvent(Fb,{detail:{selection:t,url:e}}))}),p=v(`p`,{class:`aw-worldlab-sub`},`Switch between Open Ringworlds, Island Three, Rama O’Neill cylinders, and ${l.length} pluggable worldgen profiles.`);let se=v(`dialog`,{id:a,class:`aw-worldlab-dialog`,"aria-labelledby":o},v(`div`,{class:`aw-worldlab-head`},v(`h2`,{id:o,class:`aw-worldlab-title`},`World Lab · Geometry & Generator`),m),p,v(`div`,{class:`aw-worldlab-section`},v(`div`,{class:`aw-worldlab-showcase-head`},v(`span`,{class:`aw-worldlab-label`},`1-Click Showcase Presets`),T),ee,K,q,w),v(`div`,{class:`aw-worldlab-section`},v(`span`,{class:`aw-worldlab-label`},`Geometry Preset`),te),v(`div`,{class:`aw-worldlab-section`},v(`span`,{class:`aw-worldlab-label`},`Cylinder Banding`),ne,k),A,v(`div`,{class:`aw-worldlab-section`},v(`div`,{class:`aw-worldlab-gen-head`},v(`label`,{class:`aw-worldlab-label`,for:u},`World Generator Profile`),L),I,R),v(`div`,{class:`aw-worldlab-section`},v(`label`,{class:`aw-worldlab-label`,for:b},`World Seed / Ring Name`),v(`div`,{class:`aw-worldlab-seed-row`},z,re)),v(`div`,{class:`aw-worldlab-section`},v(`span`,{class:`aw-worldlab-label`},`Shareable Link`),V),v(`div`,{class:`aw-worldlab-footer`},H,v(`div`,{class:`aw-worldlab-actions`},ie,ae)),W);f=se,se.addEventListener(`cancel`,e=>{e.preventDefault(),Z()}),se.addEventListener(`close`,()=>{i||X()}),se.addEventListener(`keydown`,e=>{oe(e)&&(e.preventDefault(),e.stopPropagation(),Z())}),se.addEventListener(`click`,e=>{if(e.target!==se)return;let t=se.getBoundingClientRect();e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom||Z()}),t.replaceChildren(d,se),Y(),J()},re=()=>{Z(),d=null,f=null,p=null,m=null,h.clear(),g.clear(),_.clear(),y.clear(),x=null,C=null,w=null,T=null,E=`all`,D=``,O.clear(),k=null,A=null,j=null,M=null,N=null,P=null,F=null,I=null,L=null,R=null,z=null,B=0,V=null,H=null,U=null,W=null,t.replaceChildren(),t.hidden=!0,te(!1)},$=e=>{if(i)return;let n=ux(e.detail);a=n.active,s=n.currentHref,c=n.selection,u=n.specPhysics,n.generators&&(l=n.generators),a?(te(!0),ne(),t.hidden=!1,Y(),J(),n.open===!0?Q():n.open===!1&&Z()):re()},ie=e=>{if(vx(e.target))return!0;try{if(vx(typeof e.composedPath==`function`?e.composedPath()[0]:void 0))return!0}catch{}try{return vx(r.activeElement)}catch{return!1}},ae=e=>{i||!a||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||!e.altKey||!e.shiftKey||e.code!==`Digit0`&&e.key!==`0`&&e.key!==`)`||ie(e)||q()||(f?.open?(e.preventDefault(),Z()):K()||(e.preventDefault(),Q()))},oe=e=>!i&&!!f?.open&&!e.defaultPrevented&&!e.repeat&&!e.isComposing&&e.keyCode!==229&&(e.key===`Escape`||e.code===`Escape`)&&!ie(e),se=e=>{oe(e)&&(e.preventDefault(),e.stopPropagation(),Z())};try{r.addEventListener(Pb,$),r.addEventListener(`keydown`,se,!0),r.addEventListener(`keydown`,ae)}catch{}try{r.dispatchEvent(new CustomEvent(Ib))}catch{}return{destroy(){if(!i){i=!0;try{r.removeEventListener(Pb,$),r.removeEventListener(`keydown`,se,!0),r.removeEventListener(`keydown`,ae)}catch{}re()}}}}},xx=`arcward:world-markings`,Sx=`arcward:world-markings-action`,Cx=.2,wx=1.5,Tx=.55,Ex=[-45,0,45],Dx=[`handprint`,`arrow`,`water-tally`,`camp-tally`,`danger-tally`,`arch-motif`,`eclipse-motif`,`flora-silhouette`,`glyph-water`,`glyph-station`,`glyph-passage`,`glyph-plates`,`glyph-foundation`,`glyph-shelter`,`glyph-danger`,`glyph-star`],Ox=[`ochre`,`chalk`,`charcoal`,`copper-oxide`,`iron-red`,`spore-ink`],kx=Object.freeze([{id:`handprint`,atlasIndex:0,group:`explorer`,label:`Handprint`,description:`Explorer mark: mineral handprint`},{id:`arrow`,atlasIndex:1,group:`explorer`,label:`Arrow`,description:`Explorer mark: directional trail arrow`},{id:`water-tally`,atlasIndex:2,group:`explorer`,label:`Water Tally`,description:`Explorer mark: fresh water tally`},{id:`camp-tally`,atlasIndex:3,group:`explorer`,label:`Camp Tally`,description:`Explorer mark: shelter and camp tally`},{id:`danger-tally`,atlasIndex:4,group:`explorer`,label:`Danger Tally`,description:`Explorer mark: steep hazard warning tally`},{id:`arch-motif`,atlasIndex:5,group:`explorer`,label:`Ring Arch`,description:`Explorer mark: overhead ring arch motif`},{id:`eclipse-motif`,atlasIndex:6,group:`explorer`,label:`Eclipse`,description:`Explorer mark: shadow-plate eclipse motif`},{id:`flora-silhouette`,atlasIndex:7,group:`explorer`,label:`Flora`,description:`Explorer mark: native frond silhouette`},{id:`glyph-water`,atlasIndex:8,group:`glyph`,label:`Water`,description:`Builders' script glyph: water and conduit`},{id:`glyph-station`,atlasIndex:9,group:`glyph`,label:`Station`,description:`Builders' script glyph: transit station`},{id:`glyph-passage`,atlasIndex:10,group:`glyph`,label:`Passage`,description:`Builders' script glyph: underground passage`},{id:`glyph-plates`,atlasIndex:11,group:`glyph`,label:`Plates`,description:`Builders' script glyph: shadow plates`},{id:`glyph-foundation`,atlasIndex:12,group:`glyph`,label:`Foundation`,description:`Builders' script glyph: foundation slab`},{id:`glyph-shelter`,atlasIndex:13,group:`glyph`,label:`Shelter`,description:`Builders' script glyph: sealed shelter`},{id:`glyph-danger`,atlasIndex:14,group:`glyph`,label:`Hazard`,description:`Builders' script glyph: structural hazard`},{id:`glyph-star`,atlasIndex:15,group:`glyph`,label:`Star`,description:`Builders' script glyph: central star`}]),Ax=Object.freeze([{id:`ochre`,label:`Ochre`,finishLabel:`Matte earth`,description:`Ochre — warm iron-oxide earth pigment, matte finish`,swatchHex:`#c87e3c`,emissive:!1},{id:`chalk`,label:`Chalk`,finishLabel:`Matte pale`,description:`Chalk — pale calcium carbonate pigment, matte finish`,swatchHex:`#e6e2d6`,emissive:!1},{id:`charcoal`,label:`Charcoal`,finishLabel:`Deep matte`,description:`Charcoal — deep carbon soot pigment, matte finish`,swatchHex:`#2f3540`,emissive:!1},{id:`copper-oxide`,label:`Copper Oxide`,finishLabel:`Patina`,description:`Copper Oxide — verdigris mineral patina pigment`,swatchHex:`#4ea898`,emissive:!1},{id:`iron-red`,label:`Iron Red`,finishLabel:`Matte rust`,description:`Iron Red — hematite rust-red mineral pigment, matte finish`,swatchHex:`#b84a39`,emissive:!1},{id:`spore-ink`,label:`Spore Ink`,finishLabel:`Cave glow`,description:`Spore Ink — bioluminescent cave mineral ink that glows faintly in dark caves`,swatchHex:`#67e8b8`,emissive:!0}]),jx=new Map(kx.map(e=>[e.id,e])),Mx=new Map(Ax.map(e=>[e.id,e]));function Nx(e){return typeof e==`string`&&jx.has(e)}function Px(e){return typeof e==`string`&&Mx.has(e)}function Fx(e){return jx.get(e)??kx[0]}function Ix(e){return Mx.get(e)??Ax[0]}function Lx(e){if(typeof e!=`number`||!Number.isFinite(e))return Tx;let t=Math.round(Math.min(wx,Math.max(Cx,e))*20)/20;return t===0?0:t}function Rx(e){return e===-45||e===45?e:0}function zx(e,t,n,r){let i=Fx(e),a=Ix(t),o=Lx(n).toFixed(2),s=r>0?`+${r}°`:`${r}°`;return`${i.label} · ${a.label} (${a.finishLabel}) · ${o} m · ${s}`}function Bx(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Vx(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<=31||r>=127&&r<=159||(t+=e[n])}return t}function Hx(e,t=160){let n=Vx(e).trim();return n.length>t?n.slice(0,t):n}function Ux(e,t=0){if(typeof e!=`number`||!Number.isFinite(e))return t;let n=Math.max(0,Math.round(e));return n===0?0:n}function Wx(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n,r=Bx(t,`counts`);if(r&&typeof r==`object`&&!Array.isArray(r)){let e=r,t=Bx(e,`nearbyCount`);n={ringCount:Ux(Bx(e,`ringCount`),0),maxRing:Math.max(1,Ux(Bx(e,`maxRing`),256)),cellCount:Ux(Bx(e,`cellCount`),0),maxCell:Math.max(1,Ux(Bx(e,`maxCell`),32)),nearbyCount:t===void 0?void 0:Ux(t,0)}}let i,a=Bx(t,`statusMessage`);if(a!==void 0){if(a===null)i=null;else if(typeof a==`object`&&!Array.isArray(a)){let e=a,t=Bx(e,`text`);if(typeof t==`string`){let n=Bx(e,`nonce`);i={kind:Bx(e,`kind`)===`error`?`error`:`info`,text:Hx(t),nonce:typeof n==`number`&&Number.isFinite(n)?n===0?0:n:void 0}}}}let o=Bx(t,`toggleDialogNonce`),s=typeof o==`number`&&Number.isFinite(o)?o===0?0:o:void 0,c=Bx(t,`openDialogNonce`),l=typeof c==`number`&&Number.isFinite(c)?c===0?0:c:void 0,u=Bx(t,`canEraseNearest`),d=Bx(t,`nearestLabel`),f;if(d===null)f=null;else if(typeof d==`string`){let e=Hx(d);f=e.length>0?e:null}return{active:!!Bx(t,`active`),toggleDialogNonce:s,openDialogNonce:l,counts:n,canEraseNearest:typeof u==`boolean`?u:void 0,nearestLabel:f,statusMessage:i}}var Gx=e({WORLD_MARKINGS_CSS:()=>qx,default:()=>$x}),Kx=`http://www.w3.org/2000/svg`,qx=`
.aw-panel.aw-p-world-markings {
  width: auto;
  max-width: min(24em, calc(100dvw - 24px));
  padding: 0.44em 0.62em;
  display: flex;
  flex-direction: column;
  gap: 0.4em;
  background: var(--aw-bg, rgb(10 13 20 / var(--aw-bg-alpha, 0.78)));
}
.aw-panel.aw-p-world-markings[hidden],
.aw-clean .aw-panel.aw-p-world-markings,
html.aw-clean .aw-panel.aw-p-world-markings,
body.aw-clean .aw-panel.aw-p-world-markings,
body:has(.aw-ui.aw-clean) .aw-panel.aw-p-world-markings,
.aw-ui.aw-clean .aw-panel.aw-p-world-markings {
  display: none;
}
.aw-markings-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
}
.aw-markings-open-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: max(28px, 2.1em);
  font-weight: 600;
}
.aw-markings-key {
  display: inline-block;
  padding: 0.06em 0.36em;
  font: 600 0.82em/1.2 inherit;
  color: var(--aw-dim);
  background: rgb(255 255 255 / 0.1);
  border: 1px solid var(--aw-control-line);
  border-radius: 4px;
}
.aw-markings-badge {
  display: inline-block;
  min-width: 3ch;
  text-align: end;
  font-size: 0.88em;
  color: var(--aw-accent);
  font-variant-numeric: tabular-nums;
}
.aw-markings-dialog {
  pointer-events: auto;
  width: min(36em, calc(100dvw - 24px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 1em 1.15em;
  border-radius: var(--aw-radius);
  border: 1px solid var(--aw-control-line);
  background: var(--aw-bg-strong, rgb(10 13 20 / 0.94));
  color: var(--aw-text);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.68);
}
/* #3053 / #3088 HUD-yield clearance so open dialog respects active top pills & bottom captions/toast. */
:where(body:has(.aw-oneill-pill:not([hidden])), body:has(.aw-first-light:not([hidden]))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 140px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 184px);
}
:where(body:has(.aw-toast.aw-show), body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 180px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 240px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 280px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-markings-dialog::backdrop {
  background: rgb(5 8 14 / 0.62);
}
.aw-markings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6em;
  margin-bottom: 0.72em;
}
.aw-markings-title {
  margin: 0;
  font-size: 1.05em;
  font-weight: 700;
  color: var(--aw-text);
}
.aw-markings-counts {
  font-size: 0.82em;
  color: var(--aw-dim);
  font-variant-numeric: tabular-nums;
  margin-inline-start: auto;
  margin-inline-end: 0.45em;
}
.aw-markings-body {
  display: flex;
  flex-direction: column;
  gap: 0.78em;
}
.aw-markings-fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.36em;
}
.aw-markings-legend {
  padding: 0;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-markings-stamp-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.38em;
}
.aw-ui button.aw-markings-stamp-btn,
.aw-markings-stamp-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.24em;
  min-height: 54px;
  padding: 0.38em 0.32em;
  text-align: center;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: #141a28;
  color: var(--aw-text);
  font-size: 0.82em;
  line-height: 1.18;
}
.aw-ui button.aw-markings-stamp-btn:hover:not(:disabled),
.aw-markings-stamp-btn:hover:not(:disabled) {
  background: #1c2538;
  border-color: rgb(255 255 255 / 0.42);
}
.aw-ui button.aw-markings-stamp-btn[aria-pressed="true"],
.aw-markings-stamp-btn[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: #2b261d;
  color: #ffffff;
  font-weight: 650;
}
.aw-markings-stamp-svg {
  width: 22px;
  height: 22px;
  flex: 0 0 auto;
  color: currentColor;
}
.aw-markings-pigment-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.38em;
}
.aw-ui button.aw-markings-pigment-btn,
.aw-markings-pigment-btn {
  display: flex;
  align-items: center;
  gap: 0.44em;
  min-height: 40px;
  padding: 0.34em 0.54em;
  text-align: left;
  border-radius: var(--aw-control-radius);
  border: 1px solid var(--aw-control-line);
  background: #141a28;
  color: var(--aw-text);
}
.aw-ui button.aw-markings-pigment-btn:hover:not(:disabled),
.aw-markings-pigment-btn:hover:not(:disabled) {
  background: #1c2538;
  border-color: rgb(255 255 255 / 0.42);
}
.aw-ui button.aw-markings-pigment-btn[aria-pressed="true"],
.aw-markings-pigment-btn[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: #2b261d;
  color: #ffffff;
}
.aw-markings-swatch {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  flex: 0 0 auto;
  border: 2px solid rgb(255 255 255 / 0.72);
}
.aw-markings-swatch[data-emissive="true"] {
  box-shadow: 0 0 8px rgb(103 232 184 / 0.75);
}
.aw-markings-pigment-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.18;
}
.aw-markings-pigment-name {
  font-size: 0.84em;
  font-weight: 600;
  color: inherit;
}
.aw-markings-pigment-finish {
  font-size: 0.74em;
  color: var(--aw-dim);
}
.aw-markings-controls {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 0.65em;
  align-items: end;
}
.aw-markings-control-col {
  display: flex;
  flex-direction: column;
  gap: 0.28em;
}
.aw-markings-size-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4em;
}
.aw-markings-size-head label {
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-markings-size-val {
  font-size: 0.84em;
  font-weight: 600;
  color: var(--aw-text);
  font-variant-numeric: tabular-nums;
}
.aw-markings-roll-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.34em;
}
.aw-ui button.aw-markings-roll-btn,
.aw-markings-roll-btn {
  min-height: 32px;
  padding: 0.24em 0.4em;
  font-size: 0.84em;
  background: #141a28;
  color: var(--aw-text);
}
.aw-ui button.aw-markings-roll-btn:hover:not(:disabled),
.aw-markings-roll-btn:hover:not(:disabled) {
  background: #1c2538;
  border-color: rgb(255 255 255 / 0.42);
}
.aw-ui button.aw-markings-roll-btn[aria-pressed="true"],
.aw-markings-roll-btn[aria-pressed="true"] {
  border-color: var(--aw-accent);
  background: #2b261d;
  color: #ffffff;
}
.aw-markings-summary {
  display: block;
  padding: 0.52em 0.7em;
  border-radius: var(--aw-control-radius);
  background: #121826;
  border: 1px solid var(--aw-line);
  color: var(--aw-text);
  font-size: 0.86em;
  font-weight: 600;
}
.aw-markings-status {
  min-height: 1.35em;
  font-size: 0.84em;
  color: var(--aw-dim);
}
.aw-markings-status[data-kind="error"] {
  color: var(--aw-bad);
}
.aw-markings-status[data-kind="info"] {
  color: var(--aw-good);
}
.aw-markings-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.48em;
}
.aw-ui button.aw-markings-btn-primary,
.aw-markings-btn-primary {
  background: #362a16;
  border-color: var(--aw-accent);
  color: #ffffff;
  font-weight: 650;
  min-height: 36px;
  padding: 0.36em 0.92em;
}
.aw-ui button.aw-markings-btn-primary:hover:not(:disabled),
.aw-markings-btn-primary:hover:not(:disabled) {
  background: #47371d;
  border-color: var(--aw-accent);
}
.aw-ui button.aw-markings-btn-secondary,
.aw-markings-btn-secondary {
  min-height: 36px;
  padding: 0.36em 0.8em;
  background: #141a28;
  color: var(--aw-text);
}
.aw-ui button.aw-markings-btn-secondary:hover:not(:disabled),
.aw-markings-btn-secondary:hover:not(:disabled) {
  background: #1c2538;
  border-color: rgb(255 255 255 / 0.42);
}
.aw-ui button.aw-markings-btn-secondary:disabled,
.aw-markings-btn-secondary:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.aw-ui button.aw-markings-open-btn:focus-visible,
.aw-markings-open-btn:focus-visible,
.aw-ui button.aw-markings-stamp-btn:focus-visible,
.aw-markings-stamp-btn:focus-visible,
.aw-ui button.aw-markings-pigment-btn:focus-visible,
.aw-markings-pigment-btn:focus-visible,
.aw-ui button.aw-markings-roll-btn:focus-visible,
.aw-markings-roll-btn:focus-visible,
.aw-ui button.aw-markings-btn-primary:focus-visible,
.aw-markings-btn-primary:focus-visible,
.aw-ui button.aw-markings-btn-secondary:focus-visible,
.aw-markings-btn-secondary:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (max-width: 560px) {
  .aw-markings-stamp-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .aw-markings-pigment-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .aw-markings-controls {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-markings-dialog,
  .aw-ui button.aw-markings-stamp-btn,
  .aw-ui button.aw-markings-pigment-btn,
  .aw-ui button.aw-markings-roll-btn,
  .aw-markings-stamp-btn,
  .aw-markings-pigment-btn,
  .aw-markings-roll-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-markings-dialog,
  .aw-markings-summary {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ui button.aw-markings-open-btn,
  .aw-markings-open-btn,
  .aw-ui button.aw-markings-stamp-btn,
  .aw-markings-stamp-btn,
  .aw-ui button.aw-markings-stamp-btn:hover:not(:disabled),
  .aw-markings-stamp-btn:hover:not(:disabled),
  .aw-ui button.aw-markings-pigment-btn,
  .aw-markings-pigment-btn,
  .aw-ui button.aw-markings-pigment-btn:hover:not(:disabled),
  .aw-markings-pigment-btn:hover:not(:disabled),
  .aw-ui button.aw-markings-roll-btn,
  .aw-markings-roll-btn,
  .aw-ui button.aw-markings-roll-btn:hover:not(:disabled),
  .aw-markings-roll-btn:hover:not(:disabled),
  .aw-ui button.aw-markings-btn-primary,
  .aw-markings-btn-primary,
  .aw-ui button.aw-markings-btn-primary:hover:not(:disabled),
  .aw-markings-btn-primary:hover:not(:disabled),
  .aw-ui button.aw-markings-btn-secondary,
  .aw-markings-btn-secondary,
  .aw-ui button.aw-markings-btn-secondary:hover:not(:disabled),
  .aw-markings-btn-secondary:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    box-shadow: none;
  }
  .aw-markings-pigment-finish {
    color: inherit;
  }
  .aw-ui button.aw-markings-stamp-btn[aria-pressed="true"],
  .aw-markings-stamp-btn[aria-pressed="true"],
  .aw-ui button.aw-markings-stamp-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-markings-stamp-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-markings-pigment-btn[aria-pressed="true"],
  .aw-markings-pigment-btn[aria-pressed="true"],
  .aw-ui button.aw-markings-pigment-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-markings-pigment-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-ui button.aw-markings-roll-btn[aria-pressed="true"],
  .aw-markings-roll-btn[aria-pressed="true"],
  .aw-ui button.aw-markings-roll-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-markings-roll-btn[aria-pressed="true"]:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-markings-btn-secondary:disabled,
  .aw-markings-btn-secondary:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-markings-open-btn:focus-visible,
  .aw-markings-open-btn:focus-visible,
  .aw-ui button.aw-markings-stamp-btn:focus-visible,
  .aw-markings-stamp-btn:focus-visible,
  .aw-ui button.aw-markings-pigment-btn:focus-visible,
  .aw-markings-pigment-btn:focus-visible,
  .aw-ui button.aw-markings-roll-btn:focus-visible,
  .aw-markings-roll-btn:focus-visible,
  .aw-ui button.aw-markings-btn-primary:focus-visible,
  .aw-markings-btn-primary:focus-visible,
  .aw-ui button.aw-markings-btn-secondary:focus-visible,
  .aw-markings-btn-secondary:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-markings-badge {
    color: Highlight;
  }
}
`,Jx=qx,Yx={handprint:`M7 13V6.5a1 1 0 0 1 2 0V11m0-5.5a1 1 0 0 1 2 0V11m0-6a1 1 0 0 1 2 0V11m0-4.5a1 1 0 0 1 2 0V13.5c0 3.2-2.2 5.5-5 5.5-2.6 0-4.8-1.9-5-4.5l-.4-3.3a1 1 0 0 1 1.9-.4L7 13`,arrow:`M4 12h15m-5-5 5 5-5 5`,"water-tally":`M4 9c2-2 4-2 6 0s4 2 6 0 2-1 4 0M4 15c2-2 4-2 6 0s4 2 6 0 2-1 4 0`,"camp-tally":`M4 18 12 6l8 12H4Zm8-5v5`,"danger-tally":`M12 4 21 19H3L12 4Zm0 6v4m0 2.5v.5`,"arch-motif":`M3 18a9 9 0 0 1 18 0M6.5 18a5.5 5.5 0 0 1 11 0`,"eclipse-motif":`M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 2.5a4.5 4.5 0 0 1 0 9`,"flora-silhouette":`M12 20V5m0 10-5-3m5-1 5-3m-5 0-4-3m4-1 4-2`,"glyph-water":`M5 6h14M7 11c2.5-2 7.5 2 10 0M6 17h12`,"glyph-station":`M5 5h14v14H5V5Zm4 4h6v6H9V9Z`,"glyph-passage":`M6 19V9a6 6 0 0 1 12 0v10M9 19v-7h6v7`,"glyph-plates":`M4 7h6v4H4V7Zm10 0h6v4h-6V7ZM9 13h6v4H9v-4Z`,"glyph-foundation":`M4 17h16M6 13h12M8 9h8M12 5v12`,"glyph-shelter":`M4 12 12 5l8 7M6 11v8h12v-8M10 19v-4h4v4`,"glyph-danger":`M12 3 21 12l-9 9-9-9 9-9Zm-3 9h6`,"glyph-star":`M12 3v18M3 12h18M6.5 6.5l11 11M17.5 6.5l-11 11`};function Xx(e,t){let n=e.createElementNS(Kx,`svg`);n.setAttribute(`viewBox`,`0 0 24 24`),n.setAttribute(`class`,`aw-markings-stamp-svg`),n.setAttribute(`aria-hidden`,`true`);let r=e.createElementNS(Kx,`path`);return r.setAttribute(`d`,Yx[t]),r.setAttribute(`fill`,`none`),r.setAttribute(`stroke`,`currentColor`),r.setAttribute(`stroke-width`,`2`),r.setAttribute(`stroke-linecap`,`round`),r.setAttribute(`stroke-linejoin`,`round`),n.append(r),n}var Zx={ringCount:0,maxRing:256,cellCount:0,maxCell:32,nearbyCount:0};function Qx(e){return typeof e==`object`&&!!e&&typeof e.focus==`function`}var $x={id:`world-markings`,area:`bottom-left`,order:58,mount({api:e,el:t,toast:n}){let r=t.ownerDocument??document;t.hidden=!0;let i=!1,a=!1,o=!1,s=0,c=0,l=-1,u=`handprint`,d=`ochre`,f=Tx,p=0,m=Zx,h=!1,g=null,_=null,x=null,C=null,w=null,T=null,E=null,D=null,O=null,k=null,A=null,j=new Map,M=new Map,N=new Map,P=e=>{if(!o)try{r.dispatchEvent(new CustomEvent(Sx,{detail:e}))}catch{}},F=()=>{for(let[e,t]of j)b(t,`aria-pressed`,String(e===u));for(let[e,t]of M)b(t,`aria-pressed`,String(e===d));for(let[e,t]of N)b(t,`aria-pressed`,String(e===p));if(E){let e=f.toFixed(2);E.value!==e&&(E.value=e),b(E,`aria-valuetext`,`${e} metres`)}D&&y(D,`${f.toFixed(2)} m`),O&&y(O,zx(u,d,f,p))},I=()=>{C&&y(C,String(m.ringCount)),T&&y(T,`Cell ${m.cellCount}/${m.maxCell} · Ring ${m.ringCount}/${m.maxRing}`),A&&(A.disabled=!h,b(A,`aria-label`,h&&g?`Erase nearest marking: ${g}`:`Erase nearest marking within reach`))},L=()=>{if(o||!w||w.open)return;let t=r.activeElement;_=Qx(t)?t:x;try{e.exitPointerLock?.()}catch{}try{e.releaseGameInput?.()}catch{}if(F(),I(),typeof w.showModal==`function`)try{w.showModal()}catch{w.setAttribute(`open`,``)}else w.setAttribute(`open`,``);let n=j.get(u)??w.querySelector(`button`);typeof n?.focus==`function`&&n.focus()},R=()=>{if(w){if(w.open&&typeof w.close==`function`)try{w.close()}catch{w.removeAttribute(`open`)}else w.removeAttribute(`open`);!o&&_?.isConnected&&typeof _.focus==`function`&&_.focus(),_=null}},z=()=>{if(a)return;a=!0;let e=r.createDocumentFragment();e.append(v(`style`,{},Jx));let n=v(`kbd`,{class:`aw-markings-key`,"aria-hidden":`true`},`X`);C=v(`span`,{class:`aw-markings-badge`},`0`),x=v(`button`,{type:`button`,class:`aw-markings-open-btn`,"aria-keyshortcuts":`x`,"aria-label":`Open Stamp and Stencil Kit (X)`},`Stamp Kit`,n,C),x.addEventListener(`click`,()=>{o||L()}),e.append(v(`div`,{class:`aw-markings-bar`},x));let i=S(`markings-title`),s=v(`h2`,{id:i,class:`aw-markings-title`},`Stamp & Stencil Kit`);T=v(`span`,{class:`aw-markings-counts`});let c=v(`button`,{type:`button`,class:`aw-markings-btn-secondary`,"aria-label":`Close Stamp and Stencil Kit`},`Close`);c.addEventListener(`click`,()=>{o||R()});let l=v(`div`,{class:`aw-markings-stamp-grid`}),m=v(`div`,{class:`aw-markings-stamp-grid`});for(let e of kx){let t=Xx(r,e.id),n=v(`button`,{type:`button`,class:`aw-markings-stamp-btn`,"data-stamp-id":e.id,"aria-pressed":String(e.id===u),"aria-label":`${e.label} — ${e.description}`},t,v(`span`,{},e.label));n.addEventListener(`click`,()=>{o||(u=e.id,F())}),j.set(e.id,n),e.group===`explorer`?l.append(n):m.append(n)}let g=v(`fieldset`,{class:`aw-markings-fieldset`},v(`legend`,{class:`aw-markings-legend`},`Explorer Marks`),l),_=v(`fieldset`,{class:`aw-markings-fieldset`},v(`legend`,{class:`aw-markings-legend`},`Builders' Script Glyphs`),m),y=v(`div`,{class:`aw-markings-pigment-grid`});for(let e of Ax){let t=v(`span`,{class:`aw-markings-swatch`,"aria-hidden":`true`,"data-emissive":String(e.emissive)});t.style.backgroundColor=e.swatchHex;let n=v(`span`,{class:`aw-markings-pigment-copy`},v(`span`,{class:`aw-markings-pigment-name`},e.label),v(`span`,{class:`aw-markings-pigment-finish`},e.finishLabel)),r=v(`button`,{type:`button`,class:`aw-markings-pigment-btn`,"data-pigment-id":e.id,"aria-pressed":String(e.id===d),"aria-label":e.description},t,n);r.addEventListener(`click`,()=>{o||(d=e.id,F())}),M.set(e.id,r),y.append(r)}let b=v(`fieldset`,{class:`aw-markings-fieldset`},v(`legend`,{class:`aw-markings-legend`},`Mineral Pigments`),y),z=S(`markings-size`);D=v(`output`,{class:`aw-markings-size-val`,for:z},`${f.toFixed(2)} m`),E=v(`input`,{id:z,type:`range`,min:String(Cx),max:String(wx),step:`0.05`,value:f.toFixed(2),"aria-label":`Stamp radius in metres`,"aria-valuetext":`${f.toFixed(2)} metres`}),E.addEventListener(`input`,()=>{!o&&E&&(f=Lx(Number(E.value)),F())});let B=v(`div`,{class:`aw-markings-control-col`},v(`div`,{class:`aw-markings-size-head`},v(`label`,{for:z},`Size`),D),E),V=v(`div`,{class:`aw-markings-roll-row`,role:`group`,"aria-label":`Stamp rotation angle`});for(let e of Ex){let t=e>0?`+${e}°`:`${e}°`,n=v(`button`,{type:`button`,class:`aw-markings-roll-btn`,"data-roll":String(e),"aria-pressed":String(e===p),"aria-label":e<0?`Rotate stamp minus 45 degrees`:e>0?`Rotate stamp plus 45 degrees`:`No stamp rotation (0 degrees)`},t);n.addEventListener(`click`,()=>{o||(p=Rx(e),F())}),N.set(e,n),V.append(n)}let H=v(`div`,{class:`aw-markings-control-col`},v(`span`,{class:`aw-markings-legend`},`Rotation`),V);O=v(`output`,{class:`aw-markings-summary`,"aria-live":`off`}),k=v(`div`,{class:`aw-markings-status`,role:`status`,"aria-live":`polite`}),A=v(`button`,{type:`button`,class:`aw-markings-btn-secondary`,"data-action":`erase-nearest`,disabled:!0},`Erase Nearest`),A.addEventListener(`click`,()=>{!o&&h&&P({type:`eraseNearest`})});let U=v(`button`,{type:`button`,class:`aw-markings-btn-primary`,"data-action":`stamp`},`Stamp Surface`);U.addEventListener(`click`,()=>{o||P({type:`stamp`,stampId:u,pigment:d,radiusM:f,rollDeg:p})}),w=v(`dialog`,{class:`aw-markings-dialog`,"aria-labelledby":i},v(`div`,{class:`aw-markings-head`},s,T,c),v(`div`,{class:`aw-markings-body`},g,_,b,v(`div`,{class:`aw-markings-controls`},B,H),O,k,v(`div`,{class:`aw-markings-actions`},A,U))),w.addEventListener(`cancel`,e=>{e.preventDefault(),o||R()}),w.addEventListener(`keydown`,e=>{o||e.isComposing||e.keyCode===229||e.code===`Escape`&&w?.open&&(e.preventDefault(),e.stopPropagation(),R())});let W=t.closest(`.aw-ui`)??t;t.append(e),W.append(w),F(),I()},B=e=>{if(o||!e||typeof e!=`object`)return;let r=Wx(e.detail);if(r){if(!r.active)i=!1,R(),t.hidden=!0;else{if(i||(i=!0,z(),t.hidden=!1),r.counts&&(m=r.counts),r.canEraseNearest!==void 0&&(h=r.canEraseNearest),r.nearestLabel!==void 0&&(g=r.nearestLabel),I(),r.statusMessage!==void 0&&k){if(r.statusMessage===null)y(k,``),k.removeAttribute(`data-kind`);else{y(k,r.statusMessage.text),b(k,`data-kind`,r.statusMessage.kind);let e=r.statusMessage.nonce??-1;if(e!==l&&(l=e,r.statusMessage.kind===`info`))try{n(r.statusMessage.text)}catch{}}}r.toggleDialogNonce!==void 0&&r.toggleDialogNonce!==s?(s=r.toggleDialogNonce,w?.open?R():L()):r.openDialogNonce!==void 0&&r.openDialogNonce!==c&&(c=r.openDialogNonce,L())}}};try{r.addEventListener(xx,B)}catch{}return P({type:`ready`}),{destroy(){if(!o){o=!0,i=!1,a=!1,s=0,c=0,l=-1;try{r.removeEventListener(xx,B)}catch{}R(),w?.remove(),w=null,x=null,C=null,T=null,E=null,D=null,O=null,k=null,A=null,_=null,j.clear(),M.clear(),N.clear(),t.hidden=!0,t.textContent=``}}}}},eS=.76,tS=.78,nS=.88,rS=`arcward:ui-scene-luminance`,iS=`awSceneLuminance`;function aS(e){if(e===void 0||!Number.isFinite(e))return tS;let t=eS+.12*Math.min(1,Math.max(0,e));return Math.round(t*100)/100}function oS(e){return aS(e).toFixed(2)}function sS(e){if(typeof e!=`string`||e.length>64||e.trim()===``)return;let t=Number(e);if(Number.isFinite(t))return t===0?0:t}var cS=`
.aw-ui {
  --aw-scale: 1;
  --aw-sc: clamp(0.75, var(--aw-scale, 1), 2);
  --aw-bg: rgb(10 13 20 / var(--aw-bg-alpha, 0.78));
  --aw-bg-strong: rgb(10 13 20 / 0.94);
  --aw-surface-hi: rgb(255 255 255 / 0.06);
  --aw-line: rgb(255 255 255 / 0.18);
  --aw-control-line: rgb(255 255 255 / 0.28);
  --aw-control-bg: rgb(255 255 255 / 0.09);
  --aw-control-hover: rgb(255 255 255 / 0.18);
  --aw-text: #f3f6fb;
  --aw-dim: #c3ccdc;
  --aw-accent: #ffc872;
  --aw-accent-bg: rgb(255 200 114 / 0.24);
  --aw-good: #86e0a2;
  --aw-warn: #ffb866;
  --aw-bad: #ff8f8f;
  --aw-radius: 0.8em;
  --aw-control-radius: 0.48em;
  position: absolute;
  inset: 0;
  pointer-events: none;
  color-scheme: dark;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: calc(0.8125rem * var(--aw-sc));
  line-height: 1.38;
  color: var(--aw-text);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  z-index: 10;
}
.aw-ui *, .aw-ui *::before, .aw-ui *::after { box-sizing: border-box; }
.aw-ui .aw-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
.aw-area {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(27.5em, calc(100dvw - 24px));
}
.aw-area[hidden] { display: none; }
.aw-top-left { top: 12px; left: 12px; }
.aw-top-right { top: 12px; right: 12px; align-items: flex-end; }
.aw-bottom-left { bottom: 12px; left: 12px; }
.aw-bottom-right { bottom: 12px; right: 12px; align-items: flex-end; }
.aw-panel {
  pointer-events: auto;
  background: linear-gradient(180deg, var(--aw-surface-hi), transparent 45%), var(--aw-bg);
  backdrop-filter: blur(14px) saturate(1.25);
  border: 1px solid var(--aw-line);
  border-radius: var(--aw-radius);
  padding: 0.78em 0.92em;
  box-shadow:
    0 1px 0 inset rgb(255 255 255 / 0.14),
    0 10px 28px rgb(0 0 0 / 0.42),
    0 1px 3px rgb(0 0 0 / 0.35);
}
.aw-panel[hidden] { display: none; }
.aw-panel:empty { display: none; }
.aw-panel h2 {
  margin: 0 0 0.5em;
  font-size: 0.85em;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-panel:has(> .aw-body[hidden]) > .aw-head { margin-bottom: 0; }
.aw-head { display: flex; }
.aw-ui .aw-collapse {
  display: flex;
  align-items: center;
  gap: 0.65em;
  width: calc(100% + 0.5em);
  min-height: max(24px, 1.85em);
  padding: 0.15em 0.25em;
  margin-inline: -0.25em;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--aw-control-radius);
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  text-align: start;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.aw-ui .aw-collapse:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.10);
  border-color: var(--aw-line);
}
.aw-head-label { flex: 0 0 auto; }
.aw-head-summary {
  flex: 1 1 auto;
  max-width: 16em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-transform: none;
  letter-spacing: 0.01em;
  font-weight: 500;
  color: var(--aw-text);
  text-align: end;
}
.aw-collapse[aria-expanded="true"] .aw-head-summary { display: none; }
.aw-chev {
  flex: 0 0 auto;
  margin-inline-start: auto;
  width: 0.55em;
  height: 0.55em;
  border-right: 1.75px solid currentColor;
  border-bottom: 1.75px solid currentColor;
  transform: translateY(-0.1em) rotate(45deg);
  transition: transform 0.16s ease;
}
.aw-collapse[aria-expanded="false"] .aw-chev {
  margin-inline-start: 0.15em;
  transform: translateY(0) rotate(-45deg);
}
.aw-body[hidden] { display: none; }
.aw-row { display: flex; align-items: center; gap: 0.6em; }
.aw-row + .aw-row { margin-top: 0.48em; }
.aw-grow { flex: 1; min-width: 0; }
.aw-ui button, .aw-ui select {
  font: inherit;
  color: var(--aw-text);
  background: var(--aw-control-bg);
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  padding: 0.3em 0.78em;
  min-height: max(28px, 2.15em);
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.aw-ui select { padding-inline-end: 0.55em; }
.aw-ui select option { background: #141824; color: #f3f6fb; }
.aw-ui button:hover:not(:disabled),
.aw-ui select:hover:not(:disabled) {
  background: var(--aw-control-hover);
  border-color: rgb(255 255 255 / 0.42);
}
.aw-ui button[aria-pressed="true"] {
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  font-weight: 600;
}
.aw-ui :focus-visible {
  outline: 2px solid var(--aw-accent);
  outline-offset: 2px;
}
.aw-ui input[type="range"] {
  -webkit-appearance: none;
  appearance: none;
  background: transparent;
  width: 100%;
  margin: 0;
  min-height: max(24px, 1.85em);
  cursor: pointer;
}
.aw-ui input[type="range"]::-webkit-slider-runnable-track {
  height: 5px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.24);
  border: 1px solid rgb(255 255 255 / 0.18);
}
.aw-ui input[type="range"]::-moz-range-track {
  height: 5px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.24);
  border: 1px solid rgb(255 255 255 / 0.18);
}
.aw-ui input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  margin-top: -6px;
  border-radius: 50%;
  background: var(--aw-accent);
  border: 2px solid #0d111a;
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.55);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.aw-ui input[type="range"]::-moz-range-thumb {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--aw-accent);
  border: 2px solid #0d111a;
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.55);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.aw-ui input[type="range"]:hover::-webkit-slider-thumb,
.aw-ui input[type="range"]:active::-webkit-slider-thumb {
  transform: scale(1.12);
  box-shadow: 0 0 0 3px rgb(255 200 114 / 0.28), 0 2px 6px rgb(0 0 0 / 0.55);
}
.aw-ui input[type="range"]:hover::-moz-range-thumb,
.aw-ui input[type="range"]:active::-moz-range-thumb {
  transform: scale(1.12);
  box-shadow: 0 0 0 3px rgb(255 200 114 / 0.28), 0 2px 6px rgb(0 0 0 / 0.55);
}
.aw-ui label { color: var(--aw-dim); white-space: nowrap; }
.aw-label { min-width: 6.4em; }
.aw-title {
  font-size: 1.25em;
  font-weight: 600;
  letter-spacing: 0.01em;
  margin-bottom: 0.35em;
}
.aw-facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.2em 1em;
  margin: 0.65em 0 0;
}
.aw-facts[hidden] { display: none; }
.aw-facts dt { color: var(--aw-dim); }
.aw-facts dd { margin: 0; text-align: end; }
.aw-value { min-width: 4.6em; text-align: end; }
.aw-panel.aw-p-share {
  padding: 0;
  border-radius: 999px;
}
.aw-panel.aw-p-share:has(.aw-link:not([hidden])) {
  padding: 0.65em 0.8em;
  border-radius: var(--aw-radius);
}
.aw-ui .aw-share-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.42em 0.95em;
  border: 0;
  border-radius: 999px;
  background: transparent;
  font-weight: 500;
}
.aw-ui .aw-share-btn:hover:not(:disabled) {
  background: var(--aw-control-hover);
}
.aw-panel.aw-p-share:has(.aw-link:not([hidden])) .aw-share-btn {
  padding: 0.25em 0.65em;
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  background: var(--aw-control-bg);
}
.aw-ui .aw-restore {
  position: absolute;
  top: 12px;
  right: 12px;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
  padding: 0.42em 0.9em;
  border-radius: 999px;
  border: 1px solid var(--aw-line);
  background: linear-gradient(180deg, var(--aw-surface-hi), transparent 45%), var(--aw-bg);
  backdrop-filter: blur(14px) saturate(1.25);
  box-shadow: 0 1px 0 inset rgb(255 255 255 / 0.14), 0 8px 22px rgb(0 0 0 / 0.42);
  font-weight: 500;
}
.aw-ui .aw-restore[hidden] { display: none; }
.aw-ui .aw-restore kbd {
  display: inline-block;
  padding: 0.1em 0.42em;
  font: 600 0.85em/1.2 inherit;
  color: var(--aw-dim);
  background: rgb(255 255 255 / 0.10);
  border: 1px solid var(--aw-control-line);
  border-radius: 4px;
}
.aw-toast {
  position: absolute;
  left: 50%;
  bottom: 24px;
  transform: translate(-50%, 8px);
  background: var(--aw-bg-strong);
  border: 1px solid var(--aw-control-line);
  border-radius: 999px;
  padding: 0.48em 1.1em;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.aw-toast.aw-show { opacity: 1; transform: translate(-50%, 0); }
:where(.aw-ui:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-toast { bottom: 64px; }
:where(.aw-ui:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-toast { bottom: 116px; }
:where(.aw-ui:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-toast { bottom: 152px; }
.aw-ui.aw-locked .aw-panel {
  pointer-events: none;
  opacity: 0.78;
}
.aw-lock-hint {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translate(-50%, -6px);
  pointer-events: none;
  user-select: none;
  white-space: nowrap;
  font-size: 0.88em;
  color: var(--aw-dim);
  background: var(--aw-bg-strong);
  border: 1px solid var(--aw-line);
  border-radius: 999px;
  padding: 0.34em 0.9em;
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.38);
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.aw-lock-hint.aw-show { opacity: 1; transform: translate(-50%, 0); }
:where(.aw-ui:has(.aw-p-compass:not([hidden]):not(:empty))) .aw-lock-hint { top: 64px; }
.aw-lock-hint[hidden] { display: none; }
.aw-ui {
  --aw-rh-help: 0px;
  --aw-rh-options: 0px;
  --aw-rh-tool-dock: 0px;
  --aw-rh-saved: 0px;
  --aw-rh-craft: 0px;
  --aw-rh-atlas: 0px;
  --aw-rh-iv2: 0px;
  --aw-rh-privacy: 0px;
  --aw-rh-presence: 0px;
  --aw-lh-ring: 0px;
  --aw-lh-tour: 0px;
  --aw-lh-orrery: 0px;
  --aw-lh-controls: 0px;
  --aw-lh-presence: 0px;
}
.aw-ui:has(.aw-p-help:not([hidden])) { --aw-rh-help: 46px; }
.aw-ui:has(.aw-p-options:not([hidden])) { --aw-rh-options: 46px; }
.aw-ui:has(.aw-p-tool-dock:not([hidden])) { --aw-rh-tool-dock: 48px; }
.aw-ui:has(.aw-p-share:not([hidden]) .aw-bm-drawer:not([hidden])) { --aw-rh-saved: 155px; }
.aw-ui:has(.aw-p-share:not([hidden]) .aw-bm-drawer:not([hidden]) .aw-bm-item ~ .aw-bm-item) { --aw-rh-saved: 230px; }
.aw-ui:has(.aw-p-craft:not([hidden])) { --aw-rh-craft: 112px; }
.aw-ui:has(.aw-p-craft:not([hidden]) .aw-craft-instruments:not([hidden])) { --aw-rh-craft: 290px; }
.aw-ui:has(.aw-p-atlas:not([hidden])) { --aw-rh-atlas: 60px; }
.aw-ui:has(.aw-iv2-pill:not([hidden])) { --aw-rh-iv2: 54px; }
.aw-ui:has(.aw-privacy-card:not([hidden])) { --aw-rh-privacy: 228px; }
.aw-ui:has(.aw-p-presence:not([hidden])) { --aw-rh-presence: 52px; }
.aw-ui:has(.aw-p-ring-picker:not([hidden])) { --aw-lh-ring: 58px; }
.aw-ui:has(.aw-p-ring-picker:not([hidden]) > .aw-body:not([hidden])) { --aw-lh-ring: 216px; }
.aw-ui:has(.aw-p-ring-picker:not([hidden]) [data-tour="bar"]:not([hidden])) { --aw-lh-tour: 120px; }
.aw-ui:has(.aw-p-ring-picker:not([hidden]) [data-orrery="panel"]:not([hidden])) { --aw-lh-orrery: 118px; }
.aw-ui:has(.aw-p-controls-hint:not([hidden])) { --aw-lh-controls: 100px; }
.aw-ui:has(.aw-top-left > .aw-p-presence:not([hidden])) { --aw-lh-presence: 52px; }
@media (min-width: 641px) {
  .aw-ui .aw-bottom-left {
    max-height: max(
      140px,
      calc(
        100dvh - 36px - var(--aw-lh-ring) - var(--aw-lh-tour) - var(--aw-lh-orrery) -
          var(--aw-lh-controls) - var(--aw-lh-presence)
      )
    );
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding-block: 6px;
    scrollbar-width: thin;
    scrollbar-color: rgb(255 255 255 / 0.36) transparent;
  }
  :where(.aw-ui .aw-bottom-left:has(> :not([hidden]):not(:empty):not(.aw-p-audio-captions))) {
    pointer-events: auto;
  }
  .aw-ui.aw-locked .aw-bottom-left {
    pointer-events: none;
  }
  .aw-ui .aw-bottom-left > .aw-panel,
  .aw-ui .aw-bottom-left > * {
    flex: 0 0 auto;
  }
  .aw-ui
    .aw-bottom-left:has(
      > :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
    ) {
    gap: 5px;
  }
  .aw-ui
    .aw-bottom-left:has(
      > :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
    )
    > :not(.aw-p-audio-captions) {
    padding: 0.5em 0.78em;
  }
  .aw-ui
    .aw-bottom-left:has(
      > :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
    )
    > :not(.aw-p-audio-captions)
    h2 {
    margin-bottom: 0.32em;
  }
  .aw-ui
    .aw-bottom-left:has(
      > :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
    )
    .aw-row
    + .aw-row {
    margin-top: 0.28em;
  }
  .aw-ui
    .aw-bottom-left:has(
      > :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
        ~ :not([hidden]):not(:empty):not(.aw-p-audio-captions)
    )
    button {
    min-height: max(24px, 1.85em);
    padding: 0.2em 0.62em;
  }
}
.aw-panel.aw-p-perf-hud {
  max-height: max(
    44px,
    calc(
      100dvh - 116px - var(--aw-rh-help) - var(--aw-rh-options) - var(--aw-rh-tool-dock) -
        var(--aw-rh-saved) - var(--aw-rh-craft) - var(--aw-rh-atlas) - var(--aw-rh-iv2) -
        var(--aw-rh-privacy) - var(--aw-rh-presence)
    )
  );
  overflow-y: auto;
  overscroll-behavior: contain;
}
.aw-hud { width: min(26.5em, calc(100dvw - 24px)); font-size: 0.92em; }
.aw-hud-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  margin-bottom: 0.45em;
}
.aw-hud-head h2 { margin: 0; }
.aw-ui .aw-hud-copy {
  font-size: 0.82em;
  padding: 0.16em 0.58em;
  min-height: max(24px, 1.8em);
  white-space: nowrap;
}
.aw-hud-quality {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
  margin-bottom: 0.4em;
}
.aw-hud-res {
  font-variant-numeric: tabular-nums;
  font-size: 0.86em;
  color: var(--aw-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-hud-tier {
  display: inline-flex;
  gap: 0.25em;
  flex-shrink: 0;
}
.aw-ui .aw-hud-tier button {
  font-size: 0.8em;
  padding: 0.14em 0.52em;
  min-height: max(24px, 1.75em);
}
.aw-hud canvas { display: block; width: 100%; height: 54px; }
.aw-hud-summary { margin-top: 0.28em; color: var(--aw-text); }
.aw-hud-inspect { margin-top: 0.2em; color: var(--aw-dim); font-size: 0.86em; }
.aw-hud-inspect[hidden] { display: none; }
.aw-bars { display: flex; flex-direction: column; gap: 0.28em; margin-top: 0.35em; }
.aw-bar-row {
  display: grid;
  grid-template-columns: 6.2em 1fr 4.4em 4.6em;
  gap: 0.45em;
  align-items: center;
  cursor: pointer;
  border-radius: var(--aw-control-radius);
}
.aw-bar-row.aw-selected { background: rgb(255 255 255 / 0.06); }
.aw-ui .aw-bar-row .aw-name {
  background: transparent;
  border-color: transparent;
  padding: 0.14em 0.35em;
  min-height: max(24px, 1.75em);
  min-width: 24px;
  font-weight: 400;
  text-align: start;
  color: var(--aw-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aw-ui .aw-bar-row .aw-name:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.10);
  border-color: var(--aw-line);
  color: var(--aw-text);
}
.aw-ui .aw-bar-row .aw-name[aria-pressed="true"] {
  color: var(--aw-text);
  background: var(--aw-accent-bg);
  border-color: var(--aw-accent);
  font-weight: 600;
}
.aw-bar-val { text-align: end; white-space: nowrap; }
.aw-bar {
  position: relative;
  height: 9px;
  background: rgb(255 255 255 / 0.10);
  border: 1px solid rgb(255 255 255 / 0.16);
  border-radius: 3px;
  overflow: hidden;
}
.aw-bar > i { position: absolute; inset: 0 auto 0 0; background: var(--aw-good); }
.aw-bar > b { position: absolute; top: 0; bottom: 0; width: 2px; background: #ffffff; opacity: 0.9; }
.aw-bar.aw-over > i { background: var(--aw-bad); }
.aw-bar.aw-near > i { background: var(--aw-warn); }
.aw-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25em;
  font-size: 0.78em;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.1;
  padding: 0.18em 0.38em;
  border-radius: 4px;
  border: 1px solid var(--aw-line);
  white-space: nowrap;
}
.aw-badge[data-status="ok"] {
  color: #c8f5d6;
  border-color: rgb(134 224 162 / 0.55);
  background: rgb(20 42 28 / 0.48);
}
.aw-badge[data-status="warn"] {
  color: #ffe3ba;
  border-color: rgb(255 184 102 / 0.72);
  border-style: dashed;
  background: rgb(255 184 102 / 0.18);
}
.aw-badge[data-status="over"] {
  color: #ffe0e0;
  border-color: var(--aw-bad);
  border-width: 1.5px;
  background: rgb(255 111 111 / 0.30);
}
.aw-sub {
  margin-top: 0.65em;
  color: var(--aw-dim);
  font-size: 0.88em;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.aw-link {
  display: block;
  width: min(24em, calc(100dvw - 44px));
  max-width: 100%;
  margin-top: 0.5em;
  font: inherit;
  color: var(--aw-text);
  background: rgb(0 0 0 / 0.45);
  border: 1px solid var(--aw-control-line);
  border-radius: var(--aw-control-radius);
  padding: 0.35em 0.6em;
}
.aw-link[hidden] { display: none; }
.aw-errors { width: min(25.5em, calc(100dvw - 24px)); }
.aw-errors ol { margin: 0; padding: 0; list-style: none; max-height: 160px; overflow: auto; }
.aw-errors li {
  padding: 0.28em 0;
  border-top: 1px solid var(--aw-line);
  color: #ffd9d9;
  overflow-wrap: anywhere;
}
.aw-errors li small { color: var(--aw-dim); margin-inline-end: 0.45em; }
.aw-errors .aw-row { margin-top: 0.45em; }
.aw-fly-tools {
  display: flex;
  flex-direction: column;
  gap: 0.4em;
  margin-top: 0.55em;
  padding-top: 0.5em;
  border-top: 1px solid var(--aw-line);
}
.aw-fly-tools[hidden] { display: none; }
.aw-fly-group {
  display: flex;
  align-items: baseline;
  gap: 0.5em;
}
.aw-fly-label {
  flex: 0 0 3.3em;
  font-size: 0.8em;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--aw-dim);
}
.aw-fly-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3em;
  min-width: 0;
}
.aw-ui .aw-fly-chips button {
  font-size: 0.86em;
  padding: 0.16em 0.5em;
  min-height: max(24px, 1.75em);
}
.aw-mode-readout {
  font-size: 0.84em;
  font-variant-numeric: tabular-nums;
  color: var(--aw-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 18rem;
  margin-inline-start: 0.25em;
}
.aw-mode-readout[hidden] { display: none; }
@media (max-width: 520px) {
  .aw-mode-readout[data-mode="walk"] { display: none; }
  .aw-mode-readout { max-width: 11rem; }
}

@media (max-width: 820px) {
  .aw-top-left { top: 8px; left: 8px; }
  .aw-top-right { top: 8px; right: 8px; }
  .aw-bottom-left { bottom: 8px; left: 8px; }
  .aw-bottom-right { bottom: 8px; right: 8px; }
  .aw-ui .aw-restore { top: 8px; right: 8px; }
  .aw-area { gap: 6px; max-width: min(22em, calc(50dvw - 12px)); }
  .aw-ui .aw-area > .aw-panel,
  .aw-ui .aw-area > * { max-width: 100%; }
  .aw-panel { padding: 0.58em 0.72em; }
  .aw-ui .aw-link { width: min(24em, 100%); }
  .aw-hud { width: min(25em, calc(50dvw - 12px)); font-size: 0.86em; }
  .aw-hud canvas { height: 42px; }
  .aw-bar-row { grid-template-columns: 6.2em 1fr 4em 4.4em; gap: 0.35em; }
  .aw-label { min-width: 5.4em; }
  .aw-errors { width: min(23em, calc(50dvw - 12px)); }
}

@media (max-width: 640px) {
  .aw-ui {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, auto);
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    grid-template-areas:
      "tl tr"
      ".  ."
      "br br"
      "bl bl";
    gap: 6px 8px;
    padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
      max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
  }
  .aw-area {
    position: static;
    max-width: 100%;
    min-width: 0;
  }
  .aw-top-left { grid-area: tl; align-self: start; }
  .aw-top-right { grid-area: tr; align-self: start; max-width: 48dvw; }
  .aw-bottom-left { grid-area: bl; align-self: end; }
  .aw-bottom-right { grid-area: br; align-self: end; align-items: flex-end; }
  .aw-ui .aw-area > .aw-panel,
  .aw-ui .aw-area > * { max-width: 100%; }
  .aw-ui .aw-bottom-right > .aw-panel:has(.aw-privacy-card:not([hidden])) { width: 100%; }
  .aw-ui .aw-p-ring-picker .aw-row { flex-wrap: wrap; }
  .aw-ui .aw-p-ring-picker select { min-width: 6.2em; }
  .aw-ui .aw-link { width: min(24em, 100%); }
  .aw-ui .aw-restore {
    top: max(8px, env(safe-area-inset-top));
    right: max(8px, env(safe-area-inset-right));
  }
  .aw-lock-hint {
    top: max(8px, env(safe-area-inset-top));
    max-width: calc(100dvw - 24px);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .aw-ui .aw-hud { width: 100%; }
  .aw-ui .aw-errors { width: 100%; }
}

@media (max-width: 640px) and (max-height: 520px) {
  .aw-ui {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      "tl tr"
      "bl br";
  }
  .aw-top-right { max-width: 100%; }
  .aw-area {
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    pointer-events: auto;
  }
  .aw-area:empty { pointer-events: none; }
  .aw-ui .aw-area > .aw-panel,
  .aw-ui .aw-area > * { flex: 0 0 auto; }
}

@media (pointer: coarse) {
  .aw-ui button, .aw-ui .aw-fly-chips button, .aw-ui select { min-height: 36px; }
  .aw-ui input[type="range"] { min-height: 36px; }
  .aw-ui input[type="range"]::-webkit-slider-thumb { width: 20px; height: 20px; margin-top: -8px; }
  .aw-ui input[type="range"]::-moz-range-thumb { width: 20px; height: 20px; }
}

@media (prefers-reduced-motion: reduce) {
  .aw-toast,
  .aw-lock-hint,
  .aw-chev,
  .aw-ui button,
  .aw-ui select {
    transition: none;
  }
  .aw-ui input[type="range"]::-webkit-slider-thumb {
    transition: none;
  }
  .aw-ui input[type="range"]::-moz-range-thumb {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .aw-panel,
  .aw-ui .aw-restore {
    background: var(--aw-bg-strong);
    backdrop-filter: none;
  }
}

@media (prefers-contrast: more) {
  .aw-ui {
    --aw-bg: rgb(6 8 12 / 0.96);
    --aw-bg-strong: #06080c;
    --aw-surface-hi: transparent;
    --aw-line: rgb(255 255 255 / 0.65);
    --aw-control-line: rgb(255 255 255 / 0.85);
    --aw-control-bg: rgb(255 255 255 / 0.14);
    --aw-control-hover: rgb(255 255 255 / 0.28);
    --aw-text: #ffffff;
    --aw-dim: #e4eaf5;
    --aw-accent: #ffd98a;
  }
  .aw-panel,
  .aw-ui .aw-restore {
    background: var(--aw-bg);
    backdrop-filter: none;
    border-width: 2px;
  }
  .aw-ui.aw-locked .aw-panel { opacity: 1; }
  .aw-ui button,
  .aw-ui select,
  .aw-bar,
  .aw-badge {
    border-width: 1.5px;
  }
  .aw-ui :focus-visible {
    outline-width: 3px;
    outline-offset: 2px;
  }
}

@media (forced-colors: active) {
  .aw-ui {
    --aw-bg: Canvas;
    --aw-bg-strong: Canvas;
    --aw-surface-hi: transparent;
    --aw-line: CanvasText;
    --aw-control-line: ButtonText;
    --aw-control-bg: ButtonFace;
    --aw-control-hover: ButtonFace;
    --aw-text: CanvasText;
    --aw-dim: CanvasText;
    --aw-accent: Highlight;
    --aw-accent-bg: Highlight;
    --aw-good: Highlight;
    --aw-warn: Highlight;
    --aw-bad: Highlight;
  }
  .aw-panel,
  .aw-ui .aw-restore,
  .aw-toast,
  .aw-lock-hint {
    background: Canvas;
    color: CanvasText;
    backdrop-filter: none;
    box-shadow: none;
    border: 1px solid CanvasText;
  }
  .aw-ui button,
  .aw-ui select {
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button[aria-pressed="true"] {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui :focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-bar {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-bar > i {
    background: Highlight;
  }
  .aw-bar > b {
    background: CanvasText;
    opacity: 1;
  }
  .aw-badge,
  .aw-badge[data-status="ok"],
  .aw-badge[data-status="warn"],
  .aw-badge[data-status="over"] {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-ui input[type="range"]::-webkit-slider-runnable-track {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-ui input[type="range"]::-moz-range-track {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .aw-ui input[type="range"]::-webkit-slider-thumb {
    background: Highlight;
    border: 1px solid CanvasText;
    box-shadow: none;
  }
  .aw-ui input[type="range"]::-moz-range-thumb {
    background: Highlight;
    border: 1px solid CanvasText;
    box-shadow: none;
  }
}
`,lS=2500,uS=3500,dS={KeyM:`ring-picker`,KeyR:`ring-picker`,KeyT:`time`,KeyK:`share`},fS=new Set([`textbox`,`searchbox`,`combobox`,`spinbutton`]),pS=new Set,mS=[`top-left`,`top-right`,`bottom-left`,`bottom-right`];function hS(e){if(typeof e!=`string`||e.length===0)return``;let t=``,n=!0;for(let r=0;r<e.length&&t.length<240;r++){let i=e.charCodeAt(r);i===9||i===10||i===13||i===32?n||=(t+=` `,!0):i<32||i>=127&&i<=159||(t+=e.charAt(r),n=!1)}return t.trim()}function gS(e){return!!(e.isComposing||e.keyCode===229)}function _S(e){try{return e.defaultView?.location?.search??``}catch{return``}}function vS(){return Object.values(Object.assign({"./panels/a11y-settings/panel.ts":J,"./panels/artifacts/panel.ts":It,"./panels/atlas/panel.ts":ln,"./panels/audio-captions/panel.ts":Kn,"./panels/building/panel.ts":dr,"./panels/cairns/panel.ts":br,"./panels/caves-hud/panel.ts":Ur,"./panels/chord-arc/panel.ts":hi,"./panels/compass/panel.ts":Mi,"./panels/controls-hint/panel.ts":Xi,"./panels/craft/panel.ts":Ba,"./panels/discovery-toast/panel.ts":Ka,"./panels/echo-stones/panel.ts":Po,"./panels/errors/panel.ts":zo,"./panels/fauna-guide/panel.ts":hs,"./panels/field-journal/panel.ts":Us,"./panels/flag-hub/panel.ts":Ac,"./panels/flight-overdrive/panel.ts":nl,"./panels/gear/panel.ts":kl,"./panels/help/panel.ts":au,"./panels/inventory/panel.ts":Du,"./panels/mobile-menu/panel.ts":Lu,"./panels/mode/panel.ts":$u,"./panels/options/panel.ts":Gd,"./panels/perf-hud/panel.ts":Cf,"./panels/presence/panel.ts":qf,"./panels/reticle/panel.ts":sp,"./panels/ring-picker/panel.ts":Lp,"./panels/script-decoder/panel.ts":wm,"./panels/share/panel.ts":Qm,"./panels/survey-callouts/panel.ts":wg,"./panels/survey-readout/panel.ts":Ng,"./panels/survival/panel.ts":a_,"./panels/telemetry-notice/panel.ts":h_,"./panels/thermals/panel.ts":z_,"./panels/time/panel.ts":U_,"./panels/tool-dock/panel.ts":gv,"./panels/touch-controls/panel.ts":Ev,"./panels/transit-ride/panel.ts":uy,"./panels/universe-chart/panel.ts":zy,"./panels/waypoints/panel.ts":Jy,"./panels/weather-hud/panel.ts":Db,"./panels/world-lab/panel.ts":dx,"./panels/world-markings/panel.ts":Gx})).map(e=>e.default).sort((e,t)=>e.order-t.order||e.id.localeCompare(t.id))}function yS(e){let t=e;if(!t||typeof t!=`object`)return!1;if(t.isContentEditable)return!0;let n=t.tagName;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=t.type;return e!==`range`&&e!==`button`&&e!==`checkbox`&&e!==`radio`}try{if(typeof t.closest==`function`&&t.closest(`[contenteditable=""], [contenteditable="true"]`)!=null)return!0;if(typeof t.getAttribute==`function`){let e=t.getAttribute(`role`)?.trim().toLowerCase();if(e&&fS.has(e))return!0}}catch{}return!1}function bS(e){if(e.shiftKey)return-1;let t=/^Digit([1-9])$/.exec(e.code);return t?Number(t[1])-1:!e.code&&/^[1-9]$/.test(e.key)?Number(e.key)-1:-1}function xS(e,t){if(!e)return!1;for(let n of new URLSearchParams(e).getAll(`flags`))for(let e of n.split(`,`))if(e.trim()===t)return!0;return!1}function SS(e){return e.hidden||e.closest(`[hidden]`)?!1:!e.disabled}function CS(e,t){for(let n of e.querySelectorAll(t))if(SS(n))return n;return null}function wS(e,t,n){let r=n??{},i=e.ownerDocument,a=p.hist(m),o=sS(i.documentElement?.dataset?.[iS]),s={...t.initial,...t.initial.sceneLuminance===void 0&&o!==void 0?{sceneLuminance:o}:{}},c=new Set,l=i.createElement(`div`);l.className=`aw-ui`;let u=i.createElement(`style`);u.textContent=cS,l.append(u);let d=new Map;for(let e of mS){let t=i.createElement(`div`);t.className=`aw-area aw-${e}`,d.set(e,t),l.append(t)}let f=i.createElement(`button`);f.type=`button`,f.className=`aw-restore`,f.setAttribute(`aria-keyshortcuts`,`h`),f.title=`Show overlay (H)`,f.hidden=!0;let h=i.createElement(`span`);h.textContent=`Show UI`;let g=i.createElement(`kbd`);g.setAttribute(`aria-hidden`,`true`),g.textContent=`H`,f.append(h,g),l.append(f);let v=t.showLockHint===!1||new URLSearchParams(_S(i)).get(`benchShot`)===`1`,y=i.createElement(`div`);y.className=`aw-lock-hint`,y.setAttribute(`aria-hidden`,`true`),y.textContent=`Tab for cursor · Hold Alt to peek · Esc to exit`,v&&(y.hidden=!0),l.append(y);let b=i.createElement(`div`);b.className=`aw-toast`,b.setAttribute(`role`,`status`),b.setAttribute(`aria-live`,`polite`),l.append(b),e.append(l);let x=!1,S,C=e=>{if(x)return;let t=hS(e);t&&(b.textContent=t,b.classList.add(`aw-show`),clearTimeout(S),S=setTimeout(()=>{S=void 0,x||b.classList.remove(`aw-show`)},lS))},w,T=-1/0,E=()=>{if(x||w!==void 0)return;let e=performance.now();Number.isFinite(T)&&e<T&&(T=e);let t=Math.min(250,Math.max(0,T+250-e));w=setTimeout(B,t)},D=e=>{if(!(x||!e||typeof e!=`object`||Array.isArray(e))){for(let t of Object.keys(e))t!==`__proto__`&&t!==`constructor`&&t!==`prototype`&&s[t]!==e[t]&&(s[t]=e[t],c.add(t));c.size>0&&E()}},O=()=>{l.dispatchEvent(new Event(_));try{t.releaseGameInput?.()}catch(e){p.error(e,{where:`ui.releaseGameInput`})}},k=new Proxy(t,{get(e,t){return t===`releaseGameInput`?O:Reflect.get(e,t,e)},has(e,t){return t===`releaseGameInput`||Reflect.has(e,t)}}),A=[],j=(r.panels??vS()).filter(e=>t.dev||!e.devOnly);for(let e of j){let t=i.createElement(`section`);t.className=`aw-panel aw-p-${e.id}`,t.dataset.panel=e.id,e.toggled&&(t.hidden=!0),d.get(e.area)?.append(t);let n={panel:e,el:t,inst:{},dirty:!0},r={api:k,state:s,el:t,toast:C,invalidate:()=>{n.dirty=!0,E()},set:D};try{n.inst=e.mount(r)??{}}catch(n){t.remove(),p.error(n,{where:`ui.panel.mount`,panel:e.id});continue}A.push(n)}let M=!1,N=!1,P=!1,F,I=()=>{clearTimeout(F),F=void 0,y.classList.remove(`aw-show`)},L=()=>{if(x)return;let e=!1;try{e=t.isPointerLocked?!!t.isPointerLocked():i.pointerLockElement!=null}catch(t){p.error(t,{where:`ui.syncLock`}),e=i.pointerLockElement!=null}let n=e&&!P;if(P=e,l.classList.toggle(`aw-locked`,P),n){let e=i.activeElement;e instanceof HTMLElement&&l.contains(e)&&e.blur()}!P||N||v?I():n&&(y.classList.add(`aw-show`),clearTimeout(F),F=setTimeout(I,uS))},R=``,z=()=>{let e=oS(s.sceneLuminance);e!==R&&(R=e,l.style.setProperty(`--aw-bg-alpha`,e))};function B(){if(clearTimeout(w),w=void 0,x||(T=performance.now(),z(),c.delete(`sceneLuminance`),N))return;let e=T,t=c.size>0;for(let e of A){if(!(e.dirty||t)||e.el.hidden)continue;let n=e.dirty;e.dirty=!1;try{e.inst.render?.(n?pS:c)}catch(t){p.error(t,{where:`ui.panel.render`,panel:e.panel.id})}}c.clear(),a.add(Math.max(0,performance.now()-e))}let V=(e,t)=>{if(!x){M=e;for(let t of A)if(t.panel.toggled){t.el.hidden=!e;try{t.inst.setVisible?.(e&&!N)}catch(e){p.error(e,{where:`ui.panel.setVisible`,panel:t.panel.id})}e&&(t.dirty=!0)}t&&e&&!N&&E()}},H=(e=!M)=>V(e,!0),U=(e=!N)=>{if(x||e===N)return;let t=i.activeElement===f;N=e,l.classList.toggle(`aw-clean`,N);for(let e of d.values())e.hidden=N;f.hidden=!N,y.hidden=N||v,N&&I();for(let e of A){if(e.panel.toggled)try{e.inst.setVisible?.(!N&&M)}catch(t){p.error(t,{where:`ui.panel.setVisible`,panel:e.panel.id})}!N&&!e.el.hidden&&(e.dirty=!0)}N||(E(),t&&CS(l,`.aw-area button, .aw-area select, .aw-area input`)?.focus())};f.addEventListener(`click`,()=>U(!1));let W=e=>{if(x)return!1;let n=A.find(t=>t.panel.id===e&&!t.el.hidden);if(!n)return!1;N&&U(!1);try{t.exitPointerLock?t.exitPointerLock():i.pointerLockElement!=null&&typeof i.exitPointerLock==`function`&&i.exitPointerLock()}catch{}return n.el.querySelector(`button.aw-collapse[aria-expanded="false"]`)?.click(),(CS(n.el,`.aw-body select, .aw-body button, .aw-body input`)??CS(n.el,`button, select, input`))?.focus(),!0},G=(e=!1)=>{if(typeof i.querySelector!=`function`)return!1;try{let t=e?`dialog[open]:not(.aw-sheet)`:`dialog[open]`,n=e?`[role="dialog"][aria-modal="true"]:not([hidden]):not(.aw-sheet)`:`[role="dialog"][aria-modal="true"]:not([hidden])`;return i.querySelector(t)!=null||i.querySelector(n)!=null}catch{return!1}},ee=()=>N||l.classList.contains(`aw-clean`)||!!i.documentElement?.classList?.contains?.(`aw-clean`)||!!i.body?.classList?.contains?.(`aw-clean`),K=e=>e.stopPropagation(),q=e=>{if(gS(e))e.stopPropagation();else{if(e.code===`Escape`&&!e.defaultPrevented){let t=i.activeElement;t instanceof HTMLElement&&l.contains(t)&&!t.closest(`dialog[open]`)&&!G()&&(t.blur(),e.preventDefault())}else(e.code===`Backquote`||e.code===`KeyH`||e.code===`KeyG`||Object.hasOwn(dS,e.code)||bS(e)>=0)&&J(e);e.stopPropagation()}};l.addEventListener(`keydown`,q);for(let e of[`pointerdown`,`mousedown`,`wheel`,`contextmenu`])l.addEventListener(e,K);let te=()=>(s.address?.flags?.includes(`shader-debug`)??!1)||xS(_S(i),`shader-debug`),J=e=>{if(!(x||gS(e)||e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.altKey)&&!(yS(e.target)||yS(i.activeElement))){if(e.code===`Backquote`){if(e.shiftKey||G())return;H()}else if(e.code===`KeyH`){if(e.shiftKey||G())return;U()}else if(e.shiftKey&&e.code===`KeyT`)!G(!0)&&W(`time`)&&e.preventDefault();else if(!e.shiftKey){let n=Object.hasOwn(dS,e.code)?dS[e.code]:void 0;if(n&&!G(!0)&&W(n)){e.preventDefault();return}if(e.code===`KeyG`&&t.setCraftTier){if(ee()||G())return;let n=s.craft??Oa(`none`,!1),r=ja(n.tier);try{t.setCraftTier(r)}catch(e){p.error(e,{where:`ui.setCraftTier`});return}D({craft:Oa(r,n.reducedMotion)}),C(`Craft: ${ka(r)}`),e.preventDefault();return}let r=bS(e);if(r>=0){if(ee()||G()||te())return;let n=Op(t.presets)[r];if(n&&t.switchPreset){try{t.switchPreset(n.id,{preserveView:!0})}catch(e){p.error(e,{where:`ui.switchPreset`});return}e.preventDefault()}}}}},Y=e=>{if(x)return;let t=e.detail;t===void 0?D({sceneLuminance:void 0}):typeof t==`number`&&Number.isFinite(t)&&D({sceneLuminance:t})};return i.addEventListener(`keydown`,J),i.addEventListener(`pointerlockchange`,L),i.addEventListener(rS,Y),L(),t.dev&&V(!0,!1),B(),{update:D,sink:{name:`ui`,write(e){if(!x)for(let t of A)try{t.inst.records?.(e)}catch(e){p.error(e,{where:`ui.panel.records`,panel:t.panel.id})}}},toggleHud:H,toggleCleanView:U,flush:B,destroy(){if(!x){x=!0,clearTimeout(w),w=void 0,clearTimeout(S),S=void 0,clearTimeout(F),F=void 0,i.removeEventListener(`keydown`,J),i.removeEventListener(`pointerlockchange`,L),i.removeEventListener(rS,Y),l.removeEventListener(`keydown`,q);for(let e of[`pointerdown`,`mousedown`,`wheel`,`contextmenu`])l.removeEventListener(e,K);for(let e of A)try{e.inst.destroy?.()}catch(t){p.error(t,{where:`ui.panel.destroy`,panel:e.panel.id})}l.remove()}}}}var TS=e({A11Y_CAPTION_SCALE_MAX:()=>M,A11Y_CAPTION_SCALE_MIN:()=>j,A11Y_ONE_HANDED_PRESETS:()=>F,A11Y_SCALE_PRESETS:()=>N,A11Y_SETTINGS_CHANGE_EVENT:()=>O,A11Y_SETTINGS_EVENT:()=>E,A11Y_SETTINGS_FLAG:()=>w,A11Y_SETTINGS_READY_EVENT:()=>D,A11Y_SETTINGS_STORAGE_KEY:()=>T,A11Y_SURVEY_AIM_ASSIST_OPTIONS:()=>P,A11Y_UI_SCALE_MAX:()=>2,A11Y_UI_SCALE_MIN:()=>k,A11Y_UI_SCALE_STEP:()=>A,AUDIO_CAPTIONS_STORAGE_KEY:()=>Cn,AUDIO_MUTE_CHANGE_EVENT:()=>Tn,AUDIO_MUTE_STORAGE_KEY:()=>wn,AUDIO_SOUNDSCAPE_ACTIVE_ATTR:()=>Dn,AUDIO_SOUNDSCAPE_CUE_EVENT:()=>Sn,AUDIO_SOUNDSCAPE_STATE_EVENT:()=>En,BAROMETER_MAX_HPA:()=>lb,BAROMETER_MIN_HPA:()=>950,BUILDING_ACTION_EVENT:()=>tr,BUILDING_FLAG:()=>Qn,BUILDING_GRID_M:()=>2,BUILDING_HUD_EVENT:()=>$n,BUILDING_MAX_PARTS:()=>512,BUILDING_PART_KINDS:()=>rr,BUILDING_PART_META:()=>ir,BUILDING_READY_EVENT:()=>er,BUILDING_STEP_H_M:()=>nr,CAVES_HUD_ACTION_EVENT:()=>Ar,CAVES_HUD_EVENT:()=>Or,CAVES_HUD_READY_EVENT:()=>kr,CHORD_DRIVE_ACTION_EVENT:()=>Xr,CHORD_DRIVE_EVENT:()=>Jr,CHORD_DRIVE_READY_EVENT:()=>Yr,CHORD_PHASE_LABELS:()=>$r,DEFAULT_A11Y_PREFERENCES:()=>z,DEFAULT_OPTIONS_SETTINGS:()=>wd,DEFAULT_UI_ECHO_CADENCE:()=>lo,DEFAULT_UI_ECHO_TIMBRE:()=>co,ECHO_STONES_ACTION_EVENT:()=>no,ECHO_STONES_DATASET_KEY:()=>io,ECHO_STONES_EVENT:()=>to,ECHO_STONES_READY_EVENT:()=>ro,FAUNA_ACTIVITY_CYCLES:()=>es,FAUNA_BEHAVIORS:()=>ts,FAUNA_BODY_PLANS:()=>Qo,FAUNA_DIETS:()=>$o,FAUNA_GUIDE_ACTION_EVENT:()=>Xo,FAUNA_GUIDE_EVENT:()=>Yo,FAUNA_GUIDE_FLAG:()=>Jo,FAUNA_GUIDE_READY_EVENT:()=>Zo,FIELD_JOURNAL_ACTION_EVENT:()=>Es,FIELD_JOURNAL_EVENT:()=>ws,FIELD_JOURNAL_READY_EVENT:()=>Ts,FLAG_HUB_APPLY_EVENT:()=>nc,FLAG_HUB_CATALOG:()=>ac,FLAG_HUB_EVENT:()=>tc,FLAG_HUB_FLAG:()=>ec,FLAG_HUB_MILESTONES:()=>ic,FLAG_HUB_PRESETS:()=>oc,FLAG_HUB_READY_EVENT:()=>rc,FLAG_HUB_WORKBENCHES:()=>cc,FLIGHT_OVERDRIVE_CSS:()=>rl,FLIGHT_OVERDRIVE_EVENT:()=>zc,FLIGHT_OVERDRIVE_MAX_COMBO:()=>8,FLIGHT_OVERDRIVE_READY_EVENT:()=>Bc,FLOODED_CHAMBER_THRESHOLD_M:()=>jr,GEAR_ACTIONS:()=>fl,GEAR_ACTION_EVENT:()=>dl,GEAR_FLAG:()=>cl,GEAR_HUD_EVENT:()=>ll,GEAR_READY_EVENT:()=>ul,HELP_CONTROL_SECTIONS:()=>Yl,HELP_CSS:()=>ou,HELP_OPEN_EVENT:()=>zl,HELP_PANEL_ID:()=>Ll,HELP_STYLE_ID:()=>Rl,INVENTORY_ACTION_EVENT:()=>mu,INVENTORY_FLAG:()=>du,INVENTORY_HUD_EVENT:()=>fu,INVENTORY_READY_EVENT:()=>pu,MAX_CHORD_PREVIEW_POINTS:()=>32,MAX_DEPLOYED_BEACONS:()=>16,MAX_LIGHT_RELAYS:()=>32,MAX_PRESENCE_MARKERS:()=>24,MAX_SURVEY_CALLOUTS:()=>3,MAX_VISIBLE_ARTIFACT_MARKERS:()=>12,MAX_VISIBLE_CAIRN_MARKERS:()=>12,MAX_VISIBLE_ECHO_MARKERS:()=>8,NO_ACTIVE_DOC:()=>Bl,ONEILL_CYLINDER_FLAG:()=>Mb,OPTIONS_AUDIO_GLOBAL_KEY:()=>bd,OPTIONS_CHANGE_EVENT:()=>yd,OPTIONS_CSS:()=>Kd,OPTIONS_LOOK_SENSITIVITY_MAX:()=>2,OPTIONS_LOOK_SENSITIVITY_MIN:()=>Sd,OPTIONS_NO_ACTIVE_DOC:()=>xd,OPTIONS_OPEN_EVENT:()=>vd,OPTIONS_PANEL_ID:()=>hd,OPTIONS_QUICK_LAUNCHERS:()=>Td,OPTIONS_STORAGE_KEY:()=>_d,OPTIONS_STYLE_ID:()=>gd,OPTIONS_UI_SCALE_CHOICES:()=>Cd,PHYSICAL_ARTIFACTS_ACTION_EVENT:()=>lt,PHYSICAL_ARTIFACTS_EVENT:()=>ct,PHYSICAL_ARTIFACTS_READY_EVENT:()=>ut,RING_THERMALS_EVENT:()=>E_,RING_THERMALS_READY_EVENT:()=>D_,SCENE_LUMINANCE_DATASET_KEY:()=>iS,SCENE_LUMINANCE_EVENT:()=>rS,SCRIM_ALPHA_DEFAULT:()=>tS,SCRIM_ALPHA_MAX:()=>nS,SCRIM_ALPHA_MIN:()=>eS,SCRIPT_DECODER_ACTION_EVENT:()=>am,SCRIPT_DECODER_EVENT:()=>rm,SCRIPT_DECODER_READY_EVENT:()=>im,SIGNAL_CAIRNS_ACTION_EVENT:()=>Ae,SIGNAL_CAIRNS_EVENT:()=>ke,SIGNAL_CAIRNS_READY_EVENT:()=>je,SIM_SURVIVAL_FLAG:()=>qg,SKY_ARCH_BEACONS_ACTION_EVENT:()=>Vf,SKY_ARCH_BEACONS_EVENT:()=>Bf,STORM_WARNING_DIST_M:()=>ub,STORM_WATCH_DIST_M:()=>db,SUIT_GEAR_TIERS:()=>ml,SURVEY_CALLOUTS_DATASET_KEY:()=>gg,SURVEY_CALLOUTS_EVENT:()=>mg,SURVEY_CALLOUTS_FLAG:()=>pg,SURVEY_CALLOUTS_READY_EVENT:()=>hg,SURVEY_LENS_IDS:()=>pl,SURVIVAL_ACTION_EVENT:()=>Xg,SURVIVAL_HUD_EVENT:()=>Jg,SURVIVAL_READY_EVENT:()=>Yg,SYSTEM_SPACE_FLAG:()=>Sy,TOOL_DOCK_ACTION_EVENT:()=>ov,TOOL_DOCK_CATEGORIES:()=>cv,TOOL_DOCK_CSS:()=>yv,TOOL_DOCK_EVENT:()=>av,TOOL_DOCK_FLAG:()=>iv,TOOL_DOCK_PANEL_ID:()=>_v,TOOL_DOCK_READY_EVENT:()=>sv,TOOL_DOCK_STYLE_ID:()=>vv,TRANSIT_RIDE_ACTION_EVENT:()=>Rv,TRANSIT_RIDE_EVENT:()=>Iv,TRANSIT_RIDE_READY_EVENT:()=>Lv,TRANSIT_UI_FLAG:()=>Fv,UI_BUILDER_STYLE_FAMILIES:()=>sm,UI_BUILDER_STYLE_LABELS:()=>lm,UI_ECHO_CADENCES:()=>so,UI_ECHO_TIMBRES:()=>oo,UI_GEAR_LENSES:()=>hl,UI_GEAR_SUITS:()=>gl,UI_INVENTORY_KINDS:()=>hu,UI_INVENTORY_KIND_LABELS:()=>gu,UI_JOURNAL_GLYPHS:()=>Ms,UI_JOURNAL_GLYPH_LABELS:()=>ks,UI_JOURNAL_KIND_LABELS:()=>Ds,UI_JOURNAL_LOG_KINDS:()=>As,UI_JOURNAL_TAGS:()=>js,UI_JOURNAL_TAG_LABELS:()=>Os,UI_LORE_CONCEPT_IDS:()=>om,UI_LORE_CONCEPT_LABELS:()=>cm,UI_MARKING_DEFAULT_RADIUS_M:()=>Tx,UI_MARKING_MAX_RADIUS_M:()=>wx,UI_MARKING_MIN_RADIUS_M:()=>Cx,UI_MARKING_PIGMENTS:()=>Ax,UI_MARKING_PIGMENT_IDS:()=>Ox,UI_MARKING_ROLL_PRESETS:()=>Ex,UI_MARKING_STAMPS:()=>kx,UI_MARKING_STAMP_IDS:()=>Dx,UI_SURVIVAL_ALERT_LABELS:()=>Zg,UI_TRANSIT_PHASE_LABELS:()=>Wv,UI_TRANSIT_SEGMENT_STATES:()=>Vv,UI_TRANSIT_SEGMENT_STATE_LABELS:()=>Uv,UI_TRANSIT_STATION_KINDS:()=>Bv,UI_TRANSIT_STATION_KIND_LABELS:()=>Hv,UI_UNIVERSE_MODE_LABELS:()=>Ey,UI_UPDATE_MS:()=>250,UI_VISIBLE_LIGHT_RELAYS:()=>4,UNIVERSE_CHART_ACTION_EVENT:()=>Ty,UNIVERSE_CHART_EVENT:()=>Cy,UNIVERSE_CHART_READY_EVENT:()=>wy,VARIOMETER_FULL_SCALE_MPS:()=>16,WCAG_MAX_SHADOW_FLICKER_HZ:()=>zv,WEATHER_PRECIP_HUD_ACTION_EVENT:()=>sb,WEATHER_PRECIP_HUD_EVENT:()=>ab,WEATHER_PRECIP_HUD_READY_EVENT:()=>ob,WEIGHTLESS_CHORD_G_THRESHOLD:()=>Zr,WORLD_LAB_APPLY_EVENT:()=>Fb,WORLD_LAB_BAND_OPTIONS:()=>Rb,WORLD_LAB_CSS:()=>mx,WORLD_LAB_DEFAULT_GENERATORS:()=>zb,WORLD_LAB_EVENT:()=>Pb,WORLD_LAB_FLAG:()=>jb,WORLD_LAB_LIVING_EXPLORE_FLAG:()=>Nb,WORLD_LAB_PANEL_ID:()=>fx,WORLD_LAB_PRESETS:()=>Lb,WORLD_LAB_READY_EVENT:()=>Ib,WORLD_LAB_SHOWCASE_CARDS:()=>Vb,WORLD_LAB_SHOWCASE_CATEGORIES:()=>Bb,WORLD_LAB_STYLE_ID:()=>px,WORLD_MARKINGS_ACTION_EVENT:()=>Sx,WORLD_MARKINGS_EVENT:()=>xx,applyA11yPreferencesToHost:()=>te,applyOptionsAudioToDirector:()=>Ld,applyOptionsToRuntime:()=>Rd,applyPresetToFlags:()=>xc,buildChordArcSvgPath:()=>mi,buildOptionsFlagPath:()=>zd,buildShowcaseCardUrl:()=>Ub,buildSurveyCalloutPin:()=>og,buildWorldLabUrl:()=>ex,clampA11yScale:()=>H,clampCaptionScale:()=>U,clampGain:()=>W,clampLookSensitivity:()=>Md,clampShadowFlickerHz:()=>$v,clampUiMarkingRadiusM:()=>Lx,computeCylinderPhysicsReadout:()=>nx,deriveCaveHazard:()=>zr,deriveStormSeverity:()=>xb,discoverPanels:()=>vS,filterToolDockItems:()=>hv,filterWorldLabShowcaseCards:()=>Hb,formatAloftSubline:()=>R_,formatCapacitorStatus:()=>Qc,formatCaveDepthReadout:()=>Br,formatChamberSummary:()=>Hr,formatChordAltitude:()=>ui,formatChordBearing:()=>fi,formatChordDistance:()=>li,formatChordEta:()=>di,formatChordReadinessLine:()=>pi,formatComboEventLabel:()=>el,formatCylinderPhysicsReadout:()=>cx,formatDistanceLy:()=>Iy,formatFaunaGuidePillLabel:()=>ps,formatFlagsQuery:()=>vc,formatForecastBanner:()=>Eb,formatGearPillLabel:()=>Ol,formatJournalDistance:()=>Ls,formatLiftReadout:()=>I_,formatLoadBadge:()=>Su,formatMachBadge:()=>Yc,formatManeuverStatus:()=>$c,formatPressureReadout:()=>Cb,formatScoreNumber:()=>tl,formatScrimAlpha:()=>oS,formatScriptBearing:()=>Cm,formatScriptHistoryAge:()=>Sm,formatShaftDistance:()=>Vr,formatSpeedLine:()=>Xc,formatStarRangeAu:()=>Fy,formatStormProximity:()=>Tb,formatSurvivalAlertLabel:()=>n_,formatSurvivalStatBadge:()=>t_,formatThermalSourceLabel:()=>L_,formatThermalStatus:()=>Zc,formatTransitDistanceKm:()=>ty,formatTransitDurationS:()=>ny,formatUiMarkingSummary:()=>zx,formatWeightKg:()=>xu,formatWindReadout:()=>wb,isHelpCleanViewActive:()=>tu,isLightRelayRepaired:()=>El,isValidUiMarkingPigmentId:()=>Px,isValidUiMarkingStampId:()=>Nx,isWeightlessChord:()=>ci,loadA11yPreferences:()=>K,loadOptionsSettings:()=>Pd,matchingPresetId:()=>Sc,mergeEntriesWithAvailable:()=>Tc,mountA11ySettingsPanel:()=>ae,mountBuildingPanel:()=>vr,mountChordArcPanel:()=>Si,mountFaunaGuidePanel:()=>Ss,mountFlagHubPanel:()=>Lc,mountGearPanel:()=>Fl,mountInventoryPanel:()=>Fu,mountScriptDecoderPanel:()=>Mm,mountSurvivalPanel:()=>p_,mountTransitRidePanel:()=>_y,mountUi:()=>wS,mountUniverseChartPanel:()=>Ky,nextUnrepairedRelayIndex:()=>Dl,normalizeA11yPreferences:()=>G,normalizeA11ySettingsDetail:()=>ee,normalizeBuildingHudDetail:()=>ur,normalizeBuildingYawDeg:()=>or,normalizeCavesHudDetail:()=>Rr,normalizeChordDriveDetail:()=>si,normalizeFaunaGuideDetail:()=>fs,normalizeFlagHubDetail:()=>kc,normalizeFlagList:()=>gc,normalizeFlagToken:()=>hc,normalizeFlightOverdriveDetail:()=>Jc,normalizeGearHudDetail:()=>Tl,normalizeInventoryHudDetail:()=>Eu,normalizeOptionsSettings:()=>Nd,normalizeScriptDecoderDetail:()=>xm,normalizeSurvivalHudDetail:()=>i_,normalizeThermalDetail:()=>F_,normalizeToolDockDetail:()=>mv,normalizeTransitRideDetail:()=>oy,normalizeUiMarkingRollDeg:()=>Rx,normalizeUniverseChartDetail:()=>Ry,normalizeWeatherHudDetail:()=>bb,normalizeWorldLabDetail:()=>ux,parseDatasetLuminance:()=>sS,parseFlagsQuery:()=>_c,parseHealthBuildResponse:()=>eu,parseWorldLabSelectionFromHref:()=>$b,presetById:()=>Zb,pressureFraction:()=>Sb,readStoredAudioMuted:()=>On,renderTransitRouteSvg:()=>ly,renderUniverseChartSvg:()=>xy,resolveHelpBuildMetadata:()=>$l,resolveSurveyCalloutPos:()=>ag,sanitizeBuilderGlyph:()=>bm,sanitizeGeneratorId:()=>Qb,sanitizeWorkbenchHref:()=>pc,saveA11yPreferences:()=>q,saveOptionsSettings:()=>Fd,scrimAlphaForLuminance:()=>aS,shouldCloseHelpOnEscape:()=>iu,shouldCloseOptionsOnEscape:()=>Wd,shouldHandleHelpHotkey:()=>ru,shouldHandleOptionsHotkey:()=>Ud,summarizeScatterStatus:()=>ms,surveyAimAssistDeg:()=>R,toA11yPreferences:()=>Id,toggleFlagInList:()=>bc,uiMarkingPigmentMeta:()=>Ix,uiMarkingStampMeta:()=>Fx,writeStoredAudioMuted:()=>kn});export{ec as $,$v as A,ut as At,hg as B,K as Bt,bb as C,$n as Ct,Rv as D,dt as Dt,wy as E,Sn as Et,D_ as F,O as Ft,im as G,ag as H,F_ as I,E as It,zc as J,Vf as K,_g as L,D as Lt,av as M,Ae as Mt,sv as N,ke as Nt,Iv as O,lt as Ot,E_ as P,je as Pt,tc as Q,gg as R,T as Rt,Cb as S,tr as St,Cy as T,or as Tt,am as U,og as V,G as Vt,rm as W,nc as X,Bc as Y,ac as Z,db as _,Ar as _t,Px as a,Ts as at,ob as b,jr as bt,Ix as c,Zo as ct,zb as d,to as dt,oc as et,Pb as f,ro as ft,ub as g,Yr as gt,cb as h,Jr as ht,Lx as i,ws as it,ov as j,Me as jt,Lv as k,ct as kt,Fx as l,no as lt,$b as m,Xr as mt,Sx as n,kc as nt,Nx as o,Xo as ot,Ib as p,ao as pt,Bf as q,xx as r,Es as rt,Rx as s,Yo as st,TS as t,rc as tt,Fb as u,io as ut,sb as v,Or as vt,Ty as w,er as wt,xb as x,Rr as xt,ab as y,kr as yt,mg as z,z as zt};