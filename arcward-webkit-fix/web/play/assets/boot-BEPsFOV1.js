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
import{Gn as e,H as t,Jn as n,Kn as r,W as i,gn as a}from"./frame-yield-Ci6ZZjFz.js";import{D as o,ht as s}from"./src-CBSex7a3.js";var c=`scenic-tour`,l=160,u=.85,d=.82,f=.42,p=Object.freeze([`ridge-skim`,`vista-cruise`,`high-panorama`]),m=Object.freeze({"ridge-skim":`Ridge Skim`,"vista-cruise":`Vista Cruise`,"high-panorama":`High Panorama`}),h=Object.freeze({"ridge-skim":.62,"vista-cruise":1,"high-panorama":1.55}),g=new WeakMap;function _(e){let t=g.get(e);return t||(t=o(s(e)),g.set(e,t)),t}function v(e,t){let n=t.widthM*.5,r=t.ends===`caps`?Math.min(f*2*n,Math.max(0,n-l)):n>l?n-l:n*.85;return Number.isFinite(e)?Math.max(-r,Math.min(r,e)):0}function y(e,t){let n=(Number.isFinite(t)&&t>0?t:1e3)*u;return Number.isFinite(e)?Math.max(Math.min(12,n),Math.min(n,e)):Math.min(24,n)}function b(e,t,r,i,a){let o=n({ts0:t.ts0,s:t.s+r,u:v(t.u+i,e),h:Number.isFinite(a)?a:0},e.circumferenceM);return{ts0:o.ts0,s:o.s,u:v(o.u,e),h:o.h}}function x(e,t){try{let n=e.heightAt(t.ts0,t.s,t.u);return Number.isFinite(n)?n:0}catch{return 0}}function S(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=typeof e.generator==`string`&&e.generator.trim().toLowerCase()===`oneill-banded-v1`?6:1,n=Math.floor(typeof e.bands==`number`&&Number.isFinite(e.bands)?e.bands:t);return!Number.isFinite(n)||n<2?0:n%2==0?Math.min(12,Math.floor(n/2)):Math.min(12,n)}function C(e,t,n){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||n<=0)return 0;let r=e%n,i=t%n,a=r*i;if(Number.isFinite(a)){let e=a%n;return e===0?0:e}let o=r<0?-1:1;r=Math.abs(r);let s=Math.floor(r),c=(r-s)*i%n,l=i;for(;s>0;)s%2==1&&(c=(c+l)%n),l=(l+l)%n,s=Math.floor(s/2);return c===0?0:o*c}function w(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let n=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=n*64+i;if(Number.isFinite(a)){let e=r(a,t);return e===0?0:e}let o=r(64,t),s=C(n%t,o,t),c=i%t,l=r(s+c,t);return!Number.isFinite(l)||l===0?0:l}function T(e){return!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`?`ringworld`:S(e)>0?`oneill-banded`:`oneill-continuous`}function E(e){let t=e.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `).trim();return t?t.split(/\s+/).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `):`Ringworld`}var D={"ring-v1":{generatorId:`ring-v1`,title:`Ringworld Scenic Flyover`,stops:[{label:`Coastal Bay Glide`,subtitle:`Low flight above turquoise bays and sculpted coastlines`,aglM:42},{label:`Highland Overlook`,subtitle:`Cresting local ridge topography`,aglM:52},{label:`River Valley Cascade`,subtitle:`Sweeping across carved river valleys and forested terraces`,aglM:68},{label:`Dawn Arch Vista`,subtitle:`Framing the sunlit Ringworld arch and terminator bands overhead`,aglM:165},{label:`High-Altitude Horizon Cruise`,subtitle:`650 m AGL cruise across distant clouds, cobalt seas, and canopy ridges`,aglM:650}]},"archipelago-v1":{generatorId:`archipelago-v1`,title:`Archipelago Lagoon Flyover`,stops:[{label:`Coastal Lagoon Skim`,subtitle:`Low skimming flight over turquoise lagoons and sandbars`,aglM:28},{label:`Volcanic Atoll Crest`,subtitle:`Sweeping over jagged volcanic island peaks and surf rims`,aglM:48},{label:`Barrier Reef Channel`,subtitle:`Gliding down sunlit coral passages and emerald shoals`,aglM:40},{label:`Oceanic Arch Horizon`,subtitle:`Framing the illuminated Ringworld arch above open archipelago waters`,aglM:145},{label:`Island-Chain Horizon Cruise`,subtitle:`520 m AGL panorama across curving island arcs and cobalt trenches`,aglM:520}]},"canyon-rift-v1":{generatorId:`canyon-rift-v1`,title:`Canyon Rift Gorge Sweep`,stops:[{label:`Red-Rock Rim Glide`,subtitle:`Tracing layered sandstone cliff rims above deep fracture valleys`,aglM:45},{label:`Mesa Plateau Overlook`,subtitle:`Rising across flat-topped mesas and wind-carved buttes`,aglM:58},{label:`Tectonic Gorge Sweep`,subtitle:`Weaving along shadowed canyon walls and braided riverbeds`,aglM:55},{label:`Rift-Wall Arch Vista`,subtitle:`Looking upward from red-rock canyons toward the glowing sky arch`,aglM:175},{label:`High Plateau Horizon Cruise`,subtitle:`680 m AGL sweep over stratified rift basins and distant escarpments`,aglM:680}]},"alpine-fjord-v1":{generatorId:`alpine-fjord-v1`,title:`Alpine Fjord & Cirque Flyover`,stops:[{label:`Glacial Fjord Inlet`,subtitle:`Low glide above deep sapphire sea-inlets and dark slate walls`,aglM:34},{label:`Snow-Capped Cirque Wall`,subtitle:`Skimming sheer glaciated peaks and wind-swept snow ridges`,aglM:65},{label:`Hanging Tarn Cascade`,subtitle:`Tracing elevated alpine lakes spilling toward the fjord below`,aglM:62},{label:`Alpine Dawn Arch Vista`,subtitle:`Framing backlit summits against the overhead Ringworld arch`,aglM:190},{label:`Glaciated Summit Cruise`,subtitle:`720 m AGL alpine panorama across U-shaped fjords and snowfields`,aglM:720}]},"terraced-garden-v1":{generatorId:`terraced-garden-v1`,title:`Terraced Garden Canal Sweep`,stops:[{label:`Grand Canal Glide`,subtitle:`Smooth low flight along the central axial irrigation canal`,aglM:30},{label:`Stepped Terrace Overlook`,subtitle:`Ascending 8-tier stone retaining walls and cultivated green benches`,aglM:46},{label:`Orchard Feeder Cascade`,subtitle:`Sweeping across orthogonal feeder channels and sunken orchard basins`,aglM:52},{label:`Pastoral Arch Vista`,subtitle:`Viewing stepped emerald amphitheaters beneath the sunlit ring arch`,aglM:155},{label:`Pastoral Basin Horizon Cruise`,subtitle:`560 m AGL sweep across geometric terraces and gleaming waterways`,aglM:560}]},"volcanic-caldera-v1":{generatorId:`volcanic-caldera-v1`,title:`Volcanic Caldera Rim Flyover`,stops:[{label:`Obsidian Caldera Skim`,subtitle:`Low pass across dark basalt ledges and turquoise crater lakes`,aglM:44},{label:`Annular Crater Crest`,subtitle:`Cresting steep collapsed volcanic rim walls`,aglM:68},{label:`Geothermal Shelf Glide`,subtitle:`Sweeping over terraced fumarole basins and mineral valleys`,aglM:54},{label:`Caldera Arch Vista`,subtitle:`Framing the backlit caldera ring against the overhead arch`,aglM:180},{label:`Volcanic Horizon Cruise`,subtitle:`660 m AGL view across nested calderas and steaming volcanic ridges`,aglM:660}]},"coral-atoll-v1":{generatorId:`coral-atoll-v1`,title:`Coral Atoll Barrier Reef Tour`,stops:[{label:`Emerald Lagoon Skim`,subtitle:`Low skimming pass above shallow coral shelves and sandy flats`,aglM:24},{label:`Barrier Reef Necklace`,subtitle:`Tracing curving white-sand motu islets and breaking reef surf`,aglM:38},{label:`Tidal Pass Sweep`,subtitle:`Gliding through sunlit turquoise passages into open ocean`,aglM:36},{label:`Atoll Horizon Arch Vista`,subtitle:`Framing glowing reef rings beneath the distant Ringworld arch`,aglM:140},{label:`Sapphire Trench Cruise`,subtitle:`500 m AGL cruise over annular coral lagoons and deep blue abysses`,aglM:500}]},"desert-dunes-v1":{generatorId:`desert-dunes-v1`,title:`Desert Dunes & Oasis Flyover`,stops:[{label:`Barchan Dune Crest`,subtitle:`Low wind-sculpted glide over sweeping golden barchan slip-faces`,aglM:32},{label:`Sandstone Yardang Mesas`,subtitle:`Skimming stratified wind-carved sandstone ridges and erg corridors`,aglM:58},{label:`Emerald Oasis Basin`,subtitle:`Dropping across sunken palm-fringed oasis pools in the desert sea`,aglM:38},{label:`Golden Erg Arch Vista`,subtitle:`Framing sunbaked sand-seas beneath the gleaming Ringworld arch`,aglM:165},{label:`Desert Sea Horizon Cruise`,subtitle:`600 m AGL panoramic sweep over star-dune ergs and distant yardangs`,aglM:600}]},"glacial-icecap-v1":{generatorId:`glacial-icecap-v1`,title:`Glacial Icecap & Nunataks Tour`,stops:[{label:`Calving Ice-Shelf Bay`,subtitle:`Low glide above fractured sea-ice bays and turquoise glacial water`,aglM:34},{label:`Granite Nunatak Shoulder`,subtitle:`Cresting broad-shouldered dark granite peaks piercing the ice dome`,aglM:70},{label:`Meltwater Outlet Gorge`,subtitle:`Tracing deeply carved glacial outlet valleys down to the coast`,aglM:56},{label:`Polar Dome Arch Vista`,subtitle:`Framing bright polar snow-sastrugi beneath the sunlit overhead arch`,aglM:185},{label:`Ice Sheet Horizon Cruise`,subtitle:`700 m AGL cruise across polar ice domes, nunataks, and outlet bays`,aglM:700}]},"karst-towers-v1":{generatorId:`karst-towers-v1`,title:`Karst Towers & Emerald Rivers Tour`,stops:[{label:`Emerald River Bend`,subtitle:`Low winding glide above jade karst rivers and pale gravel bars`,aglM:32},{label:`Limestone Karst Spires`,subtitle:`Weaving past mossy-crowned limestone towers and sheer pale cliffs`,aglM:64},{label:`Misty Doline Sinkhole`,subtitle:`Sweeping across sunken emerald sinkhole pools and valley meadows`,aglM:48},{label:`Pinnacle Mist Arch Vista`,subtitle:`Framing layered karst silhouettes against the overhead sky arch`,aglM:170},{label:`Karst Cathedral Horizon Cruise`,subtitle:`620 m AGL panorama over Guilin-style spire clusters and river valleys`,aglM:620}]},"braided-delta-v1":{generatorId:`braided-delta-v1`,title:`Braided River Delta Sweep`,stops:[{label:`Sunlit Sandbar Shoals`,subtitle:`Low glide over translucent turquoise shallows and golden sandbars`,aglM:26},{label:`Braided Channel Weave`,subtitle:`Tracing interlacing alluvial waterways around teardrop green islands`,aglM:44},{label:`Oxbow Lagoon Overlook`,subtitle:`Skimming quiet curved backwater lagoons tucked into fertile floodplains`,aglM:42},{label:`Alluvial Plain Arch Vista`,subtitle:`Viewing gleaming braided river webs beneath the illuminated arch`,aglM:145},{label:`Delta Estuary Horizon Cruise`,subtitle:`540 m AGL sweep across braided channels, shoals, and outer valley bluffs`,aglM:540}]},"fist-of-god-v1":{generatorId:`fist-of-god-v1`,title:`Fist-of-God Spire & Basin Tour`,stops:[{label:`Basalt Crater Rim`,subtitle:`Low pass across the volcanic impact rim and sunken turquoise moat`,aglM:42},{label:`Fist-of-God Spire Crest`,subtitle:`Climbing beside the monumental terraced mountain piercing the cloud deck`,aglM:88},{label:`Ejecta Valley Sweep`,subtitle:`Gliding across radiating impact valleys and highland scree fans`,aglM:60},{label:`Spire Shadow Arch Vista`,subtitle:`Framing the towering peak silhouette beneath the overhead Ringworld arch`,aglM:195},{label:`Titan Crater Horizon Cruise`,subtitle:`720 m AGL panorama circling the Fist-of-God summit and outer plains`,aglM:720}]},"mesa-buttes-v1":{generatorId:`mesa-buttes-v1`,title:`Red-Rock Mesas & Buttes Sweep`,stops:[{label:`Arroyo Wash Glide`,subtitle:`Low skimming flight down winding terracotta arroyos between cliff aprons`,aglM:34},{label:`Flat-Topped Caprock Mesa`,subtitle:`Cresting stratified sandstone tablelands and sculpted desert buttes`,aglM:58},{label:`Red-Rock Oasis Basin`,subtitle:`Sweeping across emerald desert oasis pools tucked into sheltered bends`,aglM:40},{label:`Monument Arch Horizon`,subtitle:`Framing sun-drenched sandstone mesas beneath the glowing overhead arch`,aglM:170},{label:`Painted Desert Horizon Cruise`,subtitle:`640 m AGL sweep across Monument-Valley mesas, washes, and distant rims`,aglM:640}]},"basalt-columns-v1":{generatorId:`basalt-columns-v1`,title:`Basalt Columns & Sea-Stack Tour`,stops:[{label:`Hexagonal Sea-Cliff Skim`,subtitle:`Low flight past dark terraced basalt headlands and foaming surf ledges`,aglM:34},{label:`Basalt Causeway Terrace`,subtitle:`Gliding above stepped hexagonal rock benches and windswept sea stacks`,aglM:54},{label:`Tidal Surge Gorge`,subtitle:`Tracing flooded basalt sea-inlets carving deep into volcanic cliffs`,aglM:44},{label:`Sea-Stack Arch Vista`,subtitle:`Framing dark volcanic pillars against the bright Ringworld sky arch`,aglM:165},{label:`Columnar Headland Horizon Cruise`,subtitle:`600 m AGL panorama over hexagonal cliffs, tidal coves, and cobalt sea`,aglM:600}]},"salt-flats-v1":{generatorId:`salt-flats-v1`,title:`Salar Salt Flats Mirage Sweep`,stops:[{label:`Mirror Brine Pan Skim`,subtitle:`Ultra-smooth low glide across shallow sky-reflecting crystalline brine pans`,aglM:22},{label:`Highland Salt Ridge Crest`,subtitle:`Rising over rim-flanking arid salt-encrusted hills and mineral terraces`,aglM:52},{label:`Polygonal Crust Corridor`,subtitle:`Sweeping across vast flat white salt basins and bright turquoise pools`,aglM:32},{label:`Sky-Mirror Arch Vista`,subtitle:`Viewing the Ringworld arch mirrored cleanly across calm salt waters`,aglM:145},{label:`Salar Horizon Mirage Cruise`,subtitle:`540 m AGL cruise across gleaming salt plains and highland escarpments`,aglM:540}]},"cloud-forest-v1":{generatorId:`cloud-forest-v1`,title:`Tepui Cloud Forest Canopy Tour`,stops:[{label:`Misty Jungle Valley Glide`,subtitle:`Low canopy pass over winding emerald rivers and lush rainforest valleys`,aglM:38},{label:`Flat-Topped Tepui Summit`,subtitle:`Skimming sheer tabletop tepui plateaus rising above the valley mist`,aglM:74},{label:`Waterfall Plunge Basin`,subtitle:`Sweeping past cliffside cascade pools and mossy emerald gorges`,aglM:56},{label:`Cloud-Canopy Arch Vista`,subtitle:`Framing sunlit tepui crowns against the sweeping overhead Ringworld arch`,aglM:185},{label:`Tepui Escarpment Horizon Cruise`,subtitle:`680 m AGL panorama over emerald tabletop highlands and misty river basins`,aglM:680}]},"badlands-hoodoos-v1":{generatorId:`badlands-hoodoos-v1`,title:`Painted Badlands & Hoodoos Tour`,stops:[{label:`Dry Arroyo Run`,subtitle:`Low pass along an incised wash between banded sandstone benches`,aglM:30},{label:`Hoodoo Amphitheatre`,subtitle:`Weaving past fluted stone pillars on the rim of an eroded bowl`,aglM:64},{label:`Tinaja Pools`,subtitle:`Rock-basin pools catching light on the red flats`,aglM:48},{label:`Striped Bench Arch Vista`,subtitle:`Terracotta and ochre strata stepping away beneath the overhead arch`,aglM:170},{label:`Red-Rock Horizon Cruise`,subtitle:`600 m AGL panorama over painted benches and sweeping flats`,aglM:600}]},"glacial-lagoons-v1":{generatorId:`glacial-lagoons-v1`,title:`Glacial Lagoons & Iceberg Sweep`,stops:[{label:`Turquoise Brash-Ice Skim`,subtitle:`Low pass across milky proglacial meltwater lagoons and drifting brash ice`,aglM:30},{label:`Calving Tidewater Face`,subtitle:`Skimming sheer crevassed glacier cliffs spilling into deep fjord basins`,aglM:62},{label:`Basalt Moraine Spit`,subtitle:`Tracing dark volcanic moraine bars and braided glacial outwash streams`,aglM:44},{label:`Iceberg Lagoon Arch Vista`,subtitle:`Framing pale blue tabular bergs beneath the sunlit overhead Ringworld arch`,aglM:175},{label:`Glacial Outwash Horizon Cruise`,subtitle:`640 m AGL panorama over calving ice tongues, lagoons, and dark coastal spits`,aglM:640}]},"sea-stacks-v1":{generatorId:`sea-stacks-v1`,title:`Sea-Stack Headland & Arch Tour`,stops:[{label:`Surf-Carved Sea-Stack Skim`,subtitle:`Low coastal glide threading towering limestone stacks and foaming surge pools`,aglM:32},{label:`Headland Cliff Promontory`,subtitle:`Cresting windswept coastal headlands and sculpted natural sea arches`,aglM:58},{label:`Emerald Tidal Cove`,subtitle:`Sweeping across sheltered turquoise coves, sea caves, and bright reef ledges`,aglM:40},{label:`Headland Arch Horizon`,subtitle:`Framing jagged sea-stack silhouettes against the illuminated Ringworld arch`,aglM:165},{label:`Coastal Stacks Horizon Cruise`,subtitle:`580 m AGL sweep over dramatic limestone headlands, arches, and cobalt straits`,aglM:580}]},"limestone-cenotes-v1":{generatorId:`limestone-cenotes-v1`,title:`Limestone Cenotes & Karst Sinkholes Tour`,stops:[{label:`Emerald Cenote Rim Glide`,subtitle:`Low canopy pass peering down into glowing turquoise karst sinkhole pools`,aglM:30},{label:`Karst Limestone Shelf`,subtitle:`Skimming mossy plateau ridges linking sunlit jungle-ringed cenote bowls`,aglM:54},{label:`Subterranean Spring Cascade`,subtitle:`Tracing crystal-clear mineral streams connecting sunken limestone basins`,aglM:42},{label:`Cenote Canopy Arch Vista`,subtitle:`Framing luminous sinkhole mirrors beneath the sweeping overhead Ringworld arch`,aglM:160},{label:`Karst Plateau Horizon Cruise`,subtitle:`560 m AGL panorama across emerald cenote clusters and lush limestone flats`,aglM:560}]},"oneill-habitat-v1":{generatorId:`oneill-habitat-v1`,title:`O'Neill Continuous Habitat Flythrough`,stops:[{label:`Land-Strip Valley Glide`,subtitle:`Curving interior valley beneath the rotating cylinder sky`,aglM:24},{label:`Curved Valley Panorama`,subtitle:`Continuous green cylinder bowl curving seamlessly overhead`,aglM:95},{label:`High Zero-G Axis Panorama`,subtitle:`Weightless drift near the spin axis overlooking the inverted sky-valley`,aglM:600},{label:`End-Cap Basin Approach`,subtitle:`Framing the terraced hemispherical end-cap wall and axial docking hub`,aglM:220},{label:`Opposite Cylinder Ridge`,subtitle:`Full-habitat sweep across curving valleys, interior clouds, and end-caps`,aglM:420}]},"oneill-banded-v1":{generatorId:`oneill-banded-v1`,title:`O'Neill Island Three 3+3 Banded Flythrough`,stops:[{label:`Land Strip Overlook`,subtitle:`Centered above Land Strip 1 beneath rotating clouds and inverted hills`,aglM:26},{label:`Aerial Window & 45° Mirror Vista`,subtitle:`Skimming a 60° glazed star-window facing the 45° external solar mirrors`,aglM:95},{label:`High Zero-G Axis Panorama`,subtitle:`Weightless spin-axis vista framing all 3 alternating land and glass bands`,aglM:600},{label:`End-Cap Basin Approach`,subtitle:`Framing the terraced hemispherical end-cap dome and axial hub`,aglM:220},{label:`Opposite Land Strip Ridge`,subtitle:`Banking cleanly onto the opposite habitable land strip across the cylinder`,aglM:380}]},"mangrove-deltas-v1":{generatorId:`mangrove-deltas-v1`,title:`Mangrove Deltas & Tidal Canopy Sweep`,stops:[{label:`Tidal Root-Channel Skim`,subtitle:`Low glide threading warm estuary channels and braided mangrove root islands`,aglM:26},{label:`Elevated Delta Levee`,subtitle:`Cresting lush coastal hammock ridges rising above flooded tidal flats`,aglM:44},{label:`Bioluminescent Backwater Cove`,subtitle:`Sweeping over calm sheltered lagoons tucked deep inside the mangrove fan`,aglM:34},{label:`Estuary Canopy Arch Vista`,subtitle:`Framing woven emerald delta waterways beneath the glowing Ringworld arch`,aglM:150},{label:`Mangrove Archipelago Horizon Cruise`,subtitle:`520 m AGL panorama across tidal sandbars, root islands, and sunlit shoals`,aglM:520}]},"obsidian-steppes-v1":{generatorId:`obsidian-steppes-v1`,title:`Obsidian Steppes & Volcanic Rift Tour`,stops:[{label:`Black-Glass Terrace Skim`,subtitle:`Low pass across gleaming volcanic obsidian shelves and wind-scoured basalt flats`,aglM:36},{label:`Fractured Basalt Escarpment`,subtitle:`Cresting stepped obsidian ridges and jagged dark-glass rift scarps`,aglM:64},{label:`Geothermal Rift Basin`,subtitle:`Gliding over steaming mineral pools tucked along glowing volcanic fissures`,aglM:48},{label:`Obsidian Horizon Arch Vista`,subtitle:`Framing reflective volcanic plains beneath the sunlit overhead Ringworld arch`,aglM:175},{label:`Volcanic Steppe Horizon Cruise`,subtitle:`640 m AGL sweep across dark obsidian plateaus, rifts, and distant ridges`,aglM:640}]},"bioluminescent-fjords-v1":{generatorId:`bioluminescent-fjords-v1`,title:`Bioluminescent Fjords & Sea-Glow Tour`,stops:[{label:`Luminous Fjord Narrows`,subtitle:`Low glide threading steep glacial sea-cliffs and glowing cyan bioluminescent tides`,aglM:32},{label:`Hanging Meltwater Rim`,subtitle:`Cresting carved granite fjord benches with plunging cascades into dark sea-inlets`,aglM:66},{label:`Phosphor Headland Cove`,subtitle:`Sweeping over sheltered twilight bays where drifting sea-phosphor lights the shore`,aglM:44},{label:`Fjordland Arch Reflection`,subtitle:`Framing mirror-calm deep glacial inlets beneath the rising Ringworld arch`,aglM:170},{label:`Sea-Glow Archipelago Panorama`,subtitle:`610 m AGL sweep over braided glacial fjords, snow-dusted peaks, and glowing coves`,aglM:610}]},"redwood-calderas-v1":{generatorId:`redwood-calderas-v1`,title:`Redwood Calderas & Misty Basin Tour`,stops:[{label:`Giant Redwood Canopy Skim`,subtitle:`Low glide weaving through mist-draped coastal redwood crowns and sunlit fog banks`,aglM:38},{label:`Caldera Rim Overlook`,subtitle:`Cresting forested volcanic crater walls framing ancient emerald lake basins`,aglM:74},{label:`Thermal Cedar Ravine`,subtitle:`Sweeping down mossy gorges where warm caldera mist rises through towering groves`,aglM:52},{label:`Redwood Bowl Arch Vista`,subtitle:`Framing volcanic caldera lakes and giant timber stands beneath the overhead arch`,aglM:185},{label:`Caldera Forest Horizon Cruise`,subtitle:`640 m AGL panorama across concentric crater ridges, misty valleys, and redwood crowns`,aglM:640}]}};Object.freeze(Object.keys(D));function O(e){return e===`ridge-skim`||e===`vista-cruise`||e===`high-panorama`?e:`vista-cruise`}function k(e,t){let n=Math.round(e*h[t]);return Math.max(18,n)}function A(e){let t=typeof e==`string`&&e.trim().length>0?e.trim().toLowerCase():a;if(Object.hasOwn(D,t)){let e=D[t];if(e)return e}let n=E(t),r=D[`ring-v1`];return{generatorId:t,title:`${n} Scenic Flyover`,stops:[{...r.stops[0],subtitle:`Low flight across ${n} shoreline topography`},{...r.stops[1],subtitle:`Cresting high ridges across ${n}`},{...r.stops[2],subtitle:`Sweeping across sculpted valleys of ${n}`},{...r.stops[3],subtitle:`Framing ${n} beneath the sunlit overhead arch`},{...r.stops[4],subtitle:`High-altitude panorama across ${n} terrain`}]}}function j(e,t,r,i){let a=T(e),o=(e.generator??`ring-v1`).trim().toLowerCase(),s=e.circumferenceM,c=Math.max(200,e.radiusM),l=Math.max(400,e.widthM*.5),p=S(e),m=h[i],g=p>0?s/(4*p):w(t,s),_=n({ts0:0,s:g,u:0,h:0},s),b=y(Math.max(0,x(r,_))+k(26,i),c),C={id:`valley-floor`,label:p>0?`Land Strip Overlook`:`Land-Strip Valley Glide`,subtitle:p>0?`Centered above Land Strip 1/${p} beneath rotating clouds and inverted hills`:`Curving interior valley beneath the rotating cylinder sky`,pos:{..._,h:b},look:[Math.PI*.5,.08],dwellS:4.5,transitS:7},D=p>0?s*.44/p:g+s*.12,O=n({ts0:0,s:D,u:v(l*.12,e),h:0},s),A=y(Math.max(0,x(r,O))+k(95,i),c),j={id:p>0?`window-mirror-vista`:`inner-cylinder-arch`,label:p>0?`Aerial Window & 45° Mirror Vista`:`Curved Valley Panorama`,subtitle:p>0?`Skimming Land Strip 1 rim overlooking the 60° glazed star-window & 45° solar mirrors (${p}L+${p}W)`:`Continuous green cylinder bowl curving seamlessly overhead`,pos:{...O,h:A},look:[p>0?.35:Math.PI*.5,.22],dwellS:5,transitS:8},M=y(i===`ridge-skim`?c*.55:i===`high-panorama`?c*u:c*d,c),N=p>0?s*.35/p:g+s*.04,ee=n({ts0:0,s:N,u:0,h:M},s),P={id:`axial-microgravity`,label:`High Zero-G Axis Panorama`,subtitle:p>0?`Weightless spin-axis vista framing all ${p} alternating land and glass bands`:`Weightless drift near the spin axis overlooking the inverted sky-valley`,pos:ee,look:[Math.PI*.5,-.06],dwellS:5,transitS:8.5},F=v(e.widthM*f,e),I=n({ts0:0,s:g,u:F,h:0},s),L=y(Math.max(90,Math.min(.32*Math.min(1.4,m)*c,x(r,I)+k(220,i))),c),R={id:`endcap-approach`,label:`End-Cap Basin Approach`,subtitle:`Framing the terraced hemispherical end-cap wall and axial docking hub`,pos:{...I,h:L},look:[Math.PI*.5,.04],dwellS:4.5,transitS:8},z=v(-e.widthM*.18,e),B=p>0?Math.max(1,Math.floor(p/2))%p:0,V=p>0?(B+.25)/p*s:g+s*.5,H=n({ts0:0,s:V,u:z,h:0},s),U=y(Math.max(110,Math.min(.42*Math.min(1.4,m)*c,Math.max(0,x(r,H))+k(260,i))),c),W={id:`cylinder-sweep`,label:p>0?`Opposite Land Strip Ridge`:`Panoramic Cylinder Sweep`,subtitle:p>0?`Banking onto Land Strip ${B+1}/${p} overlooking the inverted habitat arch`:`Full-habitat sweep across land bands, interior clouds, and end-caps`,pos:{...H,h:U},look:[-.45,-.14],dwellS:5,transitS:8},G=o!==`oneill-v1`&&o!==`oneill-habitat-v1`&&o!==`oneill-banded-v1`&&o!==`ring-v1`?` · ${E(o)}`:``;return{kind:a,generatorId:o,altitudeProfile:i,title:(a===`oneill-banded`?`O'Neill ${p}+${p} Banded Flythrough`:`O'Neill Habitat Tour`)+G,stops:[C,j,P,R,W]}}function M(e,t,n,r){let i=b(e,t,0,0,t.h),a=A(e.generator),[o,s,c,l,u]=a.stops,d=b(e,i,180,-120,0),f=Math.max(0,x(n,d))+k(o.aglM,r),p={id:`coastal-bay-glide`,label:o.label,subtitle:o.subtitle,pos:{...d,h:f},look:[.18,-.14],dwellS:4.5,transitS:7.5},m=b(e,i,680,260,0),h=x(n,m);for(let t=0;t<12;t++){let r=t/12*Math.PI*2,a=b(e,i,Math.cos(r)*720,Math.sin(r)*720,0),o=x(n,a);o>h&&(h=o,m=a)}let g={id:`highland-overlook`,label:s.label,subtitle:`${s.subtitle} (${Math.round(h)} m elevation)`,pos:{...m,h:Math.max(0,h)+k(s.aglM,r)},look:[.65,-.16],dwellS:5,transitS:8},_=b(e,i,1450,-340,0),v=Math.max(0,x(n,_))+k(c.aglM,r),y={id:`river-valley-cascade`,label:c.label,subtitle:c.subtitle,pos:{..._,h:v},look:[-.25,-.15],dwellS:4.5,transitS:8},S=b(e,i,2150,140,0),C=Math.max(0,x(n,S))+k(l.aglM,r),w={id:`dawn-arch-vista`,label:l.label,subtitle:l.subtitle,pos:{...S,h:C},look:[.05,.28],dwellS:5.5,transitS:9},T=b(e,i,3100,-180,0),E=Math.max(0,x(n,T))+k(u.aglM,r),D={id:`high-altitude-cruise`,label:u.label,subtitle:u.subtitle,pos:{...T,h:E},look:[.12,-.18],dwellS:5.5,transitS:9.5};return{kind:`ringworld`,generatorId:a.generatorId,altitudeProfile:r,title:a.title,stops:[p,g,y,w,D]}}function N(e,t,n,i=1){let a=Number.isFinite(n)&&n>0?n:1e6,o=w(e.pos,a),s=w(t.pos,a),c=r(s-o,a);c>a*.5&&(c-=a);let l=Number.isFinite(e.pos.u)?e.pos.u:0,u=Number.isFinite(t.pos.u)?t.pos.u:0,d=Number.isFinite(e.pos.h)?e.pos.h:0,f=Number.isFinite(t.pos.h)?t.pos.h:0,p=Math.hypot(c,u-l,f-d),m=Number.isFinite(i)&&i>0?i:1,h=Number.isFinite(e.transitS)&&e.transitS>0?e.transitS:1;return{distanceM:p,etaS:Math.max(1,Math.round(h/m))}}function ee(e){return!Number.isFinite(e)||e<0?`0 m`:e>=1e3?`${(e/1e3).toFixed(1)} km`:`${Math.round(e)} m`}function P(e){for(let t=0;t<e.length;t++){let n=e.charCodeAt(t);if(n<=31||n>=127&&n<=159)return!0}return!1}function F(e){if(!Number.isFinite(e))return 0;let t=Math.round(e);return t===0?0:t}function I(e,t,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=typeof r.baseHref==`string`&&!P(r.baseHref)?r.baseHref:`https://arcward.app/r/`,a;try{let e=new URL(i);a=e.protocol===`http:`||e.protocol===`https:`?e:new URL(`https://arcward.app/r/`)}catch{a=new URL(`https://arcward.app/r/`)}typeof r.pathname==`string`&&r.pathname.startsWith(`/`)&&!r.pathname.startsWith(`//`)&&!P(r.pathname)&&(a.pathname=r.pathname);let o=(a.searchParams.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(Boolean);o.includes(`scenic-tour`)||o.push(c),a.searchParams.set(`flags`,o.join(`,`));let s=(Number.isFinite(t.pos.ts0)?t.pos.ts0:0)*64+(Number.isFinite(t.pos.s)?t.pos.s:0),l=F(Number.isFinite(s)?s:w(t.pos,e.circumferenceM)),u=F(t.pos.u),d=F(t.pos.h);return a.searchParams.set(`s`,String(l)),a.searchParams.set(`u`,String(u)),a.searchParams.set(`alt`,String(d)),e.generator&&e.generator!==`ring-v1`&&a.searchParams.set(`generator`,e.generator),typeof r.stopIndex==`number`&&Number.isFinite(r.stopIndex)&&a.searchParams.set(`tourStop`,String(Math.max(1,Math.floor(r.stopIndex)+1))),typeof r.pace==`string`&&r.pace.length>0&&a.searchParams.set(`tourPace`,r.pace),r.altitudeProfile&&r.altitudeProfile!==`vista-cruise`?a.searchParams.set(`tourAlt`,r.altitudeProfile):a.searchParams.delete(`tourAlt`),a.toString()}function L(e,t,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=r.ground??_(e),a=O(r.altitudeProfile);return e.ends===`caps`?j(e,t,i,a):M(e,t,i,a)}var R=Object.freeze([`calm`,`scenic`,`brisk`]),z=Object.freeze({calm:.6,scenic:1,brisk:1.75}),B=Object.freeze({calm:`Calm`,scenic:`Scenic`,brisk:`Brisk`});function V(e){let t=Math.PI*2,n=(e+Math.PI)%t;return n<0&&(n+=t),n-Math.PI}function H(e,t,n){return V(e+V(t-e)*n)}function U(e){let t=Math.max(0,Math.min(1,e));return t*t*(3-2*t)}function W(e,t,n,r,i){let a=i*i,o=a*i;return .5*(2*t+(-e+n)*i+(2*e-5*t+4*n-r)*a+(-e+3*t-3*n+r)*o)}function G(t,n,i){try{let r=e(t,n,i);if(Number.isFinite(r))return r}catch{}if(!Number.isFinite(i)||i<=0)return 0;let a=w(t,i),o=w(n,i),s=r(o-a,i);return s>i*.5&&(s-=i),s===0?0:s}function K(e){return e===`calm`||e===`scenic`||e===`brisk`?e:`scenic`}function q(e,t,r,i,a){let o=Array.isArray(e)?e.length:0;if(o===0)return{pos:{ts0:0,s:0,u:0,h:0},look:[0,0]};let s=Number.isFinite(t)?Math.floor(t):0,c=Number.isFinite(i)&&i>0?i:1e6,l=(s%o+o)%o,u=(l-1+o)%o,d=(l+1)%o,f=(l+2)%o,p=e[u],m=e[l],h=e[d],g=e[f],_=U(Number.isFinite(r)?r:0),v=G(m.pos,p.pos,c),y=G(m.pos,h.pos,c),b=W(v,0,y,y+G(h.pos,g.pos,c),_),x=W(p.pos.u,m.pos.u,h.pos.u,g.pos.u,_);a?.maxAbsU!==void 0&&Number.isFinite(a.maxAbsU)&&a.maxAbsU>0&&(x=Math.max(-a.maxAbsU,Math.min(a.maxAbsU,x)));let S=Math.max(Math.min(m.pos.h,h.pos.h)-10,W(p.pos.h,m.pos.h,h.pos.h,g.pos.h,_));a?.maxH!==void 0&&Number.isFinite(a.maxH)&&a.maxH>0&&(S=Math.min(a.maxH,S));let C=n({ts0:Number.isFinite(m.pos.ts0)?m.pos.ts0:0,s:(Number.isFinite(m.pos.s)?m.pos.s:0)+(Number.isFinite(b)?b:0),u:Number.isFinite(x)?x:0,h:Number.isFinite(S)?S:0},c),w=H(m.look[0],h.look[0],_),T=m.look[1]+(h.look[1]-m.look[1])*_;return{pos:C,look:[Number.isFinite(w)?w:0,Math.max(-1.45,Math.min(1.45,Number.isFinite(T)?T:0))]}}function te(e,t,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=e,a=t,o=!1,s=`manual`,c=K(r.pace),l=0,d=`dwell`,f=0,p=!!r.reducedMotion;function m(e){let t=Math.max(1,i.stops.length),n=Number.isFinite(e)?Math.floor(e):0;return i.stops[(n%t+t)%t]}let h={pos:{...m(0).pos},look:[m(0).look[0],m(0).look[1]]};function g(e){let t=Math.max(1,i.stops.length);l=((Number.isFinite(e)?Math.floor(e):0)%t+t)%t,d=`dwell`,f=0;let n=m(l);return h={pos:{...n.pos},look:[n.look[0],n.look[1]]},h}return{play(){return i.stops.length!==0&&(o=!0,s=null,!0)},pause(e=`manual`){o=!1,s=e},togglePlay(){return o?(o=!1,s=`manual`,!1):i.stops.length!==0&&(o=!0,s=null,!0)},next(){return g(l+1)},prev(){return g(l-1)},goTo(e){return g(e)},setPace(e){(e===`calm`||e===`scenic`||e===`brisk`)&&(c=e)},setReducedMotion(e){p=!!e,p&&d===`transit`&&g(l+1)},setRoute(e,t,n){if(i=e,a=t,n?.preserveProgress&&i.stops.length>0){let e=(l%i.stops.length+i.stops.length)%i.stops.length,t=m(e);l=e,d===`dwell`&&(h={pos:{...t.pos},look:[t.look[0],t.look[1]]})}else o=!1,s=`manual`,g(0)},step(e){if(!o||i.stops.length===0||!Number.isFinite(e)||e<=0)return h;let t=Math.min(.5,e)*z[c],n=m(l);if(p){let e=Math.max(1,n.dwellS+n.transitS*.5);return d=`dwell`,f+=t,f>=e?g(l+1):(h={pos:{...n.pos},look:[n.look[0],n.look[1]]},h)}if(f+=t,d===`dwell`){if(f>=n.dwellS)d=`transit`,f-=n.dwellS;else return h={pos:{...n.pos},look:[n.look[0],n.look[1]]},h}if(d===`transit`){let e=Math.max(.5,n.transitS);if(f>=e){let t=f-e;return g(l+1),f=Math.min(t,m(l).dwellS),h}let t=f/e,r=a.ends===`caps`?{maxAbsU:a.widthM*.42,maxH:a.radiusM*u}:void 0;h=q(i.stops,l,t,a.circumferenceM,r)}return h},snapshot(){let e=m(l),t=m(l+1),n=p?Math.max(1,e.dwellS+e.transitS*.5):d===`dwell`?Math.max(.1,e.dwellS):Math.max(.1,e.transitS),r=Math.max(0,Math.min(1,f/n)),u=z[c],g=N(e,t,a.circumferenceM,u),_=d===`transit`?Math.max(1,Math.round(g.etaS*(1-r))):g.etaS;return{playing:o,pauseReason:s,pace:c,altitudeProfile:i.altitudeProfile,stopIndex:l,stopCount:i.stops.length,currentStop:e,nextStop:t,phase:d,legProgress:r,legDistanceM:g.distanceM,legEtaS:_,reducedMotion:p,pose:h}}}}var ne=`arcward:scenic-tour-status`,J=`aw-scenic-tour-styles`,Y=new Set([`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`,`Space`]),X=new WeakMap;function re(e){return typeof e==`string`?e===`/w`||e.startsWith(`/w/`):!1}var Z={};function ie(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}var ae=ie;function oe(e){if(!e)return!1;try{if(t(e))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function Q(e){if(!e||typeof e.getAttribute!=`function`)return!1;try{let t=e.getAttribute(`role`)?.toLowerCase();return t===`textbox`||t===`searchbox`||t===`combobox`}catch{return!1}}function se(e,t){if(i(e.target,Z)||Q(e.target))return!0;try{let t=typeof e.composedPath==`function`?e.composedPath():void 0;if(Array.isArray(t)){for(let e of t)if(e&&(i(e,Z)||Q(e)))return!0}}catch{}try{let e=t?.activeElement;if(e&&(i(e,Z)||Q(e)))return!0}catch{}return!1}function ce(e,t){return!(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyU`||se(e,t)||t&&(oe(t)||ae(t)))}function le(e){return e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||i(e.target,Z)||Q(e.target)?!1:Y.has(e.code)}function ue(e){try{let t=e.readLiveView?.();if(t?.pos)return t.pos}catch{}try{let t=e.readCurrentView?.();if(t?.pos)return t.pos}catch{}return{ts0:0,s:0,u:0,h:12}}function de(e,t){if(typeof t==`boolean`)return t;try{return!!e?.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches}catch{return!1}}var fe=`
.aw-st-root {
  position: fixed;
  left: 50%;
  bottom: 68px;
  transform: translateX(-50%);
  z-index: 23;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
  pointer-events: none;
}
body:where(:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-st-root {
  bottom: 106px;
}
body:where(:has(.aw-toast.aw-show)) .aw-st-root {
  bottom: 112px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-st-root {
  bottom: 120px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-st-root {
  bottom: 156px;
}
body:where(:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-st-root {
  bottom: 168px;
}
body:where(:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-st-root {
  bottom: 204px;
}
html.aw-clean .aw-st-root,
body.aw-clean .aw-st-root,
.aw-clean .aw-st-root,
body:has(.aw-ui.aw-clean) .aw-st-root,
.aw-ui.aw-clean .aw-st-root {
  display: none;
}
.aw-st-bar,
.aw-st-pill {
  pointer-events: auto;
  background: rgba(11, 18, 32, 0.92);
  border: 1px solid rgba(118, 184, 255, 0.42);
  border-radius: 999px;
  color: #f0f6fc;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
}
.aw-st-bar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  box-sizing: border-box;
  max-width: calc(100dvw - 24px);
}
@media (min-width: 981px) and (max-width: 1760px) {
  .aw-st-bar {
    flex-wrap: wrap;
    justify-content: center;
    border-radius: 18px;
    max-width: max(320px, calc(100dvw - 728px));
  }
}
@media (max-width: 980px) {
  .aw-st-bar {
    flex-wrap: wrap;
    justify-content: center;
    border-radius: 18px;
  }
}
.aw-st-bar[hidden],
.aw-st-pill[hidden],
.aw-st-sub[hidden],
.aw-st-copy-status[hidden] {
  display: none;
}
.aw-st-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.aw-st-btn {
  min-height: 30px;
  min-width: 30px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(140, 185, 240, 0.36);
  background: rgba(20, 34, 58, 0.94);
  color: #f2f7ff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.aw-st-btn[aria-pressed="true"] {
  background: rgba(34, 92, 140, 0.96);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-st-copy-btn {
  background: #075985;
  border-color: rgba(126, 231, 255, 0.65);
  color: #f8fafc;
}
.aw-st-btn:hover,
.aw-st-pill:hover {
  background: rgba(28, 46, 78, 0.96);
  border-color: rgba(126, 200, 255, 0.78);
}
.aw-st-copy-btn:hover {
  background: #0369a1;
  border-color: #7ee7ff;
}
.aw-st-btn:focus-visible,
.aw-st-pill:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-st-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.aw-st-label {
  font-size: 12px;
  font-weight: 600;
  color: #eef6ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
  font-variant-numeric: tabular-nums;
}
.aw-st-sub {
  pointer-events: auto;
  box-sizing: border-box;
  margin: 0;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(11, 18, 32, 0.88);
  border: 1px solid rgba(118, 184, 255, 0.26);
  color: #cde0f5;
  font-size: 11px;
  text-align: center;
  max-width: min(560px, calc(100dvw - 28px));
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.aw-st-copy-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.aw-st-pace,
.aw-st-alt {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid rgba(140, 185, 240, 0.28);
  background: rgba(8, 14, 24, 0.72);
}
.aw-st-pace-btn,
.aw-st-alt-btn {
  min-height: 26px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: #dbeafe;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.aw-st-pace-btn:hover,
.aw-st-alt-btn:hover {
  background: rgba(28, 46, 78, 0.9);
  color: #ffffff;
}
.aw-st-pace-btn[aria-pressed="true"],
.aw-st-alt-btn[aria-pressed="true"] {
  background: #075985;
  border-color: #7ee7ff;
  color: #f8fafc;
}
.aw-st-pace-btn:focus-visible,
.aw-st-alt-btn:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-st-btn,
  .aw-st-pace-btn,
  .aw-st-alt-btn {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-st-btn,
  .aw-st-pill,
  .aw-st-pace-btn,
  .aw-st-alt-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-st-bar,
  .aw-st-pace,
  .aw-st-alt,
  .aw-st-sub {
    forced-color-adjust: auto;
    border: 1px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-st-pill,
  .aw-st-pill:hover:not(:disabled),
  .aw-st-btn,
  .aw-st-btn:hover:not(:disabled),
  .aw-st-copy-btn,
  .aw-st-copy-btn:hover:not(:disabled),
  .aw-st-pace-btn,
  .aw-st-pace-btn:hover:not(:disabled),
  .aw-st-alt-btn,
  .aw-st-alt-btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-st-btn:disabled,
  .aw-st-btn:disabled:hover,
  .aw-st-copy-btn:disabled,
  .aw-st-copy-btn:disabled:hover,
  .aw-st-pace-btn:disabled,
  .aw-st-pace-btn:disabled:hover,
  .aw-st-alt-btn:disabled,
  .aw-st-alt-btn:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-st-btn[aria-pressed="true"],
  .aw-st-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-st-btn[aria-pressed="true"]:focus-visible,
  .aw-st-pace-btn[aria-pressed="true"],
  .aw-st-pace-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-st-pace-btn[aria-pressed="true"]:focus-visible,
  .aw-st-alt-btn[aria-pressed="true"],
  .aw-st-alt-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-st-alt-btn[aria-pressed="true"]:focus-visible {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-st-label {
    color: inherit;
  }
  .aw-st-pill:focus-visible,
  .aw-st-btn:focus-visible,
  .aw-st-copy-btn:focus-visible,
  .aw-st-pace-btn:focus-visible,
  .aw-st-alt-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function pe(e){let t=X.get(e)??0;if(X.set(e,t+1),e.getElementById(J))return;let n=e.createElement(`style`);n.id=J,n.textContent=fe,(e.head??e.documentElement??e.body)?.appendChild(n)}function me(e){let t=(X.get(e)??0)-1;t<=0?(X.delete(e),e.getElementById(J)?.remove()):X.set(e,t)}function $(e,t,n){let r=e.createElement(`button`);return r.type=`button`,r.className=n,r.textContent=t,r}function he(e){if(!e)return!1;try{return e.hidden===!0||e.visibilityState===`hidden`}catch{return!1}}function ge(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc??(typeof document<`u`?document:void 0),i=n.win??(typeof window<`u`?window:void 0),a=typeof n.tickMs==`number`&&Number.isFinite(n.tickMs)?Math.floor(n.tickMs):60,o=Math.max(30,Math.min(6e4,a)),s=n.autoStartLoop??!0,c=n.pathname??(typeof i?.location?.pathname==`string`?i.location.pathname:`/r/`),l=re(c),u=e.spec,d=ue(e),f=n.altitudeProfile??n.route?.altitudeProfile??`vista-cruise`,h=n.route??(u?L(u,d,{ground:n.ground,altitudeProfile:f}):null),g=n.initialOpen??!0,_=!1,v=!1,y=null,b=h&&u?te(h,u,{reducedMotion:de(i,n.reducedMotion),pace:n.pace}):null;function x(){if(!(l||!e.sim||_)){_=!0;try{e.sim.send({v:1,type:`setMode`,mode:`fly`})}catch{}}}function S(t){if(l||!e.sim)return!1;x();try{return e.sim.send({v:1,type:`teleport`,pos:t.pos,look:[t.look[0],t.look[1]]}),!0}catch{return!1}}function C(){if(!r||typeof r.dispatchEvent!=`function`||typeof CustomEvent!=`function`)return;let e=b?.snapshot()??null;try{r.dispatchEvent(new CustomEvent(ne,{detail:{open:g,playing:e?.playing??!1,pace:e?.pace??`scenic`,altitudeProfile:f,stopIndex:e?.stopIndex??0,stopCount:e?.stopCount??0,label:e?.currentStop.label??``,legDistanceM:e?.legDistanceM??0,legEtaS:e?.legEtaS??0,title:h?.title??``,generatorId:h?.generatorId??``,sharedWorld:l}}))}catch{}}let w=null,T=null,E=null,D=null,O=null,k=null,A=null,j=null,M=null,N=null,P=null,F=new Map,z=new Map;function V(e){if(!w||!e||typeof e!=`object`)return!1;if(typeof w.contains==`function`)try{return w.contains(e)}catch{return!1}return e===w}function H(){if(!w||!T||!E)return;let t=b?.snapshot()??null;if(T.hidden=!g,E.hidden=g,E.setAttribute(`aria-expanded`,g?`true`:`false`),D&&(D.disabled=!t),k&&(k.disabled=!t),A&&(A.disabled=!t||!u),O){let n=!!(t&&!l&&e.sim);O.disabled=!n,O.setAttribute(`aria-pressed`,t?.playing?`true`:`false`),O.textContent=t?.playing?`Pause`:`Play`,O.title=l?`Solo /r/ worlds only (AG3)`:t?.playing?`Pause guided flyover`:`Start guided flyover`}M&&(M.textContent=t?`Stop ${t.stopIndex+1}/${t.stopCount} · ${t.currentStop.label}`:`Scenic Tour`);let n=t?.pace??`scenic`;for(let[e,t]of F)t.setAttribute(`aria-pressed`,e===n?`true`:`false`);for(let[e,t]of z)t.setAttribute(`aria-pressed`,e===f?`true`:`false`);if(N&&(N.hidden=!g||!t,t)){let e=B[t.pace],n=m[f],r=`Next ${ee(t.legDistanceM)} · ETA ${t.legEtaS}s`;l?N.textContent=`${t.currentStop.subtitle} · ${r} · Read-only preview on /w/ shared world (AG3)`:t.pauseReason===`player-takeover`?N.textContent=`${t.currentStop.subtitle} · ${r} · Paused for manual control`:t.reducedMotion&&t.playing?N.textContent=`${t.currentStop.subtitle} · ${n} · ${e} pace · ${r} · Reduced-motion calm viewpoint mode`:N.textContent=`${t.currentStop.subtitle} · ${n} · ${e} pace · ${r}`}}if(r?.body){pe(r),w=r.createElement(`div`),w.className=`aw-st-root`,w.dataset.panel=`scenic-tour`,N=r.createElement(`p`),N.className=`aw-st-sub`,N.setAttribute(`aria-live`,`polite`),T=r.createElement(`section`),T.className=`aw-st-bar`,T.setAttribute(`role`,`region`),T.setAttribute(`aria-label`,`Scenic Tour Controls`),D=$(r,`Prev`,`aw-st-btn`),D.setAttribute(`aria-label`,`Previous scenic stop`),D.addEventListener(`click`,()=>X.prev()),O=$(r,`Play`,`aw-st-btn`),O.addEventListener(`click`,()=>X.togglePlay()),M=r.createElement(`span`),M.className=`aw-st-label`,k=$(r,`Next`,`aw-st-btn`),k.setAttribute(`aria-label`,`Next scenic stop`),k.addEventListener(`click`,()=>X.next());let e=r.createElement(`div`);e.className=`aw-st-alt`,e.setAttribute(`role`,`group`),e.setAttribute(`aria-label`,`Tour altitude profile`);for(let t of p){let n=$(r,m[t],`aw-st-alt-btn`);n.dataset.altProfile=t,n.setAttribute(`aria-pressed`,t===f?`true`:`false`),n.addEventListener(`click`,()=>X.setAltitudeProfile(t)),z.set(t,n),e.appendChild(n)}let t=r.createElement(`div`);t.className=`aw-st-pace`,t.setAttribute(`role`,`group`),t.setAttribute(`aria-label`,`Tour pace`);for(let e of R){let n=$(r,B[e],`aw-st-pace-btn`);n.dataset.pace=e,n.setAttribute(`aria-pressed`,e===(b?.snapshot().pace??`scenic`)?`true`:`false`),n.addEventListener(`click`,()=>X.setPace(e)),F.set(e,n),t.appendChild(n)}A=$(r,`Copy Link`,`aw-st-btn aw-st-copy-btn`),A.dataset.action=`copy-tour-link`,A.setAttribute(`aria-label`,`Copy shareable Scenic Tour link`),A.addEventListener(`click`,()=>{X.copyTourLink()}),P=r.createElement(`span`),P.className=`aw-st-copy-status`,P.dataset.stCopyStatus=`true`,P.setAttribute(`role`,`status`),P.setAttribute(`aria-live`,`polite`),j=$(r,`Hide`,`aw-st-btn`),j.setAttribute(`aria-label`,`Hide Scenic Tour bar`),j.addEventListener(`click`,()=>X.setOpen(!1)),T.append(D,O,M,k,e,t,A,j),E=$(r,`Scenic Tour · Alt+Shift+U`,`aw-st-pill`),E.addEventListener(`click`,()=>X.setOpen(!0)),w.append(N,T,E,P),r.body.appendChild(w)}let U=e=>{if(!v){if((e.key===`Escape`||e.code===`Escape`)&&!e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&g){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||se(e,r)||oe(r)||ae(r))return;e.preventDefault(),e.stopPropagation(),X.setOpen(!1),E?.focus?.()}else ce(e,r)?(e.preventDefault(),e.stopPropagation(),X.setOpen(!g)):b?.snapshot().playing&&le(e)&&X.pause(`player-takeover`)}},W=e=>{!v&&b?.snapshot().playing&&(V(e.target)||X.pause(`player-takeover`))};i?.addEventListener(`keydown`,U,!0),i?.addEventListener(`pointerdown`,W,!0),i?.addEventListener(`touchstart`,W,!0),i?.addEventListener(`wheel`,W,!0);let G=null,K=e=>{v||(b?.setReducedMotion(e.matches),H())};if(typeof n.reducedMotion!=`boolean`&&typeof i?.matchMedia==`function`)try{G=i.matchMedia(`(prefers-reduced-motion: reduce)`),G.addEventListener?.(`change`,K)}catch{G=null}let q;try{q=e.onRingChange?.(e=>{!v&&e?.spec&&(u=e.spec,d=e.spawn,_=!1,l=re(typeof i?.location?.pathname==`string`?i.location.pathname:c),h=L(e.spec,e.spawn,{ground:n.ground,altitudeProfile:f}),b?.setRoute(h,e.spec),H(),C())})}catch{q=void 0}async function J(e){if(typeof n.copyText==`function`)try{return await n.copyText(e),!0}catch{return!1}let t=i?.navigator??(typeof navigator<`u`?navigator:void 0);if(t?.clipboard&&typeof t.clipboard.writeText==`function`)try{return await t.clipboard.writeText(e),!0}catch{}if(r?.body&&typeof r.execCommand==`function`){let t=r.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,r.body.appendChild(t);try{return t.select(),!!r.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1}let Y=s&&i&&typeof i.setInterval==`function`?i.setInterval(()=>{v||he(r)||X.step(o/1e3)},o):null;Y!==null&&Y.unref?.();let X={get open(){return g},get playing(){return b?.snapshot().playing??!1},get pace(){return b?.snapshot().pace??`scenic`},get altitudeProfile(){return f},get isSharedWorld(){return l},get route(){return h},setOpen(t){v||(g=!!t,!g&&b?.snapshot().playing?b.pause(`closed`):g&&e.exitPointerLock?.(),H(),C())},setPace(e){!v&&b&&(b.setPace(e),H(),C())},setAltitudeProfile(e){v||(e===`ridge-skim`||e===`vista-cruise`||e===`high-panorama`)&&(f=e,u&&(h=L(u,d,{ground:n.ground,altitudeProfile:f}),b?.setRoute(h,u,{preserveProgress:!0}),b?.snapshot().playing&&S(b.snapshot().pose)),H(),C())},getTourShareUrl(){let e=b?.snapshot();return!e||!u?null:I(u,e.currentStop,{baseHref:n.baseHref??(typeof i?.location?.href==`string`&&i.location.href.startsWith(`http`)?i.location.href:void 0),pathname:typeof i?.location?.pathname==`string`&&i.location.pathname.startsWith(`/`)?i.location.pathname:c,stopIndex:e.stopIndex,pace:e.pace,altitudeProfile:f})},async copyTourLink(){if(v)return!1;let e=X.getTourShareUrl();if(!e)return!1;let t=await J(e);return!v&&(P&&(P.textContent=t?`Copied Scenic Tour link for Stop ${(b?.snapshot().stopIndex??0)+1}`:`Could not copy Scenic Tour link`),A&&(A.textContent=t?`Copied`:`Copy Failed`,y!==null&&clearTimeout(y),y=setTimeout(()=>{y=null,!v&&A&&(A.textContent=`Copy Link`)},1800),y.unref?.()),t)},play(){if(v||!b||l||!e.sim)return!1;let t=b.play();return t&&S(b.snapshot().pose),H(),C(),t},pause(e=`manual`){!v&&b&&(b.pause(e),H(),C())},togglePlay(){if(v||!b||l||!e.sim)return!1;let t=b.togglePlay();return t&&S(b.snapshot().pose),H(),C(),t},next(){!v&&b&&(S(b.next()),H(),C())},prev(){!v&&b&&(S(b.prev()),H(),C())},goTo(e){!v&&b&&(S(b.goTo(e)),H(),C())},step(e=o/1e3){if(v||!b||l)return;let t=b.snapshot();if(!t.playing)return;let n=t.stopIndex,r=b.step(e),i=b.snapshot();i.reducedMotion&&i.stopIndex===n||S(r),i.stopIndex!==n&&(H(),C())},snapshot(){return b?.snapshot()??null},stop(){if(!v){if(v=!0,b?.pause(`closed`),y!==null&&(clearTimeout(y),y=null),Y!==null&&i)try{i.clearInterval(Y)}catch{}try{i?.removeEventListener(`keydown`,U,!0),i?.removeEventListener(`pointerdown`,W,!0),i?.removeEventListener(`touchstart`,W,!0),i?.removeEventListener(`wheel`,W,!0)}catch{}try{G?.removeEventListener?.(`change`,K)}catch{}try{q?.()}catch{}F.clear(),z.clear();try{w?.remove()}catch{}if(w=null,r)try{me(r)}catch{}}}};return H(),C(),X}export{ge as attachScenicTour};