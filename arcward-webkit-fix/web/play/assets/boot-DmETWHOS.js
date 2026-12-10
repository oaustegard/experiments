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
import{Gn as e,H as t,Kn as n,W as r,d as i,f as a,h as o,m as s,s as c,st as l}from"./frame-yield-Ci6ZZjFz.js";var u=.2,d=3e4,f=.25,p=2654435769;function m(e){return Number.isFinite(e)?Math.abs(e)>=0x38d7ea4c68000?e+0:Math.round(e*10)/10+0:0}function h(e,t){let n=(Math.trunc(e)^Math.imul(t+1,2246822507))>>>0;return n=Math.imul(n^n>>>16,2146121005)>>>0,n=Math.imul(n^n>>>15,2221713035)>>>0,n=(n^n>>>16)>>>0,n/4294967295*2-1}function g(e){let t=e&&typeof e==`object`?e:{},n=typeof t.baseMs==`number`&&Number.isFinite(t.baseMs)&&t.baseMs>0?t.baseMs:500,r=typeof t.maxMs==`number`&&Number.isFinite(t.maxMs)&&t.maxMs>0?t.maxMs:d,i=Math.min(n,r),a=Math.max(n,r),o=typeof t.attempt==`number`&&Number.isFinite(t.attempt)&&t.attempt>=0?Math.floor(t.attempt):0,s=typeof t.jitterFraction==`number`&&Number.isFinite(t.jitterFraction)?Math.max(0,Math.min(.5,t.jitterFraction)):f,c=typeof t.seed==`number`&&Number.isFinite(t.seed)?t.seed:p,l=2**Math.min(30,o),u=Math.min(a,i*l);if(s===0)return Math.round(u);let m=h(c,o),g=Math.round(u*(1+m*s));return Math.max(Math.round(i),Math.min(Math.round(a),g))}var _=class{#e;#t;#n;#r;#i=0;constructor(e={}){let t=e&&typeof e==`object`?e:{};this.#e=t.baseMs??500,this.#t=t.maxMs??3e4,this.#n=t.jitterFraction??.25,this.#r=t.seed??p}get attempts(){return this.#i}nextDelayMs(){let e=g({baseMs:this.#e,maxMs:this.#t,jitterFraction:this.#n,seed:this.#r,attempt:this.#i});return this.#i+=1,e}reset(){this.#i=0}},v=class{#e;#t;#n;#r;#i;#a=0;#o=0;#s=0;#c=0;#l=0;#u=0;#d=0;#f=0;#p=!1;#m=0;#h=0;#g;constructor(e={}){let t=e&&typeof e==`object`?e:{},n=typeof t.windowSize==`number`&&Number.isFinite(t.windowSize)?Math.max(4,Math.min(256,Math.floor(t.windowSize))):32;this.#n=n,this.#e=new Float64Array(n),this.#t=new Uint8Array(n),this.#r=typeof t.alpha==`number`&&Number.isFinite(t.alpha)?Math.max(.05,Math.min(.8,t.alpha)):u,this.#i=typeof t.offlineTimeoutThreshold==`number`&&Number.isFinite(t.offlineTimeoutThreshold)&&t.offlineTimeoutThreshold>=1?Math.floor(t.offlineTimeoutThreshold):3,this.#g=t.connected!==!1}setConnected(e){this.#g=!!e,this.#g&&(this.#h=0)}recordSample(e){if(!(typeof e!=`number`||!Number.isFinite(e)||e<0)){if(this.#g=!0,this.#h=0,this.#m+=1,!this.#p)this.#u=e,this.#d=0,this.#p=!0;else{let t=Math.abs(e-this.#f);this.#d+=(t-this.#d)/16,this.#u=this.#r*e+(1-this.#r)*this.#u}this.#f=e,this.#e[this.#a]=e,this.#a=(this.#a+1)%this.#n,this.#o<this.#n&&(this.#o+=1),this.#_(1)}}recordTimeout(){this.#h+=1,this.#_(0)}reset(e=this.#g){this.#e.fill(0),this.#t.fill(0),this.#a=0,this.#o=0,this.#s=0,this.#c=0,this.#l=0,this.#u=0,this.#d=0,this.#f=0,this.#p=!1,this.#m=0,this.#h=0,this.#g=!!e}getSnapshot(){let e=0,t=0;if(this.#o>0){e=1/0,t=-1/0;for(let n=0;n<this.#o;n++){let r=this.#e[n]??0;r<e&&(e=r),r>t&&(t=r)}}let n=this.#c>0?this.#l/this.#c*100:0,r;return r=!this.#g||this.#h>=this.#i||this.#c>=3&&n>=50?`offline`:this.#u>200||this.#d>50||n>=5||this.#h>=1?`degraded`:!this.#p||this.#u>80||this.#d>20||n>0?`good`:`excellent`,{state:r,rttMs:m(this.#u),jitterMs:m(this.#d),minRttMs:m(e),maxRttMs:m(t),packetLossPct:m(n),sampleCount:this.#m,windowSamples:this.#o,consecutiveTimeouts:this.#h}}#_(e){this.#c===this.#n?this.#t[this.#s]===0&&--this.#l:this.#c+=1,this.#t[this.#s]=e,e===0&&(this.#l+=1),this.#s=(this.#s+1)%this.#n}},y=`arcward:building-enclosure`,b=`arcward:fauna-call`,x=`arcward:transit-relay-repaired`,S=`arcward:transit-ride`,C=`arcward:dig-salvage-yield`,w=`arcward:craft-flight-envelope`,T=`arcward:system-space-render`,E=[y,b,x,S,C,w,T];function D(e){return e&&typeof e==`object`&&!Array.isArray(e)?e:null}function O(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function k(e,t){if(e.length<=t)return e;let n=t;if(n>0){let t=e.charCodeAt(n-1);t>=55296&&t<=56319&&--n}return e.slice(0,Math.max(0,n))}function A(e,t=36){if(typeof e!=`string`)return null;let n=e.replace(/[\u0000-\u001f\u007f-\u009f]+/g,` `).replace(/\s+/g,` `).trim();return n?n.length>t?`${k(n,t-1)}…`:n:null}function j(e){return typeof e!=`number`||!Number.isFinite(e)?null:Math.max(0,Math.min(1,e))}function M(e){return typeof e==`number`&&Number.isFinite(e)&&e>0?e:0}function N(e,t){let n=D(e);if(!n)return null;let r=j(O(n,`enclosure`)),i=O(n,`enclosed`)===!0,a=O(n,`hearthLit`)===!0,o=O(n,`pressurized`)===!0;if(!(i||a||o||r!==null&&r>=.45))return null;let s=r===null?null:`${Math.round(r*100)}%`,c=`Enclosed shelter`;return o?c=s?`Pressurized ${s}`:`Pressurized dome`:a?c=s?`Hearth lit · ${s}`:`Hearth lit`:s&&(c=`Enclosed ${s}`),{kind:`sheltered`,label:`Sheltered`,detail:c,updatedAtMs:Number.isFinite(t)?t:0}}function P(e,t){let n=D(e);if(!n||O(n,`active`)===!1)return null;let r=A(O(n,`species`))??A(O(n,`speciesName`))??A(O(n,`callKind`))??A(O(n,`kind`)),i=O(n,`distanceM`),a=typeof i==`number`&&Number.isFinite(i)&&i>=0?Math.round(i):null,o=r??`Nearby fauna call`;return a!==null&&(o=`${o} · ${a<1e3?`${a} m`:`${(a/1e3).toFixed(1)} km`}`),{kind:`wildlife-call`,label:`Wildlife Call`,detail:o,updatedAtMs:Number.isFinite(t)?t:0}}function F(e,t){let n=D(e);if(!n)return null;let r=A(O(n,`stage`),16)?.toLowerCase()??null;if(r===`damaged`)return null;let i=A(O(n,`hubName`))??A(O(n,`stationName`))??A(O(n,`stationId`)),a=r===`salvaged`?`salvaged`:`online`;return{kind:`transit-relay`,label:`Transit Relay`,detail:i?`${i} (${a})`:`Relay ${a}`,updatedAtMs:Number.isFinite(t)?t:0}}var I={boarding:`Boarding tube`,"tube-cruise":`Tube cruise`,"rim-ascend":`Rim ascent`,"rim-cruise":`Rim transit`,arriving:`Arriving`};function L(e,t){let n=D(e);if(!n||O(n,`active`)===!1)return null;let r=D(O(n,`ride`));if(!r)return null;let i=A(O(r,`phase`),24)?.toLowerCase()??null;if(!i||i===`idle`||!Object.hasOwn(I,i))return null;let a=I[i];if(!a)return null;let o=A(O(r,`toName`),24),s=O(r,`speedKms`),c=typeof s==`number`&&Number.isFinite(s)&&s>0?`${s.toFixed(1)} km/s`:null,l=o?`${a} -> ${o}`:a;return c&&(l=`${l} · ${c}`),{kind:`transit-ride`,label:`Riding Transit`,detail:l,updatedAtMs:Number.isFinite(t)?t:0}}var R={soil:`Soil`,calcite:`Calcite`,basalt:`Basalt`,"builder-alloy":`Builder alloy`};function ee(e,t){let n=D(e);if(!n||O(n,`active`)===!1)return null;let r=M(O(n,`excavatedVolumeM3`)),i=M(O(n,`soil`))+M(O(n,`calcite`))+M(O(n,`basalt`))+M(O(n,`builderAlloy`));if(r<=0&&i<=0)return null;let a=A(O(n,`stratum`),24)?.toLowerCase()??``,o=Object.hasOwn(R,a)?R[a]??`Terrain`:a||`Terrain`;return{kind:`excavating`,label:`Excavating`,detail:r>0?`${o} · ${r.toFixed(1)} m3`:o,updatedAtMs:Number.isFinite(t)?t:0}}function te(e,t){let n=D(e);if(!n)return null;let r=O(n,`orbitalHandoffReady`)===!0,i=A(O(n,`regime`),24)?.toLowerCase()??null,a=j(O(n,`rcsAuthority`));if(i===`surface-aero`&&!r)return null;let o=i===`oneill-axial-lowg`;if(!(r||o||i===`orbital-handoff`||i===`exosphere-rcs`||i===`orbital`||i===`rcs`||a!==null&&a>=.5))return null;let s=O(n,`altitudeM`),c=typeof s==`number`&&Number.isFinite(s)&&s>=0?s:null,l=c===null?null:c<1e3?`${Math.round(c)} m`:`${(c/1e3).toFixed(1)} km`,u=o?`Cylinder axis`:r?`Handoff ready`:i===`orbital-handoff`?`Orbital handoff`:a===null?`Orbital climb`:`RCS ${Math.round(a*100)}%`;return l&&(u=`${u} · ${l}`),{kind:`orbital-ascent`,label:o?`Axial Low-G`:`Orbital Ascent`,detail:u,updatedAtMs:Number.isFinite(t)?t:0}}function z(e,t){let n=D(e);if(!n||O(n,`active`)!==!0)return null;let r=j(O(n,`launchArcProgress`)),i=j(O(n,`gateApproach01`)),a=`Exterior orbit`;return i!==null&&i>=.25?a=`Jump gate ${Math.round(i*100)}%`:r!==null&&r>0&&r<.99?a=`Rim launch ${Math.round(r*100)}%`:O(n,`mirrorDeploy`)===1&&(a=`O’Neill exterior`),{kind:`system-space`,label:`System Space`,detail:a,updatedAtMs:Number.isFinite(t)?t:0}}function B(e,t){return e===t?!0:!e||!t?!1:e.kind===t.kind&&e.label===t.label&&e.detail===t.detail}function ne(){let e=null,t=null,n=null,r=null,i=null,a=null,o=null;return{applyEvent(s,c,l){if(s===`arcward:building-enclosure`){let t=N(c,l),n=!B(e,t);return e=t,n}if(s===`arcward:fauna-call`){let e=P(c,l),n=!B(t,e);return t=e,n}if(s===`arcward:transit-relay-repaired`){let e=F(c,l),t=!B(n,e);return n=e,t}if(s===`arcward:transit-ride`){let e=L(c,l),t=!B(r,e);return r=e,t}if(s===`arcward:dig-salvage-yield`){let e=ee(c,l),t=!B(i,e);return i=e,t}if(s===`arcward:craft-flight-envelope`){let e=te(c,l),t=!B(a,e);return a=e,t}if(s===`arcward:system-space-render`){let e=z(c,l),t=!B(o,e);return o=e,t}return!1},snapshot:()=>{let s=[];e&&s.push(e),t&&s.push(t),n&&s.push(n),r&&s.push(r),i&&s.push(i),a&&s.push(a),o&&s.push(o);let c=s.map(e=>e.label).join(` · `);return{sheltered:e,wildlifeCall:t,transitRelay:n,transitRide:r,excavating:i,orbitalAscent:a,systemSpace:o,badges:s,summary:c}},reset(){e=null,t=null,n=null,r=null,i=null,a=null,o=null}}}var V={walk:0,glide:1,fly:2,flycycle:3,ship:4},re=[`walk`,`glide`,`fly`,`flycycle`,`ship`],H={none:0,wave:1,beacon:2,survey:3,cairn:4},ie=[`none`,`wave`,`beacon`,`survey`,`cairn`],U=1e4,W=100,G=32767,K=-2147483648,q=2147483647,ae=34028234663852886e22,oe=new TextEncoder;function J(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function se(e){return oe.encode(e).byteLength}function ce(e,t){let n=Math.round(e*t);return n>=G?G:n<=-32767?-32767:n===0?0:n}function Y(e){return e===0?0:e}function le(e){return Number.isFinite(e)&&Math.abs(e)<=ae}function ue(e,t,n=0){if(!e||typeof e!=`object`||Array.isArray(e))throw RangeError(`encodePosePacket: packet is required`);let r=e.version??1;if(r!==1)throw RangeError(`encodePosePacket: unsupported version ${String(r)}`);if(e.actorKind!==`human`&&e.actorKind!==`agent`)throw RangeError(`encodePosePacket: invalid actorKind ${String(e.actorKind)}`);if(!Object.hasOwn(V,e.mode))throw RangeError(`encodePosePacket: invalid mode ${String(e.mode)}`);if(!Object.hasOwn(H,e.emote))throw RangeError(`encodePosePacket: invalid emote ${String(e.emote)}`);if(!Number.isInteger(e.entityId)||e.entityId<0||e.entityId>65535)throw RangeError(`encodePosePacket: entityId out of range (${e.entityId})`);if(!Number.isInteger(e.simTick)||e.simTick<0||e.simTick>4294967295)throw RangeError(`encodePosePacket: simTick out of range (${e.simTick})`);if(!Number.isInteger(e.rs)||e.rs<-2147483648||e.rs>2147483647)throw RangeError(`encodePosePacket: rs out of i32 range (${e.rs})`);if(!Number.isInteger(e.ru)||e.ru<-2147483648||e.ru>2147483647)throw RangeError(`encodePosePacket: ru out of i32 range (${e.ru})`);if(!Number.isFinite(e.sRegionM)||!le(e.uRegionM)||!le(e.h)||!Number.isFinite(e.yaw)||!Number.isFinite(e.pitch)||!Number.isFinite(e.vx)||!Number.isFinite(e.vy)||!Number.isFinite(e.vz))throw RangeError(`encodePosePacket: non-finite or overflow coordinate/velocity`);let i=t??new Uint8Array(44);if(!(i instanceof Uint8Array)||!Number.isInteger(n)||n<0||n+44>i.byteLength)throw RangeError(`encodePosePacket: target buffer too small`);let a=new DataView(i.buffer,i.byteOffset+n,44),o=V[e.mode],s=+(e.actorKind===`agent`),c=r&15|(s&1)<<4|(o&7)<<5;return a.setUint8(0,c),a.setUint8(1,H[e.emote]),a.setUint16(2,e.entityId,!0),a.setUint32(4,e.simTick>>>0,!0),a.setFloat64(8,Y(e.sRegionM),!0),a.setFloat32(16,Y(e.uRegionM),!0),a.setFloat32(20,Y(e.h),!0),a.setInt16(24,ce(e.yaw,U),!0),a.setInt16(26,ce(e.pitch,U),!0),a.setInt16(28,ce(e.vx,W),!0),a.setInt16(30,ce(e.vy,W),!0),a.setInt16(32,ce(e.vz,W),!0),a.setUint16(34,0,!0),a.setInt32(36,e.rs|0,!0),a.setInt32(40,e.ru|0,!0),i}function de(e,t=0){if(!(e instanceof Uint8Array)&&!(e instanceof ArrayBuffer))return null;let n=e instanceof Uint8Array?e:new Uint8Array(e);if(!Number.isInteger(t)||t<0||n.byteLength-t<44)return null;let r=new DataView(n.buffer,n.byteOffset+t,44),i=r.getUint8(0),a=i&15;if(a!==1)return null;let o=(i>>>4&1)==1?`agent`:`human`,s=re[i>>>5&7],c=ie[r.getUint8(1)];if(!s||!c)return null;let l=r.getUint16(2,!0),u=r.getUint32(4,!0),d=r.getFloat64(8,!0),f=r.getFloat32(16,!0),p=r.getFloat32(20,!0);if(!Number.isFinite(d)||!Number.isFinite(f)||!Number.isFinite(p))return null;let m=Y(r.getInt16(24,!0)/U),h=Y(r.getInt16(26,!0)/U),g=Y(r.getInt16(28,!0)/W),_=Y(r.getInt16(30,!0)/W),v=Y(r.getInt16(32,!0)/W);return{version:a,actorKind:o,mode:s,emote:c,entityId:l,simTick:u,rs:r.getInt32(36,!0),ru:r.getInt32(40,!0),sRegionM:Y(d),uRegionM:Y(f),h:Y(p),yaw:m,pitch:h,vx:g,vy:_,vz:v}}function fe(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=J(t,`actorKind`),r=J(t,`mode`),i=J(t,`emote`),a=n===`agent`?`agent`:n===`human`?`human`:null,o=typeof r==`string`&&Object.hasOwn(V,r)?r:null,s=i===void 0?`none`:typeof i==`string`&&Object.hasOwn(H,i)?i:null;if(!a||!o||!s)return null;let c=J(t,`entityId`),l=J(t,`simTick`)??0,u=J(t,`rs`)??0,d=J(t,`ru`)??0,f=J(t,`sRegionM`),p=J(t,`uRegionM`),m=J(t,`h`),h=J(t,`yaw`)??0,g=J(t,`pitch`)??0,_=J(t,`vx`)??0,v=J(t,`vy`)??0,y=J(t,`vz`)??0;return typeof c!=`number`||!Number.isInteger(c)||c<0||c>65535||typeof l!=`number`||!Number.isInteger(l)||l<0||l>4294967295||typeof u!=`number`||!Number.isInteger(u)||u<K||u>q||typeof d!=`number`||!Number.isInteger(d)||d<K||d>q||typeof f!=`number`||!Number.isFinite(f)||typeof p!=`number`||!le(p)||typeof m!=`number`||!le(m)||typeof h!=`number`||!Number.isFinite(h)||typeof g!=`number`||!Number.isFinite(g)||typeof _!=`number`||!Number.isFinite(_)||typeof v!=`number`||!Number.isFinite(v)||typeof y!=`number`||!Number.isFinite(y)?null:{version:1,actorKind:a,mode:o,emote:s,entityId:c,simTick:l,rs:u,ru:d,sRegionM:Y(f),uRegionM:Y(p),h:Y(m),yaw:Y(h),pitch:Y(g),vx:Y(_),vy:Y(v),vz:Y(y)}}function pe(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return{ts0:0,s:0,u:0,h:0};let r=Number.isFinite(t)&&t>0?t:0,i=c/64,a=Number.isFinite(e.sRegionM)?e.sRegionM:0,o=Number.isFinite(e.uRegionM)?e.uRegionM:0,s=Number.isFinite(e.rs)?Math.trunc(e.rs):0,l=Number.isFinite(e.ru)?Math.trunc(e.ru):0,u=Number.isFinite(e.h)?e.h:0,d=Math.floor(a/64),f=a-d*64,p=r>0?Math.max(1,Math.round(r/64)):0,m=s*i+d,h=p>0?n(m,p):m,g=l*c+o;return{ts0:Number.isFinite(h)?Y(h):0,s:Number.isFinite(f)?Y(f):0,u:Number.isFinite(g)?Y(g):0,h:Y(u)}}function me(e,t){if(!e||typeof e!=`object`||Array.isArray(e))return{rs:0,ru:0,sRegionM:0,uRegionM:0};let r=Number.isFinite(t)&&t>0?t:0,i=c/64,a=Number.isFinite(e.ts0)?e.ts0:0,o=Number.isFinite(e.s)?e.s:0,s=Number.isFinite(e.u)?e.u:0,l=r>0?Math.max(1,Math.round(r/c)):0,u=l>0?l*i:0,d=0,f=0;if(u>0){let e=n(o,r),t=Math.floor(e/64);d=e-t*64,f=n(n(a,u)+t,u)}else{let e=Math.floor(o/64);d=o-e*64,f=a+e}let p=Math.floor(f/i),m=l>0?n(p,l):p,h=n(f,i)*64+d,g=Math.floor(s/c),_=s-g*c;return{rs:Number.isFinite(m)?Y(m):0,ru:Number.isFinite(g)?Y(g):0,sRegionM:Number.isFinite(h)?Y(h):0,uRegionM:Number.isFinite(_)?Y(_):0}}function he(e,t){return t?e===`flycycle`||e===`ship`?15:10:0}function ge(e,t){let n=he(e,t);return n>0?1e3/n:1/0}function X(e){if(typeof e==`string`){let t=e.trim().replace(/\/+$/,``);try{let e=new URL(t);if(e.protocol===`http:`)return`ws://${e.host}`;if(e.protocol===`https:`)return`wss://${e.host}`;if(e.protocol===`ws:`||e.protocol===`wss:`)return`${e.protocol}//${e.host}`}catch{}}return`wss://arcward.app`}function _e(e,t,n,r={}){let i=X(e),a=encodeURIComponent(typeof t==`string`?t:``),o=r&&typeof r==`object`&&!Array.isArray(r)?r:{},s=n&&typeof n==`object`&&Number.isFinite(n.rs)?Math.trunc(n.rs):0,c=n&&typeof n==`object`&&Number.isFinite(n.ru)?Math.trunc(n.ru):0,l=[];return o.readOnly&&l.push(`ro=1`),o.hideAgents&&l.push(`hideAgents=1`),`${i}/_/w/${a}/shard/${s}/${c}/ws${l.length>0?`?${l.join(`&`)}`:``}`}function ve(e,t){return`${X(e)}/_/w/${encodeURIComponent(typeof t==`string`?t:``)}/presence/ws`}var ye=32;function be(e,t,n){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},i=t(e);try{i.binaryType=`arraybuffer`}catch{}let a=!1,o=[],s=()=>{if(!(a||i.readyState!==1))for(;o.length>0&&!a&&i.readyState===1;){let e=o.shift();if(e===void 0)break;try{i.send(e)}catch{break}}},c=()=>{if(!a){s();try{r.onOpen?.()}catch{}}},l=e=>{if(a)return;let t=e?.data;if(t instanceof ArrayBuffer){if(t.byteLength>65536)return;try{r.onBinary?.(new Uint8Array(t))}catch{}}else if(ArrayBuffer.isView(t)){if(t.byteLength>65536)return;try{r.onBinary?.(new Uint8Array(t.buffer,t.byteOffset,t.byteLength))}catch{}}else if(typeof t==`string`){if(t.length>65536||se(t)>65536)return;let e;try{e=JSON.parse(t)}catch{return}try{r.onJson?.(e)}catch{}}},u=()=>{if(!a){a=!0,o.length=0,f();try{r.onClose?.()}catch{}}},d=()=>{},f=()=>{try{i.removeEventListener(`open`,c),i.removeEventListener(`message`,l),i.removeEventListener(`close`,u),i.removeEventListener(`error`,d)}catch{}};try{i.addEventListener(`open`,c),i.addEventListener(`message`,l),i.addEventListener(`close`,u),i.addEventListener(`error`,d)}catch{}let p=e=>{if(!a){if(i.readyState===1)try{i.send(e)}catch{}else i.readyState===0&&(o.length>=ye&&o.shift(),o.push(e))}};return{url:e,isOpen:()=>!a&&i.readyState===1,sendJson(e){if(a)return;let t;try{t=JSON.stringify(e)}catch{return}typeof t!=`string`||t.length>65536||se(t)>65536||p(t)},sendBinary(e){a||!(e instanceof Uint8Array)||e.byteLength>65536||p(i.readyState===1?e:e.slice())},close(){if(!a){a=!0,o.length=0,f();try{i.close(1e3,`client-close`)}catch{}}}}}var xe=12e3,Se=3e4,Ce=1500,we=5e3,Te=4e3,Ee=.05,De=.01,Oe=64,ke=256,Ae=1e6,je=6e4,Me=36e5,Ne=2654435769;function Pe(e){return typeof e!=`number`||!Number.isFinite(e)?1e3:Math.max(0,Math.min(Me,Math.floor(e)))}function Z(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function Fe(e){let t=2166136261;for(let n=0;n<e.length;n++)t^=e.charCodeAt(n),t=Math.imul(t,16777619)>>>0;return t}function Ie(){let e=globalThis.WebSocket;return typeof e==`function`?t=>new e(t):null}function Le(){try{return globalThis.location?.origin??`https://arcward.app`}catch{return`https://arcward.app`}}function Re(){let e=new Uint16Array(1);try{globalThis.crypto?.getRandomValues?.(e)}catch{}let t=e[0]??Math.floor(Math.random()*65534)+1;return t===0?1:t}function ze(e){return!!e&&typeof e==`object`&&!Array.isArray(e)&&Number.isFinite(e.ts0)&&Number.isFinite(e.s)&&Number.isFinite(e.u)&&Number.isFinite(e.h)}function Be(t){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=typeof n.nowMs==`function`?n.nowMs:()=>Date.now(),i=()=>{try{let e=r();return typeof e==`number`&&Number.isFinite(e)?e:Date.now()}catch{return Date.now()}},c=typeof n.createSocket==`function`?n.createSocket:Ie(),l=typeof n.origin==`string`?n.origin:Le(),u=n.sharedMode===!0,d=typeof n.borderMarginM==`number`&&Number.isFinite(n.borderMarginM)?Math.max(0,n.borderMarginM):256,f=typeof n.stalePeerMs==`number`&&Number.isFinite(n.stalePeerMs)?Math.max(1e3,n.stalePeerMs):xe,p=typeof n.heartbeatIntervalMs==`number`&&Number.isFinite(n.heartbeatIntervalMs)?Math.max(5e3,n.heartbeatIntervalMs):Se,m=typeof n.idleThresholdMs==`number`&&Number.isFinite(n.idleThresholdMs)?Math.max(250,n.idleThresholdMs):Ce,h=typeof n.pingIntervalMs==`number`&&Number.isFinite(n.pingIntervalMs)?Math.max(500,n.pingIntervalMs):we,g=typeof n.pingTimeoutMs==`number`&&Number.isFinite(n.pingTimeoutMs)?Math.max(250,n.pingTimeoutMs):Te,y=n.reconnectBackoff&&typeof n.reconnectBackoff==`object`&&!Array.isArray(n.reconnectBackoff)?n.reconnectBackoff:{},b=typeof y.seed==`number`&&Number.isFinite(y.seed)?y.seed:Ne,x=Number.isInteger(n.localEntityId)&&n.localEntityId>=1&&n.localEntityId<=65535?n.localEntityId:Re(),S=typeof n.ringKey==`string`?n.ringKey:``,C=typeof n.circumferenceM==`number`&&Number.isFinite(n.circumferenceM)&&n.circumferenceM>0?n.circumferenceM:0,w=n.initialVisibility===`public`?`public`:`stealth`,T=n.initialHideAgents===!0,E=!1,D=null,O=[],k=null,A=new Map,j=new Map,M=0,N=0,P=-1,F=-1,I=-1,L=null,R=null,ee=i(),te=!1,z=null,B=null,ne=w===`public`,V=null,re=new Uint8Array(44),H=new v({windowSize:n.linkWindowSize,connected:!1}),ie=new _(y),U=new Map,W=null,G=null,K=new Map,q=new Map,ae=e=>{let t=U.get(e);return t||(t=new _({...y,seed:(Math.trunc(b)^Fe(e))>>>0}),U.set(e,t)),t},oe=()=>{W=null,G!==null&&(clearTimeout(G),G=null)},J=e=>{K.delete(e);let t=q.get(e);t!==void 0&&(clearTimeout(t),q.delete(e))},se=e=>{oe();for(let e of q.values())clearTimeout(e);q.clear(),K.clear(),V=null,e&&(ie.reset(),U.clear())},ce=()=>{if(k?.isOpen())return!0;for(let e of A.values())if(e.socket.isOpen())return!0;return!1},Y=()=>{H.setConnected(ce())},le=()=>{let e=W;for(let t of K.values())(e===null||t<e)&&(e=t);return e},he=()=>{let e=ie.attempts;for(let t of U.values())t.attempts>e&&(e=t.attempts);return e},X=()=>{if(n.onStatusChange)try{n.onStatusChange(Be())}catch{}},ye=()=>{let e=[];for(let t of j.values())if(!(T&&t.actorKind===`agent`)&&(e.push(t),e.length>=Oe))break;return e},Me=()=>{if(n.onAvatarsChange)try{n.onAvatarsChange({ringKey:S,hideAgents:T,actors:ye()})}catch{}},Be=()=>{let e=0;for(let t of A.values())t.socket.isOpen()&&e++;let t=0,n=0;for(let e of j.values())e.actorKind===`agent`?T||n++:t++;let r=i(),a=u&&!E?le():null,o=a!==null,s=a===null?null:Math.max(0,Math.round(a-r));return{active:!E,sharedMode:u,ringKey:S,visibility:w,hideAgents:T,activeRegion:D,neighborRegions:O,connectedShards:e,presenceConnected:k?.isOpen()??!1,nearbyHumans:t,nearbyAgents:n,ringHumans:M,ringAgents:T?0:N,idling:te,linkQuality:H.getSnapshot(),reconnecting:o,reconnectInMs:s,reconnectAttempt:he()}},Ve=e=>{if(!e||E||e.entityId===x)return;let t=i(),n=pe(e,C),r={entityId:e.entityId,actorKind:e.actorKind,mode:e.mode,emote:e.emote,pos:n,yaw:e.yaw,pitch:e.pitch,vx:e.vx,vy:e.vy,vz:e.vz,rs:e.rs,ru:e.ru,lastSeenMs:t};if(!j.has(e.entityId)&&j.size>=ke){let e=null,t=1/0;for(let[n,r]of j)r.lastSeenMs<t&&(t=r.lastSeenMs,e=n);e!==null&&j.delete(e)}j.set(e.entityId,r),Me(),X()},He=e=>{if(!e||typeof e!=`object`||Array.isArray(e)||E)return;let t=e,n=Z(t,`type`);if(n===`pong`){let e=Z(t,`ts`),n=typeof e==`number`&&Number.isFinite(e)?e:R?.source===`shard`?R.sentAtMs:void 0;if(n!==void 0){let e=i()-n;R?.source===`shard`&&(R=null),Number.isFinite(e)&&e>=0&&e<=je&&(H.recordSample(e),X())}return}if(n===`pose`){let e=Z(t,`pose`);Ve(fe(e??t));return}let r=Z(t,`entityId`);(n===`peer_left`||n===`leave`)&&Number.isInteger(r)&&j.delete(r)&&(Me(),X())},Ue=e=>{if(!e||typeof e!=`object`||Array.isArray(e)||E)return;let t=e,n=Z(t,`type`);if(n===`pong`||n===`heartbeat_ack`){let e=Z(t,`ts`),r=typeof e==`number`&&Number.isFinite(e)?e:n===`heartbeat_ack`?L??void 0:R?.source===`presence`?R.sentAtMs:void 0;if(r!==void 0){let e=i()-r;n===`heartbeat_ack`&&(L=null),R?.source===`presence`&&(R=null),Number.isFinite(e)&&e>=0&&e<=je&&(H.recordSample(e),X())}}else if(n===`summary`||n===`constellation`){let e=Z(t,`humanCount`);typeof e==`number`&&Number.isFinite(e)&&e>=0&&(M=Math.min(Ae,Math.floor(e)));let n=Z(t,`agentCount`);typeof n==`number`&&Number.isFinite(n)&&n>=0&&(N=Math.min(Ae,Math.floor(n)));let r=Z(t,`ts`);if(typeof r==`number`&&Number.isFinite(r)&&L!==null&&r===L){let e=i()-r;L=null,Number.isFinite(e)&&e>=0&&e<=je&&H.recordSample(e)}X()}},We=e=>{if(E||!u||!S||!c||k)return;if(W!==null){if(e<W)return;oe()}let t=ve(l,S),n=()=>{if(E||!u||!S)return;let e=Pe(ie.nextDelayMs());W=i()+e,G!==null&&clearTimeout(G),G=setTimeout(()=>{if(G=null,E||!u||!S)return;let e=i();W===null||e<W||(oe(),We(e),X())},e)};try{k=be(t,c,{onOpen:()=>{oe(),ie.reset(),Y(),k?.sendJson({type:`hello`,entityId:x,actorKind:`human`,visibility:w,hideAgents:T}),X()},onJson:Ue,onClose:()=>{k=null,R?.source===`presence`&&(R=null),L=null,Y(),n(),X()}})}catch{k=null,Y(),n(),X()}},Ge=(e,t)=>{if(E||!u||!S||!c)return null;let n=o(e),r=_e(l,S,e,{readOnly:t,hideAgents:T}),a=()=>{if(E||!u||!S)return;let e=Pe(ae(n).nextDelayMs());K.set(n,i()+e);let t=q.get(n);t!==void 0&&clearTimeout(t);let r=setTimeout(()=>{if(q.delete(n),E||!u||!S||!B)return;let e=i(),t=K.get(n);t===void 0||e<t||(K.delete(n),Ke(B,e),X())},e);q.set(n,r)},s;try{s=be(r,c,{onOpen:()=>{if(J(n),U.get(n)?.reset(),Y(),s.sendJson({type:`subscribe`,entityId:x,actorKind:`human`,readOnly:t,visibility:w,hideAgents:T}),w===`public`&&!t){ne=!0,P=-1;let e=z??(B?{pos:B,yaw:0,pitch:0}:null);e&&Qe(e,i())}X()},onBinary:e=>{Ve(de(e))},onJson:He,onClose:()=>{A.get(n)?.socket===s&&(A.delete(n),R?.source===`shard`&&R.shardKey===n&&(R=null),Y(),a(),X())}})}catch{return Y(),a(),X(),null}let d={key:n,coord:e,readOnly:t,socket:s};return A.set(n,d),d},Ke=(e,t)=>{if(E||!u||!S||C<=0||!c)return;let n=s(e,C),r=a(e,C,d),i=o(n),l=new Set,f=[];for(let e of r){let t=o(e);l.add(t),t!==i&&f.push(e)}for(let[e,t]of A)l.has(e)||(A.delete(e),J(e),U.delete(e),R?.source===`shard`&&R.shardKey===e&&(R=null),t.socket.close());for(let e of[...K.keys()])l.has(e)||(J(e),U.delete(e));for(let e of r){let n=o(e),r=n!==i,a=A.get(n);if(a)a.readOnly!==r&&(a.readOnly=r,a.socket.sendJson({type:`subscribe`,entityId:x,actorKind:`human`,readOnly:r,visibility:w,hideAgents:T}));else{let i=K.get(n);if(i!==void 0){if(t<i)continue;J(n)}Ge(e,r)}}D=n,O=f},qe=()=>{if(k){let e=k;k=null,e.close()}for(let e of A.values())e.socket.close();A.clear(),D=null,O=[]},Je=e=>{let t=!1;for(let[n,r]of j)e-r.lastSeenMs>f&&(j.delete(n),t=!0);t&&(Me(),X())},Ye=(t,n)=>{if(Math.hypot(t.vx??0,t.vy??0,t.vz??0)>=Ee||!z)return ee=n,z={pos:{...t.pos},yaw:t.yaw,pitch:t.pitch},!0;let r=Math.abs(e(z.pos,t.pos,C)),i=Math.abs(t.pos.u-z.pos.u),a=Math.abs(t.pos.h-z.pos.h),o=Math.abs((Number.isFinite(t.yaw)?t.yaw:0)-z.yaw),s=Math.abs((Number.isFinite(t.pitch)?t.pitch:0)-z.pitch);return!Number.isFinite(r)||r>=Ee||i>=Ee||a>=Ee||o>=De||s>=De?(ee=n,z={pos:{...t.pos},yaw:Number.isFinite(t.yaw)?t.yaw:0,pitch:Number.isFinite(t.pitch)?t.pitch:0},!0):n-ee<m},Xe=(e,t)=>{if(!k?.isOpen()||F>=0&&t-F<p)return;F=t,L=t;let n=s(e.pos,C);k.sendJson({type:`heartbeat`,entityId:x,actorKind:`human`,visibility:w,activity:e.mode??`walk`,ts:t,...w===`public`?{rs:n.rs,ru:n.ru}:{}})},Ze=e=>{if(R!==null){if(e-R.sentAtMs>=g)R=null,H.recordTimeout(),X();else return}if(I>=0&&e-I<h)return;let t=D?A.get(o(D)):void 0;t?.socket.isOpen()?(t.socket.sendJson({type:`ping`,ts:e}),R={sentAtMs:e,source:`shard`,shardKey:t.key},I=e):k?.isOpen()&&(k.sendJson({type:`ping`,ts:e}),R={sentAtMs:e,source:`presence`},I=e)},Qe=(e,t)=>{if(w!==`public`){te=!0,ne=!1;return}let n=e.mode??`walk`,r=Ye(e,t);te=!r;let i=ge(n,r);if(!ne&&(!Number.isFinite(i)||P>=0&&t-P<i)||!D)return;let a=A.get(o(D));if(!a||a.readOnly||!a.socket.isOpen())return;let s=me(e.pos,C),c=typeof e.simTick==`number`&&Number.isFinite(e.simTick)?Math.max(0,Math.floor(e.simTick))>>>0:Math.max(0,Math.floor(t/16))>>>0;try{ue({actorKind:`human`,mode:n,emote:e.emote??`none`,entityId:x,simTick:c,rs:s.rs,ru:s.ru,sRegionM:s.sRegionM,uRegionM:s.uRegionM,h:e.pos.h,yaw:Number.isFinite(e.yaw)?e.yaw:0,pitch:Number.isFinite(e.pitch)?e.pitch:0,vx:Number.isFinite(e.vx)?e.vx:0,vy:Number.isFinite(e.vy)?e.vy:0,vz:Number.isFinite(e.vz)?e.vz:0},re)}catch{return}a.socket.sendBinary(re),P=t,ne=!1};return{status:Be,actors:ye,setVisibility(e){if(E)return;let t=e===`public`?`public`:`stealth`;if(t!==w){w=t,P=-1,F=-1,ne=w===`public`,k?.sendJson({type:`visibility`,entityId:x,visibility:w});for(let e of A.values())e.socket.sendJson({type:`visibility`,entityId:x,visibility:w});if(w===`public`){let e=z??(B?{pos:B,yaw:0,pitch:0}:null);e&&Qe(e,i())}X()}},setHideAgents(e){if(E)return;let t=e===!0;if(t!==T){T=t,k?.sendJson({type:`set_hide_agents`,hideAgents:T});for(let e of A.values())e.socket.sendJson({type:`set_hide_agents`,hideAgents:T});Me(),X()}},setRing(e,t){if(E)return;let n=typeof e==`string`?e:``,r=Number.isFinite(t)&&t>0?t:0;(n!==S||r!==C)&&(qe(),se(!0),H.reset(!1),j.clear(),M=0,N=0,P=-1,F=-1,I=-1,L=null,R=null,z=null,B=null,S=n,C=r,Me(),X())},handleWakeup(){if(E||!u||!S||C<=0)return;let e=i();se(!0),R=null,L=null,I=-1,w===`public`&&(ne=!0),We(e),B&&Ke(B,e),Ze(e),X()},handleOffline(){!E&&u&&(R=null,L=null,H.setConnected(!1),X())},tick(e){if(E)return;let t=i();if(Je(t),!u||!S||C<=0)return;let r=null;if(e!==void 0)r=e&&typeof e==`object`&&!Array.isArray(e)?e:null;else if(n.readSample)try{let e=n.readSample();r=e&&typeof e==`object`&&!Array.isArray(e)?e:null}catch{r=null}if(!r||!ze(r.pos))return;B={...r.pos},We(t),Ke(r.pos,t),Xe(r,t),Ze(t),Qe(r,t);let a=le(),o=a===null?null:Math.ceil(Math.max(0,a-t)/100);o!==V&&(V=o,X())},stop(){E||(E=!0,se(!0),R=null,L=null,H.reset(!1),qe(),j.clear(),M=0,N=0,Me(),X())}}}function Ve(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,e/2):Math.min(12,e)}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?3:0}function He(e,t){if(!t||typeof t!=`object`||Array.isArray(t)||t.ends!==`caps`)return{surface:`open-ring`,onWindow:!1,stripIndex:0,pairCount:0,badgeLabel:null};let r=Ve(t);if(r<=0)return{surface:`option-a-cylinder`,onWindow:!1,stripIndex:0,pairCount:0,badgeLabel:`Option A Cylinder`};let i=t.circumferenceM??0;if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(i)||i<=0)return{surface:`land-strip`,onWindow:!1,stripIndex:1,pairCount:r,badgeLabel:`Land Strip 1/${r} (${r}L+${r}W)`};let a=r*2,o=i/64,s=typeof e.ts0==`number`&&Number.isFinite(e.ts0)?e.ts0:0,c=typeof e.s==`number`&&Number.isFinite(e.s)?e.s:0,l=Number.isFinite(o)&&o>0?n(s,o):0,u=n(l*64+n(c,i),i),d=n(Math.floor((Number.isFinite(u)?u:0)/i*a),a),f=d%2==1,p=Math.floor(d/2)+1;return{surface:f?`window-strip`:`land-strip`,onWindow:f,stripIndex:p,pairCount:r,badgeLabel:f?`Window Strip ${p}/${r} (${r}L+${r}W)`:`Land Strip ${p}/${r} (${r}L+${r}W)`}}var Ue=[`live-presence`,`explorer-avatars`,`shared-edits`,`shared-world-sync`],We=/^[a-z0-9][a-z0-9._:-]{0,63}$/i,Ge=/^[a-z0-9][a-z0-9-]{0,63}$/i,Ke=/^[a-z0-9][a-z0-9-]{0,47}$/i,qe=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`];function Je(e){if(typeof e==`string`){let t=e.trim().replace(/\/+$/,``);if(/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(t)&&!t.includes(`..`))try{let e=new URL(t);if(e.protocol===`http:`||e.protocol===`https:`)return e.origin}catch{}}return`https://arcward.app`}function Ye(e,t){if(typeof e==`string`){let t=/^\/(?:r|w)\/([^/?#]+)/i.exec(e.trim());if(t?.[1]){let e=t[1];try{e=decodeURIComponent(t[1])}catch{return null}let n=e.trim();if(We.test(n))return n}}if(typeof t==`string`){let e=t.trim();if(We.test(e))return e}return null}var Xe=/^(?:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?|[a-z0-9][a-z0-9._,-]{0,47})$/i;function Ze(e){if(typeof e!=`string`)return``;let t=e.trim().split(/[?#]/,1)[0]??``,n=/^\/(?:r|w)\/[^/]+(\/.*)$/i.exec(t);if(!n?.[1])return``;let r=n[1].split(`/`).filter(e=>e.length>0);if(r.length===0||r.length>2)return``;let i=[];for(let e of r){let t=e;try{t=decodeURIComponent(e)}catch{return``}let n=t.trim();if(!n||n.length>48||n===`.`||n===`..`||n.includes(`..`)||n.includes(`--`)||!Xe.test(n))return``;i.push(encodeURIComponent(n).replace(/%2C/gi,`,`))}return i.length>0?`/${i.join(`/`)}`:``}function Qe(e){return typeof e!=`string`||e.startsWith(`//`)||e.includes(`..`)||/[\u0000-\u001f\u007f-\u009f\\]/.test(e)?!1:/^\/(?:r|w)\/[a-z0-9%._:-]+(?:\/[a-z0-9%._,-]+){0,2}(?:[?#].*)?$/i.test(e)}function $e(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=Ye(e.pathname,e.ringKey);if(!t)return null;let n=Ze(e.pathname),r=new URLSearchParams(typeof e.search==`string`?e.search:``),i=(r.get(`flags`)??``).split(`,`).map(e=>e.trim()).filter(e=>e.length>0),a=new Set(i);if(e.targetMode===`shared`)for(let e of Ue)a.add(e);a.size>0&&r.set(`flags`,[...a].join(`,`));let o=e.targetMode===`shared`?`/w/`:`/r/`,s=r.toString(),c=typeof e.hash==`string`&&e.hash.startsWith(`#`)&&!/[\u0000-\u001f\u007f-\u009f]/.test(e.hash)?e.hash:``,l=`${o}${encodeURIComponent(t)}${n}${s?`?${s}`:``}${c}`;return Qe(l)?l:null}function et(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=$e({pathname:e.pathname,search:e.search,hash:e.hash,ringKey:e.ringKey,targetMode:`shared`});return t?`${Je(e.origin)}${t}`:null}function tt(e){if(typeof e!=`string`)return!1;let t=e.trim();return!t||t.includes(`..`)||t.includes(`:`)?!1:Ge.test(t)}function nt(e,t){if(typeof e==`string`){let t=/^\/(?:r|w)\/([^/?#]+)/i.exec(e.trim());if(t?.[1]){let e=t[1];try{e=decodeURIComponent(t[1])}catch{return null}let n=e.trim();return tt(n)?n.toLowerCase():null}}if(typeof t==`string`){let e=t.trim();return tt(e)?e.toLowerCase():null}return null}function rt(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=nt(e.pathname,e.ringName);if(!t)return null;let n=Je(e.origin),r=new URLSearchParams(typeof e.search==`string`?e.search:``),i=(e.generator??r.get(`gen`)??``).trim().toLowerCase(),a=i&&i!==`ring-v1`&&Ke.test(i)?i:null,o=(e.ends??r.get(`ends`)??``).trim().toLowerCase()===`caps`,s=Number(r.get(`bands`)),c=typeof e.bands==`number`&&Number.isFinite(e.bands)?Math.max(1,Math.min(12,Math.floor(e.bands))):Number.isFinite(s)&&s>=1?Math.max(1,Math.min(12,Math.floor(s))):void 0,l=o?Ve({ends:`caps`,bands:c,generator:a??void 0}):0,u=o?l>0?l*2:c??1:1,d=[`node tools/mcp-explorer/src/cli.ts explore`,`--url ${n}/mcp`,`--ring ${t}`,`--agent explorer`,`--steps 6`,`--leave-beacon`];return a&&d.push(`--generator ${a}`),o&&(d.push(`--ends caps`,`--bands ${u}`),u>=2&&d.push(`--avoid-windows`)),d.join(` `)}function it(e){return!Number.isFinite(e)||e<0?`0 m`:e<1e3?`${Math.round(e)} m`:`${(e/1e3).toFixed(1)} km`}function at(e){switch(e){case`walk`:return`Walking`;case`glide`:return`Gliding`;case`fly`:return`Flying`;case`flycycle`:return`Flycycle`;case`ship`:return`Starship`}}function ot(e){let t=(e%360+360)%360;return qe[Math.round(t/45)%qe.length]??`N`}function st(e){return!Number.isFinite(e)||e<1500?`live`:`${Math.max(1,Math.round(e/1e3))}s ago`}function ct(t,r,i){let a=e(t,r,i);if(Number.isFinite(a))return a===0?0:a;let o=i/64,s=e=>{let t=typeof e.ts0==`number`&&Number.isFinite(e.ts0)?e.ts0:0,r=typeof e.s==`number`&&Number.isFinite(e.s)?e.s:0,a=(Number.isFinite(o)&&o>0?n(t,o):0)*64+n(r,i);return Number.isFinite(a)?n(a,i):0},c=s(r)-s(t),l=i*.5;return c>l&&(c-=i),c<-l&&(c+=i),Number.isFinite(c)?c===0?0:c:0}function lt(e,t,n,r,i){if(!Array.isArray(e))return[];let a=t&&typeof t==`object`&&!Array.isArray(t)?t:null,o=i&&typeof i==`object`&&!Array.isArray(i)?i:null,s=[];for(let t=0;t<e.length;t++){let i=e[t];if(!i||typeof i!=`object`||!i.pos||typeof i.pos!=`object`||Array.isArray(i.pos))continue;let c=0,l=0,u=0;if(a){if(Number.isFinite(n)&&n>0)c=ct(a,i.pos,n);else{let e=((Number.isFinite(i.pos.ts0)?i.pos.ts0:0)-(Number.isFinite(a.ts0)?a.ts0:0))*64+((Number.isFinite(i.pos.s)?i.pos.s:0)-(Number.isFinite(a.s)?a.s:0));c=Number.isFinite(e)?e:0}let e=(Number.isFinite(i.pos.u)?i.pos.u:0)-(Number.isFinite(a.u)?a.u:0),t=(Number.isFinite(i.pos.h)?i.pos.h:0)-(Number.isFinite(a.h)?a.h:0);l=Number.isFinite(e)?e:0,u=Number.isFinite(t)?t:0}let d=a?Math.hypot(c,l,u):0,f=Number.isFinite(d)?d:0,p=Math.round(f),m=a?Math.atan2(l,c)*180/Math.PI:0,h=Number.isFinite(m)?Math.round((m%360+360)%360)%360:0,g=h===0?0:h,_=o?He(i.pos,{...o,circumferenceM:o.circumferenceM??n}):null;s.push({id:`${i.actorKind}:${i.entityId}`,entityId:i.entityId,actorKind:i.actorKind,displayName:i.actorKind===`agent`?`AI Agent #${i.entityId}`:`Explorer #${i.entityId}`,mode:i.mode,modeLabel:at(i.mode),emote:i.emote,distanceM:p===0?0:p,distanceLabel:it(f),bearingDeg:g,cardinal:ot(g),regionLabel:`(${i.rs}, ${i.ru})`,freshnessLabel:st(r-i.lastSeenMs),..._?{stripSurface:_.surface,onOptionBWindow:_.onWindow}:{}})}return s.sort((e,t)=>e.distanceM-t.distanceM||(e.actorKind===t.actorKind?0:e.actorKind===`agent`?-1:1)||e.entityId-t.entityId),s}function ut(e){return!!e&&typeof e==`object`&&!Array.isArray(e)}function Q(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function dt(e){return typeof e==`number`&&Number.isFinite(e)&&e>=0?e:null}function ft(e){return e===`offline`||e===`degraded`||e===`excellent`||e===`good`?e:`offline`}function pt(e,t){let n=[],r=dt(Q(e,`sampleCount`))??0,i=dt(Q(e,`rttMs`)),a=dt(Q(e,`jitterMs`)),o=dt(Q(e,`packetLossPct`)),s=dt(Q(e,`consecutiveTimeouts`))??0;return r>0&&i!==null&&(n.push(`RTT ${Math.round(i)} ms`),a!==null&&n.push(`jitter ${Math.round(a)} ms`)),o!==null&&o>0&&n.push(`loss ${o.toFixed(1)}%`),s>0&&n.push(`${Math.round(s)} missed`),n.length>0?`Link ${t} (${n.join(` · `)})`:`Link ${t}`}function mt(e){let t=ut(e)?e:null;if(!t||Q(t,`sharedMode`)!==!0)return{text:``,tone:`offline`,title:`Solo /r/ mode — offline`};let n=Q(t,`reconnecting`)===!0,r=Q(t,`reconnectInMs`);if(n&&typeof r==`number`&&Number.isFinite(r)){let e=(Math.max(0,r)/1e3).toFixed(1),n=Q(t,`reconnectAttempt`),i=typeof n==`number`&&Number.isFinite(n)?Math.max(1,Math.floor(n)):1;return{text:`Reconnecting in ${e} s…`,tone:`reconnecting`,title:`Reconnecting (attempt ${i})`}}let i=Q(t,`linkQuality`),a=ut(i)?i:null;if(!a)return{text:`Offline`,tone:`offline`,title:`Link offline`};let o=ft(Q(a,`state`)),s=dt(Q(a,`sampleCount`))??0,c=dt(Q(a,`rttMs`)),l=dt(Q(a,`consecutiveTimeouts`))??0,u=dt(Q(t,`connectedShards`))??0,d=Q(t,`presenceConnected`)===!0||u>0;return o===`offline`?!d&&s===0&&l===0?{text:`Connecting…`,tone:`connecting`,title:`Connecting to shared world`}:{text:`Offline`,tone:`offline`,title:pt(a,o)}:o===`degraded`?{text:s>0&&c!==null?`Degraded · ${Math.round(c)} ms`:`Degraded`,tone:`degraded`,title:pt(a,o)}:o===`excellent`?{text:s>0&&c!==null?`Excellent · ${Math.round(c)} ms`:`Excellent`,tone:`excellent`,title:pt(a,o)}:{text:s>0&&c!==null?`Good · ${Math.round(c)} ms`:`Good`,tone:`good`,title:pt(a,o)}}var ht=`arcward:live-presence`,gt=`arcward:explorer-avatars`,_t=`KeyP`,vt=`aw-live-presence-style`,yt=67,bt=`
.aw-live-presence {
  box-sizing: border-box;
  position: fixed;
  left: 50%;
  top: 60px;
  transform: translateX(-50%);
  max-width: calc(100vw - 24px);
  max-width: calc(100dvw - 24px);
  z-index: 16;
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 999px;
  border: 1px solid rgba(190, 214, 245, 0.38);
  background: #0b111d;
  background-color: #0b111d;
  color: #f3f7ff;
  font: 500 12px/1.2 system-ui, -apple-system, sans-serif;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
}
:where(body:has(.aw-oneill-pill:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-first-light:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-webmcp-pill:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-sd-host:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-se-root:not([hidden]))) .aw-live-presence {
  top: 108px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-webmcp-pill:not([hidden]))) .aw-live-presence,
:where(body:has(.aw-first-light:not([hidden])):has(.aw-webmcp-pill:not([hidden]))) .aw-live-presence {
  top: 152px;
}
:where(body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-webmcp-pill:not([hidden]))) .aw-live-presence {
  top: 196px;
}
@media (max-width: 600px) {
  .aw-live-presence {
    border-radius: 14px;
    padding: 5px 8px;
  }
}
.aw-live-presence[hidden],
html.aw-clean .aw-live-presence,
body.aw-clean .aw-live-presence,
body:has(.aw-ui.aw-clean) .aw-live-presence,
.aw-clean .aw-live-presence {
  display: none;
}
.aw-live-presence__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8aa0bc;
  flex-shrink: 0;
}
.aw-live-presence__dot[data-state="public"] {
  background: #4be39a;
}
.aw-live-presence__label {
  white-space: nowrap;
  color: #dce7fa;
}
.aw-live-presence__health {
  white-space: nowrap;
  padding-left: 6px;
  border-left: 1px solid rgba(186, 210, 244, 0.26);
  color: #a7d8ff;
  font-variant-numeric: tabular-nums;
}
.aw-live-presence__health[hidden] {
  display: none;
}
.aw-live-presence__health[data-health="excellent"] {
  color: #7cf0b4;
}
.aw-live-presence__health[data-health="good"],
.aw-live-presence__health[data-health="connecting"] {
  color: #a7d8ff;
}
.aw-live-presence__health[data-health="degraded"] {
  color: #ffd479;
}
.aw-live-presence__health[data-health="reconnecting"],
.aw-live-presence__health[data-health="offline"] {
  color: #ffb3b8;
}
.aw-live-presence__btn {
  appearance: none;
  border: 1px solid rgba(186, 210, 244, 0.42);
  border-radius: 999px;
  padding: 3px 8px;
  background: #17243b;
  background-color: #17243b;
  color: #f5f9ff;
  font: 600 11.5px/1.2 inherit;
  cursor: pointer;
  white-space: nowrap;
}
.aw-live-presence__btn:hover:not(:disabled) {
  background: #213454;
  background-color: #213454;
  border-color: #a7d8ff;
}
.aw-live-presence__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-live-presence__btn[aria-pressed="true"] {
  background: #164e3f;
  background-color: #164e3f;
  border-color: #70e8b2;
  color: #f4fff9;
}
.aw-live-presence__btn[aria-pressed="true"]:hover:not(:disabled) {
  background: #1c624f;
  background-color: #1c624f;
  border-color: #9bf3ca;
}
.aw-live-presence__btn--primary {
  background: #075985;
  background-color: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-live-presence__btn--primary:hover:not(:disabled) {
  background: #0c6b9e;
  background-color: #0c6b9e;
  border-color: #bae6fd;
}
.aw-live-presence__btn:focus-visible {
  outline: 2px solid #8ec5ff;
  outline-offset: 2px;
}
.aw-live-presence__drawer {
  box-sizing: border-box;
  position: absolute;
  top: calc(100% + 8px);
  left: 50%;
  right: auto;
  transform: translateX(-50%);
  width: min(296px, calc(100vw - 24px));
  width: min(296px, calc(100dvw - 24px));
  max-height: calc(100vh - 220px);
  max-height: calc(100dvh - 220px);
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(167, 216, 255, 0.44);
  background: #0d1422;
  background-color: #0d1422;
  color: #f3f7ff;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.62);
}
.aw-live-presence__drawer[hidden] {
  display: none;
}
.aw-live-presence__drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.aw-live-presence__drawer-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #93e5ff;
}
.aw-live-presence__drawer-meta {
  margin: 0 0 8px;
  font-size: 11.5px;
  color: #cbd7ea;
}
.aw-live-presence__activity {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0 0 8px;
}
.aw-live-presence__activity[hidden] {
  display: none;
}
.aw-live-presence__activity-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid #4e7aa6;
  background: #12233a;
  background-color: #12233a;
  color: #e6f4ff;
  font-size: 11px;
  font-weight: 600;
}
.aw-live-presence__roster {
  list-style: none;
  margin: 0 0 8px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.aw-live-presence__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid #26354d;
  background: #121c2e;
  background-color: #121c2e;
  font-size: 11.5px;
}
.aw-live-presence__row-main {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.aw-live-presence__row-name {
  font-weight: 600;
  color: #f4f7fc;
  white-space: nowrap;
}
.aw-live-presence__row-dist {
  color: #cbd7ea;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.aw-live-presence__badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  border: 1px solid #4d6487;
  background: #172338;
  background-color: #172338;
  color: #f3f7ff;
}
.aw-live-presence__badge--agent {
  background: #3d270a;
  background-color: #3d270a;
  border-color: #f5b963;
  color: #ffe8c2;
}
.aw-live-presence__badge--human {
  background: #113b2c;
  background-color: #113b2c;
  border-color: #6ce5ad;
  color: #dbffec;
}
.aw-live-presence__empty {
  margin: 0 0 8px;
  font-size: 11.5px;
  color: #cbd7ea;
}
.aw-live-presence__drawer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.aw-live-presence__copy-status {
  margin: 6px 0 0;
  min-height: 1.15em;
  font-size: 11.5px;
  color: #86e0a2;
}
@media (prefers-reduced-motion: reduce) {
  .aw-live-presence,
  .aw-live-presence__btn,
  .aw-live-presence__drawer {
    transition: none;
    animation: none;
  }
}
@media (forced-colors: active) {
  .aw-live-presence,
  .aw-live-presence__drawer,
  .aw-live-presence__row,
  .aw-live-presence__activity-chip,
  .aw-live-presence__badge,
  .aw-live-presence__badge--agent,
  .aw-live-presence__badge--human {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: Canvas;
    background-color: Canvas;
    color: CanvasText;
  }
  .aw-live-presence__btn,
  .aw-live-presence__btn:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid ButtonText;
    background: ButtonFace;
    background-color: ButtonFace;
    color: ButtonText;
  }
  .aw-live-presence__btn[aria-pressed="true"],
  .aw-live-presence__btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-live-presence__btn--primary,
  .aw-live-presence__btn--primary:hover:not(:disabled) {
    forced-color-adjust: auto;
    border: 1px solid Highlight;
    background: Highlight;
    background-color: Highlight;
    color: HighlightText;
  }
  .aw-live-presence__btn:disabled,
  .aw-live-presence__btn--primary:disabled {
    forced-color-adjust: auto;
    border: 1px solid GrayText;
    background: ButtonFace;
    background-color: ButtonFace;
    color: GrayText;
    opacity: 1;
  }
  .aw-live-presence__health {
    border-left-color: ButtonText;
    color: CanvasText;
  }
  .aw-live-presence__drawer-title,
  .aw-live-presence__drawer-meta,
  .aw-live-presence__copy-status,
  .aw-live-presence__empty,
  .aw-live-presence__row-name,
  .aw-live-presence__row-dist {
    color: CanvasText;
  }
  .aw-live-presence__btn:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`;function xt(e){if(!e)return``;try{return l(e)}catch{return``}}function St(e){if(typeof e==`string`)return e;try{return globalThis.location?.pathname??`/`}catch{return`/`}}function Ct(e,t){if(typeof e==`string`)return e;try{return t?.location?.search??globalThis.location?.search??``}catch{return``}}function wt(e,t){if(typeof e==`string`)return e;try{return t?.location?.hash??globalThis.location?.hash??``}catch{return``}}function Tt(e,t){if(typeof e==`string`&&e.trim())return e;try{return t?.location?.origin??globalThis.location?.origin??`https://arcward.app`}catch{return`https://arcward.app`}}function Et(e){return e===`walk`||e===`glide`||e===`fly`||e===`flycycle`||e===`ship`?e:`walk`}function $(e){if(e)try{e()}catch{}}function Dt(e){if(!e)return null;let t=null;if(typeof e.readLiveView==`function`)try{t=e.readLiveView()??null}catch{t=null}if(!t?.pos&&typeof e.readCurrentView==`function`)try{t=e.readCurrentView()??null}catch{t=null}if(!t?.pos||typeof t.pos!=`object`||Array.isArray(t.pos))return null;let n=t.look,r=Array.isArray(n)&&Number.isFinite(n[0])?n[0]:0,i=Array.isArray(n)&&Number.isFinite(n[1])?n[1]:0;return{pos:t.pos,yaw:r,pitch:i,mode:Et(t.mode)}}function Ot(e){if(typeof e.replaceChildren==`function`){e.replaceChildren();return}for(;e.lastChild&&typeof e.removeChild==`function`;)e.removeChild(e.lastChild);let t=e;Array.isArray(t.children)&&(t.children.length=0)}async function kt(e,t,n){try{if(typeof e?.navigator?.clipboard?.writeText==`function`)return await e.navigator.clipboard.writeText(n),!0}catch{}if(t&&typeof t.createElement==`function`&&t.body&&typeof t.body.appendChild==`function`&&typeof t.execCommand==`function`){let e=t.createElement(`textarea`);e.value=n,e.setAttribute(`readonly`,``),e.style.position=`fixed`,e.style.opacity=`0`,e.style.pointerEvents=`none`,t.body.appendChild(e);try{return e.select(),!!t.execCommand(`copy`)}catch{return!1}finally{e.remove()}}return!1}function At(e,n){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.code!==`KeyP`)return!1;if(typeof e.composedPath==`function`)try{let t=e.composedPath();if(Array.isArray(t)){for(let e=0;e<t.length;e++)if(r(t[e]??null))return!1}}catch{}if(r(e.target)||r(n?.activeElement??null))return!1;try{if(t(n))return!1}catch{}if(n?.documentElement?.classList?.contains(`aw-clean`)||n?.body?.classList?.contains(`aw-clean`))return!1;if(typeof n?.querySelector==`function`)try{if(n.querySelector(`[aria-modal="true"]:not([hidden])`)!=null||n.querySelector(`.aw-ui.aw-clean`)!=null||n.querySelector(`.aw-clean`)!=null)return!1}catch{}return!0}var jt=new WeakMap;function Mt(e){let t=jt.get(e);if(t){t.count+=1;return}let n=null;!e.getElementById?.(`aw-live-presence-style`)&&e.head&&(n=e.createElement(`style`),n.id=vt,n.textContent=bt,e.head.appendChild(n)),jt.set(e,{count:1,el:n})}function Nt(e){let t=jt.get(e);t&&(--t.count,t.count<=0&&(jt.delete(e),t.el?t.el.remove?.():e.getElementById?.(vt)?.remove?.()))}function Pt(e,n={}){let r=n&&typeof n==`object`&&!Array.isArray(n)?n:{},a=St(r.pathname),o=i(a),s=r.doc===void 0?globalThis.document??null:r.doc,c=r.win===void 0?globalThis.window??null:r.win,l=typeof r.nowMs==`function`?r.nowMs:()=>Date.now(),u=()=>{try{let e=l();return typeof e==`number`&&Number.isFinite(e)?e:Date.now()}catch{return Date.now()}},d=typeof r.readSample==`function`?r.readSample:()=>Dt(e),f=null,p=null,m=null,h=null,g=null,_=null,v=null,y=null,b=null,x=null,S=null,C=null,w=null,T=null,D=null,O=null,k=null,A=!1,j=o,M=!1,N=null,P=e?.spec,F=e?.spec?.circumferenceM??0,I=xt(e?.spec),L=!1,R=ne(),ee=new WeakSet,te=(e,t)=>{if(s&&typeof CustomEvent==`function`)try{s.dispatchEvent(new CustomEvent(e,{detail:t}))}catch{}},z=()=>$e({pathname:a,search:Ct(r.search,c),hash:wt(r.hash,c),ringKey:I||e?.spec?.name||null,targetMode:o?`solo`:`shared`}),B=()=>et({origin:Tt(r.origin,c),pathname:a,search:Ct(r.search,c),hash:wt(r.hash,c),ringKey:I||e?.spec?.name||null}),V=()=>rt({origin:Tt(r.origin,c),pathname:a,search:Ct(r.search,c),ringName:P?.name??e?.spec?.name??null,ends:P?.ends??null,bands:P?.bands??null,generator:P?.generator??null}),re=()=>R.snapshot(),H=()=>He(d()?.pos??null,{ends:P?.ends,bands:P?.bands,generator:P?.generator,circumferenceM:F}),ie=()=>{let e=d();return lt(G.actors(),e?.pos??null,F,u(),{ends:P?.ends,bands:P?.bands,generator:P?.generator,circumferenceM:F})},U=e=>{if(!b||!x||!C||!w||(b.hidden=!M,y&&y.setAttribute(`aria-expanded`,M?`true`:`false`),!M))return;let t=e.activeRegion?`(${e.activeRegion.rs}, ${e.activeRegion.ru})`:`offline`,n=H(),r=n.badgeLabel?` · ${n.badgeLabel}`:``,i=e.sharedMode?`Shared /w/ · Region ${t} · ${e.connectedShards} shard(s) · Ring: ${e.ringHumans}H ${e.ringAgents}AI${r}`:`Solo /r/ (zero network) — switch to Shared /w/ to co-explore with humans & AI agents.${r}`;if(x.textContent=i,S){let e=R.snapshot();if(Ot(S),e.badges.length===0)S.hidden=!0;else if(S.hidden=!1,s&&typeof s.createElement==`function`)for(let t of e.badges){let e=s.createElement(`span`);e.className=`aw-live-presence__activity-chip`,e.setAttribute(`data-activity-kind`,t.kind),e.title=t.detail,e.textContent=`${t.label}: ${t.detail}`,S.appendChild(e)}}D&&(D.disabled=V()===null);let a=ie();if(Ot(C),a.length===0)w.hidden=!1,w.textContent=e.sharedMode?`No nearby explorers in this 2 km region yet — copy the /w/ invite link or connect an MCP agent.`:`Presence paused on private /r/. Click Enter /w/ to join the shared world.`;else if(w.hidden=!0,s&&typeof s.createElement==`function`)for(let e of a){let t=s.createElement(`li`);t.className=`aw-live-presence__row`,t.setAttribute(`data-actor-kind`,e.actorKind),e.stripSurface&&t.setAttribute(`data-option-b-strip`,e.stripSurface);let n=s.createElement(`span`);n.className=`aw-live-presence__row-main`;let r=s.createElement(`span`);r.className=e.actorKind===`agent`?`aw-live-presence__badge aw-live-presence__badge--agent`:`aw-live-presence__badge aw-live-presence__badge--human`,r.textContent=e.actorKind===`agent`?`AI`:`Human`;let i=s.createElement(`span`);i.className=`aw-live-presence__row-name`;let a=e.stripSurface===`window-strip`?` · Window`:e.stripSurface===`land-strip`?` · Land`:``;i.textContent=`${e.displayName} · ${e.modeLabel}${a}`;let o=s.createElement(`span`);o.className=`aw-live-presence__row-dist`,o.textContent=`${e.distanceLabel} ${e.cardinal} ${e.bearingDeg}°`,n.appendChild(r),n.appendChild(i),t.appendChild(n),t.appendChild(o),C.appendChild(t)}},W=e=>{if(!f||!p||!m||!h||!g||!_)return;if(f.hidden=!j,p.setAttribute(`data-state`,e.visibility),!e.sharedMode)m.textContent=`Solo /r/ (offline)`;else if(e.visibility===`stealth`){let t=e.nearbyHumans+e.nearbyAgents;m.textContent=t>0?`Stealth · ${t} nearby`:`Stealth`}else m.textContent=`Public · ${e.nearbyHumans}H ${e.nearbyAgents}AI`;let t=mt(e);if(t.text?(h.hidden=!1,h.setAttribute(`data-health`,t.tone),h.title=t.title,h.textContent!==t.text&&(h.textContent=t.text)):(h.hidden=!0,h.textContent!==``&&(h.textContent=``),h.removeAttribute(`data-health`),h.title=t.title),g.textContent=e.visibility===`public`?`Go Stealth`:`Go Public`,g.setAttribute(`aria-pressed`,e.visibility===`public`?`true`:`false`),g.disabled=!e.sharedMode,_.textContent=e.hideAgents?`AI Hidden`:`AI Visible`,_.setAttribute(`aria-pressed`,e.hideAgents?`false`:`true`),v){let t=e.sharedMode?`Solo /r/`:`Enter /w/`;v.textContent=t,v.disabled=z()===null}if(O&&(O.textContent=e.sharedMode?`Switch to Solo /r/`:`Enter Shared /w/`,O.disabled=z()===null),y){let t=e.nearbyHumans+e.nearbyAgents;y.textContent=t>0?`Roster (${t})`:`Roster`}U(e)},G=Be({...r,ringKey:I,circumferenceM:F,sharedMode:o,readSample:d,onAvatarsChange:e=>{$(()=>r.onAvatarsChange?.(e));let t=e.actors.map(e=>({id:`${e.actorKind}:${e.entityId}`,actorKind:e.actorKind,form:e.mode===`flycycle`||e.mode===`ship`?e.mode:`explorer`,pos:e.pos,yawRad:e.yaw,pitchRad:e.pitch,velS:e.vx,velU:e.vy,velH:e.vz}));te(gt,{ringKey:e.ringKey,hideAgents:e.hideAgents,clear:t.length===0,avatars:t,actors:e.actors}),M&&U(G.status())},onStatusChange:e=>{W(e),$(()=>r.onStatusChange?.(e)),te(ht,e)}}),K=()=>{if(L)return;let e=G.status().visibility;G.setVisibility(e===`public`?`stealth`:`public`)},q=()=>{L||G.setHideAgents(!G.status().hideAgents)},ae=()=>{if(L)return;let e=z();if(e&&Qe(e)){if(r.navigate)$(()=>r.navigate?.(e));else try{c?.location?.assign(e)}catch{}}},oe=()=>!L&&(M=!M,U(G.status()),M),J=()=>{oe()},se=async()=>{if(L)return;let e=B();if(!e)return;let t=!1;try{t=!!(r.copyText?await Promise.resolve(r.copyText(e)):await kt(c,s,e))}catch{t=!1}!L&&k&&(k.textContent=t?`Copied Shared /w/ invite URL to clipboard.`:`Clipboard unavailable — share ${e}`,N!==null&&clearTimeout(N),N=setTimeout(()=>{!L&&k&&(k.textContent=``)},3500))},ce=async()=>{if(L)return;let e=V();if(!e)return;let t=!1;try{t=!!(r.copyText?await Promise.resolve(r.copyText(e)):await kt(c,s,e))}catch{t=!1}!L&&k&&(k.textContent=t?`Copied AI Agent CLI join command to clipboard.`:`Clipboard unavailable — run ${e}`,N!==null&&clearTimeout(N),N=setTimeout(()=>{!L&&k&&(k.textContent=``)},3500))},Y=e=>{if(L||!e||ee.has(e))return;ee.add(e);let t=e.detail;R.applyEvent(e.type,t,u())&&M&&U(G.status())},le=()=>{se()},ue=()=>{ce()};if(s&&typeof s.createElement==`function`&&s.body){Mt(s),A=!0,f=s.createElement(`aside`),f.className=`aw-live-presence`,f.setAttribute(`role`,`region`),f.setAttribute(`aria-label`,`Live presence privacy controls`),f.setAttribute(`data-panel`,`live-presence`),p=s.createElement(`span`),p.className=`aw-live-presence__dot`,p.setAttribute(`aria-hidden`,`true`),m=s.createElement(`span`),m.className=`aw-live-presence__label`,m.setAttribute(`aria-live`,`polite`),h=s.createElement(`span`),h.className=`aw-live-presence__health`,h.setAttribute(`role`,`status`),h.setAttribute(`aria-live`,`polite`),h.setAttribute(`aria-atomic`,`true`),h.setAttribute(`data-role`,`link-health`),g=s.createElement(`button`),g.type=`button`,g.className=`aw-live-presence__btn`,g.setAttribute(`data-role`,`visibility-toggle`),g.addEventListener(`click`,K),_=s.createElement(`button`),_.type=`button`,_.className=`aw-live-presence__btn`,_.setAttribute(`data-role`,`agents-toggle`),_.addEventListener(`click`,q),v=s.createElement(`button`),v.type=`button`,v.className=`aw-live-presence__btn`,v.setAttribute(`data-role`,`mode-toggle`),v.addEventListener(`click`,ae),y=s.createElement(`button`),y.type=`button`,y.className=`aw-live-presence__btn`,y.setAttribute(`data-role`,`roster-toggle`),y.setAttribute(`aria-expanded`,`false`),y.addEventListener(`click`,J),b=s.createElement(`section`),b.className=`aw-live-presence__drawer`,b.setAttribute(`data-role`,`roster-drawer`),b.setAttribute(`aria-label`,`Nearby Human and AI Co-Explorers`),b.hidden=!0;let e=s.createElement(`div`);e.className=`aw-live-presence__drawer-head`;let t=s.createElement(`h3`);t.className=`aw-live-presence__drawer-title`,t.textContent=`Shared World Co-Explorers`,e.appendChild(t),x=s.createElement(`p`),x.className=`aw-live-presence__drawer-meta`,x.setAttribute(`data-role`,`roster-meta`),S=s.createElement(`div`),S.className=`aw-live-presence__activity`,S.setAttribute(`data-role`,`activity-strip`),S.setAttribute(`aria-label`,`Live M3/M4/M5/M6 co-explorer activity`),S.hidden=!0,C=s.createElement(`ul`),C.className=`aw-live-presence__roster`,C.setAttribute(`data-role`,`roster-list`),w=s.createElement(`p`),w.className=`aw-live-presence__empty`;let n=s.createElement(`div`);n.className=`aw-live-presence__drawer-actions`,T=s.createElement(`button`),T.type=`button`,T.className=`aw-live-presence__btn aw-live-presence__btn--primary`,T.setAttribute(`data-role`,`copy-invite`),T.textContent=`Copy /w/ Invite Link`,T.addEventListener(`click`,le),D=s.createElement(`button`),D.type=`button`,D.className=`aw-live-presence__btn`,D.setAttribute(`data-role`,`copy-cli-join`),D.textContent=`Copy AI Agent CLI Join`,D.disabled=V()===null,D.addEventListener(`click`,ue),O=s.createElement(`button`),O.type=`button`,O.className=`aw-live-presence__btn`,O.setAttribute(`data-role`,`drawer-mode-toggle`),O.addEventListener(`click`,ae),n.appendChild(T),n.appendChild(D),n.appendChild(O),k=s.createElement(`p`),k.className=`aw-live-presence__copy-status`,k.setAttribute(`role`,`status`),k.setAttribute(`aria-live`,`polite`),k.setAttribute(`data-role`,`copy-status`),b.appendChild(e),b.appendChild(x),b.appendChild(S),b.appendChild(C),b.appendChild(w),b.appendChild(n),b.appendChild(k),f.appendChild(p),f.appendChild(m),f.appendChild(h),f.appendChild(g),f.appendChild(_),f.appendChild(v),f.appendChild(y),f.appendChild(b),s.body.appendChild(f),W(G.status())}let de=()=>{if(s?.documentElement?.classList?.contains(`aw-clean`)||s?.body?.classList?.contains(`aw-clean`))return!0;try{if(s?.querySelector?.(`.aw-ui.aw-clean`)!=null||s?.querySelector?.(`.aw-clean`)!=null)return!0}catch{}return!1},fe=e=>{if(L||!M)return;let n=e;if(!(n.defaultPrevented||n.repeat||n.isComposing||n.keyCode===229||n.altKey||n.shiftKey||n.ctrlKey||n.metaKey)&&(n.code===`Escape`||n.key===`Escape`)&&!t(s)){try{if(s?.querySelector?.(`dialog[open], [aria-modal="true"]:not([hidden])`)!=null)return}catch{}n.preventDefault?.(),n.stopPropagation?.(),M=!1,U(G.status()),de()||y?.focus?.()}},pe=e=>{L||At(e,s)&&(e.preventDefault?.(),j=!j,j||(M=!1),W(G.status()))},me=new WeakSet,he=e=>!e||typeof e!=`object`?!1:me.has(e)?!0:(me.add(e),!1),ge=e=>{L||he(e)||s?.visibilityState===`visible`&&G.handleWakeup()},X=e=>{L||he(e)||G.handleWakeup()},_e=e=>{L||he(e)||G.handleOffline()};$(()=>c?.addEventListener?.(`keydown`,fe,!0)),$(()=>c?.addEventListener?.(`keydown`,pe)),$(()=>c?.addEventListener?.(`online`,X,{passive:!0})),$(()=>c?.addEventListener?.(`offline`,_e,{passive:!0})),$(()=>s?.addEventListener?.(`visibilitychange`,ge,{passive:!0}));for(let e of E)$(()=>s?.addEventListener?.(e,Y,{passive:!0})),$(()=>c?.addEventListener?.(e,Y,{passive:!0}));let ve=null;if(typeof e?.onRingChange==`function`)try{ve=e.onRingChange(e=>{L||(P=e?.spec,I=xt(e?.spec),F=e?.spec?.circumferenceM??0,R.reset(),G.setRing(I,F),W(G.status()))})}catch{ve=null}let ye=null;return!r.manualTickOnly&&o&&(G.tick(),ye=setInterval(()=>{L||s?.visibilityState===`hidden`||G.tick()},yt)),{client:G,status:()=>G.status(),setVisibility:e=>G.setVisibility(e),setHideAgents:e=>G.setHideAgents(e),isRosterOpen:()=>M,toggleRoster:oe,getModeToggleUrl:z,getInviteUrl:B,getAgentCliJoinCommand:V,getActivity:re,getStripClassification:H,getRoster:ie,handleWakeup:()=>G.handleWakeup(),tickNow:()=>G.tick(),stop(){if(!L){if(L=!0,R.reset(),ye!==null&&(clearInterval(ye),ye=null),N!==null&&(clearTimeout(N),N=null),ve){try{ve()}catch{}ve=null}$(()=>c?.removeEventListener?.(`keydown`,fe,!0)),$(()=>c?.removeEventListener?.(`keydown`,pe)),$(()=>c?.removeEventListener?.(`online`,X)),$(()=>c?.removeEventListener?.(`offline`,_e)),$(()=>s?.removeEventListener?.(`visibilitychange`,ge));for(let e of E)$(()=>s?.removeEventListener?.(e,Y)),$(()=>c?.removeEventListener?.(e,Y));$(()=>g?.removeEventListener(`click`,K)),$(()=>_?.removeEventListener(`click`,q)),$(()=>v?.removeEventListener(`click`,ae)),$(()=>O?.removeEventListener(`click`,ae)),$(()=>y?.removeEventListener(`click`,J)),$(()=>T?.removeEventListener(`click`,le)),$(()=>D?.removeEventListener(`click`,ue)),$(()=>f?.remove?.()),A&&s&&(A=!1,$(()=>Nt(s))),f=null,p=null,m=null,h=null,g=null,_=null,v=null,y=null,b=null,x=null,S=null,C=null,w=null,T=null,D=null,O=null,k=null,G.stop()}}}}export{y as BUILDING_ENCLOSURE_EVENT,E as COEXPLORER_ACTIVITY_EVENTS,w as CRAFT_FLIGHT_ENVELOPE_EVENT,C as DIG_SALVAGE_YIELD_EVENT,gt as EXPLORER_AVATARS_EVENT,b as FAUNA_CALL_EVENT,bt as LIVE_PRESENCE_CSS,ht as LIVE_PRESENCE_EVENT,_t as LIVE_PRESENCE_HOTKEY_CODE,vt as LIVE_PRESENCE_STYLE_ID,T as SYSTEM_SPACE_RENDER_EVENT,x as TRANSIT_RELAY_REPAIRED_EVENT,S as TRANSIT_RIDE_EVENT,Pt as attachLivePresence,rt as buildAgentCliJoinCommand,et as buildSharedWorldInviteUrl,$e as buildWorldModeToggleUrl,He as classifyPresenceOneillStrip,lt as formatCoExplorerRoster,mt as formatLivePresenceHealth,Qe as isSafeRelativeWorldUrl,tt as isStrictCliRingKey,Ve as resolvePresenceOptionBPairCount,nt as resolveStrictCliRingKey,At as shouldToggleLivePresencePill};