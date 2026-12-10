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
import{Gn as e,H as t,Kn as n,Q as r,Qt as i,W as a,Wn as o,rt as s,un as c}from"./frame-yield-Ci6ZZjFz.js";var l=[`arcward:fauna-call`,`arcward:ecology`,`arcward:transit-relay-repaired`,`arcward:building-enclosure`,`arcward:gear-beacon-deployed`,`arcward:dig-salvage-yield`,`arcward:craft-flight-envelope`,`arcward:system-space-render`],u=6e4;function d(e){return!e||typeof e!=`object`||Array.isArray(e)?null:e}function f(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function p(e,t){let n=f(e,t);return typeof n==`boolean`?n:null}function m(e,t){let n=f(e,t);return typeof n==`number`&&Number.isFinite(n)?n:null}function h(e,t=80){if(typeof e!=`string`)return null;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length===0?null:r.length>t?r.slice(0,t).trimEnd():r}function g(e,t,n=80){return h(f(e,t),n)}function _(e){return e.replace(/[-_]+/g,` `).replace(/\s+/g,` `).trim().split(` `).filter(Boolean).map(e=>e.toLowerCase()===`oneill`?`O'Neill`:`${e[0]?.toUpperCase()??``}${e.slice(1)}`).join(` `)}function v(e,t){let n=d(t);if(!n)return null;if(e===`arcward:fauna-call`){let e=g(n,`speciesName`)??g(n,`species`)??g(n,`speciesId`)??g(n,`label`),t=g(n,`callKind`)??g(n,`vocalisation`);if(!e&&!t)return null;let r=e?_(e):`Wildlife`;return{action:`log`,milestone:{key:`fauna:${(g(n,`speciesId`)??e??`wildlife`).toLowerCase()}`,category:`M3`,note:t?`M3 Fauna: Heard ${r} (${t})`:`M3 Fauna: Heard ${r}`,cooldownMs:u}}}if(e===`arcward:ecology`){let e=g(n,`seasonKind`)??g(n,`season`)??g(n,`phase`),t=g(n,`migrationCorridor`)??g(n,`corridor`)??(p(n,`migrationActive`)===!0?`seasonal migration`:null),r=g(n,`biome`)??g(n,`zone`);if(!e&&!t&&!r)return null;let i=[e?_(e):null,t?_(t):null,r?_(r):null].filter(Boolean);return{action:`log`,milestone:{key:`ecology:${i.join(`-`).toLowerCase()}`,category:`M3`,note:`M3 Ecology: ${i.join(` · `)}`,cooldownMs:u}}}if(e===`arcward:transit-relay-repaired`){let e=g(n,`stationName`)??g(n,`stationId`)??g(n,`relayId`)??g(n,`label`),t=g(n,`stage`),r=t??`online`;if(r.toLowerCase()===`damaged`||!e&&!t)return null;let i=e?_(e):`Transit Relay`;return{action:`log`,milestone:{key:`transit:${(g(n,`stationId`)??g(n,`relayId`)??i).toLowerCase()}`,category:`M4`,note:`M4 Transit: Repaired ${i} (${r})`,cooldownMs:0,oncePerRing:!0}}}if(e===`arcward:building-enclosure`){let e=p(n,`enclosed`),t=m(n,`enclosureFactor`)??m(n,`enclosure`)??(e===null?null:+!!e),r=(m(n,`hearthWarmth`)??0)>=.25||p(n,`hearthActive`)===!0,i=e===!0||(t??0)>=.4;if(!i&&!r)return null;let a=Math.round(Math.max(0,Math.min(1,t??+!!i))*100);return{action:`log`,milestone:{key:`shelter:${r?`hearth`:`enclosed`}`,category:`M5`,note:r?`M5 Shelter: Hearth shelter enclosed (${a}%)`:`M5 Shelter: Enclosed shelter established (${a}%)`,cooldownMs:u}}}if(e===`arcward:gear-beacon-deployed`){let e=g(n,`beaconId`)??g(n,`id`),t=g(n,`label`)??g(n,`name`);if(!e&&!t)return null;let r=e??`beacon-1`,i=t??`Shelter Beacon`;return{action:`log`,milestone:{key:`beacon:${r.toLowerCase()}`,category:`M5`,note:`M5 Beacon: Deployed ${i}`,cooldownMs:0,oncePerRing:!0}}}if(e===`arcward:dig-salvage-yield`){let e=g(n,`resource`)??g(n,`material`)??g(n,`item`)??g(n,`yieldType`)??g(n,`stratum`),t=m(n,`builderAlloy`)??0,r=m(n,`calcite`)??0,i=m(n,`basalt`)??0,a=m(n,`soil`)??0,o=m(n,`excavatedVolumeM3`)??0,s=m(n,`amount`),c=s??m(n,`quantity`)??m(n,`count`)??(t>0?t:r>0?r:i>0?i:a>0?a:o>0?o:null);if(!e&&(c===null||c<=0))return null;let l=t>0?`Builder Alloy`:r>0?`Calcite`:i>0?`Basalt`:a>0?`Soil`:`Salvage`,d=e?_(e):l,f=c!==null&&c>0?c<10&&!Number.isInteger(c)?`${c.toFixed(1)} `:`${Math.round(c)} `:``,p=e&&t>0&&s===null?` (+${Math.round(t)} Builder Alloy)`:``;return{action:`log`,milestone:{key:`salvage:${(e??l).toLowerCase()}`,category:`M5`,note:p?`M5 Salvage: Excavated ${d}${p}`:`M5 Salvage: Recovered ${f}${d}`,cooldownMs:u}}}if(e===`arcward:craft-flight-envelope`){let e=(g(n,`regime`)??``).toLowerCase(),t=p(n,`orbitalHandoffReady`)===!0;return e===`surface-aero`?{action:`clear-flight`}:t||e===`orbital-handoff`?{action:`log`,milestone:{key:`flight:orbital-handoff`,category:`M6`,note:`M6 Flight: Reached Orbital Handoff envelope`,cooldownMs:u}}:e===`exosphere-rcs`?{action:`log`,milestone:{key:`flight:exosphere-rcs`,category:`M6`,note:`M6 Flight: Entered Exosphere RCS regime`,cooldownMs:u}}:e===`stratosphere-blend`?{action:`log`,milestone:{key:`flight:stratosphere-blend`,category:`M6`,note:`M6 Flight: Entered Stratosphere Aero/RCS Blend`,cooldownMs:u}}:e===`oneill-axial-lowg`?{action:`log`,milestone:{key:`flight:oneill-axial-lowg`,category:`M6`,note:`M6 Flight: Entered O'Neill Axial Low-G corridor`,cooldownMs:u}}:null}if(e===`arcward:system-space-render`){if(!(p(n,`active`)===!0||p(n,`visible`)===!0||(m(n,`altitudeKm`)??0)>=40))return null;let e=g(n,`landmark`)??g(n,`target`)??g(n,`phase`)??`Ringworld Orbital View`,t=_(e);return{action:`log`,milestone:{key:`space:${e.toLowerCase()}`,category:`M6`,note:`M6 System Space: ${t}`,cooldownMs:u}}}return null}function ee(e=24){let t=new Map,n=new Set,r=null,i=0;return{evaluate(a,o,s){let c=v(a,o);if(!c)return null;if(c.action===`clear-flight`)return r=null,null;let{milestone:l}=c,u=Number.isFinite(s)?s:0;if(l.key.startsWith(`flight:`)&&r===l.key||l.oncePerRing&&n.has(l.key))return null;let d=t.get(l.key);return d!==void 0&&u>=d&&u-d<l.cooldownMs||i>=e?null:(t.set(l.key,u),l.oncePerRing&&n.add(l.key),l.key.startsWith(`flight:`)&&(r=l.key),i+=1,l)},reset(){t.clear(),n.clear(),r=null,i=0},get loggedCount(){return i},get activeFlightRegimeKey(){return r}}}var y=`Alt+Shift+1`,b=`arcward:expedition-journal`,x=`arcward.journal.v1`,S=5,C=240;function w(e,t=96){if(typeof e!=`string`)return``;let n=``;for(let t=0;t<e.length;t++){let r=e.charCodeAt(t);n+=r>=0&&r<=31||r>=127&&r<=159?` `:e[t]}let r=n.replace(/\s+/g,` `).trim();return r.length>t?r.slice(0,t).trimEnd():r}function T(e){if(typeof e!=`string`)return`https://arcward.app`;let t=e.trim();if(!t||t===`null`)return`https://arcward.app`;try{let e=new URL(t);return e.protocol!==`http:`&&e.protocol!==`https:`||e.origin===`null`?`https://arcward.app`:e.origin}catch{return`https://arcward.app`}}function E(e){if(typeof e!=`string`)return;let t=w(e,512);if(t){if(t.startsWith(`/`)&&!t.startsWith(`//`))return t;try{let e=new URL(t);return e.protocol!==`http:`&&e.protocol!==`https:`?void 0:e.toString()}catch{return}}}function D(e,t){if(!e||!Number.isFinite(t)||t<=0)return 0;let r=t/64,i=Number.isFinite(e.ts0)&&Number.isFinite(r)&&r>0?n(e.ts0,r)*64:0,a=Number.isFinite(i)?n(i,t):0,o=a+(Number.isFinite(e.s)?n(e.s,t):0),s=n(Number.isFinite(o)?o:a,t);return s===0?0:s}function O(t,r,i){if(!Number.isFinite(i)||i<=0)return 0;let a=1e11;if(Number.isFinite(t.ts0)&&Number.isFinite(r.ts0)&&Number.isFinite(t.s)&&Number.isFinite(r.s)&&Math.abs(t.ts0)<=a&&Math.abs(r.ts0)<=a&&Math.abs(t.s)<=i*4&&Math.abs(r.s)<=i*4){let n=e(t,r,i);if(Number.isFinite(n))return n===0?0:n}let o=D(t,i),s=D(r,i),c=n(s-o,i);return c>i*.5&&(c-=i),c===0?0:c}var te=[`all`,`open-ring`,`oneill`,`pinned`,`this-world`],k={"ring-v1":`Classic Ringworld`,"oneill-habitat-v1":`O'Neill Valley`,"oneill-banded-v1":`O'Neill Banded`,"archipelago-v1":`Tropical Archipelago`,"canyon-rift-v1":`Canyon Rift`,"alpine-fjord-v1":`Alpine Fjords`,"terraced-garden-v1":`Terraced Gardens`,"volcanic-caldera-v1":`Volcanic Calderas`,"coral-atoll-v1":`Coral Atolls`,"desert-dunes-v1":`Desert Dunes`,"glacial-icecap-v1":`Glacial Icecaps`,"karst-towers-v1":`Karst Towers`,"braided-delta-v1":`Braided Delta`,"fist-of-god-v1":`Fist of God`,"mesa-buttes-v1":`Mesa Buttes`,"basalt-columns-v1":`Basalt Columns`,"salt-flats-v1":`Mirror Salt Flats`,"cloud-forest-v1":`Cloud Forest`,"badlands-hoodoos-v1":`Painted Badlands & Hoodoos`,"glacial-lagoons-v1":`Iceberg Glacial Lagoons`,"sea-stacks-v1":`Sea Stacks`,"limestone-cenotes-v1":`Limestone Cenotes`,"mangrove-deltas-v1":`Mangrove Deltas`,"obsidian-steppes-v1":`Obsidian Steppes`,"bioluminescent-fjords-v1":`Bioluminescent Fjords`,"redwood-calderas-v1":`Redwood Calderas`};function A(e){let t=typeof e==`string`&&e.trim().length>0?e.trim():`ring-v1`,n=t.toLowerCase();if(Object.hasOwn(k,n)){let e=k[n];if(e)return e}let r=t.replace(/-v\d+$/i,``).split(/[-_\s]+/).filter(e=>e.length>0).map(e=>e.toLowerCase()===`oneill`?`O'Neill`:`${e[0]?.toUpperCase()??``}${e.slice(1)}`);return r.length>0?r.join(` `):`Classic Ringworld`}function j(e){return typeof e==`string`?e.trim().toLowerCase():``}function M(e){return e===`Island Three`||e===`Rama`}var N=[{id:`first-steps`,label:`First Steps`,description:`Walk at least 10 m across the world floor.`},{id:`took-flight`,label:`Took Flight`,description:`Lift off into sustained aerial flight.`},{id:`one-km-foot`,label:`1 km on Foot`,description:`Explore 1,000 m on foot in a single ring.`},{id:`ten-km-airborne`,label:`10 km Airborne`,description:`Fly 10 km across valleys, seas, or cylinder skies.`},{id:`high-altitude`,label:`High Altitude > 2 km`,description:`Climb above 2,000 m altitude.`},{id:`coastal-shore`,label:`Coastal Shore`,description:`Reach sea-level shoreline elevation (|h| <= 8 m).`},{id:`oneill-microgravity`,label:`O'Neill Microgravity < 0.5 g`,description:`Ascend toward an O’Neill cylinder axis below 0.50 g.`},{id:`twilight-horizon`,label:`Twilight Horizon`,description:`Witness dawn or dusk along the solar terminator.`}];function P(){return{walkDistanceM:0,flightDistanceM:0,peakAltitudeM:0,peakSpeedMps:0,timeExploringS:0,minGravityG:null,milestones:{}}}function F(e){return e?`${typeof e.name==`string`&&e.name.trim()?e.name.trim().toLowerCase():`ring`}:${typeof e.seed==`bigint`?e.seed.toString(16):typeof e.seed==`number`&&Number.isFinite(e.seed)?String(Math.trunc(e.seed)):`0`}`:`ring:default`}function I(e,t,n){return Number.isFinite(e)?Math.max(t,Math.min(n,e)):t}function L(e,t){if(e.ends!==`caps`)return null;let n=Number.isFinite(e.gravityG)&&e.gravityG>0?e.gravityG:1,r=Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:Math.max(1,e.circumferenceM/(2*Math.PI));return n*I(1-(Number.isFinite(t)?t:0)/r,0,1)}function R(e){let t=e?.generator;return typeof t==`string`&&t.trim().length>0?t.trim():`ring-v1`}function z(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.round(t);return Math.min(12,e%2==0?e/2:e)}return R(e).toLowerCase()===`oneill-banded-v1`?3:0}function B(e){if(e?.ends!==`caps`)return`Ringworld`;let t=R(e),n=Number.isFinite(e.radiusM)?e.radiusM:0,r=Number.isFinite(e.circumferenceM)?e.circumferenceM:0;return z(e)===0&&(t===`rama-sea-v1`||n>=6e3||r>=38e3)?`Rama`:`Island Three`}function V(e,t){if(e?.ends!==`caps`)return null;let n=z(e);if(n===0)return`Continuous Land`;let r=n*2,i=Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:1,a=D(t,i),o=Number.isFinite(a)&&a>=0&&a<i?a/i:0,s=Math.floor(o*r)%r,c=Math.floor(s/2)+1;return s%2==0?`Land Strip ${c}/${n}`:`Window Strip ${c}/${n}`}function H(e){let{spec:t,pos:n,mode:r,nowMs:i}=e,a={ts0:Number.isFinite(n?.ts0)?n.ts0:0,s:Number.isFinite(n?.s)?n.s:0,u:Number.isFinite(n?.u)?n.u:0,h:Number.isFinite(n?.h)?n.h:0},s=o(a),c=Number.isFinite(s)?s:Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?D(a,t.circumferenceM):0,l=a.h,u=L(t,l),d=F(t),f=w(e.worldName)||w(t.name)||`Arcward Ring`,p=w(e.note,C),m=p.length>0?p:`Waypoint logged`,h=Number.isFinite(i)&&i>0?Math.trunc(i):0,g=w(e.id,64),_=g.length>0?g:`ej-${h.toString(36)}-${Math.abs(Math.round(c)).toString(36)}`,v=E(e.deepLinkUrl);return{id:_,ringKey:d,worldName:f,createdAtMs:h,note:m,pinned:!1,generator:R(t),habitatClass:B(t),stripLabel:V(t,a),posS:c,posU:a.u,altitudeM:l,gravityG:u,mode:w(r,32)||`walk`,...v?{deepLinkUrl:v}:{}}}function U(e,t,n,r=``){let i;i=t===`this-world`?e.filter(e=>e.ringKey===n):t===`pinned`?e.filter(e=>e.pinned):t===`open-ring`?e.filter(e=>e.habitatClass===`Ringworld`):t===`oneill`?e.filter(e=>M(e.habitatClass)):e;let a=j(r);return a?i.filter(e=>{let t=A(e.generator);return[e.note,e.worldName,e.generator,t,e.habitatClass,e.stripLabel??``,e.mode].join(` `).toLowerCase().includes(a)}):i}function W(e){let t=n(Number.isFinite(e)?e:.5,1);return t>=.21&&t<=.28||t>=.72&&t<=.79}function G(e,t){let{spec:n,prevPos:r,pos:i,mode:a,timeS:o,nowMs:c}=t,l=Number.isFinite(t.dtS)&&t.dtS>0?Math.min(S,t.dtS):0,u=Number.isFinite(n.circumferenceM)&&n.circumferenceM>0?n.circumferenceM:1,d=Number.isFinite(i.h)?i.h:0,f=a===`walk`,p=0,m=!1;if(r){let e=O(r,i,u),t=(Number.isFinite(i.u)?i.u:0)-(Number.isFinite(r.u)?r.u:0),n=d-(Number.isFinite(r.h)?r.h:0),a=Math.hypot(e,t,n);Number.isFinite(a)&&a>500?m=!0:Number.isFinite(a)&&a>=0&&(p=a)}let h=e.walkDistanceM+(f&&!m?p:0),g=e.flightDistanceM+(!f&&!m?p:0),_=Math.max(e.peakAltitudeM,d),v=!m&&l>=.05?p/l:0,ee=Math.max(e.peakSpeedMps,v),y=e.timeExploringS+l,b=L(n,d),x=b===null?e.minGravityG:e.minGravityG===null?b:Math.min(e.minGravityG,b),C=!1;try{C=W(s(n,i,o))}catch{C=!1}let w=h+g,T={"first-steps":h>=10,"took-flight":g>=25||!f&&d>=15,"one-km-foot":h>=1e3,"ten-km-airborne":g>=1e4,"high-altitude":_>=2e3,"coastal-shore":Math.abs(d)<=8&&w>=5,"oneill-microgravity":n.ends===`caps`&&x!==null&&x<.5,"twilight-horizon":C},E={...e.milestones},D=[];for(let e of N)E[e.id]===void 0&&T[e.id]&&(E[e.id]=c,D.push(e.id));return{next:{walkDistanceM:h,flightDistanceM:g,peakAltitudeM:_,peakSpeedMps:ee,timeExploringS:y,minGravityG:x,milestones:E},newlyUnlocked:D}}function K(e){if(!e||typeof e!=`object`||Array.isArray(e))return P();let t=e,n=e=>Object.hasOwn(t,e)?t[e]:void 0,r=(e,t=0)=>typeof e==`number`&&Number.isFinite(e)&&e>=t?e:t,i=n(`minGravityG`),a=typeof i==`number`&&Number.isFinite(i)&&i>=0?i:null,o={},s=n(`milestones`);if(s&&typeof s==`object`&&!Array.isArray(s)){let e=s;for(let t of N){let n=Object.hasOwn(e,t.id)?e[t.id]:void 0;typeof n==`number`&&Number.isFinite(n)&&n>0&&(o[t.id]=n)}}let c=n(`peakAltitudeM`);return{walkDistanceM:r(n(`walkDistanceM`)),flightDistanceM:r(n(`flightDistanceM`)),peakAltitudeM:typeof c==`number`&&Number.isFinite(c)?c:0,peakSpeedMps:r(n(`peakSpeedMps`)),timeExploringS:r(n(`timeExploringS`)),minGravityG:a,milestones:o}}function q(e,t){let n={...e.milestones};for(let r of N){let i=e.milestones[r.id],a=t.milestones[r.id];i!==void 0&&a!==void 0?n[r.id]=Math.min(i,a):a!==void 0&&(n[r.id]=a)}let r=e.minGravityG!==null&&t.minGravityG!==null?Math.min(e.minGravityG,t.minGravityG):e.minGravityG??t.minGravityG;return{walkDistanceM:Math.max(e.walkDistanceM,t.walkDistanceM),flightDistanceM:Math.max(e.flightDistanceM,t.flightDistanceM),peakAltitudeM:Math.max(e.peakAltitudeM,t.peakAltitudeM),peakSpeedMps:Math.max(e.peakSpeedMps,t.peakSpeedMps),timeExploringS:Math.max(e.timeExploringS,t.timeExploringS),minGravityG:r,milestones:n}}function J(e){let t=e.trim();return t.length>0&&t.length<=128&&t!==`__proto__`&&t!==`constructor`&&t!==`prototype`}function Y(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=e=>Object.hasOwn(t,e)?t[e]:void 0,r=w(n(`id`),64),i=w(n(`ringKey`),128);if(!r||!i)return null;let a=n(`habitatClass`),o=a===`Island Three`||a===`Rama`?a:`Ringworld`,s=n(`gravityG`),c=typeof s==`number`&&Number.isFinite(s)&&s>=0?s:null,l=E(n(`deepLinkUrl`)),u=n(`createdAtMs`),d=n(`posS`),f=n(`posU`),p=n(`altitudeM`);return{id:r,ringKey:i,worldName:w(n(`worldName`))||`Arcward Ring`,createdAtMs:typeof u==`number`&&Number.isFinite(u)&&u>=0?Math.trunc(u):0,note:w(n(`note`),C)||`Waypoint logged`,pinned:n(`pinned`)===!0,generator:w(n(`generator`),64)||`ring-v1`,habitatClass:o,stripLabel:w(n(`stripLabel`),64)||null,posS:typeof d==`number`&&Number.isFinite(d)?d:0,posU:typeof f==`number`&&Number.isFinite(f)?f:0,altitudeM:typeof p==`number`&&Number.isFinite(p)?p:0,gravityG:c,mode:w(n(`mode`),32)||`walk`,...l?{deepLinkUrl:l}:{}}}function ne(e,t){let n=new Map;for(let t of e)n.set(t.id,t);for(let e of t){let t=n.get(e.id);t?n.set(e.id,{...t,...e,pinned:t.pinned||e.pinned}):n.set(e.id,e)}return Array.from(n.values()).sort((e,t)=>t.createdAtMs-e.createdAtMs).slice(0,100)}function re(e){let t=Object.create(null);if(!e||typeof e.getItem!=`function`)return{v:1,rings:t,entries:[]};try{let n=e.getItem(x);if(!n||n.length>131072)return{v:1,rings:t,entries:[]};let r=JSON.parse(n);if(!r||typeof r!=`object`||Array.isArray(r))return{v:1,rings:t,entries:[]};let i=r,a=Object.hasOwn(i,`rings`)?i.rings:void 0,o=Object.create(null);if(a&&typeof a==`object`&&!Array.isArray(a)){let e=0;for(let[t,n]of Object.entries(a)){if(e>=64)break;Object.hasOwn(a,t)&&J(t)&&(o[t]=K(n),e+=1)}}let s=[],c=Object.hasOwn(i,`entries`)?i.entries:void 0;if(Array.isArray(c))for(let e of c){let t=Y(e);if(t&&s.push(t),s.length>=100)break}return s.sort((e,t)=>t.createdAtMs-e.createdAtMs),{v:1,rings:o,entries:s}}catch{return{v:1,rings:t,entries:[]}}}function ie(e,t){if(!e||typeof e.setItem!=`function`)return!1;try{return e.setItem(x,JSON.stringify(t)),!0}catch{return!1}}function ae(e){let t=Math.max(0,Number.isFinite(e)?e:0);return t>=1e3?`${(t/1e3).toFixed(2)} km`:`${Math.round(t)} m`}function oe(e){let t=Math.max(0,Math.round(Number.isFinite(e)?e:0)),n=Math.floor(t/3600),r=Math.floor(t%3600/60),i=t%60;return n>0?`${n}h ${r}m`:r>0?`${r}m ${i}s`:`${i}s`}function se(e){let t=Number.isFinite(e)?e:0,n=Math.abs(t),r=t<-.5?`-`:``;return n>=1e3?`${r}${(n/1e3).toFixed(2)} km`:`${r}${Math.round(n)} m`}function ce(e){let{worldName:t,isCylinder:n,record:r,deepLinkUrl:i,generator:a,habitatClass:o,stripLabel:s}=e,c=N.filter(e=>r.milestones[e.id]!==void 0),l=[`# Arcward Expedition Travelogue — ${t}`,``,`- **Habitat:** ${o??(n?`O'Neill Cylinder`:`Open Ringworld`)}`];return a&&l.push(`- **Generator:** ${A(a)} (\`${a}\`)`),s&&l.push(`- **Cylinder Strip:** ${s}`),l.push(`- **Walk Distance:** ${ae(r.walkDistanceM)}`,`- **Flight Distance:** ${ae(r.flightDistanceM)}`,`- **Peak Altitude:** ${Math.round(r.peakAltitudeM)} m`,`- **Peak Speed:** ${r.peakSpeedMps.toFixed(1)} m/s`,`- **Time Exploring:** ${oe(r.timeExploringS)}`),n&&r.minGravityG!==null&&l.push(`- **Min Gravity Experienced:** ${r.minGravityG.toFixed(2)} g`),l.push(`- **Milestones (${c.length}/${N.length}):** ${c.length>0?c.map(e=>e.label).join(`, `):`None yet`}`,`- **Deep Link:** ${i}`),l.join(`
`)}function le(e){let{entries:t,filter:n,worldName:r,query:i}=e,a=n===`pinned`?`Pinned`:n===`open-ring`?`Open Ring`:n===`oneill`?`O'Neill`:n===`this-world`?`This World (${r})`:`All Worlds`,o=typeof i==`string`?i.trim():``,s=[`# Arcward Expedition Log — ${a} (${t.length})`];if(o&&s.push(`_Search: "${o}"_`),s.push(``),t.length===0)return s.push(`_No journal entries matched this filter._`),s.join(`
`);for(let e of t){let t=e.pinned?`★ `:``,n=A(e.generator),r=e.stripLabel?` · ${e.stripLabel}`:``,i=e.gravityG===null?``:` · ${e.gravityG.toFixed(2)} g`;s.push(`- **${t}${e.worldName}** (${n} · \`${e.generator}\` · ${e.habitatClass}${r}) — ${e.note}`),s.push(`  - Coord: \`s=${Math.round(e.posS)} m, u=${Math.round(e.posU)} m\`, Alt: \`${se(e.altitudeM)}\`${i} (${e.mode})`),e.deepLinkUrl&&s.push(`  - Link: ${e.deepLinkUrl}`)}return s.join(`
`)}function ue(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function de(e,n){if(!e||!n||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Digit1`)return!0;let r=typeof e.composedPath==`function`?e.composedPath()[0]??e.target:e.target;if(a(r)||a(n.activeElement)||t(n)||ue(n))return!0;if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null)return!0}catch{}return!1}function fe(e,t,n=null){if(!e||!t||e.code!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey)return!1;let r=null;try{r=typeof e.composedPath==`function`?e.composedPath()[0]??e.target:e.target}catch{r=null}let i=e=>{if(!n||!e||typeof n.contains!=`function`)return!0;try{return!n.contains(e)}catch{return!0}},o={activeElement:null};try{if(i(r)&&a(r,o)||i(t.activeElement)&&a(t.activeElement,o))return!1}catch{}if(ue(t))return!1;if(n&&typeof t.querySelectorAll==`function`)try{let e=Array.from(t.querySelectorAll(`dialog[open]`));if(e.length>0&&e[e.length-1]!==n)return!1}catch{}return!0}var X=`aw-expedition-journal-style`,pe=`aw-expedition-journal-dialog`,me=250,he=1500,ge=2600,Z=new WeakMap,_e=`
.aw-ej-host {
  position: fixed;
  left: 14px;
  top: 326px;
  z-index: 39;
  font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
  color: #edf6ff;
  pointer-events: auto;
}
.aw-ej-trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.42);
  background: rgba(10, 16, 24, 0.9);
  color: #edf6ff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.34);
}
.aw-ej-trigger:hover,
.aw-ej-trigger:focus-visible {
  background: rgba(24, 38, 56, 0.96);
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
dialog.aw-ej-dialog {
  box-sizing: border-box;
  width: min(468px, calc(100vw - 24px));
  max-height: min(84dvh, calc(100dvh - 36px));
  margin: auto;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(180, 224, 255, 0.36);
  background: #0a1018;
  color: #edf6ff;
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.68);
  overflow-y: auto;
  overscroll-behavior: contain;
  font: 500 12px/1.4 system-ui, -apple-system, sans-serif;
}
dialog.aw-ej-dialog::backdrop {
  background: rgba(4, 8, 14, 0.68);
}
.aw-ej-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.aw-ej-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #edf6ff;
  overflow-wrap: anywhere;
}
.aw-ej-close {
  appearance: none;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  font: inherit;
  cursor: pointer;
}
.aw-ej-close:hover,
.aw-ej-close:focus-visible {
  background: #253852;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ej-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.aw-ej-stat {
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(180, 224, 255, 0.2);
  background: #121c2a;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-ej-stat[hidden] {
  display: none;
}
.aw-ej-stat-k {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #9fd0ff;
}
.aw-ej-stat-v {
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #edf6ff;
}
.aw-ej-section-title {
  margin: 0 0 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #9fd0ff;
}
.aw-ej-list {
  list-style: none;
  margin: 0 0 12px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.aw-ej-milestone {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.16);
  background: #121c2a;
}
.aw-ej-ms-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.aw-ej-ms-name {
  font-weight: 600;
  color: #edf6ff;
}
.aw-ej-ms-desc {
  font-size: 11px;
  color: #c4dcf2;
}
.aw-ej-badge {
  flex: none;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: #1c2a3a;
  color: #d8e6f5;
}
.aw-ej-badge--on {
  background: #7be0c3;
  color: #071620;
}
.aw-ej-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-ej-primary {
  appearance: none;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid #7be0c3;
  background: #7be0c3;
  color: #071620;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.aw-ej-primary:hover,
.aw-ej-primary:focus-visible {
  background: #9ef0d8;
  outline: 2px solid #edf6ff;
  outline-offset: 2px;
}
.aw-ej-secondary {
  appearance: none;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.aw-ej-secondary:hover,
.aw-ej-secondary:focus-visible {
  background: #253852;
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
dialog.aw-ej-dialog button.aw-ej-copy-log-btn {
  appearance: none;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid #38bdf8;
  background: #075985;
  color: #f8fafc;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
dialog.aw-ej-dialog button.aw-ej-copy-log-btn:hover,
dialog.aw-ej-dialog button.aw-ej-copy-log-btn:focus-visible {
  background: #0369a1;
  outline: 2px solid #8cd2ff;
  outline-offset: 2px;
}
.aw-ej-stamp-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.aw-ej-stamp-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.28);
  background: #162435;
  color: #d8e6f5;
  font-size: 10px;
  font-weight: 700;
}
.aw-ej-stamp-chip--gen {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #9fd0ff;
}
.aw-ej-stamp-chip--strip {
  color: #9ef0d8;
}
.aw-ej-stamp-chip[hidden] {
  display: none;
}
.aw-ej-entry-form {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}
dialog.aw-ej-dialog input.aw-ej-note-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #121c2a;
  color: #edf6ff;
  font: inherit;
}
dialog.aw-ej-dialog input.aw-ej-note-input::placeholder {
  color: #9fb8d4;
}
dialog.aw-ej-dialog input.aw-ej-note-input:focus-visible {
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
dialog.aw-ej-dialog button.aw-ej-log-btn {
  appearance: none;
  flex: none;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #7be0c3;
  background: #7be0c3;
  color: #071620;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
dialog.aw-ej-dialog button.aw-ej-log-btn:hover,
dialog.aw-ej-dialog button.aw-ej-log-btn:focus-visible {
  background: #9ef0d8;
  outline: 2px solid #edf6ff;
  outline-offset: 1px;
}
.aw-ej-search-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
dialog.aw-ej-dialog input.aw-ej-search-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #121c2a;
  color: #edf6ff;
  font: inherit;
  font-size: 11px;
}
dialog.aw-ej-dialog input.aw-ej-search-input::placeholder {
  color: #9fb8d4;
}
dialog.aw-ej-dialog input.aw-ej-search-input:focus-visible {
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
dialog.aw-ej-dialog button.aw-ej-search-clear {
  appearance: none;
  flex: none;
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.34);
  background: #182436;
  color: #edf6ff;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
dialog.aw-ej-dialog button.aw-ej-search-clear[hidden] {
  display: none;
}
dialog.aw-ej-dialog button.aw-ej-search-clear:hover,
dialog.aw-ej-dialog button.aw-ej-search-clear:focus-visible {
  background: #253852;
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ej-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
}
.aw-ej-filter-group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
dialog.aw-ej-dialog button.aw-ej-filter-btn {
  appearance: none;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(180, 224, 255, 0.3);
  background: #162435;
  color: #d8e6f5;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
dialog.aw-ej-dialog button.aw-ej-filter-btn[aria-pressed="true"] {
  border-color: #7be0c3;
  background: #7be0c3;
  color: #071620;
  font-weight: 700;
}
dialog.aw-ej-dialog button.aw-ej-filter-btn:focus-visible {
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ej-filter-count {
  font-size: 11px;
  color: #c4dcf2;
  font-variant-numeric: tabular-nums;
}
.aw-ej-entry-list {
  list-style: none;
  margin: 0 0 12px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
}
.aw-ej-entry-list[hidden] {
  display: none;
}
.aw-ej-entry-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid rgba(180, 224, 255, 0.2);
  background: #121c2a;
}
.aw-ej-entry-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.aw-ej-entry-note {
  font-weight: 600;
  color: #edf6ff;
  word-break: break-word;
}
.aw-ej-entry-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 10px;
  color: #c4dcf2;
}
.aw-ej-entry-tag {
  padding: 1px 5px;
  border-radius: 4px;
  background: #1c2c40;
  color: #d8e6f5;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow-wrap: anywhere;
}
.aw-ej-entry-btns {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
dialog.aw-ej-dialog button.aw-ej-pin-btn,
dialog.aw-ej-dialog button.aw-ej-del-btn {
  appearance: none;
  min-width: 26px;
  height: 24px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid rgba(180, 224, 255, 0.3);
  background: #182436;
  color: #edf6ff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
dialog.aw-ej-dialog button.aw-ej-pin-btn[aria-pressed="true"] {
  border-color: #f5c96b;
  background: #f5c96b;
  color: #071620;
}
dialog.aw-ej-dialog button.aw-ej-pin-btn:focus-visible,
dialog.aw-ej-dialog button.aw-ej-del-btn:focus-visible {
  outline: 2px solid #8cd2ff;
  outline-offset: 1px;
}
.aw-ej-empty {
  margin: 0 0 12px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px dashed rgba(180, 224, 255, 0.24);
  background: #101925;
  font-size: 11px;
  color: #c4dcf2;
  text-align: center;
}
.aw-ej-empty[hidden] {
  display: none;
}
.aw-ej-status {
  margin: 8px 0 0;
  min-height: 16px;
  font-size: 11px;
  color: #c4dcf2;
  overflow-wrap: anywhere;
}
html.aw-clean .aw-ej-host,
body.aw-clean .aw-ej-host,
body:has(.aw-ui.aw-clean) .aw-ej-host,
.aw-clean .aw-ej-host,
html.aw-clean dialog.aw-ej-dialog,
body.aw-clean dialog.aw-ej-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-ej-dialog,
.aw-clean dialog.aw-ej-dialog {
  display: none;
}
:where(body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden]))) dialog.aw-ej-dialog,
:where(body:has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden]))) dialog.aw-ej-dialog {
  max-height: min(74dvh, calc(100dvh - 216px));
}
:where(body:has(.aw-p-audio-captions:not([hidden]):not(:empty), .aw-toast.aw-show)) dialog.aw-ej-dialog {
  max-height: min(74dvh, calc(100dvh - 216px));
}
:where(body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]):not(:empty), .aw-toast.aw-show)) dialog.aw-ej-dialog,
:where(body:has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])):has(.aw-p-audio-captions:not([hidden]):not(:empty), .aw-toast.aw-show)) dialog.aw-ej-dialog {
  max-height: min(68dvh, calc(100dvh - 260px));
}
@media (max-width: 640px) {
  .aw-ej-host {
    left: 10px;
    max-width: calc(100vw - 20px);
  }
  .aw-ej-trigger,
  .aw-ej-close,
  .aw-ej-primary,
  .aw-ej-secondary,
  dialog.aw-ej-dialog button.aw-ej-filter-btn {
    min-height: 36px;
  }
  dialog.aw-ej-dialog {
    width: calc(100dvw - 24px);
    max-width: calc(100dvw - 24px);
    padding: 12px;
  }
}
@media (forced-colors: active) {
  dialog.aw-ej-dialog,
  .aw-ej-stat,
  .aw-ej-milestone,
  .aw-ej-entry-item,
  .aw-ej-empty,
  .aw-ej-badge,
  .aw-ej-entry-tag {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-ej-title,
  .aw-ej-stat-k,
  .aw-ej-stat-v,
  .aw-ej-section-title,
  .aw-ej-ms-name,
  .aw-ej-ms-desc,
  .aw-ej-entry-note,
  .aw-ej-entry-meta,
  .aw-ej-filter-count,
  .aw-ej-status {
    color: inherit;
  }
  .aw-ej-badge--on {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ej-stamp-chip {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
  }
  dialog.aw-ej-dialog input.aw-ej-note-input,
  dialog.aw-ej-dialog input.aw-ej-search-input {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid ButtonText;
  }
  dialog.aw-ej-dialog input.aw-ej-note-input::placeholder,
  dialog.aw-ej-dialog input.aw-ej-search-input::placeholder {
    color: GrayText;
  }
  .aw-ej-trigger,
  .aw-ej-trigger:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-search-clear,
  dialog.aw-ej-dialog button.aw-ej-search-clear:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-filter-btn,
  dialog.aw-ej-dialog button.aw-ej-filter-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-pin-btn,
  dialog.aw-ej-dialog button.aw-ej-pin-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-del-btn,
  dialog.aw-ej-dialog button.aw-ej-del-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-log-btn,
  dialog.aw-ej-dialog button.aw-ej-log-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn,
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn:hover:not(:disabled),
  .aw-ej-primary,
  .aw-ej-primary:hover:not(:disabled),
  .aw-ej-secondary,
  .aw-ej-secondary:hover:not(:disabled),
  .aw-ej-close,
  .aw-ej-close:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ej-trigger:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-search-clear:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-filter-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-pin-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-del-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-log-btn:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn:hover:not(:disabled),
  .aw-ej-primary:hover:not(:disabled),
  .aw-ej-secondary:hover:not(:disabled),
  .aw-ej-close:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-ej-trigger:disabled,
  .aw-ej-trigger:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-search-clear:disabled,
  dialog.aw-ej-dialog button.aw-ej-search-clear:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-filter-btn:disabled,
  dialog.aw-ej-dialog button.aw-ej-filter-btn:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-pin-btn:disabled,
  dialog.aw-ej-dialog button.aw-ej-pin-btn:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-del-btn:disabled,
  dialog.aw-ej-dialog button.aw-ej-del-btn:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-log-btn:disabled,
  dialog.aw-ej-dialog button.aw-ej-log-btn:disabled:hover,
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn:disabled,
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn:disabled:hover,
  .aw-ej-primary:disabled,
  .aw-ej-primary:disabled:hover,
  .aw-ej-secondary:disabled,
  .aw-ej-secondary:disabled:hover,
  .aw-ej-close:disabled,
  .aw-ej-close:disabled:hover {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  dialog.aw-ej-dialog button.aw-ej-filter-btn[aria-pressed="true"],
  dialog.aw-ej-dialog button.aw-ej-filter-btn[aria-pressed="true"]:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-filter-btn[aria-pressed="true"]:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-pin-btn[aria-pressed="true"],
  dialog.aw-ej-dialog button.aw-ej-pin-btn[aria-pressed="true"]:hover:not(:disabled),
  dialog.aw-ej-dialog button.aw-ej-pin-btn[aria-pressed="true"]:focus-visible {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ej-trigger:focus-visible,
  dialog.aw-ej-dialog input.aw-ej-note-input:focus-visible,
  dialog.aw-ej-dialog input.aw-ej-search-input:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-search-clear:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-filter-btn:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-pin-btn:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-del-btn:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-log-btn:focus-visible,
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn:focus-visible,
  .aw-ej-primary:focus-visible,
  .aw-ej-secondary:focus-visible,
  .aw-ej-close:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ej-trigger,
  .aw-ej-close,
  .aw-ej-primary,
  .aw-ej-secondary,
  dialog.aw-ej-dialog button.aw-ej-search-clear,
  dialog.aw-ej-dialog button.aw-ej-filter-btn,
  dialog.aw-ej-dialog button.aw-ej-pin-btn,
  dialog.aw-ej-dialog button.aw-ej-log-btn,
  dialog.aw-ej-dialog button.aw-ej-copy-log-btn {
    transition: none;
  }
}
`;function Q(e){if(typeof e==`function`)try{e()}catch{}}function ve(e){if(!e?.head||typeof e.createElement!=`function`)return()=>{};let t=!1;try{let n=Z.get(e)??0;if(Z.set(e,n+1),t=!0,!(typeof e.getElementById==`function`&&e.getElementById(X))){let t=e.createElement(`style`);t.id=X,t.textContent=_e,e.head.appendChild(t)}}catch{}return()=>{if(t){t=!1;try{let t=Math.max(0,(Z.get(e)??1)-1);t===0?(Z.delete(e),(typeof e.getElementById==`function`?e.getElementById(X):null)?.remove?.()):Z.set(e,t)}catch{}}}}function $(e){try{let t=e?.readCurrentView?.(),n=e?.readLiveView?.(),r=n?.pos??t?.pos??{ts0:0,s:0,u:0,h:0},i=typeof t?.mode==`string`?t.mode:`walk`,a=typeof t?.timeS==`number`&&Number.isFinite(t.timeS)?t.timeS:0,o=n?.look??t?.look;return{pos:r,mode:i,timeS:a,look:Array.isArray(o)&&o.length>=2?[o[0],o[1]]:[0,0]}}catch{return{pos:{ts0:0,s:0,u:0,h:0},mode:`walk`,timeS:0,look:[0,0]}}}function ye(e,t){if(!e?.body||typeof e.createElement!=`function`)return null;try{let n=ve(e),r=[],i=e.createElement(`div`);i.className=`aw-ej-host`,i.dataset.panel=`expedition-journal`;let a=e.createElement(`button`);a.type=`button`,a.className=`aw-ej-trigger`,a.setAttribute(`aria-haspopup`,`dialog`),a.setAttribute(`aria-controls`,pe),a.setAttribute(`aria-expanded`,`false`),a.setAttribute(`aria-keyshortcuts`,y),a.textContent=`Journal · 0/${N.length}`,a.addEventListener(`click`,t.onToggleOpen),r.push(()=>a.removeEventListener(`click`,t.onToggleOpen));let o=e.createElement(`dialog`);o.id=pe,o.className=`aw-ej-dialog`,o.setAttribute(`aria-label`,`Expedition Journal`);let s=e.createElement(`div`);s.className=`aw-ej-head`;let c=e.createElement(`h2`);c.className=`aw-ej-title`,c.textContent=`Expedition Journal & Odometer`;let l=e.createElement(`button`);l.type=`button`,l.className=`aw-ej-close`,l.setAttribute(`aria-label`,`Close Expedition Journal`),l.textContent=`Close`,l.addEventListener(`click`,t.onClose),r.push(()=>l.removeEventListener(`click`,t.onClose)),s.appendChild(c),s.appendChild(l),o.appendChild(s);let u=e.createElement(`div`);u.className=`aw-ej-stamp-bar`,u.dataset.journalStamp=`bar`;let d=e.createElement(`span`);d.className=`aw-ej-stamp-chip aw-ej-stamp-chip--gen`,d.dataset.journalStamp=`generator`,d.textContent=`ring-v1`;let f=e.createElement(`span`);f.className=`aw-ej-stamp-chip`,f.dataset.journalStamp=`habitat`,f.textContent=`Ringworld`;let p=e.createElement(`span`);p.className=`aw-ej-stamp-chip aw-ej-stamp-chip--strip`,p.dataset.journalStamp=`strip`,p.hidden=!0,u.appendChild(d),u.appendChild(f),u.appendChild(p),o.appendChild(u);let m=e.createElement(`div`);m.className=`aw-ej-grid`;let h=(t,n,r)=>{let i=e.createElement(`div`);i.className=`aw-ej-stat`,i.dataset.stat=t;let a=e.createElement(`span`);a.className=`aw-ej-stat-k`,a.textContent=n;let o=e.createElement(`span`);return o.className=`aw-ej-stat-v`,o.dataset.value=t,o.textContent=r,i.appendChild(a),i.appendChild(o),m.appendChild(i),{box:i,val:o}},g=h(`walk`,`Walk Distance`,`0 m`),_=h(`flight`,`Flight Distance`,`0 m`),v=h(`altitude`,`Peak Altitude`,`0 m`),ee=h(`speed`,`Peak Speed`,`0.0 m/s`),b=h(`time`,`Time Exploring`,`0s`),x=h(`gravity`,`Min Gravity`,`—`);x.box.hidden=!0,o.appendChild(m);let S=e.createElement(`h3`);S.className=`aw-ej-section-title`,S.textContent=`Field Log Entries`,o.appendChild(S);let C=e.createElement(`form`);C.className=`aw-ej-entry-form`;let w=e.createElement(`input`);w.type=`text`,w.className=`aw-ej-note-input`,w.dataset.input=`entry-note`,w.setAttribute(`aria-label`,`Expedition log note`),w.setAttribute(`placeholder`,`Add field note (optional)...`),w.maxLength=240;let T=e.createElement(`button`);T.type=`submit`,T.className=`aw-ej-log-btn`,T.dataset.action=`add-entry`,T.textContent=`Log Entry`;let E=e=>{e.preventDefault();let n=w.value;w.value=``,t.onAddEntry(n)};C.addEventListener(`submit`,E),r.push(()=>C.removeEventListener(`submit`,E)),C.appendChild(w),C.appendChild(T),o.appendChild(C);let D=e.createElement(`div`);D.className=`aw-ej-search-row`;let O=e.createElement(`input`);O.type=`search`,O.className=`aw-ej-search-input`,O.dataset.input=`entry-search`,O.setAttribute(`role`,`searchbox`),O.setAttribute(`aria-label`,`Search journal entries`),O.setAttribute(`placeholder`,`Search notes, worlds, generators, or strips...`);let te=()=>t.onSearchChange(O.value);O.addEventListener(`input`,te),r.push(()=>O.removeEventListener(`input`,te));let k=e.createElement(`button`);k.type=`button`,k.className=`aw-ej-search-clear`,k.dataset.action=`clear-search`,k.setAttribute(`aria-label`,`Clear search`),k.textContent=`Clear`,k.hidden=!0;let A=()=>{O.value=``,t.onSearchChange(``),Q(()=>O.focus?.())};k.addEventListener(`click`,A),r.push(()=>k.removeEventListener(`click`,A)),D.appendChild(O),D.appendChild(k),o.appendChild(D);let j=e.createElement(`div`);j.className=`aw-ej-filter-row`;let M=e.createElement(`div`);M.className=`aw-ej-filter-group`,M.setAttribute(`role`,`group`),M.setAttribute(`aria-label`,`Filter journal entries`);let P=[{id:`all`,label:`All`},{id:`open-ring`,label:`Open Ring`},{id:`oneill`,label:`O'Neill`},{id:`pinned`,label:`Bookmarks`,ariaLabel:`Bookmarks (pinned entries)`},{id:`this-world`,label:`This World`}],F=new Map;for(let n of P){let i=e.createElement(`button`);i.type=`button`,i.className=`aw-ej-filter-btn`,i.dataset.filter=n.id,i.setAttribute(`aria-pressed`,n.id===`all`?`true`:`false`),n.ariaLabel&&i.setAttribute(`aria-label`,n.ariaLabel),i.textContent=n.label;let a=()=>t.onFilterChange(n.id);i.addEventListener(`click`,a),r.push(()=>i.removeEventListener(`click`,a)),F.set(n.id,i),M.appendChild(i)}let I=e.createElement(`span`);I.className=`aw-ej-filter-count`,I.dataset.journalCount=`entries`,I.setAttribute(`aria-live`,`polite`),I.textContent=`0 entries`,j.appendChild(M),j.appendChild(I),o.appendChild(j);let L=e.createElement(`ul`);L.className=`aw-ej-entry-list`,L.dataset.journalEntries=`list`,L.hidden=!0;let R=e=>{let n=e.target?.closest?.(`button[data-action]`);if(!n)return;let r=n.dataset.entryId;r&&(n.dataset.action===`toggle-pin`?t.onTogglePin(r):n.dataset.action===`delete-entry`&&t.onDeleteEntry(r))};L.addEventListener(`click`,R),r.push(()=>L.removeEventListener(`click`,R)),o.appendChild(L);let z=e.createElement(`p`);z.className=`aw-ej-empty`,z.dataset.journalEmpty=`true`,z.textContent=`No entries logged yet. Click "Log Entry" to stamp your location.`,o.appendChild(z);let B=e.createElement(`h3`);B.className=`aw-ej-section-title`,B.textContent=`Journey Logbook Milestones`,o.appendChild(B);let V=e.createElement(`ul`);V.className=`aw-ej-list`;let H=new Map;for(let t of N){let n=e.createElement(`li`);n.className=`aw-ej-milestone`,n.dataset.milestone=t.id;let r=e.createElement(`div`);r.className=`aw-ej-ms-text`;let i=e.createElement(`span`);i.className=`aw-ej-ms-name`,i.textContent=t.label;let a=e.createElement(`span`);a.className=`aw-ej-ms-desc`,a.textContent=t.description,r.appendChild(i),r.appendChild(a);let o=e.createElement(`span`);o.className=`aw-ej-badge`,o.textContent=`LOCKED`,H.set(t.id,o),n.appendChild(r),n.appendChild(o),V.appendChild(n)}o.appendChild(V);let U=e.createElement(`div`);U.className=`aw-ej-actions`;let W=e.createElement(`button`);W.type=`button`,W.className=`aw-ej-secondary`,W.dataset.action=`reset-journal`,W.textContent=`Reset Logbook`,W.addEventListener(`click`,t.onReset),r.push(()=>W.removeEventListener(`click`,t.onReset));let G=e.createElement(`button`);G.type=`button`,G.className=`aw-ej-copy-log-btn`,G.dataset.action=`copy-markdown-log`,G.textContent=`Copy Markdown Log`,G.addEventListener(`click`,t.onCopyMarkdownLog),r.push(()=>G.removeEventListener(`click`,t.onCopyMarkdownLog));let K=e.createElement(`button`);K.type=`button`,K.className=`aw-ej-primary`,K.dataset.action=`copy-travelogue`,K.textContent=`Copy Travelogue`,K.addEventListener(`click`,t.onCopy),r.push(()=>K.removeEventListener(`click`,t.onCopy)),U.appendChild(W),U.appendChild(G),U.appendChild(K),o.appendChild(U);let q=e.createElement(`p`);q.className=`aw-ej-status`,q.setAttribute(`role`,`status`),q.setAttribute(`aria-live`,`polite`),q.dataset.status=`journal`,o.appendChild(q);let J=e=>{e.preventDefault(),t.onClose()},Y=()=>{o.open||t.onClose()};o.addEventListener(`cancel`,J),o.addEventListener(`close`,Y),r.push(()=>o.removeEventListener(`cancel`,J)),r.push(()=>o.removeEventListener(`close`,Y));let ne=e=>{e.code!==`Escape`&&e.stopPropagation()};return o.addEventListener(`keydown`,ne),r.push(()=>o.removeEventListener(`keydown`,ne)),i.appendChild(a),i.appendChild(o),e.body.appendChild(i),{host:i,trigger:a,dialog:o,stampGenEl:d,stampHabitatEl:f,stampStripEl:p,walkEl:g.val,flightEl:_.val,altEl:v.val,speedEl:ee.val,timeEl:b.val,gravCard:x.box,gravEl:x.val,noteInput:w,searchInput:O,searchClearBtn:k,filterButtons:F,filterCountEl:I,entryListEl:L,entryEmptyEl:z,copyLogBtn:G,milestoneBadges:H,statusEl:q,remove(){for(let e of r)Q(e);F.clear(),H.clear(),Q(()=>{o.open&&(typeof o.close==`function`?o.close():o.removeAttribute(`open`))}),Q(()=>i.remove()),Q(n)}}}catch{return null}}function be(e,t={}){let n=t&&typeof t==`object`?t:{},a=n.doc??(typeof document<`u`?document:void 0),o=n.win??(typeof window<`u`?window:void 0),s=n.storage===void 0?(()=>{try{return typeof localStorage<`u`?localStorage:null}catch{return null}})():n.storage,u=typeof n.sampleMs==`number`&&n.sampleMs>=50?n.sampleMs:me,d=n.now??(()=>Date.now()),f=!1,p=!1,m=e?.spec,h=F(m),g=re(s),_=g.rings[h]??P(),v=[...g.entries??[]],y=`all`,x=``,S=0,C=null,w=null,E=!1,D=null,O=null,k=ee(),j=new WeakSet,M=null,I=()=>{D!==null&&(clearTimeout(D),D=null),E&&(E=!1,g={v:1,rings:{...g.rings,[h]:_},entries:v},ie(s,g))},L=()=>{E=!0,D===null&&typeof setTimeout==`function`&&(D=setTimeout(()=>{D=null,f||I()},he))},z=()=>{if(a&&typeof a.dispatchEvent==`function`)try{let e={active:!f,open:p,ringKey:h,record:_,entries:v,filter:y,searchQuery:x};typeof CustomEvent==`function`?a.dispatchEvent(new CustomEvent(b,{detail:e})):a.dispatchEvent({type:b,detail:e})}catch{}},W=()=>{if(!M||!a)return;M.searchInput.value!==x&&(M.searchInput.value=x),M.searchClearBtn.hidden=x.trim().length===0;for(let[e,t]of M.filterButtons.entries())t.setAttribute(`aria-pressed`,e===y?`true`:`false`);let e=U(v,y,h),t=U(v,y,h,x),n=x.trim();for(M.filterCountEl.textContent=n?`${t.length} of ${e.length} ${e.length===1?`entry`:`entries`}`:`${t.length} ${t.length===1?`entry`:`entries`}`;M.entryListEl.firstChild;)M.entryListEl.removeChild(M.entryListEl.firstChild);if(t.length===0)M.entryListEl.hidden=!0,M.entryEmptyEl.hidden=!1,M.entryEmptyEl.textContent=n?`No entries match "${n}". Try a different term or clear the search.`:y===`pinned`?`No bookmarked entries yet. Star an entry to bookmark it.`:y===`open-ring`?`No Open Ring entries logged yet.`:y===`oneill`?`No O'Neill cylinder entries logged yet.`:y===`this-world`?`No entries logged on this world yet.`:`No entries logged yet. Click "Log Entry" to stamp your location.`;else{M.entryListEl.hidden=!1,M.entryEmptyEl.hidden=!0;for(let e of t){let t=a.createElement(`li`);t.className=`aw-ej-entry-item`,t.dataset.entryId=e.id;let n=a.createElement(`div`);n.className=`aw-ej-entry-body`;let r=a.createElement(`span`);r.className=`aw-ej-entry-note`,r.textContent=e.note,n.appendChild(r);let i=a.createElement(`div`);i.className=`aw-ej-entry-meta`;let o=a.createElement(`span`);o.className=`aw-ej-entry-tag`,o.textContent=`${e.worldName} · ${A(e.generator)} (${e.generator})`,i.appendChild(o);let s=a.createElement(`span`);s.className=`aw-ej-entry-tag`,s.textContent=e.stripLabel?`${e.habitatClass} · ${e.stripLabel}`:e.habitatClass,i.appendChild(s);let c=a.createElement(`span`);c.className=`aw-ej-entry-tag`;let l=e.gravityG===null?``:` · ${e.gravityG.toFixed(2)}g`;c.textContent=`${se(e.altitudeM)}${l} · s=${Math.round(e.posS)}m`,i.appendChild(c),n.appendChild(i);let u=a.createElement(`div`);u.className=`aw-ej-entry-btns`;let d=a.createElement(`button`);d.type=`button`,d.className=`aw-ej-pin-btn`,d.dataset.action=`toggle-pin`,d.dataset.entryId=e.id,d.setAttribute(`aria-pressed`,e.pinned?`true`:`false`),d.setAttribute(`aria-label`,e.pinned?`Unpin entry`:`Pin entry`),d.textContent=e.pinned?`★`:`☆`;let f=a.createElement(`button`);f.type=`button`,f.className=`aw-ej-del-btn`,f.dataset.action=`delete-entry`,f.dataset.entryId=e.id,f.setAttribute(`aria-label`,`Delete entry`),f.textContent=`×`,u.appendChild(d),u.appendChild(f),t.appendChild(n),t.appendChild(u),M.entryListEl.appendChild(t)}}},K=()=>{if(!M)return;let t=Object.keys(_.milestones).length;M.trigger.textContent=`Journal · ${t}/${N.length}`,M.trigger.setAttribute(`aria-expanded`,p?`true`:`false`);let n=m??e?.spec,r=$(e),i=R(n);M.stampGenEl.dataset.generatorId=i,M.stampGenEl.textContent=`${A(i)} · ${i}`,M.stampHabitatEl.textContent=B(n);let a=V(n,r.pos);M.stampStripEl.hidden=a===null,M.stampStripEl.textContent=a??``,M.walkEl.textContent=ae(_.walkDistanceM),M.flightEl.textContent=ae(_.flightDistanceM),M.altEl.textContent=`${Math.round(_.peakAltitudeM)} m`,M.speedEl.textContent=`${_.peakSpeedMps.toFixed(1)} m/s`,M.timeEl.textContent=oe(_.timeExploringS);let o=n?.ends===`caps`;M.gravCard.hidden=!o,M.gravEl.textContent=_.minGravityG===null?`1.00 g`:`${_.minGravityG.toFixed(2)} g`;for(let e of N){let t=M.milestoneBadges.get(e.id);if(!t)continue;let n=_.milestones[e.id]!==void 0;t.textContent=n?`UNLOCKED`:`LOCKED`,t.className=n?`aw-ej-badge aw-ej-badge--on`:`aw-ej-badge`}W()},J=e=>{if(f)return;let t=!!e;if(p!==t){if(p=t,M){if(p){if(K(),typeof M.dialog.showModal==`function`)try{M.dialog.open||M.dialog.showModal()}catch{M.dialog.setAttribute(`open`,``)}else M.dialog.setAttribute(`open`,``)}else M.dialog.open&&(typeof M.dialog.close==`function`?M.dialog.close():M.dialog.removeAttribute(`open`)),ue(a)||Q(()=>M?.trigger.focus?.());M.trigger.setAttribute(`aria-expanded`,p?`true`:`false`)}z()}},Y=(t=d())=>{if(f)return _;let n=m??e?.spec;if(!n)return _;let{pos:r,mode:i,timeS:a}=$(e),o=w===null?0:Math.max(0,(t-w)/1e3),{next:s,newlyUnlocked:l}=G(_,{spec:n,prevPos:C,pos:r,mode:i,dtS:o,timeS:a,nowMs:t});return C=r,w=t,s!==_&&(_=s,L(),K(),l.length>0&&Q(()=>c.event(`expedition-journal.milestone`,{count:l.length}))),_},X=()=>{let t=T(o?.location?.origin);if(m&&e?.address)try{let n=$(e),a=r(m,e.address,{pos:n.pos,look:n.look,timeS:n.timeS});return`${t}${i(a)}`}catch{}let n=typeof o?.location?.pathname==`string`?o.location.pathname:`/`;return`${t}${n.startsWith(`/`)&&!n.startsWith(`//`)?n:`/`}${typeof o?.location?.search==`string`?o.location.search:``}`},pe=async e=>{if(typeof n.copyText==`function`)await n.copyText(e);else if(typeof navigator?.clipboard?.writeText==`function`)await navigator.clipboard.writeText(e);else if(a?.body&&typeof a.createElement==`function`&&typeof a.execCommand==`function`){let t=a.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,a.body.appendChild(t);try{if(t.select(),!a.execCommand(`copy`))throw Error(`execCommand copy failed`)}finally{t.remove()}}else throw Error(`clipboard unavailable`)},Z=(t,n=d())=>{if(f)return null;let r=m??e?.spec;if(!r)return null;let i=$(e),a=r.name||e?.address?.ring||`Arcward Ring`;S+=1;let o=H({spec:r,pos:i.pos,mode:i.mode,note:t,worldName:a,deepLinkUrl:X(),nowMs:n,id:`ej-${Math.trunc(n).toString(36)}-${S.toString(36)}`});if(v=[o,...v].slice(0,100),E=!0,I(),K(),M){let e=o.stripLabel?` (${o.stripLabel})`:``;M.statusEl.textContent=`Logged entry on ${o.generator}${e}.`}return z(),o},_e=e=>{if(f)return!1;let t=!1,n=!1;return v=v.map(r=>r.id===e?(t=!0,n=!r.pinned,{...r,pinned:n}):r),t?(E=!0,I(),K(),M&&(M.statusEl.textContent=n?`Entry pinned.`:`Entry unpinned.`),z(),!0):!1},ve=e=>{if(f)return!1;let t=v.filter(t=>t.id!==e);return t.length!==v.length&&(v=t,E=!0,I(),K(),M&&(M.statusEl.textContent=`Entry removed from journal.`),z(),!0)},be=e=>{f||te.includes(e)&&(y=e,K(),z())},xe=e=>{f||(x=typeof e==`string`?e:``,W(),z())},Se=()=>{let t=(m??e?.spec)?.name||e?.address?.ring||`Arcward Ring`;return le({entries:U(v,y,h,x),filter:y,worldName:t,query:x})},Ce=async()=>{if(f)return null;Y();let t=m??e?.spec,n=$(e),r=ce({worldName:t?.name||e?.address?.ring||`Arcward Ring`,isCylinder:t?.ends===`caps`,record:_,deepLinkUrl:X(),generator:R(t),habitatClass:B(t),stripLabel:V(t,n.pos)});try{return await pe(r),f?null:(M&&(M.statusEl.textContent=`Copied Markdown travelogue to clipboard.`),Q(()=>c.event(`expedition-journal.copy`,{milestones:Object.keys(_.milestones).length})),r)}catch{return!f&&M&&(M.statusEl.textContent=`Could not copy travelogue to clipboard.`),null}},we=async()=>{if(f)return null;let e=U(v,y,h,x),t=Se();try{if(await pe(t),f)return null;let n=y===`pinned`?`Pinned`:y===`open-ring`?`Open Ring`:y===`oneill`?`O'Neill`:y===`this-world`?`This World`:`All`;return M&&(M.statusEl.textContent=`Copied ${e.length} ${e.length===1?`entry`:`entries`} (${n}) as Markdown.`,M.copyLogBtn.textContent=`Copied Markdown!`,O!==null&&(clearTimeout(O),O=null),typeof setTimeout==`function`&&(O=setTimeout(()=>{O=null,!f&&M&&(M.copyLogBtn.textContent=`Copy Markdown Log`)},ge))),Q(()=>c.event(`expedition-journal.copy_log`,{count:e.length,filter:y,hasQuery:x.trim().length>0})),t}catch{return!f&&M&&(M.statusEl.textContent=`Could not copy Markdown log to clipboard.`),null}},Te=()=>{f||(_=P(),C=null,w=null,E=!0,I(),K(),M&&(M.statusEl.textContent=`Logbook reset for this ring.`),z())};a&&(M=ye(a,{onToggleOpen:()=>J(!p),onClose:()=>J(!1),onCopy:()=>{Ce()},onCopyMarkdownLog:()=>{we()},onReset:()=>Te(),onAddEntry:e=>{Z(e)},onSearchChange:e=>xe(e),onFilterChange:e=>be(e),onTogglePin:e=>{_e(e)},onDeleteEntry:e=>{ve(e)}}));let Ee=e=>{if(f||!e||j.has(e))return;j.add(e);let t=d(),n=e.detail,r=k.evaluate(e.type,n,t);r&&(Z(r.note,t),Q(()=>c.event(`expedition-journal.live_milestone`,{category:r.category,key:r.key})))};for(let e of l)a?.addEventListener?.(e,Ee),o?.addEventListener?.(e,Ee);let De=typeof e?.onRingChange==`function`?e.onRingChange(e=>{!f&&e?.spec&&(I(),k.reset(),m=e.spec,h=F(m),g=re(s),_=g.rings[h]??P(),v=[...ne(v,g.entries??[])],C=null,w=null,K(),z())}):void 0,Oe=e=>{if(f||e.storageArea!=null&&s!=null&&e.storageArea!==s||e.key!==null&&e.key!==`arcward.journal.v1`)return;let t=re(s),n=t.rings[h],r=!1;n&&(_=q(_,n),r=!0),t.entries&&t.entries.length>0&&(v=[...ne(v,t.entries)],r=!0),r&&(g={v:1,rings:{...t.rings,[h]:_},entries:v},K(),z())};o?.addEventListener(`storage`,Oe);let ke=()=>{f||I()};o?.addEventListener(`pagehide`,ke);let Ae=e=>{!f&&a&&(p&&fe(e,a,M?.dialog??null)?(e.preventDefault(),J(!1)):de(e,a)||(e.preventDefault(),J(!p)))};o?.addEventListener(`keydown`,Ae,!0);let je=typeof setInterval==`function`?setInterval(()=>{f||Y()},u):null;return Y(),K(),z(),{get open(){return p},get record(){return _},get ringKey(){return h},get entries(){return v},get filter(){return y},get searchQuery(){return x},setOpen:J,sampleNow:Y,addEntry:Z,togglePin:_e,removeEntry:ve,setFilter:be,setSearchQuery:xe,getMarkdownLogText:Se,copyTravelogue:Ce,copyMarkdownLog:we,resetRecord:Te,stop(){if(!f){if(f=!0,p=!1,je!==null&&Q(()=>clearInterval(je)),O!==null){let e=O;O=null,Q(()=>clearTimeout(e))}I(),k.reset();for(let e of l)Q(()=>a?.removeEventListener?.(e,Ee)),Q(()=>o?.removeEventListener?.(e,Ee));Q(De),Q(()=>o?.removeEventListener(`storage`,Oe)),Q(()=>o?.removeEventListener(`pagehide`,ke)),Q(()=>o?.removeEventListener(`keydown`,Ae,!0)),Q(()=>M?.remove()),M=null,z()}}}}export{be as attachExpeditionJournal};