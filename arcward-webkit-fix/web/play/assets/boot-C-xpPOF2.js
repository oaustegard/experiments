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
import{un as e}from"./frame-yield-Ci6ZZjFz.js";var t=6371e3,n=2*t,r=4*Math.PI*t*t,i=149597870700,a=.5*Math.PI/180,o=60*Math.PI/180,s=180/Math.PI,c=Math.PI/180,l=[15,30,45,60,90];Object.freeze({"ring-v1":`Ring Continents`,"archipelago-v1":`Archipelago`,"canyon-rift-v1":`Canyon Rift`,"alpine-fjord-v1":`Alpine Fjord`,"terraced-garden-v1":`Terraced Garden`,"volcanic-caldera-v1":`Volcanic Caldera`,"coral-atoll-v1":`Coral Atoll`,"desert-dunes-v1":`Desert Dunes`,"glacial-icecap-v1":`Glacial Icecap`,"karst-towers-v1":`Karst Towers`,"braided-delta-v1":`Braided Delta`,"mesa-buttes-v1":`Mesa Buttes`,"basalt-columns-v1":`Basalt Columns`,"salt-flats-v1":`Salar Salt Flats`,"cloud-forest-v1":`Tepui Cloud Forest`,"fist-of-god-v1":`Fist of God`,"oneill-habitat-v1":`O'Neill Habitat`,"oneill-banded-v1":`O'Neill Banded 3+3`,"badlands-hoodoos-v1":`Badlands Hoodoos`,"bioluminescent-fjords-v1":`Bioluminescent Fjords`,"glacial-lagoons-v1":`Glacial Lagoons`,"limestone-cenotes-v1":`Limestone Cenotes`,"mangrove-deltas-v1":`Mangrove Deltas`,"obsidian-steppes-v1":`Obsidian Steppes`,"redwood-calderas-v1":`Redwood Calderas`,"sea-stacks-v1":`Sea Stacks`});function u(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,Math.floor(e/2)):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function d(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||e<=0)return 0;let n=e*Math.sin(.5*Math.abs(t));if(!Number.isFinite(n))return 0;let r=2*n;return!Number.isFinite(r)||r<=0||r===0?0:r}function f(e,t){return!Number.isFinite(t)||!Number.isFinite(e)||!(t>0)||!(e>0)?0:2*Math.atan(.5*e/t)}function p(e){return!Number.isFinite(e)||!(e>0)?0:2*Math.atan(t/e)}function m(e){if(!Number.isFinite(e)||e<0)return`0 km`;let t=e===0?0:e;if(t>=74798935350){let e=t/i;return`${e>=10?e.toFixed(1):e.toFixed(2)} AU`}let n=t/1e3;if(n>=1e6){let e=n/1e6;return`${e>=100?Math.round(e).toLocaleString(`en-US`):e.toFixed(1)}M km`}return n>=1e3?`${Math.round(n).toLocaleString(`en-US`)} km`:`${n>=10?Math.round(n):n.toFixed(1)} km`}function h(e){if(!Number.isFinite(e)||e<=0)return`0°`;let t=e*s;if(t>=10)return`${t.toFixed(1)}°`;if(t>=.25)return`${t.toFixed(2)}°`;let n=t*60;return n>=1?`${n.toFixed(1)}′`:`${(n*60).toFixed(1)}″`}function g(e){return!Number.isFinite(e)||e<=0?`0`:e>=1e6?`${(e/1e6).toFixed(1)}M`:e>=1e4||e>=100?Math.round(e).toLocaleString(`en-US`):e>=10?e.toFixed(1):e>=.1?e.toFixed(2).replace(/\.?0+$/,``):e.toFixed(3).replace(/\.?0+$/,``)}function _(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:null,i=t&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:0,o=t&&Number.isFinite(t.widthM)&&t.widthM>0?t.widthM:0,s=t&&Number.isFinite(t.radiusM)&&t.radiusM>0?t.radiusM:0,c=u(t),l=c>0?.5:1,d=i/r*o*l,_=Number.isFinite(d)&&d>0?d:0,v=i/n,y=Number.isFinite(v)?v:0,b=o/n,x=Number.isFinite(b)?b:0,S=2*s,C=Number.isFinite(S)?S:0,w=f(o,C),T=w/a,E=Number.isFinite(T)?T:0,D=p(C),O=_>=100?`${g(_)} Earths area`:`${_.toFixed(2)} Earths area`;return{habitableEarths:_,circumferenceEarths:y,widthEarths:x,zenithDistanceM:C,zenithApparentWidthRad:w,zenithMoonRatio:E,zenithEarthAngularRad:D,optionBBandPairs:c,habitableLandFraction:l,headline:`${c>0?`O'Neill ${c}L+${c}W · `:``}Zenith ${m(C)} · ${h(w)} (${g(E)}× Moon) · `+O}}function v(e){if(!e||typeof e!=`object`||Array.isArray(e))return[];let t=[];for(let n of l){let r=2*n*c,i=d(e.radiusM,r),o=f(e.widthM,i),s=o/a,l=p(i),u=n===90?`Zenith · ${m(i)} · ${h(o)}`:`${n}° · ${m(i)} · ${h(o)}`;if(n===90)t.push({id:`zenith`,side:0,elevationDeg:90,phiRad:Math.PI,distanceM:i,apparentWidthRad:o,moonRatio:s,earthAngularRad:l,label:u});else for(let e of[1,-1])t.push({id:`${e>0?`p`:`m`}${n}`,side:e,elevationDeg:n,phiRad:r,distanceM:i,apparentWidthRad:o,moonRatio:s,earthAngularRad:l,label:u})}return t}function y(e,t,n,r,i,a,o,s,c){if(!c||typeof c!=`object`)return{x:0,y:0,visible:!1};if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(i)||!Number.isFinite(a)||!(a>0&&a<Math.PI)||!Number.isFinite(o)||!Number.isFinite(s)||!(o>0)||!(s>0))return c.x=0,c.y=0,c.visible=!1,c;let l=Math.cos(r),u=Math.sin(r),d=Math.cos(i),f=Math.sin(i),p=d*l*e+d*u*t+n*f;if(!Number.isFinite(p)||p<=.05)return c.x=0,c.y=0,c.visible=!1,c;let m=Math.tan(.5*a);if(!Number.isFinite(m)||m<=0)return c.x=0,c.y=0,c.visible=!1,c;let h=1/m,g=o/s,_=-u,v=l,y=-f*l,b=-f*u,x=d,S=h/g*(e*_+t*v)/p,C=h*(e*y+t*b+n*x)/p,w=(S*.5+.5)*o,T=(.5-C*.5)*s;return!Number.isFinite(w)||!Number.isFinite(T)?(c.x=0,c.y=0,c.visible=!1,c):(c.x=w,c.y=T,c.visible=w>=-120&&w<=o+120&&T>=-80&&T<=s+80,c)}function b(e,t,n){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||!(e>0)||!(n>0)||!(t>0&&t<Math.PI))return 0;let r=Math.tan(.5*t);if(!Number.isFinite(r)||r<=0)return 0;let i=Math.tan(Math.min(e,Math.PI*.48))/r*(.5*n);return Number.isFinite(i)&&i>0?i:0}function x(e,t,n,r){let i=Number.isFinite(e)&&e>0?e:0,a=Number.isFinite(t)?t:0,o=Number.isFinite(r)?r===0?0:r:0,s=n===0?0:n*i*Math.sin(a),c=i*(1-Math.cos(a));return[Number.isFinite(s)?s===0?0:s:0,o,Number.isFinite(c)?c===0?0:c:0]}var S=`http://www.w3.org/2000/svg`;function C(e,t,n={}){let r=e.createElementNS(S,t);for(let[e,t]of Object.entries(n))r.setAttribute(e,t);return r}var w=`aw-scale-guide-css`,T=`
.aw-scale-guide-svg {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 6;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
.aw-scale-guide-svg[hidden] { display: none; }
.aw-scale-guide-bar {
  position: fixed;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 11;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(460px, calc(100dvw - 24px));
  padding: 4px 8px 4px 12px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.22);
  background: rgb(10 13 20 / 0.84);
  backdrop-filter: blur(12px);
  color: #f3f6fb;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.42);
}
:where(body:has(.aw-oneill-pill:not([hidden]))) .aw-scale-guide-bar {
  top: 108px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-scale-guide-bar {
  top: 152px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]))) .aw-scale-guide-bar {
  top: 196px;
}
body:has(.aw-oneill-pill:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-oneill: 44px;
}
body:has(.aw-first-light:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-first-light: 44px;
}
body:has(.aw-live-presence:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-live-presence: 44px;
}
body:has(.aw-mcpc-trigger:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-mcpc: 44px;
}
body:has(.aw-ht-pill:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-ht: 44px;
}
body:has(.aw-ra-pill:not([hidden])) .aw-scale-guide-bar {
  --aw-sg-ra: 44px;
}
body:has(
    .aw-oneill-pill:not([hidden]),
    .aw-first-light:not([hidden]),
    .aw-live-presence:not([hidden]),
    .aw-mcpc-trigger:not([hidden]),
    .aw-ht-pill:not([hidden]),
    .aw-ra-pill:not([hidden])
  ) .aw-scale-guide-bar {
  top: min(
    calc(
      64px + var(--aw-sg-oneill, 0px) + var(--aw-sg-first-light, 0px) +
        var(--aw-sg-live-presence, 0px) + var(--aw-sg-mcpc, 0px) +
        var(--aw-sg-ht, 0px) + var(--aw-sg-ra, 0px)
    ),
    calc(100dvh - 56px)
  );
}
html.aw-clean .aw-scale-guide-svg,
body.aw-clean .aw-scale-guide-svg,
.aw-clean .aw-scale-guide-svg,
body:has(.aw-ui.aw-clean) .aw-scale-guide-svg,
html.aw-clean .aw-scale-guide-bar,
body.aw-clean .aw-scale-guide-bar,
.aw-clean .aw-scale-guide-bar,
body:has(.aw-ui.aw-clean) .aw-scale-guide-bar {
  display: none;
}
.aw-scale-guide-bar[hidden] { display: none; }
.aw-scale-guide-summary {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.aw-scale-guide-btn {
  box-sizing: border-box;
  pointer-events: auto;
  cursor: pointer;
  min-width: 24px;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.30);
  background: rgb(255 255 255 / 0.10);
  color: #f3f6fb;
  font: 500 11.5px/1.2 inherit;
  white-space: nowrap;
}
.aw-scale-guide-btn[aria-pressed="true"] {
  border-color: rgb(255 200 114 / 0.72);
  background: rgb(255 200 114 / 0.22);
  color: #fff6e5;
}
.aw-scale-guide-btn:focus-visible {
  outline: 2px solid #ffc872;
  outline-offset: 2px;
}
@media (max-width: 680px) {
  .aw-scale-guide-summary { display: none; }
}
@media (max-width: 600px) {
  .aw-scale-guide-bar {
    max-width: calc(100dvw - 16px);
    padding: 4px 8px;
  }
  .aw-scale-guide-btn {
    min-width: 36px;
    min-height: 36px;
    padding: 4px 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-scale-guide-bar,
  .aw-scale-guide-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-scale-guide-bar {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    backdrop-filter: none;
  }
  .aw-scale-guide-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-scale-guide-btn[aria-pressed="true"] {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-scale-guide-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function E(e,t,n){let r=e.getElementById?.(w)??null;r||(r=e.createElement(`style`),r.id=w,r.textContent=T,r.dataset.refCount=`0`,e.head?.append?.(r));let i=Number.parseInt(r.dataset.refCount??`0`,10);r.dataset.refCount=String((Number.isFinite(i)&&i>0?i:0)+1);let s=!1,c=_(t),l=v(t),u=!0,d=``,f=C(e,`svg`,{class:`aw-scale-guide-svg`,"aria-hidden":`true`,"data-scale-guide":`overlay`}),p=l.map(t=>{let n=C(e,`g`,{"data-tick":t.id,visibility:`hidden`}),r=C(e,`line`,{stroke:`#ffc872`,"stroke-width":`1.25`,"stroke-opacity":`0.92`}),i=C(e,`line`,{stroke:`#ffc872`,"stroke-width":`1.25`,"stroke-opacity":`0.92`}),a=C(e,`line`,{stroke:`#ffc872`,"stroke-width":`1.25`,"stroke-opacity":`0.92`}),o=C(e,`line`,{stroke:`#ffc872`,"stroke-width":`1`,"stroke-dasharray":`3 3`,"stroke-opacity":`0.72`}),s=C(e,`rect`,{rx:`4`,ry:`4`,fill:`rgba(10, 13, 20, 0.80)`,stroke:`rgba(255, 200, 114, 0.45)`,"stroke-width":`1`,height:`20`}),c=C(e,`text`,{fill:`#f3f6fb`,"font-size":`11`,"font-weight":`500`,"dominant-baseline":`central`});return c.textContent=t.label,n.append(r,i,a,o,s,c),f.append(n),{tick:t,group:n,bar:r,capL:i,capR:a,stem:o,pill:s,text:c}}),m=C(e,`g`,{"data-scale-ref":`moon-earth`}),S=C(e,`rect`,{rx:`8`,ry:`8`,fill:`rgba(10, 13, 20, 0.78)`,stroke:`rgba(255, 255, 255, 0.22)`,"stroke-width":`1`}),E=C(e,`circle`,{fill:`rgba(255, 240, 210, 0.14)`,stroke:`#f3f6fb`,"stroke-width":`1.25`,"stroke-dasharray":`3 2`}),D=C(e,`text`,{fill:`#f3f6fb`,"font-size":`11`,"dominant-baseline":`central`});D.textContent=`0.5° Moon (true scale)`;let O=C(e,`circle`,{fill:`rgba(116, 185, 255, 0.22)`,stroke:`#8ec8ff`,"stroke-width":`1.25`}),k=C(e,`text`,{fill:`#dbeafe`,"font-size":`11`,"dominant-baseline":`central`});k.textContent=c.zenithEarthAngularRad>=2e-4?`Earth at zenith (${h(c.zenithEarthAngularRad)})`:`Earth at zenith (${h(c.zenithEarthAngularRad)} · ${g(c.circumferenceEarths)}×)`,m.append(S,E,D,O,k),f.append(m);let A=e.createElement(`div`);A.className=`aw-scale-guide-bar`,A.dataset.scaleGuide=`bar`;let j=e.createElement(`span`);j.className=`aw-scale-guide-summary`,j.textContent=c.headline;let M=e.createElement(`button`);M.type=`button`,M.className=`aw-scale-guide-btn`,M.dataset.action=`toggle-scale-guide`,M.setAttribute(`aria-pressed`,`true`),M.setAttribute(`aria-label`,`Toggle scale comparator overlay (V)`),M.textContent=`Scale (V)`,A.append(j,M);let N=()=>{let t=e.documentElement?.classList?.contains(`aw-clean`)===!0||e.body?.classList?.contains(`aw-clean`)===!0;if(!t&&typeof e.querySelector==`function`)try{t=e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null}catch{t=!1}let n=u&&!t;f.style.display=n?``:`none`,A.hidden=t,M.setAttribute(`aria-pressed`,String(u)),j.hidden=!u},P=e=>{let t=!!e;if(u===t)N();else{u=t,N();try{n?.(u)}catch{}}},F=()=>{P(!u)};M.addEventListener(`click`,F),e.body?.append?.(f,A),N();let I={x:0,y:0,visible:!1},L={x:0,y:0,visible:!1},R={x:0,y:0,visible:!1},z=t&&typeof t==`object`&&!Array.isArray(t)?t:null,B=z&&Number.isFinite(z.widthM)&&z.widthM>0?.5*z.widthM:0,V=z&&Number.isFinite(z.radiusM)&&z.radiusM>0?z.radiusM:0;return{svg:f,toggleButton:M,summaryBar:A,isVisible:()=>u,setVisible:P,toggle:()=>(P(!u),u),update:(e,t,n)=>{if(s||(N(),f.style.display===`none`||!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||!Number.isFinite(n)||!(t>0)||!(n>0)))return;let r=Number.isFinite(e.yawRad)?e.yawRad:0,i=Number.isFinite(e.pitchRad)?e.pitchRad:0,l=Number.isFinite(e.uM)?e.uM:0,u=e.fovYRad??o,m=Number.isFinite(u)&&u>0&&u<Math.PI?u:o,h=`${Math.round(r*2e3)}:${Math.round(i*2e3)}:${Math.round(l)}:${Math.round(m*1e3)}:${t}x${n}`;if(h===d)return;d=h,f.setAttribute(`viewBox`,`0 0 ${t} ${n}`);let g=Math.max(2.5,Math.min(36,b(.5*a,m,n))),_=b(.5*c.zenithEarthAngularRad,m,n),v=Math.max(2,Math.min(36,_)),C=Math.max(g,v,10),w=Math.max((D.textContent??``).length,(k.textContent??``).length),T=Math.max(0,Math.min(t-24,Math.max(240,Math.ceil(w*6.4)+C*2+38))),A=14+C,j=A+C*2+10,M=j+C+12,P=Math.max(12,Math.round(t-T-14)),F=Math.max(88,Math.round(n-M-54));S.setAttribute(`x`,String(P)),S.setAttribute(`y`,String(F)),S.setAttribute(`width`,String(T)),S.setAttribute(`height`,String(M));let z=P+14+C;E.setAttribute(`cx`,String(z)),E.setAttribute(`cy`,String(F+A)),E.setAttribute(`r`,g.toFixed(2)),D.setAttribute(`x`,String(z+C+10)),D.setAttribute(`y`,String(F+A)),O.setAttribute(`cx`,String(z)),O.setAttribute(`cy`,String(F+j)),O.setAttribute(`r`,v.toFixed(2)),k.setAttribute(`x`,String(z+C+10)),k.setAttribute(`y`,String(F+j));let H=-999;for(let e=0;e<p.length;e++){let a=p[e];if(!a)continue;let{tick:o}=a,[s,c,u]=x(V,o.phiRad,o.side,-l);if(y(s,c,u,r,i,m,t,n,I),!I.visible){a.group.setAttribute(`visibility`,`hidden`);continue}let[d,f,h]=x(V,o.phiRad,o.side,-B-l),[g,_,v]=x(V,o.phiRad,o.side,B-l);y(d,f,h,r,i,m,t,n,L),y(g,_,v,r,i,m,t,n,R);let b=L.visible?L.x:I.x-10,S=L.visible?L.y:I.y,C=R.visible?R.x:I.x+10,w=R.visible?R.y:I.y,E=C-b,D=w-S,O=Math.hypot(E,D);O<12&&(b=I.x-6,C=I.x+6,S=I.y,w=I.y);let k=O>.001?-D/O:0,A=O>.001?E/O:1;a.bar.setAttribute(`x1`,b.toFixed(1)),a.bar.setAttribute(`y1`,S.toFixed(1)),a.bar.setAttribute(`x2`,C.toFixed(1)),a.bar.setAttribute(`y2`,w.toFixed(1)),a.capL.setAttribute(`x1`,(b-k*4).toFixed(1)),a.capL.setAttribute(`y1`,(S-A*4).toFixed(1)),a.capL.setAttribute(`x2`,(b+k*4).toFixed(1)),a.capL.setAttribute(`y2`,(S+A*4).toFixed(1)),a.capR.setAttribute(`x1`,(C-k*4).toFixed(1)),a.capR.setAttribute(`y1`,(w-A*4).toFixed(1)),a.capR.setAttribute(`x2`,(C+k*4).toFixed(1)),a.capR.setAttribute(`y2`,(w+A*4).toFixed(1));let j=Math.max(80,t-24),N=Math.min(j,Math.max(124,o.label.length*6.4+14)),z=Math.max(b,C)+16;z+N>t-12&&(z=Math.min(b,C)-16-N),z=Math.max(12,Math.min(Math.max(12,t-12-N),z));let U=Math.max(88,Math.min(n-32,I.y-10));Math.abs(U-H)<22&&(U=Math.max(88,Math.min(n-32,H+22))),z<P+T+8&&z+N>P-8&&U<F+M+6&&U+20>F-6&&(z=Math.max(12,Math.min(b,C)-16-N)),H=U,a.stem.setAttribute(`x1`,I.x.toFixed(1)),a.stem.setAttribute(`y1`,I.y.toFixed(1)),a.stem.setAttribute(`x2`,(z>I.x?z:z+N).toFixed(1)),a.stem.setAttribute(`y2`,(U+10).toFixed(1)),a.pill.setAttribute(`x`,z.toFixed(1)),a.pill.setAttribute(`y`,U.toFixed(1)),a.pill.setAttribute(`width`,N.toFixed(1)),a.text.setAttribute(`x`,(z+7).toFixed(1)),a.text.setAttribute(`y`,(U+10).toFixed(1)),a.group.setAttribute(`visibility`,`visible`)}},destroy(){if(!s){s=!0;try{M.removeEventListener(`click`,F)}catch{}try{f.remove()}catch{}try{A.remove()}catch{}if(r)try{let e=Number.parseInt(r.dataset.refCount??`1`,10),t=Math.max(0,(Number.isFinite(e)?e:1)-1);t===0?r.remove():r.dataset.refCount=String(t)}catch{}}}}}var D=Math.PI/180;function O(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`TEXTAREA`||n===`SELECT`)return!0;if(n===`INPUT`){let e=typeof t.type==`string`?t.type.toLowerCase():``;return e!==`button`&&e!==`checkbox`&&e!==`radio`&&e!==`range`&&e!==`submit`&&e!==`reset`&&e!==`file`&&e!==`image`&&e!==`color`&&e!==`hidden`}if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`||e===`spinbutton`)return!0;let n=t.getAttribute(`contenteditable`);if(n!==null&&n!==`false`)return!0}catch{}if(typeof t.closest==`function`)try{if(t.closest(`[contenteditable]:not([contenteditable="false"])`))return!0}catch{}return!1}function k(e){if(e)try{e()}catch{}}function A(e,t){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(O(t[e]??null))return!0}}catch{}if(O(e.target)||O(t?.activeElement??null))return!0;if(typeof t?.querySelector==`function`)try{if(t.querySelector(`dialog[open]`)!==null||t.querySelector(`[aria-modal="true"]:not([hidden])`)!==null||t.querySelector(`.aw-ui.aw-clean`)!==null||t.querySelector(`.aw-clean`)!==null)return!0}catch{}return!!(t?.documentElement?.classList?.contains(`aw-clean`)||t?.body?.classList?.contains(`aw-clean`))}function j(e){if(typeof e!=`string`||!e)return!1;try{return new URLSearchParams(e).get(`benchShot`)===`1`}catch{return!1}}function M(t,n=document){let r=n.defaultView??globalThis,i;try{i=r.location?.search}catch{i=void 0}if(j(i))return()=>{};let a=!1,o=null,s=0,c=!1,l=t.address?.look?.[0],u=t.address?.look?.[1],d=Number.isFinite(l)?l*D:0,f=Number.isFinite(u)?u*D:0,p=0,m,h,g=()=>{try{return!!n.hidden}catch{return!1}},_=()=>{let e=s;s=0,e&&typeof r?.cancelAnimationFrame==`function`&&k(()=>r.cancelAnimationFrame(e))},v=()=>{if(!a&&c&&s===0&&o?.isVisible()&&!g()&&typeof r?.requestAnimationFrame==`function`)try{s=r.requestAnimationFrame(C)}catch{s=0}},y=()=>{!a&&c&&(g()?_():o?.isVisible()&&(x(),v()))},b=e=>{!a&&o&&e?.code===`KeyV`&&(A(e,n)||(e.preventDefault(),o.toggle()))},x=()=>{if(a||!o)return;let e=null;try{e=t.readLiveView?.()??null}catch{e=null}let i=e&&Array.isArray(e.look)&&Number.isFinite(e.look[0])?e.look[0]:d,s=e&&Array.isArray(e.look)&&Number.isFinite(e.look[1])?e.look[1]:f,c=e?.pos&&Number.isFinite(e.pos.u)?e.pos.u:p,l=Number.isFinite(r?.innerWidth)&&r.innerWidth>0?r.innerWidth:n.documentElement?.clientWidth||0,u=Number.isFinite(r?.innerHeight)&&r.innerHeight>0?r.innerHeight:n.documentElement?.clientHeight||0;o.update({yawRad:i,pitchRad:s,uM:c},l,u)},S=(t,r)=>{k(()=>o?.destroy()),o=E(n,t,n=>{try{e.event(`scale_guide.toggle`,{on:n,ringClass:t.ringClass})}catch{}n?(x(),v()):_()}),r||o.setVisible(!1),x(),r?v():_()},C=()=>{s=0,a||!o?.isVisible()||g()||(x(),v())};return t.started.then(e=>{if(!a&&e&&t.spec){if(c=!0,S(t.spec,!0),t.sim&&typeof t.sim.on==`function`)try{m=t.sim.on(`view`,e=>{!a&&e&&(Array.isArray(e.look)&&(Number.isFinite(e.look[0])&&(d=e.look[0]),Number.isFinite(e.look[1])&&(f=e.look[1])),e.pos&&Number.isFinite(e.pos.u)&&(p=e.pos.u))})}catch{m=void 0}try{h=t.onRingChange?.(e=>{if(a||!e?.spec)return;let t=!o||o.isVisible();S(e.spec,t)})}catch{h=void 0}typeof r?.addEventListener==`function`&&k(()=>r.addEventListener(`keydown`,b)),typeof n.addEventListener==`function`&&k(()=>n.addEventListener(`visibilitychange`,y)),v()}}).catch(()=>{}),()=>{if(a)return;a=!0,_(),typeof r?.removeEventListener==`function`&&k(()=>r.removeEventListener(`keydown`,b)),typeof n.removeEventListener==`function`&&k(()=>n.removeEventListener(`visibilitychange`,y));let e=h;h=void 0,k(e);let t=m;m=void 0,k(t);let i=o;o=null,k(()=>i?.destroy())}}export{M as attachScaleGuide};