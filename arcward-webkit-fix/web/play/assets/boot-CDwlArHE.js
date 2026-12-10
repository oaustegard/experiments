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
import{Kn as e}from"./frame-yield-Ci6ZZjFz.js";var t=Object.freeze({"alpine-fjord-v1":Object.freeze({generator:`alpine-fjord-v1`,biomeName:`Alpine Fjord`,thermalClass:`wave`,liftBiasLabel:`Fjord Lee-Wave · +3.4 m/s`,ridgeTip:`Work sunlit granite headwalls for laminar lee-wave climbs above glacier troughs.`}),"archipelago-v1":Object.freeze({generator:`archipelago-v1`,biomeName:`Volcanic Archipelago`,thermalClass:`marine`,liftBiasLabel:`Island Convergence · +2.4 m/s`,ridgeTip:`Hop leeward volcanic cones where sea-breeze convergence builds crisp cumulus streets.`}),"badlands-hoodoos-v1":Object.freeze({generator:`badlands-hoodoos-v1`,biomeName:`Badlands Hoodoos`,thermalClass:`strong`,liftBiasLabel:`Dry Redrock Cores · +4.6 m/s`,ridgeTip:`Tight sunlit hoodoo towers trigger punchy narrow thermals up to cloudbase.`}),"basalt-columns-v1":Object.freeze({generator:`basalt-columns-v1`,biomeName:`Basalt Columns`,thermalClass:`ridge`,liftBiasLabel:`Dark Basalt Ridge · +3.2 m/s`,ridgeTip:`Black columnar cliffs radiate steady midday lift along coastal windward shelves.`}),"bioluminescent-fjords-v1":Object.freeze({generator:`bioluminescent-fjords-v1`,biomeName:`Bioluminescent Fjords`,thermalClass:`wave`,liftBiasLabel:`Luminous Fjord Wave · +2.8 m/s`,ridgeTip:`Glide smooth katabatic air off snow-dusted cirques above glowing tidal channels.`}),"braided-delta-v1":Object.freeze({generator:`braided-delta-v1`,biomeName:`Braided Delta`,thermalClass:`marine`,liftBiasLabel:`Gravel-Bar Bubbles · +1.9 m/s`,ridgeTip:`Center dry sunlit gravel bars between cool river braids to sustain low-altitude glides.`}),"canyon-rift-v1":Object.freeze({generator:`canyon-rift-v1`,biomeName:`Canyon Rift`,thermalClass:`ridge`,liftBiasLabel:`Rift-Wall Updraft · +4.1 m/s`,ridgeTip:`Track sun-baked canyon walls for uninterrupted ridge-lift highways.`}),"cloud-forest-v1":Object.freeze({generator:`cloud-forest-v1`,biomeName:`Cloud Forest`,thermalClass:`ridge`,liftBiasLabel:`Tepui Mist Lift · +2.9 m/s`,ridgeTip:`Ride moist orographic upslope flows curling over highland plateau rims.`}),"coral-atoll-v1":Object.freeze({generator:`coral-atoll-v1`,biomeName:`Coral Atoll`,thermalClass:`marine`,liftBiasLabel:`Lagoon Sea-Breeze · +1.8 m/s`,ridgeTip:`Link bright coral cays and cumulus wisps for gentle marine cross-country hops.`}),"desert-dunes-v1":Object.freeze({generator:`desert-dunes-v1`,biomeName:`Desert Dunes`,thermalClass:`strong`,liftBiasLabel:`Erg Blue Thermals · +5.0 m/s`,ridgeTip:`Wide blue thermals over sunlit slip-faces sustain rapid cross-country speed runs.`}),"fist-of-god-v1":Object.freeze({generator:`fist-of-god-v1`,biomeName:`Fist of God Spire`,thermalClass:`wave`,liftBiasLabel:`Spire Mountain Wave · +5.4 m/s`,ridgeTip:`Spiral the monumental central massif for high-altitude stratospheric wave lift.`}),"glacial-icecap-v1":Object.freeze({generator:`glacial-icecap-v1`,biomeName:`Glacial Icecap`,thermalClass:`wave`,liftBiasLabel:`Katabatic Wave · +2.6 m/s`,ridgeTip:`Use windward nunatak ridges where cold downslope flows rebound into wave bars.`}),"glacial-lagoons-v1":Object.freeze({generator:`glacial-lagoons-v1`,biomeName:`Glacial Lagoons`,thermalClass:`marine`,liftBiasLabel:`Moraine Shear Lift · +2.2 m/s`,ridgeTip:`Follow dark moraine ridges bordering turquoise meltwater bays for clean climbs.`}),"karst-towers-v1":Object.freeze({generator:`karst-towers-v1`,biomeName:`Karst Towers`,thermalClass:`ridge`,liftBiasLabel:`Pinnacle Chimney · +3.6 m/s`,ridgeTip:`Sunlit limestone spires focus tight thermal chimneys between mist-veiled valleys.`}),"limestone-cenotes-v1":Object.freeze({generator:`limestone-cenotes-v1`,biomeName:`Limestone Cenotes`,thermalClass:`ridge`,liftBiasLabel:`Karst Rim Lift · +2.5 m/s`,ridgeTip:`Skim warm limestone flats around cool flooded sinkholes to stay above sink pockets.`}),"mangrove-deltas-v1":Object.freeze({generator:`mangrove-deltas-v1`,biomeName:`Mangrove Deltas`,thermalClass:`marine`,liftBiasLabel:`Estuary Breeze · +1.7 m/s`,ridgeTip:`Follow bright sandbanks and warm canopy edges across humid tidal channels.`}),"mesa-buttes-v1":Object.freeze({generator:`mesa-buttes-v1`,biomeName:`Mesa Buttes`,thermalClass:`strong`,liftBiasLabel:`Tableland Street · +4.4 m/s`,ridgeTip:`Link flat plateau escarpments for textbook ridge-to-thermal transitions.`}),"obsidian-steppes-v1":Object.freeze({generator:`obsidian-steppes-v1`,biomeName:`Obsidian Steppes`,thermalClass:`strong`,liftBiasLabel:`Black-Glass Superthermal · +5.2 m/s`,ridgeTip:`Dark volcanic flats generate intense midday cores; expect crisp turbulence at entry.`}),"oneill-banded-v1":Object.freeze({generator:`oneill-banded-v1`,biomeName:`O'Neill Banded Cylinder`,thermalClass:`orbital`,liftBiasLabel:`3L+3W Low-G Axis · 0.85 R Cap`,ridgeTip:`Climb above Land Strips for low-g L/D boost; avoid landing over recessed glass bays.`}),"oneill-habitat-v1":Object.freeze({generator:`oneill-habitat-v1`,biomeName:`O'Neill Habitat Cylinder`,thermalClass:`orbital`,liftBiasLabel:`Full-Hull Axial Boost · 0.85 R Cap`,ridgeTip:`Gentle axial updrafts carry sailplanes toward low-gravity high-L/D cruise corridors.`}),"redwood-calderas-v1":Object.freeze({generator:`redwood-calderas-v1`,biomeName:`Redwood Calderas`,thermalClass:`ridge`,liftBiasLabel:`Caldera Rim Lift · +3.1 m/s`,ridgeTip:`Work sunlit crater amphitheaters and warm spring plumes above giant-timber basins.`}),"ring-v1":Object.freeze({generator:`ring-v1`,biomeName:`Arcward Ringworld`,thermalClass:`ridge`,liftBiasLabel:`Ring Thermal Street · +3.0 m/s`,ridgeTip:`Center sunlit slopes and cloud streets; climb toward the high-altitude rim arch.`}),"salt-flats-v1":Object.freeze({generator:`salt-flats-v1`,biomeName:`Salt Flats`,thermalClass:`strong`,liftBiasLabel:`Playa Dust-Devil · +3.8 m/s`,ridgeTip:`Track subtle dark crust boundaries where broad, smooth playa thermals release.`}),"sea-stacks-v1":Object.freeze({generator:`sea-stacks-v1`,biomeName:`Sea Stacks`,thermalClass:`marine`,liftBiasLabel:`Headland Dynamic Soar · +3.5 m/s`,ridgeTip:`Carve brisk ocean winds along sheer sea-stack cliffs for relentless dynamic lift.`}),"terraced-garden-v1":Object.freeze({generator:`terraced-garden-v1`,biomeName:`Terraced Garden`,thermalClass:`ridge`,liftBiasLabel:`Terrace Slope Lift · +2.6 m/s`,ridgeTip:`Sun-warmed stone retaining walls create gentle, predictable stepped updrafts.`}),"volcanic-caldera-v1":Object.freeze({generator:`volcanic-caldera-v1`,biomeName:`Volcanic Caldera`,thermalClass:`strong`,liftBiasLabel:`Geothermal Plume · +5.6 m/s`,ridgeTip:`Strong fumarole and crater-rim plumes rocket gliders straight to high cloud decks.`})});Object.freeze(Object.keys(t));function n(e){return e?e.charAt(0).toUpperCase()+e.slice(1).toLowerCase():``}function r(e){let t=e.trim().replace(/-v\d+$/i,``).split(/[^a-zA-Z0-9]+/).filter(e=>e.length>0);return t.length===0?`Ring Sector`:t.map(n).join(` `)}function i(e){let n=e&&typeof e==`object`&&!Array.isArray(e)?e:void 0,i=typeof n?.generator==`string`?n.generator.trim():``,a=i.length>0?i.toLowerCase():n?.ends===`caps`?typeof n.bands==`number`&&Number.isFinite(n.bands)&&n.bands>=2?`oneill-banded-v1`:`oneill-habitat-v1`:`ring-v1`;if(Object.hasOwn(t,a)){let e=t[a];if(e)return e}let o=r(a);return{generator:a,biomeName:o,thermalClass:`ridge`,liftBiasLabel:`${o} Ridge · +2.8 m/s`,ridgeTip:`Work sunlit slopes and cumulus streets across ${o} terrain.`}}var a=`arcward:soaring-hud`,o=3.6,s=.85,c=9.80665;function l(e,t,n){return Number.isFinite(e)?Math.max(t,Math.min(n,e)):t}function u(e){return Number.isFinite(e)?Math.round(e*10)/10:0}function d(e){return Number.isFinite(e)?Math.round(e*100)/100:0}function f(e,t){if(!Number.isFinite(e)||!Number.isFinite(t))return 0;let n=(t-e)%(Math.PI*2);return n>Math.PI&&(n-=Math.PI*2),n<=-Math.PI&&(n+=Math.PI*2),n}function p(e,t){let n=(e&&Number.isFinite(e.gravityG)&&e.gravityG>=0?e.gravityG:1)*c;return e?.ends!==`caps`||!Number.isFinite(e.radiusM)||e.radiusM<=0?n:n*l(1-(Number.isFinite(t)?Math.max(0,t):0)/e.radiusM,0,1)}function m(e,t,n=10){let r=Number.isFinite(n)&&n>0?n:10,i=(e&&Number.isFinite(e.gravityG)&&e.gravityG>0?e.gravityG:1)*c,a=l(r/l(p(e,t)/Math.max(.1,i),r/120,10),1,120);return{effectiveLD:u(a),lowGBoostFactor:d(a/r)}}function h(e,t,n,r,i){let a=Number.isFinite(e)?e:0;if(!Number.isFinite(r)||r<=0||!Number.isFinite(t))return l(a,-30,30);let o=Number.isFinite(n)?n:t,s=.5*(t+o),u=(t-o)/r,d=Math.max(.5,Number.isFinite(i)?i:c);return l(a+s*u/d,-30,30)}function g(e){return e>=.35?`climb`:e<=-.35?`sink`:`neutral`}function _(e,t,n,r){return e&&Number.isFinite(t)&&t<=.25?`zero-g-axis`:n>=.35||r>=.5?`climbing`:n<=-.35||r<=-.5?`gliding`:`cruising`}function v(e){switch(e){case`zero-g-axis`:return`Zero-G Axis`;case`climbing`:return`Climbing`;case`gliding`:return`Gliding`;case`cruising`:return`Cruising`}}function y(e,t=`mps`){let n=Number.isFinite(e)?Math.max(0,e):0;return t===`kmh`?`${(n*o).toFixed(1)} km/h`:`${n.toFixed(1)} m/s`}function b(e,t=`mps`){let n=Number.isFinite(e)?e:0,r=t===`kmh`?n*o:n,i=r>.005?`+`:``,a=t===`kmh`?`km/h`:`m/s`;return`${i}${r.toFixed(1)} ${a}`}function x(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function S(e,t,n){let r=Math.abs(n);if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(r)||r<=0)return 0;let i=e<0==t<0?1:-1,a=Math.abs(e)%r,o=Math.abs(t)%r;if(a===0||o===0)return 0;if(a*o<9e15){let e=a*o%r;return e===0?0:i*e}let s=Math.floor(a),c=(a-s)*o%r,l=o;for(;s>0;)s%2==1&&(c=(c+l)%r),l=(l+l)%r,s=Math.floor(s/2);return c===0?0:i*c}function C(t,n){if(!t||typeof t!=`object`||Array.isArray(t)||!Number.isFinite(n)||n<=0)return 0;let r=typeof t.ts0==`number`&&Number.isFinite(t.ts0)?t.ts0:0,i=typeof t.s==`number`&&Number.isFinite(t.s)?t.s:0,a;if(Math.abs(r)<=1e10&&Math.abs(i)<=0xe8d4a51000)a=e(r*64+i,n);else{let t=e(64,n),o=S(r%n,t,n),s=i%n;a=e(o+s,n)}return!Number.isFinite(a)||a===0?0:a}function w(t,n,r){if(!t||!n||typeof t!=`object`||typeof n!=`object`||Array.isArray(t)||Array.isArray(n)||!Number.isFinite(r)||r<=0)return 0;let i=typeof t.ts0==`number`&&Number.isFinite(t.ts0)?t.ts0:0,a=typeof n.ts0==`number`&&Number.isFinite(n.ts0)?n.ts0:0,o=typeof t.s==`number`&&Number.isFinite(t.s)?t.s:0,s=typeof n.s==`number`&&Number.isFinite(n.s)?n.s:0,c=a-i,l=s-o,u;if(Number.isFinite(c)&&Number.isFinite(l)&&Math.abs(c)<=1e10&&Math.abs(l)<=0xe8d4a51000)u=(c*64+l)%r;else{let t=e(64,r),n=S(i%r,t,r);u=(S(a%r,t,r)-n+(s%r-o%r))%r}let d=r*.5;return u>d&&(u-=r),u<=-d&&(u+=r),!Number.isFinite(u)||u===0?0:u}function T(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,Math.floor(e/2)):Math.min(12,e)}return typeof e.generator==`string`&&e.generator.trim().toLowerCase()===`oneill-banded-v1`?3:0}function E(e,t){let n=T(e);if(n<=0||!e)return{supported:!1,bandPairs:0,stripKind:`open`,stripIndex:0,stripLabel:`Open Ring`,layoutLabel:`Open`};let r=Number.isFinite(e.circumferenceM)&&e.circumferenceM>64?e.circumferenceM:20480,i=C(t,r)/r*n,a=Math.floor(i)%n,o=i-Math.floor(i)<.5?`land`:`window`,s=a+1;return{supported:!0,bandPairs:n,stripKind:o,stripIndex:s,stripLabel:o===`land`?`Land Strip ${s}/${n}`:`Glass Window Strip ${s}/${n}`,layoutLabel:`${n}L+${n}W`}}function D(e,t){let n=Number.isFinite(t.h)?Math.max(0,t.h):0,r=p(e,n),i=d(r/c);if(!(e?.ends===`caps`&&Number.isFinite(e.radiusM)&&e.radiusM>0)||!e)return{supported:!1,effectiveGravityG:i,effectiveGravityMps2:d(r),ceilingM:0,ceilingHeadroomM:0,nearCeiling:!1,strip:E(null,t)};let a=Math.floor(e.radiusM*s),o=Math.round(a-n);return{supported:!0,effectiveGravityG:i,effectiveGravityMps2:d(r),ceilingM:a,ceilingHeadroomM:o,nearCeiling:o<=Math.max(120,Math.round(e.radiusM*.06)),strip:E(e,t)}}function O(e,t,n){if(!Number.isFinite(e)||e<.45)return`search`;let r=e-(Number.isFinite(t)?t:e);return Math.abs(r)<=.12?`centered`:r>0?n<-.01?`left`:n>.01?`right`:`centered`:n>=0?`left`:`right`}function k(e){switch(e){case`left`:return`◀ Bank Left`;case`centered`:return`● Centered`;case`right`:return`Bank Right ▶`;case`search`:return`Search Lift`}}function A(e){let t=(Number.isFinite(e)&&e>0?e:0)/1e3;return t>=10?`${t.toFixed(1)} km`:`${t.toFixed(2)} km`}function j(e,t,n){let r=Number.isFinite(e)?e:0,i=Number.isFinite(t)&&t>0?t:10,a=A(n);return r>=.45?{mode:`thermal-lift`,label:`Thermal Lift`,advice:`Core climb +${r.toFixed(1)} m/s · L/D ${i.toFixed(0)}:1`}:r<=-.65?{mode:`descend`,label:`Descend`,advice:`Push through sink · Range ${a}`}:{mode:`ridge-glide`,label:`Ridge Glide`,advice:`Range ${a} at ${i.toFixed(0)}:1 L/D`}}function ee(e,t=`mps`){let n=[`Arcward Soaring (${e.ringName})`,`${e.flightRegimeLabel} · ${e.liftAdvisor.label}`,`TE ${b(e.teClimbMps,t)}`,`Speed ${y(e.speedMps,t)}`,`AGL ${Math.round(e.aglM)} m`,`L/D ${e.effectiveLD.toFixed(1)}:1 (Range ${A(e.glideRangeM)})`,`XC Best ${A(e.bestXcDistM)}`];if(e.oneill.supported){let t=e.oneill.ceilingHeadroomM<=0?`At 0.85 R cap (${e.oneill.ceilingM} m)`:`+${e.oneill.ceilingHeadroomM} m to 0.85 R cap (${e.oneill.ceilingM} m)`;n.push(`O'Neill ${e.oneill.effectiveGravityG.toFixed(2)} g · ${t}`),e.oneill.strip.supported&&n.push(`${e.oneill.strip.stripLabel} (${e.oneill.strip.layoutLabel})`)}return n.join(` | `)}function te(){return{anchorPos:null,anchorTimeMs:NaN,anchorYawRad:0,lastVel:{vs:0,vu:0,vh:0},lastSpeedMps:0,lastTeClimbMps:0,smoothedTeClimbMps:0,lastCentering:`search`,currentXcDistM:0,bestXcDistM:0,maxAltitudeM:0}}function ne(e,t=!0){e.anchorPos=null,e.anchorTimeMs=NaN,e.anchorYawRad=0,e.lastVel={vs:0,vu:0,vh:0},e.lastSpeedMps=0,e.lastTeClimbMps=0,e.smoothedTeClimbMps=0,e.lastCentering=`search`,e.currentXcDistM=0,t&&(e.bestXcDistM=0,e.maxAltitudeM=0)}function re(e,t,n,r,i,a){let o=Number.isFinite(n.h)?n.h:0,s=typeof a==`number`&&Number.isFinite(a)?Math.max(0,o-a):Math.max(0,o),c=s>2.5,y=t&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,b=p(t,o);if(!e.anchorPos||!Number.isFinite(e.anchorTimeMs))e.anchorPos={ts0:n.ts0,s:n.s,u:n.u,h:n.h},e.anchorTimeMs=i,e.anchorYawRad=Number.isFinite(r)?r:0,e.lastVel={vs:0,vu:0,vh:0},e.lastSpeedMps=0,e.lastTeClimbMps=0,e.smoothedTeClimbMps=0,e.lastCentering=`search`;else{let t=(i-e.anchorTimeMs)/1e3;if(t>=.01&&t<=5){let a=w(e.anchorPos,n,y),s=n.u-e.anchorPos.u,u=o-e.anchorPos.h,d=Math.hypot(a,s);if(d>2e3)e.lastVel={vs:0,vu:0,vh:0},e.lastSpeedMps=0,e.lastTeClimbMps=0,e.smoothedTeClimbMps=0,e.lastCentering=`search`;else{let n=a/t,i=s/t,p=u/t,m=Math.hypot(n,i,p),g=h(p,m,e.lastSpeedMps,t,b),_=l(t/.35,.15,1),v=e.smoothedTeClimbMps+_*(g-e.smoothedTeClimbMps),y=f(e.anchorYawRad,r);e.lastCentering=O(v,e.lastTeClimbMps,y),e.lastTeClimbMps=v,e.smoothedTeClimbMps=v,e.lastVel={vs:n,vu:i,vh:p},e.lastSpeedMps=m,c?(e.currentXcDistM+=d,e.currentXcDistM>e.bestXcDistM&&(e.bestXcDistM=e.currentXcDistM),o>e.maxAltitudeM&&(e.maxAltitudeM=o)):e.currentXcDistM=0}e.anchorPos={ts0:n.ts0,s:n.s,u:n.u,h:n.h},e.anchorTimeMs=i,e.anchorYawRad=Number.isFinite(r)?r:e.anchorYawRad}else(t>5||t<0)&&(e.anchorPos={ts0:n.ts0,s:n.s,u:n.u,h:n.h},e.anchorTimeMs=i,e.anchorYawRad=Number.isFinite(r)?r:0,e.lastVel={vs:0,vu:0,vh:0},e.lastSpeedMps=0,e.lastTeClimbMps=0,e.smoothedTeClimbMps=0,e.lastCentering=`search`)}let x=d(e.smoothedTeClimbMps),{effectiveLD:S,lowGBoostFactor:C}=m(t,o),T=e.lastVel.vh<-.15&&e.lastSpeedMps>1?u(l(e.lastSpeedMps/Math.abs(e.lastVel.vh),.5,120)):S,E=Math.round(Math.max(0,s)*S),A=j(x,S,E),ee=D(t,n),te=t?.ends===`caps`,ne=_(te,ee.effectiveGravityG,x,e.lastVel.vh);return{ringName:t&&typeof t.name==`string`&&t.name.trim().length>0?t.name:`Ringworld`,isCylinder:te,altitudeM:u(o),aglM:u(s),airborne:c,speedMps:u(e.lastSpeedMps),verticalSpeedMps:d(e.lastVel.vh),teClimbMps:x,varioNorm:d(l(x/6,-1,1)),regime:g(x),flightRegime:ne,flightRegimeLabel:v(ne),centering:e.lastCentering,centeringLabel:k(e.lastCentering),liftAdvisor:A,effectiveLD:S,actualLD:T,glideRangeM:E,lowGBoostFactor:C,effectiveGravityG:ee.effectiveGravityG,oneill:ee,currentXcDistM:u(e.currentXcDistM),bestXcDistM:u(e.bestXcDistM),maxAltitudeM:u(e.maxAltitudeM)}}function M(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.nodeType===3&&t.parentElement)return M(t.parentElement);if(t.isContentEditable===!0)return!0;if(typeof t.contentEditable==`string`){let e=t.contentEditable.trim().toLowerCase();if(e===``||e===`true`||e===`plaintext-only`)return!0}if(typeof t.tagName==`string`){let e=t.tagName.toUpperCase();if(e===`INPUT`||e===`TEXTAREA`||e===`SELECT`)return!0}if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`contenteditable`);if(e!==null&&e.trim().toLowerCase()!==`false`)return!0;let n=t.getAttribute(`role`)?.trim().toLowerCase();if(n===`textbox`||n===`searchbox`||n===`combobox`)return!0}catch{}return!1}function N(e,t){if(M(e.target))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(M(t[0]))return!0;for(let e=1;e<t.length;e++)if(M(t[e]))return!0}catch{}if(t)try{if(M(t.activeElement))return!0}catch{}return!1}function ie(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`))return!0}catch{}try{if(e.body?.classList?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null)return!0}catch{}return!1}function P(e){if(!e||typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`dialog[open]`)!=null||e.querySelector(`[aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function ae(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Digit6`||N(e,t)||ie(t)||P(t))}function oe(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`Escape`&&e.key!==`Escape`||N(e,t)||ie(t)||P(t))}var se=`arcward:craft-flight-envelope`;function F(e){return e===`surface-aero`||e===`stratosphere-blend`||e===`exosphere-rcs`||e===`orbital-handoff`||e===`oneill-axial-lowg`}function ce(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=x(t,`regime`);if(!F(n))return null;let r=x(t,`aeroAuthority`),i=l(typeof r==`number`?r:1,0,1),a=x(t,`rcsAuthority`),o=l(typeof a==`number`?a:1-i,0,1),s=x(t,`lateralNudgeSM`),c=typeof s==`number`&&Number.isFinite(s)?s:0,u=x(t,`landingWarning`),d=typeof u==`string`&&u.trim().length>0?u.trim():null;return{regime:n,aeroAuthority:i,rcsAuthority:o,orbitalHandoffReady:!!x(t,`orbitalHandoffReady`),ceilingExceeded:!!x(t,`ceilingExceeded`),overOptionBWindow:!!x(t,`overOptionBWindow`),landingSafe:x(t,`landingSafe`)!==!1,landingWarning:d,lateralNudgeSM:c}}function le(e){let t=Math.round(l(e.aeroAuthority,0,1)*100),n=Math.round(l(e.rcsAuthority,0,1)*100);if(e.ceilingExceeded)return{mode:`warn`,label:`0.85 R Ceiling`,detail:e.landingWarning??`Descend below O'Neill 0.85 R ceiling`};if(e.overOptionBWindow&&!e.landingSafe){let t=e.lateralNudgeSM>=0?`spinward`:`anti-spinward`,n=Math.abs(e.lateralNudgeSM)>1?`Shift ${Math.round(Math.abs(e.lateralNudgeSM))} m ${t} to Land Strip`:`Shift to Option B Land Strip`;return{mode:`warn`,label:`Glass Bay Warning`,detail:e.landingWarning??n}}return e.orbitalHandoffReady||e.regime===`orbital-handoff`?{mode:`orbital`,label:`Orbital Handoff Ready`,detail:`RCS ${n}% · M6 System Space`}:e.regime===`exosphere-rcs`?{mode:`rcs`,label:`RCS Exosphere`,detail:`Aero ${t}% · RCS ${n}%`}:e.regime===`stratosphere-blend`?{mode:`blend`,label:`Aero/RCS Blend`,detail:`Aero ${t}% · RCS ${n}%`}:e.regime===`oneill-axial-lowg`?{mode:`orbital`,label:`Axial Low-G`,detail:`Aero ${t}% · RCS ${n}%`}:{mode:`aero`,label:`Aero Lift`,detail:`Aero ${t}% · RCS ${n}%`}}var ue=`arcward:system-space-render`;function de(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=x(t,`active`);if(typeof n!=`boolean`)return null;let r=x(t,`plumeClimbPhase`),i=x(t,`jumpPhase`),a=x(t,`jumpStage`),o=typeof r==`string`&&r.trim().length>0?r.trim():typeof i==`string`&&i.trim().length>0?i.trim():typeof a==`string`&&a.trim().length>0?a.trim():`idle`,s=x(t,`targetRingName`),c=typeof s==`string`&&s.trim().length>0?s.trim():null,l=x(t,`ringPos`),d=l&&typeof l==`object`&&!Array.isArray(l)?l:null,f=d?x(d,`h`):void 0,p=typeof f==`number`&&Number.isFinite(f)&&f>0?f:0,m=x(t,`orbitalAltitudeKm`),h=x(t,`cameraDistanceKm`),g=typeof m==`number`&&Number.isFinite(m)?Math.max(0,u(m)):typeof h==`number`&&Number.isFinite(h)?Math.max(0,u(h)):p>0?Math.max(0,u(p/1e3)):0,_=x(t,`oneillBandPairs`),v=typeof _==`number`&&Number.isFinite(_)&&_>0,y=x(t,`mirrorDeploy`);return{active:n,jumpPhase:o,isOneillOptionB:!!(v||typeof y==`number`&&Number.isFinite(y)&&y>0||x(t,`isOneillOptionB`)||x(t,`optionBMirrorsActive`)),targetRingName:c,orbitalAltitudeKm:g}}function fe(e){let t=e.jumpPhase.toLowerCase();if(t!==`idle`&&t!==`none`&&t!==`ground`){let t=e.targetRingName?` -> ${e.targetRingName}`:``;return{mode:`orbital`,label:`M6 Jump · ${e.jumpPhase}`,detail:e.isOneillOptionB?`3L+3W 45° Mirrors${t}`:`System Space${t}`}}return{mode:`orbital`,label:`M6 System Space`,detail:e.isOneillOptionB?`O’Neill 3L+3W · 45° Mirrors`:e.orbitalAltitudeKm>0?`Orbital ${e.orbitalAltitudeKm.toFixed(1)} km`:`Orbital Exterior View`}}var I=`aw-soaring-hud-style`,pe=250,L=new WeakMap,R=`
.aw-sh-root {
  box-sizing: border-box;
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 36;
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 6px;
  max-width: calc(100vw - 24px);
  pointer-events: none;
  font: 500 12px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #f0f6ff;
}
body:where(:has(.aw-p-audio-captions:not([hidden]):not(:empty))) .aw-sh-root {
  bottom: 64px;
}
body:where(:has(.aw-toast.aw-show), :has(.aw-p-tool-dock:not([hidden]))) .aw-sh-root {
  bottom: 68px;
}
body:where(
  :has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]):not(:empty)),
  :has(.aw-p-tool-dock:not([hidden])):has(.aw-toast.aw-show),
  :has(.aw-p-tool-dock:not([hidden])):has(.aw-p-audio-captions:not([hidden]):not(:empty))
) .aw-sh-root {
  bottom: 112px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) .aw-sh-root {
  bottom: 116px;
}
body:where(:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-sh-root {
  bottom: 152px;
}
body:where(
  :has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])),
  :has(.aw-p-tool-dock:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))
) .aw-sh-root {
  bottom: 162px;
}
body:where(
  :has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])),
  :has(.aw-p-tool-dock:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))
) .aw-sh-root {
  bottom: 198px;
}
body:where(:has(.aw-p-tool-dock:not([hidden])):has(.aw-toast.aw-show):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) .aw-sh-root {
  bottom: 242px;
}
.aw-sh-pill {
  box-sizing: border-box;
  pointer-events: auto;
  appearance: none;
  max-width: calc(100vw - 24px);
  overflow: hidden;
  text-overflow: ellipsis;
  border: 1px solid rgba(176, 222, 255, 0.36);
  border-radius: 999px;
  background: rgba(10, 16, 26, 0.88);
  color: #f0f6ff;
  font: inherit;
  padding: 6px 12px;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
  backdrop-filter: blur(8px);
}
.aw-sh-pill:hover,
.aw-sh-pill:focus-visible {
  background: rgba(18, 28, 44, 0.94);
  outline: 2px solid #93d5ff;
  outline-offset: 2px;
}
.aw-sh-panel {
  box-sizing: border-box;
  pointer-events: auto;
  width: 262px;
  max-width: calc(100vw - 28px);
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  overflow-wrap: anywhere;
  border: 1px solid rgba(176, 222, 255, 0.34);
  border-radius: 12px;
  background: rgba(10, 16, 26, 0.92);
  color: #f0f6ff;
  padding: 10px 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-sh-panel[hidden],
.aw-sh-envelope[hidden],
.aw-sh-strip-banner[hidden],
.aw-sh-craft-env[hidden] {
  display: none;
}
.aw-sh-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-sh-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: #f4f9ff;
}
.aw-sh-close,
.aw-sh-reset,
.aw-sh-copy {
  appearance: none;
  border: 1px solid rgba(190, 224, 255, 0.36);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  color: #f0f6ff;
  font: inherit;
  font-size: 11px;
  padding: 2px 7px;
  cursor: pointer;
}
.aw-sh-copy {
  background: #075985;
  border-color: rgba(125, 211, 252, 0.65);
  color: #f8fafc;
  font-weight: 600;
}
.aw-sh-copy:hover,
.aw-sh-copy:focus-visible {
  background: #0369a1;
  outline: 2px solid #93d5ff;
  outline-offset: 1px;
}
.aw-sh-close:hover,
.aw-sh-close:focus-visible,
.aw-sh-reset:hover,
.aw-sh-reset:focus-visible,
.aw-sh-unit-btn:hover,
.aw-sh-unit-btn:focus-visible {
  background: rgba(255, 255, 255, 0.18);
  outline: 2px solid #93d5ff;
  outline-offset: 1px;
}
.aw-sh-advisor {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  font-size: 11px;
  background: #102a43;
  color: #e0f2fe;
  border: 1px solid rgba(125, 211, 252, 0.42);
  font-variant-numeric: tabular-nums;
}
.aw-sh-advisor[data-advisor-mode="thermal-lift"] {
  background: #064e3b;
  color: #d1fae5;
  border-color: rgba(52, 211, 153, 0.55);
}
.aw-sh-advisor[data-advisor-mode="descend"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.55);
}
.aw-sh-advisor-mode {
  font-weight: 700;
  white-space: nowrap;
}
.aw-sh-advisor-tip {
  font-size: 10px;
  text-align: right;
  opacity: 0.95;
}
.aw-sh-craft-env {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  font-size: 11px;
  background: #102a43;
  color: #e0f2fe;
  border: 1px solid rgba(125, 211, 252, 0.45);
  font-variant-numeric: tabular-nums;
}
.aw-sh-craft-env[data-craft-env-mode="orbital"] {
  background: #3b0764;
  color: #f3e8ff;
  border-color: rgba(192, 132, 252, 0.6);
}
.aw-sh-craft-env[data-craft-env-mode="rcs"],
.aw-sh-craft-env[data-craft-env-mode="blend"] {
  background: #0c4a6e;
  color: #e0f2fe;
  border-color: rgba(56, 189, 248, 0.55);
}
.aw-sh-craft-env[data-craft-env-mode="warn"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.65);
}
.aw-sh-craft-env-label {
  font-weight: 700;
  white-space: nowrap;
}
.aw-sh-craft-env-detail {
  font-size: 10px;
  text-align: right;
  opacity: 0.95;
}
.aw-sh-foot-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.aw-sh-copy-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.aw-sh-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.aw-sh-regime-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: #102a43;
  color: #e0f2fe;
  border: 1px solid rgba(125, 211, 252, 0.45);
}
.aw-sh-regime-badge[data-flight-regime="climbing"] {
  background: #064e3b;
  color: #d1fae5;
  border-color: rgba(52, 211, 153, 0.55);
}
.aw-sh-regime-badge[data-flight-regime="gliding"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.55);
}
.aw-sh-regime-badge[data-flight-regime="zero-g-axis"] {
  background: #3b0764;
  color: #f3e8ff;
  border-color: rgba(192, 132, 252, 0.6);
}
.aw-sh-units {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.aw-sh-unit-btn {
  appearance: none;
  border: 1px solid rgba(176, 222, 255, 0.36);
  border-radius: 6px;
  background: #111c2e;
  color: #f0f6ff;
  font: 600 11px/1.2 system-ui, -apple-system, sans-serif;
  padding: 3px 7px;
  cursor: pointer;
}
.aw-sh-unit-btn[aria-pressed="true"] {
  background: #075985;
  border-color: #7dd3fc;
  color: #ffffff;
}
.aw-sh-envelope {
  border: 1px solid rgba(125, 211, 252, 0.32);
  border-radius: 9px;
  background: rgba(14, 24, 42, 0.88);
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-sh-env-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.aw-sh-env-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.aw-sh-env-val {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #f4f9ff;
}
.aw-sh-env-val[data-near-ceiling="true"] {
  color: #fde68a;
}
.aw-sh-strip-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 7px;
  font-size: 11px;
  font-weight: 700;
  background: #064e3b;
  color: #d1fae5;
  border: 1px solid rgba(52, 211, 153, 0.5);
}
.aw-sh-strip-banner[data-strip-kind="window"] {
  background: #78350f;
  color: #fef3c7;
  border-color: rgba(251, 191, 36, 0.6);
}
.aw-sh-strip-layout {
  font: 600 10px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  opacity: 0.92;
}
.aw-sh-vario-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-sh-vario-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 11px;
  color: #c8def5;
}
.aw-sh-vario-val {
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #f4f9ff;
}
.aw-sh-vario-val[data-regime="climb"] {
  color: #6ee7b7;
}
.aw-sh-vario-val[data-regime="sink"] {
  color: #fcd34d;
}
.aw-sh-bar-track {
  position: relative;
  height: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}
.aw-sh-bar-zero {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 2px;
  transform: translateX(-50%);
  background: rgba(240, 248, 255, 0.6);
}
.aw-sh-bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 0%;
  background: #6ee7b7;
  transition: width 120ms linear, left 120ms linear;
}
.aw-sh-bar-fill[data-regime="sink"] {
  background: #fbbf24;
}
.aw-sh-bar-fill[data-regime="neutral"] {
  background: #93c5fd;
}
.aw-sh-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.aw-sh-cell {
  border: 1px solid rgba(176, 222, 255, 0.22);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  padding: 5px 7px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-sh-label {
  font-size: 10px;
  color: #b8d4f0;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.aw-sh-val {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #f4f9ff;
}
.aw-sh-biome {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid rgba(176, 222, 255, 0.28);
  background: rgba(16, 36, 58, 0.78);
  color: #e2f1ff;
  font-size: 10.5px;
  line-height: 1.32;
}
.aw-sh-biome-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.aw-sh-biome-name {
  font-weight: 700;
  color: #93d5ff;
}
.aw-sh-biome-bias {
  font-weight: 600;
  color: #d1fae5;
  white-space: nowrap;
}
.aw-sh-biome-tip {
  color: #c8def5;
  font-size: 10px;
}
.aw-sh-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: #c8def5;
}
@media (max-width: 600px) {
  .aw-sh-panel {
    width: calc(100vw - 24px);
    max-width: calc(100vw - 24px);
    max-height: calc(100dvh - 180px);
    padding: 9px 10px;
  }
  .aw-sh-pill {
    max-width: calc(100vw - 24px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-sh-bar-fill {
    transition: none;
  }
}
html.aw-clean .aw-sh-root,
body.aw-clean .aw-sh-root,
.aw-ui.aw-clean .aw-sh-root,
body:has(.aw-ui.aw-clean) .aw-sh-root,
.aw-clean .aw-sh-root {
  display: none;
}
@media (forced-colors: active) {
  .aw-sh-panel,
  .aw-sh-advisor,
  .aw-sh-craft-env,
  .aw-sh-biome,
  .aw-sh-cell,
  .aw-sh-envelope,
  .aw-sh-regime-badge,
  .aw-sh-strip-banner {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    forced-color-adjust: auto;
  }
  .aw-sh-title,
  .aw-sh-biome-name,
  .aw-sh-biome-bias,
  .aw-sh-biome-tip,
  .aw-sh-label,
  .aw-sh-val,
  .aw-sh-foot {
    color: CanvasText;
  }
  .aw-sh-pill,
  .aw-sh-close,
  .aw-sh-reset,
  .aw-sh-copy,
  .aw-sh-unit-btn {
    background: ButtonFace;
    color: ButtonText;
    border-color: ButtonText;
    forced-color-adjust: auto;
  }
  .aw-sh-pill:hover:not(:disabled),
  .aw-sh-pill:focus-visible,
  .aw-sh-close:hover:not(:disabled),
  .aw-sh-close:focus-visible,
  .aw-sh-reset:hover:not(:disabled),
  .aw-sh-reset:focus-visible,
  .aw-sh-copy:hover:not(:disabled),
  .aw-sh-copy:focus-visible,
  .aw-sh-unit-btn:hover:not(:disabled),
  .aw-sh-unit-btn:focus-visible {
    background: ButtonFace;
    color: ButtonText;
    border-color: Highlight;
    outline: 2px solid Highlight;
  }
  .aw-sh-pill:disabled,
  .aw-sh-close:disabled,
  .aw-sh-reset:disabled,
  .aw-sh-copy:disabled,
  .aw-sh-unit-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-sh-unit-btn[aria-pressed="true"],
  .aw-sh-unit-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-sh-unit-btn[aria-pressed="true"]:focus-visible {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
}
`;function z(e){if(typeof e==`function`)try{e()}catch{}}function me(e){let t=L.get(e)??0;if(L.set(e,t+1),t===0&&e.head&&typeof e.createElement==`function`)try{if(!e.getElementById(I)){let t=e.createElement(`style`);t.id=I,t.textContent=R,e.head.appendChild(t)}}catch{}let n=!1;return()=>{if(n)return;n=!0;let t=L.get(e)??0;if(t<=1){L.delete(e);try{e.getElementById(I)?.remove()}catch{}}else L.set(e,t-1)}}function he(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{typeof CustomEvent==`function`?e.dispatchEvent(new CustomEvent(t,{detail:n})):e.dispatchEvent({type:t,detail:n})}catch{}}function B(e,t={}){let n=t.doc===void 0?typeof document<`u`?document:null:t.doc,r=t.win===void 0?typeof window<`u`?window:null:t.win,s=t.nowMs??(()=>performance.now()),c=typeof t.sampleMs==`number`&&Number.isFinite(t.sampleMs)&&t.sampleMs>=0?t.sampleMs:pe,l=t.mountHud!==!1&&n!=null,u=te(),d=!1,f=!1,p=t.initialUnit===`kmh`?`kmh`:`mps`,m,h=null,g=null,_=null,v=null,x=null,S=null,C=null,w=null,T=null,E=null,D=null,O=null,k=null,j=null,M=null,N=null,P=null,F=i(e.spec),I=new WeakSet,L=new WeakSet,R=null,B=null,V=null,H=null,U=null,W=null,G=null,K=null,ge=null,_e=null,q=null,J=null,Y=null,ve=null,ye=null,be=null,xe=null,Se=null,X=null,Z=null,Ce=``,Q=re(u,e.spec,e.readLiveView?.()?.pos??{ts0:0,s:0,u:0,h:0},e.readLiveView?.()?.look?.[0]??0,s()),$=t=>{if(d||!v)return;v.setAttribute(`aria-expanded`,String(f));let n=b(t.teClimbMps,p);if(v.textContent=`${n} · ${t.centeringLabel} · L/D ${t.effectiveLD.toFixed(0)}:1 (Alt+Shift+6)`,S&&(S.textContent=t.isCylinder?`O'Neill Soaring · ${t.ringName}`:`Soaring Vario · ${t.ringName}`),C&&(C.dataset.flightRegime=t.flightRegime,Ce!==t.flightRegimeLabel&&(C.textContent=t.flightRegimeLabel,Ce=t.flightRegimeLabel)),w&&w.setAttribute(`aria-pressed`,p===`mps`?`true`:`false`),T&&T.setAttribute(`aria-pressed`,p===`kmh`?`true`:`false`),E&&(E.dataset.advisorMode=t.liftAdvisor.mode),D&&(D.textContent=t.liftAdvisor.label),O&&(O.textContent=t.liftAdvisor.advice),F=i(e.spec),R&&(R.textContent=F.biomeName),B&&(B.textContent=F.liftBiasLabel),V&&(V.textContent=F.ridgeTip),k){if(P?.active){let e=fe(P);k.hidden=!1,k.dataset.craftEnvMode=e.mode,j&&(j.textContent=e.label),M&&(M.textContent=e.detail)}else if(!N)k.hidden=!0;else{let e=le(N);k.hidden=!1,k.dataset.craftEnvMode=e.mode,j&&(j.textContent=e.label),M&&(M.textContent=e.detail)}}if(H){let e=p===`kmh`?(6*o).toFixed(1):`6`;H.textContent=`Total-Energy Vario (-${e}..+${e} ${p===`kmh`?`km/h`:`m/s`})`}if(U&&(U.textContent=n,U.dataset.regime=t.regime),W&&G){W.setAttribute(`aria-valuenow`,t.teClimbMps.toFixed(2)),G.dataset.regime=t.regime;let e=Math.min(50,Math.abs(t.varioNorm)*50);t.varioNorm>=0?(G.style.left=`50%`,G.style.width=`${e.toFixed(1)}%`):(G.style.left=`${(50-e).toFixed(1)}%`,G.style.width=`${e.toFixed(1)}%`)}K&&(K.hidden=!t.oneill.supported),t.oneill.supported&&(ge&&(ge.textContent=`${t.oneill.effectiveGravityG.toFixed(2)} g (${t.oneill.effectiveGravityMps2.toFixed(1)} m/s²)`),_e&&(_e.dataset.nearCeiling=t.oneill.nearCeiling?`true`:`false`,_e.textContent=t.oneill.ceilingHeadroomM<=0?`At Ceiling (${t.oneill.ceilingM.toLocaleString(`en-US`)} m)`:`+${t.oneill.ceilingHeadroomM.toLocaleString(`en-US`)} m (cap ${t.oneill.ceilingM.toLocaleString(`en-US`)} m)`),q&&(q.hidden=!t.oneill.strip.supported,t.oneill.strip.supported&&(q.dataset.stripKind=t.oneill.strip.stripKind,J&&(J.textContent=t.oneill.strip.stripLabel),Y&&(Y.textContent=t.oneill.strip.layoutLabel)))),ve&&(ve.textContent=t.centeringLabel),ye&&(ye.textContent=t.isCylinder&&t.lowGBoostFactor>1.05?`${t.effectiveLD.toFixed(1)}:1 (${t.lowGBoostFactor.toFixed(1)}× 0g)`:`${t.effectiveLD.toFixed(1)}:1`),be&&(be.textContent=A(t.bestXcDistM)),xe&&(xe.textContent=A(t.currentXcDistM)),Se&&(Se.textContent=`AGL ${Math.round(t.aglM)} m · ${y(t.speedMps,p)}`)},we=()=>{if(d)return Q;let r=e.readLiveView?.(),i=r?.pos??{ts0:0,s:0,u:0,h:0},o=r?.look?.[0]??0,c;if(typeof t.readGroundH==`function`)try{c=t.readGroundH(i)}catch{c=void 0}return Q=re(u,e.spec,i,o,s(),c),$(Q),he(n,a,{expanded:f,speedUnit:p,snapshot:Q}),Q},Te=e=>{d||(f=!!e,x&&(x.hidden=!f),v&&v.setAttribute(`aria-expanded`,String(f)),he(n,a,{expanded:f,speedUnit:p,snapshot:Q}))},Ee=e=>{if(d)return;let t=e===`kmh`?`kmh`:`mps`;p!==t&&(p=t,$(Q),he(n,a,{expanded:f,speedUnit:p,snapshot:Q}))},De=()=>(Te(!f),f),Oe=()=>d?Q:(ne(u,!0),we()),ke=()=>ee(Q,p),Ae=async e=>{if(typeof t.copyText==`function`)try{return await t.copyText(e),!0}catch{return!1}let i=r?.navigator??(typeof navigator<`u`?navigator:void 0);if(i?.clipboard&&typeof i.clipboard.writeText==`function`)try{return await i.clipboard.writeText(e),!0}catch{}if(n?.body&&typeof n.execCommand==`function`){let t=n.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,n.body.appendChild(t);try{return t.select(),!!n.execCommand(`copy`)}catch{return!1}finally{t.remove()}}return!1},je=async()=>{if(d)return!1;let e=ke(),t=await Ae(e);return!d&&(Z&&(Z.textContent=t?`Copied flight telemetry snapshot to clipboard.`:`Could not copy flight telemetry snapshot.`),X&&(X.textContent=t?`Copied`:`Failed`,h!==null&&clearTimeout(h),h=setTimeout(()=>{h=null,!d&&X&&(X.textContent=`Copy`)},1800)),t)},Me=e=>{let t=e;t.code!==`Escape`&&!ae(t,n)&&e.stopPropagation()};if(l&&n&&typeof n.createElement==`function`){g=me(n),_=n.createElement(`div`),_.className=`aw-sh-root`,_.setAttribute(`role`,`region`),_.setAttribute(`aria-label`,`Sailplane soaring variometer`),v=n.createElement(`button`),v.type=`button`,v.className=`aw-sh-pill`,v.setAttribute(`aria-expanded`,`false`),v.addEventListener(`click`,()=>De()),x=n.createElement(`div`),x.className=`aw-sh-panel`,x.hidden=!0;let e=n.createElement(`div`);e.className=`aw-sh-head`,S=n.createElement(`h2`),S.className=`aw-sh-title`;let t=n.createElement(`button`);t.type=`button`,t.className=`aw-sh-close`,t.textContent=`Close`,t.addEventListener(`click`,()=>{Te(!1),ie(n)||v?.focus?.()}),e.appendChild(S),e.appendChild(t);let r=n.createElement(`div`);r.className=`aw-sh-toolbar`,C=n.createElement(`span`),C.className=`aw-sh-regime-badge`,C.dataset.shFlightRegime=`true`,C.dataset.flightRegime=`cruising`,C.setAttribute(`role`,`status`),C.setAttribute(`aria-live`,`polite`),C.textContent=`Cruising`;let i=n.createElement(`div`);i.className=`aw-sh-units`,i.setAttribute(`role`,`group`),i.setAttribute(`aria-label`,`Speed units`),w=n.createElement(`button`),w.type=`button`,w.className=`aw-sh-unit-btn`,w.dataset.shUnit=`mps`,w.textContent=`m/s`,w.setAttribute(`aria-pressed`,p===`mps`?`true`:`false`),w.addEventListener(`click`,()=>Ee(`mps`)),T=n.createElement(`button`),T.type=`button`,T.className=`aw-sh-unit-btn`,T.dataset.shUnit=`kmh`,T.textContent=`km/h`,T.setAttribute(`aria-pressed`,p===`kmh`?`true`:`false`),T.addEventListener(`click`,()=>Ee(`kmh`)),i.appendChild(w),i.appendChild(T),r.appendChild(C),r.appendChild(i),E=n.createElement(`div`),E.className=`aw-sh-advisor`,E.dataset.shLiftAdvisor=`true`,E.dataset.advisorMode=`ridge-glide`,D=n.createElement(`span`),D.className=`aw-sh-advisor-mode`,D.dataset.shAdvisorLabel=`true`,D.textContent=`Ridge Glide`,O=n.createElement(`span`),O.className=`aw-sh-advisor-tip`,O.dataset.shAdvisorTip=`true`,E.appendChild(D),E.appendChild(O),k=n.createElement(`div`),k.className=`aw-sh-craft-env`,k.dataset.shCraftEnv=`true`,k.dataset.craftEnvMode=`aero`,k.setAttribute(`role`,`status`),k.setAttribute(`aria-live`,`polite`),k.hidden=!0,j=n.createElement(`span`),j.className=`aw-sh-craft-env-label`,j.dataset.shCraftEnvLabel=`true`,M=n.createElement(`span`),M.className=`aw-sh-craft-env-detail`,M.dataset.shCraftEnvDetail=`true`,k.appendChild(j),k.appendChild(M);let a=n.createElement(`div`);a.className=`aw-sh-vario-box`;let o=n.createElement(`div`);o.className=`aw-sh-vario-head`,H=n.createElement(`span`),H.textContent=`Total-Energy Vario (-6..+6 m/s)`,U=n.createElement(`span`),U.className=`aw-sh-vario-val`,U.dataset.regime=`neutral`,o.appendChild(H),o.appendChild(U),W=n.createElement(`div`),W.className=`aw-sh-bar-track`,W.setAttribute(`role`,`meter`),W.setAttribute(`aria-label`,`Total-Energy variometer climb rate`),W.setAttribute(`aria-valuemin`,`-6`),W.setAttribute(`aria-valuemax`,`6`),W.setAttribute(`aria-valuenow`,`0`);let s=n.createElement(`div`);s.className=`aw-sh-bar-zero`,s.setAttribute(`aria-hidden`,`true`),G=n.createElement(`div`),G.className=`aw-sh-bar-fill`,G.dataset.regime=`neutral`,W.appendChild(s),W.appendChild(G),a.appendChild(o),a.appendChild(W),K=n.createElement(`div`),K.className=`aw-sh-envelope`,K.dataset.shEnvelope=`oneill`,K.hidden=!0;let c=n.createElement(`div`);c.className=`aw-sh-env-grid`;let l=(e,t)=>{let r=n.createElement(`div`);r.className=`aw-sh-env-cell`;let i=n.createElement(`span`);i.className=`aw-sh-label`,i.textContent=e;let a=n.createElement(`span`);return a.className=`aw-sh-env-val`,a.dataset[t]=`true`,r.appendChild(i),r.appendChild(a),c.appendChild(r),a};ge=l(`Spin Gravity g(h)`,`shGravity`),_e=l(`Ceiling (0.85 R)`,`shHeadroom`),q=n.createElement(`div`),q.className=`aw-sh-strip-banner`,q.dataset.shStrip=`banner`,q.dataset.stripKind=`land`,q.hidden=!0,J=n.createElement(`span`),J.dataset.shStripText=`true`,Y=n.createElement(`span`),Y.className=`aw-sh-strip-layout`,Y.dataset.shStripLayout=`true`,q.appendChild(J),q.appendChild(Y),K.appendChild(c),K.appendChild(q);let u=n.createElement(`div`);u.className=`aw-sh-grid`;let d=e=>{let t=n.createElement(`div`);t.className=`aw-sh-cell`;let r=n.createElement(`span`);r.className=`aw-sh-label`,r.textContent=e;let i=n.createElement(`span`);return i.className=`aw-sh-val`,t.appendChild(r),t.appendChild(i),u.appendChild(t),i};ve=d(`Thermal Core`),ye=d(`Effective L/D`),be=d(`XC Best`),xe=d(`Current Leg`);let f=n.createElement(`div`);f.className=`aw-sh-foot`,Se=n.createElement(`span`);let m=n.createElement(`div`);m.className=`aw-sh-foot-actions`,X=n.createElement(`button`),X.type=`button`,X.className=`aw-sh-copy`,X.dataset.shAction=`copy-snapshot`,X.setAttribute(`aria-label`,`Copy flight telemetry snapshot`),X.textContent=`Copy`,X.addEventListener(`click`,()=>{je()});let h=n.createElement(`button`);h.type=`button`,h.className=`aw-sh-reset`,h.textContent=`Reset XC`,h.addEventListener(`click`,()=>{Oe()}),m.appendChild(X),m.appendChild(h),f.appendChild(Se),f.appendChild(m),Z=n.createElement(`span`),Z.className=`aw-sh-copy-status`,Z.dataset.shCopyStatus=`true`,Z.setAttribute(`role`,`status`),Z.setAttribute(`aria-live`,`polite`);let y=n.createElement(`div`);y.className=`aw-sh-biome`,y.setAttribute(`data-sh-biome`,`true`);let b=n.createElement(`div`);b.className=`aw-sh-biome-head`,R=n.createElement(`span`),R.className=`aw-sh-biome-name`,B=n.createElement(`span`),B.className=`aw-sh-biome-bias`,b.appendChild(R),b.appendChild(B),V=n.createElement(`span`),V.className=`aw-sh-biome-tip`,y.appendChild(b),y.appendChild(V),x.appendChild(e),x.appendChild(r),x.appendChild(E),x.appendChild(k),x.appendChild(y),x.appendChild(a),x.appendChild(K),x.appendChild(u),x.appendChild(f),x.appendChild(Z),_.appendChild(v),_.appendChild(x),_.addEventListener(`keydown`,Me),(n.body??n.documentElement)?.appendChild(_)}let Ne=e=>{if(d)return;let t=e;f&&oe(t,n)?(t.preventDefault?.(),t.stopPropagation?.(),Te(!1),ie(n)||v?.focus?.()):ae(t,n)&&(t.preventDefault?.(),De())};r?.addEventListener?.(`keydown`,Ne,!0);let Pe=e=>{if(d||!e||I.has(e))return;I.add(e);let t=ce(e.detail);t&&(N=t,$(Q))};n?.addEventListener?.(se,Pe,{passive:!0}),r?.addEventListener?.(se,Pe,{passive:!0});let Fe=e=>{if(d||!e||L.has(e))return;L.add(e);let t=de(e.detail);t&&(P=t.active?t:null,$(Q))};n?.addEventListener?.(ue,Fe,{passive:!0}),r?.addEventListener?.(ue,Fe,{passive:!0});let Ie=e.sim?.on(`view`,()=>{d||we()}),Le=e.onRingChange?.(()=>{d||(N=null,P=null,F=i(e.spec),ne(u,!0),we())});return $(Q),he(n,a,{expanded:f,speedUnit:p,snapshot:Q}),c>0&&(m=setInterval(()=>{d||we()},c)),{get expanded(){return f&&!d},get speedUnit(){return p},setExpanded:Te,toggleExpanded:De,setSpeedUnit:Ee,getTelemetrySnapshotText:ke,copyTelemetrySnapshot:je,sampleNow:we,resetBest:Oe,getSnapshot:()=>Q,getCraftEnvelope:()=>N,getSystemSpaceSignal:()=>P,getBiomeThermalContext:()=>F,stop(){d||(d=!0,f=!1,N=null,P=null,h!==null&&(clearTimeout(h),h=null),m!==void 0&&(clearInterval(m),m=void 0),z(Ie),z(Le),z(()=>n?.removeEventListener?.(se,Pe)),z(()=>r?.removeEventListener?.(se,Pe)),z(()=>n?.removeEventListener?.(ue,Fe)),z(()=>r?.removeEventListener?.(ue,Fe)),z(()=>r?.removeEventListener?.(`keydown`,Ne,!0)),z(()=>_?.removeEventListener?.(`keydown`,Me)),z(()=>_?.remove?.()),_=null,v=null,x=null,k=null,j=null,M=null,R=null,B=null,V=null,X=null,Z=null,z(g),g=null)}}}export{B as attachSoaringHud};