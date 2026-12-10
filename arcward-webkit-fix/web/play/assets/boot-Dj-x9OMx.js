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
import{Gn as e,H as t,Kn as n,W as r,rt as i}from"./frame-yield-Ci6ZZjFz.js";var a=`arcward:habitat-telemetry`,o=`arcward:weather`,s=2048,c=9.80665,l=.38;function u(e,t,n=96){if(typeof e!=`string`)return t;let r=``;for(let t=0;t<e.length&&r.length<n;t++){let n=e.charCodeAt(t);n<32||n===127||n>=128&&n<=159||(r+=e[t])}let i=r.trim();return i.length>0?i:t}function d(e,t,n){if(!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(n)||n<=0)return 0;let r=e%n,i=t%n,a=r*i;if(Number.isFinite(a)){let e=a%n;return e===0?0:e}let o=r<0?-1:1;r=Math.abs(r);let s=Math.floor(r),c=(r-s)*i%n,l=i;for(;s>0;)s%2==1&&(c=(c+l)%n),l=(l+l)%n,s=Math.floor(s/2);return c===0?0:o*c}function f(e,t){if(!e||typeof e!=`object`||Array.isArray(e)||!Number.isFinite(t)||t<=0)return 0;let r=Number.isFinite(e.ts0)?e.ts0:0,i=Number.isFinite(e.s)?e.s:0,a=r*64+i;if(Number.isFinite(a)){let e=n(a,t);return e===0?0:e}let o=n(64,t),s=d(r%t,o,t),c=i%t,l=n(s+c,t);return!Number.isFinite(l)||l===0?0:l}function p(e){return!Number.isFinite(e)||e<=0?0:Math.min(e,1)}function m(e){return!(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)}var h={"ring-v1":`Ring Continents`,"archipelago-v1":`Archipelago`,"canyon-rift-v1":`Canyon Rift`,"alpine-fjord-v1":`Alpine Fjord`,"terraced-garden-v1":`Terraced Garden`,"volcanic-caldera-v1":`Volcanic Caldera`,"coral-atoll-v1":`Coral Atoll`,"desert-dunes-v1":`Desert Dunes`,"glacial-icecap-v1":`Glacial Icecap`,"karst-towers-v1":`Karst Towers`,"braided-delta-v1":`Braided Delta`,"mesa-buttes-v1":`Mesa Buttes`,"basalt-columns-v1":`Basalt Columns`,"salt-flats-v1":`Salar Salt Flats`,"cloud-forest-v1":`Tepui Cloud Forest`,"fist-of-god-v1":`Fist of God`,"oneill-habitat-v1":`O'Neill Habitat`,"oneill-banded-v1":`O'Neill Banded 3+3`,"badlands-hoodoos-v1":`Badlands Hoodoos`,"bioluminescent-fjords-v1":`Bioluminescent Fjords`,"glacial-lagoons-v1":`Glacial Lagoons`,"limestone-cenotes-v1":`Limestone Cenotes`,"mangrove-deltas-v1":`Mangrove Deltas`,"obsidian-steppes-v1":`Obsidian Steppes`,"redwood-calderas-v1":`Redwood Calderas`,"sea-stacks-v1":`Sea Stacks`,"oneill-valley-v1":`O'Neill Valley`,"rama-sea-v1":`Rama Sea`};function g(e){let t=(e&&typeof e==`object`&&!Array.isArray(e)?e:void 0)?.generator;if(typeof t==`string`){let e=t.trim();if(e.length>0)return e}return`ring-v1`}function _(e){let t=(e??``).trim().toLowerCase();return t?Object.hasOwn(h,t)?h[t]:t.replace(/-v\d+$/,``).split(/[-_\s]+/).filter(Boolean).map(e=>`${e.slice(0,1).toUpperCase()}${e.slice(1)}`).join(` `):`Ring Continents`}function v(e){let t=(e&&typeof e==`object`&&!Array.isArray(e)?e:void 0)?.atmosphere?.density,n=typeof t==`number`&&Number.isFinite(t)?Math.max(0,Math.round(t*100)/100):1;return n<=.02?{density:n,state:`Airless Vacuum`}:n<.45?{density:n,state:`Thin`}:{density:n,state:`Breathable`}}function y(e){if(!e||typeof e!=`object`||Array.isArray(e)||e.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<=1)return 0;let e=Math.floor(t);return e%2==0?Math.min(12,e/2):Math.min(12,e)}return g(e).toLowerCase()===`oneill-banded-v1`?3:0}function b(e){if(m(e)){let t=y(e);return t>0?`O'Neill Option B (${t}L+${t}W)`:`O'Neill Option A (Solid)`}return`Open Ring (${u(e?.ringClass,`orbital`,48)})`}function x(e,t){let r=y(e);if(r<=0||!e||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0)return{kind:`continuous`,index:0,total:0,label:`Continuous Land`};let i=n(Number.isFinite(t)?t:0,e.circumferenceM)/e.circumferenceM*r,a=Math.min(r-1,Math.max(0,Math.floor(i))),o=i-Math.floor(i),s=a+1;return o<.5?{kind:`land`,index:s,total:r,label:`Land Strip ${s}/${r}`}:{kind:`window`,index:s,total:r,label:`Window Strip ${s}/${r}`}}function S(e,t){let r=y(e);if(r<=0||!e||!Number.isFinite(e.circumferenceM)||e.circumferenceM<=0)return null;let i=r*2,a=e.circumferenceM/i,o=n(Number.isFinite(t)?t:0,e.circumferenceM),s=n(o,a),c=Math.min(s,a-s);return Math.max(0,Math.round(c))}function C(e,t,n=0){let r=e&&typeof e.gravityG==`number`&&Number.isFinite(e.gravityG)&&e.gravityG>=0?e.gravityG:1;if(!m(e)||!e)return{effectiveGravityG:r,zeroGFactor:0};let i=Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:3200,a=p(1-(Number.isFinite(t)?Math.max(0,t):0)/i),o=p(1-a),s=typeof e.spinMps==`number`&&Number.isFinite(e.spinMps)&&e.spinMps>0?e.spinMps:Math.sqrt(Math.max(1e-6,r*c*i)),l=Math.max(0,1+(Number.isFinite(n)?n:0)/s),u=r*a*l*l;return{effectiveGravityG:Math.round(u*1e3)/1e3,zeroGFactor:Math.round(o*1e3)/1e3}}function w(e,t=0){let n=Number.isFinite(t)?t:0;if(n===0||!e)return 0;let r=typeof e.radiusM==`number`&&Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:m(e)?3200:3e9,i=typeof e.gravityG==`number`&&Number.isFinite(e.gravityG)&&e.gravityG>=0?e.gravityG:1,a=2*((typeof e.spinMps==`number`&&Number.isFinite(e.spinMps)&&e.spinMps>0?e.spinMps:Math.sqrt(Math.max(1e-6,i*c*r)))/r)*n/c,o=Math.round(a*1e3)/1e3;return o===0?0:o}function T(e){let t=p(e);return t>=.96?`zero-g`:t>=.75?`micro-g`:t>=.25?`low-g`:`surface`}function E(e){let t=n(typeof e==`number`&&Number.isFinite(e)?e:l,1),r=Math.floor(t*1440)%1440,i=String(Math.floor(r/60)).padStart(2,`0`),a=String(r%60).padStart(2,`0`),o;return o=t>=.21&&t<.3?`Dawn`:t>=.3&&t<.72?`Day`:t>=.72&&t<.82?`Twilight`:`Night`,{dayFraction:Math.round(t*1e4)/1e4,localTimeLabel:`${i}:${a} LT`,phase:o}}function D(e){let t=e.trim().toLowerCase();return t?`${t.slice(0,1).toUpperCase()}${t.slice(1)}`:`Calm`}function ee(e){if(!e||typeof e!=`object`||Array.isArray(e))return null;let t=e,n=Object.hasOwn(t,`windSpeedMps`)?t.windSpeedMps:void 0,r=Object.hasOwn(t,`precipRate`)?t.precipRate:void 0,i=Object.hasOwn(t,`precipKind`)?t.precipKind:void 0,a=Object.hasOwn(t,`severity`)?t.severity:void 0,o=Object.hasOwn(t,`stormCellDistM`)?t.stormCellDistM:void 0;if(typeof n!=`number`&&typeof r!=`number`&&typeof i!=`string`&&typeof a!=`string`&&typeof o!=`number`)return null;let s=typeof n==`number`&&Number.isFinite(n)&&n>=0?Math.round(n*10)/10:0,c=typeof r==`number`&&Number.isFinite(r)&&r>=0?Math.round(r*100)/100:0,l=u(i,`none`,32).toLowerCase(),d=u(a,`calm`,32).toLowerCase();d===`calm`&&typeof o==`number`&&Number.isFinite(o)&&(o<=12e3||s>=18||c>=.6?d=`storm`:(o<=28e3||s>=11||c>=.25)&&(d=`advisory`));let f=l!==`none`&&c>.02?D(l):d===`calm`?`Clear`:D(d),p=d!==`calm`&&f.toLowerCase()!==d?` · ${D(d)}`:``,m=`${f} · ${s.toFixed(1)} m/s${p}`;return{windSpeedMps:s,precipKind:l,precipRate:c,stormSeverity:d,summaryLabel:m}}function O(e,t){if(!e||typeof e!=`object`||!Number.isFinite(t)||t<=0)return{rs:0,ru:0};let r=f(e,t),i=Math.max(1,Math.round(t/s)),a=n(Math.floor(r/s),i),o=Math.floor((Number.isFinite(e.u)?e.u:0)/s);return{rs:a===0?0:a,ru:o===0?0:o}}function k(e,t,n,r,i){let a=m(e),o=Number.isFinite(t.h)?t.h:0,s=typeof r==`number`&&Number.isFinite(r)?Math.max(0,o-r):Math.max(0,o),c=Number.isFinite(n.vs)?n.vs:0,l=Number.isFinite(n.vu)?n.vu:0,d=Number.isFinite(n.vh)?n.vh:0,p=Math.round(Math.hypot(c,l,d)*10)/10,h=e&&Number.isFinite(e.widthM)&&e.widthM>0?e.widthM*.5:0,y=Number.isFinite(t.u)?t.u:0,D=Math.max(0,Math.round(h-Math.abs(y))),{effectiveGravityG:ee,zeroGFactor:k}=C(e,o,c),A=w(e,c),te=T(k),j=e&&Number.isFinite(e.circumferenceM)&&e.circumferenceM>0?e.circumferenceM:262144,M=e&&typeof e.radiusM==`number`&&Number.isFinite(e.radiusM)&&e.radiusM>0?e.radiusM:a?3200:3e9,N=f(t,j),P=u(g(e),`ring-v1`,64),ne=_(P),F=e&&typeof e.gravityG==`number`&&Number.isFinite(e.gravityG)&&e.gravityG>=0?Math.round(e.gravityG*1e3)/1e3:1,{density:I,state:re}=v(e),L=x(e,N),R=S(e,N),z=O(t,j),B=E(i?.dayFraction),V=i?.weather??null;return{isCylinder:a,ringName:u(e?.name,`ring`),generatorId:P,generatorLabel:ne,habitatModeLabel:b(e),radiusM:M,circumferenceM:j,absSM:Math.round(N*10)/10,uM:Math.round(y*10)/10,altitudeM:Math.round(o*10)/10,aglM:Math.round(s*10)/10,speedMps:p,spinwardSpeedMps:Math.round(c*10)/10,boundaryDistM:D,surfaceGravityG:F,effectiveGravityG:ee,coriolisG:A,zeroGFactor:k,microgravityZone:te,atmosphereDensity:I,atmosphereState:re,stripBadge:L,stripSeamProximityM:R,region:z,solarClock:B,weather:V}}function A(e){return!Number.isFinite(e)||e<0?`0 m`:e>=1e9?`${(e/1e9).toFixed(2)} Gm`:e>=1e4?`${(e/1e3).toFixed(1)} km`:e>=1e3?`${(e/1e3).toFixed(2)} km`:`${Math.round(e)} m`}function te(e){let t=e.coriolisG>0?`+`:``,n=e.isCylinder?`s = ${Math.round(e.absSM)} m, u = ${Math.round(e.uM)} m, h = ${e.altitudeM.toFixed(1)} m (${e.stripBadge.label}, End-Cap ${A(e.boundaryDistM)})`:`s = ${Math.round(e.absSM)} m, u = ${Math.round(e.uM)} m, AGL = ${e.aglM.toFixed(1)} m (Region (${e.region.rs}, ${e.region.ru}), Rim ${A(e.boundaryDistM)})`,r=e.weather?e.weather.summaryLabel:`Standby (enable ?flags=weather)`;return[`### Arcward Habitat Astrophysics — ${e.ringName}`,`- **Habitat:** ${e.habitatModeLabel} · **Generator:** \`${e.generatorId}\` (${e.generatorLabel})`,`- **Geometry:** R = ${A(e.radiusM)} · C = ${A(e.circumferenceM)}`,`- **Gravity & Coriolis:** g₀ = ${e.surfaceGravityG.toFixed(2)} g · g(h) = ${e.effectiveGravityG.toFixed(2)} g (${e.microgravityZone}) · Coriolis Δg = ${t}${e.coriolisG.toFixed(3)} g`,`- **Atmosphere:** ${e.atmosphereState} (${e.atmosphereDensity.toFixed(2)} atm)`,...e.stripSeamProximityM===null?[]:[`- **Option B Seam Proximity:** ${A(e.stripSeamProximityM)} to nearest Land/Window seam`],`- **Coordinates:** ${n}`,`- **Solar Clock:** ${e.solarClock.localTimeLabel} (${e.solarClock.phase}) · **Weather:** ${r}`].join(`
`)}function j(e){let t=e.coriolisG>0?`+`:``,n=e.stripSeamProximityM===null?e.isCylinder?`Cylinder Strip: ${e.stripBadge.label}`:`Region: (${e.region.rs}, ${e.region.ru}) · Rim ${A(e.boundaryDistM)}`:`Option B Strip: ${e.stripBadge.label} (${A(e.stripSeamProximityM)} to nearest seam)`,r=e.weather?e.weather.summaryLabel:`Standby`;return[`Arcward Telemetry Snapshot — ${e.ringName}`,`World: ${e.generatorLabel} (${e.generatorId}) · ${e.habitatModeLabel}`,`Physics: g0=${e.surfaceGravityG.toFixed(2)}g -> g(h)=${e.effectiveGravityG.toFixed(2)}g (${e.microgravityZone}, Δg=${t}${e.coriolisG.toFixed(3)}g) · Atmosphere: ${e.atmosphereState} (${e.atmosphereDensity.toFixed(2)} atm)`,`Pose: s=${Math.round(e.absSM)} m, u=${Math.round(e.uM)} m, h=${e.altitudeM.toFixed(1)} m (AGL ${e.aglM.toFixed(1)} m) · Speed ${e.speedMps.toFixed(1)} m/s`,n,`Solar: ${e.solarClock.localTimeLabel} (${e.solarClock.phase}) · Weather: ${r}`].join(`
`)}function M(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`INPUT`||n===`TEXTAREA`||n===`SELECT`)return!0;if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`role`);if(typeof e==`string`){let t=e.trim().toLowerCase();if(t===`textbox`||t===`searchbox`||t===`combobox`)return!0}let n=t.getAttribute(`contenteditable`);if(typeof n==`string`&&n.trim().toLowerCase()!==`false`)return!0}catch{return!1}return!1}function N(e,t){if(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`KeyY`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||M(e.target))return!1;if(typeof e.composedPath==`function`)try{let t=e.composedPath();for(let e=0;e<t.length;e++)if(M(t[e]))return!1}catch{}if(t){try{if(t.documentElement?.classList?.contains(`aw-clean`)||t.body?.classList?.contains(`aw-clean`))return!1}catch{}if(typeof t.querySelector==`function`)try{if(t.querySelector(`.aw-ui.aw-clean`)!==null||t.querySelector(`.aw-clean`)!==null||t.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null)return!1}catch{return!1}}return!0}var P=`data-aw-habitat-telemetry-style`,ne=250,F=`
.aw-ht-root {
  position: fixed;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 14;
  box-sizing: border-box;
  max-width: calc(100dvw - 16px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: #f1f5f9;
  pointer-events: auto;
}
body:has(.aw-oneill-pill:not([hidden])) .aw-ht-root,
body:has(.aw-first-light:not([hidden])) .aw-ht-root,
body:has(.aw-live-presence:not([hidden])) .aw-ht-root,
body:has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root {
  top: 108px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])) .aw-ht-root,
body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden])) .aw-ht-root,
body:has(.aw-oneill-pill:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root,
body:has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden])) .aw-ht-root,
body:has(.aw-first-light:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root,
body:has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root {
  top: 152px;
}
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden])) .aw-ht-root,
body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root,
body:has(.aw-oneill-pill:not([hidden])):has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root,
body:has(.aw-first-light:not([hidden])):has(.aw-live-presence:not([hidden])):has(.aw-mcpc-trigger:not([hidden])) .aw-ht-root {
  top: 196px;
}
html.aw-clean .aw-ht-root,
body.aw-clean .aw-ht-root,
.aw-clean .aw-ht-root,
body:has(.aw-ui.aw-clean) .aw-ht-root {
  display: none;
}
.aw-ht-pill {
  appearance: none;
  box-sizing: border-box;
  max-width: 100%;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: rgba(12, 18, 26, 0.9);
  color: #f8fafc;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  min-height: 30px;
  white-space: nowrap;
}
.aw-ht-pill:hover {
  background: rgba(20, 30, 44, 0.96);
  border-color: rgba(186, 230, 253, 0.7);
}
.aw-ht-pill:focus-visible,
.aw-ht-close:focus-visible,
.aw-ht-copy:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-ht-strip {
  box-sizing: border-box;
  width: min(392px, calc(100dvw - 28px));
  max-width: calc(100dvw - 16px);
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.42);
  background: rgba(12, 18, 26, 0.94);
  color: #f1f5f9;
  padding: 10px 12px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.48);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-ht-strip[hidden] {
  display: none;
}
.aw-ht-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-ht-title {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
}
.aw-ht-close {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 6px;
  background: #1e293b;
  color: #f8fafc;
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.aw-ht-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.aw-ht-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid rgba(148, 163, 184, 0.42);
  background: #172033;
  color: #e2e8f0;
  max-width: 100%;
}
.aw-ht-badge[hidden] {
  display: none;
}
.aw-ht-badge--land {
  background: #133126;
  border-color: rgba(74, 222, 128, 0.55);
  color: #dcfce7;
}
.aw-ht-badge--window {
  background: #0f2942;
  border-color: rgba(56, 189, 248, 0.6);
  color: #e0f2fe;
}
.aw-ht-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 10px;
}
.aw-ht-env-row,
.aw-ht-profile-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 10px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
}
.aw-ht-seam-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 8px;
  background: #132235;
  border: 1px solid rgba(125, 211, 252, 0.3);
}
.aw-ht-seam-row[hidden] {
  display: none;
}
.aw-ht-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.aw-ht-label {
  font-size: 11px;
  color: #cbd5e1;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.aw-ht-val {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.aw-ht-meter-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.aw-ht-meter-track {
  width: 100%;
  height: 7px;
  border-radius: 999px;
  background: rgba(51, 65, 85, 0.9);
  overflow: hidden;
}
.aw-ht-meter-fill {
  height: 100%;
  background: #38bdf8;
  width: 0%;
}
.aw-ht-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
}
.aw-ht-copy-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.aw-ht-copy {
  appearance: none;
  border: 1px solid rgba(125, 211, 252, 0.55);
  border-radius: 7px;
  background: #0369a1;
  color: #f8fafc;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.aw-ht-copy:hover {
  background: #0284c7;
}
.aw-ht-copy--secondary {
  background: #182638;
  border-color: rgba(148, 163, 184, 0.5);
  color: #f8fafc;
}
.aw-ht-copy--secondary:hover {
  background: #233852;
}
.aw-ht-status {
  font-size: 11px;
  color: #bae6fd;
  min-height: 15px;
  overflow-wrap: anywhere;
  text-align: right;
  flex: 1 1 auto;
}
@media (max-width: 600px) {
  .aw-ht-root {
    max-width: calc(100dvw - 16px);
  }
  .aw-ht-pill {
    max-width: calc(100dvw - 16px);
    white-space: normal;
    text-align: center;
    line-height: 1.25;
    min-height: 36px;
    padding: 6px 10px;
  }
  .aw-ht-strip {
    width: calc(100dvw - 20px);
    max-width: calc(100dvw - 20px);
    max-height: calc(100dvh - 132px);
    overflow-y: auto;
    padding: 10px;
  }
  .aw-ht-close,
  .aw-ht-copy {
    min-height: 36px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw-ht-pill,
  .aw-ht-meter-fill,
  .aw-ht-copy {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-ht-strip,
  .aw-ht-badge,
  .aw-ht-badge--land,
  .aw-ht-badge--window,
  .aw-ht-seam-row,
  .aw-ht-meter-track {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-ht-pill,
  .aw-ht-pill:hover,
  .aw-ht-close,
  .aw-ht-copy,
  .aw-ht-copy:hover,
  .aw-ht-copy--secondary,
  .aw-ht-copy--secondary:hover {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-ht-pill:focus-visible,
  .aw-ht-close:focus-visible,
  .aw-ht-copy:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  .aw-ht-meter-fill {
    forced-color-adjust: auto;
    background: Highlight;
  }
}
`,I=new WeakMap;function re(e){let t=I.get(e);if(t)return t.refs+=1,()=>L(e);let n=e.createElement(`style`);return n.setAttribute(P,`1`),n.textContent=F,(e.head??e.documentElement)?.appendChild(n),I.set(e,{node:n,refs:1}),()=>L(e)}function L(e){let t=I.get(e);if(t&&(--t.refs,t.refs<=0)){I.delete(e);try{t.node.remove()}catch{}}}function R(e){if(typeof e==`function`)try{e()}catch{}}function z(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{let r=typeof CustomEvent==`function`?CustomEvent:null;e.dispatchEvent(r?new r(t,{detail:n}):{type:t,detail:n})}catch{}}async function B(e,t,n){try{let n=t?.navigator?.clipboard;if(n&&typeof n.writeText==`function`)return await n.writeText(e),!0}catch{}if(!n||typeof n.createElement!=`function`)return!1;try{let t=n.createElement(`textarea`);t.value=e,t.setAttribute(`readonly`,`true`),t.style.position=`fixed`,t.style.left=`-9999px`,(n.body??n.documentElement)?.appendChild(t),t.select();let r=typeof n.execCommand==`function`&&n.execCommand(`copy`);return t.remove(),!!r}catch{return!1}}function V(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains(`aw-clean`)||e.body?.classList?.contains(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!==null||e.querySelector(`.aw-clean`)!==null)return!0}catch{}return!1}function ie(e,n){if(e?.code!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey)return!1;try{let i=typeof e.composedPath==`function`?e.composedPath()[0]??e.target:e.target;if(r(i)||n&&r(n.activeElement)||n&&t(n)||n&&typeof n.querySelector==`function`&&n.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!==null||V(n))return!1}catch{}return!0}function H(t,r={}){let s=r&&typeof r==`object`?r:{},c=s.doc===void 0?typeof document<`u`?document:null:s.doc,l=s.win===void 0?typeof window<`u`?window:null:s.win,u=typeof s.nowMs==`function`?s.nowMs:()=>typeof performance<`u`?performance.now():Date.now(),d=typeof s.sampleMs==`number`&&Number.isFinite(s.sampleMs)&&s.sampleMs>=0?Math.floor(s.sampleMs):ne,p=()=>{try{let e=t?.readLiveView?.()?.pos;if(e&&typeof e==`object`)return{ts0:Number.isFinite(e.ts0)?e.ts0:0,s:Number.isFinite(e.s)?e.s:0,u:Number.isFinite(e.u)?e.u:0,h:Number.isFinite(e.h)?e.h:0}}catch{}return{ts0:0,s:0,u:0,h:0}},m=(t,n,r)=>{if(!Number.isFinite(r)||r<=0)return n.s-t.s;try{let i=e(t,n,r);if(Number.isFinite(i))return i}catch{}let i=f(t,r),a=f(n,r)-i,o=r*.5;return a>o?a-=r:a<-o&&(a+=r),Number.isFinite(a)?a:0},h=!1,g=!1,_=null,v=NaN,y={vs:0,vu:0,vh:0},b=null,x,S=null,C=null,w=null,T=null,E=null,D=null,O=[],M=[],P=null,F=null,I=null,L=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,Y=null,ae=e=>{if(typeof s.readDayFraction==`function`)try{let e=s.readDayFraction();if(typeof e==`number`&&Number.isFinite(e))return e}catch{}if(t?.spec)try{let r=t.readCurrentView?.()?.timeS;if(typeof r==`number`&&Number.isFinite(r))return n(i(t.spec,e,r),1)}catch{}},X=k(t?.spec,p(),{vs:0,vu:0,vh:0}),oe=e=>{if(!(h||!C||!T||O.length<4||M.length<4)){if(C.setAttribute(`aria-expanded`,String(g)),E&&(E.textContent=`${e.generatorId} · ${e.habitatModeLabel}`),D&&(e.isCylinder&&e.stripBadge.kind!==`continuous`?(D.hidden=!1,D.textContent=e.stripBadge.label,D.className=e.stripBadge.kind===`land`?`aw-ht-badge aw-ht-badge--land`:`aw-ht-badge aw-ht-badge--window`):D.hidden=!0),P&&(P.textContent=`${e.solarClock.localTimeLabel} · ${e.solarClock.phase}`),F&&(F.textContent=e.weather?e.weather.summaryLabel:`Standby (?flags=weather)`),I&&(I.textContent=`${e.generatorLabel} · ${e.surfaceGravityG.toFixed(2)}g₀ → ${e.effectiveGravityG.toFixed(2)}g`),L&&(L.textContent=`${e.atmosphereState} (${e.atmosphereDensity.toFixed(2)} atm)`),H&&U&&(e.stripSeamProximityM===null?H.hidden=!0:(H.hidden=!1,U.textContent=`${A(e.stripSeamProximityM)} to Land/Window seam`)),e.isCylinder){let t=e.stripBadge.kind===`continuous`?`Cont.`:e.stripBadge.kind===`land`?`Land ${e.stripBadge.index}/${e.stripBadge.total}`:`Win ${e.stripBadge.index}/${e.stripBadge.total}`;if(C.textContent=`${e.effectiveGravityG.toFixed(2)}g · ${e.microgravityZone} · Cap ${A(e.boundaryDistM)} · ${t} (Alt+Shift+Y)`,T.textContent=`O'Neill Habitat Telemetry · ${e.ringName}`,O[0].textContent=`Effective Gravity`,M[0].textContent=`${e.effectiveGravityG.toFixed(2)} g`,O[1].textContent=`Microgravity Zone`,M[1].textContent=e.microgravityZone,O[2].textContent=`End-Cap Distance`,M[2].textContent=A(e.boundaryDistM),O[3].textContent=`Cylinder Strip`,M[3].textContent=e.stripBadge.label,W&&G&&K&&q){W.hidden=!1;let t=Math.round(e.zeroGFactor*100);G.textContent=`Axis Microgravity · ${t}% (Alt ${A(e.altitudeM)})`,K.setAttribute(`aria-valuenow`,String(t)),q.style.width=`${t}%`}}else C.textContent=`AGL ${A(e.aglM)} · ${e.speedMps.toFixed(1)} m/s · R(${e.region.rs}, ${e.region.ru}) · Rim ${A(e.boundaryDistM)} (Alt+Shift+Y)`,T.textContent=`Ringworld Telemetry · ${e.ringName}`,O[0].textContent=`AGL Altitude`,M[0].textContent=A(e.aglM),O[1].textContent=`Ground / Air Speed`,M[1].textContent=`${e.speedMps.toFixed(1)} m/s`,O[2].textContent=`Level-5 Region`,M[2].textContent=`(${e.region.rs}, ${e.region.ru})`,O[3].textContent=`Rim-Wall Distance`,M[3].textContent=A(e.boundaryDistM),W&&(W.hidden=!0)}},Z=()=>{if(h)return X;let e=p(),n=u();if(!_||!Number.isFinite(v))_={ts0:e.ts0,s:e.s,u:e.u,h:e.h},v=n,y={vs:0,vu:0,vh:0};else{let r=(n-v)/1e3;if(r>=.01&&r<=5){let i=t?.spec?.circumferenceM??262144;y={vs:m(_,e,i)/r,vu:(e.u-_.u)/r,vh:(e.h-_.h)/r},_={ts0:e.ts0,s:e.s,u:e.u,h:e.h},v=n}else(r>5||r<0)&&(y={vs:0,vu:0,vh:0},_={ts0:e.ts0,s:e.s,u:e.u,h:e.h},v=n)}let r;if(typeof s.readGroundH==`function`)try{r=s.readGroundH(e)}catch{r=void 0}let i=ae(e);return X=k(t?.spec,e,y,r,{dayFraction:i,weather:b}),oe(X),z(c,a,{expanded:g,snapshot:X}),X},Q=e=>{h||(g=!!e,w&&(w.hidden=!g),C&&C.setAttribute(`aria-expanded`,String(g)),z(c,a,{expanded:g,snapshot:X}))},se=()=>(Q(!g),g),ce=()=>te(X),le=()=>j(X),ue=async()=>{if(h)return;let e=ce(),t=!1;try{t=typeof s.copyText==`function`?!!await Promise.resolve(s.copyText(e)):await B(e,l,c)}catch{t=!1}!h&&J&&(J.textContent=t?`Copied physics card for ${X.ringName}.`:`Clipboard unavailable — select and copy manually.`)},de=async()=>{if(h)return!1;let e=le(),t=!1;try{t=typeof s.copyText==`function`?!!await Promise.resolve(s.copyText(e)):await B(e,l,c)}catch{t=!1}return!h&&J&&(J.textContent=t?`Copied telemetry snapshot for ${X.ringName}.`:`Clipboard unavailable — select and copy manually.`),t},fe=e=>{let t=e;if(t.isComposing||t.keyCode===229||t.defaultPrevented)return;if(t.code===`Escape`){g&&(Q(!1),C?.focus?.());return}let n=t.code===`KeyH`&&!t.altKey&&!t.ctrlKey&&!t.metaKey&&!t.shiftKey,r=t.code===`KeyY`&&!!t.altKey&&!!t.shiftKey&&!t.ctrlKey&&!t.metaKey;n||r||t.stopPropagation?.()},$=e=>{if(h)return;let t=ee(e.detail);t&&(b=t,X={...X,weather:t},oe(X),z(c,a,{expanded:g,snapshot:X}))};if(s.mountHud!==!1&&c!==null&&typeof c.createElement==`function`&&c){Y=re(c),S=c.createElement(`div`),S.className=`aw-ht-root`,S.setAttribute(`data-panel`,`habitat-telemetry`),C=c.createElement(`button`),C.type=`button`,C.className=`aw-ht-pill`,C.setAttribute(`aria-controls`,`aw-habitat-telemetry-strip`),C.setAttribute(`aria-expanded`,`false`),C.addEventListener(`click`,()=>{se()}),w=c.createElement(`div`),w.className=`aw-ht-strip`,w.id=`aw-habitat-telemetry-strip`,w.hidden=!0,w.setAttribute(`role`,`region`),w.setAttribute(`aria-label`,`Habitat and Flight Telemetry`);let e=c.createElement(`div`);e.className=`aw-ht-head`,T=c.createElement(`h2`),T.className=`aw-ht-title`;let t=c.createElement(`button`);t.type=`button`,t.className=`aw-ht-close`,t.textContent=`Hide`,t.setAttribute(`aria-label`,`Hide telemetry details`),t.addEventListener(`click`,()=>{Q(!1),C?.focus?.()}),e.appendChild(T),e.appendChild(t);let n=c.createElement(`div`);n.className=`aw-ht-badges`,E=c.createElement(`span`),E.className=`aw-ht-badge`,E.setAttribute(`data-ht-badge`,`generator`),D=c.createElement(`span`),D.className=`aw-ht-badge`,D.setAttribute(`data-ht-badge`,`strip`),D.hidden=!0,n.appendChild(E),n.appendChild(D);let r=c.createElement(`div`);r.className=`aw-ht-grid`,O=[],M=[];for(let e=0;e<4;e++){let e=c.createElement(`div`);e.className=`aw-ht-cell`;let t=c.createElement(`span`);t.className=`aw-ht-label`;let n=c.createElement(`span`);n.className=`aw-ht-val`,e.appendChild(t),e.appendChild(n),r.appendChild(e),O.push(t),M.push(n)}let i=c.createElement(`div`);i.className=`aw-ht-env-row`;let a=c.createElement(`div`);a.className=`aw-ht-cell`;let o=c.createElement(`span`);o.className=`aw-ht-label`,o.textContent=`Local Solar Clock`,P=c.createElement(`span`),P.className=`aw-ht-val`,P.setAttribute(`data-ht-val`,`solar`),a.appendChild(o),a.appendChild(P);let s=c.createElement(`div`);s.className=`aw-ht-cell`;let l=c.createElement(`span`);l.className=`aw-ht-label`,l.textContent=`Live Weather`,F=c.createElement(`span`),F.className=`aw-ht-val`,F.setAttribute(`data-ht-val`,`weather`),s.appendChild(l),s.appendChild(F),i.appendChild(a),i.appendChild(s);let u=c.createElement(`div`);u.className=`aw-ht-profile-row`,u.setAttribute(`data-ht-row`,`profile`);let d=c.createElement(`div`);d.className=`aw-ht-cell`;let f=c.createElement(`span`);f.className=`aw-ht-label`,f.textContent=`Generator & g₀ → g(h)`,I=c.createElement(`span`),I.className=`aw-ht-val`,I.setAttribute(`data-ht-val`,`generator-profile`),d.appendChild(f),d.appendChild(I);let p=c.createElement(`div`);p.className=`aw-ht-cell`;let m=c.createElement(`span`);m.className=`aw-ht-label`,m.textContent=`Atmosphere`,L=c.createElement(`span`),L.className=`aw-ht-val`,L.setAttribute(`data-ht-val`,`atmosphere`),p.appendChild(m),p.appendChild(L),u.appendChild(d),u.appendChild(p),H=c.createElement(`div`),H.className=`aw-ht-seam-row`,H.setAttribute(`data-ht-row`,`seam`),H.hidden=!0;let h=c.createElement(`span`);h.className=`aw-ht-label`,h.textContent=`Option B Seam Proximity`,U=c.createElement(`span`),U.className=`aw-ht-val`,U.setAttribute(`data-ht-val`,`seam-proximity`),H.appendChild(h),H.appendChild(U),W=c.createElement(`div`),W.className=`aw-ht-meter-wrap`,G=c.createElement(`span`),G.className=`aw-ht-label`,K=c.createElement(`div`),K.className=`aw-ht-meter-track`,K.setAttribute(`role`,`progressbar`),K.setAttribute(`aria-label`,`Axial microgravity`),K.setAttribute(`aria-valuemin`,`0`),K.setAttribute(`aria-valuemax`,`100`),K.setAttribute(`aria-valuenow`,`0`),q=c.createElement(`div`),q.className=`aw-ht-meter-fill`,K.appendChild(q),W.appendChild(G),W.appendChild(K);let g=c.createElement(`div`);g.className=`aw-ht-actions`;let _=c.createElement(`div`);_.className=`aw-ht-copy-group`;let v=c.createElement(`button`);v.type=`button`,v.className=`aw-ht-copy`,v.setAttribute(`data-action`,`copy-card`),v.textContent=`Copy Physics Card`,v.addEventListener(`click`,()=>{ue()});let y=c.createElement(`button`);y.type=`button`,y.className=`aw-ht-copy aw-ht-copy--secondary`,y.setAttribute(`data-action`,`copy-snapshot`),y.textContent=`Copy Telemetry Snapshot`,y.addEventListener(`click`,()=>{de()}),_.appendChild(v),_.appendChild(y),J=c.createElement(`span`),J.className=`aw-ht-status`,J.setAttribute(`role`,`status`),J.setAttribute(`aria-live`,`polite`),g.appendChild(_),g.appendChild(J),w.appendChild(e),w.appendChild(n),w.appendChild(r),w.appendChild(u),w.appendChild(H),w.appendChild(i),w.appendChild(W),w.appendChild(g),S.appendChild(C),S.appendChild(w),S.addEventListener(`keydown`,fe),(c.body??c.documentElement)?.appendChild(S)}let pe=e=>{if(h)return;let t=e;g&&ie(t,c)?(t.preventDefault?.(),Q(!1),V(c)||C?.focus?.()):N(t,c)&&(t.preventDefault?.(),se())};l?.addEventListener?.(`keydown`,pe,!0),l?.addEventListener?.(o,$),c?.addEventListener?.(o,$);let me;try{me=t?.sim?.on?.(`view`,()=>{h||Z()})}catch{me=void 0}let he;try{he=t?.onRingChange?.(()=>{h||(_=null,v=NaN,y={vs:0,vu:0,vh:0},b=null,Z())})}catch{he=void 0}let ge=()=>{if(!c)return!1;try{return c.hidden===!0||c.visibilityState===`hidden`}catch{return!1}};return Z(),d>0&&(x=setInterval(()=>{!h&&!ge()&&Z()},d),x.unref?.()),{get expanded(){return g&&!h},setExpanded:Q,toggleExpanded:se,sampleNow:Z,getSnapshot:()=>X,getPhysicsCardMarkdown:ce,getTelemetrySnapshotText:le,copyTelemetrySnapshot:de,stop(){h||(h=!0,g=!1,x!==void 0&&(clearInterval(x),x=void 0),R(me),R(he),R(()=>l?.removeEventListener?.(`keydown`,pe,!0)),R(()=>l?.removeEventListener?.(o,$)),R(()=>c?.removeEventListener?.(o,$)),R(()=>S?.removeEventListener?.(`keydown`,fe)),R(()=>S?.remove?.()),S=null,C=null,w=null,T=null,E=null,D=null,O=[],M=[],P=null,F=null,I=null,L=null,H=null,U=null,W=null,G=null,K=null,q=null,J=null,R(Y),Y=null)}}}export{H as attachHabitatTelemetry};