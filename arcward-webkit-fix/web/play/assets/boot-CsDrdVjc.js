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
const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/src-CBSex7a3.js","assets/rolldown-runtime-DK3Fl9T5.js","assets/frame-yield-Ci6ZZjFz.js","assets/explore-L_dOJDhM.js","assets/worldgen-D-P8Obk8.js"])))=>i.map(i=>d[i]);
import{Jn as e,K as t,Kn as n,U as r,W as i,Wn as a,gn as o}from"./frame-yield-Ci6ZZjFz.js";import{Jt as s,Qt as c,Xt as l,Yt as u,Zt as d,qt as f}from"./src-B7L4aCzj.js";var p=`Alt+Shift+=`,m=u,h=.72,g=5e4,_=`arcward:craft-flight-envelope`,v=Object.freeze([80,140,240,360,500]),y=1.5,b=2*Math.PI,x=1/64,S=180/Math.PI,C=new Set([`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`]),ee=Object.freeze([{id:`low-180`,label:`Low 180 m`,shortLabel:`Low 180 m`,description:`Low scenic glide over valleys, rivers & coastlines`,baseAglM:180},{id:`vista-650`,label:`Vista 650 m`,shortLabel:`Vista 650 m`,description:`Mid-high panoramic altitude across regions & biomes`,baseAglM:650},{id:`high-1600`,label:`High 1,600 m`,shortLabel:`High 1,600 m`,description:`High-altitude horizon vista (clamped <= 0.85 R on cylinders)`,baseAglM:1600},{id:`axis-072r`,label:`Axis 0.72 R`,shortLabel:`Axis 0.72 R`,description:`Low-G near-axis cruise inside closed O’Neill cylinders`,baseAglM:null,cylinderFrac:h,cylinderOnly:!0}]),te=Object.freeze([{id:`spinward`,label:`Spinward 0°`,shortLabel:`Spinward 0°`,headingDeg:0,headingRad:0,description:`Cruise spinward (+s) along the ring circumference`},{id:`rim-plus`,label:`+Rim 90°`,shortLabel:`+Rim 90°`,headingDeg:90,headingRad:Math.PI*.5,description:`Cruise cross-ring toward +Rim (+u)`},{id:`anti-spin`,label:`Anti-Spin 180°`,shortLabel:`Anti-Spin 180°`,headingDeg:180,headingRad:Math.PI,description:`Cruise anti-spinward (-s) along the ring circumference`},{id:`rim-minus`,label:`-Rim 270°`,shortLabel:`-Rim 270°`,headingDeg:270,headingRad:-Math.PI*.5,description:`Cruise cross-ring toward -Rim (-u)`}]),ne=Object.freeze([{id:`off`,label:`Off`,shortLabel:`Off`,description:`Manual flight control`,targetAglM:0,targetSpeedMps:0},{id:`low-skim`,label:`Low Skim (35 m)`,shortLabel:`Low Skim 35 m`,description:`Terrain-hugging valley & coastline flight with forward cliff avoidance`,altitudePreset:`low-skim`,targetAglM:f[`low-skim`],targetSpeedMps:s[`low-skim`]},{id:`scenic`,label:`Scenic Cruise (240 m)`,shortLabel:`Scenic 240 m`,description:`Balanced mid-altitude terrain-following tour over ridges and oceans`,altitudePreset:`scenic`,targetAglM:f.scenic,targetSpeedMps:s.scenic},{id:`horizon`,label:`Horizon Cruise (900 m)`,shortLabel:`Horizon 900 m`,description:`High-speed panoramic cruise showing the full curving ring or cylinder arch`,altitudePreset:`horizon`,targetAglM:f.horizon,targetSpeedMps:s.horizon},{id:`orbit`,label:`Orbit Here`,shortLabel:`Orbit Here`,description:`Smooth circular sightseeing loiter around your current position`,targetAglM:180,targetSpeedMps:65},{id:`circuit`,label:`4-Stop Scenic Circuit`,shortLabel:`Circuit 4-Stop`,description:`Wrap-safe 4-waypoint generator tour with Option B land-strip safety`,targetAglM:180,targetSpeedMps:90},{id:`orbital-climb`,label:`Orbital Climb (50 km)`,shortLabel:`Orbital Climb`,description:`High-rate atmospheric-to-RCS climb to M6 Orbital Handoff (clamped <= 0.85 R on cylinders)`,targetAglM:g,targetSpeedMps:360}]),w={"ring-v1":{title:`Ringworld 4-Stop Ridge & Bay Circuit`,stops:[`Coastal Bay Leg`,`Highland Ridge Crest`,`River Valley Sweep`,`Sunlit Arch Return`],defaultAglM:180,speedMps:90},"archipelago-v1":{title:`Archipelago Island-Hop Circuit`,stops:[`Turquoise Lagoon`,`Volcanic Atoll Peak`,`Coral Reef Channel`,`Deep Basin Return`],defaultAglM:140,speedMps:85},"canyon-rift-v1":{title:`Canyon Rift Gorge Circuit`,stops:[`Sandstone Rim`,`Mesa Plateau Crest`,`Tectonic River Gorge`,`Escarpment Return`],defaultAglM:200,speedMps:92},"alpine-fjord-v1":{title:`Alpine Fjord & Cirque Circuit`,stops:[`Sapphire Fjord Inlet`,`Snowy Cirque Ridge`,`Hanging Tarn Basin`,`Glacier Wall Return`],defaultAglM:220,speedMps:92},"terraced-garden-v1":{title:`Terraced Garden Canal Circuit`,stops:[`Grand Axial Canal`,`Upper Terrace Steps`,`Orchard Feeder Run`,`Pastoral Basin Return`],defaultAglM:150,speedMps:82},"volcanic-caldera-v1":{title:`Volcanic Caldera Rim Circuit`,stops:[`Obsidian Crater Rim`,`Turquoise Caldera Lake`,`Geothermal Vent Shelf`,`Basalt Ridge Return`],defaultAglM:210,speedMps:92},"coral-atoll-v1":{title:`Coral Atoll Barrier Circuit`,stops:[`Emerald Shoal Run`,`White-Sand Motu Arc`,`Tidal Reef Pass`,`Lagoon Horizon Return`],defaultAglM:120,speedMps:82},"desert-dunes-v1":{title:`Desert Erg & Oasis Circuit`,stops:[`Barchan Dune Crest`,`Sandstone Yardangs`,`Emerald Oasis Basin`,`Star-Dune Return`],defaultAglM:160,speedMps:88},"glacial-icecap-v1":{title:`Glacial Icecap & Nunatak Circuit`,stops:[`Calving Ice-Shelf Bay`,`Granite Nunatak Peak`,`Meltwater Outlet Gorge`,`Polar Dome Return`],defaultAglM:210,speedMps:92},"fist-of-god-v1":{title:`Fist-of-God Spire Circuit`,stops:[`Crater Rim Approach`,`Fist-of-God Spire Flank`,`Ejecta Fan Valley`,`Moat Basin Return`],defaultAglM:260,speedMps:100},"karst-towers-v1":{title:`Karst Spire & River Circuit`,stops:[`Jade River Bend`,`Limestone Spire Cluster`,`Doline Sinkhole Pool`,`Misty Valley Return`],defaultAglM:190,speedMps:86},"braided-delta-v1":{title:`Braided River Delta Circuit`,stops:[`Sandbar Shoals`,`Interlacing Channels`,`Oxbow Backwater`,`Alluvial Bluff Return`],defaultAglM:140,speedMps:84},"mesa-buttes-v1":{title:`Red-Rock Mesa & Butte Circuit`,stops:[`Terracotta Arroyo Wash`,`Caprock Tableland`,`Desert Oasis Bend`,`Monument Rim Return`],defaultAglM:190,speedMps:90},"basalt-columns-v1":{title:`Basalt Columns & Sea-Stack Circuit`,stops:[`Hexagonal Sea-Cliff`,`Causeway Terrace`,`Tidal Surge Inlet`,`Headland Stack Return`],defaultAglM:170,speedMps:88},"salt-flats-v1":{title:`Salar Salt Flats Mirage Circuit`,stops:[`Mirror Brine Pan`,`Salt Rim Highland`,`Polygonal Crust Plain`,`Sky-Mirror Return`],defaultAglM:120,speedMps:95},"cloud-forest-v1":{title:`Tepui Cloud Forest Circuit`,stops:[`Misty Jungle Valley`,`Tabletop Tepui Summit`,`Waterfall Plunge Pool`,`Canopy Gorge Return`],defaultAglM:210,speedMps:90},"badlands-hoodoos-v1":{title:`Painted Badlands & Hoodoos Circuit`,stops:[`Terracotta Arroyo`,`Fluted Hoodoo Spires`,`Painted Rim Terrace`,`Red-Rock Return`],defaultAglM:190,speedMps:90},"glacial-lagoons-v1":{title:`Iceberg Glacial Lagoons Circuit`,stops:[`Proglacial Lagoon`,`Calving Glacier Wall`,`Braided Outwash Flat`,`Barrier Spit Return`],defaultAglM:185,speedMps:90},"oneill-habitat-v1":{title:`O'Neill Continuous Cylinder Circuit`,stops:[`Valley Floor Glide`,`Mid-Cylinder Curve`,`End-Cap Approach`,`Opposite Ridge Return`],defaultAglM:180,speedMps:85},"oneill-banded-v1":{title:`O'Neill Option B Land-Strip Circuit`,stops:[`Land Strip 1 South`,`Land Strip 1 Rim`,`Land Strip 1 North`,`Land Strip 1 Center`],defaultAglM:180,speedMps:85},"sea-stacks-v1":{title:`Sea-Stacks & Archway Circuit`,stops:[`Chalk Stack Pillars`,`Sea-Arch Channel`,`Tidal Surf Shelf`,`Headland Cliff Return`],defaultAglM:150,speedMps:86},"limestone-cenotes-v1":{title:`Limestone Cenotes & Sinkhole Circuit`,stops:[`Emerald Cenote Ring`,`Karst Sinkhole Rim`,`Canopy Terrace Run`,`Underground Basin Return`],defaultAglM:165,speedMps:86},"mangrove-deltas-v1":{title:`Mangrove Deltas & Tidal Canopy Circuit`,stops:[`Tidal Root-Channel Run`,`Delta Hammock Ridge`,`Sheltered Backwater Lagoon`,`Estuary Canopy Return`],defaultAglM:135,speedMps:82},"obsidian-steppes-v1":{title:`Obsidian Steppes & Volcanic Rift Circuit`,stops:[`Black-Glass Terrace Run`,`Basalt Rift Escarpment`,`Geothermal Fissure Basin`,`Obsidian Plateau Return`],defaultAglM:185,speedMps:92},"bioluminescent-fjords-v1":{title:`Bioluminescent Fjords & Sea-Glow Circuit`,stops:[`Luminous Fjord Narrows`,`Hanging Meltwater Bench`,`Phosphor Twilight Cove`,`Glacial Sea-Cliff Return`],defaultAglM:175,speedMps:88},"redwood-calderas-v1":{title:`Redwood Calderas & Misty Basin Circuit`,stops:[`Giant Redwood Canopy Run`,`Volcanic Caldera Rim`,`Thermal Cedar Ravine`,`Misty Crater Lake Return`],defaultAglM:195,speedMps:86}};Object.freeze(Object.keys(w));function T(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function E(e,t){if(!(t>0)||!Number.isFinite(t))return 0;let r=t*x;if(r>0&&Number.isFinite(r)){let i=n(n(e.ts0,r)*64+n(e.s,t),t);if(Number.isFinite(i))return i}let i=a(e);return Number.isFinite(i)?n(i,t):0}function D(e,t,n,r){if(!e)return 0;try{let i=e(t,n,r);return Number.isFinite(i)?i:0}catch{return 0}}function O(e,t,n){return Math.max(t,Math.min(n,e))}function re(e){let t=e;for(;t>Math.PI;)t-=b;for(;t<-Math.PI;)t+=b;return t}function k(e){for(let t of ne)if(t.id===e)return t;return ne[0]}function A(e){if(e?.ends!==`caps`)return 0;let t=typeof e.generator==`string`&&e.generator.trim().toLowerCase()===`oneill-banded-v1`?6:1,n=typeof e.bands==`number`&&Number.isFinite(e.bands)?e.bands:t;if(!Number.isFinite(n)||n<2)return 0;let r=Math.floor(n);return r%2==0?Math.min(12,Math.floor(r/2)):Math.min(12,r)}function ie(e){return A(e)>0}function j(e,t,n,r){let i=A(e);if(i<=0||!e)return{supported:!1,bandPairs:0,stripKind:`open`,stripIndex:0,stripLabel:`Open Ring`,layoutLabel:`Open`,guardStatus:`n/a`,guardLabel:`Open habitat`};let a=Number.isFinite(e.circumferenceM)&&e.circumferenceM>64?e.circumferenceM:20480,o=E(t,a)/a*i,s=Math.floor(o)%i,c=o-Math.floor(o)<.5?`land`:`window`,l=s+1,u=`${i}L+${i}W`,d=c===`land`?`Land Strip ${l}/${i}`:`Glass Window Strip ${l}/${i}`,f,p;return n?r?(f=`steering`,p=`Corridor guard steering back to Land Strip`):c===`window`?(f=`armed`,p=`Corridor guard armed (will steer into Land Strip)`):(f=`armed`,p=`Corridor guard armed (inside habitable Land Strip)`):(f=`off`,p=`Corridor guard off (free window flight)`),{supported:!0,bandPairs:i,stripKind:c,stripIndex:l,stripLabel:d,layoutLabel:u,guardStatus:f,guardLabel:p}}function M(e){for(let t of ee)if(t.id===e)return t;return ee[0]}function ae(e){for(let t of te)if(t.id===e)return t;return te[0]}function N(e,t){let n=Number.isFinite(e)?Math.max(10,e):180;if(t?.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0){let e=Math.max(10,Math.floor(t.radiusM*m));return Math.min(n,e)}return n}function oe(e){return N(g,e)}var se=new Set([`surface-aero`,`stratosphere-blend`,`exosphere-rcs`,`orbital-handoff`,`oneill-axial-lowg`]);function P(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=T(t,`regime`);if(typeof n!=`string`||!se.has(n))return null;let r=T(t,`altitudeM`),i=T(t,`aeroAuthority`),a=T(t,`rcsAuthority`),o=T(t,`localGravityG`),s=T(t,`landingWarning`),c=typeof r==`number`&&Number.isFinite(r)?Math.max(0,r):0,l=typeof i==`number`&&Number.isFinite(i)?O(i,0,1):0,u=O(typeof a==`number`&&Number.isFinite(a)?a:1-l,0,1),d=typeof o==`number`&&Number.isFinite(o)?O(o,0,5):1,f=typeof s==`string`&&s.trim().length>0?s.trim():null;return{regime:n,altitudeM:c,aeroAuthority:l,rcsAuthority:u,localGravityG:d,orbitalHandoffReady:T(t,`orbitalHandoffReady`)===!0,isOneillCylinder:T(t,`isOneillCylinder`)===!0,ceilingExceeded:T(t,`ceilingExceeded`)===!0,overOptionBWindow:T(t,`overOptionBWindow`)===!0,landingSafe:T(t,`landingSafe`)!==!1,landingWarning:f}}function F(e){switch(e){case`surface-aero`:return`Surface Aero`;case`stratosphere-blend`:return`Aero/RCS Blend`;case`exosphere-rcs`:return`Exosphere RCS`;case`orbital-handoff`:return`Orbital Handoff`;case`oneill-axial-lowg`:return`Axial Low-G`}}function ce(e,t,n,r=null){let i=n?.ends===`caps`,a=oe(n),o=Number.isFinite(t)?Math.max(0,t):0,s=O(o/Math.max(1,a),0,1),c=!i&&(!!r?.orbitalHandoffReady||s>=.96);if(!e)return{active:!1,phase:`idle`,targetAltM:a,progress01:s,handoffReady:c,cylinderClamped:i,statusLabel:i?`Closed Cylinder Cap · <= ${a.toLocaleString(`en-US`)} m (0.85 R)`:`Standby · M6 Handoff Target ${(a/1e3).toFixed(0)} km`};if(i){let e=s>=.96;return{active:!0,phase:e?`cylinder-ceiling`:`aero-climb`,targetAltM:a,progress01:s,handoffReady:!1,cylinderClamped:!0,statusLabel:e?`Cylinder Ceiling 0.85 R · ${Math.round(o).toLocaleString(`en-US`)} / ${a.toLocaleString(`en-US`)} m`:`Interior Climb · ${Math.round(o).toLocaleString(`en-US`)} / ${a.toLocaleString(`en-US`)} m (0.85 R cap)`}}if(c)return{active:!0,phase:`orbital-handoff`,targetAltM:a,progress01:s,handoffReady:!0,cylinderClamped:!1,statusLabel:`Orbital Handoff Ready · ${(o/1e3).toFixed(1)} km (M6 Launch Window)`};let l=s>=.45||r?.regime===`stratosphere-blend`||r?.regime===`exosphere-rcs`;return{active:!0,phase:l?`rcs-transition`:`aero-climb`,targetAltM:a,progress01:s,handoffReady:!1,cylinderClamped:!1,statusLabel:l?`RCS Transition · ${(o/1e3).toFixed(1)} / ${(a/1e3).toFixed(0)} km`:`Aero Ascent · ${(o/1e3).toFixed(1)} / ${(a/1e3).toFixed(0)} km`}}function I(e,t){let n=M(e);return n.cylinderFrac===void 0?N(n.baseAglM??180,t):t?.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0?N(Math.round(t.radiusM*n.cylinderFrac),t):N(1600,t)}function L(e,t,n){let r=I(t,n);return e.altitudePresetId=t,e.targetAglOverrideM=r,e.orbitTarget&&={...e.orbitTarget,pos:{...e.orbitTarget.pos,h:r}},r}function le(e,t){let n=ae(t);return e.headingSnapId=n.id,e.desiredHeadingRad=n.headingRad,n}function R(e){return e.repeat||e.isComposing||e.keyCode===229?!1:e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code===`Equal`}function ue(e){return e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey?!1:C.has(e.code)}function de(e,t){return!Number.isFinite(e)||!Number.isFinite(t)?!1:Math.hypot(e,t)>=8}function z(e,t){return N(Number.isFinite(e)?O(Math.round(e),80,500):140,t)}function B(t,r,i={}){let a=(typeof t.generator==`string`&&t.generator.trim().length>0?t.generator:o).trim().toLowerCase(),s=(Object.hasOwn(w,a)?w[a]:void 0)??{title:`${a.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `)} 4-Stop Circuit`,stops:[`Origin Leg`,`Ridge Crest`,`Valley Sweep`,`Horizon Return`],defaultAglM:180,speedMps:90},c=Number.isFinite(t.circumferenceM)&&t.circumferenceM>64?t.circumferenceM:20480,l=Math.max(400,(Number.isFinite(t.widthM)?t.widthM:4e3)*.5),u=t.ends===`caps`?l*.72:l*.84,d=N(i.aglM??s.defaultAglM,t),f=A(t),p=(e,t,n)=>{if(!i.sampleHeightM)return 0;try{let r=i.sampleHeightM(e,t,n);return Number.isFinite(r)?r:0}catch{return 0}},m=(r,i,a,o)=>{let l=n(r,c),f=Math.floor(l*x),m=l-f*64,h=O(i,-u,u),g=Math.max(0,p(f,m,h)),_=N(Math.round(d*o),t),v=N(g+_,t);return{label:a,pos:e({ts0:f,s:m,u:h,h:v},c),targetAglM:_,targetSpeedMps:s.speedMps,arrivalRadiusM:180}};if(f>0){let e=E(r,c),t=Math.floor(e/c*f)%f,n=c/f,i=t*n,o=Math.min(2600,u*.55),l=O(Number.isFinite(r.u)?r.u:0,-u*.4,u*.4),d=t+1,p=[m(i+n*.2,l+o*.45,`Land Strip ${d}/${f} · ${s.stops[0]}`,.95),m(i+n*.34,l+o*.75,`Land Strip ${d}/${f} · ${s.stops[1]}`,1.1),m(i+n*.32,l-o*.45,`Land Strip ${d}/${f} · ${s.stops[2]}`,1.05),m(i+n*.18,l-o*.15,`Land Strip ${d}/${f} · ${s.stops[3]}`,1)];return{generatorId:a,title:s.title,waypoints:p}}let h=E(r,c),g=Number.isFinite(r.u)?r.u:0,_=Math.min(2200,c*.08),v=Math.min(1200,u*.45),y=[m(h+_*.55,g+v*.35,s.stops[0],.9),m(h+_*1.15,g+v*.85,s.stops[1],1.15),m(h+_*1.7,g-v*.45,s.stops[2],1.05),m(h+_*.35,g-v*.65,s.stops[3],1)];return{generatorId:a,title:s.title,waypoints:y}}function V(e,t,n={}){let r;try{let e=new URL(n.baseHref??`https://arcward.app/r/`);r=e.protocol===`http:`||e.protocol===`https:`?e:new URL(`https://arcward.app/r/`)}catch{r=new URL(`https://arcward.app/r/`)}typeof n.pathname==`string`&&n.pathname.startsWith(`/`)&&!n.pathname.startsWith(`//`)&&(r.pathname=n.pathname);let i=(r.searchParams.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(Boolean);i.includes(`flight-autopilot`)||i.push(`flight-autopilot`),r.searchParams.set(`flags`,i.join(`,`));let o=a(t),s=Number.isFinite(o)?o:typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?E(t,e.circumferenceM):0;return r.searchParams.set(`s`,String(Math.round(s))),r.searchParams.set(`u`,String(Math.round(Number.isFinite(t.u)?t.u:0))),r.searchParams.set(`alt`,String(Math.round(Number.isFinite(t.h)?t.h:0))),e.generator&&e.generator!==`ring-v1`&&r.searchParams.set(`generator`,e.generator),r.searchParams.set(`apMode`,`circuit`),r.searchParams.set(`apLoop`,n.loop===!1?`0`:`1`),r.searchParams.set(`apContour`,n.contourFollow===!1?`0`:`1`),typeof n.contourTargetAglM==`number`&&Number.isFinite(n.contourTargetAglM)&&r.searchParams.set(`apAgl`,String(Math.round(n.contourTargetAglM))),typeof n.stopNumber==`number`&&Number.isFinite(n.stopNumber)&&r.searchParams.set(`apStop`,String(Math.max(1,Math.floor(n.stopNumber)))),r.toString()}function fe(e,t=!0){let n=e?.pos?{...e.pos}:{ts0:0,s:0,u:0,h:40},r=Number.isFinite(e?.look[0])?e?.look[0]??0:0;return{preset:`off`,pos:n,yawRad:r,pitchRad:O(Number.isFinite(e?.look[1])?e?.look[1]??0:0,-1.2,1.2),speedMps:0,verticalSpeedMps:0,desiredHeadingRad:r,altitudePresetId:null,targetAglOverrideM:null,headingSnapId:null,orbitTarget:null,stayOnLandStrip:t,contourFollow:!0,contourTargetAglM:140,contourAglExplicit:!1,circuitLoop:!0,circuitPlan:null,guidance:l(`cruise`),lastGroundH:0,craftEnvelope:null}}function pe(e,t,r,i,a){if(e.pos={...i.pos},e.yawRad=re(Number.isFinite(i.look[0])?i.look[0]:0),e.pitchRad=O(Number.isFinite(i.look[1])?i.look[1]:0,-1.2,1.2),e.desiredHeadingRad=e.yawRad,e.altitudePresetId=null,e.targetAglOverrideM=null,e.headingSnapId=null,e.preset=t,e.verticalSpeedMps=0,t===`off`)return e.speedMps=0,e.orbitTarget=null,e.circuitPlan=null,d(e.guidance,`cruise`),e;let o=k(t);if(e.speedMps=Math.max(24,o.targetSpeedMps*.72),t===`orbit`){let t=O(Math.min(320,r.widthM*.14),120,420),a=e.yawRad+Math.PI*.5,s=n(E(i.pos,r.circumferenceM)+Math.cos(a)*t,r.circumferenceM),c=Math.floor(s*x),l=s-c*64,u=r.widthM*.5,f=r.ends===`caps`?u*.72:u*.88;e.orbitTarget={pos:{ts0:c,s:l,u:O(i.pos.u+Math.sin(a)*t,-f,f),h:Math.max(i.pos.h,o.targetAglM)},orbitRadiusM:t,orbitDirection:1},e.circuitPlan=null,d(e.guidance,`orbit`)}else t===`circuit`?(e.orbitTarget=null,e.circuitPlan=B(r,i.pos,{sampleHeightM:a,aglM:e.contourAglExplicit?e.contourTargetAglM:void 0}),d(e.guidance,`circuit`)):(e.orbitTarget=null,e.circuitPlan=null,d(e.guidance,`cruise`));return e}function me(t,r,i,a,o=!1){if(t.preset===`off`)return null;let s=O(Number.isFinite(i)?i:1/60,.001,.2),l=k(t.preset),u=l.targetSpeedMps*(o?.65:1),d=t.preset===`orbital-climb`,f=N(t.targetAglOverrideM===null?d?oe(r):t.contourFollow&&t.contourAglExplicit?t.contourTargetAglM:l.targetAglM:t.targetAglOverrideM,r),p=t.preset===`orbit`?`orbit`:t.preset===`circuit`?`circuit`:`cruise`,h=t.stayOnLandStrip&&ie(r),g=A(r),_=g>0&&!(typeof r.bands==`number`&&Number.isFinite(r.bands))?{...r,bands:g*2}:r,v=a?(e,t,n)=>D(a,e,t,n):null,b=E(t.pos,r.circumferenceM),S=Math.abs(t.pos.ts0)<1e11?t.pos:{ts0:Math.floor(b*x),s:b-Math.floor(b*x)*64,u:Number.isFinite(t.pos.u)?t.pos.u:0,h:Number.isFinite(t.pos.h)?t.pos.h:0},C=c(t.guidance,{spec:_,pos:S,yawRad:t.yawRad,speedMps:Math.max(12,t.speedMps),verticalSpeedMps:t.verticalSpeedMps,mode:p,altitudePreset:!d&&t.targetAglOverrideM===null&&!(t.contourFollow&&t.contourAglExplicit)?l.altitudePreset:void 0,targetAglM:f,targetSpeedMps:u,desiredHeadingRad:t.desiredHeadingRad,target:t.orbitTarget,waypoints:p===`circuit`?t.circuitPlan?.waypoints??null:null,loop:t.circuitLoop,contourFollow:!d&&t.contourFollow,stayOnLandStrip:h,reducedMotion:o,sampleHeightM:v},s),ee=O(s*2.2,0,1),te=u*O(.75+C.commandedThrottle01*.45,.7,1.2);t.speedMps=O(t.speedMps+(te-t.speedMps)*ee,18,l.targetSpeedMps*1.25),t.yawRad=re(t.yawRad+C.commandedYawRateRadS*s),(C.cylinderCapGuardActive||C.landStripGuardActive)&&(t.desiredHeadingRad=t.yawRad,t.headingSnapId=null);let ne=t.speedMps*s,w=Math.cos(t.yawRad)*ne,T=Math.sin(t.yawRad)*ne,j=n(E(t.pos,r.circumferenceM)+w,r.circumferenceM),M=Math.floor(j*x),ae=j-M*64,se=r.widthM*.5,P=r.ends===`caps`?se*.94:se*.96,F=O(t.pos.u+T,-P,P);if(d){let e=o?160:480,n=O((f-t.pos.h)*.55,-32,e),r=O(s*(o?2.5:4.5),0,1);t.verticalSpeedMps+=(n-t.verticalSpeedMps)*r}else t.verticalSpeedMps=C.commandedClimbMps;let ce=D(a,M,ae,F);t.lastGroundH=ce;let I=ce;if(a){let e=Math.max(24,t.speedMps*y),i=n(j+Math.cos(t.yawRad)*e,r.circumferenceM),o=Math.floor(i*x),s=D(a,o,i-o*64,O(F+Math.sin(t.yawRad)*e,-P,P));s>I&&(I=s)}let L=t.pos.h+t.verticalSpeedMps*s,le=Math.max(0,I)+18;if(L<le&&(L=le,t.verticalSpeedMps<0&&(t.verticalSpeedMps=0)),r.ends===`caps`&&Number.isFinite(r.radiusM)&&r.radiusM>0){let e=Math.floor(r.radiusM*m);L>e&&(L=e,t.verticalSpeedMps>0&&(t.verticalSpeedMps=0))}let R=e({ts0:M,s:ae,u:F,h:L},r.circumferenceM);t.pos=R;let ue=d?O(Math.atan2(t.verticalSpeedMps,Math.max(30,t.speedMps))*.65,-.2,.42):O(C.commandedPitchRad*.5-.06,-.36,.34);return t.pitchRad+=(ue-t.pitchRad)*O(s*4.5,0,1),{pos:R,look:[t.yawRad,t.pitchRad]}}function H(e,t){let r=e.preset!==`off`,i=ce(e.preset===`orbital-climb`,e.pos.h,t,e.craftEnvelope),a=[];r&&(e.guidance.contourFollowActive&&a.push(`Contour AGL`),e.guidance.cliffAvoidanceActive&&a.push(`Cliff Avoid`),e.guidance.cylinderCapGuardActive&&a.push(`End-Cap Turn`),(e.guidance.cylinderCeilingGuardActive||i.active&&i.phase===`cylinder-ceiling`)&&a.push(`Axis Ceiling`),e.guidance.landStripGuardActive&&a.push(`Land Strip`),i.active&&a.push(i.handoffReady?`Orbital Handoff`:`Orbital Climb`));let s=Math.round(n(e.yawRad*S,360)),c=Math.round(e.guidance.commandedBankRad*S),l=Math.max(0,e.pos.h-Math.max(0,e.lastGroundH)),u=k(e.preset),d=z(e.contourTargetAglM,t),f=e.targetAglOverrideM===null?e.contourFollow&&e.contourAglExplicit?d:u.targetAglM:e.targetAglOverrideM,p=r?Math.round(N(f,t)):0,m=j(t,e.pos,e.stayOnLandStrip,r&&e.guidance.landStripGuardActive),h=e.contourFollow?`Contour · +${d} m AGL`:`Contour · Off`,g=e.preset===`circuit`&&!!e.circuitPlan,_=(typeof t?.generator==`string`&&t.generator.trim().length>0?t.generator:o).trim().toLowerCase(),v=e.circuitPlan,y=v?.waypoints.length??4,b=g?Math.max(0,Math.min(y-1,e.guidance.waypointIndex)):0,x=b+1,C=Math.max(1,e.guidance.completedLaps+1),ee=v?.waypoints[b]?.label??`Ready`,te=v?.title??(Object.hasOwn(w,_)?w[_]?.title:void 0)??`4-Stop Scenic Circuit`,ne={active:g,generatorId:v?.generatorId??_,title:te,stopIndex:b,stopNumber:x,stopCount:y,stopLabel:ee,lapNumber:C,completedLaps:e.guidance.completedLaps,loop:e.circuitLoop,completed:e.guidance.circuitCompleted,distanceToStopM:g?Math.round(e.guidance.distanceToTargetM):0,readoutLabel:g?e.guidance.circuitCompleted?`Circuit Complete · Orbiting Stop ${x}/${y}`:`Stop ${x}/${y} · Lap ${C}`:`Standby · ${te}`};return{preset:e.preset,active:r,altitudeM:Math.round(e.pos.h),aglM:Math.round(l),targetAglM:p,altitudePresetId:e.altitudePresetId,speedMps:Math.round(r?e.speedMps:0),headingDeg:s,headingSnapId:e.headingSnapId,bankDeg:c,activeGuards:a,stayOnLandStrip:e.stayOnLandStrip,supportsLandStrip:m.supported,corridor:m,contourFollow:e.contourFollow,contourFollowActive:r&&e.guidance.contourFollowActive,contourTargetAglM:d,contourBadgeLabel:h,circuit:ne,orbital:i,craftEnvelope:e.craftEnvelope}}var he=`aw-flight-autopilot-styles`,U=new WeakMap,W={};function G(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}return r(e)}var ge=`
.aw-fa-host {
  position: fixed;
  left: 14px;
  top: 374px;
  z-index: 26;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
}
@media (max-height: 560px), (max-width: 600px) {
  .aw-fa-host {
    top: clamp(110px, 38dvh, 374px);
    max-width: calc(100vw - 28px);
    flex-wrap: wrap;
  }
}
html.aw-clean .aw-fa-host,
body.aw-clean .aw-fa-host,
.aw-clean .aw-fa-host,
body:has(.aw-ui.aw-clean) .aw-fa-host,
.aw-ui.aw-clean .aw-fa-host,
html.aw-clean dialog.aw-fa-dialog,
body.aw-clean dialog.aw-fa-dialog,
.aw-clean dialog.aw-fa-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-fa-dialog,
.aw-ui.aw-clean dialog.aw-fa-dialog {
  display: none;
}
.aw-fa-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.45);
  background: rgba(11, 18, 32, 0.92);
  color: #f0f6fc;
  font: 600 13px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-fa-pill[data-active="true"] {
  border-color: rgba(56, 189, 248, 0.92);
  background: rgba(12, 54, 84, 0.94);
}
.aw-fa-pill:hover,
.aw-fa-btn:hover,
.aw-fa-chip:hover,
.aw-fa-quick-off:hover {
  background: rgba(24, 42, 74, 0.96);
  border-color: rgba(125, 211, 252, 0.85);
}
.aw-fa-pill:focus-visible,
.aw-fa-btn:focus-visible,
.aw-fa-chip:focus-visible,
.aw-fa-quick-off:focus-visible,
.aw-fa-switch:focus-visible,
.aw-fa-close:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-fa-kbd {
  font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(125, 211, 252, 0.35);
  border-radius: 5px;
  padding: 2px 5px;
}
.aw-fa-quick-off {
  appearance: none;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid rgba(248, 113, 113, 0.65);
  background: rgba(69, 18, 24, 0.92);
  color: #fee2e2;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-fa-quick-off[hidden],
.aw-fa-strip-row[hidden],
.aw-fa-corridor[hidden],
.aw-fa-envelope[hidden],
.aw-fa-chip[hidden] {
  display: none;
}
.aw-fa-dialog {
  box-sizing: border-box;
  width: min(500px, calc(100vw - 24px));
  max-width: calc(100vw - 20px);
  max-height: min(640px, calc(100dvh - 48px));
  margin: auto;
  padding: 16px;
  border-radius: 14px;
  border: 1px solid rgba(125, 211, 252, 0.48);
  background: rgba(10, 16, 28, 0.96);
  color: #f0f6fc;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
  overflow-y: auto;
  overscroll-behavior: contain;
}
@media (max-width: 600px) {
  .aw-fa-dialog {
    width: min(500px, calc(100vw - 20px));
    padding: 12px;
    max-height: calc(100dvh - 80px);
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-fa-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-fa-dialog {
  max-height: min(640px, calc(100dvh - 196px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-fa-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-fa-dialog {
  max-height: min(640px, calc(100dvh - 248px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-fa-dialog {
  max-height: min(640px, calc(100dvh - 300px));
}
.aw-fa-dialog::backdrop {
  background: rgba(4, 8, 16, 0.64);
  backdrop-filter: blur(4px);
}
.aw-fa-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.aw-fa-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-fa-sub {
  margin: 3px 0 0;
  font-size: 12px;
  color: #cbd5e1;
}
.aw-fa-modes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.aw-fa-btn {
  appearance: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  text-align: left;
  border: 1px solid rgba(125, 211, 252, 0.34);
  background: rgba(18, 30, 52, 0.92);
  color: #f0f6fc;
  border-radius: 10px;
  min-height: 44px;
  padding: 9px 11px;
  font: 600 13px/1.25 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-fa-btn[aria-pressed="true"] {
  background: rgba(14, 116, 144, 0.8);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-fa-btn-desc {
  font-size: 11px;
  font-weight: 400;
  color: #dbeafe;
}
.aw-fa-section {
  margin-top: 12px;
}
.aw-fa-section-label {
  margin: 0 0 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #bae6fd;
}
.aw-fa-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-fa-chip {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 32px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(125, 211, 252, 0.36);
  background: rgba(18, 30, 52, 0.94);
  color: #f0f6fc;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-fa-chip[aria-pressed="true"] {
  background: #0e6f8c;
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-fa-copy-btn {
  background: #075985;
  border-color: rgba(126, 231, 255, 0.65);
  color: #f8fafc;
}
.aw-fa-copy-btn:hover {
  background: #0369a1;
  border-color: #7ee7ff;
}
.aw-fa-card {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.3);
  background: rgba(14, 24, 42, 0.92);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-fa-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.aw-fa-contour-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font: 700 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: #064e3b;
  color: #d1fae5;
  border: 1px solid rgba(52, 211, 153, 0.55);
  font-variant-numeric: tabular-nums;
}
.aw-fa-contour-badge[data-enabled="false"] {
  background: rgba(30, 41, 59, 0.95);
  color: #cbd5e1;
  border-color: rgba(148, 163, 184, 0.45);
}
.aw-fa-circuit-readout {
  font: 600 12px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #e2e8f0;
  font-variant-numeric: tabular-nums;
}
.aw-fa-corridor {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.32);
  background: rgba(14, 24, 42, 0.92);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-fa-corridor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.aw-fa-strip-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font: 700 12px/1.2 system-ui, -apple-system, sans-serif;
  background: #064e3b;
  color: #d1fae5;
  border: 1px solid rgba(52, 211, 153, 0.55);
}
.aw-fa-strip-badge[data-strip-kind="window"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.65);
}
.aw-fa-corridor-layout {
  font: 600 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
}
.aw-fa-guard-text {
  font-size: 12px;
  color: #e2e8f0;
}
.aw-fa-guard-text[data-guard-state="steering"] {
  color: #fde68a;
  font-weight: 600;
}
.aw-fa-envelope {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.34);
  background: rgba(14, 24, 44, 0.94);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-fa-envelope-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.aw-fa-envelope-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font: 700 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: #0c4a6e;
  color: #e0f2fe;
  border: 1px solid rgba(125, 211, 252, 0.55);
  font-variant-numeric: tabular-nums;
}
.aw-fa-envelope-badge[data-state="handoff"] {
  background: #065f46;
  color: #d1fae5;
  border-color: rgba(52, 211, 153, 0.72);
}
.aw-fa-envelope-badge[data-state="warn"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.72);
}
.aw-fa-envelope-meta {
  font: 600 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
  font-variant-numeric: tabular-nums;
}
.aw-fa-envelope-detail {
  font-size: 12px;
  color: #e2e8f0;
  font-variant-numeric: tabular-nums;
}
.aw-fa-envelope-detail[data-warn="true"] {
  color: #fde68a;
  font-weight: 600;
}
.aw-fa-close {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.36);
  background: rgba(20, 34, 58, 0.92);
  color: #f0f6fc;
  border-radius: 8px;
  min-height: 32px;
  padding: 4px 10px;
  font: 600 12px/1.2 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.aw-fa-strip-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.28);
  background: rgba(16, 28, 48, 0.88);
}
.aw-fa-switch {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.45);
  background: rgba(20, 34, 58, 0.94);
  color: #f0f6fc;
  border-radius: 999px;
  min-width: 58px;
  min-height: 30px;
  padding: 4px 12px;
  font: 700 12px/1 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.aw-fa-switch[aria-checked="true"] {
  background: rgba(14, 116, 144, 0.86);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-fa-telemetry {
  margin-top: 12px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 197, 255, 0.22);
  background: rgba(12, 20, 36, 0.9);
  font: 500 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #e2e8f0;
  font-variant-numeric: tabular-nums;
}
.aw-fa-hint {
  margin: 10px 0 0;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-fa-status {
  margin: 10px 0 0;
  min-height: 18px;
  font-size: 12px;
  color: #bae6fd;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .aw-fa-chip,
  .aw-fa-close,
  .aw-fa-switch {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-fa-pill,
  .aw-fa-btn,
  .aw-fa-chip,
  .aw-fa-quick-off {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-fa-dialog,
  .aw-fa-card,
  .aw-fa-contour-badge,
  .aw-fa-contour-badge[data-enabled="true"],
  .aw-fa-contour-badge[data-enabled="false"],
  .aw-fa-corridor,
  .aw-fa-strip-badge,
  .aw-fa-strip-badge[data-strip-kind="window"],
  .aw-fa-envelope,
  .aw-fa-envelope-badge,
  .aw-fa-envelope-badge[data-state="handoff"],
  .aw-fa-envelope-badge[data-state="warn"],
  .aw-fa-strip-row,
  .aw-fa-telemetry {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
  .aw-fa-title,
  .aw-fa-sub,
  .aw-fa-section-label,
  .aw-fa-circuit-readout,
  .aw-fa-corridor-layout,
  .aw-fa-guard-text,
  .aw-fa-guard-text[data-guard-state="steering"],
  .aw-fa-envelope-meta,
  .aw-fa-envelope-detail,
  .aw-fa-envelope-detail[data-warn="true"],
  .aw-fa-hint,
  .aw-fa-status {
    color: CanvasText;
  }
  .aw-fa-kbd {
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-fa-pill,
  .aw-fa-pill:hover:not(:disabled),
  .aw-fa-pill[data-active="true"],
  .aw-fa-quick-off,
  .aw-fa-quick-off:hover:not(:disabled),
  .aw-fa-btn,
  .aw-fa-btn:hover:not(:disabled),
  .aw-fa-chip,
  .aw-fa-chip:hover:not(:disabled),
  .aw-fa-copy-btn,
  .aw-fa-copy-btn:hover:not(:disabled),
  .aw-fa-close,
  .aw-fa-close:hover:not(:disabled),
  .aw-fa-switch,
  .aw-fa-switch:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
  }
  .aw-fa-btn-desc {
    color: ButtonText;
  }
  .aw-fa-btn[aria-pressed="true"],
  .aw-fa-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-fa-chip[aria-pressed="true"],
  .aw-fa-chip[aria-pressed="true"]:hover:not(:disabled),
  .aw-fa-switch[aria-checked="true"],
  .aw-fa-switch[aria-checked="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-fa-btn-desc,
  .aw-fa-kbd {
    color: inherit;
  }
  .aw-fa-btn[aria-pressed="true"] .aw-fa-btn-desc {
    color: HighlightText;
  }
  .aw-fa-chip:disabled,
  .aw-fa-btn:disabled,
  .aw-fa-copy-btn:disabled,
  .aw-fa-switch:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-fa-pill:focus-visible,
  .aw-fa-btn:focus-visible,
  .aw-fa-chip:focus-visible,
  .aw-fa-copy-btn:focus-visible,
  .aw-fa-quick-off:focus-visible,
  .aw-fa-switch:focus-visible,
  .aw-fa-close:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function _e(e){let t=U.get(e)??0;if(U.set(e,t+1),e.getElementById(he))return;let n=e.createElement(`style`);n.id=he,n.textContent=ge,(e.head??e.documentElement??e.body)?.appendChild(n)}function ve(e){let t=U.get(e)??0;t<=0||(t===1?(U.delete(e),typeof e.getElementById==`function`&&e.getElementById(he)?.remove()):U.set(e,t-1))}function K(e,t){if(!e)return!1;if(typeof e.querySelectorAll==`function`)try{let n=e.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`);for(let e=0;e<n.length;e++){let r=n[e];if(r!==t&&!(t&&r&&typeof t.contains==`function`&&t.contains(r)))return!0}return!1}catch{}if(typeof e.querySelector==`function`){try{let n=e.querySelector(`dialog[open]`);if(n!=null&&n!==t)return!0}catch{}try{let n=e.querySelector(`[aria-modal="true"]:not([hidden])`);if(n!=null&&n!==t&&!(t&&typeof t.contains==`function`&&t.contains(n)))return!0}catch{}}return!1}function q(e,t){if(!e||!t||typeof t.contains!=`function`)return!1;try{return t.contains(e)}catch{return!1}}function J(e){return e?`${e.name}:${String(e.seed)}:${e.circumferenceM}:${e.widthM}:${e.ends??`rim`}:${e.bands??1}:${e.generator??`ring-v1`}`:`none`}function ye(e){switch(e){case`manual-key`:return`Autopilot disengaged — manual flight keys active.`;case`pointer-drag`:return`Autopilot disengaged — manual camera drag active.`;case`escape`:return`Autopilot disengaged via Escape.`;case`ring-change`:return`Autopilot disengaged for new world.`;case`stop`:return`Autopilot stopped.`;default:return`Autopilot off — manual control.`}}function be(e,n={}){let r=n.doc??(typeof document<`u`?document:void 0),a=n.win??(typeof window<`u`?window:void 0),o=n.nowMs??(()=>performance.now()),s=n.autoStartLoop??!0,c=!1,l=!1,u=null,d=null,f=null,m=e?.spec,h=``,g=n.sampleHeightM??null,y=``,b=!1,x=0,S=0,C=()=>{if(n.reducedMotion!==void 0)return n.reducedMotion;try{return!!a?.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches}catch{return!1}},w=()=>{try{let t=e.readLiveView?.();if(t?.pos)return{pos:{...t.pos},look:[t.look[0],t.look[1]]};let n=e.readCurrentView?.();if(n?.pos)return{pos:{...n.pos},look:[n.look[0],n.look[1]]}}catch{}return{pos:{...T.pos},look:[T.yawRad,T.pitchRad]}},T=fe(void 0,!0),E=null,D=null,O=null,re=null,A=null,ie=null,j=null,ae=null,N=null,oe=null,se=null,ce=null,B=null,he=null,U=null,ge=null,be=null,xe=null,Se=null,Ce=null,we=null,Te=null,Ee=null,De=new Map,Oe=new Map,ke=new Map,Ae=new Map,je=``,Y=e=>{Ee&&(Ee.textContent=e)},Me=e=>{if(!e||n.sampleHeightM)return;let r=J(e);g&&h===r||y!==r&&(y=r,t(()=>import(`./src-CBSex7a3.js`).then(e=>e.t).then(t=>{if(c||J(m)!==r)return;let n=t.ringContext(e);g=(e,r,i)=>t.heightAt(n,e,r,i),h=r}),__vite__mapDeps([0,1,2,3,4])).catch(()=>{y===r&&(y=``)}))},X=()=>{u!==null&&a&&typeof a.cancelAnimationFrame==`function`&&a.cancelAnimationFrame(u),u=null,d=null},Z=()=>{if(T.preset===`off`){let e=w();T.pos=e.pos}let e=H(T,m),t=k(e.preset),n=m?.ends===`caps`;D&&(D.dataset.active=e.active?`true`:`false`,D.setAttribute(`aria-label`,`Flight Autopilot: ${t.shortLabel} (${p})`)),O&&(O.textContent=e.active?`Autopilot · ${t.shortLabel}`:`Autopilot · Off`),re&&(re.hidden=!e.active);for(let[t,n]of De)n.setAttribute(`aria-pressed`,t===e.preset?`true`:`false`);for(let[t,r]of Oe){let i=M(t);if(i.cylinderOnly&&(r.hidden=!n,n)){let e=I(t,m);r.textContent=`${i.label} (${e.toLocaleString(`en-US`)} m)`}r.setAttribute(`aria-pressed`,t===e.altitudePresetId?`true`:`false`)}for(let[t,n]of Ae)n.setAttribute(`aria-pressed`,t===e.headingSnapId?`true`:`false`);if(ie&&(ie.hidden=!e.corridor.supported),j&&e.corridor.supported&&(j.dataset.stripKind=e.corridor.stripKind,j.textContent=e.corridor.stripLabel),ae&&e.corridor.supported&&(ae.textContent=`Option B · ${e.corridor.layoutLabel}`),N&&e.corridor.supported&&(N.dataset.guardState=e.corridor.guardStatus,N.textContent=e.corridor.guardLabel),e.corridor.supported){let t=`${e.corridor.stripKind}:${e.corridor.stripIndex}:${e.corridor.guardStatus}`;e.active&&je&&je!==t&&Y(`O’Neill Corridor: ${e.corridor.stripLabel} — ${e.corridor.guardLabel}.`),je=t}else je=``;he&&(he.hidden=!e.supportsLandStrip),U&&(U.setAttribute(`aria-checked`,e.stayOnLandStrip?`true`:`false`),U.textContent=e.stayOnLandStrip?`On`:`Off`),ge&&(ge.setAttribute(`aria-checked`,e.contourFollow?`true`:`false`),ge.textContent=e.contourFollow?`On`:`Off`),be&&(be.dataset.enabled=e.contourFollow?`true`:`false`,be.textContent=e.contourBadgeLabel);for(let[t,n]of ke){let r=z(t,m);n.setAttribute(`aria-pressed`,e.contourFollow&&e.contourTargetAglM===r?`true`:`false`)}xe&&(xe.setAttribute(`aria-pressed`,e.circuit.active?`true`:`false`),xe.textContent=e.circuit.active?`Restart 4-Stop Circuit`:`4-Stop Scenic Circuit`),Se&&(Se.setAttribute(`aria-checked`,e.circuit.loop?`true`:`false`),Se.textContent=e.circuit.loop?`Loop On`:`Loop Off`),Ce&&(Ce.textContent=e.circuit.active?`${e.circuit.readoutLabel} · ${e.circuit.stopLabel} (${e.circuit.distanceToStopM} m)`:e.circuit.readoutLabel),we&&(we.disabled=!m);let r=e.craftEnvelope,i=e.orbital.active||r!==null;if(oe&&(oe.hidden=!i),i){let t=!!(r?.overOptionBWindow||r?.ceilingExceeded||e.orbital.phase===`cylinder-ceiling`),n=!!(e.orbital.handoffReady||r?.orbitalHandoffReady);if(se&&(se.dataset.state=t?`warn`:n?`handoff`:`active`,se.textContent=r?F(r.regime):e.orbital.handoffReady?`Orbital Handoff`:e.orbital.phase===`cylinder-ceiling`?`Ceiling 0.85 R`:e.orbital.phase===`rcs-transition`?`RCS Transition`:`Aero Ascent`),ce){if(r){let e=Math.round(r.aeroAuthority*100),t=Math.round(r.rcsAuthority*100);ce.textContent=`Aero ${e}% · RCS ${t}% · ${r.localGravityG.toFixed(2)} g`}else ce.textContent=`${Math.round(e.orbital.progress01*100)}% of target`}B&&(B.dataset.warn=t?`true`:`false`,r?.landingWarning?B.textContent=r.landingWarning:e.orbital.active?B.textContent=e.orbital.statusLabel:r?.orbitalHandoffReady?B.textContent=`M6 Orbital Handoff ready — clear atmospheric rim for System Space.`:r&&(B.textContent=`Craft envelope active · Alt ${Math.round(r.altitudeM).toLocaleString(`en-US`)} m`))}if(Te){let n=e.activeGuards.length>0?` · Guards: ${e.activeGuards.join(`, `)}`:``,r=e.active&&e.altitudePresetId?` (Target ${e.targetAglM} m)`:``,i=e.corridor.supported?` · ${e.corridor.stripLabel}`:``,a=e.circuit.active?` · ${e.circuit.readoutLabel}`:``,o=e.orbital.active?` · ${e.orbital.statusLabel}`:``;Te.textContent=e.active?`Mode: ${t.shortLabel} · AGL ${e.aglM} m${r} · Alt ${e.altitudeM} m · ${e.speedMps} m/s · HDG ${String(e.headingDeg).padStart(3,`0`)}°${a}${o}${i}${n}`:`Standby · Alt ${e.altitudeM} m · ${e.contourBadgeLabel}${e.corridor.supported?` (${e.corridor.stripLabel} · ${e.corridor.layoutLabel})`:``}`}},Ne=t=>{if(c||T.preset===`off`||!m)return null;let n=me(T,m,t??1/60,g,C());return n?(e.sim?.send({v:1,type:`teleport`,pos:n.pos,look:[n.look[0],n.look[1]]}),Z(),n):null},Q=()=>{if(!s||c||T.preset===`off`||u!==null||!a||typeof a.requestAnimationFrame!=`function`)return;d=o();let e=()=>{if(u=null,c||T.preset===`off`)return;let t=o(),n=d===null?1/60:Math.max(.004,Math.min(.1,(t-d)/1e3));d=t,Ne(n),!c&&T.preset!==`off`&&(u=a.requestAnimationFrame(e))};u=a.requestAnimationFrame(e)},$=(e=`manual-mode`)=>{X();let t=T.preset!==`off`;m?pe(T,`off`,m,w()):(T.preset=`off`,T.speedMps=0,T.orbitTarget=null),(t||e===`manual-mode`)&&Y(ye(e)),Z()},Pe=t=>{if(c)return;if(t===`off`){$(`manual-mode`);return}if(m=e?.spec??m,!m)return;Me(m);let n=w();pe(T,t,m,n,g),e.sim?.send({v:1,type:`setMode`,mode:`fly`});let r=k(t);Y(`Autopilot engaged: ${r.label}. Move WASD, arrows, or drag to take over.`),Z(),Q()},Fe=e=>{c||(T.stayOnLandStrip=!!e,Y(T.stayOnLandStrip?`O’Neill corridor guard: staying inside habitable land strips.`:`O’Neill corridor guard: free flight across window strips enabled.`),Z())},Ie=e=>{if(c)return;T.contourFollow=!!e;let t=z(T.contourTargetAglM,m);T.contourTargetAglM=t,Y(T.contourFollow?`Terrain-contour AGL following enabled (target +${t} m AGL).`:`Terrain-contour AGL following disabled (fixed altitude hold).`),Z()},Le=t=>{if(c)return 0;m=e?.spec??m;let n=z(t,m);return T.contourFollow=!0,T.contourTargetAglM=n,T.contourAglExplicit=!0,T.altitudePresetId=null,T.targetAglOverrideM=null,T.preset===`circuit`&&T.circuitPlan&&m&&(T.circuitPlan={...T.circuitPlan,waypoints:T.circuitPlan.waypoints.map(e=>({...e,targetAglM:n}))}),Y(`Contour AGL target set: +${n} m AGL.`),Z(),n},Re=()=>{Pe(`circuit`)},ze=()=>{Pe(`orbital-climb`)},Be=e=>{c||(T.circuitLoop=!!e,Y(T.circuitLoop?`Scenic circuit looping enabled (continuous 4-stop laps).`:`Scenic circuit single-pass mode (orbits Stop 4 on completion).`),Z())},Ve=()=>{if(!m)return null;let e=H(T,m),t=T.circuitPlan?.waypoints[e.circuit.stopIndex]?.pos??w().pos;return V(m,t,{baseHref:n.baseHref??(typeof a?.location?.href==`string`&&/^https?:\/\//i.test(a.location.href)?a.location.href:void 0),pathname:n.pathname??(typeof a?.location?.pathname==`string`&&a.location.pathname.startsWith(`/`)&&!a.location.pathname.startsWith(`//`)?a.location.pathname:void 0),loop:T.circuitLoop,contourFollow:T.contourFollow,contourTargetAglM:z(T.contourTargetAglM,m),stopNumber:e.circuit.stopNumber})},He=async e=>{if(typeof n.copyText==`function`)try{return await n.copyText(e),!0}catch{return!1}let t=a?.navigator??(typeof navigator<`u`?navigator:void 0);if(t?.clipboard&&typeof t.clipboard.writeText==`function`)try{return await t.clipboard.writeText(e),!0}catch{}if(r?.body&&typeof r.execCommand==`function`){let t=r.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,r.body.appendChild(t);try{return t.select(),!!r.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1},Ue=async()=>{if(c)return!1;let e=Ve();if(!e)return!1;let t=await He(e);return!c&&(Y(t?`Copied shareable 4-Stop Scenic Circuit link to clipboard.`:`Could not copy Scenic Circuit link.`),we&&(we.textContent=t?`Copied`:`Copy Failed`,f!==null&&clearTimeout(f),f=setTimeout(()=>{f=null,!c&&we&&(we.textContent=`Copy Circuit Link`)},1800)),t)},We=t=>{if(c||(m=e?.spec??m,!m))return 0;T.preset===`off`&&(Me(m),pe(T,`scenic`,m,w()),e.sim?.send({v:1,type:`setMode`,mode:`fly`}));let n=L(T,t,m),r=M(t);return Y(`Altitude preset set: ${r.label} (target ${n.toLocaleString(`en-US`)} m).`),Z(),Q(),n},Ge=t=>{if(c||(m=e?.spec??m,!m))return;let n=T.altitudePresetId,r=T.targetAglOverrideM;(T.preset===`off`||T.preset===`orbit`)&&(Me(m),pe(T,`scenic`,m,w()),T.altitudePresetId=n,T.targetAglOverrideM=r,e.sim?.send({v:1,type:`setMode`,mode:`fly`}));let i=le(T,t);Y(`Heading snapped: ${i.label} (${String(i.headingDeg).padStart(3,`0`)}°).`),Z(),Q()},Ke=e=>{if(!c&&l!==e&&(l=e,D?.setAttribute(`aria-expanded`,e?`true`:`false`),A)){if(e){if(Z(),typeof A.showModal==`function`)try{A.open||A.showModal()}catch{A.setAttribute(`open`,``)}else A.setAttribute(`open`,``)}else l=!1,typeof A.close==`function`&&A.open?A.close():A.removeAttribute(`open`),G(r)||D?.focus?.()}},qe=e=>{if(e.target===A&&A){if(typeof A.getBoundingClientRect==`function`&&typeof e.clientX==`number`&&typeof e.clientY==`number`&&(e.clientX!==0||e.clientY!==0)){let t=A.getBoundingClientRect();if(t.width>0&&t.height>0&&e.clientX>=t.left&&e.clientX<=t.right&&e.clientY>=t.top&&e.clientY<=t.bottom)return}Ke(!1)}},Je=e=>{e.preventDefault(),Ke(!1)},Ye=()=>{!c&&l&&(l=!1,D?.setAttribute(`aria-expanded`,`false`),G(r)||D?.focus?.())},Xe=e=>{if(!c){if(e.key===`Escape`||e.code===`Escape`){if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||i(e,W)||r?.activeElement&&i(r.activeElement,W)||G(r)||K(r,A))return;if(l){e.preventDefault(),e.stopPropagation(),Ke(!1);return}if(T.preset!==`off`){e.preventDefault(),e.stopPropagation(),$(`escape`);return}}else if(!i(e,W)&&!(r?.activeElement&&i(r.activeElement,W))){if(R(e)){if(G(r)||!l&&K(r,A))return;e.preventDefault(),e.stopPropagation(),Ke(!l)}else T.preset!==`off`&&ue(e)&&$(`manual-key`)}}},Ze=!1,Qe=0,$e=0,et=e=>{if(c||T.preset===`off`||q(e.target,E)||q(e.target,A))return;let t=e.touches?.[0];t&&(Ze=!0,Qe=t.clientX,$e=t.clientY)},tt=e=>{if(c||!Ze||T.preset===`off`)return;let t=e.touches?.[0];t&&de(t.clientX-Qe,t.clientY-$e)&&(Ze=!1,$(`pointer-drag`))},nt=()=>{Ze=!1},rt=e=>{c||T.preset===`off`||q(e.target,E)||q(e.target,A)||(b=!0,x=e.clientX,S=e.clientY)},it=e=>{!c&&b&&T.preset!==`off`&&de(e.clientX-x,e.clientY-S)&&(b=!1,$(`pointer-drag`))},at=()=>{b=!1},ot=new WeakSet,st=e=>{if(c||ot.has(e))return;ot.add(e);let t=e.detail,n=P(t);n&&(T.craftEnvelope=n,Z())};if(r?.body&&typeof r.createElement==`function`){_e(r);let e=r.createElement(`div`);e.className=`aw-fa-host`,e.dataset.flag=`flight-autopilot`;let t=r.createElement(`button`);t.type=`button`,t.className=`aw-fa-pill`,t.dataset.active=`false`,t.setAttribute(`aria-haspopup`,`dialog`),t.setAttribute(`aria-expanded`,`false`),t.setAttribute(`aria-label`,`Flight Autopilot: Off (${p})`);let n=r.createElement(`span`);n.textContent=`Autopilot · Off`;let i=r.createElement(`span`);i.className=`aw-fa-kbd`,i.textContent=p,t.append(n,i),t.addEventListener(`click`,()=>Ke(!l));let a=r.createElement(`button`);a.type=`button`,a.className=`aw-fa-quick-off`,a.textContent=`Stop`,a.setAttribute(`aria-label`,`Disengage Flight Autopilot`),a.hidden=!0,a.addEventListener(`click`,()=>$(`manual-mode`)),e.append(t,a);let o=r.createElement(`dialog`);o.className=`aw-fa-dialog`,o.setAttribute(`aria-label`,`Flight Autopilot & O’Neill Corridor Guidance`);let s=r.createElement(`div`);s.className=`aw-fa-head`;let c=r.createElement(`div`),u=r.createElement(`h2`);u.className=`aw-fa-title`,u.textContent=`Flight Autopilot`;let d=r.createElement(`p`);d.className=`aw-fa-sub`,d.textContent=`Terrain-following cruise, orbit loiter & corridor safety (${p})`,c.append(u,d);let f=r.createElement(`button`);f.type=`button`,f.className=`aw-fa-close`,f.textContent=`Close`,f.addEventListener(`click`,()=>Ke(!1)),s.append(c,f);let m=r.createElement(`div`);m.className=`aw-fa-modes`,m.setAttribute(`role`,`group`),m.setAttribute(`aria-label`,`Autopilot flight modes`);for(let e of ne){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-fa-btn`,t.dataset.preset=e.id,t.setAttribute(`aria-pressed`,e.id===`off`?`true`:`false`);let n=r.createElement(`span`);n.textContent=e.label;let i=r.createElement(`span`);i.className=`aw-fa-btn-desc`,i.textContent=e.description,t.append(n,i),t.addEventListener(`click`,()=>Pe(e.id)),De.set(e.id,t),m.appendChild(t)}let h=r.createElement(`div`);h.className=`aw-fa-section`,h.dataset.section=`altitude-presets`;let g=r.createElement(`h3`);g.className=`aw-fa-section-label`,g.textContent=`1-Click Altitude Presets`;let _=r.createElement(`div`);_.className=`aw-fa-chip-row`,_.setAttribute(`role`,`group`),_.setAttribute(`aria-label`,`1-Click Altitude Presets`);for(let e of ee){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-fa-chip`,t.dataset.altitudePreset=e.id,t.title=e.description,t.textContent=e.label,t.setAttribute(`aria-pressed`,`false`),e.cylinderOnly&&(t.hidden=!0),t.addEventListener(`click`,()=>We(e.id)),Oe.set(e.id,t),_.appendChild(t)}h.append(g,_);let y=r.createElement(`div`);y.className=`aw-fa-section`,y.dataset.section=`heading-snaps`;let b=r.createElement(`h3`);b.className=`aw-fa-section-label`,b.textContent=`Cardinal Heading Snaps`;let x=r.createElement(`div`);x.className=`aw-fa-chip-row`,x.setAttribute(`role`,`group`),x.setAttribute(`aria-label`,`Cardinal Heading Snaps`);for(let e of te){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-fa-chip`,t.dataset.headingSnap=e.id,t.title=e.description,t.textContent=e.label,t.setAttribute(`aria-pressed`,`false`),t.addEventListener(`click`,()=>Ge(e.id)),Ae.set(e.id,t),x.appendChild(t)}y.append(b,x);let S=r.createElement(`div`);S.className=`aw-fa-card`,S.dataset.section=`contour-follow`;let C=r.createElement(`div`);C.className=`aw-fa-card-head`;let w=r.createElement(`div`),k=r.createElement(`h3`);k.className=`aw-fa-section-label`,k.style.marginBottom=`4px`,k.textContent=`Terrain-Contour AGL Following`;let M=r.createElement(`span`);M.className=`aw-fa-contour-badge`,M.dataset.faContour=`true`,M.dataset.enabled=`true`,M.textContent=`Contour · +140 m AGL`,w.append(k,M);let P=r.createElement(`button`);P.type=`button`,P.className=`aw-fa-switch`,P.dataset.faContourToggle=`true`,P.setAttribute(`role`,`switch`),P.setAttribute(`aria-label`,`Terrain-Contour AGL Following`),P.setAttribute(`aria-checked`,`true`),P.textContent=`On`,P.addEventListener(`click`,()=>Ie(!T.contourFollow)),C.append(w,P);let F=r.createElement(`div`);F.className=`aw-fa-chip-row`,F.setAttribute(`role`,`group`),F.setAttribute(`aria-label`,`Target Contour AGL (80–500 m)`);for(let e of v){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-fa-chip`,t.dataset.contourAgl=String(e),t.textContent=`+${e} m`,t.setAttribute(`aria-pressed`,e===T.contourTargetAglM?`true`:`false`),t.addEventListener(`click`,()=>Le(e)),ke.set(e,t),F.appendChild(t)}S.append(C,F);let I=r.createElement(`div`);I.className=`aw-fa-card`,I.dataset.section=`scenic-circuit`;let L=r.createElement(`div`);L.className=`aw-fa-card-head`;let le=r.createElement(`h3`);le.className=`aw-fa-section-label`,le.style.marginBottom=`0`,le.textContent=`4-Stop Scenic Circuit`;let R=r.createElement(`button`);R.type=`button`,R.className=`aw-fa-switch`,R.dataset.faCircuitLoop=`true`,R.setAttribute(`role`,`switch`),R.setAttribute(`aria-label`,`Loop 4-Stop Scenic Circuit`),R.setAttribute(`aria-checked`,`true`),R.textContent=`Loop On`,R.addEventListener(`click`,()=>Be(!T.circuitLoop)),L.append(le,R);let ue=r.createElement(`div`);ue.className=`aw-fa-circuit-readout`,ue.dataset.faCircuitReadout=`true`,ue.textContent=`Standby · 4-Stop Scenic Circuit`;let de=r.createElement(`div`);de.className=`aw-fa-chip-row`;let z=r.createElement(`button`);z.type=`button`,z.className=`aw-fa-chip`,z.dataset.faAction=`start-circuit`,z.setAttribute(`aria-pressed`,`false`),z.textContent=`4-Stop Scenic Circuit`,z.addEventListener(`click`,()=>Re());let V=r.createElement(`button`);V.type=`button`,V.className=`aw-fa-chip aw-fa-copy-btn`,V.dataset.faAction=`copy-circuit-link`,V.textContent=`Copy Circuit Link`,V.addEventListener(`click`,()=>{Ue()}),de.append(z,V),I.append(L,ue,de);let fe=r.createElement(`div`);fe.className=`aw-fa-corridor`,fe.dataset.faCorridor=`readout`,fe.hidden=!0;let pe=r.createElement(`div`);pe.className=`aw-fa-corridor-head`;let me=r.createElement(`span`);me.className=`aw-fa-strip-badge`,me.dataset.faStripBadge=`true`,me.dataset.stripKind=`land`,me.textContent=`Land Strip 1/3`;let H=r.createElement(`span`);H.className=`aw-fa-corridor-layout`,H.dataset.faCorridorLayout=`true`,H.textContent=`Option B · 3L+3W`,pe.append(me,H);let W=r.createElement(`div`);W.className=`aw-fa-guard-text`,W.dataset.faGuardStatus=`true`,W.dataset.guardState=`armed`,W.textContent=`Corridor guard armed`,fe.append(pe,W);let G=r.createElement(`div`);G.className=`aw-fa-envelope`,G.dataset.faEnvelope=`readout`,G.hidden=!0;let ve=r.createElement(`div`);ve.className=`aw-fa-envelope-head`;let K=r.createElement(`span`);K.className=`aw-fa-envelope-badge`,K.dataset.faEnvelopeBadge=`true`,K.dataset.state=`active`,K.textContent=`Aero Ascent`;let q=r.createElement(`span`);q.className=`aw-fa-envelope-meta`,q.dataset.faEnvelopeMeta=`true`,q.textContent=`0% of target`,ve.append(K,q);let J=r.createElement(`div`);J.className=`aw-fa-envelope-detail`,J.dataset.faEnvelopeDetail=`true`,J.dataset.warn=`false`,J.textContent=`Standby`,G.append(ve,J);let ye=r.createElement(`div`);ye.className=`aw-fa-strip-row`;let je=r.createElement(`div`),Y=r.createElement(`div`);Y.textContent=`Stay on Land Strip`,Y.style.fontWeight=`600`,Y.style.fontSize=`13px`;let Me=r.createElement(`div`);Me.className=`aw-fa-btn-desc`,Me.textContent=`Keeps O’Neill Option B flights inside habitable land strips away from glass window bands`,je.append(Y,Me);let X=r.createElement(`button`);X.type=`button`,X.className=`aw-fa-switch`,X.setAttribute(`role`,`switch`),X.setAttribute(`aria-label`,`Stay on Land Strip`),X.setAttribute(`aria-checked`,`true`),X.textContent=`On`,X.addEventListener(`click`,()=>Fe(!T.stayOnLandStrip)),ye.append(je,X);let Z=r.createElement(`div`);Z.className=`aw-fa-telemetry`,Z.textContent=`Standby`;let Ne=r.createElement(`p`);Ne.className=`aw-fa-hint`,Ne.textContent=`Engaging switches to Fly mode automatically. Press WASD, arrows, Escape, or drag the view at any moment for instant manual control.`;let Q=r.createElement(`p`);Q.className=`aw-fa-status`,Q.setAttribute(`role`,`status`),Q.setAttribute(`aria-live`,`polite`),Q.textContent=`Autopilot ready.`,o.append(s,m,h,y,G,fe,ye,S,I,Z,Ne,Q),o.addEventListener(`click`,qe),o.addEventListener(`cancel`,Je),o.addEventListener(`close`,Ye),r.body.append(e,o),E=e,D=t,O=n,re=a,A=o,ie=fe,j=me,ae=H,N=W,oe=G,se=K,ce=q,B=J,he=ye,U=X,ge=P,be=M,xe=z,Se=R,Ce=ue,we=V,Te=Z,Ee=Q}a?.addEventListener?.(`keydown`,Xe,!0),a?.addEventListener?.(`pointerdown`,rt,!0),a?.addEventListener?.(`pointermove`,it,!0),a?.addEventListener?.(`pointerup`,at,!0),a?.addEventListener?.(`pointercancel`,at,!0),a?.addEventListener?.(`touchstart`,et,{capture:!0,passive:!0}),a?.addEventListener?.(`touchmove`,tt,{capture:!0,passive:!0}),a?.addEventListener?.(`touchend`,nt,{capture:!0,passive:!0}),a?.addEventListener?.(`touchcancel`,nt,{capture:!0,passive:!0}),r?.addEventListener?.(_,st,{passive:!0}),a?.addEventListener?.(_,st,{passive:!0});let ct=e.onRingChange?.(e=>{c||(m=e.spec,T.craftEnvelope=null,n.sampleHeightM||(g=null,h=``,y=``),T.preset===`off`?Z():$(`ring-change`))});return Z(),{get open(){return l},get active(){return T.preset!==`off`},get preset(){return T.preset},get altitudePreset(){return T.altitudePresetId},get headingSnap(){return T.headingSnapId},get stayOnLandStrip(){return T.stayOnLandStrip},get contourFollow(){return T.contourFollow},get contourTargetAglM(){return z(T.contourTargetAglM,m)},get circuitLoop(){return T.circuitLoop},get craftEnvelope(){return T.craftEnvelope},setOpen:Ke,setPreset:Pe,setAltitudePreset:We,snapHeading:Ge,setStayOnLandStrip:Fe,setContourFollow:Ie,setContourTargetAgl:Le,startScenicCircuit:Re,startOrbitalClimb:ze,setCircuitLoop:Be,getCircuitShareUrl:Ve,copyCircuitLink:Ue,disengage:$,step:Ne,telemetry:()=>H(T,m),stop(){c||(c=!0,X(),at(),nt(),f!==null&&(clearTimeout(f),f=null),T.preset=`off`,T.speedMps=0,T.orbitTarget=null,T.circuitPlan=null,T.craftEnvelope=null,a?.removeEventListener?.(`keydown`,Xe,!0),a?.removeEventListener?.(`pointerdown`,rt,!0),a?.removeEventListener?.(`pointermove`,it,!0),a?.removeEventListener?.(`pointerup`,at,!0),a?.removeEventListener?.(`pointercancel`,at,!0),a?.removeEventListener?.(`touchstart`,et,!0),a?.removeEventListener?.(`touchmove`,tt,!0),a?.removeEventListener?.(`touchend`,nt,!0),a?.removeEventListener?.(`touchcancel`,nt,!0),r?.removeEventListener?.(_,st),a?.removeEventListener?.(_,st),ct?.(),A&&=(A.removeEventListener(`click`,qe),A.removeEventListener(`cancel`,Je),A.removeEventListener(`close`,Ye),typeof A.close==`function`&&A.open&&A.close(),A.remove(),null),E&&=(E.remove(),null),De.clear(),Oe.clear(),ke.clear(),Ae.clear(),r&&ve(r))}}}export{be as attachFlightAutopilot};