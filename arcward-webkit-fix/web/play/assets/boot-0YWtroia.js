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
import{Kn as e,un as t}from"./frame-yield-Ci6ZZjFz.js";var n=`/_/w/`,r=2048,i=-2147483648,a=2147483647;function o(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function s(e){return Object.is(e,-0)?0:e}function c(e){return typeof e==`number`&&Number.isSafeInteger(e)&&e>=-1e9&&e<=1e9}var l=.2,u=`arcward:shared-edits-status`,d=`arcward:shared-edits-op`,f=`arcward:shared-edits-delta`,p=`arcward:shared-world-sync`,m=[`carve`,`fill`,`flatten`],h=[`place`,`remove`],g=[`floor`,`wall`,`roof`,`ramp`,`pillar`,`stair`,`doorway`,`window`,`foundation`,`beacon-mount`],_=[`stone`,`timber`,`basalt`,`glass`,`alloy`],v=new Set(m),ee=new Set(h),y=new Set(g),b=new Set(_),x=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/,S=/^agent:[a-z0-9][a-z0-9_-]{0,23}:[a-zA-Z0-9][a-zA-Z0-9._-]{0,31}$/;function C(e){return typeof e==`string`?e===`/w`||e.startsWith(`/w/`):!1}function w(e,t){let n=typeof e==`string`?e.trim():``;if(t===`agent`||n.toLowerCase().startsWith(`agent:`)){let e=n.split(`:`).filter(Boolean);return{kind:`agent`,badgeLabel:`AI Agent`,displayAuthor:e.length>=3?`${e[1]}/${e.slice(2).join(`:`)}`:n||`agent`}}return{kind:`human`,badgeLabel:`Explorer`,displayAuthor:n||`explorer`}}var T=/(?:^|[-_:.])(note|sign|log|plaque|memo|journal)(?:$|[-_:.0-9])/i,E=/(?:^|[-_:.])(route|path|trail|road|bridge|circuit|way)(?:$|[-_:.0-9])/i,D=/(?:^|[-_:.])(pin|beacon|cairn|marker|landmark)(?:$|[-_:.0-9])/i;function O(e){let t=typeof e.entityId==`string`?e.entityId:``;if(T.test(t))return`notes`;if(E.test(t))return`routes`;if(D.test(t))return`pins`;if(e.kind===`dig`)return`routes`;let n=L(e.payload)?e.payload:null,r=n?String(o(n,`partKind`)??``):``;return r===`beacon-mount`||r===`pillar`?`pins`:r===`ramp`||r===`stair`||r===`floor`||r===`foundation`?`routes`:`notes`}function k(e,t,n=`all`,r=``){if(!Array.isArray(e))return[];let i=typeof r==`string`?r.trim().toLowerCase():``,a=e.filter(e=>{if(!e||typeof e!=`object`)return!1;let r=w(e.authorId,e.authorKind);if(t!==`all`&&r.kind!==t)return!1;let a=O(e);if(n!==`all`&&a!==n)return!1;if(!i)return!0;let s=L(e.payload)?e.payload:null,c=s?String(o(s,`partKind`)??``):``,l=s?String(o(s,`material`)??``):``;return`${e.entityId} ${e.kind} ${e.action} ${e.authorId} ${r.displayAuthor} ${r.badgeLabel} ${a} ${c} ${l}`.toLowerCase().includes(i)});return a.sort((e,t)=>t.createdAt===e.createdAt?(t.seq??-1)-(e.seq??-1):t.createdAt-e.createdAt),a}function A(e,t,n={}){let r=L(n)?n:{},i=Array.isArray(t)?t:[],a=r.authorFilter===`agent`||r.authorFilter===`human`?r.authorFilter:`all`,o=r.categoryFilter===`pins`||r.categoryFilter===`notes`||r.categoryFilter===`routes`?r.categoryFilter:`all`,s=typeof r.query==`string`?r.query.trim():``,c=k(i,a,o,s),l=0,u=0,d=0;for(let e of i){if(!e||typeof e!=`object`)continue;let t=O(e);t===`pins`?l+=1:t===`routes`?d+=1:u+=1}let f=e?.ringKey||`ring-unknown`,p=e?.sharedMode?`Shared /w/ (${e.online?`online`:`offline`})`:`Local /r/`,m=[`# Arcward Shared Edits Summary — ${f}`,`Mode: ${p} | Pending: ${e?.pendingCount??0} | Synced: ${e?.syncedCount??0} | Rolled back: ${e?.rolledBackCount??0}`,`Categories: ${l} Pins · ${u} Notes · ${d} Routes | Showing: ${c.length}/${i.length} (author=${a}, category=${o}${s?`, q="${s}"`:``})`];if(c.length===0)m.push(`Edits: (none matching current filters)`);else{m.push(`Edits:`);for(let e of c.slice(0,12)){let t=w(e.authorId,e.authorKind),n=O(e);m.push(`- [${t.badgeLabel}] [${n}] ${e.kind}:${e.action} ${e.entityId} — ${t.displayAuthor} (${e.state})`)}}return m.join(`
`)}function j(e){if(e?.ends!==`caps`)return 0;let t=e.bands;if(typeof t==`number`&&Number.isFinite(t)){if(t<2)return 0;let e=Math.floor(t);return(e%2==0?Math.min(12,e/2):Math.min(12,e))*2}return(typeof e.generator==`string`?e.generator.trim().toLowerCase():``)===`oneill-banded-v1`?6:0}function M(e){return typeof e!=`number`||!Number.isFinite(e)||e<0?0:Math.floor(e)}function te(e){if(!L(e)||!(Object.hasOwn(e,`handoffCount`)||Object.hasOwn(e,`rejectedCount`)||Object.hasOwn(e,`evictedCount`)||Object.hasOwn(e,`retryCount`)||Object.hasOwn(e,`activeRegions`)||Object.hasOwn(e,`region`)||Object.hasOwn(e,`sharedMode`)||Object.hasOwn(e,`ringKey`)))return null;let t=null,n=o(e,`region`);if(L(n)){let e=o(n,`rs`),r=o(n,`ru`);c(e)&&c(r)&&(t={rs:s(e),ru:s(r)})}let r=o(e,`lastError`),i=typeof r==`string`&&r.trim().length>0?r.trim():null,a=o(e,`activeRegions`),l=Array.isArray(a)?a.length:M(a),u=o(e,`ringKey`);return{active:o(e,`active`)!==!1,sharedMode:!!o(e,`sharedMode`),ringKey:typeof u==`string`?u.trim().toLowerCase():``,region:t,activeRegions:l,handoffCount:M(o(e,`handoffCount`)),retryCount:M(o(e,`retryCount`)),rejectedCount:M(o(e,`rejectedCount`)),evictedCount:M(o(e,`evictedCount`)),online:o(e,`online`)!==!1,lastError:i}}function ne(e){if(!e.sharedMode)return`Region sync: Local /r/ (network silent)`;let t=e.region?`Region (${e.region.rs}, ${e.region.ru})`:`Region pending`,n=`${e.handoffCount} ${e.handoffCount===1?`handoff`:`handoffs`}`,r=Math.max(e.rejectedCount,e.evictedCount),i=`${r} ${r===1?`rollback`:`rollbacks`}`,a=[t,`${e.activeRegions} active`,n];return e.retryCount>0&&a.push(`${e.retryCount} ${e.retryCount===1?`retry`:`retries`}`),a.push(i),e.online||a.push(`offline`),e.lastError&&a.push(e.lastError),a.join(` · `)}function N(t,n){if(!t||typeof t!=`object`||Array.isArray(t)||typeof n!=`number`||!Number.isFinite(n)||n<=0)return 0;let r=typeof t.ts0==`number`&&Number.isFinite(t.ts0)?t.ts0:0,i=typeof t.s==`number`&&Number.isFinite(t.s)?t.s:0;if(Math.abs(r)<=0x9184e72a000&&Math.abs(i)<=0x38d7ea4c68000){let t=r*64+i;if(Number.isFinite(t)){let r=e(t,n);return r>=n?0:s(r)}}let a=n/64,o=e(Number.isFinite(a)&&a>0&&Number.isInteger(a)?e(r,a)*64:e(r,n)*64,n)+e(i,n);if(!Number.isFinite(o))return 0;let c=e(o,n);return c>=n?0:s(c)}function P(t,n){let r=j(n),i=n?.circumferenceM??0;if(r<=0||!Number.isFinite(i)||i<=0)return{onWindow:!1,stripIndex:0,pairCount:0};let a=N(t,i),o=e(Math.floor(a/i*r),r),s=r/2,c=Math.floor(o/2)+1;return{onWindow:o%2==1,stripIndex:c,pairCount:s}}function F(e){return`${e.chunkX}:${e.chunkY}:${e.chunkZ}`}function I(t,n){let i=N(t,n),a=t&&typeof t==`object`&&!Array.isArray(t)&&typeof t.h==`number`&&Number.isFinite(t.h)?t.h:0,o=t&&typeof t==`object`&&!Array.isArray(t)&&typeof t.u==`number`&&Number.isFinite(t.u)?t.u:0,s=typeof n==`number`&&Number.isFinite(n)&&n>0?Math.max(1,Math.round(n/32)):1,c=typeof n==`number`&&Number.isFinite(n)&&n>0?Math.max(1,Math.round(n/r)):1,l=e(Math.floor(i/32),s),u=Math.floor(a/32),d=Math.floor(o/32),f=e(Math.floor(i/r),c),p=Math.floor(o/r);return{chunk:{chunkX:l===0?0:l,chunkY:u===0?0:u,chunkZ:d===0?0:d},rs:f===0?0:f,ru:p===0?0:p}}function L(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function R(e){if(!L(e))return null;let t=o(e,`ts0`),n=o(e,`s`),r=o(e,`u`),c=o(e,`h`);return typeof t!=`number`||!Number.isSafeInteger(t)||t<i||t>a||typeof n!=`number`||!Number.isFinite(n)||Math.abs(n)>1e6||typeof r!=`number`||!Number.isFinite(r)||Math.abs(r)>1e10||typeof c!=`number`||!Number.isFinite(c)||Math.abs(c)>1e7?null:{ts0:s(t),s:s(n),u:s(r),h:s(c)}}function z(e,t,n){if(!L(e))return{ok:!1,error:`op must be an object`};let r=o(e,`kind`);if(r!==`dig`&&r!==`build`)return{ok:!1,error:`kind must be "dig" or "build"`};let i=o(e,`action`);if(r===`dig`){if(typeof i!=`string`||!v.has(i))return{ok:!1,error:`dig action must be carve, fill, or flatten`}}else if(typeof i!=`string`||!ee.has(i))return{ok:!1,error:`build action must be place or remove`};let a=o(e,`authorKind`)===`agent`?`agent`:`human`,u=o(e,`authorId`),d=(typeof u==`string`?u:n.authorId).trim();if(!x.test(d))return{ok:!1,error:`invalid authorId`};if(a===`agent`){if(!S.test(d))return{ok:!1,error:`agent authorId must match agent:<provider>:<slug>`}}else if(d.toLowerCase().startsWith(`agent:`))return{ok:!1,error:`human authorId cannot use reserved agent: prefix`};let f=o(e,`entityId`),p=typeof f==`string`?f.trim():``;if(!x.test(p))return{ok:!1,error:`invalid entityId`};let m=o(e,`clientOpId`),h=(typeof m==`string`?m:n.clientOpId).trim();if(!x.test(h))return{ok:!1,error:`invalid clientOpId`};let g=o(e,`simTimeS`),_=typeof g==`number`&&Number.isFinite(g)&&g>=0?s(g):n.simTimeS,C=o(e,`payload`);if(!L(C))return{ok:!1,error:`payload must be an object`};let w,T=null;if(r===`dig`){let e=R(o(C,`pos`));if(!e)return{ok:!1,error:`dig payload.pos must be a valid RingPos`};let t=o(C,`radiusM`);if(typeof t!=`number`||!Number.isFinite(t)||t<.2||t>3)return{ok:!1,error:`dig radius must be between ${l} and 3 m`};let n=o(C,`strength`)??1;if(typeof n!=`number`||!Number.isFinite(n)||n<.05||n>1)return{ok:!1,error:`dig strength must be within [0.05, 1.0]`};w={pos:e,radiusM:Math.round(t*1e3)/1e3,strength:Math.round(n*1e3)/1e3},T=e}else if(i===`place`){let e=R(o(C,`pos`));if(!e)return{ok:!1,error:`build place payload.pos must be a valid RingPos`};let t=o(C,`partKind`);if(typeof t!=`string`||!y.has(t))return{ok:!1,error:`invalid build partKind`};let n=o(C,`material`);if(typeof n!=`string`||!b.has(n))return{ok:!1,error:`invalid build material`};let r=o(C,`yawDeg`)??0;if(typeof r!=`number`||!Number.isFinite(r)||r<-360||r>360)return{ok:!1,error:`build yawDeg must be finite within [-360, 360]`};w={pos:e,partKind:t,material:n,yawDeg:Math.round(r*10)/10},T=e}else w={};let E,D,O,k=o(e,`chunk`),A=o(e,`rs`),j=o(e,`ru`);if(T&&Number.isFinite(t)&&t>0){let e=I(T,t);if(!c(e.chunk.chunkX)||!c(e.chunk.chunkY)||!c(e.chunk.chunkZ)||!c(e.rs)||!c(e.ru))return{ok:!1,error:`pos resolves outside valid chunk or region integer bounds`};E=e.chunk,D=e.rs,O=e.ru}else if(L(k)&&c(o(k,`chunkX`))&&c(o(k,`chunkY`))&&c(o(k,`chunkZ`))&&c(A)&&c(j))E={chunkX:s(o(k,`chunkX`)),chunkY:s(o(k,`chunkY`)),chunkZ:s(o(k,`chunkZ`))},D=s(A),O=s(j);else if(k!==void 0||A!==void 0||j!==void 0)return{ok:!1,error:`chunkX, chunkY, chunkZ, rs, ru must be within valid integer bounds`};else n.fallbackChunk?(E=n.fallbackChunk,D=n.fallbackRs??0,O=n.fallbackRu??0):(E={chunkX:0,chunkY:0,chunkZ:0},D=0,O=0);return{ok:!0,value:{chunk:E,rs:D,ru:O,kind:r,action:i,entityId:p,clientOpId:h,authorId:d,authorKind:a,simTimeS:_,payload:w}}}function B(e){if(!e||typeof e!=`object`)return!1;let t=e;if(t.nodeType===3&&t.parentElement&&typeof t.parentElement==`object`)return B(t.parentElement);if(t.isContentEditable)return!0;let n=typeof t.tagName==`string`?t.tagName.toUpperCase():``;if(n===`INPUT`||n===`TEXTAREA`||n===`SELECT`)return!0;if(typeof t.getAttribute==`function`)try{let e=t.getAttribute(`role`);if(e===`textbox`||e===`searchbox`||e===`combobox`)return!0;let n=t.getAttribute(`contenteditable`);if(n!==null&&n!==`false`)return!0}catch{return!1}return!1}function re(e,t){if(B(e.target))return!0;if(typeof e.composedPath==`function`)try{let t=e.composedPath();for(let e=0;e<t.length;e++)if(B(t[e]))return!0}catch{}if(t)try{if(B(t.activeElement))return!0}catch{}return!1}function ie(e){if(!e)return!1;try{if(e.documentElement?.classList?.contains?.(`aw-clean`))return!0}catch{}try{if((e.body?.classList)?.contains?.(`aw-clean`))return!0}catch{}if(typeof e.querySelector==`function`)try{if(e.querySelector(`.aw-ui.aw-clean`)!=null||e.querySelector(`.aw-clean`)!=null)return!0}catch{}return!1}function V(e){if(!e||typeof e.querySelector!=`function`)return!1;try{return e.querySelector(`dialog[open], [aria-modal="true"]:not([hidden])`)!=null}catch{return!1}}function ae(e,t){return!(!e||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.code!==`KeyX`||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||re(e,t)||ie(t)||V(t))}function oe(e,t){return!(e?.code!==`Escape`&&e?.key!==`Escape`||e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||re(e,t)||ie(t)||V(t))}var H=1e4,se=36e5,ce=128,U=6,le=1e3,W=3e4,G=1e4;function K(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function q(e,t){if(!e.has(t)){if(e.size>=G){let t=e.values().next().value;t!==void 0&&e.delete(t)}e.add(t)}}function J(e){if(typeof e==`function`)try{e()}catch{}}function Y(e,n){try{t.count(e,n)}catch{}}function ue(e){if(typeof e==`string`){let t=e.trim().replace(/\/+$/,``);if(!t||t===`null`)return``;try{let e=new URL(t);if(e.protocol===`https:`||e.protocol===`http:`)return e.origin}catch{}return``}try{let e=globalThis.location?.origin;if(typeof e==`string`&&e!==`null`){let t=new URL(e);if(t.protocol===`https:`||t.protocol===`http:`)return t.origin}}catch{return``}return``}function X(e){return e===400||e===401||e===403||e===404||e===405||e===409||e===413||e===415||e===422}function de(e,t){try{let n=e.headers?.get?.(`Retry-After`)?.trim();if(!n||!/^\d+$/.test(n))return null;let r=Number(n);return!Number.isFinite(r)||r<=0?null:Math.min(W,Math.max(t,r*1e3))}catch{return null}}function fe(e){return Number.isSafeInteger(e.chunkX)&&Math.abs(e.chunkX)<=1e9&&Number.isSafeInteger(e.chunkY)&&Math.abs(e.chunkY)<=1e9&&Number.isSafeInteger(e.chunkZ)&&Math.abs(e.chunkZ)<=1e9}function pe(e,t,n){return e===403&&t===`protected_zone`?`Rolled back: protected 35 m spawn or landmark zone.`:e===403&&t===`forbidden_owner`?`Rolled back: you can only remove your own structures.`:e===409?`Rolled back: conflicting edit ID on server.`:`Rolled back (${e}): ${n}`}var Z=class{#e;#t;#n;#r;#i;#a;#o;#s;#c;#l;#u;#d;#f;#p;#m;#h;#g;#_;#v;#y;#b;#x;#S=null;#C=0;#w=0;#T=!1;#E=!1;#D=!1;#O=!1;#k=null;#A=1;#j=0;#M=null;#N=new Map;#P=new Map;#F=[];#I=new Map;#L=new Set;#R=()=>{this.#E||this.#l?.visibilityState===`visible`&&this.syncNow()};#z=()=>{if(this.#E)return;let e=this.#s();for(let t of this.#F)t.nextAttemptMs=e;this.#H(),this.syncNow()};#B=()=>{this.#E||this.#H()};constructor(e={}){let t=e&&typeof e==`object`&&!Array.isArray(e)?e:{};this.#e=ue(t.origin),this.#m=typeof t.ringKey==`string`?t.ringKey.trim().toLowerCase():``,this.#h=typeof t.circumferenceM==`number`&&Number.isFinite(t.circumferenceM)&&t.circumferenceM>0?t.circumferenceM:262144,this.#g=t.ends===`caps`?`caps`:`rim`,this.#_=typeof t.bands==`number`&&Number.isFinite(t.bands)&&t.bands>=1?Math.floor(t.bands):void 0,this.#v=typeof t.generator==`string`&&t.generator.trim().length>0?t.generator.trim():void 0,this.#y=typeof t.authorId==`string`&&t.authorId.trim().length>0?t.authorId.trim():`explorer-local`,this.#b=!!t.sharedMode,this.#t=!!t.allowOnUntouched,this.#x=!!t.hideAgents,this.#n=typeof t.pollIntervalMs==`number`&&Number.isFinite(t.pollIntervalMs)?Math.min(se,Math.max(0,Math.floor(t.pollIntervalMs))):H,this.#r=typeof t.maxPendingOps==`number`&&Number.isFinite(t.maxPendingOps)&&t.maxPendingOps>0?Math.min(512,Math.floor(t.maxPendingOps)):ce,this.#i=typeof t.maxAttempts==`number`&&Number.isFinite(t.maxAttempts)&&t.maxAttempts>0?Math.min(20,Math.floor(t.maxAttempts)):U,this.#a=typeof t.baseBackoffMs==`number`&&Number.isFinite(t.baseBackoffMs)&&t.baseBackoffMs>=10?Math.min(W,Math.floor(t.baseBackoffMs)):le,this.#o=typeof t.fetchFn==`function`?t.fetchFn:typeof globalThis.fetch==`function`?globalThis.fetch.bind(globalThis):null,this.#s=typeof t.now==`function`?t.now:()=>Date.now(),this.#c=typeof t.readPos==`function`?t.readPos:void 0,this.#l=t.doc===void 0?globalThis.document??null:t.doc,this.#u=t.win===void 0?globalThis.window??null:t.win,this.#d=t.nav===void 0?globalThis.navigator??null:t.nav,this.#f=typeof t.onStatusChange==`function`?t.onStatusChange:void 0,this.#p=typeof t.onDelta==`function`?t.onDelta:void 0}isNetworkEnabled(){return this.#E||!this.#m||!this.#b&&!this.#t?!1:this.#o!==null}isOnline(){return!this.#d||typeof this.#d.onLine!=`boolean`||this.#d.onLine}activeOps(){let e=[];for(let t of this.#P.values())this.#x&&t.authorKind===`agent`||e.push(t);for(let t of this.#N.values())this.#x&&t.authorKind===`agent`||e.push(t);return e}status(){return{active:!this.#E,sharedMode:this.#b,ringKey:this.#m,authorId:this.#y,activeChunk:this.#S,hideAgents:this.#x,pendingCount:this.#N.size,syncedCount:this.#P.size,rolledBackCount:this.#j,online:this.isOnline(),lastNotice:this.#M}}setRing(e,t,n,r){if(this.#E)return;let i=typeof e==`string`?e.trim().toLowerCase():``,a=typeof t==`number`&&Number.isFinite(t)&&t>0?t:this.#h,o=n===void 0?this.#b:!!n,s=i!==this.#m||o!==this.#b;this.#m=i,this.#h=a,this.#b=o,r&&(this.#g=r.ends===`caps`?`caps`:`rim`,this.#_=typeof r.bands==`number`&&Number.isFinite(r.bands)&&r.bands>=1?Math.floor(r.bands):void 0,this.#v=typeof r.generator==`string`&&r.generator.trim().length>0?r.generator.trim():void 0),s&&(this.#N.clear(),this.#P.clear(),this.#F.length=0,this.#I.clear(),this.#L.clear(),this.#M=null,this.#V({reason:`reset`}),this.#H())}setPosition(e){if(this.#E||!e||this.#h<=0)return null;let{chunk:t,rs:n,ru:r}=I(e,this.#h),i=this.#S;return this.#S=t,this.#C=n,this.#w=r,i&&i.chunkX===t.chunkX&&i.chunkY===t.chunkY&&i.chunkZ===t.chunkZ||this.#H(),t}setHideAgents(e){if(this.#E)return;let t=!!e;if(t===this.#x)return;let n=this.#x&&!t;this.#x=t,n&&this.#I.clear(),this.#M=t?`Hiding AI explorer edits.`:`Showing AI explorer edits.`,this.#V({reason:`filter`}),this.#H()}submitEdit(e){if(this.#E)return{ok:!1,error:`shared-edits client is stopped`};let t=`ed-${this.#s().toString(36)}-${this.#A++}`,n=z(e,this.#h,{authorId:this.#y,clientOpId:t,simTimeS:0,fallbackChunk:this.#S,fallbackRs:this.#C,fallbackRu:this.#w});if(!n.ok)return this.#M=`Rejected locally: ${n.error}`,this.#H(),{ok:!1,error:n.error};let r=n.value;if(`pos`in r.payload&&r.payload.pos){let e=P(r.payload.pos,{ends:this.#g,bands:this.#_,generator:this.#v,circumferenceM:this.#h});if(e.onWindow){let t=`Blocked: O'Neill glass Window Strip ${e.stripIndex}/${e.pairCount} — move onto a solid Land Strip to dig or place structures.`;return this.#M=t,this.#H(),{ok:!1,error:t}}}let i=this.#N.get(r.clientOpId)??this.#P.get(r.clientOpId);if(i)return{ok:!0,entry:i,queuedForNetwork:!1};let a=this.isNetworkEnabled(),o={...r,state:a?`pending`:`confirmed`,seq:null,createdAt:this.#s()};if(a){if(this.#N.set(o.clientOpId,o),this.#F.length>=this.#r){let e=this.#F.shift();e&&this.#N.delete(e.entry.clientOpId)}this.#F.push({ringKey:this.#m,entry:o,attempts:0,nextAttemptMs:this.#s()})}else this.#P.set(o.clientOpId,o);return this.#M=null,this.#V({reason:`optimistic`,op:o}),this.#H(),{ok:!0,entry:o,queuedForNetwork:a}}async flushQueue(){if(!this.isNetworkEnabled()||!this.isOnline()||this.#D)return{sent:0,rolledBack:0,retried:0,remaining:this.#F.length};let e=this.#o;if(!e)return{sent:0,rolledBack:0,retried:0,remaining:this.#F.length};this.#D=!0;let t=0,r=0,i=0;try{let a=this.#s(),o=0;for(;o<this.#F.length&&!this.#E;){let s=this.#F[o];if(!s)break;if(s.nextAttemptMs>a){o++;continue}let c=`${this.#e}${n}${encodeURIComponent(s.ringKey)}/edits`,l={kind:s.entry.kind,action:s.entry.action,entityId:s.entry.entityId,clientOpId:s.entry.clientOpId,authorId:s.entry.authorId,authorKind:s.entry.authorKind,simTimeS:s.entry.simTimeS,chunkX:s.entry.chunk.chunkX,chunkY:s.entry.chunk.chunkY,chunkZ:s.entry.chunk.chunkZ,rs:s.entry.rs,ru:s.entry.ru,payload:s.entry.payload};try{let n=await e(c,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify(l)});if(this.#E||this.#m!==s.ringKey)break;if(this.#F.indexOf(s)===-1)continue;if(n.ok){let e=null;try{let t=await n.json();if(t&&typeof t==`object`&&!Array.isArray(t)){let n=K(t,`seq`);typeof n==`number`&&Number.isSafeInteger(n)&&(e=n)}}catch{}if(this.#E||this.#m!==s.ringKey)break;let r=this.#F.indexOf(s);if(r===-1)continue;e!==null&&q(this.#L,e),this.#F.splice(r,1),this.#N.delete(s.entry.clientOpId);let i={...s.entry,state:`confirmed`,seq:e};this.#P.set(i.clientOpId,i),this.#M=null,t+=1,Y(`shared_edits.confirmed`,1),this.#V({reason:`confirmed`,op:i});continue}let a=``,u=`HTTP ${n.status}`;try{let e=await n.json();if(e&&typeof e==`object`&&!Array.isArray(e)){let t=e,n=K(t,`code`),r=K(t,`error`);typeof n==`string`&&(a=n),typeof r==`string`&&(u=r)}}catch{}if(this.#E||this.#m!==s.ringKey)break;let d=this.#F.indexOf(s);if(d===-1)continue;if(X(n.status)){this.#F.splice(d,1),this.#N.delete(s.entry.clientOpId),this.#j+=1,r+=1;let e=pe(n.status,a,u);this.#M=e,Y(`shared_edits.rolled_back`,1),this.#V({reason:`rollback`,op:s.entry,code:a||`http_${n.status}`,status:n.status,message:e});continue}if(s.attempts+=1,i+=1,s.attempts>=this.#i){this.#F.splice(d,1),this.#N.delete(s.entry.clientOpId),this.#j+=1,r+=1;let e=`Rolled back after retries: ${u}`;this.#M=e,this.#V({reason:`rollback`,op:s.entry,code:`retry_exhausted`,status:n.status,message:e})}else{let e=Math.min(W,this.#a*2**(s.attempts-1)),t=de(n,this.#a),r=t===null?e:Math.max(e,t);s.nextAttemptMs=this.#s()+r,this.#M=`Retrying edit (${u})...`,o=d+1}}catch(e){if(this.#E||this.#m!==s.ringKey)break;let t=this.#F.indexOf(s);if(t===-1)continue;s.attempts+=1,i+=1;let n=e instanceof Error?e.message:`network error`;if(s.attempts>=this.#i)this.#F.splice(t,1),this.#N.delete(s.entry.clientOpId),this.#j+=1,r+=1,this.#M=`Rolled back: ${n}`,this.#V({reason:`rollback`,op:s.entry,code:`network_failed`,status:0,message:this.#M});else{let e=Math.min(W,this.#a*2**(s.attempts-1));s.nextAttemptMs=this.#s()+e,this.#M=`Offline — edit queued (${n}).`,o=t+1}}}}finally{this.#D=!1,this.#H()}return{sent:t,rolledBack:r,retried:i,remaining:this.#F.length}}async pullChunk(e){if(!fe(e))return{applied:0,nextSeq:0};let t=F(e),r=this.#I.get(t)??0;if(!this.isNetworkEnabled()||!this.isOnline())return{applied:0,nextSeq:r};let i=this.#o;if(!i)return{applied:0,nextSeq:r};let a=this.#m,o=new URLSearchParams({since:String(r)});this.#x&&o.set(`hideAgents`,`1`);let s=`${this.#e}${n}${encodeURIComponent(a)}/edits/${e.chunkX}/${e.chunkY}/${e.chunkZ}?${o.toString()}`,c;try{c=await i(s,{method:`GET`})}catch(e){return this.#M=e instanceof Error?e.message:`network error`,this.#H(),{applied:0,nextSeq:r}}if(!c.ok)return this.#M=`Chunk sync HTTP ${c.status}`,this.#H(),{applied:0,nextSeq:r};let l;try{l=await c.json()}catch{return this.#M=`Invalid chunk JSON`,this.#H(),{applied:0,nextSeq:r}}if(this.#E||this.#m!==a)return{applied:0,nextSeq:r};let u=l&&typeof l==`object`&&!Array.isArray(l)?l:null;if(!u)return this.#M=`Invalid chunk JSON`,this.#H(),{applied:0,nextSeq:r};let d=0,f=r,p=K(u,`ops`),m=Array.isArray(p)?p:[];for(let t of m){if(!t||typeof t!=`object`||Array.isArray(t))continue;let n=t,r=K(n,`seq`),i=typeof r==`number`&&Number.isSafeInteger(r)?r:null;if(i!==null&&i>f&&(f=i),i!==null&&this.#L.has(i))continue;let a=K(n,`clientOpId`),o=typeof a==`string`?a:``;if(!o)continue;let s=K(n,`authorId`),c=K(n,`simTimeS`),l=K(n,`rs`),u=K(n,`ru`),p=K(n,`createdAt`),m=z(n,this.#h,{authorId:typeof s==`string`?s:`remote`,clientOpId:o,simTimeS:typeof c==`number`?c:0,fallbackChunk:e,fallbackRs:typeof l==`number`?l:this.#C,fallbackRu:typeof u==`number`?u:this.#w});if(!m.ok)continue;let h={...m.value,state:`confirmed`,seq:i,createdAt:typeof p==`number`&&Number.isFinite(p)?p:this.#s()};i!==null&&q(this.#L,i),this.#N.delete(h.clientOpId),this.#P.set(h.clientOpId,h),this.#x&&h.authorKind===`agent`||(d+=1,this.#V({reason:`remote`,op:h}))}let h=K(u,`nextSeq`);return typeof h==`number`&&Number.isSafeInteger(h)&&(f=Math.max(f,h)),this.#I.set(t,f),this.#H(),{applied:d,nextSeq:f}}undoLastLocalOp(){if(this.#E)return null;for(let e=this.#F.length-1;e>=0;e--){let t=this.#F[e];if(t&&t.entry.authorId===this.#y)return this.#F.splice(e,1),this.#N.delete(t.entry.clientOpId),this.#j+=1,this.#M=`Undid pending ${t.entry.kind} edit (${t.entry.entityId}).`,this.#V({reason:`rollback`,op:t.entry,code:`local_undo`,message:this.#M}),this.#H(),t.entry}let e=null;for(let t of this.#P.values())t.authorId===this.#y&&(!e||t.createdAt>=e.createdAt)&&(e=t);return e?(this.#P.delete(e.clientOpId),this.#j+=1,this.#M=`Undid local ${e.kind} edit (${e.entityId}).`,this.#V({reason:`rollback`,op:e,code:`local_undo`,message:this.#M}),this.#H(),e):null}async rollbackAuthorEdits(e=this.#y){if(this.#E||typeof e!=`string`)return{removedLocal:0,serverSynced:!1};let t=e.trim();if(!t)return{removedLocal:0,serverSynced:!1};let r=0;for(let e=this.#F.length-1;e>=0;e--){let n=this.#F[e];n&&n.entry.authorId===t&&(this.#F.splice(e,1),this.#N.delete(n.entry.clientOpId),r+=1)}for(let[e,n]of Array.from(this.#P.entries()))n.authorId===t&&(this.#P.delete(e),r+=1);let i=this.#m,a=!1;if(this.isNetworkEnabled()&&this.isOnline()&&this.#o){let e=`${this.#e}${n}${encodeURIComponent(i)}/edits/rollback`;try{a=(await this.#o(e,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({authorId:t})})).ok}catch{a=!1}}return this.#E||this.#m!==i||(this.#I.clear(),r>0&&(this.#j+=r),this.#M=r>0?`Rolled back ${r} edit${r===1?``:`s`} by ${t}.`:`No local edits to roll back for ${t}.`,this.#V({reason:`rollback`,code:`author_rollback`,message:this.#M}),this.#H()),{removedLocal:r,serverSynced:a}}async syncNow(){if(this.#E)return{sent:0,applied:0,rolledBack:0};if(this.#c)try{let e=this.#c();e&&this.setPosition(e)}catch{}if(!this.isNetworkEnabled()||!this.isOnline())return{sent:0,applied:0,rolledBack:0};let e=await this.flushQueue();if(this.#O||this.#E||!this.#S)return{sent:e.sent,applied:0,rolledBack:e.rolledBack};this.#O=!0;let t=0;try{t=(await this.pullChunk(this.#S)).applied}finally{this.#O=!1}return{sent:e.sent,applied:t,rolledBack:e.rolledBack}}start(){this.#E||this.#T||(this.#T=!0,J(()=>this.#l?.addEventListener(`visibilitychange`,this.#R)),J(()=>this.#u?.addEventListener(`online`,this.#z)),J(()=>this.#u?.addEventListener(`offline`,this.#B)),this.#n>0&&(this.#k=setInterval(()=>{this.#E||this.#l?.visibilityState===`hidden`||this.syncNow()},this.#n)),this.#H(),this.isNetworkEnabled()&&this.syncNow())}stop(){this.#E||(this.#E=!0,this.#T=!1,this.#k!==null&&(clearInterval(this.#k),this.#k=null),J(()=>this.#l?.removeEventListener(`visibilitychange`,this.#R)),J(()=>this.#u?.removeEventListener(`online`,this.#z)),J(()=>this.#u?.removeEventListener(`offline`,this.#B)),this.#H())}#V(e){if(this.#p)try{this.#p({...e,ringKey:this.#m,activeCount:this.activeOps().length})}catch{}}#H(){if(this.#f)try{this.#f(this.status())}catch{}}};function me(e={}){return new Z(e)}var Q=`data-aw-shared-edits-style`,he=6,ge=`
.aw-se-root {
  position: fixed;
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 14;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: #f1f5f9;
  pointer-events: auto;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])),
  body:has(.aw-first-light:not([hidden])),
  body:has(.aw-sd-host:not([hidden])),
  body:has(.aw-live-presence:not([hidden])),
  body:has(.aw-mcpc-trigger:not([hidden]))
) .aw-se-root {
  top: 108px;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])),
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-live-presence:not([hidden])):has(.aw-oneill-pill:not([hidden])),
  body:has(.aw-live-presence:not([hidden])):has(.aw-first-light:not([hidden])),
  body:has(.aw-live-presence:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-mcpc-trigger:not([hidden])):has(.aw-oneill-pill:not([hidden])),
  body:has(.aw-mcpc-trigger:not([hidden])):has(.aw-first-light:not([hidden])),
  body:has(.aw-mcpc-trigger:not([hidden])):has(.aw-sd-host:not([hidden]))
) .aw-se-root {
  top: 152px;
}
:where(
  body:has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-live-presence:not([hidden])):has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden])),
  body:has(.aw-live-presence:not([hidden])):has(.aw-oneill-pill:not([hidden])):has(.aw-sd-host:not([hidden])),
  body:has(.aw-mcpc-trigger:not([hidden])):has(.aw-oneill-pill:not([hidden])):has(.aw-first-light:not([hidden]))
) .aw-se-root {
  top: 196px;
}
html.aw-clean .aw-se-root,
body.aw-clean .aw-se-root,
.aw-ui.aw-clean .aw-se-root,
.aw-clean .aw-se-root,
body:has(.aw-ui.aw-clean) .aw-se-root {
  display: none;
}
.aw-se-pill {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: rgba(12, 18, 26, 0.9);
  color: #f8fafc;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
  cursor: pointer;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.aw-se-pill:hover:not(:disabled) {
  background: rgba(20, 30, 44, 0.96);
  border-color: rgba(186, 230, 253, 0.65);
}
.aw-se-pill:focus-visible,
.aw-se-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-se-drawer {
  box-sizing: border-box;
  width: 316px;
  max-width: calc(100dvw - 28px);
  max-height: calc(100dvh - 200px);
  overflow-y: auto;
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.4);
  background: rgba(12, 18, 26, 0.94);
  color: #f1f5f9;
  padding: 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aw-se-drawer[hidden] {
  display: none;
}
.aw-se-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.aw-se-title {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0;
}
.aw-se-meta {
  font-size: 12px;
  color: #cbd5e1;
  line-height: 1.4;
}
.aw-se-counts {
  font-size: 12px;
  color: #e2e8f0;
  font-variant-numeric: tabular-nums;
}
.aw-se-sync-status {
  font-size: 11px;
  color: #e2e8f0;
  background: #0b1424;
  border: 1px solid rgba(125, 211, 252, 0.35);
  border-radius: 7px;
  padding: 5px 8px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.aw-se-sync-status[data-sync-alert="1"] {
  border-color: rgba(251, 191, 36, 0.65);
  color: #fef3c7;
}
.aw-se-sync-status[hidden] {
  display: none;
}
.aw-se-notice {
  font-size: 12px;
  color: #fde68a;
  min-height: 16px;
  line-height: 1.35;
}
.aw-se-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.aw-se-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 8px;
  background: rgba(30, 41, 59, 0.9);
  color: #f8fafc;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  min-height: 30px;
}
.aw-se-btn:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.95);
}
.aw-se-btn[aria-pressed="true"] {
  background: rgba(14, 116, 144, 0.92);
  border-color: #7dd3fc;
}
.aw-se-copy-btn {
  background: #075985;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-se-copy-btn:hover:not(:disabled) {
  background: #0369a1;
  border-color: #bae6fd;
}
.aw-se-pill:disabled,
.aw-se-btn:disabled,
.aw-se-copy-btn:disabled,
.aw-se-filter-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aw-se-copy-status {
  font-size: 11px;
  color: #bae6fd;
  min-height: 15px;
  line-height: 1.35;
}
.aw-se-search-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.aw-se-search {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 30px;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  background: #0b1424;
  color: #f8fafc;
  font: inherit;
  font-size: 12px;
}
.aw-se-search::placeholder {
  color: #94a3b8;
}
.aw-se-search:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-se-search-clear[hidden],
.aw-se-empty[hidden] {
  display: none;
}
.aw-se-empty {
  margin: 2px 0 0;
  font-size: 11px;
  color: #cbd5e1;
}
.aw-se-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.aw-se-filter-btn {
  appearance: none;
  border: 1px solid rgba(148, 163, 184, 0.42);
  border-radius: 999px;
  background: #172033;
  color: #f1f5f9;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  min-height: 26px;
}
.aw-se-filter-btn:hover:not(:disabled) {
  background: #1e293b;
  border-color: rgba(186, 230, 253, 0.65);
}
.aw-se-filter-btn:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.aw-se-filter-btn[aria-pressed="true"] {
  background: #0369a1;
  border-color: #7dd3fc;
  color: #f8fafc;
}
.aw-se-filter-count {
  font-size: 11px;
  color: #bae6fd;
  line-height: 1.35;
}
.aw-se-feed {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 148px;
  overflow-y: auto;
  padding-top: 4px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
}
.aw-se-feed-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 6px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.24);
  font-size: 11px;
}
.aw-se-feed-text {
  color: #e2e8f0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
}
.aw-se-author-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  flex: 0 0 auto;
}
.aw-se-author-badge--agent {
  background: #0f2942;
  border: 1px solid rgba(56, 189, 248, 0.6);
  color: #e0f2fe;
}
.aw-se-author-badge--human {
  background: #133126;
  border: 1px solid rgba(74, 222, 128, 0.55);
  color: #dcfce7;
}
@media (prefers-reduced-motion: reduce) {
  .aw-se-pill,
  .aw-se-btn,
  .aw-se-copy-btn,
  .aw-se-filter-btn {
    transition: none;
  }
}
@media (forced-colors: active) {
  .aw-se-drawer,
  .aw-se-sync-status,
  .aw-se-sync-status[data-sync-alert="1"],
  .aw-se-author-badge,
  .aw-se-author-badge--agent,
  .aw-se-author-badge--human {
    forced-color-adjust: auto;
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }
  .aw-se-title,
  .aw-se-meta,
  .aw-se-counts,
  .aw-se-notice,
  .aw-se-copy-status,
  .aw-se-empty {
    color: CanvasText;
  }
  .aw-se-pill,
  .aw-se-pill:hover:not(:disabled),
  .aw-se-pill:focus-visible,
  .aw-se-btn,
  .aw-se-btn:hover:not(:disabled),
  .aw-se-btn:focus-visible,
  .aw-se-copy-btn,
  .aw-se-copy-btn:hover:not(:disabled),
  .aw-se-copy-btn:focus-visible,
  .aw-se-filter-btn,
  .aw-se-filter-btn:hover:not(:disabled),
  .aw-se-filter-btn:focus-visible {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .aw-se-pill:disabled,
  .aw-se-btn:disabled,
  .aw-se-copy-btn:disabled,
  .aw-se-filter-btn:disabled {
    forced-color-adjust: auto;
    background: ButtonFace;
    color: GrayText;
    border: 1px solid GrayText;
    opacity: 1;
  }
  .aw-se-search,
  .aw-se-search:focus-visible {
    forced-color-adjust: auto;
    background: Field;
    color: FieldText;
    border: 1px solid FieldText;
  }
  .aw-se-search::placeholder {
    color: GrayText;
    opacity: 1;
  }
  .aw-se-btn[aria-pressed="true"],
  .aw-se-btn[aria-pressed="true"]:hover:not(:disabled),
  .aw-se-filter-btn[aria-pressed="true"],
  .aw-se-filter-btn[aria-pressed="true"]:hover:not(:disabled) {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }
  .aw-se-pill:focus-visible,
  .aw-se-btn:focus-visible,
  .aw-se-copy-btn:focus-visible,
  .aw-se-filter-btn:focus-visible,
  .aw-se-search:focus-visible {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}
`,_e=new WeakMap;function ve(e){let t=_e.get(e);if(t)return t.refs+=1,()=>ye(e);let n=e.createElement(`style`);return n.setAttribute(Q,`1`),n.textContent=ge,(e.head??e.documentElement)?.appendChild(n),_e.set(e,{node:n,refs:1}),()=>ye(e)}function ye(e){let t=_e.get(e);if(t&&(--t.refs,t.refs<=0)){_e.delete(e);try{t.node.remove()}catch{}}}function $(e){if(typeof e==`function`)try{e()}catch{}}function be(e,t,n){if(e&&typeof e.dispatchEvent==`function`)try{let r=typeof CustomEvent==`function`?CustomEvent:null;e.dispatchEvent(r?new r(t,{detail:n}):{type:t,detail:n})}catch{}}function xe(e,t={}){let n=t&&typeof t==`object`&&!Array.isArray(t)?t:{},r=n.doc===void 0?typeof document<`u`?document:null:n.doc,i=n.win===void 0?typeof window<`u`?window:null:n.win,a=C(typeof n.pathname==`string`?n.pathname:typeof i?.location?.pathname==`string`?i.location.pathname:`/r/`),o=!1,s=!1,c=`all`,l=`all`,m=``,h=null,g=null,_=0,v=0,ee=new WeakSet,y=null,b=null,x=null,S=null,T=null,E=null,D=null,j=null,M=null,N=null,P=null,F=null,I=new Map,L=new Map,R=null,z=null,B=null,re=e=>{if(typeof e.replaceChildren==`function`){e.replaceChildren();return}let t=e;if(typeof t.removeChild==`function`)for(;t.firstChild;)t.removeChild(t.firstChild);else Array.isArray(t.children)&&(t.children.length=0)},V=()=>{if(o||!P||!F||!r)return;for(let[e,t]of I)t.setAttribute(`aria-pressed`,String(c===e));for(let[e,t]of L)t.setAttribute(`aria-pressed`,String(l===e));j&&r.activeElement!==j&&j.value!==m&&(j.value=m),M&&(M.hidden=m.trim().length===0);let e=U.activeOps(),t=0,n=0;for(let r of e)w(r.authorId,r.authorKind).kind===`agent`?t+=1:n+=1;let i=k(e,c,l,m),a=c===`agent`?`AI Agents`:c===`human`?`Humans`:`All`,s=l===`pins`?` · Pins`:l===`notes`?` · Notes`:l===`routes`?` · Routes`:``;P.textContent=i.length>0?`Showing ${i.length} (${a}${s}) · ${t} AI · ${n} Explorer`:`No matching ${a.toLowerCase()}${s.toLowerCase()} edits (${t} AI · ${n} Explorer)`,N&&(N.hidden=i.length>0),re(F);let u=i.slice(0,he);for(let e of u){let t=w(e.authorId,e.authorKind),n=O(e),i=r.createElement(`div`);i.className=`aw-se-feed-item`,i.setAttribute(`data-author-kind`,t.kind),i.setAttribute(`data-edit-category`,n);let a=r.createElement(`span`);a.className=t.kind===`agent`?`aw-se-author-badge aw-se-author-badge--agent`:`aw-se-author-badge aw-se-author-badge--human`,a.textContent=t.badgeLabel;let o=r.createElement(`span`);o.className=`aw-se-feed-text`,o.textContent=`${e.kind}:${e.action} · ${e.entityId} · ${t.displayAuthor}`,i.appendChild(a),i.appendChild(o),F.appendChild(i)}},H=()=>{!o&&T&&(h?(T.hidden=!1,T.textContent=ne(h),Math.max(h.rejectedCount,h.evictedCount)>0||!h.online||h.lastError!==null?T.setAttribute(`data-sync-alert`,`1`):T.removeAttribute?.(`data-sync-alert`)):(T.hidden=!0,T.textContent=``,T.removeAttribute?.(`data-sync-alert`)))},se=e=>{if(o||!y||!x||!S||!E||!R)return;let t=e.sharedMode?e.pendingCount>0?`${e.pendingCount} pending`:`${e.syncedCount} synced`:`Local`;y.textContent=`Edits · ${t} (Alt+Shift+X)`,y.setAttribute(`aria-expanded`,String(s));let n=e.activeChunk?`chunk (${e.activeChunk.chunkX}, ${e.activeChunk.chunkY}, ${e.activeChunk.chunkZ})`:`chunk (0, 0, 0)`;x.textContent=e.sharedMode?`Shared /w/ sync (${e.online?`online`:`offline`}) · ${n}`:`Untouched /r/ (zero network) · ${n}`,S.textContent=`Pending: ${e.pendingCount} · Synced: ${e.syncedCount} · Rolled back: ${e.rolledBackCount}`,H(),E.textContent=e.lastNotice??g??``,R.setAttribute(`aria-pressed`,String(e.hideAgents)),R.textContent=e.hideAgents?`AI Edits: Hidden`:`Hide AI Edits`,V()},ce=()=>{try{return e?.readLiveView?.()?.pos}catch{return}},U=me({origin:n.origin,ringKey:e?.spec?.name??``,circumferenceM:e?.spec?.circumferenceM??262144,ends:e?.spec?.ends,bands:e?.spec?.bands,generator:e?.spec?.generator,authorId:n.authorId,sharedMode:a,fetchFn:n.fetchFn,now:n.now,pollIntervalMs:n.pollIntervalMs,readPos:ce,doc:r,win:i,onStatusChange:e=>{se(e),be(r,u,e)},onDelta:e=>{V(),be(r,f,e)}}),le=ce();le&&U.setPosition(le);let W=e=>{o||(s=!!e,b&&(b.hidden=!s),y&&y.setAttribute(`aria-expanded`,String(s)))},G=()=>(W(!s),s),K=e=>{o||(c=e===`agent`||e===`human`?e:`all`,V())},q=e=>{o||(l=e===`pins`||e===`notes`||e===`routes`?e:`all`,V())},J=e=>{o||(m=typeof e==`string`?e:``,V())},Y=()=>A(U.status(),U.activeOps(),{authorFilter:c,categoryFilter:l,query:m}),ue=async()=>{if(o)return!1;let e=Y(),t=e=>{!o&&D&&(D.textContent=e)};if(typeof n.copyText==`function`)try{return await n.copyText(e),t(`Copied shared edits summary.`),!0}catch{return t(`Could not copy shared edits summary.`),!1}let a=i?.navigator??(typeof navigator<`u`?navigator:void 0);if(a?.clipboard&&typeof a.clipboard.writeText==`function`)try{return await a.clipboard.writeText(e),t(`Copied shared edits summary.`),!0}catch{}if(r&&typeof r.createElement==`function`&&typeof r.execCommand==`function`){let n=r.createElement(`textarea`);n.value=e,n.setAttribute(`readonly`,`true`),n.style.position=`fixed`,n.style.opacity=`0`,(r.body??r.documentElement)?.appendChild(n);try{n.select();let e=r.execCommand(`copy`);return t(e?`Copied shared edits summary.`:`Could not copy shared edits summary.`),e}catch{return t(`Could not copy shared edits summary.`),!1}finally{n.remove()}}return t(`Clipboard unavailable.`),!1},X=()=>{y&&!ie(r)&&$(()=>y?.focus?.())},de=e=>{let t=e;if(t.code===`Escape`||t.key===`Escape`){s&&oe(t,r)&&(t.preventDefault?.(),t.stopPropagation?.(),W(!1),X());return}let n=t.code===`KeyH`&&!t.altKey&&!t.ctrlKey&&!t.metaKey&&!t.shiftKey,i=t.code===`KeyX`&&!!t.altKey&&!!t.shiftKey&&!t.ctrlKey&&!t.metaKey;n||i||t.stopPropagation?.()};if(n.mountHud!==!1&&r!==null&&typeof r.createElement==`function`&&r){B=ve(r),z=r.createElement(`div`),z.className=`aw-se-root`,z.setAttribute(`data-panel`,`shared-edits`),b=r.createElement(`div`),b.className=`aw-se-drawer`,b.id=`aw-shared-edits-drawer`,b.hidden=!0,b.setAttribute(`role`,`region`),b.setAttribute(`aria-label`,`Shared World Edits`);let e=r.createElement(`div`);e.className=`aw-se-head`;let t=r.createElement(`h2`);t.className=`aw-se-title`,t.textContent=`Shared World Edits`;let n=r.createElement(`button`);n.type=`button`,n.className=`aw-se-btn`,n.textContent=`Close`,n.setAttribute(`aria-label`,`Close Shared World Edits drawer`),n.addEventListener(`click`,()=>{W(!1),X()}),e.appendChild(t),e.appendChild(n),x=r.createElement(`div`),x.className=`aw-se-meta`,S=r.createElement(`div`),S.className=`aw-se-counts`,T=r.createElement(`div`),T.className=`aw-se-sync-status`,T.setAttribute(`role`,`status`),T.setAttribute(`aria-live`,`polite`),T.setAttribute(`data-se-sync-status`,`1`),T.hidden=!0,E=r.createElement(`div`),E.className=`aw-se-notice`,E.setAttribute(`aria-live`,`polite`);let i=r.createElement(`div`);i.className=`aw-se-actions`,R=r.createElement(`button`),R.type=`button`,R.className=`aw-se-btn`,R.setAttribute(`aria-pressed`,`false`),R.textContent=`Hide AI Edits`,R.addEventListener(`click`,()=>{U.setHideAgents(!U.status().hideAgents)});let a=r.createElement(`button`);a.type=`button`,a.className=`aw-se-btn`,a.textContent=`Undo Last`,a.addEventListener(`click`,()=>{U.undoLastLocalOp()});let o=r.createElement(`button`);o.type=`button`,o.className=`aw-se-btn`,o.textContent=`Rollback My Edits`,o.addEventListener(`click`,()=>{U.rollbackAuthorEdits()});let s=r.createElement(`button`);s.type=`button`,s.className=`aw-se-btn aw-se-copy-btn`,s.setAttribute(`data-action`,`copy-summary`),s.textContent=`Copy Summary`,s.addEventListener(`click`,()=>{ue()}),i.appendChild(R),i.appendChild(a),i.appendChild(o),i.appendChild(s),D=r.createElement(`div`),D.className=`aw-se-copy-status`,D.setAttribute(`role`,`status`),D.setAttribute(`aria-live`,`polite`),D.setAttribute(`data-se-copy-status`,`1`);let u=r.createElement(`div`);u.className=`aw-se-search-row`,j=r.createElement(`input`),j.type=`search`,j.className=`aw-se-search`,j.setAttribute(`role`,`searchbox`),j.setAttribute(`aria-label`,`Search shared edits`),j.placeholder=`Search edits, authors, parts…`,j.addEventListener(`input`,()=>{J(j?.value??``)}),M=r.createElement(`button`),M.type=`button`,M.className=`aw-se-btn aw-se-search-clear`,M.setAttribute(`data-action`,`clear-search`),M.textContent=`Clear`,M.hidden=!0,M.addEventListener(`click`,()=>{J(``),$(()=>j?.focus?.())}),u.appendChild(j),u.appendChild(M);let d=r.createElement(`div`);d.className=`aw-se-filters`,d.setAttribute(`role`,`group`),d.setAttribute(`aria-label`,`Filter edits by category`),L=new Map;for(let e of[{id:`all`,label:`All`},{id:`pins`,label:`Pins`},{id:`notes`,label:`Notes`},{id:`routes`,label:`Routes`}]){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-se-filter-btn`,t.setAttribute(`data-category`,e.id),t.setAttribute(`aria-pressed`,String(l===e.id)),t.textContent=e.label,t.addEventListener(`click`,()=>{q(e.id)}),L.set(e.id,t),d.appendChild(t)}let f=r.createElement(`div`);f.className=`aw-se-filters`,f.setAttribute(`role`,`group`),f.setAttribute(`aria-label`,`Filter edits by author`),I=new Map;for(let e of[{id:`all`,label:`All`},{id:`agent`,label:`AI Agents`},{id:`human`,label:`Humans`}]){let t=r.createElement(`button`);t.type=`button`,t.className=`aw-se-filter-btn`,t.setAttribute(`data-filter`,e.id),t.setAttribute(`aria-pressed`,String(c===e.id)),t.textContent=e.label,t.addEventListener(`click`,()=>{K(e.id)}),I.set(e.id,t),f.appendChild(t)}P=r.createElement(`div`),P.className=`aw-se-filter-count`,P.setAttribute(`role`,`status`),P.setAttribute(`aria-live`,`polite`),P.setAttribute(`data-se-filter-count`,`1`),N=r.createElement(`p`),N.className=`aw-se-empty`,N.setAttribute(`data-se-empty`,`true`),N.textContent=`No shared edits match your current search or filters.`,N.hidden=!0,F=r.createElement(`div`),F.className=`aw-se-feed`,F.setAttribute(`data-se-feed`,`1`),b.appendChild(e),b.appendChild(x),b.appendChild(S),b.appendChild(T),b.appendChild(E),b.appendChild(i),b.appendChild(D),b.appendChild(u),b.appendChild(d),b.appendChild(f),b.appendChild(P),b.appendChild(N),b.appendChild(F),y=r.createElement(`button`),y.type=`button`,y.className=`aw-se-pill`,y.setAttribute(`aria-controls`,b.id),y.setAttribute(`aria-expanded`,`false`),y.addEventListener(`click`,()=>{G()}),z.appendChild(b),z.appendChild(y),z.addEventListener(`keydown`,de),(r.body??r.documentElement)?.appendChild(z),se(U.status())}let fe=e=>{if(o)return;let t=e;s&&oe(t,r)?(t.preventDefault?.(),t.stopPropagation?.(),W(!1),X()):ae(t,r)&&(t.preventDefault?.(),G())};$(()=>i?.addEventListener?.(`keydown`,fe,!0));let pe=e=>{if(o)return;let t=e?.detail;if(!t||typeof t!=`object`)return;let n=U.submitEdit(t);n.ok&&n.queuedForNetwork&&U.flushQueue()};$(()=>r?.addEventListener?.(d,pe));let Z=e=>{if(o||!e||ee.has(e))return;ee.add(e);let t=e?.detail,n=te(t);if(!n)return;let r=_,i=v,a=Math.max(n.rejectedCount,n.evictedCount);if(h=n,_=n.handoffCount,v=a,a>i){let e=a-i;g=n.lastError??`Sync rolled back ${e} optimistic ${e===1?`edit`:`edits`} (rejected: ${n.rejectedCount}, evicted: ${n.evictedCount}).`}else if(n.handoffCount>r){let e=n.region?`region (${n.region.rs}, ${n.region.ru})`:`next region`;g=`Region handoff #${n.handoffCount} -> ${e} (${n.activeRegions} active).`}else n.online||(g=`Shared world offline — edits will retry when reconnected.`);H(),E&&!U.status().lastNotice&&g&&(E.textContent=g)};$(()=>r?.addEventListener?.(p,Z,{passive:!0})),$(()=>i?.addEventListener?.(p,Z,{passive:!0}));let Q;try{Q=e?.onRingChange?.(e=>{if(o||!e||typeof e!=`object`)return;let t=typeof n.pathname==`string`?n.pathname:typeof i?.location?.pathname==`string`?i.location.pathname:`/r/`;h=null,g=null,_=0,v=0,U.setRing(e.spec?.name??``,e.spec?.circumferenceM??262144,C(t),{ends:e.spec?.ends,bands:e.spec?.bands,generator:e.spec?.generator}),H(),E&&!U.status().lastNotice&&(E.textContent=``),e.spawn&&U.setPosition(e.spawn)})}catch{Q=void 0}return U.start(),{client:U,get open(){return s&&!o},setOpen:W,toggleOpen:G,getFilter:()=>c,setFilter:K,getCategoryFilter:()=>l,setCategoryFilter:q,getSearchQuery:()=>m,setSearchQuery:J,getSummaryText:Y,copySummary:ue,getSyncFeedback:()=>h,submitEdit:e=>U.submitEdit(e),status:()=>U.status(),stop(){o||(o=!0,s=!1,l=`all`,m=``,h=null,g=null,_=0,v=0,$(Q),$(()=>i?.removeEventListener?.(`keydown`,fe,!0)),$(()=>r?.removeEventListener?.(d,pe)),$(()=>r?.removeEventListener?.(p,Z)),$(()=>i?.removeEventListener?.(p,Z)),$(()=>z?.removeEventListener?.(`keydown`,de)),$(()=>z?.remove?.()),z=null,y=null,b=null,x=null,S=null,T=null,E=null,D=null,j=null,M=null,N=null,P=null,F=null,I.clear(),L.clear(),R=null,$(B),B=null,U.stop())}}}export{xe as attachSharedEdits};