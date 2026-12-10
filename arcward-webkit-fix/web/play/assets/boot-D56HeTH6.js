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
import{H as e,W as t,un as n,zn as r}from"./frame-yield-Ci6ZZjFz.js";import{t as i}from"./url-BfmQ5nRU.js";import{_ as a,c as o,d as s,f as c,g as l,i as u,m as d,n as f,o as p,p as m,r as h,s as g,t as _,u as v}from"./compose-CLTiRb73.js";var y={"ring-v1":{biomeLabel:`Temperate Ringworld`,recommendedTheme:`all-living`},"oneill-habitat-v1":{biomeLabel:`O'Neill Cylinder`,recommendedTheme:`oneill-solar-optics`},"oneill-banded-v1":{biomeLabel:`O'Neill Banded 3L+3W`,recommendedTheme:`oneill-solar-optics`},"archipelago-v1":{biomeLabel:`Island Archipelago`,recommendedTheme:`ocean-coastal-life`},"canyon-rift-v1":{biomeLabel:`Rift Canyonlands`,recommendedTheme:`alpine-glacial-volcanic`},"alpine-fjord-v1":{biomeLabel:`Alpine Fjords`,recommendedTheme:`alpine-glacial-volcanic`},"terraced-garden-v1":{biomeLabel:`Terraced Gardens`,recommendedTheme:`coral-lagoon-woodland`},"volcanic-caldera-v1":{biomeLabel:`Volcanic Calderas`,recommendedTheme:`alpine-glacial-volcanic`},"coral-atoll-v1":{biomeLabel:`Coral Atolls`,recommendedTheme:`coral-lagoon-woodland`},"desert-dunes-v1":{biomeLabel:`Erg Dune Seas`,recommendedTheme:`alpine-glacial-volcanic`},"glacial-icecap-v1":{biomeLabel:`Glacial Icecap`,recommendedTheme:`alpine-glacial-volcanic`},"karst-towers-v1":{biomeLabel:`Karst Towers`,recommendedTheme:`coral-lagoon-woodland`},"braided-delta-v1":{biomeLabel:`Braided Deltas`,recommendedTheme:`coral-lagoon-woodland`},"fist-of-god-v1":{biomeLabel:`Fist-of-God Massif`,recommendedTheme:`orbital-rim-megastructures`},"mesa-buttes-v1":{biomeLabel:`Mesa & Buttes`,recommendedTheme:`alpine-glacial-volcanic`},"basalt-columns-v1":{biomeLabel:`Basalt Columns`,recommendedTheme:`ocean-coastal-life`},"salt-flats-v1":{biomeLabel:`Salar Salt Flats`,recommendedTheme:`alpine-glacial-volcanic`},"cloud-forest-v1":{biomeLabel:`Tepui Cloud Forest`,recommendedTheme:`coral-lagoon-woodland`},"badlands-hoodoos-v1":{biomeLabel:`Painted Badlands`,recommendedTheme:`alpine-glacial-volcanic`},"glacial-lagoons-v1":{biomeLabel:`Proglacial Lagoons`,recommendedTheme:`ocean-coastal-life`},"sea-stacks-v1":{biomeLabel:`Sea-Stack Coast`,recommendedTheme:`ocean-coastal-life`},"limestone-cenotes-v1":{biomeLabel:`Limestone Cenotes`,recommendedTheme:`coral-lagoon-woodland`},"mangrove-deltas-v1":{biomeLabel:`Tidal Mangrove Deltas`,recommendedTheme:`coral-lagoon-woodland`},"obsidian-steppes-v1":{biomeLabel:`Obsidian Steppes`,recommendedTheme:`alpine-glacial-volcanic`},"bioluminescent-fjords-v1":{biomeLabel:`Bioluminescent Fjords`,recommendedTheme:`aurora-night-sky`},"redwood-calderas-v1":{biomeLabel:`Redwood Mist Calderas`,recommendedTheme:`coral-lagoon-woodland`}};function b(e){return e.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.toLowerCase()===`oneill`?`O'Neill`:`${e[0]?.toUpperCase()??``}${e.slice(1)}`).join(` `)}function x(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;if(typeof e.bands==`number`&&Number.isFinite(e.bands)){let t=Math.floor(e.bands);if(t<2)return 0;let n=t%2==0?Math.floor(t/2):t;return Math.max(1,Math.min(8,n))}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function S(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0,n=x(t),r=n>0,i=(typeof t?.generator==`string`?t.generator.trim():``)||(t?.ends===`caps`?r?`oneill-banded-v1`:`oneill-habitat-v1`:`ring-v1`),a=i.toLowerCase(),o=Object.hasOwn(y,a)?y[a]:null,s=o?.biomeLabel??(b(i)||`Ring Habitat`),c=o?.recommendedTheme??(r?`oneill-solar-optics`:`all-living`),l=r?`${n}L+${n}W`:t?.ends===`caps`?`Full-Hull`:`Open Ring`;return{generatorId:o?a:i,biomeLabel:s,isOptionB:r,optionBPairs:n,recommendedTheme:c,summaryLabel:`${s} · ${l}`}}var C=`arcward:living-explore`,w=`aw-living-explore-style`,T=`aw-explore-modes-drawer`,E=`aw-explore-modes`,D=new WeakMap,O=`
.${E} {
  position: fixed;
  top: 60px;
  right: 12px;
  z-index: 41;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  box-sizing: border-box;
  max-width: calc(100dvw - 24px);
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  color: #edf6ff;
  pointer-events: auto;
}
/* Yield cleanly below the live bare-/ .aw-top-right stack (Share, Help, Options, Tool Dock) + co-mounted overlays. */
:where(body:has(.aw-p-help:not([hidden]))) .${E},
:where(body:has(.aw-p-options:not([hidden]))) .${E},
:where(body:has(.aw-p-tool-dock:not([hidden]))) .${E} {
  top: 108px;
}
:where(body:has(.aw-ac-host:not([hidden]))) .${E},
:where(body:has(.aw-postcard-host:not([hidden]))) .${E} {
  top: 148px;
}
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-options:not([hidden]))) .${E},
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-tool-dock:not([hidden]))) .${E},
:where(body:has(.aw-p-options:not([hidden])):has(.aw-p-tool-dock:not([hidden]))) .${E} {
  top: 156px;
}
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-options:not([hidden])):has(.aw-p-tool-dock:not([hidden]))) .${E} {
  top: 204px;
}
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-options:not([hidden])):has(.aw-p-tool-dock:not([hidden])):has(.aw-ac-host:not([hidden]))) .${E},
:where(body:has(.aw-p-help:not([hidden])):has(.aw-p-options:not([hidden])):has(.aw-p-tool-dock:not([hidden])):has(.aw-postcard-host:not([hidden]))) .${E} {
  top: 248px;
}
.${E}__trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.38);
  background: rgba(12, 18, 26, 0.88);
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
}
.${E}__trigger:hover,
.${E}__trigger:focus-visible {
  background: rgba(24, 38, 54, 0.96);
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
.${E}__drawer {
  box-sizing: border-box;
  width: min(312px, calc(100dvw - 24px));
  max-width: calc(100dvw - 24px);
  max-height: min(72dvh, calc(100dvh - 160px));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid rgba(180, 224, 255, 0.32);
  background: rgba(10, 16, 24, 0.94);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.46);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
@media (max-width: 600px) {
  .${E} {
    top: 64px;
    right: 12px;
    left: 12px;
    max-width: calc(100dvw - 24px);
  }
  .${E}__drawer {
    width: 100%;
    max-width: calc(100dvw - 24px);
    max-height: calc(100dvh - 180px);
  }
}
body:has(.aw-toast.aw-show) .${E}__drawer {
  max-height: min(64dvh, calc(100dvh - 220px));
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])) .${E}__drawer {
  max-height: min(62dvh, calc(100dvh - 240px));
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show) .${E}__drawer {
  max-height: min(56dvh, calc(100dvh - 280px));
}
.${E}__drawer[hidden] {
  display: none;
}
.${E}__header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.${E}__copy-btn {
  appearance: none;
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #f8fafc;
  font: inherit;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.${E}__copy-btn:hover,
.${E}__copy-btn:focus-visible {
  background: #0369a1;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.${E}__copy-status {
  font-size: 10px;
  color: #bae6fd;
  padding: 0 2px;
  min-height: 14px;
}
.${E}__copy-status:empty {
  display: none;
}
.${E}__theme-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px 0;
}
.${E}__theme-bar[hidden] {
  display: none;
}
.${E}__theme-pill {
  appearance: none;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(123, 224, 195, 0.42);
  background: #132a36;
  color: #e6f7f2;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}
.${E}__theme-pill:hover,
.${E}__theme-pill:focus-visible {
  background: #1d4052;
  border-color: #7be0c3;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.${E}__meta {
  font-size: 11px;
  color: #c4dcf2;
  padding: 0 2px;
}
.${E}__filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px 0;
}
.${E}__filter-pill {
  appearance: none;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.3);
  background: #162435;
  color: #d8e6f5;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}
.${E}__filter-pill:hover,
.${E}__filter-pill:focus-visible {
  background: #223750;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.${E}__filter-pill[aria-pressed="true"] {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
  font-weight: 700;
}
.${E}__filter-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  color: #c4dcf2;
  padding: 0 2px;
}
.${E}__group-toggle {
  appearance: none;
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.36);
  background: #18283c;
  color: #edf6ff;
  font: inherit;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.${E}__group-toggle:hover,
.${E}__group-toggle:focus-visible {
  background: #253d59;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.${E}__group-toggle[hidden] {
  display: none;
}
.${E}__section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.${E}__section[hidden] {
  display: none;
}
.${E}__item[hidden] {
  display: none;
}
.${E}__section-title {
  margin: 2px 2px 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #9fd0ff;
}
.${E}__item {
  appearance: none;
  text-align: left;
  width: 100%;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.22);
  background: rgba(24, 36, 52, 0.72);
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.${E}__item:hover,
.${E}__item:focus-visible {
  background: rgba(38, 60, 86, 0.92);
  border-color: #8cd2ff;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.${E}__item--preset {
  border-color: rgba(123, 224, 195, 0.34);
  background: rgba(18, 36, 46, 0.84);
}
.${E}__item--footer {
  margin-top: 2px;
  border-style: dashed;
  background: rgba(18, 26, 36, 0.82);
}
.${E}__item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}
.${E}__item-title {
  font-weight: 600;
  color: #edf6ff;
}
.${E}__item-desc {
  font-size: 11px;
  color: #c4dcf2;
}
.${E}__badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #1c2a3a;
  color: #d8e6f5;
}
.${E}__badge--on {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
}
html.aw-clean .${E},
body.aw-clean .${E},
.aw-ui.aw-clean .${E},
body:has(.aw-ui.aw-clean) .${E},
.aw-clean .${E} {
  display: none;
}
@media (forced-colors: active) {
  .${E}__drawer {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .${E}__meta,
  .${E}__section-title,
  .${E}__copy-status,
  .${E}__filter-meta {
    color: inherit;
  }
  .${E}__trigger,
  .${E}__item,
  .${E}__item--preset,
  .${E}__item--footer,
  .${E}__badge,
  .${E}__filter-pill,
  .${E}__group-toggle,
  .${E}__copy-btn,
  .${E}__theme-pill {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .${E}__trigger:hover:not(:disabled),
  .${E}__trigger:focus-visible,
  .${E}__item:hover:not(:disabled),
  .${E}__item:focus-visible,
  .${E}__filter-pill:hover:not(:disabled),
  .${E}__filter-pill:focus-visible,
  .${E}__group-toggle:hover:not(:disabled),
  .${E}__group-toggle:focus-visible,
  .${E}__copy-btn:hover:not(:disabled),
  .${E}__copy-btn:focus-visible,
  .${E}__theme-pill:hover:not(:disabled),
  .${E}__theme-pill:focus-visible {
    background: ButtonFace;
    color: ButtonText;
    border-color: Highlight;
    outline: 2px solid Highlight;
  }
  .${E}__trigger:disabled,
  .${E}__item:disabled,
  .${E}__filter-pill:disabled,
  .${E}__group-toggle:disabled,
  .${E}__copy-btn:disabled,
  .${E}__theme-pill:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .${E}__item-title,
  .${E}__item-desc {
    color: inherit;
  }
  .${E}__filter-pill[aria-pressed="true"],
  .${E}__filter-pill[aria-pressed="true"]:hover:not(:disabled),
  .${E}__filter-pill[aria-pressed="true"]:focus-visible,
  .${E}__badge--on {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
@media (prefers-reduced-motion: reduce) {
  .${E}__trigger,
  .${E}__item,
  .${E}__filter-pill,
  .${E}__group-toggle,
  .${E}__copy-btn,
  .${E}__theme-pill {
    transition: none;
  }
}
`;function k(e){if(typeof e==`function`)try{e()}catch{}}function A(e,t){try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(C,{detail:t})):e.dispatchEvent({type:C,detail:t})}catch{}}var j=new Set([`textbox`,`searchbox`,`combobox`]),M={activeElement:null};function N(e){if(!e||typeof e!=`object`)return!1;try{if(t(e,M))return!0;let n=e,r=n.nodeType===3&&n.parentElement&&typeof n.parentElement==`object`?n.parentElement:n;if(typeof r.getAttribute==`function`){let e=r.getAttribute(`role`);if(typeof e==`string`&&j.has(e.trim().toLowerCase()))return!0}}catch{}return!1}function P(e,t){try{if(N(e.target))return!0;if(typeof e.composedPath==`function`){let t=e.composedPath();if(Array.isArray(t)&&N(t[0]))return!0}}catch{}try{if(N(t.activeElement))return!0}catch{}return!1}function F(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function I(t){if(e(t)||F(t))return!0;if(typeof t.querySelector==`function`)try{if(t.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}return!1}function L(e,t){return!!(!e||!t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyL`||P(e,t)||I(t))}function R(e,t){return!(!e||!t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Escape`||P(e,t)||I(t))}function z(e){if(!e?.head||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=D.get(e)??0;if(D.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(w))){let t=e.createElement(`style`);t.id=w,t.textContent=O,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(D.get(e)??1)-1);t===0?(D.delete(e),(typeof e.getElementById==`function`?e.getElementById(w):null)?.remove?.()):D.set(e,t)}catch{}}}}function B(e,t){let n=typeof t?.location?.search==`string`?t.location.search:``,i=new Set(r(n));if(Array.isArray(e?.address?.flags))for(let t of e.address.flags)typeof t==`string`&&t.trim()&&i.add(t.trim().toLowerCase());return i}function V(e,t,n,r,i,a,s,c,l,f,p,m,h,_,v){if(!e?.body||typeof e.createElement!=`function`)return null;try{let y=z(e),b=e.createElement(`div`);b.className=E,b.dataset.panel=`living-explore`;let x=i.activeNames.length,S=e.createElement(`button`);S.type=`button`,S.className=`${E}__trigger`,S.setAttribute(`aria-expanded`,`false`),S.setAttribute(`aria-controls`,T),S.setAttribute(`aria-keyshortcuts`,`Alt+Shift+L`),S.textContent=`Explore Modes · ${x}/${s}`;let C=e.createElement(`div`);C.id=T,C.className=`${E}__drawer`,C.setAttribute(`role`,`region`),C.setAttribute(`aria-label`,`Explore Modes`),C.hidden=!0;let w=e.createElement(`div`);w.className=`${E}__header-row`;let D=e.createElement(`div`);D.className=`${E}__meta`,D.dataset.livingHabitat=c.summaryLabel;let O=e=>`Living Explore (${x}/${s} active · ${u.length} spectacles · ${e.summaryLabel} · Shift+F for all flags)`;D.textContent=O(c);let A=[],j=e.createElement(`button`);j.type=`button`,j.className=`${E}__copy-btn`,j.dataset.action=`copy-living-explore-url`,j.setAttribute(`aria-label`,`Copy Living Explore URL`),j.textContent=`Copy Link`;let M=()=>v();j.addEventListener(`click`,M),A.push(()=>j.removeEventListener(`click`,M)),w.appendChild(D),w.appendChild(j),C.appendChild(w);let N=e.createElement(`div`);N.className=`${E}__copy-status`,N.dataset.livingCopyStatus=`true`,N.setAttribute(`role`,`status`),N.setAttribute(`aria-live`,`polite`),C.appendChild(N);let P=e.createElement(`section`);P.className=`${E}__section`,P.dataset.section=`spectacle-themes`;let F=e.createElement(`h3`);F.className=`${E}__section-title`,F.textContent=`Spectacle Themes`,P.appendChild(F);let I=e.createElement(`div`);I.className=`${E}__theme-bar`,I.setAttribute(`role`,`group`),I.setAttribute(`aria-label`,`Curated Living Explore spectacle themes`);for(let t of o){let n=e.createElement(`button`);n.type=`button`,n.className=`${E}__theme-pill`,n.dataset.spectacleTheme=t.id,n.title=t.summary,n.textContent=t.label;let r=()=>p(t.id);n.addEventListener(`click`,r),A.push(()=>n.removeEventListener(`click`,r)),I.appendChild(n)}P.appendChild(I),C.appendChild(P);let L=e.createElement(`div`);L.className=`${E}__filter-bar`,L.dataset.section=`spectacle-filter`,L.setAttribute(`role`,`group`),L.setAttribute(`aria-label`,`Filter spectacles by category`);let R=new Map;for(let t of g){let n=e.createElement(`button`);n.type=`button`,n.className=`${E}__filter-pill`,n.dataset.spectacleGroup=t.id,n.setAttribute(`aria-pressed`,t.id===`all`?`true`:`false`),n.textContent=t.label;let r=()=>h(t.id);n.addEventListener(`click`,r),A.push(()=>n.removeEventListener(`click`,r)),R.set(t.id,n),L.appendChild(n)}C.appendChild(L);let B=e.createElement(`div`);B.className=`${E}__filter-meta`;let V=e.createElement(`span`);V.dataset.spectacleStatus=`true`,V.setAttribute(`role`,`status`),V.setAttribute(`aria-live`,`polite`),V.textContent=`All categories · ${u.length} spectacles`;let H=e.createElement(`button`);H.type=`button`,H.className=`${E}__group-toggle`,H.dataset.action=`toggle-group`,H.hidden=!0,H.textContent=`Toggle Group`;let U=()=>_();H.addEventListener(`click`,U),A.push(()=>H.removeEventListener(`click`,U)),B.appendChild(V),B.appendChild(H),C.appendChild(B);let W=null;if(t.length>0){W=e.createElement(`section`),W.className=`${E}__section`,W.dataset.section=`preset-packs`;let n=e.createElement(`h3`);n.className=`${E}__section-title`,n.textContent=`Preset Packs`,W.appendChild(n);for(let n of t){let t=e.createElement(`button`);t.type=`button`,t.className=`${E}__item ${E}__item--preset`,t.dataset.preset=n.id;let r=e.createElement(`span`);r.className=`${E}__item-title`,r.textContent=n.label;let i=e.createElement(`span`);i.className=`${E}__item-desc`,i.textContent=n.summary,t.appendChild(r),t.appendChild(i);let a=()=>f(n.id);t.addEventListener(`click`,a),A.push(()=>t.removeEventListener(`click`,a)),W.appendChild(t)}C.appendChild(W)}let G=[];for(let t of r){let n=e.createElement(`section`);n.className=`${E}__section`,n.dataset.category=t.id;let r=e.createElement(`h3`);r.className=`${E}__section-title`,r.textContent=t.label,n.appendChild(r);let o=[];for(let r of t.items){let t=d(r.flag,i,a),s=e.createElement(`button`);s.type=`button`,s.className=`${E}__item`,s.setAttribute(`role`,`switch`),s.setAttribute(`aria-checked`,t?`true`:`false`),s.dataset.flag=r.flag,r.spectacleGroup&&(s.dataset.spectacleGroupItem=r.spectacleGroup);let c=e.createElement(`span`);c.className=`${E}__item-row`;let l=e.createElement(`span`);l.className=`${E}__item-title`,l.textContent=r.label;let u=e.createElement(`span`);u.className=t?`${E}__badge ${E}__badge--on`:`${E}__badge`,u.textContent=t?`ON`:`OFF`,c.appendChild(l),c.appendChild(u);let f=e.createElement(`span`);f.className=`${E}__item-desc`,f.textContent=r.summary,s.appendChild(c),s.appendChild(f);let p=()=>m(r.flag);s.addEventListener(`click`,p),A.push(()=>s.removeEventListener(`click`,p)),n.appendChild(s),o.push({btn:s,flag:r.flag,group:r.spectacleGroup,active:t})}G.push({section:n,items:o}),C.appendChild(n)}let K=null;if(n){K=e.createElement(`button`),K.type=`button`,K.className=`${E}__item ${E}__item--footer`,K.dataset.preset=n.id;let t=e.createElement(`span`);t.className=`${E}__item-title`,t.textContent=n.label;let r=e.createElement(`span`);r.className=`${E}__item-desc`,r.textContent=n.summary,K.appendChild(t),K.appendChild(r);let i=()=>f(n.id);K.addEventListener(`click`,i),A.push(()=>K?.removeEventListener(`click`,i)),C.appendChild(K)}let q=e=>{for(let[t,n]of R.entries())n.setAttribute(`aria-pressed`,t===e?`true`:`false`);W&&(W.hidden=e!==`all`),P.hidden=e!==`all`,K&&(K.hidden=e!==`all`);let t=0,n=0;for(let r of G){let i=0;for(let a of r.items){let r=e===`all`||a.group===e;a.btn.hidden=!r,r&&(i+=1,t+=1,a.active&&(n+=1))}r.section.hidden=i===0}if(e===`all`)V.textContent=`All categories · ${u.length} spectacles`,H.hidden=!0;else{let r=g.find(t=>t.id===e)?.label??e;V.textContent=`${r}: ${n}/${t} ON`,H.hidden=t===0,H.textContent=n===t?`Mute Group`:`Enable Group`}},J=()=>l(),Y=e=>{let t=e;t.code!==`Escape`&&(t.altKey||t.shiftKey||t.ctrlKey||t.metaKey||t.code!==`KeyH`)&&(!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey||t.code!==`KeyL`)&&e.stopPropagation()};return S.addEventListener(`click`,J),b.addEventListener(`keydown`,Y),b.appendChild(S),b.appendChild(C),e.body.appendChild(b),{root:b,trigger:S,drawer:C,applyGroupFilter:q,setHabitatSummary(e){D.dataset.livingHabitat=e.summaryLabel,D.textContent=O(e)},setCopyStatus(e){N.textContent=e},remove(){k(()=>S.removeEventListener(`click`,J)),k(()=>b.removeEventListener(`keydown`,Y));for(let e of A)k(e);R.clear(),k(()=>b.remove()),k(y)}}}catch{return null}}function H(e,t,r={}){let u=r&&typeof r==`object`&&!Array.isArray(r)?r:{},y=u.doc??(typeof document<`u`?document:void 0),b=u.win??(typeof window<`u`?window:void 0),x=u.registeredFlags??m(),C=u.presets??f,w=u.presets?u.presets.filter(e=>e.id!==_.id):h,T=C.find(e=>e.id===_.id)??null,E=a(x),D=B(e,b),O=p.length,j=!1,M=!1,N=`all`,P=S(e?.spec),F=null;function I(){F&&(F.drawer.hidden=!M,F.trigger.setAttribute(`aria-expanded`,M?`true`:`false`)),y&&A(y,{active:!j,open:M,activeCount:t.activeNames.length,totalCount:O,activeNames:t.activeNames,disabledNames:t.disabledNames,missingNames:t.missingNames})}function z(e){j||(M=!!e,I())}function H(e){j||g.some(t=>t.id===e)&&(N=e,F?.applyGroupFilter(e))}function U(t){let n=i(e,t,b?.location?{pathname:b.location.pathname??`/`,search:b.location.search??``,hash:b.location.hash??``}:void 0);return typeof u.navigate==`function`?k(()=>u.navigate?.(n)):b?.location&&`assign`in b.location&&typeof b.location.assign==`function`&&k(()=>b.location.assign(n)),n}function W(e){if(j)return null;let t=C.find(t=>t.id===e);if(!t)return null;let r=l(t,x);return k(()=>n.event(`living-explore.mode`,{preset:t.id})),U(r)}function G(e){if(j||!o.some(t=>t.id===e))return null;let t=v(D,e);return k(()=>n.event(`living-explore.theme`,{theme:e})),U(t)}async function K(){if(j)return!1;let t=i(e,Array.from(D),b?.location?{pathname:b.location.pathname??`/`,search:b.location.search??``,hash:b.location.hash??``}:void 0),r=(e=>{if(typeof e!=`string`)return`https://arcward.app`;let t=e.trim();for(let e=0;e<t.length;e++){let n=t.charCodeAt(e);if(n<=31||n>=127&&n<=159)return`https://arcward.app`}try{let e=new URL(t);if((e.protocol===`http:`||e.protocol===`https:`)&&e.origin&&e.origin!==`null`)return e.origin}catch{}return`https://arcward.app`})(b?.location?.origin),a=t.startsWith(`http://`)||t.startsWith(`https://`)?t:`${r}${t}`,o=!1;try{if(typeof u.copyText==`function`)await u.copyText(a),o=!0;else if(typeof b?.navigator?.clipboard?.writeText==`function`)await b.navigator.clipboard.writeText(a),o=!0;else if(y?.body&&typeof y.createElement==`function`){let e=y.createElement(`textarea`);e.value=a,e.setAttribute(`readonly`,``),e.style.position=`fixed`,e.style.opacity=`0`,y.body.appendChild(e);try{e.select?.(),o=typeof y.execCommand==`function`&&!!y.execCommand(`copy`)}finally{e.remove?.()}}}catch{o=!1}return!j&&(F?.setCopyStatus(o?`Copied Living Explore link.`:`Copy blocked — copy URL from address bar.`),k(()=>n.event(`living-explore.copy_url`,{ok:o})),o)}function q(e){if(j||!e)return null;let r=d(e,t,D),i=s(D,e,r);return k(()=>n.event(`living-explore.toggle`,{flag:e,enabled:!r})),U(i)}function J(){if(j||N===`all`)return null;let e=E.flatMap(e=>e.items.filter(e=>e.spectacleGroup===N));if(e.length===0)return null;let r=e.every(e=>d(e.flag,t,D)),i=c(D,e.map(e=>e.flag),!r);return k(()=>n.event(`living-explore.group_toggle`,{group:N,enabled:!r})),U(i)}y&&(F=V(y,w,T,E,t,D,O,P,()=>z(!M),e=>{W(e)},e=>{G(e)},e=>{q(e)},e=>{H(e)},()=>{J()},()=>{K()}),F?.applyGroupFilter(N));let Y=e=>{!j&&y&&(M&&R(e,y)?(e.preventDefault(),z(!1),k(()=>F?.trigger.focus?.())):L(e,y)||(e.preventDefault(),z(!M)))};b?.addEventListener(`keydown`,Y,!0);let X=e?.onRingChange?.(t=>{j||(P=S(t?.spec??e?.spec),F?.setHabitatSummary(P))});return k(()=>n.event(`living-explore.attach`,{activeCount:t.activeNames.length,missingCount:t.missingNames.length})),I(),{get open(){return M},get activeGroup(){return N},plan:t,setOpen:z,setActiveGroup:H,selectPreset:W,selectTheme:G,toggleFlag:q,toggleActiveGroup:J,copyShareUrl:K,getHabitatSummary(){return P},stop(){j||(j=!0,M=!1,k(()=>X?.()),k(()=>b?.removeEventListener(`keydown`,Y,!0)),k(()=>F?.remove()),F=null,y&&A(y,{active:!1,open:!1,activeCount:0,totalCount:O,activeNames:[],disabledNames:[],missingNames:[]}))}}}export{O as EXPLORE_MODES_CSS,C as LIVING_EXPLORE_EVENT,H as attachLivingExploreDrawer,F as isLivingExploreCleanViewActive,R as shouldCloseExploreModesOnEscape,L as shouldIgnoreExploreModesHotkey};