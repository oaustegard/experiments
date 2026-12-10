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
import{H as e,Kn as t,Q as n,W as r,gn as i,it as a,rt as o,un as s}from"./frame-yield-Ci6ZZjFz.js";import{a as c,i as l,o as u,r as d,t as f}from"./worker-capture-CqUWbpEu.js";var p={label:`Custom Ringworld`,recommendedT:.28,recommendedGuide:`thirds`,tip:`Low golden raking sun highlights ring curvature and horizon haze.`},m={"ring-v1":{label:`Ringworld`,recommendedT:.27,recommendedGuide:`thirds`,tip:`Frame the rising arch on the upper third against morning valley mist.`},"oneill-habitat-v1":{label:`O’Neill Habitat`,recommendedT:.34,recommendedGuide:`golden`,tip:`Tilt skyward to capture the inverted upper farms and endcap spoke.`},"oneill-banded-v1":{label:`O’Neill Banded 3L+3W`,recommendedT:.32,recommendedGuide:`cinema-239`,tip:`Balance solid land strips beside the sunlit glass skylight mullions.`},"archipelago-v1":{label:`Archipelago`,recommendedT:.26,recommendedGuide:`thirds`,tip:`Catch low dawn sun grazing lagoon shoals and volcanic island silhouettes.`},"canyon-rift-v1":{label:`Canyon Rift`,recommendedT:.72,recommendedGuide:`cinema-239`,tip:`Late-afternoon cross-light carves deep strata relief across rift walls.`},"alpine-fjord-v1":{label:`Alpine Fjord`,recommendedT:.29,recommendedGuide:`thirds`,tip:`Mirror snow peaks in still fjord water before midday wind ripples.`},"terraced-garden-v1":{label:`Terraced Garden`,recommendedT:.31,recommendedGuide:`golden`,tip:`Follow sweeping agricultural contours into the sunlit ring horizon.`},"volcanic-caldera-v1":{label:`Volcanic Caldera`,recommendedT:.78,recommendedGuide:`cinema-239`,tip:`Twilight sky deepens caldera rim smoke and warm basalt glow.`},"coral-atoll-v1":{label:`Coral Atoll`,recommendedT:.44,recommendedGuide:`thirds`,tip:`High sun reveals turquoise reef shelves through shallow lagoon water.`},"desert-dunes-v1":{label:`Desert Dunes`,recommendedT:.24,recommendedGuide:`golden`,tip:`Grazing dawn light turns wind-carved dune crests into razor shadows.`},"glacial-icecap-v1":{label:`Glacial Icecap`,recommendedT:.25,recommendedGuide:`cinema-239`,tip:`Low amber sun warms blue crevasses across the wide ice plain.`},"fist-of-god-v1":{label:`Fist-of-God Spire`,recommendedT:.74,recommendedGuide:`golden`,tip:`Anchor the central peak off-center so the sky arch crowns its summit.`},"karst-towers-v1":{label:`Karst Towers`,recommendedT:.27,recommendedGuide:`thirds`,tip:`Backlit dawn haze separates stacked limestone pillars in depth.`},"braided-delta-v1":{label:`Braided Delta`,recommendedT:.33,recommendedGuide:`thirds`,tip:`Elevate camera to trace silver river channels through silt bars.`},"mesa-buttes-v1":{label:`Mesa Buttes`,recommendedT:.73,recommendedGuide:`cinema-239`,tip:`Warm dusk rakes ochre sandstone cliffs with dramatic long shadows.`},"basalt-columns-v1":{label:`Basalt Columns`,recommendedT:.28,recommendedGuide:`golden`,tip:`Angle across hexagonal terraces to catch specular sea spray.`},"salt-flats-v1":{label:`Salt Flats`,recommendedT:.76,recommendedGuide:`cinema-239`,tip:`Drop low near the crust to mirror the glowing ring arch at dusk.`},"cloud-forest-v1":{label:`Cloud Forest`,recommendedT:.3,recommendedGuide:`thirds`,tip:`Morning shafts pierce layered canopy ridges and valley fog.`},"badlands-hoodoos-v1":{label:`Badlands Hoodoos`,recommendedT:.74,recommendedGuide:`golden`,tip:`Side-lit late sun brings out banded clay spires and canyon alcoves.`},"glacial-lagoons-v1":{label:`Glacial Lagoons`,recommendedT:.26,recommendedGuide:`thirds`,tip:`Contrast glowing turquoise meltwater against dark moraine headlands.`},"sea-stacks-v1":{label:`Sea Stacks`,recommendedT:.75,recommendedGuide:`cinema-239`,tip:`Silhouette towering basalt needles against surf foam and dusk sky.`},"limestone-cenotes-v1":{label:`Limestone Cenotes`,recommendedT:.48,recommendedGuide:`golden`,tip:`Near-zenith light drops clean beams into sunken turquoise pools.`},"mangrove-deltas-v1":{label:`Mangrove Deltas`,recommendedT:.29,recommendedGuide:`thirds`,tip:`Low morning sun skims tidal creeks and tangled root archways.`},"obsidian-steppes-v1":{label:`Obsidian Steppes`,recommendedT:.77,recommendedGuide:`cinema-239`,tip:`Dusk glint flashes off volcanic glass ridges beneath the arch.`},"bioluminescent-fjords-v1":{label:`Bioluminescent Fjords`,recommendedT:.06,recommendedGuide:`cinema-239`,tip:`Nightfall lets glowing coastal bays shine beneath auroral curtains.`},"redwood-calderas-v1":{label:`Redwood Calderas`,recommendedT:.31,recommendedGuide:`golden`,tip:`Mid-morning beams cut down into giant groves ringing the caldera.`}};function h(e){if(typeof e?.generator==`string`){let t=e.generator.trim().toLowerCase();if(t.length>0)return t}return i}function g(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){let e=Math.floor(t);if(e<2)return 0;let n=e>=4&&e%2==0?e/2:e;return Math.min(12,n)}return h(e)===`oneill-banded-v1`?3:0}function _(e,n){if(!(n>0)||!Number.isFinite(n))return 0;let r=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=n/64;if(a>0&&Number.isFinite(a)){let e=t(t(r,a)*64+t(i,n),n);if(Number.isFinite(e))return e}let o=r*64+i;return Number.isFinite(o)?t(o,n):0}function v(e,n){if(!e||!n)return!1;let r=g(e);if(r<=0)return!1;let i=e.circumferenceM;if(typeof i!=`number`||!Number.isFinite(i)||i<=0)return!1;let a=_(n,i)/i;return t(a*r,1)>=.5}function y(e,t){let n=h(e),r=Object.hasOwn(m,n),i=r?m[n]??p:p,a=g(e),o=v(e,t);if(a>0){let e=`${a}L+${a}W`;return{generatorId:n,curated:r,label:r?i.label:`O’Neill ${e}`,recommendedT:i.recommendedT,recommendedGuide:i.recommendedGuide,tip:o?`${e} skylight bay — tilt zenith to frame twin opposite land arches.`:`${e} land strip — frame opposite valleys across the glass mullions.`,optionBBandPairs:a,inOptionBWindow:o}}return{generatorId:n,curated:r,label:i.label,recommendedT:i.recommendedT,recommendedGuide:i.recommendedGuide,tip:i.tip,optionBBandPairs:0,inOptionBWindow:!1}}var b=[0,1,10,30,60,120],x=[`none`,`thirds`,`golden`,`cinema-239`];function S(e=.38){return{active:!1,dayFraction:C(e),timeSpeed:1,guide:`thirds`,hideHud:!0}}function C(e){if(typeof e!=`number`||!Number.isFinite(e))return 0;let n=t(e,1);return n===0?0:n}function w(e){if(typeof e!=`number`||!Number.isFinite(e))return 1;let t=Math.min(120,Math.max(0,e));return t===0?0:t}function T(t){if(e(t))return!0;if(typeof t.querySelector!=`function`)return!1;try{return t.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function E(e,t){if(r(e.target)||r(t.activeElement))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)&&t.length>0&&r(t[0]))return!0}catch{}return!1}function D(e){return!!e.isComposing||e.keyCode===229}function O(e){try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0;if(typeof e.querySelector==`function`)return e.querySelector(`.aw-ui.aw-clean`)!=null}catch{return!1}return!1}function k(e,t,n=!1){return!!(!e||!t||e.defaultPrevented||e.repeat||D(e)||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.code!==`KeyP`||!n&&O(t)||E(e,t)||T(t))}function A(e,t){return!!(!e||!t||e.defaultPrevented||e.repeat||D(e)||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.code!==`Escape`||E(e,t)||T(t))}function j(e){if(typeof e!=`string`)return`https://arcward.app`;let t=e.trim();if(!t||t===`null`)return`https://arcward.app`;try{let e=new URL(t);if(e.protocol===`http:`||e.protocol===`https:`)return e.origin}catch{}return`https://arcward.app`}function M(e){let t=j(e.origin),r=n(e.spec,e.baseAddress,{pos:e.pos,look:[e.look[0],e.look[1]],timeS:e.timeS}),i=e.dayFractionOverride===void 0?r.t:C(e.dayFractionOverride),a={...r,...i===void 0?{}:{t:i}};return l({address:a,ringClass:e.spec.ringClass,dayFraction:i,origin:t})}function N(e,t,n){let r=URL.createObjectURL(e),i=n.createElement(`a`);i.href=r,i.download=t,i.rel=`noopener`,i.style.display=`none`;try{n.body?.appendChild(i),i.click()}finally{try{i.remove()}catch{}setTimeout(()=>{typeof URL.revokeObjectURL==`function`&&URL.revokeObjectURL(r)},1e3)}}async function P(e){let t=e.scale===2?2:1,n=M(e.meta),r=await e.capture.provider({scale:t});try{let i=await d(r.source,r.width,r.height,{scale:t,caption:n,embedUrl:n.fullUrl}),a=u(n.title,n.clock),o=e.doc??(typeof document<`u`?document:void 0);o&&typeof URL.createObjectURL==`function`&&N(i.blob,a,o);let s=!1;if(typeof e.copyText==`function`)try{await e.copyText(n.fullUrl),s=!0}catch{}return{filename:a,caption:n,copiedUrl:s,bytes:i.blob.size}}finally{r.release?.()}}var F=`aw-photo-mode-style`,I=`
.aw-photo-overlay {
  position: fixed;
  inset: 0;
  z-index: 12;
  pointer-events: none;
  font: 13px/1.35 system-ui, -apple-system, sans-serif;
  color: #f4f6f8;
}
.aw-photo-overlay[hidden] {
  display: none;
}
html.aw-clean:not(.aw-photo-hide-hud) .aw-photo-overlay,
body.aw-clean .aw-photo-overlay,
.aw-clean:not(.aw-photo-hide-hud) .aw-photo-overlay,
html:not(.aw-photo-hide-hud):has(.aw-ui.aw-clean) .aw-photo-overlay {
  display: none;
}
.aw-photo-guides {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.aw-photo-guides[hidden] {
  display: none;
}
.aw-photo-line-v,
.aw-photo-line-h {
  position: absolute;
  background: rgba(255, 255, 255, 0.28);
}
.aw-photo-line-v {
  top: 0;
  bottom: 0;
  width: 1px;
}
.aw-photo-line-h {
  left: 0;
  right: 0;
  height: 1px;
}
.aw-photo-bar-top,
.aw-photo-bar-bottom {
  position: absolute;
  left: 0;
  right: 0;
  height: max(0px, calc((100dvh - (100vw / 2.39)) * 0.5));
  background: rgba(5, 8, 12, 0.88);
}
.aw-photo-bar-top {
  top: 0;
}
.aw-photo-bar-bottom {
  bottom: 0;
}
.aw-photo-drawer {
  position: absolute;
  left: 50%;
  bottom: 1rem;
  transform: translateX(-50%);
  width: min(23.5rem, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  max-height: calc(100dvh - 108px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.85rem 1rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(14, 18, 24, 0.92);
  pointer-events: auto;
  display: grid;
  gap: 0.6rem;
  box-sizing: border-box;
  font: 13px/1.35 system-ui, -apple-system, sans-serif;
  color: #f4f6f8;
}
.aw-photo-drawer[hidden] {
  display: none;
}
@media (max-width: 600px) {
  .aw-photo-drawer {
    width: calc(100vw - 24px);
    bottom: 12px;
    padding: 0.7rem 0.8rem;
    max-height: calc(100dvh - 128px);
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-photo-drawer,
:where(body:has(.aw-toast.aw-show)) .aw-photo-drawer {
  bottom: 120px;
  max-height: calc(100dvh - 216px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-photo-drawer,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-photo-drawer {
  bottom: 152px;
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) .aw-photo-drawer {
  bottom: 196px;
  max-height: calc(100dvh - 292px);
}
html.aw-photo-hide-hud .aw-ui .aw-area > :not(.aw-photo-drawer),
html.aw-photo-hide-hud .aw-ui .aw-lock-hint,
html.aw-photo-hide-hud .aw-ui .aw-restore {
  display: none;
}
.aw-photo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.aw-photo-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: #f4f6f8;
}
.aw-photo-clock {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: #f2b33d;
}
.aw-photo-biome {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
}
.aw-photo-biome[hidden] {
  display: none;
}
.aw-photo-biome-copy {
  display: grid;
  gap: 0.12rem;
  min-width: 0;
}
.aw-photo-biome-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: #f2b33d;
}
.aw-photo-biome-note {
  margin: 0;
  font-size: 0.76rem;
  color: #d6e0ec;
  overflow-wrap: anywhere;
}
.aw-photo-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}
.aw-photo-slider {
  width: 100%;
  accent-color: #f2b33d;
}
.aw-ui button.aw-photo-btn,
button.aw-photo-btn,
.aw-photo-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: #f4f6f8;
  font: inherit;
  min-height: 28px;
  padding: 0.3rem 0.55rem;
  cursor: pointer;
}
.aw-ui button.aw-photo-btn:hover:not(:disabled),
button.aw-photo-btn:hover:not(:disabled),
.aw-photo-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.42);
}
.aw-ui button.aw-photo-btn[aria-pressed='true'],
button.aw-photo-btn[aria-pressed='true'],
.aw-photo-btn[aria-pressed='true'] {
  background: #f2b33d;
  color: #101418;
  border-color: #f2b33d;
  font-weight: 600;
}
.aw-ui button.aw-photo-btn-primary,
button.aw-photo-btn-primary,
.aw-photo-btn-primary {
  background: #f2b33d;
  color: #101418;
  border-color: #f2b33d;
  font-weight: 600;
}
.aw-ui button.aw-photo-btn-primary:hover:not(:disabled),
button.aw-photo-btn-primary:hover:not(:disabled),
.aw-photo-btn-primary:hover:not(:disabled) {
  background: #f7c45e;
  border-color: #f7c45e;
}
.aw-photo-btn:focus-visible,
.aw-photo-slider:focus-visible {
  outline: 2px solid #f2b33d;
  outline-offset: 2px;
}
.aw-photo-status {
  margin: 0;
  min-height: 1.2em;
  font-size: 0.8rem;
  color: #c9d4e0;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .aw-ui button.aw-photo-btn,
  button.aw-photo-btn,
  .aw-photo-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-photo-overlay,
  .aw-photo-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-photo-drawer,
  .aw-photo-biome {
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-photo-title,
  .aw-photo-clock,
  .aw-photo-biome-label,
  .aw-photo-biome-note,
  .aw-photo-status {
    color: CanvasText;
  }
  .aw-ui button.aw-photo-btn,
  button.aw-photo-btn,
  .aw-photo-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ui button.aw-photo-btn:hover:not(:disabled),
  button.aw-photo-btn:hover:not(:disabled),
  .aw-photo-btn:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ui button.aw-photo-btn[aria-pressed='true'],
  button.aw-photo-btn[aria-pressed='true'],
  .aw-photo-btn[aria-pressed='true'],
  .aw-ui button.aw-photo-btn[aria-pressed='true']:hover:not(:disabled),
  button.aw-photo-btn[aria-pressed='true']:hover:not(:disabled),
  .aw-photo-btn[aria-pressed='true']:hover:not(:disabled),
  .aw-ui button.aw-photo-btn-primary,
  button.aw-photo-btn-primary,
  .aw-photo-btn-primary,
  .aw-ui button.aw-photo-btn-primary:hover:not(:disabled),
  button.aw-photo-btn-primary:hover:not(:disabled),
  .aw-photo-btn-primary:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-photo-btn:disabled,
  button.aw-photo-btn:disabled,
  .aw-photo-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-photo-btn:focus-visible,
  .aw-photo-slider:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-photo-line-v,
  .aw-photo-line-h {
    background: CanvasText;
  }
  .aw-photo-bar-top,
  .aw-photo-bar-bottom {
    background: Canvas;
    border-color: CanvasText;
  }
}
`,L=new WeakMap;function R(e){let t=L.get(e);if(t)t.refs+=1;else{let n=typeof e.getElementById==`function`?e.getElementById(F):null,r=n??e.createElement(`style`);n||(typeof r.setAttribute==`function`?r.setAttribute(`id`,F):r.id=F,r.textContent=I,e.head?.appendChild(r)),t={el:r,refs:1},L.set(e,t)}let n=!1;return()=>{if(n)return;n=!0;let t=L.get(e);if(t&&(--t.refs,t.refs<=0)){L.delete(e);try{t.el.remove()}catch{}}}}var z=[{label:`Midnight`,t:0},{label:`Dawn`,t:.25},{label:`Noon`,t:.5},{label:`Dusk`,t:.75}],B={none:`Off`,thirds:`Thirds`,golden:`Golden`,"cinema-239":`2.39:1`};function V(e,t,n,r){let i=e.createElement(t);for(let[e,t]of Object.entries(n))i.setAttribute(e,t);return r!==void 0&&(i.textContent=r),i}function H(e){let t=V(e,`div`,{class:`aw-photo-guides`,"aria-hidden":`true`});return{root:t,update:n=>{if(n===`none`){t.hidden=!0,t.replaceChildren();return}if(t.hidden=!1,n===`cinema-239`){let n=V(e,`div`,{class:`aw-photo-bar-top`}),r=V(e,`div`,{class:`aw-photo-bar-bottom`});t.replaceChildren(n,r);return}let r=n===`golden`?[38.2,61.8]:[33.333,66.667],i=[];for(let t of r){let n=V(e,`div`,{class:`aw-photo-line-v`});n.style.left=`${t}%`;let r=V(e,`div`,{class:`aw-photo-line-h`});r.style.top=`${t}%`,i.push(n,r)}t.replaceChildren(...i)}}}function U(e,t){let n=R(e),r=V(e,`div`,{class:`aw-photo-overlay`,"data-photo-mode":`overlay`});r.hidden=!0;let i=H(e),a=V(e,`section`,{class:`aw-photo-drawer`,role:`region`,"data-panel":`photo-mode`,"aria-label":`Photo and Ring-Day Timelapse controls`});a.hidden=!0;let o=V(e,`div`,{class:`aw-photo-header`}),s=V(e,`h2`,{class:`aw-photo-title`},`Photo & Timelapse`),l=V(e,`span`,{class:`aw-photo-clock`},`00:00`),u=V(e,`button`,{type:`button`,class:`aw-photo-btn`,"aria-label":`Close photo mode`},`Close (Esc)`);u.addEventListener(`click`,()=>t.onClose()),o.append(s,l,u);let d=V(e,`div`,{class:`aw-photo-biome`,"data-photo-biome":`1`});d.hidden=!0;let f=V(e,`div`,{class:`aw-photo-biome-copy`}),p=V(e,`span`,{class:`aw-photo-biome-label`},``),m=V(e,`p`,{class:`aw-photo-biome-note`},``);f.append(p,m);let h=V(e,`button`,{type:`button`,class:`aw-photo-btn`,"data-photo-best-light":`1`,"aria-label":`Apply recommended biome lighting and framing guide`},`Best Light`);h.addEventListener(`click`,()=>t.onApplyBestLight?.()),d.append(f,h);let g=V(e,`label`,{for:`aw-photo-time-slider`},`Ring-Day solar phase`),_=V(e,`input`,{id:`aw-photo-time-slider`,type:`range`,min:`0`,max:`999`,step:`1`,class:`aw-photo-slider`,"aria-label":`Ring-Day solar phase`});_.addEventListener(`input`,()=>{let e=Number(_.value);Number.isFinite(e)&&t.onSetDayFraction(e/1e3)});let v=V(e,`div`,{class:`aw-photo-row`});for(let n of z){let r=V(e,`button`,{type:`button`,class:`aw-photo-btn`},n.label);r.addEventListener(`click`,()=>t.onSetDayFraction(n.t)),v.append(r)}let y=V(e,`div`,{class:`aw-photo-row`}),S=new Map;for(let n of b){let r=V(e,`button`,{type:`button`,class:`aw-photo-btn`,"aria-pressed":`false`},n===0?`Pause`:`${n}×`);r.addEventListener(`click`,()=>t.onSetSpeed(n)),S.set(n,r),y.append(r)}let C=V(e,`div`,{class:`aw-photo-row`}),w=new Map;for(let n of x){let r=V(e,`button`,{type:`button`,class:`aw-photo-btn`,"aria-pressed":`false`},B[n]);r.addEventListener(`click`,()=>t.onSetGuide(n)),w.set(n,r),C.append(r)}let T=V(e,`div`,{class:`aw-photo-row`}),E=V(e,`button`,{type:`button`,class:`aw-photo-btn`,"aria-pressed":`true`},`Hide HUD`),D=!0;E.addEventListener(`click`,()=>t.onSetHideHud(!D));let O=V(e,`button`,{type:`button`,class:`aw-photo-btn aw-photo-btn-primary`},`Save Postcard PNG`);O.addEventListener(`click`,()=>t.onExport()),T.append(E,O);let k=V(e,`p`,{class:`aw-photo-status`,role:`status`,"aria-live":`polite`});a.append(o,d,g,_,v,y,C,T,k),r.append(i.root,a),e.body?.appendChild(r);let A=!1,j=e=>{let t=e.code===`Escape`&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey,n=e.code===`KeyP`&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey;!t&&!n&&e.stopPropagation()};return a.addEventListener(`keydown`,j),{sync(t){if(A)return;r.hidden=!t.active,a.hidden=!t.active,e.documentElement?.classList?.toggle(`aw-photo-hide-hud`,t.active&&t.hideHud),D=t.hideHud,E.setAttribute(`aria-pressed`,t.hideHud?`true`:`false`),l.textContent=c(t.dayFraction)||`00:00`,_.value=String(Math.min(999,Math.max(0,Math.round(t.dayFraction*1e3))));let n=!!t.sceneLabel;d.hidden=!n,n&&(p.textContent=t.sceneLabel??``,m.textContent=t.sceneTip??``);for(let[e,n]of S)n.setAttribute(`aria-pressed`,t.timeSpeed===e?`true`:`false`);for(let[e,n]of w)n.setAttribute(`aria-pressed`,t.guide===e?`true`:`false`);i.update(t.active?t.guide:`none`)},setStatus(e){A||(k.textContent=e)},dispose(){if(!A){A=!0,e.documentElement?.classList?.remove(`aw-photo-hide-hud`),a.removeEventListener(`keydown`,j);try{r.remove()}catch{}n()}}}}var W=`arcward:photo-mode`;function G(e,t){try{s.event(e,t)}catch{}}function K(e,t){try{let n=e.readCurrentView?.();if(n?.pos)return{pos:n.pos,look:n.look??[0,0],timeS:Number.isFinite(n.timeS)?n.timeS:0};let r=e.readLiveView?.();if(r?.pos)return{pos:r.pos,look:r.look??[0,0],timeS:a(t,r.pos,e.address?.t??.38)}}catch{}let n={ts0:0,s:0,u:0,h:2};return{pos:n,look:[0,0],timeS:a(t,n,e.address?.t??.38)}}function q(e,t={}){let n=t&&typeof t==`object`?t:{},r=n.doc??(typeof document<`u`?document:void 0),i=n.win??(typeof window<`u`?window:void 0),s=n.mountUi??!0,l=e?.spec,u=l?K(e,l):null,d=C(l&&u?o(l,u.pos,u.timeS):e?.address?.t??.38),p=y(l,u?.pos),m={...S(d),sceneLabel:p.label,sceneTip:p.tip,recommendedT:p.recommendedT,recommendedGuide:p.recommendedGuide},h=!1,g=!1,_=new Set,v=!1,b=!1,x=e?.render&&typeof e.render.on==`function`&&typeof e.render.send==`function`?f(e.render):null,T=()=>{if(!r)return[];try{if(typeof r.querySelectorAll==`function`)return Array.from(r.querySelectorAll(`.aw-ui`));if(typeof r.querySelector==`function`){let e=r.querySelector(`.aw-ui`);return e?[e]:[]}}catch{}return[]},E=()=>{let e=r?.documentElement;g&&e?.classList&&(e.classList.remove(`aw-clean`),g=!1);for(let e of _)e.classList?.remove(`aw-clean`);_.clear()},D=()=>{if(m.active&&m.hideHud){let e=r?.documentElement;e?.classList&&!e.classList.contains(`aw-clean`)&&(e.classList.add(`aw-clean`),g=!0);for(let e of T())e.classList&&!e.classList.contains(`aw-clean`)&&(e.classList.add(`aw-clean`),_.add(e))}else E()},O=()=>{if(r&&typeof r.dispatchEvent==`function`)try{typeof CustomEvent==`function`?r.dispatchEvent(new CustomEvent(W,{detail:m})):r.dispatchEvent({type:W,detail:m})}catch{}},j=null,M=e=>{h||(m={...m,...e},D(),j?.sync(m),O())},N=t=>{if(e?.sim&&typeof e.sim.send==`function`)try{e.sim.send({v:1,type:`setTimeScale`,x:t}),v=t!==1}catch{}},F=t=>{if(h)return;let n=C(t);if(M({dayFraction:n}),!l||!e?.sim||typeof e.sim.send!=`function`)return;let r=K(e,l),i=a(l,r.pos,n);if(Number.isFinite(i))try{e.sim.send({v:1,type:`setTime`,timeS:i})}catch{}},I=e=>{if(h)return;let t=w(e);M({timeSpeed:t}),N(t),G(`photo-mode.timelapse`,{speed:t})},L=(e,t)=>{let n=y(e,t);return{sceneLabel:n.label,sceneTip:n.tip,recommendedT:n.recommendedT,recommendedGuide:n.recommendedGuide}},R=()=>{if(h)return;let t=l?K(e,l):null,n=y(l,t?.pos);M({guide:n.recommendedGuide,sceneLabel:n.label,sceneTip:n.tip,recommendedT:n.recommendedT,recommendedGuide:n.recommendedGuide}),F(n.recommendedT);let r=c(n.recommendedT)||`00:00`;j?.setStatus(`Framed ${n.label} best light (${r}).`)},z=t=>{if(h)return;let n=!!t;if(m.active!==n){if(n&&l){let t=K(e,l),n=C(o(l,t.pos,t.timeS));M({active:!0,dayFraction:n,...L(l,t.pos)})}else M({active:n});!n&&v&&(N(1),M({timeSpeed:1})),G(`photo-mode.toggle`,{active:n})}},B=async()=>{if(h||b)return!1;if(!l||!x)return j?.setStatus(`Capture unavailable without an active WebGPU renderer.`),!1;b=!0,j?.setStatus(`Capturing Ring-Address postcard…`);try{let t=K(e,l),a=await P({capture:x,doc:r,copyText:n.copyText??(typeof navigator<`u`&&navigator.clipboard?.writeText?e=>navigator.clipboard.writeText(e):void 0),meta:{spec:l,baseAddress:e.address,pos:t.pos,look:t.look,timeS:t.timeS,dayFractionOverride:m.dayFraction,origin:typeof i?.location?.origin==`string`?i.location.origin:``}});return h||(j?.setStatus(a.copiedUrl?`Saved ${a.filename} and copied share link.`:`Saved ${a.filename}.`),G(`photo-mode.export`,{bytes:a.bytes,copiedUrl:a.copiedUrl})),!0}catch(e){return h||j?.setStatus(e instanceof Error?`Export failed: ${e.message}`:`Export failed.`),!1}finally{b=!1}};s&&r&&typeof r.createElement==`function`&&(j=U(r,{onSetDayFraction:F,onSetSpeed:I,onSetGuide:e=>M({guide:e}),onSetHideHud:e=>M({hideHud:e}),onApplyBestLight:R,onExport:()=>void B(),onClose:()=>z(!1)}),j.sync(m));let V=e=>{if(h||!r)return;let t=e;k(t,r,m.active)?m.active&&!A(t,r)&&(t.preventDefault?.(),z(!1)):(t.preventDefault?.(),z(!m.active))};i?.addEventListener?.(`keydown`,V,!0);let H;try{H=e?.sim?.on?.(`view`,e=>{if(h||!e||typeof e!=`object`||!l||!Number.isFinite(e.timeS))return;let t=C(o(l,e.pos,e.timeS)),n=L(l,e.pos),r=n.sceneLabel!==m.sceneLabel||n.sceneTip!==m.sceneTip;(Math.abs(t-m.dayFraction)>=5e-4||r)&&M({dayFraction:t,...n})})}catch{H=void 0}let q;try{q=e?.onRingChange?.(e=>{if(h||!e||!e.spec)return;l=e.spec;let t=C(o(e.spec,e.spawn,e.timeS));M({dayFraction:t,...L(e.spec,e.spawn)})})}catch{q=void 0}return{get state(){return m},setActive:z,toggle(){return z(!m.active),m.active},setDayFraction:F,setSpeed:I,setGuide(e){M({guide:e})},setHideHud(e){M({hideHud:e})},applyBestLight:R,exportPostcard:B,stop(){if(!h){h=!0,v&&=(N(1),!1),E();try{i?.removeEventListener?.(`keydown`,V,!0)}catch{}try{H?.()}catch{}try{q?.()}catch{}try{x?.dispose()}catch{}j?.dispose(),j=null}}}}export{q as attachPhotoMode};