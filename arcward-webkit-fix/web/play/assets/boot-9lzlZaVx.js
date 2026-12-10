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
import{W as e,un as t,zn as n}from"./frame-yield-Ci6ZZjFz.js";import{n as r,t as i}from"./flags-CDBLZt8s.js";import{t as a}from"./wire-DGb99pR4.js";import{S as o,b as s,x as c,y as l}from"./compose-CLTiRb73.js";var u=`arcward:craft-flight-envelope`,d=.85,f={"ring-v1":{title:`Ringworld Highlands & Bays`,recommendedMode:`Scenic Cruise`,baseAglM:220,advisory:`Open sky to 50 km M6 Orbital Handoff; ride ridge thermals spinward.`},"archipelago-v1":{title:`Archipelago Atolls`,recommendedMode:`Low Skim`,baseAglM:140,advisory:`Skim turquoise shoals and volcanic cones; clear horizon to orbital rim.`},"canyon-rift-v1":{title:`Canyon Rift Gorges`,recommendedMode:`Scenic Cruise`,baseAglM:240,advisory:`Keep contour AGL enabled across sheer sandstone walls and mesas.`},"alpine-fjord-v1":{title:`Alpine Fjords & Cirques`,recommendedMode:`Scenic Cruise`,baseAglM:260,advisory:`High alpine ridges reward contour clearance above hanging glaciers.`},"terraced-garden-v1":{title:`Terraced Garden Canals`,recommendedMode:`Low Skim`,baseAglM:150,advisory:`Gentle axial canal glides ideal for low-speed scenic sightseeing.`},"volcanic-caldera-v1":{title:`Volcanic Calderas`,recommendedMode:`Scenic Cruise`,baseAglM:240,advisory:`Strong geothermal updrafts over crater rims boost soar climbs.`},"coral-atoll-v1":{title:`Coral Atoll Barrier`,recommendedMode:`Low Skim`,baseAglM:120,advisory:`Flat ocean horizon with low-altitude reef passes and clear climbs.`},"desert-dunes-v1":{title:`Desert Ergs & Oases`,recommendedMode:`Horizon Cruise`,baseAglM:180,advisory:`Wide thermal basins support fast high-speed cruises across dune seas.`},"glacial-icecap-v1":{title:`Glacial Icecap & Nunataks`,recommendedMode:`Scenic Cruise`,baseAglM:220,advisory:`Clear polar air offers crisp arch-horizon views and smooth high climbs.`},"fist-of-god-v1":{title:`Fist-of-God Impact Spire`,recommendedMode:`Horizon Cruise`,baseAglM:320,advisory:`Steep central spire rises sharply; bank wide or climb high on approach.`},"karst-towers-v1":{title:`Karst Limestone Spires`,recommendedMode:`Scenic Cruise`,baseAglM:210,advisory:`Dense vertical tower clusters; enable forward cliff avoidance.`},"braided-delta-v1":{title:`Braided River Deltas`,recommendedMode:`Low Skim`,baseAglM:140,advisory:`Broad alluvial floodplains suited for low-altitude water skimming.`},"mesa-buttes-v1":{title:`Red-Rock Mesas & Buttes`,recommendedMode:`Scenic Cruise`,baseAglM:210,advisory:`Flat tableland caps create crisp ridge lift along canyon rims.`},"basalt-columns-v1":{title:`Basalt Columns & Sea Cliffs`,recommendedMode:`Low Skim`,baseAglM:170,advisory:`Dramatic coastal headland cliffs; track shoreline contour at 170 m.`},"salt-flats-v1":{title:`Salar Salt Flats Mirage`,recommendedMode:`Horizon Cruise`,baseAglM:120,advisory:`Mirror-flat brine flats ideal for supersonic Mach cone runs.`},"cloud-forest-v1":{title:`Tepui Cloud Forests`,recommendedMode:`Scenic Cruise`,baseAglM:240,advisory:`Towering tabletop tepuis with misty waterfall plunges below.`},"badlands-hoodoos-v1":{title:`Painted Badlands & Hoodoos`,recommendedMode:`Scenic Cruise`,baseAglM:190,advisory:`Fluted arroyo ridges reward steady mid-altitude contour following.`},"glacial-lagoons-v1":{title:`Iceberg Glacial Lagoons`,recommendedMode:`Scenic Cruise`,baseAglM:190,advisory:`Sweep calving glacier walls and braided outwash lagoons.`},"sea-stacks-v1":{title:`Chalk Sea-Stacks & Arches`,recommendedMode:`Low Skim`,baseAglM:150,advisory:`Weave past chalk pillars and coastal surf shelves along the shoreline.`},"limestone-cenotes-v1":{title:`Limestone Cenotes & Sinkholes`,recommendedMode:`Scenic Cruise`,baseAglM:170,advisory:`Scan emerald karst sinkholes from 170 m before descending to land.`},"mangrove-deltas-v1":{title:`Mangrove Estuary Deltas`,recommendedMode:`Low Skim`,baseAglM:130,advisory:`Low tidal canopy channels; maintain clear AGL over tangled root flats.`},"obsidian-steppes-v1":{title:`Obsidian Steppes & Rifts`,recommendedMode:`Horizon Cruise`,baseAglM:210,advisory:`Dark volcanic plateaus and fissure canyons suited for high-speed sweep.`},"bioluminescent-fjords-v1":{title:`Bioluminescent Fjords`,recommendedMode:`Low Skim`,baseAglM:160,advisory:`Steep glowing fjord walls and nocturnal coves reward low-speed shoreline glides.`},"redwood-calderas-v1":{title:`Redwood Calderas`,recommendedMode:`Scenic Cruise`,baseAglM:240,advisory:`Towering coastal redwoods ring sunken volcanic calderas; clear canopy ridges at 240 m.`},"oneill-habitat-v1":{title:`O'Neill Continuous Cylinder`,recommendedMode:`Axis Cruise`,baseAglM:180,advisory:`Closed cylinder interior — keep altitude <= 0.85 R and watch end-cap turns.`},"oneill-banded-v1":{title:`O'Neill Option B Cylinder (3L+3W)`,recommendedMode:`Land-Strip Corridor`,baseAglM:180,advisory:`Descend only onto solid Land Strips (avoid glass window bays); cap <= 0.85 R.`}};Object.freeze(Object.keys(f));function p(e,t=180){if(typeof e!=`string`)return``;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length>t?r.slice(0,t).trimEnd():r}var m=new Set([`surface-aero`,`stratosphere-blend`,`exosphere-rcs`,`orbital-handoff`,`oneill-axial-lowg`]);function h(e,t,n){return Math.max(t,Math.min(n,e))}function g(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,Math.floor(e/2)):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function _(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`||!Number.isFinite(e.radiusM)||e.radiusM<=0)return null;let t=e.radiusM*d;return Number.isFinite(t)?Math.max(10,Math.floor(t)):null}function v(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=e=>Object.hasOwn(t,e)?t[e]:void 0,r=n(`regime`);if(typeof r!=`string`||!m.has(r))return null;let i=n(`altitudeM`),a=typeof i==`number`&&Number.isFinite(i)?Math.max(0,i):0,o=n(`aeroAuthority`),s=typeof o==`number`&&Number.isFinite(o)?h(o,0,1):0,c=n(`rcsAuthority`),l=h(typeof c==`number`&&Number.isFinite(c)?c:1-s,0,1),u=n(`localGravityG`),d=typeof u==`number`&&Number.isFinite(u)?h(u,0,5):1,f=p(n(`landingWarning`)),g=f.length>0?f:null;return{regime:r,altitudeM:a,aeroAuthority:s,rcsAuthority:l,localGravityG:d,orbitalHandoffReady:!!n(`orbitalHandoffReady`),isOneillCylinder:!!n(`isOneillCylinder`),ceilingExceeded:!!n(`ceilingExceeded`),overOptionBWindow:!!n(`overOptionBWindow`),landingSafe:n(`landingSafe`)!==!1,landingWarning:g}}function y(e){switch(e){case`surface-aero`:return`Surface Aero`;case`stratosphere-blend`:return`Aero/RCS Blend`;case`exosphere-rcs`:return`Exosphere RCS`;case`orbital-handoff`:return`Orbital Handoff`;case`oneill-axial-lowg`:return`Axial Low-G`}}function b(e){let t=p(e?.generator??`ring-v1`,64).toLowerCase()||`ring-v1`,n=Object.hasOwn(f,t)?f[t]:void 0,r=g(e),i=_(e),a=t.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `).replace(/\b\w/g,e=>e.toUpperCase()),o=n?.baseAglM??180,s=i===null?o:Math.min(o,i);return r>0?{generatorId:t,title:n?.title??a,recommendedMode:`Land-Strip Corridor`,recommendedAglM:s,advisory:`O'Neill Option B (${r}L+${r}W): descend onto solid Land Strips only; cap <= ${i?.toLocaleString(`en-US`)??`0.85 R`} m.`}:e?.ends===`caps`?{generatorId:t,title:n?.title??a,recommendedMode:n?.recommendedMode??`Axis Cruise`,recommendedAglM:s,advisory:`Closed O'Neill cylinder: keep flight <= ${i?.toLocaleString(`en-US`)??`0.85 R`} m (0.85 R interior cap).`}:{generatorId:t,title:n?.title??a,recommendedMode:n?.recommendedMode??`Scenic Cruise`,recommendedAglM:s,advisory:n?.advisory??`Open-sky ring corridor — clear atmospheric ascent to M6 Orbital Handoff (50 km).`}}function x(e,t){let n=e?.ends===`caps`||!!t?.isOneillCylinder,r=g(e),i=_(e),a=r>0?`Option B · ${r}L+${r}W`:n?`O'Neill Cylinder`:`Open Ring`,o=!!(t?.ceilingExceeded||n&&i!==null&&t!==null&&t.altitudeM>i),s=!!t?.overOptionBWindow,c=!n&&!!t?.orbitalHandoffReady;if(!t){let t=b(e);return{isOneillCylinder:n,bandPairs:r,layoutLabel:a,maxInteriorAltitudeM:i,ceilingClamped:!1,overOptionBWindow:!1,orbitalHandoffReady:!1,badgeState:`idle`,badgeLabel:`${t.recommendedMode} · +${t.recommendedAglM} m`,metaLabel:i===null?`${a} · ${t.title}`:`${a} · Cap <= ${i.toLocaleString(`en-US`)} m`,advisoryLabel:t.advisory}}let l=`Aero ${Math.round(t.aeroAuthority*100)}% · RCS ${Math.round(t.rcsAuthority*100)}% · ${t.localGravityG.toFixed(2)} g · Alt ${Math.round(t.altitudeM).toLocaleString(`en-US`)} m`;if(o||s){let e=t.landingWarning??(o?`Above O'Neill 0.85 R interior flight ceiling (${i?.toLocaleString(`en-US`)??`0.85 R`} m) — descend inside corridor.`:`Over O'Neill Option B (${r>0?`${r}L+${r}W`:`3L+3W`}) glass window bay — steer laterally onto a solid Land Strip before touchdown.`);return{isOneillCylinder:n,bandPairs:r,layoutLabel:a,maxInteriorAltitudeM:i,ceilingClamped:o,overOptionBWindow:s,orbitalHandoffReady:!1,badgeState:`warn`,badgeLabel:o?`Ceiling 0.85 R`:`Glass Bay Guard`,metaLabel:l,advisoryLabel:e}}if(c)return{isOneillCylinder:!1,bandPairs:0,layoutLabel:a,maxInteriorAltitudeM:null,ceilingClamped:!1,overOptionBWindow:!1,orbitalHandoffReady:!0,badgeState:`handoff`,badgeLabel:`Orbital Handoff`,metaLabel:l,advisoryLabel:`M6 Orbital Handoff armed — clear rim atmosphere for System Space transition.`};let u=t.regime===`exosphere-rcs`||t.regime===`stratosphere-blend`?`rcs`:`aero`,d=r>0?`Inside habitable Land Strip (${r}L+${r}W) · interior ceiling <= ${i?.toLocaleString(`en-US`)??`0.85 R`} m.`:n?`Closed cylinder interior · ceiling clamped <= ${i?.toLocaleString(`en-US`)??`0.85 R`} m (0.85 R).`:`${y(t.regime)} active · clear open-ring ascent to 50 km M6 Handoff.`;return{isOneillCylinder:n,bandPairs:r,layoutLabel:a,maxInteriorAltitudeM:i,ceilingClamped:!1,overOptionBWindow:!1,orbitalHandoffReady:!1,badgeState:u,badgeLabel:y(t.regime),metaLabel:l,advisoryLabel:d}}var S={hud:`Navigation & Cockpit HUDs`,courses:`Flight Courses & Racing`,atmosphere:`Atmospheric & Beacon Overlays`},C=[`hud`,`courses`,`atmosphere`],w=[{flag:`flight-deck`,label:`Flight Deck`,category:`hud`,summary:`Full cockpit instrument panel & heading attitude display.`},{flag:`rim-scanner`,label:`Rim Scanner`,category:`hud`,summary:`Directional landmark & terrain anomaly scanner overlay.`},{flag:`boost-router`,label:`Boost Router`,category:`hud`,summary:`Thermal & boost waypoint routing planner.`},{flag:`sky-patrol`,label:`Sky Patrol`,category:`hud`,summary:`Aerial patrol route tracker & sector sweep readout.`},{flag:`flight-trials`,label:`Flight Trials`,category:`courses`,summary:`Timed aerial checkpoint courses & split leaderboard.`},{flag:`craft-boost-gates`,label:`Boost Gates`,category:`courses`,summary:`High-speed ring boost gates with gate counter HUD.`},{flag:`craft-slipstream`,label:`Slipstream`,category:`courses`,summary:`Aerodynamic slipstream chain multiplier & speed HUD.`},{flag:`craft-ghost`,label:`Craft Ghost`,category:`courses`,summary:`Record & race against a ghost flight replay.`},{flag:`sky-trails`,label:`Sky Trails`,category:`courses`,summary:`Ribbon flight path recorder & trail telemetry bar.`},{flag:`landing-beacons`,label:`Landing Beacons`,category:`atmosphere`,summary:`Drop & navigate toward glowing terrain landing beacons.`},{flag:`thermal-plumes`,label:`Thermal Plumes`,category:`atmosphere`,summary:`Visible rising updraft plume column HUD controls.`},{flag:`rim-aurora`,label:`Rim Aurora`,category:`atmosphere`,summary:`Rim-wall aurora curtain tuning & intensity overlay.`},{flag:`starwell-beams`,label:`Starwell Beams`,category:`atmosphere`,summary:`Orbital starwell light shafts & control bar.`}],T=`aw-ringworld-flight-style`;function E(e,t,n=`/`){let r=e.trim(),i=new URLSearchParams(t.startsWith(`?`)?t.slice(1):t),a=(i.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(e=>e.length>0);a.includes(`ringworld-flight`)||a.unshift(s);let o=[],c=!1;for(let e of a)e===r?c=!0:e!==`no-${r}`&&e!==`-${r}`&&(o.includes(e)||o.push(e));!c&&r.length>0&&o.push(r),i.set(`flags`,o.join(`,`));let l=[];for(let[e,t]of i.entries())e===`flags`?l.push(`flags=${o.map(e=>encodeURIComponent(e)).join(`,`)}`):l.push(`${encodeURIComponent(e)}=${encodeURIComponent(t)}`);let u=typeof n==`string`?n.trim():`/`,d=u.startsWith(`/`)&&!u.startsWith(`//`)&&!u.startsWith(`/\\`)?u:`/`;return l.length>0?`${d}?${l.join(`&`)}`:d}var D=`
/* Progressive bottom-center Soaring HUD clearance above active audio captions & toast (#3050, #3053). */
body:has(.aw-toast.aw-show) .aw-sh-root {
  bottom: 68px;
}
body:has(.aw-p-audio-captions:not([hidden]):not(:empty)) .aw-sh-root {
  bottom: 64px;
}
body:has(.aw-p-audio-captions:not([hidden]):not(:empty)):has(.aw-toast.aw-show) .aw-sh-root {
  bottom: 112px;
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])) .aw-sh-root {
  bottom: 116px;
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show) .aw-sh-root {
  bottom: 162px;
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])) .aw-sh-root {
  bottom: 152px;
}
body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show) .aw-sh-root {
  bottom: 198px;
}

/* Compact left-rail Flight Tools pill: sits 10 px below flight-autopilot (top: 374px; ~38px tall). */
.aw-rf-dock {
  position: fixed;
  left: 14px;
  top: 422px;
  z-index: 25;
  display: inline-flex;
  align-items: center;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
}
html.aw-clean .aw-rf-dock,
body.aw-clean .aw-rf-dock,
.aw-clean .aw-rf-dock,
body:has(.aw-ui.aw-clean) .aw-rf-dock,
html.aw-clean dialog.aw-rf-dialog,
body.aw-clean dialog.aw-rf-dialog,
.aw-clean dialog.aw-rf-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-rf-dialog {
  display: none;
}
.aw-rf-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
  padding: 5px 11px;
  border-radius: 10px;
  border: 1px solid rgba(147, 197, 253, 0.45);
  background: rgba(11, 18, 32, 0.94);
  color: #f0f6fc;
  font: 600 12.5px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
  transition: background-color 120ms ease, border-color 120ms ease;
}
.aw-rf-pill:hover,
.aw-rf-btn:hover,
.aw-rf-tool-toggle:hover {
  background: rgba(24, 42, 74, 0.96);
  border-color: rgba(147, 197, 253, 0.85);
}
.aw-rf-pill:focus-visible,
.aw-rf-btn:focus-visible,
.aw-rf-tool-toggle:focus-visible,
.aw-rf-close:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-rf-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(30, 58, 95, 0.95);
  color: #e0f2fe;
  font-size: 11px;
  font-weight: 700;
}

.aw-rf-dialog {
  box-sizing: border-box;
  width: min(520px, calc(100dvw - 28px));
  max-height: min(78dvh, 660px);
  padding: 0;
  border-radius: 14px;
  border: 1px solid rgba(147, 197, 253, 0.42);
  background: rgba(10, 16, 29, 0.97);
  color: #f0f6fc;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.65);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  overflow: hidden;
  overscroll-behavior: contain;
}
.aw-rf-dialog::backdrop {
  background: rgba(4, 8, 16, 0.56);
}
.aw-rf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
}
.aw-rf-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-rf-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-rf-sub {
  margin: 0;
  font-size: 12px;
  color: #cbd5e1;
}
.aw-rf-close {
  min-width: 32px;
  min-height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.92);
  color: #f8fafc;
  font: 700 14px/1 system-ui, sans-serif;
  cursor: pointer;
}
.aw-rf-body {
  padding: 12px 16px 14px;
  overflow-y: auto;
  overscroll-behavior: contain;
  max-height: calc(min(78dvh, 660px) - 122px);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.aw-rf-envelope {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(147, 197, 253, 0.34);
  background: rgba(14, 24, 44, 0.92);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-rf-envelope-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.aw-rf-envelope-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid rgba(125, 211, 252, 0.55);
  background: #0c4a6e;
  color: #e0f2fe;
  font: 700 11px/1.25 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.aw-rf-envelope-badge[data-state="handoff"] {
  background: #065f46;
  color: #d1fae5;
  border-color: rgba(52, 211, 153, 0.72);
}
.aw-rf-envelope-badge[data-state="warn"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.75);
}
.aw-rf-envelope-meta {
  font: 600 11px/1.25 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #bae6fd;
  font-variant-numeric: tabular-nums;
}
.aw-rf-envelope-advisory {
  font-size: 12px;
  line-height: 1.35;
  color: #e2e8f0;
  overflow-wrap: anywhere;
}
.aw-rf-envelope-advisory[data-warn="true"] {
  color: #fde68a;
  font-weight: 600;
}
.aw-rf-group-title {
  margin: 0 0 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #93c5fd;
}
.aw-rf-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-rf-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.85);
}
.aw-rf-row-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.aw-rf-row-label {
  font-size: 13px;
  font-weight: 600;
  color: #f8fafc;
}
.aw-rf-row-desc {
  font-size: 11.5px;
  color: #cbd5e1;
}
.aw-rf-tool-toggle {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid rgba(147, 197, 253, 0.45);
  background: rgba(17, 29, 52, 0.94);
  color: #f0f6fc;
  font: 600 12px/1.2 system-ui, sans-serif;
  text-decoration: none;
  white-space: nowrap;
}
.aw-rf-tool-toggle[data-active="true"] {
  border-color: rgba(56, 189, 248, 0.9);
  background: rgba(12, 74, 110, 0.95);
  color: #f0f9ff;
}
.aw-rf-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(8, 13, 24, 0.95);
}
.aw-rf-status {
  font-size: 11.5px;
  color: #cbd5e1;
}
.aw-rf-btn {
  min-height: 30px;
  padding: 4px 11px;
  border-radius: 8px;
  border: 1px solid rgba(147, 197, 253, 0.45);
  background: rgba(15, 23, 42, 0.94);
  color: #f0f6fc;
  font: 600 12px/1.2 system-ui, sans-serif;
  cursor: pointer;
}

@media (max-width: 720px) {
  .aw-rf-dock {
    left: 8px;
    top: 416px;
  }
  .aw-rf-pill,
  .aw-rf-close,
  .aw-rf-btn,
  .aw-rf-tool-toggle {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-rf-pill,
  .aw-rf-btn,
  .aw-rf-tool-toggle {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-rf-dialog,
  .aw-rf-row,
  .aw-rf-envelope,
  .aw-rf-envelope-badge,
  .aw-rf-envelope-badge[data-state="handoff"],
  .aw-rf-envelope-badge[data-state="warn"],
  .aw-rf-count {
    forced-color-adjust: auto;
    border: 1px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-rf-pill,
  .aw-rf-pill:hover,
  .aw-rf-btn,
  .aw-rf-btn:hover,
  .aw-rf-close,
  .aw-rf-close:hover,
  .aw-rf-tool-toggle,
  .aw-rf-tool-toggle:hover {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-rf-pill:disabled,
  .aw-rf-btn:disabled,
  .aw-rf-close:disabled {
    forced-color-adjust: auto;
    border: 1px solid GrayText;
    background: ButtonFace;
    color: GrayText;
  }
  .aw-rf-pill:hover,
  .aw-rf-btn:hover,
  .aw-rf-close:hover,
  .aw-rf-tool-toggle:hover {
    border-color: Highlight;
  }
  .aw-rf-tool-toggle[data-active="true"],
  .aw-rf-tool-toggle[data-active="true"]:hover {
    forced-color-adjust: auto;
    border: 1px solid Highlight;
    background: Highlight;
    color: HighlightText;
  }
  .aw-rf-pill:focus-visible,
  .aw-rf-btn:focus-visible,
  .aw-rf-close:focus-visible,
  .aw-rf-tool-toggle:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,O=new WeakMap;function k(e){let t=O.get(e)??0;if(O.set(e,t+1),t===0&&!e.getElementById(`aw-ringworld-flight-style`)){let t=e.createElement(`style`);t.id=T,t.textContent=D,(e.head??e.documentElement).appendChild(t)}let n=!1;return()=>{if(n)return;n=!0;let t=(O.get(e)??1)-1;t<=0?(O.delete(e),e.getElementById(T)?.remove()):O.set(e,t)}}function A(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`)||typeof e.querySelector==`function`&&(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null))return!0}catch{return!1}return!1}function j(e,t){if(!e||typeof e.querySelectorAll!=`function`)return!1;try{let n=e.querySelectorAll(`dialog[open]`);for(let e=0;e<n.length;e++)if(n[e]!==t)return!0}catch{}return!1}function M(t){let n=t.doc??document,r=t.win??n.defaultView??globalThis.window,i=k(n),a=c.filter(e=>t.requestedFlags.has(e)).length,o=n.createElement(`div`);o.className=`aw-rf-dock`,o.dataset.awFlightDock=`1`;let s=n.createElement(`button`);s.type=`button`,s.className=`aw-rf-pill`,s.setAttribute(`aria-haspopup`,`dialog`),s.setAttribute(`aria-expanded`,`false`),s.setAttribute(`aria-label`,`Flight Tools (${w.length} optional overlays)`);let l=n.createElement(`span`);l.textContent=`Flight Tools`;let d=n.createElement(`span`);d.className=`aw-rf-count`,d.textContent=a>0?`+${a}`:String(w.length),s.append(l,d),o.appendChild(s);let f=n.createElement(`dialog`);f.className=`aw-rf-dialog`,f.setAttribute(`aria-label`,`Ringworld Flight Tools`);let p=n.createElement(`div`);p.className=`aw-rf-head`;let m=n.createElement(`div`);m.className=`aw-rf-title-wrap`;let h=n.createElement(`h2`);h.className=`aw-rf-title`,h.textContent=`Ringworld Flight Tools`;let g=n.createElement(`p`);g.className=`aw-rf-sub`,g.textContent=`${t.activeCoreCount} core flight passes active · ${w.length} optional overlays on demand`,m.append(h,g);let _=n.createElement(`button`);_.type=`button`,_.className=`aw-rf-close`,_.setAttribute(`aria-label`,`Close Flight Tools`),_.textContent=`×`,p.append(m,_);let y=n.createElement(`div`);y.className=`aw-rf-body`;let b=t.spec,T=null,D=n.createElement(`section`);D.className=`aw-rf-envelope`,D.dataset.rfEnvelope=`true`,D.setAttribute(`aria-label`,`Flight Envelope & Habitat Readiness`);let O=n.createElement(`div`);O.className=`aw-rf-envelope-head`;let M=n.createElement(`span`);M.className=`aw-rf-envelope-badge`,M.dataset.rfEnvelopeBadge=`true`;let N=n.createElement(`span`);N.className=`aw-rf-envelope-meta`,N.dataset.rfEnvelopeMeta=`true`,O.append(M,N);let P=n.createElement(`div`);P.className=`aw-rf-envelope-advisory`,P.dataset.rfEnvelopeAdvisory=`true`,D.append(O,P),y.appendChild(D);let F=()=>{let e=x(b,T);return M.dataset.state=e.badgeState,M.textContent=e.badgeLabel,N.textContent=e.metaLabel,P.dataset.warn=e.badgeState===`warn`?`true`:`false`,P.textContent=e.advisoryLabel,e};F();let I=t.currentPathname??r?.location?.pathname??`/`;for(let e of C){let r=w.filter(t=>t.category===e);if(r.length===0)continue;let i=n.createElement(`section`),a=n.createElement(`h3`);a.className=`aw-rf-group-title`,a.textContent=S[e];let o=n.createElement(`div`);o.className=`aw-rf-list`;for(let e of r){let r=t.requestedFlags.has(e.flag),i=n.createElement(`div`);i.className=`aw-rf-row`;let a=n.createElement(`div`);a.className=`aw-rf-row-meta`;let s=n.createElement(`span`);s.className=`aw-rf-row-label`,s.textContent=e.label;let c=n.createElement(`span`);c.className=`aw-rf-row-desc`,c.textContent=e.summary,a.append(s,c);let l=n.createElement(`a`);l.className=`aw-rf-tool-toggle`,l.dataset.flag=e.flag,l.dataset.active=r?`true`:`false`,l.href=E(e.flag,t.currentSearch,I),l.textContent=r?`Active (Remove)`:`+ Enable`,l.setAttribute(`aria-label`,r?`Disable ${e.label} overlay`:`Enable ${e.label} overlay`),i.append(a,l),o.appendChild(i)}i.append(a,o),y.appendChild(i)}let L=n.createElement(`div`);L.className=`aw-rf-foot`;let R=n.createElement(`span`);R.className=`aw-rf-status`,R.setAttribute(`aria-live`,`polite`),R.textContent=`Core HUD: Autopilot + Soaring HUD (0-overlap layout)`;let z=n.createElement(`button`);z.type=`button`,z.className=`aw-rf-btn`,z.textContent=`Copy Flight Link`,L.append(R,z),f.append(p,y,L),n.body.append(o,f);let B=()=>f.open||f.hasAttribute(`open`),V=()=>{if(!B()){if(typeof f.showModal==`function`)try{f.showModal()}catch{f.setAttribute(`open`,``)}else f.setAttribute(`open`,``);s.setAttribute(`aria-expanded`,`true`)}},H=()=>{if(B()){if(typeof f.close==`function`)try{f.close()}catch{f.removeAttribute(`open`)}else f.removeAttribute(`open`);if(s.setAttribute(`aria-expanded`,`false`),!A(n)&&s.isConnected!==!1)try{s.focus()}catch{}}},U=()=>{B()?H():V()},W=()=>H(),G=e=>{e.target===f&&H()},K=()=>{Q||B()||s.setAttribute(`aria-expanded`,`false`)},q=()=>{let e=r?.location?.href??`${I}${t.currentSearch.startsWith(`?`)?t.currentSearch:t.currentSearch?`?${t.currentSearch}`:``}`,n=r?.navigator?.clipboard;n&&typeof n.writeText==`function`?n.writeText(e).then(()=>{R.textContent=`Flight link copied to clipboard.`}).catch(()=>{R.textContent=`Copy blocked — copy URL from the address bar.`}):R.textContent=`Copy URL from the address bar.`},J=t=>{t?.code===`Escape`&&B()&&(t.defaultPrevented||t.repeat||t.isComposing||t.keyCode===229||j(n,f)||e(t,n)||(t.preventDefault(),t.stopPropagation(),H()))},Y=new WeakSet,X=e=>{if(Q||Y.has(e))return;Y.add(e);let t=v(e.detail);t&&(T=t,F())},Z=e=>{Q||(b=e,T=null,F())};s.addEventListener(`click`,U),_.addEventListener(`click`,W),f.addEventListener(`click`,G),f.addEventListener(`close`,K),z.addEventListener(`click`,q),r?.addEventListener(`keydown`,J,!0),n.addEventListener(u,X,{passive:!0}),r?.addEventListener(u,X,{passive:!0});let Q=!1;return{dock:o,toggleButton:s,dialog:f,get envelope(){return T},getHabitatStatus:()=>x(b,T),setRingSpec:Z,open:V,close:H,isOpen:B,stop(){if(!Q){if(Q=!0,T=null,s.removeEventListener(`click`,U),_.removeEventListener(`click`,W),f.removeEventListener(`click`,G),f.removeEventListener(`close`,K),z.removeEventListener(`click`,q),r?.removeEventListener(`keydown`,J,!0),n.removeEventListener(u,X),r?.removeEventListener(u,X),B())try{f.close()}catch{f.removeAttribute(`open`)}f.remove(),o.remove(),i()}}}}function N(e,t){let r=t??(typeof globalThis.location?.search==`string`?globalThis.location.search:``),i=new Set(n(r));if(Array.isArray(e?.address?.flags))for(let t of e.address.flags)i.add(t);return i}function P(e){let t=globalThis.window??globalThis;if(typeof CustomEvent==`function`&&typeof t?.dispatchEvent==`function`)try{t.dispatchEvent(new CustomEvent(l,{detail:e}))}catch{}}function F(e,n={}){let s=!1,c=[],l=n.search??(typeof globalThis.location?.search==`string`?globalThis.location.search:``),u=N(e,l),d=new Set(a(u)),f=n.registeredFlags??i(),p=o(u,f,[],d),m,h=n.doc??(typeof document<`u`?document:void 0);if(n.mountHud!==!1&&h?.body)try{m=M({doc:h,...n.win?{win:n.win}:{},...e?.spec?{spec:e.spec}:{},activeCoreCount:p.activeNames.length,requestedFlags:u,currentSearch:l,...n.pathname?{currentPathname:n.pathname}:{}});let t=m,r=e.onRingChange?.(e=>{s||t.setRingSpec(e.spec)});typeof r==`function`&&c.push(r),c.push(()=>t.stop())}catch(e){t.error(e,{kind:`ringworld-flight.hud`})}let g=r(p.delegatedWebFlags,e,{maxSyncOptIn:2,sliceSize:2,isStopped:()=>s,onStop:e=>c.push(e),onError:(e,n)=>t.error(e,{kind:`ringworld-flight.apply`,flag:n.name}),...n.yieldFrame?{yieldFrame:n.yieldFrame}:{}});return{plan:p,applied:Promise.resolve(g).then(e=>{if(!e||s)return!1;try{t.event(`ringworld-flight.applied`,{active:p.activeNames.length,delegated:p.delegatedWebFlags.length,disabled:p.disabledNames.length,missing:p.missingNames.length})}catch{}return P({activeNames:p.activeNames,disabledNames:p.disabledNames,missingNames:p.missingNames,addedWorkerFlags:p.addedWorkerFlags,delegatedFlagNames:p.delegatedWebFlags.map(e=>e.name)}),!0}),...m?{hud:m}:{},stop(){if(!s){s=!0;for(let e of c.splice(0).reverse())try{e()}catch(e){t.error(e,{kind:`ringworld-flight.stop`})}}}}}export{F as attachRingworldFlight};