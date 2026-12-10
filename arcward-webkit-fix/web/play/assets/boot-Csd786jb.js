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
import{Gn as e,H as t,Jn as n,Kn as r,W as i,jn as a,st as o}from"./frame-yield-Ci6ZZjFz.js";import{$n as s,Yn as c,Zn as l,dn as u,fn as d,mn as f,pn as p,un as m,zn as h}from"./src-B7L4aCzj.js";import{D as g,O as _,ht as v}from"./src-CBSex7a3.js";var y=[`arcward:building-enclosure`,`arcward:fauna-call`,`arcward:transit-relay-repaired`];function b(){return{shelter:null,fauna:null,transit:null,lastEventKind:null,receivedCount:0}}function x(e){return!e||typeof e!=`object`||Array.isArray(e)?null:e}function S(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function C(e){return typeof e==`number`&&Number.isFinite(e)?e:null}function w(e,t=96){if(typeof e!=`string`)return null;let n=e.replace(/[\u0000-\u001f\u007f-\u009f]+/g,` `).replace(/\s+/g,` `).trim();return n.length>0?n.slice(0,t):null}function T(e){let t=x(e);if(!t)return null;let n=C(S(t,`s`)),r=C(S(t,`u`));return n===null||r===null?null:{ts0:C(S(t,`ts0`))??0,s:n,u:r,h:C(S(t,`h`))??0}}function E(t,n,i){let a=e(t,n,i);if(Number.isFinite(a))return a===0?0:a;let o=i/64,s=e=>{let t=Number.isFinite(e.ts0)?e.ts0:0,n=Number.isFinite(e.s)?e.s:0,a=(Number.isFinite(o)&&o>0?r(t,o):0)*64+r(n,i);return Number.isFinite(a)?r(a,i):0},c=s(n)-s(t),l=i*.5;return c>l&&(c-=i),c<-l&&(c+=i),Number.isFinite(c)?c===0?0:c:0}function D(e,t,n){let r=C(S(e,`bearingDeg`)),i=C(S(e,`distanceM`));if(r!==null||i!==null){let e=r===null?null:Math.round((r%360+360)%360*10)/10;return{bearingDeg:e===0?0:e,distanceM:i===null?null:Math.max(0,Math.round(i))}}let a=T(S(e,`worldPos`))??T(S(e,`pos`)),o=t&&typeof t==`object`&&!Array.isArray(t)?t:null,s=n&&typeof n==`object`&&!Array.isArray(n)?n.circumferenceM:0;if(a&&o&&Number.isFinite(s)&&s>0){let e=E(o,a,s),t=(Number.isFinite(a.u)?a.u:0)-(Number.isFinite(o.u)?o.u:0),n=Math.hypot(e,t),r=(180/Math.PI*Math.atan2(t,e)%360+360)%360,i=Number.isFinite(r)?Math.round(r*10)/10:0;return{bearingDeg:i===0?0:i,distanceM:Number.isFinite(n)?Math.round(n):0}}return{bearingDeg:null,distanceM:null}}function O(e){return e.replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `)}function k(e,t,n){let r=x(e);if(!r)return null;let i=S(r,`enclosed`),a=S(r,`hearthActive`),o=C(S(r,`enclosureFactor`))??C(S(r,`enclosure`))??(typeof i==`boolean`?+!!i:null),s=C(S(r,`hearthWarmth`))??C(S(r,`warmth`))??(typeof a==`boolean`?+!!a:null);if(o===null&&s===null&&typeof i!=`boolean`)return null;let c=Math.max(0,Math.min(1,o??0)),l=Math.round(c*100),u=(s??0)>=.25||a===!0,d=w(S(r,`shelterLabel`))??w(S(r,`label`))??`Shelter`,f=c>=.75?u?`${l}% enclosed · warm hearth`:`${l}% enclosed`:c>=.25?`${l}% partial cover`:`open exposure`,p=D(r,t,n);return{kind:`shelter`,label:d,detail:f,bearingDeg:p.bearingDeg,distanceM:p.distanceM}}function A(e,t,n){let r=x(e);if(!r)return null;let i=w(S(r,`speciesName`))??w(S(r,`species`))??w(S(r,`speciesId`))??w(S(r,`label`)),a=w(S(r,`callKind`))??w(S(r,`vocalisation`));if(!i&&!a)return null;let o=i?O(i):`Wildlife`,s=a?`${o} (${a})`:o,c=D(r,t,n);return{kind:`fauna`,label:o,detail:s,bearingDeg:c.bearingDeg,distanceM:c.distanceM}}function j(e,t,n){let r=x(e);if(!r)return null;let i=w(S(r,`stationName`))??w(S(r,`stationId`))??w(S(r,`relayId`))??w(S(r,`label`)),a=w(S(r,`stage`)),o=a??`online`;if(!i&&!a)return null;let s=i?O(i):`Transit Relay`,c=D(r,t,n);return{kind:`transit`,label:s,detail:`${s} (${o})`,bearingDeg:c.bearingDeg,distanceM:c.distanceM}}function ee(e,t,n,r){return e===`arcward:building-enclosure`?k(t,n,r):e===`arcward:fauna-call`?A(t,n,r):e===`arcward:transit-relay-repaired`?j(t,n,r):null}function M(e,t){let n=[];e.distanceM!==null&&n.push(`${e.distanceM} m`),e.bearingDeg!==null&&n.push(`Brg ${Math.round(e.bearingDeg)}°`);let r=n.length>0?` (${n.join(` · `)})`:``;return e.kind===`shelter`?`Shelter telemetry (${t}): ${e.label} ${e.detail}${r}`:e.kind===`fauna`?`Fauna acoustic contact (${t}): ${e.detail}${r}`:`Transit relay signal (${t}): ${e.detail}${r}`}function te(e){if(!e||e.receivedCount===0)return`Quiet — listening for M3/M4/M5 world signals`;let t=[];return e.shelter&&t.push(`Shelter: ${e.shelter.detail}`),e.fauna&&t.push(`Fauna: ${e.fauna.detail}`),e.transit&&t.push(`Transit: ${e.transit.detail}`),t.length>0?t.join(` · `):`Quiet — listening for M3/M4/M5 world signals`}var ne=`scenic_surveyor`,re=[{id:`scenic_surveyor`,label:`Scenic Surveyor`,shortLabel:`Scenic`,summary:`Balanced landmark & overlook exploration tuned to each world generator.`,defaultGoal:`landmark`,preferredAltitudeBand:`Surface & ridges (0–45 m AGL)`,speedScale:1,altitudeOffsetM:0,waypointCadenceS:120,waypointHopScale:1},{id:`coastal_scout`,label:`Coastal Scout`,shortLabel:`Coastal`,summary:`Hugs shorelines, shallows, lagoons, and coastal bluffs at low altitude.`,defaultGoal:`landmark`,preferredAltitudeBand:`Shoreline & shallows (0–24 m AGL)`,speedScale:.92,altitudeOffsetM:6,waypointCadenceS:90,waypointHopScale:.85},{id:`oneill_strip_patrol`,label:`O'Neill Strip Patrol`,shortLabel:`Strip Patrol`,summary:`Patrols O'Neill Land Strip interiors and rim corridors while avoiding glass strips.`,defaultGoal:`landmark`,preferredAltitudeBand:`Land Strip corridor (0–36 m AGL)`,speedScale:1.05,altitudeOffsetM:12,waypointCadenceS:105,waypointHopScale:1.15},{id:`high_soarer`,label:`High Soarer`,shortLabel:`High Soarer`,summary:`Climbs high thermals and ridge crests for wide panoramic vistas.`,defaultGoal:`high_peak`,preferredAltitudeBand:`High thermal vista (65–140 m AGL)`,speedScale:1.25,altitudeOffsetM:65,waypointCadenceS:150,waypointHopScale:1.45}];function N(e){if(e){let t=re.find(t=>t.id===e);if(t)return t}return re[0]}var P={"ring-v1":{id:`ring-v1`,label:`Standard Open Ring`,scenicCue:`tracking continental ridges and river valleys across the ring`,coastalCue:`tracing wide sea shelves and sunlit beaches`,patrolCue:`sweeping longitudinal rim corridors`,highVistaCue:`climbing above the curvature horizon for an arch vista`},"oneill-habitat-v1":{id:`oneill-habitat-v1`,label:`O'Neill Habitat`,scenicCue:`surveying terraced cylinder valleys and curved endcap slopes`,coastalCue:`following axial canals and basin shorelines`,patrolCue:`running continuous-cylinder interior rim patrol`,highVistaCue:`ascending toward lower-gravity axial vistas`},"oneill-banded-v1":{id:`oneill-banded-v1`,label:`O'Neill Island Three`,scenicCue:`surveying alternating 3+3 land strips beneath overhead mirrors`,coastalCue:`tracing strip-center water channels clear of window borders`,patrolCue:`holding Option B Land Strip centerline clear of glass windows`,highVistaCue:`soaring beneath the zero-G spin axis across banded strips`},"archipelago-v1":{id:`archipelago-v1`,label:`Archipelago`,scenicCue:`island-hopping across chains of volcanic peaks and coves`,coastalCue:`skimming surf-ringed islets and sheltered channels`,patrolCue:`linking outer reef corridors across the island arc`,highVistaCue:`gaining altitude over the scattered sea-mount archipelago`},"canyon-rift-v1":{id:`canyon-rift-v1`,label:`Canyon Rift`,scenicCue:`charting layered sandstone mesas and winding chasm floors`,coastalCue:`tracking sunken canyon riverbanks and flooded gorges`,patrolCue:`sweeping parallel rim-rock mesa corridors`,highVistaCue:`soaring high over carved rift plateaus`},"alpine-fjord-v1":{id:`alpine-fjord-v1`,label:`Alpine Fjord`,scenicCue:`navigating glacially carved peaks and emerald fjord walls`,coastalCue:`tracing steep fjord coastlines and tidewater coves`,patrolCue:`patrolling glacier-fed valley corridors`,highVistaCue:`riding ridge thermals above snow-capped alpine spires`},"terraced-garden-v1":{id:`terraced-garden-v1`,label:`Terraced Garden`,scenicCue:`surveying sculpted agricultural tiers and stepped aqueducts`,coastalCue:`following reflective irrigation basins and canal banks`,patrolCue:`patrolling terraced promenade contours`,highVistaCue:`lifting above the geometric garden amphitheater`},"volcanic-caldera-v1":{id:`volcanic-caldera-v1`,label:`Volcanic Caldera`,scenicCue:`mapping basalt crater rims and obsidian ridge spurs`,coastalCue:`tracing black-sand caldera lagoons and steaming coves`,patrolCue:`sweeping caldera rim-crest corridors`,highVistaCue:`circling high above the smoking caldera crown`},"coral-atoll-v1":{id:`coral-atoll-v1`,label:`Coral Atoll`,scenicCue:`surveying turquoise ring lagoons and outer reef motus`,coastalCue:`gliding along shallow coral sandbars and tidal passes`,patrolCue:`patrolling the perimeter reef-ring corridor`,highVistaCue:`climbing for an aerial reef-mosaic panorama`},"desert-dunes-v1":{id:`desert-dunes-v1`,label:`Desert Dunes`,scenicCue:`charting wind-carved star dunes and oasis basins`,coastalCue:`tracking shimmering salt-flat edges and desert oasis shores`,patrolCue:`running windward erg-ridge corridors`,highVistaCue:`soaring over golden dune seas in crisp desert thermals`},"glacial-icecap-v1":{id:`glacial-icecap-v1`,label:`Glacial Icecap`,scenicCue:`surveying nunatak shoulders, crevasse shelves, and frost ridges`,coastalCue:`tracing sub-polar ice shelves and meltwater leads`,patrolCue:`patrolling smooth ice-sheet divide corridors`,highVistaCue:`climbing above sunlit glacial domes`},"karst-towers-v1":{id:`karst-towers-v1`,label:`Karst Towers`,scenicCue:`weaving between limestone spire pillars and mist-filled valleys`,coastalCue:`following emerald river-bend reflections beneath karst cliffs`,patrolCue:`navigating safe valley corridors between stone spires`,highVistaCue:`soaring above the limestone tower canopy`},"braided-delta-v1":{id:`braided-delta-v1`,label:`Braided Delta`,scenicCue:`mapping shifting alluvial sandbars and woven river channels`,coastalCue:`tracing estuary shoals and tidal delta islands`,patrolCue:`sweeping braided levee corridors`,highVistaCue:`rising high to read the branching river-delta fan`},"fist-of-god-v1":{id:`fist-of-god-v1`,label:`Fist-of-God Spire`,scenicCue:`circling the underside-meteor impact spire and six radiating glacial canyons`,coastalCue:`tracing meltwater caldera lakes beneath sheer impact walls`,patrolCue:`sweeping terraced caldera rim corridors around the central peak`,highVistaCue:`climbing into thin stratospheric air alongside the colossal spire`},"mesa-buttes-v1":{id:`mesa-buttes-v1`,label:`Mesa Buttes`,scenicCue:`weaving between stratified red-rock mesas and flat-topped sandstone buttes`,coastalCue:`tracing sheltered desert oasis basins and braided dry arroyos`,patrolCue:`patrolling canyon rim corridors above monument escarpments`,highVistaCue:`riding red-rock ridge thermals over the plateau skyline`},"basalt-columns-v1":{id:`basalt-columns-v1`,label:`Basalt Columns`,scenicCue:`surveying stepped hexagonal basalt headlands and coastal sea-stacks`,coastalCue:`gliding along emerald coves and columnar surf causeways`,patrolCue:`sweeping cliff-crest basalt promontory corridors`,highVistaCue:`soaring above sea-stack spires in brisk ocean sea-breezes`},"salt-flats-v1":{id:`salt-flats-v1`,label:`Mirror Salt Flats`,scenicCue:`skimming polygonal halite salar crusts and shallow sky-mirror brine pools`,coastalCue:`tracing crystalline brine shorelines and shimmering mirage margins`,patrolCue:`running level salar flats clear of rim benches`,highVistaCue:`climbing above sunlit salt-flat mirages for a horizon reflection vista`},"cloud-forest-v1":{id:`cloud-forest-v1`,label:`Cloud Forest`,scenicCue:`navigating sheer flat-topped tepui mesas and misty emerald valley floors`,coastalCue:`tracing cascading tepui waterfalls and mossy cloud-basin streams`,patrolCue:`sweeping mossy highland shelves above valley radiation fog`,highVistaCue:`soaring above the cloud deck between towering tepui plateaus`},"badlands-hoodoos-v1":{id:`badlands-hoodoos-v1`,label:`Badlands Hoodoos`,scenicCue:`threading sculpted sandstone hoodoo spires and painted terracotta slot canyons`,coastalCue:`tracing dry desert arroyos and mineral-rimmed tinaja basin pools`,patrolCue:`sweeping banded badlands caprock benches above eroded amphitheaters`,highVistaCue:`riding desert thermals over layered ochre hoodoo ridges`},"glacial-lagoons-v1":{id:`glacial-lagoons-v1`,label:`Glacial Lagoons`,scenicCue:`gliding across milky turquoise meltwater lagoons and drifting blue icebergs`,coastalCue:`tracing dark basalt moraine spits and braided glacial outwash channels`,patrolCue:`sweeping calving tidewater glacier faces and coastal lagoon rims`,highVistaCue:`climbing above glacial tongues for a sweeping iceberg-lagoon panorama`},"sea-stacks-v1":{id:`sea-stacks-v1`,label:`Sea-Stack Headland Coast`,scenicCue:`weaving past surf-carved limestone sea stacks and dramatic headland arches`,coastalCue:`skimming emerald tidal coves, cliff caves, and foaming shoal channels`,patrolCue:`sweeping outer headland cliff crests and sheltered sea-stack corridors`,highVistaCue:`soaring above towering coastal stacks for a sweeping ocean-cliff vista`},"limestone-cenotes-v1":{id:`limestone-cenotes-v1`,label:`Limestone Cenotes`,scenicCue:`charting emerald sinkhole cenotes and sun-dappled karst limestone shelves`,coastalCue:`tracing crystal-clear cenote rims, subterranean spring pools, and mossy ledges`,patrolCue:`linking dry karst ridge bridges clear of collapsed sinkhole rims`,highVistaCue:`rising above the jungle-draped karst plateau to map glowing cenote rings`},"mangrove-deltas-v1":{id:`mangrove-deltas-v1`,label:`Mangrove Deltas`,scenicCue:`gliding over labyrinthine mangrove root archipelagos and warm tidal waterways`,coastalCue:`tracing calm estuary channels, tidal sandbars, and bioluminescent coves`,patrolCue:`sweeping elevated delta levee corridors above flooded mangrove flats`,highVistaCue:`climbing high to trace the woven emerald mangrove-delta fan`},"obsidian-steppes-v1":{id:`obsidian-steppes-v1`,label:`Obsidian Steppes`,scenicCue:`charting fractured black-glass volcanic terraces and wind-swept basalt plains`,coastalCue:`tracing glassy caldera shorelines and steaming geothermal rift pools`,patrolCue:`running level basalt plateau corridors clear of jagged obsidian scarps`,highVistaCue:`soaring on volcanic ridge thermals across the gleaming obsidian steppe`}};function ie(e){let t=typeof e==`string`&&e.trim()?e.trim():`ring-v1`,n=P[t];if(n)return n;let r=t.replace(/-v\d+$/i,``).split(`-`).filter(Boolean).map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(` `);return{id:t,label:r||t,scenicCue:`surveying ${r||t} landmarks and horizon ridges`,coastalCue:`tracing ${r||t} lowlands and shoreline margins`,patrolCue:`patrolling ${r||t} safe habitat corridors`,highVistaCue:`soaring high above ${r||t} elevations`}}function F(e){let t=e.ends??`rim`,n=e.generator===`oneill-banded-v1`?6:1,r=typeof e.bands==`number`&&Number.isFinite(e.bands)?Math.floor(e.bands):n;if(t!==`caps`||r<=1)return{isBanded:!1,pairCount:0,stripCount:1};let i=Math.max(1,Math.min(12,r%2==0?Math.floor(r/2):r));return{isBanded:!0,pairCount:i,stripCount:i*2}}function I(e){if((e.ends??`rim`)!==`caps`)return`Open Ring`;let{isBanded:t}=F(e);return t?`Island Three`:e.radiusM>=6e3?`Deep Cylinder`:`Island Three`}var ae={W:`Open Water`,S:`Coastal Sand`,G:`Meadow & Forest`,R:`Alpine Rock`,I:`Snow & Ice`,F:`Habitat Structure`,B:`Rim Boundary`};function oe(e,t){if(e&&e.size>=1&&e.surface.length>0){let t=Math.floor(e.size/2),n=Math.min(e.surface.length-1,t*e.size+t),r=ae[e.surface[n]??``];if(r)return r}return Number.isFinite(t)?t<=4?`Shoreline`:t>=250?`Highland Ridge`:`Lowland Terrain`:`Surface Terrain`}function se(e,t,n,r,i){let a=Math.max(0,Math.floor(i)),o=a===1?`avoid`:`avoids`;if(e&&r>=2){let e=Math.max(1,Math.floor(r/2)),i=Math.min(e,Math.floor(Math.max(0,n)/2)+1);return t===`window`?`Cavity Window ${i}/${e} · ${a} ${o}`:`Land Strip ${i}/${e} · ${a} window ${o}`}return e?`O'Neill Rim · ${a} ${o}`:`Open Ring · continuous`}function L(e,t,n,r){let i=N(e),a=ie(t),o=i.id===`coastal_scout`?a.coastalCue:i.id===`oneill_strip_patrol`?a.patrolCue:i.id===`high_soarer`?a.highVistaCue:a.scenicCue;return n===`skirted`?`${i.shortLabel} (${a.label}): skirted Option B glass window strip — holding Land Strip`:n===`arrived`?`${i.shortLabel}: reached ${r} (${a.label}) → plotting next leg`:`Persona → ${i.label} (${a.label}): ${o}`}function ce(e){let t=N(e.personaId),n=ie(e.snapshot?.generatorId??e.spec?.generator??`ring-v1`),r=e.spec?I(e.spec):`Open Ring`,i=e.snapshot?.pos??e.fallbackPos,a=e.ringKey.trim()||`ring-unknown`,o=Math.round(Number.isFinite(i.ts0)?i.ts0:0),s=Number.isFinite(i.s)?i.s.toFixed(1):`0.0`,c=Number.isFinite(i.u)?i.u.toFixed(1):`0.0`,l=Number.isFinite(i.h)?i.h.toFixed(1):`0.0`,u=e.spec?F(e.spec):null,d=e.snapshot?.isCylinder&&e.snapshot.stripCount>=2?`Option B Strip: ${se(e.snapshot.isCylinder,e.snapshot.stripStatus,e.snapshot.stripIndex,e.snapshot.stripCount,e.snapshot.avoidedWindowStrips)}`:u?.isBanded?`Option B Layout: ${u.pairCount} Land Strips + ${u.pairCount} Window Strips (avoidWindowStrips: true)`:`Habitat Layout: ${r} (continuous surface)`,f=e.snapshot?`Active Companion: ${e.snapshot.name} (${e.snapshot.form}) · Intent: ${e.snapshot.intent} · Target: ${e.snapshot.targetLabel} (${Math.round(e.snapshot.distanceToGoalM)} m)`:`Active Companion: Explorer vantage (ready to deploy companion)`,p=e.snapshot?.worldSignals&&e.snapshot.worldSignals.receivedCount>0?`Live World Signals: ${te(e.snapshot.worldSignals)}`:null;return[`Explore Arcward world ${a} as the ${t.label} persona.`,`World: generator=${n.id} (${n.label}) | habitat=${r}`,d,`Coordinates: ts0=${o}, s=${s} m, u=${c} m, h=${l} m`,`Mission Profile: ${t.preferredAltitudeBand} — ${t.summary}`,f,...p?[p]:[],`MCP Steps: 1) Call arcward_get_world_catalog to confirm live generator & Option B strip boundaries. 2) Call arcward_navigate_habitat (avoidWindowStrips: true) near s=${s}, u=${c} and arcward_observe_surroundings to inspect terrain, landmarks, and biome features. 3) Continue ${t.label} survey waypoints and report notable vistas.`].join(`
`)}var le=4,ue=160;function de(e,t,i){let a=typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144,o=typeof e.widthM==`number`&&Number.isFinite(e.widthM)&&e.widthM>320?e.widthM*.5-ue:0,s=e=>Number.isFinite(e)?o>0?Math.max(-o,Math.min(o,e)):e:0,c=n({ts0:Number.isFinite(t.ts0)?t.ts0:0,s:Number.isFinite(t.s)?t.s:0,u:s(t.u),h:Number.isFinite(t.h)?t.h:0},a),l=r(c.ts0*64+c.s,a),u=ie(i??e.generator),{isBanded:d,pairCount:f,stripCount:p}=F(e),m=o>0?Math.min(o*.45,d?380:460):260,h=[{suffix:`Overlook`,sFrac:.25,uFrac:.7},{suffix:`Ridge Traverse`,sFrac:.5,uFrac:-.65},{suffix:`Basin Vista`,sFrac:.75,uFrac:.5},{suffix:`Horizon Return`,sFrac:1,uFrac:-.25}],g=Math.min(Math.max(260,a*.0025),900),_=[];for(let e=0;e<le;e++){let t=h[e],i,o,v=`continuous`;if(d&&p>=2&&f>=1){let n=a/p,s=e%f,c=s*2,l=(.3+e*.17%.4)*n;i=r(c*n+l,a),v=`land`,o=`Stop ${e+1}/4 · Land Strip ${s+1}/${f} ${t.suffix}`}else i=r(l+g*(e+1)*(t.sFrac+.5),a),o=`Stop ${e+1}/4 · ${u.label} ${t.suffix}`;let y=Math.floor(i/64),b=i-y*64,x=s(c.u+t.uFrac*m);_.push({index:e,label:o,pos:n({ts0:y,s:b,u:x,h:c.h},a),stripStatus:v})}return _}function fe(e){let t=N(e.personaId),n=ie(e.snapshot?.generatorId??e.spec?.generator??`ring-v1`),r=e.spec?I(e.spec):`Open Ring`,i=[`# Arcward Agent Explorer Log — ${e.ringKey.trim()||`ring-unknown`}`,`World: ${n.label} (${n.id}) | Habitat: ${r} | Persona: ${t.label}`];if(!e.snapshot)return i.push(`Companion: Standby (no active companion deployed)`),i.join(`
`);let a=e.snapshot;if(i.push(`Companion: ${a.name} (${a.form}) | Status: ${a.paused?`Paused`:a.status} | Intent: ${a.intent}`,`Pose: ts0=${Math.round(a.pos.ts0)}, s=${a.pos.s.toFixed(1)} m, u=${a.pos.u.toFixed(1)} m, h=${a.pos.h.toFixed(1)} m (${a.effectiveGravityG.toFixed(2)} g)`,`Strip: ${se(a.isCylinder,a.stripStatus,a.stripIndex,a.stripCount,a.avoidedWindowStrips)}`),a.circuit&&i.push(`Scenic Circuit: Stop ${a.circuit.stopIndex+1}/${a.circuit.totalStops} (${a.circuit.stopLabel}) · Brg ${Math.round(a.circuit.bearingDeg)}° · ${Math.round(a.circuit.distanceM)} m`),a.worldSignals&&a.worldSignals.receivedCount>0&&i.push(`World Signals: ${te(a.worldSignals)}`),a.reasoning.length>0){i.push(`Recent Reasoning:`);for(let e of a.reasoning)i.push(`- t+${e.simTimeS.toFixed(1)}s · ${e.text}`)}return i.join(`
`)}var pe=[{id:`scout`,name:`Scout`,role:`Ground trailblazer`,form:`explorer`,navMode:`walk`,defaultGoal:`landmark`,cruiseSpeedMps:6.5,cruiseAglM:0,gridStepM:6},{id:`surveyor`,name:`Surveyor`,role:`Ridge flycycle scout`,form:`flycycle`,navMode:`flycycle`,defaultGoal:`high_peak`,cruiseSpeedMps:26,cruiseAglM:18,gridStepM:28},{id:`glider`,name:`Glider`,role:`Horizon orbital cruiser`,form:`ship`,navMode:`ship`,defaultGoal:`orbit_horizon`,cruiseSpeedMps:48,cruiseAglM:46,gridStepM:64}],me={landmark:`Explore Landmark`,follow:`Follow Me`,high_peak:`Scout High Peak`,orbit_horizon:`Orbit Horizon`,scenic_circuit:`Scenic Circuit`},R=1.65,he=120,ge=28,_e=180/Math.PI,z=.5,B=12;function V(e,t){if(!Number.isFinite(t)||t<=0)return 0;let n=t/64,i=(Number.isFinite(n)&&n>0?r(e.ts0,n):0)*64+(Number.isFinite(e.s)?e.s:0);return Number.isFinite(i)?r(i,t):0}function H(e,t){let{isBanded:n,stripCount:r}=F(e);if(!n||r<2)return{stripStatus:`continuous`,stripIndex:0,stripCount:1};let i=V(t,e.circumferenceM),a=e.circumferenceM>0?i/e.circumferenceM:0,o=Math.floor(a*r)%r;return{stripStatus:o%2==0?`land`:`window`,stripIndex:o,stripCount:r}}function U(e,t){return H(e,t).stripStatus===`window`}function W(e,t,n=ge){let i=H(t,e);if(i.stripStatus!==`window`||i.stripCount<2||t.circumferenceM<=0)return{...e};let a=t.circumferenceM,o=a/i.stripCount,s=Math.min(n,o*.25),c=V(e,a),l=i.stripIndex*o,u=(i.stripIndex+1)*o,d=c-l,f=u-c,p=r(d<=f?l-s:u+s,a),m=Math.floor(p/64);return{ts0:m,s:p-m*64,u:K(e.u,t),h:Number.isFinite(e.h)?e.h:0}}function ve(e,t){let n=Number.isFinite(e)?e:0;return t.ends===`caps`&&Number.isFinite(t.radiusM)&&t.radiusM>0?Math.min(t.radiusM*.85,n):n}function G(e,t){let n=h(e,Number.isFinite(t)?t:0);return Math.round(n.effectiveGravityG*100)/100}var ye=new WeakMap;function be(e){let t=ye.get(e);if(!t){let n=v(e);t={ctx:n,ground:g(n)},ye.set(e,t)}return t}function K(e,t){let n=t.widthM>240?t.widthM*.5-he:0;return Number.isFinite(e)?n>0?Math.max(-n,Math.min(n,e)):e:0}function q(e,t){try{let n=e.heightAt(t.ts0,t.s,t.u);return Number.isFinite(n)?n:0}catch{return 0}}function J(e,t){let r=n(e,t.circumferenceM);return{ts0:r.ts0,s:r.s,u:K(r.u,t),h:Number.isFinite(r.h)?r.h:0}}function xe(t,n,r){let i=e(t,n,r),a=n.u-t.u;return Math.hypot(i,a)}function Se(e){return pe.find(t=>t.id===e)??pe[0]}function Ce(e,t){let n=t.trim();if(!n)return;let r=e.reasoning[e.reasoning.length-1];r&&r.text===n||(e.reasoning.push({simTimeS:Math.round(e.simTimeS*10)/10,text:n}),e.reasoning.length>3&&e.reasoning.splice(0,e.reasoning.length-3))}function we(t){let n=t.spec,i=t.terrain??be(n),o=J(t.originPos,n),h=null,g=1,v=b(),y=[];function x(e){let t=e.world.view.pos;return{ts0:t.ts0,s:t.s,u:t.u,h:Math.max(q(i.ground,t),t.h-R)}}function S(e,t){let r=J(t,n);return e.preset.navMode===`walk`&&U(n,r)?(e.avoidedWindowStrips+=1,W(r,n)):r}function C(e){if(e.preset.cruiseAglM<=0)return 0;let t=N(e.personaId);return Math.max(8,e.preset.cruiseAglM+t.altitudeOffsetM)}function w(t,a,o){let c=x(t),l=n.circumferenceM,u=t.preset.navMode===`walk`,d=N(t.personaId),p=d.waypointHopScale;if(a===`follow`){let e=Math.max(0,y.indexOf(t)),n=t.preset.cruiseAglM>0?28+e*14:12+e*5,r=Math.PI*2/3*e+.4;return{targetPos:S(t,{ts0:o.ts0,s:o.s+Math.cos(r)*n,u:o.u+Math.sin(r)*n,h:o.h}),label:`Explorer flank`}}if(a===`orbit_horizon`){t.orbitAngleRad=s(t.orbitAngleRad+Math.PI/3);let e=t.preset.navMode===`ship`?380:t.preset.navMode===`flycycle`?210:85,n=Math.round(e*p);return{targetPos:S(t,{ts0:o.ts0,s:o.s+Math.cos(t.orbitAngleRad)*n,u:o.u+Math.sin(t.orbitAngleRad)*n,h:o.h}),label:`Horizon orbit ${Math.round((t.orbitAngleRad*_e%360+360)%360)}°`}}if(a===`high_peak`){let e=f(t.world,`overlook`,{ground:i.ground,radiusM:Math.round((u?2500:8e3)*p),maxItems:4}).filter(e=>!u||!U(n,e.pos)),r=e[t.wanderIndex%Math.max(1,e.length)];if(r&&xe(c,r.pos,l)>20)return{targetPos:S(t,r.pos),label:r.summary||`High overlook`};let a=Math.round((u?140:420)*p),o=S(t,c),s=-1/0;for(let e=0;e<12;e++){let r=e/12*Math.PI*2+t.wanderIndex*.37,l=J({ts0:c.ts0,s:c.s+Math.cos(r)*a,u:c.u+Math.sin(r)*a,h:c.h},n);if(u&&U(n,l))continue;let d=q(i.ground,l);d>s&&(s=d,o={...l,h:d})}return{targetPos:S(t,o),label:`Ridge crest (${Math.round(Number.isFinite(s)?s:c.h)} m)`}}if(d.id===`oneill_strip_patrol`){let e=H(n,c),i=Math.round((u?180:420)*p),a=t.wanderIndex%2==0?1:-1;if(e.stripCount>=2&&l>0){let o=Math.max(1,Math.floor(e.stripCount/2)),s=e.stripStatus===`land`?e.stripIndex:(e.stripIndex+1)%e.stripCount,u=l/e.stripCount,d=r((s+.5)*u,l),f=Math.floor(d/64);return{targetPos:S(t,{ts0:f,s:d-f*64,u:K(c.u+a*i,n),h:c.h}),label:`Land Strip ${Math.min(o,Math.floor(s/2)+1)}/${o} patrol`}}let o=Math.round((u?180:420)*p);return{targetPos:S(t,{ts0:c.ts0,s:c.s+o,u:K(c.u+a*Math.round(o*.3),n),h:c.h}),label:`Rim corridor patrol`}}if(d.id===`coastal_scout`){let e=Math.round((u?140:320)*p),r=null,a=1/0,o=0;for(let s=0;s<12;s++){let l=s/12*Math.PI*2+t.wanderIndex*.53,d=J({ts0:c.ts0,s:c.s+Math.cos(l)*e,u:c.u+Math.sin(l)*e,h:c.h},n);if(u&&U(n,d))continue;let f=q(i.ground,d);if(f>=-2&&f<=24){let e=Math.abs(f-4);e<a&&(a=e,r={...d,h:f},o=f)}}if(r&&xe(c,r,l)>20)return{targetPos:S(t,r),label:`Coastal shelf (${Math.round(o)} m)`}}if(a===`scenic_circuit`){t.circuitStops.length===0&&(t.circuitStops=de(n,c,n.generator),t.circuitIndex=0);let e=t.circuitStops[t.circuitIndex%t.circuitStops.length];if(e)return{targetPos:S(t,e.pos),label:e.label}}for(let e of[`ruin`,`waterfall`,`overlook`,`transit`]){let r=f(t.world,e,{ground:i.ground,radiusM:Math.round((u?2500:8e3)*p),maxItems:4}).filter(e=>!u||!U(n,e.pos)),a=r[t.wanderIndex%Math.max(1,r.length)];if(a&&xe(c,a.pos,l)>20)return{targetPos:S(t,a.pos),label:a.summary||`Landmark (${a.subkind})`}}try{let r=_(i.ctx,c,Math.round(4e3*p)).filter(e=>!u||!U(n,e.pos)),a=r[t.wanderIndex%Math.max(1,r.length)];if(a){let n=S(t,{ts0:c.ts0,s:c.s+e(c,a.pos,l),u:a.pos.u,h:a.pos.h});if(xe(c,n,l)>20)return{targetPos:n,label:`${a.kind} landmark`}}}catch{}let m=(t.wanderIndex*73+25)%360*(Math.PI/180),h=Math.round((u?140:340)*p);return{targetPos:S(t,{ts0:c.ts0,s:c.s+Math.cos(m)*h,u:c.u+Math.sin(m)*h,h:c.h}),label:`Sector survey ${Math.round(m*_e%360)}°`}}function T(t,r,i){let a=w(t,t.goal,r),o=N(t.personaId);t.targetLabel=a.label,t.autopilot=u(t.world,{target:{kind:`pos`,pos:a.targetPos},mode:t.preset.navMode,run:!0,maxDurationS:o.waypointCadenceS});let s=x(t),c=e(s,a.targetPos,n.circumferenceM),l=a.targetPos.u-s.u;t.distanceToGoalM=Math.round(Math.hypot(c,l)*10)/10,t.bearingDeg=Math.round((Math.atan2(l,c)*_e%360+360)%360*10)/10,t.status=`moving`,i&&Ce(t,i)}function E(e){try{e.surroundings=p(e.world,{ground:i.ground,radiusM:e.preset.navMode===`walk`?1200:3e3,maxItems:8})}catch{e.surroundings=null}try{e.grid=m(e.world,{size:17,stepM:e.preset.gridStepM,ground:i.ground,ctx:i.ctx})}catch{e.grid=null}}function D(e,t,r){if(e.paused)return`Holding Position`;if(e.skirtedWindowS>0)return`Skirting Window Strip`;if(r===`window`&&e.preset.cruiseAglM>0)return`Gliding Across Cavity`;if(e.autopilot.recoveryPhase!==`none`)return`Negotiating Steep Terrain`;if(e.goal===`follow`)return`Following Explorer`;if(e.goal===`scenic_circuit`){let t=Math.max(1,e.circuitStops.length);return`Scenic Circuit · Stop ${e.circuitIndex%t+1}/${t}`}return e.goal===`orbit_horizon`?n.ends===`caps`?`Gliding Across Cavity`:`Orbiting Horizon`:e.personaId===`coastal_scout`?`Coastal Scout · Shoreline Sweep`:e.personaId===`oneill_strip_patrol`?n.ends===`caps`?`O'Neill Strip Patrol · Land Corridor`:`Strip Patrol · Rim Corridor`:e.personaId===`high_soarer`?`High Soarer · Thermal Vista`:e.goal===`high_peak`||t.h>250?`Climbing Alpine Ridge`:t.h<=25?`Surveying Coastline`:`Surveying Terrain`}function O(e){let t=x(e),r=H(n,t),i=G(n,t.h),a=n.ends===`caps`,o=D(e,t,r.stripStatus),s=N(e.personaId),c=ie(n.generator??`ring-v1`),l=oe(e.grid,t.h);return{id:e.id,presetId:e.preset.id,personaId:s.id,personaLabel:s.label,name:e.preset.name,form:e.preset.form,goal:e.goal,paused:e.paused,pos:t,yawRad:e.world.view.yaw,pitchRad:e.pitchRad,velS:Math.round(e.velS*100)/100,velU:Math.round(e.velU*100)/100,velH:Math.round(e.velH*100)/100,bearingDeg:e.bearingDeg,distanceToGoalM:e.distanceToGoalM,status:e.status,recoveryPhase:e.autopilot.recoveryPhase,targetLabel:e.targetLabel,intent:o,generatorId:c.id,generatorLabel:c.label,biomeLabel:l,effectiveGravityG:i,stripStatus:r.stripStatus,stripIndex:r.stripIndex,stripCount:r.stripCount,avoidedWindowStrips:e.avoidedWindowStrips,isCylinder:a,circuit:e.goal===`scenic_circuit`&&e.circuitStops.length>0?{stopIndex:e.circuitIndex%e.circuitStops.length,totalStops:e.circuitStops.length,stopLabel:e.circuitStops[e.circuitIndex%e.circuitStops.length]?.label??e.targetLabel,bearingDeg:e.bearingDeg,distanceM:e.distanceToGoalM,stops:e.circuitStops.map(e=>({...e,pos:{...e.pos}}))}:null,reasoning:e.reasoning.map(e=>({...e})),grid:e.grid,surroundings:e.surroundings,worldSignals:{...v}}}return{get spec(){return n},get selectedId(){return h},get count(){return y.length},setRing(e,t){n=e,i=be(e),o=J(t,n),y.length=0,h=null,v=b()},spawn(e,t,r=ne){if(y.length>=3)return null;let a=Se(e),s=N(r),d=J(t??o,n);o=d;let f=y.length,p=f*1.9+.35,m=a.cruiseAglM>0?32+f*12:16+f*7,_=J({ts0:d.ts0,s:d.s+Math.cos(p)*m,u:d.u+Math.sin(p)*m,h:d.h},n),v=a.navMode===`walk`&&U(n,_),b=v?W(_,n):_,x=q(i.ground,b),S=a.cruiseAglM>0?Math.max(8,a.cruiseAglM+s.altitudeOffsetM):0,C=S>0?ve(Math.max(0,x)+S+R,n):x+R,w=c(a.navMode===`walk`?[]:[`fly`]),D={...b,h:C};l(w,n,D,[p,0]);let k=`agent:${a.id}-${g++}`,A=s.id===`scenic_surveyor`?a.defaultGoal:s.defaultGoal,j={id:k,preset:a,world:w,personaId:s.id,goal:A,paused:!1,autopilot:u(w,{target:{kind:`pos`,pos:D},mode:a.navMode}),status:`moving`,targetLabel:me[A],bearingDeg:0,distanceToGoalM:0,pitchRad:0,velS:0,velU:0,velH:0,simTimeS:0,orbitAngleRad:p,wanderIndex:f,senseCooldownS:0,skirtedWindowS:0,avoidedWindowStrips:+!!v,lastRecoveryPhase:`none`,circuitStops:[],circuitIndex:0,reasoning:[],grid:null,surroundings:null};return y.push(j),T(j,d,`Deployed ${a.name} (${s.label}) → ${me[j.goal]}`),E(j),h===null&&(h=k),O(j)},dismiss(e){let t=y.findIndex(t=>t.id===e);return t<0?!1:(y.splice(t,1),h===e&&(h=y[0]?.id??null),!0)},dismissAll(){y.length=0,h=null,v=b()},select(e){if(e===null){h=null;return}let t=y.find(t=>t.id===e);t&&(h=e,E(t))},setGoal(e,t,r){let i=y.find(t=>t.id===e);if(!i)return!1;let a=r?J(r,n):o;return o=a,i.goal=t,t===`scenic_circuit`&&(i.circuitStops=de(n,x(i),n.generator),i.circuitIndex=0),i.wanderIndex++,T(i,a,`Goal switched → ${me[t]}`),E(i),!0},startScenicCircuit(e,t){let r=t?J(t,n):o;o=r;let i=(e?y.find(t=>t.id===e):void 0)??(h?y.find(e=>e.id===h):void 0)??y[0];if(!i){let e=this.spawn(`surveyor`,r,ne);if(!e)return null;i=y.find(t=>t.id===e.id)}return i?(h=i.id,i.paused=!1,i.goal=`scenic_circuit`,i.circuitStops=de(n,r,n.generator),i.circuitIndex=0,i.wanderIndex++,T(i,r,`Scenic Circuit started (${i.circuitStops.length} stops) → ${i.circuitStops[0]?.label??`Stop 1/4`}`),E(i),O(i)):null},setPersona(e,t,r){let i=y.find(t=>t.id===e);if(!i)return!1;let a=N(t),s=r?J(r,n):o;return o=s,i.personaId=a.id,i.goal!==`follow`&&(i.goal=a.defaultGoal),i.wanderIndex++,T(i,s,L(a.id,n.generator,`switched`,i.targetLabel)),E(i),!0},setPaused(e,t){let n=y.find(t=>t.id===e);return n?(n.paused===t||(n.paused=t,t?(n.velS=0,n.velU=0,n.velH=0,Ce(n,`Paused — holding position & perception lock`)):Ce(n,`Resumed → ${n.targetLabel}`)),!0):!1},step(e,t){if(!Number.isFinite(e)||e<=0)return;let r=Math.max(.001,Math.min(.25,e));t&&(o=J(t,n));for(let e of y){if(e.paused)continue;e.simTimeS+=r,e.skirtedWindowS=Math.max(0,e.skirtedWindowS-r),e.world.tick+=1,e.world.clock.timeS=e.simTimeS,e.goal===`follow`&&xe(e.autopilot.targetPos,o,n.circumferenceM)>B+(e.preset.cruiseAglM>0?32:16)&&T(e,o);let t=d(e.world,e.autopilot,r,i.ground,null);if(e.status=t.status,e.bearingDeg=t.bearingDeg,e.distanceToGoalM=t.distanceRemainingM,e.autopilot.recoveryPhase!==e.lastRecoveryPhase&&(e.autopilot.recoveryPhase!==`none`&&Ce(e,`Obstacle recovery (${e.autopilot.recoveryPhase}) — slope ${Math.round(t.stuckHint.slopeDegAhead)}°`),e.lastRecoveryPhase=e.autopilot.recoveryPhase),t.status===`moving`){let s=t.lookYawRad;e.world.view.yaw=s;let c=t.input.moveY,l=t.input.moveX,u=Math.cos(s)*c-Math.sin(s)*l,d=Math.sin(s)*c+Math.cos(s)*l,f=Math.hypot(u,d),p=(t.input.buttons&a.run)===0?.85:1.12,m=N(e.personaId),h=e.preset.cruiseSpeedMps*m.speedScale*p,g=f>1e-4?u/f*h*Math.min(1,f):0,_=f>1e-4?d/f*h*Math.min(1,f):0,v=e.world.view.pos,y=J({ts0:v.ts0,s:v.s+g*r,u:v.u+_*r,h:v.h},n);e.preset.navMode===`walk`&&U(n,y)&&(y=W(y,n),e.avoidedWindowStrips+=1,e.skirtedWindowS=2,e.wanderIndex++,Ce(e,L(e.personaId,n.generator,`skirted`,e.targetLabel)),T(e,o));let b=q(i.ground,y),x=C(e),S=x>0?ve(Math.max(0,b)+x+R,n):b+R,w=Math.min(1,r*(x>0?2.5:8)),E=v.h+(S-v.h)*w,D=x>0?ve(E,n):E,O=(D-v.h)/r;e.world.view.prev={...v},e.world.view.pos={...y,h:D},e.velS=g,e.velU=_,e.velH=O,e.pitchRad=Math.max(-.45,Math.min(.45,Math.atan2(O,Math.max(2,h))))}else{e.velS=0,e.velU=0,e.velH=0,e.pitchRad=0,e.wanderIndex++,e.goal===`scenic_circuit`&&e.circuitStops.length>0&&(e.circuitIndex=(e.circuitIndex+1)%e.circuitStops.length);let r=e.targetLabel,i=t.status===`arrived`?L(e.personaId,n.generator,`arrived`,r):t.status===`stuck`?`Steep terrain at ${r} → re-routing`:`Leg timed out near ${r} → selecting fresh target`;T(e,o,i)}e.senseCooldownS-=r,e.senseCooldownS<=0&&(e.id===h||e.grid===null)&&(e.senseCooldownS=z,E(e))}},observeWorldSignal(e){v={shelter:e.kind===`shelter`?e:v.shelter,fauna:e.kind===`fauna`?e:v.fauna,transit:e.kind===`transit`?e:v.transit,lastEventKind:e.kind,receivedCount:v.receivedCount+1};let t=(h?y.find(e=>e.id===h):void 0)??y[0];t&&Ce(t,M(e,ie(n.generator??`ring-v1`).label))},worldSignals(){return{...v}},snapshots(){return y.map(O)},selectedSnapshot(){let e=(h?y.find(e=>e.id===h):void 0)??y[0];return e?O(e):null},toAvatarsBridgeDetail(e,t){let n=!!t?.clear;return{ringKey:e,hideAgents:!!t?.hideAgents,clear:n,avatars:n?[]:y.map(e=>({id:e.id,actorKind:`agent`,form:e.preset.form,pos:x(e),yawRad:e.world.view.yaw,pitchRad:e.pitchRad,velS:e.velS,velU:e.velU,velH:e.velH}))}}}}var Y={W:[32,96,168],S:[194,168,118],G:[66,134,84],R:[122,126,136],I:[204,224,240],F:[188,146,88],B:[42,34,52]},Te=128;function Ee(e){return Number.isFinite(e)?Math.max(0,Math.min(255,Math.round(e))):0}function De(e,t,n){let r=Object.hasOwn(Y,e)?Y[e]:[92,102,118],i=Math.max(-36,Math.min(36,(Number.isFinite(t)?t:0)/250*32)),a=n?1:.72;return`rgb(${Ee((r[0]+i)*a)},${Ee((r[1]+i)*a)},${Ee((r[2]+i)*a)})`}function Oe(e,t,n,r){if(!e||typeof e!=`object`)return 0;let i=Number.isFinite(t)?Math.max(1,Math.floor(t)):1,a=Number.isFinite(n)?Math.max(1,Math.floor(n)):1;if(e.clearRect(0,0,i,a),e.fillStyle=`#0b1220`,e.fillRect(0,0,i,a),!r||typeof r!=`object`||typeof r.size!=`number`||!Number.isFinite(r.size)||r.size<1)return 0;let o=Math.min(Te,Math.floor(r.size)),s=i/o,c=a/o,l=typeof r.surface==`string`||Array.isArray(r.surface)?r.surface:``,u=Array.isArray(r.elevDeltaDm)?r.elevDeltaDm:[],d=typeof r.walkable==`string`||Array.isArray(r.walkable)?r.walkable:``,f=0;for(let t=0;t<o;t++)for(let n=0;n<o;n++){let r=t*o+n,i=l[r]??`?`,a=u[r]??0,p=(d[r]??`1`)===`1`;e.fillStyle=De(i,a,p);let m=n*s,h=t*c;e.fillRect(m,h,Math.ceil(s),Math.ceil(c)),!p&&i!==`W`&&(e.strokeStyle=`rgba(12, 16, 26, 0.55)`,e.lineWidth=1,e.beginPath(),e.moveTo(m+1,h+c-1),e.lineTo(m+s-1,h+1),e.stroke()),f++}let p=Array.isArray(r.overlays)?r.overlays:[];for(let t of p){if(!t||typeof t!=`object`||!Number.isFinite(t.row)||!Number.isFinite(t.col)||t.row<0||t.row>=o||t.col<0||t.col>=o)continue;let n=(t.col+.5)*s,r=(t.row+.5)*c;e.fillStyle=t.kind===`landmark`?`#ffd166`:t.kind===`explorer`?`#5ef2ff`:`#d29bff`,e.beginPath(),e.arc(n,r,Math.max(2.2,Math.min(s,c)*.34),0,Math.PI*2),e.fill()}let m=i*.5,h=a*.5,g=Math.max(4,Math.min(s,c)*.58);return e.fillStyle=`#5ef2ff`,e.strokeStyle=`#07111e`,e.lineWidth=1.4,e.beginPath(),e.moveTo(m,h-g),e.lineTo(m+g*.78,h+g*.72),e.lineTo(m,h+g*.28),e.lineTo(m-g*.78,h+g*.72),e.closePath(),e.fill(),e.stroke(),f}var ke=`arcward:explorer-avatars`,Ae=`arcward:agent-explorer-status`,je=`aw-agent-explorer-styles`,Me=[`landmark`,`follow`,`high_peak`,`orbit_horizon`,`scenic_circuit`],Ne=new Set([`KeyW`,`KeyA`,`KeyS`,`KeyD`,`ArrowUp`,`ArrowDown`,`ArrowLeft`,`ArrowRight`,`Space`]);function Pe(e){try{return!!e?.matchMedia?.(`(prefers-reduced-motion: reduce)`)?.matches}catch{return!1}}var Fe=new WeakMap;function Ie(e){return typeof e==`string`?e===`/w`||e.startsWith(`/w/`):!1}function X(e){if(e)try{e()}catch{}}function Le(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null}catch{return!1}}function Re(e){if(!e)return!1;try{if(t(e))return!0}catch{}if(typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`[aria-modal="true"]:not([hidden])`)!==null}catch{return!1}}function ze(e){if(!e||typeof e.getAttribute!=`function`)return!1;try{let t=e.getAttribute(`role`)?.toLowerCase();return t===`textbox`||t===`searchbox`||t===`combobox`}catch{return!1}}function Be(e,t){if(i(e.target)||ze(e.target))return!0;try{if(typeof e.composedPath==`function`){let t=e.composedPath();if(Array.isArray(t))for(let e=0;e<t.length;e++){let n=t[e];if(n&&(i(n)||ze(n)))return!0}}}catch{}try{let e=t?.activeElement;if(e&&(i(e)||ze(e)))return!0}catch{}return!1}function Ve(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyG`||Be(e,t)||t&&(Re(t)||Le(t)))}function He(e){try{return o(e)}catch{return`ring-unknown`}}function Z(e){try{let t=e?.readLiveView?.();if(t?.pos&&typeof t.pos==`object`&&!Array.isArray(t.pos))return t.pos}catch{}try{let t=e?.readCurrentView?.();if(t?.pos&&typeof t.pos==`object`&&!Array.isArray(t.pos))return t.pos}catch{}return{ts0:0,s:0,u:0,h:1.65}}var Ue=`
.aw-ae-root {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 24;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6fc;
  pointer-events: none;
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-ae-root {
  bottom: 64px;
}
:where(body:has(.aw-toast.aw-show)) .aw-ae-root {
  bottom: 108px;
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-ae-root {
  bottom: 112px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-ae-root {
  bottom: 116px;
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-ae-root {
  bottom: 152px;
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-ae-root {
  bottom: 160px;
}
:where(body:has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-ae-root {
  bottom: 196px;
}
html.aw-clean .aw-ae-root,
body.aw-clean .aw-ae-root,
body:has(.aw-ui.aw-clean) .aw-ae-root,
.aw-ui.aw-clean .aw-ae-root,
.aw-clean .aw-ae-root {
  display: none;
}
.aw-ae-pill,
.aw-ae-drawer {
  pointer-events: auto;
  background: rgba(11, 18, 32, 0.92);
  border: 1px solid rgba(110, 178, 255, 0.38);
  border-radius: 10px;
  color: #f0f6fc;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
}
.aw-ae-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.aw-ae-pill:hover,
.aw-ae-btn:hover {
  background: rgba(24, 38, 66, 0.96);
  border-color: rgba(126, 200, 255, 0.72);
}
.aw-ae-pill:focus-visible,
.aw-ae-btn:focus-visible,
.aw-ae-chip:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-ae-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5ef2ff;
  flex: none;
}
.aw-ae-drawer {
  box-sizing: border-box;
  width: min(328px, calc(100vw - 28px));
  width: min(328px, calc(100dvw - 28px));
  max-height: min(560px, calc(100vh - 82px));
  max-height: min(560px, calc(100dvh - 82px));
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12px;
  line-height: 1.4;
}
.aw-ae-drawer[hidden] {
  display: none;
}
.aw-ae-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-ae-title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #f4f8ff;
}
.aw-ae-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-ae-btn,
.aw-ae-chip {
  min-height: 30px;
  padding: 4px 9px;
  border-radius: 7px;
  border: 1px solid rgba(140, 185, 240, 0.35);
  background: rgba(18, 30, 52, 0.92);
  color: #eef5ff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.aw-ae-chip[aria-pressed="true"],
.aw-ae-btn[aria-pressed="true"] {
  background: rgba(34, 88, 134, 0.95);
  border-color: #7ee7ff;
  color: #ffffff;
}
.aw-ae-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.aw-ae-lens-wrap {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  background: rgba(7, 12, 22, 0.78);
  border: 1px solid rgba(120, 165, 220, 0.24);
  border-radius: 8px;
  padding: 8px;
}
.aw-ae-canvas {
  width: 119px;
  height: 119px;
  flex: none;
  border-radius: 6px;
  border: 1px solid rgba(126, 200, 255, 0.35);
  image-rendering: pixelated;
  background: #0b1220;
}
.aw-ae-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}
.aw-ae-stat {
  color: #d0e2f8;
  font-variant-numeric: tabular-nums;
}
.aw-ae-intent {
  color: #a7e4ff;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.aw-ae-badge {
  display: inline-block;
  align-self: flex-start;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(42, 74, 112, 0.85);
  color: #e6f4ff;
  font-size: 11px;
  font-weight: 600;
}
.aw-ae-log {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-ae-log li {
  background: rgba(15, 24, 42, 0.85);
  border-left: 2px solid #5ef2ff;
  padding: 4px 7px;
  border-radius: 0 5px 5px 0;
  color: #ddeaf8;
  font-size: 11px;
}
.aw-ae-note {
  margin: 0;
  color: #bfd3ec;
  font-size: 11px;
}
.aw-ae-section-label {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #b7d3f5;
}
.aw-ae-persona-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.aw-ae-perception {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  background: rgba(7, 12, 22, 0.88);
  border: 1px solid rgba(120, 165, 220, 0.28);
  border-radius: 8px;
  padding: 8px;
}
.aw-ae-perception-head {
  grid-column: 1 / -1;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #b7d3f5;
}
.aw-ae-metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.aw-ae-metric-full {
  grid-column: 1 / -1;
}
.aw-ae-metric-k {
  font-size: 10px;
  font-weight: 600;
  color: #a9c6e8;
}
.aw-ae-metric-v {
  font-size: 11px;
  font-weight: 600;
  color: #f0f6fc;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.aw-ae-mcp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.aw-ae-copy-btn {
  min-height: 30px;
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid #7dd3fc;
  background: #075985;
  color: #f8fafc;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.aw-ae-copy-btn:hover {
  background: #035388;
  border-color: #7dd3fc;
}
.aw-ae-copy-btn:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 2px;
}
.aw-ae-circuit-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid rgba(126, 200, 255, 0.32);
  background: rgba(11, 24, 42, 0.88);
}
.aw-ae-circuit-bar[hidden] {
  display: none;
}
.aw-ae-circuit-status {
  font-size: 11px;
  font-weight: 600;
  color: #bae6fd;
  font-variant-numeric: tabular-nums;
}
.aw-ae-copy-status {
  font-size: 11px;
  color: #bae6fd;
  min-height: 15px;
}
@media (prefers-reduced-motion: reduce) {
  .aw-ae-pill,
  .aw-ae-btn,
  .aw-ae-chip,
  .aw-ae-copy-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-ae-drawer,
  .aw-ae-perception,
  .aw-ae-lens-wrap,
  .aw-ae-badge,
  .aw-ae-log li,
  .aw-ae-circuit-bar {
    forced-color-adjust: auto;
    border: 1px solid CanvasText;
    background: Canvas;
    color: CanvasText;
  }
  .aw-ae-pill,
  .aw-ae-pill:hover,
  .aw-ae-btn,
  .aw-ae-btn:hover,
  .aw-ae-chip,
  .aw-ae-chip:hover,
  .aw-ae-copy-btn,
  .aw-ae-copy-btn:hover {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
  .aw-ae-btn:disabled,
  .aw-ae-btn:disabled:hover,
  .aw-ae-chip:disabled,
  .aw-ae-chip:disabled:hover,
  .aw-ae-copy-btn:disabled,
  .aw-ae-copy-btn:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ae-chip[aria-pressed="true"],
  .aw-ae-chip[aria-pressed="true"]:hover,
  .aw-ae-chip[aria-pressed="true"]:focus-visible,
  .aw-ae-btn[aria-pressed="true"],
  .aw-ae-btn[aria-pressed="true"]:hover,
  .aw-ae-btn[aria-pressed="true"]:focus-visible {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ae-metric-k,
  .aw-ae-metric-v,
  .aw-ae-stat,
  .aw-ae-intent,
  .aw-ae-note,
  .aw-ae-circuit-status,
  .aw-ae-copy-status {
    color: inherit;
  }
  .aw-ae-pill:focus-visible,
  .aw-ae-btn:focus-visible,
  .aw-ae-chip:focus-visible,
  .aw-ae-copy-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function We(e){let t=Fe.get(e)??0;if(Fe.set(e,t+1),e.getElementById(je))return;let n=e.createElement(`style`);n.id=je,n.textContent=Ue,(e.head??e.documentElement??e.body)?.appendChild(n)}function Ge(e){let t=(Fe.get(e)??0)-1;t<=0?(Fe.delete(e),e.getElementById(je)?.remove()):Fe.set(e,t)}function Q(e,t,n){let r=e.createElement(`button`);return r.type=`button`,r.className=n,r.textContent=t,r}var Ke=36e5;function qe(t,r={}){let i=r&&typeof r==`object`&&!Array.isArray(r)?r:{},a=i.doc??(typeof document<`u`?document:void 0),o=i.win??(typeof window<`u`?window:void 0),s=i.tickMs,c=typeof s==`number`&&Number.isFinite(s)?Math.max(40,Math.min(Ke,Math.floor(s))):100,l=i.autoStartLoop??!0,u=typeof i.pathname==`string`?i.pathname:typeof o?.location?.pathname==`string`?o.location.pathname:`/r/`,d=Ie(u),f=t?.spec,p=f?He(f):`ring-unknown`,m=!!i.initialOpen,h=ne,g=null,_=null,v=null,x=null,S=b(),C=new WeakSet,w=!1,T=i.engine??(f?we({spec:f,originPos:Z(t)}):null);function E(e=!1){if(!a||typeof a.dispatchEvent!=`function`||typeof CustomEvent!=`function`)return;let t=T?T.toAvatarsBridgeDetail(p,{hideAgents:!1,clear:e}):{ringKey:p,hideAgents:!1,clear:!0,avatars:[]};X(()=>a.dispatchEvent(new CustomEvent(ke,{detail:t})))}function D(){a&&typeof a.dispatchEvent==`function`&&typeof CustomEvent==`function`&&a.dispatchEvent(new CustomEvent(Ae,{detail:{open:m,count:T?.count??0,selectedId:T?.selectedId??null,activePersonaId:h,rideAlongId:g,sharedWorld:d}}))}function O(r,i=!1){if(d||!t.sim)return!1;let a=r.form===`ship`?28:r.form===`flycycle`?14:6,s=r.form===`explorer`?2.2:5,c=f?ve(r.pos.h+s,f):r.pos.h+s,l={ts0:r.pos.ts0,s:r.pos.s-Math.cos(r.yawRad)*a,u:r.pos.u-Math.sin(r.yawRad)*a,h:c},u=f?n(l,f.circumferenceM):l,p=u;if(i&&_&&f&&!Pe(o)){let t=e(_,u,f.circumferenceM),r=u.u-_.u,i=u.h-_.h;if(Math.hypot(t,r,i)<=400){let e=.45;p=n({ts0:_.ts0,s:_.s+t*e,u:_.u+r*e,h:_.h+i*e},f.circumferenceM)}}_=p;let m=r.form===`explorer`?-.14:-.18;return t.sim.send({v:1,type:`teleport`,pos:p,look:[r.yawRad,m]}),!0}let k=null,A=null,j=null,M=null,P=null,F=null,I=null,ae=null,oe=null,L=null,le=null,ue=null,de=null,R=null,he=null,ge=null,_e=null,z=null,B=null,V=null,H=null,U=null,W=null,G=null,ye=null,be=null,K=null,q=null,J=null,xe=new Map,Se=new Map,Ce=new Map;function Y(){if(!a||!k||!A||!j||!M)return;let e=T?.snapshots()??[],n=T?.selectedSnapshot()??null;j.textContent=e.length>0?`AI Companions (${e.length}/3) · Alt+Shift+G`:`AI Companions · Alt+Shift+G`,A.setAttribute(`aria-expanded`,m?`true`:`false`),M.hidden=!m;let r=e.length>=3||!T;for(let e of xe.values())e.disabled=r;if(P){for(;P.firstChild;)P.firstChild.remove();if(e.length===0){let e=a.createElement(`span`);e.className=`aw-ae-note`,e.textContent=`No active companions. Deploy Scout, Surveyor, or Glider above.`,P.appendChild(e)}else for(let t of e){let e=Q(a,`${t.name}${t.paused?` (Paused)`:``}`,`aw-ae-chip`);e.setAttribute(`aria-pressed`,n?.id===t.id?`true`:`false`),e.addEventListener(`click`,()=>{$.select(t.id)}),P.appendChild(e)}}let i=n?.personaId??h;for(let[e,t]of Se)t.setAttribute(`aria-pressed`,i===e?`true`:`false`);for(let[e,t]of Ce)t.disabled=!n,t.setAttribute(`aria-pressed`,n?.goal===e?`true`:`false`);if(z&&(z.disabled=!T,z.setAttribute(`aria-pressed`,n?.goal===`scenic_circuit`?`true`:`false`)),B&&V){let e=n?.circuit??null;B.hidden=!e,e?V.textContent=`Stop ${e.stopIndex+1}/${e.totalStops} · ${e.stopLabel} · Brg ${Math.round(e.bearingDeg)}° · ${Math.round(e.distanceM)} m`:V.textContent=``}if(ye&&(ye.disabled=!n,ye.textContent=n?.paused?`Resume`:`Pause`),be&&(be.disabled=!n),K&&(K.disabled=!n||d||!t.sim,K.title=d?`Solo /r/ worlds only (AG3)`:`Jump camera near companion`),q){let e=!!(n&&g===n.id);q.disabled=!n||d||!t.sim,q.setAttribute(`aria-pressed`,e?`true`:`false`),q.textContent=e?`Stop Follow`:`Follow Agent`,q.title=d?`Solo /r/ worlds only (AG3)`:`Spectate companion live (press movement keys or Esc to release)`}if(J&&(J.hidden=!d),ae&&oe&&le){if(!n)ae.textContent=`Perception Lens (17×17)`,oe.textContent=`Deploy an AI companion to inspect its live spatial grid.`,L&&(L.textContent=`Intent: Standby`),le.textContent=`Idle`;else{let e=n.isCylinder?n.stripStatus===`window`?`Cavity Window`:n.stripStatus===`land`?`Land Strip`:`O'Neill Rim`:`Open Ring`;ae.textContent=`${n.name} · ${n.targetLabel}`,oe.textContent=`Brg ${Math.round(n.bearingDeg)}° · ${Math.round(n.distanceToGoalM)} m · h ${Math.round(n.pos.h)} m`,L&&(L.textContent=`${n.intent} · ${n.effectiveGravityG.toFixed(2)} g (${e})`),le.textContent=n.paused?`Paused`:n.recoveryPhase===`none`?`Status: ${n.status}`:`Recovery: ${n.recoveryPhase}`}}if(ue&&de&&R&&he&&ge){if(n)ue.textContent=`${n.generatorLabel} · ${n.biomeLabel}`,de.textContent=n.isCylinder?`${Math.round(n.pos.h)} m · ${n.effectiveGravityG.toFixed(2)} g`:`${Math.round(n.pos.h)} m AGL`,R.textContent=se(n.isCylinder,n.stripStatus,n.stripIndex,n.stripCount,n.avoidedWindowStrips),he.textContent=`${Math.round(n.distanceToGoalM)} m · Brg ${Math.round(n.bearingDeg)}°`,ge.textContent=`${n.intent} (${n.personaLabel})`;else{let e=ie(f?.generator),t=N(h);ue.textContent=`${e.label} · Standby`,de.textContent=t.preferredAltitudeBand,R.textContent=f?.ends===`caps`?`O'Neill Cylinder · 0 avoids`:`Open Ring · continuous`,he.textContent=`No active waypoint`,ge.textContent=`Standby (${t.label})`}}if(_e){let e=T?.worldSignals()??S;_e.textContent=te(e)}if(I)try{let e=I.getContext(`2d`);e&&Oe(e,I.width,I.height,n?.grid??null)}catch{}if(G){for(;G.firstChild;)G.firstChild.remove();let e=n?.reasoning??[];if(e.length===0){let e=a.createElement(`li`);e.textContent=`Awaiting companion perception tick…`,G.appendChild(e)}else for(let t of e){let e=a.createElement(`li`);e.textContent=`t+${t.simTimeS.toFixed(1)}s · ${t.text}`,G.appendChild(e)}}}if(a?.body){We(a),k=a.createElement(`div`),k.className=`aw-ae-root`,k.dataset.panel=`agent-explorer`,M=a.createElement(`section`),M.className=`aw-ae-drawer`,M.setAttribute(`role`,`region`),M.setAttribute(`aria-label`,`AI Explorer Companions & Perception Lens`),M.hidden=!m;let e=a.createElement(`div`);e.className=`aw-ae-header`;let t=a.createElement(`h2`);t.className=`aw-ae-title`,t.textContent=`AI Explorer Companions`;let n=Q(a,`Close`,`aw-ae-btn`);n.setAttribute(`aria-label`,`Close AI Explorer Companions`),n.addEventListener(`click`,()=>{$.setOpen(!1)}),e.append(t,n);let r=a.createElement(`div`);r.className=`aw-ae-row`;for(let e of pe){let t=Q(a,`+ ${e.name}`,`aw-ae-btn`);t.title=e.role,t.addEventListener(`click`,()=>{$.spawn(e.id)}),xe.set(e.id,t),r.appendChild(t)}z=Q(a,`Scenic Circuit (4 Stops)`,`aw-ae-chip`),z.dataset.action=`scenic-circuit`,z.title=`Launch a deterministic 4-stop wrap-safe scenic tour (stays on solid Land Strips on O'Neill Option B)`,z.setAttribute(`aria-pressed`,`false`),z.addEventListener(`click`,()=>{$.startScenicCircuit()}),r.appendChild(z),B=a.createElement(`div`),B.className=`aw-ae-circuit-bar`,B.dataset.aeCircuit=`bar`,B.hidden=!0,V=a.createElement(`span`),V.className=`aw-ae-circuit-status`,V.dataset.aeCircuitStatus=``,V.setAttribute(`role`,`status`),V.setAttribute(`aria-live`,`polite`),B.appendChild(V),P=a.createElement(`div`),P.className=`aw-ae-row`;let i=a.createElement(`div`);i.className=`aw-ae-persona-block`;let o=a.createElement(`p`);o.className=`aw-ae-section-label`,o.textContent=`Mission Persona`;let s=a.createElement(`div`);s.className=`aw-ae-row`,s.setAttribute(`role`,`group`),s.setAttribute(`aria-label`,`Exploration Mission Persona`);for(let e of re){let t=Q(a,e.label,`aw-ae-chip`);t.dataset.persona=e.id,t.title=`${e.summary} (${e.preferredAltitudeBand})`,t.setAttribute(`aria-pressed`,e.id===h?`true`:`false`),t.addEventListener(`click`,()=>{let t=T?.selectedSnapshot();$.setPersona(t?.id??null,e.id)}),Se.set(e.id,t),s.appendChild(t)}i.append(o,s),F=a.createElement(`div`),F.className=`aw-ae-row`;for(let e of Me){let t=Q(a,me[e],`aw-ae-chip`);t.addEventListener(`click`,()=>{let t=T?.selectedSnapshot();t&&$.setGoal(t.id,e)}),Ce.set(e,t),F.appendChild(t)}let c=a.createElement(`div`);c.className=`aw-ae-lens-wrap`,I=a.createElement(`canvas`),I.className=`aw-ae-canvas`,I.width=119,I.height=119,I.setAttribute(`role`,`img`),I.setAttribute(`aria-label`,`17 by 17 ego-oriented AI perception grid`);let l=a.createElement(`div`);l.className=`aw-ae-meta`,ae=a.createElement(`div`),ae.className=`aw-ae-stat`,oe=a.createElement(`div`),oe.className=`aw-ae-stat`,L=a.createElement(`div`),L.className=`aw-ae-intent`,L.setAttribute(`role`,`status`),L.setAttribute(`aria-live`,`polite`),le=a.createElement(`span`),le.className=`aw-ae-badge`,l.append(ae,oe,L,le),c.append(I,l);let u=(e,t,n=!1,r=!1)=>{let i=a.createElement(`div`);i.className=n?`aw-ae-metric aw-ae-metric-full`:`aw-ae-metric`;let o=a.createElement(`span`);o.className=`aw-ae-metric-k`,o.textContent=e;let s=a.createElement(`span`);return s.className=`aw-ae-metric-v`,s.dataset.aeMetric=t,r&&(s.setAttribute(`role`,`status`),s.setAttribute(`aria-live`,`polite`)),i.append(o,s),{wrap:i,value:s}},f=a.createElement(`div`);f.className=`aw-ae-perception`,f.dataset.aePerception=`readout`,f.setAttribute(`aria-label`,`What the Agent Sees`);let p=a.createElement(`div`);p.className=`aw-ae-perception-head`,p.textContent=`What the Agent Sees`;let _=u(`Generator · Biome`,`biome`),v=u(`Altitude`,`altitude`),y=u(`Option B Strip · Avoids`,`strip`),b=u(`Next Waypoint`,`waypoint`),x=u(`Live Intent`,`intent`,!0,!0),S=u(`World Signals (M3/M4/M5)`,`signals`,!0,!0);ue=_.value,de=v.value,R=y.value,he=b.value,ge=x.value,_e=S.value,f.append(p,_.wrap,v.wrap,y.wrap,b.wrap,x.wrap,S.wrap),G=a.createElement(`ul`),G.className=`aw-ae-log`,G.setAttribute(`aria-live`,`polite`);let C=a.createElement(`div`);C.className=`aw-ae-row`,ye=Q(a,`Pause`,`aw-ae-btn`),ye.addEventListener(`click`,()=>{let e=T?.selectedSnapshot();e&&$.setPaused(e.id,!e.paused)}),be=Q(a,`Dismiss`,`aw-ae-btn`),be.addEventListener(`click`,()=>{let e=T?.selectedSnapshot();e&&$.dismiss(e.id)}),K=Q(a,`Jump to Agent`,`aw-ae-btn`),K.addEventListener(`click`,()=>{let e=T?.selectedSnapshot();e&&$.jumpToAgent(e.id)}),q=Q(a,`Follow Agent`,`aw-ae-btn`),q.addEventListener(`click`,()=>{let e=T?.selectedSnapshot();e&&$.setRideAlong(g===e.id?null:e.id)}),C.append(ye,be,K,q);let w=a.createElement(`div`);w.className=`aw-ae-mcp-row`,H=Q(a,`Copy MCP Mission Prompt`,`aw-ae-copy-btn`),H.dataset.action=`copy-mcp-prompt`,H.title=`Copy a ready-to-use MCP exploration prompt for this world & companion`,H.addEventListener(`click`,()=>{$.copyMcpMissionPrompt()}),U=Q(a,`Copy Agent Log`,`aw-ae-copy-btn`),U.dataset.action=`copy-agent-log`,U.title=`Copy current companion telemetry, Scenic Circuit leg & recent reasoning log`,U.addEventListener(`click`,()=>{$.copyAgentLog()}),W=a.createElement(`span`),W.className=`aw-ae-copy-status`,W.dataset.aeCopyStatus=``,W.setAttribute(`role`,`status`),W.setAttribute(`aria-live`,`polite`),w.append(H,U,W),J=a.createElement(`p`),J.className=`aw-ae-note`,J.textContent=`Shared /w/ world: Jump-to-Agent & Ride-Along disabled (AG3).`,J.hidden=!d,M.append(e,r,B,P,i,F,c,f,G,C,w,J),A=Q(a,``,`aw-ae-pill`),A.setAttribute(`aria-expanded`,m?`true`:`false`);let E=a.createElement(`span`);E.className=`aw-ae-dot`,E.setAttribute(`aria-hidden`,`true`),j=a.createElement(`span`),A.append(E,j),A.addEventListener(`click`,()=>{$.setOpen(!m)}),k.append(M,A),a.body.appendChild(k)}let Te=e=>{if(!w&&!(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229)){if(g!==null&&!Be(e,a)){if((e.key===`Escape`||e.code===`Escape`)&&!e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey){if(!Le(a)&&!Re(a)){$.setRideAlong(null),m&&(e.preventDefault(),e.stopPropagation(),$.setOpen(!1),A?.focus?.());return}}else if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&Ne.has(e.code??``)){$.setRideAlong(null);return}}if((e.key===`Escape`||e.code===`Escape`)&&!e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&m){if(Be(e,a)||Le(a)||Re(a))return;e.preventDefault(),e.stopPropagation(),$.setOpen(!1),A?.focus?.()}else Ve(e,a)&&(e.preventDefault(),e.stopPropagation(),$.setOpen(!m))}};o?.addEventListener(`keydown`,Te,!0);let Ee=e=>{if(!k||!e)return!1;try{return typeof k.contains==`function`&&k.contains(e)}catch{return!1}},De=e=>{if(w||g===null||Ee(e.target))return;let t=e;v={x:t.clientX??0,y:t.clientY??0}},je=e=>{if(w||g===null||!v)return;let t=e,n=(t.clientX??0)-v.x,r=(t.clientY??0)-v.y;n*n+r*r>=16&&(v=null,$.setRideAlong(null))},Fe=()=>{v=null};o?.addEventListener(`pointerdown`,De),o?.addEventListener(`pointermove`,je),o?.addEventListener(`pointerup`,Fe);let ze=e=>{if(w||!e||C.has(e))return;C.add(e);let n=e.detail,r=T?.selectedSnapshot()?.pos??Z(t),i=ee(e.type,n,r,f);i&&(T?T.observeWorldSignal(i):S={shelter:i.kind===`shelter`?i:S.shelter,fauna:i.kind===`fauna`?i:S.fauna,transit:i.kind===`transit`?i:S.transit,lastEventKind:i.kind,receivedCount:S.receivedCount+1},m&&Y(),D())};for(let e of y)X(()=>a?.addEventListener?.(e,ze)),X(()=>o?.addEventListener?.(e,ze));let Ue;try{Ue=t?.onRingChange?.(e=>{w||(f=e?.spec,p=f?He(f):`ring-unknown`,d=Ie(typeof o?.location?.pathname==`string`?o.location.pathname:u),g=null,_=null,v=null,S=b(),E(!0),f&&T?.setRing(f,e.spawn),Y(),D())})}catch{Ue=void 0}let qe=l&&o&&typeof o.setInterval==`function`?o.setInterval(()=>{w||a?.visibilityState===`hidden`||$.step(c/1e3)},c):null;async function Je(e){if(i.copyText)try{return await i.copyText(e),!0}catch{return!1}try{let t=o?.navigator?.clipboard;if(t&&typeof t.writeText==`function`)return await t.writeText(e),!0}catch{}if(a?.body&&typeof a.execCommand==`function`){let t=a.createElement(`textarea`);try{return t.value=e,t.setAttribute(`readonly`,``),t.setAttribute(`aria-hidden`,`true`),t.style&&(t.style.position=`fixed`,t.style.opacity=`0`,t.style.pointerEvents=`none`),a.body.appendChild(t),t.select?.(),!!a.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1}function Ye(e){W&&(W.textContent=e,x!==null&&typeof o?.clearTimeout==`function`&&(o.clearTimeout(x),x=null),e&&typeof o?.setTimeout==`function`&&(x=o.setTimeout(()=>{x=null,!w&&W&&(W.textContent=``)},2500)))}let $={get open(){return m},get rideAlongId(){return g},get count(){return T?.count??0},get isSharedWorld(){return d},get activePersonaId(){return T?.selectedSnapshot()?.personaId??h},setOpen(e){w||(m=!!e,m&&t.exitPointerLock?.(),Y(),D())},spawn(e){if(w||!T)return null;let n=T.spawn(e,Z(t),h);return n?(E(!1),Y(),D(),n):null},dismiss(e){return w||!T||!T.dismiss(e)?!1:(g===e&&(g=null,_=null),E(T.count===0),Y(),D(),!0)},select(e){if(w||!T)return;T.select(e);let t=T.selectedSnapshot();t&&(h=t.personaId),Y(),D()},setGoal(e,n){return w||!T||!T.setGoal(e,n,Z(t))?!1:(Y(),D(),!0)},startScenicCircuit(){if(w||!T)return null;let e=T.startScenicCircuit(T.selectedId,Z(t));return e?(E(!1),Y(),D(),e):null},setPersona(e,n){if(w)return!1;let r=N(n);if(h=r.id,e!==null){if(!T||!T.setPersona(e,r.id,Z(t)))return!1}else if(T){let e=T.selectedSnapshot();e&&T.setPersona(e.id,r.id,Z(t))}return Y(),D(),!0},setPaused(e,t){return w||!T||!T.setPaused(e,t)?!1:(Y(),D(),!0)},jumpToAgent(e){if(w||!T||d)return!1;let t=T.snapshots().find(t=>t.id===e);return t?O(t,!1):!1},setRideAlong(e){if(w)return!1;if(e===null)return g=null,_=null,v=null,Y(),D(),!0;if(d||!T||!t.sim)return!1;let n=T.snapshots().find(t=>t.id===e);return n?(g=e,_=null,O(n,!1),Y(),D(),!0):!1},getMcpMissionPrompt(){let e=T?.selectedSnapshot()??null;return ce({ringKey:p,spec:f,personaId:e?.personaId??h,snapshot:e,fallbackPos:Z(t)})},async copyMcpMissionPrompt(){if(w)return!1;let e=await Je($.getMcpMissionPrompt());return!w&&(Ye(e?`Copied MCP mission prompt`:`Copy unavailable in this browser`),e)},getAgentLogText(){let e=T?.selectedSnapshot()??null;return fe({ringKey:p,spec:f,personaId:e?.personaId??h,snapshot:e})},async copyAgentLog(){if(w)return!1;let e=await Je($.getAgentLogText());return!w&&(Ye(e?`Copied agent log`:`Copy unavailable in this browser`),e)},worldSignals(){return T?.worldSignals()??{...S}},step(e=c/1e3){if(!w&&T&&T.count!==0){if(T.step(e,Z(t)),E(!1),g&&!d){let e=T.snapshots().find(e=>e.id===g);e?O(e,!0):(g=null,_=null)}m&&Y()}},snapshots(){return T?.snapshots()??[]},stop(){if(!w){w=!0,g=null,_=null,v=null,x!==null&&typeof o?.clearTimeout==`function`&&(X(()=>o.clearTimeout(x)),x=null),qe!==null&&o&&typeof o.clearInterval==`function`&&X(()=>o.clearInterval(qe)),X(()=>o?.removeEventListener(`keydown`,Te,!0)),X(()=>o?.removeEventListener(`pointerdown`,De)),X(()=>o?.removeEventListener(`pointermove`,je)),X(()=>o?.removeEventListener(`pointerup`,Fe));for(let e of y)X(()=>a?.removeEventListener?.(e,ze)),X(()=>o?.removeEventListener?.(e,ze));S=b(),X(Ue),X(()=>T?.dismissAll()),E(!0),X(()=>k?.remove()),k=null,z=null,B=null,V=null,H=null,U=null,W=null,a&&X(()=>Ge(a))}}};return Y(),D(),$}export{qe as attachAgentExplorer};