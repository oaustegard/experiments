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
import{H as e,Kn as t,W as n,Wn as r,gn as i,st as a,un as o}from"./frame-yield-Ci6ZZjFz.js";import{Bt as s,Ft as c,Gn as l,Ht as u,It as d,Lt as f,Nt as p,Pt as m,Qn as h,Rt as g,Vt as _,Yn as v,Zn as y,zt as b}from"./src-B7L4aCzj.js";import{f as x,it as ee,lt as S,ot as te,st as ne,tt as re}from"./src-CBSex7a3.js";import{t as ie}from"./shared-ring-context-SybA1S2w.js";var ae=`arcward:dig-salvage-yield`,oe=`Aim at ground & press Q (or Apply) to carve · switch Dig/Fill/Flatten/Smooth · -/+ size · Undo · Esc closes`,C={},se={"ring-v1":{flavorLabel:`Loam & Ring Basalt`,soilDepthM:2.5,midStratum:`soil`,deepBasaltDepthM:6,alloyDepthM:18,yieldScale:{soil:1,basalt:1,calcite:1,builderAlloy:1}},"archipelago-v1":{flavorLabel:`Coral Sand & Volcanic Tuff`,soilDepthM:2.2,midStratum:`calcite`,deepBasaltDepthM:7,alloyDepthM:18,yieldScale:{soil:.9,basalt:1.1,calcite:1.25,builderAlloy:1}},"canyon-rift-v1":{flavorLabel:`Red Sandstone & Rift Basalt`,soilDepthM:1.8,midStratum:`basalt`,deepBasaltDepthM:5,alloyDepthM:18,yieldScale:{soil:.85,basalt:1.2,calcite:.95,builderAlloy:1.1}},"alpine-fjord-v1":{flavorLabel:`Glacial Till & Granite Bedrock`,soilDepthM:2,midStratum:`basalt`,deepBasaltDepthM:5.5,alloyDepthM:18,yieldScale:{soil:.9,basalt:1.25,calcite:.9,builderAlloy:1.05}},"terraced-garden-v1":{flavorLabel:`Rich Terraced Loam`,soilDepthM:4,midStratum:`soil`,deepBasaltDepthM:7.5,alloyDepthM:18,yieldScale:{soil:1.35,basalt:.85,calcite:1,builderAlloy:.95}},"volcanic-caldera-v1":{flavorLabel:`Ash Tephra & Caldera Basalt`,soilDepthM:1.5,midStratum:`basalt`,deepBasaltDepthM:4.5,alloyDepthM:17.5,yieldScale:{soil:.75,basalt:1.4,calcite:.85,builderAlloy:1.2}},"coral-atoll-v1":{flavorLabel:`Reef Limestone & Calcite`,soilDepthM:2,midStratum:`calcite`,deepBasaltDepthM:8,alloyDepthM:18,yieldScale:{soil:.9,basalt:.85,calcite:1.4,builderAlloy:.95}},"desert-dunes-v1":{flavorLabel:`Aeolian Sand & Sandstone`,soilDepthM:3,midStratum:`calcite`,deepBasaltDepthM:7.5,alloyDepthM:18,yieldScale:{soil:1.15,basalt:.95,calcite:1.1,builderAlloy:1}},"glacial-icecap-v1":{flavorLabel:`Permafrost & Polar Basalt`,soilDepthM:2.2,midStratum:`basalt`,deepBasaltDepthM:5.5,alloyDepthM:18,yieldScale:{soil:.8,basalt:1.2,calcite:.95,builderAlloy:1.1}},"fist-of-god-v1":{flavorLabel:`Shocked Impact Breccia`,soilDepthM:1.4,midStratum:`basalt`,deepBasaltDepthM:4,alloyDepthM:16.5,yieldScale:{soil:.7,basalt:1.35,calcite:.9,builderAlloy:1.35}},"karst-towers-v1":{flavorLabel:`Tower Karst Limestone`,soilDepthM:2.5,midStratum:`calcite`,deepBasaltDepthM:9,alloyDepthM:18,yieldScale:{soil:.95,basalt:.9,calcite:1.35,builderAlloy:1}},"braided-delta-v1":{flavorLabel:`Alluvial River Silt`,soilDepthM:4.2,midStratum:`soil`,deepBasaltDepthM:8,alloyDepthM:18,yieldScale:{soil:1.35,basalt:.85,calcite:.95,builderAlloy:.95}},"mesa-buttes-v1":{flavorLabel:`Caprock Shale & Basalt`,soilDepthM:2,midStratum:`basalt`,deepBasaltDepthM:5.5,alloyDepthM:18,yieldScale:{soil:.85,basalt:1.25,calcite:1.05,builderAlloy:1.05}},"basalt-columns-v1":{flavorLabel:`Columnar Flood Basalt`,soilDepthM:1.5,midStratum:`basalt`,deepBasaltDepthM:4,alloyDepthM:17.5,yieldScale:{soil:.75,basalt:1.45,calcite:.8,builderAlloy:1.15}},"salt-flats-v1":{flavorLabel:`Evaporite Crust & Calcite`,soilDepthM:1.8,midStratum:`calcite`,deepBasaltDepthM:7.5,alloyDepthM:18,yieldScale:{soil:.85,basalt:.9,calcite:1.45,builderAlloy:1.05}},"cloud-forest-v1":{flavorLabel:`Tepui Humus & Quartzite`,soilDepthM:3.6,midStratum:`soil`,deepBasaltDepthM:7,alloyDepthM:18,yieldScale:{soil:1.3,basalt:1,calcite:.95,builderAlloy:1}},"badlands-hoodoos-v1":{flavorLabel:`Banded Ochre Clay & Basalt`,soilDepthM:2.2,midStratum:`basalt`,deepBasaltDepthM:5.5,alloyDepthM:18,yieldScale:{soil:.9,basalt:1.2,calcite:1.1,builderAlloy:1.1}},"glacial-lagoons-v1":{flavorLabel:`Moraine Gravel & Outwash`,soilDepthM:2.6,midStratum:`basalt`,deepBasaltDepthM:6.5,alloyDepthM:18,yieldScale:{soil:.95,basalt:1.15,calcite:1,builderAlloy:1}},"sea-stacks-v1":{flavorLabel:`Chalk & Marine Calcite`,soilDepthM:2.5,midStratum:`calcite`,deepBasaltDepthM:9,alloyDepthM:18,yieldScale:{soil:.9,basalt:.9,calcite:1.45,builderAlloy:1}},"limestone-cenotes-v1":{flavorLabel:`Karst Limestone Aquifer`,soilDepthM:2.5,midStratum:`calcite`,deepBasaltDepthM:9.5,alloyDepthM:18,yieldScale:{soil:.95,basalt:.85,calcite:1.45,builderAlloy:1.05}},"mangrove-deltas-v1":{flavorLabel:`Peat Silt & Tidal Clay`,soilDepthM:4.5,midStratum:`soil`,deepBasaltDepthM:8.5,alloyDepthM:18,yieldScale:{soil:1.45,basalt:.8,calcite:1.05,builderAlloy:.95}},"obsidian-steppes-v1":{flavorLabel:`Obsidian Glass & Basalt`,soilDepthM:1.6,midStratum:`basalt`,deepBasaltDepthM:4.2,alloyDepthM:17,yieldScale:{soil:.7,basalt:1.45,calcite:.85,builderAlloy:1.3}},"bioluminescent-fjords-v1":{flavorLabel:`Glacial Gneiss & Phosphor Silt`,soilDepthM:2.1,midStratum:`basalt`,deepBasaltDepthM:5.2,alloyDepthM:18,yieldScale:{soil:.9,basalt:1.25,calcite:1.1,builderAlloy:1.1}},"redwood-calderas-v1":{flavorLabel:`Redwood Humus & Caldera Tuff`,soilDepthM:4.1,midStratum:`soil`,deepBasaltDepthM:7.2,alloyDepthM:17.5,yieldScale:{soil:1.4,basalt:1.15,calcite:.9,builderAlloy:1.1}},"oneill-habitat-v1":{flavorLabel:`Engineered Cylinder Soil`,soilDepthM:3.5,midStratum:`soil`,deepBasaltDepthM:7,alloyDepthM:18,yieldScale:{soil:1.25,basalt:1,calcite:1,builderAlloy:1.1}},"oneill-banded-v1":{flavorLabel:`Land-Strip Soil (Glass Hull Guarded)`,soilDepthM:3.5,midStratum:`soil`,deepBasaltDepthM:7,alloyDepthM:18,yieldScale:{soil:1.25,basalt:1,calcite:1,builderAlloy:1.15}}};Object.freeze(Object.keys(se));var w=128;function T(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function ce(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:null,n=T(typeof t?.generator==`string`?t.generator:i).trim().slice(0,w).toLowerCase();if(Object.hasOwn(se,n)){let e=se[n];if(e)return{generatorId:n,...e}}return{generatorId:n||`ring-v1`,flavorLabel:`Loam & Ring Basalt`,soilDepthM:2.5,midStratum:`soil`,deepBasaltDepthM:6,alloyDepthM:18,yieldScale:{soil:1,basalt:1,calcite:1,builderAlloy:1}}}var le=.04,E=4/3*Math.PI;function D(e,t,n){return Math.max(t,Math.min(n,e))}function O(e,n){if(!e||typeof e!=`object`)return null;let i=Number.isFinite(e.ts0)?e.ts0:NaN,a=Number.isFinite(e.s)?e.s:NaN;if(!Number.isFinite(i)||!Number.isFinite(a))return null;let o=r(e);if(Number.isFinite(o)){let e=t(o,n);return Number.isFinite(e)?e===0?0:e:null}let s=n/64;if(!Number.isFinite(s)||s<=0)return null;let c=t(t(i,s)*64+t(a,n),n);return Number.isFinite(c)?c===0?0:c:null}function ue(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=typeof e.generator==`string`&&e.generator.trim().toLowerCase()===`oneill-banded-v1`,n=e.bands;if(typeof n!=`number`||!Number.isFinite(n))return t?3:0;if(n<2)return 0;let r=Math.floor(n);return r%2==0?Math.min(12,Math.floor(r/2)):Math.min(12,r)}function de(e,n,r=0,i=le){if(!e||typeof e!=`object`||Array.isArray(e)||!n||typeof n!=`object`)return!1;let a=ue(e),o=e.circumferenceM;if(a<=0||!Number.isFinite(o)||o<=0)return!1;let s=Number.isFinite(r)&&r>0?r:0,c=(Number.isFinite(i)?D(i,0,.25):le)+D(s/o*a,0,.2),l=O(n,o);if(l===null)return!1;let u=l/o,d=t(u*a,1);return d>=.5-c||d<c}function k(e,t){let n=Number.isFinite(t)?Math.max(0,t):0,r=ce(e);return n>=r.alloyDepthM?`builder-alloy`:n<r.soilDepthM?`soil`:r.midStratum===`calcite`?n>=r.deepBasaltDepthM?`basalt`:`calcite`:n>=r.deepBasaltDepthM||r.midStratum===`basalt`?`basalt`:`soil`}function fe(e,t,n,r,i,a){let o=e&&typeof e==`object`&&!Array.isArray(e)?e:null,s={ts0:n&&typeof n==`object`&&Number.isFinite(n.ts0)?n.ts0:0,s:n&&typeof n==`object`&&Number.isFinite(n.s)?n.s:0,u:n&&typeof n==`object`&&Number.isFinite(n.u)?n.u:0,h:n&&typeof n==`object`&&Number.isFinite(n.h)?n.h:0},c=Number.isFinite(r)?r:s.h,l=Math.max(0,c-s.h),u=ce(o),d=k(o,l),f=D(Number.isFinite(i)?i:2,.5,8),p=D(Number.isFinite(a)?a:.75,.05,1),m=e=>{let t=Math.round(e*10)/10;return t===0?0:t},h=m(E*f*f*f*p*.25),g=o?.condition===`failing`?1.5:o?.condition===`weathered`?1.2:.85,_=0,v=0,y=0,b=0;switch(d){case`soil`:_=m(h*1.1*u.yieldScale.soil),v=m(h*.15*u.yieldScale.basalt);break;case`calcite`:y=m(h*.9*u.yieldScale.calcite),v=m(h*.55*u.yieldScale.basalt),b=m(h*.1*g*u.yieldScale.builderAlloy);break;case`basalt`:v=m(h*1.25*u.yieldScale.basalt),y=m(h*.2*u.yieldScale.calcite),b=m(h*.25*g*u.yieldScale.builderAlloy);break;case`builder-alloy`:v=m(h*.5*u.yieldScale.basalt),y=m(h*.25*u.yieldScale.calcite),b=m(h*.9*g*u.yieldScale.builderAlloy)}return{ringKey:typeof t==`string`?t:``,stratum:d,depthBelowSurfaceM:m(l),excavatedVolumeM3:h,soil:_,basalt:v,calcite:y,builderAlloy:b,pos:s}}function pe(t,r,i){if(!i||!t||!r||t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||t.ctrlKey||t.metaKey||t.altKey||t.shiftKey||t.key!==`Escape`)return!1;let a;if(typeof t.composedPath==`function`)try{a=t.composedPath()[0]??void 0}catch{a=void 0}if(n(a??t.target,C)||n(r.activeElement,C)||e(r)||r.documentElement?.classList?.contains(`aw-clean`)||r.body?.classList?.contains(`aw-clean`))return!1;if(typeof r.querySelector==`function`)try{if(r.querySelector(`[aria-modal="true"]:not([hidden])`)!==null||r.querySelector(`.aw-ui.aw-clean`)!==null)return!1}catch{return!1}return!0}var me=256,A=256;function j(e){return typeof e==`string`&&e.length>0&&e.length<=me}function M(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function N(e){if(!e||typeof e!=`object`||Array.isArray(e))return!1;let t=e,n=M(t,`ts0`),r=M(t,`s`),i=M(t,`u`),a=M(t,`h`);return typeof n==`number`&&Number.isFinite(n)&&typeof r==`number`&&Number.isFinite(r)&&typeof i==`number`&&Number.isFinite(i)&&typeof a==`number`&&Number.isFinite(a)}function P(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=M(t,`key`);if(typeof n!=`string`||n.length===0||n.length>A)return null;let r=M(t,`origin`);if(!N(r))return null;let i=M(t,`size`);if(typeof i!=`number`||!Number.isInteger(i)||i<3||i>66)return null;let a=M(t,`pad`);if(typeof a!=`number`||!Number.isInteger(a)||a<1||a>4)return null;let o=M(t,`voxelSizeM`);if(typeof o!=`number`||!Number.isFinite(o)||o<=0)return null;let s=M(t,`sdf`),c=M(t,`material`);if(!(s instanceof Int8Array||s instanceof Float32Array)||!(c instanceof Uint8Array))return null;let l=i*i*i;if(s.length<l||c.length<l)return null;let u=M(t,`foundationMaterialId`),d=typeof u==`number`&&Number.isInteger(u)?u:void 0;return{key:n,origin:{ts0:r.ts0,s:r.s,u:r.u,h:r.h},size:i,pad:a,voxelSizeM:o,positiveIsSolid:M(t,`positiveIsSolid`)!==!1,...d===void 0?{}:{foundationMaterialId:d},sdf:s,material:c}}function F(e){return typeof ArrayBuffer<`u`&&e instanceof ArrayBuffer}function he(e){let t=e&&typeof e==`object`&&typeof e.postMessage==`function`?e:null,n=!t,r=(e,r)=>{if(!n&&t)try{r&&r.length>0?t.postMessage(e,r):t.postMessage(e)}catch{}};return{syncChunks(e,t,i=[]){if(n||!j(e))return;let a=Array.isArray(t)?t:[],o=Array.isArray(i)?i:[];if(a.length===0&&o.length===0)return;let s=[],c=new Set;for(let e=0;e<a.length;e++){let t=P(a[e]);if(!t)continue;let n=t.sdf.slice(),r=t.material.slice();F(n.buffer)&&c.add(n.buffer),F(r.buffer)&&c.add(r.buffer),s.push({key:t.key,origin:t.origin,size:t.size,pad:t.pad,voxelSizeM:t.voxelSizeM,positiveIsSolid:t.positiveIsSolid,...t.foundationMaterialId===void 0?{}:{foundationMaterialId:t.foundationMaterialId},sdf:n,material:r})}let l=[];for(let e=0;e<o.length;e++){let t=o[e];typeof t==`string`&&t.length>0&&t.length<=A&&l.push(t)}(s.length!==0||l.length!==0)&&r({type:`syncChunks`,ringKey:e,upserts:s,removals:l},[...c])},setDebugSeamOverlay(e,t){(t===void 0||j(t))&&r(t===void 0?{type:`setSeamOverlay`,enabled:!!e}:{type:`setSeamOverlay`,ringKey:t,enabled:!!e})},clear(e){(e===void 0||j(e))&&r(e===void 0?{type:`clear`}:{type:`clear`,ringKey:e})},close(){if(!n){n=!0;try{t?.close?.()}catch{}}}}}var I=`arcward-digging`,L=`rings`,R=1500,z=new Set([`dig`,`fill`,`flatten`,`smooth`]),B=1e9,V=256,H=new TextEncoder;function U(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function W(e){let t=typeof e==`string`?e.slice(0,V):``,n=2166136261,r=2654435769;for(let e=0;e<t.length;e++){let i=t.charCodeAt(e);n=Math.imul(n^i,16777619)>>>0,r=Math.imul(r^i+e,2246822507)>>>0}return`${n.toString(16).padStart(8,`0`)}${r.toString(16).padStart(8,`0`)}.json`}function G(){try{let e=globalThis.navigator?.storage;return e&&typeof e.getDirectory==`function`?()=>e.getDirectory():null}catch{return null}}function ge(){try{return globalThis.indexedDB??null}catch{return null}}function _e(){return typeof globalThis.addEventListener==`function`?globalThis:null}function K(e,t,n){return Math.max(t,Math.min(n,e))}function q(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=U(t,`kind`);if(typeof n!=`string`||!z.has(n))return null;let r=U(t,`centre`);if(!r||typeof r!=`object`||Array.isArray(r))return null;let i=r,a=U(i,`ts0`),o=U(i,`s`),s=U(i,`u`),c=U(i,`h`);if(typeof a!=`number`||typeof o!=`number`||typeof s!=`number`||typeof c!=`number`||!Number.isFinite(a)||!Number.isFinite(o)||!Number.isFinite(s)||!Number.isFinite(c)||Math.abs(a)>2**53-1||Math.abs(o)>2**53-1||Math.abs(s)>B||Math.abs(c)>B)return null;let l=U(t,`radiusM`);if(typeof l!=`number`||!Number.isFinite(l)||l<=0)return null;let u=K(l,f,8),d,p=U(t,`strength`);if(p!==void 0){if(typeof p!=`number`||!Number.isFinite(p)||p<=0)return null;d=K(p,g,1)}let m={ts0:a,s:o,u:s,h:c};switch(n){case`dig`:return{kind:`dig`,centre:m,radiusM:u,...d===void 0?{}:{strength:d}};case`smooth`:return{kind:`smooth`,centre:m,radiusM:u,...d===void 0?{}:{strength:d}};case`flatten`:{let e=U(t,`targetHM`);return typeof e!=`number`||!Number.isFinite(e)||Math.abs(e)>B?null:{kind:`flatten`,centre:m,radiusM:u,targetHM:e,...d===void 0?{}:{strength:d}}}case`fill`:{let e=U(t,`material`);return typeof e!=`number`||!Number.isInteger(e)||e<0||e>254?null:{kind:`fill`,centre:m,radiusM:u,material:e,...d===void 0?{}:{strength:d}}}}}function ve(e){if(!e||typeof e!=`object`||Array.isArray(e))return;let t=e,n={},r=U(t,`kind`);typeof r==`string`&&z.has(r)&&(n.kind=r);let i=U(t,`radiusM`);typeof i==`number`&&Number.isFinite(i)&&(n.radiusM=K(i,f,8));let a=U(t,`strength`);typeof a==`number`&&Number.isFinite(a)&&(n.strength=K(a,g,1));let o=U(t,`fillMaterial`);return typeof o==`number`&&Number.isInteger(o)&&o>=0&&o<=254&&(n.fillMaterial=o),Object.keys(n).length>0?n:void 0}function J(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||typeof t!=`string`||t.length===0||t.length>V)return null;let n=e;if(U(n,`version`)!==1)return null;let r=U(n,`ringKey`);if(typeof r!=`string`||r!==t)return null;let i=U(n,`entries`);if(!Array.isArray(i))return null;let a=[],o=Math.max(0,i.length-512);for(let e=o;e<i.length;e++){let t=i[e];if(!t||typeof t!=`object`||Array.isArray(t))return null;let n=t,r=q(U(n,`op`));if(!r)return null;let o=U(n,`seq`),s=typeof o==`number`&&Number.isSafeInteger(o)&&o>0?o:a.length+1,c=U(n,`tick`),l=typeof c==`number`&&Number.isFinite(c)&&c>=0?Math.trunc(c):0;a.push({seq:s,tick:l,op:r})}let s=U(n,`updatedAtMs`),c=typeof s==`number`&&Number.isFinite(s)&&s>=0?s:0,l=ve(U(n,`tool`));return{version:1,ringKey:t,updatedAtMs:c,...l===void 0?{}:{tool:l},entries:a}}function Y(e,t,n){try{o.count(`dig.store.rejected`,1),o.event(`dig.store.rejected`,{reason:t.reason})}catch{}try{n?.(e,t)}catch{}}function ye(e={}){let t=e.debounceMs!==void 0&&Number.isFinite(e.debounceMs)?Math.max(0,e.debounceMs):R,n=e.getOpfsRoot===void 0?G():e.getOpfsRoot,r=e.indexedDB===void 0?ge():e.indexedDB,i=e.dbName??`arcward-digging-v1`,a=e.eventTarget===void 0?_e():e.eventTarget,o=new Map,s=new Map,c,l=null,u=!1,d=n===null?r===null?`memory`:`idb`:`opfs`,f=null,p=null,m=n===null,h=null,g=null,_=r===null,v=()=>m||u||n===null?Promise.resolve(null):f===null?(p===null&&(p=n().then(e=>e.getDirectoryHandle(I,{create:!0})).then(e=>u?null:(f=e,p=null,d=`opfs`,e)).catch(()=>(m=!0,f=null,p=null,d=_?`memory`:`idb`,null))),p):Promise.resolve(f),y=()=>_||u||r===null?Promise.resolve(null):h===null?(g===null&&(g=new Promise(e=>{let t;try{t=r.open(i,1)}catch{_=!0,g=null,d=`memory`,e(null);return}t.onupgradeneeded=()=>{try{let e=t.result;e.objectStoreNames.contains(`rings`)||e.createObjectStore(L,{keyPath:`ringKey`})}catch{}},t.onsuccess=()=>{let n=t.result;u?(n.close(),e(null)):(n.onversionchange=()=>{n.close(),h===n&&(h=null),g=null},n.onclose=()=>{h===n&&(h=null),g=null},h=n,g=null,m&&(d=`idb`),e(n))},t.onerror=()=>{_=!0,g=null,d=`memory`,e(null)},t.onblocked=()=>{g=null,e(null)}})),g):Promise.resolve(h),b=async e=>{let t=await v();if(!t)return!1;try{for(let n of e){if(u)return!1;let e=await t.getFileHandle(W(n.ringKey),{create:!0});if(u)return!1;let r=await e.createWritable();try{if(u)return!1;await r.write(JSON.stringify(n))}finally{await r.close()}}return!0}catch{return m=!0,f=null,d=_?`memory`:`idb`,!1}},x=(e,t)=>new Promise(n=>{try{let r=e.transaction(L,`readwrite`),i=r.objectStore(L);for(let e of t)i.put({version:1,ringKey:e.ringKey,save:e});r.oncomplete=()=>n(!0),r.onerror=()=>n(!1),r.onabort=()=>n(!1)}catch{n(!1)}}),ee=async()=>{for(;s.size>0&&!u;){let e=[...s.values()];s.clear();for(let t of e)o.set(t.ringKey,t);if(m||!await b(e)){if(!_){let t=h??await y();if(t!==null&&await x(t,e))continue}d=`memory`}}},S=()=>(c!==void 0&&(clearTimeout(c),c=void 0),l?l.then(()=>s.size>0&&!u?S():void 0):s.size===0?Promise.resolve():(l=ee().finally(()=>{l=null}),l)),te=()=>{S()};try{a?.addEventListener?.(`pagehide`,te)}catch{}return{async load(t){if(u||typeof t!=`string`||t.length===0||t.length>V)return null;let n=s.get(t);if(n!==void 0)return n;if(!m){let n=await v();if(u)return null;if(n!==null){let r=null;try{r=await(await(await n.getFileHandle(W(t),{create:!1})).getFile()).text()}catch(e){if((e instanceof Error?e.name:``)===`NotFoundError`)return o.get(t)??null;m=!0,f=null,d=_?`memory`:`idb`}if(r!==null){if(r.length>1048576||H.encode(r).byteLength>1048576)return Y(t,{reason:`parse-error`},e.onRejected),null;let n;try{n=JSON.parse(r)}catch{return Y(t,{reason:`parse-error`},e.onRejected),null}let i=J(n,t);return i===null?(Y(t,{reason:`invalid-record`},e.onRejected),null):(o.set(t,i),i)}}}if(!_){let n=await y();if(u)return null;if(n!==null){let r=await new Promise(e=>{try{let r=n.transaction(L,`readonly`),i=r.objectStore(L).get(t);i.onsuccess=()=>e(i.result),i.onerror=()=>e(void 0),r.onabort=()=>e(void 0)}catch{e(void 0)}});if(u)return null;if(r!==void 0){let n=J(typeof r==`object`&&r&&!Array.isArray(r)&&Object.hasOwn(r,`save`)?r.save:r,t);return n===null?(Y(t,{reason:`invalid-record`},e.onRejected),null):(o.set(t,n),n)}}}return o.get(t)??null},save(e){if(u||!e||typeof e!=`object`||Array.isArray(e)||typeof e.ringKey!=`string`||e.ringKey.length===0||e.ringKey.length>V||!Array.isArray(e.entries))return;let n=typeof e.updatedAtMs==`number`&&Number.isFinite(e.updatedAtMs)&&e.updatedAtMs>=0?e.updatedAtMs:0,r={version:1,ringKey:e.ringKey,updatedAtMs:n,...e.tool===void 0?{}:{tool:e.tool},entries:e.entries.length>512?e.entries.slice(e.entries.length-512):e.entries.slice()};s.set(r.ringKey,r),o.set(r.ringKey,r),!m&&f===null&&p===null?v():m&&!_&&h===null&&g===null&&y(),c===void 0&&(c=setTimeout(()=>{c=void 0,S()},t))},flush:S,backend(){return d},dispose(){if(!u){u=!0;try{a?.removeEventListener?.(`pagehide`,te)}catch{}c!==void 0&&(clearTimeout(c),c=void 0),s.clear(),h!==null&&(h.close(),h=null),g=null,f=null,p=null}}}}var be=`arcward:digging-state`,X=`aw-digging-hud-styles`,xe=`
html.aw-clean .aw-digging-hud,
body.aw-clean .aw-digging-hud,
.aw-clean .aw-digging-hud,
body:has(.aw-ui.aw-clean) .aw-digging-hud,
.aw-ui.aw-clean .aw-digging-hud {
  display: none;
}
.aw-digging-live {
  position: fixed;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.aw-digging-hud {
  position: fixed;
  left: 14px;
  bottom: 64px;
  z-index: 12;
  box-sizing: border-box;
  min-width: 230px;
  max-width: min(300px, calc(100vw - 28px));
  overflow-wrap: anywhere;
  padding: 9px 11px;
  border-radius: 10px;
  background: rgba(12, 18, 28, 0.94);
  color: #f0f6fc;
  font: 12px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  border: 1px solid rgba(147, 197, 253, 0.36);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.48);
  backdrop-filter: blur(6px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])), body:has(.aw-toast.aw-show)) > .aw-digging-hud {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) > .aw-digging-hud {
  bottom: 148px;
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) > .aw-digging-hud {
  bottom: 168px;
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) > .aw-digging-hud {
  bottom: 196px;
}
.aw-area .aw-digging-hud {
  position: static;
  left: auto;
  right: auto;
  bottom: auto;
  pointer-events: auto;
  width: 100%;
  max-width: min(300px, calc(100vw - 24px));
}
.aw-digging-hint {
  margin: 0 0 6px;
  font: 500 11px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #cbd5e1;
}
.aw-digging-hud[hidden] {
  display: none;
}
.aw-digging-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.aw-digging-shortcut {
  font-size: 11px;
  color: #cbd5e1;
}
.aw-digging-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.aw-digging-btn {
  appearance: none;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid rgba(147, 197, 253, 0.42);
  background: rgba(20, 34, 56, 0.94);
  color: #f0f6fc;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-digging-btn:hover:not(:disabled) {
  background: rgba(30, 52, 86, 0.96);
  border-color: rgba(125, 211, 252, 0.85);
}
.aw-digging-btn[aria-pressed="true"] {
  background: #0e6f8c;
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-digging-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-digging-btn:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-digging-radius {
  align-self: center;
  min-width: 3.4em;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: #e2e8f0;
}
.aw-digging-strata {
  font: 600 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
  margin-bottom: 4px;
}
.aw-digging-counts {
  font-size: 11px;
  color: #cbd5e1;
  margin-bottom: 3px;
  font-variant-numeric: tabular-nums;
}
.aw-digging-status {
  font-size: 11.5px;
  color: #f8fafc;
}
@media (max-width: 600px) {
  .aw-digging-hud {
    left: 10px;
    right: 10px;
    min-width: 0;
    max-width: calc(100vw - 20px);
  }
  .aw-digging-btn {
    min-height: 32px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-digging-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-digging-hud,
  .aw-digging-strata {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-digging-shortcut,
  .aw-digging-hint,
  .aw-digging-radius,
  .aw-digging-counts,
  .aw-digging-status {
    color: CanvasText;
  }
  .aw-digging-btn,
  .aw-digging-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-digging-btn[aria-pressed="true"],
  .aw-digging-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-digging-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-digging-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Z=new WeakMap;function Se(e){if(!e||typeof e.createElement!=`function`)return!1;let t=e.head??e.documentElement;if(!t||typeof t.appendChild!=`function`)return!1;let n=Z.get(e)??0;if(Z.set(e,n+1),n===0&&(typeof e.getElementById!=`function`||!e.getElementById(`aw-digging-hud-styles`))){let n=e.createElement(`style`);n.id=X,n.textContent=xe,t.appendChild(n)}return!0}function Ce(e){if(!e)return;let t=Z.get(e)??0;t<=0||(t===1?(Z.delete(e),typeof e.getElementById==`function`&&e.getElementById(X)?.remove()):Z.set(e,t-1))}var we=[`dig`,`fill`,`flatten`,`smooth`],Te=.5;function Ee(t,r){if(t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||t.ctrlKey||t.metaKey||t.altKey||t.code!==`KeyQ`)return!0;let i;if(typeof t.composedPath==`function`)try{i=t.composedPath()[0]??void 0}catch{i=void 0}if(n(i??t.target)||n(r?.activeElement)||e(r)||r?.documentElement?.classList?.contains(`aw-clean`)||r?.body?.classList?.contains(`aw-clean`))return!0;if(typeof r?.querySelector==`function`)try{if(r.querySelector(`[aria-modal="true"]:not([hidden])`)!==null||r.querySelector(`.aw-ui.aw-clean`)!==null)return!0}catch{return!1}return!1}function De(e){return!!e&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Oe(e,t,n){typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}function ke(e,t){if(t.applied){let n=e===`dig`?`Excavated`:e===`fill`?`Filled`:e===`flatten`?`Flattened`:`Smoothed`,r=t.dirtyChunks.length,i=`${n} ${r} ${r===1?`chunk`:`chunks`}`;return t.result?.hitFoundation?`${i} (reached unbreakable ring foundation).`:`${i}.`}switch(t.reason){case`no-hit`:return`No terrain within 16 m reach.`;case`out-of-reach`:return`Target is out of 16 m reach.`;case`cadence`:return`Brush cooling down.`;case`no-change`:return t.result?.hitFoundation?`Blocked by unbreakable ring foundation.`:`No terrain change at target.`;case`no-ring`:return`Waiting for ring to finish loading.`;case`disabled`:return`Digging is disabled.`;default:return`Dig edit skipped.`}}function Q(e,t={}){let n=t.doc??(typeof document<`u`?document:void 0),r=t.win??(typeof window<`u`?window:void 0),i=t.nowMs??(()=>Date.now()),g=t.store===void 0,C=t.store??ye(t),se=t.renderSender===void 0&&t.renderPort!=null,w=t.renderSender??(t.renderPort?he(t.renderPort):null),T=v([d]);u(T,!0);let le=i(),E=!1,D=0,O=e.spec,k=O?a(O):``,me,A=null,j,M=[0,0],N=!1,P=!1,F=``,I=null,L=null,R=[],z=1,B=!1,V=null,H=null,U=null,W=null,G=null,ge=null,_e=null,K=null,q=null,ve=!1,J=null,Y=e=>{if(me===e)return A;me=e;try{A=ie(e)}catch{A=null}return A},X=()=>{let t=e.readCurrentView?.()??e.readLiveView?.()??V;if(t&&De(t.pos)){let e=Number.isFinite(t.look?.[0])?t.look[0]:T.view.yaw,n=Number.isFinite(t.look?.[1])?t.look[1]:T.view.pitch;h(T,t.pos,[e,n])}let n=Math.floor(Math.max(0,i()-le)*(l/1e3));n>T.tick&&(T.tick=n)},xe=()=>{let e=s(T),t=b(T);return{active:!!O,ringKey:k,panelOpen:N,seamOverlay:P,tool:{...e.tool},editCount:R.length,undoDepth:e.log.length,editedChunkCount:t?t.store.editedChunkCount:0,volumeByteLength:t?t.store.byteLength:0,totalFoundationHits:e.totalFoundationHits,lastMessage:F,lastReason:I}},Z=()=>{let e=xe();if(H&&(H.textContent=F),U&&(U.hidden=!N),ge&&(ge.textContent=e.tool.kind),_e&&(_e.textContent=`${e.tool.radiusM.toFixed(1)} m`),K&&(K.textContent=`${e.editCount} edits · ${e.editedChunkCount} chunks`),W){let e=ce(O),t=ue(O),n=t>0?` · Option B ${t}L+${t}W Glass Guard`:``;W.textContent=`Strata: ${e.flavorLabel}${n}`}q&&(q.setAttribute(`aria-pressed`,P?`true`:`false`),q.textContent=P?`Seam Grid: On`:`Seam Grid: Off`),G&&(G.textContent=F||`Ready (press Q to dig)`),n&&Oe(n,be,e)},Q=e=>{F=e,t.onStatusMessage?.(e),Z()},$=()=>{if(E||k.length===0)return;B=!1;let e=s(T),t={version:1,ringKey:k,updatedAtMs:Math.max(0,Math.round(i())),tool:{...e.tool},entries:R.slice()};C.save(t)},Ae=e=>{if(E||!O||k.length===0||e.length===0)return;let n=Y(O);if(!n)return;let r=b(T);if(!r){w?.clear(k);let n=[],r=new Set;for(let t=0;t<e.length;t++){let i=e[t],a=te(i.cs,i.cu,i.ch);r.has(a)||(r.add(a),n.push(a))}t.onRenderSync?.({ringKey:k,upserts:[],removals:n});return}let i=new Set,a=[],o=[];for(let t=0;t<e.length;t++){let s=e[t],c=te(s.cs,s.cu,s.ch);i.has(c)||(i.add(c),j=x(n,r.store,s,j,{spanVoxels:16,lod:0}),j.hasEdits?(ne(j.key.cs,M),a.push({key:c,origin:{ts0:M[0],s:M[1],u:j.key.cu*re,h:j.key.ch*re},size:j.size,pad:1,voxelSizeM:ee,positiveIsSolid:!0,foundationMaterialId:n.materialIds.foundation,sdf:j.sdf.slice(),material:j.material.slice()})):o.push(c))}(a.length!==0||o.length!==0)&&(w?.syncChunks(k,a,o),t.onRenderSync?.({ringKey:k,upserts:a,removals:o}))},je=(t,n,r)=>{let i={...s(T).tool};u(T,!1);let a=e.readCurrentView?.()??e.readLiveView?.()??V,o=n&&De(n)?n:a?.pos??{ts0:0,s:0,u:0,h:10},c=r&&Number.isFinite(r[0])&&Number.isFinite(r[1])?r:a?.look??[0,0];y(T,t,o,c),u(T,!0),_(T,i)},Me=async(e,t,n)=>{let r=null;try{r=await C.load(t)}catch(e){o.error(e,{kind:`dig.store.load`});return}if(E||n!==D||k!==t)return;if(!r||(r.tool&&_(T,r.tool),r.entries.length===0)){Z();return}let i=R.slice(),a=[...r.entries.map(e=>({tick:e.tick,op:e.op})),...i.map(e=>({tick:e.tick,op:e.op}))];je(e),R=[],z=1;let s=[],c=Y(e);for(let e=0;e<a.length;e++){let t=a[e];if(!t)continue;let n=t.op;h(T,n.centre,[T.view.yaw,T.view.pitch]),T.tick=Math.max(T.tick,t.tick);let r=m(T,n,{ignoreCadence:!0});if(r.applied&&r.entry){R.push({seq:z++,tick:r.entry.tick,op:r.entry.op});for(let e=0;e<r.dirtyChunks.length;e++){let t=r.dirtyChunks[e];t&&s.push(t)}}}X(),i.length>0?$():B=!1,s.length>0&&Ae(s);let l=b(T),u=l?l.store.editedChunkCount:0;o.event(`dig.web.restore`,{entries:R.length,editedChunks:u,hasCtx:!!c}),Q(u>0?`Restored ${R.length} ${R.length===1?`edit`:`edits`} across ${u} ${u===1?`chunk`:`chunks`}.`:`Digging ready.`)},Ne=(e,t)=>{if(I=e.reason??null,e.applied&&e.entry){R.push({seq:z++,tick:e.entry.tick,op:e.entry.op}),$(),Ae(e.dirtyChunks);let r=b(T);if(o.count(`dig.web.apply`,1),o.event(`dig.web.apply`,{kind:t,dirtyChunks:e.dirtyChunks.length,editedChunks:r?r.store.editedChunkCount:0,hitFoundation:!!e.result?.hitFoundation}),t===`dig`&&O){let t=Y(O),r=e.entry.op.centre,i=r.h;if(t){let e=S(t,r.ts0,r.s,r.u);Number.isFinite(e)&&(i=e)}let a=fe(O,k,r,i,e.entry.op.radiusM,e.entry.op.strength??s(T).tool.strength);L=a,n&&Oe(n,ae,a)}}else e.result?.hitFoundation?o.count(`dig.web.foundation`,1):o.count(`dig.web.miss`,1);return Q(ke(t,e)),e},Pe=(e={})=>{if(E||!O)return{applied:!1,reason:E?`disabled`:`no-ring`,entry:null,result:null,dirtyChunks:[]};X();let t=s(T);if(de(O,T.view.pos,t.tool.radiusM))return I=`option-b-window`,o.count(`dig.web.option_b_blocked`,1),Q(`Hull Glass Protected — Cannot Excavate Window Bay (O'Neill Option B glass window strip).`),{applied:!1,reason:`invalid-op`,entry:null,result:null,dirtyChunks:[]};let n=p(T,e);return Ne(n,t.tool.kind)},Fe=(e,t={})=>{if(E||!O)return{applied:!1,reason:E?`disabled`:`no-ring`,entry:null,result:null,dirtyChunks:[]};if(X(),e?.centre&&de(O,e.centre,e.radiusM))return I=`option-b-window`,o.count(`dig.web.option_b_blocked`,1),Q(`Hull Glass Protected — Cannot Excavate Window Bay (O'Neill Option B glass window strip).`),{applied:!1,reason:`invalid-op`,entry:null,result:null,dirtyChunks:[]};let n=m(T,e,t);return Ne(n,e.kind)},Ie=()=>{if(E||!O)return!1;X();let e=c(T);return e?(I=null,R.length>0&&R.pop(),$(),Ae(e.dirtyChunks),o.event(`dig.web.undo`,{dirtyChunks:e.dirtyChunks.length,remainingEdits:R.length}),Q(`Undid edit (${R.length} remaining).`),!0):(I=`no-change`,Q(`Nothing to undo.`),!1)},Le=()=>{if(E||!O)return!1;let e=R.length>0||(b(T)?.store.editedChunkCount??0)>0;return R=[],z=1,je(O),$(),w?.clear(k),t.onRenderSync?.({ringKey:k,upserts:[],removals:[]}),o.event(`dig.web.clear`,{ringKey:k}),Q(e?`Cleared all ring excavations.`:`No excavations to clear.`),e},Re=e=>{let t=_(T,e);return R.length>0&&$(),Q(`Tool: ${t.kind} (${t.radiusM.toFixed(1)} m)`),t},ze=e=>{E||(N=!!e,Z())},Be=e=>{E||(P=!!e,w?.setDebugSeamOverlay(P,k||void 0),Q(P?`Voxel seam overlay enabled.`:`Voxel seam overlay disabled.`))};if(t.mountHud!==!1&&n&&typeof n.createElement==`function`&&n.body&&typeof n.body.append==`function`){ve=Se(n);let e=n.createElement(`div`);e.className=`aw-digging-live`,e.setAttribute(`role`,`status`),e.setAttribute(`aria-live`,`polite`),e.setAttribute(`aria-atomic`,`true`),n.body.append(e),H=e;let t=n.createElement(`section`);t.className=`aw-digging-hud`,t.setAttribute(`aria-label`,`Terrain Digging Controls`),t.hidden=!N;let r=n.createElement(`div`);r.className=`aw-digging-head`;let i=n.createElement(`strong`);i.textContent=`Terrain Digging`;let a=n.createElement(`span`);a.className=`aw-digging-shortcut`,a.textContent=`Q carve · Shift+Q panel`,r.append(i,a),t.append(r);let o=n.createElement(`p`);o.className=`aw-digging-hint`,o.setAttribute(`data-dig-hint`,`true`),o.textContent=oe,t.append(o);let c=n.createElement(`div`);c.className=`aw-digging-row`;let l=n.createElement(`button`);l.type=`button`,l.className=`aw-digging-btn`,l.textContent=`dig`,l.addEventListener(`click`,()=>{let e=s(T).tool.kind,t=we[(we.indexOf(e)+1)%we.length]??`dig`;Re({kind:t})}),ge=l;let u=n.createElement(`button`);u.type=`button`,u.className=`aw-digging-btn`,u.textContent=`-`,u.setAttribute(`aria-label`,`Decrease brush radius`),u.addEventListener(`click`,()=>{let e=s(T).tool.radiusM;Re({radiusM:Math.max(f,e-Te)})});let d=n.createElement(`span`);d.className=`aw-digging-radius`,_e=d;let p=n.createElement(`button`);p.type=`button`,p.className=`aw-digging-btn`,p.textContent=`+`,p.setAttribute(`aria-label`,`Increase brush radius`),p.addEventListener(`click`,()=>{let e=s(T).tool.radiusM;Re({radiusM:Math.min(8,e+Te)})}),c.append(l,u,d,p),t.append(c);let m=n.createElement(`div`);m.className=`aw-digging-row`;let h=n.createElement(`button`);h.type=`button`,h.className=`aw-digging-btn`,h.textContent=`Apply (Q)`,h.addEventListener(`click`,()=>{Pe({ignoreCadence:!0})});let g=n.createElement(`button`);g.type=`button`,g.className=`aw-digging-btn`,g.textContent=`Undo`,g.addEventListener(`click`,()=>{Ie()});let _=n.createElement(`button`);_.type=`button`,_.className=`aw-digging-btn`,_.textContent=`Seam Grid: Off`,_.setAttribute(`aria-pressed`,`false`),_.addEventListener(`click`,()=>{Be(!P)}),q=_;let v=n.createElement(`button`);v.type=`button`,v.className=`aw-digging-btn`,v.textContent=`Reset`,v.addEventListener(`click`,()=>{Le()}),m.append(h,g,_,v),t.append(m);let y=n.createElement(`div`);y.className=`aw-digging-strata`,y.setAttribute(`data-dig-strata`,`true`),W=y;let b=n.createElement(`div`);b.className=`aw-digging-counts`,K=b;let x=n.createElement(`div`);x.className=`aw-digging-status`,G=x,t.append(y,b,x);let ee=()=>{let e=n.querySelector?.(`.aw-area.aw-bottom-left`)??n.querySelector?.(`.aw-area.aw-bottom-right`);return e?(e.append(t),!0):!1};if(!ee()&&(n.body.append(t),typeof MutationObserver<`u`)){let e=new MutationObserver(()=>{(E||!U||ee())&&(e.disconnect(),J=null)});e.observe(n.body,{childList:!0,subtree:!0}),J=e}U=t}let Ve=e.sim?.on(`view`,e=>{!E&&De(e.pos)&&(V={pos:e.pos,look:[e.look[0],e.look[1]]})}),He=e=>{E||!n||Ee(e,n)||(e.preventDefault(),e.shiftKey?ze(!N):Pe())},Ue=e=>{!E&&pe(e,n,N)&&(e.preventDefault(),e.stopPropagation(),ze(!1))};r?.addEventListener(`keydown`,He),r?.addEventListener(`keydown`,Ue,!0);let We=Promise.resolve();if(O){k=a(O),je(O),Z(),o.event(`dig.web.ready`,{ringKey:k});let e=++D;We=Me(O,k,e)}let Ge=e.onRingChange?.(e=>{if(E)return;k.length>0&&B&&($(),C.flush().catch(()=>{}));let t=k;O=e.spec,k=e.spec?a(e.spec):``,R=[],z=1,B=!1,I=null,L=null,t&&w?.clear(t);let n=++D;e.spec?(je(e.spec,e.spawn,e.look),Q(`Digging ready for ring.`),o.event(`dig.web.ready`,{ringKey:k}),We=Me(e.spec,k,n)):(u(T,!1),Q(`No ring active.`))});return{get ready(){return We},get store(){return C},get panelOpen(){return N},getTool:()=>({...s(T).tool}),setTool:Re,getStats:xe,setPanelOpen:ze,setDebugSeamOverlay:Be,digAtView:Pe,applyOp:Fe,undo:Ie,clearAll:Le,flush:()=>C.flush(),getLastSalvageYield:()=>L,stop(){E||(k.length>0&&B&&$(),E=!0,D++,L=null,Ge?.(),Ve?.(),r?.removeEventListener(`keydown`,He),r?.removeEventListener(`keydown`,Ue,!0),J?.disconnect(),J=null,U?.remove(),U=null,W=null,H?.remove(),H=null,G=null,ge=null,_e=null,K=null,q=null,ve&&(ve=!1,Ce(n)),w?.clear(k||void 0),se&&w?.close(),C.flush().catch(()=>{}).finally(()=>{if(g)try{C.dispose()}catch{}}))}}}export{Q as attachDiggingBridge};