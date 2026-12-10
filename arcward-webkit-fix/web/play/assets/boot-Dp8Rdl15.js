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
import{Gn as e,H as t,Kn as n,W as r,Wn as i,st as a,un as o}from"./frame-yield-Ci6ZZjFz.js";import{A as s,D as c,Gn as l,O as u,k as d,o as f}from"./src-B7L4aCzj.js";import{a as p,c as m,i as h,l as g,n as _,o as v,r as y,s as ee}from"./src-BAAQ4ZW8.js";import{O as te}from"./src-CBSex7a3.js";import{t as b}from"./shared-ring-context-SybA1S2w.js";var x=new Set([`handprint`,`arrow`,`water-tally`,`camp-tally`,`danger-tally`,`arch-motif`,`eclipse-motif`,`flora-silhouette`,`glyph-water`,`glyph-station`,`glyph-passage`,`glyph-plates`,`glyph-foundation`,`glyph-shelter`,`glyph-danger`,`glyph-star`]),S=new Set([`ochre`,`chalk`,`charcoal`,`copper-oxide`,`iron-red`,`spore-ink`]);function C(e){if(typeof e!=`object`||!e||Array.isArray(e)||!Object.hasOwn(e,`ts0`)||!Object.hasOwn(e,`s`)||!Object.hasOwn(e,`u`)||!Object.hasOwn(e,`h`))return null;let t=e;return typeof t.ts0!=`number`||!Number.isFinite(t.ts0)||typeof t.s!=`number`||!Number.isFinite(t.s)||typeof t.u!=`number`||!Number.isFinite(t.u)||typeof t.h!=`number`||!Number.isFinite(t.h)?null:{ts0:t.ts0,s:t.s,u:t.u,h:t.h}}function w(e){if(!Array.isArray(e)||e.length!==3)return null;let[t,n,r]=e;if(typeof t!=`number`||typeof n!=`number`||typeof r!=`number`||!Number.isFinite(t)||!Number.isFinite(n)||!Number.isFinite(r))return null;let i=Math.hypot(t,n,r);return i>1e-6?[t/i,n/i,r/i]:null}function T(e,t=64){if(!Array.isArray(e)||!Number.isFinite(t)||t<=0)return[];let n=Math.floor(t),r=[];for(let t=0;t<e.length&&r.length<n;t++){let n=e[t];if(typeof n!=`object`||!n||Array.isArray(n)||!Object.hasOwn(n,`id`)||!Object.hasOwn(n,`pos`)||!Object.hasOwn(n,`normal`)||!Object.hasOwn(n,`tangent`)||!Object.hasOwn(n,`stampId`)||!Object.hasOwn(n,`pigment`))continue;let i=n,a=i.id;if(typeof a!=`string`||a.length===0)continue;let o=a.length>64?a.slice(0,64):a,s=C(i.pos),c=w(i.normal),l=w(i.tangent);if(!s||!c||!l)continue;let u=i.stampId,d=i.pigment;if(typeof u!=`string`||!x.has(u)||typeof d!=`string`||!S.has(d))continue;let f=Object.hasOwn(i,`radiusM`)?i.radiusM:void 0,p=typeof f==`number`&&Number.isFinite(f)?Math.max(.1,Math.min(2.5,f)):.6,m=Object.hasOwn(i,`weathering`)?i.weathering:void 0,h=typeof m==`number`&&Number.isFinite(m)?Math.max(0,Math.min(1,m)):0,g=Object.hasOwn(i,`sheltered`)?i.sheltered:void 0,_=typeof g==`boolean`&&g;r.push({id:o,pos:s,normal:c,tangent:l,radiusM:p,stampId:u,pigment:d,weathering:h,sheltered:_})}return r}function ne(e){let t=!1,n=n=>{if(!t)try{e.postMessage(n)}catch{}};return{send(e,t){n({type:`setMarkings`,ringKey:e,items:T(t)})},clear(e){n(e===void 0?{type:`clear`}:{type:`clear`,ringKey:e})},close(){if(!t){t=!0;try{e.close()}catch{}}}}}var re=`arcward-world-markings`,E=`rings`,D=5e3,ie=new TextEncoder;function O(e){let t=typeof e==`string`?e:``,n=2166136261,r=2654435769;for(let e=0;e<t.length;e++){let i=t.charCodeAt(e);n=Math.imul(n^i,16777619)>>>0,r=Math.imul(r^i+e,2246822507)>>>0}return`${n.toString(16).padStart(8,`0`)}${r.toString(16).padStart(8,`0`)}.json`}function k(){try{let e=globalThis.navigator?.storage;return e&&typeof e.getDirectory==`function`?()=>e.getDirectory():null}catch{return null}}function A(){try{return globalThis.indexedDB??null}catch{return null}}function j(){return typeof globalThis.addEventListener==`function`?globalThis:null}function M(e,t,n,r){let i=new c(t);return i.importSnapshot(e,n,r)?i.exportSnapshot():null}function N(e,t,n){if(o.count(`markings.store.rejected`,1),o.event(`markings.store.rejected`,{reason:t.reason}),n)try{n(e,t)}catch{}}function ae(e={}){let t=e.debounceMs!==void 0&&Number.isFinite(e.debounceMs)?Math.max(0,e.debounceMs):D,n=e.getOpfsRoot===void 0?k():e.getOpfsRoot,r=e.indexedDB===void 0?A():e.indexedDB,i=e.dbName??`arcward-world-markings`,a=e.eventTarget===void 0?j():e.eventTarget,o=new Map,s=new Map,c=new Map,l,u=null,d=!1,f=n===null?r===null?`memory`:`idb`:`opfs`,p=null,m=null,h=n===null,g=null,_=null,v=r===null,y=()=>h||d||n===null?Promise.resolve(null):p===null?(m===null&&(m=n().then(e=>e.getDirectoryHandle(re,{create:!0})).then(e=>d?null:(p=e,m=null,f=`opfs`,e)).catch(()=>(h=!0,p=null,m=null,f=v?`memory`:`idb`,null))),m):Promise.resolve(p),ee=()=>v||d||r===null?Promise.resolve(null):g===null?(_===null&&(_=new Promise(e=>{let t;try{t=r.open(i,1)}catch{v=!0,_=null,f=`memory`,e(null);return}t.onupgradeneeded=()=>{try{let e=t.result;e.objectStoreNames.contains(`rings`)||e.createObjectStore(E,{keyPath:`ringKey`})}catch{}},t.onsuccess=()=>{let n=t.result;d?(n.close(),e(null)):(n.onversionchange=()=>{n.close(),g===n&&(g=null),_=null},n.onclose=()=>{g===n&&(g=null),_=null},g=n,_=null,h&&(f=`idb`),e(n))},t.onerror=()=>{v=!0,_=null,f=`memory`,e(null)},t.onblocked=()=>{_=null,e(null)}})),_):Promise.resolve(g),te=async e=>{let t=await y();if(!t)return!1;try{for(let n of e){let e=await(await t.getFileHandle(O(n.ringKey),{create:!0})).createWritable();try{await e.write(JSON.stringify(n)),await e.close()}catch(t){try{await e.abort?.()}catch{}throw t}}return!0}catch{return h=!0,p=null,f=v?`memory`:`idb`,!1}},b=(e,t)=>new Promise(n=>{try{let r=e.transaction(E,`readwrite`),i=r.objectStore(E);for(let e of t)i.put({version:1,ringKey:e.ringKey,snapshot:e});r.oncomplete=()=>n(!0),r.onerror=()=>n(!1),r.onabort=()=>n(!1)}catch{n(!1)}}),x=()=>{let e=[...s.values()];return s.clear(),e},S=async()=>{for(;s.size>0;){let e=x();for(let t of e)o.set(t.ringKey,t),c.set(t.ringKey,t);try{if(!h&&await te(e))continue;if(!v){if(g!==null){if(await b(g,e))continue}else{let t=await ee();if(t!==null&&await b(t,e))continue}}f=`memory`}finally{for(let t of e)c.get(t.ringKey)===t&&c.delete(t.ringKey)}}},C=async()=>{for(l!==void 0&&(clearTimeout(l),l=void 0);u!==null;)await u;if(s.size===0)return;let e=S().finally(()=>{u===e&&(u=null)});u=e,await e},w=()=>{C()};return a?.addEventListener(`pagehide`,w),{async load(t,n,r){if(d||typeof t!=`string`||t.length===0||!Number.isFinite(n)||n<=0)return null;let i=s.get(t)??c.get(t);if(i!==void 0)return i;if(!h){let i=await y();if(d)return null;if(i!==null){let a=null;try{a=await(await(await i.getFileHandle(O(t),{create:!1})).getFile()).text()}catch(e){if((e instanceof Error?e.name:``)===`NotFoundError`)return o.get(t)??null;h=!0,p=null,f=v?`memory`:`idb`}if(a!==null){let i=s.get(t)??c.get(t);if(i!==void 0)return i;if(a.length>262144||ie.encode(a).byteLength>262144)return N(t,{reason:`invalid-snapshot`},e.onRejected),null;let l;try{l=JSON.parse(a)}catch{return N(t,{reason:`parse-error`},e.onRejected),null}let u=M(l,t,n,r);if(u===null)return N(t,{reason:`invalid-snapshot`},e.onRejected),null;let d=s.get(t)??c.get(t);return d===void 0?(o.set(t,u),u):d}}}if(!v){let i=await ee();if(d)return null;if(i!==null){let a=await new Promise(e=>{try{let n=i.transaction(E,`readonly`),r=n.objectStore(E).get(t);r.onsuccess=()=>e(r.result),r.onerror=()=>e(void 0),n.onabort=()=>e(void 0)}catch{e(void 0)}});if(d)return null;let l=s.get(t)??c.get(t);if(l!==void 0)return l;if(a!==void 0){let i=M(typeof a==`object`&&a&&!Array.isArray(a)&&Object.hasOwn(a,`snapshot`)?a.snapshot:a,t,n,r);if(i===null)return N(t,{reason:`invalid-snapshot`},e.onRejected),null;let l=s.get(t)??c.get(t);return l===void 0?(o.set(t,i),i):l}}}return o.get(t)??null},save(e){d||!e||typeof e!=`object`||Array.isArray(e)||typeof e.ringKey!=`string`||e.ringKey.length===0||(s.set(e.ringKey,e),o.set(e.ringKey,e),!h&&p===null&&m===null?y():h&&!v&&g===null&&_===null&&ee(),l===void 0&&(l=setTimeout(()=>{l=void 0,C()},t)))},flush:C,backend(){return f},dispose(){if(!d){if(d=!0,a?.removeEventListener(`pagehide`,w),l!==void 0&&(clearTimeout(l),l=void 0),s.clear(),c.clear(),g!==null){try{g.close()}catch{}g=null}_=null,p=null,m=null}}}}var oe=`arcward:world-markings-wayfinding`,P=Object.freeze({}),F={id:`ring-v1`,label:`Classic Ringworld`,surfaceNoun:`weathered ringstone`,recommendedPigment:`ochre`,recommendedStamp:`arch-motif`,flavorNote:`Warm ochre stands out cleanly across river-valley limestone and rimstone`},I={"ring-v1":F,"oneill-habitat-v1":{id:`oneill-habitat-v1`,label:`O'Neill Cylinder`,surfaceNoun:`habitat abutment stone`,recommendedPigment:`chalk`,recommendedStamp:`glyph-station`,flavorNote:`Crisp chalk marks read cleanly against shaded valley masonry and bulkheads`},"oneill-banded-v1":{id:`oneill-banded-v1`,label:`O'Neill 3+3 Banded`,surfaceNoun:`land-strip parapet stone`,recommendedPigment:`chalk`,recommendedStamp:`glyph-plates`,flavorNote:`Anchor cairns and stencils on solid land strips — structural glass bays reject ink`},"archipelago-v1":{id:`archipelago-v1`,label:`Volcanic Archipelago`,surfaceNoun:`sea-basalt headland`,recommendedPigment:`chalk`,recommendedStamp:`water-tally`,flavorNote:`Pale chalk contrasts sharply against dark wet volcanic shoal stone`},"canyon-rift-v1":{id:`canyon-rift-v1`,label:`Grand Canyon Rift`,surfaceNoun:`red sandstone wall`,recommendedPigment:`charcoal`,recommendedStamp:`arrow`,flavorNote:`Charcoal and copper-oxide trail arrows stay legible across sunlit canyon faces`},"alpine-fjord-v1":{id:`alpine-fjord-v1`,label:`Alpine Fjord`,surfaceNoun:`glacial granite ledge`,recommendedPigment:`iron-red`,recommendedStamp:`camp-tally`,flavorNote:`Iron-red mineral pigment stands out across pale snow-dusted granite ledges`},"terraced-garden-v1":{id:`terraced-garden-v1`,label:`Terraced Garden`,surfaceNoun:`irrigated terrace wall`,recommendedPigment:`copper-oxide`,recommendedStamp:`flora-silhouette`,flavorNote:`Verdigris copper-oxide pairs naturally with mossy stone terrace retaining walls`},"volcanic-caldera-v1":{id:`volcanic-caldera-v1`,label:`Volcanic Caldera`,surfaceNoun:`basalt caldera rim`,recommendedPigment:`ochre`,recommendedStamp:`danger-tally`,flavorNote:`Bright ochre hazard tallies stand clear against dark cooled lava slopes`},"coral-atoll-v1":{id:`coral-atoll-v1`,label:`Coral Atoll`,surfaceNoun:`bleached reef rock`,recommendedPigment:`copper-oxide`,recommendedStamp:`water-tally`,flavorNote:`Copper-oxide lagoon marks resist salt glare across pale coral limestone`},"desert-dunes-v1":{id:`desert-dunes-v1`,label:`Desert Dunes`,surfaceNoun:`wind-carved yardang`,recommendedPigment:`charcoal`,recommendedStamp:`glyph-water`,flavorNote:`Deep charcoal water glyphs hold contrast against bright wind-scoured rock`},"glacial-icecap-v1":{id:`glacial-icecap-v1`,label:`Glacial Icecap`,surfaceNoun:`exposed nunatak rock`,recommendedPigment:`iron-red`,recommendedStamp:`glyph-shelter`,flavorNote:`Iron-red shelter glyphs remain visible across high-albedo polar outcrops`},"karst-towers-v1":{id:`karst-towers-v1`,label:`Karst Towers`,surfaceNoun:`karst cavern limestone`,recommendedPigment:`spore-ink`,recommendedStamp:`glyph-passage`,flavorNote:`Bioluminescent cave spore-ink glows softly inside sheltered karst passages`},"braided-delta-v1":{id:`braided-delta-v1`,label:`Braided Delta`,surfaceNoun:`alluvial levee stone`,recommendedPigment:`iron-red`,recommendedStamp:`water-tally`,flavorNote:`Iron-red ford markers distinguish navigable siltbars from flood channels`},"fist-of-god-v1":{id:`fist-of-god-v1`,label:`Fist-of-God Spire`,surfaceNoun:`impact-fused monolith`,recommendedPigment:`chalk`,recommendedStamp:`glyph-star`,flavorNote:`Chalk star glyphs trace ascent routes up the dark high-altitude massif`},"mesa-buttes-v1":{id:`mesa-buttes-v1`,label:`Mesa Buttes`,surfaceNoun:`sandstone escarpment`,recommendedPigment:`charcoal`,recommendedStamp:`handprint`,flavorNote:`Charcoal explorer handprints echo sheltered overhangs beneath flat mesa rims`},"basalt-columns-v1":{id:`basalt-columns-v1`,label:`Basalt Columns`,surfaceNoun:`hexagonal basalt pillar`,recommendedPigment:`ochre`,recommendedStamp:`glyph-foundation`,flavorNote:`Mineral ochre adheres cleanly along flat hexagonal volcanic column faces`},"salt-flats-v1":{id:`salt-flats-v1`,label:`Salar Salt Flats`,surfaceNoun:`evaporite ridge outcrop`,recommendedPigment:`charcoal`,recommendedStamp:`eclipse-motif`,flavorNote:`Charcoal eclipse motifs cut crisp contrast against blinding white salt crust`},"river-gorges-v1":{id:`river-gorges-v1`,label:`River Gorges`,surfaceNoun:`gorge cliff buttress`,recommendedPigment:`ochre`,recommendedStamp:`arrow`,flavorNote:`Ochre directional arrows mark safe crossings above fast canyon rapids`},"badlands-hoodoos-v1":{id:`badlands-hoodoos-v1`,label:`Painted Badlands & Hoodoos`,surfaceNoun:`banded mudstone spire`,recommendedPigment:`chalk`,recommendedStamp:`handprint`,flavorNote:`Chalk silhouettes stand out cleanly across ochre and iron-stained hoodoos`},"glacial-lagoons-v1":{id:`glacial-lagoons-v1`,label:`Iceberg Glacial Lagoons`,surfaceNoun:`moraine boulder face`,recommendedPigment:`iron-red`,recommendedStamp:`camp-tally`,flavorNote:`Iron-red camp tallies guide travelers back from icy calving shorelines`},"sea-stacks-v1":{id:`sea-stacks-v1`,label:`Sea-Stack Headland Coast`,surfaceNoun:`spray-washed sea stack`,recommendedPigment:`chalk`,recommendedStamp:`danger-tally`,flavorNote:`Bright chalk cliff warnings stay visible along dark coastal sea stacks`},"limestone-cenotes-v1":{id:`limestone-cenotes-v1`,label:`Turquoise Cenote Karst`,surfaceNoun:`cenote limestone rim`,recommendedPigment:`spore-ink`,recommendedStamp:`glyph-water`,flavorNote:`Spore-ink water glyphs illuminate shaded limestone sinkhole overhangs`},"mangrove-deltas-v1":{id:`mangrove-deltas-v1`,label:`Tidal Mangrove Deltas`,surfaceNoun:`raised estuarine embankment`,recommendedPigment:`ochre`,recommendedStamp:`flora-silhouette`,flavorNote:`Mineral ochre flora marks identify dry high-tide hummocks above tidal roots`},"obsidian-steppes-v1":{id:`obsidian-steppes-v1`,label:`Obsidian Basalt Steppes`,surfaceNoun:`vitreous obsidian scarp`,recommendedPigment:`chalk`,recommendedStamp:`glyph-foundation`,flavorNote:`Chalk foundation glyphs etch high-contrast bearings across dark volcanic glass`},"bioluminescent-fjords-v1":{id:`bioluminescent-fjords-v1`,label:`Bioluminescent Fjords`,surfaceNoun:`luminous fjord basalt wall`,recommendedPigment:`spore-ink`,recommendedStamp:`glyph-star`,flavorNote:`Cave spore-ink harmonizes with the glowing twilight inlets of deep fjords`},"redwood-calderas-v1":{id:`redwood-calderas-v1`,label:`Redwood Calderas`,surfaceNoun:`mossy caldera cliffstone`,recommendedPigment:`copper-oxide`,recommendedStamp:`flora-silhouette`,flavorNote:`Copper-oxide trail stencils blend cleanly beneath towering fog-drenched canopies`},"cloud-forest-v1":{id:`cloud-forest-v1`,label:`Cloud Forest Tepuis`,surfaceNoun:`mist-draped tepui sandstone`,recommendedPigment:`ochre`,recommendedStamp:`flora-silhouette`,flavorNote:`Warm mineral ochre cuts clearly through swirling cloud-forest canopy mist`}};function L(e){let t=e.replace(/-v\d+$/i,``).replace(/[-_]+/g,` `).trim();return t?t.replace(/\b[a-z]/g,e=>e.toUpperCase()):F.label}Object.freeze(Object.keys(I));function se(e){let t=(typeof e?.generator==`string`?e.generator.trim().toLowerCase():``)||`ring-v1`;if(Object.hasOwn(I,t)){let e=I[t];if(e)return e}return{...F,id:t,label:L(t)}}function R(e){if(e?.ends!==`caps`)return 0;if(typeof e.bands==`number`&&Number.isFinite(e.bands)){let t=Math.floor(e.bands);if(t<2)return 0;let n=t%2==0?t:t*2;return Math.min(24,n)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?6:0}function z(e,t){if(!(t>0)||!Number.isFinite(t))return 0;let r=i(e);if(Number.isFinite(r))return n(r,t);let a=t/64;if(!(a>0)||!Number.isFinite(a))return 0;let o=n(n(e.ts0,a)*64+n(e.s,t),t);return Number.isFinite(o)?o:0}function B(e,t){if(e?.ends!==`caps`)return{kind:`open-ring`,pairCount:0,stripIndex:0,label:`Open Ring`};let n=R(e);if(n<2)return{kind:`oneill-solid`,pairCount:0,stripIndex:0,label:`O'Neill Solid`};let r=Math.floor(n/2),i=typeof e.circumferenceM==`number`&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:0;if(i<=0||!t)return{kind:`oneill-land`,pairCount:r,stripIndex:0,label:`O'Neill ${r}+${r} · Land Strip`};let a=z(t,i),o=Math.floor(a/i*n)%n,s=o%2==1;return{kind:s?`oneill-glass`:`oneill-land`,pairCount:r,stripIndex:o,label:s?`O'Neill ${r}+${r} · Glass Window`:`O'Neill ${r}+${r} · Land Strip`}}function ce(e,t){return B(e,t).kind===`oneill-glass`}function le(e,t){let n=B(e,t);return`Cannot anchor markings on an O'Neill${n.pairCount>0?` ${n.pairCount}+${n.pairCount}`:``} glass window strip — step onto a solid land strip.`}function ue(e,t){let n=B(e,t);return n.kind===`oneill-glass`?`On O'Neill${n.pairCount>0?` ${n.pairCount}+${n.pairCount}`:``} glass window — step onto a solid land strip to draw · Ctrl+Z undo · Esc exits`:`How to draw: aim at ${se(e).surfaceNoun} (< 8 m), pick motif & pigment, then click Stamp · Ctrl+Z undo · Esc exits`}function de(e,t){return B(e,t).kind===`oneill-glass`?le(e,t):`Ready to draw on ${se(e).surfaceNoun}: aim within 8 m and click Stamp (X opens kit · Ctrl+Z undoes last).`}function V(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`INPUT`||n===`TEXTAREA`||n===`SELECT`)return!0;if(typeof t.closest==`function`)try{return!!t.closest(`input, textarea, select, [contenteditable="true"]`)}catch{return!1}return!1}function fe(e,t,n=t??P){if(!e||!t||n===P||n!==t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey)return!1;let r=typeof e.key==`string`?e.key.toLowerCase():``;if(e.code!==`KeyZ`&&r!==`z`||V(e.target)||V(t.activeElement)||H(t))return!1;if(typeof t.querySelectorAll==`function`)try{let e=Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`));for(let t of e)if(typeof t.classList?.contains==`function`&&!t.classList.contains(`aw-markings-dialog`))return!1}catch{return!1}return!0}function H(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`)||e.body?.classList?.contains?.(`aw-clean`)||typeof e.querySelector==`function`&&(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null))return!0}catch{return!1}return!1}function pe(e,t,n=t??P){if(!e||!t||n===P||n!==t||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`Escape`&&e.key!==`Escape`||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||H(t)||typeof t.querySelectorAll!=`function`)return null;try{let e=Array.from(t.querySelectorAll(`dialog[open], [aria-modal="true"]:not([hidden])`));if(e.length===0)return null;let n=e[e.length-1];if(n&&typeof n.classList?.contains==`function`&&n.classList.contains(`aw-markings-dialog`))return n}catch{return null}return null}var U=`
html.aw-clean dialog.aw-markings-dialog,
body.aw-clean dialog.aw-markings-dialog,
.aw-clean dialog.aw-markings-dialog,
body:has(.aw-ui.aw-clean) dialog.aw-markings-dialog,
html.aw-clean .aw-markings-draw-guide,
body.aw-clean .aw-markings-draw-guide,
.aw-clean .aw-markings-draw-guide,
body:has(.aw-ui.aw-clean) .aw-markings-draw-guide {
  display: none;
}
dialog.aw-markings-dialog {
  box-sizing: border-box;
  overscroll-behavior: contain;
}
@media (max-width: 600px), (max-height: 560px) {
  dialog.aw-markings-dialog {
    width: calc(100dvw - 16px);
    max-width: calc(100dvw - 16px);
    max-height: calc(100dvh - 140px);
    padding: 0.72em 0.78em;
  }
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-markings-dialog,
:where(body:has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 196px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden]))) dialog.aw-markings-dialog,
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 248px);
}
:where(body:has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 300px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 220px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]))) dialog.aw-markings-dialog,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 276px);
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-p-audio-captions:not([hidden]) .aw-cap-pill:not([hidden]) ~ .aw-cap-pill:not([hidden])):has(.aw-toast.aw-show)) dialog.aw-markings-dialog {
  max-height: calc(100dvh - 328px);
}
.aw-markings-draw-guide {
  display: flex;
  flex-direction: column;
  gap: 0.42em;
  margin: 0.45em 0 0.6em;
  padding: 0.56em 0.72em;
  border-radius: 9px;
  border: 1px solid rgba(248, 210, 136, 0.34);
  background: #121a2b;
  color: #f3f6fb;
  font-size: 0.84em;
  line-height: 1.36;
}
.aw-markings-guide-copy {
  margin: 0;
  color: #e2e8f0;
}
.aw-markings-guide-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45em;
  flex-wrap: wrap;
}
.aw-markings-strip-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.18em 0.54em;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.4);
  background: #1a2438;
  color: #f8fafc;
  font-size: 0.88em;
  font-weight: 600;
}
.aw-markings-strip-tag[data-glass="true"] {
  border-color: #f87171;
  background: #3b171b;
  color: #fee2e2;
}
.aw-markings-guide-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.38em;
  flex-wrap: wrap;
}
.aw-ui button.aw-markings-guide-btn,
button.aw-markings-guide-btn {
  min-height: 30px;
  padding: 0.24em 0.64em;
  border-radius: 7px;
  border: 1px solid rgba(248, 210, 136, 0.46);
  background: #1d273c;
  color: #f8fafc;
  font: 600 0.88em/1.2 inherit;
  cursor: pointer;
}
.aw-ui button.aw-markings-guide-btn:hover:not(:disabled),
button.aw-markings-guide-btn:hover:not(:disabled) {
  background: #273552;
  border-color: #f8d288;
}
.aw-ui button.aw-markings-guide-btn:disabled,
button.aw-markings-guide-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.aw-ui button.aw-markings-guide-btn:focus-visible,
button.aw-markings-guide-btn:focus-visible {
  outline: 2px solid var(--aw-accent, #93e5ff);
  outline-offset: 2px;
}
@media (max-width: 600px) {
  .aw-ui button.aw-markings-guide-btn,
  button.aw-markings-guide-btn {
    min-height: 44px;
    padding: 0.36em 0.76em;
  }
}
@media (prefers-reduced-motion: reduce) {
  dialog.aw-markings-dialog,
  .aw-markings-draw-guide,
  .aw-ui button.aw-markings-guide-btn,
  button.aw-markings-guide-btn {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-panel.aw-p-world-markings,
  dialog.aw-markings-dialog,
  .aw-markings-summary,
  .aw-markings-draw-guide,
  .aw-markings-strip-tag,
  .aw-markings-strip-tag[data-glass="true"] {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-markings-title,
  .aw-markings-counts,
  .aw-markings-legend,
  .aw-markings-size-val,
  .aw-markings-status,
  .aw-markings-badge,
  .aw-markings-key,
  .aw-markings-guide-copy {
    color: CanvasText;
  }
  .aw-markings-open-btn,
  .aw-markings-stamp-btn,
  .aw-markings-pigment-btn,
  .aw-markings-roll-btn,
  .aw-markings-btn-primary,
  .aw-markings-btn-secondary,
  .aw-ui button.aw-markings-guide-btn,
  button.aw-markings-guide-btn {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-markings-open-btn:hover:not(:disabled),
  .aw-markings-stamp-btn:hover:not(:disabled),
  .aw-markings-pigment-btn:hover:not(:disabled),
  .aw-markings-roll-btn:hover:not(:disabled),
  .aw-markings-btn-primary:hover:not(:disabled),
  .aw-markings-btn-secondary:hover:not(:disabled),
  .aw-ui button.aw-markings-guide-btn:hover:not(:disabled),
  button.aw-markings-guide-btn:hover:not(:disabled) {
    border-color: Highlight;
  }
  .aw-markings-stamp-btn[aria-pressed="true"],
  .aw-markings-stamp-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-markings-pigment-btn[aria-pressed="true"],
  .aw-markings-pigment-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-markings-roll-btn[aria-pressed="true"],
  .aw-markings-roll-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-markings-open-btn:disabled,
  .aw-markings-stamp-btn:disabled,
  .aw-markings-pigment-btn:disabled,
  .aw-markings-roll-btn:disabled,
  .aw-markings-btn-primary:disabled,
  .aw-markings-btn-secondary:disabled,
  .aw-ui button.aw-markings-guide-btn:disabled,
  button.aw-markings-guide-btn:disabled {
    background: ButtonFace;
    color: GrayText;
    border-color: GrayText;
    opacity: 1;
  }
  .aw-markings-open-btn:focus-visible,
  .aw-markings-stamp-btn:focus-visible,
  .aw-markings-pigment-btn:focus-visible,
  .aw-markings-roll-btn:focus-visible,
  .aw-markings-btn-primary:focus-visible,
  .aw-markings-btn-secondary:focus-visible,
  .aw-ui button.aw-markings-guide-btn:focus-visible,
  button.aw-markings-guide-btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,me=300;function he(e,n){if(!e||!n||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return!0;let i=null;if(typeof e.composedPath==`function`)try{i=e.composedPath()[0]??null}catch{i=null}if(r(e.target)||r(i)||r(n.activeElement)||t(n)||H(n))return!0;if(typeof n.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!==null)return!0}catch{}return!1}var ge=`data-aw-world-markings-hygiene`,W=new WeakMap;function _e(e){if(!e||typeof e.createElement!=`function`)return()=>{};let t=W.get(e);if(t)return t.refs+=1,()=>G(e);let n=e.createElement(`style`);return n.setAttribute(ge,`1`),n.textContent=U,(e.head??e.documentElement)?.appendChild(n),W.set(e,{node:n,refs:1}),()=>G(e)}function G(e){let t=W.get(e);if(t&&(--t.refs,t.refs<=0)){W.delete(e);try{t.node.remove()}catch{}}}var ve={disabled:`World markings are not enabled on this ring.`,"no-ring":`Ring is still loading; try again in a moment.`,"invalid-stamp":`Choose a motif from the Stamp & Stencil Kit.`,"invalid-pigment":`Choose a mineral pigment from the palette.`,"invalid-pos":`Current position is unavailable; wait for terrain to settle.`,"invalid-frame":`Surface angle is too steep or irregular to hold pigment.`,"invalid-radius":`Stamp size must be between 0.20 m and 1.50 m.`,"out-of-reach":`Move within 8 m of the rock face or cave wall to stamp.`,"out-of-bounds":`Cannot place a marking past the ring rim walls.`,"protected-zone":`Cannot paint within 25 m of a landmark or spawn overlook.`,"cell-cap":`This 2 km region already holds the maximum 32 markings; erase one first.`,"ring-cap":`Maximum 256 markings reached on this ring; erase one first.`,cooldown:`Pigment settling — wait a second before stamping again.`};function ye(e){return{id:e.record.id,pos:e.record.pos,normal:e.record.normal,tangent:e.record.tangent,radiusM:e.record.radiusM,stampId:e.record.stampId,pigment:e.record.pigment,weathering:e.weathering,sheltered:e.record.sheltered}}function K(e){return e!=null&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function be(t,n,r){if(!n||!Number.isFinite(t.circumferenceM)||t.circumferenceM<=0)return!0;let i=e(n,r,t.circumferenceM),a=r.u-n.u,o=r.h-n.h,s=i*i+a*a+o*o;return!Number.isFinite(s)||s>=64}function q(e,t={}){let n=t.doc??globalThis.document,r=t.win??globalThis.window,i=t.store===void 0,x=t.store??ae(t),S=t.renderSender===void 0&&t.renderPort!=null,C=t.renderSender??(t.renderPort?ne(t.renderPort):null),w=!1,T=n??P,re=_e(n),E=0,D=!1,ie=0,O=0,k=e.spec,A=k?a(k):``,j=k?new c(A):null,M,N=null,F=t.initialSpawnAnchor??null,I=null,L=[0,0],R=0,z=0,V=-1e5,H=null,U=null,ge=-1/0,W=[],G=null,q=null,J=null,Y=null,X=null,xe=null,Se=()=>{if(w||!n||!k)return;let e=se(k),t=xe??n.querySelector(`dialog.aw-markings-dialog`);if(t){let n=t.querySelector(`button.aw-markings-stamp-btn[data-stamp-id="${e.recommendedStamp}"]`),r=t.querySelector(`button.aw-markings-pigment-btn[data-pigment-id="${e.recommendedPigment}"]`);n?.click(),r?.click()}let r=g(e.recommendedStamp).label;H={kind:`info`,text:`Selected ${m(e.recommendedPigment).label} ${r} for ${e.label} (${e.surfaceNoun}).`,nonce:++O},Q()},Ce=()=>{Se()},we=()=>{Le()},Te=()=>{try{Y?.removeEventListener(`click`,Ce),X?.removeEventListener(`click`,we),G?.remove()}catch{}G=null,q=null,J=null,Y=null,X=null,xe=null},Ee=e=>{if(w||!n||typeof n.querySelector!=`function`)return;if(!e.active){Te();return}let t=n.querySelector(`dialog.aw-markings-dialog`);if(t&&typeof n.createElement==`function`){if(!G||xe!==t||!G.isConnected){Te();let e=n.createElement(`div`);e.className=`aw-markings-draw-guide`,e.setAttribute(`data-aw-draw-guide`,`1`);let r=n.createElement(`p`);r.className=`aw-markings-guide-copy`;let i=n.createElement(`div`);i.className=`aw-markings-guide-bar`;let a=n.createElement(`span`);a.className=`aw-markings-strip-tag`;let o=n.createElement(`div`);o.className=`aw-markings-guide-actions`;let s=n.createElement(`button`);s.type=`button`,s.className=`aw-markings-guide-btn`,s.setAttribute(`data-markings-guide`,`recommended`),s.addEventListener(`click`,Ce);let c=n.createElement(`button`);c.type=`button`,c.className=`aw-markings-guide-btn`,c.setAttribute(`data-markings-guide`,`undo`),c.textContent=`Undo Last`,c.addEventListener(`click`,we),o.append(s,c),i.append(a,o),e.append(r,i);let l=t.querySelector(`.aw-markings-head`);l&&l.parentNode===t?t.insertBefore(e,l.nextSibling):t.insertBefore(e,t.firstChild),G=e,q=r,J=a,Y=s,X=c,xe=t}if(q&&(q.textContent=e.drawGuideText),J&&(J.textContent=`${e.biomeLabel} · ${e.habitatLabel}`,J.setAttribute(`data-glass`,e.onOptionBGlassBay?`true`:`false`)),Y){let t=g(e.recommendedStamp).label,n=m(e.recommendedPigment).label;Y.textContent=`Try ${n} ${t}`,Y.setAttribute(`aria-label`,`Select recommended ${n} ${t} for ${e.biomeLabel}`)}X&&(X.disabled=e.undoDepth<=0,X.textContent=e.undoDepth>0?`Undo Last (${e.undoDepth})`:`Undo Last`)}},De=e=>{if(M===e)return N;M=e;try{N=b(e)}catch{N=null}return N},Oe=t.featureSource===void 0?{featuresNear(e,t,n){let r=De(e);return r?te(r,t,n):[]}}:t.featureSource,Z=()=>{try{let t=e.readLiveView();if(t&&K(t.pos)&&Number.isFinite(t.look[0])&&Number.isFinite(t.look[1]))return{pos:t.pos,yaw:t.look[0],pitch:t.look[1]}}catch{}try{let t=e.readCurrentView?.();if(t&&K(t.pos)&&Number.isFinite(t.look[0])&&Number.isFinite(t.look[1]))return{pos:t.pos,yaw:t.look[0],pitch:t.look[1]}}catch{}return I?{pos:I,yaw:L[0],pitch:L[1]}:null},ke=(e=!1)=>{if(w||!C||!k||!j)return;let t=Z()?.pos??{ts0:0,s:0,u:0,h:0};if(!e&&!be(k,U,t)&&Math.abs(R-ge)<me)return;if(U={...t},ge=R,j.count===0){C.send(A,[]);return}let n=j.queryNearby(k,t,160,64,R).filter(e=>!ce(k,e.record.pos));C.send(A,n.map(ye))},Ae=e=>{if(n&&typeof CustomEvent==`function`)try{n.dispatchEvent(new CustomEvent(y,{detail:e}))}catch{}},je=(e,t=0,n=0)=>{let r=k,i=Z()?.pos??{ts0:0,s:0,u:0,h:0},a=se(r),o=B(r,i);return{active:e,ringKey:A,biomeId:a.id,biomeLabel:a.label,surfaceNoun:a.surfaceNoun,recommendedPigment:a.recommendedPigment,recommendedStamp:a.recommendedStamp,habitatKind:o.kind,habitatLabel:o.label,onOptionBGlassBay:o.kind===`oneill-glass`,ringCount:t,cellCount:n,drawGuideText:ue(r,i),undoDepth:W.length}},Me=e=>{if(n&&typeof CustomEvent==`function`)try{n.dispatchEvent(new CustomEvent(oe,{detail:e}))}catch{}},Q=e=>{if(w||!n)return;let t=k,r=j;if(!t||!r){Ae({active:!1}),Me(je(!1,0,0));return}let i=Z()?.pos??{ts0:0,s:0,u:0,h:0},a=u(i,t.circumferenceM),o=r.cellCount(a),s=r.queryNearby(t,i,8,1,R)[0],c=s?`${g(s.record.stampId).label} (${m(s.record.pigment).label})`:null,l={active:!0,counts:{ringCount:r.count,maxRing:256,cellCount:o,maxCell:32,nearbyCount:+!!s},canEraseNearest:s!==void 0,nearestLabel:c,statusMessage:H,...e?.toggleDialogNonce===void 0?{}:{toggleDialogNonce:e.toggleDialogNonce}};Ae(l);let d=je(!0,r.count,o);Me(d),Ee(d)},Ne=async e=>{let t=++E,n=A;n&&C?.clear(n),D=!1,k=e,A=a(e),j=new c(A),V=-1e5,H=null,W.length=0,U=null,ge=-1/0,A!==n&&C?.clear(A),H={kind:`info`,text:de(e,Z()?.pos??null),nonce:++O},Q();let r=null;try{r=await x.load(A,e.circumferenceM,e.widthM*.5)}catch{r=null}if(!w&&t===E&&j){if(r){if(D){let t=new c(A);if(t.importSnapshot(r,e.circumferenceM,e.widthM*.5)){for(let n of j.valuesUnsafe())t.applyStamp(n.pos,n.normal,n.tangent,n.radiusM,n.stampId,n.pigment,n.sheltered,n.createdSimS,e.circumferenceM,n.author);j=t,x.save(j.exportSnapshot())}}else j.importSnapshot(r,e.circumferenceM,e.widthM*.5)}ke(!0),Q()}},Pe=e.sim?.on(`view`,e=>{w||Number.isFinite(e.pos.ts0)&&Number.isFinite(e.pos.s)&&Number.isFinite(e.pos.u)&&Number.isFinite(e.pos.h)&&(I=e.pos,Number.isFinite(e.look[0])&&Number.isFinite(e.look[1])&&(L=[e.look[0],e.look[1]]),F===null&&(F={...e.pos}),Number.isFinite(e.timeS)&&(R=e.timeS,z=Math.max(z,Math.floor(e.timeS*l))),j&&j.count>0&&ke(!1))}),Fe=e.onRingChange?.(e=>{w||(x.flush(),F=K(e.spawn)?{...e.spawn}:null,I=K(e.spawn)?e.spawn:null,L=Array.isArray(e.look)&&e.look.length>=2&&Number.isFinite(e.look[0])&&Number.isFinite(e.look[1])?[e.look[0],e.look[1]]:[0,0],R=Number.isFinite(e.timeS)?e.timeS:0,z=Math.floor(R*l),e.spec?Ne(e.spec):(E++,D=!1,A&&C?.clear(A),k=void 0,A=``,j=null,H=null,Q()))}),Ie=n=>{if(w||!n||typeof n!=`object`)return;let r=n.detail;if(r&&typeof r==`object`&&!Array.isArray(r)&&Object.hasOwn(r,`type`)){if(r.type===`ready`)Q();else if(k&&j){if(r.type===`stamp`){let n=Object.hasOwn(r,`stampId`)?r.stampId:void 0,i=Object.hasOwn(r,`pigment`)?r.pigment:void 0,a=v(n),c=p(i);if(!a||!c){let e=a?`invalid-pigment`:`invalid-stamp`;o.count(`markings.rejected`,1),o.event(`markings.rejected`,{reason:e}),H={kind:`error`,text:ve[e],nonce:++O},Q();return}let l=Z(),u=e.readLiveView(),_=u&&Number.isFinite(u.tick)?Math.max(u.tick,z):z;if(!l){H={kind:`error`,text:ve[`invalid-pos`],nonce:++O},Q();return}let y=Object.hasOwn(r,`radiusM`)?r.radiusM:NaN,te=Object.hasOwn(r,`rollDeg`)?r.rollDeg:0,b=h(y),S=ee(te)*Math.PI/180,C;if(t.sampleSurface)C=t.sampleSurface(k,l,S);else{let e=De(k);if(!e){H={kind:`error`,text:ve[`no-ring`],nonce:++O},Q();return}C=f(e,t.volumeStore??null,l,8,S)}if(!C.hit){o.count(`markings.rejected`,1),o.event(`markings.rejected`,{reason:C.rejectedWater?`water-surface`:`no-surface`}),H={kind:`error`,text:C.rejectedWater?`Cannot paint on water; aim at rock, cliff, or foundation.`:`No solid surface within 8 m; aim closer at a cliff, cave wall, or slab.`,nonce:++O},Q();return}if(ce(k,C.pos)||ce(k,l.pos)){o.count(`markings.rejected`,1),o.event(`markings.rejected`,{reason:`option-b-glass-bay`}),H={kind:`error`,text:le(k,C.pos),nonce:++O},Q();return}let w=d(j,{pos:C.pos,normal:C.normal,tangent:C.tangent,radiusM:b,stampId:r.stampId,pigment:r.pigment,sheltered:C.sheltered,author:s},{spec:k,playerPos:l.pos,tick:_,lastPlaceTick:V,featureSource:Oe,spawnAnchor:F});if(w!==null){o.count(`markings.rejected`,1),o.event(`markings.rejected`,{reason:w}),H={kind:`error`,text:ve[w],nonce:++O},Q();return}let{marking:T}=j.applyStamp(C.pos,C.normal,C.tangent,b,r.stampId,r.pigment,C.sheltered,R,k.circumferenceM,s);D=!0,Number.isFinite(_)&&(V=_),o.count(`markings.place`,1),o.event(`markings.place`,{stampId:T.stampId,pigment:T.pigment,sheltered:T.sheltered}),x.save(j.exportSnapshot()),ke(!0);let ne=g(T.stampId).label,re=m(T.pigment).label;W.push({id:T.id,stampLabel:ne}),W.length>64&&W.shift();let E=se(k);H={kind:`info`,text:`Stamped ${ne} in ${re}${T.sheltered?` (sheltered)`:``} on ${E.surfaceNoun}`,nonce:++O},Q()}else if(r.type===`eraseNearest`){let e=Z();if(!e)return;let t=j.queryNearby(k,e.pos,8,1,R)[0];if(!t){H={kind:`error`,text:`No marking within 8 m to erase.`,nonce:++O},Q();return}if(!j.applyErase(t.record.id,R,`local`))return;for(let e=W.length-1;e>=0;--e)W[e]?.id===t.record.id&&W.splice(e,1);D=!0,o.count(`markings.remove`,1),o.event(`markings.remove`,{id:t.record.id}),x.save(j.exportSnapshot()),ke(!0),H={kind:`info`,text:`Erased ${g(t.record.stampId).label}`,nonce:++O},Q()}}}},Le=()=>{if(w||!k||!j)return!1;for(;W.length>0;){let e=W.pop();if(!e)break;if(j.applyErase(e.id,R,`local`))return D=!0,o.count(`markings.remove`,1),o.event(`markings.remove`,{id:e.id,via:`undo`}),x.save(j.exportSnapshot()),ke(!0),H={kind:`info`,text:`Undid ${e.stampLabel}`,nonce:++O},Q(),!0}return!1},Re=()=>{w||(e.exitPointerLock?.(),ie++,Q({toggleDialogNonce:ie}))},ze=e=>{!w&&n&&e.code===`KeyX`&&(he(e,n)||(e.preventDefault(),Re()))},Be=e=>{!w&&n&&W.length!==0&&fe(e,n,T)&&(e.preventDefault(),e.stopPropagation?.(),Le())},Ve=e=>{if(w)return;let t=pe(e,n,T);if(t){e.preventDefault(),e.stopPropagation?.();try{typeof t.close==`function`&&t.open?t.close():t.removeAttribute(`open`)}catch{}}};n?.addEventListener(_,Ie),r?.addEventListener(`keydown`,ze),r?.addEventListener(`keydown`,Be),r?.addEventListener(`keydown`,Ve,!0);let $=e.readCurrentView?.();if($)K($.pos)&&(I=$.pos,F===null&&(F={...$.pos})),Number.isFinite($.look[0])&&Number.isFinite($.look[1])&&(L=[$.look[0],$.look[1]]),Number.isFinite($.timeS)&&(R=$.timeS,z=Math.floor($.timeS*l));else{let t=e.readLiveView();t&&(K(t.pos)&&(I=t.pos,F===null&&(F={...t.pos})),Number.isFinite(t.look[0])&&Number.isFinite(t.look[1])&&(L=[t.look[0],t.look[1]]),Number.isFinite(t.tick)&&(z=t.tick))}return{ready:k?Ne(k):Promise.resolve(),store:x,getWayfindingContext:()=>{let e=k,t=j;if(w||!e||!t)return je(!1,0,0);let n=Z()?.pos??{ts0:0,s:0,u:0,h:0},r=u(n,e.circumferenceM);return je(!0,t.count,t.cellCount(r))},toggleKit:Re,undoLast:Le,flush:()=>x.flush(),stop(){if(!w){w=!0,T=P,W.length=0,Te(),E++;try{re?.()}catch{}re=null;try{Pe?.()}catch{}try{Fe?.()}catch{}try{n?.removeEventListener(_,Ie)}catch{}try{r?.removeEventListener(`keydown`,ze)}catch{}try{r?.removeEventListener(`keydown`,Be)}catch{}try{r?.removeEventListener(`keydown`,Ve,!0)}catch{}try{C?.clear()}catch{}if(S)try{C?.close()}catch{}try{n?.dispatchEvent(new CustomEvent(y,{detail:{active:!1}}))}catch{}Me(je(!1,0,0)),i?x.flush().catch(()=>{}).finally(()=>{try{x.dispose()}catch{}}):x.flush().catch(()=>{}),j=null,N=null,M=void 0,F=null,I=null,U=null}}}}export{q as attachWorldMarkings};