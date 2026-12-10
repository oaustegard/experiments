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
import{Kn as e,qn as t}from"./frame-yield-Ci6ZZjFz.js";var n=`arcward.atlas.v1`,r=`arcward:ring-atlas-status`,i=64,a=/^[a-z0-9][a-z0-9-]{0,63}$/;function o(e){if(typeof e!=`string`)return``;let t=e.trim();if(!t||t===`null`)return``;try{let e=new URL(t);return e.protocol!==`http:`&&e.protocol!==`https:`||e.origin===`null`?``:e.origin}catch{return``}}function s(t,n){if(!t||!Number.isFinite(n)||n<=0)return 0;let r=n/64,i=Number.isFinite(t.ts0)&&Number.isFinite(r)&&r>0?e(t.ts0,r)*64:0,a=Number.isFinite(i)?e(i,n):0,o=a+(Number.isFinite(t.s)?e(t.s,n):0),s=e(Number.isFinite(o)?o:a,n);return s===0?0:s}var c=[{id:`all`,label:`All`},{id:`peaks`,label:`Peaks`},{id:`coasts`,label:`Coasts`},{id:`structures`,label:`Structures`},{id:`strips`,label:`Strips`}];function l(e){return(typeof e?.generator==`string`?e.generator.trim().toLowerCase():``)||`ring-v1`}function u(e){if(e?.ends!==`caps`)return 0;if(typeof e.bands==`number`&&Number.isFinite(e.bands)){let t=Math.floor(e.bands);if(t<2)return 0;let n=t%2==0?t:t*2;return Math.min(24,n)}return l(e)===`oneill-banded-v1`?6:0}var d={"ring-v1":{peak:`High Arch Summit`,coast:`Spinward Coastal Bay`},"oneill-habitat-v1":{peak:`Cylinder Ridge Crest`,coast:`Axial Reservoir Shore`},"oneill-banded-v1":{peak:`Land-Strip Ridge`,coast:`Mullion Cove Basin`},"archipelago-v1":{peak:`Volcanic Island Peak`,coast:`Archipelago Reef Sound`},"canyon-rift-v1":{peak:`Rift Rim Escarpment`,coast:`Sunken Gorge Confluence`},"alpine-fjord-v1":{peak:`Glacial Horn Summit`,coast:`Deep Fjord Anchorage`},"terraced-garden-v1":{peak:`Upper Terrace Overlook`,coast:`Irrigated Delta Basin`},"volcanic-caldera-v1":{peak:`Caldera Rim Overlook`,coast:`Obsidian Thermal Cove`},"coral-atoll-v1":{peak:`Coral Cay Highpoint`,coast:`Turquoise Lagoon Atoll`},"desert-dunes-v1":{peak:`Star-Dune Crest`,coast:`Oasis Salt-Pan Edge`},"glacial-icecap-v1":{peak:`Nunatak Ice Spire`,coast:`Ice-Shelf Calving Bay`},"fist-of-god-v1":{peak:`Fist-of-God Crown`,coast:`Impact Sea Shoreline`},"karst-towers-v1":{peak:`Karst Spire Ridge`,coast:`Limestone River Bend`},"braided-delta-v1":{peak:`Alluvial Bluff Overlook`,coast:`Braided Delta Estuary`},"mesa-buttes-v1":{peak:`Sunlit Mesa Crown`,coast:`Redrock Wash Basin`},"basalt-columns-v1":{peak:`Hexagonal Basalt Headland`,coast:`Columnar Sea Terrace`},"salt-flats-v1":{peak:`Evaporite Rim Ridge`,coast:`Salar Mirror Brine Pan`},"cloud-forest-v1":{peak:`Tepui Emerald Tableland`,coast:`Misty Waterfall Basin`},"badlands-hoodoos-v1":{peak:`Hoodoo Amphitheater Crest`,coast:`Ochre Arroyo Wash`},"glacial-lagoons-v1":{peak:`Moraine Overlook Ridge`,coast:`Iceberg Meltwater Lagoon`},"sea-stacks-v1":{peak:`Sea-Stack Watch Bluff`,coast:`Surf Needle Inlet`},"limestone-cenotes-v1":{peak:`Karst Sinkhole Rim`,coast:`Cenote Emerald Pool`},"mangrove-deltas-v1":{peak:`Tidal Canopy Knoll`,coast:`Mangrove Creek Estuary`},"obsidian-steppes-v1":{peak:`Obsidian Escarpment Crest`,coast:`Black-Glass Tide Flats`},"bioluminescent-fjords-v1":{peak:`Auroral Fjord Overlook`,coast:`Luminous Bay Inlet`},"redwood-calderas-v1":{peak:`Old-Growth Caldera Rim`,coast:`Redwood Mist Tarn`}};function f(e){if(e?.ends!==`caps`)return`Open Ring`;let t=u(e);if(t>=2){let e=Math.floor(t/2);return`O'Neill ${e}+${e} Banded`}return`O'Neill Solid`}function p(e){let t=u(e);if(t<2)return[];let n=[],r=Math.floor(t/2);for(let e=0;e<t;e++){let i=e%2==1,a=Math.floor(e/2)+1;n.push({index:e,pairNumber:a,kind:i?`window`:`land`,label:i?`W${a}`:`L${a}`,sectorLabel:i?`Window ${a}/${r}`:`Land ${a}/${r}`,startFrac:e/t,endFrac:(e+1)/t})}return n}function m(t,n){let r=u(t);if(r<2)return!1;let i=typeof t?.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:1,a=e(Number.isFinite(n)?n:0,i);return Math.floor(a/i*r)%r%2==1}function h(t,n,r,i=`walk`){let a=typeof t?.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,o=typeof t?.widthM==`number`&&Number.isFinite(t.widthM)&&t.widthM>0?t.widthM:64e3,s=typeof t?.radiusM==`number`&&Number.isFinite(t.radiusM)&&t.radiusM>0?t.radiusM:41721,c=e(Number.isFinite(n)?n:0,a),l=t?.ends===`caps`?o*.42:o*.48,d=Math.max(-l,Math.min(l,Number.isFinite(r)?r:0)),f=u(t);if(f>=2&&m(t,c)){let t=a/f,n=Math.floor(c/a*f)%f;if(i===`fly`){let e=Math.min(s*.82,Math.max(40,Math.min(180,s*.08)));return{s:x(c,2)??c,u:x(d,2)??d,h:x(e,2)??e,mode:`fly`,adjusted:`window-fly`,reason:`Over glass window strip W${Math.floor(n/2)+1} — holding safe flight altitude (${Math.round(e)} m).`}}let r=n*t,o=(n+1)*t,l=c-r,u=o-c,p=Math.min(32,t*.12),m=l<=u?r-p:o+p,h=e(m,a);return{s:x(h,2)??h,u:x(d,2)??d,h:12,mode:`walk`,adjusted:`snapped-to-land`,reason:`Snapped off glass window strip W${Math.floor(n/2)+1} onto nearest land strip edge (walk mode).`}}let p=i===`fly`?Math.min(s*.82,Math.max(40,Math.min(160,s*.08))):12;return{s:x(c,2)??c,u:x(d,2)??d,h:x(p,2)??p,mode:i,adjusted:`none`,reason:`Teleported to s ${Math.round(c)} m · u ${Math.round(d)} m.`}}function ee(e,t){let n=b(e.ringKey),r=e.pathKind===`/w`?`/w`:`/r`,i=new URLSearchParams;e.pathKind===`/w`&&i.set(`flags`,`live-presence,explorer-avatars,shared-edits`);let a=l(e.spec);if(a&&a!==`ring-v1`&&i.set(`gen`,a),e.spec?.ends===`caps`){i.set(`ends`,`caps`);let t=u(e.spec);t>=2&&i.set(`bands`,String(t))}i.set(`s`,String(x(e.s,2)??0)),i.set(`u`,String(x(e.u,2)??0)),i.set(`h`,String(x(e.h,2)??0)),i.set(`yaw`,String(x(e.yaw,3)??0)),i.set(`pitch`,String(x(e.pitch,3)??0));let s=`${r}/${n}?${i.toString()}`,c=o(t);return c?`${c}${s}`:s}function g(t){let n=typeof t?.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,r=typeof t?.widthM==`number`&&Number.isFinite(t.widthM)&&t.widthM>0?t.widthM:64e3,i=typeof t?.radiusM==`number`&&Number.isFinite(t.radiusM)&&t.radiusM>0?t.radiusM:41721,a=u(t),o=a>=2,s=t?.ends===`caps`,c=l(t),f=e=>Math.round(r*e),p=t=>Math.round(e(t*n,n)),m=e=>s?Math.min(Math.floor(i*.8),e):e,h=o?.5/a:.08,ee=o?2.5/a:.42,g=o?4.5/a:.76,_=Object.hasOwn(d,c)?d[c]:void 0,v=_?.peak??`High Arch Summit`,y=_?.coast??`Spinward Coastal Bay`,b=[{id:`peak-high-arch`,title:v,category:`peaks`,badge:`Peak`,summary:`Elevated ridge vista tuned for ${c} overlooking the horizon curve.`,s:p(h),u:f(.18),h:m(280)},{id:`peak-rim-crest`,title:s?`Axial End-Cap Overlook`:`Rimward Mountain Crest`,category:`peaks`,badge:`Peak`,summary:s?`High-elevation vantage framing the curved end-cap hemisphere.`:`Highland crest with long sightlines toward the ring rim wall.`,s:p(ee),u:f(-.22),h:m(360)},{id:`coast-lagoon-bay`,title:y,category:`coasts`,badge:`Coast`,summary:`Lowland shoreline basin ideal for coastal surf, reflections & reefs.`,s:p(ee),u:f(.06),h:m(36)},{id:`coast-anti-spin-cape`,title:`Anti-Spinward Harbor Cape`,category:`coasts`,badge:`Coast`,summary:`Sheltered cape framing low-angle sunlight across calm waters.`,s:p(g),u:f(-.12),h:m(44)},{id:`struct-meridian-beacon`,title:s?`Zero-G Axial Dock Vista`:`Rim-Wall Meridian Beacon`,category:`structures`,badge:`Structure`,summary:s?`Central cylindrical landmark corridor beneath the spin axis.`:`Survey outpost aligned with the prime meridian and overhead ring arch.`,s:p(h),u:f(-.08),h:m(120)},{id:`struct-solar-observatory`,title:`Solar Meridian Observatory`,category:`structures`,badge:`Structure`,summary:`High-contrast landmark site oriented along the spinward daylight arc.`,s:p(g),u:f(.14),h:m(140)}];if(o){let e=Math.floor(a/2);for(let t=0;t<Math.min(3,e);t++){let n=t+1,r=(t*2+.5)/a;b.push({id:`strip-land-${n}`,title:`Land Strip ${n}/${e} Center (L${n})`,category:`strips`,badge:`L${n} · Land`,summary:`Centered inside solid O'Neill Land Strip ${n} of ${e}.`,s:p(r),u:0,h:m(80)})}b.push({id:`strip-window-1`,title:`Window Strip 1/${e} Edge (W1)`,category:`strips`,badge:`W1 · Glass`,summary:`60° sunlit glass window sector — safe-warp nudges walk clicks onto solid land automatically.`,s:p(1.5/a),u:0,h:m(120)})}else b.push({id:`strip-prime-meridian`,title:`Prime Meridian Corridor (0°)`,category:`strips`,badge:`Sector`,summary:`Zero-degree circumferential reference meridian.`,s:0,u:0,h:m(60)},{id:`strip-antipode-meridian`,title:`Antipodal Meridian Corridor (180°)`,category:`strips`,badge:`Sector`,summary:`Opposite hemisphere meridian halfway around the habitat circumference.`,s:p(.5),u:0,h:m(60)});return b}function _(e,t,n=``){let r=n.trim().toLowerCase();return e.filter(e=>t!==`all`&&e.category!==t?!1:!r||`${e.title} ${e.badge} ${e.summary} ${e.category}`.toLowerCase().includes(r))}function v(e,t,n,r,i){return ee({ringKey:t,pathKind:n,s:e.s,u:e.u,h:typeof e.h==`number`&&Number.isFinite(e.h)?e.h:12,yaw:0,pitch:0,spec:r},i)}function y(e){let t=``;for(let n=0;n<e.length;n++){let r=e.charCodeAt(n);r>=32&&r<127||r>=160?t+=e[n]:(r===9||r===10||r===13)&&(t+=` `)}return t.trim()}function b(e,t=`amber-hollow`){if(typeof e!=`string`)return t;let n=e.trim().toLowerCase().replace(/[^a-z0-9-]+/g,`-`).replace(/^-+|-+$/g,``).slice(0,64);return a.test(n)?n:t}function te(e){return typeof e==`string`&&(e===`/w`||e.startsWith(`/w/`))?`/w`:`/r`}function ne(e){return typeof e==`string`&&e.startsWith(`/`)&&!e.startsWith(`//`)}function re(e){let t=b(e,`amber-hollow`);return[{id:`classic-dawn`,title:`Classic Ringworld — Dawn Overlook`,badge:`Ringworld`,description:`Canonical open ringworld in golden morning sunlight.`,url:`/r/amber-hollow?t=0.38`},{id:`oneill-continuous`,title:`O'Neill Island Three (Continuous)`,badge:`Cylinder · Option A`,description:`32 km × 6.4 km enclosed hollow cylinder with continuous inner terrain.`,url:`/r/island-three?flags=oneill-cylinder&preset=island-three&ends=caps&bands=1&gen=oneill-habitat-v1`},{id:`oneill-banded`,title:`O'Neill Island Three (Banded 3+3 Windows)`,badge:`Cylinder · Option B`,description:`Three alternating 60° land valleys and 60° sunlit window strips.`,url:`/r/island-three?flags=oneill-cylinder&preset=island-three-banded&ends=caps&bands=6&gen=oneill-banded-v1`},{id:`rama-hollow`,title:`Rama Hollow Cylinder`,badge:`Cylinder · 50 km`,description:`50 km × 16 km monumental hollow cylinder with axial zero-g skylight.`,url:`/r/rama-habitat?flags=oneill-cylinder&preset=rama&ends=caps&bands=1&gen=oneill-habitat-v1`},{id:`living-explore`,title:`Living Explore Flagship`,badge:`Curated Bundle`,description:`Full curated living-world experience with weather, wildlife, audio & exploration tools.`,url:`/r/${t}?flags=living-explore`},{id:`shared-multiplayer`,title:`Shared Multiplayer World (/w/)`,badge:`Shared /w/`,description:`Switch ${t} into shared multiplayer mode with live presence, avatars & shared edits.`,url:`/w/${t}?flags=live-presence,explorer-avatars,shared-edits`}]}function x(e,t=2){if(typeof e!=`number`||!Number.isFinite(e))return null;let n=10**t,r=Math.round(e*n)/n;return Object.is(r,-0)?0:r}function ie(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=e=>Object.hasOwn(t,e)?t[e]:void 0,r=n(`id`),a=typeof r==`string`?y(r).slice(0,64):``;if(!a)return null;let o=b(n(`ringKey`),``);if(!o)return null;let s=n(`pathKind`)===`/w`?`/w`:`/r`,c=x(n(`s`),2),l=x(n(`u`),2),u=x(n(`h`),2),d=x(n(`yaw`),3),f=x(n(`pitch`),3);if(c===null||l===null||u===null||d===null||f===null)return null;let p=n(`label`),m=((typeof p==`string`?y(p):``)||`${o} (${Math.round(c)}m)`).slice(0,i),h=n(`createdAt`);return{id:a,ringKey:o,pathKind:s,s:c,u:l,h:u,yaw:d,pitch:f,label:m,createdAt:typeof h==`number`&&Number.isFinite(h)&&h>=0?Math.floor(h):0}}function S(e,t){let n=b(e.ringKey),r=e.pathKind===`/w`?`/w`:`/r`,i=new URLSearchParams;e.pathKind===`/w`&&i.set(`flags`,`live-presence,explorer-avatars,shared-edits`),i.set(`s`,String(x(e.s,2)??0)),i.set(`u`,String(x(e.u,2)??0)),i.set(`h`,String(x(e.h,2)??0)),i.set(`yaw`,String(x(e.yaw,3)??0)),i.set(`pitch`,String(x(e.pitch,3)??0));let a=`${r}/${n}?${i.toString()}`,s=o(t);return s?`${s}${a}`:a}function C(e){if(!Array.isArray(e))return[];let t=[],n=new Set,r=Math.min(e.length,512);for(let i=0;i<r;i++){let r=ie(e[i]);if(r&&!n.has(r.id)&&(n.add(r.id),t.push(r),t.length>=50))break}return t}function ae(e){let t=e;if(t===void 0)try{t=typeof window<`u`?window.localStorage:null}catch{t=null}if(!t||typeof t.getItem!=`function`)return[];try{let e=t.getItem(n);if(typeof e!=`string`||!e||e.length>131072)return[];let r=JSON.parse(e);return Array.isArray(r)?C(r):r&&typeof r==`object`&&Object.hasOwn(r,`bookmarks`)&&Array.isArray(r.bookmarks)?C(r.bookmarks):[]}catch{return[]}}function w(e,t){let r=t;if(r===void 0)try{r=typeof window<`u`?window.localStorage:null}catch{r=null}if(!r||typeof r.setItem!=`function`)return!1;try{let t=C(e);return r.setItem(n,JSON.stringify({v:1,bookmarks:t})),!0}catch{return!1}}function oe(e){return JSON.stringify({v:1,bookmarks:C(e)},null,2)}function se(e,t=[]){if(typeof e!=`string`||e.trim().length===0)return{ok:!1,error:`Paste exported Atlas JSON to import.`};if(e.length>131072)return{ok:!1,error:`Imported Atlas JSON exceeds maximum allowed size.`};let n;try{n=JSON.parse(e)}catch{return{ok:!1,error:`Invalid JSON syntax.`}}let r;if(Array.isArray(n))r=n;else if(n&&typeof n==`object`&&Object.hasOwn(n,`bookmarks`)&&Array.isArray(n.bookmarks))r=n.bookmarks;else return{ok:!1,error:`Expected a bookmarks array or { v: 1, bookmarks: [...] }.`};let i=C(r);if(i.length===0)return{ok:!1,error:`No valid bookmarks found in JSON.`};let a=C(t),o=new Set(a.map(e=>e.id)),s=[...a],c=0;for(let e of i)if(!o.has(e.id)){if(s.length>=50)break;o.add(e.id),s.push(e),c+=1}return{ok:!0,bookmarks:s,added:c}}function T(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`INPUT`||n===`TEXTAREA`||n===`SELECT`)return!0;if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`||e===`spinbutton`)return!0;let n=t.getAttribute(`contenteditable`);if(n!==null&&n!==`false`)return!0}catch{}if(typeof t.closest==`function`)try{if(t.closest(`[contenteditable]:not([contenteditable="false"])`))return!0}catch{}return!1}function E(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||typeof e.querySelector==`function`&&e.querySelector(`.aw-ui.aw-clean`)!==null)return!0}catch{return!1}return!1}function D(e,t,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||E(t))return!1;if(t)try{if(typeof t.querySelectorAll==`function`){let e=Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`));if(e.length>0&&n){let t=e.indexOf(n);if(t>=0&&t<e.length-1||t<0)return!1}}else if(typeof t.querySelector==`function`){let e=t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`);if(e!==null&&n&&e!==n)return!1}}catch{return!1}return!0}function ce(e,t,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`KeyZ`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||T(e.target))return!1;if(typeof e.composedPath==`function`)try{let t=e.composedPath();for(let e=0;e<t.length;e++)if(T(t[e]))return!1}catch{}if(t)try{if(T(t.activeElement)||E(t))return!1;if(typeof t.querySelectorAll==`function`){if(Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`)).some(e=>e!==n))return!1}else if(typeof t.querySelector==`function`){let e=t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`);if(e!==null&&e!==n)return!1}}catch{return!1}return!0}var O=`data-aw-ring-atlas-style`,le=`http://www.w3.org/2000/svg`,k=600,A=120,j=`
.aw-atlas-trigger {
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100vw - 24px);
  z-index: 14;
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: rgba(12, 18, 26, 0.9);
  color: #f8fafc;
  padding: 6px 12px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  min-height: 32px;
}
.aw-atlas-trigger:hover {
  background: rgba(20, 30, 44, 0.96);
  border-color: rgba(186, 230, 253, 0.7);
}
body:has(.aw-oneill-pill:not([hidden])) .aw-atlas-trigger,
body:has(.aw-first-light:not([hidden])) .aw-atlas-trigger,
body:has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-atlas-trigger {
  top: 108px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])) .aw-atlas-trigger,
body:has(.aw-oneill-pill:not([hidden]), .aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-atlas-trigger {
  top: 152px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden]), .aw-mcpc-trigger:not([hidden])) .aw-atlas-trigger {
  top: 196px;
}
html.aw-clean .aw-atlas-trigger,
body.aw-clean .aw-atlas-trigger,
.aw-clean .aw-atlas-trigger,
body:has(.aw-ui.aw-clean) .aw-atlas-trigger,
html.aw-clean dialog.aw-atlas-dialog,
body.aw-clean dialog.aw-atlas-dialog,
.aw-clean dialog.aw-atlas-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-atlas-dialog {
  display: none;
}
.aw-atlas-trigger:focus-visible,
.aw-atlas-btn:focus-visible,
.aw-atlas-chip:focus-visible,
.aw-atlas-input:focus-visible,
.aw-atlas-search-input:focus-visible,
.aw-atlas-textarea:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-atlas-dialog {
  box-sizing: border-box;
  width: min(640px, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  max-height: calc(100dvh - 48px);
  margin: auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: #0c121a;
  color: #f1f5f9;
  padding: 16px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
}
.aw-atlas-dialog::backdrop {
  background: rgba(2, 6, 14, 0.68);
}
.aw-atlas-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.aw-atlas-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-atlas-head-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.aw-atlas-map-wrap {
  border: 1px solid rgba(148, 163, 184, 0.35);
  border-radius: 10px;
  background: #08101c;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-atlas-map-svg {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 7px;
  background: #0b1526;
  cursor: crosshair;
}
.aw-atlas-map-svg [hidden] {
  display: none;
}
.aw-atlas-map-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: #cbd5e1;
}
.aw-atlas-legend-items {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.aw-atlas-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-right: 4px;
  vertical-align: -1px;
}
.aw-atlas-swatch--land {
  background: #1a4d3e;
  border: 1px solid #6ee7b7;
}
.aw-atlas-swatch--window {
  background: #14365c;
  border: 1px solid #7dd3fc;
}
.aw-atlas-sector-summary {
  font-size: 11.5px;
  color: #e0f2fe;
  background: #10253c;
  border: 1px solid rgba(125, 211, 252, 0.35);
  border-radius: 7px;
  padding: 5px 8px;
}
.aw-atlas-sector-summary[hidden] {
  display: none;
}
.aw-atlas-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.aw-atlas-chip {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: #182638;
  color: #f8fafc;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.aw-atlas-chip:hover {
  background: #243952;
}
.aw-atlas-chip[aria-pressed="true"] {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
  font-weight: 700;
}
.aw-atlas-chip[aria-pressed="true"]:hover {
  background: #0369a1;
  border-color: #bae6fd;
  color: #f8fafc;
}
.aw-atlas-search-input {
  flex: 1 1 180px;
  min-height: 30px;
  background: #0f172a;
  color: #f8fafc;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 8px;
  padding: 5px 8px;
  font-size: 12px;
  font-family: inherit;
}
.aw-atlas-count {
  font-size: 11.5px;
  color: #bae6fd;
  font-weight: 600;
  white-space: nowrap;
}
.aw-atlas-landmark-item {
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.78);
  padding: 8px 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-atlas-section {
  margin-top: 14px;
}
.aw-atlas-section-title {
  margin: 0 0 8px 0;
  font-size: 13px;
  font-weight: 700;
  color: #e2e8f0;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.aw-atlas-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 8px;
}
.aw-atlas-card {
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.88);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.aw-atlas-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.aw-atlas-card-title {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
  overflow-wrap: anywhere;
}
.aw-atlas-badge {
  font-size: 11px;
  font-weight: 600;
  color: #bae6fd;
  background: rgba(14, 116, 144, 0.45);
  border: 1px solid rgba(125, 211, 252, 0.45);
  border-radius: 999px;
  padding: 2px 7px;
  white-space: nowrap;
}
.aw-atlas-desc {
  margin: 0;
  font-size: 12px;
  color: #cbd5e1;
  line-height: 1.4;
}
.aw-atlas-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.aw-atlas-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 8px;
  background: #1e293b;
  color: #f8fafc;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  min-height: 30px;
}
.aw-atlas-btn:hover {
  background: #334155;
}
.aw-atlas-btn-primary {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-atlas-btn-primary:hover {
  background: #0369a1;
  border-color: #bae6fd;
  color: #f8fafc;
}
.aw-atlas-input,
.aw-atlas-textarea {
  background: #0f172a;
  color: #f8fafc;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 12px;
  font-family: inherit;
}
.aw-atlas-input {
  flex: 1 1 180px;
  min-height: 30px;
}
.aw-atlas-textarea {
  width: 100%;
  min-height: 64px;
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  box-sizing: border-box;
}
.aw-atlas-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}
.aw-atlas-item {
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.72);
  padding: 8px 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-atlas-item-meta {
  font-size: 12px;
  color: #cbd5e1;
  overflow-wrap: anywhere;
}
.aw-atlas-status {
  margin-top: 8px;
  min-height: 16px;
  font-size: 12px;
  color: #fde68a;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .aw-atlas-trigger {
    max-width: calc(100dvw - 20px);
    min-height: 36px;
  }
  .aw-atlas-btn,
  .aw-atlas-chip {
    min-height: 36px;
  }
  dialog.aw-atlas-dialog,
  .aw-atlas-dialog {
    width: calc(100dvw - 24px);
    max-width: calc(100dvw - 24px);
    padding: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-atlas-trigger,
  .aw-atlas-btn,
  .aw-atlas-chip {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-atlas-dialog,
  .aw-atlas-card,
  .aw-atlas-landmark-item,
  .aw-atlas-item,
  .aw-atlas-map-wrap,
  .aw-atlas-badge {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-atlas-trigger,
  .aw-atlas-trigger:hover,
  .aw-atlas-btn,
  .aw-atlas-btn:hover,
  .aw-atlas-chip,
  .aw-atlas-chip:hover {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-atlas-trigger:hover,
  .aw-atlas-btn:hover,
  .aw-atlas-chip:hover {
    border-color: Highlight;
  }
  .aw-atlas-chip[aria-pressed="true"],
  .aw-atlas-chip[aria-pressed="true"]:hover,
  .aw-atlas-btn-primary,
  .aw-atlas-btn-primary:hover {
    forced-color-adjust: auto;
    background: Highlight;
    color: HighlightText;
    border: 1px solid Highlight;
  }
  .aw-atlas-search-input,
  .aw-atlas-input,
  .aw-atlas-textarea {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-atlas-search-input::placeholder,
  .aw-atlas-input::placeholder,
  .aw-atlas-textarea::placeholder {
    color: GrayText;
  }
  .aw-atlas-sector-summary {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid GrayText;
  }
  .aw-atlas-trigger:focus-visible,
  .aw-atlas-btn:focus-visible,
  .aw-atlas-btn-primary:focus-visible,
  .aw-atlas-chip:focus-visible,
  .aw-atlas-input:focus-visible,
  .aw-atlas-search-input:focus-visible,
  .aw-atlas-textarea:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,M=new WeakMap;function ue(e){let t=M.get(e);if(t)return t.refs+=1,()=>N(e);let n=e.createElement(`style`);return n.setAttribute(O,`1`),n.textContent=j,(e.head??e.documentElement)?.appendChild(n),M.set(e,{node:n,refs:1}),()=>N(e)}function N(e){let t=M.get(e);if(t&&(--t.refs,t.refs<=0)){M.delete(e);try{t.node.remove()}catch{}}}function P(e){if(typeof e==`function`)try{e()}catch{}}function de(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{let r=typeof CustomEvent==`function`?CustomEvent:null;e.dispatchEvent(r?new r(t,{detail:n}):{type:t,detail:n})}catch{}}function fe(n,i={}){let a=i.doc===void 0?typeof document<`u`?document:null:i.doc,u=i.win===void 0?typeof window<`u`?window:null:i.win,d=typeof i.now==`function`?i.now:()=>Date.now(),y=()=>typeof i.pathname==`string`?i.pathname:typeof u?.location?.pathname==`string`?u.location.pathname:`/r/`,x=()=>{if(typeof i.origin==`string`)return o(i.origin);try{return o(u?.location?.origin)}catch{return``}},C=e=>{if(ne(e)){if(typeof i.navigate==`function`)try{i.navigate(e)}catch{}else try{u?.location&&u.location.assign(e)}catch{}}},T=async e=>{try{if(typeof i.copyText==`function`)return await i.copyText(e),!0;if(typeof navigator<`u`&&typeof navigator.clipboard?.writeText==`function`)return await navigator.clipboard.writeText(e),!0;if(a&&typeof a.execCommand==`function`&&a.body){let t=a.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,``),t.style.position=`fixed`,t.style.opacity=`0`,a.body.appendChild(t),t.select();let n=a.execCommand(`copy`);return t.remove(),n}}catch{}return!1},O=!1,j=!1,M=n.spec,N=b(M?.name,`amber-hollow`),fe=te(y()),F=ae(i.storage),pe=1,I=null,me=`all`,he=``,L=null,R=null,z=null,B=null,V=null,H=null,U=null,ge=null,_e=new Map,W=null,G=null,K=null,q=null,J=null,Y=null,X=null,ve=null,ye=null,Z=(e,t)=>{let n=a&&typeof a.createElementNS==`function`?a.createElementNS(le,e):a.createElement(e);for(let[e,r]of Object.entries(t))n.setAttribute(e,String(r));return n},be=()=>typeof M?.circumferenceM==`number`&&Number.isFinite(M.circumferenceM)&&M.circumferenceM>0?M.circumferenceM:262144,xe=()=>{let e,t;try{e=n.readLiveView?.()}catch{e=void 0}try{t=n.readCurrentView?.()}catch{t=void 0}let r=e?.pos??t?.pos??{ts0:0,s:0,u:0,h:0},i=e?.look??t?.look??[0,0],a=t?.mode===`fly`?`fly`:`walk`;return{s:s(r,be()),u:Number.isFinite(r.u)?r.u:0,h:Number.isFinite(r.h)?r.h:0,yaw:Number.isFinite(i[0])?i[0]:0,pitch:Number.isFinite(i[1])?i[1]:0,mode:a}},Se=()=>({active:!O,open:j&&!O,ringKey:N,pathKind:fe,bookmarkCount:F.length,generatorId:l(M),habitatBadge:f(M)}),Ce=()=>{z&&(z.textContent=`Gen: ${l(M)}`),B&&(B.textContent=f(M))},we=(t,n)=>{let r=typeof M?.circumferenceM==`number`&&Number.isFinite(M.circumferenceM)&&M.circumferenceM>0?M.circumferenceM:262144,i=typeof M?.widthM==`number`&&Number.isFinite(M.widthM)&&M.widthM>0?M.widthM:64e3,a=e(t,r)/r,o=Math.max(0,Math.min(1,n/i+.5));return{x:Math.round(a*k*10)/10,y:Math.round((1-o)*A*10)/10}},Te=()=>{if(!a||!V)return;V.replaceChildren();let t=p(M),n=xe(),r=typeof M?.circumferenceM==`number`&&Number.isFinite(M.circumferenceM)&&M.circumferenceM>0?M.circumferenceM:262144,i=t.length>=2?Math.floor(e(n.s,r)/r*t.length)%t.length:-1;if(t.length>=2)for(let e of t){let t=e.startFrac*k,n=(e.endFrac-e.startFrac)*k,r=e.index===i,a=Z(`rect`,{x:t.toFixed(2),y:0,width:n.toFixed(2),height:A,fill:e.kind===`window`?`#102a48`:`#14332a`,stroke:r?`#fde68a`:e.kind===`window`?`#38bdf8`:`#34d399`,"stroke-opacity":r?`0.9`:e.kind===`window`?`0.45`:`0.32`,"stroke-width":r?2:1,"data-strip-kind":e.kind,"data-strip-label":e.label,"data-strip-sector":`${e.kind}-${e.pairNumber}`});V.appendChild(a),e.kind===`window`&&V.appendChild(Z(`line`,{x1:t.toFixed(2),y1:0,x2:(t+n).toFixed(2),y2:A,stroke:`#7dd3fc`,"stroke-opacity":`0.28`,"stroke-width":1.2,"stroke-dasharray":`4 3`}));let o=Z(`text`,{x:(t+n/2).toFixed(1),y:16,"text-anchor":`middle`,fill:e.kind===`window`?`#bae6fd`:`#a7f3d0`,"font-size":11,"font-weight":700});o.textContent=e.label,V.appendChild(o);let s=Z(`text`,{x:(t+n/2).toFixed(1),y:112,"text-anchor":`middle`,fill:e.kind===`window`?`#7dd3fc`:`#6ee7b7`,"font-size":9.5,"font-weight":600});s.textContent=e.sectorLabel,V.appendChild(s)}else V.appendChild(Z(`rect`,{x:0,y:0,width:k,height:A,fill:`#112236`}));V.appendChild(Z(`line`,{x1:0,y1:A/2,x2:k,y2:A/2,stroke:`#94a3b8`,"stroke-opacity":`0.3`,"stroke-dasharray":`4 4`}));let o=_(g(M),me,he);for(let e of o){let t=we(e.s,e.u);V.appendChild(Z(`circle`,{cx:t.x,cy:t.y,r:3.5,fill:e.category===`strips`?`#a7f3d0`:`#f472b6`,stroke:`#0c121a`,"stroke-width":1,"data-atlas-marker":`landmark`,"data-landmark-id":e.id}))}let s=we(n.s,n.u);V.appendChild(Z(`circle`,{cx:s.x,cy:s.y,r:6,fill:`#38bdf8`,stroke:`#f8fafc`,"stroke-width":2,"data-atlas-marker":`explorer`}));let c=I?{...(()=>{let e=we(I.s,I.u);return{cx:e.x,cy:e.y}})(),r:5,fill:`#fbbf24`,stroke:`#0c121a`,"stroke-width":1.5,"data-atlas-marker":`target`}:{cx:0,cy:0,r:5,fill:`#fbbf24`,"data-atlas-marker":`target`,hidden:``,display:`none`};if(V.appendChild(Z(`circle`,c)),H&&(H.hidden=t.length<2),U){if(t.length>=2){let e=Math.floor(t.length/2);U.hidden=!1,U.textContent=`O'Neill ${e}+${e} Sectors: ${e} Land Strips (L1–L${e}) · ${e} Glass Window Strips (W1–W${e}) — glass clicks safely nudge onto solid land in walk mode.`}else U.hidden=!0}if(ge){let e=t.length>=2?m(M,n.s)?` · Window Strip`:` · Land Strip`:``;ge.textContent=`Explorer: s ${Math.round(n.s)} m · u ${Math.round(n.u)} m · h ${Math.round(n.h)} m${e}`}},Ee=()=>{let e=xe();return ee({ringKey:N,pathKind:fe,s:e.s,u:e.u,h:e.h,yaw:e.yaw,pitch:e.pitch,spec:M},x())},De=(e,r)=>{let a=xe(),o=h(M,e,r,a.mode);I={s:o.s,u:o.u};let s=typeof M?.circumferenceM==`number`&&Number.isFinite(M.circumferenceM)&&M.circumferenceM>0?M.circumferenceM:262144;if(n.sim&&typeof n.sim.send==`function`)try{let e=t(o.s,s,o.u,o.h);n.sim.send({v:1,type:`teleport`,pos:e,look:[a.yaw,a.pitch]})}catch{}try{i.onTeleport?.(o)}catch{}return Te(),$(o.reason),o},Oe=()=>{if(O)return;I=null,Te();let e=xe(),t=m(M,e.s),n=p(M).length>=2?t?` (60° Window Strip)`:` (Land Strip)`:``;$(`Recentered on explorer at s ${Math.round(e.s)} m · u ${Math.round(e.u)} m · h ${Math.round(e.h)} m${n}.`)},ke=()=>_(g(M),me,he),Ae=async e=>{if(O)return null;let t=xe(),n=v(e??I??{s:t.s,u:t.u,h:t.h},N,fe,M,x()),r=await T(n),i=e?.label??I?.label;return $(r?i?`Copied pin link for "${i}".`:`Copied pin link to clipboard.`:n),r?n:null},je=()=>{for(let[e,t]of _e)t.setAttribute(`aria-pressed`,e===me?`true`:`false`);let e=ke();if(G&&(G.textContent=`${e.length} landmark${e.length===1?``:`s`}`),a&&K){if(K.replaceChildren(),e.length===0){let e=a.createElement(`div`);e.className=`aw-atlas-item-meta`,e.textContent=`No landmarks match this filter or search query.`,K.appendChild(e)}else for(let t of e){let e=a.createElement(`div`);e.className=`aw-atlas-landmark-item`,e.setAttribute(`data-landmark-id`,t.id),e.setAttribute(`data-landmark-category`,t.category);let n=a.createElement(`div`),r=a.createElement(`div`);r.className=`aw-atlas-row`;let i=a.createElement(`span`);i.className=`aw-atlas-card-title`,i.textContent=t.title;let o=a.createElement(`span`);o.className=`aw-atlas-badge`,o.textContent=t.badge,r.appendChild(i),r.appendChild(o);let s=a.createElement(`div`);s.className=`aw-atlas-item-meta`,s.textContent=`${t.summary} (s ${Math.round(t.s)} m · u ${Math.round(t.u)} m)`,n.appendChild(r),n.appendChild(s);let c=a.createElement(`div`);c.className=`aw-atlas-row`;let l=a.createElement(`button`);l.type=`button`,l.className=`aw-atlas-btn aw-atlas-btn-primary`,l.setAttribute(`data-action`,`warp-landmark`),l.textContent=`Warp`,l.addEventListener(`click`,()=>{I={s:t.s,u:t.u,h:t.h,label:t.title},De(t.s,t.u)});let u=a.createElement(`button`);u.type=`button`,u.className=`aw-atlas-btn`,u.setAttribute(`data-action`,`copy-pin-link`),u.textContent=`Copy Pin Link`,u.addEventListener(`click`,()=>{Ae({s:t.s,u:t.u,h:t.h,label:t.title})}),c.appendChild(l),c.appendChild(u),e.appendChild(n),e.appendChild(c),K.appendChild(e)}}},Me=e=>{O||(me=e,je(),Te())},Ne=e=>{O||(he=typeof e==`string`?e:``,W&&W.value!==he&&(W.value=he),je(),Te())},Q=()=>{O||de(a,r,Se())},$=e=>{ve&&(ve.textContent=e)},Pe=()=>{if(!a||!q)return;q.replaceChildren();let e=re(N);for(let t of e){let e=a.createElement(`div`);e.className=`aw-atlas-card`;let n=a.createElement(`div`);n.className=`aw-atlas-card-head`;let r=a.createElement(`span`);r.className=`aw-atlas-card-title`,r.textContent=t.title;let i=a.createElement(`span`);i.className=`aw-atlas-badge`,i.textContent=t.badge,n.appendChild(r),n.appendChild(i);let o=a.createElement(`p`);o.className=`aw-atlas-desc`,o.textContent=t.description;let s=a.createElement(`div`);s.className=`aw-atlas-row`;let c=a.createElement(`button`);c.type=`button`,c.className=`aw-atlas-btn aw-atlas-btn-primary`,c.textContent=`Launch`,c.addEventListener(`click`,()=>{C(t.url)});let l=a.createElement(`button`);l.type=`button`,l.className=`aw-atlas-btn`,l.textContent=`Copy Link`,l.addEventListener(`click`,()=>{let e=x(),n=e?`${e}${t.url}`:t.url;T(n).then(e=>{$(e?`Copied link for ${t.title}.`:n)})}),s.appendChild(c),s.appendChild(l),e.appendChild(n),e.appendChild(o),e.appendChild(s),q.appendChild(e)}},Fe=()=>{if(L&&(L.textContent=`Atlas · ${F.length} (Alt+Shift+Z)`),a&&J){if(J.replaceChildren(),F.length===0){let e=a.createElement(`div`);e.className=`aw-atlas-item-meta`,e.textContent=`No personal bookmarks yet. Save your current ring view above.`,J.appendChild(e)}else for(let e of F){let t=a.createElement(`div`);t.className=`aw-atlas-item`;let n=a.createElement(`div`),r=a.createElement(`div`);r.className=`aw-atlas-card-title`,r.textContent=e.label;let i=a.createElement(`div`);i.className=`aw-atlas-item-meta`,i.textContent=`${e.pathKind}/${e.ringKey} · s ${Math.round(e.s)}m · u ${Math.round(e.u)}m · h ${Math.round(e.h)}m`,n.appendChild(r),n.appendChild(i);let o=a.createElement(`div`);o.className=`aw-atlas-row`;let s=a.createElement(`button`);s.type=`button`,s.className=`aw-atlas-btn aw-atlas-btn-primary`,s.textContent=`Warp`,s.addEventListener(`click`,()=>{C(S(e))});let c=a.createElement(`button`);c.type=`button`,c.className=`aw-atlas-btn`,c.textContent=`Copy URL`,c.addEventListener(`click`,()=>{let t=S(e,x());T(t).then(n=>{$(n?`Copied share URL for "${e.label}".`:t)})});let l=a.createElement(`button`);l.type=`button`,l.className=`aw-atlas-btn`,l.textContent=`Delete`,l.addEventListener(`click`,()=>{ze(e.id)}),o.appendChild(s),o.appendChild(c),o.appendChild(l),t.appendChild(n),t.appendChild(o),J.appendChild(t)}}},Ie=e=>{if(O)return;let t=!!e;if(t!==j){if(j=t,L&&L.setAttribute(`aria-expanded`,String(j)),R){if(j){Ce(),je(),Te(),P(()=>n.exitPointerLock?.());try{typeof R.showModal==`function`&&!R.open?R.showModal():R.setAttribute(`open`,``)}catch{R.setAttribute(`open`,``)}}else{try{typeof R.close==`function`&&R.open?R.close():R.removeAttribute(`open`)}catch{R.removeAttribute(`open`)}!E(a)&&L&&L.isConnected!==!1&&P(()=>L?.focus?.())}}Q()}},Le=()=>(Ie(!j),j),Re=e=>{if(O)return null;let t=xe(),n=ie({id:`bm-${d().toString(36)}-${pe++}`,ringKey:N,pathKind:fe,s:t.s,u:t.u,h:t.h,yaw:t.yaw,pitch:t.pitch,label:e??Y?.value??``,createdAt:d()});return n?(F=[n,...F].slice(0,50),w(F,i.storage),Y&&(Y.value=``),Fe(),$(`Saved bookmark "${n.label}".`),Q(),n):null},ze=e=>{if(O)return!1;let t=F.length;return F=F.filter(t=>t.id!==e),F.length!==t&&(w(F,i.storage),Fe(),$(`Bookmark removed.`),Q(),!0)},Be=()=>oe(F),Ve=e=>{let t=se(e,F);return t.ok?(F=t.bookmarks,w(F,i.storage),Fe(),$(`Imported ${t.added} bookmark${t.added===1?``:`s`}.`),Q()):$(t.error),t},He=e=>{let t=e;if(t.code===`Escape`||t.key===`Escape`){if(!D(t,a,R))return;t.preventDefault?.(),t.stopPropagation?.(),Ie(!1)}else(t.code!==`KeyZ`||!t.altKey||!t.shiftKey||t.ctrlKey||t.metaKey)&&t.stopPropagation?.()},Ue=e=>{e.target===R&&j&&Ie(!1)},We=e=>{e.preventDefault?.(),Ie(!1)},Ge=()=>{O||!j||R?.open||(j=!1,L&&L.setAttribute(`aria-expanded`,`false`),!E(a)&&L&&L.isConnected!==!1&&P(()=>L?.focus?.()),Q())};if(i.mountHud!==!1&&a!==null&&typeof a.createElement==`function`&&a){ye=ue(a),L=a.createElement(`button`),L.type=`button`,L.className=`aw-atlas-trigger`,L.setAttribute(`data-panel`,`ring-atlas`),L.setAttribute(`aria-haspopup`,`dialog`),L.setAttribute(`aria-expanded`,`false`),L.addEventListener(`click`,()=>{Le()}),R=a.createElement(`dialog`),R.className=`aw-atlas-dialog`,R.setAttribute(`aria-label`,`Arcward World Atlas`);let e=a.createElement(`div`);e.className=`aw-atlas-head`;let t=a.createElement(`div`),n=a.createElement(`h2`);n.className=`aw-atlas-title`,n.textContent=`Arcward World Atlas & Bookmarks`;let r=a.createElement(`div`);r.className=`aw-atlas-head-badges`,z=a.createElement(`span`),z.className=`aw-atlas-badge`,z.setAttribute(`data-atlas-badge`,`generator`),B=a.createElement(`span`),B.className=`aw-atlas-badge`,B.setAttribute(`data-atlas-badge`,`habitat`),r.appendChild(B),r.appendChild(z),t.appendChild(n),t.appendChild(r);let i=a.createElement(`button`);i.type=`button`,i.className=`aw-atlas-btn`,i.textContent=`Close`,i.setAttribute(`aria-label`,`Close Arcward World Atlas`),i.addEventListener(`click`,()=>Ie(!1)),e.appendChild(t),e.appendChild(i);let o=a.createElement(`section`);o.className=`aw-atlas-section`,o.setAttribute(`data-section`,`atlas-map`);let s=a.createElement(`h3`);s.className=`aw-atlas-section-title`,s.textContent=`Ring & O’Neill Strip Map (Click to Safe Teleport)`;let l=a.createElement(`div`);l.className=`aw-atlas-map-wrap`,V=Z(`svg`,{class:`aw-atlas-map-svg`,viewBox:`0 0 ${k} ${A}`,role:`img`,"aria-label":`Interactive Ring and O’Neill Strip Map — click to teleport safely`}),V.addEventListener(`click`,e=>{if(O||!V)return;let t=e,n=typeof V.getBoundingClientRect==`function`?V.getBoundingClientRect():{left:0,top:0,width:k,height:A},r=n.width>0?n.width:k,i=n.height>0?n.height:A,a=Math.max(0,Math.min(1,(t.clientX-n.left)/r)),o=Math.max(0,Math.min(1,(t.clientY-n.top)/i)),s=typeof M?.circumferenceM==`number`&&Number.isFinite(M.circumferenceM)&&M.circumferenceM>0?M.circumferenceM:262144,c=typeof M?.widthM==`number`&&Number.isFinite(M.widthM)&&M.widthM>0?M.widthM:64e3;De(a*s,(.5-o)*c)});let u=a.createElement(`div`);u.className=`aw-atlas-map-legend`,ge=a.createElement(`span`),ge.setAttribute(`data-atlas-readout`,`explorer`),H=a.createElement(`div`),H.className=`aw-atlas-legend-items`,H.setAttribute(`data-atlas-legend`,`option-b`);let d=a.createElement(`span`),f=a.createElement(`span`);f.className=`aw-atlas-swatch aw-atlas-swatch--land`;let p=a.createElement(`span`);p.textContent=`Land Strip`,d.appendChild(f),d.appendChild(p);let m=a.createElement(`span`),h=a.createElement(`span`);h.className=`aw-atlas-swatch aw-atlas-swatch--window`;let ee=a.createElement(`span`);ee.textContent=`60° Glass Window`,m.appendChild(h),m.appendChild(ee),H.appendChild(d),H.appendChild(m),u.appendChild(ge),u.appendChild(H);let g=a.createElement(`div`);g.className=`aw-atlas-row`;let _=a.createElement(`button`);_.type=`button`,_.className=`aw-atlas-btn`,_.setAttribute(`data-action`,`recenter`),_.textContent=`Recenter on Explorer`,_.addEventListener(`click`,()=>{Oe()});let v=a.createElement(`button`);v.type=`button`,v.className=`aw-atlas-btn aw-atlas-btn-primary`,v.setAttribute(`data-action`,`copy-coord-link`),v.textContent=`Copy Shareable Coord Link`,v.addEventListener(`click`,()=>{let e=Ee();T(e).then(t=>{$(t?`Copied shareable coordinate link.`:e)})});let y=a.createElement(`button`);y.type=`button`,y.className=`aw-atlas-btn`,y.setAttribute(`data-action`,`copy-selected-pin-link`),y.textContent=`Copy Pin Link`,y.addEventListener(`click`,()=>{Ae()}),g.appendChild(_),g.appendChild(v),g.appendChild(y),U=a.createElement(`div`),U.className=`aw-atlas-sector-summary`,U.setAttribute(`data-atlas-sector-summary`,`option-b`),U.hidden=!0,l.appendChild(V),l.appendChild(U),l.appendChild(u),l.appendChild(g),o.appendChild(s),o.appendChild(l);let b=a.createElement(`section`);b.className=`aw-atlas-section`,b.setAttribute(`data-section`,`atlas-landmarks`);let te=a.createElement(`h3`);te.className=`aw-atlas-section-title`,te.textContent=`Landmarks & Option B Sectors`;let ne=a.createElement(`div`);ne.className=`aw-atlas-filter-bar`;let re=a.createElement(`div`);re.className=`aw-atlas-row`,re.setAttribute(`role`,`group`),re.setAttribute(`aria-label`,`Filter landmarks by category`),re.setAttribute(`data-atlas-filter-group`,`landmarks`),_e=new Map;for(let e of c){let t=a.createElement(`button`);t.type=`button`,t.className=`aw-atlas-chip`,t.setAttribute(`data-landmark-filter`,e.id),t.setAttribute(`aria-pressed`,e.id===`all`?`true`:`false`),t.textContent=e.label,t.addEventListener(`click`,()=>{Me(e.id)}),_e.set(e.id,t),re.appendChild(t)}W=a.createElement(`input`),W.type=`search`,W.className=`aw-atlas-search-input`,W.setAttribute(`role`,`searchbox`),W.setAttribute(`data-atlas-search`,`landmarks`),W.setAttribute(`aria-label`,`Search landmarks`),W.placeholder=`Search peaks, coasts, structures, strips…`,W.addEventListener(`input`,()=>{Ne(W?.value??``)}),G=a.createElement(`span`),G.className=`aw-atlas-count`,G.setAttribute(`data-atlas-landmark-count`,`true`),G.setAttribute(`role`,`status`),G.setAttribute(`aria-live`,`polite`),ne.appendChild(re),ne.appendChild(W),ne.appendChild(G),K=a.createElement(`div`),K.className=`aw-atlas-list`,K.setAttribute(`data-atlas-landmarks-list`,`true`),b.appendChild(te),b.appendChild(ne),b.appendChild(K);let x=a.createElement(`section`);x.className=`aw-atlas-section`;let ie=a.createElement(`h3`);ie.className=`aw-atlas-section-title`,ie.textContent=`Featured Worlds`,q=a.createElement(`div`),q.className=`aw-atlas-grid`,x.appendChild(ie),x.appendChild(q);let S=a.createElement(`section`);S.className=`aw-atlas-section`;let C=a.createElement(`h3`);C.className=`aw-atlas-section-title`,C.textContent=`Personal Bookmarks (max 50)`;let ae=a.createElement(`div`);ae.className=`aw-atlas-row`,Y=a.createElement(`input`),Y.type=`text`,Y.className=`aw-atlas-input`,Y.placeholder=`Bookmark label (e.g. Dawn Overlook)`,Y.setAttribute(`aria-label`,`Bookmark label`);let w=a.createElement(`button`);w.type=`button`,w.className=`aw-atlas-btn aw-atlas-btn-primary`,w.textContent=`Save Current View`,w.addEventListener(`click`,()=>{Re()}),ae.appendChild(Y),ae.appendChild(w),J=a.createElement(`div`),J.className=`aw-atlas-list`;let oe=a.createElement(`section`);oe.className=`aw-atlas-section`;let se=a.createElement(`h3`);se.className=`aw-atlas-section-title`,se.textContent=`Export / Import JSON`,X=a.createElement(`textarea`),X.className=`aw-atlas-textarea`,X.setAttribute(`aria-label`,`Bookmarks JSON`),X.placeholder=`Exported JSON appears here, or paste JSON to import...`;let E=a.createElement(`div`);E.className=`aw-atlas-row`;let D=a.createElement(`button`);D.type=`button`,D.className=`aw-atlas-btn`,D.textContent=`Export JSON`,D.addEventListener(`click`,()=>{let e=Be();X&&(X.value=e),T(e).then(e=>{$(e?`Exported & copied bookmarks JSON.`:`Exported bookmarks JSON below.`)})});let ce=a.createElement(`button`);ce.type=`button`,ce.className=`aw-atlas-btn`,ce.textContent=`Import JSON`,ce.addEventListener(`click`,()=>{Ve(X?.value??``)}),E.appendChild(D),E.appendChild(ce),oe.appendChild(se),oe.appendChild(X),oe.appendChild(E),ve=a.createElement(`div`),ve.className=`aw-atlas-status`,ve.setAttribute(`aria-live`,`polite`),S.appendChild(C),S.appendChild(ae),S.appendChild(J),R.appendChild(e),R.appendChild(o),R.appendChild(b),R.appendChild(x),R.appendChild(S),R.appendChild(oe),R.appendChild(ve),R.addEventListener(`keydown`,He),R.addEventListener(`click`,Ue),R.addEventListener(`cancel`,We),R.addEventListener(`close`,Ge);let le=a.body??a.documentElement;le?.appendChild(L),le?.appendChild(R),Ce(),je(),Te(),Pe(),Fe()}let Ke=e=>{if(O)return;let t=e;if((t.code===`Escape`||t.key===`Escape`)&&j){if(!D(t,a,R))return;t.preventDefault?.(),t.stopPropagation?.(),Ie(!1)}else ce(t,a,R)&&(t.preventDefault?.(),Le())};P(()=>u?.addEventListener?.(`keydown`,Ke,!0));let qe=e=>{if(O)return;let t=e,n=i.storage;if(n===void 0)try{n=u?.localStorage??null}catch{n=null}t.storageArea!=null&&n!=null&&t.storageArea!==n||t.key!==null&&t.key!==`arcward.atlas.v1`||(F=ae(i.storage),Fe(),Q())};P(()=>u?.addEventListener?.(`storage`,qe));let Je;try{Je=n.onRingChange?.(e=>{O||(M=e?.spec??M,N=b(e?.spec?.name,N),fe=te(y()),I=null,Ce(),je(),Te(),Pe(),Q())})}catch{Je=void 0}return Q(),{get open(){return j&&!O},setOpen:Ie,toggleOpen:Le,getBookmarks:()=>[...F],saveCurrentBookmark:Re,deleteBookmark:ze,teleportToCoord:De,recenterOnExplorer:Oe,getCurrentCoordShareUrl:Ee,getLandmarks:ke,setLandmarkFilter:Me,setLandmarkQuery:Ne,copyPinLink:Ae,exportJson:Be,importJson:Ve,status:Se,stop(){if(!O){if(O=!0,j&&R)try{typeof R.close==`function`&&R.open?R.close():R.removeAttribute(`open`)}catch{}j=!1,P(Je),P(()=>u?.removeEventListener?.(`keydown`,Ke,!0)),P(()=>u?.removeEventListener?.(`storage`,qe)),P(()=>R?.removeEventListener?.(`keydown`,He)),P(()=>R?.removeEventListener?.(`click`,Ue)),P(()=>R?.removeEventListener?.(`cancel`,We)),P(()=>R?.removeEventListener?.(`close`,Ge)),P(()=>L?.remove?.()),P(()=>R?.remove?.()),L=null,R=null,z=null,B=null,V=null,H=null,U=null,ge=null,_e.clear(),W=null,G=null,K=null,q=null,J=null,Y=null,X=null,ve=null,P(ye),ye=null}}}}export{fe as attachRingAtlas};