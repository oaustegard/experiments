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
import{Gn as e,H as t,Kn as n,P as r,R as i,W as a,Wn as o,st as s,un as c}from"./frame-yield-Ci6ZZjFz.js";import{St as l,bt as u,xt as d}from"./src-DlZtHt8e.js";import{Gt as f,Kt as p,Ut as m,Wt as h}from"./src-B7L4aCzj.js";import{Ct as g,St as _,Tt as v,wt as y}from"./src-BAAQ4ZW8.js";var b=Object.freeze({"alpine-fjord-v1":Object.freeze({generator:`alpine-fjord-v1`,biomeName:`Alpine Fjord`,paletteName:`Granite Gale Shelter`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Brace granite stone walls against katabatic gusts; seal with roof slate.`}),"archipelago-v1":Object.freeze({generator:`archipelago-v1`,biomeName:`Volcanic Archipelago`,paletteName:`Basalt Tide Pavilion`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:90,starterKit:Object.freeze([`timber-beam`,`roof-slate`,`shelter-beacon`]),materialHint:`Elevate timber beams above storm surge; anchor hearth beacon on basalt shelf.`}),"badlands-hoodoos-v1":Object.freeze({generator:`badlands-hoodoos-v1`,biomeName:`Badlands Hoodoos`,paletteName:`Ochre Thermal Bastion`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Thick stone walls buffer desert thermal swings; shade under roof slate.`}),"basalt-columns-v1":Object.freeze({generator:`basalt-columns-v1`,biomeName:`Basalt Columns`,paletteName:`Hex-Column Strut Deck`,recommendedMaterial:`stone`,recommendedPart:`alloy-strut`,recommendedYawDeg:0,starterKit:Object.freeze([`alloy-strut`,`stone-wall`,`roof-slate`]),materialHint:`Level hex-basalt ledges with alloy struts before raising stone shelter walls.`}),"bioluminescent-fjords-v1":Object.freeze({generator:`bioluminescent-fjords-v1`,biomeName:`Bioluminescent Fjords`,paletteName:`Fjord Phosphor Beacon`,recommendedMaterial:`stone`,recommendedPart:`shelter-beacon`,recommendedYawDeg:0,starterKit:Object.freeze([`shelter-beacon`,`stone-wall`,`roof-slate`]),materialHint:`Anchor stone walls along luminous fjord ledges; place beacon for glacial night.`}),"braided-delta-v1":Object.freeze({generator:`braided-delta-v1`,biomeName:`Braided Delta`,paletteName:`Gravel-Bar Timber Frame`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:90,starterKit:Object.freeze([`timber-beam`,`alloy-strut`,`roof-slate`]),materialHint:`Frame lightweight timber beams on dry gravel bars above shifting silt channels.`}),"canyon-rift-v1":Object.freeze({generator:`canyon-rift-v1`,biomeName:`Canyon Rift`,paletteName:`Redrock Leeward Keep`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:90,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`alloy-strut`]),materialHint:`Tuck stone walls into leeward canyon benches; roof slate shields against rockfall.`}),"cloud-forest-v1":Object.freeze({generator:`cloud-forest-v1`,biomeName:`Cloud Forest`,paletteName:`Highland Mist Roofline`,recommendedMaterial:`timber`,recommendedPart:`roof-slate`,recommendedYawDeg:0,starterKit:Object.freeze([`roof-slate`,`timber-beam`,`shelter-beacon`]),materialHint:`Pair timber beams with pitched roof slate to shed constant highland mist.`}),"coral-atoll-v1":Object.freeze({generator:`coral-atoll-v1`,biomeName:`Coral Atoll`,paletteName:`Lagoon Breezeway Deck`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:0,starterKit:Object.freeze([`timber-beam`,`roof-slate`,`shelter-beacon`]),materialHint:`Build ventilated timber shelters on inner lagoon cays above high tide.`}),"desert-dunes-v1":Object.freeze({generator:`desert-dunes-v1`,biomeName:`Desert Dunes`,paletteName:`Dune Windbreak Vault`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:90,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Enclose stone walls tight against drifting sand; anchor beacon for night cold.`}),"fist-of-god-v1":Object.freeze({generator:`fist-of-god-v1`,biomeName:`Fist of God Spire`,paletteName:`High-Altitude Pressurized Pod`,recommendedMaterial:`composite`,recommendedPart:`shelter-beacon`,recommendedYawDeg:0,starterKit:Object.freeze([`shelter-beacon`,`alloy-strut`,`stone-wall`]),materialHint:`Composite shelter beacons withstand thin-air pressure drops on spire slopes.`}),"glacial-icecap-v1":Object.freeze({generator:`glacial-icecap-v1`,biomeName:`Glacial Icecap`,paletteName:`Cryo Hearth Refuge`,recommendedMaterial:`composite`,recommendedPart:`shelter-beacon`,recommendedYawDeg:0,starterKit:Object.freeze([`shelter-beacon`,`stone-wall`,`roof-slate`]),materialHint:`Close 4 stone walls + roof slate + hearth beacon immediately for cryo-warmth.`}),"glacial-lagoons-v1":Object.freeze({generator:`glacial-lagoons-v1`,biomeName:`Glacial Lagoons`,paletteName:`Moraine Hearth Outpost`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`shelter-beacon`,`roof-slate`]),materialHint:`Build on moraine ridges above meltwater bays; add hearth beacon against chill.`}),"karst-towers-v1":Object.freeze({generator:`karst-towers-v1`,biomeName:`Karst Towers`,paletteName:`Limestone Saddle Cantilever`,recommendedMaterial:`stone`,recommendedPart:`alloy-strut`,recommendedYawDeg:90,starterKit:Object.freeze([`alloy-strut`,`stone-wall`,`roof-slate`]),materialHint:`Brace steep limestone saddles with alloy struts and sheltered stone bays.`}),"limestone-cenotes-v1":Object.freeze({generator:`limestone-cenotes-v1`,biomeName:`Limestone Cenotes`,paletteName:`Travertine Rim Terrace`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`timber-beam`,`roof-slate`]),materialHint:`Set travertine stone piers along sinkhole rims; elevate timber decks above mist.`}),"mangrove-deltas-v1":Object.freeze({generator:`mangrove-deltas-v1`,biomeName:`Mangrove Deltas`,paletteName:`Root-Shelf Stilt Lodge`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:90,starterKit:Object.freeze([`timber-beam`,`roof-slate`,`shelter-beacon`]),materialHint:`Raise timber beams on root-shelf pilings; keep hearth beacon above brackish tide.`}),"mesa-buttes-v1":Object.freeze({generator:`mesa-buttes-v1`,biomeName:`Mesa Buttes`,paletteName:`Sandstone Plateau Keep`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Lock sandstone walls to flat plateau rims; roof slate breaks plateau crosswinds.`}),"obsidian-steppes-v1":Object.freeze({generator:`obsidian-steppes-v1`,biomeName:`Obsidian Steppes`,paletteName:`Ash-Steppe Basalt Fort`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:90,starterKit:Object.freeze([`stone-wall`,`shelter-beacon`,`roof-slate`]),materialHint:`Anchor wind-braced stone walls into volcanic flats; beacon cuts ash-steppe gusts.`}),"oneill-banded-v1":Object.freeze({generator:`oneill-banded-v1`,biomeName:`O'Neill Banded Cylinder`,paletteName:`3L+3W Land-Strip Module`,recommendedMaterial:`composite`,recommendedPart:`shelter-beacon`,recommendedYawDeg:0,starterKit:Object.freeze([`shelter-beacon`,`alloy-strut`,`stone-wall`]),materialHint:`Anchor foundations strictly on 3L+3W Land Strips — glass window bays are protected.`}),"oneill-habitat-v1":Object.freeze({generator:`oneill-habitat-v1`,biomeName:`O'Neill Habitat Cylinder`,paletteName:`Hull-Terrace Timber Pavilion`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:0,starterKit:Object.freeze([`timber-beam`,`roof-slate`,`shelter-beacon`]),materialHint:`Mild cylinder weather favors timber pavilions anchored along full-hull terraces.`}),"redwood-calderas-v1":Object.freeze({generator:`redwood-calderas-v1`,biomeName:`Redwood Calderas`,paletteName:`Caldera Cedar Lodge`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:0,starterKit:Object.freeze([`timber-beam`,`roof-slate`,`shelter-beacon`]),materialHint:`Frame timber shelters under sheltered mist-basin canopies; seal with roof slate.`}),"ring-v1":Object.freeze({generator:`ring-v1`,biomeName:`Arcward Ringworld`,paletteName:`Classic Stone Hearth`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Combine 3+ stone walls, roof slate, and a hearth beacon for full shelter warmth.`}),"salt-flats-v1":Object.freeze({generator:`salt-flats-v1`,biomeName:`Salt Flats`,paletteName:`Playa Glare Shade Canopy`,recommendedMaterial:`composite`,recommendedPart:`roof-slate`,recommendedYawDeg:0,starterKit:Object.freeze([`roof-slate`,`alloy-strut`,`stone-wall`]),materialHint:`Roof slate shades relentless playa glare; stake stone walls on firm crust.`}),"sea-stacks-v1":Object.freeze({generator:`sea-stacks-v1`,biomeName:`Sea Stacks`,paletteName:`Spray-Clad Basalt Watch`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:90,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Anchor basalt stone walls above tidal spray; lock roof slate against coastal gales.`}),"terraced-garden-v1":Object.freeze({generator:`terraced-garden-v1`,biomeName:`Terraced Garden`,paletteName:`Contour Pergola Frame`,recommendedMaterial:`timber`,recommendedPart:`timber-beam`,recommendedYawDeg:0,starterKit:Object.freeze([`timber-beam`,`alloy-strut`,`roof-slate`]),materialHint:`Alloy struts and timber beams integrate cleanly across irrigated contour benches.`}),"volcanic-caldera-v1":Object.freeze({generator:`volcanic-caldera-v1`,biomeName:`Volcanic Caldera`,paletteName:`Ashfall Basalt Sanctuary`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Basalt stone walls and slate roofs resist ashfall along caldera rim ridges.`})});Object.freeze(Object.keys(b));var x=128;function S(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function C(e){return e?e.charAt(0).toUpperCase()+e.slice(1).toLowerCase():``}function w(e){let t=e.trim().replace(/-v\d+$/i,``).split(/[^a-zA-Z0-9]+/).filter(e=>e.length>0);return t.length===0?`Ring Sector`:t.map(C).join(` `)}function T(e){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:null;if(typeof t?.generator==`string`){let e=S(t.generator).trim().slice(0,x);if(e.length>0)return e}return t?.ends===`caps`?(typeof t.bands==`number`&&Number.isFinite(t.bands)?Math.floor(t.bands):0)>=2?`oneill-banded-v1`:`oneill-habitat-v1`:`ring-v1`}function E(e){let t=T(e),n=t.toLowerCase();if(Object.hasOwn(b,n)){let e=b[n];if(e)return e}let r=w(t);return{generator:t,biomeName:r,paletteName:`${r} Field Kit`,recommendedMaterial:`stone`,recommendedPart:`stone-wall`,recommendedYawDeg:0,starterKit:Object.freeze([`stone-wall`,`roof-slate`,`shelter-beacon`]),materialHint:`Anchor 3+ stone walls, roof slate, and a hearth beacon across ${r} terrain.`}}var D=`arcward:building-enclosure`,O=.015,k=6,A=24;function j(e,t){if(!e||typeof e!=`object`||!Number.isFinite(t)||t<=0)return 0;let r=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=o({ts0:r,s:i,u:0,h:0});if(Number.isFinite(a)){let e=n(a,t);return e===0?0:e}let s=t/64;if(!Number.isFinite(s)||s<=0)return 0;let c=n(n(r,s)*64+n(i,t),t);return c===0?0:c}function M(e){if(e?.ends!==`caps`)return 0;if(typeof e.bands==`number`&&Number.isFinite(e.bands)){let t=Math.floor(e.bands);if(t<2)return 0;let n=t%2==0?t:t*2;return Math.min(A,n)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?k:0}function N(e){let t=M(e);return t>=2?Math.floor(t/2):0}function ee(e,t){let n=N(e),r=typeof e?.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(n<=0||r<=0||!t)return{optionBPairs:n,landStripIndex:0,onOptionBWindow:!1,anchorLabel:e?.ends===`caps`&&n===0?`O'Neill Option A · Full Hull`:`Open Ring Terrain`};if(!Number.isFinite(t.ts0)||!Number.isFinite(t.s))return{optionBPairs:n,landStripIndex:1,onOptionBWindow:!1,anchorLabel:`O'Neill ${n}L+${n}W · Land Strip 1/${n}`};let i=j(t,r)/r*n,a=Math.floor(i)%n,o=P(e,t),s=a+1;return{optionBPairs:n,landStripIndex:s,onOptionBWindow:o,anchorLabel:o?`Glass Bay Protected (${n}L+${n}W) · Move to Land Strip ${s}/${n}`:`O'Neill ${n}L+${n}W · Land Strip ${s}/${n} Anchored`}}function P(e,t){let n=M(e);if(n<2||!t)return!1;let r=typeof e?.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(r<=0||!Number.isFinite(t.ts0)||!Number.isFinite(t.s))return!1;let i=j(t,r)/r*n;if(Math.floor(i)%n%2==1)return!0;let a=i-Math.floor(i);return a<O||a>.985}function F(e){return typeof e==`object`&&!!e&&typeof e.ts0==`number`&&Number.isFinite(e.ts0)&&typeof e.s==`number`&&Number.isFinite(e.s)&&typeof e.u==`number`&&Number.isFinite(e.u)&&typeof e.h==`number`&&Number.isFinite(e.h)}function te(e,t,n,r){if(!e||typeof e!=`object`||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0)return{valid:!1,onOptionBWindow:!1,reason:`No ring loaded`};let i=Number.isFinite(r)?Math.max(0,r):0;return i<=0||(Number.isFinite(n)?n:i)>=i?{valid:!1,onOptionBWindow:!1,reason:`Ring structure limit reached`}:t&&P(e,t)?{valid:!1,onOptionBWindow:!0,reason:`O'Neill glass window strip — move onto a solid Land Strip to build`}:{valid:!0,onOptionBWindow:!1,reason:`Ready to place`}}function I(e){return!Number.isFinite(e)||e<=0?0:Math.min(e,1)}function ne(t,n,r,i,a,o=!0){let s=Array.isArray(t)?t:[],c=typeof i==`string`?i:``,l=F(a)?a:null,u=F(n?.shelterCenter)?n.shelterCenter:null,d=!!(l&&P(r,l));if(!o||!r||!Number.isFinite(r.circumferenceM)||r.circumferenceM<=0||s.length===0)return{active:!!(o&&r),ringKey:c,sheltered:!1,enclosure:0,hearthWarmth:0,hasBeacon:!1,material:`stone`,wallCount:0,roofCount:0,nearbyParts:0,distanceToShelterM:0,onOptionBWindow:d};let f=r.circumferenceM,p=null;for(let e=0;e<s.length;e++){let t=s[e]?.pos;if(F(t)){p=t;break}}let m=l??u??p;if(!m)return{active:!0,ringKey:c,sheltered:!1,enclosure:0,hearthWarmth:0,hasBeacon:!1,material:`stone`,wallCount:0,roofCount:0,nearbyParts:0,distanceToShelterM:0,onOptionBWindow:d};let h=0,g=0,_=0,v=0,y=0,b=!1,x=0;for(let t=0;t<s.length;t++){let n=s[t];if(!n||!F(n.pos))continue;let r=e(m,n.pos,f),i=n.pos.u-m.u,a=Math.hypot(r,i);!Number.isFinite(a)||a>14||(x+=1,n.kind===`stone-wall`?(h+=1,v+=1):n.kind===`roof-slate`?(g+=1,v+=1):n.kind===`timber-beam`?_+=1:(n.kind===`shelter-beacon`&&(b=!0),y+=1))}let S=Math.min(1,h/4),C=Math.min(1,g/1),w=+!!b,T=d?0:I(S*.55+C*.35+w*.1),E=!d&&h>=3&&g>=1&&(b||h>=4),D=E?Math.max(.85,Math.round(T*1e3)/1e3):Math.round(T*1e3)/1e3,O=`stone`;_>v&&_>=y?O=`timber`:y>v&&y>_&&(O=`composite`);let k=d?0:I(Math.round(((b?.65:0)+(E?.35:D*.25))*1e3)/1e3),A=0;if(l&&u){let t=e(l,u,f),n=l.u-u.u,r=Math.hypot(t,n);A=Number.isFinite(r)?Math.round(r*10)/10:0}return{active:!0,ringKey:c,sheltered:E,enclosure:D,hearthWarmth:k,hasBeacon:b,material:O,wallCount:h,roofCount:g,nearbyParts:x,distanceToShelterM:A,onOptionBWindow:d}}var re=`arcward:building-render`,L=`arcward:building-audio-cue`,R=.55,z=.005,B=24,V=8e3;function H(e){return e>0?Math.min(e,1):0}function ie(e,t,n,r){return Number.isFinite(e)?e<=t?t:e>=n?n:e:r}function U(e,t,n){try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function ae(t,n,r,i){if(!t||typeof t!=`object`||!n||typeof n!=`object`||!Number.isFinite(i)||i<=0||!Number.isFinite(t.ts0)||!Number.isFinite(t.s)||!Number.isFinite(t.u)||!Number.isFinite(n.ts0)||!Number.isFinite(n.s)||!Number.isFinite(n.u))return 0;let a=e(n,t,i),o=t.u-n.u,s=Math.hypot(a,o);if(!Number.isFinite(s)||s<.05)return 0;let c=Number.isFinite(r)?r:0,l=ie((Math.cos(c)*o-Math.sin(c)*a)/Math.max(2,s),-1,1,0);return Object.is(l,-0)?0:l}function oe(t,n,r,i,a,o=d()){let s=Array.isArray(t)?t:[],c=r?.atmosphere?.density,l=ie(c??1,0,1.5,1),u=r?.circumferenceM??1,f=n?.sheltered===!0,p=typeof n?.wallCount==`number`&&Number.isFinite(n.wallCount)?Math.max(0,n.wallCount):0,m=typeof n?.roofCount==`number`&&Number.isFinite(n.roofCount)?Math.max(0,n.roofCount):0,h=0;f?h=1:s.length>0&&(h=H(Math.min(.7,p*.18+m*.25)));let g=0;if(l>z){let e=i&&Number.isFinite(i.h)?Math.max(0,i.h):0;g=H((.32+Math.min(.55,e/V))*Math.min(1,l))}let _=0;if(Number.isFinite(u)&&u>0){let t=typeof i==`object`&&!!i&&Number.isFinite(i.ts0)&&Number.isFinite(i.s)&&Number.isFinite(i.u)&&Number.isFinite(i.h);for(let n=0;n<s.length;n++){let r=s[n];if(r?.kind!==`shelter-beacon`)continue;if(!t||!i){_=.65;break}if(!r.pos||typeof r.pos!=`object`||!Number.isFinite(r.pos.ts0)||!Number.isFinite(r.pos.s)||!Number.isFinite(r.pos.u)||!Number.isFinite(r.pos.h))continue;let a=e(i,r.pos,u),o=r.pos.u-i.u,c=r.pos.h-i.h,l=Math.hypot(a,o,c);if(!Number.isFinite(l))continue;let d=H(1-l/B);d>_&&(_=d)}}return o.windStrength=g,o.shelterEnclosure=h,o.beaconWarmth=_,o.airDensity=l,o.mono=!!a,o}function se(e){return{kind:e.enclosed&&e.action===`place`?`building-shelter-enclosed`:e.action===`place`?`building-place`:`building-remove`,label:e.caption,direction:e.pan<-.2?`left`:e.pan>.2?`right`:`center`,pan:e.pan,intensity:e.action===`place`?.85:.7}}function ce(e,t){if(t!==void 0)return t;try{return e?.localStorage??null}catch{return null}}function le(e={}){let{doc:t,win:n}=e,a=e.enableAudio??!0,o=!1,s=!1,c=!1,f=!1,p,m=!1,h=null,g=null,_=!1,v=1,y=d(),b=e=>{if(_=e.monoAudio,v=H(e.effectsGain),y.mono=_,g)try{g.setParams({mono:_}),g.setVolume(S())}catch{}},x=i(e=>{o||b(e)},{doc:t,storage:ce(n,e.storage)});{let e=x.get();_=e.monoAudio,v=H(e.effectsGain),y.mono=_}function S(){return R*v}function C(e){!o&&t&&(U(t,L,e),U(t,r,se(e)))}function w(){if(g){try{g.stop()}catch{}g=null}if(h){let e=h;h=null,e.close().catch(()=>{})}m=!1}function T(){if(o||!a||!s||!p)return null;if(m)return h?.state===`suspended`&&h.resume().catch(()=>{}),g;m=!0;let t={seed:p.seed,volume:S(),active:f||y.shelterEnclosure>0||y.beaconWarmth>0,initialParams:{...y},onCue:C};if(e.createAudio){try{g=e.createAudio(p,t)}catch{g=null}return g||(m=!1),g}let n=typeof AudioContext<`u`?AudioContext:globalThis.webkitAudioContext;if(!n)return m=!1,null;try{let e=new n;h=e;let r=u(e,t);return g=r,r.ready.catch(()=>{g===r&&w()}),e.state===`suspended`&&e.resume().catch(()=>{}),r}catch{return w(),null}}let E=()=>{o||(s=!0,T())},D=n??t;try{D?.addEventListener?.(`pointerdown`,E,{capture:!0,passive:!0}),D?.addEventListener?.(`keydown`,E,{capture:!0,passive:!0})}catch{}return{isStarted:()=>m&&g!==null,unlock(){E()},onRingSwap(e){o||(p=e,m?(c=!0,w()):c=!1)},sync(e,t,n,r){if(o)return y;p=n;let i=Array.isArray(e)?e:[];if(f=i.length>0,oe(i,t,n,r,_,y),c&&n&&s&&!m&&(c=!1,T()),g)try{f&&!g.active&&(g.setActive(!0),g.setVolume(S())),g.setParams(y)}catch{}return y},onPlace(e,t,n,r,i,a){if(o||!r)return;let s=ae(t,i,a,r.circumferenceM);if(g)try{g.triggerPlacement(e,s,n.sheltered);return}catch{}C(l(e,`place`,s,n.sheltered))},onRemove(e,t,n,r,i,a){if(o||!r)return;let s=ae(t,i,a,r.circumferenceM);if(g)try{g.triggerRemoval(e,s);return}catch{}C(l(e,`remove`,s,!1))},stop(){if(!o){o=!0,c=!1,f=!1;try{D?.removeEventListener?.(`pointerdown`,E,!0),D?.removeEventListener?.(`keydown`,E,!0)}catch{}x.stop(),w()}}}}var ue=256;function de(e){return typeof e==`string`&&e.length>0&&e.length<=ue}var W=4096;function fe(e){let t=e&&typeof e==`object`&&typeof e.postMessage==`function`?e:null,n=!t,r=(e,r)=>{if(!n&&t)try{r&&r.length>0?t.postMessage(e,r):t.postMessage(e)}catch{}};return{send(e,t=!1){let n=de(e?.ringKey)?e.ringKey:void 0;if(!e||typeof e!=`object`||!e.active||typeof e.count!=`number`||!Number.isFinite(e.count)||e.count<=0||!n){r(n===void 0?{type:`clear`}:{type:`clear`,ringKey:n});return}let i=e.parts;if(!i||typeof i!=`object`||typeof i.count!=`number`||!Number.isFinite(i.count)||!ArrayBuffer.isView(i.ts0)||!ArrayBuffer.isView(i.s)||!ArrayBuffer.isView(i.u)||!ArrayBuffer.isView(i.h)||!ArrayBuffer.isView(i.yawRad)||!ArrayBuffer.isView(i.partKindId)||!ArrayBuffer.isView(i.scaleX)||!ArrayBuffer.isView(i.scaleY)||!ArrayBuffer.isView(i.scaleZ)||!ArrayBuffer.isView(i.enclosed)||!ArrayBuffer.isView(i.patina)||!ArrayBuffer.isView(i.seed)){r({type:`clear`,ringKey:n});return}let a=Math.min(W,Math.floor(e.count),Math.floor(i.count),i.ts0.length,i.s.length,i.u.length,i.h.length,i.yawRad.length,i.partKindId.length,i.scaleX.length,i.scaleY.length,i.scaleZ.length,i.enclosed.length,i.patina.length,i.seed.length);if(a<=0){r({type:`clear`,ringKey:n});return}let o=i.ts0.subarray(0,a).slice(),s=i.s.subarray(0,a).slice(),c=i.u.subarray(0,a).slice(),l=i.h.subarray(0,a).slice(),u=i.yawRad.subarray(0,a).slice(),d=i.partKindId.subarray(0,a).slice(),f=i.scaleX.subarray(0,a).slice(),p=i.scaleY.subarray(0,a).slice(),m=i.scaleZ.subarray(0,a).slice(),h=i.enclosed.subarray(0,a).slice(),g=i.patina.subarray(0,a).slice(),_=i.seed.subarray(0,a).slice(),v={count:a,ringKey:n,ts0:o,s,u:c,h:l,yawRad:u,partKindId:d,scaleX:f,scaleY:p,scaleZ:m,enclosed:h,patina:g,seed:_},y=[o.buffer,s.buffer,c.buffer,l.buffer,u.buffer,d.buffer,f.buffer,p.buffer,m.buffer,h.buffer,g.buffer,_.buffer];r({type:`setBatch`,ringKey:n,reducedMotion:!!t,batch:v},y)},clear(e){(e===void 0||de(e))&&r(e===void 0?{type:`clear`}:{type:`clear`,ringKey:e})},close(){if(!n){n=!0;try{t?.close?.()}catch{}}}}}var G=new Set(f),pe=`arcward:building:`,me=new TextEncoder;function K(e){return{version:1,ringKey:e,parts:[]}}function q(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function J(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function he(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=J(t,`kind`);if(typeof n!=`string`||!G.has(n))return null;let r=J(t,`pos`);if(!r||typeof r!=`object`||Array.isArray(r))return null;let i=r,a=q(J(i,`ts0`),NaN),o=q(J(i,`s`),NaN),s=q(J(i,`u`),NaN),c=q(J(i,`h`),NaN);if(!Number.isFinite(a+o+s+c)||Math.abs(a)>2**53-1)return null;let l=n,u=J(t,`id`),d=typeof u==`number`&&Number.isFinite(u)&&u>0?Math.trunc(u):typeof u==`string`&&u.startsWith(`bld:`)?Number.parseInt(u.slice(4),10):0;return{id:Number.isSafeInteger(d)&&d>0&&d<2**53-1?d:0,kind:l,kindId:p[l],pos:{ts0:a,s:o,u:s,h:c},yawRad:q(J(t,`yawRad`),0),scaleX:Math.max(.25,Math.min(8,q(J(t,`scaleX`),1))),scaleY:Math.max(.25,Math.min(8,q(J(t,`scaleY`),1))),scaleZ:Math.max(.25,Math.min(8,q(J(t,`scaleZ`),1))),enclosed:J(t,`enclosed`)===!0,patina:Math.max(0,Math.min(1,q(J(t,`patina`),0))),seed:q(J(t,`seed`),1)>>>0||1,createdTick:Math.max(0,Math.trunc(q(J(t,`createdTick`),0)))}}function ge(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r<32||r>=127&&r<=159||(t+=e[n])}return t}function Y(e){return typeof e==`string`?ge(e).slice(0,256):``}function X(e,t){let n=Y(t);if(!e||typeof e!=`object`||Array.isArray(e))return K(n);let r=e;if(J(r,`version`)!==1||!Array.isArray(J(r,`parts`)))return K(n);let i=r.parts,a=[],o=new Set,s=1;for(let e=0;e<i.length&&a.length<512;e++){let t=he(i[e]);if(!t)continue;let n=t.id;if(n<=0||o.has(n)){for(;o.has(s);)s++;n=s++}o.add(n),a.push(n===t.id?t:{...t,id:n})}return{version:1,ringKey:n,parts:a}}function _e(){let e=new Map;return{load(t){let n=Y(t),r=e.get(n);return r?X(r,n):K(n)},save(t){if(!t||typeof t!=`object`||Array.isArray(t))return;let n=Y(J(t,`ringKey`));n&&e.set(n,X(t,n))}}}function ve(e){let t=_e(),n=e??null;if(!n&&typeof window<`u`)try{n=window.localStorage}catch{n=null}return n?{load(e){let r=Y(e);if(!r)return K(``);try{let e=n?.getItem(`${pe}${r}`);return!e||e.length>262144||me.encode(e).byteLength>262144?t.load(r):X(JSON.parse(e),r)}catch{return t.load(r)}},save(e){if(!e||typeof e!=`object`||Array.isArray(e))return;let r=Y(J(e,`ringKey`));if(!r)return;let i=X(e,r);t.save(i);try{let e=JSON.stringify(i);if(e.length>262144||me.encode(e).byteLength>262144)return;n?.setItem(`${pe}${r}`,e)}catch{}}}:t}var ye=`Click Place or press B to place · R rotate · [ / ] pieces · Ctrl+Z undo · Esc exit`,be=`aw-building-v3-styles`,xe=`
.aw-bld-v3-hint {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  margin-top: 0.44rem;
  padding: 0.38rem 0.52rem;
  border-radius: 0.44rem;
  border: 1px solid #3c5476;
  background: #131c2e;
  color: #e6eefb;
  font-size: 0.72em;
  line-height: 1.35;
  box-sizing: border-box;
  max-width: 100%;
}
.aw-bld-v3-hint[hidden],
html.aw-clean .aw-bld-v3-hint,
body.aw-clean .aw-bld-v3-hint,
.aw-clean .aw-bld-v3-hint,
.aw-ui.aw-clean .aw-bld-v3-hint,
body:has(.aw-ui.aw-clean) .aw-bld-v3-hint {
  display: none;
}
.aw-bld-v3-hint[data-glass-blocked="true"] {
  border-color: #67e8f9;
  background: #0f2536;
  color: #e9fbff;
}
.aw-bld-v4-howto {
  padding: 0.22rem 0.42rem;
  border-radius: 0.34rem;
  border: 1px solid #3a5275;
  background: #18253d;
  color: #e9f2ff;
  font-weight: 600;
}
.aw-bld-v3-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}
.aw-bld-v3-biome {
  font-weight: 700;
  color: #93e5ff;
}
.aw-bld-v3-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.42rem;
  border-radius: 999px;
  border: 1px solid #4c6487;
  background: #182338;
  color: #f4f7fc;
  font-weight: 600;
  white-space: nowrap;
}
.aw-bld-v3-hint[data-glass-blocked="true"] .aw-bld-v3-badge {
  border-color: #67e8f9;
  background: #0d3b4c;
  color: #b8f3ff;
}
.aw-bld-v3-copy {
  color: #cbd7ea;
}
.aw-bld-v4-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.08rem;
}
.aw-ui button.aw-bld-v4-preset,
button.aw-bld-v4-preset,
.aw-ui button.aw-bld-v4-undo,
button.aw-bld-v4-undo {
  padding: 0.22rem 0.5rem;
  border-radius: 0.38rem;
  border: 1px solid #596c8c;
  background: #172338;
  background-color: #172338;
  color: #f4f7fc;
  font-size: 0.96em;
  font-weight: 600;
  cursor: pointer;
}
.aw-ui button.aw-bld-v4-preset:hover:not(:disabled),
button.aw-bld-v4-preset:hover:not(:disabled),
.aw-ui button.aw-bld-v4-undo:hover:not(:disabled),
button.aw-bld-v4-undo:hover:not(:disabled) {
  background: #223250;
  background-color: #223250;
  border-color: #93e5ff;
}
.aw-ui button.aw-bld-v4-preset[aria-pressed="true"],
button.aw-bld-v4-preset[aria-pressed="true"] {
  background: #183044;
  background-color: #183044;
  color: #b8f3ff;
  border-color: #67e8f9;
}
.aw-ui button.aw-bld-v4-undo:disabled,
button.aw-bld-v4-undo:disabled {
  background: #1a2130;
  background-color: #1a2130;
  color: #8f9bb3;
  border-color: #343e52;
  cursor: not-allowed;
}
.aw-ui button.aw-bld-v4-preset:focus-visible,
button.aw-bld-v4-preset:focus-visible,
.aw-ui button.aw-bld-v4-undo:focus-visible,
button.aw-bld-v4-undo:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .aw-panel.aw-p-building {
    min-width: 0;
    width: calc(100vw - 24px);
    max-width: calc(100vw - 24px);
    box-sizing: border-box;
  }
  .aw-bld-v3-badge {
    white-space: normal;
  }
  .aw-ui button.aw-bld-v4-preset,
  button.aw-bld-v4-preset,
  .aw-ui button.aw-bld-v4-undo,
  button.aw-bld-v4-undo {
    min-height: 44px;
    padding: 0.36rem 0.68rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-bld-v3-hint,
  .aw-ui button.aw-bld-v4-preset,
  button.aw-bld-v4-preset,
  .aw-ui button.aw-bld-v4-undo,
  button.aw-bld-v4-undo {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-bld-v3-hint,
  .aw-bld-v3-hint[data-glass-blocked="true"],
  .aw-bld-v4-howto {
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
    forced-color-adjust: auto;
  }
  .aw-bld-v3-biome,
  .aw-bld-v3-copy {
    color: CanvasText;
  }
  .aw-bld-v3-badge {
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-bld-v3-hint[data-glass-blocked="true"] .aw-bld-v3-badge {
    background: Canvas;
    color: Highlight;
    border: 1px solid Highlight;
  }
  .aw-ui button.aw-bld-v4-preset,
  .aw-ui button.aw-bld-v4-preset:hover:not(:disabled),
  button.aw-bld-v4-preset,
  button.aw-bld-v4-preset:hover:not(:disabled),
  .aw-ui button.aw-bld-v4-undo,
  .aw-ui button.aw-bld-v4-undo:hover:not(:disabled),
  button.aw-bld-v4-undo,
  button.aw-bld-v4-undo:hover:not(:disabled) {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 2px solid ButtonText;
  }
  .aw-ui button.aw-bld-v4-preset[aria-pressed="true"],
  .aw-ui button.aw-bld-v4-preset[aria-pressed="true"]:hover:not(:disabled),
  button.aw-bld-v4-preset[aria-pressed="true"],
  button.aw-bld-v4-preset[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-ui button.aw-bld-v4-undo:disabled,
  button.aw-bld-v4-undo:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-ui button.aw-bld-v4-preset:focus-visible,
  button.aw-bld-v4-preset:focus-visible,
  .aw-ui button.aw-bld-v4-undo:focus-visible,
  button.aw-bld-v4-undo:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,Z=new WeakMap;function Se(e){if(!e)return;let t=Z.get(e)??0;if(Z.set(e,t+1),!(t>0)&&typeof e.getElementById==`function`&&typeof e.createElement==`function`)try{if(e.getElementById(`aw-building-v3-styles`))return;let t=e.createElement(`style`);t.id=be,t.textContent=xe,(e.head??e.documentElement)?.appendChild?.(t)}catch{}}function Ce(e){if(!e)return;let t=Z.get(e)??0;if(t<=0)return;let n=t-1;if(n>0)Z.set(e,n);else if(Z.delete(e),typeof e.getElementById==`function`)try{e.getElementById(be)?.remove?.()}catch{}}var we={activeElement:null},Te=14,Ee=16,De=Math.PI/180;function Oe(e){try{return!!e?.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches}catch{return!1}}function ke(e){if(!e||typeof e!=`object`)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null)return!0}catch{}return!1}function Ae(e){if(typeof e.composedPath==`function`)try{let t=e.composedPath()[0];if(t!==void 0)return t}catch{}return e.target}function je(e,n){if(a(Ae(e),we)||a(n?.activeElement,we)||t(n)||ke(n))return!0;if(typeof n?.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!==null)return!0}catch{return!1}return!1}function Me(e,t){return e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.code!==`KeyB`?!0:je(e,t)}function Ne(e,t){return!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey?!1:!je(e,t)}function Pe(e,t){return!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||je(e,t)?null:(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.code===`KeyZ`?`undo`:e.ctrlKey||e.metaKey||e.altKey||e.shiftKey?null:e.code===`KeyB`?`place`:e.code===`KeyR`?`rotate`:e.code===`BracketLeft`?`prev-part`:e.code===`BracketRight`?`next-part`:e.code===`Backspace`?`undo`:null}function Fe(e){return typeof e==`string`&&Object.hasOwn(p,e)}function Q(e,t){try{c.event(e,t)}catch{}}function Ie(e){return!!e&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Le(e,t,n=!0){let r=Number.isFinite(t.widthM)&&t.widthM>0?t.widthM*.5:1e6;if(!n){let t=Number.isFinite(e.u)?e.u:0;return{ts0:Number.isFinite(e.ts0)?Math.trunc(e.ts0):0,s:Number.isFinite(e.s)?e.s:0,u:Math.max(-r,Math.min(r,t)),h:Number.isFinite(e.h)?e.h:0}}let i=h(e,t.circumferenceM);return{ts0:i.ts0,s:i.s,u:Math.max(-r,Math.min(r,i.u)),h:i.h}}function Re(e,t,n,r){let i=(2166136261^e^t*374761393)>>>0;return i=Math.imul(i^(Math.floor(n)|0),16777619)>>>0,i=Math.imul(i^(Math.round(r)|0),2246822519)>>>0,i||1}function $(e,t,n){try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function ze(t,n){if(t.length===0||!Number.isFinite(n)||n<=0)return{sheltered:!1,shelterCenter:null,radiusM:0,wallCount:0,roofCount:0};let r=null,i=!1,a=!1,o=o=>{a=!0;let s=0,c=0,l=!1,u=0;for(let r=0;r<t.length;r++){let i=t[r];if(!i)continue;let a=e(o,i.pos,n),d=i.pos.u-o.u,f=Math.hypot(a,d);f>Te||(f>u&&(u=f),i.kind===`stone-wall`?s++:i.kind===`roof-slate`?c++:i.kind===`shelter-beacon`&&(l=!0))}let d=s>=3&&c>=1&&(l||s>=4),f={sheltered:d,shelterCenter:d?o:null,radiusM:Math.round(u*10)/10,wallCount:s,roofCount:c};if(!r){r=f,i=l;return}if(f.sheltered!==r.sheltered){f.sheltered&&(r=f,i=l);return}if(l!==i){l&&(r=f,i=l);return}let p=f.wallCount+f.roofCount,m=r.wallCount+r.roofCount;(p>m||p===m&&f.wallCount>r.wallCount)&&(r=f,i=l)};for(let e=0;e<t.length;e++){let n=t[e];n&&(n.kind===`shelter-beacon`||n.kind===`roof-slate`||n.kind===`stone-wall`)&&o(n.pos)}return!a&&t[0]&&o(t[0].pos),r??{sheltered:!1,shelterCenter:null,radiusM:0,wallCount:0,roofCount:0}}function Be(t,n={}){let r=n.doc??(typeof document<`u`?document:void 0),i=n.win??(typeof window<`u`?window:void 0);Se(r);let a=n.store??ve(),o=le({doc:r,win:i,enableAudio:n.enableAudio,createAudio:n.createAudio,storage:n.storage}),c=n.renderPort?fe(n.renderPort):null,l=!1,u=!1,d=`stone-wall`,h=!0,b=0,x=t.spec,S=``,C=[],w=1,T={sheltered:!1,shelterCenter:null,radiusM:0,wallCount:0,roofCount:0},O=!1,k=``,A=m(512),j=null,M=ne(C,T,x,S,void 0,!1),N=E(x),F=ee(x,void 0),I=null,L=null,R=null,z=null,B=null,V=null,H=null,ie=()=>{l||he()},U=()=>{l||(o.unlock(),J())};function ae(){try{V?.removeEventListener?.(`click`,ie),H?.removeEventListener?.(`click`,U),I?.remove?.()}catch{}I=null,L=null,R=null,z=null,B=null,V=null,H=null}function oe(e){switch(e){case`stone-wall`:return`Stone Wall`;case`timber-beam`:return`Timber Beam`;case`roof-slate`:return`Roof Slate`;case`alloy-strut`:return`Alloy Strut`;case`shelter-beacon`:return`Hearth Beacon`}}function se(){if(l||!r||!x||!u){I&&(I.hidden=!0);return}if(typeof r.querySelector!=`function`||typeof r.createElement!=`function`)return;let e=null;try{e=r.querySelector(`.aw-panel.aw-p-building`)}catch{return}if(!e)return;if(!I||I.parentNode!==e){ae();try{let t=r.createElement(`div`);t.className=`aw-bld-v3-hint`,t.setAttribute(`data-building-v3-hint`,`true`);let n=r.createElement(`div`);n.className=`aw-bld-v4-howto`,n.setAttribute(`data-building-howto`,`true`),n.textContent=ye;let i=r.createElement(`div`);i.className=`aw-bld-v3-head`;let a=r.createElement(`span`);a.className=`aw-bld-v3-biome`;let o=r.createElement(`span`);o.className=`aw-bld-v3-badge`,i.appendChild(a),i.appendChild(o);let s=r.createElement(`span`);s.className=`aw-bld-v3-copy`;let c=r.createElement(`div`);c.className=`aw-bld-v4-actions`;let l=r.createElement(`button`);l.type=`button`,l.className=`aw-bld-v4-preset`,l.setAttribute(`data-building-preset-btn`,`true`),l.addEventListener(`click`,ie);let u=r.createElement(`button`);u.type=`button`,u.className=`aw-bld-v4-undo`,u.setAttribute(`data-building-undo-btn`,`true`),u.setAttribute(`aria-label`,`Undo last placed building part`),u.addEventListener(`click`,U),c.appendChild(l),c.appendChild(u),t.appendChild(n),t.appendChild(i),t.appendChild(s),t.appendChild(c),e.appendChild(t),I=t,L=n,R=a,z=o,B=s,V=l,H=u}catch{return}}if(!I||!L||!R||!z||!B||!V||!H)return;I.hidden=!1,I.setAttribute(`data-generator`,N.generator),I.setAttribute(`data-glass-blocked`,F.onOptionBWindow?`true`:`false`),L.textContent=ye,R.textContent=`${N.biomeName} · ${N.paletteName}`,z.textContent=F.anchorLabel,B.textContent=N.materialHint;let t=d===N.recommendedPart;V.setAttribute(`aria-pressed`,t?`true`:`false`),V.textContent=`Use ${oe(N.recommendedPart)}`,H.disabled=C.length===0,H.textContent=C.length>0?`Undo (${C.length})`:`Undo`}function ce(){let e=Math.min(512,C.length);A.count=e;let t=+!!T.sheltered;for(let n=0;n<e;n++){let e=C[n];e&&(A.ts0[n]=e.pos.ts0,A.s[n]=e.pos.s,A.u[n]=e.pos.u,A.h[n]=e.pos.h,A.yawRad[n]=e.yawRad,A.partKindId[n]=p[e.kind],A.scaleX[n]=e.scaleX,A.scaleY[n]=e.scaleY,A.scaleZ[n]=e.scaleZ,A.enclosed[n]=t,A.patina[n]=e.patina,A.seed[n]=e.seed)}return A}function ue(){return{active:!!x,ringKey:S,count:C.length,enclosedShelter:T,parts:A}}function de(e){let t=e&&x?Le(e,x,h):e,n=te(x,e,C.length,512),r=n.valid&&t?te(x,t,C.length,512):n;return{active:!!x,visible:u,selectedPart:d,yawDeg:b,snapEnabled:h,count:C.length,maxParts:512,validPlacement:r.valid,placementReason:r.reason,enclosedShelter:{sheltered:T.sheltered,wallCount:T.wallCount,roofCount:T.roofCount,radiusM:T.radiusM},statusMessage:k}}function W(){let e;try{e=t.readCurrentView?.()??t.readLiveView?.()}catch{e=null}let n=e?.look?.[0];return{pos:Ie(e?.pos)?e.pos:void 0,yawRad:typeof n==`number`&&Number.isFinite(n)?n:0}}function G(e=!0){let t=x?.circumferenceM??1;T=ze(C,t),T.sheltered&&!O&&Q(`building.shelter.enclosed`,{walls:T.wallCount,roofs:T.roofCount}),O=T.sheltered,ce();let{pos:a}=W();N=E(x),F=ee(x,a),M=ne(C,T,x,S,a,!l);try{o.sync(C,T,x,a)}catch{}let s=de(a);if(j=s,e){let e=x?ue():null;try{n.onRenderSync?.(e)}catch{}c?.send(e,Oe(i)),r&&e&&$(r,re,e)}r&&($(r,g,s),$(r,D,M)),se()}function pe(e){x=e,k=``;try{o.onRingSwap(e)}catch{}if(!e||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0){x=void 0,S=``,C=[],w=1,O=!1,G(!0);return}S=s(e);let t=[];try{t=a.load(S).parts}catch{t=[]}C=t.filter(t=>!P(e,t.pos));let n=0;for(let e of C)e.id>n&&e.id<2**53-1&&(n=e.id);w=n+1,O=!1,G(!0)}function me(){if(w<2**53-1)return w++;let e=new Set;for(let t of C)e.add(t.id);let t=1;for(;e.has(t);)t++;return w=t+1,t}function K(e,t,n=b){if(l||!x||!Fe(e)||C.length>=512||!Ie(t)||!Number.isFinite(x.circumferenceM)||x.circumferenceM<=0)return!1;let r=Le(t,x,h);if(P(x,r))return k=`Cannot build on O'Neill glass window strip — step onto a solid Land Strip.`,G(!1),!1;let i=v(n),s=me(),c=p[e],u={id:s,kind:e,kindId:c,pos:r,yawRad:i*De,scaleX:1,scaleY:1,scaleZ:1,enclosed:!1,patina:0,seed:Re(s,c,r.ts0,r.u),createdTick:0};C.push(u),k=`Placed ${e}`;try{a.save({version:1,ringKey:S,parts:C})}catch{}Q(`building.part.placed`,{kind:e,count:C.length}),G(!0);let{pos:d,yawRad:f}=W();try{o.onPlace(e,r,T,x,d,f)}catch{}return!0}function q(t){if(l||!x||C.length===0||!Ie(t)||!Number.isFinite(x.circumferenceM)||x.circumferenceM<=0)return!1;let n=x.circumferenceM,r=-1,i=Ee;for(let a=0;a<C.length;a++){let o=C[a];if(!o)continue;let s=e(t,o.pos,n),c=o.pos.u-t.u,l=o.pos.h-t.h,u=Math.hypot(s,c,l);u<=i&&(i=u,r=a)}r<0&&(r=C.length-1);let[s]=C.splice(r,1);if(!s)return!1;k=`Removed ${s.kind}`;try{a.save({version:1,ringKey:S,parts:C})}catch{}Q(`building.part.removed`,{kind:s.kind,count:C.length}),G(!0);let{pos:c,yawRad:u}=W();try{o.onRemove(s.kind,s.pos,T,x,c,u)}catch{}return!0}function J(){if(l||!x||C.length===0)return!1;let e=C.pop();if(!e)return!1;k=`Undid ${e.kind}`;try{a.save({version:1,ringKey:S,parts:C})}catch{}Q(`building.part.removed`,{kind:e.kind,count:C.length,undo:!0}),G(!0);let{pos:t,yawRad:n}=W();try{o.onRemove(e.kind,e.pos,T,x,t,n)}catch{}return!0}function he(){return l||(N=E(x),d=N.recommendedPart,b=v(N.recommendedYawDeg),k=`Applied ${N.paletteName} (${oe(d)})`,G(!1)),d}function ge(e){let t=f.indexOf(d),n=(Math.max(t,0)+e+f.length)%f.length,r=f[n]??`stone-wall`;d=r,k=`Selected ${oe(r)}`,G(!1)}function Y(e){l||(u=e,G(!1))}let X=()=>{!l&&r&&($(r,g,j??de()),se())},_e=e=>{if(l)return;let n=e.detail;if(n&&typeof n==`object`&&!Array.isArray(n)&&Object.hasOwn(n,`action`)){if(n.action===`select-part`){if(!Object.hasOwn(n,`partKind`)||!Fe(n.partKind))return;d=n.partKind,k=``,G(!1)}else if(n.action===`place-part`){if(!Object.hasOwn(n,`partKind`)||!Fe(n.partKind))return;o.unlock(),d=n.partKind,b=v(Object.hasOwn(n,`yawDeg`)?n.yawDeg:b),Object.hasOwn(n,`snapEnabled`)&&typeof n.snapEnabled==`boolean`&&(h=n.snapEnabled);let e;try{e=t.readCurrentView?.()??t.readLiveView?.()}catch{e=null}e&&K(d,e.pos,b)}else if(n.action===`rotate-step`){if(!Object.hasOwn(n,`deltaDeg`)||typeof n.deltaDeg!=`number`||!Number.isFinite(n.deltaDeg))return;b=v(b+n.deltaDeg),G(!1)}else if(n.action===`toggle-snap`){if(!Object.hasOwn(n,`snapEnabled`)||typeof n.snapEnabled!=`boolean`)return;h=n.snapEnabled,G(!1)}else if(n.action===`remove-nearest`){o.unlock();let e;try{e=t.readCurrentView?.()??t.readLiveView?.()}catch{e=null}e&&q(e.pos)}}},be=e=>{if(l||!r)return;if(u&&Ne(e,r)){e.preventDefault(),e.stopPropagation?.(),Y(!1);return}if(!Me(e,r)){e.preventDefault(),Y(!u);return}if(!u)return;let t=Pe(e,r);if(t){if(e.preventDefault(),e.stopPropagation?.(),t===`place`){o.unlock();let{pos:e}=W();e&&K(d,e,b)}else t===`rotate`?(b=v(b+90),k=`Rotated ${b}°`,G(!1)):t===`prev-part`?ge(-1):t===`next-part`?ge(1):t===`undo`&&(o.unlock(),J())}};r?.addEventListener(y,X),r?.addEventListener(_,_e),i?.addEventListener(`keydown`,be,!0);let xe=t.onRingChange?.(e=>{!l&&e&&pe(e.spec)});return pe(t.spec),{get panelOpen(){return u},getState:ue,getEnclosure:()=>M,getBiomeHint:()=>N,getStripInfo:()=>F,placePartAt:K,undoLastPart:J,applyBiomePreset:he,packNow:ce,setPanelOpen:Y,stop(){if(!l){l=!0,ae(),Ce(r),xe?.();try{o.stop()}catch{}try{n.onRenderSync?.(null)}catch{}c?.clear(S||void 0),c?.close(),r?.removeEventListener(y,X),r?.removeEventListener(_,_e),i?.removeEventListener(`keydown`,be,!0),j=null,M=ne(C,T,x,S,void 0,!1),r&&($(r,g,{active:!1,visible:!1,selectedPart:d,yawDeg:b,snapEnabled:h,count:0,maxParts:512,validPlacement:!1,placementReason:`Inactive`,enclosedShelter:{sheltered:!1,wallCount:0,roofCount:0,radiusM:0}}),$(r,D,M),$(r,re,{active:!1,ringKey:S,count:0,enclosedShelter:T,parts:m(512)}))}}}}export{Be as attachBuildingBridge};